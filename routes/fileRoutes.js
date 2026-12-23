import { Router } from "express";
import { listFiles } from "../controllers/fileController";


const fileRouter = Router();

fileRouter.use(requireAuth);

fileRouter.get('/', listFiles);
fileRouter.get('/:id/download', downloadFile);
fileRouter.delete('/:id', deleteFile);

export default fileRouter;