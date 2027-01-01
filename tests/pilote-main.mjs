// Pilote simulé qui reprend la main à 60 m et se pose au manche : vise le plan, arrondit, garde l'axe, avec 0,2 s de réaction.
// Sert à tests/examens.mjs et, chargé dans la page, aux vols complets.
import { KT, wrap180, clamp } from '../js/geo.js';
const ARR = { atr72: 12, dhc6: 5, cl415: 7, b737: 15, b777: 14, a380: 15, tbm930: 7, falcon8x: 9, a320: 14, a350: 14, dr400: 4, dr500: 4, rafale: 9 }; // début d'arrondi en mètres
export function pilote(f, a, biais = 0) {
  const s = f.s, hf = ARR[s.id] + biais, V0 = s.vref * KT, F = []; let I = 0, R = 0, A = 0, v0 = 0, tr = 0; const c0 = { p: 0, r: 0, y: 0 }, u = { p: 0, r: 0 };
  return { main: 0, gaz0: 0, pas(dt, o) {
    const d = f.d, dv = a.dev(), hdg = a.ils.hdg; if (!this.main) { if (d.ra > 60) return; this.main = 1; a.off(); v0 = d.vs; }
    const g = f.onGround, fl = d.ra < hf, vt = fl ? -Math.max(.6, V0 * .052 * d.ra / hf) : -d.gs * .0524 + (dv.slope - dv.h) * .12, e = vt - d.vs; A += ((d.vs - v0) / dt - A) * dt * 3; v0 = d.vs;
    if (!g) I = s.fbw && d.agl > 3 ? 0 : clamp(I + e * dt * .06, -.25, .4); // écart de vario, amorti par l'accélération ressentie
    const trk = hdg - clamp(dv.xt * .25, -6, 6), ro = clamp((clamp(wrap180(trk - d.trk) * 1.5, -12, 12) - d.bank) * (s.supersonic ? .008 : .035), -.4, .4), y = g ? clamp((wrap180(hdg - d.hdg) - clamp(dv.xt * .4, -5, 5)) * .09, -.7, .7) : fl && d.ra < 4 ? clamp(wrap180(hdg - d.hdg) * .09, -.7, .7) : 0;
    F.push({ p: g ? 0 : clamp(f.arr0 != null ? (R += e * dt * .22) + e * .14 - A * .05 : s.fbw ? e * (fl ? .12 : .055) - A * (fl ? .05 : .03) + I : e * .1 - A * .05 + I, -.5, .6), r: g ? 0 : ro, y }); tr += dt; let c = c0; if (tr > .2) c = F.shift();
    u.p += clamp(c.p - u.p, -3 * dt, 3 * dt); u.r += clamp(c.r - u.r, -3 * dt, 3 * dt); o.pitch = u.p; o.roll = u.r; o.yaw = c.y; o.brake = g ? .4 : 0; if (d.ra < hf * .7 || g) { a.athr = false; this.gaz0 = 1; }
  } };
}
