// Vol de l'hélicoptère : rotor principal (élément de pale et quantité de mouvement), rotor arrière caréné, turbine régulée, autorotation.
// Repère de l'avion : x à droite, y en haut, z vers l'arrière. Angles en radians. Essai : tests/helico.mjs
import { RAD, DEG, KT, G, clamp, lerp, smooth, wrap180 } from './geo.js';

export const neuf = s => ({ O: 0, vi: 0, a: 0, b: 0, th: 0, ca: 0, cb: 0, tt: 0, P: 0, Pe: 0, tq: 0, ng: 0, t4: 15, vr: 0, T: 0, psi: 0, i: [0, 0, 0, 0], pt: 0, vh: null, cap: null, nr: 1 });
export function enVol(s, atm, tas) { const r = neuf(s), H = s.helico; r.O = H.rpm * Math.PI / 30; r.th = r.i[0] = .15; r.vi = tas > 20 ? 3 : 10; r.Pe = 3e5; r.tt = r.Pe / r.O / H.queue; r.ng = 92; r.t4 = 700; r.vh = tas > 9 ? tas : 0; return r; }

// Vitesse induite moyenne (m/s) : vol d'avancement par Glauert, montée et descente verticales par les essais (Leishman)
export function induite(vh, vn, vt, vi) {
  if (vh < .2) return 0; const x = vn / vh; let ax;
  if (x >= 0) ax = -x / 2 + Math.sqrt(x * x / 4 + 1); else if (x > -2) ax = 1 - 1.125 * x - 1.372 * x * x - 1.718 * x ** 3 - .655 * x ** 4; else ax = -x / 2 - Math.sqrt(x * x / 4 - 1);
  const gl = vh / Math.max(.6, Math.hypot(vt, vn + vi) / vh), k = smooth(.55, 1.25, vt / vh); return lerp(ax * vh * (vt > 0 ? 1 / (1 + .12 * (vt / vh) ** 2) : 1), gl, k);
}

