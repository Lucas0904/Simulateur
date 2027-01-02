// Calculateur de vol des Airbus : pages, saisies et vitesse gérée. Sans dessin : l'écran et le clavier sont dans js/fms-ui.js.
// Pages d'après la documentation FlyByWire de l'A32NX (docs/AVIONS.md) ; l'A350 reprend les mêmes pages. Estimations signalées par « est. ».
import { FT, KT, NM, DEG, clamp, lerp, between, offset, wrap360, wrap180, xToLon, yToLat } from './geo.js';
import { etape } from './nav.js';

// est. : indice de coût habituel, vitesses ECON, altitude maximale selon la masse, forfaits de carburant (kg)
const AV = {
  a320: { ci: 30, clb: [270, .5, 310], m: [.76, .0004, .80], des: [265, .7, 330], rec: m => 39000 - (m - 65000) * .285, max: 39800, taxi: 200, fin: 1050, alt: 530, vmin: 118, ff: 2400 },
  a350: { ci: 50, clb: [280, .4, 320], m: [.84, .0002, .87], des: [275, .5, 320], rec: m => 41000 - (m - 200000) * .08, max: 43000, taxi: 450, fin: 2800, alt: 1150, vmin: 125, ff: 5600 },
  a380: { ci: 80, clb: [290, .35, 325], m: [.84, .0001, .87], des: [280, .5, 320], rec: m => 41000 - (m - 400000) * .05, max: 43000, taxi: 900, fin: 4700, alt: 1900, vmin: 125, ff: 11500 },
};
const TA = 5000, CLES = 'L1 L2 L3 L4 L5 L6 R1 R2 R3 R4 R5 R6'.split(' ');
const p3 = v => String(Math.round(wrap360(v)) || 360).padStart(3, '0'), hm = t => { const m = Math.round(t / 60) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0'); }, t1 = kg => (kg / 1000).toFixed(1), niv = h => h > TA ? 'FL' + String(Math.round(h / 100)).padStart(3, '0') : String(Math.round(h / 10) * 10);
const NON = 'NOT ALLOWED', FORM = 'FORMAT ERROR', HORS = 'ENTRY OUT OF RANGE', INC = 'NOT IN DATA BASE';

export const existe = id => !!AV[id];
// vitesse de décrochage estimée (kt) pour un cran de volets et une masse, même règle que l'échelle de vitesse du PFD
const vs = (s, i, m) => lerp(s.vs1, s.vs0, Math.min(1, i / (s.flaps.length - 1) * 1.35)) * Math.sqrt(m / s.Imass);

export class Fms {
  constructor(app) { this.a = app; this.raz(); }
  get id() { return this.a.f && this.a.f.s.id; }
  get ok() { return existe(this.id); }
  get alim() { const y = this.a.f && this.a.f.sys; return !y || y.niv === 2 || y.niv === 1 && this.id === 'a320'; } // sur batteries seules, seul le MCDU de l'A320 reste allumé
  get D() { return AV[this.id]; }

  // froid : les masses et les vitesses de décollage restent à entrer, comme sur un avion qui vient d'être mis sous tension
  raz(froid) {
    this.page = 'INIT'; this.haut = 0; this.sp = ''; this.msg = ''; this.rev = null; this.tmp = null; this.ph = 'PRE'; this.t = 0; this.v = [null, null, null]; this.flex = 0; this.conf3 = false; this.mini = null; this.vapp = null; this.zfw = null; this.bloc = null; this.qnh = this.temp = this.vent = null; this.thr = this.acc = null; this.cherche = null; this.arme = 0; this.min = null; this.pf = null; this.de = null;
    const a = this.a, f = a.f; if (!f || !existe(f.s.id)) return; this.ci = AV[f.s.id].ci; this.froid = !!froid; const o = a.cur && f.onGround ? a.cur.A : null; this.de = o; this.vol = a.atc && a.atc.cs && a.atc.cs.num ? 'FSM' + a.atc.cs.num : ''; this.base = (o ? o.elev : 0) / FT; this.thr = this.acc = Math.round((this.base + 1500) / 10) * 10;
    if (!froid) { this.v = this.calcV(); this.zfw = this.zfwReel(); this.bloc = f.fuel; }
    if (!f.onGround) this.ph = this.reste() < 25 && f.flap ? 'APPR' : f.d.vs < -3 ? 'DES' : 'CRZ'; if (this.ph === 'CRZ' && Math.abs(f.d.alt / FT - this.crz()) > 500) a.ap.rfl = Math.round(f.d.alt / FT / 1000) * 1000; // vol commencé en l'air : niveau actuel
  }

  // ---------- calculs ----------
  masse() { const f = this.a.f, L = this.a.ligne; return L && L.on && L.e === 'embarque' ? f.s.empty + L.v.charge + f.fuel : f.mass; } // pendant l'embarquement, masse du devis de chargement
  zfwReel() { return this.masse() - this.a.f.fuel; }
  calcV() { // V1, VR, V2 selon la masse ; est. d'après les vitesses de référence de l'avion
    const s = this.a.f.s, r = Math.max(this.D.vmin, Math.round(s.vr * Math.sqrt(this.masse() / s.Imass))); return [r - 5, r, r + s.v2 - s.vr];
  }
  crz() { return this.a.ap.rfl || this.a.f.s.cruiseAlt; }
  recMax() { return Math.round(Math.min(this.D.max, this.D.rec(this.masse())) / 100) * 100; }
  econ(k) { const [a, b, m] = this.D[k], v = Math.min(m, a + this.ci * b); return k === 'm' ? v : Math.round(v); }
  reste() { const t = this.a.ap.tr; return t.T ? t.reste / NM : 999; }
  E() { return this.a.ap.tr.etapes(); }
  arrivee() { const L = this.E(), e = L[L.length - 1]; return e ? { t: e.t, u: e.u, d: e.d / NM } : null; }
  masseArr() { const e = this.arrivee(); return this.masse() - (e && !this.a.f.onGround ? e.u : e && this.ph === 'PRE' ? e.u : 0); }
  vls(m = this.masseArr()) { const s = this.a.f.s, n = s.flaps.length - 1; return Math.round(vs(s, this.conf3 ? n - 1 : n, m) * 1.23); }
  ventSol() { const a = this.a; return this.vent || a.wx && a.wx.w || (a.S.wind ? [a.S.wind.d, a.S.wind.v] : [0, 0]); } // vent au sol à l'arrivée
  ventFace() { const v = this.ventSol(), t = this.a.arr && this.a.arr.t; return v && t ? v[1] * Math.cos(wrap180(v[0] - t.hdg) / DEG) : 0; }
  vappr(m) { return this.vapp || this.vls(m) + Math.round(clamp(this.ventFace() / 3, 5, 15)); } // VLS + 1/3 du vent de face, entre 5 et 15 kt
  refs(m = this.masse()) { const s = this.a.f.s; return { o: Math.round(vs(s, 0, m) * 1.38), s: Math.round(vs(s, 1, m) * 1.3), f: Math.round(vs(s, 2, m) * 1.24) }; }

  // Vitesse gérée (kt) : décollage, montée, croisière, descente, approche selon les volets
  cible() {
    const f = this.a.f, d = f.d, s = f.s, h = d.alt / FT, n = s.flaps.length - 1, mk = d.mach > .3 ? d.cas * this.econ('m') / d.mach : 999, v = this.v[2] || this.calcV()[2];
    if (this.ph === 'TO' || this.ph === 'PRE') return v + 10;
    if (this.ph === 'APPR') { const r = this.refs(); return f.flap >= (this.conf3 ? n - 1 : n) ? this.vappr(this.masse()) : f.flap >= 2 ? r.f : f.flap ? r.s : Math.min(250, r.o); }
    if (h < (this.ph === 'DES' ? 10700 : 9900)) return 250; return Math.round(Math.min(this.econ(this.ph === 'DES' ? 'des' : 'clb'), mk));
  }
  // poussée réduite FLX : manette entre 80 et 97 %, au décollage seulement. Rend la commande des moteurs, ou null. est. : 0,85 % de poussée par degré au-dessus de 30 °C, 25 % au plus
  reduit(thr) {
    const a = this.a, f = a.f; if (!this.flex || !this.ok || a.ap.athr || f.reverse || f.touch || !['PRE', 'TO'].includes(this.ph) || thr < .8 || thr > .97) return null; const e = f.s.engines[0], k = clamp(1 - .0085 * (this.flex - Math.max(30, f.d.atm ? f.d.atm.T - 273 : 15)), .75, 1); return ((k - e.idle) / (1 - e.idle)) ** (1 / 1.35);
  }
  // colonne poussée du PFD quand l'automanette est coupée
  fma() {
    const f = this.a.f, th = this.a.thr; if (!this.ok || this.a.ap.athr || !f.eng.some(e => e.on)) return null; if (f.touch) return null;
    if (['TO', 'PRE'].includes(this.ph) && th >= .8) return !f.onGround && f.d.alt / FT > this.thr ? 'LVR CLB' : this.reduit(th) !== null ? 'FLX +' + this.flex : th > .97 ? 'TOGA' : 'MAN THR'; return null;
  }

  pas(dt) {
    if (!this.ok || (this.t += dt) < .4) return; this.t = 0; const a = this.a, f = a.f, ap = a.ap, d = f.d, h = d.alt / FT, D = this.reste(), v = d.vs / FT * 60;
    if (f.onGround) { if (f.touch) { if (this.ph !== 'FIN') { this.ph = 'FIN'; ap.gere = false; } } else if (this.ph === 'PRE' && a.thr > .7 && d.gs > 5) { this.ph = 'TO'; this.pf = null; } else if (this.ph === 'TO' && a.thr < .3) this.ph = 'PRE'; }
    else if (this.ph === 'PRE' || this.ph === 'FIN') this.ph = 'TO'; else if (this.ph === 'TO' && h > this.acc) this.ph = 'CLB'; else if (ap.ver === 'TOGA') { this.ph = 'TO'; this.acc = ap.acc; ap.gere = false; }
    else if (this.ph === 'CLB' && Math.abs(h - this.crz()) < 250) this.ph = 'CRZ'; else if (['CLB', 'CRZ'].includes(this.ph) && v < -500 && (h < this.crz() - 1500 || D < 160)) this.ph = 'DES'; else if (this.ph === 'DES' && v > 500 && D > 60) this.ph = 'CLB';
    else if (['DES', 'CLB', 'CRZ'].includes(this.ph) && D < 16 && h < 9500 + (a.arr ? a.arr.A.elev / FT : 0) && this.ph !== 'CLB') this.ph = 'APPR';
    if (ap.gere && ap.athr) ap.spd = this.cible();
  }
  // pousse ou tire le bouton de vitesse
  gere(v = !this.a.ap.gere) { const ap = this.a.ap; if (!this.ok) return; if (v && !ap.athr) ap.toggle('spd'); ap.gere = v && ap.athr; if (ap.gere) ap.spd = this.cible(); }

  // ---------- route ----------
  mid() { const ap = this.a.ap; return this.tmp || ap.plan.slice(ap.wp).filter(p => p.er); }
  trouve(id, ref) { // point nommé, balise, ou point/route/distance ; à nom égal, le plus proche de la route
    const N = this.a.nav, f = this.a.f, r = ref || f; if (!N) return null; const m = /^([A-Z0-9]{1,5})\/(\d{1,3})\/(\d{1,3}(?:\.\d)?)$/.exec(id); if (m) { const b = this.trouve(m[1], ref); if (!b || +m[2] > 360) return null; const [x, y] = offset(b.x, b.y, +m[2], +m[3] * NM); return { id: m[1].slice(0, 3) + '01', k: 'P', x, y, er: 1 }; }
    let b = null, s = 1e12; for (const p of N.tous) if (p.id === id && p.k !== 'T') { const q = between(r.x, r.y, p.x, p.y).d; if (q < s) { s = q; b = p; } } return b ? etape(b) : null;
  }
  refait(M, t) { this.tmp = null; this.a.pdv.refait(M, t); this.a.ap.tr.part(); }

  // ---------- clavier ----------
  dit(m) { this.msg = m; return false; }
  touche(k) {
    if (!this.ok) return; if (CLES.includes(k)) return this.lsk(k);
    if (k === 'CLR') { if (this.msg) this.msg = ''; else this.sp = this.sp === 'CLR' ? '' : this.sp ? this.sp.slice(0, -1) : 'CLR'; return; }
    if (k === '+/-') { this.msg = ''; this.sp = this.sp.endsWith('-') ? this.sp.slice(0, -1) + '+' : this.sp.endsWith('+') ? this.sp.slice(0, -1) + '-' : this.sp + '-'; return; }
    if (k === 'UP' || k === 'DOWN') { const n = this.lignes ? this.lignes().length : 0, d = k === 'UP' ? 1 : -1; if (['F-PLN', 'DIR', 'PISTE'].includes(this.page)) this.haut = clamp(this.haut + d, 0, Math.max(0, (this.nb || n) - 1)); return; }
    if (k === 'LEFT' || k === 'RIGHT') { if (this.page === 'INIT') this.va('INITB'); else if (this.page === 'INITB') this.va('INIT'); else if (this.page === 'PERF') this.perf(k === 'RIGHT' ? 1 : -1); return; }
    if (k === 'AIRPORT') { this.va('F-PLN'); this.haut = Math.max(0, this.lignes().length - 1); return; }
    if (k === 'OVFY') return this.dit(NON);
    if (['F-PLN', 'INIT', 'DIR', 'PERF', 'PROG', 'DATA', 'RADNAV', 'FUEL', 'MENU'].includes(k)) { if (k === 'INIT' && this.moteurs()) return this.va('FUEL'); return this.va(k); }
    if (k === 'SEC' || k === 'ATC') { this.va('VIDE'); this.vide = k === 'SEC' ? 'SEC F-PLN' : 'ATC COMM'; return; }
    if (k === 'BACK') { this.msg = ''; this.sp = this.sp.slice(0, -1); return; }
    if (/^[A-Z0-9./ ]$/.test(k)) { this.msg = ''; if (this.sp === 'CLR') this.sp = ''; if (this.sp.length < 22) this.sp += k; }
  }
  va(p) { this.page = p; this.haut = 0; this.arme = 0; if (p === 'PERF') this.pf = null; if (p === 'DIR') this.cherche = null; }
  moteurs() { return this.a.f.eng.some(e => e.on); }
  phase() { return { PRE: 'TO', TO: 'TO', CLB: 'CLB', CRZ: 'CRZ', DES: 'DES', APPR: 'APPR', FIN: 'TO' }[this.ph]; }
  perf(d) { const L = ['TO', 'CLB', 'CRZ', 'DES', 'APPR'], i = L.indexOf(this.pf || this.phase()) + d; if (i >= Math.max(0, L.indexOf(this.phase())) && i < 5) this.pf = L[i]; this.arme = 0; }
  lsk(k) {
    const P = this.rend(), g = P.act && P.act[k], e = this.sp; if (this.msg) this.msg = ''; if (!g) { if (e) this.dit(NON); return; }
    const r = g(e === 'CLR' ? null : e, e === 'CLR'); if (r !== false) this.sp = typeof r === 'string' ? r : '';
  }
  nombre(e, a, b) { if (!/^[+-]?\d+(\.\d+)?$/.test(e)) return this.dit(FORM); const v = +e; return v < a || v > b ? this.dit(HORS) : v; }

  // ---------- pages ----------
  // Une page rend { t: titre, d: à droite du titre, l: { L1: [légende, texte, couleur, petit], … }, c: textes centrés, act: { L1: fonction(saisie, effacer) } }.
  // Couleurs : w blanc, c bleu (modifiable), g vert (calculé), a ambre (à entrer ou anormal), m magenta, y jaune (provisoire). « # » dessine une case vide.
  rend() { return this['p' + { 'F-PLN': 'Fpln', INIT: 'InitA', INITB: 'InitB', DIR: 'Dir', PERF: 'Perf', PROG: 'Prog', DATA: 'Data', STATUS: 'Status', POS: 'Pos', IRS: 'Pos', RADNAV: 'Rad', FUEL: 'Fuel', MENU: 'Menu', VIDE: 'Vide', LAT: 'Lat', PISTE: 'Piste', HOLD: 'Hold' }[this.page]](); }
  va_(p) { return () => { this.va(p); }; }

  pInitA() {
    const a = this.a, B = a.arr && a.arr.A, f = a.f, de = this.de ? this.de.id : '----', sol = f.onGround && !f.touch;
    return { t: 'INIT', d: '←→', l: {
      L1: ['CO RTE', '----------', 'w'], R1: ['FROM/TO', B ? `${de}/${B.id}` : '####/####', B ? 'c' : 'a'], L2: ['ALTN/CO RTE', '----/----------', 'w'], L3: ['FLT NBR', this.vol || '########', this.vol ? 'c' : 'a'], R3: ['', 'IRS INIT>', 'w'],
      L5: ['COST INDEX', String(this.ci), 'c'], L6: ['CRZ FL/TEMP', `${niv(this.crz()).padStart(5)}/${Math.round(15 - Math.min(36089, this.crz()) * .00198)}°`, 'c'], R6: ['TROPO', '36090', 'c', 1] },
    act: {
      R1: e => { const m = /^([A-Z]{4})\/([A-Z]{4})$/.exec(e || ''); if (!m) return this.dit(e ? FORM : NON); if (!sol || a.ligne.on) return this.dit(NON); if (this.de && m[1] !== this.de.id) return this.dit(NON); const A = a.byId.get(m[2]); if (!A) return this.dit(INC); if (A !== (a.arr && a.arr.A)) { a.ap.perso = false; a.arrival(A.id, null, true); this.tmp = null; } },
      L3: e => { if (!/^[A-Z0-9]{2,8}$/.test(e || '')) return this.dit(FORM); this.vol = e; }, R3: this.va_('POS'), L5: e => { const v = this.nombre(e || 'x', 0, 999); if (v === false) return false; this.ci = Math.round(v); },
      L6: e => { const m = /^(?:FL)?(\d{2,3})$/.exec((e || '').split('/')[0]); if (!m) return this.dit(FORM); return this.niveau(m[1] * 100); } } };
  }
  niveau(h) { // niveau de croisière, transmis au contrôle comme un niveau demandé
    const a = this.a, f = a.f, c = a.atc; if (h < 3000 || h > this.D.max) return this.dit(HORS); if (h > this.recMax()) return this.dit('CRZ ABOVE MAX FL'); if (c.on && c.carreau && !f.onGround && h < c.carreau(f.x, f.y)) return this.dit(HORS);
    a.ap.rfl = h; if (c.on && !c.vfr) { c.rfl = h; if (c.premier) c.premier = Math.min(c.premier, h); } a.ap.tr.part(); if (this.ph === 'CRZ' && Math.abs(h - f.d.alt / FT) > 300) this.ph = 'CLB';
  }
  pInitB() {
    const f = this.a.f, e = this.arrivee(), D = this.D, z = this.zfw, b = this.bloc, pr = z && b && e, rsv = pr ? e.u * .05 : 0, mini = this.min ?? D.fin + D.alt, ex = pr ? b - D.taxi - e.u - rsv - mini : 0, w = this.ventRoute(), T = '--.-', bon = this.moteurs();
    return { t: /^a3[58]0$/.test(this.id) ? 'FUEL&LOAD' : b ? 'INIT FUEL PREDICTION' : 'INIT', d: b ? '' : '←→', l: {
      L1: ['TAXI', t1(D.taxi), 'c', 1], R1: ['ZFW/ZFWCG', z ? `${t1(z)}/25.0` : (/^a3[58]0$/.test(this.id) ? '###.#' : '##.#') + '/##.#', z ? 'c' : 'a'], L2: ['TRIP/TIME', pr ? `${t1(e.u)}/${hm(e.t)}` : T + '/----', pr ? 'g' : 'w', 1], R2: ['BLOCK', b ? t1(b) : '##.#', b ? 'c' : 'a'],
      L3: ['RTE RSV/%', pr ? `${t1(rsv)}/5.0` : T + '/5.0', pr ? 'c' : 'w', 1], L4: ['ALTN/TIME', `${t1(D.alt)}/0015`, 'c', 1], R4: ['TOW/LW', pr ? `${t1(z + b - D.taxi)}/${t1(z + b - D.taxi - e.u)}` : '---.-/---.-', pr ? 'g' : 'w', 1], L5: ['FINAL/TIME', `${t1(D.fin)}/0030`, 'c', 1], R5: ['TRIP WIND', w, 'c', 1],
      L6: ['MIN DEST FOB', t1(mini), 'c', 1], R6: ['EXTRA/TIME', pr ? `${t1(ex)}/${hm(Math.max(0, ex) / D.ff * 3600)}` : T + '/----', pr ? ex < 0 ? 'a' : 'g' : 'w', 1] },
    act: {
      R1: x => { if (bon) return this.dit(NON); if (!x) return t1(this.zfwReel()) + '/25.0'; const v = this.nombre(x.split('/')[0], 10, 400); if (v === false) return false; if (Math.abs(v * 1000 - this.zfwReel()) > this.zfwReel() * .1) return this.dit(HORS); this.zfw = v * 1000; if (!this.v[0] && this.froid) this.msg = ''; },
      R2: x => { if (bon) return this.dit(NON); if (!x) return t1(f.fuel); const v = this.nombre(x, .5, f.s.fuel / 1000); if (v === false) return false; if (Math.abs(v * 1000 - f.fuel) > 350) return this.dit('CHECK FOB'); this.bloc = v * 1000; },
      L6: x => { const v = this.nombre(x || 'x', 0, 90); if (v === false) return false; this.min = v * 1000; } } };
  }
  ventRoute() { const a = this.a, B = a.arr && a.arr.t, w = a.S.wind; if (!B || !w) return 'HD000'; const c = Math.round(w.v * Math.cos(wrap180(w.d - between(a.f.x, a.f.y, B.x, B.y).brg) / DEG)); return (c >= 0 ? 'HD' : 'TL') + String(Math.abs(c)).padStart(3, '0'); }
  pFuel() {
    const f = this.a.f, e = this.arrivee(), D = this.D, on = this.moteurs(), mini = this.min ?? D.fin + D.alt, fob = f.fuel, sol = f.onGround && !f.touch, x = e ? fob - e.u : 0, rsv = sol && e ? e.u * .05 : 0, ex = e ? x - mini - rsv - (sol ? D.taxi : 0) : 0, B = this.a.arr && this.a.arr.A, pr = on && e;
    return { t: 'FUEL PRED', l: { L1: ['AT    ' + (sol ? 'TIME' : 'UTC '), `${B ? B.id : '----'}  ${pr ? hm(sol ? e.t : this.a.hour * 3600 + e.t) : '----'}`, pr ? 'g' : 'w'], R1: ['EFOB', pr ? t1(x) : '--.-', pr ? x < mini ? 'a' : 'g' : 'w'], L2: ['', '----  ----', 'w'], R2: ['', '--.-', 'w'],
      L3: ['RTE RSV/%', pr && sol ? `${t1(rsv)}/5.0` : '--.-/-.-', 'c', 1], R3: ['ZFW/ZFWCG', this.zfw ? `${t1(this.zfw)}/25.0` : '##.#/##.#', this.zfw ? 'c' : 'a'], L4: ['ALTN/TIME', `${t1(D.alt)}/0015`, 'c', 1], R4: ['FOB', on ? t1(fob) + '/FF+FQ' : '--.-/-----', on ? 'c' : 'w', 1], L5: ['FINAL/TIME', `${t1(D.fin)}/0030`, 'c', 1], R5: ['GW/CG', on ? `${t1(this.masse())}/25.0` : '--.-/--.-', on ? 'g' : 'w', 1],
      L6: ['MIN DEST FOB', t1(mini), 'c', 1], R6: ['EXTRA/TIME', pr ? `${t1(ex)}/${hm(Math.max(0, ex) / D.ff * 3600)}` : '--.-/----', pr ? ex < 0 ? 'a' : 'g' : 'w', 1] },
    act: { R3: x => { if (!x) return t1(this.zfwReel()) + '/25.0'; const v = this.nombre(x.split('/')[0], 10, 400); if (v === false) return false; if (Math.abs(v * 1000 - this.zfwReel()) > this.zfwReel() * .1) return this.dit(HORS); this.zfw = v * 1000; }, L6: x => { const v = this.nombre(x || 'x', 0, 90); if (v === false) return false; this.min = v * 1000; } } };
  }

  // plan de vol : le point quitté, puis les étapes avec heure, vitesse et altitude prévues
  lignes() {
    const a = this.a, ap = a.ap, f = a.f, sol = f.onGround && !f.touch; if (this.tmp) { let x = f.x, y = f.y; const F = ap.plan.filter((p, i) => i >= ap.wp && !p.er); return [...this.tmp, ...F].map(p => { const b = between(x, y, p.x, p.y); x = p.x; y = p.y; return { p, id: p.id, c: b.brg, d: b.d / NM, y: 1 }; }); }
    const L = [], E = this.E(), t0 = sol ? 0 : a.hour * 3600, r = this.crz(), av = ap.wp > 0 ? ap.plan[ap.wp - 1] : null; if (sol && this.de) L.push({ id: this.de.id + (a.cur && a.cur.q ? a.cur.q.e ? a.cur.q.r.he : a.cur.q.r.le : ''), t: 0, v: this.v[0], h: this.base, de: 1 }); else if (av) L.push({ id: av.id, de: 1 });
    let d0 = 0, h0 = f.d.alt / FT, fait = 0; const td = ap.tr.debut(), vit = (h, q) => q === E.length - 1 ? this.vappr() : h < 10000 ? 250 : h > 28000 ? '.' + Math.round(this.econ('m') * 100) : this.econ('clb');
    E.forEach((e, q) => {
      if (!fait && h0 < r - 300 && e.h > r - 300) { fait = 1; const k = clamp((r - h0) / Math.max(1, (e.h - h0) * 1.3), .15, .95); L.push({ id: '(T/C)', ps: 1, h: r, v: vit(r), t: t0 + lerp(q ? E[q - 1].t : 0, e.t, k) }); }
      if (td > d0 && td <= e.d) { const k = (td - d0) / Math.max(1, e.d - d0); L.push({ id: '(T/D)', ps: 1, h: r, v: vit(r), t: t0 + lerp(q ? E[q - 1].t : 0, e.t, k) }); }
      L.push({ i: e.i, p: e.p, id: e.p.id + (q === E.length - 1 && a.arr ? a.arr.t.name : ''), c: e.c, d: (e.d - d0) / NM, t: t0 + e.t, h: e.h, v: vit(e.h, q), on: e.i === ap.wp }); d0 = e.d; h0 = e.h; }); return L;
  }
  pFpln() {
    const L = this.lignes(), n = this.nb = L.length, l = {}, act = {}, e = this.arrivee(), B = this.a.arr && this.a.arr.A, sol = this.a.f.onGround && !this.a.f.touch, T = !!this.tmp; if (!n) return { t: 'F-PLN', l: { L2: ['', '---F-PLN DISCONTINUITY--', 'w'] }, act: {} }; this.haut = Math.min(this.haut, n - 1);
    for (let k = 0; k < 5; k++) { const q = L[this.haut + k]; if (!q) { if (this.haut + k === n) l['L' + (k + 1)] = ['', '------END OF F-PLN------', 'w']; continue; } const col = T ? 'y' : q.on ? 'w' : 'g', via = q.p && q.p.via ? q.p.via : q.c !== undefined ? 'C' + p3(q.c) + '°' : '';
      l['L' + (k + 1)] = [via, q.id, q.ps ? 'g' : col]; l['M' + (k + 1)] = [q.d !== undefined ? `${q.d < 10 ? q.d.toFixed(1) : Math.round(q.d)}NM` : k ? '' : sol ? 'TIME' : 'UTC', q.t !== undefined ? hm(q.t) : '', 'g']; l['R' + (k + 1)] = [k ? '' : 'SPD/ALT', q.h !== undefined ? `${q.v || '---'}/${niv(q.h).padStart(5)}` : '', 'g'];
      if (q.ps) continue; act['L' + (k + 1)] = (x, clr) => this.modifie(q, x, clr); act['R' + (k + 1)] = () => this.dit(NON); }
    if (T) { l.L6 = ['TMPY', '←ERASE', 'a']; l.R6 = ['TMPY', 'INSERT*', 'a']; act.L6 = () => { this.tmp = null; }; act.R6 = () => { const M = this.tmp; this.refait(M, 'Plan de vol modifié'); this.haut = 0; }; }
    else { l.L6 = ['DEST', B ? B.id + this.a.arr.t.name : '----', 'w']; l.M6 = [sol ? 'TIME' : 'UTC', e ? hm(sol ? e.t : this.a.hour * 3600 + e.t) : '----', 'w']; l.R6 = ['DIST  EFOB', e ? `${Math.round(e.d)}  ${t1(this.a.f.fuel - e.u)}` : '----  --.-', e && this.a.f.fuel - e.u < (this.min ?? this.D.fin + this.D.alt) ? 'a' : 'w']; act.L6 = x => { if (x) return this.dit(NON); this.rev = { dest: 1, id: B ? B.id : '' }; this.va('LAT'); }; }
    return { t: T ? 'TMPY' : this.haut ? '' : L[0].de ? 'FROM' : '', tc: T ? 'y' : 'w', d: this.vol, l, act };
  }
  modifie(q, x, clr) {
    const M = this.mid().slice(), i = M.indexOf(q.p); if (clr) { if (i < 0) return this.dit(NON); if (!this.a.f.onGround && this.a.ap.latOn && this.a.ap.lat === 'NAV' && q.on) return this.dit('USE DIR KEY'); M.splice(i, 1); return this.applique(M, `${q.id} retiré de la route`); }
    if (!x) { if (q.de && !q.p) return this.dit(NON); this.rev = q; return this.va('LAT'); }
    if (q.de) return this.dit(NON); if (i < 0 && M.length && q.p !== this.suite()) return this.dit(NON); const p = this.trouve(x, q.p); if (!p) return this.dit(/^[A-Z0-9/.]+$/.test(x) ? INC : FORM); if (M.some(r => r.id === p.id && Math.abs(r.x - p.x) < 9)) return this.dit(NON); M.splice(i < 0 ? M.length : i, 0, p); return this.applique(M, `${p.id} ajouté à la route`);
  }
  suite() { return this.a.ap.plan.slice(this.a.ap.wp).find(p => !p.er); } // première étape calculée après la route
  applique(M, t) { if (this.tmp) { this.tmp = M; return; } this.refait(M, t); }
  pLat() {
    const q = this.rev, a = this.a, dest = q.dest || q.p === a.ap.plan[a.ap.plan.length - 1], er = q.p && this.mid().includes(q.p), H = a.ap.tr.hold, l = { L6: ['', '←RETURN', 'w'] }, act = { L6: this.va_('F-PLN') };
    if (dest) { l.R1 = ['', 'ARRIVAL>', 'w']; act.R1 = this.va_('PISTE'); }
    else { if (q.p && !this.tmp) { l.L3 = ['', H && H.p === q.p ? '←HOLD EXIT' : '←HOLD', 'w']; act.L3 = () => { if (H && H.p === q.p) { a.ap.tr.quitte(); return this.va('F-PLN'); } this.sens = 1; this.va('HOLD'); }; }
      if (er) { l.R3 = ['NEXT WPT', '[    ]', 'c']; act.R3 = x => { if (!x) return this.dit(FORM); const M = this.mid().slice(), i = M.indexOf(q.p), j = M.findIndex((r, n) => n > i && r.id === x); if (j > 0) this.tmp = [...M.slice(0, i + 1), ...M.slice(j)]; else { const p = this.trouve(x, q.p); if (!p) return this.dit(INC); M.splice(i + 1, 0, p); this.tmp = M; } this.va('F-PLN'); }; } }
    const p = q.p && !dest ? q.p : a.arr && a.arr.t; return { t: 'LAT REV', d: (q.p ? q.p.id : q.id), l: { ...l, ...(p ? { C1: ['', coord(p), 'g'] } : {}) }, act };
  }
  pHold() {
    const q = this.rev, a = this.a, h = a.f.d.alt > 14000 * FT; return { t: 'HOLD AT', d: q.id, l: { L1: ['INB CRS', p3(q.c ?? a.f.d.trk) + '°', 'g'], L2: ['TURN', this.sens > 0 ? 'R' : 'L', 'c'], L3: ['TIME/DIST', h ? '1.5/----' : '1.0/----', 'g'], L6: ['', '←RETURN', 'w'], R6: ['', 'INSERT*', 'a'] },
      act: { L2: x => { if (x && x !== 'L' && x !== 'R') return this.dit(FORM); this.sens = x ? x === 'R' ? 1 : -1 : -this.sens; }, L6: this.va_('F-PLN'), R6: () => { a.pdv.attente(q.p, this.sens); this.va('F-PLN'); } } };
  }
  pPiste() { // choix de la piste d'arrivée
    const a = this.a, A = a.arr && a.arr.A, l = { L6: ['', '←RETURN', 'w'] }, act = { L6: this.va_('F-PLN') }; if (!A) return { t: 'ARRIVAL', l, act }; const L = A.rw.filter(r => r.surf === 'H').flatMap(r => [r.le, r.he].map(n => ({ n, r }))); this.nb = L.length; this.haut = Math.min(this.haut, Math.max(0, L.length - 4));
    l.L1 = ['APPR', a.arr.t.name, 'g']; L.slice(this.haut, this.haut + 4).forEach(({ n, r }, k) => { const i = a.nav && a.nav.ilsDe(A.id, n), on = n === a.arr.t.name, c = 'L' + (k + 2); l[c] = [k ? '' : 'APPR  AVAILABLE', `${on ? ' ' : '←'}${i ? 'ILS' : 'RNV'}${n}`, on ? 'g' : 'c']; l['R' + (k + 2)] = ['', `${Math.round(r.len)}M`, 'c', 1]; act[c] = () => { if (on) return; a.arrival(A.id, n, true); if (!a.f.onGround && a.ap.latOn) a.ap.lat = 'NAV'; this.va('F-PLN'); }; });
    return { t: 'ARRIVAL TO', d: A.id, l, act };
  }
  pDir() {
    const a = this.a, L = this.E().filter(e => e.p.er || !this.mid().length), l = { L1: ['*DIR TO', this.cherche ? this.cherche.id : '[     ]', this.cherche ? 'y' : 'c'] }, act = {}; this.nb = L.length; this.haut = Math.min(this.haut, Math.max(0, L.length - 1));
    act.L1 = x => { if (!x) { if (!this.cherche) return this.dit(FORM); return this.direct(this.cherche); } const p = this.trouve(x); if (!p) return this.dit(INC); return this.direct(p); };
    L.slice(this.haut, this.haut + 5).forEach((e, k) => { const c = 'L' + (k + 2); l[c] = [k ? '' : 'F-PLN WPTS', '←' + e.p.id, 'c']; l['R' + (k + 2)] = ['', `${Math.round(between(a.f.x, a.f.y, e.p.x, e.p.y).d / NM)}NM`, 'g', 1]; act[c] = () => this.direct(e.p); }); return { t: 'DIR TO', l, act };
  }
  direct(p) { const a = this.a; if (a.f.onGround) return this.dit(NON); a.pdv.direct(p, a.ap.plan.findIndex((q, n) => n >= a.ap.wp && q.id === p.id && Math.abs(q.x - p.x) < 9)); this.tmp = null; this.va('F-PLN'); }

  pPerf() {
    const a = this.a, f = a.f, ap = a.ap, act0 = this.phase(), P = this.pf || act0, on = P === act0 && this.ph !== 'FIN', l = {}, act = {}, sel = ap.athr && !ap.gere, L = ['TO', 'CLB', 'CRZ', 'DES', 'APPR'];
    if (P === 'TO') { const n = this.v, bx = v => v ? [String(v), 'c'] : ['###', 'a'], r = this.refs(), s = f.s; ['V1', 'VR', 'V2'].forEach((t, i) => { l['L' + (i + 1)] = [t, ...bx(n[i])]; act['L' + (i + 1)] = x => { if (!['PRE'].includes(this.ph)) return this.dit(NON); if (!x) return String(this.calcV()[i]); const v = this.nombre(x, 90, 200); if (v === false) return false; const w = [...n]; w[i] = Math.round(v); if (w[0] && w[1] && w[0] > w[1] || w[1] && w[2] && w[1] > w[2]) return this.dit('V1/VR/V2 DISAGREE'); this.v = w; }; });
      l.C1 = ['FLP RETR', `F=${r.f}`, 'g']; l.C2 = ['SLT RETR', `S=${r.s}`, 'g']; l.C3 = ['CLEAN', `O=${r.o}`, 'g']; l.R1 = ['RWY', a.cur && a.cur.q ? a.cur.q.e ? a.cur.q.r.he : a.cur.q.r.le : '--', 'g']; l.L4 = ['TRANS ALT', String(TA), 'c', 1]; l.R3 = ['FLAPS/THS', `${s.toFlap || 1}/UP0.0`, 'c']; l.R4 = ['FLEX TO TEMP', this.flex ? this.flex + '°' : '[ ]°', 'c']; l.L5 = ['THR RED/ACC', `${this.thr}/${this.acc}`, 'c', 1]; l.R5 = ['ENG OUT ACC', String(Math.round((this.base + 1500) / 10) * 10), 'g', 1];
      act.R4 = (x, clr) => { if (this.ph !== 'PRE') return this.dit(NON); if (clr) { this.flex = 0; return; } const v = this.nombre((x || 'x').replace(/^F/, ''), 30, 70); if (v === false) return false; this.flex = Math.round(v); };
      act.L5 = x => { const m = /^(\d{3,5})?(?:\/(\d{3,5}))?$/.exec(x || ''); if (!m || !x) return this.dit(FORM); const t = m[1] ? +m[1] : this.thr, c = m[2] ? +m[2] : this.acc; if (t < this.base + 400 || c < t || c > 15000) return this.dit(HORS); this.thr = t; this.acc = c; }; }
    else if (P === 'APPR') { const w = this.ventSol(), r = this.refs(this.masseArr()), B = a.arr && a.arr.A, pres = this.reste() < 180, q = Math.round(a.S.qnh || 1013), T = Math.round((f.d.atm ? f.d.atm.T : 288) - 273 + .0065 * (f.d.alt - (B ? B.elev : 0)));
      l.L1 = ['QNH', this.qnh || (pres ? '####' : '[  ]'), this.qnh || !pres ? 'c' : 'a']; act.L1 = x => { if (!x) return String(q); const v = this.nombre(x, 745, 1100); if (v === false) return false; this.qnh = String(Math.round(v)); }; l.L2 = ['TEMP', this.temp || (pres ? '###°' : '[ ]°'), this.temp || !pres ? 'c' : 'a']; act.L2 = x => { if (!x) return String(T); const v = this.nombre(x, -60, 60); if (v === false) return false; this.temp = Math.round(v) + '°'; };
      l.L3 = ['MAG WIND', `${p3(w[0])}°/${String(Math.round(w[1])).padStart(3, '0')}`, 'c', this.vent ? 0 : 1]; act.L3 = (x, clr) => { if (clr) { this.vent = null; return; } const m = /^(\d{1,3})\/(\d{1,3})$/.exec(x || ''); if (!m || +m[1] > 360) return this.dit(FORM); this.vent = [+m[1], +m[2]]; }; l.L4 = ['TRANS FL', 'FL060', 'c', 1]; l.L5 = ['VAPP', String(this.vappr()), 'c', this.vapp ? 0 : 1]; act.L5 = (x, clr) => { if (clr) { this.vapp = null; return; } const v = this.nombre(x || 'x', 90, 200); if (v === false) return false; this.vapp = Math.round(v); };
      l.C1 = ['FLP RETR', `F=${r.f}`, 'g']; l.C2 = ['SLT RETR', `S=${r.s}`, 'g']; l.C3 = ['CLEAN', `O=${r.o}`, 'g']; l.C4 = ['VLS', String(this.vls()), 'g']; l.R1 = ['FINAL', a.arr ? (ap.ils && ap.ils.ident ? 'ILS' : 'RNV') + a.arr.t.name : '-----', 'g']; const mi = this.mini;
      l.R2 = ['BARO', mi && mi.t === 'BARO' ? String(mi.h) : '[   ]', 'c']; l.R3 = ['RADIO', mi && mi.t === 'RADIO' ? String(mi.h) : '[   ]', 'c']; const dec = (t, lo, hi) => (x, clr) => { if (clr) { this.mini = null; return; } const v = this.nombre(x || 'x', lo, hi); if (v === false) return false; this.mini = { t, h: Math.round(v) }; }, e0 = (B ? B.elev : 0) / FT; act.R2 = dec('BARO', Math.round(e0) + 100, Math.round(e0) + 5000); act.R3 = dec('RADIO', 0, 700);
      l.R4 = ['LDG CONF', this.conf3 ? 'CONF3' : '*CONF3', 'c']; l.R5 = ['', this.conf3 ? '*FULL' : 'FULL', 'c']; act.R4 = () => { this.conf3 = true; }; act.R5 = () => { this.conf3 = false; }; }
    else { const k = P === 'CLB' ? 'clb' : P === 'DES' ? 'des' : 'm', m = '.' + Math.round(this.econ('m') * 100), e = this.arrivee(); l.L1 = ['ACT MODE', on && sel ? 'SELECTED' : 'MANAGED', 'g']; l.L2 = ['CI', String(this.ci), 'c']; l.L3 = ['MANAGED', P === 'CRZ' ? m : `${this.econ(k)}/${m}`, 'g']; act.L2 = x => { const v = this.nombre(x || 'x', 0, 999); if (v === false) return false; this.ci = Math.round(v); };
      if (on) { l.L4 = ['SELECTED', sel ? String(Math.round(ap.spd)) : '---', 'g']; act.L3 = () => { this.gere(true); if (!ap.gere) return this.dit(NON); }; } l.R1 = ['DES EFOB', e ? t1(f.fuel - e.u) : '--.-', e ? 'g' : 'w']; if (P === 'CRZ') { const d = ap.tr.debut(); l.R2 = ['TO T/D', d > 0 ? `${Math.round(d / NM)}NM` : '---', 'g']; l.R4 = ['DES CABIN RATE', '-350FT/MN', 'c', 1]; } else l.R2 = ['PRED TO', niv(ap.alt), 'c']; }
    const i = L.indexOf(P), j = L.indexOf(act0); if (i > j) { l.L6 = ['PREV', '←PHASE', 'w']; act.L6 = () => this.perf(-1); } else if (on && !['TO', 'APPR'].includes(P)) { l.L6 = [this.arme ? 'CONFIRM' : 'ACTIVATE', this.arme ? '←APPR PHASE*' : '←APPR PHASE', this.arme ? 'a' : 'c']; act.L6 = () => { if (!this.arme) { this.arme = 1; return; } this.arme = 0; this.ph = 'APPR'; this.pf = null; }; } if (i < 4) { l.R6 = ['NEXT', 'PHASE>', 'w']; act.R6 = () => this.perf(1); }
    return { t: { TO: 'TAKE OFF', APPR: 'APPR' }[P] || P, tc: on ? 'g' : 'w', d: P === 'TO' ? '' : '', l, act };
  }
  pRad() {
    const a = this.a, R = a.radio, [u, v] = R.r, I = a.ap.ils, D = R.adf.b, q = r => r.b ? `${r.b.id}/${(r.b.f / 1000).toFixed(2)}` : '[ ]/[  ]', q2 = r => r.b ? `${(r.b.f / 1000).toFixed(2)}/${r.b.id}` : '[  ]/[ ]', crs = r => r.b ? p3(r.crs) + '°' : '[ ]';
    const cale = i => (x, clr) => { if (clr) { R.regle(i, null); return; } if (!x) return this.dit(FORM); const k = x.replace(/\//g, ''), n = parseFloat(k), L = a.nav ? a.nav.b.filter(b => (i === 2 ? b.k === 'N' : b.k === 'V' || b.k === 'D') && (b.id === k || n && Math.abs((i === 2 ? b.f : b.f / 1000) - n) < .003)) : []; if (!L.length) return this.dit(INC); L.sort((p, r) => between(a.f.x, a.f.y, p.x, p.y).d - between(a.f.x, a.f.y, r.x, r.y).d); R.regle(i, L[0]); }, ax = r => x => { const v = this.nombre(x || 'x', 0, 360); if (v === false || !r.b) return v === false ? false : this.dit(NON); r.auto = false; r.crs = v % 360; r.main = 1; R.calcule(r); };
    return { t: 'RADIO NAV', l: { L1: ['VOR1/FREQ', q(u), 'c', u.auto ? 1 : 0], R1: ['FREQ/VOR2', q2(v), 'c', v.auto ? 1 : 0], L2: ['CRS', crs(u), 'c', u.main ? 0 : 1], R2: ['CRS', crs(v), 'c', v.main ? 0 : 1], L3: ['ILS/FREQ', I && I.ident ? `${I.ident}/${I.f.toFixed(2)}` : '[ ]/[  ]', 'c', 1], L4: ['CRS', I && I.ident ? p3(I.hdg) + '°' : '[ ]', 'c', 1], L5: ['ADF1/FREQ', D ? `${D.id}/${D.f}` : '[ ]/[  ]', 'c', R.adf.auto ? 1 : 0] }, act: { L1: cale(0), R1: cale(1), L2: ax(u), R2: ax(v), L5: cale(2) } };
  }
  pProg() {
    const a = this.a, f = a.f, e = this.arrivee(), rec = this.recMax(), c = this.cherche, b = c && between(f.x, f.y, c.x, c.y), tr = a.ap.tr, h = this.ph === 'DES' && tr.T ? Math.round((f.d.alt - tr.profil()) / FT / 10) * 10 : null;
    return { t: { PRE: 'PREFLIGHT', TO: 'TO', CLB: 'ECON CLB', CRZ: 'ECON CRZ', DES: 'ECON DES', APPR: 'APPR', FIN: 'DONE' }[this.ph], tc: 'g', d: this.vol, l: { L1: ['CRZ', niv(this.crz()), 'c'], C1: ['OPT', niv(Math.min(rec, Math.floor((rec - 1500) / 1000) * 1000)), 'g'], R1: ['REC MAX', niv(rec), 'm'], ...(h !== null ? { L2: ['VDEV', (h > 0 ? '+' : '') + h + 'FT', 'g'] } : {}), R2: ['DIST TO DEST', e ? Math.round(e.d) + 'NM' : '---', 'g'],
      L4: ['  BRG /DIST', b ? `${p3(b.brg)}°/${(b.d / NM).toFixed(1)}` : '---°/----.-', b ? 'g' : 'w'], R4: ['TO', c ? c.id : '[     ]', 'c'], L6: ['REQUIRED', '2.0NM', 'c'], C6: ['ACCUR', 'HIGH', 'g'], R6: ['ESTIMATED', '0.05NM', 'g'] },
    act: { L1: x => { const m = /^(?:FL)?(\d{2,3})$/.exec(x || ''); if (!m) return this.dit(FORM); return this.niveau(m[1] * 100); }, R4: (x, clr) => { if (clr) { this.cherche = null; return; } const p = this.trouve(x || ''); if (!p) return this.dit(INC); this.cherche = p; } } };
  }
  pData() { return { t: 'DATA INDEX', l: { L1: ['POSITION', '←MONITOR', 'w'], L4: ['', '←A/C STATUS', 'w'] }, act: { L1: this.va_('POS'), L4: this.va_('STATUS') } }; }
  pStatus() { return { t: { a350: 'A350-900', a380: 'A380-841' }[this.id] || 'A320-251N', l: { L1: ['ENG', { a350: 'TRENT XWB-84', a380: 'TRENT 970-84' }[this.id] || 'LEAP-1A26', 'g'], L2: ['NAV DATA', 'FRANCE 2013', 'c'], L6: ['', '←RETURN', 'w'] }, act: { L6: this.va_('DATA') } }; }
  pPos() {
    const f = this.a.f, y = f.sys, on = !y || !y.irs; return { t: 'POSITION MONITOR', l: { L1: ['FMGC', on ? coord(f) : '----.--/-----.--', on ? 'g' : 'w'], L2: ['GPIRS', on ? coord(f) : '----.--/-----.--', on ? 'g' : 'w'], L3: ['IRS 1+2+3', on ? 'NAV' : y.sw.irs ? `ALIGN ${Math.round((1 - y.irs) * 100)}%` : 'OFF', on ? 'g' : 'a'], R3: ['GS/TRK', on ? `${Math.round(f.d.gs / KT)}/${p3(f.d.trk)}°` : '---/---°', on ? 'g' : 'w'], L6: ['', '←RETURN', 'w'] }, act: { L6: this.va_('INIT') } };
  }
  pMenu() { return { t: 'MCDU MENU', l: { L1: ['', '←FMGC', 'g'] }, act: { L1: this.va_('INIT') } }; }
  pVide() { return { t: this.vide, l: { L3: ['', 'PAGE NON SIMULÉE', 'a'] }, act: {} }; }
}
const coord = p => { const la = yToLat(p.y), lo = xToLon(p.x), q = (v, n, a, b) => { const x = Math.abs(v), d = Math.floor(x); return String(d).padStart(n, '0') + ((x - d) * 60).toFixed(1).padStart(4, '0') + (v < 0 ? b : a); }; return q(la, 2, 'N', 'S') + '/' + q(lo, 3, 'E', 'W'); };
