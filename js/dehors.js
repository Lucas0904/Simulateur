// Hors de France, la BD TOPO n'a rien : bois et maisons sont devinés d'après l'image satellite (une case d'environ 27 m).
// Les éléments rendus ont la même forme que ceux de la BD TOPO : { L, P, G }, contours entre 0 et 1 dans la tuile de niveau 15.
import { WORLD, scaleAt } from './geo.js';
import { PHOTO, satellite } from './terrain.js';
import { faite, ign } from './antilles.js';

const N = 32, h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const lis = (b, n, x = 0, y = 0, w = b.width) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, x, y, w, w, 0, 0, n, n); return g.getImageData(0, 0, n, n).data; };

// Une moitié de tuile sans aucun élément ? Alors seulement on regarde si la photo de l'IGN s'arrête ici.
const creux = P => { const v = new Uint8Array(16); for (const p of P) for (const r of p.G) for (let i = 0; i < r.length; i += 2) if (r[i] >= 0 && r[i] < 1 && r[i + 1] >= 0 && r[i + 1] < 1) v[Math.floor(r[i + 1] * 4) * 4 + Math.floor(r[i] * 4)] = 1; return v.reduce((a, b) => a + b, 0) < 8; };

export async function dehors(t, P, terrain) {
  if (faite(t.x, t.y) || ign(t.z, t.x, t.y) || !creux(P)) return [];
  const r = await fetch(PHOTO(t.z, t.x, t.y)), b = r.ok ? await createImageBitmap(await r.blob()) : null, ph = b && lis(b, N); let vide = new Uint8Array(N * N).fill(1), k = N * N;
  if (ph) for (let i = 0; i < N * N; i++) if (ph[i * 4] + ph[i * 4 + 1] + ph[i * 4 + 2] < 762) { vide[i] = 0; k--; }
  if (k < 40) return [];
  const s = 2 ** (t.z - 12), f = await satellite(Math.floor(t.x / s), Math.floor(t.y / s)); if (!f) return [];
  const w = f.width / s, d = lis(f, N, (t.x % s) * w, (t.y % s) * w, w), S = WORLD / 2 ** t.z, x0 = t.x * S - WORLD / 2, y0 = WORLD / 2 - t.y * S, L = S * scaleAt(y0 - S / 2), F = [];
  const lum = new Float32Array(N * N), sat = new Float32Array(N * N), alt = new Float32Array(N * N); for (let i = 0; i < N * N; i++) { const a = d[i * 4], g = d[i * 4 + 1], c = d[i * 4 + 2]; lum[i] = .3 * a + .6 * g + .1 * c; sat[i] = Math.max(a, g, c) - Math.min(a, g, c); alt[i] = terrain.height(x0 + (i % N + .5) / N * S, y0 - (Math.floor(i / N) + .5) / N * S); }
  const bois = i => { const a = d[i * 4], g = d[i * 4 + 1], c = d[i * 4 + 2]; return vide[i] && alt[i] > 1 && alt[i] < 2100 && lum[i] < 62 && g >= a - 2 && g >= c + 3; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { // bandes de cases boisées
    if (!bois(j * N + i)) continue; const a = i; while (i < N && bois(j * N + i)) i++; if (i - a > 1 || j && bois((j - 1) * N + a) || j < N - 1 && bois((j + 1) * N + a)) F.push({ L: 'zone_de_vegetation', P: { nature: alt[j * N + a] > 900 ? 'Forêt fermée mixte' : 'Forêt fermée de feuillus' }, G: [[a / N, j / N, i / N, j / N, i / N, (j + 1) / N, a / N, (j + 1) / N]] });
  }
  const moy = (A, i, j) => { let m = 0, n = 0; for (let y = Math.max(0, j - 1); y <= Math.min(N - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(N - 1, i + 1); x++) { m += A[y * N + x]; n++; } return m / n; };
  const rect = (x, y, u, v, a, P) => { const c = Math.cos(a), q = Math.sin(a); F.push({ L: 'batiment', P, G: [[[-u, -v], [u, -v], [u, v], [-u, v]].flatMap(([e, g]) => [x + (e * c - g * q) / L, y + (e * q + g * c) / L])] }); };
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { // cases grises, ni champ ni roche : une ville
    const n = j * N + i, m = moy(sat, i, j), l = moy(lum, i, j), X = t.x * N + i, Y = t.y * N + j; if (!vide[n] || alt[n] < 1.5 || alt[n] > 1300 || m > 34 || l < 52 || l > 215) continue;
    const blk = [Math.floor(X / 14 + h2(Math.floor(Y / 14), 3) * .5), Math.floor(Y / 14)], a = h2(blk[0], blk[1]) * 1.57, r = h2(X, Y), r2 = h2(Y + 9, X), x = (i + .5 + (r - .5) * .7) / N, y = (j + .5 + (r2 - .5) * .7) / N;
    if (l > 150 && lum[n] > 150) { if (X % 2 && Y % 2) rect(x, y, 17 + r * 8, 12 + r2 * 9, a, { nature: 'Industriel, agricole ou commercial', hauteur: 7 + r * 4 }); continue; }
    if (m < 17 && l < 112) { if (r < .78) rect(x, y, 8 + r2 * 4, 5.5 + r * 2, a + (r2 > .5 ? 1.57 : 0), { usage_1: 'Résidentiel', hauteur: 9 + r2 * 9 }); continue; } // centre dense
    if (h2(X + 5, Y + 3) < 1.15 - m / 32) rect(x, y, 5 + r2 * 2.2, 4 + r * 1.2, a + (r2 > .6 ? 1.57 : 0), { usage_1: 'Résidentiel', hauteur: 4.5 + r2 * 2.5 });
  }
  return F;
}
