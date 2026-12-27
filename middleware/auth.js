import { writeLimit } from "./requests.js";
import { clerkClient, getAuth } from "@clerk/express";
import { User } from "../models/User.models.js";

export async function syncUser(profile) {
    const primary = profile.primaryEmailAddress;
    if (primary?.verification?.status !== "verified") {
        throw Object.assign(new Error("Verify your primary email before continuing."), { status: 403 });
    }
    const clerkId = profile.id;
    const email = primary.emailAddress.toLowerCase().trim();
    const name = ([profile.firstName, profile.lastName].filter(Boolean).join(" ").trim()
        || profile.username || email.split("@")[0]).slice(0, 100);

    await User.init();
    const existing = await User.findOne({ clerkId });
    if (existing) {
        existing.set({ email, name });
        if (existing.isModified()) await existing.save();
        return existing;
    }

    // Claim a legacy account only once, using the verified Clerk primary email.
    try {
        return await User.findOneAndUpdate(
            { email, clerkId: { $exists: false } },
            { $set: { clerkId, email, name } },
            { upsert: true, returnDocument: "after", runValidators: true }
        );
    } catch (error) {
        if (error.code !== 11000) throw error;
        const concurrent = await User.findOne({ clerkId });
        if (!concurrent) throw Object.assign(new Error("Email already linked to another account."), { status: 409 });
        return concurrent;
    }
}

export async function requireAuth(req, res, next) {
    const { userId, sessionId } = getAuth(req);
    if (!userId || !sessionId) return res.status(401).json({ error: "Unauthorized" });

    const local = req.baseUrl === "/api/auth" ? null : await User.findOne({ clerkId: userId }).lean();
    if (local) req.user = local;
    else {
        const profile = await clerkClient.users.getUser(userId);
        req.user = (await syncUser(profile)).toObject();
    }
    req.role = req.user.role ?? "member";
    if (["GET", "HEAD"].includes(req.method)) return next();
    if (req.role !== "member") return res.status(403).json({ error: "This account is read-only." });
    if (!req.headers.authorization?.startsWith("Bearer ")) {
        return res.status(401).json({ error: "A Clerk session token is required." });
    }
    return writeLimit(req, res, next);
}
