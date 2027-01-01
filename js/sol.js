// Carte des matières du sol, par tuile : chaussées et marquages (rouge), voies de circulation et parkings
// d'aérodrome (vert), eau douce (bleu). Dessinée une fois à partir de la BD TOPO de l'IGN.
import * as THREE from '../vendor/three.module.min.js';
import { WORLD, scaleAt } from './geo.js';
import { vue, MIL } from './terrain.js';
import { seule } from './antilles.js';
import { tablier } from './monuments.js';

const LARG = { 'Type autoroutier': 14, 'Route à 2 chaussées': 8, 'Bretelle': 5.5, 'Rond-point': 8, 'Route à 1 chaussée': 5.5 };
export const COUCHES = /^(batiment|zone_de_vegetation|troncon_de_route|piste_d_aerodrome|aerodrome|surface_hydrographique|equipement_de_transport|reservoir)$/;
export const dedans = (r, x, y) => { let k = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) k = !k; return k; };
const taxi = f => f.L === 'piste_d_aerodrome' && /dur/i.test(f.P.nature || '');

// Bases militaires : la BD TOPO n'en montre ni les voies ni les parkings. On les retrace d'après le réseau de roulage de data/aero.
const reseaux = new Map();
export async function militaires(t) {
  const n = 2 ** t.z, lo = (t.x + .5) / n * 360 - 180, la = Math.atan(Math.sinh(Math.PI * (1 - 2 * (t.y + .5) / n))) * 57.29578, A = MIL.find(([, a, o]) => Math.hypot(la - a, (lo - o) * .69) < .04); if (!A) return [];
  let p = reseaux.get(A[0]); if (!p) { p = fetch(`data/aero/${A[0]}.json`).then(r => r.ok ? r.json() : null).catch(() => null); reseaux.set(A[0], p); } const d = await p; if (!d) return [];
  const T = WORLD / n, ay = Math.log(Math.tan(Math.PI / 4 + A[1] / 114.59156)) / (2 * Math.PI) * WORLD, k = 1 / (scaleAt(ay) * T), X0 = (A[2] / 360 * WORLD + WORLD / 2) / T - t.x, Y0 = (WORLD / 2 - ay) / T - t.y, pt = (x, z) => [X0 + x * k, Y0 + z * k], S = [], add = L => { const G = L.flatMap(([x, z]) => pt(x, z)); let ok = false; for (let i = 0; i < G.length; i += 2) if (G[i] > -.1 && G[i] < 1.1 && G[i + 1] > -.1 && G[i + 1] < 1.1) ok = true; if (ok) S.push({ L: 'piste_d_aerodrome', P: { nature: 'Piste en dur' }, G: [G] }); };
  const rond = (x, z, r) => add(Array.from({ length: 10 }, (_, i) => [x + Math.cos(i * .6283) * r, z + Math.sin(i * .6283) * r]));
  for (let i = 0; i + 2 < d.e.length; i += 3) { if (d.e[i + 2]) continue; const a = d.e[i] * 2, b = d.e[i + 1] * 2, x = d.n[a] / 10, z = d.n[a + 1] / 10, u = d.n[b] / 10, v = d.n[b + 1] / 10, l = Math.hypot(u - x, v - z); if (l < .5 || l > 900) continue; const nx = -(v - z) / l * 9, nz = (u - x) / l * 9; add([[x + nx, z + nz], [u + nx, v + nz], [u - nx, v - nz], [x - nx, z - nz]]); rond(u, v, 9); }
  for (const s of d.s) { const h = s[2] * Math.PI / 180, r = s[3] > 1 ? 13 : 24; rond(s[0] / 10 - Math.sin(h) * r * .45, s[1] / 10 + Math.cos(h) * r * .45, r); } return S;
}

