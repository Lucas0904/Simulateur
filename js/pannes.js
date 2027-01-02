// Pannes : ce qui casse, quand, et comment le pilote s'en sort. Rien ne se passe sans panne demandée.
// État dans f.pn (texte simple, copié par le rembobinage) et f.bloc (freins, train, volets, essence), lus par js/physics.js.
import { clamp } from './geo.js';
const FT = .3048, NEUFS = ['atr72', 'cl415', 'b737', 'b777', 'a380'], JET = ['a320', 'a350', 'falcon8x', 'rafale', 'dhc6', ...NEUFS], LIGNE = ['a320', 'a350', 'falcon8x', ...NEUFS];
export const PANNES = {
  moteur: { n: 'Panne moteur', d: 'Un moteur casse et ne repart pas.', pour: ['dr400', 'tbm930', ...JET] },
  extinction: { n: 'Extinction moteur', d: 'Le moteur s\'éteint, mais il peut repartir.', pour: ['dr400', 'tbm930', ...LIGNE] },
  feu: { n: 'Feu moteur', d: 'À éteindre vite, puis à poser.', pour: ['dr400', 'tbm930', ...JET] },
  pression: { n: 'Dépressurisation', d: 'La cabine perd sa pression au-dessus de 14 000 ft.', pour: ['tbm930', ...LIGNE] },
  train: { n: 'Train bloqué', d: 'Le train ne sort plus normalement.', pour: ['tbm930', ...JET] },
  volets: { n: 'Volets bloqués', d: 'Les volets restent où ils sont.', pour: ['tbm930', ...LIGNE] },
  badin: { n: 'Vitesse fausse', d: 'La prise de pression est bouchée : la vitesse affichée ment.', pour: ['tbm930', ...LIGNE, 'dr400'] },
  freins: { n: 'Perte des freins', d: 'Les freins normaux ne répondent plus à l\'atterrissage.', pour: ['tbm930', ...JET, 'dr400'] },
  carbu: { n: 'Givrage du carburateur', d: 'Le régime baisse peu à peu.', pour: ['dr400'] },
};
for (const k in PANNES) if (k !== 'carbu' && PANNES[k].pour.includes('dr400')) PANNES[k].pour.push('dr500'); // injection : pas de givrage du carburateur
for (const k of ['moteur', 'extinction', 'feu', 'badin']) PANNES[k].pour.push('ec130'); PANNES.pression.pour.splice(PANNES.pression.pour.indexOf('cl415'), 1); PANNES.train.pour.splice(PANNES.train.pour.indexOf('dhc6'), 1); for (const k of ['extinction', 'volets', 'badin']) PANNES[k].pour.push('dhc6'); // train fixe
export const pannesDe = id => Object.keys(PANNES).filter(k => PANNES[k].pour.includes(id));
const psat = h => 101325 * Math.pow(Math.max(.05, 1 - 2.25577e-5 * h), 5.2559);

