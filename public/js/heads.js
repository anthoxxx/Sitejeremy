// The Paradise — 💬 Les messages privés façon Messenger
// • Les « têtes » : la photo de la personne en petite bulle ronde, posée sur le bord de l'écran, avec le nombre de messages non lus.
//   On la déplace avec le doigt (ou la souris) : en la lâchant, elle se colle au bord. On la jette sur la croix ✕ pour la fermer.
// • La fenêtre de discussion : sur PC, des petites fenêtres en bas à droite (jusqu'à 3 côte à côte) ;
//   sur téléphone, la discussion s'ouvre par-dessus le salon (on la ferme avec la flèche ou en la tirant vers le bas).
// • Les vraies bulles : les miennes à droite en couleur, les siennes à gauche en gris avec sa photo, « Vu », et « … » quand il écrit.
const Heads = (() => {
  const KEY = 'lc_heads', MAX_HEADS = 6, SIZE = 56;
  const phone = () => innerWidth <= 760;
  const heads = new Map();   // userId → { user, el, side, y }
  const wins = new Map();    // userId → { el, list, ta, user, msgs: [], typingT }
  let zone = null, layer = null, dock = null;
  const icon = (d, w = 20) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', w); s.setAttribute('height', w); s.innerHTML = d; s.setAttribute('aria-hidden', 'true'); return s; };
  const I = {
    close: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
    min: '<path d="M6 12h12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/>',
    big: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
    back: '<path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
    send: '<path d="M4 12l16-8-6 16-2.5-6.5L4 12z" fill="currentColor"/>',
    heart: '<path d="M12 20s-7-4.4-9.2-8.6C1.3 8.3 3 5 6.3 5c2 0 3.3 1.1 4 2.3h1.4C12.4 6.1 13.7 5 15.7 5 19 5 20.7 8.3 19.2 11.4 17 15.6 12 20 12 20z" fill="currentColor"/>',
    user: '<circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="2" fill="none"/><path d="M4 20c1.5-4 4.5-5.5 8-5.5s6.5 1.5 8 5.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>',
  };
  const isOnline = id => state.online.some(u => u.id === id);
  const userOf = id => state.convs.get(id)?.user || heads.get(id)?.user || wins.get(id)?.user || state.online.find(u => u.id === id);

  // ---------- 💾 les têtes ouvertes restent là quand on revient ----------
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...heads.values()].map(h => ({ u: { id: h.user.id, username: h.user.username, avatar: h.user.avatar, color: h.user.color, gender: h.user.gender, frame: h.user.frame }, side: h.side, y: Math.round(h.y) })))); } catch (e) {} };
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };

  function ensureLayer() {
    if (layer) return;
    layer = el('div', { class: 'ch-layer' }); dock = el('div', { class: 'ch-dock' });
    zone = el('div', { class: 'ch-zone' }, icon(I.close, 26));
    document.body.append(layer, dock, zone);
  }

  // ---------- 🫧 une tête ----------
  function place(h) {
    const x = h.side === 'left' ? 8 : innerWidth - SIZE - 8;
    h.y = Math.max(70, Math.min(innerHeight - SIZE - (phone() ? 150 : 90), h.y));
    h.el.style.transform = `translate(${x}px, ${h.y}px)`; h.el.classList.toggle('on-left', h.side === 'left');
  }
  function badge(h) { const n = state.convs.get(h.user.id)?.unread || 0; const b = h.el.querySelector('.ch-badge'); b.textContent = n > 9 ? '9+' : n; b.classList.toggle('hidden', !n); h.el.querySelector('.ch-on').classList.toggle('hidden', !isOnline(h.user.id)); }
  function addHead(user, pos) {
    ensureLayer();
    let h = heads.get(user.id);
    if (h) { h.user = { ...h.user, ...user }; badge(h); return h; }
    if (heads.size >= MAX_HEADS) { const old = [...heads.values()].find(x => !wins.has(x.user.id)) || [...heads.values()][0]; removeHead(old.user.id); }
    const ys = [...heads.values()].map(x => x.y);
    let y = pos?.y ?? 110; while (!pos && ys.some(v => Math.abs(v - y) < SIZE + 6)) y += SIZE + 10;
    const av = LC.avatar(user);
    const e = el('div', { class: 'ch-head', role: 'button', tabindex: '0', title: `Discuter avec ${user.username}`, 'aria-label': `Discussion avec ${user.username}` }, av, el('span', { class: 'ch-on hidden' }), el('span', { class: 'ch-badge hidden' }), el('div', { class: 'ch-peek hidden' }));
    h = { user, el: e, side: pos?.side || 'right', y };
    heads.set(user.id, h); layer.append(e); place(h); badge(h); drag(h); save();
    requestAnimationFrame(() => e.classList.add('in'));
    return h;
  }
  function removeHead(id) {
    const h = heads.get(id); if (!h) return;
    closeWin(id); h.el.classList.add('out'); setTimeout(() => h.el.remove(), 220); heads.delete(id); save();
  }
  // on la déplace ; lâchée sur la croix, elle disparaît ; sinon elle se colle au bord
  function drag(h) {
    let sx = 0, sy = 0, ox = 0, oy = 0, moved = false, id = null;
    const e = h.el;
    e.addEventListener('pointerdown', ev => {
      if (ev.button && ev.button !== 0) return; id = ev.pointerId; e.setPointerCapture(id); moved = false; sx = ev.clientX; sy = ev.clientY;
      const r = e.getBoundingClientRect(); ox = sx - r.left; oy = sy - r.top; e.classList.add('grab');
    });
    e.addEventListener('pointermove', ev => {
      if (ev.pointerId !== id) return; const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 7) return;
      if (!moved) { moved = true; zone.classList.add('show'); e.querySelector('.ch-peek').classList.add('hidden'); }
      const x = ev.clientX - ox, y = ev.clientY - oy; e.style.transform = `translate(${x}px, ${y}px)`;
      const z = zone.getBoundingClientRect(), near = Math.hypot(ev.clientX - (z.left + z.width / 2), ev.clientY - (z.top + z.height / 2)) < 70;
      zone.classList.toggle('hot', near);
    });
    const up = ev => {
      if (ev.pointerId !== id) return; id = null; e.classList.remove('grab');
      if (!moved) return toggle(h.user);
      const hot = zone.classList.contains('hot'); zone.classList.remove('show', 'hot');
      if (hot) return removeHead(h.user.id);
      h.side = ev.clientX < innerWidth / 2 ? 'left' : 'right'; h.y = ev.clientY - oy; place(h); save();
    };
    e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up);
    e.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(h.user); } });
  }
  // un message arrive : la tête sautille et montre un petit aperçu
  function bump(user, text) {
    const h = addHead(user); badge(h);
    h.el.classList.remove('bump'); void h.el.offsetWidth; h.el.classList.add('bump');
    if (text && !wins.has(user.id)) { const p = h.el.querySelector('.ch-peek'); p.textContent = text.length > 70 ? text.slice(0, 70) + '…' : text; p.classList.remove('hidden'); clearTimeout(p._t); p._t = setTimeout(() => p.classList.add('hidden'), 4500); }
  }

  // ---------- 🪟 la fenêtre de discussion ----------
  function toggle(user) { wins.has(user.id) ? closeWin(user.id) : open(user); }
  async function open(user, opt = {}) {
    if (!user?.id || user.id === state.me?.id) return;
    user = { ...(userOf(user.id) || {}), ...user };
    ensureLayer(); addHead(user);
    if (phone()) [...wins.keys()].filter(k => k !== user.id).forEach(closeWin);
    else if (!wins.has(user.id) && wins.size >= 3) closeWin(wins.keys().next().value);
    let w = wins.get(user.id);
    if (!w) w = makeWin(user);
    const conv = state.convs.get(user.id) || (state.convs.set(user.id, { user, unread: 0, last: null }), state.convs.get(user.id));
    conv.unread = 0; renderConvs?.(); badge(heads.get(user.id)); heads.get(user.id).el.querySelector('.ch-peek').classList.add('hidden');
    if (opt.draft) { w.ta.value = opt.draft; grow(w); }
    if (!phone()) setTimeout(() => w.ta.focus(), 60);
    document.body.classList.toggle('ch-sheet-open', phone());
    try {
      const { messages } = await api('/api/pm/' + user.id);
      if (wins.get(user.id) !== w) return;
      w.msgs = []; w.list.replaceChildren(); messages.forEach(m => addMsg(w, m)); w.list.scrollTop = w.list.scrollHeight;
      if (!messages.length) w.list.append(el('div', { class: 'ch-empty' }, LC.avatar(user), el('b', {}, user.username), el('span', {}, 'Dis-lui bonjour 👋')));
      state.pmCache?.set(user.id, messages);
    } catch (e) { w.list.replaceChildren(el('div', { class: 'ch-empty' }, el('span', {}, e.message))); }
  }
  function makeWin(user) {
    const list = el('div', { class: 'ch-list' }, el('div', { class: 'ch-loading' }, '…'));
    const ta = el('textarea', { rows: 1, maxlength: 1000, placeholder: 'Aa', 'aria-label': `Message à ${user.username}` });
    const send = el('button', { type: 'submit', class: 'ch-send', title: 'Envoyer', 'aria-label': 'Envoyer' }, icon(I.heart, 22));
    const typing = el('div', { class: 'ch-typing hidden' }, el('i'), el('i'), el('i'));
    const top = el('div', { class: 'ch-top' },
      phone() ? el('button', { type: 'button', class: 'ch-btn', title: 'Retour', onclick: () => closeWin(user.id) }, icon(I.back, 22)) : null,
      el('div', { class: 'ch-who', onclick: () => openProfile?.(user.id) }, LC.avatar(user), el('div', {}, el('b', {}, user.username), el('small', { class: 'ch-st' }, ''))),
      el('button', { type: 'button', class: 'ch-btn', title: 'Voir son profil', onclick: () => openProfile?.(user.id) }, icon(I.user, 18)),
      el('button', { type: 'button', class: 'ch-btn', title: 'Ouvrir en grand', onclick: () => { closeWin(user.id); openPm(user, { full: true }); } }, icon(I.big, 17)),
      !phone() ? el('button', { type: 'button', class: 'ch-btn', title: 'Réduire (la bulle reste)', onclick: () => closeWin(user.id) }, icon(I.min, 18)) : null,
      el('button', { type: 'button', class: 'ch-btn', title: 'Fermer la discussion', onclick: () => removeHead(user.id) }, icon(I.close, 18)));
    const form = el('form', { class: 'ch-form' }, ta, send);
    const box = el('div', { class: 'ch-win' + (phone() ? ' sheet' : ''), 'data-uid': user.id, role: 'dialog', 'aria-label': `Discussion avec ${user.username}` }, top, list, typing, form);
    const w = { el: box, list, ta, send, typing, user, msgs: [] };
    wins.set(user.id, w);
    // le bouton d'envoi : un ❤️ quand c'est vide (comme le pouce de Messenger), une flèche quand on écrit
    const sync = () => { const full = !!ta.value.trim(); send.replaceChildren(icon(full ? I.send : I.heart, 22)); send.classList.toggle('love', !full); grow(w); };
    ta.addEventListener('input', () => { sync(); if (Date.now() - (w.lastTy || 0) > 2000) { w.lastTy = Date.now(); socket.emit('pm_typing', user.id); } });
    ta.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !phone()) { ev.preventDefault(); form.requestSubmit(); } if (ev.key === 'Escape') closeWin(user.id); });
    form.addEventListener('submit', ev => {
      ev.preventDefault(); const text = ta.value.trim() || '❤️';
      if (typeof isMuted === 'function' && isMuted()) return toast('🔇 Tu es rendu muet pour le moment');
      socket.emit('pm', { to: user.id, text }, res => { if (res?.error) return toast(res.error); });
      ta.value = ''; sync(); if (!phone()) ta.focus();
    });
    // téléphone : on tire la fenêtre vers le bas pour la fermer
    if (phone()) { let y0 = null; top.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
      top.addEventListener('touchmove', e => { if (y0 == null) return; const d = Math.max(0, e.touches[0].clientY - y0); box.style.transform = `translateY(${d}px)`; }, { passive: true });
      top.addEventListener('touchend', e => { const d = (e.changedTouches[0]?.clientY ?? y0) - y0; box.style.transform = ''; if (d > 110) closeWin(user.id); y0 = null; }); }
    status(w); sync();
    (phone() ? document.body : dock).append(box); requestAnimationFrame(() => box.classList.add('in'));
    heads.get(user.id)?.el.classList.add('active');
    return w;
  }
  function grow(w) { w.ta.style.height = 'auto'; w.ta.style.height = Math.min(110, w.ta.scrollHeight) + 'px'; }
  function status(w) { const on = isOnline(w.user.id); const s = w.el.querySelector('.ch-st'); s.textContent = on ? 'En ligne' : 'Hors ligne'; s.classList.toggle('on', on); }
  function closeWin(id) {
    const w = wins.get(id); if (!w) return; wins.delete(id);
    w.el.classList.remove('in'); w.el.classList.add('out'); setTimeout(() => w.el.remove(), 200);
    heads.get(id)?.el.classList.remove('active');
    if (!wins.size) document.body.classList.remove('ch-sheet-open');
  }

  // ---------- 💬 les bulles ----------
  const GAP = 5 * 60000, SEP = 20 * 60000;
  function addMsg(w, m) {
    w.list.querySelector('.ch-empty, .ch-loading')?.remove();
    if (w.list.querySelector(`[data-pm="${m.id}"]`)) return;
    const mine = m.from === state.me.id, prev = w.msgs[w.msgs.length - 1];
    if (!prev || m.createdAt - prev.createdAt > SEP) w.list.append(el('div', { class: 'ch-sep' }, new Date(m.createdAt).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })));
    const cont = prev && prev.from === m.from && m.createdAt - prev.createdAt < GAP && !w.list.lastElementChild?.classList.contains('ch-sep');
    if (cont) w.list.lastElementChild?.classList.remove('last');
    const big = m.kind === 'text' && /^(\p{Extended_Pictographic}|‍|️){1,6}$/u.test(m.content.trim()); // un message rien qu'en emojis : en grand
    const bubble = el('div', { class: 'ch-b' + (big ? ' emo' : '') + (m.kind === 'image' ? ' photo' : m.kind === 'audio' ? ' audio' : ''), title: new Date(m.createdAt).toLocaleString('fr-FR') }, ...messageBody(m));
    const row = el('div', { class: 'ch-row ' + (mine ? 'mine' : 'theirs') + (cont ? ' cont' : '') + ' last', 'data-pm': m.id },
      !mine ? el('div', { class: 'ch-av' }, LC.avatar(w.user)) : null, bubble,
      mine ? el('button', { type: 'button', class: 'ch-del', title: 'Supprimer pour tout le monde', onclick: () => deletePm(m) }, icon(I.close, 12)) : null);
    row._msg = m; w.list.append(row); w.msgs.push(m);
    seen(w);
  }
  // « Vu » sous mon dernier message, s'il a été lu
  function seen(w) {
    w.list.querySelector('.ch-seen')?.remove();
    const last = w.msgs[w.msgs.length - 1]; if (!last || last.from !== state.me.id || !last.read) return;
    w.list.append(el('div', { class: 'ch-seen' }, LC.avatar(w.user), 'Vu'));
  }
  const near = w => w.list.scrollHeight - w.list.scrollTop - w.list.clientHeight < 140;

  // ---------- 🔌 branché sur les messages privés du site ----------
  // (appelé par chat.js à chaque message privé) : true si la discussion est ouverte ici
  function onPm(m, otherId) {
    const w = wins.get(otherId);
    if (!w) { if (heads.has(otherId)) badge(heads.get(otherId)); return false; }
    const stick = near(w) || m.from === state.me.id; addMsg(w, m); if (stick) w.list.scrollTop = w.list.scrollHeight;
    if (m.from !== state.me.id) { w.typing.classList.add('hidden'); if (document.hidden) ding?.(); }
    return true;
  }
  function boot() {
    if (typeof socket === 'undefined') return;
    socket.on('pm_typing', ({ from }) => { const w = wins.get(from); if (!w) return; w.typing.classList.remove('hidden'); if (near(w)) w.list.scrollTop = w.list.scrollHeight; clearTimeout(w.typingT); w.typingT = setTimeout(() => w.typing.classList.add('hidden'), 3500); });
    socket.on('pm_seen', ({ by }) => { const w = wins.get(by); if (!w) return; w.msgs.forEach(m => { if (m.from === state.me.id) m.read = true; }); seen(w); });
    socket.on('pm_deleted', ({ id }) => { for (const w of wins.values()) { const r = w.list.querySelector(`[data-pm="${id}"]`); if (r) { r.remove(); w.msgs = w.msgs.filter(x => x.id !== id); seen(w); } } });
    socket.on('pm_edited', ({ id, content, editedAt }) => { for (const w of wins.values()) { const r = w.list.querySelector(`[data-pm="${id}"]`); if (!r) continue; Object.assign(r._msg, { content, editedAt }); r.querySelector('.ch-b').replaceChildren(...messageBody(r._msg)); } });
    socket.on('pm_conv_deleted', ({ a, b }) => { const o = a === state.me.id ? b : a; const w = wins.get(o); if (w) { w.msgs = []; w.list.replaceChildren(el('div', { class: 'ch-empty' }, el('span', {}, '🗑 Conversation supprimée'))); } });
    // la liste des connectés change : le point vert des têtes et « En ligne » se mettent à jour
    setInterval(() => { heads.forEach(badge); wins.forEach(status); }, 5000);
    addEventListener('resize', () => heads.forEach(place));
    // les têtes de la dernière fois
    const wait = () => { if (!state.me) return setTimeout(wait, 300); load().forEach(s => { if (s?.u?.id && s.u.id !== state.me.id) addHead(userOf(s.u.id) || s.u, { side: s.side, y: s.y }); }); };
    wait();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  return { open, bump, onPm, isOpen: id => wins.has(id), close: closeWin, remove: removeHead, refresh: () => heads.forEach(badge) };
})();
window.Heads = Heads;