export class Sol {
  constructor(terrain) { this.t = terrain; terrain.sol = this; this.map = new Map(); this.vide = new Set(); this.max = 1024; }
  get(z, x, y) { const s = 2 ** (z - 15); return z < 15 ? null : this.map.get(Math.floor(x / s) + '/' + Math.floor(y / s)); }
  drop(k) { const m = this.map.get(k); if (!m) return; this.map.delete(k); m.tex.dispose(); m.ton && m.ton.dispose(); this.t.remask(k); }
  // Vrai si ce point (Mercator) est dans un plan d'eau de la carte : lacs, étangs, grands fleuves. Sert aux hydravions.
  eauA(mx, my) {
    const S = WORLD / 2 ** 15, X = (mx + WORLD / 2) / S, Y = (WORLD / 2 - my) / S, m = this.map.get(Math.floor(X) + '/' + Math.floor(Y)); if (!m || !m.lacs) return false; const x = X % 1, y = Y % 1;
    for (const G of m.lacs) { let d = false; for (const r of G) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) d = !d; if (d) return true; } return false;
  }
  // chemins d'un élément, en pixels
  path(c, G, N, close) { c.beginPath(); for (const r of G) { c.moveTo(r[0] * N, r[1] * N); for (let i = 2; i < r.length; i += 2) c.lineTo(r[i] * N, r[i + 1] * N); if (close) c.closePath(); } }
  build(t, F, flat) {
    const T = WORLD / 2 ** t.z, surPont = g => { const i = g.length > 5 ? g.length >> 2 << 1 : 0, x = i ? g[i] : (g[0] + g[2]) / 2, y = i ? g[i + 1] : (g[1] + g[3]) / 2; return tablier((t.x + x) * T - WORLD / 2, WORLD / 2 - (t.y + y) * T) !== null; }; // un grand pont est dessiné en relief, pas peint sur l'eau
    const roads = F.filter(f => f.L === 'troncon_de_route' && f.G.length && !(+f.P.position_par_rapport_au_sol < 0) && LARG[f.P.nature] && !(+f.P.position_par_rapport_au_sol > 0 && surPont(f.G[0]))), tx = F.filter(taxi), eau = F.filter(f => f.L === 'surface_hydrographique' && f.P.persistance !== 'Intermittent' && !(+f.P.position_par_rapport_au_sol < 0)), park = F.filter(f => f.L === 'equipement_de_transport' && /^Parking$/.test(f.P.nature || '') && f.G.length);
    const bois = F.filter(f => f.L === 'zone_de_vegetation' && f.G.length && !/Haie|Vigne|Verger|Lande/i.test(f.P.nature || ''));
    if (!roads.length && !tx.length && !eau.length && !park.length && !bois.length) { this.vide.add(t.x + '/' + t.y); this.t.remask(t.x + '/' + t.y); return; }
    const N = this.max, S = WORLD / 2 ** t.z, L = S * scaleAt(WORLD / 2 - (t.y + .5) * S), k = N / L, cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, N, N); c.globalCompositeOperation = 'lighter'; c.lineJoin = c.lineCap = 'round';
    c.fillStyle = '#00f'; for (const f of eau) { this.path(c, f.G, N, 1); c.fill('evenodd'); }
    c.globalCompositeOperation = 'lighten'; c.fillStyle = c.strokeStyle = '#800000'; for (const f of park) { this.path(c, f.G, N, 1); c.fill('evenodd'); }
    const wd = f => Math.max(+f.P.largeur_de_chaussee || 0, LARG[f.P.nature] * .7); for (const f of roads) { this.path(c, f.G, N); c.lineWidth = Math.max(1.2, wd(f) * k); c.stroke(); }
    if (k > .8) { // axes et rives des routes assez larges
      c.strokeStyle = '#e00000'; for (const f of roads) { const w = wd(f), n = +f.P.nombre_de_voies || 1, one = /Sens/.test(f.P.sens_de_circulation || ''); if (w < 5.5 || f.P.nature === 'Rond-point') continue; c.lineCap = 'butt'; c.lineWidth = Math.max(.5, .22 * k); const off = one ? Array.from({ length: Math.max(0, n - 1) }, (_, i) => (i + 1) * w / n - w / 2) : [0]; c.setLineDash([3 * k, (+f.P.importance < 4 ? 9 : 6) * k]); for (const o of off) this.shift(c, f.G, N, o * k); c.setLineDash([]); }
    }
    c.lineCap = 'round'; if (tx.length) { c.fillStyle = '#008000'; for (const f of tx) { this.path(c, f.G, N, 1); c.fill('evenodd'); }
      const gros = F.filter(f => { if (f.L !== 'batiment' || !f.G.length) return false; const g = f.G[0]; let q = 0; for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) q += g[j] * g[i + 1] - g[i] * g[j + 1]; return Math.abs(q / 2) * L * L > 700; });
      if (gros.length) { // bandes de service entre le parking et l'aérogare, absentes de la carte : même revêtement, sinon la photo étirée y montre des engins flous
        const calque = (Q, w) => { const e = document.createElement('canvas'); e.width = e.height = N / 2; const q = e.getContext('2d'); q.fillStyle = q.strokeStyle = '#008000'; q.lineJoin = 'round'; q.lineWidth = w * k; for (const f of Q) { this.path(q, f.G, N / 2, 1); q.fill('evenodd'); q.stroke(); } return e; };
        const A = calque(tx, 26), B = calque(gros, 38), q = A.getContext('2d'); q.globalCompositeOperation = 'source-in'; q.drawImage(B, 0, 0); c.drawImage(A, 0, 0, N, N); A.width = B.width = 1; } }
    c.globalCompositeOperation = 'destination-out'; for (const f of bois) { const n = f.P.nature || ''; c.fillStyle = `rgba(0,0,0,${/conif/i.test(n) ? .24 : /mixte/i.test(n) ? .31 : .4})`; this.path(c, f.G, N, 1); c.fill('evenodd'); } // bois dans l'opacité : .76 résineux, .69 mixtes, .6 feuillus
    const x = new THREE.CanvasTexture(cv); x.flipY = false; x.anisotropy = 4; x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.onUpdate = () => { cv.width = cv.height = 1; x.onUpdate = null; };
    const key = t.x + '/' + t.y; this.map.set(key, { tex: x, taxi: tx, eau: eau.length > 0, lacs: eau.length ? eau.map(f => f.G) : null }); this.t.remask(key); if (tx.length) this.teinte(t, tx, key);
  }
  // Teinte propre des aires et des voies : la photo aérienne y porte des ombres et des avions figés. On garde, par carreau d'environ
  // 9 m, la couleur médiane du revêtement dans un rayon de 28 m ; le terrain s'en sert à la place des taches.
  async teinte(t, tx, key) {
    if (seule(t.z, t.x, t.y)) return; // photo trop grossière pour y lire un revêtement
    try {
      const b = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => vue(t.z, t.x + i % 3 - 1, t.y + (i / 3 | 0) - 1).catch(e => { if (i === 4) throw e; }))), B = 6, N = 256 + 2 * B, M = 128, R = 6, lit = f => { const cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d', { willReadFrequently: true }); f(c); const d = c.getImageData(0, 0, N, N).data; cv.width = cv.height = 1; return d; };
      const I = lit(c => b.forEach((q, i) => q && c.drawImage(q, B + 256 * (i % 3 - 1), B + 256 * ((i / 3 | 0) - 1), 256, 256))), K = lit(c => { c.translate(B, B); c.fillStyle = '#fff'; for (const f of tx) { this.path(c, f.G, 256, 1); c.fill('evenodd'); } }); for (const q of b) q && q.close && q.close();
      const O = new Uint8Array(M * M * 4), vu = [], H = new Uint32Array(64), lum = i => (I[i] * 77 + I[i + 1] * 150 + I[i + 2] * 29) >> 10;
      // éclairage des parkings : une aire large (plus de 33 m jusqu'au bord le plus proche) et ses abords, jamais une piste ni une voie
      const loin = f => { const D = new Float32Array(N * N); for (let i = 0; i < N * N; i++) D[i] = f(i) ? 0 : 99; const g = (i, x, y, X, Y, c) => { if (X >= 0 && X < N && Y >= 0 && Y < N && D[Y * N + X] + c < D[i]) D[i] = D[Y * N + X] + c; }; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; g(i, x, y, x - 1, y, 1); g(i, x, y, x, y - 1, 1); g(i, x, y, x - 1, y - 1, 1.41); g(i, x, y, x + 1, y - 1, 1.41); } for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) { const i = y * N + x; g(i, x, y, x + 1, y, 1); g(i, x, y, x, y + 1, 1); g(i, x, y, x + 1, y + 1, 1.41); g(i, x, y, x - 1, y + 1, 1.41); } return D; };
      const pause = () => new Promise(r => setTimeout(r, 12)); await pause(); const bords = loin(i => K[i * 4] < 100 && (i % N) > 1 && (i % N) < N - 2 && i > 2 * N && i < N * (N - 2)); await pause(); const coeur = loin(i => bords[i] >= 7);
      for (let y = 0; y < M; y++) { if (y % 5 === 4) await new Promise(r => setTimeout(r, 6)); for (let x = 0; x < M; x++) {
        const L = []; H.fill(0); for (let v = B + y * 2 + 1 - R; v < B + y * 2 + 1 + R; v++) for (let u = B + x * 2 + 1 - R; u < B + x * 2 + 1 + R; u++) { const i = (v * N + u) * 4; if (K[i] < 200) continue; L.push(i); H[lum(i)]++; }
        if (L.length < 10) continue; let a = 0, q = 0; const n = L.length; while (a < 63 && (q += H[a]) < n * .58) a++; let r = 0, g = 0, bl = 0, w = 0; for (const i of L) if (Math.abs(lum(i) - a) <= 1) { r += I[i]; g += I[i + 1]; bl += I[i + 2]; w++; } const o = (y * M + x) * 4; O[o] = r / w; O[o + 1] = g / w; O[o + 2] = bl / w; O[o + 3] = 128 + 127 * Math.min(1, Math.max(0, (14 - coeur[(B + y * 2 + 1) * N + B + x * 2 + 1]) / 7)); vu.push(y * M + x);
      } }
      if (!vu.length || !this.map.has(key)) return; let F = vu; for (let k = 0; k < 6 && F.length; k++) { const G = []; for (const j of F) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = j % M + dx, y = (j / M | 0) + dy, q = y * M + x; if (x < 0 || y < 0 || x >= M || y >= M || O[q * 4 + 3]) continue; for (let c = 0; c < 4; c++) O[q * 4 + c] = O[j * 4 + c]; G.push(q); } F = G; } // bords : on prolonge la teinte voisine
      const x = new THREE.DataTexture(O, M, M); x.colorSpace = THREE.SRGBColorSpace; x.magFilter = x.minFilter = THREE.LinearFilter; x.needsUpdate = true; this.map.get(key).ton = x; this.t.remask(key);
    } catch (e) { /* sans photo, le revêtement garde son aspect d'origine */ }
  }
  shift(c, G, N, o) { c.beginPath(); for (const r of G) for (let i = 0; i + 3 < r.length; i += 2) { const ax = r[i] * N, ay = r[i + 1] * N, bx = r[i + 2] * N, by = r[i + 3] * N, l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l * o, ny = (bx - ax) / l * o; if (!i || o) c.moveTo(ax + nx, ay + ny); c.lineTo(bx + nx, by + ny); } c.stroke(); }
}
