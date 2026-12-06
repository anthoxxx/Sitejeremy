// The Paradise — 💬 Les salons en bulles, comme les stories d'Instagram (sur téléphone)
// Une rangée de ronds en haut du chat : un rond par salon, l'anneau s'allume quand il y a du monde.
// On glisse pour tous les voir, on touche pour entrer. « Tout voir » ouvre tous les salons, rangés et avec une recherche.
const RStories = (() => {
  let row = null, lastSlug = null, counts = {};
  const phone = () => matchMedia('(max-width: 760px)').matches;
  const kind = r => (r.temporary ? 'temp' : r.ownerId ? 'member' : 'official');
  const voiceN = r => (state.voice?.get(r.slug) || []).filter(p => !p.listener).length;

  // les mêmes couleurs néon que dans l'ancienne liste des salons
  function neon(r) {
    if (r.slug === 'membres') return ' rs-neon rs-vip';
    if (r.slug === 'fierte') return ' rs-neon rs-pride';
    if (GAME_ROOMS.has(r.slug)) return ' rs-neon rs-gold';
    if (r.slug === 'theparadise') return ' rs-neon rs-duo';
    return NEON[r.slug] ? ' rs-neon neon-' + NEON[r.slug] : '';
  }
  function bubble(r, big) {
    const n = counts[r.slug] || 0, here = state.view?.type === 'room' && state.view.slug === r.slug;
    const { locked } = roomLocked(r), v = voiceN(r);
    const ico = GOLD_LOGO.has(r.slug) ? el('img', { class: 'ico-logo', src: '/img/logo-mark.webp?v=3', alt: '' }) : el('span', { class: 'rs-emo' }, el('span', { class: 'ico-anim a-' + iconAnim(r) }, r.icon || '💬'));
    return el('button', {
      type: 'button', class: `rs-b rs-${kind(r)}${neon(r)}${n ? ' live' : ''}${here ? ' here' : ''}${locked ? ' locked' : ''}${big ? ' big' : ''}`,
      title: r.description || r.name, 'data-slug': r.slug,
      onclick: () => { BNav?.close?.(); roomClick(r); },
    },
      el('span', { class: 'rs-ring' }, el('span', { class: 'rs-in' }, ico)),
      n ? el('i', { class: 'rs-n' }, n > 99 ? '99+' : n) : null,
      v ? el('i', { class: 'rs-v', title: 'En vocal' }, '🎙️') : locked ? el('i', { class: 'rs-v' }, '🔒') : r.temporary ? el('i', { class: 'rs-v' }, '⏳') : r.adult ? el('i', { class: 'rs-v rs-18' }, '18') : null,
      el('small', {}, here ? 'Ici' : r.name));
  }
  // l'ordre : le salon où je suis, puis ceux où il y a le plus de monde (les officiels d'abord à égalité)
  function sorted(list) {
    const rank = r => (kind(r) === 'official' ? 0 : kind(r) === 'member' ? 1 : 2);
    return list.map((r, i) => [r, i]).sort(([a, i], [b, j]) => (counts[b.slug] || 0) - (counts[a.slug] || 0) || rank(a) - rank(b) || i - j).map(x => x[0]);
  }
  function draw(e) {
    if (e?.detail) counts = e.detail;
    if (!row || !state.rooms) return;
    const cur = state.view?.type === 'room' ? state.rooms.find(r => r.slug === state.view.slug) : null;
    const list = sorted(state.rooms.filter(r => r !== cur));
    const sl = row.querySelector('.rs-scroll'), x = sl.scrollLeft;
    sl.replaceChildren(...(cur ? [bubble(cur)] : []), ...list.map(r => bubble(r)),
      el('button', { type: 'button', class: 'rs-b rs-all', onclick: all, title: 'Tous les salons' }, el('span', { class: 'rs-ring' }, el('span', { class: 'rs-in' }, el('span', { class: 'rs-emo' }, '⋯'))), el('small', {}, 'Tout voir')));
    // quand on change de salon, on revient au début de la rangée (le salon actuel est en premier)
    const slug = state.view?.slug || null;
    if (slug !== lastSlug) { lastSlug = slug; sl.scrollLeft = 0; } else sl.scrollLeft = x;
  }

  // 🗂️ Tous les salons : recherche + rangées Officiels / Membres / Temporaires, en grandes bulles
  function all() {
    const q = el('input', { class: 'input bn-q', type: 'search', placeholder: '🔍 Rechercher un salon…' });
    const body = el('div', { class: 'rs-all-list' });
    const bday = document.getElementById('bdaySection'), bdayHome = bday?.parentNode, bdayNext = bday?.nextSibling;
    const paint = () => {
      const f = q.value.trim().toLowerCase();
      const ok = r => !f || (r.name + ' ' + (r.description || '') + ' ' + (r.ownerName || '')).toLowerCase().includes(f);
      const sec = (title, list, btn, empty) => el('section', { class: 'rs-sec' },
        el('div', { class: 'rs-h' }, el('b', {}, title), btn),
        list.length ? el('div', { class: 'rs-grid' }, ...list.map(r => bubble(r, true))) : el('p', { class: 'bn-none' }, f ? 'Aucun salon trouvé' : empty));
      const mk = (id, label) => { const b = document.getElementById(id); return b && !b.classList.contains('hidden') ? el('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: () => { BNav.close(); b.click(); } }, label) : null; };
      const R = state.rooms.filter(ok);
      body.replaceChildren(
        sec('⭐ Officiels', R.filter(r => kind(r) === 'official'), null, ''),
        sec('📌 Salons membres', sorted(R.filter(r => kind(r) === 'member')), mk('createRoomBtn', '＋ Créer'), state.canCreate ? 'Aucun salon pour l\'instant. Crée le tien !' : 'Inscris-toi pour créer ton propre salon.'),
        sec('⏳ Temporaires', sorted(R.filter(r => kind(r) === 'temp')), mk('createTempBtn', '＋ Créer'), 'Aucun salon temporaire. Crée le tien en un clic !'));
    };
    q.addEventListener('input', paint); paint();
    const wrap = el('div', { class: 'bn-body rs-sheet' }, bday && !bday.classList.contains('hidden') ? bday : null, q, body);
    BNav.sheet('rooms', 'Tous les salons', wrap);
    // on remet les anniversaires à leur place quand la fenêtre se ferme
    if (bday && wrap.contains(bday)) { const mo = new MutationObserver(() => { if (!wrap.isConnected) { mo.disconnect(); bdayHome.insertBefore(bday, bdayNext); } }); mo.observe(document.body, { childList: true }); }
  }

  function build() {
    const head = document.querySelector('.main .room-head');
    if (row || !head) return;
    row = el('div', { class: 'rstories', role: 'navigation', 'aria-label': 'Salons' }, el('div', { class: 'rs-scroll' }));
    head.after(row);
    document.addEventListener('rooms-render', draw);
    document.addEventListener('viewchange', () => draw());
    draw();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
  return { open: all, draw, phone };
})();
window.RStories = RStories;
