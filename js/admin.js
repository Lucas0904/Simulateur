// Page de l'administrateur : demandes reçues, codes par pseudo, accès coupés ou rendus. Les droits sont vérifiés par firestore.rules.
import { CFG } from './acces-config.js';
import { Session, W, norme, souple, joli, nouveauCode } from './acces-api.js';

const R = document.getElementById('adm'), S = new Session('acces-admin'), SITE = new URL('./', location.href).href;
const el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
const b = (t, f, on) => el('button', { type: 'button', textContent: t, className: on ? 'on' : '', onclick: async e => { const x = e.currentTarget; x.disabled = true; try { await f(x); } catch (y) { erreur(y); } x.disabled = false; } });
const quand = t => t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
let msg, D = [], C = [];
const dit = (t, bon) => { msg.textContent = t; msg.className = 'msg' + (bon ? ' bon' : ''); };
function erreur(e) { if (e.code === 401) { S.oublie(); return connexion('Reconnecte-toi.'); } dit(!e.code ? 'Pas de réseau. Rien n\'a changé.' : e.code === 403 ? 'Ce compte n\'est pas administrateur, ou les règles Firebase ne sont pas en place.' : e.code === 429 ? 'Limite gratuite atteinte pour aujourd\'hui.' : 'Erreur du service (' + e.code + '). Réessaie.'); }

function connexion(t = '') {
  R.className = ''; msg = el('p', { className: 'msg' }); msg.setAttribute('role', 'alert');
  const m = el('input', { type: 'email', id: 'adE', autocomplete: 'username' }), p = el('input', { type: 'password', id: 'adP', autocomplete: 'current-password' }), go = el('button', { type: 'submit', className: 'on', textContent: 'Se connecter' });
  R.replaceChildren(el('form', { onsubmit: async e => { e.preventDefault(); go.disabled = true; try { await S.connecte(m.value.trim(), p.value); await page(); } catch (x) { go.disabled = false; dit(!x.code ? 'Pas de réseau.' : /TOO_MANY/.test(x.motif) ? 'Trop d\'essais. Attends quelques minutes.' : x.code === 400 ? 'Adresse ou mot de passe incorrect.' : 'Erreur du service. Réessaie.'); } } }, el('h1', { textContent: 'Administration' }), el('p', { textContent: 'Réservé au créateur du simulateur.' }), el('label', { htmlFor: 'adE', textContent: 'Adresse mail' }), m, el('label', { htmlFor: 'adP', textContent: 'Mot de passe' }), p, msg, go, el('a', { href: './', textContent: 'Retour au simulateur' }))); dit(t);
}

const message = c => `Voici ton accès au Simulateur France.\nAdresse : ${SITE}\nPseudo : ${c.pseudo}\nCode : ${joli(c.id)}\nSur iPad ou iPhone, ajoute d'abord la page à l'écran d'accueil, puis entre le code dans l'appli.`;
async function envoie(c) { const text = message(c); if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } } try { await navigator.clipboard.writeText(text); dit('Message copié. Colle-le dans ta conversation.', 1); } catch (e) { dit(text, 1); } }
async function copie(t, x) { try { await navigator.clipboard.writeText(t); x.textContent = 'Copié'; setTimeout(() => { x.textContent = 'Copier'; }, 1800); } catch (e) { dit('Copie refusée par le navigateur. Garde le doigt sur le code pour le copier.'); } }
async function cree(pseudo, max, demande) {
  pseudo = pseudo.trim().replace(/\s+/g, ' ').normalize('NFC'); if (pseudo.length < 2) return dit('Écris un pseudo d\'au moins deux lettres.');
  if (C.some(c => c.p === norme(pseudo))) return dit(`« ${pseudo} » a déjà un code. Renvoie-le, ou supprime-le d'abord.`);
  const id = nouveauCode(); await S.ecrit([W.cree('codes/' + id, { pseudo, p: norme(pseudo), ok: true, max, app: [] }), ...(demande ? [W.ote('demandes/' + demande)] : [])]); await page(); dit(`Code créé pour ${pseudo} : ${joli(id)}`, 1);
}
const change = async (id, o, t) => { await S.ecrit([W.pose('codes/' + id, o)]); await page(); dit(t, 1); };
const deja = d => C.find(c => souple(c.p) === souple(d.pseudo)), plein = c => c.app.length >= c.max;
async function place(c, demande) { const max = c.app.length + 1 > c.max ? c.app.length + 1 : c.max; await S.ecrit([W.pose('codes/' + c.id, { max }), ...(demande ? [W.ote('demandes/' + demande)] : [])]); await page(); dit(c.ok ? `${c.pseudo} peut entrer sur un appareil de plus, avec le même code : ${joli(c.id)}` : `${c.pseudo} a une place, mais son code est bloqué. Touche Autoriser pour lui ouvrir.`, c.ok); }
const sur = (x, f) => { if (x.dataset.sur) return f(); x.dataset.sur = 1; const t = x.textContent; x.textContent = 'Toucher encore pour confirmer'; setTimeout(() => { delete x.dataset.sur; x.textContent = t; }, 4000); };

