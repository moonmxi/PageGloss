"use strict";

// 显式运行此脚本会向 DeepSeek 官方接口发送固定例句并产生 API 费用。
const { Engine, configure } = require("../addon/core.js");
const { performance } = require("node:perf_hooks");
const cases = [
  ["统计", "power", { before: "We increased the sample size to achieve 90%", after: "to detect a small treatment effect." }],
  ["电路", "power", { before: "The sensor draws less than 5 mW of", after: "in idle mode." }],
  ["检索", "recall", { before: "Lowering the retrieval threshold increased", after: "at the expense of precision." }],
  ["统计限定", "The effect was small but statistically significant."],
  ["否定与界限", "Failure to reject the null hypothesis does not establish equivalence. The 95% CI (−0.08 to 0.14) crossed zero."],
  ["公式与引文", "For n ≥ 2, the algorithm runs in O(n log n) time and uses O(n) auxiliary space [12]."],
  ["软件工程", "Although the upgrade resolved the transitive dependency conflict, it did not restore binary compatibility. Only 17 of the 23 projects that compiled successfully passed all regression tests, suggesting that compilation alone may overestimate the success rate of automated upgrades."]
];

async function readKey() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY;
  if (!process.stdin.isTTY) throw Error("需要交互式终端或 DEEPSEEK_API_KEY。");
  const input = process.stdin;
  input.setRawMode(true);
  input.setEncoding("utf8");
  console.log("请输入本次测试的 API Key，按回车开始，输入内容隐藏。");
  try {
    return await new Promise((resolve, reject) => {
      let key = "";
      const receive = chunk => {
        for (const c of chunk) {
          if (c === "\r" || c === "\n" || c === "\u0003") {
            input.off("data", receive);
            if (c === "\u0003") reject(Error("已取消。"));
            else resolve(key.trim());
            return;
          }
          if (c === "\u007f" || c === "\b") key = key.slice(0, -1);
          else if (c >= " ") key += c;
        }
      };
      input.on("data", receive);
      input.resume();
    });
  } finally {
    input.setRawMode(false);
    input.pause();
  }
}

async function main() {
  const token = await readKey();
  if (!token || !/^[!-~]+$/.test(token)) throw Error("密钥格式无效。");
  const cfg = configure({});
  const engine = new Engine({
    key: async () => token,
    controller: () => new AbortController(),
    request: async (url, opts) => {
      if (url !== "https://api.deepseek.com/chat/completions") throw Error("Unexpected URL");
      const response = await fetch(url, opts);
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        const code = detail?.error?.code;
        if (typeof code === "string" && /^[a-z_]{1,48}$/.test(code)) console.log("API", code);
      }
      return response;
    }
  });
  const results = [];
  console.log(cfg.model);
  for (const [name, text, context] of cases) {
    let last;
    await engine.run("live", cfg, text, context, state => last = state);
    if (!last.complete) throw Error(last.error);
    const start = performance.now();
    engine.run("live", cfg, text, context, state => {
      if (state.status !== "缓存" || state.text !== last.text) throw Error("缓存校验失败。");
    });
    const cached = +(performance.now() - start).toFixed(3);
    const result = { name, first: last.first, total: last.elapsed, cached, text: last.text };
    console.log(JSON.stringify(result));
    results.push(result);
  }
  const median = key => results.map(r => r[key]).sort((a,b) => a-b)[Math.floor(results.length / 2)];
  console.log(JSON.stringify({ medianFirst: median("first"), medianTotal: median("total"), medianCache: median("cached") }));
}

main().catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
