import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { DashboardPage } from "./DashboardPage.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const examples = [
    ["Research", "Compare three competitors and cite your sources."],
    ["Writing", "Turn this research into a one-page brief."],
    ["Automation", "Collect product prices and export a CSV."],
];

export function Brand() {
    return <Link className="orbit-brand" to="/"><img src="/logo.svg" alt="" />Agentra</Link>;
}

export function Tagline() {
    return <h1>One workspace.<br />Many agents.</h1>;
}

export function LandingPage() {
    const { user } = useAuth();
    const [index, setIndex] = useState(0);
    if (user) return <DashboardPage />;
    const change = direction => setIndex(i => (i + direction + examples.length) % examples.length);

    return (
        <main className="orbit-home crossing">
            <header>
                <Brand />
                <Link to="/login" className="orbit-link">Sign in <ArrowUpRight size={17} /></Link>
            </header>
            <section className="orbit-intro">
                <Tagline />
                <p>Build AI agents to research the web, write reports, and automate tasks in one workspace.</p>
                <Link to="/signup" className="orbit-start">Get started <ArrowRight size={20} /></Link>
            </section>
            <section className="orbit-examples" aria-label="Example commands">
                <div aria-live="polite">
                    <span>0{index + 1} &nbsp; / &nbsp; {examples[index][0]}</span>
                    <p>{examples[index][1]}</p>
                </div>
                <div className="flex gap-2">
                    <button aria-label="Previous command" onClick={() => change(-1)}><ChevronLeft size={18} /></button>
                    <button aria-label="Next command" onClick={() => change(1)}><ChevronRight size={18} /></button>
                </div>
            </section>
        </main>
    );
}
