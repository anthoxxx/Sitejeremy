// The Paradise — 📻 Le talkie-walkie de la Ville : on choisit un canal (1 à 99), on maintient le bouton pour parler,
// et tous ceux qui sont sur le même canal entendent le message (comme une vraie radio). Rien n'est enregistré.
module.exports = function setupTalkie({ io }) {
  const chanOf = new Map(); // socket.id → canal
  const count = ch => { const r = io.sockets.adapter.rooms.get('talkie:' + ch); return r ? r.size : 0; };
  return {
    onConnection(socket, uid, current) {
      let last = 0;
      socket.on('talkie_join', (ch, ack) => {
        const old = chanOf.get(socket.id); if (old) { socket.leave('talkie:' + old); io.to('talkie:' + old).emit('talkie_count', { ch: old, n: count(old) }); }
        ch = Math.round(Number(ch)); if (!(ch >= 1 && ch <= 99)) { chanOf.delete(socket.id); return ack && ack({ ok: true, ch: 0 }); }
        chanOf.set(socket.id, ch); socket.join('talkie:' + ch); io.to('talkie:' + ch).emit('talkie_count', { ch, n: count(ch) });
        ack && ack({ ok: true, ch, n: count(ch) });
      });
      socket.on('talkie_msg', (msg, ack) => {
        const ch = chanOf.get(socket.id), u = current(); if (!ch || !u) return ack && ack({ error: 'Choisis d\'abord un canal 📻' });
        const now = Date.now(); if (now - last < 1500) return ack && ack({ error: 'Attends un peu avant de reparler' }); last = now;
        const data = msg?.data, type = String(msg?.type || '').slice(0, 60), ms = Math.min(20000, Math.max(0, Number(msg?.ms) || 0));
        if (!(data instanceof Buffer || data instanceof ArrayBuffer) || (data.byteLength || data.length) > 600000 || !/^audio\//.test(type)) return ack && ack({ error: 'Message trop long' });
        socket.to('talkie:' + ch).emit('talkie_msg', { ch, from: u.username, color: u.color || '', uid, type, ms, data });
        ack && ack({ ok: true, n: count(ch) - 1 });
      });
      socket.on('disconnect', () => { const ch = chanOf.get(socket.id); chanOf.delete(socket.id); if (ch) io.to('talkie:' + ch).emit('talkie_count', { ch, n: count(ch) }); });
    },
  };
};
