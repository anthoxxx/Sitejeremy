// The Paradise — 🎁 Les cadeaux de Noël cachés dans la Ville (côté serveur)
// Chaque jour de décembre : 14 cadeaux cachés aux mêmes endroits pour tout le monde (ils changent chaque jour),
// et un gros cadeau au pied du grand sapin de la place. Chacun peut ouvrir chaque cadeau une fois par jour.
module.exports = function setupXmas({ app, auth, db, coins, isLive }) {
  const CM = require('./public/js/citymap.js'); CM.build();
  db.exec('CREATE TABLE IF NOT EXISTS xmas_open (user_id INTEGER NOT NULL, day TEXT NOT NULL, i INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, day, i))');
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const N = 14, BIG = 99;
  const seeded = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const cache = new Map();
  function giftsOf(day) {
    if (cache.has(day)) return cache.get(day);
    const rnd = seeded([...day].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)), roads = CM.ROADS.filter(r => r.kind !== 'hwy' && r.kind !== 'ring' && r.len > 800), L = [];
    for (let k = 0; k < 4000 && L.length < N; k++) {
      const r = roads[Math.floor(rnd() * roads.length)], p = CM.at(r, 150 + rnd() * (r.len - 300)), sd = rnd() < .5 ? 1 : -1, o = r.w / 2 + CM.SW * (.35 + rnd() * .5), x = p.x + p.nx * sd * o, y = p.y + p.ny * sd * o;
      if (!CM.walk(x, y) || CM.inWater(x, y) || (CM.onPad && CM.onPad(x, y, 40)) || L.some(g => Math.hypot(g.x - x, g.y - y) < 1800)) continue;
      L.push({ i: L.length, x: Math.round(x), y: Math.round(y) });
    }
    const T = CM.xmasTree(); L.push({ i: BIG, x: Math.round(T.x), y: Math.round(T.y + 150), big: true }); // le gros cadeau, au pied du sapin (on l'ouvre depuis le bord de la fontaine)
    if (cache.size > 5) cache.clear(); cache.set(day, L); return L;
  }
  const opened = (uid, day) => db.prepare('SELECT i FROM xmas_open WHERE user_id=? AND day=?').all(uid, day).map(r => r.i);
  const state = (uid, day) => { const o = opened(uid, day); return { found: o.filter(i => i !== BIG).length, total: N }; };
  const SMALL = ['une écharpe toute douce 🧣', 'des chocolats 🍫', 'un bonnet de Noël 🎅', 'des chaussettes rigolotes 🧦', 'un pain d\'épices 🍪', 'une boule à neige ❄️', 'un petit ours en peluche 🧸', 'des papillotes 🍬', 'une bougie qui sent bon 🕯️', 'un CD de chants de Noël 🎶'];
  app.get('/api/xmas', auth, (req, res) => {
    if (!isLive()) return res.json({ live: false });
    const day = today(); res.json({ live: true, day, gifts: giftsOf(day), opened: req.user.is_guest ? [] : opened(req.user.id, day), ...state(req.user.id, day) });
  });
  app.post('/api/xmas/open', auth, (req, res) => {
    if (!isLive()) return res.status(400).json({ error: '🎄 Les cadeaux reviennent en décembre !' });
    if (req.user.is_guest) return res.status(403).json({ error: '🎁 Inscris-toi pour ouvrir les cadeaux de Noël !' });
    const day = today(), g = giftsOf(day).find(x => x.i === Number(req.body?.i)), x = Number(req.body?.x), y = Number(req.body?.y);
    if (!g) return res.status(404).json({ error: 'Cadeau introuvable' });
    if (!Number.isFinite(x) || Math.hypot(x - g.x, y - g.y) > (g.big ? 380 : 220)) return res.status(400).json({ error: '🎁 Approche-toi du cadeau pour l\'ouvrir' });
    if (db.prepare('SELECT 1 FROM xmas_open WHERE user_id=? AND day=? AND i=?').get(req.user.id, day, g.i)) return res.status(400).json({ error: '🎁 Tu as déjà ouvert ce cadeau aujourd\'hui' });
    db.prepare('INSERT INTO xmas_open (user_id, day, i, at) VALUES (?,?,?,?)').run(req.user.id, day, g.i, Date.now());
    let amount, msg;
    if (g.big) { amount = 100 + Math.floor(Math.random() * 151); msg = `🎄 Le gros cadeau du sapin : ${amount} pièces 💰 ! Joyeux Noël 🎅`; }
    else if (Math.random() < .06) { amount = 200; msg = '🌟 JACKPOT DE NOËL ! Un cadeau en or : 200 pièces 💰 !'; }
    else { amount = 15 + Math.floor(Math.random() * 46); msg = `🎁 Dans le paquet : ${SMALL[Math.floor(Math.random() * SMALL.length)]}… et ${amount} pièces 💰 !`; }
    const got = coins.earn(req.user.id, amount, g.big ? '🎄 Le gros cadeau du sapin' : '🎁 Un cadeau de Noël caché dans la Ville');
    res.json({ ok: true, msg, amount: got, coins: coins.balance(req.user.id), ...state(req.user.id, day) });
  });
};
