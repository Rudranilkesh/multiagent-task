import { isQuickFact, quickFactOptions } from "./researchBudget.js";
import { generateText, stepCountIs } from "ai";
import { FileRecord } from "../models/FileRecord.model.js";
import { Task } from "../models/Task.model.js";
import Bot from "../models/Bot.model.js";
import { User } from "../models/User.models.js";
import { getLanguageModel } from "../config/aiProvider.js";
import { buildBotTools } from "./toolRegistry.js";
import {
    activeTaskControllers,
    hasTaskCapacity,
    buildSynthesisPrompt,
    buildSystemPrompt,
    collectToolFindings,
    FILE_INTENT_REGEX,
    getToolProgressLabel,
    resolveTaskAbortError,
    withTaskController,
    MAX_TASK_STEPS,
} from "../data/assets.js";

// Add an item to a task array in MongoDB and keep only the latest items
async function pushLatestTaskField(task, field, entry, limit){
    const result = await Task.updateOne(
        { _id: task._id, userId: task.userId, runId: task.runId, status: "running" },
        { $push: { [field]: { $each: [entry], $slice: -limit } } }
    );
    if (!result.matchedCount) throw new Error("Task is no longer running.");
}


// Add a progress log entry to the task
function appendTaskLog(task, logEntry){
    return pushLatestTaskField(task, "executionLogs",
        {
            timestamp: new Date(),
            type: logEntry.type,
            toolName: logEntry.toolName || "",
            message: String(logEntry.message || "").slice(0, 1000),
            details: String(logEntry.details || "").slice(0, 4000),
        },
        100
    )
}


// Save a browser action (like opening a URL) to the task
function logBrowserActivity(task, activity){
    return pushLatestTaskField(task, "browserActivity", {
        timestamp: new Date(),
        ...activity,
    }, 60);
}


// Commit the terminal state and timeline entry together, only for this attempt.
export async function finishRun(task, status, message, result) {
    const completedAt = new Date();
    const durationMs = task.startedAt ? Math.max(0, completedAt - task.startedAt) : 0;
    const push = {
        executionLogs: { $each: [{ timestamp: completedAt, type: status, message: message.slice(0, 1000) }], $slice: -100 }
    };
    if (result?.generatedFiles?.length) push.generatedFiles = { $each: result.generatedFiles };
    const update = session => Task.updateOne(
        { _id: task._id, userId: task.userId, runId: task.runId, status: task.status },
        { $set: { status, completedAt, durationMs, error: result ? "" : message,
            finalResult: result?.finalContent || "" }, $push: push }, { session }
    );
    if (!result?.pendingFiles?.length) return update();
    // Only the attempt winning the terminal transition can publish its files.
    await Task.db.transaction(async session => {
        const { matchedCount } = await update(session);
        if (matchedCount) await FileRecord.insertMany(result.pendingFiles, { session });
    });
}

// Build the final answer from the model output or gathered tool findings
async function finalizeOutput(model, systemPrompt, userPromptContent, result, toolActivity, tools, toolName, ctx, signal, onStepLog, onBrowserActivity){
    let finalContent = result.text || "";
    const wantsFile = FILE_INTENT_REGEX.test(userPromptContent);

    const needsReport = wantsFile && tools.generate_report && !ctx.generatedFiles.length;
    if (finalContent.trim() && finalContent.trim() !== "Task completed." && !needsReport) return finalContent;
    if (ctx.quickFact) return "I couldn?t verify the answer from the available information.";
    if (toolActivity.length > 0){
        try {
            await onStepLog?.({
                type: "planning",
                message: "Synthesizing findings and formulating response"
            })
            const findingsText = collectToolFindings(result.steps || []).slice(0, 14000);
            const synthesisPrompt = buildSynthesisPrompt(userPromptContent, findingsText);
            const synthesisTools = needsReport ? { generate_report: tools.generate_report } : undefined;
            const synthesisResult = await generateText({
                model,
                system: systemPrompt || undefined,
                messages: [{ role: "user", content: synthesisPrompt }],
                tools: synthesisTools,
                stopWhen: stepCountIs(synthesisTools ? 2 : 1),
                temperature: 0.4,
                abortSignal: signal,
            })
            if(synthesisResult.text) finalContent = synthesisResult.text;
        } catch (error) {
            if (signal?.aborted) throw error;
            console.error("[AgentEngine] Final synthesis error:", error.message);
        }
    }

    // Run findings fallback: never leave the user with an empty "Task completed."
    if((!finalContent || finalContent === "Task completed.") && toolActivity.length > 0){
        const rawFindings = collectToolFindings(result.steps || [], 1200).slice(-6);
        if (rawFindings.length > 0){
            finalContent = `### Research Summary\n\nBased on the ${toolActivity.length} tool executions during this task, here are the findings:\n\n${rawFindings.join("\n\n")}`;
        }
    }
    return finalContent || "Task completed.";
}


