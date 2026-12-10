// The Paradise — 🎯 Les Fléchettes 3D : une vraie cible de compétition, de vraies fléchettes, de vraies règles.
// Cible aux mesures officielles (451 mm, cible à 1,73 m du sol, ligne de lancer à 2,37 m), araignée en métal,
// fléchettes en tungstène qui volent avec la gravité, qui se plantent (ou rebondissent sur un fil !), armoire avec ardoise à la craie.
// On vise en glissant le doigt (ou la souris), puis on lance d'un coup sec vers le haut : la vitesse du geste compte.
const Darts = (() => {
  // ---------- les mesures officielles (en mètres) ----------
  const BULL_Y = 1.73, OCHE = 2.37, EYE = 1.62;
  const R = { bull: 0.00635, outer: 0.0159, tIn: 0.099, tOut: 0.107, dIn: 0.162, dOut: 0.170, board: 0.2255 };
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const G = 9.81, T0 = 0.27; // durée de vol d'un lancer « parfait »
  const LEVELS = [
    { id: 'debutant', name: 'Débutant', icon: '🙂', sd: 0.045 },
    { id: 'amateur', name: 'Amateur', icon: '😎', sd: 0.027 },
    { id: 'pro', name: 'Pro', icon: '🔥', sd: 0.016 },
    { id: 'champion', name: 'Champion du monde', icon: '👑', sd: 0.0095 },
  ];
  let lastThrow = null, introEnd = 0, THREE = null, ren = null, scene = null, cam = null, root = null, hud = {}, raf = 0, last = 0, opened = false, onEnd = null;
  let board = null, chalkL = null, chalkR = null, handDart = null, aimDot = null, darts = [], flying = null, camAnim = null, intro = 0;
  let game = null, pointer = null, aim = { x: 0, y: BULL_Y }, sway = 0, flightTex = null, busy = false, pull = null;
  const pref = (k, d) => { try { const v = localStorage.getItem('lc_dt_' + k); return v === null ? d : v === '1'; } catch (e) { return d; } };
  const setPref = (k, v) => { try { localStorage.setItem('lc_dt_' + k, v ? '1' : '0'); } catch (e) {} };
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ================= 🎯 le score d'un point de la cible =================
  function scoreAt(x, y) { // x, y : par rapport au centre (m)
    const r = Math.hypot(x, y);
    if (r > R.dOut) return { v: 0, m: 0, n: 0, label: 'Raté', out: r > R.board ? 'mur' : 'cible' };
    if (r <= R.bull) return { v: 50, m: 2, n: 25, label: 'BULL', bull: true };
    if (r <= R.outer) return { v: 25, m: 1, n: 25, label: '25' };
    const a = ((90 - Math.atan2(y, x) * 180 / Math.PI) % 360 + 360) % 360;
    const n = ORDER[Math.floor(((a + 9) % 360) / 18)];
    if (r >= R.tIn && r <= R.tOut) return { v: n * 3, m: 3, n, label: 'T' + n };
    if (r >= R.dIn) return { v: n * 2, m: 2, n, label: 'D' + n };
    return { v: n, m: 1, n, label: String(n) };
  }
  // un fil de l'araignée tout près ? (la fléchette peut rebondir dessus)
  function onWire(x, y) {
    const r = Math.hypot(x, y) * 1000;
    for (const w of [6.35, 15.9, 99, 107, 162, 170]) if (Math.abs(r - w) < 0.55) return true;
    if (r > 15.9 && r < 170) {
      const a = ((90 - Math.atan2(y, x) * 180 / Math.PI) % 360 + 360) % 360;
      const d = Math.abs(((a + 9) % 18) - 9) === 9 ? 0 : Math.min((a + 9) % 18, 18 - (a + 9) % 18);
      if (d * Math.PI / 180 * r < 0.5) return true;
    }
    return false;
  }
  // le centre d'une zone, pour viser (le robot, l'aide)
  function targetPoint(t) {
    if (t === 'BULL') return { x: 0, y: 0 };
    if (t === '25') return { x: 0, y: -0.011 };
    const m = t[0] === 'T' ? 3 : t[0] === 'D' ? 2 : 1, n = +(m > 1 ? t.slice(1) : t);
    const r = m === 3 ? 0.103 : m === 2 ? 0.166 : 0.135, a = (90 - ORDER.indexOf(n) * 18) * Math.PI / 180;
    return { x: r * Math.cos(a), y: r * Math.sin(a) };
  }

  // ================= 🧮 les finitions (checkouts) du 501 =================
  const SEGS = (() => {
    const s = [];
    for (let n = 20; n >= 1; n--) s.push({ l: 'T' + n, v: n * 3 });
    for (let n = 20; n >= 1; n--) s.push({ l: String(n), v: n });
    s.push({ l: '25', v: 25 });
    for (let n = 20; n >= 1; n--) s.push({ l: 'D' + n, v: n * 2, d: true });
    s.push({ l: 'BULL', v: 50, d: true });
    return s;
  })();
  const DOUBLES = SEGS.filter(s => s.d);
  const PREF_D = ['D20', 'D16', 'D8', 'D10', 'D12', 'D18', 'D4', 'D6', 'D14', 'D2', 'BULL'];
  const dRank = l => { const i = PREF_D.indexOf(l); return i < 0 ? 20 : i; };
  const cache = new Map();
  function checkout(rem, left = 3) {
    const k = rem + ':' + left;
    if (cache.has(k)) return cache.get(k);
    let best = null;
    const consider = path => {
      const sc = path.length * 100 + dRank(path[path.length - 1]) + (path.length > 1 && path[0][0] !== 'T' ? 2 : 0);
      if (!best || sc < best.sc) best = { path, sc };
    };
    for (const d of DOUBLES) if (d.v === rem) consider([d.l]);
    if (left >= 2) for (const a of SEGS) for (const d of DOUBLES) if (a.v + d.v === rem) consider([a.l, d.l]);
    if (left >= 3 && !best) for (const a of SEGS.slice(0, 41)) for (const b of SEGS) for (const d of DOUBLES) if (a.v + b.v + d.v === rem) consider([a.l, b.l, d.l]);
    const r = best ? best.path : null;
    cache.set(k, r);
    return r;
  }

  // ================= 🔊 les sons =================
  let AC = null;
  const ac = () => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) {} return AC; };
  let noise = null;
  const noiseBuf = a => { if (noise) return noise; const n = a.sampleRate; noise = a.createBuffer(1, n, a.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return noise; };
  function burst({ f = 1000, q = 1, type = 'bandpass', dur = 0.08, vol = 0.5, when = 0 }) {
    const a = ac(); if (!a || !pref('sound', true)) return;
    const t = a.currentTime + when, s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
    s.buffer = noiseBuf(a); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(a.destination); s.start(t, Math.random() * 0.5, dur + 0.05);
  }
  function tone(f, dur, vol = 0.2, when = 0, type = 'sine', f2) {
    const a = ac(); if (!a || !pref('sound', true)) return;
    const t = a.currentTime + when, o = a.createOscillator(), g = a.createGain(); o.type = type;
    o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const sfx = {
    whoosh: () => burst({ f: 900, q: 0.7, dur: 0.22, vol: 0.12 }),
    thunk: () => { burst({ f: 1800, q: 1.2, dur: 0.05, vol: 0.9 }); burst({ f: 380, q: 1, dur: 0.09, vol: 0.6 }); tone(140, 0.08, 0.35, 0, 'sine', 70); },
    wire: () => { tone(4200, 0.12, 0.12, 0, 'triangle'); tone(6100, 0.08, 0.06, 0, 'triangle'); burst({ f: 5000, q: 8, dur: 0.05, vol: 0.3 }); },
    floor: () => { burst({ f: 2600, q: 3, dur: 0.06, vol: 0.4, when: 0.35 }); burst({ f: 3200, q: 4, dur: 0.05, vol: 0.25, when: 0.5 }); tone(900, 0.05, 0.1, 0.5, 'triangle'); },
    wall: () => { burst({ f: 700, q: 1, dur: 0.07, vol: 0.7 }); tone(110, 0.1, 0.3, 0, 'sine', 60); },
    pull: () => burst({ f: 2400, q: 2, dur: 0.12, vol: 0.18 }),
    crowd: (big = 1) => { const a = ac(); if (!a || !pref('sound', true)) return; const t = a.currentTime, s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain(); s.buffer = noiseBuf(a); s.loop = true; fl.type = 'bandpass'; fl.frequency.value = 1100; fl.Q.value = 0.6; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35 * big, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6); s.connect(fl).connect(g).connect(a.destination); s.start(t); s.stop(t + 2.7); },
  };
  // 🗣️ l'arbitre qui annonce les scores, comme à la télé
  function caller(text) {
    if (!pref('voice', true) || !window.speechSynthesis) return;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; u.rate = 0.95; u.pitch = 0.8; speechSynthesis.speak(u); } catch (e) {}
  }

  // ================= 🎨 les textures fabriquées (cible en sisal, briques, bois, ardoise) =================
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  function boardTextures() {
    const S = 2048, c = canvas(S, S), x = c.getContext('2d'), m = S / 2, k = m / R.board;
    const bump = canvas(S, S), bx = bump.getContext('2d');
    // fond : le bord noir de la cible
    x.fillStyle = '#0d0d0d'; x.beginPath(); x.arc(m, m, m, 0, Math.PI * 2); x.fill();
    const COL = { dark: '#151515', light: '#e9dcbc', red: '#b0141d', green: '#0e6b32' };
    const ring = (r0, r1, i, col) => { const a0 = (-90 - 9 + i * 18) * Math.PI / 180, a1 = a0 + 18 * Math.PI / 180; x.fillStyle = col; x.beginPath(); x.arc(m, m, r1 * k, a0, a1); x.arc(m, m, r0 * k, a1, a0, true); x.closePath(); x.fill(); };
    for (let i = 0; i < 20; i++) {
      const dark = i % 2 === 0;
      ring(R.outer, R.tIn, i, dark ? COL.dark : COL.light);
      ring(R.tIn, R.tOut, i, dark ? COL.red : COL.green);
      ring(R.tOut, R.dIn, i, dark ? COL.dark : COL.light);
      ring(R.dIn, R.dOut, i, dark ? COL.red : COL.green);
    }
    x.fillStyle = COL.green; x.beginPath(); x.arc(m, m, R.outer * k, 0, Math.PI * 2); x.fill();
    x.fillStyle = COL.red; x.beginPath(); x.arc(m, m, R.bull * k, 0, Math.PI * 2); x.fill();
    // les fibres de sisal : des milliers de petits points et traits, partout
    const img = x.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 26; d[i] = clamp(d[i] + n, 0, 255); d[i + 1] = clamp(d[i + 1] + n, 0, 255); d[i + 2] = clamp(d[i + 2] + n * 0.8, 0, 255); }
    x.putImageData(img, 0, 0);
    bx.fillStyle = '#808080'; bx.fillRect(0, 0, S, S);
    for (let i = 0; i < 90000; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R.dOut * k, px = m + r * Math.cos(a), py = m + r * Math.sin(a), l = 2 + Math.random() * 5, b = Math.random() * Math.PI;
      const v = Math.random() < 0.5 ? 40 : 200;
      bx.strokeStyle = `rgba(${v},${v},${v},.35)`; bx.lineWidth = 1; bx.beginPath(); bx.moveTo(px, py); bx.lineTo(px + l * Math.cos(b), py + l * Math.sin(b)); bx.stroke();
      if (i % 3 === 0) { x.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.08)'; x.fillRect(px, py, 1.5, 1.5); }
    }
    // les petits trous des fléchettes d'avant, surtout autour du 20 (une vraie cible qui a vécu)
    for (let i = 0; i < 700; i++) {
      const tg = Math.random() < 0.6 ? targetPoint('T20') : Math.random() < 0.5 ? targetPoint('T19') : { x: 0, y: 0 };
      const px = m + (tg.x + gauss() * 0.02) * k, py = m - (tg.y + gauss() * 0.02) * k;
      x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.arc(px, py, 1.4, 0, Math.PI * 2); x.fill();
      bx.fillStyle = 'rgba(0,0,0,.6)'; bx.beginPath(); bx.arc(px, py, 1.6, 0, Math.PI * 2); bx.fill();
    }
    // l'anneau des numéros
    x.font = `700 ${Math.round(0.03 * k)}px Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    ORDER.forEach((n, i) => {
      const a = (-90 + i * 18) * Math.PI / 180, r = 0.197 * k;
      x.save(); x.translate(m + r * Math.cos(a), m + r * Math.sin(a)); x.rotate(a + Math.PI / 2 + ((a > 0 && a < Math.PI) ? Math.PI : 0));
      x.fillStyle = '#f2f2f2'; x.fillText(n, 0, 0); x.restore();
    });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const btex = new THREE.CanvasTexture(bump);
    return { tex, btex };
  }
  function brickTexture() {
    const c = canvas(1024, 1024), x = c.getContext('2d');
    x.fillStyle = '#4a4642'; x.fillRect(0, 0, 1024, 1024);
    const bw = 128, bh = 48;
    for (let row = 0; row < 1024 / bh + 1; row++) for (let col = -1; col < 1024 / bw + 1; col++) {
      const ox = row % 2 ? bw / 2 : 0, r = 92 + Math.random() * 40, g = 40 + Math.random() * 20, b = 32 + Math.random() * 16;
      x.fillStyle = `rgb(${r},${g},${b})`; x.fillRect(col * bw + ox + 4, row * bh + 4, bw - 8, bh - 8);
      for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; x.fillRect(col * bw + ox + 4 + Math.random() * (bw - 10), row * bh + 4 + Math.random() * (bh - 10), 3, 3); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); return t;
  }
  function woodTexture(dark) {
    const c = canvas(512, 512), x = c.getContext('2d');
    x.fillStyle = dark ? '#3a2214' : '#6b4526'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 260; i++) { const y = Math.random() * 512; x.strokeStyle = `rgba(${dark ? '20,10,4' : '40,22,10'},${0.08 + Math.random() * 0.25})`; x.lineWidth = 1 + Math.random() * 2; x.beginPath(); x.moveTo(0, y); for (let px = 0; px <= 512; px += 32) x.lineTo(px, y + Math.sin(px / 60 + i) * 3); x.stroke(); }
    if (!dark) for (let p = 0; p < 512; p += 85) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, p, 512, 2); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  function neonTexture() {
    const c = canvas(1024, 256), x = c.getContext('2d');
    x.font = '700 120px Pacifico, cursive'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = '#ff2d7a'; x.shadowBlur = 30; x.fillStyle = '#ffd1e6';
    for (let i = 0; i < 3; i++) x.fillText('The Paradise', 512, 110);
    x.font = '700 60px Outfit, sans-serif'; x.shadowColor = '#2de0ff'; x.fillStyle = '#d4fbff'; x.fillText('DARTS CLUB', 512, 205);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  // ✍️ l'ardoise à la craie sur la porte de l'armoire
  function chalkboard() {
    const c = canvas(512, 1024), x = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const draw = lines => {
      x.fillStyle = '#1d2321'; x.fillRect(0, 0, 512, 1024);
      for (let i = 0; i < 1600; i++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`; x.fillRect(Math.random() * 512, Math.random() * 1024, 2 + Math.random() * 30, 1 + Math.random() * 3); }
      x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 3;
      x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      for (const l of lines) {
        x.font = `600 ${l.s || 56}px Caveat, cursive`; x.fillStyle = l.c || 'rgba(245,245,240,.9)';
        x.save(); x.translate(l.x ?? 256, l.y); x.rotate((Math.random() - 0.5) * 0.03); x.fillText(l.t, 0, 0); if (l.strike) { const w = x.measureText(l.t).width; x.beginPath(); x.moveTo(-w / 2 - 4, -l.s * 0.3); x.lineTo(w / 2 + 4, -l.s * 0.3); x.stroke(); } x.restore();
        if (l.line) { x.beginPath(); x.moveTo(30, l.y + 18); x.lineTo(482, l.y + 18); x.stroke(); }
      }
      tex.needsUpdate = true;
    };
    draw([]);
    return { tex, draw };
  }

  // ================= 🏗️ la salle =================
  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0809);
    scene.fog = new THREE.Fog(0x0b0809, 6, 14);
    cam = new THREE.PerspectiveCamera(20, 1, 0.01, 50);
    // reflets : un petit studio éclairé pour que le métal brille
    const pm = new THREE.PMREMGenerator(ren), env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.MeshBasicMaterial({ color: 0x1a1414, side: THREE.BackSide })));
    for (const [px, py, pz, s, col] of [[0, 6, 2, 3, 0xffffff], [-6, 2, 3, 2, 0xffd9b0], [6, 3, -2, 2, 0xff7ab8], [0, 1, 7, 4, 0xbfd8ff]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); p.position.set(px, py, pz); p.lookAt(0, 0, 0); env.add(p);
    }
    scene.environment = pm.fromScene(env, 0.04).texture; pm.dispose();

    // lumières : l'éclairage de cible (un anneau de LED) + la lumière tamisée du bar
    scene.add(new THREE.HemisphereLight(0xffe2c4, 0x20140f, 0.18));
    const spot = new THREE.SpotLight(0xfff4e6, 2.2, 3, Math.PI / 5, 0.6, 1.6);
    spot.position.set(0, BULL_Y + 0.55, 0.42); spot.target.position.set(0, BULL_Y - 0.05, 0);
    spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -0.00008; spot.shadow.normalBias = 0.002; spot.shadow.radius = 3; spot.shadow.camera.near = 0.1; spot.shadow.camera.far = 2;
    scene.add(spot, spot.target);
    for (const sx of [-1, 1]) { const s2 = new THREE.SpotLight(0xfff0de, 0.45, 3, Math.PI / 5, 0.8, 1.6); s2.position.set(sx * 0.4, BULL_Y + 0.2, 0.4); s2.target.position.set(0, BULL_Y, 0); scene.add(s2, s2.target); }
    const barLight = new THREE.PointLight(0xff9a4a, 1.6, 8, 1.6); barLight.position.set(-1.6, 2.4, 2.2); scene.add(barLight);
    const pinkLight = new THREE.PointLight(0xff3d8b, 0.5, 5, 1.8); pinkLight.position.set(-0.95, 2.05, 0.35); scene.add(pinkLight);

    // le mur de briques et le parquet
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.92 }));
    wall.position.set(0, 2, -0.07); wall.receiveShadow = true; scene.add(wall);
    const ft = woodTexture(false); ft.repeat.set(6, 6); ft.rotation = Math.PI / 2;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.55, metalness: 0.05 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 3); floor.receiveShadow = true; scene.add(floor);
    // la ligne de lancer (oche) en métal, à 2,37 m
    const oche = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.038, 0.05), new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.3 }));
    oche.position.set(0, 0.019, OCHE); scene.add(oche);
    // l'enseigne néon
    const neon = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.225), new THREE.MeshBasicMaterial({ map: neonTexture(), transparent: true, toneMapped: false }));
    neon.position.set(-1.05, 2.2, -0.05); scene.add(neon);

    // l'armoire en bois (fond, côtés, portes ouvertes avec l'ardoise)
    const woodM = new THREE.MeshStandardMaterial({ map: woodTexture(true), roughness: 0.5, metalness: 0.05 });
    const W = 0.64, H = 0.7, D = 0.09, cy = BULL_Y;
    const box = (w, h, d, x, y, z, m = woodM) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; scene.add(b); return b; };
    box(W + 0.04, H + 0.04, 0.02, 0, cy, -0.055);
    box(0.02, H + 0.04, D, -W / 2 - 0.01, cy, -0.01); box(0.02, H + 0.04, D, W / 2 + 0.01, cy, -0.01);
    box(W + 0.06, 0.02, D, 0, cy + H / 2 + 0.01, -0.01); box(W + 0.06, 0.02, D, 0, cy - H / 2 - 0.01, -0.01);
    chalkL = chalkboard(); chalkR = chalkboard();
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(side * (W / 2 + 0.02), cy, 0.035); pivot.rotation.y = side * -2.85; scene.add(pivot);
      const door = new THREE.Mesh(new THREE.BoxGeometry(W / 2, H + 0.04, 0.018), woodM); door.position.set(-side * W / 4, 0, 0); door.castShadow = door.receiveShadow = true; pivot.add(door);
      const slate = new THREE.Mesh(new THREE.PlaneGeometry(W / 2 - 0.04, H - 0.02), new THREE.MeshStandardMaterial({ map: (side < 0 ? chalkL : chalkR).tex, roughness: 0.95 }));
      slate.position.set(-side * W / 4, 0, 0.0095 * (side < 0 ? 1 : 1)); slate.rotation.y = 0; pivot.add(slate);
      // l'ardoise est sur la face intérieure : celle qui regarde le joueur quand la porte est ouverte
      slate.position.z = -0.0095 * 1; slate.rotation.y = Math.PI;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), new THREE.MeshStandardMaterial({ color: 0xc8a45a, metalness: 1, roughness: 0.25 })); knob.position.set(-side * (W / 2 - 0.03), 0, 0.012); pivot.add(knob);
    }

    // ---- la cible ----
    board = new THREE.Group(); board.position.set(0, BULL_Y, 0); scene.add(board);
    const surround = new THREE.Mesh(new THREE.RingGeometry(R.board - 0.002, 0.31, 96), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.95 }));
    surround.position.z = -0.012; surround.receiveShadow = true; board.add(surround);
    const { tex, btex } = boardTextures();
    const face = new THREE.Mesh(new THREE.CircleGeometry(R.board, 160), new THREE.MeshStandardMaterial({ map: tex, bumpMap: btex, bumpScale: 0.6, roughness: 0.96 }));
    face.receiveShadow = true; board.add(face);
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(R.board, R.board, 0.038, 160, 1, true), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 }));
    edge.rotation.x = Math.PI / 2; edge.position.z = -0.019; board.add(edge);
    // l'araignée en métal : les anneaux et les rayons
    const wireM = new THREE.MeshStandardMaterial({ color: 0xd8dade, metalness: 1, roughness: 0.22 });
    for (const r of [R.bull, R.outer, R.tIn, R.tOut, R.dIn, R.dOut]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.00055, 6, 180), wireM); t.position.z = 0.0006; t.castShadow = true; board.add(t); }
    for (let i = 0; i < 20; i++) {
      const a = (90 - 9 - i * 18) * Math.PI / 180, len = R.dOut - R.outer, mid = (R.dOut + R.outer) / 2;
      const w = new THREE.Mesh(new THREE.BoxGeometry(len, 0.001, 0.0011), wireM);
      w.position.set(mid * Math.cos(a), mid * Math.sin(a), 0.0006); w.rotation.z = a; w.castShadow = true; board.add(w);
    }
    // l'anneau de lumière LED autour de la cible
    const ledRing = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.005, 16, 120), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff1dc, emissiveIntensity: 0.75, roughness: 0.4 }));
    ledRing.position.set(0, 0, 0.12); board.add(ledRing);

    // le point de visée (discret, désactivable)
    aimDot = new THREE.Mesh(new THREE.RingGeometry(0.004, 0.0065, 32), new THREE.MeshBasicMaterial({ color: 0x38f0ff, transparent: true, opacity: 0.95, depthTest: false }));
    aimDot.renderOrder = 10; scene.add(aimDot);
    // la fléchette dans la main
    handDart = makeDart(); scene.add(handDart);
    const fill = new THREE.PointLight(0xffe6d0, 0.25, 1.2, 2); fill.position.set(0.1, EYE + 0.05, OCHE - 0.35); scene.add(fill);
    // les reflets du studio : forts sur le métal, discrets sur le reste
    scene.traverse(o => { if (o.material?.isMeshStandardMaterial) o.material.envMapIntensity = o.material.metalness > 0.5 ? 1 : 0.15; });
  }

  // ================= 🎯 une fléchette (pointe en acier, fût en tungstène moleté, tige, ailettes) =================
  let dartParts = null;
  function makeDart(color = 0xe0244a) {
    if (!dartParts) {
      const pts = [];
      // la pointe (vers -z une fois tournée)
      pts.push(new THREE.Vector2(0, 0), new THREE.Vector2(0.0004, 0.002), new THREE.Vector2(0.0011, 0.006), new THREE.Vector2(0.0012, 0.03));
      const tip = new THREE.LatheGeometry(pts, 16);
      const b = [new THREE.Vector2(0.0012, 0.0), new THREE.Vector2(0.0026, 0.002)];
      for (let i = 0; i < 18; i++) { const y = 0.004 + i * 0.0022; b.push(new THREE.Vector2(i % 2 ? 0.0034 : 0.0031, y), new THREE.Vector2(i % 2 ? 0.0034 : 0.0031, y + 0.0011)); }
      b.push(new THREE.Vector2(0.0028, 0.046), new THREE.Vector2(0.0021, 0.048));
      const barrel = new THREE.LatheGeometry(b, 24);
      const shaft = new THREE.CylinderGeometry(0.0021, 0.0024, 0.036, 14);
      // une ailette « standard » (forme de cerf-volant)
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0.016, 0.012); sh.lineTo(0.017, 0.036); sh.lineTo(0, 0.038); sh.closePath();
      const fin = new THREE.ShapeGeometry(sh);
      dartParts = { tip, barrel, shaft, fin };
    }
    // la fléchette est rangée le long de +Y (ailettes en bas, pointe en haut), puis couchée vers l'avant (-Z) ;
    // l'origine du groupe est la pointe : c'est elle qui touche la cible
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    const L = 0.142;
    inner.rotation.x = -Math.PI / 2; inner.position.z = L;
    const steel = new THREE.MeshStandardMaterial({ color: 0xe6e8ea, metalness: 1, roughness: 0.18 });
    const tung = new THREE.MeshStandardMaterial({ color: 0x8d9298, metalness: 1, roughness: 0.32 });
    const finM = new THREE.MeshStandardMaterial({ color: flightTex ? 0xffffff : color, map: flightTex || null, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.1 });
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(dartParts.fin, finM); f.position.y = 0; f.rotation.y = i * Math.PI / 2; inner.add(f); }
    const shaft = new THREE.Mesh(dartParts.shaft, new THREE.MeshStandardMaterial({ color: color, metalness: 0.5, roughness: 0.35 })); shaft.position.y = 0.048; inner.add(shaft);
    const barrel = new THREE.Mesh(dartParts.barrel, tung); barrel.position.y = 0.064; inner.add(barrel);
    const tip = new THREE.Mesh(dartParts.tip, steel); tip.rotation.x = Math.PI; tip.position.y = L; inner.add(tip);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.material.envMapIntensity = o.material.metalness > 0.5 ? 1 : 0.2; } });
    return g;
  }

  // ================= 🎮 la partie =================
  const P = (name, bot, color) => ({ name, bot, color, rem: 501, darts: 0, scored: 0, legs: 0, hist: [], best: 0, n180: 0, total: 0 });
  function newGame(mode, opts = {}) {
    const me = state.me?.username || 'Moi';
    if (mode === 'bot') { const L = LEVELS.find(l => l.id === opts.level) || LEVELS[1]; game = { mode, level: L, players: [P(me, false, '#ff2d55'), P(`Robot ${L.name}`, true, '#38f0ff')] }; }
    else if (mode === 'duo') game = { mode, players: [P(me, false, '#ff2d55'), P(opts.other || 'Invité', false, '#ffb547')] };
    else game = { mode: 'defi', players: [P(me, false, '#ff2d55')], rounds: 10 };
    Object.assign(game, { turn: 0, visit: [], startRem: 501, round: 1, over: false, legsToWin: mode === 'defi' ? 1 : (opts.legs || 1), legStarter: 0 });
    for (const p of game.players) { p.rem = game.mode === 'defi' ? 0 : 501; }
    game.startRem = cur().rem;
    clearBoard(true);
    chalk();
    hudUpdate();
    introEnd = performance.now() + 1800;
    if (cur().bot) setTimeout(botTurn, 2200);
    caller(game.mode === 'defi' ? 'Le défi commence. Dix volées. Bonne chance !' : 'Game on !');
  }
  const cur = () => game.players[game.turn];
  function clearBoard(instant) {
    if (instant) { darts.forEach(d => scene.remove(d.obj)); darts = []; return; }
    if (!darts.length) return;
    sfx.pull();
    pull = { t: 0, list: darts.splice(0) };
  }

  // ---- un lancer : la trajectoire réelle avec la gravité ----
  function throwDart(target, k, lateral, byBot) {
    if (busy || !game || game.over) return;
    busy = true;
    const p0 = byBot || handDart.position.z < 1 ? new THREE.Vector3(byBot ? 0.3 : 0.08, EYE - 0.08, byBot ? OCHE - 0.75 : OCHE - 0.3) : handDart.position.clone();
    const tgt = new THREE.Vector3(target.x + lateral, BULL_Y + target.y, 0);
    const v0 = tgt.clone().sub(p0).sub(new THREE.Vector3(0, -0.5 * G * T0 * T0, 0)).divideScalar(T0).multiplyScalar(k);
    const obj = byBot ? makeDart(0x38f0ff) : makeDart();
    obj.position.copy(p0); scene.add(obj);
    handDart.visible = false;
    flying = { obj, p: p0.clone(), v: v0, t: 0, spin: Math.random() * 6, byBot };
    lastThrow = { target, k, lateral, p0: p0.clone(), v0: v0.clone() };
    sfx.whoosh();
  }
  function land(fl) {
    const { obj, p, v } = fl;
    const x = p.x, y = p.y - BULL_Y;
    let s = scoreAt(x, y);
    const dir = v.clone().normalize();
    // 🪝 rebond sur un fil de l'araignée : la fléchette tombe, 0 point (comme en vrai !)
    if (s.v && onWire(x, y) && Math.random() < 0.45) {
      sfx.wire(); sfx.floor();
      s = { v: 0, m: 0, n: 0, label: 'Rebond !', bounce: true };
      fl.fall = { t: 0, vy: 0.6, vx: (Math.random() - 0.5) * 0.6, vz: 0.8 }; flying = fl; fl.falling = true;
      return register(s, obj);
    }
    if (s.out === 'mur') { sfx.wall(); }
    else sfx.thunk();
    // la fléchette se plante : la pointe entre de 1 cm, un peu de travers, et elle vibre
    const depth = s.out === 'mur' ? 0.006 : 0.011;
    obj.position.set(x - dir.x * depth * 0, BULL_Y + y, -depth * 0 + 0);
    const tilt = dir.clone(); tilt.y -= 0.18 + Math.random() * 0.1; tilt.x += (Math.random() - 0.5) * 0.08; tilt.normalize();
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), tilt);
    obj.position.addScaledVector(tilt, depth);
    obj.userData.wob = { t: 0, q: obj.quaternion.clone(), axis: new THREE.Vector3(1, 0, 0).applyQuaternion(obj.quaternion) };
    register(s, obj);
    // la caméra va voir de près, comme à la télé
    if (s.v || s.out === 'cible') camAnim = { t: 0, x, y };
  }
  function register(s, obj) {
    darts.push({ obj, s });
    const p = cur();
    game.visit.push(s);
    hudThrow(s);
    let bust = false, win = false;
    if (game.mode === 'defi') { p.rem += s.v; }
    else {
      const after = p.rem - s.v;
      if (after < 0 || after === 1 || (after === 0 && s.m !== 2)) bust = true;
      else { p.rem = after; if (after === 0) win = true; }
    }
    p.darts++;
    const visitScore = game.visit.reduce((a, b) => a + b.v, 0);
    const done = bust || win || game.visit.length >= 3;
    setTimeout(() => { busy = false; if (!done && !cur().bot) handDart.visible = true; }, 380);
    if (!done) { hudUpdate(); if (cur().bot) setTimeout(botTurn, 1100); return; }
    // fin de la volée
    busy = true;
    setTimeout(() => endVisit(visitScore, bust, win), bust ? 900 : 700);
  }
  function endVisit(score, bust, win) {
    const p = cur();
    if (bust) { p.rem = game.startRem; big('BUST !', '#ff5d73'); caller('Pas de score'); p.hist.push({ s: 0, bust: true }); }
    else {
      p.scored += score; p.hist.push({ s: score }); p.best = Math.max(p.best, score);
      if (score === 180) { p.n180++; big('180 !', '#ffd166'); sfx.crowd(1.4); caller('Cent quatre-vingts !'); LC.confetti?.(['🎯', '🔥', '⭐']); }
      else if (win) { /* annoncé plus bas */ }
      else { caller(score ? String(score) : 'Pas de score'); if (score >= 100) { big(String(score), '#ffd166'); sfx.crowd(0.6); } }
    }
    game.visit = [];
    chalk();
    if (win) return legWon(p);
    // le défi : 10 volées
    if (game.mode === 'defi' && p.hist.length >= game.rounds) return finish(`🎯 ${p.rem} points en 10 volées !`, p.rem);
    setTimeout(() => {
      clearBoard();
      setTimeout(() => {
        game.turn = (game.turn + 1) % game.players.length;
        if (game.turn === 0) game.round++;
        game.startRem = cur().rem;
        busy = false; hudUpdate(); chalk();
        if (cur().bot) setTimeout(botTurn, 900); else handDart.visible = true;
      }, 650);
    }, 1100);
  }
  function legWon(p) {
    p.legs++;
    sfx.crowd(1.5); big('GAME SHOT !', '#4cd964'); caller('Game shot ! Et la manche pour ' + p.name);
    LC.confetti?.(['🎯', '🏆', '✨']);
    if (p.legs >= game.legsToWin) return setTimeout(() => finish(p.bot ? `🤖 ${p.name} gagne…` : `🏆 ${p.name} gagne la partie !`, null, p), 1800);
    setTimeout(() => {
      clearBoard();
      game.legStarter = (game.legStarter + 1) % game.players.length;
      for (const q of game.players) { q.rem = 501; q.hist = []; }
      game.turn = game.legStarter; game.startRem = 501; game.visit = []; busy = false;
      chalk(); hudUpdate(); if (cur().bot) setTimeout(botTurn, 1200); else handDart.visible = true;
    }, 2400);
  }
  function finish(text, score, winner) {
    game.over = true; busy = true; handDart.visible = false;
    const me = game.players[0];
    const avg = me.darts ? (me.scored / me.darts * 3).toFixed(1) : '0';
    const box = el('div', { class: 'dt-end' },
      el('div', { class: 'dt-end-in' },
        el('b', { class: 'dt-end-t' }, text),
        el('div', { class: 'dt-stats' },
          el('span', {}, el('small', {}, 'Moyenne (3 fléchettes)'), el('b', {}, avg)),
          el('span', {}, el('small', {}, 'Meilleure volée'), el('b', {}, me.best)),
          el('span', {}, el('small', {}, '180'), el('b', {}, me.n180)),
          el('span', {}, el('small', {}, 'Fléchettes lancées'), el('b', {}, me.darts))),
        el('div', { class: 'dt-end-b' },
          el('button', { type: 'button', class: 'btn btn-primary', onclick: () => { box.remove(); newGame(game.mode, { level: game.level?.id, legs: game.legsToWin }); handDart.visible = !cur().bot; } }, '🔁 Rejouer'),
          el('button', { type: 'button', class: 'btn', onclick: () => { box.remove(); menu(); } }, 'Changer de jeu'),
          el('button', { type: 'button', class: 'btn', onclick: () => close() }, 'Quitter'))));
    root.append(box);
    if (game.mode === 'defi' && score !== null) api('/api/games/score', { method: 'POST', body: { game: 'flechettes', score } }).then(r => {
      if (!r || !root) return;
      box.querySelector('.dt-stats').after(el('p', { class: 'dt-rec' }, r.record ? `✨ Nouveau record personnel : ${r.best} points !` : `Ton record : ${r.best} points`, r.gain ? ` · +${r.gain} 💰` : ''));
      if (r.record) LC.confetti?.(['🏆', '🎯']);
    }).catch(() => {});
    if (game.mode === 'bot' && winner && !winner.bot) api('/api/games/darts-win', { method: 'POST', body: { level: game.level.id, avg: +avg } }).then(r => { if (r?.gain) toast(`🏆 +${r.gain} 💰 pour ta victoire contre le robot !`); }).catch(() => {});
  }

  // ---- 🤖 le robot ----
  function botTurn() {
    if (!game || game.over || !cur().bot || busy || flying) return;
    const p = cur(), left = 3 - game.visit.length;
    let t = 'T20';
    const co = p.rem <= 170 ? checkout(p.rem, left) : null;
    if (co) t = co[0];
    else if (p.rem <= 60) { // se placer sur un bon double
      const setup = SEGS.find(s => !s.d && s.v < p.rem && checkout(p.rem - s.v, 1) && ['D20', 'D16', 'D8', 'D18', 'D12', 'D10'].includes(checkout(p.rem - s.v, 1)[0]));
      t = setup ? setup.l : (p.rem % 2 ? '1' : 'D' + p.rem / 2);
    } else if (Math.random() < 0.15) t = 'T19';
    const sd = game.level.sd * (t[0] === 'D' ? 1.1 : 1);
    const tp = targetPoint(t);
    throwDart({ x: tp.x + gauss() * sd, y: tp.y + gauss() * sd }, 1, 0, true);
  }

  // ================= 🖐️ viser et lancer =================
  function aimFromScreen(cx, cy) {
    const rect = ren.domElement.getBoundingClientRect();
    const off = (matchMedia('(pointer: coarse)').matches ? 110 : 0); // le point visé est au-dessus du doigt, pour ne pas le cacher
    const nx = ((cx - rect.left) / rect.width) * 2 - 1, ny = -(((cy - off) - rect.top) / rect.height) * 2 + 1;
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const t = -ray.ray.origin.z / ray.ray.direction.z;
    const hit = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
    return { x: clamp(hit.x, -0.4, 0.4), y: clamp(hit.y, BULL_Y - 0.4, BULL_Y + 0.4) };
  }
  function onDown(e) {
    if (!game || game.over || busy || flying || cur().bot || intro > 0) return;
    if (e.target.closest?.('.dt-ui')) return;
    ac();
    pointer = { id: e.pointerId, hist: [{ x: e.clientX, y: e.clientY, t: performance.now() }], t0: performance.now(), aims: [] };
    aim = aimFromScreen(e.clientX, e.clientY); pointer.aims.push({ t: performance.now(), a: aim });
    try { ren.domElement.setPointerCapture(e.pointerId); } catch (x) {}
  }
  function onMove(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    const now = performance.now();
    pointer.hist.push({ x: e.clientX, y: e.clientY, t: now });
    while (pointer.hist.length > 2 && now - pointer.hist[0].t > 500) pointer.hist.shift();
    // on vise tant que le doigt ne part pas d'un coup vers le haut
    const h = pointer.hist; let j = Math.max(0, h.length - 2); while (j > 0 && now - h[j - 1].t < 60) j--;
    const a = h[j], sp = Math.hypot(a.x - e.clientX, a.y - e.clientY) / Math.max(16, now - a.t) * 1000;
    if (sp < 350 && !pointer.flick) { aim = aimFromScreen(e.clientX, e.clientY); pointer.aims.push({ t: now, a: aim }); if (pointer.aims.length > 60) pointer.aims.shift(); }
    else if ((a.y - e.clientY) / Math.max(16, now - a.t) * 1000 > 700) pointer.flick = true; // le lancer est parti : la visée ne bouge plus
  }
  function onUp(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    const h = pointer.hist, now = performance.now(), endP = { x: e.clientX, y: e.clientY, t: now };
    h.push(endP);
    // la vitesse du geste sur les 90 dernières millisecondes
    let i = h.length - 1; while (i > 0 && now - h[i - 1].t < 90) i--;
    const a = h[i], dt = Math.max(16, now - a.t), vy = (a.y - endP.y) / dt * 1000, vx = (endP.x - a.x) / dt * 1000;
    // on vise là où le doigt était juste avant le coup sec
    const before = pointer.aims.filter(x => x.t < a.t - 4).pop(); if (before) aim = before.a;
    pointer = null;
    if (vy < 700) { hint('👆 Vise, puis lance d\'un coup sec vers le haut'); return; }
    // ⚖️ réalisme : la vitesse change la hauteur (trop doux = plus bas, trop fort = plus haut), le geste de travers dévie
    const ideal = matchMedia('(pointer: coarse)').matches ? 1900 : 2300;
    const raw = clamp(vy / ideal, 0.4, 1.9), k = 1 + (raw - 1) * 0.085;
    const lateral = clamp(vx / vy, -0.6, 0.6) * 0.03 + gauss() * 0.004;
    const s = swayOffset();
    throwDart({ x: aim.x + s.x + gauss() * 0.0035, y: aim.y - BULL_Y + s.y + gauss() * 0.0035 }, k, lateral, false);
    sway = 0;
  }
  // 🫁 la main qui bouge un peu (respiration), de plus en plus si on attend trop longtemps
  function swayOffset() {
    const t = performance.now() / 1000, amp = 0.0035 + Math.min(0.012, sway * 0.0025);
    return { x: (Math.sin(t * 1.7) + Math.sin(t * 3.1 + 1) * 0.5) * amp, y: (Math.cos(t * 1.3) + Math.sin(t * 2.7) * 0.5) * amp };
  }

  // ================= 🎬 la boucle =================
  const camHome = () => ({ pos: new THREE.Vector3(0, EYE, OCHE + 0.05), look: new THREE.Vector3(0, BULL_Y - 0.02, 0), fov: baseFov() });
  function baseFov() { // la cible bien visible, sur téléphone comme sur ordinateur
    const asp = ren.domElement.clientWidth / Math.max(1, ren.domElement.clientHeight), dist = OCHE + 0.05, wantH = 0.98;
    let vf = 2 * Math.atan(wantH / 2 / dist) * 180 / Math.PI;
    if (asp < 1.2) vf = 2 * Math.atan(Math.tan(2 * Math.atan(0.56 / 2 / dist) / 2) / asp) * 180 / Math.PI;
    return vf;
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
    if (!ren) return;
    resize();
    // la caméra : intro (on arrive dans la salle), visée, zoom sur la fléchette
    const home = camHome();
    let pos = home.pos.clone(), look = home.look.clone(), fov = home.fov;
    intro = Math.max(0, (introEnd - performance.now()) / 1000);
    if (intro > 0) {
      const k = 1 - Math.pow(clamp(intro / 1.8, 0, 1), 2), e = k * k * (3 - 2 * k);
      pos.lerpVectors(new THREE.Vector3(-1.3, 1.9, 4.4), home.pos, e); look.lerpVectors(new THREE.Vector3(-0.3, 1.4, 0), home.look, e); fov = 50 + (home.fov - 50) * e;
    } else if (camAnim) {
      camAnim.t += dt; const k = camAnim.t < 0.35 ? camAnim.t / 0.35 : camAnim.t > 1.25 ? Math.max(0, 1 - (camAnim.t - 1.25) / 0.45) : 1, e = k * k * (3 - 2 * k);
      look.lerp(new THREE.Vector3(camAnim.x, BULL_Y + camAnim.y, 0), e * 0.85); fov = home.fov + (home.fov * 0.42 - home.fov) * e;
      if (camAnim.t > 1.7) camAnim = null;
    }
    cam.position.copy(pos); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(look);
    // la visée
    if (pointer) sway += dt;
    const s = swayOffset();
    aimDot.visible = !!game && !game.over && !cur()?.bot && !flying && !busy && pref('aim', true) && intro <= 0;
    aimDot.position.set(aim.x + s.x, aim.y + s.y, 0.004);
    // la fléchette dans la main : en bas à droite, pointée vers la cible
    const canThrow = !!game && !game.over && !cur()?.bot && !flying && !busy && intro <= 0;
    handDart.visible = canThrow;
    if (canThrow) {
      const dist = 0.75, hh = Math.tan(cam.fov * Math.PI / 360) * dist, base = new THREE.Vector3(hh * cam.aspect * 0.42, -hh * 0.72, -dist).applyQuaternion(cam.quaternion).add(cam.position);
      const pullBack = pointer ? Math.min(0.03, sway * 0.04) : 0;
      handDart.position.copy(base).add(new THREE.Vector3(0, 0, pullBack));
      const dir = new THREE.Vector3(aim.x + s.x, aim.y + s.y + 0.04, 0).sub(handDart.position).normalize();
      handDart.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    }
    // le vol (avec la gravité), le rebond
    if (flying) {
      const f = flying;
      if (f.falling) {
        f.fall.t += dt; f.fall.vy -= G * dt; f.p.x += f.fall.vx * dt; f.p.y += f.fall.vy * dt; f.p.z += f.fall.vz * dt;
        f.obj.position.copy(f.p); f.obj.rotation.x += dt * 9; f.obj.rotation.z += dt * 4;
        if (f.p.y < 0.02) { f.p.y = 0.02; f.fall.vy = Math.abs(f.fall.vy) * 0.25; f.fall.vx *= 0.5; f.fall.vz *= 0.5; }
        if (f.fall.t > 1.2) { flying = null; }
      } else {
        const steps = 4;
        for (let i = 0; i < steps; i++) {
          const h = dt / steps; f.v.y -= G * h; f.p.addScaledVector(f.v, h); f.t += h;
          if (f.p.z <= 0) { f.p.addScaledVector(f.v, -f.p.z / f.v.z); f.p.z = 0; flying = null; land(f); break; }
        }
        if (flying) { f.obj.position.copy(f.p); f.obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), f.v.clone().normalize()); f.spin += dt * 25; f.obj.children[0].rotation.y = f.spin; }
      }
    }
    // les fléchettes plantées vibrent un instant
    for (const d of darts) { const w = d.obj.userData.wob; if (!w || w.t > 0.6) continue; w.t += dt; const a = Math.sin(w.t * 70) * 0.05 * Math.exp(-w.t * 8); d.obj.quaternion.copy(w.q).premultiply(new THREE.Quaternion().setFromAxisAngle(w.axis, a)); }
    // on retire les fléchettes de la cible
    if (pull) { pull.t += dt; for (const d of pull.list) { d.obj.position.z += dt * 1.8; d.obj.position.y += dt * 0.3; d.obj.traverse(o => { if (o.material) { o.material.transparent = true; o.material.opacity = Math.max(0, 1 - pull.t * 2.2); } }); } if (pull.t > 0.5) { pull.list.forEach(d => scene.remove(d.obj)); pull = null; } }
    ren.render(scene, cam);
  }
  function resize() {
    const c = ren.domElement, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * ren.getPixelRatio()) || c.height !== Math.round(h * ren.getPixelRatio())) { ren.setSize(w, h, false); cam.aspect = w / h; }
  }

  // ================= 🖥️ l'affichage (tableau des scores façon télé) =================
  function hudUpdate() {
    if (!game) return;
    hud.board.replaceChildren(...game.players.map((p, i) => {
      const avg = p.darts ? (p.scored / p.darts * 3).toFixed(1) : '–';
      const co = game.mode !== 'defi' && p.rem <= 170 && i === game.turn ? checkout(p.rem, 3 - game.visit.length) : null;
      return el('div', { class: 'dt-row' + (i === game.turn && !game.over ? ' on' : '') },
        el('i', { class: 'dt-dot', style: 'background:' + p.color }),
        el('b', { class: 'dt-name' }, p.name),
        game.legsToWin > 1 ? el('span', { class: 'dt-legs' }, p.legs) : null,
        el('span', { class: 'dt-avg' }, avg),
        el('b', { class: 'dt-rem' }, p.rem),
        co ? el('div', { class: 'dt-co' }, '🎯 ' + co.join(' · ')) : null);
    }));
    hud.info.textContent = game.mode === 'defi' ? `Volée ${Math.min(game.rounds, cur().hist.length + 1)} / ${game.rounds}` : cur().bot ? `🤖 Le robot lance…` : `À toi ! Fléchette ${Math.min(3, game.visit.length + 1)} / 3`;
    hud.visit.replaceChildren(...[0, 1, 2].map(i => { const s = game.visit[i]; return el('span', { class: 'dt-v' + (s ? (s.v ? ' hit' : ' miss') : '') }, s ? s.label : '·'); }), el('b', { class: 'dt-vt' }, game.visit.reduce((a, b) => a + b.v, 0)));
  }
  function hudThrow(s) {
    hudUpdate();
    const f = el('div', { class: 'dt-pop' + (s.v ? '' : ' miss') + (s.m === 3 ? ' t' : s.m === 2 ? ' d' : '') }, s.bounce ? '🪝 Rebond !' : s.out === 'mur' ? 'Raté !' : s.label === 'BULL' ? '🎯 BULL !' : s.label === 'Raté' ? 'Raté' : s.m === 3 ? `Triple ${s.n}` : s.m === 2 ? `Double ${s.n}` : s.label);
    root.append(f); setTimeout(() => f.remove(), 1100);
  }
  function big(t, c) { const b = el('div', { class: 'dt-big', style: '--c:' + c }, t); root.append(b); setTimeout(() => b.remove(), 1700); }
  let hintT = 0;
  function hint(t) { if (Date.now() - hintT < 2500) return; hintT = Date.now(); hud.hint.textContent = t; hud.hint.classList.add('on'); setTimeout(() => hud.hint.classList.remove('on'), 2200); }
  // l'ardoise : les scores comme au bar
  function chalk() {
    if (!game) return;
    const ps = game.players;
    if (game.mode === 'defi') {
      const p = ps[0];
      chalkL.draw([{ t: 'Le Défi', y: 90, s: 72, line: true }, ...p.hist.map((h, i) => ({ t: `${i + 1}.  ${h.s}`, y: 170 + i * 72, s: 54 })), { t: `Total : ${p.rem}`, y: 960, s: 64, c: '#ffd9a0' }]);
      chalkR.draw([{ t: 'Record', y: 90, s: 64, line: true }, { t: 'Vise le', y: 300, s: 56 }, { t: 'TRIPLE 20 !', y: 380, s: 70, c: '#ff9a9a' }, { t: '60 x 3 = 180', y: 520, s: 52 }]);
      return;
    }
    const col = (p, x) => { const lines = [{ t: p.name.slice(0, 9), x, y: 80, s: 48, c: p.color }]; let r = 501; lines.push({ t: '501', x, y: 150, s: 50, strike: p.hist.length > 0 }); p.hist.slice(-10).forEach((h, i) => { r -= h.bust ? 0 : h.s; lines.push({ t: h.bust ? 'X' : String(r), x, y: 215 + i * 66, s: 50, strike: i < Math.min(10, p.hist.length) - 1 }); }); return lines; };
    chalkL.draw([...col(ps[0], 140), ...(ps[1] ? col(ps[1], 380) : [])]);
    const p = cur(), co = p.rem <= 170 ? checkout(p.rem, 3) : null;
    chalkR.draw([{ t: 'Finir', y: 90, s: 70, line: true }, { t: co ? co.join(' ') : '–', y: 200, s: 58, c: '#ffd9a0' }, { t: 'Moyennes', y: 400, s: 60, line: true },
      ...ps.map((q, i) => ({ t: `${q.name.slice(0, 8)} : ${q.darts ? (q.scored / q.darts * 3).toFixed(1) : '–'}`, y: 490 + i * 70, s: 48 })),
      { t: `180 : ${ps.map(q => q.n180).join(' / ')}`, y: 720, s: 52 }]);
  }

  // ================= 📋 le menu =================
  function menu() {
    game = null; handDart.visible = false; clearBoard(true); hudUpdate(); hud.board.replaceChildren(); hud.visit.replaceChildren(); hud.info.textContent = '';
    const box = el('div', { class: 'dt-menu dt-ui' });
    const level = { v: 'amateur' }, legs = { v: 1 };
    const lv = el('div', { class: 'dt-chips' }, ...LEVELS.map(l => el('button', { type: 'button', class: 'dt-chip' + (l.id === level.v ? ' on' : ''), onclick: e => { level.v = l.id; lv.querySelectorAll('.dt-chip').forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, l.icon + ' ' + l.name)));
    const lg = el('div', { class: 'dt-chips' }, ...[[1, '1 manche'], [2, 'Au meilleur des 3'], [3, 'Au meilleur des 5']].map(([n, t]) => el('button', { type: 'button', class: 'dt-chip' + (n === legs.v ? ' on' : ''), onclick: e => { legs.v = n; lg.querySelectorAll('.dt-chip').forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, t)));
    const go = (mode, o = {}) => { box.remove(); newGame(mode, { level: level.v, legs: legs.v, ...o }); };
    box.append(el('div', { class: 'dt-menu-in' },
      el('div', { class: 'dt-title' }, '🎯 Fléchettes', el('small', {}, 'The Paradise Darts Club')),
      el('button', { type: 'button', class: 'dt-mode', onclick: () => go('bot') }, el('span', {}, '🤖'), el('div', {}, el('b', {}, '501 contre le Robot'), el('small', {}, 'Les vraies règles : on part de 501, il faut finir pile à 0 sur un double'))),
      el('div', { class: 'dt-sub' }, el('small', {}, 'Niveau du robot'), lv, el('small', {}, 'Durée'), lg),
      el('button', { type: 'button', class: 'dt-mode', onclick: () => { const o = prompt('Le prénom de l\'autre joueur :', 'Invité'); if (o !== null) go('duo', { other: o.trim().slice(0, 14) || 'Invité' }); } }, el('span', {}, '👥'), el('div', {}, el('b', {}, '501 à deux'), el('small', {}, 'Sur le même téléphone ou le même ordi, chacun son tour'))),
      el('button', { type: 'button', class: 'dt-mode', onclick: () => go('defi') }, el('span', {}, '🏆'), el('div', {}, el('b', {}, 'Le Défi : 10 volées'), el('small', {}, 'Fais le plus de points en 30 fléchettes. Classement et pièces à gagner !'))),
      el('div', { class: 'dt-how' }, el('b', {}, 'Comment lancer'), el('p', {}, '👆 Pose le doigt (ou clique) et glisse pour viser. Puis lance d\'un coup sec vers le haut, et lâche. Un geste trop doux fait tomber la fléchette plus bas, un geste trop fort la fait monter. Un geste de travers la dévie. Attention : la main tremble un peu si tu attends trop, et une fléchette peut rebondir sur les fils de la cible !'))));
    root.append(box);
  }

  // ================= 🚪 ouvrir / fermer =================
  async function open(opts = {}) {
    if (opened) return;
    opened = true; onEnd = opts.onEnd || null;
    root = el('div', { class: 'dt' });
    const cv = el('canvas', { class: 'dt-cv' });
    hud.board = el('div', { class: 'dt-board' }); hud.info = el('div', { class: 'dt-info' }); hud.visit = el('div', { class: 'dt-visit' }); hud.hint = el('div', { class: 'dt-hint' });
    const btn = (t, title, fn) => el('button', { type: 'button', class: 'dt-btn', title, onclick: fn }, t);
    const sndB = btn(pref('sound', true) ? '🔊' : '🔇', 'Son', () => { setPref('sound', !pref('sound', true)); sndB.textContent = pref('sound', true) ? '🔊' : '🔇'; });
    const voiceB = btn(pref('voice', true) ? '🗣️' : '🤐', 'Voix de l\'arbitre', () => { setPref('voice', !pref('voice', true)); voiceB.textContent = pref('voice', true) ? '🗣️' : '🤐'; });
    const aimB = btn('⊕', 'Point de visée', () => { setPref('aim', !pref('aim', true)); aimB.classList.toggle('off', !pref('aim', true)); }); aimB.classList.toggle('off', !pref('aim', true));
    root.append(cv, el('div', { class: 'dt-top dt-ui' }, btn('✕', 'Quitter', () => close()), hud.board, el('div', { class: 'dt-tools' }, sndB, voiceB, aimB, btn('☰', 'Menu', () => { if (!game || confirm('Arrêter la partie et revenir au menu ?')) { root.querySelector('.dt-end')?.remove(); root.querySelector('.dt-menu')?.remove(); menu(); } }))),
      el('div', { class: 'dt-bottom' }, hud.info, hud.visit), hud.hint, el('div', { class: 'dt-load' }, '🎯 On prépare la cible…'));
    document.body.append(root); document.body.classList.add('dt-open');
    try {
      THREE = await import('/js/vendor/three.module.min.js');
      ren = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
      ren.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      ren.outputColorSpace = THREE.SRGBColorSpace; ren.toneMapping = THREE.ACESFilmicToneMapping; ren.toneMappingExposure = 1.05;
      ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap;
      try { await document.fonts.load('600 40px Caveat'); await document.fonts.load('700 40px Pacifico'); } catch (e) {}
      try { const img = await new THREE.TextureLoader().loadAsync('/img/logo-mark.webp'); img.colorSpace = THREE.SRGBColorSpace; flightTex = img; } catch (e) {}
      buildScene();
    } catch (e) { root.querySelector('.dt-load').textContent = '😕 La 3D ne marche pas sur cet appareil'; console.error(e); return; }
    root.querySelector('.dt-load')?.remove();
    cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', () => { pointer = null; });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    introEnd = performance.now() + 1800; last = 0; raf = requestAnimationFrame(frame);
    if (opts.mode) newGame(opts.mode, opts); else menu();
  }
  function close() {
    if (!opened) return;
    if (game && !game.over && game.players[0].darts > 0 && !confirm('Quitter la partie en cours ?')) return;
    cancelAnimationFrame(raf); raf = 0; opened = false;
    try { speechSynthesis.cancel(); } catch (e) {}
    try { ren?.dispose(); ren?.forceContextLoss?.(); } catch (e) {}
    ren = null; scene = null; game = null; darts = []; flying = null; pull = null; camAnim = null; busy = false;
    root?.remove(); root = null; document.body.classList.remove('dt-open');
    const f = onEnd; onEnd = null; f?.();
  }
  // pour les tests : calculs purs
  return { open, close, isOpen: () => opened, _t: { scoreAt, checkout, targetPoint, onWire, dbg: () => ({ lastThrow, aim, hand: handDart?.position, darts: darts.map(d => [d.s, d.obj.position]) }) } };
})();
window.Darts = Darts;
