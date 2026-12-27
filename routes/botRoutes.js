import { botSummaries } from "../services/botCache.js";
import { listParams, validateBot } from "../middleware/requests.js";
import { Router } from 'express';
import { listBots, getBot, createBot, deleteBot } from '../controllers/botController.js';
import { requireAuth } from '../middleware/auth.js';

const botRouter = Router();

botRouter.use(requireAuth); // Ensure the user is authenticated for all bot routes

botRouter.get('/', listParams, listBots);
botRouter.get("/options", async (req, res) => res.json({ bots: await botSummaries(req.user._id) }));
botRouter.get('/:id', getBot);
botRouter.post('/', validateBot, createBot);
botRouter.delete('/:id', deleteBot);

export default botRouter;