// Run one unified agent loop
export async function runUnifiedAgentLoop(user, bot, systemPrompt = "", messages, signal, taskId = null, maxSteps = 20, onStepLog, onBrowserActivity){
    const model = getLanguageModel();
    const generatedFiles = [];
    const pendingFiles = [];
    const request = messages.at(-1).content;
    const prompt = taskId ? request.replace(/^Task Title: .*?\nInstructions:\n/s, "") : request;
    const title = taskId ? request.match(/^Task Title: (.*?)\nInstructions:\n/s)?.[1] : null;
    const quickFact = isQuickFact(prompt, title, bot.instructions, messages.slice(0, -1));
    const ctx = { user, bot, taskId, pendingFiles, quickFact, signal, browserSession: null, generatedFiles, onBrowserActivity };
    const available = buildBotTools(ctx);
    const { tools, prepareStep } = quickFact ? quickFactOptions(available, prompt) : { tools: available };
    if (quickFact) {
        systemPrompt += "\nThis is a single factual question. Override general research workflows. Use at most one search, no browser visits. Answer directly in one or two sentences. For stable facts, answer directly without searching. When using search, cite one relevant URL. If current information cannot be verified, say so. Never invent sources.";
    }
    const toolActivity = [];

    try {
        await onStepLog?.({ type: "planning", message: quickFact ? "Checking a quick fact" : "Analyzing task instructions and tools" });
        const result = await generateText({
            model,
            system: systemPrompt || undefined,
            messages,
            tools,
            temperature: 0.4,
            prepareStep,
            stopWhen: stepCountIs(quickFact ? Math.min(maxSteps, 2) : maxSteps),
            abortSignal: signal,
            onStepFinish: async ({ text, toolCalls, toolResults }) => {
                if (toolCalls?.length){
                    const resultsById = Object.fromEntries((toolResults || []).map(r => [r.toolCallId, r]));
                    for (const tc of toolCalls){
                        const callArgs = { ...(tc.input ?? tc.args ?? {}) };
                        if (callArgs && typeof callArgs === "object" && typeof callArgs.url === "string") {
                            try {
                                const parsed = new URL(callArgs.url);
                                parsed.username = "";
                                parsed.password = "";
                                callArgs.url = parsed.toString();
                            } catch {
                                callArgs.url = "[invalid URL]";
                            }
                        }
                        const progressMsg = getToolProgressLabel(tc.toolName, callArgs);
                        const tr = resultsById[tc.toolCallId];
                        const errStr = tr?.isError ? tr.output?.error : String(tr?.output?.error || "");
                        const errText = errStr ? String(errStr) : "";
                        await onStepLog?.({
                            type: errText ? "tool_error" : "tool_call",
                            toolName: tc.toolName,
                            message: errText ? `${progressMsg} - failed: ${errText.slice(0, 200)}${errText.length > 200 ? "..." : ""}` : progressMsg,
                            details: JSON.stringify(callArgs).slice(0, 1000),
                        })
                        toolActivity.push({ toolName: tc.toolName, summary: progressMsg });
                    }
                }
            }
        })

        const finalContent = await finalizeOutput(
            model,
            systemPrompt,
            messages[messages.length - 1]?.content || "",
            result,
            toolActivity,
            tools,
            null,
            ctx,
            signal,
            onStepLog,
            onBrowserActivity
        )

        return { status: "completed", finalContent, toolActivity, generatedFiles, pendingFiles };
    } catch (error) {
        const resolved = resolveTaskAbortError(signal, error);
        const wrapped = new Error(resolved.errMsg);
        wrapped.status = resolved.status;
        throw wrapped;
    } finally {
        const session = ctx.browserSession || (await ctx.browserSessionPromise?.catch(() => null));
        if (session) await session.close();
    }
}

// A delayed startup or result must never revive a cancelled or retried attempt.
export async function startTaskExecution(taskId, userId, runId = null) {
    const key = runId || taskId;
    const pending = { _id: taskId, userId, runId, status: "pending" };
    if (activeTaskControllers.has(`${userId}:${key}`)) return;
    if (!hasTaskCapacity(userId)) {
        const task = await Task.findOne(pending);
        if (task) await finishRun(task, "failed", "Concurrent task limit reached. Please retry.");
        return;
    }

    await withTaskController(userId, key, async controller => {
        const task = await Task.findOneAndUpdate(pending,
            { $set: { status: "running", startedAt: new Date(), error: "" } },
            { returnDocument: "after" }
        );
        if (!task) return;
        const { signal } = controller;
        // Another API process may have accepted the cancellation.
        let timer;
        const checkRun = async () => {
            try {
                const exists = await Task.exists({ ...pending, status: "running" });
                if (!exists) controller.abort("cancelled_by_user");
            } catch {
                // A transient database error does not establish cancellation.
            }
            if (timer && !signal.aborted) timer = setTimeout(checkRun, 3000);
        };
        timer = setTimeout(checkRun, 3000);
        try {
            signal.throwIfAborted();
            const [bot, user] = await Promise.all([
                Bot.findOne({ _id: task.botId, userId }),
                User.findById(userId)
            ]);
            if (!bot || !user) throw new Error("Assigned bot or user not found.");
            await appendTaskLog(task, {type: "started", message: "Task execution started"});
            signal.throwIfAborted();
            const result = await runUnifiedAgentLoop(
                user, bot, buildSystemPrompt({ bot }),
                [{ role: "user", content: `Task Title: ${task.title}\nInstructions:\n${task.description}` }],
                signal, taskId, MAX_TASK_STEPS,
                log => appendTaskLog(task, log),
                activity => logBrowserActivity(task, activity)
            );
            signal.throwIfAborted();
            await finishRun(task, "completed", "Task completed successfully", result);
        } catch (error) {
            const { errMsg, status } = resolveTaskAbortError(signal, error);
            await finishRun(task, status, errMsg);
        } finally {
            clearTimeout(timer);
            timer = null;
        }
    });
}

// AI chat reply using the recent message history
export async function runAIchat({user, bot, chatSession, userMessage, signal}){
    const history = (chatSession.messages || []).slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
    }));
    history.push({ role: "user", content: userMessage });

    const systemPrompt = await buildSystemPrompt({ bot });
    const result = await runUnifiedAgentLoop(
        user,
        bot,
        systemPrompt,
        history,
        signal,
        null,
        10
    );

    return {
        pendingFiles: result.pendingFiles,
        content: result.finalContent,
        toolCalls: result.toolActivity || [],
        generatedFiles: result.generatedFiles || [],
    }
}
