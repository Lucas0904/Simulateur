// Écran et clavier du calculateur de vol : MCDU de l'A320, page de gestion du vol et clavier KCCU de l'A350.
import { Fms, existe } from './fms.js';
const COL = { w: '#f2f5f7', c: '#22d3f5', g: '#2fe35c', a: '#ffab2e', m: '#ff7bff', y: '#ffe95a' }, NC = 24, NL = 14;
const PO = '"SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';

// Dessine la page sur 24 colonnes et 14 lignes ; mfd : présentation de l'A350.
export function ecranFms(c, w, h, fms, mfd) {
  c.save(); c.fillStyle = mfd ? '#05070a' : '#020403'; c.fillRect(0, 0, w, h); if (!fms.alim) { c.restore(); return; } const Y = h / NL, mx = Math.max(w * .03, (w - NC * Y * .74) / 2), X = (w - 2 * mx) / NC, P = fms.rend(), met = (t, col, y, k, x, al) => { // x en colonnes
    t = String(t); const s = Math.min(Y * .92, X * 1.66) * k, f = `600 ${s}px ${PO}`; c.font = f; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillStyle = COL[col] || COL.w; const n = t.length, x0 = al === 'r' ? NC - n : al === 'c' ? (NC - n) / 2 : x || 0; for (let i = 0; i < n; i++) { const q = mx + (x0 + i + .5) * X; if (t[i] === '#') { c.strokeStyle = COL.a; c.lineWidth = Math.max(1, X * .09); c.strokeRect(q - X * .36, y - Y * .32, X * .72, Y * .62); } else if (t[i] !== ' ') c.fillText(t[i], q, y); } return [mx + x0 * X, n * X]; };
  if (mfd) { c.fillStyle = '#39434d'; c.fillRect(0, 0, w, Y); }
  const titre = mfd && !/^(TMPY|FROM|)$/.test(P.t) ? (P.t === 'F-PLN' ? '' : 'ACTIVE/') + P.t : mfd ? 'ACTIVE/F-PLN' : P.t; if (P.t && /^(TMPY|FROM)$/.test(P.t) && !mfd) met(P.t, P.tc || 'w', Y * .5, .8, 1); else met(titre, P.tc || 'w', Y * .5, mfd ? .9 : 1, 0, mfd ? 'l' : 'c'); if (P.d) met(P.d, 'w', Y * .5, .8, 0, 'r');
  for (const k in P.l) { const [lab, t, col, petit] = P.l[k], n = +k[1], al = k[0] === 'R' ? 'r' : k[0] === 'C' ? 'c' : 'l', dx = k[0] === 'M' ? 9 : 0, yl = Y * (2 * n - .5), y = yl + Y; if (lab) met(lab, 'w', yl, .72, al === 'l' ? dx || 1 : 0, al); if (t) { const [x, l] = met(t, col, y, petit ? .8 : 1, dx, al); if (mfd && col === 'c' && !petit && !/^[←*]/.test(t)) { c.strokeStyle = '#59626b'; c.lineWidth = Math.max(1, h / 420); c.strokeRect(x - X * .2, y - Y * .46, l + X * .4, Y * .9); } } }
  if (mfd) { c.fillStyle = '#161c22'; c.fillRect(0, h - Y, w, Y); } if (fms.msg) met(fms.msg, 'a', h - Y * .5, 1, 0); else met(fms.sp, 'w', h - Y * .5, 1, 0); c.restore();
}

const PAGES = { a320: [['DIR', 'DIR'], ['PROG', 'PROG'], ['PERF', 'PERF'], ['INIT', 'INIT'], ['DATA', 'DATA'], ['MENU', 'MCDU MENU'], ['F-PLN', 'F-PLN'], ['RADNAV', 'RAD NAV'], ['FUEL', 'FUEL PRED'], ['SEC', 'SEC F-PLN'], ['ATC', 'ATC COMM'], ['AIRPORT', 'AIR PORT']],
  a350: [['DIR', 'DIR'], ['PERF', 'PERF'], ['INIT', 'INIT'], ['RADNAV', 'NAV AID'], ['FUEL', 'FUEL & LOAD'], ['PROG', 'POSITION'], ['F-PLN', 'F-PLN'], ['AIRPORT', 'DEST'], ['SEC', 'SEC INDEX'], ['DATA', 'DATA'], ['ATC', 'ATC COM'], ['CLR', 'CLR INFO']] }; PAGES.a380 = PAGES.a350;
const FLE = { LEFT: '←', RIGHT: '→', UP: '↑', DOWN: '↓', BACK: '⌫' }, NUM = '1 2 3 4 5 6 7 8 9 . 0 +/-'.split(' ');
const btn = (k, t = FLE[k] || k, cl = '') => `<button data-t="${k}" class="${cl}"${FLE[k] ? ` aria-label="${{ LEFT: 'Page précédente', RIGHT: 'Page suivante', UP: 'Vers le haut', DOWN: 'Vers le bas', BACK: 'Effacer' }[k]}"` : ''}>${t}</button>`;

