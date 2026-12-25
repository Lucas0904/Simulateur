// Contrôle de la mise à jour automatique (serveur local sur 8080)
const { chromium } = require(process.env.PW || 'playwright');
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],proxy:{server:process.env.HTTPS_PROXY,bypass:'localhost'}});const c=await b.newContext({viewport:{width:1180,height:788}});const p=await c.newPage();p.on('pageerror',e=>console.log('ERR',e.message));let nav=0,ver=null;p.on('load',()=>nav++);
await c.route('**/version.json*',r=>r.fulfill({json:{v:ver||'x'}}));await c.route('**/js/version.js*',async r=>{const q=await r.fetch();let t=await q.text();ver=ver||/'(.*)'/.exec(t)[1];r.fulfill({response:q,body:bump?t.replace(/'.*'/,"'"+ver+"'"):t})});let bump=0;
await p.goto('http://localhost:8080/');await p.waitForFunction(()=>window.app&&app.maj&&app.f&&!app.pending,null,{timeout:90000});await p.evaluate(()=>{app.maj.test=1});
await p.evaluate(()=>app.maj.check(true));console.log('même version : bouton caché',await p.evaluate(()=>document.getElementById('maj').hidden),nav);
await p.evaluate(()=>{app.phase='fly';app.ui.fly()});ver='9999.1';await p.evaluate(()=>app.maj.check(true));await p.waitForTimeout(500);console.log('en vol : pas de rechargement',nav,await p.evaluate(()=>document.getElementById('maj').hidden));
await p.evaluate(()=>app.ui.pause());console.log('pause : bouton',await p.evaluate(()=>document.getElementById('maj').hidden));
// fichiers pas encore publiés
await p.evaluate(()=>{app.preview();app.ui.home()});await p.waitForTimeout(2500);console.log('pas publié : ',nav,await p.evaluate(()=>document.getElementById('toast').textContent));
bump=1;await p.click('#maj');await p.waitForEvent("load",{timeout:30000});await p.waitForFunction(()=>window.app&&app.maj,null,{timeout:60000}).catch(()=>{});console.log('après bouton',nav,await p.evaluate(async()=>(await import('/js/version.js')).VERSION));await b.close()})()
