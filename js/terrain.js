// Terrain réel en continu : quadtree Web Mercator, relief Terrarium, orthophotos IGN.
import * as THREE from '../vendor/three.module.min.js';
import { Brume } from './brume.js';
import './grade.js';
import { WORLD, clamp, smooth, scaleAt } from './geo.js';
import { zone, ign, relief as reliefA, seule, fond, image, morceau } from './antilles.js';

const HMAX = 13, HMIN = 6, N = 32;
let ecran; const charge = () => { ecran = ecran || typeof document !== 'undefined' && document.getElementById('load'); return ecran && !ecran.classList.contains('off'); }; // derrière l'écran de chargement
const HURL = (z, x, y) => reliefA(z, x, y) || `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
export const PHOTO = (z, x, y) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
// Photo en image : celle de l'IGN, ou le morceau d'une tuile préparée pour les îles des Antilles qu'il ne couvre pas
export const vue = async (z, x, y) => await morceau(z, x, y) || fetch(PHOTO(z, x, y)).then(r => r.ok ? r.blob() : Promise.reject(r.status)).then(b => createImageBitmap(b));
const key = (z, x, y) => z * 4398046511104 + x * 2097152 + y;
const tx = (z, mx) => (mx / WORLD + 0.5) * 2 ** z, ty = (z, my) => (0.5 - my / WORLD) * 2 ** z;

// Relief de l'IGN (RGE ALTI, un à cinq mètres), plus net que le relief libre : demandé seulement en France et là où le terrain est accidenté.
// Tuiles d'origine en degrés, alignées en longitude sur les nôtres ; le service d'images, lui, recopie des lignes et laisse des stries.
const IGNH = (z, x, y) => `https://data.geopf.fr/wmts?SERVICE=WMTS&VERSION=1.0.0&REQUEST=GetTile&LAYER=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLE=normal&TILEMATRIXSET=WGS84G&TILEMATRIX=${z - 1}&TILEROW=${y}&TILECOL=${x}&FORMAT=image/x-bil;bits=32`;
const degs = new Map(), deg = (z, x, y) => { const k = z + '/' + x + '/' + y; let p = degs.get(k); if (!p) { p = fetch(IGNH(z, x, y), { signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined }).then(async r => { const b = r.ok && await r.arrayBuffer(); return b && b.byteLength === 262144 ? new Float32Array(b) : null; }).catch(() => null); degs.set(k, p); if (degs.size > 24) degs.delete(degs.keys().next().value); } return p; };
const vrai = v => v > -50 && v < 4900;
// Une tuile de relief au format du simulateur, tirée des deux ou trois tuiles en degrés qui la couvrent ; NaN où l'IGN n'a rien.
const ignTuile = async (z, x, y) => {
  const n = 2 ** z, R = j => (90 - Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (j + .5) / 256) / n))) * 180 / Math.PI) * n / 360 * 256 - .5, a = Math.floor(R(0)) - 1 >> 8, T = await Promise.all(Array.from({ length: (Math.floor(R(255)) + 2 >> 8) - a + 1 }, (_, i) => deg(z, x, a + i)));
  if (!T.some(t => t)) return null; const o = new Float32Array(65536);
  for (let j = 0; j < 256; j++) { const r = R(j), i = Math.floor(r), f = r - i, L = [-1, 0, 1, 2].map(k => [T[(i + k >> 8) - a], (i + k & 255) * 256]), w = [f * (-.5 + f * (1 - .5 * f)), 1 + f * f * (1.5 * f - 2.5), f * (.5 + f * (2 - 1.5 * f)), f * f * (.5 * f - .5)];
    for (let c = 0; c < 256; c++) { let h = 0; for (let k = 0; k < 4; k++) { const v = L[k][0] ? L[k][0][L[k][1] + c] : NaN; h += vrai(v) ? v * w[k] : NaN; } o[j * 256 + c] = h; } }
  return o;
};
const FR = (z, x, y) => { const n = 2 ** z, u = (x + .5) / n, v = (y + .5) / n; return u > .4855 && u < .5275 && v > .3335 && v < .3745 || ign(z, x, y); }; // métropole et Corse, Guadeloupe et Martinique
const pente = (d, z, y) => { let q = 0; for (let j = 4; j < 252; j += 8) for (let i = 4; i < 252; i += 8) q += Math.abs(d[j * 256 + i] - d[j * 256 + i + 4]) + Math.abs(d[j * 256 + i] - d[(j + 4) * 256 + i]); return q / (31 * 31 * 2) / (4 * WORLD / 2 ** z / 256 * scaleAt(WORLD / 2 - (y + .5) * WORLD / 2 ** z)); };
let relN = 0; const relQ = [], relP = () => { while (relN < 8 && relQ.length) { relN++; let b = 0, v = 1e9; relQ.forEach((q, i) => { const e = q.d(); if (e < v) { v = e; b = i; } }); relQ.splice(b, 1)[0]().finally(() => { relN--; relP(); }); } };
// Remplace d par le relief de l'IGN ; hors de France (points absents), le relief libre reste, avec un fondu sur une dizaine de points.
const precise = (d, z, x, y, dist) => new Promise(ok => { let fini = false; const t0 = performance.now(); if (z === HMAX && dist() < 1.6) setTimeout(() => { fini = true; ok(false); }, 3500); /* sous l'avion, le départ n'attend pas */ relQ.push(Object.assign(async () => { try { if (performance.now() - t0 > 25000) return ok(false);
  const h = await ignTuile(z, x, y); if (!h) return ok(false); const W = 256; let n = 0; for (let i = 0; i < 65536; i++) if (!(Math.abs(h[i] - d[i]) < 260)) { h[i] = NaN; n++; }
  if (n > 52000 || fini) return ok(false); if (!n) d.set(h); else { let m = Float32Array.from(h, v => vrai(v) ? 1 : 0); for (let p = 0; p < 2; p++) { const o = new Float32Array(65536); for (let j = 0; j < W; j++) { let q = 0; for (let i = -6; i <= 6; i++) q += m[j * W + clamp(i, 0, 255)]; for (let i = 0; i < W; i++) { o[i * W + j] = q / 13; q += m[j * W + clamp(i + 7, 0, 255)] - m[j * W + clamp(i - 6, 0, 255)]; } } m = o; } for (let i = 0; i < 65536; i++) if (vrai(h[i])) { const k = clamp(m[i] * 2 - 1, 0, 1); d[i] += (h[i] - d[i]) * k; } }
  ok(true); } catch (e) { ok(false); } }, { d: dist })); relP(); });
