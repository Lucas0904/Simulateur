module.exports = async ({ p, im, dit, charge }) => {
  await im('depart'); await p.evaluate(() => { const c = app.jeu.s.V; amene(...c, 200, 1500, 260, 100); }); await charge(); await p.evaluate(() => va(20)); await dit('vue'); await im('loin');
  for (let k = 0; k < 2; k++) { await p.evaluate(k => { amene(...app.jeu.s.V, 200, k ? 125 : 600, 140, 95); va(8); app.jeu.agit(); va(70); }, k); if (k) await im('colis'); await p.evaluate(k => va(k ? 520 : 20), k); await dit('colis ' + k); }
  await p.evaluate(() => { const c = app.jeu.s.V; amene(...c, 200, 130, 50, 80); app.cams.set('cockpit'); }); await im('pres');
  await p.evaluate(() => { app.jeu.pose({ ap: app.byId.get('LFLJ'), sc: 80 }); }); await dit('fin'); await im('fin');
};
