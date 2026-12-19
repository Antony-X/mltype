/* mltype — app wiring: input pipeline, snippet selection, modals, settings. */

let settings = Store.loadSettings();
let snippet = null;
let compiled = null;
let engine = null;
let metrics = null;
let activeCat = "all";
let sizeFilter = "all";   // all | drill | full

/* ---------- snippet selection ---------- */

function allSnippets() {
  return SNIPPETS.concat(Store.customSnippets());
}

function pool() {
  return allSnippets().filter((s) =>
    (activeCat === "all" || s.cat === activeCat) &&
    (sizeFilter === "all" || s.size === sizeFilter));
}

function normalizeCode(code) {
  let lines = code.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n")
    .map((l) => l.replace(/ +$/, ""));
  while (lines.length && lines[0].trim() === "") lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  return lines.join("\n");
}

function loadSnippet(s) {
  snippet = s;
  compiled = compileSnippet(normalizeCode(s.code), settings);
  engine = new TypingEngine(compiled, settings);
  metrics = new RunMetrics();

  $("snippetTitle").textContent = s.title;
  $("snippetCat").textContent = s.cat;
  $("snippetSize").textContent = s.size;
  const pb = Store.pbs()[s.id];
  $("snippetPB").textContent = pb ? "pb " + pb + " wpm" : "";

  UI.renderSnippet(compiled);
  UI.hideResults();
  UI.setCellActive(false);
  UI.setLinePad(engine.li, engine.phase === "indent" ? engine.col : engine.cur.indent);
  UI.updateCaret(engine, settings);
  UI.liveStats(metrics, performance.now(), engine);
}

function restart() {
  loadSnippet(snippet);
}

function nextRandom() {
  const p = pool();
  if (p.length === 0) { activeCat = "all"; sizeFilter = "all"; buildChips(); return nextRandom(); }
  let pick = p[Math.floor(Math.random() * p.length)];
  if (p.length > 1 && snippet && pick.id === snippet.id) {
    pick = p[(p.indexOf(pick) + 1) % p.length];
  }
  loadSnippet(pick);
}

/* ---------- typing input ---------- */

const mobileInput = $("mobileInput");

function isTouchDevice() {
  return window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
}

function normalizeMobileChar(ch) {
  if (ch === "\u201c" || ch === "\u201d") return '"';
  if (ch === "\u2018" || ch === "\u2019") return "'";
  if (ch === "\u00a0") return " ";
  return ch;
}

function resetMobileInput() {
  if (!mobileInput) return;
  mobileInput.value = " ";
  try { mobileInput.setSelectionRange(1, 1); } catch (_) {}
}

function focusMobileInput() {
  if (!mobileInput) return;
  resetMobileInput();
  try { mobileInput.focus({ preventScroll: true }); } catch (_) { mobileInput.focus(); }
}

function dispatchKey(key, shiftKey, ctrlKey) {
  if (!engine || engine.done) return;

  const now = performance.now();
  if (metrics.startT === null) {
    metrics.begin(now);
    UI.setCellActive(true);
  }

  const prevLi = engine.li;
  const prevCi = engine.ci;
  const prevPhase = engine.phase;
  const expLabel = engine.expectedLabel();

  const r = engine.handleKey(key, shiftKey, ctrlKey);

  switch (r.type) {
    case "advance":
    case "complete":
      metrics.onAdvance(expLabel, now);
      if (prevPhase === "text") UI.markChar(prevLi, prevCi, "done");
      break;
    case "error-advance":
      metrics.onError(expLabel, now);
      UI.markChar(prevLi, prevCi, "wrong");
      break;
    case "error":
      metrics.onError(expLabel, now);
      UI.flashMiss(engine);
      break;
    case "back":
      for (let i = engine.ci; i <= prevCi && prevPhase !== "eol"; i++) UI.clearChar(prevLi, i);
      if (prevPhase === "eol") {
        for (let i = engine.ci; i < engine.cur.visText.length; i++) UI.clearChar(prevLi, i);
      }
      metrics.onBack();
      break;
    default:
      return;   // ignored key: no visual update needed
  }

  UI.setLinePad(engine.li, engine.phase === "indent" ? engine.col : engine.cur.indent);
  UI.updateCaret(engine, settings);
  UI.caretTyping();
  UI.liveStats(metrics, now, engine);

  if (r.type === "complete") finishRun(now);
}

