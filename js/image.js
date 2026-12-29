// Définition de l'image : la cabine, les écrans et la tête haute sont toujours dessinés à la définition native de l'appareil.
// Seul le paysage passe par une image intermédiaire, plus petite quand l'appareil peine, puis agrandie sans perdre les contours.
import * as THREE from 'three';
import { clamp, lerp } from './geo.js';

export class Image3D {
  constructor(app) {
    this.a = app; this.natif = Math.min(devicePixelRatio || 1, app.tel ? 2.5 : 2); this.remet(); this.n = 0; const v = app.store.get('ips', null); if (v && v.k && v.q === app.set.quality && !app.set.fixe) this.k = clamp(v.k * (v.n > 57 ? 1.12 : 1), this.min, this.max); /* reprend le réglage trouvé au dernier vol, un cran au-dessus s'il était fluide */ this.w = this.h = 1; this.rt = null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.u = { m: { value: null }, s: { value: new THREE.Vector2(1, 1) } }; this.cam = new THREE.Camera(); this.sc = new THREE.Scene();
    // filtre de Catmull et Rom en cinq lectures, borné par les pixels voisins pour éviter les halos
    const q = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: this.u, vertexShader: 'varying vec2 v; void main(){ v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; uniform sampler2D m; uniform vec2 s; varying vec2 v;
void main(){ vec2 p = v * s, c = floor(p - .5) + .5, f = p - c, f2 = f * f, f3 = f2 * f, w0 = -.5 * f3 + f2 - .5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1., w3 = .5 * f3 - .5 * f2, w2 = 1. - w0 - w1 - w3, w = w1 + w2, i = 1. / s, a = (c + w2 / w) * i, b = (c - 1.) * i, d = (c + 2.) * i;
  vec3 z = texture2D(m, a).rgb, n = texture2D(m, vec2(a.x, b.y)).rgb, o = texture2D(m, vec2(b.x, a.y)).rgb, e = texture2D(m, vec2(d.x, a.y)).rgb, r = texture2D(m, vec2(a.x, d.y)).rgb; float A = w.x * w.y, N = w.x * w0.y, O = w0.x * w.y, E = w3.x * w.y, R = w.x * w3.y;
  vec3 x = (z * A + n * N + o * O + e * E + r * R) / (A + N + O + E + R), lo = min(z, min(min(n, o), min(e, r))), hi = max(z, max(max(n, o), max(e, r))); gl_FragColor = vec4(clamp(x, lo, hi), 1.); }` })); q.frustumCulled = false; this.sc.add(q);
  }
  get max() { return [.62, .8, 1][this.a.set.quality]; } // part de la définition native laissée au paysage
  get min() { return Math.min(this.max, this.a.tel ? .42 : .45); }
  taille(w, h) { this.w = Math.round(w * this.natif); this.h = Math.round(h * this.natif); }
  get pw() { return Math.round(this.w * this.k); }
  get ph() { return Math.round(this.h * this.k); }
  debut(r) { // avant le paysage
    if (this.k > .97) { if (this.rt) { this.rt.dispose(); this.rt = null; } r.setRenderTarget(null); r.clear(); return; }
    const w = this.pw, h = this.ph; if (!this.rt) { const t = this.rt = new THREE.WebGLRenderTarget(w, h, { samples: this.a.set.quality ? 4 : 2, stencilBuffer: true }); t.texture.generateMipmaps = false; t.texture.colorSpace = THREE.SRGBColorSpace; t.texture.internalFormat = 'RGBA8'; t.isXRRenderTarget = true; } // valeurs déjà prêtes pour l'écran, comme dans l'image finale
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); r.setRenderTarget(this.rt); r.clear();
  }
  fin(r) { // agrandit le paysage dans l'image native
    if (!this.rt) return; r.setRenderTarget(null); r.clear(); this.u.m.value = this.rt.texture; this.u.s.value.set(this.rt.width, this.rt.height); r.render(this.sc, this.cam);
  }
  // Vise 60 images par seconde. Moyenne sur une seconde et demie, sans les à-coups isolés ; la définition du paysage descend par paliers, la cabine jamais.
  mesure(raw) {
    const a = this.a; if (raw > .5 || a.phase !== 'fly' || a.paused) { this.F.length = 0; return; } this.F.push(raw); this.ts += raw; if (this.ts < 1.5 || this.F.length < 20) return;
    const F = this.F.sort((p, q) => p - q), m = F.length, n = Math.ceil(m * .92); let s = 0; for (let i = 0; i < n; i++) s += F[i]; const ft = s / n, net = F[m >> 3], haut = F[Math.floor(m * .85)]; this.F = []; this.ts = 0; this.vol = this.vol ? lerp(this.vol, ft, .3) : ft;
    if (++this.nb % 5 === 0) a.store.set('ips', { n: Math.round(1 / this.vol), p: [this.pw, this.ph], c: [this.w, this.h], a: a.f.s.short, k: this.k, q: a.set.quality });
    if (a.q.has('test') || a.set.fixe || this.nb < 3 || this.fini) return; if (ft < .0192) { this.lent = 0; return; } if (++this.lent < 2) return; this.lent = 0; // deux mesures lentes de suite
    if (this.av && this.av.k !== this.k) { if (ft > this.av.ft * .96) this.vain++; else this.vain = 0; } // le dernier palier a-t-il servi ?
    if (this.vain > 1) { if (ft > .0325 && ft < .0345 && haut - net < .003) { this.k = this.k0; this.fini = 1; return; } /* appareil bridé à 30 images par seconde (économie d'énergie) : inutile de dégrader */ this.vain = 0; this.k = this.av.k; this.av = null; this.butee = 1; }
    if (!this.butee && this.k > this.min + .02) { this.k0 = this.k0 || this.k; this.av = { k: this.k, ft }; this.k = Math.max(this.min, this.k * clamp(Math.sqrt(.0155 / ft), .72, .92)); } else if (this.n < 6) this.allege(++this.n); else this.fini = 1;
  }
  remet() { this.k = this.max; this.F = []; this.ts = this.nb = this.lent = this.vain = 0; this.av = this.k0 = null; this.butee = this.fini = 0; }
  allege(n) { // ce qui se voit le moins part en premier
    const a = this.a, b = a.bld; if (n === 1) { a.sun2.shadow.mapSize.set(1024, 1024); if (a.sun2.shadow.map) { a.sun2.shadow.map.dispose(); a.sun2.shadow.map = null; } b.shade.visible = false; b.trees.shadeMat().visible = false; } else if (n === 2) { a.grass.n = 0; if (a.grass.m) a.grass.m.visible = false; } else if (n === 3) { b.trees.max /= 2; for (const m of b.trees.g.children) m.geometry.instanceCount >>= 1; } else if (n === 4) a.cars.max = Math.min(a.cars.max || 0, 60); else if (n === 5) a.terrain.detail *= .8; else { a.villes.R *= .6; a.villes.uni.uPort.value = a.villes.R; }
  }
  texte() { const d = (w, h) => `${w.toLocaleString('fr-FR')} × ${h.toLocaleString('fr-FR')}`; return { cabine: d(this.w, this.h), paysage: d(this.pw, this.ph), ips: this.vol ? Math.round(1 / this.vol) : null }; }
}
