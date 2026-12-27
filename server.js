import compression from "compression";
import { apiLimit } from "./middleware/requests.js";
import { startCache } from "./services/botCache.js";
import express from 'express';
import cors from 'cors';
import { clerkMiddleware } from '@clerk/express';
import "dotenv/config.js";
import { errorHandler } from './data/assets.js';
import connectDB from './config/db.js';
import authRouter from './routes/authRoutes.js';
import fileRouter from './routes/fileRoutes.js';
import taskRouter from './routes/taskRoute.js';
import chatRouter from './routes/chatRoutes.js';

const app = express();
const origin = new URL(process.env.CLIENT_URL || "http://localhost:5173").origin;
if (!process.env.CLERK_SECRET_KEY || !process.env.CLERK_PUBLISHABLE_KEY) {
    throw new Error("Clerk server keys are required");
}

if (process.env.NODE_ENV === "production" && (!origin.startsWith("https://") || !process.env.CLERK_SECRET_KEY.startsWith("sk_live_"))) {
    throw new Error("Production requires HTTPS and live Clerk credentials");
}
app.disable("x-powered-by");
app.set("query parser", "simple");
app.use(compression({ threshold: 1024 }));
app.use(cors({origin, credentials: true}));
app.use("/api", apiLimit, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
});
app.use(express.json({ limit: "100kb" }));

// Public liveness probe for uptime monitors and deployment health checks.
// Keep this independent of authentication and database state so it only
// reports whether the HTTP server is reachable.
app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok", service: "agentra-api" });
});

app.use("/api", clerkMiddleware({ authorizedParties: [origin] }));

app.get("/", (_req, res) => res.send("server is Live"));
app.use("/api/auth", authRouter);
app.use("/api/bots", (await import('./routes/botRoutes.js')).default);
app.use("/api/files", fileRouter);
app.use("/api/tasks", taskRouter);
app.use("/api/chat", chatRouter);

app.use(errorHandler);
await connectDB();
await startCache();

const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`Server is running on port ${port}`));
