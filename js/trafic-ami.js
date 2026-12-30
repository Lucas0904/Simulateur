// Trafic commun à une partie en ligne : un seul appareil (le « chef ») simule les avions virtuels et envoie ceux qui entourent chaque ami ; les autres les suivent.
// Le chef est le créateur de la partie s'il vole, sinon le premier des joueurs en vol ; s'il disparaît, un autre prend la suite.
import { RAD, clamp, wrap180, wrap360, scaleAt } from './geo.js';
const PH = ['parking', 'repoussage', 'roulage', 'attente', 'aligne', 'decollage', 'depart', 'route', 'arrivee', 'finale', 'atterrissage', 'degage'], VOL = /arrivee|finale|depart|route/, MUET = 8000, LOT = 26;
const r1 = v => Math.round(v * 10) / 10, now = () => performance.now(), court = (s, n = 16) => typeof s === 'string' && s.length <= n ? s : null;

export class Partage {
  // o : { TAILLE, D, LIV, Champ, nom(type) }
  constructor(T, o) { this.T = T; this.a = T.a; Object.assign(this, o); this.role = 'seul'; this.t0 = 0; this.src = null; this.ts = -1e9; this.A = new Map(); this.E = new Map(); this.q = 0; this.der = 0; this.pas = 0; }
  get O() { const O = this.a.online; return O && O.on ? O : null; }
  volent() { const O = this.O; return O ? [...O.F.values()].filter(f => f.fly && f.plane) : []; }
  rang() { // 0 : premier à devoir simuler le trafic
    const O = this.O, moi = O.net.id || '', L = this.volent().filter(f => f.tr !== false && now() - f.at < 7000).map(f => [f.lead ? 0 : 1, f.id]); L.push([O.lead ? 0 : 1, moi]); L.sort((p, q) => p[0] - q[0] || (p[1] < q[1] ? -1 : 1)); return L.findIndex(p => p[1] === moi);
  }
  recommence() { this.t0 = now(); if (this.role !== 'suit') this.role = 'seul'; this.A.clear(); } // nouveau vol du joueur
  // --- choix du rôle, à chaque image ; rend vrai si les avions viennent d'un ami
  tour() {
    const t = now(), saut = t - (this.vu || t) > 6000; this.vu = t; if (!this.O || this.a.phase !== 'fly') { if (this.role === 'suit') this.quitte(); this.role = 'seul'; this.t0 = t; return false; }
    if (saut) { this.t0 = t; if (this.role === 'chef') this.role = 'attend'; } // appli revenue de l'arrière-plan : un autre a pu prendre la suite
    if (t - this.ts < MUET && this.a.set.trafic !== false) { if (this.role !== 'suit') { this.T.vide(); this.role = 'suit'; } return true; }
    if (this.role === 'suit') { if (!this.volent().length) { this.quitte(); this.role = 'seul'; return false; } if (!this.perdu) { this.perdu = 1; this.t0 = t; } if (t - this.t0 < 1500 + this.rang() * 4000) return true; this.quitte(); this.role = 'chef'; return false; }
    if (!this.volent().length) { this.role = 'seul'; return false; } if (this.role === 'chef') return false;
    if (this.role === 'seul') { this.role = 'attend'; if (!this.T.neuve) this.t0 = t - 1000; } if (t - this.t0 > 3000 + this.rang() * 4000) this.role = 'chef'; return this.role === 'attend' && this.T.neuve ? null : false; // null : pas encore d'avions, on écoute d'abord
  }
  quitte() { this.A.clear(); this.perdu = 0; this.ts = -1e9; this.src = null; this.T.vide(); }

