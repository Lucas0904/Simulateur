// Radionavigation : balises (VOR, DME, NDB, TACAN), points nommés, voies aériennes, ILS, calcul des routes, récepteurs de bord.
// Sources et simplifications : docs/NAVIGATION.md. Les caps et radiales sont donnés dans la référence du simulateur (nord vrai).
import { RAD, DEG, KT, FT, NM, clamp, wrap180, wrap360, between, offset, lonToX, latToY, scaleAt } from './geo.js';

export const GENRE = { D: 'VOR-DME', V: 'VOR', N: 'NDB', T: 'TACAN', P: 'Point de report', I: 'ILS', A: "Point d'approche" };
export const freq = b => b.k === 'N' ? b.f + ' kHz' : (b.f / 1000).toFixed(2).replace('.', ',') + ' MHz';
const vor = b => b.k === 'V' || b.k === 'D', p3 = v => String(Math.round(wrap360(v)) || 360).padStart(3, '0');

export class Nav {
  constructor(d) {
    this.b = d.b.map(([id, nom, k, f, la, lo, elev, port, fr]) => ({ id, nom, k, f, elev, port, fr, x: lonToX(lo), y: latToY(la), v: [] })); this.pt = d.p.map(([id, la, lo]) => ({ id, k: 'P', x: lonToX(lo), y: latToY(la), v: [] })); this.ils = d.i; const q = i => i < 0 ? this.b[-1 - i] : this.pt[i];
    for (const [i, j, n, l] of d.v) { const a = q(i), b = q(j), D = between(a.x, a.y, b.x, b.y).d; a.v.push([b, D, n, l]); b.v.push([a, D, n, l]); }
    const S = this.b.filter(b => b.fr && b.k !== 'T' && b.port >= 50); for (const a of S) a.w = S.filter(b => b !== a && b.id !== a.id).map(b => [b, between(a.x, a.y, b.x, b.y).d]).filter(e => e[1] < 90 * NM && e[1] > 9 * NM); this.sol = S; this.tous = [...this.b, ...this.pt];
  }
  ilsDe(A, n) { const q = (this.ils[A] || {})[n]; return q ? { f: q[0], id: q[1], dme: q[2], gs: q[3] } : null; }
  // un point nommé se définit par la radiale et la distance d'un VOR-DME
  ref(x, y, max = 75) { let b = null, s = max * NM; for (const v of this.b) { if (v.k !== 'D') continue; const d = between(x, y, v.x, v.y).d; if (d < s && d > 300) { s = d; b = v; } } return b && { b, d: s, r: between(b.x, b.y, x, y).brg }; }
  proches(x, y, n, f) { return this.b.filter(f || (() => true)).map(b => ({ b, d: between(x, y, b.x, b.y).d })).sort((p, q) => p.d - q.d).slice(0, n); }

