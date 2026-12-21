/* This bootstrap runs only in a disposable profile created by prepare.py. */
function install() {}
function uninstall() {}
function shutdown() {}
function onMainWindowLoad() {}
function onMainWindowUnload() {}

function startup() {
  if (PathUtils.profileDir !== expected || Zotero.DataDirectory.dir !== PathUtils.join(expected, "library")) return;
  setTimeout(runTest, 100);
}

async function runTest() {
  const path = name => PathUtils.join(expected, name);
  const log = [];
  async function record(value) {
    log.push(value);
    await IOUtils.writeUTF8(path("steps.json"), JSON.stringify(log, null, 2));
  }
  const delay = n => new Promise(r => setTimeout(r, n));
  async function snapshot(win, element, name) {
    try {
      await delay(130);
      const rect = element.getBoundingClientRect();
      const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      canvas.width = Math.ceil(rect.width) + 14;
      canvas.height = Math.ceil(rect.height) + 14;
      const ctx = canvas.getContext("2d");
      ctx.drawWindow(win, rect.x - 7, rect.y - 7, canvas.width, canvas.height, "#fff");
      const bytes = Uint8Array.from(atob(canvas.toDataURL().split(",")[1]), c => c.charCodeAt(0));
      await IOUtils.write(path(name + ".png"), bytes);
    } catch (e) { await record("snapshot " + String(e)); }
  }
  async function waitFor(name, test, timeout = 8500) {
    const end = Date.now() + timeout;
    do {
      const value = test();
      if (value) return value;
      await delay(25);
    } while (Date.now() < end);
    throw Error("Timed out: " + name);
  }
  let ok = false;
  try {
    await record("bootstrap");
    await waitFor("ready", () => Zotero.getMainWindow()?.ZoteroPane && Zotero.PageGloss);
    await Zotero.uiReadyPromise;
    await record("ready");
    const prefs = Zotero.Utilities.Internal.openPreferences("pagegloss-settings");
    const field = id => prefs.document.getElementById("pg-" + id);
    await waitFor("preferences", () => field("model")?.value === "deepseek-flash");
    await record("preferences loaded");
    if (field("test").getBoundingClientRect().bottom > prefs.innerHeight) throw Error("Trial button outside initial window");
    await snapshot(prefs, field("form"), "settings");
    field("url").value = (await IOUtils.readUTF8(path("server.txt"))).trim();
    field("key").value = "fixture-local";
    field("test").click();
    await waitFor("translation test", () => !field("test").disabled && field("feedback").textContent);
    await record(field("feedback").textContent);
    if (!field("feedback").textContent.includes("结果一致")) throw Error("Test response missing");
    const opts = Zotero.Prefs.get("pagegloss.options");
    if (!opts || opts.includes("fixture-local") || !Zotero.OSKeyStore.isEncrypted(JSON.parse(opts).encrypted)) throw Error("Key storage failed");
    prefs.close();
    const parent = new Zotero.Item("journalArticle");
    parent.setField("title", "Impact of treatment");
    await parent.saveTx();
    const item = await Zotero.Attachments.importFromFile({ file: path("fixture.pdf"), parentItemID: parent.id });
    const reader = await Zotero.Reader.open(item.id);
    await waitFor("reader", () => reader._internalReader?._primaryView, 12000);
    const view = reader._internalReader._primaryView;
    const chars = await waitFor("PDF text", () => view._pdfPages?.[0]?.chars, 12000);
    const doc = reader._iframeWindow.document;
    const list = Array.from(chars, ch => ch.c).join("");
    await record("PDF ready");
    function select(word = "effect") {
      const index = list.indexOf(word);
      if (index < 0) throw Error("PDF test word missing");
      const range = { position: { pageIndex: 0, rects: [Array.from(chars[index].rect)] },
        anchor: true, head: true, anchorOffset: index, headOffset: index + word.length,
        text: word, sortIndex: "00000|" + String(index).padStart(6, "0") + "|00100" };
      view._setSelectionRanges(Components.utils.cloneInto([range], reader._iframeWindow));
    }
    select();
    const output = () => doc.querySelector(".pagegloss .pg-translation");
    await waitFor("popup", output);
    await record("popup attached");
    await waitFor("partial output", () => output()?.textContent === "效");
    await record("partial output");
    await waitFor("complete output", () => doc.querySelector(".pagegloss")?.textContent.includes("已完成"));
    if (output().textContent !== "效应") throw Error("Bad translation");
    const panel = doc.querySelector(".pagegloss");
    await snapshot(reader._iframeWindow, panel.closest(".selection-popup"), "popup");
    await record({ popupWidth: panel.offsetWidth, popupHeight: panel.offsetHeight,
      text: panel.textContent, visible: !!output().offsetHeight });
    view._setSelectionRanges();
    await waitFor("unmount", () => !output());
    select();
    await waitFor("cache", () => doc.querySelector(".pagegloss")?.textContent.includes("缓存"));
    await record("reselected from cache");
    const sent = JSON.parse(await IOUtils.readUTF8(path("requests.json")));
    if (sent.length !== 2 || sent[1].context?.title !== "Impact of treatment" ||
        !sent[1].context.before?.includes("estimate") || !sent[1].context.after?.includes("treatment")) throw Error("Context or cache failure");
    select("treatment");
    await waitFor("second word partial", () => output()?.textContent === "治");
    select("income");
    await waitFor("third word", () => output()?.textContent === "收入");
    await delay(600);
    if (output()?.textContent !== "收入") throw Error("Stale text");
    await record("rapid reselection");
    const controls = () => Array.from(doc.querySelectorAll(".pagegloss button"));
    controls().find(b => b.textContent === "设置").click();
    const settings = await waitFor("open settings", () => Services.wm.getMostRecentWindow("zotero:pref"));
    const input = id => settings.document.getElementById("pg-" + id);
    await waitFor("restored settings", () => input("url")?.value?.includes("127.0.0.1"));
    input("domain-section").open = true;
    if (input("domain").value || input("glossary").value) throw Error("Unexpected defaults");
    input("domain").value = "test";
    input("clear-domain").click();
    if (input("domain").value || input("domain-label").textContent !== "通用翻译") throw Error("Clear domain failed");
    input("domain").value = "优先使用经济学术语";
    input("domain").dispatchEvent(new settings.Event("input"));
    if (input("domain-label").textContent !== "已自定义") throw Error("Domain indicator failed");
    input("auto").checked = false;
    input("context").checked = false;
    input("glossary").value = "effect=处理效应";
    input("save").click();
    await waitFor("save", () => input("feedback").textContent.includes("已保存"));
    if (JSON.parse(Zotero.Prefs.get("pagegloss.options")).config.domain !== "优先使用经济学术语") throw Error("Domain save failed");
    await record("domain edit, clear and save");
    settings.close();
    view._setSelectionRanges();
    await delay(150);
    select();
    await waitFor("manual mode", () => controls().some(b => b.textContent === "翻译"));
    if (output().textContent) throw Error("Manual mode triggered a request");
    controls().find(b => b.textContent === "翻译").click();
    await waitFor("glossary", () => output()?.textContent === "处理效应");
    await record("manual mode and local glossary");
    select("income");
    await waitFor("manual request", () => controls().some(b => b.textContent === "翻译"));
    controls().find(b => b.textContent === "翻译").click();
    await waitFor("manual translation", () => output()?.textContent === "收入");
    const all = JSON.parse(await IOUtils.readUTF8(path("requests.json")));
    if (all.length !== 5 || Object.keys(all[4]).length !== 1) throw Error("Unexpected context or request count");
    await record("selection only");
    await delay(750);
    ok = true;
  } catch (e) {
    await record(String(e) + " " + e.stack);
    const errors = Services.console.getMessageArray().map(x => x.message || String(x))
      .filter(m => /pagegloss|bootstrap.js|settings.js|core.js|reader.js/i.test(m));
    await record(errors.slice(-12));
    const prefs = Services.wm.getMostRecentWindow("zotero:pref");
    if (prefs) prefs.close();
  } finally {
    await IOUtils.writeUTF8(path("done.json"), JSON.stringify({ ok, log }, null, 2));
    Services.startup.quit(Components.interfaces.nsIAppStartup.eAttemptQuit);
  }
}
