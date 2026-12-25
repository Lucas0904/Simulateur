// Bâtiments 3D réels : tuiles vectorielles BD TOPO de l'IGN (hauteurs relevées), décodées ici sans dépendance.
import * as THREE from '../vendor/three.module.min.js';
import './grade.js';
import { WORLD, scaleAt, yToLat, clamp } from './geo.js';
import { PHOTO } from './terrain.js';
import { Sol, COUCHES, dedans } from './sol.js';
import { Trees, SHADE, SHADEF } from './scenery.js';
const URL_ = (z, x, y) => `https://data.geopf.fr/tms/1.0.0/BDTOPO/${z}/${x}/${y}.pbf`, Z = 15;

class PB { constructor(b) { this.b = b; this.p = 0; this.e = b.length; }
  v() { let r = 0, s = 1, x; do { x = this.b[this.p++]; r += (x & 127) * s; s *= 128; } while (x > 127); return r; }
  sub() { const n = this.v(), q = new PB(this.b.subarray(this.p, this.p + n)); this.p += n; return q; }
  skip(t) { if (t === 0) this.v(); else if (t === 1) this.p += 8; else if (t === 2) { const n = this.v(); this.p += n; } else this.p += 4; }
  each(f) { while (this.p < this.e) { const k = this.v(), t = k & 7; if (!f(k >> 3, t, this)) this.skip(t); } } }
const utf = new TextDecoder();
export function decode(buf, want) { // renvoie les polygones de la couche demandée
  const out = []; new PB(new Uint8Array(buf)).each((f, t, p) => { if (f !== 3) return false; const L = p.sub(), feats = [], keys = [], vals = []; let name = '', ext = 4096;
    L.each((f, t, q) => { if (f === 1) { const s = q.sub(); name = utf.decode(s.b); } else if (f === 2) feats.push(q.sub()); else if (f === 3) keys.push(utf.decode(q.sub().b)); else if (f === 4) { const s = q.sub(); let v = null; s.each((f, t, r) => { if (f === 1) v = utf.decode(r.sub().b); else if (f === 2 || f === 3) { const d = new DataView(r.b.buffer, r.b.byteOffset + r.p); v = f === 2 ? d.getFloat32(0, true) : d.getFloat64(0, true); r.p += f === 2 ? 4 : 8; } else if (f === 6) { const z = r.v(); v = z % 2 ? -(z + 1) / 2 : z / 2; } else v = r.v(); return true; }); vals.push(v); } else if (f === 5) ext = q.v(); else return false; return true; });
    if (!want.test(name)) return true;
    for (const F of feats) { const P = {}, G = []; let type = 0; F.each((f, t, q) => { if (f === 2) { const s = q.sub(); while (s.p < s.e) { const k = s.v(), v = s.v(); P[keys[k]] = vals[v]; } } else if (f === 3) type = q.v(); else if (f === 4) { const s = q.sub(); let x = 0, y = 0, ring = null; while (s.p < s.e) { const c = s.v(), id = c & 7; let n = c >> 3; if (id === 7) continue; while (n--) { const a = s.v(), b = s.v(); x += a % 2 ? -(a + 1) / 2 : a / 2; y += b % 2 ? -(b + 1) / 2 : b / 2; if (id === 1) G.push(ring = []); ring.push(x / ext, y / ext); } } } else return false; return true; }); if (type > 1) out.push({ L: name, P, G }); }
    return true; }); return out;
}
const area = r => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return a / 2; };

export const LEGER = typeof screen !== 'undefined' && Math.min(screen.width, screen.height) < 500; // téléphone : mêmes données, textures plus légères

