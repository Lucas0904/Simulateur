// Flotte : tous les avions du trafic, simulés en permanence du départ à l'arrivée, même loin du joueur.
// Près d'un aérodrome animé, trafic.js prend le relais (parkings, roulage, piste, finale) ; ailleurs l'avion suit ici sa route, son altitude et sa vitesse.
// Un avion n'est jamais créé ni retiré en cours de vol : il change seulement de responsable, avec la même identité, au même endroit.
import { antilles } from './antilles.js';
import { RAD, DEG, NM, clamp, lerp, smooth, wrap180, wrap360, scaleAt, lonToX, latToY } from './geo.js';
import { publie } from './circuits.js';

// aéroports étrangers : simples extrémités de lignes, coordonnées arrondies, une seule piste fictive
const HORS = [['EGLL', 'Londres', 51.47, -.46, 90], ['EHAM', 'Amsterdam', 52.31, 4.76, 60], ['EBBR', 'Bruxelles', 50.9, 4.48, 70], ['EDDF', 'Francfort', 50.03, 8.56, 70], ['EDDM', 'Munich', 48.35, 11.79, 80], ['EDDB', 'Berlin', 52.36, 13.5, 70], ['LSGG', 'Genève', 46.24, 6.11, 45], ['LIMC', 'Milan', 45.63, 8.72, 170], ['LIRF', 'Rome', 41.8, 12.24, 160], ['LEBL', 'Barcelone', 41.3, 2.08, 65], ['LEMD', 'Madrid', 40.47, -3.56, 140], ['LPPT', 'Lisbonne', 38.77, -9.13, 25], ['EKCH', 'Copenhague', 55.62, 12.66, 40], ['EIDW', 'Dublin', 53.42, -6.27, 100], ['LFMX', 'Alger', 36.69, 3.21, 90], ['GMMN', 'Casablanca', 33.37, -7.59, 170], ['LTFM', 'Istanbul', 41.26, 28.74, 170], ['HECA', 'Le Caire', 30.12, 31.41, 50], ['LGAV', 'Athènes', 37.94, 23.94, 30]].map(([id, city, lat, lon, h]) => ({ id: id === 'LFMX' ? 'DAAG' : id, city, name: city, lat, lon, x: lonToX(lon), y: latToY(lat), elev: 0, hors: true, h }));
for (const A of HORS) { const n = q => String(Math.round(wrap360(q) / 10) || 36).padStart(2, '0'), s = scaleAt(A.y), dx = Math.sin(A.h * RAD) * 1500 / s, dy = Math.cos(A.h * RAD) * 1500 / s; A.rw = [{ ap: A, le: n(A.h), he: n(A.h + 180), x0: A.x - dx, y0: A.y - dy, x1: A.x + dx, y1: A.y + dy, len: 3000, hdg: A.h, w: 45, surf: 'H', e0: 0, e1: 0, d0: 0, d1: 0 }]; }
export const LIGNES = ['LFPG', 'LFPO', 'LFMN', 'LFBO', 'LFML', 'LFLL', 'LFBD', 'LFRS', 'LFMT', 'LFRB', 'LFSB', 'LFMP', 'LFBZ', 'LFKJ', 'LFKB', 'LFKC', 'LFKF', 'LFBP', 'LFTH', 'LFLC', 'LFRN', 'LFBT', 'LFQQ', 'LFST'];
// lignes : base, type, nombre d'avions, destinations (une base répétée revient plus souvent)
const EUR = 'EGLL EHAM EBBR EDDF EDDM EDDB LSGG LIMC LIRF LEBL LEMD LPPT EKCH EIDW'.split(' '), PROV = 'LFMN LFBO LFML LFLL LFBD LFRS LFMT LFRB LFSB LFBZ LFKJ LFBP LFRN'.split(' '), CORSE = ['LFKJ', 'LFKB', 'LFKC', 'LFKF'];
const LIGNE = [['LFPG', 'a320', 235, [...EUR, ...EUR, ...PROV, 'DAAG']], ['LFPG', 'a350', 84, ['LTFM', 'HECA', 'GMMN', 'LGAV', 'LPPT', 'LEMD']], ['LFPO', 'a320', 125, ['LFMN', 'LFMN', 'LFBO', 'LFBO', 'LFML', 'LFTH', 'LFMP', 'LFLC', 'LFBT', ...PROV, ...CORSE, 'LEBL', 'LEMD', 'LPPT', 'LIRF', 'LIMC', 'GMMN', 'DAAG']], ['LFMN', 'a320', 60, ['EGLL', 'LSGG', 'LFLL', 'LFBO', 'EDDF', 'LEBL', 'LFQQ', 'LFRS', 'LFKJ', 'EHAM', 'LIRF', 'EIDW', 'EKCH', 'LEMD', 'EDDM']], ['LFLL', 'a320', 80, ['LFMN', 'LFBO', 'LFBD', 'LFRS', 'EGLL', 'LEBL', 'EDDF', 'LIRF', 'LFQQ', 'LFKJ', 'LEMD', 'LPPT', 'EHAM', 'DAAG', 'LFRN']], ['LFML', 'a320', 60, ['LFKJ', 'LFKB', 'EGLL', 'LEMD', 'LFRS', 'LFQQ', 'DAAG', 'LFBD', 'EDDM', 'EBBR', 'LIRF', 'GMMN', 'DAAG']], ['LFBO', 'a320', 60, ['EGLL', 'LEMD', 'LFLL', 'LFMN', 'LFRS', 'EHAM', 'LFKJ', 'LFQQ', 'EDDM', 'LPPT', 'EBBR', 'GMMN']], ['LFBD', 'a320', 46, ['LFLL', 'LFMN', 'EGLL', 'LSGG', 'LFML', 'LFQQ', 'EHAM', 'LEMD', 'EIDW', 'EDDM']], ['LFSB', 'a320', 52, ['LEBL', 'LFMN', 'EGLL', 'LFKJ', 'LFBD', 'EDDB', 'EHAM', 'LEMD', 'LPPT', 'LFBO']], ['LFRS', 'a320', 26, ['LFMN', 'LFLL', 'LFML', 'LEBL', 'LFKJ', 'EGLL', 'LEMD', 'LSGG']], ['LFQQ', 'a320', 22, ['LFMN', 'LFBO', 'LFKB', 'LFML', 'LFBD', 'LFKJ', 'LEBL']], ['LFMT', 'a320', 16, ['EGLL', 'EHAM', 'LFRS', 'GMMN', 'LFQQ']], ['LFRN', 'a320', 10, ['LFLL', 'LFML', 'LFBO', 'EHAM']], ['LFKJ', 'a320', 14, ['LFML', 'LFLL', 'EBBR', 'EGLL']], ['LFST', 'a320', 5, ['LFMN', 'LFBO', 'LFBD', 'EHAM']], ['LFRB', 'a320', 6, ['LFLL', 'LFML', 'EGLL']],
  ['LFPB', 'falcon8x', 44, ['LFMN', 'LFMD', 'LSGG', 'EGLL', 'LFBO', 'LFLL', 'LFBD', 'LIMC', 'EDDM']], ['LFMN', 'falcon8x', 14, ['LSGG', 'EGLL', 'LIRF', 'LEBL', 'EDDF']], ['LFLL', 'falcon8x', 8, ['LFMN', 'EGLL', 'LIMC']], ['LFPB', 'tbm930', 24, ['LFBT', 'LFBO', 'LFLC', 'LFRN', 'LFMT', 'LFRB', 'LFST']], ['LFLL', 'tbm930', 12, ['LFBD', 'LFLC', 'LFMT', 'LFRN', 'LSGG']], ['LFBO', 'tbm930', 14, ['LFBT', 'LFBD', 'LFMT', 'LFRS']],
  // survols : la France traversée en croisière, sans escale
  ['EGLL', 'a320', 42, ['LEBL', 'LIRF', 'LIMC', 'LGAV', 'LEMD', 'LPPT', 'LSGG']], ['EHAM', 'a320', 32, ['LEBL', 'LEMD', 'LPPT', 'GMMN']], ['EBBR', 'a320', 20, ['LEBL', 'LEMD', 'LPPT', 'GMMN']], ['EDDF', 'a320', 28, ['LEBL', 'LEMD', 'LPPT', 'GMMN']], ['EIDW', 'a320', 24, ['LIRF', 'LIMC', 'LEBL', 'LGAV']], ['LSGG', 'a320', 24, ['EGLL', 'LEBL', 'LEMD', 'LPPT', 'EHAM']], ['EGLL', 'a350', 22, ['LTFM', 'HECA', 'DAAG', 'LIRF']], ['LEMD', 'a350', 20, ['EDDM', 'EHAM', 'EKCH', 'EDDF']],
  // Antilles : liaisons entre îles, et gros-porteurs de Paris
  ['TFFR', 'a320', 5, ['TFFF', 'TFFF', 'TNCM', 'TBPB', 'TLPL']], ['TFFF', 'a320', 4, ['TFFR', 'TFFR', 'TNCM', 'TBPB']], ['TNCM', 'a320', 4, ['TFFR', 'TAPA', 'TBPB', 'TKPK']], ['TBPB', 'a320', 5, ['TAPA', 'TLPL', 'TGPY', 'TFFF', 'TVSA']], ['TFFR', 'tbm930', 8, ['TFFJ', 'TFFG', 'TDPD', 'TFFM', 'TFFS', 'TFFA', 'TFFF']], ['TFFF', 'tbm930', 5, ['TDPD', 'TLPC', 'TVSA', 'TFFR']], ['TNCM', 'tbm930', 8, ['TFFJ', 'TFFJ', 'TNCS', 'TQPF', 'TKPN', 'TNCE']], ['TBPB', 'tbm930', 6, ['TVSB', 'TVSM', 'TVSC', 'TGPY', 'TLPC']], ['TAPA', 'tbm930', 4, ['TAPB', 'TRPG', 'TKPK', 'TDCF']], ['LFPO', 'a350', 8, ['TFFR', 'TFFF']], ['LFPG', 'a350', 4, ['TFFR', 'TNCM', 'TFFF']]];

