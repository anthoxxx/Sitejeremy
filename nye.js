// The Paradise — 🪩 Le Réveillon du 31 décembre : un écran géant qui passe des remix des années 80 pour tout le monde en même temps,
// avec le compte à rebours jusqu'à minuit (heure de Paris), puis « Bonne année » en musique.
// Actif le 31 décembre toute la journée et jusqu'à 3 h du matin le 1er janvier. (Tests : NYE_FORCE=1, NYE_MIDNIGHT=horodatage)
module.exports = function createNye({ io, search, isEmbeddable, log }) {
  const SONGS = [
    ['Modern Talking', 'Cheri Cheri Lady'], ['Modern Talking', 'You\'re My Heart You\'re My Soul'], ['Michael Jackson', 'Billie Jean'],
    ['a-ha', 'Take On Me'], ['Rick Astley', 'Never Gonna Give You Up'], ['Cyndi Lauper', 'Girls Just Want to Have Fun'],
    ['Eurythmics', 'Sweet Dreams'], ['Madonna', 'Like a Prayer'], ['Whitney Houston', 'I Wanna Dance with Somebody'],
    ['Kim Wilde', 'Cambodia'], ['Desireless', 'Voyage Voyage'], ['Images', 'Les Démons de minuit'], ['Indochine', 'L\'aventurier'],
    ['Bonnie Tyler', 'Holding Out for a Hero'], ['Laura Branigan', 'Self Control'], ['Sandra', 'Maria Magdalena'], ['C.C. Catch', 'I Can Lose My Heart Tonight'],
    ['Dead or Alive', 'You Spin Me Round'], ['Toto', 'Africa'], ['Europe', 'The Final Countdown'], ['Wham!', 'Wake Me Up Before You Go-Go'],
    ['Soft Cell', 'Tainted Love'], ['Depeche Mode', 'Just Can\'t Get Enough'], ['Pet Shop Boys', 'West End Girls'], ['Michael Jackson', 'Beat It'],
    ['Kool & the Gang', 'Celebration'], ['Irene Cara', 'Flashdance... What a Feeling'], ['Ottawan', 'D.I.S.C.O.'], ['Gala', 'Freed from Desire'],
    ['Baltimora', 'Tarzan Boy'], ['Survivor', 'Eye of the Tiger'], ['Duran Duran', 'Hungry Like the Wolf'], ['Tears for Fears', 'Everybody Wants to Rule the World'],
    ['Jean-Jacques Goldman', 'Quand la musique est bonne'], ['Gold', 'Capitaine abandonné'], ['Patrick Hernandez', 'Born to Be Alive'], ['Opus', 'Live Is Life'],
  ];
  const NEW_YEAR = { q: 'ABBA Happy New Year', title: '🥂 ABBA — Happy New Year' };
  const now = () => Date.now();
  const paris = t => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
    return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
  };
  // l'heure exacte du prochain minuit du 1er janvier, à Paris
  function midnight() {
    if (process.env.NYE_MIDNIGHT) return +process.env.NYE_MIDNIGHT;
    const t = now(), p = paris(t);
    if (p.m === 1 && p.d === 1) return t - ((p.h * 3600 + p.mi * 60 + p.s) * 1000 + t % 1000);
    return t + (24 * 3600 - (p.h * 3600 + p.mi * 60 + p.s)) * 1000 - t % 1000;
  }
  function active() {
    if (process.env.NYE_FORCE) return true;
    const p = paris(now());
    return (p.m === 12 && p.d === 31) || (p.m === 1 && p.d === 1 && p.h < 3);
  }
  let order = [], cur = null, timer = null, busy = false, celebrated = false, retryAt = 0;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  async function find(q, title) {
    try {
      const res = (await search(q, 12 * 60)).filter(r => r.duration >= 90);
      for (const r of res.slice(0, 4)) if (await isEmbeddable(r.videoId)) return { videoId: r.videoId, title: title || r.title, duration: r.duration };
    } catch (e) {}
    return null;
  }
  const state = () => {
    const mid = midnight(), p = paris(now());
    return { active: active(), midnight: mid, year: p.m === 1 ? p.y : p.y + 1, serverNow: now(), track: cur };
  };
  const send = () => io.emit('nye', state());
  async function play(track) {
    cur = { ...track, at: now() };
    clearTimeout(timer);
    timer = setTimeout(next, Math.max(20, track.duration) * 1000 + 1500);
    send();
  }
  async function next() {
    if (busy) return; busy = true;
    try {
      if (!active()) { cur = null; send(); return; }
      for (let tries = 0; tries < 6; tries++) {
        if (!order.length) order = shuffle(SONGS.slice());
        const [artist, title] = order.shift();
        const t = await find(`${artist} ${title} remix 80`, `${artist} — ${title} (remix)`);
        if (t) return play(t);
      }
      retryAt = now() + 60e3; // YouTube ne répond pas : on réessaie dans une minute
    } finally { busy = false; }
  }
  // 🎆 à minuit pile : « Happy New Year » pour tout le monde
  async function tick() {
    const on = active();
    if (on && !cur && !busy && now() > retryAt) next();
    if (!on && cur) { cur = null; clearTimeout(timer); send(); }
    const left = midnight() - now();
    if (on && !celebrated && left <= 1500 && left > -60e3) {
      celebrated = true;
      const t = await find(NEW_YEAR.q, NEW_YEAR.title);
      if (t) play(t); else send();
      log && log('🎆 Bonne année : la musique du Nouvel An est lancée');
    }
  }
  setInterval(tick, 1000);
  setTimeout(tick, 3000);
  return {
    onConnection(socket) {
      socket.emit('nye', state());
      socket.on('nye_get', ack => typeof ack === 'function' && ack(state()));
    },
    state,
  };
};
