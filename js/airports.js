// Aérodromes : aplanissement du relief sous les pistes, revêtement, marquages, balisage, PAPI.
import * as THREE from '../vendor/three.module.min.js';
import { BR, brumer } from './brume.js';
import './grade.js';
import { RAD, FT, NM, clamp, lerp, smooth, scaleAt, lonToX, latToY, between, offset } from './geo.js';

export function parseAirports(rows) {
  return rows.map(r => {
    const a = { id: r[0], iata: r[1], name: r[2].replace(/\s*(International)?\s*(Airport|airport|Airfield|airfield)\b/g, '').replace(/ Air Base/, '').trim(), city: r[3], size: r[4], lat: r[5], lon: r[6], elev: r[7], x: lonToX(r[6]), y: latToY(r[5]), rw: [] };
    for (const w of r[8]) {
      const x0 = lonToX(w[3]), y0 = latToY(w[2]), x1 = lonToX(w[5]), y1 = latToY(w[4]), b = between(x0, y0, x1, y1);
      const rw = { ap: a, le: w[0], he: w[1], x0, y0, x1, y1, len: b.d, hdg: b.brg, w: w[6], surf: w[7], lit: w[8], e0: w[9] ?? a.elev, e1: w[10] ?? a.elev, d0: w[11], d1: w[12], approx: w[13], ok: false };
      a.rw.push(rw);
    }
    a.len = Math.max(...a.rw.map(r => r.len));
    return a;
  });
}
// Extrémité d'atterrissage : seuil décalé compris. end 0 = premier QFU, 1 = opposé.
export function threshold(rw, end) {
  const hdg = end ? (rw.hdg + 180) % 360 : rw.hdg, dis = end ? rw.d1 : rw.d0, X = end ? rw.x1 : rw.x0, Y = end ? rw.y1 : rw.y0;
  const [x, y] = offset(X, Y, hdg, dis), t = dis / rw.len, a = end ? rw.e1 : rw.e0, b = end ? rw.e0 : rw.e1;
  return { x, y, hdg, elev: lerp(a, b, t), len: rw.len - dis, name: end ? rw.he : rw.le, rw, end, sx: X, sy: Y, selev: a };
}