export class Pannes {
  constructor(hasard = Math.random) { this.h = hasard; this.prog = []; }
  raz(f) { this.prog = []; this.air = 0; if (f) { f.pn = []; f.bloc = {}; f.carb = 0; f.cab = null; } this.neuf = null; }
  repare(f) { this.raz(f); f.eng.forEach(e => { e.fail = false; e.on = true; e.r = 1; e.dem = 0; }); }
  // quand : { t } secondes de vol, { cas } vitesse au décollage (kt), { ra } hauteur en descente (ft)
  prevoir(id, quand = { t: 0 }, k = null) { this.prog.push({ id, k, quand }); }
  surprise(f) { this.prog.push({ id: null, quand: { t: 45 + this.h() * 420 } }); }
  prepare(p, f) { this.raz(f); if (p.pn === 'surprise') this.surprise(f); else if (p.pn) for (const q of Array.isArray(p.pn) ? p.pn : [[p.pn, { t: 25 }]]) this.prevoir(...q); if (p.panne) f.pn.push({ id: 'moteur', k: 0, t: 0, vu: 1 }); if (p.fail) f.pn.push({ id: 'moteur', k: 0, t: 0, vu: 1 }); }
  de(f, id) { return (f.pn || []).find(q => q.id === id); }
  declenche(f, id, k = null) {
    const L = pannesDe(f.s.id); if (!id) { const ok = L.filter(q => !this.de(f, q) && (q !== 'pression' || f.d.alt > 14000 * FT)); id = ok[Math.floor(this.h() * ok.length)]; } if (!id || !L.includes(id) || this.de(f, id)) return null;
    const m = ['moteur', 'extinction', 'feu'].includes(id); if (m) { const V = f.eng.map((e, i) => i).filter(i => f.eng[i].on && !f.eng[i].fail); if (!V.length) return null; if (k === null || !V.includes(k)) k = V[Math.floor(this.h() * V.length)]; }
    const q = { id, k: m ? k : null, t: f.time, vu: m || id === 'pression' ? 1 : 0 }, e = m && f.eng[k]; (f.pn = f.pn || []).push(q); f.bloc = f.bloc || {};
    if (id === 'moteur') { e.on = false; e.fail = true; } if (id === 'extinction') e.on = false; if (id === 'feu') { q.ext = 0; q.faut = this.h() < .6 ? 1 : 2; q.brule = 0; }
    if (id === 'pression') f.cab = Math.min(7000, Math.max(0, f.d.alt / FT * .19)); if (id === 'train') f.bloc.train = 1; if (id === 'volets') f.bloc.volets = 1; if (id === 'badin') { q.p = psat(f.d.alt) + .6125 * (f.d.cas * .514444) ** 2; }
    if (id === 'freins') f.bloc.frein = 0; if (id === 'carbu') q.chaud = 0; this.neuf = q; return q;
  }
  // vitesse montrée au pilote (kt) : prise bouchée, la pression totale reste celle du début
  badin(f) { const q = this.de(f, 'badin'); return q ? Math.sqrt(Math.max(0, (q.p - psat(f.d.alt)) / .6125)) / .514444 : f.d.cas || 0; }
  pas(f, ap, dt) { // rend un message à afficher ou null
    const d = f.d; let msg = null; this.air = f.onGround ? 0 : (this.air || 0) + dt;
    if (this.prog.length) this.prog = this.prog.filter(p => { const w = p.quand, ok = w.cas ? f.onGround && d.cas > w.cas : w.ra ? !f.onGround && d.vs < 0 && d.ra < w.ra * FT : this.air > (w.t || 0) && !f.onGround; if (!ok) return true; this.declenche(f, p.id, p.k ?? null); return false; });
    if (!f.pn || !f.pn.length) return null;
    for (const q of f.pn) {
      const e = q.k !== null && f.eng[q.k];
      if (q.id === 'feu' && !q.fini) { // le feu s'arrête sans carburant (hélices) ou avec les extincteurs (réacteurs)
        q.brule += dt; const jet = JET.includes(f.s.fam); if (!e.on && (!e.fail || q.main)) q.coupe = (q.coupe || 0) + dt; else q.coupe = 0;
        if (!jet && q.coupe > 12 || jet && q.ext >= q.faut && f.time - q.te > 4) { q.fini = 1; e.fail = true; msg = 'Feu éteint. Pose-toi dès que possible.'; }
        else if (e.on && q.brule > 75) { e.on = false; e.fail = true; msg = 'Le moteur en feu s\'est arrêté'; } if (!q.fini && q.brule > 300) f.crash('Feu moteur non maîtrisé');
      }
      if (q.id === 'extinction' && !q.fini && e.on) { q.fini = 1; msg = 'Moteur relancé'; }
      if (q.id === 'pression') { // la cabine rejoint l'altitude de l'avion en une à deux minutes
        const h = d.alt / FT; f.cab += clamp((h - f.cab) * .02, -60, 260) * dt; f.cab = Math.min(f.cab, Math.max(h, 0) + 200); if (f.cab > 14000 && !q.masque) { q.hyp = (q.hyp || 0) + dt; if (q.hyp > 25 && !q.dit) { q.dit = 1; msg = 'Masque à oxygène, vite : tu manques d\'air'; } if (q.hyp > 80) f.crash('Perte de connaissance par manque d\'oxygène'); } if (h < 10300 && f.cab < 10500 && f.time - q.t > 5) q.fini = 1; else q.fini = 0;
      }
      if (q.id === 'train') { if (!q.vu && f.gear && f.gearPos < .5) { q.att = (q.att || 0) + dt; if (q.att > 6) q.vu = 1; } if (q.sec && f.gearPos > .99) q.fini = 1; }
      if (q.id === 'volets' && !q.vu && Math.abs(f.flap - f.flapPos) > .2) { q.att = (q.att || 0) + dt; if (q.att > 4) q.vu = 1; }
      if (q.id === 'badin') { if (!q.vu && Math.abs(this.badin(f) - d.cas) > 12) q.vu = 1; if (q.vu) { if (ap.athr) { ap.athr = false; msg = 'Vitesse douteuse : automanette coupée'; } if (ap.on && !q.pa) { q.pa = 1; ap.off(); msg = 'Vitesse douteuse : pilote automatique coupé'; } } if (f.onGround && d.gs < 20 && f.time - q.t > 30) q.fini = 1; }
      if (q.id === 'freins') { if (!q.vu && f.onGround && f.in.brake > .15 && d.gs > 8) { q.att = (q.att || 0) + dt; if (q.att > 1) q.vu = 1; } f.bloc.frein = q.sec ? .55 : 0; if (q.sec && f.onGround && d.gs < 2) q.fini = 1; }
      if (q.id === 'carbu') { q.glace = clamp((q.glace || 0) + (q.chaud ? -.045 : q.fond ? 0 : .012) * dt, 0, 1); f.carb = clamp(q.glace * .75 + (q.chaud ? .08 : 0) + (q.chaud && q.glace > .3 ? .06 : 0), 0, .8); if (q.glace > .18) q.vu = 1; if (q.chaud && !q.glace) q.fond = 1; if (q.fond && !q.chaud) q.fini = 1; }
    }
    return msg;
  }
  // actions du pilote ; rend un message
  agir(f, a, q) {
    if (a === 'ext') { if (!q.coupe) return 'Coupe d\'abord le moteur'; if (q.ext > 1) return 'Les deux extincteurs sont vides'; if (q.ext === 1 && f.time - q.te < 30 && !q.fini) return 'Laisse 30 secondes au premier extincteur'; q.ext++; q.te = f.time; return `Extincteur ${q.ext} percuté`; }
    if (a === 'masque') { q.masque = 1; q.hyp = 0; return 'Masque mis'; }
    if (a === 'secours') { if (f.d.cas > f.s.vlo[0]) return `Trop vite : ${f.s.vlo[0]} kt maximum`; f.gear = 1; f.bloc.train = 0; f.bloc.gravite = 1; q.sec = 1; return 'Sortie de secours du train : il descend par son poids'; }
    if (a === 'antidérapage') { q.sec = 1; return 'Freinage de secours : freine doucement'; }
    if (a === 'chaud') { q.chaud = q.chaud ? 0 : 1; return q.chaud ? 'Réchauffage carburateur tiré' : 'Réchauffage carburateur poussé'; }
    return '';
  }
}

