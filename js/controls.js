// Entrées : manche tactile, inclinaison de l'iPad, clavier, manette.
import { clamp, RAD, DEG } from './geo.js';
export class Controls {
  constructor() { this.mode = 'stick'; this.sens = 1; this.touch = { x: 0, y: 0, on: false }; this.keys = new Set(); this.neutral = null; this.tilt = null; this.yaw = 0; this.brake = 0; this.kx = 0; this.ky = 0; this.kz = 0; this.pad = null; this.act = () => { };
    addEventListener('keydown', e => { if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; const k = e.key.toLowerCase(); if (!this.keys.has(k)) this.act(k); this.keys.add(k); if (/arrow| /.test(k)) e.preventDefault(); }); addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => this.keys.clear()); }
  async enableTilt() {
    const D = window.DeviceOrientationEvent; if (!D) return 'Capteurs indisponibles sur cet appareil'; try { if (D.requestPermission && await D.requestPermission() !== 'granted') return "Accès aux mouvements refusé"; } catch (e) { return 'Accès aux mouvements refusé'; }
    if (!this.lis) { this.lis = e => { if (e.beta === null) return; const b = e.beta * RAD, g = e.gamma * RAD, u = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)], th = ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0) * RAD, r = Math.cos(th) * u[0] - Math.sin(th) * u[1], up = Math.sin(th) * u[0] + Math.cos(th) * u[1]; this.tilt = { roll: Math.asin(clamp(-r, -1, 1)) * DEG, pitch: Math.atan2(u[2], up) * DEG }; if (!this.neutral) this.neutral = { ...this.tilt }; }; addEventListener('deviceorientation', this.lis); }
    this.mode = 'tilt'; this.neutral = null; return null;
  }
  calibrate() { this.neutral = this.tilt ? { ...this.tilt } : null; }
  read(inp, dt) {
    let x = 0, y = 0, z = this.yaw, br = this.brake; const dz = (v, d) => Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d);
    if (this.touch.on || this.mode === 'stick') { x = this.touch.x; y = this.touch.y; } if (this.mode === 'tilt' && this.tilt && this.neutral && !this.touch.on) { x = dz(clamp((this.tilt.roll - this.neutral.roll) / 32, -1, 1), .04); let p = this.tilt.pitch - this.neutral.pitch; p = ((p + 540) % 360) - 180; y = dz(clamp(p / 24, -1, 1), .05); }
    const K = this.keys, k = (a, b) => (K.has(a) ? 1 : 0) - (K.has(b) ? 1 : 0), go = (c, t) => c + clamp(t - c, -dt * (t ? 2.2 : 4), dt * (t ? 2.2 : 4)); this.kx = go(this.kx, k('arrowright', 'arrowleft')); this.ky = go(this.ky, k('arrowdown', 'arrowup')); this.kz = go(this.kz, k('d', 'q') || k('d', 'a')); if (K.has(' ')) br = 1; x += this.kx * .8; y += this.ky * .8; z += this.kz;
    const pads = navigator.getGamepads ? navigator.getGamepads() : []; for (const g of pads) if (g) { x += dz(g.axes[0] || 0, .08); y += dz(g.axes[1] || 0, .08); z += dz(g.axes[2] || 0, .1); if (g.buttons[6]) br = Math.max(br, g.buttons[6].value); this.pad = g; break; }
    inp.roll = clamp(x * this.sens, -1, 1); inp.pitch = clamp(y * this.sens, -1, 1); inp.yaw = clamp(z, -1, 1); inp.brake = br; this.active = Math.abs(inp.roll) > .25 || Math.abs(inp.pitch) > .25; return this.keys.has('pageup') || K.has('+') ? 1 : K.has('pagedown') || K.has('-') ? -1 : 0;
  }
}
