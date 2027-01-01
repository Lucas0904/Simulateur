// Pilote automatique : cap, navigation, altitude, vitesse verticale, automanette, approche ILS et atterrissage auto.
import { RAD, DEG, KT, FT, NM, G, clamp, lerp, wrap180, wrap360, between, scaleAt } from './geo.js';
import { Trajet } from './trajet.js';

export class Autopilot {
  constructor(f) {
    this.f = f; this.athr = false; this.latOn = this.altOn = this.vsOn = false; // quatre modes indépendants : vitesse (athr), cap ou route (latOn), altitude, vario
    this.gere = false;                // vitesse gérée par le calculateur (Airbus)
    this.set = {};                    // valeurs réglées à la main avant d'activer un mode
    this.hdg = 0; this.alt = 5000; this.vs = 0; this.spd = f.s.vy;
    this.lat = 'HDG'; this.ver = 'ALT'; this.app = false; this.gsCap = false; this.land = null;
    this.plan = []; this.wp = 0; this.ils = null; this.log = []; this.tr = new Trajet(this); this.radio = null; // tr : trajectoire arrondie du plan ; radio : récepteurs VOR et ADF
  }
  get on() { return this.latOn || this.altOn || this.vsOn; }
  set on(v) { this.latOn = this.altOn = this.vsOn = !!v; }
  get full() { return this.latOn && (this.altOn || this.vsOn); }
  get vert() { return this.altOn || this.vsOn; }
  get rate() { return this.f.s.rate || this.f.s.ligne ? this.f.s.rate || 1500 : this.f.s.id === 'dr400' ? 350 : this.f.s.fam === 'dr400' ? 500 : 1200; } // vario habituel, ft/min
  // valeur du moment, reprise si rien n'a été réglé
  now(k) { const d = this.f.d, s = this.f.s; return k === 'spd' ? Math.round(clamp(d.cas || 0, 60, s.vmo)) : k === 'hdg' ? Math.round(d.hdg) % 360 : k === 'alt' ? Math.max(0, Math.round(d.alt / FT / 100) * 100) : Math.round(d.vs / FT * 60 / 100) * 100; }
  // active ou coupe un seul mode ; rend un message si c'est refusé
  toggle(k) {
    const f = this.f; if (k === 'spd') { this.athr = !this.athr; this.gere = false; if (this.athr) { if (!this.set.spd) this.spd = this.now('spd'); if (!f.onGround) this.spd = Math.max(this.spd, Math.round(f.s.vs1 * 1.1)); f.in.thr = Math.min(1, f.in.thr); f.ab = 0; } this.set.spd = false; return null; }
    const act = k === 'hdg' ? this.latOn && this.lat === 'HDG' : k === 'alt' ? this.altOn && !this.gsCap : this.vsOn && !this.gsCap;
    if (!act && f.d.ra < 30) return 'Pilote auto disponible au-dessus de 100 ft';
    if (k === 'hdg') { if (this.lat === 'LOC' || act) this.app = this.gsCap = false; if (act) this.latOn = false; else { if (!this.set.hdg) this.hdg = this.now('hdg'); this.latOn = true; this.lat = 'HDG'; } }
    else { if (this.gsCap) { this.app = this.gsCap = false; this.altOn = this.vsOn = false; }
      if (k === 'alt') { this.altOn = !act; if (!act && !this.set.alt) this.alt = this.now('alt'); if (!act && !this.vsOn) { this.ver = 'ALT'; this.vs = 0; } }
      else { this.vsOn = !act; if (!act && !this.set.vs) this.vs = this.now('vs'); this.ver = act ? 'ALT' : 'VS'; if (act) this.vs = 0; } }
    this.set[k] = false; this.land = null; if (!this.on) this.off(); return null;
  }
  engage() {
    const d = this.f.d;
    if (d.ra < 30) return 'Pilote auto disponible au-dessus de 100 ft';
    this.latOn = this.altOn = this.vsOn = true; if (!this.set.hdg) this.hdg = Math.round(d.hdg); this.ver = 'VS'; if (!this.set.vs) this.vs = this.now('vs'); this.set = {};
    if (this.lat !== 'NAV' || !this.plan.length) this.lat = 'HDG';
    this.gsCap = false; this.land = null;
    return null;
  }
  regle(k, v, vite) { // règle une valeur d'un cran ; v = -1 ou 1
    const n = this.crans || (this.crans = {}); n[k] = (n[k] || 0) + v; const f = this.f, act = k === 'spd' ? this.athr : k === 'hdg' ? this.latOn && this.lat === 'HDG' : this.gsCap ? false : k === 'alt' ? this.altOn : this.vsOn; if (!act && !this.set[k]) { this[k] = this.now(k); this.set[k] = true; }
    if (k === 'spd') this.gere = false; if (k === 'spd') this.spd = clamp(this.spd + v * (vite ? 5 : 1), 60, f.s.vmo); if (k === 'hdg') this.hdg = Math.round(wrap360(this.hdg + v * (vite ? 5 : 1))); if (k === 'alt') this.alt = clamp(Math.round(this.alt / 100) * 100 + v * (vite ? 500 : 100), 0, f.s.ceil); if (k === 'vs') this.vs = clamp(Math.round(this.vs / 100) * 100 + v * 100, -8000, 8000);
    if (k === 'alt' && this.vsOn && this.altOn && !this.gsCap && Math.sign(this.vs) !== Math.sign(this.alt - f.d.alt / FT)) { this.vsOn = false; this.ver = 'ALT'; this.vs = 0; }
  }
  route() { if (!this.plan.length) return 'Choisis une destination sur la carte'; if (this.latOn && this.lat === 'NAV') { this.lat = 'HDG'; this.hdg = this.now('hdg'); } else if (this.f.d.ra < 30) return 'Pilote auto disponible au-dessus de 100 ft'; else { this.lat = 'NAV'; this.latOn = true; } return null; }
  direct(i) { if (i < 0 || i >= this.plan.length) return; this.wp = i; this.tr.part(); }
  // suit la radiale réglée sur le VOR 1
  radiale() {
    const r = this.radio && this.radio.r[0]; if (this.latOn && this.lat === 'VOR') { this.lat = 'HDG'; this.hdg = this.now('hdg'); return null; } if (!r || !r.b) return 'Aucun VOR à portée. Choisis une balise sur la carte.'; if (!r.ok) return `${r.b.id} est hors de portée : monte ou rapproche-toi`; if (this.f.d.ra < 30) return 'Pilote auto disponible au-dessus de 100 ft';
    r.auto = false; this.lat = 'VOR'; this.latOn = true; this.app = this.gsCap = false; return null;
  }
  // descente gérée : palier jusqu'au début de descente, puis pente constante jusqu'à l'altitude choisie. tout : descente déjà autorisée, à 1000 ft/min avant le profil
  // vitesse publiée à respecter : jusqu'au point pour un départ, à partir du point pour une arrivée
  limite() { let b = null; for (let i = 0; i < this.plan.length; i++) { const p = this.plan[i]; if (p.v && (p.sd ? i >= this.wp - (this.tr.T && this.tr.T.S[this.tr.k] && this.tr.T.S[this.tr.k].arc ? 1 : 0) : p.st && (i < this.wp || i === this.wp && between(this.f.x, this.f.y, p.x, p.y).d < 5000)) && !(b && b.v < p.v)) b = p; } return b; }
  descente(but, tout) {
    const d = this.f.d, alt = d.alt / FT; if (this.altOn && this.ver === 'DES') { this.ver = 'ALT'; this.vs = 0; this.alt = this.now('alt'); return null; } if (!this.plan.length || !this.tr.T) return 'Choisis une destination sur la carte'; if (d.ra < 30) return 'Pilote auto disponible au-dessus de 100 ft'; if (this.gsCap) return 'Plan de descente ILS déjà suivi';
    but = but ?? this.palierFinal(); if (but > alt - 300) return "Déjà à l'altitude d'approche"; if (this.lat !== 'LOC') this.lat = 'NAV'; this.latOn = this.altOn = true; this.vsOn = false; this.vs = 0; this.ver = 'DES'; this.alt = but; this.pal = d.alt; this.tot = !!tout; this.set = {}; this.land = null; return null;
  }
  // remise de gaz : pleine poussée, montée à la vitesse d'approche dans l'axe, puis accélération
  remise(mini = 0) {
    const f = this.f, d = f.d, s = f.s, e = (this.ils ? this.ils.elev : d.gnd) / FT, l = s.fam === 'dr400'; if (f.onGround || d.ra < 1) return 'La remise de gaz se fait avant de toucher la piste'; if (f.crashed) return null;
    this.app = this.gsCap = this.gere = false; this.land = null; this.set = {}; this.latOn = this.altOn = this.athr = true; this.vsOn = false; this.vs = 0; this.lat = 'GA'; this.ver = 'TOGA'; this.hdg = Math.round(this.ils ? this.ils.hdg : d.hdg) % 360; this.alt = Math.ceil(Math.max(e + (l ? 1000 : s.fam === 'tbm930' || s.fam === 'dhc6' || s.fam === 'cl415' ? 2000 : 3000), mini, d.alt / FT + 300) / 100) * 100; this.spd = l ? s.vy : s.vref + 10; this.acc = e + (l ? 500 : 1500); f.spoil = 0; f.armed = false; return null;
  }
  palierFinal() { return Math.ceil(((this.ils ? this.ils.elev : 0) / FT + (this.f.s.fam === 'dr400' ? 1000 : this.f.s.fam === 'tbm930' || this.f.s.fam === 'dhc6' || this.f.s.fam === 'cl415' ? 1800 : 3000)) / 100) * 100; }
  approche() {
    if (!this.ils) return "Pas d'approche aux instruments sur ce terrain"; this.app = !this.app; if (this.app && !this.full) { const L = this.lat; if (this.engage()) { this.app = false; return 'Pilote auto disponible au-dessus de 100 ft'; } if (L === 'NAV') this.lat = L; }
    if (!this.app) { this.gsCap = false; if (this.lat === 'LOC') { this.lat = 'HDG'; this.hdg = this.now('hdg'); } } return null;
  }
  off() { this.latOn = this.altOn = this.vsOn = false; this.f.law = null; this.land = null; this.gsCap = false; this.app = false; }

