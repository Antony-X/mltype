/* mltype — tiny Python scanner.
   One pass produces, per line:
   - a css token class for every character (classic-notebook style coloring)
   - structure info the keystroke compiler needs: indent, blank,
     bracket depth at line start/end, whether the line ends with a colon
     (strings and comments excluded from all structure decisions). */

const PY_KEYWORDS = new Set([
  "False", "None", "True", "and", "as", "assert", "async", "await", "break",
  "class", "continue", "def", "del", "elif", "else", "except", "finally",
  "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal",
  "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
]);

const PY_BUILTINS = new Set([
  "print", "len", "range", "enumerate", "zip", "list", "dict", "set", "tuple",
  "int", "float", "str", "bool", "bytes", "type", "isinstance", "issubclass",
  "super", "min", "max", "sum", "abs", "round", "sorted", "reversed", "map",
  "filter", "any", "all", "open", "getattr", "setattr", "hasattr", "repr",
  "iter", "next", "vars", "callable", "format", "divmod", "pow", "slice",
  "staticmethod", "classmethod", "property", "Exception", "ValueError",
  "KeyError", "TypeError", "RuntimeError", "IndexError", "StopIteration",
]);

const NUM_RE = /^(0[xXoObB][0-9a-fA-F_]+|\d[\d_]*(\.[\d_]*)?([eE][+-]?\d+)?[jJ]?|\.\d[\d_]*([eE][+-]?\d+)?[jJ]?)/;
const IDENT_RE = /^[A-Za-z_]\w*/;

/* lines: array of raw line strings.
   Returns { charCls: string[][], info: [{indent, blank, endsWithColon, startDepth, endDepth}] } */
function pyAnalyze(lines) {
  const charCls = [];
  const info = [];
  let triple = null;   // open triple-quote char carried across lines
  let depth = 0;       // open-bracket depth carried across lines

  for (const line of lines) {
    const cls = new Array(line.length).fill("");
    const startDepth = depth;
    let lastMeaningful = "";   // last non-space char outside strings/comments
    let prevWord = "";         // for coloring names after def/class
    let i = 0;

    const indentMatch = line.match(/^ */);
    const indent = indentMatch[0].length;
    const blank = line.trim().length === 0;

    // continue an open triple-quoted string
    if (triple !== null) {
      const close = line.indexOf(triple.repeat(3));
      const end = close === -1 ? line.length : close + 3;
      for (let k = 0; k < end; k++) cls[k] = "t-str";
      if (close !== -1) triple = null;
      i = end;
      lastMeaningful = i > 0 ? "s" : "";
    }

    while (i < line.length) {
      const c = line[i];

      if (c === " ") { i++; continue; }

      if (c === "#") {
        for (let k = i; k < line.length; k++) cls[k] = "t-com";
        break;
      }

      if (c === '"' || c === "'") {
        i = scanString(line, i, i, cls);
        lastMeaningful = "s";
        prevWord = "";
        continue;
      }

      if (/[A-Za-z_]/.test(c)) {
        const ident = line.slice(i).match(IDENT_RE)[0];
        const after = line[i + ident.length];
        if (/^[rbufRBUF]{1,2}$/.test(ident) && (after === '"' || after === "'")) {
          // string prefix like f"..." — color the prefix as string too
          i = scanString(line, i, i + ident.length, cls);
          lastMeaningful = "s";
          prevWord = "";
          continue;
        }
        let cc = "";
        if (PY_KEYWORDS.has(ident)) cc = "t-kw";
        else if (ident === "self" || ident === "cls") cc = "t-self";
        else if (prevWord === "def" || prevWord === "class") cc = "t-def";
        else if (PY_BUILTINS.has(ident)) cc = "t-bi";
        for (let k = 0; k < ident.length; k++) cls[i + k] = cc;
        prevWord = ident;
        lastMeaningful = ident[ident.length - 1];
        i += ident.length;
        continue;
      }

      const numMatch = line.slice(i).match(NUM_RE);
      if (numMatch && /[\d.]/.test(c)) {
        // "." only starts a number when followed by a digit
        if (c !== "." || /\d/.test(line[i + 1] || "")) {
          for (let k = 0; k < numMatch[0].length; k++) cls[i + k] = "t-num";
          lastMeaningful = "n";
          prevWord = "";
          i += numMatch[0].length;
          continue;
        }
      }

      if (c === "@" && line.slice(0, i).trim() === "") {
        // decorator: @ plus dotted name
        let k = i;
        while (k < line.length && /[@\w.]/.test(line[k])) { cls[k] = "t-dec"; k++; }
        lastMeaningful = line[k - 1];
        prevWord = "";
        i = k;
        continue;
      }

      if ("([{".includes(c)) depth++;
      if (")]}".includes(c)) depth = Math.max(0, depth - 1);

      cls[i] = /[+\-*/%=<>!&|^~@]/.test(c) ? "t-op" : "t-pun";
      lastMeaningful = c;
      prevWord = "";
      i++;
    }

    charCls.push(cls);
    info.push({
      indent,
      blank,
      endsWithColon: lastMeaningful === ":",
      startDepth,
      endDepth: depth,
    });

    // helper: scans a string starting at strStart (prefix chars from `from`);
    // returns index after the string, marks cls, may set `triple`
    function scanString(text, from, strStart, out) {
      const q = text[strStart];
      const isTriple = text.slice(strStart, strStart + 3) === q.repeat(3);
      let j;
      if (isTriple) {
        const close = text.indexOf(q.repeat(3), strStart + 3);
        j = close === -1 ? text.length : close + 3;
        if (close === -1) triple = q;
      } else {
        j = strStart + 1;
        while (j < text.length) {
          if (text[j] === "\\") { j += 2; continue; }
          if (text[j] === q) { j++; break; }
          j++;
        }
      }
      for (let k = from; k < j; k++) out[k] = "t-str";
      return j;
    }
  }

  return { charCls, info };
}
