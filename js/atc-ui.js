// Écran radio : bandeau toujours visible et panneau complet (fréquence, demandes, clairances, journal, réglages).
import { mhz, dire, p3, TA } from './atc-phrases.js';
import { nomDe, atisDe } from './atc-donnees.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Quatre façons d'utiliser la radio ; chacune règle tout d'un coup
export const MODES = {
  auto: ['Automatique', "Le copilote répond et change de fréquence. Tu n'as rien à faire.", { niveau: 'assiste', copilote: true }],
  moi: ['Je réponds', "Un bouton apparaît quand c'est à toi de parler.", { niveau: 'normal', copilote: true }],
  expert: ['Expert', "Tu choisis la bonne réponse et la fréquence, et tu règles l'avion toi-même.", { niveau: 'expert', copilote: false }],
  muette: ['Silencieuse', "Ni voix ni bandeau. Le copilote s'occupe de tout.", { niveau: 'assiste', copilote: true, voix: 'non', panneau: false }],
};
export class RadioUI {
  constructor(atc) {
    this.c = atc; const e = this.e = document.getElementById('radio'); this.n = -1;
    e.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) this.agit(b.dataset); else this.c.a.act.atc(); });
  }
  get mode() { const o = this.c.o; return o.niveau === 'expert' ? 'expert' : o.niveau === 'normal' ? 'moi' : o.voix === 'non' && !o.panneau ? 'muette' : 'auto'; }
  choisit(m) { const c = this.c, R = { ...MODES[m][2] }; if (m !== 'muette' && this.mode === 'muette') Object.assign(R, { voix: 'ctl', panneau: true }); for (const k in R) c.regle(k, R[k]); }
  reglages() { // les mêmes boutons dans le panneau de la radio et dans les réglages du menu
    const o = this.c.o, m = this.mode, b = (r, v, t, on = o[r] === v) => `<button data-rg="${r}" data-v="${v}" class="${on ? 'on' : ''}">${t}</button>`;
    return `<div class="rmod">${Object.keys(MODES).map(k => `<button data-rm="${k}" class="${k === m ? 'on' : ''}">${MODES[k][0]}</button>`).join('')}</div><p class="rexp">${MODES[m][1]}</p><div class="rduo">${m === 'muette' ? '' : `<div><small>Voix du contrôleur</small><div class="ch">${b('voix', 'ctl', 'Oui', o.voix !== 'non')}${b('voix', 'non', 'Non')}</div></div>`}<div><small>Langue</small><div class="ch">${b('langue', 'fr', 'Français')}${b('langue', 'en', 'Anglais')}</div></div></div>`;
  }
  agit(d) { const c = this.c; if (d.rm) this.choisit(d.rm); if (d.rb !== undefined) c.collationne(d.rb === '' ? undefined : +d.rb); if (d.fq !== undefined) c.passe(+d.fq); if (d.rp) c.repete(); if (d.dm) c.demande(d.dm); if (d.at) c.atis(); if (d.rg) { c.regle(d.rg, d.v === '1' ? true : d.v === '0' ? false : d.v); } this.dessine(1); }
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
      <h3>Utiliser la radio</h3>${this.reglages()}<details${reg ? ' open' : ''}><summary>Plus de réglages</summary><h3>Consignes du contrôleur</h3><div class="row">${ch('copilote', true, 'Affichées par le copilote')}${ch('copilote', false, 'Je les règle')}</div><h3>Autres avions sur la fréquence</h3><div class="row">${ch('voix', 'tout', 'Voix aussi')}${ch('voix', 'ctl', 'Texte seulement')}</div><h3>Bandeau radio pendant le vol</h3><div class="row">${ch('panneau', true, 'Affiché')}${ch('panneau', false, 'Masqué')}</div></details>`;
    p.scrollTop = t; p.querySelector('details').ontoggle = ev => { this.ouvert = ev.target.open; }; p.onclick = ev => { const q = ev.target.closest('button'); if (q) this.agit(q.dataset); };
  }
}
