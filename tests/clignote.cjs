// Appareil lent simulé : compte les images noires montrées et les changements de définition.
// PW=/opt/node-tools/node_modules/playwright URL=http://localhost:8080 node tests/clignote.cjs
const { chromium } = require(process.env.PW || 'playwright'), URL = process.env.URL || 'http://localhost:8080';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}) }), p = await b.newPage({ viewport: { width: 420, height: 300 }, deviceScaleFactor: 2 }); p.on('pageerror', e => console.log('ERREUR', e.message));
  await p.goto(URL + '/'); await p.waitForFunction(() => window.app && app.f && !app.pending && app.ui, null, { timeout: 90000 }); await p.evaluate(() => { app.manual = true; app.fly({ plane: 'falcon8x', from: 'LFXU', to: 'LFXU', start: 'air', alt: 3000, wx: 'beau', hour: 11, day: 172 }); }); await p.waitForFunction(() => app.phase === 'fly', null, { timeout: 60000 });
  const R = await p.evaluate(async () => {
    const cv = app.r.domElement, t = document.createElement('canvas'), x = t.getContext('2d', { willReadFrequently: true }); t.width = 16; t.height = 12; let noires = 0, chg = 0, montees = 0, n = 0, w = cv.width;
    const im = raw => { app.frame(.03, raw); x.clearRect(0, 0, 16, 12); x.drawImage(cv, 0, 0, 16, 12); const d = x.getImageData(0, 0, 16, 12).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; n++; if (s / 192 < 12) noires++; const e = app.img ? app.img.pw : cv.width; if (e !== w) { if (n > 3) chg++; if (e > w && n > 3) montees++; w = e; } };
    const tour = async (k, raw) => { for (let i = 0; i < k; i++) { im(raw); if (i % 5 === 0) await new Promise(r => setTimeout(r)); } };
    for (let i = 0; i < 4; i++) { await tour(24, .4); app.ft = .01; await tour(8, .02); dispatchEvent(new Event('resize')); await tour(1, .2); } // ralentit, puis repart vite, quatre fois
    return { images: n, noires, changements: chg, montees };
  });
  console.log(R); const ok = R.noires === 0 && R.montees === 0 && R.changements >= 1 && R.changements <= 2; console.log(ok ? 'Pas de clignotement.' : 'ÉCHEC'); await b.close(); process.exit(ok ? 0 : 1);
})();
