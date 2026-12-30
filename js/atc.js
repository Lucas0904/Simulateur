// Contrôle aérien : contrôleurs successifs, clairances, guidage radar, séparation et surveillance du pilote.
// Données : js/atc-donnees.js. Phrases : js/atc-phrases.js. Écran radio : js/atc-ui.js. Sources : docs/ATC.md
import { planifie } from './nav.js';
import { RAD, KT, FT, NM, clamp, wrap180, wrap360, between, offset, scaleAt } from './geo.js';
import { relief } from './approches.js';
import { dire, fausser, ALPHA, TA, p3 } from './atc-phrases.js';
import { publie } from './circuits.js';
import { PT, TERRAINS, nomDe, organe, atisDe, service, centre, meilleur, cote, espace, attente, frequences } from './atc-donnees.js';

const IND = { a320: { nom: 'France Sim', num: '417' }, a350: { nom: 'France Sim', num: '086' }, falcon8x: { imm: 'F-HSIM' }, tbm930: { imm: 'F-HTBS' }, rafale: { nom: 'Rapace', num: '21' }, dr400: { imm: 'F-GSRK' }, dr500: { imm: 'F-HLMD' } };
const TYPE = { a320: 'A320', a350: 'A350', falcon8x: 'Falcon 8X', tbm930: 'TBM', rafale: 'Rafale', dr400: 'DR400', dr500: 'DR500' };
const VIT = { a320: [220, 180, 160], a350: [220, 180, 160], falcon8x: [220, 180, 160], rafale: [250, 200, 160], tbm930: [170, 140, 120], dr400: [100, 85, 70], dr500: [120, 100, 75] }; // vitesses demandées en guidage
const mille = v => Math.ceil(v / 1000 - .05) * 1000, sens = (h, c) => wrap180(h - c) > 0 ? ['à droite', 'right'] : ['à gauche', 'left'];
const VENT = ['au nord', 'au nord-est', "à l'est", 'au sud-est', 'au sud', 'au sud-ouest', "à l'ouest", 'au nord-ouest'], WIND = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], secteur = b => { const i = Math.round(b / 45) % 8; return [VENT[i], WIND[i]]; };
export const DEFAUT = { niveau: 'assiste', langue: 'fr', voix: 'ctl', copilote: true, panneau: true };

const HORS = new Set(['a', 'o', 'ui', 'etats', 'tg', 'tv', 'err', 'cfgs']);
const naut = n => `${n} nautique${n > 1 ? 's' : ''}`;
const AVANT = ['prevol', 'repousse', 'roulage', 'attente'], posteCourt = p => p.nom.replace(/^Poste /, '');
export class Atc {
  constructor(app) {
    this.a = app; this.o = Object.assign({}, DEFAUT, app.store.get('atc', {})); this.log = []; this.dep = new Map(); this.res = new Map(); this.cfgs = new Map(); this.vus = new Map(); this.on = false; frequences();
  }
  regle(k, v) { this.o[k] = v; this.a.store.set('atc', this.o); this.maj = 1; }
  get en() { return this.o.langue === 'en' ? 1 : 0; }

  // ---------- pistes en service ----------
  config(A) { // face à l'ouest ou à l'est pour Roissy et Orly, avec préférence à l'ouest par vent faible
    const T = TERRAINS[A.id]; if (!T) return null; const f = this.cfgs.get(A.id); if (f) return T[f]; const [d, k] = this.a.wx.w, arr = Math.cos((d - T.cap) * RAD) * k; return T[arr < -4 ? 'est' : 'ouest'];
  }
  parMer(A) { // Nice : le relief est trop près de l'axe des 22 pour s'y présenter en ligne droite ; on arrive par la mer tant que le vent arrière ne dépasse pas 15 kt
    if (A.id !== 'LFMN') return null; const [d, k] = this.a.wx.w; return Math.cos((d - 43) * RAD) * k > -15 ? { arr: '04L', dep: '04R' } : null;
  }
  pistes(id) { const A = this.a.byId.get(id); if (!A) return null; const m = this.parMer(A); if (m) return { dep: [m.dep], arr: [m.arr] }; const c = this.config(A); if (c) return { dep: [...c.dep], arr: [...c.arr] }; const q = this.a.bestEnd(A), n0 = q.e ? q.r.he : q.r.le, T = this.a.trafic, n = T && T.parallele ? T.parallele(A, n0) : n0; return { dep: [n], arr: [n] }; }
  piste(A, arr, dx, dy) { // piste attribuée, ou null si le terrain n'a pas de règle propre
    const m = this.parMer(A); if (m) return arr ? m.arr : m.dep; const c = this.config(A); if (!c) return null; const L = arr ? c.arr : c.dep; if (L.length < 2 || dx === undefined) return L[0]; const T = TERRAINS[A.id];
    if (arr) return L.find(n => cote(A, n) === (dy > A.y ? 'nord' : 'sud')); const s = meilleur(A, [...T.sid.nord, ...T.sid.sud], dx, dy); return L.find(n => cote(A, n) === (T.sid.nord.includes(s.id) ? 'nord' : 'sud'));
  }
  sortie(A, B) { // piste de départ selon la destination
    if (!this.config(A)) return null; return B && B !== A ? this.piste(A, 0, B.x, B.y) : null;
  }
  face(A, n) { const T = TERRAINS[A.id]; if (!T) return; for (const k of ['ouest', 'est']) if ([...T[k].dep, ...T[k].arr].some(r => parseInt(r) === parseInt(n))) this.cfgs.set(A.id, k); } // le choix du joueur fixe le sens

