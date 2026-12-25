// Écran radio : bandeau toujours visible et panneau complet (fréquence, demandes, clairances, journal, réglages).
import { mhz, dire, p3, TA } from './atc-phrases.js';
import { nomDe, atisDe } from './atc-donnees.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export class RadioUI {
  constructor(atc) {
    this.c = atc; const e = this.e = document.getElementById('radio'); this.n = -1;
    e.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) this.agit(b.dataset); else this.c.a.act.atc(); });
  }
  agit(d) { const c = this.c; if (d.rb !== undefined) c.collationne(d.rb === '' ? undefined : +d.rb); if (d.fq !== undefined) c.passe(+d.fq); if (d.rp) c.repete(); if (d.dm) c.demande(d.dm); if (d.at) c.atis(); if (d.rg) { c.regle(d.rg, d.v === '1' ? true : d.v === '0' ? false : d.v); } this.dessine(1); }
  boutons() { // ce que le pilote doit faire maintenant
    const c = this.c, k = c.o.niveau, e = c.en; if (k === 'assiste') return ''; if (c.due) { if (k === 'expert') return c.choix().map((q, i) => `<button data-rb="${i}" class="rb">${esc(dire(q.t[e], e, 0, c.cs, true))}</button>`).join('') + '<button data-rp="1">Faire répéter</button>'; return `<button data-rb="" class="on">Collationner</button><button data-rp="1">Faire répéter</button>`; }
    if (c.prochain) return k === 'expert' ? c.freqs().map(f => `<button data-fq="${f}">${mhz(f, e)}</button>`).join('') : `<button data-fq="${c.prochain.u.f}" class="on">Appeler ${esc(c.prochain.u.nom[e])} ${mhz(c.prochain.u.f, e)}</button>`; return '';
  }
  demandes(L) { return L.map(([k, t]) => `<button data-dm="${k}"${k === 'mayday' ? ' class="sos"' : ''}>${esc(t)}</button>`).join(''); }
  tete() { const c = this.c, u = c.u; return u ? `<b>${esc(u.nom[c.en] || nomDe(u.ap))}</b><i>${mhz(u.f, c.en)}</i>` : '<b>Radio</b><i>aucune fréquence</i>'; }
  ligne(m) { return `<p class="${m.de}">${m.de === 'moi' ? '<small>Toi</small> ' : m.de === 'autre' ? '<small>Autre avion</small> ' : ''}${esc(m.txt)}</p>`; }
  dessine(force) {
    const c = this.c, e = this.e; if (!c.on || !(c.maj || force)) return; c.maj = 0; const b = this.boutons(), L = c.demandes(), pr = L.filter(x => ['clair', 'push', 'roule', 'guid', 'integ'].includes(x[0])), m = [...c.log].reverse().find(x => x.de !== 'autre' || !c.due), h = c.o.panneau || !!b || c.o.niveau !== 'assiste' && pr.length; e.hidden = !h;
    if (h) { const s = `<div class="rt">${this.tete()}</div>${m ? this.ligne(m) : ''}<div class="rq">${b || this.demandes(pr)}</div>`; if (this.vu !== s) { this.vu = s; e.innerHTML = s; } } this.panneau(1);
  }
  panneau(suite) { // dans le panneau commun de l'interface
    const c = this.c, ui = c.a.ui, p = document.getElementById('panel'); if (suite && (ui.pk !== 'atc' || p.hidden)) return; if (!suite && !ui.panel('', 'atc')) return; const k = c.cl, e = c.en, f = c.a.f, ch = (r, v, t) => `<button data-rg="${r}" data-v="${v === true ? 1 : v === false ? 0 : v}" class="${c.o[r] === v ? 'on' : ''}">${t}</button>`, A = f.onGround ? c.A || c.B : c.B, D = (a, b) => `<div><small>${a}</small><b>${b}</b></div>`, t = p.scrollTop;
    const reg = this.ouvert, L = c.demandes(), b = this.boutons();
    p.innerHTML = `<h2 class="rt">${this.tete()}</h2><div class="strip">${D('Indicatif', esc(dire('{i}', e, 0, c.cs)))}${D('Transpondeur', c.urg ? '7700' : c.sq)}${D('Niveau autorisé', k.alt ? dire(`{n${k.alt}}`, 0) : 'libre')}${D('Cap', k.hdg !== undefined ? p3(k.hdg) + '°' : k.dir ? 'direct ' + k.dir.id : 'libre')}${D('Vitesse', k.spd ? k.spd + ' kt' : 'libre')}${D('Piste', esc((f.onGround && c.ph !== 'pose' && c.ph !== 'arrivee' ? c.rwD : c.rwA) || c.rwD || 'à venir'))}</div>
      ${b ? `<div class="row rq">${b}</div>` : ''}<div class="row">${this.demandes(L)}${A && atisDe(A, e) ? `<button data-at="1">Écouter l'ATIS ${mhz(atisDe(A, e), e)}</button>` : ''}</div><div class="jr">${c.log.slice(-14).reverse().map(m => this.ligne(m)).join('') || '<p>Rien sur la fréquence.</p>'}</div>
      <details${reg ? ' open' : ''}><summary>Réglages de la radio</summary><h3>Collationnement</h3><div class="row">${ch('niveau', 'assiste', 'Le copilote répond')}${ch('niveau', 'normal', 'Je réponds')}${ch('niveau', 'expert', 'Je choisis la bonne réponse')}</div><h3>Pilote automatique</h3><div class="row">${ch('copilote', true, 'Le copilote affiche les consignes')}${ch('copilote', false, 'Je règle tout')}</div><h3>Langue</h3><div class="row">${ch('langue', 'fr', 'Français')}${ch('langue', 'en', 'Anglais')}</div><h3>Voix</h3><div class="row">${ch('voix', 'ctl', 'Contrôleur')}${ch('voix', 'tout', 'Toute la fréquence')}${ch('voix', 'non', 'Texte seulement')}</div><h3>Bandeau radio pendant le vol</h3><div class="row">${ch('panneau', true, 'Affiché')}${ch('panneau', false, 'Masqué')}</div></details>`;
    p.scrollTop = t; p.querySelector('details').ontoggle = ev => { this.ouvert = ev.target.open; }; p.onclick = ev => { const q = ev.target.closest('button'); if (q) this.agit(q.dataset); };
  }
}
