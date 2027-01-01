// Défi du jour : la même mission et la même météo pour tout le monde à la même date, et un classement entre amis.
// Scores des amis : tout seuls par Firebase (js/classement.js). Sans accès à ce classement, par la partie en ligne (js/online.js) ou un message collé.
import { MISSIONS, WX } from './content.js';
import { PLANES } from './planes.js';
import { Classement } from './classement.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), nom = s => String(s || '').replace(/[^\p{L}\p{N} '_-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const CHOIX = ['Feu de forêt dans les Maures', 'Altiport de Courchevel', 'Appontage en Rafale', 'Vent de travers à Brest', 'Secours en montagne', 'La piste de Saba', 'Catapultage et retour à bord', 'Coucher de soleil sur Nice', 'Le col de Saint-Barthélemy', 'Canadair au-dessus de Bormes', 'Maho Beach'];
const p2 = n => String(n).padStart(2, '0'), hz = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

export class Defi {
  constructor(app) { this.a = app; this.net = new Classement(this); const m = /defi=([^&]+)/.exec(location.hash); if (m) this.colle('defi=' + m[1]); }
  get jour() { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
  mission(j = this.jour) { // tirage lié à la date seule
    const n = Math.round(Date.parse(j + 'T00:00:00Z') / 864e5), L = CHOIX.map(t => MISSIONS.find(m => m.t === t)).filter(Boolean), m = L[n % L.length], r = k => hz(n % 9973, k), o = { ...m, defi: j };
    if (m.jeu) { o.jeu = { ...m.jeu, graine: n % 997 }; o.h = (m.h > 12 ? [14, 16, 18, 19] : [7, 9, 11, 16])[Math.floor(r(1) * 4)]; if (m.jeu.k === 'feu') o.wind = [Math.round(r(2) * 35) * 10, 6 + Math.round(r(3) * 10)]; }
    else if (!m.wind) { o.wx = ['beau', 'nuages', 'voile', 'chaleur'][Math.floor(r(4) * 4)]; o.wind = [Math.round(r(2) * 35) * 10, 4 + Math.round(r(3) * 8)]; } return o;
  }
  tout() { return this.a.store.get('defis', {}); }
  garde(D) { for (const k of Object.keys(D).sort().slice(0, -14)) delete D[k]; this.a.store.set('defis', D); }
  note(sc) { const j = this.a.mission && this.a.mission.defi; if (!j) return; const D = this.tout(), q = D[j] || (D[j] = { amis: {} }); q.moi = Math.max(q.moi || 0, sc); this.garde(D); this.net.va(1); }
  carte() { const q = this.tout()[this.jour]; return q && q.moi !== undefined ? [this.jour, q.moi] : undefined; }
  recu(n, d) { // score d'un ami : date plausible, note de 0 à 100
    n = nom(n); if (!n || !Array.isArray(d) || !/^\d{4}-\d\d-\d\d$/.test(d[0]) || !Number.isInteger(d[1]) || d[1] < 0 || d[1] > 100 || Math.abs(Date.parse(d[0]) - Date.now()) > 13 * 864e5) return false; const D = this.tout(), q = D[d[0]] || (D[d[0]] = { amis: {} }); if (!Object.hasOwn(q.amis, n) && Object.keys(q.amis).length > 30) return false; if (q.amis[n] >= d[1]) return true; q.amis[n] = d[1]; this.garde(D); return true;
  }
  colle(t) { const m = /defi=(\d{4}-\d\d-\d\d)\.(\d{1,3})\.([^\s&#]+)/.exec(t || ''); if (!m) return false; let n; try { n = decodeURIComponent(m[3]); } catch (e) { return false; } return this.recu(n, [m[1], +m[2]]); }
  html(num) {
    const m = this.mission(), q = this.tout()[this.jour] || { amis: {} }; this.net.va();
    return `<h2>Défi du jour</h2><button class="mi" data-df="go"><em>${q.moi !== undefined ? q.moi + ' points' : 'À jouer'}</em>${esc(m.t)}<small>${esc(PLANES[m.p].short)}. ${WX[m.wx].n}${m.wind ? `, vent ${m.wind[1]} kt` : ''}. La même mission pour tous tes amis aujourd'hui.</small></button><div id="dfl">${this.liste()}</div>`;
  }
  // classement seul : refait sur place quand les scores arrivent
  liste() {
    const q = this.tout()[this.jour] || { amis: {} }, auto = this.net.ok, moi = auto && this.net.nom || this.a.online && this.a.online.me || 'Toi', L = [...(auto ? q.cl || [] : Object.entries(q.amis)), ...(q.moi !== undefined ? [[moi + ' (toi)', q.moi, 1]] : [])].sort((a, b) => b[1] - a[1]);
    return `${L.length ? `<ol class="cls">${L.map(([n, s, x]) => `<li${x ? ' class="on"' : ''}><span>${esc(n)}</span><b>${s}</b></li>`).join('')}</ol>` : ''}` + (auto ? '<p class="note">Classement automatique : les scores de tes amis arrivent tout seuls.</p>' : `<div class="ch" style="margin-top:8px">${q.moi !== undefined ? '<button data-df="env">Envoyer mon score</button>' : ''}<button data-df="col">Ajouter le score d'un ami</button></div><div id="dfc" hidden style="margin-top:8px"><input id="dft" autocomplete="off" placeholder="Colle ici son message" aria-label="Message de ton ami"><div class="ch" style="margin-top:8px"><button data-df="ok">Ajouter</button></div></div>`);
  }
  clic(d) {
    const a = this.a, u = a.ui, $ = i => document.getElementById(i); if (d.df === 'go') return u.lance(this.mission()); if (d.df === 'col') { $('dfc').hidden = false; $('dft').focus(); } if (d.df === 'ok') { const ok = this.colle($('dft').value); u.toast(ok ? 'Score ajouté au classement' : 'Je ne trouve pas de score dans ce message', !ok); if (ok) u.home(); }
    if (d.df === 'env') { const c = this.carte(); if (!c) return; if (!a.online.me) return u.toast('Choisis d\'abord ton pseudo dans l\'onglet « Entre amis »', 1); const url = `${location.origin}${location.pathname}#defi=${c[0]}.${c[1]}.${encodeURIComponent(a.online.me)}`, t = `Défi du jour, ${this.mission().t} : ${c[1]} points. Fais mieux !`; if (navigator.share) navigator.share({ text: t + ' ' + url }).catch(() => { }); else if (navigator.clipboard) navigator.clipboard.writeText(t + ' ' + url).then(() => u.toast('Score copié : envoie-le à tes amis'), () => u.toast('Copie impossible', 1)); }
  }
}