const ROUGE = { feu: 1, pression: 1 }, mono = f => f.eng.length === 1, num = (f, q) => mono(f) ? '' : ` ${q.k + 1}`;
export const titre = (f, q) => ({ moteur: `Panne moteur${num(f, q)}`, extinction: `Moteur${num(f, q)} éteint`, feu: `Feu moteur${num(f, q)}`, pression: 'Altitude cabine excessive', train: 'Train non sorti', volets: 'Volets bloqués', badin: 'Vitesse douteuse', freins: 'Freins sans effet', carbu: 'Régime en baisse' }[q.id]);
export const rouge = (f, q) => !!(ROUGE[q.id] || mono(f) && (q.id === 'moteur' || q.id === 'extinction'));
// Étapes : [texte, contrôle automatique ou null, action ou null, nom du bouton]
export function procedure(f, q) {
  if (f.s.helico && q.id !== 'badin') { // autorotation, d'après le manuel de vol du modèle FlightGear et les fiches de l'EC130 B4
    const e = f.eng[0], off = () => q.id === 'feu' ? q.coupe > 0 : !e.on, urg = ['Prévenir le contrôle : MAYDAY', (g, a) => !!(a && a.atc.urg), 'mayday', 'Annoncer'], auto = [['Pas collectif en bas : le rotor garde ses tours', () => !f.rt || f.rt.nr > .83], ['Vitesse : 65 nœuds', () => Math.abs(f.d.cas - 65) < 10], ['Terrain choisi, face au vent : 1 km parcouru pour 300 m de hauteur']], fin = [['Vers 20 m : lever le nez pour freiner'], ['Vers 3 m : remettre à plat, puis tirer le pas collectif']];
    return q.id === 'feu' ? [...auto.slice(0, 2), ['Turbine arrêtée, essence coupée', off, 'couper', 'Couper'], ['Feu éteint', () => !!q.fini], ['Ne pas relancer'], urg, ...fin] : q.id === 'extinction' ? [...auto, ['Assez haut : relancer la turbine', () => e.on, 'relance', 'Relancer'], urg, ...fin] : [...auto, urg, ...fin];
  }
  const id = f.s.fam, dr = id === 'dr400', tbm = id === 'tbm930', air = id === 'a320' || id === 'a350' || id === 'a380', e = q.k !== null && f.eng[q.k], h = () => f.d.alt / FT, v = () => f.d.cas, urg = ['Prévenir le contrôle : MAYDAY', (g, a) => !!(a && a.atc.urg), 'mayday', 'Annoncer'], off = () => q.id === 'feu' ? q.coupe > 0 : !e.on, coupe = [mono(f) ? 'Couper le moteur' : `Moteur ${q.k + 1} coupé`, off, 'couper', 'Couper'], lourd = f.mass >= 2835;
  const plane = dr ? f.s.id === 'dr500' ? 'Planer à 170 km/h (92 kt), volets rentrés : 9,3 km par kilomètre de hauteur' : 'Planer à 135 km/h (73 kt), volets rentrés : 9 à 10 km par kilomètre de hauteur' : 'Planer à 120 kt, volets et train rentrés', vp = dr ? f.s.id === 'dr500' ? 92 : 73 : 120, plan = [plane, () => Math.abs(v() - vp) < 8 && f.flapPos < .1];
  const pose = dr ? [['Ceintures serrées, champ choisi, face au vent'], ['Essence fermée et contact général coupé avant le toucher', () => !e.on, 'couper', 'Couper']] : [['Terrain accessible : train sorti. Sinon, train rentré'], ['Terrain assuré : volets LDG', () => f.flap === 2], [`Finale à ${lourd ? 85 : 80} kt`]];
  const bi = air ? ['Approche avec un moteur : volets 3 ou FULL, selon la masse', () => f.flap >= 3] : id === 'atr72' ? ['Approche avec un moteur : volets 30', () => f.flap === 2] : id === 'b737' ? ['Approche avec un moteur : volets 15', () => f.flap >= 5] : id === 'b777' ? ['Approche avec un moteur : volets 20', () => f.flap >= 4] : id === 'falcon8x' ? ['Approche avec un moteur en moins : volets SF2', () => f.flap === 2] : ['Approche normale, sans remise de gaz tardive'];
  if (q.id === 'moteur') return mono(f) ? [plan, coupe, urg, ...pose] : [['Garder l\'axe au palonnier, puis compenser'], ['Vario positif : train rentré', () => f.gearPos < .01], ['Attendre 400 ft avant toute action', () => f.d.ra > 400 * FT], coupe, ['Accélérer vers 1 500 ft, puis rentrer les volets', () => f.d.ra > 1500 * FT && f.flapPos < .1], urg, bi];
  if (q.id === 'extinction') return mono(f) ? [plan, dr ? [f.s.engines[0].cs ? 'Changer de réservoir, pompe en marche, mélange riche' : 'Essence ouverte, mélange riche, pompe en marche'] : ['Changer de réservoir, pompe auxiliaire en marche'], ['Manette au ralenti', (g, a) => !a || a.thr < .05], ['Relancer le moteur', () => e.on, 'relance', 'Relancer'], ['Sans succès : préparer l\'atterrissage forcé'], urg] : [['Garder l\'axe au palonnier'], ['Manette au ralenti le temps du rallumage', (g, a) => !a || a.thr < .05], [`Relancer le moteur ${q.k + 1}`, () => e.on, 'relance', 'Relancer'], ['Sans succès : descendre et se poser avec les moteurs restants']];
  if (q.id === 'feu') return dr ? [['Essence fermée, plein gaz jusqu\'à l\'arrêt, contacts coupés', off, 'couper', 'Couper'], ['Feu éteint', () => !!q.fini], ['Ne pas relancer'], plan, urg, ...pose.slice(0, 1)] : tbm ? [['Ralenti, hélice en drapeau, moteur coupé', off, 'couper', 'Couper'], ['Pompe et réservoir coupés, prélèvement d\'air coupé'], ['Feu éteint', () => !!q.fini], ['Au-dessus de 12 000 ft : descente d\'urgence', () => h() < 12000], ['Ne pas relancer'], urg, ...pose] : [['Manette du moteur au ralenti'], coupe, ['Bouton FIRE poussé, attendre 10 secondes', () => (q.coupe || 0) > 10], ['Extincteur 1', () => q.ext > 0, 'ext', 'Percuter'], ['Feu encore présent après 30 secondes : extincteur 2', () => q.ext > 1 || !!q.fini, 'ext', 'Percuter'], ['Feu éteint', () => !!q.fini], urg, ['Se poser au plus tôt', () => f.onGround], bi];
  if (q.id === 'pression') return [['Masque à oxygène', () => !!q.masque, 'masque', 'Mettre'], ['Manettes au ralenti', (g, a) => !a || a.thr < .1], ...(tbm ? [['Volets et train rentrés, descendre jusqu\'à 266 kt', () => f.d.vs < -10 || h() < 10300]] : [...(f.s.af ? [['Aérofreins sortis', () => f.spoil > 0 || h() < 10300]] : []), [`Descente rapide, au plus ${f.s.vmo} kt`, () => f.d.vs < -10 || h() < 10300]]), urg, ['Palier à 10 000 ft, ou plus haut si le relief l\'impose', () => h() < 10300], ...(f.s.af ? [['Aérofreins rentrés', () => f.spoil === 0]] : [])];
  if (q.id === 'train') return [[`Vitesse sous ${f.s.vlo[0]} kt`, () => v() <= f.s.vlo[0]], ['Commande du train sur sorti', () => !!f.gear], ['Sortie de secours', () => !!q.sec, 'secours', 'Sortir'], ['Train sorti et verrouillé', () => f.gearPos > .99], ['Ne plus rentrer le train'], ...(q.sec ? [] : [['Sans succès : atterrissage sur le ventre, dernier recours']])];
  if (q.id === 'volets') return [['Garder la vitesse sous la limite des volets sortis', () => v() < f.vmaxConf], tbm ? [f.flapPos < .9 ? `Finale à ${lourd ? 105 : 100} kt, distance allongée d'environ 60 %` : `Finale à ${lourd ? 100 : 95} kt, distance allongée d'environ 50 %`] : [`Finale plus rapide : environ ${Math.round((f.s.vref + (f.s.flaps.length - 1 - f.flapPos) * (f.s.vs1 - f.s.vs0) * 1.23 / (f.s.flaps.length - 1)) / 5) * 5} kt`], ['Choisir une piste longue'], ['Train sorti', () => f.gearPos > .99], ['Freins et inverseurs dès le toucher']];
  if (q.id === 'badin') return [['Pilote automatique et automanette coupés', (g, a) => !a || !a.ap.on && !a.ap.athr], ...(air ? [['Sous 1 500 ft : assiette 15°, poussée TOGA'], ['Sous le niveau 100 : assiette 10°, poussée de montée'], ['Au-dessus du niveau 100 : assiette 5°, poussée de montée']] : dr ? [['Montée 2 500 tr/min, assiette habituelle'], ['Croisière au régime habituel, vario à zéro']] : [['Assiette et puissance habituelles'], ['Montée : environ 5 à 10° à cabrer']]), ['Comparer avec la vitesse sol, corrigée du vent'], ['Réchauffage des sondes en marche'], ['Approche à l\'assiette et à la puissance, sur piste longue']];
  if (q.id === 'freins') return [...(f.s.fam === 'dr400' ? [] : [['Inverseurs au maximum', () => f.reverse > 0 || f.d.gs < 5]]), ['Relâcher les freins', () => f.in.brake < .05], [air ? 'Antidérapage coupé, freins de secours' : 'Freins de secours', () => !!q.sec, 'antidérapage', 'Actionner'], ['Freiner de nouveau, doucement'], ['Dernier recours : frein de parc par petits coups', () => f.park]];
  return [['Réchauffage carburateur tiré à fond', () => !!q.chaud, 'chaud', 'Tirer'], ['Le régime baisse encore, puis remonte : patienter', () => !!q.fond], ['Givrage brutal : plein gaz', () => f.in.thr > .9], ['Régime revenu : pousser le réchauffage', () => !!q.fini, 'chaud', 'Pousser'], ['Sans succès : planer à 135 km/h vers un terrain']];
}
