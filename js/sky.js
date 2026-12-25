// Ciel, soleil, étoiles, nuages et couleurs de lumière selon l'heure.
import * as THREE from '../vendor/three.module.min.js';
import { RAD, DEG, clamp, lerp, smooth } from './geo.js';

// Position du soleil : jour de l'année, heure UTC, latitude, longitude.
export function sunDir(day, utc, lat, lon, out) {
  const B = 2 * Math.PI * (day - 81) / 364, eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const decl = 23.45 * RAD * Math.sin(B), ha = ((utc + lon / 15 + eot / 60) - 12) * 15 * RAD, f = lat * RAD;
  const y = Math.sin(f) * Math.sin(decl) + Math.cos(f) * Math.cos(decl) * Math.cos(ha);
  const e = -Math.cos(decl) * Math.sin(ha), n = Math.sin(decl) * Math.cos(f) - Math.cos(decl) * Math.sin(f) * Math.cos(ha);
  return out.set(e, y, -n).normalize();
}
const SV = `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }`;
const SF = `varying vec3 vD; uniform vec3 uZen, uHor, uSunC, uGlow, uSun, uFogC; uniform float uNight, uHaze, uOver;
float h(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.); float s = max(dot(d, uSun), 0.);
 vec3 c = mix(uHor, uZen, pow(smoothstep(0., .85, y), .55));
 float hz = exp(-y * mix(9., 3.2, uHaze)); c = mix(c, uFogC, hz * .85);
 c += uGlow * (pow(s, 6.) * .35 + pow(s, 40.) * .35) * exp(-y * 2.5) ;
 c += uSunC * (smoothstep(.99985, .99993, s) * 6. + pow(s, 900.) * .9 + pow(s, 60.) * .12) * (1. - uOver);
 if (uNight > .01) { vec3 q = floor(d * 190.); float r = h(q); vec3 f = fract(d * 190.) - .5; c += uNight * step(.9965, r) * smoothstep(.35, 0., length(f)) * (.4 + .8 * h(q + 3.)) * smoothstep(.02, .3, y) * (1. - uOver);
   vec3 m = normalize(vec3(-.4, .62, -.5)); float md = dot(d, m); c += uNight * vec3(.9,.92,1.) * (smoothstep(.99994, .99996, md) + pow(max(md, 0.), 700.) * .12) * (1. - uOver); }
 if (d.y < 0.) c = uFogC;
 gl_FragColor = vec4(c, 1.);
 #include <colorspace_fragment>
}`;
const K = [ // hauteur du soleil (°), zénith, horizon, soleil, ambiance, brume
  [-14, [.004, .007, .018], [.012, .018, .035], [.05, .06, .1], [.035, .045, .075], [.012, .017, .03]],
  [-6, [.02, .045, .13], [.16, .13, .18], [.06, .06, .1], [.09, .11, .17], [.10, .10, .15]],
  [-1, [.07, .15, .34], [.62, .34, .22], [.45, .2, .1], [.2, .21, .28], [.42, .30, .28]],
  [4, [.12, .27, .55], [.82, .60, .42], [1.15, .62, .32], [.3, .32, .38], [.66, .56, .50]],
  [14, [.11, .30, .66], [.58, .70, .82], [1.15, .92, .68], [.36, .41, .48], [.62, .69, .75]],
  [35, [.085, .26, .66], [.46, .66, .88], [1.12, 1.02, .88], [.38, .44, .52], [.58, .70, .82]],
];
export function palette(el) {
  let i = 0; while (i < K.length - 2 && el > K[i + 1][0]) i++;
  const t = clamp((el - K[i][0]) / (K[i + 1][0] - K[i][0]), 0, 1), m = k => K[i][k].map((v, n) => lerp(v, K[i + 1][k][n], t));
  return { zen: m(1), hor: m(2), sun: m(3), amb: m(4), fog: m(5) };
}
const CV = `attribute vec4 inst; attribute vec4 info; uniform float uCurve, uFog; uniform vec3 uSun; varying vec2 vU; varying vec4 vI; varying float vF; varying float vS; varying vec3 vP;
void main(){ vec4 c = modelMatrix * vec4(inst.xyz, 1.); vec2 q = c.xz - cameraPosition.xz; float d2 = dot(q,q); c.y -= d2 * uCurve; vec4 v = viewMatrix * c; float a = info.x; vec2 p = position.xy; p = vec2(p.x*cos(a)-p.y*sin(a), p.x*sin(a)+p.y*cos(a));
 v.xy += p * inst.w * vec2(1., .72); vU = uv; vI = info; float d = length(v.xyz); vF = d; vS = p.y * .5 + .5; vP = normalize(c.xyz - cameraPosition); gl_Position = projectionMatrix * v; }`;
