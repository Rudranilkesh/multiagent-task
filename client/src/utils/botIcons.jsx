export const BOT_AVATAR_OPTIONS = [
    { id: "/character_1.webp", label: "Character 1", image: "/character_1.webp" },
    { id: "/character_2.webp", label: "Character 2", image: "/character_2.webp" },
    { id: "/character_3.webp", label: "Character 3", image: "/character_3.webp" },
    { id: "/character_4.webp", label: "Character 4", image: "/character_4.webp" },
    { id: "/character_5.webp", label: "Character 5", image: "/character_5.webp" },
    { id: "/character_6.webp", label: "Character 6", image: "/character_6.webp" },
    { id: "/character_7.webp", label: "Character 7", image: "/character_7.webp" },
    { id: "/character_8.webp", label: "Character 8", image: "/character_8.webp" },
    { id: "/character_9.webp", label: "Character 9", image: "/character_9.webp" },
];

// Fallback map for legacy icon names stored in older bot records
const LEGACY_AVATAR_MAP = {
    Bot: "/character_1.webp",
    Search: "/character_1.webp",
    Megaphone: "/character_2.webp",
    BarChart3: "/character_3.webp",
    Code2: "/character_4.webp",
    Sparkles: "/character_5.webp",
    FileText: "/character_6.webp",
    Globe: "/character_7.webp",
    Cpu: "/character_8.webp",
    Briefcase: "/character_9.webp",
};

export function BotAvatar({ name = "/character_1.webp", className = "size-5", alt = "Bot Avatar" }) {
    const src = name?.startsWith("/") || name?.startsWith("http") ? name : LEGACY_AVATAR_MAP[name] || "/character_1.webp";

    return (
        <img
            loading="lazy" decoding="async" width="48" height="48"
            src={src.replace(/^\/character_([1-9])\.png$/, "/character_$1.webp")}
            alt={alt}
            className={`${className} object-cover rounded-full select-none shrink-0`}
            onError={(e) => {
                if (!e.currentTarget.src.endsWith("/character_1.webp")) e.currentTarget.src = "/character_1.webp";
            }}
        />
    );
}

export function formatDate(value) {
    if (!value) return "—";
    return new Date(value).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

export function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(ms) {
    if (!ms || ms < 0) return "—";
    if (ms < 1000) return `${ms}ms`;
    const sec = Math.round(ms / 1000);
    if (sec < 60) return `${sec}s`;
    const min = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${min}m ${rem}s`;
}
