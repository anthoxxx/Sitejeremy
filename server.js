// The Paradise — serveur principal (Express + Socket.io)
const path = require('path');
// 🛟 filet de sécurité : une erreur imprévue dans une action (jeu, vocal…) est notée dans le journal, sans faire tomber tout le site
process.on('uncaughtException', e => { console.error('⚠️ Erreur imprévue (le site continue) :', e && e.stack || e); });
process.on('unhandledRejection', e => { console.error('⚠️ Promesse rejetée (le site continue) :', e && e.stack || e); });
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const { Server } = require('socket.io');
const fs = require('fs');
const { db, dataDir, getSettings, setSetting, log } = require('./db');
// 📣 Discord : la pub du site et les journaux du serveur à distance (les adresses secrètes sont dans Render : DISCORD_PROMO_WEBHOOK, DISCORD_LOG_WEBHOOK)
const Discord = require('./discord')({ db, patchnotes: require('./patchnotes').filter(p => !p.staff), online: () => { try { return online.size; } catch (e) { return 0; } }, rooms: () => { try { return db.prepare('SELECT COUNT(*) n FROM rooms').get().n; } catch (e) { return 0; } } });
// le journal du site (inscriptions, connexions admin, bannissements…) part aussi dans Discord, sans adresse IP ni e-mail
log.onEntry(e => Discord.event('📋', `${e.actor_name} · ${e.action}${e.details ? ' · ' + String(e.details).replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[e-mail]').slice(0, 300) : ''}`));
const envText = v => String(v || '').trim().replace(/^(["'])(.*)\1$/, '$2').trim(); // tolère les espaces et guillemets autour
const uploadDir = path.join(dataDir, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const PORT = process.env.PORT || 3000;
const COOKIE = 'lc_session';
const ROLES = ['user', 'moderator', 'admin', 'superadmin'];
const rank = u => ROLES.indexOf(u?.role);
const GENDERS = ['h', 'f', 'x']; // homme, femme, autre (les identités gay, bi, trans… se choisissent dans le profil)
const IDENTITIES = ['', 'gay', 'lesbienne', 'bi', 'pan', 'trans', 'trav', 'queer', 'nonbinaire', 'hetero'];
const LIKES = require('./public/js/likes.js');
const JOIN_SOUNDS = require('./public/js/joinsounds.js');
const MSG_FONTS = ['', 'manuscrite', 'machine', 'fantaisie', 'pixel', 'elegante', 'bd', 'gras', 'italique'];
const GENDER_FR = { h: 'Homme', f: 'Femme', g: 'Gay', v: 'Trav', t: 'Trans', x: 'Autre' };
// Couleur du pseudo par défaut selon le genre : bleu (homme), rose (femme), violet (autre)
const GENDER_COLORS = { h: '#4fb3ff', f: '#ff5fa2', g: '#c9ccd8', v: '#d09060', t: '#b46cff', x: '#a78bfa' };
const genderColor = g => GENDER_COLORS[g] || GENDER_COLORS.x;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Les images de profil ont droit à une taille plus grande que le reste
const bigJson = express.json({ limit: '7mb' }); // assez pour une photo de profil animée (GIF de 4 Mo)
const smallJson = express.json({ limit: '50kb' });
const isUpload = p => p.startsWith('/api/me/image/') || p === '/api/me/gallery' || /^\/api\/dev\/users\/\d+\/image\//.test(p) || p === '/api/audio' || /^\/api\/rooms\/\d+\/background$/.test(p);
const hugeJson = express.json({ limit: '40mb' });
app.use((req, res, next) => (req.path === '/api/admin/backup/import' ? hugeJson : isUpload(req.path) ? bigJson : smallJson)(req, res, next));
app.use('/uploads', express.static(uploadDir, { maxAge: '7d', setHeaders: r => r.setHeader('X-Content-Type-Options', 'nosniff') }));
app.set('trust proxy', true); // vraie adresse IP derrière l'hébergeur (Render…)
// ⚡ tout ce qui part vers le navigateur est compressé (environ 4 fois plus léger sur la 4G)
app.use(require('compression')());
app.use(cookieParser());
// Identifiant d'appareil (sert à limiter le nombre de comptes par personne)
app.use((req, res, next) => {
  if (!/^[a-f0-9]{32}$/.test(req.cookies.lc_dev || '')) {
    req.cookies.lc_dev = crypto.randomBytes(16).toString('hex');
    res.cookie('lc_dev', req.cookies.lc_dev, { httpOnly: true, sameSite: 'lax', maxAge: 2 * 365 * 24 * 3600 * 1000 });
  }
  next();
});
// Version du site : change à chaque mise en ligne (Render donne le numéro du commit)
const BUILD = process.env.RENDER_GIT_COMMIT || String(Date.now());
// ⚡ Les pages ajoutent « ?v=version » à leurs scripts et styles : le navigateur les garde en mémoire (plus besoin de tout
// redemander à chaque ouverture), et une nouvelle mise en ligne change la version, donc tout se met à jour tout de suite.
const V = BUILD.slice(0, 12), pageCache = new Map();
function sendPage(res, name) {
  let html = pageCache.get(name);
  if (!html) {
    html = fs.readFileSync(path.join(__dirname, 'public', name), 'utf8').replace(/((?:src|href)=["'])(\/(?:js|css)\/[^"'?#]+\.(?:js|css))(["'])/g, `$1$2?v=${V}$3`);
    if (process.env.RENDER_GIT_COMMIT) pageCache.set(name, html); // en local, on relit à chaque fois (pour voir ses changements)
  }
  res.setHeader('Cache-Control', 'no-cache'); res.type('html').send(html);
}
app.get(['/', '/index.html'], (req, res) => sendPage(res, 'index.html'));
app.get(['/chat', '/chat.html'], (req, res) => sendPage(res, 'chat.html'));
app.get(['/admin', '/admin.html'], (req, res) => sendPage(res, 'admin.html'));
app.get(['/page', '/page.html'], (req, res) => sendPage(res, 'page.html'));
app.get(['/demo', '/demo.html'], (req, res) => sendPage(res, 'demo.html')); // 👀 la démo : voir le site sans compte (rien n'est réel, on ne peut pas écrire)
// Les pages se revérifient toujours ; les scripts et styles avec ?v= sont gardés un an (la version change à chaque mise en ligne)
app.use(express.static(path.join(__dirname, 'public'), {
  extensions: ['html'],
  setHeaders: (res, file) => { if (/\.(html|js|css)$/.test(file)) res.setHeader('Cache-Control', res.req?.query?.v ? 'public, max-age=31536000, immutable' : 'no-cache'); },
}));
app.get('/api/version', (req, res) => res.json({ build: BUILD }));
// Lecteur vidéo HLS pour le salon TV (servi depuis le paquet npm, pas de CDN)
app.get('/vendor/hls.min.js', (req, res) => res.sendFile(path.join(__dirname, 'node_modules', 'hls.js', 'dist', 'hls.min.js'), { maxAge: '7d' }));

// ---------- Utilitaires ----------
const now = () => Date.now();
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
// Comme clean() mais garde les retours à la ligne (3 lignes vides max d'affilée)
const cleanMultiline = (s, max) => String(s ?? '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const USERNAME_RE = /^[\p{L}\p{N}_\-]{3,20}$/u;
// 🚫 les pseudos sexuels, insultants, racistes ou haineux sont refusés automatiquement (voir namecheck.js)
const NameCheck = require('./namecheck');
const BAD_NAME = '🚫 Ce pseudo n\'est pas autorisé sur le site (sexe, insulte ou propos haineux). Choisis-en un autre 🙂';
const badUsername = name => { let extra = []; try { extra = String(getSettings().bannedWords || '').split(',').map(w => w.trim()).filter(Boolean); } catch (e) {} return NameCheck.badName(name, extra); };

const parseJSON = (v, d) => { try { const x = JSON.parse(v); return x ?? d; } catch (e) { return d; } };
const NAME_EFFECTS = ['none', 'gradient', 'glow', 'rainbow', 'gold'];
const AVATAR_FX = ['none', 'bounce', 'pulse', 'spin', 'float', 'wiggle', 'rainbow', 'glitter', 'hearts', 'flames', 'zoom', 'neon'];
const FRAMES = ['none', 'neon', 'gold', 'rainbow', 'fire', 'ice'];
const BANNER_STYLES = ['aurora', 'sunset', 'ocean', 'neon', 'forest', 'midnight', 'candy', 'lava'];
const SOCIALS = ['discord', 'twitch', 'instagram', 'tiktok', 'youtube', 'steam', 'psn', 'xbox'];

// ---------- Dates (heure de Paris) & anniversaires ----------
function parisToday() {
  const p = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(new Date());
  const g = t => parseInt(p.find(x => x.type === t).value, 10);
  return { d: g('day'), m: g('month'), y: g('year') };
}
function isBirthday(u) {
  if (!u || !u.birth_day || !u.birth_month || u.show_birthday === 0) return false;
  const t = parisToday();
  if (u.birth_day === t.d && u.birth_month === t.m) return true;
  // né un 29 février : on fête le 28 les années non bissextiles
  const leap = (t.y % 4 === 0 && t.y % 100 !== 0) || t.y % 400 === 0;
  return u.birth_day === 29 && u.birth_month === 2 && !leap && t.d === 28 && t.m === 2;
}

let badgesOf = () => []; // 🏅 remplacé plus bas par les vrais badges
let AdventRef = null; // 🎄 Calendrier de l'Avent (créé plus bas)
let PageantRef = null; // 👑 Miss & Mister Paradise (créé plus bas)
// 🔑 Le « code » de chaque pseudo (comme sur Coco) : c'est la personne qui le choisit (3 à 6 lettres ou chiffres).
// Tous les comptes d'un même appareil partagent le même code (on ne peut pas en avoir un différent par compte),
// et deux personnes différentes ne peuvent pas avoir le même. Couleur : 🟢 un seul compte · 🟠 plusieurs comptes · 🔴 un compte banni.
try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === 'co_code')) db.exec("ALTER TABLE users ADD COLUMN co_code TEXT NOT NULL DEFAULT ''"); } catch (e) {}
// 😊 l'humeur du jour : un émoji + une petite phrase, qui s'efface le lendemain (jour de Paris)
for (const [c, t] of [['mood', "TEXT NOT NULL DEFAULT ''"], ['mood_text', "TEXT NOT NULL DEFAULT ''"], ['mood_day', "TEXT NOT NULL DEFAULT ''"]]) try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} ${t}`); } catch (e) {}
const MOODS = { happy: ['😄', 'Joie'], love: ['😍', 'Amour'], chill: ['😎', 'Chill'], party: ['🥳', 'Fête'], motivated: ['💪', 'Motivation'], tired: ['😴', 'Fatigue'], sad: ['😢', 'Tristesse'], angry: ['😡', 'Colère'], stressed: ['😰', 'Stress'], sick: ['🤒', 'Malade'], bored: ['😐', 'Ennui'], dreamy: ['🌙', 'Rêverie'], hungry: ['🍕', 'J\'ai faim'], crazy: ['🤪', 'Folie'] };
const parisDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
const moodOf = u => u.mood && MOODS[u.mood] && u.mood_day === parisDay() ? { id: u.mood, icon: MOODS[u.mood][0], label: MOODS[u.mood][1], text: u.mood_text || '' } : null;
try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === 'co_force')) db.exec("ALTER TABLE users ADD COLUMN co_force TEXT NOT NULL DEFAULT ''"); } catch (e) {} // 🎨 la couleur du code imposée par le duo (vide = automatique)
try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === 'co_back')) db.exec('ALTER TABLE users ADD COLUMN co_back INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
// ⚪ ceux qui se sont désinscrits : leur appareil, leur connexion et leur code (s'ils reviennent, leur code est blanc)
db.exec("CREATE TABLE IF NOT EXISTS co_left (key TEXT NOT NULL, ip TEXT NOT NULL DEFAULT '', code TEXT NOT NULL DEFAULT '', left_at INTEGER NOT NULL)");
const coLeftOf = (key, ip) => db.prepare("SELECT * FROM co_left WHERE key = ? OR (? <> '' AND ip = ?) ORDER BY left_at DESC LIMIT 1").get(key, ip || '', ip || '');
const coKey = u => u.device_id ? 'd:' + u.device_id : u.signup_ip ? 'i:' + u.signup_ip : 'u:' + u.id;
let coGroups = null, coAt = 0;
function coGroupsNow() { // appareil → { code, n (comptes), banned }
  if (coGroups && Date.now() - coAt < 30000) return coGroups;
  const G = new Map(), t = Date.now();
  const left = new Set(db.prepare('SELECT key FROM co_left').all().map(r => r.key));
  for (const u of db.prepare('SELECT id, device_id, signup_ip, co_code, co_back, co_force, banned, ban_until, is_guest FROM users').all()) {
    if (u.is_guest) continue; const k = coKey(u), g = G.get(k) || { code: '', n: 0, banned: false, back: left.has(k) }; g.n++;
    if (u.co_code && !g.code) g.code = u.co_code; if (u.banned && (!u.ban_until || u.ban_until > t)) g.banned = true; if (u.co_back) g.back = true; if (u.co_force && !g.force) g.force = u.co_force; G.set(k, g);
  }
  coGroups = G; coAt = t; return G;
}
const coDirty = () => { coGroups = null; };
const CO_LEVELS = ['one', 'multi', 'ban', 'back'];
const coLevel = g => !g ? 'one' : CO_LEVELS.includes(g.force) ? g.force : g.banned ? 'ban' : g.back ? 'back' : g.n > 1 ? 'multi' : 'one'; // 🔴 banni · ⚪ revenu après s'être désinscrit · 🟠 plusieurs comptes · 🟢 un seul
function coInfo(u) { if (!u || u.is_guest) return null; const g = coGroupsNow().get(coKey(u)); return { code: g?.code || '', level: coLevel(g) }; }
function setCoCode(u, raw, byDuo = false) {
  const code = String(raw || '').toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (code.length < 3) return { error: 'Ton code doit faire de 3 à 6 lettres ou chiffres' };
  if (filterWords(code) !== code) return { error: 'Ce code n\'est pas autorisé' };
  const k = coKey(u), taken = db.prepare('SELECT id, device_id, signup_ip FROM users WHERE co_code = ? AND is_guest = 0').all(code).some(o => coKey(o) !== k) || db.prepare('SELECT key FROM co_left WHERE code = ?').all(code).some(r => r.key !== k);
  if (taken) return { error: byDuo ? `Le code ${code} est déjà pris par un autre membre 😕` : 'Ce code est déjà pris par quelqu\'un d\'autre 😕' };
  // le même code pour tous les comptes de cet appareil
  const ids = db.prepare('SELECT id, device_id, signup_ip FROM users WHERE is_guest = 0').all().filter(o => coKey(o) === k).map(o => o.id);
  const up = db.prepare('UPDATE users SET co_code = ? WHERE id = ?'); for (const id of ids) up.run(code, id);
  coDirty(); return { ok: true, code, accounts: ids.length };
}
function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, username: u.username, gender: u.gender,
    age: u.show_age === 0 ? null : u.age, city: u.show_city === 0 ? '' : u.city,
    bio: u.bio, color: u.color, role: u.role, isGuest: !!u.is_guest, trolled: isTrolled(u) ? 'troll' : '', createdAt: u.created_at,
    avatar: u.avatar || '', banner: u.banner || '', bannerStyle: u.banner_style || 'aurora', accent: u.accent || '#ff5fa2',
    badges: u.is_guest ? [] : badgesOf(u.id),
    nameEffect: u.name_effect || 'none', frame: u.avatar_frame || 'none', avatarFx: u.avatar_fx || 'none', dev: !!u.is_dev, grey: !!u.grey_heart, crown: PageantRef?.crownOf(u.id) || '', identity: u.identity || '', likes: parseJSON(u.likes, []), msgFont: u.msg_font || '', msgColor: u.msg_color || '', nameRing: u.name_ring || '', shopBadge: u.shop_badge || '', coinTier: coinTier(u.coins), profileFx: u.profile_fx || '', profileMusic: u.profile_music || '', level: require('./progress').levelOf(u.xp || 0).level,
    statusEmoji: u.status_emoji || '', statusText: u.status_text || '',
    interests: parseJSON(u.interests, []), games: parseJSON(u.games, []), socials: parseJSON(u.socials, {}),
    birthday: u.birth_day && u.birth_month && u.show_birthday !== 0 ? { day: u.birth_day, month: u.birth_month } : null,
    verified: isVerified(u),
    validated: customsOn() && isVerified(u), // badge ✓ « Validé » à côté de la photo
    modLevel: u.role === 'moderator' ? modLevel(u) : 0,
    voiceOk: !!u.voice_ok || isStaff(u), camOk: !!u.cam_ok || isStaff(u), // badges de la douane 🎙️ 📷
    photoOk: !!u.avatar && !!u.avatar_ok, // badge V : photo de profil vérifiée par le staff
    refused: !!u.refused && !isVerified(u),
    isBirthday: isBirthday(u),
    noPm: !!u.no_pm, // 🚫 No PV
    editPower: !!u.can_edit_profiles, // ✏️ peut modifier le profil des membres
    pmPower: !!u.can_read_pm, // 🛡️ peut lire les messages privés (modération)
    mood: moodOf(u), // 😊 l'humeur du jour
    marriage: (typeof MarriageRef !== 'undefined' && MarriageRef && !u.is_guest) ? MarriageRef.badge(u.id) : null, // 💍 marié(e) ou fiancé(e)
    ...(() => { const c = coInfo(u); return c ? { code: c.code, codeLevel: c.level, codeForced: !!u.co_force } : {}; })(), // 🔑 le code choisi (et sa couleur)
  };
}
// Ce que la personne voit d'elle-même (âge et ville même s'ils sont cachés aux autres)
function selfUser(u) {
  return { ...publicUser(u), age: u.age, city: u.city, showAge: u.show_age !== 0, showCity: u.show_city !== 0,
    birthDay: u.birth_day || 0, birthMonth: u.birth_month || 0, showBirthday: u.show_birthday !== 0, mutedUntil: u.muted_until > Date.now() ? u.muted_until : 0, avatarPending: u.avatar_pending || '',
    canEditProfiles: !!u.can_edit_profiles, devOwner: isDevUser(u), canReadPm: canReadPm(u), duo: isDuo(u), trolledUntil: isTrolled(u) ? u.troll_until : 0, trollReason: isTrolled(u) ? (u.troll_reason || '') : '', msgNeon: isDuo(u) ? (u.msg_neon || '#5fd8ff') : '', email: u.email || '', emailVerified: !!u.email_verified, adultOk: !!(u.email_verified && u.adult_ok), mailOn: (() => { try { return !!PassReset.mailOn(); } catch (e) { return false; } })(), coins: u.coins || 0, owned: Coins.owned(u.id), shopEntry: u.shop_entry || '', joinSound: u.join_sound || 'ding', googleLinked: !!u.google_id, perks: hasPerks(u), canBlack: canBlack(u), presence: u.presence || 'auto', canDev: canDev(u), googleOn: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) };
}
function adminUser(u) {
  const linked = u.is_guest ? 0 : db.prepare("SELECT COUNT(*) c FROM users WHERE id<>? AND is_guest=0 AND ((device_id<>'' AND device_id=?) OR (signup_ip<>'' AND signup_ip=?))").get(u.id, u.device_id || '', u.signup_ip || '').c;
  return { ...selfUser(u), banned: !!banBlock(u), banUntil: u.ban_until || 0, banKind: u.ban_kind || 'ban', banReason: u.ban_reason, mutedUntil: u.muted_until, lastSeen: u.last_seen, linkedAccounts: linked };
}
// Mini-profil pour les messages, le vocal…
// 💰 le palier selon les pièces qu'on a : 100, 500, 1 000, 2 500, 5 000, 10 000, 25 000, 50 000, 100 000
const COIN_TIERS = [100, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];
const coinTier = c => { let t = 0; for (const x of COIN_TIERS) if ((c || 0) >= x) t++; return t; };
const miniUser = u => ({ msgNeon: isDuoId(u.user_id || u.id) ? (u.msg_neon || '#5fd8ff') : '', gender: u.gender, role: u.role, modLevel: u.role === 'moderator' ? modLevel(u) : 0, avatar: u.avatar || '', nameEffect: u.name_effect || 'none', frame: u.avatar_frame || 'none', avatarFx: u.avatar_fx || 'none', dev: !!u.is_dev, grey: !!u.grey_heart, crown: PageantRef?.crownOf(u.user_id || u.id) || '', identity: u.identity || '', msgFont: u.msg_font || '', msgColor: u.msg_color || '', nameRing: u.name_ring || '', shopBadge: u.shop_badge || '', coinTier: coinTier(u.coins), badges: badgesOf(u.user_id || u.id), isBirthday: isBirthday(u), validated: customsOn() && isVerified(u) });

// Fichiers d'images de profil
function removeUpload(url) {
  if (!url || !url.startsWith('/uploads/')) return;
  fs.unlink(path.join(uploadDir, path.basename(url)), () => {});
}
function deleteUserRecord(u) {
  if (!u) return;
  removeUpload(u.avatar);
  removeUpload(u.avatar_pending);
  removeUpload(u.banner);
  db.prepare('DELETE FROM users WHERE id=?').run(u.id);
}
const getUser = id => db.prepare('SELECT * FROM users WHERE id=?').get(id);
const getUserByName = name => db.prepare('SELECT * FROM users WHERE username=?').get(name);

function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token,user_id,created_at) VALUES (?,?,?)').run(token, userId, now());
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 24 * 3600 * 1000 });
}
function userFromToken(token) {
  if (!token) return null;
  const row = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?').get(token);
  return row || null;
}
function parseCookie(header = '') {
  const out = {};
  header.split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

// ---------- Soldat76-Modo : grossièretés et insultes ----------
const ModBot = require('./modbot');
let modIndex = null, modIndexKey = null;
function modScan(text) {
  const st = getSettings();
  const key = (st.bannedWords || '') + '|' + st.modBotEnabled;
  if (key !== modIndexKey) {
    const extra = (st.bannedWords || '').split(',').map(w => w.trim()).filter(Boolean);
    // Soldat76-Modo coupé : seuls les mots interdits choisis par l'admin sont masqués
    modIndex = st.modBotEnabled === '0' ? { map: new Map(extra.map(w => [ModBot.norm(w), 1])), phrases: [] } : ModBot.buildIndex(extra);
    modIndexKey = key;
  }
  return ModBot.scan(modIndex, text);
}
function filterWords(text) { return modScan(text).text; }

// Anti-brute-force très simple
const attempts = new Map();
function tooMany(key, limit = 10, windowMs = 10 * 60 * 1000) {
  const t = now();
  const list = (attempts.get(key) || []).filter(x => t - x < windowMs);
  list.push(t);
  attempts.set(key, list);
  return list.length > limit;
}

// ---------- Middlewares ----------
// ---------- Niveaux de modérateur ----------
// Chaque niveau a ses durées fixes (en minutes) ; 0 pour l'expulsion = la personne peut revenir tout de suite
const MOD_LEVELS = {
  1: { label: 'Modérateur 1', color: '#7cc8ff', kick: 0, exclusion: 24 * 60, ban: 7 * 24 * 60 },
  2: { label: 'Modérateur 2', color: '#2457c5', kick: 60, exclusion: 48 * 60, ban: 30 * 24 * 60 },
  3: { label: 'Modérateur 3', color: '#ff8a1f', kick: 7 * 24 * 60, exclusion: 72 * 60, ban: 365 * 24 * 60 },
};
const modLevel = u => Math.min(3, Math.max(1, parseInt(u?.mod_level, 10) || 1));
const SANCTION_FR = { kick: 'expulsé', exclusion: 'exclu', ban: 'banni' };
// Sanction en cours (expulsion avec délai, exclusion ou bannissement) ; levée toute seule quand le délai est passé
function banBlock(u) {
  if (!u || !u.banned) return null;
  if (u.ban_until && u.ban_until <= Date.now()) {
    db.prepare("UPDATE users SET banned=0, ban_until=0, ban_reason='' WHERE id=?").run(u.id);
    u.banned = 0;
    return null;
  }
  const word = SANCTION_FR[u.ban_kind] || 'banni';
  const until = u.ban_until ? ` jusqu'au ${new Date(u.ban_until).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })}` : ' définitivement';
  return `Tu es ${word}${until}${u.ban_reason ? ' : ' + u.ban_reason : ''}`;
}

// 🔗 les appareils de chaque compte (pour bannir quelqu'un sur tous ses appareils et repérer ses nouveaux comptes)
const Ident = require('./ident')({ db, getUser: id => getUser(id), isStaff: u => isStaff(u), log: (...a) => log(...a), alert: (t, x) => alertStaff(t, x),
  onBan: id => { db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); try { disconnectUser(id, 'banned', 'Cet appareil est banni du site'); } catch (e) {} } });
const identSeen = new Map();
function identGate(req, u) { // une fois toutes les 5 minutes par compte et par appareil
  const c = Ident.fromReq(req), k = u.id + c.dev + c.pid + c.ip, t = Date.now();
  if (t - (identSeen.get(k) || 0) < 5 * 60000) return null;
  identSeen.set(k, t); if (identSeen.size > 30000) identSeen.clear();
  const ev = Ident.evade(c, u, 'site'); if (ev) return ev;
  Ident.trace(u.id, c); Ident.hint(c, u); return null;
}
function auth(req, res, next) {
  const u = userFromToken(req.cookies[COOKIE]);
  if (!u) return res.status(401).json({ error: 'Non connecté' });
  const block = banBlock(u);
  if (block) return res.status(403).json({ error: block });
  const ev = identGate(req, u);
  if (ev) return res.status(403).json({ error: ev });
  req.user = u;
  // 🧌 un troll est bloqué de A à Z : il peut regarder, mais aucune action (sauf se déconnecter)
  if (req.method !== 'GET' && isTrolled(u) && !TROLL_API_OK.test(req.originalUrl)) return res.status(403).json({ error: TROLL_BLOCK });
  next();
}
const TROLL_API_OK = /^\/api\/(logout|visit)\b/;
// requireRole('admin') laisse aussi passer les rôles au-dessus (super-admin)
const requireRole = (...roles) => (req, res, next) =>
  rank(req.user) >= Math.min(...roles.map(r => ROLES.indexOf(r))) ? next() : res.status(403).json({ error: 'Accès refusé' });
const isStaff = u => !!u && rank(u) >= 1;
const isAdminRole = u => !!u && rank(u) >= 2;
const isSuper = u => !!u && u.role === 'superadmin';

// ---------- Authentification ----------
function validateProfile({ gender, age }) {
  const minAge = parseInt(getSettings().minAge, 10) || 18;
  if (!GENDERS.includes(gender)) return 'Genre invalide';
  const a = parseInt(age, 10);
  if (!a || a < minAge || a > 99) return `Tu dois avoir au moins ${minAge} ans`;
  return null;
}

// =====================================================================
// 🛡️ BOUCLIER ANTI-BOTS / ANTI-RAID : repère les vagues de faux comptes et les bloque tout seul
// =====================================================================
const SHIELD = { perIpSignups: 4, perIpWindow: 3600000, raidSignups: 12, raidWindow: 180000, raidMs: 15 * 60000,
  ipBlockMs: 24 * 3600000, sameMsgAccounts: 3, sameMsgWindow: 60000, newAccountMs: 30 * 60000, perIpOnline: 6 };
const shieldOn = () => getSettings().shieldEnabled !== '0';
const signupLog = [];           // { ip, at, id }
const recentNewMsgs = new Map(); // texte normalisé -> [{ uid, at, room, id }]
// la fermeture des inscriptions est gardée dans la base : elle tient même après un redémarrage du serveur
let raidUntil = Number(getSettings().raidUntil || 0) || 0;
const FOREVER = 8.64e15; // « jusqu'à ce que je rouvre »
const setRaid = t => { raidUntil = t; setSetting('raidUntil', String(t)); };
const raidAutoMs = () => Math.max(1, Math.min(10080, Number(getSettings().raidMinutes) || 15)) * 60000; // durée de la fermeture automatique (réglable)
const dureeTxt = ms => { const m = Math.ceil(ms / 60000); return m >= 2880 ? `${Math.round(m / 1440)} jours` : m >= 120 ? `${Math.round(m / 60)} h` : `${m} min`; };
const ipOf = req => String(req.ip || '').replace(/^::ffff:/, '');
const socketIp = s => String((s.handshake.headers['x-forwarded-for'] || '').split(',')[0].trim() || s.handshake.address || '').replace(/^::ffff:/, '');
const socketsOnIp = (e, ip) => [...e.sockets].some(sid => { const so = io.sockets.sockets.get(sid); return so && socketIp(so) === ip; });
function ipBlocked(ip) {
  if (!ip) return null;
  const r = db.prepare('SELECT * FROM blocked_ips WHERE ip=?').get(ip);
  if (r && r.until && r.until <= now()) { db.prepare('DELETE FROM blocked_ips WHERE ip=?').run(ip); return null; }
  return r || null;
}
// Une connexion utilisée par un membre de l'équipe n'est jamais bloquée automatiquement
const staffOnIp = ip => !!db.prepare("SELECT 1 FROM users WHERE signup_ip=? AND role IN ('moderator','admin','superadmin') LIMIT 1").get(ip) ||
  [...online.values()].some(e => isStaff(e.user) && socketsOnIp(e, ip));
function alertStaff(title, text) {
  for (const a of db.prepare("SELECT id FROM users WHERE role IN ('admin','superadmin')").all()) notify(a.id, { type: 'shield', icon: '🛡️', title, text });
}
function shieldBan(id) {
  const u = getUser(id);
  if (!u || isStaff(u) || u.banned) return false;
  db.prepare("UPDATE users SET banned=1, ban_until=0, ban_kind='ban', ban_reason=? WHERE id=?").run('🛡️ Bloqué automatiquement par le bouclier anti-bots', id);
  disconnectUser(id, 'banned', '🛡️ Activité suspecte : compte bloqué automatiquement');
  return true;
}
// Bloque une connexion (IP) 24 h, bannit les comptes récents qui en viennent et les déconnecte
function shieldBlock(ip, reason, extraIds = [], silent = false) {
  if (!ip || staffOnIp(ip)) return 0;
  const ids = new Set(extraIds);
  for (const r of db.prepare("SELECT id FROM users WHERE signup_ip=? AND created_at>? AND role='user'").all(ip, now() - 6 * 3600000)) ids.add(r.id);
  for (const e of online.values()) if (!isStaff(e.user) && socketsOnIp(e, ip)) ids.add(e.user.id);
  let n = 0;
  for (const id of ids) if (shieldBan(id)) n++;
  db.prepare('INSERT OR REPLACE INTO blocked_ips (ip, until, reason, accounts, created_at) VALUES (?,?,?,?,?)').run(ip, now() + SHIELD.ipBlockMs, reason, n, now());
  log(null, 'shield', `🛡️ Connexion ${ip} bloquée 24 h : ${reason} (${n} compte${n > 1 ? 's' : ''} bloqué${n > 1 ? 's' : ''})`, { ip });
  if (!silent) alertStaff('Bouclier : une attaque de bots a été bloquée', `${reason} · ${n} compte${n > 1 ? 's' : ''} bloqué${n > 1 ? 's' : ''}. Détails dans Admin → Réglages → Bouclier.`);
  return n;
}
// Contrôle avant une inscription ou une connexion invité
function shieldGate(req) {
  if (raidUntil >= FOREVER) return '🔒 Les nouvelles inscriptions sont fermées pour le moment. Les membres peuvent se connecter normalement.';
  if (raidUntil > now()) return `🛡️ Les nouvelles inscriptions sont fermées pour le moment : elles reprennent dans ${dureeTxt(raidUntil - now())}. Les membres peuvent se connecter normalement.`;
  if (!shieldOn()) return null;
  if (ipBlocked(ipOf(req))) return '🛡️ Accès bloqué : une activité suspecte a été détectée depuis ta connexion. Réessaie plus tard.';
  return null;
}
// Après chaque nouveau compte : trop de comptes depuis la même connexion, ou une vague sur tout le site ?
function shieldAfterSignup(req, id) {
  if (!shieldOn()) return;
  const ip = ipOf(req), t = now();
  signupLog.push({ ip, at: t, id });
  while (signupLog.length && signupLog[0].at < t - SHIELD.perIpWindow) signupLog.shift();
  const fromIp = signupLog.filter(x => x.ip === ip);
  if (fromIp.length >= SHIELD.perIpSignups) shieldBlock(ip, `${fromIp.length} comptes créés en moins d'une heure depuis la même connexion`, fromIp.map(x => x.id));
  const wave = signupLog.filter(x => x.at > t - SHIELD.raidWindow);
  if (wave.length >= SHIELD.raidSignups && raidUntil < t) {
    setRaid(t + raidAutoMs());
    log(null, 'shield', `🛡️ Mode anti-raid activé : ${wave.length} comptes créés en 3 minutes. Inscriptions fermées ${dureeTxt(raidAutoMs())}.`);
    alertStaff('Bouclier : vague de faux comptes détectée', `${wave.length} comptes en 3 minutes. Les inscriptions sont fermées ${dureeTxt(raidAutoMs())}. Tu peux l'arrêter dans Admin → Réglages → Bouclier.`);
  }
}
// Le même message envoyé par plusieurs comptes tout neufs = des bots
function shieldCheckMessage(u, room, content, msgId) {
  if (!shieldOn() || isStaff(u) || now() - u.created_at > SHIELD.newAccountMs) return;
  const key = String(content).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 120);
  if (key.length < 4) return;
  const t = now();
  const list = (recentNewMsgs.get(key) || []).filter(x => x.at > t - SHIELD.sameMsgWindow);
  list.push({ uid: u.id, at: t, room: room.slug, id: msgId });
  recentNewMsgs.set(key, list);
  if (recentNewMsgs.size > 2000) recentNewMsgs.delete(recentNewMsgs.keys().next().value);
  const accounts = new Set(list.map(x => x.uid));
  if (accounts.size < SHIELD.sameMsgAccounts) return;
  for (const x of list) { db.prepare('DELETE FROM messages WHERE id=?').run(x.id); io.to('room:' + x.room).emit('message_deleted', { id: x.id }); }
  const ips = new Set();
  for (const id of accounts) {
    const e = online.get(id);
    if (e) for (const sid of e.sockets) { const so = io.sockets.sockets.get(sid); if (so) ips.add(socketIp(so)); }
    const usr = getUser(id); if (usr?.signup_ip) ips.add(usr.signup_ip);
  }
  let n = 0;
  for (const ip of ips) n += shieldBlock(ip, `${accounts.size} comptes tout neufs envoient le même message`, [...accounts], true);
  for (const id of accounts) if (shieldBan(id)) n++;
  alertStaff('Bouclier : une attaque de bots a été bloquée', `${accounts.size} comptes tout neufs envoyaient le même message : ${n} compte${n > 1 ? 's' : ''} et ${ips.size} connexion${ips.size > 1 ? 's' : ''} bloqué${n > 1 ? 's' : ''}, messages effacés. Détails dans Admin → Réglages → Bouclier.`);
  recentNewMsgs.delete(key);
  io.to('room:' + room.slug).emit('system', { room: room.slug, text: '🛡️ Le bouclier a bloqué une attaque de bots et effacé leurs messages.' });
}
// Admin : état du bouclier, connexions bloquées, mode anti-raid
app.get('/api/admin/shield', auth, requireRole('admin'), (req, res) => {
  const rows = db.prepare('SELECT * FROM blocked_ips ORDER BY created_at DESC LIMIT 100').all().filter(r => !r.until || r.until > now());
  res.json({ enabled: shieldOn(), raidUntil: raidUntil > now() ? raidUntil : 0, forever: raidUntil >= FOREVER, raidMinutes: raidAutoMs() / 60000, blocked: rows });
});
app.post('/api/admin/shield/unblock', auth, requireRole('admin'), (req, res) => {
  const ip = String(req.body.ip || '');
  db.prepare('DELETE FROM blocked_ips WHERE ip=?').run(ip);
  const unban = req.body.unbanAccounts ? db.prepare("UPDATE users SET banned=0, ban_reason='' WHERE signup_ip=? AND ban_reason LIKE '🛡️%'").run(ip).changes : 0;
  log(req.user, 'shield', `🛡️ Connexion ${ip} débloquée${unban ? ` (${unban} compte(s) débloqué(s))` : ''}`);
  res.json({ ok: true, unban });
});
app.post('/api/admin/shield/raid', auth, requireRole('admin'), (req, res) => {
  // minutes : combien de temps on ferme (-1 = jusqu'à ce qu'on rouvre) ; on: false = on rouvre tout de suite
  if (req.body.autoMinutes !== undefined) { const m = Math.max(1, Math.min(10080, parseInt(req.body.autoMinutes, 10) || 15)); setSetting('raidMinutes', String(m)); log(req.user, 'shield', `🛡️ Fermeture automatique en cas d'attaque : ${dureeTxt(m * 60000)}`); return res.json({ raidMinutes: m }); }
  const min = parseInt(req.body.minutes, 10);
  const until = !req.body.on ? 0 : min === -1 ? FOREVER : now() + Math.max(1, Math.min(43200, min || 15)) * 60000;
  setRaid(until);
  log(req.user, 'shield', !until ? '🛡️ Inscriptions rouvertes' : until >= FOREVER ? '🔒 Inscriptions fermées jusqu\'à nouvel ordre' : `🔒 Inscriptions fermées pendant ${dureeTxt(until - now())}`);
  res.json({ raidUntil: until });
});

// =====================================================================
// 🕵️ ANTI-VPN : repère les VPN, proxys, réseau Tor et serveurs loués (d'où viennent la plupart des bots)
// Mode « block » : les nouvelles inscriptions et les invités sont refusés ; les membres sont signalés à l'équipe.
// Mode « flag » : personne n'est bloqué, l'équipe est seulement prévenue. Mode « off » : désactivé.
// =====================================================================
const vpnMode = () => (['off', 'flag', 'block'].includes(getSettings().antiVpn) ? getSettings().antiVpn : 'block');
const isLocalIp = ip => !ip || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|fc|fd|fe80)/i.test(ip);
let torExits = new Set(), torLoaded = 0;
async function loadTor() {
  if (now() - torLoaded < 6 * 3600000) return;
  torLoaded = now();
  try {
    const r = await fetch('https://check.torproject.org/torbulkexitlist', { signal: AbortSignal.timeout(8000) });
    if (r.ok) torExits = new Set((await r.text()).split(/\s+/).filter(x => /^[\d.:a-f]+$/i.test(x)));
  } catch (e) {}
}
const vpnPending = new Map();
// Renvoie { vpn: bool, kind, country, isp } ; en cas de panne du service, on laisse passer (vpn: false)
async function checkVpn(ip) {
  if (isLocalIp(ip)) return { vpn: false, kind: '' };
  const c = db.prepare('SELECT * FROM ip_checks WHERE ip=?').get(ip);
  if (c && now() - c.checked_at < 24 * 3600000) return { vpn: !!c.vpn, kind: c.kind, country: c.country, isp: c.isp };
  if (vpnPending.has(ip)) return vpnPending.get(ip);
  const job = (async () => {
    loadTor().catch(() => {});
    let res = { vpn: false, kind: '', country: '', isp: '' }, ok = false;
    if (torExits.has(ip)) { res = { vpn: true, kind: 'Tor', country: '', isp: 'Réseau Tor' }; ok = true; }
    else {
      try {
        const r = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,isp,org,proxy,hosting`, { signal: AbortSignal.timeout(5000) });
        const d = await r.json();
        if (d.status === 'success') {
          ok = true;
          res = { vpn: !!(d.proxy || d.hosting), kind: d.proxy ? 'VPN / proxy' : d.hosting ? 'Serveur loué (hébergeur)' : '', country: d.country || '', isp: d.isp || d.org || '' };
        }
      } catch (e) {}
    }
    if (ok) db.prepare('INSERT OR REPLACE INTO ip_checks (ip, vpn, kind, country, isp, checked_at) VALUES (?,?,?,?,?,?)').run(ip, res.vpn ? 1 : 0, res.kind, res.country, res.isp, now());
    return res;
  })();
  vpnPending.set(ip, job);
  try { return await job; } finally { vpnPending.delete(ip); }
}
// Avant une inscription ou un accès invité
async function vpnGuard(req, res, next) {
  try {
    const mode = vpnMode(), ip = ipOf(req);
    if (mode === 'off' || isLocalIp(ip)) return next();
    const r = await checkVpn(ip);
    if (!r.vpn) return next();
    log(null, 'antivpn', `🕵️ ${mode === 'block' ? 'Inscription refusée' : 'Inscription'} depuis un ${r.kind} (${r.isp || '?'}${r.country ? ', ' + r.country : ''})`, { ip });
    if (mode === 'block') return res.status(403).json({ error: '🕵️ Les VPN, proxys et réseaux cachés ne sont pas acceptés pour créer un compte sur The Paradise. Désactive ton VPN et réessaie.' });
    req.vpnInfo = r;
    next();
  } catch (e) { next(); }
}
// Un membre se connecte avec un VPN : on prévient l'équipe (une fois par jour et par membre)
async function vpnCheckSocket(u, ip) {
  if (vpnMode() === 'off' || isStaff(u) || u.vpn_ok || isLocalIp(ip)) return;
  const r = await checkVpn(ip);
  if (!r.vpn || throttled('vpnseen:' + u.id, 24 * 3600000)) return;
  log(u, 'antivpn', `🕵️ ${u.username} est connecté avec un ${r.kind} (${r.isp || '?'}${r.country ? ', ' + r.country : ''})`, { ip });
  for (const a of db.prepare("SELECT id FROM users WHERE role IN ('admin','superadmin')").all())
    notify(a.id, { type: 'shield', icon: '🕵️', title: `${u.username} se connecte avec un ${r.kind}`, text: `${r.isp || 'Fournisseur inconnu'}${r.country ? ' · ' + r.country : ''}. Compte créé le ${new Date(u.created_at).toLocaleDateString('fr-FR')}.`, data: { userId: u.id } });
  // Un compte tout neuf (moins d'1 h) en VPN pendant une attaque est très suspect : on le coupe en mode « block »
  if (vpnMode() === 'block' && u.is_guest && now() - u.created_at < 3600000) disconnectUser(u.id, 'banned', '🕵️ Les VPN ne sont pas acceptés pour les invités');
}
// ---------- 💰 Paradise Coins et boutique ----------
const guestNo = (req, res) => (req.user.is_guest ? res.status(403).json({ error: 'Inscris-toi pour avoir des pièces' }) : null);
app.get('/api/shop', auth, (req, res) => { if (guestNo(req, res)) return; res.json(Coins.shopOut(req.user.id)); });
app.post('/api/shop/buy', auth, (req, res) => {
  if (guestNo(req, res)) return;
  if (tooMany('shop:' + req.user.id, 30, 60000)) return res.status(429).json({ error: 'Doucement !' });
  const r = Coins.buy(req.user.id, String(req.body?.id || ''));
  if (r.error) return res.status(400).json(r);
  track(req.user.id, 'shop');
  refreshOnline(getUser(req.user.id));
  res.json({ ...Coins.shopOut(req.user.id), bought: r.item, user: selfUser(getUser(req.user.id)) });
});
app.post('/api/shop/equip', auth, (req, res) => {
  if (guestNo(req, res)) return;
  const r = Coins.equip(req.user.id, req.body?.id ? String(req.body.id) : null, String(req.body?.slot || ''));
  if (r.error) return res.status(400).json(r);
  refreshOnline(getUser(req.user.id));
  res.json({ ...Coins.shopOut(req.user.id), user: selfUser(getUser(req.user.id)) });
});
app.post('/api/coins/daily', auth, (req, res) => {
  if (guestNo(req, res)) return;
  const r = Coins.claimDaily(req.user.id);
  if (r.error) return res.status(400).json(r);
  track(req.user.id, 'daily');
  res.json({ ...r, ...Coins.shopOut(req.user.id) });
});
app.post('/api/coins/gift', auth, (req, res) => {
  if (guestNo(req, res)) return;
  if (tooMany('gift:' + req.user.id, 10, 600000)) return res.status(429).json({ error: 'Doucement avec les cadeaux !' });
  const r = Coins.gift(req.user.id, Number(req.body?.to), req.body?.amount, filterWords(clean(String(req.body?.message || ''), 120)));
  if (r.error) return res.status(400).json(r);
  track(req.user.id, 'gift');
  res.json({ ok: true, coins: Coins.balance(req.user.id) });
});
app.get('/api/coins/top', auth, (req, res) => res.json({ top: Coins.top() }));
// Un admin donne (ou retire) des pièces
app.post('/api/admin/coins', auth, requireRole('admin'), (req, res) => {
  const target = getUser(Number(req.body?.userId)) || db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(String(req.body?.username || ''));
  const n = Math.round(Number(req.body?.amount));
  if (!target || !Number.isFinite(n) || !n || Math.abs(n) > 100000) return res.status(400).json({ error: 'Membre ou montant invalide' });
  if (n > 0) Coins.earn(target.id, n, `🎁 Cadeau de l'équipe The Paradise`, { boost: false });
  else Coins.spend(target.id, Math.min(-n, Coins.balance(target.id)), '➖ Retiré par l\'équipe');
  log(req.user, 'coins_admin', `${n > 0 ? '+' : ''}${n} pièces pour ${target.username}`);
  res.json({ ok: true, username: target.username, coins: Coins.balance(target.id) });
});

// ---------- 🎯 Quêtes, succès et niveaux ----------
app.get('/api/progress', auth, (req, res) => { if (guestNo(req, res)) return; res.json(Progress.out(req.user.id)); });
app.post('/api/badges/show', auth, (req, res) => { if (guestNo(req, res)) return; res.json(Progress.setShown(req.user.id, req.body?.ids)); });
// ---------- 🐾 Les animaux ----------
app.get('/api/pets', auth, (req, res) => res.json({ pet: Pets.get(req.user.id), species: Pets.SPECIES, accessories: Pets.ACCESSORIES, actions: Pets.ACTIONS, coins: Coins.balance(req.user.id) }));
const petRoute = fn => (req, res) => {
  if (guestNo(req, res)) return;
  if (tooMany('pet:' + req.user.id, 60, 60000)) return res.status(429).json({ error: 'Doucement !' });
  const r = fn(req.user.id, req.body || {});
  if (r.error) return res.status(400).json(r);
  res.json({ ...r, coins: Coins.balance(req.user.id) });
};
app.post('/api/pets/adopt', auth, petRoute((id, b) => Pets.adopt(id, String(b.species || ''), filterWords(clean(String(b.name || ''), 20)))));
app.post('/api/pets/act', auth, petRoute((id, b) => Pets.act(id, String(b.action || ''))));
app.post('/api/pets/accessory', auth, petRoute((id, b) => (b.buy ? Pets.buyAccessory(id, String(b.id || '')) : Pets.setAcc(id, b.id ? String(b.id) : ''))));
app.post('/api/pets/rename', auth, petRoute((id, b) => Pets.rename(id, filterWords(clean(String(b.name || ''), 20)))));
app.post('/api/pets/release', auth, petRoute(id => Pets.release(id)));
// ---------- 📱 Le téléphone : Snaps et Stories ----------
const Phone = require('./phone')({ db, uploadDir, getUser: id => getUser(id), publicUser: u => publicUser(u), emitToUser: (...a) => emitToUser(...a), notify: (...a) => notify(...a), isBlocked: (a, b) => isBlocked(a, b),
  areFriends: (a, b) => friendRow(a, b)?.status === 'accepted', friendsOf: id => db.prepare("SELECT CASE WHEN from_id=? THEN to_id ELSE from_id END AS id FROM friends WHERE (from_id=? OR to_id=?) AND status='accepted'").all(id, id, id).map(r => r.id),
  track: (...a) => track(...a), modScan: t => filterWords(t) });
const phoneRoute = fn => (req, res) => { if (guestNo(req, res)) return; if (tooMany('phone:' + req.user.id, 120, 60000)) return res.status(429).json({ error: 'Doucement !' }); const r = fn(req.user.id, req.body || {}, req); if (r?.error) return res.status(400).json(r); res.json(r); };
app.get('/api/phone/snaps', auth, phoneRoute(id => ({ people: Phone.inbox(id) })));
app.post('/api/phone/snaps', auth, phoneRoute((id, b) => Phone.send(id, b.to, String(b.url || ''), b.caption, b.seconds)));
app.post('/api/phone/snaps/:sid/open', auth, phoneRoute((id, b, req) => Phone.open(id, req.params.sid)));
app.get('/api/phone/stories', auth, phoneRoute(id => ({ stories: Phone.stories(id) })));
app.post('/api/phone/stories', auth, phoneRoute((id, b) => Phone.addStory(id, String(b.url || ''), b.caption)));
app.post('/api/phone/stories/:sid/view', auth, phoneRoute((id, b, req) => Phone.viewStory(id, req.params.sid)));
app.delete('/api/phone/stories/:sid', auth, phoneRoute((id, b, req) => Phone.delStory(id, req.params.sid)));
app.get('/api/phone/badge', auth, (req, res) => res.json({ snaps: req.user.is_guest ? 0 : Phone.unread(req.user.id) }));

// ---------- 🧍 Mon personnage ----------
app.get('/api/look', auth, (req, res) => res.json({ ...Looks.get(req.user.id), owned: Looks.owned(req.user.id) }));
app.post('/api/look', auth, (req, res) => {
  if (guestNo(req, res)) return;
  if (tooMany('look:' + req.user.id, 30, 60000)) return res.status(429).json({ error: 'Doucement !' });
  const r = Looks.save(req.user.id, req.body?.look, req.body?.mode);
  if (r.error) return res.status(400).json(r);
  track(req.user.id, 'look');
  res.json({ ...r, coins: Coins.balance(req.user.id) });
});
// ---------- 🔮 La Voyante ----------
app.post('/api/fortune/visit', auth, (req, res) => { if (!req.user.is_guest && !throttled('fortune:' + req.user.id + ':' + new Date().toDateString(), 86400000)) track(req.user.id, 'fortune'); res.json({ ok: true }); });

// ---------- 🎉 Les soirées événements ----------
app.get('/api/event', (req, res) => res.json(Events.stateOut())); // aussi pour la page d'accueil (sans être connecté)
app.get('/api/admin/events', auth, requireRole('admin'), (req, res) => res.json(Events.adminOut()));
app.post('/api/admin/events', auth, requireRole('admin'), (req, res) => {
  const b = req.body || {};
  let r;
  if (b.action === 'start') r = Events.startNow(String(b.theme), b.minutes);
  else if (b.action === 'plan') r = Events.planned(String(b.theme), Number(b.start), b.minutes);
  else if (b.action === 'stop') r = Events.stop();
  else return res.json(Events.setCfg(b));
  if (r.error) return res.status(400).json(r);
  log(req.user, 'event_admin', `Soirée : ${b.action}${b.theme ? ' ' + b.theme : ''}`);
  res.json(Events.adminOut());
});

app.get('/api/admin/antivpn', auth, requireRole('admin'), (req, res) => {
  const rows = db.prepare('SELECT * FROM ip_checks WHERE vpn=1 ORDER BY checked_at DESC LIMIT 50').all();
  res.json({ mode: vpnMode(), seen: rows });
});
app.post('/api/admin/users/:id/vpn-ok', auth, requireRole('admin'), (req, res) => {
  const u = getUser(req.params.id);
  if (!u) return res.status(404).json({ error: 'Membre introuvable' });
  db.prepare('UPDATE users SET vpn_ok=? WHERE id=?').run(req.body.ok ? 1 : 0, u.id);
  log(req.user, 'antivpn', `🕵️ ${u.username} ${req.body.ok ? 'peut' : 'ne peut plus'} utiliser un VPN`);
  res.json({ ok: true });
});

// =====================================================================
// 🔐 CONNEXION AVEC GOOGLE (OAuth 2.0)
// Il faut créer un « identifiant OAuth » sur console.cloud.google.com et mettre sur l'hébergeur :
// GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET (jamais dans le code). Adresse de retour : https://TON-DOMAINE/auth/google/callback
// =====================================================================
// Adresse e-mail facultative : '' si vide, null si invalide
const cleanEmail = v => { const e = String(v || '').trim().toLowerCase().slice(0, 120); if (!e) return ''; return /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/.test(e) ? e : null; };
const googleOn = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
// 🔒 inscription seulement avec Google (si Google est bien réglé : sinon plus personne ne pourrait s'inscrire)
const googleOnly = () => googleOn() && getSettings().googleOnly === '1'; // désactivé sauf si on l'active dans l'espace admin
// l'inscription normale (pseudo + mot de passe + e-mail) est remise une fois pour toutes ; on peut toujours réactiver « Google seulement » dans les réglages
if (getSettings().googleOnlyReset !== '1') { setSetting('googleOnly', '0'); setSetting('googleOnlyReset', '1'); }
const googleRedirect = req => (process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/$/, '') : `${req.protocol}://${req.get('host')}`) + '/auth/google/callback';
const googlePending = new Map(); // jeton -> { sub, email, name, at } en attente du choix du pseudo
app.get('/auth/google', (req, res) => {
  if (!googleOn()) return res.redirect('/?google=off');
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie('lc_gstate', state, { httpOnly: true, sameSite: 'lax', maxAge: 10 * 60000 });
  const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: googleRedirect(req), response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
  res.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + q);
});
app.get('/auth/google/callback', async (req, res) => {
  try {
    if (!googleOn()) return res.redirect('/?google=off');
    if (!req.query.code || !req.query.state || req.query.state !== req.cookies.lc_gstate) return res.redirect('/?google=error');
    res.clearCookie('lc_gstate');
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: String(req.query.code), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: googleRedirect(req), grant_type: 'authorization_code' }),
      signal: AbortSignal.timeout(10000) });
    const tok = await r.json();
    if (!tok.id_token) return res.redirect('/?google=error');
    // Le jeton vient directement de Google (échange sécurisé avec notre secret) : on lit son contenu
    const info = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString('utf8'));
    if (info.aud !== process.env.GOOGLE_CLIENT_ID || !/accounts\.google\.com$/.test(info.iss || '') || !info.sub || info.exp * 1000 < now()) return res.redirect('/?google=error');
    const sub = String(info.sub), email = info.email_verified ? String(info.email || '') : '';
    // Déjà un compte relié à ce Google : on le connecte
    const known = db.prepare('SELECT * FROM users WHERE google_id=?').get(sub);
    if (known) {
      if (banBlock(known)) return res.redirect('/?google=banned');
      if (Ident.evade(Ident.fromReq(req), known, 'connexion Google')) return res.redirect('/?google=banned');
      Ident.trace(known.id, Ident.fromReq(req));
      createSession(res, known.id);
      log(known, 'login', 'Connexion avec Google', { ip: req.ip });
      return res.redirect('/chat?vol=1');
    }
    // Quelqu'un déjà connecté veut relier son compte à Google
    const cur = userFromToken(req.cookies[COOKIE]);
    if (cur && !cur.is_guest) {
      db.prepare("UPDATE users SET google_id=?, google_email=?, email=CASE WHEN email='' THEN lower(?) ELSE email END WHERE id=?").run(sub, email, email, cur.id);
      log(cur, 'google', 'Compte relié à Google');
      return res.redirect('/chat?google=linked');
    }
    // Nouveau : il reste à choisir son pseudo, son âge et son genre
    const t = crypto.randomBytes(24).toString('hex');
    googlePending.set(t, { sub, email, name: String(info.given_name || info.name || ''), at: now() });
    for (const [k, v] of googlePending) if (now() - v.at > 30 * 60000) googlePending.delete(k);
    res.cookie('lc_gpend', t, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 60000 });
    const suggest = String(info.given_name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20);
    return res.redirect('/?google=finish&name=' + encodeURIComponent(suggest));
  } catch (e) { console.error('Google', e.message); return res.redirect('/?google=error'); }
});
// Fin de l'inscription avec Google
app.post('/api/register/google', vpnGuard, (req, res) => {
  const s = getSettings();
  const pend = googlePending.get(req.cookies.lc_gpend);
  if (!pend) return res.status(400).json({ error: 'La connexion Google a expiré : clique à nouveau sur « Continuer avec Google »' });
  if (s.registrationOpen !== '1') return res.status(403).json({ error: 'Les inscriptions sont fermées pour le moment' });
  { const g = shieldGate(req); if (g) return res.status(403).json({ error: g }); }
  { const ev = Ident.evade(Ident.fromReq(req), null, 'inscription'); if (ev) return res.status(403).json({ error: ev }); }
  if (tooMany('reg:' + req.ip, 5)) return res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard' });
  if (db.prepare('SELECT 1 FROM users WHERE google_id=?').get(pend.sub)) return res.status(409).json({ error: 'Ce compte Google a déjà un compte sur le site : connecte-toi avec Google' });
  const username = clean(req.body.username, 20);
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: 'Pseudo : 3 à 20 caractères (lettres, chiffres, _ ou -)' });
  if (isPanelName(username)) return res.status(409).json({ error: 'Ce pseudo est réservé' });
  if (badUsername(username)) return res.status(400).json({ error: BAD_NAME });
  const err = validateProfile(req.body);
  if (err) return res.status(400).json({ error: err });
  const existing = getUserByName(username);
  if (existing && (banBlock(existing) || !(existing.is_guest && !online.has(existing.id)))) return res.status(409).json({ error: 'Ce pseudo est déjà pris' });
  if (existing) deleteUserRecord(existing);
  const isFirst = db.prepare('SELECT COUNT(*) c FROM users WHERE is_guest=0').get().c === 0;
  const role = isFirst ? 'superadmin' : 'user';
  const info = db.prepare(`INSERT INTO users (username,password_hash,gender,age,city,color,role,created_at,last_seen,device_id,signup_ip,google_id,google_email)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    username, bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10), req.body.gender, parseInt(req.body.age, 10),
    clean(req.body.city, 40), genderColor(req.body.gender), role, now(), now(), req.cookies.lc_dev, req.ip || '', pend.sub, pend.email);
  if (pend.email) db.prepare('UPDATE users SET email=lower(?) WHERE id=?').run(pend.email, info.lastInsertRowid);
  googlePending.delete(req.cookies.lc_gpend);
  res.clearCookie('lc_gpend');
  if (!customsOn()) db.prepare('UPDATE users SET verified=1 WHERE id=?').run(info.lastInsertRowid);
  { const nu = getUser(info.lastInsertRowid), b = nu && coLeftOf(coKey(nu), nu.signup_ip); if (b) { db.prepare('UPDATE users SET co_back = 1, co_code = CASE WHEN co_code = \'\' AND NOT EXISTS (SELECT 1 FROM users WHERE co_code = ?) THEN ? ELSE co_code END WHERE id = ?').run(b.code, b.code, nu.id); coDirty(); } } // ⚪ il revient
  createSession(res, info.lastInsertRowid);
  { const c = Ident.fromReq(req); Ident.trace(info.lastInsertRowid, c); Ident.hint(c, getUser(info.lastInsertRowid)); }
  shieldAfterSignup(req, info.lastInsertRowid);
  for (const a of db.prepare("SELECT id FROM users WHERE role IN ('admin','superadmin') AND id<>?").all(info.lastInsertRowid)) notify(a.id, { type: 'new_member', icon: '🆕', title: `Nouveau membre (Google) : ${username}`, text: `${parseInt(req.body.age, 10)} ans${req.body.city ? ' · ' + clean(req.body.city, 40) : ''}`, data: { userId: info.lastInsertRowid } });
  signupMailAlert(info.lastInsertRowid, 'Google');
  log(getUser(info.lastInsertRowid), 'register', `Inscription avec Google (${GENDER_FR[req.body.gender] || 'Autre'}, ${parseInt(req.body.age, 10)} ans)`, { ip: req.ip });
  res.json({ user: publicUser(getUser(info.lastInsertRowid)) });
});
app.get('/api/register/google/pending', (req, res) => res.json({ pending: googlePending.has(req.cookies.lc_gpend) }));

app.post('/api/register', vpnGuard, (req, res) => {
  const s = getSettings();
  if (s.registrationOpen !== '1') return res.status(403).json({ error: 'Les inscriptions sont fermées pour le moment' });
  if (googleOnly()) return res.status(403).json({ error: '🔒 L\'inscription se fait seulement avec un compte Google : touche « Continuer avec Google »' });
  { const g = shieldGate(req); if (g) return res.status(403).json({ error: g }); }
  { const ev = Ident.evade(Ident.fromReq(req), null, 'inscription'); if (ev) return res.status(403).json({ error: ev }); }
  if (tooMany('reg:' + req.ip, 5)) return res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard' });
  const username = clean(req.body.username, 20);
  const password = String(req.body.password || '');
  const email = cleanEmail(req.body.email);
  if (email === null) return res.status(400).json({ error: 'Adresse e-mail invalide (exemple : prenom@gmail.com)' });
  if (!email) return res.status(400).json({ error: '📧 Ton adresse e-mail est obligatoire : elle sert à retrouver ton compte si tu oublies ton mot de passe' });
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: 'Pseudo : 3 à 20 caractères (lettres, chiffres, _ ou -)' });
  if (isPanelName(username)) return res.status(409).json({ error: 'Ce pseudo est réservé' });
  if (badUsername(username)) return res.status(400).json({ error: BAD_NAME });
  if (password.length < 6) return res.status(400).json({ error: 'Mot de passe : 6 caractères minimum' });
  const err = validateProfile(req.body);
  if (err) return res.status(400).json({ error: err });
  const existing = getUserByName(username);
  if (existing && (banBlock(existing) || !(existing.is_guest && !online.has(existing.id)))) return res.status(409).json({ error: 'Ce pseudo est déjà pris' });
  if (existing) deleteUserRecord(existing);

  const maxAccounts = parseInt(getSettings().maxAccounts, 10) || 0;
  if (maxAccounts > 0) {
    const already = db.prepare("SELECT COUNT(*) c FROM users WHERE is_guest=0 AND ((device_id<>'' AND device_id=?) OR (signup_ip<>'' AND signup_ip=?))").get(req.cookies.lc_dev, req.ip).c;
    if (already >= maxAccounts) log(null, 'account_limit', `Inscription refusée pour « ${username} » : ${already} compte(s) déjà créé(s) depuis cet appareil ou cette connexion`, { ip: req.ip });
    if (already >= maxAccounts) return res.status(403).json({ error: `Tu as déjà ${already} compte(s) sur ${getSettings().siteName} : ${maxAccounts} maximum par personne. Connecte-toi avec un de tes comptes.` });
  }
  const isFirst = db.prepare('SELECT COUNT(*) c FROM users WHERE is_guest=0').get().c === 0;
  const role = isFirst || (process.env.ADMIN_USER && process.env.ADMIN_USER.toLowerCase() === username.toLowerCase()) ? 'superadmin' : 'user';
  // 🔑 le code (obligatoire) : si cet appareil a déjà un compte avec un code, le nouveau compte le reprend tout seul
  const coGrp = coGroupsNow().get(coKey({ device_id: req.cookies.lc_dev || '', signup_ip: req.ip || '' }));
  const coBack = coLeftOf(coKey({ device_id: req.cookies.lc_dev || '', signup_ip: req.ip || '' }), req.ip); // ⚪ quelqu'un qui s'était désinscrit revient
  const coNew = coGrp?.code ? '' : coBack?.code && !db.prepare('SELECT 1 FROM users WHERE co_code = ? AND is_guest = 0').get(coBack.code) ? coBack.code : String(req.body.code || '').toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (!coGrp?.code && coNew !== coBack?.code) { if (coNew.length < 3) return res.status(400).json({ error: '🔑 Choisis ton code : 3 à 6 lettres ou chiffres' }); if (filterWords(coNew) !== coNew) return res.status(400).json({ error: 'Ce code n\'est pas autorisé' }); if (db.prepare('SELECT 1 FROM users WHERE co_code = ? AND is_guest = 0').get(coNew)) return res.status(409).json({ error: 'Ce code est déjà pris par quelqu\'un d\'autre 😕' }); }
  const info = db.prepare(`INSERT INTO users (username,password_hash,gender,age,city,color,role,created_at,last_seen,device_id,signup_ip)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
    username, bcrypt.hashSync(password, 10), req.body.gender, parseInt(req.body.age, 10),
    clean(req.body.city, 40), genderColor(req.body.gender), role, now(), now(), req.cookies.lc_dev, req.ip || '');
  db.prepare('UPDATE users SET co_code = ?, co_back = ? WHERE id = ?').run(coGrp?.code || coNew, coBack ? 1 : 0, info.lastInsertRowid); coDirty();
  if (!customsOn()) db.prepare('UPDATE users SET verified=1 WHERE id=?').run(info.lastInsertRowid);
  if (email) db.prepare('UPDATE users SET email=? WHERE id=?').run(email, info.lastInsertRowid);
  createSession(res, info.lastInsertRowid);
  { const c = Ident.fromReq(req); Ident.trace(info.lastInsertRowid, c); Ident.hint(c, getUser(info.lastInsertRowid)); }
  shieldAfterSignup(req, info.lastInsertRowid);
  for (const a of db.prepare("SELECT id FROM users WHERE role IN ('admin','superadmin') AND id<>?").all(info.lastInsertRowid)) notify(a.id, { type: 'new_member', icon: '🆕', title: `Nouveau membre : ${username}`, text: `${parseInt(req.body.age, 10)} ans${req.body.city ? ' · ' + clean(req.body.city, 40) : ''}`, data: { userId: info.lastInsertRowid } });
  signupMailAlert(info.lastInsertRowid, '');
  log(getUser(info.lastInsertRowid), 'register', `Inscription (${GENDER_FR[req.body.gender] || 'Autre'}, ${parseInt(req.body.age, 10)} ans${req.body.city ? ', ' + clean(req.body.city, 40) : ''})`, { ip: req.ip });
  if (role === 'superadmin') log(null, 'admin_auto', `${username} est devenu super-administrateur`);
  res.json({ user: publicUser(getUser(info.lastInsertRowid)) });
});

app.post('/api/login', (req, res) => {
  // « admin » + mot de passe de l'espace admin marche aussi depuis le formulaire de connexion normal
  if (isPanelName(req.body.username)) return panelLogin(req, res);
  if (tooMany('login:' + req.ip, 15)) return res.status(429).json({ error: 'Trop de tentatives, réessaie dans quelques minutes' });
  const u = getUserByName(clean(req.body.username, 20));
  if (!u || u.is_guest || u.panel || !bcrypt.compareSync(String(req.body.password || ''), u.password_hash || '')) {
    if (u && !u.is_guest) log(u, 'login', 'Échec de connexion (mauvais mot de passe)', { ip: req.ip });
    return res.status(401).json({ error: 'Pseudo ou mot de passe incorrect' });
  }
  const block = banBlock(u);
  if (block) return res.status(403).json({ error: block });
  { const c = Ident.fromReq(req), ev = Ident.evade(c, u, 'connexion'); if (ev) return res.status(403).json({ error: ev }); Ident.trace(u.id, c); Ident.hint(c, u); }
  // Le pseudo indiqué dans ADMIN_USER (réglage du serveur) redevient super-admin à la connexion
  if (process.env.ADMIN_USER && process.env.ADMIN_USER.toLowerCase() === u.username.toLowerCase() && u.role !== 'superadmin') {
    db.prepare("UPDATE users SET role='superadmin', verified=1 WHERE id=?").run(u.id);
    log(u, 'admin_auto', `${u.username} est redevenu super-administrateur (ADMIN_USER)`);
  }
  createSession(res, u.id);
  log(u, 'login', 'Connexion', { ip: req.ip });
  res.json({ user: publicUser(u) });
});

app.post('/api/guest', vpnGuard, (req, res) => {
  const s = getSettings();
  return res.status(403).json({ error: 'Le mode invité n\'existe plus : crée ton compte en quelques secondes (ou continue avec Google) !' });
  { const g = shieldGate(req); if (g) return res.status(403).json({ error: g }); }
  { const ev = Ident.evade(Ident.fromReq(req), null, 'inscription'); if (ev) return res.status(403).json({ error: ev }); }
  if (tooMany('guest:' + req.ip, 20)) return res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard' });
  const username = clean(req.body.username, 20);
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: 'Pseudo : 3 à 20 caractères (lettres, chiffres, _ ou -)' });
  if (isPanelName(username)) return res.status(409).json({ error: 'Ce pseudo est réservé' });
  if (badUsername(username)) return res.status(400).json({ error: BAD_NAME });
  const err = validateProfile(req.body);
  if (err) return res.status(400).json({ error: err });
  const existing = getUserByName(username);
  if (existing) {
    if (!existing.is_guest) return res.status(409).json({ error: 'Ce pseudo appartient à un membre inscrit' });
    if (online.has(existing.id)) return res.status(409).json({ error: 'Ce pseudo est déjà utilisé en ce moment' });
    if (banBlock(existing)) return res.status(403).json({ error: 'Ce pseudo est sanctionné : ' + banBlock(existing).replace(/^Tu es /, '') });
    deleteUserRecord(existing);
  }
  const info = db.prepare(`INSERT INTO users (username,gender,age,city,color,is_guest,created_at,last_seen,signup_ip)
    VALUES (?,?,?,?,?,1,?,?,?)`).run(
    username, req.body.gender, parseInt(req.body.age, 10), clean(req.body.city, 40),
    genderColor(req.body.gender), now(), now(), ipOf(req));
  if (!customsOn()) db.prepare('UPDATE users SET verified=1 WHERE id=?').run(info.lastInsertRowid);
  createSession(res, info.lastInsertRowid);
  { const c = Ident.fromReq(req); Ident.trace(info.lastInsertRowid, c); Ident.hint(c, getUser(info.lastInsertRowid)); }
  shieldAfterSignup(req, info.lastInsertRowid);
  log(getUser(info.lastInsertRowid), 'guest', `Entrée en invité (${GENDER_FR[req.body.gender] || 'Autre'}, ${parseInt(req.body.age, 10)} ans)`, { ip: req.ip });
  res.json({ user: publicUser(getUser(info.lastInsertRowid)) });
});

app.post('/api/logout', (req, res) => {
  const token = req.cookies[COOKIE];
  const who = userFromToken(token);
  if (who) log(who, 'logout', 'Déconnexion', { ip: req.ip });
  if (token) db.prepare('DELETE FROM sessions WHERE token=?').run(token);
  res.clearCookie(COOKIE);
  res.json({ ok: true });
});

app.get('/api/me', auth, (req, res) => res.json({ user: selfUser(req.user) }));

function meProfile(req, res) {
  const u = req.user, dev = !!req.devActor; // dev : le Développeur modifie le profil de quelqu'un d'autre
  const b = req.body;
  const gender = b.gender ?? u.gender;
  const age = b.age ?? u.age;
  const err = validateProfile({ gender, age });
  if (err) return res.status(400).json({ error: err });
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const list = (v, max, len) => (Array.isArray(v) ? [...new Set(v.map(x => filterWords(clean(x, len))).filter(Boolean))].slice(0, max) : null);
  let socials = parseJSON(u.socials, {});
  if (b.socials && typeof b.socials === 'object') {
    socials = {};
    for (const k of SOCIALS) {
      const h = clean(b.socials[k], 40).replace(/^@/, '');
      if (h && /^[\p{L}\p{N}_.#\-]{1,40}$/u.test(h)) socials[k] = h;
    }
  }
  let bd = u.birth_day || 0, bm = u.birth_month || 0;
  if (b.birthDay !== undefined || b.birthMonth !== undefined) {
    bd = parseInt(b.birthDay, 10) || 0; bm = parseInt(b.birthMonth, 10) || 0;
    const maxDay = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][bm - 1] || 0;
    if (!bd || !bm || bd > maxDay) { bd = 0; bm = 0; }
  }
  if (b.email !== undefined) {
    const em = cleanEmail(b.email);
    if (em === null) return res.status(400).json({ error: 'Adresse e-mail invalide (exemple : prenom@gmail.com)' });
    if (em !== (u.email || '')) db.prepare('UPDATE users SET email=?, email_verified=0 WHERE id=?').run(em, u.id);
  }
  db.prepare('UPDATE users SET birth_day=?, birth_month=?, show_birthday=? WHERE id=?').run(bd, bm,
    b.showBirthday !== undefined ? (b.showBirthday ? 1 : 0) : u.show_birthday, u.id);
  if (b.identity !== undefined) db.prepare('UPDATE users SET identity=? WHERE id=?').run(IDENTITIES.includes(b.identity) ? b.identity : '', u.id);
  if (b.nameRing !== undefined) db.prepare('UPDATE users SET name_ring=? WHERE id=?').run(/^(contour|halo|bulle|neon|double|degrade):#[0-9a-f]{6}(:#[0-9a-f]{6})?$/i.test(b.nameRing || '') || b.nameRing === 'arcenciel' ? b.nameRing.toLowerCase() : '', u.id);
  if (b.joinSound !== undefined) db.prepare('UPDATE users SET join_sound=? WHERE id=?').run(JOIN_SOUNDS.includes(b.joinSound) ? b.joinSound : '', u.id);
  if (b.likes !== undefined && Array.isArray(b.likes)) db.prepare('UPDATE users SET likes=? WHERE id=?').run(JSON.stringify([...new Set(b.likes.map(String))].filter(x => LIKES.includes(x)).slice(0, 12)), u.id);
  if (b.msgFont !== undefined) db.prepare('UPDATE users SET msg_font=? WHERE id=?').run(MSG_FONTS.includes(b.msgFont) ? b.msgFont : '', u.id);
  if (b.msgColor !== undefined) db.prepare('UPDATE users SET msg_color=? WHERE id=?').run(/^#[0-9a-f]{6}$/i.test(b.msgColor || '') ? b.msgColor.toLowerCase() : '', u.id);
  if (b.avatarFx !== undefined) db.prepare('UPDATE users SET avatar_fx=? WHERE id=?').run(AVATAR_FX.includes(b.avatarFx) ? b.avatarFx : 'none', u.id);
  if (b.profileFx !== undefined) db.prepare('UPDATE users SET profile_fx=? WHERE id=?').run(PROFILE_FX.includes(b.profileFx) ? b.profileFx : '', u.id);
  if (b.profileMusic !== undefined) { const m = String(b.profileMusic || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{11})/) || String(b.profileMusic || '').match(/^([\w-]{11})$/); db.prepare('UPDATE users SET profile_music=? WHERE id=?').run(m ? m[1] : '', u.id); }
  db.prepare(`UPDATE users SET gender=?, age=?, city=?, bio=?, color=?, accent=?, name_effect=?, avatar_frame=?, banner_style=?,
    status_emoji=?, status_text=?, interests=?, games=?, socials=?, show_age=?, show_city=? WHERE id=?`).run(
    gender, parseInt(age, 10),
    b.city !== undefined ? filterWords(clean(b.city, 40)) : u.city,
    b.bio !== undefined ? filterWords(cleanMultiline(b.bio, 500)) : u.bio,
    // Si la personne change de genre et garde la couleur par défaut, la couleur suit le nouveau genre
    (() => { let c = hex(b.color, u.color); if (isDarkColor(c) && !canBlack(u) && !dev) c = isDarkColor(u.color) ? genderColor(gender) : u.color; /* 🖤 le noir est réservé */ return gender !== u.gender && c.toLowerCase() === genderColor(u.gender) ? genderColor(gender) : c; })(),
    hex(b.accent, u.accent || '#ff5fa2'),
    pick(b.nameEffect, [...NAME_EFFECTS, ...(dev ? Coins.SHOP.filter(i => i.slot === 'name').map(i => i.value) : Coins.ownedValues(u.id, 'name'))], u.name_effect || 'none'),
    pick(b.frame, [...FRAMES, ...(dev ? Coins.SHOP.filter(i => i.slot === 'frame').map(i => i.value) : Coins.ownedValues(u.id, 'frame'))], u.avatar_frame || 'none'),
    pick(b.bannerStyle, BANNER_STYLES, u.banner_style || 'aurora'),
    b.statusEmoji !== undefined ? clean(b.statusEmoji, 8) : u.status_emoji,
    b.statusText !== undefined ? filterWords(clean(b.statusText, 60)) : u.status_text,
    JSON.stringify(list(b.interests, 10, 24) ?? parseJSON(u.interests, [])),
    JSON.stringify(list(b.games, 8, 40) ?? parseJSON(u.games, [])),
    JSON.stringify(socials),
    b.showAge !== undefined ? (b.showAge ? 1 : 0) : u.show_age,
    b.showCity !== undefined ? (b.showCity ? 1 : 0) : u.show_city,
    u.id);
  const updated = getUser(u.id);
  refreshOnline(updated);
  if (!dev) celebrateBirthday(updated);
  if (dev) log(req.devActor, 'profile_update', `${isDevUser(req.devActor) ? '💻' : '🛡️'} Profil de ${updated.username} modifié par ${req.devActor.username}`);
  res.json({ user: selfUser(updated) });
}
app.put('/api/me', auth, meProfile);
app.get('/api/moods', auth, (req, res) => res.json({ moods: Object.entries(MOODS).map(([id, [icon, label]]) => ({ id, icon, label })) }));
app.post('/api/me/mood', auth, (req, res) => {
  if (req.user.is_guest) return res.status(403).json({ error: 'Inscris-toi pour mettre ton humeur du jour 😊' });
  const id = String(req.body?.mood || ''); if (id && !MOODS[id]) return res.status(400).json({ error: 'Humeur inconnue' });
  const text = filterWords(clean(String(req.body?.text || ''), 60));
  db.prepare('UPDATE users SET mood=?, mood_text=?, mood_day=? WHERE id=?').run(id, id ? text : '', id ? parisDay() : '', req.user.id);
  const u = getUser(req.user.id); refreshOnline(u); res.json({ ok: true, mood: moodOf(u), me: selfUser(u) });
});
// 💾 les réglages de l'appareil gardés sur le compte (le téléphone du site, sa langue, son code, ses applis, la traduction…)
// L'iPhone efface parfois la mémoire du navigateur : comme ça, tout revient à la connexion, sur tous ses appareils.
try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === 'prefs')) db.exec("ALTER TABLE users ADD COLUMN prefs TEXT NOT NULL DEFAULT '{}'"); } catch (e) {}
const PREF_KEY = /^(ph_|lc_)[\w.-]{1,48}$/, PREF_SKIP = /^ph_(photos|wallimg|wallimgs|ret_pos)/;
app.get('/api/me/prefs', auth, (req, res) => { let p = {}; try { p = JSON.parse(getUser(req.user.id)?.prefs || '{}'); } catch (e) {} res.json({ prefs: p }); });
app.put('/api/me/prefs', auth, (req, res) => {
  if (req.user.is_guest) return res.json({ ok: true });
  let p = {}; try { p = JSON.parse(getUser(req.user.id)?.prefs || '{}'); } catch (e) {}
  const set = req.body?.set && typeof req.body.set === 'object' ? req.body.set : {}, del = Array.isArray(req.body?.del) ? req.body.del : [];
  for (const [k, v] of Object.entries(set).slice(0, 200)) if (PREF_KEY.test(k) && !PREF_SKIP.test(k) && typeof v === 'string' && v.length <= 12000) p[k] = v;
  for (const k of del.slice(0, 200)) if (typeof k === 'string') delete p[k];
  let out = JSON.stringify(p); while (out.length > 300000) { const k = Object.keys(p).sort((a, b) => p[b].length - p[a].length)[0]; delete p[k]; out = JSON.stringify(p); } // (on garde le plus utile si c'est trop gros)
  db.prepare('UPDATE users SET prefs=? WHERE id=?').run(out, req.user.id); res.json({ ok: true });
});
app.post('/api/me/msgneon', auth, (req, res) => {
  if (!isDuo(req.user)) return res.status(403).json({ error: '💡 Réservé au créateur du site et à DJbmwDJ76' });
  const c = String(req.body?.color || ''); if (c && !/^#[0-9a-f]{6}$/i.test(c)) return res.status(400).json({ error: 'Couleur invalide' });
  db.prepare('UPDATE users SET msg_neon=? WHERE id=?').run(c, req.user.id); refreshOnline(getUser(req.user.id)); res.json({ ok: true, color: c || '#5fd8ff' });
});
app.post('/api/me/code', auth, (req, res) => { if (req.user.is_guest) return res.status(403).json({ error: 'Inscris-toi d\'abord' }); const r = setCoCode(req.user, req.body?.code); if (r.error) return res.status(400).json(r); for (const e of online.values()) { const f = getUser(e.user.id); if (f) e.user = f; } schedulePresence(); res.json(r); });
// 🔑 le duo (le créateur du site et DJbmwDJ76) peut changer le code et la couleur de n'importe quel membre, en cas de problème
app.post('/api/duo/code', auth, (req, res) => {
  if (!isDuo(req.user)) return res.status(403).json({ error: 'Réservé au créateur du site et à DJbmwDJ76' });
  const t = getUser(Number(req.body?.userId)); if (!t || t.is_guest) return res.status(404).json({ error: 'Membre introuvable' });
  const out = { ok: true };
  if (req.body?.code !== undefined && String(req.body.code).trim()) {
    const want = String(req.body.code).toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (want !== (coInfo(t)?.code || t.co_code)) { const r = setCoCode(t, req.body.code, true); if (r.error) return res.status(400).json(r); out.accounts = r.accounts; }
  }
  if (req.body?.level !== undefined) {
    const lv = CO_LEVELS.includes(req.body.level) ? req.body.level : '';
    const k = coKey(t), up = db.prepare('UPDATE users SET co_force = ? WHERE id = ?');
    for (const o of db.prepare('SELECT id, device_id, signup_ip FROM users WHERE is_guest = 0').all()) if (coKey(o) === k) up.run(lv, o.id);
    coDirty();
  }
  const c = coInfo(getUser(t.id)) || {}; out.code = c.code; out.level = c.level;
  try { log(req.user, 'code_change', `🔑 Code de ${t.username} → ${c.code} (${c.level})`); } catch (e) {}
  for (const e of online.values()) { const f = getUser(e.user.id); if (f) e.user = f; } schedulePresence();
  res.json(out);
});

// Photo de profil et bannière (image envoyée en base64, déjà redimensionnée par le navigateur)
const IMAGE_TYPES = [
  { ext: 'jpg', test: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', test: b => b.slice(0, 4).toString('hex') === '89504e47' },
  { ext: 'gif', test: b => b.slice(0, 4).toString('ascii') === 'GIF8' },
  { ext: 'webp', test: b => b.slice(0, 4).toString('ascii') === 'RIFF' && b.slice(8, 12).toString('ascii') === 'WEBP' },
];
function saveImage(dataUrl, prefix) {
  const m = /^data:image\/[a-z+]+;base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!m) return { error: 'Image invalide' };
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > 4.5 * 1024 * 1024) return { error: 'Image trop lourde (4 Mo maximum)' };
  const type = IMAGE_TYPES.find(t => t.test(buf));
  if (!type) return { error: 'Format accepté : JPG, PNG, GIF ou WEBP' };
  const name = `${prefix}-${crypto.randomBytes(6).toString('hex')}.${type.ext}`;
  fs.writeFileSync(path.join(uploadDir, name), buf);
  return { url: '/uploads/' + name };
}
function meImage(req, res) {
  const kind = req.params.kind;
  if (!['avatar', 'banner'].includes(kind)) return res.status(400).json({ error: 'Type d\'image inconnu' });
  if (tooMany('upload:' + req.user.id, 30, 3600 * 1000)) return res.status(429).json({ error: 'Trop d\'envois, réessaie plus tard' });
  const saved = saveImage(req.body.data, `${kind}-${req.user.id}`);
  if (saved.error) return res.status(400).json({ error: saved.error });
  if (kind === 'avatar' && !isStaff(req.user) && !req.devActor) {
    // Nouvelle photo : elle attend la vérification du staff, l'ancienne reste affichée en attendant
    removeUpload(req.user.avatar_pending);
    db.prepare('UPDATE users SET avatar_pending=? WHERE id=?').run(saved.url, req.user.id);
    log(req.user, 'profile_update', 'Nouvelle photo de profil (en attente de vérification)', { data: { image: saved.url } });
    emitToStaff('staff_alert', { text: `📸 ${req.user.username} a envoyé une nouvelle photo de profil à vérifier`, url: '/admin#photos' });
    emitToStaff('photos_pending', { count: pendingPhotos() });
    const upd = getUser(req.user.id);
    return res.json({ user: selfUser(upd), pending: true });
  }
  removeUpload(req.user[kind]);
  db.prepare(`UPDATE users SET ${kind}=?${kind === 'avatar' ? ', avatar_ok=1' : ''} WHERE id=?`).run(saved.url, req.user.id);
  if (kind === 'avatar') track(req.user.id, 'photo');
  log(req.devActor || req.user, 'profile_update', (kind === 'avatar' ? 'Nouvelle photo de profil' : 'Nouvelle bannière de profil') + (req.devActor ? ` de ${req.user.username} (par le Développeur)` : ''), { data: { image: saved.url } });
  const updated = getUser(req.user.id);
  refreshOnline(updated);
  res.json({ user: selfUser(updated) });
}
app.post('/api/me/image/:kind', auth, meImage);
function meImageDel(req, res) {
  const kind = req.params.kind;
  if (!['avatar', 'banner'].includes(kind)) return res.status(400).json({ error: 'Type d\'image inconnu' });
  removeUpload(req.user[kind]);
  if (kind === 'avatar') { removeUpload(req.user.avatar_pending); db.prepare("UPDATE users SET avatar='', avatar_pending='', avatar_ok=0 WHERE id=?").run(req.user.id); }
  else db.prepare(`UPDATE users SET ${kind}='' WHERE id=?`).run(req.user.id);
  const updated = getUser(req.user.id);
  refreshOnline(updated);
  res.json({ user: selfUser(updated) });
}
app.delete('/api/me/image/:kind', auth, meImageDel);

app.put('/api/me/password', auth, (req, res) => {
  const u = req.user;
  if (u.is_guest) return res.status(400).json({ error: 'Les invités n\'ont pas de mot de passe' });
  if (!bcrypt.compareSync(String(req.body.current || ''), u.password_hash)) return res.status(400).json({ error: 'Mot de passe actuel incorrect' });
  if (String(req.body.next || '').length < 6) return res.status(400).json({ error: 'Nouveau mot de passe : 6 caractères minimum' });
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(String(req.body.next), 10), u.id);
  res.json({ ok: true });
});

// 👑 Les privilèges (changer de pseudo comme on veut, couleur noire réservée) : le développeur + ceux à qui le super-admin les donne
function hasPerks(u) { return !!u && (u.perks === 1 || u.is_dev === 1); }
// 🖤 la couleur noire : tout le staff (modos, admins) et ceux qui ont les privilèges, pas les simples membres
const canBlack = u => isStaff(u) || hasPerks(u);
const isDarkColor = c => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || ''); if (!m) return false; const [r, g, b] = m.slice(1).map(x => parseInt(x, 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.12; };
app.post('/api/admin/users/:id/perks', auth, (req, res) => {
  if (!isSuper(req.user)) return res.status(403).json({ error: 'Réservé au super-admin' });
  const t = getUser(parseInt(req.params.id, 10)); if (!t) return res.status(404).json({ error: 'Introuvable' });
  db.prepare('UPDATE users SET perks=? WHERE id=?').run(req.body.on ? 1 : 0, t.id);
  if (!req.body.on && isDarkColor(t.color) && !t.is_dev && !isStaff(t)) db.prepare('UPDATE users SET color=? WHERE id=?').run(genderColor(t.gender), t.id);
  refreshOnline(getUser(t.id));
  log(req.user, 'perks', `👑 Privilèges ${req.body.on ? 'donnés à' : 'retirés à'} ${t.username}`);
  res.json({ ok: true });
});
// ✏️ Changer de pseudo (avec les privilèges)
function meUsername(req, res) {
  const u = req.user;
  if (!hasPerks(u) && !req.devActor) return res.status(403).json({ error: '👑 Réservé aux membres qui ont les privilèges' });
  const name = clean(req.body.username, 20);
  if (!USERNAME_RE.test(name)) return res.status(400).json({ error: 'Pseudo : 3 à 20 caractères (lettres, chiffres, _ ou -)' });
  if (isPanelName(name)) return res.status(409).json({ error: 'Ce pseudo est réservé' });
  if (badUsername(name)) return res.status(400).json({ error: BAD_NAME });
  if (filterWords(name) !== name) return res.status(400).json({ error: 'Ce pseudo n\'est pas autorisé' });
  const other = db.prepare('SELECT id, is_guest FROM users WHERE lower(username)=lower(?) AND id<>?').get(name, u.id);
  if (other) return res.status(409).json({ error: 'Ce pseudo est déjà pris' });
  if (!req.devActor && tooMany('rename:' + u.id, 20, 3600000)) return res.status(429).json({ error: 'Doucement ! Réessaie plus tard' });
  const old = u.username;
  db.prepare('UPDATE users SET username=? WHERE id=?').run(name, u.id);
  const updated = getUser(u.id);
  refreshOnline(updated);
  log(req.devActor || updated, 'rename', `✏️ ${old} s'appelle maintenant ${name}` + (req.devActor ? ' (changé par le Développeur)' : ''));
  res.json({ user: selfUser(updated) });
}
app.post('/api/me/username', auth, meUsername);

// 💻🛡️ Le Développeur et le staff peuvent modifier de A à Z le profil d'un membre (mêmes réglages que « Personnaliser mon profil »).
// Le Développeur peut modifier tout le monde ; un membre du staff seulement ceux d'un rang plus petit que le sien (le super-admin : tout le monde sauf le Développeur).
const isDevUser = u => !!u?.is_dev && !!devOwner() && u.id === devOwner(); // seul le créateur du site
// ✏️ le pouvoir « modifier les profils » donné par le créateur du site : tout le monde sauf le créateur (intouchable)
try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === 'can_edit_profiles')) db.exec('ALTER TABLE users ADD COLUMN can_edit_profiles INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
try { if (!db.prepare("SELECT 1 FROM settings WHERE key='editPowerDJ'").get()) { const r = db.prepare("UPDATE users SET can_edit_profiles=1 WHERE lower(username)=lower('DJbmwDJ76')").run(); if (r.changes) db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('editPowerDJ','1')").run(); } } catch (e) {}
const canEditAll = u => !!u?.can_edit_profiles && !u.banned;
// 🛡️ lire les messages privés (modération) : le créateur du site, et ceux à qui il donne ce pouvoir.
// Les membres en sont informés dans chaque conversation privée, et chaque lecture est notée (le créateur voit qui a lu quoi).
try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === 'can_read_pm')) db.exec('ALTER TABLE users ADD COLUMN can_read_pm INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
try { if (!db.prepare("SELECT 1 FROM settings WHERE key='pmPowerDJ'").get()) { const r = db.prepare("UPDATE users SET can_read_pm=1 WHERE lower(username)=lower('DJbmwDJ76')").run(); if (r.changes) db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('pmPowerDJ','1')").run(); } } catch (e) {}
db.exec('CREATE TABLE IF NOT EXISTS pm_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, reader_id INTEGER NOT NULL, a_id INTEGER NOT NULL, b_id INTEGER NOT NULL, at INTEGER NOT NULL)');
// 💎 le duo : le créateur du site et DJbmwDJ76 (leur salon « theparadise », le néon autour de leurs messages)
const DUO_ROOM = 'theparadise';
let duoCache = null, duoAt = 0;
const duoIds = () => { if (duoCache && Date.now() - duoAt < 60000) return duoCache; const s2 = new Set(); try { const o = devOwner(); if (o) s2.add(o); const dj = db.prepare("SELECT id FROM users WHERE lower(username)='djbmwdj76' AND is_guest=0").get(); if (dj) s2.add(dj.id); } catch (e) {} duoCache = s2; duoAt = Date.now(); return s2; };
const isDuoId = id => !!id && duoIds().has(id);
const isDuo = u => !!u && !u.is_guest && isDuoId(u.id);
try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === 'msg_neon')) db.exec("ALTER TABLE users ADD COLUMN msg_neon TEXT NOT NULL DEFAULT ''"); } catch (e) {}
try { if (!db.prepare('SELECT 1 FROM rooms WHERE slug=?').get(DUO_ROOM)) db.prepare("INSERT INTO rooms (slug,name,description,icon,sort,members_only,is_private,created_at) VALUES (?,?,?,?,?,?,?,?)").run(DUO_ROOM, 'theparadise', 'Le salon du créateur du site et de DJbmwDJ76 : tout le monde est le bienvenu 💎', '💎', -10, 0, 0, Date.now());
  else db.prepare("UPDATE rooms SET is_private=0, members_only=0, description=? WHERE slug=? AND is_private=1").run('Le salon du créateur du site et de DJbmwDJ76 : tout le monde est le bienvenu 💎', DUO_ROOM); } catch (e) { console.warn('salon theparadise', e.message); } // 💎 public, dédié à eux deux (ils le gèrent)
const canReadPm = u => !!u && !u.is_guest && (isDevUser(u) || (!!u.can_read_pm && !banBlock(u)));
function devTarget(req, res, next) {
  const a = req.user;
  if (!isDevUser(a) && !isStaff(a) && !canEditAll(a)) return res.status(403).json({ error: '🛡️ Réservé au staff' });
  const t = getUser(parseInt(req.params.id, 10)); if (!t) return res.status(404).json({ error: 'Membre introuvable' });
  if (!isDevUser(a) && t.id !== a.id && isDevUser(t)) return res.status(403).json({ error: `🛡️ ${t.username} est intouchable : personne ne peut modifier son profil` });
  if (!isDevUser(a) && !canEditAll(a) && t.id !== a.id && (isDevUser(t) || (a.role !== 'superadmin' && rank(a) <= rank(t)))) return res.status(403).json({ error: `🛡️ Tu ne peux pas modifier le profil de ${t.username} (même rang ou plus haut que toi)` });
  if (!isDevUser(a)) { delete req.body.email; } // 📧 l'e-mail reste privé : seul le Développeur le voit et le change
  req.devActor = a; req.user = t; next();
}
app.post('/api/dev/power/:id', auth, (req, res) => {
  if (!isDevUser(req.user)) return res.status(403).json({ error: 'Seul le créateur du site peut donner ce pouvoir' });
  const t = getUser(parseInt(req.params.id, 10)); if (!t || t.is_guest) return res.status(404).json({ error: 'Membre introuvable' });
  const on = !!req.body?.on; db.prepare('UPDATE users SET can_edit_profiles=? WHERE id=?').run(on ? 1 : 0, t.id);
  log(req.user, 'edit_power', `${on ? '✏️ A donné' : '✋ A retiré'} le pouvoir de modifier les profils à ${t.username}`);
  notify(t.id, { type: 'edit_power', icon: '✏️', title: on ? 'Tu as le pouvoir de modifier le profil des membres' : 'Ton pouvoir de modifier les profils a été retiré', text: on ? 'Ouvre le profil d\'un membre et touche « ✏️ Modifier son profil ».' : '' });
  const e = online.get(t.id); if (e) { e.user = getUser(t.id); for (const sid of e.sockets) io.to(sid).emit('me_update', { canEditProfiles: on }); }
  res.json({ ok: true, on });
});
app.get('/api/dev/users/:id', auth, devTarget, (req, res) => { const u = { ...selfUser(req.user), grey: !!req.user.grey_heart, level: require('./progress').levelOf(req.user.xp || 0).level }; if (!isDevUser(req.devActor)) delete u.email; res.json({ user: u }); });
app.put('/api/dev/users/:id', auth, devTarget, (req, res) => {
  if (req.body.level !== undefined && isDevUser(req.devActor)) { // ⭐ le niveau (on donne les points d'expérience de ce niveau)
    const L = Math.max(1, Math.min(999, parseInt(req.body.level, 10) || 1)), xp = 100 * (L - 1) + 25 * (L - 1) * (L - 2);
    if (require('./progress').levelOf(req.user.xp || 0).level !== L) { db.prepare('UPDATE users SET xp=? WHERE id=?').run(xp, req.user.id); log(req.devActor, 'profile_update', `⭐ ${req.user.username} passe au niveau ${L}`); }
  }
  if (req.body.grey !== undefined) db.prepare('UPDATE users SET grey_heart=? WHERE id=?').run(req.body.grey ? 1 : 0, req.user.id); // 🩶 le cœur gris
  req.user = getUser(req.user.id);
  meProfile(req, res);
});
app.post('/api/dev/users/:id/image/:kind', auth, devTarget, meImage);
app.delete('/api/dev/users/:id/image/:kind', auth, devTarget, meImageDel);
app.post('/api/dev/users/:id/username', auth, devTarget, meUsername);

// 🩶 Le cœur gris à côté du cœur rouge : c'est le super-admin qui le donne
app.post('/api/admin/users/:id/grey', auth, (req, res) => {
  if (!isSuper(req.user)) return res.status(403).json({ error: 'Réservé au super-admin' });
  const t = getUser(parseInt(req.params.id, 10)); if (!t) return res.status(404).json({ error: 'Introuvable' });
  db.prepare('UPDATE users SET grey_heart=? WHERE id=?').run(req.body.on ? 1 : 0, t.id);
  refreshOnline(getUser(t.id));
  log(req.user, 'grey', `🩶 Cœur gris ${req.body.on ? 'donné à' : 'retiré à'} ${t.username}`);
  res.json({ ok: true });
});

// 💻 Le rôle Développeur : verrouillé pour toujours sur le créateur du site, Lesoldat76-dev (personne d'autre ne peut l'avoir)
const DEV_OWNER = process.env.DEV_OWNER || 'Lesoldat76-dev';
{
  const o = db.prepare('SELECT id FROM users WHERE lower(username)=lower(?)').get(DEV_OWNER);
  if (o) {
    db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('devOwner',?)").run(String(o.id));
    db.prepare('UPDATE users SET is_dev=0 WHERE is_dev=1 AND id<>?').run(o.id);
    db.prepare('UPDATE users SET is_dev=1 WHERE id=?').run(o.id);
    // ⭐ le créateur passe au niveau 999 (une seule fois)
    if (!db.prepare("SELECT 1 FROM settings WHERE key='devLevel999'").get()) {
      db.prepare('UPDATE users SET xp=? WHERE id=?').run(100 * 998 + 25 * 998 * 997, o.id);
      db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('devLevel999','1')").run();
    }
    // 🏅 le créateur a tous les badges : tous les succès et tous les objets de la boutique (même les exclusifs), une seule fois
    if (!db.prepare("SELECT 1 FROM settings WHERE key='devAllBadges'").get()) {
      try { db.exec('CREATE TABLE IF NOT EXISTS user_achievements (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, id))'); } catch (e) {}
      const t = Date.now(), ach = db.prepare('INSERT OR IGNORE INTO user_achievements (user_id,id,created_at) VALUES (?,?,?)'), inv = db.prepare('INSERT OR IGNORE INTO inventory (user_id,item,created_at) VALUES (?,?,?)');
      require('./progress').ACHIEVEMENTS.forEach((a, i) => ach.run(o.id, a.id, t - i));
      for (const it of require('./coins').SHOP) inv.run(o.id, it.id, t);
      db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('devAllBadges','1')").run();
    }
  }
}
try { require('./public/js/citymap.js').setOwner(() => devOwner()); } catch (e) {} // 👑 les commerces toujours ouverts pour le créateur
function devOwner() {
  const r = db.prepare("SELECT value FROM settings WHERE key='devOwner'").get();
  if (r) return Number(r.value) || 0;
  const cur = db.prepare('SELECT id FROM users WHERE is_dev=1 ORDER BY id LIMIT 1').get(); // déjà activé avant le verrou
  if (cur) { db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('devOwner',?)").run(String(cur.id)); return cur.id; }
  return 0;
}
const canDev = u => !!u && !!devOwner() && devOwner() === u.id;
app.post('/api/me/dev', auth, (req, res) => {
  const u = req.user;
  if (!canDev(u)) return res.status(403).json({ error: '🔒 Le rôle Développeur est verrouillé : il appartient au créateur du site' });
  const on = !!req.body.on;
  if (!devOwner()) db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('devOwner',?)").run(String(u.id));
  db.prepare('UPDATE users SET is_dev=0 WHERE is_dev=1 AND id<>?').run(u.id);
  db.prepare('UPDATE users SET is_dev=? WHERE id=?').run(on ? 1 : 0, u.id);
  const updated = getUser(u.id);
  refreshOnline(updated);
  log(u, 'dev', on ? '💻 Rôle Développeur activé' : '💻 Rôle Développeur retiré');
  res.json({ user: selfUser(updated) });
});

// 🗑️ Se désinscrire : le membre supprime lui-même son compte (définitif)
app.delete('/api/me', auth, (req, res) => {
  const u = req.user;
  if (u.is_guest) return res.status(400).json({ error: 'Les invités n\'ont pas de compte à supprimer : déconnecte-toi simplement' });
  if (u.role === 'superadmin') return res.status(403).json({ error: 'Le super-admin ne peut pas supprimer son compte (le site serait sans propriétaire)' });
  if (tooMany(`delme:${u.id}`, 5, 3600000)) return res.status(429).json({ error: 'Trop d\'essais, réessaie plus tard' });
  if (String(req.body.confirm || '').trim().toLowerCase() !== u.username.toLowerCase()) return res.status(400).json({ error: 'Écris exactement ton pseudo pour confirmer' });
  // Les comptes Google n'ont pas de vrai mot de passe : le pseudo suffit
  if (!u.google_id && !bcrypt.compareSync(String(req.body.password || ''), u.password_hash || '')) return res.status(400).json({ error: 'Mot de passe incorrect' });
  log(u, 'account_delete', `🗑️ ${u.username} a supprimé son compte`, { ip: req.ip });
  try { db.prepare('INSERT INTO co_left (key, ip, code, left_at) VALUES (?,?,?,?)').run(coKey(u), u.signup_ip || req.ip || '', coInfo(u)?.code || u.co_code || '', Date.now()); coDirty(); } catch (e) {} // ⚪ s'il revient, son code sera blanc
  disconnectUser(u.id, 'account_deleted', 'Ton compte a été supprimé');
  // Ce qui n'est pas effacé automatiquement avec le compte
  for (const s of db.prepare("SELECT media FROM snaps WHERE (from_id=? OR to_id=?) AND media<>''").all(u.id, u.id)) removeUpload(s.media);
  for (const s of db.prepare('SELECT media FROM stories WHERE user_id=?').all(u.id)) removeUpload(s.media);
  db.prepare('DELETE FROM story_views WHERE user_id=? OR story_id IN (SELECT id FROM stories WHERE user_id=?)').run(u.id, u.id);
  for (const t of ['snaps WHERE from_id=? OR to_id=?', 'stories WHERE user_id=?', 'houses WHERE user_id=?', 'island_spots WHERE user_id=?']) {
    try { db.prepare('DELETE FROM ' + t).run(...Array((t.match(/\?/g) || []).length).fill(u.id)); } catch (e) { /* table absente */ }
  }
  deleteUserRecord(u);
  res.clearCookie(COOKIE);
  res.json({ ok: true });
});

// ---------- Données publiques ----------
// Contenu du site (nom, textes, couleurs, histoire, règlement) — modifiable par le super-admin
// Thèmes de fête : 'auto' = selon la date (heure de Paris)
const THEMES = ['automne-hiver', 'hiver', 'noel', 'nouvel-an', 'saint-valentin', 'paques', 'ete'];
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, month - 1, day));
}
function autoTheme() {
  const { d, m, y } = parisToday();
  const md = m * 100 + d;
  if (md >= 1201 && md <= 1226) return 'noel';
  if (md >= 1227 || md <= 103) return 'nouvel-an';
  if (md >= 210 && md <= 215) return 'saint-valentin';
  const diff = (Date.UTC(y, m - 1, d) - easter(y).getTime()) / 86400000;
  if (diff >= -3 && diff <= 1) return 'paques';
  // 🍂 Automne-Hiver : feuilles et premiers flocons, du 22 septembre jusqu'à Noël
  if (md >= 922 && md <= 1130) return 'automne-hiver';
  // ❄️ Hiver : de janvier à la fin de l'hiver (20 mars)
  if (md >= 104 && md <= 320) return 'hiver';
  return '';
}
function activeTheme() {
  const mode = getSettings().theme || 'auto';
  if (mode === 'auto') return autoTheme();
  return THEMES.includes(mode) ? mode : '';
}

const SITE_KEYS = ['siteName', 'siteDomain', 'heroTitle', 'heroText', 'footerText', 'colorViolet', 'colorRose', 'colorGold', 'historyContent', 'rulesContent', 'colorRoomPerm', 'colorRoomTemp'];
function siteInfo() {
  const s = getSettings();
  const out = {};
  for (const k of SITE_KEYS) out[k] = s[k] || '';
  out.maxAccounts = parseInt(s.maxAccounts, 10) || 0;
  out.themeMode = s.theme || 'auto';
  out.theme = activeTheme();
  out.xmas = !!AdventRef?.isLive(); // 🎄 décembre : Village de Noël et Calendrier de l'Avent
  out.xmasDay = out.xmas ? AdventRef.today().d : 0;
  return out;
}
app.get('/api/site', (req, res) => res.json({ site: siteInfo() }));

// Anniversaires du jour
app.get('/api/birthdays', auth, (req, res) => {
  const t = parisToday();
  const rows = db.prepare('SELECT * FROM users WHERE is_guest=0 AND banned=0 AND show_birthday=1 AND birth_day>0').all().filter(isBirthday);
  res.json({ today: `${t.d}/${t.m}`, users: rows.map(u => ({ ...publicUser(u), online: visibleOnline(u.id, req.user) })) });
});
// Fête l'anniversaire une fois par an : notification + annonce à tout le monde
function celebrateBirthday(u) {
  if (!u || u.is_guest || !isBirthday(u)) return;
  const year = parisToday().y;
  if (u.bday_year === year) return;
  db.prepare('UPDATE users SET bday_year=? WHERE id=?').run(year, u.id);
  const site = getSettings().siteName || 'The Paradise';
  notify(u.id, { type: 'birthday', icon: '🎂', title: `Joyeux anniversaire ${u.username} ! 🎉`, text: `Toute l'équipe de ${site} te souhaite une journée magique. Profite bien de ta journée ! 🥳`, important: true });
  io.emit('birthday', { user: publicUser(u) });
  log(u, 'birthday', `🎂 Anniversaire de ${u.username} fêté sur le site`);
}

// 🟢 la page d'accueil montre quelques membres connectés (pseudo, couleur et photo seulement ; jamais les invisibles)
app.get('/api/home/live', (req, res) => {
  const list = [...online.values()].filter(e => !e.ghost && e.user && !e.user.is_guest && !e.user.banned).slice(0, 30)
    .map(e => ({ username: e.user.username, color: e.user.color, gender: e.user.gender, avatar: e.user.avatar || '', frame: e.user.avatar_frame || 'none' }));
  res.set('Cache-Control', 'no-store').json({ list });
});
// 👀 le compteur de visites : chaque appareil compte une fois par jour (les robots des moteurs de recherche ne comptent pas)
const visitDay = () => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date()); // 2026-11-24
const visitStats = { total: 0, today: 0, day: '', at: 0 };
function refreshVisits() { const d = visitDay(); visitStats.total = db.prepare('SELECT COUNT(*) c FROM visits').get().c; visitStats.today = db.prepare('SELECT COUNT(*) c FROM visits WHERE day = ?').get(d).c; visitStats.day = d; visitStats.at = Date.now(); }
const addVisit = db.prepare('INSERT OR IGNORE INTO visits (day, vid) VALUES (?, ?)');
// 📜 une seule fois : on retrouve les visites d'avant le compteur, grâce aux traces laissées par les membres
// (chaque jour où un membre s'est connecté, a écrit, s'est inscrit… = une visite). C'est un minimum : les simples curieux n'avaient pas laissé de trace.
try {
  if (!db.prepare("SELECT value FROM settings WHERE key = 'visitsBackfill'").get()) {
    const before = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date()); // on ne touche pas à aujourd'hui (déjà compté pour de vrai)
    const day = "date((created_at / 1000) + 3600, 'unixepoch')"; // le jour, à l'heure de Paris (à peu près)
    const src = [
      `SELECT DISTINCT ${day} d, actor_id u FROM logs WHERE actor_id IS NOT NULL`,
      `SELECT DISTINCT ${day} d, user_id u FROM messages`,
      `SELECT DISTINCT ${day} d, from_id u FROM private_messages`,
      `SELECT DISTINCT ${day} d, user_id u FROM sessions`,
      `SELECT DISTINCT ${day} d, user_id u FROM coin_log`,
      `SELECT DISTINCT ${day} d, id u FROM users`,
      "SELECT DISTINCT date((last_seen / 1000) + 3600, 'unixepoch') d, id u FROM users WHERE last_seen IS NOT NULL",
    ];
    let n = 0; const tx = db.transaction(() => { for (const q of src) { try { for (const r of db.prepare(q).all()) if (r.d && r.d < before && r.u) n += addVisit.run(r.d, 'u:' + r.u).changes; } catch (e) {} } });
    tx(); db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('visitsBackfill', ?)").run(String(n));
    console.log(`👀 Historique des visites retrouvé : ${n} visites d'avant le compteur`);
  }
} catch (e) { console.error('visits backfill', e.message); }
app.post('/api/visit', (req, res) => {
  const ua = String(req.headers['user-agent'] || '');
  if (/bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit/i.test(ua) && !/Mobile Safari/i.test(ua)) return res.json({ ok: true });
  const pid = String(req.headers['x-lc-pid'] || ''), vid = /^[a-f0-9]{32}$/.test(pid) ? pid : 'ip:' + (req.ip || '');
  if (tooMany('visit:' + (req.ip || ''), 30, 3600000)) return res.json({ ok: true });
  const d = visitDay(), r = addVisit.run(d, vid);
  if (r.changes) { if (visitStats.day !== d) refreshVisits(); else { visitStats.total++; visitStats.today++; } }
  res.json({ ok: true });
});
app.get('/api/stats', (req, res) => {
  if (visitStats.day !== visitDay() || Date.now() - visitStats.at > 600000) refreshVisits();
  res.json({
    visits: visitStats.total, visitsToday: visitStats.today,
    online: [...online.values()].filter(e => !e.ghost).length,
    members: db.prepare('SELECT COUNT(*) c FROM users WHERE is_guest=0').get().c,
    rooms: db.prepare('SELECT COUNT(*) c FROM rooms').get().c,
    guestsAllowed: false,
    googleLogin: googleOn(),
    googleOnly: googleOnly(),
    registrationOpen: getSettings().registrationOpen === '1',
    minAge: parseInt(getSettings().minAge, 10) || 18,
  });
});

// ---------- Salons (officiels + salons créés par les membres) ----------
const getRoom = id => db.prepare('SELECT * FROM rooms WHERE id=?').get(id);
const getRoomBySlug = slug => db.prepare('SELECT * FROM rooms WHERE slug=?').get(String(slug));
const getStation = id => (id ? db.prepare('SELECT * FROM stations WHERE id=?').get(id) : null);
const stationOut = s => s && { id: s.id, name: s.name, url: s.url, genre: s.genre, icon: s.icon };
const isRoomMember = (roomId, userId) => !!db.prepare('SELECT 1 FROM room_members WHERE room_id=? AND user_id=?').get(roomId, userId);
// Sanction de salon en cours (levée toute seule quand sa durée est passée)
function roomBan(roomId, userId) {
  const b = db.prepare('SELECT * FROM room_bans WHERE room_id=? AND user_id=?').get(roomId, userId);
  if (b && b.until && b.until <= Date.now()) { db.prepare('DELETE FROM room_bans WHERE room_id=? AND user_id=?').run(roomId, userId); return null; }
  return b || null;
}
const isRoomBanned = (roomId, userId) => !!roomBan(roomId, userId);
// Modérateurs de salon (« modo simple », 4 par salon) : expulsion 1 h, exclusion 5 h avec motif, bannissement à vie
const ROOM_MODS_MAX = 4;
const isRoomMod = (roomId, userId) => !!db.prepare('SELECT 1 FROM room_mods WHERE room_id=? AND user_id=?').get(roomId, userId);
const roomModsOf = roomId => db.prepare('SELECT u.id, u.username FROM room_mods m JOIN users u ON u.id=m.user_id WHERE m.room_id=? ORDER BY u.username').all(roomId);
const ROOM_SANCTIONS = { expulsion: { minutes: 60, label: 'expulsé', icon: '⏱️' }, exclusion: { minutes: 300, label: 'exclu', icon: '🚪', reason: true }, ban: { minutes: 0, label: 'banni à vie', icon: '⛔' } };

function roomOut(r) {
  const owner = r.owner_id ? getUser(r.owner_id) : null;
  return {
    id: r.id, slug: r.slug, name: r.name, description: r.description, icon: r.icon, membersOnly: !!r.members_only, adult: !!r.adult, sort: r.sort,
    ownerId: r.owner_id || null, ownerName: owner ? owner.username : null, isPrivate: !!r.is_private,
    voiceEnabled: !!r.voice_enabled, station: stationOut(getStation(r.station_id)),
    count: roomCount(r.slug), voice: voiceList(r.slug).filter(p => !p.listener).length, background: r.background || '',
    managers: r.owner_id ? roomManagers(r.id) : [],
    mods: roomModsOf(r.id),
    temporary: !!r.temporary,
    closesAt: r.temporary && r.empty_since ? r.empty_since + tempRoomDelay() : null,
  };
}
// Peut-on entrer dans ce salon ?
// ---------- Douane : les nouveaux arrivants doivent être vérifiés par le staff ----------
const customsOn = () => getSettings().customsEnabled === '1';
// Validation de la voix et de la caméra : badge 🎙️ pour parler, badge 📷 pour la caméra
const mediaVerifyOn = () => getSettings().mediaVerify === '1';
const voiceAllowed = u => !mediaVerifyOn() || !!u?.voice_ok || isStaff(u);
const camAllowed = u => !mediaVerifyOn() || !!u?.cam_ok || isStaff(u);
const VOICE_NEEDED = '🎙️ Ta voix doit d\'abord être validée par l\'équipe : va dans le salon « Vérification » ou demande la validation. En attendant, tu peux écouter 🎧';
const CAM_NEEDED = '📷 Ta caméra doit d\'abord être validée par l\'équipe : va dans le salon « Vérification » ou demande la validation.';
const customsOpen = () => getSettings().customsOpen === '1';
const isVerified = u => !!u && (!customsOn() || !!u.verified || isStaff(u));
// vérifié = validé à la douane (si elle est ouverte) ET voix + caméra validées (si la vérification des médias est allumée)
const fullyVerified = u => !!u && !u.is_guest && (!customsOn() || !!u.verified) && (!mediaVerifyOn() || (!!u.voice_ok && !!u.cam_ok)) && (customsOn() || mediaVerifyOn());
const canWriteDouane = u => isStaff(u) || !!u?.is_dev;
// 🧌 le Coin des Trolls : un salon caché où le staff envoie ceux qui viennent foutre le bazar. Ils ne peuvent aller nulle part ailleurs et ne peuvent rien faire.
try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === 'troll_until')) db.exec('ALTER TABLE users ADD COLUMN troll_until INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === 'troll_reason')) db.exec("ALTER TABLE users ADD COLUMN troll_reason TEXT NOT NULL DEFAULT ''"); } catch (e) {}
const TROLL_SLUG = 'troll', TROLL_FOREVER = 8.64e15;
const isTrolled = u => !!u && !isStaff(u) && (u.troll_until || 0) > Date.now();
const TROLL_PRANKS = { duck: '🦆 Coin-coin', fart: '💨 Prout', poop: '💩 Pluie de cacas', flip: '🙃 Écran à l\'envers', spin: '🌀 Le tournis', shake: '🫨 Tremblement de terre', eyes: '👀 On te surveille', clown: '🤡 Pluie de clowns', shout: '📢 Message géant' };
const TROLL_BLOCK = '🧌 Tu es au Coin des Trolls : tu es bloqué, tu ne peux rien faire pour le moment.';
const TROLL_SOCKET_OK = new Set(['join', 'idle', 'presence_set', 'pm_read', 'event_refresh', 'voice_leave', 'call_end', 'call_decline', 'live_leave', 'island_leave', 'pv_leave', 'game_leave']); // + pouvoir quitter ce qu'il faisait // le strict minimum pour rester connecté au Coin
const TROLL_MSG = '🧌 Tu es au Coin des Trolls : tu ne peux aller nulle part ailleurs pour le moment. Lis le règlement et patiente.';
const NOT_VERIFIED = '🛂 Passe d\'abord par la Douane : un super-admin doit valider ta voix 🎙️ et ta caméra 📷.';
// 👀 Visite de jour : de 6h à minuit (heure de France), un nouveau pas encore vérifié peut écrire dans le salon Général (sans micro).
// De minuit à 6h, l'équipe dort : il reste dans le salon Vérification seulement.
const VISIT_ROOM = 'general', NIGHT_END = 6;
const parisHour = () => process.env.TEST_PARIS_HOUR ? +process.env.TEST_PARIS_HOUR : parseInt(new Date().toLocaleString('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hour12: false }), 10) % 24;
const dayVisitOpen = () => customsOn() && parisHour() >= NIGHT_END;
const canVisit = (u, room) => !!u && !!room && room.slug === VISIT_ROOM && !isVerified(u) && !u.refused && dayVisitOpen();
const NIGHT_LOCK = '🌙 De minuit à 6h, les nouveaux restent dans le salon Vérification. Le salon Général rouvre pour toi à 6h !';
function roomAccess(user, room) {
  if (!room) return 'Salon introuvable';
  if (room.slug === TROLL_SLUG) return isStaff(user) || isTrolled(user) ? null : 'Salon introuvable'; // 🧌 caché pour tout le monde sauf le staff et les trolls
  if (isTrolled(user)) return TROLL_MSG;
  if (room.slug === 'douane' && !customsOn() && !mediaVerifyOn() && !isStaff(user)) return 'Ce salon est fermé';
  // ✅ une fois vérifié, on ne retourne plus dans le salon Vérification (sauf le staff et le développeur)
  if (room.slug === 'douane' && !isStaff(user) && !user.is_dev && fullyVerified(user)) return '✅ Tu es déjà vérifié : le salon Vérification est seulement pour les nouveaux';
  if (!isVerified(user) && room.slug !== 'douane' && !canVisit(user, room)) return room.slug === VISIT_ROOM && customsOn() && !user.refused ? NIGHT_LOCK : NOT_VERIFIED;
  if (isStaff(user) || room.owner_id === user.id || isRoomManager(room.id, user.id)) return null;
  if (room.adult && !(user.email_verified && user.adult_ok)) return '🔞 Salon -18 : vérifie d\'abord ton adresse e-mail (code à 4 chiffres)';
  if (room.members_only && user.is_guest) return 'Ce salon est réservé aux membres inscrits';
  const rb = roomBan(room.id, user.id);
  if (rb) return `Tu es ${ROOM_SANCTIONS[rb.kind]?.label || 'exclu'} de ce salon${rb.until ? ' jusqu\'à ' + new Date(rb.until).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }) : ''}${rb.reason ? ' : ' + rb.reason : ''}`;
  if (room.is_private && !isRoomMember(room.id, user.id)) return 'Ce salon est fermé : seules les personnes invitées peuvent entrer';
  return null;
}
// Peut-on gérer ce salon ? (propriétaire, ou équipe ; seuls les admins gèrent les salons officiels)
// Co-gérants : personnes nommées par le propriétaire pour l'aider à gérer son salon
const isRoomManager = (roomId, userId) => !!db.prepare('SELECT 1 FROM room_managers WHERE room_id=? AND user_id=?').get(roomId, userId);
const roomManagers = roomId => db.prepare('SELECT u.id, u.username FROM room_managers m JOIN users u ON u.id=m.user_id WHERE m.room_id=? ORDER BY u.username').all(roomId);
function canManageRoom(user, room) {
  if (!room || !user) return false;
  if (room.slug === DUO_ROOM && isDuo(user)) return true; // 💎 « theparadise » : géré par le créateur et DJbmwDJ76
  if (room.owner_id) return room.owner_id === user.id || isStaff(user) || isRoomManager(room.id, user.id);
  return isAdminRole(user);
}
// Supprimer le salon et choisir les co-gérants : propriétaire ou équipe seulement
// Peut sanctionner dans ce salon : l'équipe du site, le propriétaire et ses co-gérants, les modérateurs du salon
function canModRoom(user, room) {
  if (!room || !user) return false;
  return isStaff(user) || canManageRoom(user, room) || isRoomMod(room.id, user.id);
}
function canOwnRoom(user, room) {
  if (!room || !user) return false;
  return room.owner_id ? room.owner_id === user.id || isStaff(user) : isAdminRole(user);
}
function slugify(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
}
const roomsChanged = () => io.emit('rooms_changed');

app.get('/api/rooms', auth, (req, res) => {
  const rooms = db.prepare('SELECT * FROM rooms ORDER BY owner_id IS NOT NULL, sort, id').all();
  // Les salons fermés ne sont visibles que par les personnes qui peuvent y entrer
  // Pas encore validé : on ne voit que la douane
  const pending = !isVerified(req.user);
  if (isTrolled(req.user)) { const tr = rooms.filter(r => r.slug === TROLL_SLUG); return res.json({ rooms: tr.map(roomOut), canCreate: false, canCreateTemp: false, customs: {}, tempMinutes: 5, maxUserRooms: 0, voiceEnabled: false, patchLast: patchLast(req.user), trolled: true }); }
  const visible = rooms.filter(r => r.slug === TROLL_SLUG ? isStaff(req.user) : (r.slug === 'douane' ? customsOn() || mediaVerifyOn() || isStaff(req.user) : (!pending || canVisit(req.user, r)) && (!r.is_private || !roomAccess(req.user, r))));
  const s = getSettings();
  res.json({
    rooms: visible.map(roomOut),
    canCreate: s.userRoomsEnabled === '1' && !req.user.is_guest && isVerified(req.user),
    canCreateTemp: s.tempRoomsEnabled === '1' && isVerified(req.user),
    customs: { enabled: s.customsEnabled === '1', open: s.customsOpen === '1', media: s.mediaVerify === '1', dayVisit: dayVisitOpen() },
    tempMinutes: parseInt(s.tempRoomMinutes, 10) || 5,
    maxUserRooms: parseInt(s.maxUserRooms, 10) || 0,
    voiceEnabled: s.voiceEnabled === '1',
    patchLast: patchLast(req.user),
  });
});

app.post('/api/rooms', auth, (req, res) => {
  const s = getSettings();
  if (req.body.temporary) return createTempRoom(req, res);
  if (s.userRoomsEnabled !== '1') return res.status(403).json({ error: 'La création de salons est désactivée' });
  if (!isVerified(req.user)) return res.status(403).json({ error: NOT_VERIFIED });
  if (req.user.is_guest) return res.status(403).json({ error: 'Inscris-toi pour créer ton propre salon' });
  const max = parseInt(s.maxUserRooms, 10) || 0;
  const mine = db.prepare('SELECT COUNT(*) c FROM rooms WHERE owner_id=? AND temporary=0').get(req.user.id).c;
  if (!isStaff(req.user) && mine >= max) return res.status(400).json({ error: `Tu peux avoir ${max} salon(s) maximum` });
  if (tooMany('room:' + req.user.id, 5, 3600 * 1000)) return res.status(429).json({ error: 'Trop de salons créés, réessaie plus tard' });
  const name = clean(req.body.name, 30);
  if (name.length < 3) return res.status(400).json({ error: 'Nom du salon : 3 caractères minimum' });
  const slug = 'u-' + (slugify(name) || 'salon') + '-' + crypto.randomBytes(2).toString('hex');
  const info = db.prepare(`INSERT INTO rooms (slug,name,description,icon,sort,members_only,owner_id,is_private,created_at)
    VALUES (?,?,?,?,100,0,?,?,?)`).run(slug, name, clean(req.body.description, 120), clean(req.body.icon, 4) || '🏠', req.user.id, req.body.isPrivate ? 1 : 0, now());
  log(req.user, 'room_create', name + ' (salon membre)');
  track(req.user.id, 'room_create');
  roomsChanged();
  res.json({ room: roomOut(getRoom(info.lastInsertRowid)) });
});

// ---------- Salons temporaires ----------
// Créés par n'importe qui (même un invité), à son pseudo ou avec un nom au choix,
// ils se ferment tout seuls quand ils restent vides quelques minutes.
const tempRoomDelay = () => (parseInt(getSettings().tempRoomMinutes, 10) || 5) * 60 * 1000;
function createTempRoom(req, res) {
  const s = getSettings();
  if (!isVerified(req.user)) return res.status(403).json({ error: NOT_VERIFIED });
  if (s.tempRoomsEnabled !== '1') return res.status(403).json({ error: 'Les salons temporaires sont désactivés' });
  const existing = db.prepare('SELECT * FROM rooms WHERE owner_id=? AND temporary=1').get(req.user.id);
  if (existing && !isStaff(req.user)) return res.status(400).json({ error: `Tu as déjà un salon temporaire ouvert : « ${existing.name} »`, room: roomOut(existing) });
  if (tooMany('troom:' + req.user.id, 8, 3600 * 1000)) return res.status(429).json({ error: 'Trop de salons créés, réessaie plus tard' });
  const name = req.body.usePseudo ? `Salon de ${req.user.username}` : filterWords(clean(req.body.name, 30));
  if (name.length < 3) return res.status(400).json({ error: 'Nom du salon : 3 caractères minimum' });
  const slug = 't-' + (slugify(name) || 'salon') + '-' + crypto.randomBytes(2).toString('hex');
  const info = db.prepare(`INSERT INTO rooms (slug,name,description,icon,sort,members_only,owner_id,is_private,created_at,temporary,empty_since)
    VALUES (?,?,?,?,200,0,?,?,?,1,?)`).run(slug, name, clean(req.body.description, 120), clean(req.body.icon, 4) || '⏳', req.user.id, req.body.isPrivate ? 1 : 0, now(), now());
  log(req.user, 'room_create', `${name} (salon temporaire)`);
  track(req.user.id, 'temp_room');
  roomsChanged();
  res.json({ room: roomOut(getRoom(info.lastInsertRowid)) });
}
// Surveille les salons temporaires : vides trop longtemps → fermés
setInterval(() => {
  const delay = tempRoomDelay();
  let changed = false;
  for (const r of db.prepare('SELECT * FROM rooms WHERE temporary=1').all()) {
    const inside = io.sockets.adapter.rooms.get('room:' + r.slug)?.size || 0;
    if (inside > 0) {
      if (r.empty_since) { db.prepare('UPDATE rooms SET empty_since=NULL WHERE id=?').run(r.id); changed = true; }
    } else if (!r.empty_since) {
      db.prepare('UPDATE rooms SET empty_since=? WHERE id=?').run(now(), r.id); changed = true;
    } else if (now() - r.empty_since >= delay) {
      deleteRoom(r, null);
      changed = false;
    }
  }
  if (changed) roomsChanged();
}, 15000).unref();
// Au démarrage, les salons temporaires repartent avec un délai neuf
db.prepare('UPDATE rooms SET empty_since=? WHERE temporary=1').run(now());

app.patch('/api/rooms/:id', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!canManageRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne gères pas ce salon' });
  const b = req.body;
  const name = b.name !== undefined ? clean(b.name, 30) : room.name;
  if (name.length < 2) return res.status(400).json({ error: 'Nom trop court' });
  let stationId = room.station_id;
  if (b.stationId !== undefined) stationId = b.stationId ? (getStation(b.stationId) ? parseInt(b.stationId, 10) : room.station_id) : null;
  if (b.backgroundPreset !== undefined) {
    const key = String(b.backgroundPreset);
    if (key && !BG_PRESETS.includes(key)) return res.status(400).json({ error: 'Fond animé inconnu' });
    removeUpload(room.background);
    db.prepare('UPDATE rooms SET background=? WHERE id=?').run(key ? 'preset:' + key : '', room.id);
    if (key) log(req.user, 'room_background', `Fond animé « ${key} » pour le salon ${room.name}`);
  }
  db.prepare('UPDATE rooms SET name=?,description=?,icon=?,is_private=?,station_id=?,voice_enabled=? WHERE id=?').run(
    name,
    b.description !== undefined ? clean(b.description, 120) : room.description,
    b.icon !== undefined ? (clean(b.icon, 4) || '🏠') : room.icon,
    b.isPrivate !== undefined ? (b.isPrivate ? 1 : 0) : room.is_private,
    stationId,
    b.voiceEnabled !== undefined ? (b.voiceEnabled ? 1 : 0) : room.voice_enabled,
    room.id);
  if (b.adult !== undefined) db.prepare('UPDATE rooms SET adult=? WHERE id=?').run(b.adult ? 1 : 0, room.id); // 🔞 salon -18 (e-mail vérifié obligatoire)
  const updated = getRoom(room.id);
  if (!!updated.is_private !== !!room.is_private) log(req.user, 'room_private', `Salon ${updated.name} ${updated.is_private ? 'fermé (sur invitation)' : 'ouvert à tous'}`);
  // Salon passé en "fermé" : on fait sortir les personnes non invitées
  if (updated.is_private && !room.is_private) {
    for (const [uid2, e] of online) if (roomAccess(e.user, updated)) ejectFromRoom(uid2, updated.slug, 'Le salon a été fermé par son propriétaire');
  }
  if (!updated.voice_enabled) for (const p of voiceList(updated.slug)) leaveVoiceBySocket(p.socketId, 'Le vocal a été désactivé dans ce salon');
  if (updated.station_id !== room.station_id) io.to('room:' + updated.slug).emit('room_radio', { slug: updated.slug, station: stationOut(getStation(updated.station_id)), by: req.user.username });
  roomsChanged();
  res.json({ room: roomOut(updated) });
});

app.delete('/api/rooms/:id', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!room || !room.owner_id) return res.status(400).json({ error: 'Seuls les salons de membres se suppriment ici' });
  if (!canOwnRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne gères pas ce salon' });
  deleteRoom(room, req.user);
  res.json({ ok: true });
});

app.get('/api/rooms/:id/members', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!canManageRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne gères pas ce salon' });
  const members = db.prepare('SELECT u.* FROM room_members m JOIN users u ON u.id=m.user_id WHERE m.room_id=? ORDER BY u.username').all(room.id);
  const bans = db.prepare('SELECT u.* FROM room_bans b JOIN users u ON u.id=b.user_id WHERE b.room_id=? ORDER BY u.username').all(room.id);
  res.json({ members: members.map(publicUser), bans: bans.map(publicUser) });
});

app.post('/api/rooms/:id/members', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!canManageRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne gères pas ce salon' });
  const target = req.body.userId ? getUser(req.body.userId) : getUserByName(clean(req.body.username, 20));
  if (!target) return res.status(404).json({ error: 'Pseudo introuvable' });
  if (target.id === room.owner_id) return res.status(400).json({ error: 'C\'est le propriétaire du salon' });
  const count = db.prepare('SELECT COUNT(*) c FROM room_members WHERE room_id=?').get(room.id).c;
  if (count >= 200) return res.status(400).json({ error: 'Liste d\'invités pleine (200 maximum)' });
  db.prepare('INSERT OR IGNORE INTO room_members (room_id,user_id) VALUES (?,?)').run(room.id, target.id);
  db.prepare('DELETE FROM room_bans WHERE room_id=? AND user_id=?').run(room.id, target.id);
  emitToUser(target.id, 'room_invite', { room: roomOut(room), by: req.user.username });
  log(req.user, 'room_invite', `${target.username} invité dans le salon ${room.name}`);
  notify(target.id, { type: 'room_invite', icon: '🎟️', title: `Invitation dans « ${room.name} »`, text: `${req.user.username} t'a invité dans son salon.`, data: { slug: room.slug } });
  roomsChanged();
  res.json({ user: publicUser(target) });
});

app.delete('/api/rooms/:id/members/:userId', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!canManageRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne gères pas ce salon' });
  const uid2 = parseInt(req.params.userId, 10);
  db.prepare('DELETE FROM room_members WHERE room_id=? AND user_id=?').run(room.id, uid2);
  const target = getUser(uid2);
  if (room.is_private && target && roomAccess(target, room)) ejectFromRoom(uid2, room.slug, 'Tu as été retiré de ce salon fermé');
  roomsChanged();
  res.json({ ok: true });
});

// Exclure quelqu'un d'un salon (et l'empêcher de revenir)
app.post('/api/rooms/:id/kick/:userId', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!canManageRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne gères pas ce salon' });
  const target = getUser(req.params.userId);
  if (!target || target.id === req.user.id || target.id === room.owner_id) return res.status(400).json({ error: 'Impossible d\'exclure cette personne' });
  if (isRoomManager(room.id, target.id) && !canOwnRoom(req.user, room)) return res.status(403).json({ error: 'Seul le propriétaire peut exclure un co-gérant' });
  if (rank(target) >= rank(req.user) && !isSuper(req.user)) return res.status(403).json({ error: 'Impossible d\'exclure un membre de l\'équipe' });
  db.prepare('DELETE FROM room_members WHERE room_id=? AND user_id=?').run(room.id, target.id);
  db.prepare('INSERT OR IGNORE INTO room_bans (room_id,user_id) VALUES (?,?)').run(room.id, target.id);
  const reason = clean(req.body.reason, 200);
  const byName = displayName(req.user);
  log(req.user, 'room_kick', `${target.username} exclu du salon ${room.name}${reason ? ' : ' + reason : ''}`);
  notify(target.id, { type: 'room_kick', icon: '🚪', title: `Tu as été exclu du salon « ${room.name} »`, text: `Par ${byName}. ${reasonText(reason)} Tu ne peux plus y revenir sauf s'il te réinvite.`, important: true });
  ejectFromRoom(target.id, room.slug, `Tu as été exclu du salon ${room.name}`);
  io.to('room:' + room.slug).emit('system', { room: room.slug, text: `${target.username} a été exclu du salon par ${byName}` });
  roomsChanged();
  res.json({ ok: true });
});
app.delete('/api/rooms/:id/bans/:userId', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!canModRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne gères pas ce salon' });
  const t = getUser(req.params.userId);
  db.prepare('DELETE FROM room_bans WHERE room_id=? AND user_id=?').run(room.id, req.params.userId);
  if (t) {
    log(req.user, 'room_unban', `${t.username} débanni du salon ${room.name}`);
    notify(t.id, { type: 'room_unban', icon: '✅', title: `Tu peux revenir dans « ${room.name} »`, text: `${displayName(req.user)} a levé ta sanction.`, data: { slug: room.slug } });
  }
  roomsChanged();
  res.json({ ok: true });
});

// ---------- Modération des salons (modo simple) ----------
// Liste des personnes sanctionnées dans le salon
app.get('/api/rooms/:id/bans', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!canModRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne modères pas ce salon' });
  const rows = db.prepare('SELECT b.*, u.username, u.color, u.avatar FROM room_bans b JOIN users u ON u.id=b.user_id WHERE b.room_id=? ORDER BY b.created_at DESC').all(room.id)
    .filter(b => !(b.until && b.until <= now()));
  res.json({ bans: rows.map(b => ({ userId: b.user_id, username: b.username, color: b.color, avatar: b.avatar, kind: b.kind, until: b.until, reason: b.reason, by: b.by_name, at: b.created_at })) });
});
// Expulsion 1 h · exclusion 5 h avec motif · bannissement à vie
app.post('/api/rooms/:id/sanction', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!canModRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne modères pas ce salon' });
  const kind = String(req.body.kind || '');
  const S = ROOM_SANCTIONS[kind];
  if (!S) return res.status(400).json({ error: 'Sanction inconnue' });
  const target = getUser(parseInt(req.body.userId, 10));
  if (!target || target.id === req.user.id) return res.status(400).json({ error: 'Impossible de sanctionner cette personne' });
  if (target.id === room.owner_id) return res.status(403).json({ error: 'C\'est le propriétaire du salon' });
  if (isStaff(target) && !isSuper(req.user)) return res.status(403).json({ error: 'Impossible de sanctionner un membre de l\'équipe du site' });
  const iAmManager = isStaff(req.user) || canManageRoom(req.user, room);
  if (!iAmManager && (isRoomMod(room.id, target.id) || isRoomManager(room.id, target.id))) return res.status(403).json({ error: 'Un modérateur ne peut pas sanctionner un autre modérateur du salon' });
  const reason = clean(req.body.reason, 200);
  if (S.reason && reason.length < 3) return res.status(400).json({ error: 'Indique le motif de l\'exclusion' });
  const until = S.minutes ? now() + S.minutes * 60000 : 0;
  const by = displayName(req.user);
  db.prepare('DELETE FROM room_members WHERE room_id=? AND user_id=?').run(room.id, target.id);
  db.prepare('INSERT OR REPLACE INTO room_bans (room_id, user_id, until, reason, kind, by_name, created_at) VALUES (?,?,?,?,?,?,?)').run(room.id, target.id, until, reason, kind, by, now());
  const dur = S.minutes ? (S.minutes >= 60 ? S.minutes / 60 + ' h' : S.minutes + ' min') : 'à vie';
  log(req.user, 'room_kick', `${target.username} ${S.label}${S.minutes ? ' ' + dur : ''} du salon ${room.name}${reason ? ' : ' + reason : ''}`);
  notify(target.id, { type: 'room_kick', icon: S.icon, title: `Tu as été ${S.label}${S.minutes ? ' ' + dur : ''} du salon « ${room.name} »`, text: `Par ${by}. ${reasonText(reason)}${until ? ' Tu pourras revenir à ' + new Date(until).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }) + '.' : ''}`, important: true });
  ejectFromRoom(target.id, room.slug, `Tu as été ${S.label}${S.minutes ? ' ' + dur : ''} du salon ${room.name}${reason ? ' : ' + reason : ''}`);
  io.to('room:' + room.slug).emit('system', { room: room.slug, text: `${S.icon} ${target.username} a été ${S.label}${S.minutes ? ' ' + dur : ''} du salon par ${by}${reason ? ' (' + reason + ')' : ''}` });
  roomsChanged();
  res.json({ ok: true });
});
// Nommer / retirer les modérateurs du salon (4 maximum)
app.post('/api/rooms/:id/mods', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!room) return res.status(404).json({ error: 'Salon introuvable' });
  if (!canOwnRoom(req.user, room)) return res.status(403).json({ error: room.owner_id ? 'Seul le propriétaire du salon peut nommer ses modérateurs' : 'Seuls les admins nomment les modérateurs des salons officiels' });
  const target = req.body.userId ? getUser(req.body.userId) : getUserByName(clean(req.body.username, 20));
  if (!target) return res.status(404).json({ error: 'Pseudo introuvable' });
  if (target.is_guest) return res.status(400).json({ error: 'Un invité ne peut pas être modérateur (il doit s\'inscrire)' });
  if (target.id === room.owner_id) return res.status(400).json({ error: 'C\'est le propriétaire du salon' });
  if (!isRoomMod(room.id, target.id) && roomModsOf(room.id).length >= ROOM_MODS_MAX) return res.status(400).json({ error: `${ROOM_MODS_MAX} modérateurs maximum par salon` });
  db.prepare('INSERT OR IGNORE INTO room_mods (room_id, user_id, created_at) VALUES (?,?,?)').run(room.id, target.id, now());
  db.prepare('DELETE FROM room_bans WHERE room_id=? AND user_id=?').run(room.id, target.id);
  log(req.user, 'room_edit', `${target.username} nommé modérateur du salon ${room.name}`);
  notify(target.id, { type: 'role', icon: '🤍', title: `Tu es modérateur du salon « ${room.name} »`, text: 'Clic droit (ou appui long) sur un pseudo dans ce salon : expulsion 1 h, exclusion 5 h avec motif, bannissement à vie, débannissement.', data: { slug: room.slug } });
  roomsChanged();
  res.json({ mods: roomModsOf(room.id) });
});
app.delete('/api/rooms/:id/mods/:userId', auth, (req, res) => {
  const room = getRoom(req.params.id);
  const uid2 = parseInt(req.params.userId, 10);
  if (!room) return res.status(404).json({ error: 'Salon introuvable' });
  if (!canOwnRoom(req.user, room) && req.user.id !== uid2) return res.status(403).json({ error: 'Action non autorisée' });
  const was = isRoomMod(room.id, uid2);
  db.prepare('DELETE FROM room_mods WHERE room_id=? AND user_id=?').run(room.id, uid2);
  if (was && req.user.id !== uid2) notify(uid2, { type: 'role', icon: '🤍', title: `Tu n'es plus modérateur du salon « ${room.name} »`, text: `Retiré par ${req.user.username}.`, data: { slug: room.slug } });
  roomsChanged();
  res.json({ mods: roomModsOf(room.id) });
});

// Fond d'écran d'un salon (propriétaire ou équipe)
const BG_PRESETS = ['aurore', 'etoiles', 'galaxie', 'vagues', 'bulles', 'pluie', 'coucher', 'feu'];
// GIF animé ou vidéo (MP4 / WebM) envoyé tel quel, sans conversion
const VIDEO_TYPES = [
  { ext: 'mp4', test: b => b.slice(4, 8).toString('ascii') === 'ftyp' },
  { ext: 'webm', test: b => b.slice(0, 4).toString('hex') === '1a45dfa3' },
];
app.post('/api/rooms/:id/background/file', auth, express.raw({ type: () => true, limit: '12mb' }), (req, res) => {
  const room = getRoom(req.params.id);
  if (!canManageRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne gères pas ce salon' });
  if (tooMany('upload:' + req.user.id, 30, 3600 * 1000)) return res.status(429).json({ error: 'Trop d\'envois, réessaie plus tard' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length < 100) return res.status(400).json({ error: 'Fichier vide' });
  const img = IMAGE_TYPES.find(t => t.test(buf));
  const vid = !img && VIDEO_TYPES.find(t => t.test(buf));
  if (!img && !vid) return res.status(400).json({ error: 'Formats acceptés : GIF, JPG, PNG, WEBP, MP4 ou WebM' });
  if (img && buf.length > 6 * 1024 * 1024) return res.status(400).json({ error: 'Image trop lourde (6 Mo maximum)' });
  const name = `room-${room.id}-${crypto.randomBytes(6).toString('hex')}.${(img || vid).ext}`;
  fs.writeFileSync(path.join(uploadDir, name), buf);
  removeUpload(room.background);
  db.prepare('UPDATE rooms SET background=? WHERE id=?').run('/uploads/' + name, room.id);
  log(req.user, 'room_background', `Nouveau fond ${vid ? 'vidéo' : img.ext === 'gif' ? 'animé (GIF)' : 'd\'écran'} pour le salon ${room.name}`, { data: { image: img ? '/uploads/' + name : '' } });
  roomsChanged();
  res.json({ room: roomOut(getRoom(room.id)) });
});
app.post('/api/rooms/:id/background', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!canManageRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne gères pas ce salon' });
  if (tooMany('upload:' + req.user.id, 30, 3600 * 1000)) return res.status(429).json({ error: 'Trop d\'envois, réessaie plus tard' });
  const saved = saveImage(req.body.data, `room-${room.id}`);
  if (saved.error) return res.status(400).json({ error: saved.error });
  removeUpload(room.background);
  db.prepare('UPDATE rooms SET background=? WHERE id=?').run(saved.url, room.id);
  log(req.user, 'room_background', `Nouveau fond d'écran pour le salon ${room.name}`, { data: { image: saved.url } });
  roomsChanged();
  res.json({ room: roomOut(getRoom(room.id)) });
});
app.delete('/api/rooms/:id/background', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!canManageRoom(req.user, room)) return res.status(403).json({ error: 'Tu ne gères pas ce salon' });
  removeUpload(room.background);
  db.prepare("UPDATE rooms SET background='' WHERE id=?").run(room.id);
  roomsChanged();
  res.json({ room: roomOut(getRoom(room.id)) });
});

app.post('/api/rooms/:id/managers', auth, (req, res) => {
  const room = getRoom(req.params.id);
  if (!room || !room.owner_id) return res.status(400).json({ error: 'Les co-gérants existent seulement pour les salons de membres' });
  if (!canOwnRoom(req.user, room)) return res.status(403).json({ error: 'Seul le propriétaire du salon peut nommer des co-gérants' });
  const target = req.body.userId ? getUser(req.body.userId) : getUserByName(clean(req.body.username, 20));
  if (!target) return res.status(404).json({ error: 'Pseudo introuvable' });
  if (target.id === room.owner_id) return res.status(400).json({ error: 'C\'est déjà le propriétaire' });
  if (target.is_guest) return res.status(400).json({ error: 'Un invité ne peut pas être co-gérant (il doit s\'inscrire)' });
  if (roomManagers(room.id).length >= 10) return res.status(400).json({ error: '10 co-gérants maximum' });
  db.prepare('INSERT OR IGNORE INTO room_managers (room_id,user_id) VALUES (?,?)').run(room.id, target.id);
  db.prepare('INSERT OR IGNORE INTO room_members (room_id,user_id) VALUES (?,?)').run(room.id, target.id);
  db.prepare('DELETE FROM room_bans WHERE room_id=? AND user_id=?').run(room.id, target.id);
  log(req.user, 'room_edit', `${target.username} nommé co-gérant du salon ${room.name}`);
  notify(target.id, { type: 'room_invite', icon: '👑', title: `Tu es co-gérant de « ${room.name} »`, text: `${req.user.username} t'a confié la gestion de son salon : tu peux le modifier avec le bouton ⚙️.`, data: { slug: room.slug } });
  roomsChanged();
  res.json({ managers: roomManagers(room.id) });
});
app.delete('/api/rooms/:id/managers/:userId', auth, (req, res) => {
  const room = getRoom(req.params.id);
  const uid2 = parseInt(req.params.userId, 10);
  // Le propriétaire retire qui il veut ; un co-gérant peut se retirer lui-même
  if (!canOwnRoom(req.user, room) && req.user.id !== uid2) return res.status(403).json({ error: 'Seul le propriétaire du salon peut retirer un co-gérant' });
  db.prepare('DELETE FROM room_managers WHERE room_id=? AND user_id=?').run(room.id, uid2);
  roomsChanged();
  res.json({ managers: roomManagers(room.id) });
});

function deleteRoom(room, actor) {
  removeUpload(room.background);
  for (const p of voiceList(room.slug)) leaveVoiceBySocket(p.socketId, 'Le salon a été supprimé');
  db.prepare('DELETE FROM rooms WHERE id=?').run(room.id);
  for (const e of online.values()) if (e.room === room.slug) e.room = null;
  log(actor, 'room_delete', room.name);
  io.to('room:' + room.slug).emit('room_deleted', { slug: room.slug });
  io.in('room:' + room.slug).socketsLeave('room:' + room.slug);
  roomsChanged();
  schedulePresence();
}

// ---------- Radios & vocal ----------
// Les radios en panne sont masquées pour les utilisateurs
app.get('/api/stations', auth, (req, res) => {
  res.json({ stations: db.prepare("SELECT * FROM stations WHERE status<>'broken' ORDER BY sort, id").all().map(stationOut) });
});

// ---------- Vérification automatique des radios ----------
// Teste un flux : il doit répondre et envoyer de l'audio lisible par un navigateur
async function testStream(url) {
  if (!/^https:\/\//i.test(url)) return { ok: false, note: 'Lien non sécurisé (http) : bloqué par les navigateurs sur un site en https' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (radio-check)', 'Icy-MetaData': '0' } });
    const type = (r.headers.get('content-type') || '').toLowerCase();
    if (!r.ok) return { ok: false, note: `Le serveur répond ${r.status}` };
    if (/mpegurl|m3u|pls|text\/html/.test(type)) return { ok: false, note: `Format non lisible directement (${type || 'inconnu'})` };
    const reader = r.body.getReader();
    let got = 0;
    while (got < 4096) { const { value, done } = await reader.read(); if (done) break; got += value.length; }
    ctrl.abort();
    if (got < 1024) return { ok: false, note: 'Aucun son reçu' };
    return { ok: true, note: type || 'audio' };
  } catch (e) {
    return { ok: false, note: e.name === 'AbortError' ? 'Pas de réponse (délai dépassé)' : 'Injoignable : ' + (e.cause?.code || e.message) };
  } finally { clearTimeout(timer); }
}
// Cherche un lien de remplacement sur l'annuaire libre radio-browser.info
async function findReplacement(name) {
  const norm = x => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  const target = norm(name);
  for (const host of ['de1.api.radio-browser.info', 'nl1.api.radio-browser.info', 'at1.api.radio-browser.info']) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch(`https://${host}/json/stations/search?name=${encodeURIComponent(name)}&countrycode=FR&hidebroken=true&order=clickcount&reverse=true&limit=15`,
        { signal: ctrl.signal, headers: { 'User-Agent': 'ParadisChat/1.0' } });
      clearTimeout(t);
      if (!r.ok) continue;
      const list = await r.json();
      const candidates = list.filter(x => norm(x.name).startsWith(target) || norm(x.name) === target)
        .map(x => x.url_resolved || x.url).filter(u => /^https:\/\//i.test(u));
      for (const url of [...new Set(candidates)].slice(0, 6)) {
        const t2 = await testStream(url);
        if (t2.ok) return url;
      }
      return null;
    } catch (e) { /* on essaie le serveur suivant */ }
  }
  return null;
}
let checking = false;
async function checkStations({ repair = true, actor = null, ids = null } = {}) {
  if (checking) return { busy: true };
  checking = true;
  const report = { ok: 0, repaired: [], broken: [] };
  try {
    const list = db.prepare('SELECT * FROM stations ORDER BY sort, id').all().filter(st => !ids || ids.includes(st.id));
    for (const st of list) {
      let res = await testStream(st.url);
      let url = st.url;
      if (!res.ok && repair) {
        const alt = await findReplacement(st.name);
        if (alt && alt !== st.url) { url = alt; res = { ok: true, note: 'Lien réparé automatiquement' }; report.repaired.push(st.name); }
      }
      if (res.ok && url === st.url) report.ok++;
      if (!res.ok) report.broken.push(st.name);
      db.prepare('UPDATE stations SET url=?, status=?, checked_at=?, check_note=? WHERE id=?').run(url, res.ok ? 'ok' : 'broken', now(), res.note, st.id);
    }
    db.prepare("UPDATE rooms SET station_id=NULL WHERE station_id IN (SELECT id FROM stations WHERE status='broken')").run();
    log(actor, 'stations_check', `${report.ok} OK, ${report.repaired.length} réparée(s), ${report.broken.length} en panne (masquée(s))`);
    io.emit('stations_changed');
    roomsChanged();
  } finally { checking = false; }
  return report;
}
// Vérification au démarrage puis toutes les 6 heures (désactivable avec RADIO_CHECK=0)
if (process.env.RADIO_CHECK !== '0') {
  setTimeout(() => checkStations().catch(() => {}), 15000).unref();
  setInterval(() => checkStations().catch(() => {}), 6 * 3600 * 1000).unref();
}
// Serveurs pour la connexion du vocal et des appels.
// STUN suffit quand les deux réseaux sont « ouverts » ; sinon (4G, box, entreprise) il faut un relais TURN :
//  - TURN_URL / TURN_USER / TURN_PASS : ton propre serveur (installé automatiquement sur un VPS IONOS)
//  - CF_TURN_KEY_ID / CF_TURN_API_TOKEN : TURN de Cloudflare (gratuit jusqu'à un gros volume)
//  - METERED_DOMAIN / METERED_API_KEY : TURN de Metered (offre gratuite)
// Lecture tolérante des réglages : espaces, minuscules, tirets ou guillemets autour ne gênent pas
const envKey = k => String(k).trim().toUpperCase().replace(/[\s-]+/g, '_');
function envGet(name) {
  if (process.env[name]) return envText(process.env[name]);
  for (const [k, v] of Object.entries(process.env)) if (envKey(k) === name && v) return envText(v);
  return '';
}
const turnEnv = () => ({
  url: envGet('TURN_URL'), user: envGet('TURN_USER'), pass: envGet('TURN_PASS'),
  cfId: envGet('CF_TURN_KEY_ID'), cfToken: envGet('CF_TURN_API_TOKEN'),
  mDomain: envGet('METERED_DOMAIN'), mKey: envGet('METERED_API_KEY'),
});
let turnCache = { at: 0, servers: [] };
let turnCheck = { at: 0, ok: null, error: '' }; // dernier essai auprès du relais (pour le diagnostic admin)
async function remoteTurn(force = false) {
  if (!force && now() - turnCache.at < 3600 * 1000) return turnCache.servers;
  const t = turnEnv();
  let servers = [], error = '';
  try {
    if (t.cfId && t.cfToken) {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(t.cfId)}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: 'Bearer ' + t.cfToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 86400 }), signal: AbortSignal.timeout(6000) });
      if (!r.ok) error = `Cloudflare refuse les codes (erreur ${r.status}) : vérifie le Turn Token ID et l'API Token`;
      const d = await r.json().catch(() => ({}));
      servers = Array.isArray(d.iceServers) ? d.iceServers : d.iceServers ? [d.iceServers] : [];
    } else if (t.mDomain && t.mKey) {
      const r = await fetch(`https://${t.mDomain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(t.mKey)}`, { signal: AbortSignal.timeout(6000) });
      if (!r.ok) error = `Metered refuse la clé (erreur ${r.status})`;
      const d = await r.json().catch(() => ({}));
      servers = Array.isArray(d) ? d : [];
    } else return [];
    if (!servers.length && !error) error = 'Réponse vide du relais';
  } catch (e) { error = 'Relais injoignable : ' + e.message; }
  if (error) console.log('TURN :', error);
  turnCheck = { at: now(), ok: servers.length > 0, error };
  if (servers.length) turnCache = { at: now(), servers };
  return servers;
}
const turnConfigured = () => { const t = turnEnv(); return !!(t.url || (t.cfId && t.cfToken) || (t.mDomain && t.mKey)); };
if (!turnConfigured()) console.log('⚠️  Aucun serveur relais TURN : le vocal et les appels risquent de ne pas marcher entre certains réseaux (4G, box). Voir le README.');
else setTimeout(() => remoteTurn(true).catch(() => {}), 3000).unref();
// Diagnostic pour l'admin : ce que le site voit vraiment (jamais la valeur des codes secrets)
function diagnostics() {
  const t = turnEnv();
  return {
    version: (process.env.RENDER_GIT_COMMIT || '').slice(0, 7) || 'local',
    dataDir, adminPassword: !!PANEL_HASH, mail: { brevo: !!process.env.BREVO_API_KEY, resend: !!process.env.RESEND_API_KEY, from: !!process.env.MAIL_FROM, emailjs: !!(process.env.EMAILJS_SERVICE_ID && process.env.EMAILJS_TEMPLATE_ID && process.env.EMAILJS_PUBLIC_KEY && process.env.EMAILJS_PRIVATE_KEY) },
    turn: { configured: turnConfigured(), provider: t.cfId || t.cfToken ? 'Cloudflare' : t.mDomain || t.mKey ? 'Metered' : t.url ? 'Serveur TURN' : '',
      cfKeyId: !!t.cfId, cfToken: !!t.cfToken, mDomain: !!t.mDomain, mKey: !!t.mKey, url: !!t.url, ...turnCheck },
    // Noms de réglages qui ressemblent à ceux attendus mais ne sont pas exactement pareils (fautes de frappe)
    oddNames: Object.keys(process.env).filter(k => /TURN|ADMIN|DATA|METERED/i.test(k) && envKey(k) !== k).map(k => JSON.stringify(k)),
  };
}
app.get('/api/ice', auth, async (req, res) => {
  const iceServers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const t = turnEnv();
  if (t.url) iceServers.push({ urls: t.url.split(','), username: t.user, credential: t.pass });
  iceServers.push(...await remoteTurn());
  res.json({ iceServers, relay: iceServers.length > 1 });
});

// 💤 Les membres venus ces dernières 24 h mais déconnectés (affichés grisés dans la liste)
app.get('/api/users/recent', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM users WHERE is_guest=0 AND banned=0 AND last_seen>? ORDER BY last_seen DESC LIMIT 60').all(now() - 86400000);
  res.json({ users: rows.filter(u => !online.has(u.id) && u.id !== req.user.id).slice(0, 30).map(u => ({ ...publicUser(u), lastSeen: u.last_seen })) });
});
app.get('/api/users/:id', auth, (req, res) => {
  const u = getUser(req.params.id);
  if (!u) return res.status(404).json({ error: 'Utilisateur introuvable' });
  res.json({ user: publicUser(u), online: visibleOnline(u.id, req.user), blocked: isBlocked(req.user.id, u.id), friend: friendStatus(req.user.id, u.id), progress: Progress.publicOf(u.id), pet: Pets.get(u.id), gallery: galleryOf(u.id, false) });
});
// 🖼️ La galerie photos du profil (6 photos au maximum, chacune vérifiée par le staff avant d'être visible)
const PROFILE_FX = ['stars', 'hearts', 'aurora', 'bubbles', 'fire', 'snow', 'matrix', 'confetti'];
const GALLERY_MAX = 6;
const galleryOf = (uid, mine) => db.prepare(`SELECT id, url, ok FROM gallery WHERE user_id=? ${mine ? '' : 'AND ok=1'} ORDER BY id`).all(uid).map(g => ({ id: g.id, url: g.url, ok: !!g.ok }));
app.get('/api/me/gallery', auth, (req, res) => res.json({ gallery: galleryOf(req.user.id, true), max: GALLERY_MAX }));
app.post('/api/me/gallery', auth, (req, res) => {
  if (req.user.is_guest) return res.status(403).json({ error: 'Inscris-toi pour avoir une galerie photos' });
  if (db.prepare('SELECT COUNT(*) n FROM gallery WHERE user_id=?').get(req.user.id).n >= GALLERY_MAX) return res.status(400).json({ error: `${GALLERY_MAX} photos au maximum : retire une photo avant d'en ajouter une` });
  if (tooMany('gallery:' + req.user.id, 20, 3600 * 1000)) return res.status(429).json({ error: 'Trop d\'envois, réessaie plus tard' });
  const saved = saveImage(req.body.data, `gallery-${req.user.id}`);
  if (saved.error) return res.status(400).json({ error: saved.error });
  const ok = isStaff(req.user) ? 1 : 0;
  db.prepare('INSERT INTO gallery (user_id,url,ok,created_at) VALUES (?,?,?,?)').run(req.user.id, saved.url, ok, now());
  if (!ok) { emitToStaff('staff_alert', { text: `🖼️ ${req.user.username} a ajouté une photo à sa galerie (à vérifier)`, url: '/admin#photos' }); emitToStaff('photos_pending', { count: pendingPhotos() }); }
  res.json({ gallery: galleryOf(req.user.id, true), pending: !ok });
});
app.delete('/api/me/gallery/:gid', auth, (req, res) => {
  const g = db.prepare('SELECT * FROM gallery WHERE id=? AND user_id=?').get(parseInt(req.params.gid, 10), req.user.id);
  if (g) { removeUpload(g.url); db.prepare('DELETE FROM gallery WHERE id=?').run(g.id); }
  res.json({ gallery: galleryOf(req.user.id, true) });
});

// ---------- Émoticônes créées à partir d'une photo ----------
const BUILTIN_EMOTES = new Set(['ptdr', 'love', 'coeur', 'feu', 'cool', 'clin', 'bisou', 'wow', 'triste', 'colere', 'fete', 'dodo', 'couronne', 'etoiles', 'palmier', 'gg', 'mdr', 'bravo', 'coucou']);
const emoteOut = e => { const o = e.owner_id && getUser(e.owner_id); return { id: e.id, code: e.code, url: e.url, owner: o ? o.username : '', ownerId: e.owner_id, status: e.status }; };
app.get('/api/emotes', auth, (req, res) => {
  const all = db.prepare('SELECT * FROM custom_emotes ORDER BY id').all();
  res.json({ emotes: all.filter(e => e.status === 'ok').map(emoteOut), pending: isAdminRole(req.user) ? all.filter(e => e.status === 'pending').map(emoteOut) : all.filter(e => e.status === 'pending' && e.owner_id === req.user.id).map(emoteOut) });
});
app.post('/api/emotes', auth, express.raw({ type: () => true, limit: '3mb' }), (req, res) => {
  const u = req.user;
  if (u.is_guest) return res.status(403).json({ error: 'Inscris-toi pour créer des émoticônes' });
  const code = String(req.query.code || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  if (code.length < 2 || code.length > 15) return res.status(400).json({ error: 'Le nom doit faire de 2 à 15 lettres ou chiffres (sans espace)' });
  if (BUILTIN_EMOTES.has(code) || db.prepare('SELECT 1 FROM custom_emotes WHERE code=?').get(code)) return res.status(409).json({ error: `Le nom :${code}: est déjà pris` });
  if (modScan(code).level) return res.status(400).json({ error: 'Ce nom n\'est pas autorisé' });
  if (tooMany('emote:' + u.id, isAdminRole(u) ? 60 : 5, 3600 * 1000)) return res.status(429).json({ error: 'Trop d\'émoticônes créées, réessaie plus tard' });
  if (!isAdminRole(u) && db.prepare("SELECT COUNT(*) c FROM custom_emotes WHERE owner_id=? AND status='pending'").get(u.id).c >= 5) return res.status(400).json({ error: 'Tu as déjà 5 émoticônes en attente de validation' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length < 50) return res.status(400).json({ error: 'Image vide' });
  const img = IMAGE_TYPES.find(t => t.test(buf));
  if (!img) return res.status(400).json({ error: 'Formats acceptés : PNG, JPG, GIF (animé) ou WEBP' });
  if (buf.length > 2 * 1024 * 1024) return res.status(400).json({ error: 'Image trop lourde (2 Mo maximum)' });
  const name = `emote-${code}-${crypto.randomBytes(5).toString('hex')}.${img.ext}`;
  fs.writeFileSync(path.join(uploadDir, name), buf);
  const ok = isAdminRole(u);
  const info = db.prepare('INSERT INTO custom_emotes (code, url, owner_id, status, created_at) VALUES (?,?,?,?,?)').run(code, '/uploads/' + name, u.id, ok ? 'ok' : 'pending', now());
  log(u, 'emote', `${ok ? 'Émoticône créée' : 'Émoticône proposée'} : :${code}:`, { data: { image: '/uploads/' + name } });
  if (ok) io.emit('emotes_changed');
  else for (const a of db.prepare("SELECT id FROM users WHERE role IN ('admin','superadmin')").all())
    notify(a.id, { type: 'emote', icon: '😊', title: `${u.username} propose l'émoticône :${code}:`, text: 'Ouvre le panneau 😊 → ✨ Paradise pour la valider ou la refuser.', data: { code } });
  res.json({ emote: emoteOut(db.prepare('SELECT * FROM custom_emotes WHERE id=?').get(info.lastInsertRowid)) });
});
app.post('/api/emotes/:id/approve', auth, requireRole('admin'), (req, res) => {
  const e = db.prepare('SELECT * FROM custom_emotes WHERE id=?').get(req.params.id);
  if (!e) return res.status(404).json({ error: 'Émoticône introuvable' });
  db.prepare("UPDATE custom_emotes SET status='ok' WHERE id=?").run(e.id);
  if (e.owner_id) notify(e.owner_id, { type: 'emote', icon: '🎉', title: `Ton émoticône :${e.code}: est validée !`, text: 'Tout le monde peut maintenant l\'utiliser.', data: { code: e.code } });
  log(req.user, 'emote', `Émoticône validée : :${e.code}:`);
  io.emit('emotes_changed');
  res.json({ ok: true });
});
app.delete('/api/emotes/:id', auth, (req, res) => {
  const e = db.prepare('SELECT * FROM custom_emotes WHERE id=?').get(req.params.id);
  if (!e) return res.status(404).json({ error: 'Émoticône introuvable' });
  if (!isAdminRole(req.user) && e.owner_id !== req.user.id) return res.status(403).json({ error: 'Ce n\'est pas ton émoticône' });
  db.prepare('DELETE FROM custom_emotes WHERE id=?').run(e.id);
  removeUpload(e.url);
  if (e.status === 'pending' && e.owner_id && e.owner_id !== req.user.id) notify(e.owner_id, { type: 'emote', icon: '🙅', title: `Ton émoticône :${e.code}: n'a pas été acceptée` });
  log(req.user, 'emote', `Émoticône supprimée : :${e.code}:`);
  io.emit('emotes_changed');
  res.json({ ok: true });
});

// ---------- Traducteur des salons ----------
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'ro', 'tr', 'ar', 'ru', 'uk', 'zh-CN', 'ja', 'ko', 'hi', 'vi', 'id', 'el', 'sv'];
const trCache = new Map();
async function translate(text, to) {
  const key = to + '|' + text;
  if (trCache.has(key)) return trCache.get(key);
  let out = null;
  try {
    const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl=' + encodeURIComponent(to) + '&q=' + encodeURIComponent(text), { signal: AbortSignal.timeout(6000) });
    if (r.ok) { const d = await r.json(); out = { text: (d[0] || []).map(x => x[0]).join(''), from: d[2] || '' }; }
  } catch (e) {}
  if (!out || !out.text) {
    try { // service de secours
      const r = await fetch('https://api.mymemory.translated.net/get?langpair=' + encodeURIComponent('autodetect|' + to) + '&q=' + encodeURIComponent(text), { signal: AbortSignal.timeout(6000) });
      if (r.ok) { const d = await r.json(); if (d?.responseData?.translatedText) out = { text: d.responseData.translatedText, from: '' }; }
    } catch (e) {}
  }
  if (!out || !out.text) throw new Error('Le traducteur ne répond pas pour le moment');
  trCache.set(key, out);
  if (trCache.size > 3000) trCache.delete(trCache.keys().next().value);
  return out;
}
app.post('/api/translate', auth, async (req, res) => {
  const to = String(req.body.to || 'fr');
  const text = String(req.body.text || '').slice(0, 1000).trim();
  if (!LANGS.includes(to)) return res.status(400).json({ error: 'Langue inconnue' });
  if (!text) return res.json({ text: '', from: '' });
  if (tooMany('tr:' + req.user.id, 120, 60 * 1000)) return res.status(429).json({ error: 'Doucement avec le traducteur !' });
  try { res.json(await translate(text, to)); } catch (e) { res.status(503).json({ error: e.message }); }
});

// ---------- Amis : demande, accepter, refuser, retirer ----------
const friendRow = (a, b) => db.prepare('SELECT * FROM friends WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)').get(a, b, b, a);
function friendStatus(me, other) {
  const r = friendRow(me, other);
  if (!r) return 'none';
  if (r.status === 'accepted') return 'friends';
  return r.from_id === me ? 'sent' : 'received';
}
const friendsChanged = (...ids) => ids.forEach(id => emitToUser(id, 'friends_changed', {}));
app.get('/api/friends', auth, (req, res) => {
  const me = req.user.id;
  const rows = db.prepare('SELECT * FROM friends WHERE from_id=? OR to_id=? ORDER BY created_at DESC').all(me, me);
  const out = { friends: [], incoming: [], outgoing: [] };
  for (const r of rows) {
    const other = getUser(r.from_id === me ? r.to_id : r.from_id);
    if (!other) continue;
    const u = { ...publicUser(other), online: visibleOnline(other.id, req.user) };
    if (r.status === 'accepted') out.friends.push(u); else if (r.from_id === me) out.outgoing.push(u); else out.incoming.push(u);
  }
  out.friends.sort((a, b) => (b.online - a.online) || a.username.localeCompare(b.username));
  res.json(out);
});
app.post('/api/friends/:id', auth, (req, res) => {
  const me = req.user, other = getUser(parseInt(req.params.id, 10));
  if (!other || other.id === me.id || other.is_guest) return res.status(400).json({ error: 'Impossible d\'ajouter cette personne' });
  if (me.is_guest) return res.status(403).json({ error: 'Inscris-toi pour avoir des amis' });
  if (isBlocked(other.id, me.id) || isBlocked(me.id, other.id)) return res.status(403).json({ error: 'Impossible : il y a un blocage entre vous' });
  if (tooMany('friend:' + me.id, 30)) return res.status(429).json({ error: 'Doucement ! Trop de demandes d\'amis' });
  const st = friendStatus(me.id, other.id);
  if (st === 'friends') return res.json({ status: st });
  if (st === 'sent') return res.json({ status: st });
  if (st === 'received') { // il m'avait déjà demandé : on devient amis
    db.prepare("UPDATE friends SET status='accepted' WHERE from_id=? AND to_id=?").run(other.id, me.id);
    track(me.id, 'friend'); track(other.id, 'friend');
    notify(other.id, { type: 'friend', icon: '🤝', title: `${me.username} a accepté ta demande d'ami`, data: { userId: me.id } });
    friendsChanged(me.id, other.id);
    return res.json({ status: 'friends' });
  }
  db.prepare("INSERT INTO friends (from_id, to_id, status, created_at) VALUES (?,?,'pending',?)").run(me.id, other.id, now());
  notify(other.id, { type: 'friend_request', icon: '👋', title: `${me.username} veut être ton ami`, text: 'Accepte ou refuse dans « 👥 Amis » à gauche, ou sur son profil.', data: { userId: me.id } });
  friendsChanged(me.id, other.id);
  res.json({ status: 'sent' });
});
app.post('/api/friends/:id/accept', auth, (req, res) => {
  const me = req.user, otherId = parseInt(req.params.id, 10);
  const r = db.prepare("UPDATE friends SET status='accepted' WHERE from_id=? AND to_id=? AND status='pending'").run(otherId, me.id);
  if (!r.changes) return res.status(404).json({ error: 'Demande introuvable' });
  track(me.id, 'friend'); track(otherId, 'friend');
  notify(otherId, { type: 'friend', icon: '🤝', title: `${me.username} a accepté ta demande d'ami`, data: { userId: me.id } });
  friendsChanged(me.id, otherId);
  res.json({ status: 'friends' });
});
app.post('/api/friends/:id/refuse', auth, (req, res) => {
  const me = req.user, otherId = parseInt(req.params.id, 10);
  const had = db.prepare("DELETE FROM friends WHERE from_id=? AND to_id=? AND status='pending'").run(otherId, me.id).changes;
  if (had) notify(otherId, { type: 'friend', icon: '🙅', title: `${me.username} n'a pas accepté ta demande d'ami`, data: { userId: me.id } });
  friendsChanged(me.id, otherId);
  res.json({ status: 'none' });
});
// Retirer un ami ou annuler sa demande
app.delete('/api/friends/:id', auth, (req, res) => {
  const me = req.user.id, otherId = parseInt(req.params.id, 10);
  const old = friendRow(me, otherId);
  db.prepare('DELETE FROM friends WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)').run(me, otherId, otherId, me);
  if (old?.status === 'accepted') notify(otherId, { type: 'friend', icon: '💔', title: `${req.user.username} t'a retiré de ses amis`, data: { userId: me } });
  friendsChanged(me, otherId);
  res.json({ status: 'none' });
});

// ---------- Blocages & signalements ----------
const isBlocked = (a, b) => !!db.prepare('SELECT 1 FROM blocks WHERE user_id=? AND blocked_id=?').get(a, b);
// Mute personnel : « a » a rendu « b » muet pour lui seul pendant un certain temps
const isMutedBy = (a, b) => !!db.prepare('SELECT 1 FROM user_mutes WHERE user_id=? AND muted_id=? AND until>?').get(a, b, Date.now());
app.get('/api/mutes', auth, (req, res) => {
  db.prepare('DELETE FROM user_mutes WHERE until<?').run(now());
  res.json({ mutes: db.prepare('SELECT muted_id, until FROM user_mutes WHERE user_id=?').all(req.user.id).map(r => ({ userId: r.muted_id, until: r.until })) });
});
app.post('/api/mutes/:id', auth, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const seconds = Math.round(Number(req.body.seconds));
  if (id === req.user.id || !getUser(id)) return res.status(400).json({ error: 'Impossible' });
  if (!(seconds >= 1 && seconds <= 30 * 24 * 3600)) return res.status(400).json({ error: 'Durée invalide (de 1 seconde à 30 jours)' });
  const until = now() + seconds * 1000;
  db.prepare('INSERT INTO user_mutes (user_id,muted_id,until) VALUES (?,?,?) ON CONFLICT(user_id,muted_id) DO UPDATE SET until=excluded.until').run(req.user.id, id, until);
  res.json({ userId: id, until });
});
app.delete('/api/mutes/:id', auth, (req, res) => {
  db.prepare('DELETE FROM user_mutes WHERE user_id=? AND muted_id=?').run(req.user.id, req.params.id);
  res.json({ ok: true });
});
app.get('/api/blocks', auth, (req, res) => {
  res.json({ ids: db.prepare('SELECT blocked_id FROM blocks WHERE user_id=?').all(req.user.id).map(r => r.blocked_id) });
});
app.post('/api/blocks/:id', auth, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.user.id || !getUser(id)) return res.status(400).json({ error: 'Impossible' });
  db.prepare('INSERT OR IGNORE INTO blocks (user_id,blocked_id) VALUES (?,?)').run(req.user.id, id);
  res.json({ ok: true });
});
app.delete('/api/blocks/:id', auth, (req, res) => {
  db.prepare('DELETE FROM blocks WHERE user_id=? AND blocked_id=?').run(req.user.id, req.params.id);
  res.json({ ok: true });
});

app.post('/api/reports', auth, (req, res) => {
  const target = getUser(req.body.targetId);
  const reason = clean(req.body.reason, 500);
  if (!target || !reason) return res.status(400).json({ error: 'Signalement incomplet' });
  if (tooMany('report:' + req.user.id, 10, 3600 * 1000)) return res.status(429).json({ error: 'Trop de signalements' });
  db.prepare('INSERT INTO reports (reporter_id,target_id,reason,created_at) VALUES (?,?,?,?)').run(req.user.id, target.id, reason, now());
  log(req.user, 'report_new', `Signalement contre ${target.username} : ${reason}`);
  emitToStaff('staff_alert', { text: `Nouveau signalement contre ${target.username}` });
  res.json({ ok: true });
});

// ---------- Messages vocaux ----------
const AUDIO_TYPES = [
  { ext: 'webm', test: b => b.slice(0, 4).toString('hex') === '1a45dfa3' },
  { ext: 'ogg', test: b => b.slice(0, 4).toString('ascii') === 'OggS' },
  { ext: 'm4a', test: b => b.slice(4, 8).toString('ascii') === 'ftyp' },
  { ext: 'mp3', test: b => b.slice(0, 3).toString('ascii') === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) },
  { ext: 'wav', test: b => b.slice(0, 4).toString('ascii') === 'RIFF' && b.slice(8, 12).toString('ascii') === 'WAVE' },
];
app.post('/api/audio', auth, (req, res) => {
  const u = req.user;
  if (u.muted_until && u.muted_until > now()) return res.status(403).json({ error: 'Tu es rendu muet pour le moment' });
  if (tooMany('audio:' + u.id, 30, 10 * 60 * 1000)) return res.status(429).json({ error: 'Trop de messages vocaux, patiente un peu' });
  const m = /^data:audio\/[a-z0-9.+-]+(;[^,]*)?;base64,(.+)$/i.exec(String(req.body.data || ''));
  if (!m) return res.status(400).json({ error: 'Enregistrement invalide' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 500) return res.status(400).json({ error: 'Enregistrement trop court' });
  if (buf.length > 3 * 1024 * 1024) return res.status(400).json({ error: 'Message vocal trop long (2 minutes maximum)' });
  const type = AUDIO_TYPES.find(t => t.test(buf));
  if (!type) return res.status(400).json({ error: 'Format audio non reconnu' });
  const name = `audio-${u.id}-${crypto.randomBytes(6).toString('hex')}.${type.ext}`;
  fs.writeFileSync(path.join(uploadDir, name), buf);
  res.json({ url: '/uploads/' + name });
});
// Vérifie qu'un message vocal appartient bien à son auteur
function checkAudio(a, uid) {
  if (!a || typeof a !== 'object') return null;
  const url = String(a.url || '');
  if (!new RegExp(`^/uploads/audio-${uid}-[a-f0-9]{12}\\.(webm|ogg|m4a|mp3|wav)$`).test(url)) return null;
  if (!fs.existsSync(path.join(uploadDir, path.basename(url)))) return null;
  return { url, duration: Math.min(120, Math.max(1, Math.round(Number(a.duration) || 1))) };
}

// ---------- Photos partagées dans le chat ----------
app.post('/api/media', auth, express.raw({ type: () => true, limit: '9mb' }), (req, res) => {
  const u = req.user;
  if (u.muted_until && u.muted_until > now()) return res.status(403).json({ error: 'Tu es rendu muet pour le moment' });
  if (!isVerified(u)) return res.status(403).json({ error: NOT_VERIFIED });
  if (tooMany('media:' + u.id, 40, 10 * 60 * 1000)) return res.status(429).json({ error: 'Trop de photos envoyées, patiente un peu' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length < 100) return res.status(400).json({ error: 'Image vide' });
  if (buf.length > 8 * 1024 * 1024) return res.status(400).json({ error: 'Image trop lourde (8 Mo maximum)' });
  const type = IMAGE_TYPES.find(t => t.test(buf));
  if (!type) return res.status(400).json({ error: 'Format accepté : JPG, PNG, GIF ou WEBP' });
  const name = `img-${u.id}-${crypto.randomBytes(6).toString('hex')}.${type.ext}`;
  fs.writeFileSync(path.join(uploadDir, name), buf);
  res.json({ url: '/uploads/' + name });
});
function checkImage(a, uid) {
  if (!a || typeof a !== 'object') return null;
  const url = String(a.url || '');
  if (!new RegExp(`^/uploads/img-${uid}-[a-f0-9]{12}\\.(jpg|png|gif|webp)$`).test(url)) return null;
  if (!fs.existsSync(path.join(uploadDir, path.basename(url)))) return null;
  return { url };
}

// Aperçu d'un lien (titre, image, description) — protégé contre les adresses internes
const dns = require('dns').promises;
const net = require('net');
const previewCache = new Map();
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const x = ip.toLowerCase();
  return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80') || x.startsWith('::ffff:') && privateIp(x.slice(7));
}
async function safeFetch(url, hops = 0) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol) || hops > 3) throw new Error('bad');
  const addrs = await dns.lookup(u.hostname, { all: true });
  if (!addrs.length || addrs.some(a => privateIp(a.address))) throw new Error('blocked');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(u, { redirect: 'manual', signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ParadiseBot/1.0; aperçu de lien)', Accept: 'text/html' } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) return safeFetch(new URL(r.headers.get('location'), u).toString(), hops + 1);
    if (!r.ok || !/text\/html/i.test(r.headers.get('content-type') || '')) throw new Error('not html');
    const reader = r.body.getReader();
    let html = '', size = 0;
    while (size < 400000) { const { value, done } = await reader.read(); if (done) break; size += value.length; html += Buffer.from(value).toString('utf8'); if (/<\/head>/i.test(html)) break; }
    ctrl.abort();
    return { html, finalUrl: u.toString() };
  } finally { clearTimeout(t); }
}
const decodeHtml = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(n)).trim();
app.get('/api/preview', auth, async (req, res) => {
  const url = String(req.query.url || '').slice(0, 1000);
  if (!/^https?:\/\//i.test(url)) return res.status(400).json({ error: 'Lien invalide' });
  if (previewCache.has(url)) return res.json(previewCache.get(url));
  if (tooMany('preview:' + req.user.id, 60, 60 * 1000)) return res.status(429).json({ error: 'Trop de demandes' });
  let out = { url };
  try {
    const { html, finalUrl } = await safeFetch(url);
    const meta = name => {
      const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i');
      const tag = html.match(re)?.[0];
      return tag ? decodeHtml(tag.match(/content=["']([^"']*)["']/i)?.[1]) : '';
    };
    let image = meta('og:image') || meta('twitter:image');
    if (image) { try { image = new URL(image, finalUrl).toString(); } catch (e) { image = ''; } }
    out = {
      url, site: meta('og:site_name') || new URL(finalUrl).hostname.replace(/^www\./, ''),
      title: (meta('og:title') || decodeHtml(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1])).slice(0, 140),
      description: (meta('og:description') || meta('description')).slice(0, 220),
      image: /^https:\/\//.test(image) ? image : '',
    };
  } catch (e) { out = { url, site: (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (er) { return ''; } })() }; }
  if (previewCache.size > 500) previewCache.delete(previewCache.keys().next().value);
  previewCache.set(url, out);
  res.json(out);
});
// Galerie d'un salon : photos et liens partagés récemment
app.get('/api/rooms/:slug/media', auth, (req, res) => {
  const room = getRoomBySlug(req.params.slug);
  const denied = roomAccess(req.user, room);
  if (denied) return res.status(403).json({ error: denied });
  const rows = db.prepare(`SELECT m.id, m.kind, m.media, m.content, m.created_at, u.username FROM messages m JOIN users u ON u.id=m.user_id
    WHERE m.room_id=? AND (m.kind='image' OR m.content LIKE '%http%') ORDER BY m.id DESC LIMIT 120`).all(room.id);
  res.json({ items: rows.map(r => ({ id: r.id, kind: r.kind, media: r.media, content: r.content, createdAt: r.created_at, username: r.username })) });
});

// ---------- Douane : vérifier quelqu'un, ouvrir / fermer ----------
app.post('/api/customs/open', auth, (req, res) => {
  if (!isStaff(req.user)) return res.status(403).json({ error: 'Réservé au staff' });
  const open = !!req.body.open;
  setSetting('customsOpen', open ? '1' : '0');
  log(req.user, 'customs', open ? '🛂 Douane ouverte' : '🛂 Douane fermée');
  io.emit('customs', { enabled: customsOn(), open, media: mediaVerifyOn(), dayVisit: dayVisitOpen() });
  io.to('room:douane').emit('system', { room: 'douane', text: open ? `🛂 La douane est ouverte par ${displayName(req.user)} : présente-toi !` : '🛂 La douane est fermée pour le moment.' });
  res.json({ open });
});
// Validation en deux badges : 🎙️ voix et 📷 caméra. Les deux sont nécessaires pour être accepté.
app.post('/api/customs/verify/:id', auth, (req, res) => {
  if (!isStaff(req.user)) return res.status(403).json({ error: 'Réservé à l\'équipe' });
  if (customsOn() && !isSuper(req.user)) return res.status(403).json({ error: 'Seul un super-admin peut valider ou refuser à la douane' });
  const target = getUser(req.params.id);
  if (!target) return res.status(404).json({ error: 'Utilisateur introuvable' });
  if (isStaff(target)) return res.status(400).json({ error: 'Les membres du staff n\'ont pas besoin de passer la douane' });
  const b = req.body || {};
  const wasVerified = !!target.verified;
  let voice = !!target.voice_ok, cam = !!target.cam_ok, refused = 0, what;
  if (b.refuse === true) { voice = false; cam = false; refused = 1; what = 'refuse'; }
  else if (b.verified === false) { voice = false; cam = false; what = 'reset'; }
  else if (b.verified === true) { voice = true; cam = true; what = 'both'; }
  else if (typeof b.voice === 'boolean') { voice = b.voice; what = 'voice'; }
  else if (typeof b.cam === 'boolean') { cam = b.cam; what = 'cam'; }
  else return res.status(400).json({ error: 'Que faut-il valider ?' });
  const verified = voice && cam;
  db.prepare('UPDATE users SET voice_ok=?, cam_ok=?, verified=?, refused=? WHERE id=?').run(voice ? 1 : 0, cam ? 1 : 0, verified ? 1 : 0, refused, target.id);
  if (verified) Progress.award(target.id, 'verified');
  const label = `🎙️ voix ${voice ? '✅' : '—'} · 📷 caméra ${cam ? '✅' : '—'}`;
  log(req.user, verified ? 'verify' : 'unverify', `${target.username} : ${what === 'refuse' ? 'refusé à la douane ❌' : what === 'reset' ? 'badges retirés, renvoyé à la douane' : label}${verified && !wasVerified ? ' → accepté' : ''}`);
  const updated = getUser(target.id);
  refreshOnline(updated);
  // ✅ vérifié : il sort tout seul du salon Vérification (après quelques secondes pour voir le message)
  if (fullyVerified(updated)) setTimeout(() => ejectFromRoom(target.id, 'douane', '✅ Tu es vérifié, bienvenue ! Le salon Vérification est réservé aux nouveaux'), 4000);
  if (verified && !wasVerified && customsOn()) {
    notify(target.id, { type: 'verified', icon: '✅', title: 'Tu es accepté !', text: `Tu as les deux badges 🎙️ voix et 📷 caméra. Bienvenue sur ${getSettings().siteName} : tu as accès à tous les salons, aux messages privés et à tout le site.` });
    io.to('room:douane').emit('system', { room: 'douane', text: `✅ ${target.username} a les deux badges 🎙️📷 : accepté, bienvenue !` });
  } else if (what === 'refuse') {
    notify(target.id, { type: 'unverified', icon: '❌', title: 'Ta demande a été refusée', text: 'Un super-admin a refusé ton accès au site. Tu n\'as aucun rôle pour le moment.', important: true });
    io.to('room:douane').emit('system', { room: 'douane', text: `❌ ${target.username} a été refusé à la douane.` });
    sendToCustoms(target.id);
  } else if (!verified && wasVerified && customsOn()) {
    notify(target.id, { type: 'unverified', icon: '🛂', title: 'Retour à la douane', text: 'Il te manque un badge (🎙️ voix ou 📷 caméra) : un super-admin doit à nouveau te valider.', important: true });
    sendToCustoms(target.id);
  } else if (!customsOn() && (what === 'voice' || what === 'cam' || what === 'both')) {
    const label = what === 'voice' ? '🎙️ voix' : what === 'cam' ? '📷 caméra' : '🎙️ voix et 📷 caméra';
    const on = what === 'voice' ? voice : what === 'cam' ? cam : voice && cam;
    notify(target.id, on
      ? { type: 'verified', icon: what === 'cam' ? '📷' : '🎙️', title: `Badge ${label} validé !`, text: what === 'voice' ? 'Tu peux maintenant parler dans le vocal et passer des appels.' : what === 'cam' ? 'Tu peux maintenant allumer ta caméra dans le vocal et en appel vidéo.' : 'Tu peux parler et allumer ta caméra partout.' }
      : { type: 'unverified', icon: '🛂', title: `Badge ${label} retiré`, text: 'Repasse par le salon Vérification pour le récupérer.' });
  } else if ((what === 'voice' && voice) || (what === 'cam' && cam)) {
    const missing = !voice ? '🎙️ la voix' : !cam ? '📷 la caméra' : '';
    notify(target.id, { type: 'verified', icon: what === 'voice' ? '🎙️' : '📷', title: what === 'voice' ? 'Badge voix validé 🎙️' : 'Badge caméra validé 📷', text: missing ? `Plus qu'une étape : il te reste ${missing} à faire valider à la douane.` : '' });
  }
  emitToUser(target.id, 'verified_state', { verified: isVerified(updated), refused: !!updated.refused, voiceOk: voice, camOk: cam });
  roomsChanged();
  res.json({ verified, voice, cam, refused: !!refused });
});
// Fait sortir des salons une personne non vérifiée (elle retourne à la douane)
function sendToCustoms(userId) {
  const e = online.get(userId);
  if (!e || !e.room || e.room === 'douane') return;
  ejectFromRoom(userId, e.room, NOT_VERIFIED);
}

// ---------- Espace admin : connexion par identifiant + mot de passe ----------
// L'identifiant (ADMIN_LOGIN, « admin » par défaut) et le mot de passe (ADMIN_PASSWORD) se règlent
// sur le serveur : ils ne sont jamais écrits dans le code, qui est public.
const PANEL_USER = envGet('ADMIN_LOGIN') || 'admin';
const PANEL_PASS = envGet('ADMIN_PASSWORD');
const PANEL_HASH = PANEL_PASS ? bcrypt.hashSync(PANEL_PASS, 10) : null;
if (!PANEL_HASH) console.log('⚠️  ADMIN_PASSWORD n\'est pas réglé : la connexion à l\'espace admin (/admin) est désactivée');
const isPanelName = n => String(n || '').trim().toLowerCase() === PANEL_USER.toLowerCase();
function panelAccount() {
  let u = getUserByName(PANEL_USER);
  if (u && !u.panel) { // quelqu'un d'autre porte ce pseudo : il est renommé pour ne pas recevoir les droits
    db.prepare('UPDATE users SET username=? WHERE id=?').run((PANEL_USER + '_' + u.id).slice(0, 20), u.id);
    u = null;
  }
  if (!u) {
    const info = db.prepare(`INSERT INTO users (username,password_hash,gender,age,city,color,role,created_at,last_seen,verified,panel)
      VALUES (?,?,?,?,?,?,?,?,?,1,1)`).run(PANEL_USER, bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10), 'x', 30, '', '#ffb547', 'superadmin', now(), now());
    return getUser(info.lastInsertRowid);
  }
  if (u.role !== 'superadmin' || u.banned || !u.verified) db.prepare("UPDATE users SET role='superadmin', banned=0, verified=1 WHERE id=?").run(u.id);
  return getUser(u.id);
}
app.post('/api/admin-login', (req, res) => panelLogin(req, res));
function panelLogin(req, res) {
  if (tooMany('panel:' + req.ip, 5, 15 * 60 * 1000) || tooMany('panel:all', 40, 60 * 60 * 1000))
    return res.status(429).json({ error: 'Trop d\'essais : réessaie dans 15 minutes' });
  if (!PANEL_HASH) return res.status(503).json({ error: 'L\'espace admin n\'est pas encore activé : ajoute ADMIN_PASSWORD dans les réglages (Environment) de ton hébergeur, puis redémarre le site' });
  const ok = isPanelName(req.body.username) && bcrypt.compareSync(String(req.body.password || ''), PANEL_HASH);
  if (!ok) {
    log(null, 'admin_login', `❌ Connexion à l'espace admin refusée (identifiant « ${clean(req.body.username, 30)} »)`, { ip: req.ip });
    return res.status(401).json({ error: 'Identifiant ou mot de passe incorrect' });
  }
  const u = panelAccount();
  createSession(res, u.id);
  log(u, 'admin_login', '✅ Connexion à l\'espace admin', { ip: req.ip });
  res.json({ user: publicUser(u), panel: true });
}

// ---------- Équipe de modération (visible par tous) et candidatures ----------
app.get('/api/team', auth, (req, res) => {
  const rows = db.prepare("SELECT * FROM users WHERE role IN ('moderator','admin','superadmin') AND banned=0 AND panel=0").all();
  const order = u => (u.role === 'superadmin' ? 0 : u.role === 'admin' ? 1 : 5 - modLevel(u));
  const team = rows.sort((a, b) => order(a) - order(b) || a.username.localeCompare(b.username))
    .map(u => ({ ...publicUser(u), online: visibleOnline(u.id, req.user) }));
  const lastYear = now() - 365 * 24 * 3600 * 1000;
  const mine = db.prepare('SELECT status, created_at FROM mod_applications WHERE user_id=? AND created_at>? ORDER BY created_at').all(req.user.id, lastYear);
  res.json({
    team,
    levels: MOD_LEVELS,
    apply: {
      used: mine.length, max: 2,
      pending: mine.some(a => a.status === 'pending'),
      nextAt: mine.length >= 2 ? mine[0].created_at + 365 * 24 * 3600 * 1000 : 0,
      allowed: !req.user.is_guest && isVerified(req.user) && !isStaff(req.user),
    },
  });
});
// Candidature pour devenir modérateur : 2 demandes maximum par an
app.post('/api/team/apply', auth, (req, res) => {
  const u = req.user;
  if (u.is_guest) return res.status(403).json({ error: 'Inscris-toi pour proposer ta candidature' });
  if (!isVerified(u)) return res.status(403).json({ error: NOT_VERIFIED });
  if (isStaff(u)) return res.status(400).json({ error: 'Tu fais déjà partie de l\'équipe' });
  const lastYear = now() - 365 * 24 * 3600 * 1000;
  const mine = db.prepare('SELECT status, created_at FROM mod_applications WHERE user_id=? AND created_at>? ORDER BY created_at').all(u.id, lastYear);
  if (mine.some(a => a.status === 'pending')) return res.status(400).json({ error: 'Ta demande est déjà en cours d\'examen' });
  if (mine.length >= 2) {
    const next = new Date(mine[0].created_at + 365 * 24 * 3600 * 1000).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
    return res.status(400).json({ error: `Tu as déjà fait 2 demandes cette année. Prochaine demande possible le ${next}.` });
  }
  const motivation = cleanMultiline(req.body.motivation, 1000);
  if (motivation.length < 30) return res.status(400).json({ error: 'Explique ta motivation (30 caractères minimum)' });
  db.prepare('INSERT INTO mod_applications (user_id, motivation, availability, experience, created_at) VALUES (?,?,?,?,?)')
    .run(u.id, motivation, clean(req.body.availability, 200), cleanMultiline(req.body.experience, 600), now());
  log(u, 'application', `🙋 Candidature pour devenir modérateur (${mine.length + 1}/2 cette année)`);
  for (const [id, e] of online) if (isAdminRole(e.user)) emitToUser(id, 'staff_alert', { text: `🙋 ${u.username} propose sa candidature pour devenir modérateur`, url: '/admin#applications' });
  res.json({ ok: true, used: mine.length + 1 });
});

// ---------- Demande de validation de la voix / caméra ----------
app.post('/api/verify/request', auth, (req, res) => {
  const u = req.user;
  if (!mediaVerifyOn()) return res.status(400).json({ error: 'La validation n\'est pas activée' });
  if (voiceAllowed(u) && camAllowed(u)) return res.json({ ok: true, already: true });
  if (tooMany('verifyreq:' + u.id, 1, 5 * 60 * 1000)) return res.status(429).json({ error: 'Demande déjà envoyée : l\'équipe va te contacter. Réessaie dans quelques minutes.' });
  const missing = [!voiceAllowed(u) && '🎙️ voix', !camAllowed(u) && '📷 caméra'].filter(Boolean).join(' et ');
  let n = 0;
  for (const [, e] of online) if (isStaff(e.user)) { emitToUser(e.user.id, 'staff_alert', { text: `🛂 ${u.username} demande la validation de sa ${missing} : il t'attend dans le salon Vérification`, slug: 'douane' }); n++; }
  log(u, 'verify_request', `Demande de validation (${missing})`);
  res.json({ ok: true, staffOnline: n });
});

// ---------- Notifications ----------
app.get('/api/notifications', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 40').all(req.user.id);
  const unread = db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND is_read=0').get(req.user.id).c;
  res.json({ unread, notifications: rows.map(n => ({ id: n.id, type: n.type, icon: n.icon, title: n.title, text: n.text, data: parseJSON(n.data, {}), read: !!n.is_read, createdAt: n.created_at })) });
});
app.post('/api/notifications/read', auth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read=1 WHERE user_id=?').run(req.user.id);
  res.json({ ok: true });
});
app.delete('/api/notifications', auth, (req, res) => {
  db.prepare('DELETE FROM notifications WHERE user_id=?').run(req.user.id);
  res.json({ ok: true });
});

// ---------- Messages privés ----------
app.get('/api/pm', auth, (req, res) => {
  // Liste des conversations
  const rows = db.prepare(`
    SELECT CASE WHEN from_id=? THEN to_id ELSE from_id END other, MAX(id) last_id,
      SUM(CASE WHEN to_id=? AND is_read=0 THEN 1 ELSE 0 END) unread
    FROM private_messages WHERE from_id=? OR to_id=? GROUP BY other ORDER BY last_id DESC LIMIT 50`)
    .all(req.user.id, req.user.id, req.user.id, req.user.id);
  const convs = rows.map(r => {
    const u = getUser(r.other);
    const last = db.prepare('SELECT content,created_at FROM private_messages WHERE id=?').get(r.last_id);
    return u && { user: publicUser(u), online: visibleOnline(u.id, req.user), unread: r.unread, last };
  }).filter(Boolean);
  res.json({ conversations: convs });
});

app.get('/api/pm/:id', auth, (req, res) => {
  const other = parseInt(req.params.id, 10);
  const msgs = db.prepare(`SELECT * FROM private_messages WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?) ORDER BY id DESC LIMIT 100`)
    .all(req.user.id, other, other, req.user.id).reverse();
  if (db.prepare('UPDATE private_messages SET is_read=1 WHERE from_id=? AND to_id=? AND is_read=0').run(other, req.user.id).changes) emitToUser(other, 'pm_seen', { by: req.user.id });
  res.json({ messages: msgs.map(pmOut) });
});
// ---------- 🛡️ Modération des messages privés ----------
const modPm = (req, res, next) => canReadPm(req.user) ? next() : res.status(403).json({ error: '🛡️ Réservé au créateur du site (et à ceux à qui il a donné ce pouvoir)' });
const pmHidden = (reader, ...ids) => !isDevUser(reader) && ids.some(id => isDevUser(getUser(id))); // le créateur reste intouchable
const miniPm = u => u ? { id: u.id, username: u.username, gender: u.gender, avatar: u.avatar || '', color: u.color, role: u.role } : null;
app.get('/api/modpm/convs', auth, modPm, (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 30);
  let ids = null; if (q) ids = db.prepare("SELECT id FROM users WHERE lower(username) LIKE lower(?) LIMIT 50").all('%' + q.replace(/[%_]/g, '') + '%').map(r => r.id);
  if (ids && !ids.length) return res.json({ conversations: [] });
  const where = ids ? `WHERE from_id IN (${ids.join(',')}) OR to_id IN (${ids.join(',')})` : '';
  const rows = db.prepare(`SELECT MIN(from_id, to_id) a, MAX(from_id, to_id) b, MAX(id) last_id, COUNT(*) n FROM private_messages ${where} GROUP BY a, b ORDER BY last_id DESC LIMIT 120`).all();
  const out = [];
  for (const r of rows) { if (pmHidden(req.user, r.a, r.b)) continue; const A = getUser(r.a), B = getUser(r.b); if (!A || !B) continue;
    const last = db.prepare('SELECT from_id, content, created_at FROM private_messages WHERE id=?').get(r.last_id);
    out.push({ a: miniPm(A), b: miniPm(B), n: r.n, last: { from: last.from_id, content: String(last.content || '').slice(0, 90), at: last.created_at } }); }
  res.json({ conversations: out });
});
app.get('/api/modpm/conv/:a/:b', auth, modPm, (req, res) => {
  const a = parseInt(req.params.a, 10), b = parseInt(req.params.b, 10), A = getUser(a), B = getUser(b);
  if (!A || !B) return res.status(404).json({ error: 'Conversation introuvable' });
  if (pmHidden(req.user, a, b)) return res.status(403).json({ error: '🛡️ Les messages du créateur du site sont intouchables' });
  const msgs = db.prepare('SELECT * FROM private_messages WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?) ORDER BY id DESC LIMIT 300').all(a, b, b, a).reverse();
  db.prepare('INSERT INTO pm_audit (reader_id, a_id, b_id, at) VALUES (?,?,?,?)').run(req.user.id, Math.min(a, b), Math.max(a, b), now()); // 📝 chaque lecture est notée
  res.json({ a: miniPm(A), b: miniPm(B), messages: msgs.map(pmOut) }); // (rien n'est marqué « lu » : la lecture ne change rien pour eux)
});
app.get('/api/modpm/audit', auth, (req, res) => {
  if (!isDevUser(req.user)) return res.status(403).json({ error: '🛡️ Réservé au créateur du site' });
  const rows = db.prepare('SELECT * FROM pm_audit ORDER BY id DESC LIMIT 150').all();
  const name = id => getUser(id)?.username || '(supprimé)';
  res.json({ log: rows.map(r => ({ reader: name(r.reader_id), a: name(r.a_id), b: name(r.b_id), at: r.at })), readers: db.prepare('SELECT id, username FROM users WHERE can_read_pm=1').all() });
});
app.post('/api/dev/pmpower/:id', auth, (req, res) => {
  if (!isDevUser(req.user)) return res.status(403).json({ error: '🛡️ Réservé au créateur du site' });
  const t = getUser(parseInt(req.params.id, 10)); if (!t || t.is_guest) return res.status(404).json({ error: 'Membre introuvable' });
  const on = !!req.body?.on; db.prepare('UPDATE users SET can_read_pm=? WHERE id=?').run(on ? 1 : 0, t.id); refreshOnline(getUser(t.id));
  res.json({ ok: true, on });
});
const pmOut = m => ({ id: m.id, from: m.from_id, to: m.to_id, content: m.content, createdAt: m.created_at, read: !!m.is_read, kind: m.kind || 'text', media: m.media || '', duration: m.duration || 0, editedAt: m.edited_at || 0 });

// ---------- Administration ----------
const admin = express.Router();
admin.use(auth, requireRole('admin', 'moderator'));

admin.get('/stats', (req, res) => {
  const day = now() - 24 * 3600 * 1000;
  res.json({
    turn: turnConfigured(),
    diag: isAdminRole(req.user) ? diagnostics() : null,
    online: [...online.values()].filter(e => !e.ghost).length,
    ghosts: [...online.values()].filter(e => e.ghost).length,
    members: db.prepare('SELECT COUNT(*) c FROM users WHERE is_guest=0').get().c,
    guests: db.prepare('SELECT COUNT(*) c FROM users WHERE is_guest=1').get().c,
    banned: db.prepare('SELECT COUNT(*) c FROM users WHERE banned=1').get().c,
    newToday: db.prepare('SELECT COUNT(*) c FROM users WHERE created_at>? AND is_guest=0').get(day).c,
    messagesToday: db.prepare('SELECT COUNT(*) c FROM messages WHERE created_at>?').get(day).c,
    pmToday: db.prepare('SELECT COUNT(*) c FROM private_messages WHERE created_at>?').get(day).c,
    openReports: db.prepare("SELECT COUNT(*) c FROM reports WHERE status='open'").get().c,
    rooms: db.prepare('SELECT * FROM rooms ORDER BY sort,id').all().map(r => ({ name: r.name, icon: r.icon, count: roomCount(r.slug) })),
    me: publicUser(req.user),
  });
});

admin.get('/users', (req, res) => {
  const q = '%' + clean(req.query.q, 40) + '%';
  const page = Math.max(0, parseInt(req.query.page, 10) || 0);
  const filter = req.query.filter || 'all';
  let where = 'username LIKE ?';
  if (filter === 'online') where += ` AND id IN (${[...online.keys()].filter(id => visibleOnline(id, req.user)).join(',') || 0})`;
  if (filter === 'banned') where += ' AND banned=1';
  if (filter === 'staff') where += " AND role IN ('superadmin','admin','moderator')";
  if (filter === 'guests') where += ' AND is_guest=1';
  if (filter === 'unverified') where += " AND verified=0 AND role='user'";
  if (filter === 'members') where += ' AND is_guest=0';
  if (filter === 'badname') { const ids = db.prepare('SELECT id, username FROM users').all().filter(u => badUsername(u.username)).map(u => u.id); where += ` AND id IN (${ids.join(',') || 0})`; } // 🚫 les pseudos interdits déjà pris
  const total = db.prepare(`SELECT COUNT(*) c FROM users WHERE ${where}`).get(q).c;
  const users = db.prepare(`SELECT * FROM users WHERE ${where} ORDER BY id DESC LIMIT 25 OFFSET ?`).all(q, page * 25);
  res.json({ total, page, users: users.map(u => ({ ...adminUser(u), online: visibleOnline(u.id, req.user), ghost: isSuper(req.user) && isGhost(u.id) })) });
});

// On ne peut agir que sur quelqu'un de rang inférieur (le super-admin peut agir sur tout le monde sauf lui-même)
function canModerate(actor, target) {
  if (!target || actor.id === target.id) return false;
  if (isSuper(actor)) return true;
  return rank(actor) > rank(target);
}

admin.patch('/users/:id', (req, res) => {
  const target = getUser(req.params.id);
  if (!canModerate(req.user, target)) return res.status(403).json({ error: 'Action non autorisée sur cet utilisateur' });
  if (req.body.role !== undefined) {
    if (!isAdminRole(req.user)) return res.status(403).json({ error: 'Seul un admin peut changer les rôles' });
    if (!ROLES.includes(req.body.role)) return res.status(400).json({ error: 'Rôle invalide' });
    if (!isSuper(req.user) && ROLES.indexOf(req.body.role) >= rank(req.user)) return res.status(403).json({ error: 'Seul le super-admin peut nommer des administrateurs' });
    if (target.is_guest && req.body.role !== 'user') return res.status(400).json({ error: 'Un invité ne peut pas être promu' });
    const lvl = Math.min(3, Math.max(1, parseInt(req.body.modLevel, 10) || modLevel(target)));
    db.prepare('UPDATE users SET role=?, mod_level=? WHERE id=?').run(req.body.role, lvl, target.id);
    { const t2 = getUser(target.id); if (isDarkColor(t2.color) && !canBlack(t2)) db.prepare('UPDATE users SET color=? WHERE id=?').run(genderColor(t2.gender), t2.id); } // 🖤 plus staff : il perd le noir
    const ROLE_FR = { superadmin: 'super-admin', admin: 'admin', moderator: 'modérateur ' + lvl, user: 'membre' };
    log(req.user, 'role', `${target.username} : ${target.role === 'moderator' ? 'modérateur ' + modLevel(target) : { superadmin: 'super-admin', admin: 'admin', user: 'membre' }[target.role] || target.role} → ${ROLE_FR[req.body.role]}`);
    if (req.body.role === 'moderator' && target.role === 'moderator' && lvl !== modLevel(target)) {
      notify(target.id, { type: 'role', icon: '🎖️', title: `Tu es maintenant ${MOD_LEVELS[lvl].label}`, text: modPowers(lvl) });
    }
    if (req.body.role !== target.role) {
      const up = ROLES.indexOf(req.body.role) > ROLES.indexOf(target.role);
      const label = { superadmin: 'super-administrateur', admin: 'administrateur', moderator: MOD_LEVELS[lvl].label.toLowerCase(), user: 'membre' }[req.body.role];
      notify(target.id, up
        ? { type: 'role', icon: '🎖️', title: `Tu es maintenant ${label} !`, text: 'Merci de t\'impliquer dans la communauté. Le panneau 🛡️ Admin est accessible en haut du chat.' }
        : { type: 'role', icon: '🎖️', title: `Ton rôle a changé : ${label}`, text: 'Ton rôle dans l\'équipe a été modifié par un administrateur.' });
    }
  }
  if (req.body.banned !== undefined) {
    const banned = req.body.banned ? 1 : 0;
    if (banned && !isAdminRole(req.user)) return res.status(403).json({ error: 'Les modérateurs sanctionnent avec les durées de leur niveau' });
    const reason = clean(req.body.banReason, 200);
    db.prepare("UPDATE users SET banned=?, ban_reason=?, ban_until=0, ban_kind='ban' WHERE id=?").run(banned, banned ? reason : '', target.id);
    if (banned) Ident.banEverywhere(getUser(target.id), 0, reason, req.user); else Ident.unbanEverywhere(target, req.user); // 🔗 tous ses appareils
    log(req.user, banned ? 'ban' : 'unban', `${target.username}${reason ? ' : ' + reason : ''}`);
    if (banned) {
      notify(target.id, { type: 'ban', icon: '⛔', title: 'Tu as été banni du chat', text: reasonText(reason), important: true });
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id);
      disconnectUser(target.id, 'banned', reason || 'Tu as été banni par la modération');
    } else if (target.banned) {
      notify(target.id, { type: 'unban', icon: '✅', title: 'Ton bannissement a été levé', text: 'Bon retour parmi nous ! Merci de respecter les règles du chat.' });
    }
  }
  const updated = getUser(target.id);
  refreshOnline(updated);
  res.json({ user: adminUser(updated) });
});

admin.post('/users/:id/mute', (req, res) => {
  const target = getUser(req.params.id);
  if (!canModerate(req.user, target)) return res.status(403).json({ error: 'Action non autorisée' });
  const minutes = Math.min(10080, Math.max(0, parseInt(req.body.minutes, 10) || 0));
  const until = minutes ? now() + minutes * 60000 : 0;
  db.prepare('UPDATE users SET muted_until=? WHERE id=?').run(until, target.id);
  const reason = clean(req.body.reason, 200);
  log(req.user, minutes ? 'mute' : 'unmute', `${target.username}${minutes ? ' (' + minutes + ' min)' : ''}${reason ? ' : ' + reason : ''}`);
  if (minutes) {
    notify(target.id, { type: 'mute', icon: '🔇', title: `Tu es rendu muet pendant ${fmtDuration(minutes)}`, text: `Tu ne peux plus écrire ni parler en vocal jusqu'à la fin de la sanction. ${reasonText(reason)}`, data: { until }, important: true });
    const e = online.get(target.id);
    if (e) for (const sid of e.sockets) {
      leaveVoiceBySocket(sid, null);
      if (callOfSocket.has(sid)) endCall(callOfSocket.get(sid), { by: sid, reason: 'Appel interrompu' });
    }
  } else if (target.muted_until > now()) {
    notify(target.id, { type: 'unmute', icon: '🔊', title: 'Tu peux de nouveau parler', text: 'La modération t\'a rendu la parole.', data: { until: 0 } });
  }
  res.json({ ok: true });
});

// 🧌 envoyer un membre au Coin des Trolls (ou l'en sortir) : minutes > 0 = pour un temps, -1 = jusqu'à ce que le staff le sorte, 0 = le sortir
admin.post('/users/:id/troll', (req, res) => {
  const target = getUser(req.params.id);
  if (!target) return res.status(404).json({ error: 'Membre introuvable' });
  if (req.user.role !== 'superadmin') return res.status(403).json({ error: '🧌 Seuls les super-admins peuvent envoyer quelqu\'un au Coin des Trolls' });
  if (isStaff(target)) return res.status(403).json({ error: 'On ne peut pas envoyer un membre du staff au Coin des Trolls' });
  const m = parseInt(req.body.minutes, 10) || 0, reason = clean(req.body.reason, 200);
  const until = m < 0 ? TROLL_FOREVER : m > 0 ? now() + Math.min(m, 525600) * 60000 : 0;
  const was = isTrolled(target);
  db.prepare('UPDATE users SET troll_until=?, troll_reason=? WHERE id=?').run(until, until ? reason : '', target.id);
  log(req.user, until ? 'troll' : 'untroll', until ? `🧌 ${target.username} envoyé au Coin des Trolls (${m < 0 ? 'jusqu\'à nouvel ordre' : fmtDuration(m)})${reason ? ' : ' + reason : ''}` : `🧌 ${target.username} sorti du Coin des Trolls`);
  const e = online.get(target.id);
  if (until) {
    if (e) for (const sid of e.sockets) { leaveVoiceBySocket(sid, null); if (callOfSocket.has(sid)) endCall(callOfSocket.get(sid), { by: sid, reason: 'Appel interrompu' }); }
    emitToUser(target.id, 'trolled', { until, reason });
    const room = getRoomBySlug(TROLL_SLUG); if (room) io.to('room:' + TROLL_SLUG).emit('system', { room: TROLL_SLUG, text: `🧌 ${target.username} arrive au Coin des Trolls` });
  } else if (was) {
    notify(target.id, { type: 'untroll', icon: '✅', title: 'Tu es sorti du Coin des Trolls', text: 'Tu peux de nouveau aller dans tous les salons. Respecte les autres et tout ira bien 💜' });
    emitToUser(target.id, 'untrolled', {});
  }
  refreshOnline(getUser(target.id)); schedulePresence();
  res.json({ ok: true, until });
});

admin.get('/users/:id/links', (req, res) => {
  const target = getUser(req.params.id); if (!target) return res.status(404).json({ error: 'Introuvable' });
  const l = Ident.links(target.id);
  if (!isAdminRole(req.user)) l.ips = l.ips.map(x => ({ ...x, ip: x.ip.replace(/[\d]+$/, '•••') })); // les modérateurs ne voient pas les adresses complètes
  res.json(l);
});
admin.post('/users/:id/warn', (req, res) => {
  const target = getUser(req.params.id);
  if (!canModerate(req.user, target)) return res.status(403).json({ error: 'Action non autorisée' });
  const reason = clean(req.body.reason, 200);
  if (!reason) return res.status(400).json({ error: 'Indique la raison de l\'avertissement' });
  log(req.user, 'warn', `${target.username} : ${reason}`);
  notify(target.id, { type: 'warn', icon: '⚠️', title: 'Avertissement de la modération', text: `${reasonText(reason)} En cas de récidive, une sanction pourra être appliquée.`, important: true });
  res.json({ ok: true });
});

// Ce que peut faire un modérateur de ce niveau (texte pour les notifications et l'aide)
function modPowers(lvl) {
  const L = MOD_LEVELS[lvl];
  return `Tes sanctions : expulsion ${L.kick ? '(' + fmtDuration(L.kick) + ' sans revenir)' : '(la personne peut revenir)'}, exclusion ${fmtDuration(L.exclusion)}, bannissement ${fmtDuration(L.ban)}. Le panneau 🛡️ Admin est accessible en haut du chat.`;
}
// Expulsion, exclusion ou bannissement. Un modérateur applique les durées de son niveau ;
// un admin choisit la durée (0 = bannissement définitif).
admin.post('/users/:id/sanction', (req, res) => {
  const target = getUser(req.params.id);
  if (!canModerate(req.user, target)) return res.status(403).json({ error: 'Action non autorisée' });
  const type = String(req.body.type || '');
  if (!['kick', 'exclusion', 'ban'].includes(type)) return res.status(400).json({ error: 'Sanction inconnue' });
  let minutes;
  if (req.user.role === 'moderator') minutes = MOD_LEVELS[modLevel(req.user)][type];
  else {
    minutes = Math.max(0, parseInt(req.body.minutes, 10) || 0);
    if (minutes > 525600 * 5) minutes = 525600 * 5;
    if (!minutes && type === 'exclusion') minutes = 24 * 60;
  }
  const reason = clean(req.body.reason, 200);
  const word = SANCTION_FR[type];
  if (type === 'kick' && !minutes) {
    // Expulsion simple : la personne peut revenir tout de suite
    log(req.user, 'kick', `${target.username}${reason ? ' : ' + reason : ''}`);
    notify(target.id, { type: 'kick', icon: '👢', title: 'Tu as été expulsé du chat', text: `${reasonText(reason)} Tu peux te reconnecter, mais respecte les règles.` });
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id);
    disconnectUser(target.id, 'kicked', reason || 'Tu as été expulsé du chat par la modération');
    return res.json({ ok: true, minutes: 0 });
  }
  const until = minutes ? now() + minutes * 60000 : 0;
  db.prepare('UPDATE users SET banned=1, ban_until=?, ban_kind=?, ban_reason=? WHERE id=?').run(until, type, reason, target.id);
  const everywhere = type === 'ban' && req.body.everywhere !== false ? Ident.banEverywhere(getUser(target.id), until, reason, req.user) : null; // 🔗 tous ses appareils
  const dur = minutes ? fmtDuration(minutes) : 'définitivement';
  log(req.user, type === 'ban' ? 'ban' : 'kick', `${target.username} ${word} ${dur}${reason ? ' : ' + reason : ''}`);
  const icon = { kick: '👢', exclusion: '🚪', ban: '⛔' }[type];
  notify(target.id, { type: type === 'ban' ? 'ban' : 'kick', icon, title: `Tu as été ${word} ${minutes ? 'pour ' + dur : dur}`, text: `${reasonText(reason)}${until ? ' Tu pourras revenir le ' + new Date(until).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }) + '.' : ''}`, important: true });
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id);
  disconnectUser(target.id, type === 'ban' ? 'banned' : 'kicked', banBlock(getUser(target.id)) || `Tu as été ${word}`);
  // 📣 tout le monde voit qui vient d'être banni, et pourquoi
  if (type === 'ban') io.emit('user_banned', { username: target.username, reason, dur: minutes ? dur : '' });
  emitToStaff('staff_alert', { text: `${icon} ${target.username} ${word} ${dur} par ${displayName(req.user)}` + (everywhere ? ` · 🔗 ${everywhere.devices} appareil(s), ${everywhere.ips} connexion(s)${everywhere.accounts.length ? ', + ' + everywhere.accounts.join(', ') : ''}` : '') });
  res.json({ ok: true, minutes, everywhere });
});

admin.post('/users/:id/kick', (req, res) => {
  const target = getUser(req.params.id);
  if (!canModerate(req.user, target)) return res.status(403).json({ error: 'Action non autorisée' });
  const reason = clean(req.body.reason, 200);
  log(req.user, 'kick', `${target.username}${reason ? ' : ' + reason : ''}`);
  notify(target.id, { type: 'kick', icon: '👢', title: 'Tu as été expulsé du chat', text: `${reasonText(reason)} Tu peux te reconnecter, mais respecte les règles.` });
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id); // il doit se reconnecter
  disconnectUser(target.id, 'kicked', reason || 'Tu as été expulsé du chat par la modération');
  res.json({ ok: true });
});

// ⚖️ Les sanctions en cours, et les lever (surtout quand elles ont été mises par erreur)
// Qui a sanctionné et quand : on retrouve la dernière ligne du journal pour ce pseudo
function lastSanctionLog(username, actions) {
  return db.prepare(`SELECT actor_name, created_at, details FROM logs WHERE action IN (${actions.map(() => '?').join(',')}) AND (details LIKE ? OR details LIKE ?) ORDER BY id DESC LIMIT 1`).get(...actions, username + ' %', username) || null;
}
admin.get('/sanctions', (req, res) => {
  const t = now(), out = [];
  for (const u of db.prepare('SELECT * FROM users WHERE banned=1 AND (ban_until=0 OR ban_until>?) ORDER BY id DESC LIMIT 300').all(t)) {
    const kind = /^🛡️/.test(u.ban_reason || '') ? 'shield' : /^🔗/.test(u.ban_reason || '') ? 'linked' : (u.ban_kind === 'exclusion' ? 'exclusion' : 'ban');
    const l = lastSanctionLog(u.username, ['ban', 'kick']);
    out.push({ type: 'account', kind, userId: u.id, username: u.username, avatar: u.avatar, color: u.color, reason: u.ban_reason || '', until: u.ban_until || 0, by: l?.actor_name || '', at: l?.created_at || 0, canLift: canModerate(req.user, u) });
  }
  for (const u of db.prepare('SELECT * FROM users WHERE muted_until>? ORDER BY muted_until DESC LIMIT 300').all(t)) {
    const l = lastSanctionLog(u.username, ['mute']);
    out.push({ type: 'mute', kind: 'mute', userId: u.id, username: u.username, avatar: u.avatar, color: u.color, reason: (l?.details || '').split(' : ').slice(1).join(' : '), until: u.muted_until, by: l?.actor_name || '', at: l?.created_at || 0, canLift: canModerate(req.user, u) });
  }
  for (const b of db.prepare('SELECT b.*, u.username, u.avatar, u.color, r.name AS room_name, r.slug FROM room_bans b JOIN users u ON u.id=b.user_id JOIN rooms r ON r.id=b.room_id WHERE b.until=0 OR b.until>? ORDER BY b.created_at DESC LIMIT 300').all(t)) {
    out.push({ type: 'room', kind: b.kind || 'ban', userId: b.user_id, roomId: b.room_id, room: b.room_name, username: b.username, avatar: b.avatar, color: b.color, reason: b.reason || '', until: b.until || 0, by: b.by_name || '', at: b.created_at || 0, canLift: canModerate(req.user, getUser(b.user_id)) });
  }
  // les avertissements des 30 derniers jours (on peut les annuler)
  const cancelled = new Set(db.prepare("SELECT details FROM logs WHERE action='warn_cancel' AND created_at>?").all(t - 31 * 86400000).map(l => (l.details.match(/^#(\d+)/) || [])[1]));
  for (const l of db.prepare("SELECT * FROM logs WHERE action='warn' AND created_at>? ORDER BY id DESC LIMIT 200").all(t - 30 * 86400000)) {
    if (cancelled.has(String(l.id))) continue;
    const [username, ...why] = (l.details || '').split(' : ');
    const u = getUserByName(username); if (!u) continue;
    out.push({ type: 'warn', kind: 'warn', logId: l.id, userId: u.id, username: u.username, avatar: u.avatar, color: u.color, reason: why.join(' : '), until: 0, by: l.actor_name, at: l.created_at, canLift: canModerate(req.user, u) });
  }
  res.json({ sanctions: out });
});
admin.post('/sanctions/lift', (req, res) => {
  const type = String(req.body.type || ''), target = getUser(req.body.userId);
  if (!target) return res.status(404).json({ error: 'Utilisateur introuvable' });
  if (!canModerate(req.user, target)) return res.status(403).json({ error: 'Tu ne peux pas lever une sanction de cette personne' });
  const mistake = !!req.body.mistake, note = clean(req.body.note, 200);
  const sorry = mistake ? ' C\'était une erreur de notre part : toutes nos excuses 🙏' : '';
  const extra = (note ? ` Message de l'équipe : « ${note} »` : '');
  const tag = mistake ? ' (sanction mise par erreur)' : '';
  if (type === 'account') {
    if (!target.banned) return res.status(400).json({ error: 'Cette personne n\'est plus sanctionnée' });
    const word = target.ban_kind === 'exclusion' ? 'exclusion' : 'bannissement';
    db.prepare("UPDATE users SET banned=0, ban_until=0, ban_reason='' WHERE id=?").run(target.id);
    Ident.unbanEverywhere(target, req.user);
    log(req.user, 'unban', `${target.username} : ${word} levé${tag}${note ? ' · ' + note : ''}`);
    notify(target.id, { type: 'unban', icon: '✅', title: `Ton ${word} a été levé`, text: `Tu peux revenir sur le chat.${sorry}${extra}`, important: true });
    if (mistake && req.body.announce) io.emit('user_unbanned', { username: target.username });
  } else if (type === 'mute') {
    db.prepare('UPDATE users SET muted_until=0 WHERE id=?').run(target.id);
    log(req.user, 'unmute', `${target.username} : parole rendue${tag}${note ? ' · ' + note : ''}`);
    notify(target.id, { type: 'unmute', icon: '🔊', title: 'Tu peux de nouveau parler', text: `La modération t'a rendu la parole.${sorry}${extra}`, data: { until: 0 } });
  } else if (type === 'room') {
    const room = getRoom(req.body.roomId);
    if (!room) return res.status(404).json({ error: 'Salon introuvable' });
    db.prepare('DELETE FROM room_bans WHERE room_id=? AND user_id=?').run(room.id, target.id);
    log(req.user, 'room_unban', `${target.username} débanni du salon ${room.name}${tag}${note ? ' · ' + note : ''}`);
    notify(target.id, { type: 'room_unban', icon: '✅', title: `Tu peux revenir dans « ${room.name} »`, text: `${displayName(req.user)} a levé ta sanction.${sorry}${extra}`, data: { slug: room.slug } });
    roomsChanged();
  } else if (type === 'warn') {
    const l = db.prepare("SELECT * FROM logs WHERE id=? AND action='warn'").get(req.body.logId);
    if (!l) return res.status(404).json({ error: 'Avertissement introuvable' });
    log(req.user, 'warn_cancel', `#${l.id} ${target.username} : avertissement annulé${tag}${note ? ' · ' + note : ''}`);
    notify(target.id, { type: 'unwarn', icon: '✅', title: 'Ton avertissement a été annulé', text: `Il ne compte plus.${sorry}${extra}` });
  } else return res.status(400).json({ error: 'Sanction inconnue' });
  refreshOnline(getUser(target.id));
  emitToStaff('staff_alert', { text: `✅ Sanction de ${target.username} levée par ${displayName(req.user)}${tag}`, url: '/admin#sanctions' });
  res.json({ ok: true });
});

admin.delete('/users/:id', requireRole('admin'), (req, res) => {
  const target = getUser(req.params.id);
  if (!canModerate(req.user, target)) return res.status(403).json({ error: 'Action non autorisée' });
  disconnectUser(target.id, 'kicked', 'Ton compte a été supprimé');
  deleteUserRecord(target);
  log(req.user, 'delete_user', target.username);
  res.json({ ok: true });
});

admin.post('/users/:id/reset-profile', (req, res) => {
  const target = getUser(req.params.id);
  if (!canModerate(req.user, target)) return res.status(403).json({ error: 'Action non autorisée' });
  removeUpload(target.avatar);
  removeUpload(target.banner);
  removeUpload(target.avatar_pending);
  for (const g of db.prepare('SELECT url FROM gallery WHERE user_id=?').all(target.id)) removeUpload(g.url);
  db.prepare('DELETE FROM gallery WHERE user_id=?').run(target.id);
  db.prepare("UPDATE users SET profile_fx='', profile_music='' WHERE id=?").run(target.id);
  db.prepare(`UPDATE users SET avatar='', avatar_pending='', avatar_ok=0, banner='', bio='', status_text='', status_emoji='', mood='', mood_text='', mood_day='', interests='[]', games='[]', socials='{}',
    name_effect='none', avatar_frame='none' WHERE id=?`).run(target.id);
  log(req.user, 'profile_reset', target.username);
  refreshOnline(getUser(target.id));
  notify(target.id, { type: 'profile_reset', icon: '🧹', title: 'Ton profil a été réinitialisé', text: 'Ta photo, ta bannière, ta bio et tes infos de profil ont été effacées par la modération car elles ne respectaient pas les règles.', important: true });
  res.json({ ok: true });
});

admin.get('/users/:id/messages', (req, res) => {
  const msgs = db.prepare(`SELECT m.*, r.name room FROM messages m JOIN rooms r ON r.id=m.room_id WHERE m.user_id=? ORDER BY m.id DESC LIMIT 50`).all(req.params.id);
  res.json({ messages: msgs.map(m => ({ id: m.id, room: m.room, content: m.content, createdAt: m.created_at })) });
});

// Salons
admin.get('/rooms', (req, res) => {
  res.json({ rooms: db.prepare('SELECT * FROM rooms ORDER BY owner_id IS NOT NULL, sort, id').all().map(roomOut) });
});
function roomInput(body) {
  const name = clean(body.name, 30);
  const slug = clean(body.slug || name, 30).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return { name, slug, description: clean(body.description, 120), icon: clean(body.icon, 4) || '💬', sort: parseInt(body.sort, 10) || 0, members_only: body.membersOnly ? 1 : 0, adult: body.adult ? 1 : 0 };
}
admin.post('/rooms', requireRole('admin'), (req, res) => {
  const r = roomInput(req.body);
  if (!r.name || !r.slug) return res.status(400).json({ error: 'Nom de salon requis' });
  if (db.prepare('SELECT 1 FROM rooms WHERE slug=?').get(r.slug)) return res.status(409).json({ error: 'Ce salon existe déjà' });
  db.prepare('INSERT INTO rooms (slug,name,description,icon,sort,members_only,adult,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(r.slug, r.name, r.description, r.icon, r.sort, r.members_only, r.adult, now());
  log(req.user, 'room_create', r.name);
  io.emit('rooms_changed');
  res.json({ ok: true });
});
admin.patch('/rooms/:id', requireRole('admin'), (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id=?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Salon introuvable' });
  const r = roomInput({ ...roomOut(room), ...req.body, slug: room.slug });
  db.prepare('UPDATE rooms SET name=?,description=?,icon=?,sort=?,members_only=?,adult=? WHERE id=?')
    .run(r.name, r.description, r.icon, r.sort, r.members_only, r.adult, room.id);
  log(req.user, 'room_edit', r.name);
  io.emit('rooms_changed');
  res.json({ ok: true });
});
admin.delete('/rooms/:id', requireRole('admin'), (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id=?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Salon introuvable' });
  if (db.prepare('SELECT COUNT(*) c FROM rooms').get().c <= 1) return res.status(400).json({ error: 'Il faut garder au moins un salon' });
  deleteRoom(room, req.user);
  res.json({ ok: true });
});
admin.delete('/rooms/:id/messages', requireRole('admin'), (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id=?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Salon introuvable' });
  const count = db.prepare('SELECT COUNT(*) c FROM messages WHERE room_id=?').get(room.id).c;
  db.prepare('DELETE FROM messages WHERE room_id=?').run(room.id);
  log(req.user, 'room_clear', `Salon ${room.name} vidé (${count} message(s) supprimé(s))`);
  io.to('room:' + room.slug).emit('room_cleared', { slug: room.slug });
  res.json({ ok: true });
});

// Messages
admin.get('/messages', (req, res) => {
  const q = '%' + clean(req.query.q, 60) + '%';
  const msgs = db.prepare(`SELECT m.*, u.username, r.name room FROM messages m JOIN users u ON u.id=m.user_id JOIN rooms r ON r.id=m.room_id
    WHERE m.content LIKE ? OR u.username LIKE ? ORDER BY m.id DESC LIMIT 100`).all(q, q);
  res.json({ messages: msgs.map(m => ({ id: m.id, userId: m.user_id, username: m.anon ? m.username + ' (👻 signé Modération)' : m.username, room: m.room, content: m.content, createdAt: m.created_at })) });
});
admin.delete('/messages/:id', (req, res) => {
  const m = db.prepare('SELECT m.*, r.slug, r.name room_name, u.username author FROM messages m JOIN rooms r ON r.id=m.room_id LEFT JOIN users u ON u.id=m.user_id WHERE m.id=?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Message introuvable' });
  db.prepare('DELETE FROM messages WHERE id=?').run(m.id);
  io.to('room:' + m.slug).emit('message_deleted', { id: m.id });
  log(req.user, 'message_delete', `Message de ${m.author || '?'} dans ${m.room_name} : « ${m.content} »`,
    { data: { author: m.author, authorId: m.user_id, room: m.room_name, content: m.content, kind: m.kind, media: m.media, sentAt: m.created_at } });
  if (m.user_id !== req.user.id) {
    const excerpt = m.content.length > 80 ? m.content.slice(0, 80) + '…' : m.content;
    notify(m.user_id, { type: 'message_deleted', icon: '🗑', title: 'Un de tes messages a été supprimé', text: `« ${excerpt} » — supprimé par la modération.` });
  }
  res.json({ ok: true });
});

// Signalements
admin.get('/reports', (req, res) => {
  const status = req.query.status === 'closed' ? 'closed' : 'open';
  const rows = db.prepare(`SELECT r.*, a.username reporter, t.username target FROM reports r
    LEFT JOIN users a ON a.id=r.reporter_id LEFT JOIN users t ON t.id=r.target_id WHERE r.status=? ORDER BY r.id DESC LIMIT 100`).all(status);
  res.json({ reports: rows.map(r => ({ id: r.id, reporter: r.reporter, target: r.target, targetId: r.target_id, reason: r.reason, status: r.status, createdAt: r.created_at })) });
});
admin.patch('/reports/:id', (req, res) => {
  const status = req.body.status === 'open' ? 'open' : 'closed';
  const rep = db.prepare('SELECT r.*, t.username target FROM reports r LEFT JOIN users t ON t.id=r.target_id WHERE r.id=?').get(req.params.id);
  if (!rep) return res.status(404).json({ error: 'Signalement introuvable' });
  db.prepare('UPDATE reports SET status=? WHERE id=?').run(status, rep.id);
  log(req.user, 'report_' + status, `#${rep.id}`);
  if (status === 'closed' && rep.status === 'open' && rep.reporter_id)
    notify(rep.reporter_id, { type: 'report_done', icon: '🛡️', title: 'Ton signalement a été traité', text: `Merci ! La modération a examiné ton signalement${rep.target ? ' concernant ' + rep.target : ''}.` });
  res.json({ ok: true });
});

// Candidatures de modérateur (admins)
admin.get('/applications', requireRole('admin'), (req, res) => {
  const rows = db.prepare(`SELECT a.*, u.username, u.color, u.age, u.gender, u.created_at user_created, u.role FROM mod_applications a JOIN users u ON u.id=a.user_id
    ORDER BY a.status='pending' DESC, a.created_at DESC LIMIT 100`).all();
  res.json({ applications: rows.map(a => ({ id: a.id, userId: a.user_id, username: a.username, color: a.color, age: a.age, gender: a.gender, memberSince: a.user_created, role: a.role,
    motivation: a.motivation, availability: a.availability, experience: a.experience, status: a.status, decidedBy: a.decided_by, decidedAt: a.decided_at, note: a.note, createdAt: a.created_at })) });
});
admin.post('/applications/:id', requireRole('admin'), (req, res) => {
  const a = db.prepare('SELECT * FROM mod_applications WHERE id=?').get(req.params.id);
  if (!a || a.status !== 'pending') return res.status(404).json({ error: 'Candidature déjà traitée ou introuvable' });
  const target = getUser(a.user_id);
  if (!target) return res.status(404).json({ error: 'Compte introuvable' });
  const accept = req.body.accept === true;
  const note = clean(req.body.note, 300);
  db.prepare('UPDATE mod_applications SET status=?, decided_by=?, decided_at=?, note=? WHERE id=?').run(accept ? 'accepted' : 'refused', req.user.username, now(), note, a.id);
  if (accept) {
    const lvl = Math.min(3, Math.max(1, parseInt(req.body.level, 10) || 1));
    if (!isStaff(target)) db.prepare("UPDATE users SET role='moderator', mod_level=? WHERE id=?").run(lvl, target.id);
    notify(target.id, { type: 'role', icon: '🎖️', title: `Candidature acceptée : tu es ${MOD_LEVELS[lvl].label} !`, text: modPowers(lvl) });
    refreshOnline(getUser(target.id));
  } else {
    notify(target.id, { type: 'role', icon: '🙋', title: 'Ta candidature de modérateur n\'a pas été retenue', text: (note ? 'Message de l\'équipe : ' + note + ' ' : '') + 'Tu peux faire 2 demandes par an.' });
  }
  log(req.user, 'application', `Candidature de ${target.username} ${accept ? 'acceptée ✅' : 'refusée ❌'}${note ? ' : ' + note : ''}`);
  res.json({ ok: true });
});

// Photos de profil à vérifier (tout le staff)
function pendingPhotos() { return db.prepare("SELECT COUNT(*) c FROM users WHERE avatar_pending<>''").get().c + db.prepare('SELECT COUNT(*) c FROM gallery WHERE ok=0').get().c; }
admin.get('/photos', (req, res) => {
  const rows = db.prepare("SELECT * FROM users WHERE avatar_pending<>'' ORDER BY last_seen DESC LIMIT 100").all();
  const gal = db.prepare('SELECT g.id, g.url, g.user_id, u.username, u.color FROM gallery g JOIN users u ON u.id=g.user_id WHERE g.ok=0 ORDER BY g.id LIMIT 100').all();
  res.json({ photos: rows.map(u => ({ id: u.id, username: u.username, color: u.color, role: u.role, isGuest: !!u.is_guest, current: u.avatar || '', pending: u.avatar_pending })),
    gallery: gal.map(g => ({ id: g.id, url: g.url, userId: g.user_id, username: g.username, color: g.color })) });
});
admin.post('/gallery/:gid', (req, res) => {
  const g = db.prepare('SELECT * FROM gallery WHERE id=?').get(parseInt(req.params.gid, 10));
  if (!g) return res.status(404).json({ error: 'Cette photo n\'existe plus' });
  const approve = req.body.approve !== false, u = getUser(g.user_id);
  if (approve) db.prepare('UPDATE gallery SET ok=1 WHERE id=?').run(g.id);
  else { removeUpload(g.url); db.prepare('DELETE FROM gallery WHERE id=?').run(g.id); }
  if (u) notify(u.id, approve ? { type: 'photo', icon: '✅', title: 'Ta photo de galerie est vérifiée ✓', text: 'Elle est maintenant visible sur ton profil.' } : { type: 'photo', icon: '❌', title: 'Une photo de ta galerie a été refusée', text: `Choisis une autre photo, respectueuse du règlement.${req.body.reason ? ' Raison : ' + clean(req.body.reason, 200) : ''}` });
  log(req.user, approve ? 'photo_ok' : 'photo_refused', `Photo de galerie de ${u?.username || '?'} ${approve ? 'vérifiée ✓' : 'refusée ❌'}`, { data: { image: g.url } });
  emitToStaff('photos_pending', { count: pendingPhotos() });
  res.json({ ok: true });
});
admin.post('/photos/:id', (req, res) => {
  const target = getUser(req.params.id);
  if (!target || !target.avatar_pending) return res.status(404).json({ error: 'Plus de photo à vérifier pour ce compte' });
  const approve = req.body.approve !== false;
  if (approve) {
    removeUpload(target.avatar);
    db.prepare("UPDATE users SET avatar=?, avatar_pending='', avatar_ok=1 WHERE id=?").run(target.avatar_pending, target.id);
    track(target.id, 'photo');
    notify(target.id, { type: 'photo', icon: '✅', title: 'Ta photo de profil est vérifiée ✓', text: 'Elle est maintenant visible par tout le monde, avec le badge V.' });
  } else {
    removeUpload(target.avatar_pending);
    db.prepare("UPDATE users SET avatar_pending='' WHERE id=?").run(target.id);
    notify(target.id, { type: 'photo', icon: '❌', title: 'Ta nouvelle photo de profil a été refusée', text: `Choisis une autre photo, respectueuse du règlement.${req.body.reason ? ' Raison : ' + clean(req.body.reason, 200) : ''}`, important: true });
  }
  log(req.user, approve ? 'photo_ok' : 'photo_refused', `Photo de profil de ${target.username} ${approve ? 'vérifiée ✓' : 'refusée ❌'}`, { data: { image: target.avatar_pending } });
  const updated = getUser(target.id);
  refreshOnline(updated);
  emitToUser(target.id, 'me_updated', selfUser(updated));
  emitToStaff('photos_pending', { count: pendingPhotos() });
  res.json({ ok: true });
});

// Réglages
admin.get('/settings', requireRole('admin'), (req, res) => res.json({ settings: getSettings() }));
admin.put('/settings', requireRole('admin'), (req, res) => {
  const b = req.body;
  if (b.announcement !== undefined) setSetting('announcement', clean(b.announcement, 300));
  if (b.bannedWords !== undefined) setSetting('bannedWords', clean(b.bannedWords, 2000));
  if (b.mediaVerify !== undefined) { setSetting('mediaVerify', b.mediaVerify ? '1' : '0'); roomsChanged(); io.emit('customs', { enabled: customsOn(), open: customsOpen(), media: mediaVerifyOn(), dayVisit: dayVisitOpen() }); }
  if (b.modBotEnabled !== undefined) setSetting('modBotEnabled', b.modBotEnabled ? '1' : '0');
  if (b.modBotWarnings !== undefined) setSetting('modBotWarnings', Math.min(10, Math.max(1, parseInt(b.modBotWarnings, 10) || 3)));
  if (b.modBotMuteMinutes !== undefined) setSetting('modBotMuteMinutes', Math.min(1440, Math.max(1, parseInt(b.modBotMuteMinutes, 10) || 5)));
  if (b.registrationOpen !== undefined) setSetting('registrationOpen', b.registrationOpen ? '1' : '0');
  if (b.googleOnly !== undefined) setSetting('googleOnly', b.googleOnly ? '1' : '0');
  if (b.minAge !== undefined) setSetting('minAge', Math.min(99, Math.max(13, parseInt(b.minAge, 10) || 18)));
  if (b.voiceEnabled !== undefined) setSetting('voiceEnabled', b.voiceEnabled ? '1' : '0');
  if (b.shieldEnabled !== undefined) setSetting('shieldEnabled', b.shieldEnabled ? '1' : '0');
  if (b.antiVpn !== undefined && ['off', 'flag', 'block'].includes(b.antiVpn)) setSetting('antiVpn', b.antiVpn);
  if (b.voiceMax !== undefined) setSetting('voiceMax', Math.min(30, Math.max(2, parseInt(b.voiceMax, 10) || 10)));
  if (b.micTimer !== undefined) { setSetting('micTimer', b.micTimer ? '1' : '0'); for (const slug of voice.keys()) { const m = voice.get(slug); for (const p of m.values()) p.micUntil = 0; emitVoiceState(slug); } }
  if (b.micStep !== undefined) setSetting('micStep', Math.min(120, Math.max(1, parseInt(b.micStep, 10) || 10)));
  // 🕵️ l'écoute du staff est invisible ou visible : c'est le super-admin qui décide
  if (b.staffListenHidden !== undefined && isSuper(req.user)) {
    setSetting('staffListenHidden', b.staffListenHidden ? '1' : '0');
    for (const [slug, m] of voice) { for (const p of m.values()) if (p.staffListen) p.hidden = staffHidden(); emitVoiceState(slug); }
  }
  if (b.userRoomsEnabled !== undefined) setSetting('userRoomsEnabled', b.userRoomsEnabled ? '1' : '0');
  if (b.tempRoomsEnabled !== undefined) setSetting('tempRoomsEnabled', b.tempRoomsEnabled ? '1' : '0');
  if (b.customsEnabled !== undefined) {
    const was = customsOn();
    setSetting('customsEnabled', b.customsEnabled ? '1' : '0');
    if (customsOn() !== was) {
      log(req.user, 'customs', customsOn() ? '🛂 Douane activée' : '🛂 Douane désactivée');
      io.emit('customs', { enabled: customsOn(), open: customsOpen(), media: mediaVerifyOn(), dayVisit: dayVisitOpen() });
      for (const [id] of online) {
        const ok = isVerified(getUser(id));
        if (!ok) sendToCustoms(id);
        emitToUser(id, 'verified_state', { verified: ok });
      }
      roomsChanged();
      schedulePresence();
    }
  }
  if (b.tempRoomMinutes !== undefined) setSetting('tempRoomMinutes', Math.min(1440, Math.max(1, parseInt(b.tempRoomMinutes, 10) || 5)));
  if (b.maxUserRooms !== undefined) setSetting('maxUserRooms', Math.min(20, Math.max(0, parseInt(b.maxUserRooms, 10) || 0)));
  if (getSettings().voiceEnabled !== '1') for (const [slug] of voice) for (const p of voiceList(slug)) leaveVoiceBySocket(p.socketId, 'Le vocal a été désactivé');
  log(req.user, 'settings', 'Réglages mis à jour');
  io.emit('announcement', { text: getSettings().announcement });
  res.json({ settings: getSettings() });
});

// Radios
function stationInput(b) {
  const url = clean(b.url, 500);
  return { name: clean(b.name, 40), url, genre: clean(b.genre, 40), icon: clean(b.icon, 4) || '📻', sort: parseInt(b.sort, 10) || 0 };
}
const validStream = st => st.name && /^https?:\/\//i.test(st.url);
admin.get('/stations', requireRole('admin'), (req, res) => {
  res.json({ stations: db.prepare('SELECT * FROM stations ORDER BY sort, id').all(), checking });
});
admin.post('/stations/check', requireRole('admin'), async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number) : null;
  const report = await checkStations({ repair: req.body.repair !== false, actor: req.user, ids });
  if (report.busy) return res.status(409).json({ error: 'Une vérification est déjà en cours, patiente un peu' });
  res.json({ report });
});
admin.post('/stations', requireRole('admin'), (req, res) => {
  const st = stationInput(req.body);
  if (!validStream(st)) return res.status(400).json({ error: 'Nom et lien du flux (http/https) obligatoires' });
  db.prepare('INSERT INTO stations (name,url,genre,icon,sort) VALUES (?,?,?,?,?)').run(st.name, st.url, st.genre, st.icon, st.sort);
  log(req.user, 'station_create', st.name);
  io.emit('stations_changed');
  res.json({ ok: true });
});
admin.patch('/stations/:id', requireRole('admin'), (req, res) => {
  const cur = db.prepare('SELECT * FROM stations WHERE id=?').get(req.params.id);
  if (!cur) return res.status(404).json({ error: 'Radio introuvable' });
  const st = stationInput({ ...cur, ...req.body });
  if (!validStream(st)) return res.status(400).json({ error: 'Nom et lien du flux (http/https) obligatoires' });
  db.prepare("UPDATE stations SET name=?,url=?,genre=?,icon=?,sort=?, status=CASE WHEN url=? THEN status ELSE 'unknown' END WHERE id=?").run(st.name, st.url, st.genre, st.icon, st.sort, st.url, cur.id);
  log(req.user, 'station_edit', st.name);
  io.emit('stations_changed');
  res.json({ ok: true });
});
admin.delete('/stations/:id', requireRole('admin'), (req, res) => {
  const cur = db.prepare('SELECT * FROM stations WHERE id=?').get(req.params.id);
  if (!cur) return res.status(404).json({ error: 'Radio introuvable' });
  db.prepare('DELETE FROM stations WHERE id=?').run(cur.id);
  db.prepare('UPDATE rooms SET station_id=NULL WHERE station_id=?').run(cur.id);
  log(req.user, 'station_delete', cur.name);
  io.emit('stations_changed');
  roomsChanged();
  res.json({ ok: true });
});

admin.post('/broadcast', (req, res) => {
  const text = clean(req.body.text, 300);
  if (!text) return res.status(400).json({ error: 'Message vide' });
  io.emit('broadcast', { text, from: req.user.username });
  log(req.user, 'broadcast', text);
  res.json({ ok: true });
});

admin.put('/site', requireRole('superadmin'), (req, res) => {
  const b = req.body;
  const limits = { siteName: 40, siteDomain: 60, heroTitle: 120, heroText: 400, footerText: 120, historyContent: 20000, rulesContent: 20000 };
  for (const [k, max] of Object.entries(limits)) {
    if (b[k] === undefined) continue;
    const v = k.endsWith('Content') || k === 'heroText' ? cleanMultiline(b[k], max) : clean(b[k], max);
    if (k === 'siteName' && v.length < 2) return res.status(400).json({ error: 'Nom du site trop court' });
    setSetting(k, v);
  }
  for (const k of ['colorViolet', 'colorRose', 'colorGold', 'colorRoomPerm', 'colorRoomTemp']) if (/^#[0-9a-f]{6}$/i.test(b[k] || '')) setSetting(k, b[k]);
  if (b.theme !== undefined && (b.theme === 'auto' || b.theme === 'none' || THEMES.includes(b.theme))) setSetting('theme', b.theme);
  if (b.maxAccounts !== undefined) setSetting('maxAccounts', Math.min(20, Math.max(0, parseInt(b.maxAccounts, 10) || 0)));
  log(req.user, 'site', 'Contenu du site modifié');
  io.emit('site_changed', { site: siteInfo() });
  res.json({ site: siteInfo() });
});

const logOut = (l, withIp) => ({ id: l.id, actorId: l.actor_id, actor: l.actor_name, action: l.action, details: l.details, category: l.category || 'system',
  ip: withIp ? l.ip : undefined, data: typeof l.data === 'string' ? parseJSON(l.data, {}) : (l.data || {}), createdAt: l.created_at });
// ---------- Sauvegardes (super-admin) ----------
// Membres inscrits + rôles (+ réglages du site) dans un fichier, et restauration depuis ce fichier.
const BACKUP_DIR = path.join(dataDir, 'backups');
fs.mkdirSync(BACKUP_DIR, { recursive: true });
const USER_FIELDS = ['username', 'password_hash', 'gender', 'age', 'city', 'bio', 'color', 'role', 'created_at', 'last_seen', 'banned', 'ban_reason',
  'banner_style', 'accent', 'name_effect', 'avatar_frame', 'status_emoji', 'status_text', 'interests', 'games', 'socials', 'show_age', 'show_city',
  'birth_day', 'birth_month', 'show_birthday', 'device_id', 'signup_ip', 'avatar', 'banner', 'mod_level', 'ban_until', 'ban_kind', 'google_id', 'google_email', 'email'];
function exportData() {
  const users = db.prepare('SELECT * FROM users WHERE is_guest=0 ORDER BY id').all().map(u => {
    const o = {};
    for (const k of USER_FIELDS) o[k] = u[k] ?? null;
    return o;
  });
  const settings = getSettings();
  return { app: 'The Paradise', version: 1, exportedAt: new Date().toISOString(), counts: { users: users.length }, users, settings };
}
// ---------- 📧 Suivi des adresses e-mail (super-admin seulement) ----------
admin.get('/emails', requireRole('superadmin'), (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 60);
  const rows = db.prepare(`SELECT id, username, email, google_id, role, banned, verified, created_at, last_seen, is_guest FROM users
    WHERE is_guest=0 ${q ? "AND (lower(username) LIKE ? OR email LIKE ?)" : ''} ORDER BY created_at DESC LIMIT 1000`).all(...(q ? ['%' + q + '%', '%' + q + '%'] : []));
  const dup = new Map();
  for (const r of db.prepare("SELECT email, COUNT(*) c FROM users WHERE email<>'' GROUP BY email HAVING c>1").all()) dup.set(r.email, r.c);
  const total = db.prepare('SELECT COUNT(*) c FROM users WHERE is_guest=0').get().c;
  const withEmail = db.prepare("SELECT COUNT(*) c FROM users WHERE is_guest=0 AND email<>''").get().c;
  const google = db.prepare("SELECT COUNT(*) c FROM users WHERE is_guest=0 AND google_id<>''").get().c;
  log(req.user, 'emails', `📧 Consultation de la liste des adresses e-mail${q ? ` (recherche « ${q} »)` : ''}`);
  res.json({ total, withEmail, google, rows: rows.map(r => ({ id: r.id, username: r.username, email: r.email, google: !!r.google_id, role: r.role, banned: !!r.banned,
    createdAt: r.created_at, lastSeen: r.last_seen, dup: r.email ? dup.get(r.email) || 0 : 0, online: online.has(r.id) })) });
});
admin.get('/emails.csv', requireRole('superadmin'), (req, res) => {
  const rows = db.prepare("SELECT username, email, google_id, role, created_at, last_seen FROM users WHERE is_guest=0 AND email<>'' ORDER BY created_at DESC").all();
  const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const d = t => (t ? new Date(t).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }) : '');
  const csv = '\ufeff' + ['Pseudo;E-mail;Google;Rôle;Inscription;Dernière visite', ...rows.map(r => [r.username, r.email, r.google_id ? 'oui' : 'non', r.role, d(r.created_at), d(r.last_seen)].map(esc).join(';'))].join('\r\n');
  log(req.user, 'emails', `📧 Export des adresses e-mail (${rows.length})`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="the-paradise-emails.csv"');
  res.send(csv);
});

admin.get('/backup/info', requireRole('superadmin'), (req, res) => {
  const counts = {};
  for (const r of db.prepare("SELECT role, COUNT(*) c FROM users WHERE is_guest=0 GROUP BY role").all()) counts[r.role] = r.c;
  const auto = fs.readdirSync(BACKUP_DIR).filter(f => /^auto-.+\.(db|json)$/.test(f)).sort().reverse()
    .map(f => ({ name: f, size: fs.statSync(path.join(BACKUP_DIR, f)).size, date: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs }));
  res.json({ counts, total: Object.values(counts).reduce((a, b) => a + b, 0), auto });
});
admin.get('/backup/users', requireRole('superadmin'), (req, res) => {
  const data = exportData();
  log(req.user, 'backup', `Sauvegarde téléchargée (${data.users.length} membres)`);
  res.setHeader('Content-Disposition', `attachment; filename="sauvegarde-membres-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(data);
});
admin.get('/backup/db', requireRole('superadmin'), async (req, res) => {
  const file = path.join(BACKUP_DIR, `manuel-${Date.now()}.db`);
  try {
    await db.backup(file);
    log(req.user, 'backup', 'Sauvegarde complète de la base téléchargée');
    res.download(file, `sauvegarde-complete-${new Date().toISOString().slice(0, 10)}.db`, () => fs.unlink(file, () => {}));
  } catch (e) { res.status(500).json({ error: 'Sauvegarde impossible : ' + e.message }); }
});
admin.get('/backup/auto/:name', requireRole('superadmin'), (req, res) => {
  const name = path.basename(String(req.params.name));
  if (!/^auto-.+\.(db|json)$/.test(name) || !fs.existsSync(path.join(BACKUP_DIR, name))) return res.status(404).json({ error: 'Sauvegarde introuvable' });
  res.download(path.join(BACKUP_DIR, name));
});
admin.post('/backup/import', requireRole('superadmin'), (req, res) => {
  const b = req.body || {};
  if (!Array.isArray(b.users)) return res.status(400).json({ error: 'Fichier de sauvegarde invalide' });
  const withRoles = req.body.options?.roles !== false;
  const withSettings = !!req.body.options?.settings;
  const report = { created: 0, updated: 0, skipped: 0 };
  const insert = db.prepare(`INSERT INTO users (${USER_FIELDS.join(',')}) VALUES (${USER_FIELDS.map(() => '?').join(',')})`);
  const tx = db.transaction(() => {
    for (const raw of b.users) {
      const name = clean(raw?.username, 20);
      if (!USERNAME_RE.test(name) || !raw.password_hash || !/^\$2[aby]\$/.test(String(raw.password_hash))) { report.skipped++; continue; }
      const role = ROLES.includes(raw.role) ? raw.role : 'user';
      // Les images ne sont pas dans le fichier : on garde le lien seulement si l'image existe encore sur ce serveur
      const img = v => (v && String(v).startsWith('/uploads/') && fs.existsSync(path.join(uploadDir, path.basename(v))) ? v : '');
      const DEF = { mod_level: 1, ban_until: 0, ban_kind: 'ban', gender: 'x', color: '#8b6cff', banned: 0, show_age: 1, show_city: 1, show_birthday: 1, birth_day: 0, birth_month: 0, interests: '[]', games: '[]', socials: '{}',
        banner_style: 'aurora', accent: '#ff5fa2', name_effect: 'none', avatar_frame: 'none', bio: '', city: '', ban_reason: '', status_emoji: '', status_text: '', device_id: '', signup_ip: '' };
      const vals = () => USER_FIELDS.map(k => {
        if (k === 'username') return name;
        if (k === 'role') return withRoles ? role : 'user';
        if (k === 'avatar' || k === 'banner') return img(raw[k]);
        if (k === 'created_at') return Number(raw.created_at) || now();
        if (k === 'gender') return GENDERS.includes(raw.gender) ? raw.gender : 'x';
        const v = raw[k] ?? DEF[k] ?? null;
        return typeof v === 'object' && v !== null ? JSON.stringify(v) : v;
      });
      const existing = getUserByName(name);
      if (!existing || existing.is_guest) {
        if (existing) deleteUserRecord(existing);
        try { insert.run(...vals()); report.created++; } catch (e) { report.skipped++; }
      } else {
        // Compte déjà présent : on remet son rôle (sans jamais retirer le super-admin qui restaure)
        if (withRoles && existing.id !== req.user.id && existing.role !== role) {
          db.prepare('UPDATE users SET role=? WHERE id=?').run(role, existing.id);
          report.updated++;
        } else report.skipped++;
      }
    }
    if (withSettings && b.settings && typeof b.settings === 'object') {
      for (const [k, v] of Object.entries(b.settings)) if (typeof v === 'string' && v.length < 25000) setSetting(k, v);
    }
  });
  tx();
  for (const e of online.values()) refreshOnline(getUser(e.user.id) || e.user);
  log(req.user, 'backup', `Restauration : ${report.created} créé(s), ${report.updated} rôle(s) remis, ${report.skipped} ignoré(s)${withSettings ? ', réglages du site restaurés' : ''}`);
  if (withSettings) io.emit('site_changed', { site: siteInfo() });
  res.json({ report });
});
// Sauvegarde automatique chaque jour sur le serveur (on garde les 14 dernières)
async function autoBackup() {
  try {
    const day = new Date().toISOString().slice(0, 10);
    const dbFile = path.join(BACKUP_DIR, `auto-${day}.db`);
    if (!fs.existsSync(dbFile)) {
      await db.backup(dbFile);
      fs.writeFileSync(path.join(BACKUP_DIR, `auto-${day}-membres.json`), JSON.stringify(exportData()));
    }
    const olds = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('auto-')).sort().reverse();
    const days = [...new Set(olds.map(f => f.slice(5, 15)))];
    for (const f of olds) if (!days.slice(0, 14).includes(f.slice(5, 15))) fs.unlink(path.join(BACKUP_DIR, f), () => {});
  } catch (e) { console.error('Sauvegarde automatique impossible :', e.message); }
}
setTimeout(autoBackup, 20000).unref();
setInterval(autoBackup, 6 * 3600 * 1000).unref();

admin.get('/logs', (req, res) => {
  const where = [], args = [];
  if (req.query.category && req.query.category !== 'all') { where.push('category=?'); args.push(String(req.query.category)); }
  if (req.query.q) { where.push('(details LIKE ? OR actor_name LIKE ?)'); const q = '%' + clean(req.query.q, 60) + '%'; args.push(q, q); }
  const before = parseInt(req.query.before, 10);
  if (before) { where.push('id<?'); args.push(before); }
  const after = parseInt(req.query.after, 10);
  if (after) { where.push('id>?'); args.push(after); }
  const rows = db.prepare(`SELECT * FROM logs ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 100`).all(...args);
  const counts = {};
  for (const r of db.prepare('SELECT category, COUNT(*) c FROM logs WHERE created_at>? GROUP BY category').all(now() - 24 * 3600 * 1000)) counts[r.category] = r.c;
  res.json({ logs: rows.map(l => logOut(l, isSuper(req.user))), counts, more: rows.length === 100 });
});

app.use('/api/admin', admin);

// Mini-jeux (scores, classements, parties à deux)
// 💰 Les mini-jeux rapportent des pièces : plus tu joues bien, plus tu gagnes (8 parties payées par jeu et par jour)
const SOLO_PAY = {
  serpent: s => 3 + Math.min(17, Math.floor(s / 30)), demineur: s => (s <= 60 ? 20 : s <= 180 ? 12 : 6), memory: s => (s <= 14 ? 20 : s <= 22 ? 12 : 6),
  pendu: s => 3 + Math.min(17, s * 2), taquin: s => (s <= 80 ? 20 : s <= 200 ? 12 : 6), reflexes: s => (s <= 250 ? 15 : s <= 350 ? 10 : 5),
  quiz: s => 3 + Math.min(17, Math.floor(s / 10)), bowling: s => 3 + Math.min(27, Math.floor(s / 8)), billard: s => (s <= 12 ? 25 : s <= 20 ? 15 : 8),
  flechettes: s => 3 + Math.min(27, Math.floor(s / 25)),
};
const SOLO_NAMES = { serpent: '🐍 Serpent', demineur: '💣 Démineur', memory: '🃏 Memory', pendu: '🔤 Pendu', taquin: '🧩 Taquin', reflexes: '⚡ Réflexes', quiz: '❓ Quiz', bowling: '🎳 Bowling', billard: '🎱 Billard', flechettes: '🎯 Fléchettes' };
const Games = require('./games')({ onScore: (uid, game, score, record) => {
    track(uid, 'game');
    if (game === 'cache') return Coins.earnCapped(uid, 'cache', 15, '🔍 Objets cachés : tout trouvé !', 5);
    const base = (SOLO_PAY[game] || (() => 3))(score) + (record ? 5 : 0);
    return Coins.earnCapped(uid, 'solo_' + game, base, `${SOLO_NAMES[game] || '🎮 Mini-jeu'} : ${record ? 'nouveau record !' : 'partie terminée'}`, 8);
  },
  onResult: (uid, game, res) => { track(uid, res === 'win' ? 'game_win' : 'game'); return Coins.earnCapped(uid, 'duel_' + game + '_' + res, res === 'win' ? 15 : res === 'draw' ? 6 : 3, res === 'win' ? '🏆 Victoire en duel' : res === 'draw' ? '🤝 Égalité en duel' : '🎮 Partie en duel', res === 'win' ? 10 : 5); }, app, io, db, auth, getUser, publicUser, online: null, emitToUser: (...a) => emitToUser(...a), isBlocked, isVerified: u => isVerified(u), isMutedBy, visibleOnline: (...a) => visibleOnline(...a), log, tooMany });
// 🎯 Fléchettes : une victoire contre le robot rapporte des pièces (selon son niveau, 5 victoires payées par jour)
app.post('/api/games/darts-win', auth, (req, res) => {
  const pay = { debutant: 5, amateur: 12, pro: 25, champion: 50 }[req.body?.level];
  if (!pay || req.user.is_guest) return res.json({ gain: 0 });
  if (tooMany('dartswin:' + req.user.id, 12, 60 * 60 * 1000)) return res.json({ gain: 0 });
  track(req.user.id, 'game_win');
  res.json({ gain: Coins.earnCapped(req.user.id, 'darts_win_' + req.body.level, pay, '🎯 Victoire aux fléchettes contre le robot', 5) });
});
app.get('/jeux', (req, res) => res.redirect('/chat#jeux'));

// Pages
app.get('/chat', (req, res) => sendPage(res, 'chat.html'));
app.get('/admin', (req, res) => sendPage(res, 'admin.html'));
app.get('/staff', (req, res) => res.redirect('/admin'));
app.get(['/histoire', '/reglement', '/contact'], (req, res) => sendPage(res, 'page.html'));

// ---------- Temps réel ----------
// online : userId -> { user, sockets:Set, room }
const online = new Map();
const recentLeave = new Map(); // userId -> { room, timer } : départ pas encore annoncé
const Jukebox = require('./jukebox')({ app, io, auth, isStaff, tooMany, log, getOnline: () => online });
const TvBot = require('./tvbot')({ app, io, auth, isStaff, isVerified: u => isVerified(u), tooMany, log, getOnline: () => online, dataDir });
// 💰 Les Paradise Coins (pendant une soirée, les jeux rapportent le double)
const Coins = require('./coins')({ db, emitToUser: (...a) => emitToUser(...a), notify: (...a) => notify(...a), getUser: id => getUser(id), multiplier: () => (Events.isLive() ? 2 : 1), log: (...a) => log(...a),
  // 💰 on passe un palier de pièces : le badge change tout de suite à côté du pseudo
  onBalance: (uid, coins) => { const t = coinTier(coins), k = 'tier:' + uid; if (tierSeen.get(k) === t) return; const first = !tierSeen.has(k); tierSeen.set(k, t); if (!first) { const u = getUser(uid); if (u) refreshOnline(u); } } });
const tierSeen = new Map();
// 🎯 Quêtes, succès et niveaux
const Progress = require('./progress')({ db, earn: (...a) => Coins.earn(...a), notify: (...a) => notify(...a), emitToUser: (...a) => emitToUser(...a), getUser: id => getUser(id), onBadge: uid => { const u = getUser(uid); if (u) refreshOnline(u); io.emit('badges', { userId: uid, badges: Progress.shown(uid) }); } });
badgesOf = uid => { try { return Progress.shown(uid); } catch (e) { return []; } };
const track = (...a) => { try { Progress.track(...a); } catch (e) { console.error('progress', e.message); } };
// 🐾 Les animaux de compagnie
const Pets = require('./pets')({ db, coins: Coins, notify: (...a) => notify(...a), track, onChange: uid => Island.refreshPet(uid) });
// 🏙️ Les boutiques de la Ville (on entre dedans pour de vrai)
function sendPmAs(from, to, content) {
  const info = db.prepare('INSERT INTO private_messages (from_id,to_id,content,created_at,kind,media,duration) VALUES (?,?,?,?,?,?,?)').run(from, to, content, now(), 'text', '', 0);
  const m = pmOut({ id: info.lastInsertRowid, from_id: from, to_id: to, content, created_at: now(), is_read: 0, kind: 'text', media: '', duration: 0 });
  const fu = publicUser(getUser(from));
  emitToUser(to, 'pm', { ...m, fromUser: fu }); emitToUser(from, 'pm', { ...m, fromUser: fu });
}
const City = require('./city')({ onEat: (uid, name, emoji) => Needs?.consume(uid, name, emoji), db, coins: Coins, pets: Pets, getUser: id => getUser(id), publicUser: u => publicUser(u), notify: (...a) => notify(...a), emitToUser: (...a) => emitToUser(...a),
  areFriends: (a, b) => friendRow(a, b)?.status === 'accepted', isBlocked, throttled: (...a) => throttled(...a), track, filterWords: t => filterWords(t), sendPm: sendPmAs });
City.routes(app, auth);
// 🧍 Les personnages de l'Île
const Looks = require('./looks')({ db, coins: Coins, onChange: uid => Island.refreshPet(uid) });
// 👗 Le magasin de vêtements 3D : la tenue du personnage 3D (Ville, complexe, bowling, laser game)
var Outfits = require('./outfits')({ db, coins: Coins, onChange: uid => { try { Island.refreshPet(uid); } catch (e) {} try { Casino.refreshOutfit(uid); } catch (e) {} } });
Outfits.routes(app, auth);
// 🔑 Mot de passe oublié (lien par e-mail, ou demande à l'équipe)
const PassReset = require('./passreset')({ db, bcrypt, getUser: id => getUser(id), getUserByName: n => getUserByName(n), tooMany: (...a) => tooMany(...a), emitToStaff: (...a) => emitToStaff(...a), log: (...a) => log(...a), createSession: (...a) => createSession(...a), publicUser: u => publicUser(u), isSuper: u => isSuper(u), rank: u => rank(u), banBlock: u => banBlock(u) });
// 📧 Nouvel inscrit alors qu'aucun membre du staff n'est connecté : un e-mail part sur la boîte du site (1 e-mail max toutes les 15 min, qui regroupe les inscrits)
const SIGNUP_MAIL_TO = () => process.env.STAFF_ALERT_EMAIL || 'theparadise.js@gmail.com', SIGNUP_MAIL_GAP = 15 * 60 * 1000;
const signupQueue = []; let signupLastMail = 0, signupTimer = null;
const staffOnline = () => [...online.values()].some(e => e.user && isStaff(getUser(e.user.id) || e.user));
function signupMailAlert(uid, via) {
  const u = getUser(uid);
  if (!u || u.is_guest || staffOnline()) return;
  signupQueue.push({ name: u.username, age: u.age, city: u.city || '', via, at: now() });
  if (!signupTimer) signupTimer = setTimeout(flushSignupMail, Math.max(3000, signupLastMail + SIGNUP_MAIL_GAP - now()));
}
function flushSignupMail() {
  signupTimer = null;
  const list = signupQueue.splice(0);
  if (!list.length || staffOnline()) return; // quelqu'un du staff s'est connecté entre-temps : il a l'alerte sur le site
  signupLastMail = now();
  const site = getSettings().siteName || 'The Paradise';
  const hm = t => new Date(t).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  const lines = list.map(x => `• ${x.name} (${x.age} ans${x.city ? ', ' + x.city : ''}${x.via ? ', ' + x.via : ''}) à ${hm(x.at)}`);
  const subject = list.length === 1 ? `🆕 ${list[0].name} vient de s'inscrire sur ${site}` : `🆕 ${list.length} nouveaux inscrits sur ${site}`;
  const text = `Aucun membre du staff n'est connecté en ce moment.\n\n${lines.join('\n')}\n\n${customsOn() ? (list.length === 1 ? 'Il attend sa vérification' : 'Ils attendent leur vérification') + ' dans le salon Vérification 🛂.\n\n' : ''}https://theparadise.fr/chat.html`;
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = esc(text).replace(/\n/g, '<br>');
  if (process.env.MAIL_LOG === '1' && process.env.NODE_ENV !== 'production') return console.log(`📧 [MAIL_LOG] à ${SIGNUP_MAIL_TO()} : ${subject}\n${text}`);
  if (!PassReset.mailOn()) return console.error('📧 alerte inscription : envoi d\'e-mails pas réglé sur Render');
  PassReset.sendMail(SIGNUP_MAIL_TO(), subject, html, text).catch(() => {});
}
var EmailCode = require('./emailcode')({ app, auth, db, getUser: id => getUser(id), sendMail: (...a) => PassReset.sendMail(...a), mailOn: () => PassReset.mailOn(), cleanEmail: e => cleanEmail(e), tooMany: (...a) => tooMany(...a), refresh: id => { const u = getUser(id); if (u) refreshOnline(u); } }); // 🔞 la vérification par e-mail (code à 4 chiffres)
PassReset.routes(app, admin, requireRole);
// ✈️ Le vol pour The Paradise à la connexion (la personne écrit elle-même sa ville, pas de géolocalisation)
require('./flight')().routes(app, auth);
// 🕯️ En mémoire de Jérôme : les bougies allumées par les visiteurs (une par appareil et par jour)
app.get('/api/candles', (req, res) => res.json({ count: parseInt(getSettings().jeromeCandles || '0', 10) || 0 }));
app.post('/api/candles', (req, res) => {
  const key = 'candle:' + (req.cookies.lc_dev || req.ip) + ':' + new Date().toDateString();
  let count = parseInt(getSettings().jeromeCandles || '0', 10) || 0;
  if (tooMany(key, 1, 24 * 3600 * 1000)) return res.json({ count, already: true });
  count++; setSetting('jeromeCandles', String(count)); res.json({ count });
});
// 🔧 Le Garage Paradise : peinture, néons et jantes de la voiture 3D
const Garage = require('./garage')({ db, coins: Coins, emitToUser: (...a) => emitToUser(...a), onChange: uid => { try { Island.refreshPet(uid); } catch (e) {} } });
require('./missions')({ app, auth, coins: Coins }); // 💼 les missions de la Ville (taxi, VTC, livraisons, petits boulots…)
Garage.routes(app, auth);
const reward = (id, key, ...rest) => {
  // les jeux comptent aussi pour les quêtes du jour et les succès
  const kind = /^win_/.test(key) ? 'game_win' : /^play_/.test(key) ? 'game' : key === 'bf_win' || key === 'bf_bot' ? 'babyfoot_win' : key === 'bf_play' ? 'babyfoot' : null;
  if (kind) track(id, kind);
  return Coins.earnCapped(id, key, ...rest);
};
const Wheel = require('./wheel')({ io, reward, getOnline: () => online, notify: (...a) => notify(...a), notifyLive: (...a) => notifyLive(...a) });
const BlindTest = require('./blindtest')({ io, db, reward, getOnline: () => online, ytSearch: Jukebox.playableSearch, catalogs: Jukebox.catalogs, notify: (...a) => notify(...a), notifyLive: (...a) => notifyLive(...a) });
const Sommet = require('./sommet')({ io, db, reward, getOnline: () => online, notify: (...a) => notify(...a), notifyLive: (...a) => notifyLive(...a) });
const Paroles = require('./paroles')({ io, db, reward, getOnline: () => online, ytSearch: Jukebox.playableSearch, isStaff: u => isStaff(u), notify: (...a) => notify(...a), notifyLive: (...a) => notifyLive(...a) });
const MotDor = require('./motdor')({ io, db, reward, getOnline: () => online, notify: (...a) => notify(...a), notifyLive: (...a) => notifyLive(...a) });
const Bingo = require('./bingo')({ io, db, coins: Coins, track, getOnline: () => online, notify: (...a) => notify(...a), notifyLive: (...a) => notifyLive(...a), log: (...a) => log(...a) }); // 🎱 le Bingo
const Talkie = require('./talkie')({ io });
const Island = require('./island')({ io, db, modScan: t => modScan(t), isStaff: u => isStaff(u), getUser: id => getUser(id), notify: (...a) => notify(...a), throttled: (...a) => throttled(...a), areFriends: (a, b) => friendRow(a, b)?.status === 'accepted', search: (q, max) => Jukebox.playableSearch(q, max), isEmbeddable: id => Jukebox.isEmbeddable(id), emitToUser: (...a) => emitToUser(...a), isOnline: id => online.has(id), coins: Coins, track, petOf: id => Pets.mini(id), lookOf: id => ({ ...Looks.get(id), outfit: Outfits.of(id), deco: Outfits.deco(id), car: Garage.get(id) }), onMove: (...a) => CityGames.onMove(...a) });
// 🗺️🏁 La chasse au trésor et les courses de la Ville
const generalBot = (content, icon = '🏙️', name = 'La Ville') => io.to('room:general').emit('message', { room: 'general', id: 'city' + now() + Math.random().toString(36).slice(2, 6), userId: 0, username: name, color: '#c64dff', gender: 'x', role: 'bot', avatar: '', bot: true, botIcon: icon, content, createdAt: now(), kind: 'text' });
const CityGames = require('./citygames')({ db, io, coins: Coins, notify: (...a) => notify(...a), track, getUser: id => getUser(id), island: Island, emitToUser: (...a) => emitToUser(...a), botSay: t => generalBot(t), throttled: (...a) => throttled(...a) });
CityGames.routes(app, auth);
// 🔫 Le Laser Game : parties en équipes (Rouges contre Bleus), 3 cartes, robots
const LaserGame = require('./lasergame')({ outfitOf: id => Outfits.of(id), decoOf: id => Outfits.deco(id), io, coins: Coins, track });
// 🎳 Le Bowling en 3D (pistes à part, seul, entre amis ou contre les soldats)
const Clips = require('./clips')({ db, app, io, auth, coins: Coins, search: (q, max) => Jukebox.playableSearch(q, max), notify: (...a) => notify(...a), modScan: t => modScan(t), getUser: id => getUser(id), isStaff: u => isStaff(u), isVerified: u => isVerified(u), uploadDir, tooMany: (...a) => tooMany(...a), log: (...a) => log(...a), online, isEmbeddable: id => Jukebox.isEmbeddable(id) }); // 🎬 clips et 🔴 lives
const Bowling = require('./bowling')({ outfitOf: id => Outfits.of(id), decoOf: id => Outfits.deco(id), io, coins: Coins, track, search: q => Jukebox.playableSearch(q), isEmbeddable: id => Jukebox.isEmbeddable(id), modScan: t => modScan(t) });
const Concert = require('./concert')({ io, search: q => Jukebox.playableSearch(q), isEmbeddable: id => Jukebox.isEmbeddable(id), modScan: t => modScan(t), isStaff: u => isStaff(u) }); // 🎤 le grand concert de la plage
// 🖥️ « Mon écran » : musique choisie par chacun, pour lui seul (recherche YouTube côté serveur)
app.get('/api/screen/music', auth, async (req, res) => {
  const q = clean(req.query.q, 80);
  if (!q) return res.json({ results: [] });
  if (tooMany('screen:' + req.user.id, 20, 60 * 1000)) return res.status(429).json({ error: 'Doucement !' });
  try { res.json({ results: (await Jukebox.playableSearch(q, 15 * 60)).filter(r => r.duration >= 60).slice(0, 12).map(r => ({ videoId: r.videoId, title: r.title, channel: r.channel, duration: r.duration })) }); }
  catch (e) { res.json({ results: [], error: 'La musique ne répond pas pour le moment, réessaie dans un instant.' }); }
});
const Cops = require('./cops')({ io, coins: Coins, island: Island, getUser: id => getUser(id) }); // 🚓 Gendarmes et voleurs dans la Ville
// 🏀 le panier de basket de l'écran : chaque panier rapporte des pièces (2, ou 3 pour un « swish »), au plus 50 paniers payés par jour
const hoopLast = new Map();
app.post('/api/hoop/score', auth, (req, res) => {
  const u = req.user; if (u.is_guest) return res.json({ ok: true, gain: 0, why: 'guest' });
  const t = Date.now(); if (t - (hoopLast.get(u.id) || 0) < 1500) return res.json({ ok: true, gain: 0 }); hoopLast.set(u.id, t);
  if (hoopLast.size > 20000) hoopLast.clear();
  const gain = Coins.earnCapped(u.id, 'hoop', req.body?.swish ? 3 : 2, req.body?.swish ? '🏀 Panier de basket : swish !' : '🏀 Panier de basket', 50);
  res.json({ ok: true, gain, capped: !gain });
});
var MarriageRef = require('./marriage')({ app, auth, db, io, coins: Coins, island: Island, getUser: id => getUser(id), notify: (...a) => notify(...a), emitToUser: (...a) => emitToUser(...a), isBlocked: (a, b) => isBlocked(a, b), refresh: id => { const u = getUser(id); if (u) refreshOnline(u); } }); // 💍 les mariages
// 🎰 Le Paradise Club : le complexe en 3D (bar, bowling, laser game, billards, poker)
const Casino = require('./casino')({ outfitOf: id => Outfits.of(id), decoOf: id => Outfits.deco(id), onEat: (uid, name, emoji) => Needs?.consume(uid, name, emoji), io, coins: Coins, track, search: q => Jukebox.playableSearch(q), isEmbeddable: id => Jukebox.isEmbeddable(id), modScan: t => modScan(t) });
// 🎙️ Le vocal de proximité (la Ville, les maisons, le Paradise Club)
// 🍔💧❤️ La faim, la soif, la santé et les maladies du personnage (Ville et complexe)
var Needs = require('./needs')({ db, coins: Coins, emitToUser: (...a) => emitToUser(...a), weatherNow: () => Weather.current(), presentIn: () => [...new Set([...Island.islanders(), ...Casino.list()])] });
Needs.routes(app, auth);
const ProxVoice = require('./proxvoice')({ io, canTalk: u => voiceAllowed(u), spacesOf: uid => { const L = [], c = Casino.where(uid), s = Island.where(uid); if (c) L.push('cs:' + c); if (s) L.push('isl:' + s); return L; } });
const Pageant = PageantRef = require('./pageant')({ db, coins: Coins, notify: (...a) => notify(...a), getUser: id => getUser(id), publicUser: u => publicUser(u), isStaff: u => isStaff(u), track, botSay: t => generalBot(t, '👑', 'Miss & Mister'), onWinners: () => { try { for (const e of online.values()) e.user = getUser(e.user.id) || e.user; schedulePresence(); } catch (e) {} } });
Pageant.routes(app, auth);
// 🎤 The Voice du Paradise
const TheVoice = require('./thevoice')({ io, db, coins: Coins, notify: (...a) => notify(...a), isStaff: u => isStaff(u), getOnline: () => online, track });
// 🎄 Le Calendrier de l'Avent
const Advent = AdventRef = require('./advent')({ db, coins: Coins, notify: (...a) => notify(...a), track, getUser: id => getUser(id) });
require('./xmas')({ app, auth, db, coins: Coins, isLive: () => { try { return !!AdventRef?.isLive(); } catch (e) { return false; } } }); // 🎁 les cadeaux de Noël cachés dans la Ville
Advent.routes(app, auth);
// ⛅ La météo du site (la même pour tout le monde)
const Weather = require('./weather')({ io, getSettings, setSetting, isStaff: u => isStaff(u), log: (...a) => log(...a) });
Weather.routes(app, auth);
// 🎉 Les soirées événements
const Events = require('./events')({ io, db, getSettings, setSetting, notify: (...a) => notify(...a), notifyLive: (...a) => notifyLive(...a), getOnline: () => online, earn: (...a) => Coins.earn(...a), track, island: Island, search: (q, max) => Jukebox.playableSearch(q, max), log: (...a) => log(...a) });

// 🟢 Le statut comme sur Discord : en ligne, 🌙 absent (choisi, ou tout seul après 5 minutes sans bouger), ⛔ ne pas déranger
// 📱💻 sur quoi la personne est connectée (téléphone, tablette ou ordinateur), d'après son navigateur
const deviceOfUA = ua => { ua = String(ua || ''); if (/iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet'; if (/Mobi|iPhone|iPod|Android|Windows Phone|webOS|BlackBerry|Opera Mini/i.test(ua)) return 'phone'; return 'pc'; };
const devicesOf = entry => [...new Set([...(entry.devices?.values() || [])])].sort();
const statusOf = entry => { const p = entry.user.presence || 'auto'; return p === 'dnd' ? 'dnd' : p === 'away' || entry.idle ? 'away' : 'online'; };
function onlineOut(entry) {
  return { ...publicUser(entry.user), room: entry.room, ghost: !!entry.ghost, status: statusOf(entry), devices: devicesOf(entry) };
}
// Mode fantôme : le super-admin est invisible pour tout le monde sauf les autres super-admins
const isGhost = id => !!online.get(id)?.ghost;
const visibleOnline = (id, viewer) => online.has(id) && (!isGhost(id) || isSuper(viewer));
const displayName = u => (isGhost(u.id) ? 'la modération' : u.username);
function roomCount(slug) {
  let c = 0;
  for (const e of online.values()) if (e.room === slug && !e.ghost) c++;
  return c;
}
function broadcastPresence() {
  const all = [...online.values()];
  io.except('supers').emit('presence', { users: all.filter(e => !e.ghost).map(onlineOut) });
  io.to('supers').emit('presence', { users: all.map(onlineOut) });
}
function syncSuperRoom(entry) {
  for (const sid of entry.sockets) {
    const sk = io.sockets.sockets.get(sid);
    if (!sk) continue;
    if (isSuper(entry.user)) sk.join('supers'); else sk.leave('supers');
  }
  if (!isSuper(entry.user) && entry.ghost) {
    entry.ghost = false;
    db.prepare('UPDATE users SET ghost=0 WHERE id=?').run(entry.user.id);
    emitToUser(entry.user.id, 'ghost_state', { ghost: false });
  }
}
let presenceTimer = null;
function schedulePresence() {
  if (presenceTimer) return;
  presenceTimer = setTimeout(() => { presenceTimer = null; broadcastPresence(); }, 300);
}
function refreshOnline(user) {
  const e = online.get(user.id);
  if (e) { e.user = user; syncSuperRoom(e); schedulePresence(); }
}
function emitToUser(id, ev, data) {
  const e = online.get(id);
  if (e) for (const s of e.sockets) io.to(s).emit(ev, data);
}
log.onEntry(entry => {
  for (const e of online.values()) {
    if (!isStaff(e.user)) continue;
    const out = logOut(entry, isSuper(e.user));
    for (const sid of e.sockets) io.to(sid).emit('log', out);
  }
});

// ---------- Notifications (enregistrées + envoyées en direct) ----------
// important = true → s'affiche en grand chez la personne (sanctions)
// Notification en direct seulement (pas gardée dans la cloche après rechargement) : tours de jeu, amis en ligne…
let liveSeq = 0;
function notifyLive(userId, { type, icon = '🔔', title, text = '', data = {} }) {
  emitToUser(userId, 'notification', { id: 'live' + (++liveSeq), type, icon, title, text, data, important: false, read: false, createdAt: now(), live: true });
}
// Évite d'envoyer la même notification trop souvent (clé → dernière fois)
const notifThrottle = new Map();
function throttled(key, ms) { const t = notifThrottle.get(key) || 0; if (now() - t < ms) return true; notifThrottle.set(key, now()); if (notifThrottle.size > 5000) notifThrottle.clear(); return false; }
function notify(userId, { type, icon = '🔔', title, text = '', data = {}, important = false }) {
  const info = db.prepare('INSERT INTO notifications (user_id,type,icon,title,text,data,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(userId, type, icon, title, text, JSON.stringify(data), now());
  emitToUser(userId, 'notification', { id: info.lastInsertRowid, type, icon, title, text, data, important, read: false, createdAt: now() });
}
const reasonText = r => (r ? `Raison : ${r}` : 'Aucune raison précisée.');
function fmtDuration(min) {
  if (min > 0 && min % 525600 === 0) return `${min / 525600} an${min > 525600 ? 's' : ''}`;
  if (min > 0 && min % 43200 === 0) return `${min / 43200} mois`;
  if (min > 0 && min % 10080 === 0) return `${min / 10080} semaine${min > 10080 ? 's' : ''}`;
  if (min >= 1440 && min % 1440 === 0) return `${min / 1440} jour${min > 1440 ? 's' : ''}`;
  if (min >= 60 && min % 60 === 0) return `${min / 60} heure${min > 60 ? 's' : ''}`;
  return `${min} minute${min > 1 ? 's' : ''}`;
}

// Envoie seulement aux administrateurs présents dans un salon
function emitToRoomAdmins(slug, ev, data) {
  for (const e of online.values()) if (e.room === slug && isAdminRole(e.user)) for (const s of e.sockets) io.to(s).emit(ev, data);
}
// 🎉 Bienvenue aux nouveaux : le bot l'annonce dans Général à leur première arrivée sur le chat
const WELCOMES = ['🎉 Bienvenue à @{u} qui vient de nous rejoindre ! Dites-lui bonjour 👋', '🌴 Un nouveau membre au Paradise : bienvenue @{u} ! Fais comme chez toi 💜', '✨ Tout le monde accueille @{u}, tout nouveau sur le site ! 🥳', '🎊 @{u} vient d\'arriver sur The Paradise : bienvenue parmi nous ! 💫'];
function welcomeNewcomer(u) {
  db.prepare('UPDATE users SET welcomed=1 WHERE id=?').run(u.id);
  setTimeout(() => {
    const fresh = getUser(u.id); if (!fresh) return;
    const content = WELCOMES[Math.floor(Math.random() * WELCOMES.length)].replace('{u}', fresh.username);
    io.to('room:general').emit('message', { room: 'general', id: 'welcome' + u.id, userId: 0, username: 'Bienvenue', color: '#ffb547', gender: 'x', role: 'bot', avatar: '', bot: true, botIcon: '🎉', content, createdAt: now(), kind: 'text', welcomeId: u.id });
    notify(u.id, { type: 'welcome', icon: '🎉', title: `Bienvenue sur le site, ${fresh.username} !`, text: 'Tout le monde a été prévenu de ton arrivée 👋 Une idée pour le site ? Viens la proposer dans le salon 💡 Suggestions', data: { slug: 'suggestions' } });
  }, 6000);
}
function emitToStaff(ev, data) {
  for (const e of online.values()) if (isStaff(e.user)) for (const s of e.sockets) io.to(s).emit(ev, data);
}
function disconnectUser(id, ev, reason) {
  const e = online.get(id);
  if (!e) return;
  for (const sid of e.sockets) {
    const s = io.sockets.sockets.get(sid);
    if (s) { s.emit(ev, { reason }); s.disconnect(true); }
  }
}

// Faire sortir quelqu'un d'un salon (tous ses onglets)
// 🌙 à minuit, les nouveaux non vérifiés quittent le Général ; à 6h, le Général se rouvre pour eux
let lastDayVisit = null;
setInterval(() => {
  const open = dayVisitOpen();
  if (open === lastDayVisit) return;
  const first = lastDayVisit === null;
  lastDayVisit = open;
  if (first) return;
  io.emit('customs', { enabled: customsOn(), open: customsOpen(), media: mediaVerifyOn(), dayVisit: open });
  roomsChanged();
  if (!open) for (const [id, e] of online) { const u = getUser(id); if (u && !isVerified(u) && e.room === VISIT_ROOM) ejectFromRoom(id, VISIT_ROOM, NIGHT_LOCK); }
}, 30 * 1000);
function ejectFromRoom(userId, slug, reason) {
  const e = online.get(userId);
  if (!e) return;
  for (const sid of e.sockets) {
    const s = io.sockets.sockets.get(sid);
    if (!s) continue;
    const inVoice = voiceOf.get(sid) === slug;
    if (!s.rooms.has('room:' + slug) && !inVoice) continue;
    s.leave('room:' + slug);
    if (inVoice) leaveVoiceBySocket(sid, null);
    s.emit('room_ejected', { slug, reason });
  }
  if (e.room === slug) e.room = null;
  schedulePresence();
}

// ---------- Vocal (WebRTC : le serveur ne fait que relayer la signalisation) ----------
// voice : slug -> Map(socketId -> { userId, username, color, muted })
const voice = new Map();
const voiceOf = new Map(); // socketId -> slug
function voiceList(slug) {
  const m = voice.get(slug);
  return m ? [...m.entries()].map(([socketId, p]) => ({ socketId, ...p, micLeft: p.micUntil ? Math.max(0, p.micUntil - now()) : 0 })) : [];
}
// 🕵️ l'écoute invisible du staff : les autres ne voient qu'une connexion anonyme (pour que le son passe), sans pseudo
// 🔴 « micros rouges » : le staff coupe les micros sans dégager personne du vocal
const staffHidden = () => getSettings().staffListenHidden !== '0'; // réglé par le super-admin (invisible par défaut)
const voiceLock = new Map(); // slug -> { by, at } : tous les micros (hors staff) sont coupés
function voicePublic(slug, staff) {
  const list = voiceList(slug);
  return staff ? list : list.map(p => p.hidden ? { socketId: p.socketId, userId: 0, username: '', hidden: true, listener: true, muted: true } : p);
}
function emitVoiceState(slug) {
  micRecalc(slug);
  const lock = voiceLock.get(slug) || null, full = voiceList(slug), pub = voicePublic(slug, false);
  for (const s of io.sockets.sockets.values()) s.emit('voice_state', { slug, participants: s.data.staff ? full : pub, locked: lock });
}
// sécurité : les micros rouges se relâchent tout seuls au bout de 30 minutes (si le staff oublie)
setInterval(() => { for (const [slug, l] of voiceLock) if (now() - l.at > 30 * 60000) { voiceLock.delete(slug); for (const [sid, p] of voice.get(slug) || []) if (p.forced) forceMic(slug, sid, false, 'le site'); emitVoiceState(slug); } }, 60000).unref();
// coupe (ou rend) le micro d'une personne du vocal, décidé par le staff
function forceMic(slug, sid, on, by) {
  const p = voice.get(slug)?.get(sid);
  if (!p || p.listener) return false;
  p.forced = !!on; if (on) p.muted = true;
  io.to(sid).emit('voice_forced', { on: !!on, by });
  return true;
}
// ---------- Temps de micro ----------
// Le 1er micro (le plus ancien) n'a pas de limite ; le 2e a 2 × micStep minutes (20 min), le 3e 3 × micStep (30 min), etc.
// Quand quelqu'un devant part, les suivants avancent ; celui qui devient 1er n'a plus de limite.
const micTimerOn = () => getSettings().micTimer === '1';
const micStepMs = () => Math.min(120, Math.max(1, parseInt(getSettings().micStep, 10) || 10)) * 60000;
function micRecalc(slug) {
  const m = voice.get(slug);
  if (!m) return;
  const speakers = [...m.values()].filter(p => !p.listener).sort((a, b) => (a.micSince || 0) - (b.micSince || 0));
  const on = micTimerOn(), step = micStepMs();
  speakers.forEach((p, i) => {
    if (!on || i === 0) p.micUntil = 0;
    else if (!p.micUntil) p.micUntil = now() + (i + 1) * step;
  });
}
setInterval(() => {
  if (!micTimerOn()) return;
  for (const [slug, m] of voice) {
    const t = now();
    for (const [sid, p] of [...m.entries()]) {
      if (p.listener || !p.micUntil || p.micUntil > t) continue;
      io.to(sid).emit('voice_time_up', { reason: '⏱️ Ton temps de micro est terminé : tu repasses en écoute. Reprends le micro pour te remettre dans la file.' });
      leaveVoiceBySocket(sid, null);
    }
  }
}, 5000).unref();
// ---------- Qui regarde quelle caméra ----------
// watching : socket de celui qui regarde -> Set(sockets des caméras qu'il a à l'écran)
const watching = new Map();
const camBlocksOf = ownerId => db.prepare('SELECT viewer_id FROM cam_blocks WHERE owner_id=?').all(ownerId).map(r => r.viewer_id);
const blockedByOwners = viewerId => db.prepare('SELECT owner_id FROM cam_blocks WHERE viewer_id=?').all(viewerId).map(r => r.owner_id);
function voiceUserOf(socketId) { const slug = voiceOf.get(socketId); return slug ? voice.get(slug)?.get(socketId) : null; }
// Envoie au propriétaire de la caméra la liste des personnes qui la regardent
function emitCamViewers(ownerSocket) {
  const owner = voiceUserOf(ownerSocket);
  if (!owner) return;
  const blocked = new Set(camBlocksOf(owner.userId));
  const seen = new Map();
  for (const [viewerSocket, set] of watching) {
    if (!set.has(ownerSocket) || voiceOf.get(viewerSocket) !== voiceOf.get(ownerSocket)) continue;
    const v = voiceUserOf(viewerSocket);
    if (!v || v.userId === owner.userId || blocked.has(v.userId) || isGhost(v.userId)) continue;
    seen.set(v.userId, { userId: v.userId, username: v.username, color: v.color, avatar: v.avatar, frame: v.frame, listener: !!v.listener });
  }
  io.to(ownerSocket).emit('cam_viewers', { viewers: [...seen.values()] });
}
// Indique à quelqu'un du vocal quelles caméras ne lui sont pas partagées
// camAllowedOf : socket de la caméra -> Set(userId) des personnes qui ont eu la permission de la voir
const camAllowedOf = new Map();
const camReqAt = new Map(); // anti-spam des demandes « Demander à voir »
function emitCamBlockedMe(socketId) {
  const me = voiceUserOf(socketId);
  if (!me) return;
  const owners = new Set(blockedByOwners(me.userId));
  const slug = voiceOf.get(socketId);
  const list = voiceList(slug);
  const sockets = list.filter(p => owners.has(p.userId)).map(p => p.socketId);
  // 🔒 caméras qui demandent la permission avant d'être vues
  const ask = list.filter(p => p.video && p.camAsk && p.userId !== me.userId && !owners.has(p.userId) && !camAllowedOf.get(p.socketId)?.has(me.userId)).map(p => p.socketId);
  io.to(socketId).emit('cam_blocked_me', { sockets, ask });
}
function emitCamBlockedAll(slug) { for (const p of voiceList(slug)) emitCamBlockedMe(p.socketId); }
function forgetWatcher(socketId) {
  const set = watching.get(socketId);
  watching.delete(socketId);
  if (set) for (const owner of set) emitCamViewers(owner);
  for (const [viewer, s] of watching) if (s.delete(socketId)) { /* la caméra qu'il regardait est partie */ }
}

function leaveVoiceBySocket(socketId, reason) {
  const slug = voiceOf.get(socketId);
  if (!slug) return;
  forgetWatcher(socketId);
  camAllowedOf.delete(socketId);
  voiceOf.delete(socketId);
  const m = voice.get(slug);
  if (m) { m.delete(socketId); if (!m.size) { voice.delete(slug); voiceLock.delete(slug); } }
  for (const p of voiceList(slug)) io.to(p.socketId).emit('voice_peer_left', { socketId });
  if (reason) io.to(socketId).emit('voice_kicked', { reason });
  emitVoiceState(slug);
}

// ---------- Appels audio / vidéo en tête-à-tête ----------
// calls : callId -> { callerId, callerSocket, calleeId, calleeSocket, video, timer, accepted }
const calls = new Map();
const callOfSocket = new Map(); // socketId -> callId
const userInCall = id => [...calls.values()].some(c => c.callerId === id || c.calleeId === id);
function endCall(callId, { by = null, reason = 'Appel terminé', missed = false } = {}) {
  const c = calls.get(callId);
  if (!c) return;
  const a = getUser(c.callerId), b2 = getUser(c.calleeId);
  if (a && b2) {
    const secs = c.startedAt ? Math.round((now() - c.startedAt) / 1000) : 0;
    log(a, 'call', c.accepted
      ? `Appel ${c.video ? 'vidéo' : 'audio'} avec ${b2.username} (${Math.floor(secs / 60)} min ${secs % 60} s)`
      : `Appel ${c.video ? 'vidéo' : 'audio'} vers ${b2.username} sans réponse (${reason})`);
  }
  calls.delete(callId);
  clearTimeout(c.timer);
  callOfSocket.delete(c.callerSocket);
  if (c.calleeSocket) callOfSocket.delete(c.calleeSocket);
  if (by !== c.callerSocket) io.to(c.callerSocket).emit('call_ended', { callId, reason });
  if (c.calleeSocket) { if (by !== c.calleeSocket) io.to(c.calleeSocket).emit('call_ended', { callId, reason }); }
  else emitToUser(c.calleeId, 'call_cancelled', { callId });
  if (missed) {
    const caller = getUser(c.callerId);
    if (caller) notify(c.calleeId, { type: 'call_missed', icon: '📵', title: `Appel ${c.video ? 'vidéo ' : ''}manqué de ${caller.username}`, text: 'Clique sur son pseudo pour le rappeler.' });
  }
}

io.use((socket, next) => {
  const token = parseCookie(socket.handshake.headers.cookie)[COOKIE];
  const u = userFromToken(token);
  if (!u) return next(new Error('unauthorized'));
  if (banBlock(u)) return next(new Error('banned'));
  if (shieldOn() && !isStaff(u)) {
    const ip = socketIp(socket);
    if (ipBlocked(ip)) return next(new Error('banned'));
    // Trop de comptes différents connectés en même temps depuis la même connexion
    const same = new Set([u.id]);
    for (const e of online.values()) if (!isStaff(e.user) && socketsOnIp(e, ip)) same.add(e.user.id);
    if (same.size > SHIELD.perIpOnline) { shieldBlock(ip, `${same.size} comptes connectés en même temps depuis la même connexion`, [...same]); return next(new Error('banned')); }
  }
  { const c = Ident.fromSocket(socket, socketIp(socket)); if (Ident.evade(c, u, 'chat')) return next(new Error('banned')); Ident.trace(u.id, c); }
  socket.data.userId = u.id;
  vpnCheckSocket(u, socketIp(socket)).catch(() => {});
  next();
});

io.on('connection', socket => {
  socket.emit('build', BUILD);
  const uid = socket.data.userId;
  let entry = online.get(uid);
  socket.data.staff = isStaff(getUser(uid));
  // 🧌 un troll ne peut rien faire : toutes les actions en direct sont refusées (écrire, vocal, caméra, appels, jeux, Ville, lives…)
  socket.use(([ev, ...args], next) => {
    if (TROLL_SOCKET_OK.has(ev) || !isTrolled(getUser(uid))) return next();
    const ack = args[args.length - 1]; if (typeof ack === 'function') try { ack({ error: TROLL_BLOCK }); } catch (e) {}
  });
  if (!entry) {
    const u0 = getUser(uid);
    entry = { user: u0, sockets: new Set(), room: null, ghost: !!(u0.ghost && u0.role === 'superadmin'), ghostAnon: !!u0.ghost_anon };
    online.set(uid, entry);
  }
  const firstSocket = !entry.sockets.size;
  if (firstSocket && !entry.user.is_guest && !entry.user.welcomed) welcomeNewcomer(entry.user);
  if (firstSocket && !entry.user.is_guest) setTimeout(() => { Progress.award(uid, 'member'); if (isVerified(entry.user)) Progress.award(uid, 'verified'); if (entry.user.avatar) Progress.award(uid, 'photo'); }, 4000);
  entry.sockets.add(socket.id);
  (entry.devices = entry.devices || new Map()).set(socket.id, deviceOfUA(socket.handshake.headers['user-agent']));
  if (isSuper(entry.user)) socket.join('supers');
  // Les amis en ligne sont prévenus quand tu arrives (une fois par heure au maximum)
  if (firstSocket && !entry.ghost && !entry.user.is_guest && !throttled('online:' + uid, 3600000)) {
    const fr = db.prepare("SELECT CASE WHEN from_id=? THEN to_id ELSE from_id END AS id FROM friends WHERE (from_id=? OR to_id=?) AND status='accepted'").all(uid, uid, uid);
    for (const f of fr) if (online.has(f.id)) notifyLive(f.id, { type: 'friend_online', icon: '🟢', title: `${entry.user.username} vient de se connecter`, data: { userId: uid } });
  }
  db.prepare('UPDATE users SET last_seen=? WHERE id=?').run(now(), uid);

  socket.emit('hello', { user: selfUser(entry.user), announcement: getSettings().announcement, ghost: !!entry.ghost, ghostAnon: !!entry.ghostAnon });
  setTimeout(() => celebrateBirthday(getUser(uid)), 2500);
  broadcastPresence();

  let lastMsg = 0;
  const flood = () => {
    const t = now();
    if (t - lastMsg < 700) return true;
    lastMsg = t;
    return false;
  };
  const current = () => getUser(uid);

  socket.on('join', (slug, ack) => {
    const room = getRoomBySlug(slug);
    const u = current();
    const denied = roomAccess(u, room);
    if (denied) return ack && ack({ error: denied });
    // On garde le vocal en changeant de salon (on reste en vocal là où on était)
    for (const r of socket.rooms) if (r.startsWith('room:')) socket.leave(r);
    socket.join('room:' + room.slug);
    const prev = entry.room;
    entry.room = room.slug;
    const history = db.prepare(`SELECT m.*, u.username, u.color, u.gender, u.role, u.avatar, u.name_effect, u.avatar_frame, u.avatar_fx, u.is_dev, u.grey_heart, u.identity, u.msg_font, u.msg_color, u.name_ring, u.shop_badge, u.coins, u.birth_day, u.birth_month, u.show_birthday, u.verified, u.is_guest, u.mod_level, u.msg_neon FROM messages m JOIN users u ON u.id=m.user_id
      WHERE m.room_id=? ${isAdminRole(u) ? '' : 'AND m.staff_only=0'} ORDER BY m.id DESC LIMIT 60`).all(room.id).reverse();
    ack && ack({ room: roomOut(room), history: room.slug === PATCH_SLUG ? patchHistory(current()) : withReactions(history.map(msgOut)), voice: voicePublic(room.slug, isStaff(current())), voiceLock: voiceLock.get(room.slug) || null });
    // Le propriétaire d'un salon de membre est prévenu quand quelqu'un y entre
    if (room.owner_id && room.owner_id !== uid && prev !== room.slug && !entry.ghost && !throttled(`visit:${uid}:${room.id}`, 1800000))
      notifyLive(room.owner_id, { type: 'room_visit', icon: '🚪', title: `${u.username} est entré dans ton salon « ${room.name} »`, data: { slug: room.slug } });
    if (room.slug === 'douane' && !isVerified(u) && prev !== room.slug) emitToStaff('staff_alert', { text: `🛂 ${u.username} attend à la douane`, slug: 'douane' });
    // Reconnexion rapide (connexion qui saute, page rechargée) : pas de « déconnecté / a rejoint » en boucle
    const quick = recentLeave.get(uid);
    const silent = !prev && quick && quick.room === room.slug;
    if (quick) { clearTimeout(quick.timer); recentLeave.delete(uid); if (!silent && !entry.ghost) io.to('room:' + quick.room).emit('system', { room: quick.room, text: `${u.username} a quitté le salon` }); }
    if (prev !== room.slug && !entry.ghost && !silent && room.slug !== PATCH_SLUG && prev !== PATCH_SLUG) {
      if (prev) io.to('room:' + prev).emit('system', { room: prev, text: `${u.username} a quitté le salon` });
      socket.to('room:' + room.slug).emit('system', { room: room.slug, text: `${u.username} a rejoint le salon`, joinSound: u.join_sound || 'ding' });
      // 🎬 Entrée en scène achetée dans la boutique
      if (u.shop_entry && !throttled(`entry:${uid}:${room.slug}`, 60000)) io.to('room:' + room.slug).emit('entry_fx', { room: room.slug, username: u.username, fx: u.shop_entry, color: u.color });
    }
    schedulePresence();
  });

  // 🤡 les farces du staff pour embêter (gentiment) ceux qui sont au Coin des Trolls
  socket.on('troll_prank', (p, ack) => {
    const u = current(); if (!isStaff(u)) return ack && ack({ error: 'Réservé au staff' });
    const name = TROLL_PRANKS[p?.kind]; if (!name) return ack && ack({ error: 'Farce inconnue' });
    if (tooMany('prank:' + uid, 12, 60000)) return ack && ack({ error: 'Doucement 😄 attends un peu avant la prochaine farce' });
    const all = p.to === 'all', self = p.to === 'me', want = parseInt(p.to, 10);
    const targets = self ? [u] : [...online.values()].map(e => getUser(e.user.id)).filter(t => t && isTrolled(t) && (all || t.id === want)); // 🧪 « moi » : le staff teste la farce sur lui-même
    if (!targets.length) return ack && ack({ error: all ? 'Aucun troll connecté en ce moment' : 'Ce troll n\'est pas connecté' });
    const text = p.kind === 'shout' ? clean(filterWords(String(p.text || '')), 80) || 'ON TE VOIT 👀' : '';
    for (const t of targets) emitToUser(t.id, 'prank', { kind: p.kind, text, test: self });
    if (self) return ack && ack({ ok: true, n: 1, test: true });
    io.to('room:' + TROLL_SLUG).emit('system', { room: TROLL_SLUG, text: `${name} : ${u.username} → ${all ? 'tous les trolls' : targets[0].username} 😂` });
    ack && ack({ ok: true, n: targets.length });
  });

  // ❤️ réagir à un message (on touche une deuxième fois pour retirer sa réaction)
  socket.on('react', (p, ack) => {
    const u = current(); if (!u || !p) return;
    if (isTrolled(u)) return ack && ack({ error: '🧌 Pas de réactions au Coin des Trolls' });
    const emoji = String(p.emoji || ''), id = parseInt(p.id, 10);
    if (!REACTIONS.includes(emoji) || !id) return;
    if (tooMany('react:' + uid, 40, 60000)) return ack && ack({ error: 'Doucement avec les réactions !' });
    const m = db.prepare('SELECT m.id, r.slug FROM messages m JOIN rooms r ON r.id=m.room_id WHERE m.id=?').get(id);
    const entry = online.get(uid); if (!m || !entry || entry.room !== m.slug) return;
    const had = db.prepare('SELECT 1 FROM message_reactions WHERE message_id=? AND user_id=? AND emoji=?').get(id, uid, emoji);
    if (had) db.prepare('DELETE FROM message_reactions WHERE message_id=? AND user_id=? AND emoji=?').run(id, uid, emoji);
    else db.prepare('INSERT INTO message_reactions (message_id,user_id,emoji,created_at) VALUES (?,?,?,?)').run(id, uid, emoji, now());
    io.to('room:' + m.slug).emit('reaction', { room: m.slug, id, reactions: reactionsOf([id])[id] || {}, emoji, added: !had, by: u.username, byId: uid });
    ack && ack({ ok: true });
  });
  socket.on('message', (payload, ack) => {
    const u = current();
    if (!u || u.banned) return;
    if (!u.is_guest && !coInfo(u)?.code) return ack && ack({ error: '🔑 Choisis d\'abord ton code (Mon profil → Mon code)', needCode: true });
    if (isTrolled(u)) return ack && ack({ error: '🧌 Au Coin des Trolls, on ne peut pas écrire. Lis le règlement et patiente.' });
    if (!entry.room) return ack && ack({ error: 'Rejoins un salon d\'abord' });
    if (entry.room === PATCH_SLUG) return ack && ack({ error: '📝 Personne ne peut écrire dans le salon Patch note : seul le bot y annonce les nouveautés' });
    if (u.muted_until && u.muted_until > now()) return ack && ack({ error: 'Tu es rendu muet pour le moment' });
    if (flood()) return ack && ack({ error: 'Doucement ! Tu envoies trop de messages' });
    const audio = typeof payload === 'object' && payload ? checkAudio(payload.audio, uid) : null;
    if (typeof payload === 'object' && payload?.audio && !audio) return ack && ack({ error: 'Message vocal invalide' });
    const image = typeof payload === 'object' && payload ? checkImage(payload.image, uid) : null;
    if (typeof payload === 'object' && payload?.image && !image) return ack && ack({ error: 'Photo invalide' });
    const scanned = modScan(clean(typeof payload === 'string' ? payload : payload?.text, 500));
    const caption = scanned.text;
    const content = audio ? '🎤 Message vocal' : image ? caption || '🖼️ Photo' : caption;
    if (!content) return;
    const room = getRoomBySlug(entry.room);
    if (!room || !socket.rooms.has('room:' + room.slug)) return ack && ack({ error: 'Rejoins un salon d\'abord' });
    if (roomAccess(u, room)) return ack && ack({ error: roomAccess(u, room) });
    if (room.slug === 'douane' && !canWriteDouane(u)) return ack && ack({ error: '🔒 Dans le salon Vérification, seul le staff peut écrire. Allume ton micro 🎙️ et ta caméra 📷 quand un membre du staff te le demande.' });
    if (room.slug === 'douane' && customsOn() && !customsOpen() && !isVerified(u)) return ack && ack({ error: '🛂 La douane est fermée pour le moment : attends qu\'un membre du staff l\'ouvre' });
    if (room.slug === 'douane' && u.refused && !isVerified(u)) return ack && ack({ error: '❌ Ta demande a été refusée : tu ne peux pas écrire pour le moment' });
    const kind = audio ? 'audio' : image ? 'image' : 'text', media = audio ? audio.url : image ? image.url : '', duration = audio ? audio.duration : 0;
    const anon = entry.ghost && entry.ghostAnon ? 1 : 0;
    // Message réservé aux administrateurs (visible en orange par eux seuls, jusqu'à ce que l'auteur le montre)
    const staffOnly = typeof payload === 'object' && payload?.staffOnly && isAdminRole(u) ? 1 : 0;
    const info = db.prepare('INSERT INTO messages (room_id,user_id,content,created_at,kind,media,duration,anon,staff_only) VALUES (?,?,?,?,?,?,?,?,?)').run(room.id, uid, content, now(), kind, media, duration, anon, staffOnly);
    const msg = msgOut({ ...u, id: info.lastInsertRowid, user_id: uid, content, created_at: now(), kind, media, duration, anon, staff_only: staffOnly });
    if (staffOnly) emitToRoomAdmins(room.slug, 'message', { room: room.slug, ...msg });
    else io.to('room:' + room.slug).emit('message', { room: room.slug, ...msg });
    if (!u.is_guest) { Coins.onMessage(uid); track(uid, 'message'); }
    // Les personnes mentionnées avec @pseudo reçoivent une notification
    const mentioned = [...new Set((content.match(/@([A-Za-z0-9_-]{3,20})/g) || []).map(x => x.slice(1).toLowerCase()))].slice(0, 5);
    for (const name of mentioned) {
      const t = getUserByName(name);
      if (!t || t.id === uid || (staffOnly && !isAdminRole(t)) || isBlocked(t.id, uid)) continue;
      if (!throttled(`mention:${uid}:${t.id}`, 30000)) notify(t.id, { type: 'mention', icon: '📣', title: `${anon ? 'La modération' : u.username} t'a mentionné dans « ${room.name} »`, text: content.slice(0, 120), data: { slug: room.slug } });
    }
    if (staffOnly) return ack && ack({ ok: true });
    ack && ack({ ok: true });
    if (scanned.level) modBotStrike(u, room, scanned);
    // 💡 Une nouvelle idée dans le salon Suggestions : le staff est prévenu
    if (room.slug === 'suggestions' && !isStaff(u) && !throttled(`sugg:${uid}`, 60000)) emitToStaff('staff_alert', { text: `💡 Nouvelle idée de ${anon ? 'quelqu\'un' : u.username} : « ${content.slice(0, 80)} »`, slug: 'suggestions' });
    shieldCheckMessage(u, room, content, info.lastInsertRowid);
    if (Jukebox.has(room.slug) && kind === 'text' && content.startsWith('!')) Jukebox.command(room.slug, u, content).catch(() => {});
    if (TvBot.has(room.slug) && kind === 'text' && content.startsWith('!')) TvBot.command(u, content).catch(() => {});
    if (Wheel.has(room.slug) && kind === 'text' && content.startsWith('!')) Wheel.command(u, content).catch(() => {});
    if (BlindTest.has(room.slug) && kind === 'text' && content.startsWith('!')) BlindTest.command(u, content).catch(() => {});
    if (Sommet.has(room.slug) && kind === 'text' && content.startsWith('!')) Sommet.command(u, content).catch(() => {});
    if (Paroles.has(room.slug) && kind === 'text' && content.startsWith('!')) Paroles.command(u, content).catch(() => {});
    if (MotDor.has(room.slug) && kind === 'text' && content.startsWith('!')) MotDor.command(u, content).catch(() => {});
    if (Bingo.has(room.slug) && kind === 'text' && content.startsWith('!')) Bingo.command(u, content).catch(() => {});
  });

  // ----- Montrer à tout le monde un message réservé aux administrateurs -----
  socket.on('message_reveal', ({ id } = {}, ack) => {
    const u = current();
    if (!isAdminRole(u)) return ack && ack({ error: 'Réservé aux administrateurs' });
    const m = db.prepare('SELECT m.*, r.slug FROM messages m JOIN rooms r ON r.id=m.room_id WHERE m.id=?').get(parseInt(id, 10));
    if (!m || !m.staff_only) return ack && ack({ error: 'Message introuvable' });
    if (m.user_id !== uid && !isSuper(u)) return ack && ack({ error: 'Seul l\'auteur peut montrer son message' });
    db.prepare('UPDATE messages SET staff_only=0 WHERE id=?').run(m.id);
    const author = getUser(m.user_id) || u;
    const msg = msgOut({ ...author, ...m, staff_only: 0 });
    // Les administrateurs voient le message changer de couleur ; les autres le reçoivent comme un nouveau message
    for (const e of online.values()) {
      if (e.room !== m.slug) continue;
      for (const sid of e.sockets) io.to(sid).emit(isAdminRole(e.user) ? 'message_revealed' : 'message', isAdminRole(e.user) ? { id: m.id } : { room: m.slug, ...msg });
    }
    ack && ack({ ok: true });
  });

  // ----- Corriger un message (faute d'orthographe…) : seulement le sien, texte ou légende de photo, 15 min max -----
  socket.on('message_edit', ({ id, text } = {}, ack) => {
    const u = current();
    const m = db.prepare('SELECT m.*, r.slug FROM messages m JOIN rooms r ON r.id=m.room_id WHERE m.id=?').get(parseInt(id, 10));
    if (!u || !m || m.user_id !== uid) return ack && ack({ error: 'Tu ne peux modifier que tes messages' });
    if (m.kind === 'audio') return ack && ack({ error: 'Un message vocal ne peut pas être modifié' });
    if (now() - m.created_at > EDIT_WINDOW) return ack && ack({ error: 'Trop tard : on peut modifier un message pendant 15 minutes' });
    if (u.muted_until && u.muted_until > now()) return ack && ack({ error: 'Tu es rendu muet pour le moment' });
    if (flood()) return ack && ack({ error: 'Doucement !' });
    const scanned = modScan(clean(text, 500));
    const content = scanned.text || (m.kind === 'image' ? '🖼️ Photo' : '');
    if (!content) return ack && ack({ error: 'Le message est vide' });
    db.prepare('UPDATE messages SET content=?, edited_at=? WHERE id=?').run(content, now(), m.id);
    if (m.staff_only) emitToRoomAdmins(m.slug, 'message_edited', { id: m.id, content, editedAt: now() });
    else io.to('room:' + m.slug).emit('message_edited', { id: m.id, content, editedAt: now() });
    ack && ack({ ok: true });
    if (scanned.level) { const room = getRoomBySlug(m.slug); if (room) modBotStrike(u, room, scanned); }
  });
  socket.on('pm_edit', ({ id, text } = {}, ack) => {
    const u = current();
    const m = db.prepare('SELECT * FROM private_messages WHERE id=?').get(parseInt(id, 10));
    if (!u || !m || m.from_id !== uid) return ack && ack({ error: 'Tu ne peux modifier que tes messages' });
    if (m.kind === 'audio') return ack && ack({ error: 'Un message vocal ne peut pas être modifié' });
    if (now() - m.created_at > EDIT_WINDOW) return ack && ack({ error: 'Trop tard : on peut modifier un message pendant 15 minutes' });
    const content = filterWords(clean(text, 1000)) || (m.kind === 'image' ? '🖼️ Photo' : '');
    if (!content) return ack && ack({ error: 'Le message est vide' });
    db.prepare('UPDATE private_messages SET content=?, edited_at=? WHERE id=?').run(content, now(), m.id);
    const ev = { id: m.id, from: m.from_id, to: m.to_id, content, editedAt: now() };
    emitToUser(m.to_id, 'pm_edited', ev); emitToUser(uid, 'pm_edited', ev);
    ack && ack({ ok: true });
  });

  // ----- Supprimer son message privé pour tout le monde -----
  socket.on('pm_delete', ({ id } = {}, ack) => {
    const m = db.prepare('SELECT * FROM private_messages WHERE id=?').get(parseInt(id, 10));
    if (!m || m.from_id !== uid) return ack && ack({ error: 'Tu ne peux supprimer que tes messages' });
    db.prepare('DELETE FROM private_messages WHERE id=?').run(m.id);
    const ev = { id: m.id, from: m.from_id, to: m.to_id };
    emitToUser(m.to_id, 'pm_deleted', ev); emitToUser(uid, 'pm_deleted', ev);
    ack && ack({ ok: true });
  });

  // ----- Supprimer toute une conversation privée pour tout le monde -----
  socket.on('pm_delete_conv', ({ userId } = {}, ack) => {
    const other = parseInt(userId, 10);
    if (!other || other === uid) return ack && ack({ error: 'Conversation introuvable' });
    const n = db.prepare('DELETE FROM private_messages WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)').run(uid, other, other, uid).changes;
    emitToUser(uid, 'pm_conv_deleted', { a: uid, b: other });
    emitToUser(other, 'pm_conv_deleted', { a: uid, b: other });
    ack && ack({ ok: true, deleted: n });
  });

  socket.on('typing', () => {
    if (entry.room && entry.room !== PATCH_SLUG) socket.to('room:' + entry.room).emit('typing', { room: entry.room, username: entry.ghost && entry.ghostAnon ? 'La modération' : entry.user.username });
  });

  // 📳 Le Wizz (comme sur MSN) : l'écran de l'autre tremble
  socket.on('wizz', (to, ack) => {
    const u = current(), target = getUser(parseInt(to, 10));
    if (!u || u.is_guest || !target || target.id === uid) return ack && ack({ error: 'Impossible' });
    if (isBlocked(target.id, uid) || isBlocked(uid, target.id) || isMutedBy(target.id, uid)) return ack && ack({ error: 'Impossible d\'envoyer un wizz à cette personne' });
    if (!isVerified(u) && !isStaff(u) && !u.is_dev) return ack && ack({ error: NOT_VERIFIED });
    if (target.no_pm && !isStaff(u)) return ack && ack({ error: `🚫 ${target.username} a activé le No PV : cette personne ne reçoit pas de messages privés pour le moment` });
    if (throttled(`wizz:${uid}:${target.id}`, 15000)) return ack && ack({ error: 'Attends un peu avant de renvoyer un wizz 😉' });
    const content = `📳 ${u.username} a envoyé un wizz !`;
    const info = db.prepare('INSERT INTO private_messages (from_id,to_id,content,created_at,kind,media,duration) VALUES (?,?,?,?,?,?,?)').run(uid, target.id, content, now(), 'text', '', 0);
    const m = pmOut({ id: info.lastInsertRowid, from_id: uid, to_id: target.id, content, created_at: now(), is_read: 0, kind: 'text', media: '', duration: 0 });
    emitToUser(target.id, 'pm', { ...m, fromUser: publicUser(u) }); emitToUser(uid, 'pm', { ...m, fromUser: publicUser(u) });
    emitToUser(target.id, 'wizz', { from: u.username, userId: uid });
    if (!throttled(`wizzn:${uid}:${target.id}`, 120000)) notify(target.id, { type: 'pm', icon: '📳', title: `${u.username} t'a envoyé un wizz !`, text: 'Ouvre la conversation', data: { userId: uid } });
    ack && ack({ ok: true });
  });
  socket.on('pm', ({ to, text, audio: rawAudio, image: rawImage } = {}, ack) => {
    const u = current();
    const target = getUser(parseInt(to, 10));
    if (!u || !target || target.id === uid) return ack && ack({ error: 'Destinataire invalide' });
    if (isTrolled(u)) return ack && ack({ error: '🧌 Au Coin des Trolls, pas de messages privés.' });
    if (u.muted_until && u.muted_until > now()) return ack && ack({ error: 'Tu es rendu muet pour le moment' });
    if (isBlocked(target.id, uid)) return ack && ack({ error: 'Cette personne ne reçoit pas tes messages' });
    if (target.no_pm && !isStaff(u)) return ack && ack({ error: `🚫 ${target.username} a activé le No PV : cette personne ne reçoit pas de messages privés pour le moment` });
    if (!isVerified(u) && !isStaff(u) && !u.is_dev) return ack && ack({ error: '🔒 Tant que tu n\'es pas vérifié, tu ne peux pas écrire en privé. Passe d\'abord la vérification 🛂' });
    if (online.get(uid)?.room === 'douane' && !canWriteDouane(u)) return ack && ack({ error: '🔒 Pas de messages privés depuis le salon Vérification : seul le staff peut écrire ici' });
    if (!isVerified(target) && !isStaff(u)) return ack && ack({ error: `${target.username} n'a pas encore passé la douane` });
    if (isMutedBy(target.id, uid)) return ack && ack({ error: `${target.username} t'a mis en sourdine pour le moment` });
    if (isBlocked(uid, target.id)) return ack && ack({ error: 'Tu as bloqué cette personne' });
    if (flood()) return ack && ack({ error: 'Doucement ! Tu envoies trop de messages' });
    const audio = rawAudio ? checkAudio(rawAudio, uid) : null;
    if (rawAudio && !audio) return ack && ack({ error: 'Message vocal invalide' });
    const image = rawImage ? checkImage(rawImage, uid) : null;
    if (rawImage && !image) return ack && ack({ error: 'Photo invalide' });
    const caption = filterWords(clean(text, 1000));
    const content = audio ? '🎤 Message vocal' : image ? caption || '🖼️ Photo' : caption;
    if (!content) return;
    const kind = audio ? 'audio' : image ? 'image' : 'text', media = audio ? audio.url : image ? image.url : '', duration = audio ? audio.duration : 0;
    const info = db.prepare('INSERT INTO private_messages (from_id,to_id,content,created_at,kind,media,duration) VALUES (?,?,?,?,?,?,?)').run(uid, target.id, content, now(), kind, media, duration);
    const m = pmOut({ id: info.lastInsertRowid, from_id: uid, to_id: target.id, content, created_at: now(), is_read: 0, kind, media, duration });
    emitToUser(target.id, 'pm', { ...m, fromUser: publicUser(u) });
    emitToUser(uid, 'pm', { ...m, fromUser: publicUser(u) });
    if (!throttled(`pm:${uid}:${target.id}`, 60000)) notify(target.id, { type: 'pm', icon: '💌', title: `${u.username} t'a envoyé un message privé`, text: content.slice(0, 120), data: { userId: uid } });
    if (!getUser(uid)?.is_guest) track(uid, 'pm');
    ack && ack({ ok: true, message: m });
  });

  socket.on('pm_read', from => {
    const f = parseInt(from, 10); if (db.prepare('UPDATE private_messages SET is_read=1 WHERE from_id=? AND to_id=? AND is_read=0').run(f, uid).changes) emitToUser(f, 'pm_seen', { by: uid }); // 👀 « Vu » chez l'autre
  });

  socket.on('pm_typing', to => emitToUser(parseInt(to, 10), 'pm_typing', { from: uid }));

  Weather.onConnection(socket, uid, current);
  Games.onConnection(socket, uid, current);
  Jukebox.onConnection(socket, uid, current);
  TvBot.onConnection(socket, uid, current);
  Wheel.onConnection(socket, uid, current);
  BlindTest.onConnection(socket, uid, current);
  Sommet.onConnection(socket, uid, current);
  Paroles.onConnection(socket, uid, current);
  MotDor.onConnection(socket, uid, current);
  Bingo.onConnection(socket, uid, current);
  Island.onConnection(socket, uid, current);
  Talkie.onConnection(socket, uid, current); // 📻 le talkie-walkie de la Ville
  CityGames.onConnection(socket, uid);
  LaserGame.onConnection(socket, uid, current);
  Bowling.onConnection(socket, uid, current);
  Clips.onConnection(socket, uid, current);
  Concert.onConnection(socket, uid, current);
  Cops.onConnection(socket, uid, current);
  Casino.onConnection(socket, uid, current);
  ProxVoice.onConnection(socket, uid, current);
  TheVoice.onConnection(socket, uid, current);
  Events.onConnection(socket);

  // ----- Mode fantôme (super-admin) -----
  // 🟢 Statut : choisi dans le menu, ou absent tout seul quand on ne bouge plus
  socket.on('presence_set', (st, ack) => {
    const e = online.get(uid); if (!e) return;
    const v = ['auto', 'away', 'dnd'].includes(st) ? st : 'auto';
    db.prepare('UPDATE users SET presence=? WHERE id=?').run(v, uid);
    e.user = getUser(uid) || e.user; schedulePresence(); ack && ack({ ok: true, presence: v });
  });
  // 🚫 No PV : plus personne ne peut m'écrire en privé (sauf le staff)
  socket.on('nopm_set', (on, ack) => {
    const u = current(); if (!u || u.is_guest) return ack && ack({ error: 'Inscris-toi d\'abord' });
    db.prepare('UPDATE users SET no_pm=? WHERE id=?').run(on ? 1 : 0, uid);
    const upd = getUser(uid); if (upd) refreshOnline(upd);
    log(u, 'profile_update', on ? 'A activé le No PV 🚫' : 'A désactivé le No PV');
    ack && ack({ ok: true, noPm: !!on });
  });
  socket.on('idle', on => { const e = online.get(uid); if (!e) return; const v = !!on; if (e.idle !== v) { e.idle = v; schedulePresence(); } });
  socket.on('ghost', (on, ack) => {
    const u = current();
    if (!isSuper(u)) return ack && ack({ error: 'Réservé au super-admin' });
    const wanted = !!on;
    if (wanted === !!entry.ghost) return ack && ack({ ghost: wanted });
    entry.ghost = wanted;
    db.prepare('UPDATE users SET ghost=? WHERE id=?').run(wanted ? 1 : 0, uid);
    if (wanted) {
      // Pour les autres, c'est comme s'il venait de partir (et inversement)
      if (entry.room) io.to('room:' + entry.room).except('supers').emit('system', { room: entry.room, text: `${u.username} s'est déconnecté` });
    } else if (entry.room) {
      io.to('room:' + entry.room).except('supers').emit('system', { room: entry.room, text: `${u.username} a rejoint le salon`, joinSound: u.join_sound || 'ding' });
    }
    log(u, 'ghost', wanted ? 'Mode fantôme activé 👻' : 'Mode fantôme désactivé');
    emitToUser(uid, 'ghost_state', { ghost: wanted });
    schedulePresence();
    ack && ack({ ghost: wanted });
  });

  socket.on('ghost_anon', (on, ack) => {
    if (!isSuper(current())) return ack && ack({ error: 'Réservé au super-admin' });
    entry.ghostAnon = !!on;
    db.prepare('UPDATE users SET ghost_anon=? WHERE id=?').run(on ? 1 : 0, uid);
    ack && ack({ ghostAnon: entry.ghostAnon });
  });

  // ----- Appels -----
  socket.on('call_invite', ({ to, video } = {}, ack) => {
    const u = current();
    const target = getUser(parseInt(to, 10));
    if (!target || target.id === uid) return ack && ack({ error: 'Destinataire invalide' });
    if (!visibleOnline(target.id, u)) return ack && ack({ error: `${target.username} n'est pas connecté` });
    if (u.muted_until && u.muted_until > now()) return ack && ack({ error: 'Tu es rendu muet pour le moment' });
    if (isBlocked(target.id, uid) || isBlocked(uid, target.id) || isMutedBy(target.id, uid)) return ack && ack({ error: 'Appel impossible avec cette personne pour le moment' });
    if ((!isVerified(u) && !isStaff(target)) || (!isVerified(target) && !isStaff(u))) return ack && ack({ error: '🛂 Appel impossible tant que la douane n\'est pas passée' });
    // Sans badge, on ne peut appeler / être appelé que par l'équipe (pour se faire valider)
    if (!isStaff(target) && !voiceAllowed(u)) return ack && ack({ error: VOICE_NEEDED });
    if (!isStaff(target) && video && !camAllowed(u)) return ack && ack({ error: CAM_NEEDED });
    if (!isStaff(u) && !voiceAllowed(target)) return ack && ack({ error: `${target.username} n'a pas encore le badge 🎙️ voix : il ne peut pas encore être appelé` });
    if (callOfSocket.has(socket.id) || userInCall(uid)) return ack && ack({ error: 'Tu es déjà en appel' });
    if (userInCall(target.id)) return ack && ack({ error: `${target.username} est déjà en appel` });
    if (tooMany('call:' + uid, 20, 10 * 60 * 1000)) return ack && ack({ error: 'Trop d\'appels, patiente un peu' });
    const callId = crypto.randomBytes(8).toString('hex');
    const c = { callerId: uid, callerSocket: socket.id, calleeId: target.id, calleeSocket: null, video: !!video, accepted: false };
    c.timer = setTimeout(() => endCall(callId, { reason: `${target.username} ne répond pas`, missed: true }), 35000);
    calls.set(callId, c);
    callOfSocket.set(socket.id, callId);
    emitToUser(target.id, 'call_incoming', { callId, from: publicUser(u), video: !!video });
    ack && ack({ callId, to: publicUser(target) });
  });
  socket.on('call_accept', callId => {
    const c = calls.get(String(callId));
    if (!c || c.accepted || c.calleeId !== uid) return;
    if (callOfSocket.has(socket.id)) return;
    c.accepted = true;
    c.startedAt = now();
    c.calleeSocket = socket.id;
    clearTimeout(c.timer);
    callOfSocket.set(socket.id, String(callId));
    const e = online.get(uid);
    if (e) for (const sid of e.sockets) if (sid !== socket.id) io.to(sid).emit('call_cancelled', { callId });
    io.to(c.callerSocket).emit('call_accepted', { callId });
  });
  socket.on('call_decline', callId => {
    const c = calls.get(String(callId));
    if (!c || c.accepted || c.calleeId !== uid) return;
    endCall(String(callId), { reason: `${current().username} a refusé l'appel` });
  });
  socket.on('call_end', callId => {
    const c = calls.get(String(callId));
    if (!c || (c.callerSocket !== socket.id && c.calleeSocket !== socket.id)) return;
    endCall(String(callId), { by: socket.id, reason: 'Appel terminé', missed: !c.accepted });
  });
  socket.on('call_signal', ({ callId, data } = {}) => {
    const c = calls.get(String(callId));
    if (!c || !c.accepted || !data) return;
    const other = socket.id === c.callerSocket ? c.calleeSocket : socket.id === c.calleeSocket ? c.callerSocket : null;
    if (other) io.to(other).emit('call_signal', { callId, data });
  });
  socket.on('call_media', ({ callId, video, muted } = {}) => {
    const c = calls.get(String(callId));
    if (!c || !c.accepted) return;
    const other = socket.id === c.callerSocket ? c.calleeSocket : c.callerSocket;
    io.to(other).emit('call_media', { callId, video: !!video, muted: !!muted });
    c.cam = c.cam || {};
    if (video && c.cam[socket.id] === false) io.to(other).emit('call_notice', { callId, text: `📷 ${entry.user.username} a allumé sa caméra` });
    c.cam[socket.id] = !!video;
  });

  // ----- Capture d'écran : on prévient les personnes concernées (comme sur Snapchat) -----
  socket.on('screenshot', (ctx = {}) => {
    const u = current();
    if (!u || entry.ghost) return; // le super-admin en mode fantôme reste invisible
    if (tooMany('shot:' + uid, 4, 30 * 1000)) return;
    const name = u.username;
    const cid = callOfSocket.get(socket.id);
    const call = cid && calls.get(cid);
    if (call && call.accepted) {
      // Pendant un appel : l'autre personne est prévenue tout de suite
      const other = socket.id === call.callerSocket ? call.calleeSocket : call.callerSocket;
      io.to(other).emit('call_notice', { callId: cid, text: `📸 ${name} a fait une capture d'écran de l'appel` });
      const otherId = other === call.callerSocket ? call.callerId : call.calleeId;
      log(u, 'screenshot', `📸 Capture d'écran pendant un appel`);
      if (otherId) notify(otherId, { type: 'screenshot', icon: '📸', title: `${name} a fait une capture d'écran`, text: 'Pendant votre appel.' });
      return;
    }
    if (ctx.pm) {
      const target = getUser(parseInt(ctx.pm, 10));
      if (!target || target.id === uid) return;
      notify(target.id, { type: 'screenshot', icon: '📸', title: `${name} a fait une capture d'écran`, text: 'De votre conversation privée.', data: { from: uid } });
      emitToUser(target.id, 'screenshot_alert', { from: uid, username: name });
      log(u, 'screenshot', `📸 Capture d'écran de la conversation privée avec ${target.username}`);
      return;
    }
    if (entry.room) {
      const room = getRoomBySlug(entry.room);
      io.to('room:' + entry.room).emit('system', { room: entry.room, text: `📸 ${name} a fait une capture d'écran du salon` });
      log(u, 'screenshot', `📸 Capture d'écran du salon « ${room?.name || entry.room} »`);
    }
  });

  // ----- Vocal -----
  const myVoiceRoom = () => { for (const r of socket.rooms) if (r.startsWith('room:')) return r.slice(5); return null; };
  // opts.listen = true : on écoute le vocal sans micro (on entend ceux qui parlent, sans parler)
  // 🌐 Sous-titres du vocal : le navigateur de celui qui parle transcrit sa voix, on l'envoie aux autres (chacun le traduit dans sa langue)
  socket.on('voice_caption', (data, ack) => {
    const vu = voiceUserOf(socket.id), u = current();
    if (!vu || (vu.listener && !data?.tts) || !u) return ack && ack({ error: 'Rejoins le vocal pour parler' });
    if (u.muted_until && u.muted_until > now()) return;
    const text = String(data?.text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!text || tooMany('cap:' + uid, 40, 60000)) return;
    const slug = voiceOf.get(socket.id);
    const lang = /^[a-z]{2}(-[A-Z]{2})?$/.test(String(data?.lang || '')) ? data.lang : '';
    for (const [sid] of voice.get(slug) || []) if (sid !== socket.id) io.to(sid).emit('voice_caption', { userId: uid, username: u.username, text: filterWords(text), lang, final: !!data?.final, tts: !!data?.tts });
    ack && ack({ ok: true });
  });
  socket.on('voice_join', (opts, ack) => {
    const u = current();
    if (isTrolled(u)) return ack && ack({ error: '🧌 Pas de vocal au Coin des Trolls' });
    const ghost = !!(opts && opts.ghost) && isStaff(u); // 🕵️ écoute invisible : staff seulement
    const listen = !!(opts && opts.listen) || ghost;
    const slug = myVoiceRoom();
    const room = slug && getRoomBySlug(slug);
    const s = getSettings();
    if (!room) return ack && ack({ error: 'Rejoins un salon d\'abord' });
    if (s.voiceEnabled !== '1' || !room.voice_enabled) return ack && ack({ error: 'Le vocal est désactivé dans ce salon' });
    if (roomAccess(u, room)) return ack && ack({ error: roomAccess(u, room) });
    if (!listen && u.muted_until && u.muted_until > now()) return ack && ack({ error: 'Tu es rendu muet pour le moment' });
    if (u.refused && !isVerified(u)) return ack && ack({ error: '❌ Ta demande a été refusée' });
    if (slug !== 'douane' && !isVerified(u)) return ack && ack({ error: '🎙️ Pas de micro tant que tu n\'es pas vérifié : passe par le salon Vérification 🛂' });
    if (!listen && slug !== 'douane' && !voiceAllowed(u)) return ack && ack({ error: VOICE_NEEDED, needVoice: true });
    const mine = voice.get(slug)?.get(socket.id);
    if (mine && !!mine.listener === listen && !!mine.hidden === ghost) return ack && ack({ peers: voiceList(slug).filter(p => p.socketId !== socket.id && (!listen || !p.listener || p.camEver)) });
    leaveVoiceBySocket(socket.id, null);
    const max = parseInt(s.voiceMax, 10) || 10;
    const all = voiceList(slug);
    if (!listen && all.filter(p => !p.listener).length >= max) return ack && ack({ error: `Le vocal est plein (${max} personnes maximum) : tu peux écouter 🎧 en attendant` });
    if (listen && all.filter(p => p.listener).length >= 25) return ack && ack({ error: 'Trop de monde écoute déjà ce vocal' });
    // Un auditeur ne se connecte qu'à ceux qui parlent ; quelqu'un qui parle se connecte à tout le monde
    const peers = listen ? all.filter(p => !p.listener || p.camEver) : all;
    if (!voice.has(slug)) voice.set(slug, new Map());
    voice.get(slug).set(socket.id, { userId: uid, username: u.username, color: u.color, ...miniUser(u), muted: listen, video: false, listener: listen, micSince: listen ? 0 : now(), micUntil: 0, hidden: ghost && staffHidden(), staffListen: ghost, forced: false });
    if (!listen && voiceLock.has(slug) && !isStaff(u)) { const me = voice.get(slug).get(socket.id); me.forced = true; me.muted = true; }
    log(u, 'voice_join', ghost ? `Écoute invisible 🕵️ le vocal du salon ${room.name}` : listen ? `Écoute le vocal du salon ${room.name} 🎧` : `A rejoint le vocal du salon ${room.name}`);
    voiceOf.set(socket.id, slug);
    if (!listen) track(uid, 'voice');
    const peersOut = isStaff(u) ? peers : peers.map(p => p.hidden ? { socketId: p.socketId, userId: 0, hidden: true, listener: true } : p);
    ack && ack({ peers: peersOut, invisible: ghost && staffHidden(), camBlocked: camBlocksOf(uid), forced: !!voice.get(slug).get(socket.id).forced, locked: voiceLock.get(slug) || null });
    emitVoiceState(slug);
    emitCamBlockedMe(socket.id);
    // Ceux que je bloque et qui sont déjà dans ce vocal : on leur indique que ma caméra ne leur est pas partagée
    const mine2 = new Set(camBlocksOf(uid));
    for (const p of voiceList(slug)) if (mine2.has(p.userId)) emitCamBlockedMe(p.socketId);
  });
  socket.on('voice_leave', () => leaveVoiceBySocket(socket.id, null));
  socket.on('needs_act', a => { try { Needs.activity(uid, a); } catch (e) {} }); // 🏃 pour la faim et la soif
  // ----- Son relayé par le site (quand la connexion directe entre deux personnes est impossible) -----
  socket.on('voice_relay_need', peerId => {
    const slug = voiceOf.get(socket.id);
    peerId = String(peerId || '');
    if (!slug || voiceOf.get(peerId) !== slug) return;
    io.to(peerId).emit('voice_relay_peer', { peer: socket.id });
    socket.emit('voice_relay_peer', { peer: peerId });
  });
  socket.on('voice_relay_audio', (msg = {}) => {
    const slug = voiceOf.get(socket.id);
    const p = slug && voice.get(slug)?.get(socket.id);
    if (!p || p.listener || p.muted) return;
    const data = msg.data;
    const size = data?.byteLength ?? data?.length ?? 0;
    if (!size || size > 6000 || !Array.isArray(msg.to)) return;
    for (const to of msg.to.slice(0, 40)) {
      const id = String(to);
      if (id !== socket.id && voiceOf.get(id) === slug) io.to(id).emit('voice_relay_audio', { from: socket.id, data });
    }
  });
  socket.on('voice_video', arg => {
    const slug = voiceOf.get(socket.id);
    const p = slug && voice.get(slug)?.get(socket.id);
    if (!p) return;
    const on = typeof arg === 'object' && arg ? !!arg.on : !!arg;
    if (on && slug !== 'douane' && !camAllowed(entry.user)) { socket.emit('voice_cam_refused', { error: CAM_NEEDED }); return; }
    const was = p.video;
    p.video = on;
    if (typeof arg === 'object' && arg && 'ask' in arg) p.camAsk = !!arg.ask;
    if (on && p.listener) p.camEver = true; // un auditeur avec caméra se connecte aussi aux autres auditeurs
    if (!on) camAllowedOf.delete(socket.id); // la caméra s'éteint : les permissions repartent de zéro
    emitVoiceState(slug);
    emitCamBlockedAll(slug);
    // Prévenir le salon quand quelqu'un allume sa caméra
    if (p.video && !was && !entry.ghost) {
      io.to('room:' + slug).emit('system', { room: slug, text: `📷 ${entry.user.username} a allumé sa caméra` });
      io.to('room:' + slug).emit('cam_alert', { room: slug, userId: uid, username: entry.user.username });
    }
  });
  socket.on('voice_signal', ({ to, data } = {}) => {
    const slug = voiceOf.get(socket.id);
    if (!slug || voiceOf.get(String(to)) !== slug || !data) return;
    const m = voice.get(slug);
    const a = m?.get(socket.id), b = m?.get(String(to));
    if (a?.listener && b?.listener && !a.camEver && !b.camEver) return;
    io.to(String(to)).emit('voice_signal', { from: socket.id, data });
  });
  // Caméras que j'ai à l'écran (pour que leurs propriétaires sachent qui les regarde)
  socket.on('cam_watching', list => {
    const slug = voiceOf.get(socket.id);
    if (!slug || !Array.isArray(list)) return;
    const now = new Set(list.slice(0, 40).map(String).filter(id => id !== socket.id && voiceOf.get(id) === slug));
    const before = watching.get(socket.id) || new Set();
    watching.set(socket.id, now);
    for (const id of new Set([...before, ...now])) if (before.has(id) !== now.has(id)) emitCamViewers(id);
  });
  // 🔒 « Demander à voir » une caméra : le propriétaire accepte ou refuse
  socket.on('cam_request', (ownerSocket, ack) => {
    const slug = voiceOf.get(socket.id); ownerSocket = String(ownerSocket || '');
    const owner = slug && voiceOf.get(ownerSocket) === slug ? voice.get(slug)?.get(ownerSocket) : null;
    if (!owner || !owner.video) return ack && ack({ error: 'Cette caméra est éteinte' });
    if (owner.userId === uid) return ack && ack({ error: 'C\'est ta caméra 🙂' });
    if (camBlocksOf(owner.userId).includes(uid)) return ack && ack({ error: 'Cette personne ne partage pas sa caméra avec toi' });
    if (camAllowedOf.get(ownerSocket)?.has(uid)) return ack && ack({ ok: true, already: true });
    const k = uid + '>' + ownerSocket, t = camReqAt.get(k) || 0;
    if (now() - t < 20000) return ack && ack({ error: 'Demande déjà envoyée, patiente un peu ⏳' });
    camReqAt.set(k, now());
    const u = entry.user;
    io.to(ownerSocket).emit('cam_request', { userId: uid, username: u.username, color: u.color, avatar: u.avatar, frame: u.frame });
    ack && ack({ ok: true });
  });
  socket.on('cam_answer', ({ userId, ok } = {}, ack) => {
    const slug = voiceOf.get(socket.id);
    if (!slug) return ack && ack({ error: 'Tu n\'es pas dans le vocal' });
    userId = parseInt(userId, 10); if (!userId || userId === uid) return ack && ack({ error: 'Personne introuvable' });
    if (!camAllowedOf.has(socket.id)) camAllowedOf.set(socket.id, new Set());
    const set = camAllowedOf.get(socket.id);
    if (ok) set.add(userId); else set.delete(userId);
    camReqAt.delete(userId + '>' + socket.id);
    ack && ack({ ok: true, allowed: [...set] });
    for (const p of voiceList(slug)) if (p.userId === userId) { emitCamBlockedMe(p.socketId); io.to(p.socketId).emit('cam_answered', { ownerSocket: socket.id, ok: !!ok, username: entry.user.username }); }
    emitCamViewers(socket.id);
  });
  // Ne plus partager (ou partager de nouveau) sa caméra avec quelqu'un
  socket.on('cam_block', ({ userId, block } = {}, ack) => {
    const target = getUser(parseInt(userId, 10));
    if (!target || target.id === uid) return ack && ack({ error: 'Personne introuvable' });
    if (block) db.prepare('INSERT OR IGNORE INTO cam_blocks (owner_id, viewer_id, created_at) VALUES (?,?,?)').run(uid, target.id, now());
    else db.prepare('DELETE FROM cam_blocks WHERE owner_id=? AND viewer_id=?').run(uid, target.id);
    ack && ack({ ok: true, blocked: camBlocksOf(uid) });
    // Prévenir la personne concernée (dans le vocal) et mettre à jour la liste de ceux qui regardent
    const e = online.get(target.id);
    if (e) for (const sid of e.sockets) if (voiceOf.get(sid)) emitCamBlockedMe(sid);
    for (const sid of entry.sockets) if (voiceOf.get(sid)) emitCamViewers(sid);
  });
  socket.on('cam_blocks', ack => {
    if (typeof ack !== 'function') return;
    const ids = camBlocksOf(uid);
    ack({ blocked: ids.map(id => { const u = getUser(id); return u && { userId: u.id, username: u.username, color: u.color, avatar: u.avatar }; }).filter(Boolean) });
  });

  socket.on('voice_mute', muted => {
    const slug = voiceOf.get(socket.id);
    const p = slug && voice.get(slug)?.get(socket.id);
    if (!p || p.listener) return;
    if (p.forced && !muted) { socket.emit('voice_forced', { on: true }); return; } // micro coupé par le staff : impossible de le rallumer
    p.muted = !!muted;
    emitVoiceState(slug);
  });
  // 🔴 Le staff (ou les gérants du salon) coupe tous les micros d'un coup, ou celui d'une seule personne, sans retirer personne
  socket.on('voice_lock', (on, ack) => {
    const slug = voiceOf.get(socket.id) || entry.room; const room = slug && getRoomBySlug(slug); const u = current();
    if (!room || !(isStaff(u) || canModRoom(u, room))) return ack && ack({ error: 'Action non autorisée' });
    if (on) voiceLock.set(slug, { by: u.username, at: now() }); else voiceLock.delete(slug);
    let n = 0;
    for (const [sid, p] of voice.get(slug) || []) { const g = getUser(p.userId); if (g && isStaff(g)) continue; if (on ? forceMic(slug, sid, true, u.username) : (p.forced && forceMic(slug, sid, false, u.username))) n++; }
    log(u, 'voice_lock', on ? `🔴 A coupé tous les micros du salon ${room.name}` : `🟢 A rendu les micros du salon ${room.name}`);
    emitVoiceState(slug);
    ack && ack({ ok: true, n });
  });
  socket.on('voice_force', ({ to, on } = {}, ack) => {
    const sid = String(to || ''); const slug = voiceOf.get(sid); const room = slug && getRoomBySlug(slug); const u = current();
    if (!room || !(isStaff(u) || canModRoom(u, room))) return ack && ack({ error: 'Action non autorisée' });
    const t = voice.get(slug).get(sid); const g = t && getUser(t.userId);
    if (!t || t.listener) return ack && ack({ error: 'Cette personne n\'est pas au micro' });
    if (on && g && (isStaff(g) || g.id === room.owner_id)) return ack && ack({ error: 'Impossible de couper ce micro' });
    forceMic(slug, sid, !!on, u.username);
    log(u, 'voice_force', `${on ? '🔴 A coupé' : '🟢 A rendu'} le micro de ${t.username} (salon ${room.name})`);
    emitVoiceState(slug);
    ack && ack({ ok: true });
  });
  socket.on('voice_kick', (targetSocketId, ack) => {
    const slug = voiceOf.get(String(targetSocketId));
    const room = slug && getRoomBySlug(slug);
    if (!room || !canManageRoom(current(), room)) return ack && ack({ error: 'Action non autorisée' });
    const target = voice.get(slug)?.get(String(targetSocketId));
    if (!target) return ack && ack({ error: 'Cette personne n\'est plus dans le vocal' });
    if (target.userId === room.owner_id) return ack && ack({ error: 'Impossible de retirer le propriétaire' });
    leaveVoiceBySocket(String(targetSocketId), 'Tu as été retiré du vocal');
    notify(target.userId, { type: 'voice_kick', icon: '🎙️', title: `Tu as été retiré du vocal de « ${room.name} »`, text: `Par ${displayName(current())}.` });
    ack && ack({ ok: true });
  });

  socket.on('disconnect', () => {
    leaveVoiceBySocket(socket.id, null);
    const cid = callOfSocket.get(socket.id);
    if (cid) endCall(cid, { by: socket.id, reason: 'Ton correspondant s\'est déconnecté' });
    entry.sockets.delete(socket.id); entry.devices?.delete(socket.id);
    if (entry.sockets.size === 0) {
      online.delete(uid);
      Games.onUserGone(uid);
      db.prepare('UPDATE users SET last_seen=? WHERE id=?').run(now(), uid);
      // On attend 15 s avant d'annoncer le départ : si la personne revient tout de suite, on n'affiche rien
      if (entry.room && !entry.ghost) {
        const room = entry.room, name = entry.user.username;
        const timer = setTimeout(() => {
          recentLeave.delete(uid);
          if (!online.has(uid)) io.to('room:' + room).emit('system', { room, text: `${name} s'est déconnecté` });
        }, 15000);
        recentLeave.set(uid, { room, timer });
      }
      schedulePresence();
    }
  });
});

// Soldat76-Modo : avertit dans le salon, puis rend muet en cas de récidive
const modStrikes = new Map(); // userId -> { points, at, mutes, muteAt }
function modBotSay(slug, content) {
  io.to('room:' + slug).emit('message', { room: slug, id: 'mod' + now() + Math.random().toString(36).slice(2, 6), userId: 0, username: 'Soldat76-Modo', color: '#ff5a6e', gender: 'x', role: 'bot', avatar: '', bot: true, botIcon: '🛡️', content, createdAt: now(), kind: 'text' });
}
function modBotStrike(u, room, scanned) {
  const st = getSettings();
  if (st.modBotEnabled === '0') return;
  log(null, 'modbot', `🛡️ Soldat76-Modo : message de ${u.username} masqué dans « ${room.name} » (${scanned.found.join(', ')})`);
  if (isStaff(u)) return; // l'équipe n'est pas sanctionnée, le mot est juste masqué
  const max = Math.min(10, Math.max(1, parseInt(st.modBotWarnings, 10) || 3));
  const base = Math.min(1440, Math.max(1, parseInt(st.modBotMuteMinutes, 10) || 5));
  const t = now();
  const s = modStrikes.get(u.id) || { points: 0, at: t, mutes: 0, muteAt: 0 };
  if (t - s.at > 30 * 60 * 1000) s.points = 0;          // les avertissements s'effacent après 30 min
  if (t - s.muteAt > 24 * 3600 * 1000) s.mutes = 0;     // la récidive s'efface après 24 h
  s.points += scanned.level; s.at = t;
  modStrikes.set(u.id, s);
  if (s.points < max) {
    const grave = scanned.level >= 2;
    modBotSay(room.slug, `${grave ? '⛔' : '⚠️'} @${u.username}, ${grave ? 'les insultes ne sont pas tolérées ici' : 'surveille ton langage'} ! Avertissement ${s.points}/${max}${grave ? ' (compte double)' : ''}.`);
    return;
  }
  // Sanction : muet, de plus en plus long en cas de récidive (5, 10, 20 min…)
  const minutes = Math.min(1440, base * 2 ** s.mutes);
  s.mutes++; s.muteAt = t; s.points = 0;
  const until = t + minutes * 60000;
  db.prepare('UPDATE users SET muted_until=? WHERE id=?').run(until, u.id);
  log(null, 'mute', `🛡️ Soldat76-Modo : ${u.username} rendu muet ${fmtDuration(minutes)} (langage grossier)`);
  notify(u.id, { type: 'mute', icon: '🔇', title: `Tu es rendu muet pendant ${fmtDuration(minutes)}`, text: 'Le Soldat76-Modo t\'a averti plusieurs fois pour langage grossier ou insultes.', data: { until }, important: true });
  const e = online.get(u.id);
  if (e) for (const sid of e.sockets) {
    leaveVoiceBySocket(sid, null);
    if (callOfSocket.has(sid)) endCall(callOfSocket.get(sid), { by: sid, reason: 'Appel interrompu' });
  }
  modBotSay(room.slug, `🔇 ${u.username} est rendu muet pendant ${fmtDuration(minutes)} pour langage grossier. Restons respectueux 💜`);
  emitToStaff('staff_alert', { text: `🛡️ Soldat76-Modo a rendu ${u.username} muet ${fmtDuration(minutes)} (dans ${room.name})` });
}

// ---------- Salon « Patch note » : le bot annonce les nouveautés (voir patchnotes.js) ----------
const PATCH_SLUG = 'patchnote';
const PATCH_SHOWN = 20; // 📝 nombre de patch notes affichées dans le salon (les plus récentes)
const PATCH_BOT = { username: 'Soldat76-Patch', color: '#7cc8ff', icon: '📝' };
function patchText(n) {
  const d = new Date(n.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
  const part = (t, list) => list && list.length ? `\n\n${t}\n` + list.map(x => '• ' + x).join('\n') : '';
  return `theparadise bonjour\n\n${n.staff ? '🛡️ Réservé au staff (les membres ne voient pas cette patch note)\n\n' : ''}📝 Patch note n°${n.id} du ${d}${n.title ? ' : ' + n.title : ''}`
    + part('✨ Ajouts', n.added) + part('🔧 Modifications', n.changed) + part('🗑️ Retraits', n.removed)
    + '\n\ncreate by Anthony';
}
const patchMsg = n => ({ room: PATCH_SLUG, id: 'patch' + n.id, userId: 0, username: PATCH_BOT.username, color: PATCH_BOT.color, gender: 'x', role: 'bot', avatar: '', bot: true, botIcon: PATCH_BOT.icon, content: patchText(n), createdAt: new Date(n.date + 'T12:00:00Z').getTime(), kind: 'text' });
// 🛡️ une patch note avec « staff: true » n'est visible que par le staff
const patchFor = u => require('./patchnotes').filter(n => !n.staff || isStaff(u));
const patchHistory = u => { try { delete require.cache[require.resolve('./patchnotes')]; return [...patchFor(u)].sort((a, b) => a.id - b.id).slice(-PATCH_SHOWN).map(patchMsg); /* seulement les plus récentes, pour que le salon reste lisible */ /* toujours dans l'ordre des numéros */ } catch (e) { console.error('patchnotes.js', e.message); return []; } };
const patchLast = u => { try { return Math.max(0, ...(u === undefined ? require('./patchnotes') : patchFor(u)).map(n => n.id)); } catch (e) { return 0; } };
// Nouvelle patch note : tous les membres venus ces 30 derniers jours reçoivent une notification (une seule fois)
setTimeout(() => {
  const last = patchLast(), done = parseInt(getSettings().patchNotified || '0', 10);
  if (!last || last <= done) return;
  setSetting('patchNotified', String(last));
  if (!done) return; // première installation : pas d'avalanche de notifications
  let news; try { news = require('./patchnotes').filter(x => x.id > done).sort((a, b) => b.id - a.id); } catch (e) { return; }
  const users = db.prepare('SELECT * FROM users WHERE is_guest=0 AND last_seen>?').all(now() - 30 * 24 * 3600 * 1000);
  for (const u of users) {
    const n = news.find(x => !x.staff || isStaff(u)); // la plus récente que cette personne a le droit de voir
    if (n) notify(u.id, { type: 'patch', icon: '📝', title: `Nouveauté sur le site : ${n.title || 'patch note n°' + n.id}`, text: 'Va voir le salon 📝 Patch note pour tout découvrir !', data: { slug: 'patchnote' } });
  }
}, 15000).unref();

// ❤️ les réactions possibles, et celles de chaque message : { emoji: [ids des membres] }
const REACTIONS = ['❤️', '😂', '🔥', '👍', '😮', '😢', '🎉', '💯'];
function reactionsOf(ids) {
  const out = {}; if (!ids.length) return out;
  for (const r of db.prepare(`SELECT message_id, user_id, emoji FROM message_reactions WHERE message_id IN (${ids.map(() => '?').join(',')}) ORDER BY created_at`).all(...ids)) ((out[r.message_id] = out[r.message_id] || {})[r.emoji] = out[r.message_id][r.emoji] || []).push(r.user_id);
  return out;
}
const withReactions = list => { const R = reactionsOf(list.map(m => m.id).filter(Number.isInteger)); for (const m of list) if (R[m.id]) m.reactions = R[m.id]; return list; };
const EDIT_WINDOW = 15 * 60 * 1000; // on peut corriger son message pendant 15 minutes
function msgOut(m) {
  // Message signé « Modération » (super-admin en mode fantôme anonyme) : l'identité reste visible dans l'admin
  if (m.anon) return { id: m.id, userId: 0, username: 'Modération', color: '#c3b8ff', gender: 'x', role: 'moderation', avatar: '', nameEffect: 'glow', frame: 'none', isBirthday: false,
    content: m.content, createdAt: m.created_at, kind: m.kind || 'text', media: m.media || '', duration: m.duration || 0, anon: true };
  return { id: m.id, userId: m.user_id, username: m.username, color: m.color, gender: m.gender, role: m.role, ...miniUser(m), content: m.content, createdAt: m.created_at, kind: m.kind || 'text', media: m.media || '', duration: m.duration || 0, editedAt: m.edited_at || 0, staffOnly: !!m.staff_only };
}

// Nettoyage : invités inactifs depuis 24 h et vieux messages (30 jours)
setInterval(() => {
  const day = now() - 24 * 3600 * 1000;
  const ids = db.prepare('SELECT id FROM users WHERE is_guest=1 AND banned=0 AND last_seen<?').all(day).map(r => r.id).filter(id => !online.has(id));
  ids.forEach(id => deleteUserRecord(getUser(id)));
  db.prepare('DELETE FROM messages WHERE created_at<?').run(now() - 30 * 24 * 3600 * 1000);
  db.prepare('DELETE FROM notifications WHERE created_at<?').run(now() - 30 * 24 * 3600 * 1000);
  db.prepare('DELETE FROM logs WHERE created_at<?').run(now() - 90 * 24 * 3600 * 1000);
  db.prepare("DELETE FROM private_messages WHERE kind='audio' AND created_at<?").run(now() - 30 * 24 * 3600 * 1000);
  for (const f of fs.readdirSync(uploadDir)) {
    if (!f.startsWith('audio-') && !f.startsWith('img-')) continue;
    try { if (fs.statSync(path.join(uploadDir, f)).mtimeMs < now() - 30 * 24 * 3600 * 1000) fs.unlinkSync(path.join(uploadDir, f)); } catch (e) {}
  }
}, 3600 * 1000).unref();

let lastTheme = activeTheme();
setInterval(() => {
  const t = activeTheme();
  if (t !== lastTheme) { lastTheme = t; io.emit('site_changed', { site: siteInfo() }); }
  for (const e of online.values()) celebrateBirthday(getUser(e.user.id));
}, 10 * 60 * 1000).unref();

server.listen(PORT, () => { console.log(`✨ The Paradise en ligne sur http://localhost:${PORT}`); Discord.started(PORT); if (Discord.enabled.promo || Discord.enabled.log) console.log(`📣 Discord : pub ${Discord.enabled.promo ? 'activée' : 'non réglée'} · journaux ${Discord.enabled.log ? 'activés' : 'non réglés'}`); });
