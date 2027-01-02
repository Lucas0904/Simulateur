// Hélicoptère côté pilote : manette au neutre, bouton « Stationnaire », poignée de gaz, alarme de tours du rotor
import { clamp } from './geo.js';
const $ = i => document.getElementById(i), nb = (v, n = 1) => Math.abs(v).toFixed(n).replace('.', ',');
export const demande = z => { z -= .5; const w = Math.abs(z) < .055 ? 0 : (Math.abs(z) - .055) / .445 * Math.sign(z); return w > 0 ? w * 8.5 : w * 7.5; }; // vitesse verticale demandée avec l'aide (m/s)
export class Helico {
  constructor(app) { this.a = app; this.on = false; const b = $('bstat'); if (b) b.onclick = () => this.stationnaire(); }
  prepare(p) { const a = this.a, f = a.f; this.on = !!f.s.helico; document.body.classList.toggle('helico', this.on && a.phase === 'fly'); this.dit = 0; if (this.on && p.start !== 'rwy' && p.start !== 'poste') a.thr = f.in.thr = p.start && p.start[0] === 'f' ? .35 : .5; }
  tic() {
    if (!this.on) return; const a = this.a, f = a.f, w = f.sys && f.sys.sw; f.assist = a.set.assist !== false; if (f.eng[0].on) f.park = false; f.ral = !!w && w.vol === 0 && f.onGround; f.in.brake = 0;
    if (!this.dit && f.onGround && f.eng[0].on && f.time > 1.5 && !a.jeu.on) { this.dit = 1; if (!f.assist) a.ui.toast('Sans aide : la manette est le pas collectif, le manche incline le rotor, le palonnier tient le cap.', 0, 6500); }
  }
  stationnaire() {
    const a = this.a, f = a.f; if (f.onGround) return a.ui.toast('Décolle d\'abord : monte la manette au-dessus du repère'); if (!f.assist) return a.ui.toast('Le stationnaire automatique demande l\'aide au pilotage, dans les réglages'); if (!f.eng[0].on) return a.ui.toast('Turbine arrêtée : pas de stationnaire, garde 65 nœuds');
    a.thr = .5; if (f.rt) { f.rt.arret = 1; f.rt.vh = 0; } a.ui.toast(f.d.gs > 8 ? 'Freinage vers le stationnaire' : 'Stationnaire tenu', 0, 2200);
  }
  manette() { const f = this.a.f; if (!f.assist) return Math.round((f.sf.c || 0) * 100) + ' %'; const v = demande(this.a.thr); return f.onGround && v <= 0 ? 'SOL' : v === 0 ? 'TENUE' : (v > 0 ? '↑ ' : '↓ ') + nb(v); }
  // alarme : continue sous 360 tours, intermittente au-dessus de 410
  klaxon() { const f = this.a.f, r = f.rt; if (!this.on || !r || f.onGround || f.sys && (!f.sys.niv || f.sys.sw.klaxon === 0)) return 0; const n = r.nr * 386; return n < 360 ? 1 : n > 410 ? 2 : 0; }
}
