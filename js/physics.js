// Modèle de vol à 6 degrés de liberté.
// Repère monde : x est, y haut, z sud. Repère avion : x droite, y haut, z arrière.
import { rotor, neuf, enVol } from './rotor.js';
import { Quaternion, Vector3 } from '../vendor/three.module.min.js';
import { RAD, DEG, KT, FT, G, clamp, lerp, smooth, scaleAt, atmosphere, casFrom, tasFromCas, wrap360 } from './geo.js';
import { regime } from './systemes.js';

const V = () => new Vector3();
const _air = V(), _f = V(), _m = V(), _p = V(), _v = V(), _n = V(), _w = V(), _t = V(), _fw = V(), _sd = V();
const _q = new Quaternion(), _qi = new Quaternion();
const DT = 1 / 200;

const E0 = s => ({ a320: .03, a350: .06, atr72: .025, b777: .055, a380: .08 }[s.id] || .015); // débit de l'APU (kg/s)
const bosse = (x, y) => 0.0016 * (Math.sin(x * 0.31 + y * 0.23) + Math.sin(x * 0.83 - y * 0.71 + 1.3) + 0.7 * Math.sin(x * 1.7 + y * 1.9)); // relief fin du sol (m)
export class Flight {
  constructor(spec, world) {
    this.s = spec;
    this.world = world;               // { height(mx,my), normal(mx,my,out), wind, turb, dT, qnh, wet }
    this.x = 0; this.y = 0;           // Mercator
    this.pos = V();                   // seul .y (altitude) sert ; x et z restent nuls
    this.vel = V(); this.q = new Quaternion(); this.om = V();
    this.in = { pitch: 0, roll: 0, yaw: 0, thr: 0, brake: 0, tiller: 0 };
    this.flap = 0; this.flapPos = 0; this.flapF = 1; this.lastFlap = 0; this.slats = false; // flapF : volets du cran 1 (0 = becs seuls, 1 = 1+F)
    this.gear = 1; this.gearPos = 1;
    this.spoil = 0; this.spoilPos = 0; this.armed = false;
    this.park = true; this.trim = 0; this.reverse = 0; this.abC = 0; this.abR = 0; // postcombustion demandée, puis réelle
    this.eng = spec.engines.map(() => ({ n: 0.0, on: true, T: 0, fail: false, r: 1, dem: 0 }));
    this.fuel = spec.fuel * (spec.fuel0 || 0.5);
    this.sf = { e: 0, a: 0, r: 0 };   // gouvernes réelles (-1..1)
    this.iq = 0; this.ip = 0;
    this.law = null;                  // consignes { q, p } du pilote auto
    this.assist = true; this.hold = null; this.bankHold = null; this.gamHold = null;
    this.crashed = null; this.onGround = false; this.wheels = 0; this.acc = 0;
    this.gust = V(); this.gustW = V(); this.touch = null; this.g = 1; this.time = 0;
    this.comp = spec.gear.map(() => 0);
    this.stall = 0; this.overspeed = false; this.freeze = false;
    this.derive();
  }
  get mass() { return this.s.empty + (this.payload ?? this.s.payload) + this.fuel; }
  get lat() { return (2 * Math.atan(Math.exp(this.y / 6378137)) - Math.PI / 2) * DEG; }
  get lon() { return this.x / 6378137 * DEG; }

  setAttitude(hdg, pitch, bank) {
    const e = new Quaternion();
    this.q.setFromAxisAngle(_t.set(0, 1, 0), -hdg * RAD);
    this.q.multiply(e.setFromAxisAngle(_t.set(1, 0, 0), pitch * RAD));
    this.q.multiply(e.setFromAxisAngle(_t.set(0, 0, 1), -bank * RAD));
  }

  placeOnGround(mx, my, hdg) {
    this.x = mx; this.y = my; this.vel.set(0, 0, 0); this.om.set(0, 0, 0);
    this.gear = this.gearPos = 1; this.flap = this.flapPos = this.lastFlap = this.s.toFlap || 0; this.flapF = 1; this.slats = false;
    this.spoil = this.spoilPos = 0; this.park = true; this.in.thr = 0; this.trim = this.s.toTrim || 0;
    this.eng.forEach(e => e.n = 0);
    // appui à l'équilibre : hauteur telle que chaque roue porte sa part du poids
    const main = Math.min(...this.s.gear.map(g => g.p[1]));
    const n = this.world.normal(mx, my, _n).clone();
    const fwd = [Math.sin(hdg * RAD), -Math.cos(hdg * RAD)];
    const slope = -(n.x * fwd[0] + n.z * fwd[1]) / n.y;
    this.setAttitude(hdg, Math.atan(slope) * DEG + (this.s.groundPitch || 0), 0);
    this.pos.y = this.world.height(mx, my) - main - 0.06;
    if (this.s.helico) { this.rt = neuf(this.s); this.rt.O = this.eng[0].on ? this.s.helico.rpm * Math.PI / 30 : 0; this.rt.th = this.rt.i[0] = this.s.helico.pas[0]; }
    this.settle = 1.5; this.derive();
  }

