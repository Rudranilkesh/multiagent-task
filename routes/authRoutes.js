import { Router } from "express";
import { me } from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";

const authRouter = Router();
authRouter.get("/me", requireAuth, me);

export default authRouter;
