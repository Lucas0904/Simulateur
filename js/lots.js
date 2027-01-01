// Cabine en lots : les petites pièces d'un modèle (aiguilles, boutons, vis, cadrans) sont réunies, et chacune garde son mouvement, son image et sa lueur.
// Un DR400 passe ainsi d'environ 220 dessins par image à une trentaine, et autant pour son ombre : sur téléphone, chaque dessin coûte au processeur.
// Les pièces d'origine restent les maîtres (matrice, visibilité, lueur) ; seul leur dessin passe par les lots.
import * as THREE from '../vendor/three.module.min.js';

const NB = 112, NT = 11, GROS = 5000, ID = new THREE.Matrix4(); // pièces et images au plus par lot ; au-delà de ce nombre de triangles, une pièce reste seule pour être écartée hors champ

function reunit(P, tx) { // ne garde que les sommets utilisés : certaines pièces sont des morceaux d'un même bloc
  const S = []; let n = 0, m = 0; for (const o of P) { const I = o.geometry.index.array, V = new Int32Array(o.geometry.attributes.position.count).fill(-1); let k = 0; for (let i = 0; i < I.length; i++) if (V[I[i]] < 0) V[I[i]] = n + k++; S.push(V); n += k; m += I.length; }
  const p = new Float32Array(n * 3), q = new Int8Array(n * 4), u = new Float32Array(n * 2), c = new Uint16Array(n * 4), b = new Uint8Array(n * 4), X = new (n > 65535 ? Uint32Array : Uint16Array)(m), v = new THREE.Vector3(); let k = 0;
  P.forEach((o, i) => { const A = o.geometry.attributes, I = o.geometry.index.array, V = S[i], M = o.material, C = M.color, T = [C.r, C.g, C.b].map(x => Math.round(x * 65535)), t = M.map ? tx.indexOf(M.map) + 1 : 0, l = M.userData.k || 0; for (let s = 0; s < V.length; s++) { const w = V[s]; if (w < 0) continue; v.fromBufferAttribute(A.position, s).applyMatrix4(o.userData.base).toArray(p, w * 3); q[w * 4] = Math.round(A.normal.getX(s) * 127); q[w * 4 + 1] = Math.round(A.normal.getY(s) * 127); q[w * 4 + 2] = Math.round(A.normal.getZ(s) * 127); u[w * 2] = A.uv.getX(s); u[w * 2 + 1] = A.uv.getY(s); c[w * 4] = T[0]; c[w * 4 + 1] = T[1]; c[w * 4 + 2] = T[2]; c[w * 4 + 3] = 65535; b[w * 4] = i; b[w * 4 + 1] = t; b[w * 4 + 2] = l; } for (let s = 0; s < I.length; s++) X[k++] = V[I[s]]; });
  const g = new THREE.BufferGeometry(), at = (N, A, s, z) => g.setAttribute(N, new THREE.BufferAttribute(A, s, z)); at('position', p, 3); at('normal', q, 4, true); at('uv', u, 2); at('color', c, 4, true); at('piece', b, 4); g.setIndex(new THREE.BufferAttribute(X, 1)); g.computeBoundingSphere(); return g;
}
const PM = 'int pi_ = int(piece.x + .5) * 3; mat4 pm_ = transpose(mat4(uPi[pi_], uPi[pi_ + 1], uPi[pi_ + 2], vec4(0., 0., 0., 1.)));', BV = 'vec3 transformed = (pm_ * vec4(position, 1.)).xyz;';

