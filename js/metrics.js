/* mltype — run metrics.
   Counted per keystroke:
   - hits: accepted advancing keystrokes (chars, Enter, dedent-Backspace, Tab)
   - errors: rejected/wrong keystrokes
   - net: hits minus undone keystrokes (drives WPM so re-typed text isn't
     double counted)
   Auto-skipped indentation is never counted — you didn't type it. */

class RunMetrics {
  constructor() {
    this.startT = null;
    this.lastT = null;
    this.hits = 0;
    this.net = 0;
    this.errors = 0;
    this.missBy = new Map();   // expected label -> miss count
    this.latBy = new Map();    // expected label -> {n, sum} inter-key ms
    this.seconds = [];         // per-second {hits, errors}
  }

  _bucket(t) {
    const s = Math.floor((t - this.startT) / 1000);
    while (this.seconds.length <= s) this.seconds.push({ hits: 0, errors: 0 });
    return this.seconds[s];
  }

  begin(t) {
    this.startT = t;
    this.lastT = t;
  }

  onAdvance(label, t) {
    this.hits++;
    this.net++;
    this._bucket(t).hits++;
    const dt = t - this.lastT;
    if (dt > 30 && dt < 2000) {
      const rec = this.latBy.get(label) || { n: 0, sum: 0 };
      rec.n++;
      rec.sum += dt;
      this.latBy.set(label, rec);
    }
    this.lastT = t;
  }

  onError(label, t) {
    this.errors++;
    this._bucket(t).errors++;
    this.missBy.set(label, (this.missBy.get(label) || 0) + 1);
    this.lastT = t;
  }

  onBack() {
    this.net = Math.max(0, this.net - 1);
  }

  elapsed(t) { return this.startT === null ? 0 : (t - this.startT) / 1000; }

  wpm(t) {
    const min = this.elapsed(t) / 60;
    return min > 0 ? this.net / 5 / min : 0;
  }

  accuracy() {
    const total = this.hits + this.errors;
    return total > 0 ? this.hits / total : 1;
  }

  finalize(t) {
    const seconds = this.elapsed(t);
    const min = seconds / 60;

    // per-second raw wpm series (chars/5 per sec -> wpm), cumulative wpm series
    const raw = this.seconds.map((b) => (b.hits / 5) * 60);
    let acc = 0;
    const cumulative = this.seconds.map((b, i) => {
      acc += b.hits;
      return (acc / 5 / (i + 1)) * 60;
    });
    const errAt = this.seconds.map((b, i) => (b.errors > 0 ? i : -1)).filter((i) => i >= 0);

    // consistency: 1 - coefficient of variation of raw per-second wpm
    let consistency = 0;
    if (raw.length > 1) {
      const mean = raw.reduce((a, b) => a + b, 0) / raw.length;
      const variance = raw.reduce((a, b) => a + (b - mean) ** 2, 0) / raw.length;
      const cv = mean > 0 ? Math.sqrt(variance) / mean : 1;
      consistency = Math.max(0, Math.round((1 - cv) * 100));
    }

    const missed = [...this.missBy.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const slowest = [...this.latBy.entries()]
      .filter(([, r]) => r.n >= 3)
      .map(([label, r]) => [label, Math.round(r.sum / r.n)])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    return {
      wpm: Math.round(min > 0 ? this.net / 5 / min : 0),
      raw: Math.round(min > 0 ? this.hits / 5 / min : 0),
      accuracy: this.accuracy(),
      seconds,
      errors: this.errors,
      consistency,
      chart: { raw, cumulative, errAt },
      missed,
      slowest,
    };
  }
}
