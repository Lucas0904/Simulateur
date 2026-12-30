import { Relais } from './relais.js';
// Partie privée entre amis : les appareils se parlent directement (WebRTC), sans serveur à nous.
// Des relais publics servent seulement à la mise en relation, chiffrée avec une clé tirée du code de la partie.
const LET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', APP = 'lucas0904.github.io/Simulateur';
export const PROTO = 2, MAX = 8;

export function newCode() { let s = ''; while (s.length < 8) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) s += LET[b % 31]; } return s.slice(0, 4) + '-' + s.slice(4); }
export function readCode(t) { // accepte le code avec ou sans tiret, ou le lien entier
  const s = String(t || ''), m = s.match(/ami=([^&\s]+)/i), c = (m ? m[1] : s).toUpperCase().replace(/[^0-9A-Z]/g, '');
  return c.length === 8 && [...c].every(l => LET.includes(l)) ? c.slice(0, 4) + '-' + c.slice(4) : null;
}
async function keys(code) { // calcul volontairement lent : le nom vu par les relais ne permet pas de retrouver le code
  const T = new TextEncoder(), k = await crypto.subtle.importKey('raw', T.encode(code), 'PBKDF2', false, ['deriveBits']);
  const b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: T.encode('simu-france/' + PROTO), iterations: 400000 }, k, 512)), h = [...b].map(v => v.toString(16).padStart(2, '0')).join('');
  return [h.slice(0, 64), h.slice(64)];
}

