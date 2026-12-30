// Interrupteurs et boutons rotatifs des modèles FlightGear : la pièce suit l'état de la commande.
// Ces pièces sont fondues dans de grands blocs fixes. On retrouve leurs sommets autour d'un point connu, puis on les tourne
// sur place, seulement quand la commande change : aucun objet de plus à dessiner, rien à calculer le reste du temps.
import { RAD } from './geo.js';
import { PLANES } from './planes.js';

const PIED = [0, .976, .22], PLAF = [0, -.936, .352], FCU = [0, .28, .96], FCU5 = [0, .208, .978], ON2 = e => e.on || e.dem, mol = (k, c, o, x) => ({ c, o, x, a: (f, S) => -11.25 * ((S.ap.crans || {})[k] || 0) });
export const ECHELLES = id => PLANES[id] && PLANES[id].ligne && id !== 'rafale' ? [10, 20, 40, 80, 160, 320] : [5, 10, 20, 40, 80];
const rang = v => { const L = ECHELLES('a320'), i = L.findIndex(x => x >= v); return i < 0 ? 5 : i; };
// c : centres des pièces (mètres, repère du modèle) ; z : milieu de la zone fouillée, sinon le premier centre ; o : un point de l'axe ; x : axe vers le pilote ; a : angle en degrés, positif vers la gauche
const M = {
  a320: [
    { c: [[-.0249, .6084, -16.5073], [-.0249, .6087, -16.5222]], o: [0, .60412, -16.49079], x: [1, 0, 0], a: f => ON2(f.eng[0]) ? 56 : 112 },
    { c: [[.0246, .6198, -16.4986], [.0246, .6327, -16.5045]], o: [0, .60412, -16.49079], x: [1, 0, 0], a: f => ON2(f.eng[1]) ? 0 : 56 },
    { c: [[.0002, .5992, -16.4612], [.0019, .6073, -16.4583], [-.005, .6092, -16.4635]], o: [.0002, .5992, -16.4612], x: PIED, a: f => f.sys && f.sys.sw.mode ? -92 : -50 },
    ...[[-.2813, 1.7884, -16.1921], [-.2365, 1.7936, -16.1941], [-.1903, 1.7989, -16.1962]].map(o => ({ c: [o, [o[0] + .0016, o[1] - .0078, o[2] + .0015], [o[0] - .0021, o[1] - .0067, o[2] + .0083]], o, x: PLAF, a: f => !f.sys || f.sys.sw.irs ? -28 : 27 })),
    { c: [[-.1009, 1.6344, -16.6011]], o: [0, 1.6411, -16.6095], x: [1, 0, 0], a: f => !f.sys || f.sys.sw.balise ? 0 : 50 },
    mol('spd', [[-.0901, 1.2072, -16.8428], [-.0901, 1.2109, -16.8305], [-.0901, 1.2073, -16.8417]], [-.0901, 1.2072, -16.8428], FCU),
    mol('hdg', [[-.0491, 1.2072, -16.8428], [-.049, 1.2098, -16.8339], [-.0492, 1.2073, -16.8417]], [-.0491, 1.2072, -16.8428], FCU),
    mol('alt', [[.0444, 1.2079, -16.8402], [.0444, 1.2096, -16.8341], [.0444, 1.2087, -16.8368]], [.0444, 1.2079, -16.8402], FCU),
    mol('vs', [[.0958, 1.2072, -16.8428], [.0958, 1.2109, -16.8305], [.0959, 1.2073, -16.8417]], [.0958, 1.2072, -16.8428], FCU),
    { c: [[-.1545, 1.2067, -16.8369], [-.1547, 1.2073, -16.8417]], o: [-.1546, 1.2073, -16.8417], x: FCU, a: (f, S) => -45 * rang(S.ndRange) },
  ],
  a350: [
    ...[-.0544, .0524].map((x, i) => ({ c: [[x, 2.2493, -29.8998], [i ? .0522 : -.0542, 2.2256, -29.9023]], z: [x, 2.228, -29.9], o: [0, 2.204, -29.9], x: [1, 0, 0], a: f => ON2(f.eng[i]) ? -10 : 16 })),
    { c: [[0, 2.2219, -29.8899]], o: [0, 2.2219, -29.8899], x: PIED, a: f => f.sys && f.sys.sw.mode ? -55 : 0 },
    mol('spd', [[-.0931, 2.8351, -30.2403], [-.0931, 2.8392, -30.2294]], [-.0931, 2.8365, -30.2422], FCU5),
    mol('hdg', [[-.0439, 2.8351, -30.2403]], [-.0439, 2.8367, -30.2413], FCU5),
    mol('alt', [[.0449, 2.8392, -30.2313], [.0449, 2.8386, -30.2352]], [.0449, 2.8384, -30.2352], FCU5),
    mol('vs', [[.0943, 2.8351, -30.2403]], [.0943, 2.8367, -30.2415], FCU5),
    { c: [[-.158, 2.816, -30.2421], [-.158, 2.8183, -30.2368]], o: [-.158, 2.817, -30.2429], x: FCU5, a: (f, S) => -36 * rang(S.ndRange) },
  ],
};

