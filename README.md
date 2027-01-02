# Simulateur France

Simulateur de vol pour iPad : la France en relief réel, avec photos aériennes et bâtiments 3D de l'IGN, trafic aérien au sol et en vol, circulation routière, 897 aérodromes, un choix d'avions allant du DR400 à l'avion de ligne et des missions.

**Jouer** : https://lucas0904.github.io/Simulateur/

## Installer sur l'iPad
1. Ouvrir l'adresse dans Safari.
2. Toucher Partager, puis « Sur l'écran d'accueil ».
3. Lancer « Simu France » depuis l'écran d'accueil, iPad à l'horizontale.

Une connexion est nécessaire pour charger de nouvelles zones. Les zones déjà survolées restent disponibles hors ligne, dans la limite du cache.

## Avions
DR400/120, DR500, TBM 930, DHC-6 Twin Otter, Canadair CL-415, ATR 72-600, A320neo, Boeing 737 MAX 8, A350-900, A380-800, Boeing 777-300ER, Falcon 8X, Rafale C, hélicoptère H130 (EC130 B4) et planeur ASK 21. Sources et parts estimées : [docs/AVIONS.md](docs/AVIONS.md).

## Voler entre amis
Onglet « Entre amis » : un joueur crée une partie et envoie le lien ou le code, jusqu'à huit joueurs. Pas de compte, pas de partie publique, pas de messagerie.
Les appareils se parlent directement (WebRTC, `js/net.js`) ; des relais publics Nostr servent seulement à la mise en relation, chiffrée avec une clé tirée du code. Sans serveur relais (TURN), certains réseaux d'entreprise, d'école ou mobiles peuvent refuser la liaison. Affichage des amis : `js/online.js`. Essais : `node tests/online.cjs`, avec un relais local.

## Accès par codes
Quand `actif` vaut `true` dans `js/acces-config.js`, le simulateur ne se charge qu'avec un code lié à un pseudo (`js/acces.js`). L'administrateur crée, bloque et supprime les codes dans `admin.html`. Les droits sont dans `firestore.rules`, à coller dans la console Firebase en remplaçant `UID_ADMIN`. Le dépôt étant public, ce verrou n'arrête pas un développeur décidé. Essais : `node tests/acces.cjs`, avec les émulateurs Firebase.

## Développer
Aucune compilation : servir le dossier (`python3 -m http.server 8080`), puis ouvrir `http://localhost:8080`.
Essais en vol automatiques : `node tests/flight.mjs [avion]`.
Pistes : `tools/airports.py` recrée `data/airports.json` depuis OurAirports. `tools/balisage.py --ecrit` le corrige ensuite (seuils décalés, altitudes, largeurs) avec les fiches AD 2 du SIA et écrit `data/balisage.json` : longueur et catégorie de la ligne d'approche, feux à éclats, pente et place du PAPI, feux d'axe, de zone de toucher et de bord, bout par bout, pour 129 terrains (cycle du 24 décembre 2026). Les autres terrains gardent un balisage supposé d'après la longueur. Simplifié : place du PAPI déduite de la hauteur d'œil publiée.
Navigation : `tools/nav.py` crée `data/nav.json`. Sources, licences et limites dans `docs/NAVIGATION.md`.

