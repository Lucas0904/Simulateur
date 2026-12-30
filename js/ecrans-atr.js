// Écrans de l'ATR 72-600 (suite Thales, cinq dalles verticales de 6 × 8 pouces) : pilotage, carte, moteurs, circuits et horizon de secours.
import { chaleur } from './systemes.js';
import { RAD, DEG, KT, FT, NM, clamp, lerp, wrap180, wrap360, between } from './geo.js';
import { F, T, Ln, Bx, Pg, p3, G, CY, MG, AM, RD, WH, YL, horizon, tape, drum, hm, nd, horsBord } from './instruments.js';

const AR = 'Arial, Helvetica, sans-serif', GR = '#b9c2ca', FD = '#05070a', TR = '#4a545d';
// régimes du PW127M : couple, hélice, turbine (part estimée : docs/AVIONS.md)
export const moteurAtr = (S, i) => { const f = S.f, e = f.eng[i], on = e.on && f.fuel > 0, w = f.sys ? f.sys.sw : {}, hot = i === 1 && !e.on && !e.dem && f.sys && f.sys.apu > .02 && f.onGround ? f.sys.apu : 0, frein = hot > 0; const plein = f.flap > 0 && !f.onGround || e.n > .55 && f.flap > 0 || w.cl === 3, np = frein ? 0 : !on ? Math.max(Math.min(12, S.tas * .08), 70 * Math.max(0, e.r) ** 2) : f.onGround && e.n < .3 ? 70.8 + e.n * 40 : plein ? 100 : 82;
  return { on, frein, tq: on && !frein ? 3 + e.n * 97 : 0, np, nh: on ? 66 + e.n * 32 : 66 * Math.max(hot, e.r) ** .7, nl: on ? 52 + e.n * 48 : 50 * Math.max(hot, e.r), itt: on ? 480 + e.n * 262 : frein ? 32 + hot * 480 : 32 + (e.dem ? 640 * chaleur(e, .3) : e.r * 380), ff: on ? Math.max(100, f.flow / Math.max(1, f.eng.filter(q => q.on).length) * 3600) : hot > .3 ? 90 : 0, op: on || hot > .5 ? 55 : 0, ot: on ? 72 + e.n * 12 : 18 }; };

const cadre = (c, w, h, d) => { c.fillStyle = FD; c.fillRect(0, 0, w, h); const k = w / 600; c.save(); c.scale(k, k); d(); c.restore(); };
const modes = S => { const a = S.ap; return [!a.on ? '' : !a.latOn ? 'ROLL' : a.lat === 'LOC' ? 'LOC' : a.lat === 'GA' ? 'GA HDG' : a.lat === 'NAV' ? 'LNAV' : 'HDG SEL', !a.on ? '' : a.gsCap ? 'GS' : a.ver === 'TOGA' ? 'GA' : a.ver === 'VS' ? 'VS' : a.ver === 'DES' ? 'VNAV' : Math.abs(S.alt - a.alt) < 200 ? 'ALT HLD' : 'IAS']; };

