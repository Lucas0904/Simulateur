// Circulation routière : voitures, utilitaires et camions sur les routes réelles (BD TOPO), phares la nuit.
// Aucune mémoire par véhicule : sa place découle de l'heure, de la route et de son rang.
import * as THREE from '../vendor/three.module.min.js';
import { WORLD, clamp, lerp, smooth, scaleAt } from './geo.js';
import { brumer } from './brume.js';
import { dedans } from './champ.js';
import { LV, LF } from './airports.js';
import { Forme } from './escale.js';
import { tablier } from './monuments.js';

const VERRE = '#0f151b', PNEU = '#0d0e10', PEINT = ['#e9ebec', '#e9ebec', '#c3c7ca', '#8d9297', '#4b5055', '#23262a', '#23262a', '#1f3a63', '#8e1d1f', '#2d4a3a', '#b9ad98'].map(c => new THREE.Color(c));
// Volume tendu entre des coupes en travers : S = [z, [x, y], [x, y]…] (demi-coupe, du bas de caisse à l'axe), col(bande, tronçon) = couleur.
const tendu = (f, S, col) => {
  const tri = (a, b, c, k) => { const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); if (l < 1e-6) return; const q = new THREE.Color(k); for (const p of [a, b, c]) { f.P.push(...p); f.N.push(n[0] / l, n[1] / l, n[2] / l); f.C.push(q.r, q.g, q.b); } };
  for (const m of [1, -1]) {
    const pt = (i, j) => [S[i][j + 1][0] * m, S[i][j + 1][1], S[i][0]], quad = (a, b, c, d, k) => { if (m > 0) { tri(a, b, c, k); tri(a, c, d, k); } else { tri(a, c, b, k); tri(a, d, c, k); } }, n = S[0].length - 1;
    for (let i = 0; i + 1 < S.length; i++) for (let j = 0; j + 1 < n; j++) quad(pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j), col(j, i));
    for (const [i, e] of [[0, 1], [S.length - 1, 0]]) for (let j = 0; j + 1 < n; j++) { const a = pt(i, j), b = pt(i, j + 1), o = [0, S[i][1][1], S[i][0]]; (m > 0) === !!e ? tri(o, b, a, col(j, e ? -1 : 99)) : tri(o, a, b, col(j, e ? -1 : 99)); }
  }
  return f;
};
const roue = (f, w, r, ...Z) => { for (const z of Z) for (const s of [-1, 1]) f.c(r, .22, PNEU, s * (w / 2 - .1), r, z, 'x', 10).c(r * .62, .235, '#8b9096', s * (w / 2 - .1), r, z, 'x', 8); return f; };
const feux = (f, w, y, a, b) => { for (const s of [-1, 1]) f.b(.36, .13, .1, '#fffdf0', s * w, y, a).b(.3, .15, .1, '#8c0f10', s * w, y + .08, b); return f.b(.5, .11, .05, '#e8e8e0', 0, y - .22, a - .03).b(.5, .11, .05, '#e8e8e0', 0, y - .12, b + .03); };
const co = (z, l, b, c, h) => [z, [l * .9, b], [l, b + .16], [l, c], [l * .84, h], [0, h + .03]], ca = (z, l0, y0, l1, y1) => [z, [l0, y0], [l1, y1], [0, y1 + .035]];
const caisse = (j, i) => j === 0 ? '#1b1d20' : '#fff', vitre = (av, ar) => (j, i) => j === 0 || i <= av || i >= ar ? VERRE : '#fff';
const CARS = [ // la carrosserie est blanche : chaque véhicule y applique sa peinture ; avant vers -z
  () => { const f = new Forme(); tendu(f, [co(-2.12, .7, .32, .55, .66), co(-1.95, .84, .22, .62, .78), co(-1.0, .88, .2, .72, .93), co(.3, .89, .2, .76, .95), co(1.5, .88, .22, .78, .98), co(1.98, .82, .28, .76, .98), co(2.1, .74, .36, .7, .9)], caisse);
    tendu(f, [ca(-1.05, .74, .92, .7, .93), ca(-.28, .76, .94, .59, 1.41), ca(.35, .76, .95, .6, 1.46), ca(1.1, .75, .96, .58, 1.41), ca(1.86, .72, .97, .62, .98)], vitre(0, 3)); return feux(roue(f, 1.78, .31, -1.32, 1.28), .6, .62, -2.08, 2.07).fin(); },
  () => { const f = new Forme(); tendu(f, [co(-2.5, .8, .34, .7, .86), co(-2.35, .93, .26, .8, 1.02), co(-1.75, .97, .24, .95, 1.2), co(2.4, .97, .26, 1.0, 1.22), co(2.5, .94, .34, 1.0, 1.2)], caisse);
    tendu(f, [ca(-1.95, .84, 1.14, .8, 1.15), ca(-1.3, .92, 1.2, .8, 2.0), ca(-.45, .93, 1.2, .82, 2.1), ca(2.35, .93, 1.2, .83, 2.1), ca(2.47, .9, 1.2, .8, 2.0)], (j, i) => i === 0 || j === 0 && i === 1 ? VERRE : '#fff'); f.b(1.3, .5, .04, VERRE, 0, 1.65, 2.5); return feux(roue(f, 1.92, .34, -1.6, 1.55), .72, .76, -2.46, 2.5).fin(); },
  () => { const f = new Forme(); tendu(f, [[-7.75, [1.12, .5], [1.2, .9], [1.2, 1.9], [1.14, 3.2], [0, 3.25]], [-7.6, [1.2, .45], [1.25, .9], [1.25, 1.95], [1.18, 3.45], [0, 3.5]], [-5.6, [1.2, .45], [1.25, .9], [1.25, 1.95], [1.2, 3.75], [0, 3.8]]], (j, i) => j === 0 ? '#1b1d20' : j === 2 && i === 0 ? VERRE : '#fff'); f.b(2.2, .85, .1, VERRE, 0, 2.5, -7.74).b(2.2, .34, .08, '#1b1d20', 0, 1.35, -7.76);
    for (const s of [-1, 1]) f.b(.05, .8, .9, VERRE, s * 1.235, 2.45, -6.9).b(.18, .55, .1, '#1b1d20', s * 1.42, 2.6, -7.45).b(.05, .5, 5.4, '#2b2e32', s * 1.18, .85, -.4); f.b(2.5, 2.75, 12.4, '#e4e6e7', 0, 2.6, 1.55).b(2.52, .12, 12.42, '#a9adb1', 0, 1.24, 1.55).b(1.1, .3, 13.4, PNEU, 0, .95, .4); f.b(.03, 2.5, .05, '#b9bdc0', 0, 2.6, 7.77); return feux(roue(roue(f, 2.45, .5, -6.55, -3.1), 2.5, .5, 4, 5.3, 6.6), .95, .8, -7.76, 7.76).fin(); },
];
const LOIN = [ // les mêmes, simplifiés, au-delà de 200 m
  () => new Forme().b(1.78, .62, 4.3, '#fff', 0, .62, 0).b(1.5, .5, 2.2, VERRE, 0, 1.17, .15).b(1.42, .06, 1.7, '#fff', 0, 1.44, .2).b(1.5, .1, .06, '#fff8dd', 0, .72, -2.16).b(1.5, .1, .06, '#7c0d0d', 0, .78, 2.16).b(1.86, .56, .6, PNEU, 0, .3, -1.35).b(1.86, .56, .6, PNEU, 0, .3, 1.3).fin(),
  () => new Forme().b(1.95, 1.35, 5, '#fff', 0, 1.15, 0).b(1.9, .45, 4, '#fff', 0, 2.05, .4).b(1.97, .5, 1.1, VERRE, 0, 1.75, -1.35).b(1.7, .5, .08, VERRE, 0, 1.75, -1.98).b(1.6, .1, .06, '#fff8dd', 0, .8, -2.52).b(2, .62, .66, PNEU, 0, .33, -1.6).b(2, .62, .66, PNEU, 0, .33, 1.6).fin(),
  () => new Forme().b(2.45, 2.5, 2.2, '#fff', 0, 1.95, -6.6).b(2.3, .8, .08, VERRE, 0, 2.4, -7.72).b(2.5, 2.75, 11.6, '#e4e6e7', 0, 2.55, 1.2).b(2.3, .4, 13.6, PNEU, 0, .95, .2).b(2.5, .9, .95, PNEU, 0, .48, -6.4).b(2.5, .9, 2, PNEU, 0, .48, -3.6).b(2.5, .9, 3, PNEU, 0, .48, 4.6).fin(),
];
const VIT = { 1: 32, 2: 24, 3: 19, 4: 14, 5: 9, 6: 6 }, ESP = { 1: 75, 2: 95, 3: 130, 4: 200, 5: 520, 6: 1500 };
const hz = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

