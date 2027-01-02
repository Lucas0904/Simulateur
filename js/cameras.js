// Caméras : vues, gestes tactiles, zoom, retour à la vue de départ, vues enregistrées.
// Un doigt : tourner. Deux doigts : zoomer et déplacer. Double appui : vue de départ. Appui long : masquer l'interface.
import * as THREE from 'three';
import { clamp, lerp, RAD, DEG, scaleAt, offset, between } from './geo.js';

export const VIEWS = { cockpit: 'Cabine', poursuite: 'Arrière', libre: 'Libre', aile: 'Passager', derive: 'Dérive', train: 'Train', tour: 'Tour', passage: 'Passage', cine: 'Cinéma' };
export const PLAF = { b777: { x: .539, y: 0, e: 1.1, z: .85 }, a320: { x: .47, y: -.2, e: 1.42, z: .82 }, a350: { x: .533, y: -.2, e: 1.24, z: .85 }, b737: { x: .51, y: 0, e: .85, z: 1.1 }, a380: { x: .54, y: -.2, e: 1.24, z: .85 } }, PLAFT = { b777: { x: .539, y: 0, e: 1.1, z: .93 }, a320: { x: .47, y: -.2, e: 1.41, z: .95 }, a350: { x: .533, y: -.2, e: 1.24, z: .93 }, b737: { x: .51, y: 0, e: .85, z: 1.15 }, a380: { x: .54, y: -.2, e: 1.24, z: .93 } };
export const PYL = { b777: { x: .539, e: -.95, z: .9 }, atr72: { x: .54, e: -.95, z: .75 }, a320: { x: .47, e: -.95, z: 1.05 }, a350: { x: .533, e: -.95, z: 1.05 }, b737: { x: .51, e: -.95, z: .9 }, a380: { x: .54, e: -.95, z: .9 } }; // leviers moteurs, freins, volets : au-dessus du pylône central
export const POSES = { face: 'Face', planche: 'Instruments', plafonnier: 'Plafonnier', pylone: 'Pylône central', gauche: 'Gauche', droite: 'Droite', copilote: 'Copilote', piste: 'Suivre la piste' };
const ZERO = { a: 0, e: 0, z: 1, x: 0, y: 0 };               // angles, zoom, décalages
const LIM = { cockpit: [2.7, 1.2, .6, 4], poursuite: [1e9, 1.5, .4, 8], libre: [1e9, 1.5, .4, 8], aile: [2.6, 1.1, .7, 5], derive: [2.8, 1.2, .6, 5], train: [2.8, 1.2, .6, 5], tour: [0, 0, .3, 6], passage: [0, 0, .3, 6], cine: [1e9, 1.5, .4, 8] };
const ORBIT = { poursuite: 1, libre: 1, cine: 1 }, wrapPi = v => Math.atan2(Math.sin(v), Math.cos(v));
const CALME = matchMedia('(prefers-reduced-motion: reduce)').matches; // réglage « Réduire les animations » de l'appareil
const quat = (x, y, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));

export class Cameras {
  constructor(app) { this.app = app; this.st = {}; this.start(); }
  get view() { return this.app.view; }
  get t() { return this.st[this.view] || (this.st[this.view] = { ...ZERO }); }

  start() { this.st = {}; this.c = { ...ZERO }; this.v = { a: 0, e: 0 }; this.base = undefined; this.tower = null; this.pose = 'face'; this.shot = 0; this.box = null; }
  set(view) { if (!VIEWS[view]) return; this.app.view = view; this.tower = null; this.v.a = this.v.e = 0; this.c = { ...this.t }; this.shot = 0; this.pose = view === 'cockpit' ? this.pose : 'face'; }
  next() { const k = Object.keys(VIEWS); this.set(k[(k.indexOf(this.view) + 1) % k.length]); this.app.ui.toast('Vue : ' + VIEWS[this.view], 0, 1200); }
  reset() { this.v.a = this.v.e = 0; if (ORBIT[this.view]) this.c.a = wrapPi(this.c.a); this.st[this.view] = { ...ZERO }; this.pose = 'face'; if (this.view === 'libre') this.base = undefined; }
  get moved() { const t = this.t; return this.pose !== 'face' || Object.keys(ZERO).some(k => Math.abs(t[k] - ZERO[k]) > .01); }

