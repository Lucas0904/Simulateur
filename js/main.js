// Boucle principale : assemble terrain, avion, cabine, caméras et interface.
import * as THREE from '../vendor/three.module.min.js';
import { RAD, DEG, KT, FT, NM, clamp, lerp, smooth, wrap180, wrap360, between, offset, scaleAt, latToY, lonToX, yToLat, xToLon } from './geo.js';
import { PLANES } from './planes.js';
import { Flight } from './physics.js';
import { Autopilot } from './autopilot.js';
import { Terrain } from './terrain.js';
import { parseAirports, Flattener, AirportView, threshold } from './airports.js';
import { Sky, sunDir } from './sky.js';
import { AircraftModel } from './aircraft3d.js';
import { Cockpit } from './cockpit.js';
import { loadFG, FG, FGAircraft } from './fgmodel.js';
import { Grass } from './scenery.js';
import { Buildings } from './buildings.js';
import { airbusPFD, widePFD } from './instruments.js';
import { Sound } from './sound.js';
import { VERSION } from './version.js';
import { Cameras } from './cameras.js';
import { Replay } from './replay.js';
import { Controls } from './controls.js';
import { WX } from './content.js';
import { UI } from './ui.js';
import { Online } from './online.js';

const $ = i => document.getElementById(i), store = { get(k, d) { try { return JSON.parse(localStorage.getItem('sf-' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('sf-' + k, JSON.stringify(v)); } catch (e) { } } };

const h0 = (w, h) => h > w && w < 1100; // écran debout : le jeu se met en pause
class App {
  constructor() {
    this.set = Object.assign({ quality: 1, sens: 1, assist: true, sound: true, voice: true, ctl: 'stick', buildings: true, inst: 'ecrans', top: 'auto' }, store.get('set', {})); this.store = store; this.q = new URLSearchParams(location.search);
    const r = this.r = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, stencil: true, powerPreference: 'high-performance' }); $('gl').addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; if (this.set.quality) { this.set.quality--; store.set('set', this.set); } $('load').classList.remove('off'); this.prog("L'appareil a manqué de mémoire. Je relance avec des graphismes plus légers…", 100); setTimeout(() => location.reload(), 2200); }); r.autoClear = false; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; this.pr = Math.min(devicePixelRatio || 1, 2) * [.7, .85, 1][this.set.quality];
    this.world = new THREE.Scene(); this.near = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(60, 1, 2, 330000); this.cam2 = new THREE.PerspectiveCamera(60, 1, .05, 600);
    this.terrain = new Terrain(this.world, [.62, .82, 1][this.set.quality]); this.sky = new Sky(this.world, this.terrain); this.bld = new Buildings(this.world, this.terrain, this.set.quality / 2); this.grass = new Grass(this.world, this.terrain, this.set.quality / 2);
    this.sun2 = new THREE.DirectionalLight(0xffffff, 3); this.sun2.castShadow = true; this.sun2.shadow.mapSize.set(2048, 2048); this.sun2.shadow.bias = -.0006; this.sun2.shadow.normalBias = .03; this.hemi2 = new THREE.HemisphereLight(0xffffff, 0x808070, 1); this.near.add(this.sun2, this.sun2.target, this.hemi2);
    this.pm = new THREE.PMREMGenerator(r); this.envS = new THREE.Scene(); this.envM = this.sky.dome.clone(); this.envS.add(this.envM);
    this.holder = new THREE.Group(); this.near.add(this.holder); this.models = {}; this.cockpits = {};
    this.shRT = new THREE.WebGLRenderTarget(512, 512); this.sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: this.shRT.texture }, a: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; vec4 v = modelViewMatrix * vec4(position,1.); v.xyz *= .992; gl_Position = projectionMatrix * v; }', fragmentShader: 'uniform sampler2D map; uniform float a; varying vec2 u; void main(){ float s = 0.; for (int i=-1;i<2;i++) for (int j=-1;j<2;j++) s += texture2D(map, u + vec2(i,j)*.006).a; gl_FragColor = vec4(0.,0.,.02, s/9.*a); }' })); this.sh.renderOrder = 4; this.world.add(this.sh);
    { const n = 700, p = new Float32Array(n * 6); this.rain = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xc8d6e2, transparent: true, opacity: .32, depthWrite: false })); this.rain.geometry.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.rd = Array.from({ length: n }, () => [Math.random() * 30 - 15, Math.random() * 20 - 10, Math.random() * 30 - 15]); this.rain.frustumCulled = false; this.rain.visible = false; this.near.add(this.rain); }
    this.wx = { ...WX.beau }; const self = this;
    this.env = { height: (x, y) => self.terrain.height(x, y), normal: (x, y, o) => self.terrain.normal(x, y, o), surface: (x, y) => { const q = self.flat.onRunway(x, y); if (q) return q.r.surf === 'H' ? 1 : 0; const c = self.flat.cell(x, y)[0]; return c && c.ap.rw.some(r => r.surf === 'H') && Math.hypot(c.ap.x - x, c.ap.y - y) * c.s < 2500 ? 1 : 0; }, windAt: (h, o) => { const g = Math.max(2, h - (self.f && self.f.d ? self.f.d.gnd : 0)), w = self.wx, k = clamp(Math.log(g / .1) / Math.log(10 / .1), .25, 2.1), v = w.w[1] * KT * k, a = (w.w[0] + clamp(g / 60, 0, 20)) * RAD; return o.set(-Math.sin(a) * v, 0, Math.cos(a) * v); }, turb: .2, dT: 0, qnh: 1013 };
    this.snd = new Sound(); this.snd.on = this.set.sound; this.snd.voice = this.set.voice; this.ctl = new Controls(); this.ctl.sens = this.set.sens; this.S = { ndRange: 20 }; this.view = 'cockpit'; this.cams = new Cameras(this); this.rep = new Replay(this); this.phase = 'home'; this.orb = { a: 2.5, e: .16 }; this.t = 0; this.camP = new THREE.Vector3(); this.ts = 1; this.bank = 0;
    this.terrCv = document.createElement('canvas'); this.terrCv.width = this.terrCv.height = 96;
  }
  async init() {
    this.prog('Chargement des aérodromes…', 20); const rows = await (await fetch('data/airports.json')).json(); this.aps = parseAirports(rows); this.byId = new Map(this.aps.map(a => [a.id, a]));
    this.flat = new Flattener(this.aps, this.terrain); this.terrain.flat = this.flat; this.bld.flat = this.flat; this.terrain.onHeight = t => this.flat.resolve(t); this.apv = new AirportView(this.world, this.aps, this.terrain, this.flat); this.resize(); for (const e of ['resize', 'orientationchange', 'pageshow']) addEventListener(e, () => { this.resize(); setTimeout(() => this.resize(), 400); }); for (const ms of [600, 1500, 4000]) setTimeout(() => this.resize(), ms); this.ui = new UI(this); this.online = this.ui.mv.online = new Online(this); if (this.online.link) this.ui.tab = 'ami'; this.bind();
    const L = store.get('last', {}); this.plan = Object.assign({ plane: 'a320', from: 'LFPG', rw: null, to: 'LFMN', start: 'rwy', wx: 'beau', hour: 11, day: Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 864e5) }, L); if (this.plan.to !== this.plan.from) this.plan.to = null; if (!PLANES[this.plan.plane] || !this.byId.has(this.plan.from)) Object.assign(this.plan, { plane: 'a320', from: 'LFPG' });
    this.preview(); this.last = performance.now(); requestAnimationFrame(t => this.loop(t)); this.ui.home(); await this.wait(9000); $('load').classList.add('off');
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.resize(); this.newer(); } }); this.newer();
  }
  prog(t, p) { $('loadT').textContent = t; $('loadB').style.width = p + '%'; }
  async newer() { // une version plus récente est en ligne : on recharge, sauf pendant un vol
    if (location.protocol !== 'https:' || this.phase === 'fly' || this.online.on) return; try { const v = (await (await fetch('version.json?' + Date.now(), { cache: 'no-store' })).json()).v; if (v && v !== VERSION && sessionStorage.getItem('maj') !== v && this.phase !== 'fly') { sessionStorage.setItem('maj', v); location.reload(); } } catch (e) { }
  }
  resize() {
    // Appli installée sur iPad : la page commence sous la barre d'état, mais sa hauteur annoncée s'arrête d'autant trop tôt,
    // et la marge de sécurité du haut peut valoir zéro. On mesure donc l'écart avec la hauteur réelle de l'écran.
    const R = document.documentElement.style, pr = this.probe || (this.probe = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:absolute;visibility:hidden;padding-top:env(safe-area-inset-top,0px)' })));
    const env = parseFloat(getComputedStyle(pr).paddingTop) || 0, w = innerWidth, ih = innerHeight, app = navigator.standalone || matchMedia('(display-mode: standalone)').matches, sh = w > ih ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height), d = sh - ih, gap = app && d >= 14 && d <= 64 ? d : 0, bar = Math.max(env, gap);
    document.documentElement.classList.toggle('tel', this.tel = Math.min(w, ih) < 500); if (h0(w, ih) && this.phase === 'fly' && !this.paused && !this.over && this.ui) this.ui.pause();
    const h = ih + gap; R.setProperty('--H', h + 'px'); R.setProperty('--B', gap + 'px'); const ios = navigator.standalone === true, G = Math.max(bar, ios && !this.tel ? 32 : 0), C = document.documentElement.classList; C.toggle('nob', !G); R.setProperty('--G', G + 'px');
    // iOS 26 floute le haut des applis installées, sauf si un bandeau uni (#bord) touche ce bord : le menu se place juste dessous
    const auto = this.tel ? bar : G; R.setProperty('--T', (this.set.top === 'aucune' ? 0 : auto + (this.set.top === 'bas' ? 26 : 0)) + 'px');
    this.r.setPixelRatio(this.pr); this.r.setSize(w, h, false); for (const c of [this.cam, this.cam2]) { c.aspect = w / h; c.updateProjectionMatrix(); }
  }

  // --- mise en place d'un vol
  bestEnd(a, rwName) { // piste demandée, sinon la plus longue face au vent
    let b = null, s = -1e9; for (const r of a.rw) for (const e of [0, 1]) { const n = e ? r.he : r.le; if (rwName) { if (n === rwName) return { r, e }; continue; } const h = e ? r.hdg + 180 : r.hdg, q = Math.min(r.len, 3000) + Math.cos((h - this.wx.w[0]) * RAD) * this.wx.w[1] * 60 + (r.surf === 'H' ? 700 : 0); if (q > s) { s = q; b = { r, e }; } } return b || this.bestEnd(a);
  }
  setPlane(id) {
    const s = PLANES[id]; if (this.f && this.f.s === s && this.model && this.model.s === s) return; if (this.model) this.holder.remove(this.model.root); if (this.duo) this.holder.remove(this.duo.in.root, this.duo.out.root); this.duo = null; if (this.cock) this.holder.remove(this.cock.g); this.model = this.models[id] || (this.models[id] = new AircraftModel(s)); if (this.model.fg && FG[id].ext) { this.duo = { out: this.model, in: this.basic || (this.basic = new AircraftModel(s)) }; this.holder.add(this.duo.in.root); } this.cock = this.model.fg && !FG[id].ext ? { eye: this.model.eye, pitch0: this.model.pitch0, fov: this.model.fov, g: new THREE.Group() } : this.cockpits[id] || (this.cockpits[id] = new Cockpit(s)); this.holder.add(this.model.root, this.cock.g); if (FG[id] && !this.models[id].fg) this.need3D(id);
    const c = this.sun2.shadow.camera, z = this.model.size * .62; c.left = c.bottom = -z; c.right = c.top = z; c.near = 1; c.far = z * 5; c.updateProjectionMatrix(); this.shDirty = true;
  }
  async need3D(id) { // remplace l'avion provisoire par le modèle détaillé dès qu'il est chargé
    try { const D = await loadFG(id, k => this.prog("Chargement de l'avion…", 20 + k * 50)); if (this.models[id] && this.models[id].fg) return; this.models[id] = new FGAircraft(PLANES[id], D); if (this.f && this.f.s.id === id) { const m = this.model; this.model = null; if (id === 'rafale') this.basic = m; this.holder.remove(m.root, this.cock.g); this.cock = null; this.setPlane(id); } } catch (e) { console.warn('Modèle 3D indisponible', e); }
  }
  applyWx(p) { const w = this.wx = { ...(typeof p.wxd === 'object' && p.wxd ? p.wxd : WX[p.wx] || WX.beau) }; if (p.wind) w.w = p.wind; Object.assign(this.env, { turb: w.turb, dT: w.dT, qnh: w.qnh, wet: !!w.rain }); this.hour = p.hour ?? 11; this.day = p.day ?? 170; const a = (w.w[0] + 200) * RAD; w.wind = [Math.sin(a) * w.w[1] * .7, -Math.cos(a) * w.w[1] * .7]; w.b0 = w.base; w.t0 = w.top; }
  preview() { this.phase = 'home'; this.orb = { a: 2.45, e: .13 }; this.place({ ...this.plan, start: 'rwy' }); }
  place(p) {
    this.applyWx(p); this.setPlane(p.plane); const s = PLANES[p.plane], f = this.f = new Flight(s, this.env), ap = this.ap = new Autopilot(f); f.assist = this.set.assist; f.eng.forEach(e => e.on = true); this.S.gMax = 1; this.S.std = false; this.arr = null; this.pending = null; this.ab = 0; this.result = null; this.over = false; this.failAt = p.failRandom ? 60 + Math.random() * 400 : null; this.path = [];
    const A = this.byId.get(p.start === 'rwy' ? p.from : p.start === 'air' ? p.at || p.from : p.to || p.from) || this.aps[0], q = this.bestEnd(A, p.start === 'rwy' ? p.rw : p.rwTo); this.cur = { A, q }; let x, y;
    const elev = Math.max(A.elev, 0); this.wx.base = this.wx.b0 + elev; this.wx.top = this.wx.t0 + elev;
    if (p.start === 'rwy') { const t = threshold(q.r, q.e); [x, y] = offset(t.sx, t.sy, t.hdg, Math.min(60, q.r.len * .06) + s.L / 2); this.pending = { x, y, hdg: t.hdg }; f.x = x; f.y = y; f.pos.y = A.elev + 5; f.d.gnd = A.elev; f.setAttitude(t.hdg, 0, 0); f.freeze = true; f.derive(); f.d.gnd = A.elev; ap.hdg = Math.round(t.hdg); ap.alt = Math.round((A.elev / FT + Math.min(5000, s.cruiseAlt)) / 100) * 100; ap.spd = s.vy; this.arrival(p.to && p.to !== p.from ? p.to : A.id, p.rwTo, p.to && p.to !== p.from); }
    else if (p.start === 'air') { const alt = (p.alt || Math.min(s.cruiseAlt, 9000)) * FT; f.placeInAir(A.x, A.y, Math.max(alt, A.elev + 900), 0, s.cruise * .92); ap.hdg = 0; ap.alt = Math.round(f.pos.y / FT / 100) * 100; ap.spd = Math.round(s.cruise * .92); if (p.to) this.arrival(p.to, p.rwTo, true); if (p.fail) { f.eng.forEach(e => { e.on = false; e.n = 0; }); f.in.thr = 0; } this.pending = { air: 1 }; f.freeze = true; }
    else { const t = threshold(q.r, q.e), D = (+p.start.slice(1) || 10) * NM; [x, y] = offset(t.x, t.y, t.hdg + 180, D); const st = s.id === 'dr400' && t.elev > 900 ? 4.5 : 3, alt = t.elev + (D + 300) * Math.tan(st * RAD), close = D < 6 * NM, fl = close ? s.flaps.length - 1 : Math.min(2, s.flaps.length - 1); const cas = close ? s.vref + 5 : Math.min(s.vref + 30, s.flaps[fl].v - 10); f.placeInAir(x, y, alt, t.hdg, cas, close ? -st : -st * .4, fl, 1); if (s.id === 'dr400') f.fuel *= .5; f.armed = !!s.autobrake; this.arrival(A.id, t.name, false); ap.hdg = Math.round(t.hdg); ap.alt = Math.round(alt / FT / 100) * 100; ap.spd = s.vref + 5; this.ab = s.autobrake ? 2 : 0; this.pending = { air: 1 }; f.freeze = true; }
    if (this.phase === 'fly') this.online.spot(p); f.derive(); this.thr = f.in.thr; this.view = 'cockpit'; this.cams.start(); this.rep.clear(); this.S.f = f; this.S.s = s; this.S.ap = ap; this.S.d = f.d; this.envT = 0;
  }
  arrival(id, rw, nav) { // prépare approche et plan de vol vers un aérodrome
    const A = this.byId.get(id); if (!A) return; const q = this.bestEnd(A, rw), t = threshold(q.r, q.e), ap = this.ap; this.arr = { A, t }; ap.ils = q.r.len > 750 || q.r.surf === 'H' ? { ...t } : null; ap.plan = []; ap.wp = 0; const P = (d, n) => { const [x, y] = offset(t.x, t.y, t.hdg + 180, d * NM); return { x, y, id: n }; }, far = between(this.f.x, this.f.y, A.x, A.y).d; if (nav && far > 25 * NM) ap.plan.push(P(this.f.s.fbw ? 18 : 10, 'IAF' + t.name)); if (far > 12 * NM) ap.plan.push(P(this.f.s.fbw ? 9 : 5, 'FAF' + t.name)); ap.plan.push({ x: t.x, y: t.y, id: A.id }); ap.lat = nav && ap.on ? 'NAV' : ap.lat; ap.app = false; ap.gsCap = false;
  }
  async wait(ms) { const t0 = performance.now(); while (this.pending && performance.now() - t0 < ms + 4000) { this.prog('Chargement du relief…', 30 + Math.min(65, (performance.now() - t0) / ms * 65)); await new Promise(r => setTimeout(r, 120)); }
    const t1 = performance.now(); while (!this.pending && !this.terrain.sharp() && performance.now() - t1 < 6000) { this.prog('Mise au point du paysage…', 95 + Math.min(4, (performance.now() - t1) / 1500)); await new Promise(r => setTimeout(r, 120)); } }
  settle() { // attend le relief réel avant de poser l'avion
    const p = this.pending, f = this.f; if (!p) return; this.pt0 = this.pt0 || performance.now(); const rw = this.cur.q.r, late = performance.now() - this.pt0 > 11000; if (!(this.terrain.ready(f.x, f.y) && (rw.ok || p.air)) && !late) return;
    if (late && !rw.ok) { rw.ok = true; this.flat.changed = rw; if (!this.terrain.ready(f.x, f.y)) this.ui.toast('Relief non chargé : vérifie la connexion Internet', 1); }
    if (p.air) { f.freeze = false; const h = this.terrain.height(f.x, f.y); if (f.pos.y < h + 250) f.pos.y = h + 250; } else { f.placeOnGround(p.x, p.y, p.hdg); f.freeze = false; } if (this.arr) { const e = threshold(this.arr.t.rw, this.arr.t.end); if (this.ap.ils) this.ap.ils.elev = e.elev; } this.pending = null; this.pt0 = 0; this.last = performance.now(); f.derive();
  }
  async fly(p, mission) {
    this.snd.start(); this.mission = mission || null; if (this.set.ctl === 'tilt') { const e = await this.ctl.enableTilt(); if (e) { this.ui.toast(e, 1); this.ctl.mode = 'stick'; } } else this.ctl.mode = 'stick'; if (!mission) { store.set('last', this.plan); }
    $('load').classList.remove('off'); this.prog('Préparation du vol…', 20); if (FG[p.plane]) await Promise.race([this.need3D(p.plane), new Promise(r => setTimeout(r, 25000))]); if (p.wx === 'reelle') { p = { ...p, wxd: await this.realWx(this.byId.get(p.start === 'rwy' ? p.from : p.to || p.from)) }; if (!p.wxd) { p.wx = 'beau'; this.ui.toast('Météo réelle indisponible : beau temps utilisé', 1); } } this.args = p; this.phase = 'fly'; this.place(p); this.paused = false; this.ui.fly(); await this.wait(9000); $('load').classList.add('off'); this.ctl.calibrate();
    const n = PLANES[p.plane]; this.ui.toast(mission ? mission.d : p.start === 'rwy' ? `${n.short} sur la piste ${this.cur.q.e ? this.cur.q.r.he : this.cur.q.r.le} de ${this.cur.A.name}. Desserre le frein de parc, puis mets les gaz. Rotation à ${n.vr} kt.` : 'À toi les commandes.', 0, 9000);
  }
  async realWx(a) {
    try { const c = new AbortController(); setTimeout(() => c.abort(), 6000); const j = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${a.lat}&longitude=${a.lon}&current=temperature_2m,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,precipitation,visibility,dew_point_2m&wind_speed_unit=kn`, { signal: c.signal })).json(), w = j.current, base = clamp((w.temperature_2m - w.dew_point_2m) * 125, 60, 3000); this.S.metar = w; return { n: 'Météo réelle', cover: w.cloud_cover / 100, base, top: base + 700 + w.cloud_cover * 14, vis: clamp(w.visibility || 20000, 300, 70000), w: [w.wind_direction_10m, w.wind_speed_10m], turb: clamp((w.wind_gusts_10m - w.wind_speed_10m) / 12, .1, 2.2), dT: w.temperature_2m - 15 + a.elev * .0065, qnh: w.pressure_msl, rain: w.precipitation > .1 }; } catch (e) { return null; }
  }

  // --- commandes
  bind() {
    const f = () => this.f, tog = { gear: () => { const s = f().s; if (s.fixedGear) return this.ui.toast('Train fixe sur le DR400'); if (f().onGround) return this.ui.toast('Train verrouillé au sol'); f().gear = f().gear ? 0 : 1; }, flapd: () => { const F = f(), n = F.flap + 1; if (n < F.s.flaps.length) { if (F.d.cas > F.s.flaps[n].v) return this.ui.toast(`Trop vite pour ce cran : ${F.s.flaps[n].v} kt maximum`, 1); F.flap = n; } }, flapu: () => { f().flap = Math.max(0, f().flap - 1); },
      spoil: () => { const F = f(); if (F.s.id === 'dr400' || F.s.id === 'tbm930') return this.ui.toast('Pas d’aérofreins sur cet avion'); if (!F.onGround && F.spoil === 0 && !F.armed && F.s.autobrake) { F.armed = true; } else if (F.spoil < .4) { F.spoil = .5; F.armed = false; } else if (F.spoil < .9) F.spoil = 1; else { F.spoil = 0; F.armed = false; } if (F.onGround && F.d.gs < 20 && F.s.autobrake && F.spoil === .5 && !F.wasArm) { F.spoil = 0; F.armed = true; F.wasArm = 1; } }, park: () => { f().park = !f().park; }, rev: () => { const F = f(); if (F.s.id === 'dr400' || F.s.id === 'rafale') return this.ui.toast('Pas d’inverseurs sur cet avion'); if (!F.onGround) return this.ui.toast('Inverseurs disponibles au sol seulement'); F.reverse = F.reverse ? 0 : 1; if (F.reverse) this.thr = 0; },
      zoom: () => { const on = this.view === 'cockpit' && this.cams.pose === 'planche'; if (on) this.cams.setPose('face'); else this.cams.setPose('planche'); }, view: () => this.ui.cams(), vue: () => this.cams.next(), pause: () => this.ui.pause(), map: () => this.ui.map(), ap: () => this.ui.apPanel(), atc: () => this.ui.atc(), check: () => this.ui.check(), trimu: () => this.trimBy(.012), trimd: () => this.trimBy(-.012), cal: () => { this.ctl.calibrate(); this.ui.toast('Position neutre enregistrée'); }, brake: () => { } }; this.act = tog;
    this.ctl.act = k => { if (this.phase !== 'fly') return; ({ g: tog.gear, f: tog.flapd, v: tog.flapu, b: tog.spoil, p: tog.pause, escape: tog.pause, c: tog.vue, '0': () => this.cams.reset(), m: tog.map, z: tog.ap, r: tog.rev, k: tog.park, o: tog.trimu, l: tog.trimd }[k] || (() => { }))(); };
    // regard et zoom
    this.cams.bind($('gl'));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.phase === 'fly' && !this.paused && !this.over) this.ui.pause(); });
  }
  trimBy(v) { const f = this.f; if (f.s.fbw) return this.ui.toast('Compensation automatique sur cet avion'); f.trim = clamp(f.trim + v, -.9, .9); f.hold = null; }

  // --- état partagé avec les instruments
  state() {
    const S = this.S, f = this.f, d = f.d, w = f.gust; S.pitch = d.pitch; S.bank = d.bank; S.hdg = d.hdg; S.trk = d.trk; S.alt = d.alt / FT; S.gndAlt = d.gnd / FT; S.vs = d.vs / FT * 60; S.ra = d.ra / FT; S.cas = d.cas || 0; S.mach = d.mach || 0; S.gs = d.gs / KT; S.tas = (d.tas || 0) / KT; S.onG = f.onGround; S.stalled = f.stalled; S.stall = f.stall; S.qnh = this.env.qnh; S.std = S.alt > 6000; S.utc = this.hour; S.ils = this.ap.ils; S.dev = this.ap.ils ? this.ap.dev() : null; if (S.dev && (S.dev.along < -this.ap.ils.len || S.dev.along > 25 * NM || Math.abs(S.dev.loc) > 40)) S.dev = null; S.near = this.apv.near || []; S.ab = this.ab; S.gMax = Math.max(S.gMax || 1, f.g || 1); this.env.windAt(d.alt, this.wv = this.wv || new THREE.Vector3()); S.wind = { v: this.wv.length() / KT, d: wrap360(Math.atan2(-this.wv.x, this.wv.z) * DEG) }; if (S.onG && f.in.brake > .1 && S.gs > 20) S.brkT = Math.min(900, (S.brkT || 40) + S.gs * .01); else S.brkT = Math.max(40, (S.brkT || 40) - .008);
  }
  terrMap() { // relief sous l'écran de navigation, coloré selon la marge
    const f = this.f, km = Math.max(20, (this.S.ndRange || 20) * 1.9), c = this.terrCv.getContext('2d'), n = 96, im = c.createImageData(n, n), s = scaleAt(f.y); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const X = f.x + (i / n - .5) * 2 * km * 1000 / s, Y = f.y - (j / n - .5) * 2 * km * 1000 / s, t = this.terrain.best(9, X, Y, false), h = t ? Math.max(0, this.terrain.sample(t, X, Y)) : 0, m = (f.pos.y - h) / FT, k = (j * n + i) * 4, on = (i + j) % 2; const q = h < 1 ? [0, 50, 90, 200] : m < 0 && f.d.ra > 60 ? [220, 30, 20, 255] : m < 1000 && f.d.ra > 60 ? [220, 170, 20, 230] : [10, 60 + clamp(h / 20, 0, 90), 20, on ? 230 : 120]; im.data.set(q, k); } c.putImageData(im, 0, 0); this.S.terrCanvas = this.terrCv; this.S.terrKm = km;
  }

  loop(t) {
    requestAnimationFrame(q => this.loop(q)); if (this.manual) return; const raw = (t - this.last) / 1000; this.last = t; this.frame(clamp(raw, 0, .1), raw);
  }
  frame(dt, raw = dt) {
    const f = this.f, ap = this.ap; if (!f) return; this.t += dt; this.fr = (this.fr || 0) + 1; this.settle(); const fly = this.phase === 'fly', run = fly && !this.paused && !this.over && !this.pending && !this.rep.on;
    if (this.rep.on) this.rep.play(dt);
    if (run) {
      const k = this.ctl.read(f.in, dt); if (k) this.thr = clamp(this.thr + k * dt * .5, 0, 1); if (ap.athr) this.thr = f.in.thr; else { const s = f.s; f.in.thr = s.supersonic ? Math.min(1, this.thr / .85) : this.thr; if (f.reverse) f.in.thr = Math.max(this.thr, .55); f.ab = s.supersonic ? smooth(.87, 1, this.thr) : 0; }
      if (ap.on && this.ctl.active && !ap.land) { ap.off(); this.ui.toast('Pilote automatique débrayé au manche', 1); } if (this.ab && f.onGround && f.touch && f.d.gs > 3 && f.in.thr < .1 | f.reverse) f.in.brake = Math.max(f.in.brake, [0, .3, .55, 1][this.ab]);
      if (this.failAt !== null && f.time > this.failAt) { this.failAt = null; const e = f.eng[Math.floor(Math.random() * f.eng.length)]; e.on = false; this.ui.toast('Panne moteur', 1); }
      const sub = Math.ceil(this.ts); for (let i = 0; i < sub; i++) { ap.update(dt); f.step(dt); } if (ap.msg) { this.ui.toast(ap.msg); ap.msg = null; } this.hour += dt * this.ts / 3600; this.flightEvents(dt); if (this.fr % 60 === 0) this.path.push([f.x, f.y]); this.snd.calls(f, ap); this.rep.rec();
    }
    if (f.freeze || !fly || this.rep.on) f.derive(); this.state(); if (this.fr % 90 === 5 && this.view === 'cockpit') this.terrMap(); this.snd.update(f, this.view, !fly || this.paused && !this.rep.on || this.rep.on && !this.rep.go, this);
    this.cams.update(dt); const sc = scaleAt(f.y), c = this.cam, alt = c.position.y; sunDir(this.day, this.hour, f.lat, f.lon, this.sd = this.sd || new THREE.Vector3()); this.sky.setTime(this.sd, this.wx, alt); this.terrain.uni.uTime.value = this.t; this.terrain.uni.uSnow.value = this.day < 100 || this.day > 330 ? 1500 : this.day < 140 || this.day > 300 ? 2100 : 2900;
    const agl = Math.max(1, alt - f.d.gnd); c.near = clamp(agl * .12, .8, 60); c.updateProjectionMatrix(); this.terrain.update(f.x, f.y, c, alt); this.apv.update(f.x, f.y, c.position); this.apv.uni.uPx.value = this.r.domElement.height / 2 / Math.tan(c.fov * RAD / 2); this.apv.uni.uLight.value = Math.max(this.sky.night, this.wx.vis < 9000 ? .75 : 0, this.wx.cover > .9 ? .45 : 0); if (this.set.buildings) this.bld.update(f.x, f.y, f.d.agl, c); this.bld.trees.uni.uWinter.value = this.day < 100 || this.day > 325 ? 1 : 0; this.grass.update(f.x, f.y, agl, this.flat); if (this.S.wind) this.apv.wind(this.S.wind.d, this.S.wind.v, this.t); this.sky.updateClouds(f.x, f.y, sc, this.wx, c.position, run ? dt : 0);
    this.near2(dt, fly); this.shadow(); this.online.frame(dt);
    const r = this.r; r.clear(); r.render(this.world, c); r.clearDepth(); r.toneMapping = this.model.fg ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; r.toneMappingExposure = 1.05; r.render(this.near, this.cam2); r.toneMapping = THREE.NoToneMapping;
    if (fly && this.fr % 3 === 0) this.ui.tick(); this.adapt(raw);
  }
  near2(dt, fly) { // avion, cabine et leur lumière
    const f = this.f, ins = fly && this.view === 'cockpit', S = this.sky; if (this.duo) { this.model = ins ? this.duo.in : this.duo.out; this.duo[ins ? 'out' : 'in'].root.visible = false; } this.holder.quaternion.copy(f.q); if (this.model.fg) { this.model.night = S.night; this.model.root.visible = true; this.model.inside(ins); this.model.update(f, this.S, this.paused && !this.rep.on ? 0 : dt, this.t, S.night); } else if (!ins || f.s.id === 'dr400' || f.s.id === 'tbm930' || f.s.id === 'rafale') { this.model.root.visible = true; this.model.update(f, this.paused && !this.rep.on ? 0 : dt, this.t, S.night); this.model.inside(ins); } else this.model.root.visible = false; this.cock.g.visible = ins;
    if (this.model.fg) { } else if (ins) { const fus = this.model.root.children[0]; fus.visible = f.s.id !== 'dr400' && f.s.id !== 'tbm930' && f.s.id !== 'rafale'; if (!this.cowl) this.cowl = {}; const C = this.cowl; if (!C[f.s.id]) { const g = fus.geometry.clone(), P = g.attributes.position, I = g.index.array, k = [], lim = { dr400: -.78, tbm930: -1.2, rafale: -5.05 }[f.s.id] ?? -99; for (let i = 0; i < I.length; i += 3) if (P.getZ(I[i]) < lim && P.getZ(I[i + 1]) < lim && P.getZ(I[i + 2]) < lim) k.push(I[i], I[i + 1], I[i + 2]); g.setIndex(k); const m = new THREE.Mesh(g, fus.material); this.model.root.add(m); C[f.s.id] = m; } for (const k in C) C[k].visible = k === f.s.id; this.cock.update(f, this.S, dt, S.night); }
    else if (this.model.root.children[0]) { this.model.root.children[0].visible = true; if (this.cowl) for (const k in this.cowl) this.cowl[k].visible = false; }
    this.sun2.color.copy(S.light.color); this.sun2.intensity = 2.9; this.sun2.position.copy(S.sun).multiplyScalar(this.model.size * 1.4); if (S.sun.y < -.05) this.sun2.position.y = Math.abs(this.sun2.position.y); this.hemi2.color.copy(S.hemi.color); this.hemi2.groundColor.copy(S.hemi.groundColor); this.hemi2.intensity = this.model.fg ? (ins ? FG[f.s.id].hemi : 1.5) : ins ? 2.1 : 1.6; if (this.model.fg) this.sun2.intensity = ins ? 3.5 : 4.2; if (ins) { const k = this.hemi2.color, l = (k.r + k.g + k.b) / 3; k.setRGB(lerp(k.r, l * 1.06, .7), lerp(k.g, l, .7), lerp(k.b, l * .94, .7)); this.hemi2.groundColor.copy(k).multiplyScalar(.55); } this.near.environmentIntensity = this.model.fg && ins ? .8 : .55;
    if (this.t > (this.envT || 0)) { this.envT = this.t + 20; if (this.envRT) this.envRT.dispose(); this.envRT = this.pm.fromScene(this.envS, 0, .1, 10); this.near.environment = this.envRT.texture; this.near.environmentIntensity = .55; }
    const rn = !!this.wx.rain && fly && f.d.alt < this.wx.base; this.rain.visible = rn && !ins; if (rn && !ins) { const p = this.rain.geometry.attributes.position, a = p.array, v = f.vel; this.rd.forEach((q, i) => { q[1] -= 9 * dt + v.y * dt; q[0] -= v.x * dt; q[2] -= v.z * dt; for (const [k, m] of [[0, 15], [1, 10], [2, 15]]) { q[k] = ((q[k] + m) % (2 * m) + 2 * m) % (2 * m) - m; } const l = .035; a[i * 6] = q[0] + this.cam2.position.x; a[i * 6 + 1] = q[1] + this.cam2.position.y; a[i * 6 + 2] = q[2] + this.cam2.position.z; a[i * 6 + 3] = a[i * 6] + clamp(v.x * l * .5, -2, 2); a[i * 6 + 4] = a[i * 6 + 1] + .45; a[i * 6 + 5] = a[i * 6 + 2] + clamp(v.z * l * .5, -2, 2); }); p.needsUpdate = true; }
  }
  shadow() { // ombre portée au sol
    const f = this.f, s = this.sky.sun, m = this.sh; if (this.shDirty && this.model) { this.shDirty = false; const z = this.model.size / 2, c = new THREE.OrthographicCamera(-z, z, z, -z, .1, 200); c.position.set(0, 100, 0); c.up.set(0, 0, -1); c.lookAt(0, 0, 0); const sc = new THREE.Scene(), old = this.model.root.parent, cl = this.model.root; const vis = cl.visible; cl.visible = true; sc.add(cl); this.r.setRenderTarget(this.shRT); this.r.setClearColor(0, 0); this.r.clear(); this.r.render(sc, c); this.r.setRenderTarget(null); old.add(cl); cl.visible = vis; }
    const h = f.d.agl, a = clamp(1 - h / 700, 0, 1) * smooth(.03, .2, s.y) * .55 * (1 - this.sky.u.uOver.value); m.visible = a > .01; if (!m.visible) return; const k = Math.max(s.y, .12), x = -s.x / k * h, z = -s.z / k * h, sc = scaleAt(f.y), X = f.x + x / sc, Y = f.y - z / sc, g = this.terrain.height(X, Y), n = this.terrain.normal(X, Y, this.nv = this.nv || new THREE.Vector3()); m.position.set(x, g + .12, z); m.scale.set(this.model.size * Math.max(.25, Math.abs(Math.cos(f.d.bank * RAD))), this.model.size, 1); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); m.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -f.d.hdg * RAD)); m.material.uniforms.a.value = a;
  }
  flightEvents(dt) {
    const f = this.f; if (f.touch && f.touch.new) { f.touch.new = false; f.touch.n = (this.bounces = (this.bounces || 0) + 1); if (!this.firstTouch || f.time - this.firstTouch.t > 40) { const q = this.flat.onRunway(f.x, f.y); this.firstTouch = { ...f.touch, rw: q, live: f.touch, hard: f.touch.sink, t: f.time, b: 0 }; } else { this.firstTouch.b++; this.firstTouch.hard = Math.max(this.firstTouch.hard, f.touch.sink); } this.snd.thud(f.touch.sink / 3); }
    if (f.crashed) { this.over = true; this.snd.thud(1); this.ui.end(null, f.crashed); return; }
    const T = this.firstTouch; if (T && f.onGround && f.d.gs < 4 && f.time - T.t > 4) { this.firstTouch = null; this.bounces = 0; f.reverse = 0; const s = f.s, fpm = T.hard / FT * 60, q = T.rw; let sc = 100; sc -= clamp((fpm - (s.fbw ? 240 : 180)) * .09, 0, 45) + clamp((T.live.g - 1.4) * 20, 0, 15) + T.b * 7; let xt = null, dist = null, td = null; if (q) { xt = q.d; const A = threshold(q.r, 0), rev = Math.abs(wrap180(f.d.hdg - q.r.hdg)) > 90, th = threshold(q.r, rev ? 1 : 0); dist = (rev ? (1 - q.t) * q.r.len : q.t * q.r.len) - (rev ? q.r.d1 : q.r.d0); td = rev ? q.r.he : q.r.le; sc -= clamp((xt - 3) * 2.2, 0, 22) + clamp((Math.abs(dist - (q.r.len > 1500 ? 380 : q.r.len * .15)) - 200) * .03, 0, 18); } else sc -= 35; sc = Math.round(clamp(sc, 0, 100)); const good = this.mission ? q && q.r.ap.id === (this.mission.to || q.r.ap.id) : null; this.ui.end({ fpm, g: T.live.g, xt, dist, rw: td, ap: q ? q.r.ap : null, sc, b: T.b, cas: T.cas, good }); if (this.mission && good) { const D = store.get('done', {}); D[this.mission.t] = Math.max(D[this.mission.t] || 0, sc); store.set('done', D); } const n = store.get('hours', 0); store.set('hours', n + f.time / 3600); }
    if (T && !f.onGround && f.d.ra > 60) this.firstTouch = null;
  }
  lighten() { // encore trop lent à la définition minimale : on retire d'abord les ombres au sol, puis l'herbe et un arbre sur deux
    this.lite = (this.lite || 0) + 1; if (this.lite === 1) { this.bld.shade.visible = false; this.bld.trees.shadeMat().visible = false; } else { this.grass.n = 0; if (this.grass.m) this.grass.m.visible = false; this.bld.trees.max /= 2; for (const m of this.bld.trees.g.children) m.geometry.instanceCount >>= 1; }
  }
  adapt(raw) { // ajuste la définition à la puissance de l'iPad
    if (this.q.has('test') || raw > .5) return; this.ft = lerp(this.ft || .017, raw, .03); this.at = (this.at || 0) + raw; if (this.at < 2.5) return; const max = Math.min(devicePixelRatio || 1, 2) * [.7, .85, 1][this.set.quality]; let p = this.pr; if (this.ft > .027) p *= .88; else if (this.ft < .0185) p *= 1.06; p = clamp(p, Math.min(.75, max), max); if (this.phase === 'fly' && this.ft > .034 && this.pr <= Math.min(.75, max) + .04 && (this.lite || 0) < 2) this.lighten(); if (Math.abs(p - this.pr) > .03) { this.pr = p; this.resize(); } this.at = 0;
  }
}
const app = new App(); window.app = app; app.init().catch(e => { $('loadT').textContent = 'Erreur au démarrage : ' + e.message; console.error(e); });