pfdAtr.ms = 60;
export function pfdAtr(c, w, h, S) {
  cadre(c, w, h, () => {
    const s = S.s, a = S.ap, m = modes(S), cx = 292, cy = 238, sk = Math.sqrt(S.f.mass / s.Imass), i = clamp(S.f.flapPos / (s.flaps.length - 1), 0, 1), vs = lerp(s.vs1, s.vs0, Math.min(1, i * 1.35)) * sk, vm = Math.min(S.f.vmaxConf, S.mach > .3 ? S.cas * s.mmo / S.mach : 999);
    // annonciateur de modes
    F(c, 21, 700, AR); for (const x of [150, 300, 450]) Ln(c, [x, 6, x, 58], TR, 1.5); T(c, a.athr ? 'SPD ' + Math.round(a.spd) : 'IAS ' + Math.round(a.spd), 75, 20, a.athr ? G : CY); T(c, m[0], 225, 20, G); T(c, m[1], 375, 20, G); T(c, a.on ? 'AP' : '', 500, 20, G); T(c, a.on ? 'YD' : '', 556, 20, G); if (a.app) { F(c, 18, 700, AR); T(c, a.lat === 'LOC' ? '' : 'LOC', 225, 46, WH); T(c, a.gsCap ? '' : 'GS', 375, 46, WH); } F(c, 18, 700, AR); T(c, a.on ? 'ALT SEL' : '', 520, 46, WH);
    // horizon et barres
    horizon(c, cx, cy, 300, 316, 6, S, { r: 14, arc: 132, fs: 20, sky: '#2f86dc', gnd: '#7d5230', grad: 0 });
    const l = S.f.law; if (l && a.on) { const dx = clamp((a.bankCmd ?? 0) - S.bank, -30, 30) * 1.1, dy = clamp(-(l.q - S.f.om.x) * DEG * 9, -60, 60); c.save(); c.translate(cx, cy + dy); c.rotate(dx * RAD); Pg(c, [0, 0, -84, 30, -70, 40, 0, 10, 70, 40, 84, 30], MG, '#000', 1.5); c.restore(); }
    Pg(c, [cx, cy, cx - 76, cy + 32, cx - 40, cy + 32], YL, '#000', 1.5); Pg(c, [cx, cy, cx + 76, cy + 32, cx + 40, cy + 32], YL, '#000', 1.5); for (const q of [-1, 1]) Bx(c, cx + q * 120 - 20, cy - 3, 40, 7, YL, '#000', 1.5);
    if (S.ra < 2500) { F(c, 30, 700, AR); T(c, S.ra < 10 ? Math.max(0, Math.round(S.ra)) : S.ra < 100 ? Math.round(S.ra / 5) * 5 : Math.round(S.ra / 10) * 10, cx, cy + 134, S.ra < 200 ? AM : G); }
    // vitesse
    const sx = 24, sw = 82, sy = 88, sh = 300, sm = sy + sh / 2, sp = 3.2, Y = v => clamp(sm - (v - S.cas) * sp, sy, sy + sh); Bx(c, sx, sy, sw, sh, '#2a323a', TR, 1.5); tape(c, sx, sy, sw, sh, Math.max(30, S.cas), 10, 20, sp, WH, false, 24);
    if (S.ra > 5) { Bx(c, sx + sw + 2, Y(vs * 1.13), 8, sy + sh - Y(vs * 1.13), AM); Bx(c, sx + sw + 2, Y(vs * 1.03), 8, sy + sh - Y(vs * 1.03), RD); } for (let q = Y(vm); q > sy; q -= 12) Bx(c, sx + sw + 2, q - 7, 8, 7, RD); // rouge et ambre : givre compris dans la vitesse de décrochage
    F(c, 15, 700, AR); if (S.onG && !S.f.touch) for (const [t, v] of [['1', s.vr - 5], ['R', s.vr], ['2', s.v2]]) { if (Math.abs(v - S.cas) * sp < sh / 2) T(c, t, sx + sw + 20, Y(v) + (t === '1' ? 7 : 0), CY); } else if (!S.f.flap) { c.strokeStyle = G; c.lineWidth = 3; c.beginPath(); c.arc(sx + sw + 8, Y(vs * 1.3), 5, 0, 7); c.stroke(); }
    Pg(c, [sx + sw, Y(a.spd), sx + sw + 16, Y(a.spd) - 10, sx + sw + 16, Y(a.spd) + 10], null, CY, 2.5); const tr = clamp((S.d.dV || 0) / KT * 10, -40, 40); if (Math.abs(tr) > 2) { const q = Y(S.cas + tr); Ln(c, [sx + sw - 10, sm, sx + sw - 10, q], YL, 2.5); Pg(c, [sx + sw - 10, q - Math.sign(tr) * 4, sx + sw - 16, q + Math.sign(tr) * 7, sx + sw - 4, q + Math.sign(tr) * 7], YL); }
    Pg(c, [sx, sm - 21, sx + 62, sm - 21, sx + 62, sm - 8, sx + sw - 2, sm, sx + 62, sm + 8, sx + 62, sm + 21, sx, sm + 21], '#000', WH, 2); F(c, 29, 700, AR); T(c, S.cas < 30 ? '--' : Math.round(S.cas), sx + 57, sm + 1, S.cas > vm ? RD : S.ra > 5 && S.cas < vs * 1.13 ? AM : WH, 'right'); F(c, 22, 700, AR); T(c, Math.round(a.spd), sx + 41, 74, CY); T(c, 'M ' + S.mach.toFixed(2).slice(1), sx + 41, 404, WH);
    // altitude et vitesse verticale
    const ax = 466, aw = 80; Bx(c, ax, sy, aw, sh, '#2a323a', TR, 1.5); tape(c, ax, sy, aw, sh, S.alt, 100, 200, .34, WH, true, 19, true); const gy = sm - (S.gndAlt - S.alt) * .34; if (gy < sy + sh) { c.save(); c.beginPath(); c.rect(ax, Math.max(sy, gy), aw, sy + sh - Math.max(sy, gy)); c.clip(); for (let q = -40; q < 340; q += 14) Ln(c, [ax, sy + q + 40, ax + aw, sy + q], '#b98a35', 3); c.restore(); }
    const qa = clamp(sm - (a.alt - S.alt) * .34, sy, sy + sh); Pg(c, [ax, qa - 14, ax + 10, qa - 14, ax + 10, qa - 5, ax + 4, qa, ax + 10, qa + 5, ax + 10, qa + 14, ax, qa + 14], CY); Pg(c, [ax + 4, sm, ax + 18, sm - 8, ax + 18, sm - 24, ax + aw + 2, sm - 24, ax + aw + 2, sm + 24, ax + 18, sm + 24, ax + 18, sm + 8], '#000', WH, 2); drum(c, ax + 52, sm + 1, S.alt, 26, WH, 2, AR);
    F(c, 22, 700, AR); T(c, Math.round(a.alt), ax + 42, 74, CY); T(c, S.std ? 'STD' : Math.round(S.qnh), ax + 42, 404, CY);
    const vx = 556, vy = v => { const q = Math.abs(v); return sm - Math.sign(v) * (q < 1000 ? q * .07 : q < 2000 ? 70 + (q - 1000) * .04 : 110 + Math.min(4000, q - 2000) * .0075); }; Pg(c, [vx, sy + 6, vx + 18, sy + 6, vx + 38, sm - 60, vx + 38, sm + 60, vx + 18, sy + sh - 6, vx, sy + sh - 6], '#2a323a', TR, 1.5); F(c, 14, 700, AR); for (const v of [500, 1000, 2000, 4000]) for (const q of [1, -1]) { Ln(c, [vx + 1, vy(v * q), vx + 8, vy(v * q)], WH, 2); if (v !== 500) T(c, v / 1000, vx + 15, vy(v * q), WH); } Ln(c, [vx + 5, vy(S.vs), vx + 38, sm], G, 4); if (Math.abs(S.vs) > 150) { F(c, 17, 700, AR); T(c, Math.abs(Math.round(S.vs / 50) * 50), vx + 14, S.vs > 0 ? sy - 10 : sy + sh + 12, G); }
    // ILS
    const dv = S.dev; if (dv) { for (const q of [-2, -1, 1, 2]) { c.strokeStyle = WH; c.lineWidth = 2; c.beginPath(); c.arc(cx + q * 44, 409, 4, 0, 7); c.stroke(); c.beginPath(); c.arc(454, cy + q * 40, 4, 0, 7); c.stroke(); } Ln(c, [cx, 400, cx, 418], YL, 3); Ln(c, [446, cy, 462, cy], YL, 3); const x = cx - clamp(dv.loc / .8, -2.3, 2.3) * 44, y = cy + clamp(dv.gs / .4, -2.3, 2.3) * 40; Pg(c, [x - 11, 409, x, 402, x + 11, 409, x, 416], MG); Pg(c, [447, y, 454, y - 11, 461, y, 454, y + 11], MG); }
    Ln(c, [6, 426, 594, 426], TR, 2); rose(c, S, 300, 616, 142);
    if (S.stalled) { F(c, 30, 800, AR); T(c, 'STALL', cx, cy - 60, RD); }
  });
}
// Plateau de route : rose entière, aiguilles, écart de route et données de navigation.
function rose(c, S, cx, cy, R) {
  const a = S.ap, D = S.dev, V = S.radio && S.radio.r[0].b ? S.radio.r[0] : null, wp = a.plan[a.wp], fms = !D && a.latOn && a.lat === 'NAV' && a.tr.crs !== null, crs = D ? S.ils.hdg : fms ? a.tr.crs : V ? V.crs : S.trk, col = D ? G : fms ? MG : G, P = (q, r) => [cx + Math.sin(q * RAD) * r, cy - Math.cos(q * RAD) * r];
  F(c, 19, 700, AR); for (let d = 0; d < 360; d += 5) { const q = d - S.hdg, l = d % 10 ? 7 : 13; Ln(c, [...P(q, R), ...P(q, R - l)], WH, 1.8); if (d % 30 === 0) { const [x, y] = P(q, R - 27); c.save(); c.translate(x, y); c.rotate(q * RAD); T(c, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] || d / 10, 0, 0, WH); c.restore(); } }
  c.strokeStyle = WH; c.lineWidth = 1.8; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke(); Pg(c, [cx, cy - R + 1, cx - 9, cy - R - 14, cx + 9, cy - R - 14], YL); { const q = a.hdg - S.hdg; c.save(); c.translate(cx, cy); c.rotate(q * RAD); Pg(c, [-12, -R - 2, -12, -R - 12, -5, -R - 12, 0, -R - 4, 5, -R - 12, 12, -R - 12, 12, -R - 2], CY); c.restore(); }
  c.save(); c.translate(cx, cy); c.rotate((crs - S.hdg) * RAD); Ln(c, [0, -R + 16, 0, -56], col, 4); Pg(c, [0, -R + 14, -9, -R + 32, 9, -R + 32], col); Ln(c, [0, 56, 0, R - 16], col, 4); const e = D ? clamp(-D.loc / .8, -2.3, 2.3) : fms ? clamp(-(a.tr.xt || 0) / NM * 2, -2.3, 2.3) : V && V.val ? clamp(-V.ecart / 5, -2.3, 2.3) : 0; for (const q of [-2, -1, 1, 2]) { c.strokeStyle = WH; c.lineWidth = 1.8; c.beginPath(); c.arc(q * 27, 0, 4, 0, 7); c.stroke(); } Ln(c, [e * 27, -52, e * 27, 52], col, 4); c.restore();
  if (S.radio) S.radio.r.forEach((r, i) => { if (!r.b || !r.ok || r.cone) return; const q = r.brg - S.hdg, k = i ? WH : CY; Ln(c, [...P(q, R - 40), ...P(q, R - 2)], k, 2.5); Ln(c, [...P(q + 180, R - 2), ...P(q + 180, R - 40)], k, 2.5); Pg(c, [...P(q, R - 2), ...P(q - 4, R - 14), ...P(q + 4, R - 14)], null, k, 2); });
  Pg(c, [cx, cy - 15, cx + 4, cy - 4, cx + 16, cy + 1, cx + 16, cy + 5, cx + 4, cy + 4, cx + 3, cy + 13, cx + 8, cy + 17, cx - 8, cy + 17, cx - 3, cy + 13, cx - 4, cy + 4, cx - 16, cy + 5, cx - 16, cy + 1, cx - 4, cy - 4], YL);
  Bx(c, cx - 34, 436, 68, 28, '#000', WH, 1.5); F(c, 22, 700, AR); T(c, p3(S.hdg) + '°', cx + 2, 451, WH);
  const L = (t, v, x, y, k, al) => { F(c, 15, 700, AR); T(c, t, x, y, GR, al); F(c, 21, 700, AR); T(c, v, x, y + 21, k, al); }; L(D ? 'ILS' : fms ? 'FMS' : 'VOR1', D ? S.ils.name : fms && wp ? wp.id : V ? V.b.id : '---', 14, 446, col, 'left'); L('CRS', p3(crs) + '°', 14, 500, col, 'left'); if (D) L('DME', Math.abs(D.along / NM).toFixed(1), 14, 554, col, 'left'); else if (wp) { const b = between(S.f.x, S.f.y, wp.x, wp.y); L('DIST', (b.d / NM).toFixed(1) + ' NM', 14, 554, col, 'left'); if (S.gs > 40) L('TTG', hm(b.d / NM / S.gs), 14, 740, WH, 'left'); }
  L('HDG', p3(a.hdg) + '°', 586, 446, CY, 'right'); L('GS', Math.round(S.gs) + ' KT', 586, 500, WH, 'right'); L('TAS', Math.round(S.tas) + ' KT', 586, 694, WH, 'right'); if (S.wind.v > 1) L('WIND', `${p3(S.wind.d)}/${Math.round(S.wind.v)}`, 586, 740, WH, 'right');
}

