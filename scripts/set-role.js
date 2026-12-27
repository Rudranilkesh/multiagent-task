import "dotenv/config.js";
import mongoose from "mongoose";
import { User } from "../models/User.models.js";

const [clerkId, role] = process.argv.slice(2);
if (!/^user_[A-Za-z0-9]+$/.test(clerkId) || !["viewer", "member"].includes(role)) {
    throw new Error("Usage: npm run role -- <Clerk user ID> <viewer|member>");
}
try {
    await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
    const result = await User.updateOne({ clerkId }, { $set: { role } }, { runValidators: true });
    if (!result.matchedCount) throw new Error("No linked account found.");
    console.log("Role updated to " + role + ". Refresh the client to update its controls.");
} finally {
    await mongoose.disconnect();
}
