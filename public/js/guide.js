// The Paradise — 📖 Le Guide du Paradise
// On cherche ce qu'on veut faire (« changer ma photo », « jouer au casino »…) et le guide explique où aller,
// étape par étape, avec des photos du site. « 👉 Montre-moi » allume le vrai bouton sur l'écran et nous y emmène.
const Guide = (() => {
  const phone = () => matchMedia('(max-width: 760px)').matches;
  const dev = () => (phone() ? 'm' : 'pc');
  const $q = id => document.getElementById(id);

  // ---------- les chemins qui reviennent souvent ----------
  const openMenu = () => { if ($q('userMenu')?.classList.contains('hidden')) toggleUserMenu(); };
  const openExplore = () => { if (!document.querySelector('.bn-sheet[data-kind="explore"]')) document.querySelector('.bnav .bn-btn[aria-label="Explorer"]')?.click(); };
  const openPeople = () => { if (!document.querySelector('.bn-sheet[data-kind="people"]')) document.querySelector('.bnav .bn-btn[aria-label="Connectés et amis"]')?.click(); };
  const openRooms = () => { if (!document.querySelector('.bn-sheet[data-kind="rooms"]')) window.RStories?.open(); };
  const ME = { m: '.bnav .bn-btn[aria-label="Mon profil"]', pc: '#meChip', t: { m: 'Touche ta photo, tout en bas à droite', pc: 'Clique sur ta photo, en haut à droite' } };
  const MEm = { ...ME, only: 'm' };
  const item = (txt, say) => ({ any: ['.user-menu .um-item', txt], open: openMenu, t: say || `Choisis « ${txt}… » dans le menu` });
  const menu = (txt, say, extra) => [ME, item(txt, say), ...(extra ? [extra] : [])];
  const EXPL = { m: '.bnav .bn-btn[aria-label="Explorer"]', only: 'm', t: 'Touche ▶️ en bas de l\'écran : c\'est « Explorer »' };
  const tile = (txt, pcSel, say) => [EXPL, { m: ['.bn-tile', txt], open: openExplore, pc: pcSel, t: say || { m: `Touche « ${txt} »`, pc: `Clique sur ce bouton en haut` } }];
  const PEOPLE = { m: '.bnav .bn-btn[aria-label="Connectés et amis"]', only: 'm', t: 'Touche 👥 en bas : c\'est la Communauté (les connectés et tes amis)' };
  const other = pre => () => `${pre}#userList .list-item:not([data-uid="${state.me?.id}"])`;
  const LIST = { m: other('.bn-pane '), open: openPeople, pc: other(''), t: { m: 'Touche le pseudo de la personne pour ouvrir son profil', pc: 'Dans la liste des connectés à droite, clique sur le pseudo de la personne' } };
  const prof = (txt, say) => [PEOPLE, LIST, { any: ['.modal .btn', txt], t: say }];

  // ---------- tout ce qu'on peut chercher ----------
  // cat : la famille · k : les mots qu'on peut taper (avec les fautes qu'on fait souvent)
  const G = [
    { id: 'photo', cat: 'Mon profil', i: '🖼️', title: 'Changer ma photo de profil', k: 'photo foto pdp avatar image tete visage profil mettre changer modifier pp', steps: menu('Personnaliser mon profil', 'Choisis « ✏️ Personnaliser mon profil »', { t: 'Touche ta photo pour en choisir une nouvelle, puis enregistre ✅', noshot: 1 }) },
    { id: 'profil', cat: 'Mon profil', i: '✏️', title: 'Personnaliser mon profil (bio, couleurs, bannière)', k: 'profil bio description couleur pseudo banniere fond musique personnaliser modifier joli', steps: menu('Personnaliser mon profil', 'Choisis « ✏️ Personnaliser mon profil » : bio, couleurs, bannière, musique…') },
    { id: 'statut', cat: 'Mon profil', i: '🌙', title: 'Me mettre absent ou « ne pas déranger »', k: 'statut absent occupe ne pas deranger dnd dispo disponible en ligne', steps: [ME, { any: '.user-menu .um-status', open: openMenu, t: 'Choisis 🟢 En ligne, 🌙 Absent ou ⛔ Ne pas déranger' }] },
    { id: 'nopm', cat: 'Sécurité', i: '🚫', title: 'Ne plus recevoir de messages privés (No PV)', k: 'no pv mp prive bloquer messages harcele tranquille personne ecrire empecher', steps: [ME, { any: '.user-menu .um-nopm', open: openMenu, t: 'Touche « Activer le No PV » : plus personne ne peut t\'écrire en privé' }] },
    { id: 'mp', cat: 'Discuter', i: '💌', title: 'Envoyer un message privé', k: 'mp pv prive message ecrire parler discuter seul quelqu un envoyer dm', steps: [
      { m: '.bnav .bn-btn[aria-label="Messages"]', only: 'm', t: 'Touche ✈️ en bas : ce sont tes messages privés' },
      { m: '.bn-sheet .bn-stories, .bn-sheet .bn-dms', open: () => { if (!document.querySelector('.bn-sheet[data-kind="msg"]')) document.querySelector('.bnav .bn-btn[aria-label="Messages"]')?.click(); }, pc: other(''), t: { m: 'Touche la photo de quelqu\'un en haut (ou une discussion) pour lui écrire', pc: 'Clique sur un pseudo dans la liste des connectés, puis sur « 💌 Message privé »' } },
      { t: 'Astuce : tu peux aussi toucher le pseudo de quelqu\'un dans un salon. La discussion s\'ouvre en bulle : déplace-la où tu veux, ou glisse-la vers ✕ pour la fermer', noshot: 1 }] },
    { id: 'salon', cat: 'Salons', i: '💬', title: 'Changer de salon', k: 'salon salons changer aller entrer room autre discussion general liste', steps: [{ m: '.rstories .rs-scroll', pc: '#roomList', t: { m: 'En haut du chat, glisse les bulles et touche un salon pour y entrer', pc: 'La liste des salons est à gauche : clique sur un salon' } }] },
    { id: 'tous', cat: 'Salons', i: '🗂️', title: 'Voir tous les salons', k: 'tous salons liste voir chercher trouver officiels membres temporaires', steps: [{ m: '.rstories .rs-all', pc: '#left .side-scroll', t: { m: 'Glisse les bulles jusqu\'au bout et touche « Tout voir »', pc: 'Tous les salons sont dans la colonne de gauche' } }] },
    { id: 'creer', cat: 'Salons', i: '📌', title: 'Créer mon salon', k: 'creer salon mon propre faire nouveau ouvrir', steps: [{ m: '.rstories .rs-all', only: 'm', t: 'Touche « Tout voir » au bout des bulles' }, { m: '.rs-sec:nth-child(2) .rs-h .btn', open: openRooms, pc: '#createRoomBtn', t: 'Touche « ＋ Créer » à côté de 📌 Salons membres', miss: 'Il faut être membre inscrit (et avoir le droit) pour créer un salon' }] },
    { id: 'temp', cat: 'Salons', i: '⏳', title: 'Créer un salon temporaire', k: 'salon temporaire ephemere rapide creer provisoire', steps: [{ m: '.rstories .rs-all', only: 'm', t: 'Touche « Tout voir » au bout des bulles' }, { m: '.rs-sec:nth-child(3) .rs-h .btn', open: openRooms, pc: '#createTempBtn', t: 'Touche « ＋ Créer » à côté de ⏳ Temporaires. Il se ferme tout seul quand il est vide', miss: 'Il faut être membre inscrit pour créer un salon temporaire' }] },
    { id: 'vocal', cat: 'Salons', i: '🎙️', title: 'Parler au micro dans un salon (vocal)', k: 'vocal micro parler voix oral audio salon discuter', steps: [{ any: '#headVoice', t: 'Touche « 🎙️ Vocal » en haut du salon pour parler au micro', miss: 'Ce salon n\'a pas de vocal : essaie un autre salon' }] },
    { id: 'traduire', cat: 'Discuter', i: '🌐', title: 'Traduire les messages dans ma langue', k: 'traduire traduction langue anglais espagnol arabe comprendre traducteur', steps: [{ any: '#headTranslate', t: 'Touche 🌐 en haut du salon et choisis ta langue' }] },
    { id: 'medias', cat: 'Salons', i: '🖼️', title: 'Voir les photos et vidéos d\'un salon', k: 'photos videos medias liens partages galerie images salon', steps: [{ any: '#headMedia', t: 'Touche 🖼️ en haut du salon' }] },
    { id: 'envoiphoto', cat: 'Discuter', i: '📎', title: 'Envoyer une photo', k: 'envoyer photo foto image partager montrer piece jointe', steps: [{ any: '#attachBtn', t: 'Touche 📎 à côté de « Message » et choisis ta photo' }] },
    { id: 'vocalmsg', cat: 'Discuter', i: '🎤', title: 'Envoyer un message vocal', k: 'message vocal audio enregistrer voix micro note', steps: [{ any: '#recBtn', t: 'Touche 🎤 à droite de « Message », parle, puis envoie' }] },
    { id: 'emoji', cat: 'Discuter', i: '😊', title: 'Mettre des émojis', k: 'emoji emojis smiley smiley sourire coeur gif', steps: [{ any: '#emojiBtn', t: 'Touche 😊 à gauche de « Message »' }] },
    { id: 'appel', cat: 'Discuter', i: '📞', title: 'Appeler quelqu\'un (audio ou vidéo) ou lui envoyer un wizz', k: 'appel appeler telephone video visio camera wizz vibrer facetime', steps: [{ m: '.bnav .bn-btn[aria-label="Messages"]', pc: other(''), t: { m: 'Ouvre une discussion privée avec ✈️ en bas', pc: 'Ouvre une discussion privée avec quelqu\'un' } }, { t: 'Dans la discussion, touche 📞 pour appeler, 📹 pour la vidéo ou 📳 pour un wizz', noshot: 1 }] },
    { id: 'amis', cat: 'Amis', i: '➕', title: 'Ajouter quelqu\'un en ami', k: 'ajouter ami amis copain copine pote demande amitie', steps: prof('Ajouter en ami', 'Touche « ➕ Ajouter en ami »') },
    { id: 'mesamis', cat: 'Amis', i: '👥', title: 'Voir mes amis et mes demandes d\'amis', k: 'mes amis liste demandes accepter refuser copains', steps: [PEOPLE, { m: ['.bn-tabs button', 'Amis'], open: openPeople, pc: '#friendList', t: { m: 'Touche l\'onglet « 👥 Amis »', pc: 'Tes amis sont dans la colonne de gauche' } }] },
    { id: 'connectes', cat: 'Amis', i: '🟢', title: 'Voir qui est connecté / chercher un pseudo', k: 'connectes en ligne qui chercher pseudo personne membre trouver utilisateurs', steps: [PEOPLE, { m: '.bn-pane #userSearch', open: openPeople, pc: '#userSearch', t: 'Tape un pseudo ici pour trouver quelqu\'un' }] },
    { id: 'bloquer', cat: 'Sécurité', i: '🚫', title: 'Bloquer quelqu\'un', k: 'bloquer ignorer harcelement harceler harcele embete embeter relou chiant insulte', steps: prof('Bloquer', 'Touche « 🚫 Bloquer » : tu ne verras plus ses messages') },
    { id: 'signaler', cat: 'Sécurité', i: '⚠️', title: 'Signaler quelqu\'un au staff', k: 'signaler plainte probleme staff moderateur insulte harcelement harceler harcele aide', steps: prof('Signaler', 'Touche « ⚠️ Signaler » et explique ce qui s\'est passé') },
    { id: 'staff', cat: 'Sécurité', i: '🛡️', title: 'Voir l\'équipe de modération', k: 'staff modo moderateur admin equipe aide contacter', steps: menu('Équipe de modération', 'Choisis « 🛡️ Équipe de modération »') },
    { id: 'regles', cat: 'Sécurité', i: '📜', title: 'Lire le règlement', k: 'regles reglement interdit droit charte', steps: menu('Le règlement', 'Choisis « 📜 Le règlement »') },
    { id: 'clips', cat: 'Fun', i: '🎬', title: 'Publier un clip (photo ou vidéo) et aimer ceux des autres', k: 'clip clips tiktok video poster publier post aimer like coeur musique fil', steps: [{ m: '.bnav .bn-btn[aria-label="Clips et lives"]', pc: '#clipsBtn', t: { m: 'Touche ▶ au milieu de la barre du bas : ce sont les Clips', pc: 'Clique sur 🎬 en haut' } }, { t: 'Fais défiler vers le haut. Tape deux fois sur un clip pour l\'aimer ❤️, 💬 pour commenter. Le ＋ en bas publie ta photo ou ta vidéo (30 s), avec une musique si tu veux', noshot: 1 }] },
    { id: 'live', cat: 'Fun', i: '🔴', title: 'Faire un live ou regarder un live', k: 'live direct camera filmer regarder tapoter coeurs cadeaux streamer stream', steps: [{ m: '.bnav .bn-btn[aria-label="Clips et lives"]', pc: '#clipsBtn', t: { m: 'Touche ▶ au milieu de la barre du bas', pc: 'Clique sur 🎬 en haut' } }, { t: 'Touche « 🔴 LIVE » en haut à droite pour filmer. Les lives en cours sont en ronds en haut : touche-en un pour regarder, tapote l\'écran pour envoyer des cœurs et 🎁 pour un cadeau', noshot: 1 }] },
    { id: 'jeux', cat: 'Jeux', i: '🎮', title: 'Jouer aux mini-jeux (casino, bowling, quiz…)', k: 'jeux jeu jouer mini casino bowling quiz babyfoot billard poker roulette machine sous', steps: tile('Mini-jeux', '#gamesBtn') },
    { id: 'bingo', cat: 'Jeux', i: '🎱', title: 'Jouer au Bingo et gagner des lots', k: 'bingo loto quine carton plein boules lots gagner cagnotte', steps: [{ any: ['#bgStage .md-ctrl .btn', 'carton'], open: () => { if (state.view?.slug !== 'bingo') joinRoom('bingo'); }, t: 'Te voilà au salon 🎱 Bingo ! Touche ici pour prendre ton carton (le premier est offert). Tes numéros se cochent tout seuls : quine, double quine, puis carton plein avec un 🎁 lot surprise' }] },
    { id: 'flechettes', cat: 'Jeux', i: '🎯', title: 'Jouer aux fléchettes 3D', k: 'flechettes flechette darts cible 501 jeu 3d lancer robot', steps: tile('Mini-jeux', '#gamesBtn').concat([{ any: ['.game-card', 'Fléchettes'], t: 'Choisis « 🎯 Fléchettes 3D ». Vise en glissant le doigt, puis lance d\'un coup sec vers le haut !' }]) },
    { id: 'ville', cat: 'Ville 3D', i: '🏙️', title: 'Aller dans la Ville 3D (voitures, maisons)', k: 'ville 3d ile island balade voiture conduire maison quartier monde explorer', steps: tile('La Ville 3D', '#islandBtn') },
    { id: 'tenue', cat: 'Ville 3D', i: '👗', title: 'Changer la tenue de mon personnage 3D', k: 'tenue vetements habits personnage 3d avatar style magasin', steps: menu('Ma tenue 3D', 'Choisis « 👗 Ma tenue 3D »') },
    { id: 'animal', cat: 'Ville 3D', i: '🐾', title: 'Mon animal de compagnie', k: 'animal chien chat compagnie pet nourrir', steps: menu('Mon animal', 'Choisis « 🐾 Mon animal »') },
    { id: 'pieces', cat: 'Pièces', i: '💰', title: 'Mes pièces et la boutique', k: 'pieces argent coins sous boutique acheter shop monnaie', steps: [{ any: '#coinsBtn', t: 'Touche 💰 en haut : tes pièces et la boutique' }] },
    { id: 'quetes', cat: 'Pièces', i: '🎯', title: 'Gagner des pièces : quêtes et badges', k: 'gagner pieces quetes missions badges succes niveau xp recompense', steps: [MEm, { any: ['.user-menu .um-item', 'Mes quêtes'], open: openMenu, pc: '#questBtn', t: { m: 'Choisis « 🎯 Mes quêtes et mes badges »', pc: 'Clique sur 🎯 en haut' } }] },
    { id: 'avent', cat: 'Pièces', i: '🎄', title: 'Ouvrir le calendrier de l\'Avent', k: 'calendrier avent noel case cadeau decembre', steps: menu('Calendrier de l', 'Choisis « 🎄 Calendrier de l\'Avent »') },
    { id: 'tel', cat: 'Fun', i: '📱', title: 'Mon téléphone (applis, photos, musique)', k: 'telephone portable applis photos musique sms', steps: [{ any: '#phoneBtn', t: 'Touche 📱 en haut' }] },
    { id: 'voyante', cat: 'Fun', i: '🔮', title: 'La Voyante du Paradise', k: 'voyante horoscope avenir destin', steps: menu('La Voyante', 'Choisis « 🔮 La Voyante du Paradise »') },
    { id: 'miss', cat: 'Fun', i: '👑', title: 'Miss & Mister Paradise', k: 'miss mister concours election vote beaute', steps: menu('Miss & Mister', 'Choisis « 👑 Miss & Mister Paradise »') },
    { id: 'pride', cat: 'Fun', i: '🏳️‍🌈', title: 'L\'espace Arc-en-ciel LGBTQ+', k: 'lgbt lgbtq gay lesbienne trans arc en ciel pride fierte', steps: tile('Arc-en-ciel', '#prideBtn') },
    { id: 'neons', cat: 'Réglages', i: '💡', title: 'Mettre des néons sur le site', k: 'neon neons lumiere couleur contour briller', steps: menu('Néons', 'Choisis « 💡 Néons »') },
    { id: 'guirlande', cat: 'Réglages', i: '🎄', title: 'Tout mettre en mode guirlande de Noël', k: 'guirlande noel lumieres decoration messages', steps: menu('Néons', 'Choisis « 💡 Néons »', { t: 'Descends jusqu\'à « 🎄 Mode guirlande de Noël » et allume-le', noshot: 1 }) },
    { id: 'theme', cat: 'Réglages', i: '🎨', title: 'Changer le thème (les couleurs du site)', k: 'theme couleur fond clair sombre noir blanc', steps: [MEm, { any: ['.user-menu .um-item', 'Choisir un thème'], open: openMenu, pc: '.app-header button[title="Thèmes"]', t: { m: 'Choisis « 🎨 Choisir un thème »', pc: 'Clique sur 🎨 en haut' } }] },
    { id: 'son', cat: 'Réglages', i: '🔇', title: 'Couper ou remettre le son', k: 'son couper bruit muet silence notification volume ding', steps: [MEm, { any: ['.user-menu .um-item', 'Son des notifications'], open: openMenu, pc: '#soundBtn', t: { m: 'Touche « Son des notifications »', pc: 'Clique sur 🔊 en haut' } }] },
    { id: 'effets', cat: 'Réglages', i: '✨', title: 'Couper la neige et les effets de fête', k: 'neige effets animations couper lent ram batterie fete', steps: menu('Effets de fête', 'Touche « ✨ Effets de fête » pour les allumer ou les couper') },
    { id: 'fx', cat: 'Réglages', i: '💥', title: 'Les effets d\'écran (verre qui casse, bulles…)', k: 'effets ecran verre casse bulles trainee souris', steps: menu('Effets de l', 'Choisis « 💥 Effets de l\'écran »') },
    { id: 'arrivee', cat: 'Réglages', i: '🔔', title: 'Mon son d\'arrivée (klaxon, fanfare…)', k: 'son arrivee entree klaxon fanfare annonce', steps: menu('Sons d', 'Choisis « 🔔 Sons d\'arrivée »') },
    { id: 'notif', cat: 'Réglages', i: '🔔', title: 'Voir mes notifications', k: 'notifications notif alertes nouveau', steps: [{ any: '#notifBtn', t: 'Touche 🔔 en haut' }] },
    { id: 'a11y', cat: 'Réglages', i: '♿', title: 'Accessibilité : gros texte, lecture à voix haute', k: 'accessibilite gros texte lire voix haute aveugle sourd malvoyant zoom', steps: menu('Accessibilité', 'Choisis « ♿ Accessibilité »') },
    { id: 'histoire', cat: 'Fun', i: '📖', title: 'L\'histoire du Paradise', k: 'histoire jerome createur site paradise', steps: menu('Notre histoire', 'Choisis « 📖 Notre histoire »') },
    { id: 'logout', cat: 'Mon profil', i: '🚪', title: 'Me déconnecter', k: 'deconnecter deconnexion quitter partir sortir logout deco', steps: menu('Se déconnecter', 'Tout en bas du menu : « 🚪 Se déconnecter »') },
  ];
  const CATS = ['Mon profil', 'Discuter', 'Salons', 'Amis', 'Jeux', 'Ville 3D', 'Pièces', 'Fun', 'Réglages', 'Sécurité'];
  const POP = ['photo', 'mp', 'creer', 'amis', 'jeux', 'ville', 'pieces', 'bloquer'];

  // ---------- la recherche (sans accents, avec les fautes courantes) ----------
  const norm = s => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ');
  const STOP = new Set('je j tu il on veux veut voudrais aimerais comment faire fait fais un une le la les l des de d du mon ma mes ton ta tes a au aux est c ce ca sa se son ses que qui quoi pour sur dans en et ou peut peux on me moi m t avec par pas plus y site paradise quelqu qqn veut truc'.split(' '));
  function search(q) {
    const w = norm(q).split(' ').filter(x => x.length > 1 && !STOP.has(x));
    if (!w.length) return [];
    return G.map(g => {
      const T = norm(g.title).split(' '), K = norm(g.k + ' ' + g.cat).split(' ');
      let s = 0;
      for (const x of w) {
        const pre = y => y.length > 2 && !STOP.has(y) && (y.startsWith(x) || (y.length > 3 && x.length - y.length <= 3 && x.startsWith(y)));
        if (T.some(y => y === x)) s += 4; else if (T.some(pre)) s += 3;
        if (K.some(y => y === x)) s += 3; else if (K.some(pre)) s += 2;
      }
      return [g, s];
    }).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  }

  // ---------- la fenêtre du guide ----------
  let wrap = null;
  const stepsFor = g => g.steps.filter(s => !s.only || s.only === dev());
  const say = s => (typeof s.t === 'string' ? s.t : s.t?.[dev()] || s.t?.m || '');
  function close() { if (!wrap) return; const w = wrap; wrap = null; w.classList.remove('in'); setTimeout(() => w.remove(), 200); }
  function open(q = '') {
    BNav?.close?.(); closeUserMenu?.(); closeDrawers?.();
    if (wrap) wrap.remove();
    const box = el('div', { class: 'gd-box' });
    wrap = el('div', { class: 'gd-wrap', onclick: e => { if (e.target === wrap) close(); } }, box);
    document.body.append(wrap); requestAnimationFrame(() => wrap?.classList.add('in'));
    home(box, q);
  }
  function top(box, title, back) {
    return el('div', { class: 'gd-top' }, back ? el('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Retour', onclick: back }, '‹') : null, el('b', {}, title), el('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Fermer', onclick: close }, '✕'));
  }
  function card(g, box, q) {
    return el('button', { type: 'button', class: 'gd-card', onclick: () => detail(box, g, q) }, el('span', { class: 'gd-ci' }, g.i), el('span', { class: 'gd-ct' }, el('b', {}, g.title), el('small', {}, g.cat)), el('span', { class: 'gd-go' }, '›'));
  }
  function home(box, q = '') {
    const input = el('input', { class: 'input gd-q', type: 'search', placeholder: 'Qu\'est-ce que tu veux faire ?', value: q, enterkeyhint: 'search' });
    const res = el('div', { class: 'gd-res' });
    let cat = null;
    const paint = () => {
      const v = input.value.trim();
      if (v) {
        const r = search(v);
        res.replaceChildren(...(r.length ? [el('div', { class: 'gd-h' }, `${r.length} réponse${r.length > 1 ? 's' : ''}`), ...r.slice(0, 12).map(g => card(g, box, v))]
          : [el('div', { class: 'gd-none' }, el('p', {}, '🤔 Je n\'ai rien trouvé pour « ' + v + ' »'), el('p', { class: 'help' }, 'Essaie avec d\'autres mots (ex : « photo », « ami », « jeux », « salon »), ou demande à l\'équipe :'), el('button', { type: 'button', class: 'btn btn-primary', onclick: () => { close(); Team?.open?.(); } }, '🛡️ Demander au staff'))]));
        return;
      }
      const chips = el('div', { class: 'gd-chips' }, ...CATS.map(c => el('button', { type: 'button', class: 'gd-chip' + (cat === c ? ' on' : ''), onclick: () => { cat = cat === c ? null : c; paint(); } }, c)));
      const list = cat ? G.filter(g => g.cat === cat) : POP.map(id => G.find(g => g.id === id));
      res.replaceChildren(chips, el('div', { class: 'gd-h' }, cat ? cat : '⭐ Ce qu\'on cherche le plus'), ...list.map(g => card(g, box, '')),
        cat ? null : el('button', { type: 'button', class: 'gd-all', onclick: () => { cat = CATS[0]; paint(); } }, `Tout voir (${G.length} choses à faire) ›`));
    };
    input.addEventListener('input', paint);
    box.replaceChildren(top(box, '📖 Le Guide du Paradise'),
      el('div', { class: 'gd-hero' }, el('div', { class: 'gd-bot' }, '🧭'), el('p', {}, 'Dis-moi ce que tu veux faire, je te montre où aller !')),
      el('div', { class: 'gd-search' }, input), res);
    paint();
    if (!phone()) setTimeout(() => input.focus(), 50);
  }
  function detail(box, g, q) {
    const st = stepsFor(g);
    const img = (n) => { const i = el('img', { class: 'gd-shot', src: `/img/guide/${g.id}-${n}-${dev()}.webp?v=1`, alt: '', loading: 'lazy' }); i.onerror = () => i.remove(); return i; };
    box.replaceChildren(top(box, g.i + ' ' + g.title, () => home(box, q)),
      el('div', { class: 'gd-steps' }, ...st.map((s, n) => el('div', { class: 'gd-step' }, el('div', { class: 'gd-num' }, n + 1), el('div', { class: 'gd-sb' }, el('p', {}, say(s)), s.noshot ? null : img(n + 1))))),
      el('div', { class: 'gd-foot' }, st.some(s => target(s)) ? el('button', { type: 'button', class: 'btn btn-primary gd-show', onclick: () => { close(); setTimeout(() => tour(st), 250); } }, '👉 Montre-moi en vrai') : null));
    box.scrollTop = 0;
  }

  // ---------- « Montre-moi » : on allume le vrai bouton sur l'écran ----------
  function target(s) { return s[dev()] || s.any || null; }
  function visible(e) { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; const cs = getComputedStyle(e); return cs.visibility !== 'hidden' && cs.display !== 'none'; }
  function find(d) {
    if (typeof d === 'function') d = d();
    if (!d) return null;
    const [sel, txt] = Array.isArray(d) ? d : [d];
    const t = txt && norm(txt).trim();
    return [...document.querySelectorAll(sel)].find(e => visible(e) && (!t || norm(e.textContent).includes(t))) || null;
  }
  let T = null;
  function endTour() { if (!T) return; cancelAnimationFrame(T.raf); document.removeEventListener('click', T.onClick, true); T.hole.remove(); T.tip.remove(); T = null; }
  function tour(steps, i = 0) {
    endTour();
    const s = steps[i]; if (!s) return;
    const last = i === steps.length - 1;
    try { if (phone() || (s.any && !s.pc)) s.open?.(); } catch (e) {}
    const hole = el('div', { class: 'gd-hole' }, el('span', { class: 'gd-finger' }, '👆'));
    const next = () => { const k = i + 1; endTour(); if (k < steps.length) setTimeout(() => tour(steps, k), 380); };
    const tip = el('div', { class: 'gd-tip', onclick: e => e.stopPropagation() },
      el('div', { class: 'gd-tip-h' }, el('small', {}, `Étape ${i + 1} / ${steps.length}`), el('button', { type: 'button', class: 'gd-x', 'aria-label': 'Arrêter', onclick: endTour }, '✕')),
      el('p', {}, say(s)),
      el('div', { class: 'gd-tip-b' }, el('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: next }, last ? 'C\'est bon ✓' : 'Suivant ›')));
    document.body.append(hole, tip);
    T = { hole, tip, el: null, raf: 0, t0: Date.now() };
    T.onClick = e => { if (T?.el && T.el.contains(e.target)) setTimeout(next, 60); };
    document.addEventListener('click', T.onClick, true);
    let scrolled = false;
    const place = () => {
      if (!T) return;
      const want = target(s);
      if (!T.el || !T.el.isConnected || !visible(T.el)) T.el = find(want);
      const e = T.el;
      if (e && !scrolled) { scrolled = true; e.scrollIntoView({ block: 'center', inline: 'center' }); }
      if (e) {
        const r = e.getBoundingClientRect(), p = 6;
        Object.assign(hole.style, { display: '', left: r.left - p + 'px', top: r.top - p + 'px', width: r.width + p * 2 + 'px', height: r.height + p * 2 + 'px' });
        hole.classList.toggle('low', r.top > innerHeight * 0.55);
        const tw = Math.min(320, innerWidth - 24), below = r.bottom + 14 + 150 < innerHeight || r.top < 170;
        tip.style.width = tw + 'px';
        tip.style.left = Math.max(12, Math.min(innerWidth - tw - 12, r.left + r.width / 2 - tw / 2)) + 'px';
        tip.style.top = below ? Math.min(innerHeight - 160, r.bottom + 18) + 'px' : '';
        tip.style.bottom = below ? '' : Math.min(innerHeight - 120, innerHeight - r.top + 18) + 'px';
        tip.classList.remove('lost');
      } else {
        hole.style.display = 'none';
        Object.assign(tip.style, { width: Math.min(320, innerWidth - 24) + 'px', left: '50%', top: '40%', bottom: '', transform: 'translateX(-50%)' });
        if (Date.now() - T.t0 > 1500 && !tip.classList.contains('lost')) {
          tip.classList.add('lost');
          if (want) tip.querySelector('p').textContent = say(s) + (s.miss ? ' — ' + s.miss : ' (je ne vois pas ce bouton sur ton écran pour l\'instant)');
        }
      }
      if (e) tip.style.transform = '';
      T.raf = requestAnimationFrame(place);
    };
    place();
  }

  return { open, close, search, tour, all: G, stepsFor, find, target, phone };
})();
window.Guide = Guide;
