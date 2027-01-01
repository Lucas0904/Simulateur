// Météo détaillée : description, réglages à l'écran, et tout ce qui change avec le temps (rafales, cisaillement, éclairs, givre, transitions).
import * as THREE from '../vendor/three.module.min.js';
import { WX } from './content.js';
import { ventA } from './meteo-reelle.js';
import { RAD, KT, FT, clamp, lerp, smooth, wrap180, scaleAt, offset } from './geo.js';

const nf = n => Math.round(n).toLocaleString('fr-FR'), log = (a, b) => ({ to: v => Math.log(v / a) / Math.log(b / a) * 100, from: p => a * (b / a) ** (p / 100), lo: a, hi: b }), dg = v => String(Math.round(v) || 360).padStart(3, '0') + '°';
const mot = (...L) => v => L[Math.min(L.length - 1, Math.round(v))], dist = v => v >= 9950 ? nf(v / 1000) + ' km' : v >= 1000 ? (v / 1000).toFixed(1).replace('.', ',') + ' km' : nf(v / 10) * 10 + ' m', oct = v => v ? `${v} huitième${v > 1 ? 's' : ''}` : 'Aucun';
// clé, nom, minimum, maximum, pas, texte, échelle
const G = [
  ['Vent', [['dir', 'Direction au sol', 0, 350, 10, dg], ['kt', 'Force au sol', 0, 60, 1, v => v + ' kt'], ['gust', 'Rafales', 0, 40, 1, v => v ? `+ ${v} kt` : 'Aucune'], ['dir2', 'Direction à 10 000 ft', 0, 350, 10, dg], ['kt2', 'Force à 10 000 ft', 0, 150, 5, v => v + ' kt'], ['turb', 'Turbulences', 0, 4, 1, mot('Aucune', 'Légères', 'Modérées', 'Fortes', 'Extrêmes')], ['shear', 'Cisaillement près de la piste', 0, 3, 1, mot('Aucun', 'Léger', 'Modéré', 'Fort')]]],
  ['Visibilité et brouillard', [['vis', 'Visibilité générale', 0, 100, 1, dist, log(300, 70000)], ['fog', 'Brouillard au sol', 0, 100, 1, v => v > 2400 ? 'Aucun' : 'visibilité ' + dist(v), log(2500, 40)], ['fogh', 'Épaisseur du brouillard', 0, 100, 1, v => `${nf(v / 5) * 5} m, soit ${nf(v / FT / 10) * 10} ft`, log(10, 500)], ['fogp', 'Répartition du brouillard', 0, 1, .1, v => v < .15 ? 'Uniforme' : v < .7 ? 'Irrégulier' : 'En bancs']]],
  ['Nuages', [['c1', 'Couche basse', 0, 8, 1, oct], ['b1', 'Base', 0, 100, 1, v => nf(v / 100) * 1 * 100 + ' ft', log(150, 15000)], ['h1', 'Épaisseur', 0, 100, 1, v => nf(v / 100) * 100 + ' ft', log(500, 25000)], ['c2', 'Couche moyenne', 0, 8, 1, oct], ['b2', 'Base', 6000, 22000, 500, v => nf(v) + ' ft'], ['ci', "Voile d'altitude (cirrus)", 0, 1, .1, v => v < .05 ? 'Aucun' : v < .4 ? 'Fin' : v < .75 ? 'Étendu' : 'Épais']]],
  ['Précipitations et orage', [['rain', 'Pluie', 0, 1, .1, v => v ? v < .35 ? 'Faible' : v < .7 ? 'Modérée' : 'Forte' : 'Aucune'], ['snow', 'Neige', 0, 1, .1, v => v ? v < .35 ? 'Faible' : v < .7 ? 'Modérée' : 'Forte' : 'Aucune'], ['storm', 'Orage', 0, 3, 1, mot('Aucun', 'Isolé', 'Actif', 'Violent')], ['ice', 'Givrage', 0, 2, 1, mot('Désactivé', 'Selon le froid et les nuages', 'Fort')]]],
  ['Air et piste', [['T', 'Température au sol', -30, 45, 1, v => String(v).replace('-', '−') + ' °C'], ['qnh', 'Pression', 950, 1050, 1, v => v + ' hPa'], ['rwy', 'État de la piste', 0, 5, 1, mot('Selon la météo', 'Sèche', 'Mouillée', 'Inondée', 'Enneigée', 'Verglacée')]]],
];
const ALL = G.flatMap(g => g[1]), DEF = { dir: 250, kt: 6, gust: 0, dir2: 270, kt2: 25, turb: 0, shear: 0, vis: 60000, fog: 2500, fogh: 95, fogp: .3, c1: 1, b1: 5000, h1: 2600, c2: 0, b2: 12000, ci: 0, rain: 0, snow: 0, storm: 0, ice: 1, T: 18, qnh: 1018, rwy: 0 };
const TB = [0, .3, .8, 1.5, 2.6];
// Garde seulement des valeurs connues et possibles (réglages enregistrés ou reçus d'un ami).
export function clean(d) { if (!d || typeof d !== 'object') return null; const o = {}; for (const [k, , a, b, , , s] of ALL) { const v = +d[k], lo = s ? Math.min(s.lo, s.hi) : a, hi = s ? Math.max(s.lo, s.hi) : b; o[k] = Number.isFinite(v) ? clamp(v, lo, hi) : DEF[k]; } return o; }
// Réglages de l'écran vers description utilisée par le simulateur (altitudes au-dessus du terrain, en mètres).
export function toWx(d, elev = 0) {
  d = clean(d); const base = d.b1 * FT, dT = d.T - 15 + elev * .0065;
  return { n: 'Personnalisée', w: [d.dir, d.kt], gust: d.gust, wa: [d.dir2, d.kt2], turb: TB[d.turb], shear: d.shear, vis: d.vis, cover: d.c1 / 8, base, top: base + d.h1 * FT, c2: d.c2 / 8, b2: Math.max(d.b2 * FT, base + 300), ci: d.ci, rain: d.rain, snow: d.snow, storm: d.storm, ice: d.ice, dT, T: d.T, qnh: d.qnh, rwy: d.rwy, ...(d.fog < 2400 ? { fog: { vis: d.fog, h: d.fogh, patch: d.fogp, wave: Math.min(60, d.fogh * .3) } } : {}) };
}
export function fromWx(w, elev = 0) { // pour partir d'un préréglage
  const f = w.fog, wa = w.wa || alt(w); return clean({ dir: w.w[0], kt: w.w[1], gust: w.gust || 0, dir2: Math.round(wa[0] / 10) * 10 % 360, kt2: Math.round(wa[1] / 5) * 5, turb: TB.reduce((b, v, i) => Math.abs(v - w.turb) < Math.abs(TB[b] - w.turb) ? i : b, 0), shear: w.shear || 0, vis: w.vis, fog: f ? f.vis : 2500, fogh: f ? f.h : 95, fogp: f ? f.patch || 0 : .3, c1: Math.round(w.cover * 8), b1: (w.b0 ?? w.base) / FT, h1: (w.top - w.base) / FT, c2: Math.round((w.c2 || 0) * 8), b2: Math.round((w.b2 || 3600) / FT / 500) * 500, ci: w.ci || 0, rain: +w.rain || 0, snow: w.snow || 0, storm: w.storm || 0, ice: w.ice ?? 1, T: Math.round(w.T ?? w.dT + 15 - elev * .0065), qnh: Math.round(w.qnh), rwy: w.rwy || 0 });
}
// Aux Antilles, les mêmes temps types avec la chaleur, l'alizé d'est et ses petits cumulus bas ; neige et verglas restent tels quels, pour qui les demande
const TROP = { beau: { cover: .22, base: 650, top: 1500, w: [80, 12], wa: [90, 15], dT: 13, qnh: 1016 }, nuages: { cover: .5, base: 600, top: 2300, w: [80, 15], wa: [90, 20], dT: 12, qnh: 1015 }, voile: { w: [90, 11], wa: [100, 15], dT: 13, qnh: 1014, base: 650, top: 1300, cover: .15 }, couvert: { w: [100, 16], wa: [110, 25], dT: 10, qnh: 1012 }, tempete: { w: [70, 40], wa: [80, 75], dT: 11, qnh: 992 }, orage: { w: [110, 14], wa: [110, 30], dT: 12, qnh: 1011 }, chaleur: { w: [120, 5], dT: 17, qnh: 1014 } };
export const tropical = k => { const w = WX[k] || WX.beau; return { ...w, ...(TROP[k] || (WX[k] ? {} : TROP.beau)) }; };
const alt = w => [(w.w[0] + 25) % 360, w.w[1] * 2 + 12]; // en altitude le vent tourne à droite et forcit
export const describe = w => { const L = [`${dg(w.w[0])} ${Math.round(w.w[1])}${w.gust ? ' à ' + Math.round(w.w[1] + w.gust) : ''} kt`, w.fog ? 'brouillard, ' + dist(w.fog.vis) : dist(w.vis)]; if (w.storm) L.push('orage'); if (w.snow) L.push('neige'); else if (w.rain) L.push('pluie'); return L.join(', '); };

