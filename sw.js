// Cache hors ligne : fichiers de l'appli, et tuiles déjà survolées.
const V = 'app-1', T = 'tuiles-1', MAX = 6000;
const APP = ['./', 'index.html', 'style.css', 'online.css', 'vendor/trystero.min.js', 'manifest.webmanifest', 'data/airports.json', 'assets/ciel/nuages.webp', 'data/ouvrages.json', 'vendor/three.module.min.js', 'vendor/three.core.min.js', 'icons/icon-180.png', 'icons/icon-192.png', ...['main', 'cadence', 'champ', 'lots', 'manettes', 'ui', 'map', 'geo', 'physics', 'planes', 'autopilot', 'terrain', 'airports', 'sky', 'aircraft3d', 'cockpit', 'instruments', 'cabine-kit', 'toucher', 'ligne', 'carriere', 'epreuve', 'porte-avions', 'defi', 'image', 'approches', 'portes', 'ecran-grand', 'cabine-tbm', 'cabine-falcon', 'cabine-rafale', 'ecrans-g3000', 'ecrans-atr', 'cabine-atr', 'ecrans-easy', 'ecrans-rafale', 'sound', 'controls', 'content', 'buildings', 'dehors', 'scenery', 'grade', 'fgmodel', 'cameras', 'replay', 'net', 'online', 'brume', 'pluie', 'sol', 'maj', 'ecran', 'meteo', 'meteo-reelle', 'cours', 'evenements', 'trace', 'trafic', 'hub', 'escale', 'engins', 'peinture', 'voitures', 'bateaux', 'reperes', 'monuments', 'villes', 'version'].map(f => `js/${f}.js`), ...['arbres', 'brins', 'herbe'].map(f => `assets/sol/${f}.webp`)];
APP.push('js/ecrans-415.js', 'js/cabine-415.js', 'js/ecume.js'); // Canadair
APP.push('js/ecrans-boeing.js'); // Boeing
APP.push('js/ecrans-a380.js'); // A380
APP.push('js/antilles.js', 'js/antilles-index.js');
APP.push('js/manette.js');
APP.push('data/balisage.json', 'data/procedures.json', 'js/procedures.js');
APP.push('nav.css', 'data/nav.json', 'js/nav.js', 'js/trajet.js', 'js/plan-ui.js');
APP.push('js/pannes.js', 'js/pannes-ui.js'); // pannes et procédures
APP.push('js/plafonnier.js', 'js/fms.js', 'js/fms-ui.js', 'js/systemes.js', 'js/systemes-ui.js'); // circuits de bord
APP.push('js/alarmes.js', 'js/ecoute.js'); // sons
APP.push('js/flotte.js', 'js/ami-modele.js', 'js/relais.js', 'js/trafic-ami.js', 'vendor/schnorr.min.js'); // tous les avions du trafic
APP.push('js/helico.js', 'js/rotor.js', 'js/ecrans-helico.js'); // hélicoptère
APP.push('js/planeur.js', 'js/ascendances.js', 'js/ecrans-planeur.js'); // vol à voile
APP.push('acces.css', 'admin.html', 'js/acces.js', 'js/acces-api.js', 'js/acces-config.js', 'js/admin.js', 'js/classement.js', 'firestore.rules'); // codes d'accès
APP.push('data/degagements.json', 'js/aide.js', 'atc.css', 'data/frequences.json', 'data/circuits.json', 'js/circuits.js', 'js/atc.js', 'js/atc-donnees.js', 'js/atc-phrases.js', 'js/atc-ui.js');
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => Promise.all(APP.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => { })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== V && n !== T).map(n => caches.delete(n)))).then(() => self.clients.claim())));
let n = 0;
async function trim() { const c = await caches.open(T), k = await c.keys(); for (let i = 0; i < k.length - MAX; i++) await c.delete(k[i]); }
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (/elevation-tiles-prod|data\.geopf\.fr|\/data\/antilles\//.test(u.href)) return e.respondWith(caches.open(T).then(async c => { const h = await c.match(e.request.url); if (h) return h; const r = await fetch(e.request); if (r.ok && r.type !== 'opaque') { c.put(e.request.url, r.clone()).catch(() => { }); if (++n % 300 === 0) trim(); } return r; }));
  if (u.pathname.endsWith('version.json')) return; if (u.origin === location.origin) e.respondWith(fetch(e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' })).then(r => { if (r.ok) { const k = r.clone(); caches.open(V).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
