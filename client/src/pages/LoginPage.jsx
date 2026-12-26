import { Brand, Tagline } from "./LandingPage.jsx";
import { SignIn, SignUp } from "@clerk/react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export function LoginPage({ mode }) {
    const { user } = useAuth();
    const location = useLocation();
    const from = location.state?.from;
    if (user) return <Navigate to={from || "/"} replace />;

    return (
        <main className="orbit-auth">
            <section className="crossing">
                <Brand />
                <Tagline />
            </section>
            <section className="orbit-form">
                {mode === "signup" ? (
                    <SignUp routing="path" path="/signup" signInUrl="/login" />
                ) : (
                    <SignIn routing="path" path="/login" signUpUrl="/signup" fallbackRedirectUrl={from?.pathname || "/"} />
                )}
            </section>
        </main>
    );
}

export default LoginPage;