  placeInAir(mx, my, alt, hdg, casKt, gamma = 0, flap = 0, gear = 0) {
    this.x = mx; this.y = my; this.pos.y = alt; this.om.set(0, 0, 0);
    this.flap = this.flapPos = this.lastFlap = flap; this.gear = this.gearPos = gear; this.spoil = this.spoilPos = 0;
    this.slats = !!this.s.slat1 && flap === 1 && casKt > this.s.slat1.ret; this.flapF = this.slats ? 0 : 1;
    this.park = false; this.iq = this.ip = 0;
    const atm = atmosphere(alt, this.world.dT, this.world.qnh), tas = tasFromCas(casKt * KT, atm);
    if (this.s.helico) { this.rt = enVol(this.s, atm, tas); this.in.thr = .5; this.eng.forEach(e => e.n = .6); this.setAttitude(hdg, -2, 0); this.world.windAt(alt, _w); this.vel.set(Math.sin(hdg * RAD) * tas * Math.cos(gamma * RAD), tas * Math.sin(gamma * RAD), -Math.cos(hdg * RAD) * tas * Math.cos(gamma * RAD)).add(_w); this.settle = 0; this.hold = this.gamHold = this.bankHold = null; this.derive(); Object.assign(this.d, { tas, cas: casKt, mach: tas / atm.a, alpha: 0, atm, dV: 0 }); return; }
    const Q = 0.5 * atm.rho * tas * tas, M = tas / atm.a, s = this.s;
    let lo = -0.1, hi = this.coefs(0, M, 0).as;
    for (let i = 0; i < 40; i++) {
      const a = (lo + hi) / 2, c = this.coefs(a, M, 0);
      (c.CL * Q * s.S < this.mass * G * Math.cos(gamma * RAD)) ? lo = a : hi = a;
    }
    const a = (lo + hi) / 2, c = this.coefs(a, M, 0);
    this.trim = clamp(-(s.Cm0 + s.Cma * a + c.dCm) / s.Cmde, -1, 1);
    if (s.fbw) { this.iq = this.trim; this.trim = 0; }
    const need = c.CD * Q * s.S + this.mass * G * Math.sin(gamma * RAD);
    lo = 0; hi = 1;
    for (let i = 0; i < 30; i++) {
      const t = (lo + hi) / 2;
      this.eng.reduce((T, e, k) => T + this.thrust(k, t, tas, M, atm), 0) < need ? lo = t : hi = t;
    }
    this.in.thr = (lo + hi) / 2; this.eng.forEach(e => e.n = this.in.thr);
    this.setAttitude(hdg, a * DEG + gamma, 0);
    this.world.windAt(alt, _w);
    this.vel.set(Math.sin(hdg * RAD) * tas * Math.cos(gamma * RAD), tas * Math.sin(gamma * RAD), -Math.cos(hdg * RAD) * tas * Math.cos(gamma * RAD)).add(_w);
    this.settle = 0; this.hold = null; this.gamHold = null; this.bankHold = null; this.derive();
    Object.assign(this.d, { tas, cas: casKt, mach: M, alpha: a * DEG, atm, dV: 0 });
  }

  flapVal(key) {
    const f = this.s.flaps, i = Math.min(f.length - 1, Math.floor(this.flapPos)), j = Math.min(f.length - 1, i + 1);
    const at = n => n === 1 && this.s.slat1 ? lerp(this.s.slat1[key], f[1][key], this.flapF) : f[n][key];
    return lerp(at(i), at(j), this.flapPos - i);
  }
  // Airbus : le cran 1 donne les becs seuls (CONF 1) ou becs et volets (CONF 1+F)
  get flapName() { return this.flap === 1 && this.s.slat1 && this.flapF < 0.5 ? '1' : this.s.flaps[this.flap].n; }
  // vitesse maximale d'un cran s'il était choisi maintenant
  vfe(n) { return n === 1 && this.s.slat1 && !this.onGround && (this.slats || this.flap === 0) ? this.s.slat1.v : this.s.flaps[n].v; }
  // vitesse maximale dans la configuration réelle : volets encore sortis et train
  get vmaxConf() {
    const s = this.s, n = Math.max(this.flap, Math.ceil(this.flapPos - 0.1)); let v = s.vmo;
    if (n) v = Math.min(v, n === 1 && s.slat1 && this.flapF < 0.1 ? s.slat1.v : s.flaps[n].v);
    return !s.fixedGear && this.gearPos > 0.05 ? Math.min(v, s.vle) : v;
  }
  // traînée du train pendant la manœuvre : les jambes se déploient, trappes ouvertes en plus (+14 %, mesuré sur A320 par le DLR)
  gearDrag() {
    const g = this.gearPos; if (this.s.fixedGear) return this.s.gearCD;
    return this.s.gearCD * (smooth(0.1, 0.95, g) + 0.14 * clamp(Math.min(g, 1 - g) * 10, 0, 1));
  }

  coefs(al, M, hAgl) {
    const s = this.s, b = 1 / Math.sqrt(Math.max(0.28, Math.abs(1 - Math.min(M, 0.85) ** 2)));
    const CLa = s.CLa * (M < 0.85 ? b : b * lerp(1, 0.62, smooth(0.95, 1.6, M)));
    const CL0 = s.CL0 + this.flapVal('CL'), CLm = (s.CLmax + this.flapVal('CLm')) * (1 - 0.32 * (this.ice || 0)) * (1 - 0.35 * smooth(0.45, 0.95, M));
    const as = (CLm - CL0) / CLa + 0.02, an = -(0.75 * s.CLmax + CL0) / CLa;
    const k1 = 1 / (1 + Math.exp(-(al - as - 0.06) * s.stallK)), k2 = 1 / (1 + Math.exp((al - an) * s.stallK));
    const sg = clamp(k1 + k2, 0, 1), sa = Math.sin(al), ca = Math.cos(al);
    let lin = CL0 + CLa * al;
    if (al > as - 0.05) lin = Math.min(lin, CLm + 0.02);
    const spLoss = 1 - (s.spoilCL ?? 0.55) * this.spoilPos;
    const hb = Math.max(0.05, hAgl / s.b), ge = hAgl < s.b && hAgl > 0 ? (16 * hb) ** 2 / (1 + (16 * hb) ** 2) : 1;
    // effet de sol : traînée induite réduite, un peu plus de portance et nez plus lourd près du sol
    const CL = (lin * (1 - sg) + 2 * sa * ca * Math.abs(sa) * 1.1 * sg) * spLoss * (1 + 0.2 * (1 - ge));
    const wave = M < s.Mcr ? 0 : s.supersonic ? s.wave * smooth(s.Mcr, 1.1, M) * (M > 1.1 ? Math.pow(1.1 / M, 0.6) : 1) : 14 * (M - s.Mcr) ** 2 + 60 * (M - s.Mcr) ** 3;
    const gCD = this.gearDrag(), CD = s.CD0 * (1 + 0.9 * (this.ice || 0)) + s.k * CL * CL * lerp(0.35, 1, ge) + this.flapVal('CD') + gCD + s.spoilCD * this.spoilPos + wave + sg * 1.6 * sa * sa;
    return { CL, CD, sg, dCm: this.flapVal('Cm') + 0.04 * this.spoilPos - 0.06 * (1 - ge) * Math.max(0, CL), as, CLa };
  }

