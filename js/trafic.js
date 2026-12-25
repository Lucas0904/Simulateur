// Trafic : avions au parking, repoussage, roulage sur les vraies voies, décollages et arrivées, autour du terrain le plus proche.
// Positions locales en mètres depuis le point de référence de l'aérodrome : X vers l'est, Z vers le sud.
import * as THREE from '../vendor/three.module.min.js';
import { PLANES } from './planes.js';
import { brumer } from './brume.js';
import { SHADE, SHADEF } from './scenery.js';
import { threshold } from './airports.js';
import { RAD, DEG, KT, FT, NM, clamp, lerp, smooth, wrap180, wrap360, scaleAt } from './geo.js';

const TAILLE = ['a350', 'a320', 'falcon8x', 'tbm930', 'dr400'], LIV = { a320: ['fs', 'hex', 'nor', 'cor'], a350: ['fs', 'hex', 'nor', 'cor'], falcon8x: ['a'], tbm930: ['a'], dr400: ['a', 'b', 'c'] };
const CIE = { fs: ['FSM', 'France Sim'], hex: ['HXV', 'Hexavol'], nor: ['NDT', 'Nordet'], cor: ['CRL', 'Coralline'] };
const ROLES = { // configurations habituelles des grands terrains parisiens, vent d'ouest puis vent d'est
  LFPG: [{ arr: ['26L', '27R'], dep: ['26R', '27L'] }, { arr: ['08R', '09L'], dep: ['08L', '09R'] }], LFPO: [{ arr: ['25'], dep: ['24'] }, { arr: ['06'], dep: ['07'] }],
};
const nz = id => -PLANES[id].gear.find(g => g.steer).p[2], mg = id => Math.max(...PLANES[id].gear.map(g => g.p[2])), bas = id => -Math.min(...PLANES[id].gear.map(g => g.p[1]));
export const D = Object.fromEntries(TAILLE.map(id => [id, { nez: nz(id), roues: mg(id), bas: bas(id), wb: nz(id) + mg(id), L: PLANES[id].L, b: PLANES[id].b, vr: PLANES[id].vr * KT, vref: PLANES[id].vref * KT, jet: id !== 'dr400' && id !== 'tbm930' }]));
const alea = L => L[Math.floor(Math.random() * L.length)];

// Réseau d'un aérodrome
class Reseau {
  constructor(A, d) {
    this.A = A; this.d = d; this.s = scaleAt(A.y); const n = d.n.length / 2; this.X = new Float64Array(n); this.Z = new Float64Array(n); for (let i = 0; i < n; i++) { this.X[i] = d.n[i * 2] / 10; this.Z[i] = d.n[i * 2 + 1] / 10; } this.adj = Array.from({ length: n }, () => []);
    for (let i = 0; i < d.e.length; i += 3) { const [a, b, r] = [d.e[i], d.e[i + 1], d.e[i + 2]], l = Math.hypot(this.X[a] - this.X[b], this.Z[a] - this.Z[b]); this.adj[a].push([b, l, r]); this.adj[b].push([a, l, r]); }
    this.postes = d.s.map(([x, z, h, k, nom, nd], i) => ({ i, X: x / 10, Z: z / 10, h, k, nom, nd, av: null })); this.nomme(); this.serre();
    this.arrets = d.h.map(([x, z, h, rw, u, ref, a, b]) => ({ X: x / 10, Z: z / 10, h, rw, u: u / 10, ref: typeof ref === 'number' ? d.r[ref] : ref, a, b })); this.par = new Map(); for (const h of this.arrets) { this.par.set(h.a + '-' + h.b, h); this.par.set(h.b + '-' + h.a, h); }
    this.res = {}; this.acces = d.a.map(([nd, rw, u]) => ({ nd, rw, u: u / 10 })); this.use = new Map();
  }
  serre() { // postes trop près d'une voie : laissés vides pour ne pas gêner le roulage
    const g = new Map(), C = 60; for (const p of this.postes) { const d = D[TAILLE[p.k]], r = p.h * RAD; p.cx = p.X - Math.sin(r) * d.nez; p.cz = p.Z + Math.cos(r) * d.nez; const k = Math.floor(p.cx / C) + ',' + Math.floor(p.cz / C); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
    for (let i = 0; i < this.adj.length; i++) for (const [j, l] of this.adj[i]) { if (j < i) continue; const ax = this.X[i], az = this.Z[i], bx = this.X[j] - ax, bz = this.Z[j] - az; for (let u = 0; u <= l; u += 8) { const x = ax + bx * u / (l || 1), z = az + bz * u / (l || 1); for (let e = -1; e < 2; e++) for (let f = -1; f < 2; f++) for (const p of g.get((Math.floor(x / C) + e) + ',' + (Math.floor(z / C) + f)) || []) { if (p.etroit) continue; const d = D[TAILLE[p.k]], dx = x - p.cx, dz = z - p.cz, q = Math.hypot(dx, dz); if (q > (p.k > 2 ? 12 : 18) + d.b * .3) continue; const r = p.h * RAD, lat = Math.abs(dx * Math.cos(r) + dz * Math.sin(r)), an = Math.abs(Math.sin(Math.atan2(bx, -bz) - r)); if (lat < 7 && an < .6 || lat < 3) continue; if (q > 6) p.etroit = true; } } }
  }
  nomme() { const vu = new Map(); for (const p of this.postes) { const b = p.nom || (p.k > 2 ? 'Aviation légère ' : 'Poste '); const n = (vu.get(b) || 0) + 1; vu.set(b, n); p.nom = p.nom ? n > 1 ? p.nom + 'ABCDEFGH'[n - 1] : p.nom : b + n; } }
  bitume(x, y) { // parking ou voie : pas d'herbe
    if (!this.dur) { const S = this.dur = new Set(), C = 8, put = (X, Z, r) => { for (let a = Math.floor((X - r) / C); a <= (X + r) / C; a++) for (let b = Math.floor((Z - r) / C); b <= (Z + r) / C; b++) S.add(a * 1e5 + b); }; for (const p of this.postes) put(p.cx, p.cz, p.k < 2 ? 44 : p.k < 3 ? 20 : 8); for (let i = 0; i < this.adj.length; i++) for (const [j, l] of this.adj[i]) if (j > i) for (let u = 0; u <= l; u += 8) put(lerp(this.X[i], this.X[j], u / (l || 1)), lerp(this.Z[i], this.Z[j], u / (l || 1)), this.d.c ? 14 : 3); }
    const [X, Z] = this.loc(x, y); return this.dur.has(Math.floor(X / 8) * 1e5 + Math.floor(Z / 8));
  }
  loc(x, y) { return [(x - this.A.x) * this.s, -(y - this.A.y) * this.s]; }
  merc(X, Z) { return [this.A.x + X / this.s, this.A.y - Z / this.s]; }
  proche(X, Z, h) { let b = -1, d = 1e12; for (let i = 0; i < this.X.length; i++) { let q = (this.X[i] - X) ** 2 + (this.Z[i] - Z) ** 2; if (q > d) continue; if (h !== undefined && q > 25) { const a = Math.abs(wrap180(Math.atan2(this.X[i] - X, -(this.Z[i] - Z)) * DEG - h)); q *= 1 + (a / 60) ** 2; } if (q < d) { d = q; b = i; } } return b; }
  // Plus court chemin, sans demi-tour sur place ; cap de départ facultatif. exp : noeuds interdits
  chemin(a, b, cap, pis) {
    const { X, Z, adj, use } = this, G = new Map(), H = []; const push = (f, k) => { let i = H.length; H.push([f, k]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= f) break; H[i] = H[p]; i = p; } H[i] = [f, k]; }, pop = () => { const r = H[0], l = H.pop(); if (H.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= l[0]) break; H[i] = H[c]; i = c; } H[i] = l; } return r; };
    const id = (i, p) => i * 100000 + p, best = new Map(); push(0, id(a, 99999)); G.set(id(a, 99999), [0, null]); let end = null, it = 0;
    while (H.length && it++ < 90000) { const [, k] = pop(), i = Math.floor(k / 100000), p = k % 100000, [g] = G.get(k); if (i === b) { end = k; break; } if (best.has(k)) continue; best.set(k, 1);
      const h0 = p === 99999 ? cap : Math.atan2(X[i] - X[p], -(Z[i] - Z[p])) * DEG; for (const [j, l] of adj[i]) { if (j === p) continue; const t = h0 === undefined ? 0 : Math.abs(wrap180(Math.atan2(X[j] - X[i], -(Z[j] - Z[i])) * DEG - h0)); if (t > 115 && l > 4) continue; const op = use.get(j + '-' + i) || 0, ho = this.par.get(i + '-' + j), c = g + l + t * .9 + op * 260 + (ho && ho.rw !== pis ? 350 : 0), kk = id(j, i), o = G.get(kk); if (o && o[0] <= c) continue; G.set(kk, [c, k]); push(c + Math.hypot(X[j] - X[b], Z[j] - Z[b]), kk); } }
    if (end === null) return null; const L = []; for (let k = end; k !== null; k = G.get(k)[1]) L.push(Math.floor(k / 100000)); return L.reverse();
  }
  noms(N) { const L = []; for (let i = 0; i + 1 < N.length; i++) { const e = this.adj[N[i]].find(q => q[0] === N[i + 1]), r = e && this.d.r[e[2]]; if (r && L[L.length - 1] !== r) L.push(r); } return L.filter((r, i) => L.indexOf(r) === i || L[i - 1] !== r); }
  arretsDe(N) { const L = []; for (let i = 0; i + 1 < N.length; i++) { const h = this.par.get(N[i] + '-' + N[i + 1]); if (h) { const a = Math.atan2(this.X[N[i + 1]] - this.X[N[i]], -(this.Z[N[i + 1]] - this.Z[N[i]])) * DEG; if (Math.abs(wrap180(a - h.h)) < 90) L.push(h); } } return L; }
}

