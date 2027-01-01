// Modèles 3D procéduraux : fuselages lissés, voilures à profil, gouvernes, trains et hélices animés.
import { proche } from './planes.js';
import * as THREE from '../vendor/three.module.min.js';
import { RAD, clamp, lerp, smooth } from './geo.js';

const std = (color, rough = .38, metal = .05, x = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...x });
// Tôlerie : joints de panneaux, rivets, tôle très légèrement bombée, traces d'usage. o : { fus: pas des cadres, tour: circonférence } ou { aile: pas des nervures, lo: longerons [a, b] (z = a + b |x|), boud: [[a, b, x0, x1]] boudins de dégivrage }
const G = v => Number(v).toFixed(4);
function tole(m, o) {
  const old = m.onBeforeCompile, k = JSON.stringify(o); m.onBeforeCompile = (s, r) => {
    old.call(m, s, r); s.vertexShader = 'varying vec3 vTo;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTo = position;');
    const code = o.fus ? `float tA = (fract(vTo.z / ${G(o.fus)}) - .5) * ${G(o.fus)}, tb = floor(vTo.z / ${G(o.fus)}), tn = vMapUv.y * 12. + .5 * mod(floor(tb / 3.), 2.), tC = (fract(tn) - .5) * ${G(o.tour / 12)}; float ta3 = mod(tb, 3.) < .5 ? 1. : 0.;
      float tj = max(tl(tA, .0022) * ta3, tl(tC, .0018) * .75), tr = max(tp(vec2(tA - .014, tC)), max(tp(vec2(tA + .014, tC)), tp(vec2(tC - .014, vTo.z)))); ${o.suie ? `float su = exp(-pow((vTo.y - ${G(o.suie[0])}) / ${G(o.suie[1])}, 2.)) * smoothstep(0., .35, vTo.z - ${G(o.suie[2])}) * exp(-max(0., vTo.z - ${G(o.suie[2])}) / ${G(o.suie[3])}); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05,.046,.042), su * .55);` : ''}`
      : `float ax = abs(vTo.x), tA = (fract(ax / ${G(o.aile)}) - .5) * ${G(o.aile)}, tj = 0., tr = tp(vec2(tA, vTo.z)), boud = 0.; tj = tl(tA, .0016) * step(mod(floor(ax / ${G(o.aile)}), 3.), .5) * .8; ${(o.lo || []).map(([a, b]) => `{ float q = vTo.z - ${G(a)} - ${G(b)} * ax; tj = max(tj, tl(q, .002)); tr = max(tr, max(tp(vec2(q - .014, ax)), tp(vec2(q + .014, ax)))); }`).join(' ')} ${(o.boud || []).map(([a, b, x0, x1]) => `boud = max(boud, step(vTo.z, ${G(a)} + ${G(b)} * ax) * step(${G(a - .6)} + ${G(b)} * ax, vTo.z) * step(${G(x0)}, ax) * step(ax, ${G(x1)}));`).join(' ')} diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.022,.023,.025) * (1. + .25 * tl((fract(ax / .9) - .5) * .9, .008)), boud); tj *= 1. - boud; tr *= 1. - boud;`;
    s.fragmentShader = `varying vec3 vTo;
float tl(float x, float w){ float f = fwidth(x) + 1e-5; return (1. - smoothstep(w, w + f * 1.3, abs(x))) * min(1., .25 + w * 1.6 / f) * step(f, .06); }
float tp(vec2 p){ float f = max(fwidth(p.x), fwidth(p.y)) + 1e-5; vec2 q = vec2(p.x, (fract(p.y / .032) - .5) * .032); return (1. - smoothstep(.0036, .0036 + f, length(q))) * (1. - smoothstep(.003, .010, f)); }
` + s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
{ float lu = dot(diffuseColor.rgb, vec3(.3,.6,.1)), pe = smoothstep(.010, .022, lu); ${code}
 diffuseColor.rgb *= 1. - pe * (.42 * tj + .30 * tr); roughnessFactor = clamp(roughnessFactor + pe * .25 * tj + ${o.aile ? '.35 * boud' : '0.'} + .05 * sin(vTo.z * 2.3 + vTo.x * 3.1) * sin(vTo.y * 4.1 + 1.), .04, 1.); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 normal = normalize(normal + .0065 * vec3(sin(vTo.z * 11.7 + vTo.y * 5.), sin(vTo.y * 13.1 + vTo.x * 7. + 1.), sin(vTo.z * 9.1 - vTo.x * 8.)));`);
  };
  const kk = m.customProgramCacheKey; m.customProgramCacheKey = () => kk.call(m) + 'tole' + k; return m;
}
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// Fuselage : sections [z, yCentre, largeur, hauteur, exposant]
function loft(secs, n = 36, sub = 5) {
  const S = []; const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < secs.length - 1; i++) for (let k = 0; k < sub; k++) { const g = j => secs[clamp(j, 0, secs.length - 1)], t = k / sub; S.push([lerp(secs[i][0], secs[i + 1][0], t), ...[1, 2, 3].map(q => { const v = cr(g(i - 1)[q], g(i)[q], g(i + 1)[q], g(i + 2)[q], t); return q > 1 ? Math.max(.01, v) : v; }), lerp(secs[i][4] || 2, secs[i + 1][4] || 2, t)]); }
  const l = secs[secs.length - 1]; S.push([l[0], l[1], l[2], l[3], l[4] || 2]);
  const P = [], U = [], I = [], z0 = S[0][0], L = l[0] - z0;
  for (const s of S) for (let j = 0; j <= n; j++) { const a = j / n * 2 * Math.PI, c = Math.sin(a), d = Math.cos(a), e = 2 / s[4]; P.push(Math.sign(c) * Math.abs(c) ** e * s[2] / 2, s[1] + Math.sign(d) * Math.abs(d) ** e * s[3] / 2, s[0]); U.push((s[0] - z0) / L, j / n); }
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  for (const [i, f] of [[0, 1], [S.length - 1, 0]]) { const c = P.length / 3; P.push(0, S[i][1], S[i][0]); U.push(f ? 0 : 1, .25); for (let j = 0; j < n; j++) { const a = i * (n + 1) + j; f ? I.push(c, a, a + 1) : I.push(c, a + 1, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal; for (let i = 0; i < S.length; i++) { const a = i * (n + 1), b = a + n, v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
  return g;
}

// Panneau d'aile entre deux stations {p:[x,y,z bord d'attaque], c, t, tw}, de la fraction f0 à f1 de la corde.
const naca = (x, t) => 5 * t * (.2969 * Math.sqrt(x) - .126 * x - .3516 * x * x + .2843 * x ** 3 - .1036 * x ** 4);
function panel(a, b, f0, f1, vert, org) {
  const n = 11, P = [], I = [], ring = s => { const pts = []; const f = i => { const u = i / (n - 1); return f0 === 0 ? f0 + (f1 - f0) * (1 - Math.cos(u * Math.PI / 2)) : lerp(f0, f1, u); };
    for (let i = n - 1; i >= 0; i--) pts.push([f(i), naca(f(i), s.t) + (vert ? 0 : .018 * Math.sin(Math.PI * f(i)))]); for (let i = f0 === 0 ? 1 : 0; i < n; i++) pts.push([f(i), -naca(f(i), s.t) + (vert ? 0 : .018 * Math.sin(Math.PI * f(i)))]);
    const tw = (s.tw || 0) * RAD; return pts.map(([x, y]) => { const X = x * s.c, Y = (y + (x - .3) * -Math.sin(tw)) * s.c; return vert ? [s.p[0] + Y - org[0], s.p[1] - org[1], s.p[2] + X - org[2]] : [s.p[0] - org[0], s.p[1] + Y - org[1], s.p[2] + X - org[2]]; }); };
  const A = ring(a), B = ring(b), m = A.length; for (const q of [...A, ...B]) P.push(...q);
  const flip = vert ? b.p[1] < a.p[1] : b.p[0] > a.p[0];
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; flip ? I.push(i, i + m, j, j, i + m, j + m) : I.push(i, j, i + m, j, j + m, i + m); }
  for (const o of [0, m]) for (let i = 1; i < m - 1; i++) (flip === (o === 0)) ? I.push(o, o + i, o + i + 1) : I.push(o, o + i + 1, o + i);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const h = g.toNonIndexed(); h.computeVertexNormals(); return smoothN(h, .55);
}
// Lissage des normales selon l'angle entre faces
function smoothN(g, cosMin) {
  const p = g.attributes.position, n = g.attributes.normal, m = new Map(), out = new Float32Array(n.array.length);
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 500)).join(); (m.get(k) || m.set(k, []).get(k)).push(i); }
  for (const l of m.values()) for (const i of l) { let x = 0, y = 0, z = 0; for (const j of l) { const d = n.getX(i) * n.getX(j) + n.getY(i) * n.getY(j) + n.getZ(i) * n.getZ(j); if (d > cosMin) { x += n.getX(j); y += n.getY(j); z += n.getZ(j); } } const q = Math.hypot(x, y, z) || 1; out[i * 3] = x / q; out[i * 3 + 1] = y / q; out[i * 3 + 2] = z / q; }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return g;
}
const mix = (a, b, t) => ({ p: a.p.map((v, i) => lerp(v, b.p[i], t)), c: lerp(a.c, b.c, t), t: lerp(a.t, b.t, t), tw: lerp(a.tw || 0, b.tw || 0, t) });

// st : stations ; ctl : [[kind, s0, s1, fraction]] en segments d'envergure (index réel dans st)
function wing(root, st, ctl, mat, parts, { vert = false, mirror = true, side = 1, cmat } = {}) {
  for (const sg of mirror ? [1, -1] : [side]) {
    const S = st.map(s => ({ ...s, p: [s.p[0] * (vert ? 1 : sg), s.p[1], s.p[2]], tw: (s.tw || 0) }));
    const at = u => { const i = clamp(Math.floor(u), 0, S.length - 2); return mix(S[i], S[i + 1], u - i); };
    const cuts = [...new Set([...S.keys(), ...ctl.flatMap(c => [c[1], c[2]])])].sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = at(cuts[i]), b = at(cuts[i + 1]), m = (cuts[i] + cuts[i + 1]) / 2, c = ctl.find(c => m > c[1] && m < c[2]);
      const main = new THREE.Mesh(panel(a, b, 0, c ? c[3] : 1, vert, [0, 0, 0]), mat); root.add(main);
      if (c) {
        const h = s => [s.p[0], s.p[1] + (vert ? 0 : -Math.sin((s.tw || 0) * RAD) * (c[3] - .3) * s.c), s.p[2] + c[3] * s.c], A = V3(h(a)), B = V3(h(b)), g = new THREE.Group(); g.position.copy(A);
        g.add(new THREE.Mesh(panel(a, b, c[3] - .012, 1, vert, h(a)), cmat || mat)); root.add(g);
        const ax = B.clone().sub(A).normalize(); if (!vert && sg < 0) ax.negate(); parts.push({ kind: c[0], g, ax, sg, chord: a.c * (1 - c[3]) });
      }
    }
  }
}

function lathe(prof, seg = 32) { const g = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[1], p[0])), seg); g.rotateX(Math.PI / 2); return g; } // profil [z, rayon]
function nacelle(P, r, L, col, fanR) {
  const g = new THREE.Group(); g.position.set(...P);
  const o = lathe([[0, r * .86], [-.02 * L, r * .92], [.03 * L, r * .99], [.2 * L, r * 1.06], [.45 * L, r * 1.05], [.72 * L, r * .86], [.74 * L, r * .82]].map(([z, q]) => [z, q])); g.add(new THREE.Mesh(o, std(col, .3, .1, { side: THREE.DoubleSide })));
  g.add(new THREE.Mesh(lathe([[-.021 * L, r * .92], [.0 * L, r * .85], [.03 * L, r * .82]]), std(0xc8ccd0, .2, .9, { side: THREE.DoubleSide })));
  g.add(new THREE.Mesh(lathe([[.03 * L, r * .82], [.22 * L, r * .84]]), std(0x30343a, .6, .3, { side: THREE.DoubleSide })));
  g.add(new THREE.Mesh(lathe([[.6 * L, r * .62], [.8 * L, r * .55], [L, r * .36], [L * 1.0, r * .3]]), std(0x7c746c, .35, .8, { side: THREE.DoubleSide })), new THREE.Mesh(lathe([[.9 * L, r * .26], [1.18 * L, .01]]), std(0x5d574f, .4, .8)));
  const fan = new THREE.Group(); fan.position.z = .14 * L; const bl = new THREE.PlaneGeometry(r * .17, r * .62); bl.translate(0, r * .5, 0); const bm = std(0x4b5056, .3, .7, { side: THREE.DoubleSide });
  const im = new THREE.InstancedMesh(bl, bm, 20), q = new THREE.Object3D(); for (let i = 0; i < 20; i++) { q.rotation.set(0, 0, i / 20 * Math.PI * 2); q.rotateY(.7); q.updateMatrix(); im.setMatrixAt(i, q.matrix); } fan.add(im);
  const sp = new THREE.Mesh(lathe([[-.1 * L, .005], [-.05 * L, r * .12], [.01, r * .24]]), std(0x2a2d31, .4, .5)); fan.add(sp); const mk = new THREE.Mesh(new THREE.PlaneGeometry(r * .05, r * .16), std(0xffffff, .5, 0, { side: THREE.DoubleSide })); mk.position.set(r * .11, 0, -.055 * L); mk.rotation.set(0, -.5, .8); fan.add(mk);
  const back = new THREE.Mesh(new THREE.CircleGeometry(r * .83, 24), new THREE.MeshBasicMaterial({ color: 0x0b0c0e, side: THREE.DoubleSide })); back.position.z = .2 * L; g.add(fan, back); g.userData.fan = fan; return g;
}
function wheel(r, w) { const g = new THREE.Group(), t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 24), std(0x17181a, .85)), h = new THREE.Mesh(new THREE.CylinderGeometry(r * .5, r * .5, w * 1.04, 16), std(0xb4b8bc, .4, .6)); t.rotation.z = h.rotation.z = Math.PI / 2; g.add(t, h); g.userData.r = r; return g; }
function bar(a, b, r, mat) { const A = V3(a), B = V3(b), L = A.distanceTo(B), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 10), mat); m.position.copy(A).add(B).multiplyScalar(.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m; }
// train : p point de contact, top attache, wheels [[dx,dz]], r rayon, w largeur, fold axe et angle
function gear(root, parts, { p, top, wheels, r, w, sr = .08, fold = ['x', 90], fair }) {
  const g = new THREE.Group(), m = std(0xc9ccd0, .3, .7); g.position.set(...top); const ax = [p[0] - top[0], p[1] + r - top[1], p[2] - top[2]];
  g.add(bar([0, 0, 0], ax, sr, m), bar([0, -.05, 0], [ax[0], ax[1] * .5, ax[2]], sr * 1.5, m)); const ws = [];
  const dz = [...new Set(wheels.map(q => q[1]))]; if (dz.length > 1) g.add(bar([ax[0], ax[1], ax[2] + Math.min(...dz)], [ax[0], ax[1], ax[2] + Math.max(...dz)], sr * .8, m));
  for (const [x, z] of wheels) { const q = wheel(r, w); q.position.set(ax[0] + x, ax[1], ax[2] + z); g.add(q); ws.push(q); }
  for (const z of dz) { const X = wheels.filter(q => q[1] === z).map(q => q[0]); if (X.length > 1) g.add(bar([ax[0] + Math.min(...X), ax[1], ax[2] + z], [ax[0] + Math.max(...X), ax[1], ax[2] + z], sr * .6, m)); }
  if (fair) { const f = new THREE.Mesh(loft([[-r * 1.7, 0, .02, .02], [-r * 1.2, .02, w * 1.4, r * 1.3], [-r * .2, .03, w * 1.9, r * 1.75], [r * 1.2, .04, w * 1.4, r * 1.2], [r * 2.6, .08, .02, .05]], 20, 4), fair); f.position.set(...ax); f.position.y += r * .15; g.add(f); }
  root.add(g); parts.push({ kind: 'gear', g, fold, ws, nose: p[0] === 0 });
}
function prop(P, R, n, col, mat) {
  const g = new THREE.Group(); g.position.set(...P); const blades = new THREE.Group(), s = []; for (let i = 0; i <= 8; i++) { const t = i / 8; s.push([t * R, (.10 + .07 * Math.sin(Math.PI * Math.min(1, t * 1.1))) * R * (t > .93 ? .75 : 1), lerp(55, 18, t)]); }
  const pos = [], idx = []; s.forEach(([y, c, a]) => { const q = a * RAD; for (const e of [-.5, .5]) for (const h of [.03, -.03]) pos.push(e * c * Math.cos(q) + h * c * Math.sin(q), y, e * c * Math.sin(q) - h * c * Math.cos(q)); });
  for (let i = 0; i < 8; i++) { const a = i * 4, b = a + 4; for (const [x, y] of [[0, 2], [2, 3], [3, 1], [1, 0]]) idx.push(a + x, a + y, b + x, a + y, b + y, b + x); } const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setIndex(idx); bg.computeVertexNormals();
  const bm = std(0x26282b, .4, .3, { side: THREE.DoubleSide }); for (let i = 0; i < n; i++) { const b = new THREE.Mesh(bg, bm); b.rotation.z = i / n * Math.PI * 2; b.userData.tourne = 1; blades.add(b); }
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'); const gr = c.createRadialGradient(128, 128, 20, 128, 128, 127); gr.addColorStop(0, 'rgba(40,42,46,.34)'); gr.addColorStop(.86, 'rgba(40,42,46,.17)'); gr.addColorStop(.9, 'rgba(230,220,150,.30)'); gr.addColorStop(.96, 'rgba(230,220,150,.25)'); gr.addColorStop(1, 'rgba(230,220,150,0)'); c.fillStyle = gr; c.fillRect(0, 0, 256, 256);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 40), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  const sp = new THREE.Mesh(lathe([[-R * .42, .002], [-R * .34, R * .07], [-R * .2, R * .125], [0, R * .165], [R * .06, R * .165]]), mat); g.add(blades, disc, sp); g.userData = { blades, disc }; return g;
}

// Livrée peinte sur le fuselage : u = longueur, v = tour (0 sommet, 0.25 droite, 0.5 ventre, 0.75 gauche)
function livery(o) {
  const W = 2048, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'); c.fillStyle = o.base; c.fillRect(0, 0, W, H);
  const side = f => { for (const s of [1, -1]) { c.save(); if (s < 0) { c.translate(0, H); c.scale(1, -1); } f(s); c.restore(); } }; // y : 0 sommet -> H/2 ventre
  if (o.belly) side(() => { const g = c.createLinearGradient(0, H * o.bellyY - 6, 0, H * o.bellyY + 6); g.addColorStop(0, 'transparent'); g.addColorStop(1, o.belly); c.fillStyle = g; c.fillRect(0, H * o.bellyY - 6, W, H / 2); });
  (o.bands || []).forEach(b => side(() => { c.fillStyle = b.c; c.beginPath(); b.p.forEach(([u, v], i) => i ? c.lineTo(u * W, v * H) : c.moveTo(u * W, v * H)); c.fill(); }));
  // lignes de panneaux
  c.strokeStyle = 'rgba(0,0,0,.10)'; c.lineWidth = 1; for (const u of o.lines || [.12, .2, .31, .43, .55, .66, .78, .88]) { c.beginPath(); c.moveTo(u * W, 0); c.lineTo(u * W, H); c.stroke(); }
  if (o.win) side(() => { const w = o.win; for (let u = w.u0; u < w.u1; u += w.du) { if ((w.skip || []).some(([a, b]) => u > a && u < b)) continue; c.fillStyle = 'rgba(120,126,132,.7)'; rr(c, u * W - w.w * .72, w.v * H - w.h * .62, w.w * 1.44, w.h * 1.24, w.w * .6); c.fill(); c.fillStyle = '#12171d'; rr(c, u * W - w.w / 2, w.v * H - w.h / 2, w.w, w.h, w.w * .45); c.fill(); } });
  (o.doors || []).forEach(d => side(() => { c.strokeStyle = 'rgba(40,46,54,.75)'; c.lineWidth = 2; rr(c, d[0] * W, d[1] * H, d[2] * W, d[3] * H, 7); c.stroke(); }));
  if (o.glass) side(() => { c.fillStyle = '#0d1217'; for (const g of o.glass) { c.beginPath(); g.forEach(([u, v], i) => i ? c.lineTo(u * W, v * H) : c.moveTo(u * W, v * H)); c.closePath(); c.fill(); c.strokeStyle = 'rgba(150,156,162,.9)'; c.lineWidth = 2; c.stroke(); } });
  (o.text || []).forEach(t => { for (const s of [1, -1]) { c.save(); c.translate(t.u * W, (s > 0 ? t.v : 1 - t.v) * H); c.scale((s > 0 ? -1 : 1) * (t.sx || 1), s > 0 ? 1 : -1); if (s > 0) c.scale(1, 1); c.scale(1, s > 0 ? 1 : -1); if (s > 0) { } else { c.scale(1, -1); } c.fillStyle = t.c; c.font = `${t.w || 700} ${t.s}px "Helvetica Neue", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t.t, 0, 0); c.restore(); } });
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
const st = (x, y, z, c, t, tw = 0) => ({ p: [x, y, z], c, t, tw });

