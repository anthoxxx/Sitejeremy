// The Paradise — 🎱 Le Bingo : le loto du Paradise, avec des lots à gagner
// Les boules de 1 à 90 sortent une par une. Chaque carton a 3 lignes de 5 numéros.
// On joue d'abord la QUINE (une ligne), puis la DOUBLE QUINE (deux lignes), puis le CARTON PLEIN (les 3 lignes).
// La cagnotte se remplit avec les cartons achetés + un bonus du Paradise ; le carton plein gagne en plus un 🎁 lot surprise.
const SLUG = 'bingo';
const HOST = { username: 'Mamie Lolo', color: '#ff7ad9', icon: '🎱' };
const CARD_PRICE = 10;            // prix d'un carton
const MAX_CARDS = 4;              // cartons par joueur et par partie
const FREE_GAMES_PER_DAY = 10;    // 1 carton offert par partie, 10 parties par jour
const HOUSE_PER_PLAYER = 25;      // le Paradise ajoute 25 pièces à la cagnotte par joueur (avec un carton offert)
const HOUSE_BASE = 30;            // + 30 pièces dès qu'il y a au moins 2 joueurs
const FAST = Number(process.env.BINGO_FAST) || 1; // seulement pour les tests
const LOBBY_MS = 45000 / FAST, DRAW_MS = 3800 / FAST, WIN_PAUSE_MS = 7000 / FAST, END_MS = 25000 / FAST;
const STAGES = [
  { key: 'quine', name: 'Quine', icon: '🥉', rows: 1, share: 0.2, text: 'une ligne complète' },
  { key: 'double', name: 'Double quine', icon: '🥈', rows: 2, share: 0.3, text: 'deux lignes complètes' },
  { key: 'plein', name: 'Carton plein', icon: '🥇', rows: 3, share: 0.5, text: 'tout le carton' },
];
// quelques surnoms de boules, comme au loto du village
const NICK = { 1: 'le petit premier', 7: 'le porte-bonheur', 9: 'le neuf tout neuf', 10: 'la dizaine', 13: 'le chanceux', 22: 'les deux cocottes', 25: 'Noël', 44: 'les deux chaises', 50: 'la moitié', 75: 'le Paradise', 88: 'les deux bonshommes de neige', 90: 'le grand-père' };
const parisDay = (ts = Date.now()) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ts);
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Un carton de loto : 3 lignes × 9 colonnes, 5 numéros par ligne. Colonne 1 = 1 à 9, colonne 2 = 10 à 19 … colonne 9 = 80 à 90.
function makeCard() {
  for (;;) {
    const rows = [0, 1, 2].map(() => shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 5).sort((a, b) => a - b));
    const perCol = Array(9).fill(0);
    rows.forEach(r => r.forEach(c => perCol[c]++));
    if (perCol.some(n => n === 0)) continue; // chaque colonne a au moins un numéro, comme un vrai carton
    const grid = [Array(9).fill(0), Array(9).fill(0), Array(9).fill(0)];
    for (let c = 0; c < 9; c++) {
      const lo = c === 0 ? 1 : c * 10, hi = c === 8 ? 90 : c * 10 + 9;
      const pool = shuffle(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)).slice(0, perCol[c]).sort((a, b) => a - b);
      let k = 0;
      for (let r = 0; r < 3; r++) if (rows[r].includes(c)) grid[r][c] = pool[k++];
    }
    return grid;
  }
}
const rowsDone = (grid, drawn) => grid.filter(row => row.every(n => !n || drawn.has(n))).length;
// combien de numéros il manque pour gagner l'étape en cours
function missing(grid, drawn, need) {
  const left = grid.map(row => row.filter(n => n && !drawn.has(n)).length).sort((a, b) => a - b);
  return left.slice(0, need).reduce((a, b) => a + b, 0);
}

