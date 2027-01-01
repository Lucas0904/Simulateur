// Départs (SID) et arrivées (STAR) publiés par le SIA. Données : data/procedures.json, faites par tools/procedures.py.
import { NM, between, lonToX, latToY, wrap180 } from './geo.js';
const D = (a, b) => between(a.x, a.y, b.x, b.y).d / NM;
export class Procedures {
  constructor(d) { this.d = d.ad; this.cycle = d.cycle; this.c = new Map(); }
  date() { const [a, m, j] = this.cycle.split('-'); return `${+j} ${['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][m - 1]} ${a}`; }
  // procédures d'une piste : { n : nom, instr : sur instruction du contrôle, cat, l : longueur en NM, pts : points prêts pour le plan de vol }
  liste(id, g, rw) {
    const k = id + g + rw; if (this.c.has(k)) return this.c.get(k); const q = this.d[id], R = []; if (q) for (const [n, r, i, c, L] of q[g]) { if (r && !r.split(' ').includes(rw)) continue; const pts = [];
      for (const [w, a0, a1, v, fo, tv] of L) { const c = q.p[w], l = pts[pts.length - 1]; if (!c) continue; const p = { id: w, x: lonToX(c[1]), y: latToY(c[0]), k: 'P', er: 1, fixe: 1, [g === 'sid' ? 'sd' : 'st']: n, ...(a0 ? { a0 } : {}), ...(a1 ? { a1 } : {}), ...(v ? { v } : {}) }; if (l && l.id === w) { Object.assign(l, p); continue; } pts.push(p); }
      if (!pts.length) continue; let l = 0; for (let j = 1; j < pts.length; j++) l += D(pts[j - 1], pts[j]); R.push({ n, instr: i, cat: c, l, pts }); }
    this.c.set(k, R); return R;
  }
  possibles(id, g, rw, s) { const jet = s.mmo > .6, L = this.liste(id, g, rw).filter(p => !(p.cat === 'J' && !jet) && !(p.cat === 'H' && jet)), N = L.filter(p => !p.instr); return N.length ? N : L; }
  // meilleur départ de la piste rw de A vers B. vers : point de sortie voulu par le contrôle
  sid(A, rw, B, s, vers, nom) {
    const L = this.possibles(A.id, 'sid', rw, s), T = D(A, B); if (nom) return L.find(p => p.n === nom) || null; let b = null, m = Math.max(T * 1.45 + 15, T + 30); for (const p of L) { const e = p.pts[p.pts.length - 1]; if (!/^[A-Z]{2,5}$/.test(e.id) || D(A, e) < 8) continue; let c = D(A, p.pts[0]) + p.l + D(e, B); if (D(e, B) > T - 3) c += 60; if (vers) c -= e.id === vers.id ? 400 : 0; if (c < m) { m = c; b = p; } } return b;
  }
  // meilleure arrivée vers la piste rw de B, en venant de A
  star(B, rw, A, s, vers, nom) {
    const L = this.possibles(B.id, 'star', rw, s), T = D(A, B); if (nom) return L.find(p => p.n === nom) || null; let b = null, m = Math.max(T * 1.45 + 15, T + 30); for (const p of L) { const e = p.pts[0], f = p.pts[p.pts.length - 1]; if (D(e, B) > T - 5) continue; const q = p.pts[1], v = q ? Math.abs(wrap180(between(e.x, e.y, q.x, q.y).brg - between(A.x, A.y, e.x, e.y).brg)) : 0; let c = D(A, e) + p.l + D(f, B) + (v > 100 ? 25 : 0); if (vers) c -= f.id === vers.id ? 400 : 0; if (c < m) { m = c; b = p; } } return b;
  }
}
export const contrainte = p => { const n = v => v >= 6000 && v % 1000 === 0 ? 'FL ' + String(v / 100).padStart(3, '0') : v.toLocaleString('fr-FR') + ' ft', T = []; if (p.a0 && p.a0 === p.a1) T.push('à ' + n(p.a0)); else { if (p.a0) T.push('au moins ' + n(p.a0)); if (p.a1) T.push('au plus ' + n(p.a1)); } if (p.v) T.push(p.v + ' kt maximum'); return T.join(', '); };
