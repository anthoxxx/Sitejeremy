// The Paradise — 📱 La barre du bas façon Instagram (sur téléphone)
// 🏠 Accueil (les salons) · ▶️ Explorer (la Ville, les jeux, la boutique…) · ✈️ Messages (mes discussions privées)
// · 🔍 Rechercher (les membres) · ma photo (mon profil et mon menu)
const BNav = (() => {
  const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', 26); s.setAttribute('height', 26); s.setAttribute('aria-hidden', 'true'); s.innerHTML = d; return s; };
  const SW = 'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const IC = {
    home: [`<path d="M3.5 10.5L12 3.5l8.5 7V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1z" fill="none" ${SW}/>`, `<path d="M3.5 10.5L12 3.5l8.5 7V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1z" fill="currentColor" ${SW}/>`],
    explore: [`<rect x="3" y="3" width="18" height="18" rx="5" fill="none" ${SW}/><path d="M10 8.6v6.8l5.6-3.4z" fill="none" ${SW}/>`, `<rect x="3" y="3" width="18" height="18" rx="5" fill="currentColor" ${SW}/><path d="M10 8.6v6.8l5.6-3.4z" fill="var(--bn-bg)" stroke="var(--bn-bg)" stroke-width="2" stroke-linejoin="round"/>`],
    msg: [`<path d="M21.5 3L10 14.2M21.5 3l-6.8 18-4.7-6.8L3 9.6z" fill="none" ${SW}/>`, `<path d="M21.5 3l-6.8 18-4.7-6.8L3 9.6z" fill="currentColor" ${SW}/><path d="M21.5 3L10 14.2" stroke="var(--bn-bg)" stroke-width="2" stroke-linecap="round"/>`],
    people: [`<circle cx="9" cy="8" r="3.6" fill="none" ${SW}/><path d="M2.5 20c.8-3.6 3.4-5.6 6.5-5.6s5.7 2 6.5 5.6" fill="none" ${SW}/><path d="M15.5 4.8a3.4 3.4 0 0 1 0 6.6M17.6 14.6c2 .6 3.4 2.4 3.9 5.4" fill="none" ${SW}/>`, `<circle cx="9" cy="8" r="3.6" fill="currentColor" ${SW}/><path d="M2.5 20c.8-3.6 3.4-5.6 6.5-5.6s5.7 2 6.5 5.6z" fill="currentColor" ${SW}/><path d="M15.5 4.8a3.4 3.4 0 0 1 0 6.6M17.6 14.6c2 .6 3.4 2.4 3.9 5.4" fill="none" ${SW}/>`],
    admin: [`<path d="M12 2.8l7.5 3v5.6c0 4.6-3.1 8.4-7.5 9.8-4.4-1.4-7.5-5.2-7.5-9.8V5.8z" fill="none" ${SW}/><path d="M9 12l2.2 2.2L15.5 10" fill="none" ${SW}/>`, `<path d="M12 2.8l7.5 3v5.6c0 4.6-3.1 8.4-7.5 9.8-4.4-1.4-7.5-5.2-7.5-9.8V5.8z" fill="currentColor" ${SW}/><path d="M9 12l2.2 2.2L15.5 10" fill="none" stroke="var(--bn-bg)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`],
    search: [`<circle cx="10.5" cy="10.5" r="6.5" fill="none" ${SW}/><path d="M15.5 15.5L21 21" ${SW}/>`, `<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="3"/><path d="M15.5 15.5L21 21" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`],
  };
  let bar = null, cur = 'home', sheet = null;
  const btns = {};
  const phone = () => matchMedia('(max-width: 760px)').matches;

  function set(k) { cur = k; for (const [n, b] of Object.entries(btns)) { b.classList.toggle('on', n === k); if (IC[n]) b.querySelector('.bn-ic').replaceChildren(svg(IC[n][n === k ? 1 : 0])); } }
  function closeSheet() { if (!sheet) return; putBack(); const s = sheet; sheet = null; s.classList.remove('in'); setTimeout(() => s.remove(), 220); set('home'); }
  function openSheet(kind, title, body) {
    if (kind !== 'rooms') window.Clips?.close();
    if (sheet) { const same = sheet.dataset.kind === kind; closeSheet(); if (same) return; }
    closeDrawers?.(); closeUserMenu?.();
    sheet = el('div', { class: 'bn-sheet', 'data-kind': kind, role: 'dialog', 'aria-label': title }, el('div', { class: 'bn-sheet-top' }, el('b', {}, title), el('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Fermer', onclick: closeSheet }, '✕')), body);
    document.body.append(sheet); requestAnimationFrame(() => sheet?.classList.add('in')); set(kind);
  }

  // ✈️ mes discussions, comme les messages d'Instagram
  function dmList() {
    const q = el('input', { class: 'input bn-q', type: 'search', placeholder: 'Rechercher une discussion…' });
    const list = el('div', { class: 'bn-dms' });
    const draw = () => {
      const f = q.value.trim().toLowerCase(), online = new Set(state.online.map(u => u.id));
      const convs = [...state.convs.values()].filter(c => !state.blocked.has(c.user.id) && (!f || c.user.username.toLowerCase().includes(f)));
      // en haut : les personnes en ligne, en ronds (comme les stories)
      const ons = state.online.filter(u => u.id !== state.me.id && !state.blocked.has(u.id) && (!f || u.username.toLowerCase().includes(f))).slice(0, 20);
      list.replaceChildren(
        ons.length ? el('div', { class: 'bn-stories' }, ...ons.map(u => el('button', { type: 'button', class: 'bn-story', onclick: () => { closeSheet(); openPm(u); } }, el('span', { class: 'bn-ring' }, LC.avatar(u)), el('small', {}, u.username)))) : null,
        el('div', { class: 'bn-h' }, 'Messages'),
        ...(convs.length ? convs.map(c => el('button', { type: 'button', class: 'bn-dm' + (c.unread ? ' unread' : ''), onclick: () => { closeSheet(); openPm(c.user); } },
          el('span', { class: 'bn-av' }, LC.avatar(c.user), online.has(c.user.id) ? el('i', { class: 'bn-dot' }) : null),
          el('span', { class: 'bn-meta' }, el('b', {}, c.user.username), el('small', {}, (c.last?.content || 'Nouvelle discussion').slice(0, 60) + (c.last?.created_at ? ' · ' + LC.when(c.last.created_at) : ''))),
          c.unread ? el('i', { class: 'bn-unread' }) : null)) : [el('p', { class: 'bn-none' }, 'Pas encore de discussion. Touche une photo en haut, ou le pseudo de quelqu\'un dans un salon, pour lui écrire 💌')]));
    };
    q.addEventListener('input', draw); draw();
    return el('div', { class: 'bn-body' }, q, list);
  }
  // 👥 les connectés et mes amis : on y range les vraies listes du site (elles continuent à se mettre à jour toutes seules)
  let moved = null;
  function putBack() { if (!moved) return; const { right, kids, fl, flHome } = moved; kids.forEach(k => right.append(k)); if (fl && flHome) flHome.parentNode.insertBefore(fl, flHome.nextSibling); moved = null; }
  function people(tab = 'online') {
    putBack();
    const right = document.getElementById('right'), fl = document.getElementById('friendList'), flHome = document.getElementById('friendTotal')?.closest('.side-title');
    const box = el('div', { class: 'bn-pane' });
    const nOn = () => state.online.filter(u => u.id !== state.me?.id).length, f = state.friends || { friends: [], incoming: [], outgoing: [] };
    const tabs = el('div', { class: 'bn-tabs' });
    const show = t => {
      putBack(); tab = t;
      tabs.replaceChildren(...[['online', `🟢 Connectés (${nOn()})`], ['friends', `👥 Amis (${f.friends.length})${f.incoming.length ? ' · +' + f.incoming.length : ''}`]].map(([k, l]) => el('button', { type: 'button', class: k === t ? 'on' : '', onclick: () => show(k) }, l)));
      if (t === 'online' && right) { const kids = [...right.childNodes]; moved = { right, kids, fl: null }; box.replaceChildren(...kids); setTimeout(() => document.getElementById('userSearch')?.focus({ preventScroll: true }), 300); }
      else if (fl) { moved = { right, kids: [], fl, flHome }; box.replaceChildren(fl); }
    };
    show(tab);
    return el('div', { class: 'bn-body bn-people' }, tabs, box);
  }
  // ▶️ tout ce qu'il y a à faire sur le Paradise
  function explore() {
    const go = (id) => () => { closeSheet(); const b = document.getElementById(id); b ? b.click() : null; };
    const T = [['📖', 'Le Guide', 'Comment faire… ? Cherche ici', () => { closeSheet(); setTimeout(() => Guide.open(), 240); }], ...(LC.isPhone?.() ? [] : [['🏙️', 'La Ville 3D', 'Balade, voitures, maisons', go('islandBtn')]]), ['🎮', 'Mini-jeux', 'Casino, bowling, quiz…', go('gamesBtn')], ['📱', 'Mon téléphone', 'Applis, photos, musique', go('phoneBtn')],
      ['💰', 'La boutique', 'Avec tes pièces', go('coinsBtn')], ['🏳️‍🌈', 'Arc-en-ciel', 'L\'espace LGBTQ+', go('prideBtn')], ['🔔', 'Notifications', 'Ce qui s\'est passé', go('notifBtn')],
      ['💬', 'Tous les salons', 'Officiels, membres, temporaires', () => { closeSheet(); setTimeout(() => window.RStories ? RStories.open() : document.getElementById('toggleLeft')?.click(), 240); }], ['🎨', 'Thèmes', 'Change les couleurs', () => { closeSheet(); LC.toggleTheme(); }]];
    return el('div', { class: 'bn-body' }, el('div', { class: 'bn-grid' }, ...T.filter(t => !/boutique/.test(t[1]) || !document.getElementById('coinsBtn')?.classList.contains('hidden')).map(([i, t, s, f]) => el('button', { type: 'button', class: 'bn-tile', onclick: f }, el('span', { class: 'bn-ti' }, i), el('b', {}, t), el('small', {}, s)))));
  }

  function build() {
    if (bar || !document.querySelector('.app')) return;
    const mk = (k, label, fn, inner) => (btns[k] = el('button', { type: 'button', class: 'bn-btn', 'aria-label': label, title: label, onclick: fn }, inner || el('span', { class: 'bn-ic' }), k === 'msg' ? el('span', { class: 'bn-count hidden' }) : null));
    const me = el('span', { class: 'bn-me' });
    bar = el('nav', { class: 'bnav', 'aria-label': 'Navigation' },
      mk('home', 'Accueil : les salons', () => { window.Clips?.close(); closeSheet(); closeDrawers?.(); closeUserMenu?.(); if (state.view?.type !== 'room') { const s = state.currentRoom?.slug; s ? joinRoom(s) : joinDefaultRoom(); } else scrollDown?.(true); set('home'); }),
      mk('explore', 'Explorer', () => openSheet('explore', 'Explorer', explore())),
      mk('clips', 'Clips et lives', () => { closeSheet(); closeDrawers?.(); closeUserMenu?.(); window.Clips?.isOpen() ? Clips.close() : Clips.open(); }, el('span', { class: 'bn-clips' }, el('span', { class: 'bn-clips-in' }, '▶'), el('i', { class: 'bn-live-dot hidden' }, 'LIVE'))),
      mk('msg', 'Messages', () => openSheet('msg', state.me?.username || 'Messages', dmList())),
      mk('people', 'Connectés et amis', () => openSheet('people', 'Communauté', people())),
      mk('admin', 'Espace admin', () => { closeSheet(); set('admin'); location.href = '/admin'; }),
      mk('me', 'Mon profil', e => { e.stopPropagation(); window.Clips?.close(); closeSheet(); closeDrawers?.(); toggleUserMenu(); }, me));
    document.body.append(bar); document.body.classList.add('has-bnav'); set('home');
    btns.admin.classList.add('hidden', 'bn-admin');
    const paint = () => { if (!state.me) return setTimeout(paint, 300); btns.admin.classList.toggle('hidden', !(LC.rank(state.me) >= 1)); me.replaceChildren(LC.avatar(state.me)); const n = document.getElementById('notifCount'); me.classList.toggle('ring', !!n && !n.classList.contains('hidden')); };
    paint(); setInterval(paint, 15000);
    document.addEventListener('pm-unread', e => { const c = btns.msg.querySelector('.bn-count'); const n = e.detail || 0; c.textContent = n > 9 ? '9+' : n; c.classList.toggle('hidden', !n); });
    document.getElementById('drawerBack')?.addEventListener('click', () => set('home'));
    // une demande d'ami : une pastille sur 👥
    const pc = el('span', { class: 'bn-count hidden' }); btns.people.append(pc);
    setInterval(() => { const n = state.friends?.incoming?.length || 0; pc.textContent = n; pc.classList.toggle('hidden', !n); }, 3000);
  }
  const boot = () => { build(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  // 🎬 les clips : on allume le bon bouton, et une pastille « LIVE » quand quelqu'un est en live
  const mark = k => { if (!bar) return; if (k !== 'clips' && window.Clips?.isOpen()) return; set(k); };
  const liveDot = on => btns.clips?.querySelector('.bn-live-dot')?.classList.toggle('hidden', !on);
  return { close: closeSheet, phone, sheet: openSheet, mark, liveDot };
})();
window.BNav = BNav;
