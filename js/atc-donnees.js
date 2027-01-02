// Contrôle aérien : fréquences, pistes en service, points d'entrée et de sortie.
// Sources et parts estimées : docs/ATC.md. Fréquences en kHz.
import { antilles } from './antilles.js';
import { lonToX, latToY, wrap180, between, NM } from './geo.js';
const S = (role, f, fr, en) => ({ role, f, nom: [fr, en] });
const P = (id, la, lo) => ({ id, x: lonToX(lo[0] + lo[1] / 60 + lo[2] / 3600), y: latToY(la[0] + la[1] / 60 + la[2] / 3600) });
export const PT = Object.fromEntries([ // points publiés (AIP ENR 4.4 et aides radio)
  P('AGOPA', [48, 5, 0], [2, 0, 35]), P('ERIXU', [48, 5, 0], [2, 15, 35]), P('OLZOM', [48, 9, 20.1], [2, 15, 53.2]), P('MONOT', [48, 5, 0], [2, 27, 26]), P('LATRA', [48, 5, 0], [2, 31, 0]), P('OKASI', [48, 5, 0], [2, 46, 40]), P('PILUL', [48, 5, 0], [3, 2, 53]), P('DORDI', [48, 13, 12], [2, 47, 31]),
  P('BUBLI', [48, 46, 17.8], [4, 9, 0]), P('BAXIR', [48, 47, 26], [3, 52, 11.7]), P('LANVI', [48, 18, 42], [5, 47, 50]), P('RANUX', [49, 8, 19.6], [4, 21, 41.5]), P('DIKOL', [49, 8, 15], [4, 2, 57]), P('NURMO', [49, 49, 34], [2, 45, 19]), P('OPALE', [49, 53, 59.1], [1, 53, 6.3]), P('ATREX', [49, 47, 7], [2, 22, 7]), P('LGL', [48, 47, 26.2], [0, 31, 49]), P('EVX', [49, 1, 54.1], [1, 13, 15.1]),
  P('MOPAR', [49, 17, 30.2], [1, 45, 26.2]), P('LORNI', [49, 25, 9.9], [3, 27, 5]), P('OKIPA', [48, 36, 40.7], [3, 33, 48.6]), P('BANOX', [48, 34, 27.1], [1, 30, 19.8]), P('VEBEK', [49, 16, 7], [3, 40, 59]), P('ODILO', [48, 14, 30.3], [1, 34, 17.9]), P('MOLBA', [48, 17, 42.1], [3, 3, 46.6]),
].map(p => [p.id, p]));
const SUD = ['AGOPA', 'ERIXU', 'LATRA', 'OKASI', 'PILUL'];
export const TERRAINS = {
  LFPG: {
    nom: ['de Gaulle', 'de Gaulle'], tfc: 1,
    // face à l'ouest ou à l'est : doublet nord et doublet sud
    ouest: { dep: ['27L', '26R'], arr: ['27R', '26L'] }, est: { dep: ['09R', '08L'], arr: ['09L', '08R'] }, cap: 265,
    sid: { nord: ['NURMO', 'OPALE', 'ATREX', 'DIKOL', 'RANUX', 'EVX'], sud: [...SUD.filter(x => x !== 'LATRA'), 'BUBLI', 'LANVI', 'BAXIR', 'LGL'] },
    iaf: ['MOPAR', 'LORNI', 'OKIPA', 'BANOX'], inter: { '27R': 5000, '26L': 4000, '09L': 4000, '08R': 5000 }, niv: { MOPAR: 12000, LORNI: 13000, OKIPA: 11000, BANOX: 14000 },
    trafic: { A: 121930, B: 121640, C: 121930, D: 121640, E: 121930, F: 121580, J: 121880, K: 121680, L: 121680, I: 131605 },
    u: { atis: [128230, 127130], del: { nord: 121730, sud: 121840 }, tfc: 121580, sol: { nord: 121810, sud: 121610 }, tour: { nord: 119255, sud: 120905 }, dep: { nord: 133380, sud: 124355 }, app: { nord: 121155, sud: 119855 }, fin: { nord: 125830, sud: 118155 } },
  },
  LFPO: {
    nom: ['Orly', 'Orly'], ouest: { dep: ['24'], arr: ['25'] }, est: { dep: ['07'], arr: ['06'] }, cap: 250,
    sid: { sud: [...SUD, 'BUBLI', 'BAXIR', 'DIKOL', 'NURMO', 'OPALE', 'LGL', 'EVX'] }, iaf: ['ODILO', 'MOLBA', 'VEBEK'], inter: { 25: 3000, '06': 4000 }, niv: { ODILO: 11000, MOLBA: 10000, VEBEK: 11000 },
    u: { atis: [126505, 131355], del: 121555, sol: 121705, tour: 118705, dep: 127755, app: 118855, fin: 123880 },
  },
};
const NOMS = { TFFR: 'Raizet', TFFF: 'Martinique', TFFG: 'Grand Case', TFFJ: 'Saint-Barth', TNCM: 'Juliana', TBPB: 'Adams', TAPA: 'V. C. Bird', TKPK: 'Bradshaw', TLPL: 'Hewanorra', TLPC: 'George Charles', TVSA: 'Argyle', TGPY: 'Grenade', TDPD: 'Douglas-Charles', LFPB: 'Le Bourget', LFPN: 'Toussus', LFPZ: 'Saint-Cyr', LFPV: 'Villacoublay', LFPT: 'Pontoise', LFSB: 'Bâle', LFLL: 'Lyon', LFLY: 'Bron', LFPM: 'Melun', LFPL: 'Lognes', LFPX: 'Chavenay', LFPK: 'Coulommiers', LFMN: 'Nice', LFMD: 'Cannes', LFML: 'Provence', LFBO: 'Toulouse', LFBD: 'Bordeaux', LFLJ: 'Courchevel', LFLS: 'Grenoble', LFLG: 'Versoud', LFMT: 'Montpellier', LFLC: 'Clermont', LFRB: 'Brest', LFLP: 'Annecy', LFLB: 'Chambéry' };
const APPS = { LFPB: 'de Gaulle', LFPN: 'Orly', LFPV: 'Orly', LFRB: 'Iroise', LFBD: 'Aquitaine', LFML: 'Provence', LFLP: 'Chambéry', LFSB: 'Bâle' };
export const nomDe = A => TERRAINS[A.id] ? TERRAINS[A.id].nom[0] : NOMS[A.id] || String(A.city || A.name).split(/[,/(]/)[0].trim();

let FQ = {}; export const frequences = async () => { try { FQ = await (await fetch('data/frequences.json')).json(); } catch (e) { FQ = {}; } }; export const poser = o => { FQ = o; };
const ROLE = { del: ['Prévol', 'Delivery'], tfc: ['Trafic', 'Apron'], sol: ['Sol', 'Ground'], tour: ['Tour', 'Tower'], dep: ['Départ', 'Departure'], app: ['Approche', 'Approach'], fin: ['Approche', 'Director'], afis: ['Information', 'Information'], auto: ['', 'Traffic'], atis: ['ATIS', 'ATIS'] };
export const cote = (A, rw) => A.id === 'LFPG' ? /^(09|27)/.test(rw || '') ? 'nord' : 'sud' : 'sud';
// Organisme d'un aérodrome pour un rôle donné, ou null s'il n'existe pas.
export function organe(A, role, rw, porte) {
  const T = TERRAINS[A.id], n = nomDe(A), mk = (f, r = role, nn = n) => ({ ...S(r, f, `${nn} ${ROLE[r][0]}`.trim(), `${nn} ${ROLE[r][1]}`.trim()), ap: A });
  if (T) { let f = T.u[role]; if (role === 'tfc') { if (!T.tfc) return null; f = T.trafic[(porte || '')[0]] || f; } if (f === undefined) return null; if (Array.isArray(f)) f = f[0]; return mk(typeof f === 'object' ? f[cote(A, rw)] : f); }
  const q = FQ[A.id] || {}; if (role === 'auto') return mk((q.auto || q.afis || [123500])[0]);
  if (role === 'fin') return q.app && q.app[1] ? mk(q.app[1], 'app', APPS[A.id] || n) : null;
  if (role === 'afis' && q.tour) return null; return q[role] ? mk(q[role][0], role, role === 'app' || role === 'dep' ? APPS[A.id] || n : n) : null;
}
export const atisDe = (A, en) => { const T = TERRAINS[A.id], q = FQ[A.id]; return T ? T.u.atis[en ? 1 : 0] : q && q.atis ? q.atis[0] : null; };
export const service = A => organe(A, 'tour') ? 'tour' : organe(A, 'afis') ? 'afis' : 'auto';
// Centres en route : limites très simplifiées. Fréquences indicatives.
const ACC = { paris: S('acc', 132100, 'Paris Contrôle', 'Paris Control'), reims: S('acc', 134405, 'Reims Contrôle', 'Reims Control'), brest: S('acc', 129505, 'Brest Contrôle', 'Brest Control'), bordeaux: S('acc', 125105, 'Bordeaux Contrôle', 'Bordeaux Control'), marseille: S('acc', 126155, 'Marseille Contrôle', 'Marseille Control'), piarco: S('acc', 123700, 'Piarco Contrôle', 'Piarco Control'), sanjuan: S('acc', 134300, 'San Juan Contrôle', 'San Juan Center') };
export const centre = (la, lo) => ACC[antilles(la, lo) ? la > 17.4 && lo < -62 ? 'sanjuan' : 'piarco' : lo > 4.2 && la > 47.3 ? 'reims' : la < (lo > 2.3 ? 47.3 : 46.7) ? (lo > 2.3 ? 'marseille' : 'bordeaux') : lo < .1 ? 'brest' : 'paris'];
// Point de la liste le mieux placé pour aller vers une destination, ou en venir.
export const meilleur = (A, ids, x, y) => { let b = null, s = 1e9; for (const id of ids) { const p = PT[id], q = between(A.x, A.y, p.x, p.y), r = between(p.x, p.y, x, y), v = (q.d + r.d) / NM; if (v < s) { s = v; b = p; } } return b; };
export const ecartCap = (a, b) => Math.abs(wrap180(a - b));
// Turbulence de sillage, catégories RECAT-EU : distance en finale (NM) et temps au décollage (s).
export const SILLAGE = { a350: 'B', a320: 'D', falcon8x: 'E', tbm930: 'F', dr400: 'F', dr500: 'F', ask21: 'F', ec130: 'F', rafale: 'E', atr72: 'E', dhc6: 'F', cl415: 'E', b737: 'D', b777: 'B', a380: 'A' };
const DI = { A: { A: 3, B: 4, C: 5, D: 5, E: 6, F: 8 }, B: { B: 3, C: 4, D: 4, E: 5, F: 7 }, C: { C: 3, D: 3, E: 4, F: 6 }, D: { F: 5 }, E: { F: 4 }, F: { F: 3 } }, TE = { A: { B: 100, C: 120, D: 140, E: 160, F: 180 }, B: { D: 100, E: 120, F: 140 }, C: { D: 80, E: 100, F: 120 }, D: { F: 120 }, E: { F: 100 }, F: { F: 80 } };
export const espace = (av, ap) => Math.max(3, (DI[SILLAGE[av] || 'D'] || {})[SILLAGE[ap] || 'D'] || 3), attente = (av, ap) => (TE[SILLAGE[av] || 'D'] || {})[SILLAGE[ap] || 'D'] || 60;
