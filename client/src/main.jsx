import { ClerkProvider } from "@clerk/react";
import { AuthProvider } from "./context/AuthContext.jsx";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./index.css";
import { BrowserRouter } from "react-router-dom";

createRoot(document.getElementById("root")).render(
    <BrowserRouter>
        <ClerkProvider publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
            appearance={{
                variables: {
                    colorPrimary: "#D7ECF4", colorPrimaryForeground: "#0A0B0F",
                    colorBackground: "#101422", colorForeground: "#F3F9FF",
                    colorMutedForeground: "#ADBED8", colorInput: "#0A0B0F",
                    colorInputForeground: "#F3F9FF", colorNeutral: "#D7ECF4",
                    fontFamily: "Inter, system-ui, sans-serif", borderRadius: "0.8rem"
                }
            }}
            signInUrl="/login" signUpUrl="/signup" afterSignOutUrl="/login">
            <AuthProvider>
                <App />
            </AuthProvider>
        </ClerkProvider>
    </BrowserRouter>
);
