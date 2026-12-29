// Repères visibles de loin, à leur vraie place (BD TOPO de l'IGN, fichiers créés par tools/reperes.py) : éoliennes, phares, clochers,
// cheminées, antennes, châteaux d'eau, pylônes et câbles des lignes électriques. Balisage lumineux la nuit.
import { dedans } from './champ.js';
import * as THREE from '../vendor/three.module.min.js';
import { WORLD, RAD, scaleAt, clamp } from './geo.js';
import { LV, LF } from './airports.js';
import { Forme } from './escale.js';

const Z = 8, S = WORLD / 2 ** Z, H = Math.PI / 2;
const cone = (f, n, r0, r1, y0, y1, col, a = 0) => f.add(new THREE.CylinderGeometry(r1, r0, y1 - y0, n), col, 0, (y0 + y1) / 2, 0, 0, a);
// Modèles hauts d'un mètre, étirés à la hauteur relevée
const GENRES = [
  { nom: 'eolienne', R: 26000, max: 500, f: () => cone(new Forme(), 8, .016, .010, 0, .66, '#eef0f1').b(.026, .026, .075, '#e6e8ea', 0, .668, .012).add(new THREE.SphereGeometry(.014, 6, 4), '#e6e8ea', 0, .668, -.03) },
  { nom: 'phare', R: 26000, max: 40, f: () => { const f = new Forme(); cone(f, 10, .105, .075, 0, .8, '#f1efe8'); cone(f, 10, .1, .1, .8, .825, '#5d6166'); cone(f, 8, .05, .05, .825, .93, '#cfe0e6'); return cone(f, 10, .068, .01, .93, 1, '#8e2a24'); } },
  { nom: 'clocher', R: 11000, max: 700, f: () => { const f = new Forme().b(.24, .62, .24, '#cbc5ba', 0, .31, 0).b(.07, .1, .25, '#5a564f', 0, .52, 0).b(.25, .1, .07, '#5a564f', 0, .52, 0); return cone(f, 4, .182, .004, .62, 1, '#7c848e', Math.PI / 4); } },
  { nom: 'clocher2', R: 11000, max: 500, f: () => { const f = new Forme().b(.27, .84, .27, '#cec6b9', 0, .42, 0).b(.09, .13, .28, '#3f3a33', 0, .7, 0).b(.28, .13, .09, '#3f3a33', 0, .7, 0).b(.3, .025, .3, '#c2b9aa', 0, .85, 0); return cone(f, 4, .2, .01, .86, 1, '#b98a72', Math.PI / 4); } },
  { nom: 'cheminee', R: 24000, max: 90, f: () => { const f = new Forme(); [['#b9b5ae', 0, .7, .062, .045], ['#b3352b', .7, .78, .045, .042], ['#e9e7e2', .78, .86, .042, .04], ['#b3352b', .86, .94, .04, .038], ['#e9e7e2', .94, 1, .038, .037]].forEach(([c, a, b, r, q]) => cone(f, 12, r, q, a, b, c)); return f; } },
  { nom: 'antenne', R: 14000, max: 420, f: () => { const f = new Forme(); for (let i = 0; i < 5; i++) { const c = i % 2 ? '#eceae6' : '#b63a2e'; for (const a of [0, 1, 2]) { const r = .03 * (1 - i * .16), x = Math.cos(a * 2.094) * r, z = Math.sin(a * 2.094) * r; f.b(.006, .2, .006, c, x, i * .2 + .1, z); } for (let k = 0; k < 4; k++) f.b(.05 * (1 - i * .16), .004, .05 * (1 - i * .16), c, 0, i * .2 + k * .05, 0); } return f; } },
  { nom: 'eau', R: 14000, max: 260, f: () => { const f = new Forme(); cone(f, 12, .13, .1, 0, .6, '#cfccc4'); cone(f, 14, .1, .34, .6, .8, '#d8d5cd'); cone(f, 14, .34, .35, .8, .97, '#dedbd3'); return cone(f, 14, .35, .06, .97, 1, '#b9b6af'); } },
  { nom: 'pylone', R: 6500, max: 380, f: () => { const f = new Forme(), g = '#7f878c'; for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { f.add(new THREE.BoxGeometry(.009, .62, .009), g, x * .058, .3, z * .058, -z * .1, 0, x * .1); f.b(.007, .4, .007, g, x * .022, .79, z * .022); } for (let i = 0; i < 5; i++) { const w = .17 - i * .025, y = .08 + i * .12; for (const s of [-1, 1]) { f.add(new THREE.BoxGeometry(w * 1.12, .005, .005), g, 0, y, s * w / 2, 0, 0, s * .6); f.add(new THREE.BoxGeometry(.005, .005, w * 1.12), g, s * w / 2, y, 0, s * .6); } } for (const [y, w] of [[.68, .36], [.8, .46], [.92, .3]]) f.b(w, .012, .02, g, 0, y, 0).add(new THREE.BoxGeometry(w * .52, .006, .006), g, w * .25, y + .02, 0, 0, 0, -.14).add(new THREE.BoxGeometry(w * .52, .006, .006), g, -w * .25, y + .02, 0, 0, 0, .14); return f; } },
];
const HL = [26, 38, 52]; // hauteur des pylônes par classe de tension
const pale = () => { const f = new Forme(); for (let k = 0; k < 3; k++) { const a = k * 2.0944; f.add(new THREE.BoxGeometry(.017, .15, .004), '#eef0f1', -Math.sin(a) * .08, Math.cos(a) * .08, 0, 0, 0, a).add(new THREE.BoxGeometry(.009, .19, .003), '#eef0f1', -Math.sin(a) * .245, Math.cos(a) * .245, 0, 0, 0, a); } return f; };

