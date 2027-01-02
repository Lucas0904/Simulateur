// Trafic : avions au parking, repoussage, roulage sur les vraies voies, décollages et arrivées, sur chaque terrain animé autour du joueur.
// La flotte (flotte.js) garde tous les avions du départ à l'arrivée ; un terrain animé (Champ) ne fait que les prendre en charge près du sol.
// Positions locales en mètres depuis le point de référence de l'aérodrome : X vers l'est, Z vers le sud.
import { Partage } from './trafic-ami.js';
import * as THREE from '../vendor/three.module.min.js';
import { PLANES, proche } from './planes.js';
import { brumer } from './brume.js';
import { dedans, envoie } from './champ.js';
import { souffle } from './buildings.js';
import { SHADE, SHADEF } from './scenery.js';
import { Flotte, LIGNES, seuil } from './flotte.js';
import { RAD, DEG, KT, FT, NM, clamp, lerp, smooth, wrap180, wrap360, scaleAt } from './geo.js';

export const TAILLE = ['a350', 'a320', 'falcon8x', 'tbm930', 'dr400'], LIV = { a320: ['fs', 'hex', 'nor', 'cor'], a350: ['fs', 'hex', 'nor', 'cor'], falcon8x: ['a'], tbm930: ['a'], dr400: ['a', 'b', 'c'] };
const CIE = { fs: ['FSM', 'France Sim'], hex: ['HXV', 'Hexavol'], nor: ['NDT', 'Nordet'], cor: ['CRL', 'Coralline'] };
const ROLES = { // configurations habituelles des grands terrains parisiens, vent d'ouest puis vent d'est
  LFPG: [{ arr: ['26L', '27R'], dep: ['26R', '27L'] }, { arr: ['08R', '09L'], dep: ['08L', '09R'] }], LFPO: [{ arr: ['25'], dep: ['24'] }, { arr: ['06'], dep: ['07'] }],
};
const nz = id => -PLANES[id].gear.find(g => g.steer).p[2], mg = id => Math.max(...PLANES[id].gear.map(g => g.p[2])), bas = id => -Math.min(...PLANES[id].gear.map(g => g.p[1]));
export const D = Object.fromEntries([...TAILLE, ...Object.keys(PLANES).filter(k => !TAILLE.includes(k))].map(id => [id, { nez: nz(id), roues: mg(id), bas: bas(id), wb: nz(id) + mg(id), L: PLANES[id].L, b: PLANES[id].b, vr: PLANES[id].vr * KT, vref: PLANES[id].vref * KT, jet: !['dr400', 'dr500', 'tbm930', 'atr72', 'dhc6', 'cl415', 'ec130', 'ask21'].includes(id) }]));
const alea = L => L[Math.floor(Math.random() * L.length)];

// Modèle simplifié : les points voisins sont réunis sur une grille de pas c, les triangles aplatis disparaissent
export function reduit(g, c) {
  const P = g.attributes.position, U = g.attributes.uv, I = g.index.array, M = new Map(), ref = [], to = new Uint16Array(P.count), vu = new Set(), o = []; for (let i = 0; i < P.count; i++) { const k = [P.getX(i) / c, P.getY(i) / c, P.getZ(i) / c, U.getX(i) * 4 - .5, U.getY(i) * 4 - .5].map(Math.round).join(); let q = M.get(k); if (q === undefined) { M.set(k, q = ref.length); ref.push(i); } to[i] = q; }
  for (let i = 0; i < I.length; i += 3) { const t = [to[I[i]], to[I[i + 1]], to[I[i + 2]]]; if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; const k = [...t].sort((a, b) => a - b).join(); if (!vu.has(k)) { vu.add(k); o.push(...t); } }
  const r = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv']) { const s = g.attributes[n], z = s.itemSize, A = new s.array.constructor(ref.length * z); ref.forEach((i, j) => { for (let k = 0; k < z; k++) A[j * z + k] = s.array[i * z + k]; }); r.setAttribute(n, new THREE.BufferAttribute(A, z, s.normalized)); } r.setIndex(o); return r;
}

// Travail long écrit en étapes (function*) : quelques millisecondes par image ; d'une traite hors du navigateur. Rend faux si garde() dit d'arrêter.
async function etale(g, garde = () => true) {
  if (typeof requestAnimationFrame === 'undefined') { while (!g.next().done); return true; }
  let fin = await souffle(); if (!garde()) return false; while (!g.next().done) if (performance.now() > fin) { fin = await souffle(); if (!garde()) return false; } return true;
}

