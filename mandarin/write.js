// Écriture : affichage du carré 米字格, encre sensible à la pression, reconnaissance de chaque trait.
// Repère des données : 1024 × 1024, y vers le haut, origine à 900. Ici tout est converti en y vers le bas.
const Strokes = (() => {
  const N = 24;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const len = p => p.slice(1).reduce((s, q, i) => s + dist(p[i], q), 0);
  function resample(p, n = N) {
    const L = len(p); if (!L) return Array.from({ length: n }, () => p[0]);
    const out = [p[0]]; let acc = 0, k = 1;
    for (let i = 1; i < p.length; i++) {
      const d = dist(p[i - 1], p[i]);
      while (k < n - 1 && acc + d >= L * k / (n - 1)) {
        const t = (L * k / (n - 1) - acc) / d;
        out.push([p[i - 1][0] + t * (p[i][0] - p[i - 1][0]), p[i - 1][1] + t * (p[i][1] - p[i - 1][1])]); k++;
      }
      acc += d;
    }
    while (out.length < n) out.push(p[p.length - 1]);
    return out;
  }
  function norm(p) {
    const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cy = p.reduce((s, q) => s + q[1], 0) / p.length;
    const r = Math.sqrt(p.reduce((s, q) => s + (q[0] - cx) ** 2 + (q[1] - cy) ** 2, 0) / p.length) || 1;
    return p.map(q => [(q[0] - cx) / r, (q[1] - cy) / r]);
  }
  function frechet(a, b) {
    let prev = [];
    a.forEach((p, i) => {
      const cur = [];
      b.forEach((q, j) => {
        const m = i && j ? Math.min(prev[j], prev[j - 1], cur[j - 1]) : i ? prev[j] : j ? cur[j - 1] : 0;
        cur.push(Math.max(m, dist(p, q)));
      });
      prev = cur;
    });
    return prev[prev.length - 1];
  }
  // Écart entre un tracé et le trait attendu ; Infinity s'il ne correspond pas.
  function gap(user, med, easy) {
    const k = easy ? 1.2 : 1, u = resample(user), m = resample(med), lu = len(user), lm = len(med);
    if (dist(u[0], m[0]) > 230 * k || dist(u[N - 1], m[N - 1]) > 250 * k) return Infinity;
    if ((lu + 40) / (lm + 40) < .4 || (lu + 40) / (lm + 40) > 2.2) return Infinity;
    const avg = u.reduce((s, p, i) => s + dist(p, m[i]), 0) / N;
    if (avg > 170 * k) return Infinity;
    let cos = 0;
    for (let i = 3; i < N; i += 3) {
      const a = [u[i][0] - u[i - 3][0], u[i][1] - u[i - 3][1]], b = [m[i][0] - m[i - 3][0], m[i][1] - m[i - 3][1]];
      cos += (a[0] * b[0] + a[1] * b[1]) / ((Math.hypot(...a) * Math.hypot(...b)) || 1);
    }
    if (cos / 7 < .35) return Infinity;
    if (lm > 180 && frechet(norm(u), norm(m)) > .95 * k) return Infinity;
    return avg;
  }
  // 'ok' | 'reverse' | 'order' | 'no'
  function judge(user, meds, i, easy) {
    if (len(user) < 12) return 'no';
    const g = gap(user, meds[i], easy);
    let other = Infinity; for (let j = i + 1; j < meds.length; j++) other = Math.min(other, gap(user, meds[j], false));
    if (g < Infinity && !(other < g * .4 && g > 90)) return 'ok';
    if (other < Infinity) return 'order';
    if (gap([...user].reverse(), meds[i], easy) < Infinity) return 'reverse';
    return 'no';
  }
  return { judge, gap, resample, len };
})();

