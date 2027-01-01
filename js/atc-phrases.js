// Phraséologie : une même phrase s'écrit à l'écran et se prononce à la radio.
// Les phrases portent des repères {genre valeur} : {h270} cap, {n8000} altitude ou niveau, {r26R} piste, {f119255} fréquence, {k220} vitesse,
// {x4521} transpondeur, {q1018} QNH, {w250/12/25} vent, {pOKASI} point, {eK} lettre ATIS, {d1130} chiffres isolés, {yA N3} voies, {m380} mètres, {i} indicatif.
const FR = ['zéro', 'unité', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'], EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'niner'];
export const ALPHA = { A: 'Alpha', B: 'Bravo', C: 'Charlie', D: 'Delta', E: 'Echo', F: 'Foxtrot', G: 'Golf', H: 'Hotel', I: 'India', J: 'Juliett', K: 'Kilo', L: 'Lima', M: 'Mike', N: 'November', O: 'Oscar', P: 'Papa', Q: 'Quebec', R: 'Romeo', S: 'Sierra', T: 'Tango', U: 'Uniform', V: 'Victor', W: 'Whiskey', X: 'X-ray', Y: 'Yankee', Z: 'Zoulou' };
export const TA = 5000; // altitude de transition en région parisienne, appliquée partout
export const p3 = v => String(Math.round(((v % 360) + 360) % 360) || 360).padStart(3, '0');
export const mhz = (f, en) => (f / 1000).toFixed(3).replace('.', en ? '.' : ',');
const dig = (s, en) => [...String(s)].map(c => c >= '0' && c <= '9' ? (en ? EN : FR)[+c] : ALPHA[c.toUpperCase()] || c).join(' ');
const cent = (v, en) => { // 3500 : trois mille cinq cents
  const m = Math.floor(v / 1000), c = Math.round(v % 1000 / 100), N = en ? EN : FR; if (en) return [m ? (m < 10 ? N[m] : dig(m, 1)) + ' thousand' : '', c ? N[c] + ' hundred' : ''].filter(Boolean).join(' ') || 'zero';
  return [m ? (m > 1 ? (m < 10 ? N[m] : m) + ' ' : '') + 'mille' : '', c ? (c > 1 ? N[c] + ' cents' : 'cent') : ''].filter(Boolean).join(' ') || 'zéro';
};
const SIDE = { L: ['gauche', 'left'], R: ['droite', 'right'], C: ['centre', 'center'] };
const nf = (v, en) => Math.round(v).toLocaleString(en ? 'en-GB' : 'fr-FR');
const G = { // genre : [à l'écran, à la voix]
  h: [(v, e) => (e ? 'heading ' : 'cap ') + p3(v), (v, e) => (e ? 'heading ' : 'cap ') + dig(p3(v), e)],
  c: [v => p3(v) + '°', (v, e) => dig(p3(v), e) + (e ? ' degrees' : ' degrés')],
  n: [(v, e) => +v > TA ? (e ? 'FL' : 'niveau ') + Math.round(v / 100) : nf(v, e) + (e ? ' ft' : ' pieds'), (v, e) => +v > TA ? (e ? 'flight level ' : 'niveau ') + (v % 10000 === 0 ? (+v === 10000 ? (e ? 'one hundred' : 'cent') : (e ? EN : FR)[v / 10000] + (e ? ' hundred' : ' cents')) : dig(Math.round(v / 100), e)) : cent(v, e) + (e ? ' feet' : ' pieds')],
  z: [(v, e) => nf(v, e) + (e ? ' ft' : ' pieds'), (v, e) => cent(Math.round(v / 100) * 100, e) + (e ? ' feet' : ' pieds')],
  r: [(v, e) => v.replace(/[LRC]$/, c => ' ' + SIDE[c][e ? 1 : 0]), (v, e) => dig(v.replace(/[LRC]$/, ''), e) + (SIDE[v.slice(-1)] ? ' ' + SIDE[v.slice(-1)][e ? 1 : 0] : '')],
  f: [(v, e) => mhz(+v, e), (v, e) => { const [a, b] = (v / 1000).toFixed(3).split('.'); return dig(a, e) + (e ? ' decimal ' : ' décimale ') + dig(b.endsWith('00') ? b[0] : b, e); }],
  k: [(v, e) => v + (e ? ' kt' : ' nœuds'), (v, e) => dig(v, e) + (e ? ' knots' : ' nœuds')],
  x: [v => v, (v, e) => dig(v, e)], q: [v => 'QNH ' + v, (v, e) => (e ? 'Q N H ' : 'QNH ') + dig(v, e)],
  w: [(v, e) => { const [d, k, g] = v.split('/'); return +k < 1 ? (e ? 'wind calm' : 'vent calme') : `${e ? 'wind' : 'vent'} ${p3(d)}° ${k}${g ? (e ? ' gusting ' : ' rafales ') + g : ''} ${e ? 'kt' : 'nœuds'}`; }, (v, e) => { const [d, k, g] = v.split('/'); return +k < 1 ? (e ? 'wind calm' : 'vent calme') : `${e ? 'wind' : 'vent'} ${dig(p3(d), e)} ${e ? 'degrees' : 'degrés'}, ${dig(k, e)}${g ? (e ? ', gusting ' : ', rafales ') + dig(g, e) : ''} ${e ? 'knots' : 'nœuds'}`; }],
  p: [v => v, (v, e) => /^[A-Z]{2,5} \d[A-Z]$/.test(v) ? `${v.length > 7 ? v[0] + v.slice(1, -3).toLowerCase() : v.slice(0, -3).split('').join(' ')} ${dig(v.slice(-2, -1), e)} ${ALPHA[v.slice(-1)]}` : ({ LGL: "L'Aigle", EVX: 'Évreux' })[v] || (/^[A-Z]{5}$/.test(v) ? v[0] + v.slice(1).toLowerCase() : v)],
  e: [v => ALPHA[v], v => ALPHA[v]], d: [v => v, (v, e) => dig(v, e)],
  y: [v => v.split(' ').join(', '), (v, e) => v.split(' ').map(x => dig(x, e)).join(', ')],
  m: [(v, e) => nf(v, e) + ' m', (v, e) => (v >= 1000 ? cent(v, e) : v % 100 ? dig(v, e) : cent(v, e)) + (e ? ' metres' : ' mètres')],
};
// indicatif : { nom: 'France Sim', num: '417' } ou { imm: 'F-GSIM' }
export function indicatif(cs, en, dit, court) {
  if (cs.imm) { const s = court ? cs.imm[0] + cs.imm.slice(-2) : cs.imm.replace('-', ''); return dit ? [...s].map(c => c === 'F' && !en ? 'Fox' : ALPHA[c]).join(' ') : court ? s[0] + '-' + s.slice(1) : cs.imm; }
  return dit ? `${cs.nom} ${dig(cs.num, en)}` : `${cs.nom} ${cs.num}`;
}
export function dire(t, en, dit, cs, court) { // texte affiché, ou texte à prononcer
  const s = t.replace(/\{(\w)([^}]*)\}/g, (_, g, v) => g === 'i' ? indicatif(cs, en, dit, court) : (G[g] ? G[g][dit ? 1 : 0](v, en) : v));
  return s.replace(/^.|[.?!] \p{Ll}/gu, m => m.toUpperCase());
}
// Mauvais collationnement plausible : une seule valeur change.
export function fausser(t, rnd = Math.random) {
  const L = [...t.matchAll(/\{([hnrfkxq])([^}]*)\}/g)]; if (!L.length) return null; const m = L[Math.floor(rnd() * L.length)], [all, g, v] = m, pm = rnd() < .5 ? -1 : 1; let w = v;
  if (g === 'h') w = p3(+v + pm * (rnd() < .5 ? 10 : 20)); if (g === 'n') { const s = +v > 10000 ? 2000 : 1000; w = +v + pm * s < 1000 ? +v + s : +v + pm * s; } if (g === 'k') w = +v + pm * 20; if (g === 'q') w = +v + pm * 10;
  if (g === 'f') w = +v + pm * 100; if (g === 'x') { const c = [...v], i = Math.floor(rnd() * 3); [c[i], c[i + 1]] = [c[i + 1], c[i]]; w = c.join(''); if (w === v) w = v.slice(0, 3) + (+v[3] + 1) % 8; }
  if (g === 'r') w = /[LR]$/.test(v) ? v.slice(0, -1) + (v.endsWith('L') ? 'R' : 'L') : String((+v.replace(/\D/g, '') + 17) % 36 + 1).padStart(2, '0');
  return t.slice(0, m.index) + `{${g}${w}}` + t.slice(m.index + all.length);
}