  // Plus court chemin de A à B. bas : de balise en balise (vol à vue, petites étapes), sinon par les voies aériennes.
  route(A, B, o = {}) {
    const D = between(A.x, A.y, B.x, B.y), bas = o.bas, N = bas ? this.sol : this.tous.filter(p => p.v.length), m0 = Math.min((o.min0 ?? (bas ? 6 : 18)) * NM, D.d * .3), m1 = Math.min((o.min1 ?? (bas ? 8 : 25)) * NM, D.d * .35), M = (bas ? 95 : 85) * NM, dct = bas ? 1.06 : 1.22, bon = bas ? 1 * NM : -4 * NM;
    const C = new Map(), pre = new Map(), T = [], fait = new Set(); let fin = null, best = D.d * (bas ? 1.16 : 1.25) + (bas ? 4 : 8) * NM; const pousse = (p, c, d, via) => { if (c < (C.get(p) ?? 1e12)) { C.set(p, c); pre.set(p, [d, via]); let i = T.length; T.push([c, p]); while (i) { const j = (i - 1) >> 1; if (T[j][0] <= T[i][0]) break; [T[i], T[j]] = [T[j], T[i]]; i = j; } } };
    const tire = () => { const r = T[0], e = T.pop(); if (T.length) { T[0] = e; let i = 0; for (;;) { let j = 2 * i + 1; if (j >= T.length) break; if (j + 1 < T.length && T[j + 1][0] < T[j][0]) j++; if (T[i][0] <= T[j][0]) break; [T[i], T[j]] = [T[j], T[i]]; i = j; } } return r; };
    const dB = p => between(p.x, p.y, B.x, B.y).d, plein = p => (o.eviter || []).includes(p.id); for (const p of N) { const q = between(A.x, A.y, p.x, p.y); if (q.d > m0 && q.d < M && !plein(p) && Math.abs(wrap180(q.brg - D.brg)) < 75) pousse(p, q.d * dct + (vor(p) ? bon : 0), null, null); }
    while (T.length) { const [c, p] = tire(); if (fait.has(p)) continue; fait.add(p); if (c >= best) break; const d = dB(p); if (d > m1 && d < M) { const t = c + d * dct; if (t < best) { best = t; fin = p; } } const c0 = pre.get(p)[0], b0 = c0 ? between(c0.x, c0.y, p.x, p.y).brg : null; for (const e of bas ? p.w || [] : p.v) { const q = e[0]; if (fait.has(q) || plein(q) || dB(q) < m1) continue; const v = between(p.x, p.y, q.x, q.y).brg, vir = b0 === null ? 0 : Math.abs(wrap180(v - b0)); if (vir > 95) continue; pousse(q, c + e[1] + vir * 60 + (bas ? 2.2 * NM : vor(q) ? -.06 * e[1] : 0), p, bas ? null : e[2]); } }
    if (!fin) return []; const R = []; for (let p = fin; p; p = pre.get(p)[0]) R.unshift([p, pre.get(p)[1]]);
    const L = []; for (let i = 0; i < R.length; i++) { const [p, via] = R[i], n = R[i + 1], l = L[L.length - 1]; if (l && n && !vor(p) && via && via === n[1] && between(l.x, l.y, n[0].x, n[0].y).d < 55 * NM && Math.abs(wrap180(between(l.x, l.y, p.x, p.y).brg - between(p.x, p.y, n[0].x, n[0].y).brg)) < 5) continue; if (l && !(vor(p) && !vor(l)) && between(l.x, l.y, p.x, p.y).d < 5 * NM) continue; if (l && vor(p) && !vor(l) && between(l.x, l.y, p.x, p.y).d < 5 * NM) L.pop(); L.push(etape(p, via)); } return L; // les points alignés d'une même voie, ou collés à un autre, sont sautés
  }
}
export const etape = (p, via) => ({ id: p.id, x: p.x, y: p.y, k: p.k || 'P', ...(p.f ? { f: p.f, nom: p.nom } : {}), ...(via ? { via } : {}), er: 1 });

