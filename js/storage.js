/* mltype — localStorage persistence: settings, history, PBs, custom snippets. */

const DEFAULT_SETTINGS = {
  theme: "lab",              // lab | paper | midnight
  fontSize: 15,
  errorMode: "stop",         // stop | flow
  shiftEnterFinish: true,    // finish the snippet with the run-cell chord
  colonIndent: true,         // Enter after ":" auto-indents +4
  bracketIndent: true,       // Enter after an opened bracket auto-indents +4
  backspaceDedent: true,     // Backspace in leading whitespace removes 4 spaces
  keyHints: true,            // show ⏎ ⌫ ⇧⏎ badges for structural keystrokes
};

const Store = {
  _get(key, fallback) {
    try {
      const v = localStorage.getItem("mltype." + key);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },

  _set(key, value) {
    try {
      localStorage.setItem("mltype." + key, JSON.stringify(value));
    } catch {
      /* storage unavailable — app still works, nothing persists */
    }
  },

  loadSettings() {
    return { ...DEFAULT_SETTINGS, ...this._get("settings", {}) };
  },

  saveSettings(settings) {
    this._set("settings", settings);
  },

  history() {
    return this._get("history", []);
  },

  pushResult(entry) {
    const h = this.history();
    h.push(entry);
    if (h.length > 1000) h.splice(0, h.length - 1000);
    this._set("history", h);
  },

  pbs() {
    return this._get("pbs", {});
  },

  /* returns true when this run sets a new personal best */
  submitPB(snippetId, wpm) {
    const pbs = this.pbs();
    const prev = pbs[snippetId];
    if (prev === undefined || wpm > prev) {
      pbs[snippetId] = wpm;
      this._set("pbs", pbs);
      return prev !== undefined;   // first run isn't celebrated as a "new pb"
    }
    return false;
  },

  customSnippets() {
    return this._get("custom", []);
  },

  addCustomSnippet(title, code) {
    const list = this.customSnippets();
    const snip = {
      id: "custom-" + Date.now().toString(36),
      title,
      cat: "custom",
      size: code.split("\n").length <= 8 ? "drill" : "full",
      code,
    };
    list.push(snip);
    this._set("custom", list);
    return snip;
  },

  removeCustomSnippet(id) {
    this._set("custom", this.customSnippets().filter((s) => s.id !== id));
  },
};
