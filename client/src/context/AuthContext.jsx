import { createContext, useContext, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { api } from "../services/api.js";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        const interceptor = api.interceptors.response.use(undefined, (err) => {
            if (err.response?.status === 401) setUser(null);
            return Promise.reject(err);
        });

        async function restoreSession() {
            try {
                const data = await api.get("/api/auth/me", { signal, timeout: 10000 });
                if (!signal.aborted) setUser(data.user);
            } catch (err) {
                if (!signal.aborted && err.response?.status !== 401) {
                    toast.error("Could not check your session. Please try again.");
                }
            } finally {
                if (!signal.aborted) setLoading(false);
            }
        }

        restoreSession();
        return () => {
            controller.abort();
            api.interceptors.response.eject(interceptor);
        };
    }, []);

    async function login(email, password) {
        const data = await api.post("/api/auth/login", { email, password });
        setUser(data.user);
        return data.user;
    }

    async function signup(name, email, password, verificationToken) {
        const data = await api.post("/api/auth/register", { name, email, password, verificationToken });
        // The first request sends an email. Only verification creates a session.
        if (data.user) setUser(data.user);
        return data;
    }

    async function logout() {
        try {
            await api.post("/api/auth/logout");
            setUser(null);
        } catch (err) {
            if (err.response?.status !== 401) toast.error("Could not sign out. Please try again.");
        }
    }

    return (
        <AuthContext.Provider value={{ user, loading, login, signup, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const auth = useContext(AuthContext);
    if (!auth) throw new Error("useAuth must be used within AuthProvider");
    return auth;
}
