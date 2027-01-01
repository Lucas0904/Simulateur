// Pluie vue de la cabine : gouttes sur le pare-brise, chassées par la vitesse, et traits de pluie dehors.
import * as THREE from '../vendor/three.module.min.js';
export class PareBrise {
  constructor() {
    this.u = { uT: { value: 0 }, uA: { value: 1 }, uR: { value: 0 }, uS: { value: 0 }, uG: { value: 0 }, uV: { value: 0 }, uC: { value: new THREE.Color() }, uD: { value: new THREE.Color() } }; this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); this.r = 0; this.d = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; varying vec2 p; uniform float uT, uA, uR, uV, uS, uG; uniform vec3 uC, uD;
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
vec2 drop(vec2 u, float n, float sp){ // x : relief clair ou sombre, y : présence
  vec2 g = u * n; vec2 i = floor(g), f = fract(g) - .5; float r = h(i + 7.), t = uT * sp * (.35 + .5 * r) + r * 17., k = floor(t), a = fract(t); float on = step(1. - uR * .55, h(i + k * 3.7)); vec2 c = (vec2(h(i + k * 1.3), h(i + k * 2.1 + 5.)) - .5) * .55;
  c.y += uV * a * a * .5; float s = mix(.07, .30, h(i + k * 5.1)) * smoothstep(0., .08, a) * (1. - smoothstep(.55, 1., a)); vec2 q = f - c; q.y *= 1. - uV * .55 * a; q.x += .03 * sin(q.y * 19. + r * 9.); float l = length(q) / max(s, .001); float m = on * (1. - smoothstep(.75, 1., l)); return vec2(-q.y / max(s, .001) * m, m); }
void main(){ vec2 u = vec2(p.x * uA, p.y); vec2 a = drop(u, 7., .30 + uV * .5), b = drop(u + 3.3, 15., .5 + uV * .9), c = drop(u * 1.03 + 8.1, 34., 1.1 + uV); float m = max(max(a.y, b.y), c.y * .8), l = a.x + b.x + c.x * .6;
  vec2 q = u - vec2(0., .12); float ra = length(q) + .05, an = atan(q.y, q.x) * 26.; vec2 w = mix(vec2(u.x * 46., u.y * 1.6 + uT * 9.), vec2(an * 1.2, log(ra) * 1.7 - uT * (2. + uV * 7.)), smoothstep(.05, .3, uV)); float st = step(1. - uR * .10, h(floor(w))) * smoothstep(.5, .1, abs(fract(w.x) - .5)) * smoothstep(0., .4, fract(w.y)) * smoothstep(1., .6, fract(w.y)) * smoothstep(.06, .5, ra);
  if (uS > .02) { float sr = length(q) + .03, sa = atan(q.y, q.x); vec2 z = vec2(sa * 9., log(sr) * 5. - uT * (.8 + uV * 9.)); float sm = 0.; for (int i = 0; i < 2; i++) { vec2 y = z * (1. + float(i) * .9) + float(i) * 13.7, c = floor(y), d = fract(y) - .5 - (vec2(h(c), h(c + 9.)) - .5) * .5; sm = max(sm, step(1. - uS * .55, h(c + 3.)) * smoothstep(.2, .05, length(d * vec2(1., mix(1., .35, uV))))); } st = max(st * .0, sm * smoothstep(.03, .5, sr) * 4.5); m *= .0; }
  vec3 col = mix(uD, uC, smoothstep(-.6, .8, l)); float al = max(m * (.10 + .42 * smoothstep(.15, 1., abs(l))), st * .16); vec3 fin = mix(uC, col, step(.01, m));
  if (uG > .01) { float n = vn(u * 5.) * .5 + vn(u * 13.) * .3 + vn(u * 37.) * .2, wa = vn(u * 7.) * 6.28, cr = pow(1. - abs(vn(u * 26. + 3. * vec2(cos(wa), sin(wa))) - .5) * 2., 3.) * .38 + h(floor(u * 260.)) * .25, g = smoothstep(0., .45, length(vec2(p.x * .8, p.y)) + n * .7 - 1.55 + uG * 1.3) * (.55 + .5 * cr * n + .2 * uG); fin = mix(fin, mix(uC, vec3(dot(uC, vec3(.45))) + vec3(.16, .18, .2), .55) * (.86 + .3 * cr), g); al = max(al, min(.94, g)); } // givre, du bord vers le milieu
  if (al < .004) discard; gl_FragColor = vec4(fin, al);
  #include <photo>
  #include <colorspace_fragment>
}` })); m.frustumCulled = false; this.scene.add(m);
  }
  draw(r, app, dt, rain, snow = 0) { this.s = (this.s || 0) + (snow - (this.s || 0)) * Math.min(1, dt * .8); this.r += (Math.max(rain, snow * .3) - this.r) * Math.min(1, dt * .8); const f = app.f, G = (f.ice || 0) * (f.antiIce ? .1 : f.s.ligne ? .3 : 1); // vitres chauffées
    if (this.r < .02 && this.s < .02 && G < .01) return; this.u.uG.value = G; this.u.uS.value = snow > rain ? this.s : 0; const u = this.u, T = app.terrain.uni; u.uT.value = (u.uT.value + dt) % 600; u.uR.value = Math.min(1, this.r); u.uV.value = Math.min(1, app.f.d.cas / 160 || 0); u.uA.value = app.cam.aspect; u.uC.value.copy(T.uFogC.value).multiplyScalar(1.12); u.uD.value.copy(T.uAmb.value).multiplyScalar(.42); r.render(this.scene, this.cam); }
}
