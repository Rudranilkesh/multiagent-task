import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import mongoose from "mongoose";
import { Task } from "../models/Task.model.js";
import { User } from "../models/User.models.js";
import Bot from "../models/Bot.model.js";
import { cancelTask, retryTask } from "../controllers/taskController.js";
import { FileRecord } from "../models/FileRecord.model.js";
import { savePrivateFile } from "../services/storageService.js";
import { finishRun, startTaskExecution } from "../services/agentEngine.js";
import { activeTaskControllers } from "../data/assets.js";

async function call(handler, task, user) {
    const res = {
        code: 200,
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; }
    };
    await handler({params: {id: task.id}, user}, res);
    return res.code;
}

async function until(check) {
    for (let i = 0; i < 160; i++) {
        if (await check()) return;
        await wait(50);
    }
    assert.fail("Timed out waiting for the task state");
}

test("task cancellation persists, aborts the provider and isolates retries", {
    skip: spawnSync("mongod", ["--version"], {windowsHide: true}).status !== 0 && "Requires local mongod",
    timeout: 30000
}, async t => {
    const dir = await mkdtemp(join(tmpdir(), "orq-cancel-"));
    const provider = createServer();
    provider.listen(0, "127.0.0.1");
    await once(provider, "listening");
    const port = provider.address().port;
    const db = spawn("mongod", ["--replSet", "rsTest", "--dbpath", dir, "--port", "0", "--bind_ip", "127.0.0.1"], {windowsHide: true});
    const stopped = once(db, "exit");
    t.after(async () => {
        provider.closeAllConnections();
        provider.close();
        await mongoose.disconnect();
        db.kill();
        await stopped;
        await rm(dir, {recursive: true, force: true});
    });
    let output = "";
    db.stdout.on("data", chunk => { output += chunk; });
    await until(() => output.includes("Waiting for connections") || db.exitCode !== null);
    const line = output.split("\n").find(line => line.includes("Waiting for connections"));
    assert.ok(line, "MongoDB did not start");
    const dbPort = JSON.parse(line).attr.port;
    assert.ok(dbPort > 0);
    const host = "127.0.0.1:" + dbPort;
    const uri = "mongodb://" + host + "/test";
    const setup = await mongoose.mongo.MongoClient.connect(uri + "?directConnection=true");
    try {
        await setup.db("admin").command({replSetInitiate: {_id: "rsTest", members: [{_id: 0, host}]}});
    } finally {
        await setup.close();
    }
    await mongoose.connect(uri + "?replicaSet=rsTest");
    process.env.OPENROUTER_API_KEY = "local-test";
    process.env.OPENROUTER_MODEL_NAME = "test/model";
    process.env.OPENROUTER_BASE_URL = "http://127.0.0.1:" + port;
    let requests = 0;
    let aborted = false;
    provider.on("request", (req, res) => {
        req.resume();
        requests++;
        if (requests === 1) {
            res.once("close", () => { aborted = !res.writableEnded; });
            return;
        }
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({id: "test", model: "test/model", created: 1, object: "chat.completion",
            choices: [{ index: 0, finish_reason: "stop", message: {role: "assistant", content: "Retry succeeded"} }],
            usage: {prompt_tokens: 10, completion_tokens: 2, total_tokens: 12}}));
    });

    const user = await User.create({name: "Owner", email: "owner@example.org"});
    const bot = await Bot.create({userId: user._id, name: "Test"});
    const base = {userId: user._id, botId: bot._id, title: "Test", description: "Say hello"};
    const attempt = await Task.create({...base, status: "running", runId: "first"});
    const pendingFiles = [];
    await savePrivateFile({pendingFiles, userId: user._id, taskId: attempt._id,
        originalName: "report.txt", format: "txt", buffer: Buffer.from("report")});
    assert.equal(await FileRecord.countDocuments(), 0);
    assert.equal(await call(cancelTask, attempt, user), 200);
    const next = await Task.findByIdAndUpdate(attempt.id, {runId: "next", status: "running"}, {returnDocument: "after"});
    await finishRun(attempt, "completed", "late", {pendingFiles});
    assert.equal(await FileRecord.countDocuments(), 0);
    await finishRun(next, "completed", "done", {pendingFiles});
    assert.equal(await FileRecord.countDocuments(), 1);
    assert.equal((await Task.findById(next.id)).status, "completed");

    const queued = await Task.create(base);
    assert.equal(await call(cancelTask, queued, {_id: new mongoose.Types.ObjectId()}), 404);
    assert.equal(await call(cancelTask, queued, user), 200);
    await startTaskExecution(queued._id, user._id);
    assert.equal((await Task.findById(queued.id)).status, "cancelled");
    assert.equal(requests, 0);

    const orphan = await Task.create({...base, status: "running", startedAt: new Date(Date.now() - 2000)});
    await Task.updateOne({_id: orphan._id}, {$push: {executionLogs: {message: ""}}});
    assert.equal(await call(cancelTask, orphan, user), 200);
    assert.equal(await call(cancelTask, orphan, user), 200);
    const saved = await Task.findById(orphan.id);
    assert.equal(saved.status, "cancelled");
    assert.ok(saved.durationMs >= 2000);
    assert.equal(saved.executionLogs.filter(log => log.type === "cancelled").length, 1);

    const running = await Task.create({...base, runId: "original"});
    const work = startTaskExecution(running._id, user._id, running.runId);
    await until(() => requests === 1);
    assert.equal(await call(cancelTask, running, user), 200);
    assert.equal(await call(retryTask, running, user), 200);
    await work;
    await until(() => aborted && !activeTaskControllers.size && requests === 2);
    const retried = await Task.findById(running.id);
    assert.notEqual(retried.runId, running.runId);
    assert.equal(retried.status, "completed", retried.error);
    assert.equal(retried.finalResult, "Retry succeeded");
    assert.equal(retried.executionLogs.filter(log => log.type === "cancelled").length, 1);
    assert.equal(await call(cancelTask, running, user), 409);
});