  setPose(p) {
    if (this.view !== 'cockpit') this.set('cockpit'); this.v.a = this.v.e = 0; this.pose = p;
    const eye = this.app.cock.eye, P = { planche: { e: -.2, z: 1.55 }, gauche: { a: 1.35 }, droite: { a: -1.35 }, copilote: { x: -2 * eye.x }, plafonnier: (this.app.tel ? PLAFT : PLAF)[this.app.f.s.id], pylone: PYL[this.app.f.s.id] }[p];
    this.st.cockpit = { ...ZERO, ...P };
  }

  // --- vues enregistrées, trois par avion
  saved() { return this.app.store.get('vues', {})[this.app.f.s.id] || []; }
  save() { const all = this.app.store.get('vues', {}), id = this.app.f.s.id, L = this.saved(); if (L.length > 2) L.shift(); L.push({ v: this.view, t: { ...this.t, a: this.pose === 'piste' ? 0 : wrapPi(this.t.a) } }); all[id] = L; this.app.store.set('vues', all); return L.length; }
  recall(i) { const s = this.saved()[i]; if (!s) return; this.set(s.v); this.st[s.v] = { ...ZERO, ...s.t }; this.pose = 'perso'; }
  forget() { const all = this.app.store.get('vues', {}); delete all[this.app.f.s.id]; this.app.store.set('vues', all); }

