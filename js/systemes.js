// Circuits de bord : courant, air, carburant et hydraulique, et mise en route pas à pas.
// État dans f.sys (texte simple, copié par le rembobinage). Lu par js/physics.js, les écrans, la page « Systèmes » et les check-lists.
import { clamp } from './geo.js';
const FT = .3048, ON = ['Arrêt', 'Marche'], AU = ['OFF', 'AUTO'];
const pr = (f, k) => k in f.sys.sw ? f.sys.sw[k] : 0, tourne = e => e.on && e.r > .8;

// Commandes : [clé, nom, positions, position en vol normal, groupe]
const AIRBUS = [['bat', 'Batteries 1 et 2', AU, 1, 'elec'], ['ext', 'Prise de parc EXT PWR', ON, 0, 'elec'], ['gen', 'Générateurs GEN 1 et 2', ON, 1, 'elec'],
  ['apum', 'APU MASTER', ON, 0, 'apu'], ['apus', 'APU START', ON, 0, 'apu'], ['abl', 'APU BLEED', ON, 0, 'apu'],
  ['irs', 'Centrales à inertie ADIRS', ['OFF', 'NAV'], 1, 'nav'], ['pg', 'Pompes réservoir gauche', ON, 1, 'carb'], ['pc', 'Pompes réservoir central', ON, 1, 'carb'], ['pd', 'Pompes réservoir droit', ON, 1, 'carb'], ['xf', 'Intercommunication X FEED', ['Fermée', 'Ouverte'], 0, 'carb'],
  ['mode', 'ENG MODE', ['NORM', 'IGN/START'], 0, 'mot'], ['balise', 'Balise anticollision BEACON', ON, 1, 'feux']];
// Boeing : mêmes circuits, commandes à leur nom
const BOEING = (gen, irs, hyd) => [['bat', 'BATTERY', ON, 1, 'elec'], ['ext', 'Prise de parc GRD PWR', ON, 0, 'elec'], ['gen', gen, ON, 1, 'elec'], ['apum', 'APU, sélecteur sur ON', ON, 0, 'apu'], ['apus', 'APU, sélecteur sur START', ON, 0, 'apu'], ['abl', 'APU BLEED', ON, 0, 'apu'], ['irs', irs, ['OFF', 'NAV'], 1, 'nav'],
  ['pg', 'FUEL PUMPS, réservoir gauche', ON, 1, 'carb'], ['pc', 'FUEL PUMPS, réservoir central', ON, 1, 'carb'], ['pd', 'FUEL PUMPS, réservoir droit', ON, 1, 'carb'], ['xf', 'CROSSFEED', ['Fermé', 'Ouvert'], 0, 'carb'], ['balise', 'ANTI COLLISION', ON, 1, 'feux'], ...hyd];
