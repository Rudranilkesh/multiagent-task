import { listParams } from "../middleware/requests.js";
import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { listFiles, downloadFile, deleteFile } from "../controllers/fileController.js";

const fileRouter = Router();

fileRouter.use(requireAuth);

fileRouter.get('/', listParams, listFiles);
fileRouter.get('/:id/download', downloadFile);
fileRouter.delete('/:id', deleteFile);

export default fileRouter;
