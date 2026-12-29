// Brouillard et couches nuageuses : épaisseur optique calculée le long du regard, dans une nappe
// au sommet ondulé (brouillard) et une couche entre deux altitudes (stratus, plafond couvert).
// Tout ce qui est dehors l'utilise : sol, pistes, feux, bâtiments, arbres, ciel, avions des amis.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp, smooth } from './geo.js';

const PER = 2600; // période du motif, en mètres

function motif() { // bruit doux répété sans raccord, avec ses réductions
  const N = 256, h = new Float32Array(N * N); let s = 77; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let o = 3, a = 1; o <= 48; o *= 2, a *= .52) { const g = Array.from({ length: o * o }, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * o, v = y / N * o, i = Math.floor(u), j = Math.floor(v), f = u - i, k = v - j, p = f * f * (3 - 2 * f), q = k * k * (3 - 2 * k), G = (a1, b1) => g[(b1 % o) * o + a1 % o]; h[y * N + x] += a * lerp(lerp(G(i, j), G(i + 1, j), p), lerp(G(i, j + 1), G(i + 1, j + 1), p), q); } }
  let lo = 1e9, hi = -1e9; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const D = new Uint8Array(N * N * 4); h.forEach((v, i) => { D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = (v - lo) / (hi - lo) * 255; D[i * 4 + 3] = 255; });
  const t = new THREE.DataTexture(D, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export const BR = {
  uBr: { value: new THREE.Vector4(0, 0, 10, 0) },   // extinction (1/m), altitude du sommet, douceur du sommet, part de bancs 0..1
  uNu: { value: new THREE.Vector4(0, 0, 1, 20) },   // extinction, base, sommet, douceur de la couche nuageuse
  uBrG: { value: new THREE.Vector4(6.7e-8, 20, 0, 0) }, // courbure, relief du sommet, soleil 0..1, altitude de la caméra
  uBrC: { value: new THREE.Vector2() }, /* place de la caméra, pour le ciel qui n'a pas de position */ uBrO: { value: new THREE.Vector2() }, uBrL: { value: new THREE.Color() }, uBrH: { value: new THREE.Color() }, uBrS: { value: new THREE.Color() }, uBrA: { value: new THREE.Vector3(0, -1, 0) }, uBrN: { value: null },
  uNbT: { value: null }, uNbO: { value: new THREE.Vector4(0, 0, 0, 0) }, // ombres des nuages : planche vue du dessus ; décalage, base des nuages, force
};
export const NB = 26000; // demi-côté de la planche, en mètres
// Épaisseur optique seule (utilisable dans un vertex shader).
THREE.ShaderChunk.brume_od = `
uniform vec4 uBr, uNu, uBrG; uniform vec2 uBrO, uBrC; uniform sampler2D uBrN;
float brP(float x){ return x > 18. ? x : log(1. + exp(max(x, -18.))); }
float brF(float y, float T, float s){ return y - s * brP((y - T) / s); }
float brN(vec2 p){ return texture2D(uBrN, p / ${PER}. + uBrO).r; }
float brA; // part du trajet parcourue avant d'entrer dans la nappe
vec2 brOD(vec3 C, vec3 V, float L){ // x : brouillard, y : couche nuageuse
  vec2 o = vec2(0.); brA = 1.; float y0 = C.y, dy = V.y * L, y1 = y0 + dy, ady = max(abs(dy), .5) * (dy < 0. ? -1. : 1.);
  if (uBr.x > 0.) { float top = uBr.y + 3. * uBr.z + uBrG.y * .5;
    if (min(y0, y1) < top) { float a = y0 > top ? (y0 - top) / (y0 - y1) : 0., b = y1 > top ? (top - y0) / (y1 - y0) : 1.; brA = a; b = min(b, a + 5. / (uBr.x * L));
      vec2 h = V.xz * L; float m = brN(C.xz + h * mix(a, b, .06)) * .45 + brN(C.xz + h * mix(a, b, .3)) * .33 + brN(C.xz + h * mix(a, b, .7)) * .22;
      float T = uBr.y + (m - .5) * uBrG.y * 2., q = mix(1., .06 + 1.9 * smoothstep(.34, .66, m), uBr.w);
      o.x = uBr.x * q * L * max((brF(y0 + ady, T, uBr.z) - brF(y0, T, uBr.z)) / ady, 0.); } }
  if (uNu.x > 0.) { float n = (brN(C.xz * .7 + V.xz * min(L, 900.) * .4) - .5) * uNu.w * 2.4, B = uNu.y + n, y = y0 + ady; o.y = uNu.x * L * max(((brF(y, uNu.z, uNu.w) - brF(y0, uNu.z, uNu.w)) - (brF(y, B, uNu.w) - brF(y0, B, uNu.w))) / ady, 0.); if (o.y > .01) brA = min(brA, y0 > uNu.z ? clamp((y0 - uNu.z) / max(y0 - y1, .5), 0., 1.) : y0 < B ? clamp((B - y0) / max(y1 - y0, .5), 0., 1.) : 0.) * exp(-6000. * uNu.x * max(1. / (1. + exp(clamp((y0 - uNu.z) / uNu.w, -18., 18.))) - 1. / (1. + exp(clamp((y0 - B) / uNu.w, -18., 18.))), 0.)); }
  return o; }
`;
// Neige posée sur ce qui regarde le ciel : toits, arbres. ny : composante verticale de la normale.
THREE.ShaderChunk.neige = `uniform float uSnow;
vec3 neiger(vec3 c, float y, float ny, float k){ return mix(c, vec3(.86, .885, .93), smoothstep(uSnow - 200., uSnow + 250., y) * smoothstep(.3, .62, ny) * k); }`;
// Couleur et opacité. Le shader doit déjà déclarer uSun, uFog, uFogC, uFogS.
THREE.ShaderChunk.brume = `#include <brume_od>
uniform vec3 uBrL, uBrH, uBrS, uBrA; uniform sampler2D uNbT; uniform vec4 uNbO;
float brOmb(vec3 P){ if (uNbO.w < .01 || P.y > uNbO.z) return 0.; vec2 q = (P.xz + uSun.xz * ((uNbO.z - P.y) / max(uSun.y, .12)) + uNbO.xy) / ${NB}.; vec2 b = smoothstep(1., .86, abs(q)); return texture2D(uNbT, q * .5 + .5).r * b.x * b.y * uNbO.w; }
float brSol(vec3 P){ float o_ = 1. - brOmb(P); if (uBr.x <= 0.) return o_; return o_ * max(.07, exp(-uBr.x * .45 * max(uBr.y - brF(P.y, uBr.y, uBr.z), 0.) / max(uSun.y, .2))); }
vec3 brNappe(vec3 C, vec3 V, float T, float k){ // couleur d'une nappe : sombre dedans, blanche et modelée vue d'en haut
  float up = smoothstep(-6., 26., C.y - T), in_ = clamp(exp(-(T - C.y - V.y * .7 / k) * k * .95), 0., 1.), s = max(dot(V, uSun), 0.);
  vec3 c = mix(uBrL, uBrH, max(up, in_ * .75)); c += uBrS * uBrG.z * (pow(s, 5.) * .16 + pow(s, 40.) * .30) * max(in_, up * .6);
  if (up < .99) { // dedans ou dessous : la nappe n'est pas unie, elle défile et s'éclaire vers le haut
    float nu = step(.5, uNu.x * 1e4) * step(abs(T - uNu.z), .5), sous = nu * smoothstep(0., 40., uNu.y - C.y), d0 = 70. + sous * max(uNu.y - C.y, 0.) / max(V.y, .03), e = 11. / (1. + d0 / 420.); vec2 P = C.xz + V.xz * d0 + vec2(.6, .8) * (C.y + V.y * d0) * (1. - sous), Q = C.xz + V.xz * d0 * 2.4 + vec2(-.8, .6) * (C.y + V.y * d0 * 2.4) * (1. - sous);
    float n = (brN(P * e) - .5) * .5 + (brN(Q * e * .43 + 300.) - .5) * .8; c *= 1. + (1. - up) * (n * mix(.30, .55, sous) * exp(-d0 / 9000.) + V.y * .20 * (1. - sous)); }
  if (up > .01 && V.y < -.002) { vec2 E = C.xz + V.xz * ((T - C.y) / V.y); float t = (C.y - T) / -V.y, fd = exp(-t / 14000.); vec2 S = normalize(uSun.xz + 1e-4);
    float r = (brN(E) - brN(E + S * 90.)) * 2.6 + (brN(E * 3.1) - brN(E * 3.1 + S * 80.)) * .9; c *= 1. + up * fd * clamp(r, -.42, .30) * mix(.35, 1., uBrG.z);
    float g = acos(clamp(dot(V, uBrA), -1., 1.)) * 57.3; // gloire autour de l'ombre de l'avion
    if (g < 9.) { vec3 w = (vec3(g) - vec3(3.1, 2.6, 2.1)) / .55, w2 = (vec3(g) - vec3(6.2, 5.2, 4.3)) / .8; c += up * uBrG.z * uBrS * (exp(-w * w) * .10 + exp(-w2 * w2) * .045 + exp(-g * g * .5) * .06); } }
  return c; }
vec3 brLoin(vec3 V, float L){ // l'air lointain : au crépuscule, il prend la lueur du ciel qui le borde, sinon l'horizon se découpe
  vec3 c = mix(uFogC, uFogS, pow(max(dot(V, uSun), 0.), 8.)); float tw = smoothstep(-.27, -.05, uSun.y) * (1. - smoothstep(.02, .16, uSun.y)); if (tw < .01) return c;
  float az = dot(normalize(V.xz + 1e-5), normalize(uSun.xz + 1e-5)), bas = smoothstep(-.02, -.2, uSun.y), cl = smoothstep(.0, .06, max(uFogS.r - uFogC.r, 0.)); // ciel couvert : pas de lueur
  float op = pow(max(-az * .5 + .5, 0.), 3.) * tw * (1. - bas) * cl * (1. - exp(-L / 26000.)); c = (c + op * vec3(.018, .009, .010)) * (1. - op * .28);
  return c + tw * cl * mix(1., .42, bas) * pow(max(az * .5 + .5, 0.), mix(3., 5., bas)) * vec3(.78, .34, .12) * (1. - exp(-L / 26000.)) * exp(min(V.y, 0.) * 5.); }
vec4 brumeD(vec3 C, vec3 V, float L, float haze){
  vec2 o = brOD(C, V, L); float af = 1. - exp(-haze * brA), ah = 1. - exp(-haze * (1. - brA)), an = 1. - exp(-o.x - o.y);
  vec4 r = vec4(brLoin(V, L), 1. - (1. - af) * (1. - ah));
  if (an > .002) { vec3 cb = o.x > .001 ? brNappe(C, V, uBr.y, uBr.x) : vec3(0.), cn = o.y > .001 ? brNappe(C, V, uNu.z, uNu.x) : vec3(0.); vec3 c = (cb * o.x + cn * o.y) / max(o.x + o.y, 1e-4); float a = 1. - (1. - r.a) * (1. - an); r = vec4((r.rgb * af + (1. - af) * (c * an + (1. - an) * r.rgb * ah)) / max(a, 1e-4), a); // brume devant, nappe, brume derrière
  }
  return r; }
vec4 brume(vec3 P){ vec3 D = P - cameraPosition; D.y += dot(D.xz, D.xz) * uBrG.x; float L = max(length(D), .01); return brumeD(cameraPosition, D / L, L, L * uFog); }
`;
export const fogUni = t => ({ ...BR, uSun: t.uSun, uFog: t.uFog, uFogC: t.uFogC, uFogS: t.uFogS });
// Ajoute la brume à une matière three.js du monde extérieur.
export function brumer(m, t) {
  const old = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => { old.call(m, s, r); Object.assign(s.uniforms, fogUni(t));
    s.vertexShader = 'varying vec3 vBrW;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n { vec4 b_ = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n b_ = instanceMatrix * b_;\n#endif\n vBrW = (modelMatrix * b_).xyz; }');
    const F = s.fragmentShader.includes('#include <photo>') ? s.fragmentShader : s.fragmentShader.replace('#include <colorspace_fragment>', '#include <photo>\n#include <colorspace_fragment>');
    s.fragmentShader = 'varying vec3 vBrW; uniform vec3 uSun, uFogC, uFogS; uniform float uFog;\n#include <brume>\n' + F.replace('#include <photo>', 'gl_FragColor.rgb *= 1. - .62 * brOmb(vBrW); { vec4 b_ = brume(vBrW); gl_FragColor.rgb = mix(gl_FragColor.rgb, b_.rgb, b_.a); }\n#include <photo>'); };
  m.customProgramCacheKey = () => key.call(m) + 'brume'; return m;
}

