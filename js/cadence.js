// Écrans des cabines : lequel redessiner à cette image. Chaque dessin est renvoyé à la carte graphique, ce qui coûte cher sur un téléphone.
// Un écran hors du champ de vision attend, un écran lent (carte, moteurs, calculateur) passe moins souvent que l'horizon, et deux écrans
// identiques partagent la même image. Délai voulu : draw.ms, en millisecondes. draw.cle(S) : rien à refaire tant que la clé ne change pas.
import * as THREE from '../vendor/three.module.min.js';
import { ecran } from './systemes.js';

const F = new THREE.Frustum(), M = new THREE.Matrix4(), B = new THREE.Sphere(); let fait = -1;
export function vu(m, S) { // la dalle est-elle dans le champ de la caméra ? avec de la marge, car sa place date de l'image d'avant
  if (!S.cam) return true; if (fait !== S.t) { fait = S.t; S.cam.updateMatrixWorld(); F.setFromProjectionMatrix(M.multiplyMatrices(S.cam.projectionMatrix, S.cam.matrixWorldInverse)); }
  const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); B.copy(g.boundingSphere).applyMatrix4(m.matrixWorld); B.radius *= 1.5; return F.intersectsSphere(B);
}
const ms = s => s.draw.ms || (s.rare ? 600 : 110);
export function cadence(L, S, dim, n = 1) {
  if (!L.length) return; const t = S.t * 1000 || 0, y = S.f && S.f.sys, plein = !y || y.niv === 2 && !(y.ecr > 0);
  if (!L.lies) { L.lies = 1; L.forEach((s, i) => { s.de = L.slice(0, i).find(q => !q.de && q.draw === s.draw && q.cv.width === s.cv.width && q.cv.height === s.cv.height) || null; }); }
  for (const s of L) { const j = plein ? s.de : null, x = j ? j.t : s.t; if (s.m.material.map !== x) { s.m.material.map = x; if (!j) s.T = undefined; } s.vis = vu(s.m, S); if (j) { j.vis = j.vis || s.vis; s.vis = false; s.m.material.color.copy(j.m.material.color); } }
  while (n--) {
    let b = null, r = 1; for (const s of L) { if (plein && s.de) continue; const k = s.T === undefined ? 1e6 : t < s.T ? 1e5 : s.vis ? (t - s.T + 1) / ms(s) : 0; if (k >= r) { r = k; b = s; } } if (!b) return;
    b.T = t; const c = b.draw.cle && b.draw.cle(S) + '|' + dim.toFixed(1); if (c && c === b.vu) continue; b.vu = c; b.c.save(); ecran(b, S, b.nom ?? L.indexOf(b)); b.c.restore(); b.m.material.color.setScalar(dim); b.t.needsUpdate = true;
  }
}
