import { useEffect, useState, useRef } from "react";
import toast from "react-hot-toast";
import { fetchPrivateFile } from "../../services/api.js";

export async function downloadFile(fileId, name) {
    try {
        const blob = await fetchPrivateFile(fileId);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
        toast.error("Could not download this file.");
    }
}

export function PrivateImage({ fileId, alt, className }) {
    const frame = useRef(null);
    const [src, setSrc] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        let url;
        setSrc("");
        async function load() {
            const blob = await fetchPrivateFile(fileId, controller.signal);
            if (!controller.signal.aborted) {
                url = URL.createObjectURL(blob);
                setSrc(url);
            }
        }
        const observer = new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting) return;
            observer.disconnect();
            load().catch(() => { if (!controller.signal.aborted) setSrc(null); });
        }, { rootMargin: "200px" });
        observer.observe(frame.current);
        return () => {
            observer.disconnect();
            controller.abort();
            if (url) URL.revokeObjectURL(url);
        };
    }, [fileId]);

    return (
        <div ref={frame} className="grid h-48 w-full place-items-center rounded-xl bg-zinc-950 sm:h-64">
            {src === null ? <span className="text-xs text-zinc-400">Preview unavailable</span>
                : src && <img loading="lazy" decoding="async" src={src} alt={alt} className={className + " h-full w-full min-h-0"} />}
        </div>
    );
}