const BUILD = {
  dr400(R, P) {
    const white = std(0xf4f3ee, .35), red = std(0xb3202a, .32), glass = std(0x233038, .05, .2, { transparent: true, opacity: .32, side: THREE.DoubleSide, depthWrite: false });
    const map = livery({ base: '#f4f3ee', lines: [.17, .36], bands: [{ c: '#b3202a', p: [[0, .20], [.4, .215], [1, .19], [1, .245], [.4, .29], [0, .27]] }, { c: '#1d3557', p: [[0, .285], [.4, .305], [1, .255], [1, .27], [.4, .325], [0, .305]] }], text: [{ t: 'F-GSIM', u: .74, v: .335, s: 74, c: '#1d3557' }] });
    const f = new THREE.Mesh(loft([[-1.95, .02, .5, .5], [-1.8, .02, .86, .66, 2.4], [-1.2, .0, 1.04, .84, 2.8], [-.75, .0, 1.12, .95, 3], [0, -.02, 1.16, .98, 3.2], [.9, .02, 1.1, .92, 3], [1.7, .1, .8, .74, 2.6], [3, .24, .42, .5, 2.3], [4.6, .36, .1, .3, 2]], 40), std(0xffffff, .34, .03, { map })); R.add(f);
    const can = new THREE.Mesh(loft([[-.92, .36, .75, .1], [-.45, .48, 1.0, .62, 2.4], [.1, .55, 1.06, .86, 2.4], [.7, .54, .98, .8, 2.4], [1.35, .46, .66, .5, 2.2], [1.9, .38, .3, .2]], 32), glass); R.add(can); P.push({ kind: 'canopy', g: can });
    for (const z of [-.42, .52]) { const a = new THREE.Mesh(new THREE.TorusGeometry(.53, .022, 8, 24, Math.PI), white); a.position.set(0, .52, z); a.scale.y = z < 0 ? .6 : .8; R.add(a); P.push({ kind: 'hidein', g: a }); }
    wing(R, [st(.45, -.36, -.52, 1.71, .15, 2), st(2.75, -.33, -.52, 1.71, .15, 2), st(4.3, .06, -.22, 1.05, .13, -1.5), st(4.36, .09, -.1, .7, .1, -1.5)], [['flap', 0, .98, .75], ['ail', 1.02, 1.95, .76]], white, P, { cmat: white });
    wing(R, [st(.1, .32, 3.55, .82, .1), st(1.6, .32, 3.7, .72, .1)], [['elev', 0, 1, .28]], white, P, { cmat: red }); wing(R, [st(0, .3, 2.95, 1.6, .09), st(0, .62, 3.5, 1.05, .09), st(0, 1.42, 4.15, .55, .08)], [['rud', 1, 2, .55]], red, P, { vert: true, mirror: false, cmat: red });
    const pr = prop([0, .02, -2.02], .92, 2, 0, red); R.add(pr); P.push({ kind: 'prop', g: pr, i: 0 });
    gear(R, P, { p: [0, -1.05, -1.35], top: [0, -.35, -1.35], wheels: [[0, 0]], r: .18, w: .13, sr: .035, fair: white }); for (const s of [-1, 1]) gear(R, P, { p: [s * 1.3, -1.05, .45], top: [s * 1.3, -.4, .4], wheels: [[0, 0]], r: .2, w: .15, sr: .045, fair: white });
    const ex = bar([.28, -.42, -1.1], [.28, -.58, -.85], .035, std(0x555, .5, .8)); R.add(ex); return { lights: { l: [-4.36, .1, .2], r: [4.36, .1, .2], tail: [0, .45, 4.65], bcn: [0, 1.45, 4.4], land: [[-2.7, -.33, -.5]] } };
  },
  tbm930(R, P) {
    const white = tole(std(0xf6f7f8, .26, .05), { aile: .38, lo: [[-.70, .074], [.26, 0]], boud: [[-.79, .078, 1.2, 5.9], [5.07, .17, .3, 2.4]] }), dk = std(0x273241, .3, .2), gold = std(0xb58b3d, .3, .4);
    const map = livery({ base: '#f6f7f8', belly: '#273241', bellyY: .335, lines: [.2, .29, .42, .58, .75], bands: [{ c: '#b58b3d', p: [[0, .318], [.5, .33], [1, .2], [1, .215], [.5, .345], [0, .335]] }, { c: '#273241', p: [[.5, .345], [1, .215], [1, .5], [.5, .5]] }], win: { u0: .455, u1: .64, du: .052, v: .185, w: 46, h: 78 }, glass: [[[.318, .015], [.366, .012], [.38, .1], [.338, .13]], [[.342, .14], [.384, .112], [.428, .125], [.43, .195], [.352, .185]]], doors: [[.565, .09, .075, .25]], text: [{ t: 'F-HTBM', u: .78, v: .165, s: 58, c: '#273241' }] });
    R.add(new THREE.Mesh(loft([[-3.75, .02, .5, .52], [-3.6, .0, .72, .74], [-3.1, -.05, .92, .98, 2.2], [-2.2, -.02, 1.14, 1.2, 2.3], [-1.35, .06, 1.27, 1.34, 2.3], [-.75, .22, 1.32, 1.6, 2.3], [0, .25, 1.34, 1.64, 2.3], [1.6, .24, 1.3, 1.6, 2.3], [2.8, .3, 1.06, 1.3, 2.2], [4.6, .5, .56, .75, 2], [6.5, .66, .12, .28]], 40), tole(std(0xffffff, .25, .05, { map }), { fus: .42, tour: 4.6, suie: [-.36, .16, -2.55, 1.5] })));
    wing(R, [st(.55, -.42, -.95, 1.95, .16, 2), st(2.1, -.28, -.72, 1.72, .15, 1.5), st(5.95, .12, -.42, 1.08, .13, -1), st(6.25, .3, -.1, .75, .1, -1), st(6.42, .85, .35, .4, .09, 0)], [['flap', .05, 1.68, .72], ['ail', 1.72, 1.98, .74]], white, P, { cmat: white });
    wing(R, [st(.12, .62, 5.0, 1.2, .1), st(2.45, .66, 5.4, .72, .1)], [['elev', 0, 1, .62]], white, P); wing(R, [st(0, .7, 3.7, 2.6, .05), st(0, 1.15, 4.65, 1.7, .1), st(0, 2.85, 5.75, .85, .09)], [['rud', 1, 2, .66]], dk, P, { vert: true, mirror: false, cmat: dk });
    const pr = prop([0, .02, -3.82], 1.155, 5, 0, std(0xc9cdd1, .12, .95)); R.add(pr); P.push({ kind: 'prop', g: pr, i: 0 }); for (const s of [-1, 1]) { const e = bar([s * .42, -.18, -3.1], [s * .66, -.3, -2.55], .1, std(0x8a8078, .3, .9)); R.add(e); }
    const rad = new THREE.Mesh(new THREE.SphereGeometry(.2, 20, 12), white); rad.scale.set(1, 1, 2.2); rad.position.set(-5.2, -.02, -.5); R.add(rad);
    gear(R, P, { p: [0, -1.45, -2.4], top: [0, -.5, -2.4], wheels: [[0, 0]], r: .22, w: .15, sr: .05, fold: ['x', 95] }); for (const s of [-1, 1]) gear(R, P, { p: [s * 1.95, -1.45, .5], top: [s * 1.95, -.35, .4], wheels: [[0, 0]], r: .26, w: .19, sr: .06, fold: ['z', -92 * s] });
    return { lights: { l: [-6.4, .5, .3], r: [6.4, .5, .3], tail: [0, .7, 6.5], bcn: [0, 2.95, 6], land: [[-6.1, .2, -.2], [6.1, .2, -.2]], strobe: 1 } };
  },
  a320(R, P) { return liner(R, P, { L: 37.57, z0: -16.27, y: .45, w: 3.95, h: 4.14, base: '#f7f8f9', tail: '#17386b', accent: '#d7263d', name: 'FRANCE SIM', reg: 'F-WSIM',
    wing: [st(1.7, -.95, -5.1, 7.0, .15, 3), st(6.3, -.52, -2.35, 3.95, .125, 1.5), st(16.6, .52, 3.0, 1.62, .11, -1.5), st(17.1, .75, 3.35, 1.4, .1, -1), st(17.55, 1.6, 4.0, 1.0, .09, 0), st(17.9, 2.95, 4.85, .5, .08, 0)], flaps: [['flap', .06, .96, .74], ['flap', 1.02, 1.62, .74], ['ail', 1.7, 1.98, .74]],
    ht: [st(.5, 1.15, 15.4, 3.9, .11), st(6.2, 1.75, 19.1, 1.35, .1)], vt: [st(0, 1.8, 12.4, 7.2, .06), st(0, 2.7, 14.1, 5.9, .11), st(0, 8.35, 18.9, 2.05, .1)], eng: [5.75, -1.62, -6.4, 1.12, 4.4], nose: [-11.2, -3.35, .38, .22, .25], main: [3.79, 1.44, .57, .4, [[-.46, 0], [.46, 0]]], win: { u0: .175, u1: .865, du: .0142, v: .212, w: 11, h: 21 }, doors: [[.133, .155, .022, .13], [.835, .155, .02, .13], [.425, .175, .013, .09], [.45, .175, .013, .09]] }); },
  a350(R, P) { return liner(R, P, { L: 66.8, z0: -30.65, y: .5, w: 5.96, h: 6.09, base: '#fafbfb', tail: '#0b2f52', accent: '#2a9d8f', name: 'FRANCE SIM', reg: 'F-WXWB', mask: true, curl: true,
    wing: [st(2.4, -1.5, -10.8, 13.8, .14, 3), st(10.6, -.6, -4.7, 7.6, .115, 1.5), st(28.5, 1.25, 8.0, 2.9, .1, -1.5), st(30.4, 1.75, 9.6, 2.2, .095, -1), st(31.7, 2.8, 11.2, 1.5, .09, 0), st(32.3, 4.3, 12.9, .6, .08, 0)], flaps: [['flap', .06, .97, .76], ['flap', 1.02, 1.6, .76], ['ail', 1.66, 1.97, .76]],
    ht: [st(.8, 1.4, 27.0, 6.3, .1), st(9.4, 2.3, 32.4, 2.2, .09)], vt: [st(0, 2.6, 21.5, 11.8, .05), st(0, 3.7, 24.3, 9.4, .1), st(0, 12.0, 31.6, 3.5, .09)], eng: [10.5, -2.35, -11.4, 1.72, 7.2], nose: [-26.07, -5.1, .52, .38, .34], main: [5.3, 2.6, .7, .53, [[-.87, -1.02], [.87, -1.02], [-.87, 1.02], [.87, 1.02]]], win: { u0: .125, u1: .85, du: .0095, v: .205, w: 9, h: 15 }, doors: [[.1, .15, .017, .12], [.29, .15, .017, .12], [.6, .15, .017, .12], [.83, .15, .017, .12]] }); },
  falcon8x(R, P) {
    const white = std(0xf5f6f7, .2, .05), al = tole(std(0xc6cace, .26, .6), { aile: .55, lo: [[-2.91, .589], [-.69, .457]] }), dk = std(0x1c2836, .25, .2);
    const map = livery({ base: '#f5f6f7', belly: '#c9ced4', bellyY: .36, bands: [{ c: '#1c2836', p: [[0, .3], [.45, .318], [1, .24], [1, .252], [.45, .333], [0, .312]] }, { c: '#a3803c', p: [[0, .316], [.45, .339], [1, .256], [1, .262], [.45, .347], [0, .322]] }], win: { u0: .215, u1: .60, du: .0268, v: .2, w: 26, h: 36 }, glass: [[[.083, .008], [.112, .006], [.122, .085], [.094, .112]], [[.097, .118], [.126, .092], [.146, .1], [.146, .155], [.106, .158]], [[.15, .103], [.167, .118], [.165, .155], [.15, .155]]], doors: [[.18, .115, .026, .2]], text: [{ t: 'F-HFLX', u: .70, v: .17, s: 40, c: '#1c2836' }] });
    R.add(new THREE.Mesh(loft([[-13.0, -.38, .06, .06], [-12.75, -.35, .5, .5], [-12.1, -.24, 1.12, 1.15], [-11.1, -.06, 1.72, 1.74], [-10, .14, 2.2, 2.26], [-8.8, .25, 2.46, 2.5], [-6, .25, 2.5, 2.5], [0, .25, 2.5, 2.5], [4.2, .26, 2.42, 2.45], [6.8, .45, 1.95, 2.05], [9, .82, 1.2, 1.3], [10.6, 1.05, .75, .85]], 40), tole(std(0xffffff, .22, .04, { map }), { fus: .5, tour: 7.85 })));
    wing(R, [st(1.0, -.72, -3.9, 6.3, .13, 2), st(4.3, -.5, -.9, 3.5, .11, 1), st(12.3, .25, 4.15, 1.25, .1, -1.5), st(12.75, .55, 4.75, .95, .09), st(13.1, 1.75, 5.9, .42, .08)], [['flap', .1, .97, .74], ['flap', 1.02, 1.6, .74], ['ail', 1.66, 1.96, .74]], al, P, { cmat: al });
    wing(R, [st(.1, 3.1, 8.6, 2.7, .09), st(4.4, 2.75, 11.1, 1.0, .09)], [['elev', .05, 1, .7]], white, P); wing(R, [st(0, 1.2, 5.6, 5.0, .06), st(0, 2.0, 6.6, 4.2, .1), st(0, 5.35, 9.9, 2.1, .1)], [['rud', 1.05, 2, .72]], dk, P, { vert: true, mirror: false, cmat: dk });
    for (const s of [-1, 1]) { const n = nacelle([s * 1.98, .78, 4.7], .6, 3.3, 0xf5f6f7); R.add(n); P.push({ kind: 'fan', g: n.userData.fan, i: s < 0 ? 0 : 2 }); const py = new THREE.Mesh(new THREE.BoxGeometry(.9, .16, 1.9), white); py.position.set(s * 1.25, .72, 6.1); R.add(py); }
    R.add(new THREE.Mesh(loft([[4.4, 1.98, .9, .72], [4.8, 1.98, .98, .82], [6.2, 1.9, .98, .92], [8, 1.55, .98, 1.0], [10.4, 1.38, .82, .82]], 28), white)); const s1 = new THREE.Mesh(new THREE.CircleGeometry(.36, 24), new THREE.MeshBasicMaterial({ color: 0x07090b, side: THREE.DoubleSide })); s1.position.set(0, 1.98, 4.38); R.add(s1); R.add(new THREE.Mesh(lathe([[10.2, .42], [11.2, .34], [11.21, .28]]).translate(0, 1.36, 0), std(0x8a8480, .3, .85, { side: THREE.DoubleSide })));
    gear(R, P, { p: [0, -2.35, -9.6], top: [0, -.8, -9.6], wheels: [[-.17, 0], [.17, 0]], r: .24, w: .16, sr: .06, fold: ['x', 95] }); for (const s of [-1, 1]) gear(R, P, { p: [s * 2.1, -2.35, 1.25], top: [s * 2.15, -.65, 1.15], wheels: [[-.2, 0], [.2, 0]], r: .37, w: .24, sr: .09, fold: ['z', -88 * s] });
    return { lights: { l: [-13.05, .9, 5.4], r: [13.05, .9, 5.4], tail: [0, 1.4, 11.2], bcn: [0, 1.52, -3], land: [[-1.3, -.7, -3.4], [1.3, -.7, -3.4]], strobe: 1 } };
  },
  rafale(R, P) {
    const gy = std(0x7d868e, .55, .15), g2 = std(0x6d767e, .55, .15), nz = std(0x3c3a39, .35, .85, { side: THREE.DoubleSide }), glass = std(0x3a3324, .04, .4, { transparent: true, opacity: .42, side: THREE.DoubleSide, depthWrite: false });
    const map = livery({ base: '#7d868e', belly: '#8d969d', bellyY: .33, lines: [.11, .19, .33, .42, .56, .7, .82], glass: [], text: [{ t: '113-SI', u: .24, v: .24, s: 34, c: '#4c545b' }] });
    R.add(new THREE.Mesh(loft([[-8.0, -.12, .04, .04], [-7.2, -.1, .5, .46], [-6.2, -.04, .86, .84], [-5.0, .06, 1.08, 1.14], [-3.6, .1, 1.18, 1.4], [-2, .12, 1.7, 1.5, 2.6], [0, .08, 2.3, 1.45, 3], [3, .05, 2.45, 1.4, 3], [5.6, .05, 2.2, 1.25, 2.8], [6.6, .05, 2.0, 1.05, 2.6]], 40), std(0xffffff, .55, .12, { map })));
    for (const s of [-1, 1]) { const i = new THREE.Mesh(loft([[-3.5, -.42, .72, .78, 2.4], [-3.2, -.42, .82, .86, 2.5], [-1.5, -.36, .98, .95, 2.8], [1.5, -.2, 1.0, 1.05, 3], [4, -.08, .9, 1.0, 3]], 24), g2); i.position.x = s * .86; R.add(i); const h = new THREE.Mesh(new THREE.CircleGeometry(.34, 20), new THREE.MeshBasicMaterial({ color: 0x08090a, side: THREE.DoubleSide })); h.position.set(s * .86, -.42, -3.505); R.add(h);
      const e = new THREE.Mesh(lathe([[6.3, .54], [6.9, .5], [7.6, .4], [7.61, .34], [6.4, .42]]).translate(s * .56, .02, 0), nz); R.add(e); const ab = new THREE.Mesh(lathe([[7.3, .33], [8.2, .3], [9.6, .16], [10.8, .02]]).translate(s * .56, .02, 0), new THREE.MeshBasicMaterial({ color: 0xff9a4a, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false })); R.add(ab); P.push({ kind: 'ab', g: ab }); }
    wing(R, [st(1.1, -.02, -1.9, 7.6, .045), st(1.9, -.03, -.6, 6.3, .045), st(5.2, -.1, 3.4, 2.0, .04)], [['elevon', .1, .95, .87], ['elevon2', 1.05, 1.95, .8]], gy, P, { cmat: g2 }); for (const s of [-1, 1]) { const t = bar([s * 5.28, -.1, 2.7], [s * 5.28, -.1, 6.1], .07, g2); R.add(t); }
    wing(R, [st(.55, .42, -4.35, 1.75, .05), st(2.3, .5, -2.95, .55, .05)], [['canard', 0, 1, .02]], gy, P); wing(R, [st(0, .7, 1.9, 5.0, .05), st(0, 1.2, 2.9, 4.0, .055), st(0, 3.55, 5.6, 1.35, .05)], [['rud', 1.05, 1.85, .76]], gy, P, { vert: true, mirror: false, cmat: g2 });
    const can = new THREE.Mesh(loft([[-5.55, .5, .3, .1], [-5.0, .62, .66, .5], [-4.2, .74, .82, .92], [-3.3, .78, .78, .86], [-2.3, .74, .4, .4], [-1.7, .72, .1, .1]], 28), glass); R.add(can); P.push({ kind: 'canopy', g: can }); const sp = new THREE.Mesh(loft([[-2.7, .72, .3, .2], [-1.8, .8, .62, .62], [0, .74, .55, .55], [2.2, .6, .2, .3]], 20), gy); R.add(sp);
    const pb = bar([.32, .52, -5.9], [.36, .72, -6.9], .04, g2); R.add(pb, bar([.3, .3, -5.6], [.32, .52, -5.9], .05, g2));
    gear(R, P, { p: [0, -1.75, -4.6], top: [0, -.45, -4.6], wheels: [[-.14, 0], [.14, 0]], r: .24, w: .15, sr: .06, fold: ['x', -95] }); for (const s of [-1, 1]) gear(R, P, { p: [s * 1.35, -1.75, .95], top: [s * 1.05, -.5, .85], wheels: [[0, 0]], r: .36, w: .24, sr: .09, fold: ['x', -95] });
    return { lights: { l: [-5.3, -.1, 3.6], r: [5.3, -.1, 3.6], tail: [0, 3.5, 6.9], bcn: [0, 1.15, -.6], land: [[0, -.9, -4.7]], strobe: 1 } };
  },
};
function liner(R, P, o) {
  const white = std(0xf3f5f6, .26, .05), al = std(0xb9bfc5, .3, .55), tl = std(o.tail, .28, .1), z = o.z0, L = o.L, y = o.y, w = o.w, h = o.h, k = w / 3.95;
  const map = livery({ base: o.base, belly: '#cdd3d8', bellyY: .375, bands: [{ c: o.tail, p: [[.80, 0], [1, 0], [1, .5], [.93, .5]] }, { c: o.accent, p: [[.785, 0], [.80, 0], [.93, .5], [.915, .5]] }], win: { ...o.win, skip: (o.doors || []).map(d => [d[0] - .004, d[0] + d[2] + .004]) }, doors: o.doors, lines: [.09, .19, .3, .41, .55, .66, .77, .87],
    glass: o.mask ? [[[.036, .0], [.05, .0], [.061, .09], [.076, .16], [.072, .185], [.05, .165], [.041, .1]]] : [[[.047, .006], [.064, .006], [.07, .075], [.055, .09]], [[.057, .097], [.072, .082], [.082, .115], [.078, .15], [.061, .135]], [[.085, .118], [.094, .135], [.091, .16], [.081, .154]]],
    text: [{ t: o.name, u: .29, v: .125, s: 74, c: o.tail, w: 800, sx: .55 }, { t: o.reg, u: .765, v: .275, s: 34, c: '#555f69', sx: .55 }] });
  const nl = [[0, -.62, .02, .02], [.006, -.60, .26, .26], [.02, -.52, .50, .50], [.042, -.38, .71, .72], [.07, -.2, .87, .88], [.105, -.06, .97, .97], [.14, 0, 1, 1], [.4, 0, 1, 1], [.66, 0, 1, 1], [.74, .06, .97, .95], [.82, .28, .80, .76], [.9, .62, .52, .49], [.96, .84, .28, .28], [1, .97, .1, .12]];
  const f = new THREE.Mesh(loft(nl.map(a => [z + a[0] * L, y + a[1] * h * .33, a[2] * w, a[3] * h]), 44), std(0xffffff, .25, .04, { map })); R.add(f);
  const wr = o.wing[0], bf = new THREE.Mesh(loft([[wr.p[2] - 2 * k, y - h * .34, w * .4, h * .25], [wr.p[2] + .5 * k, y - h * .36, w * 1.02, h * .42, 2.6], [wr.p[2] + wr.c, y - h * .36, w * 1.04, h * .44, 2.6], [wr.p[2] + wr.c + 4 * k, y - h * .3, w * .4, h * .3]], 28), white); R.add(bf);
  wing(R, o.wing, o.flaps, al, P, { cmat: al }); wing(R, o.ht, [['elev', .06, 1, .7]], white, P); wing(R, o.vt, [['rud', 1.02, 2, .7]], tl, P, { vert: true, mirror: false, cmat: tl });
  const [ex, ey, ez, er, el] = o.eng; for (const s of [-1, 1]) { const n = nacelle([s * ex, ey, ez], er, el, new THREE.Color(o.tail)); R.add(n); P.push({ kind: 'fan', g: n.userData.fan, i: s < 0 ? 0 : 1 });
    const py = new THREE.Mesh(loft([[ez + el * .18, ey + er * 1.0, .1, .1], [ez + el * .5, ey + er * 1.12, .4 * k, .5 * k], [ez + el * 1.1, ey + er * .95, .36 * k, .8 * k], [ez + el * 1.5, ey + er * 1.0, .1, .2]], 12), white); py.position.x = s * ex; R.add(py);
    for (const u of [.45, 1.25, 1.5]) { const i = Math.floor(u), q = mix(o.wing[i], o.wing[i + 1], u - i), t = new THREE.Mesh(loft([[q.p[2] + q.c * .5, q.p[1] - .1 * k, .05, .05], [q.p[2] + q.c * .8, q.p[1] - .34 * k, .32 * k, .42 * k], [q.p[2] + q.c * 1.22, q.p[1] - .3 * k, .04, .04]], 12), al); t.position.x = s * q.p[0]; R.add(t); } }
  const [nz, gy, nr, nx, nw] = o.nose; gear(R, P, { p: [0, gy, nz], top: [0, y - h * .4, nz], wheels: [[-nx, 0], [nx, 0]], r: nr, w: nw, sr: .1 * k, fold: ['x', 95] }); const m = o.main; for (const s of [-1, 1]) gear(R, P, { p: [s * m[0], gy, m[1]], top: [s * m[0], -.95 * k, m[1]], wheels: m[4], r: m[2], w: m[3], sr: .16 * k, fold: ['z', -88 * s] });
  const t = o.wing[o.wing.length - 1], t2 = o.wing[2]; return { lights: { l: [-t2.p[0] - .3 * k, t2.p[1] + .1, t2.p[2]], r: [t2.p[0] + .3 * k, t2.p[1] + .1, t2.p[2]], tail: [0, y + h * .32, z + L], bcn: [0, y + h * .51, -1], land: [[-w * .6, -.8 * k, wr.p[2] + .3], [w * .6, -.8 * k, wr.p[2] + .3]], strobe: 1, logo: 1 } };
}

