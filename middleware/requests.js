import { z } from "zod";
import { rateLimit } from "express-rate-limit";

const limit = (max, options = {}) => rateLimit({
    windowMs: 60_000, limit: max, standardHeaders: "draft-7", legacyHeaders: false,
    message: { error: "Too many requests. Please try again in a minute." }, ...options
});

export const apiLimit = limit(240);
export const writeLimit = limit(30, { keyGenerator: req => String(req.user._id) });

const bot = z.object({
    name: z.string().trim().min(1).max(100),
    description: z.string().max(500).optional(),
    instructions: z.string().max(6000).optional(),
    avatar: z.string().regex(/^\/character_[1-9]\.(?:png|webp)$/).optional(),
    enabledTools: z.object({
        webSearch: z.boolean(), browser: z.boolean(), apiRequest: z.boolean(),
        reportGeneration: z.boolean(), imageGeneration: z.boolean()
    }).partial().optional()
});

const task = z.object({
    botId: z.string().regex(/^[a-f\d]{24}$/i),
    title: z.string().trim().max(200).optional(),
    description: z.string().trim().min(1).max(8000)
});

function validate(schema) {
    return (req, res, next) => {
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: "Check the submitted fields and try again." });
        req.body = parsed.data;
        next();
    };
}

export const validateBot = validate(bot);
export const validateTask = validate(task);

const query = z.object({
    page: z.string().regex(/^[1-9]\d{0,5}$/).default("1").transform(Number),
    limit: z.string().regex(/^[1-9]\d?$/).default("12").transform(Number).pipe(z.number().max(50)),
    q: z.string().trim().max(80).default(""),
    status: z.enum(["all", "pending", "running", "completed", "failed", "cancelled"]).default("all"),
    format: z.string().regex(/^[a-z0-9]{1,16}$/i).default("all")
}).strict();

export function listParams(req, res, next) {
    const result = query.safeParse(req.query);
    if (!result.success) return res.status(400).json({ error: "Invalid search, filter or page." });
    req.list = result.data;
    req.list.legacy = Object.keys(req.query).length === 0;
    next();
}

export async function paginate(req, model, filter, fields, projection, populate = []) {
    const { page, limit, q } = req.list;
    if (q) {
        const literal = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        filter.$or = fields.map(field => ({ [field]: literal }));
    }
    const rows = model.find(filter).select(projection).sort({ createdAt: -1, _id: -1 });
    if (!req.list.legacy) rows.skip((page - 1) * limit).limit(limit);
    for (const [path, select] of populate) {
        rows.populate({path, select, match: {userId: req.user._id}});
    }
    if (req.list.legacy) return { items: await rows.lean() };
    const [items, total] = await Promise.all([rows.lean(), model.countDocuments(filter)]);
    return { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}
