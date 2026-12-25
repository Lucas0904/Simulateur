// Trace exacte du vol : part de la position de départ et suit chaque virage, au roulage comme en l'air.
// Un point est gardé dès que la corde s'écarterait de la vraie trajectoire de quelques dizaines de centimètres.
import { scaleAt, wrap180 } from './geo.js';
const MAX = 24000;
export class Trace {
  constructor() { this.X = []; this.Y = []; this.T = []; this.dir = null; this.dev = 0; }
  get n() { return this.X.length; }
  add(f, force) {
    const n = this.n; if (!n || force) { this.push(f); return; } const sc = scaleAt(f.y), dx = (f.x - this.X[n - 1]) * sc, dy = (f.y - this.Y[n - 1]) * sc, d = Math.hypot(dx, dy); if (d < 1.5) return;
    const a = f.d.trk; if (this.dir === null) this.dir = a; this.dev = Math.max(this.dev, Math.abs(wrap180(a - this.dir))); const s = d * this.dev * .0175 / 8;
    if (s > (f.onGround ? .1 : .35) || d > (f.onGround ? 40 : 300)) { this.push(f); this.dir = a; this.dev = 0; }
  }
  push(f) { this.X.push(f.x); this.Y.push(f.y); this.T.push(f.time); if (this.n > MAX) this.thin(); }
  thin() { // très long vol : la moitié la plus ancienne est simplifiée à 3 m près
    const X = this.X, Y = this.Y, T = this.T, m = MAX >> 1, keep = new Uint8Array(m), st = [[0, m - 1]], sc = scaleAt(Y[0]); keep[0] = keep[m - 1] = 1;
    while (st.length) { const [a, b] = st.pop(), dx = X[b] - X[a], dy = Y[b] - Y[a], L = Math.hypot(dx, dy) || 1; let k = 0, w = 3 / sc; for (let i = a + 1; i < b; i++) { const e = L > 1 ? Math.abs((X[i] - X[a]) * dy - (Y[i] - Y[a]) * dx) / L : Math.hypot(X[i] - X[a], Y[i] - Y[a]); if (e > w) { w = e; k = i; } } if (k) { keep[k] = 1; st.push([a, k], [k, b]); } }
    const I = []; for (let i = 0; i < this.n; i++) if (i >= m || keep[i]) I.push(i); this.X = I.map(i => X[i]); this.Y = I.map(i => Y[i]); this.T = I.map(i => T[i]);
  }
  cut(t) { while (this.n > 1 && this.T[this.n - 1] > t) { this.X.pop(); this.Y.pop(); this.T.pop(); } this.dir = null; this.dev = 0; }
  // P : position à l'écran ; w, h : taille de la carte ; fin : position actuelle de l'avion
  draw(c, P, w, h, fin) {
    if (!this.n) return; c.beginPath(); let px, py, up = true; const go = (x, y, last) => {
      if (px !== undefined && !last && Math.abs(x - px) + Math.abs(y - py) < 1) return;
      if (px !== undefined) { if (Math.max(px, x) < -9 || Math.min(px, x) > w + 9 || Math.max(py, y) < -9 || Math.min(py, y) > h + 9) up = true; else { if (up) c.moveTo(px, py); c.lineTo(x, y); up = false; } } px = x; py = y; };
    for (let i = 0; i < this.n; i++) go(...P(this.X[i], this.Y[i])); go(...P(...fin), true);
    c.lineJoin = c.lineCap = 'round'; c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 7.5; c.stroke(); c.strokeStyle = '#0a55e0'; c.lineWidth = 4; c.stroke();
    const [x, y] = P(this.X[0], this.Y[0]); c.beginPath(); c.arc(x, y, 6.5, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#0a55e0'; c.lineWidth = 3.5; c.stroke(); c.lineJoin = 'miter'; c.lineCap = 'butt';
  }
}
