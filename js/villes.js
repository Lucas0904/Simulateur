// Villes au loin : au-delà des bâtiments détaillés, chaque immeuble de 15 m et plus devient une boîte à ses vraies dimensions
// (data/villes, créé par tools/villes.py d'après la BD TOPO de l'IGN). Un paquet d'instances par carreau de niveau 13 ; un carreau de
// niveau 15 dont les vrais bâtiments sont affichés masque ses boîtes.
import * as THREE from '../vendor/three.module.min.js';
import { WORLD, scaleAt, yToLat, clamp } from './geo.js';

const S9 = WORLD / 512, S13 = WORLD / 8192, nz = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
const VS = `attribute vec4 iP, iC; attribute vec4 iQ; attribute vec3 iR; uniform float uCurve, uPort, uMs; varying vec3 vC, vN, vW; varying vec3 vQ;
void main(){ float sub = floor(iQ.w + .5), m = mod(floor(uMs / exp2(sub)), 2.); vec2 o = (modelMatrix * vec4(iP.x, 0., iP.y, 1.)).xz - cameraPosition.xz; float d = length(o), k = (1. - m) * (1. - smoothstep(uPort * .84, uPort, d));
  if (k < .01) { gl_Position = vec4(2., 2., 2., 1.); return; } float s = sin(iQ.z), c = cos(iQ.z); vec2 q = position.xz * iQ.xy, r = vec2(q.x * c - q.y * s, q.x * s + q.y * c); vN = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c); float h = iP.w * k;
  vec4 w = modelMatrix * vec4(iP.x + r.x, iP.z + (position.y > .5 ? h : -3.), iP.y + r.y, 1.); vec2 e = w.xz - cameraPosition.xz; w.y -= dot(e, e) * uCurve; vW = w.xyz; bool toit = normal.y > .5; vC = toit ? iR : iC.rgb; vQ = vec3(toit ? -1e3 : dot(q, vec2(abs(normal.z), abs(normal.x))) + iC.a * 900., position.y * h, iC.a); gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = `precision highp float; varying vec3 vC, vN, vW, vQ; uniform vec3 uSun, uSunC, uAmb, uFogC, uFogS; uniform float uFog, uNight;