// postes utilisables par un A320 sur les plans des aérodromes : un vol ne part pas vers un terrain plein ; 0 : aucun poste relié aux pistes
const PLACES = { LFPG: 116, LFPO: 38, LFMN: 12, LFBO: 25, LFML: 25, LFLL: 41, LFBD: 24, LFRS: 8, LFMT: 11, LFRB: 3, LFSB: 40, LFMP: 0, LFBZ: 0, LFKJ: 14, LFKB: 1, LFKC: 0, LFKF: 6, LFBP: 6, LFTH: 0, LFLC: 13, LFRN: 9, LFBT: 6, LFQQ: 11, LFST: 3, TFFR: 8, TFFF: 7, TNCM: 7, TBPB: 8, TAPA: 6, TLPL: 5, TKPK: 4, TVSA: 3, TGPY: 3 };

export const PERF = { // croisière (m/s, m), taux de montée au départ et en altitude (m/s), rayon de virage (m), longueur de finale (NM), approche
  a350: { vc: 250, z: 11600, vz: 11, vh: 5, r: 4600, fin: 13, vi: 128, acc: 1.9 }, a320: { vc: 232, z: 11000, vz: 13, vh: 5.5, r: 4200, fin: 12.5, vi: 125, acc: 2.1 }, falcon8x: { vc: 240, z: 12200, vz: 16, vh: 8, r: 4200, fin: 12, vi: 122, acc: 2.6 }, tbm930: { vc: 158, z: 8000, vz: 8, vh: 6, r: 2600, fin: 8, vi: 82, acc: 2.4 }, dr400: { vc: 58, z: 700, vz: 3.6, vh: 2.5, r: 620, fin: 2.6, vi: 50, acc: 1.5 },
};

