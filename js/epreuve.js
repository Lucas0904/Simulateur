// Missions à objectif : feu de forêt, secours en montagne, porte-avions. Un seul lot de dessin pour fumée, flammes et eau.
// mission.jeu choisit l'épreuve ; l'état tient dans this.s (du JSON simple) pour que « Rembobiner » le remette en place.
import * as THREE from '../vendor/three.module.min.js';
import { RAD, KT, clamp, lerp, smooth, scaleAt, lonToX, latToY, between, offset, wrap180 } from './geo.js';
import { fogUni } from './brume.js';
import { PorteAvions } from './porte-avions.js';

const $ = i => document.getElementById(i), km = d => d < 950 ? Math.round(d / 50) * 50 + ' m' : (d / 1000).toFixed(1).replace('.', ',') + ' km', plur = (n, s) => `${n} ${s}${n > 1 ? 's' : ''}`, hz = (a, b = 0) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
const duree = t => `${Math.floor(t / 60)} min ${String(Math.round(t % 60)).padStart(2, '0')}`;
const MAX = 260, RAYON = 44; // particules dessinées ; rayon arrosé par une gerbe (m)
// réservoir des avions qui n'en déclarent pas : Twin Otter bombardier d'eau, réservoir ventral, trois largages
const EAU = { dhc6: { l: 1500, n: 3 } };

function bouffee() { // tache douce et irrégulière, partagée par la fumée, l'eau et les flammes
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 46; i++) { const a = hz(i, 1) * 6.283, r = Math.sqrt(hz(i, 2)) * 34, R = 12 + hz(i, 3) * 18, X = 64 + Math.cos(a) * r, Y = 64 + Math.sin(a) * r, g = x.createRadialGradient(X, Y, 0, X, Y, R), k = Math.round(175 + hz(i, 4) * 80); g.addColorStop(0, `rgba(${k},${k},${k},.24)`); g.addColorStop(1, `rgba(${k},${k},${k},0)`); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; return t;
}
class Nuees { // toutes les particules en un dessin, triées de la plus lointaine à la plus proche
  constructor(app) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.A = ['pa', 'pb', 'pc'].map((n, i) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * [4, 4, 2][i]), [4, 4, 2][i]).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); this.L = []; this.app = app;
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...app.terrain.uni, ...fogUni(app.terrain.uni), map: { value: bouffee() } },
      vertexShader: `attribute vec4 pa, pb; attribute vec2 pc; uniform float uCurve; varying vec2 vU; varying vec4 vC; varying vec3 vW; varying float vF; void main(){ vU = position.xy * .5 + .5; vC = pb; vF = pc.y; vec3 w = pa.xyz; vec2 d = w.xz - cameraPosition.xz; w.y -= dot(d, d) * uCurve; vec4 v = viewMatrix * vec4(w, 1.); float c = cos(pc.x), s = sin(pc.x); v.xy += mat2(c, s, -s, c) * position.xy * vec2(1., 1. + pc.y * .5) * pa.w; vC.a *= smoothstep(pa.w * .3, pa.w * 1.4, -v.z); vW = w + vec3(0., position.y * pa.w, 0.); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `precision highp float; varying vec2 vU; varying vec4 vC; varying vec3 vW; varying float vF; uniform sampler2D map; uniform vec3 uSun, uSunC, uAmb, uFogC, uFogS; uniform float uFog;
