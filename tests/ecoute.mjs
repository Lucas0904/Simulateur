// Propagation du son au sol : retard, effet Doppler, avion supersonique. node tests/ecoute.mjs
import * as THREE from '../vendor/three.module.min.js'; import { Ecoute, SON } from '../js/ecoute.js';
let mal = 0; const ok = (n, v, a, b) => { const q = v >= a && v <= b; if (!q) mal++; console.log(q ? 'ok ' : 'NON', n, typeof v === 'number' ? v.toFixed(2) : v, `[${a}..${b}]`); };
const vol = (V, h, cote) => { // passage en ligne droite vers l'est au-dessus de y = 0 ; oreille au sol à « cote » m
  const O = new Ecoute(), f = { x: 0, y: 0, pos: { y: h }, vel: new THREE.Vector3(V, 0, 0), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2), eng: [{ on: true, n: 0, r: 1 }], ab: 0, fuel: 9, d: { gs: V, mach: V / SON } }, R = [];
  for (let t = 0; t < 30; t += 1 / 60) { f.x = V * (t - 15); f.eng[0].n = t > 15 ? 1 : 0; O.note(f, t); const c = new THREE.Vector3(-f.x, 2, cote); R.push({ t: t - 15, L: O.retard(f, c, t) }); } return R;
};
{ const R = vol(80, 100, 200), D0 = Math.hypot(200, 98), g = R.find(q => q.L && q.L.eng[0].n > .5); ok('retard du régime au plus près (s)', g.t, D0 / SON - .08, D0 / SON + .08); ok('Doppler loin devant', R[60 * 5].L.dop, 1.25, 1.31); ok('Doppler loin derrière', R[60 * 25].L.dop, .8, .84); ok("arrière de l'avion après le passage", R[60 * 25].L.back, .9, 1); ok('avant au début', R[60 * 5].L.back, 0, .1); }
{ const R = vol(450, 1000, 0), a = R.filter(q => q.t > -8 && !q.L), d = R.find(q => q.t > -8 && q.L), T = 1000 / SON * Math.sqrt(1 - (SON / 450) ** 2); ok('silence avant le cône (nombre de points)', a.length, 300, 900); ok('arrivée du bang après la verticale (s)', d.t, T - .12, T + .12); }
process.exit(mal ? 1 : 0);
