// Vérifie l'effet du train et des volets sur la vitesse et l'assiette : node tests/volets.mjs [avion]
import { Flight } from '../js/physics.js';
import { Autopilot } from '../js/autopilot.js';
import { PLANES } from '../js/planes.js';
import { KT, FT, NM, latToY, offset } from '../js/geo.js';
const world = () => ({ height: () => 0, normal: (x, y, o) => o.set(0, 1, 0), windAt: (h, o) => o.set(0, 0, 0), turb: 0, dT: 0, qnh: 1013.25 });
const only = process.argv[2], dt = 1 / 60, Y = latToY(48);
let bad = 0;
const check = (n, v, a, b) => { const ok = v >= a && v <= b; if (!ok) bad++; console.log(`  ${ok ? 'ok ' : 'NON'} ${n}: ${v.toFixed(2)}  [${a}..${b}]`); };
const run = (f, t) => { for (let i = 0; i < t / dt; i++) f.step(dt); };
const air = (s, v, flap, gear, gam = 0) => { const f = new Flight(s, world()); f.placeInAir(0, Y, 900, 90, v, gam, flap, gear); return f; };
// ralentissement au ralenti, en kt par mille nautique
const decel = (s, v, flap, gear, gam = 0) => { const f = air(s, v, flap, gear, gam); f.in.thr = 0; f.eng.forEach(e => e.n = 0); const v0 = f.d.cas; let d = 0; for (let i = 0; i < 600; i++) { f.step(dt); d += f.d.gs * dt; } return (v0 - f.d.cas) / d * NM; };
for (const id in PLANES) { if (PLANES[id].planeur || PLANES[id].helico) continue;
  if (only && id !== only) continue;
  const s = PLANES[id], last = s.flaps.length - 1; console.log(s.name);
  const g0 = s.fixedGear ? 1 : 0;
  if (!s.fixedGear) { // train : ralentit nettement, assiette presque inchangée à la sortie
    const a = air(s, s.vs1 * 1.35, 0, 0), b = air(s, s.vs1 * 1.35, 0, 0), p = a.d.pitch; a.vitTenue = b.vitTenue = true; run(a, 40); // assiette tenue : sinon l'avion compensé garde sa vitesse et descend plus vite
    if (!s.fbw) { const L = [0, 1].map(g => { const f = air(s, s.vs1 * 1.35, 0, 0), h = f.pos.y; f.gear = g; run(f, 40); return h - f.pos.y; }); check('commandes libres : descente en plus avec le train en 40 s (m)', L[1] - L[0], 20, 400); }
    b.gear = 1; run(b, 6); check('assiette, train en sortie °', b.d.pitch - p, -1.5, 1.5); run(b, 34);
    check('vitesse perdue avec le train en 40 s (kt)', a.d.cas - b.d.cas, 5, 45); check('train verrouillé', b.gearPos, 1, 1);
  }
  // chaque cran : assiette plus basse à la même vitesse, plus de traînée, décrochage plus lent (CONF 1 d'Airbus, becs seuls : assiette inchangée)
  for (let i = 1; i <= last; i++) {
    const v = Math.min(s.vs1 * 1.3, s.flaps[i].v), a = air(s, v, i - 1, g0), b = air(s, v, i, g0), p0 = a.d.alpha, cd = f => f.coefs(f.d.alpha / 57.29578, f.d.mach, 900);
    check(`${s.flaps[i - 1].n} > ${s.flaps[i].n} : assiette °`, b.d.alpha - p0, -7, -0.4);
    check('  traînée en plus %', (cd(b).CD / cd(a).CD - 1) * 100, 3, 110);
    const st = s.CLmax + s.flaps[i].CLm; check('  décrochage plus lent %', (1 - Math.sqrt((s.CLmax + s.flaps[i - 1].CLm) / st)) * 100, 1, 25);
    const f = air(s, v, i - 1, g0); run(f, 4); const h = f.d.alt, q = f.d.pitch; f.flap = i; run(f, 15); check('  en vol : assiette °', f.d.pitch - q, -8, f.flapF < 0.5 ? 0.3 : -0.3); check('  en vol : écart de hauteur ft', Math.abs(f.d.alt - h) / FT, 0, 120);
  }
  if (id === 'a320' || id === 'a350') {
    check('lisse, palier kt/NM', decel(s, 240, 0, 0), 8, 16); check('train et CONF 2, palier kt/NM', decel(s, 180, 2, 1), 20, 36);
    check('lisse sur 3° kt/NM', decel(s, 240, 0, 0, -3), -6, 3); check('FULL et train sur 3° kt/NM', decel(s, 165, 4, 1, -3), 10, 24);
    const f = air(s, 222, 0, 0); f.flap = 1; run(f, 12); check('CONF 1 depuis 0 : becs seuls', f.flapF, 0, 0); check('  VFE', f.vmaxConf, s.slat1.v, s.slat1.v);
    f.flap = 2; run(f, 1); f.flap = 1; f.d.cas = 190; const g = air(s, 190, 2, 0); g.flap = 1; run(g, 12); check('CONF 1 depuis 2 : 1+F', g.flapF, 1, 1);
    const fin = air(s, s.vref + 4, 4, 1, -3); check('assiette finale FULL °', fin.d.pitch, 1, 5);
  }
  { // dépassement des limites
    const f = air(s, s.flaps[last].v + 10, last, 1); run(f, 0.1); check('alarme volets', +!!f.overspeed, 1, 1);
    if (!s.fixedGear) { const g = air(s, s.vle + 10, 0, 1); run(g, 0.1); check('alarme train', +!!g.overspeed, 1, 1); const l = air(s, s.vle + 10, 0, 0); run(l, 0.1); check('pas d’alarme en lisse', +!!l.overspeed, 0, 0); }
  }
  { // approche complète : tout sort sous pilote automatique et automanette
    const [x, y] = offset(0, Y, 270, 15 * NM), f = new Flight(s, world()), v0 = Math.min(s.flaps[1].v - 8, s.vlo ? s.vlo[0] - 8 : 999, s.vs1 * 1.5); f.placeInAir(x, y, 900, 90, v0, 0, 0, g0);
    const a = new Autopilot(f); Object.assign(a, { on: true, athr: true, spd: v0, alt: 900 / FT, ver: 'ALT', hdg: 90, ils: { x: 0, y: Y, hdg: 90, elev: 0, len: 3000 }, app: true }); f.armed = true;
    let t = 0, wx = 0, os = 0, mn = 999;
    while (t < 900 && !f.crashed && a.on) {
      const D = -f.x * Math.cos(48 * Math.PI / 180) / NM;
      if (f.flap < last && D < 12.5 - f.flap * 1.6) { const n = f.flap + 1; a.spd = Math.max(s.vref + 4, Math.min(a.spd, s.flaps[n].v - 12)); if (f.d.cas < s.flaps[n].v - 4) f.flap = n; }
      if (D < 8 && !s.fixedGear) f.gear = 1; if (f.flap === last) a.spd = s.vref + 4;
      a.update(dt); f.step(dt); t += dt; const dv = a.dev(); if (dv.along < 7000 && dv.along > 800) wx = Math.max(wx, Math.abs(dv.gs)); if (f.overspeed) os++; if (!f.onGround) mn = Math.min(mn, f.d.cas);
    }
    if (f.crashed) { bad++; console.log('  CRASH', f.crashed); }
    check('ILS avec sortie des volets : écart plan max °', wx, 0, 0.35); check('  survitesse (images)', os, 0, 0); check('  vitesse mini kt', mn, s.vs0 * 1.02, 999); check('  configuration', f.flap + f.gearPos, last + 1, last + 1);
    if (s.autoland) check('  toucher ft/min', f.touch ? f.touch.sink / FT * 60 : 999, 30, 420);
  }
}
console.log(bad ? `${bad} écart(s)` : 'Tout est dans les plages.'); process.exit(bad ? 1 : 0);
