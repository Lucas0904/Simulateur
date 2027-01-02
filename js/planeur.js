// Vol à voile : aérofreins à la manette, treuil, remorqueur, ascendances et variomètre.
import * as THREE from '../vendor/three.module.min.js';
import { RAD, DEG, KT, FT, G, clamp, lerp, smooth, wrap180, offset, scaleAt } from './geo.js';
import { thermique, pente, chaleur } from './ascendances.js';
import { PLANES } from './planes.js';

const V = () => new THREE.Vector3(), a_ = V(), b_ = V(), c_ = V(), d_ = V(), n_ = V(), m_ = V();
const CROCHET = { treuil: [0, -.52, -.12], remorque: [0, -.42, -2.3] }, NEZ = [0, 0, 4.1]; // crochets du planeur, queue du remorqueur
const CABLE = 50, KC = 2200, CC = 900; // câble de remorquage : longueur (m), raideur (N/m), amortissement

// Physique du lancement, sans affichage : sert aussi à tests/planeur.mjs
export class Lancement {
  constructor(f, mode, monde, { len = 1000 } = {}) { // mode : 'treuil' ou 'remorque'
    this.f = f; this.mode = mode; this.w = monde; this.hdg = f.d.hdg; this.ph = 'pret'; this.t = 0; this.T = 0; this.x0 = f.x; this.y0 = f.y; this.e0 = f.d.gnd; this.len = len;
    if (mode === 'treuil') { this.L = clamp(len * .96 - 60, 420, 1100); [this.tx, this.ty] = offset(f.x, f.y, this.hdg, this.L); this.te = monde.height(this.tx, this.ty) + 1; } // le treuil est en bout de piste
    else { const D = CABLE + 2.3 + 4.1 - 1.2; [this.rx, this.ry] = offset(f.x, f.y, this.hdg, D); this.r = { v: 0, vz: 0, hdg: this.hdg, bank: 0, pitch: 0, h: monde.height(this.rx, this.ry) + 1.05, sol: true, vir: 0 }; }
    f.cable = (dt, F, M, qi) => this.force(dt, F, M, qi);
  }
  largue() { if (this.ph === 'fini') return; this.ph = 'fini'; this.T = 0; this.tl = 0; this.f.cable = null; if (this.f.law && this.f.law.aide) this.f.law = null; }
  // un avion complet au bout du câble, ou un tambour au sol
  force(dt, F, M, qi) {
    const f = this.f, sc = scaleAt(f.y); if (this.ph === 'fini') return;
    if (f.d.gs < 15 && f.d.agl < 1.6) { const k = f.d.bank * RAD; M.z += (k * 30000 + (f.om.z * -1) * 9000) * (1 - smooth(7, 15, f.d.gs)); } // l'aide court en tenant le bout d'aile, puis les ailerons suffisent
    if (this.ph === 'pret') return;
    c_.set(...CROCHET[this.mode]); const p = a_.copy(c_).applyQuaternion(f.q), ligne = b_; let T = 0;
    if (this.mode === 'treuil') {
      ligne.set((this.tx - f.x) * sc - p.x, this.te - (f.pos.y + p.y), -(this.ty - f.y) * sc - p.z); this.angle = Math.atan2(-ligne.y, Math.hypot(ligne.x, ligne.z)) * DEG; ligne.normalize();
      const v = f.d.cas * KT, W = f.mass * G, vise = clamp(.8 * W * (1 + (30 - v) * .12), 0, 1.12 * W) * smooth(0, 2.6, this.t) * (1 - smooth(66, 74, this.angle)); this.T += clamp(vise - this.T, -W * dt * 1.2, W * dt * .8); T = this.T;
    } else {
      const r = this.r; d_.set(...NEZ).applyQuaternion(this.qr(m_)); ligne.set((this.rx - f.x) * sc + d_.x - p.x, r.h + d_.y - (f.pos.y + p.y), -(this.ry - f.y) * sc + d_.z - p.z); const D = ligne.length(); ligne.multiplyScalar(1 / D); this.D = D;
      const h = r.hdg * RAD, ver = (Math.sin(h) * r.v - f.vel.x) * ligne.x + (r.vz - f.vel.y) * ligne.y + (-Math.cos(h) * r.v - f.vel.z) * ligne.z; T = D > CABLE ? clamp((D - CABLE) * KC + ver * CC, 0, 9000) : 0; this.T = T;
    }
    ligne.multiplyScalar(T); F.add(ligne); M.add(c_.clone().cross(ligne.applyQuaternion(qi)));
  }
  qr() { const r = this.r, q = this._q || (this._q = new THREE.Quaternion()), e = this._e || (this._e = new THREE.Quaternion()); q.setFromAxisAngle(n_.set(0, 1, 0), -r.hdg * RAD).multiply(e.setFromAxisAngle(n_.set(1, 0, 0), r.pitch * RAD)).multiply(e.setFromAxisAngle(n_.set(0, 0, 1), -r.bank * RAD)); return q; }
  // remorqueur : roule, décolle à 46 kt, monte dans l'axe à 62 kt, puis tourne autour du terrain
  avion(dt) {
    const r = this.r, sc = scaleAt(this.ry), g = this.w.height(this.rx, this.ry) + 1.05, W = this.w.windAt(r.h, m_), h = r.hdg * RAD, face = -(W.x * Math.sin(h) - W.z * Math.cos(h)), va = r.v + face, tire = this.T / 1000;
    r.v += clamp(r.sol ? 2.1 - va * .021 - tire * .28 : (31.9 - va) * .5, -1.2, 2.1) * dt; if (r.sol && va > 24.2) r.sol = false;
    const H = r.h - g; r.vz += ((r.sol ? 0 : lerp(1, 3.1, smooth(26, 31, va)) * (1 - smooth(1700, 2000, r.h - this.e0))) - r.vz) * Math.min(1, dt * .9); r.h = r.sol ? g : Math.max(g, r.h + r.vz * dt); // plafond de la montée : 2 000 m au-dessus du terrain
    const dx = (this.rx - this.x0) * sc, dy = (this.ry - this.y0) * sc, d = Math.hypot(dx, dy); if (!r.vir && H > 150 && d > 1500) r.vir = 1; let b = 0;
    if (r.vir) { const ca = Math.atan2(dx, dy) * DEG, vis = ca + 90 + clamp((d - 1400) / 18, -55, 55); b = clamp(wrap180(vis - r.hdg) * .9, -17, 17); } // tourne à droite, à 1 400 m du terrain
    r.bank += clamp(b - r.bank, -7 * dt, 7 * dt); r.hdg += Math.tan(r.bank * RAD) * G / Math.max(20, r.v) * DEG * dt; r.pitch += ((r.sol ? 0 : 5.5) - r.pitch) * Math.min(1, dt); const k = r.hdg * RAD; this.rx += (Math.sin(k) * r.v + (r.sol ? 0 : W.x * .0)) / sc * dt; this.ry += Math.cos(k) * r.v / sc * dt;
  }
  tic(dt, assist) { // rend un message court quand il se passe quelque chose
    const f = this.f, d = f.d; let m = null;
    if (this.ph === 'fini') { if (this.r && this.tl < 60) { this.tl += dt; this.r.vir = 1; this.part(dt); } return null; }
    if (f.crashed) { this.largue(); return null; }
    if (this.ph === 'pret') { if (f.park) return null; this.ph = 'tire'; this.t = 0; m = this.mode === 'treuil' ? 'Le câble se tend. Garde les ailes à plat.' : 'Le remorqueur met les gaz. Garde les ailes à plat.'; }
    this.t += dt; if (this.mode === 'remorque') this.avion(dt);
    const s = f.s, libre = assist && Math.abs(f.in.pitch) < .06 && Math.abs(f.in.roll) < .06; this.aide = libre;
    if (libre && !f.onGround && d.ra > .4) { // l'aide tient la bonne place tant que le manche est au neutre
      if (this.mode === 'treuil') { const v = clamp(7 + 33 * smooth(3, 75, d.ra) - Math.max(0, d.alpha - 6.5) * 7 - Math.max(0, 50 - d.cas) * 2 - 34 * smooth(52, 72, this.angle || 0), -6, 40); f.law = { q: clamp((v - d.pitch) * .9, -9, 9) * RAD, p: clamp(-d.bank * 1.4, -12, 12) * RAD, aide: 1 }; }
      else { const r = this.r, sc = scaleAt(f.y), k = r.hdg * RAD, X = (f.x - this.rx) * sc, Y = (f.y - this.ry) * sc, lat = X * Math.cos(k) - Y * Math.sin(k), dh = f.pos.y - r.h - (r.sol ? 1.5 : .8 - 55 * clamp(r.vz / Math.max(15, r.v), 0, .12)), /* dans la trace du remorqueur : on le voit posé sur l'horizon */ cap = r.hdg - clamp((lat - r.bank * .26) * .3, -8, 8) - r.bank * .54, gi = wrap180(cap - d.trk), vz = r.vz - clamp(dh * .35, -2.5, 2.5) - clamp(d.vs - r.vz, -2, 2) * .2;
        this.lat = lat; this.dh = dh; const q = clamp((vz - d.vs) * .034, -.14, .14) + Math.tan(d.bank * RAD) * Math.sin(d.bank * RAD) * G / Math.max(20, d.tas); f.law = { q, p: clamp((clamp(r.bank + gi * .95, -30, 30) - d.bank) * 1.1, -14, 14) * RAD, aide: 1 }; }
    } else if (f.law && f.law.aide) f.law = null;
    if (this.mode === 'treuil') { if ((this.angle || 0) > 70 && d.agl > 60 || this.t > 75) { m = `Câble largué à ${Math.round((f.pos.y - this.e0) / 10) * 10} m. Baisse le nez et garde ${Math.round(s.cruise * 1.852 / 5) * 5} km/h.`; this.largue(); } else if (d.cas > s.vtreuil + 12) { m = 'Trop vite au treuil : le câble est largué.'; this.largue(); } }
    else { const r = this.r; if (!r.sol && (Math.abs(this.dh || 0) > 45 || this.D > CABLE + 7) || this.T >= 8800 && this.t > 2) { m = 'Trop loin derrière le remorqueur : le câble a cassé.'; this.largue(); } }
    return m;
  }
  part(dt) { const r = this.r; r.vir = 1; this.avion(dt); r.h -= r.sol ? 0 : clamp(this.tl - 1, 0, 6) * dt; } // il vire et redescend
}

