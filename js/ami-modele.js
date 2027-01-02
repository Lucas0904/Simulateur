// Avion d'un ami : le modèle détaillé, vu de dehors seulement, en version légère.
// Images réduites de moitié et partagées entre amis du même type ; pièces réunies par matière, chacune gardant son mouvement (une matrice par pièce).
// Un A350 passe ainsi d'environ 90 dessins et 170 Mo de carte graphique à une poignée de dessins et moins de 30 Mo.
import * as THREE from '../vendor/three.module.min.js';
import { FG, FGAircraft, image as adresse } from './fgmodel.js';

const L = {}, TMAX = 1024, NB = 120; // pièces mobiles au plus par matière
const garde = p => !p.in && !/^(interior|instruments)-(?!interior$)/.test(p.tex || ''); // les instruments de bord ne se voient pas de dehors
const unzip = async r => { const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2); return h[0] === 31 && h[1] === 139 ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; };
const image = (src, max) => new Promise(ok => { const i = new Image(); i.onload = () => { const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); i.src = ''; const t = new THREE.Texture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; ok(t); }; i.onerror = () => ok(null); i.src = src; });

function charge(id, D0) { // D0 : mon propre avion, déjà chargé ; ses images et ses données servent telles quelles
  if (D0) return { n: 0, moi: true, p: Promise.resolve({ j: { ...D0.j, parts: D0.j.parts.filter(garde), screens: [], texts: [] }, bin: D0.bin, tex: D0.tex, ami: true }) };
  return L[id] || (L[id] = { n: 0, p: (async () => {
    const d = FG[id], j = await (await fetch(d.url + 'model.json')).json(), r = await fetch(d.url + (j.gz ? 'model.bin.gz' : 'model.bin')); if (!r.ok) throw new Error('modèle absent'); const bin = await (j.gz ? unzip(r) : r.arrayBuffer());
    const parts = j.parts.filter(garde), tex = {}; for (const k of new Set(parts.map(p => p.tex).filter(Boolean))) { const t = await image(adresse(d, k), /^interior/.test(k) ? TMAX / 2 : TMAX); if (t) tex[k] = t; } // l'une après l'autre : pas de pointe de mémoire
    return { j: { ...j, parts, screens: [], texts: [] }, bin, tex, ami: true };
  })().catch(e => { delete L[id]; throw e; }) });
}

