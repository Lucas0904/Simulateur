// Forme de nombreuses routes tirées au hasard entre terrains français, sans vol : node tests/formes.mjs [nombre] [graine]
import { readFileSync } from 'fs';
import { PLANES } from '../js/planes.js';
import { parseAirports, threshold } from '../js/airports.js';
import { Nav, planifie } from '../js/nav.js';
import { Trajet, sur, rayon } from '../js/trajet.js';
import { FT, NM, G, DEG, between, wrap180 } from '../js/geo.js';
const J = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url))), nav = new Nav(J('nav.json')), aps = parseAirports(J('airports.json')), N = +(process.argv[2] || 600); let g = +(process.argv[3] || 7); const al = () => (g = (g * 16807) % 2147483647) / 2147483647, MIN = { dr400: 500, tbm930: 900, falcon8x: 1500, a320: 1900, a350: 2400, rafale: 1900 }, mal = {}, note = (k, t) => (mal[k] = mal[k] || []).push(t);
for (let i = 0; i < N; i++) {
  const id = Object.keys(MIN)[i % 6], s = PLANES[id], L = aps.filter(a => a.rw.some(r => r.len >= MIN[id] && (id === 'dr400' || r.surf === 'H'))), A = L[Math.floor(al() * L.length)]; const V = L.filter(b => { const d = between(A.x, A.y, b.x, b.y).d / NM; return d > (id === 'dr400' ? 15 : 25) && d < (id === 'dr400' ? 250 : 900); }), B = V[Math.floor(al() * V.length)]; if (!B) continue;
  const bout = X => { const R = X.rw.filter(r => r.len >= MIN[id]); return threshold(R[Math.floor(al() * R.length)], al() < .5 ? 0 : 1); }, t0 = bout(A), t = bout(B), f = { s, x: t0.sx, y: t0.sy, onGround: true, touch: false, d: { alt: A.elev, gs: 0, hdg: t0.hdg, trk: t0.hdg } }, ap = { f, plan: [], wp: 0, ils: t, rfl: Math.min(s.cruiseAlt, 34000) }; ap.tr = new Trajet(ap); ap.tr.dep = { x: t0.sx, y: t0.sy, hdg: t0.hdg, d0: t0.len + (id === 'dr400' ? 1300 : id === 'tbm930' ? 2200 : 4600), ap: A.id, rw: t0.name };
  const app = { f, ap, nav, arr: { A: B, t } }, nom = `${id} ${A.id} ${t0.name} > ${B.id} ${t.name}`; planifie(app, { nav: 1 }); ap.tr.part(); const T = ap.tr.T, D = between(t0.sx, t0.sy, t.x, t.y).d, txt = `${nom} ${Math.round(D / NM)} NM : ${ap.plan.map(p => p.id).join(' ')}`;
  if (![T.L, ...ap.plan.map(p => p.x + p.y)].every(isFinite)) { note('valeur invalide', txt); continue; } let saut = 0; for (let k = 1; k < T.S.length; k++) saut = Math.max(saut, Math.abs(wrap180(sur(T.S[k - 1], T.S[k - 1].len).c - sur(T.S[k], 0).c))); if (saut > 1) note('angle', `${txt} (${saut.toFixed(0)}°)`);
  const e = T.L / NM - D / NM * 1.25 - 60 * (id === 'dr400' ? .4 : 1); if (e > 0) note('détour', `${txt} (${Math.round(T.L / NM)} NM)`);
  for (const q of T.S) if (q.arc) { const v = ap.tr.V[q.w] || ap.tr.o.v, b = q.fin && Math.atan(v * v / (G * q.R)) * DEG; if (b > (id === 'rafale' ? 45 : 30)) note('virage serré', `${txt} (${ap.plan[q.w].id} ${b.toFixed(0)}° d'inclinaison)`); if (q.fin && Math.abs(q.da) > 125) note('demi-tour', `${txt} (${ap.plan[q.w].id} ${Math.abs(q.da).toFixed(0)}°)`); }
}
for (const [k, L] of Object.entries(mal)) console.log(`${k} : ${L.length}\n  ${L.slice(0, 7).join('\n  ')}`);
console.log(`${N} routes. ${Object.keys(mal).length ? 'Défauts trouvés.' : 'Tout est dans les plages.'}`); process.exit(Object.keys(mal).length ? 1 : 0);
