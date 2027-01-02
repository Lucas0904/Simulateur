// Trajectoire arrondie du plan de vol : lignes droites reliées par des arcs tangents (virages anticipés, « fly-by »).
// La même courbe sert à la carte, aux écrans de bord et au pilote automatique.
import { RAD, DEG, KT, FT, NM, G, clamp, lerp, wrap180, wrap360, between, scaleAt, atmosphere, tasFromCas } from './geo.js';

const cap = (x0, y0, x1, y1) => Math.atan2(x1 - x0, y1 - y0) * DEG;
const KG = { a320: 4.9, a350: 14, falcon8x: 2.6, tbm930: .6, dr400: .17, dr500: .22, ec130: 1.25, atr72: 2.9, dhc6: 1.9, cl415: 5, b737: 4.9, b777: 16, a380: 25, rafale: 2.9 }; // kg par mille nautique en croisière
const Z1 = 10000 * FT, PALIER = s => s.cruise > 250 ? (s.piste > 2000 ? 12 : 9) * NM : 0;
const PENTE = s => Math.tan((s.cruise > 250 ? 2.6 : 3) * RAD); // pente de descente, tenable moteurs réduits
export const rayon = (v, phi = 21) => v * v / (G * Math.tan(phi * RAD)); // rayon de virage (m) à la vitesse sol v (m/s)

