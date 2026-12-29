// Porte d'entrée : le simulateur n'est chargé qu'avec un code valable, lié à un pseudo, donné par l'administrateur.
import { CFG } from './acces-config.js';
import { Session, W, norme, propre, joli } from './acces-api.js';

const JOURS = 7, $ = i => document.getElementById(i); // sans réseau, l'accès reste ouvert sept jours après la dernière vérification
const moi = new Session('acces-moi'), adm = new Session('acces-admin');
const garde = { get v() { try { return JSON.parse(localStorage.getItem('acces-code')); } catch (e) { return null; } }, set v(x) { x ? localStorage.setItem('acces-code', JSON.stringify(x)) : localStorage.removeItem('acces-code'); } };
let lance = false;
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
  const g = garde.v || {}, app = document.documentElement.classList.contains('app'), ios = /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  p.innerHTML = `<form><h1>Simulateur France</h1><p>L'accès est sur invitation. Entre ton pseudo et le code que tu as reçu.</p>${ios && !app ? "<p class=\"info\">Installe d'abord l'appli : touche Partager, puis « Sur l'écran d'accueil ». Ouvre-la, et entre ton code dedans.</p>" : ''}
    <label for="acP">Pseudo</label><input id="acP" maxlength="24" autocomplete="nickname" autocapitalize="off" spellcheck="false">
    <label for="acC">Code</label><input id="acC" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX">
    <p id="acM" role="alert"></p><button id="acE" class="on" type="submit">Entrer</button><button id="acD" type="button">Je n'ai pas de code : envoyer une demande</button><a href="admin.html">Administration</a></form>`;
  $('acP').value = g.p || ''; $('acC').value = g.c ? joli(g.c) : '';
  const dit = (t, bon) => { $('acM').textContent = t; $('acM').className = bon ? 'bon' : ''; }, occupe = v => { $('acE').disabled = $('acD').disabled = v; }; dit(TXT[etat] || '');
  const pseudo = () => { const v = $('acP').value.trim().replace(/\s+/g, ' ').normalize('NFC'); if (v.length < 2) { dit('Écris ton pseudo, avec au moins deux lettres.'); $('acP').focus(); return null; } return v; };
  const panne = e => !e.code ? TXT.reseau : e.code === 429 || e.code >= 500 || /TOO_MANY/.test(e.motif) ? 'Le service est occupé. Réessaie dans quelques minutes.' : '';
  // un compte anonyme effacé côté serveur est recréé une fois
  const avec = async f => { try { await moi.anonyme(); return await f(); } catch (e) { if (e.code !== 401) throw e; moi.oublie(); await moi.anonyme(); return f(); } };
  p.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const v = pseudo(), c = propre($('acC').value); if (!v) return; if (c.length !== 8) return dit('Le code compte huit lettres ou chiffres.');
    occupe(true); dit('Vérification…', 1);
    try { await avec(() => moi.ecrit([W.pose('codes/' + c, { p: norme(v) }, [{ fieldPath: 'app', appendMissingElements: { values: [{ stringValue: moi.uid }] } }])])); garde.v = { c, p: v, vu: Date.now() }; joue(); }
    catch (x) { dit(panne(x) || "Entrée refusée. Vérifie le pseudo et le code. Ce code a peut-être aussi été désactivé, ou déjà utilisé sur trop d'appareils."); occupe(false); }
  };
  $('acD').onclick = async () => {
    const v = pseudo(); if (!v) return; occupe(true); dit('Envoi…', 1);
    try { await avec(() => moi.ecrit([W.pose('demandes/' + moi.uid, { pseudo: v }, [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }])])); dit("Demande envoyée. Quand elle sera acceptée, tu recevras un code à entrer ici.", 1); }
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
