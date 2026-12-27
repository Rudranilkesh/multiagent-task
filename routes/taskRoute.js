import { listParams, validateTask } from "../middleware/requests.js";
import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { getDashboardStats, getTask, createTask, listTasks, cancelTask, retryTask, deleteTask } from "../controllers/taskController.js";

const taskRouter = Router();

taskRouter.use(requireAuth);

taskRouter.get("/dashboard", getDashboardStats);
taskRouter.get("/", listParams, listTasks);
taskRouter.post("/", validateTask, createTask);
taskRouter.get("/:id", getTask);
taskRouter.post("/:id/cancel", cancelTask);
taskRouter.post("/:id/retry", retryTask);
taskRouter.delete("/:id", deleteTask);

export default taskRouter;