class Pad {
  // opts : data {s,m}, mode 'guide' | 'memo' | 'free', penOnly(), onPen(), say(message), done(erreurs)
  constructor(host, opts) {
    Object.assign(this, opts); this.host = host; this.i = 0; this.miss = 0; this.total = 0; this.helped = 0; this.ink = []; this.cur = null; this.end = false;
    this.meds = this.data.m.map(m => m.map(([x, y]) => [x, 900 - y]));
    host.innerHTML = `<svg viewBox="0 0 1024 1024" aria-hidden="true"><path class="g" d="M0 512H1024M512 0V1024M0 0L1024 1024M1024 0L0 1024"/><g class="lo" transform="translate(0 900) scale(1 -1)"></g><g class="ld" transform="translate(0 900) scale(1 -1)"></g><g class="lh"></g></svg><canvas></canvas>`;
    this.lo = host.querySelector('.lo'); this.ld = host.querySelector('.ld'); this.lh = host.querySelector('.lh'); this.cv = host.querySelector('canvas');
    this.fit(); this.ro = new ResizeObserver(() => { this.fit(); this.paint(); }); this.ro.observe(host);
    const on = (e, f) => host.addEventListener(e, f, { signal: (this.ac ??= new AbortController()).signal, passive: false });
    on('pointerdown', e => this.down(e)); on('pointermove', e => this.move(e)); on('pointerup', e => this.up(e)); on('pointercancel', e => { if (this.cur?.id === e.pointerId) { this.cur = null; this.paint(); } });
    // Safari : évite Griffonner, la loupe et le défilement pendant l'écriture.
    on('touchstart', e => e.preventDefault()); on('touchmove', e => e.preventDefault()); on('contextmenu', e => e.preventDefault());
    this.draw();
  }
  destroy() { this.ac.abort(); this.ro.disconnect(); clearTimeout(this.t); cancelAnimationFrame(this.raf); this.dead = true; }
  fit() { const r = this.host.clientWidth || 300, d = Math.min(3, devicePixelRatio || 1); this.cv.width = this.cv.height = Math.round(r * d); this.k = this.cv.width / 1024; }
  pt(e) { const r = this.host.getBoundingClientRect(), b = 3; return [(e.clientX - r.left - b) / (r.width - 2 * b) * 1024, (e.clientY - r.top - b) / (r.height - 2 * b) * 1024, e.pointerType === 'pen' ? (e.pressure || .3) : .5]; }
  down(e) {
    if (this.end || this.busy) return;
    if (e.pointerType === 'pen') { if (this.cur?.touch) this.cur = null; this.onPen(); }   // le Pencil prend le pas sur la paume
    else if (e.pointerType === 'touch' && this.penOnly()) return;
    if (this.cur || e.button > 0) return;
    e.preventDefault(); try { this.host.setPointerCapture(e.pointerId); } catch { }
    this.cur = { id: e.pointerId, touch: e.pointerType === 'touch', p: [this.pt(e)] }; this.paint();
  }
  move(e) {
    if (this.cur?.id !== e.pointerId) return;
    const evs = e.getCoalescedEvents?.() ?? []; for (const x of evs.length ? evs : [e]) this.cur.p.push(this.pt(x)); this.paint();
  }
  up(e) {
    if (this.cur?.id !== e.pointerId) return;
    const p = this.cur.p; this.cur = null;
    if (this.mode === 'free') { this.ink.push(p); return this.paint(); }
    const r = Strokes.judge(p, this.meds, this.i, this.mode === 'guide');
    if (r === 'ok') {
      this.ink.push(p); this.i++; this.miss = 0; this.end = this.i === this.meds.length; this.draw();
      if (this.end) { this.say(this.total || this.helped ? 'Terminé.' : 'Parfait, sans erreur.'); this.done(this.total, this.helped); }
      else this.say(`Trait ${this.i} sur ${this.meds.length}.`);
    } else {
      this.miss++; this.total++;
      this.say(r === 'order' ? 'Ce trait vient plus tard : respecte l\'ordre.' : r === 'reverse' ? 'Bon trait, mais dans l\'autre sens.' : this.miss < 2 ? 'Pas tout à fait, réessaie.' : 'Regarde le trait, puis refais-le.');
      if (this.miss >= 2) this.show(this.i);
    }
    this.paint();
  }
  draw() {
    const all = this.data.s.map(d => `<path d="${d}"/>`);
    this.lo.innerHTML = this.mode === 'guide' || this.model ? all.map(p => p.replace('<path', '<path class="o"')).join('') : '';
    this.ld.innerHTML = this.mode === 'free' ? '' : all.slice(0, this.i).map(p => p.replace('<path', '<path class="d"')).join('');
    if (this.mode === 'guide' && !this.end) { const [x, y] = this.meds[this.i][0]; this.lh.innerHTML = `<circle class="n" cx="${x}" cy="${y}" r="32"/><text class="nt" x="${x}" y="${y + 16}">${this.i + 1}</text>`; } else if (!this.busy) this.lh.innerHTML = '';
    this.paint();
  }
  paint() {
    const c = this.cv.getContext('2d'), k = this.k; c.clearRect(0, 0, this.cv.width, this.cv.height); c.lineCap = c.lineJoin = 'round';
    const cs = getComputedStyle(this.host), red = cs.borderTopColor, ink = cs.color;
    const go = (p, col, a) => {
      c.strokeStyle = c.fillStyle = col; c.globalAlpha = a;
      if (p.length < 2) { c.beginPath(); c.arc(p[0][0] * k, p[0][1] * k, 14 * k, 0, 7); c.fill(); return; }
      if (a < 1) { c.lineWidth = 22 * k; c.beginPath(); p.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](q[0] * k, q[1] * k)); c.stroke(); return; }
      let w = p[0][2];
      for (let i = 1; i < p.length; i++) { w += (p[i][2] - w) * .3; c.lineWidth = (14 + 46 * w) * k; c.beginPath(); c.moveTo(p[i - 1][0] * k, p[i - 1][1] * k); c.lineTo(p[i][0] * k, p[i][1] * k); c.stroke(); }
    };
    if (this.mode === 'free') this.ink.forEach(p => go(p, ink, 1)); else if (this.end) this.ink.forEach(p => go(p, red, .55));
    if (this.cur) go(this.cur.p, ink, 1); c.globalAlpha = 1;
  }
  // Montre un trait en l'animant le long de sa ligne médiane.
  show(i) {
    return new Promise(res => {
      this.busy = true; const id = 'c' + Math.random().toString(36).slice(2), m = this.meds[i], L = Strokes.len(m) + 60;
      this.lh.innerHTML = `<clipPath id="${id}"><path d="${this.data.s[i]}" transform="translate(0 900) scale(1 -1)"/></clipPath><g clip-path="url(#${id})"><polyline class="h" points="${m.map(p => p.join()).join(' ')}" stroke-dasharray="${L} 3000"/></g>`;
      const h = this.lh.querySelector('.h'), dur = 250 + L * .9; let t0;
      const step = t => { if (this.dead) return res(); t0 ??= t; const f = Math.min(1, (t - t0) / dur); h.setAttribute('stroke-dashoffset', L * (1 - f)); if (f < 1) this.raf = requestAnimationFrame(step); else this.t = setTimeout(() => { this.busy = false; if (!this.demoing) this.draw(); res(); }, 250); };
      h.setAttribute('stroke-dashoffset', L); this.raf = requestAnimationFrame(step);
    });
  }
  hint() { if (this.busy || this.end) return; this.helped++; this.show(this.i); }
  async demo() {
    if (this.busy) return; this.demoing = true; const keep = this.i, ink = this.ink, end = this.end; this.end = false; this.ink = [];
    for (let i = 0; i < this.meds.length && !this.dead; i++) { this.ld.innerHTML = this.data.s.slice(0, i).map(d => `<path class="d" d="${d}"/>`).join(''); await this.show(i); }
    this.demoing = false; this.i = keep; this.ink = ink; this.end = end; if (!this.dead) this.draw();
  }
  clear() { if (this.busy) return; this.ink = []; this.i = this.miss = this.total = this.helped = 0; this.end = false; this.model = false; this.draw(); }
}
if (typeof module !== 'undefined') module.exports = { Strokes };
