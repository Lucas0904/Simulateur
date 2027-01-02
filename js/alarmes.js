// Alarmes sonores ajoutées aux annonces de js/sound.js. Seulement la logique : rend ce qu'il faut faire entendre, sans toucher au son.
// Sources et estimations : docs/AVIONS.md, partie « Sons et alarmes ».
import { clamp, scaleAt } from './geo.js';
const FT = .3048, LIGNE = { a320: 1, a350: 1, a380: 1 }, GPWS = { a320: 1, a350: 1, a380: 1, b737: 1, b777: 1, atr72: 1, falcon8x: 1, tbm930: 1 };

export class Alarmes {
  constructor() { this.raz(); }
  raz() { this.t = null; this.sel = null; this.pris = this.loin = 0; this.niv = 0; this.accord = 0; this.fois = {}; this.haut = 0; this.bas = 0; this.ra0 = null; this.vr = 0; this.ta = new Map(); this.apOn = false; }
  // rend { voix: [clé, texte] ou null, accord: vrai tant que l'alerte d'altitude dure, bip: carillon }
  pas(f, ap, app) {
    const t = f.time, id = f.s.id, o = { voix: null, accord: false, bip: false }; if (this.t === null || t < this.t || t - this.t > 3 || this.id !== id) { this.raz(); this.id = id; this.t = t; this.apOn = ap.on; return o; }
    const dt = t - this.t; this.t = t; if (!dt) { o.accord = this.accord > 0; return o; } if (id === 'dr400' || id === 'dr500' || id === 'ask21' || id === 'ec130' || id === 'dhc6' || id === 'cl415' || id === 'rafale') return o;
    const d = f.d, ra = d.ra / FT, fpm = d.vs / FT * 60, alt = d.alt / FT, train = f.s.fixedGear || f.gearPos > .9, sol = f.onGround, tr = ap.dev ? ap.dev() : null;
    const dis = (k, texte, delai, prio) => { if (o.voix && !prio || t - (this.fois[k] ?? -1e9) < delai) return; this.fois[k] = t; o.voix = [k, texte]; };
    // altitude affichée : approche à moins de 750 ft (200 ft au Garmin du TBM), puis écart de plus de 250 ft (200 ft)
    const mute = sol || ap.gsCap || !!ap.land || ap.ver === 'TOGA' || (f.gear > .5 && !f.s.fixedGear && ra < 3000), e = Math.abs(alt - ap.alt), tbm = id === 'tbm930';
    if (this.sel !== ap.alt) { this.sel = ap.alt; this.pris = this.loin = 0; this.niv = e > 1000 ? 0 : 2; this.accord = 0; }
    if (e < 100 && Math.abs(fpm) < 400) this.pris += dt; else if (e > 1000) this.pris = 0; if (mute) { this.pris = 0; this.accord = 0; }
    if (this.niv === 0 && e < (tbm ? 200 : 750)) { this.niv = 1; if (!mute && (tbm || !ap.on)) tbm ? o.bip = true : this.accord = 1.5; } else if (e > 1200) this.niv = 0;
    if (this.pris > 5 && e > (tbm ? 200 : 250)) { this.pris = 0; if (!mute) tbm ? o.bip = true : this.accord = 8; } if (e < 200 && this.accord > 1.5) this.accord = 0;
    this.accord = Math.max(0, this.accord - dt); o.accord = this.accord > 0;
    // pilote automatique coupé : charge de cavalerie sur Airbus (déjà jouée par sound.js), signal simple ailleurs
    if (this.apOn && !ap.on && !LIGNE[id]) o.bip = true; this.apOn = ap.on;
    if (sol) { this.haut = this.bas = 0; this.ra0 = null; this.vr = 0; this.ta.clear(); return o; }
    if (!GPWS[id]) return o;
    // vitesse de rapprochement du sol, lissée
    if (this.ra0 !== null) this.vr += ((this.ra0 - ra) / dt * 60 - this.vr) * Math.min(1, dt * 1.5); this.ra0 = ra;
    const pose = f.flap >= f.s.flaps.length - 2 && train;
    if (!pose && ra < 2450 && ra > 60 && this.vr > 2600 + ra * 1.7 && this.vr > -fpm + 900) dis('v-terrain', 'terrain, terrain', 3, 1);
    // perte de hauteur après le décollage ou une remise de gaz
    if (ra < 1500 && !pose && fpm > 0 && f.in.thr > .6) { this.haut = Math.max(this.haut, alt); this.dec = 1; } else if (ra > 1500 || pose) { this.haut = 0; this.dec = 0; }
    if (this.dec && this.haut && this.haut - alt > Math.max(20, ra * .1) && fpm < -100) dis('v-dont', "don't sink", 4);
    if (ra < 500 && ra > 60 && !train && d.cas > 190 && fpm < 0) dis('v-trop', 'too low, terrain', 4);
    // sous le plan de descente de l'ILS de plus de 1,3 point
    if (tr && train && ra < 1000 && ra > 50 && tr.along > 0 && Math.abs(tr.loc) < 2.5 && tr.gs < -.52) dis('v-plan', 'glideslope', ra < 300 ? 2 : 4);
    // énergie basse : A320 et A350, volets d'approche, entre 100 et 2 000 ft
    const n = clamp(f.flapPos / Math.max(1, f.s.flaps.length - 1), 0, 1), vs = (f.s.vs1 + (f.s.vs0 - f.s.vs1) * n) * Math.sqrt(f.mass / (f.s.Imass || f.mass));
    if (LIGNE[id] && f.flap >= 2 && ra > 100 && ra < 2000 && ap.ver !== 'TOGA' && f.in.thr < .7 && d.cas < vs * 1.13 && (d.dV || 0) < .1) dis('', 'speed, speed, speed', 5);
    if (tbm && !f.stalled && f.stall > .05 && f.stall < .5) dis('vitesse', 'airspeed, airspeed', 5); if (tbm && (f.stalled || f.stall >= .5)) dis('stall', 'stall, stall', 1.9, 1);
    // avion proche : annonce de trafic, 40 secondes avant le croisement ou très près
    if (app && app.atc && app.atc.avions && ra > 1000 && (this.n = (this.n || 0) + 1) % 20 === 0) this.trafic(f, app.atc.avions(), dis);
    return o;
  }
  trafic(f, L, dis) {
    const d = f.d, k = scaleAt(f.y), vx = Math.sin(d.trk * Math.PI / 180) * d.gs, vy = Math.cos(d.trk * Math.PI / 180) * d.gs;
    for (const a of L) {
      if (a.sol === true || a.haut < 100 || !(a.gs > 30)) continue; const x = (a.x - f.x) * k, y = (a.y - f.y) * k, z = a.alt - d.alt, D = Math.hypot(x, y); if (D > 14000 || Math.abs(z) > 1200) continue;
      const h = (a.hdg || 0) * Math.PI / 180, wx = Math.sin(h) * a.gs - vx, wy = Math.cos(h) * a.gs - vy, w = -(x * wx + y * wy) / Math.max(1, D), tau = w > 1 ? D / w : 1e9, passe = w > 1 ? Math.abs(x * wy - y * wx) / Math.max(1, Math.hypot(wx, wy)) : D, zz = Math.abs(z + ((a.vs || 0) - d.vs) * Math.min(tau, 40));
      if ((tau < 40 && passe < 1500 || D < 1100) && (Math.abs(z) < 260 || zz < 200) && f.time - (this.ta.get(a.id) ?? -1e9) > 60) { this.ta.set(a.id, f.time); dis('v-trafic', 'traffic, traffic', 8); }
    }
  }
}