## Modèles 3D et licences
- `assets/dr400/` : DR400 Dauphin de FlightGear, sous licence GPL-2.0 (texte dans `assets/dr400/COPYING`). Auteurs : Bertrand Augras (3D), Clément de l'Hamaide (3D, systèmes), Christian Thiriot (textures), Daniel Dubreuil, Julio Santa Cruz et la PAF team. Source : https://github.com/bartacruz/dr400-dauphin. Converti par `tools/fgmodel.py` avec `tools/avions/dr400.json`, puis modifié en décembre 2026 : livrée de F-GSRK, cadrans et plaques (`tools/robin/`).
- `assets/dr500/` : DR500 tiré du même modèle en décembre 2026 (forme, livrée, cadrans), par `tools/robin/`. Même licence GPL-2.0, texte dans `assets/dr500/COPYING`. Il partage les autres images de `assets/dr400/`.
- `assets/a320/` : A320-family de FlightGear, sous licence GPL-2.0 (texte dans `assets/a320/COPYING`). Auteurs : Josh Davidson, Jonathan Redpath, merspieler, Matthew Maring, Thorsten Herrmann, Semir Gebran et contributeurs. Source : https://github.com/legoboyvdlp/A320-family. Modifié en décembre 2026 : converti par `tools/fgmodel.py` avec `tools/avions/a320.json`, commandes non simulées figées, fuselage repeint par `tools/avions/a320_peinture.py` dans une livrée inventée.
- `assets/a350/` : A350XWB de FlightGear, sous licence GPL-2.0 ou ultérieure (texte dans `assets/a350/COPYING`). Auteurs : Juuso Tapaninen, Brendan O'Gara (Sbyx), Chris Leung, Chris Andrews, Joshua Davidson, Jon Ortuondo, vezza et contributeurs. Source : https://github.com/FGMEMBERS/A350XWB. Modifié en décembre 2026 : converti par `tools/fgmodel.py` avec `tools/avions/a350.json`, livrée remplacée par une livrée inventée (`tools/avions/a350_peinture.py`), images des écrans remplacées par des dessins vivants.
- `assets/b737/` : Boeing 737-800YV de FlightGear, sous licence GPL-2.0 (texte dans `assets/b737/COPYING`). Auteurs : Joshua Davidson, Gabriel Hernandez, Jonathan Redpath, RenanMsV et contributeurs. Modifié en janvier 2027 : transformé en 737 MAX 8 par `tools/avions/b737_max.py`, puis converti par `tools/fgmodel.py`.
- `assets/a380/` : A380 « Omega » de FlightGear, sous licence GPL-2.0 (texte dans `assets/a380/COPYING`). Auteurs : Narendran Muraleedharan, Ampere K. Hardraade, Ian Cunningham, Fabien Dalvi, Scott Hamilton et contributeurs. Modifié en janvier 2027 : livrée France Sim (`tools/avions/a380_peinture.py`), puis converti par `tools/fgmodel.py` (`tools/avions/a380.json`).
- `assets/b777/` : 777 de FlightGear, sous licence GPL-2.0 (texte dans `assets/b777/COPYING`). Auteurs : Syd Adams, Justin Smithies, Karla, Thorsten Brehm, Joshua Davidson, Isaak Dieleman. Modifié en janvier 2027 : livrée France Sim (`tools/avions/b777_peinture.py`), puis allégé et converti par `tools/fgmodel.py` (`tools/avions/b777.json`).
- `assets/ec130/` : EC130 B4 de FlightGear, sous licence GPL-2.0 (texte dans `assets/ec130/COPYING`). Auteurs : Heiko Schulz, Michael Habarta et Melchior Franz. Source : https://github.com/FGMEMBERS/ec130. Modifié en janvier 2027 : livrée repeinte (`tools/avions/ec130_livree.py`), puis converti par `tools/fgmodel.py` (`tools/avions/ec130.json`). Sons `assets/sons/he-*` tirés du même modèle.
- `assets/ask21/` : ASK 21 de FlightGear, sous licence GPL-2.0 (texte dans `assets/ask21/COPYING`). Auteurs : Heiko Schulz, AJ MacLeod, Detlef Faber, Thomas Polzer, Viktor Radnai, Bea Wolf, Gilberto Agostinho, Herbert Wagner et Patrice Poly. Source : https://github.com/MrChillStorm/ASK21. Modifié en janvier 2027 : livrée repeinte (`tools/avions/ask21_livree.py`), puis converti par `tools/fgmodel.py` (`tools/avions/ask21.json`).
- `assets/cl415/` : Canadair CL-415 de FlightGear, sous licence GPL-2.0 (texte dans `assets/cl415/COPYING`). Auteur : Emmanuel Baranger, mises à jour de livrée par Gary Brown. Modifié en janvier 2027 : converti par `tools/fgmodel.py`, planche remplacée.
- `assets/dhc6/` : DHC-6 Twin Otter de FlightGear, sous licence GPL-2.0 ou ultérieure (texte dans `assets/dhc6/COPYING`). Auteurs : Syd Adams, Christian Thiriot, Bo Lan et Jonathan Schellhase. Modifié en décembre 2026 : converti par `tools/fgmodel.py` avec `tools/avions/dhc6.json`, livrée repeinte.
- `assets/atr72/` : ATR 72 de FlightGear, sous licence GPL-3.0 (texte dans `assets/atr72/COPYING`). Auteurs : Narendran Muraleedharan, Donald Belcham, Dwayne Gable, Oliver (ot-666) et camelon. Projet d’origine : https://bitbucket.org/muraleen/atr72-500-c-project. Modifié en décembre 2026 : converti par `tools/fgmodel.py` avec `tools/avions/atr72.json`, planche de bord retirée et redessinée, livrée repeinte.
- `assets/rafale/` : RafaleB de FlightGear, sous licence GPL-2.0 (texte dans `assets/rafale/COPYING`). Auteur : Fabrice Kauffmann. Source : https://github.com/FGMEMBERS/RafaleB. Modifié en décembre 2026 : converti par `tools/fgmodel.py` avec `tools/avions/rafale.json`, mis à l'échelle, transformé en monoplace (place arrière et armement retirés, verrière raccourcie).
- `assets/sons/` : enregistrements des modèles FlightGear A320-family (moteurs, cabine et annonces, dont une partie vient de SASA), DR400-dauphin (moteur Lycoming, Christian Thiriot, équipe PAF), PC-12 et FGData, sous licence GPL-2.0. Modifiés en décembre 2026 : bouclés et compressés par `tools/sons.py`. La licence est dans `assets/sons/COPYING`.
- `assets/sol/` : textures d'arbres et d'herbe tirées de FlightGear (fgdata), GPL-2.0.
- `data/nav.json` : points, voies aériennes et ILS tirés des fichiers de navigation de FlightGear (Robin Peel), sous licence GPL, cycle 2013.10, convertis par `tools/nav.py`. Balises : OurAirports.

## Données
Antilles : Guadeloupe et Martinique viennent de l'IGN comme la métropole ; pour les îles voisines, `tools/antilles` fabrique `data/antilles` (images Sentinel-2 et relief Copernicus, données Copernicus modifiées 2022 à 2026, ESA ; bâtiments et routes Overture Maps, OpenStreetMap, Google et Microsoft ; végétation ESA WorldCover).

Relief : Terrain Tiles (Mapzen et partenaires). Photos, plan, bâtiments et végétation : IGN Géoplateforme (BD TOPO et BD ORTHO, licence ouverte Etalab 2.0), d'où viennent aussi `data/villes`, `data/reperes` et `data/ouvrages.json`. Pistes et fréquences radio : OurAirports, et information aéronautique publiée pour Roissy et Orly (voir `docs/ATC.md`). Tours de piste : cartes VAC du SIA (voir `docs/TRAFIC.md`). Postes de stationnement, voies de circulation et points d'arrêt : © les contributeurs d'OpenStreetMap, via Overture Maps (licence ODbL). Météo réelle : Open-Meteo. Moteur 3D : three.js (licence MIT). Liaison entre joueurs : Trystero (licence MIT).
Projet amateur, sans lien avec Airbus, Daher, Dassault ou Robin.
