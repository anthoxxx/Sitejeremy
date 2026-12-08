// The Paradise — 🎱 Le Bingo : la boule qui sort, les cartons, la cagnotte et les lots
const Bingo = {
  SLUG: 'bingo', data: null, offset: 0, welcomed: false, tick: null, mini: false, ctx: null, lastBall: 0, board: false,
  marks: new Set(), // les numéros cochés à la main (mode « je coche moi-même »)

  active() { return state.view?.type === 'room' && state.view.slug === this.SLUG; },
  pref(k, def) { try { const v = localStorage.getItem('lc_bg_' + k); return v === null ? def : v === '1'; } catch (e) { return def; } },
  setPref(k, v) { try { localStorage.setItem('lc_bg_' + k, v ? '1' : '0'); } catch (e) {} },
  onView() {
    const box = $('bgStage');
    if (!this.active()) { box.classList.add('hidden'); box.replaceChildren(); clearInterval(this.tick); this.tick = null; return; }
    box.classList.remove('hidden');
    socket.emit('bg_state', d => this.update(d));
    if (!this.tick) this.tick = setInterval(() => this.updateTimer(), 250);
    if (!this.welcomed) {
      this.welcomed = true;
      addBotMessage({ username: 'Mamie Lolo', botIcon: '🎱', color: '#ff7ad9', content: `Coucou ${state.me.username} ! 🎱 Bienvenue au Bingo du Paradise. Prends un carton (le premier est offert), les boules de 1 à 90 sortent une par une. 🥉 Quine = une ligne, 🥈 Double quine = deux lignes, 🥇 Carton plein = tout le carton, avec un 🎁 lot surprise ! Tape !aide pour les règles.`, createdAt: Date.now() }, true);
    }
  },
  update(d) {
    if (!d) return;
    const prev = this.data;
    this.offset = d.now - Date.now();
    this.data = d;
    if (!prev || prev.no !== d.no) this.marks = new Set();
    if (d.last && d.last !== this.lastBall && d.phase !== 'lobby') { this.lastBall = d.last; if (this.active()) { this.sfx('ball'); this.say(d.last); } }
    if (d.lastWin && prev?.lastWin?.stage !== d.lastWin.stage) {
      const me = d.lastWin.users.find(u => u.id === state.me.id);
      this.sfx(me ? 'win' : 'other');
      if (me) toast(`${d.lastWin.icon} ${d.lastWin.name} ! +${me.amount} 💰${me.lot ? ' + ' + me.lot.icon + ' ' + me.lot.name : ''}`);
    }
    if (d.phase === 'lobby') this.lastBall = 0;
    if (this.active()) this.render();
  },
  emit(ev, arg, cb) { socket.emit(ev, arg, r => { if (r?.error) toast(r.error); cb && cb(r); }); },
  // 🗣️ la voix qui annonce les boules
  say(n) {
    if (!this.pref('voice', true) || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(n >= 10 ? `${n}. ${String(n).split('').join(', ')}` : String(n));
      u.lang = 'fr-FR'; u.rate = 1; u.pitch = 1.1;
      speechSynthesis.speak(u);
    } catch (e) {}
  },
  sfx(kind) {
    if (!this.pref('sound', true)) return;
    try {
      const ctx = this.ctx || (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
      const t = ctx.currentTime;
      const tone = (f, s, dur, vol = .07, type = 'triangle') => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t + s); g.gain.exponentialRampToValueAtTime(.0001, t + s + dur); o.connect(g).connect(ctx.destination); o.start(t + s); o.stop(t + s + dur + .02); };
      if (kind === 'ball') { tone(520, 0, .08, .05, 'square'); tone(880, .06, .18); }
      if (kind === 'win') [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, i * .11, .3, .09));
      if (kind === 'other') [659, 784, 988].forEach((f, i) => tone(f, i * .12, .25));
      if (kind === 'buy') [784, 1046].forEach((f, i) => tone(f, i * .08, .15));
    } catch (e) {}
  },
  colorOf: n => ['#ff5d73', '#ff9f43', '#ffd166', '#4cd964', '#2ec4b6', '#4ea8ff', '#8b6cff', '#ff6ad5', '#f4f4f4'][Math.min(8, Math.floor((n === 90 ? 89 : n) / 10))],
  ball(n, cls = '') { return el('span', { class: 'bg-ball ' + cls, style: `--c:${this.colorOf(n)}` }, el('b', {}, n)); },

  render() {
    const box = $('bgStage'), d = this.data;
    if (!d) return;
    const me = state.me.id, mine = d.mine, playing = mine.length > 0;
    const drawn = new Set(d.drawn), auto = this.pref('auto', true);
    box.classList.toggle('mini', this.mini);
    const stage = d.stages[Math.min(d.stage, 2)];
    // ---- en haut : le titre, la cagnotte et les boutons
    const top = el('div', { class: 'bg-top' },
      el('span', { class: 'bg-logo' }, '🎱'), el('b', { class: 'pa-title' }, 'Le Bingo'),
      el('span', { class: 'pa-chip' }, `💰 Cagnotte ${d.pot}`),
      el('span', { style: 'flex:1' }), el('span', { class: 'pa-timer bg-timer' }),
      el('button', { class: 'btn btn-sm bg-tgl', title: 'Annonce des boules à voix haute', onclick: () => { this.setPref('voice', !this.pref('voice', true)); this.render(); } }, this.pref('voice', true) ? '🗣️' : '🔇'),
      el('button', { class: 'btn btn-sm', title: this.mini ? 'Agrandir' : 'Réduire', onclick: () => { this.mini = !this.mini; this.render(); } }, this.mini ? '🎱' : '▁'));
    // ---- les lots de la partie
    const prizes = el('div', { class: 'bg-prizes' }, ...d.stages.map((s, i) => {
      const w = d.winners.find(x => x.stage === i);
      return el('div', { class: 'bg-prize' + (d.phase !== 'lobby' && i === d.stage && !w ? ' on' : '') + (w ? ' done' : '') },
        el('span', { class: 'bg-prize-ico' }, s.icon), el('div', {}, el('b', {}, s.name), el('small', {}, w ? w.users.map(u => u.username).join(', ') : s.text)),
        el('span', { class: 'bg-prize-val' }, `${d.prizes[i]} 💰`, i === 2 ? el('em', {}, ' + 🎁') : null));
    }));
    // ---- la boule qui vient de sortir
    const last5 = d.drawn.slice(-6, -1).reverse();
    const center = d.phase === 'lobby'
      ? el('div', { class: 'bg-lobby' },
        el('div', { class: 'bg-big-ico' }, '🎱'),
        el('b', {}, d.startAt ? 'La partie commence bientôt !' : 'Prends ton carton pour lancer une partie'),
        el('small', {}, playing ? `Tu as ${mine.length} carton${mine.length > 1 ? 's' : ''}. ${d.players.length} joueur${d.players.length > 1 ? 's' : ''} pour l'instant.` : (d.freeLeft ? '🎁 Ton premier carton est offert !' : `Un carton coûte ${d.cardPrice} 💰`)))
      : el('div', { class: 'bg-draw' },
        d.last ? this.ball(d.last, 'big pop') : el('span', { class: 'bg-ball big empty' }, el('b', {}, '?')),
        el('div', { class: 'bg-draw-info' },
          el('b', { class: 'bg-line' }, d.line),
          el('small', {}, d.phase === 'end' ? `Partie terminée en ${d.drawn.length} boules` : `On joue : ${stage.icon} ${stage.name} · ${d.drawn.length}/90 boules`),
          el('div', { class: 'bg-last' }, ...last5.map(n => this.ball(n, 'sm')))));
    // ---- le gros bandeau quand quelqu'un gagne
    const winBanner = d.phase === 'pause' && d.lastWin ? el('div', { class: 'bg-winner' + (d.lastWin.users.some(u => u.id === me) ? ' me' : '') },
      el('b', {}, `${d.lastWin.icon} ${d.lastWin.name.toUpperCase()} !`),
      el('div', {}, ...d.lastWin.users.map(u => el('span', { class: 'bg-wu' }, el('i', { style: 'color:' + (u.color || '#fff') }, u.username), ` +${u.amount} 💰`, u.lot ? ` ${u.lot.icon} ${u.lot.name}` : '')))) : null;
    // ---- mes cartons
    const need = stage.rows;
    const cards = el('div', { class: 'bg-cards' + (mine.length > 1 ? ' multi' : '') }, ...mine.map((c, ci) => {
      const left = c.grid.map(row => row.filter(n => n && !drawn.has(n)).length);
      const full = left.filter(x => x === 0).length;
      const miss = [...left].sort((a, b) => a - b).slice(0, need).reduce((a, b) => a + b, 0);
      return el('div', { class: 'bg-card' + (d.phase !== 'lobby' && miss === 1 && d.phase !== 'end' ? ' hot' : '') },
        el('div', { class: 'bg-card-h' }, el('b', {}, `Carton ${ci + 1}`), el('small', {}, d.phase === 'lobby' ? 'Prêt !' : d.phase === 'end' ? `${full} ligne${full > 1 ? 's' : ''}` : miss === 0 ? '🎉 Gagné !' : miss === 1 ? '🔥 Plus qu\'un numéro !' : `Il en manque ${miss}`)),
        el('div', { class: 'bg-grid' }, ...c.grid.flatMap((row, r) => row.map(n => {
          if (!n) return el('span', { class: 'bg-cell empty' });
          const out = drawn.has(n), marked = auto ? out : this.marks.has(n);
          return el('button', { type: 'button', class: 'bg-cell' + (marked ? ' marked' : '') + (out && !marked ? ' hint' : '') + (left[r] === 0 ? ' line' : '') + (n === d.last && out ? ' new' : ''),
            onclick: () => { if (auto) return; if (!out) return toast(`Le ${n} n'est pas encore sorti`); this.marks.has(n) ? this.marks.delete(n) : this.marks.add(n); this.render(); } }, n);
        }))));
    }));
    // ---- les autres joueurs
    const others = el('div', { class: 'bg-players' }, ...(d.players.length ? d.players.map(p => el('div', { class: 'bg-player' + (p.missing === 1 ? ' hot' : '') },
      LC.avatar(p), el('b', { style: 'color:' + (p.color || '#fff') }, p.username),
      el('small', {}, d.phase === 'lobby' || p.missing === null ? `${p.cards} carton${p.cards > 1 ? 's' : ''}` : p.missing === 0 ? '🎉 gagné !' : p.missing === 1 ? '🔥 plus qu\'un !' : `manque ${p.missing}`)))
      : [el('div', { class: 'pa-empty' }, 'Personne n\'a encore de carton…')]));
    // ---- le tableau des 90 boules
    const board = this.board ? el('div', { class: 'bg-board' }, ...Array.from({ length: 90 }, (_, i) => el('span', { class: drawn.has(i + 1) ? 'on' : '', style: drawn.has(i + 1) ? `--c:${this.colorOf(i + 1)}` : '' }, i + 1))) : null;
    // ---- les boutons
    const ctrl = [];
    if (d.phase === 'lobby') {
      if (mine.length < d.maxCards) ctrl.push(el('button', { class: 'btn btn-primary', onclick: () => this.emit('bg_buy', null, r => r?.ok && this.sfx('buy')) }, !playing && d.freeLeft ? '🎁 Prendre mon carton offert' : `🎟️ ${playing ? 'Un carton de plus' : 'Prendre un carton'} (${d.cardPrice} 💰)`));
      if (playing && d.startAt) ctrl.push(el('button', { class: 'btn btn-sm', onclick: () => this.emit('bg_start') }, '🚀 Lancer maintenant'));
    } else if (!playing) ctrl.push(el('span', { class: 'pa-wait' }, d.phase === 'end' ? '🎟️ La prochaine partie arrive : prépare-toi !' : '👀 Tu regardes la partie : prends un carton pour la prochaine !'));
    if (playing && d.phase !== 'lobby' && d.phase !== 'end') ctrl.push(el('label', { class: 'bg-auto' }, el('input', { type: 'checkbox', checked: auto, onchange: e => { this.setPref('auto', e.target.checked); this.render(); } }), 'Cocher tout seul'));
    ctrl.push(el('button', { class: 'btn btn-sm', onclick: () => { this.board = !this.board; this.render(); } }, this.board ? 'Cacher le tableau' : '📋 Tableau des boules'));
    // ---- le classement (dans le hall)
    const champs = d.phase === 'lobby' && d.leaderboard.length ? el('div', { class: 'bg-champs' }, el('b', {}, '🏅 Les champions du Bingo'),
      el('ol', {}, ...d.leaderboard.map(r => el('li', {}, el('span', { style: 'color:' + (r.color || 'inherit') }, r.username), ` · ${r.pleins} carton${r.pleins > 1 ? 's' : ''} plein${r.pleins > 1 ? 's' : ''} · ${r.won} 💰 gagnés`)))) : null;

    const scrollX = box.querySelector('.bg-cards')?.scrollLeft || 0;
    box.replaceChildren(el('div', { class: 'pa-shine' }), top, prizes, winBanner || center, this.mini ? null : cards, this.mini ? null : board, this.mini ? null : others, this.mini ? null : champs, el('div', { class: 'md-ctrl' }, ...ctrl));
    const nc = box.querySelector('.bg-cards'); if (nc) nc.scrollLeft = scrollX;
    this.updateTimer();
  },
  updateTimer() {
    const t = $('bgStage')?.querySelector('.bg-timer');
    if (!t || !this.data) return;
    const left = this.data.phase === 'lobby' && this.data.startAt ? Math.max(0, Math.ceil((this.data.startAt - this.offset - Date.now()) / 1000)) : 0;
    t.textContent = left ? `⏱ ${left} s` : ''; t.classList.toggle('low', left > 0 && left <= 10);
  },
};

socket.on('bingo', d => Bingo.update(d));
document.addEventListener('viewchange', () => Bingo.onView());
