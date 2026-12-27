// Restrict only short, single-fact questions. Keep the full toolset for actions and deliverables.
const requiredTool = /\b(?:http_request|generate_report|generate_image|image_generation|browser_navigate|browser_extract_text|https?:\/\/|api|browser|browse|navigate|visit|extract|download|export|save|reports?|images?|pictures?|portraits?|posters?|illustrations?|photos?|logos?|diagrams?|graphics?|artwork|render|paint|draw|sketch|pdf|csv|json|files?|charts?|tables?)\b/i;
const action = /\b(?:create|make|build|design|generate|write|send|upload|fetch|open|call|produce|illustrate|visualize|compare|analyze|verify)\b/i;

export function isQuickFact(prompt, title = "", instructions = "", history = []) {
    const request = [title, prompt].join(" ");
    if (requiredTool.test(request) || action.test(request)) return false;
    // Conditional suggestions in the default research template are not mandates.
    const mandates = (instructions || "").split(/[.!?\n]/)
        .filter(line => !/\b(?:when requested|if requested|only for missing evidence)\b/i.test(line));
    if (mandates.some(line => requiredTool.test(line))) return false;
    if (history.some(message => requiredTool.test(message.content))) return false;
    const text = prompt.trim();
    return text.length <= 140 && text.split(/\s+/).length <= 22
        && /^(?:who|what|where|when|which|how (?:many|much|old|long|far|tall|is|was)|is|are|does|did|current|latest)\b/i.test(text)
        && !/[\n;]|\?.+|https?:|www\.|\b(?:and|compare|versus|vs|details?|detailed|explain|analysis|analyze|research|sources|verify|cross-check|list|steps|browser|browse|open|visit|website|extract|api|generate|create|write|download|files?|reports?|images?|illustrate|draw|export|save|pdf|txt|md|csv|json|code|chart|table|cheapest|flights?|tickets?)\b/i.test(text);
}

export function quickFactOptions(tools, prompt) {
    const current = /\b(?:current|currently|latest|today|now|recent|live|price|weather)\b/i.test(prompt);
    const search = /\b(?:offline|without searching|do not search|no search)\b/i.test(prompt) ? null : tools.web_search;
    let used = false;
    const webSearch = search && {
        ...search,
        async execute(input, options) {
            // A single model step can request several searches in parallel.
            if (used) return { error: "Use the first search results. No more searches allowed." };
            used = true;
            return search.execute({ ...input, maxResults: Math.min(input.maxResults ?? 3, 3) }, options);
        }
    };
    return {
        tools: webSearch ? { web_search: webSearch } : {},
        prepareStep: ({ stepNumber }) => {
            if (!webSearch || stepNumber > 0) return { toolChoice: "none", activeTools: [] };
            return { toolChoice: current ? "required" : "auto" };
        }
    };
}