  // Poussée (N) du moteur k, commande n (0..1), vitesse vraie, Mach, atmosphère.
  puissance(e, atm) { const sig = atm.rho / 1.225; return e.P * (e.type === 'piston' ? Math.max(0, sig - (1 - sig) / 7.55) : Math.min(1, sig * e.flat)); } // puissance disponible à l'altitude (W)
  thrust(k, n, tas, M, atm) {
    const e = this.s.engines[k], sig = atm.rho / 1.225;
    if (e.type === 'piston' || e.type === 'turboprop') {
      const P = this.puissance(e, atm) * (0.03 + 0.97 * n), Ts = e.Ts * Math.pow(Math.max(0, P / e.P), 0.75) * Math.pow(sig, 0.3);
      const v0 = e.eta * P / Math.max(1, Ts), v = Math.max(0, tas);
      const drag = e.windmill * 0.5 * atm.rho * v * v * (1 - n) ** (e.windN || 3);
      return e.eta * P / Math.cbrt(v ** 3 + v0 ** 3 + 1) * (1 - 0.5 * smooth(0.6, 0.85, M)) - drag;
    }
    const lapse = Math.pow(sig, e.lapse) * (1 - e.kM * M + e.kM2 * M * M);
    return e.T * lapse * (e.idle + (1 - e.idle) * Math.pow(n, 1.35)) * (1 - 0.35 * Math.min(1, M) * (n < 0.05 ? 1 : 0)) + (e.ab || 0) * this.ab * Math.pow(sig, 0.75) * (1 + 0.9 * Math.min(1, M));
  }

  get ab() { return this.abR; }
  set ab(v) { this.abC = v; }

  derive() {
    const d = this.d || (this.d = { tas: 0, cas: 0, mach: 0, alpha: 0, beta: 0, dV: 0, wind: 0, as: 15 });
    _fw.set(0, 0, -1).applyQuaternion(this.q);
    _sd.set(1, 0, 0).applyQuaternion(this.q);
    const up = _t.set(0, 1, 0).applyQuaternion(this.q);
    d.pitch = Math.asin(clamp(_fw.y, -1, 1)) * DEG;
    d.hdg = wrap360(Math.atan2(_fw.x, -_fw.z) * DEG);
    d.bank = Math.atan2(-_sd.y, up.y) * DEG;
    d.gs = Math.hypot(this.vel.x, this.vel.z);
    d.trk = d.gs > 1 ? wrap360(Math.atan2(this.vel.x, -this.vel.z) * DEG) : d.hdg;
    d.vs = this.vel.y;
    d.alt = this.pos.y;
    d.gnd = this.world.height(this.x, this.y);
    d.agl = d.alt - d.gnd;
    d.ra = d.agl + Math.min(...this.s.gear.map(g => g.p[1])); // hauteur des roues
    return d;
  }

  step(dt) {
    if (this.crashed || this.freeze) return;
    this.acc = Math.min(this.acc + dt, 0.12);
    while (this.acc >= DT) { this.acc -= DT; this.sub(DT); if (this.crashed) break; }
    this.derive();
  }

  // Coque d'hydravion : elle flotte, puis déjauge. Poussée d'Archimède, portance de planage en V², traînée avec sa bosse vers 20 nœuds, dérive et ballonnets.
  coque(dt) {
    const s = this.s, d = this.d, w = this.world, sc = scaleAt(this.y), V = d.gs, H = w.height(this.x, this.y), vent = d.wind || 0, t = this.time; let bas = 0, n = 0, choc = 0;
    { const m = this.payload ?? 0; this.pris = lerp(this.pris || 0, clamp((m - (this.pl0 ?? m)) / dt, 0, 700), Math.min(1, dt * 2)); this.pl0 = m; } // eau embarquée par les écopes (kg/s)
    for (const g of s.flot) {
      _p.set(...g.p).applyQuaternion(this.q); const gx = this.x + _p.x / sc, gy = this.y - _p.z / sc;
      const houle = Math.min(0.3, vent * 0.016) * (Math.sin(gx * sc * 0.16 + t * 1.25) + 0.6 * Math.sin(gy * sc * 0.21 - t * 1.6)) * (1 - 0.6 * smooth(5, 25, V)), h = H + houle - (this.pos.y + _p.y);
      if (h <= 0) continue; n++; if (!g.w) bas = Math.max(bas, h);
      _v.copy(this.om); _t.set(...g.p); _v.cross(_t).applyQuaternion(this.q).add(this.vel); _fw.set(0, 0, -1).applyQuaternion(this.q).setY(0).normalize(); _sd.set(-_fw.z, 0, _fw.x);
      const vf = _v.dot(_fw), vs = _v.dot(_sd), vn = _v.y, e = Math.min(1, h / 0.35), q = 512 * vf * vf;
      if (!this.eau0) choc = Math.max(choc, -vn);
      const N = clamp(g.K * h * (1 + 0.5 * h) + q * g.a * Math.min(h, 0.8) * 0.24 - (g.K * 0.9 + 1400 * g.a * Math.abs(vf)) * e * vn, g.w ? 0 : -0.03 * this.mass * G * e, this.mass * G * 4); // l'eau retient un peu la coque quand elle s'arrache
      const mu = 0.012 + 0.16 * smooth(2, 10, V) * (1 - 0.45 * smooth(12, 30, V)) + 0.14 * smooth(40, 52, V);
      const st = g.dir ? clamp(this.in.yaw, -1, 1) * 0.5 * (1 - 0.85 * smooth(6, 20, V)) : 0, der = clamp((vs / (Math.abs(vf) + 1.5)) + st, -1, 1); // gouvernail marin lié au palonnier
      const Fx = -Math.sign(vf) * Math.min(Math.abs(vf) * this.mass * 0.4, Math.max(0, N) * mu + 30 * g.a * h * vf * vf), Fy = -Math.max(0, N) * (g.w ? 0.05 : 0.5) * der;
      _t.set(0, N, 0).addScaledVector(_fw, Fx).addScaledVector(_sd, Fy); _f.add(_t); _p.cross(_t).applyQuaternion(_qi); _m.add(_p);
    }
    this.enfonce = bas; this.surEau = n > 0 && bas > 0.02; if (!this.surEau) { if (!n) this.eau0 = false; return; }
    if (this.pris > 5) { _fw.set(0, 0, -1).applyQuaternion(this.q); _f.addScaledVector(_fw, -this.pris * Math.max(0, this.vel.dot(_fw))); } // l'eau ramassée est accélérée jusqu'à la vitesse de l'avion
    if (!this.eau0) { this.eau0 = true; this.amerri = { sink: choc, cas: d.cas, t, new: true }; if (choc > s.maxSink * 0.9) return this.crash("Impact trop violent avec l'eau à " + Math.round(choc / FT * 60) + ' ft/min'); }
    if (V > 15 && this.gearPos > 0.3) return this.crash("Amerrissage train sorti : l'avion s'est retourné");
    if (V > 22 && d.pitch < -4) return this.crash("Le nez a planté dans l'eau : garde 5° à cabrer");
  }