const LIGNE3 = { a320: 1, a350: 1, b737: 1, b777: 1 }; // trois réservoirs, APU et air de lancement
const otter = id => id === 'dhc6' || id === 'cl415'; // deux turbines, mêmes règles de circuits
export const DEF = {
  dr400: { cmd: [['bat', 'Batterie', ON, 1, 'elec'], ['gen', 'Alternateur', ON, 1, 'elec'], ['ess', 'Robinet d\'essence', ['Fermé', 'Ouvert'], 1, 'carb'], ['pompe', 'Pompe électrique', ON, 0, 'carb'], ['mel', 'Mélange', ['Étouffoir', 'Pauvre', 'Appauvri', 'Riche', 'Réglé par l\'aide'], 4, 'mot'], ['rech', 'Réchauffage carburateur', ['Froid', 'Chaud'], 0, 'mot'], ['mag', 'Magnétos', ['Coupées', 'Droite', 'Gauche', 'Les deux'], 3, 'mot'], ['balise', 'Feu anticollision', ON, 1, 'feux']],
    res: [['Principal', 109]], tension: [12.4, 13.8] },
  dr500: { cmd: [['bat', 'Batterie', ON, 1, 'elec'], ['gen', 'Alternateur', ON, 1, 'elec'], ['ess', 'Robinet d\'essence', ['Fermé', 'Principal', 'Aile gauche', 'Aile droite'], 1, 'carb'], ['pompe', 'Pompe électrique', ON, 0, 'carb'], ['mel', 'Mélange', ['Étouffoir', 'Pauvre', 'Appauvri', 'Riche', 'Réglé par l\'aide'], 4, 'mot'], ['pas', 'Hélice', ['2 300 tr/min', '2 450 tr/min, croisière', '2 500 tr/min, montée', 'Plein petit pas, 2 700 tr/min', 'Réglée par l\'aide'], 4, 'mot'], ['mag', 'Magnétos', ['Coupées', 'Droite', 'Gauche', 'Les deux'], 3, 'mot'], ['balise', 'Feu anticollision', ON, 1, 'feux']],
    res: [['Principal', 104], ['Aile gauche', 40], ['Aile droite', 40]], tension: [12.4, 13.8] },
  atr72: { cmd: [['bat', 'Batterie', ON, 1, 'elec'], ['ext', 'Groupe de parc EXT PWR', ON, 0, 'elec'], ['gen', 'Générateurs DC GEN 1 et 2', ON, 1, 'elec'], ['apum', 'Hotel mode : moteur 2, hélice freinée', ON, 0, 'apu'], ['pg', 'Pompe réservoir gauche', ON, 1, 'carb'], ['pd', 'Pompe réservoir droit', ON, 1, 'carb'], ['xf', 'Intercommunication X FEED', ['Fermée', 'Ouverte'], 0, 'carb'], ['mode', 'ENG START', ['OFF', 'START A & B'], 0, 'mot'], ['cl', 'Leviers CL (hélices et carburant)', ['FUEL SO', 'FTR', 'AUTO', '100 % OVRD'], 2, 'mot'], ['hb', 'Pompe BLUE, électrique', ON, 1, 'hyd'], ['hg', 'Pompe GREEN, électrique', ON, 1, 'hyd'], ['balise', 'Feu anticollision BEACON', ON, 1, 'feux']],
    res: [['Gauche', 2500], ['Droit', 2500]], apu: 35, nomApu: 'Hotel mode', bar: 3000, tension: [24.4, 28] },
  dhc6: { cmd: [['bat', 'DC MASTER', ON, 1, 'elec'], ['ext', 'Prise de parc EXTERNAL', ON, 0, 'elec'], ['gen', 'GENERATOR L et R', ON, 1, 'elec'], ['pg', 'BOOST PUMP AFT, moteur gauche', ON, 1, 'carb'], ['pd', 'BOOST PUMP FWD, moteur droit', ON, 1, 'carb'], ['xf', 'FUEL SELECTOR', ['NORM', 'Un réservoir pour deux'], 0, 'carb'], ['cl', 'Leviers carburant et hélices', ['Carburant OFF', 'Carburant ON, drapeau', 'Carburant ON, 96 % Np', 'Carburant ON, 96 % Np verrouillé'], 2, 'mot'], ['hb', 'Pompe hydraulique', ON, 1, 'hyd'], ['balise', 'Feu anticollision BEACON', ON, 1, 'feux']],
    res: [['Arrière', 590], ['Avant', 524]], bar: 1500, tension: [24, 28] },
  cl415: { cmd: [['bat', 'BATTERY MASTER', ON, 1, 'elec'], ['ext', 'Prise de parc EXT PWR', ON, 0, 'elec'], ['gen', 'GENERATOR 1 et 2', ON, 1, 'elec'], ['pg', 'FUEL PUMP 1, moteur gauche', ON, 1, 'carb'], ['pd', 'FUEL PUMP 2, moteur droit', ON, 1, 'carb'], ['xf', 'CROSSFEED', ['NORM', 'Un réservoir pour deux'], 0, 'carb'], ['cl', 'Leviers carburant et hélices', ['FUEL OFF', 'START et FEATHER', 'NORMAL', 'MAX RPM'], 2, 'mot'], ['hb', 'Pompes hydrauliques', ON, 1, 'hyd'], ['balise', 'Feu anticollision', ON, 1, 'feux']],
    res: [['Gauche', 2313], ['Droit', 2313]], bar: 3000, tension: [24, 28] },
  b737: { cmd: [...BOEING('GEN 1 et GEN 2', 'IRS L et R', [['hg', 'Pompes SYSTEM A', ON, 1, 'hyd'], ['hj', 'Pompes SYSTEM B', ON, 1, 'hyd'], ['hb', 'STANDBY HYD', ['OFF', 'AUTO'], 1, 'hyd']]), ['mode', 'ENGINE START', ['CONT', 'GRD'], 0, 'mot']], res: [['Gauche', 3900], ['Central', 13000], ['Droit', 3900]], apu: 60, bar: 3000, tension: [25, 28], air: 'BLEED APU', start: 'ENGINE START sur GRD', hyd: { G: 'SYSTEM A', J: 'SYSTEM B', B: 'STANDBY' } },
  b777: { cmd: [...BOEING('GEN CTRL L et R', 'ADIRU', [['hg', 'Pompes LEFT', ON, 1, 'hyd'], ['hj', 'Pompes RIGHT', ON, 1, 'hyd'], ['hb', 'Pompes CENTER', ['OFF', 'AUTO'], 1, 'hyd']]), ['mode', 'ENGINE START', ['NORM', 'START'], 0, 'mot']], res: [['Gauche', 31000], ['Central', 83500], ['Droit', 31000]], apu: 60, bar: 3000, tension: [25, 28], air: 'BLEED APU', start: 'ENGINE START sur START', hyd: { G: 'LEFT', J: 'RIGHT', B: 'CENTER' } },
  a380: { cmd: [...AIRBUS, ['hg', 'Pompes GREEN', ON, 1, 'hyd'], ['hj', 'Pompes YELLOW', ON, 1, 'hyd']], res: [['Ailes gauches', 117600], ['Compensateur', 18900], ['Ailes droites', 117600]], apu: 60, bar: 5000, tension: [25.8, 28] },
  tbm930: { cmd: [['src', 'SOURCE', ['OFF', 'BATT', 'GPU'], 1, 'elec'], ['gen', 'GENERATOR', ['OFF', 'MAIN', 'ST-BY'], 1, 'elec'], ['sel', 'Réservoir FUEL SEL', ['OFF', 'AUTO', 'Gauche', 'Droit'], 1, 'carb'], ['pompe', 'Pompe AUX BP', ['OFF', 'AUTO', 'ON'], 1, 'carb'], ['ign', 'IGNITION', ['OFF', 'AUTO', 'ON'], 1, 'mot'], ['cond', 'Débit carburant', ['CUT OFF', 'LO-IDLE', 'HI-IDLE'], 2, 'mot'], ['balise', 'Feu anticollision', ON, 1, 'feux']],
    res: [['Gauche', 1], ['Droit', 1]], tension: [24.4, 28] },
  a320: { cmd: [...AIRBUS, ['hg', 'Pompe GREEN, moteur 1', ON, 1, 'hyd'], ['hb', 'Pompe BLUE, électrique', AU, 1, 'hyd'], ['hj', 'Pompe YELLOW, moteur 2', ON, 1, 'hyd'], ['he', 'Pompe YELLOW, électrique', ON, 0, 'hyd'], ['ptu', 'Transfert PTU', AU, 1, 'hyd']], res: [['Gauche', 6200], ['Central', 6500], ['Droit', 6200]], apu: 55, bar: 3000, tension: [25.8, 28] },
  a350: { cmd: [...AIRBUS, ['hg', 'Pompes GREEN', ON, 1, 'hyd'], ['hj', 'Pompes YELLOW', ON, 1, 'hyd']], res: [['Gauche', 25000], ['Central', 65000], ['Droit', 25000]], apu: 60, bar: 5000, tension: [25.8, 28] },
  falcon8x: { cmd: [['bat', 'Batteries BAT 1 et 2', ON, 1, 'elec'], ['ext', 'EXT POWER', ON, 0, 'elec'], ['gen', 'Générateurs GEN 1, 2 et 3', ['OFF', 'AUTO'], 1, 'elec'], ['apum', 'APU', ON, 0, 'apu'], ['irs', 'Centrales à inertie', ['OFF', 'NAV'], 1, 'nav'], ['pg', 'BOOST 1', ON, 1, 'carb'], ['pc', 'BOOST 2', ON, 1, 'carb'], ['pd', 'BOOST 3', ON, 1, 'carb'], ['xf', 'Intercommunication X-BP', ['Fermée', 'Ouverte'], 0, 'carb'], ['balise', 'Feu anticollision', ON, 1, 'feux']], res: [['Groupe 1', 1], ['Groupe 2', 1], ['Groupe 3', 1]], apu: 40, bar: 3000, tension: [24.4, 28.5] },
  rafale: { cmd: [['k5', 'Sélecteur 5K', ['ARRÊT', 'VEILLE', 'NORM'], 2, 'elec'], ['ext', 'Prise de parc', ON, 0, 'elec'], ['apum', 'Groupe auxiliaire', ON, 0, 'apu'], ['irs', 'Centrale à inertie', ['OFF', 'NAV'], 1, 'nav'], ['aux', 'Manettes auxiliaires', ['STOP', 'RALENTI', 'NORMAL'], 2, 'mot'], ['balise', 'Feu anticollision', ON, 1, 'feux']], res: [['Circuit gauche', 1], ['Circuit droit', 1]], apu: 30, bar: 5000, tension: [24, 28] },
};
export const GROUPES = { elec: 'Électricité', apu: 'Groupe auxiliaire', nav: 'Navigation', carb: 'Carburant', mot: 'Moteurs', hyd: 'Hydraulique', feux: 'Feux' };
const jet = f => f.s.engines[0].type === 'jet', airbus = f => LIGNE3[f.s.fam] === 1;
// durée du lancement au sol (s) ; en vol, rallumage plus court
const DUREE = { atr72: 45, dhc6: 26, cl415: 34, b737: 48, b777: 58, dr400: 2.2, tbm930: 25, a320: 55, a350: 55, falcon8x: 28, rafale: 26 };