// une étape de calcul ; remplit F et M (repère de l'avion), rend le débit de carburant en kg/s
export function rotor(f, dt, atm, A, F, M, agl) { // A : vitesse par rapport à l'air, repère de l'avion
  const s = f.s, H = s.helico, r = f.rt || (f.rt = neuf(s)), d = f.d, inp = f.in, onG = f.wheels > 0, rho = atm.rho, m = f.mass, S = Math.PI * H.R * H.R, O0 = H.rpm * Math.PI / 30, e = f.eng[0];
  const p = -f.om.z, q = f.om.x, y = -f.om.y, u = -A.z, v = A.x; commandes(f, r, dt, p, q, y, u, v, onG, O0);

  // --- plan du disque : incliné par le pas cyclique, chassé vers l'arrière par la vitesse, en retard sur la cellule
  const O = Math.max(r.O, 1), tip = O * H.R, mu = Math.hypot(u, v) / tip, lam = (r.vn || 0) / tip + r.vi / tip, ch = smooth(.3, .8, r.O / O0), amo = 16 / (H.lock * Math.max(O, 12));
  const re = clamp(mu * (8 / 3 * r.th - 2 * lam), -.2, .2), uu = u / Math.max(1, Math.hypot(u, v)), vv = v / Math.max(1, Math.hypot(u, v)), co = .035 * mu * 4 / 3 * 1.2;
  const at = (r.ca - re * uu + co * vv + amo * q) * ch, bt = (r.cb - re * vv - co * uu - amo * p) * ch, k = Math.min(1, dt / .09); r.a += (clamp(at, -.24, .24) - r.a) * k; r.b += (clamp(bt, -.2, .2) - r.b) * k;
  const ia = r.a + H.mat, nx = Math.sin(r.b), nz = -Math.sin(ia), ny = Math.sqrt(Math.max(.1, 1 - nx * nx - nz * nz)), ux = A.x + H.h[1] * -f.om.z, uz = A.z + H.h[1] * f.om.x; // vitesse du moyeu
  const vn = ux * nx + A.y * ny + uz * nz, vt = Math.sqrt(Math.max(0, ux * ux + A.y * A.y + uz * uz - vn * vn)); r.vn = vn;

  // --- poussée : portance des pales, puis vitesse induite qui suit avec un léger retard
  const ge = 1 / (1 + (H.R / (4 * Math.max(H.h[1] + H.bas, agl + H.h[1]))) ** 2 * 2.1 / (1 + (vt / Math.max(4, r.vi)) ** 2)), mR = vt / tip, sig = H.pales * H.corde / (Math.PI * H.R), vie = r.vi * ge, L = (vn + vie) / tip;
  let CT = sig * H.a / 2 * (r.th / 3 * (1 + 1.5 * mR * mR) - L / 2); const lim = sig * (.155 - .09 * mR), de = Math.max(0, Math.abs(CT) - lim * .82) / sig; if (Math.abs(CT) > lim * .82) CT = Math.sign(CT) * (lim * .82 + lim * .18 * Math.tanh((Math.abs(CT) - lim * .82) / (lim * .18))); r.dec = de; // pales près du décrochage
  let T = CT * rho * S * tip * tip; const vh = Math.sqrt(Math.max(0, T) / (2 * rho * S)), x = vn / Math.max(3, vh); // anneau tourbillonnaire : descente presque verticale et rapide dans son propre souffle
  const va = onG || vh < 4 ? 0 : smooth(-.45, -.8, x) * (1 - smooth(-1.5, -1.9, x)) * (1 - smooth(.5, 1, vt / vh)) * (agl > 4 ? 1 : 0); r.vr += (va - r.vr) * Math.min(1, dt / .7); if (r.vr > .02) { const t = f.time; T *= 1 - r.vr * (.2 + .1 * Math.sin(t * 7.1) + .07 * Math.sin(t * 11.7)); r.a += r.vr * Math.sin(t * 3.1) * .05 * dt * 10; r.b += r.vr * Math.sin(t * 2.3 + 1) * .05 * dt * 10; }
  r.vi += (induite(vh, vn, vt, r.vi) - r.vi) * Math.min(1, dt / .1); r.T = T;
  F.set(T * nx, T * ny, T * nz); M.set(H.h[1] * F.z - H.h[2] * F.y, H.h[2] * F.x - H.h[0] * F.z, H.h[0] * F.y - H.h[1] * F.x); const raid = H.moyeu * (O / O0) ** 2; M.x -= raid * r.a; M.z -= raid * r.b;
  const cd = H.cd + .35 * de * de * 40 + .03 * mR ** 4, H_ = rho * S * tip * tip * sig * cd * mR / 4; if (vt > .5) { F.x -= H_ * ux / vt; F.z -= H_ * uz / vt; }
  const Pi = T * (vn + H.kind * vie), Po = rho * S * tip ** 3 * sig * cd / 8 * (1 + 4.65 * mR * mR);

  // --- cellule : traînée, souffle du rotor sur le fuselage, plan fixe et dérive
  const qd = .5 * rho; F.x -= qd * H.f[1] * v * Math.abs(v); F.y -= qd * H.f[2] * (A.y * Math.abs(A.y)) + qd * 1.1 * vie * vie * (1 - smooth(6, 20, vt)) * ge; F.z += qd * H.f[0] * u * Math.abs(u);
  { const V2 = u * u + v * v, al = clamp(Math.atan2(-A.y + q * H.ph[2], Math.max(4, Math.abs(u))), -.4, .4), Lh = qd * V2 * H.ph[0] * clamp(al * 3.4 + H.ph[1], -1, 1) * Math.sign(u || 1); F.y += Lh; M.x -= Lh * H.ph[2]; } // le plan fixe porte vers le bas en croisière et garde le nez presque à plat
  { const be = clamp(Math.atan2(v - y * H.queue, Math.max(5, Math.abs(u))), -.6, .6), V2 = u * u + v * v, Y = -qd * V2 * H.der[0] * (be * 2.6 + H.der[1] * smooth(12, 45, u)); F.x += Y; M.y += Y * H.queue; }

  // --- rotor arrière : contre le couple ; palonnier à droite, nez à droite
  const kO = (O / O0) ** 2, Tt = r.tt * kO * Math.min(1.1, rho / 1.225); F.x -= Tt; M.y -= Tt * H.queue; M.z += Tt * .1; const Pt = Math.abs(Tt) ** 1.5 / Math.sqrt(4 * rho * .785) * 1.35 + 9000 * (O / O0) ** 3;

  // --- turbine : le régulateur tient les tours ; roue libre si elle s'arrête
  const Pb = Math.max(-4e5, Pi + Po) + Pt + 9000, av = e.on && !e.fail && f.fuel > 0, max = H.P * Math.min(1.04, H.therm * (rho / 1.225) ** .85);
  if (e.dem) { e.dem += dt / (e.dur || 38); e.r = Math.min(1, e.dem); if (e.dem >= 1) { e.on = true; e.dem = 0; } } else if (e.on && f.fuel > 0) e.r = Math.min(1, e.r + dt / 4); else e.r *= Math.exp(-dt / 6);
  const ral = av && onG && f.ral, Oc = O0 * (ral ? .69 : 1), err = (Oc - r.O) / O0; let Pc = av ? clamp(Math.max(0, Pb) * (ral ? .6 : 1) + 2.6e6 * err, 0, r.O < O0 * .9 ? lerp(70e3, max, smooth(.35, .9, r.O / O0)) : max) : e.dem > .35 ? 45e3 * smooth(.35, 1, e.dem) * (r.O < O0 * .66 ? 1 : 0) : 0;
  r.Pe += (Pc - r.Pe) * Math.min(1, dt / (Pc > r.Pe ? .28 : .16)); if (!av && !e.dem) r.Pe *= Math.exp(-dt / .25);
  const fr = f.park && r.O < 18 && !av && !e.dem ? 900 : 0; /* frein rotor */ r.O = clamp(r.O + (r.Pe - Pb) / Math.max(r.O, 6) / H.J * dt - (fr + 14 * (r.O < 25 ? 1 : 0)) / H.J * dt, 0, O0 * 1.25); r.psi = (r.psi + r.O * dt) % (2 * Math.PI);
  const Q = (Pi + Po) / Math.max(O, 6); M.y += clamp(r.Pe > 0 ? Math.min(Q, r.Pe / Math.max(O, 6) * 1.05) : 0, 0, 3e4); r.P = Pb; r.nr = r.O / O0;
  r.tq = r.Pe / H.P * 100 / Math.max(.3, Math.min(1.1, r.O / O0)); { const x = clamp(r.Pe / (H.P * H.therm * (rho / 1.225) ** .85), 0, 1.2), ng = av ? 67 + 35.5 * x ** .55 : e.dem ? 67 * smooth(0, 1, e.dem) : r.ng, t4 = av ? 480 + 450 * x ** .95 : e.dem > .3 ? 720 * smooth(.3, .45, e.dem) * (1 - .35 * smooth(.5, 1, e.dem)) : 15; r.ng += (ng - r.ng) * Math.min(1, dt / .5); if (!av && !e.dem) r.ng *= Math.exp(-dt / 7); r.t4 += (t4 - r.t4) * Math.min(1, dt / (t4 > r.t4 ? 1 : 9)); }
  e.n = clamp(r.Pe / H.P, 0, 1.05); e.T = 0; f.stall = 0; f.stalled = false; f.g = F.y / (m * G); r.vt = vt; if (r.O > O0 * 430 / 386 * 1.06 && !onG) f.crash('Survitesse du rotor : plus de 455 tours par minute'); if (!onG && r.O < O0 * .62) f.crash('Le rotor a trop ralenti : il ne porte plus');
  return av ? (H.sfc * Math.max(r.Pe, H.P * .28) / 3.6e9 + .0105) : 0;
}