// Réseau d'un aérodrome ; à finir avec bati() avant de s'en servir
class Reseau {
  constructor(A, d, g) { // g : dégagements par rapport aux bâtiments (tools/degagements.mjs)
    this.deg = new Map(); if (g && g.n === d.n.length / 2) for (let i = 0; i < g.v.length; i += 3) { const [a, b, m] = [g.v[i], g.v[i + 1], g.v[i + 2] / 10]; this.deg.set(a + '-' + b, m); this.deg.set(b + '-' + a, m); }
    this.A = A; this.d = d; this.s = scaleAt(A.y); const n = d.n.length / 2; this.X = new Float64Array(n); this.Z = new Float64Array(n); for (let i = 0; i < n; i++) { this.X[i] = d.n[i * 2] / 10; this.Z[i] = d.n[i * 2 + 1] / 10; } this.adj = Array.from({ length: n }, () => []);
    for (let i = 0; i < d.e.length; i += 3) { const [a, b, r] = [d.e[i], d.e[i + 1], d.e[i + 2]], l = Math.hypot(this.X[a] - this.X[b], this.Z[a] - this.Z[b]); this.adj[a].push([b, l, r]); this.adj[b].push([a, l, r]); }
    this.postes = d.s.map(([x, z, h, k, nom, nd], i) => ({ i, X: x / 10, Z: z / 10, h, k, nom, nd, av: null, non: (g && g.p[x + ',' + z] || '').split(' ') })); this.nomme();
    this.arrets = d.h.map(([x, z, h, rw, u, ref, a, b]) => ({ X: x / 10, Z: z / 10, h, rw, u: u / 10, ref: typeof ref === 'number' ? d.r[ref] : ref, a, b })); this.par = new Map(); for (const h of this.arrets) { this.par.set(h.a + '-' + h.b, h); this.par.set(h.b + '-' + h.a, h); }
    this.res = {}; this.acces = d.a.map(([nd, rw, u]) => ({ nd, rw, u: u / 10 })); this.use = new Map();
  }
  *bati() {
    yield; yield* this.herbe(); if (!this.d.c) yield* this.bandes(); yield* this.serre(); for (let i = 0; i < 2; i++) { let n = 0; for (const p of this.postes) if (p.etroit && p.k > 1 && p.k < 4) { p.k++; p.etroit = false; n++; } if (n) yield* this.serre(); } // trop serré pour cet avion : un plus petit y tient peut-être
      for (const p of this.postes) if (p.non.includes(TAILLE[p.k])) p.etroit = true;
  }
  large(p) { return p.k > 3 ? 9 : p.k > 2 ? 13.4 : 24; } // distance libre entre le milieu d'un avion garé et l'axe d'une voie
  *herbe() { // parkings d'aviation légère sans voie sur la carte : chemins estimés, d'avant en avant de poste, jusqu'à la voie ou la piste la plus proche
    const S = this.postes.filter(p => p.nd < 0 && p.k > 1); if (!S.length) return; const X = [...this.X], Z = [...this.Z], P = this.A.rw.map(r => { const q = seuil(this.A, r.le); return q && { ...q, w: Math.min((r.w || 30) / 2, 25) }; }), uv = (q, x, z) => [(x - q.X) * q.sx + (z - q.Z) * q.sz, (z - q.Z) * q.sx - (x - q.X) * q.sz];
    for (const p of this.postes) { const d = D[TAILLE[p.k]], r = p.h * RAD; p.cx = p.X - Math.sin(r) * d.nez; p.cz = p.Z + Math.cos(r) * d.nez; }
    const noeud = (x, z) => { X.push(x); Z.push(z); this.adj.push([]); return X.length - 1; }, lie = (a, b) => { const l = Math.hypot(X[a] - X[b], Z[a] - Z[b]); this.adj[a].push([b, l, -1]); this.adj[b].push([a, l, -1]); };
    const surP = (x, z, m) => P.some(q => { if (!q) return false; const [u, v] = uv(q, x, z); return u > -60 && u < q.len + 60 && Math.abs(v) < q.w + m; });
    const net = (x0, z0, x1, z1, soi) => { const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1; for (const q of P) if (q) { const [u, a] = uv(q, x0, z0), [v, b] = uv(q, x1, z1); if (a * b < 0) { const m = u + (v - u) * a / (a - b); if (m > -60 && m < q.len + 60) return false; } } for (const p of this.postes) { if (p === soi) continue; const k = clamp(((p.cx - x0) * dx + (p.cz - z0) * dz) / l2, 0, 1); if (Math.hypot(x0 + dx * k - p.cx, z0 + dz * k - p.cz) < this.large(p) + .1) return false; } return true; }; // ni piste coupée, ni avion garé trop près
    const F = []; for (const p of S) { yield; const r = p.h * RAD, a = p.k > 3 ? 16 : p.k > 2 ? 21 : 32, e = [1, -1].map(q => [p.cx + Math.sin(r) * a * q, p.cz - Math.cos(r) * a * q]).filter(([x, z]) => !surP(x, z, 6) && net(p.cx, p.cz, x, z, p)); if (e.length) F.push({ p, e }); } if (!F.length) return;
    const uti = new Set(this.acces.map(q => q.nd)); let B = []; // voies de la carte reliées à une piste
    { const vu = new Set(uti), Q = [...uti]; while (Q.length) for (const [j] of this.adj[Q.pop()]) if (!vu.has(j)) { vu.add(j); Q.push(j); } B = [...vu].filter(i => !surP(X[i], Z[i], 25)); }
    const entree = F => { // parking sans voie de son côté : une entrée de piste en face, avec son point d'attente
      let m = null; const cx = F.reduce((n, f) => n + f.e[0][0], 0) / F.length, cz = F.reduce((n, f) => n + f.e[0][1], 0) / F.length; P.forEach((q, i) => { if (!q) return; const [u, v] = uv(q, cx, cz), d = Math.abs(v) + Math.max(0, -u, u - q.len); if (d < 900 && (!m || d < m.d)) m = { d, q, i, u: clamp(u, 12, q.len - 12), c: Math.sign(v) || 1 }; }); if (!m) return null;
      const { q, i, u, c } = m, pt = v => [q.X + q.sx * u - q.sz * v * c, q.Z + q.sz * u + q.sx * v * c], w = q.w, a = noeud(...pt(0)), h = noeud(...pt(w + Math.min(35, Math.max(8, m.d - w - 4)))); lie(a, h); const H = { X: X[h], Z: Z[h], h: wrap360(Math.atan2(X[a] - X[h], -(Z[a] - Z[h])) * DEG), rw: i, u, ref: '', a: h, b: a }; this.arrets.push(H); this.par.set(h + '-' + a, H); this.par.set(a + '-' + h, H); this.acces.push({ nd: a, rw: i, u }); return h;
    };
    const arete = function* (f) { let c = 0; for (const i of B) { if (!(++c & 63)) yield; for (const [j, l] of moi.adj[i]) { if (j < i || l < 12 || !dansB.has(j) || moi.par.has(i + '-' + j)) continue; for (const [x, z] of f.e) { const k = ((x - X[i]) * (X[j] - X[i]) + (z - Z[i]) * (Z[j] - Z[i])) / (l * l); if (k < .05 || k > .95) continue; const x1 = lerp(X[i], X[j], k), z1 = lerp(Z[i], Z[j], k), d = Math.hypot(x1 - x, z1 - z); if (d < 700 && (!f.m || d < f.m.d) && net(x, z, x1, z1, null)) f.m = { d, i, j, x, z, x1, z1 }; } } } }, moi = this, dansB = new Set(B); // le milieu d'une voie, pas seulement ses extrémités
    const coupe = (i, j, x, z) => { const e = this.adj[i].find(q => q[0] === j); if (!e) return -1; const n = noeud(x, z); for (const [a, b] of [[i, j], [j, i]]) { const L = this.adj[a], k = L.findIndex(q => q[0] === b), l = Math.hypot(X[a] - x, Z[a] - z); L[k] = [n, l, e[2]]; this.adj[n].push([a, l, e[2]]); } dansB.add(n); B.push(n); return n; };
    const C = F.map(f => ({ ...f, m: null })), essaie = (f, is) => { for (const i of is) for (const [x, z] of f.e) { const d = Math.hypot(X[i] - x, Z[i] - z); if (d < 700 && (!f.m || d < f.m.d) && net(x, z, X[i], Z[i], null)) f.m = { d, i, x, z }; } }; for (const f of C) { yield; essaie(f, B); yield* arete(f); }
    for (let e = 0; C.length;) { yield; let b = null; for (const f of C) if (f.m && (!b || f.m.d < b.m.d)) b = f; if (!b) { if (e++ > 2) break; const [x, z] = C[0].e[0], h = entree(C.filter(f => Math.hypot(f.e[0][0] - x, f.e[0][1] - z) < 150)); if (h === null) break; for (const f of C) essaie(f, [h]); continue; } if (b.m.j !== undefined) { const n = coupe(b.m.i, b.m.j, b.m.x1, b.m.z1); if (n < 0) { b.m = null; essaie(b, B); yield* arete(b); continue; } b.m = { ...b.m, i: n, j: undefined }; } C.splice(C.indexOf(b), 1); const n = noeud(b.m.x, b.m.z); if (b.m.d < 3) { b.p.nd = b.m.i; } else { lie(n, b.m.i); b.p.nd = n; for (const f of C) essaie(f, [n]); } b.p.herbe = 1; }
    this.X = Float64Array.from(X); this.Z = Float64Array.from(Z);
  }
  *bandes() { // petit terrain sans voie jusqu'au bout de la piste : on roule dans l'herbe le long de la piste, comme en vrai (chemin estimé)
    const X = [...this.X], Z = [...this.Z], L = this.A.rw, P = L.map(r => { const q = seuil(this.A, r.le); return { ...q, w: Math.min((r.w || 30) / 2, 25) }; }), uv = (q, x, z) => [(x - q.X) * q.sx + (z - q.Z) * q.sz, (z - q.Z) * q.sx - (x - q.X) * q.sz], pt = (q, u, v) => [q.X + q.sx * u - q.sz * v, q.Z + q.sz * u + q.sx * v];
    const noeud = (x, z) => { X.push(x); Z.push(z); this.adj.push([]); return X.length - 1; }, lie = (a, b) => { const l = Math.hypot(X[a] - X[b], Z[a] - Z[b]); this.adj[a].push([b, l, -1]); this.adj[b].push([a, l, -1]); }, sur = (x, z, m) => P.some(q => { const [u, v] = uv(q, x, z); return u > -40 && u < q.len + 40 && Math.abs(v) < q.w + m; });
    const net = (x0, z0, x1, z1) => { const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1; for (const q of P) { const [u, a] = uv(q, x0, z0), [v, b] = uv(q, x1, z1); if (a * b < 0) { const m = u + (v - u) * a / (a - b); if (m > -40 && m < q.len + 40) return false; } } for (const p of this.postes) { const k = clamp(((p.cx - x0) * dx + (p.cz - z0) * dz) / l2, 0, 1); if (Math.hypot(x0 + dx * k - p.cx, z0 + dz * k - p.cz) < this.large(p) + .1) return false; } return true; };
    for (const p of this.postes) { const d = D[TAILLE[p.k]], r = p.h * RAD; p.cx = p.X - Math.sin(r) * d.nez; p.cz = p.Z + Math.cos(r) * d.nez; } const dep = this.postes.filter(p => p.nd >= 0); if (!dep.length) return;
    for (let i = 0; i < L.length; i++) for (const e of [0, 1]) {
      yield; const q = P[i], but = e ? q.len - 14 : 14; if (this.acces.some(a => a.rw === i && Math.abs(a.u - but) < q.len * .3)) continue;
      const vu = new Set(), file = []; for (const p of dep) if (!vu.has(p.nd)) { vu.add(p.nd); file.push(p.nd); } while (file.length) for (const [j] of this.adj[file.pop()]) if (!vu.has(j)) { vu.add(j); file.push(j); } // tout ce qu'un avion garé peut atteindre
      const m = dep.reduce((n, p) => n + uv(q, p.cx, p.cz)[1], 0), c0 = Math.sign(m) || 1; let ok = false;
      for (const c of [c0, -c0]) { for (const ec of [34, 41]) { const v = c * (q.w + ec), C = []; for (const n of vu) { const [u, w] = uv(q, X[n], Z[n]); if (w * c < q.w + 6 || sur(X[n], Z[n], 5)) continue; const u0 = clamp(u, 14, q.len - 14), d = Math.hypot(u - u0, w - v); if (d < 900) C.push([d + Math.abs(u0 - but) * .5, n, u0]); } C.sort((a, b) => a[0] - b[0]);
        for (const [, n, u0] of C.slice(0, 25)) { const T = [], U = []; for (let k = 0, N = Math.max(1, Math.ceil(Math.abs(but - u0) / 60)); k <= N; k++) { U.push(lerp(u0, but, k / N)); T.push(pt(q, U[k], v)); } let bon = true, a = [X[n], Z[n]]; for (const b of T) { if (sur(b[0], b[1], 4) || !net(a[0], a[1], b[0], b[1])) { const k = T.indexOf(b); bon = k > 0 && Math.abs(U[k - 1] - but) < q.len * .48; T.length = U.length = k; break; } /* une autre piste coupe le chemin : on entre avant */ a = b; } if (!bon) continue; const uf = U[U.length - 1];
          let o = n; for (const [x, z] of T) { if (Math.hypot(X[o] - x, Z[o] - z) < 3) continue; const k = noeud(x, z); lie(o, k); o = k; } const a1 = noeud(...pt(q, uf, 0)); lie(o, a1); const H = { X: X[o], Z: Z[o], h: wrap360(Math.atan2(X[a1] - X[o], -(Z[a1] - Z[o])) * DEG), rw: i, u: uf, ref: '', a: o, b: a1 }; this.arrets.push(H); this.par.set(o + '-' + a1, H); this.par.set(a1 + '-' + o, H); this.acces.push({ nd: a1, rw: i, u: uf }); ok = true; break; }
        if (ok) break; } if (ok) break; }
    }
    this.X = Float64Array.from(X); this.Z = Float64Array.from(Z);
  }
  *serre() { // postes trop près d'une voie : laissés vides pour ne pas gêner le roulage
    const g = new Map(), C = 60; for (const p of this.postes) { const d = D[TAILLE[p.k]], r = p.h * RAD; p.cx = p.X - Math.sin(r) * d.nez; p.cz = p.Z + Math.cos(r) * d.nez; const k = Math.floor(p.cx / C) + ',' + Math.floor(p.cz / C); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
    for (let i = 0; i < this.adj.length; i++) { if (!(i & 31)) yield; for (const [j, l] of this.adj[i]) { if (j < i) continue; const ax = this.X[i], az = this.Z[i], bx = this.X[j] - ax, bz = this.Z[j] - az; for (let u = 0; u <= l; u += 8) { const x = ax + bx * u / (l || 1), z = az + bz * u / (l || 1); for (let e = -1; e < 2; e++) for (let f = -1; f < 2; f++) for (const p of g.get((Math.floor(x / C) + e) + ',' + (Math.floor(z / C) + f)) || []) { if (p.etroit) continue; const d = D[TAILLE[p.k]], dx = x - p.cx, dz = z - p.cz, q = Math.hypot(dx, dz); if (q > (p.k > 2 ? this.large(p) : 18 + d.b * .3)) continue; const r = p.h * RAD, lat = Math.abs(dx * Math.cos(r) + dz * Math.sin(r)), an = Math.abs(Math.sin(Math.atan2(bx, -bz) - r)); if (lat < 7 && an < .6 || lat < 3) continue; if (q > 6) p.etroit = true; } } } }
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
  chemin(a, b, cap, pis, large, demi = 0) { // demi : demi-envergure, pour éviter les voies trop proches d'un bâtiment ; large : avec les liaisons ajoutées et le demi-tour en dernier recours, pour le joueur seulement
    const { X, Z, use } = this, adj = large ? this.relie() : this.adj, G = new Map(), H = []; const push = (f, k) => { let i = H.length; H.push([f, k]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= f) break; H[i] = H[p]; i = p; } H[i] = [f, k]; }, pop = () => { const r = H[0], l = H.pop(); if (H.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= l[0]) break; H[i] = H[c]; i = c; } H[i] = l; } return r; };
    const id = (i, p) => i * 100000 + p, best = new Map(); push(0, id(a, 99999)); G.set(id(a, 99999), [0, null]); let end = null, it = 0;
    while (H.length && it++ < 90000) { const [, k] = pop(), i = Math.floor(k / 100000), p = k % 100000, [g] = G.get(k); if (i === b) { end = k; break; } if (best.has(k)) continue; best.set(k, 1);
      const h0 = p === 99999 ? cap : Math.atan2(X[i] - X[p], -(Z[i] - Z[p])) * DEG; for (const [j, l, r2] of adj[i]) { if (j === p) continue; const t = h0 === undefined ? 0 : Math.abs(wrap180(Math.atan2(X[j] - X[i], -(Z[j] - Z[i])) * DEG - h0)); if (t > 115 && l > 4 && !large) continue; const op = use.get(j + '-' + i) || 0, ho = this.par.get(i + '-' + j), c = g + l + t * .9 + (t > 115 && l > 4 ? 400 : 0) + (large && r2 < 0 ? l * 2 : 0) + (demi && this.deg.get(i + '-' + j) < demi + 1 ? 60 + l * 4 : 0) + op * 260 + (ho && ho.rw !== pis ? 350 : 0), kk = id(j, i), o = G.get(kk); if (o && o[0] <= c) continue; G.set(kk, [c, k]); push(c + Math.hypot(X[j] - X[b], Z[j] - Z[b]), kk); } }
    if (end === null) return null; const L = []; for (let k = end; k !== null; k = G.get(k)[1]) L.push(Math.floor(k / 100000)); return L.reverse();
  }
  // Réseau complété : les voies de la carte ont des trous. On suit la piste d'un accès à l'autre, puis on comble les plus petits écarts, sans couper une piste.
  relie() {
    if (this.adj2) return this.adj2; const { X, Z } = this, n = X.length, L = this.adj2 = this.adj.map(q => [...q]), pere = Int32Array.from({ length: n }, (_, i) => i), F = i => { while (pere[i] !== i) i = pere[i] = pere[pere[i]]; return i; }, lie = (a, b) => { const l = Math.hypot(X[a] - X[b], Z[a] - Z[b]); L[a].push([b, l, -1]); L[b].push([a, l, -1]); pere[F(a)] = F(b); };
    for (let i = 0; i < n; i++) for (const [j] of this.adj[i]) pere[F(i)] = F(j);
    const P = this.A.rw.map(r => { const p = seuil(this.A, r.le); return p && { ...p, w: Math.max(9, (r.w || 30) / 2) }; }), uv = (p, i) => [(X[i] - p.X) * p.sx + (Z[i] - p.Z) * p.sz, (Z[i] - p.Z) * p.sx - (X[i] - p.X) * p.sz];
    for (const p of P) { if (!p) continue; const S = []; for (let i = 0; i < n; i++) { const [u, d] = uv(p, i); if (u > -30 && u < p.len + 30 && Math.abs(d) < p.w + 2) S.push([u, i]); } S.sort((a, b) => a[0] - b[0]); for (let i = 1; i < S.length; i++) if (!L[S[i][1]].some(q => q[0] === S[i - 1][1])) lie(S[i - 1][1], S[i][1]); }
    const coupe = (a, b) => P.some(p => { if (!p) return false; const [u, d] = uv(p, a), [v, e] = uv(p, b); if (d * e >= 0) return false; const m = u + (v - u) * d / (d - e); return m > -60 && m < p.len + 60; }), utile = new Set([...this.postes.map(p => p.nd), ...this.acces.map(q => q.nd)].filter(i => i >= 0));
    for (;;) { // la composante qui a le plus d'accès absorbe la plus proche de celles qui servent
      const T = new Set([...utile].map(F)); if (T.size < 2) break; const nb = new Map(); for (const q of this.acces) nb.set(F(q.nd), (nb.get(F(q.nd)) || 0) + 1); const c0 = nb.size ? [...nb].sort((a, b) => b[1] - a[1])[0][0] : [...T][0], A = [], B = []; for (let i = 0; i < n; i++) { const c = F(i); if (c === c0) A.push(i); else if (T.has(c)) B.push(i); }
      let q = null; for (const strict of [true, false]) { let m = 600; if (!q) for (const i of A) for (const j of B) { const d = Math.hypot(X[i] - X[j], Z[i] - Z[j]); if (d < m && !(strict && coupe(i, j))) { m = d; q = [i, j]; } } } if (!q) break; lie(...q);
    }
    return L;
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

// Silhouette d'un avion au sol : nez, centre, queue, bouts et milieux d'ailes ; écart entre deux silhouettes
const forme = (X, Z, h, L, b) => { const sx = Math.sin(h * RAD), cz = -Math.cos(h * RAD); return [[X + sx * L * .42, Z + cz * L * .42], [X, Z], [X - sx * L * .42, Z - cz * L * .42], [X - cz * b * .46, Z + sx * b * .46], [X + cz * b * .46, Z - sx * b * .46], [X - cz * b * .24, Z + sx * b * .24], [X + cz * b * .24, Z - sx * b * .24]]; };
const ecart = (A, B) => { let m = 1e9; for (const p of A) for (const q of B) m = Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1])); return m; };

const PISTE = [2400, 1800, 1500, 750]; // longueur de piste minimale, en mètres, d'un avion garé : A350, A320, Falcon, TBM (ordres de grandeur)
// Terrain animé : les avions au sol, en montée initiale et en finale autour d'un aérodrome
export class Champ {
  constructor(T, R) { this.T = T; this.a = T.a; this.R = R; this.v3 = new THREE.Vector3(); this.fl = T.flotte; this.fixes = null; this.avions = []; this.reste = 0; this.actif = false; R.elev = R.A.elev; }
  get t() { return this.T.t; }

