// Fiches des avions : masse, géométrie, aérodynamique, moteurs, vitesses.
// Sources des chiffres publiés et part estimée : docs/AVIONS.md
// Unités SI, sauf vitesses en nœuds. Positions : [droite, haut, arrière] depuis le centre de gravité.
const inertia = (m, b, L, rx = 0.25, ry = 0.38, rz = 0.39) => [m * (b * rx / 2) ** 2, m * (L * ry / 2) ** 2, m * ((b + L) / 2 * rz / 2) ** 2];
const base = { cgY: 0, stallK: 45, servo: 4, wingDrop: 0.035, torque: 0, pfactor: 0, swirl: 0, groundPitch: 0, spoilCD: 0, flapT: 2.5, gBreak: 6.5, maxSink: 5, gearT: [8, 8] }; // gearT : sortie et rentrée du train (s)
const light = { CLde: 0.25, Cma: -0.95, Cmq: -14, Cmde: 0.5, CYb: -0.4, CYdr: 0.12, Clb: -0.075, Clp: -0.48, Clr: 0.22, Clda: 0.045, Cldr: 0.004, Cnb: 0.075, Cnr: -0.12, Cnda: 0.012, Cndr: 0.045, Cnp: -0.04 };
const liner = { CLde: 0.2, Cma: -1.15, Cmq: -24, Cmde: 0.62, CYb: -0.75, CYdr: 0.16, Clb: -0.13, Clp: -0.45, Clr: 0.2, Clda: 0.055, Cldr: 0.008, Cnb: 0.13, Cnr: -0.22, Cnda: 0.006, Cndr: 0.07, Cnp: -0.03 };
const gearSet = (nx, ny, nz, mx, my, mz, k, c, steer) => {
  const t = mz - nz, n = mz / t, m = -nz / t; // répartition statique du poids
  return [{ p: [0, ny, nz], k: k * n, c: c * n, steer }, { p: [-mx, my, mz], k: k * m / 2, c: c * m / 2, brake: 1 }, { p: [mx, my, mz], k: k * m / 2, c: c * m / 2, brake: 1 }];
};

