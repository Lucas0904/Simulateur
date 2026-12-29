// Porte d'entrée : le simulateur n'est chargé qu'avec un code valable, lié à un pseudo, donné par l'administrateur.
import { CFG } from './acces-config.js';
import { Session, W, ABC, norme, souple, propre, joli, voisins } from './acces-api.js';

const JOURS = 7, $ = i => document.getElementById(i); // sans réseau, l'accès reste ouvert sept jours après la dernière vérification
const moi = new Session('acces-moi'), adm = new Session('acces-admin');
const garde = { get v() { try { return JSON.parse(localStorage.getItem('acces-code')); } catch (e) { return null; } }, set v(x) { x ? localStorage.setItem('acces-code', JSON.stringify(x)) : localStorage.removeItem('acces-code'); } };
let lance = false, sansInstall = false;
const joue = () => { if (lance) return; lance = true; const p = $('porte'); if (p) p.remove(); $('load').classList.remove('off'); import('./main.js'); };

// oui, non (motif), ou réseau
async function verifie() {
  if (adm.uid) try { await adm.lire('admin/test').catch(e => { if (e.code !== 404) throw e; }); return 'oui'; } catch (e) { if (!e.code || e.code === 429 || e.code >= 500) return 'reseau'; }
  const g = garde.v; if (!g || !moi.uid) return 'vide';
  try { const d = await moi.lire('codes/' + g.c); if (!d.ok) return 'coupe'; garde.v = { ...g, vu: Date.now() }; return 'oui'; }
  catch (e) { return !e.code || e.code === 429 || e.code >= 500 ? 'reseau' : 'perdu'; }
}
const TXT = { coupe: "Ton accès a été désactivé. Demande à la personne qui t'a donné ton code.", perdu: "Ton code n'est plus valable sur cet appareil. Demande un nouveau code.", reseau: 'Impossible de vérifier ton code. Vérifie ta connexion, puis réessaie.', vide: '' };

