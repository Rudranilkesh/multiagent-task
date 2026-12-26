import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { clearBotChat, getOrCreateBotChat, sendChatMessage } from "../controllers/chatController.js";

const chatRouter = Router();

chatRouter.use(requireAuth);

chatRouter.get("/:botId", getOrCreateBotChat);
chatRouter.post("/:botId/message", sendChatMessage);
chatRouter.delete("/:botId", clearBotChat);

export default chatRouter;