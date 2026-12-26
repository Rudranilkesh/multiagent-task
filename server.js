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

app.use(cors({origin, credentials: true}));
app.use(express.json());
app.use("/api", clerkMiddleware({ authorizedParties: [origin] }));

app.get("/", (_req, res) => res.send("server is Live"));
app.use("/api/auth", authRouter);
app.use("/api/bots", (await import('./routes/botRoutes.js')).default);
app.use("/api/files", fileRouter);
app.use("/api/tasks", taskRouter);
app.use("/api/chat", chatRouter);

app.use(errorHandler);
await connectDB();

const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`Server is running on port ${port}`));
