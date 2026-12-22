import { Router } from 'express';
import { listBots, getBot, createBot, deleteBot } from '../controllers/botController.js';
import { requireAuth } from '../middleware/auth.js';

const botRouter = Router();

botRouter.use(requireAuth); // Ensure the user is authenticated for all bot routes

botRouter.get('/', listBots);
botRouter.get('/:id', getBot);
botRouter.post('/', createBot);
botRouter.delete('/:id', deleteBot);

export default botRouter;