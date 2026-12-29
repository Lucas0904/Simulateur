// Relais de secours : quand deux réseaux refusent la liaison directe, les messages passent par des serveurs MQTT publics, sans compte.
// Tout est chiffré (AES-GCM) avec une clé tirée du code de la partie : les serveurs ne voient ni pseudo, ni position, ni code.
const SERV = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'], T = new TextEncoder(), D = new TextDecoder();
const long = n => { const o = []; do { let b = n % 128; n = n / 128 | 0; if (n) b |= 128; o.push(b); } while (n); return o; };
const texte = s => { const b = T.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
const trame = (t, ...L) => { let n = 0; for (const p of L) n += p.length; const l = long(n), u = new Uint8Array(1 + l.length + n); u[0] = t; u.set(l, 1); let k = 1 + l.length; for (const p of L) { u.set(p, k); k += p.length; } return u; };

export class Relais {
  constructor(sujet, secret, on, urls) { this.on = on; this.s = 'simfr/' + sujet; this.C = []; this.fin = false; this.vus = new Set(); this.cle = crypto.subtle.digest('SHA-256', T.encode('relais/' + secret)).then(h => crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt'])); (urls || SERV).forEach((u, i) => this.lie(i, u, 0)); }
  get ok() { return this.C.some(c => c && c.ok); }
  lie(i, url, n) {
    if (this.fin) return; let w; try { w = new WebSocket(url, 'mqtt'); } catch (e) { return; } w.binaryType = 'arraybuffer'; const c = this.C[i] = { w, ok: false }; let tampon = new Uint8Array(0);
    w.onopen = () => { w.send(trame(0x10, [0, 4, 77, 81, 84, 84, 4, 2, 0, 30], texte('sf' + [...crypto.getRandomValues(new Uint8Array(9))].map(b => b.toString(16).padStart(2, '0')).join('')))); c.p = setInterval(() => { if (w.readyState === 1) w.send(new Uint8Array([0xC0, 0])); }, 15000); };
    w.onmessage = e => { const m = new Uint8Array(e.data), a = new Uint8Array(tampon.length + m.length); a.set(tampon); a.set(m, tampon.length); let k = 0; while (a.length - k > 1) { let n = 0, f = 1, j = k + 1, b; do { if (j >= a.length) { n = -1; break; } b = a[j++]; n += (b & 127) * f; f *= 128; } while (b & 128); if (n < 0 || j + n > a.length) break; if (n > 65536) return w.close(); this.lit(c, a[k], a.subarray(j, j + n)); k = j + n; } tampon = a.slice(k); };
    w.onclose = () => { c.ok = false; clearInterval(c.p); if (!this.fin) setTimeout(() => this.lie(i, url, n + 1), Math.min(20000, 1500 * 1.7 ** n)); };
  }
  lit(c, t, p) {
    if (t >> 4 === 2) { if (p[1]) return c.w.close(); c.w.send(trame(0x82, [0, 1], texte(this.s), [0])); } else if (t >> 4 === 9) { c.ok = true; this.on.pret && this.on.pret(); } else if (t >> 4 === 3) this.recu(p.slice(2 + (p[0] << 8 | p[1])));
  }
  async recu(b) { // le même message arrive par plusieurs serveurs : on garde le premier
    if (b.length < 30 || b.length > 8192) return; const k = b.slice(0, 12).join(); if (this.vus.has(k)) return; this.vus.add(k); if (this.vus.size > 400) this.vus.delete(this.vus.values().next().value);
    try { const o = JSON.parse(D.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await this.cle, b.slice(12)))); if (!this.fin && o && typeof o.i === 'string' && o.i.length < 80) this.on.message(o); } catch (e) { }
  }
  async envoie(o) { if (!this.ok) return; const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await this.cle, T.encode(JSON.stringify(o)))), m = trame(0x30, texte(this.s), iv, c); for (const q of this.C) if (q && q.ok && q.w.readyState === 1 && q.w.bufferedAmount < 20000) q.w.send(m); }
  ferme() { this.fin = true; for (const c of this.C) if (c) { clearInterval(c.p); try { c.w.close(); } catch (e) { } } }
}
