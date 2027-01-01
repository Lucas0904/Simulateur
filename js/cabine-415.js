// Poste du Canadair CL-415 : planche, volants et boutons dessinés par nous et posés dans la cabine 3D.
// Repère du modèle : x à droite, y vers le haut, z vers l'arrière ; Kit retourne x et z (js/cabine-kit.js).
import * as THREE from '../vendor/three.module.min.js';
import { RAD } from './geo.js';
import { Kit, bloc, gaine, V } from './cabine-kit.js';
import { pilote415, copilote415, centre415 } from './ecrans-415.js';

export function cabine415(scr) {
  const K = new Kit({ eye: [0, 0, 0], sol: -2.7, jour: -1.2, nez: 8.15, casq: -1.3, amb: 1.6 }), M = { tole: K.mat(0x7b8a8c, .72, .02, { grain: 'plastique', relief: .3 }), noir: K.mat(0x1b1e20, .55, .04), gris: K.mat(0x4a5356, .6, .05), alu: K.mat(0xb9bec3, .35, .8), rouge: K.mat(0xb51f17, .5, .03) }, TI = 3 * RAD;
  const Zp = () => 8.052, P = (x, y, e = 0) => [-x, y, Zp(y) - e];
  K.mesh(bloc(1.92, .335, .012, .003), M.tole, null, null, K.mob(P(0, -1.557, -.006), TI));
  const pan = (x, w, h, draw, px) => { const G = K.mob(P(x, -1.557, .004), TI); K.mesh(bloc(w + .012, h + .012, .006, .002), M.gris, [0, 0, -.0035], null, G); K.ecran(scr, null, 0, w, h, draw, px, { G, z: .001 }); return G; };
  const A = pan(-.628, .56, .3, pilote415, 1120), B = pan(.628, .56, .3, copilote415, 896), C = pan(0, .62, .3, centre415, 1240);
  const Z = (G, W, H, x, y, r, a) => K.zone(G, [(x / 2000 - W / 2), (H / 2 - y / 2000), .004], r, a);
  for (const G of [A, B]) { Z(G, .56, .3, 425, 440, .05, 'ech'); Z(G, .56, .3, 700, 190, .03, 'qnh'); ['pa', 'ap:hdg', 'nav', 'ap:alt', 'ap:vs', 'app'].forEach((a, i) => Z(G, .56, .3, 1054, 140 + i * 42, .011, a)); Z(G, .56, .3, 1054, 548, .014, 'parc'); }
  Z(C, .62, .3, 1131, 320, .04, 'train'); Z(C, .62, .3, 1130, 118, .04, 'volets'); Z(C, .62, .3, 330, 250, .07, 'page'); Z(C, .62, .3, 178, 528, .03, 'mot:0'); Z(C, .62, .3, 492, 528, .03, 'mot:1'); Z(C, .62, .3, 847, 240, .07, 'eau');
  // sélecteurs sous la casquette : cap, altitude, vitesse
  { const Q = K.plaque([0, -1.358, 7.975], 10 * RAD, 300, 40, { c: '#3a4244', e: .006 }); [['HDG', 'mol:hdg', S => String(Math.round(S.ap.hdg) % 360).padStart(3, '0')], ['ALT', 'mol:alt', S => String(Math.round(S.ap.alt / 100) * 100)], ['SPD', 'mol:spd', S => String(Math.round(S.ap.spd))]].forEach(([t, a, v], i) => { const x = 50 + i * 100; Q.txt(t, x - 28, 8, 3.4); K.afficheur(Q, x - 18, 22, 44, 14, (f, S) => v(S)); K.rotatif(Q, x + 24, 21, 8.5, () => 30, { a }); }); Q.fini(); }
  // volants : colonne inclinée vers l'extérieur, comme sur l'avion
  for (const s of [-1, 1]) { const G = new THREE.Group(); G.position.set(-s * .6, -2.34, 7.85); G.userData.mv = 1; K.C.add(G); K.mesh(gaine([V(0, 0, 0), V(s * -.02, .3, -.05), V(s * -.015, .6, -.13), V(0, .655, -.17)], [[.024, .024], [.02, .02], [.018, .018], [.018, .018]], 12, 20), M.noir, null, null, G);
    const W = new THREE.Group(); W.position.set(0, .655, -.19); W.userData.mv = 1; G.add(W); K.mesh(new THREE.CylinderGeometry(.032, .036, .034, 24).rotateX(Math.PI / 2), M.noir, null, null, W); for (const q of [-1, 1]) { K.mesh(gaine([V(0, 0, 0), V(q * .07, -.012, 0), V(q * .135, .004, 0), V(q * .158, .05, 0), V(q * .15, .11, -.006), V(q * .128, .142, -.01)], [[.014, .012], [.014, .012], [.015, .013], [.016, .015], [.016, .015], [.012, .012]], 12, 30), M.noir, null, null, W); } K.mesh(new THREE.CylinderGeometry(.007, .007, .01, 14).rotateX(Math.PI / 2), M.rouge, [.135, .13, -.02], null, W); K.zone(W, [.135, .13, -.025], .02, 'largue');
    K.anim.push(f => { G.rotation.x = f.sf.e * .1; W.rotation.z = f.sf.a * 1.1; }); }
  K.fin(); return K;
}
