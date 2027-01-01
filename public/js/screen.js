// The Paradise — 🖥️ « Mon écran » : un petit écran à soi, à ouvrir quand on veut depuis n'importe quel salon,
// pour écouter de la musique ou regarder la télé. On peut le réduire, le déplacer (doigt ou souris) et le fermer.
const Screen = (() => {
  const GENRES = [
    ['🪩 Remix 80', 'remix années 80 hits'], ['📼 Années 80', 'tubes années 80'], ['💿 Années 90', 'tubes années 90'], ['💽 Années 2000', 'tubes années 2000'],
    ['🔥 Hits du moment', 'hits du moment 2027'], ['🎤 Rap FR', 'rap français hits'], ['🌴 Zouk & Kompa', 'zouk kompa hits'], ['💃 Latino', 'reggaeton hits'],
    ['🎸 Rock', 'rock classics hits'], ['🎹 Électro', 'electro dance hits'], ['☕ Chill', 'lofi chill music'], ['🇫🇷 Variété', 'variété française tubes'],
  ];
  const $s = sel => wrap.querySelector(sel);
  const store = (k, v) => { try { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) {} };
  const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  let wrap = null, tab = read('lc_scr_tab', 'music'), mini = false, list = [], idx = -1, timer = null, hls = null, dragged = false;
  let pos = read('lc_scr_pos', {}) || {};

  function build() {
    wrap = document.createElement('div');
    wrap.className = 'scr'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-label', 'Mon écran');
    wrap.innerHTML = `
      <div class="scr-top">
        <b class="scr-title">🖥️ Mon écran</b>
        <div class="scr-tabs" role="tablist"><button type="button" data-tab="music">🎵 Musique</button><button type="button" data-tab="tv">📺 TV</button></div>
        <button type="button" class="scr-min" title="Réduire" aria-label="Réduire">▁</button>
        <button type="button" class="scr-x" title="Fermer" aria-label="Fermer">✕</button>
      </div>
      <div class="scr-screen"><div class="scr-empty">Choisis une musique ou une chaîne 👇</div></div>
      <div class="scr-now"><button type="button" class="scr-prev" title="Précédente">⏮</button><span></span><button type="button" class="scr-next" title="Suivante">⏭</button></div>
      <div class="scr-panel"></div>`;
    document.body.append(wrap);
    wrap.querySelectorAll('.scr-tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
    $s('.scr-min').onclick = e => { e.stopPropagation(); setMini(!mini); };
    $s('.scr-x').onclick = e => { e.stopPropagation(); close(); };
    $s('.scr-prev').onclick = () => playAt(idx - 1);
    $s('.scr-next').onclick = () => playAt(idx + 1);
    wrap.addEventListener('click', e => { if (dragged) { dragged = false; return; } if (mini && !e.target.closest('button')) setMini(false); });
    drag();
    addEventListener('resize', () => wrap && place());
  }

  // ---------- 🎵 Musique ----------
  function musicPanel() {
    const p = $s('.scr-panel');
    p.innerHTML = `<form class="scr-search"><input type="search" maxlength="80" placeholder="🔎 Une chanson, un artiste…" aria-label="Chercher une musique"><button type="submit">OK</button></form>
      <div class="scr-chips">${GENRES.map(([l, q]) => `<button type="button" data-q="${q}">${l}</button>`).join('')}</div><div class="scr-list"></div>`;
    p.querySelector('form').onsubmit = e => { e.preventDefault(); const q = p.querySelector('input').value.trim(); if (q) search(q); };
    p.querySelectorAll('.scr-chips button').forEach(b => b.onclick = () => { p.querySelectorAll('.scr-chips button').forEach(x => x.classList.toggle('on', x === b)); search(b.dataset.q, true); });
    if (list.length && tab === 'music') showList();
  }
  async function search(q, autoplay) {
    const box = $s('.scr-list'); box.innerHTML = '<p class="scr-hint">🎶 Je cherche…</p>';
    const r = await fetch('/api/screen/music?q=' + encodeURIComponent(q)).then(x => x.json()).catch(() => ({ results: [], error: 'Pas de réseau' }));
    list = r.results || [];
    if (!list.length) { box.innerHTML = `<p class="scr-hint">${r.error || 'Rien trouvé 😕'}</p>`; return; }
    showList();
    if (autoplay) playAt(0);
  }
  function showList() {
    const box = $s('.scr-list'); if (!box) return;
    box.replaceChildren(...list.map((t, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'scr-item' + (i === idx ? ' on' : '');
      b.innerHTML = `<img loading="lazy" alt="" src="https://i.ytimg.com/vi/${t.videoId}/mqdefault.jpg"><span></span><small>${Math.floor(t.duration / 60)}:${String(t.duration % 60).padStart(2, '0')}</small>`;
      b.querySelector('span').textContent = t.title;
      b.onclick = () => playAt(i);
      return b;
    }));
  }
  function playAt(i) {
    if (!list.length) return;
    idx = (i + list.length) % list.length;
    const t = list[idx];
    stopMedia();
    const f = document.createElement('iframe');
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.title = t.title;
    f.src = `https://www.youtube-nocookie.com/embed/${t.videoId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3`;
    screenEl().prepend(f);
    nowPlaying('🎵 ' + t.title, true);
    timer = setTimeout(() => playAt(idx + 1), (t.duration + 2) * 1000); // la suivante s'enchaîne toute seule
    wrap.querySelectorAll('.scr-item').forEach((b, k) => b.classList.toggle('on', k === idx));
  }

  // ---------- 📺 TV ----------
  async function tvPanel() {
    const p = $s('.scr-panel');
    p.innerHTML = `<div class="scr-search"><select aria-label="Pays"><option value="FR">🇫🇷 France</option></select><input type="search" maxlength="40" placeholder="🔎 Une chaîne…" aria-label="Chercher une chaîne"></div><div class="scr-list"><p class="scr-hint">📺 Chargement des chaînes…</p></div>`;
    const sel = p.querySelector('select'), inp = p.querySelector('input');
    const d = await fetch('/api/tv/countries').then(x => x.json()).catch(() => null);
    if (tab !== 'tv' || !wrap) return;
    if (d?.countries?.length) {
      const last = read('lc_scr_country', 'FR');
      sel.innerHTML = d.countries.map(c => `<option value="${c.code}">${c.flag || ''} ${c.name} (${c.count})</option>`).join('');
      sel.value = d.countries.some(c => c.code === last) ? last : d.countries[0].code;
    }
    let t = null;
    const load = async () => {
      store('lc_scr_country', sel.value);
      const r = await fetch(`/api/tv/channels?country=${sel.value}&q=${encodeURIComponent(inp.value.trim())}`).then(x => x.json()).catch(() => ({ channels: [] }));
      const box = $s('.scr-list'); if (!box || tab !== 'tv') return;
      if (!r.channels?.length) { box.innerHTML = `<p class="scr-hint">${d?.total === 0 ? 'Les chaînes se préparent, réessaie dans quelques minutes.' : 'Aucune chaîne trouvée.'}</p>`; return; }
      box.replaceChildren(...r.channels.map(c => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'scr-item tv';
        b.innerHTML = `<img loading="lazy" alt="" referrerpolicy="no-referrer"><span></span>`;
        const img = b.querySelector('img'); if (c.logo) img.src = c.logo; else img.remove();
        img.onerror = () => img.remove();
        b.querySelector('span').textContent = `${c.flag || ''} ${c.name}`;
        b.onclick = () => { wrap.querySelectorAll('.scr-item').forEach(x => x.classList.toggle('on', x === b)); playTv(c.id); };
        return b;
      }));
    };
    sel.onchange = load; inp.oninput = () => { clearTimeout(t); t = setTimeout(load, 300); };
    load();
  }
  async function playTv(id) {
    stopMedia(); list = []; idx = -1;
    const ch = await fetch('/api/tv/stream/' + encodeURIComponent(id)).then(x => x.json()).catch(() => null);
    if (!ch?.url || !wrap) return toast('Cette chaîne ne marche pas pour le moment');
    const v = document.createElement('video');
    v.playsInline = true; v.controls = true; v.autoplay = true;
    screenEl().prepend(v);
    nowPlaying(`📺 ${ch.flag || ''} ${ch.name}`, false);
    const urls = [ch.url, ...(ch.alts || [])]; let n = 0;
    const fail = () => { if (++n < urls.length) return attempt(); if (v.isConnected) { stopMedia(); nowPlaying('😕 Cette chaîne ne marche pas pour le moment, essaie une autre', false); } };
    const attempt = async () => {
      if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
      if (v.canPlayType('application/vnd.apple.mpegurl')) { v.src = urls[n]; v.onerror = fail; }
      else {
        const Hls = await Tv.loadHls().catch(() => null);
        if (!Hls?.isSupported()) return toast('Ton navigateur ne peut pas lire la télé');
        hls = new Hls({ enableWorker: true, manifestLoadingMaxRetry: 2, levelLoadingMaxRetry: 2 });
        hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) fail(); });
        hls.loadSource(urls[n]); hls.attachMedia(v);
      }
      v.play().catch(() => {});
    };
    attempt();
  }

  // ---------- L'écran ----------
  const screenEl = () => $s('.scr-screen');
  function stopMedia() {
    clearTimeout(timer); timer = null;
    if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
    wrap?.querySelectorAll('.scr-screen iframe, .scr-screen video').forEach(m => { if (m.tagName === 'VIDEO') { m.pause(); m.removeAttribute('src'); m.load(); } m.remove(); });
    if (wrap) { $s('.scr-empty').hidden = false; nowPlaying('', false); }
  }
  function nowPlaying(text, skip) {
    $s('.scr-empty').hidden = !!text && !text.startsWith('😕');
    $s('.scr-now span').textContent = text;
    wrap.classList.toggle('has-skip', !!skip);
    wrap.classList.toggle('playing', !!text);
  }
  function setTab(t) {
    tab = t; store('lc_scr_tab', t);
    wrap.querySelectorAll('.scr-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    t === 'tv' ? tvPanel() : musicPanel();
  }
  function setMini(v) {
    mini = v; wrap.classList.toggle('mini', v);
    $s('.scr-min').textContent = v ? '⤢' : '▁'; $s('.scr-min').title = v ? 'Agrandir' : 'Réduire';
    requestAnimationFrame(place);
  }
  // ✋ déplacer : le petit écran en entier, le grand par sa barre du haut. La place est gardée.
  function place() {
    const p = pos[mini ? 'mini' : 'big'];
    if (!p) { wrap.style.left = wrap.style.top = ''; wrap.classList.remove('moved'); return; }
    const w = wrap.offsetWidth, h = wrap.offsetHeight;
    wrap.style.left = Math.min(Math.max(4, p.x * innerWidth), innerWidth - Math.min(w, innerWidth) - 4) + 'px';
    wrap.style.top = Math.min(Math.max(4, p.y * innerHeight), Math.max(4, innerHeight - Math.min(h, 120) - 4)) + 'px';
    wrap.classList.add('moved');
  }
  function drag() {
    wrap.addEventListener('pointerdown', e => {
      if (e.button > 0 || e.target.closest('button, input, select, a, video, iframe, .scr-panel')) return;
      if (!mini && !e.target.closest('.scr-top')) return;
      const sx = e.clientX, sy = e.clientY, r = wrap.getBoundingClientRect();
      let moving = false;
      const move = ev => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moving && Math.hypot(dx, dy) < 6) return;
        if (!moving) { moving = true; wrap.classList.add('dragging'); }
        ev.preventDefault();
        pos[mini ? 'mini' : 'big'] = { x: (r.left + dx) / innerWidth, y: (r.top + dy) / innerHeight };
        place();
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        wrap.classList.remove('dragging');
        if (moving) { dragged = true; setTimeout(() => { dragged = false; }, 50); store('lc_scr_pos', pos); }
      };
      addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
  }
  function open() {
    if (!wrap) build();
    wrap.hidden = false; setMini(false); setTab(tab);
    document.getElementById('screenBtn')?.classList.add('on');
    requestAnimationFrame(() => wrap.classList.add('in'));
  }
  function close() {
    if (!wrap) return;
    stopMedia(); list = []; idx = -1;
    wrap.remove(); wrap = null;
    document.getElementById('screenBtn')?.classList.remove('on');
  }
  document.getElementById('screenBtn')?.addEventListener('click', () => (wrap && !wrap.hidden ? (mini ? setMini(false) : close()) : open()));
  return { open, close };
})();