// ---------- plan de vol complet ----------
const local = (t, a, xt) => { const s = scaleAt(t.y), S = Math.sin(t.hdg * RAD), C = Math.cos(t.hdg * RAD); return { x: t.x + (-a * S + xt * C) * NM / s, y: t.y + (-a * C - xt * S) * NM / s }; }; // a : milles avant le seuil, xt : milles à droite de l'axe
const rel = (t, x, y) => { const s = scaleAt(t.y), dx = (x - t.x) * s, dy = (y - t.y) * s, S = Math.sin(t.hdg * RAD), C = Math.cos(t.hdg * RAD); return { a: -(dx * S + dy * C) / NM, xt: (dx * C - dy * S) / NM }; };
export const gabarit = s => s.fam === 'dr400' ? { ci: 5, ff: 2.5, l: 2, tour: [.9, 1.6] } : s.fam === 'tbm930' ? { ci: 10, ff: 5, l: 4, tour: [1.6, 3.2] } : s.fam === 'dhc6' ? { ci: 7, ff: 3.5, l: 2.5, tour: [1.1, 2] } : s.fam === 'cl415' ? { ci: 9, ff: 4.5, l: 3.5, tour: [1.5, 3] } : s.fam === 'atr72' ? { ci: 13, ff: 6.5, l: 5, tour: [2.4, 4.5] } : { ci: 18, ff: 9, l: 7, tour: [4.5, 8] };
// Fin de route : vent arrière et base si l'on arrive du mauvais côté, puis interception de l'axe (CI), début de finale (FF) et seuil.
export function arrivee(E, t, s, id, court) {
  const g = gabarit(s), R = rel(t, E.x, E.y), P = [], pt = (n, a, xt) => P.push({ id: n + t.name, k: 'A', ...local(t, a, xt) }), D = Math.hypot(R.a, R.xt), piste = { id, k: 'A', x: t.x, y: t.y };
  if (court && R.a > 0 && Math.abs(R.xt) < R.a * .3 && R.a < g.ci + 3) { if (R.a > g.ff + 1.5) pt('FF', g.ff, 0); return [...P, piste]; } // déjà en finale
  const c = between(E.x, E.y, ...Object.values(local(t, g.ci, 0))).brg, e = Math.abs(wrap180(c - t.hdg)), sg = Math.sign(R.xt) || 1; if (e > 100) { if (R.a < g.ci * .55) pt('VA', Math.max(0, g.ci * .15), sg * g.l); pt('BA', g.ci, sg * g.l); if (P.length > 1 && Math.abs(wrap180(between(E.x, E.y, P[0].x, P[0].y).brg - between(P[0].x, P[0].y, P[1].x, P[1].y).brg)) > 125) P.shift(); } if (D > g.ff || e > 100) pt('CI', g.ci, 0); pt('FF', g.ff, 0); return [...P, piste];
}
// Tour de piste : montée dans l'axe, vent arrière à gauche, base, finale.
const tour = (t, s, id) => { const [l, f] = gabarit(s).tour, m = -(t.len / NM + (s.fam === 'dr400' ? .7 : s.fam === 'tbm930' ? 1.2 : s.fam === 'dhc6' ? .8 : s.fam === 'cl415' ? 1.2 : s.fam === 'atr72' ? 1.8 : 3)); return [['VT', m, -l], ['VA', 0, -l], ['BA', f, -l], ['FF', f, 0]].map(([n, a, xt]) => ({ id: n + t.name, k: 'A', ...local(t, a, xt) })).concat({ id, k: 'A', x: t.x, y: t.y }); };

