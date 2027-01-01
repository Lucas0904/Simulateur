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
