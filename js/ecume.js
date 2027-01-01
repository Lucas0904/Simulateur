// Écume et embruns d'un hydravion, ou eau larguée : gouttes douces dans la scène proche, centrée sur l'avion, axes du monde.
// Un seul dessin, 420 gouttes au plus, rien n'est calculé quand il n'y en a pas.
import * as THREE from '../vendor/three.module.min.js';
import { clamp } from './geo.js';

const N = 420, _p = new THREE.Vector3(), _a = new THREE.Vector3(), _c = new THREE.Vector3();
export class Ecume {
  constructor(scene) {
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('ta', new THREE.BufferAttribute(new Float32Array(N * 2), 2).setUsage(THREE.DynamicDrawUsage));
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { px: { value: 600 }, c: { value: new THREE.Color(1, 1, 1) } }, vertexShader: 'attribute vec2 ta; uniform float px; varying float a; void main(){ vec4 v = modelViewMatrix * vec4(position, 1.); a = ta.y * clamp((-v.z - .6) / 2., 0., 1.); gl_Position = projectionMatrix * v; gl_PointSize = clamp(ta.x * px / max(-v.z, .1), 1., 190.); }', fragmentShader: 'uniform vec3 c; varying float a; void main(){ float r = length(gl_PointCoord - .5) * 2.; float k = 1. - smoothstep(.0, 1., r); gl_FragColor = vec4(c, a * k); if (gl_FragColor.a < .004) discard;\n#include <colorspace_fragment>\n }' }));
    this.m.frustumCulled = false; this.m.visible = false; this.m.renderOrder = 8; this.m.raycast = () => { }; scene.add(this.m); this.L = []; this.r = 0;
  }
  // p : place par rapport à l'avion (axes du monde), v : vitesse réelle, t : taille, d : durée, a : opacité, plat : reste sur l'eau
  goutte(x, y, z, vx, vy, vz, t, d, a, plat) { if (this.L.length < N) this.L.push([x, y, z, vx, vy, vz, t, d, a, plat, 0]); }
  update(f, dt, cam, clair) {
    const s = f.s, L = this.L, V = f.d.gs || 0, W = f.world.height(f.x, f.y) - f.pos.y; if (!L.length && !f.surEau) { this.m.visible = false; return; }
    if (f.surEau && dt > 0 && V > 2 && s.flot) { // gerbes de part et d'autre de la coque, sillage derrière
      const k = clamp(V / 30, .1, 1), w = clamp((f.enfonce || 0) * 3, .25, 1); this.r += dt * (60 + 150 * k); _a.set(0, 0, -1).applyQuaternion(f.q).setY(0).normalize(); _c.set(-_a.z, 0, _a.x); const ar = 1.6 - 2.5 * (1 - k);
      while (this.r > 1) { this.r--; const c = Math.random() < .5 ? -1 : 1, u = Math.random(), z = ar - Math.random() * 2, x = c * (.9 + u * .4); _p.copy(_c).multiplyScalar(x).addScaledVector(_a, -z);
        if (u < .55) { const e = V * (.1 + .16 * Math.random()) * w; this.goutte(_p.x, W + .1, _p.z, f.vel.x * .45 + _c.x * c * e, e * (.45 + .5 * Math.random()), f.vel.z * .45 + _c.z * c * e, .5 + 1.1 * Math.random() * k, .5 + .7 * Math.random(), .34 * k + .08, 0); }
        else { _p.copy(_c).multiplyScalar((Math.random() - .5) * 2).addScaledVector(_a, -3 - Math.random() * 3); this.goutte(_p.x, W + .05, _p.z, f.vel.x * .06 + _c.x * c * .7, 0, f.vel.z * .06 + _c.z * c * .7, 1.1 + Math.random(), 1.8 + 1.4 * Math.random(), .2 * k + .04, 1); } }
    }
    const P = this.g.attributes.position, T = this.g.attributes.ta; let n = 0;
    for (let i = 0; i < L.length; i++) { const q = L[i]; q[10] += dt; if (q[10] > q[7]) continue; if (!q[9]) { q[4] -= 9.81 * dt; const fr = Math.exp(-dt * 1.1); q[3] *= fr; q[5] *= fr; q[1] += (q[4] - f.vel.y) * dt; if (q[1] < W) { q[1] = W + .05; q[4] = 0; q[9] = 1; q[3] *= .2; q[5] *= .2; } } else q[1] = W + .06; q[0] += (q[3] - f.vel.x) * dt; q[2] += (q[5] - f.vel.z) * dt;
      const u = q[10] / q[7]; P.setXYZ(n, q[0], q[1], q[2]); T.setXY(n, q[6] * (1 + 1.6 * u), q[8] * (1 - u) * Math.min(1, q[10] * 12)); L[n++] = q; }
    L.length = n; this.m.visible = n > 0; this.g.setDrawRange(0, n); if (!n) return; P.clearUpdateRanges(); P.addUpdateRange(0, n * 3); T.clearUpdateRanges(); T.addUpdateRange(0, n * 2); P.needsUpdate = T.needsUpdate = true;
    this.m.material.uniforms.px.value = cam.px || 600; this.m.material.uniforms.c.value.setScalar(clair);
  }
}
