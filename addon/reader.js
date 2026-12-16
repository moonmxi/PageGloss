"use strict";

var PageGlossReader = (() => {
  const { clean } = PageGlossCore;
  const views = new Map();

  const { getContext } = PageGlossContext;

  function render({ reader, doc, params, append }, engine, openSettings) {
    doc = Components.utils.unwaiveXrays(doc);
    const annotation = params?.annotation;
    const text = clean(annotation?.text);
    if (!text) return;
    const { config } = PageGlossSettings.load();
    const context = () => getContext(reader, annotation, text);
    const win = doc.defaultView;
    const old = views.get(doc);
    old?.dispose(false);
    if (!config.auto) engine.stop(doc);

    function element(tag, parent, css, label = "") {
      const node = doc.createElement(tag);
      node.style.cssText = css;
      node.textContent = label;
      parent?.append(node);
      return node;
    }
    const panel = element("div", null, "font:13px/1.5 system-ui,sans-serif;color:var(--fill-primary,inherit);text-align:start");
    panel.className = "pagegloss";
    const top = element("div", panel, "display:flex;gap:4px;align-items:center;min-height:24px");
    element("strong", top, "color:light-dark(#086853,#79dcc2);letter-spacing:1px;font-size:12px", "页译");
    const status = element("span", top, "flex:1;font-size:11px;opacity:.72;margin-inline-start:3px");
    const button = (label, action) => {
      const node = element("button", top, "font:inherit;font-size:12px;padding:3px 6px;line-height:1.4;border-radius:5px;border:none;background:transparent;color:inherit;cursor:pointer", label);
      node.type = "button";
      node.setAttribute("data-tabstop", "1");
      node.addEventListener("mouseenter", () => node.style.background = "var(--fill-quinary)");
      node.addEventListener("mouseleave", () => node.style.background = "transparent");
      node.addEventListener("click", e => { e.stopPropagation(); action(); });
      return node;
    };
    let copyTimer;
    const copy = button("复制", () => {
      try {
        Components.classes["@mozilla.org/widget/clipboardhelper;1"]
          .getService(Components.interfaces.nsIClipboardHelper).copyString(output.textContent);
        copy.textContent = "已复制";
      } catch { copy.textContent = "复制失败"; }
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => copy.textContent = "复制", 1300);
    });
    copy.hidden = true;
    const run = button("翻译", () => start(run.textContent !== "翻译"));
    button("设置", openSettings);
    const output = element("div", panel, "white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;cursor:text;font-size:15px;line-height:1.65;max-height:min(30vh,240px);overflow:auto;overscroll-behavior:contain;margin:4px 3px 0");
    output.className = "pg-translation";
    output.dir = "auto";
    output.hidden = true;
    const warning = element("div", panel, "color:light-dark(#a13725,#ffac98);font-size:13px;margin:4px 3px 0");
    warning.hidden = true;
    append(panel);

    const popup = panel.closest(".selection-popup");
    const frame = popup?.parentElement;
    const maxWidth = popup?.style.maxWidth;
    const width = Math.max(165, Math.min(340, (frame?.clientWidth || win.innerWidth) - 66));
    panel.style.width = width + "px";
    if (popup) popup.style.maxWidth = "none";
    let disposed = false, paintTimer, pending, resize, startHeight;
    const observer = new win.MutationObserver(() => {
      if (!panel.isConnected) dispose();
    });
    for (let parent = panel.parentNode; parent; parent = parent.parentNode) {
      observer.observe(parent, { childList: true });
    }
    win.addEventListener("pagehide", dispose, { once: true });
    if (popup && frame) {
      resize = new win.ResizeObserver(() => {
        if (!panel.isConnected) return;
        startHeight ??= popup.offsetHeight;
        const top = popup.offsetTop;
        const grow = popup.offsetHeight - startHeight;
        const shift = popup.classList.contains("page-popup-top-center") ? -grow : 0;
        const y = Math.max(6 - top, Math.min(shift, frame.clientHeight - top - popup.offsetHeight - 6));
        popup.style.translate = "0 " + y + "px";
      });
      resize.observe(popup);
    }

    function dispose(stop = true) {
      if (disposed) return;
      disposed = true;
      views.delete(doc);
      observer.disconnect();
      resize?.disconnect();
      win.removeEventListener("pagehide", dispose);
      clearTimeout(copyTimer);
      clearTimeout(paintTimer);
      if (stop) engine.stop(doc);
      if (popup) {
        popup.style.maxWidth = maxWidth;
        popup.style.removeProperty("translate");
      }
      if (panel.parentElement?.classList.contains("section")) panel.parentElement.remove();
      else panel.remove();
    }
    views.set(doc, { dispose });

    function paint(state) {
      if (disposed || !panel.isConnected) return;
      output.hidden = !state.text;
      output.textContent = state.text;
      warning.hidden = !state.error;
      warning.textContent = state.error || "";
      status.textContent = state.status;
      status.title = state.first != null ? PageGlossCore.stats(state) : config.model;
      run.hidden = !state.error && !state.complete;
      run.textContent = state.error ? "重试" : "重译";
      if (state.status === "术语表") run.hidden = true;
      copy.hidden = !state.complete;
    }

    function show(state) {
      if (disposed) return;
      pending = state;
      if (state.complete || state.error || !output.textContent || !state.text) {
        clearTimeout(paintTimer);
        paintTimer = null;
        paint(state);
      } else if (!paintTimer) {
        paintTimer = setTimeout(() => { paintTimer = null; paint(pending); }, 32);
      }
    }
    function start(force) {
      engine.run(doc, config, text, context, show, force);
    }
    if (config.auto) start(false);
  }

  return { render, getContext, clear() {
    for (const view of views.values()) view.dispose();
    PageGlossContext.clear();
  } };
})();

if (typeof module !== "undefined") module.exports = PageGlossReader;
