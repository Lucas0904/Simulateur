# Contrôle aérien : ce qui est publié, ce qui est simplifié

Le contrôle suit le vol du poste de stationnement au dégagement de piste : prévol, trafic, sol, tour, départ, centres en route, approche, tour, sol. Tout est calculé dans l'appli, sans serveur.
Ne pas utiliser pour la navigation réelle.

## Repris de documents publics
- **Roissy** : fréquences, pistes extérieures pour les arrivées et intérieures pour les départs ([AIP France, LFPG AD 2](https://www.sia.aviation-civile.gouv.fr/media/dvd/eAIP_26_NOV_2026/FRANCE/AIRAC-2026-11-26/html/eAIP/FR-AD-2.LFPG-fr-FR.html)). Points de sortie par doublet, niveaux d'arrivée, altitudes d'interception de 5 000 et 4 000 ft, face à l'ouest préféré sous 4 kt de vent arrière ([fiche IVAO France](https://wiki.ivao.fr/books/manex-aeroports-civils/page/lfpg-paris-charles-de-gaulle)).
- **Orly** : fréquences ([MIAC](https://www.dircam.dsae.defense.gouv.fr/images/Stories/Doc/MIAC1/miac1_paris_orly_lfpo.pdf), [fiche IVAO France](https://wiki.ivao.fr/books/manex-aeroports-civils/page/lfpo-paris-orly)). Face à l'ouest, décollage en 24 et atterrissage en 25 ; face à l'est, décollage en 07 et atterrissage en 06. Interceptions à 3 000 ou 4 000 ft ([dépliant du ministère](https://www.ecologie.gouv.fr/sites/default/files/documents/ORLY_EN.pdf)).
- **Coordonnées des points** : [liste de l'ENR 4.4](https://www.dircam.dsae.defense.gouv.fr/images/Stories/Doc/MIAC1/z-coordonnees.pdf).
- **Séparations de sillage** : catégories RECAT-EU ([note du STAC](https://www.aerovfr.com/wp-content/uploads/2020/12/TurbSillageSTAC.pdf)).
- **Phraséologie** : [manuel de la DGAC repris par la FFPLUM](https://www.ffplum.fr/images/2022/Manuel_Phraseologie.pdf), [chapitre 9 du SIA](https://www.sia.aviation-civile.gouv.fr/pub/media/reglementation/file/p/h/phraseo_chap09_v12.pdf), [guidage radar, IVAO](https://storage.ivao.fr/so_public/01_Documentation/PHR/PHR_GUIDAGEAPP_V1.1.pdf).
- **Autres terrains** : fréquences d'OurAirports (domaine public), parfois anciennes. `tools/frequences.py` recrée `data/frequences.json`.

## Estimé
- À Roissy, quelle fréquence de sol, de départ ou d'approche sert le nord ou le sud.
- Les niveaux de montée initiale (niveau 80 à Roissy, niveau 70 à Orly).
- Les fréquences des centres en route et leurs limites, réduites à quelques lignes droites.

## Simplifié
- Départs nommés par leur dernier point, sans numéro ni lettre de version.
- Caps vrais et non magnétiques ; altimètre sans erreur de calage ; altitude de transition de 5 000 ft partout.
- ILS supposé sur les grandes pistes éclairées, approche RNP sinon.
- Pas de circuit d'attente ni de créneau de départ. Le contrôle dirige les avions du trafic et voit les amis en ligne.
- L'altitude minimale de guidage vient du relief du simulateur, pas de la carte publiée. `js/approches.js` (créé par `tools/approches.py`) note les bouts de piste dont l'approche est gênée par le relief : l'appli préfère l'autre bout, sauf fort vent arrière.
- Guidage : la vent arrière s'allonge tant que l'avion est trop haut pour rejoindre le plan, ou pour passer derrière un avion qui se pose en même temps. Après deux échecs dus au relief, le contrôleur donne l'autre bout de piste, vent arrière. Essais sur vrai relief : `RELIEF=/tmp/relief9.bin node tests/atc.mjs vers LFLP avion=tbm930 vent=220,20 vit=170` (fichier créé par `tools/relief.py`).
- Espacement en finale (`espacement` dans js/atc.js) : vitesse d'approche d'abord ; au-delà de 3,5 NM, l'avion trop proche devant est sorti de la finale (`interrompt` dans js/trafic.js) ; plus près, remise de gaz du joueur. Seuils propres au simulateur.
- Tour de piste : côté et altitude des cartes VAC du SIA pour 26 terrains autour de Paris (`js/circuits.js`, voir docs/TRAFIC.md) ; ailleurs, circuit standard. Les autres consignes particulières ne sont pas reprises.

## Au sol
Depuis un poste : clairance, repoussage, roulage par les vraies voies, traversées de piste, puis tour. En mode assisté, le copilote fait les demandes ; il reste à toucher « Repoussage » et à suivre la ligne verte.

Points d'attente : quand la carte n'en a pas avant une piste traversée, le simulateur en ajoute un à 35 m du bord. Cette distance est un choix du simulateur, pas une valeur publiée.

Si le pilote se pose malgré l'ordre de remettre les gaz, l'écart est noté et la tour reprend l'avion au sol.

## Réglages
Quatre modes en un appui, dans le panneau « Radio » et dans l'onglet Réglages (`MODES`, `js/atc-ui.js`) : Automatique, Je réponds, Expert, Silencieuse. Dessous, la voix et la langue ; le reste est sous « Plus de réglages ». Le copilote peut aussi afficher les caps, niveaux et vitesses sur le pilote automatique. Français ou anglais.

## Essais
`node tests/atc.mjs [nom] [-v]` joue des vols entiers sans affichage et vérifie les organismes contactés, les autorisations et les écarts. `-v` écrit toute la radio.
`node tests/atc-trafic.mjs [OACI] [minutes] [vent]` vérifie que les avions du trafic obéissent au contrôle sans se bloquer.

`python3 tools/relief.py /tmp/relief9.bin` puis `RELIEF=/tmp/relief9.bin node tests/atc.mjs vers LFKJ LFLB [avion=tbm930] [de=LFLL]` joue des arrivées sur le vrai relief, avec deux vents.

## Nice

La piste 04 reste en service avec un vent arrière qui peut dépasser 5 kt : d'après l'[IFALPA (25SAB01)](https://ifalpa.org/media/4284/25sab01-operations-at-nice-airport.pdf), le contrôle l'accepte régulièrement pour donner la priorité aux 04. La limite de 15 kt retenue ici est une estimation.

Le contrôle fait arriver sur la 04L et partir de la 04R tant que le vent arrière reste sous 15 kt : dans l'axe des 22, le relief est trop proche pour une arrivée en ligne droite. Le seuil de 15 kt et ce choix de pistes sont une simplification du simulateur, pas une règle publiée.

## Trafic et joueur au roulage
- Le trafic lit la ligne verte du joueur (600 m devant lui) et s'arrête avant un croisement, sauf s'il a le temps de passer (8 s de marge). Quand la ligne verte change, les avions qui viendraient en face prennent une autre voie s'il y en a une.
- Si le joueur reste arrêté plus de 20 s, le trafic reprend sa route. Un avion bloqué par lui près d'une minute peut finir par le traverser, sans collision comptée.
- Un seul avion à la fois est aligné sur une piste. Le joueur compte dès l'autorisation d'alignement, pas seulement une fois sur la piste, et il attend si un avion du trafic s'aligne (essai « Un seul avion autorisé à s'aligner »).
- En descente, le copilote choisit la vitesse verticale d'après la vitesse de l'avion et sort les aérofreins à moitié quand la distance manque ; il les rentre à la fin de la descente. Réglage du simulateur, pas une procédure publiée.
- Un avion prioritaire est annoncé au joueur : bandeau orange « Cède le passage », arrêt orange sur la ligne verte et, sur un terrain contrôlé, instruction du sol (`aCeder` dans `js/trafic.js`, `passage` dans `js/atc.js`).
- À Roissy, la file arrêtée avant la piste intérieure traverse d'un coup, et les départs attendent qu'elle soit passée. Deux repoussages dont les trajets se croisent ne partent plus ensemble (`pousse` dans `js/trafic.js`) : ils pouvaient se bloquer pour toujours et remplir le terrain.
- Essai : `node tests/roulage-joueur.mjs [OACI] [avion] [roulages] [-v]`, `GRAINE=` pour un autre tirage. Le pilote simulé suit la ligne verte et ne freine que pour un avion arrêté ou plus lent devant lui.