// Curseurs. d : réglages, ch(d) à chaque changement.
export function panneau(el, d, ch, open = 0) {
  el.innerHTML = G.map(([t, L], i) => `<details ${i === open ? 'open' : ''}><summary>${t}</summary>${L.map(([k, n, a, b, s, f, e]) => `<label class="mt"><span>${n}</span><output id="mo-${k}">${f(d[k])}</output><input type="range" data-m="${k}" min="${a}" max="${b}" step="${s}" value="${e ? e.to(d[k]) : d[k]}" aria-label="${n}"></label>`).join('')}</details>`).join('');
  el.oninput = e => { const k = e.target.dataset.m; if (!k) return; const D = ALL.find(x => x[0] === k), v = D[6] ? D[6].from(+e.target.value) : +e.target.value, o = (q, w) => { const X = ALL.find(x => x[0] === q); d[q] = w; const i = el.querySelector(`[data-m="${q}"]`); if (i !== e.target) i.value = X[6] ? X[6].to(w) : w; el.querySelector('#mo-' + q).textContent = X[5](w); };
    o(k, v); if (k === 'snow' && v) { if (d.T > 1) o('T', -1); if (d.rain) o('rain', 0); } if (k === 'rain' && v && d.snow) o('snow', 0); if (k === 'T' && v > 3 && d.snow) o('snow', 0); if ((k === 'rain' || k === 'snow') && v && d.c1 < 6) o('c1', 7); if (k === 'storm' && v) { if (d.c1 < 6) o('c1', 6); if (d.h1 < 20000) o('h1', 22000); if (d.b1 > 6000) o('b1', 3000); if (!d.rain && !d.snow) o('rain', .7); } ch(d); };
}

