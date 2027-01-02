// Vérifie le modèle de vol contre les performances réelles : node tests/flight.mjs
import { Flight } from '../js/physics.js';
import { Autopilot } from '../js/autopilot.js';
import { PLANES } from '../js/planes.js';
import { KT, FT, latToY, offset, NM } from '../js/geo.js';
const world = () => ({ height: () => 0, normal: (x, y, o) => o.set(0, 1, 0), windAt: (h, o) => o.set(0, 0, 0), turb: 0, dT: 0, qnh: 1013.25 });
const only = process.argv[2];
let bad = 0;
const check = (n, v, a, b) => { const ok = v >= a && v <= b; if (!ok) bad++; console.log(`  ${ok ? 'ok ' : 'NON'} ${n}: ${typeof v === 'number' ? v.toFixed(2) : v}  [${a}..${b}]`); };
const EXP = { // décollage (m), montée (ft/min), vitesse max palier (kt vraie ou Mach), altitude du palier, décrochage lisse et volets
  dr400: { to: [260, 360], climb: [480, 620], vmax: [119, 127, 0], vs1: [49, 53], vs0: [42, 47] },
  dr500: { to: [200, 280], climb: [900, 1150], vmax: [147, 158, 0], vs1: [57, 62], vs0: [51, 57] },
  dhc6: { to: [200, 480], climb: [1200, 1900], vmax: [170, 190, 10000], vs1: [68, 79], vs0: [52, 62] },
  tbm930: { to: [350, 800], climb: [1800, 4200], vmax: [310, 345, 28000], vs1: [72, 86], vs0: [55, 70] },
  cl415: { to: [280, 800], climb: [1400, 2200], vmax: [180, 200, 5000], vs1: [70, 84], vs0: [60, 74] },
  atr72: { to: [800, 1300], climb: [1200, 2100], vmax: [270, 290, 17000], vs1: [98, 112], vs0: [80, 92] },
  b737: { to: [1100, 2100], climb: [2300, 5600], mach: [0.79, 0.86, 35000], vs1: [140, 172], vs0: [102, 122] },
  a320: { to: [1000, 2000], climb: [2300, 5400], mach: [0.79, 0.86, 35000], vs1: [135, 170], vs0: [98, 118] },
  falcon8x: { to: [500, 1300], climb: [3000, 7500], mach: [0.86, 0.92, 38000], vs1: [95, 125], vs0: [78, 98] },
  a350: { to: [1000, 2200], climb: [2300, 5800], mach: [0.86, 0.91, 37000], vs1: [130, 170], vs0: [98, 122] },
  b777: { to: [900, 2200], climb: [2300, 6500], mach: [0.85, 0.91, 35000], vs1: [130, 172], vs0: [98, 122] },
  a380: { to: [1100, 2400], climb: [2300, 5800], mach: [0.86, 0.91, 37000], vs1: [130, 172], vs0: [98, 122] },
  rafale: { to: [250, 800], climb: [15000, 62000], mach: [1.5, 2.1, 36000], vs1: [85, 125], vs0: [80, 120] },
};
for (const id in PLANES) { if (PLANES[id].planeur || PLANES[id].helico) continue;
  if (only && id !== only) continue;
  const s = PLANES[id], X = EXP[id] || {}; console.log(s.name);
  const nav = f => new Autopilot(f), dt = 1 / 60;
  { // décollage manuel
    const f = new Flight(s, world()); f.placeOnGround(0, latToY(48), 90);
    for (let t = 0; t < 4; t += dt) f.step(dt);
    check('assiette au sol', f.d.pitch, -3, 6); check('roues au sol', f.wheels, 3, 3); check('immobile', f.d.gs, 0, 0.1);
    f.park = false; f.in.thr = 1; f.ab = s.supersonic ? 1 : 0; const x0 = f.x; let t = 0;
    while (t < 90 && f.d.ra < 3 && !f.crashed) { f.in.pitch = f.d.cas > s.vr ? (f.d.pitch < 9 ? 0.45 : 0.1) : 0; f.in.yaw = (90 - f.d.hdg) * 0.08; f.step(dt); t += dt; }
    const m = (f.x - x0) * Math.cos(48 * Math.PI / 180);
    if (X.to) check('décollage m', m, ...X.to); check('écart axe', Math.abs(f.y - latToY(48)), 0, 25);
    if (f.crashed) { console.log('  CRASH', f.crashed); bad++; }
  }
  { // montée à Vy sous pilote auto
    const f = new Flight(s, world()); f.placeInAir(0, latToY(48), 600, 90, s.vy); const a = nav(f);
    f.in.thr = 1; f.ab = s.supersonic ? 1 : 0; let I = 0;
    for (let t = 0; t < 25; t += dt) { const e = (f.d.cas - s.vy) * KT; const g = Math.asin(Math.max(-1, Math.min(1, f.d.vs / f.d.tas))); I = Math.max(-0.1, Math.min(1.3, I + e * 0.004 * dt)); const gc = I + e * 0.02 + (f.d.dV || 0) * 0.05; f.law = { q: Math.max(-0.15, Math.min(0.15, (gc - g) * 0.6)), p: -f.d.bank * 0.01 }; f.step(dt); }
    if (X.climb) check('montée ft/min', f.d.vs / FT * 60, ...X.climb);
  }
  { // vitesse max en palier
    const alt = (X.mach || X.vmax || [0, 0, 5000])[2] || 1000; const f = new Flight(s, world()); f.placeInAir(0, latToY(48), alt * FT, 90, X.mach ? 270 : s.cruise * 0.8); const a = nav(f);
    a.on = true; a.ver = 'ALT'; a.alt = alt; a.hdg = 90; f.in.thr = 1; f.ab = s.supersonic ? 1 : 0;
    for (let t = 0; t < (s.supersonic ? 500 : 420); t += dt) { f.fuel = s.fuel * (s.fuel0 || 0.5); a.update(dt); f.in.thr = 1; f.step(dt); }
    if (X.mach) check('Mach max', f.d.mach, X.mach[0], X.mach[1]); else if (X.vmax) check('vitesse max kt', f.d.tas / KT, X.vmax[0], X.vmax[1]);
    check('tenue altitude ft', Math.abs(f.d.alt / FT - alt), 0, 60); if (f.crashed) { bad++; console.log('  CRASH', f.crashed); }
  }
  for (const [n, fl] of [['vs1', 0], ['vs0', s.flaps.length - 1]]) { // vitesse de décrochage
    const f = new Flight(s, world()); f.placeInAir(0, latToY(48), 1500, 90, s.vs1 * 1.35, 0, fl); let mn = 999;
    const a = nav(f); a.on = true; a.ver = 'ALT'; a.alt = 1500 / FT; a.hdg = 90; let b = f.d;
    for (let t = 0; t < 120; t += dt) { f.in.thr = 0; const g = Math.asin(f.d.vs / f.d.tas); f.law = { q: Math.max(-.08, Math.min(.08, -g * 0.8 + (1500 - f.d.alt) * 0.0004)), p: -f.d.bank * 0.01 }; f.step(dt); if (f.d.alt < 1470) break; mn = Math.min(mn, f.d.cas); }
    if (X[n]) check(n + ' kt', mn, ...X[n]);
  }
  { // stabilité mains libres 60 s, puis virage au manche
    const f = new Flight(s, world()); f.placeInAir(0, latToY(48), 2000, 90, s.vy * 1.1);
    for (let t = 0; t < 60; t += dt) f.step(dt);
    check('mains libres : inclinaison', Math.abs(f.d.bank), 0, 25); check('mains libres : écart alt m', Math.abs(f.d.alt - 2000), 0, 350);
    f.in.roll = 0.6; for (let t = 0; t < 1.2; t += dt) f.step(dt); check('roulis à droite', f.d.bank, 5, 200); 
    const h = new Flight(s, world()); h.placeInAir(0, latToY(48), 2000, 90, s.vy * 1.1); h.in.pitch = 0.5; for (let t = 0; t < 1.5; t += dt) h.step(dt); check('cabrer (m/s)', h.d.vs, 1, 200);
  }
  if (s.fam === 'dr400') for (const on of [true, false]) { // finesse lisse : 9 à 10 à 135 km/h pour le 120 ch, 9,3 à 170 km/h pour le DR500 (manuels de vol)
    const f = new Flight(s, world()), v = (id === 'dr500' ? 170 : 135) / 1.852; f.placeInAir(0, latToY(48), 1000, 90, v, -6, 0, 1); f.eng[0].on = on; f.in.thr = f.eng[0].n = 0; let I = 0, h = 0, d = 0;
    for (let t = 0; t < 40; t += dt) { const e = (f.d.cas - v) * KT; I += e * 0.004 * dt; const gc = -0.1 + I + e * 0.02 + (f.d.dV || 0) * 0.05; f.law = { q: Math.max(-0.15, Math.min(0.15, (gc - Math.asin(f.d.vs / f.d.tas)) * 0.6)), p: -f.d.bank * 0.01 }; f.step(dt); if (t > 20) { h -= f.d.vs; d += f.d.gs; } }
    check(on ? 'finesse au ralenti' : 'finesse moteur coupé', d / h, 9, 9.8);
  }
  { // approche ILS complète
    const f = new Flight(s, world()); const thr = [0, latToY(48)], [x, y] = offset(thr[0], thr[1], 270, 14 * NM); const [x2, y2] = offset(x, y, 0, 1500);
    f.placeInAir(x2, y2, 900, 90, s.vref + 25, 0, s.flaps.length - 1, 1); const a = nav(f);
    a.on = true; a.athr = true; a.spd = s.vref + 3; a.alt = 900 / FT; a.ver = 'ALT'; a.hdg = 100; a.ils = { x: thr[0], y: thr[1], hdg: 90, elev: 0, len: 3000 }; a.app = true;
    f.armed = true; let t = 0, wx = 0;
    while (t < 900 && !f.crashed && (a.on || f.d.ra > 0)) { a.update(dt); const dv = a.dev(); if (dv.along < 6000 && dv.along > 800) wx = Math.max(wx, Math.abs(dv.gs)); f.step(dt); t += dt; if (!a.on && !s.autoland) break; }
    const dv = a.dev(); check('ILS écart axe m', Math.abs(dv.xt), 0, 12); check('ILS écart plan max °', wx, 0, 0.35);
    if (s.autoland) check('toucher ft/min', f.touch ? f.touch.sink / FT * 60 : 999, 30, 420);
    if (f.crashed) { bad++; console.log('  CRASH', f.crashed); }
  }
}
console.log(bad ? `${bad} écart(s)` : 'Tout est dans les plages.'); process.exit(bad ? 1 : 0);
