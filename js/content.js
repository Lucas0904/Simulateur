// Missions, météo et check-lists.
// hauteurs au-dessus du terrain et visibilités en mètres, vents en nœuds ; wa : vent à 10 000 ft ; c2, b2 : couche moyenne ; ci : voile d'altitude
export const WX = {
  beau: { n: 'Beau temps', cover: .12, base: 1500, top: 2300, vis: 60000, w: [250, 6], turb: .15, dT: 4, qnh: 1021 },
  nuages: { n: 'Nuageux', cover: .55, base: 1100, top: 2300, vis: 30000, w: [240, 12], gust: 4, turb: .5, dT: 0, qnh: 1015, c2: .2, b2: 3600, ci: .3 },
  voile: { n: 'Ciel voilé', cover: .05, base: 1800, top: 2300, vis: 40000, w: [160, 7], turb: .1, dT: 5, qnh: 1012, c2: .5, b2: 4200, ci: .9 },
  couvert: { n: 'Couvert et pluie', cover: .97, base: 420, top: 2600, vis: 7000, w: [220, 18], gust: 6, turb: .9, dT: -3, qnh: 1002, rain: .55 },
  brouillard: { n: 'Brouillard', cover: .1, base: 1900, top: 2500, vis: 14000, w: [40, 3], turb: 0, dT: -5, qnh: 1028, fog: { vis: 380, h: 95, patch: .35, wave: 26 } },
  epais: { n: 'Brouillard épais', cover: 0, base: 1900, top: 2500, vis: 12000, w: [0, 1], turb: 0, dT: -8, qnh: 1031, fog: { vis: 90, h: 130, patch: .1, wave: 20 } },
  bancs: { n: 'Bancs de brume', cover: .2, base: 1700, top: 2400, vis: 22000, w: [60, 2], turb: 0, dT: -2, qnh: 1026, fog: { vis: 260, h: 32, patch: 1, wave: 22 } },
  tempete: { n: 'Tempête', cover: .85, base: 600, top: 3200, vis: 12000, w: [280, 34], gust: 18, wa: [290, 75], turb: 2.1, dT: -2, qnh: 985, rain: .7 },
  orage: { n: 'Orage', cover: .82, base: 850, top: 8200, vis: 14000, w: [230, 14], gust: 18, wa: [240, 40], shear: 2, turb: 1.7, dT: 11, qnh: 1006, rain: .9, storm: 2, ci: .6 },
  neige: { n: 'Neige', cover: .97, base: 380, top: 2400, vis: 5000, w: [30, 10], gust: 5, turb: .4, dT: -17, qnh: 1009, snow: .6 },
  verglas: { n: 'Froid et verglas', cover: .9, base: 300, top: 1500, vis: 5000, w: [60, 6], turb: .2, dT: -16, qnh: 1024, rain: .2, rwy: 5 },
  chaleur: { n: 'Canicule', cover: .06, base: 2600, top: 3600, vis: 24000, w: [140, 5], turb: 1.1, dT: 23, qnh: 1015 },
};
export const MISSIONS = [
  { t: 'Premier tour de piste', p: 'dr400', from: 'LFPN', to: 'LFPN', start: 'rwy', wx: 'beau', h: 10, d: "Décolle de Toussus-le-Noble, fais le tour et repose-toi sur la même piste. 130 km/h en montée initiale, 125 km/h en finale.", lv: 1 },
  { t: 'Coucher de soleil sur Nice', p: 'a320', to: 'LFMN', rw: '04L', start: 'f10', wx: 'beau', day: 172, h: 20.6, d: "Finale au-dessus de la baie des Anges, train sorti et volets FULL. Coupe le pilote automatique et pose-toi à la main.", lv: 2 },
  { t: 'Altiport de Courchevel', p: 'dr400', to: 'LFLJ', rw: '22', start: 'f3', wx: 'beau', h: 11, d: "Piste en pente de 537 m au milieu des montagnes. Aucune remise de gaz possible en courte finale.", lv: 3 },
  { t: 'Vent de travers à Brest', p: 'a320', to: 'LFRB', rw: '25L', start: 'f10', wx: 'tempete', wind: [330, 27], h: 15, d: "27 nœuds de travers et rafales. Garde l'axe en crabe puis décrabe à l'arrondi.", lv: 3 },
  { t: 'Autoland dans le brouillard', p: 'a350', to: 'LFPG', rw: '27R', start: 'f10', wx: 'brouillard', h: 7.5, d: "380 m de visibilité à Roissy. Arme l'approche, surveille les annonces et laisse l'A350 se poser seul.", lv: 2 },
  { t: 'Bordeaux vers Le Bourget', p: 'falcon8x', from: 'LFBD', to: 'LFPB', start: 'rwy', wx: 'nuages', h: 9, d: "Convoyage d'affaires en Falcon 8X depuis son usine de Mérignac. Vol complet avec navigation automatique.", lv: 2 },
  { t: 'Vallées des Alpes en Rafale', p: 'rafale', from: 'LFMO', to: 'LFLP', start: 'rwy', wx: 'beau', h: 8.5, d: "Décolle d'Orange avec postcombustion, traverse les Alpes et pose-toi à Annecy.", lv: 3 },
  { t: "Ravitailler l'île d'Ouessant", p: 'tbm930', from: 'LFRB', to: 'LFEC', start: 'rwy', wx: 'nuages', h: 14, d: "Saut de puce en TBM vers une piste courte cernée par l'océan.", lv: 3 },
  { t: 'Panne moteur en campagne', p: 'dr400', at: 'LFLC', start: 'air', alt: 5500, wx: 'beau', h: 16, fail: 1, d: "Le moteur s'arrête à 5 500 ft près de Clermont-Ferrand. Plane à 150 km/h (finesse 9,5) et choisis ton terrain.", lv: 3 },
  { t: 'Toulouse vers Ajaccio', p: 'a320', from: 'LFBO', to: 'LFKJ', start: 'rwy', wx: 'beau', h: 13, d: "Vol de ligne complet au-dessus de la Méditerranée, du décollage à l'arrivée entre mer et montagne.", lv: 2 },
];
const A = { park: ['Frein de parc serré', f => f.park], rel: ['Frein de parc desserré', f => !f.park], gup: ['Train rentré', f => f.gearPos < .01], gdn: ['Train sorti, verrouillé', f => f.gearPos > .99], f0: ['Volets rentrés', f => f.flap === 0], arm: ['Spoilers armés', f => f.armed] };
const fl = (n, t) => [t, f => f.flap === n];
export const CHECK = {
  dr400: [['Avant mise en route', ['Verrière verrouillée', 'Commandes libres', A.park, 'Mélange riche', 'Réchauffage carburateur chaud', 'Essence ouverte', A.f0]], ['Avant décollage', ['Magnétos vérifiées à 1 800 tr/min', 'Réchauffage carburateur froid', 'Pompe électrique sur marche', fl(1, 'Volets 1er cran (15°)'), 'Compensateur au neutre', A.rel]], ['Décollage et montée', ['Plein gaz, au moins 2 200 tr/min', 'Rotation à 100 km/h', 'Montée initiale à 130 km/h', A.f0, 'Montée à 160 km/h, pompe coupée']], ['Atterrissage', ['Réchauffage carburateur chaud', 'Pompe sur marche', 'Sous 170 km/h pour les volets', fl(2, 'Volets 2e cran (60°)'), 'Finale à 125 km/h']]],
  tbm930: [['Avant décollage', [fl(1, 'Volets T/O'), 'Trims réglés', 'Séparateur inertiel selon besoin', A.rel]], ['Décollage et montée', ['Couple à 100 %', 'Rotation vers 85 kt', A.gup, A.f0, 'Montée à 124 kt']], ['Approche', ['Sous 178 kt : volets T/O et train', A.gdn, 'Sous 122 kt : volets LDG', fl(2, 'Volets LDG'), 'Finale à 85 kt']]],
  a320: [['Avant décollage', [fl(1, 'Volets CONF 1+F'), A.arm, 'Autobrake MAX', 'T.O CONFIG normal', A.rel]], ['Décollage et montée', ['50 % N1, puis poussée de décollage', '100 kt annoncés', 'V1, rotation', 'Vario positif : train rentré', A.gup, 'Réduction à 1 000 ft : cran CLB', 'Accélération à 3 000 ft', A.f0, '250 kt sous 10 000 ft, puis 300 kt']], ['Approche', ['Sous 215 kt : CONF 1', 'À 2 000 ft : CONF 2', A.gdn, A.arm, 'CONF 3 puis FULL', fl(4, 'Volets FULL'), 'Stabilisé à 1 000 ft']], ['Après atterrissage', ['Inverseurs au ralenti à 70 kt', 'Spoilers rentrés', A.f0]]],
  falcon8x: [['Avant décollage', [fl(2, 'Becs et volets SF2'), 'Aérofreins AB0', 'Trims réglés', A.rel]], ['Décollage et montée', ['Poussée de décollage (5 min max)', 'Rotation', A.gup, 'SF1 puis SF0', A.f0, 'Montée à 260 kt, puis Mach 0,80']], ['Approche', ['Sous 200 kt : SF1 et train', A.gdn, 'Sous 190 kt : SF2', 'Sous 180 kt : SF3', fl(3, 'Becs et volets SF3'), 'Finale à VREF']], ['Après atterrissage', ['Inverseur (moteur 2 seul)', 'Aérofreins rentrés', A.f0]]],
  rafale: [['Avant décollage', ['Verrière verrouillée', 'Commandes de vol testées', A.rel]], ['Décollage', ['Plein gaz sec, puis PC', 'Rotation vers 125 kt', A.gup, 'PC coupée']], ['Approche', ['Sous 250 kt : train', A.gdn, fl(1, 'Mode approche'), 'Incidence stabilisée', 'Vecteur vitesse sur le seuil', 'Moins de 120 à 130 kt selon la masse']]],
};
CHECK.a350 = CHECK.a320.map(([t, l]) => [t, l.map(x => x === '250 kt sous 10 000 ft, puis 300 kt' ? '250 kt sous 10 000 ft, puis Mach 0,85' : x === 'Sous 215 kt : CONF 1' ? 'Sous 220 kt : CONF 1+F' : x)]);