// Construit la courbe. o : { x, y, hdg, d0 } (départ, avec une ligne droite de d0 mètres), P : points, V : vitesse sol prévue à chaque point.
// Rend { S : segments, L : longueur en mètres }. Chaque segment porte le numéro du point vers lequel il mène.
export function construire(o, P, V, w0 = 0) {
  const S = []; let L = 0, x = o.x, y = o.y; const n = P.length;
  const ligne = (X, Y, w) => { const b = between(x, y, X, Y); if (b.d > .5) { S.push({ x0: x, y0: y, x1: X, y1: Y, c: b.brg, len: b.d, s: L, w }); L += b.d; } x = X; y = Y; };
  const arc = (R, h0, da, w, fin) => { // da : angle signé, positif à droite ; fin : le virage est celui du point w
    const sg = Math.sign(da) || 1, r = R / scaleAt(y), a = h0 * RAD, cx = x + sg * r * Math.cos(a), cy = y - sg * r * Math.sin(a), h1 = (h0 + da) * RAD, len = Math.abs(da) * RAD * R;
    S.push({ arc: 1, cx, cy, r, R, sg, h0, da, len, s: L, w, fin }); L += len; x = cx - sg * r * Math.cos(h1); y = cy + sg * r * Math.sin(h1);
  };
  if (!n) return { S, L };
  if (o.d0) { const s = scaleAt(y); ligne(x + Math.sin(o.hdg * RAD) * o.d0 / s, y + Math.cos(o.hdg * RAD) * o.d0 / s, w0); }
  if (o.hdg !== undefined) { // virage de départ, tangent à la route actuelle puis à la ligne vers le premier point
    const q = between(x, y, P[0].x, P[0].y), e = wrap180(cap(x, y, P[0].x, P[0].y) - o.hdg);
    if (Math.abs(e) > 1 && q.d > 60) { const sg = Math.sign(e), R = Math.min(rayon(o.v || V[0]), .47 * q.d / Math.max(.02, Math.abs(Math.sin(e * RAD)))), r = R / scaleAt(y), a = o.hdg * RAD, cx = x + sg * r * Math.cos(a), cy = y - sg * r * Math.sin(a), D = Math.hypot(P[0].x - cx, P[0].y - cy); if (D > r) { let da = wrap180(cap(cx, cy, P[0].x, P[0].y) + sg * Math.asin(r / D) * DEG - o.hdg); if (da * sg < 0) da += 360 * sg; arc(R, o.hdg, da, w0); } }
  }
  // tangentes voulues à chaque point, réduites si deux virages se gênent
  const c = [], d = [], A = [], T = []; for (let i = 0; i < n; i++) { const a = i ? P[i - 1] : { x, y }; c.push(cap(a.x, a.y, P[i].x, P[i].y)); d.push(between(a.x, a.y, P[i].x, P[i].y).d); }
  for (let i = 0; i < n; i++) { A.push(i < n - 1 ? wrap180(c[i + 1] - c[i]) : 0); T.push(Math.abs(A[i]) < .4 ? 0 : rayon(V[i]) * Math.tan(Math.min(Math.abs(A[i]), 172) * RAD / 2)); }
  for (let i = 0; i < n; i++) { const t = (i ? T[i - 1] : 0) + T[i]; if (t > d[i] * .98) { const k = d[i] * .98 / t; if (i) T[i - 1] *= k; T[i] *= k; } }
  for (let i = 0; i < n; i++) {
    if (T[i] < 5) { ligne(P[i].x, P[i].y, w0 + i); continue; } const k = 1 - T[i] / between(x, y, P[i].x, P[i].y).d; ligne(lerp(x, P[i].x, k), lerp(y, P[i].y, k), w0 + i);
    arc(T[i] / Math.tan(Math.abs(A[i]) * RAD / 2), c[i], A[i], w0 + i, 1);
  }
  return { S, L };
}
// Plus court chemin fait d'un arc, d'une droite et d'un arc, d'une position et d'un cap à d'autres (Dubins). Rend des segments, longueurs s à recaler.
export function rejoint(x, y, h, X, Y, H, R, w) {
  const k = scaleAt((y + Y) / 2), r = R / k, C = (x, y, h, g) => [x + g * r * Math.cos(h * RAD), y - g * r * Math.sin(h * RAD)]; let B = null;
  for (const g of [1, -1]) for (const e of [1, -1]) { // sens du premier et du second virage
    const [a, b] = C(x, y, h, g), [c, d] = C(X, Y, H, e), D = Math.hypot(c - a, d - b); let q = cap(a, b, c, d); if (g !== e) { if (D < 2 * r) continue; q += g * Math.asin(2 * r / D) * DEG; } else if (D < 1) q = h;
    const u = (wrap360((q - h) * g) + 1e-7) % 360, v = (wrap360((H - q) * e) + 1e-7) % 360, l = g === e ? D : Math.sqrt(D * D - 4 * r * r), L = (u + v) * RAD * r + l; if (!B || L < B.L) B = { L, g, e, a, b, c, d, q, u, v, l };
  }
  const S = [], arc = (cx, cy, g, h0, da) => da * RAD * R > 1 && S.push({ arc: 1, cx, cy, r, R, sg: g, h0: wrap360(h0), da: da * g, len: da * RAD * R, w, tour: 1 }), n = B.q * RAD, x0 = B.a - B.g * r * Math.cos(n), y0 = B.b + B.g * r * Math.sin(n);
  arc(B.a, B.b, B.g, h, B.u); if (B.l * k > 1) S.push({ x0, y0, x1: x0 + Math.sin(n) * B.l, y1: y0 + Math.cos(n) * B.l, c: wrap360(B.q), len: B.l * k, w, tour: 1 }); arc(B.c, B.d, B.e, B.q, B.v); return S;
}
// Circuit d'attente : p, le point ; c, route de rapprochement ; sg, 1 à droite, -1 à gauche ; R, rayon ; l, longueur des branches. c0 : route à l'arrivée sur le point.
export function hippodrome(p, c, sg, R, l, c0, w) {
  const k = scaleAt(p.y), a = c * RAD, u = [Math.sin(a) / k, Math.cos(a) / k], t = [Math.cos(a) * sg / k, -Math.sin(a) * sg / k], A = { x: p.x + t[0] * 2 * R, y: p.y + t[1] * 2 * R }, B = { x: A.x - u[0] * l, y: A.y - u[1] * l }, I = { x: p.x - u[0] * l, y: p.y - u[1] * l }, o = wrap360(c + 180);
  const vir = (cx, cy, h0) => ({ arc: 1, cx, cy, r: R / k, R, sg, h0, da: 180 * sg, len: Math.PI * R, w, tour: 1 }), dr = (P, Q, c) => ({ x0: P.x, y0: P.y, x1: Q.x, y1: Q.y, c, len: l, w, tour: 1 }), fin = [vir(I.x + t[0] * R, I.y + t[1] * R, o), { ...dr(I, p, c), bout: 1 }];
  if (Math.abs(wrap180(c0 - c)) < 3) return [vir(p.x + t[0] * R, p.y + t[1] * R, c), dr(A, B, o), ...fin]; return [...rejoint(p.x, p.y, c0, B.x, B.y, o, R, w), ...fin];
}
// Point, cap et courbure sur un segment, à u mètres de son début.
export function sur(g, u) {
  if (!g.arc) { const k = clamp(u / g.len, 0, 1); return { x: lerp(g.x0, g.x1, k), y: lerp(g.y0, g.y1, k), c: g.c, R: 0 }; }
  const h = g.h0 + g.da * clamp(u / g.len, 0, 1); return { x: g.cx - g.sg * g.r * Math.cos(h * RAD), y: g.cy + g.sg * g.r * Math.sin(h * RAD), c: wrap360(h), R: g.sg * g.R };
}
// Place de l'avion par rapport à un segment : u mètres parcourus, xt mètres à droite.
export function projette(g, x, y) {
  if (!g.arc) { const s = scaleAt((g.y0 + g.y1) / 2), dx = (x - g.x0) * s, dy = (y - g.y0) * s, S = Math.sin(g.c * RAD), C = Math.cos(g.c * RAD); return { u: dx * S + dy * C, xt: dx * C - dy * S }; }
  const dx = x - g.cx, dy = y - g.cy, h = Math.atan2(dx, dy) * DEG + 90 * g.sg, e = wrap180(h - g.h0 - g.da / 2) + g.da / 2; return { u: e * g.sg * RAD * g.R, xt: (g.r - Math.hypot(dx, dy)) * g.sg * scaleAt(g.cy) };
}

