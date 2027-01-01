// Aide courte : au sol, navigation, approches et pannes, sur l'écran d'accueil et dans le menu de pause.
export const AIDE = {
  sol: ['Au sol', [
    ["Mettre l'avion en route", 'Dans les réglages, choisis « Moteurs coupés » au départ. « Systèmes » montre alors l\'étape suivante : fais-la toi-même, ou touche « Tout faire automatiquement ».'],
    ["Calculateur de vol des Airbus", 'Bouton « MCDU » (A320) ou « FMS » (A350), ou touche son écran dans la cabine. Écris au clavier, puis touche la ligne à remplir. Ligne vide touchée : le calculateur propose une valeur, touche encore pour la valider. PERF : vitesses de décollage, FLEX, minima. F-PLN : touche un point pour le modifier, CLR puis le point pour le retirer.'],
    ["Vitesse gérée des Airbus", 'Dans « Pilote auto », ou en touchant le bouton SPD de la cabine : le calculateur choisit la vitesse, du décollage à l\'approche. Avec une température FLEX entrée, mets la manette entre 80 et 97 % pour décoller à poussée réduite.'],
    ['Partir du poste', 'Position de départ « Au poste ». Avec un avion de ligne, touche « Repoussage » : le tracteur te recule, ne touche ni aux freins ni aux gaz.'],
    ['Voler avec une manette', 'Associe-la en Bluetooth, puis « Pause », « Manette » : sticks reconnus tout seuls, boutons à choisir, joystick à étalonner.'],
    ['Rouler', "Desserre le frein de parc, mets un peu de gaz et suis la ligne verte. Elle devient orange avant une piste : arrête-toi et attends l'accord du contrôle."],
    ['Parler au contrôle', '« Radio » propose les bons messages au bon moment. Dans ses réglages, « Le copilote répond » parle à ta place.'],
    ["Après l'atterrissage", 'Ralentis, sors par la ligne verte, puis suis-la jusqu\'à ta place.']]],
  nav: ['Navigation', [
    ['Voir la route', '« Carte », puis « Plan de vol » : chaque point avec son cap, sa distance, son altitude et son heure. Le trait violet est la trajectoire réelle, virages compris.'],
    ['Changer la route', "Touche un point ou une balise sur la carte pour l'ajouter, le retirer, y aller directement ou y attendre."],
    ['La faire suivre', "« Pilote auto », puis « Route ». « Tout » engage aussi l'altitude et la vitesse."],
    ['Descendre', '« Descente automatique » suit le profil calculé. Le point vert sur la carte montre où la commencer.'],
    ['Voler avec une balise', "En bas du panneau « Pilote auto », règle la route du VOR 1 avec − et +, puis touche « Suivre la radiale du VOR 1 ». « Auto » choisit les balises pour toi."]]],
  app: ['Approches', [
    ['ILS, le plus simple', "Vers 10 à 15 NM de la piste, touche « Pilote auto », puis « Approche ». L'avion capture l'axe, puis le plan de descente."],
    ['Configurer', 'Ralentis tôt, sors les volets un cran après l\'autre, puis le train vers 6 NM. Sois stable à 1 000 ft : bonne vitesse, volets et train sortis.'],
    ['À la main', "Garde l'axe au manche et le plan aux gaz. Les barres des instruments montrent où aller."],
    ['VOR ou NDB', "Dans « Plan de vol », la rubrique « à la main » donne la balise, la route et l'altitude à chaque étape, quand le terrain en a une."],
    ['Remettre les gaz', "Pas stable, ou piste invisible à l'altitude minimale : touche « Remise de gaz », rentre le train, puis refais un tour."]]],
  pan: ['Pannes', [
    ['Déclencher une panne', "« Pause », puis « Choisir une panne ». Avant le vol, la rubrique « Pannes » permet aussi une surprise."],
    ['Piloter d\'abord', "Tiens l'assiette et la vitesse, garde l'axe au palonnier. Rien n'est plus urgent que ça."],
    ['Suivre la procédure', 'Touche le bandeau orange ou rouge : chaque ligne se coche toute seule quand elle est faite.'],
    ['Prévenir', 'Le bouton « Annoncer » envoie MAYDAY ou PAN PAN. Le contrôle te rend prioritaire.'],
    ['Recommencer', '« Pause », puis « Rembobiner » pour revenir juste avant, ou « Tout réparer » pour continuer.']]]
};
export const aide = k => { const c = AIDE[k] ? k : 'sol'; return `<div class="ch aidt">${Object.entries(AIDE).map(([i, [t]]) => `<button data-ai="${i}" class="${i === c ? 'on' : ''}">${t}</button>`).join('')}</div><dl class="aide">${AIDE[c][1].map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>`; };