#include <brume>
#include <neige>
float ha(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){ vec3 N = normalize(vN), c = vC * vC; float lit = 0.;
  if (vQ.x > -500.) { vec2 g = vec2(3.1, 3.), f = fwidth(vQ.xy) / g, p = vQ.xy / g; float net = 1. - smoothstep(.25, .7, max(f.x, f.y)); vec2 u = fract(p); float w = step(.24, u.x) * step(u.x, .76) * step(.3, u.y) * step(u.y, .84); c = mix(c, vec3(.05, .065, .08) + uFogC * .16, mix(.27, w, net) * .8);
    vec2 l = max(vec2(1.), exp2(ceil(log2(max(f, vec2(.001)) * 1.3)))); float a = ha(floor(p / l) + floor(vQ.z * 77.)), n = l.x * l.y; lit = step(1. - min(.75, .3 * sqrt(n)), a) * mix(.27 / pow(n, .3), w, net) * step(.6, vQ.y); }
  c = neiger(c, vW.y, N.y, .92);
  vec3 col = c * (uAmb * (.85 + .15 * abs(N.y)) + uSunC * brSol(vW) * max(dot(N, uSun), 0.) * .9) + uNight * lit * vec3(.95, .66, .34) * .8 + (vQ.x > -500. ? uNight * c * vec3(1., .70, .40) * (.30 * exp(-vQ.y / 5.) + .035) : vec3(0.)); vec4 b = brume(vW); gl_FragColor = vec4(mix(col, b.rgb, b.a), 1.);
#include <photo>
#include <colorspace_fragment>
}`;
export class Villes {
  constructor(app) {
    this.a = app; this.g = new THREE.Group(); app.world.add(this.g); this.F = new Map(); this.C = new Map(); this.n = 0; this.R = app.tel ? 9000 : [8000, 12000, 16000][app.set.quality] ?? 12000; this.B = app.tel ? 1500 : [1500, 3400, 6000][app.set.quality] ?? 3400; this.uni = { ...app.terrain.uni, uPort: { value: this.R } };
    const b = new THREE.BoxGeometry(1, 1, 1), I = [], P = [], N = [], p = b.attributes.position, q = b.attributes.normal; for (let i = 0; i < p.count; i++) if (q.getY(i) > -.5) { P.push(p.getX(i), p.getY(i) + .5, p.getZ(i)); N.push(q.getX(i), q.getY(i), q.getZ(i)); } for (let k = 0; k < P.length / 3; k += 4) I.push(k, k + 2, k + 1, k + 2, k + 3, k + 1); this.I = new THREE.BufferAttribute(new Uint16Array(I), 1); this.P = new THREE.Float32BufferAttribute(P, 3); this.N = new THREE.Float32BufferAttribute(N, 3);
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: VS, fragmentShader: FS }); fetch('data/villes/index.json').then(r => r.json()).then(L => { this.index = new Set(L); }).catch(() => { });
  }
  fichier(x, y) {
    const k = x + '-' + y; if (this.F.has(k)) return this.F.get(k); const t = { b: null }; this.F.set(k, t); if (!this.index.has(k)) { t.vide = 1; return t; }
    fetch(`data/villes/${k}.bin`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => { t.o = [512]; const v = new DataView(b); for (let i = 0; i < 256; i++) t.o.push(t.o[i] + v.getUint16(i * 2, true) * 8); t.b = v; }).catch(() => setTimeout(() => this.F.delete(k), 20000)); return t;
  }
  carreau(x, y) { // x, y au niveau 13 ; rend false tant que les données ou le relief manquent
    const t = this.fichier(x >> 4, y >> 4); if (t.vide) return { vide: 1 }; if (!t.b) return false; const i = (y & 15) * 16 + (x & 15), a = t.o[i], n = (t.o[i + 1] - a) / 8; if (!n) return { vide: 1 };
    const T = this.a.terrain, X0 = (x + .5) * S13 - WORLD / 2, Y0 = WORLD / 2 - (y + .5) * S13, sc = scaleAt(Y0), fx = (x >> 4) * S9 - WORLD / 2, fy = WORLD / 2 - (y >> 4) * S9, la = yToLat(Y0), h0 = T.best(13, X0, Y0, false); if (!h0) return false;
    const P = new Float32Array(n * 4), Q = new Float32Array(n * 4), C = new Uint8Array(n * 4), R = new Uint8Array(n * 4), sud = clamp((46.6 - la) * .5, 0, 1), px = new Float64Array(n * 2);
    for (let k = 0; k < n; k++) { const o = a + k * 8, X = fx + t.b.getUint16(o, true) / 65536 * S9, Y = fy - t.b.getUint16(o + 2, true) / 65536 * S9, az = t.b.getUint8(o + 7), g = Math.floor(az / 60), h = t.b.getUint8(o + 6), e = nz(X % 1000, Y % 1000), f = nz(Y % 977, X % 991); px[k * 2] = X; px[k * 2 + 1] = Y; P[k * 4] = (X - X0) * sc; P[k * 4 + 1] = (Y0 - Y) * sc; P[k * 4 + 3] = h;
      Q[k * 4] = t.b.getUint8(o + 4) * 2; Q[k * 4 + 1] = t.b.getUint8(o + 5) * 2; Q[k * 4 + 2] = az % 60 * 3 * Math.PI / 180; Q[k * 4 + 3] = clamp(Math.floor((WORLD / 2 - Y) / S13 * 4) - y * 4, 0, 3) * 4 + clamp(Math.floor((X + WORLD / 2) / S13 * 4) - x * 4, 0, 3);
      const m = g === 0 ? [225 + e * 22, 216 + e * 22, 200 + e * 26] : g === 1 ? [196 + e * 40, 200 + e * 38, 204 + e * 36] : g === 2 ? [200 + e * 30, 203 + e * 28, 205 + e * 26] : [216, 204, 180], r = f < (g === 0 && h < 24 ? .12 + .72 * sud : .04) ? [186, 134, 108] : g === 0 && h < 26 ? [140 + e * 26, 146 + e * 24, 154 + e * 22] : [178 + e * 32, 178 + e * 32, 176 + e * 30]; const vit = h > 70 ? f < .8 : h > 45 && g === 1 && f < .4, u = vit ? [84 + e * 62, 98 + e * 58, 110 + e * 54] : m.map(v => v * .83); /* tours : verre et métal ; façades claires, sans éblouir */ for (let j = 0; j < 3; j++) { C[k * 4 + j] = u[j]; R[k * 4 + j] = r[j] * .93; } C[k * 4 + 3] = f * 255; }
    const G = new THREE.InstancedBufferGeometry(); G.index = this.I; G.setAttribute('position', this.P); G.setAttribute('normal', this.N); G.setAttribute('iP', new THREE.InstancedBufferAttribute(P, 4)); G.setAttribute('iQ', new THREE.InstancedBufferAttribute(Q, 4)); G.setAttribute('iC', new THREE.InstancedBufferAttribute(C, 4, true)); G.setAttribute('iR', new THREE.InstancedBufferAttribute(R, 4, true)); G.instanceCount = n;
    const c = { X0, Y0, sc, px, G, x, y, n, z: -1 }; this.pose(c); G.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, c.h, 0), S13 * sc * .75 + 250); const mt = this.mat.clone(); mt.uniforms = { ...this.uni, uMs: { value: 0 } }; c.m = new THREE.Mesh(G, mt); this.g.add(c.m); return c;
  }
  pose(c) { // altitude des pieds, reprise quand un relief plus fin est arrivé
    const T = this.a.terrain, P = c.G.attributes.iP; let z = 99, s = 0; for (let k = 0; k < c.n; k++) { const X = c.px[k * 2], Y = c.px[k * 2 + 1], t = T.best(13, X, Y, false); if (!t) { z = 0; continue; } z = Math.min(z, t.z); P.array[k * 4 + 2] = Math.max(0, T.sample(t, X, Y)); s += P.array[k * 4 + 2]; } c.z = z; c.h = s / c.n; P.needsUpdate = true;
  }
  update() {
    const a = this.a, f = a.f, on = !!(f && this.index && a.set.buildings !== false && f.pos.y < 9500); this.g.visible = on; if (!on) return; const sc = scaleAt(f.y), k = ++this.n; let fait = 0;
    const cx = Math.floor((f.x + WORLD / 2) / S13), cy = Math.floor((WORLD / 2 - f.y) / S13), r = Math.ceil(this.R / (S13 * sc) + .5), dist = (x, y) => Math.hypot(Math.max(0, Math.abs((x + .5) * S13 - WORLD / 2 - f.x) - S13 / 2), Math.max(0, Math.abs(WORLD / 2 - (y + .5) * S13 - f.y) - S13 / 2)) * sc;
    if (k % 4 === 0) { let best = null, bd = this.R; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const x = cx + i, y = cy + j, q = x + '/' + y, d = dist(x, y); if (d < bd && !this.C.has(q) && !(this.att && this.att[q] > k)) { bd = d; best = [x, y, q]; } } if (best) { const c = this.carreau(best[0], best[1]); fait = 1; if (c) this.C.set(best[2], c); else (this.att = this.att || {})[best[2]] = k + 90; } }
    const T = a.bld.tiles; let i = 0; for (const [q, c] of this.C) { i++; const d = c.vide ? 0 : dist(c.x, c.y); if (c.vide) { const [x, y] = q.split('/'); if ((k + i) % 200 === 0 && dist(+x, +y) > this.R * 1.5) this.C.delete(q); continue; } if (d > this.R * 1.25) { this.g.remove(c.m); c.G.dispose(); c.m.material.dispose(); this.C.delete(q); continue; }
      c.m.visible = d < this.R; c.G.instanceCount = Math.min(c.n, Math.ceil(this.B * Math.min(1, (4500 / Math.max(d, 1)) ** 1.6))); /* rangés du plus gros au plus petit : au loin, les plus gros suffisent */ const s = sc / c.sc; c.m.position.set((c.X0 - f.x) * sc, 0, (f.y - c.Y0) * sc); c.m.scale.set(s, 1, s);
      if ((k + i) % 12 === 0) { let m = 0; if (d < 6000) for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) { const t = T.get((c.x * 4 + u) + '/' + (c.y * 4 + v)); if (t && t.m && t.m.visible) m += 2 ** (v * 4 + u); } c.m.material.uniforms.uMs.value = m; }
      if (!fait && c.z < 13 && (k + i * 7) % 160 === 0) { const t = a.terrain.best(13, c.X0, c.Y0, false); if (t && t.z > c.z) { this.pose(c); fait = 1; } } }
  }
}
