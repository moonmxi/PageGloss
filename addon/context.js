"use strict";

var PageGlossContext = (() => {
  const { clean } = PageGlossCore;
  const MAX_BYTES = 192;
  const encoder = new TextEncoder();
  let papers = new WeakMap();
  let locations = new WeakMap();

  // 只接受能与前文各词首字母对齐的缩写，避免把括号中的普通词当定义。
  function indexPaper(title, abstract) {
    title = clean(title).slice(0, 180);
    const source = title + "\n" + clean(String(abstract || "").slice(0, 6000));
    const definitions = new Map();
    for (const match of source.matchAll(/\(([A-Z][A-Z0-9]{1,9})\)/g)) {
      const abbr = match[1];
      const prefix = source.slice(Math.max(0, match.index - 128), match.index).trimEnd();
      const words = [...prefix.matchAll(/[A-Za-z0-9]+/g)];
      let pos = abbr.length - 1;
      for (let i = words.length - 1; i >= 0 && i >= words.length - abbr.length - 3; i--) {
        const word = words[i][0];
        if (word[0].toUpperCase() !== abbr[pos]) {
          if (/^(of|the|for|and|in|on|to)$/i.test(word)) continue;
          break;
        }
        if (--pos < 0) {
          const term = prefix.slice(words[i].index);
          if (/^[A-Za-z0-9 -]{4,76}$/.test(term)) definitions.set(abbr, term);
          break;
        }
      }
    }
    return { title, definitions };
  }

  function paperFor(reader) {
    try {
      const parent = Zotero.Items.get(reader.itemID)?.parentItem;
      if (!parent) return null;
      const revision = parent.dateModified;
      let paper = papers.get(parent);
      if (!paper || paper.revision !== revision) {
        paper = indexPaper(parent.getField("title"), parent.getField("abstractNote"));
        paper.revision = revision;
        papers.set(parent, paper);
      }
      return paper;
    } catch { return null; }
  }

  function nearby(chars, start, end) {
    let text = "";
    for (let i = Math.max(0, start); i < Math.min(chars.length, end); i++) {
      const ch = chars[i];
      if (ch.ignorable) continue;
      text += ch.c;
      if (ch.spaceAfter || ch.lineBreakAfter || ch.paragraphBreakAfter) text += " ";
    }
    return clean(text);
  }

  // 相同页面再次划选同一位置时，复用句子片段。页面对象释放时缓存随之释放。
  function sentence(reader, annotation, text) {
    if (annotation.position?.nextPageRects) return {};
    try {
      const page = annotation.position?.pageIndex;
      for (const view of [reader._internalReader?._primaryView, reader._internalReader?._secondaryView]) {
        const range = view?._selectionRanges?.[0];
        if (!range || range.position?.pageIndex !== page || clean(range.text) !== text) continue;
        if (annotation.sortIndex && range.sortIndex !== annotation.sortIndex) continue;
        const chars = view._pdfPages?.[page]?.chars;
        const from = Math.min(range.anchorOffset, range.headOffset);
        const to = Math.max(range.anchorOffset, range.headOffset);
        if (!chars || !Number.isInteger(from) || from < 0 || to > chars.length || to - from > 300) continue;
        let cache = locations.get(chars);
        if (!cache) locations.set(chars, cache = new Map());
        const key = JSON.stringify([from, to, text]);
        if (cache.has(key)) return cache.get(key);
        if (nearby(chars, from, to) !== text) continue;
        let before = nearby(chars, from - 100, from);
        let after = nearby(chars, to, to + 100);
        before = before.split(/(?<=[.!?])\s+|[。！？]/u).at(-1).trim();
        after = after.split(/(?<=[.!?])\s+|[。！？]/u)[0].trim();
        if (/[.!?。！？]$/.test(before)) before = "";
        if (/^[.,;:!?，。；：！？]$/.test(after)) after = "";
        const value = { before, after };
        if (cache.size >= 64) cache.delete(cache.keys().next().value);
        cache.set(key, value);
        return value;
      }
    } catch {}
    return {};
  }

  function size(context) {
    return Object.keys(context).length ? encoder.encode(JSON.stringify(context)).length : 0;
  }

  function selectContext(paper, text, nearbyText, isShort) {
    const context = {};
    if (paper?.definitions.size) {
      const defs = [];
      for (const match of text.matchAll(/\b[A-Z][A-Z0-9]{1,9}\b/g)) {
        const abbr = match[0], term = paper.definitions.get(abbr);
        if (!term || text.includes(term) || defs.some(d => d.startsWith(abbr + "="))) continue;
        const next = [...defs, abbr + "=" + term];
        if (size({ defs: next }) <= (isShort ? 96 : MAX_BYTES)) defs.push(next.at(-1));
        if (defs.length === 2) break;
      }
      if (defs.length) context.defs = defs;
    }
    if (!isShort || context.defs?.some(d => d.startsWith(text + "="))) return context;
    const { before = "", after = "" } = nearbyText;
    // 按序列化后的字节预算截取，优先留住紧邻选区的部分。
    function fit(key, value, limit, tail = false) {
      if (!value) return;
      const points = Array.from(value);
      let lo = 0, hi = points.length;
      const portion = n => (tail ? points.slice(points.length - n) : points.slice(0, n)).join("").trim();
      while (lo < hi) {
        const n = Math.ceil((lo + hi) / 2);
        if (size({ ...context, [key]: portion(n) }) <= limit) lo = n;
        else hi = n - 1;
      }
      let fitted = portion(lo);
      if (lo !== points.length && fitted.includes(" ")) {
        fitted = tail ? fitted.replace(/^\S+ /, "") : fitted.replace(/ \S+$/, "");
      }
      if (fitted) context[key] = fitted;
    }
    const base = size(context);
    fit("before", before, after ? Math.floor((MAX_BYTES + base) / 2) : MAX_BYTES, true);
    fit("after", after, MAX_BYTES);
    if (paper?.title && !context.defs && before.length + after.length < 48 && paper.title !== text) {
      fit("title", paper.title, MAX_BYTES);
    }
    return context;
  }

  function getContext(reader, annotation, text) {
    const short = text.length <= 110 && !(text.length > 20 && /[.!?。！？]["’”')\]]*$/.test(text));
    if (!short && !/\b[A-Z][A-Z0-9]{1,9}\b/.test(text)) return {};
    const paper = paperFor(reader);
    if (!short) return selectContext(paper, text, {}, false);
    const excerpt = sentence(reader, annotation, text);
    if (excerpt.context && excerpt.paper === paper) return excerpt.context;
    excerpt.paper = paper;
    excerpt.context = selectContext(paper, text, excerpt, true);
    return excerpt.context;
  }

  return { getContext, indexPaper, selectContext, size, clear() {
    papers = new WeakMap();
    locations = new WeakMap();
  } };
})();

if (typeof module !== "undefined") module.exports = PageGlossContext;
