import { useEffect, useState } from "react";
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
    const [src, setSrc] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        let url;
        setSrc("");
        fetchPrivateFile(fileId, controller.signal).then(blob => {
            if (!controller.signal.aborted) {
                url = URL.createObjectURL(blob);
                setSrc(url);
            }
        }).catch(() => {
            if (!controller.signal.aborted) setSrc(null);
        });
        return () => {
            controller.abort();
            if (url) URL.revokeObjectURL(url);
        };
    }, [fileId]);

    if (src === null) return <span className="text-xs text-zinc-400">Preview unavailable</span>;
    return src && <img src={src} alt={alt} className={className} />;
}
