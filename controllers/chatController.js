
import Bot from "../models/Bot.model.js";
import { ChatSession } from "../models/ChatSession.js";
import { runAIchat } from "../services/agentEngine.js";
import { FileRecord } from "../models/FileRecord.model.js";

import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { hasTaskCapacity, TOOL_TIMEOUT_MS, withTaskController } from "../data/assets.js";

function staleTurn(){
    return Object.assign(new Error("Chat was cleared or deleted."), {status: 409});
}

async function openChat(req){
    const userId = req.user._id;
    const owner = {_id: req.params.botId, userId};
    const bot = await Bot.findOne(owner).select("+chatEpoch").lean();
    if (!bot) return null;
    const {chatEpoch = null, ...publicBot} = bot;
    const filter = {userId, botId: bot._id};
    let session = await ChatSession.findOne(filter).sort({updatedAt: -1, _id: -1});
    // A clear may have replaced the session between the two reads.
    if (session && !await Bot.exists({...owner, chatEpoch})) throw staleTurn();
    if (!session && req.method === "POST"){
        // Serialize first creation on the bot. Never retry into a newer clear epoch.
        session = await Bot.db.transaction(async tx => {
            const lock = await Bot.updateOne({...owner, chatEpoch}, {$inc: {__v: 1}},
                {session: tx, timestamps: false});
            if (!lock.matchedCount) throw staleTurn();
            return ChatSession.findOneAndUpdate(filter, {$setOnInsert: {...filter, messages: []}},
                {upsert: true, returnDocument: "after", session: tx, sort: {updatedAt: -1, _id: -1}});
        });
    }
    return {bot: publicBot, session};
}

export async function getOrCreateBotChat(req, res){
    const chat = await openChat(req);
    if (!chat) return res.status(404).json({error: "Bot not found."});
    res.json(chat);
}

export async function sendChatMessage(req, res){
    const messageText = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!messageText) return res.status(400).json({error: "Message cannot be empty."});

    const userId = req.user._id;
    if (!hasTaskCapacity(userId)) return res.status(429).json({error: "Concurrent task limit reached."});
    return withTaskController(userId, "chat:" + randomUUID(), async controller => {
        const deadline = AbortSignal.timeout(TOOL_TIMEOUT_MS);
        const signal = AbortSignal.any([controller.signal, deadline]);
        const disconnect = () => controller.abort("cancelled_by_user");
        res.once("close", disconnect);
        if (res.destroyed) disconnect();
        try {
            const chat = await openChat(req);
            if (!chat) return res.status(404).json({error: "Bot not found."});
            signal.throwIfAborted();
            const turnResult = await runAIchat({
                user: req.user, bot: chat.bot, chatSession: chat.session, userMessage: messageText, signal
            });
            const reply = {
                role: "assistant",
                content: turnResult.content,
                toolCalls: turnResult.toolCalls || [],
                generatedFiles: turnResult.generatedFiles || [],
                timestamp: new Date(),
            };
            const messages = [{role: "user", content: messageText, timestamp: new Date()}, reply];
            // The original session ID fences cleared turns. Never upsert a reply.
            const session = await Bot.db.transaction(async tx => {
                signal.throwIfAborted();
                const updated = await ChatSession.findOneAndUpdate(
                    {_id: chat.session._id, userId, botId: chat.bot._id},
                    {$push: {messages: {$each: messages, $slice: -100}}},
                    {returnDocument: "after", session: tx, runValidators: true}
                );
                if (!updated) throw staleTurn();
                if (turnResult.pendingFiles?.length) {
                    await FileRecord.insertMany(turnResult.pendingFiles, {session: tx});
                }
                signal.throwIfAborted();
                return updated;
            });
            res.json({session, reply});
        } catch (error) {
            if (deadline.aborted) return res.status(504).json({error: "Chat timed out."});
            throw error;
        } finally {
            res.off("close", disconnect);
        }
    });
}

export async function clearBotChat(req, res){
    const filter = {userId: req.user._id, botId: req.params.botId};
    await Bot.db.transaction(async session => {
        await Bot.updateOne({_id: filter.botId, userId: filter.userId},
            {$set: {chatEpoch: new Types.ObjectId()}}, {session, timestamps: false});
        await ChatSession.deleteMany(filter, {session});
        await FileRecord.deleteMany({...filter, taskId: null}, {session});
    });
    res.json({ok: true});
}