// Réglage à chaque image. wx.fog = { vis, h, patch, wave } : visibilité dans la nappe, épaisseur, bancs, ondulation.
export class Brume {
  constructor(t) { this.t = t; if (!BR.uBrN.value) { BR.uBrN.value = motif(); const o = BR.uNbT.value = new THREE.DataTexture(new Uint8Array(512 * 512), 512, 512, THREE.RedFormat); o.magFilter = o.minFilter = THREE.LinearFilter; o.needsUpdate = true; } Object.assign(t.uni, BR); BR.uBrG.value.x = t.uni.uCurve ? t.uni.uCurve.value : 6.7e-8; this.sx = this.sy = 0; this.g = null; }
  F(y, T, s) { const x = (y - T) / s; return y - s * (x > 18 ? x : Math.log(1 + Math.exp(Math.max(x, -18)))); }
  update(app, mx, my, sc, wx, camY, dt) {
    const w = wx.fog, b = BR.uBr.value, n = BR.uNu.value; const drift = app.t; const u = (mx * sc - drift * -Math.sin(wx.w[0] * Math.PI / 180) * wx.w[1] * .5) / PER, v = (-my * sc - drift * Math.cos(wx.w[0] * Math.PI / 180) * wx.w[1] * .5) / PER; BR.uBrO.value.set(u - Math.floor(u), v - Math.floor(v));
    if (w) { // le brouillard dort sur le terrain : son sommet suit l'altitude du terrain le plus proche, lentement
      let g = app.terrain.height(mx, my); let bd = 9000; for (const a of app.apv.near || []) { const d = Math.hypot(a.x - mx, a.y - my) * sc; if (d < bd) { bd = d; g = a.elev ?? g; } }
      if (this.g === null || Math.abs(g - this.g) > 700 || this.new) { this.g = g; this.new = false; } else this.g = lerp(this.g, g, Math.min(1, dt / 25));
      b.set(3.912 / w.vis, this.g + w.h, Math.max(4, w.h * .14), w.patch || 0); BR.uBrG.value.y = w.wave ?? w.h * .3;
    } else { b.x = 0; this.g = null; }
    const nu = wx.cover > .85 && !wx.sansCouche; n.set(nu ? .035 : 0, wx.base, Math.max(wx.top, wx.base + 60), Math.min(22, (wx.top - wx.base) * .08));
    BR.uBrG.value.w = camY; BR.uBrC.value.set(app.cam.position.x, app.cam.position.z);
  }
  // part de lumière perdue autour de la caméra, pour le ciel, le son et l'avion vu de l'extérieur
  local(y) { const b = BR.uBr.value, n = BR.uNu.value, f = (T, s) => 1 / (1 + Math.exp(clamp((y - T) / s, -18, 18))); return b.x * f(b.y, b.z) + n.x * (f(n.z, n.w) - f(n.y, n.w)); }
  colors(amb, sun, el, ov, night) {
    const se = smooth(-2, 40, el), H = amb.map((v, i) => v * .92 + sun[i] * (.14 + .32 * se)), g = H[0] * .3 + H[1] * .55 + H[2] * .15, k = [1.0, 1.0, 1.02];
    BR.uBrH.value.setRGB(...H.map((v, i) => lerp(v, g * k[i], .45))); BR.uBrL.value.setRGB(...H.map((v, i) => lerp(v, g * [.985, 1, 1.025][i], .7) * .44 + night * [.020, .016, .011][i])); BR.uBrS.value.setRGB(...sun); BR.uBrG.value.z = smooth(-1, 6, el) * (1 - ov);
  }
}
