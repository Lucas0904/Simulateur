// Bateaux en mer : voiliers et pêcheurs près des côtes, ferries et cargos au large, avec sillage et feux de nuit.
// Aucune mémoire : la mer est découpée en cases, et la place d'un bateau découle de sa case et de l'heure.
// La sonde (relief négatif) dit où l'eau est assez profonde sur toute la route du bateau.
import * as THREE from '../vendor/three.module.min.js';
import { WORLD, clamp, lerp, smooth, scaleAt } from './geo.js';
import { brumer } from './brume.js';
import { LV, LF } from './airports.js';

const hz = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
class Coque { // la proue est vers -z, la flottaison à y = 0
  constructor() { this.P = []; this.N = []; this.C = []; }
  tri(a, b, c, col) { const u = new THREE.Vector3().subVectors(b, a), v = new THREE.Vector3().subVectors(c, a), n = u.cross(v).normalize(); for (const p of [a, b, c]) { this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.C.push(col.r, col.g, col.b); } }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  coque(L, B, y0, y1, col, pont, k = .86) { // étrave fine, arrière carré, flancs évasés
    const c1 = new THREE.Color(col), c2 = new THREE.Color(pont), S = [[0, -.5], [.55, -.40], [.88, -.28], [1, -.12], [1, .30], [.92, .5]], R = (q, y, e) => S.map(([w, z]) => new THREE.Vector3(q * w * B / 2 * e, y, z * L * (z < -.3 ? 1 : e > .99 ? 1 : .98)));
    const bd = R(1, y0, k), hd = R(1, y1, 1), bg = R(-1, y0, k), hg = R(-1, y1, 1), n = S.length; for (let i = 0; i + 1 < n; i++) { this.quad(bd[i], hd[i], hd[i + 1], bd[i + 1], c1); this.quad(bg[i], bg[i + 1], hg[i + 1], hg[i], c1); this.quad(hd[i], hg[i], hg[i + 1], hd[i + 1], c2); } this.quad(bd[n - 1], hd[n - 1], hg[n - 1], bg[n - 1], c1); return this;
  }
  b(w, h, l, col, x, y, z) { const c = new THREE.Color(col), g = new THREE.BoxGeometry(w, h, l).toNonIndexed().translate(x, y, z), p = g.attributes.position.array, n = g.attributes.normal.array; for (let i = 0; i < p.length; i++) { this.P.push(p[i]); this.N.push(n[i]); } for (let i = 0; i < p.length / 3; i++) this.C.push(c.r, c.g, c.b); return this; }
  voile(z0, z1, zh, y0, y1, x, col) { const c = new THREE.Color(col), a = new THREE.Vector3(0, y0, z0), b = new THREE.Vector3(x, y0, z1), h = new THREE.Vector3(x * .3, y1, zh), m = new THREE.Vector3(x * .9, lerp(y0, y1, .35), (z0 + z1) / 2); this.tri(a, m, h, c); this.tri(m, b, h, c); this.tri(a, b, m, c); return this; } // creusée par le vent
  fin() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); return g; }
}
const boites = (c, L, B, n, z0) => { const T = ['#8c3b2e', '#2f5377', '#7d8387', '#a9772f', '#3f6b4e', '#b9bcbd', '#6d2430']; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const h = 5.2 + Math.floor(hz(i, j) * 3.2) * 2.6; for (let k = 0; k * 2.6 < h; k++) c.b(B * .29, 2.5, 12, T[Math.floor(hz(i * 7 + j, k) * 7)], (j - 1) * B * .31, 11.4 + k * 2.6, z0 + i * 13); } return c; };
// longueur, vitesse (m/s), profondeur voulue, largeur du sillage, hauteur du feu de mât
const TYPES = [
  { l: 11, v: 3, p: 4, w: .8, m: 15, g: () => new Coque().coque(11, 3.5, -.2, 1.1, '#f0f1f0', '#cbb58d').b(1.9, .5, 3.6, '#eceeee', 0, 1.3, -.4).b(.14, 14, .14, '#c9cdd0', 0, 8, -1.2).b(.1, .1, 4.4, '#c9cdd0', .3, 2.1, 1).voile(-1.1, 3.3, -1, 2.3, 14.6, .9, '#f4f3ee').voile(-5, -1, -1.4, 1.5, 13.2, .8, '#eeeeea').fin() },
  { l: 17, v: 5, p: 8, w: 1.2, m: 8, g: () => new Coque().coque(17, 5.6, -.3, 2.2, '#24507c', '#8d6f52').b(3.6, 2.6, 4, '#eef0ef', 0, 3.4, -3).b(3.65, .8, 4.05, '#1a2229', 0, 3.9, -3).b(.25, 5, .25, '#d9a441', 0, 6, -1.6).b(4.2, 3.2, .3, '#d9a441', 0, 3.6, 7).fin() },
  { l: 176, v: 10.5, p: 14, w: 1.7, m: 42, g: () => new Coque().coque(176, 27, -1, 11, '#f1f2f2', '#9aa3a6', .93).b(25.5, 12, 142, '#f1f2f2', 0, 17, 5).b(25.6, 1.1, 136, '#1c2730', 0, 15, 5).b(25.6, 1.1, 128, '#1c2730', 0, 18.2, 5).b(25.6, 1.1, 120, '#1c2730', 0, 21.2, 5).b(27, 1.5, 172, '#1f4f8a', 0, 9, 2).b(22, 3.4, 96, '#e6e9ea', 0, 24.6, 8).b(26, 2.6, 9, '#1c2730', 0, 25, -58).b(8, 9, 12, '#1f4f8a', 0, 30.5, 44).b(.6, 13, .6, '#dfe3e4', 0, 33, -50).fin() },
  { l: 228, v: 8, p: 24, w: 1.5, m: 48, g: () => boites(new Coque().coque(228, 32, -1.5, 10, '#23303d', '#6c3f35', .95), 228, 32, 12, -84).b(28, 24, 13, '#e8eaea', 0, 22, 84).b(32, 3, 9, '#e8eaea', 0, 33, 83).b(28.3, 1.3, 13.3, '#1b242b', 0, 32, 84).b(9, 12, 8, '#8c3b2e', 0, 30, 98).b(.8, 12, .8, '#d9dcdd', 0, 40, 82).fin() },
  { l: 183, v: 7, p: 22, w: 1.4, m: 40, g: () => new Coque().coque(183, 31, -1.5, 8.5, '#5a2320', '#7a4034', .95).b(3, 1.6, 120, '#8a8f8e', 0, 9.6, -18).b(20, 1.4, 1.4, '#9aa09f', 0, 11.5, -10).b(27, 18, 14, '#e9ebea', 0, 17.5, 66).b(27.3, 1.3, 14.3, '#1b242b', 0, 24.6, 66).b(7, 9, 7, '#2a3138', 0, 26, 80).b(.8, 10, .8, '#d9dcdd', 0, 31, 62).fin() },
];
// Grands lacs : axe du plan d'eau (lat, lon, lat, lon), demi-largeur en mètres, nombre de voiliers.
const LACS = [[46.24, 6.175, 46.32, 6.26, 800, 12], [46.345, 6.32, 46.44, 6.60, 2800, 34], [46.44, 6.60, 46.425, 6.82, 2200, 20], [45.882, 6.152, 45.856, 6.182, 550, 12], [45.828, 6.208, 45.802, 6.213, 330, 5], [45.785, 5.857, 45.690, 5.882, 750, 14], [43.785, 6.165, 43.755, 6.195, 500, 7], [44.978, -1.128, 44.955, -1.122, 450, 7], [45.185, -1.085, 45.135, -1.100, 800, 9], [44.502, -1.170, 44.475, -1.160, 1000, 9]];
// Navires à quai, posés sur ceux que la photo aérienne montre aplatis : niveau et coin de la mosaïque, puis type, étrave et poupe en pixels.
const QUAIS = [
  [15, 16868, 11996, [2, 250, 404, 326, 458], [3, 404, 280, 437, 302], [3, 458, 318, 497, 346], [2, 553, 576, 597, 578], [2, 646, 710, 688, 712], [2, 791, 735, 822, 766], [4, 702, 984, 676, 940], [2, 888, 1112, 928, 1098], [2, 892, 1157, 938, 1128], [4, 834, 1198, 858, 1236], [2, 860, 1242, 880, 1271], [2, 960, 1290, 1008, 1265], [2, 1048, 1460, 1088, 1442]], // Marseille
  [16, 34092, 23905, [2, 717, 670, 717, 718]], [16, 34486, 24152, [2, 790, 757, 820, 672], [2, 870, 880, 890, 785], [2, 850, 1017, 864, 934]], [16, 34357, 24345, [2, 652, 343, 546, 341], [2, 695, 527, 574, 526], [2, 570, 606, 753, 662]], // Nice, Bastia, Ajaccio
  [15, 16551, 10972, [2, 795, 290, 868, 308]], [15, 16235, 11161, [2, 484, 446, 491, 516], [4, 638, 422, 622, 476]], // Calais, Cherbourg
  [14, 8196, 5591, [3, 546, 884, 590, 890], [3, 955, 967, 1018, 983], [4, 1115, 560, 1133, 580], [4, 1108, 532, 1114, 512], [2, 1183, 808, 1195, 846], [2, 1395, 695, 1423, 697], [4, 735, 765, 772, 757]], // Le Havre
];
const CASE = 1900, LONG = 7000, PORTEE = 17000; // mètres