$("cell").addEventListener("click", () => {
  const openModal = document.querySelector(".modal:not(.hidden)");
  if (!openModal && engine && !engine.done) focusMobileInput();
});

if (mobileInput) {
  mobileInput.addEventListener("input", () => {
    const openModal = document.querySelector(".modal:not(.hidden)");
    if (openModal || !engine) { resetMobileInput(); return; }
    const val = mobileInput.value;
    resetMobileInput();
    if (val === "") {
      dispatchKey("Backspace", false, false);
      return;
    }
    const inserted = val.startsWith(" ") ? val.slice(1) : val;
    for (const rawCh of inserted) {
      if (rawCh === "\n") {
        if (engine.done) { nextRandom(); break; }
        const exp = engine.expected();
        dispatchKey("Enter", Boolean(exp && exp.kind === "shift-enter"), false);
      } else {
        dispatchKey(normalizeMobileChar(rawCh), false, false);
      }
    }
  });
}

document.addEventListener("keydown", (e) => {
  // modals swallow everything except Escape
  const openModal = document.querySelector(".modal:not(.hidden)");
  if (openModal) {
    if (e.key === "Escape") closeModals();
    return;
  }

  if (!engine) return;

  if (e.target === mobileInput) {
    if (e.isComposing || e.key === "Unidentified" || e.key === "Process" || e.keyCode === 229) {
      return;
    }
  }

  if (engine.done) {
    if (e.key === "Enter") { e.preventDefault(); nextRandom(); }
    if (e.key === "Escape") { e.preventDefault(); restart(); }
    return;
  }

  if (e.key === "Escape") { e.preventDefault(); restart(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); nextRandom(); return; }
  if ((e.ctrlKey || e.metaKey || e.altKey) && e.key !== "Backspace") return;

  const typable = e.key.length === 1 || ["Enter", "Backspace", "Tab"].includes(e.key);
  if (!typable) return;
  e.preventDefault();

  let shiftKey = e.shiftKey;
  if (e.key === "Enter" && !shiftKey && isTouchDevice()) {
    const exp = engine.expected();
    if (exp && exp.kind === "shift-enter") shiftKey = true;
  }
  dispatchKey(normalizeMobileChar(e.key), shiftKey, e.ctrlKey || e.metaKey);
});

$("mBtnTab").onclick = () => { dispatchKey("Tab", false, false); focusMobileInput(); };
$("mBtnRun").onclick = () => { dispatchKey("Enter", true, false); };
$("mBtnRestart").onclick = () => { restart(); focusMobileInput(); };
$("mBtnNext").onclick = () => { nextRandom(); focusMobileInput(); };
$("resBtnNext").onclick = () => { nextRandom(); if (isTouchDevice()) focusMobileInput(); };
$("resBtnRetry").onclick = () => { restart(); if (isTouchDevice()) focusMobileInput(); };

function finishRun(now) {
  const final = metrics.finalize(now);
  const isNewPB = Store.submitPB(snippet.id, final.wpm);
  Store.pushResult({
    id: snippet.id,
    title: snippet.title,
    wpm: final.wpm,
    raw: final.raw,
    acc: Math.round(final.accuracy * 100),
    seconds: Math.round(final.seconds),
    errors: final.errors,
    ts: Date.now(),
  });
  const pb = Store.pbs()[snippet.id];
  $("snippetPB").textContent = pb ? "pb " + pb + " wpm" : "";
  UI.setCellActive(false);
  UI.updateCaret(engine, settings);
  UI.showResults(final, isNewPB);
}

/* live clock while running */
setInterval(() => {
  if (metrics && metrics.startT !== null && !engine.done) {
    UI.liveStats(metrics, performance.now(), engine);
  }
}, 250);

/* ---------- category / size chips ---------- */

function buildChips() {
  const box = $("categoryChips");
  box.innerHTML = "";
  const cats = ["all", ...CATEGORY_ORDER.filter((c) => allSnippets().some((s) => s.cat === c))];
  for (const cat of cats) {
    const b = document.createElement("button");
    b.className = "chip" + (activeCat === cat ? " active" : "");
    b.textContent = cat;
    b.onclick = () => { activeCat = cat; buildChips(); nextRandom(); b.blur(); };
    box.appendChild(b);
  }
  for (const size of ["drill", "full"]) {
    const b = document.createElement("button");
    b.className = "chip" + (sizeFilter === size ? " active" : "");
    b.textContent = size === "drill" ? "drills" : "full";
    b.style.marginLeft = size === "drill" ? "14px" : "0";
    b.onclick = () => {
      sizeFilter = sizeFilter === size ? "all" : size;
      buildChips();
      nextRandom();
      b.blur();
    };
    box.appendChild(b);
  }
}

