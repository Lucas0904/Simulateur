// Géographie (Web Mercator) et atmosphère standard ISA.
// Les positions sont gardées en mètres Mercator ; l'échelle locale vaut cos(latitude).
export const R = 6378137, RAD = Math.PI / 180, DEG = 180 / Math.PI;
export const KT = 0.514444, FT = 0.3048, NM = 1852, G = 9.80665;
export const WORLD = 2 * Math.PI * R;
export const lonToX = lon => R * lon * RAD;
export const latToY = lat => R * Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2));
export const xToLon = x => x / R * DEG;
export const yToLat = y => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * DEG;
export const scaleAt = y => 1 / Math.cosh(y / R); // cos(lat)
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrap180 = a => ((a + 180) % 360 + 360) % 360 - 180;
export const wrap360 = a => (a % 360 + 360) % 360;

// Distance (m) et cap vrai (degrés) entre deux points Mercator proches (< 2000 km).
export function between(x0, y0, x1, y1) {
  const s = scaleAt((y0 + y1) / 2), dx = (x1 - x0) * s, dy = (y1 - y0) * s;
  return { d: Math.hypot(dx, dy), brg: wrap360(Math.atan2(dx, dy) * DEG) };
}
export function offset(x, y, brg, d) {
  const s = scaleAt(y);
  return [x + Math.sin(brg * RAD) * d / s, y + Math.cos(brg * RAD) * d / s];
}

// Atmosphère : h en mètres, dT écart ISA en °C, qnh en hPa.
export function atmosphere(h, dT = 0, qnh = 1013.25) {
  const h0 = Math.min(h, 11000), Ts = 288.15 - 0.0065 * h0;
  let p = qnh * 100 * Math.pow(Ts / 288.15, 5.25588);
  if (h > 11000) p *= Math.exp(-(h - 11000) / 6341.62);
  const T = Ts + dT;
  return { T, p, rho: p / (287.053 * T), a: Math.sqrt(1.4 * 287.053 * T) };
}
// Vitesse conventionnelle (m/s) depuis le Mach et la pression statique.
export function casFrom(M, p) {
  const qc = p * (Math.pow(1 + 0.2 * M * M, 3.5) - 1);
  return 340.294 * Math.sqrt(5 * (Math.pow(qc / 101325 + 1, 1 / 3.5) - 1));
}
export function tasFromCas(cas, atm) {
  const qc = 101325 * (Math.pow(1 + 0.2 * (cas / 340.294) ** 2, 3.5) - 1);
  return atm.a * Math.sqrt(5 * (Math.pow(qc / atm.p + 1, 1 / 3.5) - 1));
}
