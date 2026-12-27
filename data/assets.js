import path from "node:path";
import mime from "mime-types";
import { lookup } from "node:dns/promises";
import net from "node:net";

// Task Constants, Execution Limits & File Intent Detection
export const MAX_CONCURRENT_TASKS_PER_USER = 3;
const TASK_TIMEOUT_MS = 1800000;
export const TOOL_TIMEOUT_MS = 300000;
export const MAX_TASK_STEPS = 20;
export const ACTIVE_TASK_STATUSES = ["pending", "running"];
export const FILE_INTENT_REGEX = /(?:file|report|\.txt|\.md|\.csv|\.json|text\s*file|detailed\s*file)/i;

// File Storage & MIME Helpers
// mime-types resolves .ts as MPEG video ("video/mp2t"); override code extensions to text/code
const MIME_OVERRIDES = {
    ts: "application/typescript; charset=utf-8",
    tsx: "text/typescript-jsx; charset=utf-8",
    js: "application/javascript; charset=utf-8",
    jsx: "text/javascript; charset=utf-8",
    sql: "application/sql; charset=utf-8",
    md: "text/markdown; charset=utf-8",
    log: "text/plain; charset=utf-8",
};

// Return the MIME type for a filename or extension
export function getMimeType(filenameOrExt) {
    const raw = String(filenameOrExt || "").toLowerCase();
    const ext = path.extname(raw).replace(/^\.+/, "") || raw.replace(/^\.+/, "");
    return MIME_OVERRIDES[ext] || mime.lookup(raw) || "text/plain; charset=utf-8";
}

// Clean a filename and ensure it has a safe extension
export function sanitizeFilenameWithExtension(name, fallbackExt = "txt") {
    const cleanFallback = String(fallbackExt || "txt")
        .replace(/^\.+/, "")
        .toLowerCase();
    const raw = String(name || `file-${Date.now()}.${cleanFallback}`).trim();
    const ext = (path.extname(raw).replace(/^\.+/, "") || cleanFallback).toLowerCase();
    const base = path
        .basename(raw, path.extname(raw))
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .slice(0, 100);

    const safeName = `${base || "file"}.${ext}`;
    return { safeName, format: ext };
}

