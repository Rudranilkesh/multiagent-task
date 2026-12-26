
import Bot from "../models/Bot.model.js";
import { ChatSession } from "../models/ChatSession.js";
import { runAIchat } from "../services/agentEngine.js";
import { FileRecord } from "../models/FileRecord.model.js";

// Load the latest chat session for a bot, or start a new one
export async function getOrCreateBotChat(req, res){
    const bot = await Bot.findOne({_id: req.params.botId, userId: req.user._id}).lean();
    if (!bot) return res.status(404).json({error: "Bot not found."});

    let session = await ChatSession.findOne({userId: req.user._id, botId: bot._id}).sort({
        updatedAt: -1,
    });

    if (!session){
        session = await ChatSession.create({userId: req.user._id, botId: bot._id, messages: []});
    }

    res.json({bot, session});
}

// Send a user message to a bot save the reply
export async function sendChatMessage(req, res){
    const messageText = req.body.message?.trim();
    if (!messageText) return res.status(400).json({error: "Message cannot be empty."});

    const bot = await Bot.findOne({_id: req.params.botId, userId: req.user._id});
    if (!bot) return res.status(404).json({error: "Bot not found."});

    let session = await ChatSession.findOne({userId: req.user._id, botId: bot._id}).sort({
        updatedAt: -1,
    });
    if (!session){
        session = await ChatSession.create({userId: req.user._id, botId: bot._id, messages: []});
    }

    const turnResult = await runAIchat({
        user: req.user,
        bot,
        chatSession: session,
        userMessage: messageText
    });

    const reply = {
        role: "assistant",
        content: turnResult.content,
        toolCalls: turnResult.toolCalls || [],
        generatedFiles: turnResult.generatedFiles || [],
        timestamp: new Date(),
    }

    session.messages.push({role: "user", content: messageText, timestamp: new Date()});
    session.messages.push(reply);
    if (session.messages.length > 100) session.messages = session.messages.slice(-100);
    await session.save();

    res.json({session, reply});
}

// clear all chat message and chat files for a bot
export async function clearBotChat(req, res){
    await ChatSession.deleteMany({userId: req.user._id, botId: req.params.botId});
    await FileRecord.deleteMany({userId: req.user._id, botId: req.params.botId, taskId: null});
    res.json({ok: true});
}