// extrémité de piste en mètres locaux (X est, Z sud) autour du terrain
export function seuil(A, nom) {
  const s = scaleAt(A.y); for (let i = 0; i < A.rw.length; i++) { const r = A.rw[i], e = r.le === nom ? 0 : r.he === nom ? 1 : -1; if (e < 0) continue; const h = e ? (r.hdg + 180) % 360 : r.hdg, x = e ? r.x1 : r.x0, y = e ? r.y1 : r.y0, dec = e ? r.d1 : r.d0, a = e ? r.e1 : r.e0, b = e ? r.e0 : r.e1; return { i, r, e, t: { elev: lerp(a, b, dec / r.len) }, X: (x - A.x) * s, Z: -(y - A.y) * s, h, sx: Math.sin(h * RAD), sz: -Math.cos(h * RAD), dec, len: r.len, nom }; } return null;
}

// Route : arcs et droites sans cassure, du point et du cap de départ jusqu'à l'axe de piste ; coordonnées Mercator, longueurs en mètres vrais
export class Route {
  constructor() { this.S = []; this.L = 0; }
  droite(x0, y0, x1, y1) { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6e4)); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, X = lerp(x0, x1, a), Y = lerp(y0, y1, a), U = lerp(x0, x1, b), V = lerp(y0, y1, b), l = Math.hypot(U - X, V - Y) * scaleAt((Y + V) / 2); if (l < .01) continue; this.S.push({ s: this.L, l, x: X, y: Y, dx: U - X, dy: V - Y, h: wrap360(Math.atan2(U - X, V - Y) * DEG), k: 0 }); this.L += l; } return this; }
  arc(cx, cy, r, h0, d, tour) { const m = r * scaleAt(cy), l = tour * m; if (l < .01) return; this.S.push({ s: this.L, l, cx, cy, r, h0, d, tour, k: d / m }); this.L += l; } // d : 1 à droite, -1 à gauche
  vers(p, q, r1, r2 = r1) { // de la pose p à la pose q [x, y, cap] : virage, droite, virage, au plus court
    const a = r1 / scaleAt(p[1]), b = r2 / scaleAt(q[1]); let best = null; const T = (h0, h1, d) => { const t = wrap360(d * (h1 - h0)) * RAD; return t > 2 * Math.PI - 1e-5 ? 0 : t; };
    for (const d1 of [1, -1]) for (const d2 of [1, -1]) { const c1 = [p[0] + d1 * a * Math.cos(p[2] * RAD), p[1] - d1 * a * Math.sin(p[2] * RAD)], c2 = [q[0] + d2 * b * Math.cos(q[2] * RAD), q[1] - d2 * b * Math.sin(q[2] * RAD)], dx = c2[0] - c1[0], dy = c2[1] - c1[1], D = Math.hypot(dx, dy), u = (d2 * b - d1 * a) / D; if (!(Math.abs(u) <= 1)) continue; const h = Math.atan2(dx, dy) * DEG - Math.asin(u) * DEG, t1 = T(p[2], h, d1), t2 = T(h, q[2], d2), l = t1 * a + D * Math.sqrt(1 - u * u) + t2 * b; if (!best || l < best.l) best = { l, d1, d2, c1, c2, h, t1, t2 }; }
    if (!best) return this.droite(p[0], p[1], q[0], q[1]); const { d1, d2, c1, c2, h, t1, t2 } = best, c = Math.cos(h * RAD), s = Math.sin(h * RAD); this.arc(c1[0], c1[1], a, p[2], d1, t1); this.droite(c1[0] - d1 * a * c, c1[1] + d1 * a * s, c2[0] - d2 * b * c, c2[1] + d2 * b * s); this.arc(c2[0], c2[1], b, h, d2, t2); return this;
  }
  en(s, o) { // position, cap et courbure ; o.i garde le morceau courant
    const S = this.S; let i = o.i || 0; if (i >= S.length) i = S.length - 1; while (i + 1 < S.length && s >= S[i + 1].s) i++; while (i && s < S[i].s) i--; o.i = i; const g = S[i], u = clamp((s - g.s) / g.l, 0, 1); o.k = g.k; if (!g.k) { o.x = g.x + g.dx * u; o.y = g.y + g.dy * u; o.h = g.h; } else { const h = g.h0 + g.d * g.tour * u * DEG, e = h * RAD; o.x = g.cx - g.d * g.r * Math.cos(e); o.y = g.cy + g.d * g.r * Math.sin(e); o.h = wrap360(h); } return o;
  }
}

const alea = L => L[Math.floor(Math.random() * L.length)], PENTE = Math.tan(3 * RAD);
export class Flotte {
  constructor(T, D) { this.T = T; this.a = T.a; this.D = D; this.L = []; this.lieux = new Map(HORS.map(A => [A.id, A])); this.pis = new Map(); this.o = {}; this.n = 0; this.ts = 0; this.vont = new Map(); this.sont = new Map(); }
  range(M, id, a) { let S = M.get(id); if (!S) M.set(id, S = new Set()); S.add(a); }
  ap(id) { return this.lieux.get(id) || this.par(id); }
  par(id) { if (!this.idx) this.idx = new Map(this.a.aps.map(A => [A.id, A])); return this.idx.get(id); }
  pistes(A) { // pistes en service, relues toutes les 30 s
    let q = this.pis.get(A.id); if (q && Math.abs(this.T.t - q.t) < 30) return q; let P = null; if (A.hors) { const r = A.rw[0]; P = { arr: [r.he], dep: [r.he] }; } else P = this.T.service(A); q = { t: this.T.t, ...P }; this.pis.set(A.id, q); return q;
  }

