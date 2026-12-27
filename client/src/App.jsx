import { lazy, Suspense } from "react";
import { LoadingState } from "./components/ui/LoadingState.jsx";
import { LandingPage } from "./pages/LandingPage.jsx";
import { Route, Routes, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { ProtectedRoute } from "./components/layout/ProtectedRoute.jsx";
import { LoginPage } from "./pages/LoginPage.jsx";
const BotsPage = lazy(() => import("./pages/BotsPage.jsx").then(module => ({ default: module.BotsPage })));
const BotWizardPage = lazy(() => import("./pages/BotWizardPage.jsx").then(module => ({ default: module.BotWizardPage })));
const BotChatPage = lazy(() => import("./pages/BotChatPage.jsx").then(module => ({ default: module.BotChatPage })));
const TasksPage = lazy(() => import("./pages/TasksPage.jsx").then(module => ({ default: module.TasksPage })));
const TaskDetailPage = lazy(() => import("./pages/TaskDetailPage.jsx").then(module => ({ default: module.TaskDetailPage })));
const FilesPage = lazy(() => import("./pages/FilesPage.jsx").then(module => ({ default: module.FilesPage })));

export default function App() {
    return (
        <>
            <Toaster position="bottom-right" toastOptions={{ style: { fontSize: "13px", borderRadius: "10px", background: "#18181b", color: "#f4f4f5", border: "1px solid #27272a" } }} />
            <Suspense fallback={<LoadingState message="Opening workspace..." />}>
            <Routes>
                <Route path="/login/*" element={<LoginPage />} />
                <Route path="/signup/*" element={<LoginPage mode="signup" />} />
                <Route path="/" element={<LandingPage />} />
                <Route element={<ProtectedRoute />}>
                    <Route path="/bots" element={<BotsPage />} />
                    <Route path="/bots/new" element={<BotWizardPage />} />
                    <Route path="/bots/:botId/chat" element={<BotChatPage />} />
                    <Route path="/tasks" element={<TasksPage />} />
                    <Route path="/tasks/:id" element={<TaskDetailPage />} />
                    <Route path="/files" element={<FilesPage />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </Suspense>
        </>
    );
}