function porte(etat) {
  if (lance) { location.reload(); return; } // accès coupé pendant une partie
  let p = $('porte'); if (!p) { p = document.createElement('main'); p.id = 'porte'; document.body.append(p); }
  $('load').classList.add('off');
  const g = garde.v || {}, app = document.documentElement.classList.contains('app'), ios = /iPhone|iPad/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  // sur iPhone et iPad, chaque navigateur garde son propre accès : entrer le code avant l'installation userait une place pour rien
  if (ios && !app && !sansInstall && !g.c) {
    p.innerHTML = `<form><h1>Simulateur France</h1><p>Installe d'abord l'appli. Tu entreras ton code dedans.</p><p class="info">1. Ouvre cette page dans Safari, pas dans une messagerie.<br>2. Touche Partager, puis « Sur l'écran d'accueil ».<br>3. Ouvre « Simu France » depuis l'écran d'accueil.</p><button id="acN" type="button">Continuer sans installer</button><a href="admin.html">Administration</a></form>`;
    $('acN').onclick = () => { sansInstall = true; porte(etat); }; return;
  }
  p.innerHTML = `<form><h1>Simulateur France</h1><p>L'accès est sur invitation. Entre ton pseudo et le code que tu as reçu.</p>
    <label for="acP">Pseudo</label><input id="acP" maxlength="24" autocomplete="nickname" autocapitalize="off" spellcheck="false">
    <label for="acC">Code</label><input id="acC" maxlength="600" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX">
    <p id="acM" role="alert"></p><button id="acE" class="on" type="submit">Entrer</button><button id="acD" type="button">Pas de code, ou code refusé : envoyer une demande</button><a href="admin.html">Administration</a></form>`;
  $('acP').value = g.p || ''; $('acC').value = g.c ? joli(g.c) : '';
  const dit = (t, bon) => { $('acM').textContent = t; $('acM').className = bon ? 'bon' : ''; }, occupe = v => { $('acE').disabled = $('acD').disabled = v; }; dit(TXT[etat] || '');
  // tout le message reçu collé dans une case : on y prend le pseudo et le code (Safari retire les retours à la ligne)
  for (const i of ['acP', 'acC']) { if (i === 'acP') $(i).maxLength = 600; $(i).oninput = () => { const t = $(i).value, m = /Pseudo\s*:\s*(.*?)\s*Code\s*:(.*)/is.exec(t), c = m ? m[2] : i === 'acC' && /code\s*:?(.*)/is.exec(t)?.[1]; if (!c) return; const k = propre(c).slice(0, 8); if (k.length < 8) return; if (m) $('acP').value = m[1]; $('acC').value = joli(k); }; }
  const pseudo = () => { const v = $('acP').value.trim().replace(/\s+/g, ' ').normalize('NFC'); if (v.length > 24) { dit('Le pseudo compte 24 lettres au plus.'); return null; } if (v.length < 2) { dit('Écris ton pseudo, avec au moins deux lettres.'); $('acP').focus(); return null; } return v; };
  const panne = e => !e.code ? TXT.reseau : e.code === 429 || e.code >= 500 || /TOO_MANY/.test(e.motif) ? 'Le service est occupé. Réessaie dans quelques minutes.' : '';
  // un compte anonyme effacé côté serveur est recréé une fois
  const avec = async f => { try { await moi.anonyme(); return await f(); } catch (e) { if (e.code !== 401) throw e; moi.oublie(); await moi.anonyme(); return f(); } };
  p.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const v = pseudo(); let c = propre($('acC').value); if (!v) return; if (c.length !== 8) return dit(`Le code compte huit lettres ou chiffres, tu en as écrit ${c.length}.`); const faux = [...c].find(x => !ABC.includes(x)); if (faux) return dit(`Vérifie le caractère « ${faux} » : un code ne contient jamais O, I, L, 0 ni 1.`);
    occupe(true); dit('Vérification…', 1);
    const app = [{ fieldPath: 'app', appendMissingElements: { values: [{ stringValue: '' }] } }], lie = o => avec(() => { app[0].appendMissingElements.values[0].stringValue = moi.uid; return moi.ecrit([W.pose('codes/' + c, o, app)]); });
    try {
      let nom = v; try { await lie({ p: norme(v) }); } catch (x) {
        if (x.code !== 403) throw x; const saisi = c; let trouve = false;
        for (const k of voisins(c)) try { c = k; await lie({ p: norme(v) }); trouve = true; break; } catch (y) { if (y.code !== 403) throw y; } // un 8 lu pour un 3 : accepté seulement si le pseudo est exact
        if (!trouve) { c = saisi; await lie({}); } // code juste : seul le pseudo diffère. On tolère accents, espaces et ponctuation, rien d'autre
        nom = (await moi.lire('codes/' + c)).pseudo; if (souple(nom) !== souple(v)) { occupe(false); return dit('Ton code est bon, mais il a été créé pour un autre pseudo. Écris le pseudo exactement comme dans le message reçu.'); }
      }
      garde.v = { c, p: nom, vu: Date.now() }; joue();
    } catch (x) { dit(panne(x) || (x.code === 403 ? `Le code ${joli(c)} n'est pas accepté : il est mal recopié, bloqué, supprimé, ou déjà utilisé sur trop d'appareils. Recopie-le depuis le message reçu. Si c'est le bon, touche « envoyer une demande » : on pourra te redonner une place.` : `Le service a répondu une erreur (${x.code} ${String(x.motif).slice(0, 60)}). Envoie une capture de cet écran.`)); occupe(false); }
  };
  $('acD').onclick = async () => {
    const v = pseudo(); if (!v) return; occupe(true); dit('Envoi…', 1);
    try { await avec(() => moi.ecrit([W.pose('demandes/' + moi.uid, { pseudo: v }, [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }])])); dit("Demande envoyée. Quand elle sera acceptée, entre ici le code que tu as, ou celui que tu vas recevoir.", 1); }
    catch (x) { dit(panne(x) || "La demande n'est pas partie. Réessaie."); }
    occupe(false);
  };
}

async function entre() {
  const e = await verifie(), g = garde.v;
  if (e === 'oui' || e === 'reseau' && (adm.uid || g && Math.abs(Date.now() - g.vu) < JOURS * 864e5)) return joue();
  porte(e);
}
if (!CFG.actif || location.protocol !== 'https:' && !CFG.emu) joue();
else { entre(); setInterval(() => { if (lance && !document.hidden) verifie().then(e => { if (e === 'coupe' || e === 'perdu') porte(e); }); }, 6e5); }
