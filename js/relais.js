// Relais de secours : quand deux réseaux refusent la liaison directe, les messages passent par des serveurs publics, sans compte.
// Deux familles : MQTT (cinq messages par seconde) et, si les deux joueurs n'ont aucun serveur MQTT en commun, Nostr (un paquet par seconde). shiftr, eclipse et Nostr utilisent le port 443, ouvert sur tous les réseaux.
// Tout est chiffré (AES-GCM) avec une clé tirée du code de la partie : les serveurs ne voient ni pseudo, ni position, ni code.
const SERV = ['wss://public:public@public.cloud.shiftr.io/', 'wss://mqtt.eclipseprojects.io/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'],
  NOSTR = ['wss://relay.primal.net', 'wss://relay.nostr.net', 'wss://relay.snort.social', 'wss://nostr.data.haus', 'wss://yabu.me', 'wss://relay.nostr.com'], KIND = 24711, hex = b => [...b].map(v => v.toString(16).padStart(2, '0')).join(''), T = new TextEncoder(), D = new TextDecoder();
const long = n => { const o = []; do { let b = n % 128; n = n / 128 | 0; if (n) b |= 128; o.push(b); } while (n); return o; };
const texte = s => { const b = T.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
const trame = (t, ...L) => { let n = 0; for (const p of L) n += p.length; const l = long(n), u = new Uint8Array(1 + l.length + n); u[0] = t; u.set(l, 1); let k = 1 + l.length; for (const p of L) { u.set(p, k); k += p.length; } return u; };

export class Relais {
  constructor(sujet, secret, on, urls, nostr) { this.on = on; this.s = 'simfr/' + sujet; this.C = []; this.fin = false; this.vus = new Set(); this.cle = crypto.subtle.digest('SHA-256', T.encode('relais/' + secret)).then(h => crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt'])); (urls || SERV).forEach((u, i) => this.lie(i, u, 0)); this.N = []; import('../vendor/schnorr.min.js').then(m => { if (this.fin) return; this.sch = m.schnorr; const k = m.schnorr.keygen(); this.sk = k.secretKey; this.pk = hex(k.publicKey); (nostr || NOSTR).forEach((u, i) => this.nostr(i, u, 0)); }).catch(() => { }); }
  get ok() { return this.rapide || this.N.some(c => c && c.ok); }
  get rapide() { return this.C.some(c => c && c.ok); }
  get nb() { return [...this.C, ...this.N].filter(c => c && c.ok).length; }
  nostr(i, url, n) {
    if (this.fin) return; let w; try { w = new WebSocket(url); } catch (e) { return; } const c = this.N[i] = { w, ok: false }, t = setTimeout(() => { if (!c.ok) w.close(); }, 12000);
    w.onopen = () => { w.send(JSON.stringify(['REQ', 'sf', { kinds: [KIND], '#x': [this.s], since: Math.floor(Date.now() / 1000) - 5 }])); c.ok = true; this.on.pret && this.on.pret(); };
    w.onmessage = e => { try { if (e.data.length > 16384) return; const m = JSON.parse(e.data); if (m[0] === 'EVENT' && m[2] && typeof m[2].content === 'string') this.recu(Uint8Array.from(atob(m[2].content), q => q.charCodeAt(0)), true); else if (m[0] === 'CLOSED') w.close(); } catch (x) { } };
    w.onclose = () => { clearTimeout(t); const k = c.ok ? 0 : n + 1; c.ok = false; if (!this.fin) setTimeout(() => this.nostr(i, url, k), Math.min(30000, 3000 * 1.7 ** k)); };
  }
  lie(i, url, n) {
    if (this.fin) return; let w, c; try { const U = new URL(url), a = U.username; c = { ok: false }; c.a = a && [texte(a), texte(U.password)]; U.username = U.password = ''; w = new WebSocket(U.href, 'mqtt'); } catch (e) { return; } w.binaryType = 'arraybuffer'; c.w = w; this.C[i] = c; let tampon = new Uint8Array(0); const garde = setTimeout(() => { if (!c.ok) w.close(); }, 12000);
    w.onopen = () => { w.send(trame(0x10, [0, 4, 77, 81, 84, 84, 4, c.a ? 0xC2 : 2, 0, 30], texte('sf' + [...crypto.getRandomValues(new Uint8Array(9))].map(b => b.toString(16).padStart(2, '0')).join('')), ...(c.a || []))); c.p = setInterval(() => { if (w.readyState === 1) w.send(new Uint8Array([0xC0, 0])); }, 15000); };
    w.onmessage = e => { const m = new Uint8Array(e.data), a = new Uint8Array(tampon.length + m.length); a.set(tampon); a.set(m, tampon.length); let k = 0; while (a.length - k > 1) { let n = 0, f = 1, j = k + 1, b; do { if (j >= a.length) { n = -1; break; } b = a[j++]; n += (b & 127) * f; f *= 128; } while (b & 128); if (n < 0 || j + n > a.length) break; if (n > 65536) return w.close(); this.lit(c, a[k], a.subarray(j, j + n)); k = j + n; } tampon = a.slice(k); };
    w.onclose = () => { clearTimeout(garde); clearInterval(c.p); const k = c.ok ? 0 : n + 1; c.ok = false; if (!this.fin) setTimeout(() => this.lie(i, url, k), Math.min(20000, 1500 * 1.7 ** k)); };
  }
  lit(c, t, p) {
    if (t >> 4 === 2) { if (p[1]) return c.w.close(); c.w.send(trame(0x82, [0, 1], texte(this.s), [0])); } else if (t >> 4 === 9) { c.ok = true; this.on.pret && this.on.pret(); } else if (t >> 4 === 3) this.recu(p.slice(2 + (p[0] << 8 | p[1])));
  }
  async recu(b, lent) { // le même message arrive par plusieurs serveurs : on garde le premier
    if (b.length < 30 || b.length > 8192) return; const k = b.slice(0, 12).join(); if (this.vus.has(k)) return; this.vus.add(k); if (this.vus.size > 400) this.vus.delete(this.vus.values().next().value);
    try { const o = JSON.parse(D.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await this.cle, b.slice(12)))); if (!this.fin && o && typeof o.i === 'string' && o.i.length < 80) this.on.message(o, !!lent); } catch (e) { }
  }
  async envoie(o, voie = 1) { // 1 : MQTT, 2 : Nostr, 3 : les deux
    if (!this.ok) return; const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await this.cle, T.encode(JSON.stringify(o)))); if (voie & 2) this.publie(iv, c).catch(() => { }); if (!(voie & 1)) return; const m = trame(0x30, texte(this.s), iv, c); for (const q of this.C) if (q && q.ok && q.w.readyState === 1 && q.w.bufferedAmount < 20000) q.w.send(m); }
  async publie(iv, c) {
    const L = this.N.filter(q => q && q.ok && q.w.readyState === 1 && q.w.bufferedAmount < 20000); if (!L.length) return; const u = new Uint8Array(iv.length + c.length); u.set(iv); u.set(c, iv.length);
    const e = { pubkey: this.pk, created_at: Math.floor(Date.now() / 1000), kind: KIND, tags: [['x', this.s]], content: btoa(String.fromCharCode(...u)) }, h = new Uint8Array(await crypto.subtle.digest('SHA-256', T.encode(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])))); e.id = hex(h); e.sig = hex(this.sch.sign(h, this.sk)); const m = JSON.stringify(['EVENT', e]); for (const q of L) if (q.w.readyState === 1) q.w.send(m);
  }
  ferme() { this.fin = true; for (const c of [...this.C, ...this.N]) if (c) { clearInterval(c.p); try { c.w.close(); } catch (e) { } } }
}