const glowTex = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.2, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };

export class AircraftModel {
  constructor(spec) {
    this.s = spec; this.root = new THREE.Group(); this.parts = []; this.info = BUILD[proche(spec.id)](this.root, this.parts); this.spin = [0, 0, 0]; this.roll = 0;
    const T = glowTex(), L = this.info.lights, k = Math.max(.5, spec.b / 30); this.L = {}; const add = (n, p, c, s) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: T, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.position.set(...p); m.scale.setScalar(s * k); this.root.add(m); (this.L[n] = this.L[n] || []).push(m); };
    add('nav', L.l, 0xff2a1a, 1.1); add('nav', L.r, 0x1cff5a, 1.1); add('nav', L.tail, 0xffffff, .9); add('bcn', L.bcn, 0xff2010, 1.8); L.land.forEach(p => add('land', p, 0xfff4dc, 2.6)); if (L.strobe) { add('str', L.l, 0xffffff, 3); add('str', L.r, 0xffffff, 3); }
    this.root.traverse(o => { if (o.isMesh && !o.material.transparent) { o.castShadow = o.receiveShadow = true; } });
    // silhouette pour l'ombre au sol
    this.size = Math.max(spec.b, spec.L) * 1.15;
  }
  update(f, dt, t, night) {
    const S = f.sf, fl = f.flapPos / Math.max(1, f.s.flaps.length - 1), id = f.s.id, q = new THREE.Quaternion(), maxF = { dr400: 60, tbm930: 34, a320: 38, a350: 36, falcon8x: 40, rafale: 0 }[proche(f.s.id)] * RAD;
    for (const p of this.parts) switch (p.kind) {
      case 'flap': p.g.quaternion.setFromAxisAngle(p.ax, maxF * (f.s.fam === 'dr400' ? (f.flapPos < 1 ? f.flapPos * .25 : lerp(.25, 1, f.flapPos - 1)) : fl)); break;
      case 'ail': p.g.quaternion.setFromAxisAngle(p.ax, -S.a * p.sg * 22 * RAD + (id === 'a320' || id === 'a350' ? 5 * RAD * Math.min(1, fl * 3) : 0)); break;
      case 'elev': p.g.quaternion.setFromAxisAngle(p.ax, -S.e * 24 * RAD); break;
      case 'elevon': case 'elevon2': p.g.quaternion.setFromAxisAngle(p.ax, (-S.e * 16 - S.a * p.sg * 16) * RAD); break;
      case 'canard': p.g.quaternion.setFromAxisAngle(p.ax, (S.e * 18 - (f.onGround && f.spoilPos > .5 ? 50 : 0) - clamp(f.d.alpha || 0, 0, 20) * .6) * RAD); break;
      case 'rud': p.g.quaternion.setFromAxisAngle(p.ax, S.r * 26 * RAD); break;
      case 'gear': { const k = 1 - f.gearPos; p.g.visible = f.gearPos > .02; const a = p.fold[1] * RAD * smooth(.05, .95, k); p.g.rotation.set(p.fold[0] === 'x' ? a : 0, p.nose && k === 0 ? -clamp(f.in.yaw, -1, 1) * .5 * (1 - smooth(4, 45, f.d.gs)) : 0, p.fold[0] === 'z' ? a : 0); if (f.wheels) for (const w of p.ws) w.rotation.x -= f.d.gs / w.userData.r * dt; break; }
      case 'fan': p.g.rotation.z += (.6 + f.eng[p.i].n * 40) * dt * (f.eng[p.i].on ? 1 : Math.max(f.eng[p.i].r ** 2, Math.min(.1, f.d.tas / 800))); break;
      case 'prop': { const e = f.eng[p.i], w = e.on && f.fuel > 0 ? 70 + e.n * 200 : Math.max(70 * e.r ** 2, Math.min(60, f.d.tas * .8)); p.g.userData.blades.rotation.z += Math.min(w, 26) * dt; const fast = w > 60, D = p.g.userData.disc; D.visible = fast; D.material.color.setScalar(lerp(1, .1, night || 0)); D.material.opacity = this.dedans ? .5 : 1; p.g.userData.blades.children.forEach(b => { b.visible = !fast || w < 90; }); break; }
      case 'ab': p.g.visible = f.ab > .05 && f.eng[0].n > .8; p.g.scale.set(1, 1, .8 + Math.random() * .25); p.g.position.z = 7.3 * (1 - p.g.scale.z); break;
    }
    const L = this.L, on = 1; for (const m of L.nav) m.material.opacity = lerp(.35, 1, night) * on; for (const m of L.bcn) m.material.opacity = (t % 1.1) < .09 ? 1 : 0; for (const m of L.str || []) m.material.opacity = (t % 1.25) < .05 || (t % 1.25 > .12 && t % 1.25 < .16) ? 1 : 0; for (const m of L.land) m.material.opacity = f.gearPos > .9 ? lerp(.35, 1, night) : 0;
  }
  inside(v) { this.dedans = v; for (const p of this.parts) if (p.kind === 'canopy' || p.kind === 'hidein') p.g.visible = !v; }
}
