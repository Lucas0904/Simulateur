// Écrans ECAM de l'A380 : quatre moteurs, seize roues freinées. Les écrans de pilotage et de navigation
// sont ceux des Airbus (js/instruments.js) ; la page moteurs montre la poussée THR, propre à cet avion.
import { clamp, lerp, FT } from './geo.js';
import { F, T, Ln, Bx, Pg, G, CY, AM, RD, WH, nd, airbusPFD, airbusSD, pageSD, piedSD, alertes, regimes, horsBord, port } from './instruments.js';
const AR = 'Arial, Helvetica, sans-serif', GD = '#8f979d', FD = '#59626b';
const col = i => 68 + i * 104 + (i > 1 ? 64 : 0); // deux moteurs à gauche, les libellés au milieu, deux à droite
const M4 = [0, 1, 2, 3];
const cadran = (c, x, y, r, v, rouge, lim) => { // arc de 210°, aiguille, limite de poussée et zone rouge
  const a0 = Math.PI * .83, a1 = Math.PI * 1.92, A = q => lerp(a0, a1, clamp(q, 0, 1.06)), arc = (a, b, k, l) => { c.strokeStyle = k; c.lineWidth = l; c.beginPath(); c.arc(x, y, r, a, b); c.stroke(); };
  arc(a0, A(rouge), WH, 2.5); if (rouge < 1) arc(A(rouge), a1, RD, 5); const a = A(v), p = (q, l) => [x + Math.cos(q) * l, y + Math.sin(q) * l]; if (lim) { const b = A(lim), [X, Y] = p(b, r + 7); c.strokeStyle = CY; c.lineWidth = 2.5; c.beginPath(); c.arc(X, Y, 4.5, 0, 7); c.stroke(); }
  Ln(c, [...p(a, r * .25), ...p(a, r + 5)], v > rouge ? RD : G, 4.5);
};
export function ewd380(c, w, h, S) {
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h); const k = w / 512, H = h / k, f = S.f, E = M4.map(i => regimes(S, i)); c.save(); c.scale(k, k);
  const on = i => f.eng[i].on && f.fuel > 0, thr = i => on(i) ? clamp(f.eng[i].n * 100, 0, 104) : 0, lim = S.onG || S.ra < 1500 ? f.in.thr > .97 ? ['TOGA', 100] : ['FLEX', 92] : S.ap.ver === 'TOGA' ? ['TOGA', 100] : ['CLB', S.alt < 20000 ? 86 : 90];
  F(c, 19, 700, AR); T(c, f.reverse ? 'REV' : lim[0], 410, 18, CY); F(c, 21, 700, AR); if (!f.reverse) { T(c, lim[1].toFixed(1), 478, 18, G, 'right'); F(c, 16, 700, AR); T(c, '%', 490, 18, CY); } if (S.ap.athr) { F(c, 17, 700, AR); T(c, 'A/THR', 50, 18, WH); }
  M4.forEach(i => { const x = col(i), e = E[i], feu = (f.pn || []).some(q => q.id === 'feu' && q.k === i && !q.fini); cadran(c, x, 96, 42, thr(i) / 104, .97, lim[1] / 104); Bx(c, x - 8, 98, 54, 26, '#000', FD, 1.5); F(c, 20, 700, AR); T(c, on(i) ? thr(i).toFixed(1) : 'XX', x + 43, 112, on(i) ? G : AM, 'right'); if (f.reverse) { F(c, 18, 700, AR); T(c, 'REV', x, 82, G); } if (feu) { F(c, 20, 800, AR); T(c, 'FIRE', x, 72, RD); }
    F(c, 22, 700, AR); T(c, e.n1.toFixed(1), x + 30, 168, G, 'right'); cadran(c, x, 236, 34, e.egt / 1060, .9); F(c, 20, 700, AR); T(c, Math.round(e.egt), x + 24, 244, e.egt > 950 ? RD : G, 'right'); F(c, 13, 700, AR); T(c, i + 1, x, 268, GD); });
  for (const [a, b, y] of [['THR', '%', 96], ['N1', '%', 162], ['EGT', '°C', 226]]) { F(c, 18, 700, AR); T(c, a, 256, y, WH); F(c, 15, 700, AR); T(c, b, 256, y + 19, CY); }
  Ln(c, [12, 290, 500, 290], FD, 2); F(c, 18, 700, AR); T(c, 'FOB', 20, 314, WH, 'left'); F(c, 23, 700, AR); T(c, (Math.round(f.fuel / 20) * 20).toLocaleString('en-US').replace(/,/g, ' '), 166, 314, f.fuel < 9000 ? AM : G, 'right'); F(c, 16, 700, AR); T(c, 'KG', 174, 314, CY, 'left'); T(c, 'FF', 300, 314, WH, 'left'); F(c, 21, 700, AR); T(c, Math.round(E.reduce((a, e) => a + (e.ff || 0), 0) / 20) * 20, 420, 314, G, 'right'); F(c, 15, 700, AR); T(c, 'KG/H', 428, 314, CY, 'left');
  Ln(c, [12, 338, 500, 338], WH, 2); const L = alertes(S); F(c, 21, 700, AR); L.slice(0, Math.floor((H - 356) / 29)).forEach(([t, q], i) => T(c, t, 22, 362 + i * 29, q, 'left')); if (!L.length) { T(c, S.onG ? 'NW STRG AVAIL' : 'NORMAL', 22, 362, G, 'left'); } c.restore();
}
ewd380.ms = 110;
function sd(c, w, h, S) {
  const pg = pageSD(S); if (!/^(ENGINE|CRUISE|WHEEL)$/.test(pg)) return airbusSD(c, w, h, S);
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h); const k = h / 512, W = w / k, f = S.f, m = W / 2; c.save(); c.scale(k, k); F(c, 22, 600); T(c, pg, m, 20, WH); const l = c.measureText(pg).width / 2; Ln(c, [m - l, 33, m + l, 33], WH, 2);
  if (pg === 'WHEEL') { // train de voilure : deux bogies de quatre roues ; train de fuselage : deux bogies de six, l'essieu arrière sans frein
    const g = f.gearPos, chaud = S.brkT || 40, sol = S.onG, pos = (x, y) => { if (g > .98) Pg(c, [x - 11, y, x + 11, y, x, y + 18], G); else if (g > .02) Pg(c, [x - 11, y, x + 11, y, x, y + 18], null, RD, 2.5); else Ln(c, [x - 10, y + 9, x + 10, y + 9], WH, 2.5); };
    F(c, 15, 600); T(c, `AUTO BRK ${['OFF', 'LO', 'MED', 'HI'][S.ab || 0]}`, 86, 58, S.ab ? G : GD); T(c, 'NORM BRK', W - 70, 58, f.hyd && f.hyd.frein === 0 ? AM : G); pos(m, 46); Bx(c, m - 16, 72, 11, 26, null, GD, 2, 3); Bx(c, m + 5, 72, 11, 26, null, GD, 2, 3); if (sol) T(c, 'N/W STEER', m, 114, f.eng.some(e => e.on) ? G : AM); if (g > .02 && g < .98) T(c, 'L/G CTL', m, 134, AM);
    let no = 0; const roue = (x, y, fr) => { const n = ++no, t = Math.round((chaud + [0, 12, 7, -5, 9, 3][n % 6] * Math.min(1, (chaud - 40) / 60)) / 5) * 5; Bx(c, x - 21, y - 15, 42, 30, null, fr ? t > 300 ? AM : GD : '#4d555b', 2, 5); if (fr) { F(c, 17, 600); T(c, t, x, y, t > 300 ? AM : G); } };
    for (const [x, y, r] of [[78, 150, 2], [W - 78, 150, 2], [m - 72, 210, 3], [m + 72, 210, 3]]) { pos(x, y - 2); Ln(c, [x, y + 34, x, y + 34 + (r - 1) * 52], GD, 4); for (let q = 0; q < r; q++) { Ln(c, [x - 8, y + 34 + q * 52, x + 8, y + 34 + q * 52], GD, 4); roue(x - 30, y + 34 + q * 52, q < 2); roue(x + 30, y + 34 + q * 52, q < 2); } }
    F(c, 14, 600); T(c, '°C', m, 246, CY); T(c, 'WLG', 78, 270, WH); T(c, 'WLG', W - 78, 270, WH); T(c, 'BLG', m - 72, 402, WH); T(c, 'BLG', m + 72, 402, WH); T(c, 'REL', m, 270, sol && f.in.brake > .5 && S.gs > 60 ? G : '#3c4246');
  } else {
    if (!S.fu || S.fu.v !== S.f.s.id || S.f.fuel > S.fu.q + 1) S.fu = { v: S.f.s.id, q: S.f.fuel }; const fu = Math.max(0, S.fu.q - f.fuel) / 4, mot = pg === 'ENGINE', s = W / 512, X = i => col(i) * s, E = M4.map(i => regimes(S, i)), ligne = (t, u, y, v, q = G) => { F(c, 15, 600); T(c, t, m, y - (u ? 8 : 0), WH); if (u) T(c, u, m, y + 9, CY); F(c, 20, 600); M4.forEach(i => { const r = v(i); T(c, r, X(i), y, typeof q === 'function' ? q(i) : q); }); }, on = i => f.eng[i].on, n = i => f.eng[i].n, r = i => f.eng[i].r;
    if (mot) { ligne('N2', '%', 64, i => E[i].n2.toFixed(1)); ligne('N3', '%', 106, i => (on(i) ? 62 + n(i) * 34 : r(i) * 60).toFixed(1)); ligne('FF', 'KG/H', 148, i => Math.round((E[i].ff || 0) / 20) * 20); ligne('F.USED', 'KG', 190, () => Math.round(fu / 20) * 20); }
    else { ligne('F.USED', 'KG', 64, () => Math.round(fu / 20) * 20); ligne('FF', 'KG/H', 106, i => Math.round((E[i].ff || 0) / 20) * 20); }
    if (mot) { Ln(c, [14, 216, W - 14, 216], FD, 1.5); ligne('OIL', 'QT', 240, i => (19.4 - i % 3 * .4).toFixed(1)); ligne('°C', '', 278, i => Math.round(on(i) ? 82 + n(i) * 26 : 22 + r(i) * 20)); ligne('PSI', '', 312, i => Math.round(on(i) ? 42 + n(i) * 30 : r(i) * 30), i => on(i) && 42 + n(i) * 30 < 25 ? RD : G); ligne('VIB N1', '', 346, i => on(i) ? (.3 + n(i) * .4 + i % 2 * .1).toFixed(1) : '0.0'); ligne('VIB N2', '', 374, i => on(i) ? (.3 + n(i) * .3).toFixed(1) : '0.0');
      if (f.eng.some(e => e.dem || e.r > .02 && !e.on)) { F(c, 15, 600); T(c, 'IGN', m, 410, WH); M4.forEach(i => { const e = f.eng[i], v = e.r > .1; if (!e.dem && !(e.r > .02 && !e.on)) return; c.strokeStyle = G; c.lineWidth = 2; c.beginPath(); c.arc(X(i), 410, 13, 0, 7); c.stroke(); v ? Ln(c, [X(i), 394, X(i), 428], G, 2) : Ln(c, [X(i) - 13, 410, X(i) + 13, 410], G, 2); if (e.r > .25) { F(c, 15, 600); T(c, 'A', X(i) + 26, 410, G); } }); } }
    else { const alt = S.cab ?? Math.min(7500, Math.max(0, S.alt * .18)), dp = clamp((S.alt - alt) / 40000 * 8.9 + (S.alt > 2000 ? 1 : 0), 0, 8.7), cv = clamp(S.vs * .2, -350, 500), J = (t, v, u, y, q = G) => { F(c, 16, 600); T(c, t, m - 6, y, WH, 'right'); F(c, 21, 600); T(c, v, m + 110, y, q, 'right'); F(c, 15, 600); T(c, u, m + 118, y, CY, 'left'); };
      Ln(c, [14, 134, W - 14, 134], GD, 1.5); F(c, 17, 600); T(c, 'AIR', 32, 154, WH); J('LDG ELEV', Math.round((S.ils ? S.ils.elev / FT : 0) / 10) * 10, 'FT', 160); J('DELTA P', dp.toFixed(1), 'PSI', 190); J('CAB V/S', Math.round(cv / 50) * 50, 'FT/MN', 220); J('CAB ALT', Math.round(alt / 50) * 50, 'FT', 250, alt > 9550 ? RD : G);
      c.strokeStyle = GD; c.lineWidth = 2; c.beginPath(); c.moveTo(40, 400); c.lineTo(66, 352); c.quadraticCurveTo(96, 290, 160, 288); c.lineTo(W - 40, 288); c.moveTo(40, 400); c.quadraticCurveTo(60, 412, 110, 412); c.lineTo(W - 40, 412); c.moveTo(118, 350); c.lineTo(W - 40, 350); c.stroke(); F(c, 14, 600); T(c, 'UPPER', 206, 304, WH); T(c, 'MAIN', 206, 366, WH); T(c, 'CKPT', 92, 372, WH); F(c, 21, 600); T(c, '22', 92, 394, G); T(c, '21 TO 23', 330, 322, G); T(c, '21 TO 24', 330, 384, G); F(c, 15, 600); T(c, '°C', W - 52, 322, CY); T(c, '°C', W - 52, 384, CY); }
  }
  piedSD(c, W, S); c.restore();
}
const pied = (c, w, h, S) => { Ln(c, [10, 2, w - 10, 2], FD, 1.5); const K = S.d.atm ? S.d.atm.T : 288, isa = Math.round(K - Math.max(216.65, 288.15 - S.alt * FT * .0065)), q = (x, a, b, u) => { F(c, 20, 700, AR); T(c, a, x, h * .3, WH); F(c, 24, 700, AR); T(c, b, x, h * .68, G); F(c, 14, 700, AR); T(c, u, x, h * .92, CY); }; q(66, 'ISA', (isa > 0 ? '+' : '') + isa, '°C'); q(180, 'GWCG', (29.5 + S.f.fuel / 259471 * 9).toFixed(1), '%'); q(312, 'FOB', Math.round(S.f.fuel / 100) / 10, 'T'); q(440, 'G LOAD', (S.f.g || 1).toFixed(1), ''); };
export const sd380 = Object.assign(port(sd, pied), { ms: 250 });
// Vue extérieure : pilotage, carte et moteurs
horsBord('a380', [[0, 420, airbusPFD], [435, 420, (c, w, h, S) => nd(c, w, h, S, { terrain: 1 })], [870, 360, ewd380, 420]]);
