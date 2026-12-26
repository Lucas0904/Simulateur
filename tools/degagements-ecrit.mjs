// Rassemble les sorties de BRUT=1 tools/degagements.mjs en data/degagements.json : node tools/degagements-ecrit.mjs <dossier de degagements.py> <sorties...>
// AJOUT=1 : complète le fichier existant (après une passe sans BRUT, tant qu'il reste des contacts).
// Pour chaque terrain : n nombre de noeuds (contrôle), v voies proches d'un bâtiment (noeud, noeud, dégagement en dm), p avions écartés par poste, avec « :piste » si une seule piste pose problème, « :> » si c'est à l'arrivée.
import fs from 'fs';
const [dir, ...S] = process.argv.slice(2), AJ = !!process.env.AJOUT, old = AJ ? JSON.parse(fs.readFileSync('data/degagements.json')) : {}, R = {}, out = {}; for (const f of S) Object.assign(R, JSON.parse(fs.readFileSync(f, 'utf8').trim().split('\n').pop()).res);
for (const f of fs.readdirSync(dir).sort()) { const id = f.slice(0, -5), { n, v } = JSON.parse(fs.readFileSync(`${dir}/${f}`)), p = AJ && old[id] ? old[id].p : {}; for (const [k, e] of Object.entries(R[id] || {})) p[e[4]] = ((p[e[4]] || '') + ' ' + (e[6] ? k.split(' ')[0].replace('>', ':>') : e[5].map(r => k.split(' ')[0] + ':' + r).join(' '))).trim(); if (v.length || Object.keys(p).length) out[id] = { n, v, p }; }
fs.writeFileSync('data/degagements.json', JSON.stringify(out)); console.log(Object.keys(out).length, 'terrains', fs.statSync('data/degagements.json').size, 'octets');
