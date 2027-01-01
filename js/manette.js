// Manette ou joystick : branché en Bluetooth ou en USB, axes reconnus en les bougeant, boutons au choix, vibrations.
import { clamp } from './geo.js';
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const DO = { '': 'Rien', flapd: 'Volets, un cran de plus', flapu: 'Volets, un cran de moins', gear: 'Train', spoil: 'Aérofreins', rev: 'Inverseurs', park: 'Frein de parc', frein: 'Freins (maintenir)', gazp: 'Plus de gaz (maintenir)', gazm: 'Moins de gaz (maintenir)', trimu: 'Compensateur à cabrer (maintenir)', trimd: 'Compensateur à piquer (maintenir)', pa: 'Pilote automatique, marche ou arrêt', ap: 'Panneau du pilote automatique', toga: 'Remise de gaz', vue: 'Vue suivante', face: 'Regarder devant', map: 'Carte', atc: 'Radio', check: 'Check-list', pause: 'Pause' };
const TENU = { frein: 1, gazp: 1, gazm: 1, trimu: 1, trimd: 1 };
// Disposition « standard » (Xbox, PlayStation, Nintendo) : A B X Y, LB RB LT RT, Select Start, sticks, croix
const STD = ['flapd', 'flapu', 'gear', 'vue', 'spoil', 'park', 'frein', 'rev', 'map', 'pause', 'pa', 'face', 'trimd', 'trimu', 'check', 'atc'];
const NOMS = { x: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Affichage', 'Menu', 'Stick gauche', 'Stick droit', 'Croix haut', 'Croix bas', 'Croix gauche', 'Croix droite'], p: ['Croix', 'Rond', 'Carré', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'Flèche haut', 'Flèche bas', 'Flèche gauche', 'Flèche droite'] };
const ETAPES = [['r', 'Incline le manche à droite, à fond'], ['t', 'Tire le manche vers toi, à fond'], ['l', 'Pousse le palonnier à droite (ou tourne le manche à droite)'], ['gm', 'Si tu as une manette des gaz à crans ou à glissière, mets-la au minimum, puis touche « C\'est fait »'], ['g', 'Pousse la manette des gaz à fond']];
const vide = (v, d) => Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d), douce = v => v * (.55 + .45 * v * v); // précis au centre, entier au bout

