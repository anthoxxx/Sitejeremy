// The Paradise — 👀 la démo : un faux chat qui vit tout seul (personnes et messages d'exemple, rien n'est envoyé)
// et une visite avec de vraies images du site, en version ordinateur ou téléphone selon l'écran.
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const PEOPLE = {
    Lina: ['#ff6fb5', 'f', 27, 'Lyon'], Maxime: ['#4da3ff', 'h', 31, 'Marseille'], Sofiane: ['#38d39f', 'h', 24, 'Lille'], Emma: ['#c38bff', 'f', 22, 'Nantes'],
    Karim: ['#ffb03a', 'h', 35, 'Toulouse'], Chloé: ['#ff5a5a', 'f', 29, 'Bordeaux'], Nico: ['#5ad1ff', 'h', 40, 'Rennes'], Sarah: ['#ffd76a', 'f', 33, 'Nice'],
    Soldat76: ['#33d6a6', 'x', 0, ''],
  };
  const ROOMS = [
    { slug: 'general', i: '✨', name: 'Général', desc: 'Le salon principal, pour discuter de tout', color: '#ff4f9a', lines: [
      ['Lina', 'Coucou tout le monde ! ☀️'], ['Maxime', 'Salut Lina ! Bien dormi ? 😄'], ['Sofiane', 'Quelqu\'un pour une partie de fléchettes tout à l\'heure ? 🎯'],
      ['Emma', 'Moi ! Je vais te battre 😏'], ['Karim', 'Bienvenue aux nouveaux ! Faites un tour dans la Ville 🏙️'], ['Chloé', 'J\'écoute de la musique dans « Mon écran » en discutant, trop bien 🎶'],
      ['Sarah', 'Je viens de m\'inscrire, c\'est super joli ici 😍'], ['Lina', 'Bienvenue Sarah 💜 le bouton ❓ explique tout'], ['Nico', 'Bingo ce soir à 21 h, il y a des lots à gagner 🎱🎁'],
      ['Sarah', 'Merci ! Je viendrai pour le bingo 🥰'], ['Maxime', 'Qui a vu le feu d\'artifice d\'hier ? 🎆'], ['Emma', 'Magnifique 😍'] ] },
    { slug: 'musique', i: '🎵', name: 'Musique', desc: 'Partage tes sons, le salon écoute', color: '#ffb03a', lines: [
      ['Chloé', 'Un bon son pour bien commencer la journée ? 🎵'], ['Nico', '« Celebration » de Kool & the Gang, obligé 🕺'], ['Soldat76', '🎧 Lina a mis « Voyage Voyage » — Desireless'],
      ['Lina', 'Celle-là je l\'adore 😍'], ['Karim', 'Après, je mets du zouk 🌴'], ['Emma', 'Vas-y Karim 💃'] ] },
    { slug: 'gaming', i: '🎮', name: 'Jeux vidéo', desc: 'Parties, astuces et défis', color: '#38d39f', lines: [
      ['Sofiane', 'GG Emma pour les fléchettes 🎯 revanche demain'], ['Emma', 'Quand tu veux 😎'], ['Maxime', 'Quelqu\'un pour le bowling dans la Ville ? 🎳'],
      ['Sofiane', 'Go ! J\'arrive'], ['Nico', 'Record au Serpent : 84 points 🐍'] ] },
    { slug: 'rencontres', i: '💞', name: 'Rencontres', desc: 'Faire de nouvelles connaissances', color: '#c38bff', lines: [
      ['Sarah', 'Hello ! Quelqu\'un de Nice ici ? 🌊'], ['Karim', 'Pas loin, Toulouse 😄'], ['Chloé', 'Bienvenue Sarah ! Ici tout le monde est gentil 💜'],
      ['Sarah', 'Merci Chloé 🥰'] ] },
  ];
  let cur = ROOMS[0], step = {}, timer = null, tyTimer = null;
  const time = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  function roomsList() {
    const box = document.querySelector('.dm-rooms');
    box.innerHTML = '<b>💬 Salons</b>';
    for (const r of ROOMS) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'dm-room' + (r === cur ? ' on' : '');
      b.style.setProperty('--c', r.color);
      b.innerHTML = `<i>${r.i}</i><span>${esc(r.name)}</span>`;
      b.onclick = () => { if (r !== cur) { cur = r; open(); } };
      box.append(b);
    }
    const more = document.createElement('button'); more.type = 'button'; more.className = 'dm-room more'; more.dataset.lock = '1'; more.innerHTML = '<i>➕</i><span>+20 salons</span>';
    box.append(more);
  }
  function msg(who, text, anim) {
    const [color, g] = PEOPLE[who] || ['#aaa', 'x'];
    const d = document.createElement('div'); d.className = 'dm-msg' + (who === 'Soldat76' ? ' bot' : '') + (anim ? ' new' : '');
    d.style.setProperty('--c', color);
    d.innerHTML = `<span class="dm-av" data-lock="1">${who === 'Soldat76' ? '🤖' : esc(who[0])}</span><div><div class="dm-meta"><b data-lock="1">${esc(who)}</b>${g === 'f' ? '💗' : g === 'h' ? '💙' : ''} <small>${time()}</small></div><p>${esc(text)}</p></div>`;
    const box = $('dmMsgs'); box.append(d);
    while (box.children.length > 30) box.firstChild.remove();
    box.scrollTop = box.scrollHeight;
  }
  function open() {
    clearTimeout(timer); clearTimeout(tyTimer); $('dmTyping').textContent = '';
    roomsList();
    $('dmRoomName').textContent = cur.i + ' ' + cur.name; $('dmRoomDesc').textContent = cur.desc;
    document.querySelector('.dm-head').style.setProperty('--c', cur.color);
    $('dmMsgs').replaceChildren();
    const n = step[cur.slug] ?? Math.min(5, cur.lines.length - 1);
    for (let k = Math.max(0, n - 5); k < n; k++) msg(...cur.lines[k % cur.lines.length]);
    step[cur.slug] = n;
    next();
  }
  // un nouveau message toutes les quelques secondes, avec « … est en train d'écrire »
  function next() {
    const k = step[cur.slug] % cur.lines.length, [who, text] = cur.lines[k];
    timer = setTimeout(() => {
      if (who !== 'Soldat76') $('dmTyping').textContent = `✍️ ${who} est en train d'écrire…`;
      tyTimer = setTimeout(() => { $('dmTyping').textContent = ''; msg(who, text, true); step[cur.slug]++; next(); }, 1400);
    }, 1800 + Math.random() * 2200);
  }
  function users() {
    $('dmUsers').innerHTML = Object.entries(PEOPLE).filter(([n]) => n !== 'Soldat76').map(([n, [c, g, a, city]]) =>
      `<button type="button" class="dm-user" data-lock="1" style="--c:${c}"><span class="dm-av">${esc(n[0])}</span><span><b>${esc(n)}</b><small>${a} ans · ${esc(city)}</small></span></button>`).join('');
  }

  // ---------- 📸 la visite ----------
  const TOUR = [
    ['chat', '💬 Le chat', 'Discute en direct avec tout le monde dans les salons, avec des émojis, des photos et des messages vocaux.'],
    ['salons', '🌌 Les salons', 'Chaque salon a son univers : musique, jeux vidéo, rencontres, 40 ans et +, karaoké, TV…'],
    ['mp', '💌 Messages privés', 'Écris en privé à quelqu\'un, et appelle-le en audio ou en vidéo.'],
    ['profil', '👤 Les profils', 'Chacun a son profil : âge, ville, succès, niveau… et tu peux ajouter des amis.'],
    ['jeux', '🎮 Les mini-jeux', 'Serpent, Démineur, Memory, Quiz, Bowling, Billard, Fléchettes 3D… seul ou à deux, avec des classements.'],
    ['tel', '📱 Ton téléphone', 'Un vrai petit téléphone dans le site : photos, messages, appels, applis.'],
    ['ville', '🏙️ La Ville 3D (sur ordinateur)', 'Crée ton personnage, habille-le et promène-toi dans la Ville : maison, casino, bowling, plage…', true],
  ];
  let t = 0, auto = null;
  function tabs() {
    const box = document.querySelector('.dm-tabs');
    box.replaceChildren(...TOUR.map(([id, label], k) => { const b = document.createElement('button'); b.type = 'button'; b.role = 'tab'; b.textContent = label; b.onclick = () => { show(k); stopAuto(); }; return b; }));
  }
  function show(k) {
    t = (k + TOUR.length) % TOUR.length;
    const [id, label, cap, pcOnly] = TOUR[t];
    $('dmShotImg').src = `/img/demo/${id}-pc.webp`;
    $('dmShotImg').alt = label;
    const m = $('dmShotM'); if (pcOnly) m.removeAttribute('srcset'); else m.srcset = `/img/demo/${id}-m.webp`;
    document.querySelector('.dm-shot').classList.toggle('pc-only', !!pcOnly);
    $('dmCap').innerHTML = `<b>${esc(label)}</b><span>${esc(cap)}</span>`;
    document.querySelectorAll('.dm-tabs button').forEach((b, i) => { b.classList.toggle('on', i === t); b.setAttribute('aria-selected', i === t); if (i === t) { const box = b.parentNode; box.scrollTo({ left: b.offsetLeft - (box.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); } }); // (seulement la barre des onglets, pas la page)
    TOUR.forEach(([id2], i) => { if (i === t + 1) { const im = new Image(); im.src = `/img/demo/${id2}-${innerWidth <= 700 && !TOUR[i][3] ? 'm' : 'pc'}.webp`; } });
  }
  const stopAuto = () => { clearInterval(auto); auto = null; };
  document.querySelector('.dm-arrow.prev').onclick = () => { show(t - 1); stopAuto(); };
  document.querySelector('.dm-arrow.next').onclick = () => { show(t + 1); stopAuto(); };
  let sx = null; const stage = document.querySelector('.dm-shot');
  stage.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) { show(t + (dx < 0 ? 1 : -1)); stopAuto(); } sx = null; });

  // 🔒 tout ce qui demande un compte ouvre la petite fenêtre « C'est une démo »
  const lock = $('dmLock');
  document.addEventListener('click', e => { if (e.target.closest('[data-lock]')) { lock.classList.remove('hidden'); $('dmLockClose').focus(); } });
  $('dmLockClose').onclick = () => lock.classList.add('hidden');
  lock.addEventListener('click', e => { if (e.target === lock) lock.classList.add('hidden'); });
  addEventListener('keydown', e => { if (e.key === 'Escape') lock.classList.add('hidden'); });

  users(); open(); tabs(); show(0);
  auto = setInterval(() => show(t + 1), 7000);
})();
