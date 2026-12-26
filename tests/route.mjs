// Plans de vol : courbe sans angle, puis route suivie par le pilote automatique jusqu'à l'axe de piste : node tests/route.mjs [numéro du vol]
import { readFileSync } from 'fs';
import { Flight } from '../js/physics.js';
import { Autopilot } from '../js/autopilot.js';
import { PLANES } from '../js/planes.js';
import { parseAirports, threshold } from '../js/airports.js';
import { Nav, Radionav, planifie, texteRoute } from '../js/nav.js';
import { sur, projette } from '../js/trajet.js';
import { KT, FT, NM, between, offset, wrap180 } from '../js/geo.js';
const J = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url))), nav = new Nav(J('nav.json')), byId = new Map(parseAirports(J('airports.json')).map(a => [a.id, a])); let bad = 0; const ck = (n, v, a, b, u = '') => { const ok = v >= a && v <= b; if (!ok) bad++; console.log(`  ${ok ? 'ok ' : 'NON'} ${n} : ${v.toFixed(2)}${u}  [${a}..${b}]`); };
const VOLS = [['a320', 'LFPG', '26R', 'LFMN', '04L'], ['a350', 'LFMN', '04R', 'LFPG', '26L'], ['falcon8x', 'LFPB', '25', 'LFBZ', '27'], ['tbm930', 'LFPN', '25R', 'LFLP', '04'], ['dr400', 'LFPN', '25R', 'LFOT', '20'], ['rafale', 'LFST', '05', 'LFMN', '22R'], ['a320', 'LFPO', '24', 'LFBO', '14R'], ['dr400', 'LFPN', '25R', 'LFPN', '25R'], ['a320', 'LFLL', '35L', 'LFLL', '35L']], q = process.argv[2];
const bout = (A, n) => { for (const r of A.rw) for (const e of [0, 1]) if ((e ? r.he : r.le) === n) return threshold(r, e); return threshold(A.rw[0], 0); };
for (const [id, de, r0, vers, r1] of q === undefined ? VOLS : [VOLS[+q]]) {
  const s = PLANES[id], A = byId.get(de), B = byId.get(vers), t0 = bout(A, r0), t = bout(B, r1), vent = { height: () => 0, normal: (x, y, o) => o.set(0, 1, 0), windAt: (h, o) => o.set(Math.min(28, 5 + h / 400) * .8, 0, Math.min(28, 5 + h / 400) * .5), turb: .2, dT: 0, qnh: 1013 }, f = new Flight(s, vent), ap = new Autopilot(f), app = { f, ap, nav, S: {}, arr: { A: B, t } }; ap.radio = app.radio = new Radionav(app); ap.ils = { ...t };
  const long = t0.len + (id === 'dr400' ? 1300 : id === 'tbm930' ? 2200 : 4600), [x, y] = offset(t0.sx, t0.sy, t0.hdg, t0.len); f.placeInAir(x, y, A.elev + 250, t0.hdg, s.vy, 2, 0, 0); f.fuel = s.fuel * .9; ap.tr.dep = { x: t0.sx, y: t0.sy, hdg: t0.hdg, d0: long, ap: de, rw: t0.name }; ap.rfl = Math.min(s.cruiseAlt, 34000); f.onGround = true; planifie(app, { nav: de !== vers }); ap.tr.part(); f.onGround = false;
  const D = between(A.x, A.y, B.x, B.y).d / NM; console.log(`${s.short}, ${de} ${t0.name} vers ${vers} ${t.name} : ${Math.round(ap.tr.L / NM)} NM pour ${Math.round(D)} en ligne droite. ${texteRoute(ap.plan)} | ${ap.plan.map(p => p.id).join(' ')}`);
  const S = ap.tr.T.S; let saut = 0, pas = 0; for (let i = 1; i < S.length; i++) { const a = sur(S[i - 1], S[i - 1].len), b = sur(S[i], 0); saut = Math.max(saut, Math.abs(wrap180(a.c - b.c))); pas = Math.max(pas, between(a.x, a.y, b.x, b.y).d); } ck('plus grand angle entre deux segments', saut, 0, 1, '°'); ck('plus grand trou', pas, 0, 30, ' m'); const g = S.find(g => g.arc); if (g) { const m = sur(g, g.len / 3), pr = projette(g, m.x, m.y); ck('projection sur un arc', Math.abs(pr.u - g.len / 3) + Math.abs(pr.xt), 0, 1, ' m'); }
  ap.engage(); ap.lat = 'NAV'; ap.athr = true; ap.alt = de === vers ? A.elev / FT + (id === 'dr400' ? 1000 : 4000) : ap.rfl; ap.ver = 'VS'; ap.vs = id === 'dr400' ? 600 : 1900; let T = 0, xt = 0, xa = 0, bk = 0, n = 0, som = 0, loc = false, vus = new Set(), reb = 0, idp = ap.tr.id, orig = 0, o0 = ap.tr.o; const dt = 1 / 20, h1 = ap.ils.elev / FT;
  while (T < 12000) {
    T += dt; const rst = ap.tr.reste / NM, alt = f.d.alt / FT; ap.spd = id === 'dr400' ? (rst < 6 ? 90 : 120) : rst < 14 ? s.vref + 35 : rst < 30 || de === vers ? Math.min(210, s.cruise) : alt < 10000 ? Math.min(250, s.cruise) : s.cruise; if (ap.spd < s.vs1 * 1.25 && !f.flap && f.d.cas < s.flaps[1].v - 5) f.flap = 1; const but = h1 + (id === 'dr400' ? 1000 : 3000); if (rst < (alt - but) / 300 + 22 && ap.alt > but + 50) { ap.alt = but; ap.ver = 'VS'; ap.vs = id === 'dr400' ? -500 : id === 'tbm930' ? -1200 : -1900; }
    ap.update(dt); f.step(dt); f.fuel = Math.max(f.fuel, s.fuel * .3); if (f.crashed) break; if (ap.tr.o !== o0) { o0 = ap.tr.o; if (o0.hdg !== undefined) orig++; } vus.add(ap.wp);
    if (T > 15 && ap.tr.T) { const g = ap.tr.T.S[ap.tr.k], X = Math.abs(ap.tr.xt); som += X; n++; if (g && g.arc) xa = Math.max(xa, X); else xt = Math.max(xt, X); bk = Math.max(bk, Math.abs(f.d.bank)); } if (ap.tr.reste < (id === 'dr400' ? 1 : 5) * NM) { loc = true; break; }
  }
  ck('arrivé en finale', +loc, 1, 1); ck('écart moyen à la route', som / n, 0, 120, ' m'); ck('écart maximal en virage', xa, 0, s.fbw ? 900 : 450, ' m'); ck('écart maximal hors virage', xt, 0, s.fbw ? 900 : 450, ' m'); ck('inclinaison maximale', bk, 5, 32, '°'); ck('points passés', vus.size, ap.plan.length - 1, ap.plan.length); ck('retours forcés sur la route', orig, 0, 0); ck("écart à l'axe de piste", Math.abs(ap.dev().xt), 0, 150, ' m');
}
console.log(bad ? bad + ' hors plage' : 'Tout est dans les plages.'); process.exit(bad ? 1 : 0);
