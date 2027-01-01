// Météo réelle : le temps du moment, lu chez Open-Meteo au départ, puis relu en route. Le ciel change lentement, comme en vrai.
import { KT, FT, NM, clamp, lerp, between, wrap180 } from './geo.js';
const NIV = [850, 700, 500, 300, 200], S0 = 'https://api.open-meteo.com/v1/forecast', nf = n => Math.round(n).toLocaleString('fr-FR');
const CODE = [[95, 'orage'], [85, 'averses de neige'], [80, 'averses'], [71, 'neige'], [61, 'pluie'], [51, 'bruine'], [45, 'brouillard'], [3, 'couvert'], [2, 'nuages épars'], [1, 'peu nuageux'], [0, 'ciel clair']];
// Réponse du service vers description utilisée par le simulateur (hauteurs au-dessus du sol, sauf wh : altitudes vraies)
export function traduit(j, elev = j.elevation || 0) {
  const w = j.current, H = j.hourly || {}, h0 = k => (H[k] || [])[0]; if (!w || !Number.isFinite(w.temperature_2m) || !Number.isFinite(w.wind_speed_10m) || !Number.isFinite(w.pressure_msl)) return null;
  const pc = v => clamp((v || 0) / 100, 0, 1), dp = w.dew_point_2m ?? w.temperature_2m - 6, c0 = clamp((w.temperature_2m - dp) * 125, 60, 3000), low = pc(w.cloud_cover_low ?? w.cloud_cover), or = w.weather_code >= 95 ? w.weather_code >= 97 ? 3 : 2 : 0, neige = w.snowfall > 0, pl = (w.rain || 0) + (w.showers || 0), vis = w.visibility ?? 20000, fog = vis < 1500 && !pl && !neige, raf = Math.max(0, (w.wind_gusts_10m ?? w.wind_speed_10m) - w.wind_speed_10m);
  // un ciel de traîne ou d'été pousse en hauteur, une couche stable reste plate
  const cape = h0('cape') || 0, haut = 500 + low * 1300 + clamp(cape / 1000, 0, 1) * 2600 + or * 2600, base = fog ? Math.max(c0, 700) : c0;
  const wh = NIV.map(n => [h0(`geopotential_height_${n}hPa`), h0(`wind_direction_${n}hPa`), h0(`wind_speed_${n}hPa`)]).filter(q => q.every(Number.isFinite)), w7 = h0('wind_speed_700hPa'), d7 = h0('wind_direction_700hPa');
  return { n: 'Météo réelle', code: w.weather_code, heure: w.time, cover: fog ? Math.min(.5, low) : Math.max(low, or ? .75 : 0), base, top: base + haut, c2: pc(w.cloud_cover_mid), b2: 3600, ci: pc(w.cloud_cover_high), vis: fog ? 12000 : clamp(vis, 300, 70000), ...(fog ? { fog: { vis: Math.max(80, vis), h: 90, patch: .3, wave: 24 } } : {}), w: [w.wind_direction_10m || 0, w.wind_speed_10m], ...(Number.isFinite(w7) && Number.isFinite(d7) ? { wa: [d7, w7] } : {}), ...(wh.length === NIV.length ? { wh } : {}), gust: Math.max(0, raf - 3), turb: clamp(raf / 12 + cape / 2500, .1, 2.2), dT: w.temperature_2m - 15 + elev * .0065, T: w.temperature_2m, qnh: w.pressure_msl, rain: pl ? clamp(pl / 4, .15, 1) : 0, snow: neige ? clamp(w.snowfall / 2, .15, 1) : 0, storm: or };
}
export async function lit(lat, lon, elev) {
  try { const c = new AbortController(), t = setTimeout(() => c.abort(), 6000), u = `${S0}?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,rain,showers,snowfall,weather_code,visibility,dew_point_2m&hourly=cape,${NIV.map(n => `wind_speed_${n}hPa,wind_direction_${n}hPa,geopotential_height_${n}hPa`).join()}&forecast_hours=1&wind_speed_unit=kn&timezone=GMT`, r = await fetch(u, { signal: c.signal }), j = await r.json(); clearTimeout(t); return r.ok ? traduit(j, elev) : null; } catch (e) { return null; }
}
export const ciel = w => { const q = CODE.find(c => (w.code ?? 0) >= c[0]); return w.fog ? 'brouillard' : q ? q[1] : 'ciel clair'; };
export const resume = w => `${ciel(w)}, ${nf(w.T).replace('-', '−')} °C, vent ${w.w[1] < 2 ? 'calme' : String(Math.round(w.w[0] / 10) * 10 || 360).padStart(3, '0') + '° ' + Math.round(w.w[1]) + (w.gust > 6 ? ' à ' + Math.round(w.w[1] + w.gust + 3) : '') + ' kt'}, visibilité ${(w.fog ? w.fog.vis : w.vis) >= 10000 ? 'plus de 10 km' : (w.fog ? w.fog.vis : w.vis) >= 1000 ? ((w.fog ? w.fog.vis : w.vis) / 1000).toFixed(1).replace('.', ',') + ' km' : nf((w.fog ? w.fog.vis : w.vis) / 50) * 50 + ' m'}, ${nf(w.qnh)} hPa`;
export class MeteoReelle {
  constructor(app) { this.a = app; this.m = new Map(); this.n = 0; }
  // temps d'un terrain, gardé dix minutes
  async terrain(A) { const v = this.m.get(A.id); if (v && performance.now() - v.t < 6e5) return v.w; const w = await lit(A.lat, A.lon, A.elev); if (w) this.m.set(A.id, { w, t: performance.now() }); return w || v && v.w || null; }
  async montre(e, P) { // accueil : le temps au départ et à l'arrivée, et le ciel du décor à l'avenant
    const a = this.a, A = a.byId.get(P.from), B = P.to && P.to !== P.from ? a.byId.get(P.to) : null, k = P.from + P.to, L = await Promise.all([A, B].filter(Boolean).map(async X => [X, await this.terrain(X)])); if (!e.isConnected || P.wx !== 'reelle' || P.from + P.to !== k) return;
    e.replaceChildren(...L.flatMap(([X, w]) => { const b = document.createElement('b'); b.textContent = X.id + ' : '; return [b, w ? resume(w) + '.' : 'temps réel introuvable, vérifie la connexion.', document.createElement('br')]; }), 'En vol, le temps suit la réalité le long de la route.');
    const w = L[0] && L[0][1]; if (w && a.phase === 'home' && (this.vu !== w || a.met.src !== w)) { this.vu = w; a.applyWx({ ...P, wxd: w }, Math.max(0, A.elev)); }
  }
  // départ du vol : référence pour la suite
  pose(x, y) { this.x = x; this.y = y; this.t = this.a.t; this.e = 0; }
  update(f) { // en vol : tous les 45 km ou tous les quarts d'heure
    const a = this.a; if (++this.n % 60 || this.va || a.phase !== 'fly' || a.args.wx !== 'reelle' || !a.args.wxd || a.rep.on || a.over) return; if (this.ar !== a.args.wxd) { this.ar = a.args.wxd; this.pose(f.x, f.y); return; }
    if (between(this.x, this.y, f.x, f.y).d < 45000 && a.t - this.t < 900 || a.t - this.e < 60) return; const args = a.args; this.va = 1; this.e = a.t;
    lit(f.lat, f.lon).then(w => { this.va = 0; if (!w || a.args !== args || a.phase !== 'fly' || a.rep.on) return; a.args = { ...args, wxd: w }; this.ar = w; this.pose(f.x, f.y); this.e = a.t; a.met.set(a.args, Math.max(0, f.d.gnd), 40); });
  }
}
// Vent en altitude mesuré niveau par niveau : [direction, force] à l'altitude h
export function ventA(wh, h) { let i = 0; while (i < wh.length - 2 && h > wh[i + 1][0]) i++; const a = wh[i], b = wh[i + 1], k = clamp((h - a[0]) / (b[0] - a[0]), 0, 1); return [a[1] + wrap180(b[1] - a[1]) * k, lerp(a[2], b[2], k)]; }
