// Haut de l'écran sur iPad. Depuis iPadOS 26, le système floute le haut des applis installées (js, css et balises n'y peuvent rien
// tant que la barre d'état est affichée, sauf si WebKit reconnaît un bandeau fixe et uni). Le plein écran retire la barre et ce flou.
// Comme cela dépend de la version d'iPadOS, l'appli le demande une fois à la personne et retient la réponse.
export class Ecran {
  constructor(app) {
    this.a = app; const again = () => { if (app.set.top === 'plein' && !document.fullscreenElement) this.full(); };
    document.addEventListener('click', e => { if (e.target.closest('button')) again(); }, true);
    document.addEventListener('fullscreenchange', () => { app.resize(); setTimeout(() => app.resize(), 350); });
    if (navigator.standalone === true && !app.tel && !app.store.get('net', null)) this.ask(0);
  }
  full() { const d = document.documentElement; try { const p = d.requestFullscreen && d.requestFullscreen({ navigationUI: 'hide' }); return p ? p.catch(() => { }) : Promise.resolve(); } catch (e) { return Promise.resolve(); } }
  apply() { if (this.a.set.top === 'plein') this.full(); else if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); this.a.resize(); }
  put(v) { this.a.set.top = v; this.a.store.set('set', this.a.set); this.apply(); if (this.a.phase !== 'fly') this.a.ui.home(); }
  ask(n) {
    const Q = [["Le haut de l'écran est-il bien net, sans bande floue ?", 'auto'], ["Voici le plein écran, sans la barre de l'heure. Le haut est-il net ?", 'plein'], ['Les boutons sont descendus sous la bande floue. Est-ce lisible ?', 'bas']], L = document.fullscreenEnabled ? Q : [Q[0], Q[2]], q = L[n];
    let e = document.getElementById('net'); if (!e) e = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'net' })); const end = r => { this.a.store.set('net', { r, d: Date.now() }); e.remove(); };
    e.innerHTML = `<p>${q[0]}</p><div><button class="on" data-n="1">Oui, c'est net</button><button data-n="0">Non, c'est flou</button></div>`;
    e.onclick = ev => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.n === '1') return end(q[1]); if (n + 1 >= L.length) { end('flou'); this.a.ui.toast("Merci. Envoie une capture de l'écran dans la discussion.", 1); return; } this.put(L[n + 1][1]); this.ask(n + 1); };
  }
}
