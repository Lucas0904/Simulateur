// Avions 3D issus de FlightGear (GPL), convertis par tools/fgmodel.py : géométrie, textures et animations d'origine.
import * as THREE from '../vendor/three.module.min.js';
import { RAD, DEG, KT, FT, NM, clamp, lerp } from './geo.js';
import * as I from './instruments.js';
import { tours, admission } from './planes.js';
import { dalle } from './cabine-kit.js';
import { decoupe } from './champ.js';
import { cadence } from './cadence.js';
import { PANNEAUX, Plafonnier } from './plafonnier.js';
import { manettes } from './manettes.js';
import { moteurAtr } from './ecrans-atr.js';
import { cabineAtr } from './cabine-atr.js';

const lcd = v => Object.assign((c, w, h, S) => { c.fillStyle = '#020304'; c.fillRect(0, 0, w, h); const L = v(S), q = w / L.length; c.textBaseline = 'middle'; L.forEach(([a, b], i) => { c.fillStyle = '#9fb0bd'; c.font = `600 ${h * .3}px Menlo, monospace`; c.textAlign = 'left'; c.fillText(a, i * q + 4, h * .22); c.fillStyle = '#f2f7fb'; c.font = `600 ${Math.min(h * .8, q * (String(b).length > 4 ? .24 : .34))}px Menlo, monospace`; c.textAlign = 'right'; c.fillText(b, (i + 1) * q - q * .06, h * .56); }); }, { cle: S => [S.f && S.f.sys ? S.f.sys.niv + '/' + (S.f.sys.ecr > 0) + '/' + (S.f.sys.ecr < 22) : '', ...v(S)].join() }); // fenêtres du FCU
const a350ND = I.port((c, w, h, S) => I.nd(c, w, h, S, { terrain: 1 }), I.ndFoot);
// Calage de chaque modèle dans le repère du simulateur et place du pilote.
export const FG = {
  dr400: { url: 'assets/dr400/', off: [0, .075, 1.3], eye: [-.27, .665, .02], pitch: -11, fov: 62, gloss: /^(fuselage|wings)$/, props: dr400Props, prop: ['propeller', 'cone-propeller', 'propeller-running'], hemi: 3.2,
    lights: { nav: [[-4.38, .15, .1, 'r'], [4.38, .15, .1, 'g']], land: [[-2.28, -.23, -.36], [2.28, -.23, -.36]], k: 1 } },
  a320: { url: 'assets/a320/', off: [0, .12, 2.57], eye: [-.47, 1.523, -13.64], pitch: -13, fov: 58, gloss: /fuse-main|engine/, props: a320Props, prop: [], hemi: 6.5, noOut: true,
    lights: { nav: [[-17.75, 1.2, 3.7, 'r'], [17.75, 1.2, 3.7, 'g'], [0, 1.6, 21.2, 'w']], strobe: [[-17.75, 1.2, 3.9, 'w'], [17.75, 1.2, 3.9, 'w']], beacon: [[0, 2.35, -1, 'r'], [0, -2.05, -1, 'r']], land: [[-3.2, -1.2, -4.6], [3.2, -1.2, -4.6], [0, -2.2, -11.3]], k: 2.4 },
    screens: { 'pfd1.screen': I.airbusPFD, 'pfd2.screen': I.airbusPFD, 'ND.screen': (c, w, h, S) => I.nd(c, w, h, S), 'ND_R.screen': (c, w, h, S) => I.nd(c, w, h, S, { rose: 1 }), 'uecam.screen': I.airbusEWD, 'lecam.screen': I.airbusSD, 'mcdu1.screen': I.mcdu, 'mcdu2.screen': I.mcdu, 'iesi.screen': (c, w, h, S) => I.widePFD(c, w, h, S, 'sfd') },
    texts: S => { const a = S.ap, u = S.utc || 0, z = (v, n) => String(Math.floor(v)).padStart(n, '0'), q = String(Math.round(S.qnh || 1013)), vs = a.ver === 'VS', et = S.f.time / 60; return { 'atc-code': '7000', 'clock_hh': z(u, 2), 'clock_mm': z(u % 1 * 60, 2), 'clock_sec': z(u * 60 % 1 * 60, 2), 'ET_clock_hh': z(et / 60, 2) + ':' + z(et % 60, 2), 'spd-text': z(Math.round(a.spd), 3), 'hdg-text': z(Math.round(a.hdg), 3), 'alt-text': z(Math.round(a.alt), 5), 'vs-text': vs ? (a.vs < 0 ? '-' : '+') + z(Math.abs(a.vs) / 100, 2) : '--', 'vs-text-last-2-digits': vs ? 'oo' : '--', 'qnh-hpa-left': S.std ? 'Std' : q, 'qnh-hpa-right': S.std ? 'Std' : q, 'rmp-active.cpt': '118.700', 'rmp-standby.cpt': '121.500', 'rmp-active.fo': '121.500', 'rmp-standby.fo': '126.500' }; }, font: 'assets/a320/seg.ttf' },
  a350: { url: 'assets/a350/', off: [0, -1.056, 1.94], eye: [-.533, 1.964, -27.56], pitch: -13, fov: 57, gloss: /^(a350xwb|wings)$/, tint: { 'flightdeck-cockpit_seat': .42, 'flightdeck-overhead-knob': .5 }, props: a350Props, prop: [], hemi: 6.5, noOut: true, retro: [1, .95, .86], uni: /^flightdeck-cockpit(_2|_3)?$/, // habillages unis : sans niveaux réduits, sinon le fond bleu de la planche déborde sur les arêtes
   
    lights: { nav: [[-30.2, 2.9, 11, 'r'], [30.2, 2.9, 11, 'g'], [0, 2.1, 36, 'w']], strobe: [[-30.2, 2.9, 11.2, 'w'], [30.2, 2.9, 11.2, 'w']], beacon: [[0, 4.35, -2, 'r'], [0, -2.75, -2, 'r']], land: [[-3.6, -1.6, -8], [3.6, -1.6, -8], [0, -3, -26]], k: 3.2 },
    // six écrans de 15 pouces : coins haut gauche, haut droit, bas gauche
    quads: [
      [[-.9895, 2.6797, -30.3253], [-.6428, 2.6633, -30.4654], [-.9786, 2.4606, -30.2729], Object.assign(I.marge(I.duo(I.ois, I.mfdPerf), .022, .025), { ms: 300 })],
      [[-.6257, 2.6611, -30.4783], [-.2514, 2.6611, -30.4783], [-.6257, 2.4454, -30.4124], Object.assign(I.marge(I.duo(I.port(I.airbusPFD, I.pfdFoot), a350ND), .022, .025), { ms: 100 })],
      [[-.1867, 2.6611, -30.4783], [.1876, 2.6611, -30.4783], [-.1867, 2.4454, -30.4124], I.marge(I.duo(I.port(I.airbusEWD, I.pfdFoot), I.port(I.airbusSD, I.ndFoot)), .022, .025)],
      [[.2523, 2.6611, -30.4783], [.6266, 2.6611, -30.4783], [.2523, 2.4454, -30.4124], Object.assign(I.marge(I.duo(a350ND, I.port(I.airbusPFD, I.pfdFoot)), .022, .025), { ms: 160 })],
      [[.6436, 2.6634, -30.465], [.9903, 2.6797, -30.325], [.6327, 2.4443, -30.4126], Object.assign(I.marge(I.duo(I.mfdPerf, I.ois), .022, .025), { ms: 300 })],
      [[-.1867, 2.4263, -30.4004], [.1876, 2.4263, -30.4004], [-.1867, 2.2739, -30.2342], Object.assign(I.marge(I.duo(I.mfdFms, I.mfdPerf), .022, .025), { fms: 1, ms: 400 })],
      [[-.1117, 2.8804, -30.2627], [-.0259, 2.8804, -30.2627], [-.1117, 2.8597, -30.2584], lcd(S => [['SPD', Math.round(S.ap.spd)], ['HDG', String(Math.round(S.ap.hdg) % 360).padStart(3, '0')]]), 384],
      [[.0254, 2.8804, -30.2627], [.1117, 2.8804, -30.2627], [.0254, 2.8597, -30.2584], lcd(S => [['ALT', Math.round(S.ap.alt / 100) * 100], ['V/S', S.ap.ver === 'VS' ? (S.ap.vs < 0 ? '-' : '+') + Math.abs(Math.round(S.ap.vs / 100) * 100) : '-----']]), 384],
      ...[-.2921, .261].map(x => [[x, 2.8804, -30.2627], [x + .0311, 2.8804, -30.2627], [x, 2.8597, -30.2584], lcd(S => [['', S.std ? 'STD' : Math.round(S.qnh || 1013)]]), 96]),
    ] },
  atr72: { url: 'assets/atr72/', off: [0, -.35, .95], eye: [-.54, .75, -9.28], pitch: -14, fov: 62, gloss: /^atr72-pax$/, props: atrProps, prop: [], hemi: 4.6, noOut: true, cabine: cabineAtr, helices: [[-4.045, 1.46, -3.9, 1.965], [4.058, 1.46, -3.9, 1.965]],
    lights: { nav: [[-13.45, 1.75, .6, 'r'], [13.45, 1.75, .6, 'g'], [0, .9, 15.4, 'w']], strobe: [[-13.45, 1.75, .8, 'w'], [13.45, 1.75, .8, 'w']], beacon: [[0, 5.35, 14.2, 'r'], [0, -1.5, 1, 'r']], land: [[-1.9, -.9, -.6], [1.9, -.9, -.6], [0, -1.5, -10.4]], k: 1.8 } },
  // Rafale : extérieur seulement, la cabine reste celle de js/cockpit.js
  rafale: { url: 'assets/rafale/', ext: true, masque: i => i < 14 && i !== 11 || i > 14 && i < 32 || i === 55 || i === 57, creux: (x, y, z) => Math.abs(x) < .385 && y > .2 && y < 1.46 && z > -6.1 && z < -2.62, scale: 1.1746, off: [0, -.365, -1.05], eye: [0, 1, -3], pitch: -5, fov: 60, gloss: /^$/, tint: { escadron17: .42 }, glassC: 0x6b5a34, glassO: .34, ab: [[-.66, .48, 5.05], [.66, .48, 5.05]], props: rafaleProps, prop: [], hemi: 2,
    lights: { nav: [[-5.2, .2, 3, 'r'], [5.2, .2, 3, 'g'], [0, 3.1, 6.2, 'w']], land: [[0, -.7, -3.9]], k: 1.2 } },
};
FG.dr500 = { ...FG.dr400 };
const cache = {};
export const loadFG = (id, tick) => cache[id] || (cache[id] = new Promise(async (ok, ko) => {
  try {
    const d = FG[id], j = await (await fetch(d.url + 'model.json')).json(), names = Object.keys(j.tex); let n = 0; const step = () => tick && tick(++n / (names.length + 1));
    const bin = fetch(d.url + (j.gz ? 'model.bin.gz' : 'model.bin')).then(r => { if (!r.ok) throw new Error('modèle absent'); return j.gz ? unzip(r) : r.arrayBuffer(); }).then(b => (step(), b));
    const tex = {}; await Promise.all(names.map(k => new Promise(r => { const i = new Image(); i.onload = () => { let im = i; if (Math.min(screen.width, screen.height) < 500 && i.width > 1024) { im = document.createElement('canvas'); im.width = i.width >> 1; im.height = i.height >> 1; const x = im.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, im.width, im.height); i.onload = null; i.src = ''; } /* téléphone : quatre fois moins de mémoire */ const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (d.uni && d.uni.test(k)) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } t.needsUpdate = true; tex[k] = t; step(); r(); }; i.onerror = () => r(); i.src = d.url + k + '.webp'; })));
    if (d.font) try { const f = new FontFace('Segments', `url(${d.font})`); document.fonts.add(await f.load()); } catch (e) { }
    ok({ j, bin: await bin, tex });
  } catch (e) { delete cache[id]; ko(e); }
}));