const CF = `uniform sampler2D map; uniform vec3 uSunC, uAmb, uFogC, uSun; uniform float uFog, uDark; varying vec2 vU; varying vec4 vI; varying float vF; varying float vS; varying vec3 vP;
void main(){ float a = texture2D(map, vU).a; a *= vI.y * smoothstep(60., 700., vF) * (1. - smoothstep(38000., 52000., vF)); if (a < .012) discard; float hh = clamp(vI.z * .75 + vS * .4, 0., 1.);
 float fw = pow(max(dot(vP, uSun), 0.), 6.); vec3 c = mix(uAmb * .95 * uDark, uAmb * 1.15 + uSunC * .62, hh) + uSunC * fw * .35 * (1. - a); float f = 1. - exp(-vF * uFog * .8); c = mix(c, uFogC, f); gl_FragColor = vec4(c, a);
 #include <colorspace_fragment>
}`;

export class Sky {
  constructor(scene, terrain) {
    this.scene = scene; this.sun = new THREE.Vector3(0, 1, 0); this.t = terrain;
    this.u = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSun: { value: this.sun }, uFogC: { value: new THREE.Color() }, uNight: { value: 0 }, uHaze: { value: .2 }, uOver: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ vertexShader: SV, fragmentShader: SF, uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: false })); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    this.light = new THREE.DirectionalLight(0xffffff, 1); this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f70, 1); scene.add(this.light, this.light.target, this.hemi);
    // nuages
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 90; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * 36, r = 10 + rnd() * 18, px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,.13)'); g.addColorStop(.5, 'rgba(255,255,255,.06)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
    const tex = new THREE.CanvasTexture(cv); this.max = 1500;
    const g = new THREE.InstancedBufferGeometry(); const b = new THREE.PlaneGeometry(2, 2); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('uv', b.attributes.uv);
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.info = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); g.setAttribute('inst', this.inst); g.setAttribute('info', this.info);
    this.cu = { map: { value: tex }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uFogC: this.u.uFogC, uSun: this.u.uSun, uFog: { value: 1e-5 }, uCurve: terrain.uni.uCurve, uDark: { value: 1 } };
    this.clouds = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: CV, fragmentShader: CF, uniforms: this.cu, transparent: true, depthWrite: false })); this.clouds.frustumCulled = false; this.clouds.renderOrder = 10; scene.add(this.clouds);
    this.cell = null; this.off = 0;
  }
  // cover 0..1, base et sommet en m, vis en m
  setTime(dir, wx, camAlt) {
    this.sun.copy(dir); const el = Math.asin(dir.y) * DEG, p = palette(el), ov = smooth(.6, .95, wx.cover) * (camAlt < wx.base ? 1 : 0), u = this.u;
    this.el = el; this.night = 1 - smooth(-9, 1, el);
    const gray = (c, k, f = 1) => { const l = (c[0] * .3 + c[1] * .55 + c[2] * .15) * f; return c.map(v => lerp(v, l, k)); };
    const zen = gray(p.zen, ov * .9, 1.7), hor = gray(p.hor, ov * .9), fog = gray(p.fog, ov * .8), sun = p.sun.map(v => v * lerp(1, .16, ov)), amb = gray(p.amb, ov * .6).map(v => v * lerp(1, 1.15, ov));
    u.uZen.value.setRGB(...zen); u.uHor.value.setRGB(...hor); u.uSunC.value.setRGB(...sun); u.uGlow.value.setRGB(...p.sun.map((v, i) => v * [1, .75, .5][i] * smooth(25, 2, el) * (1 - ov))); u.uFogC.value.setRGB(...fog); u.uNight.value = 1 - smooth(-12, -3, el); u.uOver.value = ov; u.uHaze.value = 1 - smooth(4000, 40000, wx.vis);
    const T = this.t.uni; T.uSun.value.copy(dir); T.uSunC.value.setRGB(...sun); T.uAmb.value.setRGB(...amb); T.uFogC.value.setRGB(...fog); T.uFogS.value.setRGB(...fog.map((v, i) => v + p.sun[i] * .22 * (1 - ov))); T.uNight.value = this.night;
    const H = 1600, avg = camAlt < 30 ? 1 : H / camAlt * (1 - Math.exp(-camAlt / H)); let dens = 3 / wx.vis * lerp(avg, 1, .08);
    this.inCloud = 0; if (wx.cover > .85 && camAlt > wx.base - 40 && camAlt < wx.top + 40) { this.inCloud = Math.min(1, (Math.min(camAlt - wx.base, wx.top - camAlt) + 40) / 90); dens = lerp(dens, 3 / 140, this.inCloud); }
    T.uFog.value = dens; this.cu.uFog.value = dens; this.cu.uSunC.value.setRGB(...p.sun); this.cu.uAmb.value.setRGB(...amb); this.cu.uDark.value = lerp(1, .62, wx.cover);
    this.light.color.setRGB(...sun); this.light.intensity = 3.1; this.light.position.copy(dir).multiplyScalar(100); this.hemi.color.setRGB(...amb); this.hemi.groundColor.setRGB(...amb.map((v, i) => v * [.62, .62, .5][i])); this.hemi.intensity = 3.1;
  }
  // champ de nuages déterministe autour de la caméra
  updateClouds(mx, my, sc, wx, cam, dt) {
    this.off += dt; const C = 5200, wxo = this.off * wx.wind[0], wzo = this.off * wx.wind[1];
    const ex = mx * sc - wxo, ez = -my * sc - wzo, ci = Math.floor(ex / C), cj = Math.floor(ez / C), id = ci + ',' + cj + ',' + wx.cover + ',' + wx.base + ',' + wx.top;
    if (id !== this.cell) {
      this.cell = id; this.list = []; const R = 8;
      if (wx.cover > .02) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const a = ci + i, b = cj + j; let s = Math.abs((a * 73856093) ^ (b * 19349663)) % 2147483646 + 1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; r(); r();
        if (r() > wx.cover * 1.15) continue; const cx = (a + r()) * C, cz = (b + r()) * C, big = .6 + r() * 1.1, n = Math.round(lerp(5, 9, r()) * (wx.cover > .8 ? .8 : 1)), th = (wx.top - wx.base) * (.5 + r() * .5);
        const far = Math.hypot(i, j) > 5; for (let k = 0; k < (far ? Math.ceil(n / 2) : n) && this.list.length < this.max; k++) { const h = r(), w = (1 - h * .7) * 1300 * big * (wx.cover > .8 ? 1.8 : 1), z = (420 + r() * 520) * big * (1 - h * .35) * (wx.cover > .8 ? 1.7 : 1) * (far ? 1.35 : 1); this.list.push([cx + (r() - .5) * 2 * w, wx.base + z * .45 + h * th, cz + (r() - .5) * 2 * w, z, r() * 6.28, .8 + r() * .2, h]); }
      }
    }
    const L = this.list, cx = cam.x, cy = cam.y, cz = cam.z; for (const c of L) { const X = c[0] - ex, Z = c[2] - ez; c[7] = (X - cx) ** 2 + (c[1] - cy) ** 2 + (Z - cz) ** 2; }
    if (!this.n || ++this.n % 6 === 1) { L.sort((a, b) => b[7] - a[7]); this.n = this.n || 1; }
    const A = this.inst.array, B = this.info.array; L.forEach((c, i) => { A[i * 4] = c[0] - ex; A[i * 4 + 1] = c[1]; A[i * 4 + 2] = c[2] - ez; A[i * 4 + 3] = c[3]; B[i * 4] = c[4]; B[i * 4 + 1] = c[5]; B[i * 4 + 2] = c[6]; });
    this.clouds.geometry.instanceCount = L.length; this.inst.needsUpdate = this.info.needsUpdate = true;
  }
}
