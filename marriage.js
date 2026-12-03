// The Paradise — 💍 Les mariages (côté serveur)
// On demande quelqu'un en mariage depuis son profil (avec une bague), il répond oui ou non. Les fiancés se retrouvent ensuite
// à la chapelle de la plage, dans la Ville, pour la cérémonie : cloches, pluie de riz et de pétales, et tout le monde est prévenu.
// Le profil des mariés affiche « 💍 Marié(e) à … ». On peut rompre les fiançailles ou divorcer.
module.exports = function setupMarriage({ app, auth, db, io, coins, island, getUser, notify, emitToUser, isBlocked = () => false, refresh = () => {} }) {
  const CityMap = require('./public/js/citymap.js');
  db.exec(`CREATE TABLE IF NOT EXISTS marriages (id INTEGER PRIMARY KEY AUTOINCREMENT, a INTEGER NOT NULL, b INTEGER NOT NULL, status TEXT NOT NULL, ring TEXT NOT NULL DEFAULT 'argent',
    message TEXT NOT NULL DEFAULT '', proposed_at INTEGER NOT NULL, engaged_at INTEGER, married_at INTEGER, ended_at INTEGER)`);
  db.exec('CREATE INDEX IF NOT EXISTS marriages_a ON marriages(a, status)'); db.exec('CREATE INDEX IF NOT EXISTS marriages_b ON marriages(b, status)');
  const RINGS = { argent: { name: 'Bague en argent', icon: '💍', price: 100 }, or: { name: 'Bague en or', icon: '💛', price: 300 }, diamant: { name: 'Bague en diamant', icon: '💎', price: 800 } };
  const now = () => Date.now(), CH = CityMap.CHAPEL, NEAR = 500;
  const live = id => db.prepare("SELECT * FROM marriages WHERE (a=? OR b=?) AND status IN ('engaged','married') ORDER BY id DESC LIMIT 1").get(id, id);
  // ce qui s'affiche sur le profil (gardé en mémoire : le profil est demandé très souvent)
  const cache = new Map();
  function badge(uid) {
    if (cache.has(uid)) return cache.get(uid);
    const m = live(uid); let v = null;
    if (m) { const o = getUser(m.a === uid ? m.b : m.a); if (o) v = { status: m.status, id: m.id, partner: { id: o.id, username: o.username, color: o.color }, ring: m.ring, ringIcon: RINGS[m.ring]?.icon || '💍', since: m.status === 'married' ? m.married_at : m.engaged_at }; }
    cache.set(uid, v); return v;
  }
  const touch = (...ids) => { for (const id of ids) { cache.delete(id); try { refresh(id); } catch (e) {} } };
  const recent = []; // les mariages des 30 dernières minutes (la voiture « Just Married » et les cœurs dans la Ville)
  const recentOut = () => { const t = now(); while (recent.length && t - recent[0].at > 1800000) recent.shift(); return recent; };
  const userOk = u => u && !u.is_guest && !u.banned;
  app.get('/api/marriage', auth, (req, res) => {
    const me = req.user.id, pend = db.prepare("SELECT * FROM marriages WHERE b=? AND status='proposed' ORDER BY id DESC").all(me).map(m => { const u = getUser(m.a); return u ? { id: m.id, from: { id: u.id, username: u.username, color: u.color }, ring: m.ring, ringIcon: RINGS[m.ring]?.icon, ringName: RINGS[m.ring]?.name, message: m.message, at: m.proposed_at } : null; }).filter(Boolean);
    const sent = db.prepare("SELECT * FROM marriages WHERE a=? AND status='proposed' ORDER BY id DESC LIMIT 1").get(me);
    res.json({ rings: Object.entries(RINGS).map(([id, r]) => ({ id, ...r })), mine: badge(me), proposals: pend, sent: sent ? { id: sent.id, to: getUser(sent.b)?.username || '?' } : null, recent: recentOut(), chapel: { x: CH.x, y: CH.y } });
  });
  app.post('/api/marriage/propose', auth, (req, res) => {
    const me = getUser(req.user.id), to = getUser(Number(req.body?.to)), ring = RINGS[req.body?.ring] ? req.body.ring : 'argent', msg = String(req.body?.message || '').slice(0, 200);
    if (!userOk(me)) return res.status(403).json({ error: '💍 Inscris-toi pour pouvoir te marier' });
    if (!userOk(to) || to.id === me.id) return res.status(400).json({ error: 'Impossible de demander cette personne en mariage' });
    if (isBlocked(to.id, me.id) || isBlocked(me.id, to.id)) return res.status(400).json({ error: 'Impossible de demander cette personne en mariage' });
    if (live(me.id)) return res.status(400).json({ error: '💍 Tu es déjà fiancé(e) ou marié(e) !' });
    if (live(to.id)) return res.status(400).json({ error: `💍 ${to.username} est déjà fiancé(e) ou marié(e)` });
    if (db.prepare("SELECT 1 FROM marriages WHERE a=? AND status='proposed'").get(me.id)) return res.status(400).json({ error: '💌 Tu as déjà fait une demande : attends la réponse (ou annule-la)' });
    if (db.prepare("SELECT 1 FROM marriages WHERE a=? AND b=? AND status='refused' AND ended_at>?").get(me.id, to.id, now() - 86400000)) return res.status(400).json({ error: '💔 Cette personne a dit non il y a moins de 24 h… laisse-lui un peu de temps' });
    const R = RINGS[ring]; if (!coins.spend(me.id, R.price, `💍 ${R.name} pour ${to.username}`)) return res.status(400).json({ error: `Il te faut ${R.price} pièces pour la ${R.name.toLowerCase()} 💰` });
    const id = db.prepare("INSERT INTO marriages (a,b,status,ring,message,proposed_at) VALUES (?,?,'proposed',?,?,?)").run(me.id, to.id, ring, msg, now()).lastInsertRowid;
    try { notify(to.id, { type: 'marriage', icon: R.icon, title: `${me.username} te demande en mariage ! 💍`, text: msg || 'Ouvre ton profil pour répondre', data: { id } }); } catch (e) {}
    emitToUser(to.id, 'marriage_proposal', { id, from: { id: me.id, username: me.username, color: me.color }, ring, ringIcon: R.icon, ringName: R.name, message: msg });
    res.json({ ok: true, coins: coins.balance(me.id) });
  });
  app.post('/api/marriage/answer', auth, (req, res) => {
    const m = db.prepare("SELECT * FROM marriages WHERE id=? AND b=? AND status='proposed'").get(Number(req.body?.id), req.user.id);
    if (!m) return res.status(404).json({ error: 'Demande introuvable' });
    const a = getUser(m.a), b = getUser(m.b);
    if (!req.body?.yes) { db.prepare("UPDATE marriages SET status='refused', ended_at=? WHERE id=?").run(now(), m.id); const back = Math.floor((RINGS[m.ring]?.price || 0) / 2); if (back) coins.earn(m.a, back, '💍 La moitié de la bague revendue'); try { notify(m.a, { type: 'marriage', icon: '💔', title: `${b.username} a dit non…`, text: `Ta bague a été revendue : +${back} pièces` }); } catch (e) {} emitToUser(m.a, 'marriage_update', {}); return res.json({ ok: true }); }
    if (live(m.a) || live(m.b)) { db.prepare("UPDATE marriages SET status='refused', ended_at=? WHERE id=?").run(now(), m.id); return res.status(400).json({ error: 'L\'un de vous est déjà fiancé(e) ou marié(e)' }); }
    db.prepare("UPDATE marriages SET status='engaged', engaged_at=? WHERE id=?").run(now(), m.id);
    db.prepare("UPDATE marriages SET status='refused', ended_at=? WHERE status='proposed' AND (a IN (?,?) OR b IN (?,?))").run(now(), m.a, m.b, m.a, m.b);
    touch(m.a, m.b);
    try { notify(m.a, { type: 'marriage', icon: '💞', title: `${b.username} a dit OUI ! 💍`, text: 'Retrouvez-vous à la chapelle de la plage (dans la Ville) pour vous marier 💒' }); } catch (e) {}
    emitToUser(m.a, 'marriage_update', { yes: b.username }); emitToUser(m.b, 'marriage_update', {});
    io.emit('marriage_news', { msg: `💞 ${a.username} et ${b.username} sont fiancés !` });
    res.json({ ok: true, mine: badge(req.user.id) });
  });
  // 💒 la cérémonie : les deux fiancés doivent être devant la chapelle de la plage
  app.post('/api/marriage/wed', auth, (req, res) => {
    const m = live(req.user.id); if (!m || m.status !== 'engaged') return res.status(400).json({ error: 'Il faut d\'abord être fiancé(e) 💍' });
    const pa = island.posOf(m.a), pb = island.posOf(m.b), near = p => p && p.scene === 'island' && Math.hypot(p.x - CH.x, p.y - CH.y) < NEAR;
    const other = getUser(m.a === req.user.id ? m.b : m.a);
    if (!near(req.user.id === m.a ? pa : pb)) return res.status(400).json({ error: '💒 Va devant la chapelle de la plage, dans la Ville' });
    if (!near(req.user.id === m.a ? pb : pa)) { emitToUser(other.id, 'marriage_call', { from: req.user.username }); return res.status(400).json({ error: `💒 ${other.username} doit te rejoindre devant la chapelle (on l'a prévenu(e) !)` }); }
    db.prepare("UPDATE marriages SET status='married', married_at=? WHERE id=?").run(now(), m.id);
    touch(m.a, m.b);
    const a = getUser(m.a), b = getUser(m.b);
    for (const id of [m.a, m.b]) try { coins.earn(id, 100, '💒 Cadeau de mariage'); } catch (e) {}
    const w = { a: { id: a.id, username: a.username }, b: { id: b.id, username: b.username }, at: now(), ring: m.ring }; recent.push(w);
    io.emit('wedding', w); io.emit('marriage_news', { msg: `💒 ${a.username} et ${b.username} viennent de se marier ! Vive les mariés ! 🎉` });
    res.json({ ok: true, mine: badge(req.user.id) });
  });
  app.post('/api/marriage/cancel', auth, (req, res) => {
    const me = req.user.id, p = db.prepare("SELECT * FROM marriages WHERE a=? AND status='proposed'").get(me);
    if (p && req.body?.what === 'proposal') { db.prepare("UPDATE marriages SET status='cancelled', ended_at=? WHERE id=?").run(now(), p.id); coins.earn(me, RINGS[p.ring]?.price || 0, '💍 Demande annulée : la bague est remboursée'); emitToUser(p.b, 'marriage_update', {}); return res.json({ ok: true, coins: coins.balance(me) }); }
    const m = live(me); if (!m) return res.status(400).json({ error: 'Rien à annuler' });
    const other = m.a === me ? m.b : m.a, u = getUser(me);
    db.prepare("UPDATE marriages SET status=?, ended_at=? WHERE id=?").run(m.status === 'married' ? 'divorced' : 'broken', now(), m.id); touch(m.a, m.b);
    try { notify(other, { type: 'marriage', icon: '💔', title: m.status === 'married' ? `${u.username} a demandé le divorce` : `${u.username} a rompu vos fiançailles`, text: '' }); } catch (e) {}
    emitToUser(other, 'marriage_update', {}); res.json({ ok: true });
  });
  return { badge, recent: recentOut };
};
