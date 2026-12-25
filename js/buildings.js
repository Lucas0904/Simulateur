// Bâtiments 3D réels : tuiles vectorielles BD TOPO de l'IGN (hauteurs relevées), décodées ici sans dépendance.
import * as THREE from '../vendor/three.module.min.js';
import { WORLD, scaleAt, yToLat } from './geo.js';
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
    for (const F of feats) { const P = {}, G = []; let type = 0; F.each((f, t, q) => { if (f === 2) { const s = q.sub(); while (s.p < s.e) { const k = s.v(), v = s.v(); P[keys[k]] = vals[v]; } } else if (f === 3) type = q.v(); else if (f === 4) { const s = q.sub(); let x = 0, y = 0, ring = null; while (s.p < s.e) { const c = s.v(), id = c & 7; let n = c >> 3; if (id === 7) continue; while (n--) { const a = s.v(), b = s.v(); x += a % 2 ? -(a + 1) / 2 : a / 2; y += b % 2 ? -(b + 1) / 2 : b / 2; if (id === 1) G.push(ring = []); ring.push(x / ext, y / ext); } } } else return false; return true; }); if (type === 3) out.push({ P, G }); }
    return true; }); return out;
}
const area = r => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return a / 2; };

export class Buildings {
  constructor(scene, terrain, quality) {
    this.t = terrain; this.g = new THREE.Group(); scene.add(this.g); this.tiles = new Map(); this.busy = 0; this.fail = 0; this.R = quality > .8 ? 3 : 2;
    this.mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: terrain.uni, vertexShader: `attribute vec3 col; attribute vec2 wall; varying vec3 vC; varying vec3 vN; varying vec3 vW; varying vec2 vQ; uniform float uCurve; void main(){ vec4 w = modelMatrix * vec4(position,1.); vec2 d = w.xz - cameraPosition.xz; w.y -= dot(d,d)*uCurve; vW = w.xyz; vC = col; vN = normal; vQ = wall; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float; varying vec3 vC; varying vec3 vN; varying vec3 vW; varying vec2 vQ; uniform vec3 uSun, uSunC, uAmb, uFogC, uFogS; uniform float uFog, uNight; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec3 V = vW - cameraPosition; float d = length(V); V /= d; float dl = max(dot(normalize(vN), uSun), 0.); vec3 c = vC; float win = 0.; if (vQ.y >= 0.) { vec2 g = vec2(vQ.x / 2.6, vQ.y / 3.); vec2 f = fract(g); win = step(.28, f.x) * step(f.x, .72) * step(.3, f.y) * step(f.y, .82) * (1. - smoothstep(500., 1400., d)); c = mix(c, vec3(.16,.19,.23), win * .75); }
      vec3 col = c * (uAmb + uSunC * dl * .85); if (vQ.y >= 0.) col += uNight * win * step(.62, h(floor(vec2(vQ.x / 2.6, vQ.y / 3.)) + floor(vC.rg * 50.))) * vec3(1.,.72,.38) * .9; float s = pow(max(dot(V,uSun),0.), 8.); col = mix(col, mix(uFogC,uFogS,s), 1. - exp(-d * uFog)); gl_FragColor = vec4(col,1.);
      #include <colorspace_fragment>
      }` });
  }
  update(mx, my, agl, view) {
    const S = WORLD / 2 ** Z, sc = scaleAt(my), cx = (mx / WORLD + .5) * 2 ** Z, cy = (.5 - my / WORLD) * 2 ** Z, use = agl < 2500 && this.fail < 12;
    for (const [k, t] of this.tiles) { t.keep = Math.abs(t.x + .5 - cx) < this.R + 1.5 && Math.abs(t.y + .5 - cy) < this.R + 1.5; if (!t.keep || agl > 3500) { if (t.m) { this.g.remove(t.m); t.m.geometry.dispose(); } if (t.st !== 1) this.tiles.delete(k); } else if (t.m) { t.m.position.set((t.x * S - WORLD / 2 - mx) * sc, 0, -(WORLD / 2 - t.y * S - my) * sc); t.m.scale.set(sc / t.sc, 1, sc / t.sc); } }
    if (!use || this.busy > 2) return; let best = null, bd = 1e9; for (let j = -this.R; j <= this.R; j++) for (let i = -this.R; i <= this.R; i++) { const x = Math.floor(cx) + i, y = Math.floor(cy) + j, d = Math.hypot(x + .5 - cx, y + .5 - cy); if (d < this.R + .5 && d < bd && !this.tiles.has(x + '/' + y)) { bd = d; best = [x, y]; } }
    if (best) this.load(...best);
  }
  load(x, y) {
    const t = { x, y, st: 1 }; this.tiles.set(x + '/' + y, t); this.busy++;
    fetch(URL_(Z, x, y)).then(r => r.ok ? r.arrayBuffer() : r.status === 404 ? new ArrayBuffer(0) : Promise.reject(r.status)).then(b => { this.fail = 0; this.build(t, decode(b, /^batiment$/)); }).catch(e => { this.fail++; }).finally(() => { t.st = 2; this.busy--; });
  }
  build(t, polys) {
    const S = WORLD / 2 ** Z, x0 = t.x * S - WORLD / 2, y0 = WORLD / 2 - t.y * S, sc = t.sc = scaleAt(y0 - S / 2), P = [], N = [], C = [], W = [], L = S * sc, lim = this.R > 2 ? 2600 : 1400;
    if (polys.length > lim) { polys.forEach(p => p.a = Math.abs(area(p.G[0] || []))); polys.sort((a, b) => b.a - a.a); polys.length = lim; }
    const lo = (x0 + S / 2) / WORLD * 360, la = yToLat(y0 - S / 2); this.zinc = Math.hypot((lo - 2.342) * .66, la - 48.859) < .055; // toits en zinc de Paris
    for (const { P: pr, G } of polys) { const o = G[0]; if (!o || o.length < 6) continue; let h = +pr.hauteur || 0; if (!h) h = pr.nombre_d_etages ? pr.nombre_d_etages * 3 : 5; if (h > 330) continue; const ccw = area(o) > 0, n = o.length / 2, cx = o[0], cy = o[1]; if (cx < 0 || cx >= 1 || cy < 0 || cy >= 1) continue;
      let base = 1e9; for (let i = 0; i < n; i += Math.max(1, n >> 2)) base = Math.min(base, this.t.height(x0 + o[i * 2] * S, y0 - o[i * 2 + 1] * S)); const r = Math.abs(Math.sin(cx * 991.7 + cy * 577.3) * 43758.5) % 1, big = Math.abs(area(o)) * L * L > 1500, wc = big ? [.72 + r * .1, .73 + r * .1, .74 + r * .1] : [.80 + r * .12, .75 + r * .12, .66 + r * .13], rc = big ? [.55 + r * .15, .56 + r * .15, .57 + r * .15] : r < (this.zinc ? .12 : .7) ? [.60 + r * .1, .33 + r * .1, .23 + r * .06] : [.33, .35, .39];
      const pts = []; for (let i = 0; i < n; i++) pts.push(new THREE.Vector2(o[i * 2] * L, o[i * 2 + 1] * L)); let run = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], dx = b.x - a.x, dz = b.y - a.y, l = Math.hypot(dx, dz); if (l < .05) continue; const nx = (ccw ? dz : -dz) / l, nz = (ccw ? -dx : dx) / l; for (const [q, y, u, v] of [[a, base - 2, run, 0], [b, base - 2, run + l, 0], [b, base + h, run + l, h], [a, base - 2, run, 0], [b, base + h, run + l, h], [a, base + h, run, h]]) { P.push(q.x, y, q.y); N.push(nx, 0, nz); C.push(...wc); W.push(u, v); } run += l; }
      let tri; try { tri = THREE.ShapeUtils.triangulateShape(pts, []); } catch (e) { continue; } for (const f of tri) for (const i of f) { P.push(pts[i].x, base + h, pts[i].y); N.push(0, 1, 0); C.push(...rc); W.push(0, -1); } }
    if (!P.length || !this.tiles.has(t.x + '/' + t.y)) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('col', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('wall', new THREE.Float32BufferAttribute(W, 2)); t.m = new THREE.Mesh(g, this.mat); t.m.frustumCulled = false; this.g.add(t.m);
  }
}