module.exports = function setupBingo({ io, db, coins, getOnline, notify = () => {}, notifyLive = () => {}, track = () => {}, log = () => {} }) {
  const now = () => Date.now();
  db.exec(`CREATE TABLE IF NOT EXISTS bingo_scores (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    games INTEGER NOT NULL DEFAULT 0, quines INTEGER NOT NULL DEFAULT 0, doubles INTEGER NOT NULL DEFAULT 0, pleins INTEGER NOT NULL DEFAULT 0, won INTEGER NOT NULL DEFAULT 0)`);
  const addScore = (id, f) => db.prepare(`INSERT INTO bingo_scores (user_id, games, quines, doubles, pleins, won) VALUES (?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET games=games+excluded.games, quines=quines+excluded.quines, doubles=doubles+excluded.doubles, pleins=pleins+excluded.pleins, won=won+excluded.won`)
    .run(id, f.games || 0, f.quines || 0, f.doubles || 0, f.pleins || 0, f.won || 0);
  const leaderboard = () => db.prepare('SELECT s.*, u.username, u.color FROM bingo_scores s JOIN users u ON u.id=s.user_id WHERE s.won>0 ORDER BY s.pleins DESC, s.won DESC LIMIT 5').all()
    .map(r => ({ id: r.user_id, username: r.username, color: r.color, pleins: r.pleins, quines: r.quines + r.doubles, won: r.won }));
  // 🎁 les lots surprises : un objet de la boutique que le gagnant n'a pas encore (sinon des pièces en plus)
  const LOTS = () => coins.SHOP.filter(i => ['badge', 'frame', 'name'].includes(i.slot) && i.price > 0 && i.price <= 500 && !i.exclusive);
  const freeUsed = new Map(); // `${uid}:${jour}` -> parties avec carton offert
  const lotsToday = new Map(); // `${uid}:${jour}` -> lots objets gagnés

  let msgSeq = 1, timer = null, lb = leaderboard(), cardSeq = 1;
  const g = { phase: 'lobby', no: 0, startAt: 0, countdownFrom: 0, drawn: [], drawnSet: new Set(), last: 0, stage: 0, players: new Map(), cards: new Map(), winners: [], pot: 0, line: '', lastWin: null };
  const say = content => io.to('room:' + SLUG).emit('message', { room: SLUG, id: 'bg' + (msgSeq++), userId: 0, username: HOST.username, color: HOST.color, gender: 'x', role: 'bot', avatar: '', bot: true, botIcon: HOST.icon, content, createdAt: now(), kind: 'text' });
  const potTotal = () => g.pot + (g.players.size >= 2 ? HOUSE_BASE : 0);
  const prizes = () => STAGES.map(s => Math.max(1, Math.floor(potTotal() * s.share)));
  const ballName = n => `${n}${NICK[n] ? ` (${NICK[n]})` : ''}`;

  const stateFor = viewerId => {
    const need = STAGES[Math.min(g.stage, 2)].rows;
    return {
      phase: g.phase, no: g.no, startAt: g.startAt, drawn: g.drawn, last: g.last, stage: g.stage, stages: STAGES.map(s => ({ key: s.key, name: s.name, icon: s.icon, text: s.text, rows: s.rows })),
      pot: potTotal(), prizes: prizes(), winners: g.winners, lastWin: g.lastWin, line: g.line, leaderboard: lb, now: now(), cardPrice: CARD_PRICE, maxCards: MAX_CARDS,
      players: [...g.players.values()].map(p => ({ id: p.id, username: p.username, color: p.color, avatar: p.avatar, cards: p.cards.length,
        missing: g.phase === 'lobby' ? null : Math.min(...p.cards.map(id => missing(g.cards.get(id).grid, g.drawnSet, need))) })),
      mine: (g.players.get(viewerId)?.cards || []).map(id => ({ id, grid: g.cards.get(id).grid })),
      freeLeft: viewerId ? Math.max(0, FREE_GAMES_PER_DAY - (freeUsed.get(`${viewerId}:${parisDay()}`) || 0)) : 0,
    };
  };
  const broadcast = () => {
    for (const e of getOnline().values()) if (e.room === SLUG) for (const sid of e.sockets) io.to(sid).emit('bingo', stateFor(e.user.id));
    // les joueurs partis du salon reçoivent quand même l'état (leurs cartons jouent toujours)
    for (const p of g.players.values()) { const e = getOnline().get(p.id); if (e && e.room !== SLUG) for (const sid of e.sockets) io.to(sid).emit('bingo', stateFor(p.id)); }
  };
  const setTimer = (ms, fn) => { clearTimeout(timer); timer = setTimeout(fn, ms); };

  function start() {
    clearTimeout(timer);
    if (g.phase !== 'lobby' || !g.players.size) return;
    g.phase = 'draw'; g.no++; g.drawn = []; g.drawnSet = new Set(); g.last = 0; g.stage = 0; g.winners = []; g.lastWin = null; g.startAt = 0;
    g.bag = shuffle(Array.from({ length: 90 }, (_, i) => i + 1));
    const p = prizes();
    g.line = `🎱 C'est parti ! On joue la Quine pour ${p[0]} 💰`;
    say(`🎱 Le Bingo commence avec ${g.players.size} joueur${g.players.size > 1 ? 's' : ''} et ${g.cards.size} carton${g.cards.size > 1 ? 's' : ''} ! Cagnotte : ${potTotal()} 💰. 🥉 Quine (une ligne) : ${p[0]} 💰 · 🥈 Double quine (deux lignes) : ${p[1]} 💰 · 🥇 Carton plein : ${p[2]} 💰 + 🎁 un lot surprise !`);
    for (const pl of g.players.values()) notifyLive(pl.id, { type: 'game', icon: '🎱', title: 'Le Bingo commence ! Tes cartons sont prêts', data: { slug: SLUG } });
    broadcast();
    setTimer(1500, draw);
  }
  function draw() {
    if (g.phase !== 'draw') return;
    const n = g.bag.pop();
    if (!n) return end();
    g.drawn.push(n); g.drawnSet.add(n); g.last = n;
    g.line = `🎱 Le ${ballName(n)} !`;
    // qui gagne l'étape en cours ?
    const st = STAGES[g.stage];
    const winCards = [...g.cards.values()].filter(c => rowsDone(c.grid, g.drawnSet) >= st.rows);
    if (winCards.length) return win(winCards);
    broadcast();
    setTimer(DRAW_MS, draw);
  }
  function win(winCards) {
    const st = STAGES[g.stage], prize = prizes()[g.stage];
    const each = Math.max(1, Math.floor(prize / winCards.length));
    const byUser = new Map();
    for (const c of winCards) byUser.set(c.uid, (byUser.get(c.uid) || 0) + 1);
    const users = [];
    for (const [uid, n] of byUser) {
      const p = g.players.get(uid); if (!p) continue;
      const amount = each * n;
      coins.earn(uid, amount, `🎱 ${st.name} au Bingo`, { boost: false });
      p.won = (p.won || 0) + amount;
      p[st.key] = (p[st.key] || 0) + 1;
      let lot = null;
      if (st.key === 'plein') lot = giveLot(uid);
      track(uid, 'game_win');
      users.push({ id: uid, username: p.username, color: p.color, amount, cards: n, lot });
      notify(uid, { type: 'game', icon: st.icon, title: `${st.name} au Bingo ! +${amount} 💰${lot ? ' + ' + lot.icon + ' ' + lot.name : ''}`, text: `Avec le ${g.last}`, data: { slug: SLUG } });
    }
    const w = { stage: g.stage, name: st.name, icon: st.icon, ball: g.last, balls: g.drawn.length, users };
    g.winners.push(w); g.lastWin = w;
    const names = users.map(u => u.username).join(', ');
    g.line = `${st.icon} ${st.name.toUpperCase()} pour ${names} !`;
    say(`${st.icon} ${st.name.toUpperCase()} ! Avec le ${g.last}, ${users.map(u => `${u.username} gagne ${u.amount} 💰${u.lot ? ` et le lot ${u.lot.icon} ${u.lot.name}` : ''}`).join(' · ')}`);
    log(null, 'game', `🎱 Bingo ${st.name} : ${users.map(u => `${u.username} +${u.amount}`).join(', ')}`);
    g.phase = 'pause';
    broadcast();
    setTimer(WIN_PAUSE_MS, () => {
      g.stage++; g.lastWin = null;
      if (g.stage >= STAGES.length) return end();
      g.phase = 'draw';
      g.line = `On continue ! On joue la ${STAGES[g.stage].name} pour ${prizes()[g.stage]} 💰`;
      broadcast();
      setTimer(2500, draw);
    });
  }
  function giveLot(uid) {
    const day = `${uid}:${parisDay()}`;
    const others = g.players.size >= 2;
    const have = new Set(coins.owned(uid));
    const choices = LOTS().filter(i => !have.has(i.id));
    // un objet par jour au plus, et seulement s'il y avait au moins 2 joueurs ; sinon un bonus en pièces
    if (others && (lotsToday.get(day) || 0) < 1 && choices.length) {
      const item = choices[rnd(choices.length)];
      db.prepare('INSERT OR IGNORE INTO inventory (user_id,item,created_at) VALUES (?,?,?)').run(uid, item.id, now());
      lotsToday.set(day, (lotsToday.get(day) || 0) + 1);
      return { kind: 'item', id: item.id, icon: item.icon, name: item.name };
    }
    const bonus = others ? 40 : 15;
    coins.earn(uid, bonus, '🎁 Lot surprise du Bingo', { boost: false });
    return { kind: 'coins', icon: '💰', name: `${bonus} pièces bonus` };
  }
  function end() {
    clearTimeout(timer);
    g.phase = 'end'; g.startAt = 0;
    for (const p of g.players.values()) addScore(p.id, { games: 1, quines: p.quine || 0, doubles: p.double || 0, pleins: p.plein || 0, won: p.won || 0 });
    lb = leaderboard();
    g.line = '🎉 Fin de la partie ! Merci à tous. Nouvelle partie dans un instant…';
    broadcast();
    setTimer(END_MS, toLobby);
  }
  function toLobby() {
    clearTimeout(timer);
    Object.assign(g, { phase: 'lobby', startAt: 0, drawn: [], drawnSet: new Set(), last: 0, stage: 0, players: new Map(), cards: new Map(), winners: [], pot: 0, lastWin: null,
      line: '🎱 Prends ton carton ! La partie démarre 45 secondes après le premier carton.' });
    broadcast();
  }
  toLobby();

  function buy(u) {
    if (u.is_guest) return { error: 'Inscris-toi pour jouer au Bingo' };
    if (g.phase !== 'lobby') return { error: 'La partie est en cours : attends la prochaine pour prendre un carton' };
    let p = g.players.get(u.id);
    if (p && p.cards.length >= MAX_CARDS) return { error: `${MAX_CARDS} cartons maximum par partie` };
    const day = `${u.id}:${parisDay()}`;
    const first = !p;
    const free = first && (freeUsed.get(day) || 0) < FREE_GAMES_PER_DAY;
    if (!free && !coins.spend(u.id, CARD_PRICE, '🎱 Carton de Bingo')) return { error: `Il te faut ${CARD_PRICE} 💰 pour un carton` };
    if (!p) { p = { id: u.id, username: u.username, color: u.color, avatar: u.avatar || '', cards: [] }; g.players.set(u.id, p); }
    if (free) { freeUsed.set(day, (freeUsed.get(day) || 0) + 1); g.pot += HOUSE_PER_PLAYER; if (freeUsed.size > 20000) freeUsed.clear(); }
    else g.pot += CARD_PRICE;
    const id = cardSeq++;
    g.cards.set(id, { id, uid: u.id, grid: makeCard() });
    p.cards.push(id);
    if (first) { say(`🎱 ${u.username} prend un carton ! (${g.players.size} joueur${g.players.size > 1 ? 's' : ''})`); track(u.id, 'game'); }
    if (!g.startAt) { g.startAt = now() + LOBBY_MS; g.countdownFrom = now(); setTimer(LOBBY_MS, start); }
    broadcast();
    return { ok: true, free };
  }

  function onConnection(socket, uid, currentUser) {
    const guard = (fn, inRoom = true) => (...args) => {
      const ack = typeof args[args.length - 1] === 'function' ? args.pop() : null;
      const u = currentUser();
      if (!u || (inRoom && !socket.rooms.has('room:' + SLUG))) return ack && ack({ error: 'Viens dans le salon Bingo pour jouer' });
      const r = fn(u, ...args);
      if (ack) ack(r || { ok: true });
    };
    socket.on('bg_state', ack => typeof ack === 'function' && ack(stateFor(uid)));
    socket.on('bg_buy', guard(u => buy(u)));
    socket.on('bg_start', guard(u => {
      if (g.phase !== 'lobby') return { error: 'La partie a déjà commencé' };
      if (!g.players.has(u.id)) return { error: 'Prends d\'abord un carton' };
      if (now() - g.countdownFrom < 15000 / FAST) return { error: 'Attends encore un peu que les autres prennent leur carton' };
      start();
    }));
  }
  function command(user, text) {
    const c = text.trim().toLowerCase();
    if (c === '!aide' || c === '!bingo') say(`🎱 Le Bingo : prends un carton (le premier est offert, ${CARD_PRICE} 💰 les suivants, ${MAX_CARDS} au maximum). Les boules de 1 à 90 sortent une par une et tes numéros se cochent tout seuls. 🥉 Quine = une ligne, 🥈 Double quine = deux lignes, 🥇 Carton plein = tout le carton, avec un 🎁 lot surprise ! Plus il y a de cartons, plus la cagnotte est grosse.`);
    return Promise.resolve();
  }
  return { onConnection, command, has: slug => slug === SLUG, SLUG };
};