export class Reperes {
  constructor(app) {
    this.a = app; this.T = new Map(); this.t = 0; this.ref = null; this.index = null; this.g = new THREE.Group(); app.world.add(this.g);
    fetch('data/reperes/index.json').then(r => r.json()).then(L => { this.index = new Set(L); }).catch(() => { });
    const uni = this.uni = { ...app.terrain.uni, uVent: { value: 0 } };
    const mat = this.mat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: `attribute vec3 color; attribute float ph; varying vec3 vC, vN, vW; uniform float uCurve, uTime;
      void main(){ vec3 p = position, n = normal;
      #ifdef PALE
        float a = uTime * (1.5 + .35 * fract(ph * 7.3)) + ph * 6.283, c = cos(a), s = sin(a); p.xy = mat2(c, s, -s, c) * p.xy; n.xy = mat2(c, s, -s, c) * n.xy;
      #endif
        vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); vec2 d = w.xz - cameraPosition.xz; vN = normalize(mat3(instanceMatrix) * n); w.xz += vN.xz * min(length(d), 16000.) * .00042; w.y -= dot(d, d) * uCurve; vW = w.xyz; vC = color; /* un peu élargi avec la distance, sinon tout scintille */ gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float; varying vec3 vC, vN, vW; uniform vec3 uSun, uSunC, uAmb, uFogC, uFogS; uniform float uFog, uNight;
#include <brume>
      void main(){ vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 c = vC * vC * (uAmb * (.8 + .2 * N.y) + uSunC * brSol(vW) * max(dot(N, uSun), 0.) * .9); vec4 b = brume(vW); c = mix(c, b.rgb, b.a); gl_FragColor = vec4(c, 1.);
      #include <photo>
      #include <colorspace_fragment>
      }` }); const mp = mat.clone(); mp.uniforms = uni; mp.defines = { PALE: 1 }; mp.side = THREE.DoubleSide; mat.uniforms = uni;
    const mk = (geo, m, n) => { const o = new THREE.InstancedMesh(geo, m, n); o.count = 0; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('ph', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage)); this.g.add(o); return o; }, k = app.tel ? .5 : 1;
    this.L = GENRES.map(q => ({ ...q, max: Math.ceil(q.max * k), m: mk(q.f().fin(), mat, Math.ceil(q.max * k)) })); this.pale = mk(pale().fin(), mp, this.L[0].max);
    const V = this.nv = 24000, cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.cab = new THREE.LineSegments(cg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni, vertexShader: `varying vec3 vW; uniform float uCurve; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vec2 d = w.xz - cameraPosition.xz; w.y -= dot(d, d) * uCurve; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: `precision highp float; varying vec3 vW; uniform vec3 uSun, uSunC, uAmb, uFogC, uFogS; uniform float uFog;
#include <brume>
      void main(){ float d = distance(vW, cameraPosition); vec3 c = vec3(.07, .075, .08) * (uAmb + uSunC * .6); vec4 b = brume(vW); gl_FragColor = vec4(mix(c, b.rgb, b.a), .75 * (1. - smoothstep(250., 2600., d)));
      #include <photo>
      #include <colorspace_fragment>
      }` })); this.cab.frustumCulled = false; this.cab.renderOrder = 4; this.g.add(this.cab);
    const N = this.nf = 1400, fg = new THREE.BufferGeometry(); for (const [n, s] of [['position', 3], ['col', 4], ['dir', 3], ['size', 1]]) fg.setAttribute(n, new THREE.BufferAttribute(new Float32Array(N * s), s).setUsage(THREE.DynamicDrawUsage));
    this.feux = new THREE.Points(fg, new THREE.ShaderMaterial({ vertexShader: LV, fragmentShader: LF, uniforms: { ...app.apv.uni, uMou: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.feux.frustumCulled = false; this.feux.renderOrder = 6; this.g.add(this.feux); this.F = [];
  }
  tuile(x, y) {
    const k = x + '-' + y; if (this.T.has(k)) return this.T.get(k); if (!this.index) return null; const t = { x, y, ok: 0 }; this.T.set(k, t); if (!this.index.has(k)) return t;
    fetch(`data/reperes/${k}.bin`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => {
      const v = new DataView(b), X0 = x * S - WORLD / 2, Y0 = WORLD / 2 - y * S, f = q => (q / 65535 - .02) / .96 * S; let o = 4; const n = v.getUint32(0, true); t.P = new Float64Array(n * 2); t.G = new Uint8Array(n); t.H = new Uint16Array(n);
      for (let i = 0; i < n; i++, o += 6) { t.P[i * 2] = X0 + f(v.getUint16(o, true)); t.P[i * 2 + 1] = Y0 - f(v.getUint16(o + 2, true)); t.G[i] = v.getUint8(o + 4); t.H[i] = v.getUint8(o + 5) * 2; } o += (4 - o % 4) % 4;
      const m = v.getUint32(o, true); o += 4; t.L = []; for (let i = 0; i < m; i++) { const k = v.getUint16(o, true), c = v.getUint16(o + 2, true), p = new Float64Array(c * 2); o += 4; let a = 1e9, b = 1e9, d = -1e9, e = -1e9; for (let j = 0; j < c; j++, o += 4) { const X = p[j * 2] = X0 + f(v.getUint16(o, true)), Y = p[j * 2 + 1] = Y0 - f(v.getUint16(o + 2, true)); a = Math.min(a, X); d = Math.max(d, X); b = Math.min(b, Y); e = Math.max(e, Y); } t.L.push({ k, p, b: [a, b, d, e] }); }
      t.ok = 1; this.ref = null;
    }).catch(() => { setTimeout(() => this.T.delete(k), 20000); }); return t;
  }
  sol(x, y) { const T = this.a.terrain, t = T.best(13, x, y, false); if (!t) return null; const h = Math.max(0, T.sample(t, x, y)); return T.flat ? T.flat.apply(x, y, h) : h; }
  refait(f) { // listes d'instances autour de l'avion, refaites de temps en temps ; entre deux, le groupe glisse
    const sc = scaleAt(f.y), cx = Math.floor((f.x + WORLD / 2) / S), cy = Math.floor((WORLD / 2 - f.y) / S), R = this.ref = { x: f.x, y: f.y, t: performance.now() / 1000 }; for (const o of this.L) o.C = []; const li = []; let attend = false;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = (cx + i) * S - WORLD / 2, Y = WORLD / 2 - (cy + j) * S, dx = Math.max(X - f.x, 0, f.x - X - S) * sc, dy = Math.max(f.y - Y, 0, Y - S - f.y) * sc; if (Math.hypot(dx, dy) > 27000) continue; const t = this.tuile(cx + i, cy + j); if (!t || !t.ok) { attend = attend || !t || this.index.has(t.x + '-' + t.y); continue; }
      for (let q = 0; q < t.G.length; q++) { const x = (t.P[q * 2] - f.x) * sc, z = (f.y - t.P[q * 2 + 1]) * sc, d = x * x + z * z; let g = t.G[q]; if (g > 1) g++; if (g === 3 && t.P[q * 2 + 1] < 5.6e6) g = 3; else if (g === 3) g = 2; const o = this.L[g]; if (d < o.R * o.R) o.C.push([d, x, z, t.H[q], t.P[q * 2], t.P[q * 2 + 1]]); }
      const m = 6500 / sc; for (const l of t.L) if (l.b[0] < f.x + m && l.b[2] > f.x - m && l.b[1] < f.y + m && l.b[3] > f.y - m) li.push(l); }
    const w = this.a.S && this.a.S.wind, vent = -(w ? w.d : 260) * RAD, M = new THREE.Matrix4(), me = M.elements, pose = (o, i, x, y, z, a, h, l = h) => { const c = Math.cos(a), s = Math.sin(a); me[0] = c * l; me[1] = 0; me[2] = -s * l; me[4] = 0; me[5] = h; me[6] = 0; me[8] = s * l; me[9] = 0; me[10] = c * l; me[12] = x; me[13] = y; me[14] = z; o.setMatrixAt(i, M); }; this.F = [];
    const pose1 = (o, C) => { if (C.length > o.max) { C.sort((a, b) => a[0] - b[0]); C.length = o.max; } let n = 0; for (const [d, x, z, h, X, Y, a] of C) { const y = this.sol(X, Y); if (y === null) { attend = true; continue; } const ph = Math.abs(Math.sin(X * .0137 + Y * .0071) * 43758.5) % 1; pose(o.m, n, x, y - .5, z, o === this.L[0] ? vent : a === undefined ? ph * 1.6 : a, h, a === undefined ? h : h * .9); o.m.geometry.attributes.ph.array[n] = ph; if (o === this.L[0]) { pose(this.pale, n, x + Math.sin(vent) * h * -.045, y + h * .668, z + Math.cos(vent) * h * -.045, vent, h); this.pale.geometry.attributes.ph.array[n] = ph; } const g = o.nom; if (g === 'eolienne') this.F.push([x, y + h * .69, z, 0, d]); else if (g === 'phare') this.F.push([x, y + h * .88, z, 1, d, ph]); else if (h > 44 && (g === 'antenne' || g === 'cheminee')) this.F.push([x, y + h + 1, z, 2, d, ph]); n++; } this.garde(o, o.m, n); };
    // lignes électriques : un pylône par sommet, tourné selon la ligne, et trois câbles qui pendent
    const py = this.L[7], P = this.cab.geometry.attributes.position, A = P.array; let v = 0; const vu = new Set();
    for (const l of li) { const n = l.p.length / 2, h = HL[l.k]; let av = null; for (let i = 0; i < n; i++) { const X = l.p[i * 2], Y = l.p[i * 2 + 1], x = (X - f.x) * sc, z = (f.y - Y) * sc, d = x * x + z * z; if (d > py.R * py.R) { av = null; continue; } const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), a = Math.atan2((l.p[q * 2] - l.p[p * 2]), l.p[q * 2 + 1] - l.p[p * 2 + 1]), k = Math.round(X / 9) + ',' + Math.round(Y / 9); if (!vu.has(k)) { vu.add(k); py.C.push([d, x, z, h, X, Y, -a]); }
      const y = d < 7.5e6 ? this.sol(X, Y) : null, e = y === null ? null : { x, z, y, a }; if (av && e && v + 36 < this.nv) { const L = Math.hypot(e.x - av.x, e.z - av.z), fl = L * L / 9000; if (L < 1500) for (const [r, u] of [[.92, .13], [.8, -.2], [.68, .16]]) { const p0 = [av.x + Math.cos(av.a) * u * h, av.y + r * h, av.z + Math.sin(av.a) * u * h], p1 = [e.x + Math.cos(e.a) * u * h, e.y + r * h, e.z + Math.sin(e.a) * u * h]; for (let s = 0; s < 6; s++) for (const t of [s / 6, (s + 1) / 6]) { A[v * 3] = p0[0] + (p1[0] - p0[0]) * t; A[v * 3 + 1] = p0[1] + (p1[1] - p0[1]) * t - Math.min(fl, h * .5) * 4 * t * (1 - t); A[v * 3 + 2] = p0[2] + (p1[2] - p0[2]) * t; v++; } } } av = e; } }
    if (this.a.monuments) for (const m of this.a.monuments.L) for (const o of [this.L[2], this.L[3]]) if (!m.r) o.C = o.C.filter(q => Math.hypot(q[4] - m.x, q[5] - m.y) * sc > 90); /* un monument dessiné remplace le clocher type */ for (const o of this.L) pose1(o, o.C); if (this.a.monuments) this.F.push(...this.a.monuments.F); this.garde(this.L[0], this.pale, this.L[0].n, 'pale'); this.cab.geometry.setDrawRange(0, v); this.cab.visible = v > 0; P.needsUpdate = true; if (this.F.length > 1300) { this.F.sort((a, b) => a[4] - b[4]); this.F.length = 1300; } R.att = attend;
  }
  garde(o, m, n, k = 'tout') { o[k] = { M: m.instanceMatrix.array.slice(0, n * 16), P: m.geometry.attributes.ph.array.slice(0, n) }; o.n = n; o.vu = null; }
  trie() { // seuls les repères dans le champ de vision partent à la carte graphique
    const a = this.a, X = this.g.position.x, Z = this.g.position.z; for (const o of this.L) {
      if (!o.tout) continue; const M = o.tout.M, v = this.idx = this.idx || new Uint16Array(65536); let n = 0, s = 7; for (let i = 0; i < o.n; i++) { const j = i * 16, h = M[j + 5], x = M[j + 12] + X, z = M[j + 14] + Z; if (dedans(a, x, M[j + 13] + h * .5, z, h * 1.1 + 8 + (x * x + z * z) * 1.2e-7)) { v[n++] = i; s = (s * 31 + i) % 1000003; } }
      const cle = n + '/' + s; if (cle === o.vu) continue; o.vu = cle; for (const [m, k] of o === this.L[0] ? [[o.m, o.tout], [this.pale, o.pale]] : [[o.m, o.tout]]) { if (!k) continue; const A = m.instanceMatrix, P = m.geometry.attributes.ph; for (let i = 0; i < n; i++) { const b = v[i] * 16; for (let q = 0; q < 16; q++) A.array[i * 16 + q] = k.M[b + q]; P.array[i] = k.P[v[i]]; } m.count = n; m.visible = n > 0; for (const t of [A, P]) { t.clearUpdateRanges(); t.addUpdateRange(0, n * t.itemSize); t.needsUpdate = true; } }
    }
  }
  update(dt) {
    const a = this.a, f = a.f, maintenant = performance.now() / 1000; this.t += dt; const on = f && a.set.buildings !== false && this.index; this.g.visible = !!on; if (!on) return; const sc = scaleAt(f.y), r = this.ref, d = r ? Math.hypot(f.x - r.x, f.y - r.y) * sc : 1e9;
    if (!r || d > 700 || maintenant - r.t > (r.att ? 2 : 12)) this.refait(f); const q = this.ref; this.g.position.set((q.x - f.x) * sc, 0, -(q.y - f.y) * sc); this.trie();
    const nuit = a.apv.uni.uLight.value, G = this.feux.geometry, A = G.attributes; let n = 0; const jour = nuit < .1;
    const put = (x, y, z, c, s, i) => { A.position.setXYZ(n, x, y, z); A.col.setXYZW(n, c[0], c[1], c[2], i); A.dir.setXYZ(n, 0, 0, 3); A.size.setX(n++, s); }, T = this.t;
    for (const [x, y, z, k, dd, ph] of this.F) { if (n >= this.nf - 1) break; if (k === 0) { if (T % 3 < 1 && (!jour || dd < 6.4e7)) put(x, y, z, jour ? [1, 1, 1] : [1, .06, .03], jour ? 5 : 10, jour ? .5 : 1); } else if (jour) continue; else if (k === 1) { const p = (T / (4 + ph * 6) + ph) % 1, i = Math.max(0, 1 - Math.abs(p - .5) * 26); if (i > 0) put(x, y, z, [1, .97, .86], 10 + 30 * i, i); } else put(x, y, z, [1, .06, .03], 8, ph > .5 && T % 2 > 1 ? .15 : .9); }
    G.setDrawRange(0, n); this.feux.visible = n > 0; if (n) for (const k in A) A[k].needsUpdate = true;
  }
}