// Raccorde le relief au profil des pistes.
export class Flattener {
  constructor(aps, terrain) {
    this.t = terrain; this.grid = new Map(); this.C = 8000;
    for (const a of aps) for (const r of a.rw) {
      const s = scaleAt(r.y0), m = 450 / s; r.bx = [Math.min(r.x0, r.x1) - m, Math.min(r.y0, r.y1) - m, Math.max(r.x0, r.x1) + m, Math.max(r.y0, r.y1) + m];
      r.dx = r.x1 - r.x0; r.dy = r.y1 - r.y0; r.L2 = r.dx * r.dx + r.dy * r.dy; r.s = s;
      for (let i = Math.floor(r.bx[0] / this.C); i <= Math.floor(r.bx[2] / this.C); i++) for (let j = Math.floor(r.bx[1] / this.C); j <= Math.floor(r.bx[3] / this.C); j++) { const k = i * 100003 + j; if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(r); }
    }
    this.empty = [];
  }
  cell(x, y) { return this.grid.get(Math.floor(x / this.C) * 100003 + Math.floor(y / this.C)) || this.empty; }
  near(x0, y0, x1, y1) {
    const out = new Set(), n = (x1 - x0) / this.C; if (n > 6) return this.empty;
    for (let i = Math.floor(x0 / this.C); i <= Math.floor(x1 / this.C); i++) for (let j = Math.floor(y0 / this.C); j <= Math.floor(y1 / this.C); j++) for (const r of this.grid.get(i * 100003 + j) || this.empty) if (r.ok && r.bx[0] < x1 && r.bx[2] > x0 && r.bx[1] < y1 && r.bx[3] > y0) out.add(r);
    return [...out];
  }
  // Cale les altitudes de piste sur le relief quand la base est absente ou incohérente.
  resolve(t) {
    if (t.z < 12) return;
    const S = 2 * Math.PI * 6378137 / 2 ** t.z, x0 = t.x * S - Math.PI * 6378137, y1 = Math.PI * 6378137 - t.y * S;
    const seen = new Set();
    for (let i = Math.floor(x0 / this.C); i <= Math.floor((x0 + S) / this.C); i++) for (let j = Math.floor((y1 - S) / this.C); j <= Math.floor(y1 / this.C); j++) for (const r of this.grid.get(i * 100003 + j) || this.empty) {
      if (r.ok || seen.has(r)) continue; seen.add(r);
      const h0 = this.t.best(t.z, r.x0, r.y0, true), h1 = this.t.best(t.z, r.x1, r.y1, true);
      if (!h0 || !h1 || h0.z < 12 || h1.z < 12) continue;
      const a = this.t.sample(h0, r.x0, r.y0), b = this.t.sample(h1, r.x1, r.y1), bad = v => Math.abs(v) > 18;
      if (r.approx || bad(a - r.e0) || bad(b - r.e1)) { r.e0 = Math.max(0, a); r.e1 = Math.max(0, b); const g = (r.e1 - r.e0) / r.len, mx = r.len < 700 && r.ap.elev > 900 ? .19 : .02; if (Math.abs(g) > mx) { const m = (r.e0 + r.e1) / 2, k = Math.sign(g) * mx * r.len / 2; r.e0 = m - k; r.e1 = m + k; } }
      r.ok = true; this.changed = r;
      for (const n of this.t.nodes.values()) if (n.mesh && n.z > 9) { const X = n.x * n.S - Math.PI * 6378137, Y = Math.PI * 6378137 - n.y * n.S; if (r.bx[0] < X + n.S && r.bx[2] > X && r.bx[1] < Y && r.bx[3] > Y - n.S) n.dirty = true; }
    }
  }
  // Parkings et voies de l'aérodrome actif : surface lisse préparée hors ligne (tools/aires.py)
  poseAire(R) {
    const z = R && R.d.z; if (this.aire && this.aire.R === R || !z && !this.aire) return; const vieux = this.aire, zone = a => a && [a.X0, a.Y0 - a.nyc, a.X0 + a.nxc, a.Y0]; this.aire = null; if (z) { const [x0, z0, pas, nx, ny, base, v, w] = z, s = R.s, W = new Uint8Array(w.length); for (let i = 0; i < w.length; i++) W[i] = w.charCodeAt(i) - 48; this.aire = { R, X0: R.A.x + x0 / s, Y0: R.A.y - z0 / s, k: s / pas, nx, ny, nxc: (nx - 1) * pas / s, nyc: (ny - 1) * pas / s, base, v: Int16Array.from(v), W }; }
    for (const b of [zone(vieux), zone(this.aire)]) if (b) for (const n of this.t.nodes.values()) if (n.mesh && n.z > 9) { const X = n.x * n.S - Math.PI * 6378137, Y = Math.PI * 6378137 - n.y * n.S; if (b[0] < X + n.S && b[2] > X && b[1] < Y && b[3] > Y - n.S) n.dirty = true; }
  }
  lisse(x, y, h) { const a = this.aire, u = (x - a.X0) * a.k, v = (a.Y0 - y) * a.k; if (!(u >= 0 && v >= 0 && u < a.nx - 1 && v < a.ny - 1)) return h; const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j; let W = 0, H = 0; for (const [p, q] of [[(1 - f) * (1 - g), j * a.nx + i], [f * (1 - g), j * a.nx + i + 1], [(1 - f) * g, (j + 1) * a.nx + i], [f * g, (j + 1) * a.nx + i + 1]]) { const w = a.W[q] * p; W += w; H += w * a.v[q]; } return W > .01 ? lerp(h, a.base + H / W / 10, Math.min(1, W / 9)) : h; }
  touche(x0, y0, x1, y1) { const a = this.aire; return !!a && a.X0 < x1 && a.X0 + a.nxc > x0 && a.Y0 > y0 && a.Y0 - a.nyc < y1; }
  apply(x, y, h, list) {
    if (this.aire) h = this.lisse(x, y, h);
    list = list || this.cell(x, y); let ws = 0, hs = 0, wm = 0;
    for (const r of list) {
      if (!r.ok || x < r.bx[0] || x > r.bx[2] || y < r.bx[1] || y > r.bx[3]) continue;
      const t = ((x - r.x0) * r.dx + (y - r.y0) * r.dy) / r.L2, c = clamp(t, 0, 1), d = Math.hypot(x - r.x0 - c * r.dx, y - r.y0 - c * r.dy) * r.s;
      const w = 1 - smooth(r.w / 2 + 45, r.w / 2 + (r.ap.elev > 900 && r.len < 700 ? 130 : 330), d); if (w <= 0) continue;
      const k = w * w * w * w; ws += k; hs += k * lerp(r.e0, r.e1, clamp(t, -60 / r.len, 1 + 60 / r.len)); wm = Math.max(wm, w);
    }
    return ws ? lerp(h, hs / ws, wm) : h;
  }
  onRunway(x, y) {
    for (const r of this.cell(x, y)) { const t = ((x - r.x0) * r.dx + (y - r.y0) * r.dy) / r.L2; if (t < -.02 || t > 1.02) continue; const d = Math.abs((x - r.x0) * r.dy - (y - r.y0) * r.dx) / Math.sqrt(r.L2) * r.s; if (d < r.w / 2 + 4) return { r, t, d }; }
    return null;
  }
}

