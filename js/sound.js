// Sons : enregistrements réels bouclés et mélangés selon le régime, la vitesse et la place de la caméra.
// Les sons synthétisés d'origine prennent le relais tant que les enregistrements ne sont pas chargés.
import * as THREE from 'three';
import { clamp, lerp } from './geo.js';
import { Alarmes } from './alarmes.js';
import { tours } from './planes.js';
import { Ecoute, SOL, SON } from './ecoute.js';

const T = (x, ...p) => { if (x <= p[0]) return p[1]; for (let i = 2; i < p.length; i += 2) if (x <= p[i]) return lerp(p[i - 1], p[i + 1], (x - p[i - 2]) / (p[i] - p[i - 2])); return p[p.length - 1]; };
const COMMON = ['roule', 'roulex', 'toucher', 'pneu', 'pluie', 'tirette', 'clic', 'x-idle', 'x-dist', 'x-rumble', 'dr-ext', 'vent'], CALLS = [2500, 1000, 500, 400, 300, 200, 100, 50, 40, 30, 20, 10, 5].map(n => 'v-' + n);
const JET = ['c-idle', 'c-idle2', 'c-spool', 'c-hum', 'c-comb', 'c-comb2', 'c-rev', 'x-idle', 'x-idler', 'x-spool', 'x-low', 'x-rumble', 'x-dist', 'x-rev', 'vent', 'air', 'train', 'volets', 'levier', 'verrou'], GPWS = ['v-sink', 'v-pull', 'v-gear', 'v-flaps', 'v-bank', 'v-plan', 'v-dont', 'v-terrain', 'v-trop', 'v-trafic', 'v-cent', 'v-mini'];
const BANK = { dr400: ['dr-int', 'dr-ext', 'dr-helice', 'dr-vent', 'dr-decro', 'dr-volets', 'dr-arret', 'dr-lance'], tbm930: ['pt6', 'pt6-train', 'pt6-volets', 'vent', 'verrou', 'stall', ...GPWS], a320: [...JET, ...CALLS, ...GPWS, 'v-retard', 'stall', 'criquet', 'crc', 'ap-off'], falcon8x: [...JET, ...CALLS, ...GPWS], rafale: JET };
BANK.a350 = BANK.a380 = BANK.a320; BANK.b737 = BANK.b777 = [...JET, ...CALLS, ...GPWS, 'stall', 'crc']; BANK.dhc6 = BANK.cl415 = ['pt6', 'pt6-train', 'pt6-volets', 'vent', 'verrou', 'stall']; BANK.ec130 = ['he-int', 'he-ext', 'he-fen', 'he-ral', 'he-tur', 'he-lance', 'he-slap', 'dr-vent']; BANK.atr72 = ['pt6', 'pt6-train', 'pt6-volets', 'vent', 'verrou', 'stall', 'criquet', 'crc', 'ap-off', ...CALLS, ...GPWS];
const SOUFFLANTE = { a320: [18, 65, 1], a350: [22, 45, .9], falcon8x: [24, 110, .5], tbm930: [5, 33.33, 1], dhc6: [3, 36.7, 1], cl415: [4, 20, 1], atr72: [6, 20, 1], b737: [18, 70, .9], b777: [22, 39, 1], a380: [24, 48, .9] }; // aubes de la soufflante ou pales de l'hélice, tours par seconde à 100 %, force du bourdonnement
const TONE = { a320: 1, a350: .8, falcon8x: 1.17, rafale: 1.1, b737: 1.04, b777: .74, a380: .78 }; // hauteur du son : plus grave pour les grosses soufflantes
const IOS = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || /Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
const INSIDE = { cockpit: 1, aile: 1 };