  // --- création, une seule fois au début de la partie
  *cree(vols = true) {
    this.L = []; this.pis.clear(); this.vont.clear(); this.sont.clear(); const T = this.T, den = this.a.set.trafic === 'leger' ? .4 : 1; for (const [b, type, n0, D] of LIGNE) { if (!this.ap(b)) continue; const dest = D.filter(id => this.ap(id) && PLACES[id] !== 0), n = Math.round(n0 * den); for (let i = 0; i < n; i++) { if (!(i & 3)) yield; const a = T.neuf(type); a.base = b; a.dest = dest; this.L.push(a); a.lieu = Math.random() < .5 ? b : alea(dest); if (this.plein(a, this.ap(a.lieu), 1)) a.lieu = alea(dest.filter(id => !(id in PLACES)).concat(dest.some(id => !(id in PLACES)) ? [] : b)); this.gare(a, Math.random() * 2400); if (vols && Math.random() < this.part(a)) this.lance(a); } }
    // tous les aérodromes : avions légers sur chacun, une partie voyage vers un terrain voisin ; avions d'affaires entre les pistes en dur
    const dur = A => A.rw.some(r => r.surf === 'H' && r.len > 650), C = this.a.aps.filter(A => !LIGNES.includes(A.id) && A.id !== 'LFPB' && (dur(A) || A.len >= (/^LF/.test(A.id) ? 300 : 600)));
    for (const A of C) { yield; const n = Math.round((/^LF/.test(A.id) && A.len >= 800 ? 4 : 3) * den), V = C.filter(B => B !== A && B.len >= 600 && /^LF/.test(B.id) && Math.abs(B.x - A.x) < 1.5e5 && Math.abs(B.y - A.y) < 1.5e5); for (let i = 0; i < n; i++) { const a = T.neuf('dr400'); a.base = a.lieu = A.id; a.dest = V.length > 2 && Math.random() < .35 ? [0, 0, 0, 0].map(() => alea(V).id) : null; this.L.push(a); this.gare(a, Math.random() * 5400); if (vols && Math.random() < (a.dest ? .4 : .2) && this.vfr(a)) this.lance(a); } }
    for (const [type, n0, len] of [['tbm930', 70, 900], ['falcon8x', 24, 1600]]) { const H = this.a.aps.filter(A => A.id !== 'LFPG' && /^LF/.test(A.id) && A.rw.some(r => r.surf === 'H' && r.len > len)); for (let i = 0; i < Math.round(n0 * den); i++) { yield; const a = T.neuf(type), A = alea(H); a.base = a.lieu = A.id; a.dest = [0, 0, 0, 0, 0].map(() => alea(H)).filter(B => B !== A && Math.hypot(B.x - A.x, B.y - A.y) > 1.2e5).map(B => B.id); if (a.dest.length < 2) a.dest = ['LFBD', 'LFLC', 'LFRN'].filter(id => id !== A.id); this.L.push(a); this.gare(a, Math.random() * 3000); if (vols && Math.random() < this.part(a)) this.lance(a); } }
  }
  part(a) { const P = PERF[a.type], A = this.ap(a.base); let l = 0; for (const id of a.dest) { const B = this.ap(id); l += Math.hypot(A.x - B.x, A.y - B.y) * scaleAt((A.y + B.y) / 2); } const t = l / a.dest.length / P.vc + 700; return t / (t + 2700); } // part du temps passée en vol
  vfr(a) { // vol à vue : de jour ; de nuit, quelques tours de piste sur les terrains éclairés
    if (a.type !== 'dr400' || this.jour()) return true; const w = this.a.wx || {}, A = this.ap(a.lieu); return !a.dest && a.num % 5 < 3 && !w.fog && !((w.vis ?? 2e4) < 5000) && !!A && A.rw.some(r => r.lit);
  }
  jour() { const f = this.a.f, h = this.a.hour === undefined ? undefined : f && antilles(f.lat, f.lon) ? ((this.a.hour - 5.5) % 24 + 24) % 24 : this.a.hour, w = this.a.wx || {}; return (h === undefined || h > 6 && h < 19.5) && !w.fog && !((w.vis ?? 2e4) < 5000); } // vol à vue possible
  gare(a, s) { a.circ = undefined; a.tours = 0; a.touche = 0; Object.assign(a, { phase: 'parking', cache: true, champ: null, poste: null, but: null, N: null, voie: null, r: null, rwy: null, gs: 0, vs: 0, pitch: 0, bank: 0, train: 1, haut: 0, ap: a.lieu, pret: this.T.t + s, eta: null }); const A = this.ap(a.lieu); a.x = A.x; a.y = A.y; a.alt = A.elev; a.sol = undefined; if (a.type === 'a320') this.range(this.sont, a.lieu, a); }

