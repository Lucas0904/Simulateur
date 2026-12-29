// Contrôle d'accès : porte, demandes, page admin et règles, avec les émulateurs Firebase (auth 9099, firestore 8085, projet demo-simu,
// UID_ADMIN remplacé par ADMIN1 dans les règles) et un serveur local sur 8080. PW=chemin de playwright. CAP=dossier pour des captures.
const { chromium } = require(process.env.PW || 'playwright');
const A = 'http://localhost:9099', F = 'http://localhost:8085/v1/projects/demo-simu/databases/(default)/documents', O = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
let rate = 0; const ok = (t, v) => { console.log(v ? 'ok   ' : 'RATÉ ', t); if (!v) rate++; };
(async () => {
  await fetch(A + '/emulator/v1/projects/demo-simu/accounts', { method: 'DELETE', headers: O }); await fetch('http://localhost:8085/emulator/v1/projects/demo-simu/databases/(default)/documents', { method: 'DELETE' });
  await fetch(A + '/identitytoolkit.googleapis.com/v1/projects/demo-simu/accounts', { method: 'POST', headers: O, body: JSON.stringify({ localId: 'ADMIN1', email: 'chef@exemple.fr', password: 'motdepasse' }) });
  const b = await chromium.launch(); let actif = true;
  const appareil = async (vp = { width: 1180, height: 788 }) => { const c = await b.newContext({ viewport: vp, deviceScaleFactor: 2, serviceWorkers: 'block' }); await c.route('**/js/acces-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: `export const CFG={actif:${actif},cle:'x',projet:'demo-simu',emu:{auth:'${A}',base:'http://localhost:8085'}};` })); await c.route('**/js/main.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.JEU=1' })); const p = await c.newPage(); p.on('pageerror', e => { console.log('erreur page', e.message); rate++; }); p.c = c; return p; };
  const U = 'http://localhost:8080/', va = p => p.goto(U).then(() => p.waitForFunction(() => window.JEU || document.getElementById('porte'), null, { timeout: 20000 })), jeu = p => p.evaluate(() => !!window.JEU), cap = (p, n) => process.env.CAP && p.screenshot({ path: `${process.env.CAP}/${n}.png` });
  const entre = async (p, n, c) => { await p.fill('#acP', n); await p.fill('#acC', c); await p.click('#acE'); await p.waitForFunction(() => window.JEU || document.getElementById('acE') && !document.getElementById('acE').disabled); return jeu(p); };
  const fini = (p, t) => p.waitForFunction(t => document.body.innerText.includes(t), t, { timeout: 15000 });

  const z = await appareil(); await va(z); ok('sans code, porte fermée', !await jeu(z)); await cap(z, 'porte');
  ok('code inventé refusé', !await entre(z, 'Zoé', 'ABCD-2345')); await z.fill('#acP', 'Zoé'); await z.click('#acD'); await fini(z, 'Demande envoyée'); ok('demande envoyée', true); await z.click('#acD'); await fini(z, 'Demande envoyée');

  const a = await appareil({ width: 820, height: 1000 }); await a.goto(U + 'admin.html'); await a.fill('#adE', 'chef@exemple.fr'); await a.fill('#adP', 'mauvais1'); await a.click('button[type=submit]'); await fini(a, 'incorrect'); ok('mauvais mot de passe refusé', true);
  await a.fill('#adP', 'motdepasse'); await a.click('button[type=submit]'); await fini(a, 'Demandes (1)'); await a.click('text=Autoriser et créer le code'); await fini(a, 'Code créé pour Zoé'); await fini(a, 'Demandes (0)'); const code = await a.textContent('.code'); ok('code créé depuis la demande : ' + code, /^\w{4}-\w{4}$/.test(code));
  await a.c.grantPermissions(['clipboard-read', 'clipboard-write']); await a.click('text="Copier"'); await fini(a, 'Copié'); ok('bouton Copier', await a.evaluate(() => navigator.clipboard.readText()) === code);
  await a.fill('#nvP', 'zoé'); await a.click('text="Créer le code"'); await fini(a, 'a déjà un code'); ok('pseudo en double refusé', true); await a.fill('#nvP', '<b>Max</b>'); await a.click('text="Créer le code"'); await fini(a, 'Codes (2)'); ok('pseudo affiché comme du texte', await a.evaluate(() => !document.querySelector('#adm b b')));

  ok('bon code, mauvais pseudo refusé', !await entre(z, 'Tom', code)); ok('message : autre pseudo', (await z.textContent('#acM')).includes('autre pseudo'));
  const m = await appareil(); await va(m); ok('caractère impossible signalé', !await entre(m, 'Zoé', 'ABCD-EFG0') && (await m.textContent('#acM')).includes('« 0 »')); for (const i of ['#acC', '#acP']) { await m.fill('#acC', ''); await m.fill('#acP', ''); await m.fill(i, `Voici ton accès au Simulateur France.Adresse : ${U}Pseudo : ZoéCode : ${code}Sur iPad ou iPhone, ajoute d'abord`); ok('message entier collé dans ' + i, await m.inputValue('#acP') === 'Zoé' && await m.inputValue('#acC') === code); } await m.c.close();
  ok('bon code, bon pseudo : entrée', await entre(z, ' ZOÉ ', code.toLowerCase().replace('-', ' '))); await va(z); ok('le lancement suivant ne demande rien', await jeu(z));
  const y = await appareil(); await va(y); ok('deuxième appareil accepté', await entre(y, 'Zoe.', code)); const x = await appareil(); await va(x); ok('troisième appareil refusé', !await entre(x, 'Zoé', code));
  await a.click('text=Actualiser'); await fini(a, 'Utilisé sur 2 appareils'); await cap(a, 'admin');

  // attaques directes avec un compte anonyme
  const s = await (await fetch(A + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' })).json(), H = { Authorization: 'Bearer ' + s.idToken, 'Content-Type': 'application/json' }, id = code.replace('-', ''), st = async (u, o) => (await fetch(F + u, { headers: H, ...o })).status;
  ok('liste des codes interdite', await st('/codes') === 403); ok('liste des demandes interdite', await st('/demandes') === 403); ok('lecture d\'un code non lié interdite', await st('/codes/' + id) === 403);
  ok('se créer un code interdit', await st('/codes?documentId=PIRATE22', { method: 'POST', body: JSON.stringify({ fields: { ok: { booleanValue: true } } }) }) === 403);
  ok('augmenter le nombre d\'appareils interdit', await st(`/codes/${id}?updateMask.fieldPaths=max`, { method: 'PATCH', body: JSON.stringify({ fields: { max: { integerValue: '9' } } }) }) === 403);
  ok('demande au nom d\'un autre interdite', await st('/demandes/autre', { method: 'PATCH', body: JSON.stringify({ fields: { pseudo: { stringValue: 'aa' } } }) }) === 403); ok('lecture admin interdite', await st('/admin/test') === 403);

  const l = a.locator('.l', { hasText: 'Zoé' }); await l.locator('text="Bloquer"').click(); await fini(a, 'Zoé est bloqué'); await va(z); ok('bloqué : porte fermée', !await jeu(z)); ok('message clair', (await z.textContent('#acM')).includes('désactivé')); ok('bloqué : ressaisir le code ne suffit pas', !await entre(z, 'Zoé', code));
  await l.locator('text="Autoriser"').click(); await fini(a, 'de nouveau autorisé'); await va(z); ok('réautorisé : entrée sans ressaisir', await jeu(z));
  await z.c.route('**/localhost:9099/**', r => r.abort()); await z.c.route('**/localhost:8085/**', r => r.abort()); await va(z); ok('service injoignable : entrée gardée', await jeu(z)); await z.evaluate(() => { const g = JSON.parse(localStorage['acces-code']); g.vu -= 8 * 864e5; localStorage['acces-code'] = JSON.stringify(g); }); await va(z); ok('injoignable depuis plus de sept jours : porte fermée', !await jeu(z)); await z.c.unrouteAll(); 
  const bt = l.locator('button', { hasText: 'Supprimer' }); await bt.click(); await l.locator('text=Toucher encore').click(); await fini(a, 'est supprimé'); await va(y); ok('code supprimé : porte fermée', !await jeu(y));
  await a.goto(U); await a.waitForFunction(() => window.JEU || document.getElementById('porte')); ok('l\'administrateur entre sans code', await jeu(a));
  const ph = await appareil({ width: 844, height: 390 }); await va(ph); await cap(ph, 'porte-iphone'); ok('iPhone : tout est accessible en défilant', await ph.evaluate(() => { const p = document.getElementById('porte'); p.scrollTop = 1e4; return document.querySelector('#porte a').getBoundingClientRect().bottom <= innerHeight && (p.scrollTop = 0, document.querySelector('#porte h1').getBoundingClientRect().top >= 0); }));
  actif = false; const w = await appareil(); await va(w); ok('contrôle inactif : tout le monde entre', await jeu(w));
  await b.close(); console.log(rate ? rate + ' raté(s)' : 'Tout est bon'); process.exit(rate ? 1 : 0);
})();
