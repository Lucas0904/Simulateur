// Revoir le vol : les cinq dernières minutes, enregistrées dix fois par seconde.
import * as THREE from 'three';
import { clamp, lerp } from './geo.js';
const N = 3000, STEP = .1, A = new THREE.Quaternion(), B = new THREE.Quaternion();
const KEEP = ['flapPos', 'flapF', 'gearPos', 'spoilPos', 'stall', 'fuel', 'ab', 'time', 'g'], HOLD = ['flap', 'gear', 'spoil', 'park', 'reverse', 'armed', 'onGround', 'stalled', 'overspeed', 'crashed'];

export class Replay {
  constructor(app) { this.app = app; this.on = false; this.clear(); }
  clear() { this.L = []; this.on = false; this.go = false; this.t = 0; this.speed = 1; }
  get length() { return this.L.length > 1 ? this.L[this.L.length - 1].t - this.L[0].t : 0; }

  snap() {
    const f = this.app.f, d = f.d, s = { t: f.time, x: f.x, y: f.y, h: f.pos.y, q: f.q.toArray(), v: f.vel.toArray(), n: f.eng.map(e => e.n), on: f.eng.map(e => e.on), i: [f.in.pitch, f.in.roll, f.in.yaw, f.in.thr, f.in.brake], sf: [f.sf.e, f.sf.a, f.sf.r], cas: d.cas, tas: d.tas, mach: d.mach, al: d.alpha, be: d.beta, thr: this.app.thr, hour: this.app.hour };
    for (const k of KEEP) s[k] = f[k]; for (const k of HOLD) s[k] = f[k]; return s;
  }
  rec() { const f = this.app.f, l = this.L[this.L.length - 1]; if (l && f.time - l.t < STEP) return; this.L.push(this.snap()); if (this.L.length > N) this.L.splice(0, 200); }

  show(a, b, k) {
    const f = this.app.f, d = f.d, m = (p, q) => lerp(p, q, k); f.x = m(a.x, b.x); f.y = m(a.y, b.y); f.pos.y = m(a.h, b.h); f.q.copy(A.fromArray(a.q)).slerp(B.fromArray(b.q), k); f.vel.set(m(a.v[0], b.v[0]), m(a.v[1], b.v[1]), m(a.v[2], b.v[2]));
    f.eng.forEach((e, i) => { e.n = m(a.n[i], b.n[i]); e.on = a.on[i]; }); ['pitch', 'roll', 'yaw', 'thr', 'brake'].forEach((n, i) => f.in[n] = m(a.i[i], b.i[i])); ['e', 'a', 'r'].forEach((n, i) => f.sf[n] = m(a.sf[i], b.sf[i])); d.cas = m(a.cas, b.cas); d.tas = m(a.tas, b.tas); d.mach = m(a.mach, b.mach); d.alpha = m(a.al, b.al); d.beta = m(a.be, b.be); this.app.thr = m(a.thr, b.thr); this.app.hour = m(a.hour, b.hour);
    for (const n of KEEP) f[n] = m(a[n], b[n]); for (const n of HOLD) f[n] = a[n];
  }
  open(back) { // back : ce qu'il faut rouvrir en sortant
    if (this.L.length < 20) return false; this.end = this.snap(); this.om = this.app.f.om.clone(); this.back = back; this.view = this.app.view; this.on = this.go = true; this.t = Math.max(0, this.length - 45); if (this.app.view === 'cockpit') this.app.cams.set('cine'); return true;
  }
  close() { this.show(this.end, this.end, 0); this.app.f.om.copy(this.om); this.app.f.derive(); this.on = false; this.app.cams.set(this.view); const b = this.back; this.back = null; b && b(); }
  seek(t) { this.t = clamp(t, 0, this.length); this.app.cams.tower = null; }
  play(dt) {
    if (this.go) this.t += dt * this.speed; if (this.t >= this.length) { this.t = this.length; this.go = false; }
    const L = this.L, T = L[0].t + this.t; let lo = 0, hi = L.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; L[m].t <= T ? lo = m : hi = m; } this.show(L[lo], L[hi], clamp((T - L[lo].t) / Math.max(1e-3, L[hi].t - L[lo].t), 0, 1));
  }
}