  // --- le chef envoie
  envoie() {
    const t = now(); if (this.role !== 'chef' || t - this.pas < 500) return; this.pas = t; const O = this.O, F = this.volent().filter(f => f.pos); if (!F.length || this.a.set.trafic === false) return; const lent = O.net.tresLent(), T = this.T, choix = new Set(); if (lent && t - this.der < 3000) return;
    for (const f of F) { const s = scaleAt(f.pos.y), x = f.pos.x, y = f.pos.y, L = [], Q = []; for (const a of T.avions) { const dx = Math.abs(a.x - x) * s; if (dx > 60000) continue; const d = Math.hypot(dx, (a.y - y) * s); if (a.phase !== 'parking') { if (d < 60000) L.push([d, a]); } else if (d < 9000) Q.push([d, a]); } const pr = (p, q) => p[0] - q[0]; /* d'abord ce qui bouge */ for (const [d, a] of [...L.sort(pr).slice(0, 50), ...Q.sort(pr).slice(0, 70)]) { choix.add(a); a.dAmi = a.tAmi === t ? Math.min(a.dAmi, d) : d; a.tAmi = t; } }
    const V = [], X = []; for (const [n, e] of this.E) if (!choix.has(e.a) || e.a.cache) { this.E.delete(n); X.push(n); }
    for (const a of choix) { let e = this.E.get(a.num); if (!e) this.E.set(a.num, e = { a, t: -1e9, s: -1e9, p: '' }); const p = a.phase + (a.rwy || '') + (a.poste ? a.poste.i : ''), g = a.phase === 'parking' ? 12000 : a.dAmi < 8000 ? 950 : a.dAmi < 25000 ? 1900 : 4500; if (e.p === p && t - e.t < g) continue; const st = t - e.s > 20000; e.t = t; e.p = p; if (st) e.s = t;
      const v = [a.num, Math.max(0, PH.indexOf(a.phase)), r1(a.x), r1(a.y), r1(a.alt), r1(a.hdg), r1(a.pitch), r1(a.bank), r1(a.gs), r1(a.vs), a.train > .5 ? 1 : 0, a.haut < 1 ? 1 : 0, a.rwy || 0, a.phase === 'parking' && a.poste ? a.poste.i : -1, a.ap || 0]; if (st) v.push([a.cs, a.ind, a.k, a.liv, a.de || 0, a.vers || 0, Math.round(a.f0 * 100) / 100]); V.push(v); }
    if (!V.length && !X.length && t - this.der < 2000) return; this.der = t; const k = this.a.ts || 1; do { O.net.trafic({ q: ++this.q, k, v: V.splice(0, LOT), x: X.splice(0, 80) }); } while (V.length);
  }
  // --- demandes d'un invité : un avion garé sur sa place ou son chemin, une finale interrompue par son contrôleur
  demande(o) {
    if (this.role !== 'chef') return; if (o.o === 'tout') { if (now() - (this.tt || 0) > 2500) { this.tt = now(); this.E.clear(); } return; } const a = this.T.avions.find(q => q.num === o.n); if (!a || !a.champ) return;
    if (o.o === 'part' && a.phase === 'parking' && a.poste && a.champ.actif) { this.T.evince(a.champ, a); this.T.liste(); } else if (o.o === 'remise' && Number.isFinite(o.c)) this.T.interrompt(a, wrap360(o.c));
  }

