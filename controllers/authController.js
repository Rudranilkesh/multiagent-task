import { User } from "../models/User.models.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const registrationAudience = "registration-email";
const dummyPasswordHash = "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

async function sendRegistrationVerification(email, jwtSecret) {
    const url = process.env.AUTH_EMAIL_RELAY_URL;
    const relayToken = process.env.AUTH_EMAIL_RELAY_TOKEN;
    if (!url || !relayToken) return false;

    const verificationToken = jwt.sign({}, jwtSecret, {
        audience: registrationAudience,
        subject: email,
        expiresIn: "15m"
    });
    try {
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${relayToken}` },
            body: JSON.stringify({ email, verificationToken }),
            redirect: "error",
            signal: AbortSignal.timeout(5000)
        });
        await response.body?.cancel();
        return response.ok;
    } catch {
        return false;
    }
}

export async function register(req, res){
    const {name, email: rawEmail, password, verificationToken} = req.body ?? {};
    if (typeof password !== "string" || password.length === 0) {
        return res.status(400).json({message: "Password must be a nonempty string"});
    }
    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
    if (email.length > 255 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(email)) {
        return res.status(400).json({message: "A valid email address is required"});
    }

    const {jwtSecret} = req.app.locals;
    if (verificationToken === undefined) {
        // Send the same challenge for every address without querying accounts.
        if (!await sendRegistrationVerification(email, jwtSecret)) {
            return res.status(503).json({message: "Email verification is temporarily unavailable"});
        }
        return res.status(202).json({message: "Check your email to complete registration"});
    }

    try {
        jwt.verify(verificationToken, jwtSecret, {audience: registrationAudience, subject: email});
    } catch {
        return res.status(400).json({message: "Invalid or expired email verification token"});
    }

    await User.init();
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({name, email, passwordHash});

    const token = jwt.sign({userId: user._id}, jwtSecret, {expiresIn: "7d"});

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

// Verify user credentials and return an auth token
export async function login(req, res){
    const {email, password} = req.body ?? {};
    if (typeof email !== "string" || typeof password !== "string" || password.length === 0) {
        return res.status(401).json({message:"Invalid credentials"});
    }
    const user = await User.findOne({email});
    // Run bcrypt for unknown addresses too to reduce timing differences.
    const isMatch = await bcrypt.compare(password, user?.passwordHash ?? dummyPasswordHash);
    if(!user || !isMatch){
        return res.status(401).json({message:"Invalid credentials"});
    }

    const token = jwt.sign({userId: user._id}, req.app.locals.jwtSecret, {expiresIn: "7d"});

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