export class FmsUi {
  constructor(app) {
    this.a = app; const q = this.f = app.fms = new Fms(app); app.S.fms = q; const b = this.b = document.createElement('div'); b.id = 'mcdu'; b.hidden = true; document.getElementById('fly').append(b); this.n = 0; this.pour = null;
    b.addEventListener('pointerdown', e => { const k = e.target.closest('[data-t]'); if (!k) return; e.preventDefault(); this.touche(k.dataset.t); if (k.dataset.t === 'CLR' || k.dataset.t === 'BACK') { clearTimeout(this.lg); this.lg = setTimeout(() => { q.sp = q.msg = ''; this.dessine(); }, 700); } });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => clearTimeout(this.lg));
    b.addEventListener('click', e => { if (e.target.closest('[data-x]')) return this.ferme(); const k = e.target.closest('[data-t]'); if (k && e.detail === 0) this.touche(k.dataset.t); }); // e.detail nul : bouton actionné au clavier
    addEventListener('keydown', e => { if (b.hidden || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; const k = e.key, t = k.length === 1 ? k.toUpperCase() : { Backspace: 'BACK', Delete: 'CLR', ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT' }[k]; if (k === 'Escape') this.ferme(); else if (t === '-' || t === '+') this.touche('+/-'); else if (t && (t.length > 1 || /[A-Z0-9./ ]/.test(t))) this.touche(t); else return; e.preventDefault(); e.stopImmediatePropagation(); }, true);
  }
  touche(k) { if (!this.f.alim) return this.a.ui.toast('Calculateur sans courant : mets les batteries ou la prise de parc avec « Systèmes » ou au plafonnier', 1); this.f.touche(k); if (this.a.snd.clic) this.a.snd.clic(); this.dessine(); }
  ouvre() { if (!this.f.ok) return; const id = this.f.id; if (this.pour !== id) this.monte(id); this.a.ui.closePanel(); this.a.grand.ferme(); this.b.hidden = false; this.taille(); this.dessine(); }
  ferme() { this.b.hidden = true; }
  bascule() { this.b.hidden ? this.ouvre() : this.ferme(); }
  monte(id) {
    this.pour = id; const L = [1, 2, 3, 4, 5, 6], ls = c => `<div class="ls">${L.map(i => `<button data-t="${c}${i}" aria-label="Ligne ${i} ${c === 'L' ? 'gauche' : 'droite'}"></button>`).join('')}</div>`, AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), a350 = /^a3[58]0$/.test(id);
    const cl = a350 ? `<div class="qw">${'QWERTYUIOP'.split('').map(k => btn(k)).join('')}${'ASDFGHJKL'.split('').map(k => btn(k)).join('')}${btn('BACK')}${btn('/')}${'ZXCVBNM'.split('').map(k => btn(k)).join('')}${btn(' ', 'SPACE', 'k2')}</div><div class="nu">${NUM.map(k => btn(k)).join('')}</div><div class="fl">${['UP', 'LEFT', 'RIGHT', 'DOWN'].map(k => btn(k)).join('')}</div>`
      : `<div class="ga"><div class="fl">${['LEFT', 'UP', 'RIGHT', 'DOWN'].map(k => btn(k)).join('')}</div><div class="nu">${NUM.map(k => btn(k)).join('')}</div></div><div class="le">${AZ.map(k => btn(k)).join('')}${btn('/')}${btn(' ', 'SP')}${btn('OVFY', 'OVFY')}${btn('CLR', 'CLR')}</div>`;
    this.b.className = a350 ? 'a350' : id; this.b.innerHTML = `<div class="hm"><b>${a350 ? 'FMS' : 'MCDU'}</b><span></span><button data-x="1">Fermer</button></div><div class="ec">${ls('L')}<canvas aria-label="Écran du calculateur de vol"></canvas>${ls('R')}</div><div class="cl"><div class="pg">${PAGES[id].map(([k, t]) => btn(k, t)).join('')}</div><div class="tx">${cl}</div></div>`; this.cv = this.b.querySelector('canvas'); this.c = this.cv.getContext('2d');
    this.cv.addEventListener('pointerdown', e => { const r = this.cv.getBoundingClientRect(), y = (e.clientY - r.top) / r.height * NL, n = Math.ceil((y - 1) / 2); if (n >= 1 && n <= 6) this.touche(((e.clientX - r.left) / r.width < .5 ? 'L' : 'R') + n); }); // toucher une ligne équivaut à sa touche
  }
  taille() { if (this.b.hidden) return; const d = Math.min(devicePixelRatio || 1, 3), r = this.cv.getBoundingClientRect(); this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d); }
  dessine() { if (!this.b.hidden && this.f.ok) ecranFms(this.c, this.cv.width, this.cv.height, this.f, /^a3[58]0$/.test(this.pour)); }
  tick() { if (this.b.hidden) return; const a = this.a; if (a.phase !== 'fly' || !this.f.ok || a.rep.on) return this.ferme(); if (this.pour !== this.f.id) this.monte(this.f.id), this.taille(); if (this.n++ % 12 === 0) this.dessine(); }
}
export { existe };
