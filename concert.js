// The Paradise — 🎤 Le grand concert de la plage (côté serveur)
// Une scène géante sur la plage de la Ville : quelqu'un monte aux platines et met une musique (lien ou recherche YouTube),
// tout le monde près de la scène l'entend en même temps. Les feux d'artifice partent pour tout le monde.
module.exports = function setupConcert({ io, search = null, isEmbeddable = null, modScan = null, isStaff = () => false }) {
  const now = () => Date.now();
  const ytId = s => { const m = String(s || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{11})/) || String(s || '').match(/^([\w-]{11})$/); return m ? m[1] : null; };
  let track = null, lastBoom = 0; const userBoom = new Map();
  const state = () => ({ track, serverNow: now() });
  const ack = (cb, v) => { if (typeof cb === 'function') cb(v); };
  function onConnection(socket, uid, current) {
    socket.emit('concert', state());
    socket.on('concert_search', async (q, cb) => {
      const s = String(q || '').trim().slice(0, 120); if (!s) return ack(cb, { results: [] });
      const id = ytId(s); if (id) return ack(cb, { results: [{ videoId: id, title: 'Vidéo YouTube (lien)', length: '' }] });
      if (!search) return ack(cb, { error: 'Colle plutôt un lien YouTube' });
      try { const r = await search(s); ack(cb, { results: r.slice(0, 8).map(x => ({ videoId: x.videoId, title: x.title, length: x.length || '', channel: x.channel || '' })) }); } catch (e) { ack(cb, { error: 'La recherche ne marche pas pour le moment : colle un lien YouTube' }); }
    });
    socket.on('concert_play', async (item, cb) => {
      const u = current(); if (!u || u.is_guest) return ack(cb, { error: '🎧 Inscris-toi pour monter aux platines !' });
      if (!item) return ack(cb, { error: 'Choisis une musique' });
      const mine = track && track.byId === uid, free = !track || now() - track.at > 90000;
      if (item.stop) { if (!track) return ack(cb, { ok: true }); if (!mine && !isStaff(u)) return ack(cb, { error: 'Seul le DJ du moment peut arrêter la musique' }); track = null; io.emit('concert', state()); return ack(cb, { ok: true }); }
      if (!free && !mine && !isStaff(u)) return ack(cb, { error: `🎧 ${track.by} est aux platines : tu pourras changer la musique dans ${Math.ceil((90000 - (now() - track.at)) / 1000)} s` });
      const id = ytId(item.videoId || item.url); if (!id) return ack(cb, { error: 'Lien YouTube invalide' });
      if (isEmbeddable && !(await isEmbeddable(id))) return ack(cb, { error: '⚠️ Cette vidéo ne peut pas être lue en dehors de YouTube. Choisis-en une autre !' });
      const t = String(item.title || 'Vidéo YouTube').slice(0, 120);
      track = { videoId: id, title: modScan ? modScan(t).text : t, by: u.username, byId: uid, at: now() };
      io.emit('concert', state()); ack(cb, { ok: true });
    });
    socket.on('concert_boom', (kind, cb) => {
      const t = now(); if (t - lastBoom < 6000) return ack(cb, { error: '🎆 Les feux sont en train de se recharger…' });
      if (t - (userBoom.get(uid) || 0) < 20000) return ack(cb, { error: '🎆 Attends un peu avant de relancer un feu d\'artifice' });
      lastBoom = t; userBoom.set(uid, t); const u = current();
      io.emit('concert_boom', { by: u?.username || '', seed: Math.floor(Math.random() * 1e9), kind: kind === 'coeur' ? 'coeur' : 'bouquet' }); ack(cb, { ok: true });
    });
  }
  return { onConnection, state };
};