  // --- réveil et sommeil, toujours loin du joueur sauf au début du vol
  ouvre() {
    const R = this.R, c = R.d.c, grand = ROLES[R.A.id], me = this.moi(), seed = this.a.poste; this.actif = true; this.loin = 0; R.res = {}; R.use.clear(); R.prox = { dep: {} }; for (const p of R.postes) { p.res = null; p.av = null; } this.libres = seed && seed.A === R.A && this.a.hub.push === null && this.a.cur && this.a.cur.A === R.A ? this.couloir(seed.x, seed.y, { rwy: this.a.hub.pisteDepart() }, seed.p) : null; const bon = p => !this.pris(p) && p.nd >= 0 && !p.etroit && !(this.libres && this.libres.has(p)) && !(seed && p === seed.p) && !(me && Math.hypot(p.X - me.X, p.Z - me.Z) < 45); const bon2 = p => p.nd >= 0 && !p.etroit; for (const a of this.fixes || []) if (bon(a.poste)) a.poste.av = a; this.avions = this.fixes = (this.fixes || []).filter(a => a.poste.av === a);
    this.avions = [...this.fixes]; const mes = this.fl.L.filter(a => a.phase === 'parking' && a.lieu === R.A.id && !a.champ); let j = 0; for (const a of mes) if (this.gare(a) && (!c || !a.dest)) a.pret = Math.min(a.pret, this.t + (c ? Math.random() * 1500 : 30 + 240 * (j++ + Math.random() * .6))); // petit terrain : un départ toutes les 4 à 5 min
    if (!this.garni) { this.garni = 1; const plus = c || grand ? 1e3 : R.A.len < 900 ? 3 : 8; /* un petit terrain n'est jamais rempli */ for (const p of c ? R.postes : [...R.postes].sort(() => Math.random() - .5)) { if (this.fixes.length >= plus) break; if (p.av || !bon(p) || !c && R.postes.filter(q => !q.av && bon(q)).length < 2 || Math.random() > (grand ? .8 : .72)) continue; if (R.postes.filter(q => q.k === p.k && !q.av && bon(q)).length <= (c && p.k < 3 ? R.postes.filter(q => q.k === p.k && bon2(q)).length * .35 : 0) + this.fl.L.filter(a => a.k === p.k && !a.champ && (a.base === R.A.id && !c || a.vers === R.A.id && a.eta)).length) continue; let k = R.A.rw.some(r => r.surf === 'H') ? p.k : 4; while (k < 4 && R.A.len < PISTE[k]) k++; if (!c && k < 4 && Math.random() < .75) k = 4; /* surtout des avions légers */ const id = TAILLE[k], a = this.T.neuf(id); a.fixe = true; a.champ = this; a.ap = R.A.id; this.installe(a, p); this.fixes.push(a); this.avions.push(a); } }
    if (c) for (const r of this.enService().dep) for (let i = 0; i < (grand ? 3 : 1); i++) { const L = this.prets(true); if (L.length) { const a = alea(L); a.rwy = r; a.go = 5 + i * 55 + Math.random() * 30; } }
  }
  ferme() { // le joueur est loin : la flotte reprend ses avions là où ils sont
    this.actif = false; const F = this.fl, A = this.R.A; for (const a of this.avions) { if (a.fixe) continue; const ph = a.phase, pret = a.pret - this.t; this.lache(a); this.rend(a); a.champ = null; a.sol = undefined; if (/arrivee|finale/.test(ph)) F.rejoint(a, A); else if (ph === 'depart') F.reprend(a, F.ap(a.vers)); else { a.lieu = A.id; F.gare(a, ph === 'parking' ? Math.max(0, pret) : /degage|atterrissage/.test(ph) ? 2400 : 30); } } this.avions = [...this.fixes]; this.R.use.clear();
  }
  installe(a, p) { const d = D[a.type]; p.av = a; a.poste = p; a.cache = false; a.phase = 'parking'; a.hdg = p.h; a.X = p.X - Math.sin(p.h * RAD) * d.nez; a.Z = p.Z + Math.cos(p.h * RAD) * d.nez; a.gs = a.vs = a.pitch = a.bank = 0; a.rwy = null; a.go = 0; a.sol = undefined; a.th = 0; this.pose(a); }
  gare(a) { const q = this.posteLibre(null, a.type); if (!q) return false; a.champ = this; a.ap = this.R.A.id; this.avions.push(a); this.installe(a, q.p); return true; }
  degage(id) { // terrain plein : un avion de décor garé hors de vue laisse sa place
    const f = this.a.f, k = TAILLE.indexOf(id), v = this.fixes.find(a => a.k === k && Math.hypot(a.x - f.x, a.y - f.y) * scaleAt(f.y) > 8000); if (!v) return null; v.poste.av = null; this.fixes.splice(this.fixes.indexOf(v), 1); this.avions.splice(this.avions.indexOf(v), 1); return this.posteLibre(null, id);
  }
  promeut(k0, k1, r) { // un avion de décor entre dans la flotte : il partira comme les autres, puis reviendra
    if (this.fl.L.length > 2800) return null; const L = this.fixes.filter(a => a.k >= k0 && a.k <= k1 && a.poste && !a.poste.perdu && a.poste.sec !== r); if (!L.length) return null; const a = alea(L), dest = a.k < 4 ? this.fl.lignes(this.R.A.id, a.type) : null; if (a.k < 4 && !dest) return null; this.fixes.splice(this.fixes.indexOf(a), 1); a.fixe = false; a.base = a.lieu = this.R.A.id; a.dest = dest; a.pret = 0; this.fl.L.push(a); return a;
  }
  prets(tous) { return this.avions.filter(a => !a.fixe && a.phase === 'parking' && !a.rwy && (tous || this.t >= a.pret)); }
  quitte(a) { a.champ = null; a.sol = undefined; this.rend(a); const i = this.avions.indexOf(a); if (i >= 0) this.avions.splice(i, 1); }
  moi() { const f = this.a.f; if (!f || this.a.phase !== 'fly') return null; const [X, Z] = this.R.loc(f.x, f.y); return { X, Z, hdg: f.d.hdg, gs: f.d.gs, sol: f.onGround, agl: f.d.agl, k: Math.max(0, ['a350', 'a320', 'falcon8x', 'tbm930', 'dr400', 'rafale'].indexOf(proche(f.s.id))), L: f.s.L, b: f.s.b, moi: true, type: f.s.id }; }

  amis() { const O = this.a.online; if (!O || !O.on || this.a.phase !== 'fly') return []; if (this.am && this.t - this.am.t < .3) return this.am.L; const L = O.sol().map(q => { const [X, Z] = this.R.loc(q.x, q.y), v = this.v3.set(0, 0, -1).applyQuaternion(q.q); return { X, Z, hdg: wrap360(Math.atan2(v.x, -v.z) * DEG), gs: Math.hypot(q.v.x, q.v.z), sol: q.sol, agl: q.agl, L: q.s.L, b: q.s.b, moi: true, ami: true, type: q.s.id }; }).filter(q => Math.hypot(q.X, q.Z) < 15000); for (const q of L) q.gare = q.sol && q.gs < .4 && this.R.postes.some(p => Math.hypot(p.cx - q.X, p.cz - q.Z) < 15); this.am = { t: this.t, L }; return L; } // avions des amis en ligne près de ce terrain
  pris(p) { return this.amis().some(q => q.sol && Math.hypot(p.cx - q.X, p.cz - q.Z) < (D[TAILLE[p.k]].b + Math.max(q.b, q.L)) / 2); }
  cede() { for (const a of this.avions.filter(a => a.phase === 'parking' && a.poste && this.pris(a.poste))) this.T.evince(this, a); } // un avion de décor laisse sa place à un ami

  // --- pistes en service
  enService() { return this.T.service(this.R.A); }
  piste(nom) { return seuil(this.R.A, nom); }
  axe(P, X, Z) { const dx = X - P.X, dz = Z - P.Z; return [dx * P.sx + dz * P.sz, dx * -P.sz + dz * P.sx]; } // le long depuis le début, écart
  libre(i, sauf, court, marge = 62) { // piste sans personne dessus ni en courte finale
    const rs = this.R.res[i]; if (rs && rs.L.size && !rs.L.has(sauf) && !(rs.tr && marge === 45)) return false; const A = this.R.A.rw[i]; const P = this.piste(A.le), t = this.bord(i, P); for (const a of [...this.avions, ...this.court(), this.moi(), ...this.amis()]) { if (!a || a === sauf || a.phase === 'parking') continue; const [u, v] = this.axe(P, a.X, a.Z), h = a.moi ? a.agl : a.alt - this.R.elev; if (Math.abs(v) < t && u > -60 && u < P.len + 60 && h < 90 && !(court && a.phase === 'decollage' && a.gs > 45)) return false; if (Math.abs(v) < 160 && h > 5 && h < 900 && a.gs > 20) { const s = Math.cos((a.hdg - P.h) * RAD), dist = s > 0 ? -u : u - P.len; if (Math.abs(s) > .8 && dist > 0 && dist < a.gs * (court ? 38 : marge)) return false; } } return true;
  }
  bord(i, P) { // demi-largeur à garder libre : un avion à l'arrêt au point d'attente n'est pas sur la piste
    const M = this.R.bords = this.R.bords || {}; if (M[i] === undefined) { let t = Math.min(P.r.w / 2, 30) + 28; if (!this.R.d.c) for (const h of this.R.arrets) if (h.rw === i) t = Math.min(t, Math.max(Math.abs(this.axe(P, h.X, h.Z)[1]) + 1, Math.min(P.r.w / 2, 25) + 6)); M[i] = t; } return M[i];
  }
  court() { // avions en finale ou en posé-décollé que la flotte conduit encore
    if (this.co && this.t - this.co.t < .3) return this.co.L; const L = [], S = this.fl.vont.get(this.R.A.id); if (S) for (const a of S) if (!a.champ && a.r && a.vers === this.R.A.id && /finale|atterrissage|decollage/.test(a.phase)) { [a.X, a.Z] = this.R.loc(a.x, a.y); L.push(a); } this.co = { t: this.t, L }; return L;
  }
  permis(a, action, autre) { const q = this.a.atc && this.a.atc.permet && this.a.atc.permet(a, action); return typeof q === 'boolean' ? q : autre(); }

  // --- départ
  depart(a) {
    const R = this.R, P = this.piste(a.rwy); if (!P) return false; const lim = a.k < 2 ? 900 : P.len * .5, L = R.acces.filter(q => q.rw === P.i).map(q => ({ q, u: P.e ? P.len - q.u : q.u })).filter(x => x.u < lim).sort((x, y) => x.u - y.u); let N = null, best = null; const p = a.poste, sortie = this.sortie(p);
    for (const x of L.slice(0, 4)) { const n = R.chemin(sortie.j, x.q.nd, undefined, P.i, false, D[a.type].b / 2); if (n) { N = n; best = x; break; } } if (!N) return false;
    a.N = N; a.sortie = sortie; const j = N[0], n1 = N[Math.min(N.length - 1, 1)]; let dx = R.X[n1] - R.X[j], dz = R.Z[n1] - R.Z[j]; for (let k = 2; Math.hypot(dx, dz) < 30 && k < N.length; k++) { dx = R.X[N[k]] - R.X[j]; dz = R.Z[N[k]] - R.Z[j]; } const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const d = D[a.type], back = d.wb + 14, K = [R.X[j] - dx * back, R.Z[j] - dz * back]; a.rec = p.k > 2 ? null : [[a.X, a.Z], ...sortie.pts, K];
    const al = this.aligne(P, best.u, R.X[best.q.nd], R.Z[best.q.nd]); a.fin = al; a.route = [...(p.k > 2 ? [[p.X, p.Z], ...sortie.pts] : [K]), ...N.map(i => [R.X[i], R.Z[i]]), ...al]; a.uDep = Math.max(best.u + 70, 40); this.occupe(N, 1); return true;
  }
  remonte(P, u) { // seul accès trop loin du seuil : on remonte la piste, demi-tour au bout
    const c = (v, d) => [P.X + P.sx * v - P.sz * d, P.Z + P.sz * v + P.sx * d], w = 7; return [c(u - 25, -w), c(90, -w), c(55, -w), c(40, 0), c(55, w), c(95, w * .6), c(140, 0), c(170, 0)];
  }
  aligne(P, u, X, Z) { const c = v => [P.X + P.sx * v, P.Z + P.sz * v]; const d = Math.hypot(X - c(u)[0], Z - c(u)[1]); return [...(d > 8 ? [c(u + Math.min(25, d * .5))] : []), c(u + 70), c(u + 95)]; }
  sortie(p) { // du poste jusqu'à la première intersection
    const R = this.R, pts = []; let i = p.nd, prev = -1, L = 0; for (let k = 0; k < 40; k++) { pts.push([R.X[i], R.Z[i]]); const v = R.adj[i].filter(q => q[0] !== prev); if (v.length !== 1 && k > 0 || !v.length || L > 220) break; L += v[0][1]; prev = i; i = v[0][0]; } return { j: i, pts };
  }
  occupe(N, s) { const U = this.R.use; for (let i = 0; i + 1 < N.length; i++) { const k = N[i] + '-' + N[i + 1]; U.set(k, Math.max(0, (U.get(k) || 0) + s)); } }
  roule(a, pts, fin) { a.voie = new Voie(pts, a.k > 2 ? 7 : 10.5, fin); a.s = 0; a.stops = []; const R = this.R, H = a.N ? R.arretsDe(a.N) : []; for (const h of H) { const [s, d] = a.voie.pres(h.X, h.Z); if (d < 25) a.stops.push({ s: Math.max(0, s - 2), h, ok: false }); } if (a.phase !== 'atterrissage' && a.rwy) { const P = this.piste(a.rwy); if (!a.stops.some(x => x.h.rw === P.i && x.s > a.voie.L - 700)) for (let s = Math.max(0, a.voie.L - 700); s < a.voie.L; s += 5) { const p = a.voie.en(s); if (Math.abs(this.axe(P, p[0], p[1])[1]) < P.r.w / 2 + 62) { a.stops.push({ s: Math.max(0, s - 4), h: { rw: P.i, ref: '' }, ok: false }); break; } } } a.stops.sort((x, y) => x.s - y.s); }

