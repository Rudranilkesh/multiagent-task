import { useAuth } from "../context/AuthContext.jsx";
import { LoadingState } from "../components/ui/LoadingState.jsx";
import { useState } from "react";
import { useLocation, Navigate } from "react-router-dom";
import { MailIcon, LockIcon, UserIcon } from "lucide-react";
import toast from "react-hot-toast";
import { Input } from "../components/ui/Input.jsx";
import { Button } from "../components/ui/Button.jsx";

export function LoginPage({ mode }) {
    const location = useLocation();
    const { user, loading, login, signup } = useAuth();
    const [verificationToken, setVerificationToken] = useState(null);
    const verifying = verificationToken !== null;

    const [isRegister, setIsRegister] = useState(false);
    const [form, setForm] = useState({ name: "", email: "", password: "" });
    const [error, setError] = useState("");
    const [isLoading, setIsLoading] = useState(false);

    if (loading) return <LoadingState message="Checking session..." />;
    if (user) return <Navigate to={location.state?.from || "/"} replace />;

    const updateField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");

        if (isRegister) {
            if (form.name.trim().length < 2) return setError("Name must be at least 2 characters.");
            if (!form.email.trim()) return setError("Please enter your email.");
            if (form.password.length < 8) return setError("Password must be at least 8 characters.");

            setIsLoading(true);
            try {
                const result = await signup(form.name.trim(), form.email.trim(), form.password, verificationToken?.trim());
                if (!result.user) {
                    setVerificationToken("");
                    toast.success(result.message || "Check your email to complete registration.");
                    return;
                }
                toast.success("Account created!");
            } catch (err) {
                setError(err.response?.data?.message || err.response?.data?.error || err.message || "Failed to create account.");
            } finally {
                setIsLoading(false);
            }
        } else {
            if (!form.email.trim() || !form.password) return setError("Please enter your email and password.");

            setIsLoading(true);
            try {
                await login(form.email.trim(), form.password);
                toast.success("Welcome back!");
            } catch (err) {
                setError(err.response?.data?.message || err.response?.data?.error || err.message || "Failed to sign in.");
            } finally {
                setIsLoading(false);
            }
        }
    };

    return (
        <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col md:flex-row">
            {/* Left Hero Brand Panel */}
            <div className="md:w-1/2 p-8 md:p-12 lg:p-16 bg-linear-to-br from-zinc-900 via-zinc-950 to-blue-950/40 border-b md:border-b-0 md:border-r border-zinc-800 flex flex-col justify-between relative overflow-hidden">
                <div className="absolute inset-0 bg-[url('/pattern.svg')] invert opacity-10 z-10"></div>
                <div className="relative z-10 flex items-center gap-3">
                    <img src="/logo.svg" className="max-h-9" alt="GreatBot Logo" />
                    <span className="text-3xl font-medium tracking-tight text-zinc-100">GreatBot</span>
                </div>

                <div className="relative z-10 my-12 space-y-6">
                    <h2 className="text-3xl md:text-4xl lg:text-5xl tracking-tight text-zinc-100 leading-normal">
                        Secure, Simple & Fast <br />
                        <span className="text-blue-400 lg:text-6x uppercase font-medium">AI Agents.</span>
                    </h2>
                    <p className="text-sm md:text-base text-zinc-400 max-w-md leading-relaxed">Deploy intelligent bots that browse the web, execute complex multi-step tasks, organize files, and automate workflows effortlessly.</p>
                </div>

                <div className="relative z-10 text-sm text-zinc-500">© 2026 GreatBot. All rights reserved.</div>
            </div>

            {/* Right Auth Form */}
            <div className="md:w-1/2 p-8 md:p-12 lg:p-16 flex items-center justify-center bg-zinc-950">
                <div className="w-full max-w-md space-y-6">
                    <div>
                        <h3 className="text-2xl font-medium text-zinc-100">{verifying ? "Verify your email" : isRegister ? "Create an account" : "Welcome back"}</h3>
                        <p className="text-sm text-zinc-400 mt-1">{verifying ? "Paste the verification token sent to " + form.email : isRegister ? "Enter your details below to get started with autonomous bots" : "Enter your credentials to access your workspace"}</p>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400">{error}</div>}

                        {verifying ? (
                            <Input label="Verification token" autoComplete="one-time-code" value={verificationToken} onChange={(e) => setVerificationToken(e.target.value)} required />
                        ) : (
                            <>
                                {isRegister && <Input label="Full Name" icon={UserIcon} placeholder="Alex Morgan" value={form.name} onChange={(e) => updateField("name", e.target.value)} autoComplete="name" required />}

                                <Input label="Email Address" type="email" icon={MailIcon} placeholder="you@example.com" value={form.email} onChange={(e) => updateField("email", e.target.value)} autoComplete="email" required />

                                <Input label="Password" type="password" icon={LockIcon} placeholder="••••••••" value={form.password} onChange={(e) => updateField("password", e.target.value)} autoComplete={isRegister ? "new-password" : "current-password"} required />

                            </>
                        )}

                        <Button type="submit" variant="primary" className="w-full py-3 h-11" isLoading={isLoading}>
                            <span className="font-medium">{verifying ? "Verify and sign in" : isRegister ? "Register Account" : "Sign In"}</span>
                        </Button>
                    </form>

                    <div className="text-center pt-2">
                        {verifying && (
                            <button type="button" disabled={isLoading} className="text-sm text-blue-400 mb-3 hover:underline" onClick={() => {
                                setVerificationToken(null);
                                setError("");
                            }}>Change details or request another token</button>
                        )}
                        {isRegister ? (
                            <p className="text-[13px] text-zinc-400">
                                Already have an account?{" "}
                                <button
                                    type="button" disabled={isLoading}
                                    onClick={() => {
                                        setVerificationToken(null);
                                        setIsRegister(false);
                                        setError("");
                                    }}
                                    className="text-blue-400 font-medium hover:underline cursor-pointer"
                                >
                                    Sign in here
                                </button>
                            </p>
                        ) : (
                            <p className="text-[13px] text-zinc-400">
                                Don&apos;t have an account yet?{" "}
                                <button
                                    type="button" disabled={isLoading}
                                    onClick={() => {
                                        setIsRegister(true);
                                        setError("");
                                    }}
                                    className="text-blue-400 font-medium hover:underline cursor-pointer"
                                >
                                    Create account
                                </button>
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default LoginPage;