export class Manette {
  constructor(app) {
    this.a = app; this.av = []; this.cfg = null; this.id = null; this.out = { x: 0, y: 0, z: 0, br: 0, gaz: 0, abs: null }; this.choc = 0;
    addEventListener('gamepadconnected', e => this.dit(`${this.nom(e.gamepad)} : manette reconnue. Réglages dans « Pause »`));
    addEventListener('gamepaddisconnected', () => { if (!this.pad()) { document.body.classList.remove('avecmanette'); this.dit('Manette débranchée'); } });
  }
  dit(t) { if (this.a.ui && this.a.phase === 'fly') this.a.ui.toast(t); }
  pad() { let L = []; try { L = navigator.getGamepads ? [...navigator.getGamepads()] : []; } catch (e) { } return L.find(g => g && g.connected !== false && g.axes.length > 1) || null; }
  nom(g) { return (g.id || 'Manette').replace(/\(.*$/, '').replace(/Vendor.*$/i, '').trim().slice(0, 40) || 'Manette'; }
  bouton(g, i) { const n = g.mapping === 'standard' && NOMS[/playstation|dual ?(shock|sense)|054c/i.test(g.id) ? 'p' : 'x'][i]; return n || 'Bouton ' + (i + 1); }
  // axes : [numéro, sens] ; gaz en continu (manette à crans) ou à la vitesse du stick
  defaut(g) { const s = g.mapping === 'standard'; return { r: [0, 1], t: [1, 1], l: s ? [2, 1] : g.axes.length > 5 ? [5, 1] : g.axes.length > 2 ? [2, 1] : null, g: null, gv: s ? [3, -1] : null, b: s ? [...STD] : ['frein', 'flapd', 'flapu', 'gear', 'spoil', 'park', 'vue', 'pa'] }; }
  choisit(g) { if (this.id === g.id && this.cfg) return; this.id = g.id; this.cfg = { ...this.defaut(g), ...(this.a.store.get('manettes', {})[g.id] || {}) }; this.av = g.buttons.map(b => b.pressed); this.cale = null; }
  garde() { const M = this.a.store.get('manettes', {}); M[this.id] = this.cfg; this.a.store.set('manettes', M); }
  // à chaque image, en pause aussi
  tic(dt) {
    const g = this.pad(), o = this.out; o.x = o.y = o.z = o.br = o.gaz = 0; o.abs = null; if (!g) return; const neuf = this.id !== g.id; this.choisit(g); if (neuf) document.body.classList.add('avecmanette');
    const c = this.cfg, ax = q => q && g.axes[q[0]] !== undefined ? g.axes[q[0]] * q[1] : 0, a = this.a, vol = a.phase === 'fly' && !a.rep.on;
    if (this.et) this.apprend(g); else { o.x = douce(vide(ax(c.r), .07)); o.y = douce(vide(ax(c.t), .07)); o.z = douce(vide(ax(c.l), .1)); o.gaz = vide(ax(c.gv), .15); if (c.g) { const v = clamp((ax(c.g) + 1) / 2, 0, 1); if (this.cale === null || Math.abs(v - this.cale) > .015) { if (this.cale !== null) o.abs = v < .03 ? 0 : v > .97 ? 1 : v; this.cale = v; } } } // rien ne saute au branchement : les gaz suivent au premier mouvement
    g.buttons.forEach((b, i) => { const p = b.pressed || b.value > .5, k = c.b[i]; if (p && !this.av[i]) { this.dernier = i; if (this.ecran) this.liste(); else if (vol && k && !TENU[k]) this.fait(k); } this.av[i] = p; if (this.ecran || !k || !vol) return; if (k === 'frein') o.br = Math.max(o.br, b.value || +p); else if (p && k === 'gazp') o.gaz = 1; else if (p && k === 'gazm') o.gaz = -1; else if (p && (k === 'trimu' || k === 'trimd') && !a.paused && !a.f.s.fbw) a.trimBy((k === 'trimu' ? 1 : -1) * dt * .06); });
    if (vol && !a.paused) this.vibre(g, dt);
  }
  fait(k) {
    const a = this.a, t = a.act; if (a.paused && k !== 'pause') return; if (k === 'face') return a.cams.reset(); if (k === 'toga') { const b = document.querySelector('#bgo'); if (b && !b.hidden) b.click(); return; }
    if (k === 'pa') { if (a.ap.on) { a.ap.off(); a.ui.toast('Pilote automatique débrayé'); } else { a.ap.engage(); a.ui.toast('Pilote automatique engagé'); } return; }
    if (k === 'map' && !$('mapv').hidden) return $('mapv').querySelector('[data-a=mapclose]').click(); if (t[k]) t[k]();
  }
  vibre(g, dt) { // toucher des roues, décrochage, sol bosselé
    const f = this.a.f, m = g.vibrationActuator; if (!m || !m.playEffect || this.cfg.vib === false) return; this.choc -= dt; const sol = f.onGround && !this.sol && f.touch; this.sol = f.onGround; let d = 0, F = 0, w = 0; if (sol) { d = 220; F = clamp(f.touch.sink / 3, .25, 1); w = .6; } else if (this.choc > 0) return; else if (f.stall > .25 && !f.onGround) { d = 260; F = .55; w = .8; } else if (f.onGround && f.d.gs > 15) { d = 260; w = clamp(f.d.gs / 400, .05, .3); } if (!d) return; this.choc = d / 1000 * .9;
    try { const p = m.playEffect('dual-rumble', { duration: d, strongMagnitude: F, weakMagnitude: w }); if (p && p.catch) p.catch(() => { }); } catch (e) { this.cfg.vib = false; }
  }
  // ---------- écran de réglage ----------
  apprend(g) { // le premier axe qui part loin de son repos est le bon ; chaque étape attend d'abord que tout soit immobile
    const E = this.et, [k] = ETAPES[E.i], c = this.cfg, suite = v => { if (k !== 'gm') c[k] = v; if (k === 'g' && v) { c.gv = null; this.cale = null; } E.z = null; E.n = 0; E.i += k === 'gm' && !E.ok ? 2 : 1; E.passe = E.ok = 0; if (E.i >= ETAPES.length) { this.et = null; this.garde(); } this.liste(); };
    if (E.passe || E.ok) return suite(null); if (k === 'gm') return;
    if (!E.p || g.axes.some((v, i) => Math.abs(v - E.p[i]) > .04)) E.n = 0; else E.n = (E.n || 0) + 1; E.p = [...g.axes]; if (!E.z) { if (E.n > 20) E.z = [...g.axes]; return; }
    let b = -1, m = .6; g.axes.forEach((v, i) => { const d = Math.abs(v - E.z[i]); if (d > m && !ETAPES.slice(0, E.i).some(([q]) => q !== 'gm' && c[q] && c[q][0] === i)) { m = d; b = i; } }); if (b >= 0) suite([b, Math.sign(g.axes[b] - E.z[b])]);
  }
  ouvre(retour) { this.retour = retour; this.ecran = true; this.dernier = null; this.liste(); }
  ferme() { this.ecran = false; this.et = null; if (this.cfg) this.garde(); this.retour(); }
  liste() {
    const g = this.pad(), a = this.a, c = this.cfg, fin = '<button data-z="back" class="on">Retour</button>', E = this.et; let h;
    if (!g) h = `<h2>Manette ou joystick</h2><p>Allume ta manette et associe-la dans les réglages Bluetooth de l'appareil, puis reviens ici et appuie sur un de ses boutons.</p><p style="color:var(--dim)">Sur iPad et iPhone : manettes Xbox, PlayStation, Nintendo ou certifiées Apple. Les vrais joysticks marchent surtout sur ordinateur.</p><div class="row">${fin}</div>`;
    else if (E) h = `<h2>Reconnaître les axes</h2><p>Étape ${E.i + 1} sur ${ETAPES.length}</p><p style="font-size:20px;color:var(--ink)">${ETAPES[E.i][1]}.</p><p style="color:var(--dim)">Relâche ensuite, et attends la consigne suivante.</p><div class="row">${ETAPES[E.i][0] === 'gm' ? '<button data-z="ok" class="on">C\'est fait</button>' : ''}<button data-z="passe">Je n'en ai pas</button><button data-z="stop">Annuler</button></div>`;
    else { const i = this.dernier, o = Object.entries(DO); h = `<h2>${esc(this.nom(g))}</h2><p>${g.mapping === 'standard' && !c.g ? 'Stick gauche : manche. Stick droit : palonnier sur les côtés, gaz vers le haut et vers le bas.' : 'Axes reconnus.'}</p><div class="row" style="margin-top:0"><button data-z="axes">Reconnaître les axes</button><button data-z="vib" class="${c.vib === false ? '' : 'on'}">Vibrations</button><button data-z="raz">Réglages d'origine</button></div><h3>Boutons</h3><p style="color:var(--dim)">Appuie sur un bouton de la manette pour le retrouver dans la liste.</p><div class="mnl">${g.buttons.map((b, n) => `<label class="${n === i ? 'on' : ''}"><span>${this.bouton(g, n)}</span><select data-b="${n}">${o.map(([k, t]) => `<option value="${k}" ${(c.b[n] || '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`).join('')}</div><div class="row">${fin}</div>`; }
    a.ui.pk = null; const p = a.ui.panel(h, 'pause'); const s = p.querySelector('.mnl .on'); if (s) s.scrollIntoView({ block: 'nearest' });
    p.onchange = e => { const n = e.target.dataset.b; if (n !== undefined) { const B = c.b; while (B.length <= +n) B.push(''); B[+n] = e.target.value; this.garde(); } };
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; const z = b.dataset.z; if (z === 'back') { p.onchange = null; this.ferme(); } if (z === 'axes') { this.et = { i: 0 }; this.liste(); } if (z === 'passe') this.et.passe = 1; if (z === 'ok') this.et.ok = 1; if (z === 'stop') { this.et = null; this.id = null; this.choisit(g); this.liste(); } if (z === 'vib') { c.vib = c.vib === false; this.garde(); this.liste(); } if (z === 'raz') { this.cfg = this.defaut(g); this.garde(); this.liste(); } };
  }
}
