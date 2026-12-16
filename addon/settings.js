"use strict";

var PageGlossSettings = (() => {
  const { configure, Notice, message, defaults } = PageGlossCore;
  const pref = "pagegloss.options";
  let sessionKey = null;

  function load() {
    const raw = Zotero.Prefs.get(pref);
    if (!raw) return { config: configure(defaults), remember: true, encrypted: "" };
    const stored = JSON.parse(raw);
    stored.config = { ...defaults, ...stored.config };
    return stored;
  }

  function needsKey(url) {
    return !["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname);
  }

  async function key(url) {
    if (sessionKey?.url === url) return sessionKey.token;
    const { encrypted } = load();
    if (encrypted) {
      let data;
      try {
        if (!Zotero.OSKeyStore.isEncrypted(encrypted)) throw new Error();
        data = JSON.parse(await Zotero.OSKeyStore.decrypt(encrypted));
      } catch { throw new Notice("密钥读取失败，请解锁系统密钥库或重新填写。"); }
      if (data.url !== url) throw new Notice("接口已更改，请重新填写 API Key。");
      return data.token;
    }
    if (needsKey(url)) throw new Notice("请在页译设置中填写 API Key。");
    return "";
  }

  async function save(config, value, remember) {
    const previous = load();
    let token = value.trim();
    if (!token && previous.config.url === config.url && (previous.encrypted || sessionKey)) {
      token = await key(config.url);
    }
    if (!token && needsKey(config.url)) throw new Notice("请为这个接口填写 API Key。");
    if (token && !/^[!-~]+$/.test(token)) throw new Notice("密钥中含有空格或无效字符。");
    const data = { url: config.url, token };
    let encrypted = "";
    if (token && remember) {
      try { encrypted = await Zotero.OSKeyStore.encrypt(JSON.stringify(data)); }
      catch { throw new Notice("系统密钥库不可用，请取消勾选加密保存，本次会话仍可使用。"); }
    }
    Zotero.Prefs.set(pref, JSON.stringify({ config, remember, encrypted }));
    sessionKey = !remember && token ? data : null;
  }

  function mount(root, engine, reset) {
    const el = name => root.querySelector("#pg-" + name);
    const fields = ["url", "model", "target", "domain", "glossary", "auto", "context"];
    const fieldProp = name => el(name).type === "checkbox" ? "checked" : "value";
    const { config, remember } = load();
    for (const name of fields) el(name)[fieldProp(name)] = config[name];
    el("remember").checked = remember;
    function updateDomain() {
      const value = el("domain").value.trim();
      el("domain-label").textContent = !value ? "通用翻译"
        : value === defaults.domain ? "AI Infra · 集合通信" : "已自定义";
    }
    el("domain").oninput = updateDomain;
    el("reset-domain").onclick = () => { el("domain").value = defaults.domain; updateDomain(); };
    el("clear-domain").onclick = () => { el("domain").value = ""; updateDomain(); };
    updateDomain();
    const feedback = (text, error = false) => {
      el("feedback").textContent = text;
      el("feedback").dataset.error = String(error);
      if (root.isConnected) el("feedback").scrollIntoView({ block: "nearest" });
    };
    function updateKey() {
      const stored = load().encrypted || sessionKey;
      el("key").value = "";
      el("key").placeholder = stored ? "已配置，留空沿用当前密钥" : "粘贴 API Key";
      el("clear").disabled = !stored;
    }
    updateKey();
    el("clear").onclick = () => {
      const options = load();
      Zotero.Prefs.set(pref, JSON.stringify({ ...options, encrypted: "" }));
      sessionKey = null;
      reset();
      updateKey();
      feedback("密钥已清除。");
    };
    el("default").onclick = () => {
      el("url").value = defaults.url;
      el("model").value = defaults.model;
      el("key").value = "";
      feedback("已填入 DeepSeek 地址和模型，请核对密钥后保存。");
    };
    async function apply(test) {
      const controls = Array.from(root.querySelectorAll("button, input, textarea"));
      let saved = false;
      try {
        const next = configure(Object.fromEntries(fields.map(n => [n, el(n)[fieldProp(n)]])));
        for (const item of controls) item.disabled = true;
        feedback("正在保存…");
        await save(next, el("key").value, el("remember").checked);
        saved = true;
        el("key").value = "";
        reset();
        feedback("已保存。");
        if (!test || !root.isConnected) return;
        const sentence = "Each rank launches an asynchronous AllReduce to overlap communication with computation.";
        await engine.run(root, { ...next, glossary: "" }, sentence, {}, state => {
          const stats = state.complete ? PageGlossCore.stats(state) : state.status;
          feedback("已保存 · " + stats + "\n" + sentence + "\n" + (state.error || state.text), !!state.error);
        }, true);
      } catch (e) { feedback(e instanceof Notice ? message(e) : "保存失败，请检查设置。", true); }
      finally {
        for (const item of controls) item.disabled = false;
        if (saved) updateKey();
        else el("clear").disabled = !(load().encrypted || sessionKey);
      }
    }
    el("save").onclick = () => apply(false);
    el("test").onclick = () => apply(true);
    root.addEventListener("unload", () => engine.stop(root), { once: true });
  }

  return { load, key, mount, forget: () => { sessionKey = null; } };
})();
