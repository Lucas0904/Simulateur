// Vie du joueur au sol : départ d'un poste, repoussage par tracteur, et guidage jusqu'à la piste ou au poste.
import * as THREE from '../vendor/three.module.min.js';
import { RAD, DEG, clamp, lerp, wrap180, wrap360, scaleAt } from './geo.js';
import { brumer } from './brume.js';
import { Voie } from './trafic.js';
import { PLANES, proche } from './planes.js';

const TYPE = { a320: 'A320', a350: 'A350', falcon8x: 'Falcon', tbm930: 'TBM', rafale: 'Rafale', dr400: 'DR400', dr500: 'DR500', ask21: 'Planeur', ec130: 'H130', atr72: 'ATR', dhc6: 'Twin Otter', cl415: 'Canadair', b737: '737', b777: '777', a380: 'A380' }, TYPES = ['a350', 'a320', 'falcon8x', 'tbm930', 'dr400'], _q = new THREE.Quaternion(), _y = new THREE.Vector3(0, 1, 0);
const VENTS = ['le nord', 'le nord-est', "l'est", 'le sud-est', 'le sud', 'le sud-ouest', "l'ouest", 'le nord-ouest'];
export const versCap = h => VENTS[Math.round(wrap360(h) / 45) % 8];
export const nomPoste = n => /^(Poste|Aviation)/.test(n) ? n : 'Poste ' + n;

