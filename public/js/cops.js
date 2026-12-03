// The Paradise — 🚓 Gendarmes et voleurs (côté écran, dans la Ville 3D)
// Le voleur braque une banque et doit tenir 3 minutes. Les gendarmes ont un gyrophare sur la tête et voient où était le voleur
// toutes les 4 secondes (une colonne rouge sur la carte et dans la Ville). Tout seul : deux voitures de police te prennent en chasse.
const Cops = (() => {
  let g = null, markKey = '', skew = 0, hud = null, ping = [], X = null, bots = [], lights = new Map(), siren = null, endShown = '', near = {}, caughtSent = false;
  const ack = (ev, ...a) => new Promise(res => socket.emit(ev, ...a, res));
  const me = () => (typeof state !== 'undefined' ? state.me?.id : null);
  const mine = () => g?.players.find(p => p.id === me());
  const srvNow = () => Date.now() + skew;
  const inCity = () => window.Island?.isOpen?.() && window.Island.kind?.() === 'island';
  if (typeof socket !== 'undefined') {
    socket.on('cops', s => { const was = g?.state; g = s; if (s) skew = s.serverNow - Date.now(); if (!s || s.state !== 'run') { clearBots(); ping = []; } if (s?.state === 'run' && was !== 'run') { caughtSent = false; const m = mine(); if (m) toast(m.role === 'voleur' ? '🦹 Tu es le VOLEUR ! Tu viens de braquer la banque : fuis et tiens 3 minutes sans te faire attraper !' : '👮 Tu es GENDARME ! Le voleur vient de braquer une banque : attrape-le en restant tout près de lui !'); } render(); });
    socket.on('cops_ping', d => { ping = d.ping || []; near = Object.fromEntries((d.near || []).map(n => [n.id, n.near])); render(); });
    socket.on('cops_event', e => { if (e.lobby && !inCity()) return; toast(e.msg); });
  }
  async function open() {
    const m = mine();
    if (g?.state === 'run' || g?.state === 'end') return toast(m ? '🚓 Tu es déjà dans la partie !' : '🚓 Une partie est en cours : attends la fin pour jouer');
    if (m) return toast('🚓 Tu es inscrit : la partie commence bientôt');
    const close = modal(el('h3', {}, '🚓 Gendarmes et voleurs'),
      el('p', {}, '🦹 Le voleur braque une banque de la Ville et doit tenir ', el('b', {}, '3 minutes'), ' sans se faire attraper.'),
      el('p', {}, '👮 Les gendarmes voient où il était toutes les 4 secondes (une colonne rouge) : pour l\'arrêter, il faut rester ', el('b', {}, 'tout près de lui'), ' un petit moment.'),
      el('p', { class: 'help' }, 'Les rôles sont tirés au sort (1 voleur pour 4 joueurs). Tout seul ? Tu es le voleur, et deux voitures de police te prennent en chasse ! 💰 Voleur qui s\'échappe : 80 pièces (40 en solo) · gendarme qui arrête : 60 pièces.'),
      el('button', { class: 'btn btn-primary', style: 'width:100%', onclick: async () => { const r = await ack('cops_join'); if (r.error) return toast(r.error); close(); toast('🚓 Inscrit ! La partie démarre dans quelques secondes'); } }, g?.state === 'lobby' ? `🚓 Rejoindre la partie (${g.players.length} inscrit${g.players.length > 1 ? 's' : ''})` : '🚓 Lancer une partie'),
      el('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:8px', onclick: () => close() }, 'Fermer'));
  }
  const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function render() {
    const root = window.Island?.root?.(); if (!root) return;
    if (!hud) hud = el('div', { class: 'cp-hud hidden' });
    if (!root.contains(hud)) root.append(hud);
    const m = mine();
    if (!g || !inCity() || (!m && g.state !== 'lobby')) { hud.classList.add('hidden'); return; }
    hud.classList.remove('hidden'); hud.className = 'cp-hud' + (m?.role === 'voleur' ? ' rob' : m?.role === 'gendarme' ? ' cop' : '');
    if (g.state === 'lobby') {
      hud.replaceChildren(el('b', {}, `🚓 Gendarmes et voleurs · départ dans ${mmss(g.lobbyEnd - srvNow())}`), el('small', {}, `${g.players.length} joueur${g.players.length > 1 ? 's' : ''} : ${g.players.map(p => p.name).join(', ')}`),
        el('div', { class: 'cp-row' }, !m ? el('button', { class: 'btn btn-sm btn-primary', onclick: async () => { const r = await ack('cops_join'); if (r.error) toast(r.error); } }, 'Rejoindre') : el('button', { class: 'btn btn-sm', onclick: () => ack('cops_leave') }, 'Quitter'),
          m && g.host === me() && g.players.length > 1 ? el('button', { class: 'btn btn-sm btn-primary', onclick: () => ack('cops_start') }, '▶ Lancer maintenant') : null));
    } else if (g.state === 'run') {
      const left = g.startAt - srvNow(), rob = g.players.filter(p => p.role === 'voleur'), free = rob.filter(p => !p.caught).length;
      const head = left > 0 ? `⏱️ C'est parti dans ${Math.ceil(left / 1000)}…` : `⏱️ ${mmss(g.endAt - srvNow())}`;
      let line = '';
      if (m.role === 'voleur') line = m.caught ? '🚔 Tu t\'es fait arrêter…' : (near[m.id] > 0 ? '🚨 UN GENDARME EST SUR TOI ! FUIS !' : '🦹 Fuis ! Les gendarmes voient ta position toutes les 4 s');
      else { const p = ping[0]; line = free ? `👮 ${free} voleur${free > 1 ? 's' : ''} en fuite${p ? ` · vu il y a ${Math.round((srvNow() - p.at) / 1000)} s` : ''}` : '🚔 Tous arrêtés !'; }
      hud.replaceChildren(el('b', {}, head + (m.role === 'voleur' ? ' · 🦹 VOLEUR' : ' · 👮 GENDARME')), el('small', {}, line), el('div', { class: 'cp-row' }, el('button', { class: 'btn btn-sm', onclick: () => { if (confirm('Quitter la partie ?')) ack('cops_leave'); } }, 'Abandonner')));
    } else if (g.state === 'end' && g.result) {
      const won = m && ((g.result.win === 'voleurs' && m.role === 'voleur' && !m.caught) || (g.result.win === 'gendarmes' && m.role === 'gendarme'));
      hud.replaceChildren(el('b', {}, g.result.win === 'voleurs' ? '🦹 Les voleurs gagnent !' : '👮 Les gendarmes gagnent !'), el('small', {}, g.result.why + (m ? (won ? ' · 🎉 Bravo !' : '') : '')));
      const k = g.startAt + ':end'; if (endShown !== k && m) { endShown = k; toast(won ? '🎉 Victoire ! Tes pièces sont arrivées 💰' : '😅 Perdu… retente ta chance !'); }
    }
  }
  setInterval(() => { if (g) render(); }, 1000);

  // ---------- la Ville 3D ----------
  function lightTex(c) { const [cv, x] = c.cnv(64, 64), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return c.tex(cv); }
  let LT = null;
  function gyro(c) { const { THREE } = c; LT = LT || lightTex(c); const gg = new THREE.Group(); const r = new THREE.Sprite(new THREE.SpriteMaterial({ map: LT, color: 0xff2020, transparent: true, depthWrite: false, toneMapped: false })), b = new THREE.Sprite(new THREE.SpriteMaterial({ map: LT, color: 0x2060ff, transparent: true, depthWrite: false, toneMapped: false })); r.position.x = -11; b.position.x = 11; r.scale.setScalar(38); b.scale.setScalar(38); const base = new THREE.Mesh(new THREE.BoxGeometry(30, 6, 10), new THREE.MeshBasicMaterial({ color: 0x222831 })); base.position.y = -8; gg.add(base, r, b); gg.userData = { r, b }; c.scene.add(gg); return gg; }
  function policeCar(c) {
    const { THREE, STD } = c, gg = new THREE.Group(), W = STD({ color: 0xf4f6fa, roughness: .3, metalness: .3 }), B = STD({ color: 0x0d2a7a, roughness: .35, metalness: .3 }), D = STD({ color: 0x111317, roughness: .6 }), G = STD({ color: 0x0c141c, roughness: .05, metalness: .5 });
    const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = c.SH; gg.add(o); return o; };
    add(new THREE.BoxGeometry(48, 22, 108), W, 0, 22, 0); add(new THREE.BoxGeometry(49, 7, 108), B, 0, 22, 0); add(new THREE.BoxGeometry(42, 18, 54), G, 0, 42, 6); add(new THREE.BoxGeometry(40, 3, 50), W, 0, 52, 6);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = add(new THREE.CylinderGeometry(10, 10, 8, 14), D, sx * 24, 10, sz * 34); w.rotation.z = Math.PI / 2; }
    const l = gyro(c); c.scene.remove(l); l.position.set(0, 60, 6); gg.add(l); gg.userData.l = l.userData;
    c.scene.add(gg); return gg;
  }
  function clearBots() { for (const b of bots) X?.scene?.remove(b.g); bots = []; sirenOff(); }
  function sirenOn() { if (siren) return; try { const C = new (window.AudioContext || window.webkitAudioContext)(), o = C.createOscillator(), lfo = C.createOscillator(), lg = C.createGain(), g2 = C.createGain(); o.type = 'square'; o.frequency.value = 760; lfo.frequency.value = .9; lg.gain.value = 180; lfo.connect(lg).connect(o.frequency); const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; g2.gain.value = 0; o.connect(lp).connect(g2).connect(C.destination); o.start(); lfo.start(); siren = { C, g2, o, lfo }; } catch (e) {} }
  function sirenOff() { if (!siren) return; const s = siren; siren = null; try { s.g2.gain.setTargetAtTime(0, s.C.currentTime, .2); setTimeout(() => { try { s.o.stop(); s.lfo.stop(); s.C.close(); } catch (e) {} }, 800); } catch (e) {} }
  function step(t, dt, c) {
    X = c; const m = mine(), A = c.A, meP = A?.players.get(A.me);
    const running = g?.state === 'run' && m && srvNow() > g.startAt;
    // 🚨 les gyrophares sur la tête des gendarmes (et sur moi si je suis gendarme)
    const copIds = new Set(running ? g.players.filter(p => p.role === 'gendarme').map(p => p.id) : []);
    for (const [id, L] of lights) if (!copIds.has(id)) { c.scene.remove(L); lights.delete(id); }
    for (const id of copIds) { const p = A.players.get(id); if (!p) continue; let L = lights.get(id); if (!L) { L = gyro(c); lights.set(id, L); } const x = id === A.me ? c.pos.x : p.x, y = id === A.me ? c.pos.y : p.y; L.position.set(x, 64, y); const ph = Math.sin(t * 12) > 0; L.userData.r.material.opacity = ph ? 1 : .15; L.userData.b.material.opacity = ph ? .15 : 1; }
    // 🔴 là où le voleur a été vu (pour les gendarmes)
    const mk = (running && m.role === 'gendarme' ? ping.map(p => p.x + ',' + p.y).join(';') : '') + '|' + (running && m.role === 'voleur' && g.bank && srvNow() - g.startAt < 8000 ? 'bank' : '');
    if (mk !== markKey) { markKey = mk; for (let i = 0; i < 4; i++) window.City3D?.marker('cops' + i, running && m.role === 'gendarme' && ping[i] ? { x: ping[i].x, y: ping[i].y, color: '#ff2020', icon: '🦹' } : null);
      window.City3D?.marker('copsbank', mk.endsWith('bank') ? { x: g.bank.x, y: g.bank.y, color: '#38dce6', icon: '🏦', small: true } : null); }
    // 🚔 tout seul : deux voitures de police me poursuivent
    let closest = 1e9;
    if (running && g.solo && m.role === 'voleur' && !m.caught && meP) {
      if (!bots.length) { const P = c.CM.PLAZA; for (let k = 0; k < 2; k++) { const gg = policeCar(c); bots.push({ g: gg, x: P.x + (k ? 200 : -200), y: P.y + 260, a: 0, v: 0, near: 0, sp: 640 + k * 70 }); } }
      const el2 = (srvNow() - g.startAt) / 1000, boost = 1 + Math.min(.35, el2 / 400);
      for (const b of bots) {
        const dx = meP.x - b.x, dy = meP.y - b.y, d = Math.hypot(dx, dy); closest = Math.min(closest, d);
        let want = Math.atan2(dx, dy); const v = Math.min(b.sp * boost, d * 3);
        let moved = false;
        for (const off of [0, .5, -.5, 1, -1, 1.6, -1.6]) { const a = want + off, nx = b.x + Math.sin(a) * v * dt, ny = b.y + Math.cos(a) * v * dt; if (!c.wallAt(nx, ny) && !c.CM.inWater(nx, ny)) { b.a += (((a - b.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 6); b.x = nx; b.y = ny; moved = true; break; } }
        if (!moved) { b.x += Math.sin(want) * 40 * dt; b.y += Math.cos(want) * 40 * dt; }
        b.g.position.set(b.x, 0, b.y); b.g.rotation.y = b.a; const ph = Math.sin(t * 12) > 0; b.g.userData.l.r.material.opacity = ph ? 1 : .15; b.g.userData.l.b.material.opacity = ph ? .15 : 1;
        b.near = d < 120 ? b.near + dt : Math.max(0, b.near - dt * .5);
        if (b.near > 1 && !caughtSent) { caughtSent = true; socket.emit('cops_botcaught'); }
      }
    } else if (bots.length) clearBots();
    // 🔊 la sirène : le voleur l'entend quand un gendarme approche
    if (running && m.role === 'voleur' && !m.caught && meP) { for (const id of copIds) { const p = A.players.get(id); if (p) closest = Math.min(closest, Math.hypot(p.x - meP.x, p.y - meP.y)); } }
    else if (running && m.role === 'gendarme') closest = 600;
    const vol = running && closest < 2500 ? Math.max(0, 1 - closest / 2500) * .05 : 0;
    if (vol > 0) { sirenOn(); siren?.g2.gain.setTargetAtTime(document.hidden ? 0 : vol, siren.C.currentTime, .2); } else sirenOff();
  }
  function stop() { clearBots(); for (const L of lights.values()) X?.scene?.remove(L); lights.clear(); hud?.classList.add('hidden'); }
  const plugin = { step, stop };
  const tryPlug = () => { if (window.City3D?.plug) window.City3D.plug(plugin); else setTimeout(tryPlug, 500); }; tryPlug();
  return { open, state: () => g };
})();
window.Cops = Cops;
