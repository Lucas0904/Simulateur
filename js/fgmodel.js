// Avions 3D issus de FlightGear (GPL), convertis par tools/fgmodel.py : géométrie, textures et animations d'origine.
import * as THREE from '../vendor/three.module.min.js';
import { RAD, DEG, KT, FT, NM, clamp, lerp } from './geo.js';
import * as I from './instruments.js';

// Calage de chaque modèle dans le repère du simulateur et place du pilote.
export const FG = {
  dr400: { url: 'assets/dr400/', off: [0, .075, 1.3], eye: [-.27, .665, .02], pitch: -11, fov: 62, gloss: /^(fuselage|wings)$/, props: dr400Props, prop: ['propeller', 'cone-propeller', 'propeller-running'] },
};
const cache = {};
export const loadFG = (id, tick) => cache[id] || (cache[id] = new Promise(async (ok, ko) => {
  try {
    const d = FG[id], j = await (await fetch(d.url + 'model.json')).json(), names = Object.keys(j.tex); let n = 0; const step = () => tick && tick(++n / (names.length + 1));
    const bin = fetch(d.url + 'model.bin').then(r => { if (!r.ok) throw new Error('modèle absent'); return r.arrayBuffer(); }).then(b => (step(), b));
    const tex = {}; await Promise.all(names.map(k => new Promise(r => { const i = new Image(); i.onload = () => { const t = new THREE.Texture(i); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; tex[k] = t; step(); r(); }; i.onerror = () => r(); i.src = d.url + k + '.webp'; })));
    ok({ j, bin: await bin, tex });
  } catch (e) { delete cache[id]; ko(e); }
}));

const interp = (t, v) => { if (v <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (v <= t[i][0]) { const a = t[i - 1], b = t[i]; return b[0] === a[0] ? b[1] : a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0]); } return t[t.length - 1][1]; };
const test = (q, P) => { switch (q[0]) { case 'p': return P[q[1]] ?? 0; case 'v': return q[1]; case 'and': return q.slice(1).every(x => test(x, P)); case 'or': return q.slice(1).some(x => test(x, P)); case 'not': return !test(q[1], P); } const a = test(q[1], P), b = test(q[2], P); return q[0] === '<' ? a < b : q[0] === '>' ? a > b : q[0] === '=' ? a == b : q[0] === '!=' ? a != b : q[0] === '<=' ? a <= b : a >= b; };