export const PLANES = {
  dr400: {
    ...base, ...light, id: 'dr400', name: 'Robin DR400/120 Dauphin 2+2', short: 'DR400', cat: '120 ch, F-GSRK', from: "L'avion école F-GSRK, bois et toile, construit à Dijon. 120 ch, hélice à pas fixe.",
    empty: 541, payload: 280, fuel: 79, fuel0: 1, Imass: 800, I: inertia(800, 8.72, 7.1, 0.28, 0.38, 0.4),
    S: 13.6, b: 8.72, c: 1.71, L: 7.1, CL0: 0.32, CLa: 4.6, CLmax: 1.43, CD0: 0.0224, k: 0.076, Cm0: 0.045, Mcr: 0.6, gearCD: 0,
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 166 }, { n: '15°', CL: 0.25, CLm: 0.22, CD: 0.006, Cm: -0.02, v: 92 }, { n: '60°', CL: 0.55, CLm: 0.42, CD: 0.05, Cm: -0.05, v: 92 }],
    engines: [{ type: 'piston', P: 88e3, Ts: 1900, eta: 0.74, rpm: 2800, tours: [1550, 8.6, 2150], sfc: 0.000076, windmill: 0.28, windN: 6, drag: 0.23, disc: 2.63, queue: 0.5, p: [0, 0, -1.9] }], torque: 0.18, swirl: 0.2, pfactor: 0.2, Clda: 0.0295, Clb: -0.062, Cnda: 0.004,
    gear: gearSet(0, -1.05, -1.35, 1.3, -1.05, 0.45, 9, 6, 22), fixedGear: true, maxSink: 4.5, gBreak: 5.5,
    hull: [[-4.3, 0.35, 0.2, 'w'], [4.3, 0.35, 0.2, 'w'], [0, -0.35, 4.1, 't'], [0, -0.5, -2.3], [0, 0.95, 0]],
    vr: 55, v2: 70, vref: 65, vy: 78, cruise: 105, vmo: 166, vs0: 45, vs1: 51, ceil: 11800, toFlap: 1, toTrim: 0.06, cruiseAlt: 3500, glass: false,
  },
  dr500: {
    ...base, ...light, id: 'dr500', fam: 'dr400', name: 'Robin DR500 Président', short: 'DR500', cat: '200 ch, F-HLMD', from: 'Le grand frère du DR400 : 200 ch à injection, hélice à pas variable, cabine élargie. Construit à Dijon.',
    empty: 650, payload: 367, fuel: 132.5, fuel0: 1, Imass: 1050, I: inertia(1050, 8.82, 7.22, 0.28, 0.38, 0.4),
    S: 14.2, b: 8.82, c: 1.71, L: 7.22, CL0: 0.32, CLa: 4.6, CLmax: 1.27, CD0: 0.0232, k: 0.076, Cm0: 0.045, Mcr: 0.6, gearCD: 0,
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 166 }, { n: '15°', CL: 0.25, CLm: 0.17, CD: 0.004, Cm: -0.02, v: 92 }, { n: '60°', CL: 0.5, CLm: 0.28, CD: 0.05, Cm: -0.05, v: 92 }],
    engines: [{ type: 'piston', P: 147e3, Ts: 3400, eta: 0.795, rpm: 2700, cs: 1, sfc: 0.0000822, windmill: 0.26, windN: 6, drag: 0.19, disc: 2.63, queue: 0.5, p: [0, 0, -1.99] }], torque: 0.18, swirl: 0.2, pfactor: 0.2, Clda: 0.0295, Clb: -0.062, Cnda: 0.004,
    gear: gearSet(0, -1.05, -1.35, 1.3, -1.05, 0.45, 9, 6, 22), fixedGear: true, maxSink: 4.5, gBreak: 5.5,
    hull: [[-4.3, 0.35, 0.2, 'w'], [4.3, 0.35, 0.2, 'w'], [0, -0.35, 4.1, 't'], [0, -0.5, -2.4], [0, 1, 0]],
    vr: 60, v2: 84, vref: 70, vy: 92, cruise: 135, vmo: 166, vs0: 55, vs1: 60, ceil: 14500, toFlap: 1, toTrim: 0.06, cruiseAlt: 5500, glass: false,
  },
  ask21: {
    ...base, ...light, id: 'ask21', fam: 'dr400', planeur: true, name: 'Schleicher ASK 21', short: 'ASK 21', cat: 'Planeur biplace école', from: 'Le planeur école des clubs : 17 m d\'envergure, aucun moteur. On monte au treuil ou derrière un remorqueur, puis on cherche les ascendances sous les cumulus, fortes en été au milieu du jour, et le long des pentes au vent.',
    empty: 360, payload: 180, fuel: 1, fuel0: 1, Imass: 540, I: [8900, 2350, 10600],
    S: 17.95, b: 17, c: 1.12, L: 8.35, CL0: 0.42, CLa: 5.5, CLmax: 1.27, CD0: 0.0088, k: 0.0255, Cm0: 0.085, Mcr: 0.7, gearCD: 0, spoilCD: 0.082, spoilCL: 0.07, stallK: 55, wingDrop: 0.02,
    CLde: 0.3, Cma: -1, Cmq: -20, Cmde: 0.75, CYb: -0.35, CYdr: 0.11, Clb: -0.095, Clp: -0.56, Clr: 0.24, Clda: 0.079, Cldr: 0.003, Cnb: 0.05, Cnr: -0.05, Cnda: 0.018, Cndr: 0.032, Cnp: -0.06,
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 151 }], engines: [{ type: 'piston', P: 1, Ts: 0.001, eta: 0.1, rpm: 1, sfc: 0, windmill: 0, drag: 0, p: [0, 0, 0] }],
    gear: [{ p: [0, -0.62, -1.97], k: 2, c: 1, steer: 0.01 }, { p: [0, -0.64, 0.316], k: 9, c: 6, brake: 1 }, { p: [0, -0.18, 4.93], k: 2, c: 1 }, { p: [-8.4, 0.5, 0.07], k: 0.5, c: 0.4, bout: 1 }, { p: [8.4, 0.5, 0.07], k: 0.5, c: 0.4, bout: 1 }],
    fixedGear: true, maxSink: 4.5, gBreak: 6.5, hull: [[-8.4, 0.75, 0, 'w'], [8.4, 0.75, 0, 'w'], [0, -0.3, -2.7], [0, 0.55, -0.7]],
    vr: 41, v2: 54, vref: 52, vy: 43, cruise: 57, vmo: 151, vs0: 39, vs1: 38, ceil: 26000, cruiseAlt: 4000, glass: false, finesse: 33.5, vtreuil: 81, vremorque: 97,
  },
  ec130: {
    ...base, ...light, id: 'ec130', fam: 'dr400', helico: { rpm: 386, R: 5.345, pales: 3, corde: 0.35, a: 5.7, lock: 6.6, J: 960, h: [0, 1.62, -0.05], bas: 1.55, mat: 0.05, moyeu: 46e3, queue: 6.05, pas: [0.02, 0.27], cd: 0.0095, kind: 1.2, P: 557e3, therm: 1.14, sfc: 250, f: [1.05, 7, 5.5], ph: [1.1, -0.12, 4.1], der: [1.1, 0.16] }, name: 'Airbus Helicopters H130 (EC130 B4)', short: 'EC130', cat: 'Hélicoptère monoturbine', from: 'L\'hélicoptère des vols touristiques et des transports sanitaires : rotor arrière caréné, grande cabine vitrée, pilote à gauche. Il décolle et se pose partout.',
    empty: 1400, payload: 260, fuel: 430, fuel0: 0.6, Imass: 2100, I: [1100, 4500, 3900], S: 10, b: 5, c: 2, L: 10.7, CL0: 0, CLa: 1, CLmax: 1.2, CD0: 0.1, k: 0.03, Cm0: 0, Cma: -1, Cmq: -10, Cmde: 1,
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 155 }], engines: [{ type: 'turboprop', P: 557e3, Ts: 1, eta: 0.1, flat: 1.14, rpm: 386, sfc: 0, windmill: 0, drag: 0, p: [0, 0, 0] }],
    gear: [[-1.09, -1.5], [1.09, -1.5], [-1.09, 1.25], [1.09, 1.25]].map(([x, z]) => ({ p: [x, -1.565, z], k: 6, c: 4, patin: 1, steer: 0.001 })), fixedGear: true, maxSink: 3.6, gBreak: 4.5,
    hull: [[-5, 1.75, 0, 'w'], [5, 1.75, 0, 'w'], [0, 1.6, -5, 'w'], [0, -0.75, 6.3, 't'], [0, -1, -2.6], [0, -1.1, 0]],
    vr: 40, v2: 60, vref: 60, vy: 70, cruise: 125, vmo: 155, vs0: 0, vs1: 0, ceil: 23000, cruiseAlt: 3000, glass: false, piste: 30, rate: 1500,
  },
  dhc6: {
    ...base, ...light, id: 'dhc6', name: 'DHC-6 Twin Otter', short: 'Twin Otter', cat: 'Biturbine à décollage court', from: 'Dix-neuf places, train fixe et grands volets : l\'avion des îles, de Saint-Barthélemy aux Saintes. Livrée antillaise.',
    empty: 3350, payload: 1500, fuel: 1114, fuel0: 0.55, Imass: 5200, I: inertia(5200, 19.81, 15.77, 0.25, 0.36, 0.38),
    S: 39, b: 19.81, c: 1.98, L: 15.77, CL0: 0.35, CLa: 5.4, CLmax: 1.62, CD0: 0.039, k: 0.042, Cm0: 0.05, Cma: -1.5, Cmq: -34, Cmde: 1.05, Clda: 0.05, Clp: -0.55, Mcr: 0.5, gearCD: 0, flapT: 7,
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 166 }, { n: '10', CL: 0.35, CLm: 0.38, CD: 0.012, Cm: -0.03, v: 103 }, { n: '20', CL: 0.68, CLm: 0.72, CD: 0.035, Cm: -0.06, v: 93 }, { n: '37', CL: 1.1, CLm: 1.2, CD: 0.1, Cm: -0.1, v: 93 }],
    engines: [-2.857, 2.857].map(x => ({ type: 'turboprop', P: 462e3, Ts: 11500, eta: 0.79, flat: 1.15, rpm: 2110, sfc: 0.00011, windmill: 0.5, windN: 3, drag: 0.12, disc: 5.27, queue: 0.25, p: [x, 0.66, -2.2] })),
    gear: gearSet(0, -2.33, -4.02, 1.9, -2.33, 0.53, 7, 5.5, 55), fixedGear: true, maxSink: 5, gBreak: 5,
    hull: [[-9.7, 0.95, 0.3, 'w'], [9.7, 0.95, 0.3, 'w'], [0, -0.3, 8.6, 't'], [0, -1.25, -4.5], [0, 3.5, 8.5], [0, -1.3, 0]],
    vr: 70, v2: 80, vref: 74, vy: 100, cruise: 145, vmo: 166, vs0: 56, vs1: 73, ceil: 25000, toFlap: 1, toTrim: 0.03, cruiseAlt: 9000, glass: false, ils: true, autobrake: false,
  },
  cl415: {
    ...base, ...light, id: 'cl415', name: 'Canadair CL-415', short: 'Canadair', cat: 'Avion amphibie bombardier d\'eau', from: 'Le Pélican de la Sécurité civile : il se pose sur la mer ou sur un lac, remplit 6 137 litres en 12 secondes et les largue sur le feu.',
    empty: 12995, payload: 0, fuel: 4626, fuel0: 0.5, Imass: 16000, I: inertia(16000, 28.63, 19.82, 0.26, 0.36, 0.38),
    S: 100.34, b: 28.63, c: 3.53, L: 19.82, CL0: 0.14, CLa: 5.2, CLmax: 1.5, CD0: 0.0505, k: 0.049, Cm0: 0.05, Cma: -1.7, Cmq: -36, Cmde: 1.15, Clda: 0.042, Clp: -0.55, Cnb: 0.09, Cndr: 0.06, Mcr: 0.5, gearCD: 0.027, gearT: [7, 7], vlo: [140, 140], vle: 150, flapT: 5, servo: 3,
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 190 }, { n: '10', CL: 0.3, CLm: 0.34, CD: 0.012, Cm: -0.03, v: 150 }, { n: '15', CL: 0.45, CLm: 0.48, CD: 0.022, Cm: -0.045, v: 145 }, { n: '25', CL: 0.72, CLm: 0.68, CD: 0.05, Cm: -0.07, v: 135 }],
    engines: [-3.41, 3.41].map(x => ({ type: 'turboprop', P: 1775e3, Ts: 33000, eta: 0.785, flat: 1.25, rpm: 1200, sfc: 0.0000785, windmill: 0.4, windN: 3, drag: 0.1, disc: 12.38, queue: 0.2, p: [x, 2.16, -3.4] })), cgY: 0.9,
    gear: gearSet(0, -2.56, -6.41, 2.39, -2.56, 0.73, 6, 4.6, 65), maxSink: 5, gBreak: 4.5,
    hull: [[-14, 1.3, 0.6, 'w'], [14, 1.3, 0.6, 'w'], [0, -1.6, 8.2, 't'], [0, -1.6, -7.9], [0, 6.1, 11], [0, -2.2, 0.4]],
    flot: [{ p: [0, -1.55, -7.7], K: 45e3, a: 0.5 }, { p: [0, -2.05, -3.8], K: 95e3, a: 1 }, { p: [0, -2.2, 0.3], K: 130e3, a: 1.7 }, { p: [0, -1.65, 7.6], K: 62e3, a: 0.6, dir: 1 }, { p: [-13.2, -0.76, 0.4], K: 16e3, a: 0.12, w: 1 }, { p: [13.2, -0.76, 0.4], K: 16e3, a: 0.12, w: 1 }], // coque et ballonnets : raideur de flottaison (N/m), surface de planage (m²)
    eau: { l: 6137, n: 2 }, ecope: true,
    vr: 75, v2: 92, vref: 84, vy: 120, cruise: 175, vmo: 190, vs0: 68, vs1: 76, ceil: 20000, toFlap: 1, toTrim: 0.03, cruiseAlt: 8500, glass: false, ils: true, autobrake: false, piste: 1000, rate: 1000,
  },
  atr72: {
    ...base, ...liner, id: 'atr72', name: 'ATR 72-600', short: 'ATR 72', cat: 'Avion de ligne régional', from: 'Biturbopropulseur de 72 places, assemblé à Toulouse. Il dessert les îles et les petites pistes.',
    empty: 13450, payload: 6500, fuel: 5000, fuel0: 0.4, Imass: 20000, I: inertia(20000, 27.05, 27.17, 0.27),
    S: 61, b: 27.05, c: 2.3, L: 27.17, CL0: 0.32, CLa: 5.7, CLmax: 1.68, CD0: 0.0285, k: 0.0335, Cm0: 0.05, Clda: 0.032, Cma: -3, Cmq: -100, Cmde: 1.9, Mcr: 0.56, gearCD: 0.021, gearT: [8, 8], vlo: [170, 160], vle: 185, clb: 0.88, flapT: 6, servo: 3,
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 250 }, { n: '15', CL: 0.42, CLm: 0.62, CD: 0.02, Cm: -0.05, v: 185 }, { n: '30', CL: 0.78, CLm: 0.98, CD: 0.062, Cm: -0.09, v: 150 }],
    engines: [-4.05, 4.05].map(x => ({ type: 'turboprop', P: 1846e3, Ts: 47000, eta: 0.85, flat: 1.32, rpm: 1200, sfc: 0.0000775, windmill: 0.35, windN: 3, drag: 0.09, disc: 12.13, queue: 0.12, p: [x, 1.11, -2.9] })), cgY: -0.1,
    gear: gearSet(0, -2.12, -10.25, 2.05, -2.12, 0.95, 6.5, 5, 60), maxSink: 4.6, gBreak: 4.5,
    hull: [[-13.4, 1.9, 0.6, 'w'], [13.4, 1.9, 0.6, 'w'], [0, -0.55, 10.5, 't'], [0, -1.15, -10], [0, 5, 14], [0, -1.35, 0]],
    vr: 110, v2: 116, vref: 111, vy: 160, cruise: 210, vmo: 250, mmo: 0.55, vs0: 84, vs1: 106, ceil: 25000, toFlap: 1, cruiseAlt: 21000, glass: 'atr', ils: true, autobrake: false, callouts: true, ligne: true, piste: 1100, rate: 1200,
  },
  tbm930: {
    ...base, ...light, id: 'tbm930', name: 'Daher TBM 930', short: 'TBM 930', cat: 'Turbopropulseur', from: "Monoturbine d'affaires très rapide, construit à Tarbes.",
    empty: 2100, payload: 350, fuel: 887, Imass: 2900, I: inertia(2900, 12.83, 10.74, 0.25, 0.38, 0.4),
    S: 18, b: 12.83, c: 1.51, L: 10.74, CL0: 0.3, CLa: 5.1, CLmax: 1.55, CD0: 0.018, k: 0.07, Cm0: 0.05, Mcr: 0.62, gearCD: 0.022, vlo: [178, 150], vle: 178,
    flaps: [{ n: 'UP', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 266 }, { n: 'T/O', CL: 0.3, CLm: 0.3, CD: 0.015, Cm: -0.03, v: 178 }, { n: 'LDG', CL: 0.8, CLm: 0.95, CD: 0.06, Cm: -0.07, v: 122 }],
    engines: [{ type: 'turboprop', P: 634e3, Ts: 13500, eta: 0.8, flat: 2.6, rpm: 2000, sfc: 0.000088, windmill: 0.6, drag: 0.12, disc: 4.19, queue: 0.35, p: [0, 0, -3.6] }], torque: 0.25, swirl: 0.25, pfactor: 0.3,
    Cma: -1.05, Cmq: -18, gear: gearSet(0, -1.45, -2.4, 1.95, -1.45, 0.5, 8, 6, 25), maxSink: 4.5, gBreak: 6,
    hull: [[-6.3, 0.35, 0.3, 'w'], [6.3, 0.35, 0.3, 'w'], [0, -0.1, 6, 't'], [0, -0.75, -2.5], [0, 1.2, 0]],
    vr: 85, v2: 110, vref: 85, vy: 124, cruise: 230, vmo: 266, vs0: 65, vs1: 81, ceil: 31000, toFlap: 1, toTrim: 0.05, cruiseAlt: 24000, glass: 'g3000', autobrake: false,
  },
  a320: {
    ...base, ...liner, id: 'a320', name: 'Airbus A320neo', short: 'A320neo', cat: 'Avion de ligne', from: 'Biréacteur moyen-courrier assemblé à Toulouse. Commandes de vol électriques.',
    empty: 44300, payload: 14500, fuel: 18600, Imass: 66000, I: inertia(66000, 35.8, 37.57),
    S: 124, b: 35.8, c: 4.19, L: 37.57, CL0: 0.24, CLa: 5.3, CLmax: 1.45, CD0: 0.0195, k: 0.041, Cm0: 0.05, Mcr: 0.765, gearCD: 0.03, gearT: [16, 11], vlo: [250, 220], vle: 280, spoilCD: 0.05, clb: 0.75, flapT: 5, servo: 2.6,
    slat1: { CL: 0.02, CLm: 0.5, CD: 0.006, Cm: -0.01, v: 230, ret: 210 },
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 350 }, { n: '1+F', CL: 0.22, CLm: 0.65, CD: 0.01, Cm: -0.03, v: 215 }, { n: '2', CL: 0.4, CLm: 0.95, CD: 0.018, Cm: -0.05, v: 200 }, { n: '3', CL: 0.58, CLm: 1.12, CD: 0.026, Cm: -0.07, v: 185 }, { n: 'FULL', CL: 0.8, CLm: 1.3, CD: 0.044, Cm: -0.09, v: 177 }],
    engines: [-5.75, 5.75].map(x => ({ type: 'jet', T: 120600, spool: 1.3, idle: 0.045, lapse: 0.82, kM: 0.74, kM2: 0.36, sfc: 0.0139, drag: 0.35, p: [x, -1.6, -3.2] })), cgY: -0.4,
    fbw: { gMax: 2.5, gMin: -1, aMax: 15, pMax: 15, bankMax: 67, flare: true }, gear: gearSet(0, -3.35, -11.2, 3.79, -3.35, 1.44, 5.5, 4.5, 70), maxSink: 4.3, gBreak: 4.5,
    hull: [[-17.6, 1.1, 4, 'w'], [17.6, 1.1, 4, 'w'], [0, -0.6, 14.5, 't'], [0, -1.9, -12], [-5.75, -2.75, -3, 'w'], [5.75, -2.75, -3, 'w'], [0, -2, 2]],
    vr: 138, v2: 143, vref: 136, vy: 250, cruise: 290, mCruise: 0.78, vmo: 350, mmo: 0.82, vs0: 108, vs1: 160, ceil: 39800, toFlap: 1, cruiseAlt: 34000, glass: 'airbus', ils: true, autoland: true, autobrake: true, callouts: true,
  },
  b737: {
    ...base, ...liner, id: 'b737', name: 'Boeing 737 MAX 8', short: '737 MAX', cat: 'Avion de ligne', from: 'Biréacteur moyen-courrier de Boeing, moteurs LEAP-1B et ailettes doubles. Manche classique et câbles : il faut le compenser à la main.',
    empty: 45070, payload: 14500, fuel: 20730, fuel0: 0.4, Imass: 66000, I: inertia(66000, 35.92, 39.52),
    S: 127, b: 35.92, c: 3.96, L: 39.52, CL0: 0.2, CLa: 5.3, CLmax: 1.42, CD0: 0.0192, k: 0.04, Cm0: 0.05, Cma: -3, Cmq: -140, Cmde: 1.2, Mcr: 0.775, Clda: 0.032, gearCD: 0.026, gearT: [13, 9], vlo: [270, 235], vle: 320, spoilCD: 0.05, clb: 0.8, flapT: 12, servo: 4,
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 340 }, { n: '1', CL: 0.1, CLm: 0.4, CD: 0.007, Cm: -0.01, v: 250 }, { n: '2', CL: 0.16, CLm: 0.5, CD: 0.01, Cm: -0.016, v: 250 }, { n: '5', CL: 0.27, CLm: 0.64, CD: 0.014, Cm: -0.026, v: 250 }, { n: '10', CL: 0.36, CLm: 0.74, CD: 0.018, Cm: -0.034, v: 210 }, { n: '15', CL: 0.45, CLm: 0.84, CD: 0.022, Cm: -0.042, v: 200 }, { n: '25', CL: 0.58, CLm: 1, CD: 0.031, Cm: -0.055, v: 190 }, { n: '30', CL: 0.68, CLm: 1.1, CD: 0.042, Cm: -0.066, v: 175 }, { n: '40', CL: 0.82, CLm: 1.18, CD: 0.062, Cm: -0.08, v: 162 }],
    engines: [-4.97, 4.97].map(x => ({ type: 'jet', T: 130400, spool: 1.3, idle: 0.045, lapse: 0.82, kM: 0.82, kM2: 0.36, sfc: 0.0139, drag: 0.33, p: [x, -0.75, -4] })), cgY: -0.3,
    gear: gearSet(0, -2.66, -14.7, 2.87, -2.72, 1.1, 5.5, 4.5, 75), maxSink: 4.3, gBreak: 4.5,
    hull: [[-17.6, 0.9, 5, 'w'], [17.6, 0.9, 5, 'w'], [0, -0.7, 15, 't'], [0, -1.4, -13], [-4.97, -1.75, -4, 'w'], [4.97, -1.75, -4, 'w'], [0, -1.6, 2]],
    vr: 133, v2: 139, vref: 139, vy: 240, cruise: 285, mCruise: 0.79, vmo: 340, mmo: 0.82, vs0: 107, vs1: 144, ceil: 41000, toFlap: 3, toTrim: 0.03, cruiseAlt: 35000, glass: 'boeing', ils: true, autoland: true, autobrake: true, callouts: true, ligne: true, piste: 1800,
  },
  rafale: {
    ...base, ...light, id: 'rafale', name: 'Dassault Rafale C', short: 'Rafale', cat: 'Avion de chasse', from: 'Chasseur biréacteur delta-canard, assemblé à Mérignac. Postcombustion et vol supersonique.',
    empty: 10000, payload: 600, fuel: 4700, Imass: 13500, I: inertia(13500, 10.9, 15.27, 0.22, 0.38, 0.4),
    S: 45.7, b: 10.9, c: 5.3, L: 15.27, CL0: 0.03, CLa: 3.15, CLmax: 1.5, CD0: 0.0185, k: 0.155, Cm0: 0.0, Mcr: 0.9, supersonic: true, wave: 0.037, gearCD: 0.02, gearT: [6, 6], vlo: [250, 300], vle: 300, spoilCD: 0.06, flapT: 1.5, servo: 6, frein: 0.8, stallK: 25, wingDrop: 0.01,
    Cma: -0.12, Cmq: -2.4, Cmde: 0.24, CLde: 0.1, Clp: -0.28, Clda: 0.05, Cnb: 0.13, Cnr: -0.25, Clb: -0.09,
    flaps: [{ n: 'AUTO', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 750 }, { n: 'APP', CL: 0.32, CLm: 0.2, CD: 0.02, Cm: 0, v: 250 }],
    engines: [-0.6, 0.6].map(x => ({ type: 'jet', T: 50000, ab: 25000, spool: 0.65, idle: 0.05, lapse: 0.72, kM: 0, kM2: 0.18, sfc: 0.022, sfcAb: 0.09, drag: 0.1, p: [x, 0, 6.5] })),
    fbw: { gMax: 9, gMin: -3, aMax: 29, pMax: 255, bankMax: 180 }, gear: gearSet(0, -1.75, -3.95, 1.35, -1.75, 0.95, 7, 6, 45), maxSink: 6.5, gBreak: 13,
    hull: [[-5.3, 0, 3.4, 'w'], [5.3, 0, 3.4, 'w'], [0, -0.7, 7, 't'], [0, -0.7, -6], [0, 1.6, -1]],
    vr: 125, v2: 150, vref: 128, vy: 350, cruise: 420, mCruise: 0.9, vmo: 750, mmo: 1.8, vs0: 100, vs1: 110, ceil: 50000, toFlap: 0, cruiseAlt: 25000, glass: 'fighter', ils: true, autobrake: false,
  },
  falcon8x: {
    ...base, ...liner, id: 'falcon8x', name: 'Dassault Falcon 8X', short: 'Falcon 8X', cat: "Jet d'affaires", from: "Triréacteur d'affaires à long rayon d'action, assemblé à Mérignac. Commandes de vol numériques au minimanche.",
    empty: 16400, payload: 600, fuel: 15940, fuel0: 0.3, Imass: 22000, I: inertia(22000, 26.28, 24.46, 0.24, 0.36, 0.38),
    S: 70.7, b: 26.28, c: 3.1, L: 24.46, CL0: 0.18, CLa: 5.0, CLmax: 1.35, CD0: 0.0205, k: 0.042, Cm0: 0.05, Mcr: 0.865, gearCD: 0.019, vlo: [200, 200], vle: 245, spoilCD: 0.05, flapT: 5, servo: 3,
    flaps: [{ n: 'SF0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 370 }, { n: 'SF1', CL: 0.2, CLm: 0.4, CD: 0.012, Cm: -0.03, v: 200 }, { n: 'SF2', CL: 0.38, CLm: 0.6, CD: 0.024, Cm: -0.05, v: 190 }, { n: 'SF3', CL: 0.65, CLm: 0.8, CD: 0.058, Cm: -0.08, v: 180 }],
    engines: [[-1.95, 0.75, 6.2], [0, 1.6, 8.8], [1.95, 0.75, 6.2]].map((p, i) => ({ type: 'jet', T: 29910, idle: 0.045, spool: 1.05, lapse: 0.88, kM: 0.6, kM2: 0.33, sfc: 0.0195, drag: 0.05, p, norev: i !== 1 })), cgY: 0.3,
    fbw: { gMax: 2.5, gMin: -1, aMax: 17, pMax: 40, bankMax: 68 }, gear: gearSet(0, -2.35, -9.6, 2.1, -2.35, 1.25, 6, 5, 60), maxSink: 4.3, gBreak: 5,
    hull: [[-12.9, 0.5, 4.5, 'w'], [12.9, 0.5, 4.5, 'w'], [0, 0, 11, 't'], [0, -1, -9], [0, -1.2, 1]],
    vr: 112, v2: 120, vref: 109, vy: 230, cruise: 280, mCruise: 0.80, vmo: 370, mmo: 0.90, vs0: 88, vs1: 112, ceil: 51000, toFlap: 2, cruiseAlt: 41000, glass: 'easy', ils: true, autobrake: true, callouts: true,
  },
  a350: {
    ...base, ...liner, id: 'a350', name: 'Airbus A350-900', short: 'A350-900', cat: 'Avion de ligne long-courrier', from: 'Gros-porteur en matériaux composites, assemblé à Toulouse. Deux Trent XWB de 374 kN.',
    empty: 142400, payload: 28000, fuel: 110523, fuel0: 0.22, Imass: 200000, I: inertia(200000, 64.75, 66.8),
    S: 443, b: 64.75, c: 8.35, L: 66.8, CL0: 0.24, CLa: 5.5, CLmax: 1.42, CD0: 0.0158, k: 0.0375, Cm0: 0.05, Mcr: 0.83, gearCD: 0.019, gearT: [18, 13], vlo: [250, 250], vle: 250, spoilCD: 0.045, clb: 0.8, flapT: 7, servo: 2.2,
    slat1: { CL: 0.02, CLm: 0.42, CD: 0.005, Cm: -0.01, v: 255, ret: 210, ext: 203 },
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 340 }, { n: '1+F', CL: 0.2, CLm: 0.55, CD: 0.009, Cm: -0.03, v: 220 }, { n: '2', CL: 0.34, CLm: 0.8, CD: 0.017, Cm: -0.05, v: 212 }, { n: '3', CL: 0.45, CLm: 0.95, CD: 0.024, Cm: -0.07, v: 195 }, { n: 'FULL', CL: 0.64, CLm: 1.02, CD: 0.042, Cm: -0.09, v: 186 }],
    engines: [-10.5, 10.5].map(x => ({ type: 'jet', T: 374500, spool: 1.5, idle: 0.04, lapse: 0.72, kM: 0.86, kM2: 0.46, sfc: 0.0134, drag: 0.35, p: [x, -2.3, -6.5] })), cgY: -0.6,
    fbw: { gMax: 2.5, gMin: -1, aMax: 14, pMax: 15, bankMax: 66, flare: true }, gear: gearSet(0, -5.1, -26.07, 5.3, -5.1, 2.6, 4, 3.6, 70), maxSink: 4.3, gBreak: 4.5,
    hull: [[-32, 2.5, 9, 'w'], [32, 2.5, 9, 'w'], [0, -0.3, 27, 't'], [0, -2.4, -26], [-10.5, -4.1, -6, 'w'], [10.5, -4.1, -6, 'w'], [0, -2.8, 2]],
    vr: 140, v2: 147, vref: 138, vy: 270, cruise: 290, mCruise: 0.85, vmo: 340, mmo: 0.89, vs0: 112, vs1: 160, ceil: 43100, toFlap: 1, cruiseAlt: 39000, glass: 'a350', ils: true, autoland: true, autobrake: true, callouts: true,
  },
  b777: {
    ...base, ...liner, id: 'b777', name: 'Boeing 777-300ER', short: '777-300ER', cat: 'Avion de ligne long-courrier', from: 'Le plus gros biréacteur en service, avec les moteurs les plus puissants de son époque : deux GE90-115B de 513 kN. Commandes de vol électriques, mais avec un vrai manche.',
    empty: 167829, payload: 38000, fuel: 145538, fuel0: 0.22, Imass: 245000, I: inertia(245000, 64.8, 73.86),
    S: 436.8, b: 64.8, c: 7.9, L: 73.86, CL0: 0.24, CLa: 5.4, CLmax: 1.42, CD0: 0.0165, k: 0.0395, Cm0: 0.05, Mcr: 0.835, gearCD: 0.021, gearT: [20, 14], vlo: [270, 270], vle: 270, spoilCD: 0.045, clb: 0.72, Cmq: -60, flapT: 11, servo: 2.2,
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 330 }, { n: '1', CL: 0.06, CLm: 0.42, CD: 0.006, Cm: -0.01, v: 265 }, { n: '5', CL: 0.2, CLm: 0.6, CD: 0.011, Cm: -0.03, v: 245 }, { n: '15', CL: 0.4, CLm: 0.73, CD: 0.019, Cm: -0.05, v: 230 }, { n: '20', CL: 0.5, CLm: 0.8, CD: 0.025, Cm: -0.06, v: 225 }, { n: '25', CL: 0.65, CLm: 0.87, CD: 0.035, Cm: -0.08, v: 200 }, { n: '30', CL: 0.76, CLm: 0.93, CD: 0.046, Cm: -0.09, v: 180 }],
    engines: [-9.75, 9.75].map(x => ({ type: 'jet', T: 513000, spool: 1.5, idle: 0.04, lapse: 0.86, kM: 0.95, kM2: 0.46, sfc: 0.0139, drag: 0.35, p: [x, -2.3, -5.5] })), cgY: -0.6,
    fbw: { gMax: 2.5, gMin: -1, aMax: 14, pMax: 15, bankMax: 66, flare: true }, gear: gearSet(0, -5.05, -28.5, 5.62, -5.1, 2.2, 4, 3.6, 70), maxSink: 4.3, gBreak: 4.5,
    hull: [[-32.4, 1.2, 8, 'w'], [32.4, 1.2, 8, 'w'], [0, -0.3, 33, 't'], [0, -2.5, -30], [-9.75, -4.15, -5, 'w'], [9.75, -4.15, -5, 'w'], [0, -2.7, 2]],
    vr: 145, v2: 152, vref: 147, vy: 260, cruise: 300, mCruise: 0.84, vmo: 330, mmo: 0.89, vs0: 119, vs1: 160, ceil: 43100, toFlap: 2, cruiseAlt: 35000, glass: 'boeing', ils: true, autoland: true, autobrake: true, callouts: true, ligne: true, piste: 2400,
  },
  a380: {
    ...base, ...liner, id: 'a380', name: 'Airbus A380-800', short: 'A380', cat: 'Avion de ligne long-courrier', from: 'Le plus gros avion de ligne du monde, à deux ponts, assemblé à Toulouse. Quatre Trent 970 de 334 kN et vingt-deux roues.',
    empty: 277000, payload: 45000, fuel: 259471, fuel0: 0.22, Imass: 386000, I: inertia(386000, 79.75, 72.72),
    S: 845, b: 79.75, c: 12.27, L: 72.72, CL0: 0.24, CLa: 5.2, CLmax: 1.42, CD0: 0.0142, k: 0.045, Cm0: 0.05, Mcr: 0.84, gearCD: 0.018, gearT: [19, 15], vlo: [250, 250], vle: 250, spoilCD: 0.04, clb: 0.8, flapT: 8, servo: 2,
    slat1: { CL: 0.02, CLm: 0.42, CD: 0.005, Cm: -0.01, v: 263, ret: 212, ext: 205 },
    flaps: [{ n: '0', CL: 0, CLm: 0, CD: 0, Cm: 0, v: 340 }, { n: '1+F', CL: 0.2, CLm: 0.55, CD: 0.009, Cm: -0.03, v: 222 }, { n: '2', CL: 0.34, CLm: 0.8, CD: 0.017, Cm: -0.05, v: 220 }, { n: '3', CL: 0.45, CLm: 0.95, CD: 0.024, Cm: -0.07, v: 196 }, { n: 'FULL', CL: 0.64, CLm: 1.02, CD: 0.042, Cm: -0.09, v: 182 }],
    engines: [[-25.43, -1, 0.8], [-14.87, -2, -7], [14.87, -2, -7], [25.43, -1, 0.8]].map(p => ({ type: 'jet', T: 334290, spool: 1.5, idle: 0.04, lapse: 0.74, kM: 0.84, kM2: 0.42, sfc: 0.0132, drag: 0.35, p })), cgY: -0.6,
    fbw: { gMax: 2.5, gMin: -1, aMax: 14, pMax: 15, bankMax: 66, flare: true }, gear: gearSet(0, -5.2, -27.8, 4.5, -5.2, 2.1, 4, 3.6, 70), maxSink: 4.3, gBreak: 4.5,
    hull: [[-39.8, 3.3, 18.8, 'w'], [39.8, 3.3, 18.8, 'w'], [0, 0.6, 30, 't'], [0, -2.4, -29], [-14.87, -3.9, -6, 'w'], [14.87, -3.9, -6, 'w'], [-25.43, -2.9, 2, 'w'], [25.43, -2.9, 2, 'w'], [0, -3.5, 2]],
    vr: 138, v2: 145, vref: 138, vy: 260, cruise: 290, mCruise: 0.85, vmo: 340, mmo: 0.89, vs0: 112, vs1: 160, ceil: 43100, toFlap: 1, cruiseAlt: 39000, glass: 'a350', ils: true, autoland: true, autobrake: true, callouts: true, piste: 2600,
  },
};
// ligne : avion de ligne (habitudes de vol, alarmes, terrains) ; piste : longueur demandée pour un terrain proposé (m)
for (const k in PLANES) { const s = PLANES[k]; s.ligne = s.ligne ?? !!s.fbw; s.af = !['dr400', 'tbm930', 'atr72', 'dhc6', 'cl415'].includes(s.fam || k) && k !== 'dr500'; s.piste = s.piste ?? (s.ligne ? k === 'a350' ? 2200 : 1700 : 600); }
// fam : famille dont l'avion partage les circuits, les sons et les habitudes de pilotage (le DR500 est un DR400)
for (const k in PLANES) PLANES[k].fam = PLANES[k].fam || k;
export const famille = id => PLANES[id] ? PLANES[id].fam : id;
// Avion d'origine de même gabarit : postes de stationnement, silhouette d'attente pendant le chargement
const PROCHE = { atr72: 'a320', dhc6: 'tbm930', cl415: 'a320', b737: 'a320', b777: 'a350', a380: 'a350' };
export const proche = id => PROCHE[id] || famille(id);
// Régime d'une hélice d'avion léger (tr/min). Pas fixe : il suit les gaz et la vitesse. Pas variable (cs) : le régulateur tient le régime choisi dès qu'il y a assez de puissance.
export const tours = (E, e, tas, marche, regle = 2700) => { if (!marche) return tas > 28 ? tas * 12 : 0; if (E.cs) return Math.min(regle, 700 + 2100 * Math.sqrt(e.n) + 22 * Math.max(0, tas - 8)); const [a, b, m] = E.tours || [1780, 3.4, 2000]; return 700 + Math.min(m, e.n ** .6 * a + tas * b * (.35 + e.n * .65)); };
// pression d'admission (pouces de mercure)
export const admission = (e, alt, marche) => { const p = 29.92 * Math.pow(Math.max(.1, 1 - alt * 2.2558e-5), 5.2559); return marche ? 10 + (p - 10.8) * e.n ** .8 : p; };