export const oublie = id => { delete cache[id]; };
// Libère géométries, matières et textures d'un objet retiré de la scène (sans danger s'il resservait : tout est renvoyé à la carte graphique)
export const jette = g => g.traverse(o => { if (o.geometry) o.geometry.dispose(); for (const m of o.material ? [].concat(o.material) : []) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); } if (o.shadow && o.shadow.map) o.shadow.dispose(); });

// Certains serveurs décompressent déjà le fichier : on regarde les deux premiers octets.
const unzip = async r => { const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2); return h[0] === 31 && h[1] === 139 ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; };
const interp = (t, v) => { if (v <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (v <= t[i][0]) { const a = t[i - 1], b = t[i]; return b[0] === a[0] ? b[1] : a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0]); } return t[t.length - 1][1]; };
const test = (q, P) => { switch (q[0]) { case 'p': return P[q[1]] ?? 0; case 'v': return q[1]; case 'and': return q.slice(1).every(x => test(x, P)); case 'or': return q.slice(1).some(x => test(x, P)); case 'not': return !test(q[1], P); } const a = test(q[1], P), b = test(q[2], P); return q[0] === '<' ? a < b : q[0] === '>' ? a > b : q[0] === '=' ? a == b : q[0] === '!=' ? a != b : q[0] === '<=' ? a <= b : a >= b; };

