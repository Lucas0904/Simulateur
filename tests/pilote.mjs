// Chaque mode du pilote automatique, seul puis combiné : node tests/pilote.mjs
import { Flight } from '../js/physics.js';
import { Autopilot } from '../js/autopilot.js';
import { PLANES } from '../js/planes.js';
import { FT, latToY, wrap180 } from '../js/geo.js';
const dt = 1 / 60; let bad = 0; const ck = (n, v, a, b) => { const ok = v >= a && v <= b; if (!ok) bad++; console.log(`  ${ok ? 'ok ' : 'NON'} ${n}: ${v.toFixed(1)}  [${a}..${b}]`); };
const world = { height: () => 0, normal: (x, y, o) => o.set(0, 1, 0), windAt: (h, o) => o.set(4, 0, 2), turb: .5, dT: 0, qnh: 1013 };
for (const id of process.argv[2] ? [process.argv[2]] : Object.keys(PLANES).filter(k => !PLANES[k].planeur && !PLANES[k].helico)) { // planeur : tests/planeur.mjs
  const s = PLANES[id], start = () => { const f = new Flight(s, world); f.placeInAir(0, latToY(48), 2000, 90, s.vy * 1.2); return [f, new Autopilot(f)]; }, run = (f, a, T, g) => { for (let t = 0; t < T; t += dt) { g && g(t); a.update(dt); f.step(dt); } }; console.log(s.name);
  { const [f, a] = start(), v = Math.round(f.d.cas) + (id === 'dr400' ? 4 : 15); /* 120 ch : pas de quoi gagner 15 kt à 6 500 ft */ a.spd = v; a.set.spd = true; a.toggle('spd'); run(f, a, 90); ck('vitesse seule', f.d.cas - v, -6, 6); f.in.roll = .4; run(f, a, s.supersonic ? .7 : 1.5); ck('  inclinaison libre au manche', f.d.bank, 4, 90); f.in.roll = 0; a.toggle('spd'); ck('  coupée', +a.athr, 0, 0); }
  { const [f, a] = start(); a.alt = 7600; a.set.alt = true; a.toggle('alt'); run(f, a, id === 'dr400' ? 270 : 170, () => f.in.thr = Math.min(1, Math.max(.05, .55 + (s.vy * 1.2 - f.d.cas) * .03))); ck('altitude seule', f.d.alt / FT - 7600, -80, 80); f.in.roll = .4; run(f, a, s.supersonic ? .7 : 1.5); const b = f.d.bank; ck('  inclinaison libre au manche', b, 4, 90); f.in.roll = 0; run(f, a, 15); ck('  altitude tenue en virage', f.d.alt / FT - 7600, -400, 400); }
  { const [f, a] = start(); a.hdg = 140; a.set.hdg = true; a.toggle('hdg'); run(f, a, 80); ck('cap seul', wrap180(f.d.hdg - 140), -3, 3); f.in.pitch = .3; const v0 = f.d.vs; run(f, a, 1.2); ck('  montée libre au manche', f.d.vs - v0, .4, 60); f.in.pitch = 0; run(f, a, 10); ck('  cap toujours tenu', wrap180(f.d.hdg - 140), -4, 4); }
  { const [f, a] = start(); a.vs = -600; a.set.vs = true; a.toggle('vs'); run(f, a, 35); let vm = 0; for (let i = 0; i < 20; i++) { run(f, a, .5); vm += f.d.vs / 20; } ck('vario seul ft/min', vm / FT * 60, -750, -450); a.alt = Math.round(f.d.alt / FT / 100) * 100 - 500; a.set.alt = true; a.toggle('alt'); run(f, a, 110); ck('  puis capture altitude', f.d.alt / FT - a.alt, -80, 80); ck('  vario rendu', +a.vsOn, 0, 0); a.toggle('alt'); ck('  tout coupé', +a.on + (f.law ? 1 : 0), 0, 0); run(f, a, 5); ck('  reprise en main sans à-coup', f.g, .7, 1.3); }
}
console.log(bad ? bad + ' hors plage' : 'Tout est dans les plages.'); process.exit(bad ? 1 : 0);
