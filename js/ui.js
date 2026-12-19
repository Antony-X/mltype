/* mltype — practice-screen + results rendering. All DOM for the typing
   surface lives here; app state and wiring live in main.js. */

const $ = (id) => document.getElementById(id);

const UI = {
  chW: 8,
  lineH: 22,
  lineEls: [],
  charEls: [],     // charEls[li][ci] -> span
  _caretTimer: null,
  _chart: null,    // kept for hover redraws

  measure() {
    // probe a real .line so lineH is the full line box (line-height), not
    // the glyph box — the caret must span the whole line like CodeMirror's
    const probe = document.createElement("div");
    probe.className = "line";
    probe.style.visibility = "hidden";
    probe.style.position = "absolute";
    const inner = document.createElement("span");
    inner.textContent = "0000000000";
    probe.appendChild(inner);
    $("code").appendChild(probe);
    this.chW = inner.getBoundingClientRect().width / 10;
    this.lineH = probe.getBoundingClientRect().height;
    probe.remove();
  },

  renderSnippet(lines) {
    const code = $("code");
    code.innerHTML = "";
    this.lineEls = [];
    this.charEls = [];
    for (const line of lines) {
      const el = document.createElement("div");
      el.className = "line";
      el.style.paddingLeft = line.indent + "ch";
      const spans = [];
      for (let i = 0; i < line.visText.length; i++) {
        const s = document.createElement("span");
        s.className = "ch" + (line.cls[i] ? " " + line.cls[i] : "");
        s.textContent = line.visText[i];
        el.appendChild(s);
        spans.push(s);
      }
      code.appendChild(el);
      this.lineEls.push(el);
      this.charEls.push(spans);
    }
    this.measure();
    $("caret").hidden = false;
  },

  setLinePad(li, col) {
    this.lineEls[li].style.paddingLeft = col + "ch";
  },

  markChar(li, ci, state) {
    const s = this.charEls[li][ci];
    if (!s) return;
    s.classList.toggle("done", state === "done" || state === "wrong");
    s.classList.toggle("wrong", state === "wrong");
  },

  clearChar(li, ci) {
    const s = this.charEls[li][ci];
    if (!s) return;
    s.classList.remove("done", "wrong");
  },

  caretCol(engine) {
    if (engine.phase === "indent") return engine.col;
    if (engine.phase === "text") return engine.cur.indent + engine.ci;
    return engine.cur.indent + engine.cur.visText.length;   // eol
  },

  updateCaret(engine, settings) {
    const caret = $("caret");
    const hint = $("keyhint");
    if (engine.done) {
      caret.hidden = true;
      hint.hidden = true;
      return;
    }
    // anchor on the real char spans (exact), falling back to col × chW only
    // where no span exists (indent phase, blank lines); span/line offsets are
    // relative to #code, the caret to .codebox — add #code's own offset
    const codeEl = $("code");
    const li = engine.li;
    const lineEl = this.lineEls[li];
    const spans = this.charEls[li];
    let cx;
    if (engine.phase === "text" && spans[engine.ci]) {
      cx = spans[engine.ci].offsetLeft;
    } else if (engine.phase === "eol" && spans.length > 0) {
      const last = spans[spans.length - 1];
      cx = last.offsetLeft + last.offsetWidth;
    } else {
      cx = engine.col * this.chW;
    }
    const x = cx + codeEl.offsetLeft;
    const y = lineEl.offsetTop + codeEl.offsetTop;
    caret.hidden = false;
    caret.style.left = x + "px";
    caret.style.top = y + "px";
    caret.style.height = this.lineH + "px";
    caret.scrollIntoView({ block: "nearest", inline: "nearest" });

    const exp = engine.expected();
    if (settings.keyHints && exp && exp.kind !== "char") {
      let label = KEY_LABEL[exp.kind];
      if (exp.kind === "backspace") {
        const n = Math.ceil((engine.col - engine.cur.indent) / (settings.backspaceDedent ? 4 : 1));
        label = "⌫".repeat(Math.min(n, 4));
      }
      if (exp.kind === "shift-enter") label = "⇧⏎ run";
      hint.textContent = label;
      hint.hidden = false;
      if (exp.kind === "backspace") {
        // in a dedent the line text sits right of the caret — float above it
        hint.style.left = x + "px";
        hint.style.top = Math.max(0, y - 24) + "px";
      } else {
        hint.style.left = x + 10 + "px";
        hint.style.top = y + (this.lineH - 22) / 2 + "px";
      }
    } else {
      hint.hidden = true;
    }
  },

  caretTyping() {
    const caret = $("caret");
    caret.classList.add("typing");
    clearTimeout(this._caretTimer);
    this._caretTimer = setTimeout(() => caret.classList.remove("typing"), 900);
  },

  flashMiss(engine) {
    const cell = $("cell");
    cell.classList.remove("shake");
    void cell.offsetWidth;   // restart the animation
    cell.classList.add("shake");
    if (engine.phase === "text") {
      const s = this.charEls[engine.li][engine.ci];
      if (s) {
        s.classList.remove("miss");
        void s.offsetWidth;
        s.classList.add("miss");
      }
    } else {
      const hint = $("keyhint");
      hint.hidden = false;
      hint.style.borderColor = "var(--err)";
      hint.style.color = "var(--err)";
      setTimeout(() => {
        hint.style.borderColor = "";
        hint.style.color = "";
      }, 300);
    }
  },

  setCellActive(on) {
    $("cell").classList.toggle("active", on);
  },

  fmtTime(seconds) {
    const s = Math.floor(seconds);
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  },

  liveStats(metrics, now, engine) {
    $("liveWpm").textContent = metrics.startT === null ? "0" : String(Math.round(metrics.wpm(now)));
    $("liveAcc").textContent = Math.round(metrics.accuracy() * 100) + "%";
    $("liveTime").textContent = this.fmtTime(metrics.elapsed(now));
    const errEl = $("liveErr");
    errEl.hidden = metrics.errors === 0;
    errEl.textContent = metrics.errors + " err";
  },

  /* ---------- results ---------- */

  showResults(final, isNewPB) {
    $("resWpm").textContent = final.wpm;
    $("resAcc").textContent = Math.round(final.accuracy * 100) + "%";
    $("resRaw").textContent = final.raw;
    $("resTime").textContent = this.fmtTime(final.seconds);
    $("resCons").textContent = final.consistency + "%";
    $("resPB").classList.toggle("hidden", !isNewPB);

    const missed = $("resMissed");
    missed.innerHTML = "";
    if (final.missed.length) {
      missed.innerHTML = '<span class="rk-label">missed</span>' +
        final.missed.map(([k, n]) => `<span class="rk">${escapeHtml(k)} <b>×${n}</b></span>`).join("");
    }
    const slowest = $("resSlowest");
    slowest.innerHTML = "";
    if (final.slowest.length) {
      slowest.innerHTML = '<span class="rk-label">slowest</span>' +
        final.slowest.map(([k, ms]) => `<span class="rk slow">${escapeHtml(k)} <b>${ms}ms</b></span>`).join("");
    }

    $("results").classList.remove("hidden");   // unhide BEFORE drawing: a display:none canvas measures 0 wide
    this._chart = final.chart;
    this.drawChart();
    $("statsbar").querySelector(".bar-hints").textContent = "enter next · esc retry";
  },

  hideResults() {
    $("results").classList.add("hidden");
    $("statsbar").querySelector(".bar-hints").textContent = "esc restart · ctrl+enter next";
    this._chart = null;
  },

  /* wpm-over-time: cumulative wpm (ember) + raw per-second wpm (periwinkle)
     + × marks on seconds that had errors. One axis, one unit. */
  drawChart(hoverSec = -1) {
    const chart = this._chart;
    const canvas = $("resChart");
    if (!chart || chart.raw.length === 0) { canvas.style.display = "none"; return; }
    canvas.style.display = "block";

    const css = getComputedStyle(document.documentElement);
    const C = {
      wpm: css.getPropertyValue("--accent").trim(),
      raw: css.getPropertyValue("--chart-raw").trim(),
      err: css.getPropertyValue("--err").trim(),
      grid: css.getPropertyValue("--border").trim(),
      text: css.getPropertyValue("--ink-muted").trim(),
    };

    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth;
    const H = 120;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.font = "10px " + css.getPropertyValue("--mono");

    const padL = 30, padR = 8, padT = 8, padB = 16;
    const n = chart.raw.length;
    const maxY = Math.max(10, ...chart.raw, ...chart.cumulative);
    const yMax = Math.ceil(maxY / 20) * 20;
    const px = (i) => padL + (n === 1 ? 0 : (i / (n - 1)) * (W - padL - padR));
    const py = (v) => padT + (1 - v / yMax) * (H - padT - padB);

    // recessive grid + y labels
    ctx.strokeStyle = C.grid;
    ctx.fillStyle = C.text;
    ctx.lineWidth = 1;
    for (const v of [0, yMax / 2, yMax]) {
      ctx.beginPath();
      ctx.moveTo(padL, py(v));
      ctx.lineTo(W - padR, py(v));
      ctx.stroke();
      ctx.fillText(String(v), 2, py(v) + 3);
    }
    ctx.textAlign = "right";
    ctx.fillText(n + "s", W - padR, H - 4);
    ctx.textAlign = "left";

    const drawLine = (data, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      data.forEach((v, i) => (i === 0 ? ctx.moveTo(px(i), py(v)) : ctx.lineTo(px(i), py(v))));
      ctx.stroke();
    };

    drawLine(chart.raw, C.raw, 1.5);
    drawLine(chart.cumulative, C.wpm, 2.5);

    // error marks: × on the raw line at seconds that had errors
    ctx.strokeStyle = C.err;
    ctx.lineWidth = 1.5;
    for (const s of chart.errAt) {
      const x = px(s), y = py(chart.raw[s]);
      ctx.beginPath();
      ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3);
      ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3);
      ctx.stroke();
    }

    // hover crosshair
    if (hoverSec >= 0 && hoverSec < n) {
      ctx.strokeStyle = C.text;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(px(hoverSec), padT);
      ctx.lineTo(px(hoverSec), H - padB);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const [data, color] of [[chart.cumulative, C.wpm], [chart.raw, C.raw]]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px(hoverSec), py(data[hoverSec]), 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },

  bindChartHover() {
    const canvas = $("resChart");
    const tip = $("chartTip");
    canvas.addEventListener("mousemove", (e) => {
      const chart = this._chart;
      if (!chart) return;
      const rect = canvas.getBoundingClientRect();
      const padL = 30, padR = 8;
      const n = chart.raw.length;
      const frac = (e.clientX - rect.left - padL) / Math.max(1, rect.width - padL - padR);
      const s = Math.max(0, Math.min(n - 1, Math.round(frac * (n - 1))));
      this.drawChart(s);
      const errs = chart.errAt.includes(s) ? " · err" : "";
      tip.textContent = `${this.fmtTime(s + 1)} · ${Math.round(chart.cumulative[s])} wpm · ${Math.round(chart.raw[s])} raw${errs}`;
      tip.hidden = false;
      tip.style.left = Math.min(e.clientX - rect.left + 12, rect.width - 150) + "px";
    });
    canvas.addEventListener("mouseleave", () => {
      tip.hidden = true;
      if (this._chart) this.drawChart();
    });
  },
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}