  // ---------- début d'un vol ----------
  debut(p) {
    const a = this.a, f = a.f, s = f.s; this.etats = []; this.tg = this.tv = undefined; this.log = []; this.file = []; this.due = null; this.suite = null; this.parle = 0; this.rates = 0; this.vus.clear(); this.dep.clear(); this.res.clear(); this.cfgs.clear(); this.dit = new Set(); this.ecarts = []; this.av = {}; this.t = 0; this.tk = 0; this.urg = false; this.on = true; this.dejaDit = 0; try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { }
    const A = a.cur.A, sol = p.start === 'rwy' || p.start === 'poste', B = a.arr ? a.arr.A : A; this.vfr = s.fam === 'dr400'; this.cs = p.vol && IND[s.id].num ? { nom: 'France Sim', num: p.vol.num } : IND[s.id]; this.lettre = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(a.hour * 2 + a.day) % 26]; this.sq = this.vfr ? '7000' : String(1000 + Math.floor(Math.random() * 3) * 1000 + Math.floor(Math.random() * 6 + 1) * 100 + Math.floor(Math.random() * 8) * 10 + Math.floor(Math.random() * 8));
    this.A = sol ? A : null; this.B = B; this.rwD = sol ? a.cur.q.e ? a.cur.q.r.he : a.cur.q.r.le : null; this.rwA = a.arr ? a.arr.t.name : null; this.choisie = !!p.rwTo; if (this.rwD) this.face(A, this.rwD); if (p.rwTo && this.rwA) this.face(B, this.rwA); this.cl = {}; this.u = null; this.prochain = null;
    this.tour = sol && this.vfr && B === A; this.route();
    if (p.fail) { this.ph = 'vol'; this.cl.alt = null; this.u = this.vfr ? organe(this.pres(), 'afis') || organe(this.pres(), 'auto') : centre(f.lat, f.lon); return; }
    if (sol) {
      if (this.vfr) { const k = service(A); this.u = organe(A, k); this.ph = 'aligne'; }
      else { this.cl.alt = this.premier; this.u = organe(A, 'tour', this.rwD) || organe(A, 'afis') || organe(A, 'auto'); this.ph = 'aligne'; }
      if (a.poste) { this.ph = 'prevol'; this.u = null; } else if (!this.vfr) this.note(`Clairance reçue avant l'alignement : ${nomDe(B)}${this.sid ? `, départ ${this.sid.id}` : ''}, piste ${this.rwD}, montée initiale {n${this.premier}}, transpondeur ${this.sq}.`);
    } else if (p.start === 'air') { this.ph = this.vfr ? 'vol' : 'croisiere'; this.cl.alt = Math.round(f.d.alt / FT / 1000) * 1000; if (this.vfr) this.u = organe(A, 'auto'); else { this.u = centre(f.lat, f.lon); this.rfl = this.cl.alt; } }
    else { const d = +p.start.slice(1) || 10; this.ph = 'finale'; this.cl.app = this.rwA; this.cl.alt = null; if (this.vfr) { this.u = organe(B, service(B)); this.ph = 'integre'; this.pos = 'finale'; } else if (d > 6 && (organe(B, 'fin', this.rwA) || organe(B, 'app', this.rwA))) { this.u = organe(B, 'fin', this.rwA) || organe(B, 'app', this.rwA); this.note(`Autorisé approche ILS piste ${this.rwA}.`); } else { this.u = organe(B, service(B), this.rwA); this.av.tour = 1; } }
    this.maj = 1;
  }
  pres() { return this.a.ui.near(); }
  route() { // points de sortie et d'arrivée, niveau de croisière
    const a = this.a, f = a.f, s = f.s, A = this.A, B = this.B, loc = !A || A === B, o = A || { x: f.x, y: f.y }, D = between(o.x, o.y, B.x, B.y); this.sid = this.iaf = null; if (this.vfr) return;
    const TD = A && TERRAINS[A.id], TB = TERRAINS[B.id]; if (TD && !loc) { const L = A.id === 'LFPG' ? TD.sid[cote(A, this.rwD)] : TD.sid.sud; this.sid = meilleur(A, L, B.x, B.y); } if (TB && (!loc || !A) && D.d > 45 * NM) this.iaf = meilleur(B, TB.iaf, o.x, o.y);
    const n = D.d / NM, impair = D.brg >= 90 && D.brg < 270; let r = n < 60 ? 9000 : n < 100 ? 14000 : n < 160 ? 20000 : n < 260 ? 28000 : n < 400 ? 34000 : 38000; r = Math.min(r, s.cruiseAlt, s.ceil - 2000); r = Math.floor(r / 1000) * 1000; if ((r / 1000 % 2 === 1) !== impair) r -= 1000; if (loc && A) r = Math.max(mille((A.elev / FT) + 4000), 5000);
    this.rfl = A ? Math.max(r, this.mva(A.x, A.y)) : r; const base = A ? Math.max(mille(A.elev / FT + 4000), this.mva(A.x, A.y)) : 0; this.premier = A ? Math.min(this.rfl, A.id === 'LFPO' && /^2/.test(this.rwD) ? 7000 : TD ? 8000 : Math.max(6000, base)) : 0;
    if (a.ap.plan.length && !loc) planifie(a, { nav: 1, sid: this.sid, iaf: this.iaf }); a.ap.rfl = this.rfl;
  }
  mva(x, y, r = 6) { // altitude minimale de guidage, d'après le relief chargé
    const T = this.a.terrain; let m = 0; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const k = r * NM / 2 / scaleAt(y), X = x + i * k, Y = y + j * k, t = T.best(9, X, Y, false); if (t) m = Math.max(m, T.sample(t, X, Y)); } return Math.max(3000, mille((m / FT) + (m > 1500 ? 2000 : 1000)));
  }

  carreau(x, y) { // altitude minimale d'un carreau fixe d'environ 5 NM : la même d'une seconde à l'autre
    const P = 12000, i = Math.floor(x / P), j = Math.floor(y / P), k = i + ',' + j, C = this.carreaux || (this.carreaux = new Map()); if (C.has(k)) return C.get(k); const T = this.a.terrain; let m = 0, vu = true;
    for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) { const X = (i + (a + .5) / 10) * P, Y = (j + (b + .5) / 10) * P, t = T.best(9, X, Y, false); if (t) m = Math.max(m, T.sample(t, X, Y)); else vu = false; }
    const h = Math.max(3000, mille(m / FT + (m > 1500 ? 2000 : 1000))); if (vu) C.set(k, h); return h;
  }
  devantRelief(M) { // altitude minimale sur les M nautiques à venir, sur la route suivie et vers l'arrivée
    const f = this.a.f, k = NM / scaleAt(f.y), L = this.dist(), v = f.d.trk * RAD, w = between(f.x, f.y, this.B.x, this.B.y).brg * RAD; let m = 0;
    for (let q = 0; q <= M; q += 3) for (const e of [-3, 0, 3]) { const P = r => this.carreau(f.x + (Math.sin(r) * q + Math.cos(r) * e) * k, f.y + (Math.cos(r) * q - Math.sin(r) * e) * k); if (q <= L) m = Math.max(m, P(w)); if (q && q <= Math.min(M, 15)) m = Math.max(m, P(v)); } return m;
  }
  couloir(t, a, D) { // altitude minimale une fois aligné : relief à 1 NM de part et d'autre de l'axe, de l'avion à l'interception
    const T = this.a.terrain; let m = 0; for (let q = Math.max(3, Math.min(D - 3, a)); q <= a + 1; q += 1) for (const e of [-1, 0, 1]) { const [X, Y] = this.pt(t, q, e), k = T.best(9, X, Y, false); if (k) m = Math.max(m, T.sample(k, X, Y)); } return Math.ceil((m / FT + 1200) / 500) * 500;
  }

  // ---------- messages ----------
  // de : 'ctl' contrôleur, 'moi' pilote, 'autre' un autre avion, 'note' information. t : [français, anglais]
  ecrire(de, t, cs = this.cs, u = this.u, court = this.court) {
    const e = this.en, m = { de, u: u ? u.nom[e] : '', f: u && u.f, h: this.a.hour, txt: dire(t[e] || t[0], e, 0, cs, court) }; this.log.push(m); if (this.log.length > 60) this.log.shift(); this.maj = 1;
    const v = this.o.voix, a = this.a, son = de !== 'note' && v !== 'non' && a.ts <= 2 && (de === 'ctl' || v === 'tout'); const dur = son ? 1.2 + m.txt.length * .072 : de === 'note' ? 0 : 1.4 + m.txt.length * .018; this.parle = Math.max(this.parle, 0) + dur;
    if (son) a.snd.radio(dire(t[e] || t[0], e, 1, cs, court), e ? 'en-GB' : 'fr-FR', de === 'ctl' ? (u ? u.nom[0] : '') : de === 'moi' ? 'pilote' : cs.nom || cs.imm, () => { this.parle = Math.min(this.parle, .3); }); return m;
  }
  note(t) { this.ecrire('note', [t, t]); }
  // Message du contrôleur. rb : collationnement attendu ; ok : effet une fois collationné.
  ctl(t, rb, ok, x = {}) { const m = { t, rb, ok, ...x, u: x.u || this.u }; if (x.vite) { this.file = this.file.filter(q => q.garde); this.due = null; this.file.unshift(m); this.parle = Math.min(this.parle, .4); } else this.file.push(m); }
  moi(t, puis, delai = 0) { this.file.push({ moi: 1, t, ok: puis }); this.maj = 1; }
  debite(dt) { // un message à la fois, dans l'ordre
    this.parle -= dt; const auto = this.o.niveau === 'assiste';
    if (this.due) { this.due.w += dt; if (auto && this.parle <= 0 && this.due.w > .8) this.collationne(); else if (!auto && this.parle <= 0) { this.due.s += dt; if (this.due.s > 22) { this.due.s = 0; this.due.n++; if (this.due.n > 2) { this.fautif('radio', 'Aucune réponse à la radio'); const d = this.due; this.due = null; this.ecrire('ctl', [`{i}, ${d.u ? d.u.nom[0] : ''}, pas de réponse, je considère le message reçu`, `{i}, ${d.u ? d.u.nom[1] : ''}, no reply, transmitting blind`]); d.ok && d.ok(); } else this.ecrire('ctl', this.due.n === 1 ? [`{i}, ${this.due.u ? this.due.u.nom[0] : ''}, me recevez-vous ? ${this.due.t[0].replace('{i}, ', '')}`, `{i}, ${this.due.u ? this.due.u.nom[1] : ''}, do you read? ${this.due.t[1].replace('{i}, ', '')}`] : this.due.t); } } return; }
    if (this.parle > 0 || !this.file.length) return; const m = this.file.shift(); if (m.moi) { this.ecrire('moi', m.t); this.court = true; m.ok && m.ok(); return; }
    if (m.si && !m.si()) return; this.ecrire('ctl', m.t, this.cs, m.u); if (m.rb) { this.due = { ...m, w: 0, s: 0, n: 0, choix: null }; if (!auto && this.a.ts > 1) { this.a.ts = 1; this.a.ui.toast('Message du contrôle : le temps revient à la normale'); } } else m.ok && m.ok(); this.maj = 1;
  }
  choix() { // mode expert : trois collationnements, un seul juste
    const d = this.due; if (!d) return null; if (d.choix) return d.choix; const L = [d.rb], e = this.en; for (let i = 0; i < 12 && L.length < 3; i++) { const g = fausser(d.rb[0]); if (!g) break; const h = [g, g]; if (e) { let k = 0; const V = [...g.matchAll(/\{\w[^}]*\}/g)].map(q => q[0]), O = [...d.rb[0].matchAll(/\{\w[^}]*\}/g)].map(q => q[0]), j = V.findIndex((q, n) => q !== O[n]); h[1] = d.rb[1].replace(O[j], V[j]); } if (!L.some(q => q[e] === h[e])) L.push(h); }
    return d.choix = L.map(t => ({ t, ok: t === d.rb, s: Math.random() })).sort((a, b) => a.s - b.s);
  }
  collationne(i) {
    const d = this.due; if (!d) return; const c = i === undefined ? { t: d.rb, ok: true } : this.choix()[i], fin = t => [t[0] + ', {i}', t[1] + ', {i}']; this.due = null; this.ecrire('moi', fin(c.t)); this.court = true;
    if (!c.ok) { this.fautif('collationnement', 'Collationnement faux'); this.file.unshift({ ...d, t: ['{i}, négatif, je répète : ' + d.t[0].replace('{i}, ', ''), '{i}, negative, I say again: ' + d.t[1].replace('{i}, ', '')] }); return; } d.ok && d.ok(); this.maj = 1;
  }
  repete() { const d = this.due; if (!d) return; this.ecrire('moi', ['Répétez, {i}', 'Say again, {i}']); this.due = null; this.file.unshift(d); }
  fautif(k, t) { if (this.t - (this.av['f' + k] ?? -99) < 40) return; this.av['f' + k] = this.t; this.ecarts.push(t); }

  // Transfert à un autre organisme, puis premier contact.
  vers(u, x) { if (!u || this.u && u.f === this.u.f && u.nom[0] === this.u.nom[0]) { if (u && x && x.contact) { this.u = u; x.contact(); } return; } this.ctl([`{i}, contactez ${u.nom[0]} {f${u.f}}`, `{i}, contact ${u.nom[1]} {f${u.f}}`], [`{f${u.f}}, au revoir`, `{f${u.f}}, goodbye`], () => { this.prochain = { u, ...x }; this.pw = 0; this.maj = 1; }, { u: this.u }); }
  passe(f) { // le pilote affiche la fréquence et appelle
    const n = this.prochain; if (!n) return; if (f && f !== n.u.f) { this.fautif('frequence', 'Mauvaise fréquence'); this.note('Aucune réponse sur {f' + f + '}. La fréquence donnée était une autre.'); return; } this.prochain = null; this.u = n.u; this.court = false; this.chf = null; n.contact && n.contact(); this.maj = 1;
  }
  freqs() { return this.chf || (this.chf = [this.prochain.u.f, this.prochain.u.f + (Math.random() < .5 ? 100 : -100), this.prochain.u.f + (Math.random() < .5 ? 1000 : -1000)].sort(() => Math.random() - .5)); }
  salut(suite, e2) { const u = this.u; return [`${u.nom[0]}, {i}, bonjour, ${suite}`, `${u.nom[1]}, {i}, hello, ${e2}`]; }

  // Ordre composé : cap, niveau, vitesse, approche, direct
  ordre(o, x = {}) {
    const f = this.a.f, alt = f.d.alt / FT, F = [], E = [], RF = [], RE = [], q = Math.round(this.a.wx.qnh);
    if (o.direct) { F.push(`direct {p${o.direct.nom || o.direct.id}}`); E.push(`direct {p${o.direct.nom || o.direct.id}}`); RF.push(`direct {p${o.direct.nom || o.direct.id}}`); RE.push(`direct {p${o.direct.nom || o.direct.id}}`); }
    if (o.hdg !== undefined) { const s = sens(o.hdg, this.cl.hdg ?? f.d.hdg); const g = Math.abs(wrap180(o.hdg - f.d.hdg)) < 4; F.push(g ? `maintenez {h${o.hdg}}` : `tournez ${s[0]} {h${o.hdg}}`); E.push(g ? `fly {h${o.hdg}}` : `turn ${s[1]} {h${o.hdg}}`); RF.push(g ? `{h${o.hdg}}` : `${s[0]} {h${o.hdg}}`); RE.push(g ? `{h${o.hdg}}` : `${s[1]} {h${o.hdg}}`); }
    if (o.alt) { const d = o.alt < alt - 150, h = Math.abs(o.alt - alt) < 150, z = o.alt <= TA && !this.av.qnh ? `, {q${q}}` : ''; if (z) this.av.qnh = 1; F.push(`${h ? 'maintenez' : d ? 'descendez' : 'montez'} {n${o.alt}}${z}`); E.push(`${h ? 'maintain' : d ? 'descend' : 'climb'} {n${o.alt}}${z}`); RF.push(`${h ? 'maintenons' : d ? 'descendons' : 'montons'} {n${o.alt}}${z}`); RE.push(`${h ? 'maintaining' : d ? 'descending' : 'climbing'} {n${o.alt}}${z}`); }
    if (o.spd) { const g = f.d.cas > o.spd + 4; F.push(`${g ? 'réduisez' : 'maintenez'} {k${o.spd}}${o.app ? " jusqu'à 4 nautiques" : ''}`); E.push(`${g ? 'reduce speed' : 'maintain'} {k${o.spd}}${o.app ? ' until 4 miles' : ''}`); RF.push(`{k${o.spd}}${o.app ? " jusqu'à 4 nautiques" : ''}`); RE.push(`{k${o.spd}}${o.app ? ' until 4 miles' : ''}`); }
    if (o.app) { const n = this.typeApp(); F.push(`autorisé approche ${n} piste {r${this.rwA}}`); E.push(`cleared ${n} approach runway {r${this.rwA}}`); RF.push(`autorisé approche ${n} piste {r${this.rwA}}`); RE.push(`cleared ${n} approach runway {r${this.rwA}}`); }
    const pf = x.avant || ['', '']; this.ctl([`{i}, ${pf[0]}${F.join(', ')}`, `{i}, ${pf[1]}${E.join(', ')}`], [RF.join(', '), RE.join(', ')], () => { this.applique(o); x.ok && x.ok(); }, x);
  }
  typeApp() { const r = this.a.arr && this.a.arr.t.rw; return r && (r.ap.size === 2 || r.len > 1900) && r.lit ? 'ILS' : 'RNP'; }
  applique(o) { // la clairance entre en vigueur ; le copilote règle le pilote automatique si on le veut
    const c = this.cl, a = this.a, ap = a.ap, f = a.f; if (o.hdg !== undefined) { c.hdg = o.hdg; c.dir = null; c.th = this.t; } if (o.direct) { c.dir = o.direct; c.hdg = undefined; } if (o.alt) { c.alt = o.alt; c.ta = this.t; } if (o.spd) { c.spd = o.spd; c.tv = this.t; } if (o.libre) c.spd = undefined; if (o.app) { c.app = this.rwA; } if (!this.o.copilote) return;
    if (o.hdg !== undefined && (ap.lat !== 'LOC' || !ap.app)) { ap.hdg = o.hdg; ap.lat = 'HDG'; if (!ap.latOn) ap.set.hdg = true; } if (o.direct) { let i = ap.plan.findIndex(w => w.id === o.direct.id); if (i < 0) { ap.plan.splice(ap.wp, 0, { ...o.direct }); i = ap.wp; } ap.direct(i); if (ap.on && ap.lat !== 'LOC') ap.lat = 'NAV'; }
    if (o.alt && !ap.gsCap) { const d = o.alt - f.d.alt / FT; ap.alt = o.alt; if (!ap.altOn) ap.set.alt = true; else if (d < 0 && ap.ver === 'DES') ap.tot = true; else if (ap.ver === 'TOGA') ; else if (Math.abs(d) > 100) { ap.ver = 'VS'; ap.vsOn = true; ap.vs = d > 0 ? (f.s.fbw ? f.d.alt > 6500 ? 1200 : 2000 : 1100) : (f.s.fbw ? -1500 : -900); } } if (o.spd) { ap.gere = false; ap.spd = o.spd; if (!ap.athr) ap.set.spd = true; } if (o.app && ap.ils) { ap.app = true; }
  }

  // ---------- trafic ----------
  avions() { // avions du trafic et amis en ligne, sous la même forme
    const a = this.a, L = []; if (a.trafic && a.trafic.avions) L.push(...(a.trafic.proches || a.trafic.avions)); if (a.online && a.online.F) for (const f of a.online.F.values()) if (f.pos && f.fly) { const v = f.pos.v; L.push({ id: 'ami-' + f.id, cs: { nom: f.name, num: '' }, type: f.plane, x: f.pos.x, y: f.pos.y, alt: f.pos.h, hdg: wrap360(Math.atan2(v.x, -v.z) / RAD), gs: Math.hypot(v.x, v.z), vs: v.y, sol: f.pos.g, ami: 1 }); } return L;
  }
  get vol() { return this.on && this.a.phase !== 'home'; } // le joueur est en vol, pas sur l'écran d'accueil
  heure() { const t = this.a.trafic && this.a.trafic.t; return typeof t === 'number' ? t : this.t || 0; }
  tous() { const L = this.avions(); if (this.vol) L.push(this.joueur()); return L; }
  joueur() { const f = this.a.f; return { id: 'moi', type: f.s.id, x: f.x, y: f.y, alt: f.pos.y, hdg: f.d.hdg, gs: f.d.gs, vs: f.d.vs, sol: f.onGround, cs: this.cs }; }
  bout(A, n) { for (const r of A.rw) for (const e of [0, 1]) if ((e ? r.he : r.le) === n) return { r, e }; return null; }
  axe(A, n) { const b = this.bout(A, n); if (!b) return null; const { r, e } = b, h = e ? wrap360(r.hdg + 180) : r.hdg, [x, y] = offset(e ? r.x1 : r.x0, e ? r.y1 : r.y0, h, e ? r.d1 : r.d0); return { x, y, hdg: h, r, e, len: r.len, elev: e ? r.e1 : r.e0, name: n }; }
  rep(t, x, y) { const s = scaleAt(t.y), dx = (x - t.x) * s, dy = (y - t.y) * s, S = Math.sin(t.hdg * RAD), C = Math.cos(t.hdg * RAD); return { a: -(dx * S + dy * C) / NM, xt: (dx * C - dy * S) / NM }; } // a : distance avant le seuil, xt : à droite de l'axe (NM)
  pt(t, a, xt) { const s = scaleAt(t.y), S = Math.sin(t.hdg * RAD), C = Math.cos(t.hdg * RAD); return [t.x + (-a * S + xt * C) * NM / s, t.y + (-a * C - xt * S) * NM / s]; }
  finale(A, n, sauf) { // avions en finale, du plus proche au plus lointain
    const t = this.axe(A, n); if (!t) return []; return this.tous().filter(v => v.id !== sauf && !v.sol && !['parking', 'roulage', 'attente', 'depart'].includes(v.phase) && !(v.ap === A.id && v.rwy && v.rwy !== n)).map(v => ({ v, ...this.rep(t, v.x, v.y) })).filter(q => q.a > -.3 && q.a < 14 && Math.abs(q.xt) < .1 + Math.max(0, q.a) * .05 && Math.abs(wrap180(q.v.hdg - t.hdg)) < 40 && q.v.alt < t.elev + 400 + q.a * 130).sort((p, q) => p.a - q.a);
  }
  dessus(A, n, sauf) { // avions sur la piste, ou juste au-dessus
    const b = this.bout(A, n); if (!b) return []; const r = b.r; return this.tous().filter(v => { if (v.id === sauf || v.alt > Math.max(r.e0, r.e1) + 60) return false; const t = ((v.x - r.x0) * r.dx + (v.y - r.y0) * r.dy) / r.L2; if (t < -.01 || t > 1.01) return false; return Math.abs((v.x - r.x0) * r.dy - (v.y - r.y0) * r.dx) / Math.sqrt(r.L2) * r.s < r.w / 2 + 25; });
  }
  libre(A, n, type, sauf, marge = 2.4) { // la piste peut-elle servir à un départ ? sinon, pourquoi ; ceux qui attendent derrière ne gênent pas
    let o = this.dessus(A, n, sauf); if (o.length) { const m = this.dessus(A, n).find(v => v.id === sauf), t = m && this.axe(A, n), a = m && this.rep(t, m.x, m.y).a; if (m) o = o.filter(v => this.rep(t, v.x, v.y).a <= a); } if (o.length) return { non: 'occupee', v: o[0] }; const F = this.finale(A, n, sauf); if (F.length && F[0].a < marge) return { non: 'finale', v: F[0].v, a: F[0].a }; const d = this.dep.get(A.id + n), w = d && d.id !== sauf ? attente(d.type, type) - (this.heure() - d.t) : 0; return w > 0 ? { non: 'sillage', w, v: d } : { oui: 1 };
  }
  permet(v, action) { // règle appliquée aux avions du trafic
    const A = this.a.byId.get(v.ap), n = v.rwy; if (!A) return true; if (this.vol && this.urg && this.B === A && action !== 'rouler') return false; if (action === 'repousser' || action === 'rouler' || !n) return true; if (action === 'traverser') return undefined; // la piste traversée n'est pas v.rwy : le trafic, qui la connaît, juge lui-même
    const k = A.id + n, r = this.res.get(k), t = this.heure(), moi = this.vol && ((this.ph === 'aligne' || this.ph === 'attente' && this.av.al) && this.A === A && this.rwD === n || (this.cl.atterrit && this.B === A && this.rwA === n && this.dist() < 10)); if (moi && action !== 'atterrir') return false; if (r && r.id !== v.id && t - r.t < 45 && action !== 'aligner') return action === 'atterrir' ? !this.dessus(A, n, v.id).length : false;
    if (action === 'atterrir') return !this.dessus(A, n, v.id).length;
    const l = this.libre(A, n, v.type, v.id); if (action === 'aligner') { const T = this.axe(A, n), e = o => Math.abs(this.rep(T, o.x, o.y).xt), m = e(v); if (this.avions().some(o => o.id !== v.id && o.ap === v.ap && o.rwy === n && (o.phase === 'aligne' || o.phase === 'attente' && e(o) < m - .01) || o.veut === A.rw.indexOf(T.r) && t - o.w0 > 25)) return false; // un seul aligné, le premier de la file d'abord, et ceux qui attendent de traverser passent
      if (l.oui || l.non === 'sillage') { this.res.set(k, { id: v.id, t }); return true; } return false; } if (l.oui) { this.res.set(k, { id: v.id, t }); this.dep.set(k, { t, type: v.type, id: v.id }); return true; } return false;
  }
  dist() { const B = this.B, f = this.a.f; return B ? between(f.x, f.y, B.x, B.y).d / NM : 1e3; }

  // ---------- horloge ----------
  // rembobinage : la radio revient au même instant que l'avion
  copie(v, n = 0) { if (v instanceof Map) return new Map(v); if (v instanceof Set) return new Set(v); if (Array.isArray(v)) return v.map(x => this.copie(x, n + 1)); if (!v || Object.getPrototypeOf(v) !== Object.prototype || v.role || v.rw || n > 2) return v; const o = {}; for (const k in v) o[k] = this.copie(v[k], n + 1); return o; }
  garde(t) { const o = {}; for (const k of Object.keys(this)) if (!HORS.has(k)) o[k] = k === 'log' ? [...this.log] : this.copie(this[k]); this.etats.push({ t, o }); if (this.etats.length > 1200) this.etats.shift(); }
  retour(t) { const E = this.etats; while (E.length > 1 && E[E.length - 1].t > t) E.pop(); const o = E[0] && E[E.length - 1].o; if (!o) return; for (const k of Object.keys(this)) if (!HORS.has(k) && !(k in o)) delete this[k]; for (const k in o) this[k] = this.copie(o[k]); this.parle = 0; this.maj = 1; try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { } }
  frame(dt) {
    const T = this.a.f.time; if (T < this.tv - .5 && this.etats.length) this.retour(T); else if (this.on && !(T - this.tg < 3)) { this.tg = T; this.garde(T); } if (T < this.tg) this.tg = T; this.tv = T;
    if (!this.on) return; const a = this.a; this.debite(dt); this.t += dt * a.ts; if (this.prochain) { this.pw += dt; if (this.o.niveau === 'assiste' && this.pw > 1.6 && this.parle <= 0) this.passe(); }
    this.tk += dt * a.ts; if (this.tk > .5) { const d = this.tk; this.tk = 0; try { this.pas(d); } catch (e) { console.warn('Contrôle aérien', e); this.err = e; } }
  }
  calme() { return !this.due && !this.file.length && !this.prochain; }
  une(k, d = 1e9) { const t = this.av['u' + k]; if (t !== undefined && this.t - t < d) return false; this.av['u' + k] = this.t; return true; }
  pas(dt) {
    const a = this.a, f = a.f, d = f.d, S = a.S, alt = d.alt / FT; if (f.crashed) { this.on = false; return; }
    const air = !f.onGround && d.ra > 9; if (air) this.enAir = (this.enAir || 0) + dt; else this.enAir = 0; const q = f.onGround ? a.flat.onRunway(f.x, f.y) : null; this.surPiste = q;
    if (a.arr && a.arr.A !== this.B && this.ph !== 'prevol') this.deroute(a.arr); else if (a.arr && a.arr.t.name !== this.rwA && !this.vfr) { this.rwA = a.arr.t.name; this.choisie = true; this.gd = null; }
    if (air && AVANT.includes(this.ph)) { this.file = []; this.due = this.prochain = null; this.u = organe(this.A, 'tour', this.rwD) || organe(this.A, service(this.A)) || this.u; this.ph = 'aligne'; if (this.u && this.u.role === 'tour') this.fautif('decollage', 'Décollage sans autorisation'); this.cl.decolle = this.rwD; } else if (['prevol', 'repousse'].includes(this.ph)) this.porte();
    if (this.vfr) this.vfrPas(dt, air, q); else this.ifrPas(dt, air, q); this.surveille(dt, air, q); this.trafic(dt, air); if (S) S.xpdr = this.urg ? '7700' : this.sq;
  }
  deroute(r) {
    const vol = !this.a.f.onGround; this.B = r.A; this.rwA = r.t.name; this.choisie = true; this.gd = null; this.cl.app = this.cl.atterrit = null; this.av.tour = this.av.dsc = 0; this.tour = false; this.route(); if (!vol || this.vfr || this.urg) return; this.ph = 'croisiere';
    this.moi([`{i}, demandons déroutement vers ${nomDe(r.A)}`, `{i}, request diversion to ${nomDe(r.A)}`]); this.ctl([`{i}, déroutement ${nomDe(r.A)} approuvé, route directe`, `{i}, diversion to ${nomDe(r.A)} approved, direct`], [`direct ${nomDe(r.A)}`, `direct ${nomDe(r.A)}`], () => { this.cl.hdg = undefined; if (this.o.copilote && this.a.ap.on) this.a.ap.lat = 'NAV'; });
  }

  // ---------- vol IFR ----------
  vent() { const w = this.a.wx, g = w.gust ? Math.round(w.w[1] + w.gust) : 0; return `{w${Math.round(w.w[0] / 10) * 10 || 360}/${Math.round(w.w[1])}${g > w.w[1] + 9 ? '/' + g : ''}}`; }
  visi() { const w = this.a.wx; return w.fog ? w.fog.vis : w.vis; }
  lvp() { return this.visi() < 600; }
  decolle(n, avant) { this.cl.decolle = n; }
  ifrPas(dt, air, q) {
    const a = this.a, f = a.f, d = f.d, alt = d.alt / FT, A = this.A, B = this.B, c = this.cl, ph = this.ph;
    if (ph === 'roulage' || ph === 'arrivee') this.passage(); if (ph === 'repousse' || ph === 'roulage' || ph === 'attente') this.solPas(q);
    if (ph === 'aligne') {
      if (!c.decolle && this.t > 3 && this.calme() && !air) this.autoriseDecollage();
      if (air) { this.ph = 'depart'; this.t0 = this.t; this.dep.set(A.id + this.rwD, { t: this.heure(), type: f.s.id, id: 'moi' }); if (!c.decolle) { this.file = []; this.due = null; c.decolle = this.rwD; } }
    }
    if (ph === 'depart' && this.calme()) {
      const up = organe(A, 'dep', this.rwD) || organe(A, 'app', this.rwD) || centre(f.lat, f.lon), h = (d.alt - A.elev) / FT;
      if (!this.av.dep && h > 900) { this.av.dep = 1; this.vers(up, { contact: () => { const n = Math.round(d.alt / FT / 100) * 100; this.moi(this.salut(`{z${n}} en montée vers {n${c.alt}}${this.sid ? `, départ {p${this.sid.id}}` : ''}`, `passing {z${n}} climbing {n${c.alt}}${this.sid ? `, {p${this.sid.id}} departure` : ''}`)); const v = A === B ? c.alt : Math.min(this.rfl, 14000); this.av.d0 = this.t; if (v > c.alt) this.ordre({ alt: v }, { avant: ['bonjour, identifié, ', 'hello, identified, '] }); else this.ctl(['{i}, bonjour, identifié, continuez', '{i}, hello, identified, continue'], ['bien reçu', 'roger']); } }); }
      else if (this.av.d0 && !this.av.dir && !this.sid && A !== B && h > 2500 && this.t - this.av.d0 > 20) { this.av.dir = 1; this.ordre({ direct: this.iaf || { id: B.id, nom: nomDe(B), x: B.x, y: B.y } }); }
      else if (this.av.d0 && !this.av.dir && h > 5000 && this.sid && this.t - this.av.d0 > 25 && between(f.x, f.y, this.sid.x, this.sid.y).d > 8 * NM) { this.av.dir = 1; this.ordre({ direct: this.sid }); }
      else if (this.av.d0 && A === B) { this.ph = 'local'; }
      else if (this.av.d0 && this.t - this.av.d0 > 20 && (alt > 11500 || between(f.x, f.y, A.x, A.y).d > 28 * NM || c.alt >= this.rfl && Math.abs(alt - c.alt) < 300)) { this.ph = 'croisiere'; const u = centre(f.lat, f.lon); if (this.rfl > 14000 || this.dist() > 70) this.vers(u, { contact: () => this.bonjourAcc(1) }); }
    }
    if (ph === 'guidage' && !air && q && q.r.ap === B && f.touch && d.gs < 45) { // posé malgré la remise de gaz : la tour reprend l'avion au sol
      if (service(B) === 'tour') this.fautif('att', 'Atterrissage sans autorisation'); this.file = []; this.due = this.prochain = null; this.cl.hdg = this.cl.alt = undefined; this.u = organe(B, service(B), this.rwA) || this.u; this.av.tour = this.av.appel = 1; this.av.deg = 0; this.ph = 'pose'; return;
    }
    if (ph === 'croisiere' && !this.a.ap.tr.hold) this.croisiere(alt); if (ph === 'guidage') this.guide(alt); if (ph === 'finale') this.finaleJ(air, q); if (ph === 'pose') this.pose(q); if (ph === 'arrivee' && this.traverse && this.traverse[0] && this.calme()) this.croise(this.B, this.traverse[0], q);
    if (ph === 'local' && this.calme() && this.une('loc', 240)) this.ctl(['{i}, rappelez pour le retour', '{i}, report ready for approach'], ['rappellerons', 'wilco']);
  }
  autoriseDecollage() {
    const A = this.A, n = this.rwD, ctl = this.u.role !== 'auto' && this.u.role !== 'afis', f = this.a.f; if (!ctl) return this.annonceDepart(); const l = this.libre(A, n, f.s.id, 'moi');
    if (l.oui) { this.res.set(A.id + n, { id: 'moi', t: this.heure() }); this.ctl([`{i}, ${this.vent()}, piste {r${n}}, autorisé décollage`, `{i}, ${this.vent()}, runway {r${n}}, cleared for take-off`], [`autorisé décollage piste {r${n}}`, `cleared for take-off runway {r${n}}`], () => { this.cl.decolle = n; }); return; }
    if (this.une('att', 60)) { const T = TYPE[l.v && l.v.type] || 'avion'; this.ctl(l.non === 'sillage' ? [`{i}, maintenez, turbulence de sillage, un ${T} devant vous`, `{i}, hold position, wake turbulence, departing ${T} ahead`] : l.non === 'finale' ? [`{i}, maintenez, un ${T} en finale`, `{i}, hold position, ${T} on final`] : [`{i}, maintenez, piste occupée`, `{i}, hold position, runway occupied`], ['maintenons', 'holding']); }
  }
  bonjourAcc(monte) {
    const f = this.a.f, c = this.cl, n = Math.round(f.d.alt / FT / 100) * 100, st = Math.abs(n - c.alt) < 300; this.moi(this.salut(st ? `{n${c.alt}}` : `{n${n}} en ${n < c.alt ? 'montée' : 'descente'} vers {n${c.alt}}`, st ? `{n${c.alt}}` : `{n${n}} ${n < c.alt ? 'climbing' : 'descending'} {n${c.alt}}`));
    if (monte && this.rfl > c.alt) this.ordre({ alt: this.rfl, libre: 1 }, { avant: ['bonjour, identifié, ', 'hello, identified, '] }); else this.ctl(['{i}, bonjour, identifié', '{i}, hello, identified'], null);
  }
  croisiere(alt) {
    const a = this.a, f = a.f, c = this.cl, B = this.B, D = this.dist(), T = TERRAINS[B.id]; if (!this.calme()) return;
    const app = organe(B, 'app', this.rwA), but = this.iaf && T ? T.niv[this.iaf.id] : Math.max(this.mva(B.x, B.y, 14), mille(B.elev / FT + 6000)), M = (alt - but) / 318 + (this.iaf ? between(B.x, B.y, this.iaf.x, this.iaf.y).d / NM + 5 : 26);
    if (app && D < (T ? 50 : 38) && alt < but + 9000 || D < 24) { this.ph = 'guidage'; this.gd = null; const u = app || organe(B, 'tour', this.rwA); const k = () => { const n = Math.round(alt / 100) * 100; if (!this.choisie) this.attribue(); if (this.u.role !== 'auto' && this.u.role !== 'afis') { this.moi(this.salut(`{n${n}}${c.alt < n - 200 ? ` en descente vers {n${c.alt}}` : ''}, information {e${this.lettre}}`, `{n${n}}${c.alt < n - 200 ? ` descending {n${c.alt}}` : ''}, information {e${this.lettre}}`)); this.ctl([`{i}, bonjour, identifié, guidage pour approche ${this.typeApp()} piste {r${this.rwA}}`, `{i}, hello, identified, vectoring for ${this.typeApp()} approach runway {r${this.rwA}}`], [`guidage ${this.typeApp()} piste {r${this.rwA}}`, `vectoring ${this.typeApp()} runway {r${this.rwA}}`]); } }; if (u) this.vers(u, { contact: k }); else { this.u = this.u && this.u.role === 'acc' ? this.u : centre(f.lat, f.lon); k(); } return; }
    if (D < M + 7 && alt > but + 700 && c.alt > but) { const v = Math.max(but, app ? 14000 : 0, this.devantRelief(45)); if (v < c.alt - (v > but ? 1900 : 0) && this.t - (c.ta || -99) > 25) { this.ordre({ alt: v }); return; } }
    if (this.t - (this.vuRelief || 0) > 10) { this.vuRelief = this.t; const m = Math.min(this.devantRelief(8), f.s.ceil - 1000); if (m > c.alt && alt < m - 300) { this.ordre({ alt: m }); return; } }
    const u = centre(f.lat, f.lon); if (this.u.role === 'acc' && u !== this.u) { this.chg = (this.chg || 0) + .5; if (this.chg > 40) { this.chg = 0; this.vers(u, { contact: () => this.bonjourAcc() }); } return; } this.chg = 0;
    if (this.u.role !== 'acc' && D > 75) return this.vers(u, { contact: () => this.bonjourAcc(1) }); if (c.alt < this.rfl && D > M + 60 && this.u.role === 'acc') this.ordre({ alt: this.rfl });
  }
  attribue() { // piste d'arrivée selon le côté d'où l'on vient
    const B = this.B, f = this.a.f, n = this.piste(B, 1, f.x, f.y); if (!n || n === this.rwA) return; this.rwA = n; this.a.arrival(B.id, n, true); this.rwA = n;
  }
  // Guidage radar : vent arrière, base, interception
  guide(alt) {
    const a = this.a, f = a.f, c = this.cl, B = this.B, t = this.axe(B, this.rwA); if (!t || !this.calme()) return; const T = TERRAINS[B.id], jet = f.s.fbw, elev = t.elev / FT, R = this.rep(t, f.x, f.y), V = VIT[f.s.id];
    let g = this.gd; if (!g) { g = this.gd = { side: Math.abs(R.xt) > 1.5 ? Math.sign(R.xt) : Math.sign(wrap180(f.d.hdg - t.hdg)) || 1, jambe: '' }; let h = T && T.inter[this.rwA] || Math.max(jet ? 3000 : 2000, mille(elev + (jet ? 2500 : 1800))); for (let i = 0; i < 3; i++) { const D = clamp((h - elev) / 318 + (jet ? 2.5 : 2), jet ? 9 : 6, 24), [x, y] = this.pt(t, D, 0); h = Math.max(h, T ? 0 : this.mva(x, y, 5)); g.D = clamp((h - elev) / 318 + (jet ? 2.5 : 2), jet ? 9 : 6, 24); } g.h = h; }
    const { D } = g, s = g.side, L = jet ? 5.5 : 3.2, X = Math.abs(R.xt), lead = jet ? 2.7 : 1.6, ils = a.ap.ils ? a.ap.dev() : null; let des, j, reste; const E = g.jambe === 'arriere' || !g.jambe ? D + clamp((alt - g.h) / (jet ? 300 : 280) - L - (jet ? 1 : 2), 0, T ? 0 : 14)  + this.serre(D + 1.5 - R.a + L + D) : D; // encore haut en vent arrière : on allonge, l'avion doit pouvoir perdre son altitude avant le plan
    if (c.app && ils && Math.abs(ils.loc) < .6 && R.a > 0 && Math.abs(wrap180(f.d.trk - t.hdg)) < 25) { this.ph = 'finale'; c.alt = null; c.hdg = undefined; return; }
    if (c.app && c.alt > g.h + 400 && X < 1 && R.a < 25 && this.une('plan', 40)) { const h = Math.max(g.h, T ? 0 : this.couloir(t, R.a, D)); if (h < c.alt) { this.ordre({ alt: h }); return; } }
    if (c.app) { const passe = Math.sign(R.xt) !== s && Math.abs(R.xt) > .7, court = R.a < D - 5; if (court || passe && Math.abs(wrap180(f.d.trk - t.hdg)) > 15 && this.une('repasse', 90)) { c.app = null; if (court) { this.gd = null; a.ap.app = false; this.fautif('axe', "Axe d'approche manqué"); this.ordre({ alt: g.h }, { avant: ['annulez approche, nous reprenons le guidage, ', 'cancel approach clearance, new vectors, '] }); } else { g.side = Math.sign(R.xt); } } return; }
    const axe = !T && g.jambe === 'inter' && X < 1.2 && R.a > D - 5 && Math.abs(wrap180(f.d.trk - t.hdg)) < 40; // encore trop haut pour l'approche : on le garde dans l'axe au lieu de le laisser traverser
    if (g.jambe === 'inter' && !T && R.a <= Math.max(jet ? 5.5 : 4, D - 6)) { // passé l'axe trop haut pour le plan ; au deuxième échec, le relief interdit ce côté : l'autre bout, vent arrière
      this.rates = (this.rates || 0) + 1; const b = this.bout(B, this.rwA), n = b && (b.r.le === this.rwA ? b.r.he : b.r.le);
      if (this.rates > 1 && n && relief(B.id, n) < relief(B.id, this.rwA)) { const v = this.rwA; this.rates = 0; this.gd = null; this.rwA = n; a.arrival(B.id, n, true); this.rwA = n; this.ctl([`{i}, relief trop haut pour la piste {r${v}}, prévoyez ${this.typeApp()} piste {r${n}}, vent arrière, ${this.vent()}`, `{i}, terrain too high for runway {r${v}}, expect ${this.typeApp()} runway {r${n}}, tailwind, ${this.vent()}`], [`piste {r${n}}`, `runway {r${n}}`]); return; }
    }
    if (R.a > (g.jambe === 'inter' && !T ? Math.max(jet ? 5.5 : 4, D - 6) : D - 1.5) && (X < lead || R.a - 1.75 * X > E - 1.5) || axe) { j = 'inter'; const k = Math.abs(R.xt) < (T ? .4 : .25) ? 0 : !T && Math.abs(R.xt) < (jet ? 1 : .7) ? 15 : 30; des = wrap360(t.hdg - Math.sign(R.xt) * k); reste = R.a; g.side = Math.sign(R.xt) || s; }
    else if (R.a >= E + 2.5) { j = 'base'; const [x, y] = this.pt(t, Math.min(R.a, Math.max(D + 4, R.a - 2)), Math.sign(R.xt) * lead * .8); des = R.a < E + 5 ? wrap360(t.hdg - Math.sign(R.xt) * 90) : between(f.x, f.y, x, y).brg; reste = Math.abs(R.xt) + D + 1; }
    else { j = 'arriere'; if (a.ap.app && !c.app) a.ap.app = false; const [x, y] = this.pt(t, R.a < -10 ? -4 : Math.max(R.a + 6, Math.min(E + 4, R.a + 12)), s * L); des = between(f.x, f.y, x, y).brg; reste = E + 1.5 - R.a + L + E; }
    g.reste = reste;
    { const w = a.S.wind, v = Math.max(40, f.d.tas); if (w) des += Math.asin(clamp(w.v * KT * Math.sin((w.d - des) * RAD) / v, -.4, .4)) / RAD; } des = Math.round(wrap360(des) / 5) * 5 % 360 || 360;
    const o = {}, neuf = j !== g.jambe; if (neuf && this.t - (c.th || -99) > (j === 'inter' ? 6 : 15) || c.hdg === undefined || Math.abs(wrap180(des - c.hdg)) > 14 && this.t - c.th > (j === 'inter' ? 12 : 35) && (j !== 'inter' || !T)) { if (c.hdg === undefined || Math.abs(wrap180(des - c.hdg)) >= 5 || j === 'inter') o.hdg = des; g.jambe = j; }
    // altitude : profil de descente à 300 pieds par nautique, jamais sous l'altitude minimale de guidage
    const v = f.d.hdg * RAD, ax = f.x + Math.sin(v) * 5 * NM / scaleAt(f.y), ay = f.y + Math.cos(v) * 5 * NM / scaleAt(f.y); const profil = r => Math.ceil((g.h + Math.max(0, r - D - 5) * 290) / 1000) * 1000, mv = T && this.dist() < 35 ? 0 : Math.max(this.mva(f.x, f.y), this.mva(ax, ay)); let but = Math.max(g.h, mv, Math.min(c.alt, profil(reste)));  if (but < c.alt) but = Math.max(g.h, mv, profil(reste - 11)); // paliers d'au moins 3 000 pieds quand c'est possible
    if (j === 'inter') but = Math.max(g.h, T ? 0 : Math.min(this.mva(f.x, f.y, 4), X < 1.5 ? this.couloir(t, R.a, D) : 99e3));
    if (but < c.alt && j !== 'inter' && !T) { const k = 10 * NM / scaleAt(f.y); but = Math.min(c.alt, Math.max(but, this.mva(f.x + Math.sin(v) * k, f.y + Math.cos(v) * k))); if (this.t - (this.haut || -999) < 100) but = c.alt; } // pas de yo-yo au-dessus d'un relief bosselé
    if (but > c.alt + 900) this.haut = this.t;
    if (but < c.alt - 900 || but > c.alt + 900 && alt < mv - 300 || j !== 'arriere' && but < c.alt) if (this.t - (c.ta || -99) > 25 || o.hdg !== undefined) o.alt = but;
    const vit = j === 'arriere' || f.d.cas > V[0] + 15 || R.a > D + 9 ? V[0] : V[1]; if (alt < 10500 && this.dist() < 28 && (c.spd || 999) > vit && f.d.cas > vit - 5) o.spd = vit;
    if (j === 'inter' && alt < g.h + 1800 && R.a > (Math.min(alt, g.h) - elev) / 330 - 1 + Math.max(0, alt - g.h) / 200) { o.app = 1; g.D = Math.min(D, R.a + 1); if (jet) o.spd = V[2]; if (o.hdg === undefined && neuf) o.hdg = des; const n = this.devant(t, R); if (n) o.spd = V[2]; }
    if (Object.keys(o).length) this.ordre(o);
  }
  descend(alt) { // copilote : moteurs au ralenti, la pente tient la vitesse ; aérofreins si la distance manque pour perdre l'altitude
    const a = this.a, f = a.f, d = f.d, g = this.gd, x = d.cas - a.ap.spd; a.ap.vs = clamp(-2000 + x * 45, -2000, x > 60 ? -500 : -800);
    const reste = g && g.reste ? g.reste - g.D : this.dist() - 12, bas = g ? g.h : this.cl.alt || 0, k = (alt - bas) / Math.max(2, reste), arr = this.ph === 'guidage' || this.ph === 'croisiere' && this.dist() < 60;
    if (!this.av.sp && arr && !f.spoil && f.flapPos < 2.5 && alt > (this.cl.alt || 0) + 1200 && (k > 340 && alt - bas > 1500 || x > 25) && f.in.thr < .1) { this.av.sp = 1; f.spoil = .5; }
    else if (this.av.sp && (x < -6 || alt < (this.cl.alt || 0) + 500 || k < 270 && x < 8 || f.flapPos >= 2.5 || !f.spoil)) { this.av.sp = 0; if (f.spoil === .5) f.spoil = 0; }
  }
  indicatif(v) { return typeof v.cs === 'object' ? v.cs : (m => m ? { nom: m[1].trim(), num: m[2] } : { nom: String(v.cs), num: '' })(/^(.*?)\s*(\d+)$/.exec(v.cs || 'Avion')); }
  // Espacement en finale avec l'avion qui précède : vitesse d'abord, puis l'un des deux interrompt son approche
  espacement(t, R) {
    const f = this.a.f, B = this.B, c = this.cl, L = this.finale(B, this.rwA, 'moi').filter(q => q.a < R.a), p = L[L.length - 1]; if (!p || R.a < .8) return false;
    const ec = R.a - p.a, vp = Math.max(p.v.gs, 25), prevu = ec - Math.max(0, f.d.gs - vp) * Math.max(0, p.a) / vp, V = VIT[f.s.id]; if (prevu > 2.2 && ec > 1.4) return false; // prevu : écart quand l'autre touchera la piste
    if (p.a > 3.5 && (ec < 1.8 || prevu < 1.2) && this.a.trafic && this.a.trafic.interrompt) { const h = Math.round(wrap360(t.hdg + 60) / 10) * 10 || 360, cs = this.indicatif(p.v); if (this.a.trafic.interrompt(p.v, h)) { this.ecrire('autre', [`{i}, annulez l'approche, tournez à droite {h${h}}, montez, espacement insuffisant`, `{i}, cancel approach, turn right {h${h}}, climb, insufficient spacing`], cs, this.u, false); return true; } }
    if (R.a < 6 && (ec < 1.1 || prevu < .6) && this.une('rem', 60)) { c.atterrit = null; this.ctl([`{i}, remettez les gaz, espacement insuffisant avec l'avion qui précède`, `{i}, go around, insufficient spacing with preceding traffic`], ['remettons les gaz', 'going around'], () => this.remise(1), { vite: 1 }); return true; }
    if (R.a > 4 && f.d.cas > V[2] + 6 && !(c.spd <= V[2]) && this.une('esp', 60)) { this.ordre({ spd: V[2] }); return true; } return false;
  }
  serre(reste) { // vent arrière à prolonger (NM) pour passer derrière un avion qui se pose à peu près en même temps
    const L = this.finale(this.B, this.rwA, 'moi').filter(q => q.a < reste + 1.5), p = L[L.length - 1]; return p ? clamp((espace(p.v.type, this.a.f.s.id) + 1.5 - reste + p.a) / 2, 0, 5) : 0;
  }
  devant(t, R) { const L = this.finale(this.B, this.rwA, 'moi').filter(q => q.a < R.a); const p = L[L.length - 1]; return p && R.a - p.a < espace(p.v.type, this.a.f.s.id) + 1 ? p : null; }
  finaleJ(air, q) {
    const a = this.a, f = a.f, c = this.cl, B = this.B, t = this.axe(B, this.rwA); if (!t) return; const R = this.rep(t, f.x, f.y), k = service(B), tw = organe(B, k, this.rwA);
    if (!air && f.onGround) { if (q) { if (!c.atterrit && k === 'tour') this.fautif('att', 'Atterrissage sans autorisation'); const n = Math.abs(wrap180(f.d.hdg - q.r.hdg)) < 90 ? q.r.le : q.r.he; if (n !== this.rwA && q.r.ap === B && this.une('mauvaise')) this.fautif('piste', `Atterrissage sur la piste ${n} au lieu de la ${this.rwA}`); } this.ph = 'pose'; return; }
    if (f.d.vs > 3 && f.d.ra > 25 && R.a < 6 && R.a > -3 && !a.ap.gsCap && this.une('rdg', 60)) return this.remise();
    if (this.espacement(t, R)) return; if (!this.calme()) return;
    if (R.a > 1.5 && R.a < 5 && !a.ap.gsCap && (f.d.alt - t.elev) / FT > R.a * 318 + 900 && this.une('haut', 120)) { this.ctl(['{i}, vous êtes trop haut sur le plan, annulez approche, nous reprenons le guidage', '{i}, you are too high, cancel approach, new vectors'], ['annulons approche', 'cancelling approach'], () => this.remise(1)); return; }
    if (!this.av.tour && R.a < 12) { this.av.tour = 1; this.vers(tw, { contact: () => this.appelTour(tw) }); return; }
    if (this.av.tour && !this.av.appel) this.appelTour(tw); if (k !== 'tour') return;
    if (this.av.appel && !c.atterrit) {
      const o = this.dessus(B, this.rwA, 'moi'), F = this.finale(B, this.rwA, 'moi').filter(x => x.a < R.a - .2); if (!o.length && !F.length && R.a < 9) { this.res.set(B.id + this.rwA, { id: 'moi', t: this.heure() }); this.ctl([`{i}, ${this.vent()}, piste {r${this.rwA}}, autorisé atterrissage`, `{i}, ${this.vent()}, runway {r${this.rwA}}, cleared to land`], [`autorisé atterrissage piste {r${this.rwA}}`, `cleared to land runway {r${this.rwA}}`], () => { c.atterrit = this.rwA; }); return; }
      if (R.a < .8 && R.a > 0 && o.length && this.une('rem', 60)) { this.ctl([`{i}, remettez les gaz, je répète, remettez les gaz, piste occupée`, `{i}, go around, I say again, go around, runway occupied`], ['remettons les gaz', 'going around'], () => this.remise(1), { vite: 1 }); return; }
      const p = F[F.length - 1] || o.length && { v: o[0] }; if (p && this.une('num', 50)) this.ctl([`{i}, continuez l'approche, numéro ${F.length + 1}, ${p.a !== undefined ? `derrière un ${TYPE[p.v.type] || 'avion'} à ${naut(Math.max(1, Math.round(R.a - p.a)))}` : 'un avion dégage la piste'}`, `{i}, continue approach, number ${F.length + 1}, ${p.a !== undefined ? `${TYPE[p.v.type] || 'traffic'} ${Math.max(1, Math.round(R.a - p.a))} miles ahead` : 'traffic vacating'}`], ['continuons', 'continuing']);
    } else if (c.atterrit && R.a < 1 && R.a > .1 && this.dessus(B, this.rwA, 'moi').length && this.une('rem', 60)) { c.atterrit = null; this.ctl([`{i}, remettez les gaz immédiatement, piste occupée`, `{i}, go around immediately, runway occupied`], ['remettons les gaz', 'going around'], () => this.remise(1), { vite: 1 }); }
  }
  appelTour(tw) {
    this.av.appel = 1; const n = this.rwA, k = this.u.role; if (k === 'auto') { this.moi([`${this.u.nom[0] || nomDe(this.B)}, {i}, longue finale piste {r${n}}, atterrissage complet`, `${nomDe(this.B)} traffic, {i}, long final runway {r${n}}, full stop`]); return; }
    this.moi(this.salut(`en finale ${this.typeApp()} piste {r${n}}`, `on ${this.typeApp()} final runway {r${n}}`)); if (k === 'afis') this.ctl([`{i}, bonjour, piste {r${n}} en service, ${this.vent()}, pas de trafic signalé`, `{i}, hello, runway {r${n}} in use, ${this.vent()}, no reported traffic`], [`piste {r${n}}`, `runway {r${n}}`]);
  }
  attente(p, sg, ok) { // demande d'attente ; rend un message si le contrôle ne peut pas l'accorder maintenant
    if (!['depart', 'croisiere', 'local'].includes(this.ph) || !this.u) return "Le contrôle guide l'approche : attente impossible"; if (!this.calme()) return 'La fréquence est occupée'; const d = sg > 0 ? ['droite', 'right'] : ['gauche', 'left'], n = `{p${p.nom || p.id}}`, z = this.cl.alt || Math.round(this.a.f.d.alt / FT / 100) * 100;
    this.moi([`{i}, demandons une attente sur ${n}`, `{i}, request holding at ${n}`]); this.ctl([`{i}, attente approuvée sur ${n}, virages à ${d[0]}, maintenez {n${z}}, rappelez prêts à continuer`, `{i}, hold at ${n}, ${d[1]} turns, maintain {n${z}}, report ready to continue`], [`attente sur ${n}, virages à ${d[0]}, {n${z}}`, `holding at ${n}, ${d[1]} turns, {n${z}}`], () => { this.cl.dir = null; this.cl.hdg = undefined; ok(); }); return null;
  }
  remise(ordre) {
    const a = this.a, f = a.f, t = this.axe(this.B, this.rwA), B = this.B; this.cl.atterrit = this.cl.app = null; this.av.tour = this.av.appel = 0; this.ph = 'guidage'; this.gd = null; this.cl.spd = undefined; a.ap.app = false; if (this.vfr) { this.ph = 'integre'; this.pos = null; return; }
    if (!ordre) this.moi(['{i}, remise de gaz', '{i}, going around']); const h = Math.max(mille(t.elev / FT + 2500), this.mva(B.x, B.y)); this.cl.th = this.t + 20; this.ordre({ hdg: Math.round(t.hdg / 5) * 5 || 360, alt: h }, { avant: ordre ? ['', ''] : ['reçu, ', 'roger, '], ok: () => { const u = organe(B, 'app', this.rwA); if (u) this.vers(u, { contact: () => { this.moi(this.salut('en remise de gaz', 'going around')); this.ctl([`{i}, identifié, guidage pour une nouvelle approche piste {r${this.rwA}}`, `{i}, identified, vectors for another approach runway {r${this.rwA}}`], ['bien reçu', 'roger']); } }); } });
  }
  pose(q) {
    const a = this.a, f = a.f, B = this.B; if (!f.onGround && f.d.ra > 30) { this.remise(); return; } if (!this.calme()) return; const gs = f.d.gs / KT, k = service(B); this.cl.atterrit = this.cl.atterrit || this.rwA;
    if (q && gs < 60 && !this.av.deg) { this.av.deg = 1; if (k === 'tour') { const c = this.rep(this.axe(B, this.rwA), B.x, B.y).xt > 0 ? ['à droite', 'right'] : ['à gauche', 'left']; this.ctl([`{i}, dégagez par la prochaine ${c[0]}`, `{i}, vacate next ${c[1]}`], [`${c[0]} la prochaine`, `next ${c[1]}`]); } }
    if (!q && gs < 45) { this.ph = 'arrivee'; this.urg = false; const u = organe(B, 'sol', this.rwA); if (k === 'auto') { this.moi([`${nomDe(B)}, {i}, piste {r${this.rwA}} dégagée`, `${nomDe(B)} traffic, {i}, runway {r${this.rwA}} vacated`]); return; } const z = () => { this.moi(u ? this.salut(`piste {r${this.rwA}} dégagée`, `runway {r${this.rwA}} vacated`) : [`{i}, piste {r${this.rwA}} dégagée`, `{i}, runway {r${this.rwA}} vacated`]); let p = a.poste && a.poste.A === B ? a.poste : null; if (!p && a.trafic && a.trafic.posteLibre) { p = a.trafic.posteLibre(B.id, f.s.id); if (p) a.poste = { ...p, A: B }; } const r = p && this.chemin(B, { poste: p }); if (p && a.hub) a.hub.guide({ poste: p }); this.trajet = r; this.traverse = r ? (r.arrets || []).filter(x => x.rwy && x.croise) : []; const v = r && r.noms.length ? ` via {y${r.noms.join(' ')}}` : ''; this.ctl([`{i}, ${u ? 'bonjour, ' : ''}roulez ${p ? `poste {d${posteCourt(p)}}` : 'parking'}${v}`, `{i}, ${u ? 'hello, ' : ''}taxi to ${p ? `stand {d${posteCourt(p)}}` : 'parking'}${v}`], [`${p ? `poste {d${posteCourt(p)}}` : 'parking'}${v}`, `${p ? `stand {d${posteCourt(p)}}` : 'parking'}${v}`]); }; if (u) this.vers(u, { contact: z }); else z(); }
  }

  // ---------- au sol avant le départ ----------
  chemin(A, cible) { const a = this.a, f = a.f; try { return a.trafic && a.trafic.route ? a.trafic.route(A.id, f.x, f.y, cible) : null; } catch (e) { return null; } }
  clairance() {
    const A = this.A, B = this.B, u = organe(A, 'del', this.rwD) || organe(A, 'sol', this.rwD) || organe(A, 'tour', this.rwD), p = this.a.poste, sid = this.sid; if (!u) { this.u = organe(A, 'auto'); this.ph = 'repousse'; this.av.push = 1; return; } this.u = u; this.court = false;
    this.moi(this.salut(`${TYPE[this.a.f.s.id]}${p ? ` poste {d${posteCourt(p)}}` : ''}, information {e${this.lettre}}, demandons clairance IFR ${nomDe(B)}`, `${TYPE[this.a.f.s.id]}${p ? ` stand {d${posteCourt(p)}}` : ''}, information {e${this.lettre}}, request IFR clearance to ${nomDe(B)}`));
    const F = `${nomDe(B)}, départ ${sid ? `{p${sid.id}}` : 'omnidirectionnel'}, piste {r${this.rwD}}, montée initiale {n${this.premier}}, transpondeur {x${this.sq}}`, E = `${nomDe(B)}, ${sid ? `{p${sid.id}} departure` : 'omnidirectional departure'}, runway {r${this.rwD}}, initial climb {n${this.premier}}, squawk {x${this.sq}}`;
    this.ctl([`{i}, bonjour, autorisé ${F}`, `{i}, hello, cleared to ${E}`], [`autorisé ${F}`, `cleared to ${E}`], () => { this.cl.alt = this.premier; this.ph = 'repousse'; const n = organe(A, 'tfc', this.rwD, p && p.nom) || organe(A, 'sol', this.rwD); if (n && n.f !== u.f) { this.ctl([`{i}, collationnement correct, rappelez ${n.nom[0]} {f${n.f}} pour le repoussage`, `{i}, readback correct, call ${n.nom[1]} {f${n.f}} for push-back`], [`{f${n.f}} pour le repoussage`, `{f${n.f}} for push-back`], () => { this.prochain = { u: n }; this.pw = 0; }); } });
  }
  repousser() {
    this.av.push = 1; this.moi([`{i}, demandons repoussage et mise en route`, `{i}, request push-back and start-up`]); const f = this.a.f, v = this.avions().find(v => (v.phase === 'roulage' || v.phase === 'repoussage') && v.gs > .5 && between(f.x, f.y, v.x, v.y).d < 170); const T = v && (TYPE[v.type] || 'avion');
    this.ctl(v ? [`{i}, attendez, un ${T} roule derrière vous`, `{i}, stand by, ${T} taxiing behind you`] : ['{i}, repoussage et mise en route approuvés, rappelez prêt à rouler', '{i}, push-back and start-up approved, report ready for taxi'], v ? ['maintenons', 'holding'] : ['repoussage et mise en route approuvés', 'push-back and start-up approved'], () => { if (v) this.av.push = 0; else { this.cl.repousse = true; } });
  }
  rouler() {
    const A = this.A, r = this.trajet = this.chemin(A, { rwy: this.rwD }), via = r && r.noms.length ? ` via {y${r.noms.join(' ')}}` : '', fin = r && r.arrets && r.arrets.length ? r.arrets[r.arrets.length - 1] : null, pa = fin && fin.nom ? ` {y${fin.nom}}` : ''; this.moi(this.court ? ['{i}, prêts à rouler', '{i}, ready for taxi'] : this.salut('prêts à rouler', 'ready for taxi')); this.traverse = r ? (r.arrets || []).filter(x => x.rwy && x.croise) : [];
    this.ctl([`{i}, roulez point d'attente${pa} piste {r${this.rwD}}${via}${this.traverse[0] ? `, attendez avant piste {r${this.traverse[0].rwy.split('/')[0]}}` : ''}`, `{i}, taxi holding point${pa} runway {r${this.rwD}}${via}${this.traverse[0] ? `, hold short runway {r${this.traverse[0].rwy.split('/')[0]}}` : ''}`], [`point d'attente${pa} piste {r${this.rwD}}${via}${this.traverse[0] ? `, attendons avant piste {r${this.traverse[0].rwy.split('/')[0]}}` : ''}`, `holding point${pa} runway {r${this.rwD}}${via}${this.traverse[0] ? `, holding short {r${this.traverse[0].rwy.split('/')[0]}}` : ''}`], () => { this.cl.roule = true; this.ph = 'roulage'; const h = this.a.hub; if (h && h.guide && !h.push) h.guide({ rwy: this.rwD }); });
  }
  franchit(rwy) { const L = rwy.split('/'), c = this.cl; return !!(this.on && c && (L.includes(c.traverse) || c.aligne && L.includes(this.rwD))); } // arrêt levé par une clairance
  porte() { // au poste : le copilote enchaîne les appels en mode assisté ; sinon, repousser sans accord est une faute
    const h = this.a.hub, ph = this.ph, c = this.cl; if (!h || !this.a.poste && !c.repousse && !h.push) return; const pousse = !!h.push, la = pousse || !!h.auPoste();
    if (pousse && !c.repousse && !this.vfr && this.o.niveau !== 'assiste' && this.une('pousse')) this.fautif('repoussage', 'Repoussage sans autorisation'); if (this.o.niveau !== 'assiste' || !this.calme() || this.t < 5) return;
    if (ph === 'prevol' && this.une('aclair', 30)) this.demande('clair'); else if (ph === 'repousse' && !this.vfr) { if (!c.repousse && !this.av.push && this.u && this.une('apush', 25)) this.demande('push'); else if (c.repousse && (!la || this.a.hub.taille && this.a.hub.taille(this.a.f.s.id) > 2 && this.a.f.eng.every(e => e.on)) && !this.av.aroule) { this.av.aroule = 1; this.demande('roule'); } }
  }
  croise(A, x, q) { // piste à traverser au roulage, au départ comme à l'arrivée
    const f = this.a.f; const d = between(f.x, f.y, x.x, x.y).d; if (d < 160 && !x.ok) { const n = x.rwy.split('/')[0], l = this.libre(A, n, f.s.id, 'moi', 1.8); if (l.oui || l.non === 'sillage') this.ctl([`{i}, traversez piste {r${n}}, rappelez piste dégagée`, `{i}, cross runway {r${n}}, report vacated`], [`traversons piste {r${n}}`, `crossing runway {r${n}}`], () => { x.ok = 1; this.cl.traverse = n; }); else if (this.une('trv' + n, 60)) this.ctl([`{i}, maintenez avant piste {r${n}}, trafic`, `{i}, hold short runway {r${n}}, traffic`], [`maintenons avant piste {r${n}}`, `holding short runway {r${n}}`]); } if (q && x.rwy.split('/').includes(q.r.le)) x.dans = 1; else if (x.dans) { this.traverse.shift(); if (x.rwy.split('/').includes(this.rwD)) this.av.recoupe = 1; if (x.ok) this.moi([`{i}, piste {r${x.rwy.split('/')[0]}} dégagée`, `{i}, runway {r${x.rwy.split('/')[0]}} vacated`]); this.cl.traverse = null; }
  }
  passage() { // le sol demande au joueur de laisser passer un avion déjà engagé sur son chemin
    const H = this.a.hub, c = H && H.cede; if (!c || c.suit || !this.u || this.u.role === 'auto' || this.u.role === 'afis' || this.a.f.d.gs < 1 || !this.calme() || !this.une('ced' + c.a.id, 90)) return; const T = TYPE[c.a.type] || 'avion', d = Math.abs(c.cote) < 25 ? ['devant vous', 'ahead'] : c.cote > 0 ? ['à votre droite', 'on your right'] : ['à votre gauche', 'on your left'], le = /^[aA]/.test(T) ? "à l'" : 'au ';
    this.ctl([`{i}, cédez le passage ${le}${T} ${d[0]}`, `{i}, give way to the ${T} ${d[1]}`], [`cédons le passage ${le}${T}`, `giving way to the ${T}`]);
  }
  solPas(q) {
    const f = this.a.f, A = this.A, t = this.axe(A, this.rwD); if (!t || !this.calme()) return; const x = this.traverse && this.traverse[0];
    if (this.ph === 'roulage' && x) return this.croise(A, x, q);
    const r = t.r, s = r.s, tr = ((f.x - r.x0) * r.dx + (f.y - r.y0) * r.dy) / r.L2, lat = Math.abs((f.x - r.x0) * r.dy - (f.y - r.y0) * r.dx) / Math.sqrt(r.L2) * s, R = this.rep(t, f.x, f.y), fin = this.trajet && this.trajet.arrets && this.trajet.arrets.find(o => o.rwy && !o.croise), pr = fin && between(f.x, f.y, fin.x, fin.y).d < 90 || !(fin && this.av.recoupe) && lat < (fin ? 100 : 260) && R.a > -.8 && R.a < .35;
    if (this.ph === 'roulage' && pr && f.d.gs < 14) { this.ph = 'attente'; const tw = organe(A, 'tour', this.rwD); if (tw) this.vers(tw, { contact: () => { this.moi(this.salut(`au point d'attente piste {r${this.rwD}}, prêts au départ`, `holding point runway {r${this.rwD}}, ready for departure`)); this.av.pret = 1; } }); return; }
    if (this.ph === 'attente' && this.av.pret && !this.cl.aligne) { const l = this.libre(A, this.rwD, f.s.id, 'moi', 3), pris = this.avions().some(v => v.ap === A.id && v.rwy === this.rwD && (v.phase === 'aligne' || v.phase === 'decollage' && v.gs < 45)); if (pris) { /* un autre avion s'aligne déjà : on attend son départ */ } else if (l.oui || l.non === 'sillage') { this.av.al = 1; this.ctl([`{i}, alignez-vous piste {r${this.rwD}} et attendez`, `{i}, line up runway {r${this.rwD}} and wait`], [`nous alignons piste {r${this.rwD}} et attendons`, `lining up runway {r${this.rwD}} and waiting`], () => { this.cl.aligne = true; }); } else if (this.une('pat', 70)) { const T = TYPE[l.v.type] || 'avion'; this.ctl(l.non === 'finale' ? [`{i}, maintenez avant piste {r${this.rwD}}, un ${T} en finale à ${naut(Math.max(1, Math.round(l.a)))}`, `{i}, hold short runway {r${this.rwD}}, ${T} on final, ${Math.max(1, Math.round(l.a))} miles`] : [`{i}, maintenez avant piste {r${this.rwD}}`, `{i}, hold short runway {r${this.rwD}}`], [`maintenons avant piste {r${this.rwD}}`, `holding short runway {r${this.rwD}}`]); } }
    if (this.ph === 'attente' && this.cl.aligne && q && q.d < 12 && Math.abs(wrap180(f.d.hdg - t.hdg)) < 25) { this.ph = 'aligne'; }
  }

  // ---------- vol VFR ----------
  annonce(t, e) { const u = this.u, n = nomDe(this.vB || this.A || this.B); if (u.role === 'auto') return this.moi([`${n}, {i}, ${t}`, `${n} traffic, {i}, ${e}`]); this.moi([`{i}, ${t}`, `{i}, ${e}`]); }
  annonceDepart() { if (!this.une('ad')) return; this.vB = this.A; this.cl.decolle = this.rwD; if (this.u.role === 'afis') { this.moi([`${this.u.nom[0]}, {i}, aligné piste {r${this.rwD}}, prêt au départ`, `${this.u.nom[1]}, {i}, lined up runway {r${this.rwD}}, ready`]); this.ctl([`{i}, ${this.vent()}, pas de trafic signalé, rappelez en l'air`, `{i}, ${this.vent()}, no reported traffic, report airborne`], ['je rappellerai', 'wilco']); } else this.annonce(`décollage piste {r${this.rwD}}, ${this.tour ? 'pour un tour de piste' : this.B === this.A ? 'départ pour un vol local' : `départ vers ${nomDe(this.B)}`}`, `taking off runway {r${this.rwD}}, ${this.tour ? 'remaining in the circuit' : this.B === this.A ? 'departing for a local flight' : `departing to ${nomDe(this.B)}`}`); }
  vfrPas(dt, air, q) {
    const a = this.a, f = a.f, d = f.d, A = this.A, c = this.cl, ph = this.ph; if (ph === 'roulage' || ph === 'arrivee') this.passage(); if (['repousse', 'roulage', 'attente'].includes(ph)) this.solPas(q);
    if (ph === 'aligne') { if (!c.decolle && this.t > 3 && this.calme() && !air) this.autoriseDecollage(); if (air) { if (!c.decolle) { this.file = []; this.due = null; } this.ph = 'sortie'; } return; }
    if (ph === 'sortie' && this.calme() && (d.alt - A.elev) / FT > 450) { if (this.tour) { this.ph = 'integre'; this.pos = null; this.vB = A; this.av.integ = 1; const V = publie(A.id, this.rwA || this.rwD), m = V ? [V.cote > 0 ? ' main droite' : ' main gauche', V.cote > 0 ? 'right hand ' : 'left hand ', `, {z${V.z}}`] : ['', '', '']; if (service(A) === 'tour') this.ctl([`{i}, rappelez vent arrière${m[0]} piste {r${this.rwA || this.rwD}}${m[2]}`, `{i}, report ${m[1]}downwind runway {r${this.rwA || this.rwD}}${m[2]}`], ['je rappellerai vent arrière', 'wilco']); return; } if (service(A) !== 'tour') { this.ph = 'vol'; return; } if (!this.av.zone) { this.av.zone = 1; this.ctl(['{i}, rappelez en sortie de zone', '{i}, report leaving the zone'], ['je rappellerai en sortie de zone', 'wilco']); } else if (between(f.x, f.y, A.x, A.y).d > 5 * NM) { this.moi(['{i}, en sortie de zone', '{i}, leaving the zone']); this.ctl(['{i}, reçu, affichez transpondeur {x7000}, vous pouvez quitter la fréquence, au revoir', '{i}, roger, squawk {x7000}, frequency change approved, goodbye'], ['transpondeur {x7000}, au revoir', 'squawk {x7000}, goodbye']); this.ph = 'vol'; } return; }
    if (ph === 'vol' && this.calme() && this.dist() < 11 && this.dist() > 1 && (!A || this.B !== A || this.t > 300)) return this.appelVfr();
    if (ph === 'integre') this.circuit(air, q); if (ph === 'pose') { this.pose(q); } if (ph === 'arrivee' && this.traverse && this.traverse[0] && this.calme()) this.croise(this.B, this.traverse[0], q);
  }
  appelVfr() {
    const B = this.B, f = this.a.f, k = service(B), s = secteur(between(B.x, B.y, f.x, f.y).brg), D = Math.round(this.dist()), h = Math.round(f.d.alt / FT / 100) * 100; this.vB = B; this.u = organe(B, k, this.rwA); this.court = false; this.ph = 'integre'; this.pos = null; const n = this.rwA; if (k === 'auto') return this.annonce(`DR400, à ${D} nautiques ${s[0]}, {z${h}}, pour intégration piste {r${n}}`, `DR400, ${D} miles to the ${s[1]}, {z${h}}, joining for runway {r${n}}`);
<<<<<<< HEAD
    this.moi(this.salut(`${TYPE[f.s.id]}, VFR, à ${D} nautiques ${s[0]}, {z${h}}, pour atterrissage`, `${TYPE[f.s.id]}, VFR, ${D} miles to the ${s[1]}, {z${h}}, for landing`)); const t = this.axe(B, n), R = this.rep(t, f.x, f.y), c = R.xt > 0 ? ['main droite', 'right hand'] : ['main gauche', 'left hand'], direct = R.a > 3 && Math.abs(R.xt) < R.a * .7, q = Math.round(this.a.wx.qnh);
    if (k === 'afis') return this.ctl([`{i}, bonjour, piste {r${n}} en service, ${this.vent()}, {q${q}}, pas de trafic signalé, rappelez vent arrière`, `{i}, hello, runway {r${n}} in use, ${this.vent()}, {q${q}}, no reported traffic, report downwind`], [`piste {r${n}}, {q${q}}, je rappellerai vent arrière`, `runway {r${n}}, {q${q}}, wilco`]);
    this.ctl(direct ? [`{i}, bonjour, piste {r${n}}, {q${q}}, approche directe, rappelez longue finale`, `{i}, hello, runway {r${n}}, {q${q}}, straight-in approach, report long final`] : [`{i}, bonjour, piste {r${n}}, {q${q}}, intégrez vent arrière ${c[0]}, rappelez vent arrière`, `{i}, hello, runway {r${n}}, {q${q}}, join ${c[1]} downwind, report downwind`], direct ? [`piste {r${n}}, {q${q}}, je rappellerai longue finale`, `runway {r${n}}, {q${q}}, wilco`] : [`piste {r${n}}, {q${q}}, je rappellerai vent arrière`, `runway {r${n}}, {q${q}}, wilco`]);
=======
    this.moi(this.salut(`DR400, VFR, à ${D} nautiques ${s[0]}, {z${h}}, pour atterrissage`, `DR400, VFR, ${D} miles to the ${s[1]}, {z${h}}, for landing`)); const t = this.axe(B, n), R = this.rep(t, f.x, f.y), V = publie(B.id, n), z = V ? `, {z${V.z}}` : '', c = (V ? V.cote : R.xt) > 0 ? ['main droite', 'right hand'] : ['main gauche', 'left hand'], direct = R.a > 3 && Math.abs(R.xt) < R.a * .7, q = Math.round(this.a.wx.qnh);
    if (k === 'afis') return this.ctl([`{i}, bonjour, piste {r${n}} en service, ${this.vent()}, {q${q}}, pas de trafic signalé, rappelez vent arrière${V ? ' ' + c[0] + z : ''}`, `{i}, hello, runway {r${n}} in use, ${this.vent()}, {q${q}}, no reported traffic, report ${V ? c[1] + ' ' : ''}downwind${z}`], [`piste {r${n}}, {q${q}}, je rappellerai vent arrière`, `runway {r${n}}, {q${q}}, wilco`]);
    this.ctl(direct ? [`{i}, bonjour, piste {r${n}}, {q${q}}, approche directe, rappelez longue finale`, `{i}, hello, runway {r${n}}, {q${q}}, straight-in approach, report long final`] : [`{i}, bonjour, piste {r${n}}, {q${q}}, intégrez vent arrière ${c[0]}${z}, rappelez vent arrière`, `{i}, hello, runway {r${n}}, {q${q}}, join ${c[1]} downwind${z}, report downwind`], direct ? [`piste {r${n}}, {q${q}}, je rappellerai longue finale`, `runway {r${n}}, {q${q}}, wilco`] : [`piste {r${n}}, {q${q}}, je rappellerai vent arrière`, `runway {r${n}}, {q${q}}, wilco`]);
>>>>>>> origin/main
  }
  circuit(air, q) { // position dans le tour de piste
    const f = this.a.f, B = this.B, t = this.axe(B, this.rwA || this.rwD); if (!t) return; if (!this.rwA) this.rwA = this.rwD; const R = this.rep(t, f.x, f.y), dh = wrap180(f.d.trk - t.hdg), k = service(B), n = this.rwA;
    if (f.onGround && f.touch && q) { if (k === 'tour' && !this.cl.atterrit) this.fautif('att', 'Atterrissage sans autorisation'); this.ph = 'pose'; return; } if (!this.calme()) return;
    const p = Math.abs(R.xt) < .3 + R.a * .15 && R.a > 0 && R.a < 5 && Math.abs(dh) < 30 ? 'finale' : Math.abs(dh) > 145 && Math.abs(R.xt) > .35 && Math.abs(R.xt) < 2.7 && R.a > -1.2 && R.a < 1.2 ? 'arriere' : R.a > .3 && R.a < 3.5 && Math.abs(R.xt) < 2.7 && Math.abs(R.xt) > .3 && Math.abs(Math.abs(dh) - 90) < 35 && this.pos === 'arriere' ? 'base' : null; if (f.d.vs > 2 && R.a < .3 && R.a > -1 && this.cl.atterrit && f.d.ra < 200 && this.une('rdgv', 90)) { this.annonce('remise de gaz', 'going around'); this.cl.atterrit = null; this.pos = null; return; }
    if (!p || p === this.pos && !(p === 'finale' && k === 'tour' && !this.cl.atterrit)) return; const neuf = p !== this.pos; this.pos = p;
    const F = { arriere: ['vent arrière', 'downwind'], base: ['étape de base', 'base'], finale: ['finale', 'final'] }[p]; if (neuf && !(p === 'base' && k === 'tour')) this.annonce(`${F[0]} piste {r${n}}${p === 'finale' ? '' : ', atterrissage complet'}`, `${F[1]} runway {r${n}}${p === 'finale' ? '' : ', full stop'}`); if (k !== 'tour') return;
    if (p === 'arriere') this.ctl([`{i}, numéro ${this.finale(B, n, 'moi').length + 1}, rappelez finale piste {r${n}}`, `{i}, number ${this.finale(B, n, 'moi').length + 1}, report final runway {r${n}}`], ['je rappellerai finale', 'wilco']);
    if (p === 'finale') { const o = this.dessus(B, n, 'moi'), X = this.finale(B, n, 'moi').filter(x => x.a < R.a); if (!o.length && !X.length) this.ctl([`{i}, ${this.vent()}, piste {r${n}}, autorisé atterrissage`, `{i}, ${this.vent()}, runway {r${n}}, cleared to land`], [`autorisé atterrissage piste {r${n}}`, `cleared to land runway {r${n}}`], () => { this.cl.atterrit = n; }); else if (R.a < .5) this.ctl(['{i}, remettez les gaz, piste occupée', '{i}, go around, runway occupied'], ['remise de gaz', 'going around'], () => { this.pos = null; }, { vite: 1 }); else if (this.une('cont', 40)) this.ctl(["{i}, continuez l'approche", '{i}, continue approach'], ['je continue', 'continuing']); }
  }

  // ---------- surveillance du pilote ----------
  tenir(k, faux, dt, delai) { this.av[k] = faux ? (this.av[k] || 0) + dt : 0; if (this.av[k] > delai) { this.av[k] = -30; return true; } return false; }
  surveille(dt, air, q) {
    const a = this.a, f = a.f, d = f.d, c = this.cl, alt = d.alt / FT, gs = d.gs / KT, ctl = this.u && !['auto', 'afis'].includes(this.u.role);
    if (this.av.sp && (!air || a.ap.gsCap || f.flapPos >= 2.5 || this.ph === 'finale')) { this.av.sp = 0; if (f.spoil === .5) f.spoil = 0; } // jamais d'aérofreins oubliés en finale
    if (!ctl || this.urg) return;
    if (!air) { // au sol
      if (q && !this.enAir && gs > 45 && this.ph === 'aligne' && !c.decolle && f.in.thr > .4 && this.une('stop', 60)) { this.fautif('decollage', 'Décollage sans autorisation'); this.ctl(["{i}, stoppez immédiatement, je répète, stoppez immédiatement", '{i}, stop immediately, I say again, stop immediately'], ['nous stoppons', 'stopping'], null, { vite: 1 }); }
      if (q && ['roulage', 'attente'].includes(this.ph) && !c.aligne && c.traverse === undefined | c.traverse === null && this.une('incur', 60)) { this.fautif('incursion', 'Entrée sur une piste sans autorisation'); this.ctl(["{i}, vous êtes entré sur la piste sans autorisation, maintenez position", '{i}, you have entered the runway without clearance, hold position'], ['nous maintenons, désolés', 'holding, sorry'], null, { vite: 1 }); } return;
    }
    if (this.vfr || !['depart', 'croisiere', 'guidage', 'local'].includes(this.ph)) return; if (this.due || this.prochain) return;
    if (c.alt) { const e = c.alt - alt, fuit = Math.abs(e) > 350 && (Math.sign(d.vs) !== Math.sign(e) || Math.abs(d.vs) < .8) && this.t - (c.ta || 0) > 45; const perce = this.t - (c.ta || -99) > 20 && (e < -350 && d.vs > 1.5 || e > 350 && d.vs < -1.5); if (this.tenir('niv', fuit || perce, dt, perce ? 8 : 25)) { if (perce) this.fautif('niveau', `Niveau autorisé non respecté`); this.ctl(perce ? [`{i}, vérifiez votre niveau, vous étiez autorisé {n${c.alt}}`, `{i}, check your level, you were cleared {n${c.alt}}`] : [`{i}, confirmez {n${c.alt}}`, `{i}, confirm {n${c.alt}}`], [`{n${c.alt}}, nous corrigeons`, `{n${c.alt}}, correcting`], () => this.applique({ alt: c.alt })); } }
    if (c.hdg !== undefined && this.t - c.th > 45 && this.tenir('cap', Math.abs(wrap180(d.hdg - c.hdg)) > 15 && Math.abs(d.bank) < 8 && a.ap.lat !== 'LOC', dt, 15)) { this.fautif('cap', 'Cap non respecté'); this.ctl([`{i}, vérifiez votre cap, je confirme {h${c.hdg}}`, `{i}, check your heading, I confirm {h${c.hdg}}`], [`{h${c.hdg}}`, `{h${c.hdg}}`], () => this.applique({ hdg: c.hdg })); }
    if (c.spd && this.t - c.tv > 90 && this.tenir('vit', d.cas > c.spd + 20 && (d.dV || 0) > -.04, dt, 20)) { this.fautif('vitesse', 'Vitesse demandée non respectée'); this.ctl([`{i}, réduisez {k${c.spd}} pour espacement`, `{i}, reduce speed {k${c.spd}} for spacing`], [`{k${c.spd}}`, `{k${c.spd}}`], () => this.applique({ spd: c.spd })); }
    if (!c.spd && alt < 9500 && f.s.id !== 'rafale' && this.tenir('v250', d.cas > 270, dt, 25)) { this.fautif('v250', 'Plus de 250 nœuds sous le niveau 100'); this.ctl(['{i}, vitesse maximale {k250} sous le {n10000}', '{i}, maximum speed {k250} below {n10000}'], ['{k250}', '{k250}'], () => { if (this.o.copilote && !a.ap.gere) a.ap.spd = 250; }); }
    if (this.o.copilote && a.ap.altOn && a.ap.athr && f.s.fbw && a.ap.ver === 'VS' && a.ap.vs < 0 && !a.ap.gsCap) this.descend(alt);
    else if (this.av.sp) { this.av.sp = 0; if (f.spoil === .5) f.spoil = 0; } // aérofreins rentrés dès que la descente cesse
    if (this.o.copilote && a.ap.athr && !a.ap.gere && !c.spd && f.s.fbw) a.ap.spd = this.ph === 'guidage' ? Math.min(a.ap.spd, 250) : alt < 9900 || c.alt < 10000 && alt < 11500 ? 250 : f.s.cruise;
  }
  trafic(dt, air) { // information de trafic, et dialogues des autres avions sur la fréquence
    const f = this.a.f, L = this.avions(); if (!this.calme() || !this.u) return; if (air && this.u.role !== 'auto') for (const v of L) { if (v.sol || v.alt < f.d.gnd + 150) continue; const b = between(f.x, f.y, v.x, v.y), n = b.d / NM, dh = (v.alt - f.pos.y) / FT; if (n < 6 && n > .3 && Math.abs(dh) < 1400 && this.une('tr' + v.id, 180)) { const h = Math.round(wrap360(b.brg - f.d.hdg) / 30) || 12, z = Math.round((v.alt / FT) / 100) * 100, T = TYPE[v.type] || 'avion'; this.ctl([`{i}, trafic à vos ${h} heures, ${naut(Math.max(1, Math.round(n)))}, ${T}, {z${z}}`, `{i}, traffic ${h} o'clock, ${Math.max(1, Math.round(n))} miles, ${T}, {z${z}}`], ['on regarde', 'looking out']); return; } }
    for (const v of L) { const o = this.vus.get(v.id); this.vus.set(v.id, v.phase); if (!o || o === v.phase || v.ami) continue; const A = this.a.byId.get(v.ap), n = v.rwy; if (!A || this.u.ap !== A) continue; const r = this.u.role, cs = this.indicatif(v), X = { repoussage: r === 'sol' || r === 'tfc' ? ['{i}, repoussage et mise en route approuvés', '{i}, push-back and start-up approved'] : 0, roulage: r === 'sol' && n ? [`{i}, roulez point d'attente piste {r${n}}`, `{i}, taxi holding point runway {r${n}}`] : 0, aligne: r === 'tour' && n ? [`{i}, alignez-vous piste {r${n}} et attendez`, `{i}, line up runway {r${n}} and wait`] : 0, decollage: r === 'tour' && n ? [`{i}, ${this.vent()}, piste {r${n}}, autorisé décollage`, `{i}, ${this.vent()}, runway {r${n}}, cleared for take-off`] : 0, finale: r === 'tour' && n ? [`{i}, ${this.vent()}, piste {r${n}}, autorisé atterrissage`, `{i}, ${this.vent()}, runway {r${n}}, cleared to land`] : 0 }[v.phase]; if (X) { if (this.o.voix !== 'tout') { const t = this.o.voix; this.o.voix = 'non'; this.ecrire('autre', X, cs, this.u, false); this.o.voix = t; } else this.ecrire('autre', X, cs, this.u, false); return; } }
  }

  // ---------- demandes du pilote ----------
  demandes() {
    const L = [], a = this.a, f = a.f, sol = f.onGround, ph = this.ph, D = (id, t) => L.push([id, t]); if (!this.on) return L; const libre = this.calme();
    if (libre) {
      if (ph === 'prevol') D('clair', this.vfr ? 'Demander le roulage' : 'Demander la clairance'); if (ph === 'repousse' && !this.av.push && !this.vfr) D('push', 'Demander le repoussage'); if (ph === 'repousse' && (this.cl.repousse || this.av.push || this.vfr)) D('roule', 'Demander le roulage');
      if (!sol && !this.vfr && ['croisiere', 'local', 'depart'].includes(ph) && this.u && this.u.role !== 'auto') { D('monte', 'Demander plus haut'); D('descend', 'Demander plus bas'); if (this.dist() < 60 || ph === 'local') D('guid', "Demander le guidage pour l'approche"); if (this.dist() > 30) D('direct', 'Demander une route directe'); }
      if (!sol && ['finale', 'guidage'].includes(ph) || !sol && ph === 'integre' && this.pos === 'finale') D('rdg', 'Annoncer une remise de gaz');
      if (!sol && this.vfr && ph === 'vol' && this.dist() > 1) D('integ', `Appeler ${nomDe(this.B)}`); if (this.vfr && this.tour && !sol && ph === 'integre' && service(this.B) === 'tour') D('sort', 'Quitter le circuit');
    }
    if (!sol && !this.urg) { D('pan', 'PAN PAN'); D('mayday', 'MAYDAY'); } return L;
  }
  demande(id) {
    const a = this.a, f = a.f, c = this.cl, alt = f.d.alt / FT;
    if (id === 'clair') { if (this.vfr) { this.u = organe(this.A, 'sol', this.rwD) || organe(this.A, service(this.A), this.rwD); this.ph = 'repousse'; if (this.u.role === 'auto') { this.annonce(`roulage point d'attente piste {r${this.rwD}}`, `taxiing holding point runway {r${this.rwD}}`); this.ph = 'attente'; c.aligne = c.roule = true; } else this.rouler(); } else this.clairance(); } if (id === 'push') this.repousser(); if (id === 'roule') { const n = this.u && this.u.role === 'tfc' ? organe(this.A, 'sol', this.rwD) : null; if (n) this.vers(n, { contact: () => this.rouler() }); else this.rouler(); }
    if (id === 'monte' || id === 'descend') { const up = id === 'monte', n = clamp(c.alt + (up ? 2000 : -2000), this.mva(f.x, f.y), f.s.ceil - 1000); this.moi([`{i}, demandons {n${n}}`, `{i}, request {n${n}}`]); if (this.conflit(n)) this.ctl([`{i}, négatif pour cause de trafic, maintenez {n${c.alt}}`, `{i}, negative due to traffic, maintain {n${c.alt}}`], [`{n${c.alt}}`, `{n${c.alt}}`]); else { this.rfl = n; this.ordre({ alt: n }); } }
    if (id === 'direct') { const P = a.ap.plan, w = P[P.length > 1 ? Math.max(0, P.findIndex(q => q.id === (this.iaf && this.iaf.id))) : 0]; this.moi([`{i}, demandons direct ${w ? `{p${w.id}}` : nomDe(this.B)}`, `{i}, request direct ${w ? `{p${w.id}}` : nomDe(this.B)}`]); if (w) this.ordre({ direct: w }); }
    if (id === 'guid') { this.moi([`{i}, demandons guidage approche piste {r${this.rwA}}`, `{i}, request vectors for approach runway {r${this.rwA}}`]); this.ctl([`{i}, identifié, guidage pour approche ${this.typeApp()} piste {r${this.rwA}}`, `{i}, identified, vectoring for ${this.typeApp()} approach runway {r${this.rwA}}`], ['bien reçu', 'roger'], () => { this.ph = 'guidage'; this.gd = null; c.hdg = undefined; }); }
    if (id === 'rdg') { if (this.vfr) this.annonce('remise de gaz', 'going around'); this.remise(); } if (id === 'integ') this.appelVfr(); if (id === 'sort') { this.moi(['{i}, demande à quitter le circuit', '{i}, request to leave the circuit']); this.ctl(['{i}, approuvé, rappelez en sortie de zone', '{i}, approved, report leaving the zone'], ['je rappellerai', 'wilco'], () => { this.tour = false; this.ph = 'sortie'; this.av.zone = 1; this.A = this.A || this.B; }); }
    if (id === 'mayday' || id === 'pan') this.detresse(id === 'mayday'); this.maj = 1;
  }
  conflit(n) { const f = this.a.f; return this.avions().some(v => !v.sol && between(f.x, f.y, v.x, v.y).d < 8 * NM && Math.abs(v.alt / FT - n) < 900); }
  detresse(may) { // terrain le plus proche assez long, priorité et trafic écarté
    const a = this.a, f = a.f, need = f.s.fbw ? f.s.id === 'a350' ? 2200 : 1700 : 600; let b = null, s = 1e12; for (const A of a.aps) { if (A.len < need || f.s.fbw && !A.rw.some(r => r.surf === 'H' && r.len >= need)) continue; const q = between(f.x, f.y, A.x, A.y).d - (A.size === 2 ? 9000 : 0); if (q < s) { s = q; b = A; } } if (!b) return;
    this.urg = true; this.file = []; this.due = null; this.prochain = null; if (!this.u || this.u.role === 'auto') this.u = { role: 'app', f: 121500, nom: ['Fréquence de détresse', 'Emergency frequency'] };
    const g = between(f.x, f.y, b.x, b.y), k = may ? 'Mayday, mayday, mayday' : 'Pan pan, pan pan, pan pan', mot = f.eng.some(e => !e.on), h = Math.round(f.d.alt / FT / 100) * 100; this.moi([`${k}, {i}, ${mot ? 'panne moteur' : 'problème technique'}, {n${h}}, demandons un atterrissage immédiat`, `${k}, {i}, ${mot ? 'engine failure' : 'technical problem'}, {n${h}}, request immediate landing`]);
    if (this.B !== b || !a.arr || a.arr.A !== b) a.arrival(b.id, null, true); this.B = b; this.rwA = a.arr.t.name; this.choisie = true; const n = this.rwA, H = Math.round(g.brg / 5) * 5 || 360, len = Math.round(a.arr.t.len / 10) * 10; this.cl = { alt: null }; this.sq = '7700'; this.gd = null; this.av.tour = this.av.appel = 0;
    this.ctl([`{i}, reçu ${may ? 'mayday' : 'pan pan'}, transpondeur {x7700}, ${nomDe(b)} à ${naut(Math.max(1, Math.round(g.d / NM)))}, {h${H}}, piste {r${n}}, {m${len}}, vous êtes prioritaire, les secours sont prévenus`, `{i}, roger ${may ? 'mayday' : 'pan pan'}, squawk {x7700}, ${nomDe(b)} ${Math.max(1, Math.round(g.d / NM))} miles, {h${H}}, runway {r${n}}, {m${len}}, you have priority, emergency services alerted`], [`{x7700}, {h${H}}, piste {r${n}}`, `{x7700}, {h${H}}, runway {r${n}}`], () => { if (this.o.copilote) { a.ap.hdg = H; a.ap.lat = 'HDG'; if (!a.ap.latOn) a.ap.set.hdg = true; } this.ph = this.vfr ? 'urgence' : f.eng.some(e => e.on) ? 'guidage' : 'urgence'; this.cl.alt = Math.max(Math.round(f.d.alt / FT / 1000) * 1000, 2000); if (this.ph === 'urgence') this.ctl([`{i}, piste {r${n}}, autorisé atterrissage, ${this.vent()}`, `{i}, runway {r${n}}, cleared to land, ${this.vent()}`], [`autorisé atterrissage piste {r${n}}`, `cleared to land runway {r${n}}`], () => { this.cl.atterrit = n; }); });
  }

  // ---------- ATIS ----------
  atis() {
    const a = this.a, w = a.wx, A = a.f.onGround || this.ph === 'depart' ? this.A || this.B : this.B, P = this.pistes(A.id), e = this.en, q = Math.round(w.qnh), tl = q >= 1013 ? 60 : 70, vis = this.visi(), z = Math.round(((w.b0 ?? w.base) / FT) / 100) * 100, T = Math.round(w.T ?? 15 + w.dT - A.elev * .0065), td = Math.round(w.rosee ?? T - (w.fog ? 0 : clamp((w.b0 ?? w.base) / 125, 1, 25))), cv = w.cover, h = a.hour, H = String(Math.floor(h) % 24).padStart(2, '0') + (h % 1 < .5 ? '00' : '30');
    if (A === this.A && this.rwD && !P.dep.includes(this.rwD)) P.dep = [this.rwD]; const N = cv < .1 ? 0 : cv < .3 ? ['peu nuageux', 'few'] : cv < .6 ? ['épars', 'scattered'] : cv < .9 ? ['fragmenté', 'broken'] : ['couvert', 'overcast'], r = L => L.map(n => `{r${n}}`).join(e ? ' and ' : ' et '), deg = t => t < 0 ? (e ? 'minus ' : 'moins ') + `{d${-t}}` : `{d${t}}`, lib = vis >= 9999 && z >= 5000 && !w.rain && !w.snow && !w.storm, b2 = Math.round(((w.b2 || 0) - (w.base - (w.b0 ?? w.base))) / FT / 100) * 100, N2 = w.c2 > .15 && b2 < 15000 ? w.c2 < .3 ? ['peu nuageux', 'few'] : w.c2 < .6 ? ['épars', 'scattered'] : w.c2 < .9 ? ['fragmenté', 'broken'] : ['couvert', 'overcast'] : 0, fo = v => v < .35 ? ['faible', 'light '] : v < .7 ? ['', ''] : ['forte', 'heavy '], tps = [w.storm ? ['orage', 'thunderstorm'] : 0, w.snow > .03 ? [`neige ${fo(w.snow)[0]}`, `${fo(w.snow)[1]}snow`] : w.rain > .03 ? w.T <= 0 ? ['pluie verglaçante', 'freezing rain'] : [`pluie ${fo(w.rain)[0]}`, `${fo(w.rain)[1]}rain`] : 0, w.fog ? ['brouillard', 'fog'] : 0].filter(Boolean).map(q => ', ' + q[e ? 1 : 0].trim()).join(''), pst = [0, 0, ['Piste mouillée', 'Runway wet'], ["Piste couverte d'eau", 'Standing water on the runway'], ['Piste enneigée, freinage médiocre', 'Runway snow covered, braking action poor'], ['Piste verglacée, freinage très médiocre', 'Runway icy, braking action very poor']][w.piste] || 0, ps = pst ? `${pst[e ? 1 : 0]}. ` : '', cb = w.storm ? ', cumulonimbus' : '';
    const t = e ? `${nomDe(A)} information {e${this.lettre}} recorded at {d${H}} UTC. ${P.arr.join() === P.dep.join() ? `Runway in use ${r(P.dep)}` : `Landing runway ${r(P.arr)}, take-off runway ${r(P.dep)}`}. Transition level {d${tl}}. ${ps}${this.vent()}. ${lib ? 'CAVOK' : `Visibility ${vis >= 9999 ? '10 kilometres or more' : vis >= 5000 ? Math.round(vis / 1000) + ' kilometres' : `{m${Math.round(vis / 50) * 50}}`}${tps}. ${N || N2 ? `Cloud ${[N && `${N[1]} {z${z}}${cb}`, N2 && `${N2[1]} {z${b2}}`].filter(Boolean).join(', ')}` : 'No significant cloud'}`}. Temperature ${deg(T)}, dew point ${deg(td)}. {q${q}}.${vis < 600 ? ' Low visibility procedures in force.' : ''} Confirm information {e${this.lettre}} on first contact.` : `${nomDe(A)}, information {e${this.lettre}}, enregistrée à {d${H}} UTC. ${P.arr.join() === P.dep.join() ? `Piste en service ${r(P.dep)}` : `Atterrissage piste ${r(P.arr)}, décollage piste ${r(P.dep)}`}. Niveau de transition {d${tl}}. ${ps}${this.vent()}. ${lib ? 'CAVOK' : `Visibilité ${vis >= 9999 ? 'supérieure à 10 kilomètres' : vis >= 5000 ? Math.round(vis / 1000) + ' kilomètres' : `{m${Math.round(vis / 50) * 50}}`}${tps}. ${N || N2 ? `Nuages ${[N && `${N[0]} {z${z}}${cb}`, N2 && `${N2[0]} {z${b2}}`].filter(Boolean).join(', ')}` : 'Pas de nuage significatif'}`}. Température ${deg(T)}, point de rosée ${deg(td)}. {q${q}}.${vis < 600 ? ' Procédures par faible visibilité en vigueur.' : ''} Informez au premier contact avoir reçu l'information {e${this.lettre}}.`;
    const f = atisDe(A, e); this.ecrire('ctl', [t, t], this.cs, { f, nom: [`${nomDe(A)} ATIS`, `${nomDe(A)} ATIS`] }); return t;
  }
  bilan() { const n = this.ecarts ? this.ecarts.length : 0; if (this.B && !this.u) return ''; return n ? `${n} écart${n > 1 ? 's' : ''} : ${[...new Set(this.ecarts)].join(', ').toLowerCase()}` : 'aucun écart'; }
}