const B = .034; // demi-côté de la zone fouillée autour d'une commande
function cherche(L, blocs) { // sommets de chaque pièce, avec leur place et leur normale d'origine
  const R = L.map(() => []);
  blocs.forEach(({ p, g }, n) => {
    const ok = L.map(d => d.o.every((v, k) => k === 0 && d.x[0] === 1 || v > p.lo[k] - B && v < p.lo[k] + p.sz[k] + B)); if (!ok.includes(true)) return;
    const P = g.attributes.position.data.array, N = g.attributes.normal.data.array, I = g.index.array, nv = P.length / 4, m = new Uint16Array(nv), s = p.sz.map(v => v / 65535), C = L.map(d => [0, 1, 2].map(k => (d.z || d.c[0])[k])); let un = 0;
    for (let i = 0, j = 0; i < nv; i++, j += 4) { const x = P[j] * s[0] + p.lo[0], y = P[j + 1] * s[1] + p.lo[1], z = P[j + 2] * s[2] + p.lo[2]; for (let k = 0; k < C.length; k++) if (ok[k] && Math.abs(x - C[k][0]) < B && Math.abs(y - C[k][1]) < B && Math.abs(z - C[k][2]) < B) { m[i] |= 1 << k; un = 1; } }
    if (!un) return; const T = L.map(() => []); for (let i = 0; i < I.length; i += 3) { const q = m[I[i]] & m[I[i + 1]] & m[I[i + 2]]; if (q) for (let k = 0; k < C.length; k++) if (q >> k & 1) T[k].push(I[i], I[i + 1], I[i + 2]); }
    T.forEach((t, k) => {
      const pere = new Map(), v = i => { const j = i * 4; return P[j] + P[j + 1] * 65536 + P[j + 2] * 4294967296; }, r = a => { let b; while ((b = pere.get(a)) !== a) { pere.set(a, pere.get(b)); a = b; } return a; };
      for (const i of t) { const c = v(i); if (!pere.has(c)) pere.set(c, c); } for (let i = 0; i < t.length; i += 3) { const a = r(v(t[i])); pere.set(r(v(t[i + 1])), a); pere.set(r(v(t[i + 2])), r(a)); }
      const G = new Map(); for (const i of new Set(t)) { const c = r(v(i)); if (!G.has(c)) G.set(c, []); G.get(c).push(i); }
      for (const V of G.values()) {
        const c = [0, 1, 2].map(q => { let a = 1e9, b = -1; for (const i of V) { const u = P[i * 4 + q]; if (u < a) a = u; if (u > b) b = u; } return (a + b) / 2 * s[q] + p.lo[q]; }); if (!L[k].c.some(u => Math.hypot(u[0] - c[0], u[1] - c[1], u[2] - c[2]) < .0009)) continue;
        V.sort((a, b) => a - b); const e = { n, i: Uint32Array.from(V), p: new Float32Array(V.length * 3), nm: new Float32Array(V.length * 3), z: [] }; V.forEach((i, j) => { for (let q = 0; q < 3; q++) { e.p[j * 3 + q] = P[i * 4 + q] * s[q] + p.lo[q]; e.nm[j * 3 + q] = N[i * 4 + q]; } const u = e.z[e.z.length - 1]; if (u && i - u[1] < 80) u[1] = i; else e.z.push([i, i]); }); R[k].push(e);
      }
    });
  });
  return R;
}

export class Manettes {
  constructor(id, D, blocs) { this.L = M[id]; this.b = blocs; this.R = D.man || (D.man = cherche(this.L, blocs)); this.v = this.L.map(() => null); }
  update(f, S, dt) {
    for (let k = 0; k < this.L.length; k++) { const a = this.L[k].a(f, S), v = this.v[k]; if (a === v) continue; const d = a - v; this.tourne(k, this.v[k] = v === null || Math.abs(d) < dt * 420 ? a : v + Math.sign(d) * Math.max(dt * 420, Math.abs(d) * dt * 4)); }
  }
  tourne(k, deg) {
    const { o, x } = this.L[k], c = Math.cos(deg * RAD), s = Math.sin(deg * RAD), h = 1 - c, [a, b, e] = x, m = [a * a * h + c, a * b * h - e * s, a * e * h + b * s, a * b * h + e * s, b * b * h + c, b * e * h - a * s, a * e * h - b * s, b * e * h + a * s, e * e * h + c];
    for (const q of this.R[k]) {
      const { p, g } = this.b[q.n], P = g.attributes.position.data, N = g.attributes.normal.data;
      q.i.forEach((i, j) => { j *= 3; const X = q.p[j] - o[0], Y = q.p[j + 1] - o[1], Z = q.p[j + 2] - o[2], u = q.nm[j], v = q.nm[j + 1], w = q.nm[j + 2]; for (let r = 0; r < 3; r++) { const l = r * 3; P.array[i * 4 + r] = Math.max(0, Math.min(65535, Math.round((m[l] * X + m[l + 1] * Y + m[l + 2] * Z + o[r] - p.lo[r]) / p.sz[r] * 65535))); N.array[i * 4 + r] = Math.round(m[l] * u + m[l + 1] * v + m[l + 2] * w); } });
      for (const D of [P, N]) { for (const [d, l] of q.z) D.addUpdateRange(d * 4, (l - d + 1) * 4); D.needsUpdate = true; }
    }
  }
}
export const manettes = (id, D, blocs) => M[id] ? new Manettes(id, D, blocs) : null;
