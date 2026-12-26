// Pannes à l'écran : bouton d'alerte en vol, procédure pas à pas, choix d'une panne.
import { PANNES, pannesDe, procedure, titre, rouge } from './pannes.js';
const $ = id => document.getElementById(id), esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class PannesUi {
  constructor(app) { this.a = app; this.lu = new Set(); }
  vues() { const f = this.a.f; return (f.pn || []).filter(q => q.vu && !q.fini).sort((p, q) => rouge(f, q) - rouge(f, p) || q.t - p.t); }
  tic() { // appelé avec le reste de l'interface
    const a = this.a, f = a.f, e = $('panne'), L = this.vues(); if (f !== this.f) { this.f = f; this.lu = new Set(); } const q = L.find(p => !this.lu.has(p.id)) || L[0], ouvert = ['panne', 'urgences', 'choixpanne'].includes(a.ui.pk); e.hidden = !q || ouvert || a.paused || a.rep.on || a.over;
    this.sonne = !!q && !a.over && !a.rep.on && L.some(p => rouge(f, p) && !this.lu.has(p.id)); if (!q) return; const t = titre(f, q), h = `<b>${esc(t)}</b>Procédure`; if (this.h !== h) { this.h = h; e.innerHTML = h; } e.classList.toggle('r', rouge(f, q)); e.classList.toggle('v', this.lu.has(q.id)); e.onclick = () => this.montre(q);
    if (!this.lu.has(q.id) && this.bip !== q) { this.bip = q; if (!rouge(f, q)) a.snd.ready && a.snd.voice && a.snd.play('carillon', .6); }
  }
  // q : panne réelle, ou panne d'exemple pour lire la procédure (essai = vrai, sans action)
  montre(q, essai) {
    const a = this.a, f = a.f, u = a.ui; if (!essai) this.lu.add(q.id); u.pk = null; const coche = new Set(), P = () => procedure(f, q);
    const corps = () => { const s = P(); return `<h2>${esc(essai ? PANNES[q.id].n : titre(f, q))}</h2>${essai ? '<p>Lecture seule : aucune panne en cours.</p>' : ''}<ul>${s.map(([t, , x, n], i) => `<li data-i="${i}"${x && !essai ? ' class="act"' : ''}>${x && !essai ? `<button data-x="${x}">${esc(n)}</button>` : ''}${esc(t)}</li>`).join('')}</ul><div class="row"><button data-toutes="1">Toutes les procédures</button><button data-ferme="1">Fermer</button></div>`; };
    const vif = () => { const s = P(); if (s.length !== this.nb) { this.nb = s.length; $('panel').innerHTML = corps(); } s.forEach(([, ok, x], i) => { const li = $('panel').querySelector(`[data-i="${i}"]`); if (!li) return; const fait = !essai && (coche.has(i) || !!(ok && ok(f, a))); li.classList.toggle('ok', fait); const b = li.querySelector('button'); if (b) b.hidden = fait || x === 'mayday' && f.onGround; }); };
    this.nb = P().length; const p = u.panel(corps(), 'panne', vif);
    p.onclick = e => { const b = e.target.closest('button'), li = e.target.closest('li'); if (b && b.dataset.ferme) return u.closePanel(); if (b && b.dataset.toutes) return this.liste(); if (essai) return; if (b && b.dataset.x) { const m = this.agir(q, b.dataset.x); if (m) u.toast(m); } else if (li) { const i = +li.dataset.i; coche.has(i) ? coche.delete(i) : coche.add(i); } vif(); };
  }
  agir(q, x) {
    const a = this.a, f = a.f; if (x === 'mayday') { a.atc.detresse(true); return ''; } if (x === 'relance') return a.demarrer(q.k); if (x === 'couper') { const e = f.eng[q.k ?? 0]; e.on = false; e.dem = 0; q.main = 1; return f.eng.length > 1 ? `Moteur ${q.k + 1} coupé` : 'Moteur coupé'; }
    return a.pn.agir(f, x, q);
  }
  liste() { // toutes les procédures de l'avion, à lire
    const f = this.a.f, u = this.a.ui, L = this.vues(); u.pk = null; const p = u.panel(`<h2>Procédures d'urgence ${esc(f.s.short)}</h2>${L.length ? `<h3>En cours</h3><div class="row" style="margin-top:4px">${L.map(q => `<button data-c="${q.id}" class="warn">${esc(titre(f, q))}</button>`).join('')}</div><h3>À lire</h3>` : ''}<div class="row" style="margin-top:4px">${pannesDe(f.s.id).map(k => `<button data-l="${k}">${esc(PANNES[k].n)}</button>`).join('')}</div><p>Procédures simplifiées pour le simulateur. Ne pas utiliser pour un vrai vol.</p>`, 'urgences');
    p.onclick = e => { const d = (e.target.closest('button') || {}).dataset; if (!d) return; if (d.c) this.montre(L.find(q => q.id === d.c)); if (d.l) this.montre({ id: d.l, k: 0, t: f.time }, 1); };
  }
  choix() { // déclencher une panne pendant le vol
    const a = this.a, f = a.f, u = a.ui; u.pk = null; const p = u.panel(`<h2>Choisir une panne</h2>${pannesDe(f.s.id).map(k => `<button class="mi" data-p="${k}">${esc(PANNES[k].n)}<small>${esc(PANNES[k].d)}</small></button>`).join('')}<div class="row"><button data-p="surprise">Surprise, plus tard dans le vol</button></div>`, 'choixpanne');
    p.onclick = e => { const b = e.target.closest('button'), k = b && b.dataset.p; if (!k) return; if (k === 'surprise') { a.pn.air = 0; a.pn.surprise(f); u.toast('Une panne arrivera dans les huit prochaines minutes de vol'); return u.closePanel(); } if (k === 'pression' && f.d.alt < 4270) return u.toast('Il faut voler au-dessus de 14 000 ft', 1); if (f.onGround && k !== 'freins' && k !== 'badin') { a.pn.prevoir(k, { t: 10 }); u.toast('La panne arrivera juste après le décollage'); return u.closePanel(); } const q = a.pn.declenche(f, k); u.closePanel(); if (q && !q.vu) u.toast('Panne en place : à toi de la découvrir'); else if (!q) u.toast('Cette panne est déjà en cours', 1); };
  }
}
