// Toucher un écran de la cabine l'ouvre en grand, toucher l'image le referme. Le vol continue et les commandes restent libres.
import * as THREE from '../vendor/three.module.min.js';
import { ECHELLES } from './manettes.js';

const RC = new THREE.Raycaster(), P = new THREE.Vector2();
export class EcranGrand {
  constructor(app) {
    this.a = app; this.s = null; this.n = 0; const b = this.b = document.createElement('div'); b.id = 'grand'; b.hidden = true; b.innerHTML = '<canvas aria-label="Écran de bord agrandi"></canvas><div><button data-e="-1" aria-label="Carte plus près">Échelle −</button><button data-e="1" aria-label="Carte plus loin">Échelle +</button><button data-e="x">Fermer</button></div>'; this.cv = b.firstChild; this.c = this.cv.getContext('2d'); document.getElementById('fly').append(b);
    b.addEventListener('click', e => { const q = e.target.closest('button'); if (q && q.dataset.e !== 'x') { const S = app.S, E = ECHELLES(app.f.s.id), i = E.indexOf(S.ndRange); S.ndRange = E[Math.max(0, Math.min(E.length - 1, (i < 0 ? 1 : i) + +q.dataset.e))]; return; } this.ferme(); });
  }
  liste() { const a = this.a; return a.cock && a.cock.screens || a.model && a.model.scr || []; }
  sous(x, y) { // écran de la cabine sous le doigt
    const L = this.liste().filter(s => s.m && s.cv.width > 200); if (!L.length) return null; this.a.cam2.updateMatrixWorld(); P.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); RC.setFromCamera(P, this.a.cam2); const h = RC.intersectObjects(L.map(s => s.m), false)[0]; return h ? L.find(s => s.m === h.object) : null;
  }
  ouvre(s) { if (/^mcdu/.test(s.nom || '') || s.draw.fms) return this.a.fmu.ouvre(); this.s = s; this.b.hidden = false; this.n = 0; this.taille(); this.dessine(); }
  ferme() { this.s = null; this.b.hidden = true; }
  taille() { // la plus grande place libre entre le menu et les commandes
    if (!this.s) return; const a = this.a, r = this.s.cv.width / this.s.cv.height, W = innerWidth * (a.tel ? .56 : .66), H = innerHeight * (a.tel ? .74 : .68), w = Math.min(W, H * r), h = w / r, d = Math.min(devicePixelRatio || 1, 2.5); this.cv.style.width = Math.round(w) + 'px'; this.cv.style.height = Math.round(h) + 'px'; this.cv.width = Math.round(w * d); this.cv.height = Math.round(h * d);
  }
  dessine() { const c = this.c; c.setTransform(1, 0, 0, 1, 0, 0); c.save(); this.s.draw(c, this.cv.width, this.cv.height, this.a.S); c.restore(); }
  tick() { if (!this.s) return; const a = this.a; if (a.view !== 'cockpit' || a.phase !== 'fly' || !this.liste().includes(this.s)) return this.ferme(); if (this.n++ % 2 === 0) this.dessine(); }
}
