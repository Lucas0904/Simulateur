# Trafic aérien

`js/flotte.js` garde tous les avions en permanence, partout en France et vers dix-neuf aéroports étrangers. Un avion garde le même indicatif, la même livrée et la même destination du départ à l'arrivée. Il n'est jamais créé ni retiré en vol.

`js/trafic.js` anime les terrains proches du joueur (postes, repoussage, roulage, piste, finale). Les grands aéroports s'animent à 36 km et s'endorment après 46 km, les autres à 10,5 km et 16 km, et seulement 330 secondes plus tard pour que le rembobinage retrouve le même décor.

## Densité et coût
- Environ 2 300 avions, dont à peu près 1 000 en vol (réglage « Beaucoup ») ; environ 900 avec « Un peu ».
- Quatre modèles par type (`reduit`, `js/trafic.js`) : au-delà de 38 envergures, environ 500 triangles. Les avions hors du champ de la caméra ne sont pas envoyés (`dedans`).
- À plus de 200 km, un avion n'est regardé qu'une image sur six et avance par pas de 1,4 s. `vont` et `sont` indexent la flotte par terrain : ne pas reparcourir toute la flotte à chaque image.
- Si l'appareil peine (`leger`), les avions garés au loin et les modèles détaillés cèdent la place ; ceux en vol restent.
- `Reseau.bati()` et `Flotte.cree()` sont écrits en étapes (`function*`), jouées par `etale()` à raison de quelques millisecondes par image. Pendant la création, `trafic.crea` est vrai et aucun avion ne paraît. Toute boucle longue ajoutée là doit contenir des `yield`.

## Simplifié ou inventé
- Compagnies, indicatifs, lignes et nombre d'avions sont inventés ; les aéroports sont vrais.
- Les routes sont directes, sans voies aériennes ni procédures publiées. Les niveaux dépendent du sens du vol.
- L'ordre d'arrivée est tenu par la vitesse puis par un tour d'attente. Un avion se déroute si le terrain est plein.
- Loin du joueur, un avion posé n'est plus affiché. Il réapparaît garé, ou au décollage.
- Le rembobinage ramène le joueur en arrière, pas les autres avions : ils continuent leur route sans saut.
- Vols à vue seulement de jour et par bonne visibilité.

## Essais
`node tests/trafic-vol.mjs LFPO LFMN 2` suit un vol entier et compte les apparitions, disparitions, changements et sauts. Il doit y en avoir zéro.

## Petits terrains

Quand la carte ne relie pas les parkings d'aviation légère aux voies, `herbe()` (`js/trafic.js`) trace des chemins **estimés** jusqu'à la voie ou la piste la plus proche, en évitant les bâtiments (`data/degagements.json`). Ce ne sont pas des cheminements publiés. Les terrains à piste en herbe dont les parkings sont connus s'animent à 6 km ; ils ne deviennent le terrain principal qu'à moins de 3 km. Leur trafic reste au parking.
