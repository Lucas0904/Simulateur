// Contrôle d'accès : appels directs à Firebase (Authentication et Firestore), sans bibliothèque.
import { CFG } from './acces-config.js';

const E = CFG.emu, ID = (E ? E.auth + '/' : 'https://') + 'identitytoolkit.googleapis.com/v1/accounts:', TK = (E ? E.auth + '/' : 'https://') + 'securetoken.googleapis.com/v1/token', DOCS = `projects/${CFG.projet}/databases/(default)/documents`, FS = (E ? E.base : 'https://firestore.googleapis.com') + '/v1/' + DOCS;
export const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans I, L, O, 0 ni 1, faciles à confondre
export const norme = s => String(s || '').trim().replace(/\s+/g, ' ').normalize('NFC').toLowerCase();
export const propre = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const souple = s => norme(s).normalize('NFD').replace(/[^a-z0-9]/g, '') || norme(s); // sans accents, espaces ni ponctuation
export const joli = c => c.slice(0, 4) + '-' + c.slice(4);
const NETS = 'ACDEFHJKMNPRTWXY479'; // nouveaux codes : aucun couple qui se ressemble (3 et 8, B et 8, 5 et S, 2 et Z, 6 et G, U et V)
export function nouveauCode() { let s = ''; while (s.length < 8) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 247) s += NETS[b % 19]; } return s; } // 247 = 13 × 19 : tirage égal
export const voisins = c => [...c].flatMap((x, i) => ['38B', '5S', '2Z', '6G', 'QG', 'UV'].filter(g => g.includes(x)).flatMap(g => [...g].filter(y => y !== x).map(y => c.slice(0, i) + y + c.slice(i + 1)))); // un seul caractère mal lu

// e.code : 0 pas de réseau, sinon le statut du serveur ; e.motif : le mot de Firebase
async function appel(url, o = {}) {
  let r, j = null; const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
  try { r = await fetch(url, { ...o, cache: 'no-store', signal: c.signal }); j = await r.json().catch(() => null); } catch (e) { throw Object.assign(new Error('réseau'), { code: 0, motif: '' }); } finally { clearTimeout(t); }
  if (!r.ok) { const x = (Array.isArray(j) ? j[0] : j) || {}; throw Object.assign(new Error('refus'), { code: r.status, motif: x.error && (x.error.message || x.error) || '' }); }
  return j;
}
const json = b => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
const lit = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

// Une connexion gardée sur l'appareil. Les clés ne commencent pas par sf- : la sauvegarde des Réglages ne les emporte pas.
export class Session {
  constructor(cle) { this.k = cle; this.s = lit(cle); }
  get uid() { return this.s && this.s.uid; }
  garde(r, uid, id, dure) { this.s = { r, uid }; this.id = id; this.fin = Date.now() + (dure - 120) * 1000; localStorage.setItem(this.k, JSON.stringify(this.s)); }
  oublie() { this.s = this.id = null; localStorage.removeItem(this.k); }
  async anonyme() { if (this.s) return; const j = await appel(ID + 'signUp?key=' + CFG.cle, json({ returnSecureToken: true })); this.garde(j.refreshToken, j.localId, j.idToken, +j.expiresIn); }
  async connecte(email, password) { const j = await appel(ID + 'signInWithPassword?key=' + CFG.cle, json({ email, password, returnSecureToken: true })); this.garde(j.refreshToken, j.localId, j.idToken, +j.expiresIn); }
  async jeton() {
    if (this.id && Date.now() < this.fin) return this.id; if (!this.s) throw Object.assign(new Error('refus'), { code: 401, motif: '' });
    try { const j = await appel(TK + '?key=' + CFG.cle, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: this.s.r }) }); this.garde(j.refresh_token, j.user_id, j.id_token, +j.expires_in); return this.id; }
    catch (e) { if (/TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN/.test(e.motif)) { this.oublie(); e.code = 401; } else if (e.code) e.code = 503; throw e; }
  }
  async fs(chemin, o = {}) { return appel(FS + chemin, { ...o, headers: { ...o.headers, Authorization: 'Bearer ' + await this.jeton() } }); }
  async lire(chemin) { return objet(await this.fs('/' + chemin)); }
  async liste(col) { const L = []; let p = ''; do { const j = await this.fs(`/${col}?pageSize=300${p && '&pageToken=' + encodeURIComponent(p)}`); L.push(...(j.documents || []).map(objet)); p = j.nextPageToken || ''; } while (p); return L; }
  ecrit(writes) { return this.fs(':commit', json({ writes })); }
}
const val = v => typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : { stringValue: v };
const brut = v => 'integerValue' in v ? +v.integerValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(brut) : Object.values(v)[0];
const objet = d => ({ id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, brut(v)])) });
const nom = c => DOCS + '/' + c;
export const W = {
  cree: (c, o) => ({ update: { name: nom(c), fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])) }, updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }),
  pose: (c, o, plus) => ({ update: { name: nom(c), fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])) }, updateMask: { fieldPaths: Object.keys(o) }, ...(plus ? { updateTransforms: plus } : {}) }),
  ote: c => ({ delete: nom(c) }),
};