export class Buildings {
  constructor(scene, terrain, quality) {
    this.t = terrain; this.g = new THREE.Group(); scene.add(this.g); this.tiles = new Map(); this.busy = 0; this.fail = 0; this.R = quality > .8 ? 3 : 2; this.trees = new Trees(scene, terrain, quality); this.sol = new Sol(terrain); if (LEGER) { this.sol.max = 512; this.R = 2; }
    // ombres au sol : chaque sommet est rabattu le long du soleil ; le stencil évite de compter deux fois les recouvrements
    this.shade = new THREE.ShaderMaterial({ uniforms: terrain.uni, side: THREE.DoubleSide, ...SHADE, vertexShader: `attribute vec2 gh; uniform float uCurve; uniform vec3 uSun; varying float vD; void main(){ vec4 w = modelMatrix * vec4(position.x, gh.x + .12, position.z, 1.); w.xz -= uSun.xz / max(uSun.y, .16) * gh.y; vec2 d = w.xz - cameraPosition.xz; vD = length(d); w.y -= dot(d,d) * uCurve; vec4 v = viewMatrix * w; v.xyz *= .994; gl_Position = vD > 3200. ? vec4(2., 2., 2., 1.) : projectionMatrix * v; }`, fragmentShader: SHADEF });
    this.mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...terrain.uni, ph: { value: null }, uPh: { value: 0 } }, vertexShader: `attribute vec3 col; attribute vec4 wall; varying vec3 vC; varying vec3 vN; varying vec3 vW; varying vec4 vQ; uniform float uCurve; void main(){ vec4 w = modelMatrix * vec4(position,1.); vec2 d = w.xz - cameraPosition.xz; w.y -= dot(d,d)*uCurve; vW = w.xyz; vC = col; vN = normal; vQ = wall; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float; varying vec3 vC; varying vec3 vN; varying vec3 vW; varying vec4 vQ; uniform sampler2D ph; uniform vec3 uSun, uSunC, uAmb, uFogC, uFogS; uniform float uFog, uNight, uPh;
#include <brume>
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float bx(vec2 p, vec4 r, vec2 e){ vec2 a = smoothstep(r.xy - e, r.xy + e, p) * (1. - smoothstep(r.zw - e, r.zw + e, p)); return a.x * a.y; }
      void main(){ vec3 V = vW - cameraPosition; float d = length(V); V /= d; vec3 N = normalize(vN); vec3 c = vC; float lit = 0., k = vQ.z; vec2 p = vQ.xy, e = fwidth(p) * .7 + .001;
      if (k < 0.) { if (uPh > .5 && vQ.w < .5) { vec3 t = texture2D(ph, p).rgb; float o = 1. - smoothstep(.975, .995, min(t.r, min(t.g, t.b))); c = mix(c, t * 1.12, o); } }
      else { float far = 1. - smoothstep(350., 1100., d), id = vQ.w; float dirt = ns(vec2(p.x * .7, p.y * .25)) * .5 + ns(p * vec2(3.1, .6)) * .5; c *= .86 + .22 * dirt; c *= mix(.72, 1., smoothstep(0., 1.1, p.y));
        if (k < .5) { // habitation : enduit, fenêtres à volets, porte, soubassement
          float sp = 2.7 + id * 1.1, fx = p.x / sp, ix = floor(fx), fy = p.y / 2.8, iy = floor(fy); vec2 q = vec2((fract(fx) - .5) * sp, fract(fy) * 2.8), e2 = e; float r = h(vec2(ix, iy) + floor(id * 90.)), on = step(.28, r); float door = step(iy, .5) * step(.86, h(vec2(ix, 3.) + id * 50.));
          float fr = bx(q, vec4(-.62, .85, .62, 2.25), e2) * on, gl = (bx(q, vec4(-.52, .95, -.04, 2.15), e2) + bx(q, vec4(.04, .95, .52, 2.15), e2)) * on, sh = (bx(q, vec4(-1.16, .85, -.64, 2.25), e2) + bx(q, vec4(.64, .85, 1.16, 2.25), e2)) * on * step(.4, id) , sill = bx(q, vec4(-.75, .72, .75, .85), e2) * on; float dr = bx(q, vec4(-.48, 0., .48, 2.1), e2) * door; fr *= 1. - door; gl *= 1. - door; sh *= 1. - door; sill *= 1. - door;
          vec3 vol = id > .75 ? vec3(.10,.20,.28) : id > .6 ? vec3(.24,.11,.07) : vec3(.55,.54,.50); vec3 g = mix(vec3(.025,.035,.045), uFogC * .55, .25 + .35 * smoothstep(0., 1., q.y / 2.8)); vec3 f = c; f = mix(f, vec3(.72,.71,.68), fr); f = mix(f, g, gl); f = mix(f, vol * (.85 + .25 * step(.5, fract(q.y * 9.))), sh); f = mix(f, c * 1.15, sill); f *= 1. - .3 * bx(q, vec4(-.75, .5, .75, .72), e2) * on * (1. - door); f = mix(f, vol * .7, dr); c = mix(mix(c, g, .17), f, far); lit = gl * step(.66, h(vec2(ix, iy) * 1.7 + id * 31.)); }
        else if (k < 1.5) { // industriel, hangar : bardage nervuré, portes hautes
          float rib = .5 + .5 * sin(p.x * 18.); c *= mix(1., .82 + .2 * rib, 1. - smoothstep(60., 260., d)); c *= .94 + .06 * smoothstep(.02, .05, abs(fract(p.x / 6.) - .5)); float sp = 14. + id * 8., ix = floor(p.x / sp); vec2 q = vec2((fract(p.x / sp) - .5) * sp, p.y); float on = step(.45, h(vec2(ix, floor(id * 77.)))); float g = bx(q, vec4(-4.6, 0., 4.6, 4.2), e) * on; vec3 dc = mix(vec3(.50,.53,.56), vec3(.22,.30,.38), step(.5, id)) * (.86 + .16 * step(.04, abs(fract(q.x / 2.3) - .5) * 2.)); c = mix(c, dc, g * far); float ba = bx(vec2(0., p.y), vec4(-1., 4.7, 1., 5.5), e) * step(.5, id); c = mix(c, vec3(.08,.11,.14) + uFogC * .15, ba * far * .8); lit = ba * .5; }
        else if (k > 2.5 && k < 3.5) { // résidence : baies, balcons filants ou par travée, garde-corps
          float sp = 3.1 + id * .9, fh = 2.8, fx = p.x / sp, ix = floor(fx), iy = floor(p.y / fh); vec2 q = vec2((fract(fx) - .5) * sp, fract(p.y / fh) * fh); float r = h(vec2(ix, floor(id * 60.))), ba = step(id < .5 ? .35 : -.1, r) * step(.5, iy), wd = mix(.65, 1.05, step(.35, r));
          float g = bx(q, vec4(-wd, mix(.9, .1, ba), wd, 2.25), e); vec3 gc = mix(vec3(.03,.04,.05), uFogC * .55, .25 + .35 * h(vec2(ix, iy) + id)); float st = step(.62, h(vec2(ix, iy) * 1.3 + id * 40.)) * step(1.2, q.y); gc = mix(gc, vec3(.62,.61,.58), st * .8); vec3 f = mix(c, gc, g); f *= 1. - .35 * ba * smoothstep(1.7, 2.75, q.y) ;
          float rl = ba * bx(q, vec4(-sp * .47, .12, sp * .47, 1.05), e), bar = id > .6 ? .75 : .35 + .65 * step(.55, fract(q.x * 7.)); vec3 rc = id > .6 ? c * 1.12 : id > .3 ? vec3(.16,.17,.19) : mix(uFogC * .5, vec3(.4,.5,.55), .5); f = mix(f, rc, rl * bar * .85); f = mix(f, c * 1.18, ba * bx(q, vec4(-sp * .49, 0., sp * .49, .14), e)); c = mix(mix(c, gc, .24), f, far); lit = g * (1. - st) * step(.6, h(vec2(ix, iy) * 1.7 + id * 31.)); }
        else if (k > 3.5) { // aérogare : murs-rideaux vitrés, montants, bandeaux métalliques
          vec2 q = vec2(fract(p.x / 1.8) * 1.8, fract(p.y / 5.2) * 5.2); float g = bx(q, vec4(.05, .7, 1.75, 5.15), e), fz = pow(1. - abs(dot(V, N)), 3.); vec3 R = reflect(V, N); vec3 gc = mix(vec3(.035,.06,.07), mix(uFogC, uAmb * 1.5, smoothstep(0., .5, R.y)), .28 + .5 * fz) * (.86 + .2 * h(floor(p / vec2(1.8, 2.6)))); vec3 mt = vec3(.62,.64,.66); mt = mix(mt, vec3(.5,.52,.54), step(5.1, q.y)); c = mix(mix(mt, gc, .75), mix(mt, gc, g), far); lit = g * .75; }
        else { // bureaux, immeubles : bandeaux vitrés
          float sp = 1.5 + id * .6; vec2 q = vec2(fract(p.x / sp) * sp, fract(p.y / 3.1) * 3.1); float g = bx(q, vec4(.08, .95, sp - .08, 2.45), e); vec3 gc = mix(vec3(.03,.045,.06), uFogC * .6, .3 + .3 * h(floor(p / vec2(sp, 3.1)))); c = mix(mix(c, gc, .35), mix(c, gc, g), far); lit = g * step(.6, h(floor(p / vec2(sp * 2., 3.1)) + id * 17.)); } }
      float dl = max(dot(N, uSun), 0.); vec3 col = c * (uAmb * (.85 + .15 * abs(N.y)) + uSunC * brSol(vW) * dl * .9); col += uNight * lit * vec3(1.,.72,.38) * .9; vec4 br = brume(vW); col = mix(col, br.rgb, br.a); gl_FragColor = vec4(col,1.);
      #include <photo>
      #include <colorspace_fragment>
      }` });
  }
  update(mx, my, agl, view) {
    if (!LEGER && this.fr % 40 === 7 && agl < 900) { const X = (mx / WORLD + .5) * 2 ** Z, Y = (.5 - my / WORLD) * 2 ** Z; for (const t of this.tiles.values()) { const near = Math.max(Math.abs(t.x + .5 - X), Math.abs(t.y + .5 - Y)); if (t.m && t.tx && !t.hi && near < 1.2) { t.hi = 1; this.roofs(t, 17); break; } if (t.hi && t.m && near > 2.2) { t.hi = 0; this.roofs(t, 16); break; } } }
    if ((this.fr = (this.fr || 0) + 1) % 6 === 0) this.ground();
    const S = WORLD / 2 ** Z, sc = scaleAt(my), cx = (mx / WORLD + .5) * 2 ** Z, cy = (.5 - my / WORLD) * 2 ** Z, use = agl < 2500 && this.fail < 12;
    for (const [k, t] of this.tiles) { t.keep = Math.abs(t.x + .5 - cx) < this.R + 1.5 && Math.abs(t.y + .5 - cy) < this.R + 1.5; if (!t.keep || agl > 3500) { if (t.m) { this.g.remove(t.m); t.m.geometry.dispose(); t.m.material.dispose(); t.m = null; } if (t.tr) { this.trees.g.remove(t.tr); t.tr.geometry.dispose(); t.tr = null; } if (t.tx) { t.tx.dispose(); t.tx = null; } if (t.st !== 1) { this.tiles.delete(k); this.sol.drop(k); } } else for (const m of [t.m, t.tr]) if (m) { m.position.set((t.x * S - WORLD / 2 - mx) * sc, 0, -(WORLD / 2 - t.y * S - my) * sc); m.scale.set(sc / t.sc, 1, sc / t.sc); } }
    if (!use || this.busy > 2) return; let best = null, bd = 1e9; for (let j = -this.R; j <= this.R; j++) for (let i = -this.R; i <= this.R; i++) { const x = Math.floor(cx) + i, y = Math.floor(cy) + j, d = Math.hypot(x + .5 - cx, y + .5 - cy); if (d < this.R + .5 && d < bd && !this.tiles.has(x + '/' + y)) { bd = d; best = [x, y]; } }
    if (best) this.load(...best);
  }
  load(x, y) {
    const t = { x, y, z: Z, st: 1 }; this.tiles.set(x + '/' + y, t); this.busy++;
    fetch(URL_(Z, x, y)).then(r => r.ok ? r.arrayBuffer() : r.status === 404 ? new ArrayBuffer(0) : Promise.reject(r.status)).then(b => { this.fail = 0; const P = decode(b, COUCHES); if (this.tiles.has(x + '/' + y)) { this.sol.build(t, P, this.flat); if (this.cars) this.cars.build(t, P); } this.build(t, P.filter(p => p.L === 'batiment'), P.filter(p => p.L === 'equipement_de_transport')); if (this.tiles.has(x + '/' + y)) this.trees.build(t, P.filter(p => p.L === 'zone_de_vegetation'), this.flat); }).catch(e => { this.fail++; }).finally(() => { t.st = 2; this.busy--; });
  }
  build(t, polys, eq = []) {
    const S = WORLD / 2 ** Z, x0 = t.x * S - WORLD / 2, y0 = WORLD / 2 - t.y * S, sc = t.sc = scaleAt(y0 - S / 2), P = [], N = [], C = [], W = [], G2 = [], rec = [], L = S * sc, uvw = p => [p[0] / L, 1 - p[2] / L, -1, 0], lim = this.R > 2 ? 2600 : 1400; t.t1 = performance.now();
    if (polys.length > lim) { polys.forEach(p => p.a = Math.abs(area(p.G[0] || []))); polys.sort((a, b) => b.a - a.a); polys.length = lim; }
    const lo = (x0 + S / 2) / WORLD * 360, la = yToLat(y0 - S / 2); this.zinc = Math.hypot((lo - 2.342) * .66, la - 48.859) < .055; // toits en zinc de Paris
    const quad = (A, B, D, E, nn, col, w, base) => { for (const p of [A, B, D, A, D, E]) { P.push(...p); G2.push(base, Math.max(0, p[1] - base)); N.push(...nn); C.push(...col); W.push(...w(p)); } };
    const box = (x, z, w, d, y0, y1, col, base, a) => { const c = Math.cos(a), s = Math.sin(a), q = (u, v, y) => [x + u * c - v * s, y, z + u * s + v * c], u = w / 2, v = d / 2, K = [[-u, -v], [u, -v], [u, v], [-u, v]], uni = () => [0, 0, -1, 1]; for (let i = 0; i < 4; i++) { const [a1, b1] = K[i], [a2, b2] = K[(i + 1) % 4], m = [(a1 + a2) / 2 / u * (i % 2), (b1 + b2) / 2 / v * (1 - i % 2)]; quad(q(a1, b1, y0), q(a2, b2, y0), q(a2, b2, y1), q(a1, b1, y1), [m[0] * c - m[1] * s, 0, m[0] * s + m[1] * c], col, uni, base); } quad(q(-u, -v, y1), q(u, -v, y1), q(u, v, y1), q(-u, v, y1), [0, 1, 0], col, uni, base); };
    const tube = (x, z, L1, base) => { const n = 12; for (let k = 0; k + 1 < L1.length; k++) { const [r0, y0, col, ty] = L1[k], [r1, y1] = L1[k + 1]; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, p = (r, y, t) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r], m = (a + b) / 2, sl = (r0 - r1) / Math.max(.01, Math.hypot(r0 - r1, y1 - y0)), h1 = Math.sqrt(1 - sl * sl); quad(p(r0, y0, a), p(r0, y0, b), p(r1, y1, b), p(r1, y1, a), [Math.cos(m) * h1, sl, Math.sin(m) * h1], col, q => ty ? [Math.atan2(q[2] - z, q[0] - x) * r0 + 100, (q[1] - y0) / (y1 - y0) * 4.4 + .7, 4, .5] : [0, 0, -1, 1], base); } } };
    this.box = box; const mat = c => { const m = /[1-9]/.exec(c || ''); return m ? +m[0] : 0; }, gares = eq.filter(e => e.P.nature === 'Aérogare').map(e => e.G[0]), tours = eq.filter(e => /Tour de contr/.test(e.P.nature || '')).map(e => ({ g: e.G[0] })), rich = this.rich = polys.length < 1000 && this.R > 2 || polys.length < 500;
    for (const { P: pr, G } of polys) { const o = G[0]; if (!o || o.length < 6) continue; let h = +pr.hauteur || 0; if (!h) h = pr.nombre_d_etages ? pr.nombre_d_etages * 3 : 5; if (h > 330) continue; const ccw = area(o) > 0, n = o.length / 2, cx = o[0], cy = o[1]; if (cx < 0 || cx >= 1 || cy < 0 || cy >= 1) continue;
      const pt = [], v0 = P.length / 3; for (let i = 0; i < n; i += Math.max(1, n >> 2)) pt.push(x0 + o[i * 2] * S, y0 - o[i * 2 + 1] * S); const base = this.foot(pt); rec.push({ v0, pt, base, o, h, bb: [Math.min(...o.filter((_, i) => !(i % 2))), Math.min(...o.filter((_, i) => i % 2)), Math.max(...o.filter((_, i) => !(i % 2))), Math.max(...o.filter((_, i) => i % 2))] }); const r = Math.abs(Math.sin(cx * 991.7 + cy * 577.3) * 43758.5) % 1, big = Math.abs(area(o)) * L * L > 1500, wc = big ? [.72 + r * .1, .73 + r * .1, .74 + r * .1] : [.80 + r * .12, .75 + r * .12, .66 + r * .13], rc = big ? [.55 + r * .15, .56 + r * .15, .57 + r * .15] : r < (this.zinc ? .12 : .7) ? [.60 + r * .1, .33 + r * .1, .23 + r * .06] : [.33, .35, .39];
      const ind = /Industriel|agricole|Serre|Silo/i.test((pr.nature || '') + (pr.usage_1 || '')), ty0 = ind ? 1 : h > 9 && Math.abs(area(o)) * L * L > 350 ? 2 : 0; if (ind) for (let i = 0; i < 3; i++) wc[i] = [.70, .72, .73][i] - r * .22 + (r > .7 ? [-.12, -.04, .04][i] : 0);
      // matériaux déclarés au cadastre
      const mm = mat(pr.materiaux_des_murs), mt = mat(pr.materiaux_de_la_toiture); if (!ind) { const m = [null, [.79, .73, .62], [.62, .52, .40], [.74, .73, .71], [.56, .33, .25], [.83, .79, .72], [.45, .34, .25]][mm]; if (m) for (let i = 0; i < 3; i++) wc[i] = m[i] * (.88 + r * .2); const q = [null, [.62, .35, .25], [.26, .28, .32], [.50, .53, .57], [.55, .54, .52]][mt]; if (q) for (let i = 0; i < 3; i++) rc[i] = q[i] * (.9 + r * .2); }
      let ty = ty0, mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += o[i * 2] / n; my += o[i * 2 + 1] / n; } const am = Math.abs(area(o)) * L * L; if (!ind && h > 8.5 && (pr.usage_1 === 'Résidentiel' || +pr.nombre_de_logements > 3)) ty = mm === 1 || this.zinc && h < 26 ? 0 : 3; if (h > 5 && am > 250 && gares.some(g => dedans(g, mx, my))) { ty = 4; wc[0] = wc[1] = wc[2] = .7; } for (const T of tours) if (dedans(T.g, mx, my) || dedans(o, T.g[0], T.g[1])) { if (!T.h || h > T.h) { T.h = h; T.b = base; T.x = mx * L; T.z = my * L; T.a = am; } }
      const pts = []; for (let i = 0; i < n; i++) pts.push(new THREE.Vector2(o[i * 2] * L, o[i * 2 + 1] * L)); let run = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], dx = b.x - a.x, dz = b.y - a.y, l = Math.hypot(dx, dz); if (l < .05) continue; const nx = (ccw ? dz : -dz) / l, nz = (ccw ? -dx : dx) / l; for (const [q, y, u, v] of [[a, base - 2, run, 0], [b, base - 2, run + l, 0], [b, base + h, run + l, h], [a, base - 2, run, 0], [b, base + h, run + l, h], [a, base + h, run, h]]) { P.push(q.x, y, q.y); G2.push(base, Math.max(0, y - base)); N.push(nx, 0, nz); C.push(...wc); W.push(u, v, ty, r); } run += l; }
      if (this.gable(pts, h, base, r, ty, wc, rc, P, N, C, W, uvw, G2)) continue;
      let tri; try { tri = THREE.ShapeUtils.triangulateShape(pts, []); } catch (e) { continue; } for (const f of tri) for (const i of f) { P.push(pts[i].x, base + h, pts[i].y); G2.push(base, h); N.push(0, 1, 0); C.push(...rc); W.push(...uvw([pts[i].x, 0, pts[i].y])); }
      if (rich && am > 500 && h > 7) { const N1 = Math.min(5, 1 + Math.floor(am / 900)); for (let i = 0; i < N1; i++) { const a = Math.abs(Math.sin((cx + i) * 7919.3)) % 1, b = Math.abs(Math.sin((cy + i) * 6271.7)) % 1, j = Math.floor(a * n), X = (mx * L) * (1 - b * .6) + pts[j].x * b * .6, Y = (my * L) * (1 - b * .6) + pts[j].y * b * .6; if (dedans(o, X / L, Y / L)) box(X, Y, 2 + a * 4, 1.6 + b * 3, base + h - .1, base + h + 1.1 + b * 1.6, [.60, .61, .62], base, a * 3); } } } // édicules et climatisation
    for (const T of tours) if (T.h && T.h > 12) this.tower(T, tube);
    if (!P.length || !this.tiles.has(t.x + '/' + t.y)) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('col', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('gh', new THREE.Float32BufferAttribute(G2, 2)); g.setAttribute('wall', new THREE.Float32BufferAttribute(W, 4)); const m = this.mat.clone(); m.uniforms = { ...this.t.uni, ph: { value: null }, uPh: { value: 0 } }; t.m = new THREE.Mesh(g, m); t.rec = rec; t.m.visible = false; this.roofs(t); const w = new THREE.Mesh(g, this.shade); w.renderOrder = 3; w.frustumCulled = false; t.m.add(w); t.m.frustumCulled = false; this.g.add(t.m);
  }
  pret(x, y) { const X = (x / WORLD + .5) * 2 ** Z, Y = (.5 - y / WORLD) * 2 ** Z, t = this.tiles.get(Math.floor(X) + '/' + Math.floor(Y)); return !!(t && t.rec && t.m && t.m.visible); }
  // Un point de l'avion est-il dans un bâtiment ? (x, y : Mercator, h : altitude)
  hit(x, y, h) {
    const X = (x / WORLD + .5) * 2 ** Z, Y = (.5 - y / WORLD) * 2 ** Z, t = this.tiles.get(Math.floor(X) + '/' + Math.floor(Y)); if (!t || !t.rec || !t.m || !t.m.visible) return null; const u = X % 1, v = Y % 1;
    for (const r of t.rec) { const b = r.bb; if (u < b[0] || u > b[2] || v < b[1] || v > b[3] || h > r.base + r.h - .3) continue; if (dedans(r.o, u, v)) return r; } return null;
  }
  tower(T, tube) { // vigie d'une tour de contrôle : fût, corolle, vitres inclinées, toit et antenne
    const y = T.b + T.h, r = clamp(Math.sqrt(T.a / Math.PI) * .75, 3.2, 6.5), W = [.80, .80, .78], G = [.3, .34, .37], D = [.42, .44, .46]; tube(T.x, T.z, [[r * .8, y - .5, W], [r * 1.05, y + 2.2, W], [r * 1.32, y + 3, D], [r * 1.32, y + 3.8, G, 1], [r * 1.5, y + 7, D], [r * 1.56, y + 7.5, W], [r * .5, y + 8.2, D], [.5, y + 9.4, D], [.12, y + 9.6, D], [.05, y + 14, D]], T.b);
  }
  foot(p) { let b = 1e9; for (let i = 0; i < p.length; i += 2) b = Math.min(b, this.t.height(p[i], p[i + 1])); return b; }
  // Le relief fin arrive après les bâtiments et les arbres : on vérifie sans cesse que chaque tuile est posée dessus,
  // et rien n'est montré avant que le relief ne soit au moins presque définitif.
  ground(force) {
    const L = [...this.tiles.values()].filter(t => t.st === 2 && (t.m || t.tr)); if (!L.length) return; const now = performance.now();
    for (const t of force ? L : [L[this.turn = ((this.turn || 0) + 1) % L.length]]) {
      const S = WORLD / 2 ** Z, x0 = t.x * S - WORLD / 2, y0 = WORLD / 2 - t.y * S; let lv = 99; for (const [a, b] of [[.02, .02], [.98, .02], [.02, .98], [.98, .98], [.5, .5]]) lv = Math.min(lv, this.t.level(x0 + a * S, y0 - b * S));
      t.t0 = t.t0 || now; if (lv >= (t.lv || 0)) { t.lv = lv; this.settle(t, x0, y0, S); } const show = lv >= 13 || now - t.t0 > (lv >= 12 ? 7000 : 15000); if (t.m) t.m.visible = show; if (t.tr) t.tr.visible = show;
    }
  }
  settle(t, x0, y0, S) {
    if (t.m) { const R = t.rec, st = Math.max(1, Math.floor(R.length / 40)); let off = false; for (let i = 0; i < R.length && !off; i += st) off = Math.abs(this.foot(R[i].pt) - R[i].base) > .15;
      if (off) { const g = t.m.geometry, P = g.attributes.position, G = g.attributes.gh; R.forEach((r, i) => { const b = this.foot(r.pt), d = b - r.base; if (!d) return; r.base = b; const e = i + 1 < R.length ? R[i + 1].v0 : P.count; for (let v = r.v0; v < e; v++) { P.array[v * 3 + 1] += d; G.array[v * 2] = b; } }); P.needsUpdate = G.needsUpdate = true; } }
    if (t.tr) { const T = t.tr.geometry.attributes.tr, A = T.array, L = S * t.sc, h = i => this.t.height(x0 + A[i * 4] / L * S, y0 - A[i * 4 + 2] / L * S) - .3, st = Math.max(1, Math.floor(T.count / 60)); let off = false; for (let i = 0; i < T.count && !off; i += st) off = Math.abs(h(i) - A[i * 4 + 1]) > .15; if (off) { for (let i = 0; i < T.count; i++) A[i * 4 + 1] = h(i); T.needsUpdate = true; } }
  }
  roofs(t, z = 16) { // photo aérienne de la tuile, posée sur les toits ; deux fois plus fine pour les tuiles proches
    const m = 2 ** (z - 15), cv = document.createElement('canvas'); cv.width = cv.height = m * 256; const c = cv.getContext('2d'); let n = m * m; for (let k = 0; k < m * m; k++) { const i = k % m, j = Math.floor(k / m); fetch(PHOTO(z, t.x * m + i, t.y * m + j)).then(r => r.ok ? r.blob() : Promise.reject(0)).then(b => createImageBitmap(b)).then(b => { c.drawImage(b, i * 256, j * 256); b.close(); if (--n || !t.m) return; const x = new THREE.CanvasTexture(cv); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; x.onUpdate = () => { cv.width = cv.height = 1; x.onUpdate = null; }; if (t.tx) t.tx.dispose(); t.tx = x; t.m.material.uniforms.ph.value = x; t.m.material.uniforms.uPh.value = 1; }).catch(() => { }); }
  }
  gable(pts, h, base, r, ty, wc, rc, P, N, C, W, uvw, G2) { // toit à deux pans pour les plans presque rectangulaires
    if (ty === 2 || pts.length > 9) return false; let bl = 0, ux = 1, uz = 0, a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], l = p.distanceTo(q); a += p.x * q.y - q.x * p.y; if (l > bl) { bl = l; ux = (q.x - p.x) / l; uz = (q.y - p.y) / l; } }
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const p of pts) { const u = p.x * ux + p.y * uz, v = -p.x * uz + p.y * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } if (v1 - v0 > u1 - u0) { [ux, uz] = [-uz, ux]; [u0, u1, v0, v1] = [v0, v1, -u1, -u0]; }
    const lu = u1 - u0, lv = v1 - v0; if (lu < 3 || lv < 3 || Math.abs(a / 2) < lu * lv * .86 || lv > 42) return false; const rise = ty === 1 ? lv * .09 : Math.min(4.5, lv * .5 * (.55 + r * .35)), y0 = base + h, o = ty === 1 ? .2 : .4, vm = (v0 + v1) / 2, X = (u, v, y) => [u * ux - v * uz, y, u * uz + v * ux];
    const tri = (A, B, D, n, wall) => { for (const p of [A, B, D]) { P.push(...p); G2.push(base, Math.max(0, p[1] - base)); N.push(...n); C.push(...(wall ? wc : rc)); W.push(...(wall ? [(p[0] * uz - p[2] * ux) + 200, p[1] - base, ty, r] : uvw(p))); } };
    for (const s of [-1, 1]) { const ve = s < 0 ? v0 - o : v1 + o, drop = rise * o / (lv / 2), l = Math.hypot(rise, lv / 2), ny = lv / 2 / l, nv = s * rise / l, n = [-nv * uz, ny, nv * ux], A = X(u0 - o, ve, y0 - drop), B = X(u1 + o, ve, y0 - drop), D = X(u1 + o, vm, y0 + rise), E = X(u0 - o, vm, y0 + rise); tri(A, B, D, n); tri(A, D, E, n); const ue = s < 0 ? u0 : u1; tri(X(ue, v0, y0), X(ue, v1, y0), X(ue, vm, y0 + rise), [s * ux, 0, s * uz], 1); }
    if (this.rich && ty === 0 && r < .75 && lu > 6) { const u = u0 + (r < .35 ? 1.2 : lu - 1.2), v = vm + lv * .12, q = X(u, v, 0); this.box(q[0], q[2], .9, .55, y0 + rise * .45, y0 + rise + .9, [.52, .38, .31], base, Math.atan2(uz, ux)); } // cheminée
    return true;
  }
}