export const FORMES = CARS;
export class Voitures {
  constructor(app) {
    this.a = app; this.t = 0; app.bld.cars = this; const q = app.set.quality; this.max = [0, 220, 380][q] ?? 220; this.g = new THREE.Group(); app.world.add(this.g); const ma = new THREE.MeshLambertMaterial({ vertexColors: true }); ma.onBeforeCompile = q => { q.vertexShader = q.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n if (min(color.r, min(color.g, color.b)) < .97) vColor.xyz = color.xyz;'); }; /* vitres, jantes, phares et remorques gardent leur couleur */ const mat = brumer(ma, app.terrain.uni), sm = app.trafic.shade.clone(); sm.uniforms = app.terrain.uni; sm.defines = { BAS: '0.000' };
    const mk = (g, m) => { const o = new THREE.InstancedMesh(g, m, 380); o.count = 0; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.g.add(o); return o; }; this.L = [...CARS, ...LOIN].map(f => { const g = f(), m = mk(g, mat), o = mk(g, sm); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(380 * 3), 3).setUsage(THREE.DynamicDrawUsage); o.renderOrder = 3; return { m, o, n: 0 }; });
    const N = this.nf = 3000, g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['col', 4], ['dir', 3], ['size', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(N * n), n).setUsage(THREE.DynamicDrawUsage)); this.f = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: LV, fragmentShader: LF, uniforms: app.apv.uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.f.frustumCulled = false; this.f.renderOrder = 6; app.world.add(this.f); this.M = new THREE.Matrix4();
  }
  // Tronçons bout à bout : les véhicules traversent les carrefours au lieu d'y disparaître.
  build(t, F) {
    const S = WORLD / 2 ** t.z, L = S * scaleAt(WORLD / 2 - (t.y + .5) * S), R = []; for (const f of F) { if (f.L !== 'troncon_de_route' || +f.P.position_par_rapport_au_sol < 0) continue; const im = Math.min(6, +f.P.importance || 5), na = f.P.nature || ''; if (im > 5 || /Sentier|Chemin|Escalier|empierr|Piste|Bac/.test(na)) continue; const se = f.P.sens_de_circulation || '', w = +f.P.largeur_de_chaussee || 5, n = +f.P.nombre_de_voies || 2;
      for (const r of f.G) { if (r.length < 4) continue; const p = []; const pt = +f.P.position_par_rapport_au_sol > 0; for (let i = 0; i < r.length; i += 2) p.push([r[i] * L, r[i + 1] * L, pt]); if (/inverse/i.test(se)) p.reverse(); R.push({ p, im, w, n, un: /Sens (direct|inverse)/i.test(se) }); } }
    const K = p => Math.round(p[0] / 1.5) + ',' + Math.round(p[1] / 1.5), E = new Map(); R.forEach((r, i) => { for (const k of r.un ? [0] : [0, 1]) { const c = K(k ? r.p[r.p.length - 1] : r.p[0]); if (!E.has(c)) E.set(c, []); E.get(c).push([i, k]); } }); const vu = new Set(), H = []; R.map((r, i) => [r.im, i]).sort((a, b) => a[0] - b[0]).forEach(([, i]) => {
      if (vu.has(i)) return; vu.add(i); const r0 = R[i], P = [...r0.p]; for (let k = 0; k < 40; k++) { const a = P[P.length - 2], b = P[P.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let best = null, bc = .55; for (const [j, e] of E.get(K(b)) || []) { if (vu.has(j) || R[j].un !== r0.un || Math.abs(R[j].im - r0.im) > 1) continue; const q = e ? [...R[j].p].reverse() : R[j].p, d = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) || 1, c = ((q[1][0] - q[0][0]) * (b[0] - a[0]) + (q[1][1] - q[0][1]) * (b[1] - a[1])) / d / l; if (c > bc) { bc = c; best = [j, q]; } } if (!best) break; vu.add(best[0]); P.push(...best[1].slice(1)); }
      const Q = [P[0]]; for (const p of P) if (Math.hypot(p[0] - Q[Q.length - 1][0], p[1] - Q[Q.length - 1][1]) > .5) Q.push(p); const D = []; for (let k = 0; k + 1 < Q.length; k++) { const [a, b] = [Q[k], Q[k + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40); for (let u = 0; u < n; u++) D.push([lerp(a[0], b[0], u / n), lerp(a[1], b[1], u / n), a[2] || b[2]]); } D.push(Q[Q.length - 1]); const s = [0]; for (let k = 1; k < D.length; k++) s.push(s[k - 1] + Math.hypot(D[k][0] - D[k - 1][0], D[k][1] - D[k - 1][1])); if (s[s.length - 1] < 40) return;
      H.push({ P: D, s, l: s[s.length - 1], im: r0.im, w: r0.w, n: r0.n, un: r0.un, h: null, id: (t.x * 7 + t.y * 13 + i) % 9973 }); });
    t.ch = H; t.Lm = L;
  }
  hauteurs(t) { const T = this.a.terrain, S = WORLD / 2 ** t.z, x0 = t.x * S - WORLD / 2, y0 = WORLD / 2 - t.y * S; for (const c of t.ch) { c.h = c.h || new Float32Array(c.P.length); c.o = c.o || new Uint8Array(c.P.length); c.P.forEach((p, i) => { const X = x0 + p[0] / t.Lm * S, Y = y0 - p[1] / t.Lm * S, h = T.height(X, Y), d = p[2] ? tablier(X, Y) : null; c.h[i] = d === null ? h : Math.max(h, d); c.o[i] = T.flat && T.flat.onRunway(X, Y) ? 1 : 0; }); } }
  update(dt) {
    const a = this.a, f = a.f, c = a.cam.position; this.t += dt; const on = a.set.trafic !== false && this.max > 0 && a.set.buildings !== false, agl = c.y - (f ? f.d.gnd : 0), nuit = a.apv.uni.uLight.value; for (const o of this.L) o.n = 0; let nl = 0; const A = this.f.geometry.attributes;
    if (on && f && agl < 3500) {
      const sc = scaleAt(f.y), hh = (a.hour % 24 + 24) % 24 + 1.5, dens = lerp(.18, 1, smooth(5, 7.5, hh) * (1 - .6 * smooth(20, 23.5, hh))), R1 = Math.max(700, 1900 - agl * .4), R2 = nuit > .1 ? 4200 : R1, C = []; let tot = 0;
      for (const t of a.bld.tiles.values()) { if (!t.ch || !t.ch.length) continue; const S = WORLD / 2 ** t.z, ox = (t.x * S - WORLD / 2 - f.x) * sc, oz = -(WORLD / 2 - t.y * S - f.y) * sc, d = Math.hypot(Math.max(0, Math.abs(ox + t.Lm / 2 - c.x) - t.Lm / 2), Math.max(0, Math.abs(oz + t.Lm / 2 - c.z) - t.Lm / 2)); if (d < R2) C.push([d, t, ox, oz]); }
      C.sort((p, q) => p[0] - q[0]); let maj = 0; for (const [, t, ox, oz] of C) { if (!t.th || this.t > t.th) if (!maj++) { this.hauteurs(t); t.th = this.t + 5 + hz(t.x, t.y) * 6; } if (!t.ch[0].h) continue;
        for (const q of t.ch) { const v = VIT[q.im], esp = ESP[q.im] / Math.max(1, q.un ? q.n : q.n / 2), n = Math.floor(q.l / esp + hz(q.id, 3)); for (const sens of q.un ? [1] : [1, -1]) for (let i = 0; i < n; i++) {
          const r = hz(q.id + i * 3.7, sens + 5); if (hz(q.id + i, sens * 2 + 9) > dens) continue; const s = ((i + r * .6) * q.l / n + v * this.t) % q.l, u = sens > 0 ? s : q.l - s; let lo = 0, hi = q.s.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; q.s[m] <= u ? lo = m : hi = m; }
          const k = (u - q.s[lo]) / (q.s[hi] - q.s[lo] || 1), p = q.P[lo], e = q.P[hi]; let dx = (e[0] - p[0]) * sens, dz = (e[1] - p[1]) * sens; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const vo = q.un ? (Math.floor(r * 97) % Math.max(1, q.n) + .5) * q.w / Math.max(1, q.n) - q.w / 2 : q.w / 4, x = ox + lerp(p[0], e[0], k) - dz * vo, z = oz + lerp(p[1], e[1], k) + dx * vo, dc = Math.hypot(x - c.x, z - c.z); if (dc > R2 || q.o[lo] || q.o[hi]) continue; /* route en tranchée couverte sous une piste */ const y = lerp(q.h[lo], q.h[hi], k) + .05, gt = q.im < 4 && r > .86 ? 2 : r > .7 ? 1 : 0;
          if (dc < R1 && tot < this.max && ++tot && dedans(a, x, y, z, 14)) { const o = this.L[gt + (Math.hypot(dc, c.y - y) > 200 ? 3 : 0)], bout = Math.min(1, Math.min(s, q.l - s) / 5 + .02), me = this.M.elements, pe = (q.h[hi] - q.h[lo]) / (q.s[hi] - q.s[lo] || 1) * sens; me[0] = -dz * bout; me[1] = 0; me[2] = dx * bout; me[3] = 0; me[4] = 0; me[5] = bout; me[6] = 0; me[7] = 0; me[8] = -dx * bout; me[9] = -pe * bout; me[10] = -dz * bout; me[11] = 0; me[12] = x; me[13] = y; me[14] = z; me[15] = 1; o.m.setMatrixAt(o.n, this.M); o.o.setMatrixAt(o.n, this.M); const co = gt === 2 ? PEINT[Math.floor(r * 991) % 8] : gt ? PEINT[Math.floor(r * 991) % 3] : PEINT[Math.floor(r * 991) % PEINT.length]; o.m.instanceColor.setXYZ(o.n, co.r, co.g, co.b); o.n++; }
          const bleu = r > .485 && r < .493 && q.im < 5; if ((nuit > .1 || bleu) && nl + 4 < this.nf) { const L = [2.2, 2.6, 7.8][gt]; if (nuit > .1) { A.position.setXYZ(nl, x + dx * L, y + .75, z + dz * L); A.col.setXYZW(nl, 1, .95, .82, .9); A.dir.setXYZ(nl, dx, dz, 1); A.size.setX(nl++, 2.4); A.position.setXYZ(nl, x - dx * L, y + .8, z - dz * L); A.col.setXYZW(nl, 1, .07, .03, .7); A.dir.setXYZ(nl, -dx, -dz, 1); A.size.setX(nl++, 1.4); } if (bleu && (this.t * 2.2 + r * 50) % 1 < .35) { A.position.setXYZ(nl, x, y + 1.7, z); A.col.setXYZW(nl, .12, .3, 1, 1); A.dir.setXYZ(nl, 0, 0, 3); A.size.setX(nl++, 3); } } } } }
    }
    for (const o of this.L) for (const m of [o.m, o.o]) { m.count = o.n; m.visible = o.n > 0 && (m === o.m || agl < 900); if (o.n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } } this.f.geometry.setDrawRange(0, nl); this.f.visible = nl > 0; if (nl) for (const k in A) A[k].needsUpdate = true;
  }
}