  detourne(a, but) { // autre chemin en route : vers un autre poste (but), ou pour ne pas venir en face du joueur
    if (!a.N || !a.voie || a.res || a.attend || !/^(roulage|attente|degage)$/.test(a.phase)) return false; const R = this.R, v = a.voie, N = a.N, p = but || a.but, sort = a.phase === 'degage'; if (a.stops.some(x => x.s > a.s - 15 && x.s < a.s + 45) || !sort && !a.fin) return false;
    let i = 0, s = 0; for (; i < N.length; i++) { s = v.pres(R.X[N[i]], R.Z[N[i]], s)[0]; if (s > a.s + 30) break; } if (i >= N.length - 1) return false; const [x, z] = v.en(s - 6), [X, Z] = v.en(s), M = R.chemin(N[i], sort ? p.nd : N[N.length - 1], Math.atan2(X - x, -(Z - z)) * DEG, sort ? undefined : this.pisteDe(a.rwy), false, D[a.type].b / 2); if (!M) return false;
    const face = L => { let n = 0; const S = this.oJ; if (S) for (let k = 0; k + 1 < L.length; k++) if (S.has(L[k + 1] + '-' + L[k])) n++; return n; }; if (!but && face(M) >= face(N.slice(i))) return false;
    this.occupe(N, -1); a.N = [...N.slice(0, i), ...M]; this.occupe(a.N, 1); if (but) { if (a.but) a.but.res = null; a.but = but; but.res = a; }
    const nez = v.en(a.s), pts = [v.en(Math.max(0, a.s - 40)), v.en(Math.max(0, a.s - 20)), nez, v.en(a.s + 12), ...M.map(k => [R.X[k], R.Z[k]]), ...(sort ? [[p.X - Math.sin(p.h * RAD) * 30, p.Z + Math.cos(p.h * RAD) * 30], [p.X, p.Z]] : a.fin)].filter((q, k, L) => !sort || k < 4 || k >= L.length - 2 || Math.hypot(q[0] - p.X, q[1] - p.Z) > 24); this.roule(a, pts, 0); a.s = a.voie.pres(...nez, 0, 90)[0]; a.stops = a.stops.filter(x => x.s > a.s + 5); return true;
  }
  ecarte() { // avions qui rentrent vers un poste au bord du trajet du joueur : un autre poste
    for (const a of this.avions) if (a.but && this.libres && this.libres.has(a.but) && a.N) { const q = this.posteLibre(null, a.type); if (!q) continue; if (a.phase === 'degage') this.detourne(a, q.p); else if (/arrivee|finale/.test(a.phase)) { const N = this.R.chemin(a.N[0], q.p.nd, a.P.h, a.P.i, false, D[a.type].b / 2); if (N) { a.but.res = null; a.but = q.p; q.p.res = a; a.N = N; } } }
  }

  // --- arrivée
  couloir(x, y, but, sauf) { // postes où un avion garé mordrait sur la ligne verte du joueur
    const q = this.route(this.R.A, x, y, but), L = new Set(), me = this.a.f.s; if (!q) return L; const lim = me.b / 2 + 1.5;
    for (const p of this.R.postes) { if (p === sauf || p.etroit || p.nd < 0) continue; const [s] = q.v.pres(p.cx, p.cz), [X, Z] = q.v.en(s), r = p.h * RAD, d = D[TAILLE[p.k]], u = Math.abs((X - p.cx) * Math.sin(r) - (Z - p.cz) * Math.cos(r)), v = Math.abs((X - p.cx) * Math.cos(r) + (Z - p.cz) * Math.sin(r)); if (u < d.L / 2 + lim * .6 && v < 2 + lim || v < d.b / 2 + lim * .6 && u < 2 + lim) L.add(p); }
    // passage réel : l'avion du joueur suit la ligne, train principal en retrait, contre la silhouette de chaque avion garé
    const g = D[me.id] || D.tbm930, V = q.v, pr = this.R.postes.filter(p => p !== sauf && !p.etroit && p.nd >= 0 && !L.has(p)); let [mx, mz] = V.en(0), ok = false; for (let s = 6; s <= V.L; s += 6) { const [nx, nz] = V.en(s), dx = nx - mx, dz = nz - mz, l = Math.hypot(dx, dz) || 1, e = g.nez + g.roues; if (l >= e) ok = true; if (!ok) continue; mx = nx - dx / l * e; mz = nz - dz / l * e; const h = Math.atan2(dx, -dz) * DEG, cx = nx - dx / l * g.nez, cz = nz - dz / l * g.nez; let J = null; for (const p of pr) { const d = D[TAILLE[p.k]]; if (L.has(p) || Math.hypot(p.cx - cx, p.cz - cz) > (me.b + d.b) / 2 + 12) continue; J = J || forme(cx, cz, h, me.L, me.b); if (ecart(J, forme(p.cx, p.cz, p.h, d.L, d.b)) < 3.6) L.add(p); } }
    return L;
  }
  posteLibre(ap, type) { const R = this.R, sur = type || '', k = Math.max(0, TAILLE.indexOf(type === 'rafale' ? 'tbm930' : proche(type))), V = R.postes.filter(p => !p.av && !p.res && !p.perdu && p.nd >= 0 && !p.etroit && p.k <= k && !(sur && (p.non.includes(sur) || p.non.includes(sur + ':>'))) && !this.pris(p) && !(this.libres && this.libres.has(p)) && !(this.a.poste && this.a.poste.p === p)), L = V.filter(p => p.k === k), p = L.length ? alea(L) : V[0]; if (!p) return null; const [x, y] = R.merc(p.X, p.Z); return { nom: p.nom, x, y, hdg: p.h, p }; }
  prend(a) { // avion de la flotte établi en finale : poste et sortie de piste réservés ; rend faux si le terrain est plein
    const R = this.R, P = this.piste(a.rwy2), id = a.type; if (!P) return false; const lib = R.acces.filter(x => x.rw === P.i).map(x => ({ x, u: P.e ? P.len - x.u : x.u })), need = P.dec + (id === 'dr400' ? 350 : id === 'tbm930' ? 600 : 1450), choix = [...lib.filter(x => x.u > need).sort((a, b) => a.u - b.u).slice(0, 5), ...lib.filter(x => x.u > need * .6 && x.u <= need).sort((a, b) => b.u - a.u).slice(0, 2)], reste = lib.filter(x => x.u > need * .6 && !choix.includes(x)).sort((a, b) => a.u - b.u); let N = null, ex = null, q = null;
    for (let k = 0; k < 6 && !N; k++) { q = this.posteLibre(null, id) || this.degage(id); if (!q) return false; for (const x of choix) { N = R.chemin(x.x.nd, q.p.nd, P.h, P.i, false, D[id].b / 2); if (N) { ex = x; break; } } if (!N) for (const x of [...choix, ...reste]) { N = R.chemin(x.x.nd, q.p.nd, undefined, P.i, false, D[id].b / 2); if (N) { ex = x; break; } } if (!N) q.p.perdu = 1; } if (!N) return false;
    q.p.res = a; a.but = q.p; a.N = N; a.rwy = a.rwy2; a.ap = R.A.id; a.P = P; a.ex = ex.u; a.champ = this; a.poste = null; a.remise = 0; a.frein = 0; [a.X, a.Z] = R.loc(a.x, a.y); a.u = this.axe(P, a.X, a.Z)[0]; a.sol = a.da = undefined; a.passe = this.T.fr; this.avions.push(a); return true;
  }
  finale(a, dt) {
    const P = a.P, d = D[a.type]; a.u += a.gs * dt; const rest = P.dec + 330 - a.u, nm = rest / NM; a.gs += clamp(lerp(d.vref, d.vref * 1.35, smooth(3, 8, nm)) - a.gs, -.8 * dt, .8 * dt); if (nm < 6) a.train = Math.min(1, a.train + dt / 8); if (nm < 4) a.phase = 'finale'; const elev = P.t.elev; let h = rest > 260 ? rest * Math.tan(3 * RAD) : 0; const fl = 13.6; if (rest <= 260) h = Math.max(0, fl * (clamp(rest, 0, 260) / 260) ** 1.6);
    a.X = P.X + P.sx * a.u; a.Z = P.Z + P.sz * a.u; a.hdg = P.h; a.vs = -a.gs * Math.tan(3 * RAD) * (rest > 260 ? 1 : .3); a.pitch += clamp(lerp(3, 5.5, smooth(300, 40, rest)) - a.pitch, -2 * dt, 2 * dt); a.bank += clamp(Math.sin(this.t * .5 + a.f0 * 6) * .8 * smooth(0, 800, rest) - a.bank, -dt, dt); if (a.da === undefined) a.da = clamp(a.alt - elev - h - d.bas, -6, 6); a.da *= Math.exp(-dt * .4); a.alt = elev + h + d.bas + a.da; a.roulis = 0; // petit écart repris en douceur quand la flotte passe l'avion
    if (dt && rest < 1500 && rest > 600 && !this.libre(P.i, a, true)) { a.phase = 'depart'; a.remise = 1; a.hdg = P.h; a.vz = 0; a.P = P; this.lache(a); return; } if (rest <= 0) { a.phase = 'atterrissage';  }
  }
  lache(a) { if (a.but) a.but.res = null; a.but = null; a.N = null; }
  deroule(a, dt) { // roulage à l'atterrissage puis sortie de piste
    const P = a.P, d = D[a.type], R = this.R, reste = a.ex - 70 - a.u; a.pitch = Math.max(0, a.pitch - dt * 1.6); a.vs = 0; const v = 11, dec = clamp((a.gs ** 2 - v * v) / (2 * Math.max(10, reste)), .15, 3.2); a.gs = Math.max(v, a.gs - dec * dt); a.u += a.gs * dt; a.X = P.X + P.sx * a.u; a.Z = P.Z + P.sz * a.u; a.hdg = P.h; a.vy = undefined; a.frein = 1;
    if (a.u >= a.ex - 72) { const c = u => [P.X + P.sx * u, P.Z + P.sz * u], p = a.but, no = a.u + d.nez; this.occupe(a.N, 1); this.roule(a, [c(no), c(Math.max(no + 6, a.ex - 25)), ...a.N.map(i => [R.X[i], R.Z[i]]), [p.X - Math.sin(p.h * RAD) * 30, p.Z + Math.cos(p.h * RAD) * 30], [p.X, p.Z]].filter((q, i, L) => i < 2 || i >= L.length - 2 || Math.hypot(q[0] - p.X, q[1] - p.Z) > 24), 0); a.stops = a.stops.filter(x => x.h.rw !== P.i || x.s > 400); a.phase = 'degage'; a.frein = 0; }
  }