  // --- un ami envoie : vérifié champ par champ
  recu(id, o) {
    const O = this.O; if (!O || !o || typeof o !== 'object') return; if (o.o) return this.demande(o); const f = O.F.get(id); if (!f || !Array.isArray(o.v) || o.v.length > 60) return; const t = now();
    if (this.src !== id) { const s = O.F.get(this.src), vif = t - this.ts < MUET; if (vif && s && this.avant(s, f)) return; if (this.role === 'chef' && this.avant({ id: O.net.id, lead: O.lead }, f)) return; this.src = id; this.A.clear(); } // deux chefs : le premier dans l'ordre garde la main
    this.ts = t; this.perdu = 0; if (this.a.phase !== 'fly' || this.a.set.trafic === false) return; const q = +o.q || 0; for (const v of o.v) this.pose(v, q, t, clamp(+o.k || 0, 0, 16)); if (Array.isArray(o.x)) for (const n of o.x.slice(0, 90)) { const a = this.A.get(n); if (a && q > a.q) this.A.delete(n); }
  }
  avant(p, q) { return !!p.lead !== !!q.lead ? !!p.lead : p.id < q.id; }
  pose(v, q, t, k) {
    if (!Array.isArray(v) || v.length < 15 || !v.slice(0, 12).every(Number.isFinite)) return; const [n, ph, x, y, alt, hdg, pitch, bank, gs, vs, train, sol, rwy, po, ap] = v, st = v[15]; let a = this.A.get(n); if (!PH[ph] || Math.abs(x) > 2.1e7 || Math.abs(y) > 2.1e7 || alt < -500 || alt > 20000 || gs < 0 || gs > 700 || Math.abs(vs) > 200) return;
    if (!a) { if (!Array.isArray(st)) { if (t - (this.dq || 0) > 3000) { this.dq = t; this.O.net.trafic({ o: 'tout' }); } return; } if (this.A.size > 400) return; const [cs, ind, K, liv, de, vers, f0] = st, type = this.TAILLE[K]; if (!type || !this.LIV[type].includes(liv)) return; a = { id: 'T' + n, num: n, f0: +f0 || 0, cs: court(cs, 40) || 'Avion', ind: court(ind) || '', type, nomType: this.nom(type), liv, k: K, b: this.D[type].b, X: 0, Z: 0, champ: null, cache: false, q: -1, ami: null, de: court(de, 6), vers: court(vers, 6), go: 1e9, s: 0, ex: 0, ey: 0, ea: 0, eh: 0, w: 0, tr: t }; a.voie = { L: 1e9, en: u => [a.X + Math.sin(a.hdg * RAD) * u, a.Z - Math.cos(a.hdg * RAD) * u] }; this.A.set(n, a); } else if (q <= a.q) return;
    if (st) { a.de = court(st[4], 6); a.vers = court(st[5], 6); } const neuf = a.q < 0, phase = PH[ph], dt = (t - a.tr) / 1000; a.w = !neuf && dt > .4 && dt < 7 && phase !== 'parking' ? clamp(wrap180(hdg - a.h1) / dt, -25, 25) : 0; if (Math.abs(a.w) < .05) a.w = 0; a.h1 = hdg; a.q = q; a.tr = t; a.K = k; a.solA = !!sol && !VOL.test(phase);
    const s = scaleAt(y), X = a.x, Y = a.y; Object.assign(a, { tx: x, ty: y, ta: alt, th: wrap360(hdg), pitch2: clamp(pitch, -30, 30), bank2: clamp(bank, -45, 45), gs, vs, train, phase, rwy: court(rwy, 5), ap: court(ap, 6), po: Number.isInteger(po) ? po : -1 });
    if (neuf || Math.hypot(X - x, Y - y) * s > 600 || phase === 'parking' && Math.hypot(X - x, Y - y) * s > 60) { a.ex = a.ey = a.ea = a.eh = 0; a.x = x; a.y = y; a.alt = alt; a.hdg = a.th; a.pitch = a.pitch2; a.bank = a.bank2; } else { a.ex = X - x; a.ey = Y - y; a.ea = a.alt - alt; a.eh = wrap180(a.hdg - a.th); }
  }
  // --- l'invité fait avancer les avions entre deux messages, sans saut
  avance(dt) {
    const T = this.T, t = now(), C = T.C, ter = this.a.terrain, f = this.a.f, amorti = Math.exp(-dt / .9), L = [], pres = C ? [] : null;
    if (C) for (const p of C.R.postes) p.av = null;
    for (const a of this.A.values()) {
      const age = (t - a.tr) / 1000, park = a.phase === 'parking'; if (age > (park ? 45 : 16)) { this.A.delete(a.num); continue; } if (a.fuit > t) continue;
      if (!park && age < (a.solA ? 6 : 16)) { const h = dt * a.K; a.th = wrap360(a.th + a.w * dt); const s = scaleAt(a.ty), v = (a.phase === 'repoussage' ? -1 : 1) * a.gs * h / s; a.tx += Math.sin(a.th * RAD) * v; a.ty += Math.cos(a.th * RAD) * v; if (!a.solA) a.ta += a.vs * h; }
      a.ex *= amorti; a.ey *= amorti; a.ea *= amorti; a.eh *= amorti; a.x = a.tx + a.ex; a.y = a.ty + a.ey; a.hdg = wrap360(a.th + a.eh); const e = Math.min(1, dt * 1.5); a.pitch += (a.pitch2 - a.pitch) * e; a.bank += (a.bank2 - a.bank) * e;
      if (a.solA) { if (!(t < a.tz) || a.zs === undefined) { a.tz = t + (a.gs > .5 ? 60 : 2500); const A = a.ap && this.a.byId.get(a.ap), pr = !f || Math.hypot(a.x - f.x, a.y - f.y) < 2e4; a.zs = pr || !A ? ter.height(a.x, a.y) : A.elev; } a.alt = a.zs + this.D[a.type].bas; a.haut = 0; } else { a.alt = a.ta + a.ea; a.zs = undefined; const A = a.ap && this.a.byId.get(a.ap); a.haut = Math.max(2, a.alt - (A ? A.elev : 0)); }
      a.champ = null; a.poste = null; if (C && (a.ap === C.R.A.id || Math.hypot(a.x - C.R.A.x, a.y - C.R.A.y) * C.R.s < 12000)) { [a.X, a.Z] = C.R.loc(a.x, a.y); a.champ = C; if (park && a.ap === C.R.A.id && a.po >= 0 && C.R.postes[a.po]) { a.poste = C.R.postes[a.po]; a.poste.av = a; } pres.push(a); } L.push(a);
    }
    if (C) { C.avions = pres; C.pres = true; } T.avions = T.proches = L; for (const a of L) if (a.vueM !== 1) { a.vueM = 1; T.modele(a.type); } const Q = new Set(L); for (const a of T.avant || []) if (!Q.has(a)) a.dc = 1e9; T.avant = L;
  }
  chasse(a) { a.fuit = now() + 6000; if (a.poste) a.poste.av = null; this.O && this.O.net.trafic({ o: 'part', n: a.num }); this.T.avions = this.T.proches = this.T.avions.filter(q => q !== a); if (a.champ) a.champ.avions = a.champ.avions.filter(q => q !== a); }
  remise(a, cap) { if (!/arrivee|finale/.test(a.phase)) return false; this.O && this.O.net.trafic({ o: 'remise', n: a.num, c: Math.round(cap) }); return true; }
}
