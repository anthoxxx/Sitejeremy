// The Paradise — 💼 Les missions de la Ville
// Taxi, chauffeur VTC, livreur Paradise Eats, facteur, fleuriste, urgence pharmacie, réparer une clôture, nettoyer la plage, promener un chien.
// Le GPS te guide, une colonne de lumière marque l'endroit, et tu es payé à la fin (plus si tu as été rapide).
const Missions = (() => {
  let cur = null, info = null, hud = null, loop = null, busy = false, sayAt = 0, said = '', fixing = false;
  const SAY = {
    taxi: ['Bonjour ! Vous pouvez mettre un peu de musique ? 🎶', 'Je suis un peu en retard, on peut se dépêcher ? ⏱️', 'Il fait toujours aussi beau au Paradise ☀️', 'Vous conduisez bien, vous ! 😄', 'Attention au feu rouge ! 🚦', 'C\'est la première fois que je viens ici 🤩', 'Vous avez vu le nouveau cinéma ? Il est immense 🎬'],
    vtc: ['Bonsoir. J\'espère que la voiture est propre 🧐', 'Je préfère une conduite souple, s\'il vous plaît.', 'J\'ai un rendez-vous très important 💼', 'Une petite bouteille d\'eau ? Non ? Dommage… 💧', 'Si on arrive à l\'heure, il y a un pourboire 💸', 'Jolie voiture. Vous l\'avez eue à la concession ? 🚘'],
    eats: ['📱 Le client : « J\'ai trop faim, vous arrivez quand ? 🤤 »', '📱 Le client : « N\'oubliez pas la sauce ! »', '📱 Le client : « C\'est la maison avec les volets bleus 😉 »'],
    colis: ['📦 Un colis pèse une tonne… qu\'est-ce qu\'il y a dedans ?', '📦 « Fragile » est écrit dessus. Doucement dans les virages !'],
    fleurs: ['💐 La carte dit : « De la part de ton admirateur secret… » 😍', '💐 Ça sent trop bon dans la voiture !'],
    pharma: ['💊 Le malade t\'attend, fais vite ! 🤒', '📱 « Merci de vous dépêcher, j\'ai une sacrée fièvre… »'],
    chien: ['🐕 Ouaf ! Ouaf !', '🐕 Le chien tire sur la laisse… il a vu un pigeon 🐦', '🐕 Il remue la queue, il est content 🐾'],
    plage: ['🧹 Une canette, un papier… les touristes exagèrent !', '🐢 Une tortue te dit merci 🐢'],
  };
  const ACT = { pickup: ['📍', 'Va chercher'], drop: ['🏁', 'Va à'], fix: ['🔨', 'Répare la clôture chez'], collect: ['🗑️', 'Ramasse'], walk: ['🌳', 'Emmène le chien jusqu\'à'] };
  const COL = { pickup: '#38e8ff', drop: '#2bff88', fix: '#ffb02e', collect: '#ff5fa2', walk: '#2bff88' };
  const me = () => window.Island?.mine?.();
  const inCity = () => window.Island?.isOpen?.() && window.Island.kind() === 'island';
  const T = () => info?.types?.find(t => t.id === cur?.type);
  async function load() { info = await api('/api/missions'); return info; }
  // ---------- la liste ----------
  async function open() {
    try { await load(); } catch (e) { return toast(e.message); }
    if (info.active && !cur) resume(info.active);
    const d = info.today, close = modal(el('h3', {}, '💼 Les missions de la Ville'),
      el('div', { class: 'ms-today' }, el('small', {}, `Aujourd'hui : ${d.done} mission${d.done > 1 ? 's' : ''} · ${d.got} / ${d.cap} 💰`), el('div', { class: 'ms-bar' }, el('i', { style: `width:${Math.min(100, d.got / d.cap * 100)}%` }))),
      cur ? el('div', { class: 'ms-card', style: 'cursor:default;margin-bottom:10px' }, el('b', {}, `En cours : ${cur.name}`), el('small', {}, objective()), el('button', { class: 'btn btn-sm btn-danger', onclick: () => { close(); cancel(); } }, '✕ Abandonner cette mission')) : null,
      window.Cops ? el('button', { type: 'button', class: 'ms-card ms-cops', onclick: () => { close(); window.Cops.open(); } }, el('b', {}, '🚓 Gendarmes et voleurs'), el('small', {}, 'Le jeu de poursuite dans la Ville : braque la banque et échappe aux gendarmes… ou attrape le voleur ! À plusieurs, ou tout seul contre la police.'), el('em', {}, '💰 jusqu\'à 80 pièces')) : null,
      el('div', { class: 'ms-list' }, ...info.types.map(t => el('button', { type: 'button', class: 'ms-card', onclick: () => { close(); start(t); } }, el('b', {}, t.name), el('small', {}, t.desc), el('em', {}, `💰 ${t.base} à ${t.base + 60} pièces${t.car ? ' · 🚗 en voiture' : ''}`)))));
  }
  async function start(t) {
    if (!inCity()) return toast('💼 Les missions se font dans la Ville 🏙️');
    if (cur) return toast('💼 Tu as déjà une mission en cours');
    if (t.car && !window.City3D?.isDriving?.()) return toast('🚗 Pour cette mission, monte d\'abord dans ta voiture (bouton « Conduire »)');
    const m = me(); if (!m) return;
    try { const r = await api('/api/missions/start', { method: 'POST', body: { type: t.id, x: m.x, y: m.y } }); resume(r.mission); toast(`💼 ${t.name} : c'est parti ! Suis la ligne bleue du GPS`); }
    catch (e) { toast(e.message); }
  }
  function resume(m) { cur = m; said = ''; sayAt = Date.now() + 4000; show(); clearInterval(loop); loop = setInterval(tick, 300); }
  const step = () => cur?.steps?.[cur.i];
  function objective() { const s = step(); if (!s) return ''; const [ic, verb] = ACT[s.act] || ['📍', 'Va à']; return `${ic} ${verb} ${s.label}`; }
  // ---------- le repère, le GPS, la barre en haut ----------
  function show() {
    const s = step(); if (!s || !window.City3D) return;
    const C = window.City3D;
    if (cur.type === 'plage') { cur.steps.forEach((q, k) => C.marker('ms' + k, k >= cur.i ? { x: q.x, y: q.y, color: COL.collect, icon: '🗑️', small: true } : null)); }
    else C.marker('ms', { x: s.x, y: s.y, color: COL[s.act] || '#ffd23f', icon: s.npc ? '🙋' : (ACT[s.act] || ['📍'])[0], npc: s.npc });
    C.gpsPoint({ x: s.x, y: s.y, name: s.label, icon: (ACT[s.act] || ['📍'])[0] });
    render();
  }
  function render() {
    const root = window.Island?.root?.(); if (!root || !cur) return;
    if (!hud || !root.contains(hud)) { hud = el('div', { class: 'ms-hud' }); root.append(hud); }
    { const cp = root.querySelector('.cp'), on = cp && !cp.classList.contains('hidden') && cp.offsetParent !== null; hud.style.top = on ? (cp.getBoundingClientRect().bottom - root.getBoundingClientRect().top + 8) + 'px' : ''; } // (sous le CarPlay quand on conduit)
    const left = Math.round(cur.limit - (Date.now() - cur.startedAt) / 1000), m = me(), s = step(), dist = m && s ? Math.round(Math.hypot(m.x - s.x, m.y - s.y) / 24) : 0;
    hud.replaceChildren(el('div', { class: 'ms-top' }, el('b', {}, cur.name), el('span', { class: 'ms-time' + (left < 0 ? ' late' : '') }, left >= 0 ? `⏱️ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '⏱️ en retard'), el('button', { class: 'btn btn-sm', title: 'Abandonner', onclick: () => { if (confirm('Abandonner la mission ?')) cancel(); } }, '✕')),
      el('p', {}, objective()), el('small', {}, `📏 ${dist} m`),
      el('div', { class: 'ms-steps' }, ...cur.steps.map((_, k) => el('i', { class: k < cur.i ? 'ok' : k === cur.i ? 'now' : '' }))),
      said ? el('div', { class: 'ms-say' }, said) : null);
  }
  // ---------- chaque instant : est-ce qu'on est arrivé ? ----------
  async function tick() {
    if (!cur) return; if (!inCity()) { hud?.remove(); hud = null; return; }
    const m = me(), s = step(); if (!m || !s) return;
    // ce que disent les clients pendant le trajet
    const carrying = cur.i > 0 && ['taxi', 'vtc', 'eats', 'colis', 'fleurs', 'pharma', 'chien'].includes(cur.type) || cur.type === 'plage';
    if (carrying && Date.now() > sayAt && SAY[cur.type]) { said = SAY[cur.type][Math.floor(Math.random() * SAY[cur.type].length)]; sayAt = Date.now() + 14000; setTimeout(() => { said = ''; }, 7000); }
    render();
    const d = Math.hypot(m.x - s.x, m.y - s.y); if (d > (s.act === 'collect' ? 90 : 200) || busy) return;
    const t = T();
    if (t?.car && !window.City3D?.isDriving?.()) { said = '🚗 Remonte dans ta voiture pour continuer la course'; return; }
    if (t?.car && Math.abs(window.City3D?.speed?.() || 0) > 160) { said = s.act === 'pickup' ? '🛑 Ralentis pour que le client puisse monter !' : '🛑 Arrête-toi pour déposer ton client'; return; }
    if (s.act === 'fix') { if (!fixing) fixGame(score => send(m, score)); return; }
    send(m);
  }
  async function send(m, score) {
    busy = true;
    try { const r = await api('/api/missions/step', { method: 'POST', body: { x: m.x, y: m.y, score } });
      if (r.done) return finish(r);
      const s = step(); cur = r.mission; sayAt = Date.now() + 2500;
      const msg = { pickup: cur.type === 'taxi' || cur.type === 'vtc' ? '🙋 Le client monte : « Bonjour ! »' : cur.type === 'chien' ? '🐕 Le chien est tout content de sortir !' : '✅ C\'est récupéré !', drop: '📦 Livré ! Au suivant…', collect: '🗑️ Ramassé !', walk: '🌳 Le chien a fait sa balade, on rentre' }[s.act];
      if (msg) toast(msg); if (s.npc) window.City3D?.marker('ms', null); show();
    } catch (e) { said = e.message; } finally { busy = false; }
  }
  function finish(r) {
    const name = cur.name, type = cur.type; end();
    try { window.LC?.confetti?.(['💰', '🎉', '⭐']); } catch (e) {}
    modal(el('div', { class: 'ms-end' }, el('div', { class: 'ms-big' }, r.fast ? '🏆' : '✅'), el('h3', {}, `${name} : mission réussie !`),
      r.stars ? el('div', { class: 'ms-stars' }, '⭐'.repeat(r.stars) + '☆'.repeat(5 - r.stars)) : null,
      el('div', { class: 'ms-pay' }, `+ ${r.pay} 💰`), r.tip ? el('p', {}, `dont ${r.tip} 💰 de pourboire 😍`) : null,
      el('p', { class: 'help' }, `⏱️ ${Math.floor(r.secs / 60)} min ${r.secs % 60} s${r.fast ? ' : dans les temps, paie complète !' : ` (il fallait moins de ${Math.floor(r.limit / 60)} min ${r.limit % 60} s : paie réduite)`}`),
      r.capped ? el('p', { class: 'help' }, '😴 Tu as atteint le maximum de pièces des missions pour aujourd\'hui. Reviens demain !') : null,
      el('button', { class: 'btn btn-primary', style: 'width:100%;margin-top:8px', onclick: e => { e.target.closest('.modal-back')?.remove(); open(); } }, '💼 Une autre mission')));
    void type;
  }
  function end() { cur = null; clearInterval(loop); loop = null; hud?.remove(); hud = null; const C = window.City3D; if (C) { C.marker('ms', null); for (let k = 0; k < 8; k++) C.marker('ms' + k, null); C.gpsPoint(null); } }
  async function cancel() { try { await api('/api/missions/cancel', { method: 'POST', body: {} }); } catch (e) {} end(); toast('💼 Mission abandonnée'); }
  // 🔨 réparer la clôture : tape au bon moment (quand le curseur est dans le vert), 5 planches à clouer
  function fixGame(done) {
    fixing = true; let pos = 0, dir = 1, ok = 0, tries = 0, raf = 0, speed = 1.1;
    const needle = el('i'), planks = el('div', { class: 'ms-planks' }), msg = el('p', { class: 'help' }, 'Tape sur 🔨 quand le curseur est dans le vert !');
    const draw = () => planks.replaceChildren(...Array.from({ length: 5 }, (_, k) => el('span', {}, k < ok ? '🟫' : '🪵')));
    const run = ts => { pos += dir * speed * .016; if (pos > 1) { pos = 1; dir = -1; } if (pos < 0) { pos = 0; dir = 1; } needle.style.left = pos * 100 + '%'; raf = requestAnimationFrame(run); };
    const hit = () => { tries++; if (pos > .35 && pos < .65) { ok++; speed += .25; msg.textContent = ['Pan ! 🔨', 'Bien cloué ! 💪', 'Parfait ! ✨', 'Encore une ! 🪚', 'Pro du bricolage ! 🛠️'][ok - 1] || 'Bien !'; } else msg.textContent = 'Raté… le clou est tordu 😅 Réessaie !'; draw();
      if (ok >= 5 || tries >= 9) { cancelAnimationFrame(raf); setTimeout(() => { close(); fixing = false; done(ok); if (ok < 3) toast('🔨 Pas assez de planches clouées : retente !'); }, 500); } };
    const close = modal(el('div', { class: 'ms-fix' }, el('h3', {}, '🔨 Répare la clôture'), planks, el('div', { class: 'ms-gauge' }, needle), msg, el('button', { class: 'btn btn-primary ms-hit', onclick: hit }, '🔨 Taper')));
    draw(); raf = requestAnimationFrame(run);
    const back = document.querySelector('.modal-back:last-of-type'); back?.addEventListener('click', e => { if (e.target === back) { cancelAnimationFrame(raf); fixing = false; } });
  }
  // une mission était en cours (rechargement de la page) : on la reprend en entrant dans la Ville
  setInterval(async () => { if (cur || !inCity() || info?.checked) return; try { await load(); info.checked = true; if (info.active) { resume(info.active); toast('💼 Ta mission continue !'); } } catch (e) {} }, 3000);
  return { open, cancel, current: () => cur };
})();
window.Missions = Missions;