// Calcule tout le plan de l'avion. o.nav : voyage (sinon vol local ou finale), o.sid et o.iaf : points donnés par le contrôle, o.rdg : nouveau circuit après une remise de gaz.
export function planifie(app, o = {}) {
  const ap = app.ap, f = app.f, s = f.s, { A, t } = app.arr, N = app.nav, d = ap.tr.dep, sol = d && f.onGround !== false && !f.touch, S = sol ? d : { x: f.x, y: f.y }, D = between(S.x, S.y, A.x, A.y).d / NM, vfr = s.fam === 'dr400';
  if (o.rdg) { ap.wp = 0; return ap.plan = tour(t, s, A.id); } // après une remise de gaz
  if (!o.nav) return ap.plan = sol && d.ap === A.id && d.rw === t.name ? tour(t, s, A.id) : sol && d.ap === A.id ? arrivee(S, t, s, A.id) : arrivee(S, t, s, A.id, 1);
  // départ et arrivée publiés par le SIA, quand la piste en a ; ap.choix garde ceux que le pilote a choisis ('' : aucun)
  const pr = !vfr && app.proc, cx = ap.choix && ap.choix.k === A.id + t.name + (d ? d.ap + d.rw : '') ? ap.choix : (ap.choix = { k: A.id + t.name + (d ? d.ap + d.rw : '') }), dA = pr && d && app.byId.get(d.ap), SD = pr && sol && dA && dA !== A && cx.sid !== '' ? pr.sid(dA, d.rw, A, s, o.sid, cx.sid) : null, E0 = ap.plan.slice(ap.wp).filter(p => p.sd).pop() || S, ST = pr && D > 25 && cx.star !== '' ? pr.star(A, t.name, SD ? SD.pts[SD.pts.length - 1] : E0, s, o.iaf, cx.star) : null; ap.proc = { sid: SD ? SD.n : sol ? null : ap.proc && ap.proc.sid, star: ST ? ST.n : null }; if (SD) o = { ...o, sid: SD.pts[SD.pts.length - 1] }; if (ST) o = { ...o, iaf: ST.pts[0] };
  let mid = []; if (ap.dest === A.id && (ap.perso || !sol)) mid = ap.plan.slice(ap.wp).filter(p => p.er && !p.st && !(sol && p.sd) && !(o.sid && p.id === o.sid.id) && !(o.iaf && p.id === o.iaf.id));
  else { ap.perso = false; const a = o.sid || S, b = o.iaf || t, L = between(a.x, a.y, b.x, b.y).d / NM, q = { min1: o.iaf ? 12 : undefined, min0: o.sid ? 12 : undefined, eviter: [o.sid && o.sid.id, o.iaf && o.iaf.id, ...(SD ? SD.pts : []).map(p => p.id), ...(ST ? ST.pts : []).map(p => p.id)] }; if (N && L > (vfr ? 22 : 45)) { mid = vfr || L < 90 ? N.route(a, b, { ...q, bas: 1 }) : N.route(a, b, q); if (!mid.length && !vfr) mid = N.route(a, b, { ...q, bas: 1 }); } }
  const P = []; if (SD) P.push(...SD.pts); else if (o.sid && sol) P.push({ k: 'P', ...o.sid, er: 1, fixe: 1 }); P.push(...mid); if (ST) P.push(...ST.pts.slice(P.length && P[P.length - 1].id === ST.pts[0].id ? 1 : 0)); else if (o.iaf) P.push({ k: 'P', ...o.iaf, er: 1, fixe: 1 }); const E = P[P.length - 1] || S; if (P.length > 1 && !ap.perso) while (P.length > 1 && P[P.length - 1].er && !P[P.length - 1].fixe) { const u = P[P.length - 2], w = P[P.length - 1]; if (between(u.x, u.y, t.x, t.y).d < between(w.x, w.y, t.x, t.y).d) P.pop(); else break; }
  const F = () => arrivee(P[P.length - 1] || S, t, s, A.id, !P.length); let fin = F(); for (let u; (u = P[P.length - 1]) && u.er && !u.fixe && !ap.perso;) { // un dernier point trop près de l'arrivée obligerait à faire demi-tour
    const L = [P.length > 1 ? P[P.length - 2] : sol && d.d0 ? (([x, y]) => ({ x, y }))(offset(d.x, d.y, d.hdg, d.d0)) : S, u, ...fin], c = i => between(L[i].x, L[i].y, L[i + 1].x, L[i + 1].y).brg, v = i => Math.abs(wrap180(c(i + 1) - c(i))); if (L.length > 3 && (Math.max(v(0), v(1)) > 105 || fin.length > 2 && between(u.x, u.y, fin[0].x, fin[0].y).d < gabarit(s).l * NM * .9)) { P.pop(); fin = F(); } else break; }
  P.push(...fin); ap.dest = A.id; ap.wp = 0; return ap.plan = P;
}
// Balise utilisable pour une approche à la main vers la piste t : dans l'axe à 12 degrés près. a : milles entre le seuil et la balise, positif avant la piste.
export function approcheBalise(N, t) {
  let R = null; for (const b of N.b) { if (b.k === 'T') continue; const { a, xt } = rel(t, b.x, b.y); if (a > 12 || a < -4 || Math.abs(xt) > 2.5) continue; const [x, y] = Object.values(local(t, 8, 0)), avant = a > 1.5, c = avant ? between(b.x, b.y, t.x, t.y).brg : between(x, y, b.x, b.y).brg, e = Math.abs(wrap180(c - t.hdg)); if (e > 12) continue; const n = e + (b.k === 'N' ? 5 : 0) + (avant ? 0 : 3); if (!R || n < R.n) R = { n, b, a, avant, crs: Math.round(wrap360(c)) || 360 }; } return R;
}
// Route écrite comme sur un plan de vol déposé : points et voies aériennes.
export function texteRoute(P) { const O = []; P.forEach((p, i) => { const n = P[i + 1]; if (p.k === 'A') return; if (p.via && O[O.length - 1] !== p.via) O.push(p.via); if (!(p.via && n && n.via === p.via)) O.push(p.id); }); return O.join(' '); }

