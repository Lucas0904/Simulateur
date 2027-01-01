// Cabine cliquable : trouve la commande sous le doigt, l'actionne et affiche son nom avec sa valeur.
import * as THREE from '../vendor/three.module.min.js';
import { DEF } from './systemes.js';
import { famille } from './planes.js';
import { ECHELLES } from './manettes.js';
import { RAD, FT, clamp } from './geo.js';

const nf = v => Math.round(v).toLocaleString('fr-FR').replace(/\u202f/g, ' '), p3 = v => String(((Math.round(v) % 360) + 360) % 360 || 360).padStart(3, '0'), _v = new THREE.Vector3(), _q = new THREE.Vector3();
const NOM = { spd: 'Vitesse', hdg: 'Cap', alt: 'Altitude', vs: 'Vitesse verticale' };

// Commandes : n (nom), tap, pas (réglage par crans), px (pixels par cran), glisse (réglage continu), v (valeur affichée).
const CMD = {
  train: a => ({ n: 'Train', tap: () => a.act.gear(), pas: d => { if ((d < 0) !== !!a.f.gear) a.act.gear(); }, px: 26, v: () => a.f.gear ? 'sorti' : 'rentré' }),
  volets: a => ({ n: 'Volets', tap: () => { const f = a.f; f.flap < f.s.flaps.length - 1 ? a.act.flapd() : f.flap = 0; }, pas: d => d < 0 ? a.act.flapd() : a.act.flapu(), px: 30, v: () => a.f.flapName }),
  aerof: a => ({ n: 'Aérofreins', tap: () => a.act.spoil(), v: () => a.f.armed ? 'armés' : a.f.spoil > .9 ? 'sortis' : a.f.spoil > 0 ? 'moitié' : 'rentrés' }),
  inv: a => ({ n: 'Inverseurs', tap: () => a.act.rev(), v: () => a.f.reverse ? 'ouverts' : 'fermés' }),
  parc: a => ({ n: 'Frein de parc', tap: () => a.act.park(), v: () => a.f.park ? 'serré' : 'desserré' }),
  gaz: a => ({ n: 'Puissance', glisse: dy => { if (a.ap.athr) { a.ap.athr = false; a.ui.toast('Automanette débrayée'); } a.thr = clamp(a.thr - dy / 190, 0, 1); }, v: () => Math.round(a.thr * 100) + ' %' }),
  trim: a => ({ n: 'Compensateur', pas: d => { if (!a.f.s.fbw) a.trimBy(-d * .012); }, px: 7, v: () => a.f.s.fbw ? 'automatique' : (a.f.trim > 0 ? 'à cabrer ' : a.f.trim < 0 ? 'à piquer ' : '') + Math.abs(a.f.trim * 100).toFixed(0) }),
  ap: (a, k) => ({ n: NOM[k], tap: () => a.ap.toggle(k), v: () => (k === 'spd' ? a.ap.athr : k === 'hdg' ? a.ap.latOn && a.ap.lat === 'HDG' : k === 'alt' ? a.ap.altOn : a.ap.vsOn) ? 'tenue ' + VAL[k](a) : 'libre' }),
  mol: (a, k) => ({ n: NOM[k], tap: () => k === 'spd' && a.fms.ok ? a.fms.gere() : a.ap.toggle(k), pas: (d, n) => { a.ap.set[k] = true; a.ap.regle(k, d, n > 12); }, px: 9, v: () => VAL[k](a) }),
  fms: a => ({ n: /^(a350|a380|b737|b777)$/.test(a.f.s.id) ? 'Clavier du calculateur FMS' : 'Calculateur MCDU', tap: () => a.act.mcdu(), muet: 1 }),
  pa: a => ({ n: 'Pilote automatique', tap: () => { if (a.ap.on) { a.ap.off(); a.ap.set = {}; } else { const m = a.ap.engage(); if (m) return m; } }, v: () => a.ap.on ? 'en marche' : 'coupé' }),
  nav: a => ({ n: 'Suivi de la route', tap: () => a.ap.route(), v: () => a.ap.latOn && a.ap.lat === 'NAV' ? 'en marche' : 'coupé' }),
  app: a => ({ n: 'Approche', tap: () => a.ap.approche(), v: () => a.ap.app ? 'armée' : 'coupée' }),
  eau: a => ({ n: 'Réservoirs d\'eau', tap: () => a.act.eau ? a.act.eau() : 'Les écopes se remplissent sur l\'eau, entre 60 et 90 nœuds.', v: () => nf(a.f.payload || 0) + ' L' }),
  largue: a => ({ n: 'Largage', tap: () => a.act.largue ? a.act.largue() : a.f.payload > 0 ? undefined : 'Réservoirs vides.', v: () => nf(a.f.payload || 0) + ' L' }),
  ech: a => ({ n: "Échelle de l'écran", pas: d => { const E = ECHELLES(a.f.s.id), i = E.indexOf(a.S.ndRange); a.S.ndRange = E[clamp((i < 0 ? 1 : i) + d, 0, E.length - 1)]; }, tap: () => { const E = ECHELLES(a.f.s.id); a.S.ndRange = E[(E.indexOf(a.S.ndRange) + 1) % E.length]; }, px: 24, v: () => a.S.ndRange + ' NM' }),
  echt: a => { const c = CMD.ech(a); delete c.pas; return c; }, // toucher seulement : le glissement tourne la tête
  frein: (a, k) => ({ n: 'Freinage automatique', tap: () => { a.ab = k === undefined ? (a.ab + 1) % 4 : a.ab === +k ? 0 : +k; }, v: () => ['coupé', 'faible', 'moyen', 'maximum'][a.ab || 0] }),
  qnh: a => ({ n: 'Calage altimètre', tap: () => { }, v: () => Math.round(a.S.std ? 1013 : a.S.qnh || 1013) + ' hPa, automatique' }),
  radio: a => ({ n: 'Radio', tap: () => a.act.atc(), muet: 1 }),
  hud: a => ({ n: 'Tête haute', tap: () => a.act.hud(), v: () => a.hudOn() ? 'affichée' : 'masquée' }),
  carte: a => ({ n: 'Carte', tap: () => a.act.map(), muet: 1 }),
  page: a => ({ n: 'Systèmes', tap: () => a.act.sys(), muet: 1 }),
  sys: (a, k) => { const f = a.f, C = DEF[f.s.id].cmd.find(c => c[0] === k), n = C[2].length, w = f.sys.sw; return { n: C[1], tap: () => a.sys.regle(f, k), pas: d => { const v = clamp(w[k] + d, 0, n - 1); if (v !== w[k]) { const m = a.sys.regle(f, k, v); if (m) a.ui.toast(m, 1); } }, px: 26, v: () => C[2][f.sys.sw[k]] }; },
  deco: (a, k) => ({ n: k, tap: () => { }, v: () => 'non simulé' }),
  liste: a => ({ n: 'Check-list', tap: () => a.act.check(), muet: 1 }),
  mot: (a, k) => ({ n: a.f.eng.length > 1 ? 'Moteur ' + (+k + 1) : 'Moteur', tap: () => { const e = a.f.eng[k]; return e.on || e.dem ? a.arreter(+k) : a.demarrer(+k); }, v: () => { const e = a.f.eng[k]; return e.on ? 'en marche' : e.dem ? 'démarrage' : 'arrêté'; } }),
  coupe: (a, k) => ({ n: a.f.eng.length > 1 ? 'Carburant moteur ' + (+k + 1) : 'Carburant', tap: () => { const e = a.f.eng[k]; if (e.on || e.dem) return a.arreter(+k); return 'Moteur déjà arrêté. Touche le démarreur pour le lancer.'; }, v: () => a.f.eng[k].on ? 'ouvert' : 'coupé' }),
};
const VAL = { spd: a => nf(a.ap.spd) + ' kt' + (a.ap.gere ? ', gérée' : ''), hdg: a => p3(a.ap.hdg) + '°', alt: a => nf(a.ap.alt) + ' ft', vs: a => { const v = Math.round(a.ap.vs / 100) * 100; return (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v)) + ' ft/min'; } };

