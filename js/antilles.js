// Antilles : Guadeloupe et Martinique passent par les mêmes services de l'IGN que la métropole. Les îles voisines n'y ont ni photo
// fine, ni relief, ni bâtiments : leurs tuiles sont préparées à l'avance dans data/antilles (outils : tools/antilles).
import { I } from './antilles-index.js';
import { WORLD } from './geo.js';

const D = 'data/antilles/', lire = o => Object.fromEntries(Object.entries(o || {}).map(([z, t]) => [z, new Set(t.split(';').filter(Boolean).flatMap(l => { const [y, q] = l.split(':'); return q.split(',').flatMap(p => { const [a, b] = p.split('-').map(Number); return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i + '/' + y); }); }))]));
const REL = lire(I.relief), SEUL = lire(I.seul), FOND = lire(I.fond), BLANC = lire(I.blanc)[15] || new Set(), TOPO = lire(I.topo)[12] || new Set(); // SEUL : l'IGN n'a rien ; FOND : sa photo s'arrête en cours de tuile
export const antilles = (lat, lon) => lat > 11.4 && lat < 19 && lon > -65.5 && lon < -58.8;
const IGN = [[-61.85, 15.80, -60.95, 16.55], [-61.26, 14.36, -60.78, 14.91]], lo = (z, x) => (x + .5) / 2 ** z * 360 - 180, la = (z, y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / 2 ** z))) * 57.29578;
export const zone = (z, x, y) => antilles(la(z, y), lo(z, x));
export const ign = (z, x, y) => { const a = la(z, y), o = lo(z, x); return IGN.some(b => o > b[0] && a > b[1] && o < b[2] && a < b[3]); }; // Guadeloupe et Martinique : tout vient de l'IGN
export const relief = (z, x, y) => REL[z] && REL[z].has(x + '/' + y) ? `${D}relief/${z}-${x}-${y}.png` : null;

const nom = (z, x, y) => `${D}photo/${z}-${x}-${y}.webp`, sous = (E, z, x, y) => { for (let q = Math.min(z, 14); q > 12; q--) { const s = 2 ** (z - q), X = Math.floor(x / s), Y = Math.floor(y / s); if (E[q] && E[q].has(X + '/' + Y)) return { z: q, x: X, y: Y, s, i: x % s, j: y % s, url: nom(q, X, Y) }; } return null; };
export const seule = (z, x, y) => z < 13 ? null : sous(SEUL, z, x, y) || (z > 14 && BLANC.has(Math.floor(x / 2 ** (z - 15)) + '/' + Math.floor(y / 2 ** (z - 15))) ? sous(FOND, z, x, y) : null); // tuile préparée qui remplace l'IGN, ou sa parente
export const fond = (z, x, y) => z > 12 ? sous(FOND, z, x, y) || sous(SEUL, z, x, y) : null; // pour remplir le blanc d'une photo de l'IGN
const im = new Map(); export const image = l => { let p = im.get(l.url); if (!p) { if (im.size > 16) im.delete(im.keys().next().value); p = fetch(l.url).then(r => r.ok ? r.blob() : Promise.reject(r.status)).then(b => createImageBitmap(b)).catch(() => { im.delete(l.url); return null; }); im.set(l.url, p); } return p; };
// Morceau d'une tuile préparée, au format d'une tuile demandée plus fine (null : la photo de l'IGN convient)
export const morceau = async (z, x, y) => { const l = seule(z, x, y); if (!l) return null; const f = await image(l); if (!f) throw 0; const w = f.width / l.s; return createImageBitmap(f, l.i * w, l.j * w, w, w); };

// Bâtiments, routes, bois et pistes, au schéma de la BD TOPO : paquets de 64 tuiles compressées. undefined : à demander à l'IGN.
const paq = new Map(), paquet = k => { let p = paq.get(k); if (!p) { if (paq.size > 5) paq.delete(paq.keys().next().value); p = fetch(`${D}topo/${k}.gz`).then(async r => { if (!r.ok) throw r.status; const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); const L = new Uint32Array(b, 0, 64), o = [256]; for (let i = 0; i < 64; i++) o.push(o[i] + L[i]); return { b, o }; }).catch(e => { paq.delete(k); throw e; }); paq.set(k, p); } return p; };
export const topo = (x, y) => TOPO.has((x >> 3) + '/' + (y >> 3)) ? paquet((x >> 3) + '-' + (y >> 3)).then(p => { const i = (y & 7) * 8 + (x & 7); return p.b.slice(p.o[i], p.o[i + 1]); }) : undefined;
export const faite = (x, y) => TOPO.has((x >> 3) + '/' + (y >> 3)); // tuile de niveau 15 préparée
export const ici = (mx, my) => antilles(Math.atan(Math.sinh(my / WORLD * 2 * Math.PI)) * 57.29578, mx / WORLD * 360);