  // --- gestes
  bind(cv) {
    const app = this.app, pts = new Map(); let tap = null, last = null, hold = 0, multi = false, vt = 0, tch = false;
    const stopHold = () => { clearTimeout(hold); hold = 0; };
    cv.addEventListener('pointerdown', e => {
      pts.set(e.pointerId, [e.clientX, e.clientY]); try { cv.setPointerCapture(e.pointerId); } catch (_) { }
      if (app.phase !== 'fly') return;
      this.v.a = this.v.e = 0; stopHold(); if (pts.size > 1) { multi = true; tap = null; if (tch) app.tch.lache(); tch = false; return; }
      if (this.view === 'cockpit' && !app.paused && !document.body.classList.contains('clean') && app.tch.debut(e.clientX, e.clientY)) { tch = true; tap = null; multi = false; return; }
      multi = false; tap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      hold = setTimeout(() => { tap = null; app.ui.photo(); }, 650);
    });
    cv.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) return; const x = e.clientX, y = e.clientY, dx = x - p[0], dy = y - p[1];
      if (tch) { if (app.tch.bouge(x, y)) { p[0] = x; p[1] = y; return; } tch = false; }
      if (tap && Math.hypot(x - tap.x, y - tap.y) > 9) { tap = null; stopHold(); }
      if (app.phase !== 'fly') { app.orb.a -= dx * .006; app.orb.e = clamp(app.orb.e + dy * .004, -.05, 1.45); p[0] = x; p[1] = y; return; }
      if (tap) return; // petit tremblement du doigt : on attend un vrai glissement
      if (pts.size === 1 && !multi) {
        const dt = Math.max(.008, (e.timeStamp - vt) / 1000); vt = e.timeStamp; const k = ORBIT[this.view] ? [-.006, .0045] : [.0035 / this.c.z ** .7, .0032 / this.c.z ** .7]; this.turn(dx * k[0], dy * k[1]);
        this.v.a = lerp(this.v.a, dx * k[0] / dt, .35); this.v.e = lerp(this.v.e, dy * k[1] / dt, .35); this.vt = e.timeStamp;
      } else if (pts.size === 2) {
        const o = [...pts.entries()].find(q => q[0] !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(x - o[0], y - o[1]);
        if (a > 5) this.zoom(b / a); this.pan(dx / 2, dy / 2);
      }
      p[0] = x; p[1] = y;
    });
    const up = e => {
      if (!pts.delete(e.pointerId)) return; stopHold(); if (tch) { tch = false; if (e.type === 'pointercancel') app.tch.lache(); else app.tch.fin(); return; } if (app.phase !== 'fly') return;
      if (e.timeStamp - (this.vt || 0) > 60 || multi) this.v.a = this.v.e = 0; if (!pts.size) multi = false;
      if (!tap || e.type === 'pointercancel') return; if (this.view === 'cockpit' && !app.paused && !document.body.classList.contains('clean')) { const s = app.grand.sous(tap.x, tap.y); if (s) { tap = last = null; app.ui.closePanel(); app.grand.ouvre(s); return; } } const d = last && e.timeStamp - last.t < 380 && Math.hypot(tap.x - last.x, tap.y - last.y) < 60; tap.t = e.timeStamp;
      if (d) { last = null; this.reset(); app.ui.toast('Vue de départ', 0, 900); } else { last = tap; if (document.body.classList.contains('clean')) app.ui.photo(); else { app.ui.closePanel(); document.getElementById('cams').hidden = true; } } tap = null;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { if (app.phase === 'fly') this.zoom(Math.exp(-e.deltaY * .0012)); }, { passive: true });
  }
  turn(da, de) { const t = this.t, L = LIM[this.view]; if (this.pose === 'piste') { t.a = this.c.a; t.e = this.c.e; this.pose = 'perso'; } t.a = clamp(t.a + da, -L[0], L[0]); t.e = clamp(t.e + de, ORBIT[this.view] ? -.45 : -L[1], L[1]); }
  zoom(k) { const t = this.t, L = LIM[this.view]; t.z = clamp(t.z * k, L[2], L[3]); }
  pan(dx, dy) { const t = this.t; if (this.view === 'cockpit') { t.x = clamp(t.x - dx * .0012, -1.6, 1.6); t.y = clamp(t.y + dy * .0012, -.3, .3); } else if (ORBIT[this.view]) { t.x = clamp(t.x - dx * .0016, -.8, .8); t.y = clamp(t.y + dy * .0016, -.5, .5); } }

  // --- position de la caméra
  update(dt) {
    const app = this.app, f = app.f, c = app.cam, L = f.s.L, B = f.s.b, o = new THREE.Vector3(0, f.pos.y, 0); let fov;
    if (app.phase !== 'fly') fov = this.home(dt, c, o, Math.max(L, B) * 1.12 + 3);
    else {
      const t = this.t, s = this.c, k = 1 - Math.exp(-dt * 13);
      if (Math.abs(this.v.a) + Math.abs(this.v.e) > .02 && !app.paused) { this.turn(this.v.a * dt, this.v.e * dt); const q = Math.exp(-dt * 4.5); this.v.a *= q; this.v.e *= q; }
      if (this.pose === 'piste') { const r = this.toRunway(); if (r) { t.a = r[0]; t.e = r[1]; } }
      for (const i in ZERO) s[i] += (t[i] - s[i]) * k;
      const v = this.view; fov = v === 'cockpit' ? this.cabin(c, o) : v === 'aile' || v === 'derive' || v === 'train' ? this.fixed(v, c, o) : v === 'tour' || v === 'passage' ? this.ground(v, c, o) : v === 'cine' ? this.cinema(dt, c, o) : this.orbit(v, dt, c, o);
    }
    app.S.cam = app.cam2; app.S.t = app.t; c.fov = fov; c.updateMatrixWorld(); const n = app.cam2, ins = app.view === 'cockpit' && app.phase === 'fly'; n.fov = fov; n.near = ins ? .04 : clamp(c.position.distanceTo(o) * .05, .15, 2); n.far = ins ? 120 : Math.max(900, c.position.distanceTo(o) + 200); n.position.copy(c.position).sub(o); n.quaternion.copy(c.quaternion); n.updateProjectionMatrix();
  }
  home(dt, c, o, d) { // tourne lentement autour de l'avion, à droite du menu
    const app = this.app, f = app.f; if (app.pending) app.orb.a = 2.45; else app.orb.a += dt * .05; const a = app.orb.a - f.d.hdg * RAD, e = app.orb.e;
    c.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(d).add(o); c.position.y = Math.max(c.position.y, f.d.gnd + 1.2); c.lookAt(o); if (innerWidth > 700) c.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(c.quaternion), -d * .27); return 46;
  }
  cabin(c, o) {
    const app = this.app, f = app.f, s = this.c, K = app.cock, e = K.eye.clone(), T = f.tt, m = !T ? 0 : CALME ? .3 : 1, mt = app.hudOn() ? m * .2 : m, E = f.eng[0], pis = f.s.engines[0].type === 'piston' ? (E.dem ? .0022 : E.on ? .0005 - .0003 * E.n : E.r > .05 && E.r < .9 ? .002 : 0) : 0, vib = () => app.paused ? 0 : (Math.random() - .5) * pis * m; // moteur à pistons : la cabine tremble au démarrage et à l'arrêt. Tête haute affichée : la tête bouge moins, pour garder les repères sur le paysage
    e.x += s.x + vib(); e.y += s.y + vib(); if (m) { e.x += clamp(T.x, -.05, .05) * mt; e.y += clamp(T.y, -.06, .06) * mt; e.z += clamp(T.z, -.05, .05) * mt; }
    c.position.copy(e.applyQuaternion(f.q)).add(o); c.quaternion.copy(f.q); if (m) c.quaternion.multiply(quat(clamp(T.p, -.08, .08) * m, 0, clamp(T.r, -.08, .08) * m)); c.quaternion.multiply(quat(clamp(K.pitch0 + s.e, -1.45, 1.45), s.a)); return clamp((K.fov || 66) * (app.tel ? .84 : 1) / s.z, 14, 95);
  }
  size() { // encombrement réel du modèle, pour poser les caméras fixées à la cellule
    const m = this.app.model; if (this.box && this.box.m === m) return this.box; const r = m.root, p = r.parent, vis = r.visible; r.visible = true; if (p) p.remove(r); r.updateMatrixWorld(true);
    const b = new THREE.Box3(), q = new THREE.Vector3(), top = { y: -99, z: 0 }; r.traverse(n => { if (!n.isMesh || !n.geometry.attributes.position) return; const P = n.geometry.attributes.position, st = Math.max(1, Math.floor(P.count / 1500)); for (let i = 0; i < P.count; i += st) { q.fromBufferAttribute(P, i).applyMatrix4(n.matrixWorld); if (q.length() > 90) continue; b.expandByPoint(q); if (q.y > top.y) { top.y = q.y; top.z = q.z; } } });
    if (p) p.add(r); r.visible = vis; r.updateMatrixWorld(true); return this.box = { m, b, top };
  }
  fixed(v, c, o) {
    if (v === 'train' && this.fixe) { // ralenti du toucher : au ras du sol, à côté d'une roue principale
      const f = this.app.f, G = f.s.gear.reduce((m, g) => g.p[0] < m.p[0] ? g : m), h = -f.d.hdg * RAD, L = Math.max(3.2, f.s.L * .13), w = new THREE.Vector3(...G.p).applyQuaternion(f.q).add(o); c.position.set(w.x - Math.cos(h) * L * .8 - Math.sin(h) * L, f.d.gnd + .5 + L * .07, w.z + Math.sin(h) * L * .8 - Math.cos(h) * L); c.lookAt(w.x, w.y + .3, w.z); return 50; }
    const f = this.app.f, s = this.c, L = f.s.L, B = f.s.b, S = this.size(); let e, a = 0, p = -.09, fov = 62;
    if (v === 'aile') { e = new THREE.Vector3(-B * .16 - 1.2, L * .05 + 1, L * .16); if (f.s.ligne) e.multiplyScalar(1.05); a = .72; p = -.2; }
    else if (v === 'derive') { e = new THREE.Vector3(0, S.top.y + L * .035 + .25, S.top.z + L * .03); p = -.2; fov = 66; }
    else { e = new THREE.Vector3(0, Math.min(...f.s.gear.map(g => g.p[1])) * .72, L * .3); p = -.03; fov = 70; }
    c.position.copy(e.applyQuaternion(f.q)).add(o); c.quaternion.copy(f.q).multiply(quat(clamp(p + s.e, -1.5, 1.5), a + s.a)); return clamp(fov / s.z, 8, 95);
  }
  orbit(v, dt, c, o, ang, dist) {
    const app = this.app, f = app.f, s = this.c, L = f.s.L, head = f.d.gs > 8 && Math.abs(f.d.pitch) < 80 ? -f.d.trk * RAD : -f.d.hdg * RAD;
    if (this.base === undefined) this.base = head; else if (v !== 'libre') this.base += wrapPi(head - this.base) * Math.min(1, dt * 2.2); // la vue libre garde son cap
    const d = (Math.max(L, f.s.b) * 1.25 + 4) * (dist || 1) / s.z, a = this.base + (ang ? ang[0] : v === 'libre' ? .7 : 0) + s.a, e = clamp((ang ? ang[1] : .2) + s.e, -.5, 1.5);
    const p = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(d), sc = scaleAt(f.y); if (f.d.agl < 80) { // la caméra s'arrête devant les murs au lieu d'entrer dans les bâtiments
      let q = 1; const m = Math.max(L, f.s.b) * .3 / d; for (let k = Math.max(m, .1); k <= 1; k += .05) if (app.bld.hit(f.x + p.x * k / sc, f.y - p.z * k / sc, f.pos.y + p.y * k - .8)) { q = Math.max(m, k - .07); break; }
      this.mur = this.mur === undefined ? q : q < this.mur ? q : this.mur + (q - this.mur) * Math.min(1, dt * 2.5); p.multiplyScalar(this.mur); } else this.mur = 1; c.position.copy(o).add(p);
    c.position.y = Math.max(c.position.y, app.terrain.height(f.x + p.x / sc, f.y - p.z / sc) + 1.5); c.lookAt(o.x, o.y + L * .04, o.z); if (app.tel && app.set.inst === 'ecrans' && !app.rep.on && !document.body.classList.contains('clean')) c.translateY(-d * .17); c.translateX(s.x * d); c.translateY(s.y * d); return 55;
  }
  ground(v, c, o) { // au bord de la piste ou sous la trajectoire
    const app = this.app, f = app.f, sc = scaleAt(f.y), A = app.cur && app.cur.A;
    if (!this.tower) {
      if (v === 'tour' && A && between(f.x, f.y, A.x, A.y).d < 15000) { const r = app.cur.q.r, w = offset((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, r.hdg + 90, 260); this.tower = { x: w[0], y: w[1], h: app.terrain.height(w[0], w[1]) + 28 }; }
      else { const w = offset(f.x, f.y, f.d.trk + 9, Math.max(f.s.b * 2.5 + 30, f.d.gs * 4)), g = app.terrain.height(w[0], w[1]); this.tower = { x: w[0], y: w[1], h: Math.max(g + 3, f.d.agl < 60 ? g + 3 : f.pos.y - 12) }; }
    }
    c.position.set((this.tower.x - f.x) * sc, this.tower.h, -(this.tower.y - f.y) * sc); c.lookAt(o); const D = c.position.distanceTo(o);
    if (!this.fixe && (v === 'passage' && D > Math.max(500, f.d.gs * 5.5) || D > 12000)) this.tower = null; return clamp(2 * Math.atan(Math.max(f.s.L, f.s.b) * 1.1 / D) * DEG / this.c.z, .8, 60);
  }
  cinema(dt, c, o) { // enchaîne les plans tout seul
    const app = this.app; if (!app.paused || app.rep.on) this.shot += dt; const P = [[11, 'orbit', [2.5, .1], .8], [10, 'passage'], [9, 'fixed', 'derive'], [11, 'orbit', [-.6, .28], 1.3], [9, 'fixed', 'aile'], [11, 'orbit', [1.45, .03], .65], [8, 'fixed', 'train'], [12, 'orbit', [.15, .45], 2]];
    let t = this.shot % P.reduce((s, p) => s + p[0], 0), i = 0; while (t > P[i][0]) t -= P[i++][0]; if (this.plan !== i) { this.plan = i; this.tower = null; } const q = P[i];
    if (q[1] === 'orbit') return this.orbit('cine', dt, c, o, [q[2][0] + t * .035, q[2][1]], q[3]) - 8; if (q[1] === 'fixed') return this.fixed(q[2], c, o); return this.ground('passage', c, o);
  }
  toRunway() { // direction de la piste d'arrivée, vue de la cabine
    const app = this.app, f = app.f, r = app.ap.ils || app.arr && app.arr.t; if (!r) return null; const sc = scaleAt(f.y), v = new THREE.Vector3((r.x - f.x) * sc, app.terrain.height(r.x, r.y) - f.pos.y, -(r.y - f.y) * sc); if (v.length() < 60) return [0, 0];
    v.applyQuaternion(f.q.clone().invert()); return [clamp(Math.atan2(-v.x, -v.z), -2.5, 2.5), clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)) - app.cock.pitch0 - .06, -.9, .9)];
  }
}
