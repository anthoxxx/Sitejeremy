// The Paradise — 🎬 Les Clips : posts (photos et petites vidéos) à faire défiler, avec ❤️, commentaires et musique,
// et les 🔴 Lives : quelqu'un filme avec sa caméra, les autres regardent, écrivent, tapotent l'écran (cœurs) et envoient des cadeaux.
// La vidéo d'un live part directement du téléphone de celui qui filme vers chaque spectateur (WebRTC) : 25 spectateurs au plus.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const GIFTS = [
  { id: 'rose', icon: '🌹', name: 'Rose', price: 1 },
  { id: 'heart', icon: '💖', name: 'Cœur', price: 5 },
  { id: 'teddy', icon: '🧸', name: 'Nounours', price: 10 },
  { id: 'palm', icon: '🌴', name: 'Palmier', price: 25 },
  { id: 'crown', icon: '👑', name: 'Couronne', price: 50 },
  { id: 'lion', icon: '🦁', name: 'Lion', price: 100 },
  { id: 'rocket', icon: '🚀', name: 'Fusée', price: 250 },
  { id: 'castle', icon: '🏰', name: 'Château', price: 500 },
];
const MAX_VIEWERS = 25;
const HOST_SHARE = 0.8; // celui qui filme garde 80 % des cadeaux