  lignes(id, type) { const L = LIGNE.find(q => q[0] === id && q[1] === type) || LIGNE.find(q => q[0] === id && q[1] === 'a320'); return L && L[3].filter(d => this.ap(d) && PLACES[d] !== 0); } // destinations depuis une base
  destine(a) { if (!a.dest) return a.base; return a.lieu === a.base ? alea(a.dest) : a.base; }
  arrivees(B) { const S = this.vont.get(B.id), L = []; if (S) for (const a of S) if (a.vers === B.id && a.eta && a.phase !== 'parking') L.push(a); else if (a.vers !== B.id || a.phase === 'parking') S.delete(a); return L; }
  pisteArr(a, B) { const q = this.pistes(B).arr, I = this.arrivees(B); return q.length < 2 ? q[0] : [...q].sort((m, n) => I.filter(v => v.rwy2 === m).length - I.filter(v => v.rwy2 === n).length)[0]; }
  pose(A, P, u) { const s = scaleAt(A.y); return [A.x + (P.X + P.sx * u) / s, A.y - (P.Z + P.sz * u) / s, P.h]; }
  trace(a, p, B, rw) { // route depuis la pose p jusqu'au toucher ; mémorise le début de la finale
    const P = seuil(B, rw), F = PERF[a.type], R = new Route(), t = P.dec + 330, q = this.pose(B, P, t - (a.tour && a.finC || F.fin) * NM), e = this.pose(B, P, t); let o = p, r = a.tour && a.rC || F.r; if (a.tour) for (const w of a.tour) { if (w.e) { this.aligne(R, o, w.e, r); R.arc(...w.c, w.r, w.e[2], w.d, w.w); } else R.vers(o, w, r); o = w; } this.aligne(R, o, q, r); a.fin = R.L; R.droite(q[0], q[1], e[0], e[1]); a.r = R; a.s = 0; a.i = 0; a.P2 = P; a.rwy2 = rw; a.vers = B.id; this.range(this.vont, B.id, a); a.attente = 0; return R;
  }
  aligne(R, o, q, r) { const h = Math.atan2(q[0] - o[0], q[1] - o[1]) * DEG, l = Math.hypot(q[0] - o[0], q[1] - o[1]); if (l < 8 || Math.abs(wrap180(h - o[2])) < .6 && Math.abs(wrap180(h - q[2])) < .6) R.droite(o[0], o[1], q[0], q[1]); else R.vers(o, q, r); } // tout droit si les deux poses sont alignées
  circuit(A, nom) { // tour de piste : tracé de la carte VAC s'il est connu (js/circuits.js), sinon standard, du côté publié ou main gauche ; suite de poses, altitude
    const P = seuil(A, nom), V = publie(A.id, nom), s = scaleAt(A.y), g = V ? V.cote : -1, z = V ? V.z * .3048 : A.elev + 305; if (!V || !V.p) { const v = 1500 * g, pt = u => [A.x + (P.X + P.sx * u - P.sz * v) / s, A.y - (P.Z + P.sz * u + P.sx * v) / s, wrap360(P.h + 180)]; return { z, tour: [pt(P.len * .7), pt(-200)], fin: .9 }; }
    const Q = [[P.X + P.sx * P.len * .6, P.Z + P.sz * P.len * .6], ...V.p, [P.X, P.Z]], T = []; let fin = .9; // chaque angle du tracé devient un virage : sortie [x, y, cap], entrée e, centre c, rayon r, sens d, ampleur w
    for (let i = 1; i < Q.length - 1; i++) { const [a, b, c] = [Q[i - 1], Q[i], Q[i + 1]], h0 = Math.atan2(b[0] - a[0], a[1] - b[1]), h1 = Math.atan2(c[0] - b[0], b[1] - c[1]), g = wrap180((h1 - h0) * DEG) * RAD, d = g < 0 ? -1 : 1, r = b[2], t = r * Math.tan(Math.min(Math.abs(g), 2.6) / 2), M = (x, y) => [A.x + x / s, A.y - y / s];
      const ex = b[0] - Math.sin(h0) * t, ey = b[1] + Math.cos(h0) * t, o = [...M(b[0] + Math.sin(h1) * t, b[1] - Math.cos(h1) * t), wrap360(h1 * DEG)]; if (i > 1 || (ex - P.X) * P.sx + (ey - P.Z) * P.sz > P.len + PERF.dr400.r * .9 + 20) Object.assign(o, { e: [...M(ex, ey), wrap360(h0 * DEG)], c: M(ex + d * Math.cos(h0) * r, ey + d * Math.sin(h0) * r), r: r / s, d, w: Math.abs(g) }); if (o.e) T.push(o); // premier virage déjà dépassé au décollage : on rejoint la branche suivante
      if (i === Q.length - 2) fin = clamp((P.dec + 330 - (b[0] - P.X) * P.sx - (b[1] - P.Z) * P.sz - t) / NM, .3, 3); }
    return { z, tour: T, r: V.p[V.p.length - 1][2], fin };
  }
  local(a, A, nom) { // vol local : tours de piste, posés-décollés, ou balade autour du terrain ; a.tours : posés-décollés restants
    if (a.circ === undefined) { a.circ = Math.random() < .65 || !this.jour(); a.tours = a.circ ? Math.floor(Math.random() * 4) : 0; } a.finC = 0; a.rC = 0; if (!a.circ || !nom) return this.balade(a, A); const c = this.circuit(A, nom); a.niv = c.z; a.finC = c.fin; a.rC = c.r || 0; return c.tour;
  }
  balade(a, A) { // vol local : deux ou trois points autour du terrain
    const n = 2 + (Math.random() < .5 ? 1 : 0), d = 6000 + Math.random() * 14000, h0 = Math.random() * 360, g = Math.random() < .5 ? 1 : -1, s = scaleAt(A.y), L = []; for (let i = 0; i < n; i++) { const h = h0 + g * i * 70, D = d * (.8 + Math.random() * .4); L.push([A.x + Math.sin(h * RAD) * D / s, A.y + Math.cos(h * RAD) * D / s, wrap360(h + g * 90)]); } return L;
  }
  niveau(a, A, B) { const F = PERF[a.type]; if (a.type === 'dr400') return Math.max(A.elev, B.elev) + 450 + Math.floor(Math.random() * 4) * 100; const d = Math.hypot(A.x - B.x, A.y - B.y) * scaleAt((A.y + B.y) / 2), est = B.x > A.x ? 1 : 0; let n = Math.min(F.z, 2500 + d * .024) / 304.8 - Math.floor(Math.random() * 3) * 2; n = Math.max(8, Math.round(n)); if (n % 2 !== est) n--; return n * 304.8; }
  // vitesse souhaitée selon l'altitude et la distance restante
  vit(a, z, d) { const F = PERF[a.type], D = this.D[a.type], n = d / NM, c = Math.min(F.vc, F.vi + Math.max(0, z - 2700) * .021); return n > 8 ? Math.min(c, lerp(Math.max(D.vref * 1.35, 0), F.vc, smooth(8, 26, n))) : Math.min(c, lerp(D.vref, D.vref * 1.35, smooth(3, 8, n))); }
  duree(a, d) { let t = 0, z = Math.max(a.niv, 0); while (d > 0) { const h = Math.min(d, d > 2e5 ? 2e4 : 4000), m = d - h / 2; t += h / this.vit(a, Math.min(z, m * PENTE), m); d -= h; } return t; }

