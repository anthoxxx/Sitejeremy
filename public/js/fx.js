// The Paradise — 💥 le bruit de verre qui casse quand on touche l'écran, et 🫧⚽ des bulles et des balles qui bougent quand on secoue le téléphone
// Tout est dessiné sur une couche transparente par-dessus le site (elle ne bloque pas les clics) et coupé dans la Ville et les jeux 3D.
// Le son du verre est fabriqué par le navigateur (pas de fichier). Les réglages sont dans le menu (💥 et 🫧).
const Fx = (() => {
  const ls = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  let glassOn = ls('lc_glass', '1') === '1';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const busy = () => document.body.classList.contains('island-open') || window.Casino?.active?.() || window.Bowling?.active?.() || window.LaserGame?.active?.() || window.Outfits?.isOpen?.() || window.Garage?.isOpen?.() || document.hidden;
  const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.className = 'fx-layer'; cv.setAttribute('aria-hidden', 'true');
  let W = 0, H = 0, DPR = 1, raf = 0;
  const fit = () => { DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR; g.setTransform(DPR, 0, 0, DPR, 0, 0); };
  // ---------- 🔊 les sons ----------
  let AC = null;
  const ac = () => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; } catch (e) { return null; } };
  const noise = (C, dur) => { const n = Math.max(1, Math.round(C.sampleRate * dur)), b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b; };
  function glassSound(k = 1) {
    const C = ac(); if (!C) return; const t = C.currentTime, out = C.createGain(); out.gain.value = .55 * k; out.connect(C.destination);
    // le choc
    { const s = C.createBufferSource(), f = C.createBiquadFilter(), v = C.createGain(); s.buffer = noise(C, .09); f.type = 'highpass'; f.frequency.value = 1800; v.gain.setValueAtTime(.9, t); v.gain.exponentialRampToValueAtTime(.001, t + .09); s.connect(f).connect(v).connect(out); s.start(t); }
    // le verre qui s'émiette (un souffle aigu qui s'éteint)
    { const s = C.createBufferSource(), f = C.createBiquadFilter(), v = C.createGain(); s.buffer = noise(C, .7); f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 1.2; v.gain.setValueAtTime(.0001, t); v.gain.exponentialRampToValueAtTime(.35, t + .02); v.gain.exponentialRampToValueAtTime(.001, t + .65); s.connect(f).connect(v).connect(out); s.start(t); }
    // les éclats qui tintent en retombant
    const n = 10 + Math.floor(Math.random() * 8);
    for (let i = 0; i < n; i++) { const o = C.createOscillator(), v = C.createGain(), at = t + .01 + Math.random() * .42, f = 2400 + Math.random() * 5200, d = .04 + Math.random() * .22;
      o.type = Math.random() < .5 ? 'sine' : 'triangle'; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(f * (.97 + Math.random() * .05), at + d);
      v.gain.setValueAtTime(.0001, at); v.gain.exponentialRampToValueAtTime(.08 + Math.random() * .12, at + .004); v.gain.exponentialRampToValueAtTime(.0001, at + d); o.connect(v).connect(out); o.start(at); o.stop(at + d + .02); }
  }
  function popSound(big) { const C = ac(); if (!C) return; const t = C.currentTime, o = C.createOscillator(), v = C.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(big ? 380 : 700, t); o.frequency.exponentialRampToValueAtTime(big ? 120 : 1400, t + .08);
    v.gain.setValueAtTime(.0001, t); v.gain.exponentialRampToValueAtTime(.35, t + .005); v.gain.exponentialRampToValueAtTime(.0001, t + .12); o.connect(v).connect(C.destination); o.start(t); o.stop(t + .14); }
  function bounceSound(s) { if (s < 260) return; const C = ac(); if (!C) return; const t = C.currentTime, o = C.createOscillator(), v = C.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(140 + Math.random() * 40, t); o.frequency.exponentialRampToValueAtTime(70, t + .09);
    v.gain.setValueAtTime(Math.min(.25, s / 4000), t); v.gain.exponentialRampToValueAtTime(.0001, t + .1); o.connect(v).connect(C.destination); o.start(t); o.stop(t + .12); }
  // ---------- 💥 les fissures ----------
  const cracks = [];
  function crack(x, y) {
    const lines = [], n = 9 + Math.floor(Math.random() * 6);
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + Math.random() * .4, len = 60 + Math.random() * 140, pts = [[x, y]]; let px = x, py = y, aa = a;
      for (let s = 0; s < 5; s++) { aa += (Math.random() - .5) * .5; const l = len / 5 * (.6 + Math.random() * .8); px += Math.cos(aa) * l; py += Math.sin(aa) * l; pts.push([px, py]); } lines.push(pts); }
    const rings = [18 + Math.random() * 10, 46 + Math.random() * 20].map(r => { const p = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; p.push([x + Math.cos(a) * r * (.8 + Math.random() * .4), y + Math.sin(a) * r * (.8 + Math.random() * .4)]); } return p; });
    cracks.push({ x, y, lines, rings, t0: performance.now() }); wake();
  }
  // ---------- 🫧⚽ les bulles et les balles ----------
  const KINDS = { bulle: { r: [26, 46], bounce: .55, drag: .985, float: -.35, icon: '🫧' }, balle: { r: [22, 30], bounce: .78, drag: .995, float: 1, icon: '⚽' }, plage: { r: [34, 42], bounce: .82, drag: .993, float: .8, icon: '🏐' }, disco: { r: [26, 34], bounce: .7, drag: .994, float: 1, icon: '🪩' } };
  const balls = [];
  let gx = 0, gy = 1, motionAsked = false, lastShake = 0;
  function add(kind) {
    const K = KINDS[kind] || KINDS.bulle, r = K.r[0] + Math.random() * (K.r[1] - K.r[0]);
    balls.push({ kind, r, x: r + Math.random() * (W - 2 * r), y: kind === 'bulle' ? H - r - 10 : r + 10, vx: (Math.random() - .5) * 600, vy: (Math.random() - .5) * 300, hue: Math.random() * 360, spin: 0 });
    if (balls.length > 40) balls.shift(); save(); askMotion(); wake();
  }
  const save = () => lsSet('lc_balls', JSON.stringify(balls.map(b => b.kind)));
  function clear() { balls.length = 0; save(); }
  function physics(dt) {
    const G = 1400;
    for (const b of balls) { const K = KINDS[b.kind]; b.vx += gx * G * K.float * dt; b.vy += gy * G * K.float * dt; b.vx *= K.drag; b.vy *= K.drag; b.x += b.vx * dt; b.y += b.vy * dt; b.spin += b.vx * dt / b.r;
      if (b.x < b.r) { b.x = b.r; bounceSound(Math.abs(b.vx)); b.vx = Math.abs(b.vx) * K.bounce; } if (b.x > W - b.r) { b.x = W - b.r; bounceSound(Math.abs(b.vx)); b.vx = -Math.abs(b.vx) * K.bounce; }
      if (b.y < b.r) { b.y = b.r; bounceSound(Math.abs(b.vy)); b.vy = Math.abs(b.vy) * K.bounce; } if (b.y > H - b.r) { b.y = H - b.r; bounceSound(Math.abs(b.vy)); b.vy = -Math.abs(b.vy) * K.bounce; } }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) { const a = balls[i], b = balls[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
      if (d > 0 && d < m) { const nx = dx / d, ny = dy / d, o = (m - d) / 2; a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o; const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (rv < 0) { const k = -rv * .9; a.vx -= nx * k; a.vy -= ny * k; b.vx += nx * k; b.vy += ny * k; } } }
  }
  function drawBall(b) {
    g.save(); g.translate(b.x, b.y);
    if (b.kind === 'bulle') { // une bulle de savon irisée
      const gr = g.createRadialGradient(-b.r * .3, -b.r * .35, b.r * .1, 0, 0, b.r); gr.addColorStop(0, 'rgba(255,255,255,.05)'); gr.addColorStop(.75, `hsla(${b.hue},100%,75%,.12)`); gr.addColorStop(.92, `hsla(${(b.hue + 120) % 360},100%,70%,.45)`); gr.addColorStop(1, `hsla(${(b.hue + 240) % 360},100%,80%,.65)`);
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, b.r, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(-b.r * .38, -b.r * .42, b.r * .2, b.r * .11, -.6, 0, 7); g.fill(); b.hue = (b.hue + .6) % 360;
    } else { g.rotate(b.spin); g.font = `${b.r * 2}px "Noto Color Emoji", "Apple Color Emoji", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(KINDS[b.kind].icon, 0, b.r * .08); }
    g.restore();
  }
  // ---------- la boucle ----------
  let last = 0, idleSince = 0;
  function wake() { if (!raf && !busy()) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  function loop(t) {
    raf = 0; if (busy()) { g.clearRect(0, 0, W, H); return; }
    const dt = Math.min(.033, (t - last) / 1000 || .016); last = t; g.clearRect(0, 0, W, H);
    // les fissures (elles s'effacent en 1,4 s)
    for (let i = cracks.length - 1; i >= 0; i--) { const c = cracks[i], k = (t - c.t0) / 1400; if (k > 1) { cracks.splice(i, 1); continue; }
      g.save(); g.globalAlpha = 1 - k * k; g.strokeStyle = 'rgba(255,255,255,.92)'; g.shadowColor = 'rgba(160,220,255,.9)'; g.shadowBlur = 6; g.lineWidth = 1.6; g.lineJoin = 'round';
      const grow = Math.min(1, (t - c.t0) / 90); for (const L of c.lines) { g.beginPath(); const n = Math.max(2, Math.round(L.length * grow)); L.slice(0, n).forEach(([x, y], j) => j ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
      g.lineWidth = 1; for (const R of c.rings) { g.beginPath(); R.forEach(([x, y], j) => j ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
      g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(c.x, c.y, 6, 0, 7); g.fill(); g.restore(); }
    if (balls.length) { physics(dt); balls.forEach(drawBall); }
    const moving = balls.some(b => Math.abs(b.vx) + Math.abs(b.vy) > 8);
    if (cracks.length || moving) idleSince = t; if (cracks.length || (balls.length && t - idleSince < 1500)) raf = requestAnimationFrame(loop); else if (balls.length) { balls.forEach(drawBall); }
  }
  // ---------- 📱 incliner et secouer le téléphone ----------
  function askMotion() {
    if (motionAsked) return; motionAsked = true;
    const go = () => addEventListener('devicemotion', e => { const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
      const o = (screen.orientation?.angle ?? window.orientation ?? 0) | 0, ax = -a.x / 9.8, ay = a.y / 9.8, [x, y] = o === 90 ? [ay, -ax] : o === -90 || o === 270 ? [-ay, ax] : o === 180 ? [-ax, -ay] : [ax, ay];
      gx = Math.max(-1, Math.min(1, x)); gy = Math.max(-1, Math.min(1, y));
      const j = e.acceleration, sh = j && j.x != null ? Math.hypot(j.x, j.y, j.z || 0) : 0;
      if (sh > 12 && performance.now() - lastShake > 120) { lastShake = performance.now(); for (const b of balls) { b.vx += (j.x > 0 ? -1 : 1) * (300 + Math.random() * 500) + (Math.random() - .5) * 300; b.vy += (Math.random() - .5) * 600; } }
      if (balls.length) wake(); });
    go(); // (on écoute tout de suite ; sur iPhone il faut en plus l'autorisation, demandée au premier toucher de l'écran)
    const ask = () => { try { if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') DeviceMotionEvent.requestPermission().then(r => { if (r !== 'granted') addEventListener('pointerdown', ask, { once: true }); }).catch(() => addEventListener('pointerdown', ask, { once: true })); } catch (e) {} };
    if (navigator.userActivation?.isActive) ask(); else addEventListener('pointerdown', ask, { once: true });
  }
  // ---------- 👆 toucher l'écran ----------
  const INTERACTIVE = 'a,button,input,textarea,select,label,[contenteditable],.btn,.msg,.list-item,.modal,.card,.phone,canvas:not(.fx-layer):not(.fluid-fx),video,iframe,[role=button]';
  let lastTap = 0;
  addEventListener('pointerdown', e => {
    if (busy()) return;
    // une bulle ou une balle sous le doigt : on la fait éclater (bulle) ou on la lance (balle)
    for (let i = balls.length - 1; i >= 0; i--) { const b = balls[i]; if (Math.hypot(e.clientX - b.x, e.clientY - b.y) < b.r + 6) {
      if (b.kind === 'bulle') { balls.splice(i, 1); popSound(false); save(); setTimeout(() => add('bulle'), 2500); } else { b.vy = -900 - Math.random() * 400; b.vx += (b.x - e.clientX) * 12; bounceSound(900); }
      wake(); return; } }
    if (!glassOn || e.button > 0 || e.target.closest?.(INTERACTIVE)) return;
    const now = performance.now(); if (now - lastTap < 350) return; lastTap = now;
    glassSound(); crack(e.clientX, e.clientY);
  }, { passive: true });
  // ---------- les réglages (menu) ----------
  function panel() {
    const row = (txt, on, fn) => el('label', { class: 'fx-row' }, el('span', {}, txt), el('input', { type: 'checkbox', checked: on, onchange: e => fn(e.target.checked) }));
    modal(el('h3', {}, '💥 Effets de l\'écran'),
      row('💥 Bruit de verre qui casse quand je touche l\'écran', glassOn, v => { glassOn = v; lsSet('lc_glass', v ? '1' : '0'); if (v) { glassSound(.7); crack(innerWidth / 2, innerHeight / 2); } }),
      window.FluidFx ? row('🌈 Traînée de couleur derrière la souris ou le doigt', FluidFx.on(), v => FluidFx.toggle(v)) : null,
      el('h4', { style: 'margin:14px 0 6px' }, '🫧 Bulles et balles'), el('p', { class: 'help' }, 'Ajoute-en autant que tu veux : sur téléphone, penche-le ou secoue-le et elles roulent de gauche à droite ! Touche une bulle pour l\'éclater, une balle pour la lancer.'),
      el('div', { class: 'fx-adds' }, ...Object.entries(KINDS).map(([k, K]) => el('button', { type: 'button', class: 'btn', onclick: () => { for (let i = 0; i < (k === 'bulle' ? 5 : 1); i++) add(k); } }, `+ ${K.icon} ${k === 'bulle' ? '5 bulles' : k === 'balle' ? 'Ballon' : k === 'plage' ? 'Volley' : 'Boule disco'}`)),
        el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => { clear(); toast('🧹 Plus de bulles ni de balles'); } }, '🧹 Tout enlever')),
      calm ? el('p', { class: 'help' }, 'ℹ️ Ton appareil demande de réduire les animations : la traînée de couleur reste coupée.') : null);
  }
  function start() {
    document.body.append(cv); fit(); addEventListener('resize', () => { fit(); wake(); });
    let saved = []; try { saved = JSON.parse(ls('lc_balls', '[]')) || []; } catch (e) {} saved.slice(0, 40).forEach(k => KINDS[k] && balls.push({ kind: k, r: KINDS[k].r[0], x: Math.random() * W, y: Math.random() * H, vx: 0, vy: 0, hue: Math.random() * 360, spin: 0 }));
    if (balls.length) { balls.forEach(b => { b.r = KINDS[b.kind].r[0] + Math.random() * (KINDS[b.kind].r[1] - KINDS[b.kind].r[0]); }); wake(); addEventListener('pointerdown', askMotion, { once: true }); }
    setInterval(() => { if (busy()) g.clearRect(0, 0, W, H); else if (balls.length && !raf) wake(); }, 1000);
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
  return { panel, add, clear, glass: () => glassOn };
})();
window.Fx = Fx;
