// Cours de pilotage : cinq leçons guidées pas à pas. Chaque étape montre le bon bouton et se valide toute seule.
import { FT, between } from './geo.js';
const ROBIN = { plane: 'dr400', from: 'LFBH', to: 'LFBH', wx: 'beau', wind: [275, 4], rw: '27', rwTo: '27', hour: 15, day: 172 }, AIRBUS = { plane: 'a320', from: 'LFMN', to: 'LFMN', rw: '04R', rwTo: '04L', wx: 'beau', wind: [50, 6], hour: 15, day: 172 };
const agl = f => f.d.agl / FT, vs = f => f.d.vs / FT * 60, bank = f => Math.abs(f.d.bank);
const fini = (f, a) => a.ui.pk === 'end' && !a.over;
const lent = (v, t) => f => f.d.cas < v && !f.onGround ? t : '';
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
    if (this.hl) this.hl.classList.remove('vise'); this.hl = s.h ? document.querySelector('#fly ' + s.h) : null; if (this.hl) this.hl.classList.add('vise'); if (this.a.set.voice && !c.radio) { try { speechSynthesis.cancel(); } catch (e) { } this.a.snd.say(t, 'fr-FR', 1.08); }
  }
  fin() {
    const a = this.a, c = this.c, n = COURS[COURS.indexOf(c) + 1]; this.fait[c.id] = 1; a.store.set('cours', this.fait); this.stop(); const L = `<div class="row">${n ? `<button data-co="${n.id}" class="on">Leçon suivante : ${n.n}</button>` : ''}<button data-co="re">Refaire cette leçon</button></div>`, clic = (p, autre) => e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.co; if (k) { e.stopImmediatePropagation(); a.paused = a.over = false; a.ui.pk = null; p.hidden = true; this.lance(k === 're' ? c.id : k); } else if (autre) autre(b); };
    if (a.ui.pk === 'end') { const d = document.createElement('div'); d.innerHTML = `<h3>Leçon réussie</h3>` + L; d.onclick = clic($('panel')); $('panel').append(d); return; }
    a.paused = true; const p = a.ui.panel(`<h2>Leçon réussie</h2><p>${c.n} : c'est acquis. Tu peux continuer ce vol librement, ou passer à la suite.</p>${L}<div class="row"><button data-z="go">Continuer ce vol</button><button data-z="home">Retour aux cours</button></div>`, 'cours'); p.onclick = clic(p, b => { a.ui.pk = null; p.hidden = true; a.paused = false; if (b.dataset.z === 'home') { a.ui.tab = 'aide'; a.preview(); a.ui.home(); } });
  }
  tic(dt) { // à chaque image du vol
    const a = this.a, c = this.c, f = a.f; if (!c) return; if (a.phase !== 'fly') return this.i >= 0 ? this.stop() : 0; if (!a.mission || !a.mission.cours) return this.stop(); if (!c.radio) a.atc.on = false; if (a.paused || a.rep.on || f.crashed || a.pending) return;
    if (this.i < 0) { if (!$('load').classList.contains('off')) return; return this.suite(); } const s = c.e[this.i]; if (this.f0 !== f) { this.f0 = f; if (this.i > 0) { this.i = -1; return; } } // vol recommencé
   
    if (s.ok(f, a, this.m)) { this.h += dt; if (this.h >= (s.s || .4)) { return this.suite(); } } else this.h = Math.max(0, this.h - dt * .5);
    if ((this.r -= dt) < 0) { this.r = .5; const b = this.e.querySelector('b'), v = s.av && s.av(f, a) || (s.s && this.h > .5 ? 'Oui, tiens comme ça.' : ''); if (b && b.textContent !== v) b.textContent = v; }
  }
}