  // --- mouvement au sol
  avance(a, dt, arr) { // le nez suit la ligne, le train principal suit le nez
    const v = a.voie, d = D[a.type]; let vt = v.en(a.s)[2]; const st = a.stops && a.stops.find(x => !x.ok && x.s >= a.s - 3); a.attend = null;
    if (st) { const r = st.s - a.s; const ali = a.rwy && this.pisteDe(a.rwy) === st.h.rw && a.phase !== 'degage' && !a.stops.some(x => x.s > st.s + 60 && x.h.rw === st.h.rw); // la même piste peut être traversée avant d'y revenir pour décoller
      const Q0 = this.R.res[st.h.rw], suit = !ali && r >= 45 && r < 500 && (a.bl && a.bl.veut === st.h.rw || r < 160 && Q0 && Q0.tr && Q0.L.size); if (r < 45 || suit) a.w0 = a.w0 ?? this.t; else a.w0 = undefined; // toute la file traverse d'un coup, comme en vrai
      const deja = ali && this.R.res[st.h.rw] && [...this.R.res[st.h.rw].L].some(o => o !== a && o.phase === 'aligne'); if (r < 130 && !deja && this.permis(a, ali ? 'aligner' : 'traverser', () => this.libre(st.h.rw, a, false, ali ? 95 : 45) && !(ali && this.avions.some(o => o !== a && o.veut === st.h.rw && this.t - o.w0 > 25)))) { if (r < 60) { st.ok = true; a.veut = a.w0 = undefined; const Q = this.R.res[st.h.rw] = this.R.res[st.h.rw] || { L: new Set() }; if (!Q.L.size) Q.tr = !ali; Q.L.add(a); a.res = { i: st.h.rw, s: st.s }; if (ali) a.phase = 'aligne'; } } else vt = Math.min(vt, r < 1.5 ? 0 : Math.sqrt(2 * .5 * Math.max(0, r - 1))); if (!st.ok) a.veut = !ali && (r < 45 || suit) ? st.h.rw : undefined; if (r < 3) a.attend = st.h; }
    if (a.res && a.phase !== 'aligne') { const P = this.piste(this.R.A.rw[a.res.i].le); if (a.s > a.res.s + 60 && Math.abs(this.axe(P, a.X, a.Z)[1]) > Math.min(P.r.w / 2, 30) + d.L * .6 || a.s > a.res.s + 500) this.rend(a); }
    if (this.t > (a.vu || 0)) { a.vu = this.t + .3; a.bl = this.bouche(a); a.cj = this.croiseJ(a); } if (a.cj !== null && a.cj !== undefined) vt = Math.min(vt, a.cj < 3 ? 0 : Math.sqrt(2 * .5 * a.cj)); if (a.bl) { vt = 0; a.bt = (a.bt || 0) + dt; if (a.bt > 25) { a.bt = 0; if (this.noeud(a)) a.pas = this.t + 25; if (a.bl.moi && a.bl.gs < .3 && !this.attendJ() && (a.bm = (a.bm || 0) + 25) >= 50) { a.bm = 0; a.pas = a.pasJ = this.t + 40; } } } else a.bt = 0; vt = Math.max(vt, a.attend || a.bl || a.cj < 3 ? 0 : a.s < v.L - 1 ? .8 : 0);
    a.gs += clamp(vt - a.gs, -(a.bl ? 1.6 : .9) * dt, .45 * dt); a.gs = Math.max(0, a.gs); a.s = Math.min(v.L, a.s + a.gs * dt); const [nx, nzz] = v.en(a.s); this.suit(a, nx, nzz, d); a.vs = 0; a.pitch = 0; return a.s >= v.L - .4;
  }
  rend(a) { if (a.res && this.R.res[a.res.i]) this.R.res[a.res.i].L.delete(a); a.res = null; }
  suit(a, nx, nzz, d) { const h = a.hdg * RAD; let mx = a.X - Math.sin(h) * d.roues, mz = a.Z + Math.cos(h) * d.roues; const dx = nx - mx, dz = nzz - mz, l = Math.hypot(dx, dz) || 1; mx = nx - dx / l * d.wb; mz = nzz - dz / l * d.wb; a.hdg = wrap360(a.hdg + clamp(wrap180(Math.atan2(dx, -dz) * DEG - a.hdg), -4, 4)); a.X = mx + dx / l * d.roues; a.Z = mz + dz / l * d.roues; }
  pousse(a) { // un autre repoussage en cours se croiserait avec celui-ci : on attend qu'il soit parti
    for (const o of this.avions) { if (o === a || o.phase !== 'repoussage' || !o.voie || Math.hypot(o.X - a.X, o.Z - a.Z) > 260) continue; const r = (D[a.type].b + D[o.type].b) / 2 + 12; for (let q = 0; q <= a.voie.L; q += 8) { const [x, z] = a.voie.en(q); for (let u = 0; u <= o.voie.L; u += 8) { const [X, Z] = o.voie.en(u); if (Math.hypot(x - X, z - Z) < r) return true; } } } return false;
  }
  passeJ(a) { return this.t < (a.pasJ || 0) && (a.fant || this.a.f.d.gs < .5); } // dépassement d'un joueur arrêté trop longtemps : on s'arrête dès qu'il repart
  attendJ() { // le joueur attend normalement, à un arrêt avant une piste ou sur la piste : on fait la queue derrière lui
    const c = this.a.atc, H = this.a.hub, r = H && H.r && H.r.R === this.R ? H.r : null, me = this.moi(); if (this.aJ > 480 || !me) return false;
    return !!(c && c.vol && /^(attente|aligne)$/.test(c.ph)) || !!(r && r.arrets.some(h => h.s > r.s - 20 && h.s < r.s + 60)) || this.R.A.rw.some(q => { const P = this.piste(q.le), [u, v] = this.axe(P, me.X, me.Z); return Math.abs(v) < P.r.w / 2 + 20 && u > -60 && u < P.len + 60; });
  }
  noeud(a) { let o = a.bl, k = 0; while (o && o !== a && k++ < 12) o = o.bl; return o === a; } // chacun attend l'autre
  recule(a, dt) { const v = a.voie, d = D[a.type]; if (a.bl && a.bl.type && !a.bl.moi) { a.bt = (a.bt || 0) + dt; if (a.bt > 30) { a.bt = 0; if (this.noeud(a)) a.pas = this.t + 25; } } else a.bt = 0; const vt = Math.min(1.9, v.en(a.s)[2]); if (this.t > (a.vu || 0)) { a.vu = this.t + .4; a.bl = this.bouche(a, 1) || this.croiseJ(a) !== null; if (a.bl && a.bl.moi && this.aJ > 25) a.pasJ = this.t + 40; } a.gs += clamp((a.bl ? 0 : Math.max(vt, .3)) - a.gs, -.8 * dt, .3 * dt); a.s = Math.min(v.L, a.s + a.gs * dt); const [mx, mz] = v.en(a.s), h = a.hdg * RAD; const nx = a.X + Math.sin(h) * d.nez, nzz = a.Z - Math.cos(h) * d.nez, dx = nx - mx, dz = nzz - mz, l = Math.hypot(dx, dz) || 1; a.hdg = wrap360(Math.atan2(dx, -dz) * DEG); a.X = mx + dx / l * d.roues; a.Z = mz + dz / l * d.roues; return a.s >= v.L - .3; }
  bouche(a, arriere) { // un avion gêne-t-il sur les prochains mètres ?
    const pas = this.t < (a.pas || 0), v = a.voie, d = D[a.type], me = this.passeJ(a) || this.a.hub && !this.a.hub.push && this.a.hub.auPoste && this.a.f.onGround && this.a.hub.auPoste() ? null : this.moi(), dist = 28 + a.gs * a.gs / 1.4, P = []; for (let s = 6; s <= dist + 26; s += 9) if (a.s + s < v.L + 30) P.push(v.en(a.s + s + (arriere ? d.wb * .4 : d.L * .1)));
    for (const o of [...this.avions, me, ...this.amis().filter(q => !q.gare)]) { if (!o || o === a || pas && !o.moi || o.phase === 'parking' || !o.moi && (o.alt - this.R.elev > 60 || o.phase === 'decollage')) continue; if (o.moi && !o.sol) continue; const od = o.moi ? { L: o.L, b: o.b } : D[o.type]; if (Math.hypot(o.X - a.X, o.Z - a.Z) > dist + 95) continue; const h = o.hdg * RAD, sx = Math.sin(h), cz = -Math.cos(h); for (const e of [-.36, 0, .36]) { const X = o.X + sx * od.L * e, Z = o.Z + cz * od.L * e, r = (e ? 9 : od.b * .42) + d.b * .36; for (const p of P) if ((p[0] - X) ** 2 + (p[1] - Z) ** 2 < r * r) { const de = Math.cos(a.hdg * RAD) * -(o.Z - a.Z) + Math.sin(a.hdg * RAD) * (o.X - a.X); if (arriere ? de < 0 : de > 0) return o; } } } return null;
  }
  joueurVa() { // trajet prévu du joueur au sol, points tous les 10 m : ligne verte, sinon droit devant ; rien au-delà de 30 m s'il est arrêté depuis 10 s
    if (this.tJ === this.t) return this.vJ; const me = this.moi(), H = this.a.hub; this.aJ = me && me.gs < .3 ? (this.aJ || 0) + Math.max(0, this.t - (this.tJ ?? this.t)) : 0; this.tJ = this.t; this.vJ = null; if (!me || !me.sol || H && H.push || me.gs > 25) return null;
    const r = H && H.r && H.r.R === this.R ? H.r : null, L = this.aJ > 10 ? 30 : r ? 600 : 30 + me.gs * 8, P = [], h = me.hdg * RAD; for (let q = 0; q <= L; q += 10) { if (r) { if (r.s + q > r.v.L) break; const [x, z] = r.v.en(r.s + q); P.push(x, z); } else P.push(me.X + Math.sin(h) * q, me.Z - Math.cos(h) * q); }
    return this.vJ = { P, me, b: me.b, L: me.L, gs: Math.max(5, me.gs) };
  }
  croiseJ(a, avant) { // distance avant de céder le passage au joueur, ou null si la voie est libre, déjà engagée ou dégagée à temps. avant : avant un repoussage
    const J = this.joueurVa(); if (!J || this.aJ > 20 || a.res || this.passeJ(a) || avant && this.aJ > 10) return null; const v = a.voie, d = D[a.type], P = J.P, n = P.length; let R0 = ((d.b + J.b) / 2 + 4) ** 2; if (Math.hypot(a.X - J.me.X, a.Z - J.me.Z) > 900) return null;
    const pres = s => { const [x, z] = v.en(s); let b = R0, k = -1; for (let i = 0; i < n; i += 2) { const q = (P[i] - x) ** 2 + (P[i + 1] - z) ** 2; if (q < b) { b = q; k = i; } } return k < 0 ? -1 : k * 5; }; // k * 5 : distance le long du trajet du joueur
    const loin = Math.min(v.L, a.s + 90 + a.gs * a.gs); let s = a.s, q = -1; for (; s <= loin; s += 8) if ((q = pres(s)) >= 0) break; if (s === a.s && !avant) { R0 *= .3; for (q = -1; s <= loin; s += 8) if ((q = pres(s)) >= 0) break; if (s === a.s) return null; } if (q < 0) return null; // déjà tout près du trajet : seul compte l'endroit où les voies se rejoignent
    const s0 = s, q0 = q; let mini = q, vide = 0, s1 = s; for (s += 12; s <= Math.min(v.L, s0 + 900) && vide < 3; s += 12) { const k = pres(s); if (k < 0) vide++; else { vide = 0; s1 = s; mini = Math.min(mini, k); } }
    const u = Math.max(0, q0 - 5), meme = (([x, z], [X, Z]) => { const i = Math.min(n - 4, Math.round(u / 10) * 2); return i >= 0 && (X - x) * (P[i + 2] - P[i]) + (Z - z) * (P[i + 3] - P[i + 1]) > 0; })(v.en(s0), v.en(s0 + 20));
    const tj = Math.max(0, mini - J.L) / J.gs, ta = ((meme ? Math.min(s1, s0 + 60) : s1) - a.s + d.L) / 6; return tj > ta + 8 ? null : Math.max(0, s0 - a.s - 8);
  }
  aCeder() { // avion que le joueur doit laisser passer ou suivre : { a, s : point sur la ligne verte, cote, suit }, sinon null
    if (this.tC !== undefined && this.t >= this.tC && this.t - this.tC < .4) return this.vC; this.tC = this.t; this.vC = null; const J = this.joueurVa(), H = this.a.hub, r = H && H.r && H.r.R === this.R ? H.r : null; if (!J || !r) return null; const me = J.me, h = me.hdg * RAD, v0 = Math.max(4, me.gs); let best = null;
    for (const a of this.avions) {
      if (a.phase === 'parking' || a.haut > 10 || !a.voie || !/^(roulage|attente|degage|repoussage)$/.test(a.phase)) continue; const D0 = Math.hypot(a.X - me.X, a.Z - me.Z); if (D0 > 190) continue; const d = D[a.type], cote = wrap180(Math.atan2(a.X - me.X, -(a.Z - me.Z)) * DEG - me.hdg); if (Math.abs(cote) > 115) continue;
      const mv = !a.attend && !(a.cj < 60) && !(a.bl && a.bl.moi), v = mv ? Math.max(a.gs, a.gs > .5 ? 4 : 0) : a.gs, R0 = (d.b + me.b) * .42 + 4, ca = a.hdg * RAD, meme = Math.cos(ca - h) > .7; // il cède déjà : rien à dire, sauf s'il est au milieu du chemin
      for (let t = 1; t < 16; t++) { const q = Math.min(r.v.L, r.s + 6 + v0 * t), [x, z] = r.v.en(q), [X, Z] = v ? a.voie.en(a.s + v * t - d.nez * .5) : [a.X, a.Z]; if (Math.hypot(x - X, z - Z) > R0) continue; if (!best || q < best.s) best = { a, s: q, cote, suit: meme && Math.abs(cote) < 40 && a.phase !== 'repoussage' }; break; }
    }
    return this.vC = best;
  }
  pisteDe(nom) { const P = this.piste(nom); return P ? P.i : -1; }