/* ---------- modals ---------- */

function openModal(id) {
  closeModals();
  $(id).classList.remove("hidden");
}

function closeModals() {
  document.querySelectorAll(".modal").forEach((m) => m.classList.add("hidden"));
  if (document.activeElement) document.activeElement.blur();
}

document.querySelectorAll(".modal").forEach((m) => {
  m.addEventListener("mousedown", (e) => { if (e.target === m) closeModals(); });
});
document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = closeModals));

/* picker */

$("btnPicker").onclick = () => { openModal("pickerModal"); buildPicker(); $("pickerSearch").focus(); };
$("pickerSearch").oninput = buildPicker;
$("btnAddCustom").onclick = () => { openModal("customModal"); $("customTitle").focus(); };

function buildPicker() {
  const q = $("pickerSearch").value.trim().toLowerCase();
  const list = $("pickerList");
  const pbs = Store.pbs();
  list.innerHTML = "";
  for (const cat of CATEGORY_ORDER) {
    const snips = allSnippets().filter((s) => s.cat === cat &&
      (!q || s.title.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)));
    if (!snips.length) continue;
    const h = document.createElement("div");
    h.className = "picker-group";
    h.textContent = cat;
    list.appendChild(h);
    for (const s of snips) {
      const row = document.createElement("button");
      row.className = "picker-row";
      row.innerHTML =
        `<span>${escapeHtml(s.title)}</span>` +
        `<span class="pr-size">${s.size} · ${s.code.split("\n").length}L</span>` +
        `<span class="pr-pb">${pbs[s.id] ? pbs[s.id] + " wpm" : ""}</span>` +
        (s.cat === "custom" ? `<span class="pr-del" data-del="${s.id}">del</span>` : "");
      row.onclick = (e) => {
        if (e.target.dataset.del) {
          Store.removeCustomSnippet(e.target.dataset.del);
          buildPicker();
          buildChips();
          return;
        }
        loadSnippet(s);
        closeModals();
      };
      list.appendChild(row);
    }
  }
  if (!list.children.length) {
    const empty = document.createElement("div");
    empty.className = "picker-group";
    empty.textContent = "nothing matches — clear the filter or add a custom snippet";
    list.appendChild(empty);
  }
}

/* custom snippets */

$("btnSaveCustom").onclick = () => {
  const title = $("customTitle").value.trim() || "untitled";
  const code = normalizeCode($("customCode").value);
  if (!code) { $("customCode").focus(); return; }
  const snip = Store.addCustomSnippet(title, code);
  $("customTitle").value = "";
  $("customCode").value = "";
  buildChips();
  closeModals();
  loadSnippet(snip);
};

/* stats */

$("btnStats").onclick = () => { openModal("statsModal"); buildStats(); };

function buildStats() {
  const h = Store.history();
  const body = $("statsBody");
  if (!h.length) {
    body.innerHTML = '<div class="picker-group">no runs yet — go type something</div>';
    return;
  }
  const totalSec = h.reduce((a, r) => a + r.seconds, 0);
  const best = Math.max(...h.map((r) => r.wpm));
  const last20 = h.slice(-20);
  const avg = Math.round(last20.reduce((a, r) => a + r.wpm, 0) / last20.length);

  const titleById = new Map(allSnippets().map((s) => [s.id, s.title]));
  const pbRows = Object.entries(Store.pbs())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([id, wpm]) =>
      `<div class="stats-row"><span class="sr-title">${escapeHtml(titleById.get(id) || id)}</span>` +
      `<span class="sr-right sr-wpm">${wpm} wpm</span></div>`)
    .join("");

  const recent = h.slice(-10).reverse()
    .map((r) =>
      `<div class="stats-row"><span class="sr-title">${escapeHtml(r.title)}</span>` +
      `<span>${r.acc}%</span><span class="sr-right sr-wpm">${r.wpm} wpm</span></div>`)
    .join("");

  body.innerHTML =
    '<div class="stats-top">' +
    `<div class="stats-cell"><span class="res-label">runs</span><span>${h.length}</span></div>` +
    `<div class="stats-cell"><span class="res-label">time typed</span><span>${UI.fmtTime(totalSec)}</span></div>` +
    `<div class="stats-cell"><span class="res-label">best</span><span>${best} wpm</span></div>` +
    `<div class="stats-cell"><span class="res-label">avg (last 20)</span><span>${avg} wpm</span></div>` +
    "</div>" +
    '<div class="stats-section">personal bests</div>' + pbRows +
    '<div class="stats-section">recent</div>' + recent;
}

