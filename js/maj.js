// Mise à jour de l'appli. Une appli installée reste en mémoire des heures : on compare la version en ligne au lancement,
// au retour au premier plan et chaque minute. À l'accueil elle se recharge seule ; en vol un bouton le propose, sans rien couper.
import { VERSION } from './version.js';

const FILES = ['./', 'index.html', 'style.css', 'online.css', 'sw.js', 'js/version.js', 'js/main.js', 'acces.css', 'js/acces.js', 'js/acces-api.js', 'js/acces-config.js'];
export class Maj {
  constructor(app) {
    this.a = app; this.v = null; const go = () => { if (!document.hidden) this.check(); };
    document.addEventListener('visibilitychange', go); for (const e of ['pageshow', 'focus', 'online']) addEventListener(e, go); setInterval(go, 60000); this.check();
  }
  get free() { return this.a.phase !== 'fly' && !this.a.online.on; } // ni vol, ni partie entre amis
  async check(force) {
    if (location.protocol !== 'https:' && !this.test) return; const now = Date.now(); if (!force && now - (this.t || 0) < 8000 || this.busy) return; this.t = now;
    try { const v = (await (await fetch('version.json?' + now, { cache: 'no-store' })).json()).v; if (!v || v === VERSION) { this.v = null; this.show(); return; } this.v = v; this.show(); const [k, t, n] = (sessionStorage.getItem('maj') || '').split('|'); if (this.free && !(k === v && now - t < 9e4 * (+n || 1))) this.run(); } catch (e) { }
  }
  show() { let b = document.getElementById('maj'); if (!b) { b = document.body.appendChild(Object.assign(document.createElement('button'), { id: 'maj', hidden: true })); b.onclick = () => this.run(); } b.hidden = !this.v || this.a.phase === 'fly' && !this.a.paused; b.textContent = this.a.phase === 'fly' ? 'Mettre à jour (quitte le vol)' : 'Mettre à jour'; }
  // vide le cache de l'appli, relit chaque fichier sur le serveur, puis recharge la page
  async run() {
    if (this.busy) return; this.busy = true; const a = this.a, v = this.v; document.getElementById('load').classList.remove('off'); a.prog("Mise à jour de l'appli…", 10);
    const [k, , n] = (sessionStorage.getItem('maj') || '').split('|'); sessionStorage.setItem('maj', `${v}|${Date.now()}|${k === v ? +n + 1 : 1}`);
    try {
      const txt = await (await fetch('js/version.js', { cache: 'reload' })).text(); if (v && !txt.includes(v)) throw new Error('en cours de publication');
      const sw = await (await fetch('sw.js', { cache: 'reload' })).text(), js = (/\[('main'[^\]]*)\]/.exec(sw) || ['', ''])[1].split(',').map(x => `js/${x.trim().slice(1, -1)}.js`).filter(x => x.length > 6), L = [...new Set([...FILES, ...js])]; let i = 0;
      if (window.caches) for (const c of await caches.keys()) if (c.startsWith('app-')) await caches.delete(c);
      await Promise.all(L.map(async u => { const r = await fetch(u, { cache: 'reload' }); if (!r.ok) throw new Error(u); await r.blob(); a.prog("Mise à jour de l'appli…", 10 + ++i / L.length * 85); }));
      if (navigator.serviceWorker) { const r = await navigator.serviceWorker.getRegistration(); if (r) await Promise.race([r.update(), new Promise(q => setTimeout(q, 3000))]).catch(() => { }); }
      location.reload();
    } catch (e) { this.busy = false; document.getElementById('load').classList.add('off'); a.ui.toast(/publication/.test(e.message) ? 'La mise à jour arrive dans quelques minutes' : 'Mise à jour impossible pour le moment : vérifie la connexion', 1); }
  }
}
