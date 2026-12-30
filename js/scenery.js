// Végétation réelle (BD TOPO de l'IGN) : bois et haies en arbres, touffes d'herbe près de l'avion.
import * as THREE from '../vendor/three.module.min.js';
import './grade.js';
import { WORLD, scaleAt } from './geo.js';
import { vue } from './terrain.js';
import { antilles } from './antilles.js';

const tex = (u, srgb = true) => { const t = new THREE.TextureLoader().load(u); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const FOG = `vec4 br = brume(vW); col = mix(col, br.rgb, br.a);`;

// Saison du paysage : x hiver, y automne, z printemps, w part d'arbres qui gardent leurs feuilles (pins des Landes, Midi, Corse).
export function saison(day, lat, lon, v) {
  if (antilles(lat, lon)) return v.set(0, 0, 0, 1); // toujours vert
  const r = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, d = ((day - 1) % 365 + 365) % 365 + 1;
  const landes = r(43.4, 43.9, lat) * r(45.5, 44.8, lat) * r(.1, -.4, lon), midi = r(44.5, 43.7, lat) * r(2.4, 3.2, lon), corse = r(43.2, 42.9, lat) * r(7.5, 8.3, lon);
  return v.set(d > 200 ? r(312, 336, d) : 1 - r(76, 102, d), r(258, 284, d) * (1 - r(316, 336, d)), r(80, 103, d) * (1 - r(135, 165, d)), Math.max(.04, landes * .9, midi * .85, corse * .8));
}
export const SHADE = { transparent: true, depthWrite: false, stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp }, SHADEF = `uniform float uNight; uniform vec3 uSun, uSunC; uniform vec4 uBr; uniform float uShF; varying float vD; void main(){ float a = .46 * (1. - .85 * uNight) * uShF * exp(-vD * uBr.x) * smoothstep(.03, .22, uSun.y) * smoothstep(.15, .7, uSunC.g) * (1. - smoothstep(2000., 3200., vD)); if (a < .01) discard; gl_FragColor = vec4(.016, .018, .024, a); }`;

export class Trees {
  constructor(scene, terrain, quality) {
    this.t = terrain; this.g = new THREE.Group(); scene.add(this.g); this.max = [2500, 5000, 9000][Math.round(quality * 2)]; this.uni = { ...terrain.uni, map: { value: tex('assets/sol/arbres.webp') }, uWinter: { value: 0 } };
    this.quad = new Float32Array([-.5, 0, .5, 0, .5, 1, -.5, 1]);
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uni, side: THREE.DoubleSide, alphaToCoverage: true, vertexShader: `attribute vec2 q; attribute vec4 tr; attribute vec4 kd; uniform float uCurve, uWinter; uniform vec4 uSais; varying vec2 vU, vQ; varying vec3 vW, vT; varying vec3 vR; varying vec4 vS;
      void main(){ vec4 w = modelMatrix * vec4(tr.xyz, 1.); vec3 to = cameraPosition - w.xyz; float dh = length(to.xz), d = length(to); vec2 dd = w.xz - cameraPosition.xz; w.y -= dot(dd,dd) * uCurve; vec3 r = vec3(to.z, 0., -to.x) / max(dh, .01); vec3 up = normalize(vec3(0.,1.,0.) - to / d * clamp(to.y / d, 0., .9) * .75); vR = r;
        float H = tr.w * (1. - smoothstep(4200., 5200., d)); w.xyz += r * q.x * H * .72 + up * q.y * H; float col = kd.x, row = kd.y > .5 ? 2. : fract(kd.z * 37.) < uSais.w ? 0. : step(kd.z * .98 + .01, max(uWinter, uSais.x)); float fx = kd.w > .5 ? -q.x : q.x; vU = vec2((col + .5 + fx * .97) / 8., 1. - (row + 1. - q.y * .99) / 3.); vQ = q; vW = w.xyz; vT = mix(vec3(.86,.92,.78), vec3(1.12,1.06,.92), kd.z) * (row > 1.5 ? 1.4 : 1.); float k1 = fract(kd.z * 13.7); vS = row > .5 ? vec4(1.32, 1.20, 1.06, row < 1.5 ? .8 : 0.) : fract(kd.z * 37.) < uSais.w ? vec4(0.) : vec4(uSais.y > .01 ? mix(vec3(1.35, 1.02, .28), vec3(1.5, .72, .24), k1) : vec3(.95, 1.10, .40), uSais.y * smoothstep(-.1, .25, kd.z) * .85 + uSais.z * .4); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float; uniform sampler2D map; uniform vec3 uSun, uSunC, uAmb, uFogC, uFogS; uniform float uFog; varying vec2 vU, vQ; varying vec3 vW, vT, vR; varying vec4 vS;
      #include <brume>
      #include <neige>
void main(){ vec3 V = vW - cameraPosition; float d = length(V); V /= d; vec4 t = texture2D(map, vU, -.7); float lod = clamp(d / 900., 0., 1.); float a = t.a * (1. + lod * .8); a = clamp((a - .42) / max(fwidth(a), .12) + .5, 0., 1.); if (a < .3) discard;
        vec3 n = normalize(vR * vQ.x * 1.7 - V * .55 + vec3(0., vQ.y * 1.3 - .25, 0.)); float l = clamp(dot(n, uSun) * .62 + .38, .27, 1.), ao = mix(.56, 1.08, smoothstep(0., .75, vQ.y)); vec3 tc = mix(vec3(dot(t.rgb, vec3(.3,.6,.1))), t.rgb, .56) * vec3(1.06, .98, .98); tc = mix(tc, vS.rgb * (dot(t.rgb, vec3(.3,.6,.1)) * 1.1 + .006), vS.a); tc = neiger(tc * vT * 1.62, vW.y, .3 + .34 * vQ.y + .5 * (t.g - .12), .62); vec3 col = tc * ao * (uAmb * .95 + uSunC * brSol(vW) * l * .85); ${FOG} gl_FragColor = vec4(col, a);
        #include <photo>
        #include <colorspace_fragment>
      }` });
  }
  shadeMat() { return this.sm || (this.sm = new THREE.ShaderMaterial({ uniforms: this.uni, side: THREE.DoubleSide, ...SHADE, vertexShader: `attribute vec2 q, pe; attribute vec4 tr; attribute vec4 kd; uniform float uCurve, uWinter; uniform vec4 uSais; uniform vec3 uSun; varying vec2 vU; varying float vD; void main(){ vec4 w = modelMatrix * vec4(tr.xyz, 1.); vec2 s = -uSun.xz / max(uSun.y, .40), a = normalize(s + 1e-4); float H = tr.w; vec2 o = s * H * q.y + vec2(-a.y, a.x) * q.x * H * .72; w.xz += o; w.y += .45 + dot(pe, o); vec2 d = w.xz - cameraPosition.xz; vD = length(d) * 1.6; w.y -= dot(d,d) * uCurve; float row = kd.y > .5 ? 2. : fract(kd.z * 37.) < uSais.w ? 0. : step(kd.z * .98 + .01, max(uWinter, uSais.x)); vU = vec2((kd.x + .5 + q.x * .97) / 8., 1. - (row + 1. - q.y * .99) / 3.); vec4 v = viewMatrix * w; v.xyz *= .994; gl_Position = vD > 3200. ? vec4(2., 2., 2., 1.) : projectionMatrix * v; }`,
    fragmentShader: SHADEF.replace('a = .46', 'a = .27').replace('varying float vD;', 'varying float vD; varying vec2 vU; uniform sampler2D map;').replace('void main(){', 'void main(){ if (texture2D(map, vU).a < .4) discard;') })); }
  pente(t, g) { // pente du sol au pied de chaque arbre, lue sur une grille d'environ 50 m : l'ombre suit le terrain au lieu de flotter
    const S = WORLD / 2 ** t.z, x0 = t.x * S - WORLD / 2, y0 = WORLD / 2 - t.y * S, L = S * t.sc, n = 16, c = L / n, H = new Float32Array((n + 1) * (n + 1)), T = g.attributes.tr, P = g.attributes.pe, A = T.array, B = P.array;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) H[j * (n + 1) + i] = this.t.height(x0 + i / n * S, y0 - j / n * S);
    for (let k = 0; k < T.count; k++) { const i = Math.min(n - 1, Math.floor(A[k * 4] / c)), j = Math.min(n - 1, Math.floor(A[k * 4 + 2] / c)), q = j * (n + 1) + i, a = H[q], b = H[q + 1], d = H[q + n + 1], e = H[q + n + 2]; B[k * 2] = (b - a + e - d) / 2 / c; B[k * 2 + 1] = (d - a + e - b) / 2 / c; }
    P.needsUpdate = true;
  }
  build(t, polys, flat) { // positions tirées dans les polygones de la tuile
    const S = WORLD / 2 ** t.z, x0 = t.x * S - WORLD / 2, y0 = WORLD / 2 - t.y * S, L = S * t.sc, T = [], K = [], rnd = (i => () => { i = Math.imul(i ^ i >>> 15, 1 | i); i ^= i + Math.imul(i ^ i >>> 7, 61 | i); return ((i ^ i >>> 14) >>> 0) / 4294967296; })(t.x * 7919 + t.y * 104729); // germe stable
    const put = (u, v, con, h) => { if (u < 0 || u >= 1 || v < 0 || v >= 1) return; const X = x0 + u * S, Y = y0 - v * S; if (flat && flat.onRunway(X, Y)) return; T.push(u * L, this.t.height(X, Y) - .3, v * L, h); K.push(Math.floor(rnd() * 8), con, rnd(), rnd() > .5 ? 1 : 0); };
    let area = 0; const wood = []; for (const p of polys) { const n = p.P.nature || ''; if (/Haie/i.test(n)) { for (const r of p.G) { let c = 0; for (let i = 0; i < r.length - 2; i += 2) { const dx = r[i + 2] - r[i], dy = r[i + 3] - r[i + 1], l = Math.hypot(dx, dy) * L; for (c -= l; c < 0; c += 9 + rnd() * 5) { const k = Math.min(1, -c / Math.max(l, .01)), q = 1.2 / L; put(r[i] + dx * (1 - k) + (rnd() - .5) * q, r[i + 1] + dy * (1 - k) + (rnd() - .5) * q, 0, 4 + rnd() * 6); } } } } else if (!/Vigne|Verger|Lande|Peupleraie_/i.test(n)) { let a = 0; for (const r of p.G) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; area += Math.abs(a / 2) * L * L; wood.push(p); } }
    const step = Math.max(7.5, Math.sqrt(area / this.max)) / L;
    for (const p of wood) { const n = p.P.nature || '', con = /conif/i.test(n) ? 1 : /mixte/i.test(n) ? .5 : 0, open = /ouverte|Bois/i.test(n) ? 1.15 : 1, st = step * open; let a = 1, b = 0; for (const r of p.G) for (let i = 1; i < r.length; i += 2) { a = Math.min(a, r[i]); b = Math.max(b, r[i]); }
      for (let y = Math.max(0, Math.ceil(a / st) * st); y < Math.min(1, b); y += st) { const X = []; for (const r of p.G) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const ya = r[j + 1], yb = r[i + 1]; if (ya > y !== yb > y) X.push(r[j] + (y - ya) / (yb - ya) * (r[i] - r[j])); } X.sort((q, w) => q - w); for (let i = 0; i + 1 < X.length; i += 2) for (let x = Math.max(0, X[i] + st * rnd()); x < Math.min(1, X[i + 1]); x += st * (.45 + rnd() * 1.1)) put(x, y + (rnd() - .5) * st * 2.2, rnd() < con ? 1 : 0, 9 + rnd() * 9); } }
    if (!T.length) return; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3)); g.setAttribute('q', new THREE.BufferAttribute(this.quad, 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('tr', new THREE.InstancedBufferAttribute(new Float32Array(T), 4)); g.instanceCount = T.length / 4;
    g.setAttribute('kd', new THREE.InstancedBufferAttribute(new Float32Array(K), 4));
    g.setAttribute('pe', new THREE.InstancedBufferAttribute(new Float32Array(T.length / 2), 2)); this.pente(t, g);
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.visible = false; this.g.add(m); t.tr = m; if (this.max > 2500) { const w = new THREE.Mesh(g, this.shadeMat()); w.frustumCulled = false; w.renderOrder = 3; m.add(w); }
  }
}

