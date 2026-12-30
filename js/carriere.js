// Mode carrière : licences à passer en vol, contrats selon la ville et la réputation, primes, grades et carnet de vol.
import { PLANES, famille } from './planes.js';
import { WX } from './content.js';
import { VILLE } from './ligne.js';
const nf = n => Math.round(n).toLocaleString('fr-FR'), eur = n => nf(n) + ' €', hh = h => { const m = Math.round(((h % 24 + 24) % 24) * 60) % 1440; return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; }, plur = (n, s) => `${nf(n)} ${s}${n > 1 ? 's' : ''}`, alea = (g => () => (g = (g * 16807) % 2147483647) / 2147483647);

// Licences, dans l'ordre : prix de la formation, vols et réputation demandés, examen (mission en vol) et note minimale.
export const LIC = {
  dr400: { n: 'Licence de pilote privé', prix: 0, vols: 0, rep: 0, min: 55, ex: 'Un tour de piste complet à Toussus-le-Noble.', p: { from: 'LFPN', to: 'LFPN', start: 'rwy', wx: 'beau', hour: 10 }, d: 'Examen : décolle, fais un tour de piste et repose-toi à Toussus-le-Noble. Finale à 65 kt.' },
  tbm930: { n: 'Licence professionnelle et vol aux instruments, TBM 930', prix: 1500, vols: 4, rep: 25, min: 50, ex: 'Une approche aux instruments sous les nuages à Tours.', p: { from: 'LFOT', to: 'LFOT', start: 'f10', wx: 'couvert', hour: 14 }, d: 'Examen : approche aux instruments à Tours, nuages bas et pluie. Finale à 85 kt, volets LDG.' },
  atr72: { n: 'Qualification ATR 72-600', prix: 3000, vols: 7, rep: 35, min: 50, ex: 'Une arrivée sous la pluie à Bastia.', p: { from: 'LFKB', to: 'LFKB', start: 'f10', wx: 'couvert', hour: 15 }, d: 'Examen : arrivée sous les nuages à Bastia, entre mer et montagne. Volets 30 et train sorti avant 1 000 ft, finale à 111 kt.' },
  falcon8x: { n: 'Qualification Falcon 8X', prix: 4500, vols: 9, rep: 40, min: 65, ex: 'Un atterrissage par vent de travers à Bordeaux.', p: { from: 'LFBD', to: 'LFBD', rwTo: '23', start: 'f10', wx: 'nuages', wind: [310, 20], hour: 16 }, d: 'Examen : vent de travers de 20 nœuds à Bordeaux, piste 23. Garde le nez dans le vent, puis aligne-toi juste avant le toucher.' },
  a320: { n: 'Qualification A320', prix: 9000, vols: 15, rep: 55, min: 60, ex: 'Une approche avec un moteur en panne à Toulouse.', p: { from: 'LFBO', to: 'LFBO', start: 'f10', wx: 'nuages', hour: 11, panne: 1 }, d: 'Examen : le moteur 1 est en panne. Pose-toi à Toulouse avec le moteur restant.' },
  a350: { n: 'Qualification A350', prix: 20000, vols: 24, rep: 70, min: 70, ex: 'Une arrivée de nuit, sous la pluie et le vent, à Roissy.', p: { from: 'LFPG', to: 'LFPG', start: 'f10', wx: 'couvert', hour: 21, day: 285 }, d: 'Examen : arrivée de nuit à Roissy, pluie et vent. Finale à 140 kt environ.' },
};
const ORDRE = Object.keys(LIC), TAUX = { dr400: 1, dr500: 1.2, tbm930: 2.5, dhc6: 3, atr72: 4, falcon8x: 5, a320: 6, a350: 8, b737: 6, b777: 8.5, a380: 10 };
const GENRE = {
  pax: { n: 'Passagers', d: '', k: 1 }, vip: { n: 'Client exigeant', d: 'Confort de 90 demandé', k: 1.35, ok: q => q.conf >= 90 }, urg: { n: 'Transport médical urgent', d: "Arrivée à l'heure obligatoire", k: 1.5, ok: q => q.ret <= 5 }, fret: { n: 'Colis urgents', d: "Arrivée à l'heure obligatoire", k: 1.2, ok: q => q.ret <= 5 },
};
const PRIME = { beau: 1, voile: 1, nuages: 1.05, chaleur: 1.05, couvert: 1.15, bancs: 1.15, neige: 1.25, brouillard: 1.3, orage: 1.4, tempete: 1.4 };
const NEUF = () => ({ eur: 300, rep: 20, lic: {}, lieu: 'LFPN', vols: 0, min: 0, pax: 0, jour: 1, faits: [], log: [] });

