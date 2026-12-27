import { normalizeSearchResults, truncateText, validateUrl } from "../data/assets.js";
import {browserbase, Stagehand} from "@browserbasehq/stagehand"
import Browserbase from "@browserbasehq/sdk";

//create a Browserbase client using the API key

function getBrowserbaseClient(){
    const apiKey = process.env.BROWSERBASE_API_KEY;
    
    if (!apiKey) throw new Error("BROWSERBASE_API_KEY is not configured in server environment variables."); 
    return { apiKey, bb: new Browserbase({ apiKey }) };

}


//run a live web search ia Browserbase's search API
export async function performBrowserbaseSearch({query, maxResults= 5, signal, mode = "advanced"}){
    if (!query) throw new Error("Search query cannot be empty.");
    
    const {bb} = getBrowserbaseClient();

    const response = await bb.search.web({query, numResults:maxResults,provider:"parallel", excerpts: true, mode}, {signal});

    return {provider: "browserbase", query, results: normalizeSearchResults(response?.results)}
}

//Launch a cloud browserbase session wrapped with stagehand
export async function createBrowserSession(){
    const server = process.env.BROWSERBASE_PUBLIC_EGRESS_PROXY?.trim();
    if (!server) throw new Error("Browser navigation requires a public-only egress proxy.");
    const { apiKey, bb } = getBrowserbaseClient();
    const projectId = process.env.BROWSERBASE_PROJECT_ID;
    let browser = null;
    let stagehand = null;
    let page = null;
    let liveViewUrl = "";

    try {
        browser = await browserbase.launch({apiKey, ...(projectId ? {projectId} : {}),
    proxies: [{type: "external", server}],
    browserSettings: {blockedAds: true, solveCaptions: true, recordSession: true, logSession: true}});

    if(browser.sessionId){
        const debug = await bb.sessions.debug(browser.sessionId).catch(() => null)
        liveViewUrl = debug?.debuggerFullscreenUrl || debug?.debuggerUrl || "";
    }

    stagehand = await Stagehand.create({browser})
    page = await stagehand.browser.context.activePage();
    } catch (error) {
        const sessionId = browser?.sessionId || "";
        const closeErrors = [];
        try {
            await stagehand?.close();
        } catch (closeError) {
            closeErrors.push(closeError);
        }
        try {
            await browser?.close();
        } catch (closeError) {
            closeErrors.push(closeError);
        }
        const wrappedError = new Error(`Browserbase cloud browser session failed: ${error.message}`);
        wrappedError.sessionId = sessionId;
        wrappedError.cleanupErrors = closeErrors;
        throw wrappedError;
    }

    const sessionId = browser.sessionId || "";
    return {
        engine: "stagehand",
        sessionId,
        liveViewUrl,
        browser,
        stagehand,
        page,
        async close(){
            const closeErrors = {};
            await stagehand?.close().catch((error) => { closeErrors.stagehand = error; });
            await browser?.close().catch((error) => { closeErrors.browser = error; });
            let releaseRequested = false;
            let releaseConfirmed = false;
            let releaseError = null;
            if(sessionId) {
                releaseRequested = true;
                try {
                    await bb.sessions.update(sessionId, {...(projectId ? { projectId } : {}), status: "REQUEST_RELEASE"});
                    releaseConfirmed = true;
                } catch (error) {
                    releaseError = error;
                }
            }
            return { sessionId, closeErrors, releaseRequested, releaseConfirmed, releaseError };
        }
    }
}


// Open a URL in the browser and return its title, text, and links
export async function browserNavigate(session, rawUrl) {
    const safeUrl = await validateUrl(rawUrl);
    const page = session.page;
    await page.goto(safeUrl);
    await page.waitForLoadState('domcontentloaded').catch(() => {});

    const finalUrl = await page.url();
    await validateUrl(finalUrl);

    const extracted = await browserExtractText(session);

    return {
        url: finalUrl,
        title: extracted.title,
        text: extracted.text,
        collectedUrls: [...new Set((extracted.links || []).map((l) => l.href))]
    }
}


// extreact readable main-body text and outbound links

export async function browserExtractText(session){
    const page = session.page;
    let data = {title: "", text: "", links: []}

    for (let attempt = 0; attempt < 3; attempt++) {
        await validateUrl(await page.url());
        try {
            await page.waitForLoadState('domcontentloaded').catch(()=>{});
            data = await page.evaluate(()=>{
                const title = document.title || "";

                const mainEl = document.querySelector('main, article,[role="main"],#content') || document.body;

                const clone = mainEl? mainEl.cloneNode(true) : null;

                if (clone){
                    clone.querySelectorAll("script, style, noscript, svg, nav, header, footer").forEach((el)=> el.remove())
                }
                const text = (clone?.innerText || document.body?.innerText || "").replace(/\n{3,}/g, "\n\n").trim();

                const links = Array.from(document.querySelectorAll("a[href]")).map((a)=>({
                    text: (a.innerText || "").trim().slice(0,80),
                    href: typeof a.href === "string" ? a.href : a.getAttribute("href") || "",
                })).filter((l)=> l.href.startsWith("http://") || l.href.startsWith("https://")).slice(0,20);

                return {title, text, links}
        })
        if(data.text || data.title) break;
        } catch {
            await page.waitForTimeout(500).catch(() => {});
        }
    }

    const truncatedText = truncateText(data.text, 3500, "characters")

    return {
        url: await validateUrl(await page.url()),
        title: data.title || (await page.title().catch(() => "")),
        text: truncatedText,
        links: data.links || [],
    }
}
        