// Trajectoire au sol : points espacés de 4 m environ, arrondis, avec une vitesse possible en chaque point
export class Voie {
  constructor(P, vmax, fin = 0) {
    let L = P.filter((p, i) => !i || Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) > .3); for (let k = 0; k < 2; k++) { const Q = [L[0]]; for (let i = 1; i < L.length - 1; i++) { const [a, b, c] = [L[i - 1], L[i], L[i + 1]], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), r = 22 / (k + 1), ta = Math.min(.4, r / la), tc = Math.min(.4, r / lc); Q.push([lerp(b[0], a[0], ta), lerp(b[1], a[1], ta)], [lerp(b[0], c[0], tc), lerp(b[1], c[1], tc)]); } if (L.length > 1) Q.push(L[L.length - 1]); L = Q; }
    const X = [L[0][0]], Z = [L[0][1]]; for (let i = 1; i < L.length; i++) { const d = Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]), n = Math.max(1, Math.ceil(d / 4)); for (let k = 1; k <= n; k++) { X.push(lerp(L[i - 1][0], L[i][0], k / n)); Z.push(lerp(L[i - 1][1], L[i][1], k / n)); } }
    const n = X.length, S = new Float64Array(n), V = new Float64Array(n).fill(vmax); for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); const w = 4; for (let i = w; i < n - w; i++) { const a = Math.atan2(X[i] - X[i - w], Z[i] - Z[i - w]), b = Math.atan2(X[i + w] - X[i], Z[i + w] - Z[i]), t = Math.abs(wrap180((b - a) * DEG)) * RAD, k = t / Math.max(8, (S[i + w] - S[i - w]) / 2); V[i] = Math.min(V[i], Math.max(3, Math.sqrt(.75 / Math.max(k, 1e-5)))); }
    V[n - 1] = fin; for (let i = n - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] ** 2 + 2 * .55 * (S[i + 1] - S[i]))); Object.assign(this, { X, Z, S, V, n, L: S[n - 1] });
  }
  en(s) { s = clamp(s, 0, this.L); let a = 0, b = this.n - 1; while (b - a > 1) { const m = (a + b) >> 1; this.S[m] <= s ? a = m : b = m; } const k = (s - this.S[a]) / Math.max(1e-6, this.S[b] - this.S[a]); return [lerp(this.X[a], this.X[b], k), lerp(this.Z[a], this.Z[b], k), lerp(this.V[a], this.V[b], k)]; }
  pres(X, Z, s0 = 0, s1 = 1e9) { let b = 0, d = 1e12; for (let i = 0; i < this.n; i++) { if (this.S[i] < s0 || this.S[i] > s1) continue; const q = (this.X[i] - X) ** 2 + (this.Z[i] - Z) ** 2; if (q < d) { d = q; b = i; } } return [this.S[b], Math.sqrt(d)]; }
}

