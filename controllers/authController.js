import { User } from "../models/User.models.js";
import bcrypt from "bcrypt";
// register a new user and return an auth token
export async function singup(req, res){
    const {name, email, password} = req.body;
    if(await User.exists({email})){
        return res.status(409).json({message:"User already exists"});
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({name, email, passwordHash});

    const token = jwt.sign({userId: user._id}, process.env.JWT_SECRET, {expiresIn: "7d"});

    res.cookie("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });
    res.json({ user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt
    },token})
}

// Verify user crecentials and return an auth token
export async function login(req, res){
    const {email, password} = req.body;
    const user = await User.findOne({email});
    if(!user){
        return res.status(404).json({message:"User not found"});
    }
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if(!isMatch){
        return res.status(401).json({message:"Invalid credentials"});
    }

    const token = jwt.sign({userId: user._id}, process.env.JWT_SECRET, {expiresIn: "7d"});

    res.cookie("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });
    res.json({ user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt
    },token})
}

//Clear the auth cookie and log the user out
export async function logout(_req, res){
    res.clearCookie("token", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/"
    });
    res.json({message: "Logged out successfully"});
}

//Return the currently logged-in user's profile
export async function me(req, res){
    const {_id: id, name,email, createdAt} = req.user;
    res.json({user: {id, name, email, createdAt}});
}