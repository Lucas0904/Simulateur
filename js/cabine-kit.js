// Outils de construction des cabines : repère de la planche en mètres (x vers la gauche, y vers le haut, z vers le nez),
// matières à grain, plaques gravées, interrupteurs, boutons, coque percée de vitres. Les pièces fixes sont réunies par matière.
import * as THREE from '../vendor/three.module.min.js';
import { decoupe } from './champ.js';
import { RAD, clamp, lerp } from './geo.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
const SANS = '"Helvetica Neue", Arial, sans-serif';

// ---------- matières ----------
// Normales tirées d'un champ de hauteur : plastique grenu, cuir à pores, moquette.
function grain(kind, n = 256) {
  const H = new Float32Array(n * n); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647, at = (x, y) => ((y % n + n) % n) * n + (x % n + n) % n;
  const dot = (cx, cy, R, a) => { const q = Math.ceil(R); for (let y = -q; y <= q; y++) for (let x = -q; x <= q; x++) { const d = Math.hypot(x, y) / R; if (d < 1) H[at(cx + x, cy + y)] += a * (1 - d * d); } };
  if (kind === 'cuir') { // cellules irrégulières séparées par des plis
    const P = Array.from({ length: 420 }, () => [r() * n, r() * n]), B = 16, C = Array.from({ length: B * B }, () => []); P.forEach(p => C[(p[1] / n * B | 0) * B + (p[0] / n * B | 0)].push(p));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let a = 9e9, b = 9e9; const bx = x / n * B | 0, by = y / n * B | 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) for (const p of C[((by + j + B) % B) * B + (bx + i + B) % B]) { let dx = Math.abs(p[0] - x), dy = Math.abs(p[1] - y); dx = Math.min(dx, n - dx); dy = Math.min(dy, n - dy); const d = Math.hypot(dx, dy); if (d < a) { b = a; a = d; } else if (d < b) b = d; } H[y * n + x] = Math.min(1, (b - a) / 4) * 1.5; }
  } else if (kind === 'tapis') for (let i = 0; i < 9000; i++) dot(r() * n | 0, r() * n | 0, 2.2, r() * 2);
  else for (let i = 0; i < 5200; i++) dot(r() * n | 0, r() * n | 0, 1.6 + r() * 1.8, .25 + r() * .5);
  const c = canvas(n, n), x = c.getContext('2d'), d = x.createImageData(n, n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = H[at(i - 1, j)] - H[at(i + 1, j)], b = H[at(i, j + 1)] - H[at(i, j - 1)], l = Math.hypot(a, b, 2), k = (j * n + i) * 4; d.data[k] = 127 + a / l * 127; d.data[k + 1] = 127 + b / l * 127; d.data[k + 2] = 127 + 2 / l * 127; d.data[k + 3] = 255; }
  x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.channel = 1; return t;
}
const GR = {}; const gr = k => GR[k] || (GR[k] = grain(k));