  // départ d'un terrain non animé ; rend faux si le créneau d'arrivée ou la piste ne conviennent pas
  decolle(a, force, u = 60, nom) {
    const A = this.ap(a.lieu), B = this.ap(this.destine(a)), rw = nom || alea(this.pistes(A).dep), k = A.id + rw; this.der = this.der || {}; if (!force && this.T.t - (this.der[k] ?? -1e9) < 70) return false; const P = seuil(A, rw), F = PERF[a.type]; if (!P) return false;
    const p = this.pose(A, P, u), v = seuil(B, this.pistes(B).arr[0]); if (!v) return false; a.niv = this.niveau(a, A, B); a.tour = a.dest || A !== B ? null : this.local(a, A, this.pisteArr(a, B)); const m = this.pose(A, P, P.len + F.r * .9);
    this.trace(a, m, B, this.pisteArr(a, B)); const R = a.r, w = new Route().droite(p[0], p[1], m[0], m[1]); for (const g of R.S) g.s += w.L; R.S.unshift(...w.S); R.L += w.L; a.fin += w.L; const eta = this.T.t + this.duree(a, R.L) + 25; if (!force && !this.creneau(a, B, a.rwy2, eta)) { a.r = null; return false; }
    if (!force) this.der[k] = this.T.t; Object.assign(a, { de: A.id, ap: A.id, rwy: rw, phase: 'decollage', cache: !!A.hors, champ: null, x: p[0], y: p[1], hdg: P.h, gs: nom ? a.gs : 0, vs: 0, alt: P.t.elev + this.D[a.type].bas, gli: 0, haut: 0, e1: P.t.elev, sd: 0, eta, train: 1 }); return true;
  }
  plein(a, B, sol) { // trop d'A320 garés (sol, au début de la partie) ou en route vers ce terrain ; une escale est bien plus courte qu'un vol
    const n = a.type === 'a320' ? PLACES[B.id] : undefined; if (n === undefined) return false; let k = 0; const S = (sol ? this.sont : this.vont).get(B.id); if (S) for (const v of S) if (v !== a && v.type === 'a320' && (sol ? v.phase === 'parking' && v.lieu === B.id : v.phase !== 'parking' && v.vers === B.id)) k++; return k >= (sol ? n : Math.ceil(n * 1.5));
  }
  creneau(a, B, rw, eta) { if (this.plein(a, B)) return false; const m = a.type === 'dr400' ? 85 : 94; return !this.arrivees(B).some(v => v !== a && v.rwy2 === rw && Math.abs(v.eta - eta) < m) && !(this.moiEta(B, rw) !== null && Math.abs(this.moiEta(B, rw) - eta) < 150); }
  moiEta(B, rw) { const C = this.a.atc, f = this.a.f; if (!C || !f || !C.vol || f.onGround || C.B !== B || C.rwA !== rw) return null; const n = C.ph === 'guidage' && C.gd && C.gd.reste; if (n > 0) return this.T.t + n * NM / Math.max(65, (f.d.gs + 72) / 2); // guidage radar : la distance qui reste à voler, pas la ligne droite
    return this.T.t + Math.hypot(f.x - B.x, f.y - B.y) * scaleAt(f.y) / Math.max(65, f.d.gs); }
  lance(a) { // au début de la partie seulement : avion déjà en route
    for (let k = 0; k < 14; k++) { if (!this.decolle(a, true)) return; const L = a.r.L, lim = 9 * NM, s = 6000 + Math.random() * (L - 6000 - lim); if (L < lim + 8000) break; const d = L - s, eta = this.T.t + this.duree(a, d); if (!this.creneau(a, this.ap(a.vers), a.rwy2, eta)) continue; const A = this.ap(a.de), B = this.ap(a.vers), D = this.D[a.type]; a.s = s; a.eta = eta; a.alt = Math.min(a.niv, A.elev + s * .075 + 50, B.elev + d * PENTE + D.bas); if (a.alt < A.elev + 300) a.alt = Math.min(A.elev + 300, B.elev + d * PENTE + D.bas); a.gs = this.vit(a, a.alt, d); a.vs = 0; a.train = d < 6 * NM ? 1 : 0; a.phase = 'route'; a.cache = false; a.rwy = null; this.place(a, 0); return; }
    a.lieu = a.de || a.lieu; this.gare(a, Math.random() * 2400);
  }
  // reprise d'un avion parti d'un terrain animé, ou qui remet les gaz ; dest : terrain visé
  reprend(a, B, elev, vol) { const p = [a.x, a.y, a.hdg], A = this.ap(a.de); a.niv = a.niv2 || this.niveau(a, A, B); a.niv2 = 0; a.sd = 1e5; if (!vol) a.tour = !a.dest && a.phase === 'depart' && a.de === B.id ? this.local(a, A, this.pisteArr(a, B)) : null; this.trace(a, p, B, this.pisteArr(a, B)); a.eta = this.T.t + this.duree(a, a.r.L); a.champ = null; a.sol = undefined; a.gli = 0; a.e1 = elev ?? A.elev; a.voie = a.N = null; }

  rejoint(a, B) { const P = a.P, e = this.pose(B, P, P.dec + 330), R = new Route().droite(a.x, a.y, e[0], e[1]); a.r = R; a.s = a.i = 0; a.fin = 0; a.P2 = P; a.gli = 1; a.niv = Math.max(a.alt, 900); a.e1 = B.elev; } // finale poursuivie sans le terrain