// Commandes des modèles FlightGear : commande, point dans le repère du modèle (mètres), rayon.
export const ZONES = {
  dr400: [['gaz', -.459, .23, -1.871, .02], ['gaz', .031, .229, -1.872, .02], ['volets', .008, -.116, -1.364, .03], ['parc', -.004, .016, -1.895, .014], ['trim', 0, -.11, -1.65, .03], ['mot:0', -.297, .062, -1.905, .018], ['sys:bat', -.353, .068, -1.91, .009], ['sys:gen', -.335, .068, -1.91, .009], ['sys:pompe', .021, .068, -1.905, .012], ['sys:ess', 0, -.105, -1.79, .03], ['sys:rech', -.028, .117, -1.892, .013], ['coupe:0', .013, .004, -1.867, .014], ['radio', .06, .3, -1.899, .03]],
  dr500: [['gaz', -.464, .23, -1.871, .02], ['gaz', .031, .229, -1.872, .02], ['volets', .008, -.116, -1.364, .03], ['parc', -.004, .016, -1.895, .014], ['trim', 0, -.11, -1.65, .03], ['mot:0', -.297, .062, -1.905, .018], ['sys:bat', -.353, .068, -1.91, .009], ['sys:gen', -.335, .068, -1.91, .009], ['sys:pompe', .021, .068, -1.905, .012], ['sys:ess', 0, -.105, -1.79, .03], ['sys:pas', -.028, .117, -1.892, .013], ['coupe:0', .013, .004, -1.867, .014], ['radio', .06, .3, -1.899, .03]],
  dhc6: [['gaz', -.135, .823, -3.427, .03], ['gaz', -.087, .823, -3.427, .03], ['volets', -.051, .93, -3.18, .04], ['parc', -.44, -.27, -3.94, .03], ['trim', -.202, -.047, -3.075, .05], ['pa', -.47, .175, -3.93, .009], ['ap:alt', -.44, .165, -3.93, .009], ['ap:hdg', -.4, .165, -3.93, .009], ['qnh', -.475, .329, -3.925, .014], ['mol:hdg', -.572, .215, -3.92, .014], ['radio', .089, .462, -3.933, .04],
    ['sys:bat', -.269, .92, -3.567, .014], ['sys:ext', -.207, .92, -3.567, .014], ['mot:0', -.276, .9, -3.606, .011], ['mot:1', -.25, .9, -3.606, .011], ['sys:gen', -.147, .947, -3.058, .014], ['sys:gen', -.1, .947, -3.058, .014], ['sys:balise', .036, .947, -2.978, .014], ['sys:pg', -.166, .15, -3.928, .012], ['sys:pd', -.063, .15, -3.928, .012], ['sys:xf', -.114, .164, -3.93, .018], ['sys:cl', .021, .83, -3.62, .03], ['sys:cl', .109, .845, -3.625, .025], ['sys:cl', .06, .87, -3.333, .03]],
  cl415: [['gaz', -.095, -1.77, -7.72, .04], ['gaz', -.025, -1.77, -7.72, .04], ['gaz', -.06, -1.7, -7.88, .04], ['trim', .02, -2, -7.6, .05]],
  b737: [['train', .01, .845, -17.83, .022], ['volets', .06, .77, -17.5, .026], ['aerof', -.1, .8, -17.55, .022], ['parc', -.075, .59, -17.41, .018], ['gaz', -.055, .68, -17.46, .028], ['gaz', .015, .68, -17.46, .028], ['gaz', -.055, .8, -17.58, .028], ['gaz', .015, .8, -17.58, .028], ['mot:0', -.03, .578, -17.4, .012], ['mot:1', -.008, .578, -17.4, .012], ['trim', -.1, .6, -17.6, .04], ['trim', .09, .6, -17.6, .04],
    ['mol:spd', -.125, 1.122, -17.775], ['mol:hdg', -.05, 1.125, -17.775], ['mol:alt', .023, 1.125, -17.775], ['mol:vs', .083, 1.115, -17.775, .014], ['ap:spd', -.157, 1.105, -17.78, .009], ['ap:hdg', -.052, 1.105, -17.78, .009], ['nav', -.019, 1.146, -17.79, .009], ['app', -.019, 1.105, -17.78, .009], ['ap:alt', .021, 1.105, -17.78, .009], ['ap:vs', .048, 1.105, -17.78, .009], ['pa', .118, 1.145, -17.79, .009], ['pa', .153, 1.145, -17.79, .009], ['frein', .02, .965, -17.92, .015],
    ['echt', -.27, .82, -17.88, .06], ['fms', -.2, .66, -17.78, .05], ['fms', .16, .66, -17.78, .05], ['radio', -.12, .5, -17, .05], ['radio', .12, .5, -17, .05], ['sys:bat', -.175, 1.535, -17.325, .012], ['sys:balise', .19, 1.39, -17.685, .012], ['sys:pg', -.319, 1.391, -17.631, .018], ['sys:pd', -.246, 1.391, -17.631, .018], ['sys:pc', -.285, 1.412, -17.584, .018], ['sys:xf', -.283, 1.448, -17.541, .016], ['sys:gen', -.181, 1.424, -17.557, .012], ['sys:gen', -.082, 1.424, -17.557, .012], ['sys:ext', -.131, 1.47, -17.482, .012], ['sys:apum', -.095, 1.384, -17.694, .012], ['sys:hg', .055, 1.504, -17.377, .018], ['sys:hj', .118, 1.504, -17.377, .018], ['sys:irs', -.25, 1.53, -17.34, .012], ['mot:0', -.035, 1.385, -17.69, .016], ['mot:1', .065, 1.385, -17.69, .016]],
  atr72: [['gaz', -.095, .4, -10.62, .03], ['gaz', -.03, .4, -10.62, .03], ['volets', .145, .37, -10.81, .03], ['parc', -.175, .37, -10.89, .03], ['inv', -.06, .36, -10.6, .03], ['sys:cl', .045, .36, -10.7, .035], ['trim', .02, .2, -10.35, .04], ['pa', .079, .862, -11.156, .011], ['ap:hdg', -.058, .862, -11.156, .01], ['nav', -.057, .844, -11.153, .009], ['app', -.057, .824, -11.15, .01], ['ap:vs', .016, .845, -11.153, .01], ['ap:alt', .017, .824, -11.15, .01], ['mol:hdg', -.135, .839, -11.13, .018], ['mol:alt', .135, .841, -11.13, .018], ['mol:spd', -.06, .932, -11.17, .022]],
  a320: [['train', .148, .889, -16.953, .02], ['volets', .068, .646, -16.425, .02], ['aerof', -.093, .646, -16.423, .02], ['parc', .012, .624, -16.252, .02], ['gaz', -.02, .725, -16.54, .02], ['gaz', .02, .725, -16.54, .02], ['mot:0', -.028, .609, -16.496, .015], ['mot:1', .022, .604, -16.497, .015],
    ['mol:spd', -.096, 1.208, -16.839], ['mol:hdg', -.054, 1.21, -16.836], ['mol:alt', .04, 1.208, -16.838], ['mol:vs', .091, 1.208, -16.838], ['pa', -.011, 1.206, -16.838, .008], ['pa', .009, 1.206, -16.838, .008], ['ap:spd', -.002, 1.185, -16.832, .008], ['nav', -.051, 1.183, -16.831, .008], ['app', .093, 1.183, -16.831, .008], ['qnh', -.258, 1.211, -16.812], ['ech', -.16, 1.211, -16.833], ['frein:1', .149, .997, -17.04, .009], ['frein:2', .171, .997, -17.04, .009], ['frein:3', .193, .997, -17.04, .009],
    ['echt', -.35, .96, -17.03, .06], ['fms', -.18, .79, -16.98, .07], ['fms', .18, .79, -16.98, .07], ['radio', -.18, .67, -16.89, .05], ['radio', .18, .67, -16.89, .05]],
  a350: [['train', .215, 2.553, -30.385, .02], ['volets', .099, 2.273, -29.772, .02], ['aerof', -.1, 2.265, -29.719, .02], ['parc', -.16, 2.222, -29.64, .02], ['gaz', -.03, 2.36, -30.015, .02], ['gaz', .03, 2.36, -30.015, .02], ['mot:0', -.054, 2.254, -29.901, .018], ['mot:1', .052, 2.254, -29.901, .018],
    ['mol:spd', -.102, 2.84, -30.233], ['mol:hdg', -.05, 2.838, -30.239], ['mol:alt', .041, 2.838, -30.239], ['mol:vs', .088, 2.838, -30.239], ['pa', -.006, 2.832, -30.247, .008], ['pa', .011, 2.832, -30.247, .008], ['ap:spd', .001, 2.814, -30.243, .008], ['nav', -.046, 2.812, -30.243, .008], ['ap:alt', .045, 2.812, -30.243, .008], ['app', .093, 2.812, -30.243, .008], ['qnh', -.282, 2.844, -30.226], ['ech', -.163, 2.819, -30.238],
    ['echt', -.335, 2.541, -30.44, .06], ['fms', -.155, 2.36, -30.12, .06], ['fms', .155, 2.36, -30.12, .06], ['radio', -.17, 2.27, -29.9, .04]],
};

