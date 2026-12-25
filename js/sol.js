// Carte des matières du sol, par tuile : chaussées et marquages (rouge), voies de circulation et parkings
// d'aérodrome (vert), eau douce (bleu). Dessinée une fois à partir de la BD TOPO de l'IGN.
import * as THREE from '../vendor/three.module.min.js';
import { WORLD, scaleAt } from './geo.js';

const LARG = { 'Type autoroutier': 14, 'Route à 2 chaussées': 8, 'Bretelle': 5.5, 'Rond-point': 8, 'Route à 1 chaussée': 5.5 };
export const COUCHES = /^(batiment|zone_de_vegetation|troncon_de_route|piste_d_aerodrome|surface_hydrographique|equipement_de_transport)$/;
export const dedans = (r, x, y) => { let k = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) k = !k; return k; };
const taxi = f => f.L === 'piste_d_aerodrome' && /dur/i.test(f.P.nature || '') && f.P.fonction === 'Aire de circulation';

export class Sol {
  constructor(terrain) { this.t = terrain; terrain.sol = this; this.map = new Map(); this.max = 1024; }
  get(z, x, y) { const s = 2 ** (z - 15); return z < 15 ? null : this.map.get(Math.floor(x / s) + '/' + Math.floor(y / s)); }
  drop(k) { const m = this.map.get(k); if (!m) return; this.map.delete(k); m.tex.dispose(); this.t.remask(k); }
  // chemins d'un élément, en pixels
  path(c, G, N, close) { c.beginPath(); for (const r of G) { c.moveTo(r[0] * N, r[1] * N); for (let i = 2; i < r.length; i += 2) c.lineTo(r[i] * N, r[i + 1] * N); if (close) c.closePath(); } }
  build(t, F, flat) {
    const roads = F.filter(f => f.L === 'troncon_de_route' && f.G.length && !(+f.P.position_par_rapport_au_sol < 0) && LARG[f.P.nature]), tx = F.filter(taxi), eau = F.filter(f => f.L === 'surface_hydrographique' && f.P.persistance !== 'Intermittent' && !(+f.P.position_par_rapport_au_sol < 0)), park = F.filter(f => f.L === 'equipement_de_transport' && /^Parking$/.test(f.P.nature || '') && f.G.length);
    if (!roads.length && !tx.length && !eau.length && !park.length) return;
    const N = this.max, S = WORLD / 2 ** t.z, L = S * scaleAt(WORLD / 2 - (t.y + .5) * S), k = N / L, cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, N, N); c.globalCompositeOperation = 'lighter'; c.lineJoin = c.lineCap = 'round';
    c.fillStyle = '#00f'; for (const f of eau) { this.path(c, f.G, N, 1); c.fill('evenodd'); }
    c.globalCompositeOperation = 'lighten'; c.fillStyle = c.strokeStyle = '#800000'; for (const f of park) { this.path(c, f.G, N, 1); c.fill('evenodd'); }
    const wd = f => Math.max(+f.P.largeur_de_chaussee || 0, LARG[f.P.nature] * .7); for (const f of roads) { this.path(c, f.G, N); c.lineWidth = Math.max(1.2, wd(f) * k); c.stroke(); }
    if (k > .8) { // axes et rives des routes assez larges
      c.strokeStyle = '#e00000'; for (const f of roads) { const w = wd(f), n = +f.P.nombre_de_voies || 1, one = /Sens/.test(f.P.sens_de_circulation || ''); if (w < 5.5 || f.P.nature === 'Rond-point') continue; c.lineCap = 'butt'; c.lineWidth = Math.max(.5, .22 * k); const off = one ? Array.from({ length: Math.max(0, n - 1) }, (_, i) => (i + 1) * w / n - w / 2) : [0]; c.setLineDash([3 * k, (+f.P.importance < 4 ? 9 : 6) * k]); for (const o of off) this.shift(c, f.G, N, o * k); c.setLineDash([]); }
    }
    c.lineCap = 'round'; if (tx.length) { c.fillStyle = '#008000'; for (const f of tx) { this.path(c, f.G, N, 1); c.fill('evenodd'); } }
    const x = new THREE.CanvasTexture(cv); x.flipY = false; x.anisotropy = 4; x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.onUpdate = () => { cv.width = cv.height = 1; x.onUpdate = null; };
    const key = t.x + '/' + t.y; this.map.set(key, { tex: x, taxi: tx }); this.t.remask(key);
  }
  shift(c, G, N, o) { c.beginPath(); for (const r of G) for (let i = 0; i + 3 < r.length; i += 2) { const ax = r[i] * N, ay = r[i + 1] * N, bx = r[i + 2] * N, by = r[i + 3] * N, l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l * o, ny = (bx - ax) / l * o; if (!i || o) c.moveTo(ax + nx, ay + ny); c.lineTo(bx + nx, by + ny); } c.stroke(); }
}