// ---------- écran central : moteurs et alarmes ----------
function cadran(c, x, y, r, v, mx, vert, rouge, txt, bug) { // aiguille de 210° à -30°, secteurs vert, ambre et rouge
  const A = q => (150 + clamp(q / mx, 0, 1) * 240) * RAD; for (const [a, b, k, l] of [[0, vert, G, 4], [vert, rouge, AM, 6], [rouge, mx, RD, 6]]) if (b > a) { c.strokeStyle = k; c.lineWidth = l; c.beginPath(); c.arc(x, y, r, A(a), A(b)); c.stroke(); } const q = A(v), s = Math.sin(q), k = Math.cos(q), col = v > rouge ? RD : v > vert ? AM : WH; Pg(c, [x + k * (r + 2), y + s * (r + 2), x + k * 12 - s * 5, y + s * 12 + k * 5, x + k * 12 + s * 5, y + s * 12 - k * 5], col); c.fillStyle = '#20282f'; c.beginPath(); c.arc(x, y, 12, 0, 7); c.fill(); if (bug !== undefined) { const b = A(bug), S = Math.sin(b), K = Math.cos(b); Pg(c, [x + K * (r + 4), y + S * (r + 4), x + K * (r + 17) - S * 8, y + S * (r + 17) + K * 8, x + K * (r + 17) + S * 8, y + S * (r + 17) - K * 8], CY); }
  Bx(c, x - 36, y + r * .5, 72, 30, '#000', TR, 1.5); F(c, 24, 700, AR); T(c, txt, x + 31, y + r * .5 + 16, col === WH ? G : col, 'right');
}
export function alarmesAtr(S) { // titres tirés du système d'alertes de l'ATR
  const f = S.f, y = f.sys, L = [], pn = (f.pn || []).filter(q => q.vu && !q.fini), feu = i => pn.some(q => q.id === 'feu' && q.k === i); f.eng.forEach((e, i) => { if (feu(i)) L.push([`ENG ${i + 1} FIRE`, RD]); }); if (S.stalled) L.push(['STALL', RD]); if (f.overspeed) L.push(['OVERSPEED', RD]); if (pn.some(q => q.id === 'pression')) L.push(['EXCESS CAB ALT', RD]); if (S.onG && f.in.thr > .5 && (f.flap !== 1 || f.park)) L.push(['CONFIG', RD]); if (!S.onG && S.ra < 500 && S.vs < -100 && f.gearPos < .98 || pn.some(q => q.id === 'train')) L.push(['LDG GEAR NOT DOWN', RD]);
  f.eng.forEach((e, i) => { if (!e.on && !e.dem && (!S.onG || f.eng[1 - i].on)) L.push([`ENG ${i + 1} OUT`, AM]); }); for (const q of pn) { const m = { volets: 'FLAPS JAM', badin: 'IAS DISAGREE', freins: 'BRK FAULT' }[q.id]; if (m) L.push([m, AM]); } if (y && y.niv < 2) L.push(['DC GEN 1 + 2', AM]); if (y && y.apu > .02) L.push(['PROP BRAKE ON', CY]); if (f.fuel < 320) L.push(['FUEL LO LVL', AM]); if ((f.ice || 0) > .05) L.push(['ICING', f.antiIce ? CY : AM]); if (f.park && S.onG) L.push(['PARKING BRAKE', CY]); if (f.antiIce) L.push(['ANTI ICING ON', G]); return L;
}
ewdAtr.ms = 110;
export function ewdAtr(c, w, h, S) {
  cadre(c, w, h, () => {
    const f = S.f, M = [moteurAtr(S, 0), moteurAtr(S, 1)], X = [152, 448]; F(c, 20, 700, AR); T(c, f.in.thr > .95 ? 'RTO' : f.flap && (f.in.thr > .8 || f.onGround) ? 'TO' : f.in.thr > .75 ? 'CLB' : 'CRZ', 300, 20, CY); T(c, 'ENG 1', X[0], 20, WH); T(c, 'ENG 2', X[1], 20, WH);
    M.forEach((m, i) => { const x = X[i]; cadran(c, x, 112, 66, m.tq, 125, 100.5, 106, m.tq.toFixed(1), S.onG || f.flap ? 90 : 84); cadran(c, x, 262, 58, m.itt, 950, m.on ? 765 : 900, m.on ? 800 : 940, Math.round(m.itt)); F(c, 24, 700, AR); for (const [v, y] of [[m.np.toFixed(1), 196], [m.nh.toFixed(1), 340], [m.nl.toFixed(1), 370], [Math.round(m.ff / 10) * 10, 400]]) { Bx(c, x - 40, y - 14, 80, 27, '#000', TR, 1); T(c, v, x + 34, y, G, 'right'); } if (m.frein) { F(c, 17, 700, AR); T(c, 'PROP BRK', x, 98, G); } if (f.reverse && m.on) { F(c, 19, 800, AR); T(c, 'REV', x, 98, G); } });
    F(c, 18, 700, AR); for (const [t, u, y] of [['TQ', '%', 112], ['NP', '%', 196], ['ITT', '°C', 262], ['NH', '%', 340], ['NL', '%', 370], ['FF', 'KG/H', 400]]) { T(c, t, 300 - (y === 112 || y === 262 ? 0 : 22), y - (y === 112 || y === 262 ? 9 : 0), WH); T(c, u, 300 + (y === 112 || y === 262 ? 0 : 22), y + (y === 112 || y === 262 ? 11 : 0), CY); }
    Ln(c, [8, 424, 592, 424], TR, 2); const t = f.sys && f.sys.t || [f.fuel / 2, f.fuel / 2]; F(c, 17, 700, AR); T(c, 'FUEL', 300, 444, WH); T(c, 'KG', 300, 464, CY); F(c, 25, 700, AR); T(c, Math.round(t[0] / 10) * 10, 152, 454, t[0] < 160 ? AM : G); T(c, Math.round(t[1] / 10) * 10, 448, 454, t[1] < 160 ? AM : G);
    // volets, compensateurs, train
    Ln(c, [8, 480, 592, 480], TR, 2); F(c, 16, 700, AR); T(c, 'FLAPS', 80, 500, WH); const fp = f.flapPos; for (let i = 0; i < 3; i++) { const q = (12 + i * 24) * RAD; Ln(c, [40 + Math.cos(q) * 62, 520 + Math.sin(q) * 62, 40 + Math.cos(q) * 72, 520 + Math.sin(q) * 72], WH, 3); T(c, ['0', '15', '30'][i], 40 + Math.cos(q) * 88, 520 + Math.sin(q) * 88, WH); } { const q = (12 + fp * 24) * RAD; Pg(c, [40, 514, 40 + Math.cos(q) * 60, 520 + Math.sin(q) * 60, 34, 528], Math.abs(f.flap - fp) > .05 ? CY : G); }
    T(c, 'PITCH TRIM', 232, 500, WH); Ln(c, [232, 516, 232, 592], WH, 2); for (const q of [-1, 0, 1]) Ln(c, [226, 554 + q * 34, 238, 554 + q * 34], WH, 2); { const y = 554 - clamp(f.trim || 0, -1, 1) * 34; Pg(c, [238, y, 254, y - 8, 254, y + 8], G); F(c, 18, 700, AR); T(c, Math.abs((f.trim || 0) * 5).toFixed(1) + ((f.trim || 0) >= 0 ? ' UP' : ' DN'), 292, y, G); }
    F(c, 16, 700, AR); T(c, 'GEAR', 400, 500, WH); for (const [x, y] of [[400, 522], [376, 560], [424, 560]]) { const g = f.gearPos; Pg(c, [x - 13, y - 10, x + 13, y - 10, x, y + 14], g > .98 ? G : null, g > .98 ? G : g > .02 ? RD : TR, 2.5); }
    const sat = 15 - S.alt * .00198 + (S.f.world ? S.f.world.dT || 0 : 0); T(c, 'SAT', 510, 500, WH); T(c, 'TAT', 510, 550, WH); F(c, 22, 700, AR); T(c, Math.round(sat) + '°C', 545, 524, G); T(c, Math.round(sat + (S.tas * KT) ** 2 / 2010) + '°C', 545, 574, G);
    Ln(c, [8, 612, 592, 612], TR, 2); alarmesAtr(S).slice(0, 7).forEach(([t, k], i) => { F(c, 21, 700, AR); T(c, t, 20, 634 + i * 24, k, 'left'); });
    F(c, 17, 700, AR); if (S.onG && f.in.thr < .5) [['FLAPS 15', f.flap === 1], ['CL AUTO', !f.sys || f.sys.sw.cl >= 2], ['TRIM SET', Math.abs(f.trim || 0) < .3], ['PARK BRK OFF', !f.park]].forEach(([t, ok], i) => T(c, t, 580, 636 + i * 23, ok ? G : CY, 'right'));
  });
}