export class Toucher {
  constructor(app) { this.app = app; this.z = null; const b = this.b = document.createElement('div'); b.id = 'bulle'; b.setAttribute('role', 'status'); document.getElementById('fly').append(b); }
  liste() { // zones de l'avion en cours : [objet ou modèle, point, rayon, commande]
    const a = this.app, id = a.f.s.id, m = a.model; if (a.cock.K) return a.cock.K.zones; if (!m.fg) return []; if (m.zones) return m.zones;
    return m.zones = (ZONES[id] || ZONES[famille(id)] || []).map(([a, x, y, z, r]) => ({ o: m.body, p: new THREE.Vector3(x, y, z), r: r || .012, a })).concat(m.plaf ? m.plaf.zones.map(z => ({ ...z, o: m.body })) : [], m.K ? m.K.zones : []);
  }
  pixel(z) { // place et rayon à l'écran, null si derrière la caméra
    const c = this.app.cam2; _v.copy(z.p).applyMatrix4(z.o.matrixWorld); const d = _q.copy(_v).sub(c.position).length(), H = innerHeight; _v.project(c); if (_v.z > 1 || _v.z < -1) return null; return [(_v.x + 1) / 2 * innerWidth, (1 - _v.y) / 2 * H, z.r / d / Math.tan(c.fov * RAD / 2) * H / 2, d];
  }
  trouve(x, y) { let b = null, k = 1e9; for (const z of this.liste()) { const p = this.pixel(z); if (!p) continue; const d = Math.hypot(p[0] - x, p[1] - y), R = Math.min(70, Math.max(20, p[2] * 1.25)); if (d > R) continue; const s = d - p[2] * .3 + p[3] * 2; if (s < k) { k = s; b = z; } } return b; }
  debut(x, y) {
    const z = this.trouve(x, y); if (!z || /^(echt|carte)/.test(z.a) && this.app.grand.sous(x, y)) return false; const [n, k] = z.a.split(':'); this.z = z; this.c = CMD[n](this.app, k); this.x0 = this.x = x; this.y0 = this.y = y; this.acc = 0; this.nb = 0; this.bouge_ = false; this.montre(); return true;
  }
  bouge(x, y) { // rend false si la commande ne se règle pas en glissant : le doigt sert alors à regarder autour
    const c = this.c; if (!this.bouge_) { if (Math.hypot(x - this.x0, y - this.y0) < 7) return true; if (!c.pas && !c.glisse) { this.lache(); return false; } this.bouge_ = true; this.x = x; this.y = y; return true; }
    const dy = y - this.y, dx = x - this.x; this.x = x; this.y = y; if (c.glisse) c.glisse(dy); else { this.acc += Math.abs(dx) > Math.abs(dy) ? dx : -dy; while (Math.abs(this.acc) >= c.px) { const s = Math.sign(this.acc); this.acc -= s * c.px; this.nb++; c.pas(s, this.nb); this.clic(); } } this.app.ui.tick(); this.montre(); return true;
  }
  fin() { const c = this.c; if (!this.bouge_ && c.tap) { this.clic(); const m = c.tap(); if (typeof m === 'string' && m) this.app.ui.toast(m, 1); this.app.ui.tick(); } if (c.muet) this.lache(); else { this.montre(); this.z = null; clearTimeout(this.t); this.t = setTimeout(() => this.b.classList.remove('v'), 1300); } }
  lache() { this.z = null; this.b.classList.remove('v'); }
  clic() { const s = this.app.snd; s.clic && s.clic(); }
  montre() { const p = this.pixel(this.z), b = this.b, c = this.c; if (!p) return; clearTimeout(this.t); const v = c.v ? c.v() : ''; b.innerHTML = ''; b.append(c.n); if (v) { const s = document.createElement('b'); s.textContent = v; b.append(s); } b.classList.add('v'); const w = b.offsetWidth / 2 + 8; b.style.left = clamp(p[0], w, innerWidth - w) + 'px'; b.style.top = Math.max(60, p[1] - 34) + 'px'; }
}
