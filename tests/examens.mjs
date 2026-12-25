// Atterrissages d'examen à la main, avec un pilote simulé (0,2 s de réaction) : node tests/examens.mjs [avion] [détail]
import { Flight } from '../js/physics.js';
import { Autopilot } from '../js/autopilot.js';
import { PLANES } from '../js/planes.js';
import { WX } from '../js/content.js';
import { LIC } from '../js/carriere.js';
import { KT, FT, NM, RAD, latToY, offset, clamp } from '../js/geo.js';
import { pilote } from './pilote-main.mjs';
const dt = 1 / 60, only = process.argv[2], log = process.argv[3]; let bad = 0;
function vol(id, { biais = 0, vent, k = 0 } = {}) {
  const s = PLANES[id], L = LIC[id].p, w = WX[L.wx], [dir, kt] = vent || L.wind || [90, w.w[1]], hdg = 90, d0 = (L.wind ? 90 + 80 : dir) * RAD; let T = k * 7;
  const W = { height: () => 0, normal: (x, y, o) => o.set(0, 1, 0), windAt: (h, o) => { const v = (kt * clamp(Math.log(Math.max(2, h) / .1) / Math.log(100), .25, 1.45) + (w.gust || 0) * Math.max(0, Math.sin(T * .35) * Math.sin(T * .13))) * KT; return o.set(-Math.sin(d0) * v, 0, Math.cos(d0) * v); }, turb: w.turb, dT: w.dT, qnh: w.qnh };
  const f = new Flight(s, W), th = [0, latToY(45)], [x, y] = offset(th[0], th[1], hdg + 180, 4 * NM); f.placeInAir(x, y, (4 * NM + 300) * Math.tan(3 * RAD), hdg, s.vref + 8, -3, s.flaps.length - 1, 1); f.armed = !!s.autobrake; if (L.panne) Object.assign(f.eng[0], { on: false, fail: true, n: 0, r: 0 });
  const a = new Autopilot(f); a.on = true; a.athr = true; a.spd = s.vref + 5; a.alt = f.d.alt / FT; a.ver = 'ALT'; a.hdg = hdg; a.ils = { x: th[0], y: th[1], hdg, elev: 0, len: 3000 }; a.app = true;
  const P = pilote(f, a, biais); let n = 0, max = 0;
  for (; T < k * 7 + 260 && !f.crashed; T += dt) {
    if (!P.main) a.update(dt); P.pas(dt, f.in); if (P.main && a.athr) a.update(dt); if (P.gaz0) f.in.thr = 0; const d = f.d;
    if (log && d.ra < 16 && !f.onGround && n++ % 12 === 0) console.log(`   ra ${d.ra.toFixed(1)} vs ${(d.vs / FT * 60).toFixed(0)} kt ${d.cas.toFixed(0)} as ${d.pitch.toFixed(1)} manche ${f.in.pitch.toFixed(2)} gouv ${f.sf.e.toFixed(2)} xt ${a.dev().xt.toFixed(1)}`);
    f.step(dt); if (f.touch && !f.touch.vu) { const dv = a.dev(); f.touch.vu = 1; max++; if (max === 1) f.T1 = { ...f.touch, dist: -dv.along, xt: dv.xt, live: f.touch }; else f.T1.sink = Math.max(f.T1.sink, f.touch.sink); } if (f.onGround && d.gs < 3) break;
  }
  const t = f.T1; if (f.crashed || !t) return { cr: f.crashed || 'pas de toucher' }; const fpm = t.sink / FT * 60, sc = Math.round(clamp(100 - clamp((fpm - (s.fbw ? 240 : 180)) * .09, 0, 45) - clamp((t.live.g - 1.4) * 20, 0, 15) - (max - 1) * 7 - clamp((Math.abs(t.xt) - 3) * 2.2, 0, 22) - clamp((Math.abs(t.dist - 380) - 200) * .03, 0, 18), 0, 100)); // même barème que main.js
  return { sc, fpm: Math.round(fpm), g: +t.live.g.toFixed(2), b: max - 1, xt: +t.xt.toFixed(1), dist: Math.round(t.dist), cas: Math.round(t.cas) };
}
for (const id of Object.keys(LIC)) { if (only && only !== id) continue; const R = [...Array(12).keys()].map(k => vol(id, { k, biais: log ? 0 : [0, 0, 1, -1, 2, 0][k % 6] })), ok = R.filter(r => r.sc >= LIC[id].min).length; if (ok < 8) bad++; console.log(`${ok >= 8 ? 'ok ' : 'NON'} ${id} : ${ok} réussis sur 12, minimum ${LIC[id].min}`); R.forEach(r => console.log('    ' + (r.cr || `${r.sc} points, ${r.fpm} ft/min, ${r.g} g, axe ${r.xt} m, seuil ${r.dist} m`))); if (log) break; }
process.exit(bad ? 1 : 0);
