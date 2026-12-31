// The Paradise — 🪩 Le Réveillon : l'écran géant des remix années 80 s'ouvre tout seul le 31 décembre, avec le compte à rebours
// jusqu'à minuit. On peut le réduire (petit écran dans le coin, la musique continue) pour naviguer sur le site.
(() => {
  if (typeof socket === 'undefined') return;
  let st = null, skew = 0, wrap = null, frame = null, loaded = '', mini = false, sound = false, opened = false, party = false;
  const MINI_KEY = 'lc_nye_mini';
  const pad = n => String(n).padStart(2, '0');
  const elapsed = () => st?.track ? Math.max(0, Math.floor((Date.now() + skew - st.track.at) / 1000)) : 0;
  const left = () => st ? st.midnight - (Date.now() + skew) : 0;

  function build() {
    wrap = document.createElement('div');
    wrap.className = 'nye'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-label', 'Réveillon : écran géant');
    wrap.innerHTML = `
      <div class="nye-back"></div>
      <div class="nye-box">
        <div class="nye-top">
          <b class="nye-title">🪩 Réveillon 80's</b>
          <span class="nye-cd" aria-live="off"></span>
          <button type="button" class="nye-snd" title="Son">🔇</button>
          <button type="button" class="nye-min" title="Réduire">▁</button>
        </div>
        <div class="nye-screen"><div class="nye-wait">🎶 La musique arrive…</div><canvas class="nye-fx"></canvas><div class="nye-big"></div></div>
        <div class="nye-now"></div>
        <button type="button" class="nye-tap">🔊 Toucher pour mettre le son</button>
      </div>`;
    document.body.append(wrap);
    wrap.querySelector('.nye-min').onclick = e => { e.stopPropagation(); setMini(!mini); };
    wrap.querySelector('.nye-back').onclick = () => setMini(true);
    wrap.querySelector('.nye-snd').onclick = e => { e.stopPropagation(); setSound(!sound); };
    wrap.querySelector('.nye-tap').onclick = e => { e.stopPropagation(); setSound(true); };
    wrap.querySelector('.nye-box').addEventListener('click', e => { if (dragged) { dragged = false; return; } if (mini && !e.target.closest('button')) setMini(false); });
    drag();
    // le navigateur coupe le son tant qu'on n'a pas touché la page : au premier geste, on le met
    const first = () => { if (!sound && !localStorage.getItem('lc_nye_mute')) setSound(true); };
    for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, first, { once: true, capture: true });
  }
  // ✋ on peut déplacer l'écran (au doigt ou à la souris) : le petit écran n'importe où, le grand par sa barre du haut
  let dragged = false, pos = { mini: null, big: null };
  try { pos = { ...pos, ...JSON.parse(localStorage.getItem('lc_nye_pos') || '{}') }; } catch (e) {}
  function place() {
    const box = wrap.querySelector('.nye-box');
    if (mini) {
      box.style.transform = '';
      const p = pos.mini; if (!p) { wrap.style.left = wrap.style.top = wrap.style.right = wrap.style.bottom = ''; return; }
      const w = box.offsetWidth || 250, h = box.offsetHeight || 150;
      const x = Math.min(Math.max(4, p.x * innerWidth), innerWidth - w - 4), y = Math.min(Math.max(4, p.y * innerHeight), innerHeight - h - 4);
      Object.assign(wrap.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
    } else {
      wrap.style.left = wrap.style.top = wrap.style.right = wrap.style.bottom = '';
      const p = pos.big; box.style.transform = p ? `translate(${Math.round(p.dx * innerWidth)}px, ${Math.round(p.dy * innerHeight)}px)` : '';
    }
  }
  function drag() {
    const box = wrap.querySelector('.nye-box');
    box.addEventListener('pointerdown', e => {
      if (e.button > 0 || e.target.closest('button, iframe')) return;
      if (!mini && !e.target.closest('.nye-top')) return;
      const sx = e.clientX, sy = e.clientY, r = box.getBoundingClientRect(), start = pos.big || { dx: 0, dy: 0 };
      let moving = false;
      const move = ev => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moving && Math.hypot(dx, dy) < 6) return;
        if (!moving) { moving = true; wrap.classList.add('dragging'); try { box.setPointerCapture(e.pointerId); } catch (er) {} }
        ev.preventDefault();
        if (mini) pos.mini = { x: (r.left + dx) / innerWidth, y: (r.top + dy) / innerHeight };
        else {
          const lim = (v, size, scr) => Math.max(-(scr + size) / 2 + 60, Math.min((scr + size) / 2 - 60, v)); // il reste toujours un bout visible
          pos.big = { dx: lim(start.dx * innerWidth + dx, r.width, innerWidth) / innerWidth, dy: lim(start.dy * innerHeight + dy, r.height, innerHeight) / innerHeight };
        }
        place();
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        wrap.classList.remove('dragging');
        if (moving) { dragged = true; setTimeout(() => { dragged = false; }, 50); try { localStorage.setItem('lc_nye_pos', JSON.stringify(pos)); } catch (er) {} }
      };
      addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    addEventListener('resize', () => wrap && place());
  }
  function setMini(v) {
    mini = v; wrap.classList.toggle('mini', v); requestAnimationFrame(place);
    try { sessionStorage.setItem(MINI_KEY, v ? '1' : ''); } catch (e) {}
    wrap.querySelector('.nye-min').textContent = v ? '⤢' : '▁';
    wrap.querySelector('.nye-min').title = v ? 'Agrandir' : 'Réduire';
  }
  function setSound(v) {
    sound = v; try { v ? localStorage.removeItem('lc_nye_mute') : localStorage.setItem('lc_nye_mute', '1'); } catch (e) {}
    wrap.querySelector('.nye-snd').textContent = v ? '🔊' : '🔇';
    wrap.classList.toggle('muted', !v);
    loaded = ''; load();
  }
  function load() {
    const t = st?.track, scr = wrap.querySelector('.nye-screen');
    wrap.querySelector('.nye-wait').hidden = !!t;
    wrap.querySelector('.nye-now').textContent = t ? '🎵 ' + t.title : '';
    const key = t ? t.videoId + '|' + t.at + '|' + sound : '';
    if (key === loaded) return;
    loaded = key;
    frame?.remove(); frame = null;
    if (!t) return;
    frame = document.createElement('iframe');
    frame.allow = 'autoplay; encrypted-media; picture-in-picture';
    frame.title = 'Réveillon 80\'s';
    frame.src = `https://www.youtube-nocookie.com/embed/${t.videoId}?autoplay=1&playsinline=1&rel=0&controls=0&disablekb=1&modestbranding=1&iv_load_policy=3&mute=${sound ? 0 : 1}&start=${elapsed()}`;
    scr.prepend(frame);
  }
  // ⏳ le compte à rebours, et le grand « Bonne année » à minuit
  function tick() {
    if (!wrap || !st) return;
    const l = left(), cd = wrap.querySelector('.nye-cd'), big = wrap.querySelector('.nye-big');
    if (l > 0) {
      const s = Math.ceil(l / 1000);
      cd.textContent = `⏳ ${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` + (mini ? '' : ` avant ${st.year}`);
      if (s <= 10) { if (mini) setMini(false); big.textContent = s; big.className = 'nye-big on count'; void big.offsetWidth; }
      else if (s <= 60) { big.textContent = s; big.className = 'nye-big on soon'; }
      else big.className = 'nye-big';
    } else {
      cd.textContent = mini ? `🥂 ${st.year} !` : `🥂 Bonne année ${st.year} !`;
      if (l > -15 * 60e3) {
        if (!party) { party = true; if (mini) setMini(false); fireworks(); }
        big.innerHTML = `<span>🎆 BONNE ANNÉE 🎆</span><strong>${st.year}</strong>`; big.className = 'nye-big on happy';
      } else big.className = 'nye-big';
    }
  }
  function fireworks() {
    const c = wrap.querySelector('.nye-fx'); if (!c) return;
    const g = c.getContext('2d'); let parts = [], end = Date.now() + 60e3;
    const fit = () => { c.width = c.clientWidth * devicePixelRatio; c.height = c.clientHeight * devicePixelRatio; };
    fit(); addEventListener('resize', fit);
    const cols = ['#ffd76a', '#ff4f9a', '#6ae0ff', '#a6ff6a', '#ffffff', '#c38bff'];
    (function frameFx() {
      if (Date.now() > end) { g.clearRect(0, 0, c.width, c.height); return; }
      if (Math.random() < .06) { const x = c.width * (.15 + Math.random() * .7), y = c.height * (.15 + Math.random() * .45), col = cols[Math.random() * cols.length | 0];
        for (let i = 0; i < 70; i++) { const a = Math.random() * 6.283, v = (1 + Math.random() * 3.5) * devicePixelRatio; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, col }); } }
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'lighter';
      parts = parts.filter(p => (p.life -= .012) > 0);
      for (const p of parts) { p.x += p.vx; p.y += p.vy; p.vy += .04 * devicePixelRatio; g.globalAlpha = p.life; g.fillStyle = p.col; g.fillRect(p.x, p.y, 2.4 * devicePixelRatio, 2.4 * devicePixelRatio); }
      g.globalAlpha = 1; requestAnimationFrame(frameFx);
    })();
  }
  socket.on('nye', onState);
  // (l'état envoyé à la connexion a pu arriver avant que ce script soit chargé : on le redemande)
  const ask = () => socket.emit('nye_get', st0 => st0 && onState(st0));
  if (socket.connected) ask(); socket.on('connect', ask);
  function onState(s) {
    st = s; skew = (s?.serverNow || Date.now()) - Date.now();
    if (!s?.active) { if (wrap) { frame?.remove(); wrap.remove(); wrap = null; frame = null; loaded = ''; } return; }
    if (!wrap) {
      build();
      let m = false; try { m = sessionStorage.getItem(MINI_KEY) === '1'; } catch (e) {}
      setMini(m && opened); // à chaque arrivée sur le site, l'écran géant s'ouvre en grand
      opened = true;
      sound = false; wrap.classList.add('muted');
      requestAnimationFrame(() => wrap.classList.add('in'));
    }
    load(); tick();
  }
  setInterval(tick, 250);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && st?.active) socket.emit('nye_get', s => { if (s) { st = s; skew = s.serverNow - Date.now(); loaded = ''; load(); } }); });
})();
