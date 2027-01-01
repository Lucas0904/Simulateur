// Cours de pilotage : dix leçons guidées pas à pas. Chaque étape montre le bon bouton et se valide toute seule.
import { FT, between, wrap180 } from './geo.js';
const ROBIN = { plane: 'dr400', from: 'LFBH', to: 'LFBH', wx: 'beau', wind: [275, 4], rw: '27', rwTo: '27', hour: 15, day: 172 }, AIRBUS = { plane: 'a320', from: 'LFMN', to: 'LFMN', rw: '04R', rwTo: '04L', wx: 'beau', wind: [50, 6], hour: 15, day: 172 };
const agl = f => f.d.agl / FT, vs = f => f.d.vs / FT * 60, bank = f => Math.abs(f.d.bank);
const fini = (f, a) => a.ui.pk === 'end' && !a.over;
const lent = (v, t) => f => f.d.cas < v && !f.onGround ? t : '';
const cap = (f, h, e = 15) => Math.abs(wrap180(f.d.hdg - h)) < e, seuil = (f, a) => { const t = a.arr && a.arr.t; return t ? between(t.x, t.y, f.x, f.y) : { d: 1e9, brg: 0 }; }; // position vue du seuil de piste
const haut = (f, v, e) => agl(f) > v + e ? 'Trop haut : pousse un peu.' : agl(f) < v - e ? 'Trop bas : tire un peu.' : '';
// t : consigne. h : ce qu'il faut regarder à l'écran. ok(f, a, m) : étape réussie. s : secondes à tenir. av(f, a) : correction si besoin.
export const COURS = [
  { id: 'decollage', n: 'Premier décollage', d: 'DR400, La Rochelle. Décoller, monter, tenir le palier et virer. 5 minutes.', p: { ...ROBIN, start: 'rwy' }, e: [
    { t: "Glisse un doigt sur le paysage pour tourner la tête. Un double appui te remet face à la piste.", ok: (f, a, m) => (m.v = m.v || a.cams.moved) },
    { t: 'Le frein de parc est serré. Touche-le pour le desserrer.', h: '#bpark', ok: f => !f.park },
    { t: "À gauche, monte la manette des gaz jusqu'en haut.", h: '#thr', ok: (f, a) => a.thr > .95 },
    { t: "Garde le milieu de la piste avec le palonnier, en bas à gauche. Petits mouvements.", h: '#yaw', ok: f => f.d.cas > 48, av: (f, a) => a.thr < .9 ? 'Laisse les gaz en haut.' : f.park ? 'Le frein de parc est resté serré.' : '' },
    { t: f => `${f.s.vr} nœuds : tire doucement le manche vers le bas de l'écran. L'avion quitte le sol.`, h: '#stick', ok: f => agl(f) > 50 },
    { t: f => `Vise ${f.s.vy} nœuds. Trop vite : tire un peu. Trop lent : rends la main. Monte à 800 ft au-dessus du sol.`, h: '#info', ok: f => agl(f) > 800, av: lent(60, 'Trop lent. Pousse un peu le manche vers le haut.') },
    { t: 'Mets-toi en palier : pousse un peu le manche, puis ramène les gaz vers 70 %. Le vario doit rester près de zéro.', h: '#info', s: 4, ok: f => Math.abs(vs(f)) < 350 && agl(f) > 500, av: f => vs(f) > 350 ? 'Tu montes encore : pousse un peu.' : vs(f) < -350 ? 'Tu descends : tire un peu.' : '' },
    { t: "Penche l'avion d'un côté, d'environ 20 degrés, et garde-le penché : il tourne.", h: '#stick', s: 4, ok: f => bank(f) > 12 && bank(f) < 40, av: f => bank(f) > 40 ? 'Trop penché : reviens un peu.' : '' },
    { t: 'Ramène les ailes à plat. Le cap ne change plus.', h: '#stick', s: 3, ok: f => bank(f) < 5 },
    { t: 'Ouvre la carte pour voir où tu es, puis ferme-la.', h: '[data-a=map]', ok: (f, a, m) => { const o = !document.getElementById('mapv').hidden; m.c = m.c || o; return m.c && !o; } }] },
  { id: 'atterrissage', n: 'Premier atterrissage', d: 'DR400, La Rochelle, déjà face à la piste. Plan, vitesse, arrondi. 4 minutes.', p: { ...ROBIN, start: 'f4' }, e: [
    { t: 'La piste est droit devant. Garde-la au milieu avec de tout petits mouvements du manche.', h: '#stick', s: 5, ok: f => bank(f) < 8 },
    { t: 'Sors les volets, un cran puis le deuxième. L\'avion peut alors voler lentement.', h: '#bflap', ok: f => f.flap >= f.s.flaps.length - 1, av: lent(56, 'Trop lent. Remets des gaz et pousse un peu.') },
    { t: f => `Garde ${f.s.vref} nœuds au manche, et le plan aux gaz. Deux lumières blanches et deux rouges à côté de la piste : c'est parfait.`, h: '#info', ok: f => agl(f) < 200, av: f => f.d.cas < 56 ? 'Trop lent. Remets des gaz et pousse un peu.' : f.d.cas > 85 ? 'Trop vite. Réduis un peu les gaz.' : '' },
    { t: 'Vise le début de la piste. Quand elle grandit d\'un coup, vers 20 ft, réduis tous les gaz.', h: '#thr', ok: (f, a) => agl(f) < 25 || f.onGround, av: lent(55, 'Trop lent. Remets un peu de gaz.') },
    { t: 'Tire doucement pour arrêter la descente, et attends que les roues touchent.', h: '#stick', ok: f => f.onGround, av: (f, a) => a.thr > .2 ? 'Réduis tous les gaz.' : '' },
    { t: "Garde l'axe au palonnier et appuie sur « Freins » jusqu'à l'arrêt.", h: '#bbrk', ok: fini, av: (f, a) => a.thr > .1 ? 'Gaz à zéro.' : '' }] },
  { id: 'tour', n: 'Tour de piste complet', d: 'DR400, La Rochelle. Décoller, faire le tour par la gauche et revenir se poser. 7 minutes.', p: { ...ROBIN, start: 'rwy' }, e: [
    { t: "Frein de parc desserré, plein gaz, et décolle comme dans la première leçon. Monte tout droit jusqu'à 500 ft.", h: '#thr', ok: f => agl(f) > 500, av: (f, a) => f.park && f.onGround ? 'Le frein de parc est serré.' : lent(60, 'Trop lent. Pousse un peu le manche.')(f) },
    { t: "Vent traversier : vire à gauche jusqu'au cap 180, en montant toujours. Pas plus de 20 degrés d'inclinaison.", h: '#stick', s: 2, ok: f => cap(f, 180), av: f => bank(f) > 30 ? 'Trop penché.' : lent(60, 'Trop lent. Pousse un peu.')(f) },
    { t: "Vent arrière : à 1 000 ft, vire encore à gauche jusqu'au cap 090. La piste passe sur ta gauche.", h: '#stick', s: 2, ok: f => cap(f, 90) && agl(f) > 750, av: f => agl(f) < 750 ? 'Continue à monter vers 1 000 ft.' : bank(f) > 30 ? 'Trop penché.' : '' },
    { t: 'En palier à 1 000 ft, réduis vers 65 % et laisse la vitesse revenir à 80 nœuds. Regarde à gauche : le seuil de piste arrive à ta hauteur.', h: '#thr', ok: (f, a) => { const q = seuil(f, a); return Math.abs(wrap180(q.brg - 90)) < 80 && f.d.cas < 95; }, av: f => haut(f, 1000, 250) || (f.d.cas > 95 ? 'Trop vite : réduis encore un peu.' : '') },
    { t: 'Le seuil est dépassé. Un cran de volets, et commence à descendre doucement.', h: '#bflap', ok: f => f.flap >= 1, av: f => f.d.cas > f.vfe(1) ? `Attends ${f.vfe(1)} nœuds pour sortir les volets.` : '' },
    { t: "Étape de base : quand la piste est derrière ton épaule gauche, vire à gauche jusqu'au cap 360.", h: '#stick', s: 1, ok: f => cap(f, 0, 20), av: (f, a) => seuil(f, a).d > 3800 ? 'Vire maintenant : tu t\'éloignes trop.' : bank(f) > 30 ? 'Trop penché.' : lent(60, 'Trop lent. Remets des gaz.')(f) },
    { t: 'Dernier virage : vire à gauche pour te mettre face à la piste, cap 270.', h: '#stick', s: 2, ok: f => cap(f, 270), av: f => bank(f) > 30 ? 'Trop penché : ne force pas ce virage, c\'est le plus dangereux.' : lent(60, 'Trop lent. Remets des gaz et pousse un peu.')(f) },
    { t: f => `Finale : derniers volets et ${f.s.vref} nœuds. Le début de la piste doit rester immobile dans le pare-brise.`, h: '#bflap', ok: f => agl(f) < 60 || f.onGround, av: f => f.d.cas < 56 ? 'Trop lent. Remets des gaz et pousse un peu.' : f.d.cas > 85 ? 'Trop vite. Réduis un peu.' : '' },
    { t: 'Gaz à zéro, arrondis, et attends les roues. Puis freine jusqu\'à l\'arrêt.', h: '#thr', ok: fini, av: (f, a) => a.thr > .2 && agl(f) < 20 ? 'Réduis tous les gaz.' : '' }] },
  { id: 'decrochage', n: 'Le décrochage', d: 'DR400, à 3 500 ft. Le provoquer, le sentir, en sortir. 3 minutes.', p: { ...ROBIN, start: 'air', at: 'LFBH', alt: 3500 }, e: [
    { t: 'Tu as de la hauteur, le ciel est vide. Mets les gaz à zéro.', h: '#thr', ok: (f, a) => a.thr < .05 },
    { t: "Tire doucement pour rester à la même altitude. La vitesse baisse, l'avion se cabre.", h: '#stick', ok: f => f.d.cas < f.s.vs1 + 12, av: f => vs(f) < -500 ? 'Tu descends : tire un peu plus.' : vs(f) > 500 ? 'Tu montes : tire moins.' : '' },
    { t: "Continue à tirer, sans forcer. Écoute l'alarme, sens l'avion trembler, puis le nez qui tombe : c'est le décrochage.", h: '#stick', ok: f => f.stalled || f.stall > .4, av: f => bank(f) > 20 ? 'Garde les ailes à plat au palonnier.' : f.d.cas > f.s.vs1 + 15 ? 'Tire encore.' : '' },
    { t: 'Maintenant, rends la main : pousse le manche vers l\'avant. Les ailes portent de nouveau.', h: '#stick', s: 1, ok: f => !f.stalled && f.stall < .1 && f.d.cas > f.s.vs1 + 8, av: f => f.d.pitch > 5 ? 'Pousse plus franchement.' : '' },
    { t: 'Plein gaz, ailes à plat, et remonte doucement.', h: '#thr', s: 2, ok: (f, a) => a.thr > .9 && vs(f) > 100 && bank(f) < 15, av: (f, a) => a.thr < .9 ? 'Mets plein gaz.' : f.d.cas < 60 ? 'Ne tire pas encore : laisse revenir la vitesse.' : '' },
    { t: "Retiens bien : un décrochage se soigne toujours en poussant, jamais en tirant. Stabilise-toi en palier.", h: '#info', s: 4, ok: f => Math.abs(vs(f)) < 400 && bank(f) < 10, av: f => vs(f) > 400 ? 'Tu montes : pousse un peu.' : vs(f) < -400 ? 'Tu descends : tire un peu.' : '' }] },
  { id: 'remise', n: 'Remettre les gaz', d: 'DR400, en finale à La Rochelle. Renoncer à temps est un bon réflexe. 3 minutes.', p: { ...ROBIN, start: 'f4' }, e: [
    { t: f => `Descends vers la piste comme pour te poser : volets sortis, ${f.s.vref} nœuds.`, h: '#bflap', ok: f => agl(f) < 320 && f.flap > 0, av: f => f.flap === 0 && agl(f) < 500 ? 'Sors les volets.' : lent(56, 'Trop lent. Remets des gaz.')(f) },
    { t: 'Un avion est encore sur la piste. Remets les gaz : manette à fond, tout de suite.', h: '#thr', ok: (f, a) => a.thr > .95, av: () => 'Plein gaz !' },
    { t: 'Le nez veut monter tout seul : retiens-le. Arrête la descente, puis monte doucement.', h: '#stick', s: 2, ok: f => vs(f) > 100 && f.d.cas > 56, av: f => f.d.cas < 58 ? 'Trop lent : pousse un peu.' : vs(f) < 0 ? 'Tire un peu, tu descends encore.' : '' },
    { t: 'Rentre un cran de volets, pas tout d\'un coup : l\'avion s\'enfoncerait.', h: '[data-a=flapu]', ok: f => f.flap <= 1 },
    { t: f => `Garde ${f.s.vy} nœuds. À 300 ft et en montée, rentre les derniers volets.`, h: '[data-a=flapu]', ok: f => f.flap === 0 && agl(f) > 300, av: f => f.flap === 0 && agl(f) < 200 ? 'Un peu tôt : surveille ta vitesse.' : lent(60, 'Trop lent : pousse un peu.')(f) },
    { t: 'Monte à 800 ft. Tu peux maintenant refaire un tour et te poser calmement.', h: '#info', ok: f => agl(f) > 800, av: lent(60, 'Trop lent : pousse un peu.') }] },
  { id: 'travers', n: 'Atterrir par vent de travers', d: 'DR400, La Rochelle, 14 kt qui viennent de la gauche. 4 minutes.', p: { ...ROBIN, wind: [200, 14], start: 'f4' }, e: [
    { t: "Le vent vient de la gauche et te pousse à droite. Laisse le nez pointer un peu à gauche de la piste, ailes à plat : l'avion vole en crabe, mais avance droit vers la piste.", h: '#stick', s: 6, ok: (f, a) => { const q = seuil(f, a), x = Math.abs(Math.sin((q.brg - 90) * Math.PI / 180) * q.d); return bank(f) < 10 && x < 90; }, av: (f, a) => { const q = seuil(f, a), x = Math.sin((q.brg - 90) * Math.PI / 180) * q.d; return x > 90 ? 'Tu es trop au sud : reviens un peu à droite.' : x < -90 ? 'Le vent t\'a poussé au nord : reviens un peu à gauche.' : ''; } },
    { t: 'Un seul cran de volets : avec du vent, l\'avion obéit mieux.', h: '#bflap', ok: f => f.flap === 1, av: f => f.flap > 1 ? 'Rentre un cran.' : '' },
    { t: f => `Garde ${f.s.vref + 5} nœuds, 5 de plus que d'habitude. Corrige sans arrêt, par petites touches.`, h: '#info', ok: f => agl(f) < 60, av: f => f.d.cas < 60 ? 'Trop lent. Remets des gaz.' : f.d.cas > 90 ? 'Trop vite. Réduis un peu.' : '' },
    { t: "Juste avant le sol : pousse le palonnier à droite pour mettre le nez dans l'axe, et baisse un peu l'aile gauche pour ne pas dériver. Gaz à zéro.", h: '#yaw', ok: f => f.onGround, av: f => Math.abs(wrap180(f.d.hdg - f.d.trk)) > 6 && agl(f) < 15 ? 'Encore du palonnier à droite.' : '' },
    { t: 'Ce n\'est pas fini : manche à gauche, dans le vent, et garde l\'axe au palonnier en freinant.', h: '#bbrk', ok: fini }] },
  { id: 'panne', n: 'Panne de moteur', d: 'DR400, à 3 000 ft au-dessus de La Rochelle. Planer et se poser sans moteur. 6 minutes.', p: { ...ROBIN, start: 'air', at: 'LFBH', alt: 3000, pn: [['moteur', { t: 20 }]] }, e: [
    { t: 'Vole tranquillement en palier, et repère la piste sous toi : sur la carte, ou en tournant la tête.', h: '[data-a=map]', ok: f => !f.eng[0].on || f.eng[0].fail },
    { t: "Le moteur s'arrête. Pas de panique : l'avion plane très bien. Mets-toi à 73 nœuds, sa meilleure vitesse de plané.", h: '#info', s: 4, ok: f => f.d.cas > 65 && f.d.cas < 83, av: f => f.d.cas < 65 ? 'Trop lent : pousse un peu.' : f.d.cas > 83 ? 'Trop vite : tire un peu.' : '' },
    { t: "Ne t'éloigne pas. Tourne doucement autour du terrain en descendant : 1 000 ft te font parcourir environ 3 km.", h: '#stick', ok: f => agl(f) < 1300, av: (f, a) => seuil(f, a).d > 2800 ? 'Trop loin : tourne vers le terrain.' : f.d.cas < 62 ? 'Trop lent : pousse un peu.' : bank(f) > 35 ? 'Trop penché.' : '' },
    { t: "Passe à côté de la piste vers l'est, puis reviens face à elle, cap 270. Mieux vaut trop haut que trop court.", h: '#stick', ok: f => cap(f, 270, 25) && agl(f) < 900 || f.onGround || agl(f) < 250, av: (f, a) => seuil(f, a).d > 2200 && agl(f) < 900 ? 'Tu es loin : tourne vers la piste maintenant.' : f.d.cas < 62 ? 'Trop lent : pousse un peu.' : '' },
    { t: 'La piste est assurée ? Sors les volets pour descendre plus raide. Trop court ? Garde-les rentrés.', h: '#bflap', ok: f => agl(f) < 60 || f.onGround, av: f => f.d.cas < 60 ? 'Trop lent : pousse un peu.' : '' },
    { t: "Arrondis comme d'habitude, pose-toi et freine jusqu'à l'arrêt. Un pré convient aussi.", h: '#bbrk', ok: (f, a) => f.onGround && f.d.gs < 3 }] },
  { id: 'rouler', n: 'Rouler et parler au contrôle', d: 'DR400, du parking à la piste, avec la radio. 5 minutes.', radio: 1, p: { ...ROBIN, start: 'poste', stand: 'Aviation légère 27', rw: null, wind: undefined }, e: [
    { t: 'Ouvre « Radio » et touche le premier message proposé. Le contrôle te répond.', h: '[data-a=atc]', ok: (f, a, m) => { m.l = m.l ?? a.atc.log.length; return a.atc.log.length > m.l + 1; } },
    { t: 'Ferme la radio, puis desserre le frein de parc.', h: '#bpark', ok: f => !f.park },
    { t: "Un peu de gaz pour partir, puis presque rien. Suis la ligne verte avec le palonnier, à l'allure d'un vélo.", h: '#yaw', ok: (f, a, m) => { m.p = m.p || [f.x, f.y]; return between(m.p[0], m.p[1], f.x, f.y).d > 60; }, av: (f, a) => f.d.gs > 20 ? 'Trop vite. Réduis et freine.' : '' },
    { t: "La ligne devient orange avant la piste : arrête-toi là. Le copilote demande le départ, ou fais-le toi-même dans « Radio ». Avance quand le contrôle te le dit.", h: '#hub', ok: (f, a) => !!a.flat.onRunway(f.x, f.y), av: f => f.d.gs > 20 ? 'Trop vite. Réduis et freine.' : '' },
    { t: "Le contrôle t'a donné la piste : aligne-toi, plein gaz, et décolle comme dans la première leçon.", h: '#thr', ok: f => agl(f) > 100 }] },
  { id: 'ligne', n: "Décoller en avion de ligne", d: 'A320, Nice. Poussée, rentrée du train, pilote automatique. 4 minutes.', p: { ...AIRBUS, start: 'rwy' }, e: [
    { t: 'Sors les volets de décollage : un cran.', h: '#bflap', ok: f => f.flap >= 1 },
    { t: 'Desserre le frein de parc.', h: '#bpark', ok: f => !f.park },
    { t: 'Pousse la manette à fond. Une centaine de tonnes se met en route.', h: '#thr', ok: (f, a) => a.thr > .95 },
    { t: f => `À ${f.s.vr} nœuds, tire doucement pour lever le nez vers 15 degrés.`, h: '#stick', ok: f => agl(f) > 60, av: (f, a) => f.onGround && f.d.cas > f.s.vr + 10 ? 'Maintenant, tire.' : '' },
    { t: 'Tu montes : rentre le train.', h: '#bgear', ok: f => !f.gear },
    { t: 'Ouvre « Pilote auto » et touche « Tout » : il tient la vitesse, le cap et la montée.', h: '[data-a=ap]', ok: (f, a) => a.ap.on && a.ap.athr },
    { t: f => 'Règle la vitesse sur 220 avec les boutons + et −, puis rentre les volets.', h: '#bflap', ok: f => f.flap === 0, av: (f, a) => a.ap.spd < 200 ? 'Monte d\'abord la vitesse demandée à 220 nœuds.' : f.d.cas < 180 ? 'Attends 180 nœuds avant de rentrer les volets.' : '' },
    { t: 'Dans « Pilote auto », règle l\'altitude sur 5 000 ft et laisse monter. Regarde le paysage, tu as le temps.', h: '[data-a=ap]', ok: f => f.d.alt / FT > 3000, av: (f, a) => a.ap.alt < 3500 ? 'Altitude demandée trop basse : monte-la à 5 000 ft.' : vs(f) < 300 ? 'Demande une montée : règle la vitesse verticale sur 2 000 ft/min.' : '' }] },
  { id: 'ils', n: 'Approche automatique', d: "A320, arrivée sur Nice au-dessus de la mer. L'avion suit le faisceau jusqu'à la piste. 6 minutes.", p: { ...AIRBUS, start: 'f10' }, e: [
    { t: 'Ouvre « Pilote auto » et touche « Approche ». L\'avion capture l\'axe, puis le plan de descente.', h: '[data-a=ap]', ok: (f, a) => a.ap.app },
    { t: 'Règle la vitesse sur 170 nœuds et sors deux crans de volets.', h: '#bflap', ok: f => f.flap >= 2, av: (f, a) => !a.ap.athr ? 'Touche d\'abord « Vitesse » dans « Pilote auto ».' : a.ap.spd > 185 ? 'Vitesse demandée encore trop forte.' : '' },
    { t: 'Sors le train.', h: '#bgear', ok: f => f.gear && f.gearPos > .9 },
    { t: f => `Sors tous les volets, puis règle la vitesse sur ${f.s.vref + 5} nœuds.`, h: '#bflap', ok: (f, a) => f.flap >= f.s.flaps.length - 1 && f.d.cas < f.s.vref + 22, av: (f, a) => !a.ap.athr ? 'Touche « Vitesse » dans « Pilote auto » pour que l\'avion la tienne.' : a.ap.spd > f.s.vref + 12 && f.flap >= f.s.flaps.length - 1 ? 'Baisse la vitesse demandée.' : '' },
    { t: "Arme les spoilers : ils plaqueront l'avion au sol.", h: '#bspoil', ok: f => f.armed || f.onGround },
    { t: "Ne touche plus au manche. L'avion arrondit et se pose tout seul.", ok: f => f.onGround },
    { t: 'Touche « Inverseurs », puis appuie sur « Freins » jusqu\'à l\'arrêt.', h: '#brev', ok: fini }] },
];
const $ = id => document.getElementById(id);
export class Cours {
  constructor(app) { this.a = app; this.c = null; this.fait = app.store.get('cours', {}); const e = this.e = document.createElement('div'); e.id = 'cours'; e.hidden = true; $('fly').append(e); e.onclick = v => { const b = v.target.closest('button'); if (!b) return; b.dataset.q === 'non' ? this.stop() : this.suite(); }; }
  get neuf() { return !Object.keys(this.fait).length; }
  html() { const k = COURS.find(c => !this.fait[c.id]); return `<p style="margin:0 0 10px;color:var(--dim)">Jamais piloté ? Commence ici. Chaque leçon te guide à l'écran, étape par étape.</p>${COURS.map((c, i) => `<button class="mi${c === k ? ' on' : ''}" data-co="${c.id}"><em>${this.fait[c.id] ? 'Réussie' : c === k ? 'À faire' : ''}</em>${i + 1}. ${c.n}<small>${c.d}</small></button>`).join('')}`; }
  lance(id) { const c = COURS.find(x => x.id === id); if (!c) return; this.stop(); this.c = c; this.i = -1; this.p = { ...c.p }; this.a.fly(this.p, { t: 'Leçon : ' + c.n, d: 'Leçon : ' + c.n + '.', cours: 1, p: c.p.plane }); document.body.classList.add('cours'); document.body.classList.toggle('muet', !c.radio); }
  stop() { if (this.hl) this.hl.classList.remove('vise'); this.hl = null; this.c = null; this.e.hidden = true; document.body.classList.remove('cours', 'muet'); }
  suite() { const c = this.c; if (!c) return; this.i++; this.m = {}; this.h = 0; this.r = 0; if (this.i >= c.e.length) return this.fin(); this.ecrit(); }
  ecrit() {
    const c = this.c, s = c.e[this.i], f = this.a.f, t = typeof s.t === 'function' ? s.t(f) : s.t; this.e.innerHTML = `<div><small>${c.n}, étape ${this.i + 1} sur ${c.e.length}</small><p></p><b></b></div><span><button data-q="oui">Passer</button><button data-q="non" aria-label="Quitter la leçon">Quitter</button></span>`; this.e.querySelector('p').textContent = t; this.e.hidden = false;
    if (this.hl) this.hl.classList.remove('vise'); this.hl = s.h ? document.querySelector('#fly ' + s.h) : null; if (this.hl) this.hl.classList.add('vise'); if (this.a.set.voice && !c.radio) { try { speechSynthesis.cancel(); } catch (e) { } const B = this.i && this.dur > 6 ? ['Bien. ', 'Parfait. ', 'Très bien. '][this.i % 3] : ''; this.dit(B + t); } this.dur = 0; this.der = null;
  }
  dit(t) { this.a.snd.say(t, 'fr-FR', 1.06); this.tu = performance.now() + 1500 + t.length * 65; }
  corrige(v) { // l'instructeur parle quand l'erreur dure, sans se couper ni se répéter trop vite
    const n = performance.now(); if (v !== this.der) { this.der = v; this.dn = n; return; } if (!v || n - this.dn < 1200 || n < (this.tu || 0) || v === this.dv && n - this.dvt < 12000) return; this.dv = v; this.dvt = n; if (this.a.set.voice && !this.c.radio) this.dit(v);
  }
  fin() {
    const a = this.a, c = this.c, n = COURS[COURS.indexOf(c) + 1]; this.fait[c.id] = 1; a.store.set('cours', this.fait); this.stop(); const L = `<div class="row">${n ? `<button data-co="${n.id}" class="on">Leçon suivante : ${n.n}</button>` : ''}<button data-co="re">Refaire cette leçon</button></div>`, clic = (p, autre) => e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.co; if (k) { e.stopImmediatePropagation(); a.paused = a.over = false; a.ui.pk = null; p.hidden = true; this.lance(k === 're' ? c.id : k); } else if (autre) autre(b); };
    if (a.ui.pk === 'end') { const d = document.createElement('div'); d.innerHTML = `<h3>Leçon réussie</h3>` + L; d.onclick = clic($('panel')); $('panel').append(d); return; }
    a.paused = true; const p = a.ui.panel(`<h2>Leçon réussie</h2><p>${c.n} : c'est acquis. Tu peux continuer ce vol librement, ou passer à la suite.</p>${L}<div class="row"><button data-z="go">Continuer ce vol</button><button data-z="home">Retour aux cours</button></div>`, 'cours'); p.onclick = clic(p, b => { a.ui.pk = null; p.hidden = true; a.paused = false; if (b.dataset.z === 'home') { a.ui.tab = 'aide'; a.preview(); a.ui.home(); } });
  }
  tic(dt) { // à chaque image du vol
    const a = this.a, c = this.c, f = a.f; if (!c) return; if (a.phase !== 'fly') return this.i >= 0 ? this.stop() : 0; if (!a.mission || !a.mission.cours) return this.stop(); if (!c.radio) a.atc.on = false; if (a.paused || a.rep.on || f.crashed || a.pending) return;
    if (this.i < 0) { if (!$('load').classList.contains('off')) return; return this.suite(); } const s = c.e[this.i]; if (this.f0 !== f) { this.f0 = f; if (this.i > 0) { this.i = -1; return; } } // vol recommencé
   
    this.dur = (this.dur || 0) + dt; if (s.ok(f, a, this.m)) { this.h += dt; if (this.h >= (s.s || .4)) { return this.suite(); } } else this.h = Math.max(0, this.h - dt * .5);
    if ((this.r -= dt) < 0) { this.r = .5; const b = this.e.querySelector('b'), v = s.av && s.av(f, a) || (s.s && this.h > .5 ? 'Oui, tiens comme ça.' : ''); if (b && b.textContent !== v) b.textContent = v; this.corrige(v); }
  }
}
