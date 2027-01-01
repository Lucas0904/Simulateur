// Classement automatique du défi : chaque joueur admis envoie son meilleur score et lit ceux des autres (Firestore, droits dans firestore.rules).
// Tant que les règles ne sont pas en place, ou sans réseau, tout se tait et js/defi.js garde l'échange par message.
import { CFG } from './acces-config.js';
import { Session, W, norme } from './acces-api.js';

const lit = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
export class Classement {
  constructor(d) { this.d = d; this.ok = false; this.nom = ''; this.t = 0; }
  // le code du joueur, sinon le compte administrateur, qui entre sans code
  qui() {
    if (!CFG.actif || !CFG.projet || location.protocol !== 'https:' && !CFG.emu) return null; const g = lit('acces-code'), m = lit('acces-moi'), a = lit('acces-admin');
    return g && g.c && m ? { k: 'acces-moi', uid: m.uid, c: g.c, p: g.p } : a ? { k: 'acces-admin', uid: a.uid, p: String(this.d.a.online && this.d.a.online.me || 'Administrateur').slice(0, 24) } : null;
  }
  async va(vite) {
    if (this.cours) { if (vite) this.encore = 1; return; } const q = this.qui(); if (!q || !vite && Date.now() - this.t < 6e4) return; this.t = Date.now(); this.cours = 1;
    try { await this.echange(q); this.ok = true; } catch (e) { if (e.code === 403) { this.ok = false; localStorage.removeItem('defi-membre'); } } // panne passagère : on garde l'état
    this.cours = 0; const e = document.getElementById('dfl'), c = document.getElementById('dfc'); if (e && (!c || c.hidden)) e.innerHTML = this.d.liste(); if (this.encore) { this.encore = 0; this.va(1); }
  }
  async echange(q) {
    if (!this.s || this.s.k !== q.k || this.s.uid !== q.uid) this.s = new Session(q.k); const s = this.s, d = this.d, J = d.jour, cle = q.uid + q.c;
    if (q.c) { if (localStorage.getItem('defi-membre') !== cle) { await s.ecrit([W.pose('membres/' + q.uid, { c: q.c })]); localStorage.setItem('defi-membre', cle); } if (this.cp !== q.c) { this.p = (await s.lire('codes/' + q.c)).pseudo; this.cp = q.c; } } const p = q.c ? this.p : q.p; this.nom = p;
    const hier = Object.keys(d.tout()).filter(j => j !== J && Date.now() - Date.parse(j) < 2.5 * 864e5 && Date.parse(j) < Date.now()); let L;
    for (const j of [...hier, J]) { // un score gagné sans réseau part à la connexion suivante
      const v = d.tout()[j], fait = v && v.moi !== undefined && v.env === v.moi; if (j !== J && (!v || v.moi === undefined || fait)) continue;
      const S = j === J ? L = await s.liste(`defis/${j}/scores`) : [await s.lire(`defis/${j}/scores/${q.uid}`).catch(e => { if (e.code !== 404) throw e; })].filter(Boolean), la = S.find(x => x.id === q.uid), moi = v && v.moi;
      if (moi !== undefined && !(la && la.s >= moi)) await s.ecrit([W.pose(`defis/${j}/scores/${q.uid}`, { p, s: moi })]); const D = d.tout(), w = D[j] || (D[j] = { amis: {} }); if (moi !== undefined) w.env = moi;
      if (j === J) { const M = new Map(); for (const x of L) { const k = norme(x.p); if (k === norme(p)) { w.moi = Math.max(w.moi || 0, x.s); continue; } const o = M.get(k); if (!o || o[1] < x.s) M.set(k, [x.p, x.s]); } w.cl = [...M.values()].sort((a, b) => b[1] - a[1]).slice(0, 50); } d.garde(D);
    }
  }
}
