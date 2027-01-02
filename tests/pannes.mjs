// Pannes : déclenchement, conséquences et sortie par la procédure. node tests/pannes.mjs [avion]
import { Flight } from '../js/physics.js';
import { Autopilot } from '../js/autopilot.js';
import { Pannes, pannesDe, procedure, titre, PANNES } from '../js/pannes.js';
import { PLANES } from '../js/planes.js';
import { FT, latToY } from '../js/geo.js';
const monde = { height: () => 0, normal: (x, y, o) => o.set(0, 1, 0), windAt: (h, o) => o.set(0, 0, 0), turb: 0, dT: 0, qnh: 1013.25 }, dt = 1 / 60; let bad = 0;
const ck = (n, ok, v = '') => { if (!ok) bad++; console.log(`  ${ok ? 'ok ' : 'NON'} ${n} ${v}`); };
for (const id of process.argv[2] ? [process.argv[2]] : Object.keys(PLANES).filter(k => !PLANES[k].planeur && !PLANES[k].helico)) { // planeur : tests/planeur.mjs
  const s = PLANES[id], jet = s.engines[0].type === 'jet' || !!s.ligne || id === 'dhc6' || id === 'cl415'; console.log(s.name);
  const vol = (alt, kt) => { const f = new Flight(s, monde), a = new Autopilot(f), p = new Pannes(() => .3); p.raz(f); f.placeInAir(0, latToY(48), alt * FT, 90, kt || s.vy * 1.3); a.engage(); a.athr = true; a.spd = Math.round(kt || s.vy * 1.3); a.alt = alt; a.hdg = 90; return [f, a, p]; };
  const run = (f, a, p, T, g) => { const M = []; for (let t = 0; t < T && !f.crashed; t += dt) { g && g(t); a.update(dt); f.step(dt); const m = p.pas(f, a, dt); if (m) M.push(m); } return M; };
  { const [f, a, p] = vol(4000); run(f, a, p, 60); ck('vol normal sans panne', !f.pn.length && !f.crashed); }
  for (const k of pannesDe(id)) { const [f, a, p] = vol(k === 'pression' ? Math.min(30000, s.cruiseAlt) : 4000), q = p.declenche(f, k); ck(PANNES[k].n + ' : procédure', !!q && procedure(f, q).length > 2 && !!titre(f, q)); }
  { const [f, a, p] = vol(6000), q = p.declenche(f, 'feu'), e = f.eng[q.k]; run(f, a, p, 5); ck('feu : extincteur refusé moteur en marche', !jet || /Coupe/.test(p.agir(f, 'ext', q))); e.on = false; run(f, a, p, 15); if (jet) { p.agir(f, 'ext', q); run(f, a, p, 31); if (!q.fini) p.agir(f, 'ext', q); run(f, a, p, 10); } ck('feu éteint par la procédure', !!q.fini && !f.crashed); }
  { const [f, a, p] = vol(6000), q = p.declenche(f, 'feu'); run(f, a, p, 310, () => { f.pos.y = 6000 * FT; f.vel.y = 0; }); ck('feu ignoré : vol perdu', /Feu/.test(f.crashed || ''), f.crashed || ''); }
  if (PANNES.pression.pour.includes(id)) {
    { const [f, a, p] = vol(28000), q = p.declenche(f, 'pression'); run(f, a, p, 200); ck('sans masque : perte de connaissance', /oxygène/.test(f.crashed || ''), Math.round(f.time) + ' s'); }
    { const [f, a, p] = vol(Math.min(28000, s.ceil - 1000)), q = p.declenche(f, 'pression'); run(f, a, p, 20); p.agir(f, 'masque', q); a.athr = false; f.in.thr = 0; f.spoil = s.af ? 1 : 0; a.alt = 10000; a.ver = 'VS'; a.vsOn = true; a.vs = id === 'tbm930' ? -5000 : s.af ? -6000 : -3500; for (let i = 0; i < 90 && !q.fini; i++) run(f, a, p, 5, () => { f.in.thr = 0; }); ck('avec masque et descente : sauvé', !!q.fini && !f.crashed, `${Math.round(f.d.alt / FT)} ft, cabine ${Math.round(f.cab)}`); }
  }
  if (!s.fixedGear) { const [f, a, p] = vol(4000, s.vlo[0] - 25), q = p.declenche(f, 'train'); f.gear = 1; run(f, a, p, 25); ck('train bloqué, découvert', f.gearPos < .1 && !!q.vu); p.agir(f, 'secours', q); run(f, a, p, 30); ck('sortie de secours', f.gearPos > .99 && !!q.fini); f.gear = 0; run(f, a, p, 20); ck('train ne rentre plus', f.gearPos > .99); }
  if (PANNES.volets.pour.includes(id)) { const [f, a, p] = vol(4000, s.flaps[1].v - 15), q = p.declenche(f, 'volets'); f.flap = 1; run(f, a, p, 10); ck('volets bloqués, découverts', f.flapPos === 0 && !!q.vu); }
  if (PANNES.badin.pour.includes(id)) { const [f, a, p] = vol(4000), q = p.declenche(f, 'badin'), v0 = p.badin(f); a.ver = 'VS'; a.vsOn = true; a.vs = 700; a.alt = 12000; run(f, a, p, 100, () => { f.in.thr = .9; }); ck('vitesse affichée fausse en montée', Math.abs(p.badin(f) - f.d.cas) > 10 && !a.on, `${Math.round(v0)} puis ${Math.round(p.badin(f))} kt, vraie ${Math.round(f.d.cas)}`); }
  if (id === 'dr400') { const [f, a, p] = vol(3000, 95), q = p.declenche(f, 'carbu'); a.athr = false; f.in.thr = .75; run(f, a, p, 40, () => { f.in.thr = .75; }); const c = f.carb; p.agir(f, 'chaud', q); run(f, a, p, 40, () => { f.in.thr = .75; }); p.agir(f, 'chaud', q); run(f, a, p, 5); ck('givrage du carburateur puis réchauffage', c > .2 && f.carb < .01 && !!q.fini, c.toFixed(2)); }
  if (!process.argv[3]) { // freinage : normal, sans frein, de secours
    const d = (m) => { const f = new Flight(s, monde), a = new Autopilot(f), p = new Pannes(() => .3); p.raz(f); f.placeOnGround(0, latToY(48), 90); f.park = false; for (let i = 0; i < 60; i++) f.step(dt); f.vel.set(40, 0, 0); f.step(dt); let q; if (m) q = p.declenche(f, 'freins'); if (m === 2) p.agir(f, 'antidérapage', q); f.in.thr = 0; f.eng.forEach(e => e.n = 0); let x = 0; for (let t = 0; t < 90 && f.d.gs > 3; t += dt) { f.in.brake = 1; f.step(dt); p.pas(f, a, dt); x += f.d.gs * dt; } return x; }, n = d(0), z = d(1), c = d(2); ck('freins', z > n * 1.8 && c > n && c < z, `${Math.round(n)} m, ${Math.round(z)} m sans, ${Math.round(c)} m de secours`); }
}
console.log(bad ? bad + ' écart(s)' : 'Tout est bon.'); process.exit(bad ? 1 : 0);
