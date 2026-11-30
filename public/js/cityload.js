// The Paradise — 🏝️ l'écran de chargement de la Ville : la vidéo de plage paradisiaque de l'accueil, le bruit des vagues
// et des mouettes (le même son que sur l'accueil), une barre qui avance et des petites astuces.
// Il apparaît dès que la Ville 3D se prépare (classe « load3d » sur la Ville) et disparaît en fondu quand elle est prête.
(() => {
  const TIPS = [
    '🚗 Touche « Conduire » pour prendre ta voiture, et ⛽ fais le plein à la station-service',
    '📍 Le GPS trace la route jusqu\'au lieu que tu choisis',
    '😀 Le bouton « Émotes » : salue, danse, applaudis…',
    '📻 Le talkie-walkie : choisis un canal et maintiens pour parler',
    '🏠 Ta maison t\'attend : touche « Les maisons » pour y entrer',
    '🥤 Les distributeurs sont ouverts 24 h/24, les boutiques de 9 h à 20 h',
    '🍔 Pense à manger et à boire : regarde tes jauges en haut à gauche',
    '👗 Change de tenue à la boutique Paradise Mode',
  ];
  let box = null, aud = null, bar = null, tipEl = null, timer = null, shownAt = 0, prog = 0, muted = false, hideT = null, first = true;
  try { muted = localStorage.getItem('lc_home_sound') === '0'; } catch (e) {}
  const small = () => innerWidth < 760 || /2g|3g/.test(navigator.connection?.effectiveType || '');
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !!navigator.connection?.saveData;
  function sound(on) {
    if (on && !muted) { if (!aud) { aud = new Audio('/video/paradise-mer.mp3'); aud.loop = true; aud.volume = 0; }
      aud.play().catch(() => {}); fade(.7); }
    else if (aud) fade(0, () => aud.pause());
  }
  function fade(to, done) { if (!aud) return; clearInterval(aud._f); aud._f = setInterval(() => { const v = aud.volume + (to > aud.volume ? .05 : -.05); if (Math.abs(to - aud.volume) <= .05) { aud.volume = to; clearInterval(aud._f); done?.(); } else aud.volume = Math.max(0, Math.min(1, v)); }, 60); }
  function show(root) {
    clearTimeout(hideT); hideT = null;
    if (box?.isConnected) { box.classList.remove('out'); return; }
    shownAt = Date.now(); prog = 0;
    const v = el('video', { class: 'cl-video', muted: '', playsinline: '', loop: '', preload: 'auto', poster: '/video/paradise-poster.jpg' });
    v.muted = true; v.playsInline = true; if (!calm()) { v.autoplay = true; v.src = small() ? '/video/paradise-480.mp4' : '/video/paradise-720.mp4'; v.play?.().catch(() => {}); }
    const mute = el('button', { type: 'button', class: 'cl-sound', title: 'Bruit de la mer', onclick: () => { muted = !muted; try { localStorage.setItem('lc_home_sound', muted ? '0' : '1'); } catch (e) {} sound(!muted); mute.textContent = muted ? '🔇' : '🔊'; } }, muted ? '🔇' : '🔊');
    bar = el('i'); tipEl = el('p', { class: 'cl-tip' }, TIPS[Math.floor(Math.random() * TIPS.length)]);
    box = el('div', { class: 'cl-screen' }, v, el('div', { class: 'cl-dim' }),
      el('div', { class: 'cl-mid' }, el('div', { class: 'cl-logo' }, '🌴'), el('h2', {}, 'Bienvenue au Paradise'), el('p', { class: 'cl-sub' }, 'La Ville se prépare… le soleil, la plage, et tes amis t\'attendent'),
        el('div', { class: 'cl-bar' }, bar), tipEl), mute);
    root.append(box); sound(true);
    let k = 0; clearInterval(timer);
    timer = setInterval(() => { prog += (92 - prog) * .025; bar.style.width = prog.toFixed(1) + '%'; if (++k % 45 === 0) { tipEl.classList.add('swap'); setTimeout(() => { tipEl.textContent = TIPS[Math.floor(Math.random() * TIPS.length)]; tipEl.classList.remove('swap'); }, 300); } }, 100);
  }
  function hide() {
    if (!box?.isConnected || hideT) return;
    // on laisse au moins 2,5 s pour profiter de la plage
    const wait = Math.max(0, (first ? 2500 : 900) - (Date.now() - shownAt)); first = false;
    hideT = setTimeout(() => { hideT = null; clearInterval(timer); if (bar) bar.style.width = '100%'; const b = box; if (!b) return; setTimeout(() => { b.classList.add('out'); sound(false); setTimeout(() => { b.remove(); if (box === b) box = null; }, 900); }, 350); }, wait);
  }
  // on surveille la Ville : « load3d » = la 3D se prépare
  setInterval(() => {
    const root = window.Island?.isOpen?.() && window.Island.root?.();
    if (root && root.classList.contains('load3d')) show(root);
    else if (box) { if (!root) { clearInterval(timer); box.remove(); box = null; sound(false); } else hide(); }
  }, 150);
})();