// File de téléchargement : priorité recalculée, annulation des tuiles devenues inutiles.
// Le relief libre contient de faux pics et de faux puits d'un à quelques points (1 800 m au bord de la mer près de Bastia) :
// un point très au-dessus ou très au-dessous d'au moins 7 des 8 points situés à `R` cases prend leur altitude médiane. Seuil plus bas près de la mer et en plaine.
export function lisse(d, z) {
  const T = z < 9 ? 900 : z === 9 ? 700 : z === 10 ? 420 : z === 11 ? 280 : 200, B = Math.min(T, 150), R = 5, c = v => v < 0 ? 0 : v > 255 ? 255 : v, V = new Float32Array(8), fix = [];
  for (let y = 0, i = 0; y < 256; y++) for (let x = 0; x < 256; x++, i++) {
    const h = d[i], a = h - d[y * 256 + c(x - R)], b = h - d[y * 256 + c(x + R)], e = h - d[c(y - R) * 256 + x], f = h - d[c(y + R) * 256 + x]; let p = (a > B) + (b > B) + (e > B) + (f > B), m = (a < -T) + (b < -T) + (e < -T) + (f < -T);
    if (p < 3 && m < 3) continue; let k = 0; for (const j of [-R, 0, R]) for (const q of [-R, 0, R]) if (j || q) V[k++] = d[c(y + j) * 256 + c(x + q)];
    V.sort(); const M = (V[3] + V[4]) / 2; if (h - V[6] > (V[6] < 60 ? B : T) && M < 250 || V[1] - h > T) fix.push(i, M); // en montagne, une aiguille est vraie
  }
  for (let k = 0; k < fix.length; k += 2) d[fix[k]] = fix[k + 1]; return fix.length / 2;
}
// Au-delà de la frontière, la photo détaillée (niveaux 13 et plus) est blanche, mais l'image satellite existe jusqu'au niveau 12.
// Tuile toute blanche : null, la terre garde l'image du niveau 12. Tuile à cheval : le blanc est rempli avec cette image.
const petit = typeof document === 'undefined' ? {} : document.createElement('canvas'), sat = new Map(); petit.width = petit.height = 16; const petitC = petit.getContext && petit.getContext('2d', { willReadFrequently: true }); // sans document : essais en ligne de commande
export const satellite = (x, y) => { const k = x + '/' + y; let p = sat.get(k); if (!p) { if (sat.size > 24) sat.delete(sat.keys().next().value); p = fetch(PHOTO(12, x, y)).then(r => r.ok ? r.blob() : null).then(b => b && createImageBitmap(b)).catch(() => null); sat.set(k, p); } return p; };
async function comble(b, z, x, y) {
  petitC.drawImage(b, 0, 0, 16, 16); const q = petitC.getImageData(0, 0, 16, 16).data; let n = 0; for (let i = 0; i < 1024; i += 4) if (q[i] + q[i + 1] + q[i + 2] > 762) n++;
  if (!n) return b; if (n === 256) { b.close(); return null; }
  const a = fond(z, x, y), s = a ? a.s : 2 ** (z - 12), f = await (a ? image(a) : satellite(Math.floor(x / s), Math.floor(y / s))); if (!f) return b;
  const c = document.createElement('canvas'), w = c.width = c.height = b.width, g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); const im = g.getImageData(0, 0, w, w), d = im.data;
  let A = new Float32Array(w * w), B = new Float32Array(w * w); for (let i = 0; i < A.length; i++) A[i] = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > 250 ? 1 : 0;
  // du blanc isolé (toit, neige) reste ; le bord du vrai blanc s'élargit de 4 points, puis se fond sur une dizaine
  const passe = (a, b, r, f) => { for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { let v = 0, n = 0; for (let k = -r; k <= r; k++) if (x + k >= 0 && x + k < w) { const q = a[y * w + x + k]; v = f ? Math.max(v, q) : v + q; n++; } b[x * w + y] = f ? v : v / n; } }; // rend l'image transposée : deux passages la remettent droite
  passe(A, B, 3, 0); passe(B, A, 3, 0); for (let i = 0; i < A.length; i++) A[i] = A[i] > .9 ? 1 : 0; passe(A, B, 9, 1); passe(B, A, 9, 1); passe(A, B, 4, 0); passe(B, A, 4, 0);
  for (let i = 0; i < A.length; i++) d[i * 4 + 3] = Math.min(d[i * 4 + 3], 255 * (1 - A[i]));
  g.putImageData(im, 0, 0); g.globalCompositeOperation = 'destination-over'; const l = f.width / s; g.drawImage(f, (x % s) * l, (y % s) * l, l, l, 0, 0, w, w); b.close(); return createImageBitmap(c);
}
// Emprises militaires : l'IGN y publie une photo en gros carrés d'environ 8 m. On les reconnaît à leurs bords francs entre deux
// aplats, puis on les fond en teintes continues ; l'herbe et le grain dessinés par le sol font le reste.
const petitM = typeof document !== 'undefined' && document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const q15 = new Map(), photo15 = (x, y) => { const k = x + '/' + y; let p = q15.get(k); if (!p) { if (q15.size > 24) q15.delete(q15.keys().next().value); p = fetch(PHOTO(15, x, y)).then(r => r.ok ? r.blob() : null).then(b => b && createImageBitmap(b)).catch(() => null); q15.set(k, p); } return p; };
export async function floute(b, z, tx, ty) {
  const w = b.width, c = petitM, cv = c.canvas; if (w !== 256) return null; if (cv.width !== w) cv.width = cv.height = w; c.drawImage(b, 0, 0); let net = 0, tot = 0; const pas = z > 16 ? 2 : 1;
  for (const y0 of [20, 84, 148, 212]) { const d = c.getImageData(0, y0, w, 8).data, L = (x, y) => d[(y * w + x) * 4 + 1]; for (let y = 0; y < 8; y += 2) for (let x = 3; x < w - 3; x++) { const g = Math.abs(L(x + 1, y) - L(x, y)); if (g < 7) continue; tot++; if (Math.abs(L(x, y) - L(x - pas, y)) < 4 && Math.abs(L(x + 1 + pas, y) - L(x + 1, y)) < 4) net++; } }
  if (tot > (z > 16 ? 950 : 1500) || net < tot * .055) return null;
  const im = c.getImageData(0, 0, w, w), d = im.data, C = 16, n = w / C, M = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let q = 0, k = 0, u = 0; for (let y = j * C; y < j * C + C; y++) for (let x = i * C; x < i * C + C - 1; x++) { const g = Math.abs(d[(y * w + x + 1) * 4 + 1] - d[(y * w + x) * 4 + 1]); u++; if (g < 4) q++; if (g > 8 && g < 90) k++; } M[j * n + i] = q / u > (z > 16 ? .50 : .34) ? 1 : 0; }
  const m2 = document.createElement('canvas'); m2.width = m2.height = n; const mc = m2.getContext('2d'), mi = mc.createImageData(n, n); for (let i = 0; i < n * n; i++) { let v = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const a = i % n + x, e = Math.floor(i / n) + y; v += a < 0 || e < 0 || a >= n || e >= n ? M[i] : M[e * n + a]; } mi.data[i * 4 + 3] = v > 4 ? 255 : 0; } mc.putImageData(mi, 0, 0);
  const f = 2 ** (z - 15), l = 256 / f, r = z > 16 ? 26 : 52, g0 = r / l, im15 = await photo15(Math.floor(tx / f), Math.floor(ty / f)), sx = (tx % f) * l, sy = (ty % f) * l, mg = 2 / g0; // teinte prise au niveau 15, avec une marge : les tuiles voisines se raccordent
  const pt = document.createElement('canvas'); pt.width = pt.height = r + 4; const pc = pt.getContext('2d'); pc.imageSmoothingQuality = 'high'; if (im15) { pc.drawImage(b, 0, 0, r + 4, r + 4); pc.drawImage(im15, sx - mg, sy - mg, l + 2 * mg, l + 2 * mg, 0, 0, r + 4, r + 4); } else pc.drawImage(b, 2, 2, r, r); const e = w / r; const gd = document.createElement('canvas'); gd.width = gd.height = w; const g = gd.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(m2, 0, 0, w, w); g.globalCompositeOperation = 'source-in'; g.drawImage(pt, -2 * e, -2 * e, w + 4 * e, w + 4 * e); g.globalCompositeOperation = 'destination-over'; g.drawImage(b, 0, 0); b.close(); return createImageBitmap(gd);
}
const aplats = b => { const c = petitM, w = b.width; c.canvas.width = c.canvas.height = w; c.drawImage(b, 0, 0); let q = 0, u = 0; for (const y0 of [12, 70, 128, 190, 240]) { const d = c.getImageData(0, y0, w, 1).data; for (let x = 0; x < w - 1; x++) { u++; if (Math.abs(d[x * 4 + 5] - d[x * 4 + 1]) < 3) q++; } } return q / u > .80; };
export const MIL = [['LFOJ',47.9878,1.76056],['LFSI',48.636,4.89942],['LFBM',43.9117,-0.5075],['LFBG',45.6583,-0.3175],['LFMO',44.1405,4.86672],['LFMI',43.5227,4.92384],['LFSX',47.78775,6.35342],['LFMC',43.3847,6.38714],['LFRJ',48.5303,-4.15164],['LFRL',48.2817,-4.44502],['LFRH',47.7606,-3.44],['LFBC',44.5333,-1.125],['LFOE',49.0287,1.21986],['LFPV',48.77441,2.2031],['LFMY',43.6064,5.10925],['LFSO',48.5831,5.955],['LFOA',47.0533,2.6325],['LFTH',43.0973,6.14603],['LFSD',47.2689,5.09],['LFQP',48.7662,7.20055],['LFQE',49.2269,5.67222],['LFBY',43.6892,-1.06889],['LFXA',45.9873,5.32844],['LFOC',48.05791,1.37931],['LFKS',41.9244,9.406],['LFOT',47.4322,0.72761],['LFPC',49.2535,2.51914],['LFSM',47.487,6.79054]]; // aérodromes militaires
const militaire = (z, x, y) => { const n = 2 ** z, lo = (x + .5) / n * 360 - 180, la = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / n))) * 57.29578; return MIL.some(([, a, o]) => Math.hypot(la - a, (lo - o) * .69) < .034); };
class Loader {
  constructor(max) { this.max = max; this.q = []; this.n = 0; this.ok = 0; this.ko = 0; this.last = ''; }
  add(url, pri, wanted, done) { this.q.push({ url, pri, wanted, done, tries: 0, at: 0 }); }
  pump() {
    if (this.n >= this.max || !this.q.length) return;
    const now = performance.now();
    this.q = this.q.filter(j => { if (j.wanted()) return true; j.done(null, true); return false; });
    this.q.sort((a, b) => a.pri() - b.pri());
    for (let i = 0; i < this.q.length && this.n < this.max;) {
      const j = this.q[i]; if (j.at > now) { i++; continue; }
      this.q.splice(i, 1); this.n++;
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 15000);
      fetch(j.url, { mode: 'cors', signal: ctl.signal }).then(r => { if (r.status === 404 || r.status === 400) return null; if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then(b => b && b.size > 0 && /image/.test(b.type || 'image') ? createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).catch(() => createImageBitmap(b)) : null)
        .then(b => { this.ok++; j.done(b, false); })
        .catch(e => { this.ko++; this.last = String(e.message || e); if (++j.tries < 4) { j.at = performance.now() + 1500 * 3 ** j.tries; this.q.push(j); } else j.done(null, true); })
        .finally(() => { clearTimeout(to); this.n--; });
    }
  }
}

const VERT = `
attribute vec3 nrm; attribute float raw;
uniform vec4 uvT, mkT; uniform float uCurve;
varying vec2 vUv, vMk, vRel; varying vec3 vN; varying vec3 vW; varying float vRaw; varying float vH;
void main(){
  vRel = uv; vUv = uv * uvT.xy + uvT.zw; vMk = uv * mkT.xy + mkT.zw; vRaw = raw; vH = position.y;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(vec3(nrm.x, nrm.y, nrm.z));
  vec2 d = w.xz - cameraPosition.xz; w.y -= dot(d, d) * uCurve;
  vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = `
