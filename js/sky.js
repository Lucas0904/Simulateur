// Ciel, soleil, étoiles, nuages et couleurs de lumière selon l'heure.
import * as THREE from '../vendor/three.module.min.js';
import './grade.js';
import { BR, fogUni, NB } from './brume.js';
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
const SF = `varying vec3 vD; uniform vec3 uZen, uHor, uSunC, uGlow, uSun, uFogC, uFogS; uniform float uNight, uHaze, uOver, uFog, uCi, uCt, uVb; uniform vec2 uCo;
#include <brume>
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y); }
float h(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.); float s = max(dot(d, uSun), 0.);
 vec3 c = mix(uHor, uZen, pow(smoothstep(0., .85, y), .55));
 float hz = exp(-y * mix(9., 3.2, uHaze)); c = mix(c, uFogC, hz * .85);
 c += uGlow * (pow(s, 6.) * .35 + pow(s, 40.) * .35) * exp(-y * 2.5) ;
 c += uSunC * (smoothstep(.99985, .99993, s) * 6. + pow(s, 900.) * .9 + pow(s, 60.) * .12) * (1. - uOver);
 { float tw = smoothstep(-.27, -.05, uSun.y) * (1. - smoothstep(.02, .16, uSun.y)) * (1. - uOver); if (tw > .01) { // crépuscule : arc orangé du côté du soleil, ombre de la Terre et ceinture rose à l'opposé
   float az = dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5)), bas = smoothstep(-.02, -.2, uSun.y), f = pow(max(az * .5 + .5, 0.), mix(3., 5., bas)), e = mix(1., .42, bas);
   c += tw * e * f * (vec3(1., .40, .10) * .62 * exp(-y * mix(9., 15., bas)) + vec3(.95, .55, .28) * .20 * exp(-y * 4.5) + vec3(.16, .26, .34) * .22 * exp(-pow((y - .24) * 5., 2.)));
   float op = pow(max(-az * .5 + .5, 0.), 3.) * tw * (1. - bas); c += op * vec3(.42, .20, .24) * .35 * exp(-pow((y - .16) * 9., 2.)); c *= 1. - op * .28 * exp(-y * 16.); } }
 if (uNight > .01) { vec3 q = floor(d * 190.); float r = h(q); vec3 f = fract(d * 190.) - .5; c += uNight * step(.9965, r) * smoothstep(.35, 0., length(f)) * (.4 + .8 * h(q + 3.)) * smoothstep(.02, .3, y) * (1. - uOver);
   vec3 m = normalize(vec3(-.4, .62, -.5)); float md = dot(d, m); c += uNight * vec3(.9,.92,1.) * (smoothstep(.99994, .99996, md) + pow(max(md, 0.), 700.) * .12) * (1. - uOver); }
 if (uCi > .01 && d.y > .015) { vec2 q = d.xz / (d.y + .045) * .75 + uCo, w = vec2(q.x * .8 + q.y * .6, (q.y * .8 - q.x * .6) * 3.2); w += (vn(q * 1.7) - .5) * 1.3; float n = vn(w * .8) * .5 + vn(w * 1.9 + 7.) * .27 + vn(w * 4.3 + 3.) * .15 + vn(w * 9.1) * .08; float k = smoothstep(.62 - uCi * .42, .9 - uCi * .25, n) * smoothstep(.015, .22, d.y) * uCi;
   vec3 cc = mix(uHor * 1.02 + uSunC * .10, uSunC * .85, .25 + .5 * pow(s, 8.)); c = mix(c, cc, k * .72 * (1. - uOver) * (1. - uNight * .93)); }
 c += vec3(.55, .6, .75) * uCt * (.35 + .65 * exp(-y * 2.));
 c = mix(brLoin(d, 6e4), c, exp(-uVb / max(y, .012)));
 c = mix(c, brLoin(d, 6e4), exp(-y * 38.) * (1. - smoothstep(.9985, .9998, s) * (1. - uOver))); /* le ciel rejoint l'air lointain sans marche */
 if (d.y < 0.) c = brLoin(d, 6e4);
 { vec4 b = brumeD(vec3(uBrC.x, uBrG.w, uBrC.y), d, 60000., 0.); c = mix(c, mix(b.rgb, brLoin(d, 6e4), 1. - exp(-60000. * brA * uFog)), b.a); }
 gl_FragColor = vec4(c, 1.);
 #include <photo>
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
const CV = `attribute vec4 inst; attribute vec4 info; uniform float uCurve, uFog; uniform vec3 uSun, uFogC, uFogS; varying vec2 vU, vQ; varying vec4 vI; varying float vF, vS; varying vec3 vP, vSn; varying vec4 vB; varying float vY;
#include <brume>
void main(){ vec4 c = modelMatrix * vec4(inst.xyz, 1.); vec2 q = c.xz - cameraPosition.xz; float d2 = dot(q,q); c.y -= d2 * uCurve; vec4 v = viewMatrix * c; float fx = info.x > 8. ? -1. : 1., k = mod(info.x, 8.); vec2 p = position.xy;
 vY = inst.y + dot(p * inst.w * vec2(1., .8), vec2(viewMatrix[1][0], viewMatrix[1][1])); v.xy += p * inst.w * vec2(1., .8); vQ = vec2(p.x * fx, p.y); vU = vec2((mod(k, 4.) + uv.x) * .25, (floor(k / 4.) + uv.y) * .5); if (fx < 0.) vU.x = (mod(k, 4.) + 1. - uv.x) * .25; vI = info; float d = length(v.xyz); vF = d; vS = p.y * .5 + .5; vP = normalize(c.xyz - cameraPosition); vec3 s = mat3(viewMatrix) * uSun; vSn = normalize(vec3(s.x * fx, s.yz)); { vec3 D = vec3(inst.xyz) + modelMatrix[3].xyz - cameraPosition; float L = max(length(D), 1.); D /= L; vec2 o = brOD(cameraPosition, D, L); o.y *= smoothstep(uNu.y - 30., uNu.y + 60., cameraPosition.y) * mix(1., .22, smoothstep(uNu.z - 60., uNu.z + 60., cameraPosition.y)); float ah = 1. - exp(-d * uFog * mix(.8, .22, smoothstep(.02, .32, D.y))), an = (1. - exp(-o.x - o.y)) * (uNu.x > 0. ? 1. - .6 * smoothstep(uNu.z - 60., uNu.z + 60., cameraPosition.y) : 1.); vec3 cn = o.x + o.y > .001 ? brNappe(cameraPosition, D, o.x > o.y ? uBr.y : uNu.z, max(o.x > o.y ? uBr.x : uNu.x, 1e-4)) : uFogC; vB = vec4(mix(uFogC, cn, an), 1. - (1. - ah) * (1. - an)); float un = uNu.x > 0. ? 1. - smoothstep(uNu.y - 40., uNu.y + 40., cameraPosition.y) : 0.; vB = vec4(mix(vB.rgb, uBrL, un), max(vB.a, un * .72)); vI.y *= (1. - .45 * un) * (1. - smoothstep(.55, .96, 1. - exp(-o.x - o.y))); /* noyée dans la couche, une bouffée ne se découpe plus */ }
 gl_Position = projectionMatrix * v; }`;
const CF = `uniform sampler2D map, map2; uniform vec3 uSunC, uAmb, uFogC, uSun; uniform float uDark, uPret, uBase; varying float vY; varying vec4 vB; varying vec2 vU, vQ; varying vec4 vI; varying float vF, vS; varying vec3 vP, vSn;
void main(){ vec4 t = texture2D(map, vU); float a = t.a * vI.y * uPret * smoothstep(60., 700., vF) * (1. - smoothstep(38000., 52000., vF)); if (vI.w < 8.) a *= smoothstep(-25., 75., vY - uBase + (t.b - .5) * 70.); /* base plate, au niveau de condensation */ if (a < .012) discard;
 float derriere = texture2D(map2, vU).r; vec3 q = vSn * vSn; float l = (vSn.x > 0. ? t.r : t.g) * q.x + (vSn.y > 0. ? t.b : (t.r + t.g) * .3) * q.y + (vSn.z > 0. ? texture2D(map2, vU).g : derriere) * q.z, hh = clamp(vI.z * .8 + vS * .45, 0., 1.); if (vI.w < 8.) l *= mix(.42, 1.16, smoothstep(-.85, .75, vI.w)); /* le nuage entier a un côté au soleil et un côté à l'ombre */ // lumière reçue du côté du soleil, hauteur dans le nuage
 vec3 c = uAmb * uDark * mix(.6, 1.12, hh) * (.42 + .62 * t.b) + uSunC * l * mix(.44, 1.38, hh); float fw = max(dot(vP, uSun), 0.); c += uSunC * derriere * pow(fw, 6.) * mix(.9, .25, t.a);
 c = mix(c, vB.rgb, vB.a); gl_FragColor = vec4(c, a);
 #include <photo>
 #include <colorspace_fragment>
}`;
// Atlas de 8 bouffées calculées en volume par tools/nuages.py : six planches grises rangées ici en deux textures.
function puffs(u) {
  const im = new Image(); im.onload = () => { const W = im.width, H = im.height / 6, n = W * H, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }), L = []; for (let k = 0; k < 6; k++) { x.drawImage(im, 0, -k * H); L.push(x.getImageData(0, 0, W, H).data); }
    const A = new Uint8Array(n * 4), B = new Uint8Array(n * 4); for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const o = ((H - 1 - y) * W + i) * 4, p = (y * W + i) * 4; A[p] = L[1][o]; A[p + 1] = L[2][o]; A[p + 2] = L[3][o]; A[p + 3] = L[0][o]; B[p] = L[5][o]; B[p + 1] = L[4][o]; B[p + 3] = 255; }
    [[A, 'map'], [B, 'map2']].forEach(([d, k]) => { const t = new THREE.DataTexture(d, W, H); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; u[k].value = t; }); u.uPret.value = 1; c.width = 1; }; im.src = 'assets/ciel/nuages.webp';
}

export class Sky {
  constructor(scene, terrain) {
    this.scene = scene; this.sun = new THREE.Vector3(0, 1, 0); this.t = terrain;
    this.u = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSun: { value: this.sun }, uFogC: { value: new THREE.Color() }, uNight: { value: 0 }, uHaze: { value: .2 }, uOver: { value: 0 }, uCi: { value: 0 }, uCt: { value: 0 }, uVb: { value: 0 }, uCo: { value: new THREE.Vector2() }, ...fogUni(terrain.uni) }; this.u.uSun.value = this.sun;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ vertexShader: SV, fragmentShader: SF, uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: false })); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    this.light = new THREE.DirectionalLight(0xffffff, 1); this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f70, 1); scene.add(this.light, this.light.target, this.hemi);
    // nuages
    this.max = 2600;
    const g = new THREE.InstancedBufferGeometry(); const b = new THREE.PlaneGeometry(2, 2); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('uv', b.attributes.uv);
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.info = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); g.setAttribute('inst', this.inst); g.setAttribute('info', this.info);
    this.cu = { ...fogUni(terrain.uni), map: { value: null }, map2: { value: null }, uPret: { value: 0 }, uBase: { value: -1e5 }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uFogC: this.u.uFogC, uSun: this.u.uSun, uFog: { value: 1e-5 }, uCurve: terrain.uni.uCurve, uDark: { value: 1 } };
    puffs(this.cu); this.clouds = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: CV, fragmentShader: CF, uniforms: this.cu, transparent: true, depthWrite: false })); this.clouds.frustumCulled = false; this.clouds.renderOrder = 10; scene.add(this.clouds);
    this.cell = null; this.off = 0;
  }
  // cover 0..1, base et sommet en m, vis en m
  setTime(dir, wx, camAlt) {
    const so = wx.storm ? .8 + .06 * wx.storm : 0; this.sto = wx.passe ? lerp(this.sto || 0, so, .01) : so; this.sun.copy(dir); const el = Math.asin(dir.y) * DEG, p = palette(el), ov = Math.max(smooth(.6, .95, wx.cover), this.sto) * (1 - smooth(wx.base + (wx.top - wx.base) * .4, wx.top + 20, camAlt)), u = this.u;
    this.el = el; this.night = 1 - smooth(-9, 1, el);
    const gray = (c, k, f = 1) => { const l = (c[0] * .3 + c[1] * .55 + c[2] * .15) * f; return c.map(v => lerp(v, l, k)); };
    const zen = gray(p.zen, ov * .9, 1.7), hor = gray(p.hor, ov * .9), fog = gray(p.fog, ov * .8), sun = p.sun.map(v => v * lerp(1, .16, ov)), amb = gray(p.amb, ov * .6).map(v => v * lerp(1, 1.15, ov));
    u.uZen.value.setRGB(...zen); u.uHor.value.setRGB(...hor); u.uSunC.value.setRGB(...sun); u.uGlow.value.setRGB(...p.sun.map((v, i) => v * [1, .75, .5][i] * smooth(25, 2, el) * (1 - ov))); u.uFogC.value.setRGB(...fog); u.uNight.value = 1 - smooth(-12, -3, el); u.uOver.value = ov; u.uHaze.value = 1 - smooth(4000, 40000, wx.vis);
    const fl = this.flash || 0; if (fl > .01) { for (const c of [amb, fog, hor]) c.forEach((v, i) => c[i] = v + fl * [.30, .33, .42][i] * (.35 + .65 * ov)); u.uFogC.value.setRGB(...fog); u.uHor.value.setRGB(...hor); } u.uCt.value = fl * .25; u.uCi.value = lerp(u.uCi.value, wx.ci || 0, .03) * (camAlt > 9000 ? Math.max(0, 1 - (camAlt - 9000) / 1500) : 1); if (wx.wa) { const k = (this.off - (this.oc || 0)) * 2e-5 * wx.wa[1], d = (wx.wa[0] + 180) * RAD; this.oc = this.off; u.uCo.value.x += k * Math.sin(d); u.uCo.value.y -= k * Math.cos(d); }
    const T = this.t.uni; T.uSun.value.copy(dir); T.uSunC.value.setRGB(...sun); T.uAmb.value.setRGB(...amb); T.uFogC.value.setRGB(...fog); T.uFogS.value.setRGB(...fog.map((v, i) => v + p.sun[i] * .22 * (1 - ov) + [.60, .30, .11][i] * .5 * smooth(-15.5, -3, el) * (1 - smooth(1, 9, el)) * lerp(.42, 1, smooth(-11.5, -1.2, el)) * (1 - ov))); T.uNight.value = this.night;
    const H = 1600, avg = camAlt < 30 ? 1 : H / camAlt * (1 - Math.exp(-camAlt / H)); let dens = 3 / wx.vis * lerp(avg, 1, .08);
    if (this.puff > .001) dens = lerp(dens, 3 / 70, this.puff ** 2); // traversée d'un cumulus
    this.t.brume.colors(amb, sun, el, ov, this.night); for (const c of [T.uFogC.value, T.uFogS.value, u.uFogC.value]) c.lerp(BR.uBrL.value, ov * .82); this.inCloud = Math.max(this.puff || 0, clamp(this.t.brume.local(camAlt) * 90, 0, 1));
    T.uFog.value = dens; this.cu.uFog.value = dens; this.cu.uSunC.value.setRGB(...p.sun); this.cu.uAmb.value.setRGB(...amb); this.cu.uDark.value = lerp(1, .62, wx.cover) * (1 - .13 * (wx.storm || 0)); u.uVb.value = dens * Math.max(200, Math.min(1600, wx.cover > .5 ? wx.base - camAlt : 1600)) * (1 - smooth(6000, 16000, wx.vis));
    this.light.color.setRGB(...sun); this.omA = lerp(this.omA || 0, this.ombre(0, camAlt, 0), .06); this.light.intensity = 3.1 * (1 - this.omA); this.light.position.copy(dir).multiplyScalar(100); this.hemi.color.setRGB(...amb); this.hemi.groundColor.setRGB(...amb.map((v, i) => v * [.62, .62, .5][i])); this.hemi.intensity = 3.1;
  }
  // planche des ombres portées : chaque bouffée basse y dépose une tache douce (102 m par point)
  planche(ci, cj, C) {
    const t = BR.uNbT.value, D = t.image.data, N = 512, px = 2 * NB / N, F = this.fo || (this.fo = new Float32Array(N * N)); F.fill(0);
    for (const c of this.list) { if (c[9] === undefined) continue; const R = c[3] * .74 / px, x = (c[0] - (ci + .5) * C + NB) / px - .5, y = (c[2] - (cj + .5) * C + NB) / px - .5; for (let v = Math.max(0, Math.ceil(y - R)); v <= Math.min(N - 1, y + R); v++) for (let u = Math.max(0, Math.ceil(x - R)); u <= Math.min(N - 1, x + R); u++) { const q = 1 - ((u - x) ** 2 + (v - y) ** 2) / (R * R); if (q > 0) F[v * N + u] += q * 1.5; } }
    for (let i = 0; i < N * N; i++) D[i] = 255 * (1 - Math.exp(-F[i] * 1.6)); t.needsUpdate = true;
  }
  // part de soleil masquée par les cumulus en un point du monde affiché
  ombre(x, y, z) { const o = BR.uNbO.value, S = this.sun; if (o.w < .01 || y > o.z || !BR.uNbT.value) return 0; const h = (o.z - y) / Math.max(S.y, .12), u = Math.round(((x + S.x * h + o.x) / NB * .5 + .5) * 512 - .5), v = Math.round(((z + S.z * h + o.y) / NB * .5 + .5) * 512 - .5); return u < 0 || v < 0 || u > 511 || v > 511 ? 0 : BR.uNbT.value.image.data[v * 512 + u] / 255 * o.w; }
  // champ de nuages déterministe autour de la caméra
  updateClouds(mx, my, sc, wx, cam, dt) {
    this.off += dt; const ve = wx, dk1 = wx.cover > .8; let ec = 1;
    if (wx.passe && this.w0) { // le temps change : les nuages grandissent ou fondent, et la couche ne se ferme qu'une fois les cumulus fondus
      if (this.w0.cover > .8 !== dk1) { this.ec = Math.max(0, this.ec - dt / 5); if (!this.ec) this.w0 = null; } else { this.ec = Math.min(1, this.ec + dt / 6); if (this.off - this.wt > .25) this.w0 = null; } ec = this.ec;
    } else { this.w0 = null; ec = this.ec = Math.min(1, wx.passe === false ? (this.ec ?? 1) + dt / 6 : 1); }
    if (!this.w0) { this.w0 = { cover: wx.cover, base: wx.base, top: wx.top, c2: wx.c2, b2: wx.b2 }; this.wt = this.off; } wx = this.w0; const C = 5200, wxo = this.ox = (this.ox || 0) + dt * ve.wind[0], wzo = this.oz = (this.oz || 0) + dt * ve.wind[1];
    const ex = mx * sc - wxo, ez = -my * sc - wzo, ci = Math.floor(ex / C), cj = Math.floor(ez / C), id = ci + ',' + cj + ',' + wx.cover + ',' + wx.base + ',' + wx.top + ',' + wx.c2 + ',' + wx.b2;
    if (id !== this.cell) {
      this.cell = id; this.list = []; this.tours = []; const R = 8;
      if (wx.cover > .02) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const a = ci + i, b = cj + j; let s = Math.abs((a * 73856093) ^ (b * 19349663)) % 2147483646 + 1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; r(); r();
        const pl = (wx.cover * 1.15 - r()) / .03; if (pl < 0) continue; const nait = clamp(.35 + pl * .65, 0, 1), cx = (a + r()) * C, cz = (b + r()) * C, big = (.6 + r() * 1.1) * (wx.cover > .8 ? 1 : nait * (1 + .4 * smooth(.25, .6, wx.cover))), dk = wx.cover > .8, th = (wx.top - wx.base) * (.45 + r() * .5) * Math.min(1, big), n = dk ? Math.round(lerp(4, 7, r())) : Math.min(34, Math.round(lerp(14, 26, r()) * big)), dist = Math.hypot(i, j), keep = dk ? 1 : dist > 5 ? .22 : dist > 2.6 ? .45 : 1;
        if (!dk) { // cumulus : une à trois tours soudées par de grosses bouffées centrales, puis des bourgeons plus petits autour
          const nc = 1 + Math.floor(r() * 2.4 * Math.min(1.2, big)), ax = r() * 6.283, K = Array.from({ length: nc }, (_, q) => { const o = (q - (nc - 1) / 2) * (620 + r() * 260) * big; return [cx + Math.cos(ax) * o, cz + Math.sin(ax) * o, th * (q === (nc >> 1) ? 1 : .45 + r() * .4), (640 + r() * 220) * big]; }), E0 = 980 * big; if (dist < 4) for (const t of K) this.tours.push([t[0], t[1], t[3]]); // pieds des cumulus : là montent les ascendances
          for (let k = 0; k < Math.ceil(n * keep) && this.list.length < this.max; k++) { const [kx, kz, kh, kr] = K[k % nc], q = Math.floor(k / nc), co = q < 3, h = co ? q * .27 + r() * .12 : r() ** 1.25, a2 = r() * 6.283, rr = (co ? r() * .28 : Math.sqrt(.25 + r() * .75) * Math.sqrt(1 - h * .82)) * kr, z = (co ? 430 + r() * 150 : 200 + r() * 200 * (1.2 - h * .5)) * big * (co ? Math.min(1.25, 1 / Math.sqrt(keep)) : 1 / Math.sqrt(keep)), X = kx + Math.cos(a2) * rr, Zz = kz + Math.sin(a2) * rr;
            const e = [X, wx.base + z * .34 + h * kh, Zz, z, Math.floor(r() * 8) + (r() > .5 ? 8.01 : .01), .88 + r() * .12, h * kh / th]; e[9] = (X - cx) / E0; e[10] = h * 1.5 - .6; e[11] = (Zz - cz) / E0; this.list.push(e); }
          continue; }
        for (let k = 0; k < Math.ceil(n * keep) && this.list.length < this.max; k++) { // base plate, sommet en dôme
          const h = dk ? r() : r() ** 1.5, a2 = r() * 6.283, rr = Math.sqrt(r()) * (1 - h * .72) * (dk ? 2300 : 980) * big, z = (dk ? 900 + r() * 700 : (250 + r() * 260) * (1 - h * .3)) * big / Math.sqrt(keep); this.list.push([cx + Math.cos(a2) * rr * 1.25, wx.base + z * .5 + h * th, cz + Math.sin(a2) * rr, z, Math.floor(r() * 8) + (r() > .5 ? 8.01 : .01), .86 + r() * .14, h]); }
      }
      if (wx.c2 > .04) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { // couche moyenne : bancs plats et moutonnés
        const a = ci + i, b = cj + j; let s = Math.abs((a * 83492791) ^ (b * 42979183)) % 2147483646 + 1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; r(); r(); const dist = Math.hypot(i, j), n = Math.round((dist > 5 ? 4 : dist > 2.6 ? 7 : 12) * Math.min(1, wx.c2 * 1.3 + .1));
        if (r() > wx.c2 * 1.3) continue; for (let k = 0; k < n && this.list.length < this.max; k++) { const z = (420 + r() * 420) * (dist > 5 ? 1.8 : dist > 2.6 ? 1.35 : 1); this.list.push([(a + r()) * C, wx.b2 + r() * 260, (b + r()) * C, z, Math.floor(r() * 8) + (r() > .5 ? 8.01 : .01), .5 + r() * .25, .55 + r() * .3]); }
      }
    }
    if ((this.omb !== this.cell || !this.omK) && !(ve.passe && this.omK && this.omc === ci + ',' + cj && this.off - this.omt < 2)) { this.omt = this.off; this.omc = ci + ',' + cj; this.omb = this.cell; this.omK = 1; this.planche(ci, cj, C); }
    { const k = clamp((.8 - wx.cover) / .1, 0, 1) * smooth(.04, .16, this.sun.y), o = BR.uNbO.value; o.set(ex - (ci + .5) * C, ez - (cj + .5) * C, wx.base + 120, .92 * k); }
    const L = this.list, cx = cam.x, cy = cam.y, cz = cam.z; let near = 0; for (const c of L) { const X = c[0] - ex, Z = c[2] - ez; c[7] = (X - cx) ** 2 + (c[1] - cy) ** 2 + (Z - cz) ** 2; const R = c[3] * .72; if (wx.cover <= .85 && c[7] < R * R) near += 1 - c[7] / (R * R); } this.puff = lerp(this.puff || 0, clamp(near * .9, 0, 1), Math.min(1, dt * 2.5));
    if (!this.n || ++this.n % 6 === 1) { L.sort((a, b) => b[7] - a[7]); this.n = this.n || 1; }
    const S = this.sun, A = this.inst.array, B = this.info.array; const N = this.n || 0, T = this.t; L.forEach((c, i) => { if (c[8] === undefined || (N + i) % 180 === 0) { const X = mx + (c[0] - ex) / sc, Y = my - (c[2] - ez) / sc, t = c[1] < 5200 && T.best(9, X, Y, false); c[8] = t ? T.sample(t, X, Y) : 0; } /* un nuage qui toucherait un versant rétrécit : sinon le relief le coupe net */ const z = wx.cover > .85 ? c[3] : Math.min(c[3], Math.max(0, (c[1] - c[8]) / .5)); A[i * 4] = c[0] - ex; A[i * 4 + 1] = c[1]; A[i * 4 + 2] = c[2] - ez; A[i * 4 + 3] = z < c[3] * .3 ? 0 : z * ec; B[i * 4] = c[4]; B[i * 4 + 1] = c[5]; B[i * 4 + 2] = c[6]; B[i * 4 + 3] = c[9] === undefined ? 9 : c[9] * S.x + c[10] * S.y + c[11] * S.z; }); this.cu.uBase.value = wx.cover > .8 ? -1e5 : wx.base;
    this.clouds.geometry.instanceCount = L.length; this.inst.needsUpdate = this.info.needsUpdate = true;
  }
}
