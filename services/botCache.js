import { createClient } from "redis";
import Bot from "../models/Bot.model.js";

let redis;
export function stopCache() {
    if (redis?.isOpen) redis.destroy();
    redis = undefined;
}

export function startCache() {
    if (!process.env.REDIS_URL || redis) return;
    redis = createClient({
        url: process.env.REDIS_URL,
        disableOfflineQueue: true,
        socket: { connectTimeout: 1000, reconnectStrategy: () => 5000 },
        commandOptions: { timeout: 300 }
    });
    let warned = false;
    redis.on("error", () => {
        if (!warned) console.warn("Redis unavailable. Reading bot summaries from MongoDB.");
        warned = true;
    });
    redis.on("ready", () => { warned = false; });
    redis.connect().catch(() => {});
}

const key = userId => `orqestra:${Bot.db.name}:bots:${userId}`;

export async function invalidateBots(userId) {
    if (redis?.isReady) await redis.del(key(userId)).catch(() => {});
}

export async function botSummaries(userId) {
    const cacheKey = key(userId);
    if (redis?.isReady) {
        const cached = await redis.get(cacheKey).catch(() => null);
        if (cached) {
            try { return JSON.parse(cached); } catch { await invalidateBots(userId); }
        }
    }
    const bots = await Bot.find({userId}).select("name avatar").sort({createdAt: -1, _id: -1}).lean();
    if (redis?.isReady) await redis.set(cacheKey, JSON.stringify(bots), {EX: 30}).catch(() => {});
    return bots;
}
