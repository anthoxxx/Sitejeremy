// The Paradise — 🎤 Le grand concert de la plage (dans la Ville 3D)
// Une scène géante sur le sable : écrans LED, lasers, projecteurs, enceintes, une foule qui danse.
// Quelqu'un monte aux platines et met une musique YouTube : tout le monde près de la scène l'entend en même temps (plus fort quand on s'approche).
// Et n'importe qui peut lancer un feu d'artifice au-dessus de la mer, que tout le monde voit.
const Concert3D = (() => {
  let st = { track: null }, skew = 0, X = null, built = false;
  let screen = null, sideScreens = [], lasers = [], beams = [], neon = [], dancers = [], fw = [], djBtn = null, nowBar = null, yt = null, ytKey = '', ytVol = -1, ytAt = 0, scrAt = 0, thumb = null, thumbId = '', dTry = 0;
  let muted = false; try { muted = localStorage.getItem('lc_concert_mute') === '1'; } catch (e) {}
  const ack = (ev, ...a) => new Promise(res => socket.emit(ev, ...a, res));
  const COLS = ['#ff2bd6', '#38e8ff', '#7b61ff', '#2bff88', '#ffd23f', '#ff3b30'];
  if (typeof socket !== 'undefined') {
    socket.on('concert', s => { st = s || { track: null }; skew = (s?.serverNow || Date.now()) - Date.now(); renderNow(); });
    socket.on('concert_boom', b => boom(b));
  }
  const srvNow = () => Date.now() + skew;
  const beatOf = () => { const tr = st.track; if (!tr) return { on: false, k: 0, n: 0 }; const per = 60000 / 124, e = (srvNow() - tr.at) / per; return { on: true, k: Math.exp(-(e % 1) * 5), n: Math.floor(e) }; };

  // ---------- 🏗️ la scène ----------
  function build(c) {
    X = c; const { THREE, scene, CM, STD } = c, S = CM.STAGE, add = (m, x, y, z) => { m.position.set(x, y, z); scene.add(m); return m; };
    const black = STD({ color: 0x15161a, roughness: .55, metalness: .4 }), metal = STD({ color: 0x9aa0a8, roughness: .35, metalness: .9 }), floor = STD({ color: 0x24252b, roughness: .4, metalness: .2 });
    const H0 = 70;
    const plat = add(new THREE.Mesh(new THREE.BoxGeometry(1100, H0, 380), floor), S.x, H0 / 2, S.y); plat.castShadow = plat.receiveShadow = c.SH;
    // la bande de lumière au bord de la scène
    const strip = new THREE.MeshBasicMaterial({ color: 0xff2bd6 }); neon.push(strip);
    add(new THREE.Mesh(new THREE.BoxGeometry(1100, 8, 4), strip), S.x, H0 - 6, S.y - 192);
    // les escaliers sur les côtés
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) add(new THREE.Mesh(new THREE.BoxGeometry(120, H0 * (k + 1) / 4, 40), floor), S.x + sx * 610, H0 * (k + 1) / 8, S.y - 100 + k * 40);
    // le mur du fond et le grand écran
    add(new THREE.Mesh(new THREE.BoxGeometry(1100, 480, 20), black), S.x, H0 + 240, S.y + 180);
    const [cv, g] = c.cnv(512, 256); screen = { c: cv, g, t: c.tex(cv) };
    const scrMat = new THREE.MeshBasicMaterial({ map: screen.t, toneMapped: false });
    const big = add(new THREE.Mesh(new THREE.PlaneGeometry(700, 340), scrMat), S.x, H0 + 230, S.y + 168); big.rotation.y = Math.PI;
    for (const sx of [-1, 1]) { const m = add(new THREE.Mesh(new THREE.PlaneGeometry(170, 300), scrMat.clone()), S.x + sx * 455, H0 + 210, S.y + 168); m.rotation.y = Math.PI; sideScreens.push(m.material); }
    // la structure métallique (les tours et le toit)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(26, 600, 26), metal), S.x + sx * 560, 300, S.y + sz * 175);
    for (const sz of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(1146, 26, 26), metal), S.x, 600, S.y + sz * 175);
    for (const sx of [-1, 0, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(26, 26, 376), metal), S.x + sx * 560, 600, S.y);
    const roof = add(new THREE.Mesh(new THREE.BoxGeometry(1160, 10, 400), black), S.x, 618, S.y); roof.castShadow = c.SH;
    // la bannière
    c.signAt('🎤 LE GRAND CONCERT DU PARADISE', '#ff2bd6', S.x, S.y - 182, 650, Math.PI, 760, 70);
    // les enceintes
    const spk = speakerMat(c);
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) { const b = add(new THREE.Mesh(new THREE.BoxGeometry(150, 110, 130), [black, black, black, black, black, spk]), S.x + sx * 670, 55 + k * 112, S.y - 60); b.rotation.y = Math.PI; b.castShadow = c.SH; }
    // la table du DJ
    add(new THREE.Mesh(new THREE.BoxGeometry(280, 70, 90), black), S.x, H0 + 35, S.y - 20);
    const djN = new THREE.MeshBasicMaterial({ color: 0x38e8ff }); neon.push(djN);
    add(new THREE.Mesh(new THREE.BoxGeometry(284, 10, 4), djN), S.x, H0 + 50, S.y - 66);
    for (const sx of [-1, 1]) add(new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 4, 24), metal), S.x + sx * 70, H0 + 72, S.y - 20);
    // les lasers et les projecteurs, accrochés au toit
    for (let i = 0; i < 8; i++) {
      const col = new THREE.Color(COLS[i % COLS.length]), L = 1500;
      const geo = new THREE.CylinderGeometry(1.6, 1.6, L, 4, 1, true); geo.translate(0, -L / 2, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      const g2 = add(new THREE.Group(), S.x - 490 + i * 140, 590, S.y - 170); g2.add(m); lasers.push({ g: g2, m, ph: i * .7 });
    }
    for (let i = 0; i < 5; i++) {
      const geo = new THREE.ConeGeometry(130, 640, 24, 1, true); geo.translate(0, -320, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(COLS[(i * 2) % COLS.length]), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      const g2 = add(new THREE.Group(), S.x - 400 + i * 200, 596, S.y - 160); g2.add(m); beams.push({ g: g2, m, ph: i * 1.3 });
    }
    // des petites lumières plantées dans le sable autour de la piste
    const sticks = new THREE.MeshBasicMaterial({ color: 0xffd23f }); neon.push(sticks);
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; add(new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 60, 6), sticks), S.x + Math.cos(a) * 620, 30, S.cy + Math.sin(a) * 300 - 60); }
    c.addWall?.(S.x, S.y, 1240, 400, 0, 620); // on ne traverse pas la scène
    for (const sd of [-1, 1]) c.addWall?.(S.x + sd * 670, S.y - 60, 160, 140, 0, 300); // ni les grosses enceintes
    built = true; drawScreen(0);
  }
  function speakerMat(c) {
    const [cv, g] = c.cnv(128, 96); g.fillStyle = '#111'; g.fillRect(0, 0, 128, 96);
    for (const [x, y, r] of [[40, 48, 30], [96, 32, 14], [96, 66, 14]]) { const gr = g.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, '#555'); gr.addColorStop(.5, '#222'); gr.addColorStop(.9, '#444'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    return c.STD({ map: c.tex(cv), roughness: .7 });
  }
  function drawScreen(t) {
    if (!screen) return; const { g } = screen, W = 512, H = 256, tr = st.track, b = beatOf();
    g.fillStyle = '#05030c'; g.fillRect(0, 0, W, H);
    if (tr && thumbId !== tr.videoId) { thumbId = tr.videoId; thumb = null; const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { if (thumbId === tr.videoId) thumb = im; }; im.src = `https://i.ytimg.com/vi/${tr.videoId}/hqdefault.jpg`; }
    if (tr && thumb) { g.globalAlpha = .55 + b.k * .3; try { g.drawImage(thumb, 0, -32, W, W * .75); } catch (e) {} g.globalAlpha = 1; }
    // l'égaliseur
    const n = 32; for (let i = 0; i < n; i++) { const v = tr ? (.25 + .75 * Math.abs(Math.sin(t * (2 + i * .37) + i)) * (.5 + b.k * .5)) : .08 + .06 * Math.sin(t * 2 + i * .5); const h = v * 120, x = i * W / n; const gr = g.createLinearGradient(0, H, 0, H - 120); gr.addColorStop(0, '#ff2bd6'); gr.addColorStop(1, '#38e8ff'); g.fillStyle = gr; g.fillRect(x + 2, H - h, W / n - 4, h); }
    g.textAlign = 'center'; g.fillStyle = '#fff'; g.shadowColor = '#ff2bd6'; g.shadowBlur = 16;
    if (tr) { g.font = '900 30px system-ui, sans-serif'; g.fillText(cut(g, tr.title, W - 40), W / 2, 60); g.font = '700 22px system-ui, sans-serif'; g.fillText('🎧 DJ ' + tr.by, W / 2, 96); }
    else { g.font = '900 40px system-ui, sans-serif'; g.fillText('🎤 SCÈNE LIBRE', W / 2, 80); g.font = '700 20px system-ui, sans-serif'; g.fillText('Monte aux platines et mets le son !', W / 2, 114); }
    g.shadowBlur = 0; screen.t.needsUpdate = true;
  }
  const cut = (g, s, w) => { s = String(s); if (g.measureText(s).width <= w) return s; while (s.length > 3 && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; };

  // ---------- 💃 la foule ----------
  function crowd(c, t, dt, near) {
    const S = c.CM.STAGE, N = !st.track ? 4 : c.mobile() ? 8 : 18;
    if (!near) { for (const d of dancers) c.scene.remove(d.g); dancers.length = 0; return; }
    if (dancers.length > N) { const d = dancers.pop(); c.scene.remove(d.g); }
    if (dancers.length < N && c.PEOPLE && t - dTry > .3) { dTry = t;
      const id = c.PED_IDS[Math.floor(Math.random() * c.PED_IDS.length)], src = c.PEOPLE.by[id];
      if (!src) c.loadOutfit(id);
      else { const h = c.makeHuman(src), x = S.x + (Math.random() - .5) * 900, z = S.cy + (Math.random() - .5) * 360; const a = st.track ? h.act.dance : h.act.idle; h.act.idle?.stop(); a?.reset().play(); if (a) { a.time = Math.random() * 3; a.timeScale = .85 + Math.random() * .3; }
        h.g.position.set(x, 0, z); h.g.rotation.y = (Math.random() - .5) * .6; c.scene.add(h.g); dancers.push({ ...h, jump: Math.random() < .4, ph: Math.random() * 6 }); }
    }
    const b = beatOf();
    for (const d of dancers) { d.mixer.update(dt); if (d.jump && b.on) d.g.position.y = b.k * 7; }
  }

  // ---------- 🎆 les feux d'artifice ----------
  let dotTex = null;
  function dot(c) { if (dotTex) return dotTex; const [cv, g] = c.cnv(64, 64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (dotTex = c.tex(cv)); }
  function boom(b) {
    if (!X || !built || !X.scene) return; const S = X.CM.STAGE, m = X.A?.players.get(X.A.me); if (!m || Math.hypot(m.x - S.x, m.y - S.cy) > 9000) return;
    if (b.by) toast(`🎆 ${b.by} lance un feu d'artifice !`);
    let seed = b.seed || 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = b.kind === 'coeur' ? 3 : 7;
    for (let k = 0; k < n; k++) setTimeout(() => rocket(S.x + (rnd() - .5) * 1600, S.y + 900 + rnd() * 700, 1100 + rnd() * 600, b.kind === 'coeur' ? 'coeur' : ['ball', 'ring', 'palm'][Math.floor(rnd() * 3)], COLS[Math.floor(rnd() * COLS.length)], COLS[Math.floor(rnd() * COLS.length)]), k * (b.kind === 'coeur' ? 900 : 550));
  }
  function rocket(x, z, top, shape, c1, c2) {
    if (!X?.scene) return; const { THREE } = X, N = shape === 'coeur' ? 160 : 130;
    const geo = new THREE.BufferGeometry(), P = new Float32Array(N * 3), C = new Float32Array(N * 3), V = [];
    const A1 = new THREE.Color(shape === 'coeur' ? '#ff2d55' : c1), A2 = new THREE.Color(shape === 'coeur' ? '#ff9ec0' : c2);
    for (let i = 0; i < N; i++) {
      P[i * 3] = x; P[i * 3 + 1] = 0; P[i * 3 + 2] = z; const cc = i % 2 ? A1 : A2; C[i * 3] = cc.r; C[i * 3 + 1] = cc.g; C[i * 3 + 2] = cc.b;
      let vx, vy, vz;
      if (shape === 'coeur') { const a = i / N * Math.PI * 2, hx = 16 * Math.sin(a) ** 3, hy = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a); vx = hx * 42; vy = hy * 42; vz = (Math.random() - .5) * 20; }
      else if (shape === 'ring') { const a = i / N * Math.PI * 2; vx = Math.cos(a) * 720; vy = Math.sin(a) * 720; vz = (Math.random() - .5) * 40; }
      else { const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u), s = (shape === 'palm' ? 520 : 680) * (.75 + Math.random() * .25); vx = r * Math.cos(a) * s; vy = u * s + (shape === 'palm' ? 120 : 0); vz = r * Math.sin(a) * s; }
      V.push([vx, vy, vz]);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    const mat = new THREE.PointsMaterial({ size: 110, map: dot(X), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; X.scene.add(pts);
    fw.push({ pts, P, V, x, z, top, t: 0, burst: false, N });
    whoosh();
  }
  function fwStep(dt) {
    for (let i = fw.length - 1; i >= 0; i--) {
      const f = fw[i]; f.t += dt; const P = f.P;
      if (!f.burst) { const y = Math.min(f.top, f.top * (f.t / 1.3)); for (let k = 0; k < f.N; k++) { P[k * 3 + 1] = y - (k % 8) * 10; } f.pts.material.size = 40; if (f.t >= 1.3) { f.burst = true; f.t = 0; f.pts.material.size = 110; bang(f.x, f.z); } }
      else { const drag = Math.exp(-dt * 1.4); for (let k = 0; k < f.N; k++) { const v = f.V[k]; v[0] *= drag; v[1] = v[1] * drag - 90 * dt; v[2] *= drag; P[k * 3] += v[0] * dt; P[k * 3 + 1] += v[1] * dt; P[k * 3 + 2] += v[2] * dt; } f.pts.material.opacity = Math.max(0, 1 - f.t / 2.8); if (f.t > 2.8) { X.scene.remove(f.pts); f.pts.geometry.dispose(); f.pts.material.dispose(); fw.splice(i, 1); continue; } }
      f.pts.geometry.attributes.position.needsUpdate = true;
    }
  }
  let AC = null; const ac = () => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) {} return AC; };
  function noiseHit(dur, f0, vol, delay = 0) { const C = ac(); if (!C) return; const t = C.currentTime + delay, n = Math.floor(C.sampleRate * dur), b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.5); const s = C.createBufferSource(), lp = C.createBiquadFilter(), g = C.createGain(); s.buffer = b; lp.type = 'lowpass'; lp.frequency.value = f0; g.gain.value = vol; s.connect(lp).connect(g).connect(C.destination); s.start(t); }
  function whoosh() { const m = X.A?.players.get(X.A.me); if (!m) return; const d = Math.hypot(m.x - X.CM.STAGE.x, m.y - X.CM.STAGE.cy); if (d > 6000) return; noiseHit(1.1, 2600, .05 * Math.max(.15, 1 - d / 6000)); }
  function bang(x, z) { const m = X.A?.players.get(X.A.me); if (!m) return; const d = Math.hypot(m.x - x, m.y - z); if (d > 9000) return; const k = Math.max(.12, 1 - d / 9000); noiseHit(1.6, 700, .5 * k, d / 8200); noiseHit(.9, 4000, .09 * k, d / 8200 + .1); }

  // ---------- 🔊 la musique (YouTube, à l'unisson pour tout le monde) ----------
  const cmd = (func, args = []) => { try { yt?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*'); } catch (e) {} };
  function audio(vol) {
    const tr = st.track, want = tr && vol > 0 ? tr.videoId + tr.at : '';
    if (want !== ytKey) { yt?.remove(); yt = null; ytKey = want; ytVol = -1;
      if (want) { const start = Math.max(0, Math.floor((srvNow() - tr.at) / 1000));
        yt = el('iframe', { class: 'cc-yt', src: `https://www.youtube-nocookie.com/embed/${tr.videoId}?autoplay=1&playsinline=1&controls=0&disablekb=1&rel=0&enablejsapi=1&start=${start}&origin=${encodeURIComponent(location.origin)}`, allow: 'autoplay; encrypted-media', title: 'Concert' });
        yt.addEventListener('load', () => setTimeout(() => { cmd('unMute'); cmd('playVideo'); cmd('setVolume', [ytVol = vol]); }, 700));
        document.body.append(yt); try { window.CarRadio?.stop?.(); } catch (e) {} } }
    if (yt && Math.abs(vol - ytVol) > 2 && performance.now() - ytAt > 250) { ytAt = performance.now(); ytVol = vol; cmd('setVolume', [vol]); }
  }

  // ---------- 🎧 les platines (le panneau) ----------
  function panel() {
    const input = el('input', { class: 'input', placeholder: 'Colle un lien YouTube ou cherche une musique…', maxlength: 120 }), res = el('div', { class: 'bw-ytres' }), err = el('small', { class: 'help' });
    let close = null;
    const play = async v => { const r = await ack('concert_play', v); if (r.error) { err.textContent = r.error; return; } toast('🎧 À toi de faire danser la plage !'); close?.(); };
    const go = async () => { err.textContent = '⏳ Recherche…'; res.replaceChildren(); const r = await ack('concert_search', input.value); err.textContent = r.error || (r.results?.length ? '' : 'Aucun résultat');
      res.replaceChildren(...(r.results || []).map(v => el('button', { type: 'button', class: 'bw-ytitem cc-item', onclick: () => play(v) }, el('img', { src: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`, alt: '' }), el('span', {}, el('b', {}, v.title), el('small', {}, [v.channel, v.length].filter(Boolean).join(' · ')))))); };
    input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') go(); });
    const me = typeof state !== 'undefined' ? state.me : null, tr = st.track, mineT = tr && me && tr.byId === me.id;
    close = modal(el('h3', {}, '🎧 Les platines du concert'),
      el('p', { class: 'help' }, 'Mets la musique que tu veux : tout le monde près de la scène l\'entend en même temps, et la foule danse ! (Quelqu\'un d\'autre pourra changer la musique au bout d\'1 min 30.)'),
      tr ? el('div', { class: 'cc-cur' }, el('img', { src: `https://i.ytimg.com/vi/${tr.videoId}/mqdefault.jpg`, alt: '' }), el('span', {}, el('b', {}, '🎵 ' + tr.title), el('small', {}, '🎧 DJ ' + tr.by))) : null,
      el('div', { class: 'row', style: 'gap:6px' }, input, el('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: go }, '🔎')), err, res,
      el('div', { class: 'cc-acts' },
        el('button', { type: 'button', class: 'btn btn-sm', onclick: async () => { const r = await ack('concert_boom', 'bouquet'); if (r.error) toast(r.error); else close(); } }, '🎆 Feu d\'artifice'),
        el('button', { type: 'button', class: 'btn btn-sm', onclick: async () => { const r = await ack('concert_boom', 'coeur'); if (r.error) toast(r.error); else close(); } }, '❤️ Feu en cœur'),
        el('button', { type: 'button', class: 'btn btn-sm', onclick: () => { muted = !muted; try { localStorage.setItem('lc_concert_mute', muted ? '1' : ''); } catch (e) {} toast(muted ? '🔇 Son du concert coupé (pour toi)' : '🔊 Son du concert remis'); close(); } }, muted ? '🔊 Remettre le son' : '🔇 Couper le son'),
        tr && (mineT || ['superadmin', 'admin'].includes(me?.role)) ? el('button', { type: 'button', class: 'btn btn-sm btn-danger', onclick: async () => { await ack('concert_play', { stop: true }); close(); } }, '⏹ Arrêter la musique') : null),
      el('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:10px', onclick: () => close() }, 'Fermer'));
    setTimeout(() => input.focus(), 50);
  }
  function renderNow() { if (!nowBar) return; const tr = st.track; nowBar.textContent = tr ? `🎵 ${tr.title} · 🎧 ${tr.by}` : ''; }
  function ui(c, d) {
    const root = window.Island?.root?.(); if (!root) return;
    if (!djBtn) { djBtn = el('button', { class: 'btn c3-dj hidden', onclick: e => { e.currentTarget.blur(); panel(); } }, '🎧 Les platines du concert'); nowBar = el('div', { class: 'cc-now hidden' }); renderNow(); }
    if (!root.contains(djBtn)) root.append(djBtn, nowBar);
    const vis = !root.querySelector('.isl-3d.hidden') && !!root.querySelector('.isl-3d');
    djBtn.classList.toggle('hidden', !(vis && d < 1300 && !c.ride));
    nowBar.classList.toggle('hidden', !(vis && st.track && d < 3000));
  }

  // ---------- 🎬 à chaque image ----------
  function step(t, dt, c) {
    X = c; if (!built) return; const S = c.CM.STAGE, m = c.A?.players.get(c.A.me); if (!m) return;
    const d = Math.hypot(m.x - S.x, m.y - S.cy), b = beatOf(), on = !!st.track, n = c.night;
    ui(c, d);
    audio(muted || document.hidden ? 0 : d < 900 ? 100 : Math.max(0, Math.round(100 * (1 - (d - 900) / 2200))));
    fwStep(dt);
    if (d > 7000) { crowd(c, t, dt, false); return; }
    crowd(c, t, dt, d < 3200);
    if (t - scrAt > .08) { scrAt = t; drawScreen(t); }
    const hue = (t * .08) % 1;
    neon.forEach((mm, i) => mm.color.setHSL((hue + i * .2) % 1, 1, on ? .45 + b.k * .2 : .3));
    sideScreens.forEach(mm => mm.color.setScalar(on ? .7 + b.k * .3 : .6));
    const vis = on ? .25 + n * .55 : n * .12;
    lasers.forEach((L, i) => { const a = t * (on ? 1.6 : .4) + L.ph; L.g.rotation.x = -.95 + Math.sin(a) * .35; L.g.rotation.z = Math.sin(a * .7 + i) * .7; L.m.material.opacity = vis * (b.on && (b.n + i) % 4 === 0 ? 1 : .6); });
    beams.forEach((B, i) => { const a = t * .8 + B.ph; B.g.rotation.x = -.55 + Math.sin(a) * .18; B.g.rotation.z = Math.sin(a * 1.3) * .35; B.m.material.opacity = (on ? .05 + n * .12 + b.k * .05 : n * .04); B.m.material.color.setHSL((hue + i * .17) % 1, 1, .5); });
  }
  function stop() { audio(0); djBtn?.classList.add('hidden'); nowBar?.classList.add('hidden'); if (X?.scene) for (const d of dancers) X.scene.remove(d.g); dancers.length = 0; }
  const plugin = { build, step, stop };
  const tryPlug = () => { if (window.City3D?.plug) window.City3D.plug(plugin); else setTimeout(tryPlug, 500); }; tryPlug();
  return { state: () => st, boom, panel };
})();
window.Concert3D = Concert3D;