// ---------- écrans de navigation : carte en haut, page choisie seule en bas ----------
const ligne = (c, t, v, x, y, k = G) => { F(c, 17, 700, AR); T(c, t, x, y, GR, 'left'); F(c, 19, 700, AR); T(c, v, x + 262, y, k, 'right'); };
function mfd(c, w, h, S, bas) { cadre(c, w, h, () => { c.save(); c.beginPath(); c.rect(0, 0, 600, 520); c.clip(); nd(c, 600, 520, S, { terrain: 1 }); c.restore(); Ln(c, [0, 522, 600, 522], TR, 2); c.save(); c.translate(0, 526); bas(c, S); c.restore(); }); }
function pagePlan(c, S) { // plan de vol et performances
  const a = S.ap, f = S.f; F(c, 19, 700, AR); T(c, 'FLIGHT PLAN', 300, 16, WH); let u = S.utc || 0, p = f; const L = a.plan.slice(a.wp, a.wp + 6); F(c, 15, 700, AR); ['', 'DTK', 'DIST', 'ETA'].forEach((t, i) => T(c, t, [20, 260, 400, 580][i], 40, GR, i ? 'right' : 'left')); if (!L.length) { F(c, 18, 600, AR); T(c, 'NO FLIGHT PLAN', 300, 120, WH); }
  L.forEach((q, i) => { const b = between(p.x, p.y, q.x, q.y), y = 66 + i * 30, k = i ? G : MG; u += b.d / NM / Math.max(120, S.gs); F(c, 20, 700, AR); T(c, q.id, 20, y, k, 'left'); T(c, p3(b.brg) + '°', 260, y, WH, 'right'); T(c, (b.d / NM).toFixed(1), 400, y, WH, 'right'); T(c, `${String(Math.floor(u) % 24).padStart(2, '0')}:${String(Math.floor(u % 1 * 60)).padStart(2, '0')}`, 580, y, WH, 'right'); p = q; });
}
function pageSys(c, S) { // moteurs au lancement, sinon croisière ou train
  const f = S.f, y = f.sys, M = [moteurAtr(S, 0), moteurAtr(S, 1)], dem = f.eng.some(e => e.dem || !e.on), v = y ? y.v || 28 : 28, h = y && y.p.B !== undefined ? [y.p.B, y.p.G] : [1, 1]; F(c, 19, 700, AR); T(c, dem ? 'ENGINE' : S.onG ? 'WHEEL / HYD' : 'CRUISE', 300, 16, WH); const cab = S.cab ?? (S.alt < 0 ? 0 : S.alt / 25000 * 6740);
  const A = [['OIL PRESS 1', M[0].op + ' PSI', M[0].op < 40], ['OIL TEMP 1', Math.round(M[0].ot) + ' °C'], ['BLUE HYD', Math.round(h[0] * 3000 / 50) * 50 + ' PSI', h[0] < .5], ['GREEN HYD', Math.round(h[1] * 3000 / 50) * 50 + ' PSI', h[1] < .5], ['DC BUS', v.toFixed(1) + ' V', v < 26]], B = [['OIL PRESS 2', M[1].op + ' PSI', M[1].op < 40], ['OIL TEMP 2', Math.round(M[1].ot) + ' °C'], ['CAB ALT', Math.round(cab / 50) * 50 + ' FT', cab > 10000], ['FUEL USED', S.f.fuel0kg ? Math.round(S.f.fuel0kg - f.fuel) + ' KG' : Math.round(S.f.flow * 3600) + ' KG/H'], ['BRK TEMP', Math.round(S.brkT || 40) + ' °C', S.brkT > 300]];
  A.forEach(([t, q, r], i) => ligne(c, t, q, 18, 56 + i * 40, r ? AM : G)); B.forEach(([t, q, r], i) => ligne(c, t, q, 320, 56 + i * 40, r ? AM : G)); Ln(c, [300, 40, 300, 236], TR, 1.5);
}
export const mfdAtr = (c, w, h, S) => mfd(c, w, h, S, pagePlan), mfdAtr2 = (c, w, h, S) => mfd(c, w, h, S, pageSys); mfdAtr.ms = 200; mfdAtr2.ms = 260;

