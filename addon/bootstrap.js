"use strict";

var pageGloss;

function install() {}
function uninstall() {}
function onMainWindowLoad() {}
function onMainWindowUnload() {}

async function startup({ id, rootURI }) {
  await Zotero.initializationPromise;
  for (const name of ["core", "settings", "context", "reader"]) {
    Services.scriptloader.loadSubScript(rootURI + name + ".js", globalThis);
  }
  const engine = new PageGlossCore.Engine({
    request: (url, init) => fetch(url, init),
    controller: owner => {
      const win = Zotero.getMainWindow() || owner.defaultView || owner.ownerGlobal;
      return new win.AbortController();
    },
    key: PageGlossSettings.key
  });
  function reset() {
    engine.reset();
    PageGlossReader.clear();
  }
  const pane = "pagegloss-settings";
  const onSelection = event => {
    try {
      PageGlossReader.render(event, engine, () => Zotero.Utilities.Internal.openPreferences(pane));
    } catch (e) {
      Zotero.logError("PageGloss reader: " + e + "\n" + e.stack);
    }
  };
  Zotero.PageGloss = { mount: root => PageGlossSettings.mount(root, engine, reset) };
  pageGloss = { reset, onSelection };
  await Zotero.PreferencePanes.register({
    pluginID: id, id: pane, label: "页译", src: "preferences.xhtml",
    stylesheets: ["preferences.css"], image: "icon.svg"
  });
  Zotero.Reader.registerEventListener("renderTextSelectionPopup", onSelection, id);
}

function shutdown() {
  if (!pageGloss) return;
  Zotero.Reader.unregisterEventListener("renderTextSelectionPopup", pageGloss.onSelection);
  pageGloss.reset();
  PageGlossSettings.forget();
  delete Zotero.PageGloss;
  pageGloss = null;
}
