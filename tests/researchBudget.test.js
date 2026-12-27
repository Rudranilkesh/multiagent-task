import test from "node:test";
import assert from "node:assert/strict";
import { isQuickFact, quickFactOptions } from "../services/researchBudget.js";

const question = "how was the current rail minister of india";

test("single facts qualify but complex or actionable requests keep their tools", () => {
    assert.ok(isQuickFact(question));
    assert.ok(isQuickFact("What is the capital of Japan?"));
    for (const prompt of [
        "Who is the minister and what are their policies?",
        "What is the current rate? Generate a CSV.",
        "Which flights are cheapest today?",
        "What does https://example.org say?",
        "Who holds this office? Verify with multiple sources.",
        "Write a detailed research report."
    ]) assert.equal(isQuickFact(prompt), false, prompt);
});

test("current facts get a single fast search even with parallel calls", async () => {
    const searches = [];
    const options = quickFactOptions({
        web_search: { execute: async input => searches.push(input) },
        browser_navigate: {}, generate_report: {}
    }, question);
    assert.deepEqual(Object.keys(options.tools), ["web_search"]);
    assert.equal(options.prepareStep({stepNumber: 0}).toolChoice, "required");
    assert.equal(options.prepareStep({stepNumber: 1}).toolChoice, "none");
    await Promise.all([1, 2].map(i => options.tools.web_search.execute({query: String(i), maxResults: 10})));
    assert.deepEqual(searches, [{query: "1", maxResults: 3}]);
});

test("stable facts allow direct answers and disabled search stays disabled", () => {
    const tools = {web_search: {}};
    assert.equal(quickFactOptions(tools, "What is a comet?").prepareStep({stepNumber: 0}).toolChoice, "auto");
    assert.deepEqual(quickFactOptions({}, question).tools, {});
    assert.deepEqual(quickFactOptions(tools, "What is a comet? No search").tools, {});
});

test("titles, image requests and required tools preserve the normal tool path", () => {
    assert.equal(isQuickFact(question, "Generate a portrait"), false);
    assert.equal(isQuickFact("What would a painted landscape look like as a picture?"), false);
    assert.equal(isQuickFact(question, "", "Always call http_request"), false);
    assert.equal(isQuickFact(question, "", "", [{role:"user", content:"Use generate_report for every answer"}]), false);
    assert.equal(isQuickFact(question, "", "Generate a report when requested."), true);
});

test("search passages survive normalization", async () => {
    const {normalizeSearchResults} = await import("../data/assets.js");
    const excerpts = ["first passage", "second passage"];
    assert.deepEqual(normalizeSearchResults([{excerpts}])[0].excerpts, excerpts);
});
