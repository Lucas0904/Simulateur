# Fiches des avions : ce qui est publié, ce qui est estimé

Règle suivie : quand un manuel, un certificat de type ou une page du constructeur donne un chiffre, le simulateur le reprend.
Le reste est estimé, puis réglé pour retrouver des performances plausibles (`node tests/flight.mjs`).

**Estimé pour tous les avions** : coefficients aérodynamiques, inerties, réponse des gouvernes, loi de poussée avec l'altitude, dessin 3D et disposition détaillée des cabines.
Aucun constructeur ne publie ces données. Certaines plages de contrôle des essais sont elles aussi des estimations.

## Robin DR400/120 Dauphin 2+2, F-GSRK

Remplace le DR400/180 depuis le 30 décembre 2026. Extérieur, cabine et instruments : modèle 3D libre « DR400 Dauphin » de FlightGear (PAF team), repeint par `tools/robin/gsrk.py` d'après une photo de l'avion et adapté par `tools/robin/cabine.py` (plaque, arc jaune de l'anémomètre, réservoir unique). Les aiguilles, voyants, commandes et gouvernes suivent la simulation. Le GPS est un dessin simplifié d'un GPSMAP 196.
- **Aide-mémoire de l'avion** : rotation 100 km/h, envol 110, montée initiale 130, montée lisse 150, finale 120, terrain court 110 ; décrochage 94 km/h lisse et 83 pleins volets ; finesse 10 à 135 km/h ; croisière 190 km/h à 2 000 ft et 2 500 tr/min pour 25 L/h ; réservoir de 109 L ; masse maximale 900 kg ; essai des magnétos à 1 700 tr/min.
- **Manuel de vol public du DR400/120** : roulage au décollage 235 à 255 m, passage des 15 m en 535 m, plafond 11 800 ft, VNE 308 km/h, VNO 260, VFE 170.
- **Pilote automatique** : montée habituelle de 350 ft/min, réduite quand la vitesse baisse, car 120 ch ne permettent pas mieux en altitude.
- **Estimé** : coefficients aérodynamiques, masse à vide (541 kg), disposition des instruments (celle du modèle libre), graduations intermédiaires de la jauge.

## Robin DR500 Président, F-HLMD

Modèle du DR400 élargi, rehaussé et allongé par `tools/robin/dr500.py` aux cotes du manuel (7,22 × 8,82 m, cabine large de 1,20 m). Seules les images propres à l'avion sont dans `assets/dr500/`.
- **Manuel de vol** : IO-360 à injection de 200 ch à 2 700 tr/min, hélice à pas variable de 1,88 m ; surface 14,2 m² ; masse maximale 1 150 kg ; VNE 308 km/h, VNO 260, VFE 170 ; décrochage 110, 105 et 100 km/h ; admission verte de 15 à 25 pouces ; réservoirs de 105, 40 et 40 L.
- **Aide-mémoire de l'avion** : rotation 110 km/h, envol 120, montée initiale 155, montée 170, finale 130.
- **Commande d'hélice** : page « Systèmes » ou bouton bleu de la planche. L'aide choisit 2 700 tr/min au décollage et en finale, 2 500 en montée, 2 450 en croisière. L'indicateur de pression d'admission remplace le thermomètre de carburateur.
- **Estimé** : dessin des filets blancs et de la dérive de F-HLMD, teinte exacte du rouge, forme des vitres arrière, emplacement du bouton d'hélice (sur l'avion, à côté de la manette des gaz) et des cadrans, masse à vide (650 kg, exemple du manuel).

## Daher TBM 930
- **Manuel d'information du pilote** : VMO 266 kt ; volets 178 puis 122 kt ; train 178 kt ; 850 shp ; masse maximale 7 394 lb ; 292 USG ; plafond 31 000 ft.
- **Essai de l'AOPA (2016)** : croisière maximale 330 kt à 28 000 ft, montée à 31 000 ft en 18 min 45 s, décrochage à 65 kt en configuration d'atterrissage.
- **Estimé** : distances, consommation (tableaux du manuel non trouvés).
- **Cabine** : entièrement dessinée pour le simulateur (`js/cabine-tbm.js`). Place et ordre des commandes relevés sur l'avion : trois écrans, deux tablettes, commande du pilote automatique, plafonnier (feux, SOURCE, GENERATOR, barre de secours, IGNITION, STARTER, AUX BP, FUEL SEL), dégivrage, train, pressurisation, pylône. Limites moteur affichées d'après le manuel : couple 100 %, ITT 840 °C, NG 104,1 %, hélice 2 000 tr/min, huile 105 à 135 psi. Contenu des écrans simplifié d'après le guide Garmin 190-02047. Valeurs électriques, disjoncteurs et teintes : estimés. Les commandes de vol, du moteur et du pilote automatique se touchent (`js/toucher.js`) ; les autres suivent l'état de l'avion.

## Airbus A320neo
- **Modèle 3D** : A320-family de FlightGear (moteurs LEAP-1A), extérieur et cabine complète. Les écrans, les afficheurs du FCU, l'horloge, les manettes, les minimanches, les volets, les becs, les spoilers et le train suivent la simulation. Les fréquences radio du pylône et les commandes qui ne sont pas citées dans « Cabines » plus bas sont décoratives. Livrée « France Sim » et immatriculation F-WSIM inventées.
- **Sources** : VMO 350 kt et MMO 0,82 (document de limitations) ; moteur LEAP-1A26 (certificat EASA A.064) ; procédures d'une documentation pilote.
- **À confirmer** : poussée de 120,6 kN et dimensions, écrites de mémoire.
- **Estimé** : V1, VR et VREF, calculées pour la masse simulée.