  // Turbulence de Dryden (MIL-F-8785C) : tourbillons petits et vifs près du sol, longs plus haut. Forte sous les cumulus, faible au-dessus de la couche brassée par le soleil.
  souffle(dt, agl) {
    const g = this.gust, W = this.gustW, V = Math.max(20, this.vel.length()), b = this.s.b, h = clamp(agl, 3, 305), n = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
    const L = agl < 305 ? h / Math.pow(0.177 + 0.0027 * h, 1.2) : 533, Lw = Math.max(15, lerp(h, 533, smooth(305, 610, agl))), sig = Math.max((this.world.meca || 0) * (1 - smooth(150, 600, agl)), (this.world.turb + (this.world.rotor || 0)) * (agl < 900 ? lerp(1.6, 2, agl / 900) : lerp(2, 0.5, smooth(900, 3000, agl))) * (1 - 0.4 * smooth(6000, 11000, agl))); // près du sol, au moins un dixième du vent
    const kh = Math.sqrt(2 * dt * V / L), kw = Math.sqrt(2 * dt * V / Lw); g.x += -g.x * dt * V / L + sig * kh * n(); g.z += -g.z * dt * V / L + sig * kh * n(); g.y += -g.y * dt * V / Lw + sig * kw * n();
    // tourbillons plus petits que l'avion : ils le font rouler, cabrer et lacet, d'autant plus que ses ailes sont courtes
    const wb = Math.PI * V / (4 * b), sp = sig * clamp(Math.sqrt(agl / 60), 0.35, 1) * Math.sqrt(0.8 * Math.PI ** 2 / (8 * b)) * Math.pow(Math.PI / (4 * b), 1 / 6) / Math.cbrt(Lw), kp = Math.sqrt(2 * dt * wb); W.z += -W.z * dt * wb + sp * kp * n(); W.x += -W.x * dt * wb + sp * 0.5 * kp * n(); W.y += -W.y * dt * wb + sp * 0.5 * kp * n();
  }