export class Bateaux {
  constructor(app) {
    this.a = app; this.t = (Date.now() / 1000) % 86400; this.g = new THREE.Group(); app.world.add(this.g); this.C = new Map(); this.k = 0; const mat = brumer(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), app.terrain.uni); this.max = 60;
    this.L = TYPES.map(T => { const m = new THREE.InstancedMesh(T.g(), mat, this.max); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.g.add(m); return m; });
    const q = new THREE.PlaneGeometry(1, 1, 1, 24).rotateX(-Math.PI / 2).translate(0, 0, .5); // sillage : de la proue vers l'arrière, légèrement ouvert
    this.s = new THREE.InstancedMesh(q, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: app.terrain.uni, vertexShader: `uniform float uCurve; varying vec2 vU; varying vec3 vW; varying float vL; void main(){ vU = vec2(uv.x - .5, 1. - uv.y); vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vL = length(instanceMatrix[2].xyz); vec2 d = w.xz - cameraPosition.xz; w.y += .25 - dot(d, d) * uCurve; vW = w.xyz; vec4 v = viewMatrix * w; v.xyz *= .996; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `precision highp float; varying vec2 vU; varying vec3 vW; varying float vL; uniform vec3 uSun, uSunC, uAmb, uFogC, uFogS; uniform float uFog, uTime;
#include <brume>
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main(){ float x = abs(vU.x) * 2., y = vU.y, n = ns(vec2(vU.x * 26., y * vL * .16)) * .6 + ns(vec2(vU.x * 60., y * vL * .5)) * .4; n = mix(n, .62, smoothstep(.25, .9, fwidth(y * vL) * .3));
  float bras = smoothstep(.10, .0, abs(x - (.14 + .8 * y))) * exp(-y * 3.2), axe = smoothstep(vL > 500. ? .15 + .12 * y : .12 + .16 * y, .02, x) * exp(-y * 2.2) * smoothstep(0., .02, y); float a = (bras * .4 + axe) * smoothstep(.15, .75, n + .25) * (1. - smoothstep(.75, 1., y)); if (a < .01) discard;
  vec3 col = vec3(.74, .80, .82) * (uAmb + uSunC * max(uSun.y, 0.) * .85); vec4 b = brume(vW); gl_FragColor = vec4(mix(col, b.rgb, b.a), a * .8);
#include <photo>
#include <colorspace_fragment>
}` }), this.max * 3); this.s.count = 0; this.s.frustumCulled = false; this.s.renderOrder = 2; this.s.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.g.add(this.s);
    const N = this.nf = 400, g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['col', 4], ['dir', 3], ['size', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(N * n), n).setUsage(THREE.DynamicDrawUsage)); this.f = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: LV, fragmentShader: LF, uniforms: app.apv.uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.f.frustumCulled = false; this.f.renderOrder = 6; app.world.add(this.f); this.M = new THREE.Matrix4();
  }
  lacs() { // voiliers des lacs, placés une fois pour toutes
    const m = (la, lo) => [lo * WORLD / 360, Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360)) * WORLD / 2 / Math.PI], B = []; LACS.forEach(([a, b, c, d, w, n], q) => { const [x0, y0] = m(a, b), [x1, y1] = m(c, d), k = scaleAt(y0), l = Math.hypot(x1 - x0, y1 - y0); for (let i = 0; i < n; i++) { const u = (i + .2 + .6 * hz(q, i)) / n, v = (hz(i, q + 3) * 2 - 1) * w / k, an = hz(i + 9, q) * 6.283; B.push({ X: lerp(x0, x1, u) - (y1 - y0) / l * v, Y: lerp(y0, y1, u) + (x1 - x0) / l * v, dx: Math.sin(an), dy: Math.cos(an), ty: 0, lg: 450, ph: hz(i, q - 9), sens: hz(q, i + 4), lac: 1 }); } }); return B;
  }
  quais() {
    const B = []; for (const [z, x0, y0, ...L] of QUAIS) { const S = WORLD / 2 ** z, m = (px, py) => [(x0 + px / 256) * S - WORLD / 2, WORLD / 2 - (y0 + py / 256) * S]; for (const [ty, a, b, c, d] of L) { const [x, y] = m(a, b), [u, v] = m(c, d), l = Math.hypot(x - u, y - v); B.push({ X: (x + u) / 2, Y: (y + v) / 2, dx: (x - u) / l, dy: (y - v) / l, ty, lg: 1, ph: hz(a, b), sens: 1, k: l * scaleAt(y) / TYPES[ty].l }); } } return B;
  }
  caseDe(i, j, S) { // null : pas de bateau ; undefined : relief pas encore connu
    const T = this.a.terrain, r = hz(i, j), X = (i + .2 + .6 * hz(i, j + 7)) * S, Y = (j + .2 + .6 * hz(i + 7, j)) * S, sc = scaleAt(Y); if (r > .62) return null; const prof = (x, y) => { const t = T.best(10, x, y, false); return t ? -T.sample(t, x, y) : NaN; }, p0 = prof(X, Y); if (p0 !== p0) return undefined; if (p0 < 4) return null;
    const c = hz(i + 3, j + 5), a0 = hz(i - 5, j + 3) * Math.PI * 2; for (const ty of p0 > 24 ? [c < .34 ? 3 : c < .58 ? 4 : c < .74 ? 2 : c < .9 ? 1 : 0, 1, 0] : p0 > 14 ? [c < .15 ? 2 : c < .5 ? 1 : 0, 0] : [c < .25 && p0 > 8 ? 1 : 0]) { if (ty === 0 && r > .62 * lerp(1, .25, smooth(40, 90, p0))) return null; if (ty > 1 && r > .20) continue; const lg = ty > 1 ? LONG : LONG * .35; for (let k = 0; k < 6; k++) { const a = a0 + k * 1.05, dx = Math.sin(a), dy = Math.cos(a); let ok = true; for (let s = -5; s <= 5 && ok; s++) { const d = prof(X + dx * lg * s / 10 / sc, Y + dy * lg * s / 10 / sc); if (d !== d) return undefined; ok = d > TYPES[ty].p; } if (ok) return { X, Y, dx, dy, ty, lg, ph: hz(i, j - 9), sens: hz(j, i) }; } }
    return null;
  }
  update(dt) {
    const a = this.a, f = a.f; this.t += dt; const alt = f ? a.cam.position.y : 0, on = !!f && a.set.trafic !== false && alt < 9000; this.g.visible = on; const nuit = a.apv.uni.uLight.value, A = this.f.geometry.attributes; let nl = 0; if (!on) { this.f.visible = false; return; }
    const sc = scaleAt(f.y), S = CASE / .69, R = Math.min(PORTEE, 7000 + alt * 6), n = Math.ceil(R / (S * sc)), ci = Math.floor(f.x / S), cj = Math.floor(f.y / S), N = TYPES.map(() => 0), me = this.M.elements, c = a.cam.position; let ns = 0, faits = 0; this.k++; const Q = this.Q = this.Q || [...this.lacs(), ...this.quais()]; this.V = Q.filter(b => Math.abs(b.X - f.x) * sc < (b.k ? R : 8000) && Math.abs(b.Y - f.y) * sc < (b.k ? R : 8000));
    for (let e = 0; e <= n; e++) for (let j = -e; j <= e; j++) for (let i = -e; i <= e; i += Math.abs(j) === e ? 1 : 2 * e || 1) {
      const I = ci + i, J = cj + j, q = I + '/' + J; let b = this.C.get(q); if (b === undefined || b && b.att) { if (faits > 5 || b && b.att > this.k) continue; faits++; b = this.caseDe(I, J, S); if (b === undefined) { this.C.set(q, { att: this.k + 120 }); continue; } this.C.set(q, b); } if (b) this.V.push(b); }
    for (const b of this.V) {
      const T = TYPES[b.ty], u = b.k ? .5 : ((this.t * T.v / b.lg + b.ph) % 1 + 1) % 1, s = (u - .5) * b.lg * (b.sens > .5 ? 1 : -1), dx = b.dx * (b.sens > .5 ? 1 : -1), dz = -b.dy * (b.sens > .5 ? 1 : -1), x = (b.X - f.x) * sc + b.dx * s, z = -(b.Y - f.y) * sc - b.dy * s, d2 = (x - c.x) ** 2 + (z - c.z) ** 2; if (d2 > R * R || b.ty < 2 && d2 > 49e6) continue; const k = b.k || clamp(Math.min(u, 1 - u) * 24, .01, 1), kt = b.k > 1 ? Math.sqrt(b.k) : k, y0 = b.lac ? a.terrain.height(b.X, b.Y) : 0, y = y0 - d2 * a.terrain.uni.uCurve.value, h = this.t * (b.ty > 1 ? .5 : 1.3) + b.ph * 60, rl = Math.sin(h) * (b.k ? .001 : b.ty > 1 ? .006 : .05) + (b.ty ? 0 : .16), tg = Math.sin(h * .77) * (b.k ? 0 : b.ty > 1 ? .004 : .03);
      if (N[b.ty] < this.max) { me[0] = -dz * kt; me[1] = rl * kt; me[2] = dx * kt; me[3] = 0; me[4] = dz * rl * kt; me[5] = kt; me[6] = -dx * rl * kt; me[7] = 0; me[8] = -dx * k; me[9] = -tg * k; me[10] = -dz * k; me[11] = 0; me[12] = x; me[13] = y; me[14] = z; me[15] = 1; this.L[b.ty].setMatrixAt(N[b.ty]++, this.M); }
      if (!b.k && ns < this.max * 3 && d2 < (b.ty > 1 ? 2e8 : 9e6)) { const lw = T.l * (b.ty > 1 ? 7 : 5) * k, w = T.l * T.w * k, o = T.l * .5; me[0] = -dz * w; me[1] = 0; me[2] = dx * w; me[4] = 0; me[5] = 1; me[6] = 0; me[8] = -dx * lw; me[9] = 0; me[10] = -dz * lw; me[12] = x + dx * o; me[13] = y0; me[14] = z + dz * o; this.s.setMatrixAt(ns++, this.M); }
      if (nuit > .1 && nl + 3 < this.nf) { const feu = (l, t, hh, r, g, bl, sz) => { A.position.setXYZ(nl, x + dx * l - dz * t, hh, z + dz * l + dx * t); A.col.setXYZW(nl, r, g, bl, .9); A.dir.setXYZ(nl, 0, 0, 0); A.size.setX(nl++, sz); }; feu(0, 0, y0 + T.m, 1, .95, .82, b.ty > 1 ? 4 : 1.6); if (b.ty > 1) { feu(-T.l * .38, 0, T.m * .6, 1, .82, .55, 5); feu(T.l * .3, 0, T.m * .45, 1, .85, .6, 2.5); } }
    }
    this.L.forEach((m, i) => { m.count = N[i]; m.visible = N[i] > 0; m.instanceMatrix.needsUpdate = true; }); this.s.count = ns; this.s.visible = ns > 0; this.s.instanceMatrix.needsUpdate = true; this.f.geometry.setDrawRange(0, nl); this.f.visible = nl > 0; if (nl) for (const k in A) A[k].needsUpdate = true;
    if (this.C.size > 3000) for (const q of this.C.keys()) { const [i, j] = q.split('/'); if (Math.abs(i - ci) > n + 4 || Math.abs(j - cj) > n + 4) this.C.delete(q); }
  }
}