// Couleurs de la photo lues par le processeur : toits, touffes d'herbe seulement là où la photo est verte.
export class PhotoPick {
  constructor(z) { this.z = z; this.m = new Map(); this.f = 0; }
  at(mx, my, o) {
    const n = 2 ** this.z, x = (mx / WORLD + .5) * n, y = (.5 - my / WORLD) * n, X = Math.floor(x), Y = Math.floor(y), k = X + '/' + Y; let t = this.m.get(k);
    if (!t) { if (this.m.size > 40) this.m.delete(this.m.keys().next().value); t = { d: null }; this.m.set(k, t); vue(this.z, X, Y).then(i => { if (!i) return; const c = document.createElement('canvas'); c.width = c.height = 64; const q = c.getContext('2d', { willReadFrequently: true }); q.drawImage(i, 0, 0, 64, 64); i.close(); t.d = q.getImageData(0, 0, 64, 64).data; }).catch(() => { }); }
    if (!t.d) return false; const i = ((Math.floor((y - Y) * 64) * 64) + Math.floor((x - X) * 64)) * 4; o[0] = t.d[i] / 255; o[1] = t.d[i + 1] / 255; o[2] = t.d[i + 2] / 255; return true;
  }
}

export class Grass { // grille de touffes qui suit l'avion au sol
  constructor(scene, terrain, quality) {
    this.t = terrain; const n = this.n = quality > .8 ? 104 : quality > .4 ? 64 : 0; this.c = quality > .8 ? .56 : .8; this.pick = new PhotoPick(18); if (!n) return;
    const g = this.geo = new THREE.InstancedBufferGeometry(), q = [], ix = []; for (let k = 0; k < 2; k++) { const a = k * 1.7, c = Math.cos(a), s = Math.sin(a), b = k * 4; for (const [u, v] of [[-.5, 0], [.5, 0], [.5, 1], [-.5, 1]]) q.push(u * c, v, u * s, u + .5); ix.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(q, 4)); g.setIndex(ix); this.pos = new THREE.InstancedBufferAttribute(new Float32Array(n * n * 4), 4); this.col = new THREE.InstancedBufferAttribute(new Float32Array(n * n * 3), 3); g.setAttribute('p', this.pos); g.setAttribute('cl', this.col); g.instanceCount = n * n; this.id = new Array(n * n);
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { ...terrain.uni, map: { value: tex('assets/sol/brins.webp') } }, vertexShader: `attribute vec4 q; attribute vec4 p; attribute vec3 cl; varying vec2 vU; varying vec3 vC, vW; uniform float uTime; void main(){ vec4 w = modelMatrix * vec4(p.xyz, 1.); float dc = distance(w.xz, cameraPosition.xz), H = p.w * (1. - smoothstep(19., 28., dc)); float a = fract(p.x * 7.31 + p.z * 3.17) * 6.28, c = cos(a), s = sin(a); w.xz += mat2(c, s, -s, c) * q.xz * H * 3.4; w.y += q.y * H; w.x += q.y * H * .16 * sin(uTime * 2.1 + p.x * .6); vU = vec2(q.w, q.y); vC = cl; vW = w.xyz; vec4 v = viewMatrix * w; v.xyz *= .992; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `precision highp float; varying vec2 vU; varying vec3 vC, vW; uniform sampler2D map; uniform vec3 uSunC, uAmb, uSun; void main(){ vec4 t = texture2D(map, vU); float a = clamp((t.a - .4) / max(fwidth(t.a), .1) + .5, 0., 1.); if (a < .3) discard; float l = dot(t.rgb, vec3(.3,.6,.1)) / .075; vec3 c = vC * mix(.95, 1.2, vU.y) * clamp(l, .65, 1.5); gl_FragColor = vec4(c * (uAmb + uSunC * max(uSun.y, .05)), a);
      #include <photo>
      #include <colorspace_fragment>
      }` })); this.m.frustumCulled = false; scene.add(this.m);
  }
  update(mx, my, agl, flat, dur) { // agl : hauteur de la caméra
    if (!this.n) return; this.m.visible = agl < 14; if (!this.m.visible) return; const sc = scaleAt(my), n = this.n, c = this.c / sc, gx = Math.floor(mx / c), gy = Math.floor(my / c), o = [0, 0, 0]; this.bx = this.bx ?? mx; this.by = this.by ?? my; if (Math.hypot(mx - this.bx, my - this.by) * sc > 3000) { this.bx = mx; this.by = my; this.id.fill(undefined); }
    this.m.position.set((this.bx - mx) * sc, 0, -(this.by - my) * sc); let ch = 0; const lin = v => v ** 2.2;
    for (let j = 0; j < n && ch < 1600; j++) for (let i = 0; i < n; i++) { const X = gx - (n >> 1) + i, Y = gy - (n >> 1) + j, k = ((Y % n + n) % n) * n + (X % n + n) % n, id = X * 4e6 + Y; if (this.id[k] === id) continue; const h = Math.abs(Math.sin(X * 12.9898 + Y * 78.233) * 43758.5453) % 1, h2 = h * 97 % 1, wx = (X + h) * c, wy = (Y + h2) * c; let H = 0; if (this.pick.at(wx, wy, o)) { const g = o[1] - Math.max(o[0] * .97, o[2]); const pi = flat.onRunway(wx, wy), pr = pi && pi.r.surf !== 'H' && pi.r.surf !== 'S' && pi.r.surf !== 'T'; const sec = o[0] - o[2] > .17 && o[1] - o[2] > .09 && o[0] - o[1] < .13 && h > .35; if ((g > .012 || sec || pr) && !(pi && !pr) && !(dur && dur.bitume(wx, wy))) { H = .07 + h2 * .1; if (pr) { H = pi.d < 3 && h2 < .6 ? 0 : .035 + h2 * .035; o[0] = .40 + h * .06; o[1] = .455 + h * .05; o[2] = .28; } } this.id[k] = id; } this.pos.setXYZW(k, (wx - this.bx) * sc, H ? this.t.height(wx, wy) - .01 : 0, -(wy - this.by) * sc, H); this.col.setXYZ(k, lin(o[0]) * 1.4, lin(o[1]) * 1.42, lin(o[2]) * 1.3); ch++; }
    if (ch) { this.pos.needsUpdate = true; this.col.needsUpdate = true; }
  }
}