export class FGAircraft {
  constructor(spec, D) {
    this.s = spec; this.D = D; this.d = FG[spec.id]; this.fg = true; this.root = new THREE.Group(); this.body = new THREE.Group(); this.body.position.set(...this.d.off); this.body.scale.setScalar(this.d.scale || 1); this.root.add(this.body); this.dyn = new Map(); this.P = {}; this.acc = {}; this.em = []; this.size = Math.max(spec.b, spec.L) * 1.15;
    this.eye = new THREE.Vector3(...this.d.eye); this.pitch0 = this.d.pitch * RAD; this.fov = this.d.fov; this.glass = []; this.night = 0; this.scr = []; this.inn = []; this.out = [];
    const blocs = [];
    for (const p of D.j.parts) {
      if ((p.name || [])[0] === 'fuel-valve-ccw') continue; // zone de clic du modèle d'origine, carré blanc sur le sélecteur
      const g = new THREE.BufferGeometry(), at = (T, o, n, s, norm) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new T(D.bin, o, n * s), s), s === 4 ? 3 : 2, 0, norm);
      g.setAttribute('position', at(Uint16Array, p.op, p.n, 4, true)); g.setAttribute('normal', at(Int8Array, p.on, p.n, 4, true)); g.setAttribute('uv', at(Float32Array, p.ou, p.n, 2, false)); g.setIndex(new THREE.BufferAttribute(new (p.w === 4 ? Uint32Array : Uint16Array)(D.bin, p.oi, p.i), 1));
      const c = p.m, glass = /window|vitre|Adjust|glass|canopy$/i.test(p.name.join()) && c[10] > .3, info = p.tex ? D.j.tex[p.tex] : null; let map = p.tex ? D.tex[p.tex] : null; const mv = (p.ops || []).some(o => o.t.startsWith('tex')); if (map && mv) { map = map.clone(); map.matrixAutoUpdate = false; map.needsUpdate = true; }
      const gl = this.d.gloss.test(p.tex || ''), m = glass
        ? new THREE.MeshStandardMaterial({ color: this.d.glassC || 0x9fb4bd, roughness: .04, metalness: 0, transparent: true, opacity: this.d.glassO || (/int/.test(p.name[0]) ? .035 : .1), depthWrite: false, envMapIntensity: 1.6 })
        : new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace).multiplyScalar((this.d.tint || {})[p.tex] || 1), map, roughness: gl ? .28 : /screw|chrome/.test((p.tex || '') + p.name) ? .35 : .74, metalness: /screw|chrome/.test((p.tex || '') + p.name) ? .75 : .03, side: p.two ? THREE.DoubleSide : THREE.FrontSide, transparent: info && info.a === 2 || c[10] > .02, opacity: 1 - (glass ? 0 : c[10]), alphaTest: info && info.a === 1 ? .5 : 0 });
      const o = new THREE.Mesh(g, m); o.castShadow = !m.transparent; o.receiveShadow = !glass; o.name = p.name.join(); o.frustumCulled = false; if (glass) { o.renderOrder = 20; this.glass.push(o); }
      // positions quantifiées : échelle et décalage dans la matrice
      o.matrixAutoUpdate = false; const base = new THREE.Matrix4().makeScale(...p.sz).setPosition(...p.lo); o.userData = { base, map }; o.matrix.copy(base); fixNormals(m, p.sz, glass ? 0 : p.in && !this.d.ext ? 1 : /^inst|^interior-inst/.test(p.tex || '') ? 1 : /^interior/.test(p.tex || '') ? 2 : 0, this.uRE || (this.uRE = { value: new THREE.Vector4(...(this.d.retro || [1, .84, .64]), 0) }));
      if (p.in && !(p.ops || []).length) blocs.push({ p, g }); const ops = (p.ops || []).filter(o => o.t !== 'mat'); if (p.name[0] === 'ParkBrk') ops.push({ t: 'rotate', p: 'controls/cockpit/park-brk-rotate', a: [0, .99, .14], c: [.0149, .6, -16.2535], f: -90, o: 0 }); if (ops.length) { const k = JSON.stringify(ops); if (!this.dyn.has(k)) this.dyn.set(k, { ops, list: [] }); this.dyn.get(k).list.push(o); }
      const draw = this.d.screens && this.d.screens[p.name[0]]; if (draw) this.screen(o, draw), this.scr[this.scr.length - 1].nom = p.name[0]; const bouts = p.in && !draw && !glass && !ops.length && !this.d.prop.includes(p.name[0]) ? decoupe(o) : [o]; (p.in ? this.inn : this.out).push(...bouts);
      if (p.em) this.em.push({ m, e: p.em }); if (this.d.prop.includes(p.name[0])) (this.props = this.props || []).push(o), o.userData.tourne = 1; this.body.add(...bouts);
    }
    for (const s of D.j.screens || []) { // écran du GPS
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 416; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const g = new THREE.BufferGeometry(), [o, w, h] = [s.o, s.w, s.h], pt = (a, b) => [0, 1, 2].map(i => o[i] + w[i] * a + h[i] * b + (i === 2 ? .0006 : 0)); g.setAttribute('position', new THREE.Float32BufferAttribute([...pt(0, 0), ...pt(1, 0), ...pt(1, 1), ...pt(0, 1)], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); this.body.add(m); this.scr.push({ cv, c: cv.getContext('2d'), t, draw: I.gpsMap, m });
    }
    for (const [a, b, e, draw, W = 1024] of this.d.quads || []) { // écrans posés sur les dalles du modèle
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), E = new THREE.Vector3(...e), n = E.clone().sub(A).cross(B.clone().sub(A)).normalize().multiplyScalar(.0012), F = B.clone().add(E).sub(A), g = new THREE.BufferGeometry().setFromPoints([E, F, B, A].map(q => q.clone().add(n))); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.frustumCulled = false; this.screen(m, draw, W, Math.round(W * A.distanceTo(E) / A.distanceTo(B))); this.body.add(m); this.inn.push(m);
    }
    this.txt = (D.j.texts || []).map(x => { // afficheurs à segments
      const cv = document.createElement('canvas'); cv.width = 192; cv.height = 40; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const h = x.s * 1.45, w = h * 4.8, V = a => new THREE.Vector3(...a), u = V(x.u), v = V(x.v), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })), n = u.clone().cross(v); m.matrixAutoUpdate = false; m.matrix.makeBasis(u, v, n).setPosition(V(x.o).addScaledVector(n, .0012).addScaledVector(u, x.al === 'right' ? -w / 2 : x.al === 'left' ? w / 2 : 0)); this.body.add(m); this.inn.push(m); return { n: x.name, al: x.al, c: cv.getContext('2d'), t, m, v: null }; });
    if (this.d.cabine && !D.ami) { const K = this.K = this.d.cabine(this.scr); this.body.add(K.root); this.inn.push(K.root); } // pièces de cabine dessinées par nous
    this.flous = (this.d.helices || []).map(([x, y, z, r]) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ map: disque(), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 })); m.position.set(x, y, z); m.name = 'disque'; m.renderOrder = 12; m.userData.tourne = 1; this.body.add(m); this.out.push(m); return m; }); // hélices lancées : disque flou
    this.man = manettes(spec.id, D, blocs);
    if (PANNEAUX[spec.id]) { this.plaf = new Plafonnier(spec.id); this.body.add(this.plaf.root); this.inn.push(this.plaf.root); if (spec.id === 'a350') for (const o of this.inn) if (/^Cube\.002,/.test(o.name) && o.material && !o.material.map) o.material.color.set(0x59626b); }
    this.ab = (this.d.ab || []).map(p => { // flammes de postcombustion : cœur clair et enveloppe orangée
      const g = new THREE.Group(); for (const [r, l, c, o] of [[.3, 4.2, 0xff6a20, .28], [.21, 2.8, 0xffb070, .32], [.12, 1.7, 0xcfe0ff, .4]]) { const q = new THREE.CylinderGeometry(.05, r, l, 20, 8, true).rotateX(Math.PI / 2).translate(0, 0, l / 2), z = q.attributes.position; q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: z.count * 3 }, (_, i) => (1 - z.getZ(i / 3 | 0) / l) ** 1.6), 3)); const m = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ color: c, vertexColors: true, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); g.add(m); } g.position.set(...p); g.visible = false; this.root.add(g); return g; });
    const T = glow(), Q = this.d.lights; this.L = {}; const C = { r: 0xff2a1a, g: 0x1cff5a, w: 0xffffff }; for (const n in Q) if (n !== 'k') this.L[n] = Q[n].map(p => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: T, color: C[p[3]] || 0xfff4dc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.position.set(p[0], p[1], p[2]); m.scale.setScalar((n === 'land' ? .7 : n === 'strobe' ? .9 : .35) * Q.k); this.root.add(m); return m; });
  }
  screen(o, draw, w = 512, h = 512) { // écran de bord : l'image d'origine laisse la place à un dessin vivant
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; o.material = dalle(t, { side: o.material.side }); o.castShadow = o.receiveShadow = false; this.scr.push({ cv, c: cv.getContext('2d'), t, draw, m: o });
  }
  update(f, S, dt, t, night) {
    if (this.plaf && this.isIn) this.plaf.update(f, night); if (this.man && this.isIn) this.man.update(f, S, dt); if (this.K && this.isIn) this.K.tick(f, S, dt, night);
    this.d.props(this.P, f, S, dt, this); const P = this.P, A = this.A || (this.A = new THREE.Matrix4()), M = this.M || (this.M = new THREE.Matrix4()), ax = this.ax || (this.ax = new THREE.Vector3()), T = this.T || (this.T = new THREE.Matrix4());
    for (const [k, g] of this.dyn) { if (this.d.noOut && (this.isIn ? this.inn : this.out).indexOf(g.list[0]) < 0) continue;
      M.identity(); let vis = true, tm = null;
      for (const o of g.ops) {
        if (o.t === 'select') { if (!test(o.q === 1 || o.q === 0 ? ['v', o.q] : o.q, P)) { vis = false; break; } continue; }
        if (o.q !== undefined && !test(o.q, P)) continue; let v = +(P[o.p] ?? 0);
        if (o.t === 'spin') { this.acc[k + o.p] = ((this.acc[k + o.p] || 0) + v * o.f * 6 * dt) % 360; v = this.acc[k + o.p]; } else if (o.t === 'textranslate' || o.t === 'texrotate') { v = o.i ? interp(o.i, v) : v + o.b; if (o.s) v = Math.floor(v / o.s + 1e-6) * o.s; if (!o.i) v *= o.f; tm = tm || new THREE.Matrix3(); if (o.t === 'textranslate') tm.translate(o.a[0] * v, o.a[1] * v); continue; } else if (o.t === 'scale') { const s = o.o.map((q, i) => q + v * o.f[i]); A.makeTranslation(...o.c).scale(ax.set(...s)).multiply(T.makeTranslation(-o.c[0], -o.c[1], -o.c[2])); M.multiply(A); continue; } else v = o.i ? interp(o.i, v) : v * o.f + o.o;
        if (o.lo !== undefined) v = Math.max(v, o.lo); if (o.hi !== undefined) v = Math.min(v, o.hi);
        ax.set(...o.a); if (o.t === 'translate') A.makeTranslation(ax.x * v, ax.y * v, ax.z * v); else { A.makeRotationAxis(ax, v * RAD); T.makeTranslation(-o.c[0], -o.c[1], -o.c[2]); A.setPosition(...o.c).multiply(T); } M.multiply(A);
      }
      for (const m of g.list) { m.visible = vis; if (vis) { m.matrix.multiplyMatrices(M, m.userData.base); m.matrixWorldNeedsUpdate = true; if (tm && m.userData.map) m.userData.map.matrix.copy(tm); } }
    }
    for (const { m, e } of this.em) { const k = e.q && !test(e.q, P) ? 0 : +(P[e.p] ?? 0); m.emissive.setRGB(...e.e).multiplyScalar(Math.min(1.2, k)); if (m.map && !m.emissiveMap) { m.emissiveMap = m.map; m.needsUpdate = true; } }
    if (this.uRE) this.uRE.value.w = night; this.flous.forEach((m, i) => { const r = P[`engines/engine[${i}]/thruster/prop_rpm`] || 0; m.visible = r > 450 && !this.isIn; m.material.opacity = clamp((r - 300) / 500, 0, 1) * .5; });
    if (this.props) { const r = P['engines/engine[0]/rpm'] || 0; for (const m of this.props) if (/running/.test(m.name)) { m.material.opacity = this.isIn ? .13 : .42; m.material.depthWrite = false; } else m.visible = r < 500; }
    for (const m of this.L.nav) m.material.opacity = lerp(.15, 1, night); for (const m of this.L.land) m.material.opacity = night; const fl = (t % 1.1) < .06 || (t % 1.1) > .16 && (t % 1.1) < .2 ? 1 : 0; for (const m of this.L.strobe || []) m.material.opacity = fl * (f.onGround ? 0 : 1); for (const m of this.L.beacon || []) m.material.opacity = (t % 1) < .12 && !(f.sys && (!f.sys.sw.balise || !f.sys.niv)) ? 1 : 0;
    for (const g of this.ab) { const k = f.eng.some(e => e.on) ? f.ab || 0 : 0; g.visible = k > .02; g.scale.set(1, 1, k * (.92 + .12 * Math.sin(t * 61) + .06 * Math.sin(t * 97))); }
    if (this.isIn && this.d.texts) this.texts(S);
    if (this.isIn) cadence(this.scr, S, lerp(1, .72, night));
  }
  texts(S) {
    const V = this.d.texts(S), mort = S.f && S.f.sys && S.f.sys.niv < 2; if (mort) for (const k in V) V[k] = ''; for (const x of this.txt) { const v = V[x.n]; if (v === undefined || v === x.v) continue; x.v = v; const c = x.c; c.clearRect(0, 0, 192, 40); c.font = '30px Segments, monospace'; c.textBaseline = 'middle'; c.textAlign = x.al; c.fillStyle = '#ffb347'; c.fillText(v, x.al === 'right' ? 190 : x.al === 'left' ? 2 : 96, 21); x.t.needsUpdate = true; }
  }
  evide(o) { // index sans les triangles qui tiennent dans le creux de la cabine, dessinée à part
    this.plein = o.geometry.index; const P = o.geometry.attributes.position, I = this.plein.array, v = new THREE.Vector3(), s = this.d.scale || 1, O = this.d.off, d = new Uint8Array(P.count), k = []; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.userData.base).multiplyScalar(s); d[i] = this.d.creux(v.x + O[0], v.y + O[1], v.z + O[2]) ? 1 : 0; }
    for (let i = 0; i < I.length; i += 3) if (!(d[I[i]] && d[I[i + 1]] && d[I[i + 2]])) k.push(I[i], I[i + 1], I[i + 2]); return new THREE.BufferAttribute(new I.constructor(k), 1);
  }
  inside(v) { if (this.isIn === v) return; this.isIn = v; if (this.d.masque) this.out.forEach((o, i) => { if (this.d.masque(i)) o.visible = !v; else if (this.glass.includes(o)) { o.material.side = v ? THREE.BackSide : THREE.FrontSide; o.material.opacity = v ? .05 : this.d.glassO; } else if (i === 11) o.geometry.setIndex(v ? this.vide || (this.vide = this.evide(o)) : (this.plein = this.plein || o.geometry.index)); }); if (this.d.noOut) { for (const o of this.inn) o.visible = v; for (const o of this.out) o.visible = !v; } for (const l of Object.values(this.L)) for (const m of l) m.visible = !v; }
}
// Les positions quantifiées imposent une échelle non uniforme : les normales, déjà bonnes, ne doivent pas la subir.
// k = 1 : gravures blanches rétroéclairées la nuit, et faible éclairage d'ambiance ; k = 2 : ambiance seule
function fixNormals(m, sz, k = 0, uRE = null) {
  const s = new THREE.Vector3(...sz);
  m.onBeforeCompile = q => {
    q.uniforms.uSz = { value: s }; q.vertexShader = 'uniform vec3 uSz;\n' + q.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal * uSz;');
    if (k) { q.uniforms.uRE = uRE; q.fragmentShader = 'uniform vec4 uRE;\n' + q.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * uRE.rgb * uRE.w * (.05${k === 1 ? ' + .5 * smoothstep(.46, .8, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)))' : ''});`); }
  };
  m.customProgramCacheKey = () => 'fg' + k;
}
let DI = null; const disque = () => { if (DI) return DI; const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 127); for (const [a, k] of [[0, 'rgba(26,28,30,.9)'], [.2, 'rgba(30,32,34,.55)'], [.85, 'rgba(34,36,38,.34)'], [.9, 'rgba(34,36,38,.34)'], [.915, 'rgba(230,190,40,.5)'], [.985, 'rgba(230,190,40,.4)'], [1, 'rgba(230,190,40,0)']]) g.addColorStop(a, k); x.fillStyle = g; x.fillRect(0, 0, 256, 256); DI = new THREE.CanvasTexture(c); DI.colorSpace = THREE.SRGBColorSpace; return DI; };
const glow = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.2, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };

const slew = (P, k, v, d) => { P[k] = P[k] === undefined ? v : P[k] + (v - P[k]) * Math.min(1, d); };
function dr400Props(P, f, S, dt, A) {
  const e = f.eng[0], on = e.on && f.fuel > 0, d = f.d, i = 'instrumentation/', rpm = tours(f.s.engines[0], e, d.tas, on, f.tr); S.rpm = rpm; slew(P, 'engines/engine[0]/rpm', rpm, dt * 6);
  P[i + 'airspeed-indicator/indicated-speed-kt'] = S.cas || 0; P[i + 'altimeter/indicated-altitude-ft'] = S.alt; P[i + 'altimeter/setting-hpa'] = S.qnh || 1013; P[i + 'attitude-indicator/indicated-pitch-deg'] = d.pitch; P[i + 'attitude-indicator/indicated-roll-deg'] = d.bank; P[i + 'heading-indicator/indicated-heading-deg'] = P[i + 'magnetic-compass/indicated-heading-deg'] = d.hdg; slew(P, i + 'vertical-speed-indicator/indicated-speed-fpm', S.vs || 0, dt * 2.2); slew(P, i + 'turn-indicator/indicated-turn-rate', clamp(-f.om.y * DEG / 3, -2, 2), dt * 5); slew(P, i + 'slip-skid-ball/indicated-slip-skid', clamp(-(d.beta || 0) / 8, -1, 1), dt * 5); P['autopilot/settings/heading-bug-deg'] = S.ap.hdg;
  const D = S.dev, n = i + 'nav/', R = S.radio, V = R && !D && R.r[0].b ? R.r[0] : null, ok = D || V && V.val; P[n + 'data-is-valid'] = P[n + 'in-range'] = ok ? 1 : 0; P[n + 'has-gs'] = D ? 1 : 0; P[n + 'to-flag'] = D || ok && V.to ? 1 : 0; P[n + 'from-flag'] = !D && ok && !V.to ? 1 : 0; P[n + 'heading-needle-deflection'] = D ? clamp(-D.loc * 4, -10, 10) : ok ? clamp(-V.ecart, -10, 10) : 0; P[n + 'gs-needle-deflection'] = D ? clamp(D.gs * 14, -10, 10) : 0; P[n + 'radials/selected-deg'] = D ? S.ils.hdg : V ? V.crs : S.ap.hdg;
  const q = clamp(f.fuel / f.s.fuel, 0, 1), aux = clamp((q - .42) / .58, 0, 1); P['consumables/fuel/tank[1]/level-lbs'] = aux * 154; P['consumables/fuel/tank[0]/level-lbs'] = P['consumables/fuel/tank[2]/level-lbs'] = clamp(q / .42, 0, 1) * 61;
  P['engines/engine/oil-temp-c'] = on ? 82 : 15; P['engines/engine[0]/oil-pressure-psi'] = on ? 62 + e.n * 14 : 0; P['engines/engine[0]/fuel-pressure-psi'] = on ? 3.4 : 0; P['engines/engine[0]/carb-temp-degc'] = f.s.engines[0].cs ? (admission(e, d.alt, on) - 20) * 3 : 8 - e.n * 6; P['engines/engine[0]/egt-degf'] = on ? 950 + e.n * 420 : 60; P['systems/electrical/sources/battery/voltage'] = on ? 14 : 12.2; P['systems/electrical/volts'] = 13;
  P['controls/flight/elevator'] = -clamp(f.sf.e, -1, 1); P['controls/flight/aileron'] = clamp(f.sf.a, -1, 1); P['controls/flight/rudder'] = clamp(f.sf.r, -1, 1); P['controls/flight/elevator-trim'] = -f.trim; P['controls/engines/engine[0]/throttle'] = f.in.thr; P['controls/engines/engine[0]/mixture'] = 1; P['controls/gear/brake-parking-pos'] = f.park ? 1 : 0; P['controls/engines/engine/magnetos-pos'] = 3; for (const k of ['controls/engines/engine/master-alt-pos', 'controls/electric/battery-switch-pos', 'controls/electric/battery-switch', 'controls/fuel/tank/boost-pump-pos', 'controls/lighting/strobe-lights-pos', 'controls/lighting/nav-lights-pos', 'controls/switches/master-avionics-pos', i + 'comm[0]/power-btn', i + 'comm[0]/serviceable', i + 'nav[0]/serviceable', i + 'nav[0]/power-btn', i + 'adf[0]/serviceable', i + 'adf[0]/power-btn', i + 'adf[0]/adf-btn']) P[k] = 1; P['controls/fuel/selected-tank-pos'] = 0;
  const fl = f.flapPos < 1 ? f.flapPos * .25 : lerp(.25, 1, f.flapPos - 1); P['surface-positions/flap-pos-norm'] = fl; P['surface-positions/elevator-pos-norm'] = -clamp(f.sf.e, -1, 1) * .75; P['surface-positions/left-aileron-pos-norm'] = clamp(f.sf.a, -1, 1) * .75; P['surface-positions/right-aileron-pos-norm'] = -clamp(f.sf.a, -1, 1) * .75; P['surface-positions/rudder-pos-norm'] = clamp(f.sf.r, -1, 1) * .75;
  for (const w of [0, 1, 2]) { P[`gear/gear[${w}]/rollspeed-ms`] = f.onGround ? d.gs : 0; P[`gear/gear[${w}]/compression-norm`] = f.onGround ? .35 : 0; }
  const a = i + 'annunciators/'; P[a + 'oil-pressure-low'] = on ? 0 : 1; P[a + 'battery-charge'] = on ? 0 : 1; P[a + 'fuel-pressure-low'] = on ? 0 : 1; P[a + 'fuel-low'] = q < .1 ? 1 : 0; P[a + 'flaps'] = f.flap > 0 ? 1 : 0; P[a + 'starter'] = 0; P['controls/lighting/warning-mode'] = 1;
  for (const k of ['adf', 'nav', 'comm[0]', 'pitot']) P['systems/electrical/outputs/' + k] = 13; P[i + 'comm[0]/frequencies/selected-mhz'] = 119.7; P[i + 'comm[0]/frequencies/standby-mhz'] = 121.5; P[i + 'nav[0]/frequencies/selected-mhz'] = D && S.ils.f ? S.ils.f : V ? V.b.f / 1000 : 109.3; P[i + 'nav[0]/frequencies/standby-mhz'] = R && R.r[1].b ? R.r[1].b.f / 1000 : 115.7; P[i + 'adf[0]/frequencies/selected-khz'] = R && R.adf.b ? R.adf.b.f : 328; P[i + 'adf[0]/right-display'] = 356; P[i + 'transponder/inputs/knob-mode'] = 5; P[i + 'transponder/inputs/digit[3]'] = 7; for (const k of [0, 1, 2]) P[i + `transponder/inputs/digit[${k}]`] = 0; P[i + 'adf[0]/indicated-bearing-deg'] = R && R.adf.ok ? (R.adf.brg - d.hdg + 720) % 360 : 90;
  for (const k of ['', '[0]', '[1]', '[2]']) P['systems/electrical/outputs/instrument-lights' + k] = A.night; P['sim/model/material/instruments/factor'] = .9; P['sim/time/utc/day-seconds'] = (S.utc || 0) * 3600;
}
function a320Props(P, f, S, dt) {
  const d = f.d, G = 'sim/multiplay/generic/float', gp = f.gearPos, mv = gp > .01 && gp < .99 ? 1 : 0; f.eng.forEach((e, i) => { const on = e.on && f.fuel > 0; P[`engines/engine[${i + 3}]/n1`] = on ? 19.5 + e.n ** .8 * 79 : Math.max(Math.min(12, d.tas * .08), 19.5 * e.r); slew(P, `engines/engine[${i}]/reverser-pos-norm`, f.reverse ? 1 : 0, dt); P[`controls/cockpit/throttle-lever[${i}]`] = f.reverse ? 0 : f.in.thr; });
  for (const i of [0, 1, 2]) { P[`gear/gear[${i}]/position-norm`] = gp; slew(P, `gear/gear[${i}]/compression-norm`, f.onGround ? .3 : 0, dt * 6); P[`gear/gear[${i}]/rollspeed-ms`] = f.onGround ? d.gs : 0; } for (const k of ['left', 'right']) slew(P, 'systems/hydraulic/gear/door-' + k, mv, dt * 1.4); slew(P, 'systems/hydraulic/gear/door-nose', gp > .05 ? 1 : 0, dt * 1.4);
  const sp = f.spoilPos, a = f.sf.a, ro = f.onGround ? 0 : 5 * Math.min(1, f.flapPos); P[G + '[1]'] = f.onGround ? clamp(f.in.yaw || 0, -1, 1) * clamp(1 - d.gs / 40, .06, 1) : 0; P[G + '[4]'] = P[G + '[5]'] = -f.sf.e * 22; P[G + '[6]'] = clamp(a * 22 + ro, -25, 25); P[G + '[7]'] = clamp(-a * 22 + ro, -25, 25); P[G + '[8]'] = f.sf.r * 22; P[G + '[9]'] = -(f.trim || 0) * 5; slew(P, G + '[11]', [0, .667, .815, .815, 1][f.flap] ?? 1, dt * .5); const n = f.flapPos, i = Math.min(3, Math.floor(n)), F = [0, .25 * (f.flapF ?? 1), .375, .5, 1]; P[G + '[12]'] = lerp(F[i], F[i + 1], n - i);
  for (const k of [1, 2, 3, 4, 5]) for (const q of ['l', 'r']) { const rl = k > 1 ? Math.max(0, (q === 'l' ? -a : a) - .15) * 25 : 0; P[`systems/fcs/spoiler-${q}${k}/final-deg`] = Math.min(50, sp * (f.onGround ? 50 : k === 1 || k === 5 ? 0 : 30) + rl); }
  const c = 'controls/cockpit/'; P[c + 'elevator-sidestick-capt'] = -clamp(f.in.pitch || 0, -1, 1); P[c + 'aileron-sidestick-capt'] = -clamp(f.in.roll || 0, -1, 1); P[c + 'elevator-sidestick-fo'] = P[c + 'aileron-sidestick-fo'] = 0; P[c + 'rudder-pedal'] = clamp(f.sf.r, -1, 1); slew(P, c + 'flaps-lever-rotate', f.flap, dt * 5); slew(P, c + 'spoilers-lever-rotate', f.spoil, dt * 5); slew(P, c + 'gear-lever', f.gear ? 2 : 1, dt * 5); slew(P, c + 'park-brk-rotate', f.park ? 1 : 0, dt * 7); { const r = P[c + 'park-brk-rotate']; P[c + 'park-brk-translate-pos'] = .04 * r * (1 - r); } P['instrumentation/ddrmi/heading'] = d.hdg;
}
function atrProps(P, f, S, dt) {
  const d = f.d, gp = f.gearPos, gd = f.onGround, c = 'controls/', e = 'surface-positions/'; f.eng.forEach((q, i) => { const m = moteurAtr(S, i); slew(P, `engines/engine[${i}]/thruster/prop_rpm`, m.np * 12, dt * 2); P[c + `engines/engine[${i}]/throttle`] = f.reverse ? 0 : f.in.thr; }); P[c + 'reverse-pitch'] = f.reverse ? 1 : 0;
  for (const i of [0, 1, 2]) { P[`gear/gear[${i}]/position-norm`] = gp; P[`gear/gear[${i}]/rollspeed-ms`] = gd ? d.gs : 0; slew(P, `gear/gear[${i}]/compression-ft`, gd ? .35 : 0, dt * 6); }
  const n = f.flapPos; P[e + 'flap-pos-norm'] = n / 2; slew(P, c + 'flight/flaps', f.flap / 2, dt * 5); P[c + 'flight/elevator'] = -clamp(f.sf.e, -1, 1); P[c + 'flight/aileron'] = clamp(f.sf.a, -1, 1); P[c + 'flight/rudder'] = clamp(f.sf.r, -1, 1); P[c + 'flight/elevator-trim'] = -(f.trim || 0); P[c + 'gear/brake-parking'] = f.park ? 1 : 0; P[c + 'gear/brake-left'] = P[c + 'gear/brake-right'] = f.in.brake || 0;
}
function a350Props(P, f, S, dt) {
  const d = f.d, G = 'sim/multiplay/generic/float', gp = f.gearPos, gd = f.onGround, c = 'controls/'; f.eng.forEach((e, i) => { const on = e.on && f.fuel > 0; P[`engines/engine[${i}]/n1`] = on ? 19.5 + e.n ** .8 * 79 : Math.max(Math.min(12, d.tas * .08), 19.5 * e.r); slew(P, `engines/engine[${i}]/reverser-pos-norm`, f.reverse ? 1 : 0, dt); P[c + `engines/engine[${i}]/throttle`] = f.reverse ? 0 : f.in.thr; slew(P, c + `engines/engine[${i}]/reverser`, f.reverse ? 1 : 0, dt * 6); });
  for (const i of [0, 1, 2]) P[`gear/gear[${i}]/position-norm`] = gp; slew(P, G + '[0]', gd ? -.6 : -1.1, dt * 6); for (const k of [9, 10]) slew(P, G + `[${k}]`, gd ? 1 : 0, dt * 6); for (const k of [1, 2]) slew(P, G + `[${k}]`, gd ? .9 : 0, dt * 6); P[G + '[8]'] = 0;
  const w = gd ? d.gs * 1.36 : 0; P[G + '[5]'] = w * 1.23; P[G + '[6]'] = P[G + '[7]'] = w; P[G + '[3]'] = f.spoilPos * (gd ? 1 : .6);
  const n = f.flapPos, i = Math.min(3, Math.floor(n)), F = [0, .29, .596, .645, 1]; P['surface-positions/flap-pos-norm'] = lerp(F[i], F[i + 1], n - i); P['surface-positions/left-aileron-pos-norm'] = clamp(f.sf.a, -1, 1); P['surface-positions/rudder-pos-norm'] = clamp(f.sf.r, -1, 1);
  P[c + 'flight/elevator'] = -clamp(f.sf.e, -1, 1); P[c + 'flight/aileron'] = clamp(f.in.roll || 0, -1, 1); P[c + 'flight/rudder'] = clamp(f.sf.r, -1, 1); slew(P, c + 'flight/flaps', F[f.flap] ?? 1, dt * 5); slew(P, c + 'flight/speedbrake-lever', f.armed ? 0 : 1 + f.spoil, dt * 5); slew(P, c + 'gear/gear-down', f.gear ? 1 : 0, dt * 5); P[c + 'gear/brake-parking'] = f.park ? 1 : 0; P[c + 'gear/brake-left'] = P[c + 'gear/brake-right'] = f.in.brake || 0; P['engines/apu/serviceable'] = 0;
}
function rafaleProps(P, f, S, dt) {
  const q = 'surface-positions/', e = -clamp(f.sf.e, -1, 1), a = clamp(f.sf.a, -1, 1); for (const i of [0, 1, 2]) { P[`gear/gear[${i}]/position-norm`] = f.gearPos; slew(P, `gear/gear[${i}]/compression-norm`, f.onGround ? .3 : 0, dt * 6); }
  P[q + 'elevator-pos-norm'] = e; P[q + 'left-aileron-pos-norm'] = a; P[q + 'right-aileron-pos-norm'] = -a; P[q + 'rudder-pos-norm'] = clamp(f.sf.r, -1, 1); P[q + 'flap-pos-norm'] = f.flapPos;
}