export class Systemes {
  constructor() { this.auto = 0; this.dit = new Set(); }
  // froid : tout coupé au poste ; sinon avion prêt, moteurs en marche
  raz(f, froid) { // 1 : prêt à lancer les moteurs, 2 : tout coupé
    const D = DEF[f.s.id], sw = {}; for (const [k, , , v] of D.cmd) sw[k] = froid ? 0 : v; if (froid === 2) { if ('ptu' in sw) sw.ptu = sw.hb = sw.hg = sw.hj = 1; else if ('hg' in sw) sw.hg = sw.hj = 1; if (sw.gen === 0 && f.s.fam !== 'dr400') sw.gen = 1; }
    const pret = froid === 1; if (pret) for (const [k, , , v] of D.cmd) sw[k] = { cl: 1, ext: 0, apum: 1, abl: 1, mode: 1, cond: 0, pompe: f.s.fam === 'tbm930' ? 2 : 1, aux: 1 }[k] ?? v;
    f.sys = { sw, bat: 1, apu: pret && D.apu ? 1 : 0, niv: froid === 2 ? 0 : pret && !D.apu ? 1 : 2, irs: froid === 2 ? 1 : 0, boot: froid === 2 ? 0 : 1, ecr: 0, p: {}, acc: 1, rat: 0, t: null, aide: pret ? 1 : 0 }; f.hyd = null; f.reg = 1; f.deseq = 0; this.auto = 0; this.dit.clear(); this.remplit(f); this.pressions(f, 99);
    if (froid) f.eng.forEach(e => { e.on = false; e.n = 0; e.r = 0; e.dem = 0; });
  }
  // --- carburant : f.fuel reste le total ; les réservoirs suivent
  remplit(f) {
    const R = DEF[f.s.id].res, t = f.sys.t = R.map(() => 0); let q = f.fuel;
    if (f.s.fam === 'dr400') { const k = f.s.fuel / R.reduce((a, r) => a + r[1], 0); for (let i = 0; i < R.length; i++) { t[i] = Math.min(q, i ? Math.min(q / (3 - i), R[i][1] * k) : R[0][1] * k); q -= t[i]; } } else if (airbus(f)) { t[0] = t[2] = Math.min(q / 2, R[0][1]); t[1] = q - 2 * t[0]; } else t.fill(q / R.length);
  }
  source(f, k) { // réservoirs qui alimentent le moteur k, dans l'ordre
    const w = f.sys.sw, t = f.sys.t, id = f.s.fam, el = f.sys.niv > 0;
    if (id === 'dr400') return w.ess ? [w.ess - 1] : []; if (id === 'tbm930') return !w.sel ? [] : w.sel === 1 ? [f.sys.cote || 0] : [w.sel - 2];
    if (id === 'rafale') return [k, 1 - k]; if (t.length === 2) return w.xf && el && !(k ? w.pd : w.pg) ? [1 - k, k] : [k, ...(w.xf && el ? [1 - k] : [])]; const L = [], n = airbus(f) ? (f.eng.length > 2 ? [0, 0, 2, 2] : [0, 2])[k] : k, P = [w.pg, w.pc, w.pd]; if (airbus(f) && w.pc && el) L.push(1); if (P[n] && el) L.push(n); if (w.xf && el) for (const i of [0, 1, 2]) if (i !== n && P[i] && !L.includes(i)) L.push(i); if (!L.includes(n)) L.push(n); // par gravité
    return L.filter((i, j) => t[i] > .5 || j === L.length - 1);
  }
  carburant(f, dt) {
    const y = f.sys, t = y.t; let tot = t.reduce((a, b) => a + b, 0), use = tot - f.fuel; if (use < -.5 || use > Math.max(5, f.s.fuel * .004)) { this.remplit(f); use = 0; } // plein ou reprise : on refait la répartition
    const m = f.eng.map((e, i) => i).filter(i => f.eng[i].on || f.eng[i].dem), id = f.s.fam; let msg = null;
    if (use > 0) { const part = use / Math.max(1, m.length); for (const i of m.length ? m : [0]) { let q = part; for (const r of this.source(f, i)) { const p = Math.min(q, t[r]); t[r] -= p; q -= p; if (q <= 0) break; } if (q > 0) { const r = t.indexOf(Math.max(...t)); t[r] = Math.max(0, t[r] - q); } } }
    if (id === 'tbm930') { const d = t[0] - t[1]; if (y.cote === undefined) y.cote = 0; if (y.cote === 0 && d < -12 || y.cote === 1 && d > 12) y.cote = 1 - y.cote; }
    if (id === 'dr400' && f.assist && y.sw.ess && t[y.sw.ess - 1] < 2 && f.fuel > 3) { y.sw.ess = t.indexOf(Math.max(...t)) + 1; msg = `L'aide change de réservoir : ${DEF[f.s.id].res[y.sw.ess - 1][0].toLowerCase()}`; }
    for (const i of m) { const L = this.source(f, i); if (f.eng[i].on && !L.some(r => t[r] > .3)) { f.eng[i].on = false; msg = f.fuel > 1 ? 'Moteur arrêté : le réservoir choisi est vide ou fermé' : 'Panne de carburant'; } }
    f.deseq = f.s.fbw || airbus(f) || otter(id) ? 0 : id === 'dr400' ? ((t[2] || 0) - (t[1] || 0)) * 1.6 * 9.8 : (t[1] - t[0]) * 2.6 * 9.8; // moment vers la droite (N·m)
    return msg;
  }
  // --- courant : 2 réseau complet, 1 batterie ou secours, 0 rien
  courant(f, dt) {
    const y = f.sys, w = y.sw, id = f.s.fam, g = f.eng.some(tourne), D = DEF[f.s.id], batt = id === 'tbm930' ? w.src === 1 : id === 'rafale' ? w.k5 > 0 : !!w.bat, sol = f.onGround && f.d.gs < .5;
    if (!sol) { if (w.apum && id === 'atr72' && !f.onGround) w.apum = 0; if (w.ext) w.ext = 0; if (w.src === 2) w.src = 1; } if (!y.extOk) { if (w.ext) w.ext = 0; if (w.src === 2 && !sol) w.src = 1; }
    if (w.apum && (batt || w.ext) && f.fuel > 0 && (!airbus(f) || w.apus || y.apu > 0)) y.apu = Math.min(1, y.apu + dt / D.apu); else y.apu = Math.max(0, y.apu - dt / 12); if (w.apus && (y.apu >= 1 || !w.apum)) w.apus = 0;
    const alt = g && (id === 'rafale' ? w.k5 === 2 : w.gen > 0), plein = alt || y.apu >= 1 && !(id === 'rafale' && w.k5 < 2) && !(id === 'falcon8x' && !f.onGround) || !!w.ext || w.src === 2 && sol;
    y.rat = !f.onGround && !plein && f.d.cas > 120 && (airbus(f) || id === 'falcon8x') ? 1 : 0; const n0 = y.niv; y.niv = plein ? 2 : y.rat || batt && y.bat > 0 ? 1 : 0; y.alt = alt;
    if (batt) y.bat = clamp(y.bat + (plein ? dt / 1500 : y.rat ? 0 : -dt / 1800), 0, 1); y.v = y.niv === 2 ? D.tension[1] : batt ? D.tension[0] * (.86 + .14 * y.bat) : 0;
    if (y.niv === 2 && n0 < 2) { if (!(n0 === 1 && y.boot)) y.ecr = 25; y.boot = 1; } if (!y.niv) y.boot = 0; y.ecr = Math.max(0, y.ecr - dt);
    if ('irs' in w) { if (!w.irs || !y.niv) y.irs = 1; else if (y.irs > 0 && f.d.gs < 1) y.irs = Math.max(0, y.irs - dt / 60); }
  }
  // --- hydraulique (part de la pression nominale)
  pressions(f, dt) {
    const y = f.sys, w = y.sw, p = y.p, id = f.s.fam, go = (n, v) => { p[n] = clamp((p[n] ?? 0) + clamp(v - (p[n] ?? 0), -dt / 14, dt / 4), 0, 1); }, E = f.eng.map(tourne); if (id === 'dr400') return; if (id === 'tbm930') { f.hyd = { train: y.niv ? 1 : 0, volets: y.niv ? 1 : 0, frein: 1 }; return; }
    if (id === 'atr72') { const v = E.some(Boolean) || y.apu >= 1; go('B', w.hb && v ? 1 : 0); go('G', w.hg && v ? 1 : 0); f.hyd = { train: p.G, volets: p.B, frein: Math.max(p.G, p.B) > .4 ? 1 : 0 }; }
    if (otter(id)) { go('B', w.hb && y.niv ? 1 : 0); f.hyd = { train: id === 'dhc6' ? 1 : p.B, volets: p.B, frein: p.B > .4 ? 1 : 0 }; }
    let G, J; if (id === 'atr72' || otter(id)) ; else if (id === 'a320') { const g = w.hg && E[0], j = w.hj && E[1] || w.he && y.niv === 2; y.pt = w.ptu && !!g !== !!j && (E[0] || E[1] || w.he); G = g || y.pt; J = j || y.pt; go('B', w.hb && y.niv === 2 && (E.some(Boolean) || !f.onGround) || y.rat ? 1 : 0); }
    else if (id === 'b737') { G = w.hg && (E[0] || y.niv === 2); J = w.hj && (E[1] || y.niv === 2); go('B', w.hb && y.niv ? 1 : 0); }
    else if (id === 'a350' || id === 'b777') { if (id === 'b777') go('B', w.hb && (E.some(Boolean) || y.niv === 2 || y.rat) ? 1 : 0); G = w.hg && E.some(Boolean); J = w.hj && E.some(Boolean); } else if (id === 'falcon8x') { ['A', 'B', 'C'].forEach((n, i) => go(n, E[i] ? 1 : 0)); const v = Math.max(p.A, p.B, p.C); f.hyd = { train: v, volets: v, frein: v > .4 ? 1 : 0 }; } else { ['G', 'D'].forEach((n, i) => go(n, E[i] ? 1 : 0)); const v = Math.max(p.G, p.D); f.hyd = { train: v, volets: v, frein: v > .4 ? 1 : 0 }; }
    if (airbus(f)) { go('G', G ? 1 : 0); go('J', J ? 1 : 0); f.hyd = { train: p.G, volets: Math.min(1, (p.G + p.J) / 2 + (id === 'a350' || id === 'b777' ? .5 * Math.max(p.G, p.J) : 0)), frein: Math.max(p.G, p.J) > .4 ? 1 : 0 }; }
    // accumulateur : environ sept coups de frein sans pression
    if (f.hyd.frein) y.acc = Math.min(1, y.acc + dt / 20); else { const b = f.in.brake > .15; if (b && !y.fr) y.acc = Math.max(0, y.acc - 1 / 7); y.fr = b; f.hyd.frein = y.acc > .01 || y.fr && y.acc > 0 ? .8 : 0; }
  }
  // --- moteur à pistons : ce que le mélange, les magnétos et le réchauffage laissent de puissance
  piston(f, dt) {
    const y = f.sys, w = y.sw, e = f.eng[0]; if (e.on && (!w.mag || !w.mel || !w.ess)) { y.sec = (y.sec || 0) + dt; if (!w.mag || y.sec > 3) { e.on = false; e.dem = 0; } } else y.sec = 0; const sig = Math.exp(-f.d.alt / 9900), R = [0, .72, .88, 1, 0][w.mel] / Math.pow(sig, .8);
    let r = 1; if (w.mel !== 4 && w.mel) r *= clamp(R > .9 ? 1 - .45 * (R - .9) : 1 - 5 * (.9 - R) ** 2, .2, 1); if (w.mag === 1 || w.mag === 2) r *= w.mag === 1 ? .88 : .9; if (w.rech) r *= .92; if ('pas' in w) { // hélice à pas variable : l'aide passe à 2 500 tr/min en montée, 2 450 en croisière, plein petit pas au décollage et en finale
      const v = w.pas === 4 ? f.flap || f.onGround || f.d.ra < 90 ? 2700 : f.d.vs > 1.5 ? 2500 : 2450 : [2300, 2450, 2500, 2700][w.pas]; f.tr = f.tr === undefined ? v : f.tr + clamp(v - f.tr, -250 * dt, 250 * dt); r *= Math.pow(f.tr / 2700, .6); } f.reg = r; f.riche = w.mel === 4 || !w.mel ? 1 : clamp(R / .95, .7, 1.4);
  }
  air(f, k) { return f.eng.some((e, i) => i !== k && tourne(e)) || f.sys.apu >= 1 && (!airbus(f) || !!f.sys.sw.abl); }
  // ce qui empêche de lancer le moteur k, ou rien
  peut(f, k) {
    const y = f.sys, w = y.sw, id = f.s.fam; if (!y.niv) return 'Pas de courant : mets la batterie'; if (!f.onGround) return '';
    if (id === 'dr400') return !w.ess ? 'Essence fermée' : !w.mel ? 'Mélange sur étouffoir : pousse-le sur riche' : !w.mag ? 'Magnétos coupées' : '';
    if (id === 'tbm930') return !w.sel ? 'Réservoir fermé : FUEL SEL sur AUTO' : !w.pompe ? 'Pompe AUX BP arrêtée' : !w.ign ? 'IGNITION coupé' : '';
    if (id === 'atr72') return !w.mode ? 'ENG START sur START A & B' : !w.cl ? 'Leviers CL sur FTR : pas de carburant' : !(k ? w.pd : w.pg) && !w.xf ? 'Pompe de carburant arrêtée' : '';
    if (otter(id)) return !w.cl ? 'Leviers carburant sur OFF' : !(k ? w.pd : w.pg) && !w.xf ? 'BOOST PUMP arrêtée' : '';
    if (id === 'rafale') return !this.air(f, k) ? 'Il faut d\'abord le groupe auxiliaire' : w.k5 < 2 ? 'Sélecteur 5K sur NORM' : !w.aux ? 'Manettes auxiliaires sur RALENTI' : '';
    if (!this.air(f, k)) return airbus(f) && y.apu >= 1 ? `Pas d'air : ${DEF[f.s.id].air || 'APU BLEED'} sur marche` : 'Pas d\'air pour lancer : il faut l\'APU'; if (![w.pg, w.pc, w.pd].some(Boolean)) return 'Pompes de carburant arrêtées'; if (airbus(f) && !w.mode) return DEF[f.s.id].start || 'ENG MODE sur IGN/START'; return '';
  }
  lance(f, k) { // rend un refus ou ''
    const m = this.peut(f, k), e = f.eng[k], id = f.s.fam; if (m) return m; if (!f.onGround) { const w = f.sys.sw; if (id === 'dr400') { w.mel = w.mel || 4; w.ess = w.ess || 1; w.mag = w.mag || 3; } if (id === 'tbm930') { w.cond = 2; w.sel = w.sel || 1; } if (id === 'rafale') w.aux = 2; if ('cl' in w) w.cl = 2; if ('mode' in w && id === 'atr72') w.mode = 1; } e.dem = .001; e.dur = f.onGround ? DUREE[id] : null; e.t0 = 0; if (id === 'dr400' || id === 'tbm930') f.sys.bat = Math.max(0, f.sys.bat - .05); return '';
  }
  demarrage(f, dt) { // surveille les lancements en cours
    const w = f.sys.sw, id = f.s.fam; let msg = null;
    f.eng.forEach((e, k) => {
      if (!e.dem) { e.att = 0; return; } const refus = this.peut(f, k); if (refus) { e.dem = 0; msg = 'Démarrage interrompu. ' + refus; return; }
      if (id === 'tbm930') { if (!f.onGround) { w.cond = 2; e.att = 0; return; } if (w.cond && e.dem < .147) { e.dem = 0; w.cond = 0; msg = 'Démarrage trop chaud : le carburant est arrivé avant 13 % de NG. Remets CUT OFF et recommence.'; return; } e.att = !w.cond && e.dem >= .3; if (e.att && f.sys.aide) { w.cond = 1; e.att = 0; } if (e.att) { e.t0 = (e.t0 || 0) + dt; if (e.t0 > 24) { e.dem = 0; e.att = 0; msg = 'Démarreur coupé après 30 secondes sans carburant'; } } }
    });
    if (id === 'tbm930') { const e = f.eng[0]; if (e.on && !w.cond) { e.on = false; e.dem = 0; } } if (id === 'rafale' && !w.aux || 'cl' in w && !w.cl) f.eng.forEach(e => { e.on = false; e.dem = 0; }); if ('cl' in w) f.reg = w.cl === 1 ? 0 : 1; return msg;
  }
  coupe(f, k) { const w = f.sys.sw, id = f.s.fam; if (id === 'tbm930') w.cond = 0; if (id === 'dr400') w.mel = 0; if (id === 'rafale' && f.eng.every((e, i) => i === k || !e.on)) w.aux = 0; if ('cl' in w && f.eng.every((e, i) => i === k || !e.on)) w.cl = 0; }
  regle(f, k, v) { // actionne une commande ; rend un message
    const y = f.sys, w = y.sw, C = DEF[f.s.id].cmd.find(c => c[0] === k); if (!C) return ''; v = v ?? (w[k] + 1) % C[2].length;
    if (k === 'ext' && v && !y.extOk) return 'Pas de prise de parc ici : elle est proposée au poste, avion arrêté'; if (k === 'src' && v === 2 && !(f.onGround && f.d.gs < .5)) return 'Groupe de parc au sol seulement'; if (k === 'apus' && v && !w.apum) return 'APU MASTER d\'abord'; if (k === 'apum' && v && f.s.fam === 'atr72' && !f.onGround) return 'Hotel mode au sol seulement'; if (k === 'apum' && v && !y.niv) return 'Pas de courant : batterie d\'abord';
    if (!f.onGround && this.sur !== k + v && (k === 'mag' && !v || k === 'mel' && !v || k === 'cond' && !v || k === 'cl' && v < 2 || k === 'aux' && !v || k === 'ess' && !v || k === 'sel' && !v)) { this.sur = k + v; return 'En vol, cela coupe le moteur : touche encore pour confirmer'; } this.sur = null; w[k] = v; if (k === 'rech') { const q = (f.pn || []).find(q => q.id === 'carbu'); if (q) q.chaud = v; } return '';
  }
  // --- alertes, noms donnés par les constructeurs quand ils sont publics
  alertes(f) {
    const y = f.sys, w = y.sw, id = f.s.fam, L = []; if (!y.niv) return L; const t = y.t, vol = !f.onGround;
    if (vol && y.niv < 2) L.push(id === 'tbm930' ? 'MAIN GEN : sur batterie' : id === 'dr400' ? 'Alternateur : sur batterie' : y.rat ? 'Courant de secours : éolienne sortie' : 'Sur batterie'); if (y.niv === 1 && y.bat < .25) L.push('Batterie faible');
    if (id === 'tbm930') { if (t[0] < 26) L.push('L.LO : réservoir gauche bas'); if (t[1] < 26) L.push('R.LO : réservoir droit bas'); if (Math.abs(t[0] - t[1]) > 46) L.push('Déséquilibre de carburant'); } else if (id === 'dr400') { if (w.ess && t[w.ess - 1] < 7) L.push('Réservoir choisi presque vide'); if (t.length > 2 && Math.abs(t[1] - t[2]) > 22) L.push('Déséquilibre des ailes'); }
    else if (id === 'atr72') { if (Math.min(t[0], t[1]) < 160) L.push('FUEL LO LVL : réservoir bas'); if (Math.abs(t[0] - t[1]) > 730) L.push('Déséquilibre de carburant : X FEED ouvert, pompe du côté léger arrêtée'); }
    else if (id === 'dhc6') { if (t[0] < 50) L.push('AFT FUEL LOW LEVEL : réservoir arrière bas'); if (t[1] < 34) L.push('FWD FUEL LOW LEVEL : réservoir avant bas'); } else if (id === 'cl415') { if (t[0] < 200) L.push('LH FUEL LOW : réservoir gauche bas'); if (t[1] < 200) L.push('RH FUEL LOW : réservoir droit bas'); }
    else if (id === 'b737' && Math.abs(t[0] - t[2]) > 453) L.push('IMBAL : CROSSFEED ouvert, pompes du côté léger arrêtées'); else if (id === 'b777' && Math.abs(t[0] - t[2]) > 2000) L.push('FUEL IMBALANCE : CROSSFEED ouvert, pompes du côté léger arrêtées');
    else if (id === 'a320' && Math.abs(t[0] - t[2]) > 1500 || id === 'a350' && Math.abs(t[0] - t[2]) > 3000) L.push('Déséquilibre de carburant : X FEED ouvert, pompes du côté léger arrêtées'); else if (id === 'falcon8x' && Math.abs(t[0] - t[2]) > 680) L.push('FUEL: WINGS QTY MISMATCH');
    const N = DEF[f.s.id].hyd || { G: 'GREEN', J: 'YELLOW', B: 'BLUE' }; if (vol && (airbus(f) || id === 'atr72')) for (const k in y.p) if (y.p[k] < .5) L.push(`HYD ${N[k]} : pression basse`); return L;
  }
  pas(f, app, dt) {
    if (!f.sys) return null; const y = f.sys, sol = f.onGround && f.d.gs < .3; y.extOk = sol && (f.park || !!y.sw.ext) && !!app && !!app.prise(); const a = this.demarrage(f, dt); this.courant(f, dt); const b = this.carburant(f, dt); this.pressions(f, dt); if (f.s.fam === 'dr400') this.piston(f, dt); let msg = a || b;
    if (app && !y.niv) { if (app.ap.on) { app.ap.off(); msg = msg || 'Plus de courant : pilote automatique coupé'; } app.ap.athr = false; }
    if (!f.onGround) for (const t of this.alertes(f)) if (!this.dit.has(t)) { this.dit.add(t); msg = msg || t; }
    if (y.aide && f.eng.every(tourne)) { const w = y.sw; y.aide = 0; for (const k of ['apum', 'abl', 'mode', 'ext']) if (k in w) w[k] = 0; if (f.s.fam === 'tbm930') { w.pompe = 1; w.cond = 2; } if ('cl' in w) w.cl = 2; if (f.s.fam === 'rafale') w.aux = 2; if (f.s.fam === 'dr400') w.pompe = 0; } // départ préparé : l'équipage remet tout en position de vol
    if (this.auto && app) { this.tA = (this.tA || 0) - dt; if (this.tA <= 0) { this.tA = 1.1; const L = this.auto === 1 ? DEPART[f.s.id] : ARRET[f.s.id], i = L.findIndex(s => !s[1](f, y.sw, y)); if (i < 0) { msg = this.auto === 1 ? 'Avion prêt : moteurs en marche' : 'Avion à l\'arrêt'; this.auto = 0; } else if (L[i][2]) { const m = L[i][2](f, this, app); if (m) { msg = m; this.auto = 0; } } } } return msg;
  }
}
// Étapes : [texte, fait(f, commandes, état), action(f, systèmes, app) ou rien pour une attente]
const cl = (t, k, v = 1) => [t, (f, w) => w[k] === v, (f, S) => S.regle(f, k, v)], parc = ['Frein de parc serré', f => f.park, f => { f.park = true; }], ral = ['Manette au ralenti', f => f.in.thr < .05, (f, S, a) => { a.thr = 0; }], fini = f => f.eng.every(e => e.on), dep = t => ({ t }); // t : étapes sautées une fois les moteurs en marche
const mot = (k, t) => [t, f => f.eng[k].on, (f, S, a) => f.eng[k].dem ? '' : a.demarrer(k)], ou = ([t, ok, act]) => [t, (f, w, y) => fini(f) || ok(f, w, y), act];
const ext = ou(['Prise de parc branchée, si le poste en a une', (f, w, y) => w.ext || !y.extOk || y.apu > 0, (f, S) => S.regle(f, 'ext', 1)]), extN = ['Prise de parc débranchée', (f, w) => !w.ext, (f, S) => S.regle(f, 'ext', 0)], dispo = ou(['APU disponible (AVAIL), une minute environ', (f, w, y) => y.apu >= 1]);
const AIR = [parc, ral, cl('Batteries 1 et 2 sur AUTO', 'bat'), ext, ou(cl('APU MASTER sur marche', 'apum')), ou(['APU START', (f, w, y) => w.apus || y.apu > 0, (f, S) => S.regle(f, 'apus', 1)]), cl('ADIRS sur NAV, avion immobile', 'irs'), cl('Pompes du réservoir gauche', 'pg'), cl('Pompes du réservoir central', 'pc'), cl('Pompes du réservoir droit', 'pd'), dispo, ou(cl('APU BLEED sur marche', 'abl')), extN, cl('Balise anticollision en marche', 'balise'), ou(cl('ENG MODE sur IGN/START', 'mode'))];
const BIR = (irs, sel) => [parc, ral, cl('BATTERY sur ON', 'bat'), ext, ou(cl('APU sur ON', 'apum')), ou(['APU sur START', (f, w, y) => w.apus || y.apu > 0, (f, S) => S.regle(f, 'apus', 1)]), cl(irs + ' sur NAV, avion immobile', 'irs'), cl('FUEL PUMPS gauches', 'pg'), cl('FUEL PUMPS centrales', 'pc'), cl('FUEL PUMPS droites', 'pd'), cl('Hydraulique : première commande', 'hg'), cl('Hydraulique : deuxième commande', 'hj'), ou(['APU disponible, une minute environ', (f, w, y) => y.apu >= 1]), ou(cl('APU BLEED sur ON', 'abl')), extN, cl('ANTI COLLISION sur ON', 'balise'), ou(cl(sel, 'mode'))];
const BFIN = irs => [cl('Générateurs sur ON', 'gen'), cl('ENGINE START en position de vol', 'mode', 0), cl('APU BLEED sur OFF', 'abl', 0), cl('APU sur OFF', 'apum', 0), [irs + ' alignées', (f, w, y) => !y.irs]];
const FIN = [cl('ENG MODE sur NORM', 'mode', 0), cl('APU BLEED arrêté', 'abl', 0), cl('APU MASTER arrêté', 'apum', 0), ['Centrales alignées', (f, w, y) => !y.irs]];
export const DEPART = {
  dr400: [parc, cl('Batterie en marche', 'bat'), ['Robinet d\'essence ouvert', (f, w) => w.ess > 0, (f, S) => S.regle(f, 'ess', 1)], ['Mélange riche', (f, w) => w.mel >= 3, (f, S) => S.regle(f, 'mel', f.assist ? 4 : 3)], cl('Réchauffage carburateur froid', 'rech', 0), ou(cl('Pompe électrique en marche', 'pompe')), cl('Feu anticollision en marche', 'balise'), ral, cl('Magnétos sur les deux', 'mag', 3), mot(0, 'Démarreur : moteur en marche'), cl('Alternateur en marche', 'gen'), cl('Pompe électrique arrêtée, pression d\'essence vérifiée', 'pompe', 0)],
  tbm930: [parc, ral, ['SOURCE sur BATT ou GPU', (f, w) => w.src > 0, (f, S) => S.regle(f, 'src', 1)], cl('FUEL SEL sur AUTO', 'sel'), ou(['Pompe AUX BP sur ON', (f, w) => w.pompe === 2, (f, S) => S.regle(f, 'pompe', 2)]), ['IGNITION sur AUTO', (f, w) => w.ign > 0, (f, S) => S.regle(f, 'ign', 1)], ou(cl('Débit carburant sur CUT OFF', 'cond', 0)), cl('Feu anticollision en marche', 'balise'), ou(['STARTER', f => f.eng[0].dem > 0, (f, S, a) => a.demarrer(0)]), ['NG au-dessus de 13 % : débit sur LO-IDLE', (f, w) => w.cond > 0, (f, S) => f.eng[0].dem < .18 ? '' : S.regle(f, 'cond', 1)], ['Moteur au ralenti, ITT sous 840 °C', f => f.eng[0].on], cl('GENERATOR sur MAIN', 'gen'), cl('Pompe AUX BP sur AUTO', 'pompe'), cl('Débit carburant sur HI-IDLE', 'cond', 2)],
  atr72: [parc, ral, cl('Batterie en marche', 'bat'), ext, cl('Feu anticollision en marche', 'balise'), cl('Pompe du réservoir gauche', 'pg'), cl('Pompe du réservoir droit', 'pd'), ou(cl('Hotel mode : moteur 2 lancé, hélice freinée', 'apum')), ou(['Hotel mode établi, courant et air disponibles', (f, w, y) => y.apu >= 1]), extN, ou(['Leviers CL sur FTR', (f, w) => w.cl > 0, (f, S) => S.regle(f, 'cl', 1)]), ou(cl('ENG START sur START A & B', 'mode')), mot(1, 'Moteur 2 : frein d\'hélice desserré, régime stable'), mot(0, 'Moteur 1 lancé, ITT sous 950 °C'), cl('ENG START sur OFF', 'mode', 0), cl('Hotel mode arrêté', 'apum', 0), cl('Générateurs DC GEN', 'gen'), cl('Pompe BLUE', 'hb'), cl('Pompe GREEN', 'hg'), cl('Leviers CL sur AUTO', 'cl', 2)],
  cl415: [parc, ral, cl('BATTERY MASTER sur ON', 'bat'), ext, cl('Feu anticollision en marche', 'balise'), cl('FUEL PUMP 1', 'pg'), cl('FUEL PUMP 2', 'pd'), cl('Pompes hydrauliques', 'hb'), ou(['Leviers carburant sur START et FEATHER à 10 % de NH', (f, w) => w.cl > 0, (f, S) => S.regle(f, 'cl', 1)]), mot(1, 'Moteur droit lancé, ITT surveillée'), mot(0, 'Moteur gauche lancé, ITT surveillée'), extN, cl('GENERATOR 1 et 2', 'gen'), cl('Leviers sur NORMAL', 'cl', 2)],
  dhc6: [parc, ral, cl('DC MASTER sur ON', 'bat'), ext, cl('Feu anticollision en marche', 'balise'), cl('BOOST PUMP AFT', 'pg'), cl('BOOST PUMP FWD', 'pd'), cl('Pompe hydraulique', 'hb'), ou(['Leviers carburant sur ON à 12 % de Ng', (f, w) => w.cl > 0, (f, S) => S.regle(f, 'cl', 1)]), mot(1, 'Moteur droit lancé, T5 surveillée'), mot(0, 'Moteur gauche lancé, T5 surveillée'), extN, cl('GENERATOR L et R', 'gen'), cl('Leviers d\'hélices sur INCREASE', 'cl', 2)],
  b737: [...BIR('IRS', 'ENGINE START sur GRD'), mot(1, 'Moteur 2 : ENGINE START LEVER sur IDLE'), mot(0, 'Moteur 1 : ENGINE START LEVER sur IDLE'), ...BFIN('IRS')], b777: [...BIR('ADIRU', 'ENGINE START sur START'), mot(0, 'FUEL CONTROL L sur RUN'), mot(1, 'FUEL CONTROL R sur RUN'), ...BFIN('Centrales')],
  a380: [...AIR, mot(0, 'ENG MASTER 1 sur ON'), mot(1, 'ENG MASTER 2 sur ON'), mot(2, 'ENG MASTER 3 sur ON'), mot(3, 'ENG MASTER 4 sur ON'), ...FIN],
  a320: [...AIR, mot(1, 'ENG MASTER 2 sur ON, moteur stabilisé'), mot(0, 'ENG MASTER 1 sur ON, moteur stabilisé'), ...FIN], a350: [...AIR, mot(0, 'ENG MASTER 1 sur ON, moteur stabilisé'), mot(1, 'ENG MASTER 2 sur ON, moteur stabilisé'), ...FIN],
  falcon8x: [parc, ral, cl('Batteries BAT 1 et 2', 'bat'), ext, ou(cl('APU en marche', 'apum')), cl('Centrales à inertie sur NAV', 'irs'), cl('BOOST 1', 'pg'), cl('BOOST 2', 'pc'), cl('BOOST 3', 'pd'), dispo, extN, cl('Feu anticollision en marche', 'balise'), mot(1, 'Moteur 2 lancé'), mot(0, 'Moteur 1 lancé'), mot(2, 'Moteur 3 lancé'), cl('APU arrêtée', 'apum', 0), ['Centrales alignées', (f, w, y) => !y.irs]],
  rafale: [parc, ral, ou(['Sélecteur 5K sur VEILLE', (f, w) => w.k5 > 0, (f, S) => S.regle(f, 'k5', 1)]), ou(cl('Groupe auxiliaire lancé', 'apum')), ou(['Groupe auxiliaire disponible', (f, w, y) => y.apu >= 1]), cl('Sélecteur 5K sur NORM', 'k5', 2), cl('Alignement de la centrale à inertie', 'irs'), cl('Feu anticollision en marche', 'balise'), ['Manettes auxiliaires sur RALENTI', (f, w) => w.aux > 0, (f, S) => S.regle(f, 'aux', 1)], mot(1, 'Moteur droit lancé'), mot(0, 'Moteur gauche lancé'), cl('Manettes auxiliaires sur NORMAL', 'aux', 2), cl('Groupe auxiliaire arrêté', 'apum', 0), ['Centrale alignée', (f, w, y) => !y.irs]],
};
const stop = ['Moteurs coupés', f => f.eng.every(e => !e.on), (f, S, a) => { f.eng.forEach((e, k) => e.on && a.arreter(k)); }], volets = ['Volets rentrés', f => f.flap === 0, f => { f.flap = 0; }];
export const ARRET = {
  dr400: [parc, volets, ral, cl('Pompe électrique arrêtée', 'pompe', 0), ['Mélange sur étouffoir : moteur arrêté', (f, w) => !f.eng[0].on, (f, S, a) => a.arreter(0)], cl('Magnétos coupées', 'mag', 0), cl('Feu anticollision coupé', 'balise', 0), cl('Alternateur coupé', 'gen', 0), cl('Batterie coupée', 'bat', 0), cl('Essence fermée', 'ess', 0)],
  tbm930: [parc, volets, ral, cl('Débit carburant sur CUT OFF', 'cond', 0), ['Hélice arrêtée', f => f.eng[0].r < .1], cl('Pompe AUX BP arrêtée', 'pompe', 0), cl('Feu anticollision coupé', 'balise', 0), cl('SOURCE sur OFF', 'src', 0), cl('FUEL SEL sur OFF', 'sel', 0)],
  atr72: [parc, volets, ral, cl('Leviers CL sur FUEL SO : moteurs arrêtés', 'cl', 0), ['Hélices arrêtées', f => f.eng.every(e => e.r < .1)], cl('Feu anticollision coupé', 'balise', 0), cl('Pompe du réservoir gauche arrêtée', 'pg', 0), cl('Pompe du réservoir droit arrêtée', 'pd', 0), cl('Hotel mode arrêté', 'apum', 0), extN, cl('Batterie coupée', 'bat', 0)],
  a320: [parc, volets, ral, ['Prise de parc ou APU avant de couper', (f, w, y) => f.eng.every(e => !e.on) || y.apu >= 1 || !y.extOk && !w.apum || w.ext, (f, S) => f.sys.extOk ? S.regle(f, 'ext', 1) : ''], stop, cl('Balise anticollision coupée', 'balise', 0), cl('Pompes de carburant arrêtées : gauche', 'pg', 0), cl('Pompes de carburant arrêtées : centre', 'pc', 0), cl('Pompes de carburant arrêtées : droite', 'pd', 0), cl('ADIRS sur OFF', 'irs', 0), cl('APU arrêtée', 'apum', 0), extN, cl('Batteries sur OFF', 'bat', 0)],
  falcon8x: [parc, volets, ral, stop, cl('Feu anticollision coupé', 'balise', 0), cl('BOOST 1 arrêté', 'pg', 0), cl('BOOST 2 arrêté', 'pc', 0), cl('BOOST 3 arrêté', 'pd', 0), cl('Centrales sur OFF', 'irs', 0), cl('APU arrêtée', 'apum', 0), extN, cl('Batteries coupées', 'bat', 0)],
  rafale: [parc, volets, ral, cl('Manettes auxiliaires sur STOP', 'aux', 0), ['Moteurs arrêtés', f => f.eng.every(e => !e.on)], cl('Feu anticollision coupé', 'balise', 0), cl('Centrale sur OFF', 'irs', 0), cl('Groupe auxiliaire arrêté', 'apum', 0), cl('Sélecteur 5K sur ARRÊT', 'k5', 0)],
}; ARRET.a350 = ARRET.a380 = ARRET.a320;
ARRET.dhc6 = [parc, volets, ral, ['Hélices en drapeau', (f, w) => w.cl < 2, (f, S) => S.regle(f, 'cl', 1)], cl('Leviers carburant sur OFF', 'cl', 0), ['Hélices arrêtées', f => f.eng.every(e => e.r < .1)], cl('Feu anticollision coupé', 'balise', 0), cl('BOOST PUMP AFT arrêtée', 'pg', 0), cl('BOOST PUMP FWD arrêtée', 'pd', 0), extN, cl('DC MASTER sur OFF', 'bat', 0)];
ARRET.cl415 = [parc, volets, ral, ['Hélices en drapeau', (f, w) => w.cl < 2, (f, S) => S.regle(f, 'cl', 1)], cl('Leviers carburant sur OFF', 'cl', 0), ['Hélices arrêtées', f => f.eng.every(e => e.r < .1)], cl('Feu anticollision coupé', 'balise', 0), cl('FUEL PUMP 1 arrêtée', 'pg', 0), cl('FUEL PUMP 2 arrêtée', 'pd', 0), extN, cl('BATTERY MASTER sur OFF', 'bat', 0)];
ARRET.b737 = ARRET.b777 = ARRET.a320.map(q => /Balise/.test(q[0]) ? ['ANTI COLLISION sur OFF', q[1], q[2]] : /ADIRS/.test(q[0]) ? ['Centrales sur OFF', q[1], q[2]] : /Batteries/.test(q[0]) ? ['BATTERY sur OFF', q[1], q[2]] : q);