// destinations du trafic : aéroports français desservis par des lignes régulières
const LIGNES = ['LFPG', 'LFPO', 'LFMN', 'LFBO', 'LFML', 'LFLL', 'LFBD', 'LFRS', 'LFMT', 'LFRB', 'LFSB', 'LFMP', 'LFBZ', 'LFKJ', 'LFKB', 'LFKC', 'LFKF', 'LFBP', 'LFTH', 'LFLC', 'LFRN', 'LFBT', 'LFQQ', 'LFST'];
export class Trafic {
  constructor(app) {
    this.a = app; this.avions = []; this.R = null; this.cache = new Map(); this.g = new THREE.Group(); app.world.add(this.g); this.meshes = new Map(); this.n = 0; this.t = 0; this.on = app.set.trafic !== false; this.sun = app.terrain.uni;
    this.shade = new THREE.ShaderMaterial({ uniforms: app.terrain.uni, side: THREE.DoubleSide, ...SHADE, vertexShader: `uniform float uCurve; uniform vec3 uSun; varying float vD; void main(){ vec4 o = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.); vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); float h = max(w.y - (o.y - BAS), 0.); w.xz -= uSun.xz / max(uSun.y, .16) * h; w.y = o.y - BAS + .1; vec2 d = w.xz - cameraPosition.xz; vD = length(d); w.y -= dot(d,d) * uCurve; vec4 v = viewMatrix * w; v.xyz *= .994; gl_Position = vD > 3200. ? vec4(2., 2., 2., 1.) : projectionMatrix * v; }`, fragmentShader: SHADEF });
  }
  async donnees(A) { let r = this.cache.get(A.id); if (r === undefined) { this.cache.set(A.id, null); try { const q = await fetch(`data/aero/${A.id}.json`); r = q.ok ? new Reseau(A, await q.json()) : false; } catch (e) { r = false; setTimeout(() => this.cache.delete(A.id), 15000); } this.cache.set(A.id, r); } return r; }

