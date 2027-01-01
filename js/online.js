// Mode en ligne entre amis : salon, avions des amis en vol, étiquettes, carte, « Le rejoindre ».
import * as THREE from '../vendor/three.module.min.js';
import { KT, FT, NM, RAD, DEG, clamp, lerp, wrap180, between, offset, scaleAt } from './geo.js';
import { PLANES } from './planes.js';
import { Flight } from './physics.js';
import { AircraftModel } from './aircraft3d.js';
import { FG } from './fgmodel.js';
import { AmiModele } from './ami-modele.js';
import { brumer } from './brume.js';
import { clean } from './meteo.js';
import { WX } from './content.js';
import { Net, newCode, readCode, PROTO, MAX } from './net.js';

const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COL = ['#ffd24a', '#5fd0ff', '#8be36b', '#ff9bd2', '#ffa552', '#b9a4ff', '#5ee6c8'], STEP = 100, DELAY = 160, LOST = 8000; // ms
const pseudo = s => String(s || '').replace(/[^\p{L}\p{N} '._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14), r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4, r3 = v => Math.round(v * 1e3) / 1e3;
const dist = m => m < 1500 ? `${Math.round(m / 10) * 10} m` : `${(m / NM).toFixed(m < 18520 ? 1 : 0).replace('.', ',')} NM`;

// État d'un avion : [heure, x, y, altitude, sol, q×4, vitesse×3, gaz, volets, train, aérofreins, manche×3, postcombustion, vitesse indiquée, drapeaux]
const AB = 19, CAS = 20, FL = 21, N = 22, LIM = [[0, 1e13], [-2.1e7, 2.1e7], [-2.1e7, 2.1e7], [-500, 40000], [-500, 9000], ...Array(4).fill([-1.01, 1.01]), ...Array(3).fill([-8000, 8000]), [0, 1.3], [0, 6], [0, 1], [0, 1], ...Array(3).fill([-1.5, 1.5]), [0, 1], [0, 1500], [0, 63]];
const pack = (app, now) => { const f = app.f, d = f.d, k = app.paused || app.over ? 0 : app.ts || 1; return [Math.round(now), r2(f.x), r2(f.y), r2(f.pos.y), r2(d.gnd), ...f.q.toArray().map(r4), r2(f.vel.x * k), r2(f.vel.y * k), r2(f.vel.z * k), r3(f.eng.reduce((s, e) => Math.max(s, e.n), 0)), r3(f.flapPos), r3(f.gearPos), r3(f.spoilPos), r3(f.sf.e), r3(f.sf.a), r3(f.sf.r), r3(f.ab || 0), Math.round(d.cas || 0), (f.onGround ? 1 : 0) | (f.eng.some(e => e.on) && f.fuel > 0 ? 2 : 0) | (app.paused ? 4 : 0) | (f.reverse ? 8 : 0) | (f.crashed ? 16 : 0)]; };
const valid = a => Array.isArray(a) && a.length === N && a.every((v, i) => Number.isFinite(v) && v >= LIM[i][0] && v <= LIM[i][1]) && Math.abs(Math.hypot(a[5], a[6], a[7], a[8]) - 1) < .02;

class Friend {
  constructor(id, col) { this.id = id; this.col = col; this.name = 'Ami'; this.plane = null; this.L = []; this.at = 0; this.near = false; }
  hello(o) {
    if (!o || typeof o !== 'object') return; this.old = o.v !== PROTO; if (this.old) return; this.name = pseudo(o.n) || 'Ami'; this.lead = !!o.l; this.tr = o.t !== 0; this.fly = !!o.f; if (!this.fly) this.stop();
    const p = o.p; this.plan = p && typeof p === 'object' && typeof p.from === 'string' && (p.wx === 'reelle' || p.wx === 'perso' && clean(p.wxp) || Object.hasOwn(WX, p.wx)) && p.hour >= 0 && p.hour < 25 && p.day >= 0 && p.day <= 366 ? { from: p.from, wx: p.wx, ...(p.wx === 'perso' ? { wxp: clean(p.wxp) } : {}), hour: +p.hour, day: +p.day } : null;
    if (Object.hasOwn(PLANES, o.a) && o.a !== this.plane) { this.free(); this.plane = o.a; }
  }
  stop() { this.L = []; this.pos = null; this.show(false); if (this.tag) this.tag.hidden = true; }
  state(a, now, rel) {
    this.dl = lerp(this.dl ?? DELAY, rel > 1 ? 1500 : rel ? 480 : DELAY, .08); /* par le relais, les positions arrivent moins régulièrement : un peu plus de marge */ if (!valid(a) || !this.plane) return; const k = now - a[0], l = this.L[this.L.length - 1];
    if (l && a[0] <= l[0] && l[0] - a[0] < 5000) return; /* déjà reçue par un autre chemin */ if (!l || k - this.off > (rel > 1 ? 4000 : 1500) || k - this.off < -1500 || a[0] < l[0]) { this.L = []; this.off = k; } else this.off = Math.min(k, this.off + .05); // écart d'horloge : le trajet le plus court
    this.L.push(a); if (this.L.length > 30) this.L.shift(); this.at = now;
  }
  // position à l'instant voulu : entre deux messages, ou prolongée un court moment
  sample(now) {
    const L = this.L; if (!L.length || now - this.at > LOST) return this.pos = null; const t = now - this.off - (this.dl ?? DELAY); let i = L.length - 1; while (i > 0 && L[i][0] > t) i--;
    const a = L[i], b = L[i + 1] || a, k = b === a ? 0 : clamp((t - a[0]) / (b[0] - a[0]), 0, 1), o = this.pos || (this.pos = { q: new THREE.Quaternion(), v: new THREE.Vector3() }), m = n => lerp(a[n], b[n], k), e = b === a ? clamp((t - a[0]) / 1000, 0, 1.5) : 0, s = scaleAt(a[2]);
    o.x = m(1) + a[9] * e / s; o.y = m(2) - a[11] * e / s; o.h = m(3) + a[10] * e; o.gnd = m(4); o.q.set(a[5], a[6], a[7], a[8]).normalize().slerp(Q.set(b[5], b[6], b[7], b[8]).normalize(), k); o.v.set(m(9), m(10), m(11)); o.r = b; o.m = m; o.cas = m(CAS); o.g = !!(b[FL] & 1); return o;
  }
  get size() { const s = PLANES[this.plane]; return Math.max(s.b, s.L); }

  // --- modèle 3D : détaillé de près, simple de loin, extérieur seulement
  build(app) {
    if (this.root) return; const s = PLANES[this.plane]; this.root = new THREE.Group(); this.f = new Flight(s, FLAT); this.f.park = false; this.S = { cas: 0, alt: 0, qnh: 1013, ap: { hdg: 0, alt: 0, spd: 0, vs: 0, plan: [], wp: 0 }, f: this.f };
    this.far = new AircraftModel(s); this.mats = prepare(this.far.root, app); this.far.root.traverse(o => { o.castShadow = false; }); this.root.add(this.far.root);
  }
  async detail(app) {
    if (this.busy || this.fine || !FG[this.plane]) return; this.busy = 1; const id = this.plane, root = this.root;
    try {
      const m = await AmiModele.cree(PLANES[id]); if (this.root !== root) return m.libere();
      this.mats.push(...prepare(m.root, app)); this.env = null; m.root.traverse(o => { o.castShadow = false; }); m.root.visible = false; root.add(m.root);
      if (app.r.compileAsync && app.near.environment) { for (const x of this.mats) x.envMap = app.near.environment; m.root.visible = true; const w = Promise.all([app.r.compileAsync(m.root, app.cam, app.world), app.r.compileAsync(m.root, app.cam2, app.near)]); m.root.visible = false; await Promise.race([w, new Promise(r => setTimeout(r, 4000))]).catch(() => { }); if (this.root !== root) return m.libere(); } // matières préparées à l'avance : pas d'arrêt sur image quand l'ami arrive
      this.fine = m;
    } catch (e) { setTimeout(() => { this.busy = 0; }, 20000); }
  }
  show(v) { if (this.root) this.root.visible = v; if (this.sh) this.sh.visible = v && this.sh.visible; }
  free() { if (this.fine) { this.fine.root.removeFromParent(); this.fine.libere(); } if (this.root) { this.root.removeFromParent(); this.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); if (o.material) { const m = o.material; if (o.userData.own && m.map) m.map.dispose(); m.dispose(); } }); } if (this.sh) this.sh.removeFromParent(); this.root = this.far = this.fine = this.sh = this.env = null; this.mats = []; this.busy = 0; }
  drop() { this.free(); if (this.tag) this.tag.remove(); this.tag = null; }

  frame(app, dt, now, scenes) {
    const p = this.fly && this.plane ? this.sample(now) : null; if (!p) { this.show(false); this.d = null; if (this.tag) this.tag.hidden = true; return; }
    const me = app.f, sc = scaleAt(me.y), X = (p.x - me.x) * sc, Z = -(p.y - me.y) * sc, cam = app.cam, T = app.terrain; let Y = p.h;
    const agl = p.h - p.gnd; if (agl < 80 && Math.hypot(X, Z) < 12000) { const g = T.height(p.x, p.y) - p.gnd; if (Math.abs(g) < 25) { this.gy = lerp(this.gy ?? g, g, Math.min(1, dt * 4)); Y += this.gy * clamp((80 - agl) / 50, 0, 1); } } // son relief et le mien peuvent différer un peu
    const cx = X - cam.position.x, cz = Z - cam.position.z, C = T.uni.uCurve ? T.uni.uCurve.value : 0; Y -= (cx * cx + cz * cz) * C; W.set(X, Y, Z); const dc = W.distanceTo(cam.position), size = this.size; this.d = Math.hypot(X, Z, p.h - me.pos.y); this.brg = between(me.x, me.y, p.x, p.y).brg;
    const F = (T.uni.uFog ? T.uni.uFog.value : 0) + (T.brume ? T.brume.local(Math.max(Y, cam.position.y)) : 0), clear = Math.exp(-dc * F), vis = dc < Math.min(size * 700, 24000) && clear > .02;
    if (vis) this.build(app); this.show(vis); if (vis) {
      if (this.env !== app.near.environment) { this.env = app.near.environment; for (const m of this.mats) m.envMap = this.env; }
      this.dc = dc; if (dc < size * 30) this.detail(app); const fine = this.fine && this.rang < 4 && dc < size * (this.vf ? 22 : 18), M = fine ? this.fine : this.far; this.vf = fine; this.far.root.visible = !fine; if (this.fine) this.fine.root.visible = !!fine;
      // devant mon avion en vue extérieure : il passe dans la scène proche, pour bien le cacher
      const near = app.view !== 'cockpit' && app.phase === 'fly' && dc < 800 && dc < Math.hypot(cam.position.x, cam.position.y - me.pos.y, cam.position.z) + size, S = near ? scenes.near : scenes.world; if (this.root.parent !== S) S.add(this.root); this.root.position.set(X, near ? Y - me.pos.y : Y, Z); this.root.quaternion.copy(p.q);
      const f = this.f, r = p.r, m = p.m, on = !!(r[FL] & 2); f.x = p.x; f.y = p.y; f.pos.y = p.h; f.q.copy(p.q); f.vel.copy(p.v); f.flapPos = m(13); f.flap = Math.round(f.flapPos); f.gearPos = m(14); f.gear = f.gearPos > .5 ? 1 : 0; f.spoilPos = f.spoil = m(15); f.sf.e = m(16); f.sf.a = m(17); f.sf.r = f.in.yaw = m(18); f.abR = m(AB); f.onGround = p.g; f.wheels = p.g ? 3 : 0; f.reverse = r[FL] & 8 ? 1 : 0; f.fuel = f.s.fuel / 2; f.time += dt; for (const e of f.eng) { e.n = m(12); e.on = on; e.r = on ? 1 : 0; } FLAT.h = p.gnd; f.derive(); f.d.cas = p.cas; f.d.tas = p.v.length();
      const still = r[FL] & 4 ? 0 : dt; if (fine) { M.night = app.sky.night; M.update(f, this.S, still, app.t, app.sky.night); } else M.update(f, still, app.t, app.sky.night); for (const l of Object.values(M.L)) for (const o of l) o.material.opacity *= Math.sqrt(clear); this.shadow(app, X, Z, p, size, scenes.world, clear);
    } else if (this.sh) this.sh.visible = false;
    this.label(app, W, dc, clear);
  }
  shadow(app, X, Z, p, size, world, clear) {
    const agl = Math.max(0, p.h - p.gnd), a = clamp(1 - agl / 250, 0, 1) * .5 * clear * clamp((app.sky.sun.y - .03) * 6, 0, 1); if (a < .02) { if (this.sh) this.sh.visible = false; return; }
    if (!this.sh) { this.sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob(), color: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); this.sh.renderOrder = 4; world.add(this.sh); }
    const s = this.sh, n = app.terrain.normal(p.x, p.y, V); s.visible = true; s.position.set(X, app.terrain.height(p.x, p.y) + .1, Z); s.quaternion.setFromUnitVectors(ZZ, n); s.scale.setScalar(size * 1.05); s.material.opacity = a;
  }
  label(app, w, dc, clear) {
    let e = this.tag; if (!e) { e = this.tag = document.createElement('div'); e.className = 'ami'; e.style.setProperty('--c', this.col); $('amis').append(e); }
    const v = V.copy(w).project(app.cam), r = app.r.domElement, h = r.clientHeight, x = (v.x * .5 + .5) * r.clientWidth, y = (.5 - v.y * .5) * h, ok = app.phase === 'fly' && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < .98 && dc < 60000; e.hidden = !ok; if (!ok) return;
    const top = this.size * .35 / dc / Math.tan(app.cam.fov * RAD / 2) * h / 2 + 8; e.style.transform = `translate(${x.toFixed(1)}px,${(y - Math.min(top, h * .3)).toFixed(1)}px) translate(-50%,-100%)`; const t = this.name + '|' + dist(this.d); if (t !== this.tt) { this.tt = t; e.innerHTML = `${esc(this.name)} <small>${dist(this.d)}</small>`; }
  }
}
const Q = new THREE.Quaternion(), W = new THREE.Vector3(), V = new THREE.Vector3(), ZZ = new THREE.Vector3(0, 0, 1), FLAT = { h: 0, height: () => FLAT.h, normal: (x, y, o) => o.set(0, 1, 0), dT: 0, qnh: 1013 };
let bl; const blob = () => { if (bl) return bl; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.45, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return bl = new THREE.CanvasTexture(c); };

