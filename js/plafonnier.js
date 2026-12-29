// Plafonnier des Airbus : boutons reliés aux circuits (systemes.js) et voyants vivants posés sur ceux du modèle.
// Philosophie Airbus : en vol normal, tous les voyants sont éteints.
import * as THREE from '../vendor/three.module.min.js';
import { RAD } from './geo.js';

const A = '#ffa62b', V = '#35e06a', B = '#4aa3ff', W = '#f4f7fa', R = '#ff3a2a';
const marche = e => e.on && e.r > .8, sol = f => f.onGround;
const F = ['FAULT', A], O = ['OFF', W], N = ['ON', B], S = ['SQUIB', W], D = ['DISCH', A];
const coupe = k => (y, w) => [0, !w[k]], pompe = (k, p, i) => (y, w, f) => [w[k] && y.p[p] < .5 && !(sol(f) && !marche(f.eng[i])), !w[k]];
const gen = i => (y, w, f) => [w.gen && !marche(f.eng[i]), !w.gen], bat = (y, w) => [0, !w.bat], ext = (y, w) => [y.extOk && !w.ext, w.ext];
const moteur = i => (y, w, f) => [(f.pn || []).some(q => q.id === 'feu' && q.k === i && !q.fini), 0];
const MASTER = [F, N, (y, w) => [0, w.apum]], START = [['AVAIL', V], N, (y, w) => [w.apum && y.apu >= 1, w.apus]], ABL = [F, N, (y, w) => [0, w.abl]], XF = [['OPEN', V], ['ON', W], (y, w) => [w.xf, w.xf]];
// un bouton : [commande, x, v, largeur, voyant haut, voyant bas, état]. x vers la droite, v vers l'arrière, en mètres dans le plan du panneau.
const G = (L, x, v, h, b) => L.map(([n, dx, dv = 0]) => ['deco:' + n, x + dx, v + dv, .0215, h, b]);
export const PANNEAUX = {
  a320: [{ c: [0, 1.72, -16.42], a: 20.6, h: (x, v) => .0046 - .0145 * v + .1265 * Math.max(0, Math.abs(x) - .1555), b: [
    ['sys:hg', -.101, .1735, .0215, F, O, pompe('hg', 'G', 0)], ['sys:hb', 0, .1765, .0215, F, O, pompe('hb', 'B', 0)], ['sys:ptu', .051, .1945, .0215, F, O, coupe('ptu')], ['sys:hj', .102, .1735, .0215, F, O, pompe('hj', 'J', 1)], ['sys:he', .1355, .1815, .0215, F, ['ON', W], (y, w) => [0, w.he]],
    [null, -.0545, .064, .032, 'V', null, null, .4], [null, .0345, .064, .032, 'V', null, null, .4], // tension des batteries
    ['sys:xf', 0, .1415, .0215, ...XF], ['sys:pg', -.117, .1065, .0215, F, O, coupe('pg')], ['sys:pg', -.0865, .1065, .0215, F, O, coupe('pg')], ['sys:pc', -.0315, .1065, .0215, F, O, coupe('pc')], ['sys:pc', .0315, .1065, .0215, F, O, coupe('pc')], ['sys:pd', .086, .1065, .0215, F, O, coupe('pd')], ['sys:pd', .117, .1065, .0215, F, O, coupe('pd')],
    ['sys:bat', -.02, .064, .0195, F, O, bat], ['sys:bat', 0, .064, .0195, F, O, bat], ['sys:gen', -.102, .0015, .0215, F, O, gen(0)], ['sys:ext', .0425, .0015, .0215, ['AVAIL', V], N, ext], ['sys:gen', .102, .0015, .0215, F, O, gen(1)],
    ['sys:abl', 0, -.115, .0215, ...ABL], ['sys:apum', 0, -.206, .0215, ...MASTER], ['sys:apus', 0, -.255, .0215, ...START],
    ['sys:irs', -.2815, .274, .0215, F, O, coupe('irs')], ['sys:irs', -.236, .274, .0215, F, O, coupe('irs')], ['sys:irs', -.191, .274, .0215, F, O, coupe('irs')], ['deco:Centrales sur batterie', -.236, .3146, .026, ['ON BATT', A], null, y => [y.irs > .9 && y.niv === 1 && y.sw.irs]],
    ...G([['ADR 1', 0], ['ADR 3', .045], ['ADR 2', .09]], -.2815, .1995, F, O), ...G([['ELAC 1', 0], ['SEC 1', .028], ['FAC 1', .0585]], -.2565, .106, F, O), ...G([['ELAC 2', 0], ['SEC 2', .029], ['SEC 3', .0615], ['FAC 2', .0905]], .1915, .0545, F, O),
    ['deco:Commercial', -.135, .07, .0215, null, O], ['deco:Galley', -.135, .039, .0215, F, O], ['deco:AC ESS FEED', .069, .056, .0215, F, ['ALTN', W]], ['deco:BUS TIE', 0, .0185, .0215, null, O], ['deco:IDG 1', -.135, .0025, .0215, F, null], ['deco:IDG 2', .136, .0025, .0215, F, null], ['deco:APU GEN', -.0425, .0015, .0215, F, O],
    ['deco:PACK 1', -.137, -.0845, .0215, F, O], ['deco:PACK 2', .1365, -.0845, .0215, F, O], ['deco:ENG 1 BLEED', -.098, -.115, .0215, F, O], ['deco:ENG 2 BLEED', .1, -.115, .0215, F, O], ['deco:RAM AIR', -.047, -.113, .0215, null, ['ON', W]], ['deco:Antigivrage voilure', -.13, -.1575, .0215, F, N], ['deco:Antigivrage moteur 1', -.0725, -.1575, .0215, F, N], ['deco:Antigivrage moteur 2', -.0395, -.1575, .0215, F, N], ['deco:Réchauffage des sondes', 0, -.1575, .0215, null, ['ON', B]], ['deco:Pressurisation', .0735, -.158, .0215, F, ['MAN', W]], ['deco:MODE SEL', 0, .1065, .0215, F, ['MAN', W]],
    ['deco:EVAC', -.257, .061, .0215, ['EVAC', R], ['ON', W]], ['deco:GEN 1 LINE', -.2565, .007, .0215, ['SMOKE', A], O], ['deco:Éolienne', -.218, .007, .0215, F, null], ['deco:GPWS TERR', -.288, -.04, .0215, F, O], ['deco:GPWS SYS', -.265, -.04, .0215, F, O], ['deco:G/S MODE', -.2375, -.04, .0215, O, null], ['deco:FLAP MODE', -.2145, -.04, .0215, O, null], ['deco:LDG FLAP 3', -.192, -.04, .0215, null, ['ON', W]],
    ['deco:Enregistreur', -.257, -.0735, .0215, null, N], ['deco:Oxygène passagers', -.225, -.118, .0215, ['SYS ON', W], null], ['deco:Oxygène équipage', -.1915, -.118, .0215, null, O], ['deco:Appel cabine', -.1915, -.1565, .0215, ['CALL', A], ['ON', W]], ['deco:Vanne soute avant', .248, .0065, .0215, F, O], ['deco:Vanne soute arrière', .2835, .0065, .0215, F, O],
    ['deco:Extincteur moteur 1', -.142, .2968, .0225, S, D], ['deco:Extincteur moteur 1', -.049, .2968, .0225, S, D], ['deco:Extincteur moteur 2', .0495, .2968, .0225, S, D], ['deco:Extincteur moteur 2', .143, .2968, .0225, S, D], ['deco:Extincteur APU', -.0203, .2525, .0225, S, D]],
    z: [['sys:balise', -.101, -.206], ['sys:irs', -.281, .237], ['sys:irs', -.236, .237], ['sys:irs', -.19, .237]] },
    { c: [0, .63, -16.45], a: 180, h: (x, v) => -.0334 + .16 * v, b: [[null, -.0315, .0105, .019, ['FIRE', R], F, moteur(0)], [null, .031, .0105, .019, ['FIRE', R], F, moteur(1)]], z: [['sys:mode', 0, .01, .016]] }],
  // A350 : le modèle n'a ni gravures ni panneau central. Lettrage et panneau (hydraulique, carburant, électricité) dessinés ici, en disposition simplifiée.
  a350: [{ c: [0, 3.27, -30.05], a: 20, h: (x, v) => v > .055 ? -.0495 - .1056 * v : -.043 - .104 * v, b: [
    ['sys:apum', .0207, -.0366, .0182, ...MASTER], ['sys:apus', .0207, -.0867, .0182, ...START], ['sys:abl', -.0156, .075, .0188, ...ABL],
    ['deco:Antigivrage voilure', -.1503, .0093, .0188, F, N], ['deco:Antigivrage', -.1173, .0147, .0188, F, O], ['deco:Antigivrage moteur 1', -.0837, .0096, .0188, F, N], ['deco:Antigivrage moteur 2', -.0618, .0096, .0188, F, N], ['deco:Réchauffage des sondes', -.0156, .0096, .0188, null, N],
    ['deco:ENG 1 BLEED', -.1068, .075, .0188, F, O], ['deco:ENG 2 BLEED', .1026, .075, .0188, F, O], ['deco:PACK 1', -.137, .111, .0188, F, O], ['deco:PACK 2', .143, .111, .0188, F, O]],
    z: [['sys:balise', -.106, -.037]],
    p: [{ x: .176, v0: -.105, v1: .054, t: [['ANTI ICE', -.1, .031, 1], ['WING', -.1503, .0225], ['ENG 1', -.0845, .0225], ['ENG 2', -.061, .0225], ['PROBE HEAT', -.0156, .0225], ['CABIN PRESS', .098, .031, 1], ['EXT LT', -.1, -.0165, 1], ['STROBE', -.15, -.0225], ['BEACON', -.106, -.0225], ['NAV', -.06, -.0225], ['LOGO', -.0155, -.0225], ['WING', -.15, -.069], ['LDG', -.106, -.069], ['NOSE', -.06, -.069], ['APU', .0207, -.0135, 1], ['MASTER SW', .0207, -.0235], ['START', .0207, -.0735]] }, { x: .176, v0: .0565, v1: .13, t: [['AIR', 0, .121, 1], ['PACK 1', -.137, .1245], ['PACK 2', .143, .1245], ['ENG 1 BLEED', -.1068, .0615], ['APU BLEED', -.0156, .0615], ['ENG 2 BLEED', .1026, .0615]] }] },
    { c: [0, 3.56, -29.5], a: 27, h: (x, v) => -.0251 + .0176 * v, b: [
      ['sys:hg', -.11, -.147, .0188, F, O, pompe('hg', 'G', 0)], ['sys:hj', .11, -.147, .0188, F, O, pompe('hj', 'J', 1)], ...[-.036, 0, .036].map(x => ['sys:irs', x, -.147, .0188, F, O, coupe('irs')]),
      ['sys:pg', -.137, -.206, .0188, F, O, coupe('pg')], ['sys:pg', -.105, -.206, .0188, F, O, coupe('pg')], ['sys:pc', -.052, -.206, .0188, F, O, coupe('pc')], ['sys:xf', 0, -.206, .0188, ...XF], ['sys:pc', .052, -.206, .0188, F, O, coupe('pc')], ['sys:pd', .105, -.206, .0188, F, O, coupe('pd')], ['sys:pd', .137, -.206, .0188, F, O, coupe('pd')],
      ...[-.054, -.018, .018, .054].map(x => ['sys:bat', x, -.262, .0188, F, O, bat]), ...[-.137, -.105].map(x => ['sys:gen', x, -.3, .0188, F, O, gen(0)]), ...[.105, .137].map(x => ['sys:gen', x, -.3, .0188, F, O, gen(1)]), ...[-.018, .018].map(x => ['sys:ext', x, -.3, .0188, ['AVAIL', V], N, ext])],
      p: { x: .176, v0: -.327, v1: -.1, f: 1, t: [['HYD', -.158, -.1125, 1], ['ADIRS', 0, -.1125, 1], ['HYD', .158, -.1125, 1], ['GREEN PUMPS', -.11, -.133], ['YELLOW PUMPS', .11, -.133], ['IR 1', -.036, -.133], ['IR 3', 0, -.133], ['IR 2', .036, -.133],
        ['FUEL', -.16, -.172, 1], ['L MAIN', -.137, -.192], ['L STBY', -.105, -.192], ['CTR L', -.052, -.192], ['CROSSFEED', 0, -.192], ['CTR R', .052, -.192], ['R STBY', .105, -.192], ['R MAIN', .137, -.192],
        ['ELEC', -.16, -.232, 1], ['BAT 1', -.054, -.248], ['EMER 1', -.018, -.248], ['EMER 2', .018, -.248], ['BAT 2', .054, -.248], ['GEN 1A', -.137, -.286], ['GEN 1B', -.105, -.286], ['EXT 1', -.018, -.286], ['EXT 2', .018, -.286], ['GEN 2A', .105, -.286], ['GEN 2B', .137, -.286]],
        l: [[-.17, -.163, .17, -.163], [-.17, -.223, .17, -.223]], g: [[-.137, -.182, .137, -.182], [-.137, -.182, -.137, -.188], [-.105, -.182, -.105, -.188], [-.052, -.182, -.052, -.188], [0, -.182, 0, -.188], [.052, -.182, .052, -.188], [.105, -.182, .105, -.188], [.137, -.182, .137, -.188]] } },
    { c: [0, 2.27, -29.85], a: 180, h: () => -.04, b: [], z: [['sys:mode', 0, .04, .016]] }],
};
const C = 128;
export class Plafonnier {
  constructor(id) {
    this.root = new THREE.Group(); this.zones = []; this.B = []; const pos = [], uv = [], idx = [], u = new THREE.Vector3(1, 0, 0), P = PANNEAUX[id], N = P.reduce((n, p) => n + p.b.length, 0), col = 8, lig = Math.ceil(N / col), cv = document.createElement('canvas'); cv.width = C * col; cv.height = C * lig; this.c = cv.getContext('2d');
    for (const p of P) {
      const v = new THREE.Vector3(0, Math.sin(p.a * RAD), Math.cos(p.a * RAD)), n = u.clone().cross(v), pt = (x, y, e = .0007) => new THREE.Vector3(...p.c).addScaledVector(u, x).addScaledVector(v, y).addScaledVector(n, p.h(x, y) + e);
      for (const [a, x, y, l, h, b, f, r = 1] of p.b) {
        const k = this.B.length, i = k % col, j = k / col | 0, d = l / 2; this.B.push({ h, b, f, k: null, x: i * C, y: j * C }); for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(...pt(x + s * d, y + t * d * r).toArray()); uv.push((i + .5 + s * .49) / col, 1 - (j + .5 - t * .49) / lig); } idx.push(4 * k, 4 * k + 1, 4 * k + 2, 4 * k, 4 * k + 2, 4 * k + 3);
        if (a) this.zones.push({ p: pt(x, y), r: l * .5, a });
      }
      for (const [a, x, y, r = .011] of p.z || []) this.zones.push({ p: pt(x, y), r, a });
      for (const q of [p.p || []].flat()) this.root.add(this.plaque(q, pt));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const t = this.t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); m.frustumCulled = false; m.renderOrder = 2; this.root.add(m);
  }
  plaque(p, pt) { // lettrage du panneau ; f : panneau entier, sinon lettres seules
    const E = 3600, L = p.x * 2, H = p.v1 - p.v0, cv = document.createElement('canvas'); cv.width = Math.round(L * E); cv.height = Math.round(H * E); const c = cv.getContext('2d'), X = x => (x + p.x) * E, Y = v => (p.v1 - v) * E;
    if (p.f) { c.fillStyle = '#6b747d'; c.fillRect(0, 0, cv.width, cv.height); c.strokeStyle = '#3c4349'; c.lineWidth = 5; c.strokeRect(3, 3, cv.width - 6, cv.height - 6); } c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const [k, w, q] of [['l', 3, '#e9eef2'], ['g', 5, '#35c25c']]) { c.strokeStyle = q; c.lineWidth = w; for (const [a, b, d, e] of p[k] || []) { c.beginPath(); c.moveTo(X(a), Y(b)); c.lineTo(X(d), Y(e)); c.stroke(); } }
    c.fillStyle = '#f4f7fa'; for (const [t, x, v, g] of p.t) { c.font = `${g ? 700 : 600} ${g ? 21 : 14}px Arial`; c.fillText(t, X(x), Y(v)); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const g = new THREE.BufferGeometry().setFromPoints([pt(-p.x, p.v0, .0002), pt(p.x, p.v0, .0002), pt(p.x, p.v1, .0002), pt(-p.x, p.v1, .0002)]); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0, transparent: !p.f, depthWrite: !!p.f, roughness: .8 })); m.frustumCulled = false; m.renderOrder = 1; (this.pl = this.pl || []).push(m.material); return m;
  }
  update(f, nuit) {
    if (this.pl) for (const m of this.pl) m.emissiveIntensity = nuit * .35; if (!f.sys) return; const T = performance.now(); if (T - (this.T || 0) < 150) return; this.T = T; const y = f.sys, w = y.sw; const c = this.c; let maj = false;
    for (const b of this.B) { if (b.h === 'V') { const v = (y.v || (w.bat ? 0 : 25.8)).toFixed(1); if (v !== b.k) { b.k = v; c.fillStyle = '#020304'; c.fillRect(b.x, b.y, C, C); c.save(); c.translate(b.x + C / 2, b.y + C / 2); c.scale(1, 2.5); c.fillStyle = V; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '600 44px Segments, Menlo, monospace'; c.fillText(v, 0, 1); c.restore(); maj = true; } continue; }
      const e = b.f ? b.f(y, w, f) : [0, 0], el = y.niv > 0 || b.h && b.h[0] === 'AVAIL' && w.ext + (y.extOk || 0) > 0, k = el ? (e[0] ? 1 : 0) + (e[1] ? 2 : 0) : 0; if (k === b.k) continue; b.k = k; this.dessine(b, k); maj = true; }
    if (maj) this.t.needsUpdate = true;
  }
  dessine(b, k) {
    const c = this.c, { x, y } = b; c.fillStyle = '#0d0f11'; c.fillRect(x, y, C, C); c.strokeStyle = '#1d2124'; c.lineWidth = 3; c.strokeRect(x + 5, y + 5, C - 10, C - 10); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const [q, on, dy] of [[b.h, k & 1, .33], [b.b, k & 2, .69]]) { if (!q) continue; c.fillStyle = c.strokeStyle = on ? q[1] : '#1c1f22'; let t = 36; c.font = `700 ${t}px Arial`; const l = c.measureText(q[0]).width; if (l > C * .8) c.font = `700 ${Math.floor(t * C * .8 / l)}px Arial`; c.fillText(q[0], x + C / 2, y + C * dy + 2); if (q === b.b) { c.lineWidth = 3; c.strokeRect(x + C * .14, y + C * .52, C * .72, C * .34); } }
  }
}
