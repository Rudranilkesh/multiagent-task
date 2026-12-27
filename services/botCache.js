import { randomUUID } from "node:crypto";
import { createClient } from "redis";
import Bot from "../models/Bot.model.js";

let redis;
let collectionId;
export function stopCache() {
    if (redis?.isOpen) redis.destroy();
    redis = undefined;
}

export async function startCache() {
    if (!process.env.REDIS_URL || redis) return;
    try {
        await Bot.init();
        const [collection] = await Bot.db.db.listCollections({ name: Bot.collection.name }).toArray();
        collectionId = collection?.info?.uuid?.toString("hex");
        if (!collectionId) throw new Error("Missing collection UUID");
    } catch {
        console.warn("Bot collection identity unavailable. Redis cache disabled.");
        return;
    }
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

const key = userId => `agentra:${Bot.db.name}:${collectionId}:bots:${userId}`;

export async function invalidateBots(userId) {
    if (redis?.isReady) await redis.del(key(userId)).catch(() => {});
}

export async function botSummaries(userId) {
    const cacheKey = key(userId);
    // Claim a miss before reading MongoDB. DEL revokes the claim across workers.
    const token = "loading:" + randomUUID();
    let claimed = false;
    if (redis?.isReady) {
        const cached = await redis.get(cacheKey).catch(() => null);
        if (cached && !cached.startsWith("loading:")) {
            try { return JSON.parse(cached); } catch { await invalidateBots(userId); }
        }
        claimed = await redis.set(cacheKey, token, { NX: true, EX: 30 }).catch(() => null);
    }
    const bots = await Bot.find({userId}).select("name avatar").sort({createdAt: -1, _id: -1}).lean();
    if (claimed && redis?.isReady) {
        await redis.eval(
            "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('SET', KEYS[1], ARGV[2], 'EX', 30) end",
            { keys: [cacheKey], arguments: [token, JSON.stringify(bots)] }
        ).catch(() => {});
    }
    return bots;
}