  // --- avance d'un avion en route
  pas(a, dt) {
    const F = PERF[a.type], D = this.D[a.type], T = this.T, B = this.ap(a.vers), roule = a.phase === 'decollage' && a.gs < D.vr, d = a.r.L - a.s;
    if (a.phase === 'atterrissage' && a.touche && a.gs < 27) { a.touche = 0; a.lieu = B.id; this.decolle(a, true, a.u, a.rwy2); return; } // posé-décollé : il repart pour un tour
    if (a.phase === 'atterrissage') { // roulage après l'atterrissage sur un terrain non animé
      a.gs = Math.max(8, a.gs - 1.6 * dt); a.u += a.gs * dt; const p = this.pose(B, a.P2, a.u); a.x = p[0]; a.y = p[1]; a.pitch = Math.max(0, a.pitch - dt * 1.6); a.vs = 0; a.haut = 0; if (a.gs < 9 || a.u > a.P2.len - 100) { a.lieu = B.id; this.gare(a, a.dest ? 1000 + Math.random() * 1300 : 1500 + Math.random() * 4500); } return;
    }
    if (roule || a.phase === 'decollage' && a.alt < a.e1 + D.bas + 12) { a.gs = Math.min(D.vr * 1.2, a.gs + F.acc * dt); } else { const v = this.vit(a, a.alt, d) * (d > 5 * NM ? a.fv || 1 : 1); a.gs += clamp(v - a.gs, -.65 * dt, (a.alt - a.e1 < 900 ? .5 : .35) * dt); }
    a.s += a.gs * dt; const n = Math.max(0, a.r.L - a.s), el = B.elev; let vz = 0, app = a.P2.t.elev + n * PENTE + D.bas; // profil de descente vers le toucher
    if (!roule) { const haut = clamp(a.alt / 9000, 0, 1), m = lerp(F.vz, F.vh, haut); let z = a.niv; if (a.mini && n > a.r.L - a.fin) z = Math.max(z, a.mini); z = Math.min(z, app); vz = clamp((z - a.alt) / Math.max(dt, 2.5), -Math.max(a.gs * .075, 3), n < a.r.L - a.fin ? 0 : m); if (a.alt + a.vs * dt >= app - .5 && n < a.niv / PENTE + 2000 || a.gli) { a.gli = 1; } }
    if (a.gli && a.alt - app < 12 && a.alt - app > -30 && n * PENTE < a.niv) { const e = app - a.alt; a.alt += clamp(e, -9 * dt - a.gs * PENTE * dt, 0); a.vs += clamp(-a.gs * PENTE - a.vs, -1.2 * dt, 1.2 * dt); if (e > 0) a.gli = 0; } else { a.gli = 0; a.vs += clamp(vz - a.vs, -1.6 * dt, 2.4 * dt); a.alt += a.vs * dt; if (a.alt > app && a.vs > 0) { a.alt = Math.max(app, a.alt - a.vs * dt); } }
    a.ec = a.alt - app; this.place(a, dt); const h = a.alt - a.e1; a.train = h < 700 && a.phase !== 'route' ? h > 45 ? Math.max(0, a.train - dt / 8) : 1 : n < 6 * NM ? Math.min(1, a.train + dt / 8) : Math.max(0, a.train - dt / 8); if (a.type === 'dr400') a.train = 1;
    if (a.phase === 'decollage' && !roule && h > D.bas + 15) { a.phase = 'depart'; } if (a.phase === 'depart' && (a.s > 16000 || a.sd > 1e4 && a.s > 12000 || h > 2600 || a.circ && h > 150 && a.s > 1500)) { a.phase = 'route'; a.rwy = null; }
    if (n < (a.r.L - a.fin) && a.phase === 'route') { a.phase = 'arrivee'; a.ap = B.id; a.rwy = a.rwy2; } if (a.phase === 'arrivee' && n < 4 * NM) a.phase = 'finale'; a.haut = a.alt - (n < 3e4 ? el : a.e1);
    if (a.tours > 0 && a.circ && a.phase === 'finale' && n < 700 && n > 300 && !a.remis) { const c = T.champ(B.id); if (c && c.actif && !c.libre(a.P2.i, a, true)) { a.phase = 'depart'; a.de = B.id; this.reprend(a, B, a.P2.t.elev); return; } } // piste occupée : remise de gaz, puis un tour de plus
    if (n <= 0) { if (a.tours > 0 && a.circ) { a.tours--; a.touche = 1; } a.phase = 'atterrissage'; a.u = a.P2.dec + 330; a.eta = null; a.alt = a.P2.t.elev + D.bas; }
  }
  place(a, dt) { const o = this.o; o.i = a.i; a.r.en(a.s, o); a.i = o.i; a.x = o.x; a.y = o.y; a.hdg = o.h; const b = clamp(Math.atan(a.gs * a.gs * o.k / 9.81) * DEG, -28, 28); a.bank = dt ? a.bank + clamp(b - a.bank, -4 * dt, 4 * dt) : b; const g = Math.asin(clamp(a.vs / Math.max(a.gs, 30), -.3, .3)) * DEG + (a.gs < 90 && a.haut > 3 ? 4 : 2.2), p = a.phase === 'decollage' && a.gs < this.D[a.type].vr ? 0 : g; a.pitch = dt ? a.pitch + clamp(p - a.pitch, -2.6 * dt, 2.6 * dt) : p; a.haut = a.haut ?? 0; }