  etape(a, dt) {
    const d = D[a.type], R = this.R;
    switch (a.phase) {
      case 'parking': if (a.rwy && (a.go -= dt) < 0) { if (!a.N && !this.depart(a)) { a.poste.sec = a.rwy; this.R.prox.dep[a.rwy] = 2; a.pret = this.t + 900; a.rwy = null; a.go = 0; return; } if (!this.permis(a, 'repousser', () => true)) { a.go = 6; return; } a.circ = undefined; a.vers = this.fl.destine(a); this.fl.range(this.fl.vont, a.vers, a); a.de = R.A.id; if (a.rec) { const h = a.hdg * RAD, m = [a.X - Math.sin(h) * d.roues, a.Z + Math.cos(h) * d.roues], b = d.wb + 26, pts = [m, ...a.rec.slice(1).filter(q => (q[0] - m[0]) * -Math.sin(h) + (q[1] - m[1]) * Math.cos(h) > 6 || 0)]; if (pts.length < 2) pts.push([m[0] - Math.sin(h) * b, m[1] + Math.cos(h) * b]); a.voie = new Voie(pts, 1.9, 0); a.s = 0; a.vu = 0; if (this.bouche(a, 1) || this.croiseJ(a, 1) !== null || this.pousse(a)) { a.go = 8; return; } a.phase = 'repoussage'; } else { this.roule(a, a.route, 0); a.phase = 'roulage'; } if (a.poste) { a.poste.av = null; a.quitte = a.poste; } } break;
      case 'repoussage': if (this.recule(a, dt)) { a.gs = 0; a.tr = (a.tr || 0) + dt; if (a.tr > 14 && this.permis(a, 'rouler', () => true)) { const h = a.hdg * RAD, n = [a.X + Math.sin(h) * d.nez, a.Z - Math.cos(h) * d.nez], [, ...rest] = a.route; let k = 0; while (k < rest.length - 3 && (rest[k][0] - n[0]) * Math.sin(h) - (rest[k][1] - n[1]) * Math.cos(h) < 4 && Math.hypot(rest[k][0] - n[0], rest[k][1] - n[1]) < 45) k++; this.roule(a, [n, ...rest.slice(k)], 0); a.phase = 'roulage'; } } break;
      case 'roulage': case 'attente': case 'aligne': { const fin = this.avance(a, dt); if (a.phase !== 'aligne') a.phase = a.attend ? 'attente' : 'roulage'; if (fin) { const P = this.piste(a.rwy); if (!this.surPiste(a, P)) { a.phase = 'aligne'; } if (this.permis(a, 'decoller', () => this.libre(P.i, a, true)) && (a.tr2 = (a.tr2 || 0) + dt) > 4) { a.phase = 'decollage'; a.P = P; const [u] = this.axe(P, a.X, a.Z); a.u = u; a.e0 = this.axe(P, a.X, a.Z)[1]; a.vz = 0; this.occupe(a.N, -1); a.N = null; } } break; }
      case 'decollage': case 'depart': this.vole(a, dt); break;
      case 'arrivee': case 'finale': this.finale(a, dt); break;
      case 'atterrissage': this.deroule(a, dt); break;
      case 'degage': if (this.avance(a, dt)) { a.gs = 0; a.phase = 'parking'; const p = a.but; p.res = null; p.av = a; a.poste = p; a.but = null; this.occupe(a.N, -1); a.N = null; a.rwy = null; a.go = 0; a.lieu = R.A.id; this.fl.range(this.fl.sont, a.lieu, a); a.eta = null; a.pret = this.t + (a.dest ? 1000 + Math.random() * 1300 : 1500 + Math.random() * 4500); } break;
    }
  }
  surPiste(a, P) { return P && Math.abs(this.axe(P, a.X, a.Z)[1]) < 30; }
  vole(a, dt) { // accélération, rotation, montée dans l'axe
    const P = a.P, d = D[a.type], lourd = a.type === 'a350'; const acc = a.remise ? 1.2 : { a350: 1.9, a320: 2.1, falcon8x: 2.6, tbm930: 2.4, dr400: 1.5 }[a.type], vmax = d.vr * (a.type === 'dr400' ? 1.25 : 1.28); a.gs = Math.min(vmax, a.gs + acc * dt * (a.vz > 1 ? .45 : 1)); const elev = P.t.elev;
    if (a.gs > d.vr || a.remise) { const vz = { a350: 11, a320: 13, falcon8x: 16, tbm930: 8, dr400: 3.6 }[a.type]; a.pitch = Math.min(a.pitch + 2.6 * dt, d.jet ? 14 : 8); if (a.pitch > 6 || !d.jet && a.pitch > 4) a.vz = Math.min(vz, (a.vz || 0) + 2.4 * dt); }
    a.vs = a.vz || 0; const sol = !a.vz && !a.remise; if (sol) { a.e0 = (a.e0 || 0) * Math.exp(-dt * .6); a.u += a.gs * dt; a.X = P.X + P.sx * a.u - P.sz * a.e0; a.Z = P.Z + P.sz * a.u + P.sx * a.e0; a.hdg = P.h; }
    else { a.phase = 'depart'; if (a.res && a.alt - elev > 25) this.rend(a); if (a.alt - elev > 45) a.train = Math.max(0, a.train - dt / 8); { const e = a.vire === undefined ? 0 : wrap180(a.vire - a.hdg); a.bank += clamp(clamp(e * 1.5, -25, 25) - a.bank, -4 * dt, 4 * dt); if (e) a.hdg = wrap360(a.hdg + 9.81 * Math.tan(a.bank * RAD) / Math.max(a.gs, 30) * dt / RAD); } const h = a.hdg * RAD, c = Math.sqrt(Math.max(1, a.gs * a.gs - a.vs * a.vs)); a.X += Math.sin(h) * c * dt; a.Z -= Math.cos(h) * c * dt; a.alt += a.vs * dt; }
    if (!sol && a.alt - elev > (a.type === 'dr400' ? 170 : 500)) { [a.x, a.y] = this.R.merc(a.X, a.Z); this.quitte(a); a.remise = 0; a.vire = undefined; this.fl.reprend(a, this.fl.ap(a.vers), P.t.elev); } // la flotte poursuit la route
  }
  pose(a) { // coordonnées communes et altitude au sol
    [a.x, a.y] = this.R.merc(a.X, a.Z); const vol = a.phase === 'arrivee' || a.phase === 'finale' || a.phase === 'depart'; if (!vol) { if (a.gs > .05 || this.t > (a.th || 0)) { a.th = this.t + 2 + Math.random() * 2; a.sol = this.pres ? this.a.terrain.height(a.x, a.y) : this.R.elev; } a.alt = (a.sol ?? this.R.elev) + D[a.type].bas; } else a.sol = undefined;
    a.haut = vol ? a.alt - this.R.elev : 0;
  }
  update(dt, run) { // passe : avion déjà avancé par la flotte à cette image ; dt : temps simulé ; un terrain lointain avance par pas plus longs
    const f = this.a.f; this.dist = f ? Math.hypot(f.x - this.R.A.x, f.y - this.R.A.y) * scaleAt(this.R.A.y) : 0; this.pres = this.dist < 13000; if (run) { const vol = q => /arrivee|finale|depart|decollage|atterrissage/.test(q.phase), lot = this.pres ? null : new Set(this.avions.filter(q => !vol(q))); if (lot) for (const q of [...this.avions]) if (!lot.has(q) && !q.fixe && q.champ === this && q.passe !== this.T.fr) this.etape(q, dt); // terrain lointain : les avions en vol, parfois proches du joueur, avancent à chaque image
      this.reste += dt; if (this.reste >= (this.pres ? 0 : .1)) { const n = Math.max(1, Math.ceil(this.reste / .1)), h = this.reste / n; this.reste = 0; for (let i = 0; i < n; i++) for (const q of [...this.avions]) if (!q.fixe && !(lot && !lot.has(q)) && q.champ === this && q.passe !== this.T.fr) this.etape(q, h); this.cadence(n * h); } }
    const fr = this.T.fr, hr = this.a.hub && this.a.hub.r, NJ = hr && hr.R === this.R && hr.N || null; if (NJ !== (this.NJ || null)) { if (this.NJ) this.occupe(this.NJ, -1); this.NJ = NJ; this.oJ = null; if (NJ) { this.occupe(NJ, 1); this.oJ = new Set(NJ.slice(1).map((n, i) => NJ[i] + '-' + n)); for (const a of this.avions) if (a.phase !== 'parking') this.detourne(a); } } if (fr % 60 === 0 && this.amis().length) this.cede(); for (const q of this.avions) if (q.phase !== 'parking' || (fr + q.num) % 30 === 0) this.pose(q);
  }
  cadence(dt) { // rythme des départs ; les arrivées viennent de la flotte
    const R = this.R; if ((this.ca = (this.ca || 0) - dt) > 0) return; const pas = 2; this.ca = pas; const g = !!ROLES[R.A.id], c = R.d.c, X = R.prox; for (const r of this.enService().dep) { X.dep[r] = (X.dep[r] ?? 40 + Math.random() * 60) - pas; if (X.dep[r] < 0) { X.dep[r] = (g ? 72 : c ? 80 : R.postes.length > 12 ? 110 : 200) * (.8 + Math.random() * .5); const Q = this.avions.filter(a => a.rwy === r && /repouss|roul|attente|aligne/.test(a.phase)).length; if (Q < (g ? 7 : c ? 5 : 3)) { const L = this.prets().filter(a => this.fl.vfr(a) && a.poste.sec !== r); const a = L.length ? alea(L) : (c ? this.promeut(0, 1, r) : null) || (!g && this.fl.jour() ? this.promeut(4, 4, r) : null); if (a) { a.rwy = r; a.go = 1; } } } }
  }

  // --- guidage demandé par le contrôle ou le joueur
  oublis(V, H, rwy) { // pistes coupées par le trajet sans point d'attente sur la carte : arrêt ajouté à 35 m du bord
    const R = this.R, L = [], S = H.map(h => [V.pres(h.X, h.Z)[0], h.rw]); for (const r of R.A.rw) {
      const P = this.piste(r.le), w = (r.w || 30) / 2, E = []; let dans = true; for (let s = 0; s < V.L; s += 5) { const [x, z] = V.en(s), [u, v] = this.axe(P, x, z), on = u > 0 && u < P.len && Math.abs(v) < w; if (on && !dans) E.push([s, u]); dans = on; }
      if (r.le === rwy || r.he === rwy) E.pop(); // la dernière entrée est l'alignement
      for (const [s] of E) { if (S.some(([q, i]) => i === P.i && q < s + 5 && q > s - 400)) continue; let q = s; while (q > 0) { const [x, z] = V.en(q); if (Math.abs(this.axe(P, x, z)[1]) > w + 35) break; q -= 3; } if (q <= 0) continue; const [x, y] = R.merc(...V.en(q)); L.push({ nom: '', rwy: r.le + '/' + r.he, x, y, croise: true }); }
    } return L;
  }
  degagement(X, Z, nd, demi) { // encore sur la piste après l'atterrissage : la sortie devant l'avion qui donne le roulage le plus court, sans traverser d'autre piste si possible
    const f = this.a.f, R = this.R; if (!f || !f.d.hdg && f.d.hdg !== 0) return null; let S = null;
    for (const frein of [2.4, 4.5]) if (!S) for (const rw of R.A.rw) for (const nom of [rw.le, rw.he]) { const P = this.piste(nom); if (!P) continue; const [u, v] = this.axe(P, X, Z); if (u < 0 || u > P.len || Math.abs(v) > (rw.w || 30) / 2 + 4 || Math.abs(wrap180(P.h - f.d.hdg)) > 30) continue; const mini = f.d.gs * f.d.gs / frein + 40;
      for (const q of R.acces) { if (q.rw !== P.i) continue; const du = (P.e ? P.len - q.u : q.u) - u; if (du < mini) continue; const N = R.chemin(q.nd, nd, P.h, undefined, false, demi); if (!N) continue; let c = du + R.arretsDe(N).length * 1500; for (let i = 1; i < N.length; i++) c += Math.hypot(R.X[N[i]] - R.X[N[i - 1]], R.Z[N[i]] - R.Z[N[i - 1]]); if (!S || c < S.c) { const k = u + Math.max(du * .5, du - 40); S = { c, N, pts: [[P.X + P.sx * k, P.Z + P.sz * k]] }; } } }
    return S;
  }
  route(ap, x, y, but) { // but : { rwy } ou { poste } ; rend les points Mercator, les noms des voies et les arrêts
    const R = this.R; const [X, Z] = R.loc(x, y), f = this.a.f, cap = f && Math.hypot(f.x - x, f.y - y) < 30 ? f.d.hdg : undefined, a = R.proche(X, Z, cap), e = f && f.s ? f.s.b / 2 : 0; let N = null, fin = [], debut = [];
    if (but.rwy) {
      const P = this.piste(but.rwy); if (!P) return null; const k = this.a.f && this.a.f.s.ligne, T = R.acces.filter(q => q.rw === P.i).map(q => ({ q, u: P.e ? P.len - q.u : q.u })).sort((p, q) => p.u - q.u), pres = o => o.u < (k ? 900 : P.len * .5), entre = o => { fin = this.aligne(P, o.u, R.X[o.q.nd], R.Z[o.q.nd]); };
      for (const o of T.filter(pres).slice(0, 5)) { N = R.chemin(a, o.q.nd, cap, P.i, false, e) || R.chemin(a, o.q.nd, undefined, P.i, false, e); if (N) { entre(o); break; } }
      if (!N) for (const o of T.slice(0, 5)) { N = R.chemin(a, o.q.nd, cap, P.i, true, e); if (N) { if (pres(o)) entre(o); else fin = this.remonte(P, o.u); break; } }
    }
    else { const p = but.poste.p || R.postes.find(q => q.nom === (but.poste.nom || but.poste)); if (!p) return null; const S = this.degagement(X, Z, p.nd, e); if (S) { N = S.N; debut = S.pts; } else N = R.chemin(a, p.nd, cap, undefined, false, e) || R.chemin(a, p.nd, undefined, undefined, false, e) || R.chemin(a, p.nd, cap, undefined, true, e); fin = [[p.X, p.Z]]; }
    if (!N) return null; const V = new Voie([[X, Z], ...debut, ...N.map(i => [R.X[i], R.Z[i]]), ...fin], 10), pts = []; for (let i = 0; i < V.n; i += 2) pts.push(R.merc(V.X[i], V.Z[i])); pts.push(R.merc(V.X[V.n - 1], V.Z[V.n - 1])); const voies = []; let nom = null; for (let i = 0; i + 1 < N.length; i++) { const e = R.adj[N[i]].find(q => q[0] === N[i + 1]), r = e && R.d.r[e[2]]; if (r && r !== nom) { nom = r; voies.push({ nom: r, s: V.pres(R.X[N[i]], R.Z[N[i]], voies.length ? voies[voies.length - 1].s : 0)[0] }); } } return { v: V, N, voies, pts, noms: R.noms(N), arrets: R.arretsDe(N).map(h => { const [hx, hy] = R.merc(h.X, h.Z), r = R.A.rw[h.rw]; return { nom: h.ref || '', rwy: r.le + '/' + r.he, x: hx, y: hy }; }).concat(this.oublis(V, R.arretsDe(N), but.rwy)).map(h => ({ ...h, s: V.pres(...R.loc(h.x, h.y))[0] })).sort((a, b) => a.s - b.s).map((h, i, L) => ({ ...h, croise: h.croise || !(but.rwy && h.rwy.split('/').includes(but.rwy) && !L.slice(i + 1).some(q => q.rwy === h.rwy)) })).filter((h, i, L) => !(h.croise && L.slice(0, i).some(q => !q.croise))) }; // après le point d'attente de la piste de départ, plus d'arrêt : une bande en herbe la longe parfois
  }
}