#include <brume>
void main(){ vec4 t = texture2D(map, vU); float a = t.a * vC.a; if (a < .006) discard; vec3 L = uAmb + uSunC * max(uSun.y * .7 + .15, 0.) * (.65 + .5 * vU.y); vec3 c = mix(vC.rgb * L * t.r, vC.rgb * (1.2 + t.a), vF); vec4 b = brume(vW); gl_FragColor = vec4(mix(c, b.rgb, b.a), 1.);
#include <photo>
#include <colorspace_fragment>
 gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1. - .75 * vF)); }` })); this.m.frustumCulled = false; this.m.renderOrder = 5; this.m.visible = false; app.world.add(this.m);
  }
  debut() { this.n = 0; }
  // place en mètres autour de l'avion, rayon, couleur, opacité, rotation, feu (1 : lumineux)
  met(x, y, z, r, R, G, B, a, rot, feu = 0) { if (this.n >= MAX || a < .01) return; const q = this.L[this.n] || (this.L[this.n] = new Float64Array(11)); this.n++; const c = this.app.cam.position; q[0] = x; q[1] = y; q[2] = z; q[3] = r; q[4] = R; q[5] = G; q[6] = B; q[7] = a; q[8] = rot; q[9] = feu; q[10] = (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2; }
  fin() {
    const m = this.m, n = this.n; m.visible = n > 0; if (!n) return; const O = this.L.slice(0, n).sort((a, b) => b[10] - a[10]), [A, B, C] = this.A; for (let i = 0; i < n; i++) { const q = O[i]; A.array.set([q[0], q[1], q[2], q[3]], i * 4); B.array.set([q[4], q[5], q[6], q[7]], i * 4); C.array.set([q[8], q[9]], i * 2); } for (const a of this.A) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } m.geometry.instanceCount = n;
  }
}

export class Epreuve {
  constructor(app) { this.a = app; this.on = false; this.P = []; this.V = new THREE.Vector3(); this.W = new THREE.Vector3(); $('blarg').addEventListener('pointerdown', e => { e.preventDefault(); this.agit(); }); }
  get eau() { const f = this.a.f; return f.s.eau || EAU[f.s.id]; }
  // mise en place, appelée à la fin de app.place
  prepare(m) {
    this.on = !!(m && m.jeu) && this.a.phase === 'fly'; this.P = []; this.lache = 0; if (this.grp) this.grp.visible = false; if (this.sp) { this.sp.cache(); this.sp = null; } for (const o of this.par || []) o.visible = false; if (!this.on) { if (this.nu) this.nu.m.visible = false; $('blarg').hidden = true; return; }
    const a = this.a, f = a.f, J = this.J = m.jeu; this.nu = this.nu || new Nuees(a); this.h = new Map(); this.s = { k: J.k, t: 0, ph: 'va', n: 0 };
    if (J.pos) { const [la, lo, ft, cap, kt] = J.pos; f.placeInAir(lonToX(lo), latToY(la), ft * .3048, cap, kt, 0, 0, f.s.fixedGear ? 1 : 0); a.ap.hdg = cap; a.ap.alt = Math.round(ft / 100) * 100; a.ap.spd = kt; }
    if (J.k === 'pont') { this.sp = this.pa = this.pa || new PorteAvions(a); this.sp.pose(J, this.s); }
    if (J.k === 'feu') { const [la, lo] = J.feu, x = lonToX(lo), y = latToY(la), c = (J.axe || 0); this.s.F = Array.from({ length: J.n }, (_, i) => { const u = i - (J.n - 1) / 2, [X, Y] = offset(x, y, c, u * 75), [X2, Y2] = offset(X, Y, c + 90, (hz(i, J.n) - .5) * 70); return [X2, Y2, .75 + hz(i, 3) * .3]; }); this.s.eau = this.eau.l; this.s.pr = 130; this.sec = f.payload ?? f.s.payload; this.sec = Math.min(this.sec, 350); f.payload = this.sec + this.s.eau; }
    if (J.k === 'secours') { const L = J.lieux, q = L[Math.floor((J.graine !== undefined ? hz(J.graine, 7) : Math.random()) * L.length)]; Object.assign(this.s, { V: [lonToX(q[1]), latToY(q[0])], Z: offset(lonToX(q[1]), latToY(q[0]), 360 * hz(q[0] * 1e3), 900), sac: 3, vu: 0, best: null }); this.cree(); }
  }
  etat() { if (!this.on) return null; const t = this.a.f.time; if (!this.je || Math.abs(t - this.jt) >= 1) { this.jt = t; this.je = JSON.stringify(this.s); } return this.je; }
  remet(j) { if (!this.on || !j) return; this.s = JSON.parse(j); this.P = []; this.lache = 0; this.je = null; if (this.s.k === 'feu') this.a.f.payload = this.sec + this.s.eau; }
  sol(x, y) { return this.a.terrain.height(x, y); }
  vers(x, y) { const f = this.a.f, b = between(f.x, f.y, x, y), r = wrap180(b.brg - f.d.hdg); return { d: b.d, r, t: `${km(b.d)} ${'↑↗→↘↓↙←↖'[Math.round(((r + 360) % 360) / 45) % 8]}` }; }
  get nomB() { return this.base().name.replace(/ (Airport|Altiport|Airfield)$/, ''); }
  base() { const A = this.a.byId.get(this.J.base); return A; }

  // --- commande
  agit() { if (this.a.pl && this.a.pl.on) return this.a.pl.largue();
    if (!this.on || this.a.paused || this.a.over) return; const s = this.s, f = this.a.f, u = this.a.ui; if (this.sp) return this.sp.agit(this); if (f.onGround) return u.toast('Largage impossible au sol', 1);
    if (s.k === 'feu') { const q = this.eau, v = q.l / q.n; if (this.lache > 0) return; if (s.eau < v * .3) return u.toast(f.s.ecope ? 'Réservoir vide : va écoper sur l\'eau, entre 70 et 80 kt' : `Réservoir vide : pose-toi à ${this.nomB} pour le remplir`, 1); this.lache = Math.min(s.eau, v); this.debit = v / 1.4; s.n++; this.haut = f.d.agl; this.avant = s.F.reduce((t, q) => t + q[2], 0); this.att = 7; }
    if (s.k === 'secours' && s.sac > 0) { s.sac--; s.n++; this.P.push({ k: 2, x: f.x, y: f.y, h: f.pos.y - 2, v: [f.vel.x, f.vel.y - 1, f.vel.z], t: 0 }); u.toast('Colis largué'); }
  }
  // --- un pas de simulation
  step(dt) {
    if (!this.on) return; const a = this.a, f = a.f, s = this.s, sc = scaleAt(f.y); if (!f.onGround || s.parti) s.t += dt; if (!f.onGround) s.parti = 1;
    if (this.lache > 0) { const v = Math.min(this.lache, this.debit * dt); this.lache -= v; s.eau = Math.max(0, s.eau - v); f.payload = this.sec + s.eau; this.cum = (this.cum || 0) + v; if (this.cum > this.eau.l / this.eau.n / 26 || this.lache <= 0) { const r = () => Math.random() - .5; this.P.push({ k: 1, x: f.x + r() * 4 / sc, y: f.y + r() * 4 / sc, h: f.pos.y - 1.5, v: [f.vel.x * (.93 + r() * .1), f.vel.y - 1, f.vel.z * (.93 + r() * .1)], t: 0, l: this.cum, h0: f.d.agl }); this.cum = 0; } }
    if (this.P.length) { a.env.windAt(f.d.alt, this.W); for (const p of this.P) this.chute(p, dt, sc); this.P = this.P.filter(p => p.t >= 0); }
    if (s.k === 'feu') this.feu(dt); if (s.k === 'secours') this.secours(dt); if (this.sp) this.sp.pas(this, dt);
  }
  chute(p, dt, sc) { // l'eau freine vite dans l'air, puis tombe en pluie ; le colis descend sous parachute
    p.t += dt; const W = this.W, v = p.v, k = p.k === 1 ? 1.1 : p.t > .8 ? 1.3 : .1, g = 9.8, w = p.k === 1 ? .55 : 1; v[0] += (W.x * w - v[0]) * Math.min(1, k * dt); v[2] += (W.z * w - v[2]) * Math.min(1, k * dt); v[1] += (-g - v[1] * (p.k === 1 ? .36 : p.t > .8 ? 1 : .1)) * dt;
    p.x += v[0] * dt / sc; p.y -= v[2] * dt / sc; p.h += v[1] * dt; if (p.pose) { if (p.t > p.pose + (p.k === 1 ? 1.6 : 1e9)) p.t = -1; else v[0] = v[1] = v[2] = 0; return; }
    const h = this.sol(p.x, p.y); if (p.h > h) return; p.h = h; p.pose = p.t; v[0] = v[1] = v[2] = 0; if (p.k === 1) this.arrose(p); else this.colis(p);
  }
  arrose(p) { const s = this.s, sc = scaleAt(p.y); if (s.k !== 'feu') return; const R = RAYON + p.h0 * .12, w = p.l / 1500 * clamp(1.25 - p.h0 / 160, .12, 1) * 7; for (const q of s.F) if (q[2] > 0) { const d = Math.hypot(q[0] - p.x, q[1] - p.y) * sc; if (d < R * 2) { q[2] -= w * Math.exp(-((d / R) ** 2)); if (q[2] < .09) { q[2] = 0; q[3] = s.t; } } } }

  // --- feu de forêt
  feu(dt) {
    const a = this.a, f = a.f, s = this.s, B = this.base(), vifs = s.F.filter(q => q[2] > 0), q = this.eau;
    for (const u of vifs) u[2] = Math.min(1.15, u[2] + dt / 420); s.pr -= dt; if (s.pr < 0 && vifs.length && s.F.length < 12) { s.pr = 110; const u = vifs[Math.floor(hz(s.F.length, s.n) * vifs.length)], W = a.wx.w[0] + 180, [X, Y] = offset(u[0], u[1], W + (hz(s.F.length, 5) - .5) * 70, 85); s.F.push([X, Y, .35]); a.ui.toast('Le feu gagne du terrain sous le vent', 1); }
    if (this.att > 0 && (this.att -= dt) <= 0) { const g = this.avant - s.F.reduce((t, u) => t + u[2], 0); a.ui.toast(vifs.length === 0 ? 'Feu éteint !' : g > 1.1 ? 'Beau largage, en plein dessus !' : g > .35 ? `Touché. Encore ${plur(vifs.length, 'foyer')}` : this.haut > 130 ? 'Trop haut : l\'eau s\'est dispersée. Vise 30 à 60 m du sol' : 'À côté. Largue juste avant de passer au-dessus', g <= .35); }
    const plein = f.surEau && f.s.ecope && f.d.gs > 28 || f.onGround && f.d.gs < 2 && between(f.x, f.y, B.x, B.y).d < 4000; this.remplit = plein && s.eau < q.l; if (this.remplit) { s.eau = Math.min(q.l, s.eau + q.l / 12 * dt); f.payload = this.sec + s.eau; if (s.eau >= q.l) a.ui.toast('Réservoir plein. Repars !'); }
    f.trappes = clamp((f.trappes || 0) + (this.lache > 0 ? 3 : -1.2) * dt, 0, 1); f.ecopes = clamp((f.ecopes || 0) + (this.remplit && f.surEau ? 2 : -2) * dt, 0, 1);
    if (!vifs.length && !s.fini) { s.fini = s.t; this.bil = 4; }
    if (this.bil > 0 && (this.bil -= dt) <= 0) { const par = this.J.par || 480, mn = Math.ceil(this.J.n / 2), sc = 100 - Math.max(0, s.fini - par) / 12 - Math.max(0, s.n - mn) * 5 - Math.max(0, s.F.length - this.J.n) * 4; this.fin(sc, 'Feu éteint', [['Temps', duree(s.fini)], ['Largages', s.n], ['Foyers éteints', s.F.length]]); }
  }
  // --- secours en montagne
  secours() {
    const a = this.a, f = a.f, s = this.s; if (s.ph === 'va') { const v = this.vers(...s.V); if (v.d < 1900 && Math.abs(v.r) < 75 && f.pos.y - this.sol(...s.V) < 1100) { s.ph = 'largue'; s.vu = s.t; a.ui.toast('Alpinistes en vue : fumigène orange ! Largue le colis à côté d\'eux', 0, 6000); } } else if (s.ph === 'largue' && !s.sac && !this.P.some(p => p.k === 2 && !p.pose)) { if (s.best === null || s.best > 400) { s.ph = 'rate'; this.fin(0, 'Colis perdus', [['Meilleur largage', s.best === null ? 'aucun' : 'à ' + km(s.best)]], 1); } else this.rentre(); }
  }
  colis(p) { const s = this.s, d = between(p.x, p.y, ...s.V).d; s.best = Math.min(s.best ?? 1e9, d); if (d < 150) { this.a.ui.toast(`Colis à ${Math.round(d)} m : ils l'ont ! Pose-toi à ${this.nomB}`, 0, 6000); this.rentre(); } else this.a.ui.toast(`Colis tombé à ${km(d)}${s.sac ? '. Il t\'en reste ' + s.sac : ''}`, 1); }
  rentre() { const s = this.s, a = this.a; if (s.ph !== 'largue') return; s.ph = 'rentre'; s.fini = s.t; a.arrival(this.J.base, this.J.rw, true); }
  cree() { // alpinistes, tente et parachutes
    if (!this.grp) { const g = this.grp = new THREE.Group(), M = c => new THREE.MeshLambertMaterial({ color: c }), B = (w, h, l, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), M(c)); m.position.set(x, y, z); g.add(m); }; B(2.6, 1.4, 3.4, '#f26a1b', 4, .6, 0); for (const [x, z, c] of [[0, 0, '#d92b2b'], [1.5, 1.6, '#2167d8'], [-1.6, 1, '#f2c21b']]) { B(.5, 1.3, .35, c, x, .9, z); B(.28, .3, .28, '#e6b28f', x, 1.72, z); } this.a.world.add(g); this.par = [0, 1, 2].map(() => { const o = new THREE.Group(), v = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 6, 0, 6.3, 0, 1.4), new THREE.MeshLambertMaterial({ color: '#ff5a1f', side: THREE.DoubleSide })), c = new THREE.Mesh(new THREE.BoxGeometry(1, .9, 1), M('#e8e2d0')); v.position.y = 3.2; c.position.y = .3; o.add(v, c); o.v = v; o.visible = false; this.a.world.add(o); return o; }); }
  }

  // --- fin d'une mission : note, meilleur score, défi
  fin(sc, titre, L, rate) {
    const a = this.a, m = a.mission; if (!this.on || this.s.bilan) return; this.s.bilan = 1; this.je = null; sc = rate ? 0 : Math.round(clamp(sc - 10 * (a.rewound || 0), 5, 100)); if (!rate) { const D = a.store.get('done', {}); D[m.t] = Math.max(D[m.t] || 0, sc); a.store.set('done', D); a.defi.note(sc); }
    a.paused = true; a.ts = 1; a.ui.pk = null; const p = a.ui.panel(`<h2>${titre}</h2>${rate ? '' : `<p style="font-size:34px;color:var(--ink);margin:0 0 6px"><b>${sc}</b> <small style="font-size:16px">points sur 100</small></p>`}<dl style="display:grid;grid-template-columns:1fr auto;gap:5px 16px;margin:0">${L.map(([t, v]) => `<dt>${t}</dt><dd>${v}</dd>`).join('')}${a.rewound ? `<dt>Rembobinages</dt><dd>${a.rewound}</dd>` : ''}</dl><div class="row"><button data-z="re" class="on">Recommencer</button><button data-z="go">Continuer le vol</button><button data-z="home">Accueil</button></div>`, 'end');
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; a.ui.pk = null; p.hidden = true; a.paused = false; if (b.dataset.z === 're') a.fly(a.args, a.mission); if (b.dataset.z === 'home') { a.preview(); a.ui.home(); } };
  }
  pose(r) { // l'avion vient de s'arrêter après un atterrissage
    const s = this.s, a = this.a; if (this.sp) return; if (s.k === 'feu') { if (!s.fini) a.ui.toast(r.ap && r.ap.id === this.J.base ? 'Ravitaillement en eau : reste arrêté' : `Le plein d'eau se fait à ${this.nomB}`); return; }
    if (s.k === 'secours') { if (s.ph !== 'rentre' || !r.ap || r.ap.id !== this.J.base) return a.ui.toast(s.ph === 'rentre' ? `Le blessé t'attend à ${this.nomB}` : 'La mission n\'est pas finie : il faut larguer le colis', 1); const par = this.J.par || 420, k = 100 - Math.max(0, s.best - 30) / 6 - (s.n - 1) * 8 - Math.max(0, s.fini - par) / 12; this.fin(k * .6 + r.sc * .4, 'Mission accomplie', [['Colis tombé à', Math.round(s.best) + ' m'], ['Colis largués', s.n], ['Largage réussi en', duree(s.fini)], ['Atterrissage', r.sc + ' points']]); }
  }
  // --- affichage
  texte() { // ligne d'état en haut de l'écran
    if (!this.on || this.s.bilan) return ''; const s = this.s, f = this.a.f; if (this.sp) return this.sp.texte(this);
    if (s.k === 'feu') { const V = s.F.filter(q => q[2] > 0); if (!V.length) return 'Feu éteint'; const q = this.eau, n = Math.round(s.eau / q.l * q.n * 10) / 10 | 0; if (this.remplit) return `Remplissage : ${Math.round(s.eau / q.l * 100)} %`; if (n < 1 && !(this.lache > 0)) { const B = this.base(); if (f.s.ecope) return f.surEau ? 'Écope : garde 70 à 80 kt' : 'Réservoir vide. Écope sur la mer, volets 15, 70 à 80 kt'; return `Réservoir vide. ${this.nomB} : ${this.vers(B.x, B.y).t}`; } let b = null; for (const u of V) { const v = this.vers(u[0], u[1]); if (!b || v.d < b.d) b = v; } return `Feu : ${b.t}. ${plur(V.length, 'foyer')}, ${plur(n, 'largage')}${b.d < 1500 && !f.onGround ? `, hauteur ${Math.round(f.d.agl / 5) * 5} m` : ''}`; }
    if (s.ph === 'va') return `Zone de recherche : ${this.vers(...s.Z).t}. Cherche une fumée orange`; if (s.ph === 'largue') return `Alpinistes : ${this.vers(...s.V).t}. ${s.sac} colis`; const B = this.base(); return `${this.nomB} : ${this.vers(B.x, B.y).t}. Piste ${this.J.rw}`;
  }
  points() { // repères de la carte : [x, y, nom, couleur]
    if (!this.on) return []; const s = this.s; if (this.sp) return [[this.sp.x, this.sp.y, 'Porte-avions', '#3d5566']]; if (s.k === 'feu') { const V = s.F.filter(q => q[2] > 0); return V.length ? [[V.reduce((t, q) => t + q[0], 0) / V.length, V.reduce((t, q) => t + q[1], 0) / V.length, 'Feu', '#e8481c']] : []; } return s.ph === 'va' ? [[...s.Z, 'Recherche', '#f28a1b', 1900]] : [[...s.V, 'Alpinistes', '#f28a1b']];
  }
  alt(k, x, y) { let h = this.h.get(k); if (!h || this.a.t - h[1] > 1.5) this.h.set(k, h = [this.sol(x, y), this.a.t]); return h[0]; }
  frame() {
    if (!this.on) return; const a = this.a, f = a.f, s = this.s, N = this.nu, sc = scaleAt(f.y), t = s.t + (s.parti ? 0 : a.t), X = x => (x - f.x) * sc, Z = y => -(y - f.y) * sc; N.debut(); const wx = -Math.sin(a.wx.w[0] * RAD) * a.wx.w[1] * KT, wz = Math.cos(a.wx.w[0] * RAD) * a.wx.w[1] * KT;
    if (this.sp) this.sp.dessin(this, X, Z);
    if (s.k === 'feu') {
      let tot = 0, mx = 0, my = 0; for (let i = 0; i < s.F.length; i++) { const q = s.F[i], x = X(q[0]), z = Z(q[1]), y = this.alt(i, q[0], q[1]), v = q[2]; tot += v; mx += x * v; my += z * v;
        if (v > 0) { for (let j = 0; j < 3; j++) { const e = hz(i, j + 20), b = .75 + .25 * Math.sin(t * (7 + e * 5) + e * 40), r = (5 + 7 * v) * (.7 + e * .5); N.met(x + (j - 1) * 13 * v, y + r * .8, z + (e - .5) * 26, r * b, 1, .2 + .16 * e, .02, .7 * Math.min(1, v * 1.6), Math.sin(t * 2 + e * 9) * .25, 1); } for (let j = 0; j < 4; j++) { const u = (t / 9 + j / 4 + hz(i)) % 1; N.met(x + wx * u * 8, y + 8 + u * 75, z + wz * u * 8, (10 + 26 * u) * (.5 + v * .5), .50, .45, .40, .95 * Math.min(1, u * 5) * (1 - u) * Math.min(1, v * 2), i + j * 2 + u); } }
        else if (s.t - q[3] < 90) { const e = 1 - (s.t - q[3]) / 90; for (let j = 0; j < 2; j++) { const u = (t / 11 + j / 2 + hz(i)) % 1; N.met(x + wx * u * 9, y + 5 + u * 45, z + wz * u * 9, 8 + 20 * u, .92, .93, .94, .5 * e * Math.min(1, u * 5) * (1 - u), i + j + u); } } }
      if (tot > 0) { mx /= tot; my /= tot; const y = this.alt('c', f.x + mx / sc, f.y - my / sc), g = Math.min(1, tot / 4); for (let j = 0; j < 22; j++) { const u = (t / 70 + j / 22) % 1, e = hz(j, 9) - .5, h = 55 + 620 * Math.pow(u, .75) * (.5 + g * .5), d = u * 70; N.met(mx + wx * d + e * 50 * (1 + u), y + h, my + wz * d + (hz(j, 4) - .5) * 50 * (1 + u), 48 + 170 * u * (.6 + .4 * g), lerp(.25, .52, u), lerp(.22, .50, u), lerp(.20, .49, u), .95 * g * Math.min(1, u * 9) * (1 - u) ** .6, j * 1.7 + u * .6); } }
    }
    if (s.k === 'secours') {
      const x = X(s.V[0]), z = Z(s.V[1]), y = this.alt('v', ...s.V); this.grp.visible = true; this.grp.position.set(x, y, z); for (let j = 0; j < 14; j++) { const u = (t / 24 + j / 14) % 1; N.met(x - 6 + wx * u * 20, y + 2 + u * 95, z + wz * u * 20, 2.5 + 24 * u, 1, .36, .06, .85 * Math.min(1, u * 8) * (1 - u), j * 2 + u); }
      let i = 0; for (const o of this.par) o.visible = false; for (const p of this.P) if (p.k === 2 && i < 3) { const o = this.par[i++]; o.visible = true; o.position.set(X(p.x), p.h, Z(p.y)); o.v.scale.set(p.pose ? 1.2 : smooth(.6, 1.6, p.t) + .05, p.pose ? .15 : 1, p.pose ? 1.2 : smooth(.6, 1.6, p.t) + .05); o.v.position.y = p.pose ? .4 : 3.2; }
    }
    for (const p of this.P) if (p.k === 1) { const u = p.pose ? 1 - (p.t - p.pose) / 1.6 : 1; N.met(X(p.x), p.h + (p.pose ? 4 : 0), Z(p.y), Math.min(17, 1.6 + p.t * 5.5), .93, .96, 1, .62 * u * smooth(0, .12, p.t) * (1 - Math.min(.55, p.t * .09)), p.l + p.t, 0); }
    N.fin();
  }
  tick() { // bouton, trois images sur une
    const b = $('blarg'), v = this.on && !this.s.bilan && (this.s.k === 'feu' || this.s.k === 'secours' && this.s.ph === 'largue' || this.s.ph === 'cata') && !this.a.rep.on, g = !v && !!this.a.pl && this.a.pl.accroche && this.a.pl.l.ph !== 'pret' && !this.a.rep.on; if (this.sp) this.sp.optique(this); if (b.hidden === (v || g)) b.hidden = !(v || g); if (g && b.textContent !== 'Larguer le câble') b.textContent = 'Larguer le câble'; if (v) { const t = this.sp ? 'Catapulter' : this.s.k === 'feu' ? 'Larguer l\'eau' : 'Larguer le colis'; if (b.textContent !== t) b.textContent = t; }
  }
}
