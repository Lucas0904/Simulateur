// Marquages peints au sol des aérodromes : axes des voies de circulation, points d'attente avant piste, barres d'arrêt et
// contours des postes. Tracés sur les axes d'OpenStreetMap ; largeurs d'après l'annexe 14 de l'OACI.
import { souffle } from './buildings.js';
import * as THREE from '../vendor/three.module.min.js';
import { RAD, clamp } from './geo.js';
import { brumer } from './brume.js';

const JAUNE = [.83, .52, .02], ROUGE = [.62, .045, .035], BLANC = [.8, .8, .78], PAS = 12;

export class Peinture {
  constructor(app) {
    this.a = app; this.px = { value: .001 }; this.ne = { value: 0 }; this.m = null; this.i = 0;
    const M = this.mat = brumer(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false }), app.terrain.uni), old = M.onBeforeCompile;
    M.onBeforeCompile = (s, r) => {
      old && old(s, r); s.uniforms.uPx = this.px; s.uniforms.uNei = this.ne;
      s.vertexShader = 'attribute vec4 trait; uniform float uPx; varying float vAl; varying vec3 vPe;\n' + s.vertexShader
        // un trait plus fin que le pixel est élargi et pâli d'autant : il ne scintille pas
        .replace('#include <begin_vertex>', 'vec3 transformed = position; float dc = distance((modelMatrix * vec4(position, 1.)).xyz, cameraPosition), lg = max(trait.z, dc * uPx * 1.25); transformed.xz += trait.xy * lg * .5; vAl = trait.z / lg * (1. - smoothstep(1800., 3000., dc)); vPe = vec3(position.xz, trait.w);')
        .replace('#include <project_vertex>', '#include <project_vertex>\n mvPosition.xyz *= .9965; gl_Position = projectionMatrix * mvPosition;');
      s.fragmentShader = 'uniform float uNei; varying float vAl; varying vec3 vPe; float hp(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float np(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(hp(i), hp(i + vec2(1., 0.)), f.x), mix(hp(i + vec2(0., 1.)), hp(i + vec2(1., 1.)), f.x), f.y); }\n' + s.fragmentShader
        // usure : la peinture s'écaille par plaques et se salit de gomme
        .replace('#include <color_fragment>', '#include <color_fragment>\n { float u = np(vPe.xy * 3.1) * .55 + np(vPe.xy * .35) * .45; diffuseColor.a *= vAl * mix(.92, .5, smoothstep(.42, .8, u)) * (1. - uNei); diffuseColor.rgb *= mix(1., .72, np(vPe.xy * .11)); }');
    };
    M.customProgramCacheKey = () => 'peinture';
  }
  ferme() { this.jet = null; if (!this.m) return; this.m.parent && this.m.parent.remove(this.m); this.m.geometry.dispose(); this.m = null; }
  async ouvre(R, g, D, TAILLE) { // tracé en plusieurs images, sans à-coup
    this.ferme(); const jet = this.jet = {}; let lim = await souffle(); const stop = async () => { if (performance.now() > lim) lim = await souffle(); return this.jet !== jet; }; if (await stop()) return; const P = [], T = [], C = [], I = [], d = R.d, com = !!d.c;
    // trait continu passant par des points (x, z), de largeur w
    const trait = (L, w, c) => { let n0 = -1; for (let i = 0; i < L.length; i++) { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, n = P.length / 3; for (const s of [-1, 1]) { P.push(L[i][0], 0, L[i][1]); T.push(nx * s, nz * s, w, s); C.push(...c); } if (n0 >= 0) I.push(n0, n0 + 1, n + 1, n0, n + 1, n); n0 = n; } };
    const droit = (a, b, w, c, plein = 0, vide = 0) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .05) return; const p = t => [a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]; if (plein) { for (let u = 0; u < l; u += plein + vide) trait([p(u), p(Math.min(l, u + plein))], w, c); return; } const n = Math.max(1, Math.ceil(l / PAS)); trait(Array.from({ length: n + 1 }, (_, i) => p(l * i / n)), w, c); };
    const W = R.A.rw.map(r => { const a = R.loc(r.x0, r.y0), b = R.loc(r.x1, r.y1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { a, s: (b[0] - a[0]) / l, c: (b[1] - a[1]) / l, l, w: (r.w || 30) / 2 }; });
    const piste = (x, z) => W.some(q => { const u = (x - q.a[0]) * q.s + (z - q.a[1]) * q.c, v = (z - q.a[1]) * q.s - (x - q.a[0]) * q.c; return u > -5 && u < q.l + 5 && Math.abs(v) < q.w; });
    // axes : chaque arête, coins arrondis entre deux arêtes qui se suivent
    const fin = new Map(), nb = d.n.length / 2, V = Array.from({ length: nb }, () => []), wa = com ? .3 : .15; for (let i = 0; i < d.e.length; i += 3) { const [a, b] = [d.e[i], d.e[i + 1]]; if (a === b || a >= nb || b >= nb) continue; V[a].push(b); V[b].push(a); }
    const pt = i => [R.X[i], R.Z[i]], coin = new Map();
    for (let i = 0; i < nb; i++) { if (V[i].length !== 2) continue; const [a, b] = V[i], o = pt(i), p = pt(a), q = pt(b), l1 = Math.hypot(p[0] - o[0], p[1] - o[1]), l2 = Math.hypot(q[0] - o[0], q[1] - o[1]); if (l1 < 3 || l2 < 3) continue; const cs = ((o[0] - p[0]) * (q[0] - o[0]) + (o[1] - p[1]) * (q[1] - o[1])) / l1 / l2; if (cs > .985 || cs < -.8) continue; coin.set(i, [a, b, Math.min(l1, l2, 44) * .48, l1, l2]); }
    const vers = (i, j, t) => { const a = pt(i), b = pt(j), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]; };
    for (let i = 0; i < d.e.length; i += 3) { if (await stop()) return; const [a, b] = [d.e[i], d.e[i + 1]]; if (a === b || a >= nb || b >= nb) continue; const A = coin.has(a) ? vers(a, b, coin.get(a)[2]) : pt(a), B = coin.has(b) ? vers(b, a, coin.get(b)[2]) : pt(b); if (piste((A[0] + B[0]) / 2, (A[1] + B[1]) / 2) || piste(...A) && piste(...B)) continue; droit(A, B, wa, JAUNE); }
    for (const [i, [a, b, t]] of coin) { if (await stop()) return; const o = pt(i), A = vers(i, a, t), B = vers(i, b, t); if (piste(...o)) continue; trait(Array.from({ length: 7 }, (_, k) => { const u = k / 6, v = 1 - u; return [v * v * A[0] + 2 * u * v * o[0] + u * u * B[0], v * v * A[1] + 2 * u * v * o[1] + u * u * B[1]]; }), wa, JAUNE); }
    // points d'attente avant piste : deux traits pleins côté avion, deux tiretés côté piste
    for (let i = 0; i < d.h.length; i++) { const h = d.h[i], x = h[0] / 10, z = h[1] / 10, r = h[2] * RAD, s = Math.sin(r), c = -Math.cos(r), l = com ? 11 : 6; [0, .6, 1.2, 1.8].forEach((u, k) => { const X = x + s * (u - .9), Z = z + c * (u - .9); droit([X - c * l, Z + s * l], [X + c * l, Z - s * l], .3, JAUNE, k > 1 ? .9 : 0, .9); }); }
    // postes de ligne : barre d'arrêt de la roue avant, contour rouge de l'aire à garder libre
    const S = R.postes.filter(p => p.k < 3 && !p.etroit); for (const p of S) { if (await stop()) return;
      const q = D[TAILLE[p.k]], r = p.h * RAD, s = Math.sin(r), c = -Math.cos(r), o = (u, v) => [p.X + s * u - c * v, p.Z + c * u + s * v]; droit(o(0, -1.6), o(0, 1.6), .3, JAUNE); if (!com) continue;
      let e = q.b / 2 + 4.5; for (const t of S) if (t !== p) { const dx = t.cx - p.cx, dz = t.cz - p.cz, v = Math.abs(dz * s - dx * c); if (Math.abs(dx * s + dz * c) < q.L && v > 8) e = Math.min(e, v / 2 - .3); }
      const av = 7, ar = -q.L * .9 - 4, ep = -q.nez * .45, nz = Math.min(e, 7), K = [o(av, -nz), o(ep, -e), o(ar, -e)], K2 = [o(av, -nz), o(av, nz), o(ep, e), o(ar, e)]; for (const k of [K, K2]) for (let i = 1; i < k.length; i++) droit(k[i - 1], k[i], .2, ROUGE);
    }
    lim = await souffle(); if (this.jet !== jet || !P.length) return; const n = P.length / 3; for (let i = 0; i < n; i++) P[i * 3 + 1] = R.A.elev; const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('trait', new THREE.Float32BufferAttribute(T, 4)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => i % 3 === 1 ? 1 : 0), 3)); G.setIndex(I);
    this.m = new THREE.Mesh(G, this.mat); this.mat.side = THREE.DoubleSide; this.m.frustumCulled = false; this.m.renderOrder = 2; g.add(this.m); this.i = 0; this.R = R; this.prets = 0;
  }
  // hauteurs revues par petits paquets : le relief se précise en arrivant
  update(cam, haut, blanc) {
    if (!this.m) return; this.px.value = 2 * Math.tan(cam.fov * RAD / 2) / haut; this.ne.value = clamp(blanc * 1.4, 0, 1); const p = this.m.geometry.attributes.position, A = p.array, n = p.count, T = this.a.terrain, R = this.R, k = this.prets < n ? 1500 : 160;
    for (let q = 0; q < k; q += 2) { const i = this.i; this.i = (i + 2) % n; const [x, y] = R.merc(A[i * 3], A[i * 3 + 2]), h = T.height(x, y) + .04; if (Math.abs(h - A[i * 3 + 1]) > .01) { A[i * 3 + 1] = A[i * 3 + 4] = h; this.neuf = 1; } } this.prets += k; if (this.neuf && this.a.fr % 16 === 0) { this.neuf = 0; p.needsUpdate = true; } // près d'un mégaoctet à Roissy : envoyé seulement quand une hauteur a changé
  }
}
