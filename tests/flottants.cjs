// Contrôle : bâtiments et arbres posés sur le relief affiché, sur un grand nombre d'aérodromes.
// python3 -m http.server 8080, puis : node tests/flottants.cjs [nombre] [code OACI…]
const { chromium } = require(process.env.PW || 'playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined }), p = await b.newPage({ viewport: { width: 400, height: 280 } });
  await p.goto('http://localhost:8080/?test'); await p.waitForFunction(() => window.app && app.f && !app.pending, null, { timeout: 60000 });
  const N = +process.argv[2] || 40, only = process.argv.slice(3), ids = only.length ? only : await p.evaluate(N => { const L = app.aps.filter(a => a.rw.length).sort((a, b) => a.id < b.id ? -1 : 1), o = []; for (let i = 0; i < N; i++) o.push(L[Math.floor((i + .5) * L.length / N)].id); return o; }, N);
  await p.evaluate(() => { app.manual = true; app.r.render = () => { }; }); let bad = 0, total = 0;
  for (const id of ids) {
    await p.evaluate(id => { app.fly({ plane: 'dr400', from: id, to: null, start: 'rwy', wx: 'beau', hour: 14, day: 172 }); }, id);
    let worst = 0, q = null; for (let i = 0; i < 120; i++) {
      q = await p.evaluate(() => {
        for (let i = 0; i < 6; i++) app.frame(.001); const B = app.bld, T = app.terrain, S = 4e7, W = 2 * Math.PI * 6378137;
        const shown = (x, y) => { let best = null; for (const n of T.nodes.values()) if (n.mesh && n.mesh.visible) { const X = n.x * n.S - W / 2, Y = W / 2 - n.y * n.S; if (x >= X && x < X + n.S && y <= Y && y > Y - n.S && (!best || n.z > best.z)) best = n; } if (!best) return null; const n = best, u = (x - (n.x * n.S - W / 2)) / n.S * 32, v = (W / 2 - n.y * n.S - y) / n.S * 32, i = Math.min(31, u | 0), j = Math.min(31, v | 0), a = u - i, b = v - j, h = (i, j) => n.pos[(j * 33 + i) * 3 + 1]; return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
        let n = 0, over = 0, max = 0, wait = 0; for (const t of B.tiles.values()) { if (t.st !== 2) { wait++; continue; } if (!t.m && !t.tr) continue; if (t.m && !t.m.visible || t.tr && !t.tr.visible) { wait++; continue; } const Z = W / 2 ** 15, x0 = t.x * Z - W / 2, y0 = W / 2 - t.y * Z, near = (x, y) => Math.hypot(x - app.f.x, y - app.f.y) * t.sc < 1800;
          if (t.m) for (let i = 0; i < t.rec.length; i += Math.max(1, t.rec.length >> 5)) { const r = t.rec[i]; if (!near(r.pt[0], r.pt[1])) continue; let g = 1e9; for (let k = 0; k < r.pt.length; k += 2) { const h = shown(r.pt[k], r.pt[k + 1]); if (h !== null) g = Math.min(g, h); } if (g > 1e8) continue; const d = t.m.geometry.attributes.position.array[r.v0 * 3 + 1] - g; n++; if (d > 0) { over++; } max = Math.max(max, d); }
          if (t.tr) { const A = t.tr.geometry.attributes.tr.array, L = Z * t.sc; for (let i = 0; i < A.length / 4; i += Math.max(1, A.length >> 7)) { const x = x0 + A[i * 4] / L * Z, y = y0 - A[i * 4 + 2] / L * Z; if (!near(x, y)) continue; const h = shown(x, y); if (h === null) continue; const d = A[i * 4 + 1] - h; n++; if (d > 1) over++; max = Math.max(max, d - .5); } } }
        return { n, over, max, wait, tiles: B.tiles.size, pend: !!app.pending };
      }); if (!q.pend) worst = Math.max(worst, q.max); if (!q.pend && !q.wait && q.tiles > 15 && i > 25) break; await p.waitForTimeout(150);
    }
    total += q.n; const ko = q.max > 1.5; if (ko) bad++; console.log(`${ko ? 'DÉFAUT' : 'bon   '} ${id}  ${q.n} objets, écart final ${q.max.toFixed(2)} m, pire écart vu ${worst.toFixed(2)} m, en attente ${q.wait}`);
  }
  console.log(`${ids.length} aérodromes, ${total} objets contrôlés, ${bad} aérodrome(s) avec un objet à plus de 1,5 m au-dessus du sol.`); await b.close(); process.exit(bad ? 1 : 0);
})();