  // --- toutes les 5 s : départs des terrains non animés, ordre d'arrivée, relief, pistes
  regule() { const g = this.regles(); while (!g.next().done); }
  *regles() { // par tranches, une par image : d'un bloc, le calcul coûtait une image entière
    const T = this.T, t = T.t, G = new Map(), f = this.a.f, F = T.foyers ? T.foyers() : [];
    for (const [id, S] of this.sont) for (const v of S) if (v.phase !== 'parking' || v.lieu !== id) S.delete(v);
    let nb = 0; for (const a of [...this.L]) {
      if (++nb % 200 === 0) yield;
      if (a.phase === 'parking') { if (!a.champ && a.type === 'dr400' && a.pret - t > 700 && F.some(q => Math.abs(q.x - a.x) < 5e4 && Math.abs(q.y - a.y) < 5e4)) a.pret = t + 60 + Math.random() * 600; if (a.champ || t < a.pret) continue; if (T.gareVu(a)) { a.pret = t + 300; continue; } if (!this.vfr(a)) { a.pret = t + 600; continue; }  if (!this.decolle(a)) a.pret = t + 20 + Math.random() * 50; continue; }
      if (!a.vers || !a.eta) continue; if (a.r && !a.champ) { const n = a.r.L - a.s; a.eta = t + (n > 4e5 ? this.duree(a, n) : this.duree(a, n) / (n > 6 * NM ? lerp(1, a.fv || 1, .8) : 1)); if (a.phase === 'route' && n > a.r.L - a.fin + 14 * NM && n < 90 * NM) this.pisteAJour(a); if (a.type === 'dr400') { const d = f ? Math.hypot(a.x - f.x, a.y - f.y) : 1e9; a.mini = d < 3e4 ? this.a.terrain.height(a.x, a.y) + 330 : 0; } } else if (a.champ && a.P && /arrivee|finale/.test(a.phase)) a.eta = t + this.duree(a, Math.max(0, a.P.dec + 330 - a.u)); else continue;
      if (a.eta - t < 1800) { const k = a.vers + a.rwy2; if (!G.has(k)) G.set(k, []); G.get(k).push(a); }
    }
    for (const L0 of G.values()) { const L = L0.filter(a => a.eta && (a.r || a.champ)); if (!L.length) continue; L.sort((a, b) => a.eta - b.eta); const B = this.ap(L[0].vers), me = this.moiEta(B, L[0].rwy2), sep = L[0].type === 'dr400' ? 80 : 88; let der = -1e9; for (const a of L) { let want = Math.max(a.eta, der + sep); const pris = !a.champ && a.s > a.fin; if (me !== null && want > me - 85 && want < me + 95 && !(pris && a.eta < me)) want = me + 95; der = want; if (a.champ) continue; if (pris && me !== null && a.eta < me) { a.fv = 1; continue; } /* déjà en finale devant le joueur : le ralentir le rapprocherait */ const n = a.r.L - a.s, rest = a.eta - t, nom = this.duree(a, n), ret = want - t - nom; a.fv = ret > 3 ? clamp(nom / (nom + ret), .76, 1) : 1; const m = n - (a.r.L - a.fin); if (ret - nom * .24 > 60 && m > 3 * NM && n < 75 * NM && a.phase === 'route' && t > a.attente) this.boucle(a, rest); } }
  }
  pisteAJour(a) { const B = this.ap(a.vers), q = this.pistes(B).arr; if (q.includes(a.rwy2)) return; const n = this.pisteArr(a, B); if (!n) return; a.tour = null; const s = a.niv; this.trace(a, [a.x, a.y, a.hdg], B, n); a.niv = s; a.sd = 1e5; }
  boucle(a) { // attente : un tour complet, puis la suite de la route sans changement ; possible en ligne droite seulement
    const R = a.r, i = a.i || 0, g = R.S[i]; if (!g || g.k) return; const F = PERF[a.type], r = Math.max(F.r, a.gs * a.gs / 3.6), s0 = scaleAt(a.y), u = clamp((a.s - g.s) / g.l, 0, 1), N = new Route(), m = r / s0, h = g.h; N.arc(a.x + m * Math.cos(h * RAD), a.y - m * Math.sin(h * RAD), m, h, 1, 2 * Math.PI); const x1 = g.x + g.dx, y1 = g.y + g.dy; if (u < 1) N.droite(a.x, a.y, x1, y1); const av = R.L; for (const q of R.S.slice(i + 1)) { N.S.push({ ...q, s: N.L }); N.L += q.l; } a.fin = N.L - (av - a.fin); a.r = N; a.s = 0; a.i = 0; a.attente = this.T.t + 60; a.niv = Math.min(a.niv, Math.max(a.alt, 900)); a.sd = 1e5;
  }
  update(dt) { // dt : temps simulé
    const G = this.T.foyers ? this.T.foyers() : this.a.f ? [this.a.f] : [], k = this.n++; if ((this.ts -= dt) <= 0) { this.ts = 5; if (dt > .3) this.regule(); else this.enCours = this.enCours || this.regles(); } if (this.enCours && this.enCours.next().done) this.enCours = null;
    const A6 = this.a6 || (this.a6 = [0, 0, 0, 0, 0, 0]), r = k % 6; A6[r] = dt; const dt6 = A6[0] + A6[1] + A6[2] + A6[3] + A6[4] + A6[5], L = this.L; // un avion à plus de 200 km n'est regardé qu'une image sur six
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.champ || a.phase === 'parking') { a.lo = false; continue; } if (a.lo && i % 6 !== r) continue; a.du = (a.du || 0) + (a.lo ? dt6 : dt); let d = 1e9; for (const f of G) d = Math.min(d, Math.max(Math.abs(a.x - f.x), Math.abs(a.y - f.y))); a.lo = i % 6 === r && d > 2.8e5 && dt < .3; if (d > 1.3e5 && a.du < (d > 2.8e5 ? 1.4 - (a.lo ? dt6 * .5 : 0) : .45) && a.phase !== 'finale') continue; /* loin du joueur : pas plus longs */ let h = a.du; a.du = 0; while (h > 0 && !a.champ && a.phase !== 'parking') { const e = Math.min(h, d > 1.3e5 ? 2 : .25); this.pas(a, e); h -= e; } if (a.phase === 'arrivee' || a.phase === 'finale') this.T.accueille(a); }
  }
  saute(t) { for (let u = 0; u < t; u += 5) { this.T.t += 5; this.regule(); for (const a of this.L) if (a.phase !== 'parking' && !a.champ) for (let i = 0; i < 2 && a.phase !== 'parking'; i++) this.pas(a, 2.5); } }
}