export class Lots {
  constructor(parent, L, mobile, anime, uRE) { // L : pièces à réunir ; mobile(o) : bouge ; anime(o) : sa lueur change ; uRE : éclairage des tableaux
    this.l = []; const G = new Map(), lance = []; for (const o of L) {
      const m = o.material, C = m.color; if (!m.isMeshStandardMaterial || m.transparent || !o.geometry.index || o.geometry.index.count > GROS * 3 || Math.max(C.r, C.g, C.b) > 1 || o.parent !== parent) continue; if (m.alphaTest && o.castShadow) { const e = o.userData.base.elements; if (Math.hypot(e[0], e[5], e[10]) > .25) continue; } // grande pièce ajourée : garde son ombre découpée
      const B = mobile(o), k = [B, o.userData.groupe, m.roughness, m.metalness, m.side, m.alphaTest, o.castShadow, o.receiveShadow, o.renderOrder].join('|'); let Q = G.get(k); if (!Q) G.set(k, Q = []); let q = Q.find(q => q.P.length < NB && (!m.map || q.T.includes(m.map) || q.T.length < NT)); if (!q) { Q.push(q = { P: [], T: [], B }); lance.push(q); } q.P.push(o); if (m.map && !q.T.includes(m.map)) q.T.push(m.map); if (anime(o)) q.E = 1;
    }
    for (const { P, T, B: mob, E: em } of lance) { if (P.length < 2) continue;
      const m0 = P[0].material, N = Math.ceil(P.length / 16) * 16, B = mob ? new Float32Array(N * 12) : null, E = em ? new Float32Array(N * 3) : null, m = new THREE.MeshStandardMaterial({ roughness: m0.roughness, metalness: m0.metalness, side: m0.side, alphaTest: m0.alphaTest, vertexColors: true }), nt = T.length;
      m.onBeforeCompile = s => { s.uniforms.uRE = uRE; if (B) s.uniforms.uPi = { value: B }; if (E) s.uniforms.uEl = { value: E }; T.forEach((t, i) => { s.uniforms['uT' + i] = { value: t }; });
        s.vertexShader = `attribute vec4 piece; varying vec4 vLo; varying float vLk; ${B ? `uniform vec4 uPi[${N * 3}];` : ''} ${E ? `uniform vec3 uEl[${N}]; varying vec3 vEl;` : ''}\n` + s.vertexShader.replace('#include <beginnormal_vertex>', `vLo = vec4(uv, piece.y, 0.); vLk = piece.z; ${E ? 'vEl = uEl[int(piece.x + .5)];' : ''} ${B ? PM + ' vec3 objectNormal = mat3(pm_) * normal;' : 'vec3 objectNormal = normal;'}`).replace('#include <begin_vertex>', B ? BV : 'vec3 transformed = position;');
        s.fragmentShader = `varying vec4 vLo; varying float vLk; uniform vec4 uRE; ${E ? 'varying vec3 vEl;' : ''} ${T.map((_, i) => `uniform sampler2D uT${i};`).join(' ')}\n` + s.fragmentShader.replace('#include <map_fragment>', `vec4 lo_ = vec4(1.); { vec2 a = vLo.xy, dx = dFdx(a), dy = dFdy(a); int t = int(vLo.z + .5); ${T.map((_, i) => `${i ? 'else ' : ''}if (t == ${i + 1}) lo_ = textureGrad(uT${i}, a, dx, dy);`).join(' ')} } diffuseColor *= lo_;`)
          .replace('#include <emissivemap_fragment>', `if (vLk > .5) totalEmissiveRadiance += diffuseColor.rgb * uRE.rgb * uRE.w * (.05 + (vLk < 1.5 ? .5 * smoothstep(.46, .8, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) : 0.)); ${E ? 'totalEmissiveRadiance += vEl * lo_.rgb;' : ''}`); };
      m.customProgramCacheKey = () => `lot ${B ? N : 0} ${E ? N : 0} ${nt}`;
      const o = new THREE.Mesh(reunit(P, T), m); o.name = 'lot'; o.castShadow = P[0].castShadow && !m0.alphaTest; o.receiveShadow = P[0].receiveShadow; o.renderOrder = P[0].renderOrder + (E ? .5 : 0) + (B ? .25 : 0); /* voyants et aiguilles posés à fleur de leur plaque : dessinés après elle */ o.matrixAutoUpdate = false;
      if (B) { o.frustumCulled = false; o.userData.tourne = 1; /* hors de la silhouette : elle ignore les mouvements */ if (o.castShadow) { const d = o.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: m0.side }); d.onBeforeCompile = s => { s.uniforms.uPi = { value: B }; s.vertexShader = `attribute vec4 piece; uniform vec4 uPi[${N * 3}];\n` + s.vertexShader.replace('#include <begin_vertex>', PM + BV); }; d.customProgramCacheKey = () => 'lotP' + N; } }
      this.l.push({ P, B, E, o });
    }
    for (const { P, o } of this.l) { for (const q of P) { parent.remove(q); q.userData.base = ID; q.matrix.identity(); } parent.add(o); }
    this.pose();
  }
  pose() {
    for (const { P, B, E, o } of this.l) {
      if (E) for (let i = 0; i < P.length; i++) { const e = P[i].material.emissive; E[i * 3] = e.r; E[i * 3 + 1] = e.g; E[i * 3 + 2] = e.b; }
      if (!B) { o.visible = P[0].visible; continue; } let vu = false; for (let i = 0; i < P.length; i++) { const p = P[i], j = i * 12; if (!p.visible) { B.fill(0, j, j + 12); continue; } vu = true; const e = p.matrix.elements; for (let r = 0; r < 3; r++) { B[j + r * 4] = e[r]; B[j + r * 4 + 1] = e[r + 4]; B[j + r * 4 + 2] = e[r + 8]; B[j + r * 4 + 3] = e[r + 12]; } } o.visible = vu; }
  }
}