const FONT = { 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001010010', 8: '111101111101111', 9: '111101111001111', L: '100100100100111', R: '110101110101101', C: '111100100100111' };

export const LV = `attribute vec4 col; attribute vec3 dir; attribute float size; uniform float uPx, uLight, uCurve, uFog, uMou, uT; varying vec4 vC; varying vec2 vH; varying float vR;
#include <brume_od>
void main(){ vec4 w = modelMatrix * vec4(position,1.); vec3 to = cameraPosition - w.xyz; float d = length(to); vec2 q = w.xz - cameraPosition.xz; w.y -= dot(q,q)*uCurve;
 float a = dir.z < .5 && dir.z > -.5 || dir.z > 2.5 ? 1. : smoothstep(0., .15, dot(normalize(to.xz), dir.xy)); float day = step(1.5, dir.z); if (dir.z < -.5) { a *= step(fract(uT * 1.5), .12); day = .6; } // feu à éclats
 vec4 v = viewMatrix * w; v.xyz *= uMou * uLight > .02 && d < 2600. ? mix(.985, .66, uMou) : .985; gl_Position = projectionMatrix * v;
 float s = size * uPx / max(d, 1.); vec2 o2 = brOD(cameraPosition, -to / d, d); float od = o2.x + o2.y, on = a * max(uLight, day) * clamp(s * 1.4 + .35 * (.12 + .88 * exp(-d / 7000.)), 0., 1.);
 float core = clamp(s, 2.2, 26.), ha = (1. - exp(-od * 1.3)) * exp(-od * .62), hr = max(uPx * .021 * smoothstep(.05, .8, od) * (.6 + .6 * uLight), size * uPx * 2.2 / max(d, 60.) * smoothstep(.05, .5, od)); float nu = clamp(uLight * 5. - 4., 0., 1.); ha /= sqrt(max(1., hr * d / (uPx * 45.))); float S = max(core, min(hr * 2., 150.)); // feu direct, puis halo de diffusion
 vR = uMou * (1. - smoothstep(900., 2600., d)) * on; if (vR > .02) S = max(S, min(core * 13., 170.)); // sol mouillé : traînée du feu sous lui-même
 gl_PointSize = S; vH = vec2(core / S, S > core + 1. ? ha * on * mix(.30, .85, nu) : 0.); vC = vec4(col.rgb, on * min(1., mix(22. * min(1., 3500. / d), 60., nu) * exp(-od - d * uFog * .55))); if (vC.a + vH.y < .006) gl_Position = vec4(2., 2., 2., 1.); }`;
export const LF = `varying vec4 vC; varying vec2 vH; varying float vR; void main(){ float q = length(gl_PointCoord - .5) * 2., r = q / vH.x; float g = exp(-r*r*3.5) * (1. - smoothstep(.8, 1., r)) * vC.a, h = vH.y * (exp(-q * 4.6) * .8 + exp(-q * q * 5.) * .2) * (1. - smoothstep(.7, 1., q)); if (vR > .02) { vec2 q2 = gl_PointCoord * 2. - 1.; h += step(0., q2.y) * vR * .85 * exp(-abs(q2.x) / max(vH.x, .02) * 1.9) * exp(-q2.y * 2.7) * (1. - smoothstep(.75, 1., q2.y)) * vC.a; } if (g + h < .004) discard; gl_FragColor = vec4((mix(vC.rgb, vec3(1.), smoothstep(.5, 1., g) * .7) * g + vC.rgb * h) / (g + h), g + h); }`;

// Matière des pistes : enrobé posé par bandes, joints, fissures pontées, rustines, peinture usée, bords mangés par l'herbe. vR = (longueur, travers, demi-largeur, genre).
const SURF = `uniform float uNei, uWet; uniform sampler2D uHer; uniform vec4 uSai; varying float vG; varying vec4 vR; varying vec3 vD;
float hq(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float nq(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hq(i), hq(i+vec2(1,0)), f.x), mix(hq(i+vec2(0,1)), hq(i+vec2(1,1)), f.x), f.y); }
void pre(inout vec4 c){ // piste en herbe : brins, bandes de tonte, milieu usé par les roues, trèfle et taches sèches
  vec2 p = vR.xy; float d = length(vD), fw = max(fwidth(p.x), fwidth(p.y)); mat2 M = mat2(.82, .57, -.57, .82);
  vec3 t1 = texture2D(uHer, p / 1.9).rgb, t2 = texture2D(uHer, M * p / 7.3).rgb, t3 = texture2D(uHer, M * M * p / 31.).rgb; vec3 L = vec3(.3,.6,.1);
  float k1 = dot(t1, L) / .10, k2 = dot(t2, L) / .10, k3 = dot(t3, L) / .10, big = nq(p * vec2(.021, .06)), moy = nq(p * .23) * .6 + nq(p * .9) * .4;
  float usure = exp(-p.y * p.y / 9.) * .55 + .45 * exp(-(abs(p.y) - 2.) * (abs(p.y) - 2.) / .5); usure *= smoothstep(.30, .75, nq(p * vec2(.03, .5)) * .6 + moy * .4);
  float ton = sin(p.y * 3.1416 / 2.4 + (nq(vec2(p.x * .05, 3.)) - .5) * .5); vec3 g = c.rgb * vec3(.56, .60, .56) * (1. + .085 * smoothstep(-.35, .35, ton) - .04) * (.86 + .30 * big);
  float sec = smoothstep(.52, .78, moy * .55 + big * .45); g = mix(g, vec3(.165,.16,.075), sec * .38 * (1. - uSai.x)); g = mix(g, vec3(.06,.105,.035), smoothstep(.62, .80, nq(p * .41 + 17.)) * .35); g = mix(g, vec3(.17,.145,.09), clamp(usure, 0., 1.) * .62);
  float f1 = 1. - smoothstep(.02, .10, fw); g *= mix(1., clamp(mix(k2, k1, .66), .42, 1.6), .22 + .55 * f1) * mix(1., clamp(k3, .6, 1.5), .5); c.rgb = g;
  float e = vR.z - abs(p.y) + (nq(p * .5) - .5) * 2.4 + (nq(p * 2.1) - .5); c.a *= smoothstep(-.2, 2.2, e); }
void surf(inout vec4 c){ if (vR.w > 2.5) { pre(c); return; } if (vR.w > 1.5) return; float d = length(vD); vec2 p = vR.xy; float fw = max(fwidth(p.x), fwidth(p.y)), fine = 1. - smoothstep(.02, .12, fw), mid = 1. - smoothstep(.15, .8, fw);
  float big = nq(p * vec2(.012, .09)) * .6 + nq(p * vec2(.05, .31) + 7.) * .4, sp = nq(p * 1.3) * .5 + nq(p * 4.1) * .5, gr = fine > 0. ? nq(p * 41.) * .30 + nq(p * mat2(83., 31., -31., 83.)) * .38 + nq(p * 197.) * .32 : .5;
  if (vR.w < .5) {
    float lane = 5., li = floor(p.y / lane + .5), lf = abs(fract(p.y / lane + .5) - .5) * lane; float wob = (nq(vec2(p.x * .35, li * 9.)) - .5) * .09;
    c.rgb *= .80 + .34 * big; c.rgb *= 1. + mid * .13 * (sp - .5); c.rgb *= 1. + fine * .62 * (gr - .5); c.rgb *= 1. + mid * .10 * (nq(p * vec2(.09, 2.3)) - .5); c.rgb *= .97 + .06 * hq(vec2(li, 3.));
    float je = 1. - smoothstep(.02, .02 + max(.035, fw), abs(.5 * lane - lf + wob)); c.rgb *= 1. - .25 * je * mid;
    float ci = floor(p.x / 37. + .5), cc = abs(p.x - ci * 37. - (nq(vec2(p.y * .55, ci)) - .5) * 1.6 - (nq(vec2(p.y * 2.7, ci + 5.)) - .5) * .22); float ck = 1. - smoothstep(.03, .03 + max(.05, fw), cc); c.rgb = mix(c.rgb, vec3(.028,.029,.031), ck * mid * .75 * step(.3, hq(vec2(ci, 5.))));
    float fy = p.y - (li + .28 * (hq(vec2(li, 8.)) - .5)) * lane - (nq(vec2(p.x * .11, li * 7.)) - .5) * 2.6 - (nq(vec2(p.x * 1.1, li * 3.)) - .5) * .5 - (nq(vec2(p.x * 5.3, li)) - .5) * .09, lz = smoothstep(.56, .64, nq(vec2(p.x * .023, li * 13. + 2.))); c.rgb *= 1. - (vR.z > 21. ? .13 : .34) * mid * lz * (1. - smoothstep(.006 + .02 * nq(vec2(p.x * .9, li)), .02 + fw, abs(fy))); // fissures en long, une par bande de pose
    vec2 pc = floor(p / vec2(46., 7.)), pf = fract(p / vec2(46., 7.)); float pa = step(.88, hq(pc + 2.)) * step(.12, pf.x) * step(pf.x, .12 + .5 * hq(pc)) * step(.1, pf.y) * step(pf.y, .8); c.rgb *= 1. - .26 * pa;
    float e = vR.z - abs(p.y), en = (nq(vec2(p.x * .8, sign(p.y) * 5.)) - .5) * 1.1 + (nq(p * 3.) - .5) * .5; c.a *= smoothstep(-.12 - fw, .12 + fw, e + en * .5 - .25); c.rgb = mix(c.rgb, vec3(.11,.105,.075), .5 * (1. - smoothstep(0., 1.6, e + en)));
  } else { float wear = nq(p * vec2(.7, 5.)) * .45 + sp * .35 + gr * .2; c.rgb *= .80 + .2 * big + .08 * gr; c.a *= mix(.8, 1. - smoothstep(.56, .74, wear) * .62, mid) * .8 * smoothstep(0., 3., vR.z - abs(p.y) + (nq(p * .35) - .5) * 4.); }
  if (vG > .01) { float ya = abs(p.y), st = nq(vec2(p.x * .011, p.y * 2.6)) * .55 + nq(vec2(p.x * .035 + 9., p.y * 6.5)) * .45, tb = exp(-(ya - 3.6) * (ya - 3.6) / 6.) + .55 * exp(-ya * ya / 60.); c.rgb *= 1. - vG * clamp(tb * (.18 + .85 * st), 0., 1.) * (vR.w < .5 ? .62 : .42); }
  if (uNei > .01) { float tr = nq(p * vec2(.018, .55)) * .55 + nq(p * vec2(.12, 1.7) + 3.) * .3 + sp * .15, ax = 1. - smoothstep(3., 13., abs(p.y)); c.rgb = mix(c.rgb, vec3(.80,.83,.88), uNei * clamp(smoothstep(.30 + .16 * ax, .72 + .10 * ax, tr) * .85 + .10, 0., .9)); } // neige tassée, traînées des roues au milieu
}
`;
export class AirportView {
  constructor(scene, aps, terrain, flat) {
    this.g = new THREE.Group(); scene.add(this.g); this.aps = aps; this.t = terrain; this.flat = flat; this.live = new Map(); this.nei = { value: 0 }; this.uni = { uMou: terrain.uni.uWet, uT: { value: 0 }, uPx: { value: 800 }, uLight: { value: 0 }, uCurve: terrain.uni.uCurve, uFog: terrain.uni.uFog, ...BR };
    const near = m => { m.onBeforeCompile = s => { s.uniforms.uNei = this.nei; s.uniforms.uWet = terrain.uni.uWet; s.uniforms.uHer = terrain.uni.herbe; s.uniforms.uSai = terrain.uni.uSais; s.vertexShader = 'attribute float gm; varying float vG; attribute vec4 rw; varying vec4 vR; varying vec3 vD;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vR = rw; vG = gm; vD = mvPosition.xyz; mvPosition.xyz *= ' + m.userData.pull + '; gl_Position = projectionMatrix * mvPosition;');
        s.fragmentShader = SURF + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n surf(diffuseColor);').replace('#include <colorspace_fragment>', 'if (uWet > .02 && vR.w < 1.5) { vec3 v_ = normalize(vBrW - cameraPosition); float f_ = pow(1. - clamp(-v_.y, 0., 1.), 5.), fl = smoothstep(.38, .72, nq(vR.xy * vec2(.045, .22)) * .65 + nq(vR.xy * vec2(.4, .9)) * .35); gl_FragColor.rgb = mix(gl_FragColor.rgb * (1. - .28 * uWet), uFogC, uWet * f_ * mix(.30, .78, fl)); }\n#include <photo>\n#include <colorspace_fragment>'); }; return brumer(m, terrain.uni); };
    this.mat = near(Object.assign(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false }), { userData: { pull: '.9965' } }));
  }
  update(mx, my, view) {
    const sc = scaleAt(my), R = 45000;
    if (!this.near || !this.lx || Math.hypot(mx - this.lx, my - this.ly) > 2500 || this.flat.changed) {
      this.lx = mx; this.ly = my; this.near = this.aps.filter(a => Math.hypot(a.x - mx, a.y - my) * sc < R);
      if (this.flat.changed) { const v = this.live.get(this.flat.changed.ap); if (v) this.drop(this.flat.changed.ap, v); this.flat.changed = null; }
      for (const [a, v] of this.live) if (!this.near.includes(a)) this.drop(a, v);
    }
    let made = 0;
    for (const a of this.near) {
      let v = this.live.get(a);
      if (!v) { if (made || !a.rw.some(r => r.ok)) { if (!a.rw.some(r => r.ok)) for (const r of a.rw) { this.t.need(12, Math.floor((r.x0 / 40075016.686 + .5) * 4096), Math.floor((.5 - r.y0 / 40075016.686) * 4096)); this.t.need(12, Math.floor((r.x1 / 40075016.686 + .5) * 4096), Math.floor((.5 - r.y1 / 40075016.686) * 4096)); } continue; } v = this.make(a); made++; }
      const k = sc / v.s; v.g.position.set((a.x - mx) * sc, 0, -(a.y - my) * sc); v.g.scale.set(k, 1, k); if (v.sock && v.sock.isObject3D) v.sock.parent.visible = Math.hypot(v.g.position.x, v.g.position.z) < 3000; this.papi(v, view);
    }
  }
  drop(a, v) { this.g.remove(v.g); v.g.traverse(o => { o.geometry && o.geometry.dispose(); if (o.material && o.material !== this.mat) o.material.dispose(); }); this.live.delete(a); }

  make(a) {
    const s = scaleAt(a.y), g = new THREE.Group(), P = [], C = [], RW = [], I = [], lp = [], lc = [], ld = [], ls = [], papis = [];
    const pt = (r, u, w) => { // u : le long de la piste (m) ; w : à droite (m)
      const X = r.x0 + (r.dx * u / r.len) + r.dy / r.len * w, Y = r.y0 + (r.dy * u / r.len) - r.dx / r.len * w;
      return [(X - a.x) * s, this.flat.apply(X, Y, this.t.rawHeight(X, Y, 12)), -(Y - a.y) * s];
    };
    const GM = [], gomme = (r, u) => { if (r.surf !== 'H' || r.len < 900) return 0; const k = Math.min(1, r.len / 2600), z = t => smooth(60, 260, t) * (1 - smooth(480, 1050, t)); return k * k * Math.max(z(u - (r.d0 || 0)), z(r.len - u - (r.d1 || 0))); }; // gomme laissée par les atterrissages, plus dense sur les grandes pistes
    const quad = (r, u0, u1, w0, w1, c, al = 1, nu = 0) => { // subdivisé dans la longueur pour suivre le sol
      nu = nu || Math.max(1, Math.ceil(Math.abs(u1 - u0) / 60)); const nw = Math.abs(w1 - w0) > 12 ? 4 : 1, b = P.length / 3;
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nw; j++) { P.push(...pt(r, lerp(u0, u1, i / nu), lerp(w0, w1, j / nw))); const n = typeof c === 'function' ? c(i, j) : c; C.push(n[0], n[1], n[2], al); GM.push(gomme(r, lerp(u0, u1, i / nu))); RW.push(lerp(u0, u1, i / nu) % 4096, lerp(w0, w1, j / nw), r.w / 2 + 1, c === W ? 1 : typeof c === 'function' && r.surf === 'H' ? 0 : r.surf === 'S' || r.surf === 'T' || typeof c !== 'function' ? 2 : 3); }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nw; j++) { const k = b + i * (nw + 1) + j; I.push(k, k + 1, k + nw + 1, k + 1, k + nw + 2, k + nw + 1); }
    };
    const light = (r, u, w, h, c, dir, size) => { const p = pt(r, u, w); lp.push(p[0], p[1] + h, p[2]); lc.push(...c, 1); if (dir === 0) ld.push(0, 0, 0); else { const q = (r.hdg + (dir > 0 ? 180 : 0)) * RAD; ld.push(Math.sin(q), -Math.cos(q), 1); } ls.push(size); return lp.length / 3 - 1; };
    const W = [.72, .72, .69], wh = [1, .95, .82], rd = [1, .12, .08], gr = [.2, 1, .45], am = [1, .7, .2];
    for (const r of a.rw) {
      if (!r.ok) continue; const L = r.len, h = r.w / 2, hard = r.surf === 'H';
      if (hard) {
        const con = L > 2400 ? .21 : .165; quad(r, 0, L, -h - 1.4, h + 1.4, (i, j) => { const e = Math.abs(j - 2) / 2, v = con - (1 - e) * .05 + ((i * 7919 + j * 31) % 13) / 13 * .018; return [v, v, v * 1.02]; });
        const big = L > 1100, mk = .85;
        for (let u = big ? 120 : 60; u < L - (big ? 120 : 60); u += 50) quad(r, u, u + 30, -.45, .45, W, mk, 1);
        if (L > 1300) { quad(r, 0, L, -h + .6, -h + 1.5, W, mk); quad(r, 0, L, h - 1.5, h - .6, W, mk); }
        for (const e of [0, 1]) {
          const q = (u, w) => e ? [L - u, -w] : [u, w], D = e ? r.d1 : r.d0, Q = (u0, u1, w0, w1, c, al) => { const A = q(u0, w0), B = q(u1, w1); quad(r, Math.min(A[0], B[0]), Math.max(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[1], B[1]), c, al, 1); };
          if (D > 30) { Q(D - 2, D, -h, h, W, mk); for (let u = 20; u < D - 30; u += 60) Q(u, u + 25, -.5, .5, W, mk); }
          const ns = clamp(Math.round(r.w / 7.5), 2, 8); if (big) for (let i = 0; i < ns; i++) for (const sg of [-1, 1]) { const w = (1.5 + i * (h - 3) / ns); Q(D + 6, D + 36, sg * w, sg * (w + (h - 3) / ns * .55), W, mk); }
          const nm = e ? r.he : r.le, m = /^(\d+)([LRC]?)/.exec(nm); if (m) { // numéro de piste, lu depuis l'approche
            const draw = (str, u, H) => { const cw = H / 9, tw = str.length * 4 * cw - cw; [...str].forEach((ch, n) => { const f = FONT[ch]; for (let k = 0; k < 15; k++) if (f[k] === '1') { const cx = -tw / 2 + n * 4 * cw + (k % 3) * cw, cy = u + H - (Math.floor(k / 3) + 1) * H / 5; Q(cy, cy + H / 5 + .02, cx, cx + cw + .02, W, mk); } }); };
            const H = big ? 12 : 7, u0 = D + (big ? 46 : 8); if (m[2]) { draw(m[2], u0, H); draw(m[1].padStart(2, '0'), u0 + H + 5, H); } else draw(m[1].padStart(2, '0'), u0, H);
          }
          if (L > 1500) { for (const sg of [-1, 1]) { Q(D + (L > 2300 ? 400 : 300), D + (L > 2300 ? 450 : 340), sg * 6, sg * (6 + (r.w > 40 ? 9 : 6)), W, mk); if (L > 2000) for (const [u, n] of [[150, 3], [600, 2], [750, 2], [900, 1]]) if (u !== 150 || true) for (let k = 0; k < n; k++) Q(D + u, D + u + 22, sg * (7 + k * 3), sg * (8.8 + k * 3), W, mk); }
            for (let u = D + 60; u < D + 900; u += 60) Q(u, u + 60, -h * .45, h * .45, [.09, .09, .1], .16); }
        }
      } else {
        const c0 = r.surf === 'S' ? [.85, .88, .92] : r.surf === 'T' ? [.5, .44, .34] : [.20, .25, .115];
        quad(r, 0, L, -h, h, (i, j) => { const v = 1 + ((i * 7919 + j * 131) % 17) / 17 * .1; return c0.map(x => x * v); }, r.surf === 'S' || r.surf === 'T' ? .5 : .86);
        for (let u = 0; u <= L; u += Math.max(50, L / 14)) for (const sg of [-1, 1]) quad(r, Math.max(0, u - 3), Math.min(L, u + 3), sg * h - .6, sg * h + .6, W, 1, 1);
        for (const e of [0, 1]) quad(r, e ? L - 1.2 : 0, e ? L : 1.2, -h, h, W, .9, 1);
      }
      if (r.lit) {
        const B = [this.bal(r, 0), this.bal(r, 1)], axe = Math.max(B[0].axe, B[1].axe), pb = B[0].bord || 60;
        { const n = Math.round(L / pb), j = Math.min(600, L / 3); for (let k = 0; k <= n; k++) for (const sg of [-1, 1]) { const u = k * L / n, w = sg * (h + 1.5); if (u >= j && u <= L - j) light(r, u, w, .4, wh, 0, 1.1); else { light(r, u, w, .4, u < r.d0 ? rd : u > L - j ? am : wh, 1, 1.1); light(r, u, w, .4, u > L - r.d1 ? rd : u < j ? am : wh, -1, 1.1); } } } // jaune sur les 600 derniers mètres, rouge avant un seuil décalé
        for (let w = -h; w <= h; w += r.w / 12) { light(r, r.d0, w, .3, gr, 1, 1.4); light(r, L - r.d1, w, .3, gr, -1, 1.4); light(r, L + 1, w, .3, rd, 1, 1.4); light(r, -1, w, .3, rd, -1, 1.4); }
        if (axe) for (let u = axe / 2; u < L; u += axe) { const alt = (u / axe | 0) % 2; light(r, u, 0, .1, L - u < 300 ? rd : L - u < 900 && alt ? rd : wh, 1, .7); light(r, u, 0, .1, u < 300 ? rd : u < 900 && alt ? rd : wh, -1, .7); }
        for (const e of [0, 1]) { // approche : D, distance au seuil d'atterrissage vue de l'avion
          const q = B[e], D = e ? r.d1 : r.d0, at = (d, w, c, z, t, y = 1) => { const u = D - d; if (d > 0 && u > 0) y = .1; const n = light(r, e ? L - u : u, e ? -w : w, y, c, e ? -1 : 1, z); if (t) ld[n * 3 + 2] = -1; };
          if (q.ap >= 400) { const grand = q.ap >= 700, pas = q.cat || grand ? 30 : 60; for (let d = pas; d <= q.ap; d += pas) { for (const w of d === 300 ? [-15, -12, -9, -6, -3, 0, 3, 6, 9, 12, 15] : grand || q.cat ? [-1.6, 0, 1.6] : [0]) at(d, w, wh, 1.8); if (q.cat > 1 && d <= 270) for (const w of [-10.5, -9, 9, 10.5]) at(d, w, rd, 1.5); if (q.cat > 1 && d === 150) for (const w of [-6, -4.5, 4.5, 6]) at(d, w, wh, 1.6); } }
          else if (q.ap) for (let d = 60; d <= q.ap; d += 60) at(d, 0, wh, 1.8);
          if (q.ecl) for (const w of [-h - 12, h + 12]) at(0, w, wh, 5, 1);
          if (q.tdz) for (let d = 60; d <= Math.min(900, L / 2); d += 60) for (const w of [-12, -10.5, -9, 9, 10.5, 12]) at(-d, w, wh, .8, 0, .1);
        }
      }
      if (hard) for (const e of [0, 1]) { const q = this.bal(r, e); if (!q.papi) continue; const D = e ? r.d1 : r.d0, u = D + q.pd, ix = []; for (let k = 0; k < 4; k++) { const w = -(h + 14 + (3 - k) * 9); const n = light(r, e ? L - u : u, e ? -w : w, .8, wh, e ? -1 : 1, 5); ld[n * 3 + 2] = 2; ix.push(n); } const p = pt(r, e ? L - u : u, 0); papis.push({ ix, p, pente: q.papi, last: -1 }); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); geo.setAttribute('gm', new THREE.Float32BufferAttribute(GM, 1)); geo.setAttribute('rw', new THREE.Float32BufferAttribute(RW, 4)); geo.setIndex(I); const nn = new Float32Array(P.length); for (let i = 1; i < nn.length; i += 3) nn[i] = 1; geo.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
    const m = new THREE.Mesh(geo, this.mat); m.renderOrder = 2; geo.computeBoundingSphere(); geo.boundingSphere.radius += 300; g.add(m); // hors du champ : pas dessinée
    const v = { g, s, papis };
    if (lp.length) {
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('col', new THREE.Float32BufferAttribute(lc, 4)); lg.setAttribute('dir', new THREE.Float32BufferAttribute(ld, 3)); lg.setAttribute('size', new THREE.Float32BufferAttribute(ls, 1));
      const l = new THREE.Points(lg, new THREE.ShaderMaterial({ vertexShader: LV, fragmentShader: LF, uniforms: this.uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); l.renderOrder = 6; lg.computeBoundingSphere(); lg.boundingSphere.radius += 300; g.add(l); v.col = lg.attributes.col;
    }
    if (a.rw.some(q => q.ok)) v.sock = this.sock(a, g, s, pt);
    this.g.add(g); this.live.set(a, v); return v;
  }
  sock(a, g, s, pt) { // manche à air
    const r = a.rw.find(q => q.ok), p = pt(r, Math.min(r.len * .3, 380), r.w / 2 + 38), o = new THREE.Group(), M = c => brumer(new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }), this.t.uni), pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .08, 6, 8), M(0xe8e8e4)), sk = new THREE.Group(); pole.position.y = 3; sk.position.y = 5.9;
    for (let k = 0; k < 5; k++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.42 - k * .055, .42 - (k + 1) * .055, .62, 14, 1, true), M(k % 2 ? 0xf2efe8 : 0xe0451f)); c.rotation.z = Math.PI / 2; const q = new THREE.Group(); q.position.x = k * .6 + .35; c.position.set(0, 0, 0); q.add(c); sk.add(q); } o.position.set(...p); o.add(pole, sk); g.add(o); return sk;
  }
  wind(dir, kt, t) { this.uni.uT.value = t % 1000; for (const v of this.live.values()) if (v.sock) { const f = Math.min(1, kt / 15); v.sock.rotation.set(0, (dir + 180 + Math.sin(t * .9) * 6) * -RAD + Math.PI / 2, -(1 - f) * 1.25 + Math.sin(t * 3.1) * .05 * f, 'YZX'); } }
  // balisage publié par le SIA (data/balisage.json, tools/balisage.py), sinon supposé d'après la longueur
  bal(r, e) {
    const b = this.pub && this.pub[r.ap.id], q = b && b[e ? r.he : r.le], L = r.len, pd = L > 1700 ? 330 : 220; if (!q) return { ap: b || !r.lit || L <= 1700 ? 0 : L > 2300 ? 840 : 420, cat: !b && L > 2300 ? 2 : 0, ecl: 0, papi: !b && L > 900 ? 3 : 0, pd, tdz: 0, axe: !b && L > 1700 ? 30 : 0, bord: 60 };
    const [ap, cat, ecl, papi, meht, tdz, axe, bord] = q; return { ap, cat: tdz && ap >= 800 ? 3 : cat, ecl, papi, pd: meht ? clamp(meht / Math.tan((papi - .2) * RAD), 120, 560) : pd, tdz, axe, bord };
  }
  papi(v, cam) {
    for (const p of v.papis) {
      const d = Math.hypot(cam.x - v.g.position.x - p.p[0], cam.z - v.g.position.z - p.p[2]); if (d > 15000) continue;
      const an = Math.atan2(cam.y - p.p[1], d) / RAD, st = [-.5, -.17, .17, .5].reduce((n, x) => n + (an > p.pente + x ? 1 : 0), 0);
      if (st === p.last) continue; p.last = st; // blancs du côté extérieur
      p.ix.forEach((i, k) => { const white = k < st; v.col.setXYZW(i, 1, white ? 1 : .08, white ? .95 : .05, 1); }); v.col.needsUpdate = true;
    }
  }
}
