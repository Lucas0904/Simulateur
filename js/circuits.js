// Tours de piste des cartes d'atterrissage à vue (VAC) du SIA : data/circuits.json, relevé par tools/vac.py.
// t : tracés à dessiner [altitude en ft ou 0, [x, y]…] ; c : par piste, altitude z, côté (1 à droite, -1 à gauche)
// et, si la carte dessine tout le circuit, angles p [x, y, rayon]. Mètres depuis le terrain, x vers l'est, y vers le sud.
let PUB = {};
export const charge = async () => { try { PUB = await (await fetch('data/circuits.json')).json(); } catch (e) { PUB = {}; } };
export const pose = o => { PUB = o; };
export const traces = id => (PUB[id] ? PUB[id].t : null);
export const publie = (id, nom) => (PUB[id] && PUB[id].c[nom]) || null;
