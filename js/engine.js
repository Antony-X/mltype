/* mltype — typing engine with Jupyter keystroke emulation.

   The engine scores the keystroke stream you would perform in a notebook
   cell, not the raw characters of the snippet:
   - Enter carries indentation (+4 after a trailing colon or an opened
     bracket), and the carried whitespace is never typed.
   - When the next line is shallower than the carried indent, Backspace
     (one per 4-space level) is a REQUIRED keystroke — the real dedent
     motion.
   - When it is deeper (hand-aligned continuations), Tab (+4) or spaces
     are required.
   - The final keystroke is Shift+Enter — run the cell.

   Phases per line: "indent" (converge caret column to the line's indent)
   → "text" (type the visible characters) → "eol" (Enter / Shift+Enter). */

const KEY_LABEL = { enter: "⏎", "shift-enter": "⇧⏎", backspace: "⌫", indent: "⇥" };

/* code (normalized) + settings → per-line compiled structure */
function compileSnippet(code, opts) {
  const raw = code.split("\n");
  const { charCls, info } = pyAnalyze(raw);

  const lines = [];
  let carried = 0;
  for (let l = 0; l < raw.length; l++) {
    const inf = info[l];
    lines.push({
      raw: raw[l],
      indent: inf.blank ? 0 : inf.indent,
      blank: inf.blank,
      visText: inf.blank ? "" : raw[l].slice(inf.indent),
      cls: charCls[l].slice(inf.blank ? 0 : inf.indent),
      startCol: carried,
    });
    if (!inf.blank) {
      if (opts.colonIndent && inf.endsWithColon && inf.endDepth === 0) {
        carried = inf.indent + 4;
      } else if (opts.bracketIndent && inf.endDepth > inf.startDepth) {
        carried = inf.indent + 4;
      } else {
        carried = inf.indent;
      }
    }
  }
  return lines;
}

class TypingEngine {
  constructor(lines, opts) {
    this.lines = lines;
    this.opts = opts;
    this.li = 0;
    this.wrong = lines.map(() => new Set());  // flow-mode wrong char indexes
    this._initLine();
  }

  get cur() { return this.lines[this.li]; }
  get isLast() { return this.li === this.lines.length - 1; }
  get done() { return this.phase === "done"; }

  _initLine() {
    const L = this.cur;
    this.ci = 0;
    this.col = L.startCol;
    if (L.blank || L.visText.length === 0) this.phase = "eol";
    else this.phase = this.col === L.indent ? "text" : "indent";
    this._maybeAutoFinish();
  }

  /* without the Shift+Enter finisher, the run ends on the last character */
  _maybeAutoFinish() {
    if (this.phase === "eol" && this.isLast && !this.opts.shiftEnterFinish) {
      this.phase = "done";
    }
  }

  expected() {
    const L = this.cur;
    switch (this.phase) {
      case "indent":
        return this.col > L.indent ? { kind: "backspace" } : { kind: "indent" };
      case "text":
        return { kind: "char", char: L.visText[this.ci] };
      case "eol":
        return this.isLast ? { kind: "shift-enter" } : { kind: "enter" };
      default:
        return null;
    }
  }

  expectedLabel() {
    const exp = this.expected();
    if (!exp) return "";
    if (exp.kind === "char") return exp.char === " " ? "␣" : exp.char;
    return KEY_LABEL[exp.kind];
  }

  /* key: e.key; returns {type: "advance"|"error"|"error-advance"|"back"|"complete"|"ignore"} */
  handleKey(key, shift, ctrl) {
    if (this.phase === "done") return { type: "ignore" };
    if (ctrl && key === "Backspace") return this._wordBack();
    if (ctrl) return { type: "ignore" };

    const exp = this.expected();

    if (exp.kind === "char") {
      if (key === "Backspace") return this._back();
      if (key.length !== 1) return { type: "error" };
      if (key === exp.char) {
        this.ci++;
        if (this.ci === this.cur.visText.length) { this.phase = "eol"; this._maybeAutoFinish(); }
        return this.done ? { type: "complete" } : { type: "advance" };
      }
      if (this.opts.errorMode === "flow") {
        this.wrong[this.li].add(this.ci);
        this.ci++;
        if (this.ci === this.cur.visText.length) { this.phase = "eol"; this._maybeAutoFinish(); }
        return this.done ? { type: "complete" } : { type: "error-advance" };
      }
      return { type: "error" };
    }

    if (exp.kind === "enter") {
      if (key === "Enter" && !shift) {
        this.li++;
        this._initLine();
        return this.done ? { type: "complete" } : { type: "advance" };
      }
      if (key === "Backspace") return this._back();
      return { type: "error" };
    }

    if (exp.kind === "shift-enter") {
      if (key === "Enter" && shift) {
        this.phase = "done";
        return { type: "complete" };
      }
      if (key === "Backspace") return this._back();
      return { type: "error" };
    }

    if (exp.kind === "backspace") {
      if (key === "Backspace") {
        const unit = this.opts.backspaceDedent ? 4 : 1;
        this.col = unit === 4 ? Math.max(0, (Math.ceil(this.col / 4) - 1) * 4) : this.col - 1;
        if (this.col <= this.cur.indent) this._enterText();
        return { type: "advance" };
      }
      return { type: "error" };
    }

    /* exp.kind === "indent" — need MORE indentation than carried */
    if (key === "Tab") {
      const stop = (Math.floor(this.col / 4) + 1) * 4;
      if (stop <= this.cur.indent) {
        this.col = stop;
        if (this.col === this.cur.indent) this._enterText();
        return { type: "advance" };
      }
      return { type: "error" };
    }
    if (key === " ") {
      this.col++;
      if (this.col === this.cur.indent) this._enterText();
      return { type: "advance" };
    }
    if (key === "Backspace") return { type: "ignore" };
    return { type: "error" };
  }

  _enterText() {
    this.col = this.cur.indent;
    this.phase = this.cur.visText.length > 0 ? "text" : "eol";
    this._maybeAutoFinish();
  }

  /* Backspace as undo of the last typed char (never counted as an error) */
  _back() {
    if (this.phase === "eol" && this.cur.visText.length > 0 && !this.cur.blank) {
      this.phase = "text";
      this.ci = this.cur.visText.length - 1;
      this.wrong[this.li].delete(this.ci);
      return { type: "back" };
    }
    if (this.phase === "text" && this.ci > 0) {
      this.ci--;
      this.wrong[this.li].delete(this.ci);
      return { type: "back" };
    }
    return { type: "ignore" };
  }

  /* Ctrl+Backspace — delete back to the previous word boundary */
  _wordBack() {
    const text = this.cur.visText;
    let moved = false;
    const isWord = (ch) => /\w/.test(ch);
    // skip trailing spaces, then one run of word/non-word chars
    let r = this._back();
    while (r.type === "back") {
      moved = true;
      if (this.phase !== "text" || this.ci === 0) break;
      const prev = text[this.ci - 1];
      const curr = text[this.ci];
      if (curr !== " " && (prev === " " || isWord(prev) !== isWord(curr))) break;
      r = this._back();
    }
    return { type: moved ? "back" : "ignore" };
  }
}