  sub(dt) {
    const s = this.s, d = this.d, w = this.world, I = s.I;
    this.time += dt;
    const atm = atmosphere(this.pos.y, w.dT, w.qnh);
    // --- vent et turbulence (bruit filtré, échelle liée à la hauteur)
    w.windAt(this.pos.y, _w); if (this.asc) _w.y += this.asc; // ascendance (planeur)
    const agl = Math.max(1, this.pos.y - d.gnd); this.souffle(dt, agl);
    _air.copy(this.vel).sub(_w).sub(this.gust); _air.y += this.gust.y * (1 - Math.min(1, Math.sqrt(agl / 60))); // le sol arrête l'air vertical : les tourbillons y sont petits et brefs
    _qi.copy(this.q).invert(); _air.applyQuaternion(_qi);
    const u = -_air.z, v = _air.x, wz = -_air.y, tas = Math.max(0.1, _air.length());
    const al = tas > 2 ? Math.atan2(wz, u) : 0, be = tas > 2 ? Math.asin(clamp(v / tas, -1, 1)) : 0;
    const M = tas / atm.a, Q = 0.5 * atm.rho * tas * tas;
    const p = -this.om.z, qq = this.om.x, r = -this.om.y;
    d.tas = tas; d.mach = M; d.cas = casFrom(M, atm.p) / KT; d.alpha = al * DEG; d.beta = be * DEG; d.atm = atm;
    d.wind = _w.length();

    // --- systèmes lents
    const cl0 = this.flapVal('CL'), cm0 = this.flapVal('Cm');
    if (s.slat1) {
      if (this.flap !== this.lastFlap) { if (this.flap === 1) this.slats = !this.onGround && d.cas > 100 && (this.lastFlap === 0 || d.cas > s.slat1.ret); this.lastFlap = this.flap; }
      if (this.flap === 1 && !this.slats && d.cas > s.slat1.ret) this.slats = true;              // rentrée automatique des volets
      if (this.flap === 1 && this.slats && s.slat1.ext && d.cas < s.slat1.ext) this.slats = false; // A350 : sortie automatique
      this.flapF += clamp((this.flap === 1 && this.slats ? 0 : 1) - this.flapF, -dt / s.flapT, dt / s.flapT);
    }
    const B = this.bloc; if (!(B && B.volets)) { const k = this.hyd ? this.hyd.volets : 1; this.flapPos += clamp(this.flap - this.flapPos, -dt / s.flapT * k, dt / s.flapT * k); }
    if (!s.fixedGear && !(B && (B.train && this.gear || B.gravite && !this.gear))) { const k = this.hyd && !(B && B.gravite) ? this.hyd.train : 1; this.gearPos += clamp(this.gear - this.gearPos, -dt / s.gearT[1] * k, dt / s.gearT[0] * k); }
    // Aide au pilotage (avions sans commandes électriques) : quand les volets bougent, l'assiette tenue suit la portance
    // gagnée ou perdue et le compensateur accompagne, comme un pilote qui garde sa trajectoire.
    if (this.assist && !s.fbw && !(this.law && this.law.q !== undefined) && !this.onGround) {
      const da = -(this.flapVal('CL') - cl0) / s.CLa;
      if (da) { if (this.hold !== null) this.hold += da * DEG; this.trim = clamp(this.trim - (s.Cma * da + this.flapVal('Cm') - cm0) / s.Cmde, -0.8, 0.8); }
    }
    // aérofreins sol : sortent au toucher ou au décollage interrompu (plus de 72 kt), rentrent dès que les gaz sont remis. Les inverseurs les sortent aussi, armés ou non
    if ((this.armed && this.in.thr < 0.12 || this.reverse && s.autobrake) && this.wheels > 1 && d.gs > 37) { this.spoil = 1; this.spAuto = true; }
    else if (this.wheels && this.spoil && this.in.thr > 0.5 && !this.reverse || this.spAuto && !this.wheels && this.in.thr > 0.3 && !this.reverse) { this.spoil = 0; this.spAuto = false; }
    this.spoilPos += clamp(this.spoil - this.spoilPos, -dt / 1.2, dt / 0.8);
    const c = this.coefs(al, M, agl);
    d.as = c.as * DEG; this.stall = tas > 12 && !this.onGround ? smooth(c.as - 0.07, c.as - 0.015, al) : 0;
    this.stalled = c.sg > 0.4 && !this.onGround;

    const inp = this.in, onG = this.wheels > 0;
    if (s.helico) { const flow = rotor(this, dt, atm, _air, _f, _m, agl); this.flow = flow; this.fuel = Math.max(0, this.fuel - flow * dt); } else {
    // --- lois de commande
    const dq = this.dq || 0, effE = Math.max(0.02, (Q + dq) * s.S * s.c * s.Cmde / I[1]), effA = Math.max(0.02, Q * s.S * s.b * s.Clda / I[0]);
    let e, a, rud = inp.yaw;
    const inE = qc => {
      const eq = qc - qq;
      if (!(Math.abs(this.sf.e) >= 0.98 && Math.sign(eq) === Math.sign(this.sf.e))) this.iq = clamp(this.iq + 6 * eq / effE * dt, -1, 1);
      return clamp(3.2 * eq / effE + this.iq, -1, 1);
    }, inA = pc => {
      const ep = pc - p;
      if (!(Math.abs(this.sf.a) >= 0.98 && Math.sign(ep) === Math.sign(this.sf.a))) this.ip = clamp(this.ip + 3 * ep / effA * dt, -0.6, 0.6);
      return clamp(2.4 * ep / effA + this.ip, -1, 1);
    };
    const cphi = Math.cos(d.bank * RAD), cth = Math.cos(d.pitch * RAD), gv = G / Math.max(tas, 25);
    // Airbus, sous 50 ft à l'atterrissage : l'assiette est mémorisée, puis baisse seule de 2° en 8 s à partir de 30 ft. Il faut tirer pour arrondir.
    const ra = d.ra;
    if (onG || ra > 100 * FT) { this.arrArm = !onG; this.arr0 = null; } else if (s.fbw && s.fbw.flare && this.arrArm && this.arr0 == null && ra < 50 * FT && this.vel.y < 0) { this.arr0 = d.pitch; this.arrT = 0; }
    if (this.arr0 != null && ra < 30 * FT) this.arrT = Math.min(8, this.arrT + dt);
    const law = this.law && !(onG && !this.law.ground) ? this.law : null, lq = law && law.q !== undefined, lp = law && law.p !== undefined; // pilote auto sur un axe ou sur les deux
    if (lq && lp) {
      e = inE(law.q); a = inA(law.p); this.hold = null; this.trimFrom = true;
      if (law.rud !== undefined) rud = law.rud;
    } else if (s.fbw && !onG && d.agl > 3) {
      // Commande de vol électrique : facteur de charge au manche, protections d'incidence et d'inclinaison
      const F = s.fbw, st = inp.pitch;
      const bankC = clamp(Math.abs(d.bank) > 33 && F.bankMax < 90 ? 1 / Math.cos(33 * RAD) : 1 / Math.max(0.45, Math.abs(cphi)), 1, 2.2);
      let nz = (cphi > 0 && F.bankMax < 90 ? bankC : cphi) * Math.min(cth, 1) + (st > 0 ? st * (F.gMax - 1) : st * (1 - F.gMin));
      if (F.bankMax < 90) { // protections d'assiette
        if (d.pitch > 25) nz = Math.min(nz, 1 - (d.pitch - 25) * 0.1);
        if (d.pitch < -13) nz = Math.max(nz, 1 + (-13 - d.pitch) * 0.1);
        if (d.cas > s.vmo + 6) nz += (d.cas - s.vmo - 6) * 0.02;
      }
      const gam = Math.asin(clamp(this.vel.y / tas, -1, 1));
      if (Math.abs(st) < 0.04 && cphi > 0.3 && Math.abs(gam) < 1.2) { // manche au neutre : garde la trajectoire
        if (this.gamHold === null) { if (Math.abs(qq - gv * (nz - cphi * cth)) < 0.02) this.gamHold = gam; } else nz += clamp((this.gamHold - gam) * 1.2 / gv, -0.3, 0.3);
      } else this.gamHold = null;
      let qc = gv * (nz - cphi * cth);
      const aMax = Math.min(c.as - 0.035, F.aMax * RAD);
      qc = Math.min(qc, (aMax - al) * 1.8);
      let pc = inp.roll * F.pMax * RAD;
      if (F.bankMax < 90) {
        if (Math.abs(inp.roll) < 0.04) { if (this.bankHold === null) this.bankHold = clamp(d.bank, -33, 33); pc = clamp((this.bankHold - d.bank) * 0.8, -12, 12) * RAD; }
        else { this.bankHold = null; const lim = 67 * Math.abs(inp.roll); if (Math.abs(d.bank) > 33 && Math.sign(d.bank) === Math.sign(inp.roll)) pc = clamp((Math.sign(inp.roll) * Math.max(33, lim) - d.bank) * RAD, -F.pMax * RAD, F.pMax * RAD); }
      }
      if (this.arr0 != null) { this.gamHold = null; qc = Math.min(clamp((this.arr0 - this.arrT / 4 + st * (st > 0 ? 11 : 6) - d.pitch) * 1.3, -4, 4) * RAD, (aMax - al) * 1.8); }
      if (lq) this.gamHold = null; if (lp) this.bankHold = null;
      e = inE(lq ? law.q : qc); a = inA(lp ? law.p : pc); if (s.supersonic && !lp) a = clamp(a - pc * s.Clp * s.b / (2 * Math.max(40, tas)) / s.Clda, -1, 1);
    } else {
      if (!lq && (this.trimFrom || (s.fbw && !onG))) { if (!s.fbw) this.trim = clamp(this.sf.e, -0.9, 0.9); this.trimFrom = false; }
      if (s.fbw && onG) { this.iq = lerp(this.iq, this.trim, dt * 0.8); this.ip *= 1 - dt * 2; }
      else if (!s.fbw) { if (!lq) this.iq = this.trim; if (!lp) this.ip = 0; }
      // manche direct : l'effort augmente avec la vitesse. À fond, il donne au plus 3 g de mieux, au lieu de braquer toute la profondeur comme à l'atterrissage
      const eff = s.fbw ? 1 : clamp(3 * this.mass * G * (-s.Cma) / (s.Cmde * s.CLa * Math.max(1, Q) * s.S), 0.15, onG ? 1 : lerp(1, 0.75, smooth(8, 30, d.ra || 0))), ex = eff * Math.sign(inp.pitch) * Math.pow(Math.abs(inp.pitch), 1.3), ax = Math.sign(inp.roll) * Math.pow(Math.abs(inp.roll), 1.3);
      // aide au compensateur : garde l'assiette quand le manche est au neutre
      if (this.assist && !onG && !s.fbw && d.agl > 5 && !lq) {
        if (Math.abs(inp.pitch) < 0.05) {
          if (this.hold === null) { if (Math.abs(qq) < 0.03) { this.hold = d.pitch; this.holdV = d.cas; } }
          const qc = clamp(((this.hold === null ? d.pitch : this.hold + (this.vitTenue ? 0 : clamp((d.cas - this.holdV) * 0.14, -5, 5))) - d.pitch) * RAD * 0.8, // stabilité en vitesse : le nez baisse quand elle tombe, remonte quand elle augmente
            -0.06, 0.06);
          if (this.stall < 0.5) this.trim = clamp(this.trim + clamp((qc - qq) * 0.9 / Math.max(effE, 1), -0.25, 0.25) * dt * 2.2, -0.8, 0.8);
        } else this.hold = null;
      }
      if (this.assist && !onG && !s.fbw && Math.abs(inp.roll) < 0.04 && d.agl > 5) { // garde l'inclinaison, revient à plat sous 6°
        if (this.bankHold === null) { if (Math.abs(p) < 0.12) this.bankHold = Math.abs(d.bank) < 6 ? 0 : d.bank; }
        const pc = this.bankHold === null ? 0 : clamp((this.bankHold - d.bank) * 0.7, -5, 5) * RAD;
        this.ipM = clamp((this.ipM || 0) + 1.5 * (pc - p) / effA * dt, -0.3, 0.3); a = clamp(1.6 * (pc - p) / effA + this.ipM, -0.45, 0.45);
      } else { this.bankHold = null; a = ax + (this.assist && !onG ? this.ipM || 0 : 0); }
      e = ex + this.trim - (this.assist ? qq * 0.3 / Math.max(1, effE) : 0);
      if (lq) { e = inE(law.q); this.hold = null; this.trimFrom = true; }
      if (lp) { a = inA(law.p); this.bankHold = null; this.ipM = clamp(this.ip, -0.3, 0.3); }
    }
    // coordination automatique et amortisseur de lacet
    if ((this.assist || s.fbw || this.law) && !onG) rud += clamp(be * 2.0 - (r - gv * Math.sin(d.bank * RAD)) * 0.6, -0.35, 0.35);
    if ((this.assist || this.law) && s.swirl) rud += s.swirl * dq / (Q + dq + 1); // l'aide et le pilote automatique compensent le souffle de l'hélice
    const rate = dt * s.servo;
    this.sf.e += clamp(clamp(e, -1, 1) - this.sf.e, -rate, rate);
    this.sf.a += clamp(clamp(a, -1, 1) - this.sf.a, -rate, rate);
    this.sf.r += clamp(clamp(rud, -1, 1) - this.sf.r, -rate, rate);

    // --- forces aérodynamiques
    const S = this.sf, b2 = s.b / (2 * tas), c2 = s.c / (2 * tas);
    const pg = p + this.gustW.z, qg = qq + this.gustW.x, rg = r + this.gustW.y;
    const CLt = c.CL + s.CLde * S.e, CD = c.CD + 0.02 * Math.abs(be) + 0.004 * (S.a * S.a + S.r * S.r);
    const L = Q * s.S * CLt, D = Q * s.S * CD, Y = Q * s.S * (s.CYb * be - s.CYdr * S.r);
    const sa = Math.sin(al), ca = Math.cos(al);
    _f.set(Y - D * Math.sin(be), L * ca + D * sa, -(L * sa - D * ca * Math.cos(be)));
    const loss = 1 - 0.75 * c.sg;
    const drop = c.sg * s.wingDrop * (Math.sin(this.time * 1.7) * 0.5 + be * 6 + p * 0.6);
    const Cl = s.Clb * be + (s.Clp * loss) * pg * b2 + s.Clr * CLt * rg * b2 + s.Clda * S.a * loss + s.Cldr * S.r + drop + (this.ice || 0) * 0.0035 * Math.sin(this.time * 0.07 + 1); // givre jamais égal sur les deux ailes
    const Cm = s.Cm0 + s.Cma * al + c.dCm + s.Cmq * qg * c2 + s.Cmde * S.e * (1 - 0.3 * c.sg) - c.sg * 0.12;
    const Cn = s.Cnb * be + s.Cnr * rg * b2 - s.Cnda * S.a * CLt + s.Cndr * S.r + s.Cnp * CLt * pg * b2;
    const Mx = Q * s.S * s.b * Cl, My = Q * s.S * s.c * Cm, Mz = Q * s.S * s.b * Cn; // roulis, tangage, lacet
    _m.set(My, -Mz, -Mx);
    // souffle de l'hélice sur la queue : gouvernes efficaces dès l'arrêt, et nez tiré à gauche
    if (dq > 1) { _m.x += dq * s.S * s.c * (s.Cmde * S.e + s.Cmq * qg * c2 * 0.5); _m.y -= dq * s.S * s.b * (s.Cndr * (S.r - s.swirl) + s.Cnr * rg * b2 * 0.5); }

    if (this.deseq && !onG) _m.z -= this.deseq; // carburant plus lourd d'un côté
    // --- moteurs
    let flow = 0, sfl = 0;
    { const pret = this.abC > 0 && this.fuel > 0 && this.eng.some(e => e.on && !e.fail && e.n > .9); this.abR += clamp((pret ? this.abC : 0) - this.abR, -dt * 2.5, dt * .55); } // la postcombustion s'allume quand le moteur est au plein gaz sec, et monte en 2 s
    this.eng.forEach((en, k) => {
      const E = s.engines[k];
      if (en.dem) { if (!en.att) en.dem += dt / (en.dur || (E.type === 'jet' ? 24 : E.type === 'turboprop' ? 18 : 2.2)); en.r = Math.min(1, regime(E.type, en.dem)); if (en.dem >= 1) { en.on = true; en.n = 0; en.dem = 0; } } else if (en.on && this.fuel > 0) en.r = 1; else en.r *= Math.exp(-dt / (E.type === 'piston' ? .7 : 7)); // r : rotation, 1 au ralenti
      const has = this.fuel > 0 && en.on && !en.fail;
      const tgt = has ? inp.thr * (this.reg ?? 1) : 0, tc = E.type === 'jet' ? lerp(2.6, 0.9, en.n) * (E.spool || 1) : E.type === 'turboprop' ? 0.9 : 0.35;
      en.n += (tgt - en.n) * Math.min(1, dt / tc);
      let T = has ? this.thrust(k, en.n, u, M, atm) * (1 - 0.18 * (this.ice || 0)) * (1 - (this.carb || 0)) : -E.drag * Q;
      if (this.reverse && (onG || this.surEau) && has && !E.norev) T = -(E.type === 'jet' ? 0.38 : 0.3) * Math.abs(this.thrust(k, Math.max(en.n, this.reverse * 0.8), Math.min(u, 60), M, atm));
      en.T = T;
      _f.z -= T;
      _m.x += -T * (E.p[1] - s.cgY) * -1 * -1;          // bras de levier vertical
      _m.y += T * E.p[0];
      if (E.type === 'piston' || E.type === 'turboprop') { // couple et souffle d'hélice
        const pw = E.P * en.n; _m.z += s.torque * pw / Math.max(30, 2 * Math.PI * E.rpm / 60) ;
        if (E.disc) sfl += Math.max(0, T) / E.disc * E.queue;
        _m.y += s.pfactor * T * Math.max(0, al) * 1.2;
      }
      flow += has ? E.sfc * (E.type === 'jet' ? Math.max(E.T * .047 * Math.pow(atm.rho / 1.225, .35), Math.abs(T)) : this.puissance(E, atm) * Math.max(E.type === 'piston' ? .07 : .22, en.n)) / 1000 + (E.ab ? this.ab * E.ab / 1000 * E.sfcAb : 0) : 0; // débit de ralenti des réacteurs, puissance réelle à l'altitude pour les hélices
    });
    this.dq = sfl; flow *= this.riche || 1; if (this.sys && this.sys.apu > .2) flow += E0(s); this.flow = flow; this.fuel = Math.max(0, this.fuel - flow * dt);
    this.g = _f.y / (this.mass * G);

    }
    // --- poids, puis roues dans le repère monde
    _f.applyQuaternion(this.q); _f.y -= this.mass * G;
    if (this.cable) this.cable(dt, _f, _m, _qi); // treuil ou remorqueur (planeur)
    const sc = scaleAt(this.y); let wheels = 0, sinkMax = 0;
    const eau = s.flot && w.eau && this.pos.y - d.gnd < 12 && w.eau(this.x, this.y); // hydravion au-dessus de l'eau
    s.gear.forEach((gr, k) => {
      if (eau || this.gearPos < 0.95 && !s.fixedGear) { this.comp[k] = 0; return; }
      _p.set(gr.p[0], gr.p[1], gr.p[2]).applyQuaternion(this.q);
      const gx = this.x + _p.x / sc, gy = this.y - _p.z / sc; let h = w.height(gx, gy) - (this.pos.y + _p.y);
      const hard = h > -0.05 ? w.surface ? w.surface(gx, gy) : 1 : 1; if (h > -0.05) h += bosse(gx, gy) * (hard ? 1 : 6); // inégalités du sol : la piste vibre un peu, l'herbe secoue
      if (h <= 0) { this.comp[k] = 0; return; }
      wheels++;
      _v.copy(this.om); _t.set(gr.p[0], gr.p[1], gr.p[2]); _v.cross(_t).applyQuaternion(this.q).add(this.vel);
      w.normal(gx, gy, _n);
      const vn = _v.dot(_n), K = gr.k * this.mass * G, C = gr.c * this.mass;
      if (this.comp[k] === 0 && -vn > sinkMax) sinkMax = -vn;
      this.comp[k] = h;
      const N = clamp(K * h * (1 + 1.5 * h) - C * vn, 0, this.mass * G * 5);
      // axes du pneu
      const st = gr.steer ? clamp(inp.yaw, -1, 1) * gr.steer * RAD * (1 - 0.92 * smooth(4, 45, d.gs)) : 0;
      _fw.set(Math.sin(st), 0, -Math.cos(st)).applyQuaternion(this.q); _fw.addScaledVector(_n, -_fw.dot(_n)).normalize();
      _sd.crossVectors(_fw, _n);
      const vf = _v.dot(_fw), vs = _v.dot(_sd);
      const br = gr.patin ? 1 : gr.brake ? Math.max(this.park ? 1 : 0, clamp(inp.brake * (this.bloc && this.bloc.frein !== undefined ? this.bloc.frein : 1) * (this.hyd ? this.hyd.frein : 1), 0, 1)) : 0;
      const mu = (hard ? 0.75 : 0.45) * (w.mu ?? (w.wet ? 0.65 : 1)), roll = (hard ? 0.016 : 0.055) + br * mu * (s.frein || 0.62);
      const Fx = -N * roll * clamp(vf / 0.25, -1, 1), slip = Math.atan2(vs, Math.abs(vf) + 0.6);
      const Fy = -N * mu * clamp(slip / 0.14, -1, 1);
      const cap = Math.min(1, mu * N / (Math.hypot(Fx, Fy) + 1));
      _t.copy(_n).multiplyScalar(N).addScaledVector(_fw, Fx * cap).addScaledVector(_sd, Fy * cap);
      _f.add(_t);
      _p.cross(_t).applyQuaternion(_qi); _m.add(_p);
    });
    if (wheels && !this.wheels && this.time > 1 && !this.settle) this.touch = { sink: Math.max(0, -this.vel.y), sinkRel: sinkMax, cas: d.cas, pitch: d.pitch, bank: d.bank, g: 0, x: this.x, y: this.y, t: this.time, new: true };
    if (this.touch && this.time - this.touch.t < 1.2) this.touch.g = Math.max(this.touch.g, this.gLoad || 1);
    if (sinkMax > s.maxSink * (this.pont ? 1.3 : 1) && !this.settle) this.crash('Impact trop violent : train cassé à ' + Math.round(sinkMax / FT * 60) + ' ft/min');
    this.wheels = wheels; this.onGround = wheels > 0;
    if (this.settle) this.settle = Math.max(0, this.settle - dt);

    // --- hydravion : coque et ballonnets dans l'eau
    this.surEau = false; if (eau) this.coque(dt);
    // --- structure : toute autre partie qui touche
    for (const h of s.hull) { if (this.pont && h[3] === 't') continue; // appontage cabré, sans arrondi : la tuyère passe au ras du pont
      if (eau && (h[1] < 0 || h[3] === 'w') && this.enfonce < 2.2) continue; // l'eau porte la coque
      _p.set(h[0], h[1], h[2]).applyQuaternion(this.q);
      const dep = w.height(this.x + _p.x / sc, this.y - _p.z / sc) - (this.pos.y + _p.y);
      if (dep > 0) {
        if (this.vel.y < -4 || d.gs > 25 && h[3] !== 't' || dep > 1.5) { this.crash(d.gs > 25 && h[3] === 'w' ? "L'aile a touché le sol" : 'Collision avec le sol'); return; }
        const N = this.mass * G * 3 * Math.min(1, dep * 3) + this.mass * 2 * Math.max(0, -this.vel.y);
        _t.set(-this.vel.x, 0, -this.vel.z).normalize().multiplyScalar(N * 0.4 * Math.min(1, d.gs)); _t.y = N;
        _f.add(_t); _p.cross(_t).applyQuaternion(_qi); _m.add(_p);
      }
    }
    if (this.crashed) return;
    _v.copy(_f).applyQuaternion(_qi).multiplyScalar(1 / (this.mass * G)).add(_t.set(0, 1, 0).applyQuaternion(_qi)); this.gLoad = _v.y;
    this.tete(dt, _v); // accélérations ressenties par le corps, en g

    // --- intégration
    const om = this.om, Ix = I[1], Iy = I[2], Iz = I[0], mr = this.mass / s.Imass;
    const ax = (_m.x / mr - (Iz - Iy) * om.y * om.z) / Ix, ay = (_m.y / mr - (Ix - Iz) * om.z * om.x) / Iy, az = (_m.z / mr - (Iy - Ix) * om.x * om.y) / Iz;
    om.x = clamp(om.x + ax * dt, -6, 6); om.y = clamp(om.y + ay * dt, -6, 6); om.z = clamp(om.z + az * dt, -8, 8);
    const old = this.vel.dot(_fw.set(0, 0, -1).applyQuaternion(this.q));
    this.vel.addScaledVector(_f, dt / this.mass);
    d.dV = lerp(d.dV || 0, (this.vel.dot(_fw) - old) / dt, 0.01);
    this.x += this.vel.x * dt / sc; this.y -= this.vel.z * dt / sc; this.pos.y += this.vel.y * dt;
    _q.set(om.x, om.y, om.z, 0).premultiply(this.q);
    this.q.x += 0.5 * _q.x * dt; this.q.y += 0.5 * _q.y * dt; this.q.z += 0.5 * _q.z * dt; this.q.w += 0.5 * _q.w * dt;
    this.q.normalize();
    this.overspeed = d.cas > this.vmaxConf + 4 || (s.mmo && M > s.mmo + 0.01);
    if (d.cas > s.vmo * 1.22) this.crash('Rupture en vol : vitesse excessive (' + Math.round(d.cas) + ' kt)');
    if (Math.abs(this.g) > s.gBreak) this.crash('Rupture en vol : facteur de charge de ' + this.g.toFixed(1) + ' g');
    // attitude à jour pour les lois de commande
    _fw.set(0, 0, -1).applyQuaternion(this.q); _sd.set(1, 0, 0).applyQuaternion(this.q); _t.set(0, 1, 0).applyQuaternion(this.q);
    d.pitch = Math.asin(clamp(_fw.y, -1, 1)) * DEG; d.bank = Math.atan2(-_sd.y, _t.y) * DEG;
    d.agl = this.pos.y - d.gnd; d.gs = Math.hypot(this.vel.x, this.vel.z);
  }
  // Tête du pilote : posée sur un buste souple, elle part à l'opposé des accélérations et revient en oscillant une fois. Positions en mètres dans la cabine.
  tete(dt, n) {
    const T = this.tt || (this.tt = { x: 0, y: 0, z: 0, u: 0, v: 0, w: 0, p: 0, r: 0 }), bf = (this.stall > 0.1 ? this.stall * 0.5 : 0) + (this.onGround ? 0 : (this.spoilPos || 0) * 0.06), h = () => bf ? (Math.random() - 0.5) * 6 * bf : 0, k = 260, c = 14;
    T.u += (-clamp(n.x, -1, 1) * 9.8 + h() - k * T.x - c * T.u) * dt; T.v += (-clamp(n.y - 1, -1.5, 2) * 9.8 + h() * 1.5 - k * T.y - c * T.v) * dt; T.w += (-clamp(n.z, -1, 1) * 9.8 - k * T.z - c * T.w) * dt; T.x += T.u * dt; T.y += T.v * dt; T.z += T.w * dt;
    T.p += (-T.p / 0.3 - this.om.x * 0.22) * dt; T.r += (-T.r / 0.3 - this.om.z * 0.22) * dt; // le regard suit l'horizon un instant avant de suivre la cabine
  }
  crash(why) { if (!this.crashed) { this.crashed = why; this.derive(); } }
}