export class Hub {
  constructor(app) {
    this.a = app; this.push = null; this.but = null; this.r = null; this.t = 0;
    const m = brumer(Object.assign(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .85, depthWrite: false }), { userData: {} }), app.terrain.uni), old = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => { old && old(s, r); s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n mvPosition.xyz *= .994; gl_Position = projectionMatrix * mvPosition;'); };
    this.ruban = new THREE.Mesh(new THREE.BufferGeometry(), m); this.ruban.frustumCulled = false; this.ruban.visible = false; this.ruban.renderOrder = 4; app.world.add(this.ruban);
  }
  taille(id) { return id === 'rafale' ? 3 : TYPES.indexOf(proche(id)); }
  geo() { const g = this.a.f.s.gear, nez = -g.find(q => q.steer).p[2], roues = Math.max(...g.map(q => q.p[2])); return { nez, roues, wb: nez + roues }; }

  // --- choix du poste
  async postes(A, plane) { const R = await this.a.trafic.donnees(A); return R ? this.pour(R, plane, this.a.plan && this.a.plan.rw) : []; }
  pour(R, plane, rw) { // postes convenant à l'avion, les mieux adaptés d'abord, sans ceux d'où il toucherait un bâtiment (vers toute piste, ou vers la piste rw)
    const k = this.taille(plane), T = R.postes.filter(p => p.nd >= 0 && !p.etroit && p.k <= k && (k > 2 || p.k >= k - 1) && !p.non.includes(plane)), M = rw ? T.filter(p => !p.non.includes(plane + ':' + rw)) : T, L = M.length ? M : T; const e = L.filter(p => p.k === k); return (e.length ? e : L).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
  }
  async prepare(p) { // charge le terrain avant de placer l'avion ; rend faux si aucun poste ne convient
    const A = this.a.byId.get(p.from); let R = A && await this.a.trafic.donnees(A); for (let i = 0; R === null && i < 40; i++) { await new Promise(r => setTimeout(r, 100)); R = await this.a.trafic.donnees(A); }
    this.R = R || null; if (R) this.a.flat.poseAire(R); return !!(R && this.pour(R, p.plane).length);
  }
  place(p, A) { // poste demandé, sinon un poste au hasard
    const R = this.R, L = this.pour(R, p.plane, this.pisteDepart()), N = L.filter(s => /^[A-Z]\d/.test(s.nom)), H = N.length ? N : L, O = this.a.online && this.a.online.on ? this.a.online.poste(L, R) : null, V = O && O.miens.length ? O.miens : H, q = (O ? O.libres : L).find(s => s.nom === p.stand) || V[Math.floor(Math.random() * V.length)], [x, y] = R.merc(q.X, q.Z); if (O && p.stand && q.nom !== p.stand && L.some(s => s.nom === p.stand)) this.a.ui.toast(`Le poste ${p.stand} est pris par un ami : départ du poste ${q.nom}.`, 0, 9000);
    if (this.taille(p.plane) > 2 && this.a.byId.get(p.from) === A) { // avion léger, sans repoussage : garé nez vers la sortie, sinon il devrait faire demi-tour entre les hangars
      const s = PLANES[p.plane], n = -s.gear.find(g => g.steer).p[2] * 2, r = q.h * RAD, V = R.adj[q.nd] || []; let av = 0; for (const [j] of V) av = Math.max(av, ((R.X[j] - q.cx) * Math.sin(r) - (R.Z[j] - q.cz) * Math.cos(r)) / (Math.hypot(R.X[j] - q.cx, R.Z[j] - q.cz) || 1)); if (V.length && av < .3) { const [x, y] = R.merc(q.X - Math.sin(r) * n, q.Z + Math.cos(r) * n); return { nom: q.nom, x, y, hdg: wrap360(q.h + 180), p: q, A }; }
    }
    return { nom: q.nom, x, y, hdg: q.h, p: q, A };
  }
  raz() { this.vol = 0; /* nouveau vol : on ne vient pas d'atterrir */ this.push = null; this.but = null; this.r = null; this.dit = null; this.ruban.visible = false; this.auto = 0; }

  // --- où en est l'avion
  auPoste() { const a = this.a, f = a.f, P = a.poste; if (!P || !f.onGround || f.d.gs > .4 || this.push) return null; const g = this.geo(), h = f.d.hdg * RAD, sc = scaleAt(f.y); return Math.hypot((f.x - P.x) * sc + Math.sin(h) * g.nez, (f.y - P.y) * sc + Math.cos(h) * g.nez) < 6 ? P : null; }
  pisteDepart() { const a = this.a, q = a.cur.q; return q.e ? q.r.he : q.r.le; }

  // --- repoussage
  options() { // chaque façon de repousser : trajet des roues principales et cap final du nez
    const T = this.a.trafic, R = T.R, P = this.auPoste(); if (!R || !P || P.A !== R.A) return []; const g = this.geo(), f = this.a.f, [X, Z] = R.loc(f.x, f.y), h = f.d.hdg * RAD, m = [X - Math.sin(h) * g.roues, Z + Math.cos(h) * g.roues];
    const s = T.sortie(P.p), j = s.j, J = [R.X[j], R.Z[j]], derriere = q => (q[0] - m[0]) * -Math.sin(h) + (q[1] - m[1]) * Math.cos(h) > 6, rt = T.route(R.A, ...R.merc(...J), { rwy: this.pisteDepart() }), back = g.wb + 32, L = [];
    const vu = R.adj[j].map(q => q[0]).filter(i => !(s.pts.length > 1 && Math.hypot(R.X[i] - s.pts[s.pts.length - 2][0], R.Z[i] - s.pts[s.pts.length - 2][1]) < .5)), pts0 = [m, ...s.pts.filter(derriere)];
    let bon = null; if (rt) { const e = R.loc(...rt.pts[Math.min(rt.pts.length - 1, 4)]); bon = Math.atan2(e[0] - J[0], -(e[1] - J[1])) * DEG; }
    for (const i of vu) { const dx = R.X[i] - J[0], dz = R.Z[i] - J[1], l = Math.hypot(dx, dz) || 1, cap = wrap360(Math.atan2(-dx, dz) * DEG); if (Math.abs(wrap180(cap - f.d.hdg)) > 150 || L.some(o => Math.abs(wrap180(o.cap - cap)) < 50)) continue; L.push({ cap, pts: [...pts0, [J[0] + dx / l * back, J[1] + dz / l * back]], ec: bon === null ? 90 : Math.abs(wrap180(cap - bon)) }); }
    if (!L.length) L.push({ cap: f.d.hdg, pts: pts0.length > 1 ? pts0 : [m, [m[0] - Math.sin(h) * (back + 14), m[1] + Math.cos(h) * (back + 14)]], ec: 90 });
    L.sort((a, b) => a.ec - b.ec); if (L[0].ec < 60) L[0].bon = 1; return L;
  }
  pousse(o) {
    const f = this.a.f; f.park = false; this.a.thr = 0; f.reverse = 0; this.push = { voie: new Voie(o.pts, 1.9, 0), s: 0, v: 0, t0: f.time, R: this.a.trafic.R, hdg: f.d.hdg }; this.a.ui.toast('Repoussage en cours. Le tracteur dirige l\'avion : ne touche ni aux freins ni aux gaz.', 0, 6000);
  }
  stop(t) { const f = this.a.f; this.push = null; f.vel.x = f.vel.z = 0; f.om.set(0, 0, 0); f.park = true; if (t) this.a.ui.toast(t, 0, 7000); }
  step(dt) { // après la physique : le tracteur impose la position et le cap
    const u = this.push, f = this.a.f; if (!u) return; if (f.time < u.t0 || u.R !== this.a.trafic.R || f.crashed) { this.push = null; return; }
    if (f.park || this.a.thr > .3) return this.stop('Repoussage interrompu.'); const g = this.geo(), v = u.voie, bl = this.gene(u), vt = bl ? 0 : Math.max(.3, Math.min(1.9, v.en(u.s)[2]));
    u.v += clamp(vt - u.v, -.8 * dt, .3 * dt); if (bl && !u.dit) { u.dit = 1; this.a.ui.toast(`On attend le passage de ${bl.cs}.`); } u.s = Math.min(v.L, u.s + u.v * dt); const [mx, mz] = v.en(u.s), h0 = u.hdg * RAD, [X, Z] = u.pos || (u.pos = u.R.loc(f.x, f.y)), dx = X + Math.sin(h0) * g.nez - mx, dz = Z - Math.cos(h0) * g.nez - mz, l = Math.hypot(dx, dz) || 1;
    u.hdg = wrap360(Math.atan2(dx, -dz) * DEG); const nx = mx + dx / l * g.roues, nz = mz + dz / l * g.roues; f.vel.x = dt ? (nx - X) / dt : 0; f.vel.z = dt ? (nz - Z) / dt : 0; u.pos = [nx, nz]; [f.x, f.y] = u.R.merc(nx, nz);
    const c = wrap180(u.hdg - f.d.hdg); f.q.premultiply(_q.setFromAxisAngle(_y, -c * RAD)); f.om.set(0, 0, 0); f.derive();
    if (u.s >= v.L - .3) { this.stop(`Repoussage terminé, frein de parc serré. Suis la ligne verte jusqu'à la piste ${this.pisteDepart()}.`); this.a.poste = null; this.but = { rwy: this.pisteDepart() }; this.r = null; this.t = 0; }
  }
  gene(u) { // avion derrière
    const v = u.voie; for (const o of this.a.trafic.avions) { if (o.phase === 'parking' || o.haut > 40 || !o.champ || o.champ !== this.a.trafic.C) continue; for (let s = 10; s < 70; s += 12) { const p = v.en(Math.min(v.L, u.s + s)); if (Math.hypot(o.X - p[0], o.Z - p[1]) < 42 && u.s + s < v.L + 40) return o; } } return null;
  }

  // --- guidage
  guide(but) { this.but = but; this.r = null; this.t = 0; this.dit = null; if (!but) this.ruban.visible = false; }
  update(dt) {
    const a = this.a, f = a.f, R = a.trafic.R; if (!f || a.phase !== 'fly') { this.ruban.visible = false; return; }
    if (!f.onGround) { if (this.but && this.but.rwy && f.d.agl > 30) this.guide(null); this.vol = f.d.agl > 60 ? 1 : this.vol; this.ruban.visible = false; return; }
    if (this.vol && f.d.gs < 32 && R) { this.vol = 0; const p = a.trafic.posteJoueur(R.A, f.s.id); if (p) { this.guide({ poste: p }); a.poste = { ...p, A: R.A }; a.trafic.passage(a.poste); a.ui.toast(`Suis la ligne verte jusqu'à ta place : ${nomPoste(p.nom)}.`, 0, 7000); } }
    if ((this.t -= dt) < 0 && this.but && !this.push && R) { this.t = 1; this.calcule(R); } { const c = this.r && !this.push && R && a.trafic.C ? a.trafic.C.aCeder() : null, k = c ? c.a.id : null; this.cede = c; if (k !== (this.kc || null)) { this.kc = k; if (this.r) this.trace(); } } const r = this.r; this.ruban.visible = !!r && a.set.guide !== false && !a.rep.on; if (!r) return; const sc = scaleAt(f.y); this.ruban.position.set((r.bx - f.x) * sc, 0, -(r.by - f.y) * sc); this.ruban.material.color.setScalar(lerp(.55, 1, clamp(a.sky.sun ? a.sky.sun.y * 4 : 1, 0, 1)));
  }
  calcule(R) {
    const f = this.a.f, [X, Z] = R.loc(f.x, f.y); if (this.but.poste && this.auPoste()) { this.a.ui.toast(`${nomPoste(this.but.poste.nom)} : tu es arrivé. Serre le frein de parc.`, 0, 6000); this.guide(null); return; }
    if (this.r) { const [s, d] = this.r.v.pres(X, Z, this.r.s - 60, this.r.s + 400); if (d < 45) { this.r.s = s; if (this.but.rwy && this.a.flat.onRunway(f.x, f.y) && s > this.r.v.L - 30) return this.guide(null); if (s > this.r.fait + 60 || this.a.trafic.t > this.r.frais) this.trace(); return; } }
    const q = this.a.trafic.route(R.A, f.x, f.y, this.but); if (!q) { this.r = null; this.ruban.visible = false; return; } this.r = { ...q, s: 0, fait: 0, bx: f.x, by: f.y, R }; this.trace(); if (this.but.poste && this.a.poste && this.a.poste.A === R.A && this.vol !== undefined) this.a.trafic.passage(this.a.poste); // nouveau trajet : les avions garés trop près s'en vont
  }
  trace() { // ruban à chevrons posé sur le sol, 700 m devant l'avion
    const r = this.r, T = this.a.terrain, v = r.v, P = [], C = [], I = [], s0 = Math.max(0, r.s - 5), s1 = Math.min(v.L, r.s + 760), W = .55, put = (X, Z, c) => { const [x, y] = r.R.merc(X, Z), k = r.R.s, [bx, bz] = [(x - r.bx) * k, -(y - r.by) * k]; P.push(bx, T.height(x, y) + .06, bz); C.push(...c); return P.length / 3 - 1; };
    r.fait = r.s; r.frais = this.a.trafic.t + 6; const g = [.12, .85, .35], o = [1, .55, .05]; let n = 0; const stops = r.arrets.map(h => v.pres(...r.R.loc(h.x, h.y))[0]); if (this.cede) stops.push(this.cede.s - 12);
    for (let s = s0; s < s1; s += 4) { const a = v.en(s), b = v.en(s + 1), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, px = -dz / l, pz = dx / l, c = stops.some(q => s > q - 45 && s < q + 2) ? o : g; const i = put(a[0] + px * W, a[1] + pz * W, c), j = put(a[0] - px * W, a[1] - pz * W, c); if (n++) I.push(i - 2, i, j, i - 2, j, j - 2); }
    const nr = P.length / 3; for (let s = Math.ceil(s0 / 24) * 24; s < s1 - 4; s += 24) { const a = v.en(s), b = v.en(s + 1), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, e = [dx / l, dz / l], c = [.75, 1, .8]; const A = put(a[0] + e[0] * 3, a[1] + e[1] * 3, c), B = put(a[0] - e[1] * 1.7, a[1] + e[0] * 1.7, c), D = put(a[0] + e[1] * 1.7, a[1] - e[0] * 1.7, c); I.push(A, B, D); }
    const G = this.ruban.geometry; G.dispose(); const N = this.ruban.geometry = new THREE.BufferGeometry(); N.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); N.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); N.setIndex(I); this.ruban.material.side = THREE.DoubleSide;
  }
  texte() { // consigne courte pour le bandeau
    const r = this.r; if (!r || !this.but || this.push) return null; const v = r.v, m = d => d < 1000 ? Math.max(10, Math.round(d / 10) * 10) + ' m' : (d / 1000).toFixed(1).replace('.', ',') + ' km';
    const h = r.arrets.map(q => [v.pres(...r.R.loc(q.x, q.y))[0] - r.s, q]).find(q => q[0] > -4 && !(this.a.atc && this.a.atc.franchit(q[1].rwy))), t = r.voies.find(q => q.s > r.s + 5), cap = s => { const a = v.en(s), b = v.en(s + 4); return Math.atan2(b[0] - a[0], -(b[1] - a[1])) * DEG; }; const L = [];
    if (h && h[0] < 90) return { t: `Arrête-toi avant la piste ${h[1].rwy}, dans ${m(Math.max(0, h[0]))}`, o: 1 };
    const c = this.cede, sens = c && (Math.abs(c.cote) < 25 ? 'devant toi' : c.cote > 0 ? 'à droite' : 'à gauche'); if (c) return { t: c.suit ? `Garde tes distances : ${TYPE[c.a.type] || 'avion'} devant toi` : `Cède le passage : ${TYPE[c.a.type] || 'avion'} ${sens}`, o: 1 };
    if (t) { const d = wrap180(cap(t.s + 45) - cap(Math.max(0, t.s - 45))); L.push(`Dans ${m(t.s - r.s)}, ${d > 25 ? 'à droite' : d < -25 ? 'à gauche' : 'tout droit'} sur ${t.nom}`); } else L.push(this.but.rwy ? `Piste ${this.but.rwy} dans ${m(v.L - r.s)}` : `${nomPoste(this.but.poste.nom)} dans ${m(v.L - r.s)}`);
    return { t: L[0] };
  }
}