## Airbus A350-900
- **Certificat EASA A.151 et page Airbus** : 66,8 × 64,75 m ; masses 283 t au décollage et 207 t à l'atterrissage ; plafond 43 100 ft.
- **Source secondaire** (fiches d'élève pilote) : VMO 340 kt, MMO 0,89, vitesses des volets.
- **À confirmer** : poussée de 374,5 kN et surface alaire, écrites de mémoire.
- **Modèle 3D et cabine** : A350XWB de FlightGear. Répartition des six écrans (pilotage et navigation côté pilote, moteurs et systèmes au centre, gestion du vol en bas) d'après l'avion réel ; le contenu des pages est une version simplifiée. Les boutons du plafond et du pupitre ne sont pas actionnables.

## Dassault Falcon 8X
- **Certificat EASA** : trois PW307D de 29,91 kN ; 24,46 × 26,28 m ; 70,7 m² ; 33 112 kg au décollage, 28 304 kg à l'atterrissage ; 15 940 kg de carburant ; 51 000 ft.
- **Presse spécialisée** : MMO 0,90, approche vers 107 kt.
- **Repris du Falcon 7X**, très proche : vitesses des becs, des volets et du train, lois de pilotage.
- **Confirmé par l'essai en vol de Business & Commercial Aviation** (code7700, 2022) : VMO 370 kt, MMO 0,90 ; volets 200, 190 et 180 kt ; train 200 kt.
- **Cabine** : entièrement dessinée pour le simulateur (`js/cabine-falcon.js`). Quatre écrans de 14,1 pouces en T, panneau de guidage, plafonnier et claviers placés d'après des planches du Falcon 7X, dont le 8X reprend le poste. Pylône, consoles, planche basse et teintes : reconstitués. Contenu des écrans EASy et symbologie de la tête haute : simplifiés. Les commandes de vol, des moteurs et du pilote automatique se touchent (`js/toucher.js`) ; les autres suivent l'état de l'avion. Durée de lancement d'un moteur (environ 25 s) : estimée.

## Dassault Rafale C
- **Page Dassault** : 10,90 × 15,30 m ; 10 t à vide ; 4,7 t de carburant interne ; 2 × 7,5 t de poussée ; de −3,2 à +9 g ; Mach 1,8 et 750 kt ; approche sous 120 kt ; atterrissage en 450 m ; 50 000 ft.
- **Estimé** : tout le reste. Le manuel de vol n'est pas public : aérodynamique, poussée sans postcombustion, consommation, incidence maximale et symbologie de la visualisation tête haute sont des reconstitutions.
- **Modèle 3D extérieur** : Rafale B de FlightGear transformé en monoplace.
- **Cabine** (`js/cabine-rafale.js`, `js/ecrans-rafale.js`) : liste et rôle des écrans et des commandes d'après la [documentation AzurPoly](https://docs.azurpoly.com/rafale/general-description/) et l'[essai en vol de Flight International](https://flightglobal.com/flight-test-dassault-rafale-rampant-rafale/90047.article) (tête haute de 30 × 20°, siège incliné de près de 30°, train limité à 230 kt). Tête haute dessinée d'après la [symbologie française enseignée à l'ISAE](https://www.fun-mooc.fr/c4x/isaesupaero/25001S02/asset/SymbologieTeteHaute.pdf) : maquette, vecteur vitesse, chevrons de pente totale, crochets d'incidence. Cotes, place exacte des panneaux, libellés et pages des écrans : reconstitués. Vus de la cabine, le nez, la perche, les canards et la voilure sont ceux du modèle extérieur ; l'image des rétroviseurs est peinte.
- Pas d'armement ni de radar de combat.

## DHC-6 Twin Otter (série 300)
- **Sources** : [GlobalAir](https://www.globalair.com/aircraft-for-sale/Specifications?specid=1088) et [PPRuNe](https://www.pprune.org/tech-log/372165-number-twin-otter.html) : 12 500 lb, VMO 166 kt, volets sortis 103 puis 93 kt, décrochage 73, 66 et 56 kt, montée 1 440 à 1 600 ft/min, environ 300 lb/h par moteur.
- **Modèle 3D** : DHC-6 de FlightGear, cabine à aiguilles animée. Livrée « Antilles Sim » peinte par nous.
- **Carrière** : examen à Saint-Martin Juliana. Leviers, plafonnier et pompes cliquables. Courbes moteur et inerties estimées.

## Canadair CL-415
- **[Essai de Flight International, 1995](https://flightglobal.com/cl-415-fighting-fit/14277.article)** : volets 10 au décollage, 15 sur l'eau, 25 à l'atterrissage ; écopage vers 70 kt, 90 kt au plus sur l'eau, traînée qui grimpe au-delà de 80 kt ; 12 s et 350 m pour remplir ; 5° d'assiette au toucher, 3° à l'arrêt ; ralenti à 78 % de NH, 445 °C et 830 tr/min ; montée à 450 kg/h, croisière 175 kt à 420 kg/h par moteur.
- **[Fiche De Havilland du DHC-515](https://dehavilland.com/wp-content/uploads/2025/01/DHC-515_Spec_Sheet_v14_DIGITAL.pdf)**, son successeur de même cellule : 6 137 L d'eau, 19 890 kg au décollage sur piste, 17 170 kg sur l'eau, 21 364 kg après écopage, 12 995 kg à vide, 4 626 kg de carburant ; 783 m de décollage sur piste, 814 m sur l'eau ; 187 kt de croisière rapide ; décrochage 68 kt.
- **[Rapport A13A0075 du BST canadien](https://bst.gc.ca/sites/default/files/rapports-reports/aviation/A13A0075/eng/a13a0075.pdf)** : commandes des écopes et panneau de l'état des réservoirs d'eau.
- **Sur l'eau** (`coque()` dans `js/physics.js`) : coque et ballonnets qui flottent, bosse de traînée vers 20 kt, déjaugeage, gouvernail marin, poussée de l'eau ramassée. Coefficients estimés, calés sur les distances publiées par `tests/hydravion.mjs`. La mer et les plans d'eau de la carte de l'IGN conviennent. Train sorti ou chute de plus de 4,5 m/s : accident.
- **Simplifié** : les deux réservoirs se remplissent ensemble, pas de mousse à doser, vagues faibles.
- **Estimé** : aérodynamique, inerties, couple, régimes et températures hors des points publiés, place de la plupart des instruments.
- **Modèle 3D** : CL-415 de FlightGear, livrée Sécurité civile, Pélican 35. La planche, les volants et les instruments sont dessinés pour le simulateur (`js/cabine-415.js`, `js/ecrans-415.js`), car le modèle avait une planche vide.

## Boeing 737 MAX 8

- **Publié** : masse maximale au décollage 82 191 kg, à l'atterrissage 69 308 kg, sans carburant 65 952 kg, carburant 20 730 kg, envergure 35,92 m, longueur 39,52 m ([Boeing, 737 MAX Airplane Characteristics](https://www.boeing.com/content/dam/boeing/v2/airports/acaps/737MAX_RevK.pdf)). Poussée 130,4 kN par LEAP-1B28. Vitesses de volets et de train : plaques posées dans le poste (1, 2 et 5 : 250 kt, 10 : 210, 15 : 200, 25 : 190, 30 : 175, 40 : 162 ; train 270 kt à la sortie, 235 à la rentrée).
- **Estimé** : masse à vide 45 070 kg, courbes moteur (reprises de l'A320neo), traînée, stabilité et gouvernes. Stabilité réglée pour qu'un pilote au manche se pose sans pomper.
- **Mesuré** (`tests/perfs.mjs`, 72 t) : 35 000 ft en 15 min, 2 210 kg/h à Mach 0,79, finesse 17,9.
- **Modèle 3D** : 737-800 de FlightGear (GPL-2), transformé par `tools/avions/b737_max.py` : nacelles LEAP plus grosses, plus hautes et à chevrons, train avant rallongé, levier de train au milieu de la planche, livrée France Sim inventée. Longueur et cône de queue restent ceux du 737-800 (39,4 m). La planche, vide à l'origine, reçoit quatre grands écrans, l'horizon de secours, deux calculateurs et les fenêtres du pilote automatique (`js/ecrans-boeing.js`).
- **Simplifié** : le calculateur CDU montre la route sans se programmer ; certains voyants du bandeau (portes, antigivrage) ne s'allument pas ; pas de MCAS.

## Airbus A380-800

- **Publié** : carburant 324 339 L, soit 259 471 kg, masse maximale au décollage 560 à 575 t selon la variante, à l'atterrissage 386 à 395 t, sans carburant 361 à 373 t, moteurs Trent 970-84 de 334,29 kN ([EASA, fiche de navigabilité A.110](https://www.easa.europa.eu/en/downloads/7309/en)) ; envergure 79,75 m, longueur 72,72 m, hauteur 24,09 m, V2 150 kt, croisière Mach 0,85, montée 1 500, puis 2 500, puis 1 300 ft/min ([Skybrary](https://skybrary.aero/aircraft/a388)) ; VMO 340 kt, Mach 0,89, train 250 kt, volets 263, 222, 220, 196 et 182 kt, plafond 43 100 ft ([fiches de révision du manuel d'équipage](https://brainscape.com/flashcards/a380-fcom-limitations-17440429/packs/22504985)).
- **Estimé** : masse à vide 277 t, traînée, consommation (13,8 t/h au niveau 350 à 500 t), moments de commande, amortissement. Décollage simulé à 560 t : 1 990 m jusqu'à 35 pieds en atmosphère standard, tous moteurs en marche ; Skybrary donne 2 950 m, valeur réglementaire avec marges.
- **Modèle 3D** : A380 « Omega » de FlightGear (GPL-2), 272 000 triangles. Livrée France Sim inventée. Les deux écrans centraux, les deux écrans des passeports de bord (OIS) et les instruments de secours sont dessinés par `js/ecrans-a380.js`, d'après les écrans de l'A350.
- **Simplifié** : le pilote automatique et le calculateur de vol sont ceux de l'A350 ; pas de page VD sous la carte ; les circuits suivent ceux de l'A320, avec quatre moteurs et deux circuits hydrauliques ; au plafonnier, un seul interrupteur de la page « Systèmes » commande parfois plusieurs boutons du vrai panneau.

## Boeing 777-300ER

- **Publié** : envergure 64,80 m, longueur 73,90 m, 351 530 kg au décollage, V2 168 kt, croisière Mach 0,84, approche 149 kt, montée 3 000, puis 2 500, puis 2 000 ft/min ([Skybrary](https://skybrary.aero/aircraft/b77w)) ; volets 265, 245, 230, 200 et 180 kt, train 270 kt, 43 100 ft ([fiches de révision, 300ER](https://brainscape.com/flashcards/limitations-14855158/packs/21807953)) ; volets 20 à 225 kt et Mach 0,89 ([fiches du 777F](https://www.brainscape.com/flashcards/777f-limitations-10867737/packs/19378396)). Ces fiches ne sont pas officielles. Masses à vide (167,8 t) et de carburant (145,5 t), poussée de 513 kN par moteur et surface de 436,8 m² : valeurs courantes de Boeing, non relues dans sa fiche.
- **Estimé** : traînée, portance des volets, consommation (7,6 t/h au niveau 330 à 290 t), moments de commande, amortissement, VMO 330 kt. Finesse simulée : 20,8.
- **Modèle 3D** : 777 de FlightGear (GPL-2), allégé de 1,1 million à 263 000 triangles par l'option `simplifie` de `tools/fgmodel.py`. Livrée France Sim inventée. Les écrans et les trois instruments de secours sont dessinés par `js/ecrans-boeing.js`.
- **Simplifié** : le calculateur affiche la route mais ne se remplit pas touche par touche ; les lois de vol sont celles des Airbus du simulateur, alors que le vrai 777 demande de compenser en vitesse ; circuits semblables à ceux de l'A320.

## ATR 72-600
- **[Fiche ATR](https://www.atr-aircraft.com/wp-content/uploads/2020/07/Factsheets_-_ATR_72-600.pdf)** : 27,17 × 27,05 m, 61 m² ; deux PW127M de 2 475 ch au décollage ; 23 000 kg au décollage, 22 350 kg à l'atterrissage, 21 000 kg sans carburant ; 13 450 kg à vide ; 5 000 kg de carburant ; décollage 1 304 m, atterrissage 915 m, 1 355 ft/min, croisière 275 kt.
- **[Fiches de limites d'un pilote](https://www.brainscape.com/flashcards/atr72-600-limitations-4622991/packs/6835170)**, non officielles : VMO 250 kt, volets 185 et 150 kt, train 170, 160 et 185 kt, 25 000 ft, 35 kt de vent de travers.
- **Estimé** : aérodynamique, efficacité des gouvernes, traînée des hélices, régimes et températures des écrans. Durée d'un lancement : environ 45 s.
- **Modèle 3D** : ATR 72 de FlightGear, série 500. Livrée France Sim peinte par nous. La planche de la série 600 est dessinée pour le simulateur (`js/cabine-atr.js`, `js/ecrans-atr.js`) : cinq dalles verticales, horizon de secours, train, claviers du calculateur. Casquette, pylône et plafonnier restent ceux de la série 500.
- **Particularités** : pas de groupe auxiliaire, le moteur 2 tourne hélice freinée au parking (« Hotel mode ») ; leviers CL pour les hélices et le carburant ; aucun aérofrein.

## Hélicoptère H130 (EC130 B4)

Cellule, cabine, instruments et sons : modèle FlightGear (GPL-2.0). Livrée et immatriculation F-HMBL inventées. Les deux écrans du VEMD, la radio et le transpondeur sont redessinés (`js/ecrans-helico.js`).

- Publié (fiches de limitations de l'EC130 B4, caractéristiques commerciales, manuel de vol du modèle) : masse maximale 2 427 kg, rotor de 10,69 m à 386 tr/min, turbine Arriel 2B1 de 557 kW au décollage, vitesse maximale 155 kt moins 3 kt par 1 000 ft, montée 1 800 ft/min à 70 kt, rotor entre 320 et 430 tr/min turbine arrêtée, autorotation à 65 kt, alarme sous 360 et au-dessus de 410 tr/min, couple 92,7 % en continu et 100 % au décollage, T4 849 et 915 °C, réserve à 48 kg.
- Mesuré par `tests/helico.mjs` : couple de 79 % en stationnaire à pleine charge, 1 672 ft/min de montée, 125 kt à 70 % de couple, 2 016 ft/min de descente en autorotation.
- Estimé : inerties, raideur du moyeu, traînée du fuselage, effet de sol et anneau tourbillonnaire (d'après des formules générales), réponse de la turbine, durée du démarrage.

Le vol est calculé dans `js/rotor.js` : poussée, souffle, effet de sol, portance de translation, anneau tourbillonnaire, tours du rotor, autorotation. Avec l'aide au pilotage, la manette au repère tient la hauteur, le manche lâché tient le stationnaire ou la vitesse, et le pas collectif se baisse seul si la turbine s'arrête. Sans aide, la manette est le pas collectif. Pas de pilote automatique, ni de vol de ligne ou de carrière.

## Planeur ASK 21

Cellule, cabine et instruments : modèle FlightGear (GPL-2.0). Immatriculation F-CSIM inventée. Le calculateur LX V8 est redessiné (`js/ecrans-planeur.js`).

- Publié (manuel de vol et essais du constructeur) : envergure 17 m, surface 17,95 m², masse à vide 360 kg, 600 kg au plus, vitesse à ne jamais dépasser 280 km/h, treuil 150 km/h au plus, remorquage 180 km/h au plus, finesse 32,6 à 88 km/h (470 kg) et 33,4 à 107 km/h (570 kg), chute minimale 0,66 m/s, décrochage 74 km/h à 600 kg, chute de 3,6 à 4,8 m/s aérofreins sortis.
- Mesuré par `tests/planeur.mjs` : finesse 32,2 et 32,3, chute 0,71 m/s à 72 km/h, décrochage 72 km/h, 3,5 m/s aérofreins sortis.
- Estimé : inerties, lacet inverse, effet des commandes, force du treuil, trajectoire du remorqueur.

La manette des gaz commande les aérofreins ; en bout de course, ils serrent le frein de roue. Pas de pilote automatique.

- Treuil (`js/planeur.js`) : placé en bout de piste, il tient environ 108 km/h sans dépasser 1,12 fois le poids du planeur. Le câble part seul à 70 degrés d'angle. Sur 1 100 m de piste, le largage se fait entre 340 m (sans vent) et 400 m (5 m/s de face).
- Remorqueur : un DR400 sur une trajectoire calculée, relié par 50 m de câble élastique. Il monte à 3,1 m/s à 115 km/h, puis tourne à 1 400 m du terrain. Le câble casse si on s'écarte trop. Avec l'aide au pilotage et le manche au neutre, le planeur suit seul.
- Ascendances (`js/ascendances.js`) : une colonne sous chaque tour de cumulus, d'autres plus faibles sans nuage, et le vent qui remonte les pentes. Leur force dépend de la hauteur du soleil, de la couverture et de la pluie : presque rien en hiver ou le soir, 3 à 4 m/s en été au milieu du jour. Forces et rayons estimés, l'été en plaine et en montagne n'est pas distingué. Elles n'agissent que sur les planeurs.
- Variomètre à énergie totale, avec son : il ne bouge pas quand on échange de la vitesse contre de la hauteur.

## Maniement

Essai : `node tests/maniement.mjs`, qui compare l'avion piloté au manche aux essais publiés.

- **Rafale** : [essai en vol de Flight International](https://flightglobal.com/flight-test-dassault-rafale-rampant-rafale/90047.article). Roulis d'environ 270 °/s à 350 et 450 kt, incidence de 16° à 125 kt et 15 t, 125 kt en 8,9 s (environ 9 s jusqu'à la rotation), arrêt en 521 m (environ 500 m), 4 s du ralenti à la pleine postcombustion (4 s). L'accélération de 200 à 500 kt à 5 000 ft, postcombustion établie, est de 21 kt/s contre « environ 30 » dans l'article. Elle n'a pas été augmentée : à 12,4 t, 30 kt/s demanderaient environ 225 kN, pour 150 kN de poussée statique, et le décollage puis la montée à 350 kt (environ 43° de cabré ici, 35° dans l'article, avec un réservoir ventral que le simulateur n'a pas) s'éloigneraient des chiffres du même essai.
- **Airbus** : l'assiette est mémorisée à 50 ft, puis le nez baisse de 2° en 8 s à partir de 30 ft, il faut donc tirer pour arrondir. La loi est décrite pour l'A321ceo sur [PPRuNe](https://www.pprune.org/tech-log/658694-flare-law-a320ceo-vs-neo.html?nojs=1), un forum de pilotes. Elle est appliquée ici à l'A320neo et à l'A350 : c'est une approximation, l'A321neo ayant une loi différente.
- **Aérofreins au sol** : ils sortent au toucher s'ils sont armés et les gaz réduits, ou dès que les inverseurs sont tirés, armés ou non, comme décrit pour l'A320 sur [PPRuNe](https://www.pprune.org/tech-log/312722-a320-reverse.html). Appliqué aussi à l'A350 et au Falcon 8X, par approximation. La sortie partielle avec une seule jambe comprimée n'est pas reproduite.
- **DR400 et TBM** : le souffle de l'hélice rend la profondeur et la direction efficaces dès l'arrêt et tire le nez à gauche. L'aide au pilotage et le pilote automatique le compensent. Passage des 15 m du TBM en 659 m, contre 2 380 ft (725 m) [publiés](https://muncieaviation.com/930).
- **DR400** : roulis d'environ 45 °/s manche à fond, contre 40 à 45 mesurés sur le DR401, presque pas de lacet inverse ni de roulis hollandais, comme dans l'[essai en vol de FlightGlobal](https://flightglobal.com/analysis-well-rounded-robin-dr401-shows-its-strengths/116076.article). Avant le 30 décembre 2026, il roulait à 70 °/s.
- **DR400 et TBM, effort au manche** : à fond, le manche donne au plus 3 g de mieux, car l'effort réel augmente avec la vitesse. À l'atterrissage, toute la profondeur reste disponible. Valeur estimée. L'aide au pilotage garde l'assiette mais laisse le nez baisser quand la vitesse tombe (0,14° par kt, estimé).
- **Turbulence** : modèle de Dryden de la norme MIL-F-8785C (échelles selon la hauteur, tourbillons plus petits que l'avion qui le font rouler). Force choisie selon la météo, plus grande sous les cumulus et faible au-dessus de 3 000 m : estimée.
- **Tête du pilote** : posée sur un ressort amorti (2,6 Hz), déplacée par les accélérations. Relief fin du sol : 2 à 4 mm sur piste, six fois plus sur l'herbe. Estimés. Réduit si l'appareil demande moins d'animations.
- **Tous** : près du sol, un peu plus de portance et un nez plus lourd.
- **Pilote automatique** : volets rentrés, il réduit la montée quand la vitesse approche du décrochage.
- Estimés, sans source chiffrée : force du souffle et de l'effet de sol, seuils de la protection de basse vitesse. Consommation de l'A350 en croisière non vérifiée, faute de source.

## Circuits et mise en route

`js/systemes.js` (logique), `js/systemes-ui.js` (page « Systèmes »). Essai : `node tests/systemes.mjs [avion]`.

- **Trois états de départ** : avion en marche, avion préparé (vols de ligne : courant et air déjà là, il reste à lancer les moteurs), avion froid (réglage « Moteurs coupés »). La page montre l'étape suivante, la fait à la demande, ou fait tout.
- **ATR** : batterie, groupe de parc ou Hotel mode, pompes, leviers CL sur FTR, ENG START, moteur 2 puis moteur 1, leviers CL sur AUTO. Circuits BLUE (volets) et GREEN (train) à pompes électriques, simplifiés.
- **Airbus** : ordre des étapes d'après la [documentation FlyByWire](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-beginner-guide/starting-the-aircraft/) et la [fiche A350 d'Aerofly](https://www.aerofly.com/aircraft-tutorials/a350/), qui décrivent des simulateurs. Lancement du LEAP-1A avec ventilation, puis allumage, d'après [Aviation Hunt](https://www.aviationhunt.com/?p=8653). [Hydraulique de l'A320](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/flight-deck/ovhd/hyd/) : trois circuits, PTU, pompes électriques, éolienne. Écrans en essai pendant 25 s (40 s au plus sur l'avion).
- **TBM 930** : carburant ouvert après 13 % de NG, démarreur limité à 30 s, déséquilibre maximal de 15 USG, d'après le [manuel du TBM 850](https://tbm.aero/documents/file/128). Ouvrir trop tôt donne un démarrage trop chaud.
- **DR400 et DR500** : démarrage, essais moteur et réservoirs d'après les aide-mémoire des deux avions et le manuel de vol du DR500 ; alternateur d'après le [manuel Just Flight](https://downloads.justflight.com/products/JFF004095/Robin_DR400_XP12_manual.pdf). Sur le DR500, un réservoir vide arrête le moteur, sauf si l'aide au pilotage change de réservoir.
- **Falcon 8X** : [électricité](https://www.smartcockpit.com/docs/Falcon_7X-Electrical_Power.pdf) et [carburant](https://www.smartcockpit.com/docs/Falcon_7X-Fuel_System.pdf) du Falcon 7X.
- **Rafale** : sélecteur 5K, groupe auxiliaire et manettes auxiliaires d'après [AzurPoly](https://docs.azurpoly.com/rafale/procedures), un simulateur.
- **Estimés ou simplifiés** : durées de lancement (sauf LEAP-1A), durée de batterie (30 min), alignement des centrales ramené à 1 min, contenance des réservoirs des Airbus, répartition par moitiés ou par tiers sur le TBM, le Rafale et le Falcon, hydraulique de l'A350, du Falcon et du Rafale, effet du mélange et des magnétos sur la puissance.
- **Cabines** : les commandes du TBM, du Falcon et du Rafale se touchent, ainsi que le plafonnier des Airbus (`js/plafonnier.js`, vue « Plafonnier », essai `node tests/plafonnier.mjs`).
- **Interrupteurs des Airbus** (`js/manettes.js`) : les leviers des moteurs, le sélecteur de démarrage, les sélecteurs des centrales, le feu BEACON, le frein de parc, les boutons rotatifs du pilote automatique et celui de l'échelle suivent leur commande. Les sommets de la pièce sont tournés dans le bloc du modèle, seulement quand la commande change : rien de plus à dessiner. Les échelles de 10 à 320 NM sont celles gravées sur le bouton du modèle. Course des leviers et vitesse de rotation : estimées. Restent fixes : les autres feux, les essuie-glaces, l'éclairage, les radios.
- **Voyants des Airbus** : éteints en vol normal, d'après les pages FlyByWire [ELEC](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/flight-deck/ovhd/elec/), [FUEL](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/flight-deck/ovhd/fuel/), [APU](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/flight-deck/ovhd/apu/) et [HYD](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/flight-deck/ovhd/hyd/). Les boutons des circuits non simulés restent éteints et affichent « non simulé » au toucher. Les interrupteurs et sélecteurs du modèle ne bougent pas.
- **A350** : le modèle d'origine n'a ni gravures ni panneau central. Le lettrage et ce panneau (HYD, ADIRS, FUEL, ELEC) sont dessinés dans une disposition simplifiée, pas celle de l'avion ; les noms des batteries et des pompes viennent de la fiche Aerofly.

## Calculateur de vol des Airbus (`js/fms.js`, `js/fms-ui.js`)
- **Pages** : INIT, F-PLN, LAT REV, DIR, PERF, RAD NAV, FUEL PRED, PROG, d'après les pages FlyByWire [interface](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/mcdu/interface/), [INIT](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/mcdu/init/), [F-PLN](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/mcdu/f-pln/), [PERF](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/mcdu/perf/) et [FUEL PRED](https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/mcdu/fuel-pred/). Disposition des touches : gravures des deux modèles de cabine.
- **A350** : mêmes pages, avec son clavier QWERTY et une présentation proche de ses écrans. Ce n'est pas la vraie disposition de ses pages.
- **Effet sur le vol** : route, piste et niveau de croisière (transmis au contrôle), vitesse gérée, poussée réduite FLX, minima annoncés, balises réglées. Au départ à froid, masses et vitesses de décollage sont à entrer.
- **Publié** : VAPP = VLS + un tiers du vent de face, entre 5 et 15 kt ; réduction de poussée et accélération à 1 500 ft.
- **Estimé** : V1, VR, V2 (vitesses de référence corrigées de la masse), vitesses ECON selon l'indice de coût, REC MAX, effet de la température FLEX (0,85 % de poussée par degré, 25 % au plus), forfaits de réserve et de dégagement, vitesses F, S et O. À ne pas utiliser pour un vrai vol.
- **Absent** : contraintes d'altitude et de vitesse, plan secondaire, ATC COMM, voies aériennes, départs et arrivées publiés, survol imposé (OVFY). VAPP ne suit pas le vent en temps réel (GS mini).
- Essai : `node tests/fms.mjs [a320|a350]`, saisies puis vol complet à vitesse gérée.

## Performances mesurées
`node tests/perfs.mjs [avion]` mesure montée, croisière, plané, descente, montée en régime et roulis. Atmosphère standard, sans vent.

| Avion | Mesure | Publié | Simulateur |
|---|---|---|---|
| DR400/120, 900 kg | roulage au décollage | 235 à 255 m | 257 à 275 m |
| | passage des 15 m | 535 m | 555 à 585 m |
| | croisière à 2 000 ft, 25 L/h | 103 kt | 109 kt |
| | finesse à 135 km/h | 9 à 10 | 9,3 |
| DR500, 1 150 kg | roulage au décollage | 240 m | 214 à 230 m |
| | passage des 15 m | 460 m | 460 à 475 m |
| | montée au niveau de la mer, lisse | 984 ft/min | 1 018 ft/min |
| | croisière à 75 %, niveau de la mer | 135 kt | 135 kt |
| | croisière à 75 %, 5 500 ft | 139 kt, 45,4 L/h | 141 kt, 45,6 L/h |
| | finesse à 170 km/h | 9,3 | 9,4 |
| TBM 930, 3 354 kg | croisière maximale à 28 000 ft | 330 kt | 328 kt |
| | montée à 31 000 ft | 18 min 45 s | 17 min 40 s |
| Falcon 8X, 21 t | montée à 41 000 ft | environ 17 min | environ 17 min |
| | croisière à 41 000 ft, Mach 0,80 | 1 030 kg/h | 1 036 kg/h |
| | poussée maximale continue à 41 000 ft | Mach 0,878, 1 306 kg/h | Mach 0,878, 1 280 kg/h |
| ATR 72-600, 21 850 kg | croisière à 17 000 ft | 275 kt, 762 kg/h | 284 kt, 801 kg/h |
| | montée à 17 000 ft | 17,5 min | 11,5 min, à pleine puissance |
| | montée à 160 kt | 1 355 ft/min à masse maximale | 1 690 ft/min |

Sources : aide-mémoire et manuel de vol du DR400/120, manuel de vol du DR500, [essai du TBM 930 par l'AOPA](https://www.aopa.org/news-and-media/all-news/2016/june/pilot/tbms-930-joins-the-flock), essai du Falcon 8X par Business & Commercial Aviation (code7700, 2022).

**Estimé, faute de chiffre publié trouvé** : temps de montée et consommation de l'A320neo et de l'A350 (environ 18 min et 1,3 t pour monter à 35 000 ft à 70 t en A320), poussée de montée réduite en bas (75 % des gaz pour l'A320, 80 % pour l'A350, complète vers 33 000 ft, automanette seulement), débit au ralenti des réacteurs, durée du ralenti à la pleine poussée (de 3 s sur le Rafale à 6 s sur l'A350), taux de roulis du DR400 et du TBM, toutes les performances du Rafale.

## Pannes et procédures d'urgence
Fichiers : `js/pannes.js` (logique et procédures), `js/pannes-ui.js`. Contrôle : `node tests/pannes.mjs [avion]`. Aucune panne sans demande : vol libre (« Pannes »), pause (« Choisir une panne »), missions prévues pour et examen de l'A320.

- **DR400 et DR500** : manuels de vol et aide-mémoire. Feu moteur en vol, givrage du carburateur (DR400 seulement, le DR500 est à injection), atterrissage de fortune, plané à 135 km/h (DR400) ou 170 km/h (DR500), limites des essais moteur.
- **TBM 930** : [manuel d'information du TBM 850](https://tbm.aero/documents/file/128), section 3, faute d'avoir pu lire celle du 930. Plané à 120 kt, finale moteur coupé à 80 ou 85 kt selon la masse (seuil 6 250 lb), volets bloqués à 95 à 105 kt, descente rapide à 266 kt. La sortie de secours du train n'y a pas été lue : étape simplifiée.
- **A320neo et A350** : notes de pilotes et fiches d'étude publiques, pas le manuel de la compagnie. Vitesse douteuse (15° et TOGA, 10°, 5°) et délais des extincteurs (10 et 30 secondes) écrits de mémoire. L'A350 reprend l'A320.
- **Falcon 8X** : [protection incendie du Falcon 7X](https://www.smartcockpit.com/docs/Falcon_7X-Fire_Protection.pdf), deux extincteurs par moteur. Le reste est générique.
- **Rafale** : tout est générique, le manuel n'est pas public.
- **Conséquences, estimées** : feu ignoré pendant 5 minutes ou cabine sans masque au-dessus de 14 000 ft pendant 80 secondes, vol perdu. Efficacité des extincteurs tirée au sort (six fois sur dix, le premier suffit). Montée de la cabine, baisse de puissance du carburateur givré et freinage de secours : estimés.
- **Vitesse douteuse** : calcul d'une prise de pression totale bouchée. La vitesse affichée monte quand l'avion monte et baisse quand il descend.

## Sons et alarmes
Fichiers : `js/sound.js`, `js/alarmes.js`, `tools/sons.py`. Contrôle : `node tests/alarmes.mjs [avion]`, qui vérifie aussi que les alarmes restent muettes pendant une montée et une approche ILS normales.

- **Moteurs** : enregistrements des modèles FlightGear (CFM56 pour tous les réacteurs, donc une approximation pour les LEAP, Trent, PW307 et M88), rendus plus graves ou plus aigus. S'y ajoute le bourdonnement de la soufflante à forte puissance, calculé d'après le nombre d'aubes et la vitesse de rotation : 18 aubes et environ 3 900 tr/min pour le LEAP-1A, 22 aubes et 2 700 tr/min pour le Trent XWB. Valeurs écrites de mémoire, à confirmer ; celles du Falcon sont estimées.
- **Caméra** (`js/ecoute.js`, contrôle : `node tests/ecoute.mjs`) : en vues Tour et Passage, le son part de l'endroit où l'avion se trouvait à l'émission (343 m/s), avec l'effet Doppler, le côté dans l'image, l'avant ou l'arrière des moteurs, l'aigu perdu avec la distance et le renvoi du sol. Au-delà de la vitesse du son, rien ne s'entend avant l'arrivée du cône, puis une double détonation. Pas de retard pendant un rembobinage ou en temps accéléré.
- **Dehors** : souffle de l'air sur la cellule (train et volets), vent de la météo près du sol, trois avions voisins les plus forts. En cabine, les avions voisins sont très étouffés. Leviers muets dehors. Niveaux estimés à l'oreille d'après les mesures, jamais comparés à des enregistrements calibrés.
- **TBM 930** : hélice à cinq pales, constante à 2 000 tr/min dès que la puissance monte, donc une note fixe de 167 Hz.
- **Air** : souffle du train sorti, des aérofreins et des volets en cabine, plus fort avec la vitesse. Volumes estimés.
- **TBM 930, alarmes** : « airspeed, airspeed » puis « stall, stall » à l'approche du décrochage ([document Daher](https://www.tbm.aero/documents/file/61)). Signal d'altitude à 200 ft : habitude Garmin, écrite de mémoire.
- **A320 et A350, alarmes** : accord d'altitude à 750 ft de l'altitude affichée sans pilote automatique et à plus de 250 ft d'écart, « speed, speed, speed », « hundred above » et « minimum » vers 300 et 200 ft en approche ILS à la main. Seuils écrits de mémoire ou simplifiés.
- **Alarmes de sol** (sauf Robin et Rafale) : relief, perte de hauteur après le décollage, sol trop proche, sous le plan de l'ILS. Courbes simplifiées par rapport aux systèmes réels.
- **Trafic** : annonce « traffic » 40 secondes avant un croisement proche. Pas d'ordre d'évitement.
- **Falcon 8X** : reprend les alarmes communes, faute de liste publiée trouvée.
- Les voix ne viennent pas des avions réels.

## Train et volets
Contrôle : `node tests/volets.mjs`.
- **A320neo, mesuré sur l'avion réel** : traînée du train 0,030 (étude du DLR de 2025 sur 804 sorties de train), trappes +14 % pendant la manœuvre, environ 16 s pour sortir. Limites : sortie 250 kt, rentrée 220 kt, train sorti 280 kt ; CONF 1 230 kt, 1+F 215, 2 200, 3 185, FULL 177.
- **CONF 1 et 1+F (Airbus)** : en vol, le cran 1 pris depuis 0 ne sort que les becs. Les volets du cran 1 rentrent seuls à 210 kt. Sur A350, ils sortent seuls sous 203 kt environ (rapport du BEA sur le F-HTYO).
- **Décélération (note Airbus)** : en palier, 10 à 15 kt par NM avec volets d'approche, 20 à 30 avec train et volets d'atterrissage ; sur un plan de 3°, 10 à 20 kt par NM avec train et volets, presque rien en lisse. Le simulateur donne 19 à 23 kt par NM en palier avec les volets d'approche et environ 40 en FULL avec train, au-dessus de cette plage ; sur 3°, 14 à 22 pour l'A320 et 9 à 18 pour l'A350.
- **Assiette en finale** : A320 FULL environ 3 à 4°, CONF 3 environ 5° (valeurs de pilotes, non officielles) ; A350 2 à 3° (rapport de l'AAIB sur un A350-1000).
- **TBM 930** : train 178 kt en sortie, 150 kt en rentrée (AOPA) ; couple d'environ 22 % sur le plan de 3° à 85 kt, retrouvé par le modèle à peu près.
- **Falcon 8X** : limites de train du Falcon 7X, 200 kt en manœuvre et 245 kt sorti.
- **Estimé** : traînée du train des autres avions, durées de manœuvre hors sortie du train de l'A320, limites de train du Rafale, limite de manœuvre du train de l'A350 (seule la limite train sorti, 250 kt, a été trouvée), traînée de chaque cran, couple à piquer du train et des volets.
- **Aide au pilotage (DR400 et TBM)** : quand les volets bougent, l'assiette tenue change avec la portance, comme avec un pilote qui garde sa trajectoire. Aide coupée, l'avion monte à la sortie des volets et il faut pousser puis régler le compensateur.

## Terrain et navigation
- Pistes : positions, longueurs et altitudes d'OurAirports. Taxiways et bâtiments d'aérogare ne sont pas modélisés à part (ils apparaissent sur la photo aérienne et dans les bâtiments de l'IGN).
- Les ILS sont **générés** dans l'axe des pistes. Ce ne sont pas les fréquences ni les approches publiées.
- La déclinaison magnétique est ignorée : les caps sont vrais.
- Ne pas utiliser pour la navigation réelle ni pour la formation.

## Vols de ligne (`js/ligne.js`)

Programme, numéros de vol, horaires et passagers : inventés, sur des liaisons plausibles. Consommation : mesurée dans le simulateur pour chaque avion (kg par mille en croisière), puis 2 % de plus. Réserve finale de 30 minutes et marge de 5 % : usage courant ; dégagement compté à 80 NM. Masses par passager et par bagage, durées d'embarquement (raccourcies) et barème du confort : estimés.

## Carrière
`js/carriere.js`, onglet « Carrière ». Les licences (`LIC`) se passent dans l'ordre : DR400, TBM 930, Falcon 8X, A320, A350. Chaque examen est une mission en vol, avec atterrissage à la main et une note minimale. Les contrats viennent du programme des vols de ligne, dans la ville où se trouve le pilote ; la prime dépend de la distance, de l'avion, de la météo, de la réputation et de la note du vol. Les prix, primes et seuils sont inventés pour le jeu. Le Rafale n'a pas de carrière. Tout est gardé sur l'appareil, sous la clé `carriere`. Le vol libre et les missions ne sont pas limités.

## Vols complets de contrôle

`node tests/vol-complet.cjs [avion] [départ] [arrivée]` joue un vol de ligne de la porte à la porte avec un pilote simulé, `node tests/reseaux.mjs [OACI] [-v]` contrôle la ligne verte de tous les aérodromes.

- Sol : quand les voies de la carte ont des trous, la ligne verte du joueur suit la piste ou comble l'écart (600 m au plus). Ces liaisons ne sont pas des voies officielles. Restent sans trajet : quelques pistes de LFBR, LFNH et LFOQ.
- Bâtiments : `tools/degagements.py` lit les bâtiments de la BD TOPO près des voies, `tools/degagements.mjs` fait rouler chaque avion de chaque poste à chaque piste, repoussage compris, et `tools/degagements-ecrit.mjs` écrit `data/degagements.json`. La ligne verte évite les voies trop étroites pour l'avion ; un poste d'où il toucherait un mur n'est plus proposé (marge de 1 m). Sans poste possible, le vol commence sur la piste. Les arrivées sont contrôlées aussi (`id:>` dans la liste d'un poste). À refaire quand `data/aero` change.
- Pilote automatique au-dessus du plan de descente : une fois l'axe capté, s'il est jusqu'à 1 500 pieds au-dessus du plan, il descend un peu plus vite que le plan jusqu'à le rattraper, sans jamais passer dessous. Le vrai pilote le fait lui-même en vitesse verticale : c'est une aide du simulateur.
- Avions légers : au départ, garés nez vers la sortie, car ils n'ont pas de repoussage.
- Descente automatique : à moins de 16 NM de la piste et jusqu'à 3 NM, elle garde 500 ft au-dessus du sol survolé (marge choisie, pas publiée).
- Carburant du trajet : dix minutes de guidage à l'arrivée et une hausse sur les vols de moins de 250 NM, estimées d'après ces vols.
- Mémoire : les deux derniers avions restent chargés, un seul sur iPhone.