// Même principe pour les cabines et les avions dessinés par nous (TBM 930, Falcon 8X, Rafale) : les pièces d'une même matière sont dessinées d'un coup,
// chacune avec sa place du moment. La matière d'origine, avec ses effets, est gardée ; ses changements de couleur et de lueur sont suivis.
export class LotsMobiles {
  constructor(racine, choix) {
    this.racine = racine; this.l = []; this.im = -1; racine.updateMatrixWorld(true); const G = new Map(); racine.traverse(o => {
      const m = o.material, g = o.geometry; if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(m) || !m.isMeshStandardMaterial || m.transparent || m.alphaTest || o.customDepthMaterial || o.name === 'lot' || !choix(o) || o.children.length) return; const n = g.index ? g.index.count : g.attributes.position.count; if (n > GROS * 3) return; const A = Object.keys(g.attributes).sort();
      if (Object.values(g.morphAttributes).length || g.drawRange.count !== Infinity || A.some(k => !g.attributes[k].array)) return; const k = [m.uuid, o.castShadow, o.receiveShadow, o.renderOrder, A].join('|'); let L = G.get(k); if (!L || L.length >= NB) G.set(k, L = []), this.l.push(L); L.push(o); });
    this.l = this.l.filter(L => L.length > 1).map(P => this.lot(P));
  }
  ombre(choix) { // les pièces fixes ne portent plus ombre une par une : une seule forme, sans couleur, le fait pour toutes
    const P = [], inv = this.racine.matrixWorld.clone().invert(); this.racine.traverse(o => { const m = o.material; if (o.isMesh && o.castShadow && o.layers.mask && o.name !== 'lot' && !Array.isArray(m) && !m.transparent && !m.alphaTest && choix(o)) P.push(o); }); if (P.length < 3) return this;
    let n = 0, k = 0; const V = new Map(); for (const o of P) { const A = o.geometry.attributes.position, X = o.geometry.index; k += X ? X.count : A.count; if (!V.has(A)) { V.set(A, n); n += A.count; } } const p = new Float32Array(n * 3), I = new Uint32Array(k), v = new THREE.Vector3(), M = new THREE.Matrix4(); let b = 0;
    const fait = new Set(); for (const o of P) { const A = o.geometry.attributes.position, X = o.geometry.index, a = V.get(A); if (!fait.has(A)) { fait.add(A); M.multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < A.count; i++) v.fromBufferAttribute(A, i).applyMatrix4(M).toArray(p, (a + i) * 3); } for (let i = 0, t = X ? X.count : A.count; i < t; i++) I[b++] = (X ? X.getX(i) : i) + a; o.castShadow = false; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); o.name = 'lot'; o.castShadow = true; o.frustumCulled = false; o.userData.tourne = 1; o.onBeforeShadow = () => g.setDrawRange(0, Infinity); o.onBeforeRender = () => g.setDrawRange(0, 0); this.racine.add(o); return this;
  }
  lot(P) {
    const M0 = P[0].material, N = Math.ceil(P.length / 16) * 16, B = new Float32Array(N * 12), m = M0.clone(), g = new THREE.BufferGeometry(); let n = 0, k = 0; for (const { geometry: q } of P) { n += q.attributes.position.count; k += q.index ? q.index.count : q.attributes.position.count; }
    for (const a in P[0].geometry.attributes) { const s = P[0].geometry.attributes[a].itemSize, T = new Float32Array(n * s); let o = 0; for (const q of P) { const A = q.geometry.attributes[a]; for (let i = 0; i < A.count; i++) for (let c = 0; c < s; c++) T[o++] = A.getComponent(i, c); } g.setAttribute(a, new THREE.BufferAttribute(T, s)); }
    const I = new (n > 65535 ? Uint32Array : Uint16Array)(k), E = new Uint8Array(n * 4); let a = 0, b = 0; P.forEach((q, i) => { const c = q.geometry.attributes.position.count, X = q.geometry.index; for (let s = 0; s < c; s++) E[(a + s) * 4] = i; for (let s = 0, t = X ? X.count : c; s < t; s++) I[b++] = (X ? X.getX(s) : s) + a; a += c; }); g.setAttribute('piece', new THREE.BufferAttribute(E, 4)); g.setIndex(new THREE.BufferAttribute(I, 1));
    const av = M0.onBeforeCompile, cle = M0.customProgramCacheKey.call(M0); m.onBeforeCompile = (s, r) => { av.call(M0, s, r); s.uniforms.uPi = { value: B }; s.vertexShader = `attribute vec4 piece; uniform vec4 uPi[${N * 3}];\n` + s.vertexShader.replace('#include <beginnormal_vertex>', PM + ' vec3 objectNormal = normalize(mat3(pm_) * normal);').replace('#include <begin_vertex>', BV); }; m.customProgramCacheKey = () => cle + 'mob' + N;
    const o = new THREE.Mesh(g, m); o.name = 'lot'; o.castShadow = P[0].castShadow; o.receiveShadow = P[0].receiveShadow; o.renderOrder = P[0].renderOrder; o.frustumCulled = false; o.userData.tourne = 1;
    if (o.castShadow) { const d = o.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: M0.side }); d.onBeforeCompile = s => { s.uniforms.uPi = { value: B }; s.vertexShader = `attribute vec4 piece; uniform vec4 uPi[${N * 3}];\n` + s.vertexShader.replace('#include <begin_vertex>', PM + BV); }; d.customProgramCacheKey = () => 'lotP' + N; }
    for (const q of P) { q.layers.mask = 0; q.userData.lot = 1; } this.racine.add(o); o.onBeforeShadow = o.onBeforeRender = r => this.pose(r.info.render.frame); return { P, B, o, m, M0 };
  }
  pose(im) { // juste avant le dessin : les places viennent d'être calculées
    if (im === this.im) return; this.im = im; const inv = this.inv = (this.inv || new THREE.Matrix4()).copy(this.racine.matrixWorld).invert(), M = this.M || (this.M = new THREE.Matrix4());
    for (const { P, B, m, M0 } of this.l) { m.color.copy(M0.color); m.emissive.copy(M0.emissive); m.emissiveIntensity = M0.emissiveIntensity; m.envMapIntensity = M0.envMapIntensity; m.roughness = M0.roughness;
      for (let i = 0; i < P.length; i++) { const j = i * 12; let v = true; for (let q = P[i]; q && q !== this.racine; q = q.parent) if (!q.visible) { v = false; break; } if (!v) { B.fill(0, j, j + 12); continue; } const e = M.multiplyMatrices(inv, P[i].matrixWorld).elements; for (let r = 0; r < 3; r++) { B[j + r * 4] = e[r]; B[j + r * 4 + 1] = e[r + 4]; B[j + r * 4 + 2] = e[r + 8]; B[j + r * 4 + 3] = e[r + 12]; } } }
  }
}
