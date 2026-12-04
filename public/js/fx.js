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
  const KINDS = { bulle: { r: [26, 46], bounce: .55, drag: .985, float: -.35, icon: '🫧' }, balle: { r: [22, 30], bounce: .78, drag: .995, float: 1, icon: '⚽' }, plage: { r: [34, 42], bounce: .82, drag: .993, float: .8, icon: '🏐' }, disco: { r: [26, 34], bounce: .7, drag: .994, float: 1, icon: '🪩' }, basket: { r: [21, 23], bounce: .72, drag: .997, float: 1, icon: '🏀' } };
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
    for (const b of balls) { if (b.held) continue; const K = KINDS[b.kind], dr = b.flying ? 1 : K.drag; b.vx += gx * G * K.float * dt; b.vy += gy * G * K.float * dt; b.vx *= dr; b.vy *= dr; b.x += b.vx * dt; b.y += b.vy * dt; b.spin += b.vx * dt / b.r;
      if (b.x < b.r) { b.x = b.r; bounceSound(Math.abs(b.vx)); b.vx = Math.abs(b.vx) * K.bounce; } if (b.x > W - b.r) { b.x = W - b.r; bounceSound(Math.abs(b.vx)); b.vx = -Math.abs(b.vx) * K.bounce; }
      if (b.y < b.r) { b.y = b.r; bounceSound(Math.abs(b.vy)); b.vy = Math.abs(b.vy) * K.bounce; } if (b.y > H - b.r) { b.y = H - b.r; bounceSound(Math.abs(b.vy)); b.vy = -Math.abs(b.vy) * K.bounce; b.flying = false; }
      if (b.kind === 'basket' && hoopOn) hoopPhysics(b); }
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
  // ---------- 🏀 le panier de basket ----------
  // un panier accroché à droite de l'écran : on lance le ballon d'un glissé du doigt (ou d'un simple toucher : il part tout seul vers le panier)
  let hoopOn = ls('lc_hoop', '0') === '1', score = 0, best = +ls('lc_hoop_best', '0') || 0, netK = 0, flash = null, drag = null;
  const hoop = () => { const R0 = W < 600 ? 30 : 38, bx = W - 16, rimY = Math.round(Math.max(170, H * .3)), rimR = bx - 6; return { R0, bx, rimY, rimR, rimL: rimR - 2 * R0, top: rimY - 86, bot: rimY + 16 }; };
  function hoopPhysics(b) {
    const h = hoop();
    for (const [px, py] of [[h.rimL, h.rimY], [h.rimR, h.rimY]]) { const dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy), m = b.r + 3;
      if (d > 0 && d < m) { const nx = dx / d, ny = dy / d; b.x = px + nx * m; b.y = py + ny * m; const vn = b.vx * nx + b.vy * ny; if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; } b.touched = true; bounceSound(Math.abs(vn) + 300); } }
    if (b.x + b.r > h.bx - 4 && b.y > h.top && b.y < h.bot && b.vx > 0) { b.x = h.bx - 4 - b.r; b.vx = -Math.abs(b.vx) * .6; b.touched = true; bounceSound(Math.abs(b.vx) + 300); }
    if (b.py != null && b.py < h.rimY && b.y >= h.rimY && b.vy > 0 && b.x > h.rimL + 3 && b.x < h.rimR - 3 && !b.scored) {
      b.scored = true; score++; netK = 1; const sw = !b.touched; if (score > best) { best = score; lsSet('lc_hoop_best', String(best)); }
      flash = { t: performance.now(), txt: sw ? 'SWISH ! 🔥' : score % 5 === 0 ? `${score} PANIERS ! 🎉` : 'PANIER ! 🏀' }; swishSound(); b.vx *= .4; }
    if (b.scored && netK === 1) pay(b.touched !== true);
    if (b.y > h.rimY + 60) b.scored = false;
    b.py = b.y;
  }
  // 💰 chaque panier rapporte des pièces (2, ou 3 pour un swish ; 50 paniers payés par jour)
  let capToast = false;
  function pay(sw) {
    if (typeof state === 'undefined' || !state.me || state.me.isGuest || typeof api !== 'function') return;
    api('/api/hoop/score', { method: 'POST', body: { swish: sw } }).then(r => { if (r.gain && flash) flash.txt += `  +${r.gain} 💰`; else if (r.capped && !capToast) { capToast = true; toast('🏀 Tu as gagné toutes les pièces du basket pour aujourd\'hui : reviens demain !'); } }).catch(() => {});
  }
  function swishSound() { const C = ac(); if (!C) return; const t = C.currentTime, s2 = C.createBufferSource(), f = C.createBiquadFilter(), v = C.createGain(); s2.buffer = noise(C, .35); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = .8; v.gain.setValueAtTime(.0001, t); v.gain.exponentialRampToValueAtTime(.3, t + .04); v.gain.exponentialRampToValueAtTime(.0001, t + .33); s2.connect(f).connect(v).connect(C.destination); s2.start(t); }
  function drawBoard() {
    const h = hoop(); g.save();
    g.fillStyle = 'rgba(255,255,255,.92)'; g.strokeStyle = 'rgba(30,30,40,.6)'; g.lineWidth = 2; g.beginPath(); g.roundRect ? g.roundRect(h.bx - 4, h.top, 12, h.bot - h.top, 3) : g.rect(h.bx - 4, h.top, 12, h.bot - h.top); g.fill(); g.stroke();
    g.fillStyle = '#e8402a'; g.fillRect(h.bx - 2, h.rimY - 36, 8, 30);
    g.restore();
  }
  function drawRim(t) {
    const h = hoop(); g.save();
    // le filet (il se balance quand le ballon passe)
    netK *= .93; const sway = Math.sin(t / 60) * 6 * netK, depth = 44 + netK * 10;
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.4;
    const N = 6; for (let i = 0; i <= N; i++) { const x0 = h.rimL + (h.rimR - h.rimL) * i / N, x1 = h.rimL + 8 + (h.rimR - h.rimL - 16) * i / N + sway; g.beginPath(); g.moveTo(x0, h.rimY); g.lineTo(x1, h.rimY + depth); g.stroke(); }
    for (let k = 1; k <= 3; k++) { const y = h.rimY + depth * k / 3, sh = 8 * k / 3; g.beginPath(); g.moveTo(h.rimL + sh + sway * k / 3, y); g.lineTo(h.rimR - sh + sway * k / 3, y); g.stroke(); }
    // le cercle orange
    g.strokeStyle = '#ff6a1a'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(h.rimL, h.rimY); g.lineTo(h.rimR + 4, h.rimY); g.stroke();
    // le score
    g.font = '800 13px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.95)'; g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 4;
    g.fillText(`🏀 ${score}  ·  record ${best}`, (h.rimL + h.rimR) / 2 - 10, h.rimY + depth + 22);
    if (flash) { const k = (t - flash.t) / 1300; if (k > 1) flash = null; else { g.globalAlpha = 1 - k; g.font = `900 ${22 + k * 10}px system-ui, sans-serif`; g.fillStyle = '#ffd23f'; g.textAlign = 'right'; g.fillText(flash.txt, h.rimL - 10, h.rimY - 20 - k * 30); } }
    g.restore();
  }
  function hoopToggle(v) {
    hoopOn = v; lsSet('lc_hoop', v ? '1' : '0');
    for (let i = balls.length - 1; i >= 0; i--) if (balls[i].kind === 'basket') balls.splice(i, 1);
    if (v) { add('basket'); score = 0; } else save();
    wake(); g.clearRect(0, 0, W, H);
  }
  function shoot(b, ex, ey) { // un simple toucher : le ballon part tout seul vers le panier (pas toujours dedans !)
    // une trajectoire en cloche qui retombe dans le cercle (avec un peu d'imprécision : environ un tir sur deux ou trois rentre)
    const h = hoop(), tx = (h.rimL + h.rimR) / 2 + h.R0 * .05, G = 1400 * Math.max(.35, gy), A = Math.max(110, H * .2), top = Math.max(b.r + 4, h.rimY - A), ea = W < 600 ? .16 : .08, err = () => 1 + (Math.random() - .5) * ea;
    const vy0 = -Math.sqrt(2 * G * Math.max(10, b.y - top)), T = -vy0 / G + Math.sqrt(2 * (h.rimY - top) / G);
    b.vy = vy0 * err(); b.vx = (tx - b.x) / T * err(); b.touched = false; b.flying = true;
  }
  addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; const b = drag.b, now = performance.now(); drag.pts.push([e.clientX, e.clientY, now]); while (drag.pts.length > 2 && now - drag.pts[0][2] > 90) drag.pts.shift(); b.x = e.clientX; b.y = e.clientY; b.vx = b.vy = 0; wake(); }, { passive: true });
  const release = e => { if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; d.b.held = false; d.b.py = d.b.y; d.b.touched = false;
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y), p0 = d.pts[0], p1 = d.pts[d.pts.length - 1], dt = Math.max(.016, (p1[2] - p0[2]) / 1000);
    if (moved < 14) shoot(d.b, e.clientX, e.clientY); else { const k = 1.15, vx = (p1[0] - p0[0]) / dt * k, vy = (p1[1] - p0[1]) / dt * k, sp = Math.hypot(vx, vy), cap = 3200; d.b.vx = sp > cap ? vx / sp * cap : vx; d.b.vy = sp > cap ? vy / sp * cap : vy; d.b.flying = true; }
    wake(); };
  addEventListener('pointerup', release, { passive: true }); addEventListener('pointercancel', release, { passive: true });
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
    if (hoopOn) drawBoard();
    if (balls.length) { physics(dt); balls.forEach(drawBall); }
    if (hoopOn) drawRim(t);
    const moving = balls.some(b => Math.abs(b.vx) + Math.abs(b.vy) > 8) || !!drag || netK > .05 || !!flash;
    if (cracks.length || moving) idleSince = t; if (cracks.length || ((balls.length || hoopOn) && t - idleSince < 1500)) raf = requestAnimationFrame(loop);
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
    for (let i = balls.length - 1; i >= 0; i--) { const b = balls[i]; if (Math.hypot(e.clientX - b.x, e.clientY - b.y) < b.r + (b.kind === 'basket' ? 14 : 6)) {
      if (b.kind === 'basket') { b.held = true; drag = { b, id: e.pointerId, x: e.clientX, y: e.clientY, pts: [[e.clientX, e.clientY, performance.now()]] }; ac(); wake(); return; }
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
      row('🏀 Panier de basket (lance le ballon d\'un glissé du doigt, ou touche-le pour un tir automatique)', hoopOn, v => hoopToggle(v)),
      el('h4', { style: 'margin:14px 0 6px' }, '🫧 Bulles et balles'), el('p', { class: 'help' }, 'Ajoute-en autant que tu veux : sur téléphone, penche-le ou secoue-le et elles roulent de gauche à droite ! Touche une bulle pour l\'éclater, une balle pour la lancer.'),
      el('div', { class: 'fx-adds' }, ...Object.entries(KINDS).filter(([k]) => k !== 'basket').map(([k, K]) => el('button', { type: 'button', class: 'btn', onclick: () => { for (let i = 0; i < (k === 'bulle' ? 5 : 1); i++) add(k); } }, `+ ${K.icon} ${k === 'bulle' ? '5 bulles' : k === 'balle' ? 'Ballon' : k === 'plage' ? 'Volley' : 'Boule disco'}`)),
        el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => { clear(); if (hoopOn) add('basket'); toast('🧹 Plus de bulles ni de balles'); } }, '🧹 Tout enlever')),
      calm ? el('p', { class: 'help' }, 'ℹ️ Ton appareil demande de réduire les animations : la traînée de couleur reste coupée.') : null);
  }
  function start() {
    document.body.append(cv); fit(); addEventListener('resize', () => { fit(); wake(); });
    let saved = []; try { saved = JSON.parse(ls('lc_balls', '[]')) || []; } catch (e) {} saved.slice(0, 40).forEach(k => KINDS[k] && balls.push({ kind: k, r: KINDS[k].r[0], x: Math.random() * W, y: Math.random() * H, vx: 0, vy: 0, hue: Math.random() * 360, spin: 0 }));
    if (balls.length) { balls.forEach(b => { b.r = KINDS[b.kind].r[0] + Math.random() * (KINDS[b.kind].r[1] - KINDS[b.kind].r[0]); }); wake(); addEventListener('pointerdown', askMotion, { once: true }); }
    if (hoopOn && !balls.some(b => b.kind === 'basket')) add('basket'); if (hoopOn) wake();
    setInterval(() => { if (busy()) g.clearRect(0, 0, W, H); else if ((balls.length || hoopOn) && !raf) wake(); }, 1000);
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
  return { panel, add, clear, glass: () => glassOn, hoop: v => hoopToggle(v ?? !hoopOn), score: () => score, _b: () => { const b = balls.find(x => x.kind === 'basket'); return b ? [b.x, b.y] : null; } };
})();
window.Fx = Fx;