export class Trajet {
  constructor(ap) { this.ap = ap; this.dep = null; this.raz(); }
  raz() { this.hold = null; this.T = null; this.P = null; this.k = 0; this.s = this.xt = this.t = 0; this.crs = null; this.V = []; }
  get L() { return this.T ? this.T.L : 0; }
  get reste() { return Math.max(0, this.L - this.s); } // mètres jusqu'au seuil, virages compris
  // altitude (ft) et vitesse sol (m/s) prévues, a : mètres depuis le départ, b : mètres avant l'arrivée
  prevu(a, b, sol) {
    const f = this.ap.f, s = f.s, lent = s.fam === 'dr400', C = this.ap.rfl || s.cruiseAlt, h0 = sol ? f.d.alt / FT : Math.max(f.d.alt / FT, 0), hb = (this.ap.ils ? this.ap.ils.elev : 0) / FT, pm = lent ? 260 : s.ligne ? 330 : 420;
    const h = Math.max(0, Math.min(C, h0 + a / NM * pm, Math.max(hb + Math.min(b / NM, lent ? 1e3 : 9) * 318, lent ? 0 : this.profil(b) / FT))); let v = Math.min(s.cruise, h < 10000 && !s.supersonic ? 250 : 1e3); if (b < 32 * NM) v = Math.min(v, Math.max(s.vref + 12, lerp(s.vref + 25, s.ligne || s.mmo ? 230 : s.cruise, clamp((b / NM - 9) / 20, 0, 1)))); if (sol && a < 6 * NM) v = Math.min(v, Math.max(s.vy, s.vr + 20));
    const m = atmosphere(h * FT); return { h, v: Math.min(tasFromCas(v * KT, m), s.mCruise ? s.mCruise * m.a : 1e4) };
  }
  // repart de la position de l'avion, ou de la piste de départ tant qu'il n'a pas décollé
  part() {
    const ap = this.ap, f = ap.f, P = ap.plan, sol = f.onGround && !f.touch && this.dep; this.P = P; this.n = P.length; this.w = ap.wp; this.k = 0; this.s = this.xt = 0; if (this.hold) this.hold.tour = this.hold.fin = 0; if (ap.wp >= P.length || f.onGround && f.touch) { this.T = null; this.crs = null; return; }
    const o = this.o = sol ? { ...this.dep } : { x: f.x, y: f.y, hdg: f.d.gs > 15 ? f.d.trk : f.d.hdg, v: Math.max(30, f.d.gs) }, R = P.slice(ap.wp), d = R.map((p, i) => i ? between(R[i - 1].x, R[i - 1].y, p.x, p.y).d : between(o.x, o.y, p.x, p.y).d), tot = d.reduce((a, b) => a + b, 0); let a = 0; this.V = []; this.H = [];
    R.forEach((p, i) => { a += d[i]; const q = this.prevu(a, tot - a, sol), h = Math.min(Math.max(q.h, p.st && p.a0 || 0), p.a1 || 1e6); this.V[ap.wp + i] = p.v ? Math.min(q.v, tasFromCas(p.v * KT, atmosphere(h * FT))) : q.v; this.H[ap.wp + i] = h; }); if (sol) o.v = Math.max(f.s.vy * .85, f.s.vr + 15) * KT; else this.V[ap.wp] = this.vers(this.V[ap.wp], d[0]); this.w0 = ap.wp; this.bati();
  }
  vers(v, d) { const g = this.ap.f.d.gs, k = clamp((40 * NM - d) / (25 * NM), 0, 1); return g < 30 ? v : lerp(v, Math.max(g, this.ap.f.s.vref * KT * .9), k); } // plus le point est proche, plus la vraie vitesse compte
  bati() {
    const h = this.hold, P = this.P, w0 = this.w0, i = h ? P.indexOf(h.p) : -1; if (h && (i < w0 || i >= P.length - 1)) this.hold = null;
    if (!this.hold) this.T = construire(this.o, P.slice(w0), this.V.slice(w0), w0);
    else { // jusqu'au point, entrée et un tour, puis la suite de la route
      const s = this.ap.f.s, S = h.tour ? [] : construire(this.o, P.slice(w0, i + 1), this.V.slice(w0), w0).S, f = S[S.length - 1], z = f && sur(f, f.len), v = h.tour ? Math.max(35, this.ap.f.d.gs) * 1.05 : Math.max(35, Math.min(this.V[i], 240 * KT * 1.35)); h.R = rayon(v, s.fam === 'dr400' ? 18 : 23); h.l = v * (this.ap.f.d.alt > 14000 * FT ? 90 : 60);
      S.push(...hippodrome(h.p, h.crs, h.sg, h.R, h.l, h.tour ? h.crs : z ? z.c : h.crs, i)); S.push(...construire({ x: h.p.x, y: h.p.y, hdg: h.crs, v }, P.slice(i + 1), this.V.slice(i + 1), i + 1).S); let L = 0; for (const g of S) { g.s = L; L += g.len; } this.T = { S, L };
    }
    this.id = (this.id || 0) + 1; }
  cherche() { // segment où se trouve l'avion, toujours vers l'avant
    const S = this.T.S, f = this.ap.f; let q; if (!S.length) return; while (true) { q = projette(S[this.k], f.x, f.y); if (q.u > S[this.k].len && this.k < S.length - 1) { if (S[this.k].bout && this.hold) { const h = this.hold; h.tours++; if (h.fin) this.hold = null; else { h.tour = 1; this.w0 = S[this.k].w; this.bati(); this.k = 0; return this.cherche(); } } this.k++; } else break; }
    const g = S[this.k]; this.s = g.s + clamp(q.u, 0, g.len); this.xt = q.xt; this.fini = q.u > g.len; this.crs = sur(g, q.u).c; const w = Math.min(g.w + (g.fin && q.u > g.len / 2 ? 1 : 0), this.P.length - 1); if (w > this.ap.wp) this.ap.wp = this.w = w;
  }
  // attente sur un point du plan, avant la piste. sg : 1 virages à droite, -1 à gauche ; la route de rapprochement est celle de l'arrivée sur le point
  attend(p, sg = 1) {
    const ap = this.ap, i = ap.plan.indexOf(p); if (i < ap.wp || i >= ap.plan.length - 1) return false; if (!this.T) this.part(); let c = null; if (this.T) for (const g of this.T.S) if (g.w === i && !g.arc) c = g.c; const a = i > ap.wp ? ap.plan[i - 1] : ap.f; this.hold = { p, sg, crs: c ?? between(a.x, a.y, p.x, p.y).brg, tours: 0 }; this.part(); return true;
  }
  quitte() { const h = this.hold; if (!h) return; if (this.T && this.T.S[this.k] && this.T.S[this.k].tour) h.fin = true; else { this.hold = null; this.part(); } } // dans le circuit, l'avion finit son tour
  get enAttente() { const g = this.hold && this.T && this.T.S[this.k]; return !!(g && g.tour); }
  a(s) { const S = this.T.S; let i = this.k; while (i < S.length - 1 && s > S[i].s + S[i].len) i++; return sur(S[i], s - S[i].s); }
  step(dt) {
    const ap = this.ap, f = ap.f, P = ap.plan; if (!P.length) { this.T = null; this.P = P; this.crs = null; return; } if (P !== this.P || P.length !== this.n || ap.wp !== this.w) this.part(); if (f.onGround && !f.touch && this.dep) return; if (!this.T) { if (!f.onGround) this.part(); return; }
    this.cherche(); this.t += dt; if (this.t < 1) return; this.t = 0; const nav = ap.latOn && ap.lat === 'NAV', e = Math.abs(wrap180(f.d.trk - this.crs)), X = Math.abs(this.xt); if (f.onGround || this.fini && ap.wp === P.length - 1) return;
    if (nav ? X > 2.5 * NM || e > 120 && X > .5 * NM : X > (f.s.fam === 'dr400' ? .25 : .5) * NM || e > 50) { // écarté : la route repart de l'avion
      if (!nav) while (ap.wp < P.length - 1) { const p = P[ap.wp], q = P[ap.wp + 1]; if (between(f.x, f.y, p.x, p.y).d < 30 * NM && between(f.x, f.y, q.x, q.y).d < between(p.x, p.y, q.x, q.y).d) ap.wp++; else break; } return this.part();
    }
    const S = this.T.S, g = S[this.k], n = S[this.k + 1], w = ap.wp; if (g.tour || n && n.tour || g.arc || g.w !== w || !n || !n.arc) return; const d = g.len - (this.s - g.s); if (d < f.d.gs * 8) return; // rayon ajusté à la vitesse réelle, avant le virage
    if (!n.fin) { const v = f.d.gs * 1.06; if (this.o.hdg !== undefined && Math.abs(v - this.o.v) > 4) { this.o.v = v; this.bati(); this.k = 0; this.cherche(); } return; }
    const v = this.vers(this.V[w], d); if (Math.abs(v - this.V[w]) > 5) { this.V[w] = v; if (w + 1 < P.length) this.V[w + 1] = this.vers(this.V[w + 1], d + between(P[w].x, P[w].y, P[w + 1].x, P[w + 1].y).d * 1.5); this.o = { x: g.x0, y: g.y0 }; this.w0 = w; this.bati(); this.k = 0; this.cherche(); }
  }
  // consigne pour le pilote automatique : cap de la route visé et inclinaison du virage
  consigne() {
    const v = Math.max(30, this.ap.f.d.gs), q = this.a(this.s + v * 2.2), p = this.a(this.s + v * .6); return { trk: p.c - clamp(this.xt / Math.max(250, v * 9) * DEG, -45, 45), bank: q.R ? Math.atan(v * v / (G * q.R)) * DEG : 0 };
  }
  // courbe restante, en points Mercator : a, jusqu'au prochain point ; b, la suite
  courbe() {
    const T = this.T, f = this.ap.f, k = this.id + '/' + Math.round(this.s / 30) + '/' + this.ap.wp; if (!T || !T.S.length || this.fini) return VIDE; if (this.ck === k) return this.cc; this.ck = k; const a = [], b = []; let u = this.s;
    const put = (g, z) => { const q = sur(g, z), p = [q.x, q.y]; const w = g.w + (g.fin && z > g.len / 2 + .01 ? 1 : 0); if (w > this.ap.wp) { if (!b.length && a.length) b.push(a[a.length - 1]); b.push(p); } else a.push(p); };
    for (let i = this.k; i < T.S.length; i++) { const g = T.S[i], z0 = Math.max(0, u - g.s), m = g.arc ? Math.max(2, 2 * Math.ceil(Math.abs(g.da) / 8)) : 1; if (i === this.k) put(g, z0); for (let j = 1; j <= m; j++) { const z = g.len * j / m; if (z > z0) put(g, z); } } return this.cc = { a, b };
  }
  // liste des étapes : cap, distance (virages compris), altitude, durée (s) et carburant (kg) prévus
  etapes() {
    const T = this.T, O = [], f = this.ap.f; if (!T) return O; let d0 = 0, t = 0, u = 0, h0 = f.d.alt / FT, v0 = f.d.gs > 60 * KT ? f.d.gs : this.V[this.ap.wp]; for (let i = this.ap.wp; i < this.P.length; i++) { let e = null, c = null; for (const g of T.S) { if (g.w > i) break; if (g.w === i) { if (!g.arc) c = g.c; e = g.s + (g.fin ? g.len / 2 : g.len); } } if (e !== null) { const d = Math.max(0, e - this.s), h = this.H[i], v = this.V[i], l = Math.max(0, d - d0), r = (h - h0) / Math.max(1, l / NM); t += l / Math.max(25, (v + v0) / 2); u += l / NM * KG[f.s.id] * clamp(1 + r / (r > 0 ? 260 : 420), .35, 2.2); O.push({ i, p: this.P[i], d, c: c ?? T.S[0].c, h, t, u }); d0 = d; h0 = h; v0 = v; } } return O;
  }
  get pente() { return PENTE(this.ap.f.s); }
  // profil de descente : pente constante, avec un palier de 9 à 12 NM à 10 000 ft pour passer à 250 kt et 8 NM en bas pour sortir train et volets
  profil(r = this.reste) { const e = this.ap.ils ? this.ap.ils.elev : 0, q = PENTE(this.ap.f.s), p = PALIER(this.ap.f.s), r1 = 8 * NM + (Z1 - e) / q; return r < r1 ? e + Math.max(0, r - 8 * NM) * q : Z1 + Math.max(0, r - r1 - p) * q; } // altitude (m) à r mètres de l'arrivée
  debut() { // mètres d'ici au début de descente (T/D), ou null
    const ap = this.ap, f = ap.f; if (!this.T || !ap.ils || f.onGround || f.s.fam === 'dr400') return null; const h = f.d.alt - ap.ils.elev; if (h < 6000 * FT) return null; return this.reste - h / PENTE(f.s) - 8 * NM - (f.d.alt > Z1 ? PALIER(f.s) : 0);
  }
  descente() { const d = this.debut(); return d > 0 ? this.a(this.s + d) : null; }
}
const VIDE = { a: [], b: [] };
