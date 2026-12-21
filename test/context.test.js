"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const core = global.PageGlossCore = require("../addon/core.js");
const ctx = require("../addon/context.js");

function fixture(before, selected, after) {
  const text = before + selected + after;
  const chars = Array.from(text, c => ({ c }));
  const range = { text: selected, position: { pageIndex: 1 }, sortIndex: "1",
    anchorOffset: before.length, headOffset: before.length + selected.length };
  const view = { _pdfPages: { 1: { chars } }, _selectionRanges: [range] };
  return () => ctx.getContext({ itemID: 7, _internalReader: { _primaryView: view } }, range, selected);
}

test("同一论文索引可复用，元数据变更即更新。同位置不再组装语境", () => {
  let reads = 0;
  const parent = { dateModified: "a", getField(name) {
    if (name === "title") return "GPU Collectives";
    reads++;
    return "We use " + (this.dateModified === "a" ? "Contention-Aware" : "Congestion-Aware") + " Routing (CAR). Unrelated data.";
  } };
  global.Zotero = { Items: { get: () => ({ parentItem: parent }) } };
  try {
    const read = fixture("See Fig. 4. We evaluate ", "CAR", " on GPUs. Unrelated data.");
    const first = read();
    assert.deepEqual(first, { defs: ["CAR=Contention-Aware Routing"] });
    assert.deepEqual(fixture("See Fig. 4. We evaluate ", "fabric", " on GPUs. Unrelated data.")(),
      { before: "We evaluate", after: "on GPUs.", title: "GPU Collectives" });
    assert.equal(first, read());
    fixture("a ", "fabric", " for GPUs")();
    assert.equal(reads, 1);
    parent.dateModified = "b";
    assert.deepEqual(read().defs, ["CAR=Congestion-Aware Routing"]);
    assert.equal(reads, 2);
  } finally { delete global.Zotero; ctx.clear(); }
});

test("完整句默认不附带邻文，仅发送选区内缩写的释义", () => {
  const paper = ctx.indexPaper("A study", "Remote Direct Memory Access (RDMA). A first run (ZXY). Network Interface Card (NIC).");
  assert.deepEqual(ctx.selectContext(paper, "RDMA can bypass the kernel.", {}, false),
    { defs: ["RDMA=Remote Direct Memory Access"] });
  assert.deepEqual(ctx.selectContext(paper, "Remote Direct Memory Access (RDMA) is fast.", {}, false), {});
  assert.deepEqual(fixture("secret ", "The effect was small but statistically significant.", " next.")(), {});
  assert.equal(paper.definitions.has("ZXY"), false);
});

test("中英文、转义字符与多字节字符均满足 192 字节语境预算", () => {
  const paper = ctx.indexPaper("示例论文".repeat(30), "We propose Contention-Aware Routing (CAR).");
  for (const unit of ["中", "😀", "GPU ", '"', "\\", "\n", "σ²", "scale-out "]) {
    for (const n of [0, 1, 3, 12, 55, 100]) {
      const context = ctx.selectContext(paper, n % 2 ? "CAR" : "collective",
        { before: unit.repeat(n), after: unit.repeat(100 - n) }, true);
      assert.ok(ctx.size(context) <= 192);
      assert.ok(Object.values(context).flat().every(s => s.isWellFormed()));
    }
  }
});

test("精确术语和关闭语境时跳过读文献，固定偏好复用一致前缀", () => {
  const skip = () => { throw Error("Unexpected call"); };
  assert.equal(core.prepare(core.configure({ glossary: "A=甲" }), "A", skip).exact, "甲");
  const a = core.prepare(core.configure({ context: false }), "a", skip);
  const b = core.prepare(core.configure({}), "b", { title: "paper" });
  assert.deepEqual(a.body.messages[0], b.body.messages[0]);
  assert.deepEqual(JSON.parse(b.body.messages[1].content), { text: "b", context: { title: "paper" } });
  assert.equal(a.contextBytes, 0);
  assert.equal(b.contextBytes, Buffer.byteLength('{"title":"paper"}'));
});

test("流式 usage 帧提供输入及缓存量，不计入译文", async () => {
  const stream = [
    { choices: [{ delta: { content: "归约" } }] },
    { choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 199, prompt_cache_hit_tokens: 128 } }
  ].map(d => "data: " + JSON.stringify(d) + "\n\n").join("");
  let usage;
  const text = await core.readResponse(new Response(stream + "data: [DONE]\n\n"), () => {}, u => usage = u);
  assert.equal(text, "归约");
  assert.match(core.stats({ first: 115, elapsed: 200, usage, contextBytes: 65 }), /语境 65 B .*输入 199 tokens .*命中 128/);
});
