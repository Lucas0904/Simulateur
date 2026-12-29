// Plafonnier des Airbus : chaque bouton relié existe dans systemes.js, et les voyants suivent les circuits. node tests/plafonnier.mjs
import { PANNEAUX } from '../js/plafonnier.js'; import { DEF, Systemes } from '../js/systemes.js'; import { PLANES } from '../js/planes.js';
let mal = 0; const ok = (n, v) => { console.log(v ? 'ok ' : 'NON', n); if (!v) { mal++; process.exitCode = 1; } };
for (const id of ['a320', 'a350']) {
  const s = PLANES[id], S = new Systemes(), f = { s, eng: s.engines.map(() => ({ on: true, r: 1, n: .3 })), onGround: true, d: { gs: 0, cas: 0, alt: 0 }, in: { thr: 0 }, fuel: s.fuel * .4, pn: [] }, B = PANNEAUX[id].flatMap(p => p.b), Z = PANNEAUX[id].flatMap(p => p.z || []), cles = DEF[id].cmd.map(c => c[0]);
  const lu = () => { const L = {}; for (const b of B) if (b[6]) { const e = b[6](f.sys, f.sys.sw, f); if (e[0]) L[b[0] + ' ' + b[4][0]] = 1; if (e[1]) L[b[0] + ' ' + b[5][0]] = 1; } return Object.keys(L).sort().join(', '); };
  const L = [...B, ...Z].map(b => b[0]).filter(a => /^sys:/.test(a || '')).map(a => a.slice(4)); ok(`${id} : commandes connues`, L.every(k => cles.includes(k))); ok(`${id} : toutes les commandes ont un bouton (${cles.filter(k => !L.includes(k)) || ''})`, cles.every(k => L.includes(k)));
  S.raz(f, 0); ok(`${id} : tout éteint en vol normal`, lu() === ''); f.eng.forEach(e => { e.on = false; e.r = 0; }); S.raz(f, 2); f.sys.sw.bat = 1; f.sys.niv = 1; f.sys.extOk = 1; const a = lu(); ok(`${id} : batteries seules : ${a}`, /sys:gen FAULT/.test(a) && /sys:ext AVAIL/.test(a) && /sys:pg OFF/.test(a) && /sys:irs OFF/.test(a) && !/sys:bat/.test(a));
  f.sys.sw.ext = 1; f.sys.sw.apum = 1; f.sys.apu = 1; f.sys.sw.abl = 1; f.sys.sw.xf = 1; const b = lu(); ok(`${id} : prise de parc et APU : ${b}`, /sys:ext ON/.test(b) && !/ext AVAIL/.test(b) && /apus AVAIL/.test(b) && /apum ON/.test(b) && /abl ON/.test(b) && /xf OPEN/.test(b));
}
console.log(mal ? mal + ' défauts' : 'tout va bien');
