// Sensations de pilotage comparées à des essais en vol publiés : node tests/maniement.mjs [avion]   (sources : docs/AVIONS.md, « Pilotage »)
import { Flight } from '../js/physics.js'; import { PLANES } from '../js/planes.js'; import { KT, FT, latToY } from '../js/geo.js';
const Y = latToY(48), dt = 1 / 60, un = process.argv[2]; let mal = 0;
const monde = (o = {}) => ({ height: () => 0, normal: (x, y, n) => n.set(0, 1, 0), windAt: (h, n) => n.set(o.x || 0, 0, o.z || 0), turb: 0, dT: 0, qnh: 1013.25 });
const ok = (n, v, a, b, u = '') => { const q = v >= a && v <= b; if (!q) mal++; console.log(q ? '  ok ' : '  NON', n, v.toFixed(2), u, `[${a}..${b}]`); };
const air = (id, m, h, v, flap = 0, gear = 0, g = 0) => { const s = PLANES[id], f = new Flight(s, monde()); f.fuel = Math.min(s.fuel, Math.max(s.fuel * .1, m - s.empty - s.payload)); f.payload = m - s.empty - f.fuel; f.placeInAir(0, Y, h * FT, 90, v, g, flap, gear); return f; };
const sol = (id, m, flap, o) => { const s = PLANES[id], f = new Flight(s, monde(o)); f.fuel = Math.min(s.fuel, Math.max(s.fuel * .1, m - s.empty - s.payload)); f.payload = m - s.empty - f.fuel; f.placeOnGround(0, Y, 90); f.flap = f.flapPos = f.lastFlap = flap; for (let t = 0; t < 2; t += dt) f.step(dt); f.park = false; return f; };
const dist = f => f.x * Math.cos(48 * Math.PI / 180); // mètres vers l'est
const freine = (id, m, v, flap, rev) => { const f = sol(id, m, flap), s = f.s; f.vel.x = v * KT; f.derive(); f.in.brake = 1; if (s.spoilCD) f.spoil = 1; const x0 = dist(f); for (let t = 0; t < 60 && f.d.gs > .5; t += dt) f.step(dt); return dist(f) - x0; };
const decolle = (id, m, flap, vr) => { const f = sol(id, m, flap); const x0 = dist(f); f.in.thr = 1; if (f.s.supersonic) f.ab = 1; let r = 0, tr = 0; for (let t = 0; t < 90; t += dt) { if (!tr && f.d.cas > vr) tr = t; if (tr) f.in.pitch = f.d.pitch < 9 ? .45 : 0; f.step(dt); if (!r && f.d.ra > .3) r = dist(f) - x0; if (f.d.ra > 15.2) return { r, d: dist(f) - x0, tr }; if (f.crashed) return { r: 9e9, d: 9e9, tr }; } return { r: 9e9, d: 9e9, tr }; };
const T = {
  rafale() {
    { const f = air('rafale', 15000, 1500, 125, 1, 1, -3); ok("incidence d'approche à 125 kt, 15 t", f.d.alpha, 15, 17.5, '°'); }
    for (const v of [350, 450]) { const f = air('rafale', 14000, 8000, v); f.in.roll = 1; let m = 0; for (let t = 0; t < 1.5; t += dt) { f.step(dt); m = Math.abs(f.om.z) * 57.3; } ok(`roulis à ${v} kt`, m, 255, 285, '°/s'); }
    { const f = air('rafale', 12400, 5000, 200); f.in.thr = 1; f.ab = 1; let t = 0, a = 0; { const g = air('rafale', 12400, 5000, 200); g.eng.forEach(e => e.n = 0); g.in.thr = 1; g.ab = 1; let q = 0; while (q < 9 && g.ab < .99) { g.step(dt); q += dt; } ok('du ralenti à la pleine postcombustion', q, 3.4, 4.6, 's'); } f.eng.forEach(e => e.n = 1); f.abR = 1; for (; t < 60 && f.d.cas < 500; t += dt) { f.in.pitch = Math.max(-1, Math.min(1, -f.d.vs * .03)); f.step(dt); if (f.d.cas < 205) a = t; } ok('accélération de 200 à 500 kt à 5 000 ft', 295 / (t - a), 20, 34, 'kt/s'); }
    { const q = decolle('rafale', 16100, 0, 125); ok('125 kt après le lâcher des freins, 16,1 t', q.tr, 7.5, 10, 's'); }
    ok('freinage maximal depuis 125 kt, 14 t', freine('rafale', 14000, 125, 1), 400, 560, 'm');
  },
  tbm930() {
    const q = decolle('tbm930', 3354, 1, 85); ok('décollage, passage des 15 m', q.d, 640, 830, 'm'); console.log('     roulage', q.r.toFixed(0), 'm'); console.log('     freinage maximal depuis 75 kt', freine('tbm930', 3200, 75, 2).toFixed(0), 'm');
  },
  dr400() { { const f = air('dr400', 850, 2000, 115); f.in.roll = 1; let m = 0; for (let t = 0; t < 1.5; t += dt) { f.step(dt); m = Math.abs(f.om.z) * 57.3; } ok('roulis à 115 kt', m, 40, 50, '°/s'); } { const f = air('dr400', 850, 2000, 115); f.in.pitch = 1; let g = 0; for (let t = 0; t < 1; t += dt) { f.step(dt); g = Math.max(g, f.gLoad); } ok('manche au ventre à 115 kt', g, 2.8, 4.2, 'g'); }
    const q = decolle('dr400', 900, 1, 55); ok('décollage, roulage (manuel : 235 à 255)', q.r, 215, 290, 'm'); ok('décollage, passage des 15 m (manuel : 535)', q.d, 450, 620, 'm'); console.log('     freinage maximal depuis 50 kt', freine('dr400', 900, 50, 2).toFixed(0), 'm'); },
  dr500() { { const f = air('dr500', 1050, 2000, 115); f.in.roll = 1; let m = 0; for (let t = 0; t < 1.5; t += dt) { f.step(dt); m = Math.abs(f.om.z) * 57.3; } ok('roulis à 115 kt', m, 40, 50, '°/s'); } { const f = air('dr500', 1050, 2000, 115); f.in.pitch = 1; let g = 0; for (let t = 0; t < 1; t += dt) { f.step(dt); g = Math.max(g, f.gLoad); } ok('manche au ventre à 115 kt', g, 2.8, 4.2, 'g'); }
    const q = decolle('dr500', 1150, 1, 60); ok('décollage, roulage (manuel : 240)', q.r, 205, 270, 'm'); ok('décollage, passage des 15 m (manuel : 460)', q.d, 400, 530, 'm'); ok('roulage à l\'atterrissage depuis 55 kt (manuel : 210)', freine('dr500', 1150, 55, 2), 130, 230, 'm'); },
};
const helice = id => { // palonnier à fond, plein gaz contre ralenti, à 15 kt : le souffle doit rendre la dérive bien plus efficace
  const C = [0, 1].map(g => { const f = sol(id, PLANES[id].empty + 300, 1); f.in.thr = g; for (let t = 0; t < 1; t += dt) f.step(dt); f.vel.set(0, 0, 0); f.vel.x = 15 * KT; f.gearPos = 0; const fix = f.s.fixedGear; f.s = { ...f.s, fixedGear: false }; f.pos.y += 5; const y = s => { f.om.set(0, 0, 0); f.sf.r = s; f.in.yaw = s; f.sub(1 / 240); return f.om.y * 240; }; f.assist = false; const p0 = y(1), m0 = y(-1); return Math.abs(p0 - m0) / 2; }); console.log('     lacet au palonnier à 15 kt : ralenti', C[0].toFixed(3), 'plein gaz', C[1].toFixed(3), 'rad/s²'); ok('gain dû au souffle', C[1] / C[0], 3, 40);
};
const airbus = id => { // arrondi : sans toucher au manche depuis 100 ft sur 3°, le nez doit baisser un peu et l'avion se poser durement
  const s = PLANES[id], f = air(id, id === 'a320' ? 62000 : 190000, 200, s.vref + 5, s.flaps.length - 1, 1, -3); let p50 = null, pf = 0; for (let t = 0; t < 40 && !f.wheels; t += dt) { f.in.thr = Math.max(0, Math.min(1, f.in.thr + ((s.vref + 5 - f.d.cas) * .02 - (f.d.dV || 0) * .05) * dt)); f.step(dt); if (p50 === null && f.d.ra < 50 * FT) p50 = f.d.pitch; pf = f.d.pitch; } console.log('     toucher sans arrondi', (f.touch.sink / FT * 60).toFixed(0), 'ft/min, assiette à 50 ft', p50.toFixed(1), 'au toucher', pf.toFixed(1)); ok('baisse du nez sans action', p50 - pf, .3, 1.5, '°');
};
for (const id of un ? [un] : Object.keys(PLANES).filter(k => !PLANES[k].planeur && !PLANES[k].helico)) { console.log(PLANES[id].name); T[id] && T[id](); if (PLANES[id].fam === 'dr400' || id === 'tbm930') helice(id); if (id === 'a320' || id === 'a350') airbus(id); }
process.exit(mal ? 1 : 0);