async function page() {
  [D, C] = await Promise.all([S.liste('demandes'), S.liste('codes')]); const tri = (x, y) => String(y.t).localeCompare(String(x.t)); D.sort(tri); C.sort(tri); R.className = 'ouvert'; msg = el('p', { className: 'msg' }); msg.setAttribute('role', 'status');
  const n = el('input', { id: 'nvP', maxLength: 24, placeholder: 'Pseudo', autocomplete: 'off' }), m = el('select', { id: 'nvM' }, ...[1, 2, 3, 5].map(i => el('option', { value: i, textContent: i + (i > 1 ? ' appareils' : ' appareil'), selected: i === 3 }))); n.setAttribute('aria-label', 'Pseudo'); m.setAttribute('aria-label', 'Nombre d\'appareils');
  R.replaceChildren(el('div', { className: 'c' }, el('header', {}, el('h1', { textContent: 'Accès au simulateur' }), b('Actualiser', page), b('Se déconnecter', () => { S.oublie(); connexion(); }), b('Jouer', () => { location.href = './'; }, 1)), msg,
    el('h2', { textContent: `Demandes (${D.length})` }), ...(D.length ? D.map(d => el('div', { className: 'l' }, el('div', {}, el('b', { textContent: d.pseudo }), el('small', { textContent: `Reçue le ${quand(d.t)}${deja(d) ? `. A déjà le code ${joli(deja(d).id)}${deja(d).ok ? '' : ', bloqué'}` : ''}` })), el('div', { className: 'r' }, ...(deja(d) ? [b('Ajouter un appareil à son code', () => place(deja(d), d.id), 1)] : [b('Autoriser et créer le code', () => cree(d.pseudo, 3, d.id), 1)]), b('Refuser', async () => { await S.ecrit([W.ote('demandes/' + d.id)]); await page(); })))) : [el('p', { textContent: 'Aucune demande en attente.' })]),
    el('h2', { textContent: 'Nouveau code' }), el('div', { className: 'n' }, n, m, b('Créer le code', () => cree(n.value, +m.value), 1)),
    el('h2', { textContent: `Codes (${C.length})` }), ...(C.length ? C.map(c => el('div', { className: 'l' + (c.ok ? '' : ' off') }, el('div', {}, el('b', { textContent: c.pseudo }), el('small', { textContent: `${c.ok ? 'Autorisé' : 'Bloqué'}. ${c.app.length ? `Utilisé sur ${c.app.length} appareil${c.app.length > 1 ? 's' : ''}, ${c.max} au plus${plein(c) ? '. COMPLET : le prochain appareil sera refusé' : ''}` : 'Pas encore utilisé'}. Créé le ${quand(c.t)}` })), el('div', { className: 'r' }, el('span', { className: 'code', textContent: joli(c.id) }), b('Copier', x => copie(joli(c.id), x))),
      el('div', { className: 'r' }, b('Envoyer', () => envoie(c), 1), c.ok ? b('Bloquer', () => change(c.id, { ok: false }, `${c.pseudo} est bloqué.`)) : b('Autoriser', () => change(c.id, { ok: true }, `${c.pseudo} est de nouveau autorisé.`)), ...(plein(c) ? [b('Ajouter un appareil', () => place(c))] : []), ...(c.app.length ? [b('Libérer les appareils', x => sur(x, () => change(c.id, { app: [] }, `${c.pseudo} doit entrer son code à nouveau.`)))] : []), b('Supprimer', x => sur(x, async () => { await S.ecrit([W.ote('codes/' + c.id)]); await page(); dit(`Le code de ${c.pseudo} est supprimé.`, 1); }))))) : [el('p', { textContent: 'Aucun code pour le moment.' })])));
}
if (!CFG.projet) { R.append(el('p', { textContent: 'Le contrôle d\'accès n\'est pas encore configuré.' })); } else if (S.uid) page().catch(e => { connexion(); erreur(e); }); else connexion();