// Build a safe Content-Disposition header for file downloads
export function buildContentDisposition(downloadName, inline = false) {
    const encodedName = encodeURIComponent(downloadName).replace(/['()]/g, escape).replace(/\*/g, "%2A");
    return `${inline ? "inline" : "attachment"}; filename="${downloadName}"; filename*=UTF-8''${encodedName}`;
}

export function isPublicAddress(address) {
    const blocked = new net.BlockList();
    for (const [range, prefix, family] of [
        ["0.0.0.0", 8, "ipv4"],
        ["10.0.0.0", 8, "ipv4"],
        ["100.64.0.0", 10, "ipv4"],
        ["127.0.0.0", 8, "ipv4"],
        ["169.254.0.0", 16, "ipv4"],
        ["172.16.0.0", 12, "ipv4"],
        ["192.0.0.0", 24, "ipv4"],
        ["192.0.2.0", 24, "ipv4"],
        ["192.168.0.0", 16, "ipv4"],
        ["198.18.0.0", 15, "ipv4"],
        ["198.51.100.0", 24, "ipv4"],
        ["203.0.113.0", 24, "ipv4"],
        ["224.0.0.0", 4, "ipv4"],
        ["240.0.0.0", 4, "ipv4"],
        ["::", 96, "ipv6"],
        ["fc00::", 7, "ipv6"],
        ["fe80::", 10, "ipv6"],
        ["ff00::", 8, "ipv6"],
    ]) {
        blocked.addSubnet(range, prefix, family);
        // 6to4 embeds the IPv4 network immediately after 2002::/16.
        if (family === "ipv4") {
            const hex = Buffer.from(range.split(".").map(Number)).toString("hex");
            blocked.addSubnet("2002:" + hex.slice(0, 4) + ":" + hex.slice(4) + "::", 16 + prefix, "ipv6");
        }
    }

    const cleanAddress = address.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
    if (cleanAddress.startsWith("::ffff:")) return false;
    const family = net.isIPv6(cleanAddress) ? "ipv6" : "ipv4";
    return !blocked.check(cleanAddress, family);
}

// Allow only public http/https URLs and block internal hosts and resolved addresses
export async function validateUrl(rawUrl) {
    let parsed;
    try {
        parsed = new URL(rawUrl);
    } catch {
        throw new Error("Invalid URL format");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error(`Protocol "${parsed.protocol}" is not allowed.`);
    }
    if (parsed.username || parsed.password) {
        throw new Error("URL credentials are not allowed.");
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) {
        throw new Error(`Access to internal host "${host}" is blocked.`);
    }

    let addresses;
    try {
        addresses = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    } catch {
        throw new Error(`Unable to resolve host "${host}".`);
    }
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
        throw new Error(`Access to internal host "${host}" is blocked.`);
    }
    return parsed.toString();
}

// Human-readable progress messages for each tool
const TOOL_LABELS = {
    web_search: (a) => `Searching the web for "${a?.query || ""}"`,
    browser_navigate: (a) => `Opening website ${a?.url || ""}`,
    browser_extract_text: () => "Extracting text from web page",
    http_request: (a) => `Executing ${a?.method || "GET"} request to ${a?.url || ""}`,
    generate_report: (a) => `Generating ${a?.format?.toUpperCase() || "report"} deliverable: ${a?.filename || "report"}`,
    generate_image: (a) => `Generating image: "${String(a?.prompt || "").slice(0, 60)}"`,
};

// Return a short progress label for a running tool call
export function getToolProgressLabel(toolName, args) {
    return TOOL_LABELS[toolName]?.(args) || `Executing ${toolName}`;
}

// Build core agent rules with the current year
function buildOperationalGuidelines(currentYear) {
    return `Operational Guidelines:
1. Tool Usage & Integrity:
   - Only use provided tools. Never claim to have accessed a URL or created a file without executing the tool.
   - If a tool fails, try an alternative or continue with available data.
2. Efficient Research Budget:
   - Answer stable facts directly. For current facts, use a single targeted search and cite a reliable source.
   - Stop when the evidence answers the question. Only open pages or search again for missing evidence, conflicting results, or explicit in-depth requests.
3. Mandatory File & Image Generation:
   - CRITICAL: When asked for a "file", "text file", "report", "csv", "json", or code, call generate_report with the exact filename (e.g. "report_${currentYear}.txt") and full content before concluding.
   - CRITICAL: When asked to create, draw, design, or generate an image, illustration, logo, or visual, call generate_image with a detailed prompt before concluding.
4. Comprehensive Final Output:
   - Answer simple questions in one or two sentences. Use structured findings and citations for deeper research. Never leave an answer blank.`;
}

// Collect and trim tool outputs from agent execution steps
export function collectToolFindings(steps = [], maxPerTool = 1500) {
    const findings = [];
    for (const step of steps) {
        for (const tr of step.toolResults || []) {
            if (!tr.output) continue;
            let outStr = typeof tr.output === "string" ? tr.output : JSON.stringify(tr.output);
            outStr = outStr.replace(/\n{3,}/g, "\n\n").trim();
            if (outStr.length > maxPerTool) outStr = `${outStr.slice(0, maxPerTool)}... [truncated]`;
            findings.push(`[Tool: ${tr.toolName}]\n${outStr}`);
        }
    }
    return findings;
}

// Shorten text to maxLen and note how many characters were cut
export function truncateText(text, maxLen, suffix = "characters") {
    const str = String(text || "");
    if (str.length <= maxLen) return str;
    return `${str.slice(0, maxLen)}\n... [truncated ${str.length - maxLen} ${suffix}]`;
}

// Normalize web search results into a consistent shape
export function normalizeSearchResults(results = []) {
    return results.map((r) => ({
        title: r.title || "",
        url: r.url || "",
        snippet: r.snippet || r.content || r.description || "",
        excerpts: Array.isArray(r.excerpts) ? r.excerpts : [],
        publishedDate: r.publishedDate || "",
    }));
}

// Strip sensitive headers (host, cookie, authorization) from outbound requests
export function sanitizeHttpHeaders(rawHeaders) {
    const headers = {};
    if (rawHeaders && typeof rawHeaders === "object") {
        for (const [k, v] of Object.entries(rawHeaders)) {
            if (!["host", "cookie", "authorization"].includes(k.toLowerCase())) {
                headers[k] = String(v);
            }
        }
    }
    return headers;
}

// Serialize request body for POST/PUT/PATCH calls within the 200KB limit
export function buildRequestBody(method, body, headers) {
    if (!["POST", "PUT", "PATCH"].includes(method) || body === undefined) return undefined;
    const bodyStr = typeof body === "string" ? body : JSON.stringify(body);
    if (Buffer.byteLength(bodyStr, "utf8") > 200 * 1024) {
        throw new Error("Request body exceeds 200KB limit.");
    }
    if (!headers["Content-Type"] && !headers["content-type"]) {
        headers["Content-Type"] = "application/json";
    }
    return bodyStr;
}

// Normalize report format and pretty-print JSON content when valid
export function formatReportContent(filename, format, content) {
    const rawFormat = String(format || "")
        .trim()
        .replace(/^\.+/, "")
        .toLowerCase();
    let textContent = String(content ?? "");
    if (rawFormat === "json" || String(filename).endsWith(".json")) {
        try {
            textContent = JSON.stringify(JSON.parse(textContent), null, 2);
        } catch {
            // Keep raw string if invalid JSON
        }
    }
    return { rawFormat, textContent };
}

// Build the full system prompt with date context, bot instructions, and guidelines
export function buildSystemPrompt({ bot }) {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentDateStr = now.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });

    const parts = [
        `You are ${bot.name}, an autonomous AI agent on Agentra executing user tasks with precision.

TEMPORAL ANCHOR (MANDATORY):
- Current Real-World Date: ${currentDateStr} (Year: ${currentYear}).
- You are operating live in ${currentYear}. Always treat ${currentYear} as the current year for searches, reports, and deliverables.`,
        bot.instructions ? `Custom Instructions:\n${bot.instructions}` : "",
        buildOperationalGuidelines(currentYear),
    ];

    return parts.filter(Boolean).join("\n\n");
}

