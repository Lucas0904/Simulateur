// Revoir le vol : les cinq dernières minutes, enregistrées dix fois par seconde.
import * as THREE from 'three';
import { clamp, lerp } from './geo.js';
const N = 3000, STEP = .1, A = new THREE.Quaternion(), B = new THREE.Quaternion();
const KEEP = ['flapPos', 'flapF', 'gearPos', 'spoilPos', 'stall', 'fuel', 'ab', 'time', 'g'], HOLD = ['flap', 'lastFlap', 'slats', 'gear', 'spoil', 'park', 'reverse', 'armed', 'onGround', 'stalled', 'overspeed', 'crashed'];

const AP = ['athr', 'latOn', 'altOn', 'vsOn', 'hdg', 'alt', 'vs', 'spd', 'lat', 'ver', 'app', 'gsCap', 'land', 'wp', 'pal', 'tot', 'gere']; // état du pilote automatique

export class Replay {
  constructor(app) { this.app = app; this.on = false; this.clear(); }
  clear() { this.L = []; this.on = this.rew = false; this.cut = null; this.go = false; this.t = 0; this.speed = 1; }
  get length() { return this.L.length > 1 ? this.L[this.L.length - 1].t - this.L[0].t : 0; }

  snap() {
    const f = this.app.f, d = f.d, s = { t: f.time, x: f.x, y: f.y, h: f.pos.y, q: f.q.toArray(), v: f.vel.toArray(), n: f.eng.map(e => e.n), on: f.eng.map(e => e.on), rr: f.eng.map(e => e.r), de: f.eng.map(e => e.dem), i: [f.in.pitch, f.in.roll, f.in.yaw, f.in.thr, f.in.brake], sf: [f.sf.e, f.sf.a, f.sf.r], cas: d.cas, tas: d.tas, mach: d.mach, al: d.alpha, be: d.beta, thr: this.app.thr, hour: this.app.hour, X: [f.om.toArray(), f.iq, f.ip, f.ipM || 0, f.trim, f.ice || 0, f.wheels, [...f.comp], f.gust.toArray(), f.trimFrom, f.touch, d.dV, f.eng.map(e => e.fail), JSON.stringify([f.pn || [], f.bloc || {}, f.carb || 0, f.cab ?? null, f.sys || null, f.reg ?? 1, f.riche || 1, f.deseq || 0])], A: AP.map(k => this.app.ap[k]), lg: this.app.ligne.etat(), j: this.app.jeu.etat(), B: [this.app.ab, this.app.firstTouch || null, this.app.bounces || 0] };
    for (const k of KEEP) s[k] = f[k]; for (const k of HOLD) s[k] = f[k]; return s;
  }
  rec() { const f = this.app.f, l = this.L[this.L.length - 1]; if (l && f.time - l.t < STEP) return; this.L.push(this.snap()); if (this.L.length > N) this.L.splice(0, 200); }

  show(a, b, k) {
    const f = this.app.f, d = f.d, m = (p, q) => lerp(p, q, k); f.x = m(a.x, b.x); f.y = m(a.y, b.y); f.pos.y = m(a.h, b.h); f.q.copy(A.fromArray(a.q)).slerp(B.fromArray(b.q), k); f.vel.set(m(a.v[0], b.v[0]), m(a.v[1], b.v[1]), m(a.v[2], b.v[2]));
    f.eng.forEach((e, i) => { e.n = m(a.n[i], b.n[i]); e.on = a.on[i]; e.r = m(a.rr[i], b.rr[i]); e.dem = a.de[i]; }); ['pitch', 'roll', 'yaw', 'thr', 'brake'].forEach((n, i) => f.in[n] = m(a.i[i], b.i[i])); ['e', 'a', 'r'].forEach((n, i) => f.sf[n] = m(a.sf[i], b.sf[i])); d.cas = m(a.cas, b.cas); d.tas = m(a.tas, b.tas); d.mach = m(a.mach, b.mach); d.alpha = m(a.al, b.al); d.beta = m(a.be, b.be); this.app.thr = m(a.thr, b.thr); this.app.hour = m(a.hour, b.hour);
    for (const n of KEEP) f[n] = m(a[n], b[n]); for (const n of HOLD) f[n] = a[n];
  }
  open(back) { // back : ce qu'il faut rouvrir en sortant
    if (this.L.length < 20) return false; this.end = this.snap(); this.om = this.app.f.om.clone(); this.back = back; this.view = this.app.view; this.on = this.go = true; this.t = Math.max(0, this.length - 45); if (this.app.view === 'cockpit') this.app.cams.set('cine'); return true;
  }
  // rembobiner : l'avion reprend son état complet à l'instant choisi, la suite est oubliée
  rewind(back) {
    let n = this.L.length; while (n && this.L[n - 1].crashed) n--; if (n < 5) return false; this.cut = this.L.splice(n); this.end = this.snap(); this.om = this.app.f.om.clone(); this.back = back; this.view = this.app.view; this.on = true; this.go = false; this.rew = true; this.t = Math.max(0, this.length - (this.app.f.crashed ? 10 : 20)); return true;
  }
  resume() { this.app.hub.push = null; this.app.hub.r = null;
    const L = this.L, T = L[0].t + this.t; let i = L.findIndex(s => s.t >= T - .001); if (i < 0) i = L.length - 1; const s = L[i], a = this.app, f = a.f, X = s.X; this.show(s, s, 0); f.om.fromArray(X[0]); f.iq = X[1]; f.ip = X[2]; f.ipM = X[3]; f.trim = X[4]; f.ice = X[5]; f.wheels = X[6]; f.comp = [...X[7]]; f.gust.fromArray(X[8]); f.trimFrom = X[9]; f.touch = X[10]; f.eng.forEach((e, k) => e.fail = X[12][k]); if (X[13]) [f.pn, f.bloc, f.carb, f.cab, f.sys, f.reg, f.riche, f.deseq] = JSON.parse(X[13]); f.crashed = null; f.acc = 0; f.settle = 0; f.hold = f.gamHold = f.bankHold = f.law = null; f.derive(); f.d.dV = X[11];
    AP.forEach((k, j) => a.ap[k] = s.A[j]); a.ap.set = {}; a.ap.tr.raz(); a.ab = s.B[0]; a.firstTouch = s.B[1]; a.bounces = s.B[2]; a.over = false; a.ligne.remet(s.lg); a.jeu.remet(s.j); a.result = null; a.ts = 1; a.ctl.yaw = 0; a.trace.cut(s.t); L.length = i + 1; this.cut = null; this.on = this.rew = false; a.rewound = (a.rewound || 0) + 1; a.cams.set(this.view);
  }
  close() { this.show(this.end, this.end, 0); this.app.f.om.copy(this.om); this.app.f.derive(); this.on = this.rew = false; if (this.cut) { this.L.push(...this.cut); this.cut = null; } this.app.cams.set(this.view); const b = this.back; this.back = null; b && b(); }
  seek(t) { this.t = clamp(t, 0, this.length); this.app.cams.tower = null; }
  play(dt) {
    if (this.go) this.t += dt * this.speed; if (this.t >= this.length) { this.t = this.length; this.go = false; }
    const L = this.L, T = L[0].t + this.t; let lo = 0, hi = L.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; L[m].t <= T ? lo = m : hi = m; } this.show(L[lo], L[hi], clamp((T - L[lo].t) / Math.max(1e-3, L[hi].t - L[lo].t), 0, 1));
  }
}
