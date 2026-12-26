// Pilote simulé d'un vol complet, chargé dans la page par tests/vol-complet.cjs : il n'utilise que les commandes du joueur.
import { pilote } from './pilote-main.mjs';
import { KT, FT, NM, DEG, RAD, clamp, wrap180, scaleAt } from '../js/geo.js';
export function copilote(app) {
  const f = app.f, s = f.s, log = [], o = { roll: 0, pitch: 0, yaw: 0, brake: 0 }, rd = app.ctl.read.bind(app.ctl); let P = null, vieux = '', nu = 0, vfr = 0, T0 = f.time;
  const hhmm = () => `${Math.floor(app.hour)}h${String(Math.floor(app.hour % 1 * 60)).padStart(2, '0')}`, dit = t => { if (t !== vieux) { vieux = t; log.push(`${hhmm()} ${t}`); } };
  app.ctl.read = (n, dt) => { const r = rd(n, dt); Object.assign(n, o); if (P && P.main) P.pas(dt, n); return r; };
  const ligne = dt => { // suit la ligne verte au palonnier
    const r = app.hub.r; if (!r) { o.brake = f.d.gs > .3 ? .3 : 0; app.thr = 0; return false; } const [X, Z] = r.R.loc(f.x, f.y), nez = app.hub.geo().nez, h0 = f.d.hdg * RAD, x = X + Math.sin(h0) * nez, z = Z - Math.cos(h0) * nez, s0 = r.v.pres(x, z, r.s - 20, r.s + 120)[0], L = Math.max(10, f.d.gs * 2.2), q = r.v.en(s0 + L), cap = Math.atan2(q[0] - x, -(q[1] - z)) * DEG;
    o.yaw = clamp(wrap180(cap - f.d.hdg) * .035, -1, 1); const c = app.hub.texte(), stop = c && c.o, reste = r.v.L - s0, ar = stop ? r.arrets.map(a => r.v.pres(...r.R.loc(a.x, a.y))[0] - s0).filter(d => d > -8).sort((a, b) => a - b)[0] : 1e9;
    let v = Math.min(8, r.v.en(s0 + 12)[2] || 8, Math.sqrt(2 * .4 * Math.max(0, Math.min(ar - 6, app.hub.but && app.hub.but.poste ? reste : 1e9)))); if (Math.abs(wrap180(cap - f.d.hdg)) > 25) v = Math.min(v, 3); const auPoste = app.hub.but && app.hub.but.poste && reste < 90; if (auPoste) v = Math.min(v, Math.max(.8, reste * .07)); // doucement : la neige freine mal
    for (const a of app.trafic.avions) { if (a.haut > 10) continue; const k = scaleAt(f.y), dx = (a.x - f.x) * k, dy = (a.y - f.y) * k, d = Math.hypot(dx, dy); if (d < 90 && a.gs > .5 && Math.abs(wrap180(Math.atan2(dx, dy) * DEG - f.d.hdg)) < 35) v = 0; if (a.gs <= .5) { const [ax, az] = r.R.loc(a.x, a.y); for (let u = 15; u < 75; u += 10) { const e = r.v.en(Math.min(r.v.L, s0 + u)); if (Math.hypot(e[0] - ax, e[1] - az) < 28 && a.phase !== 'parking') v = 0; } } } // laisse passer, et garde ses distances
    const e = v - f.d.gs; app.thr = clamp(e > .3 ? .12 + e * .05 : 0, 0, .35); const gl = .75 / (app.env.mu || 1); o.brake = e < (auPoste ? -.2 : -.6) || v < .1 ? clamp((.12 - e * .08) * gl, 0, .8) : 0; return true;
  };
  return { log, fini: () => app.ligne.e === 'fini', pas(dt) {
    const l = app.ligne, atc = app.atc, ap = app.ap, d = f.d, agl = d.ra / FT, t = f.time - T0; o.roll = o.pitch = 0;
    if (f.crashed) return dit('ACCIDENT ' + f.crashed); dit(`${l.e}/${atc.ph}${app.hub.push ? '/repoussage' : ''}`);
    if (l.e === 'embarque') { if (l.bord >= 1) app.act.porte(); return; }
    if (l.e === 'debarque' || l.e === 'fini') return;
    if (l.e === 'depart' || l.e === 'roulage') {
      if (app.hub.push) { if (f.eng.every(e => !e.on && !e.dem)) app.demarrer(0); return; }
      if (app.hub.auPoste() && app.hub.taille(s.id) < 3) { if (atc.cl.repousse) { const O = app.hub.options(); if (O.length) app.hub.pousse(O[0]); } return; }
      for (let i = 0; i < f.eng.length; i++) if (!f.eng[i].on) { if (!f.eng.some(e => e.dem)) { const m = app.demarrer(i); if (m) dit('démarrage : ' + m); } return; }
      f.flap = 1; f.armed = !!s.autobrake; if (!atc.cl.roule && !atc.cl.aligne) return; f.park = false;
      const q = app.flat.onRunway(f.x, f.y), t = atc.axe(atc.A, atc.rwD), R = atc.rep(t, f.x, f.y), xt = R.xt * NM, dh = wrap180(t.hdg - d.hdg);
      if (!f.onGround) o.roll = clamp(-d.bank * .03, -.3, .3); if (atc.cl.aligne && (atc.cl.decolle && d.gs > 15 || !app.hub.r || q && q.r.ap === atc.A && Math.abs(xt) < 60)) { // alignement puis décollage
        o.yaw = clamp((dh - clamp(xt * (d.gs > 12 ? .25 : 1.6), -35, 35)) * (d.gs > 20 ? .06 : .04), -1, 1);
        if (atc.cl.decolle && Math.abs(dh) < 8 && Math.abs(xt) < 8 || d.gs > 15) { app.thr = 1; o.brake = 0; if (d.cas > s.vr) o.pitch = d.pitch < 10 ? .35 : .05; } else { const v = atc.ph === 'aligne' && Math.abs(dh) < 8 && Math.abs(xt) < 8 ? 0 : 4; app.thr = d.gs < v ? .15 : 0; o.brake = d.gs > v + .5 ? .3 : 0; } return;
      }
      ligne(dt); return;
    }
    if (!f.onGround && l.e !== 'arrivee') {  o.yaw = 0;
      if (l.e === 'montee' && agl < 700) { o.pitch = clamp((10 - d.pitch) * .06, -.2, .3); o.roll = clamp(-d.bank * .03, -.3, .3); if (agl > 80) f.gear = 0; }
      if (l.e === 'montee' && agl > 700 && !ap.on) { ap.spd = s.vy; ap.set.spd = true; if (!ap.athr) ap.toggle('spd'); const A = ap.alt; ap.engage(); ap.alt = Math.max(A, atc.cl.alt || 0); ap.vs = s.id === 'dr400' ? 500 : 1800; ap.route(); if (ap.lat !== 'NAV') { ap.lat = 'NAV'; } dit('pilote automatique'); }
      if (atc.vfr && l.e === 'descente' && !vfr && ap.on) { vfr = 1; const m = ap.descente(null, true), q = ap.approche(); dit(`descente à vue${m ? ', ' + m : ''}${q ? ', ' + q : ''}`); }
      const app_ = ap.app || atc.ph === 'finale' || atc.ph === 'guidage', dist = app.arr ? Math.hypot(ap.dev().along, ap.dev().xt) / NM : 99;
      if (l.e !== 'montee' || agl > 3000) { const n = Math.min(s.flaps.length - 1, !app_ || dist > 16 ? 0 : dist > 10 ? 1 : agl > 2200 ? 2 : 9); if (n < f.flap || n > f.flap && d.cas < s.flaps[f.flap + 1].v - 3) f.flap += Math.sign(n - f.flap); }
      if (ap.on) { const v = d.alt / FT < 10500 ? 245 : Math.min(s.cruise, 295); let c = !app_ || dist > 25 ? v : dist > 15 ? 210 : dist > 9 ? 175 : s.vref + 5; if (atc.cl.spd && dist > 5) c = Math.min(c, atc.cl.spd); ap.spd = c; ap.athr = true; }
      if (app_ && (dist < 8 || agl < 2300)) { f.gear = 1; f.armed = !!s.autobrake; app.ab = 2; }
      if (ap.gsCap && !P) { P = pilote(f, ap); } if (P && !P.main) P.pas(dt, o); if (P && P.gaz0) app.thr = 0; if (P && P.main && d.vs > 1 && agl > 120) dit('remise de gaz non gérée');
      app.ts = agl > 3000 && !P && !app_ ? 4 : 1; return;
    }
    if (l.e === 'montee' && f.onGround) { const T = atc.axe(atc.A, atc.rwD), xt = atc.rep(T, f.x, f.y).xt * NM; app.thr = 1; o.brake = 0; o.yaw = clamp((wrap180(T.hdg - d.hdg) - clamp(xt * .25, -35, 35)) * .06, -1, 1); if (d.cas > s.vr) o.pitch = d.pitch < 10 ? .35 : .05; return; } // la montée est annoncée avant que les roues quittent le sol
    if (l.e === 'arrivee' || f.onGround) { app.ts = 1; app.thr = 0; if (P && d.gs > 12) { f.reverse = d.gs > 35 ? 1 : 0; return; } P = null; f.reverse = 0; f.spoil = 0; f.armed = false; f.flap = 0; app.ab = 0;
      if (app.hub.auPoste() || app.hub.but === null && app.poste && d.gs < .3 && ++nu > 300) { f.park = true; app.thr = 0; o.brake = 1; for (let i = 0; i < f.eng.length; i++) if (f.eng[i].on) app.arreter(i); return; }
      const q = app.flat.onRunway(f.x, f.y); if (!app.hub.r && q) { const h = Math.abs(wrap180(q.r.hdg - d.hdg)) < 90 ? q.r.hdg : q.r.hdg + 180; o.yaw = clamp(wrap180(h - d.hdg) * .05, -1, 1); o.brake = 0; app.thr = d.gs < 6 ? .12 : 0; return; } ligne(dt); }
  } };
}