// Build a follow-up prompt to summarize gathered tool findings
export function buildSynthesisPrompt(userPromptContent, findingsText) {
    return findingsText
        ? `User Request:\n${userPromptContent}\n\nGathered Research & Tool Findings:\n${findingsText}\n\nDeliver a comprehensive markdown report answering the user request with analysis, takeaways, and citations. If a file was requested and tools are available, call generate_report.`
        : `User Request:\n${userPromptContent}\n\nProvide the final answer summarizing the completed actions.`;
}

// Map an abort signal or error into a final task status and message
export const resolveTaskAbortError = (signal, err) => {
    const isCancelled = signal?.aborted && signal.reason === "cancelled_by_user";
    const isTimeout = signal?.aborted && signal.reason === "task_timeout";
    const errMsg = isCancelled ? "Task was cancelled by user." : isTimeout ? "Task exceeded maximum execution timeout." : err?.message || "Task execution failed.";
    return { errMsg, status: isCancelled ? "cancelled" : "failed" };
};

// Active Task Controller Registry (Concurrency & Cancellation)
export const activeTaskControllers = new Map();

// Count how many tasks a user currently has running
function getActiveTaskCountForUser(userId) {
    const prefix = `${String(userId)}:`;
    let count = 0;
    for (const key of activeTaskControllers.keys()) {
        if (key.startsWith(prefix)) count += 1;
    }
    return count;
}

// Check if a user can start another concurrent task
export function hasTaskCapacity(userId) {
    return getActiveTaskCountForUser(userId) < MAX_CONCURRENT_TASKS_PER_USER;
}

// Abort a user's running task by ID
export function cancelRunningTask(userId, taskId) {
    const controller = activeTaskControllers.get(`${String(userId)}:${String(taskId)}`);
    if (!controller) return false;
    controller.abort("cancelled_by_user");
    return true;
}

// Run a task with a registered AbortController and automatic timeout cleanup
export async function withTaskController(userId, taskId, fn) {
    const key = `${String(userId)}:${String(taskId)}`;
    const controller = new AbortController();
    activeTaskControllers.set(key, controller);
    const timeoutId = setTimeout(() => controller.abort("task_timeout"), TASK_TIMEOUT_MS);
    try {
        return await fn(controller);
    } finally {
        clearTimeout(timeoutId);
        activeTaskControllers.delete(key);
    }
}

// Express middleware to format Mongoose and server errors into JSON responses
export function errorHandler(err, _req, res, _next) {
    if (err.name === "ValidationError") {
        return res.status(400).json({ error: "Validation failed. Please check your inputs." });
    }
    if (err.name === "CastError") {
        return res.status(400).json({ error: "Invalid resource identifier." });
    }
    if (err.code === 11000) {
        return res.status(409).json({ error: "A record with this value already exists." });
    }

    const status = [err.statusCode, err.status].find(code =>
        Number.isInteger(code) && code >= 400 && code <= 599
    ) ?? 500;
    const isServerErr = status >= 500;

    if (isServerErr && process.env.NODE_ENV !== "production") {
        console.error("[ServerError]", err.message);
    }

    res.status(status).json({
        error: isServerErr ? "An unexpected server error occurred." : err.message,
    });
}