const moitie = t => { const i = t.image, c = document.createElement('canvas'); c.width = i.width >> 1; c.height = i.height >> 1; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true; }; // livrées en demi-taille, sauf en qualité haute : 17 Mo de moins chacune
export class Trafic {
  constructor(app) {
    this.a = app; this.avions = []; this.proches = []; this.champs = new Map(); this.C = null; this.cache = new Map(); this.enCours = new Map(); this.crea = null; this.g = new THREE.Group(); app.world.add(this.g); this.meshes = new Map(); this.n = 0; this.t = 0; this.fr = 0; this.on = app.set.trafic !== false; this.sun = app.terrain.uni; this.flotte = new Flotte(this, D); this.neuve = true; this.partage = new Partage(this, { TAILLE, D, LIV, nom: id => PLANES[id].short });
    this.shade = new THREE.ShaderMaterial({ uniforms: app.terrain.uni, side: THREE.DoubleSide, ...SHADE, vertexShader: `uniform float uCurve; uniform vec3 uSun; varying float vD; void main(){ vec4 o = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.); vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); float h = max(w.y - (o.y - BAS), 0.); w.xz -= uSun.xz / max(uSun.y, .16) * h; w.y = o.y - BAS + .1; vec2 d = w.xz - cameraPosition.xz; vD = length(d); w.y -= dot(d,d) * uCurve; vec4 v = viewMatrix * w; v.xyz *= .994; gl_Position = vD > 3200. ? vec4(2., 2., 2., 1.) : projectionMatrix * v; }`, fragmentShader: SHADEF });
  }
  get suivi() { return this.partage.role === 'suit'; } // les avions viennent de l'appareil d'un ami
  foyers() { // points autour desquels le trafic doit être fin : moi, et mes amis si c'est moi qui simule pour eux
    const f = this.a.f, L = f ? [f] : []; if (this.partage.role === 'chef') for (const q of this.partage.volent()) if (q.pos) L.push(q.pos); return L; }
  get R() { return this.C && this.C.R; } // terrain principal, celui du joueur
  degagements() { return this.dg = this.dg || fetch('data/degagements.json').then(r => r.ok ? r.json() : {}).catch(() => { this.dg = null; return {}; }); }
  donnees(A) { // réseau d'un terrain, préparé par étapes ; ceux qui le demandent en même temps attendent le même
    const r = this.cache.get(A.id); if (r) return Promise.resolve(r); if (r === false) return Promise.resolve(false); let p = this.enCours.get(A.id); if (!p) { this.cache.set(A.id, null); this.enCours.set(A.id, p = this.charge(A).then(r => { this.cache.set(A.id, r); this.enCours.delete(A.id); return r; })); } return p;
  }
  async charge(A) { try { const q = await fetch(`data/aero/${A.id}.json`); if (!q.ok) return false; const r = new Reseau(A, await q.json(), (await this.degagements())[A.id]); await etale(r.bati()); return r; } catch (e) { setTimeout(() => this.cache.delete(A.id), 15000); return false; } }