// Variomètre à énergie totale (m/s) : ne réagit pas quand on échange de la vitesse contre de la hauteur
export class Vario {
  constructor() { this.e = null; this.te = 0; this.moy = 0; this.net = 0; }
  tic(f, dt) { if (dt <= 0) return; const d = f.d, E = f.pos.y + d.tas * d.tas / (2 * G), s = f.s; if (this.e === null || Math.abs(E - this.e) > 40) this.e = E; const v = clamp((E - this.e) / dt, -25, 25); this.e = E; if (f.onGround) { this.te *= 1 - Math.min(1, dt * 3); } else this.te += (v - this.te) * Math.min(1, dt / .9); this.moy += (this.te - this.moy) * Math.min(1, dt / 12); const Q = .5 * 1.225 * Math.max(15, d.cas * KT) ** 2, CL = f.mass * G / (Q * s.S), ch = (s.CD0 + s.k * CL * CL) / CL * d.tas; this.net = this.te + ch; }
}

export class Planeur {
  constructor(app) { this.a = app; this.on = false; this.vario = new Vario(); this.g = null; }
  prepare(p) { // nouveau vol
    this.fin(); const a = this.a, f = a.f; this.on = !!f.s.planeur; document.body.classList.toggle('planeur', this.on && a.phase === 'fly'); if (!this.on) return; this.vario = new Vario(); this.mode = (p.start === 'rwy' || p.start === 'poste') ? p.lance || 'remorque' : null; this.l = null; a.thr = 1; if (a.phase === 'fly' && this.mode === 'remorque') this.charge();
  }
  fin() { if (this.l) this.l.largue(); this.l = null; if (this.a.f) { this.a.f.cable = null; this.a.f.asc = 0; } if (this.fil) this.fil.visible = false; if (this.rem) this.rem.root.visible = false; }
  async charge() { if (this.rem || this.att) return; this.att = 1; try { const { AmiModele } = await import('./ami-modele.js'); const m = await AmiModele.cree(PLANES.dr400); this.rem = m; m.root.visible = false; this.S = { cas: 0, alt: 0, qnh: 1013, ap: { hdg: 0, alt: 0, spd: 0, vs: 0, plan: [], wp: 0 }, f: this.fr || (this.fr = this.faux()) }; } catch (e) { console.warn('Remorqueur sans modèle', e); } this.att = 0; }
  air(f) { // ascendances à l'endroit de l'avion
    const a = this.a, sk = a.sky, sc = scaleAt(f.y), agl = Math.max(0, f.d.agl), W = a.env.windAt(f.pos.y, a_), X = f.x * sc - (sk.ox || 0), Z = -f.y * sc - (sk.oz || 0);
    const th = thermique(X, Z, f.pos.y, agl, { nuages: sk.tours, chaud: chaleur(sk.sun.y, a.wx), base: a.wx.base }); let p = 0; if (agl < 900 && Math.hypot(W.x, W.z) > 1.5) { let n = 0; for (const [x, y] of [[0, 0], [140, 0], [-140, 0], [0, 140], [0, -140]]) { b_.copy(a.env.normal(f.x + x / sc, f.y + y / sc, c_)); p += pente(b_, W, agl); n++; } p /= n; } return th + p;
  }
  tic(dt) { // une fois par image, entre le pilote et la physique
    if (!this.on) return; const a = this.a, f = a.f; f.in.thr = 0; f.spoil = a.thr > .96 ? 0 : clamp(1 - a.thr, 0, 1); f.armed = false; if (f.spoil > .93 && f.onGround && f.d.gs > 3 && f.touch) f.in.brake = Math.max(f.in.brake, smooth(.93, 1, f.spoil)); // le frein de roue est en bout de course des aérofreins
    if (this.mode && !this.l && !a.pending && f.time > .6) this.l = new Lancement(f, this.mode, a.env, { len: a.cur.q.r.len }); const v = this.air(f); f.asc = (f.asc || 0) + (v - (f.asc || 0)) * Math.min(1, dt * 2.5);
    if (this.l) { const m = this.l.tic(dt, a.set.assist); if (m) a.ui.toast(m, 0, 5200); } this.vario.tic(f, dt);
  }
  get accroche() { return !!this.l && this.l.ph !== 'fini'; }
  largue() { const a = this.a, l = this.l; if (!this.accroche || l.ph === 'pret') return a.ui.toast('Aucun câble à larguer'); l.largue(); a.ui.toast(a.f.d.agl > 30 ? `Câble largué à ${Math.round(a.f.d.agl / 10) * 10} m du sol. ${l.r ? 'Dégage à droite.' : 'Baisse le nez.'}` : 'Câble largué', 0, 3600); a.snd.play && a.snd.ready && a.snd.play('tirette', .9); }
  texte() { const l = this.l; if (!l || l.ph === 'fini') return ''; const q = l.mode === 'treuil'; return l.ph === 'pret' ? (q ? 'Treuil accroché' : 'Remorqueur accroché') : q ? `Treuil : ${Math.max(0, Math.round((this.a.f.pos.y - l.e0) / 5) * 5)} m` : `Remorquage : ${Math.max(0, Math.round((this.a.f.pos.y - l.e0) / 10) * 10)} m`; }
  // --- affichage : remorqueur et câble
  dessine(dt) {
    const l = this.l, a = this.a; if (!this.on || a.phase !== 'fly' || a.rep && a.rep.on || !l || l.ph === 'fini' && !(l.r && l.tl < 60)) { if (this.fil) this.fil.visible = false; if (this.rem) this.rem.root.visible = false; return; }
    const f = a.f, sc = scaleAt(f.y), att = l.ph !== 'fini'; if (!this.fil) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3)); this.fil = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x2a2c2e })); this.fil.frustumCulled = false; } const ext = a.view !== 'cockpit';
    const P = this.fil.geometry.attributes.position, A = a_.set(...CROCHET[l.mode]).applyQuaternion(f.q), B = b_; let X = 0, Y = 0, Z = 0;
    if (l.r) { const q = l.qr(); X = (l.rx - f.x) * sc; Y = l.r.h - f.pos.y; Z = -(l.ry - f.y) * sc; B.set(...NEZ).applyQuaternion(q).add(c_.set(X, Y, Z)); if (this.rem) this.avion(dt, l, q, X, Y, Z); } else B.set((l.tx - f.x) * sc, l.te - f.pos.y, -(l.ty - f.y) * sc);
    this.fil.visible = att; if (att) { const n = P.count, mou = l.r ? Math.max(.15, clamp(CABLE - (l.D || CABLE), 0, 6) * 1.6) : l.ph === 'pret' ? 0 : 2; for (let i = 0; i < n; i++) { const t = i / (n - 1); c_.copy(A).lerp(B, t); c_.y -= 4 * t * (1 - t) * mou; if (l.ph === 'pret' && !l.r || f.d.agl < 2) c_.y = Math.max(c_.y, f.d.gnd - f.pos.y + .03); P.setXYZ(i, c_.x, c_.y, c_.z); } P.needsUpdate = true; if (this.fil.parent !== a.near) a.near.add(this.fil); }
  }
  avion(dt, l, q, X, Y, Z) {
    const a = this.a, m = this.rem, r = l.r; if (m.root.parent !== a.near) a.near.add(m.root); m.root.visible = Math.hypot(X, Y, Z) < 850; m.root.position.set(X, Y, Z); m.root.quaternion.copy(q);
    const f = this.fr; f.x = l.rx; f.y = l.ry; f.pos.y = r.h; f.q.copy(q); const h = r.hdg * RAD; f.vel.set(Math.sin(h) * r.v, r.vz, -Math.cos(h) * r.v); f.onGround = r.sol; f.time += dt; for (const e of f.eng) { e.n = l.ph === 'pret' ? .1 : l.ph === 'fini' ? .4 : 1; e.on = true; e.r = 1; } f.derive(); f.d.cas = f.d.tas = r.v; f.flap = f.flapPos = r.h - l.e0 < 60 ? 1 : 0; this.S.cas = r.v * 1.94; m.night = a.sky.night; m.update(f, this.S, dt, a.t, a.sky.night);
  }
  faux() { const s = PLANES.dr400, F = this.a.f.constructor; return new F(s, { height: () => 0, normal: (x, y, o) => o.set(0, 1, 0), dT: 0, qnh: 1013 }); }
}