const PAS = ['vis', 'rain', 'snow', 'turb', 'gust', 'qnh', 'dT', 'T', 'cover', 'base', 'top', 'c2', 'b2', 'ci']; // ce qui glisse d'un temps à l'autre
const V = new THREE.Vector3(), MU = [1, 1, .62, .4, .3, .11];
export class Meteo {
  constructor(app) {
    this.a = app; this.g = 0; this.gv = 0; this.da = 0; this.flash = 0; this.next = 8; this.claps = []; this.t = 0;
    this.bolt = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xe8ecff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.bolt.frustumCulled = false; this.bolt.visible = false; this.bolt.renderOrder = 11; app.world.add(this.bolt);
    const n = 1400, p = new Float32Array(n * 3); this.sn = Array.from({ length: n }, () => [Math.random() * 40 - 20, Math.random() * 26 - 13, Math.random() * 40 - 20, Math.random() * 6]); this.snow = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xf4f7fb, size: .055, transparent: true, opacity: .85, depthWrite: false, fog: false })); this.snow.geometry.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.snow.frustumCulled = false; this.snow.visible = false; app.near.add(this.snow);
  }
  // Prépare une description : p = plan de vol, elev = altitude du terrain. doux = changement progressif en vol.
  set(p, elev, doux) {
    const a = this.a, src = p.wx === 'perso' && p.wxp ? toWx(p.wxp, elev) : typeof p.wxd === 'object' && p.wxd ? p.wxd : a.tropiques ? tropical(p.wx) : WX[p.wx] || WX.beau, w = { gust: 0, shear: 0, c2: 0, b2: 3600, ci: 0, rain: 0, snow: 0, storm: 0, ice: 1, rwy: 0, ...src }; this.src = p.wind ? { ...src, w: p.wind } : src; this.el = elev; w.w = [...(p.wind || w.w)]; if (w.trav && !p.wind) { const A = a.byId && a.byId.get(p.to || p.from || p.at), r = A && A.rw && [...A.rw].sort((x, y) => y.len - x.len)[0]; if (r) { w.w[0] = Math.round((r.hdg + w.trav + 360) / 10) * 10 % 360; this.src = { ...src, w: [...w.w] }; } } w.wa = [...(w.wa || alt(w))]; w.fog = w.fog ? { ...w.fog } : null; w.T = w.T ?? w.dT + 15 - elev * .0065;
    // la pluie et la neige cachent aussi le paysage
    w.vis = Math.min(w.vis, w.snow ? lerp(5000, 450, w.snow ** .6) : w.rain ? lerp(20000, 2600, w.rain) : 1e9); w.b0 = w.base; w.t0 = w.top; w.base += elev; w.top += elev; w.b2 += elev;
    w.piste = w.rwy || (w.snow > .25 ? 4 : w.T <= 0 && w.rain ? 5 : w.rain > .75 ? 3 : w.rain || w.snow ? 2 : 1);
    const o = a.wx; this.to = null; w.passe = false; if (w.wh) w.wh = w.wh.map(q => [...q]);
    if (doux && o && o.wa) { // le temps ne change pas d'un coup : doux = constante de temps en secondes
      const T = this.to = { fv: w.fog ? w.fog.vis : 6000, end: !w.fog, w: [...w.w], wa: [...w.wa], tau: doux === true ? 2.2 : doux }; T.fin = this.t + T.tau * 6; for (const q of PAS) { T[q] = w[q]; w[q] = o[q]; } w.w = [...o.w]; w.wa = [...o.wa]; w.passe = true;
      if (w.wh && o.wh) { T.wh = w.wh; w.wh = o.wh.map(q => [...q]); } if (w.fog || o.fog) { const n = w.fog || o.fog; w.fog = { ...n, vis: o.fog ? o.fog.vis : 6000 }; } }
    else { this.g = this.gv = 0; this.blanc = w.piste === 4 ? 1 : 0; this.next = 6; if (a.f) a.f.ice = 0; }
    a.wx = w; this.env(); return w;
  }
  env() { const w = this.a.wx, e = this.a.env, a = (w.w[0] + 200) * RAD; Object.assign(e, { meca: .1 * (w.w[1] + w.gust * .5) * KT, turb: w.turb + w.storm * .5, dT: w.dT, qnh: w.qnh, wet: w.piste === 2 || w.piste === 3, mu: MU[w.piste] }); w.wind = [Math.sin(a) * w.w[1] * .7, -Math.cos(a) * w.w[1] * .7]; }
  // Vent à la hauteur h : profil près du sol, rotation jusqu'à 10 000 ft, courant fort au-dessus, rafales et rabattant.
  wind(h, o) {
    const a = this.a, w = a.wx, f = a.f, gnd = f && f.d && !f.pont ? f.d.gnd : 0, z = Math.max(2, h - gnd), wa = w.wa || alt(w), s = clamp(Math.log(z / .1) / Math.log(100), .25, 1.45), R = w.wh && w.wh.length > 1 ? ventA(w.wh, h) : null, u = R ? smooth(150, Math.max(900, w.wh[0][0] - gnd), z) : smooth(150, 3048, z), kt = (R ? lerp(w.w[1] * s, R[1], u) : lerp(w.w[1] * s, wa[1], u) * (1 + .75 * smooth(3048, 10500, z))) + this.g * w.gust * (1 - .7 * smooth(300, 2500, z)) * Math.min(1, s), d = (w.w[0] + wrap180((R ? R[0] : wa[0]) - w.w[0]) * u + this.da * (1 - u)) * RAD, v = kt * KT; o.set(-Math.sin(d) * v, 0, Math.cos(d) * v);
    if (w.shear && f && this.mb && z < 600) { const m = this.mb, sc = scaleAt(f.y), x = (f.x - m[0]) * sc, y = (f.y - m[1]) * sc, r = Math.hypot(x, y), R = 850, q = r < R ? r / R : Math.exp(-(r - R) / 700), U = [0, 7, 13, 20][w.shear] * q * smooth(600, 90, z); if (r > 1) { o.x += x / r * U; o.z -= y / r * U; } o.y = r < R * 1.4 ? -[0, 4, 8, 13][w.shear] * (1 - (r / R / 1.4) ** 2) * Math.min(1, z / 180) : 0; }
    return o;
  }
  update(dt, run) {
    const a = this.a, w = a.wx, f = a.f; if (!w.wa) return; this.t += dt; const T = this.to;
    if (T) { const fin = this.t > T.fin, k = fin ? 1 : 1 - Math.exp(-dt / T.tau), L = (x, y) => Math.exp(lerp(Math.log(x), Math.log(y), k)), V2 = (o, n) => { o[0] = (o[0] + wrap180(n[0] - o[0]) * k + 360) % 360; o[1] = lerp(o[1], n[1], k); };
      for (const q of PAS) w[q] = q === 'vis' ? L(w.vis, T.vis) : lerp(w[q], T[q], k); if (w.fog) { w.fog.vis = L(w.fog.vis, T.fv); if (T.end && (fin || w.fog.vis > 5000)) w.fog = null; }
      V2(w.w, T.w); V2(w.wa, T.wa); if (T.wh) w.wh.forEach((q, i) => { const n = T.wh[i]; q[0] = lerp(q[0], n[0], k); q[1] = (q[1] + wrap180(n[1] - q[1]) * k + 360) % 360; q[2] = lerp(q[2], n[2], k); }); if (fin) { for (const q of PAS) w[q] = T[q]; this.to = null; w.passe = false; } this.env(); }
    this.blanc = clamp((this.blanc || 0) + ((w.piste === 4 ? 1 : 0) - (this.blanc || 0)) * Math.min(1, dt / 5), 0, 1);
    if (run) {
      this.gv += (-this.gv * .9 - this.g * .5 + (Math.random() - .5) * 22 * Math.sqrt(Math.min(dt, .1))) * dt; this.g = clamp(this.g + this.gv * dt, -.25, 1.05); if (this.t > (this.gt || 0)) { this.gt = this.t + 3 + Math.random() * 7; this.gv += Math.random() * 1.5 - .25; } this.da = Math.sin(this.t * .21) * 6 * Math.min(1, w.gust / 12) + Math.sin(this.t * .057) * 5;
      if (w.shear) { const gros = f.s.ligne && !f.s.supersonic, r = a.arr && !f.onGround && f.d.agl > 200 || !a.cur ? a.arr && a.arr.t : a.arr && a.arr.t; if (r && !(f.onGround && f.d.gs < 40)) { const [x, y] = offset(r.x, r.y, r.hdg + 180, 1700); this.mb = [x, y]; } else if (f.onGround) this.mb = offset(f.x, f.y, f.d.hdg, 3200);
        const W = a.env.windAt(f.pos.y, V), hw = -(W.x * Math.sin(f.d.hdg * RAD) - W.z * Math.cos(f.d.hdg * RAD)), k = Math.min(1, dt / 4); this.hw = lerp(this.hw ?? hw, hw, k); if (!f.onGround && f.d.agl < 450 && this.hw - hw > 5 && this.t > (this.wt || 0)) { this.wt = this.t + 25; if (gros) { a.ui.toast('Cisaillement de vent : pleine poussée, assiette 17°', 1); a.snd.say('Windshear, windshear, windshear', 'en-US', 1.15); } else a.ui.toast('Cisaillement de vent : plein gaz, garde ta vitesse', 1); }
        // tourbillons au bord du rabattant ; le radar des avions de ligne le voit avant d'y entrer
        if (this.mb) { const sc = scaleAt(f.y), dx = (this.mb[0] - f.x) * sc, dy = (this.mb[1] - f.y) * sc, r = Math.hypot(dx, dy); a.env.rotor = Math.exp(-(((r - 1100) / 500) ** 2)) * w.shear * .45 * smooth(700, 250, f.d.agl);
          const q = Math.abs(wrap180(Math.atan2(dx, dy) * 180 / Math.PI - f.d.trk)), vu = gros && w.shear > 1 && r > 1000 && r < 2800 && q < 25 && f.d.ra < 370 && (f.onGround ? f.d.gs > 15 && f.d.cas < 100 : f.d.ra > 15 && f.d.vs < 0); if (vu && this.t > (this.wp || 0)) { this.wp = this.t + 60; a.ui.toast(f.onGround ? 'Cisaillement devant : arrête le décollage' : 'Cisaillement devant : remets les gaz', 1); a.snd.say(f.onGround ? 'Windshear ahead, windshear ahead' : 'Go around, windshear ahead', 'en-US', 1.1); } } }
      else a.env.rotor = 0;
      this.icing(dt, w, f);
    }
    this.storm(dt, w, run); this.flakes(dt, w, f);
  }
  icing(dt, w, f) { // givre entre 0 et −20 °C dans les nuages ou sous les précipitations
    const T = w.T - Math.max(0, f.pos.y - f.d.gnd) * .0065, c1 = f.pos.y > w.base && f.pos.y < w.top && w.cover > .85, wet = c1 || this.a.sky.puff > .3 || w.fog && f.d.agl < w.fog.h || (w.rain || w.snow * .3) && f.pos.y < w.base, on = w.ice && T < 1 && T > -22 && T + f.d.tas ** 2 / 2230 < 2 && wet && f.d.cas > 40, k = on ? (f.antiIce ? -1 / 40 : 1 / 150 * (w.rain ? 2.5 : 1) * (w.ice > 1 ? 2.5 : 1)) : T > 2 ? -1 / 25 : f.antiIce ? -1 / 40 : -1 / 900;
    f.ice = clamp((f.ice || 0) + k * dt, 0, 1); if (f.ice > .05 && !f.antiIce && f.s.fam !== 'dr400' && f.s.id !== 'rafale' && this.a.atc.o.copilote) { f.antiIce = true; this.a.ui.toast('Givrage : le copilote allume l\'antigivrage'); } const n = f.ice > .6 ? 2 : f.ice > .15 ? 1 : 0; if (n > (this.in || 0)) this.a.ui.toast(n > 1 ? 'Givrage fort : descends vers un air plus chaud' : f.s.fam === 'dr400' ? "Du givre se forme : cet avion n'a pas d'antigivrage, sors du nuage" : 'Du givre se forme : allume l\'antigivrage (Pause, Météo)', 1); this.in = n;
    if (f.antiIce && f.ice > .05 && k < 0 && !f.s.supersonic && Math.random() < dt * .5) this.a.snd.thud(.12); // des plaques se détachent
  }
  storm(dt, w, run) {
    const a = this.a, m = this.bolt.material; this.flash = Math.max(0, this.flash - dt * 5); if (this.re && (this.re -= dt) <= 0) { this.flash = Math.max(this.flash, .7); this.re = 0; } m.opacity = clamp(this.flash * 1.4, 0, 1); this.bolt.visible = this.flash > .05 && this.vu;
    if (w.storm && run && (this.next -= dt) < 0) { this.next = -Math.log(1 - Math.random() * .95) * [0, 22, 11, 5][w.storm] + .8; this.flash = 1; this.re = .09 + Math.random() * .12; const f = a.f, d = 1200 + Math.random() ** 1.5 * 13000, an = Math.random() * 6.283, X = Math.sin(an) * d, Z = -Math.cos(an) * d, y0 = w.base + 150, y1 = f.d.gnd - 20; this.vu = Math.random() < .6; this.claps.push([d / 340, d]);
      if (this.vu) { const P = [], br = (x, y, z, end, s) => { let n = 0; while (y > end && n++ < 60) { const q = [x + (Math.random() - .5) * s, y - (y0 - y1) / 34 * (.5 + Math.random()), z + (Math.random() - .5) * s]; for (const e of [0, 5, 10]) P.push(x + e, y, z - e, q[0] + e, q[1], q[2] - e); [x, y, z] = q; if (s > 60 && Math.random() < .14) br(x, y, z, y - (y0 - y1) * .3, s * .8); } }; br(X, y0, Z, y1, 90); this.bolt.geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); this.bolt.geometry.setDrawRange(0, P.length / 3); } }
    if (this.claps.length) this.claps = this.claps.filter(c => { if ((c[0] -= dt) > 0) return true; a.snd.thunder && a.snd.thunder(c[1]); return false; });
  }
  flakes(dt, w, f) { // flocons autour de l'avion, vus de l'extérieur
    const a = this.a, on = w.snow > .02 && a.phase === 'fly' && a.view !== 'cockpit' && f.pos.y < w.base; this.snow.visible = on; if (!on) return; const p = this.snow.geometry.attributes.position, A = p.array, c = a.cam2.position, v = f.vel, W = a.env.windAt(f.pos.y, V), n = Math.round(this.sn.length * clamp(w.snow * 1.1, .15, 1)), R = [20, 13, 20]; for (let i = 0; i < n; i++) { const q = this.sn[i]; q[0] += (W.x * .8 - v.x + Math.sin(this.t * 1.3 + q[3]) * .5) * dt; q[1] -= (1.3 + v.y) * dt; q[2] += (W.z * .8 - v.z + Math.cos(this.t * 1.1 + q[3]) * .5) * dt; for (let k = 0; k < 3; k++) { const m = R[k]; q[k] = ((q[k] + m) % (2 * m) + 2 * m) % (2 * m) - m; A[i * 3 + k] = q[k] + c.getComponent(k); } } this.snow.geometry.setDrawRange(0, n); p.needsUpdate = true; this.snow.material.color.copy(a.terrain.uni.uFogC.value).multiplyScalar(1.5);
  }
}
