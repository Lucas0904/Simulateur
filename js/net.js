// Partie privée entre amis : les appareils se parlent directement (WebRTC), sans serveur à nous.
// Des relais publics servent seulement à la mise en relation, chiffrée avec une clé tirée du code de la partie.
const LET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', APP = 'lucas0904.github.io/Simulateur';
export const PROTO = 1, MAX = 8;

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
  // on : { join(id), leave(id), hello(id, objet), state(id, tableau), error(code) }
  constructor(on) { this.on = on; this.room = null; this.n = 0; }
  async open(code) {
    const n = ++this.n; if (!globalThis.RTCPeerConnection || !globalThis.crypto || !crypto.subtle) throw new Error('webrtc');
    const [lib, [id, password]] = await Promise.all([import('../vendor/trystero.min.js'), keys(code)]); if (n !== this.n) return;
    const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('relais'); // essais sur l'ordinateur
    const r = this.room = lib.joinRoom({ appId: APP, password, identity: 'none', maxUsers: MAX, maxReceiveBytes: 65536, relayConfig: { warnOnRelayFailure: false, ...(local ? { urls: [local] } : { redundancy: 7 }) } }, id), mine = f => (...a) => { if (this.room === r) f(...a); };
    this.sockets = lib.getRelaySockets; r.onError(mine(e => this.on.error(e.code)));
    this.h = r.makeAction('hello'); this.s = r.makeAction('state');
    this.h.onMessage(mine((d, c) => this.on.hello(c.peerId, d))); this.s.onMessage(mine((d, c) => this.on.state(c.peerId, d)));
    r.onPeerJoin(mine(c => this.on.join(c.peerId)), { replay: true }); r.onPeerLeave(mine(c => this.on.leave(c.peerId)));
    const me = await r.getSelf(); if (this.room === r) this.id = me.peerId;
  }
  async close() { this.n++; const r = this.room; this.room = null; this.busy = 0; if (r) await r.leave().catch(() => { }); }
  get relays() { try { return Object.values(this.sockets()).filter(s => s && s.readyState === 1).length; } catch (e) { return 0; } }
  hello(o, target) { if (this.room) this.h.send(o, target ? { target } : undefined).catch(() => { }); }
  state(a) { // si le réseau est saturé, mieux vaut sauter une position que les empiler
    const t = performance.now(); if (!this.room || this.busy && t - this.busy < 600) return; this.busy = t; const r = this.room; this.s.send(a).catch(() => { }).finally(() => { if (this.room === r) this.busy = 0; });
  }
}
