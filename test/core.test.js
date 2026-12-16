"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { clean, configure, prepare, readResponse, Engine } = require("../addon/core.js");
global.PageGlossCore = require("../addon/core.js");
const { getContext, indexPaper, selectContext, size } = require("../addon/context.js");

const config = configure({});
const noop = () => {};
const tick = () => new Promise(resolve => setImmediate(resolve));
const packet = content => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + "\r\n\r\n";
const end = "data: [DONE]\r\n\r\n";
const sse = text => new Response(packet(text) + end);
const engine = (request, options) => new Engine({
  request, key: async () => "test-only", controller: () => new AbortController(), ...options
});

test("DeepSeek Flash 非思考模式，兼容自定义接口", () => {
  const body = prepare(config, "test").body;
  assert.equal(config.url, "https://api.deepseek.com/chat/completions");
  assert.equal(body.model, "deepseek-flash");
  assert.equal(body.stream, true);
  assert.equal(body.thinking.type, "disabled");
  const custom = configure({ url: "http://127.0.0.1:1234/v1/", model: "local" });
  assert.equal(custom.url, "http://127.0.0.1:1234/v1/chat/completions");
  assert.equal(configure(custom).url, custom.url);
  assert.equal(prepare(custom, "foo").body.thinking, undefined);
  for (const url of ["http://example.org/", "file:///a", "https://a:b@example.org", "https://example.org/?a=1"]) {
    assert.throws(() => configure({ url }));
  }
});

test("领域偏好可替换和清空，多次翻译按偏好分开缓存", () => {
  const sample = (settings) => prepare(configure(settings), "fabric");
  const initial = sample({});
  const revised = sample({ domain: "服装材料" });
  const empty = sample({ domain: "  " });
  assert.match(initial.body.messages[0].content, /AI Infra.*集合通信/);
  assert.match(revised.body.messages[0].content, /服装材料/);
  assert.doesNotMatch(revised.body.messages[0].content, /AI Infra/);
  assert.doesNotMatch(empty.body.messages[0].content, /AI Infra|服装材料/);
  assert.equal(new Set([initial.id, revised.id, empty.id]).size, 3);
});

test("保留数学上下标、数值和段落，合并软断词", () => {
  assert.equal(clean("  CO₂  x² ≤ 10⁻³  \n\nﬂow \n eﬃ\u00ad\nciency "), "CO₂ x² ≤ 10⁻³\n\nflow efficiency");
  assert.equal(clean("non-\nlinear\nmodel"), "non-linear model");
});

test("反向选区与同页同名词按位置取上下文，失配时舍弃", () => {
  const text = "the effect on outcomes";
  const chars = Array.from(text, c => ({ c }));
  const range = { position: { pageIndex: 0 }, anchorOffset: 10, headOffset: 4, sortIndex: "x", text: "effect" };
  const reader = { _internalReader: { _primaryView: { _pdfPages: [{ chars }], _selectionRanges: [range] } } };
  assert.deepEqual(getContext(reader, range, "effect"), { before: "the", after: "on outcomes" });
  assert.deepEqual(getContext(reader, { ...range, sortIndex: "y" }, "effect"), {});
  assert.deepEqual(getContext({}, range, "effect"), {});
});

test("术语按词匹配，选项关闭后不包含标题或邻文", () => {
  const cfg = configure({ context: false, glossary: "AI=人工智能\nC++=C++语言\nin=在\nABC=无关" });
  const sample = prepare(cfg, "train AI with C++", { title: "title", before: "left", after: "right" });
  const input = JSON.parse(sample.body.messages[1].content);
  assert.deepEqual(input, { text: "train AI with C++", terms: [["C++", "C++语言"], ["AI", "人工智能"]] });
  assert.throws(() => configure({ glossary: "wrong" }), /第 1 行/);
});

test("逐字节拆分 UTF-8、CRLF、心跳、思考内容和结束帧", async () => {
  const data = ":keep-alive\r\n\r\ndata: {\"choices\":[{\"delta\":{\"reasoning_content\":\"hidden\"}}]}\n\n"
    + packet("学") + packet("术📚") + end;
  const response = new Response(new ReadableStream({
    start(c) {
      for (const b of new TextEncoder().encode(data)) c.enqueue(Uint8Array.of(b));
      c.close();
    }
  }));
  const parts = [];
  assert.equal(await readResponse(response, text => parts.push(text)), "学术📚");
  assert.deepEqual(parts, ["学", "学术📚"]);
});

test("支持标准 JSON，拒绝空结果、截断流和提前结束", async () => {
  const json = content => Response.json({ choices: [{ message: { content } }] });
  assert.equal(await readResponse(json("译文"), noop), "译文");
  await assert.rejects(readResponse(json(" "), noop), /空译文/);
  await assert.rejects(readResponse(new Response(packet("半句")), noop), /中断/);
  await assert.rejects(readResponse(new Response("data: bad\n\n"), noop), /格式异常/);
  await assert.rejects(readResponse(new Response(packet("半句") + 'data: {"choices":[{"finish_reason":"length"}]}\n\n'), noop), /截断/);
});

test("同一请求合并，缓存、强制重译和语境改变相互独立", async () => {
  let calls = 0;
  const e = engine(async (_, options) => {
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer test-only");
    calls++;
    await tick();
    return sse("效应");
  });
  let state;
  const start = (ctx = {}, force) => e.run(1, config, "effect", ctx, s => state = s, force);
  const p = start();
  assert.equal(start(), p);
  await p;
  assert.equal(state.text, "效应");
  await start();
  assert.equal(state.status, "缓存");
  assert.equal(calls, 1);
  await start({}, true);
  await start({ title: "other" });
  assert.equal(calls, 3);
  await e.run(1, configure({ glossary: "effect=效果" }), "effect", {}, s => state = s);
  assert.equal(state.text, "效果");
  assert.equal(calls, 3);
});

test("新选区取消旧请求，迟到响应不覆盖当前译文或污染缓存", async () => {
  let stale, signal;
  const e = engine((_, opts) => {
    if (signal) return sse("新");
    signal = opts.signal;
    return new Promise(resolve => stale = resolve);
  });
  const seen = [];
  const show = state => seen.push(state.text);
  const old = e.run(1, config, "a", {}, show);
  await tick();
  await e.run(1, config, "b", {}, show);
  assert.ok(signal.aborted);
  stale(sse("旧"));
  await old;
  assert.equal(seen.at(-1), "新");
  assert.equal(e.cache.size, 1);
  assert.equal(e.active.size, 0);
});

test("首字与段中停顿分别超时，不缓存半句", async () => {
  for (const emit of [true, false]) {
    const e = engine((_, opts) => new Response(new ReadableStream({
      start(c) {
        if (emit) c.enqueue(new TextEncoder().encode(packet("半句")));
        opts.signal.addEventListener("abort", () => c.error(new Error("stopped")));
      }
    })), { firstMs: 20, idleMs: 20 });
    let state;
    await e.run(1, config, "hello", {}, s => state = s);
    assert.match(state.error, /超时/);
    assert.equal(state.text, emit ? "半句" : "");
    assert.equal(e.cache.size, 0);
  }
});

test("HTTP 错误不回显原始响应，失败可重试", async () => {
  const e = engine(async () => new Response("private diagnostic", { status: 401 }));
  let state;
  await e.run(1, config, "x", {}, s => state = s);
  assert.match(state.error, /401/);
  assert.doesNotMatch(state.error, /private/);
  assert.equal(e.cache.size, 0);
  e.request = () => sse("好");
  await e.run(1, config, "x", {}, s => state = s);
  assert.equal(state.text, "好");
});