  // --- modèles
  async modele(id) {
    const M = this.meshes.get(id); if (M !== undefined) return M; this.meshes.set(id, null);
    try {
      const j = await (await fetch(`assets/trafic/${id}.json`)).json(), rs = await fetch(`assets/trafic/${id}.bin.gz`), b = await new Response(rs.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), geo = j.parts.map(p => { if (!p) return null; const g = new THREE.BufferGeometry(), P = new Uint16Array(b, p.p, p.n * 4), F = new Float32Array(p.n * 3); for (let i = 0; i < p.n; i++) for (let k = 0; k < 3; k++) F[i * 3 + k] = p.lo[k] + P[i * 4 + k] / 65535 * p.sz[k]; g.setAttribute('position', new THREE.BufferAttribute(F, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, p.nr, p.n * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(b, p.uv, p.n * 2), 2, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, p.ix, p.i), 1)); return g; });
      const [b0, b1, g0, g1] = geo, T = Math.max(...j.parts[1].sz), b2 = reduit(b1, T / 60), b3 = reduit(b1, T / 26), load = new THREE.TextureLoader(), max = 96, inst = (g, m) => { const q = new THREE.InstancedMesh(g, m, max); q.count = 0; q.frustumCulled = false; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.g.add(q); return q; }, o = { liv: {} };
      let m0; for (const l of LIV[id]) { const t = load.load(`assets/trafic/${id}-${l}.webp`, this.a.tel || this.a.set.quality < 2 ? moitie : undefined); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; const m = brumer(new THREE.MeshStandardMaterial({ map: t, roughness: .42, metalness: .05, side: THREE.DoubleSide }), this.a.terrain.uni); m0 = m0 || m; const m2 = brumer(new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }), this.a.terrain.uni); o.liv[l] = [inst(b0, m), inst(b1, m), inst(b2, m2), inst(b3, m2)]; } if (g0) o.train = [inst(g0, m0), inst(g1, m0)];
      const sm = this.shade.clone(); sm.uniforms = this.a.terrain.uni; sm.defines = { BAS: D[id].bas.toFixed(3) }; o.ombre = inst(b1, sm); o.ombre.renderOrder = 3; o.ombre2 = inst(b3, sm); o.ombre2.renderOrder = 3; this.meshes.set(id, o); return o;
    } catch (e) { console.warn('trafic', id, e.message); return null; }
  }

  // --- avions
  neuf(id) {
    const liv = alea(LIV[id]), k = TAILLE.indexOf(id), c = k < 2 && CIE[liv], num = 100 + Math.floor(Math.random() * 8900), let4 = () => 'F-' + (k > 2 ? alea(['G', 'H', 'B']) : 'H') + [0, 0, 0].map(() => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]).join('');
    let cs = c ? c[1] + ' ' + num : let4(), ind = c ? c[0] + num : ''; if (this.noms.has(cs)) return this.neuf(id); this.noms.add(cs); const a = { id: 'T' + ++this.n, num: this.n, f0: Math.random(), cs, ind, type: id, nomType: PLANES[id].short, liv, k, b: D[id].b, X: 0, Z: 0, x: 0, y: 0, alt: 0, hdg: 0, pitch: 0, bank: 0, gs: 0, vs: 0, haut: 0, train: 1, phase: 'parking', champ: null, ap: null, rwy: null, de: null, vers: null }; return a;
  }
  parallele(A, n) { // petit terrain : la piste parallèle si les parkings ne rejoignent pas celle-ci
    const R = this.cache.get(A.id); if (!R || R.d.c || A.rw.length < 2) return n; if (R.par2 && R.par2.has(n)) return R.par2.get(n); const P = seuil(A, n), va = q => q && R.acces.some(a => a.rw === q.i && (q.e ? q.len - a.u : a.u) < q.len * .5); let m = n; if (P && !va(P)) for (const r of A.rw) for (const k of [r.le, r.he]) { const q = seuil(A, k); if (m === n && Math.abs(wrap180(q.h - P.h)) < 25 && va(q)) m = k; } (R.par2 = R.par2 || new Map()).set(n, m); return m;
  }
  service(A) { // pistes en service d'un aérodrome
    const q = this.a.atc && this.a.atc.pistes && this.a.atc.pistes(A.id); if (q && q.arr && q.arr.length && q.dep && q.dep.length) return { arr: [...q.arr], dep: [...q.dep] };
    const w = this.a.wx.w, face = n => Math.cos(((parseInt(n) || 0) * 10 - w[0]) * RAD) * w[1]; const ro = ROLES[A.id]; if (ro) return face(ro[1].arr[0]) > 5 ? ro[1] : ro[0];
    const L = A.rw.filter(r => r.surf === 'H').sort((a, b) => b.len - a.len)[0] || A.rw[0], n = face(L.he) > face(L.le) ? L.he : L.le; return { arr: [n], dep: [n] };
  }
  champ(id) { const c = this.champs.get(id); return c && c.actif ? c : null; }
  interrompt(a, cap) { // le contrôleur sort un avion de la finale, faute d'espacement : montée en virant vers le cap donné
    if (this.suivi) return this.partage.remise(a, cap);
    const c = a.champ; if (!c || !c.avions.includes(a) || !/arrivee|finale/.test(a.phase)) return false; c.lache(a); a.phase = 'depart'; a.remise = 1; a.vire = cap; a.vz = 0; a.eta = null; return true;
  }
  accueille(a) { // la flotte présente un avion en finale au terrain animé
    const c = this.champ(a.vers); if (!c || a.tours > 0 && a.circ || a.s < a.fin || a.r.L - a.s < (a.circ ? 1100 : 2600) || !a.gli || Math.abs(a.ec) > .6 || a.touche) return; if (c.prend(a)) return; if (!a.dest && a.vers === a.base) { a.touche = 1; return; } // terrain plein : déroutement, visible comme un vrai
    const F = this.flotte, L = (a.dest || LIGNES).filter(id => id !== a.vers), B = F.ap(a.base !== a.vers && !this.champ(a.base) ? a.base : alea(L)); a.phase = 'route'; a.rwy = null; a.niv2 = Math.max(a.alt, F.niveau(a, F.ap(a.vers), B)); a.tour = null; F.reprend(a, B, F.ap(a.vers).elev, true);
  }
  gareVu(a) { const c = this.champ(a.lieu); if (c && this.foyers().every(f => Math.hypot(f.x - a.x, f.y - a.y) * scaleAt(f.y) > 9000)) c.gare(a); return !!c; }

  // --- terrains animés
  terrain() {
    const f = this.a.f, L = this.a.apv.near || []; let b = null, d = 1e12; for (const A of L) { const q = ((A.x - f.x) ** 2 + (A.y - f.y) ** 2) * scaleAt(f.y) ** 2 / (A.size === 2 ? 5 : A.size === 1 ? 1.6 : 1); if (q < d && (A.rw.some(r => r.surf === 'H') || q < 9e6 && this.champ(A.id))) { d = q; b = A; } } // piste en herbe : seulement tout près, si la carte connaît ses parkings
    return b && Math.sqrt(d) < 14000 && f.d.agl < 4500 ? b : null;
  }
  vide() { this.vp = null; this.avions = []; this.proches = []; this.champs.clear(); for (const R of this.cache.values()) if (R) { R.res = {}; R.use.clear(); for (const p of R.postes) p.av = p.res = null; } this.C = null; this.flotte.L = []; this.crea = null; this.neuve = true; }
  debut() { this.neuve = false; this.noms = new Set(); this.vieux = 99; const g = this.flotte.cree(); if (typeof requestAnimationFrame === 'undefined') { while (!g.next().done); return; } // la flotte entre en scène d'un coup, une fois prête
    const c = this.crea = {}; c.p = etale(g, () => this.crea === c).then(() => { if (this.crea === c) this.crea = null; });
  }
  async ouvre(A) { // anime un terrain
    if (this.neuve) this.debut(); if (this.crea) return; let c = this.champs.get(A.id); if (c && (c.actif || c.att)) return; const F = this.flotte.L; if (!c) { this.champs.set(A.id, { att: 1 }); const R = await this.donnees(A); if (this.flotte.L !== F) return; if (!R) { if (R === null) this.champs.delete(A.id); else this.champs.set(A.id, { att: 1, sans: 1 }); return; } this.champs.set(A.id, c = new Champ(this, R)); } c.ouvre(); if (!this.C) this.C = c; this.liste();
  }
  veille(dt) { // réveille les terrains avant qu'ils soient en vue, les endort bien après
    const f = this.a.f, s = scaleAt(f.y), P = this.terrain(), G = this.foyers(), dist = A => { let d = 1e12; for (const q of G) d = Math.min(d, Math.hypot(A.x - q.x, A.y - q.y) * s); return d; }; const veut = new Set(P ? [P] : []); if (!this.gros) this.gros = LIGNES.map(id => this.flotte.par(id)).filter(Boolean); for (const A of this.gros) if (dist(A) < 36000) veut.add(A);
    if (f.d.agl < 4500) for (const A of this.a.apv.near || []) if (dist(A) < (A.rw.some(r => r.surf === 'H') ? 10500 : 6000)) veut.add(A); for (const q of G.slice(1)) if (q.h - q.gnd < 4500) for (const A of this.a.aps) { if (Math.abs(A.x - q.x) > 2e4 || Math.abs(A.y - q.y) > 2e4) continue; const d = Math.hypot(A.x - q.x, A.y - q.y) * s; if (d < (A.rw.some(r => r.surf === 'H') ? 10500 : 6000)) veut.add(A); } for (const A of veut) this.ouvre(A);
    for (const c of this.champs.values()) { if (!c.actif) continue; const A = c.R.A, g = this.gros.includes(A); if (veut.has(A) || dist(A) < (g ? 46000 : 16000)) c.loin = 0; else if ((c.loin += dt) > 330) { c.ferme(); if (this.C === c) this.C = null; } } // 330 s : rien ne change si le joueur rembobine cinq minutes
    const c = P && this.champ(P.id); if (c) this.C = c; else if (!P && this.C && (dist(this.C.R.A) > 19000 || f.d.agl > 5500)) this.C = null;
  }
  liste() { this.vieux = 0; const f = this.a.f, L = this.avions = [], Q = this.proches = []; for (const a of this.flotte.L) if (!a.cache) { L.push(a); if (a.champ || !f || Math.abs(a.x - f.x) + Math.abs(a.y - f.y) < 1.6e5) Q.push(a); } for (const c of this.champs.values()) if (c.actif) for (const a of c.fixes) { L.push(a); Q.push(a); } const q = new Set(Q); for (const a of this.avant || []) if (!q.has(a)) a.dc = 1e9; this.avant = Q; for (const a of Q) if (a.vueM !== 1) { a.vueM = 1; this.modele(a.type); } }
  update(dt, run) {
    const a = this.a; let ts = a.ts || 1; this.on = a.set.trafic !== false; this.fr++; if (a.flat && a.fr % 40 === 7) { const A = this.terrain(); if (A && (!a.flat.aire || a.flat.aire.R.A !== A) && this.aa !== A) { this.aa = A; this.donnees(A).then(R => { if (this.aa === A) { this.aa = null; if (R) a.flat.poseAire(R); else if (R === false) this.aa = A; } }); } }
    const sv = this.partage.tour(); if (this.partage.role === 'chef') ts = 1; /* temps accéléré chez le chef : les avions des autres gardent leur vitesse */ if (sv && this.on) { this.t += dt * ts; if (this.fr % 40 === 1) this.principal(); this.partage.avance(dt); this.dessine(); return; } if (sv === null && this.on) { this.dessine(); return; } if (this.partage.role === 'chef') run = true; // la pause du chef n'arrête pas les avions des autres
    if (!this.on) { if (!this.neuve || this.C) { this.vide(); this.dessine(); } return; } if (this.neuve) { this.debut(); this.fr = 0; } if (this.crea) { this.fr = 0; this.dessine(); return; } if (this.fr % 40 === 1 || !this.fr) this.veille(run ? 40 * dt * ts : 0);
    if (run) { const h = dt * ts; this.t += h; this.flotte.update(h); } for (const c of this.champs.values()) if (c.actif) c.update(dt * ts, run); if (++this.vieux > 7 || ts > 2) this.liste(); this.partage.envoie(); this.dessine();
  }
  principal() { // chez un invité : le réseau de voies du terrain où il se trouve, sans avion à lui
    const A = this.terrain(); if (!A) { this.C = null; return; } if (this.C && this.C.R.A === A || this.vp === A.id) return; const p = this.partage; this.vp = A.id; this.donnees(A).then(R => { this.vp = null; if (!R || !this.suivi) return; for (const q of R.postes) q.res = q.av = null; R.res = {}; R.use.clear(); const c = new Champ(this, R); c.actif = true; c.fixes = []; this.champs.set(A.id, c); this.C = c; });
  }
  saute(t) { if (this.suivi) return; if (!this.on || this.neuve || this.crea) return; for (const c of this.champs.values()) if (c.actif) c.ferme(); this.C = null; this.flotte.saute(t); this.liste(); } // avance dans la croisière d'un vol de ligne

  // --- affichage
  leger() { // de 1 à 0,55 : l'appareil peine, les avions passent plus tôt au modèle simple et les avions garés au loin ne sont plus dessinés ; ceux en vol le sont toujours
    const i = this.a.img, v = i && i.vol && !this.a.q.has('test') && this.a.phase === 'fly' ? clamp(1 - (i.vol - .02) / .03, .55, 1) : 1; this.lg = this.lg ?? 1; if (Math.abs(v - this.lg) > .12) this.lg += clamp(v - this.lg, -.002, .0004); return this.lg;
  }
  dessine() {
    const app = this.a; for (const o of this.meshes.values()) if (o) { for (const l in o.liv) o.liv[l].forEach(m => m.n = 0); if (o.train) o.train.forEach(m => m.n = 0); o.ombre.n = o.ombre2.n = 0; }
    {
      const f = app.f, sc = scaleAt(f.y), c = app.cam.position, M = this.mm = this.mm || new THREE.Matrix4(), Q = this.qq = this.qq || new THREE.Quaternion(), E = this.ee = this.ee || new THREE.Euler(0, 0, 0, 'YXZ'), P = this.pp = this.pp || new THREE.Vector3(), S = this.ss = this.ss || new THREE.Vector3(1, 1, 1), leg = this.leger(), cap = Math.round(([40, 80, 130][app.set.quality] || 80) * leg); for (const a of this.proches) { a.wx = (a.x - f.x) * sc; a.wz = -(a.y - f.y) * sc; a.dc = Math.hypot(a.wx - c.x, a.alt - c.y, a.wz - c.z); }
      const loin = a => { const b = D[a.type].b; return a.haut > 40 ? b * 460 : (b < 20 ? 2500 : 6500) * leg; }, cle = a => a.phase === 'parking' ? a.dc : a.dc * .3, L = this.proches.filter(a => !a.cache && a.dc < loin(a)).sort((x, y) => cle(x) - cle(y)).slice(0, cap); // ceux qui bougent d'abord : un avion en vol ne doit jamais céder sa place à un avion garé
      for (const a of L) { const o = this.meshes.get(a.type); if (!o || !dedans(app, a.wx, a.alt, a.wz, Math.max(D[a.type].b, D[a.type].L) * .8 + 10 + a.dc * .02)) continue; const b = D[a.type].b, l = a.dc < b * 5 * leg ? 0 : a.dc < b * 13 * leg ? 1 : a.dc < b * 38 * leg ? 2 : 3; E.set(a.pitch * RAD, -a.hdg * RAD, -a.bank * RAD); Q.setFromEuler(E); P.set(a.wx, a.alt - ((a.wx - c.x) ** 2 + (a.wz - c.z) ** 2) * app.terrain.uni.uCurve.value, a.wz); M.compose(P, Q, S); const add = m => { if (m.n < 96) m.setMatrixAt(m.n++, M); }; add(o.liv[a.liv][l]); if (a.train > .5 && o.train && l < 3) add(o.train[l ? 1 : 0]); if (a.haut < 60 && a.dc < 3000 && !/arrivee|finale|depart|route/.test(a.phase)) { P.y = a.alt; M.compose(P, Q, S); add(l < 2 ? o.ombre : o.ombre2); } }
      if (app.phase === 'fly' && !app.over) for (const a of L) if (a.dc < 260) this.choc(a, D[a.type]);
    }
    for (const o of this.meshes.values()) if (o) { const all = [...Object.values(o.liv).flat(), ...(o.train || []), o.ombre, o.ombre2]; for (const m of all) { m.count = m.n || 0; m.visible = m.count > 0; if (m.count) envoie(m); } }
  }
  choc(a, d) { // collision entre avions ; fant : celui qui a dû passer à travers le joueur arrêté trop longtemps ne compte plus, jusqu'à ce qu'il se soit éloigné
    const f = this.a.f, s = f.s; if (f.crashed || f.freeze || f.time < 3 || this.a.paused || Math.abs(f.pos.y - a.alt) > 7) return;
    const pres = Math.min(9, ecart(forme(0, 0, f.d.hdg, s.L, s.b), forme(a.wx, a.wz, a.hdg, d.L, d.b))); if (a.pasJ > this.t && (f.d.gs < .5 || pres > 2.6)) a.fant = pres < 9; else if (pres >= 9) a.fant = false; if (pres < 2.6 && !a.fant) { if (f.d.gs > 1.5 || a.gs > 1.5) f.crash('Collision avec un autre avion : ' + a.cs); return; }
  }

  // --- demandes du contrôle ou du joueur, au terrain principal
  evince(c, a) { // retire un avion garé et le confie à la flotte, ou à un autre poste
    if (this.suivi) return this.partage.chasse(a);
    c.lache(a); a.poste.av = null; c.avions.splice(c.avions.indexOf(a), 1); const i = c.fixes.indexOf(a); if (i >= 0) return c.fixes.splice(i, 1); a.champ = null; a.sol = undefined; a.lieu = c.R.A.id; this.flotte.gare(a, 1800);
  }
  reserve(P) { // le joueur s'installe à ce poste : l'avion qui s'y trouvait déjà s'en va, comme ceux qui gêneraient la sortie
    const c = P && this.champ(P.A.id); if (!c) return; c.libres = c.couloir(P.x, P.y, { rwy: this.a.hub.pisteDepart() }, P.p); for (const a of c.avions.filter(a => a.phase === 'parking' && (a.poste === P.p || c.libres.has(a.poste)))) this.evince(c, a); if (this.suivi) return; c.ecarte(); this.liste();
  }
  passage(P) { // arrivée : les avions garés trop près du trajet libèrent la voie, sauf ceux que le joueur voit de près
    const c = this.champ(P.A.id), f = this.a.f; if (!c) return; c.libres = c.couloir(f.x, f.y, { poste: P }, P.p); for (const a of c.avions.filter(a => a.phase === 'parking' && c.libres.has(a.poste) && Math.hypot(a.x - f.x, a.y - f.y) * scaleAt(f.y) > 130)) this.evince(c, a); if (this.suivi) return; c.ecarte(); this.liste();
  }
  posteJoueur(A, id) { // place d'arrivée du joueur : si tout est pris, l'avion garé le plus loin de lui libère la sienne
    const c = this.champ(A.id), q = this.posteLibre(A, id); if (q || !c) return q; const f = this.a.f, k = Math.max(0, TAILLE.indexOf(id === 'rafale' ? 'tbm930' : proche(id))), d = a => Math.hypot(a.x - f.x, a.y - f.y) * scaleAt(f.y), a = c.avions.filter(a => a.phase === 'parking' && a.poste && a.poste.nd >= 0 && !a.poste.etroit && !a.poste.perdu && a.poste.k <= k && !a.poste.non.includes(id) && !a.poste.non.includes(id + ':>') && d(a) > 250).sort((a, b) => b.poste.k - a.poste.k || d(b) - d(a))[0]; if (!a) return null;
    const p = a.poste, [x, y] = c.R.merc(p.X, p.Z); this.evince(c, a); if (!this.suivi) this.liste(); return { nom: p.nom, x, y, hdg: p.h, p, A };
  }
  posteLibre(ap, type) { const c = ap ? this.champ(ap.id || ap) : this.C; return c ? c.posteLibre(null, type) : null; }
  route(ap, x, y, but) { const c = this.champ(ap.id || ap); return c ? c.route(ap, x, y, but) : null; }
  sortie(p) { return this.C.sortie(p); }
  piste(nom) { return this.C ? this.C.piste(nom) : null; }
  enService() { return this.C.enService(); }
}
