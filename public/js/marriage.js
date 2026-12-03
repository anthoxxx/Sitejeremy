// The Paradise — 💍 Les mariages (côté écran) : la demande avec une bague, la réponse, la chapelle de la plage dans la Ville 3D,
// la cérémonie (cloches, riz, pétales, cœurs) et les jeunes mariés qu'on reconnaît dans la Ville pendant 30 minutes.
const Marriage = (() => {
  let info = null, recent = [], X = null, built = false, wedBtn = null, fx = [], hearts = new Map(), bellsAt = 0;
  const me = () => (typeof state !== 'undefined' ? state.me : null);
  async function load() { try { info = await api('/api/marriage'); recent = info.recent || []; if (me()) me().marriage = info.mine; } catch (e) {} return info; }
  if (typeof socket !== 'undefined') {
    socket.on('marriage_proposal', p => proposalModal(p));
    socket.on('marriage_update', async d => { await load(); if (d?.yes) toast(`💞 ${d.yes} a dit OUI ! Retrouvez-vous à la chapelle de la plage pour vous marier 💒`); });
    socket.on('marriage_news', d => toast(d.msg));
    socket.on('marriage_call', d => toast(`💒 ${d.from} t'attend devant la chapelle de la plage pour vous marier ! (📍 GPS → La chapelle)`));
    socket.on('wedding', w => { recent.push(w); ceremony(w); if (me() && (w.a.id === me().id || w.b.id === me().id)) load(); });
    socket.on('connect', () => setTimeout(async () => { await load(); for (const p of info?.proposals || []) proposalModal(p); }, 2500));
  }
  // ---------- 💍 la demande ----------
  async function propose(u) {
    await load(); if (!info) return toast('😕 Réessaie dans un instant');
    if (info.mine) return toast('💍 Tu es déjà ' + (info.mine.status === 'married' ? 'marié(e)' : 'fiancé(e)') + ' !');
    if (u.marriage) return toast(`💍 ${u.username} est déjà ${u.marriage.status === 'married' ? 'marié(e)' : 'fiancé(e)'}`);
    let ring = 'argent'; const msg = el('textarea', { class: 'input', maxlength: 200, rows: 3, placeholder: 'Ton petit mot doux (facultatif) 💌' });
    const rings = el('div', { class: 'mr-rings' }, ...info.rings.map(r => el('button', { type: 'button', class: 'mr-ring' + (r.id === ring ? ' on' : ''), onclick: e => { ring = r.id; rings.querySelectorAll('.mr-ring').forEach(b => b.classList.toggle('on', b === e.currentTarget)); } }, el('span', {}, r.icon), el('b', {}, r.name), el('small', {}, `${r.price} 💰`))));
    const close = modal(el('h3', {}, `💍 Demander ${u.username} en mariage`), el('p', { class: 'help' }, 'Choisis la bague (elle est payée en pièces). Si la réponse est oui, vous serez fiancés : retrouvez-vous ensuite à la chapelle de la plage, dans la Ville, pour la cérémonie 💒'),
      rings, msg, el('button', { class: 'btn btn-primary', style: 'width:100%;margin-top:10px', onclick: async () => { try { await api('/api/marriage/propose', { method: 'POST', body: { to: u.id, ring, message: msg.value } }); close(); toast(`💌 Ta demande est partie ! Croise les doigts… 🤞`); load(); } catch (e) { toast(e.message); } } }, '💍 Faire ma demande'),
      el('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:6px', onclick: () => close() }, 'Annuler'));
  }
  const shown = new Set();
  function proposalModal(p) {
    if (!p || shown.has(p.id)) return; shown.add(p.id);
    const answer = async yes => { try { await api('/api/marriage/answer', { method: 'POST', body: { id: p.id, yes } }); close(); toast(yes ? `💞 Vous êtes fiancés ! Retrouve ${p.from.username} à la chapelle de la plage (dans la Ville) pour vous marier 💒` : '💔 Tu as dit non'); if (yes) { hearts3(); load(); } } catch (e) { toast(e.message); } };
    const close = modal(el('div', { class: 'mr-ask' }, el('div', { class: 'mr-big' }, p.ringIcon || '💍'), el('h3', {}, `${p.from.username} te demande en mariage !`),
      el('p', {}, `Avec une ${String(p.ringName || 'bague').toLowerCase()} ✨`), p.message ? el('div', { class: 'mr-msg' }, '« ' + p.message + ' »') : null,
      el('div', { class: 'row', style: 'gap:8px;justify-content:center' }, el('button', { class: 'btn btn-primary', onclick: () => answer(true) }, '💍 Oui, je le veux !'), el('button', { class: 'btn', onclick: () => answer(false) }, 'Non merci'))));
  }
  function hearts3() { const L = document.createElement('div'); L.className = 'mr-hearts'; for (let i = 0; i < 26; i++) { const s = document.createElement('span'); s.textContent = ['💖', '💕', '💍', '✨', '💗'][i % 5]; s.style.left = Math.random() * 100 + '%'; s.style.animationDelay = Math.random() * 1.2 + 's'; s.style.fontSize = 18 + Math.random() * 22 + 'px'; L.append(s); } document.body.append(L); setTimeout(() => L.remove(), 4200); }
  // ---------- 💳 le badge du profil ----------
  function badge(u) {
    const m = u?.marriage; if (!m) return null;
    const mine = me() && u.id === me().id, d = m.since ? new Date(m.since).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    return el('div', { class: 'mr-badge ' + m.status }, el('span', { class: 'mr-ico' }, m.status === 'married' ? '💒' : m.ringIcon),
      el('div', {}, el('b', {}, m.status === 'married' ? 'Marié(e) à ' : 'Fiancé(e) à ', el('a', { href: '#', onclick: e => { e.preventDefault(); document.querySelector('.modal-back')?.remove(); window.openProfile?.(m.partner.id); } }, m.partner.username)), d ? el('small', {}, (m.status === 'married' ? 'depuis le ' : 'depuis le ') + d) : null),
      mine ? el('button', { class: 'btn btn-sm mr-end', onclick: async () => { if (!confirm(m.status === 'married' ? `Divorcer de ${m.partner.username} ? 💔` : `Rompre les fiançailles avec ${m.partner.username} ? 💔`)) return; try { await api('/api/marriage/cancel', { method: 'POST', body: {} }); toast('💔 C\'est fini…'); await load(); document.querySelector('.modal-back')?.remove(); } catch (e) { toast(e.message); } } }, m.status === 'married' ? '💔 Divorcer' : '💔 Rompre') : null);
  }
  function button(u) {
    if (!me() || me().isGuest || u.isGuest || u.id === me().id) return null;
    if (me().marriage?.partner?.id === u.id) return me().marriage.status === 'engaged' ? el('button', { class: 'btn mr-go', onclick: () => { document.querySelector('.modal-back')?.remove(); goChapel(); } }, '💒 Aller à la chapelle') : null;
    if (me().marriage || u.marriage) return null;
    return el('button', { class: 'btn mr-go', onclick: () => propose(u) }, '💍 Demander en mariage');
  }
  function goChapel() { const C = window.CityMap?.CHAPEL; if (!C) return; if (!window.Island?.isOpen?.()) { toast('💒 La chapelle est sur la plage de la Ville : ouvre la Ville 🏙️'); return; } window.City3D?.gpsPoint?.({ x: C.x, y: C.y - 260, name: 'La chapelle', icon: '💒' }); }

  // ---------- 💒 la chapelle dans la Ville 3D ----------
  function build(c) {
    X = c; const { THREE, scene, CM, STD } = c, C = CM.CHAPEL, add = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = c.SH; scene.add(m); return m; };
    const white = STD({ color: 0xf7f3ea, roughness: .7 }), roofM = STD({ color: 0x8a96a8, roughness: .5, metalness: .3 }), gold = STD({ color: 0xf2c14e, metalness: 1, roughness: .25 }), wood = STD({ color: 0x6b4426, roughness: .7 });
    const z0 = C.y; // la porte regarde vers la ville (vers le nord)
    add(new THREE.Mesh(new THREE.BoxGeometry(280, 220, 420), white), C.x, 110, z0 + 60);
    const sh = new THREE.Shape(); sh.moveTo(-160, 0); sh.lineTo(0, 120); sh.lineTo(160, 0); sh.lineTo(-160, 0);
    const rg = new THREE.ExtrudeGeometry(sh, { depth: 440, bevelEnabled: false }); rg.translate(0, 0, -220); add(new THREE.Mesh(rg, roofM), C.x, 220, z0 + 60);
    add(new THREE.Mesh(new THREE.BoxGeometry(110, 420, 110), white), C.x, 210, z0 - 150); // le clocher
    add(new THREE.Mesh(new THREE.ConeGeometry(82, 200, 4), roofM), C.x, 520, z0 - 150).rotation.y = Math.PI / 4;
    add(new THREE.Mesh(new THREE.BoxGeometry(8, 70, 8), gold), C.x, 650, z0 - 150); add(new THREE.Mesh(new THREE.BoxGeometry(40, 8, 8), gold), C.x, 660, z0 - 150);
    const bell = add(new THREE.Mesh(new THREE.CylinderGeometry(12, 26, 34, 16, 1, true), gold), C.x, 330, z0 - 206); bell.material = gold;
    // la porte et les vitraux
    const door = new THREE.Mesh(new THREE.PlaneGeometry(70, 120), STD({ color: 0x5a3315, roughness: .6 })); door.rotation.y = Math.PI; add(door, C.x, 60, z0 - 206);
    const glassCols = ['#ff4f8b', '#38c8ff', '#ffd23f', '#9b6bff'];
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(56, 90), new THREE.MeshBasicMaterial({ color: glassCols[(k + (sx > 0 ? 1 : 0)) % 4], toneMapped: false })); w.rotation.y = sx * Math.PI / 2; add(w, C.x + sx * 141, 130, z0 - 60 + k * 120); }
    const rose = new THREE.Mesh(new THREE.CircleGeometry(30, 24), new THREE.MeshBasicMaterial({ color: 0xff7ab6, toneMapped: false })); rose.rotation.y = Math.PI; add(rose, C.x, 300, z0 - 206);
    // le tapis rouge, l'arche de fleurs et les bancs des invités
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(70, 380), STD({ color: 0xb0122a, roughness: .9 })); carpet.rotation.x = -Math.PI / 2; add(carpet, C.x, 1.5, z0 - 400);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(80, 6, 8, 24, Math.PI), white); add(arch, C.x, 0, z0 - 520);
    const petal = [0xff7ab6, 0xffffff, 0xffb3d1, 0xff3d7f];
    for (let k = 0; k <= 16; k++) { const a = k / 16 * Math.PI, f = new THREE.Mesh(new THREE.SphereGeometry(9, 8, 6), STD({ color: petal[k % 4], roughness: .6 })); add(f, C.x + Math.cos(a) * 80, Math.sin(a) * 80, z0 - 520); }
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) add(new THREE.Mesh(new THREE.BoxGeometry(120, 22, 26), wood), C.x + sx * 110, 11, z0 - 290 - k * 60);
    c.signAt('💒 CHAPELLE DU PARADISE', '#ff4f8b', C.x, z0 - 212, 250, Math.PI, 320, 60);
    c.addWall?.(C.x, z0 + 20, 300, 480, 0, 700);
    built = true;
  }
  // 🌸 la cérémonie : une pluie de riz et de pétales devant la chapelle, et les cloches
  function ceremony(w) {
    const name = `${w.a.username} et ${w.b.username}`;
    if (me() && (w.a.id === me().id || w.b.id === me().id)) { hearts3(); toast(`💒 Vous êtes mariés ! Félicitations ${name} 🎉 (+100 pièces de cadeau)`); }
    if (!X?.scene || !built) return; const C = X.CM.CHAPEL, m = X.A?.players.get(X.A.me); if (!m || Math.hypot(m.x - C.x, m.y - C.y) > 4000) return;
    bells(); const { THREE } = X, N = 400, g = new THREE.BufferGeometry(), P = new Float32Array(N * 3), V = [], Co = new Float32Array(N * 3);
    const cols = [new THREE.Color('#ffffff'), new THREE.Color('#ffb3d1'), new THREE.Color('#ff4f8b'), new THREE.Color('#ffe9a8')];
    for (let i = 0; i < N; i++) { P[i * 3] = C.x + (Math.random() - .5) * 300; P[i * 3 + 1] = 200 + Math.random() * 300; P[i * 3 + 2] = C.y - 300 - Math.random() * 300; V.push([(Math.random() - .5) * 30, -30 - Math.random() * 40, (Math.random() - .5) * 30]); const k = cols[i % 4]; Co[i * 3] = k.r; Co[i * 3 + 1] = k.g; Co[i * 3 + 2] = k.b; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(Co, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 9, vertexColors: true, transparent: true, depthWrite: false })); pts.frustumCulled = false; X.scene.add(pts); fx.push({ pts, P, V, t: 0 });
  }
  function bells() {
    if (performance.now() - bellsAt < 5000) return; bellsAt = performance.now();
    try { const C = new (window.AudioContext || window.webkitAudioContext)(); [0, .7, 1.4, 2.1, 2.8, 3.5].forEach((d, i) => { const f = [523, 659, 784, 659, 523, 784][i]; for (const [m, v] of [[1, .12], [2.76, .05], [5.4, .025]]) { const o = C.createOscillator(), gg = C.createGain(); o.type = 'sine'; o.frequency.value = f * m; gg.gain.setValueAtTime(0, C.currentTime + d); gg.gain.linearRampToValueAtTime(v, C.currentTime + d + .01); gg.gain.exponentialRampToValueAtTime(.0005, C.currentTime + d + 2.4); o.connect(gg).connect(C.destination); o.start(C.currentTime + d); o.stop(C.currentTime + d + 2.5); } }); setTimeout(() => C.close(), 7000); } catch (e) {}
  }
  let HT = null;
  function heartTex(c) { if (HT) return HT; const [cv, x] = c.cnv(512, 128); x.font = '900 58px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.strokeStyle = '#ff2d7a'; x.lineWidth = 12; x.strokeText('💕 JUST MARRIED', 256, 66); x.fillText('💕 JUST MARRIED', 256, 66); return (HT = c.tex(cv)); }
  function step(t, dt, c) {
    X = c; if (!built) return; const C = c.CM.CHAPEL, m = c.A?.players.get(c.A.me); if (!m) return;
    // le bouton « Se marier » devant la chapelle
    const root = window.Island?.root?.(), M = me()?.marriage, d = Math.hypot(m.x - C.x, m.y - C.y);
    if (root) { if (!wedBtn) wedBtn = el('button', { class: 'btn c3-wed hidden', onclick: async e => { e.currentTarget.blur(); try { await api('/api/marriage/wed', { method: 'POST', body: {} }); } catch (er) { toast(er.message); } } }, '💒 Se marier');
      if (!root.contains(wedBtn)) root.append(wedBtn); wedBtn.classList.toggle('hidden', !(M?.status === 'engaged' && d < 500 && !c.driving && !c.ride)); if (M?.status === 'engaged') wedBtn.textContent = `💒 Épouser ${M.partner.username}`; }
    // la pluie de riz et de pétales
    for (let i = fx.length - 1; i >= 0; i--) { const f = fx[i]; f.t += dt; for (let k = 0; k < f.V.length; k++) { const v = f.V[k]; f.P[k * 3] += (v[0] + Math.sin(t * 2 + k) * 20) * dt; f.P[k * 3 + 1] = Math.max(1, f.P[k * 3 + 1] + v[1] * dt); f.P[k * 3 + 2] += v[2] * dt; } f.pts.geometry.attributes.position.needsUpdate = true; f.pts.material.opacity = Math.max(0, 1 - Math.max(0, f.t - 10) / 4); if (f.t > 14) { c.scene.remove(f.pts); f.pts.geometry.dispose(); fx.splice(i, 1); } }
    // 💕 les jeunes mariés (30 min) : un panneau « Just Married » au-dessus d'eux, même en voiture
    const now = Date.now(), ids = new Set(); for (const w of recent) if (now - w.at < 1800000) { ids.add(w.a.id); ids.add(w.b.id); }
    for (const [id, s] of hearts) if (!ids.has(id)) { c.scene.remove(s); hearts.delete(id); }
    for (const id of ids) { const p = c.A.players.get(id); if (!p) continue; let s = hearts.get(id); if (!s) { s = new c.THREE.Sprite(new c.THREE.SpriteMaterial({ map: heartTex(c), transparent: true, depthWrite: false })); s.scale.set(170, 42, 1); c.scene.add(s); hearts.set(id, s); } const x = id === c.A.me ? c.pos.x : p.x, y = id === c.A.me ? c.pos.y : p.y; s.position.set(x, (p.driving || (id === c.A.me && c.driving) ? 120 : 92) + Math.sin(t * 3) * 4, y); }
  }
  function stop() { wedBtn?.classList.add('hidden'); }
  const tryPlug = () => { if (window.City3D?.plug) window.City3D.plug({ build, step, stop }); else setTimeout(tryPlug, 500); }; tryPlug();
  setTimeout(load, 4000);
  return { propose, badge, button, load, goChapel };
})();
window.Marriage = Marriage;
