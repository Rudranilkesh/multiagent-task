import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import compression from "compression";
import { listParams, validateBot, validateTask, paginate, writeLimit } from "../middleware/requests.js";

function checked(middleware, req) {
    let status = 200;
    const res = { status(code) { status = code; return this; }, json() {} };
    middleware(req, res, () => {});
    return status;
}

test("bounded page sizes and literal filters", () => {
    const req = {query: {}};
    assert.equal(checked(listParams, req), 200);
    assert.equal(req.list.page, 1);
    assert.equal(req.list.limit, 12);
    for (const query of [{page:"0"}, {limit:"51"}, {q:"a".repeat(81)}, {status:{$ne:"failed"}}, {"q[$gt]":"x"}, {status:["failed","pending"]}]) {
        assert.equal(checked(listParams, {query}), 400);
    }
});

test("bot ownership and role cannot be supplied by clients", () => {
    const req = {body:{name:"Research",userId:"other",role:"member",chatEpoch:"x",enabledTools:{webSearch:true}}};
    assert.equal(checked(validateBot, req), 200);
    assert.deepEqual(req.body, {name:"Research",enabledTools:{webSearch:true}});
    assert.equal(checked(validateTask, {body:{botId:{$ne:null},description:"test"}}), 400);
    assert.equal(checked(validateBot, {body:{name:"bot",avatar:"https://example.com/a"}}), 400);
});

test("pagination scopes related records and escapes regex input", async () => {
    const calls = {};
    const query = {
        select() {return this;}, sort(value) {calls.sort = value; return this;},
        skip(value) {calls.skip = value; return this;}, limit(value) {calls.limit = value; return this;},
        populate(value) {calls.populate = value;}, lean() {return [];}
    };
    const model = {find(filter) {calls.filter = filter; return query;}, countDocuments() {return 37;}};
    const req = {user:{_id:"owner"},list:{q:".*",limit:12,page:2}};
    const result = await paginate(req,model,{userId:"owner"},["title"],"title",[["botId","name"]]);
    assert.equal(calls.skip,12);
    assert.equal(calls.limit,12);
    assert.equal(calls.filter.$or[0].title.test("anything"),false);
    assert.equal(calls.filter.$or[0].title.test("literal .*"),true);
    assert.deepEqual(calls.populate.match,{userId:"owner"});
    assert.equal(result.pagination.pages,4);
});

test("Brotli negotiation and member write throttling", async t => {
    const app = express();
    app.use(compression());
    app.post("/", (req, res, next) => {req.user = {_id:"test"}; next();}, writeLimit,
        (req, res) => res.json({text:"a".repeat(2048)}));
    const server = app.listen(0,"127.0.0.1");
    await new Promise(resolve => server.once("listening",resolve));
    t.after(() => server.close());
    for (let i=1; i<=31; i++) {
        const response = await fetch("http://127.0.0.1:" + server.address().port, {
            method:"POST", headers:{"Accept-Encoding":"br"}
        });
        assert.equal(response.status, i <= 30 ? 200 : 429);
        if (i === 1) assert.equal(response.headers.get("content-encoding"),"br");
        await response.text();
    }
});

test("legacy list clients without query parameters receive all rows", async () => {
    const req = {query: {}};
    checked(listParams, req);
    const rows = Array.from({length: 13}, (_, id) => ({id}));
    const model = {find(){return this;}, select(){return this;}, sort(){return this;}, lean(){return rows;}};
    assert.deepEqual(await paginate(req, model, {}, []), {items: rows});
});
