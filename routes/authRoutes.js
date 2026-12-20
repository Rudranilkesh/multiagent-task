import { Router } from "express";
import { register, login, logout, me } from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";

const authRouter = Router();


authRouter.post("/register", register);
authRouter.post("/login", login);
authRouter.post("/logout",requireAuth, logout);
authRouter.get("/me", requireAuth, me);

export default authRouter;