export class Carriere {
  constructor(app) { this.a = app; this.c = Object.assign(NEUF(), app.store.get('carriere', {})); this.sur = 0; }
  garde() { this.a.store.set('carriere', this.c); }
  grade() { const c = this.c, L = c.lic, n = id => c.log.filter(q => q.plane === id).length; return L.a350 ? n('a350') >= 5 ? 'Commandant de bord gros-porteur' : 'Officier pilote gros-porteur' : L.a320 ? n('a320') >= 6 && c.rep >= 65 ? 'Commandant de bord A320' : 'Officier pilote de ligne' : L.falcon8x ? "Commandant de bord d'affaires" : L.atr72 ? 'Copilote de ligne régionale' : L.tbm930 ? 'Pilote professionnel' : L.dr400 ? 'Pilote privé' : 'Élève pilote'; }
  contrats() { // offres du jour dans la ville où se trouve le pilote ; les mêmes tant que la journée n'est pas finie
    const c = this.c, r = alea(c.jour * 7919 + 17), O = [], F = { dr400: ['pax'], dr500: ['pax'], tbm930: ['pax', 'vip', 'urg', 'fret'], falcon8x: ['vip', 'pax', 'urg'], a320: ['pax'], a350: ['pax'], atr72: ['pax'], dhc6: ['pax', 'urg', 'fret'], b737: ['pax'], b777: ['pax'], a380: ['pax'] }; for (let i = 0; i < 9; i++) r();
    for (const id of [...ORDRE, 'dr500']) { if (!c.lic[famille(id)] || !this.a.ligne.bases(id).includes(c.lieu)) continue; const V = this.a.ligne.programme(id, c.lieu), m = Math.min(3, V.length), vu = new Set(); for (let i = 0; i < m; i++) { const N = V.filter(q => !vu.has(q.vers)); if (!N.length && i > 1) break; const U = N.length ? N : V, v = U[Math.floor(r() * U.length)]; V.splice(V.indexOf(v), 1); vu.add(v.vers); const g = F[id][Math.floor(r() * F[id].length)], W = famille(id) === 'dr400' ? ['beau', 'voile', 'nuages', 'beau', 'chaleur'] : ['beau', 'nuages', 'couvert', 'voile', 'nuages', 'bancs', 'neige', 'brouillard', ...(id === 'tbm930' ? [] : ['orage', 'tempete'])], hiver = r() < .5, wx = W[Math.floor(r() * (c.rep > 45 ? W.length : Math.min(5, W.length)))]; if (g === 'fret' || g === 'urg') { v.pax = Math.min(g === 'fret' ? 0 : 2, v.pax); this.a.ligne.plan(v); } O.push({ k: `${c.jour}-${id}-${i}`, v, g, wx, day: wx === 'neige' ? 15 : hiver ? 105 : 172, prix: Math.round((250 + v.nm * TAUX[id]) * GENRE[g].k * PRIME[wx] * (.85 + c.rep / 200) / 10) * 10 }); } }
    return O.filter(o => !o.v.trop);
  }
  html() {
    const c = this.c, G = this.grade(), next = ORDRE.find(id => !c.lic[id]), O = this.contrats(), L = c.log, l = (t, q) => `<dt>${t}</dt><dd>${q}</dd>`;
    const lic = id => { const q = LIC[id], ok = c.vols >= q.vols && c.rep >= q.rep, av = c.eur >= q.prix || c['pay-' + id]; return `<button class="mi" data-ca="ex" data-i="${id}" ${ok && av ? '' : 'disabled'}><em>${c['pay-' + id] ? 'Payée' : q.prix ? eur(q.prix) : 'Gratuit'}</em>${q.n}<small>${q.ex} Atterrissage à la main, au moins ${q.min} points sur 100.${ok && av ? '' : ` Demandé : ${plur(q.vols, 'vol')}, réputation ${q.rep}${av ? '' : ', ' + eur(q.prix)}.`}</small></button>`; };
    return `<h2>${G}</h2><dl class="lg">${l('Argent', eur(c.eur))}${l('Réputation', `${Math.round(c.rep)} sur 100`)}${l('Expérience', `${plur(c.vols, 'vol')}, ${Math.floor(c.min / 60)} h ${String(Math.round(c.min % 60)).padStart(2, '0')}`)}${l('Tu es à', VILLE[c.lieu] || c.lieu)}</dl>
      ${next ? `<h2>${next === 'dr400' ? 'Pour commencer' : 'Prochaine licence'}</h2>${lic(next)}` : ''}
      ${c.lic.dr400 ? `<h2>Contrats du jour ${c.jour}</h2>${O.length ? O.map((o, i) => `<button class="mi" data-ca="vol" data-i="${i}"><em>${eur(o.prix)}</em>${VILLE[o.v.vers]}<small>${GENRE[o.g].n}, ${PLANES[o.v.plane].short}. ${o.g === 'fret' ? '' : plur(o.v.pax, 'passager') + ', '}${nf(o.v.nm)} NM, départ ${hh(o.v.std)} UTC. ${WX[o.wx].n}.${GENRE[o.g].d ? ' ' + GENRE[o.g].d + '.' : ''}</small></button>`).join('') : `<p>Aucun contrat ici aujourd'hui.</p>`}<div class="ch" style="margin-top:8px"><button data-ca="jour">Passer au jour suivant</button></div>
      <h2>Changer de ville en passager</h2><select id="cav" aria-label="Ville"><option value="">Choisir une ville (90 €)</option>${[...new Set(ORDRE.filter(id => c.lic[id]).flatMap(id => this.a.ligne.bases(id)))].filter(b => b !== c.lieu).map(b => `<option value="${b}">${VILLE[b] || b}</option>`).join('')}</select>` : '<p>Passe cet examen pour recevoir tes premiers contrats. Dans les autres onglets, tous les avions restent libres.</p>'}
      ${L.length ? `<h2>Carnet de vol</h2>${L.slice(0, 12).map(q => `<p>Jour ${q.j}. ${q.ex ? `${q.ex} : réussie.` : `${VILLE[q.de]} vers ${VILLE[q.vers]}, ${PLANES[q.plane].short}, ${q.note} points, ${eur(q.eur)}.`}</p>`).join('')}` : ''}${c.vols || c.lic.dr400 ? `<div class="ch" style="margin-top:16px"><button data-ca="raz">${this.sur ? 'Toucher encore pour tout effacer' : 'Recommencer la carrière'}</button></div>` : ''}`;
  }
  lie() { const s = document.getElementById('cav'); if (s) s.onchange = () => { const c = this.c; if (!s.value) return; if (c.eur < 90) { this.a.ui.toast('Pas assez d\'argent pour ce voyage', 1); s.value = ''; return; } c.eur -= 90; c.lieu = s.value; c.jour++; c.faits = []; this.garde(); this.a.ui.home(); }; }
  clic(d) {
    const c = this.c, u = this.a.ui; if (d.ca !== 'raz') this.sur = 0;
    if (d.ca === 'raz') { if (!this.sur) this.sur = 1; else { this.sur = 0; this.c = NEUF(); this.garde(); } return u.home(); }
    if (d.ca === 'jour') { c.jour++; c.faits = []; this.garde(); u.lt = null; return u.home(); }
    if (d.ca === 'ex') { const q = LIC[d.i]; if (!c['pay-' + d.i]) { c.eur -= q.prix; c['pay-' + d.i] = 1; this.garde(); } const m = { t: 'Examen, ' + q.n, d: q.d, to: q.p.to, exam: d.i, p: d.i, lv: 2 }; return this.a.fly({ plane: d.i, day: 172, ...q.p }, m); }
    if (d.ca === 'vol') { const o = this.contrats()[+d.i]; if (o) this.a.ligne.lance({ ...o.v, contrat: o }, { wx: o.wx, day: o.day }); }
  }
  examen(r, id) { // appelé à l'arrêt ; rend la phrase du bilan
    const q = LIC[id], c = this.c; if (!r.good) return `Examen non validé : il fallait se poser à ${VILLE[q.p.to] || q.p.to}. La formation reste payée, tu peux recommencer.`; if (r.pa) return "Examen non validé : coupe le pilote automatique avant l'arrondi, l'atterrissage se fait à la main. Tu peux recommencer."; if (q.p.start === 'rwy' && r.t < 150) return 'Examen non validé : il faut faire un vrai tour de piste avant de se poser. Tu peux recommencer.'; if (r.sc < q.min) return `Examen non validé : ${q.min} points demandés. La formation reste payée, tu peux recommencer.`;
    if (!c.lic[id]) { c.lic[id] = 1; c.rep = Math.min(100, c.rep + 5); c.log.unshift({ j: c.jour, ex: q.n, plane: id }); if (id !== 'dr400') { const B = this.a.ligne.bases(id); if (!B.includes(c.lieu)) c.lieu = B[0]; } c.jour++; c.faits = []; this.garde(); } return `Examen réussi : ${q.n}. De nouveaux contrats t'attendent à ${VILLE[c.lieu]}, dans l'onglet Carrière.`;
  }
  fin(o, q) { // contrat terminé : prime, réputation, déplacement
    const c = this.c, g = GENRE[o.g], ok = !g.ok || g.ok(q), bon = q.vers === o.v.vers, k = !bon ? 0 : Math.min(1.2, .5 + q.note / 100 * .7) * (ok ? 1 : .5), gain = Math.round(o.prix * k / 10) * 10, dr = !bon ? -5 : (q.note >= 90 ? 4 : q.note >= 75 ? 2 : q.note >= 60 ? .5 : -3) + (ok ? g.ok ? 1 : 0 : -2), G0 = this.grade();
    c.eur += gain; c.rep = Math.max(0, Math.min(100, c.rep + dr)); c.vols++; c.min += Math.max(1, q.h); c.pax += q.pax; if (VILLE[q.vers]) c.lieu = q.vers; c.log.unshift({ j: c.jour, plane: q.plane, de: q.de, vers: q.vers, note: q.note, eur: gain }); c.log.length = Math.min(c.log.length, 200); c.faits.push(o.k); c.jour++; c.faits = []; this.garde(); const G = this.grade();
    return [['Prime du contrat', `${eur(gain)}, prévue ${eur(o.prix)}`], ['Réputation', `${Math.round(c.rep)} sur 100, ${dr >= 0 ? '+' : '−'}${String(Math.abs(dr)).replace('.', ',')}`], ...(ok ? [] : [['Condition du contrat', 'non tenue : ' + g.d.toLowerCase()]]), ...(G !== G0 ? [['Nouveau grade', G]] : [])];
  }
  casse() { const c = this.c; c.rep = Math.max(0, c.rep - 12); c.eur = Math.max(0, c.eur - 500); c.jour++; c.faits = []; this.garde(); this.a.ui.toast('Accident pendant un contrat : réputation en baisse et 500 € de frais.', 1, 7000); }
}