// Matières éclairées par le monde extérieur : brume, nappes et rendu photo comme le reste du paysage.
// Dans la scène proche (devant mon avion), c'est le brouillard de cette scène, USE_FOG, qui prend le relais.
function prepare(root, app) {
  const L = []; root.traverse(o => {
    const m = o.material; if (!m || !m.isMeshStandardMaterial || m.userData.ami) return; m.userData.ami = 1; L.push(m); m.envMapIntensity = .55; brumer(m, app.terrain.uni);
    const old = m.onBeforeCompile, key = m.customProgramCacheKey; m.onBeforeCompile = (q, r) => { old.call(m, q, r); q.fragmentShader = q.fragmentShader.replace(/\{ vec4 b_ = brume[^\n]*\n#include <photo>/, x => '\n#ifndef USE_FOG\n' + x + '\n#endif'); }; m.customProgramCacheKey = () => key.call(m) + 'ami';
  }); return L;
}

export class Online {
  constructor(app) {
    this.app = app; this.F = new Map(); this.code = null; this.st = 'off'; this.me = pseudo(app.store.get('pseudo', '')); this.link = readCode(/ami=/.test(location.hash) ? location.hash : ''); this.sent = 0; this.note = '';
    this.net = new Net({ join: id => this.join(id), leave: id => this.leave(id), hello: (id, o) => this.hello(id, o), state: (id, a, rel) => { const f = this.F.get(id); if (f && f.fly) f.state(a, performance.now(), rel); }, trafic: (id, o) => this.app.trafic && this.app.trafic.partage.recu(id, o), error: c => this.error(c) });
    $('home').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (b) this.act(b.dataset.o, b.dataset.id); }); $('bami').addEventListener('click', () => this.panel());
    addEventListener('hashchange', () => { const c = readCode(/ami=/.test(location.hash) ? location.hash : ''); if (c && c !== this.code && app.phase !== 'fly') { this.link = c; app.ui.tab = 'ami'; app.ui.home(); } });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.hid = Date.now(); else if (this.code && this.hid && Date.now() - this.hid > 15000) this.open(this.code, this.lead); }); // iPadOS coupe les liaisons en arrière-plan
    addEventListener('pagehide', () => { this.net.close(); }); setInterval(() => this.tick(), 1000);
  }
  get on() { return !!this.code; }
  get url() { return location.origin + location.pathname + '#ami=' + this.code; }

  // --- salon
  async open(code, lead) {
    this.net.close(); for (const f of this.F.values()) f.drop(); this.F.clear(); this.code = code; this.lead = lead; this.net.der = this.card(); this.st = 'connecte'; this.t0 = Date.now(); this.note = ''; this.last = ''; this.got = ''; this.redraw(1);
    try { await this.net.open(code); if (this.code === code && this.st === 'connecte') { this.st = 'ok'; this.redraw(); } } catch (e) { console.warn('Partie en ligne', e); if (this.code !== code) return; this.quit(); this.note = e.message === 'webrtc' ? "Cet appareil n'autorise pas les liaisons directes entre joueurs. Vérifie que le mode Isolement est coupé dans les réglages." : 'Connexion impossible. Vérifie Internet, puis réessaie.'; this.redraw(1); }
  }
  quit() { this.net.close(); for (const f of this.F.values()) f.drop(); this.F.clear(); this.code = null; this.st = 'off'; this.lead = false; this.note = ''; this.pill(); }
  join(id) { if (this.F.has(id) || this.F.size >= MAX - 1) return; const used = [...this.F.values()].map(f => f.col); this.F.set(id, new Friend(id, COL.find(c => !used.includes(c)) || COL[0])); this.net.hello(this.card()); this.redraw(); }
  leave(id) { const f = this.F.get(id); if (!f) return; this.F.delete(id); f.drop(); if (f.told) this.app.ui.toast(`${f.name} a quitté la partie`); this.redraw(); }
  hello(id, o) {
    if (!this.F.has(id)) this.join(id); const f = this.F.get(id); if (!f) return; const was = f.fly; f.hello(o); if (o && o.d && !f.old) this.app.defi.recu(f.name, o.d); const T = m => this.app.ui.toast(m);
    if (f.old) { if (!f.told) this.app.ui.toast("Un ami n'a pas la même version. Fermez et rouvrez l'appli tous les deux.", 1, 7000); f.told = 1; f.name = 'Ami, autre version'; } else if (!f.told) { f.told = 1; this.note = ''; T(`${f.name} est dans la partie`); } else if (!was && f.fly && f.plane) T(`${f.name} vole en ${PLANES[f.plane].short}`);
    if (f.lead && f.plan && !this.lead) this.follow(f.plan); this.redraw();
  }
  follow(p) { // l'invité prend le terrain, la météo et l'heure du créateur ; il garde son avion
    const k = JSON.stringify(p), a = this.app; if (k === this.got || a.phase === 'fly' || !a.byId.has(p.from)) return; this.got = k; const same = a.plan.from === p.from; Object.assign(a.plan, { from: p.from, wx: p.wx, hour: p.hour, day: p.day, ...(p.wxp ? { wxp: p.wxp } : {}) }); if (!same) { a.plan.rw = null; a.plan.to = null; a.plan.start = 'rwy'; a.preview(); } else { a.applyWx(a.plan); } if (a.ui.tab === 'vol') a.ui.home();
  }
  error(c) {
    if (c === 'room-full' && !this.F.size) { this.quit(); this.note = `Cette partie est complète : ${MAX} joueurs au maximum.`; this.redraw(1); }
    else if (c === 'peer-connect-failed') { if (!this.F.size) { this.note = 'Un ami est là. Liaison par un serveur de relais en cours…'; this.redraw(); } } // le relais prend la suite, rien à faire pour les joueurs
    else if (c === 'relay-failed' && !this.F.size) { this.note = 'Les relais de mise en relation ne répondent pas. Vérifie Internet, puis réessaie.'; this.redraw(); }
  }
  card() { const a = this.app, fly = a.phase === 'fly', P = fly && a.args || a.plan, o = { v: PROTO, n: this.me || 'Ami', a: fly ? a.f.s.id : a.plan.plane, f: fly && !a.pending, l: this.lead, t: a.set.trafic === false ? 0 : 1 }; if (this.lead) o.p = { from: fly ? a.cur.A.id : P.from, wx: P.wx || 'beau', ...(P.wx === 'perso' ? { wxp: P.wxp } : {}), hour: fly ? Math.round((a.hour % 24) * 4) / 4 : P.hour ?? 11, day: P.day ?? 170 }; { const d = a.defi.carte(); if (d) o.d = d; } return o; }
  tick() { if (!this.on) return; const c = this.card(), k = JSON.stringify(c); if (k !== this.last && this.st === 'ok') { this.last = k; this.net.hello(c); } if (this.app.phase !== 'fly') this.redraw(); else { this.pill(); if (this.app.ui.pk === 'ami') this.list(); } }
  act(o, id) {
    const a = this.app, name = () => { const i = $('o-n'); if (i) { this.me = pseudo(i.value); a.store.set('pseudo', this.me); } if (!this.me) { this.note = 'Choisis d’abord un pseudo.'; this.redraw(1); $('o-n').focus(); return false; } return true; };
    if (o === 'new') name() && this.open(newCode(), true);
    if (o === 'in') { const t = $('o-c').value, c = readCode(t); if (!name()) return; if (!c) { this.link = t.slice(0, 80); this.note = 'Ce code n’est pas complet : il a 8 lettres et chiffres.'; return this.redraw(1); } this.link = null; if (location.hash) history.replaceState(null, '', location.pathname + location.search); this.open(c, false); }
    if (o === 'share') { const d = { title: 'Simulateur France', text: `Viens voler avec moi ! Code de la partie : ${this.code}`, url: this.url }; if (navigator.share) navigator.share(d).catch(() => { }); else this.copy(this.url, 'Lien copié'); }
    if (o === 'copy') this.copy(this.code, 'Code copié'); if (o === 'quit') { this.quit(); this.redraw(1); } if (o === 'go') a.fly({ ...a.plan }); if (o === 'near') this.beside(id);
  }
  copy(t, ok) { const no = () => this.app.ui.toast(`Copie impossible. Code : ${this.code}`, 1); navigator.clipboard ? navigator.clipboard.writeText(t).then(() => this.app.ui.toast(ok), no) : no(); }
  html() { return `<div id="onl">${this.body()}</div>`; }
  body() {
    const note = this.note ? `<p class="onote">${esc(this.note)}</p>` : '';
    if (!this.on) return `<h2>Ton pseudo</h2><input id="o-n" maxlength="14" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Un surnom, pas ton vrai nom" value="${esc(this.me)}" aria-label="Pseudo">${note}
      <h2>Inviter des amis</h2><button class="obig" data-o="new">Créer une partie</button><h2>Rejoindre un ami</h2><div class="orow"><input id="o-c" maxlength="120" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" placeholder="Code ou lien" value="${esc(this.link || '')}" aria-label="Code de la partie"><button data-o="in" class="${this.link ? 'on' : ''}">Rejoindre</button></div>
      <p class="odim">Jusqu'à ${MAX} joueurs. La partie est privée : seuls ceux qui ont le code peuvent entrer, et il n'y a pas de messagerie. Donne le code seulement à des gens que tu connais : les appareils se parlent directement, donc chacun peut connaître l'adresse Internet des autres.</p>`;
    const L = [...this.F.values()], wait = (Date.now() - this.t0) / 1000, s = p => esc(PLANES[p] ? PLANES[p].short : ''), row = (c, n, t, b = '') => `<li style="--c:${c}"><b>${esc(n)}</b><span>${t}</span>${b}</li>`;
    return `<h2>Code de la partie</h2><p class="ocode">${this.code}</p><div class="ch"><button data-o="share" class="on">Envoyer le lien</button><button data-o="copy">Copier le code</button></div>${note}
      <h2>Joueurs</h2><ul class="oli">${row('#ff5a3c', (this.me || 'Moi') + ' (toi)', s(this.app.plan.plane))}${L.map(f => row(f.col, f.name, f.plane ? s(f.plane) + (f.fly ? ', en vol' : ', au salon') + ', ' + this.net.etat(f.id) : '', f.fly && !this.air(f) ? '' : f.fly ? `<button data-o="near" data-id="${esc(f.id)}">Le rejoindre en vol</button>` : '')).join('')}</ul>
      ${L.length ? '' : `<p class="odim">${this.st === 'connecte' || wait < 3 ? 'Connexion…' : this.net.R && !this.net.R.ok && wait > 12 ? "Aucun serveur de mise en relation ne répond : vérifie Internet." : this.lead ? 'En attente de tes amis. Envoie-leur le lien ou le code.' : wait < 25 ? 'Recherche de la partie…' : "Personne pour l'instant. Vérifie le code, et que ton ami garde la partie ouverte."}</p>`}
      <p class="odim">${this.lead ? 'Règle le terrain, la météo et l’heure dans « Vol libre » : tes amis auront les mêmes.' : 'Le terrain, la météo et l’heure suivent ceux du créateur. Choisis ton avion dans « Vol libre ».'}</p><button class="obig" data-o="go">Voler</button><button class="oquit" data-o="quit">Quitter la partie</button>`;
  }
  redraw(all) { this.pill(); const e = $('onl'); if (!e || $('home').hidden) return; if (!all && !this.on) return; const h = this.body(); if (h !== this.h || all) { this.h = h; e.innerHTML = h; } }

  // --- en vol
  pill() { const b = $('bami'); b.hidden = !this.on; const n = [...this.F.values()].filter(f => f.fly).length, t = n ? `Amis : ${n}` : 'Amis'; if (b.textContent !== t) b.textContent = t; $('amis').hidden = !this.on; }
  air(f) { const s = f.L[f.L.length - 1]; return !!s && !(s[FL] & 17) && s[3] - s[4] > 60; }
  panel() { const p = this.app.ui.panel('<h2>Mes amis</h2><ul class="oli" id="onf"></ul><p id="onc"></p>', 'ami'); if (!p) return; p.onclick = e => { const b = e.target.closest('[data-o=near]'); if (b) this.beside(b.dataset.id); }; this.list(); }
  list() {
    const u = $('onf'); if (!u) return; $('onc').textContent = `Code de la partie : ${this.code}`; const now = performance.now(), h = [...this.F.values()].map(f => { const s = f.L[f.L.length - 1], on = f.fly && s && now - f.at < LOST; return `<li style="--c:${f.col}"><b>${esc(f.name)}</b><span>${!f.fly ? 'Au salon' : !on ? 'Liaison interrompue' : `${esc(PLANES[f.plane].short)}, ${s[FL] & 16 ? 'vol interrompu' : s[FL] & 4 ? 'en pause' : s[FL] & 1 ? 'au sol' : Math.round(s[3] / FT / 100) * 100 + ' ft, ' + Math.round(s[CAS]) + ' kt'}${f.d ? `, à ${dist(f.d)} au cap ${String(Math.round(f.brg) || 360).padStart(3, '0')}°` : ''}`}</span>${on && this.air(f) ? `<button data-o="near" data-id="${esc(f.id)}">Le rejoindre</button>` : ''}</li>`; }).join('') || "<li><span>Personne d'autre pour l'instant.</span></li>"; if (h !== this.lh || !u.innerHTML) { this.lh = h; u.innerHTML = h; }
  }
  frame(dt) { // une fois par image, caméras déjà placées
    if (!this.on) return; const a = this.app, now = performance.now(); if (this.st === 'ok' && this.F.size && a.phase === 'fly' && !a.pending && now - this.sent >= STEP - 4) { this.sent = now; if (!a.rep.on) this.der = pack(a, now); else if (this.der) { const q = this.der; q[0] = Math.round(now); q[9] = q[10] = q[11] = 0; q[FL] |= 4; } if (this.der) this.net.state(this.der); } // pendant un rembobinage, les amis me voient en pause là où j'étais
    const S = this.scn || (this.scn = { world: a.world, near: a.near }); { let i = 0; for (const f of [...this.F.values()].sort((p, q) => (p.dc ?? 1e9) - (q.dc ?? 1e9))) f.rang = i++; } /* seuls les quatre plus proches sont détaillés */ for (const f of this.F.values()) f.frame(a, dt, now, S);
  }
  // avions des amis au sol, pour le trafic et le choix du poste
  sol() { const now = performance.now(); return this.on ? [...this.F.values()].filter(q => q.fly && q.plane && q.sample(now) && q.pos.h - q.pos.gnd < 1200).map(q => ({ x: q.pos.x, y: q.pos.y, q: q.pos.q, v: q.pos.v, agl: q.pos.h - q.pos.gnd, sol: q.pos.g, s: PLANES[q.plane] })) : []; }
  poste(L, R) { // postes possibles : ni pris par un ami, ni au choix d'un ami qui partirait au même instant
    const S = this.sol(), a = this.app.args || this.app.plan, b = PLANES[a.plane], T = L.filter(p => { const [x, y] = R.merc(p.cx, p.cz), sc = scaleAt(y); return !S.some(q => Math.hypot(q.x - x, q.y - y) * sc < (Math.max(q.s.b, q.s.L) + Math.max(b.b, b.L)) / 2 + 3); }), ids = [this.net.id || '', ...this.F.keys()].sort(), r = ids.indexOf(this.net.id || ''), V = T.filter((_, i) => i % ids.length === r); return { libres: T, miens: V.length ? V : T };
  }
  // place au départ : chacun son créneau, pour ne pas commencer l'un dans l'autre
  spot(p) {
    if (!this.on || p.start === 'poste') return; const a = this.app, f = a.f, now = performance.now(); if (p.near) { const q = this.F.get(p.near), o = q && q.sample(now); if (o) this.put(q, o); return; }
    const ids = [this.net.id || '', ...this.F.keys()].sort(), rank = ids.indexOf(this.net.id || ''), P = [...this.F.values()].filter(q => q.fly && q.sample(now)), big = Math.max(f.s.b, f.s.L, ...[...this.F.values()].filter(q => q.plane).map(q => q.size)), rwy = p.start === 'rwy', gap = rwy ? big * 1.5 : big * 4 + 100, hdg = rwy ? a.pending.hdg : f.d.hdg, max = rwy ? Math.max(1, Math.floor(a.cur.q.r.len * .4 / gap)) : MAX, sc = scaleAt(f.y);
    for (let i = 0; i < MAX; i++) { const k = (rank + i) % MAX; if (k >= max) continue; const [x, y] = rwy ? offset(f.x, f.y, hdg, k * gap) : offset(f.x, f.y, hdg + 180, k * gap); if (P.some(q => Math.hypot(q.pos.x - x, q.pos.y - y) * sc < gap * .7 && Math.abs(q.pos.h - f.pos.y) < 150)) continue; f.x = x; f.y = y; if (rwy) { a.pending.x = x; a.pending.y = y; } else f.pos.y += k * gap * Math.tan(-Math.min(0, Math.atan2(f.vel.y, f.d.gs || 1))); return; }
  }
  put(q, o) { // en formation, derrière et à droite
    const a = this.app, f = a.f, s = f.s, d = 40 + 2 * (q.size + Math.max(s.b, s.L)), trk = (Math.atan2(o.v.x, -o.v.z) * DEG + 360) % 360, [x, y] = offset(o.x, o.y, trk + 180 - 25, d), cas = clamp(o.cas, s.vref + 15, s.vmo * .92), fast = cas < s.vs1 + 25 && s.toFlap ? s.toFlap : 0;
    f.placeInAir(x, y, clamp(o.h + 10, 100, s.ceil * FT * .95), trk, cas, 0, fast, s.fixedGear ? 1 : 0); f.time = 0; Object.assign(a.ap, { hdg: Math.round(trk), alt: Math.round(f.pos.y / FT / 100) * 100, spd: Math.round(cas) }); a.thr = f.in.thr;
  }
  async beside(id) {
    const a = this.app, q = this.F.get(id); if (!q || !this.air(q)) return a.ui.toast("Ton ami n'est pas en l'air pour l'instant", 1); const s = q.L[q.L.length - 1]; let A = null, m = 1e18; for (const p of a.aps) { const d = (p.x - s[1]) ** 2 + (p.y - s[2]) ** 2; if (d < m) { m = d; A = p; } }
    a.paused = false; await a.fly({ ...a.plan, plane: a.phase === 'fly' ? a.f.s.id : a.plan.plane, hour: a.phase === 'fly' ? a.hour : a.plan.hour, start: 'air', at: A.id, to: A.id, near: id }); const o = this.F.get(id) && q.sample(performance.now()); if (!o || !this.air(q)) return; this.put(q, o); a.rep.clear(); a.ui.toast(`${q.name} est juste devant toi, à gauche`, 0, 5000);
  }
  map(c, P) { for (const f of this.F.values()) { const p = f.fly && f.pos; if (!p) continue; const [x, y] = P(p.x, p.y), h = Math.atan2(p.v.x, -p.v.z); c.save(); c.translate(x, y); c.rotate(h); c.beginPath(); for (const [a, b] of [[0, -14], [9, 11], [0, 6], [-9, 11]]) c.lineTo(a, b); c.closePath(); c.fillStyle = f.col; c.fill(); c.strokeStyle = '#10222f'; c.lineWidth = 2; c.stroke(); c.restore(); c.lineWidth = 3.5; c.strokeStyle = 'rgba(255,255,255,.95)'; c.strokeText(f.name, x + 14, y); c.fillStyle = '#10222f'; c.fillText(f.name, x + 14, y); } }
}
