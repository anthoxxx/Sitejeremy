// The Paradise — 🚓 Gendarmes et voleurs dans la Ville (côté serveur)
// Une partie à la fois : on s'inscrit pendant 45 s, puis le voleur (ou les voleurs) braque une banque et doit tenir 3 minutes
// sans se faire attraper. Les gendarmes voient sa position toutes les quelques secondes et doivent rester tout près de lui pour l'arrêter.
// Tout seul ? Le voleur affronte deux voitures de police.
const CityMap = require('./public/js/citymap.js');
module.exports = function setupCops({ io, coins, island, getUser }) {
  const D = CityMap.build(), now = () => Date.now();
  const BANKS = D.shops.filter(s => s.k === 4).map(s => ({ x: Math.round(s.x), y: Math.round(s.y) }));
  const LOBBY = 45000, RUN = 180000, CATCH_D = 150, CATCH_MS = 1200, PING = 4000;
  let g = null, tick = null; const soloDay = new Map();
  const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const out = () => g && { state: g.state, lobbyEnd: g.lobbyEnd, startAt: g.startAt, endAt: g.endAt, host: g.host, solo: g.solo, bank: g.bank,
    players: [...g.players.values()].map(p => ({ id: p.id, name: p.name, role: p.role, caught: !!p.caught })), result: g.result || null, ping: g.ping || null, serverNow: now() };
  const send = () => io.emit('cops', out());
  function end(result) {
    if (!g || g.state === 'end') return; g.state = 'end'; g.result = result; clearInterval(tick); tick = null;
    const pay = (uid, n, why) => { try { const u = getUser(uid); if (u && !u.is_guest && n > 0) coins.earn(uid, n, why); } catch (e) {} };
    const robbers = [...g.players.values()].filter(p => p.role === 'voleur'), cops = [...g.players.values()].filter(p => p.role === 'gendarme');
    for (const r of robbers) if (!r.caught) { if (g.solo) { const k = r.id + ':' + day(), n = soloDay.get(k) || 0; soloDay.set(k, n + 1); if (n < 3) pay(r.id, 40, '🦹 Gendarmes et voleurs : échappé à la police'); } else pay(r.id, 80, '🦹 Gendarmes et voleurs : le braquage a réussi'); }
    if (!g.solo) for (const c of cops) { const n = c.catches || 0; pay(c.id, n ? 30 + n * 30 : (result.win === 'gendarmes' ? 20 : 5), '👮 Gendarmes et voleurs'); }
    send(); setTimeout(() => { if (g && g.state === 'end') { g = null; io.emit('cops', null); } }, 15000);
  }
  function start() {
    if (!g || g.state !== 'lobby') return;
    const L = [...g.players.values()].filter(p => island.posOf(p.id)?.scene === 'island');
    if (!L.length) { g = null; io.emit('cops', null); return; }
    for (const p of g.players.keys()) if (!L.find(x => x.id === p)) g.players.delete(p);
    g.solo = L.length === 1;
    for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; }
    const nr = Math.max(1, Math.round(L.length / 4));
    const P = CityMap.PLAZA; let bank = BANKS[0];
    const far = BANKS.filter(b => Math.hypot(b.x - P.x, b.y - P.y) > 3000); bank = (far.length ? far : BANKS)[Math.floor(Math.random() * (far.length || BANKS.length))] || { x: P.x + 3000, y: P.y };
    g.bank = bank;
    L.forEach((p, i) => { p.role = i < nr ? 'voleur' : 'gendarme'; p.caught = false; p.near = 0; p.catches = 0;
      const a = Math.random() * Math.PI * 2, base = p.role === 'voleur' ? bank : P, r = p.role === 'voleur' ? 60 : 260;
      let x = base.x + Math.cos(a) * r, y = base.y + Math.sin(a) * r; if (!CityMap.walk(x, y)) { x = base.x; y = base.y; } island.teleport(p.id, x, y); });
    g.state = 'run'; g.startAt = now() + 5000; g.endAt = g.startAt + RUN; g.pingAt = 0; send();
    tick = setInterval(step, 250);
  }
  function step() {
    if (!g || g.state !== 'run') return; const t = now();
    if (t < g.startAt) return;
    const robbers = [...g.players.values()].filter(p => p.role === 'voleur' && !p.caught), cops = [...g.players.values()].filter(p => p.role === 'gendarme');
    for (const r of robbers) { const rp = island.posOf(r.id); if (!rp || rp.scene !== 'island') { r.caught = true; r.left = true; continue; }
      let close = null; for (const c of cops) { const cp = island.posOf(c.id); if (cp && cp.scene === 'island' && Math.hypot(cp.x - rp.x, cp.y - rp.y) < CATCH_D) { close = c; break; } }
      r.near = close ? r.near + 250 : Math.max(0, r.near - 125);
      if (close && r.near >= CATCH_MS) { r.caught = true; close.catches = (close.catches || 0) + 1; io.emit('cops_event', { msg: `🚨 ${close.name} a arrêté ${r.name} !` }); send(); } }
    if (!g.solo && !cops.some(c => island.posOf(c.id)?.scene === 'island')) return end({ win: 'voleurs', why: 'Les gendarmes sont tous partis' });
    if ([...g.players.values()].filter(p => p.role === 'voleur').every(p => p.caught)) return end({ win: 'gendarmes', why: 'Tous les voleurs sont sous les verrous 🚔' });
    if (t >= g.endAt) return end({ win: 'voleurs', why: 'Le voleur a tenu 3 minutes : le butin est à lui 💰' });
    if (t - g.pingAt >= PING) { g.pingAt = t; g.ping = robbers.map(r => { const p = island.posOf(r.id); return p ? { id: r.id, x: Math.round(p.x), y: Math.round(p.y), at: t } : null; }).filter(Boolean); io.emit('cops_ping', { ping: g.ping, near: robbers.map(r => ({ id: r.id, near: r.near })) }); }
  }
  function onConnection(socket, uid, current) {
    if (g) socket.emit('cops', out());
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    socket.on('cops_join', cb => {
      const u = current(); if (!u) return ack(cb, { error: 'Connecte-toi' });
      if (island.posOf(uid)?.scene !== 'island') return ack(cb, { error: '🚓 Le jeu se joue dans la Ville 🏙️' });
      if (g && g.state !== 'lobby') return ack(cb, { error: '🚓 Une partie est déjà en cours : attends la fin !' });
      if (!g) { g = { state: 'lobby', players: new Map(), host: uid, lobbyEnd: now() + LOBBY }; g.timer = setTimeout(start, LOBBY); io.emit('cops_event', { msg: `🚓 ${u.username} lance une partie de Gendarmes et voleurs dans la Ville ! Rejoins-la (💼 Missions) avant 45 s`, lobby: true }); }
      if (g.players.size >= 16) return ack(cb, { error: 'La partie est pleine' });
      g.players.set(uid, { id: uid, name: u.username, role: '' }); send(); ack(cb, { ok: true });
    });
    socket.on('cops_leave', cb => { if (g?.state === 'lobby' && g.players.delete(uid)) { if (!g.players.size) { clearTimeout(g.timer); g = null; io.emit('cops', null); } else { if (g.host === uid) g.host = [...g.players.keys()][0]; send(); } } else if (g?.state === 'run') { const p = g.players.get(uid); if (p && p.role === 'voleur' && !p.caught) { p.caught = true; p.left = true; send(); } else if (p) { g.players.delete(uid); send(); } } ack(cb, { ok: true }); });
    socket.on('cops_start', cb => { if (!g || g.state !== 'lobby' || g.host !== uid) return ack(cb, { error: 'Seul celui qui a lancé la partie peut démarrer' }); clearTimeout(g.timer); start(); ack(cb, { ok: true }); });
    // tout seul contre les voitures de police : c'est l'écran du voleur qui les fait rouler, et qui dit quand elles l'ont attrapé
    socket.on('cops_botcaught', () => { if (!g || g.state !== 'run' || !g.solo) return; const p = g.players.get(uid); if (!p || p.role !== 'voleur' || p.caught) return; p.caught = true; io.emit('cops_event', { msg: `🚔 La police a arrêté ${p.name} !` }); end({ win: 'gendarmes', why: 'Les voitures de police t\'ont coincé 🚔' }); });
  }
  return { onConnection, state: out };
};
