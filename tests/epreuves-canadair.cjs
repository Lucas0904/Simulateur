// largage sur le feu, puis écopage sur la mer et nouveau largage
module.exports = async ({ p, im, dit, charge }) => {
  await im('depart'); const jet = n => p.evaluate(() => { const q = app.jeu.s.F.find(q => q[2] > 0); amene(q[0], q[1], 60, 260, 55, 105); va(85); app.act.largue(); va(45); });
  await p.evaluate(() => { const q = app.jeu.s.F[4]; amene(q[0], q[1], 30, 1100, 160, 110); }); await charge(); await im('feu'); await jet(); await p.evaluate(() => app.cams.set('cine')); await im('largage'); await p.evaluate(() => va(220)); await dit('premier'); await jet(); await p.evaluate(() => va(220)); await dit('second');
  await p.evaluate(() => { const f = app.f, x = G.lonToX(6.27), y = G.latToY(43.09); f.placeInAir(x, y, 3.2, 70, 80, -.5, 2, 0); const R = app.ctl.read, c = (x, a, b) => Math.max(a, Math.min(b, x)); window.ec = n => { app.ctl.read = i => { i.pitch = c((-.2 - (f.pos.y - 2.2)) * .15 - f.d.vs * .12 - f.om.x * 1.5, -.8, .8); i.roll = -f.d.bank * .05; app.thr = c(.5 + (76 - f.d.cas) * .1, .2, 1); return 0; }; va(n, 1 / 60); app.ctl.read = R; }; ec(420); });
  await dit('écope'); await im('ecope'); await p.evaluate(() => ec(700)); await dit('plein');
};