export class Sound {
  constructor() { this.on = true; this.voice = true; this.said = {}; this.buf = {}; this.loops = {}; this.prev = {}; this.al = new Alarmes(); this.or = new Ecoute(); this.voix = new Map(); }
  start() {
    this.session(); if (!this.watch) { // après la synthèse vocale, un appel ou Siri, iOS laisse le son coupé : on le surveille et on le relance
      this.watch = setInterval(() => this.guard(), 300); const t = () => this.touch(); for (const e of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(e, t, true); document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); }); addEventListener('pageshow', () => this.wake());
    }
    if (this.a) { this.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const a = this.a = new A(); this.out = a.createGain(); this.out.gain.value = 0; const cp = a.createDynamicsCompressor(); this.out.connect(cp); cp.connect(a.destination);
    const n = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = n.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = .96 * b + .04 * w; d[i] = w * .5 + b * 2.2; }
    const noise = (type, f, q) => { const s = a.createBufferSource(); s.buffer = n; s.loop = true; const F = a.createBiquadFilter(); F.type = type; F.frequency.value = f; F.Q.value = q; const g = a.createGain(); g.gain.value = 0; s.connect(F); F.connect(g); g.connect(this.out); s.start(0, Math.random()); return { F, g }; }; const osc = (type, lp) => { const o = a.createOscillator(); o.type = type; const F = a.createBiquadFilter(); F.type = 'lowpass'; F.frequency.value = lp; const g = a.createGain(); g.gain.value = 0; o.connect(F); F.connect(g); g.connect(this.out); o.start(); return { o, F, g }; };
    this.wind = noise('bandpass', 500, .5); this.jet = noise('lowpass', 400, .3); this.roar = noise('lowpass', 160, .8); this.roll = noise('lowpass', 90, 1); this.w1 = osc('sine', 9000); this.w2 = osc('triangle', 6000); this.p1 = osc('sawtooth', 500); this.p2 = osc('square', 260); this.horn = osc('square', 2600); this.motor = osc('sawtooth', 700); this.horn.o.frequency.value = 780; this.motor.o.frequency.value = 180;
  }

  // --- reprise après une coupure
  session(again) { try { const n = navigator.audioSession; if (n) { if (again) n.type = 'auto'; n.type = 'playback'; } } catch (e) { } } // le son sort même en mode silencieux
  resume() { try { const p = this.a.resume(); p && p.catch(() => { }); } catch (e) { } }
  wake() { if (this.a && this.a.state !== 'running') { this.bad = Math.max(1, this.bad || 0); this.resume(); } }
  talking() { // la synthèse n'annonce pas toujours sa fin : on recoupe avec son état, et on n'attend jamais plus de 25 s
    const u = this.utt; if (!u) return false; const now = performance.now(), q = speechSynthesis; if (q.speaking || q.pending) u.t = now; if (u.end || now - u.t > 900 || now - u.t0 > 25000) { this.utt = null; this.after(); return false; } return true;
  }
  after() { // fin d'une annonce : sur iOS, un arrêt puis une reprise rendent la sortie audio à la page
    if (!this.a) return; this.recall = true; if (!IOS) return this.wake(); const a = this.a; this.session(true); this.out.gain.cancelScheduledValues(0); const go = () => { if (this.a === a) this.resume(); }; try { if (a.state === 'running') a.suspend().then(go, go); else go(); } catch (e) { go(); } setTimeout(go, 400);
  }
  guard() {
    const a = this.a; if (!a || document.hidden) { this.ct = -1; return; } if (this.talking()) { this.ct = -1; this.bad = 0; return; }
    const dead = a.state !== 'running' || a.currentTime === this.ct; this.ct = a.currentTime; if (!dead) { this.bad = 0; return; } const n = this.bad = (this.bad || 0) + 1;
    if (a.state === 'closed' || n === 10 || n > 10 && n % 40 === 0) return this.rebuild(); if (n === 4) { this.session(true); if (a.state === 'running') { const go = () => this.a === a && this.resume(); a.suspend().then(go, go); return; } } this.resume();
  }
  touch() { // un geste donne toujours le droit de relancer le son
    if (!this.a || this.utt) return; if (this.bad > 4) this.rebuild(); else if (this.bad || this.recall || this.a.state !== 'running') { this.recall = false; this.resume(); }
  }
  rebuild() { // dernier recours : un contexte audio neuf, les enregistrements déjà lus sont gardés
    const old = this.a; for (const k in this.loops) this.stop(k); this.a = this.far = null; this.voix.clear(); this.quiet = false; this.ct = -1; try { old.close().catch(() => { }); } catch (e) { } this.session(true); this.start(); if (this.a && this.ready) this.muffle(); this.resume(); this.redone = (this.redone || 0) + 1;
  }
  muffle() { this.far = this.a.createBiquadFilter(); this.far.type = 'lowpass'; this.far.frequency.value = 18000; const a = this.a; this.pan = this.panneau(); this.sol = a.createDelay(.1); this.solG = a.createGain(); this.solG.gain.value = 0; this.far.connect(this.pan); this.far.connect(this.sol); this.sol.connect(this.solG); this.solG.connect(this.pan); this.pan.connect(this.out); }
  panneau() { const a = this.a; return a.createStereoPanner ? a.createStereoPanner() : a.createGain(); } // vieux iPad : au centre
  tourne(p, v) { if (p.pan) p.pan.setTargetAtTime(clamp(v, -1, 1) * .8, this.a.currentTime, .05); }

  // --- enregistrements
  async load(id) { // charge la banque de l'avion, libère les autres
    this.id = id; this.ready = false; for (const k in this.loops) this.stop(k); if (!this.a) return;
    try {
      const M = this.meta || (this.meta = await (await fetch('assets/sons/sons.json')).json()), L = [...COMMON, ...BANK[id]]; for (const k in this.buf) if (!L.includes(k)) delete this.buf[k];
      await Promise.all([...new Set(L)].filter(k => !this.buf[k]).map(async k => { const r = await fetch(`assets/sons/${k}.mp3`); if (!r.ok) throw new Error(k); const b = await r.arrayBuffer(); this.buf[k] = await new Promise((ok, no) => this.a.decodeAudioData(b, ok, no)); }).map(q => q.catch(e => console.warn('son', e.message))));
      if (!this.far) this.muffle(); this.fabrique(id);
      if (this.id === id && M && this.buf[BANK[id][0]]) this.ready = true;
    } catch (e) { console.warn('sons', e); }
  }
  fabrique(id) { // signaux simples et bourdonnement de soufflante, calculés une fois par avion
    const a = this.a, R = a.sampleRate, M = this.meta, faire = (k, s, fn) => { const n = Math.round(s * R), b = a.createBuffer(1, n, R), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = fn(i / R, i, n); this.buf[k] = b; M[k] = [0, s]; return d; }, si = (f, t) => Math.sin(2 * Math.PI * f * t);
    if (!this.buf.accord) { // accord parfait de do, tenu ; carillon à deux partiels qui s'éteint
      faire('accord', 1, t => .22 * (si(523, t) + si(659, t) + si(784, t)) + .05 * (si(1046, t) + si(1318, t))); faire('carillon', 1.1, t => Math.min(1, t * 400) * Math.exp(-t * 4.2) * (.5 * si(830, t) + .18 * si(1660, t) + .08 * si(2490, t)));
    }
    delete this.buf.scie; const F = SOUFFLANTE[id]; if (!F) return; // au-delà de la vitesse du son, chaque aube crée une onde de choc un peu différente : raies multiples de la vitesse de rotation
    let g = 7; const al = () => (g = (g * 16807) % 2147483647) / 2147483647, N = F[0], h = ['tbm930', 'dhc6', 'cl415', 'atr72'].includes(id) ? .12 : 1, A = Array.from({ length: N }, () => 1 + (al() - .55) * .9 * h), J = Array.from({ length: N }, () => (al() - .5) * .25 * h), tours = 8, s = tours / F[1]; let y = 0;
    const d = faire('scie', s, t => { const p = t * F[1] % 1 * N, i = Math.floor(p), q = clamp((p - i) * (1 + J[i]), 0, 1); return y += (A[i] * (1 - 2 * q) - y) * (h < 1 ? .05 : .35); }); let m = 0; for (const v of d) m += v / d.length; for (let i = 0; i < d.length; i++) d[i] = (d[i] - m) * .5;
  }
  loop(k, v, rate = 1, ext = false, src = k) { // volume et vitesse voulus ; la boucle ne tourne que si on l'entend
    const b = this.buf[src], t = this.a.currentTime; let l = this.loops[k]; if (!b) return; if (!l) { if (v < .004) return; const m = this.meta[src], s = this.a.createBufferSource(), g = this.a.createGain(); s.buffer = b; s.loop = true; s.loopStart = m[0]; s.loopEnd = m[0] + m[1]; g.gain.value = 0; s.connect(g); g.connect(ext ? ext.connect ? ext : this.far : this.out); s.start(0, m[0] + Math.random() * m[1]); l = this.loops[k] = { s, g, t }; }
    if (v >= .004) l.t = t; else if (t - l.t > 1.2) return this.stop(k); l.seen = this.n; l.g.gain.setTargetAtTime(v, t, .09); l.s.playbackRate.setTargetAtTime(clamp(rate, .2, 3), t, .06);
  }
  stop(k) { const l = this.loops[k]; if (!l) return; try { l.s.stop(); l.g.disconnect(); } catch (e) { } delete this.loops[k]; }
  play(k, v = 1, rate = 1) {
    const b = this.buf[k]; if (!b || !this.a || !this.on || this.mute) return false; let w = 0; if (this.dehors) { const X = this.dehors, c = k === 'toucher' || k === 'pneu'; if (c) { v *= X.k; w = X.w; } else if (/^(levier|clic|verrou|tirette)$/.test(k)) return true; else v *= .6; } /* dehors, on n'entend pas les leviers */ const s = this.a.createBufferSource(), g = this.a.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = v; s.connect(g); g.connect(this.out); s.start(this.a.currentTime + w); return true;
  }

  voixFr() { const V = speechSynthesis.getVoices().filter(v => /^fr.FR/.test(v.lang)), q = v => /premium|enhanced|améliorée/i.test(v.name + v.voiceURI) ? 3 : /Audrey|Aurélie|Thomas|Marie|Google|Natural/i.test(v.name) ? 2 : /Eloquence|Grandma|Grandpa|Rocko|Shelley|Flo|Sandy|Reed|Eddy/.test(v.name + v.voiceURI) ? 0 : 1; return V.sort((a, b) => q(b) - q(a))[0]; } // la plus naturelle des voix françaises de l'appareil
  say(t, lang = 'en-US', rate = 1.15) { if (!this.on || !this.voice || !('speechSynthesis' in window)) return; const u = new SpeechSynthesisUtterance(t); u.lang = lang; u.rate = rate; u.volume = .9; if (lang === 'fr-FR') { const V = this.voixFr(); if (V) u.voice = V; } const t0 = performance.now(), m = this.utt = { u, t0, t: t0 + 1500 }; u.onend = u.onerror = () => { if (this.utt === m) m.end = true; }; speechSynthesis.speak(u); }
  radio(t, lang, qui, fin) { // voix de la radio : un timbre par organisme, sans bip ni déclic (demande de Lucas)
    if (!this.on || !('speechSynthesis' in window)) return; let reste = '', h = 0; if (t.length > 170) { const i = t.indexOf('. ', 90); if (i > 0) { reste = t.slice(i + 2); t = t.slice(0, i + 1); } } for (const c of qui || '') h = (h * 31 + c.charCodeAt(0)) % 997; const V = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').startsWith(lang.slice(0, 2)) && !/Eloquence|Grandma|Grandpa|Rocko|Shelley|Flo|Sandy|Reed|Eddy|Bubbles|Zarvox|Trinoids/.test(v.name + v.voiceURI));
    const u = new SpeechSynthesisUtterance(t); u.lang = lang; if (V.length) u.voice = V[h % V.length]; u.rate = 1.12 + h % 5 * .02; u.pitch = .86 + h % 7 * .05; u.volume = 1; const t0 = performance.now(), m = this.utt = { u, t0, t: t0 + 1500 }; u.onend = u.onerror = () => { if (reste && this.on) return this.radio(reste, lang, qui, fin); fin && fin(); if (this.utt === m) m.end = true; }; speechSynthesis.speak(u);
  }
  petard(dist, choc) { // bombe d'artifice au loin, ou choc sourd contre la cellule
    const a = this.a; if (!a || !this.on || this.mute) return; const L = choc ? .35 : .9, n = Math.floor(a.sampleRate * L), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0); let z = 0; for (let i = 0; i < n; i++) { const t = i / a.sampleRate; z = .9 * z + .1 * (Math.random() * 2 - 1); d[i] = z * 5 * Math.exp(-t * (choc ? 16 : 6)) * Math.min(1, t * 400); }
    const s = a.createBufferSource(), F = a.createBiquadFilter(), g = a.createGain(); s.buffer = b; F.type = 'lowpass'; F.frequency.value = choc ? 420 : lerp(900, 200, clamp(dist / 5000, 0, 1)); g.gain.value = choc ? .9 : .5 / (1 + dist / 500); s.connect(F); F.connect(g); g.connect(this.out); s.start();
  }
  thunder(dist) { // coup sec si l'éclair est proche, long roulement sourd s'il est loin
    const a = this.a; if (!a || !this.on || this.mute) return; const r = clamp(dist / 12000, 0, 1), L = 2.2 + r * 3.5, n = Math.floor(a.sampleRate * L), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0), P = Array.from({ length: 7 }, (_, i) => [i ? Math.random() * L * .7 : 0, .25 + Math.random() * .75, .18 + Math.random() * .5 + r * .3]); let z = 0;
    for (let i = 0; i < n; i++) { const t = i / a.sampleRate; let e = 0; for (const [t0, g, k] of P) if (t > t0) e += g * Math.min(1, (t - t0) * lerp(90, 8, r)) * Math.exp(-(t - t0) / k); z = .97 * z + .03 * (Math.random() * 2 - 1); d[i] = (z * 5 + (Math.random() - .5) * (1 - r) * .5) * e * Math.min(1, (L - t) * 3); }
    const s = a.createBufferSource(), F = a.createBiquadFilter(), g = a.createGain(); s.buffer = b; F.type = 'lowpass'; F.frequency.value = lerp(2600, 160, Math.sqrt(r)); g.gain.value = lerp(.9, .16, Math.sqrt(r)) * .8; s.connect(F); F.connect(g); g.connect(this.out); s.start();
  }
  bip(pl, on, t) { // variomètre sonore : bips d'autant plus aigus et rapides que le planeur monte, son continu et grave quand il descend
    const a = this.a; if (!this.vb) { const o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; g.gain.value = 0; o.connect(g); g.connect(this.out); o.start(); this.vb = { o, g, p: 0 }; } const q = this.vb, v = pl.vario.te, dt = Math.min(.1, t - (q.t || t)); q.t = t; let k = 0;
    if (v > .1) { q.p = (q.p + dt * (1.6 + v * 1.1)) % 1; k = q.p < .5 ? 1 : 0; q.o.frequency.setTargetAtTime(430 + Math.min(6, v) * 130, t, .03); } else if (v < -2.2) { k = .5; q.o.frequency.setTargetAtTime(Math.max(150, 330 + v * 28), t, .05); } q.g.gain.setTargetAtTime(on ? k * .05 : 0, t, .012);
  }
  clic() { this.ready && this.play('clic', .45, 1.1); }
  thud(v) { if (!this.a) return; if (this.ready) { this.play('toucher', clamp(v * 1.1, .15, 1), .9 + Math.random() * .15); if ((this.gs || 0) > 15) this.play('pneu', clamp(this.gs / 90, .1, .6), .8 + Math.random() * .3); if (v < 1) return; } const a = this.a, o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(95, a.currentTime); o.frequency.exponentialRampToValueAtTime(32, a.currentTime + .25); g.gain.setValueAtTime(clamp(v, .1, .9), a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + .35); o.connect(g); g.connect(this.out); o.start(); o.stop(a.currentTime + .4); }
  synth(f, view, paused) {
    if (!this.a) return; const t = this.a.currentTime, S = (p, v, k = .08) => p.setTargetAtTime(v, t, k), d = f.d, s = f.s, inn = view === 'cockpit', e = f.eng.reduce((m, x) => m + (x.on && f.fuel > 0 ? x.n + .12 : 0), 0) / f.eng.length, ty = s.engines[0].type, k = inn ? .45 : 1; S(this.out.gain, this.on && !paused && !f.crashed ? .5 : 0, .15);
    S(this.wind.g.gain, clamp((d.cas / 320) ** 2 * (inn ? 1 : .6), 0, .9)); S(this.wind.F.frequency, 300 + d.cas * 4); S(this.roll.g.gain, f.onGround ? clamp(d.gs / 60, 0, .9) : 0);
    if (ty === 'jet') { const q = s.id === 'rafale' ? 1.6 : 1; S(this.jet.g.gain, e * .55 * k * q); S(this.jet.F.frequency, 250 + e * (inn ? 900 : 2600)); S(this.roar.g.gain, (e ** 2 * .7 + f.ab * 1.3) * (inn ? .6 : 1)); const N = s.id === 'a350' ? .7 : 1; S(this.w1.o.frequency, (300 + e * 2100) * N); S(this.w1.g.gain, e > .05 ? .018 * k * (1.2 - e * .5) : 0); S(this.w2.o.frequency, (120 + e * 480) * N); S(this.w2.g.gain, e * .03 * k); S(this.p1.g.gain, 0); S(this.p2.g.gain, 0); }
    else { const pi = ty === 'piston', rpm = pi ? 700 + e * 2000 : 1600 + Math.min(1, e * 5) * 400, bf = pi ? rpm / 60 * 2 : rpm / 60 * 5; const on = e > .01; S(this.p1.o.frequency, on ? bf : 20); S(this.p2.o.frequency, on ? bf / 2 : 20); S(this.p1.F.frequency, inn ? 260 + e * 320 : 500 + e * 1200); S(this.p1.g.gain, on ? (.10 + e * .22) : 0); S(this.p2.g.gain, on ? (pi ? .08 + e * .12 : .04) : 0); S(this.jet.g.gain, pi ? .02 : e * .16); S(this.jet.F.frequency, 900); S(this.w1.o.frequency, pi ? 60 : 1500 + e * 900); S(this.w1.g.gain, pi ? 0 : .012); S(this.w2.g.gain, 0); S(this.roar.g.gain, e * .25); }
    S(this.horn.g.gain, f.stall > .35 && !s.ligne && !f.onGround ? .09 : 0, .02); const mv = Math.abs(f.flap - f.flapPos) > .02 || f.gearPos > .01 && f.gearPos < .99; S(this.motor.g.gain, mv ? (inn ? .035 : .01) : 0);
  }
  update(f, view, paused, app) {
    if (!this.a) return; const id = f.s.helico ? 'ec130' : f.s.fam; if (this.id !== id) this.load(id); this.mute = paused; this.gs = f.d.gs; if (!this.ready) return this.synth(f, view, paused);
    const S = this, t = this.a.currentTime, d = f.d, s = f.s, inn = !!INSIDE[view], jet = !!TONE[id], P = this.prev; this.n = (this.n || 0) + 1;
    if (!this.quiet) { this.quiet = true; for (const n of [this.wind, this.jet, this.roll, this.w1, this.w2, this.p1, this.p2, this.horn, this.motor]) n.g.gain.setTargetAtTime(0, t, .2); }
    this.out.gain.setTargetAtTime(this.on && !paused && !f.crashed ? .55 : 0, t, .12);
    const roll = f.onGround ? clamp(d.gs / 45, 0, 1) : 0, moving = v => v > .01 && v < .99, flaps = Math.abs(f.flap - f.flapPos) > .02 && !(f.bloc && f.bloc.volets), gear = !s.fixedGear && moving(f.gearPos);
    // caméra : distance, effet Doppler, avant ou arrière de l'avion
    let k = 1, dop = 1, back = .5, E = f; const O = this.or, au = !!SOL[view] && app && !app.rep.on && (app.ts || 1) === 1; if (app) O.note(f, app.t); this.dehors = null;
    if (!inn && app) {
      const c = this.cv = this.cv || new THREE.Vector3(); c.copy(app.cam.position); const L = au ? O.retard(f, c, app.t) : O.point(f, c, 1, O.direct(f, app.t), null, 0), ref = 18 + s.b * .9;
      if (!L) { this.boum = 1; k = 0; } else { // plus vite que le son : rien n'arrive avant le cône
        if (this.boum && L.mach > 1) this.bang(L.D); this.boum = 0; k = ref / Math.max(ref, L.D); if (SOL[view]) dop = L.dop; back = L.back; if (au) { E = L; }
        this.far.frequency.setTargetAtTime(clamp(19000 * Math.exp(-L.D / 1100), 350, 19000), t, .1); this.tourne(this.pan, O.cote(app.cam, L.X, L.Y, L.Z));
        const g = f.d.gnd, he = Math.max(1.5, L.Y - g), ho = Math.max(1.5, c.y - g), del = (Math.hypot(L.D, 2 * Math.sqrt(he * ho)) - L.D) / SON; this.sol.delayTime.setTargetAtTime(Math.min(.09, del), t, .05); this.solG.gain.setTargetAtTime(SOL[view] && ho < 60 ? .45 * Math.exp(-del / .03) : 0, t, .2); // le sol renvoie le son un peu plus tard : le souffle « balaie » pendant un passage
        this.dehors = { k, w: au ? L.D / SON : 0 };
      }
    } else if (app) { this.tourne(this.pan, 0); this.solG.gain.setTargetAtTime(0, t, .1); this.boum = 0; }

    // moteurs
    if (jet) {
      const live = E.eng.filter(e => e.on && E.fuel > 0), part = E.eng.reduce((a, e) => a + (e.r > .02 ? e.r : 0), 0) / E.eng.length, n = live.reduce((a, e) => a + e.n, 0) / Math.max(1, live.length), n1 = live.length ? 19.5 + n ** .8 * 79 : 19.5 * E.eng.reduce((a, e) => Math.max(a, e.r), 0), n2 = n1 < 20.1 ? n1 * 3.49 : 70.2 + (n1 - 20.1) * .368, w = TONE[id], g = part * (inn ? lerp(.42, 1.05, n ** .7) : k), r = E.reverse && E.onGround ? T(n2, 30, 0, 70, .8, 100, 1) : 0;
      const I = inn ? g : 0, X = inn ? 0 : g; // courbes d'origine du modèle A320 (volume et hauteur selon N1 et N2)
      S.loop('c-idle', I * T(n1, 15, 0, 19, .9, 41.7, .67, 55, .3, 57.2, .04, 70, 0), w * T(n1, 19, 1.1, 42.5, 1.65)); S.loop('c-idle2', I * T(n2, 19, 0, 41.7, .62, 57.2, 1, 83, .18), w * T(n2, 58, 1, 82.5, 1.5)); S.loop('c-spool', I * T(n1, 31, 0, 50, .5, 69, 1.1, 76.4, 1, 88, .2), w * T(n1, 31, .63, 95, 2)); S.loop('c-hum', I * T(n2, 41.7, 0, 57.2, .09, 65, .8, 75, 0), w * T(n2, 58, 1, 82, 1.5));
      S.loop('c-comb', I * T(n2, 59, 0, 62, .4, 74, .13, 78, .056, 94.4, .04), w * T(n2, 60, 1, 100, 2)); S.loop('c-comb2', I * (T(n2, 62, 0, 74, .013, 78, .4, 84, .98, 94.4, 1) + E.ab * .6), w * T(n2, 60, .5, 100, 1)); S.loop('c-rev', I * r * .7, .3 + r * .7);
      const nose = 1.25 - back, tail = .45 + back, p = w * dop;
      S.loop('x-idle', X * nose * T(n2, 14, 0, 19, 1, 41.7, .6, 72, .5, 82, .22, 99.8, 0), p * T(n2, 19, 1, 42.5, 1.3, 82, 1.7), true); S.loop('x-idler', X * tail * T(n2, 14, 0, 19, .9, 57, .4, 74, .3, 84, 0), p * T(n2, 19, 1, 42.5, 1.3, 82, 1.7), true); S.loop('x-spool', X * nose * T(n1, 31, 0, 60, .6, 76, .63, 91, .55, 99, .3), p * T(n1, 31, .63, 95, 2), true); S.loop('x-low', X * nose * T(n1, 31, 0, 60, .4, 76, .4, 95, .2), p * T(n1, 31, .63, 95, 2), true);
      S.loop('x-rumble', X * tail * (T(n2, 70, 0, 84, .22, 99, .85) + E.ab * .9), dop * T(n2, 60, .5, 100, 1) * ({ rafale: .85, a350: .82, a380: .8, falcon8x: 1.12 }[id] || 1), true); S.loop('x-dist', (inn ? 0 : part * Math.sqrt(k)) * tail * (T(n1, 40, .05, 62, .15, 88, .55, 99, .85) + E.ab), dop * T(n2, 60, .6, 100, 1) * ({ a350: .82, a380: .8, falcon8x: 1.12 }[id] || 1), true); S.loop('x-rev', X * r * .8, .3 + r * .7, true);
      // bourdonnement de la soufflante, un par moteur : deux régimes presque égaux battent entre eux
      const B = SOUFFLANTE[id]; if (B) E.eng.forEach((e, i) => { const q = e.on && E.fuel > 0 ? 19.5 + e.n ** .8 * 79 : 0; S.loop('scie' + i, B[2] * T(q, 76, 0, 86, .6, 98, 1) / Math.sqrt(E.eng.length) * (inn ? (view === 'aile' ? .2 : .045) : k * nose * .34), q / 100 * (1 + i * .0032) * dop, !inn, 'scie'); });
      S.loop('air', inn ? .07 : 0); if (!inn) this.souffle(f, E, k, dop, view); if (inn) S.loop('vent', clamp((d.cas / 330) ** 1.6, 0, 1.1) * (id === 'rafale' ? .6 : .42), clamp(.75 + d.cas / 900, .7, 1.4)); S.loop('train', gear ? (inn ? .5 : .25 * k) : 0); S.loop('volets', flaps ? (inn ? .16 : .12 * k) : 0);
    } else if (id === 'ec130') { // rotor, fenestron et turbine suivent leurs tours ; les pales claquent en descente et en virage serré
      const r = f.rt || { nr: E.eng[0].r, tq: 50, ng: 90, vr: 0 }, e = E.eng[0], n = r.nr, a = clamp((n - .12) / .6, 0, 1), c = clamp(r.tq / 100, 0, 1.1), g = clamp(r.ng / 100, 0, 1.05);
      S.loop('he-int', inn ? a * (.42 + c * .35) : 0, Math.max(.2, n)); S.loop('he-ext', inn ? 0 : a * k * (.7 + c * .5), Math.max(.2, n) * dop, true); S.loop('he-fen', a * (inn ? .07 : k * .32), Math.max(.2, n) * dop, !inn);
      S.loop('he-ral', g > .1 ? clamp(1.5 - g * .9, .3, 1) * g * (inn ? .13 : k * .5) : 0, Math.max(.25, g / .68) * dop, !inn); S.loop('he-tur', clamp((g - .66) * 3, 0, 1) * (inn ? .16 : k * .45), .75 + g * .28 * dop, !inn); S.loop('he-lance', e.dem ? (inn ? .35 : .25 * k) : 0);
      const desc = clamp(-f.d.vs / 5, 0, 1) * clamp((d.cas - 25) / 30, 0, 1) * clamp((115 - d.cas) / 30, 0, 1), vir = clamp(((f.gLoad || 1) - 1.25) * 2, 0, 1); S.loop('he-slap', f.onGround ? 0 : Math.max(desc, vir, (r.vr || 0)) * a * (inn ? .3 : k * .8), Math.max(.2, n) * dop, !inn); if (inn) S.loop('dr-vent', clamp((d.cas / 150) ** 2 * .6, 0, .8), .6 + d.cas * .003); else this.souffle(f, E, k, dop, view);
    } else if (id === 'dr400') {
      const e = E.eng[0], on = e.on && E.fuel > 0 && !s.planeur, rpm = on || !e.dem ? tours(s.engines[0], e, d.tas, on, f.tr) : 260, a = on ? .45 + e.n * .55 : rpm > 100 ? .12 : 0; if (P.on && !on) S.play('dr-arret', .8); P.on = on;
      S.loop('dr-int', inn ? a : 0, rpm / 1828); S.loop('dr-ext', inn ? 0 : a * k * 1.1, rpm / 2097 * dop, true); S.loop('dr-helice', inn ? a * e.n * .14 : a * k * e.n * .8, rpm / 2400 * dop, true); S.loop('dr-vent', clamp((d.cas / 120) ** 2 * (inn ? .45 + Math.min(.4, Math.abs(d.beta) * .035) + Math.min(.25, Math.abs((f.gLoad || 1) - 1) * .5) : .15 * k), 0, .9), .6 + d.cas * .004); S.loop('dr-decro', !s.planeur && f.stall > .35 && !f.onGround && inn ? .5 : 0); S.loop('dr-volets', flaps && inn ? .5 : 0); S.loop('dr-lance', e.dem ? (inn ? .6 : .5 * k) : 0);
    } else {
      const e = E.eng[0], on = e.on && E.fuel > 0, a = on ? .5 + e.n * .5 : e.r > .02 ? e.r * .5 : 0, r = on ? T(e.n, 0, .55, .17, 1, 1, 1) : .2 + e.r * .35; /* hélice à vitesse constante : 2 000 tr/min dès que la puissance monte */ S.loop('pt6', a * (inn ? .65 + e.n * .45 : k * 1.3), r * dop * 1.01, true); S.loop('scie', on ? (.2 + .8 * e.n) * (inn ? .2 : k * .4) : 0, r * dop, true); if (inn) S.loop('vent', clamp((d.cas / 270) ** 1.7, 0, 1) * .4, .9 + d.cas / 1200); else this.souffle(f, E, k, dop, view); S.loop('pt6-train', gear ? (inn ? .5 : .3 * k) : 0); S.loop('pt6-volets', flaps ? (inn ? .25 : .1 * k) : 0); if (inn) this.far.frequency.setTargetAtTime(3800, t, .1);
    }
    // remous sous la cabine : train sorti, aérofreins, volets, puis décrochage
    { const q = inn ? clamp((d.cas / 250) ** 2, 0, 1.6) : 0, r = s.fixedGear ? 0 : .5 * f.gearPos + .65 * (f.spoilPos || 0) + .16 * f.flapPos / Math.max(1, s.flaps.length - 1) + .8 * f.stall; this.roar.g.gain.setTargetAtTime(clamp(q * r, 0, .7), t, .25); this.roar.F.frequency.setTargetAtTime(140 + d.cas * .5, t, .3); }
    if ((id === 'dr400' || id === 'ec130') && inn) this.far.frequency.setTargetAtTime(2500, t, .1);

    this.klaxon(s.helico && app && app.hel && inn && !paused && this.on ? app.hel.klaxon() : 0, t); if (s.planeur && app && app.pl) this.bip(app.pl, inn && !paused && !f.onGround && this.on, t); else if (this.vb) this.vb.g.gain.setTargetAtTime(0, t, .05);
    this.trafic(app, inn, id); this.ambiance(app, inn);

    // cellule, roues, pluie, commandes
    S.loop('roule', inn ? roll ** 1.3 * (jet ? .5 : .32) : 0, .55 + d.gs / 95); S.loop('roulex', inn ? 0 : roll ** 1.4 * .35 * k, .6 + d.gs / 110, true); S.loop('pluie', inn && app && app.wx.rain > .03 && d.alt < app.wx.base ? (.1 + Math.min(.35, d.gs / 250)) * (.35 + app.wx.rain) : 0);
    if (P.id === id) { if (P.flap !== f.flap) S.play(jet ? 'levier' : 'clic', .6); if (P.park !== f.park) S.play('tirette', .7); if (P.gear !== f.gear) S.play(jet ? 'levier' : 'clic', .6); if (P.gm && !gear) S.play('verrou', .5); if (P.spoil !== f.spoil && jet) S.play('levier', .4); if (P.ap && app && !app.ap.on && BANK[id].includes('ap-off')) S.play('ap-off', .5); }
    P.id = id; P.flap = f.flap; P.park = f.park; P.gear = f.gear; P.gm = gear; P.spoil = f.spoil; P.ap = app && app.ap.on;
    S.loop('accord', this.voice && this.acc && !paused ? .3 : 0);
    if (BANK[id].includes('crc')) S.loop('crc', f.overspeed || app && app.pnu && app.pnu.sonne ? .5 : 0); else if (app && app.pnu && app.pnu.sonne && !paused && t - (this.sn || 0) > 1.3) { this.sn = t; this.play('carillon', .8, 1.25); }
    for (const q in this.loops) if (this.loops[q].seen !== this.n) this.loop(q, 0);
  }
  klaxon(v, t) { // alarme de tours du rotor : 310 Hz, continue quand ils sont trop bas, hachée quand ils sont trop hauts
    if (!v && !this.hk) return; if (!this.hk) { const o = this.a.createOscillator(), g = this.a.createGain(); o.type = 'square'; o.frequency.value = 310; g.gain.value = 0; o.connect(g); g.connect(this.out); o.start(); this.hk = g; } this.hk.gain.setTargetAtTime(v === 1 || v === 2 && t % .5 < .25 ? .1 : 0, t, .01);
  }
  souffle(f, E, k, dop, view) { // air sur la cellule, dehors : fort train et volets sortis, et tout près de la carlingue
    const s = f.s, q = Math.min(1.4, (E.gs || 0) / 85), v = s.fixedGear ? .3 : .16 + .5 * f.gearPos + .3 * f.flapPos / Math.max(1, s.flaps.length - 1) + .3 * (f.spoilPos || 0); this.loop('ventx', q ** 2.6 * (SOL[view] ? v * k * .7 : .1 + v * .18), clamp(.55 + q * .25, .5, 1.3) * dop, true, 'vent');
  }
  ambiance(app, inn) { // vent de la météo, entendu dehors près du sol
    const w = app && app.S && app.S.wind, f = app && app.f, t = this.a.currentTime; let v = 0; if (w && !inn && f.d.agl < 400) { const b = .75 + .25 * Math.sin(app.t * .7) * Math.sin(app.t * .23 + 1); v = clamp((w.v * b / 34) ** 1.6, 0, .5) * (SOL[app.view] ? 1 : .5); } this.wind.g.gain.setTargetAtTime(v, t, .4); this.wind.F.frequency.setTargetAtTime(260 + v * 700, t, .4);
  }
  trafic(app, inn, id) { // les avions voisins : les trois plus forts, placés à gauche ou à droite
    const V = this.voix, t = this.a.currentTime, T = app && app.trafic, S = []; if (T && T.on && !(app.rep && app.rep.on)) for (const a of T.avions) {
      if (a.phase === 'parking' || !(a.dc < 5000)) continue; const j = a.type !== 'dr400' && a.type !== 'tbm930', p = { repoussage: .3, roulage: .4, attente: .32, degage: .4, aligne: .4, decollage: 1, depart: .85, finale: .5, arrivee: .4, atterrissage: j ? .75 : .4 }[a.phase] || .5, ref = 18 + (a.b || 30) * .9; S.push({ a, j, p, v: p * ref / Math.max(ref, a.dc) });
    }
    S.sort((x, y) => y.v - x.v); S.length = Math.min(S.length, 3); const sourd = inn ? id === 'dr400' ? .55 : id === 'tbm930' ? .3 : .16 : .9;
    for (const { a, j, p, v } of S) {
      if (v * sourd < .006) continue; let q = V.get(a.id); if (!q) { const F = this.a.createBiquadFilter(), P = this.panneau(); F.type = 'lowpass'; F.connect(P); P.connect(this.out); V.set(a.id, q = { F, P, p }); } q.t = t; q.p += (p - q.p) * .02; // le régime monte et descend en deux secondes environ
      const h = a.hdg * Math.PI / 180, c = app.cam.position, dx = c.x - a.wx, dy = c.y - a.alt, dz = c.z - a.wz, D = Math.max(1, Math.hypot(dx, dy, dz)), av = (dx * Math.sin(h) - dz * Math.cos(h)) / D, lui = a.gs * av, me = app.f.vel, moi = SOL[app.view] ? 0 : (me.x * dx + me.y * dy + me.z * dz) / D, dop = clamp((SON - moi) / Math.max(80, SON - lui), .5, 2), w = { a350: .8, falcon8x: 1.17 }[a.type] || 1;
      q.F.frequency.setTargetAtTime(Math.min(clamp(19000 * Math.exp(-D / 1100), 300, 19000), inn ? id === 'dr400' ? 2200 : 700 : 19000), t, .1); this.tourne(q.P, this.or.cote(app.cam, a.wx, a.alt, a.wz)); const g = v / p * q.p * sourd;
      if (j) { this.loop('ti' + a.id, g * (.9 - q.p * .55) * (1 + av * .45), w * dop * (1 + q.p * .5), q.F, 'x-idle'); this.loop('td' + a.id, g * q.p * (1 - av * .4), w * dop * (.7 + q.p * .3), q.F, 'x-dist'); this.loop('tr' + a.id, g * Math.max(0, q.p - .45) * 1.2 * (1 - av * .5), w * dop, q.F, 'x-rumble'); }
      else this.loop('th' + a.id, g * .9, dop * (.42 + q.p * .55) * (a.type === 'tbm930' ? 1.5 : 1), q.F, 'dr-ext');
    }
    for (const [i, q] of V) if (t - q.t > 2.5) { try { q.F.disconnect(); q.P.disconnect(); } catch (e) { } V.delete(i); }
  }
  bang(D) { // double détonation du passage du cône de choc
    const a = this.a; if (!this.on || this.mute) return; const n = Math.floor(a.sampleRate * 1.6), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0), v = clamp(400 / Math.max(150, D), .12, 1); let z = 0; for (let i = 0; i < n; i++) { const t = i / a.sampleRate; let e = 0; for (const t0 of [0, .075]) if (t >= t0) e += Math.exp(-(t - t0) * 30) * Math.cos((t - t0) * 150); z += (Math.random() * 2 - 1 - z) * .06; d[i] = .8 * e + z * 1.4 * Math.exp(-t * 3.2) * Math.min(1, t * 20); }
    const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; g.gain.value = v; s.connect(g); g.connect(this.out); s.start();
  }
  warn(k, text) { if (!this.voice) return; if (!this.ready || !this.play(k, .9)) this.say(text); }
  calls(f, ap, app) { // annonces radio-altimètre et alarmes
    { const o = this.al.pas(f, ap, app); this.acc = o.accord; if (o.bip && this.voice && this.ready) this.play('carillon', .5); if (o.voix) this.warn(...o.voix); }
    const d = f.d, ra = d.ra / .3048, s = f.s, q = this.said, desc = d.vs < -.5 && !f.onGround; if (f.onGround || ra > 2600) { q.last = 9999; q.min = 0; } const once = (k, t, dt, w) => { const n = performance.now(); if (n - (q[k] || 0) > dt * 1000) { q[k] = n; this.warn(w, t); return true; } };
    const mi = app && app.fms && app.fms.ok && app.fms.mini; if (mi && desc) { const h = mi.t === 'BARO' ? d.alt / .3048 : ra; for (const [q1, e, k, t] of [['m1', 100, 'v-cent', 'hundred above'], ['m0', 0, 'v-mini', 'minimum']]) { if (q[q1] > mi.h + e && h <= mi.h + e) this.warn(k, t); q[q1] = h; } } else q.m1 = q.m0 = 0;
    if (s.callouts && desc) for (const h of [2500, 1000, 500, 400, 300, 200, 100, 50, 40, 30, 20, 10, 5]) if (ra <= h && (q.last ?? 9999) > h && ra > h * .8 - 2) { q.last = h; const M = !mi && ap.ils && ap.dev && !(ap.on && ap.app) && Math.abs(ap.dev().loc) < 3 ? { 300: ['v-cent', 'hundred above'], 200: ['v-mini', 'minimum'] }[h] : null; if (M) this.warn(...M); else this.warn('v-' + h, { 2500: 'twenty five hundred', 1000: 'one thousand', 500: 'five hundred', 400: 'four hundred', 300: 'three hundred', 200: 'two hundred', 100: 'one hundred', 50: 'fifty', 40: 'forty', 30: 'thirty', 20: 'twenty', 10: 'ten', 5: 'five' }[h]); if (h === 20 && f.in.thr > .05 && !ap.athr) setTimeout(() => this.warn('v-retard', 'retard'), 450); break; }
    if (s.fam === 'dr400' || f.onGround) return; const fpm = -d.vs / .3048 * 60; if (ra < 2450 && ra > 30) { if (fpm > 1700 + ra * 1.6 && s.id !== 'rafale') once('pull', 'whoop whoop, pull up', 2.6, 'v-pull'); else if (fpm > 1000 + ra * 1.25 && s.id !== 'rafale') once('sink', 'sink rate', 3, 'v-sink'); else if (ra < 500 && ra > 60 && desc && f.gearPos < .5 && d.cas < 190) once('gear', 'too low, gear', 4, 'v-gear'); else if (ra < 245 && ra > 40 && desc && s.ligne && f.flap < 2 && s.id !== 'rafale') once('flaps', 'too low, flaps', 4, 'v-flaps'); else if (ra < 800 && Math.abs(d.bank) > 45 && s.id !== 'rafale') once('bank', 'bank angle, bank angle', 4, 'v-bank'); } if (s.ligne && f.stalled) { if (once('st', 'stall, stall', 1.9, 'stall')) this.play('criquet', .6); }; if (f.overspeed) { if (!this.buf.crc) once('os', 'overspeed', 3, ''); };
  }
}