// Dalle d'écran : l'image réduite est prise un peu plus fine que d'ordinaire, pour garder des chiffres nets.
export function dalle(t, o = {}) { const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false, ...o }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vMapUv, -1.);'); }; m.customProgramCacheKey = () => 'dalle'; return m; }
export class Kit {
  constructor(o) { // o.eye : œil dans le repère de la planche ; o.sol, o.jour : hauteurs du plancher et des vitres pour l'ombre d'ambiance
    this.eye = o.eye; this.root = new THREE.Group(); this.C = new THREE.Group(); this.C.rotation.y = Math.PI; this.C.position.set(o.eye[0], -o.eye[1], o.eye[2]); this.root.add(this.C);
    this.u = { uCI: { value: new THREE.Matrix4() }, uAO: { value: new THREE.Vector4(o.sol, o.jour, o.nez, o.casq) } }; this.lots = new Map(); this.glow = []; this.anim = []; this.mats = []; this.zones = []; this.amb = o.amb || 4.6;
  }
  // Matière : couleur, rugosité, grain éventuel (échelle dans uv1, en mètres) et ombre d'ambiance selon la place dans la cabine.
  mat(c, r = .75, m = .02, o = {}) {
    const { grain: g, relief = .5, ...x } = o, M = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...x }); if (g) { M.normalMap = gr(g); M.normalScale.set(relief, relief); } this.mats.push(M);
    M.onBeforeCompile = s => { Object.assign(s.uniforms, this.u); s.vertexShader = 'uniform mat4 uCI; varying vec3 vCk; varying vec3 vCn;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vCk = (uCI * modelMatrix * vec4(transformed, 1.)).xyz; vCn = mat3(uCI) * mat3(modelMatrix) * objectNormal;');
      s.fragmentShader = 'uniform vec4 uAO; varying vec3 vCk; varying vec3 vCn;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef USE_EMISSIVEMAP
          totalEmissiveRadiance *= mix(.16, 1., smoothstep(.42, .75, dot(emissiveColor.rgb, vec3(.3, .6, .1))) + step(.3, max(emissiveColor.r, emissiveColor.g) - emissiveColor.b)); // seules les gravures brillent, pas la plaque
        #endif`).replace('#include <aomap_fragment>', `
        { vec3 n = normalize(vCn) * faceDirection; float h = smoothstep(uAO.x, uAO.y, vCk.y), a = mix(.6, 1., h * h); // la lumière vient des vitres
          float sous = smoothstep(uAO.z - .5, uAO.z + .05, vCk.z) * (1. - smoothstep(uAO.w - .06, uAO.w, vCk.y)); a *= mix(1., .72, sous * (1. - h * .6)) * mix(.78, 1., n.y * .5 + .5);
          reflectedLight.indirectDiffuse *= a * ${this.amb.toFixed(2)}; reflectedLight.indirectSpecular *= a * 1.6; }`); }; M.customProgramCacheKey = () => 'cabine' + this.amb; return M;
  }
  // Ajoute une pièce fixe : géométrie, matière, place, rotation (rx, ry, rz). ry = PI tourne la face vers le pilote.
  put(g, m, p = [0, 0, 0], rot, s) { const M = new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0]), 'YXZ')), s ? V(...s) : V(1, 1, 1)); return this.lot(g, m, M); }
  lot(g, m, M) { if (!this.lots.has(m)) this.lots.set(m, []); this.lots.get(m).push([g, M]); return g; }
  // Regroupe les pièces fixes ; à appeler une fois tout posé.
  fin() {
    // tout ce qui ne bouge jamais rejoint les pièces fixes (un groupe mobile porte userData.mv)
    this.root.updateMatrixWorld(true); const inv = this.C.matrixWorld.clone().invert(), fixes = []; const vu = (o, mv) => { mv = mv || o.userData.mv; if (o.isMesh && !mv && o.material.isMeshStandardMaterial && !o.material.transparent) fixes.push(o); for (const c of o.children) vu(c, mv); }; vu(this.C, 0); for (const o of fixes) { this.lot(o.geometry, o.material, inv.clone().multiply(o.matrixWorld)); o.removeFromParent(); }
    if (this.at) this.at.t.needsUpdate = true;
    for (const [m, L] of this.lots) {
      let n = 0, k = 0; for (const [g] of L) { n += g.attributes.position.count; k += g.index ? g.index.count : g.attributes.position.count; }
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), W = new Float32Array(n * 2), I = new (n > 65535 ? Uint32Array : Uint16Array)(k), v = V(0, 0, 0), q = new THREE.Matrix3(); let a = 0, b = 0;
      for (const [g, M] of L) { const gp = g.attributes.position, gn = g.attributes.normal, gu = g.attributes.uv, g1 = g.attributes.uv1; q.getNormalMatrix(M); const mir = M.determinant() < 0;
        for (let i = 0; i < gp.count; i++) { const j = a + i; v.fromBufferAttribute(gp, i).applyMatrix4(M); P.set([v.x, v.y, v.z], j * 3); const p = [v.x, v.y, v.z]; v.fromBufferAttribute(gn, i).applyMatrix3(q).normalize(); N.set([v.x, v.y, v.z], j * 3); if (gu) U.set([gu.getX(i), gu.getY(i)], j * 2); const X = Math.abs(v.x), Y = Math.abs(v.y), Z = Math.abs(v.z); W.set(g1 ? [g1.getX(i), g1.getY(i)] : X > Y && X > Z ? [p[2] * 15, p[1] * 15] : Y > Z ? [p[0] * 15, p[2] * 15] : [p[0] * 15, p[1] * 15], j * 2); }
        const c = g.index ? g.index.count : gp.count; for (let i = 0; i < c; i += 3) { const T = [0, 1, 2].map(t => (g.index ? g.index.getX(i + t) : i + t) + a); I.set(mir ? [T[0], T[2], T[1]] : T, b + i); } a += gp.count; b += c; }
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.BufferAttribute(U, 2)); G.setAttribute('uv1', new THREE.BufferAttribute(W, 2)); G.setIndex(new THREE.BufferAttribute(I, 1));
      const o = new THREE.Mesh(G, m); o.frustumCulled = false; o.castShadow = !m.transparent; o.receiveShadow = true; this.C.add(...decoupe(o));
    } this.lots.clear();
    this.C.traverse(o => { if (o.isMesh && !o.material.transparent && !o.material.isMeshBasicMaterial) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); o.castShadow = o.geometry.boundingSphere.radius > .02; o.receiveShadow = true; } });
  }
  // Pièce mobile : groupe placé dans le repère, face vers le pilote si tilt est donné (0 : verticale, positif : penchée vers le haut).
  mob(p, tilt, par) { const G = new THREE.Group(); G.position.set(...p); if (tilt !== undefined) { G.rotation.order = 'YXZ'; G.rotation.set(-tilt, Math.PI, 0); } (par || this.C).add(G); return G; }
  mesh(g, m, p, rot, par) { this.uv1(g); const o = new THREE.Mesh(g, m); if (p) o.position.set(...p); if (rot) o.rotation.set(...rot); (par || this.C).add(o); return o; }
  uv1(g) { if (g.attributes.uv1) return; const p = g.attributes.position, a = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { a[i * 2] = (p.getX(i) + p.getZ(i) * .7) * 15; a[i * 2 + 1] = (p.getY(i) + p.getZ(i) * .7) * 15; } g.setAttribute('uv1', new THREE.BufferAttribute(a, 2)); }

  // Plaque gravée : le dessin se fait en millimètres, origine en haut à gauche vue du pilote. Rend le groupe et la conversion mm -> locale.
  plaque(p, tilt, w, h, o = {}) {
    const D = o.d || 3.2, cv = canvas(w * D, h * D), c = cv.getContext('2d'); c.scale(D, D); c.fillStyle = o.c || '#34383c'; c.fillRect(0, 0, w, h); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = this.mat(0xffffff, o.r ?? .62, .02, { map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0, grain: 'plastique', relief: .25 }); this.glow.push(m); const G = this.mob(p, tilt, o.par);
    if (o.ry) G.rotation.y += o.ry; this.mesh(bloc(w / 1000, h / 1000, o.e || .004, o.b ?? .0015), this.socle || (this.socle = this.mat(0x1d2022, .7, .05)), [0, 0, -(o.e || .004) / 2 - .0002], null, G); this.mesh(new THREE.PlaneGeometry(w / 1000, h / 1000), m, null, null, G);
    const K = { G, c, t, w, h, L: (x, y) => [x / 1000 - w / 2000, h / 2000 - y / 1000], fini: () => { t.needsUpdate = true; } };
    K.txt = (s, x, y, q = 2.4, col = '#e9ecee', al = 'center', wt = 600) => { c.fillStyle = col; c.textAlign = al; c.textBaseline = 'middle'; c.font = `${wt} ${q * 1.18}px ${SANS}`; c.fillText(s, x, y); };
    K.cadre = (x, y, W, H, tit, col = '#c9ced2', q = 2.4) => { c.strokeStyle = col; c.lineWidth = .3; c.beginPath(); c.roundRect(x, y, W, H, 1.6); c.stroke(); if (tit) { c.font = `600 ${q}px ${SANS}`; const z = c.measureText(tit).width + 3; c.fillStyle = o.c || '#34383c'; c.fillRect(x + W / 2 - z / 2, y - 1.5, z, 3); K.txt(tit, x + W / 2, y, q, col); } };
    K.vis = (x, y, r = 1.7) => { const g = c.createRadialGradient(x - r * .3, y - r * .3, 0, x, y, r); g.addColorStop(0, '#5a6066'); g.addColorStop(1, '#17191b'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.strokeStyle = '#0b0c0d'; c.lineWidth = r * .3; c.beginPath(); c.moveTo(x - r * .6, y - r * .35); c.lineTo(x + r * .6, y + r * .35); c.stroke(); };
    return K;
  }
  zone(o, p, r, a) { this.zones.push({ o, p: V(...p), r, a }); } // endroit touchable : objet porteur, point, rayon, commande (toucher.js)
  // Interrupteur à levier ; pos() rend -1 (bas), 0 ou 1 (haut).
  levier(K, x, y, pos, o = {}) {
    if (o.a) this.zone(K.G, [...K.L(x, y), .012], .009 * (o.e || 1), o.a); const chrome = this.chrome || (this.chrome = this.mat(0xe4e7ea, .34, .55)), [X, Y] = K.L(x, y), G = new THREE.Group(); G.position.set(X, Y, 0); K.G.add(G); const e = o.e || 1;
    this.mesh(new THREE.CylinderGeometry(.0055 * e, .0055 * e, .0024, 6).rotateX(Math.PI / 2), chrome, [0, 0, .0012], null, G); this.mesh(new THREE.CylinderGeometry(.0036 * e, .0042 * e, .005, 20).rotateX(Math.PI / 2), chrome, [0, 0, .004], null, G);
    const L = new THREE.Group(); L.position.z = .005; G.add(L); if (pos.length) L.userData.mv = 1; else L.rotation.x = -pos() * .42; this.mesh(new THREE.LatheGeometry([[.0013, 0], [.0019, .008], [.0027, .015], [.0029, .018], [.0021, .0204], [0, .021]].map(a => new THREE.Vector2(a[0] * e, a[1] * e)), 14).rotateX(Math.PI / 2), o.m || chrome, null, null, L);
    if (pos.length) this.anim.push((f, S, dt) => { const v = -pos(f, S) * .42; L.rotation.x += (v - L.rotation.x) * Math.min(1, dt * 14); }); return L;
  }
  // Bouton poussoir éclairé ; allume() rend 0 ou 1.
  bouton(K, x, y, w, h, t, allume, o = {}) {
    if (o.a) this.zone(K.G, [...K.L(x, y), .003], Math.max(w, h) / 2000, o.a);
    const [X, Y] = K.L(x, y), D = o.D || this.D || 7, N = this.N || 1024, A = this.at || (this.at = { cv: canvas(N, N), x: 0, y: 0, h: 0 }), W = Math.ceil(w * D), H = Math.ceil(h * D), c = A.cv.getContext('2d'); if (!A.m) { A.t = new THREE.CanvasTexture(A.cv); A.t.colorSpace = THREE.SRGBColorSpace; A.t.anisotropy = 4; A.m = this.mat(0xffffff, .5, .02, { map: A.t, emissive: 0xffffff, emissiveMap: A.t, emissiveIntensity: 0 }); this.glow.push(A.m); }
    if (A.x + W + 4 > N) { A.x = 0; A.y += A.h + 4; A.h = 0; } const ax = A.x, ay = A.y; A.x += W + 4; A.h = Math.max(A.h, H); c.save(); c.translate(ax, ay); c.scale(D, D); c.fillStyle = o.c || '#34383c'; c.fillRect(0, 0, w, h); c.fillStyle = o.tc || '#eef1f3'; c.textAlign = 'center'; c.textBaseline = 'middle'; const L = [].concat(t); L.forEach((s, i) => { let q = o.q || Math.min(2.6, h * .42); c.font = `700 ${q}px ${SANS}`; const z = c.measureText(s).width; if (z > w - .8) c.font = `700 ${q * (w - .8) / z}px ${SANS}`; c.fillText(s, w / 2, h * (i + .5) / L.length + (allume ? h * .1 : 0)); });
    c.restore(); const pg = new THREE.PlaneGeometry((w - .5) / 1000, (h - .5) / 1000), uv = pg.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, (ax + 1 + uv.getX(i) * (W - 2)) / N, 1 - (ay + 1 + (1 - uv.getY(i)) * (H - 2)) / N); this.mesh(bloc(w / 1000, h / 1000, .003, .0007), this.touche || (this.touche = this.mat(0x34383c, .55)), [X, Y, .0014], null, K.G); this.mesh(pg, A.m, [X, Y, .00305], null, K.G);
    if (allume) { const l = new THREE.MeshBasicMaterial({ color: o.l || 0x39ff5a, toneMapped: false }), b = this.mesh(new THREE.PlaneGeometry(w * .4 / 1000, .0009), l, [X, Y + h * .34 / 1000, .0032], null, K.G); this.anim.push((f, S) => { b.visible = !!allume(f, S); }); }
  }
  // Afficheur à chiffres, redessiné seulement quand le texte change.
  afficheur(K, x, y, w, h, texte, col = '#ffb347') {
    const [X, Y] = K.L(x, y), cv = canvas(w * 8, h * 8), c = cv.getContext('2d'), t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; let v = null; this.mesh(new THREE.PlaneGeometry(w / 1000, h / 1000), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), [X, Y, .0006], null, K.G);
    this.anim.push((f, S) => { const s = texte(f, S); if (s === v) return; v = s; c.fillStyle = '#050607'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = col; c.font = `600 ${h * 6}px Menlo, Consolas, monospace`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, cv.width / 2, cv.height / 2 + 2, cv.width - 8); t.needsUpdate = true; });
  }
  // Bouton rotatif moleté ; tour() rend l'angle en degrés.
  rotatif(K, x, y, r, tour, o = {}) {
    if (o.a) this.zone(K.G, [...K.L(x, y), .008], r / 900, o.a);
    const [X, Y] = K.L(x, y), G = new THREE.Group(); G.position.set(X, Y, 0); K.G.add(G); const h = (o.h || r * 1.5) / 1000, R = r / 1000, n = 48, P = []; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, q = R * (i % 2 ? .93 : 1); P.push(new THREE.Vector2(Math.cos(a) * q, Math.sin(a) * q)); }
    this.mesh(new THREE.ExtrudeGeometry(new THREE.Shape(P), { depth: h * .8, bevelEnabled: true, bevelSize: -R * .09, bevelThickness: h * .1, bevelSegments: 2, steps: 1, bevelOffset: 0 }), o.m || this.moleté || (this.moleté = this.mat(0x2b2e31, .48, .1)), [0, 0, h * .1], null, G);
    if (o.d) this.rotatif(K, x, y, r * .58, null, { h: h * 1000 * 1.75, m: o.m2 }); else this.mesh(new THREE.PlaneGeometry(R * .14, R * .8), this.blanc || (this.blanc = this.mat(0xe8ebed, .6)), [0, R * .5, h * 1.0015 + .0002], null, G);
    if (tour && !tour.length) G.rotation.z = -tour() * RAD; else if (tour) G.userData.mv = 1, this.anim.push((f, S) => { G.rotation.z = -tour(f, S) * RAD; }); return G;
  }
  // Écran vivant ; dalle posée dans un groupe face au pilote.
  ecran(L, p, tilt, w, h, draw, px, o = {}) {
    const cv = canvas(px, px * h / w), t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const G = o.G || this.mob(p, tilt), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), dalle(t)); m.position.set(o.x || 0, o.y || 0, o.z ?? .001); G.add(m); const s = { cv, c: cv.getContext('2d'), t, draw, m, ...(o.rare ? { rare: 1 } : {}) }; L.push(s); return s;
  }
  tick(f, S, dt, night) { this.root.updateWorldMatrix(true, false); this.C.updateWorldMatrix(true, false); this.u.uCI.value.copy(this.C.matrixWorld).invert(); for (const a of this.anim) a(f, S, dt); for (const m of this.glow) m.emissiveIntensity = night * .42; }
}

// ---------- formes ----------
export function bloc(w, h, d, r = .004, s = 2) { // boîte aux arêtes adoucies, centrée
  r = Math.min(r, w / 2.01, h / 2.01, d / 2.01); const S = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r; S.absarc(a, b, 1e-5, 0, Math.PI / 2); S.absarc(-a, b, 1e-5, Math.PI / 2, Math.PI); S.absarc(-a, -b, 1e-5, Math.PI, 1.5 * Math.PI); S.absarc(a, -b, 1e-5, 1.5 * Math.PI, 2 * Math.PI);
  const g = new THREE.ExtrudeGeometry(S, { depth: Math.max(1e-5, d - 2 * r), bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: s, curveSegments: 3 }); return g.translate(0, 0, -(d - 2 * r) / 2);
}
export function coussin(w, h, d, e = 5, puff = .012, n = 12) { // bloc de mousse gainé : super-ellipsoïde légèrement bombé
  const g = new THREE.BoxGeometry(2, 2, 2, n, n, Math.max(4, n >> 1)), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i), p.getZ(i)), l = (Math.abs(v.x) ** e + Math.abs(v.y) ** e + Math.abs(v.z) ** e) ** (1 / e); v.divideScalar(l); const b = 1 + puff / d * (1 - v.x * v.x) * (1 - v.y * v.y); p.setXYZ(i, v.x * w / 2, v.y * h / 2, v.z * d / 2 * b); } g.computeVertexNormals(); lisse(g); return g;
}
export function lisse(g) { // soude les normales des sommets confondus
  const p = g.attributes.position, n = g.attributes.normal, M = new Map(); const key = i => `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`; for (let i = 0; i < p.count; i++) { const k = key(i), a = M.get(k) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); M.set(k, a); } for (let i = 0; i < p.count; i++) { const a = M.get(key(i)), l = Math.hypot(...a) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); } return g;
}
export function gaine(pts, rad, n = 14, seg = 40) { // boudin de section elliptique variable : rad = [[a, b], …] répartis le long de la courbe
  const C = new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'centripetal'), F = C.computeFrenetFrames(seg, false), P = [], N = [], U = [], I = []; let up = F.normals[0].clone();
  for (let i = 0; i <= seg; i++) { const t = i / seg, o = C.getPointAt(t), T = F.tangents[i]; up.addScaledVector(T, -up.dot(T)).normalize(); const B = T.clone().cross(up), q = t * (rad.length - 1), k = Math.min(rad.length - 2, Math.floor(q)), a = lerp(rad[k][0], rad[k + 1][0], q - k), b = lerp(rad[k][1], rad[k + 1][1], q - k); for (let j = 0; j <= n; j++) { const w = j / n * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w); const v = o.clone().addScaledVector(up, c * a).addScaledVector(B, s * b), m = up.clone().multiplyScalar(c / a).addScaledVector(B, s / b).normalize(); P.push(v.x, v.y, v.z); N.push(m.x, m.y, m.z); U.push(t, j / n); } }
  for (let i = 0; i < seg; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const [i, f] of [[0, 1], [seg, 0]]) { const o = C.getPointAt(i / seg), T = F.tangents[i].clone().multiplyScalar(f ? -1 : 1), c = P.length / 3; P.push(o.x, o.y, o.z); N.push(T.x, T.y, T.z); U.push(0, 0); for (let j = 0; j <= n; j++) { const k = (i * (n + 1) + j) * 3; P.push(P[k], P[k + 1], P[k + 2]); N.push(T.x, T.y, T.z); U.push(0, 0); if (j < n) f ? I.push(c, c + 2 + j, c + 1 + j) : I.push(c, c + 1 + j, c + 2 + j); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}
export function nappe(R, uv = 1) { // surface tendue entre des rangées de points de même longueur
  const n = R[0].length, P = [], U = [], I = []; R.forEach((r, i) => r.forEach((p, j) => { P.push(...p); U.push(j / (n - 1), i / (R.length - 1)); })); for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; I.push(a, a + 1, b, a + 1, b + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// ---------- coque ----------
// Sections [z, centre y, demi-largeur, demi-hauteur, exposant], du nez vers l'arrière. Les vitres se découpent dans l'image (transparence franche).
export class Coque {
  constructor(secs, th = 2.95) { this.s = secs; this.z0 = secs[0][0]; this.z1 = secs[secs.length - 1][0]; this.th = th; }
  sec(z) { const s = this.s; let i = 0; while (i < s.length - 2 && z < s[i + 1][0]) i++; const a = s[i], b = s[i + 1], t = clamp((a[0] - z) / (a[0] - b[0]), 0, 1), g = k => { const p = s[Math.max(0, i - 1)][k], q = s[Math.min(s.length - 1, i + 2)][k]; return .5 * (2 * a[k] + (b[k] - p) * t + (2 * p - 5 * a[k] + 4 * b[k] - q) * t * t + (3 * a[k] - p - 3 * b[k] + q) * t * t * t); }; return [z, g(1), g(2), g(3), lerp(a[4], b[4], t)]; }
  pt(z, th) { const [, cy, w, h, n] = this.sec(z), s = Math.sin(th), c = Math.cos(th), e = 2 / n; return [Math.sign(s) * Math.abs(s) ** e * w, cy + Math.sign(c) * Math.abs(c) ** e * h, z]; }
  ang(z, o) { const [, cy, w, h, n] = this.sec(z); if (o.x !== undefined) return Math.asin(clamp(Math.abs(o.x) / w, 0, 1) ** (n / 2)); const q = clamp((o.y - cy) / h, -1, 1); return Math.acos(Math.sign(q) * Math.abs(q) ** (n / 2)); } // angle depuis le sommet
  geo(nz = 60, nt = 72) { const R = []; for (let i = 0; i <= nz; i++) { const z = lerp(this.z0, this.z1, i / nz), r = []; for (let j = 0; j <= nt; j++) r.push(this.pt(z, lerp(-this.th, this.th, j / nt))); R.push(r); } const g = nappe(R), W = []; for (let i = 0; i <= nz; i++) for (let j = 0; j <= nt; j++) W.push(j / nt * this.th * 2 * .6 * 14, i / nz * (this.z0 - this.z1) * 14); g.setAttribute('uv1', new THREE.Float32BufferAttribute(W, 2)); return g; }
  // Contour d'une vitre : points [z, {x} ou {y}], côté s, coins arrondis de r mètres. Rend une boucle de points [z, angle].
  boucle(L, s, r = .04) { const P = L.map(([z, o]) => [z, s * this.ang(z, o)]), n = P.length, R = [], k = .6; for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], la = Math.hypot(a[0] - b[0], (a[1] - b[1]) * k), lc = Math.hypot(c[0] - b[0], (c[1] - b[1]) * k), q = Math.min(r, la * .45, lc * .45), A = b.map((v, j) => v + (a[j] - v) * q / la), C = b.map((v, j) => v + (c[j] - v) * q / lc); for (let t = 0; t <= 6; t++) { const u = t / 6; R.push(b.map((v, j) => A[j] * (1 - u) * (1 - u) + 2 * u * (1 - u) * v + C[j] * u * u)); } } const Q = []; for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length], m = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], (a[1] - b[1]) * k) / .05)); for (let t = 0; t < m; t++) Q.push(a.map((v, j) => lerp(v, b[j], t / m))); } return Q; }
  jonc(B, r, dedans = 0) { const n = B.length, P = B.map(([z, t]) => this.pt(z, t)); P.push(P[0], P[1]); return gaine(P.map(p => { const [, cy] = this.sec(p[2]), d = V(-p[0], cy - p[1], 0).normalize(); return [p[0] + d.x * dedans, p[1] + d.y * dedans, p[2]]; }), [[r, r], [r, r]], 8, n * 2); }
  image(W, H, peint, boucles) { const cv = canvas(W, H), c = cv.getContext('2d'), X = t => (t + this.th) / (2 * this.th) * W, Y = z => (this.z0 - z) / (this.z0 - this.z1) * H; peint(c, X, Y, W, H); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; for (const B of boucles) { c.beginPath(); B.forEach(([z, t], i) => i ? c.lineTo(X(t), Y(z)) : c.moveTo(X(t), Y(z))); c.closePath(); c.fill(); } const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false; return t; }
}
