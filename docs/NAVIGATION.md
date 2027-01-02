# Plan de vol et radionavigation

## Ce que fait l'appli
- La route relie les deux terrains par les voies aériennes et les points publiés. Le DR400 et les vols courts vont de balise en balise.
- Chaque virage est un arc tangent aux deux branches. Son rayon vient de la vitesse sol prévue et d'une inclinaison de 21°, resserrée si deux points sont trop proches (`js/trajet.js`). Le virage commence avant le point, comme avec un vrai système de gestion de vol. La carte, les écrans de bord et le pilote automatique utilisent la même courbe.
- La descente automatique garde l'altitude jusqu'au point de début de descente, puis suit une pente de 2,6° (jets rapides) ou 3° (TBM). Elle prévoit un palier à 10 000 ft où la vitesse passe seule à 250 kt (sauf Rafale), et 8 NM en bas pour sortir train et volets. Avant l'approche, elle fait un palier si le relief sur la route l'exige (1 000 ft de marge, 2 000 ft en montagne). Ces valeurs sont des choix du simulateur.
- Un circuit d'attente se place sur tout point de la route. L'entrée est le chemin le plus court vers le circuit, et non les trois entrées réglementaires. Les branches durent une minute, ou 1 min 30 au-dessus de 14 000 ft. Le vent ne corrige pas leur durée.
- La remise de gaz monte dans l'axe à la vitesse d'approche, puis suit un tour de piste vers la même piste. Avec le contrôle aérien, c'est lui qui guide. Ce n'est pas l'approche interrompue publiée.
- Le carburant et l'heure à chaque point viennent d'une consommation moyenne par avion, corrigée en montée et en descente : c'est une estimation.
- Les approches VOR et NDB à la main sont calculées d'après la position des balises. Leurs altitudes ne sont pas publiées.
- Deux récepteurs VOR et un ADF se règlent seuls sur la balise utile, ou à la main. Ils tiennent compte de la portée, de l'horizon radio et du cône de silence au-dessus de la balise. Le DME donne la distance oblique.
- Le pilote automatique peut suivre une radiale du VOR 1.
- L'ILS porte la fréquence, l'indicatif et la pente publiés du terrain.

## Sources (`tools/nav.py` crée `data/nav.json`)
- Balises VOR, DME et NDB : OurAirports, domaine public.
- Points de report, voies aériennes et ILS : fichiers de navigation de FlightGear (Robin Peel), licence GPL, cycle 2013.10.

## Limites
- Les voies aériennes et une partie des points et des ILS datent de 2013. Certains ont changé ou disparu depuis. À ne jamais utiliser pour un vrai vol.
- Un ILS n'est gardé que si son axe correspond à une piste actuelle.
- Les caps et radiales sont en nord vrai, sans déclinaison magnétique (0 à 3° en France).
- Départs et arrivées publiés : voir la section suivante. Après l'arrivée publiée, ou sans elle, la fin est construite par l'appli : vent arrière (VA), base (BA), interception (CI) et début de finale (FF). Ces noms ne sont pas des points publiés.

## Essais
`node tests/formes.mjs [nombre] [graine]` : forme de routes tirées au hasard (angles, virages serrés, demi-tours, détours).

`node tests/attente.mjs [avion]` : circuits d'attente et remises de gaz.

`node tests/route.mjs [0 à 8]` : neuf vols du décollage à la finale, écart à la courbe, inclinaison et axe de piste contrôlés.

## Départs et arrivées publiés (SID et STAR)

- `data/procedures.json` : 1831 procédures RNAV de 63 terrains, lues dans les tableaux « DATA » de l'AIP France (SIA, cycle du 24 décembre 2026) par `tools/procedures.py`. Chaque branche est contrôlée avec la distance (0,25 NM ou 2 %) et la route (1,6°) publiées ; une procédure qui ne passe pas le contrôle, ou dont un point est introuvable, n'est pas gardée. Un point sans coordonnées publiées est retrouvé par la branche suivante quand elle donne route et distance ; sinon le tout premier virage, dans l'axe de piste, est laissé de côté (piste 25 du Bourget, 27 de Villacoublay).
- `js/procedures.js` choisit, pour la piste en service, le départ et l'arrivée qui allongent le moins la route. Le pilote peut en prendre d'autres, ou aucun, dans la liste de la carte (`publies`, `js/plan-ui.js`).
- Altitudes : le profil prévu respecte minimums et maximums ; en descente, le pilote automatique ne passe pas sous un minimum d'arrivée encore à venir. Les maximums ne sont pas imposés au pilote automatique.
- Vitesses : l'automanette respecte la vitesse publiée, en mode NAV (`limite`, `js/autopilot.js`).
- Simplifié : premières branches vers une altitude (CA), attentes, montée minimale et points à survoler (virages anticipés partout). Les procédures sur instruction du contrôle ne sont proposées que s'il n'y en a pas d'autre.
- Les points VA, BA, CI et FF restent calculés par l'appli.