export class Net {
  // on : { join(id), leave(id), hello(id, objet), state(id, tableau, parRelais), error(code) }
  // Deux chemins à la fois : la liaison directe (la plus rapide) et le relais chiffré, qui prend le dessus dès qu'elle manque.
  constructor(on) { this.on = on; this.room = null; this.n = 0; this.P = new Map(); }
  pair(id) { let p = this.P.get(id); if (!p) { if (this.P.size >= MAX - 1) return null; this.P.set(id, p = { lien: false, td: -1e9, tr: -1e9, me: false, tm: -1e9, mq: false }); this.on.join(id); } return p; }
  direct(p) { return p.lien && performance.now() - p.td < 2500; } // la liaison directe apporte vraiment quelque chose
  async open(code) {
    const n = ++this.n; if (!globalThis.crypto || !crypto.subtle) throw new Error('webrtc'); const q = new URLSearchParams(location.search), vrai = q.get('vrai'), local = vrai === null && /^(localhost|127\.0\.0\.1)$/.test(location.hostname), now = () => performance.now();
    const [id, password] = await keys(code); if (n !== this.n) return; this.id = [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, '0')).join('');
    this.R = new Relais(id.slice(0, 40), password, { pret: () => this.bat(), message: (o, lent) => { if (n !== this.n || o.i === this.id) return; if (o.k === 'b') { const p = this.P.get(o.i); if (p && !p.lien) { this.P.delete(o.i); this.on.leave(o.i); } return; } const neuf = !this.P.has(o.i), p = this.pair(o.i); if (!p) return; p.tr = now(); if (!lent) p.tm = now(); if (o.k === 'h') { if (Array.isArray(o.m)) p.mq = o.m.includes(this.id); else if (!lent) p.mq = true; p.me = Array.isArray(o.d) && o.d.includes(this.id); this.on.hello(o.i, o.o); if (neuf) this.bat(); } else if (o.k === 's' && !this.direct(p)) this.on.state(o.i, o.o, 1); else if (o.k === 'T') this.on.trafic(o.i, o.o); else if (o.k === 'S' && Array.isArray(o.o) && !this.direct(p) && now() - p.tm > 3000) for (const a of o.o.slice(0, 10)) this.on.state(o.i, a, 2); } }, local ? [q.get('mqtt')].filter(Boolean) : vrai === 'nostr' ? [] : null, local ? [q.get('nostr')].filter(Boolean) : null);
    this.tm = setInterval(() => { this.bat(); for (const [i, p] of this.P) if (!p.lien && now() - p.tr > 14000) { this.P.delete(i); this.on.leave(i); } }, 2000);
    if (globalThis.RTCPeerConnection && !q.has('sansdirect')) this.ouvre(n, id, password, local && q.get('relais')).catch(e => { console.warn('Liaison directe', e); }); else if (!local) return;
  }
  async ouvre(n, id, password, relais) { // liaison directe ; les identifiants des deux chemins sont reliés par le premier message
    const lib = await import('../vendor/trystero.min.js'); if (n !== this.n) return; const N = new Map(), now = () => performance.now();
    const r = this.room = lib.joinRoom({ appId: APP, password, identity: 'none', maxUsers: MAX, maxReceiveBytes: 65536, relayConfig: { warnOnRelayFailure: false, ...(relais ? { urls: [relais] } : { redundancy: 7 }) } }, id), mine = f => (...a) => { if (this.room === r) f(...a); };
    this.sockets = lib.getRelaySockets; r.onError(mine(e => { if (e.code === 'room-full' || !this.R.ok) this.on.error(e.code); })); this.h = r.makeAction('hello'); this.tf = r.makeAction('trafic'); this.tf.onMessage(mine((d, c) => { const i = N.get(c.peerId); if (i && this.P.has(i)) this.on.trafic(i, d); })); this.s = r.makeAction('state');
    this.h.onMessage(mine((d, c) => { if (!d || typeof d.i !== 'string' || d.i.length > 80 || d.i === this.id) return; N.set(c.peerId, d.i); const p = this.pair(d.i); if (!p) return; p.lien = true; p.td = now(); this.on.hello(d.i, d.o); }));
    this.s.onMessage(mine((d, c) => { const i = N.get(c.peerId), p = i && this.P.get(i); if (p) { p.td = now(); this.on.state(i, d, 0); } }));
    r.onPeerJoin(mine(c => { this.h.send({ i: this.id, o: this.der }, { target: c.peerId }).catch(() => { }); }), { replay: true });
    r.onPeerLeave(mine(c => { const i = N.get(c.peerId), p = i && this.P.get(i); N.delete(c.peerId); if (!p) return; p.lien = false; if (now() - p.tr > 7000) { this.P.delete(i); this.on.leave(i); } }));
  }
  lent() { return !this.P.size || [...this.P.values()].some(p => !p.mq && !(p.me && p.lien)); } // un ami au moins ne m'entend ni en direct ni par MQTT
  etat(id) { const p = this.P.get(id); return !p ? '' : this.direct(p) || p.lien ? 'liaison directe' : performance.now() - p.tm < 6000 ? 'par relais' : 'par relais lent'; }
  bat() { const t = performance.now(), v = this.lent() && t - (this.tb || -1e9) > 1900; if (v) this.tb = t; if (this.R && this.der) this.R.envoie({ m: [...this.P].filter(([, p]) => t - p.tm < 6000).map(([i]) => i),  i: this.id, k: 'h', o: this.der, d: [...this.P].filter(([, p]) => this.direct(p)).map(([i]) => i) }, v ? 3 : 1); }
  async close() { this.n++; clearInterval(this.tm); const r = this.room, R = this.R; this.room = this.R = null; this.busy = 0; this.P.clear(); if (R) { R.envoie({ i: this.id, k: 'b' }, 3).finally(() => R.ferme()); } if (r) await r.leave().catch(() => { }); }
  get relays() { try { return Object.values(this.sockets()).filter(s => s && s.readyState === 1).length; } catch (e) { return 0; } }
  tresLent() { return !!this.P.size && this.lent(); }
  trafic(o) { // avions virtuels communs, ou demande au joueur qui les simule
    if (this.R && [...this.P.values()].some(p => !(p.me && p.lien))) this.R.envoie({ i: this.id, k: 'T', o }, this.tresLent() ? 3 : 1); if (this.room && this.tf) this.tf.send(o).catch(() => { }); }
  hello(o) { this.der = o; this.bat(); if (this.room && this.h) this.h.send({ i: this.id, o }).catch(() => { }); }
  state(a) { // si le réseau est saturé, mieux vaut sauter une position que les empiler
    const t = performance.now(); if (this.R && this.P.size && this.lent()) { const B = this.B = this.B || []; if (!B.length || a[0] - B[B.length - 1][0] > 230) B.push([...a]); if (t - (this.tS || 0) > 1000) { this.tS = t; this.R.envoie({ i: this.id, k: 'S', o: B.slice(-6) }, 2); this.B = []; } } if (this.R && t - (this.ts || 0) > 190 && [...this.P.values()].some(p => !p.me || !p.lien)) { this.ts = t; this.R.envoie({ i: this.id, k: 's', o: a }); } if (!this.room || !this.s || this.busy && t - this.busy < 600) return; this.busy = t; const r = this.room; this.s.send(a).catch(() => { }).finally(() => { if (this.room === r) this.busy = 0; });
  }
}