// Commandes : directes sans aide ; avec l'aide, le manche donne l'assiette, la manette la vitesse verticale, et le manche lâché tient le stationnaire ou la vitesse
function commandes(f, r, dt, p, q, y, u, v, onG, O0) {
  const s = f.s, H = s.helico, d = f.d, inp = f.in, e = f.eng[0], L = inp.thr, b = d.bank * RAD, pi = d.pitch * RAD, av = e.on && !e.fail && f.fuel > 0, I = r.i, sl = (k, c, w) => { const z = clamp(c - r[k], -w * dt, w * dt); r[k] += z; };
  const h = d.hdg * RAD, vf = f.vel.x * Math.sin(h) - f.vel.z * Math.cos(h), vl = f.vel.x * Math.cos(h) + f.vel.z * Math.sin(h), vz = f.vel.y, ra = Math.max(0, d.ra ?? 0), brut = lerp(H.pas[0], H.pas[1], L);
  // --- pas collectif
  let th = brut;
  if (f.assist) {
    if (r.O < O0 * .9 && av || onG && L < .56) { th = H.pas[0]; I[0] = onG ? H.pas[0] + .028 : r.th; }
    else if (!av && !onG && ra > 11) { th = clamp(r.th + ((r.O / O0 - 1.035) * .55 + (r.dO || 0) * .5) * dt * 3, H.pas[0], H.pas[1] * .8); I[0] = r.th; } // turbine arrêtée : baisser le pas garde les tours
    else {
      const z = L - .5, w = Math.abs(z) < .055 ? 0 : (Math.abs(z) - .055) / .445 * Math.sign(z); let vc = w > 0 ? w * 8.5 : w * 7.5; if (!av) vc = -Math.max(.5, ra * .33); if (vc < 0) vc = Math.max(vc, -(.55 + ra * .32)); // près du sol, la descente ralentit toute seule
      if (vc < -2.2 && Math.hypot(vf, vl) < 9) vc = -2.2; /* évite l'anneau tourbillonnaire */ if (w === 0 && !onG && av) { r.alt = r.alt ?? f.pos.y; vc = clamp((r.alt - f.pos.y) * .7, -1.5, 1.5); } else r.alt = null;
      const er = vc - vz, bas = av && r.nr < .985, lim = (r.tq > 98 || bas || r.dec > .006) && er > 0 ? 0 : 1; I[0] = clamp(I[0] + er * .035 * dt * lim - (r.tq > 101 ? .03 * dt : 0) - (bas ? clamp((.985 - r.nr) * 2, 0, .12) * dt : 0), H.pas[0], H.pas[1]); th = I[0] + er * .016 * lim - (bas ? clamp((.985 - r.nr) * .6, 0, .05) : 0); if (onG && L >= .56) I[0] += .02 * dt;
    }
    th = clamp(th, H.pas[0], H.pas[1]);
  } else I[0] = r.th;
  r.dO = ((r.O - (r.O_ ?? r.O)) / O0 / dt) * .1 + (r.dO || 0) * .9; r.O_ = r.O; sl('th', th, .22);
  // --- pas cyclique et rotor arrière
  let ca, cb, ct; const Qe = r.Pe / Math.max(r.O, 8) / H.queue, rapide = smooth(9, 18, Math.hypot(u, v));
  if (f.assist && !onG || f.law && !onG) {
    const ne = Math.abs(inp.pitch) < .05, nr = Math.abs(inp.roll) < .05, va = Math.abs(u) > 14 ? u : vf; let pc, bc;
    if (ne) { if (r.vh === null) r.vh = va > 9 ? va : 0; if (r.arret) { r.vh = 0; if (Math.abs(va) < 1) r.arret = 0; } else if (r.vh === 0 && va > 12) r.vh = va; const ev = clamp(r.vh - va, -7, 7); I[1] = clamp(I[1] - ev * .0032 * dt * (1 + (r.vh ? 0 : 1)), -.16, .12); r.du = (r.du || 0) * .94 + (va - (r.va_ ?? va)) / dt * .06; pc = I[1] + clamp(-ev * .028 + r.du * .035, -.22, .22); } else { r.vh = null; r.arret = 0; pc = I[1] + inp.pitch * .36; }
    r.va_ = va; if (nr) { const k = 1 - rapide; r.dv = (r.dv || 0) * .94 + (vl - (r.vl_ ?? vl)) / dt * .06; I[2] = clamp(I[2] - vl * .006 * dt * k, -.09, .09); bc = (I[2] + clamp(-vl * .045 - r.dv * .03, -.22, .22)) * k; if (rapide > .5 && Math.abs(b) < .06 && Math.abs(inp.yaw) < .05) { r.route = r.route ?? d.hdg; bc += clamp(-v * .02, -.1, .1); } else r.route = null; } else { r.route = null; bc = inp.roll * lerp(.3, .6, rapide); } r.vl_ = vl;
    if (!av && ne && ra > 30) { const ev = clamp(33.5 - u, -8, 8); pc = clamp(-ev * .03 + (r.du || 0) * .03, -.2, .2); I[1] = 0; r.vh = 33; } // autorotation : 65 nœuds
    else if (!av && ne && ra <= 30) { const ar = smooth(30, 9, ra); pc = lerp(pc, ra > 3.5 ? .24 * smooth(4, 16, u) : .03, ar); } // arrondi
    let qc = clamp((pc - pi) * 2.2, -.5, .5), pcmd = clamp((bc - b) * 2.6, -.9, .9); if (f.law && f.law.q !== undefined) qc = f.law.q; if (f.law && f.law.p !== undefined) pcmd = f.law.p;
    qc += rapide * G * Math.tan(b) * Math.sin(b) / Math.max(15, u);
    r.ix = clamp((r.ix || 0) + (qc - q) * .22 * dt, -.14, .14); r.iy = clamp((r.iy || 0) + (pcmd - p) * .12 * dt, -.1, .1); ca = -(r.ix + (qc - q) * .16); cb = r.iy + (pcmd - p) * .07;
    let yc; if (Math.abs(inp.yaw) > .05) { yc = inp.yaw * lerp(.8, .25, rapide); r.cap = null; } else { if (r.cap === null || rapide > .5) r.cap = d.hdg; yc = (1 - rapide) * clamp(wrap180(r.cap - d.hdg) * RAD * 1.4, -.5, .5); } yc += rapide * G * Math.tan(b) / Math.max(15, u); if (r.route != null) yc += clamp(wrap180(r.route - d.hdg) * RAD, -.1, .1); const gl = r.route != null ? 0 : rapide * v;
    r.iz = clamp((r.iz || 0) + ((yc - y) * 900 + gl * 40) * dt, -1800, 1800); ct = Qe + r.iz + (yc - y) * 2600 + gl * 45;
  } else {
    r.vh = null; r.cap = null; r.alt = onG ? null : r.alt; const k = onG && f.assist ? .35 : 1; ca = -inp.pitch * .17 * k - (f.trim || 0) * .1 + (f.assist ? q * .1 : 0) + (onG && f.assist ? -H.mat : 0); cb = inp.roll * .095 * k - (f.assist ? p * .05 : 0); ct = Qe * (f.assist || onG ? .96 : .9) + inp.yaw * (onG && f.assist ? 700 : 2600) - y * (f.assist ? 2200 : 700); r.ix = r.iy = r.iz = 0; I[1] = lerp(I[1], .03, Math.min(1, dt)); I[2] = .03;
  }
  sl('ca', clamp(ca, -.17, .22), 1.4); sl('cb', clamp(cb, -.12, .12), 1.2); sl('tt', clamp(ct, -2200, 4600), 9000); f.sf.e = clamp(-r.ca / .18, -1, 1); f.sf.a = clamp(r.cb / .1, -1, 1); f.sf.r = clamp((r.tt - 900) / 2800, -1, 1); f.sf.c = (r.th - H.pas[0]) / (H.pas[1] - H.pas[0]);
}