// Réunit des pièces de même matière : positions remises à l'échelle, numéro de pièce par sommet
function reunit(P, num) {
  let n = 0, m = 0; for (const o of P) { n += o.geometry.attributes.position.count; m += o.geometry.index.count; }
  const p = new Float32Array(n * 3), q = new Int8Array(n * 4), u = new Float32Array(n * 2), c = new Uint8Array(n * 4), b = new Uint8Array(n * 4), I = new (n > 65535 ? Uint32Array : Uint16Array)(m), v = new THREE.Vector3(); let a = 0, k = 0;
  P.forEach((o, i) => { const g = o.geometry, A = g.attributes, C = o.material.color; for (let s = 0; s < A.position.count; s++) { const w = a + s; v.fromBufferAttribute(A.position, s).applyMatrix4(o.userData.base).toArray(p, w * 3); q[w * 4] = A.normal.getX(s) * 127; q[w * 4 + 1] = A.normal.getY(s) * 127; q[w * 4 + 2] = A.normal.getZ(s) * 127; u[w * 2] = A.uv.getX(s); u[w * 2 + 1] = A.uv.getY(s); c[w * 4] = Math.min(255, C.r * 255 + .5); c[w * 4 + 1] = Math.min(255, C.g * 255 + .5); c[w * 4 + 2] = Math.min(255, C.b * 255 + .5); c[w * 4 + 3] = 255; b[w * 4] = num[i]; } for (let s = 0; s < g.index.count; s++) I[k++] = g.index.getX(s) + a; a += A.position.count; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('color', new THREE.BufferAttribute(c, 4, true)); g.setAttribute('piece', new THREE.BufferAttribute(b, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.15; return g;
}
function matiere(m0, N) {
  const m = new THREE.MeshStandardMaterial({ map: m0.map, roughness: m0.roughness, metalness: m0.metalness, side: m0.side, transparent: m0.transparent, opacity: m0.opacity, alphaTest: m0.alphaTest, depthWrite: m0.depthWrite, vertexColors: true }), B = new Float32Array(N * 12);
  m.onBeforeCompile = s => { s.uniforms.uPi = { value: B }; s.vertexShader = `attribute vec4 piece; uniform vec4 uPi[${N * 3}];\n` + s.vertexShader.replace('#include <beginnormal_vertex>', 'int pi_ = int(piece.x + .5) * 3; mat4 pm_ = transpose(mat4(uPi[pi_], uPi[pi_ + 1], uPi[pi_ + 2], vec4(0., 0., 0., 1.))); vec3 objectNormal = mat3(pm_) * normal;').replace('#include <begin_vertex>', 'vec3 transformed = (pm_ * vec4(position, 1.)).xyz;'); };
  m.customProgramCacheKey = () => 'pieces' + N; m.userData.B = B; return m;
}
function profondeur(B, N, side) { // pour les ombres portées : mêmes mouvements
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side });
  m.onBeforeCompile = s => { s.uniforms.uPi = { value: B }; s.vertexShader = `attribute vec4 piece; uniform vec4 uPi[${N * 3}];\n` + s.vertexShader.replace('#include <begin_vertex>', 'int pi_ = int(piece.x + .5) * 3; mat4 pm_ = transpose(mat4(uPi[pi_], uPi[pi_ + 1], uPi[pi_ + 2], vec4(0., 0., 0., 1.))); vec3 transformed = (pm_ * vec4(position, 1.)).xyz;'); };
  m.customProgramCacheKey = () => 'piecesP' + N; return m;
}

export class AmiModele extends FGAircraft {
  static async cree(spec, D0) { const R = charge(spec.id, D0); R.n++; let D; try { D = await R.p; } catch (e) { R.n--; throw e; } const m = new AmiModele(spec, D); m.R = R; m.assemble(D); return m; }
  assemble(D) {
    this.inside(false); for (const o of [...this.inn]) this.body.remove(o); const fixe = new Set(this.out), G = new Map(), lie = new Set(this.em.map(e => e.m)); // pièces à matière animée : laissées seules
    for (const g of this.dyn.values()) if (g.ops.some(o => /^tex/.test(o.t))) for (const o of g.list) fixe.delete(o); for (const o of this.props || []) fixe.delete(o); for (const o of this.out) if (/^(blurred|rotor_disc)/.test(o.name)) fixe.delete(o);
    const mob = new Set(); for (const g of this.dyn.values()) for (const o of g.list) mob.add(o);
    for (const o of fixe) { const m = o.material; if (!m.isMeshStandardMaterial || lie.has(m) || !o.geometry.index) continue; const k = [m.map ? m.map.uuid : '', m.roughness, m.metalness, m.side, m.transparent, m.opacity, m.alphaTest].join('|'); let l = G.get(k); if (!l || l.length >= NB) G.set(k, l = []); l.push(o); }
    this.lots = []; const S = D.lots || (D.lots = []); let i = 0; for (const l of G.values()) {
      const M = [null], num = l.map(o => mob.has(o) ? M.push(o) - 1 : 0), N = Math.max(4, Math.ceil(M.length / 16) * 16), g = S[i] || (S[i] = reunit(l, num)), m = matiere(l[0].material, N), o = new THREE.Mesh(g, m); i++; o.receiveShadow = false; if (l[0].renderOrder) o.renderOrder = l[0].renderOrder; for (const q of l) { this.body.remove(q); q.material.dispose(); q.geometry = q.material = null; q.userData.base = ID; q.matrix.identity(); } if (this.R.moi) { o.castShadow = !m.transparent; o.receiveShadow = !m.transparent; o.customDepthMaterial = profondeur(m.userData.B, N, m.side); o.frustumCulled = false; } this.body.add(o); this.lots.push({ M, B: m.userData.B, o });
    }
    this.pose();
  }
  pose() { for (const { M, B } of this.lots) for (let i = 0; i < M.length; i++) { const o = M[i], j = i * 12; if (o && !o.visible) { B.fill(0, j, j + 12); continue; } const e = o ? o.matrix.elements : ID.elements; for (let r = 0; r < 3; r++) { B[j + r * 4] = e[r]; B[j + r * 4 + 1] = e[r + 4]; B[j + r * 4 + 2] = e[r + 8]; B[j + r * 4 + 3] = e[r + 12]; } } }
  update(...a) { super.update(...a); this.pose(); }
  libere() { // rend tout à la carte graphique quand plus aucun ami n'a cet avion
    if (!this.R) return; const id = this.s.id, R = this.R; this.R = null; this.root.traverse(o => { if (o.material) o.material.dispose(); if (o.geometry && !this.lots.some(l => l.o === o)) o.geometry.dispose(); });
    if (--R.n > 0) return; if (L[id] === R) delete L[id]; R.p.then(D => { for (const g of D.lots || []) g.dispose(); if (!R.moi) for (const k in D.tex) { D.tex[k].dispose(); const c = D.tex[k].image; if (c && c.getContext) c.width = c.height = 1; } }, () => { });
  }
}
const ID = new THREE.Matrix4();
