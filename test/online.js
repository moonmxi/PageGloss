/* Uses one synthetic PDF in the isolated profile created by online.py. */
function install() {}
function uninstall() {}
function shutdown() {}
function onMainWindowLoad() {}
function onMainWindowUnload() {}

function startup() {
  if (PathUtils.profileDir !== expected || Zotero.DataDirectory.dir !== PathUtils.join(expected, "library")) return;
  setTimeout(testReader, 100);
}

async function testReader() {
  const path = name => PathUtils.join(expected, name);
  const result = { rows: [] };
  const delay = n => new Promise(resolve => setTimeout(resolve, n));
  async function waitFor(label, fn) {
    const until = Date.now() + 30000;
    while (Date.now() < until) {
      const data = fn();
      if (data) return data;
      await delay(10);
    }
    throw Error("Timed out at " + label);
  }
  let prefs;
  try {
    await waitFor("startup", () => Zotero.PageGloss && Zotero.getMainWindow()?.ZoteroPane);
    await Zotero.uiReadyPromise;
    prefs = Zotero.Utilities.Internal.openPreferences("pagegloss-settings");
    const field = id => prefs.document.getElementById("pg-" + id);
    await waitFor("preferences", () => field("model")?.value === "deepseek-flash");
    if (field("url").value !== "https://api.deepseek.com/chat/completions") throw Error("Unexpected service");
    field("remember").checked = false;
    field("key").value = Services.env.get("PAGEGLOSS_TEST_TOKEN");
    Services.env.set("PAGEGLOSS_TEST_TOKEN", "");
    field("save").click();
    await waitFor("save", () => field("feedback").textContent.includes("已保存"));
    prefs.close();
    const parent = new Zotero.Item("journalArticle");
    parent.setField("title", "Scheduling Collective Communication on GPU Clusters");
    parent.setField("abstractNote", "We introduce Contention-Aware Routing (CAR) for GPU clusters. The evaluation uses three network topologies.");
    await parent.saveTx();
    const item = await Zotero.Attachments.importFromFile({ file: path("samples.pdf"), parentItemID: parent.id });
    const reader = await Zotero.Reader.open(item.id);
    const view = await waitFor("viewer", () => reader._internalReader?._primaryView);
    const chars = await waitFor("PDF text", () => view._pdfPages?.[0]?.chars);
    const doc = reader._iframeWindow.document;
    const letters = Array.from(chars, ch => ch.c).join("");
    const compact = letters.replace(/\s/g, "");
    const offsets = Array.from(letters, (ch, i) => /\s/.test(ch) ? -1 : i).filter(i => i >= 0);
    let pointer = 0;
    for (const [, text] of samples) {
      const needle = text.replace(/\s/g, "");
      const at = compact.indexOf(needle, pointer);
      if (at < 0) throw Error("PDF sample missing " + result.rows.length);
      pointer = at + needle.length;
      const start = offsets[at], end = offsets[pointer - 1] + 1;
      const range = { position: { pageIndex: 0, rects: [Array.from(chars[start].rect)] },
        anchor: true, head: true, anchorOffset: start, headOffset: end,
        text, sortIndex: "00000|" + String(start).padStart(6, "0") + "|00100" };
      const selection = Components.utils.cloneInto([range], reader._iframeWindow);
      const then = Date.now();
      view._setSelectionRanges(selection);
      const panel = await waitFor("popup", () => doc.querySelector(".pagegloss"));
      const output = panel.querySelector(".pg-translation");
      const label = panel.querySelector("span");
      await waitFor("translation", () => {
        if (label.textContent === "翻译失败") throw Error(panel.lastChild.textContent);
        return output.textContent;
      });
      const first = Date.now() - then;
      await waitFor("completion", () => {
        if (label.textContent === "翻译失败") throw Error(panel.lastChild.textContent);
        return label.textContent === "已完成";
      });
      result.rows.push({ source: text, translation: output.textContent, first, total: Date.now() - then, network: label.title });
      await IOUtils.writeUTF8(path("online.json"), JSON.stringify(result, null, 2));
      view._setSelectionRanges();
      await waitFor("hide", () => !doc.querySelector(".pagegloss"));
    }
  } catch (e) {
    result.error = String(e).replace(/sk-[a-zA-Z0-9_-]+/g, "[hidden]");
  } finally {
    if (prefs && !prefs.closed) prefs.close();
    await IOUtils.writeUTF8(path("online.json"), JSON.stringify(result, null, 2));
    Services.startup.quit(Components.interfaces.nsIAppStartup.eAttemptQuit);
  }
}
