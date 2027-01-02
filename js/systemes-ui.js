// Page « Systèmes » : étape suivante, commandes et état des circuits.
import { DEF, GROUPES, DEPART, ARRET } from './systemes.js';
const $ = id => document.getElementById(id), esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), nf = v => Math.round(v).toLocaleString('fr-FR');

export class SystemesUi {
  constructor(app) { this.a = app; }
  sens() { const f = this.a.f; return this.a.sys.auto === 2 || f.onGround && this.a.sys.auto !== 1 && this.fin ? 2 : 1; } // 1 : mise en route, 2 : arrêt
  montre() {
    const a = this.a, f = a.f, C = DEF[f.s.id].cmd, G = [...new Set(C.map(c => c[4]))]; if (f !== this.f) { this.f = f; this.fin = false; } if (f.eng.every(e => e.on) && f.onGround && a.trace && f.time > 300 && f.d.gs < 1 && f.park) this.fin = true;
    const p = a.ui.panel(`<h2>Systèmes ${esc(f.s.short)}</h2><div id="syE"></div><div id="syA"></div>${G.map(g => `<h3>${g === 'apu' && DEF[f.s.id].nomApu || GROUPES[g]}</h3><p class="syT" data-g="${g}"></p>${C.filter(c => c[4] === g).map(c => `<div class="syC"><span>${esc(c[1])}</span><div>${c[2].map((n, i) => `<button data-k="${c[0]}" data-v="${i}">${esc(n)}</button>`).join('')}</div></div>`).join('')}`).join('')}${f.s.engines[0].type === 'jet' && 'apum' in f.sys.sw ? '<p>Vol : si la pression manque, le train descend par son poids.</p><div class="row"><button data-x="train">Sortie de secours du train</button></div>' : ''}<p>Circuits simplifiés pour le simulateur. Ne pas utiliser pour un vrai vol.</p>`, 'sys', () => this.vif()); if (!p) return;
    p.onclick = e => { const b = e.target.closest('button'), d = b && b.dataset; if (!d) return; let m = ''; if (d.k) m = a.sys.regle(f, d.k, +d.v); if (d.auto) { a.sys.auto = a.sys.auto ? 0 : +d.auto; a.sys.tA = 0; } if (d.sens) { this.fin = d.sens === '2'; a.sys.auto = 0; } if (d.pas) { const s = this.suivante(); if (s && s[2]) m = s[2](f, a.sys, a); }
      if (d.x === 'train') { if (f.onGround) m = 'En vol seulement'; else if (f.d.cas > f.s.vlo[0]) m = `Trop vite : ${f.s.vlo[0]} kt maximum`; else { f.gear = 1; f.bloc = f.bloc || {}; f.bloc.train = 0; f.bloc.gravite = 1; m = 'Le train descend par son poids'; } } if (m) a.ui.toast(m, 1); a.snd.clic && a.snd.clic(); this.vif(); };
  }
  liste() { return (this.sens() === 2 ? ARRET : DEPART)[this.a.f.s.id]; }
  suivante() { const f = this.a.f; return this.liste().find(s => !s[1](f, f.sys.sw, f.sys)); }
  vif() {
    const a = this.a, f = a.f, y = f.sys, w = y.sw, D = DEF[f.s.id], E = $('syE'); if (!E) return; const L = this.liste(), s = this.suivante(), n = L.filter(q => q[1](f, w, y)).length, dep = this.sens() === 1, au = a.sys.auto;
    const h = f.onGround ? `<div class="syS"><small>${dep ? 'Mise en route' : 'Arrêt'} : ${n} étapes faites sur ${L.length}</small><b>${s ? esc(s[0]) : dep ? 'Avion prêt' : 'Avion coupé'}</b></div><div class="row" style="margin-top:8px">${s && s[2] && !au ? '<button data-pas="1" class="on">Faire cette étape</button>' : ''}${s ? `<button data-auto="${dep ? 1 : 2}">${au ? 'Arrêter l\'automatique' : dep ? 'Tout faire automatiquement' : 'Tout couper automatiquement'}</button>` : ''}<button data-sens="${dep ? 2 : 1}">${dep ? 'Voir l\'arrêt' : 'Voir la mise en route'}</button></div>` : '';
    if (h !== this.h || !E.firstChild) { this.h = h; E.innerHTML = h; } const al = a.sys.alertes(f).map(t => `<p class="syW">${esc(t)}</p>`).join(''); if ($('syA').innerHTML !== al) $('syA').innerHTML = al;
    $('panel').querySelectorAll('[data-k]').forEach(b => { const on = w[b.dataset.k] === +b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const p = y.p, bar = D.bar || 0, N = { G: f.s.fam === 'rafale' ? 'gauche' : 'GREEN', J: 'YELLOW', B: 'BLUE', D: 'droit', A: 'A', C: 'C' }, T = {
      elec: `${y.niv === 2 ? y.alt ? 'Générateurs moteurs' : w.ext || w.src === 2 ? 'Prise de parc' : D.nomApu || 'Générateur de l\'APU' : y.niv ? y.rat ? 'Éolienne de secours' : 'Batterie seule' : 'Aucun courant'}${y.v ? `, ${y.v.toFixed(1).replace('.', ',')} V` : ''}. Batterie à ${Math.round(y.bat * 100)} %.${y.extOk ? ' Prise de parc proposée (AVAIL).' : ''}`,
      apu: D.nomApu && !y.apu ? 'Hotel mode arrêté.' : y.apu >= 1 ? (D.nomApu || 'APU') + ' disponible.' : y.apu > 0 ? `${w.apum ? 'Lancement' : 'Arrêt'} : ${Math.round(y.apu * 100)} %.` : 'Arrêtée.', nav: y.irs ? w.irs ? `Alignement, encore ${Math.ceil(y.irs * 60)} s. Ne bouge pas l'avion.` : 'Non alignées.' : 'Alignées.',
      carb: D.res.map(([t], i) => `${t} ${nf(y.t[i])} kg`).join(', ') + '.', mot: f.eng.map((e, i) => `${f.eng.length > 1 ? 'Moteur ' + (i + 1) : 'Moteur'} ${e.on ? 'en marche' : e.dem ? `en lancement, ${Math.round(e.dem * 100)} %` : 'arrêté'}`).join(', ') + (f.s.fam === 'dr400' && !f.s.helico && f.reg < .995 ? `. Puissance disponible : ${Math.round(f.reg * 100)} %` : '') + '.',
      hyd: Object.keys(p).map(k => `${N[k] || k} ${nf(Math.round(p[k] * bar / 50) * 50)} psi`).join(', ') + '.' };
    $('panel').querySelectorAll('.syT').forEach(e => { const t = T[e.dataset.g] || ''; if (e.textContent !== t) e.textContent = t; e.hidden = !t; });
  }
}