precision highp float;
uniform sampler2D map, herbe, mk, ton, rel; uniform float hasTon, hasRel; uniform float hasMk, hasMap, uNight, uFog, uTime, uSnow, uSeed; uniform vec4 uSais; uniform vec3 uSun, uSunC, uAmb, uFogC, uFogS; uniform vec2 uOff; uniform float uWet, uEt; uniform vec4 uMer;
varying vec2 vUv, vMk, vRel; varying vec3 vN; varying vec3 vW; varying float vRaw; varying float vH;
#include <brume>
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
void main(){ vec3 sC = uSunC * brSol(vW);
  vec2 uX = dFdx(vUv) * 256., uY = dFdy(vUv) * 256.; float lx = dot(uX, uX), ly = dot(uY, uY), lA = .5 * log2(max(max(min(lx, ly), max(lx, ly) / 16.), 1e-9)); // niveau de détail de la photo, calculé une fois : les lectures floues n'ont pas besoin du filtre anisotrope, très coûteux
  vec3 V = vW - cameraPosition; float d = length(V); V /= d;
  vec3 n = normalize(vN); vec2 g = vW.xz + uOff; if (hasRel > .5) { vec3 r = texture2D(rel, vRel).xyz * 2. - 1.; n = normalize(r); }
  float sl = 1.0 - n.y;
  // couleur de secours, dérivée du relief, seulement là où la photo manque
  float n1 = 0., n3 = 0.; 
#ifdef HAUT
if (vH > uSnow - 600.) { n1 = ns(g * .0021); n3 = ns(g * .0006); }
#endif

  vec3 c = vec3(0.);
  float ph = 0., bdp = 0., blc = 0.; vec3 flou = vec3(0.); // l'IGN renvoie du blanc pur hors couverture : on garde alors la couleur de secours
  if (hasMap > .5) { vec3 a = textureLod(map, vUv, max(lA + 4., 0.)).rgb, p0 = texture2D(map, vUv).rgb; 
#ifdef PRES
if (d < 2500.) p0 = max(p0 * .35, p0 + (p0 - textureLod(map, vUv, max(lA + 1.6, 0.)).rgb) * .55 * (1. - smoothstep(300., 2500., d)));
#endif
 float bl0 = min(a.r, min(a.g, a.b)); ph = max(1. - smoothstep(.975, .995, bl0), smoothstep(1200., 1600., vH)); /* en altitude, le blanc pur est de la vraie neige */ 
#ifdef EAU
if (vRaw < 5. && vH < 5.) flou = textureLod(map, vUv, max(lA + 4.5, 0.)).rgb; if (vRaw < .6 && vH < 1.5) { vec3 bl = textureLod(map, vUv, max(lA + 1.8, 0.)).rgb; blc = smoothstep(.70, .82, max(min(bl.r, min(bl.g, bl.b)), min(p0.r, min(p0.g, p0.b)))); flou = textureLod(map, vUv, max(lA + 2.5, 0.)).rgb; vec3 b7 = textureLod(map, vUv, max(lA + 7., 0.)).rgb; ph *= 1. - smoothstep(.62, .8, max(max(bl0, min(p0.r, min(p0.g, p0.b))), min(flou.r, min(flou.g, flou.b)))); bdp = 1. - smoothstep(.36, .62, max(min(b7.r, min(b7.g, b7.b)), min(flou.r, min(flou.g, flou.b)) - .1)) * smoothstep(.12, .04, max(b7.r, max(b7.g, b7.b)) - min(b7.r, min(b7.g, b7.b))); }
#endif
 /* en mer, la photo s'arrête : on s'en écarte peu à peu */ { float tm = uEt * length(fwidth(vW.xz)) / max(length(fwidth(vUv)), 1e-7) / 256., sat = smoothstep(17.5, 21., tm), l0 = max(dot(p0, vec3(.3,.6,.1)), .004); /* jusqu'au niveau 12, l'IGN sert une image satellite aux couleurs vives, ensuite la photo aérienne, plus grise : mêmes teintes pour les deux, réglage mesuré sur seize lieux */
    vec3 q0 = vec3(l0) + (p0 - l0) * vec3(1.13, 1.13, 1.16); if (sat > 0.) q0 = mix(q0, .80 * pow(l0, .85) * (vec3(1.) + (p0 / l0 - 1.) * .68), sat); p0 = max(q0, 0.); }
    c = pow(p0, vec3(1.05)) * 1.04; }
  if (ph < 1.) { n1 = ns(g * .0021); n3 = ns(g * .0006); float n2 = ns(g * .013);
  vec2 cell = floor(g / 260.0 + n1 * 0.7); float c0 = h21(cell);
  vec3 field = mix(vec3(.33,.42,.20), vec3(.58,.54,.32), c0); field = mix(field, vec3(.20,.31,.13), step(.62, n1 * .7 + n3 * .5));
  vec3 proc = mix(field, vec3(.17,.27,.12), smoothstep(350., 900., vH + 300. * n1));
  proc = mix(proc, vec3(.40,.42,.27), smoothstep(1700., 2200., vH + 300. * n2));
  proc = mix(proc, vec3(.45,.43,.40), smoothstep(.22, .42, sl)); proc = mix(proc, vec3(.93,.95,.98), smoothstep(2500., 3000., vH + 400. * n2) * (1. - smoothstep(.3,.5,sl)));
  proc *= .82 + .3 * n2; c = mix(proc, c, ph); }


#ifdef ETIRE
  if (hasMap > .5 && ph > .5 && d < 14000.) { // image satellite étirée (hors de France) : parcelles, bosquets et grain dessinés à la place du flou
    float tx = uEt * length(fwidth(vW.xz)) / max(length(fwidth(vUv)), 1e-7) / 256., k = smoothstep(9., 16., tx) * (1. - smoothstep(5000., 14000., d));
    if (k > 0.) { vec2 gl = vW.xz + mod(uOff, 5000.); float px = length(fwidth(gl)), l = dot(c, vec3(.3,.6,.1)), vert = smoothstep(-.01, .03, c.g - max(c.r, c.b)) * (1. - smoothstep(.10, .22, l));
      float a1 = ns(gl / 34.) - .5, a2 = (ns(gl / 11.) - .5) * (1. - smoothstep(4., 14., px)), a3 = (ns(gl / 3.7) - .5) * (1. - smoothstep(1.3, 4.5, px));
      float ar = smoothstep(.02, .22, a2 + a1 * .6 + a3 * .3); vec2 dj = vec2(a1 + a2 * .9 + a3 * .5, (ns(gl / 13. + 60.) - .5) * 1.5 + (ns(gl / 4.1 + 80.) - .5) * .6 * (1. - smoothstep(1.3, 4.5, px))) * 30. * k; vec3 cj = texture2D(map, vUv + dj / (256. * tx)).rgb; c = mix(c, pow(cj, vec3(1.05)) * 1.04, k); // bords des parcelles rendus nets et irréguliers
      c = mix(c, mix(vec3(l), c, .82) * .88, k); c *= 1. + k * mix(a1 * .22 + a2 * .22 + a3 * .20, ar * -.42 + .16 + a3 * .5, vert); }
  }
#endif

  // matières relevées par l'IGN : routes, voies d'aérodrome, eau
  float road = 0., taxi = 0., eau = 0., aire = 0., mka = 1., fr0 = 1. - smoothstep(900., 2600., d);

#ifdef PRES
  if (hasMk > .5) { vec4 k = texture2D(mk, vMk); mka = k.a; eau = smoothstep(.35, .65, k.b); vec2 gl = vW.xz + mod(uOff, 1000.); float lu = dot(c, vec3(.3,.6,.1)), e1 = 0.; if (fr0 > 0. && k.r > .08 && k.r < .5) e1 = (ns(gl * .9) - .5) * .12;
    road = smoothstep(.16, .34, k.r + e1 * .5) * fr0; taxi = smoothstep(.16, .34, k.g) * fr0; float nr = 1. - smoothstep(40., 260., d), g1 = .5, g2 = .5; if (max(road, taxi) > 0.) { g1 = ns(gl * .31); if (nr > 0.) g2 = ns(gl * 7.) * .6 + ns(gl * 23.) * .4; }
    if (road > 0.) { vec3 as = mix(vec3(.115,.118,.122), vec3(lu), .42) * (.86 + .2 * g1) * (1. + nr * .5 * (g2 - .5)); c = mix(c, as, road * .85); c = mix(c, vec3(.62), smoothstep(.62, .84, k.r) * road * (.35 + .4 * (1. - smoothstep(100., 900., d)))); }
    if (taxi > 0.) { float cl = smoothstep(.17, .24, lu); vec2 sl = abs(fract(gl / 7.5) - .5) * 7.5; float jw = max(.05, fwidth(gl.x) + fwidth(gl.y)), jt = (1. - smoothstep(.02, .03 + jw, 3.75 - max(sl.x, sl.y))) * (1. - smoothstep(.15, 1.1, jw)) * min(1., .08 / jw); vec3 su = mix(vec3(.13,.132,.136), vec3(.40,.395,.375), cl); float pr = .45; if (hasTon > .5) { vec4 b = texture2D(ton, vMk); aire = clamp(b.a * 2. - 1., 0., 1.) * taxi; b.a = smoothstep(.1, .45, b.a); vec3 bt = pow(b.rgb, vec3(1.05)) * 1.04; float bl = dot(bt, vec3(.3,.6,.1)); bt = mix(vec3(bl) * vec3(1.02, 1., .965), bt, .35); float ec = log(max(lu, .004) / max(bl, .004)); cl = mix(cl, smoothstep(.17, .24, bl), b.a); su = mix(su, mix(bt, mix(vec3(.13,.132,.136), vec3(.40,.395,.375), cl), .25), b.a); pr = mix(.45, .55 * (1. - smoothstep(.16, .5, ec > 0. ? ec * .7 : -ec)), b.a); } su = mix(su, c, pr) * (.86 + .22 * g1) * (1. + nr * .45 * (g2 - .5)) * (.93 + .1 * h21(floor(gl / 7.5)) * cl); su *= 1. - jt * mix(.12, .42, cl); { float ls = dot(su, vec3(.3,.6,.1)); su = mix(vec3(ls) * vec3(1.01, 1., .975), su, .7) * (1. - .30 * smoothstep(.20, .50, ls)); } c = mix(c, su, taxi * (hasTon > .5 ? 1. : .9)); } }
#else
  if (hasMk > .5) mka = texture2D(mk, vMk).a;
#endif


#ifdef PRES
  float near = 1. - smoothstep(50., 280., d); near *= 1. - max(road, taxi);
  if (near > 0. && vRaw > .6) { // matière fine : brins d'herbe sur le vert, grain sur le sol nu et le bitume
    vec2 gl = vW.xz + mod(uOff, 100.); vec3 t1 = texture2D(herbe, gl / 4.).rgb, t2 = texture2D(herbe, gl.yx / 12.5 + .37).rgb; float k = dot(t1, vec3(.3,.6,.1)) / .10 * .55 + dot(t2, vec3(.3,.6,.1)) / .10 * .45, green = smoothstep(-.004, .02, c.g - max(c.r * .97, c.b)), sec = (1. - green) * smoothstep(.03, .10, c.r - c.b) * smoothstep(.0, .05, c.g - c.b);
    float grit = 1. + .16 * (ns(gl * 9.) * .5 + ns(gl * 31.) * .5 - .5); c *= mix(1., mix(grit, clamp(k, .45, 1.6), min(1., green * .85 + .15 + sec * .60)), near); if (sec > 0.) { float tf = ns(gl * .55) * .55 + ns(gl * 1.9 + 7.) * .45, l0 = dot(c, vec3(.3,.6,.1)); c = mix(c, mix(vec3(l0) * vec3(.94, .97, .76), c * 1.02, smoothstep(.36, .62, tf)) * mix(.80, 1.08, smoothstep(.25, .7, tf)), sec * near * .75); } /* herbe sèche : touffes et sol nu, là où la photo est floue */  c = mix(c, mix(vec3(dot(c, vec3(.3,.6,.1))), c, .8) * vec3(1.05, 1.0, .86), green * near * .6);
  }
  if (near > 0. && vRaw > .6 && ph > .5) { // sols gris hors des voies : la photo étirée y laisse des véhicules flous ; on garde la teinte, on efface les taches, on ajoute le grain
    vec3 cm = pow(textureLod(map, vUv, max(lA + 3.5, 0.)).rgb, vec3(1.05)) * 1.04; float l1 = dot(c, vec3(.3,.6,.1)), l2 = dot(cm, vec3(.3,.6,.1)), s2 = max(cm.r, max(cm.g, cm.b)) - min(cm.r, min(cm.g, cm.b)), gris = (1. - smoothstep(.025, .07, s2 / (l2 + .15))) * smoothstep(.03, .08, l2) * near * (1. - smoothstep(120., 280., d)); vec2 ga = vW.xz + mod(uOff, 1000.);
    if (gris > .01) { vec3 as = mix(vec3(l2), cm, .6) * (.90 + .20 * ns(ga * .29)) * (1. + .42 * (ns(ga * 7.) * .6 + ns(ga * 23.) * .4 - .5)); c = mix(c, as, gris * .72); } }
#endif

  c *= 1. - .32 * smoothstep(.97, .88, mka) * (1. - smoothstep(3000., 4900., d)); // sous-bois à l'ombre des arbres en relief

#ifdef SAIS
  if (ph > .5 && vRaw > .8 && uSais.x + uSais.y + uSais.z > .01) { // saisons : la photo est prise en été ; bois et champs changent de couleur (x hiver, y automne, z printemps, w part de feuillage persistant)
    vec3 m2 = c; if (d < 3500.) m2 = mix(textureLod(map, vUv, max(lA + 2.5, 0.)).rgb, c, smoothstep(2200., 3500., d)); float lm = dot(m2, vec3(.3,.6,.1)), ls = dot(c, vec3(.3,.6,.1)), libre = (1. - max(road, max(taxi, eau))) * step(.8, vRaw), sur = smoothstep(.97, .88, mka);
    float foret = libre * max(sur, (1. - smoothstep(.050, .070, lm)) * smoothstep(.02, .11, (max(c.g, m2.g) - max(m2.r, .001)) / max(m2.g, .004)));
    if (foret > .02) {
      vec2 gs = vW.xz + mod(uOff, 5000.); float gr = ns(gs / 9.), gg = ns(gs / 110.), pin = max(uSais.w, smoothstep(900., 1500., vH) * .8);
      if (hasMk > .5) { if (sur < .5) foret *= smoothstep(.85, .6, lm / max(dot(textureLod(map, vUv, max(lA + 5., 0.)).rgb, vec3(.3,.6,.1)), .01)); pin = mix(pin, max(uSais.w, smoothstep(.62, .75, mka)), sur); } // bois relevés par l'IGN ; ailleurs, seulement les haies plus sombres que le champ
      float feu = foret * (1. - smoothstep(-.12, .12, pin - (gg * .7 + gr * .3) - .02 + (pin - .5) * .5));
      if (uSais.y > .01) { vec3 roux = mix(mix(vec3(1.25, 1.02, .30), vec3(1.55, .88, .24), smoothstep(.3, .6, gr)), vec3(1.42, .76, .30), smoothstep(.45, .75, gg)); roux = mix(roux, vec3(.85, 1.02, .45), smoothstep(.62, .35, gg) * .55); c = mix(c, roux * (ls * 1.25 + .008), feu * uSais.y * .85); }
      c = mix(c, vec3(1.07, .98, .89) * (ls * 1.25 + .022) * (.88 + .24 * gr), feu * uSais.x * .9); c = mix(c, vec3(.92, 1.10, .42) * (ls * 1.35 + .006), feu * uSais.z * .6);
    } else if (lm > .12 && vH < 900.) { // chaumes et blés mûrs
      float te = (m2.r - m2.g) / lm, sa = (max(m2.r, m2.g) - m2.b) / lm, champ = libre * smoothstep(.12, .18, lm) * smoothstep(.12, .24, sa) * (1. - smoothstep(500., 900., vH)) * (1. - smoothstep(.12, .25, sl)) * smoothstep(4., 9., vRaw);
      if (champ > .02) { if (hasMk > .5) champ *= 1. - smoothstep(.03, .07, texture2D(mk, vMk, 5.).r); vec3 terre = vec3(1.28, .93, .66), ble = vec3(.80, 1.13, .42); float vert = max(1. - smoothstep(.02, .12, te), smoothstep(.40, .46, lm)), h = max(uSais.x, uSais.y * .8);
        c = mix(c, mix(terre, ble, vert) * (ls * .24 + .045), champ * h * .85); c = mix(c, mix(ble, vec3(1.32, 1.0, .10) * 1.25, smoothstep(.03, .06, te) * (1. - smoothstep(.10, .13, te))) * (ls * .42 + .07), champ * uSais.z * .8); } } // au printemps, blé en herbe et colza
  }
#endif

  float snowl = 0.; 
#ifdef HAUT
if (vH > uSnow - 600.) snowl = smoothstep(uSnow - 200., uSnow + 250., vH + 260. * n1 + 300. * (ns(g * .011) - .5)) * (1. - smoothstep(.24, .42, sl + (ns(g * .027) - .5) * .14)); if (uSnow > 2800.) snowl *= 1. - smoothstep(-.5, .5, ph); // en été, la photo montre déjà les vrais névés
  if (snowl > 0.) { // la neige garde le dessin du sol : haies et bois percent, routes et pistes dégagées, congères
    float l0 = dot(c, vec3(.3,.6,.1)), l1 = clamp(l0 * 1.6 / (l0 + .16), .3, 1.15), bois = 1. - smoothstep(.035, .105, l0); vec3 ng = vec3(.86,.89,.94) * mix(1., mix(.74, 1.05, l1) * (.95 + .10 * n3), smoothstep(-.5, .5, ph)) ; vec3 sale = mix(c * .9, vec3(.50,.51,.53), .30);
    c = mix(c, mix(mix(ng, sale, max(road * .85, taxi * .8)), c * mix(.8, 1., smoothstep(1700., 2200., vH)) + mix(.045, .012, smoothstep(1700., 2200., vH)), bois * mix(.72, .95, smoothstep(1700., 2200., vH))), snowl * .94); }
#endif

  float lum = dot(c, vec3(.3,.6,.1)), sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  float sea = 0.;
#ifdef EAU
  sea = smoothstep(-.3, -2.5, vRaw);
  if (vRaw < .6 && ph < .5) sea = max(sea, step(vH, .5));
  if (ph > .5 && vRaw < .6) sea = max(sea, smoothstep(.0, .05, c.b - c.r) * (1. - smoothstep(.22, .34, lum)) * step(vH, 1.5));
  if (ph > .5 && vRaw < .3 && vH < .6) sea = max(sea, smoothstep(.3, .05, vRaw) * (1. - smoothstep(.30, .42, dot(flou, vec3(.3,.6,.1)))) * (1. - smoothstep(.015, .055, flou.r - flou.b)) * (1. - smoothstep(.02, .06, flou.g - flou.b))); // eau sombre ou grise que sa couleur ne trahit pas
  if (hasMap > .5 && vRaw < .6 && vH < .6) sea = max(sea, 1. - smoothstep(.55, .98, bdp));
  if (ph > .5 && vRaw >= .3 && vRaw < 5. && vH < 5.) sea = max(sea, smoothstep(.02, .04, flou.b - flou.r) * (1. - smoothstep(.13, .18, dot(flou, vec3(.3,.6,.1)))) * (1. - max(taxi, road)) * smoothstep(.012, .03, textureLod(map, vUv, max(lA + 7., 0.)).b - textureLod(map, vUv, max(lA + 7., 0.)).r)); // baies que le relief a comblées
  if (hasMap > .5 && vRaw < .6 && vH < .6) sea = max(sea, step(.01, ph) * step(ph, .97));
  float pur = 0.; // bord de la photo, au large : du blanc pur à côté
  if (hasMap > .5 && vRaw < .6 && vH < .6 && lum > .10) { float bl = 0., R = 9. * max(length(fwidth(vUv)), 1. / 256.); for (int a = 0; a < 4; a++) { vec2 o = a == 0 ? vec2(R, 0.) : a == 1 ? vec2(-R, 0.) : a == 2 ? vec2(0., R) : vec2(0., -R); vec3 q = texture2D(map, vUv + o).rgb; bl = max(bl, min(q.r, min(q.g, q.b))); } pur = smoothstep(.70, .92, bl); sea = max(sea, smoothstep(.93, .97, bl)); } // liseré clair au bord de la photo : du blanc pur juste à côté
  sea = max(sea, blc); // liseré presque blanc au bord de la photo, au large
  if (ph > .5) eau *= 1. - smoothstep(.15, .25, dot(flou, vec3(.3,.6,.1))) * (1. - smoothstep(5., 8., vH)) * step(vRaw, 8.); // estran : le chenal du plan ne suit plus les bancs de sable
  eau *= 1. - smoothstep(700., 1750., d); // plus loin, la photo suffit : pas de marche de couleur au bord des tuiles détaillées
  sea = max(sea, eau * step(.3, vRaw));
#endif

#ifdef HAUT
  float nev = 0.; if (vH > 1300. && sea < .5) nev = smoothstep(.60, .84, lum) * (1. - smoothstep(.06, .14, sat)) * smoothstep(1300., 1800., vH);
  if (vH > 1300. && sea < .5) { float par = smoothstep(.20, .40, 1. - n.y + (lum - .72) * -.35) * smoothstep(1300., 1800., vH); // paroi : la neige n'y tient pas, et la photo surexpose le granite
    nev *= 1. - par * (1. - smoothstep(.86, .97, lum)); vec3 roc = pow(max(c, vec3(.001)), vec3(1.45)) * vec3(.66, .64, .62); c = mix(c, roc, par * (1. - nev) * smoothstep(.28, .58, lum)); }
  if (nev > 0.) { // névés et glaciers : la photo y est brûlée, on redonne du modelé (creux, vagues de vent, crevasses)
    vec2 q = g + (ns(g * .004) - .5) * 60.; float f1 = 1. - smoothstep(60., 170., length(fwidth(g))), f2 = 1. - smoothstep(14., 45., length(fwidth(g))), f3 = 1. - smoothstep(3., 11., length(fwidth(g))); vec2 e1 = vec2(24., 0.), e2 = vec2(7., 0.), e3 = vec2(2., 0.); vec2 u1 = q * .0068, u2 = q * .024, u3 = q * vec2(.12, .05);
    vec2 pt = vec2(ns(u1 + e1 * .0068) - ns(u1 - e1 * .0068), ns(u1 + e1.yx * .0068) - ns(u1 - e1.yx * .0068)) * 1.1 * f1 + vec2(ns(u2 + e2 * .024) - ns(u2 - e2 * .024), ns(u2 + e2.yx * .024) - ns(u2 - e2.yx * .024)) * .55 * f2 + vec2(ns(u3 + e3 * .12) - ns(u3 - e3 * .12), ns(u3 + e3.yx * .05) - ns(u3 - e3.yx * .05)) * .16 * f3;
    n = normalize(n - vec3(pt.x, 0., pt.y) * nev * .8); c = mix(c, min(c, vec3(.80, .83, .87)) * (.93 + .10 * ns(u1 * 2.3)), nev); }
#endif

  float dl = max(dot(n, uSun), 0.), flatL = max(uSun.y, 0.05);
  c *= 1. - .30 * uWet * step(.5, vRaw);
  vec3 col = c * (uAmb + sC * mix(dl, dl / flatL * flatL, .5));
#ifdef EAU
  if (sea > 0.) {
    vec2 w = g * .02; float t = uTime * .35;
    vec3 wn = normalize(vec3(ns(w*1.7 + t) - ns(w*1.7 - t + 9.), 7. + d * .002, ns(w*1.9 - t + 4.) - ns(w*1.9 + t + 17.)));
    float fd = 1. - smoothstep(300., 5000., d); vec2 w2 = g * .11, w3 = g * .47; wn = normalize(wn + fd * .16 * vec3(ns(w2 + t * 2.) - ns(w2 + 31. - t * 1.6) + .6 * (ns(w3 - t * 3.) - ns(w3 + 11. + t * 2.6)), 0., ns(w2 + 57. - t * 1.8) - ns(w2 + 83. + t * 2.) + .6 * (ns(w3 + 23. + t * 3.) - ns(w3 + 71. - t * 2.4))));
    vec3 r = reflect(V, wn); float fr = .03 + .42 * pow(1. - max(-V.y, 0.), 5.);
    float gros = ns(g * .00023) * .6 + ns(g * .0011) * .4; vec3 deep = uMer.rgb * (.86 + .28 * gros) * (uAmb + sC * .7);
    deep = mix(deep, mix(vec3(.055,.075,.06), hasMap > .5 ? min(textureLod(map, vUv, max(lA + 3., 0.)).rgb, vec3(.16)) : c, .72) * (uAmb + sC * .6), eau * step(.3, vRaw)); // rivières et lacs : plus sombres et verts que la mer
    if (ph > .5) { float fond = smoothstep(.10, .24, lum) * .75 + .15; deep = mix(deep, col, smoothstep(-12., -1., vRaw) * fond * bdp * step(.97, ph) * (1. - smoothstep(.03, .09, lum - dot(flou, vec3(.3,.6,.1)))) * (1. - smoothstep(.36, .5, lum)) * (1. - eau) * (1. - pur)); } // hauts-fonds clairs : ceux de la photo
    vec3 wcol = mix(deep, uFogC, fr) + sC * (pow(max(dot(r, uSun), 0.), mix(120., 40., smoothstep(200., 3500., d))) * mix(.5, .06, smoothstep(40., 900., d)) + pow(max(dot(reflect(V, normalize(vec3(wn.x * .3, 1., wn.z * .3))), uSun), 0.), 26.) * mix(.14, .32, smoothstep(40., 900., d)) * (.55 + .9 * ns(g * .035 + t) * ns(g * .013 - t)));
    if (d < 12000.) { // vagues : quatre longueurs d'onde poussées par le vent, de directions différentes, crêtes plus pointues que les creux ; chacune s'efface quand elle devient plus fine que le pixel
      vec2 q = mat2(.8, -.6, .6, .8) * g; float px = max(length(dFdx(g)), length(dFdy(g))), vt = clamp(uMer.w / 8., .3, 1.4) * (1. - .7 * eau) * smoothstep(12000., 6000., d), L = 58., s1 = 0., s2 = 0., A = .17;
      for (int i = 0; i < 4; i++) { float fi = float(i), fa = 1. - smoothstep(.16, .55, px / L); if (fa > 0.) { float an = .75 * sin(fi * 2.1 + .4), ca = cos(an), sa = sin(an); vec2 z = vec2(q.x * ca + q.y * sa, q.y * ca - q.x * sa), p = vec2((z.x - sqrt(1.56 * L) * mod(uTime, 4000.)) / L * 2.2, z.y / L * (1.1 + .3 * fi) + fi * 17.3); float e0 = ns(p), e1 = ns(p + vec2(.42, 0.)), e2 = ns(p + vec2(0., .42)); e1 = A * fa * (e1 * e1 - e0 * e0) * 1.15; e2 = A * fa * .75 * (e2 * e2 - e0 * e0) * 1.15; s1 += e1 * ca - e2 * sa; s2 += e1 * sa + e2 * ca; } L *= .36; A *= 1.12; }
      vec3 nv = normalize(vec3(-(s1 * .8 + s2 * .6) * vt, 1., -(-s1 * .6 + s2 * .8) * vt)); float f2 = .02 + .60 * pow(1. - max(dot(-V, nv), 0.), 5.), f0 = .02 + .60 * pow(1. - max(-V.y, 0.), 5.); vec3 R2 = reflect(V, nv); R2.y = abs(R2.y);
      wcol += (f2 - f0) * (mix(uFogC, uAmb * 1.3, smoothstep(.0, .6, R2.y)) - deep) + deep * clamp(-(s1 + .5 * s2) * vt * 3.4, -.26, .28) * (1. - f0); float gl2 = pow(max(dot(R2, uSun), 0.), 380.); wcol += sC * gl2 * 1.6 * (1. - smoothstep(500., 4000., d)); }
    float mt = smoothstep(5.5, 16., uMer.w) * (1. - eau) * (1. - smoothstep(2500., 9000., d)); if (mt > 0.) { vec2 m = g * vec2(.11, .05); float e = ns(m + vec2(t * .5, t * .2)) * .5 + ns(g * .37 + t * .6) * .5; e = smoothstep(.90 - .20 * mt, .98 - .16 * mt, e) * ns(g * 1.3 + 7.); wcol = mix(wcol, vec3(.72, .78, .8) * (uAmb + sC * .7), e * mix(.75, .35, smoothstep(600., 5000., d))); } // moutons, dès 6 m/s
    col = mix(col, wcol, sea);
  }
#endif
#ifdef NUIT
  if (uNight > .01 && sea < .5) { // éclairage urbain : zones claires et peu saturées de la photo
    float urb = smoothstep(.09,.24, lum) * (1. - smoothstep(.025,.075, sat)) * (1. - smoothstep(900., 1500., vH)) * (1.-snowl);
    if (ph < .5) urb = smoothstep(.80,.92, ns(g * .00035)) * .8;
    urb *= 1. - taxi; if (hasMk > .5) urb *= smoothstep(.012, .06, texture2D(mk, vMk, 5.).r); else if (hasMk < -.5) urb = 0.; // pas de lampadaires loin de toute route
    float lamp = smoothstep(.80,.97, ns(g * .055)) + .10;
    col += uNight * urb * lamp * mix(vec3(1.,.66,.28), vec3(1.,.9,.7), h21(floor(g/300.))) * 1.1;
    if (hasMk > .5) { // rues éclairées : la chaussée porte la lumière, qui déborde sur les trottoirs ; rien hors des villes
      float dens = smoothstep(.022, .075, texture2D(mk, vMk, 6.).r) * (1. - taxi), rue = smoothstep(.10, .32, texture2D(mk, vMk).r), bordS = smoothstep(.0, .5, texture2D(mk, vMk, 3.2).r * .6 + texture2D(mk, vMk, 1.5).r * .4), pt = mix(ns(g * .075) * 1.35, .62, smoothstep(1200., 4500., d)); vec3 lc = mix(vec3(1.,.60,.24), vec3(1.,.86,.66), step(.45, h21(floor(g / 420.))));
      float pres = mix(.42, 1., smoothstep(500., 2200., d)); col += uNight * dens * lc * pres * (rue * (.10 + .55 * pt * pt) * mix(clamp(lum * 5., .4, 1.4), 1., smoothstep(400., 1500., d)) + bordS * .09); }
    if (abs(hasMk) < .5 && ph > .5 && d < 60000.) { // au loin, sans le tracé des rues : un quadrillage plausible là où la photo montre une ville
      vec3 q3 = textureLod(map, vUv, max(lA + 3., 0.)).rgb; float l3 = dot(q3, vec3(.3,.6,.1)), s3 = max(q3.r, max(q3.g, q3.b)) - min(q3.r, min(q3.g, q3.b)), vil = smoothstep(.085, .17, l3) * (1. - smoothstep(.028, .075, s3)) * (1. - smoothstep(900., 1500., vH)) * (1. - snowl) * smoothstep(.25, .55, ns(g * .0011) * .6 + ns(g * .0043) * .4);
      if (vil > .01) { vec2 ce = floor(g / 560. + (vec2(ns(g * .006), ns(g * .006 + 40.)) - .5) * .35); float an = h21(ce) * 1.57, ca = cos(an), sa = sin(an), pas = 62. + 50. * h21(ce + 7.); vec2 r = vec2(g.x * ca + g.y * sa, g.y * ca - g.x * sa) + (ns(g * .012) - .5) * 26., f2 = abs(fract(r / vec2(pas, pas * 1.7)) - .5) * vec2(pas, pas * 1.7); f2 = vec2(pas, pas * 1.7) * .5 - f2; float fp = min(length(fwidth(g)) * .5, 60.), dl = min(f2.x, f2.y), li = exp(-dl * dl / ((4.5 + fp) * (4.5 + fp))) * 4.5 / (4.5 + fp) * 1.6 + .03, pt = mix(ns(g * .075) * 1.3, .62, smoothstep(1200., 4500., d));
        col += uNight * vil * li * (.12 + .75 * pt * pt) * mix(vec3(1.,.60,.24), vec3(1.,.86,.66), step(.45, h21(ce + 3.))); } }
    if (aire > 0.) { // parkings : nappes de lumière des mâts d'éclairage
      vec2 q = g / 64.; float s = 0.; for (int a = 0; a < 4; a++) { vec2 o = floor(q - .5) + vec2(a == 1 || a == 3 ? 1. : 0., a > 1 ? 1. : 0.); vec2 e = q - o - .5 + (vec2(h21(o), h21(o + 9.)) - .5) * .35; s += exp(-dot(e, e) * 5.5); }
      col += uNight * aire * c * (.10 + .62 * s) * vec3(1., .87, .66); }
  }
#endif
#ifdef EAU
  if (ph > .5 && vRaw < .6 && vH < .6 && sea < .95) { // estuaires limoneux et sable découvert : luisants, le ciel s'y reflète
    float t3 = uTime * .3, lu = (1. - sea) * (1. - max(taxi, road)) * smoothstep(.6, .2, vH); vec2 g3 = vW.xz + mod(uOff, 5000.); float rd = ns(g3 * .021 + t3 * .1) * .5 + ns(g3 * .11 - t3) * .5;
    col = mix(col, uFogC, lu * (.10 + .50 * pow(1. - max(-V.y, 0.), 3.)) * (.75 + .5 * rd)); vec3 r3 = reflect(V, normalize(vec3((rd - .5) * .09, 1., (ns(g3 * .13 + 40. + t3) - .5) * .09))); col += sC * lu * pow(max(dot(r3, uSun), 0.), 90.) * .35; }
#endif
  if (uWet > .02 && max(taxi, road) > .05) { float f5 = pow(1. - max(-V.y, 0.), 5.), fl = smoothstep(.38, .72, ns(g * .11) * .6 + ns(g * .47) * .4); col = mix(col, uFogC, uWet * max(taxi, road * .7) * f5 * mix(.25, .72, fl)); } // enrobé mouillé : le ciel s'y reflète
  vec4 br = brume(vW); col = mix(col, br.rgb, br.a);
  gl_FragColor = vec4(col, 1.);
  #include <photo>
  #include <colorspace_fragment>
}`;

// Ce programme est long : le téléphone paie même les parties qui ne servent pas. Il est donc découpé en versions courtes, à l'image identique.
// Chaque tuile prend celle qui lui suffit : PRES (moins de 2,6 km), EAU, HAUT (neige et rochers), NUIT, SAIS (saisons), ETIRE (photo agrandie).
// Une version neuve est préparée sans bloquer l'image ; en attendant, la version complète la remplace.
const OPT = ['PRES', 'EAU', 'HAUT', 'NUIT', 'SAIS', 'ETIRE'], TOUT = 63, defs = Array.from({ length: 64 }, (_, k) => Object.fromEntries(OPT.map((o, i) => [o, k >> i & 1]).filter(q => q[1]).map(([o]) => [o, 1])));

export class Terrain {
  constructor(scene, quality = 1) {
    this.group = new THREE.Group(); scene.add(this.group);
    this.heights = new Map(); this.nodes = new Map(); this.flat = null;
    this.hl = new Loader(8); this.il = new Loader(16);
    this.detail = 2.0 * quality; this.maxZ = quality > .7 ? 19 : 18; this.quality = quality;
    this.cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (this.cv) { this.cv.width = this.cv.height = 256; this.cx = this.cv.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); }
    this.uni = { uNight: { value: 0 }, uFog: { value: 1e-5 }, uTime: { value: 0 }, uSnow: { value: 9000 }, uSais: { value: new THREE.Vector4() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(.4, .45, .5) }, uFogC: { value: new THREE.Color(.7, .8, .9) }, uFogS: { value: new THREE.Color(1, .9, .8) }, uCurve: { value: 6.7e-8 }, uOff: { value: new THREE.Vector2() }, uSeed: { value: 0 }, uWet: { value: 0 }, uMer: { value: new THREE.Vector4(.04, .13, .165, 0) }, uShF: { value: 1 }, herbe: { value: null } }; this.brume = new Brume(this);
    if (typeof document !== 'undefined') { const h = new THREE.TextureLoader().load('assets/sol/herbe.webp'); h.wrapS = h.wrapT = THREE.RepeatWrapping; h.colorSpace = THREE.SRGBColorSpace; h.anisotropy = 8; this.uni.herbe.value = h; }
    this.frame = 0; this.frustum = new THREE.Frustum(); this.blank = new THREE.DataTexture(new Uint8Array([90, 110, 70, 255]), 1, 1); this.blank.needsUpdate = true;
    // indices partagés, jupe comprise
    const idx = [], W = N + 1; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    let s = W * W; const edge = (f, flip) => { for (let i = 0; i < N; i++) { const a = f(i), b = f(i + 1), c = s + i, d = s + i + 1; flip ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); } s += W; };
    edge(i => i, true); edge(i => N * W + i, false); edge(i => i * W, false); edge(i => i * W + N, true);
    this.index = new THREE.BufferAttribute(new Uint16Array(idx), 1);
    this.idx = [this.index, 2, 4, 8].map(p => { if (typeof p !== 'number') return p; const L = [], q = (a, b, c, d) => L.push(a, c, b, b, c, d); for (let j = 0; j < N; j += p) for (let i = 0; i < N; i += p) q(j * W + i, j * W + i + p, (j + p) * W + i, (j + p) * W + i + p); [[i => i, 1], [i => N * W + i, 0], [i => i * W, 0], [i => i * W + N, 1]].forEach(([f, inv], k) => { const s = W * W + k * W; for (let i = 0; i < N; i += p) { const a = f(i), b = f(i + p), c = s + i, d = s + i + p; inv ? L.push(a, b, c, b, d, c) : L.push(a, c, b, b, c, d); } }); return new THREE.BufferAttribute(new Uint16Array(L), 1); }); // mêmes sommets, mailles 2, 4 et 8 fois plus larges : pour les tuiles plates ou lointaines
    const uv = new Float32Array((W * W + 4 * W) * 2); let k = 0;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { uv[k++] = i / N; uv[k++] = j / N; }
    for (const f of [i => [i / N, 0], i => [i / N, 1], i => [0, i / N], i => [1, i / N]]) for (let i = 0; i < W; i++) { const u = f(i); uv[k++] = u[0]; uv[k++] = u[1]; }
    this.uv = new THREE.BufferAttribute(uv, 2);
  }

  // --- relief
  need(z, x, y) {
    const k = key(z, x, y); let t = this.heights.get(k);
    if (t) { t.used = this.frame; return t; }
    t = { z, x, y, d: null, used: this.frame, fail: false }; this.heights.set(k, t);
    this.hl.add(HURL(z, x, y), () => Math.hypot(tx(z, this.mx) - x - .5, ty(z, this.my) - y - .5) + (z < 9 ? -5 : 0) + z * .05, () => this.frame - t.used < 900, (b, gone) => {
      if (!b) { if (gone) this.heights.delete(k); else t.fail = true; return; }
      this.cx.globalCompositeOperation = 'copy'; this.cx.drawImage(b, 0, 0); b.close && b.close();
      const p = this.cx.getImageData(0, 0, 256, 256).data, d = new Float32Array(65536);
      for (let i = 0, j = 0; i < 65536; i++, j += 4) d[i] = p[j] * 256 + p[j + 1] + p[j + 2] / 256 - 32768;
      lisse(d, z); const pose = () => { t.d = d; this.onHeight && this.onHeight(t); for (const n of this.nodes.values()) if (n.mesh && n.hz < z && z <= this.hzFor(n.z) && this.inside(n, t)) n.dirty = true; };
      if (z > 10 && this.fin !== false && FR(z, x, y) && pente(d, z, y) > .11) precise(d, z, x, y, () => Math.hypot(tx(z, this.mx) - x - .5, ty(z, this.my) - y - .5)).then(v => { t.ign = v; pose(); }); else pose(); // bâtiments et arbres se posent une seule fois : on attend le relief précis
    });
    return t;
  }
  attente() { return this.hl.q.length + this.hl.n + relN + relQ.length; } // reliefs encore attendus
  inside(n, t) { const s = 2 ** (n.z - t.z); return s >= 1 ? Math.floor(n.x / s) === t.x && Math.floor(n.y / s) === t.y : false; }
  hzFor(z) { return clamp(z - 3, HMIN, HMAX); }
  best(z, mx, my, load) {
    if (load) this.need(z, Math.floor(tx(z, mx)), Math.floor(ty(z, my)));
    for (let h = z; h >= HMIN; h--) { const t = this.heights.get(key(h, Math.floor(tx(h, mx)), Math.floor(ty(h, my)))); if (t && t.d) { t.used = this.frame; return t; } }
    return null;
  }
  sample(t, mx, my) {
    const u = clamp((tx(t.z, mx) - t.x) * 256 - .5, 0, 254.999), v = clamp((ty(t.z, my) - t.y) * 256 - .5, 0, 254.999);
    const i = u | 0, j = v | 0, a = u - i, b = v - j, d = t.d, k = j * 256 + i;
    return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + 256] * (1 - a) + d[k + 257] * a) * b;
  }
  rawHeight(mx, my, z = HMAX) { const t = this.best(z, mx, my, true); return t ? this.sample(t, mx, my) : 0; }
  height(mx, my) { const h = Math.max(0, this.rawHeight(mx, my)); return this.flat ? this.flat.apply(mx, my, h) : h; }
  normal(mx, my, out) {
    const s = scaleAt(my), e = 6 / s, a = this.height(mx + e, my) - this.height(mx - e, my), b = this.height(mx, my + e) - this.height(mx, my - e);
    return out.set(-a / 12, 1, b / 12).normalize();
  }
  level(mx, my) { // finesse du relief connu ici ; HMAX quand il n'y aura rien de mieux
    const t = this.need(HMAX, Math.floor(tx(HMAX, mx)), Math.floor(ty(HMAX, my))); if (t.d || t.fail) return HMAX; const b = this.best(HMAX, mx, my, false); return b ? b.z : 0;
  }
  ready(mx, my) { const t = this.heights.get(key(HMAX, Math.floor(tx(HMAX, mx)), Math.floor(ty(HMAX, my)))); return !!(t && (t.d || t.fail)); }

  sharp() { // sol proche déjà fin, en relief et en photo : on peut lever le rideau
    let n = 0; for (const q of this.nodes.values()) if (q.mesh && q.mesh.visible && q.dist < 250) { n++; if (q.z < 16 || q.img === 1 && q.mesh.material.uniforms.uvT.value.x < .2 || !q.mesh.material.uniforms.hasMap.value && q.img === 1) return false; } return n > 0 || this.count > 0 && this.il.q.length < 12;
  }

  // --- maillage d'une tuile
  build(n) {
    const S = WORLD / 2 ** n.z, x0 = n.x * S - WORLD / 2, y0 = WORLD / 2 - n.y * S, hz = this.hzFor(n.z);
    const t = this.best(hz, x0 + S / 2, y0 - S / 2, true); if (!t) return false;
    const W = N + 1, C = W * W + 4 * W, pos = n.pos || new Float32Array(C * 3), nr = n.nr || new Float32Array(C * 3), raw = n.raw || new Float32Array(C);
    const flats = this.flat ? this.flat.near(x0, y0 - S, x0 + S, y0) : null, aire = !!this.flat && S < 60000 && this.flat.touche(x0, y0 - S, x0 + S, y0), sc = scaleAt(y0 - S / 2), cell = S * sc / N;
    const E = new Float32Array((W + 2) * (W + 2)); let mn = 1e9, mx = -1e9;
    for (let j = -1; j <= W; j++) for (let i = -1; i <= W; i++) {
      const px = x0 + i / N * S, py = y0 - j / N * S; let h = this.sample(t, px, py); const r = h; h = Math.max(0, h);
      if (flats && (flats.length || aire)) { h = this.flat.apply(px, py, h, flats); if (cell < 60) for (const r of flats) { const q = ((px - r.x0) * r.dx + (py - r.y0) * r.dy) / r.L2; if (q > -.0005 && q < 1.0005 && Math.abs((px - r.x0) * r.dy - (py - r.y0) * r.dx) / Math.sqrt(r.L2) * r.s < r.w / 2 + .3) { h -= .06 + Math.min(.5, cell * .02); break; } } } // creusé sous la piste, qui a son propre maillage
      E[(j + 1) * (W + 2) + i + 1] = h;
      if (i >= 0 && j >= 0 && i < W && j < W) { const k = j * W + i; pos[k * 3] = i / N; pos[k * 3 + 1] = h; pos[k * 3 + 2] = j / N; raw[k] = h > 0.5 ? 1 : r; mn = Math.min(mn, h); mx = Math.max(mx, h); }
    }
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const q = (j + 1) * (W + 2) + i + 1, a = E[q - 1] - E[q + 1], b = E[q - W - 2] - E[q + W + 2], l = Math.hypot(a, b, 2 * cell), k = (j * W + i) * 3; nr[k] = a / l; nr[k + 1] = 2 * cell / l; nr[k + 2] = b / l; }
    let s = W * W; const sk = cell * 1.5 + 4;
    for (const f of [i => i, i => N * W + i, i => i * W, i => i * W + N]) { for (let i = 0; i < W; i++) { const a = f(i), b = s + i; for (let c = 0; c < 3; c++) { pos[b * 3 + c] = pos[a * 3 + c]; nr[b * 3 + c] = nr[a * 3 + c]; } pos[b * 3 + 1] -= sk; raw[b] = raw[a]; } s += W; }
    n.er = null; if (mn > 5.4) { const er = [0, 0, 0, 0], en = [0, 0, 0, 0]; // écart de hauteur (mètres) et de pente si l'on saute des sommets ; jamais au bord de l'eau
      for (let l = 1; l < 4; l++) { const p = 1 << l; let m = er[l - 1], e = en[l - 1]; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const a = i % p, b = j % p; if (!a && !b) continue; const x = i - a, y = j - b, A = y * W + x, B = a ? A + p : A, C = b ? A + p * W : A, D = C + B - A, u = a / p, v = b / p, k = j * W + i, d = (T, c) => Math.abs((T[A * 3 + c] * (1 - u) + T[B * 3 + c] * u) * (1 - v) + (T[C * 3 + c] * (1 - u) + T[D * 3 + c] * u) * v - T[k * 3 + c]); m = Math.max(m, d(pos, 1)); e = Math.max(e, d(nr, 0), d(nr, 2)); } er[l] = m; en[l] = e; } n.er = er; n.en = en; }
    n.pos = pos; n.nr = nr; n.raw = raw; n.hz = t.z; n.mn = mn - sk; n.mx = mx; n.eau = mn < 5.4; n.dirty = false; n.rug = n.z > 8 && n.z < 15 && mx - mn > S * sc * .06 && !(aire && n.z > 11);
    if (!n.mesh) {
      const g = new THREE.BufferGeometry(); g.setIndex(this.index); g.setAttribute('uv', this.uv);
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('nrm', new THREE.BufferAttribute(nr, 3)); g.setAttribute('raw', new THREE.BufferAttribute(raw, 1));
      const m = new THREE.ShaderMaterial({ defines: defs[TOUT], vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...this.uni, map: { value: this.blank }, hasMap: { value: 0 }, uvT: { value: new THREE.Vector4(1, 1, 0, 0) }, mk: { value: this.blank }, hasMk: { value: 0 }, uEt: { value: 1 }, ton: { value: this.blank }, hasTon: { value: 0 }, rel: { value: this.blank }, hasRel: { value: 0 }, mkT: { value: new THREE.Vector4(1, 1, 0, 0) } } });
      n.mesh = new THREE.Mesh(g, m); n.mesh.frustumCulled = false; n.mesh.matrixAutoUpdate = false; n.mesh.visible = false; n.v = TOUT; this.group.add(n.mesh); this.applyTex(n); this.applyMk(n);
    } else for (const a of ['position', 'nrm', 'raw']) n.mesh.geometry.attributes[a].needsUpdate = true;
    return true;
  }
  // Pentes fines d'une tuile accidentée : le maillage reste léger, la lumière suit le vrai relief quatre fois plus finement
  relief(n) {
    const hz = Math.min(n.z - 1, HMAX), s = 2 ** (n.z - hz), t = this.need(hz, Math.floor(n.x / s), Math.floor(n.y / s)); if (t.fail) { n.rel = this.blank; return false; } if (!t.d) return false;
    const R = 256 / s, i0 = (n.x % s) * R, j0 = (n.y % s) * R, d = t.d, o = new Uint8Array(R * R * 4), c = WORLD / 2 ** hz / 256 * scaleAt(WORLD / 2 - (n.y + .5) * n.S);
    for (let j = 0, k = 0; j < R; j++) for (let i = 0; i < R; i++, k += 4) {
      const x = i0 + i, y = j0 + j, a = x > 0 ? x - 1 : x, b = x < 255 ? x + 1 : x, e = y > 0 ? y - 1 : y, f = y < 255 ? y + 1 : y, u = (d[y * 256 + a] - d[y * 256 + b]) / (b - a) / c, v = (d[e * 256 + x] - d[f * 256 + x]) / (f - e) / c, l = 127.5 / Math.hypot(u, v, 1);
      o[k] = 127.5 + u * l; o[k + 1] = 127.5 + l; o[k + 2] = 127.5 + v * l; o[k + 3] = 255;
    }
    const q = n.rel = new THREE.DataTexture(o, R, R); q.magFilter = THREE.LinearFilter; q.minFilter = THREE.LinearMipmapLinearFilter; q.generateMipmaps = true; q.anisotropy = 4; q.needsUpdate = true;
    const w = n.mesh.material.uniforms; w.rel.value = q; w.hasRel.value = 1; return true;
  }
  node(z, x, y) { const k = key(z, x, y); let n = this.nodes.get(k); if (!n) { n = { k, z, x, y, S: WORLD / 2 ** z, mesh: null, tex: null, img: 0, used: 0 }; this.nodes.set(k, n); } return n; }
  image(n) {
    if (n.img || n.z < 6) return; const l = seule(n.z, n.x, n.y); if (l && l.s > 1) { n.img = 3; return; } /* île sans photo fine : la tuile préparée du dessus suffit */ n.img = 1;
    this.il.add(l ? l.url : PHOTO(n.z, n.x, n.y), () => (n.dist || 1) / n.S * 10 + (n.vis ? 0 : 6) - (n.z < 12 ? 4 : 0), () => this.frame - n.used < 40, (b, gone) => {
      if (!b) { n.img = gone ? 0 : 3; return; }
      if (n.z > 12 && n.mx > 3 && !l) comble(b, n.z, n.x, n.y).then(c => c ? this.pose(n, c) : n.img = 3).catch(() => { n.img = 3; }); else this.pose(n, b);
    });
  }
  pose(n, b) {
    if (!this.nodes.has(n.k)) { b.close(); n.img = 0; return; }
    if (n.z > 15 && !n.net && militaire(n.z, n.x, n.y)) { n.net = 1; let q = null; if (n.z > 17) { if (aplats(b)) { b.close(); n.img = 3; return; } /* rien de plus que des carrés : la tuile fondue du niveau 17 sert à la place */ } else try { q = floute(b, n.z, n.x, n.y); } catch (e) { q = null; } if (q) { q.then(c => this.pose(n, c || b), () => this.pose(n, b)); return; } }
    const t = new THREE.Texture(b); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.quality > .8 ? 8 : 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.onUpdate = () => { b.close && b.close(); t.onUpdate = null; }; t.needsUpdate = true;
    n.tex = t; n.img = 2; this.photoSeen = true; for (const m of this.nodes.values()) if (m.mesh && m.z >= n.z) { const s = 2 ** (m.z - n.z); if (Math.floor(m.x / s) === n.x && Math.floor(m.y / s) === n.y) this.applyTex(m); }
  }
  applyMk(n) { // carte des matières, commune aux tuiles de niveau 15 et plus fines
    const m = this.sol && this.sol.get(n.z, n.x, n.y), u = n.mesh.material.uniforms; u.hasMk.value = m ? 1 : this.sol && n.z >= 15 && this.sol.vide.has(Math.floor(n.x / 2 ** (n.z - 15)) + '/' + Math.floor(n.y / 2 ** (n.z - 15))) ? -1 : 0; u.mk.value = m ? m.tex : this.blank; n.sec = !!m && m.eau === false; u.hasTon.value = m && m.ton ? 1 : 0; u.ton.value = m && m.ton || this.blank; if (m) { const s = 2 ** (n.z - 15); u.mkT.value.set(1 / s, 1 / s, (n.x % s) / s, (n.y % s) / s); }
  }
  remask(k) { for (const n of this.nodes.values()) if (n.mesh && n.z >= 15) { const s = 2 ** (n.z - 15); if (Math.floor(n.x / s) + '/' + Math.floor(n.y / s) === k) this.applyMk(n); } }
  applyTex(n) {
    const u = n.mesh.material.uniforms;
    for (let z = n.z; z >= 6; z--) { const s = 2 ** (n.z - z), p = this.nodes.get(key(z, Math.floor(n.x / s), Math.floor(n.y / s))); if (p && p.tex) { u.map.value = p.tex; u.hasMap.value = 1; u.uEt.value = !zone(z, p.x, p.y) ? 1 : z === 14 && (seule(z, p.x, p.y) || seule(n.z, n.x, n.y)) ? 1.45 : .68; /* sous les tropiques, une tuile couvre plus de terrain qu'en métropole : mêmes seuils de netteté */ u.uvT.value.set(1 / s, 1 / s, (n.x % s) / s, (n.y % s) / s); return; } }
    u.map.value = this.blank; u.hasMap.value = 0;
  }

  version(n, d, sc) { // version du programme qui suffit à cette tuile
    const U = n.mesh.material.uniforms, m = U.hasMk.value > .5, p = d < (n.v & 1 && n.v !== TOUT ? 2900 : 2650); let k = p ? 1 : 0; if (n.eau || p && m && !n.sec) k |= 2; if (n.mx > Math.min(1250, this.uni.uSnow.value - 620)) k |= 4; k |= this.glob; if (U.uEt.value * n.S * sc / 256 * U.uvT.value.x > 8 && d < 14500) k |= 32;
    if (n.v === k || this.chg > 7) return; if (!this.pret(k)) k = TOUT; if (n.v === k) return; n.v = k; const M = n.mesh.material; M.defines = defs[k]; M.needsUpdate = true; this.chg++;
  }
  pret(k) { // vrai quand cette version est prête sur la carte graphique
    const P = this.prets || (this.prets = new Map([[TOUT, 1]])), e = P.get(k); if (e === 1) return true; if (e || this.cours || !this.app || !this.app.r.compileAsync) return false; const a = this.app, m = new THREE.Mesh(this.tri || (this.tri = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(9, 3))), new THREE.ShaderMaterial({ defines: defs[k], vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...this.uni } }));
    this.cours = 1; P.set(k, m); const t = setTimeout(() => { this.cours = 0; }, 8000); a.r.compileAsync(m, a.cam, a.world).then(() => { P.set(k, 1); (this.temoins = this.temoins || []).push(m); this.cours = 0; clearTimeout(t); }, () => { this.cours = 0; }); return false; // les témoins gardent les programmes en vie
  }

  // mx,my : origine flottante (position avion) ; cam : caméra dans ce repère
  update(mx, my, cam, camAlt) {
    this.mx = mx; this.my = my; this.frame++; const sc = scaleAt(my), F = this.frame;
    cam.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.uni.uOff.value.set((mx * sc) % 50000, (-my * sc) % 50000);
    for (const n of this.nodes.values()) if (n.mesh) n.mesh.visible = false;
    { const q = this.uni.uSais.value; this.chg = 0; this.glob = (this.uni.uNight.value > .005 ? 8 : 0) | (q.x + q.y + q.z > .005 ? 16 : 0); }
    let budget = 5, fin = 2; const t0 = performance.now(), reste = () => budget > 0 && (budget === 5 || performance.now() - t0 < 4 || charge()); /* en vol, pas plus de quelques millisecondes de maillage par image */ const cx = cam.position.x, cz = cam.position.z, box = new THREE.Box3(); this.count = 0; const hz0 = 4400 * Math.sqrt(Math.max(3, camAlt));
    const q = this.quality, im = this.app ? this.app.set.image : 1, tol = (im < 0 ? 1.3 : q > .9 ? .5 : .8) * 2 * Math.tan(cam.fov * Math.PI / 360) / (this.app ? this.app.img.ph : 800), tn = im < 0 ? .07 : q > .9 ? .025 : .04; // écart permis : moins d'un pixel
    const visit = n => {
      n.used = F; const s = n.S * sc, X = (n.x * n.S - WORLD / 2 - mx) * sc, Z = -(WORLD / 2 - n.y * n.S - my) * sc;
      const dx = Math.max(X - cx, 0, cx - X - s), dz = Math.max(Z - cz, 0, cz - Z - s), dy = Math.max(0, camAlt - (n.mx || 0));
      const d = n.dist = Math.hypot(dx, dz, dy);
      const drop = d * d * 6.7e-8; box.min.set(X, (n.mn || 0) - drop - 50 , Z); box.max.set(X + s, (n.mx || 5000) + 10, Z + s); n.vis = d < hz0 + 4400 * Math.sqrt(Math.max(30, n.mx || 5000)) + 3000 && this.frustum.intersectsBox(box); // au-delà : sous l'horizon
      if (!n.mesh || n.dirty) { if (!n.mesh && n.z < 9 || reste()) { if (this.build(n)) budget--; } }
      if (!n.mesh) return false;
      if (d < s * this.detail * (d > 5e4 ? 1 - .5 * smooth(5e4, 1.4e5, d) : 1) * (n.vis ? 1 : .45) * (n.z < 13 && n.mesh ? 1 + .9 * smooth(400, 1500, n.mx - n.mn) : n.z === 13 && this.quality > .7 && n.mesh ? 1 + .8 * smooth(300, 900, n.mx - n.mn) : 1) && n.z < this.maxZ) {
        const ch = []; let ok = true;
        for (let i = 0; i < 4; i++) { const c = this.node(n.z + 1, n.x * 2 + (i & 1), n.y * 2 + (i >> 1)); c.used = F; ch.push(c); if (!c.mesh) { if (reste() && this.build(c)) budget--; else ok = false; } }
        if (ok) { for (const c of ch) visit(c); if (n.z < 12) this.image(n); return true; }
      }
      this.image(n); if (n.rug && !n.rel && n.vis && fin > 0 && (fin > 1 || performance.now() - t0 < 4 || charge()) && this.relief(n)) fin--;
      if (n.vis) { const m = n.mesh; m.visible = true; { let l = n.er ? 3 : 0; while (l && (n.er[l] > d * tol || n.en[l] > (n.rel && n.rel !== this.blank ? .3 : tn))) l--; if (n.ml !== l) { n.ml = l; m.geometry.setIndex(this.idx[l]); } } m.matrix.makeScale(s, 1, s); m.matrix.setPosition(X, 0, Z); m.matrixWorldNeedsUpdate = true; this.count++; this.version(n, d, sc); }
      return true;
    };
    const z0 = 7, cxT = Math.floor(tx(z0, mx)), cyT = Math.floor(ty(z0, my));
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) visit(this.node(z0, cxT + i, cyT + j));
    this.hl.pump(); this.il.pump();
    if (F % 60 === 0) this.purge();
  }
  purge() {
    const F = this.frame;
    for (const [k, n] of this.nodes) if (F - n.used > 240) { if (n.mesh) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); n.mesh.material.dispose(); if (n.rel && n.rel !== this.blank) n.rel.dispose(); } if (n.tex) n.tex.dispose(); this.nodes.delete(k); }
    if (this.heights.size > 160) for (const [k, t] of this.heights) if (F - t.used > 900 && t.d && t.z > 8) this.heights.delete(k);
  }
}