// DR500 : pas de réchauffage de carburateur (injection), mais une commande d'hélice
DEPART.dr500 = DEPART.dr400.map(q => /Réchauffage/.test(q[0]) ? ['Hélice plein petit pas', (f, w) => w.pas >= 3, (f, S) => S.regle(f, 'pas', f.assist ? 4 : 3)] : /Robinet/.test(q[0]) ? ['Robinet d\'essence sur le réservoir principal', q[1], q[2]] : q); ARRET.dr500 = ARRET.dr400;

// Régime d'un moteur pendant le lancement (1 au ralenti) : ventilation, allumage, accélération
export const regime = (type, x) => type === 'piston' ? Math.min(1, x) : type === 'turboprop' ? (x < .3 ? x / .3 * .2 : .2 + (x - .3) / .7 * .8) : x < .12 ? x / .12 * .3 : x < .42 ? .3 + (x - .12) * .1 : .33 + (x - .42) / .58 * .67;
export const chaleur = (e, x0 = .42) => { const a = clamp((e.dem - x0) / .12, 0, 1), b = clamp((e.dem - x0 - .18) / .4, 0, 1); return a * (1.12 - .12 * b); }; // température pendant le lancement : pointe à l'allumage
// Écran éteint, en essai ou en marche. n : nom ou rang de l'écran
const SECOURS = { a320: ['pfd1.screen', 'uecam.screen', 'mcdu1.screen', 'iesi.screen'], a350: [1, 2], falcon8x: [0], rafale: [2], tbm930: null, dr400: null, atr72: [0, 2, 5], dhc6: null, cl415: null, b737: [0, 1, 4], b777: [0, 2, 5] };
export function ecran(s, S, n) {
  const y = S.f && S.f.sys, c = s.c, w = s.cv.width, h = s.cv.height, id = S.f && S.f.s.fam; if (!y || id === 'dr400') return s.draw(c, w, h, S); const q = SECOURS[id], vif = y.niv === 2 || y.niv === 1 && (!q || q.includes(n) || s.draw.name === 'secours');
  if (!vif) { c.fillStyle = '#020303'; c.fillRect(0, 0, w, h); return; } if (y.ecr > 0 && y.niv === 2 && !(q && q.includes(n)) && s.draw.name !== 'secours') { c.fillStyle = '#020303'; c.fillRect(0, 0, w, h); if (y.ecr < 22) { c.fillStyle = '#25d04a'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 ${Math.round(Math.min(w, h) * .055)}px Arial`; c.fillText(airbusId(id) ? 'SELF TEST IN PROGRESS' : 'INITIALISATION', w / 2, h * .47); if (airbusId(id)) c.fillText('(MAX 40 SECONDS)', w / 2, h * .55); } return; } s.draw(c, w, h, S);
  if (y.irs > 0 && id === 'a320' && /^(pfd|ND)/.test(n)) { const P = n[0] === 'p'; c.fillStyle = '#000'; P ? c.fillRect(w * .2, h * .17, w * .52, h * .6) : c.fillRect(0, h * .1, w, h * .8); if (P) c.fillRect(w * .2, h * .84, w * .52, h * .16); c.fillStyle = '#ff2f2f'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 ${Math.round(h * .07)}px Arial`; c.fillText(P ? 'ATT' : 'HDG', w * (P ? .46 : .5), h * .46); if (P) c.fillText('HDG', w * .46, h * .92); } // centrales pas encore alignées
}
const airbusId = id => id === 'a320' || id === 'a350'; // écrans d'attente des Airbus
