// Champ de vision de la caméra du paysage : ce qui est derrière elle n'est pas envoyé à la carte graphique.
// Les modèles répétés (avions, engins, voitures) sont dessinés en un seul lot, que three.js ne trie pas lui-même.
import * as THREE from '../vendor/three.module.min.js';

const F = new THREE.Frustum(), M = new THREE.Matrix4(), B = new THREE.Sphere(); let T = -1;
function cadre(app) { if (T === app.t) return; T = app.t; const c = app.cam; c.updateMatrixWorld(); F.setFromProjectionMatrix(M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); F.planes[5].constant = 1e9; } // le plan proche change plus tard dans l'image : ignoré
export function dedans(app, x, y, z, r) { cadre(app); B.center.set(x, y, z); B.radius = r; return F.intersectsSphere(B); }
export function lotDedans(app, geo, m, dx, dz) { // modèle posé par la matrice m, dans un groupe décalé de dx et dz
  cadre(app); if (!geo.boundingSphere) geo.computeBoundingSphere(); B.copy(geo.boundingSphere).applyMatrix4(m); B.center.x += dx; B.center.z += dz; B.radius += 3; return F.intersectsSphere(B);
}
export function envoie(m) { // seules les copies affichées partent vers la carte graphique, pas tout le lot
  for (const a of [m.instanceMatrix, m.instanceColor]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true; }
}
export function decoupe(o, max = 17000) { // gros bloc de cabine : morceaux voisins dans l'espace, écartés du dessin quand ils sont hors champ
  const g = o.geometry, I = g.index, nt = (I ? I.count : g.attributes.position.count) / 3; if (nt < max * 1.4) return [o];
  const P = g.attributes.position, e = new THREE.Vector3(), t = new THREE.Vector3(), q = new THREE.Quaternion(), idx = I ? I.array : null, C = [new Float32Array(nt), new Float32Array(nt), new Float32Array(nt)], v = i => idx ? idx[i] : i; o.matrixAutoUpdate && o.updateMatrix(); o.matrix.decompose(t, q, e); const s = [e.x, e.y, e.z], m = Math.max(...s.map(Math.abs));
  for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) { const a = v(i * 3 + k); C[0][i] += P.getX(a) * s[0] / 3; C[1][i] += P.getY(a) * s[1] / 3; C[2][i] += P.getZ(a) * s[2] / 3; }
  const L = [], coupe = T => { if (T.length <= max) return L.push(T); let b = 0, l = -1; for (let k = 0; k < 3; k++) { let u = 1e9, w = -1e9; for (const i of T) { const x = C[k][i]; if (x < u) u = x; if (x > w) w = x; } if (w - u > l) { l = w - u; b = k; } } T.sort((x, y) => C[b][x] - C[b][y]); coupe(T.slice(0, T.length >> 1)); coupe(T.slice(T.length >> 1)); }; coupe(Uint32Array.from({ length: nt }, (_, i) => i));
  return L.map((T, n) => {
    T.sort(); const G = new THREE.BufferGeometry(), A = new (P.count > 65535 ? Uint32Array : Uint16Array)(T.length * 3), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const k in g.attributes) G.setAttribute(k, g.attributes[k]);
    for (let i = 0; i < T.length; i++) for (let k = 0; k < 3; k++) { const a = A[i * 3 + k] = v(T[i] * 3 + k); [P.getX(a), P.getY(a), P.getZ(a)].forEach((x, j) => { if (x < lo[j]) lo[j] = x; if (x > hi[j]) hi[j] = x; }); }
    G.setIndex(new THREE.BufferAttribute(A, 1)); G.boundingSphere = new THREE.Sphere(new THREE.Vector3(...lo.map((x, j) => (x + hi[j]) / 2)), Math.hypot(...lo.map((x, j) => (hi[j] - x) * s[j] / 2)) / m); // rayon mesuré après l'échelle de l'objet
    const r = new THREE.Mesh(G, o.material); r.name = n ? '' : o.name; r.castShadow = o.castShadow; r.receiveShadow = o.receiveShadow; r.renderOrder = o.renderOrder; r.userData = o.userData; r.matrixAutoUpdate = o.matrixAutoUpdate; r.matrix.copy(o.matrix); r.position.copy(o.position); r.quaternion.copy(o.quaternion); r.scale.copy(o.scale); return r;
  });
}
