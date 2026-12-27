import { generateText, stepCountIs } from "ai";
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
    if (!Array.isArray(task[field])) task[field] = [];
    await task.updateOne({ $push: { [field]: { $each: [entry], $slice: -limit } } });
    if (task[field].length >= limit) task[field].shift();
    task[field].push(entry);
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


// Mark a task as failed or cancelled and save the error message
async function failTask(task, errorMsg, status = "failed"){
    const completedAt = new Date();
    const durationMs = task.startedAt ? completedAt.getTime() - task.startedAt.getTime() : 0;
    Object.assign(task, { status, error: errorMsg, completedAt, durationMs })
    await task.updateOne({ $set: { status, error: errorMsg, completedAt, durationMs } });
    await appendTaskLog(task, {type: status, message: errorMsg})
}


// Build the final answer from the model output or gathered tool findings
async function finalizeOutput(model, systemPrompt, userPromptContent, result, toolActivity, tools, toolName, ctx, signal, onStepLog, onBrowserActivity){
    let finalContent = result.text || "";
    const wantsFile = FILE_INTENT_REGEX.test(userPromptContent);

    if (finalContent && toolActivity.length > 0){
        try {
            await onStepLog?.({
                type: "planning",
                message: "Synthesizing findings and formulating response"
            })
            const findingsText = collectToolFindings(result.steps || []).slice(0, 14000);
            const synthesisPrompt = buildSynthesisPrompt(userPromptContent, findingsText);
            const synthesisTools = wantsFile && tools.generate_report ? { generate_report: tools.generate_report } : undefined;
            const synthesisResult = await generateText({
                model,
                system: systemPrompt || undefined,
                messages: [{ role: "user", content: synthesisPrompt }],
                tools: synthesisTools,
                maxSteps: synthesisTools ? 2 : 1,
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
    if((!finalContent || finalContent === "Task completed." || finalContent.trim().length < 30) && toolActivity.length > 0){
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
    const pendingFiles = taskId ? undefined : [];
    const ctx = { user, bot, taskId, pendingFiles, signal, browserSession: null, generatedFiles, onBrowserActivity };
    const tools = buildBotTools(ctx);
    const toolActivity = [];

    try {
        await onStepLog?.({ type: "planning", message: "Analyzing task instructions and tools" });
        const result = await generateText({
            model,
            system: systemPrompt || undefined,
            messages,
            tools,
            temperature: 0.4,
            stopWhen: stepCountIs(maxSteps),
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

// Save final completed task result and generated files
async function completeTask(task, result){
    const generatedFiles = result.generatedFiles || [];
    task.generatedFiles.push(...generatedFiles);
    const completedAt = new Date();
    const durationMs = task.startedAt ? completedAt.getTime() - task.startedAt.getTime() : 0;
    Object.assign(task, { status: "completed", finalResult: result.finalContent, completedAt, durationMs })
    await task.updateOne({
        $set: { status: "completed", finalResult: result.finalContent, completedAt, durationMs },
        $push: { generatedFiles: { $each: result.generatedFiles || [] } },
    });
    await appendTaskLog(task, {type: "completed", message: "Task completed successfully"})
}


// Background Task Runner
export async function startTaskExecution(taskId, userId){
    if(activeTaskControllers.has(`${String(userId)}:${String(taskId)}`)) return;

    // Admission can change while a task is being persisted.
    if (!hasTaskCapacity(userId)) {
        const task = await Task.findOne({ _id: taskId, userId });
        if (task) await failTask(task, "Concurrent task limit reached. Please retry.");
        return;
    }
    await withTaskController(userId, taskId, async (controller) => {
        try {
            const task = await Task.findOne({ _id: taskId, userId });
            if (!task) return;

            const [bot, user] = await Promise.all([
                Bot.findOne({ _id: task.botId, userId }),
                User.findById(userId)
            ]);
            if(!bot || !user){
                await failTask(task, "Assigned bot or user not found.");
                return;
            }

            Object.assign(task, { status: "running", startedAt: new Date(), error: "" })
            await task.save();
            await appendTaskLog(task, {type: "started", message: "Task execution started"});

            const systemPrompt = buildSystemPrompt({ bot });
            const result = await runUnifiedAgentLoop(
                user,
                bot,
                systemPrompt,
                [{ role: "user", content: `Task Title: ${task.title}\nInstructions:\n${task.description}` }],
                controller.signal,
                taskId,
                MAX_TASK_STEPS,
                (log) => appendTaskLog(task, log),
                (act) => logBrowserActivity(task, act)
            )
            await completeTask(task, result);
        } catch (error) {
            const task = await Task.findOne({ _id: taskId, userId });
            if(task){
                const { errMsg, status } = resolveTaskAbortError(controller.signal, error);
                await failTask(task, errMsg, status);
            }
        }
    })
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
