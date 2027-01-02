// Ascendances pour le vol à voile : colonnes d'air chaud sous les cumulus, thermiques sans nuage plus faibles,
// et vent qui remonte les pentes. Tout est calculé, jamais tiré au sort en vol : la même heure au même endroit donne la même ascendance.
import { smooth, clamp } from './geo.js';

const PAS = 2600; // une thermique sans nuage possible par maille (m)
const des = (a, b) => { let s = Math.abs((a * 73856093) ^ (b * 19349663)) % 2147483646 + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

// Vitesse verticale (m/s) à la distance r du cœur : montée au centre, anneau qui descend autour
export const profil = (r, R) => { const q = r / R; return q > 3.2 ? 0 : Math.exp(-q * q) - .16 * Math.exp(-(((q - 1.9) / .6) ** 2)); };
// Part de la force selon la hauteur : rien au ras du sol, pleine au milieu, éteinte en entrant dans le nuage
export const etage = (agl, alt, base) => smooth(15, 320, agl) * (1 - smooth(base - 120, base + 130, alt)) * (1 - .35 * smooth(.7, 1, alt / Math.max(base, 1)));

// Chaleur du sol : soleil haut, ciel peu couvert, pas de pluie ni de neige
export const chaleur = (soleil, wx) => smooth(.18, .72, soleil) * (1 - smooth(.55, .85, wx.cover || 0)) * (1 - clamp((wx.rain || 0) * 4, 0, 1)) * (1 - clamp((wx.snow || 0) * 4, 0, 1)) * (wx.fog ? .15 : 1);

// X, Z : position dans le repère des nuages (m) ; nuages : [x, z, rayon du nuage] des tours de cumulus
export function thermique(X, Z, alt, agl, o) { // o : { nuages, chaud, base, dz }
  if (o.chaud < .02) return 0; let w = 0; const b = o.base;
  for (const c of o.nuages || []) { const dx = X - c[0], dz = Z - c[1], d = dx * dx + dz * dz; if (d > 1.1e6) continue; const R = clamp(c[2] * .42, 150, 320); w += (2.1 + 2.4 * clamp(c[2] / 700, .3, 1.1)) * profil(Math.sqrt(d), R); }
  const i0 = Math.floor(X / PAS), j0 = Math.floor(Z / PAS), nu = Math.min(b, alt - agl + 1500); let s = 0;
  for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const r = des(i * 3 + 7, j * 5 + 11); r(); r(); if (r() > .5) continue; const x = (i + r()) * PAS, z = (j + r()) * PAS, d = Math.hypot(X - x, Z - z); if (d > 900) continue; s += (1.3 + r() * 1.5) * profil(d, 120 + r() * 90); }
  return o.chaud * (w * etage(agl, alt, b) + s * etage(agl, alt, nu) - .28 * etage(agl, alt, b)); // entre les ascendances, l'air redescend doucement
}

// Vent soulevé par la pente : n, normale au sol ; W, vent ; l'effet s'étend à quelques centaines de mètres
export const pente = (n, W, agl) => { const w = -(W.x * n.x + W.z * n.z) / Math.max(.35, n.y); return clamp(w > 0 ? w : w * .7, -5, 6) * .8 * Math.exp(-Math.max(0, agl) / 260); };
