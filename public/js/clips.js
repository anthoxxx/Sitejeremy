// The Paradise — 🎬 Les Clips et les 🔴 Lives
// Un fil plein écran qu'on fait défiler vers le haut : photos et petites vidéos, ❤️ (double tape), 💬 commentaires, 🎵 musique.
// Les lives : on filme avec sa caméra, les autres regardent, écrivent, tapotent l'écran (des cœurs s'envolent) et envoient des cadeaux.
const Clips = (() => {
  const phone = () => matchMedia('(max-width: 760px)').matches;
  let root = null, feed = null, tab = 'for', items = [], loading = false, done = false, memberDone = false, viralPool = null, viralIdx = 0, sinceViral = 0, io = null, soundOn = true, current = null, lives = [];
  const fmt = n => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + ' M' : n >= 1e4 ? Math.round(n / 1e3) + ' k' : n >= 1e3 ? (n / 1e3).toFixed(1).replace('.0', '') + ' k' : String(n || 0));
  const ICE = () => (window.Voice?.ice ? Promise.resolve(Voice.ice) : api('/api/ice').then(d => d.iceServers).catch(() => [{ urls: 'stun:stun.l.google.com:19302' }]));

  // ---------- 🎵 la musique d'un clip (YouTube, sans image) ----------
  let musicFrame = null;
  function playMusic(m) {
    stopMusic();
    if (!m || !soundOn) return;
    musicFrame = el('iframe', { class: 'ck-music-frame', src: `https://www.youtube-nocookie.com/embed/${m.videoId}?autoplay=1&playsinline=1&controls=0&disablekb=1&rel=0&loop=1&playlist=${m.videoId}&start=${m.start || 0}`, allow: 'autoplay; encrypted-media', title: 'Musique', tabindex: '-1' });
    document.body.append(musicFrame);
  }
  function stopMusic() { musicFrame?.remove(); musicFrame = null; }

  // ---------- la fenêtre des clips ----------
  function open(opts = {}) {
    if (root) { if (opts.live) watch(opts.live); return; }
    closeDrawers?.(); closeUserMenu?.(); BNav?.close?.();
    root = el('div', { class: 'ck' + (phone() ? ' ck-phone' : '') });
    const tabs = el('div', { class: 'ck-tabs' });
    const top = el('div', { class: 'ck-top' },
      el('button', { type: 'button', class: 'ck-ico', 'aria-label': 'Fermer', onclick: close }, '✕'),
      tabs,
      el('button', { type: 'button', class: 'ck-ico ck-golive', title: 'Lancer un live', onclick: preLive }, el('i'), 'LIVE'));
    const drawTabs = () => tabs.replaceChildren(...[['for', 'Pour toi'], ['viral', 'Viral 🔥'], ['top', 'Top'], ['me', 'Moi']].map(([k, l]) => el('button', { type: 'button', class: tab === k ? 'on' : '', onclick: () => { tab = k; drawTabs(); reload(); } }, l)));
    drawTabs();
    feed = el('div', { class: 'ck-feed' });
    const liveRow = el('div', { class: 'ck-lives' });
    root.append(feed, top, liveRow, el('button', { type: 'button', class: 'ck-add', 'aria-label': 'Publier un clip', onclick: compose }, '＋'));
    document.body.append(root); document.body.classList.add('ck-open');
    BNav?.mark?.('clips');
    io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting && e.intersectionRatio > 0.6) activate(e.target); }, { root: feed, threshold: [0.6] });
    feed.addEventListener('scroll', () => { if (feed.scrollTop + feed.clientHeight * 2.5 > feed.scrollHeight) more(); }, { passive: true });
    drawLives();
    reload();
    if (opts.live) watch(opts.live);
    if (opts.clip) showOne(opts.clip);
  }
  function close() {
    if (!root) return;
    stopMusic(); feed?.querySelectorAll('video').forEach(v => v.pause());
    io?.disconnect(); root.remove(); root = null; feed = null; current = null;
    document.body.classList.remove('ck-open'); BNav?.mark?.('home');
  }
  async function reload() { items = []; done = false; memberDone = false; sinceViral = 0; feed.replaceChildren(el('div', { class: 'ck-wait' }, 'Chargement…')); await more(true); }
  async function more(first) {
    if (loading || done || !feed) return; loading = true;
    try {
      if (tab === 'viral') {
        const vs = await takeViral(6);
        if (first) feed.replaceChildren();
        if (!vs.length) { done = true; if (first) feed.append(emptyViral()); }
        for (const v of vs) feed.append(ytSlide(v));
      } else {
        let clips = [];
        if (!memberDone) {
          const last = items[items.length - 1];
          const q = tab === 'top' ? '?tab=top' : tab === 'me' ? `?user=${state.me.id}${last ? '&before=' + last.id : ''}` : last ? '?before=' + last.id : '';
          const d = await api('/api/clips' + q);
          if (d.lives) { lives = d.lives; drawLives(); }
          clips = d.clips;
          if (!clips.length || tab === 'top') memberDone = true;
        }
        if (first) feed.replaceChildren();
        if (tab !== 'for') { done = memberDone; if (first && !clips.length) feed.append(empty()); }
        // « Pour toi » : une vidéo virale toutes les 2 publications des membres, puis que du viral quand il n'y a plus rien
        for (const c of clips) {
          items.push(c); feed.append(slide(c));
          if (tab === 'for' && ++sinceViral >= 2) { sinceViral = 0; const [v] = await takeViral(1); if (v) feed.append(ytSlide(v)); }
        }
        if (tab === 'for' && memberDone) {
          const vs = await takeViral(6);
          for (const v of vs) feed.append(ytSlide(v));
          if (!vs.length) { done = true; if (first && !items.length) feed.append(empty()); }
        }
      }
    } catch (e) { if (first) feed.replaceChildren(el('div', { class: 'ck-wait' }, e.message)); }
    loading = false;
  }
  const empty = () => el('div', { class: 'ck-empty' }, el('div', { class: 'ck-empty-ico' }, '🎬'), el('b', {}, tab === 'me' ? 'Tu n\'as pas encore de clip' : 'Pas encore de clip ici'), el('p', {}, 'Sois le premier : publie une photo ou une petite vidéo !'), el('button', { type: 'button', class: 'btn btn-primary', onclick: compose }, '＋ Publier un clip'));

  const emptyViral = () => el('div', { class: 'ck-empty' }, el('div', { class: 'ck-empty-ico' }, '🔥'), el('b', {}, 'Pas de vidéo virale pour le moment'), el('p', {}, 'Reviens dans quelques minutes, le fil se remplit tout seul.'));

  // ---------- 🔥 les vidéos virales (Shorts YouTube) ----------
  let viralComplete = false; const shownYt = new Set();
  const fetchViral = async () => { try { const d = await api('/api/clips/viral'); viralPool = d.videos || []; const unseen = viralPool.filter(v => !shownYt.has(v.videoId)); if (unseen.length >= 10) viralPool = unseen; else shownYt.clear(); viralComplete = !!d.complete; } catch (e) { viralPool = []; } viralIdx = 0; };
  async function takeViral(n) {
    if (!viralPool) await fetchViral();
    if (!viralPool.length) { viralPool = null; return []; } // on réessaiera plus tard
    const out = [];
    for (let i = 0; i < n; i++) {
      // fin de la liste (ou liste encore en préparation sur le serveur) : on redemande une liste fraîche, déjà mélangée par thème
      if (viralIdx >= viralPool.length || (!viralComplete && viralIdx >= 8)) { const old = viralPool; await fetchViral(); if (!viralPool.length) { viralPool = old; viralIdx = 0; } }
      const v = viralPool[viralIdx++]; shownYt.add(v.videoId); out.push(v);
    }
    return out;
  }
  const ytLikes = () => { try { return new Set(JSON.parse(localStorage.getItem('lc_viral_likes') || '[]')); } catch (e) { return new Set(); } };
  const ytCmd = (s, func) => s.querySelector('iframe')?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), '*');
  function ytSlide(v) {
    const id = v.videoId, thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    let liked = ytLikes().has(id);
    const likeBtn = el('button', { type: 'button', class: 'ck-act ck-like' + (liked ? ' on' : ''), 'aria-label': 'J\'aime' }, el('span', {}, '❤'), el('b', {}, 'J\'aime'));
    const setLike = want => {
      liked = want; likeBtn.classList.toggle('on', want);
      if (want) { likeBtn.classList.remove('pop'); void likeBtn.offsetWidth; likeBtn.classList.add('pop'); }
      try { const L = ytLikes(); want ? L.add(id) : L.delete(id); localStorage.setItem('lc_viral_likes', JSON.stringify([...L].slice(-500))); } catch (e) {}
    };
    likeBtn.onclick = e => { e.stopPropagation(); setLike(!liked); };
    const snd = el('button', { type: 'button', class: 'ck-snd', onclick: e => { e.stopPropagation(); soundOn = !soundOn; ytCmd(s, soundOn ? 'unMute' : 'mute'); snd.replaceChildren(soundOn ? '🔊' : '🔇'); } }, soundOn ? '🔊' : '🔇');
    const tap = el('div', { class: 'ck-yt-tap' });
    const s = el('section', { class: 'ck-slide ck-yt', 'data-yt': id },
      el('div', { class: 'ck-bg', style: `background-image:url("${thumb}")` }),
      el('img', { class: 'ck-yt-poster', src: thumb, alt: '', loading: 'lazy' }),
      tap,
      el('div', { class: 'ck-side' },
        el('div', { class: 'ck-who ck-viral-badge', title: 'Vidéo virale' }, '🔥'),
        likeBtn,
        el('button', { type: 'button', class: 'ck-act', 'aria-label': 'Partager', onclick: e => { e.stopPropagation(); shareYt(v); } }, el('span', {}, '↪'), el('b', {}, 'Partager')),
        el('a', { class: 'ck-act', href: 'https://www.youtube.com/shorts/' + id, target: '_blank', rel: 'noopener', 'aria-label': 'Voir sur YouTube', onclick: e => { e.stopPropagation(); ytCmd(s, 'pauseVideo'); } }, el('span', {}, '▶'), el('b', {}, 'YouTube')),
        LC.rank(state.me) >= 1 ? el('button', { type: 'button', class: 'ck-act', 'aria-label': 'Masquer cette vidéo', onclick: async e => { e.stopPropagation(); if (!confirm('Masquer cette vidéo virale pour tout le monde ?')) return; try { await api('/api/clips/viral/hide', { method: 'POST', body: { videoId: id } }); viralPool = viralPool?.filter(x => x.videoId !== id) || null; s.remove(); toast('🚫 Vidéo masquée pour tout le monde'); } catch (x) { toast(x.message); } } }, el('span', {}, '🚫'), el('b', {}, '')) : null),
      el('div', { class: 'ck-info' },
        el('b', { class: 'ck-name' }, '🔥 ' + (v.channel ? '@' + v.channel : 'Vidéo virale'), el('small', {}, ' · ' + (v.tag || 'tendance'))),
        v.title ? el('p', {}, v.title) : null,
        snd));
    s._yt = v; s._snd = snd;
    // tape : pause / lecture · double tape : ❤️
    let lastTap = 0, single = null;
    tap.addEventListener('click', e => {
      const t = Date.now();
      if (t - lastTap < 300) { clearTimeout(single); burst(s, e); if (!liked) setLike(true); lastTap = 0; return; }
      lastTap = t;
      single = setTimeout(() => { s._paused = !s._paused; ytCmd(s, s._paused ? 'pauseVideo' : 'playVideo'); s.classList.toggle('paused', s._paused); }, 300);
    });
    io?.observe(s);
    return s;
  }
  function mountYt(s) {
    if (s.querySelector('iframe')) return;
    const id = s._yt.videoId;
    const f = el('iframe', { class: 'ck-yt-frame', src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&playsinline=1&loop=1&playlist=${id}&controls=0&rel=0&modestbranding=1&iv_load_policy=3&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`, allow: 'autoplay; encrypted-media; picture-in-picture', title: s._yt.title || 'Vidéo virale' });
    // le son se met une fois le lecteur prêt (les navigateurs ne lancent une vidéo toute seule qu'en muet)
    f.addEventListener('load', () => { f.contentWindow?.postMessage(JSON.stringify({ event: 'listening' }), '*'); setTimeout(() => { if (soundOn && current === s) ytCmd(s, 'unMute'); }, 700); setTimeout(() => { if (soundOn && current === s) ytCmd(s, 'unMute'); }, 1800); });
    s._paused = false; s.classList.remove('paused');
    s.querySelector('.ck-yt-poster').after(f);
  }

  // ---------- une diapo ----------
  function slide(c) {
    const media = c.kind === 'video'
      ? el('video', { class: 'ck-media', src: c.url, playsinline: true, loop: true, preload: 'metadata', muted: true })
      : el('img', { class: 'ck-media', src: c.url, alt: '', loading: 'lazy', decoding: 'async' });
    const bg = el('div', { class: 'ck-bg', style: c.kind === 'photo' ? `background-image:url("${c.url}")` : '' });
    const heartN = el('b', {}, fmt(c.likes)), comN = el('b', {}, fmt(c.comments));
    const likeBtn = el('button', { type: 'button', class: 'ck-act ck-like' + (c.liked ? ' on' : ''), 'aria-label': 'J\'aime', onclick: e => { e.stopPropagation(); like(c, !c.liked); } }, el('span', {}, '❤'), heartN);
    const s = el('section', { class: 'ck-slide', 'data-id': c.id },
      bg, media,
      el('div', { class: 'ck-side' },
        el('button', { type: 'button', class: 'ck-who', 'aria-label': 'Profil de ' + c.user.username, onclick: e => { e.stopPropagation(); openProfile(c.user.id); } }, LC.avatar(c.user)),
        likeBtn,
        el('button', { type: 'button', class: 'ck-act', 'aria-label': 'Commentaires', onclick: e => { e.stopPropagation(); comments(c, comN); } }, el('span', {}, '💬'), comN),
        el('button', { type: 'button', class: 'ck-act', 'aria-label': 'Partager', onclick: e => { e.stopPropagation(); share(c); } }, el('span', {}, '↪'), el('b', {}, 'Partager')),
        c.mine || LC.rank(state.me) >= 1 ? el('button', { type: 'button', class: 'ck-act', 'aria-label': 'Supprimer', onclick: e => { e.stopPropagation(); del(c, s); } }, el('span', {}, '🗑'), el('b', {}, '')) : null,
        c.music ? el('div', { class: 'ck-disc', title: c.music.title }, LC.avatar(c.user)) : null),
      el('div', { class: 'ck-info' },
        el('b', { class: 'ck-name', onclick: e => { e.stopPropagation(); openProfile(c.user.id); } }, '@' + c.user.username, el('small', {}, ' · ' + LC.when(c.createdAt))),
        c.caption ? el('p', {}, c.caption) : null,
        c.music ? el('div', { class: 'ck-song' }, '🎵 ', el('span', {}, el('i', {}, c.music.title + '   ·   ' + c.music.title))) : null,
        c.kind === 'video' ? el('button', { type: 'button', class: 'ck-snd', onclick: e => { e.stopPropagation(); soundOn = !soundOn; activate(s, true); } }, soundOn ? '🔊' : '🔇') : null));
    s._clip = c; s._likeBtn = likeBtn; s._heartN = heartN;
    // tape : pause / lecture · double tape : ❤️
    let lastTap = 0, single = null;
    s.addEventListener('click', e => {
      const t = Date.now();
      if (t - lastTap < 300) { clearTimeout(single); burst(s, e); if (!c.liked) like(c, true); lastTap = 0; return; }
      lastTap = t;
      single = setTimeout(() => { if (c.kind === 'video') { media.paused ? media.play().catch(() => {}) : media.pause(); } }, 300);
    });
    io?.observe(s);
    return s;
  }
  function activate(s, force) {
    if (current === s && !force) return;
    current = s;
    feed.querySelectorAll('video').forEach(v => { if (!s.contains(v)) v.pause(); });
    feed.querySelectorAll('.ck-yt-frame').forEach(f => { if (!s.contains(f)) f.remove(); }); // une seule vidéo virale chargée à la fois
    if (s._yt) { stopMusic(); s._snd?.replaceChildren(soundOn ? '🔊' : '🔇'); mountYt(s); return; }
    const c = s._clip, v = s.querySelector('video');
    s.querySelector('.ck-snd')?.replaceChildren(soundOn ? '🔊' : '🔇');
    if (v) {
      v.muted = !soundOn || !!c.music; v.currentTime = force ? v.currentTime : 0;
      v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    }
    playMusic(c.music);
    if (!force) api(`/api/clips/${c.id}/view`, { method: 'POST' }).catch(() => {});
  }
  async function like(c, want) {
    const s = feed?.querySelector(`.ck-slide[data-id="${c.id}"]`);
    c.liked = want; c.likes += want ? 1 : -1;
    if (s) { s._likeBtn.classList.toggle('on', want); s._heartN.textContent = fmt(c.likes); if (want) { s._likeBtn.classList.remove('pop'); void s._likeBtn.offsetWidth; s._likeBtn.classList.add('pop'); } }
    try { const r = await api(`/api/clips/${c.id}/like`, { method: 'POST', body: { like: want } }); c.likes = r.likes; if (s) s._heartN.textContent = fmt(c.likes); }
    catch (e) { toast(e.message); c.liked = !want; c.likes += want ? -1 : 1; if (s) { s._likeBtn.classList.toggle('on', c.liked); s._heartN.textContent = fmt(c.likes); } }
  }
  function burst(s, e) {
    const r = s.getBoundingClientRect();
    const h = el('i', { class: 'ck-burst', style: `left:${e.clientX - r.left}px;top:${e.clientY - r.top}px;--r:${Math.round(Math.random() * 40 - 20)}deg` }, '❤');
    s.append(h); setTimeout(() => h.remove(), 900);
  }
  async function del(c, s) {
    if (!confirm(c.mine ? 'Supprimer ce clip ?' : `Supprimer le clip de ${c.user.username} (modération) ?`)) return;
    try { await api('/api/clips/' + c.id, { method: 'DELETE' }); s.remove(); toast('🗑️ Clip supprimé'); } catch (e) { toast(e.message); }
  }
  function share(c) {
    const url = location.origin + '/chat#clip=' + c.id;
    const box = el('div', { class: 'ck-sheet' });
    const shut = () => box.remove();
    box.append(el('div', { class: 'ck-sheet-in' },
      el('div', { class: 'ck-sheet-h' }, el('b', {}, '↪ Partager'), el('button', { type: 'button', class: 'ck-ico', onclick: shut }, '✕')),
      el('button', { type: 'button', class: 'ck-row', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('🔗 Lien copié'); } catch (e) { prompt('Copie ce lien :', url); } shut(); } }, '🔗 Copier le lien'),
      navigator.share ? el('button', { type: 'button', class: 'ck-row', onclick: () => { navigator.share({ title: 'Un clip du Paradise', url }).catch(() => {}); shut(); } }, '📲 Envoyer avec une autre appli') : null,
      el('div', { class: 'ck-h' }, 'Envoyer en message privé'),
      el('div', { class: 'ck-people' }, ...(state.online || []).filter(u => u.id !== state.me.id && !u.ghost).slice(0, 30).map(u => el('button', { type: 'button', class: 'ck-person', onclick: () => { shut(); close(); openPm(u, { draft: '🎬 Regarde ce clip : ' + url }); } }, LC.avatar(u), el('small', {}, u.username))))));
    box.addEventListener('click', e => { if (e.target === box) shut(); });
    root.append(box);
  }
  function shareYt(v) {
    const url = 'https://youtu.be/' + v.videoId;
    const box = el('div', { class: 'ck-sheet' });
    const shut = () => box.remove();
    box.append(el('div', { class: 'ck-sheet-in' },
      el('div', { class: 'ck-sheet-h' }, el('b', {}, '↪ Partager'), el('button', { type: 'button', class: 'ck-ico', onclick: shut }, '✕')),
      el('button', { type: 'button', class: 'ck-row', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('🔗 Lien copié'); } catch (e) { prompt('Copie ce lien :', url); } shut(); } }, '🔗 Copier le lien'),
      navigator.share ? el('button', { type: 'button', class: 'ck-row', onclick: () => { navigator.share({ title: v.title || 'Une vidéo virale', url }).catch(() => {}); shut(); } }, '📲 Envoyer avec une autre appli') : null,
      el('div', { class: 'ck-h' }, 'Envoyer en message privé'),
      el('div', { class: 'ck-people' }, ...(state.online || []).filter(u => u.id !== state.me.id && !u.ghost).slice(0, 30).map(u => el('button', { type: 'button', class: 'ck-person', onclick: () => { shut(); close(); openPm(u, { draft: '🔥 Regarde cette vidéo : ' + url }); } }, LC.avatar(u), el('small', {}, u.username))))));
    box.addEventListener('click', e => { if (e.target === box) shut(); });
    root.append(box);
  }
  async function showOne(id) {
    try { const { clip } = await api('/api/clips/' + id); const s = slide(clip); feed.prepend(s); feed.scrollTop = 0; } catch (e) { toast(e.message); }
  }

  // ---------- 💬 les commentaires ----------
  async function comments(c, counter) {
    const list = el('div', { class: 'ck-coms' }, el('div', { class: 'ck-wait' }, 'Chargement…'));
    const input = el('input', { class: 'input', placeholder: 'Ajoute un commentaire…', maxlength: 300, enterkeyhint: 'send' });
    const box = el('div', { class: 'ck-sheet' });
    const shut = () => box.remove();
    const row = m => el('div', { class: 'ck-com' }, LC.avatar(m.user), el('div', {}, el('b', {}, m.user.username, el('small', {}, ' · ' + LC.when(m.createdAt))), el('p', {}, m.content)),
      m.mine || c.mine || LC.rank(state.me) >= 1 ? el('button', { type: 'button', class: 'ck-x', 'aria-label': 'Supprimer', onclick: async e => { try { await api('/api/clips/comments/' + m.id, { method: 'DELETE' }); e.target.closest('.ck-com').remove(); c.comments = Math.max(0, c.comments - 1); counter.textContent = fmt(c.comments); } catch (x) { toast(x.message); } } }, '✕') : null);
    const send = async () => {
      const v = input.value.trim(); if (!v) return; input.value = '';
      try { const r = await api(`/api/clips/${c.id}/comments`, { method: 'POST', body: { content: v } }); list.querySelector('.ck-none')?.remove(); list.prepend(row(r.comment)); c.comments = r.comments; counter.textContent = fmt(c.comments); }
      catch (e) { toast(e.message); input.value = v; }
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    box.append(el('div', { class: 'ck-sheet-in tall' },
      el('div', { class: 'ck-sheet-h' }, el('b', {}, `💬 ${fmt(c.comments)} commentaire${c.comments > 1 ? 's' : ''}`), el('button', { type: 'button', class: 'ck-ico', onclick: shut }, '✕')),
      list, el('div', { class: 'ck-send' }, input, el('button', { type: 'button', class: 'btn btn-primary', onclick: send }, '➤'))));
    box.addEventListener('click', e => { if (e.target === box) shut(); });
    root.append(box);
    try { const d = await api(`/api/clips/${c.id}/comments`); list.replaceChildren(...(d.comments.length ? d.comments.map(row) : [el('p', { class: 'ck-none' }, 'Pas encore de commentaire. Écris le premier !')])); }
    catch (e) { list.replaceChildren(el('p', { class: 'ck-none' }, e.message)); }
  }

  // ---------- ＋ publier un clip ----------
  function compose() {
    if (state.me.isGuest) return toast('Inscris-toi pour publier des clips');
    let file = null, kind = null, music = null, previewUrl = null;
    const pick = el('input', { type: 'file', accept: 'image/*,video/mp4,video/quicktime,video/webm,.heic,.heif', hidden: true });
    const prev = el('div', { class: 'ck-prev' }, el('button', { type: 'button', class: 'ck-pick', onclick: () => pick.click() }, el('span', {}, '📷'), el('b', {}, 'Choisir une photo ou une vidéo'), el('small', {}, 'Vidéo de 30 secondes maximum')));
    const cap = el('textarea', { class: 'input', rows: 2, maxlength: 300, placeholder: 'Écris une légende… #paradise' });
    const mq = el('input', { class: 'input', type: 'search', placeholder: '🎵 Ajouter une musique (titre, artiste…)' });
    const mres = el('div', { class: 'ck-mres' }), mchosen = el('div', { class: 'ck-mchosen hidden' });
    const go = el('button', { type: 'button', class: 'btn btn-primary ck-publish', disabled: true }, 'Publier');
    const box = el('div', { class: 'ck-sheet' });
    const shut = () => { box.remove(); stopMusic(); if (previewUrl) URL.revokeObjectURL(previewUrl); };
    pick.onchange = async () => {
      const f = pick.files[0]; if (!f) return;
      const isVid = /^video\//.test(f.type) || /\.(mp4|mov|webm)$/i.test(f.name);
      if (isVid) {
        if (f.size > 25 * 1024 * 1024) return toast('Vidéo trop lourde (25 Mo maximum)');
        previewUrl && URL.revokeObjectURL(previewUrl); previewUrl = URL.createObjectURL(f);
        const v = el('video', { src: previewUrl, playsinline: true, muted: true, loop: true, autoplay: true });
        const ok = await new Promise(r => { v.onloadedmetadata = () => r(v.duration); v.onerror = () => r(-1); setTimeout(() => r(0), 6000); });
        if (ok > 31) return toast(`⏱️ Ta vidéo fait ${Math.round(ok)} s : 30 secondes maximum`);
        if (ok < 0) return toast('Cette vidéo ne peut pas être lue par ton navigateur');
        file = f; kind = 'video'; prev.replaceChildren(v, el('button', { type: 'button', class: 'ck-repick', onclick: () => pick.click() }, '🔄 Changer'));
      } else {
        try {
          const img = await LC.loadImage(f);
          const k = Math.min(1, 1440 / Math.max(img.naturalWidth, img.naturalHeight));
          const cv = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          file = /gif/i.test(f.type) && f.size < 8e6 ? f : await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.88)); kind = 'photo';
          previewUrl && URL.revokeObjectURL(previewUrl); previewUrl = URL.createObjectURL(file);
          prev.replaceChildren(el('img', { src: previewUrl, alt: '' }), el('button', { type: 'button', class: 'ck-repick', onclick: () => pick.click() }, '🔄 Changer'));
        } catch (e) { return toast('Cette photo ne peut pas être ouverte'); }
      }
      go.disabled = false;
    };
    let mt = null;
    mq.addEventListener('input', () => {
      clearTimeout(mt); const q = mq.value.trim();
      if (!q) return mres.replaceChildren();
      mt = setTimeout(async () => {
        mres.replaceChildren(el('div', { class: 'ck-wait small' }, '🔎 Recherche…'));
        try {
          const d = await api('/api/clips/music?q=' + encodeURIComponent(q));
          mres.replaceChildren(...(d.results.length ? d.results.map(r => el('button', { type: 'button', class: 'ck-row', onclick: () => { music = { videoId: r.videoId, title: r.title, start: 0 }; mchosen.classList.remove('hidden'); mchosen.replaceChildren(el('span', {}, '🎵 ' + r.title), el('button', { type: 'button', class: 'ck-x', title: 'Écouter', onclick: () => (musicFrame ? stopMusic() : playMusic(music)) }, '▶'), el('button', { type: 'button', class: 'ck-x', title: 'Retirer', onclick: () => { music = null; stopMusic(); mchosen.classList.add('hidden'); } }, '✕')); mres.replaceChildren(); mq.value = ''; } }, el('span', {}, '🎵'), el('span', { class: 'ck-mt' }, r.title, el('small', {}, r.channel)))) : [el('div', { class: 'ck-wait small' }, d.error || 'Aucune musique trouvée')]));
        } catch (e) { mres.replaceChildren(el('div', { class: 'ck-wait small' }, e.message)); }
      }, 450);
    });
    go.onclick = async () => {
      if (!file) return;
      go.disabled = true; go.textContent = '⏳ Envoi…';
      try {
        const r = await fetch('/api/clips/upload', { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' }, credentials: 'same-origin' });
        const up = await r.json().catch(() => ({})); if (!r.ok) throw new Error(up.error || 'Envoi impossible');
        const { clip } = await api('/api/clips', { method: 'POST', body: { url: up.url, caption: cap.value, music } });
        shut(); toast('🎬 Clip publié !');
        if (tab !== 'for' && tab !== 'me') tab = 'for';
        items.unshift(clip); feed.querySelector('.ck-empty')?.remove(); feed.prepend(slide(clip)); feed.scrollTo({ top: 0 });
      } catch (e) { toast('❌ ' + e.message); go.disabled = false; go.textContent = 'Publier'; }
    };
    box.append(el('div', { class: 'ck-sheet-in tall' },
      el('div', { class: 'ck-sheet-h' }, el('b', {}, '＋ Nouveau clip'), el('button', { type: 'button', class: 'ck-ico', onclick: shut }, '✕')),
      el('div', { class: 'ck-compose' }, pick, prev, cap, mq, mchosen, mres, go)));
    box.addEventListener('click', e => { if (e.target === box) shut(); });
    root.append(box);
  }

  // ---------- 🔴 la rangée des lives en haut ----------
  function drawLives() {
    const row = root?.querySelector('.ck-lives'); if (!row) return;
    row.replaceChildren(...lives.map(l => el('button', { type: 'button', class: 'ck-live-b', onclick: () => watch(l.id) }, el('span', { class: 'ck-live-ring' }, LC.avatar(l.host)), el('i', {}, 'LIVE'), el('small', {}, l.host.username))));
    row.classList.toggle('hidden', !lives.length);
  }
  socket.on('live_list', l => { lives = l || []; drawLives(); BNav?.liveDot?.(lives.some(x => x.host?.id !== state.me?.id)); });
  socket.on('live_started', ({ live }) => {
    if (!live?.host || live.host.id === state.me?.id || state.blocked?.has(live.host.id)) return;
    toast(`🔴 ${live.host.username} est en live : ${live.title}`, () => open({ live: live.id }));
  });

  // 📐 l'image du live : « entière » (on voit tout, bandes floues autour) ou « plein écran » (on remplit, les bords sont coupés)
  const getFit = () => { try { return localStorage.getItem('lc_lv_fit') || 'contain'; } catch (e) { return 'contain'; } };
  const fitCls = () => (getFit() === 'cover' ? ' lv-cover' : '');
  function fitBtn(boxOf) {
    const b = el('button', { type: 'button', class: 'ck-ico lv-fit', title: 'Image entière ou plein écran' });
    const paint = () => b.replaceChildren(getFit() === 'cover' ? '⤡' : '⤢');
    b.onclick = e => { e.stopPropagation(); const v = getFit() === 'cover' ? 'contain' : 'cover'; try { localStorage.setItem('lc_lv_fit', v); } catch (x) {} boxOf()?.classList.toggle('lv-cover', v === 'cover'); paint(); toast(v === 'cover' ? '⤢ Plein écran' : '⤡ Image entière'); };
    paint(); return b;
  }
  // derrière l'image : la même vidéo, floue, pour remplir les bandes sur les côtés
  function blurBg(vid) {
    const bg = el('video', { class: 'lv-video-bg', autoplay: true, playsinline: true, muted: true, 'aria-hidden': 'true' });
    const sync = () => { if (vid.srcObject && bg.srcObject !== vid.srcObject) { bg.srcObject = vid.srcObject; bg.play().catch(() => {}); } bg.classList.toggle('mirror', vid.classList.contains('mirror')); };
    vid.addEventListener('loadedmetadata', sync); vid.addEventListener('playing', sync); setTimeout(sync, 300);
    return bg;
  }
  // ================= 🔴 LIVE : celui qui filme =================
  let L = null; // { id, host, stream, peers: Map(sid -> pc), ui }
  async function preLive() {
    if (state.me.isGuest) return toast('Inscris-toi pour faire un live');
    if (L) return;
    let stream, facing = 'user';
    const getCam = async () => { stream?.getTracks().forEach(t => t.stop()); stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 }, resizeMode: 'none' }, audio: { echoCancellation: true, noiseSuppression: true } }); vid.srcObject = stream; vid.classList.toggle('mirror', facing === 'user'); };
    const vid = el('video', { class: 'lv-video mirror', autoplay: true, playsinline: true, muted: true });
    const title = el('input', { class: 'input lv-title', maxlength: 80, placeholder: 'Titre de ton live (ex : On discute 🎤)' });
    const shut = () => { stream?.getTracks().forEach(t => t.stop()); box.remove(); };
    const box = el('div', { class: 'lv lv-pre' + fitCls() }, blurBg(vid), vid,
      el('div', { class: 'lv-top' }, el('button', { type: 'button', class: 'ck-ico', onclick: shut }, '✕'), el('b', {}, '🔴 Lancer un live'), el('div', { class: 'lv-tools' }, fitBtn(() => box), el('button', { type: 'button', class: 'ck-ico', title: 'Retourner la caméra', onclick: async () => { facing = facing === 'user' ? 'environment' : 'user'; try { await getCam(); } catch (e) {} } }, '🔄'))),
      el('div', { class: 'lv-pre-b' }, title, el('p', { class: 'lv-hint' }, 'Tout le monde sera prévenu. Jusqu\'à 25 spectateurs. Respecte le règlement : la modération peut arrêter un live.'),
        el('button', { type: 'button', class: 'btn btn-primary lv-go', onclick: async () => {
          socket.emit('live_start', { title: title.value }, r => {
            if (!r?.ok) return toast(r?.error || 'Impossible de lancer le live');
            box.remove(); host(r.live, stream, r.gifts);
          });
        } }, '🔴 Lancer le live')));
    document.body.append(box);
    try { await getCam(); } catch (e) { shut(); toast('📷 Autorise la caméra et le micro pour faire un live'); }
  }
  async function host(live, stream, gifts) {
    const ice = await ICE();
    const vid = el('video', { class: 'lv-video mirror', autoplay: true, playsinline: true, muted: true });
    vid.srcObject = stream;
    L = { id: live.id, host: true, stream, peers: new Map(), gifts };
    const ui = liveUI(live, vid, true);
    L.ui = ui;
    socket.on('live_viewer', L.onViewer = async ({ id, sid }) => {
      if (!L || id !== L.id) return;
      const pc = new RTCPeerConnection({ iceServers: ice });
      L.peers.set(sid, pc);
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      pc.onicecandidate = e => e.candidate && socket.emit('live_signal', { id, to: sid, data: { cand: e.candidate } });
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      socket.emit('live_signal', { id, to: sid, data: { sdp: pc.localDescription } });
      // on limite le débit pour que ton téléphone tienne avec plusieurs spectateurs
      pc.getSenders().forEach(s => { if (s.track?.kind !== 'video') return; const p = s.getParameters(); p.encodings = p.encodings?.length ? p.encodings : [{}]; p.encodings[0].maxBitrate = 700000; s.setParameters(p).catch(() => {}); });
    });
    socket.on('live_viewer_left', L.onLeft = ({ id, sid }) => { if (!L || id !== L.id) return; L.peers.get(sid)?.close(); L.peers.delete(sid); });
    socket.on('live_signal', L.onSignal = async ({ id, from, data }) => {
      if (!L || id !== L.id) return; const pc = L.peers.get(from); if (!pc) return;
      try { if (data.sdp) await pc.setRemoteDescription(data.sdp); else if (data.cand) await pc.addIceCandidate(data.cand); } catch (e) {}
    });
  }
  // ================= 🔴 LIVE : un spectateur =================
  async function watch(id) {
    if (L) return toast(L.host ? 'Termine ton live d\'abord' : 'Tu regardes déjà un live');
    stopMusic(); feed?.querySelectorAll('video').forEach(v => v.pause());
    const ice = await ICE(); // avant de rejoindre : l'offre vidéo arrive très vite
    socket.emit('live_join', id, r => {
      if (!r?.ok) return toast(r?.error || 'Ce live est terminé');
      const vid = el('video', { class: 'lv-video', autoplay: true, playsinline: true });
      L = { id: r.live.id, host: false, pc: null, gifts: r.gifts };
      const ui = liveUI(r.live, vid, false, r.chat);
      L.ui = ui;
      socket.on('live_signal', L.onSignal = async ({ id: lid, from, data }) => {
        if (!L || lid !== L.id) return;
        if (data.sdp?.type === 'offer') {
          L.pc?.close();
          const pc = L.pc = new RTCPeerConnection({ iceServers: ice });
          pc.ontrack = e => { if (vid.srcObject !== e.streams[0]) { vid.srcObject = e.streams[0]; vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}); ui.unmute(); }); ui.loaded(); } };
          pc.onicecandidate = e => e.candidate && socket.emit('live_signal', { id: lid, to: from, data: { cand: e.candidate } });
          pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') ui.status('📡 Connexion difficile… on réessaie'); };
          await pc.setRemoteDescription(data.sdp);
          const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
          socket.emit('live_signal', { id: lid, to: from, data: { sdp: pc.localDescription } });
        } else if (data.cand && L.pc) { try { await L.pc.addIceCandidate(data.cand); } catch (e) {} }
      });
    });
  }

  // ================= l'écran d'un live (le même pour celui qui filme et les spectateurs) =================
  function liveUI(live, vid, isHost, chat0 = []) {
    const msgs = el('div', { class: 'lv-chat' });
    const stats = el('div', { class: 'lv-stats' });
    const hearts = el('div', { class: 'lv-hearts' });
    const giftBar = el('div', { class: 'lv-giftshow' });
    const status = el('div', { class: 'lv-status' }, isHost ? '' : '⏳ Connexion au live…');
    const input = el('input', { class: 'input', placeholder: isHost ? 'Écris à tes spectateurs…' : 'Écris un message…', maxlength: 200, enterkeyhint: 'send' });
    let n = { viewers: live.viewers, hearts: live.hearts, gifts: live.gifts };
    const paintStats = () => stats.replaceChildren(el('span', { class: 'lv-badge' }, 'LIVE'), el('span', {}, '👁 ' + fmt(n.viewers)), el('span', {}, '❤ ' + fmt(n.hearts)), isHost && n.gifts ? el('span', {}, '💰 ' + fmt(n.gifts)) : null);
    paintStats();
    const addMsg = m => {
      const row = el('div', { class: 'lv-msg' + (m.sys ? ' sys' : '') + (m.host ? ' host' : '') + (m.gift ? ' lv-msg-gift' : '') }, LC.avatar(m.user), el('div', {}, el('b', { style: `color:${m.user?.color || '#fff'}` }, m.user?.username || ''), m.host ? el('em', {}, ' animateur') : null, ' ', el('span', {}, m.text)));
      msgs.append(row); while (msgs.children.length > 60) msgs.firstChild.remove();
      msgs.scrollTop = msgs.scrollHeight;
    };
    chat0.forEach(addMsg);
    const send = () => { const t = input.value.trim(); if (!t) return; input.value = ''; socket.emit('live_chat', { id: live.id, text: t }, r => r?.error && toast(r.error)); };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    // 💗 tapoter l'écran
    let pend = 0, pt = null;
    const flyHeart = (color, x) => {
      if (hearts.childElementCount > 60) return;
      const h = el('i', { class: 'lv-heart', style: `--c:${color};--x:${(x ?? Math.random() * 60 - 30).toFixed(0)}px;--d:${(2.2 + Math.random() * 1.4).toFixed(2)}s;--s:${(0.8 + Math.random() * 0.7).toFixed(2)}` }, '❤');
      hearts.append(h); setTimeout(() => h.remove(), 3700);
    };
    const tap = e => {
      if (e.target.closest('button,input,.lv-chat,.lv-bottom,.lv-top,.ck-sheet')) return;
      flyHeart(state.me.color || '#ff4f8b');
      const r = box.getBoundingClientRect(), b = el('i', { class: 'lv-tapb', style: `left:${e.clientX - r.left}px;top:${e.clientY - r.top}px` }, '❤'); box.append(b); setTimeout(() => b.remove(), 700);
      n.hearts++; paintStats();
      pend++; if (!pt) pt = setTimeout(() => { socket.emit('live_tap', { id: live.id, n: Math.min(10, pend) }); pend = 0; pt = null; }, 250);
    };
    const giftBtn = isHost ? null : el('button', { type: 'button', class: 'lv-btn', 'aria-label': 'Cadeaux', onclick: () => gifts() }, '🎁');
    const box = el('div', { class: 'lv' + (isHost ? ' lv-host' : '') + fitCls() }, blurBg(vid), vid, hearts, giftBar,
      el('div', { class: 'lv-top' },
        el('div', { class: 'lv-host-chip' }, LC.avatar(live.host), el('div', {}, el('b', {}, live.host.username), el('small', {}, live.title))),
        stats,
        fitBtn(() => box),
        !isHost && LC.rank(state.me) >= 1 ? el('button', { type: 'button', class: 'ck-ico lv-stop', title: 'Arrêter ce live (modération)', onclick: () => { if (confirm(`Arrêter le live de ${live.host.username} ?`)) socket.emit('live_stop', live.id); } }, '⛔') : null,
        el('button', { type: 'button', class: 'ck-ico', 'aria-label': isHost ? 'Terminer le live' : 'Quitter', onclick: () => (isHost ? (confirm('Terminer ton live ?') && socket.emit('live_end', live.id)) : leave()) }, '✕')),
      status,
      el('div', { class: 'lv-bottom' }, msgs, el('div', { class: 'lv-send' }, input, giftBtn, el('button', { type: 'button', class: 'lv-btn lv-tapbtn', 'aria-label': 'Envoyer des cœurs', onclick: e => { const r = e.target.getBoundingClientRect(); tap({ target: box, clientX: r.left + r.width / 2, clientY: r.top - 20 }); } }, '❤'))));
    box.addEventListener('pointerdown', tap);
    document.body.append(box); document.body.classList.add('lv-open');
    // les événements du live
    const on = (ev, fn) => { socket.on(ev, fn); L.offs = (L.offs || []).concat([[ev, fn]]); };
    on('live_chat', m => { if (m.id === live.id) addMsg(m); });
    on('live_count', c => { if (c.id !== live.id) return; n.viewers = c.viewers; n.hearts = Math.max(n.hearts, c.hearts); n.gifts = c.gifts; paintStats(); });
    on('live_hearts', ({ id, list }) => { if (id !== live.id) return; for (const h of list) { if (h.uid === state.me.id) continue; for (let i = 0; i < Math.min(h.n, 6); i++) setTimeout(() => flyHeart(h.c), i * 90); n.hearts += h.n; } paintStats(); });
    on('live_gift', ({ id, user, gift }) => {
      if (id !== live.id) return;
      addMsg({ user, text: `a envoyé ${gift.icon} ${gift.name}`, gift: true });
      const big = el('div', { class: 'lv-gift-big' + (gift.price >= 100 ? ' huge' : '') }, el('div', { class: 'lv-gift-ico' }, gift.icon), el('div', { class: 'lv-gift-who' }, LC.avatar(user), el('b', {}, user.username), el('span', {}, ` · ${gift.name}`)));
      giftBar.append(big); setTimeout(() => big.remove(), gift.price >= 100 ? 4200 : 2800);
      if (gift.price >= 50) for (let i = 0; i < 14; i++) setTimeout(() => flyHeart('#ffd23f'), i * 60);
    });
    on('live_ended', e => {
      if (e.id !== live.id) return;
      const s = L; cleanup();
      const end = el('div', { class: 'lv lv-end' }, el('div', { class: 'lv-end-in' }, el('div', { class: 'lv-end-ico' }, '🎬'), el('h2', {}, isHost ? 'Ton live est terminé' : 'Le live est terminé'), el('p', {}, e.why),
        el('div', { class: 'lv-end-stats' }, el('div', {}, el('b', {}, fmt(e.hearts)), el('small', {}, '❤ cœurs')), el('div', {}, el('b', {}, fmt(e.gifts)), el('small', {}, '💰 en cadeaux'))),
        isHost && e.gifts ? el('p', { class: 'lv-hint' }, `Tu as gagné ${Math.floor(e.gifts * 0.8)} pièces grâce aux cadeaux 🎉`) : null,
        el('button', { type: 'button', class: 'btn btn-primary', onclick: () => end.remove() }, 'OK')));
      document.body.append(end); void s;
    });
    function gifts() {
      const sh = el('div', { class: 'ck-sheet' });
      sh.append(el('div', { class: 'ck-sheet-in' }, el('div', { class: 'ck-sheet-h' }, el('b', {}, '🎁 Envoyer un cadeau'), el('span', { class: 'lv-coins' }, '💰 ' + (state.me.coins ?? document.querySelector('.coins-n')?.textContent ?? '')), el('button', { type: 'button', class: 'ck-ico', onclick: () => sh.remove() }, '✕')),
        el('div', { class: 'lv-gifts' }, ...(L.gifts || []).map(g => el('button', { type: 'button', class: 'lv-gift', onclick: () => socket.emit('live_gift', { id: live.id, gift: g.id }, r => { if (r?.error) toast(r.error); else sh.remove(); }) }, el('span', {}, g.icon), el('b', {}, g.name), el('small', {}, '💰 ' + g.price)))),
        el('p', { class: 'lv-hint' }, `${live.host.username} reçoit 80 % des pièces de tes cadeaux 💝`)));
      sh.addEventListener('click', e => { if (e.target === sh) sh.remove(); });
      box.append(sh);
    }
    function cleanup() {
      if (!L) return;
      for (const [ev, fn] of L.offs || []) socket.off(ev, fn);
      if (L.onSignal) socket.off('live_signal', L.onSignal);
      if (L.onViewer) socket.off('live_viewer', L.onViewer);
      if (L.onLeft) socket.off('live_viewer_left', L.onLeft);
      L.peers?.forEach(pc => pc.close()); L.pc?.close();
      L.stream?.getTracks().forEach(t => t.stop());
      box.remove(); document.body.classList.remove('lv-open'); L = null;
      if (current && root) activate(current, true);
    }
    function leave() { socket.emit('live_leave', live.id); cleanup(); }
    return {
      loaded: () => status.replaceChildren(), status: t => status.replaceChildren(t), leave, cleanup,
      unmute: () => status.replaceChildren(el('button', { type: 'button', class: 'btn btn-sm', onclick: () => { vid.muted = false; vid.play().catch(() => {}); status.replaceChildren(); } }, '🔊 Touche pour le son')),
    };
  }
  // si la page se ferme pendant un live, le serveur arrête tout seul (déconnexion)

  // un lien « /chat#clip=12 » ouvre directement ce clip
  const fromHash = () => { const m = /clip=(\d+)/.exec(location.hash); if (m) { history.replaceState(null, '', location.pathname); setTimeout(() => open({ clip: Number(m[1]) }), 1500); } };
  fromHash(); window.addEventListener('hashchange', fromHash);
  // au démarrage : y a-t-il des lives en cours ? (pour la pastille rouge)
  setTimeout(() => socket.emit('live_list', r => { lives = r?.lives || []; BNav?.liveDot?.(lives.some(x => x.host?.id !== state.me?.id)); }), 2500);
  return { open, close, watch, preLive, compose, isOpen: () => !!root };
})();
window.Clips = Clips;
