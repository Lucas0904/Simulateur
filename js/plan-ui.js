// Plan de vol à l'écran : tracé et balises sur la carte, liste des étapes, fiche d'un point, réglage des récepteurs VOR et ADF.
import { contrainte } from './procedures.js';
import { FT, KT, NM, RAD, between, offset, wrap360 } from './geo.js';
import { famille } from './planes.js';
import { GENRE, approcheBalise, etape, freq, planifie, texteRoute, p3 } from './nav.js';
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), dec = v => v.toFixed(v < 100 ? 1 : 0).replace('.', ','), POLICE = '"Avenir Next","Helvetica Neue",sans-serif';
const MORSE = Object.fromEntries('A.- B-... C-.-. D-.. E. F..-. G--. H.... I.. J.--- K-.- L.-.. M-- N-. O--- P.--. Q--.- R.-. S... T- U..- V...- W.-- X-..- Y-.-- Z--..'.split(' ').map(x => [x[0], x.slice(1)])), morse = id => [...id].map(c => (MORSE[c] || '').replace(/\./g, '·').replace(/-/g, '−')).join('  ');
const niveau = h => h >= 10000 ? 'FL' + String(Math.round(h / 1000) * 10).padStart(3, '0') : (Math.round(h / 500) * 500).toLocaleString('fr-FR') + ' ft', hh = u => { const m = Math.round(((u % 24 + 24) % 24) * 60) % 1440; return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const QUOI = { CI: "Interception de l'axe de piste", FF: 'Début de la finale', BA: 'Étape de base', VA: 'Vent arrière', VT: 'Vent traversier' };

// Symbole de carte aéronautique : hexagone VOR, carré du DME, points du NDB, triangle des points nommés
export function symbole(c, x, y, k, r, col) {
  c.strokeStyle = c.fillStyle = col; c.lineWidth = Math.max(1.4, r / 5); c.beginPath(); if (k === 'V' || k === 'D') { for (let i = 0; i < 6; i++) c.lineTo(x + r * Math.cos(i * Math.PI / 3), y + r * Math.sin(i * Math.PI / 3)); c.closePath(); c.stroke(); if (k === 'D') c.strokeRect(x - r, y - r * .88, 2 * r, 1.76 * r); c.beginPath(); c.arc(x, y, r * .2, 0, 7); c.fill(); }
  else if (k === 'N') { for (const [q, n] of [[.55, 8], [1, 14]]) for (let i = 0; i < n; i++) { const a = i / n * 6.2832; c.moveTo(x + r * q * Math.cos(a) + r * .1, y + r * q * Math.sin(a)); c.arc(x + r * q * Math.cos(a), y + r * q * Math.sin(a), r * .1, 0, 7); } c.moveTo(x + r * .22, y); c.arc(x, y, r * .22, 0, 7); c.fill(); }
  else if (k === 'T') { for (let i = 0; i < 3; i++) { const a = i * 2.0944 - 1.5708; c.moveTo(x, y); c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } c.stroke(); c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); }
  else if (k === 'P') { c.moveTo(x, y - r); c.lineTo(x + r * .9, y + r * .65); c.lineTo(x - r * .9, y + r * .65); c.closePath(); c.fill(); } else { c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath(); c.stroke(); }
}

export class PlanUI {
  constructor(app) {
    this.a = app; const mv = this.mv = app.ui.mv; mv.pdv = this; $('mapf').onclick = e => this.clic(e); $('mapf').onchange = e => { if (e.target.dataset.pr) this.choisit(e.target); }; $('mapp').onclick = () => { $('mapf').hidden = !$('mapf').hidden; this.liste(1); };
  }