// ---------- récepteurs de bord ----------
const portee = (b, f) => Math.min(b.port, 1.23 * (Math.sqrt(Math.max(10, (f.pos.y - (b.k === 'N' ? -900 : b.elev)) / FT)) + 5)) * NM; // portée optique, NDB par onde de sol
export class Radionav {
  constructor(app) { this.a = app; this.raz(); }
  raz() { this.r = [{ auto: true, b: null, crs: 0 }, { auto: true, b: null, crs: 0 }]; this.adf = { auto: true, b: null }; this.t = 9; }
  lit(b, f) { const q = between(f.x, f.y, b.x, b.y), h = f.pos.y - b.elev; return { brg: q.brg, rad: wrap360(q.brg + 180), d: q.d, dme: Math.hypot(q.d, h), ok: q.d < portee(b, f), cone: b.k !== 'N' && q.d < Math.abs(h) * .7 }; }
  regle(i, b) { if (i === 2) { this.adf = { auto: !b, b }; } else { const r = this.r[i]; r.auto = !b; r.b = b || null; if (b) { const q = this.lit(b, this.a.f); r.crs = Math.round(q.brg) % 360; } } this.t = 9; this.step(0); }
  route(i, d) { const r = this.r[i]; r.crs = wrap360(r.crs + d); r.main = 1; this.calcule(r); }
  calcule(r) {
    const f = this.a.f; if (!r.b) { r.ok = false; return; } Object.assign(r, this.lit(r.b, f)); const e = wrap180(r.rad - r.crs); r.to = Math.abs(e) > 90; r.ecart = r.to ? -wrap180(e - 180) : e; r.dmeOk = r.ok && r.b.k !== 'V'; r.val = r.ok && !r.cone; // écart positif : avion à droite de l'axe choisi
  }
  auto() { // le premier VOR suit la route, le second donne un recoupement
    const N = this.a.nav, f = this.a.f, ap = this.a.ap, L = N.proches(f.x, f.y, 14, b => b.k === 'V' || b.k === 'D' || b.k === 'T' && f.s.id === 'rafale').filter(q => q.d < portee(q.b, f)), [u, v] = this.r;
    if (u.auto) { let b = null, crs = null; const P = ap.plan; for (let i = ap.wp; i < Math.min(P.length, ap.wp + 3) && !b; i++) { const p = P[i]; b = vor(p) && L.map(q => q.b).find(q => q.id === p.id && q.k === p.k); if (b) { const p0 = i ? P[i - 1] : null; crs = i > ap.wp && p0 ? between(p0.x, p0.y, p.x, p.y).brg : ap.tr.crs !== null && ap.tr.T ? ap.tr.a(ap.tr.s + Math.max(0, between(f.x, f.y, p.x, p.y).d * .6)).c : between(f.x, f.y, p.x, p.y).brg; } } const p = P[ap.wp]; if (!b && p) { const q = N.ref(p.x, p.y); if (q && L.some(l => l.b === q.b)) { b = q.b; crs = q.r; } } b = b || (L[0] && L[0].b) || null; if (b !== u.b || crs !== null) { if (b !== u.b || Math.abs(wrap180(crs - u.crs)) > 1) u.crs = Math.round(crs ?? (b ? this.lit(b, f).brg : 0)) % 360; } u.b = b; }
    if (v.auto) { const q = L.find(l => l.b !== u.b && l.b.k === 'D') || L.find(l => l.b !== u.b), b = q ? q.b : null; if (b !== v.b && b) v.crs = Math.round(this.lit(b, f).brg) % 360; v.b = b; }
    if (this.adf.auto) { const q = N.proches(f.x, f.y, 1, b => b.k === 'N')[0]; this.adf.b = q && q.d < portee(q.b, f) ? q.b : null; }
  }
  step(dt) { this.t += dt; if (!this.a.nav) return; if (this.t > 2) { this.t = 0; this.auto(); const f = this.a.f; this.a.S.bal = this.a.nav.proches(f.x, f.y, 40).filter(q => q.d < 95 * NM).map(q => q.b); } for (const r of this.r) this.calcule(r); const d = this.adf; d.ok = false; if (d.b) Object.assign(d, this.lit(d.b, this.a.f)); }
}
export const lisible = r => r.b ? `${r.b.id} ${freq(r.b)}` : 'aucune balise'; export { p3 };
