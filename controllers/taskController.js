import { randomUUID } from "node:crypto";
import { paginate } from "../middleware/requests.js";
import { botSummaries } from "../services/botCache.js";
import Bot from "../models/Bot.model.js";
import { Task } from "../models/Task.model.js";
import { FileRecord } from "../models/FileRecord.model.js";
import { ACTIVE_TASK_STATUSES, MAX_CONCURRENT_TASKS_PER_USER, cancelRunningTask, hasTaskCapacity } from "../data/assets.js";
import { startTaskExecution } from "../services/agentEngine.js";

//Get bot counts, task stats, and recent acitivity for the dashboard
export async function getDashboardStats(req, res){
    const userId = req.user._id;

    const [activeBots, statusCounts, recentTasks] = await Promise.all([
        botSummaries(userId),
        Task.aggregate([{ $match: { userId } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
        Task.find({userId}).sort({createdAt: -1}).limit(6).select("title status createdAt botId").lean()
    ]);
    const byId = new Map(activeBots.map(bot => [String(bot._id), bot]));
    for (const task of recentTasks) task.botId = byId.get(String(task.botId)) || null;

    const counts = Object.fromEntries(statusCounts.map(r => [r._id, r.count]));
    res.json({
        stats: {
            totalBots: activeBots.length,
            tasksCompleted: counts.completed || 0,
            tasksRunning: ACTIVE_TASK_STATUSES.reduce((sum, status) => sum + (counts[status] || 0), 0),
            failedTasks: counts.failed || 0,
            totalTasks: Object.values(counts).reduce((a, b) => a + b, 0),
        },
        recentBots: activeBots.slice(0, 4),
        activeBots,
        recentTasks,
    })
}

// List tasks for the current user, filtered by status
export async function listTasks(req, res){
    const filter = {userId: req.user._id};
    const { status } = req.list;
    if (status && status !== "all"){
        filter.status = status === "running" ? { $in: ACTIVE_TASK_STATUSES } : status;
    }

    const { items, pagination } = await paginate(req, Task, filter, ["title", "description"],
        "title description botId status createdAt durationMs", [["botId", "name avatar"]]);
    res.json({ tasks: items, pagination });
}

// get full details and logs for a single task
export async function getTask(req, res){
    const task = await Task.findOne({_id: req.params.id, userId: req.user._id}).populate({path: "botId", select: "name avatar", match: {userId: req.user._id}}).lean();
    if(!task) return res.status(404).json({error: "Task not found."});
    res.json({task})
}

// create a new task and start running it in the background
export async function createTask(req, res){
    const {botId, title, description} = req.body;

    if(!botId || !description) return res.status(400).json({error: "Bot and task instructions are required."});

    const bot = await Bot.findOne({_id: botId, userId: req.user._id}).lean();
    if(!bot) return res.status(404).json({error: "Selected bot not found."});

    if (!hasTaskCapacity(req.user._id)){
        return res.status(429).json({error: `Concurrent task limit (${MAX_CONCURRENT_TASKS_PER_USER}) reached. Wait for a running task to finish.`});
    }

    const task = await Task.create({
        userId: req.user._id,
        botId: bot._id,
        title: title || description.slice(0, 70),
        description,
        status: "pending",
        runId: randomUUID(),
        executionLogs: [{timestamp: new Date(), type: "created", message: `Task created and assigned to ${bot.name}`}],
    })

    setImmediate(() => startTaskExecution(task._id, req.user._id, task.runId).catch(() => {}));
    const populated = await Task.findById(task._id).populate({path: "botId", select: "name avatar", match: {userId: req.user._id}}).lean();
    res.status(201).json({task: populated});
}

// cancel an active or pending task
export async function cancelTask(req, res){
    const owner = { _id: req.params.id, userId: req.user._id };
    const completedAt = new Date();
    // One atomic transition wins, even when there is no local worker to abort.
    const task = await Task.findOneAndUpdate(
        { ...owner, status: { $in: ACTIVE_TASK_STATUSES } },
        [{ $set: {
            status: "cancelled", completedAt, error: "",
            durationMs: { $max: [0, { $subtract: [completedAt, { $ifNull: ["$startedAt", completedAt] }] }] },
            executionLogs: { $slice: [{ $concatArrays: [
                { $ifNull: ["$executionLogs", []] },
                [{ timestamp: completedAt, type: "cancelled", message: "Task cancelled by user." }]
            ] }, -100] }
        } }],
        { updatePipeline: true, returnDocument: "after" }
    ).lean();

    if (!task) {
        const current = await Task.findOne(owner).select("status").lean();
        if (!current) return res.status(404).json({ error: "Task not found." });
        if (current.status !== "cancelled") return res.status(409).json({ error: "Task is no longer active." });
        return res.json({ ok: true, status: "cancelled" });
    }
    cancelRunningTask(req.user._id, task.runId || task._id);
    res.json({ ok: true, status: task.status });
}

// Reset a task and run it again
export async function retryTask(req, res){
    const oldTask = await Task.findOne({_id: req.params.id, userId: req.user._id});
    if(!oldTask) return res.status(404).json({error: "Task not found."});

    if(!hasTaskCapacity(req.user._id)){
        return res.status(429).json({error: `Concurrent task limit (${MAX_CONCURRENT_TASKS_PER_USER}) reached. Wait for a running task to finish.`});
    }

    if (!["failed", "cancelled"].includes(oldTask.status)) return res.status(409).json({error: "Only failed or cancelled tasks can be retried."});
    oldTask.$where = {status: oldTask.status, runId: oldTask.runId};
    Object.assign(oldTask, {
        runId: randomUUID(),
        status: "pending",
        error: "",
        finalResult: "",
        startedAt: null,
        completedAt: null,
        durationMs: 0,
    });

    // Older runs wrote an empty start entry that fails validation on save.
    oldTask.executionLogs = oldTask.executionLogs.filter(log => log.type || log.message);
    oldTask.executionLogs.push({
        timestamp: new Date(),
        type: "created",
        message: "Task reset by user"
    });
    await oldTask.save();

    setImmediate(() => startTaskExecution(oldTask._id, req.user._id, oldTask.runId).catch(() => {}));
    res.json({task: oldTask});
}

// Delete a task and its generated files
export async function deleteTask(req, res){
    const task = await Task.findOne({_id: req.params.id, userId: req.user._id});
    if(!task) return res.status(404).json({error: "Task not found."});

    if (task.status === "running") cancelRunningTask(req.user._id, task.runId || task._id);
    await FileRecord.deleteMany({taskId: task._id, userId: req.user._id});
    await task.deleteOne();
    res.json({success: true});
}