  // ---------- carte ----------
  dessine(c) {
    const m = this.mv, a = this.a, ap = m.ap, P = (x, y) => m.P(x, y), vu = (x, y, d = 30) => x > -d && y > -d && x < m.w + d && y < m.h + d, txt = (t, x, y, col) => { c.lineWidth = 3.5; c.strokeStyle = 'rgba(255,255,255,.92)'; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); }; c.textAlign = 'left'; c.textBaseline = 'middle';
    if (a.nav && m.z > 7) for (const b of a.nav.b) { if (b.k === 'N' && m.z < 8.6 || b.k === 'T' && (m.z < 8.6 || a.f.s.id !== 'rafale') || !b.fr && m.z < 7.8) continue; const [x, y] = P(b.x, b.y); if (!vu(x, y)) continue; const col = b === m.selB ? '#ff5a3c' : b.k === 'N' ? '#8a3f7c' : '#1f4fa8'; symbole(c, x, y, b.k, b === m.selB ? 10 : 7.5, col); if (m.z > 8.2 && !(ap && ap.plan.some((p, i) => i >= ap.wp && p.id === b.id && p.k === b.k))) { c.font = '700 11px ' + POLICE; txt(b.id, x - 9 - c.measureText(b.id).width, y - 9, col); if (m.z > 9.4) { c.font = '600 10px ' + POLICE; txt(freq(b).replace(/ .Hz/, ''), x + 10, y + 11, col); } } }
    if (!m.f || !ap) return; const r = a.radio.r[0]; if (r.b && r.ok && m.z > 6.8) { const [x, y] = P(r.b.x, r.b.y), l = Math.min(r.d * 1.3 + 9000, 150000); c.strokeStyle = 'rgba(31,79,168,.55)'; c.lineWidth = 1.6; c.setLineDash([5, 5]); c.beginPath(); c.moveTo(...P(...offset(r.b.x, r.b.y, r.crs + 180, l))); c.lineTo(...P(...offset(r.b.x, r.b.y, r.crs, l))); c.stroke(); c.setLineDash([]); c.strokeStyle = 'rgba(31,79,168,.75)'; c.beginPath(); c.arc(x, y, 34, 0, 7); for (let i = 0; i < 36; i++) { const t = i * 10 * RAD, s = i % 9 ? 30 : 25; c.moveTo(x + Math.sin(t) * 34, y - Math.cos(t) * 34); c.lineTo(x + Math.sin(t) * s, y - Math.cos(t) * s); } c.stroke(); }
    const T = ap.tr.courbe(); c.lineJoin = c.lineCap = 'round'; const tr = L => { if (L.length < 2) return; c.beginPath(); L.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...P(...p))); }; for (const [l, col] of [[7, 'rgba(255,255,255,.9)'], [3.6, '#d6219c']]) { c.lineWidth = l; c.strokeStyle = col; tr(T.b); if (T.b.length > 1) c.stroke(); c.lineWidth = l + (l > 5 ? 1 : 1.4); tr(T.a); if (T.a.length > 1) c.stroke(); } c.lineJoin = 'miter'; c.lineCap = 'butt';
    const E = ap.tr.etapes(); for (const e of E) { const p = e.p, [x, y] = P(p.x, p.y); if (!vu(x, y, 80) || p.k === 'A' && m.z < 8.4) continue; const on = e.i === ap.wp, col = on ? '#ff5a3c' : '#a01274'; if (e.i < ap.plan.length - 1) symbole(c, x, y, p.k, on ? 9 : 7, col); c.font = '700 13px ' + POLICE; if (e.i < ap.plan.length - 1) txt(p.id, x + 12, y + (p.k === 'A' ? 0 : -9), col); if (m.z > 8.2 && p.k !== 'A') { c.font = '600 11px ' + POLICE; txt(niveau(e.h), x + 12, y + 5, '#5b3a52'); } }
    const d = ap.tr.descente(); if (d) { const [x, y] = P(d.x, d.y); c.fillStyle = '#0b7a43'; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); c.font = '700 12px ' + POLICE; txt('Début de descente', x + 11, y, '#0b7a43'); }
  }
  touche(X, Y, d) { // balise ou point du plan sous le doigt, s'il est plus près que d
    const a = this.a, m = this.mv; let b = null; if (!a.nav) return null; const L = a.nav.b.filter(q => m.z > (q.k === 'N' || !q.fr ? 8.6 : 7) && (q.k !== 'T' || a.f.s.id === 'rafale')); if (m.f && m.ap) L.push(...m.ap.plan.slice(m.ap.wp, -1).filter(p => p.k !== 'A' || m.z > 8.4)); if (m.z > 9.2) L.push(...a.nav.pt); for (const q of L) { const [x, y] = m.P(q.x, q.y), e = Math.hypot(x - X, y - Y); if (e < d - .01) { d = e; b = q; } } if (!b) return null; return a.nav.b.find(q => q.id === b.id && q.k === b.k && Math.abs(q.x - b.x) < 9) || b;
  }
  fiche(b) { // fiche d'une balise ou d'un point
    const a = this.a, f = a.f, ap = a.ap, e = $('mapi'), m = this.mv; m.selB = b; const q = between(f.x, f.y, b.x, b.y), i = ap.plan.findIndex((p, n) => n >= ap.wp && p.id === b.id && Math.abs(p.x - b.x) < 9), p = ap.plan[i], ref = !b.f && a.nav.ref(b.x, b.y), bal = !!b.f, vor = bal && b.k !== 'N', lu = bal && a.radio.lit(b, f), bt = (k, t) => `<button data-k="${k}">${t}</button>`; e.hidden = false;
    e.innerHTML = `<h2>${esc(b.id)}${b.nom ? '  ' + esc(b.nom) : ''}</h2><p>${bal ? `${GENRE[b.k]}, ${freq(b)}. Indicatif morse ${morse(b.id)}` : QUOI[b.id.slice(0, 2)] && b.k === 'A' ? QUOI[b.id.slice(0, 2)] + ', calculé par le simulateur, pas une procédure publiée' : `Point de report${ref ? `, radiale ${p3(ref.r)} de ${esc(ref.b.id)} à ${dec(ref.d / NM)} NM` : ''}`}.</p><p>${bal && vor ? `Tu es sur sa radiale ${p3(lu.rad)}, à ${dec(q.d / NM)} NM` : `À ${dec(q.d / NM)} NM, au ${p3(q.brg)}°`}${bal ? lu.ok ? ', à portée.' : ', hors de portée à cette altitude.' : '.'}</p><div class="ch">${b.k !== 'A' || i >= 0 ? bt('dir', 'Aller directement') : ''}${i < 0 && b.k !== 'A' ? bt('add', 'Ajouter à la route') : p && p.er && !p.fixe ? bt('del', 'Retirer de la route') : ''}${i >= ap.wp && i >= 0 && i < ap.plan.length - 1 ? ap.tr.hold && ap.tr.hold.p === p ? bt('hq', "Quitter l'attente") : bt('h1', 'Attendre ici, à droite') + bt('h-1', 'À gauche') : ''}${vor ? bt('v0', 'Régler sur VOR 1') + bt('v1', 'VOR 2') : bal ? bt('v2', "Régler sur l'ADF") : ''}</div>`;
    e.onclick = ev => { const k = (ev.target.closest('[data-k]') || {}).dataset?.k; if (!k) return; if (k === 'dir') this.direct(b, i); if (k === 'add') this.ajoute(b); if (k === 'del') this.retire(i); if (k === 'hq') { ap.tr.quitte(); a.ui.toast("L'attente se termine au prochain passage sur le point"); } else if (k[0] === 'h') this.attente(p, +k.slice(1)); if (k[0] === 'v') { a.radio.regle(+k[1], b); a.ui.toast(`${b.id} réglé sur ${['VOR 1', 'VOR 2', "l'ADF"][+k[1]]}`); } e.hidden = true; m.selB = null; m.draw(f, ap); this.liste(1); }; m.draw();
  }

  // ---------- modifier la route ----------
  refait(mid, dit) { const a = this.a, ap = a.ap; if (!a.arr) return; const c = a.atc, sol = a.f.onGround && !a.f.touch; ap.plan = [...mid, ...ap.plan.slice(ap.wp).filter(p => !p.er)]; ap.wp = 0; ap.perso = true; ap.dest = a.arr.A.id; planifie(a, { nav: 1, ...(sol && c.on ? { sid: c.sid, iaf: c.iaf } : {}) }); a.ui.toast(dit); }
  milieu() { const ap = this.a.ap; return ap.plan.slice(ap.wp).filter(p => p.er); }
  ajoute(b) { // à l'endroit qui rallonge le moins
    const a = this.a, f = a.f, M = this.milieu(), t = a.arr ? a.arr.t : b, L = [f, ...M, t]; let k = 0, s = 1e12; const d = (p, q) => between(p.x, p.y, q.x, q.y).d; for (let i = 0; i < L.length - 1; i++) { const v = d(L[i], b) + d(b, L[i + 1]) - d(L[i], L[i + 1]); if (v < s) { s = v; k = i; } } M.splice(k, 0, etape(b)); this.refait(M, `${b.id} ajouté à la route`);
  }
  retire(i) { const p = this.a.ap.plan[i]; this.refait(this.milieu().filter(q => q !== p), `${p.id} retiré de la route`); }
  direct(b, i) { const a = this.a, ap = a.ap; if (i < 0) { this.refait([etape(b), ...this.milieu()], `Route directe vers ${b.id}`); i = ap.plan.findIndex(p => p.id === b.id); } else a.ui.toast(`Route directe vers ${b.id}`); if (a.f.onGround) return; ap.direct(i); if (ap.latOn && ap.lat !== 'LOC') ap.lat = 'NAV'; }

  attente(p, sg) { // circuit d'attente ; en vol aux instruments, le contrôle doit l'accepter
    const a = this.a, ap = a.ap, c = a.atc, ok = () => { if (!ap.tr.attend(p, sg)) return a.ui.toast('Attente impossible ici', 1); if (ap.latOn && ap.lat !== 'LOC') ap.lat = 'NAV'; a.ui.toast(`Attente sur ${p.id}, virages à ${sg > 0 ? 'droite' : 'gauche'}, ${a.f.d.alt > 14000 * FT ? 'branches de 1 min 30' : "branches d'une minute"}`); this.liste(1); }; if (c.on && !c.vfr && !a.f.onGround) { const m = c.attente(p, sg, ok); if (m) a.ui.toast(m, 1); } else ok();
  }

  // ---------- départ et arrivée publiés ----------
  publies() {
    const a = this.a, ap = a.ap, s = a.f.s, pr = a.proc, d = ap.tr.dep; if (!pr || !a.arr || s.fam === 'dr400') return ''; const sol = a.f.onGround && !a.f.touch, B = a.arr.A, c = ap.proc || {}, sel = (g, L, v, t) => L.length ? `<label class="pu"><span>${t}</span><select data-pr="${g}"><option value="">Aucun, route du simulateur</option>${[...new Map(L.map(p => [p.n, p])).values()].sort((x, y) => x.n < y.n ? -1 : 1).map(p => `<option ${p.n === v ? 'selected' : ''}>${esc(p.n)}</option>`).join('')}</select></label>` : '';
    const h = (sol && d && d.ap !== B.id ? sel('sid', pr.possibles(d.ap, 'sid', d.rw, s), c.sid, `Départ, piste ${esc(d.rw)}`) : '') + (ap.plan.slice(ap.wp).some(p => p.k !== 'A') ? sel('star', pr.possibles(B.id, 'star', a.arr.t.name, s), c.star, `Arrivée, piste ${esc(a.arr.t.name)}`) : ''); return h && h + `<p>Procédures publiées par le SIA, cycle du ${pr.date()}. Ne pas utiliser pour un vrai vol.</p>`;
  }
  choisit(e) { const a = this.a, ap = a.ap, c = a.atc, sol = a.f.onGround && !a.f.touch; ap.choix[e.dataset.pr] = e.value; if (sol) ap.perso = false; if (c.on && !c.vfr) c.route(); else planifie(a, { nav: 1 }); a.ui.toast(e.value ? `${e.dataset.pr === 'sid' ? 'Départ' : 'Arrivée'} ${e.value}` : 'Route calculée par le simulateur'); ap.tr.part(); this.liste(1); this.mv.draw(a.f, ap); }

  // ---------- liste des étapes ----------
  liste(force) {
    const e = $('mapf'), a = this.a, ap = a.ap; if (e.hidden) return; const L = ap.tr.etapes(), B = a.arr && a.arr.A;
    if (!$('pdL') || force) e.innerHTML = `<h2>Plan de vol</h2><p id="pdT"></p>${this.publies()}<div id="pdL"></div>${ap.plan.some((p, i) => p.k === 'A' && i < ap.plan.length - 1) ? '<p>Les étapes VT, VA, BA, CI et FF sont calculées par le simulateur. Ce ne sont pas les procédures publiées.</p>' : ''}${this.manuelle()}${this.radios()}<p>Touche une balise ou un point sur la carte pour l'ajouter, le retirer ou y aller directement.</p>`; if (!$('pdL')) return;
    $('pdT').textContent = L.length ? `Vers ${B ? B.name + ', piste ' + a.arr.t.name : 'la destination'}. ${Math.round(L[L.length - 1].d / NM)} NM, virages compris. ${texteRoute(ap.plan)}` : 'Aucune route. Choisis un terrain sur la carte.';
    const H = ap.tr.hold, pas = a.f.s.fuel > 5000 ? 100 : a.f.s.fuel > 400 ? 10 : 1; $('pdL').innerHTML = L.map(({ i, p, d, c, h, t, u }) => { const ref = p.k === 'P' && a.nav && a.nav.ref(p.x, p.y), der = i === ap.plan.length - 1; return `<button data-i="${i}" class="et${i === ap.wp ? ' on' : ''}"><b>${esc(p.id)}</b><span>${p3(c)}°</span><span>${dec(d / NM)} NM</span><span>${der ? 'piste ' + esc(a.arr ? a.arr.t.name : '') : niveau(h)}</span><span>${hh(a.hour + t / 3600)}</span><small>${H && H.p === p ? `Attente à ${H.sg > 0 ? 'droite' : 'gauche'}, axe ${p3(H.crs)}°. ` : ''}${p.f ? `${GENRE[p.k]} ${esc(p.nom)}, ${freq(p)}` : ref ? `Radiale ${p3(ref.r)} de ${esc(ref.b.id)} à ${dec(ref.d / NM)} NM` : der ? this.piste() : p.k === 'A' && QUOI[p.id.slice(0, 2)] || (p.sd || p.st ? 'Point publié' : 'Point de report')}${p.sd ? '. Départ ' + esc(p.sd) : p.st ? '. Arrivée ' + esc(p.st) : ''}${contrainte(p) ? ' : ' + contrainte(p) : ''}${p.via ? '. Voie ' + esc(p.via) : ''}. Reste ${Math.max(0, Math.round((a.f.fuel - u) / pas) * pas).toLocaleString('fr-FR')} kg</small></button>`; }).join(''); this.lis();
  }
  clic(e) { const b = e.target.closest('button'); if (!b) return; if (b.dataset.i !== undefined) { const p = this.a.ap.plan[+b.dataset.i]; if (!p) return; this.mv.follow = false; this.mv.z = Math.max(this.mv.z, 9); this.mv.x = p.x - $('mapf').offsetWidth / 2 * this.mv.res(); this.mv.y = p.y - (document.documentElement.classList.contains('tel') ? 70 : 0) * this.mv.res(); // au milieu de la partie visible
     this.fiche(this.a.nav && this.a.nav.b.find(q => q.id === p.id && q.k === p.k) || p); } else this.radioClic(b); }

  piste() { // moyen d'approche publié pour la piste choisie
    const a = this.a, i = a.arr && a.nav && a.nav.ilsDe(a.arr.A.id, a.arr.t.name); return i ? `${i.gs ? 'ILS' : 'Localizer sans plan de descente'} ${esc(i.id)}, ${(i.f / 1000).toFixed(2).replace('.', ',')} MHz${i.dme ? ', DME' : ''}` : 'Seuil de piste, sans ILS connu';
  }

  // approche VOR ou NDB à la main : balise, route et altitudes, calculées d'après la position des balises
  manuelle() {
    const a = this.a, q = a.arr && a.nav && approcheBalise(a.nav, a.arr.t); if (!q) return ''; const t = a.arr.t, r = v => (Math.round(v / 50) * 50).toLocaleString('fr-FR'), e = t.elev / FT, mini = e + (q.b.k === 'N' ? 700 : 500);
    return `<div class="rn"><h3>Approche ${q.b.k === 'N' ? 'NDB' : 'VOR'} à la main</h3><p>${esc(q.b.id)}, ${freq(q.b)}, route ${p3(q.crs)}°. ${q.avant ? `Passe la balise à ${r(e + q.a * 318 + 50)} ft, ${dec(q.a)} NM avant la piste, puis descends` : `Garde la balise devant toi, commence à descendre à 8 NM, depuis ${r(e + 8 * 318 + 50)} ft,`} de 320 ft par NM. Si tu ne vois pas la piste à ${r(mini)} ft, remets les gaz. Valeurs calculées par le simulateur, pas publiées.</p><button data-am="1" class="rs">Régler ${q.b.k === 'N' ? "l'ADF" : 'le VOR 1'}</button></div>`;
  }
  regleManuelle() { const a = this.a, q = approcheBalise(a.nav, a.arr.t), i = q.b.k === 'N' ? 2 : 0; a.radio.regle(i, q.b); if (!i) { const r = a.radio.r[0]; a.radio.route(0, q.crs - r.crs); } a.ui.toast(`${q.b.id} réglé, route ${p3(q.crs)}°`); }

  // ---------- récepteurs : même bloc sous la carte et dans le panneau du pilote automatique ----------
  radios() { return `<div class="rn"><h3>Radionavigation</h3>${[0, 1].map(i => `<div data-rl="${i}"><b>VOR ${i + 1}</b><span></span><button data-rc="${i}" data-d="-5" aria-label="VOR ${i + 1}, diminuer la route">−</button><i></i><button data-rc="${i}" data-d="5" aria-label="VOR ${i + 1}, augmenter la route">+</button><button data-ra="${i}">Auto</button></div>`).join('')}<div data-rl="2"><b>ADF</b><span></span><button data-ra="2">Auto</button></div><button data-rs="1" class="rs">Suivre la radiale du VOR 1</button></div>`; }
  lis() { // met à jour les lectures
    const R = this.a.radio, ap = this.a.ap; for (const e of document.querySelectorAll('[data-rl]')) { const i = +e.dataset.rl, r = i < 2 ? R.r[i] : R.adf, s = e.querySelector('span'), t = !r.b ? 'Aucune balise à portée' : `${r.b.id} ${freq(r.b)}` + (!r.ok ? ', hors de portée' : i === 2 ? `, au ${p3(r.brg)}°` : r.cone ? ', verticale balise' : `, radiale ${p3(r.rad)}${r.dmeOk ? `, ${dec(r.dme / NM)} NM` : ''}, ${Math.abs(r.ecart) < .5 ? "sur l'axe" : `axe à ${r.ecart > 0 ? 'gauche' : 'droite'}`}, ${r.to ? 'vers' : 'depuis'}`); if (s.textContent !== t) s.textContent = t; const c = e.querySelector('i'); if (c) c.textContent = r.b ? p3(r.crs) + '°' : ''; e.querySelector('[data-ra]').classList.toggle('on', r.auto); } for (const b of document.querySelectorAll('[data-rs]')) b.classList.toggle('on', ap.latOn && ap.lat === 'VOR');
  }
  radioClic(b) { const d = b.dataset, R = this.a.radio; if (d.rc) { R.r[+d.rc].auto = false; R.route(+d.rc, +d.d); } else if (d.am) this.regleManuelle(); else if (d.ra) R.regle(+d.ra, null); else if (d.rs) { const m = this.a.ap.radiale(); if (m) this.a.ui.toast(m, 1); } else return false; this.lis(); return true; }

  // route prévue, sur l'écran d'accueil
  apercu(F, T, id) { const N = this.a.nav; if (!N) return ''; const D = between(F.x, F.y, T.x, T.y).d / NM, bas = famille(id) === 'dr400'; if (D < (bas ? 22 : 45)) return ''; let L = N.route(F, T, { bas: bas || D < 90 }); if (!L.length) return ' Route directe.'; const B = L.filter(p => p.f).map(p => p.nom); return ` Route : ${texteRoute(L)}.${B.length ? ` Balises : ${B.join(', ')}.` : ''}`; }
}
