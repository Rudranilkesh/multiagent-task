import { paginate } from "../middleware/requests.js";
import { invalidateBots } from "../services/botCache.js";
import { FileRecord } from "../models/FileRecord.model.js";
import Bot from '../models/Bot.model.js'
import { ChatSession } from '../models/ChatSession.js'
// List all bots belonging to the current user

export async function listBots(req, res){
    const { items, pagination } = await paginate(req, Bot, {userId: req.user._id},
        ["name", "description"], "name avatar description instructions enabledTools createdAt");
    res.json({ bots: items, pagination });
}

//get a single bot by id for the current user
export async function getBot(req, res){
    const bot = await Bot.findOne({_id: req.params.id, userId: req.user._id}).lean();
    if(!bot) return res.status(404).json({error: "Bot not found"});
    res.json({bot});
}

//create a new bot with the given settings
export async function createBot(req, res){
    const bot = await Bot.create({...req.body, userId: req.user._id});
    await invalidateBots(req.user._id);
    res.status(201).json({bot});
}

//delete a bot and its chat history
export async function deleteBot(req, res){

    const userId = req.user._id;
    const deleted = await Bot.db.transaction(async session => {
        const bot = await Bot.findOneAndDelete({_id: req.params.id, userId}, {session});
        if(!bot) return false;
        await ChatSession.deleteMany({botId: bot._id, userId}, {session});
        await FileRecord.deleteMany({botId: bot._id, userId, taskId: null}, {session});
        return true;
    });
    if(!deleted) return res.status(404).json({error: "Bot not found"});
    await invalidateBots(userId);
    res.json({message: "Bot deleted"});
}
