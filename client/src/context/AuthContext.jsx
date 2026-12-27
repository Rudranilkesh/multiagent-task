import { createContext, useContext, useEffect, useState } from "react";
import { useAuth as useClerkAuth, useUser } from "@clerk/react";
import { api } from "../services/api.js";
import { LoadingState } from "../components/ui/LoadingState.jsx";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const { isLoaded, isSignedIn, sessionId, getToken, signOut } = useClerkAuth();
    const { user: profile } = useUser();
    const [account, setAccount] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const profileKey = profile?.updatedAt?.getTime();
    const logout = () => signOut({ redirectUrl: "/login" });

    useEffect(() => {
        if (!isLoaded || !isSignedIn) {
            setAccount(null);
            return;
        }

        const controller = new AbortController();
        const interceptor = api.interceptors.request.use(async config => {
            const url = new URL(api.getUri(config), window.location.origin);
            const base = new URL(api.defaults.baseURL || "/", window.location.origin);
            if (url.origin !== base.origin) throw new Error("Unexpected API origin");
            const token = await getToken();
            if (!token) throw new Error("Please sign in again.");
            config.headers.set("Authorization", "Bearer " + token);
            return config;
        });

        api.get("/api/auth/me", { signal: controller.signal, timeout: 15000 })
            .then(({ user }) => {
                if (!controller.signal.aborted) setAccount({ sessionId, user });
            })
            .catch(err => {
                if (!controller.signal.aborted) {
                    setAccount({ sessionId, error: err.response?.data?.error || "Could not connect to your account." });
                }
            });

        return () => {
            controller.abort();
            api.interceptors.request.eject(interceptor);
        };
    }, [isLoaded, isSignedIn, sessionId, getToken, attempt, profileKey]);

    const current = isSignedIn && account?.sessionId === sessionId ? account : null;
    const loading = !isLoaded || (isSignedIn && !current);
    if (loading) return (
        <div className="min-h-screen grid place-items-center bg-zinc-950 text-zinc-100">
            <LoadingState message="Checking session..." />
        </div>
    );
    if (current?.error) return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-zinc-950 text-zinc-100">
            <p role="alert">{current.error}</p>
            <button className="cursor-pointer text-blue-400" onClick={() => {
                setAccount(null);
                setAttempt(value => value + 1);
            }}>Try again</button>
            <button className="cursor-pointer" onClick={logout}>Sign out</button>
        </div>
    );

    return (
        <AuthContext.Provider key={sessionId} value={{ user: current?.user || null, canWrite: current?.user?.role === "member", loading, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const auth = useContext(AuthContext);
    if (!auth) throw new Error("useAuth must be used within AuthProvider");
    return auth;
}
