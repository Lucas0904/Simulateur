// Ce qu'entend la caméra : le son met du temps à arriver, change de hauteur au passage, rebondit sur le sol.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, scaleAt } from './geo.js';

export const SON = 343, SOL = { tour: 1, passage: 1 }; // m/s ; vues où l'oreille reste au sol
const PAS = 1 / 25, LONG = 24; // un point tous les 40 ms, 24 s gardées : 8 km

export class Ecoute {
  constructor() { this.H = []; this.v = new THREE.Vector3(); this.q = new THREE.Quaternion(); }
  note(f, t) { // trace de l'avion, avec le régime des moteurs à cet instant
    const H = this.H, d = H[H.length - 1]; if (d && (t < d.t || t - d.t > 1.5 || Math.hypot(f.x - d.x, f.y - d.y) > 900 * (t - d.t) + 60)) H.length = 0; else if (d && t - d.t < PAS) return;
    H.push({ t, x: f.x, y: f.y, h: f.pos.y, vx: f.vel.x, vy: f.vel.y, vz: f.vel.z, eng: f.eng.map(e => ({ on: e.on, n: e.n, r: e.r, dem: e.dem })), ab: f.ab, reverse: f.reverse, onGround: f.onGround, fuel: f.fuel, gs: f.d.gs, mach: f.d.mach || 0 }); while (H.length && t - H[0].t > LONG) H.shift();
  }
  // Instant où est parti le son qui arrive maintenant en c (caméra, repère de l'avion actuel) ; null si l'avion va plus vite que son bruit
  retard(f, c, t) {
    const H = this.H, s = scaleAt(f.y), D = p => Math.hypot((p.x - f.x) * s - c.x, p.h - c.y, -(p.y - f.y) * s - c.z); let a = null, ga = 0;
    for (let i = H.length - 1; i >= 0; i--) { const p = H[i], g = p.t + D(p) / SON - t; if (g <= 0) { const k = a && ga > g ? -g / (ga - g) : 0; return this.point(f, c, s, p, a || p, k); } a = p; ga = g; }
    if (!H.length) return this.point(f, c, s, { ...this.direct(f, t) }, null, 0); return H[H.length - 1].mach > 1 && t - H[0].t > 1 ? null : this.point(f, c, s, H[0], null, 0);
  }
  direct(f, t) { return { t, x: f.x, y: f.y, h: f.pos.y, vx: f.vel.x, vy: f.vel.y, vz: f.vel.z, eng: f.eng, ab: f.ab, reverse: f.reverse, onGround: f.onGround, fuel: f.fuel, gs: f.d.gs, mach: f.d.mach || 0 }; }
  point(f, c, s, p, o, k) {
    const m = u => o && k ? p[u] + (o[u] - p[u]) * k : p[u], X = (m('x') - f.x) * s, Y = m('h'), Z = -(m('y') - f.y) * s, dx = c.x - X, dy = c.y - Y, dz = c.z - Z, D = Math.max(1, Math.hypot(dx, dy, dz)); this.v.set(dx, dy, dz);
    return { ...p, D, X, Y, Z, dop: clamp(SON / Math.max(60, SON - (m('vx') * dx + m('vy') * dy + m('vz') * dz) / D), .4, 3), back: this.arriere(f, D) };
  }
  arriere(f, D) { return clamp(.5 + this.v.applyQuaternion(this.q.copy(f.q).invert()).z / D * .5, 0, 1); } // 0 devant l'avion, 1 derrière
  cote(cam, X, Y, Z) { const v = this.v.set(X - cam.position.x, Y - cam.position.y, Z - cam.position.z), D = v.length() || 1; return clamp(v.applyQuaternion(this.q.copy(cam.quaternion).invert()).x / D, -1, 1); } // -1 à gauche de l'image, 1 à droite
}