export class FGAircraft {
  constructor(spec, D) {
    this.s = spec; this.d = FG[spec.id]; this.fg = true; this.root = new THREE.Group(); this.body = new THREE.Group(); this.body.position.set(...this.d.off); this.root.add(this.body); this.dyn = new Map(); this.P = {}; this.acc = {}; this.em = []; this.size = Math.max(spec.b, spec.L) * 1.15;
    this.eye = new THREE.Vector3(...this.d.eye); this.pitch0 = this.d.pitch * RAD; this.fov = this.d.fov; this.glass = []; this.night = 0;
    for (const p of D.j.parts) {
      const g = new THREE.BufferGeometry(), at = (T, o, n, s, norm) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new T(D.bin, o, n * s), s), s === 4 ? 3 : 2, 0, norm);
      g.setAttribute('position', at(Uint16Array, p.op, p.n, 4, true)); g.setAttribute('normal', at(Int8Array, p.on, p.n, 4, true)); g.setAttribute('uv', at(Float32Array, p.ou, p.n, 2, false)); g.setIndex(new THREE.BufferAttribute(new (p.w === 4 ? Uint32Array : Uint16Array)(D.bin, p.oi, p.i), 1));
      const c = p.m, glass = /window|vitre|Adjust|glass/i.test(p.name.join()) && c[10] > .3, info = p.tex ? D.j.tex[p.tex] : null; let map = p.tex ? D.tex[p.tex] : null; const mv = (p.ops || []).some(o => o.t.startsWith('tex')); if (map && mv) { map = map.clone(); map.matrixAutoUpdate = false; map.needsUpdate = true; }
      const gl = this.d.gloss.test(p.tex || ''), m = glass
        ? new THREE.MeshStandardMaterial({ color: 0x9fb4bd, roughness: .04, metalness: 0, transparent: true, opacity: /int/.test(p.name[0]) ? .035 : .1, depthWrite: false, envMapIntensity: 1.6 })
        : new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace), map, roughness: gl ? .28 : /screw|chrome/.test((p.tex || '') + p.name) ? .35 : .74, metalness: /screw|chrome/.test((p.tex || '') + p.name) ? .75 : .03, side: p.two ? THREE.DoubleSide : THREE.FrontSide, transparent: info && info.a === 2 || c[10] > .02, opacity: 1 - (glass ? 0 : c[10]), alphaTest: info && info.a === 1 ? .5 : 0 });
      const o = new THREE.Mesh(g, m); o.castShadow = !m.transparent; o.receiveShadow = !glass; o.name = p.name.join(); o.frustumCulled = false; if (glass) { o.renderOrder = 20; this.glass.push(o); }
      // positions quantifiées : échelle et décalage dans la matrice
      o.matrixAutoUpdate = false; const base = new THREE.Matrix4().makeScale(...p.sz).setPosition(...p.lo); o.userData = { base, map }; o.matrix.copy(base); fixNormals(m, p.sz);
      const ops = (p.ops || []).filter(o => o.t !== 'mat'); if (ops.length) { const k = JSON.stringify(ops); if (!this.dyn.has(k)) this.dyn.set(k, { ops, list: [] }); this.dyn.get(k).list.push(o); }
      if (p.em) this.em.push({ m, e: p.em }); if (this.d.prop.includes(p.name[0])) (this.props = this.props || []).push(o); this.body.add(o);
    }
    for (const s of D.j.screens || []) { // écran du GPS
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 416; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const g = new THREE.BufferGeometry(), [o, w, h] = [s.o, s.w, s.h], pt = (a, b) => [0, 1, 2].map(i => o[i] + w[i] * a + h[i] * b + (i === 2 ? .0006 : 0)); g.setAttribute('position', new THREE.Float32BufferAttribute([...pt(0, 0), ...pt(1, 0), ...pt(1, 1), ...pt(0, 1)], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); this.body.add(m); this.scr = { cv, c: cv.getContext('2d'), t, k: 0 };
    }
    const T = glow(); this.L = {}; const add = (n, p, c, s) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: T, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.position.set(...p); m.scale.setScalar(s); this.root.add(m); (this.L[n] = this.L[n] || []).push(m); };
    add('nav', [-4.38, .15, .1], 0xff2a1a, .35); add('nav', [4.38, .15, .1], 0x1cff5a, .35); add('land', [-2.28, -.23, -.36], 0xfff4dc, .7); add('land', [2.28, -.23, -.36], 0xfff4dc, .7);
  }
  update(f, S, dt, t, night) {
    this.d.props(this.P, f, S, dt, this); const P = this.P, A = this.A || (this.A = new THREE.Matrix4()), M = this.M || (this.M = new THREE.Matrix4()), ax = this.ax || (this.ax = new THREE.Vector3()), T = this.T || (this.T = new THREE.Matrix4());
    for (const [k, g] of this.dyn) {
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
    if (this.props) { const r = P['engines/engine[0]/rpm'] || 0; for (const m of this.props) if (/running/.test(m.name)) { m.material.opacity = this.isIn ? .13 : .42; m.material.depthWrite = false; } else m.visible = r < 500; }
    for (const m of this.L.nav) m.material.opacity = lerp(.15, 1, night); for (const m of this.L.land) m.material.opacity = lerp(0, 1, night);
    if (this.scr && this.isIn && this.scr.k++ % 12 === 0) { const s = this.scr, c = s.c; c.save(); I.gpsMap(c, 512, 416, S); c.restore(); s.t.needsUpdate = true; }
  }
  inside(v) { this.isIn = v; for (const l of Object.values(this.L)) for (const m of l) m.visible = !v; }
}
// Les positions quantifiées imposent une échelle non uniforme : les normales, déjà bonnes, ne doivent pas la subir.
function fixNormals(m, sz) { const s = new THREE.Vector3(...sz); m.onBeforeCompile = q => { q.uniforms.uSz = { value: s }; q.vertexShader = 'uniform vec3 uSz;\n' + q.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal * uSz;'); }; m.customProgramCacheKey = () => 'fg'; }
const glow = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.2, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };

const slew = (P, k, v, d) => { P[k] = P[k] === undefined ? v : P[k] + (v - P[k]) * Math.min(1, d); };
function dr400Props(P, f, S, dt, A) {
  const e = f.eng[0], on = e.on && f.fuel > 0, d = f.d, i = 'instrumentation/', rpm = on ? 700 + Math.min(2000, e.n ** .6 * 1780 + d.tas * 3.4 * (.35 + e.n * .65)) : d.tas > 28 ? d.tas * 12 : 0; S.rpm = rpm; slew(P, 'engines/engine[0]/rpm', rpm, dt * 6);
  P[i + 'airspeed-indicator/indicated-speed-kt'] = S.cas || 0; P[i + 'altimeter/indicated-altitude-ft'] = S.alt; P[i + 'altimeter/setting-hpa'] = S.qnh || 1013; P[i + 'attitude-indicator/indicated-pitch-deg'] = d.pitch; P[i + 'attitude-indicator/indicated-roll-deg'] = d.bank; P[i + 'heading-indicator/indicated-heading-deg'] = P[i + 'magnetic-compass/indicated-heading-deg'] = d.hdg; slew(P, i + 'vertical-speed-indicator/indicated-speed-fpm', S.vs || 0, dt * 2.2); slew(P, i + 'turn-indicator/indicated-turn-rate', clamp(-f.om.y * DEG / 3, -2, 2), dt * 5); slew(P, i + 'slip-skid-ball/indicated-slip-skid', clamp(-(d.beta || 0) / 8, -1, 1), dt * 5); P['autopilot/settings/heading-bug-deg'] = S.ap.hdg;
  const D = S.dev, n = i + 'nav/'; P[n + 'data-is-valid'] = P[n + 'in-range'] = P[n + 'has-gs'] = P[n + 'to-flag'] = D ? 1 : 0; P[n + 'heading-needle-deflection'] = D ? clamp(-D.loc * 4, -10, 10) : 0; P[n + 'gs-needle-deflection'] = D ? clamp(D.gs * 14, -10, 10) : 0; P[n + 'radials/selected-deg'] = S.ils ? S.ils.hdg : S.ap.hdg;
  const q = clamp(f.fuel / f.s.fuel, 0, 1), aux = clamp((q - .42) / .58, 0, 1); P['consumables/fuel/tank[1]/level-lbs'] = aux * 154; P['consumables/fuel/tank[0]/level-lbs'] = P['consumables/fuel/tank[2]/level-lbs'] = clamp(q / .42, 0, 1) * 61;
  P['engines/engine/oil-temp-c'] = on ? 82 : 15; P['engines/engine[0]/oil-pressure-psi'] = on ? 62 + e.n * 14 : 0; P['engines/engine[0]/fuel-pressure-psi'] = on ? 3.4 : 0; P['engines/engine[0]/carb-temp-degc'] = 8 - e.n * 6; P['engines/engine[0]/egt-degf'] = on ? 950 + e.n * 420 : 60; P['systems/electrical/sources/battery/voltage'] = on ? 14 : 12.2; P['systems/electrical/volts'] = 13;
  P['controls/flight/elevator'] = -clamp(f.sf.e, -1, 1); P['controls/flight/aileron'] = clamp(f.sf.a, -1, 1); P['controls/flight/rudder'] = clamp(f.sf.r, -1, 1); P['controls/flight/elevator-trim'] = -f.trim; P['controls/engines/engine[0]/throttle'] = f.in.thr; P['controls/engines/engine[0]/mixture'] = 1; P['controls/gear/brake-parking-pos'] = f.park ? 1 : 0; P['controls/engines/engine/magnetos-pos'] = 3; for (const k of ['controls/engines/engine/master-alt-pos', 'controls/electric/battery-switch-pos', 'controls/electric/battery-switch', 'controls/fuel/tank/boost-pump-pos', 'controls/lighting/strobe-lights-pos', 'controls/lighting/nav-lights-pos', 'controls/switches/master-avionics-pos', i + 'comm[0]/power-btn', i + 'comm[0]/serviceable', i + 'nav[0]/serviceable', i + 'nav[0]/power-btn', i + 'adf[0]/serviceable', i + 'adf[0]/power-btn', i + 'adf[0]/adf-btn']) P[k] = 1; P['controls/fuel/selected-tank-pos'] = 0;
  const fl = f.flapPos < 1 ? f.flapPos * .25 : lerp(.25, 1, f.flapPos - 1); P['surface-positions/flap-pos-norm'] = fl; P['surface-positions/elevator-pos-norm'] = -clamp(f.sf.e, -1, 1) * .75; P['surface-positions/left-aileron-pos-norm'] = clamp(f.sf.a, -1, 1) * .75; P['surface-positions/right-aileron-pos-norm'] = -clamp(f.sf.a, -1, 1) * .75; P['surface-positions/rudder-pos-norm'] = clamp(f.sf.r, -1, 1) * .75;
  for (const w of [0, 1, 2]) { P[`gear/gear[${w}]/rollspeed-ms`] = f.onGround ? d.gs : 0; P[`gear/gear[${w}]/compression-norm`] = f.onGround ? .35 : 0; }
  const a = i + 'annunciators/'; P[a + 'oil-pressure-low'] = on ? 0 : 1; P[a + 'battery-charge'] = on ? 0 : 1; P[a + 'fuel-pressure-low'] = on ? 0 : 1; P[a + 'fuel-low'] = q < .1 ? 1 : 0; P[a + 'flaps'] = f.flap > 0 ? 1 : 0; P[a + 'starter'] = 0; P['controls/lighting/warning-mode'] = 1;
  for (const k of ['adf', 'nav', 'comm[0]', 'pitot']) P['systems/electrical/outputs/' + k] = 13; P[i + 'comm[0]/frequencies/selected-mhz'] = 119.7; P[i + 'comm[0]/frequencies/standby-mhz'] = 121.5; P[i + 'nav[0]/frequencies/selected-mhz'] = 109.3; P[i + 'nav[0]/frequencies/standby-mhz'] = 115.7; P[i + 'adf[0]/frequencies/selected-khz'] = 328; P[i + 'adf[0]/right-display'] = 356; P[i + 'transponder/inputs/knob-mode'] = 5; P[i + 'transponder/inputs/digit[3]'] = 7; for (const k of [0, 1, 2]) P[i + `transponder/inputs/digit[${k}]`] = 0; const wp = S.ap.plan[S.ap.wp]; P[i + 'adf[0]/indicated-bearing-deg'] = wp ? (Math.atan2(wp.x - f.x, wp.y - f.y) * DEG - d.hdg + 720) % 360 : 90;
  for (const k of ['', '[0]', '[1]', '[2]']) P['systems/electrical/outputs/instrument-lights' + k] = A.night; P['sim/model/material/instruments/factor'] = .9; P['sim/time/utc/day-seconds'] = (S.utc || 0) * 3600;
}