  // écarts ILS : { loc (degrés), gs (degrés), dist (m) }
  dev(r = this.ils) {
    if (!r) return null;
    const f = this.f, sc = scaleAt(r.y), dx = (f.x - r.x) * sc, dy = (f.y - r.y) * sc;
    const s = Math.sin(r.hdg * RAD), c = Math.cos(r.hdg * RAD);
    const along = -(dx * s + dy * c), xt = dx * c - dy * s;     // distance avant le seuil, écart à droite de l'axe
    const h = f.pos.y + Math.min(...f.s.gear.map(g => g.p[1])) - r.elev;
    return { along, xt, loc: Math.atan2(xt, along + r.len + 300) * DEG, gs: Math.atan2(h, Math.max(1, along + 300)) * DEG - 3, h, slope: (along + 300) * Math.tan(3 * RAD) };
  }

  update(dt) {
    const f = this.f, d = f.d, s = f.s, dv = this.dev(); this.tr.step(dt); if (this.radio) this.radio.step(dt);
    // --- automanette
    f.vitTenue = this.athr;
    if (this.athr && !f.crashed) {
      const flare = this.land === 'FLARE' || this.land === 'ROLL';
      if (this.ver === 'TOGA' && this.altOn) f.in.thr = Math.min(s.supersonic ? .7 : 1, f.in.thr + dt * .5); // Rafale : poussée réduite, il en a trop
     
      else if (flare) f.in.thr = Math.max(0, f.in.thr - dt * 0.25);
      else {
        let tgt = this.spd; if (this.latOn && this.lat === 'NAV') { const p = this.limite(); if (p && p.v < tgt) { tgt = Math.max(p.v, s.vs1 * 1.25); if (this.lp !== p.id) this.msg = `${p.v} kt au plus (${p.id})`; } this.lp = p ? p.id : null; } const mk = s.mmo ? d.cas * (s.mmo - 0.02) / Math.max(0.1, d.mach) : 1e9;
        tgt = Math.min(tgt, mk, s.vmo - 5, f.vmaxConf - 5);
        const err = (tgt - d.cas) * KT, want = clamp(err * 0.12, -0.9, 1.4);
        const rate = s.ligne && !s.supersonic ? 0.11 : 0.16;
        // avions de ligne : poussée de montée, réduite en bas et complète vers 33 000 ft
        const clb = s.clb && f.flap < .5 ? Math.max(f.in.thr - .04 * dt, s.clb + (1 - s.clb) * clamp(d.alt / FT / 33000, 0, 1)) : 1;
        f.in.thr = clamp(f.in.thr + clamp((want - (d.dV || 0)) * 0.09, -rate, rate) * dt, 0, clb);
      }
    }
    if (!this.on) { f.law = null; return; }
    const V = Math.max(30, d.tas), gv = G / V;
    // --- latéral
    let bankC = 0, rud, trkT = null, ff = 0;
    if (this.app && this.lat !== 'LOC' && dv && dv.along > 0 && dv.along < 40000 && Math.abs(dv.loc) < 2.2 && Math.abs(wrap180(d.trk - this.ils.hdg)) < 100) this.lat = 'LOC';
    if (this.lat === 'GA') trkT = dv && Math.abs(dv.xt) < 2000 ? this.ils.hdg - clamp(dv.xt / Math.max(250, V * 9) * DEG, -20, 20) : this.hdg;
    else if (this.lat === 'LOC' && dv) {
      trkT = this.ils.hdg - clamp(dv.xt / Math.max(250, V * 9) * DEG, -35, 35);
    } else if (this.lat === 'NAV' && this.plan.length) {
      if (this.tr.T && !this.tr.fini) { const q = this.tr.consigne(); trkT = q.trk; ff = q.bank; } else trkT = this.tr.fini ? this.tr.crs : between(f.x, f.y, this.plan[this.wp].x, this.plan[this.wp].y).brg; // route finie : tout droit
    } else if (this.lat === 'VOR' && this.radio) { // axe VOR, cap tenu dans le cône de silence au-dessus de la balise
      const r = this.radio.r[0]; if (!r.b || !r.ok) { this.lat = 'HDG'; this.hdg = this.now('hdg'); this.msg = 'VOR perdu : le pilote auto garde le cap'; } else trkT = r.crs - (r.cone ? 0 : clamp(r.d * Math.sin(r.ecart * RAD) / Math.max(600, V * 12) * DEG, -45, 45));
    }
    if (trkT !== null) { const m = ff && s.ligne ? 30 : ff ? 27 : 25; bankC = clamp(ff + wrap180(trkT - d.trk) * 1.3, -m, m); }
    else bankC = clamp(wrap180(this.hdg - d.hdg) * 1.2, -25, 25);
    if (d.cas < s.vs1 * 1.15) bankC = clamp(bankC, -15, 15);
    this.bankCmd = bankC;
    // --- vertical
    let vsC;
    if (this.app && !this.gsCap && this.full && this.lat === 'LOC' && dv && Math.abs(dv.gs) < 0.12) { this.gsCap = true; }
    const haut = this.app && !this.gsCap && this.full && this.lat === 'LOC' && this.ver !== 'TOGA' && dv && Math.abs(dv.loc) < .5 && dv.along > 2 * NM && dv.along < 18 * NM ? dv.h - dv.slope : 0; if (haut > 15 && haut < 1500 * FT && !this.sur) { this.sur = 1; this.msg = 'Au-dessus du plan : le pilote auto descend pour le rattraper'; } if (!this.app) this.sur = 0;
    if (this.gsCap && dv) {
      vsC = -d.gs * Math.tan(3 * RAD) + clamp((dv.slope - dv.h) * 0.12, -4, 4);
      if (s.autoland) {
        const fl = clamp(-d.vs * 4.6, 9, 20);
        if (!this.land && d.ra < fl) this.land = 'FLARE';
      } else if (d.ra < 55) { this.off(); this.msg = 'Pilote auto coupé : à toi pour l’atterrissage'; return; }
    } else if (haut > 15 && haut < 1500 * FT) { // plan rattrapé par le dessus : toujours au-dessus du plan, donc du relief
      vsC = -d.gs * Math.tan(3 * RAD) - clamp(haut * .05, 1.5, 4);
    } else if (this.altOn && this.ver === 'ALT') {
      const e = this.alt * FT - d.alt, lim = Math.max(300, Math.abs(this.vs || this.rate)) * FT / 60;
      vsC = clamp(e * 0.11, -lim, lim);
    } else if (this.altOn && this.ver === 'TOGA') { // la pente tient la vitesse
      vsC = clamp(d.vs + V * (d.dV || 0) / G + (d.cas - this.spd) * KT * .6, d.ra < 60 ? 2.5 : clamp(2.5 + (d.cas - this.spd + 8) * .6, -4, 2.5), Math.min(s.supersonic ? 60 : 22, V * (s.supersonic ? .25 : .2))); const a = d.alt / FT;
      if (a > Math.min(this.acc, this.alt - 200) && (d.cas > this.spd - 6 || a > this.alt - 200)) { const h = a > this.alt - 200; this.ver = h ? 'ALT' : 'VS'; this.vsOn = !h; this.vs = h ? 0 : s.fam === 'dr400' ? this.rate : 1500; this.spd = s.fam === 'dr400' ? s.vy + 10 : Math.min(200, s.cruise); if (this.suite && this.plan.length) { this.lat = 'NAV'; this.tr.part(); } this.suite = false; this.msg = 'Remise de gaz : rentre les volets par étapes'; }
    } else if (this.altOn && this.ver === 'DES') {
      const h = this.tr.profil(), e = h - d.alt, k = clamp(1 - e / (300 * FT), 0, 1); if (!this.latOn || this.lat === 'HDG' || !this.tr.T) { this.ver = 'VS'; this.vsOn = true; this.vs = Math.min(-500, this.now('vs')); } // hors de la route, plus de profil
      vsC = Math.max(-20, lerp(this.tot && !this.tr.enAttente ? -1000 * FT / 60 : clamp(((this.pal ?? d.alt) - d.alt) * .11, -3, 3), -d.gs * this.tr.pente + clamp(e * .08, -6, 6), k)); { const x = d.cas - this.spd - 15; if (this.athr && x > 0) vsC *= clamp(1 - x / 60, .35, 1); } // trop vite : pente adoucie, à rattraper avec les aérofreins
      if (!(Math.abs(f.time - this.tr0) < 2)) { this.tr0 = f.time; this.mini = 0; if (this.carreau && this.tr.T) for (let q = 0; q <= 12; q += 2) if (this.tr.reste - q * NM > 16 * NM) { const p = this.tr.a(this.tr.s + q * NM); this.mini = Math.max(this.mini, this.carreau(p.x, p.y)); }
        if (this.tr.T) for (let q = 0; q <= 12; q += .3) { const r = this.tr.reste - q * NM; if (r < 3 * NM) break; if (r > 16 * NM) continue; const p = this.tr.a(this.tr.s + q * NM); this.mini = Math.max(this.mini, f.world.height(p.x, p.y) / FT + 500); } } // relief sur la route à venir : carreaux jusqu'à l'approche, puis 500 ft au-dessus du sol survolé jusqu'à 3 NM de la piste
      for (let i = this.wp; i < this.plan.length; i++) { const p = this.plan[i]; if (p.st && p.a0) this.mini = Math.max(this.mini, p.a0); } // minimums publiés de l'arrivée
      const z = this.mini * FT; this.bute = vsC < 0 && z > 0 && d.alt - z < Math.max(3, Math.abs(vsC)) * 9 && this.mini > this.alt + 50; if (this.bute) vsC = clamp((z - d.alt) * .11, vsC, 2);
      if (this.athr && !s.supersonic && this.spd > 250 && d.alt < 10300 * FT) this.spd = 250; // limite sous 10 000 ft
      if (k > .5) this.pal = d.alt; // en attente, l'avion garde l'altitude atteinte
      const r = this.alt * FT - d.alt; if (r > 0 || k > 0 && Math.abs(r) < Math.abs(vsC) * 9) this.ver = 'ALT';
    } else {
      vsC = this.vs * FT / 60;
      const e = this.alt * FT - d.alt;
      if (this.altOn && Math.sign(e) === Math.sign(vsC) && Math.abs(e) < Math.abs(vsC) * 9) { this.ver = 'ALT'; this.vsOn = false; }
    }
    if (this.land === 'FLARE') {
      vsC = -Math.max(0.7, d.ra * 0.17); bankC = clamp(bankC, -5, 5);
      rud = clamp(wrap180(this.ils.hdg - d.hdg) * 0.05, -0.5, 0.5);
      if (f.wheels > 1) { this.land = 'ROLL'; }
    }
    if (this.land === 'ROLL') {
      f.in.thr = 0; const trk = this.ils.hdg - clamp(dv.xt * 0.5, -8, 8);
      const y = clamp(wrap180(trk - d.hdg) * 0.09, -1, 1);
      f.in.yaw = y; f.law = { q: d.pitch > 1 ? -0.035 : -0.01, p: clamp(-d.bank * 0.5, -4, 4) * RAD, rud: y, ground: true };
      if (d.gs < 12) { this.off(); this.athr = false; f.in.yaw = 0; this.msg = 'Atterrissage automatique terminé'; }
      return;
    }
    // protection de basse vitesse
    const gl = 1 / Math.sqrt(1 - .32 * (f.ice || 0)); // le givre relève la vitesse de décrochage
    if (d.cas < s.vs0 * 1.12 * gl && !this.land) vsC = Math.min(vsC, -1);
    // la montée demandée est réduite quand la vitesse approche du décrochage, volets rentrés ou sortis : l'avion garde sa vitesse au lieu de grimper jusqu'à décrocher
    const vsF = s.vs1 * Math.sqrt(s.CLmax / (s.CLmax + f.flapVal('CLm'))); // décrochage avec les volets réellement sortis
    const vMin = gl * (f.flapPos > .1 ? vsF * (s.fbw ? 1.06 : 1.3) : s.fam === 'dr400' ? s.vy * .86 : s.vs1 * (s.fbw ? 1.06 : 1.2)); this.lent = !this.land && this.ver !== 'TOGA' && !this.gsCap && vsC > 0 && d.cas < vMin + 6; if (this.lent) { vsC = Math.min(vsC, Math.max(s.ligne ? -1.5 : -4, (d.cas - vMin) * .7)); if (!this.lent0 && !(f.time - this.lentT < 45)) { this.lentT = f.time; this.msg = 'Vitesse basse : le pilote automatique réduit la montée'; } } this.lent0 = this.lent;
    const gC = Math.asin(clamp(vsC / V, -0.35, 0.35)), g = Math.asin(clamp(d.vs / V, -1, 1));
    const cp = Math.cos(d.bank * RAD), lim = (this.land ? 0.4 : s.ligne ? 0.25 : 0.3) * gv;
    const qT = gv * Math.sin(d.bank * RAD) ** 2 / Math.max(this.latOn ? 0.5 : 0.3, cp);
    const q = clamp((gC - g) * (this.land ? 1.5 : 0.75), -lim, lim) + qT;
    const p = clamp((bankC - d.bank) * 0.7, -6, 6) * RAD;
    f.law = { q: this.vert ? q : undefined, p: this.latOn ? p : Math.abs(d.bank) > 60 ? clamp((Math.sign(d.bank) * 58 - d.bank) * 0.9, -40, 40) * RAD : undefined, ground: false }; // un axe absent reste au manche if (rud !== undefined) f.law.rud = rud;
  }
}
