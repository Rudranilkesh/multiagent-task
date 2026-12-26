import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import "dotenv/config.js";
import { errorHandler } from './data/assets.js';
import connectDB from './config/db.js';
import authRouter from './routes/authRoutes.js';
import fileRouter from './routes/fileRoutes.js';
import taskRouter from './routes/taskRoute.js';
import chatRouter from './routes/chatRoutes.js';

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret?.trim()) {
    throw new Error("JWT_SECRET must be set to a nonempty value");
}

const app = express();
app.locals.jwtSecret = jwtSecret;

app.use(cors({origin: process.env.CLIENT_URL, credentials: true}));
app.use(cookieParser());
app.use(express.json());

app.get("/", (_req, res) => res.send("server is Live"));
app.use("/api/auth", authRouter);
app.use("/api/bots", (await import('./routes/botRoutes.js')).default);
app.use("/api/files", fileRouter);
app.use("/api/tasks", taskRouter);
app.use("/api/chat", chatRouter)

app.use(errorHandler);
connectDB();

const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`Server is running on port ${port}`));