secoursAtr.ms = 130; // horizon de secours intégré (IESI)
export function secoursAtr(c, w, h, S) {
  const k = w / 300; c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.save(); c.scale(k, k); horizon(c, 150, 150, 170, 190, 4, S, { arc: 78, fs: 15, sky: '#2f86dc', gnd: '#7d5230' }); tape(c, 4, 55, 56, 190, Math.max(30, S.cas), 10, 20, 2.6, WH, false, 17); tape(c, 240, 55, 58, 190, S.alt, 100, 500, .2, WH, true, 15, true); Bx(c, 4, 134, 56, 32, '#000', YL, 2); F(c, 22, 700, AR); T(c, S.cas < 30 ? '--' : Math.round(S.cas), 54, 151, WH, 'right'); Bx(c, 236, 134, 62, 32, '#000', YL, 2); drum(c, 268, 151, S.alt, 18, WH, 2, AR); Ln(c, [106, 150, 130, 150, 140, 160, 150, 150, 160, 160, 170, 150, 194, 150], YL, 3); F(c, 17, 700, AR); T(c, S.std ? 'STD' : Math.round(S.qnh) + ' HPA', 150, 272, CY); T(c, p3(S.hdg) + '°', 150, 24, WH); c.restore();
}

export function mcduAtr(c, w, h, S) { // page active : plan de vol
  const k = w / 400; c.fillStyle = '#030506'; c.fillRect(0, 0, w, h); c.save(); c.scale(k, k); const a = S.ap, M = '"SF Mono", Menlo, Consolas, monospace', L = a.plan.slice(a.wp, a.wp + 5); F(c, 20, 700, M); T(c, 'ACT FPLN', 200, 20, WH); T(c, 'WPT   DTK   DIST', 200, 48, CY); let p = S.f; L.forEach((q, i) => { const b = between(p.x, p.y, q.x, q.y), y = 80 + i * 38; T(c, q.id, 14, y, i ? G : MG, 'left'); T(c, p3(b.brg) + '°', 226, y, WH, 'right'); T(c, (b.d / NM).toFixed(0) + ' NM', 386, y, WH, 'right'); p = q; }); if (!L.length) T(c, 'NO FPLN', 200, 130, WH); T(c, Math.round(S.f.fuel / 10) * 10 + ' KG', 14, 284, G, 'left'); T(c, p3(S.hdg) + '°', 386, 284, G, 'right'); c.restore();
}
mcduAtr.ms = 900;
// Fenêtres du poste de commande (FGCP) : route, vitesse, cap, altitude et modes actifs
export function fgcpAtr(c, w, h, S) {
  const a = S.ap, on = S.on !== 0, m = [['SPD', a && a.athr || a && a.spd ? Math.round(a.spd) : '---'], ['HDG', a ? String(Math.round(a.hdg) % 360 || 360).padStart(3, '0') : '---'], ['ALT', a ? Math.round(a.alt) : '---']];
  c.fillStyle = '#050708'; c.fillRect(0, 0, w, h); if (!on || !a) return; c.textAlign = 'center'; c.textBaseline = 'middle';
  m.forEach(([t, v], i) => { const x = w * (i + .5) / 3; c.fillStyle = '#cfd6d8'; c.font = `600 ${h * .12}px Arial`; c.fillText(t, x, h * .14); c.fillStyle = '#54f27a'; c.font = `700 ${h * .24}px Arial`; c.fillText(v, x, h * .38); });
  c.fillStyle = '#4fe3ff'; c.font = `600 ${h * .15}px Arial`; c.fillText([a.on ? 'AP' : '', a.latOn ? a.lat : '', a.vsOn ? 'VS' : a.altOn ? a.ver : ''].filter(Boolean).join('   ') || 'FD', w / 2, h * .74);
}
fgcpAtr.ms = 300; fgcpAtr.cle = S => S.ap && [S.on, S.ap.spd, S.ap.hdg, S.ap.alt, S.ap.on, S.ap.lat, S.ap.latOn, S.ap.vsOn, S.ap.altOn, S.ap.ver].join();
horsBord('atr72', [[0, 315, pfdAtr], [325, 315, mfdAtr], [650, 315, ewdAtr]]);