  // --- modèles
  async modele(id) {
    const M = this.meshes.get(id); if (M !== undefined) return M; this.meshes.set(id, null);
    try {
      const j = await (await fetch(`assets/trafic/${id}.json`)).json(), rs = await fetch(`assets/trafic/${id}.bin.gz`), b = await new Response(rs.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), geo = j.parts.map(p => { if (!p) return null; const g = new THREE.BufferGeometry(), P = new Uint16Array(b, p.p, p.n * 4), F = new Float32Array(p.n * 3); for (let i = 0; i < p.n; i++) for (let k = 0; k < 3; k++) F[i * 3 + k] = p.lo[k] + P[i * 4 + k] / 65535 * p.sz[k]; g.setAttribute('position', new THREE.BufferAttribute(F, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, p.nr, p.n * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(b, p.uv, p.n * 2), 2, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, p.ix, p.i), 1)); return g; });
      const [b0, b1, g0, g1] = geo, load = new THREE.TextureLoader(), max = 60, inst = (g, m) => { const q = new THREE.InstancedMesh(g, m, max); q.count = 0; q.frustumCulled = false; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.g.add(q); return q; }, o = { liv: {} };
      let m0; for (const l of LIV[id]) { const t = load.load(`assets/trafic/${id}-${l}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; const m = brumer(new THREE.MeshStandardMaterial({ map: t, roughness: .42, metalness: .05, side: THREE.DoubleSide }), this.a.terrain.uni); m0 = m0 || m; o.liv[l] = [inst(b0, m), inst(b1, m)]; } if (g0) o.train = [inst(g0, m0), inst(g1, m0)];
      const sm = this.shade.clone(); sm.uniforms = this.a.terrain.uni; sm.defines = { BAS: D[id].bas.toFixed(3) }; o.ombre = inst(b1, sm); o.ombre.renderOrder = 3; this.meshes.set(id, o); return o;
    } catch (e) { console.warn('trafic', id, e.message); return null; }
  }

  // --- terrain actif
  terrain() {
    const f = this.a.f, L = this.a.apv.near || []; let b = null, d = 1e12; for (const A of L) { const q = ((A.x - f.x) ** 2 + (A.y - f.y) ** 2) * scaleAt(f.y) ** 2 / (A.size === 2 ? 5 : A.size === 1 ? 1.6 : 1); if (q < d && A.rw.some(r => r.surf === 'H')) { d = q; b = A; } } return b && Math.sqrt(d) < 14000 && f.d.agl < 4500 ? b : null;
  }
  vide() { this.avions = []; if (this.R) for (const p of this.R.postes) p.av = null; if (this.R) this.R.use.clear(); this.R = null; }
  async ouvre(A) { if (this.att === A) return; this.att = A; const R = await this.donnees(A); if (this.att !== A) return; this.att = null; if (!R) { this.sans = A; return; } this.vide(); this.R = R; this.peuple(); }
  peuple() {
    const R = this.R, c = R.d.c, grand = ROLES[R.A.id], me = this.moi(), seed = this.a.poste; let n = 0; R.elev = R.A.elev; R.prox = { arr: {}, dep: {} };
    for (const p of R.postes) { if (p.nd < 0 || p.nd === undefined || p.etroit || seed && p === seed.p || me && Math.hypot(p.X - me.X, p.Z - me.Z) < 45) continue; if (Math.random() > (grand ? .74 : c ? .55 : .6)) continue; this.gare(p, p.k); n++; }
    const P = this.enService(); if (c) { for (const r of P.dep) for (let i = 0; i < (grand ? 3 : 1); i++) { const L = this.avions.filter(a => a.phase === 'parking' && a.k < 2 && !a.rwy); if (L.length) { const a = alea(L); a.rwy = r; a.go = 5 + i * 55 + Math.random() * 30; } } for (const r of P.arr) for (const nm of grand ? [3.2, 7.5] : [5]) this.arrivee(r, nm); }
  }
  neuf(id, liv) { const k = TAILLE.indexOf(id), c = CIE[liv], num = 100 + Math.floor(Math.random() * 8900), let4 = () => 'F-' + (k > 2 ? alea(['G', 'H', 'B']) : 'H') + [0, 0, 0].map(() => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]).join(''); const a = { id: 'T' + ++this.n, cs: c && k < 2 ? c[1] + ' ' + num : let4(), ind: c && k < 2 ? c[0] + num : '', type: id, nomType: PLANES[id].short, liv, k, X: 0, Z: 0, x: 0, y: 0, alt: 0, hdg: 0, pitch: 0, bank: 0, gs: 0, vs: 0, train: 1, phase: 'parking', ap: this.R.A.id, rwy: null, de: null, vers: null }; this.avions.push(a); this.modele(id); return a; }
  gare(p, k) { const id = TAILLE[k], a = this.neuf(id, alea(LIV[id])); a.poste = p; p.av = a; a.hdg = p.h; a.X = p.X - Math.sin(p.h * RAD) * D[id].nez; a.Z = p.Z + Math.cos(p.h * RAD) * D[id].nez; a.de = alea(this.villes()); a.vers = null; this.pose(a); return a; }
  villes() { return this.vl || (this.vl = LIGNES.filter(id => this.a.aps.some(A => A.id === id))); }

  // --- pistes en service
  enService(R = this.R) {
    const A = R.A, q = this.a.atc && this.a.atc.pistes && this.a.atc.pistes(A.id); if (q && q.arr && q.arr.length && q.dep && q.dep.length) return { arr: [...q.arr], dep: [...q.dep] };
    const w = this.a.wx.w, face = n => Math.cos(((parseInt(n) || 0) * 10 - w[0]) * RAD) * w[1]; const ro = ROLES[A.id]; if (ro) return face(ro[1].arr[0]) > 5 ? ro[1] : ro[0];
    const L = A.rw.filter(r => r.surf === 'H').sort((a, b) => b.len - a.len)[0], n = face(L.he) > face(L.le) ? L.he : L.le; return { arr: [n], dep: [n] };
  }
  piste(nom) { const A = this.R.A; for (let i = 0; i < A.rw.length; i++) { const r = A.rw[i], e = r.le === nom ? 0 : r.he === nom ? 1 : -1; if (e >= 0) { const t = threshold(r, e), [X, Z] = this.R.loc(t.sx, t.sy); return { i, r, e, t, X, Z, h: t.hdg, sx: Math.sin(t.hdg * RAD), sz: -Math.cos(t.hdg * RAD), dec: e ? r.d1 : r.d0, len: r.len, nom }; } } return null; }
  moi() { const f = this.a.f; if (!f || this.a.phase !== 'fly' || !this.R) return null; const [X, Z] = this.R.loc(f.x, f.y); return { X, Z, hdg: f.d.hdg, gs: f.d.gs, sol: f.onGround, agl: f.d.agl, k: Math.max(0, ['a350', 'a320', 'falcon8x', 'tbm930', 'dr400', 'rafale'].indexOf(f.s.id)), L: f.s.L, b: f.s.b, moi: true, type: f.s.id }; }
  axe(P, X, Z) { const dx = X - P.X, dz = Z - P.Z; return [dx * P.sx + dz * P.sz, dx * -P.sz + dz * P.sx]; } // le long depuis le début, écart
  libre(i, sauf, court, marge = 62) { // piste sans personne dessus ni en courte finale
    const rs = this.R.res[i]; if (rs && rs.L.size && !rs.L.has(sauf) && !(rs.tr && marge === 45)) return false; const A = this.R.A.rw[i]; const P = this.piste(A.le), t = P.r.w / 2 + 28; for (const a of [...this.avions, this.moi()]) { if (!a || a === sauf || a.phase === 'parking') continue; const [u, v] = this.axe(P, a.X, a.Z), h = a.moi ? a.agl : a.alt - this.R.elev; if (Math.abs(v) < t && u > -60 && u < P.len + 60 && h < 90 && !(court && a.phase === 'decollage' && a.gs > 45)) return false; if (Math.abs(v) < 160 && h > 5 && h < 900 && a.gs > 20) { const s = Math.cos((a.hdg - P.h) * RAD), dist = s > 0 ? -u : u - P.len; if (Math.abs(s) > .8 && dist > 0 && dist < a.gs * (court ? 38 : marge)) return false; } } return true;
  }
  permis(a, action, autre) { const q = this.a.atc && this.a.atc.permet && this.a.atc.permet(a, action); return typeof q === 'boolean' ? q : autre(); }

  // --- départ
  depart(a) {
    const R = this.R, P = this.piste(a.rwy); if (!P) return false; const lim = a.k < 2 ? 900 : P.len * .5, L = R.acces.filter(q => q.rw === P.i).map(q => ({ q, u: P.e ? P.len - q.u : q.u })).filter(x => x.u < lim).sort((x, y) => x.u - y.u); let N = null, best = null; const p = a.poste, sortie = this.sortie(p);
    for (const x of L.slice(0, 4)) { const n = R.chemin(sortie.j, x.q.nd, undefined, P.i); if (n) { N = n; best = x; break; } } if (!N) return false;
    a.N = N; a.sortie = sortie; const j = N[0], n1 = N[Math.min(N.length - 1, 1)]; let dx = R.X[n1] - R.X[j], dz = R.Z[n1] - R.Z[j]; for (let k = 2; Math.hypot(dx, dz) < 30 && k < N.length; k++) { dx = R.X[N[k]] - R.X[j]; dz = R.Z[N[k]] - R.Z[j]; } const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const d = D[a.type], back = d.wb + 14, K = [R.X[j] - dx * back, R.Z[j] - dz * back]; a.rec = p.k > 2 ? null : [[a.X, a.Z], ...sortie.pts, K];
    const al = this.aligne(P, best.u, R.X[best.q.nd], R.Z[best.q.nd]); a.route = [...(p.k > 2 ? [[p.X, p.Z], ...sortie.pts] : [K]), ...N.map(i => [R.X[i], R.Z[i]]), ...al]; a.uDep = Math.max(best.u + 70, 40); this.occupe(N, 1); return true;
  }
  aligne(P, u, X, Z) { const c = v => [P.X + P.sx * v, P.Z + P.sz * v]; const d = Math.hypot(X - c(u)[0], Z - c(u)[1]); return [...(d > 8 ? [c(u + Math.min(25, d * .5))] : []), c(u + 70), c(u + 95)]; }
  sortie(p) { // du poste jusqu'à la première intersection
    const R = this.R, pts = []; let i = p.nd, prev = -1, L = 0; for (let k = 0; k < 40; k++) { pts.push([R.X[i], R.Z[i]]); const v = R.adj[i].filter(q => q[0] !== prev); if (v.length !== 1 && k > 0 || !v.length || L > 220) break; L += v[0][1]; prev = i; i = v[0][0]; } return { j: i, pts };
  }
  occupe(N, s) { const U = this.R.use; for (let i = 0; i + 1 < N.length; i++) { const k = N[i] + '-' + N[i + 1]; U.set(k, Math.max(0, (U.get(k) || 0) + s)); } }
  roule(a, pts, fin) { a.voie = new Voie(pts, a.k > 2 ? 7 : 10.5, fin); a.s = 0; a.stops = []; const R = this.R, H = a.N ? R.arretsDe(a.N) : []; for (const h of H) { const [s, d] = a.voie.pres(h.X, h.Z); if (d < 25) a.stops.push({ s: Math.max(0, s - 2), h, ok: false }); } if (a.phase !== 'atterrissage' && a.rwy) { const P = this.piste(a.rwy); if (!a.stops.some(x => x.h.rw === P.i && x.s > a.voie.L - 700)) for (let s = Math.max(0, a.voie.L - 700); s < a.voie.L; s += 5) { const p = a.voie.en(s); if (Math.abs(this.axe(P, p[0], p[1])[1]) < P.r.w / 2 + 62) { a.stops.push({ s: Math.max(0, s - 4), h: { rw: P.i, ref: '' }, ok: false }); break; } } } a.stops.sort((x, y) => x.s - y.s); }

  // --- arrivée
  posteLibre(ap, type) { const R = this.R; if (!R || ap && (ap.id || ap) !== R.A.id) return null; const k = Math.max(0, TAILLE.indexOf(type === 'rafale' ? 'tbm930' : type)), L = R.postes.filter(p => !p.av && !p.res && p.nd >= 0 && !p.etroit && p.k === k && !(this.a.poste && this.a.poste.p === p)); const p = L.length ? alea(L) : R.postes.find(p => !p.av && !p.res && p.nd >= 0 && !p.etroit && p.k <= k); if (!p) return null; const [x, y] = R.merc(p.X, p.Z); return { nom: p.nom, x, y, hdg: p.h, p }; }
  arrivee(rwy, nm) {
    const R = this.R, P = this.piste(rwy); if (!P) return null; const me = this.moi(); if (me && !me.sol && me.agl < 2200) { const [u, v] = this.axe(P, me.X, me.Z); if (Math.abs(v) < 3500 && u < 0 && u > -26000 && Math.cos((me.hdg - P.h) * RAD) > .5 && Math.abs(-u - nm * NM) < 7500) return null; }
    const id = R.d.c ? Math.random() < (ROLES[R.A.id] ? .22 : .05) ? 'a350' : 'a320' : alea(['dr400', 'dr400', 'tbm930']), q = this.posteLibre(null, id); if (!q || D[id].jet && P.len < 1500) return null; const lib = R.acces.filter(x => x.rw === P.i).map(x => ({ x, u: P.e ? P.len - x.u : x.u })), need = P.dec + (id === 'dr400' ? 350 : id === 'tbm930' ? 600 : 1450); let N = null, ex = null;
    for (const x of [...lib.filter(x => x.u > need).sort((a, b) => a.u - b.u).slice(0, 5), ...lib.filter(x => x.u > need * .6 && x.u <= need).sort((a, b) => b.u - a.u).slice(0, 2)]) { N = R.chemin(x.x.nd, q.p.nd, P.h, P.i); if (N) { ex = x; break; } } if (!N) return null;
    const a = this.neuf(id, alea(LIV[id])); q.p.res = a; a.but = q.p; a.N = N; a.rwy = rwy; a.de = alea(this.villes().filter(v => v !== R.A.id)); a.vers = R.A.id; a.phase = nm > 4 ? 'arrivee' : 'finale'; a.P = P; a.ex = ex.u; a.u = P.dec + 330 - nm * NM; a.train = nm > 6 ? 0 : 1; a.gs = lerp(D[id].vref, D[id].vref * 1.35, smooth(3, 8, nm)); this.finale(a, 0); this.pose(a); return a;
  }
  finale(a, dt) {
    const P = a.P, d = D[a.type]; a.u += a.gs * dt; const rest = P.dec + 330 - a.u, nm = rest / NM; a.gs += clamp(lerp(d.vref, d.vref * 1.35, smooth(3, 8, nm)) - a.gs, -.8 * dt, .8 * dt); if (nm < 6) a.train = Math.min(1, a.train + dt / 8); if (nm < 4) a.phase = 'finale'; const elev = P.t.elev; let h = rest > 260 ? rest * Math.tan(3 * RAD) : 0; const fl = 13.6; if (rest <= 260) h = Math.max(0, fl * (clamp(rest, 0, 260) / 260) ** 1.6);
    a.X = P.X + P.sx * a.u; a.Z = P.Z + P.sz * a.u; a.hdg = P.h; a.vs = -a.gs * Math.tan(3 * RAD) * (rest > 260 ? 1 : .3); a.pitch = lerp(3, 5.5, smooth(300, 40, rest)); a.bank = Math.sin(this.t * .5 + this.n) * .8 * smooth(0, 800, rest); a.alt = elev + h + d.bas; a.roulis = 0;
    if (dt && rest < 1500 && rest > 600 && !this.libre(P.i, a, true)) { a.phase = 'depart'; a.remise = 1; a.vz = 0; a.P = P; this.lache(a); return; } if (rest <= 0) { a.phase = 'atterrissage'; a.y0 = a.pitch; }
  }
  lache(a) { if (a.N) this.occupe(a.N, 0); if (a.but) a.but.res = null; }
  deroule(a, dt) { // roulage à l'atterrissage puis sortie de piste
    const P = a.P, d = D[a.type], R = this.R, reste = a.ex - 70 - a.u; a.pitch = Math.max(0, a.pitch - dt * 1.6); a.vs = 0; const v = 11, dec = clamp((a.gs ** 2 - v * v) / (2 * Math.max(10, reste)), .15, 3.2); a.gs = Math.max(v, a.gs - dec * dt); a.u += a.gs * dt; a.X = P.X + P.sx * a.u; a.Z = P.Z + P.sz * a.u; a.hdg = P.h; a.vy = undefined; a.frein = 1;
    if (a.u >= a.ex - 72) { const c = u => [P.X + P.sx * u, P.Z + P.sz * u], p = a.but, no = a.u + d.nez; this.occupe(a.N, 1); this.roule(a, [c(no), c(Math.max(no + 6, a.ex - 25)), ...a.N.map(i => [R.X[i], R.Z[i]]), [p.X - Math.sin(p.h * RAD) * 30, p.Z + Math.cos(p.h * RAD) * 30], [p.X, p.Z]].filter((q, i, L) => i < 2 || i >= L.length - 2 || Math.hypot(q[0] - p.X, q[1] - p.Z) > 24), 0); a.stops = a.stops.filter(x => x.h.rw !== P.i || x.s > 400); a.phase = 'degage'; a.frein = 0; }
  }

  // --- mouvement au sol
  avance(a, dt, arr) { // le nez suit la ligne, le train principal suit le nez
    const v = a.voie, d = D[a.type]; let vt = v.en(a.s)[2]; const st = a.stops && a.stops.find(x => !x.ok && x.s >= a.s - 3); a.attend = null;
    if (st) { const r = st.s - a.s; const ali = a.rwy && this.pisteDe(a.rwy) === st.h.rw && a.phase !== 'degage'; if (r < 45) a.w0 = a.w0 ?? this.t; if (r < 130 && this.permis(a, ali ? 'aligner' : 'traverser', () => this.libre(st.h.rw, a, false, ali ? 95 : 45) && !(ali && this.avions.some(o => o !== a && o.veut === st.h.rw && this.t - o.w0 > 25)))) { if (r < 60) { st.ok = true; a.veut = a.w0 = undefined; const Q = this.R.res[st.h.rw] = this.R.res[st.h.rw] || { L: new Set() }; if (!Q.L.size) Q.tr = !ali; Q.L.add(a); a.res = { i: st.h.rw, s: st.s }; if (a.rwy && this.pisteDe(a.rwy) === st.h.rw && a.phase !== 'degage') a.phase = 'aligne'; } } else vt = Math.min(vt, r < 1.5 ? 0 : Math.sqrt(2 * .5 * Math.max(0, r - 1))); if (!st.ok && r < 45 && !ali) a.veut = st.h.rw; if (r < 3) a.attend = st.h; }
    if (a.res && a.phase !== 'aligne') { const P = this.piste(this.R.A.rw[a.res.i].le); if (a.s > a.res.s + 60 && Math.abs(this.axe(P, a.X, a.Z)[1]) > P.r.w / 2 + d.L * .6 || a.s > a.res.s + 500) this.rend(a); }
    if (this.t > (a.vu || 0)) { a.vu = this.t + .3; a.bl = this.bouche(a); } if (a.bl) { vt = 0; a.bt = (a.bt || 0) + dt; if (a.bt > 25) { a.bt = 0; let o = a.bl, k = 0; while (o && o !== a && k++ < 12) o = o.bl; if (o === a) a.pas = this.t + 25; } } else a.bt = 0; vt = Math.max(vt, a.attend || a.bl ? 0 : a.s < v.L - 1 ? .8 : 0);
    a.gs += clamp(vt - a.gs, -(a.bl ? 1.6 : .9) * dt, .45 * dt); a.gs = Math.max(0, a.gs); a.s = Math.min(v.L, a.s + a.gs * dt); const [nx, nzz] = v.en(a.s); this.suit(a, nx, nzz, d); a.vs = 0; a.pitch = 0; return a.s >= v.L - .4;
  }
  rend(a) { if (a.res && this.R.res[a.res.i]) this.R.res[a.res.i].L.delete(a); a.res = null; }
  suit(a, nx, nzz, d) { const h = a.hdg * RAD; let mx = a.X - Math.sin(h) * d.roues, mz = a.Z + Math.cos(h) * d.roues; const dx = nx - mx, dz = nzz - mz, l = Math.hypot(dx, dz) || 1; mx = nx - dx / l * d.wb; mz = nzz - dz / l * d.wb; a.hdg = wrap360(a.hdg + clamp(wrap180(Math.atan2(dx, -dz) * DEG - a.hdg), -4, 4)); a.X = mx + dx / l * d.roues; a.Z = mz + dz / l * d.roues; }
  recule(a, dt) { const v = a.voie, d = D[a.type]; const vt = Math.min(1.9, v.en(a.s)[2]); if (this.t > (a.vu || 0)) { a.vu = this.t + .4; a.bl = this.bouche(a, 1); } a.gs += clamp((a.bl ? 0 : Math.max(vt, .3)) - a.gs, -.8 * dt, .3 * dt); a.s = Math.min(v.L, a.s + a.gs * dt); const [mx, mz] = v.en(a.s), h = a.hdg * RAD; const nx = a.X + Math.sin(h) * d.nez, nzz = a.Z - Math.cos(h) * d.nez, dx = nx - mx, dz = nzz - mz, l = Math.hypot(dx, dz) || 1; a.hdg = wrap360(Math.atan2(dx, -dz) * DEG); a.X = mx + dx / l * d.roues; a.Z = mz + dz / l * d.roues; return a.s >= v.L - .3; }
  bouche(a, arriere) { // un avion gêne-t-il sur les prochains mètres ?
    if (this.t < (a.pas || 0)) return null; const v = a.voie, d = D[a.type], me = this.moi(), dist = 28 + a.gs * a.gs / 1.4, P = []; for (let s = 6; s <= dist + 26; s += 9) if (a.s + s < v.L + 30) P.push(v.en(a.s + s + (arriere ? d.wb * .4 : d.L * .1)));
    for (const o of [...this.avions, me]) { if (!o || o === a || o.phase === 'parking' || !o.moi && (o.alt - this.R.elev > 60 || o.phase === 'decollage')) continue; if (o.moi && !o.sol) continue; const od = o.moi ? { L: o.L, b: o.b } : D[o.type]; if (Math.hypot(o.X - a.X, o.Z - a.Z) > dist + 95) continue; const h = o.hdg * RAD, sx = Math.sin(h), cz = -Math.cos(h); for (const e of [-.36, 0, .36]) { const X = o.X + sx * od.L * e, Z = o.Z + cz * od.L * e, r = (e ? 9 : od.b * .42) + d.b * .36; for (const p of P) if ((p[0] - X) ** 2 + (p[1] - Z) ** 2 < r * r) { const de = Math.cos(a.hdg * RAD) * -(o.Z - a.Z) + Math.sin(a.hdg * RAD) * (o.X - a.X); if (arriere ? de < 0 : de > 0) return o; } } } return null;
  }
  pisteDe(nom) { const P = this.piste(nom); return P ? P.i : -1; }

  etape(a, dt) {
    const d = D[a.type], R = this.R;
    switch (a.phase) {
      case 'parking': if (a.rwy && (a.go -= dt) < 0) { if (!a.N && !this.depart(a)) { a.rwy = null; a.go = 0; return; } if (!this.permis(a, 'repousser', () => true)) { a.go = 6; return; } a.vers = a.vers || alea(this.villes().filter(v => v !== R.A.id)); a.de = R.A.id; if (a.rec) { const h = a.hdg * RAD, m = [a.X - Math.sin(h) * d.roues, a.Z + Math.cos(h) * d.roues], b = d.wb + 26, pts = [m, ...a.rec.slice(1).filter(q => (q[0] - m[0]) * -Math.sin(h) + (q[1] - m[1]) * Math.cos(h) > 6 || 0)]; if (pts.length < 2) pts.push([m[0] - Math.sin(h) * b, m[1] + Math.cos(h) * b]); a.voie = new Voie(pts, 1.9, 0); a.s = 0; a.vu = 0; if (this.bouche(a, 1)) { a.go = 8; return; } a.phase = 'repoussage'; } else { this.roule(a, a.route, 0); a.phase = 'roulage'; } if (a.poste) { a.poste.av = null; a.quitte = a.poste; } } break;
      case 'repoussage': if (this.recule(a, dt)) { a.gs = 0; a.tr = (a.tr || 0) + dt; if (a.tr > 14 && this.permis(a, 'rouler', () => true)) { const h = a.hdg * RAD, n = [a.X + Math.sin(h) * d.nez, a.Z - Math.cos(h) * d.nez], [, ...rest] = a.route; let k = 0; while (k < rest.length - 3 && (rest[k][0] - n[0]) * Math.sin(h) - (rest[k][1] - n[1]) * Math.cos(h) < 4 && Math.hypot(rest[k][0] - n[0], rest[k][1] - n[1]) < 45) k++; this.roule(a, [n, ...rest.slice(k)], 0); a.phase = 'roulage'; } } break;
      case 'roulage': case 'attente': case 'aligne': { const fin = this.avance(a, dt); if (a.phase !== 'aligne') a.phase = a.attend ? 'attente' : 'roulage'; if (fin) { const P = this.piste(a.rwy); if (!this.surPiste(a, P)) { a.phase = 'aligne'; } if (this.permis(a, 'decoller', () => this.libre(P.i, a, true)) && (a.tr2 = (a.tr2 || 0) + dt) > 4) { a.phase = 'decollage'; a.P = P; const [u] = this.axe(P, a.X, a.Z); a.u = u; a.e0 = this.axe(P, a.X, a.Z)[1]; a.vz = 0; this.occupe(a.N, -1); a.N = null; } } break; }
      case 'decollage': case 'depart': this.vole(a, dt); break;
      case 'arrivee': case 'finale': this.finale(a, dt); break;
      case 'atterrissage': this.deroule(a, dt); break;
      case 'degage': if (this.avance(a, dt)) { a.gs = 0; a.phase = 'parking'; const p = a.but; p.res = null; p.av = a; a.poste = p; a.but = null; this.occupe(a.N, -1); a.N = null; a.rwy = null; a.go = 0; a.vers = null; } break;
    }
  }
  surPiste(a, P) { return P && Math.abs(this.axe(P, a.X, a.Z)[1]) < 30; }
  vole(a, dt) { // accélération, rotation, montée, puis virage de départ
    const P = a.P, d = D[a.type], lourd = a.type === 'a350'; const acc = a.remise ? 1.2 : { a350: 1.9, a320: 2.1, falcon8x: 2.6, tbm930: 2.4, dr400: 1.5 }[a.type], vmax = d.vr * (a.type === 'dr400' ? 1.25 : 1.28); a.gs = Math.min(vmax, a.gs + acc * dt * (a.vz > 1 ? .45 : 1)); const elev = P.t.elev;
    if (a.gs > d.vr || a.remise) { const vz = { a350: 11, a320: 13, falcon8x: 16, tbm930: 8, dr400: 3.6 }[a.type]; a.pitch = Math.min(a.pitch + 2.6 * dt, d.jet ? 14 : 8); if (a.pitch > 6 || !d.jet && a.pitch > 4) a.vz = Math.min(vz, (a.vz || 0) + 2.4 * dt); }
    a.vs = a.vz || 0; const sol = !a.vz && !a.remise; if (a.cap === undefined) { a.cap = P.h; a.but2 = P.h + (Math.random() < .5 ? -1 : 1) * (15 + Math.random() * 70); } if (sol) { a.e0 = (a.e0 || 0) * Math.exp(-dt * .6); a.u += a.gs * dt; a.X = P.X + P.sx * a.u - P.sz * a.e0; a.Z = P.Z + P.sz * a.u + P.sx * a.e0; a.hdg = P.h; }
    else { a.phase = 'depart'; if (a.res && a.alt - elev > 25) this.rend(a); if (a.alt - elev > 45) a.train = Math.max(0, a.train - dt / 8); const e = a.alt - elev > 520 ? clamp(wrap180(a.but2 - a.hdg), -20, 20) : 0; a.bank += clamp(e - a.bank, -4 * dt, 4 * dt); a.hdg = wrap360(a.hdg + 9.81 * Math.tan(a.bank * RAD) / Math.max(20, a.gs) * DEG * dt); const h = a.hdg * RAD, c = Math.sqrt(Math.max(1, a.gs * a.gs - a.vs * a.vs)); a.X += Math.sin(h) * c * dt; a.Z -= Math.cos(h) * c * dt; a.alt += a.vs * dt; }
    if (Math.hypot(a.X, a.Z) > 17000 || a.alt - elev > 2600) a.fini = true;
  }
  pose(a) { // coordonnées communes et altitude au sol
    a.b = D[a.type].b;
    [a.x, a.y] = this.R.merc(a.X, a.Z); const vol = a.phase === 'arrivee' || a.phase === 'finale' || a.phase === 'depart'; if (!vol) { const t = this.a.terrain, l = a.gs > 25 || a.phase === 'decollage'; if (a.gs > .05 || this.t > (a.th || 0)) { a.th = this.t + 2 + Math.random() * 2; const g = t.height(a.x, a.y); a.sol = g; } a.alt = (a.sol ?? this.R.elev) + D[a.type].bas; }
    a.haut = vol ? a.alt - this.R.elev : 0;
  }
  update(dt, run) {
    const a = this.a; this.on = a.set.trafic !== false; if (a.flat && a.fr % 40 === 7) { const A = this.terrain(); if (A && (!a.flat.aire || a.flat.aire.R.A !== A) && this.aa !== A) { this.aa = A; this.donnees(A).then(R => { if (this.aa === A) { this.aa = null; if (R) a.flat.poseAire(R); else if (R === false) this.aa = A; } }); } } if (!this.on) { if (this.R) { this.vide(); this.dessine(); } return; } this.t += dt; if ((this.fr = (this.fr || 0) + 1) % 40 === 1) { const A = this.terrain(); if (A && A !== this.sans && (!this.R || this.R.A !== A)) this.ouvre(A); if (!A && this.R) { const f = a.f; if (Math.hypot(f.x - this.R.A.x, f.y - this.R.A.y) * scaleAt(f.y) > 19000 || f.d.agl > 5500) this.vide(); } }
    const R = this.R; if (R) { if (run) { const n = Math.max(1, Math.ceil(dt * (a.ts || 1) / .1)), h = dt * (a.ts || 1) / n; for (let i = 0; i < n; i++) for (const q of this.avions) this.etape(q, h); this.cadence(dt * (a.ts || 1)); if (this.avions.some(q => q.fini)) this.avions = this.avions.filter(q => !q.fini); } for (const q of this.avions) if (q.phase !== 'parking' || (this.fr + q.id.length) % 30 === 0 || !q.x) this.pose(q); }
    this.dessine();
  }
  cadence(dt) { // rythme des mouvements
    const R = this.R; if ((this.ca = (this.ca || 0) - dt) > 0) return; this.ca = 2; const P = this.enService(), g = !!ROLES[R.A.id], c = R.d.c, X = R.prox; for (const r of P.arr) { X.arr[r] = (X.arr[r] ?? 60 + Math.random() * 60) - 2; if (X.arr[r] < 0) { X.arr[r] = (g ? 95 : c ? 260 : 330) * (.8 + Math.random() * .5); const p = this.piste(r); if (p && !this.avions.some(a => a.rwy === r && a.phase === 'arrivee' && a.u < p.dec - 6.5 * NM)) this.arrivee(r, c ? 10.5 : 4); } }
    for (const r of P.dep) { X.dep[r] = (X.dep[r] ?? 40 + Math.random() * 60) - 2; if (X.dep[r] < 0) { X.dep[r] = (g ? 90 : c ? 260 : 300) * (.8 + Math.random() * .5); const Q = this.avions.filter(a => a.rwy === r && /repouss|roul|attente|aligne/.test(a.phase)).length; if (Q < (g ? 6 : 2)) { const L = this.avions.filter(a => a.phase === 'parking' && !a.rwy && (c ? a.k < 2 : a.k > 1)); if (L.length) { const a = alea(L); a.rwy = r; a.go = 1; } } } }
  }

  // --- affichage
  dessine() {
    const app = this.a, R = this.R; for (const o of this.meshes.values()) if (o) { for (const l in o.liv) o.liv[l].forEach(m => m.n = 0); if (o.train) o.train.forEach(m => m.n = 0); o.ombre.n = 0; }
    if (R) {
      const f = app.f, sc = scaleAt(f.y), c = app.cam.position, M = this.mm = this.mm || new THREE.Matrix4(), Q = this.qq = this.qq || new THREE.Quaternion(), E = this.ee = this.ee || new THREE.Euler(0, 0, 0, 'YXZ'), P = this.pp = this.pp || new THREE.Vector3(), S = this.ss = this.ss || new THREE.Vector3(1, 1, 1), cap = [34, 60, 95][app.set.quality] || 60; for (const a of this.avions) { a.wx = (a.x - f.x) * sc; a.wz = -(a.y - f.y) * sc; a.dc = Math.hypot(a.wx - c.x, a.alt - c.y, a.wz - c.z); }
      const L = this.avions.filter(a => a.dc < (D[a.type].b < 20 ? 2500 : a.alt - R.elev > 40 ? 16000 : 6500)).sort((x, y) => x.dc - y.dc).slice(0, cap);
      for (const a of L) { const o = this.meshes.get(a.type); if (!o) continue; const l = a.dc < D[a.type].b * 5 ? 0 : 1; E.set(a.pitch * RAD, -a.hdg * RAD, -a.bank * RAD); Q.setFromEuler(E); P.set(a.wx, a.alt - ((a.wx - c.x) ** 2 + (a.wz - c.z) ** 2) * app.terrain.uni.uCurve.value, a.wz); M.compose(P, Q, S); const add = m => { if (m.n < 60) m.setMatrixAt(m.n++, M); }; add(o.liv[a.liv][l]); if (a.train > .5 && o.train) add(o.train[l]); if (a.alt - R.elev < 60 && a.dc < 3000 && !/arrivee|finale|depart/.test(a.phase)) { P.y = a.alt; M.compose(P, Q, S); add(o.ombre); } }
      if (this.moi()) for (const a of L.slice(0, 6)) { const d = D[a.type], me = f; if (a.dc < 200 && !app.over && f.onGround !== undefined && app.phase === 'fly') this.choc(a, d); }
    }
    for (const o of this.meshes.values()) if (o) { const all = [...Object.values(o.liv).flat(), ...(o.train || []), o.ombre]; for (const m of all) { m.count = m.n || 0; m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; } }
  }
  choc(a, d) { // collision entre avions
    const f = this.a.f, s = f.s; if (f.crashed || f.freeze || f.time < 3 || this.a.paused || Math.abs(f.pos.y - a.alt) > 7) return; const seg = (X, Z, h, L, b) => { const sx = Math.sin(h * RAD), cz = -Math.cos(h * RAD); return [[X + sx * L * .42, Z + cz * L * .42], [X, Z], [X - sx * L * .42, Z - cz * L * .42], [X - cz * b * .46, Z + sx * b * .46], [X + cz * b * .46, Z - sx * b * .46], [X - cz * b * .24, Z + sx * b * .24], [X + cz * b * .24, Z - sx * b * .24]]; };
    const A = seg(0, 0, f.d.hdg, s.L, s.b), B = seg(a.wx, a.wz, a.hdg, d.L, d.b); for (const p of A) for (const q of B) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.6) { if (f.d.gs > 1.5 || a.gs > 1.5) f.crash('Collision avec un autre avion : ' + a.cs); return; }
  }

  // --- guidage demandé par le contrôle ou le joueur
  route(ap, x, y, but) { // but : { rwy } ou { poste } ; rend les points Mercator, les noms des voies et les arrêts
    const R = this.R; if (!R || (ap.id || ap) !== R.A.id) return null; const [X, Z] = R.loc(x, y), f = this.a.f, cap = f && Math.hypot(f.x - x, f.y - y) < 30 ? f.d.hdg : undefined, a = R.proche(X, Z, cap); let N = null, fin = [];
    if (but.rwy) { const P = this.piste(but.rwy); if (!P) return null; const k = this.a.f && this.a.f.s.fbw, L = R.acces.filter(q => q.rw === P.i).map(q => ({ q, u: P.e ? P.len - q.u : q.u })).filter(o => o.u < (k ? 900 : P.len * .5)).sort((p, q) => p.u - q.u); for (const o of L.slice(0, 5)) { N = R.chemin(a, o.q.nd, cap, P.i) || R.chemin(a, o.q.nd, undefined, P.i); if (N) { fin = this.aligne(P, o.u, R.X[o.q.nd], R.Z[o.q.nd]); break; } } }
    else { const p = but.poste.p || R.postes.find(q => q.nom === (but.poste.nom || but.poste)); if (!p) return null; N = R.chemin(a, p.nd, cap) || R.chemin(a, p.nd); fin = [[p.X, p.Z]]; }
    if (!N) return null; const V = new Voie([[X, Z], ...N.map(i => [R.X[i], R.Z[i]]), ...fin], 10), pts = []; for (let i = 0; i < V.n; i += 2) pts.push(R.merc(V.X[i], V.Z[i])); pts.push(R.merc(V.X[V.n - 1], V.Z[V.n - 1])); const voies = []; let nom = null; for (let i = 0; i + 1 < N.length; i++) { const e = R.adj[N[i]].find(q => q[0] === N[i + 1]), r = e && R.d.r[e[2]]; if (r && r !== nom) { nom = r; voies.push({ nom: r, s: V.pres(R.X[N[i]], R.Z[N[i]], voies.length ? voies[voies.length - 1].s : 0)[0] }); } } return { v: V, voies, pts, noms: R.noms(N), arrets: R.arretsDe(N).map(h => { const [hx, hy] = R.merc(h.X, h.Z), r = R.A.rw[h.rw]; return { nom: h.ref || '', rwy: r.le + '/' + r.he, x: hx, y: hy }; }) };
  }
}