module.exports = function setupClips({ db, app, io, auth, coins, search, notify, modScan, getUser, isStaff, isVerified, uploadDir, tooMany, log, online, isEmbeddable }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS clips (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'photo', url TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', music TEXT NOT NULL DEFAULT '',
      likes INTEGER NOT NULL DEFAULT 0, comments INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS clips_user ON clips(user_id, id);
    CREATE TABLE IF NOT EXISTS clip_likes (clip_id INTEGER NOT NULL REFERENCES clips(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (clip_id, user_id));
    CREATE TABLE IF NOT EXISTS clip_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, clip_id INTEGER NOT NULL REFERENCES clips(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, content TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS clip_comments_clip ON clip_comments(clip_id, id);
  `);
  const now = () => Date.now();
  const clean = (s, n) => String(s || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, n);
  const mini = u => (u ? { id: u.id, username: u.username, avatar: u.avatar || '', color: u.color, gender: u.gender, frame: u.avatar_frame || 'none' } : null);
  const canPost = u => u && !u.is_guest && isVerified(u) && !(u.muted_until > now()) && !u.banned;
  const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };

  // ---------- 📤 envoyer une photo ou une vidéo ----------
  const TYPES = [
    { ext: 'jpg', kind: 'photo', test: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    { ext: 'png', kind: 'photo', test: b => b.slice(0, 4).toString('hex') === '89504e47' },
    { ext: 'gif', kind: 'photo', test: b => b.slice(0, 4).toString('ascii') === 'GIF8' },
    { ext: 'webp', kind: 'photo', test: b => b.slice(0, 4).toString('ascii') === 'RIFF' && b.slice(8, 12).toString('ascii') === 'WEBP' },
    { ext: 'mp4', kind: 'video', test: b => b.slice(4, 8).toString('ascii') === 'ftyp' && !/^qt/.test(b.slice(8, 12).toString('ascii')) },
    { ext: 'mov', kind: 'video', test: b => b.slice(4, 8).toString('ascii') === 'ftyp' },
    { ext: 'webm', kind: 'video', test: b => b.slice(0, 4).toString('hex') === '1a45dfa3' },
  ];
  app.post('/api/clips/upload', auth, require('express').raw({ type: () => true, limit: '26mb' }), (req, res) => {
    const u = req.user;
    if (!canPost(u)) return res.status(403).json({ error: u.is_guest ? 'Inscris-toi pour publier' : 'Tu ne peux pas publier pour le moment' });
    if (tooMany('clipup:' + u.id, 20, 60 * 60 * 1000)) return res.status(429).json({ error: 'Trop d\'envois, patiente un peu' });
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || buf.length < 100) return res.status(400).json({ error: 'Fichier vide' });
    const t = TYPES.find(x => x.test(buf));
    if (!t) return res.status(400).json({ error: 'Formats acceptés : photo (JPG, PNG, GIF, WEBP) ou vidéo (MP4, MOV, WEBM)' });
    if (t.kind === 'photo' && buf.length > 10 * 1024 * 1024) return res.status(400).json({ error: 'Photo trop lourde (10 Mo maximum)' });
    const name = `clip-${u.id}-${crypto.randomBytes(6).toString('hex')}.${t.ext}`;
    fs.writeFileSync(path.join(uploadDir, name), buf);
    res.json({ url: '/uploads/' + name, kind: t.kind });
  });

  // ---------- 🎵 chercher une musique ----------
  app.get('/api/clips/music', auth, async (req, res) => {
    const q = clean(req.query.q, 80);
    if (!q) return res.json({ results: [] });
    if (tooMany('clipmusic:' + req.user.id, 40, 10 * 60 * 1000)) return res.status(429).json({ error: 'Trop de recherches, patiente un peu' });
    try { res.json({ results: (await search(q, 8 * 60)).slice(0, 8).map(r => ({ videoId: r.videoId, title: r.title, channel: r.channel || '', duration: r.duration || 0 })) }); }
    catch (e) { res.json({ results: [], error: 'La recherche de musique ne marche pas pour le moment' }); }
  });

  // ---------- ✍️ publier ----------
  app.post('/api/clips', auth, (req, res) => {
    const u = req.user;
    if (!canPost(u)) return res.status(403).json({ error: 'Tu ne peux pas publier pour le moment' });
    if (tooMany('clippost:' + u.id, 12, 60 * 60 * 1000)) return res.status(429).json({ error: 'Tu as beaucoup publié : reviens dans un moment' });
    const url = String(req.body.url || '');
    const m = new RegExp(`^/uploads/clip-${u.id}-[a-f0-9]{12}\\.(jpg|png|gif|webp|mp4|mov|webm)$`).exec(url);
    if (!m || !fs.existsSync(path.join(uploadDir, path.basename(url)))) return res.status(400).json({ error: 'Envoie d\'abord ta photo ou ta vidéo' });
    const kind = ['mp4', 'mov', 'webm'].includes(m[1]) ? 'video' : 'photo';
    const caption = modScan(clean(req.body.caption, 300)).text;
    let music = '';
    const mu = req.body.music;
    if (mu && /^[\w-]{11}$/.test(String(mu.videoId || ''))) music = JSON.stringify({ videoId: mu.videoId, title: clean(mu.title, 120), start: Math.max(0, Math.min(600, parseInt(mu.start, 10) || 0)) });
    const r = db.prepare('INSERT INTO clips (user_id, kind, url, caption, music, created_at) VALUES (?,?,?,?,?,?)').run(u.id, kind, url, caption, music, now());
    log(u, 'clip_post', `${u.username} a publié un clip #${r.lastInsertRowid}`);
    res.json({ clip: out(db.prepare('SELECT * FROM clips WHERE id=?').get(r.lastInsertRowid), u.id) });
  });

  function out(c, me) {
    const a = getUser(c.user_id);
    return {
      id: c.id, kind: c.kind, url: c.url, caption: c.caption, music: c.music ? parse(c.music) : null, likes: c.likes, comments: c.comments, views: c.views, createdAt: c.created_at,
      user: mini(a), liked: !!db.prepare('SELECT 1 FROM clip_likes WHERE clip_id=? AND user_id=?').get(c.id, me), mine: c.user_id === me,
    };
  }
  // 📜 le fil : « Pour toi » (un mélange des récents et des plus aimés) ou les clips d'une personne
  app.get('/api/clips', auth, (req, res) => {
    const me = req.user.id, before = parseInt(req.query.before, 10) || 0, user = parseInt(req.query.user, 10) || 0;
    let rows;
    if (user) rows = db.prepare(`SELECT * FROM clips WHERE user_id=? ${before ? 'AND id<?' : ''} ORDER BY id DESC LIMIT 15`).all(...[user, ...(before ? [before] : [])]);
    else if (req.query.tab === 'top') rows = db.prepare('SELECT * FROM clips WHERE created_at>? ORDER BY (likes*3 + comments*2 + views*0.2) DESC, id DESC LIMIT 30').all(now() - 14 * 86400000);
    else rows = db.prepare(`SELECT * FROM clips ${before ? 'WHERE id<?' : ''} ORDER BY id DESC LIMIT 12`).all(...(before ? [before] : []));
    res.json({ clips: rows.map(c => out(c, me)).filter(c => c.user), lives: lives() });
  });
  // ---------- 🔥 les vidéos virales (des Shorts YouTube, lus avec le lecteur officiel de YouTube) ----------
  db.exec(`CREATE TABLE IF NOT EXISTS clip_viral_hidden (video_id TEXT PRIMARY KEY, by_id INTEGER, at INTEGER NOT NULL)`);
  // Un thème = plusieurs recherches. On prend un peu de chaque thème et on les mélange : jamais deux fois le même thème à la suite.
  const VIRAL_THEMES = {
    'animaux': ['chat drôle #shorts', 'chien drôle #shorts', 'animaux mignons #shorts', 'animaux drôles compilation #shorts'],
    'humour': ['humour français #shorts', 'sketch drôle #shorts', 'tiktok drôle français #shorts', 'vidéo drôle #shorts'],
    'fails': ['fails drôles #shorts', 'gamelle drôle #shorts'],
    'bébés': ['bébé drôle #shorts', 'enfant drôle réaction #shorts'],
    'caméra cachée': ['caméra cachée drôle #shorts', 'prank drôle #shorts'],
    'danse': ['danse tendance #shorts', 'chorégraphie tiktok #shorts'],
    'musique': ['reprise chanson incroyable #shorts', 'chanteur dans la rue #shorts'],
    'cuisine': ['recette rapide #shorts', 'cuisine facile #shorts'],
    'satisfaisant': ['satisfying #shorts', 'vidéo satisfaisante #shorts'],
    'incroyable': ['moments incroyables #shorts', 'talent incroyable #shorts'],
    'magie': ['tour de magie #shorts'],
    'astuces': ['astuce de vie #shorts', 'astuce maison #shorts'],
    'science': ['expérience science #shorts'],
    'voyage': ['paysage magnifique #shorts', 'voyage incroyable #shorts'],
    'sport': ['trick shot #shorts', 'football skills #shorts', 'basket dunk #shorts'],
    'gaming': ['gaming moment drôle #shorts'],
  };
  const PER_THEME = 14;
  const NSFW = /\b(sexy|hot girl|bikini|nsfw|18\+|onlyfans|porn|nude|twerk|gore|mortel|mort|décès|tué|blood|sang)\b/i;
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
  const txt = t => (t?.runs || []).map(r => r.text).join('') || t?.simpleText || t?.content || '';
  // Dans une page de recherche YouTube, les Shorts apparaissent sous plusieurs formes selon les versions du site : on les prend toutes.
  function grab(node, out) {
    if (!node || typeof node !== 'object' || out.length >= 40) return;
    if (Array.isArray(node)) { for (const x of node) grab(x, out); return; }
    const sl = node.shortsLockupViewModel;
    if (sl) {
      const id = sl.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId || (String(sl.entityId || '').match(/[\w-]{11}$/) || [])[0];
      if (id) out.push({ videoId: id, title: sl.overlayMetadata?.primaryText?.content || '' });
      return;
    }
    const r = node.reelItemRenderer;
    if (r?.videoId) { out.push({ videoId: r.videoId, title: txt(r.headline) }); return; }
    const v = node.videoRenderer;
    if (v?.videoId) {
      const len = String(v.lengthText?.simpleText || '').split(':').reduce((a, x) => a * 60 + (parseInt(x, 10) || 0), 0);
      if (len > 0 && len <= 75) out.push({ videoId: v.videoId, title: txt(v.title), channel: txt(v.ownerText) });
      return;
    }
    if (node.reelWatchEndpoint?.videoId) { out.push({ videoId: node.reelWatchEndpoint.videoId, title: '' }); return; }
    for (const k in node) grab(node[k], out);
  }
  async function shortsSearch(q) {
    const res = await fetch('https://www.youtube.com/results?hl=fr&gl=FR&search_query=' + encodeURIComponent(q), { headers: { 'user-agent': UA, 'accept-language': 'fr-FR,fr;q=0.9' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error('YouTube ne répond pas');
    const html = await res.text();
    const out = [];
    const m = html.match(/var ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s) || html.match(/ytInitialData"\]\s*=\s*(\{.+?\});/s);
    if (m) { try { grab(JSON.parse(m[1]), out); } catch (e) {} }
    // filet de sécurité : tous les Shorts cités dans la page, même si YouTube a changé sa présentation
    for (const x of html.matchAll(/"reelWatchEndpoint":\{"videoId":"([\w-]{11})"/g)) out.push({ videoId: x[1], title: '' });
    for (const x of html.matchAll(/\/shorts\/([\w-]{11})/g)) out.push({ videoId: x[1], title: '' });
    const seenIds = new Set();
    return out.filter(v => !seenIds.has(v.videoId) && seenIds.add(v.videoId));
  }
  // Le titre et la chaîne viennent de l'oEmbed de YouTube, qui dit aussi si la vidéo a le droit d'être lue sur un autre site.
  const metaCache = new Map();
  async function meta(id) {
    if (metaCache.has(id)) return metaCache.get(id);
    let r = null;
    try {
      const res = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/shorts/' + id), { signal: AbortSignal.timeout(5000) });
      if (res.ok) { const j = await res.json(); r = { title: j.title || '', channel: j.author_name || '', portrait: (j.height || 0) > (j.width || 0) }; }
      else r = false; // intégration interdite ou vidéo supprimée
    } catch (e) { r = null; } // réseau : on ne sait pas
    if (r !== null) { metaCache.set(id, r); if (metaCache.size > 4000) metaCache.delete(metaCache.keys().next().value); }
    return r;
  }
  async function mapLimit(list, n, fn) { const out = new Array(list.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]); } })); return out; }
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // mélange par thème : on pioche à tour de rôle dans chaque thème, dans un ordre qui change à chaque tour
  function interleave(list) {
    const by = new Map();
    for (const v of shuffle(list.slice())) { if (!by.has(v.tag)) by.set(v.tag, []); by.get(v.tag).push(v); }
    const out = []; let last = '';
    while (by.size) {
      const keys = shuffle([...by.keys()]);
      if (keys.length > 1 && keys[0] === last) keys.push(keys.shift());
      for (const k of keys) { out.push(by.get(k).shift()); if (!by.get(k).length) by.delete(k); }
      last = out[out.length - 1]?.tag;
    }
    return out;
  }
  let viral = [], viralAt = 0, viralBusy = null, viralErr = '';
  const hiddenViral = () => new Set(db.prepare('SELECT video_id FROM clip_viral_hidden').all().map(r => r.video_id));
  function refreshViral() {
    if (viralBusy) return viralBusy;
    viralBusy = (async () => {
      const seenIds = new Set(), pool = [];
      for (const [tag, queries] of shuffle(Object.entries(VIRAL_THEMES))) {
        const found = [];
        for (const q of shuffle(queries.slice())) {
          if (found.length >= PER_THEME) break;
          try { for (const v of await shortsSearch(q)) if (!seenIds.has(v.videoId)) { seenIds.add(v.videoId); found.push({ ...v, tag }); } viralErr = ''; }
          catch (e) { viralErr = e.message; }
          await new Promise(r => setTimeout(r, 350));
        }
        const metas = await mapLimit(found.slice(0, PER_THEME + 6), 6, v => meta(v.videoId));
        let n = 0;
        found.slice(0, PER_THEME + 6).forEach((v, i) => {
          const m = metas[i];
          if (m === false || n >= PER_THEME) return;
          const title = clean(m?.title || v.title, 140), channel = clean(m?.channel || v.channel, 60);
          if (NSFW.test(title)) return;
          pool.push({ videoId: v.videoId, title, channel, tag }); n++;
        });
        // les premières vidéos sont servies dès qu'on a au moins 4 thèmes différents
        if (!viral.length && new Set(pool.map(v => v.tag)).size >= 4) viral = pool.slice();
      }
      if (pool.length) { viral = pool; viralAt = now(); }
      viralBusy = null;
    })();
    return viralBusy;
  }
  app.get('/api/clips/viral', auth, async (req, res) => {
    if (!viral.length) { try { await Promise.race([refreshViral(), new Promise(r => setTimeout(r, 12000))]); } catch (e) {} }
    else if (now() - viralAt > 3 * 3600 * 1000) refreshViral().catch(() => {});
    const hidden = hiddenViral();
    const list = viral.filter(v => !hidden.has(v.videoId));
    if (!list.length) return res.json({ videos: [], error: viralErr ? 'Les vidéos virales ne sont pas disponibles pour le moment' : '' });
    res.json({ videos: interleave(list), complete: !viralBusy });
  });
  app.post('/api/clips/viral/hide', auth, (req, res) => {
    if (!isStaff(req.user)) return res.status(403).json({ error: 'Réservé au staff' });
    const id = String(req.body?.videoId || '');
    if (!/^[\w-]{11}$/.test(id)) return res.status(400).json({ error: 'Vidéo inconnue' });
    db.prepare('INSERT OR REPLACE INTO clip_viral_hidden (video_id, by_id, at) VALUES (?,?,?)').run(id, req.user.id, now());
    log(req.user, 'clip_delete', `Vidéo virale masquée : https://youtu.be/${id}`);
    res.json({ ok: true });
  });
  setTimeout(() => refreshViral().catch(() => {}), 20000); // on prépare le fil peu après le démarrage

  app.get('/api/clips/:id', auth, (req, res) => {
    const c = db.prepare('SELECT * FROM clips WHERE id=?').get(req.params.id);
    if (!c) return res.status(404).json({ error: 'Ce clip n\'existe plus' });
    res.json({ clip: out(c, req.user.id) });
  });
  // ❤️ aimer / ne plus aimer
  app.post('/api/clips/:id/like', auth, (req, res) => {
    const u = req.user, c = db.prepare('SELECT * FROM clips WHERE id=?').get(req.params.id);
    if (!c) return res.status(404).json({ error: 'Ce clip n\'existe plus' });
    if (u.is_guest) return res.status(403).json({ error: 'Inscris-toi pour aimer les clips' });
    const want = req.body.like !== false;
    const had = !!db.prepare('SELECT 1 FROM clip_likes WHERE clip_id=? AND user_id=?').get(c.id, u.id);
    if (want && !had) {
      db.prepare('INSERT OR IGNORE INTO clip_likes (clip_id, user_id, created_at) VALUES (?,?,?)').run(c.id, u.id, now());
      db.prepare('UPDATE clips SET likes=likes+1 WHERE id=?').run(c.id);
      if (c.user_id !== u.id && !tooMany(`cliplikenotif:${c.user_id}:${u.id}`, 3, 60 * 60 * 1000)) notify(c.user_id, { type: 'clip_like', icon: '❤️', title: `${u.username} aime ton clip`, text: c.caption.slice(0, 60), data: { clip: c.id } });
    } else if (!want && had) {
      db.prepare('DELETE FROM clip_likes WHERE clip_id=? AND user_id=?').run(c.id, u.id);
      db.prepare('UPDATE clips SET likes=MAX(0, likes-1) WHERE id=?').run(c.id);
    }
    res.json({ liked: want, likes: db.prepare('SELECT likes FROM clips WHERE id=?').get(c.id).likes });
  });
  // 👀 une vue (une seule par personne et par heure)
  const seen = new Map();
  app.post('/api/clips/:id/view', auth, (req, res) => {
    const k = req.params.id + ':' + req.user.id;
    if (now() - (seen.get(k) || 0) > 3600000) { seen.set(k, now()); db.prepare('UPDATE clips SET views=views+1 WHERE id=?').run(req.params.id); if (seen.size > 100000) seen.clear(); }
    res.json({ ok: true });
  });
  // 💬 les commentaires
  app.get('/api/clips/:id/comments', auth, (req, res) => {
    const rows = db.prepare('SELECT * FROM clip_comments WHERE clip_id=? ORDER BY id DESC LIMIT 100').all(req.params.id);
    res.json({ comments: rows.map(r => ({ id: r.id, content: r.content, createdAt: r.created_at, user: mini(getUser(r.user_id)), mine: r.user_id === req.user.id })).filter(r => r.user) });
  });
  app.post('/api/clips/:id/comments', auth, (req, res) => {
    const u = req.user, c = db.prepare('SELECT * FROM clips WHERE id=?').get(req.params.id);
    if (!c) return res.status(404).json({ error: 'Ce clip n\'existe plus' });
    if (!canPost(u)) return res.status(403).json({ error: 'Tu ne peux pas commenter pour le moment' });
    if (tooMany('clipcom:' + u.id, 30, 10 * 60 * 1000)) return res.status(429).json({ error: 'Doucement, trop de commentaires' });
    const content = modScan(clean(req.body.content, 300)).text;
    if (!content) return res.status(400).json({ error: 'Écris un commentaire' });
    const r = db.prepare('INSERT INTO clip_comments (clip_id, user_id, content, created_at) VALUES (?,?,?,?)').run(c.id, u.id, content, now());
    db.prepare('UPDATE clips SET comments=comments+1 WHERE id=?').run(c.id);
    if (c.user_id !== u.id) notify(c.user_id, { type: 'clip_comment', icon: '💬', title: `${u.username} a commenté ton clip`, text: content.slice(0, 80), data: { clip: c.id } });
    res.json({ comment: { id: r.lastInsertRowid, content, createdAt: now(), user: mini(u), mine: true }, comments: c.comments + 1 });
  });
  app.delete('/api/clips/comments/:cid', auth, (req, res) => {
    const r = db.prepare('SELECT * FROM clip_comments WHERE id=?').get(req.params.cid);
    if (!r) return res.json({ ok: true });
    const c = db.prepare('SELECT * FROM clips WHERE id=?').get(r.clip_id);
    if (r.user_id !== req.user.id && c?.user_id !== req.user.id && !isStaff(req.user)) return res.status(403).json({ error: 'Ce n\'est pas ton commentaire' });
    db.prepare('DELETE FROM clip_comments WHERE id=?').run(r.id);
    db.prepare('UPDATE clips SET comments=MAX(0, comments-1) WHERE id=?').run(r.clip_id);
    res.json({ ok: true });
  });
  // 🗑️ supprimer un clip (son auteur ou le staff)
  app.delete('/api/clips/:id', auth, (req, res) => {
    const c = db.prepare('SELECT * FROM clips WHERE id=?').get(req.params.id);
    if (!c) return res.json({ ok: true });
    if (c.user_id !== req.user.id && !isStaff(req.user)) return res.status(403).json({ error: 'Ce n\'est pas ton clip' });
    db.prepare('DELETE FROM clips WHERE id=?').run(c.id);
    try { fs.unlinkSync(path.join(uploadDir, path.basename(c.url))); } catch (e) {}
    if (c.user_id !== req.user.id) log(req.user, 'clip_delete', `Clip #${c.id} de ${getUser(c.user_id)?.username || '?'} supprimé`);
    res.json({ ok: true });
  });
  app.get('/api/clips-gifts', auth, (req, res) => res.json({ gifts: GIFTS }));

  // =================== 🔴 LES LIVES ===================
  const LIVES = new Map(); // id -> { id, host, hostSid, title, startedAt, viewers: Map(sid -> uid), hearts, gifts, chat: [] }
  let nextId = 1;
  const roomOf = id => 'live:' + id;
  const liveOut = l => ({ id: l.id, title: l.title, startedAt: l.startedAt, host: mini(getUser(l.host)), viewers: l.viewers.size, hearts: l.hearts, gifts: l.gifts, full: l.viewers.size >= MAX_VIEWERS });
  function lives() { return [...LIVES.values()].map(liveOut).filter(l => l.host); }
  const pushList = () => io.emit('live_list', lives());
  const count = l => io.to(roomOf(l.id)).emit('live_count', { id: l.id, viewers: l.viewers.size, hearts: l.hearts, gifts: l.gifts });
  function end(l, why = 'Le live est terminé') {
    if (!LIVES.has(l.id)) return;
    LIVES.delete(l.id);
    io.to(roomOf(l.id)).emit('live_ended', { id: l.id, why, hearts: l.hearts, gifts: l.gifts, viewers: l.viewers.size });
    io.in(roomOf(l.id)).socketsLeave(roomOf(l.id));
    log(getUser(l.host), 'live_end', `Live de ${getUser(l.host)?.username} terminé (${l.hearts} cœurs, ${l.gifts} pièces de cadeaux)`);
    pushList();
  }
  // les cœurs tapotés partent par petits paquets, pour ne pas inonder le réseau
  const heartBuf = new Map(); // id -> [{ c, n }]
  setInterval(() => { for (const [id, list] of heartBuf) { if (list.length) io.to(roomOf(id)).emit('live_hearts', { id, list: list.splice(0) }); } }, 300);

  function onConnection(socket, uid, currentUser) {
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    const leaveAs = () => {
      for (const l of LIVES.values()) {
        if (l.hostSid === socket.id) { end(l, 'Le live s\'est arrêté'); continue; }
        if (l.viewers.delete(socket.id)) { socket.leave(roomOf(l.id)); io.to(l.hostSid).emit('live_viewer_left', { id: l.id, sid: socket.id }); count(l); pushList(); }
      }
    };
    socket.on('live_list', cb => ack(cb, { lives: lives() }));
    socket.on('live_start', (o, cb) => {
      const u = currentUser();
      if (!canPost(u)) return ack(cb, { error: u?.is_guest ? 'Inscris-toi pour faire un live' : 'Tu ne peux pas faire de live pour le moment' });
      if ([...LIVES.values()].some(l => l.host === uid)) return ack(cb, { error: 'Tu es déjà en live' });
      if (LIVES.size >= 30) return ack(cb, { error: 'Trop de lives en même temps, réessaie dans un moment' });
      leaveAs();
      const l = { id: nextId++, host: uid, hostSid: socket.id, title: modScan(clean(o?.title, 80)).text || `Live de ${u.username}`, startedAt: now(), viewers: new Map(), hearts: 0, gifts: 0, chat: [] };
      LIVES.set(l.id, l); socket.join(roomOf(l.id));
      heartBuf.set(l.id, []);
      log(u, 'live_start', `${u.username} a lancé un live : ${l.title}`);
      // 📣 tout le monde est prévenu
      socket.broadcast.emit('live_started', { live: liveOut(l) });
      pushList();
      ack(cb, { ok: true, live: liveOut(l), gifts: GIFTS });
    });
    socket.on('live_end', id => { const l = LIVES.get(Number(id)); if (l && l.hostSid === socket.id) end(l, `${currentUser()?.username || 'L\'animateur'} a terminé le live`); });
    socket.on('live_join', (id, cb) => {
      const l = LIVES.get(Number(id)), u = currentUser();
      if (!l) return ack(cb, { error: 'Ce live est terminé' });
      if (l.host === uid) return ack(cb, { error: 'C\'est ton live' });
      if (!l.viewers.has(socket.id) && l.viewers.size >= MAX_VIEWERS) return ack(cb, { error: `Ce live est plein (${MAX_VIEWERS} spectateurs maximum)` });
      for (const o of LIVES.values()) if (o !== l && o.viewers.delete(socket.id)) { socket.leave(roomOf(o.id)); io.to(o.hostSid).emit('live_viewer_left', { id: o.id, sid: socket.id }); count(o); }
      l.viewers.set(socket.id, uid); socket.join(roomOf(l.id));
      io.to(l.hostSid).emit('live_viewer', { id: l.id, sid: socket.id, user: mini(u) });
      const join = { id: l.id, user: mini(u), text: 'a rejoint le live 👋', sys: true, at: now() };
      io.to(roomOf(l.id)).emit('live_chat', join);
      count(l); pushList();
      ack(cb, { ok: true, live: liveOut(l), chat: l.chat.slice(-30), gifts: GIFTS });
    });
    socket.on('live_leave', id => { const l = LIVES.get(Number(id)); if (l && l.viewers.delete(socket.id)) { socket.leave(roomOf(l.id)); io.to(l.hostSid).emit('live_viewer_left', { id: l.id, sid: socket.id }); count(l); pushList(); } });
    // 📡 la vidéo : on fait passer les messages WebRTC entre celui qui filme et chaque spectateur
    socket.on('live_signal', o => {
      const l = LIVES.get(Number(o?.id)); if (!l || !o.to) return;
      const fromHost = l.hostSid === socket.id;
      if (fromHost ? !l.viewers.has(o.to) : (o.to !== l.hostSid || !l.viewers.has(socket.id))) return;
      io.to(o.to).emit('live_signal', { id: l.id, from: socket.id, data: o.data });
    });
    socket.on('live_chat', (o, cb) => {
      const l = LIVES.get(Number(o?.id)), u = currentUser(); if (!l || !u) return;
      if (l.host !== uid && !l.viewers.has(socket.id)) return;
      if (u.muted_until > now()) return ack(cb, { error: 'Tu es rendu muet pour le moment' });
      if (tooMany('livechat:' + uid, 25, 60 * 1000)) return ack(cb, { error: 'Doucement !' });
      const text = modScan(clean(o.text, 200)).text; if (!text) return;
      const m = { id: l.id, user: mini(u), text, at: now(), host: l.host === uid };
      l.chat.push(m); if (l.chat.length > 60) l.chat.shift();
      io.to(roomOf(l.id)).emit('live_chat', m);
      ack(cb, { ok: true });
    });
    // 💗 le tapotage : chaque tape envoie des cœurs qui s'envolent chez tout le monde
    const taps = { t: 0, n: 0 };
    socket.on('live_tap', o => {
      const l = LIVES.get(Number(o?.id)); if (!l || (!l.viewers.has(socket.id) && l.hostSid !== socket.id)) return;
      const t = now(); if (t - taps.t > 1000) { taps.t = t; taps.n = 0; }
      const n = Math.max(1, Math.min(10, parseInt(o.n, 10) || 1));
      if (taps.n + n > 25) return; taps.n += n; // 25 cœurs par seconde au plus
      l.hearts += n;
      const u = currentUser();
      heartBuf.get(l.id)?.push({ c: u?.color || '#ff4f8b', n, uid });
      if (l.hearts % 50 < n) count(l);
    });
    // 🎁 les cadeaux (payés en pièces, celui qui filme en garde 80 %)
    socket.on('live_gift', (o, cb) => {
      const l = LIVES.get(Number(o?.id)), u = currentUser(), g = GIFTS.find(x => x.id === o?.gift);
      if (!l || !u || !g) return ack(cb, { error: 'Cadeau impossible' });
      if (l.host === uid) return ack(cb, { error: 'Tu ne peux pas t\'offrir un cadeau' });
      if (!l.viewers.has(socket.id)) return ack(cb, { error: 'Rejoins le live d\'abord' });
      if (u.is_guest) return ack(cb, { error: 'Inscris-toi pour envoyer des cadeaux' });
      if (tooMany('livegift:' + uid, 40, 60 * 1000)) return ack(cb, { error: 'Doucement avec les cadeaux !' });
      if (!coins.spend(uid, g.price, `🎁 Cadeau ${g.icon} ${g.name} au live de ${getUser(l.host)?.username}`)) return ack(cb, { error: `Il te faut ${g.price} pièce${g.price > 1 ? 's' : ''} 💰` });
      const gain = Math.max(1, Math.floor(g.price * HOST_SHARE));
      coins.earn(l.host, gain, `🎁 ${g.icon} ${g.name} de ${u.username} pendant ton live`, { boost: false });
      l.gifts += g.price;
      io.to(roomOf(l.id)).emit('live_gift', { id: l.id, user: mini(u), gift: g });
      count(l);
      ack(cb, { ok: true });
    });
    // ⛔ le staff peut arrêter un live qui ne respecte pas le règlement
    socket.on('live_stop', id => {
      const u = currentUser(), l = LIVES.get(Number(id));
      if (!l || !u || !isStaff(u)) return;
      log(u, 'live_stop', `Live de ${getUser(l.host)?.username} arrêté par la modération`);
      end(l, `Le live a été arrêté par la modération (${u.username})`);
    });
    socket.on('disconnect', leaveAs);
  }
  // un live arrêté depuis l'espace admin
  function stopLive(id, by) { const l = LIVES.get(Number(id)); if (l) end(l, 'Le live a été arrêté par la modération'); }
  return { onConnection, lives, stopLive, GIFTS };
};
