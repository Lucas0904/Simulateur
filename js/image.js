// Définition de l'image : la cabine, les écrans et la tête haute sont toujours dessinés à la définition native de l'appareil.
// Seul le paysage passe par une image intermédiaire, plus petite quand l'appareil peine, puis agrandie sans perdre les contours.
import * as THREE from 'three';
import { clamp, lerp } from './geo.js';

const COL = new THREE.Color();
export class Image3D {
  constructor(app) {
    this.a = app; this.natif = this.finesse; this.remet(); this.n = 0; const v = app.store.get('ips', null); if (v && v.k && v.e === 2 && v.q === app.set.image && !app.set.fixe) this.k = clamp(v.k * (v.n > 57 ? 1.12 : 1), this.min, this.max); /* reprend le réglage trouvé au dernier vol, un cran au-dessus s'il était fluide */ this.w = this.h = 1; this.rt = null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.u = { m: { value: null }, s: { value: new THREE.Vector2(1, 1) } }; this.cam = new THREE.Camera(); this.sc = new THREE.Scene();
    // filtre de Catmull et Rom en cinq lectures, borné par les pixels voisins pour éviter les halos
    const q = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: this.u, vertexShader: 'varying vec2 v; void main(){ v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; uniform sampler2D m; uniform vec2 s; varying vec2 v;
void main(){ vec2 p = v * s, c = floor(p - .5) + .5, f = p - c, f2 = f * f, f3 = f2 * f, w0 = -.5 * f3 + f2 - .5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1., w3 = .5 * f3 - .5 * f2, w2 = 1. - w0 - w1 - w3, w = w1 + w2, i = 1. / s, a = (c + w2 / w) * i, b = (c - 1.) * i, d = (c + 2.) * i;
  vec3 z = texture2D(m, a).rgb, n = texture2D(m, vec2(a.x, b.y)).rgb, o = texture2D(m, vec2(b.x, a.y)).rgb, e = texture2D(m, vec2(d.x, a.y)).rgb, r = texture2D(m, vec2(a.x, d.y)).rgb; float A = w.x * w.y, N = w.x * w0.y, O = w0.x * w.y, E = w3.x * w.y, R = w.x * w3.y;
  vec3 x = (z * A + n * N + o * O + e * E + r * R) / (A + N + O + E + R), lo = min(z, min(min(n, o), min(e, r))), hi = max(z, max(max(n, o), max(e, r))); gl_FragColor = vec4(clamp(x, lo, hi), 1.); }` })); q.frustumCulled = false; this.sc.add(q);
  }
  get finesse() { const i = this.a.set.image, t = this.a.tel; return Math.min(devicePixelRatio || 1, i === -2 ? 1.25 : i === -1 ? (t ? 1.75 : 1.5) : t ? 2.25 : 2); } // pixels par point, cabine et écrans compris
  get max() { if (this.a.set.image < 0) return this.a.set.image < -1 ? .7 : .65; return (this.a.tel ? [.55, .7, .9] : [.62, .8, 1])[this.a.set.quality]; } // part de la définition native laissée au paysage
  get min() { return Math.min(this.max, this.a.set.image < -1 ? .5 : this.a.tel ? .36 : .42); }
  taille(w, h) { this.w = Math.round(w * this.natif); this.h = Math.round(h * this.natif); }
  get pw() { return Math.round(this.w * this.k); }
  get ph() { return Math.round(this.h * this.k); }
  debut(r) { // avant le paysage
    if (this.k > .97) { if (this.rt) { this.rt.dispose(); this.rt = null; } r.setRenderTarget(null); r.clear(); return; }
    const w = this.pw, h = this.ph; if (!this.rt) { const t = this.rt = new THREE.WebGLRenderTarget(w, h, { samples: this.a.set.image < -1 ? 0 : this.a.set.quality ? 4 : 2, stencilBuffer: true }); t.texture.generateMipmaps = false; t.texture.colorSpace = THREE.SRGBColorSpace; t.texture.internalFormat = 'RGBA8'; t.isXRRenderTarget = true; } // valeurs déjà prêtes pour l'écran, comme dans l'image finale
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); r.setRenderTarget(this.rt); r.clear();
  }
  // En cabine, le paysage caché par la planche de bord et les montants n'est pas calculé : la silhouette opaque de la cabine, dessinée en tout petit puis rétrécie d'un pas, bouche la profondeur avant le paysage.
  cache(r) {
    const a = this.a; if (!this.mk) {
      const M = c => new THREE.MeshBasicMaterial({ color: 0xffffff, side: c, depthTest: false, depthWrite: false, toneMapped: false, fog: false }), t = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, generateMipmaps: false }), sc = new THREE.Scene(), u = { m: { value: t.texture }, s: { value: new THREE.Vector2(1, 1) } };
      const q = new THREE.Mesh(this.sc.children[0].geometry, new THREE.ShaderMaterial({ uniforms: u, depthFunc: THREE.AlwaysDepth, colorWrite: false, vertexShader: 'varying vec2 v; void main(){ v = position.xy * .5 + .5; gl_Position = vec4(position.xy, -1., 1.); }', fragmentShader: `precision highp float; uniform sampler2D m; uniform vec2 s; varying vec2 v; void main(){ float k = texture2D(m, v).r; for (int i = 0; i < 9; i++) { vec2 o = vec2(mod(float(i), 3.) - 1., floor(float(i) / 3.) - 1.); k = min(k, texture2D(m, clamp(v + o / s, vec2(.001), vec2(.999))).r); } if (k < .5) discard; gl_FragColor = vec4(1.); }` })); q.frustumCulled = false; sc.add(q); this.mk = { F: M(THREE.FrontSide), D: M(THREE.DoubleSide), t, sc, u, n: 0, cam: null };
    }
    const k = this.mk, w = 240, h = Math.max(8, Math.round(w * this.h / this.w)); const neuf = k.t.height !== h || k.t.width !== w; if (neuf) { k.t.setSize(w, h); k.u.s.value.set(w, h); }
    if (k.n-- <= 0 || k.o !== a.model) { k.n = 45; k.o = a.model; a.near.traverse(o => { if (!o.isMesh) return; const L = [].concat(o.material), ok = L.every(m => m && m.visible && !m.transparent && !m.alphaTest && !m.alphaHash && m.colorWrite && m.depthWrite && m.side !== THREE.BackSide) && !o.isSkinnedMesh && !o.userData.tourne; o.layers.disable(7); o.layers.disable(8); if (ok) o.layers.enable(L.every(m => m.side === THREE.DoubleSide) ? 8 : 7); }); }
    a.cam2.updateMatrixWorld(); a.model.root.updateWorldMatrix(true, false); const P = k.P = k.P || new THREE.Matrix4(), Q = P.copy(a.model.root.matrixWorld).invert().multiply(a.cam2.matrixWorld).elements, V = k.V = k.V || new Float64Array(17).fill(9); let e2 = Math.abs(V[16] - a.cam2.fov * a.cam2.aspect) * 9; for (let i = 0; i < 16; i++) e2 = Math.max(e2, Math.abs(Q[i] - V[i])); // tête immobile dans la cabine : la silhouette ne change pas
    if (e2 > .0008 || k.v-- <= 0 || k.o2 !== a.model || neuf) { k.v = 12; k.o2 = a.model; V.set(Q); V[16] = a.cam2.fov * a.cam2.aspect; this.silhouette(r); }
    r.setRenderTarget(this.rt); r.render(k.sc, this.cam);
  }
  silhouette(r) {
    const a = this.a, k = this.mk;
    const c = a.cam2, l = c.layers.mask, e = a.near.environment, f = a.near.fog, su = r.shadowMap.needsUpdate, S = r.shadowMap.enabled; r.shadowMap.enabled = false; a.near.fog = null; r.setRenderTarget(k.t); r.getClearColor(COL); const al = r.getClearAlpha(); r.setClearColor(0, 1); r.clear(); r.setClearColor(COL, al);
    for (const [m, n] of [[k.F, 7], [k.D, 8]]) { c.layers.set(n); a.near.overrideMaterial = m; r.render(a.near, c); } a.near.overrideMaterial = null; c.layers.mask = l; a.near.fog = f; a.near.environment = e; r.shadowMap.enabled = S; r.shadowMap.needsUpdate = su;
  }
  fin(r) { // agrandit le paysage dans l'image native
    if (!this.rt) return; r.setRenderTarget(null); r.clear(); this.u.m.value = this.rt.texture; this.u.s.value.set(this.rt.width, this.rt.height); r.render(this.sc, this.cam);
  }
  // Vise 60 images par seconde. Moyenne sur une seconde et demie, sans les à-coups isolés ; la définition du paysage descend par paliers, la cabine jamais.
  mesure(raw) {
    const a = this.a; if (raw > .5 || a.phase !== 'fly' || a.paused) { this.F.length = 0; return; } this.F.push(raw); this.ts += raw; if (this.ts < (this.nb < 12 ? .6 : 1.5) || this.F.length < 12) return; /* réglage rapide au début du vol */
    const F = this.F.sort((p, q) => p - q), m = F.length, n = Math.ceil(m * .92); let s = 0; for (let i = 0; i < n; i++) s += F[i]; const ft = s / n, net = F[m >> 3], haut = F[Math.floor(m * .85)]; this.F = []; this.ts = 0; this.vol = this.vol ? lerp(this.vol, ft, .3) : ft;
    if (++this.nb % 5 === 0) a.store.set('ips', { n: Math.round(1 / this.vol), p: [this.pw, this.ph], c: [this.w, this.h], a: a.f.s.short, k: this.k, q: a.set.image, e: 2 });
    if (a.q.has('test') || a.set.fixe || this.nb < 2) return;
    if (ft < .0192) { // fluide : après un moment calme, l'image regagne un cran ; si le cran ne tient pas, il est rendu et l'essai suivant attend deux fois plus longtemps
      this.lent = 0; const h = this.essai; if (h && ++h.n > 3) { this.essai = null; this.att = 4; } if (ft < .0178 && !this.essai && this.k < this.max - .02 && ++this.calme >= this.att) { this.calme = 0; this.essai = { k: this.k, n: 0 }; this.av = null; this.k = Math.min(this.max, this.k * 1.1); } return;
    }
    this.calme = 0; if (++this.lent < (ft > .024 ? 1 : 2)) return; this.lent = 0; // deux mesures lentes de suite
    if (this.essai) { this.k = this.essai.k; this.essai = null; this.att = Math.min(this.att * 2, 64); return; } if (this.fini) return;
    if (this.av && this.av.k !== this.k) { if (ft > this.av.ft * .96) this.vain++; else this.vain = 0; } // le dernier palier a-t-il servi ?
    if (this.vain > 1) { if (ft > .0325 && ft < .0345 && haut - net < .003) { this.k = this.k0; this.fini = 1; return; } /* appareil bridé à 30 images par seconde (économie d'énergie) : inutile de dégrader */ this.vain = 0; this.k = this.av.k; this.av = null; this.butee = 1; }
    if (!this.butee && this.k > this.min + .02) { this.k0 = this.k0 || this.k; this.av = { k: this.k, ft }; this.k = Math.max(this.min, this.k * clamp(Math.sqrt(.0155 / ft), .55, .92)); } else if (this.n < 6) { this.allege(++this.n); if (ft > .026 && this.n < 6) this.allege(++this.n); } else this.fini = 1;
  }
  remet() { this.k = this.max; this.F = []; this.ts = this.nb = this.lent = this.vain = 0; this.av = this.k0 = null; this.butee = this.fini = this.calme = 0; this.att = 4; this.essai = null; }
  mode() { // modes fluides : ce que l'adaptation automatique finirait par retirer l'est dès le départ
    const a = this.a, i = a.set.image, b = a.bld; this.natif = this.finesse; a.terrain.detail = 2 * [.62, .82, 1][a.set.quality] * (a.tel ? .78 : 1) * (i < -1 ? .6 : i < 0 ? .8 : 1); a.terrain.quality = [.62, .82, 1][a.set.quality]; b.R = a.set.quality === 2 && !a.tel ? 3 : 2; a.cars.max = i < 0 ? 0 : [0, 220, 380][a.set.quality]; a.sun2.castShadow = i > -2; if (i >= 0) return;
    b.trees.max = i < -1 ? 1400 : 3000; for (const k of [1, 2, 3]) this.allege(k); this.n = 4; if (i < -1) { this.allege(6); this.n = 6; } b.R = i < -1 ? 1 : 2;
  }
  allege(n) { // ce qui se voit le moins part en premier
    const a = this.a, b = a.bld; if (n === 1) { a.sun2.shadow.mapSize.set(1024, 1024); if (a.sun2.shadow.map) { a.sun2.shadow.map.dispose(); a.sun2.shadow.map = null; } b.shade.visible = false; b.trees.shadeMat().visible = false; } else if (n === 2) { a.grass.n = 0; if (a.grass.m) a.grass.m.visible = false; } else if (n === 3) { b.trees.max /= 2; for (const m of b.trees.g.children) m.geometry.instanceCount >>= 1; } else if (n === 4) a.cars.max = Math.min(a.cars.max || 0, 60); else if (n === 5) a.terrain.detail *= .8; else { a.villes.R *= .6; a.villes.uni.uPort.value = a.villes.R; }
  }
  texte() { const d = (w, h) => `${w.toLocaleString('fr-FR')} × ${h.toLocaleString('fr-FR')}`; return { cabine: d(this.w, this.h), paysage: d(this.pw, this.ph), ips: this.vol ? Math.round(1 / this.vol) : null }; }
}