/* settings */

$("btnSettings").onclick = () => { openModal("settingsModal"); buildSettings(); };

const SETTING_ROWS = [
  { key: "theme", label: "theme", type: "select", options: ["lab", "paper", "midnight"] },
  { key: "fontSize", label: "code font size", type: "range", min: 12, max: 22 },
  { key: "errorMode", label: "error mode", sub: "stop: wrong keys never advance · flow: marked and passed", type: "select", options: ["stop", "flow"] },
  { key: "shiftEnterFinish", label: "finish with shift+enter", sub: "run the cell to complete a snippet", type: "toggle" },
  { key: "colonIndent", label: "auto-indent after colon", sub: "enter after `:` carries +4 like a notebook", type: "toggle" },
  { key: "bracketIndent", label: "auto-indent inside brackets", sub: "enter after an open bracket carries +4", type: "toggle" },
  { key: "backspaceDedent", label: "backspace dedents 4 spaces", type: "toggle" },
  { key: "keyHints", label: "key hints", sub: "show ⏎ ⌫ ⇧⏎ badges at the caret", type: "toggle" },
];

const ENGINE_KEYS = new Set(["errorMode", "shiftEnterFinish", "colonIndent", "bracketIndent", "backspaceDedent"]);

function buildSettings() {
  const body = $("settingsBody");
  body.innerHTML = "";
  for (const row of SETTING_ROWS) {
    const div = document.createElement("div");
    div.className = "set-row";
    const label = `<div><div class="set-label">${row.label}</div>` +
      (row.sub ? `<div class="set-sub">${row.sub}</div>` : "") + "</div>";
    div.innerHTML = label + '<div class="set-ctl"></div>';
    const ctl = div.querySelector(".set-ctl");

    if (row.type === "toggle") {
      const t = document.createElement("button");
      t.className = "toggle" + (settings[row.key] ? " on" : "");
      t.onclick = () => {
        settings[row.key] = !settings[row.key];
        t.classList.toggle("on", settings[row.key]);
        applySetting(row.key);
      };
      ctl.appendChild(t);
    } else if (row.type === "select") {
      const sel = document.createElement("select");
      for (const o of row.options) {
        const opt = document.createElement("option");
        opt.value = o;
        opt.textContent = o;
        if (settings[row.key] === o) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.onchange = () => { settings[row.key] = sel.value; applySetting(row.key); };
      ctl.appendChild(sel);
    } else if (row.type === "range") {
      const val = document.createElement("span");
      val.className = "set-val";
      val.textContent = settings[row.key] + "px";
      const r = document.createElement("input");
      r.type = "range";
      r.min = row.min;
      r.max = row.max;
      r.value = settings[row.key];
      r.oninput = () => {
        settings[row.key] = Number(r.value);
        val.textContent = r.value + "px";
        applySetting(row.key);
      };
      ctl.appendChild(r);
      ctl.appendChild(val);
    }
    body.appendChild(div);
  }
}

function applySetting(key) {
  Store.saveSettings(settings);
  if (key === "theme") {
    document.documentElement.dataset.theme = settings.theme;
    if (engine.done) UI.drawChart();
  } else if (key === "fontSize") {
    document.documentElement.style.setProperty("--code-size", settings.fontSize + "px");
    UI.measure();
    UI.updateCaret(engine, settings);
  } else if (ENGINE_KEYS.has(key)) {
    restart();   // recompile the snippet under the new emulation rules
  } else {
    UI.updateCaret(engine, settings);
  }
}

/* ---------- boot ---------- */

$("brand").onclick = nextRandom;

const paramCat = new URLSearchParams(location.search).get("cat");
if (paramCat && CATEGORY_ORDER.includes(paramCat)) activeCat = paramCat;

document.documentElement.dataset.theme = settings.theme;
document.documentElement.style.setProperty("--code-size", settings.fontSize + "px");
buildChips();
UI.bindChartHover();
resetMobileInput();
nextRandom();
