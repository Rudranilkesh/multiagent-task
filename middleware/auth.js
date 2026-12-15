import { User } from "../models/User.models.js";
import jwt from "jsonwebtoken";

export async function requireAuth(req, res, next) {
        try {
            const token = req.cookies?.token;
            if(!token){
                return res.status(401).json({error: "Unauthorized"});
            }

            const decoded = jwt.verify(token, req.app.locals.jwtSecret);
            if (!decoded.userId) {
                return res.status(401).json({error: "Unauthorized"});
            }
            const user = await User.findById(decoded.userId).select("-passwordHash").lean()

            if(!user){
                return res.status(401).json({error: "Unauthorized"});
            }

            req.user = user;
            next();
        }
        catch(err){
            return res.status(401).json({error: "Unauthorized"});
        }
}
