// Alarmes sonores : muettes pendant un vol normal, présentes quand il le faut. node tests/alarmes.mjs [avion]
import { Flight } from '../js/physics.js';
import { Autopilot } from '../js/autopilot.js';
import { Alarmes } from '../js/alarmes.js';
import { PLANES } from '../js/planes.js';
import { KT, FT, latToY, offset, NM, scaleAt } from '../js/geo.js';
const sol = { h: 0 }, monde = { height: () => sol.h, normal: (x, y, o) => o.set(0, 1, 0), windAt: (h, o) => o.set(0, 0, 0), turb: 0, dT: 0, qnh: 1013.25 }, dt = 1 / 60, Y = latToY(48); let bad = 0;
const ck = (n, ok, L) => { if (!ok) bad++; console.log(`  ${ok ? 'ok ' : 'NON'} ${n}${L && L.length ? ' : ' + [...new Set(L)].join(', ') : ''}`); };
const ils = () => ({ x: 0, y: Y, hdg: 90, elev: 0, len: 3000 });
for (const id of process.argv[2] ? [process.argv[2]] : Object.keys(PLANES).filter(k => !PLANES[k].planeur && !PLANES[k].helico)) { // planeur : tests/planeur.mjs
  const s = PLANES[id], ligne = id === 'a320' || id === 'a350', muet = s.fam === 'dr400' || id === 'rafale' || id === 'dhc6' || id === 'cl415'; console.log(s.name);
  const vol = (T, prep, pas, app) => { sol.h = 0; const f = new Flight(s, monde), a = new Autopilot(f), al = new Alarmes(), L = []; prep(f, a); let ac = 0; for (let t = 0; t < T && !f.crashed && !(f.onGround && t > 20); t += dt) { pas && pas(f, a, t); a.update(dt); f.step(dt); const o = al.pas(f, a, app); if (o.voix) L.push(o.voix[1]); if (o.bip) L.push('bip'); if (o.accord && !ac) L.push('accord'); ac = o.accord; } return L; };
  const enFinale = (f, a, h = 900) => { const [x, y] = offset(0, Y, 270, 14 * NM); f.placeInAir(x, y, h, 90, s.vref + 25, 0, s.flaps.length - 1, 1); a.on = a.athr = true; a.spd = s.vref + 3; a.alt = h / FT; a.ver = 'ALT'; a.hdg = 90; a.ils = ils(); a.app = true; f.armed = true; };
  { const L = vol(900, enFinale).filter(q => q !== 'bip'); ck('approche ILS sans alarme', !L.length, L); }
  { const L = vol(400, (f, a) => { f.placeInAir(0, Y, 300, 90, s.vy * 1.25); a.engage(); a.athr = true; a.spd = Math.min(250, s.cruise); a.alt = 5000; a.ver = 'VS'; a.vsOn = true; a.vs = s.fam === 'dr400' ? 500 : 1500; f.in.thr = 1; }); ck('montée et palier au pilote automatique', L.every(q => id === 'tbm930' && q === 'bip'), L); }
  if (muet) continue;
  { const L = vol(120, (f, a) => { f.placeInAir(0, Y, 5000 * FT, 90, 200); a.engage(); a.athr = true; a.spd = 200; a.alt = 5000; a.ver = 'ALT'; }, (f, a, t) => { if (t > 30) { a.ver = 'VS'; a.vsOn = true; a.vs = 1200; a.alt = 5000; } }); ck('écart à l’altitude affichée', L.includes(id === 'tbm930' ? 'bip' : 'accord'), L); }
  { const L = vol(60, (f, a) => { enFinale(f, a, 600); a.ver = 'VS'; a.vsOn = true; a.vs = -1100; a.app = false; a.alt = 0; const [x, y] = offset(0, Y, 270, 7 * NM); f.x = x; f.y = y; }); ck('sous le plan de descente', L.includes('glideslope'), L); }
  { const L = vol(40, (f, a) => { f.placeInAir(0, Y, 700, 90, 220); a.engage(); a.athr = true; a.spd = 220; a.alt = 700 / FT; }, (f, a, t) => { if (t > 5) sol.h = (t - 5) * 25; }); ck('relief qui monte', L.includes('terrain, terrain'), L); }
  { const L = vol(60, (f, a) => { f.placeInAir(0, Y, 100, 90, s.vy * 1.15); f.gear = f.gearPos = 0; a.engage(); a.athr = true; a.spd = s.vy * 1.15; a.alt = 9000; a.ver = 'VS'; a.vsOn = true; a.vs = 1500; f.in.thr = 1; }, (f, a, t) => { if (t > 6) a.vs = -900; }); ck('perte de hauteur après le décollage', L.includes("don't sink"), L); }
  { const app = { atc: { avions: () => [av] } }, av = { id: 1, x: 0, y: Y, alt: 3050, hdg: 270, gs: 120, vs: 0 }; const L = vol(60, (f, a) => { f.placeInAir(0, Y, 3000, 90, 220); a.engage(); a.alt = 3000 / FT; f.in.thr = .5; av.x = 12000 / scaleAt(Y); }, () => { av.x -= 120 * dt / scaleAt(Y); }, app); ck('avion en face', L.filter(q => q === 'traffic, traffic').length === 1, L); }
  { const app = { atc: { avions: () => [av] } }, av = { id: 1, x: 0, y: Y, alt: 3700, hdg: 270, gs: 120, vs: 0 }; const L = vol(60, (f, a) => { f.placeInAir(0, Y, 3000, 90, 220); a.engage(); a.alt = 3000 / FT; f.in.thr = .5; av.x = 12000 / scaleAt(Y); }, () => { av.x -= 120 * dt / scaleAt(Y); }, app); ck('avion 2 300 ft au-dessus, rien', !L.includes('traffic, traffic'), L); }
  if (ligne || id === 'tbm930') { const L = vol(120, (f, a) => { enFinale(f, a, 550); a.athr = false; f.in.thr = 0; a.app = false; }, f => { f.in.thr = 0; }); ck('vitesse trop faible', L.includes(ligne ? 'speed, speed, speed' : 'airspeed, airspeed'), L); }
}
console.log(bad ? bad + ' écart(s)' : 'Tout est bon.'); process.exit(bad ? 1 : 0);
