// The Paradise — les « vrais » jeux : 🎲 Yams (vraies règles), 🔤 Pendu (la potence qui se dessine, des catégories),
// 🔍 Objets cachés (de vraies pièces dessinées, la liste des objets en mots, zoom au doigt ou à la molette).
(() => {
  if (typeof GAME_LIST === 'undefined' || typeof SOLO_GAMES === 'undefined') return;
  if (!GAME_LIST.solo.some(g => g.id === 'yams')) {
    const at = GAME_LIST.solo.findIndex(g => g.id === 'pendu');
    GAME_LIST.solo.splice(at, 0, { id: 'yams', icon: '🎲', name: 'Yams', desc: '5 dés, 3 lancers par tour : remplis ta feuille (brelan, full, suites, Yams…)', unit: 'pts', order: 'higher' });
  }
  if (!GAME_LIST.solo.some(g => g.id === 'familles')) {
    const at = GAME_LIST.solo.findIndex(g => g.id === 'pendu');
    GAME_LIST.solo.splice(at + 1, 0, { id: 'familles', icon: '👨‍👩‍👧‍👦', name: 'Jeu des 7 familles', desc: 'Contre 3 robots : demande les cartes, « Bonne pioche ! », complète le plus de familles', unit: 'familles', order: 'higher' });
  }
  const R = n => Math.floor(Math.random() * n);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = R(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // =====================================================================
  // 🎲 YAMS — 13 tours, 3 lancers, on garde les dés qu'on veut
  // =====================================================================
  SOLO_GAMES.yams = (area, g) => {
    const CATS = [
      { id: 'n1', name: 'As', hint: 'Total des 1', up: 1 }, { id: 'n2', name: 'Deux', hint: 'Total des 2', up: 2 }, { id: 'n3', name: 'Trois', hint: 'Total des 3', up: 3 },
      { id: 'n4', name: 'Quatre', hint: 'Total des 4', up: 4 }, { id: 'n5', name: 'Cinq', hint: 'Total des 5', up: 5 }, { id: 'n6', name: 'Six', hint: 'Total des 6', up: 6 },
      { id: 'brelan', name: 'Brelan', hint: '3 dés pareils : total des 5 dés' }, { id: 'carre', name: 'Carré', hint: '4 dés pareils : total des 5 dés' },
      { id: 'full', name: 'Full', hint: '3 pareils + 2 pareils : 25 points' }, { id: 'ps', name: 'Petite suite', hint: '4 dés qui se suivent : 30 points' },
      { id: 'gs', name: 'Grande suite', hint: '5 dés qui se suivent : 40 points' }, { id: 'yams', name: 'Yams', hint: '5 dés pareils : 50 points' },
      { id: 'chance', name: 'Chance', hint: 'Total des 5 dés' },
    ];
    const value = (id, d) => {
      const c = [0, 0, 0, 0, 0, 0, 0]; d.forEach(v => c[v]++);
      const sum = d.reduce((a, b) => a + b, 0), max = Math.max(...c), has = n => c[n] > 0;
      const run = k => { for (let s = 1; s + k - 1 <= 6; s++) { let ok = true; for (let x = s; x < s + k; x++) if (!has(x)) ok = false; if (ok) return true; } return false; };
      const cat = CATS.find(x => x.id === id);
      if (cat.up) return c[cat.up] * cat.up;
      if (id === 'brelan') return max >= 3 ? sum : 0;
      if (id === 'carre') return max >= 4 ? sum : 0;
      if (id === 'full') return (c.includes(3) && c.includes(2)) || max === 5 ? 25 : 0;
      if (id === 'ps') return run(4) ? 30 : 0;
      if (id === 'gs') return run(5) ? 40 : 0;
      if (id === 'yams') return max === 5 ? 50 : 0;
      return sum;
    };
    const sheet = {};
    let dice = [1, 1, 1, 1, 1], keep = [false, false, false, false, false], rolls = 0, turn = 1, rolling = false;
    const diceRow = el('div', { class: 'yz-dice' });
    const rollBtn = el('button', { class: 'btn btn-primary yz-roll' });
    const tip = el('p', { class: 'yz-tip' });
    const table = el('div', { class: 'yz-sheet' });
    const face = v => { const d = el('span', { class: 'yz-face f' + v }); for (let i = 0; i < 9; i++) d.append(el('i')); return d; };
    const upper = () => CATS.filter(c => c.up).reduce((a, c) => a + (sheet[c.id] ?? 0), 0);
    const bonus = () => (upper() >= 63 ? 35 : 0);
    const total = () => Object.values(sheet).reduce((a, b) => a + b, 0) + bonus();
    function drawDice() {
      diceRow.replaceChildren(...dice.map((v, i) => {
        const b = el('button', { class: 'yz-die' + (keep[i] ? ' keep' : '') + (rolls === 0 ? ' idle' : ''), 'aria-label': `Dé ${i + 1} : ${v}${keep[i] ? ', gardé' : ''}`, onclick: () => { if (!rolls || rolling || rolls >= 3) return; keep[i] = !keep[i]; drawDice(); } }, face(v));
        if (keep[i]) b.append(el('small', {}, '🔒 gardé'));
        return b;
      }));
      rollBtn.disabled = rolls >= 3 || rolling;
      rollBtn.textContent = rolls === 0 ? '🎲 Lancer les dés' : rolls >= 3 ? '✍️ Choisis une case' : `🎲 Relancer (${3 - rolls} restant${3 - rolls > 1 ? 's' : ''})`;
      tip.textContent = rolls === 0 ? `Tour ${turn}/13 : lance les dés !` : rolls >= 3 ? 'Plus de lancer : inscris ton score dans une case de la feuille 👇' : 'Touche les dés à garder, relance les autres… ou inscris ton score 👇';
      g.info(`🎲 Tour ${Math.min(turn, 13)}/13 · ${total()} pts`);
    }
    function drawSheet() {
      const row = c => {
        const done = sheet[c.id] !== undefined, pot = rolls && !done ? value(c.id, dice) : null;
        return el('button', { class: 'yz-row' + (done ? ' done' : '') + (pot !== null ? ' can' : '') + (pot === 0 ? ' zero' : ''), disabled: done || !rolls || rolling, title: c.hint, onclick: () => pick(c) },
          el('span', {}, el('b', {}, c.name), el('small', {}, c.hint)), el('em', {}, done ? sheet[c.id] : pot !== null ? pot : ''));
      };
      const up = upper();
      table.replaceChildren(
        el('div', { class: 'yz-col' }, el('h4', {}, 'Partie haute'), ...CATS.filter(c => c.up).map(row),
          el('div', { class: 'yz-sub' }, el('span', {}, `Bonus (63 pts en haut) : ${Math.min(up, 63)}/63`), el('em', {}, up >= 63 ? '+35' : '—'))),
        el('div', { class: 'yz-col' }, el('h4', {}, 'Partie basse'), ...CATS.filter(c => !c.up).map(row),
          el('div', { class: 'yz-sub total' }, el('span', {}, 'TOTAL'), el('em', {}, total()))));
    }
    function pick(c) {
      if (!rolls || rolling || sheet[c.id] !== undefined) return;
      const v = value(c.id, dice);
      if (v === 0 && !confirm(`Inscrire 0 dans « ${c.name} » ?`)) return;
      sheet[c.id] = v;
      if (c.id === 'yams' && v) { LC.confetti(['🎲', '⭐', '🎉']); toast('🎲 YAMS ! +50'); }
      turn++; rolls = 0; keep = [false, false, false, false, false];
      drawSheet(); drawDice();
      if (turn > 13) {
        const t = total();
        setTimeout(() => g.end(t, t >= 250 ? 'Partie de champion ! 🏆' : t >= 180 ? 'Très belle partie ! 🎲' : 'Partie terminée 🎲'), 400);
      }
    }
    rollBtn.onclick = () => {
      if (rolling || rolls >= 3 || turn > 13) return;
      rolling = true; rolls++;
      const final = dice.map((v, i) => (keep[i] ? v : 1 + R(6)));
      let k = 0;
      diceRow.querySelectorAll('.yz-die').forEach((b, i) => { if (!keep[i]) b.classList.add('spin'); });
      const anim = setInterval(() => {
        dice = dice.map((v, i) => (keep[i] ? v : 1 + R(6)));
        diceRow.querySelectorAll('.yz-die').forEach((b, i) => { if (!keep[i]) b.replaceChildren(face(dice[i])); });
        if (++k >= 7) { clearInterval(anim); dice = final; rolling = false; drawDice(); drawSheet(); }
      }, 70);
      g.onCleanup(() => clearInterval(anim));
    };
    area.append(el('div', { class: 'yz' }, el('div', { class: 'yz-table' }, diceRow, rollBtn, tip), table));
    drawDice(); drawSheet();
  };

  // =====================================================================
  // 🔤 PENDU — la vraie potence en 11 traits, des catégories, les accents
  // =====================================================================
  SOLO_GAMES.pendu = (area, g) => {
    const BANK = {
      '🐾 Animaux': 'ÉLÉPHANT GIRAFE KANGOUROU PINGOUIN DAUPHIN BALEINE CROCODILE HÉRISSON ÉCUREUIL PAPILLON COCCINELLE PERROQUET HIPPOPOTAME RHINOCÉROS CHIMPANZÉ GUÉPARD FLAMANT LIBELLULE TORTUE CHAMEAU',
      '🍽️ Nourriture': 'CROISSANT CHOCOLAT FROMAGE SPAGHETTI BAGUETTE ANANAS FRAMBOISE CITROUILLE RATATOUILLE CRÊPE OMELETTE BROCHETTE CONFITURE MADELEINE CLÉMENTINE AUBERGINE CAROTTE GAUFRE SANDWICH PAMPLEMOUSSE',
      '🌍 Pays': 'FRANCE ESPAGNE ITALIE ALLEMAGNE PORTUGAL BELGIQUE SUISSE MAROC ALGÉRIE TUNISIE SÉNÉGAL CANADA BRÉSIL MEXIQUE JAPON CHINE AUSTRALIE ÉGYPTE NORVÈGE ARGENTINE',
      '👷 Métiers': 'BOULANGER POMPIER INFIRMIÈRE PILOTE PLOMBIER JARDINIER COIFFEUR ÉLECTRICIEN VÉTÉRINAIRE MÉCANICIEN ASTRONAUTE PHARMACIEN CUISINIER FACTEUR PROFESSEUR POLICIER DENTISTE ARCHITECTE CHAUFFEUR BOUCHER',
      '🏠 Maison': 'CANAPÉ FAUTEUIL ARMOIRE RÉFRIGÉRATEUR TÉLÉVISION ESCALIER CHEMINÉE OREILLER COUVERTURE LAMPADAIRE ASPIRATEUR BAIGNOIRE ÉTAGÈRE TABOURET PLACARD RIDEAU GRENIER BALCON TIROIR MIROIR',
      '⚽ Sports': 'FOOTBALL BASKETBALL HANDBALL NATATION ÉQUITATION ESCRIME TENNIS BADMINTON CYCLISME MARATHON KARATÉ BOXE PÉTANQUE BOWLING PLONGÉE ESCALADE PATINAGE SNOWBOARD VOLLEYBALL GYMNASTIQUE',
      '🎵 Musique': 'GUITARE PIANO VIOLON BATTERIE TROMPETTE SAXOPHONE ACCORDÉON HARMONICA CONTREBASSE CLARINETTE TAMBOURIN XYLOPHONE MICROPHONE CHANTEUSE REFRAIN MÉLODIE ORCHESTRE KARAOKÉ CONCERT PLATINE',
      '🌳 Nature': 'MONTAGNE VOLCAN CASCADE RIVIÈRE FORÊT OCÉAN DÉSERT PRAIRIE TOURNESOL ARC-EN-CIEL TONNERRE ÉCLAIR BROUILLARD AVALANCHE GLACIER MARÉCAGE COQUELICOT ÉTOILE PLANÈTE COMÈTE',
      '🚗 Transports': 'VOITURE AVION HÉLICOPTÈRE MÉTRO TRAMWAY BATEAU SOUS-MARIN MONTGOLFIÈRE TROTTINETTE BICYCLETTE CAMION AMBULANCE TRACTEUR FUSÉE PAQUEBOT TÉLÉPHÉRIQUE MOTO CARAVANE AUTOBUS VOILIER',
      '👕 Vêtements': 'PANTALON CHEMISE CHAUSSETTE ÉCHARPE CASQUETTE BLOUSON SANDALE PYJAMA CRAVATE PULL MANTEAU CEINTURE SWEAT BASKETS SALOPETTE MAILLOT GANTS BONNET CHAPEAU ROBE',
      '🏝️ The Paradise': 'PARADISE SALON PSEUDO MESSAGE KARAOKÉ BINGO FLÉCHETTES JUKEBOX AMITIÉ RENCONTRE VACANCES COCOTIER PLAGE SOLEIL COQUILLAGE ÎLE LAGON PALMIER HAMAC TROPIQUES',
    };
    const MAX = 11;
    const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let streak = 0, recent = [];
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg'); svg.setAttribute('viewBox', '0 0 200 220'); svg.setAttribute('class', 'pd-svg');
    const PARTS = [ // socle, poteau, poutre, renfort, corde, tête, corps, bras g, bras d, jambe g, jambe d
      ['line', { x1: 20, y1: 205, x2: 130, y2: 205 }], ['line', { x1: 50, y1: 205, x2: 50, y2: 20 }], ['line', { x1: 50, y1: 20, x2: 140, y2: 20 }],
      ['line', { x1: 50, y1: 55, x2: 85, y2: 20 }], ['line', { x1: 140, y1: 20, x2: 140, y2: 48 }], ['circle', { cx: 140, cy: 64, r: 16 }],
      ['line', { x1: 140, y1: 80, x2: 140, y2: 135 }], ['line', { x1: 140, y1: 95, x2: 118, y2: 118 }], ['line', { x1: 140, y1: 95, x2: 162, y2: 118 }],
      ['line', { x1: 140, y1: 135, x2: 122, y2: 168 }], ['line', { x1: 140, y1: 135, x2: 158, y2: 168 }],
    ];
    const drawMan = (errors, lost) => {
      svg.replaceChildren();
      PARTS.forEach(([tag, a], i) => {
        const e = document.createElementNS(svgNS, tag); for (const k in a) e.setAttribute(k, a[k]);
        e.setAttribute('class', 'pd-part' + (i < errors ? ' on' : '') + (i === errors - 1 ? ' new' : '') + (i < 4 ? ' wood' : ''));
        svg.append(e);
      });
      if (errors >= 6) { // le visage
        const face = document.createElementNS(svgNS, 'g'); face.setAttribute('class', 'pd-face');
        face.innerHTML = lost ? '<path d="M132 58l5 5m0-5l-5 5M143 58l5 5m0-5l-5 5"/><path d="M133 74q7-6 14 0"/>' : '<circle cx="134" cy="61" r="1.8"/><circle cx="146" cy="61" r="1.8"/><path d="M134 72q6 ' + (errors >= 9 ? '-4' : '3') + ' 12 0"/>';
        svg.append(face);
      }
    };
    const catEl = el('div', { class: 'pd-cat' }), word = el('div', { class: 'pd-word' }), wrong = el('div', { class: 'pd-wrong' }), kb = el('div', { class: 'pd-kb' });
    const hintBtn = el('button', { class: 'btn btn-sm' }, '💡 Révéler une lettre (−1 vie)');
    let current = null;
    const round = () => {
      const cats = Object.keys(BANK), cat = cats[R(cats.length)];
      const pool = BANK[cat].split(' ').filter(w => !recent.includes(w)), w = pool[R(pool.length)];
      recent = [w, ...recent].slice(0, 30);
      const letters = new Set([...plain(w)].filter(c => /[A-Z]/.test(c)));
      const tried = new Set(); let errors = 0, done = false, hinted = false;
      const draw = () => {
        catEl.textContent = `Catégorie : ${cat}`;
        word.replaceChildren(...[...w].map(ch => { const p = plain(ch); const show = !/[A-Z]/.test(p) || tried.has(p) || done; return el('span', { class: 'pd-l' + (/[A-Z]/.test(p) ? '' : ' sep') + (show ? ' on' : '') }, show ? ch : ''); }));
        wrong.textContent = [...tried].filter(c => !letters.has(c)).join(' ');
        drawMan(errors, done && errors >= MAX);
        hintBtn.disabled = hinted || done || errors >= MAX - 1;
        g.info(`🔥 ${streak} mot${streak > 1 ? 's' : ''} d'affilée · ${MAX - errors} essai${MAX - errors > 1 ? 's' : ''} restant${MAX - errors > 1 ? 's' : ''}`);
      };
      const guess = c => {
        if (done || tried.has(c)) return;
        tried.add(c);
        kb.querySelector(`[data-l="${c}"]`)?.classList.add(letters.has(c) ? 'good' : 'bad');
        if (!letters.has(c)) errors++;
        if ([...letters].every(x => tried.has(x))) { done = true; streak++; draw(); word.classList.add('win'); toast(`✅ Bravo, c'était ${w} !`); setTimeout(() => { word.classList.remove('win'); round(); }, 1300); return; }
        if (errors >= MAX) { done = true; draw(); svg.classList.add('lost'); setTimeout(() => g.end(streak, `Perdu… le mot était ${w}`), 900); return; }
        draw();
      };
      hintBtn.onclick = () => { if (hinted || done) return; const left = [...letters].filter(c => !tried.has(c)); if (!left.length) return; hinted = true; errors++; guess(left[R(left.length)]); if (!done) draw(); };
      kb.replaceChildren(...'AZERTYUIOPQSDFGHJKLMWXCVBN'.split('').map(c => el('button', { 'data-l': c, onclick: () => guess(c) }, c)));
      svg.classList.remove('lost');
      current = guess;
      draw();
    };
    const onKey = e => { if (e.ctrlKey || e.metaKey || e.altKey || /input|textarea/i.test(document.activeElement?.tagName)) return; const c = plain(e.key.toUpperCase()); if (/^[A-Z]$/.test(c) && current) current(c); };
    document.addEventListener('keydown', onKey);
    g.onCleanup(() => document.removeEventListener('keydown', onKey));
    area.append(el('div', { class: 'pd' }, el('div', { class: 'pd-left' }, svg), el('div', { class: 'pd-right' }, catEl, word, el('div', { class: 'pd-wrong-wrap' }, el('small', {}, 'Lettres fausses :'), wrong), hintBtn)), kb);
    round();
  };

  // =====================================================================
  // 🔍 OBJETS CACHÉS — une vraie pièce dessinée, les objets à trouver sont écrits en mots
  // =====================================================================
  SOLO_GAMES.cache = (area, g) => {
    const OBJ = {
      clé: '🗝️', montre: '⌚', lunettes: '👓', bague: '💍', plume: '🪶', dé: '🎲', 'pièce de monnaie': '🪙', cadenas: '🔒', loupe: '🔍', ciseaux: '✂️', trombone: '📎', bougie: '🕯️',
      'ours en peluche': '🧸', crayon: '✏️', 'balle de tennis': '🎾', banane: '🍌', pomme: '🍎', champignon: '🍄', coquillage: '🐚', papillon: '🦋', escargot: '🐌', coccinelle: '🐞',
      'carte à jouer': '🃏', boussole: '🧭', 'sablier': '⏳', fourchette: '🍴', cuillère: '🥄', tasse: '☕', parapluie: '☂️', chaussette: '🧦', gant: '🧤', chapeau: '🎩', couronne: '👑',
      trompette: '🎺', violon: '🎻', 'appareil photo': '📷', téléphone: '☎️', radio: '📻', ampoule: '💡', aimant: '🧲', marteau: '🔨', 'tournevis': '🪛', 'pinceau': '🖌️', 'rouleau de fil': '🧵',
      bobine: '🧶', livre: '📕', enveloppe: '✉️', 'ballon': '🎈', 'cloche': '🔔', plante: '🪴', 'poisson': '🐟', 'os': '🦴', fraise: '🍓', 'citron': '🍋', 'carotte': '🥕', 'fromage': '🧀',
      'brosse à dents': '🪥', 'savon': '🧼', 'éventail': '🪭', 'masque': '🎭', 'trophée': '🏆', 'médaille': '🏅', 'boomerang': '🪃', 'yo-yo': '🪀', 'bouée': '🛟', 'ancre': '⚓', 'fusée': '🚀',
    };
    const NAMES = Object.keys(OBJ);
    const mobile = (area.clientWidth || 360) < 620;
    const W = mobile ? 640 : 1000, H = mobile ? 860 : 620, TARGETS = 10;
    // ---------- les décors ----------
    const SCENES = [
      { name: 'Le salon', wall: ['#c9a57a', '#b38a5e'], paper: 'stripes', floor: 'parquet' },
      { name: 'Le grenier', wall: ['#7a5232', '#5a3a22'], paper: 'planks', floor: 'planks' },
      { name: 'La bibliothèque', wall: ['#5b3b4c', '#432838'], paper: 'damask', floor: 'rug' },
      { name: 'La cabane du pêcheur', wall: ['#4d6d7a', '#38525c'], paper: 'planks', floor: 'planks' },
    ];
    const sc = SCENES[R(SCENES.length)];
    let seed = R(1e9); const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const surfaces = []; // là où les objets peuvent se poser : { x0, x1, y (niveau du sol de l'objet), depth }
    const fore = [];     // ce qui passe devant (cache un peu les objets)
    const bgOps = [];    // les dessins du décor (dans l'ordre)
    const box = (x, y, w, h, c, r = 0) => ctx => { ctx.fillStyle = c; if (r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); } else ctx.fillRect(x, y, w, h); };
    const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); let r = n >> 16, gg = (n >> 8) & 255, b = n & 255; r = Math.max(0, Math.min(255, r * k)); gg = Math.max(0, Math.min(255, gg * k)); b = Math.max(0, Math.min(255, b * k)); return `rgb(${r | 0},${gg | 0},${b | 0})`; };
    const floorY = H * (mobile ? .72 : .7);
    // mur et sol
    bgOps.push(ctx => {
      const gr = ctx.createLinearGradient(0, 0, 0, floorY); gr.addColorStop(0, sc.wall[0]); gr.addColorStop(1, sc.wall[1]); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, floorY);
      ctx.globalAlpha = .12; ctx.fillStyle = '#000';
      if (sc.paper === 'stripes') for (let x = 0; x < W; x += 34) ctx.fillRect(x, 0, 12, floorY);
      if (sc.paper === 'planks') for (let x = 0; x < W; x += 48) { ctx.fillRect(x, 0, 2, floorY); for (let y = (x * 7) % 90; y < floorY; y += 140) ctx.fillRect(x + 20, y, 3, 3); }
      if (sc.paper === 'damask') { ctx.fillStyle = '#fff'; for (let y = 20; y < floorY; y += 60) for (let x = (y / 60 % 2) * 30; x < W; x += 60) { ctx.beginPath(); ctx.ellipse(x, y, 7, 12, 0, 0, 7); ctx.fill(); } }
      ctx.globalAlpha = 1;
      const fg = ctx.createLinearGradient(0, floorY, 0, H); fg.addColorStop(0, sc.floor === 'rug' ? '#5a2f1d' : '#8a5a34'); fg.addColorStop(1, sc.floor === 'rug' ? '#3a1d12' : '#5e3a1f'); ctx.fillStyle = fg; ctx.fillRect(0, floorY, W, H - floorY);
      ctx.fillStyle = 'rgba(0,0,0,.18)'; for (let y = floorY; y < H; y += 26) ctx.fillRect(0, y, W, 2);
      for (let y = floorY, k = 0; y < H; y += 26, k++) for (let x = (k % 2) * 70; x < W; x += 140) ctx.fillRect(x, y, 2, 26);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, floorY - 6, W, 8); // plinthe
      if (sc.floor === 'rug') { ctx.fillStyle = '#8c2f2f'; ctx.beginPath(); ctx.ellipse(W * .5, floorY + (H - floorY) * .55, W * .36, (H - floorY) * .32, 0, 0, 7); ctx.fill(); ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 5; ctx.stroke(); }
    });
    surfaces.push({ x0: 30, x1: W - 30, y: H - 20, floor: true }, { x0: 30, x1: W - 30, y: floorY + (H - floorY) * .45, floor: true });
    // fenêtre
    const win = { x: W * (mobile ? .08 : .06), y: H * .07, w: W * (mobile ? .34 : .2), h: floorY * .42 };
    bgOps.push(ctx => {
      const { x, y, w, h } = win; const sky = ctx.createLinearGradient(0, y, 0, y + h); sky.addColorStop(0, '#8fd3ff'); sky.addColorStop(1, '#e6f7ff'); ctx.fillStyle = sky; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#fff8'; ctx.beginPath(); ctx.ellipse(x + w * .3, y + h * .3, w * .15, h * .06, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#f3ead8'; ctx.lineWidth = 8; ctx.strokeRect(x, y, w, h); ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
      ctx.fillStyle = '#e9dcc1'; ctx.fillRect(x - 14, y + h, w + 28, 12); // rebord
      ctx.fillStyle = '#a33b3b'; ctx.beginPath(); ctx.moveTo(x - 20, y - 14); ctx.quadraticCurveTo(x + w * .2, y + h * .5, x - 6, y + h + 10); ctx.lineTo(x - 26, y + h + 10); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + w + 20, y - 14); ctx.quadraticCurveTo(x + w * .8, y + h * .5, x + w + 6, y + h + 10); ctx.lineTo(x + w + 26, y + h + 10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6b4a2a'; ctx.fillRect(x - 32, y - 20, w + 64, 7);
    });
    surfaces.push({ x0: win.x - 6, x1: win.x + win.w + 6, y: win.y + win.h + 2 });
    // grande bibliothèque
    const bc = { x: W * (mobile ? .5 : .32), y: H * .08, w: W * (mobile ? .44 : .3), h: floorY - H * .08 };
    const shelves = mobile ? 5 : 5;
    bgOps.push(ctx => {
      const { x, y, w, h } = bc; ctx.fillStyle = '#5b3718'; ctx.fillRect(x - 10, y - 10, w + 20, h + 10); ctx.fillStyle = '#3b220e'; ctx.fillRect(x, y, w, h);
      for (let s = 0; s < shelves; s++) {
        const sy = y + (s + 1) * h / shelves;
        let bx = x + 4;
        while (bx < x + w - 14) { // les livres
          if (rnd() < .22) { bx += 30 + rnd() * 30; continue; } // un trou pour poser des objets
          const bw = 8 + rnd() * 12, bh = h / shelves * (.55 + rnd() * .35), col = ['#8c2f2f', '#2f5a8c', '#2f8c5a', '#8c7a2f', '#5a2f8c', '#a0522d', '#1f4f4f', '#7a1f4f'][R(8)];
          ctx.fillStyle = col; ctx.fillRect(bx, sy - 6 - bh, bw, bh); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(bx + 2, sy - 6 - bh + 6, bw - 4, 2); ctx.fillRect(bx + 2, sy - 16, bw - 4, 2);
          bx += bw + 1;
        }
        ctx.fillStyle = '#6e4420'; ctx.fillRect(x - 4, sy - 6, w + 8, 8);
      }
    });
    for (let s = 0; s < shelves; s++) surfaces.push({ x0: bc.x + 8, x1: bc.x + bc.w - 8, y: bc.y + (s + 1) * bc.h / shelves - 7, small: true });
    // cadres au mur
    const frames = mobile ? [[W * .08, H * .4, 90, 70]] : [[W * .7, H * .09, 120, 90], [W * .86, H * .14, 80, 100]];
    for (const [fx, fy, fw, fh] of frames) bgOps.push(ctx => {
      ctx.fillStyle = '#c9a23a'; ctx.fillRect(fx - 7, fy - 7, fw + 14, fh + 14); const gr = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh); gr.addColorStop(0, '#3d6b4f'); gr.addColorStop(1, '#a3c46b'); ctx.fillStyle = gr; ctx.fillRect(fx, fy, fw, fh);
      ctx.fillStyle = '#f7e08a'; ctx.beginPath(); ctx.arc(fx + fw * .7, fy + fh * .3, fh * .12, 0, 7); ctx.fill(); ctx.fillStyle = '#2f4f3a'; ctx.beginPath(); ctx.moveTo(fx, fy + fh); ctx.lineTo(fx + fw * .35, fy + fh * .45); ctx.lineTo(fx + fw * .6, fy + fh); ctx.fill();
    });
    // étagère murale
    const sh = mobile ? { x: W * .06, y: H * .3, w: W * .36 } : { x: W * .68, y: H * .36, w: W * .26 };
    bgOps.push(ctx => { ctx.fillStyle = '#6e4420'; ctx.fillRect(sh.x, sh.y, sh.w, 10); ctx.fillStyle = '#4a2c12'; ctx.fillRect(sh.x + 12, sh.y + 10, 6, 18); ctx.fillRect(sh.x + sh.w - 18, sh.y + 10, 6, 18); });
    surfaces.push({ x0: sh.x + 6, x1: sh.x + sh.w - 6, y: sh.y - 1 });
    // table (avec nappe) et commode
    const tb = mobile ? { x: W * .1, y: floorY + 30, w: W * .5, h: 24 } : { x: W * .66, y: floorY - 20, w: W * .28, h: 22 };
    bgOps.push(ctx => {
      ctx.fillStyle = '#4a2c12'; ctx.fillRect(tb.x + 14, tb.y, 12, (mobile ? 150 : 130)); ctx.fillRect(tb.x + tb.w - 26, tb.y, 12, (mobile ? 150 : 130));
      ctx.fillStyle = '#7a4a22'; ctx.fillRect(tb.x, tb.y - tb.h, tb.w, tb.h);
    });
    surfaces.push({ x0: tb.x + 8, x1: tb.x + tb.w - 8, y: tb.y - tb.h - 1 });
    fore.push(ctx => { ctx.fillStyle = '#f2efe6'; ctx.beginPath(); ctx.moveTo(tb.x - 8, tb.y - tb.h - 2); ctx.lineTo(tb.x + tb.w + 8, tb.y - tb.h - 2); ctx.lineTo(tb.x + tb.w + 8, tb.y + 30); for (let k = 10; k >= 0; k--) ctx.lineTo(tb.x - 8 + (tb.w + 16) * k / 10, tb.y + 30 + (k % 2 ? 8 : 0)); ctx.closePath(); ctx.globalAlpha = .93; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = '#c93a3a'; ctx.lineWidth = 3; for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(tb.x - 8, tb.y + k * 6); ctx.lineTo(tb.x + tb.w + 8, tb.y + k * 6); ctx.stroke(); } });
    const dr = mobile ? { x: W * .62, y: floorY - 110, w: W * .32, h: 110 } : { x: W * .05, y: floorY - 120, w: W * .22, h: 120 };
    bgOps.push(ctx => { ctx.fillStyle = '#6b3f1d'; ctx.fillRect(dr.x, dr.y, dr.w, dr.h); ctx.fillStyle = '#542f12'; for (let k = 0; k < 3; k++) { ctx.fillRect(dr.x + 8, dr.y + 10 + k * 34, dr.w - 16, 28); ctx.fillStyle = '#d4a84a'; ctx.beginPath(); ctx.arc(dr.x + dr.w / 2, dr.y + 24 + k * 34, 4, 0, 7); ctx.fill(); ctx.fillStyle = '#542f12'; } ctx.fillStyle = '#85522a'; ctx.fillRect(dr.x - 6, dr.y - 8, dr.w + 12, 10); });
    surfaces.push({ x0: dr.x + 4, x1: dr.x + dr.w - 4, y: dr.y - 9 });
    // fauteuil (devant) et plante (devant)
    const ch = mobile ? { x: W * .55, y: H - 190 } : { x: W * .4, y: H - 200 };
    fore.push(ctx => {
      const { x, y } = ch; ctx.fillStyle = '#2f5d7a'; ctx.beginPath(); ctx.roundRect(x, y, 200, 120, 26); ctx.fill(); ctx.fillStyle = '#3a7396'; ctx.beginPath(); ctx.roundRect(x - 18, y + 50, 40, 110, 16); ctx.roundRect(x + 178, y + 50, 40, 110, 16); ctx.fill();
      ctx.fillStyle = '#336a8a'; ctx.beginPath(); ctx.roundRect(x + 14, y + 96, 172, 56, 14); ctx.fill(); ctx.fillStyle = '#1e3d52'; ctx.fillRect(x + 4, y + 158, 14, 24); ctx.fillRect(x + 184, y + 158, 14, 24);
    });
    surfaces.push({ x0: ch.x + 30, x1: ch.x + 170, y: ch.y + 100, behind: true });
    const pl = mobile ? { x: W * .88, y: H - 40 } : { x: W * .93, y: H - 40 };
    fore.push(ctx => {
      const { x, y } = pl; ctx.fillStyle = '#b5552b'; ctx.beginPath(); ctx.moveTo(x - 34, y - 70); ctx.lineTo(x + 34, y - 70); ctx.lineTo(x + 24, y); ctx.lineTo(x - 24, y); ctx.fill();
      for (let k = 0; k < 14; k++) { const a = -Math.PI / 2 + (k - 7) * .2, L = 90 + (k * 37 % 60); ctx.strokeStyle = k % 2 ? '#2f8c3f' : '#3fa34f'; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(x, y - 70); ctx.quadraticCurveTo(x + Math.cos(a) * L * .5, y - 70 + Math.sin(a) * L * .9, x + Math.cos(a) * L, y - 70 + Math.sin(a) * L); ctx.stroke(); }
    });
    // une lampe
    const lp = mobile ? { x: dr.x + dr.w * .7, y: dr.y - 9 } : { x: dr.x + dr.w * .75, y: dr.y - 9 };
    bgOps.push(ctx => { ctx.fillStyle = '#c9a23a'; ctx.fillRect(lp.x - 4, lp.y - 70, 8, 70); ctx.fillRect(lp.x - 18, lp.y - 6, 36, 6); ctx.fillStyle = '#f3d27a'; ctx.beginPath(); ctx.moveTo(lp.x - 30, lp.y - 70); ctx.lineTo(lp.x + 30, lp.y - 70); ctx.lineTo(lp.x + 18, lp.y - 110); ctx.lineTo(lp.x - 18, lp.y - 110); ctx.fill();
      const glow = ctx.createRadialGradient(lp.x, lp.y - 70, 5, lp.x, lp.y - 70, 160); glow.addColorStop(0, 'rgba(255,230,150,.35)'); glow.addColorStop(1, 'rgba(255,230,150,0)'); ctx.fillStyle = glow; ctx.fillRect(lp.x - 160, lp.y - 230, 320, 320); });
    if (sc.name === 'Le grenier') bgOps.push(ctx => { ctx.fillStyle = '#4a2f1a'; for (let k = 0; k < 3; k++) ctx.fillRect(0, 40 + k * 8, W, 0); ctx.fillStyle = 'rgba(40,20,5,.6)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * .25, 0); ctx.lineTo(0, H * .35); ctx.fill(); ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W * .75, 0); ctx.lineTo(W, H * .35); ctx.fill(); });
    if (sc.name === 'La cabane du pêcheur') bgOps.push(ctx => { ctx.strokeStyle = 'rgba(230,220,190,.55)'; ctx.lineWidth = 1.5; for (let x = W * .72; x < W * .98; x += 14) { ctx.beginPath(); ctx.moveTo(x, H * .05); ctx.lineTo(x + 20, H * .3); ctx.stroke(); } for (let y = H * .05; y < H * .3; y += 14) { ctx.beginPath(); ctx.moveTo(W * .72, y); ctx.lineTo(W * .98, y + 6); ctx.stroke(); } });
    // ---------- on place les objets ----------
    const targets = shuffle([...NAMES]).slice(0, TARGETS);
    const decoyNames = NAMES.filter(n => !targets.includes(n));
    const items = [];
    const spot = (s, size) => {
      for (let k = 0; k < 30; k++) {
        const x = s.x0 + size / 2 + rnd() * Math.max(1, s.x1 - s.x0 - size), y = s.y - size * .45;
        if (!items.some(o => Math.abs(o.x - x) < (o.s + size) * .42 && Math.abs(o.y - y) < (o.s + size) * .42)) return [x, y];
      }
      return null;
    };
    const add = (name, isTarget) => {
      const ss = shuffle([...surfaces]);
      for (const s of ss) {
        const size = (s.small ? 20 : s.floor ? 30 : 24) + rnd() * 8;
        const p = spot(s, size); if (!p) continue;
        items.push({ name, e: OBJ[name], x: p[0], y: p[1], s: size, r: (rnd() - .5) * (isTarget ? 1.4 : .9), a: isTarget ? .8 + rnd() * .15 : .92, target: isTarget, found: false, dark: isTarget && rnd() < .35 });
        return true;
      }
    };
    for (let i = 0; i < (mobile ? 46 : 60); i++) add(decoyNames[R(decoyNames.length)], false);
    targets.forEach(n => add(n, true));
    shuffle(items);
    // ---------- affichage, zoom et déplacement ----------
    const cv = el('canvas', { class: 'hid-cv hid2', 'aria-label': 'La scène : touche les objets cachés' });
    const ctx = cv.getContext('2d');
    let zoom = 1, ox = 0, oy = 0, dpr = Math.min(2, devicePixelRatio || 1), cw = 0, chh = 0;
    const bgCanvas = document.createElement('canvas'); bgCanvas.width = W * 2; bgCanvas.height = H * 2;
    { const b = bgCanvas.getContext('2d'); b.scale(2, 2); bgOps.forEach(f => f(b)); }
    const foreCanvas = document.createElement('canvas'); foreCanvas.width = W * 2; foreCanvas.height = H * 2;
    { const f = foreCanvas.getContext('2d'); f.scale(2, 2); fore.forEach(fn => fn(f)); }
    const fit = () => { cw = cv.clientWidth || area.clientWidth || 360; chh = cw * H / W; cv.width = cw * dpr; cv.height = chh * dpr; clamp(); };
    const clamp = () => { zoom = Math.max(1, Math.min(4, zoom)); ox = Math.min(0, Math.max(cw - cw * zoom, ox)); oy = Math.min(0, Math.max(chh - chh * zoom, oy)); };
    let start = performance.now(), penalty = 0, done = false, marks = [], hint = null, raf = 0;
    const list = el('div', { class: 'hid-words' });
    const drawList = () => list.replaceChildren(...targets.map(n => { const f = items.find(o => o.name === n && o.target)?.found; return el('span', { class: 'hid-word' + (f ? ' ok' : '') }, f ? `✓ ${n}` : n); }));
    const draw = now => {
      const k = cw / W * zoom;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cw, chh);
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oy);
      ctx.drawImage(bgCanvas, 0, 0, W, H);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000';
      for (const o of items) {
        if (o.found) continue;
        ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.r); ctx.globalAlpha = o.a; if (o.dark) ctx.filter = 'brightness(.72) saturate(.8)';
        ctx.font = `${o.s}px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif`; ctx.fillText(o.e, 0, 0); ctx.restore();
      }
      ctx.drawImage(foreCanvas, 0, 0, W, H);
      // une lumière douce par-dessus (ambiance)
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, H * .9); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      marks = marks.filter(m => now - m.at < 900);
      for (const m of marks) { const t = (now - m.at) / 900; ctx.globalAlpha = 1 - t; ctx.strokeStyle = m.ok ? '#2bff88' : '#ff2d55'; ctx.lineWidth = 4 / zoom; ctx.beginPath(); if (m.ok) ctx.arc(m.x, m.y, 20 + t * 22, 0, 7); else { ctx.moveTo(m.x - 12, m.y - 12); ctx.lineTo(m.x + 12, m.y + 12); ctx.moveTo(m.x + 12, m.y - 12); ctx.lineTo(m.x - 12, m.y + 12); } ctx.stroke(); ctx.globalAlpha = 1; }
      if (hint && now - hint.at < 2500) { const t = (now - hint.at) / 2500; ctx.strokeStyle = `rgba(255,215,106,${1 - t})`; ctx.lineWidth = 6 / zoom; ctx.beginPath(); ctx.arc(hint.x, hint.y, 110 - t * 70, 0, 7); ctx.stroke(); }
      if (!done) g.info(`🔍 ${sc.name} · ${items.filter(o => o.target && o.found).length}/${TARGETS} · ⏱ ${Math.floor((now - start) / 1000) + penalty} s`);
      raf = requestAnimationFrame(draw);
    };
    const toScene = (cx, cy) => { const k = cw / W * zoom; return [(cx - ox) / k, (cy - oy) / k]; };
    const tap = (cx, cy) => {
      if (done) return;
      const [x, y] = toScene(cx, cy), now = performance.now(), tol = 8 + 10 / zoom;
      const hit = [...items].reverse().find(o => o.target && !o.found && Math.hypot(o.x - x, o.y - y) < o.s * .6 + tol);
      if (hit) {
        hit.found = true; marks.push({ x: hit.x, y: hit.y, ok: true, at: now }); drawList();
        if (items.every(o => !o.target || o.found)) {
          done = true; const secs = Math.floor((now - start) / 1000) + penalty;
          LC.confetti(['🔍', '⭐', '🎉']); setTimeout(() => g.end(secs, secs < 90 ? 'Œil de lynx ! 🐱' : secs < 180 ? 'Bravo, tout trouvé ! 🔍' : 'Tout trouvé !'), 700);
        }
      } else { penalty += 5; marks.push({ x, y, ok: false, at: now }); }
    };
    // doigts et souris : un toucher = chercher, glisser = se déplacer (quand on a zoomé), deux doigts ou molette = zoomer
    const pts = new Map(); let moved = false, pinch = null;
    const rel = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, rel(e)); moved = false; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: zoom, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ox, oy }; } });
    cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const p = rel(e), last = pts.get(e.pointerId); pts.set(e.pointerId, p);
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), nz = Math.max(1, Math.min(4, pinch.z * d / pinch.d));
        ox = pinch.m[0] - (pinch.m[0] - pinch.ox) * nz / pinch.z; oy = pinch.m[1] - (pinch.m[1] - pinch.oy) * nz / pinch.z; zoom = nz; clamp(); moved = true; return;
      }
      const dx = p[0] - last[0], dy = p[1] - last[1];
      if (Math.abs(dx) + Math.abs(dy) > 1.5 && zoom > 1) { ox += dx; oy += dy; clamp(); }
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
    });
    const up = e => { if (!pts.has(e.pointerId)) return; const p = pts.get(e.pointerId); pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!moved && pts.size === 0) tap(p[0], p[1]); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { pts.delete(e.pointerId); pinch = null; });
    cv.addEventListener('wheel', e => { e.preventDefault(); const [mx, my] = rel(e), nz = Math.max(1, Math.min(4, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); ox = mx - (mx - ox) * nz / zoom; oy = my - (my - oy) * nz / zoom; zoom = nz; clamp(); }, { passive: false });
    const zoomBy = f => { const mx = cw / 2, my = chh / 2, nz = Math.max(1, Math.min(4, zoom * f)); ox = mx - (mx - ox) * nz / zoom; oy = my - (my - oy) * nz / zoom; zoom = nz; clamp(); };
    const hintBtn = el('button', { class: 'btn btn-sm', onclick: () => { const o = items.find(o => o.target && !o.found); if (!o || done) return; penalty += 15; hint = { x: o.x, y: o.y, at: performance.now() }; } }, '💡 Indice (+15 s)');
    const tools = el('div', { class: 'hid-tools' }, el('button', { class: 'btn btn-sm', onclick: () => zoomBy(1.4), 'aria-label': 'Zoomer' }, '➕'), el('button', { class: 'btn btn-sm', onclick: () => zoomBy(1 / 1.4), 'aria-label': 'Dézoomer' }, '➖'), hintBtn);
    drawList();
    area.append(el('div', { class: 'hid-wrap' }, el('div', { class: 'hid-top' }, el('b', {}, `${sc.name} : retrouve ces objets`), tools), list, cv,
      el('p', { class: 'help center' }, mobile ? '👆 Touche un objet quand tu le vois · deux doigts pour zoomer, un doigt pour te déplacer' : '🖱️ Clique sur un objet quand tu le vois · molette pour zoomer, glisse pour te déplacer · une erreur = +5 s')));
    requestAnimationFrame(() => { fit(); raf = requestAnimationFrame(draw); });
    const onR = () => { const k = cw; fit(); if (k) { ox *= cw / k; oy *= cw / k; clamp(); } };
    addEventListener('resize', onR);
    g.onCleanup(() => { cancelAnimationFrame(raf); removeEventListener('resize', onR); });
  };
  // =====================================================================
  // 👨‍👩‍👧‍👦 JEU DES 7 FAMILLES — toi contre 3 robots, les vraies règles
  // =====================================================================
  SOLO_GAMES.familles = (area, g) => {
    const FAM = [
      { id: 'plage', name: 'Plage', i: '🏖️', c: '#1fb7d6' }, { id: 'musique', name: 'Musique', i: '🎸', c: '#b44dff' }, { id: 'cuisine', name: 'Cuisine', i: '🍕', c: '#ff8a3d' },
      { id: 'sport', name: 'Sport', i: '⚽', c: '#2fbf6a' }, { id: 'espace', name: 'Espace', i: '🚀', c: '#3d5bff' }, { id: 'ferme', name: 'Ferme', i: '🐮', c: '#a0702d' },
      { id: 'fete', name: 'Fête', i: '🎉', c: '#ff4f9a' },
    ];
    const MEM = [['gp', 'Grand-père', '👴'], ['gm', 'Grand-mère', '👵'], ['pe', 'Père', '👨'], ['me', 'Mère', '👩'], ['fi', 'Fils', '👦'], ['fl', 'Fille', '👧']];
    const famOf = id => FAM.find(f => f.id === id), memOf = id => MEM.find(m => m[0] === id);
    const label = c => `${memOf(c.m)[1]} ${famOf(c.f).name}`;
    let deck = shuffle(FAM.flatMap(f => MEM.map(m => ({ f: f.id, m: m[0] }))));
    const players = [{ name: 'Toi', me: true }, { name: 'Robot Léo', av: '🤖' }, { name: 'Robotte Mia', av: '👾' }, { name: 'Robot Max', av: '🦾' }]
      .map(p => ({ ...p, hand: [], done: [], knows: new Set() }));
    players.forEach(p => { for (let k = 0; k < 6; k++) p.hand.push(deck.pop()); });
    let turn = 0, busy = false, over = false, sel = { to: null, fam: null };
    const log = el('div', { class: 'fm-log' }), opp = el('div', { class: 'fm-opp' }), center = el('div', { class: 'fm-center' }), hand = el('div', { class: 'fm-hand' }), ask = el('div', { class: 'fm-ask' });
    const me = players[0];
    const say = (t, cls) => { log.prepend(el('div', { class: 'fm-line ' + (cls || '') }, t)); while (log.children.length > 6) log.lastChild.remove(); };
    const card = (c, extra = '') => { const f = famOf(c.f), m = memOf(c.m); return el('div', { class: 'fm-card ' + extra, style: `--c:${f.c}` }, el('span', { class: 'fm-fi' }, f.i), el('span', { class: 'fm-mi' }, m[2]), el('b', {}, m[1]), el('small', {}, f.name)); };
    const has = (p, f, m) => p.hand.some(c => c.f === f && c.m === m);
    // une famille complète se pose sur la table
    const checkFamilies = p => {
      for (const f of FAM) if (p.hand.filter(c => c.f === f.id).length === 6) {
        p.hand = p.hand.filter(c => c.f !== f.id); p.done.push(f.id);
        say(`${p.me ? '🎉 Tu poses' : `📥 ${p.name} pose`} la famille ${f.i} ${f.name} !`, p.me ? 'good' : '');
        if (p.me) LC.confetti([f.i, '⭐']);
      }
    };
    const totalDone = () => players.reduce((a, p) => a + p.done.length, 0);
    function render() {
      opp.replaceChildren(...players.slice(1).map((p, k) => el('button', { class: 'fm-bot' + (turn === k + 1 ? ' turn' : '') + (sel.to === p ? ' sel' : ''), disabled: turn !== 0 || busy || over || !p.hand.length, onclick: () => { sel.to = p; render(); } },
        el('span', { class: 'fm-av' }, p.av), el('b', {}, p.name), el('small', {}, `🂠 ${p.hand.length} carte${p.hand.length > 1 ? 's' : ''}`), el('span', { class: 'fm-fams' }, p.done.map(f => famOf(f).i).join(' ') || '—'))));
      center.replaceChildren(el('div', { class: 'fm-deck' + (deck.length ? '' : ' empty') }, el('b', {}, deck.length), el('small', {}, 'pioche')), el('div', { class: 'fm-mine' }, el('small', {}, 'Tes familles'), el('b', {}, me.done.map(f => famOf(f).i).join(' ') || '—')));
      const sorted = [...me.hand].sort((a, b) => FAM.findIndex(f => f.id === a.f) - FAM.findIndex(f => f.id === b.f) || MEM.findIndex(m => m[0] === a.m) - MEM.findIndex(m => m[0] === b.m));
      hand.replaceChildren(...sorted.map(c => { const d = card(c, sel.fam === c.f ? 'hl' : ''); d.onclick = () => { if (turn === 0 && !busy) { sel.fam = c.f; render(); } }; return d; }));
      // la demande en 3 étapes : à qui, quelle famille, quelle carte
      ask.replaceChildren();
      if (over) return;
      if (turn !== 0 || busy) { ask.append(el('p', { class: 'fm-wait' }, `⏳ ${players[turn].name} réfléchit…`)); return; }
      if (!me.hand.length) { ask.append(el('p', { class: 'fm-wait' }, 'Tu n\'as plus de cartes : tu pioches.')); return; }
      if (!sel.to) { ask.append(el('p', {}, '① Touche un robot à qui demander une carte 👆')); return; }
      const fams = [...new Set(me.hand.map(c => c.f))];
      if (!sel.fam || !fams.includes(sel.fam)) { ask.append(el('p', {}, `② Dans quelle famille ? (tu dois déjà en avoir une carte)`), el('div', { class: 'fm-choice' }, ...fams.map(f => el('button', { class: 'btn btn-sm', style: `--c:${famOf(f).c}`, onclick: () => { sel.fam = f; render(); } }, `${famOf(f).i} ${famOf(f).name}`)))); return; }
      const f = famOf(sel.fam);
      ask.append(el('p', {}, `③ Je demande à ${sel.to.name}, dans la famille ${f.i} ${f.name}…`),
        el('div', { class: 'fm-choice' }, ...MEM.filter(m => !has(me, sel.fam, m[0])).map(m => el('button', { class: 'btn btn-sm fm-m', style: `--c:${f.c}`, onclick: () => play(0, sel.to, sel.fam, m[0]) }, `${m[2]} ${m[1]}`))),
        el('button', { class: 'btn btn-sm btn-ghost', onclick: () => { sel = { to: null, fam: null }; render(); } }, '↩ Recommencer'));
    }
    const wait = ms => new Promise(r => { const t = setTimeout(r, ms); g.onCleanup(() => clearTimeout(t)); });
    async function play(pi, target, f, m) {
      if (busy || over) return;
      busy = true;
      const p = players[pi], c = { f, m };
      p.knows = p.knows || new Set();
      players.forEach(o => { if (o !== p) o.knows.add(pi + ':' + f); }); // tout le monde retient que p a cette famille
      say(`${p.me ? '🗣️ Tu demandes' : `🗣️ ${p.name} demande`} à ${target.me ? 'toi' : target.name} : « ${label(c)} »`);
      render(); await wait(p.me ? 350 : 900);
      let again = false;
      if (has(target, f, m)) {
        target.hand.splice(target.hand.findIndex(x => x.f === f && x.m === m), 1); p.hand.push(c);
        say(target.me ? `😬 Tu donnes ${label(c)} à ${p.name}` : `✅ ${target.name} donne ${label(c)}${p.me ? ' : tu rejoues !' : ''}`, p.me ? 'good' : target.me ? 'bad' : '');
        again = true;
      } else if (deck.length) {
        const d = deck.pop(); p.hand.push(d);
        if (d.f === f && d.m === m) { say(p.me ? `🍀 Bonne pioche ! Tu as tiré ${label(d)}, tu rejoues !` : `🍀 Bonne pioche pour ${p.name} !`, p.me ? 'good' : ''); again = true; }
        else say(p.me ? `🙅 « Pioche ! » Tu tires : ${label(d)}` : `🙅 « Pioche ! » ${p.name} pioche une carte.`);
      } else say(`🙅 « Pioche ! » … mais la pioche est vide.`);
      checkFamilies(p);
      sel = again && p.me ? { to: sel.to?.hand.length ? sel.to : null, fam: null } : { to: null, fam: null };
      busy = false;
      if (totalDone() === 7) return finish();
      if (!again || !p.hand.length) nextTurn(); else { render(); if (!p.me) bot(); }
    }
    function nextTurn() {
      for (let k = 1; k <= 4; k++) {
        const n = (turn + k) % 4, p = players[n];
        if (p.hand.length || deck.length) {
          turn = n;
          if (!p.hand.length && deck.length) { p.hand.push(deck.pop()); say(`${p.me ? 'Tu pioches' : `${p.name} pioche`} (plus de cartes en main)`); checkFamilies(p); }
          render(); if (!p.me) bot(); return;
        }
      }
      finish();
    }
    // 🤖 le robot : il demande dans la famille où il a le plus de cartes, et vise ceux qui l'ont déjà demandée
    async function bot() {
      await wait(1100 + Math.random() * 700);
      if (over || busy) return;
      const p = players[turn], pi = turn;
      if (!p.hand.length) return nextTurn();
      const count = {}; p.hand.forEach(c => { count[c.f] = (count[c.f] || 0) + 1; });
      const f = Object.keys(count).sort((a, b) => count[b] - count[a] || Math.random() - .5)[Math.random() < .75 ? 0 : R(Object.keys(count).length)];
      const missing = MEM.filter(m => !has(p, f, m[0]));
      const m = missing[R(missing.length)][0];
      const others = players.filter((o, k) => k !== pi && o.hand.length);
      const known = others.filter(o => p.knows.has(players.indexOf(o) + ':' + f));
      const target = (known.length && Math.random() < .8 ? known : others)[R((known.length && Math.random() < .8 ? known : others).length)] || others[0];
      play(pi, target, f, m);
    }
    function finish() {
      over = true; render();
      const best = Math.max(...players.map(p => p.done.length)), winners = players.filter(p => p.done.length === best);
      const won = winners.includes(me);
      say(won ? (winners.length > 1 ? '🤝 Égalité à la première place !' : '🏆 Tu as gagné la partie !') : `😅 ${winners.map(p => p.name).join(' et ')} gagne${winners.length > 1 ? 'nt' : ''}`, won ? 'good' : 'bad');
      setTimeout(() => g.end(me.done.length, won ? `Victoire avec ${me.done.length} famille${me.done.length > 1 ? 's' : ''} ! 🏆` : `${me.done.length} famille${me.done.length > 1 ? 's' : ''} — ${winners[0].name} gagne avec ${best}`), 1200);
    }
    area.append(el('div', { class: 'fm' }, opp, el('div', { class: 'fm-mid' }, center, log), ask, el('div', { class: 'fm-hand-t' }, '🃏 Ta main (touche une carte pour choisir sa famille)'), hand));
    players.forEach(checkFamilies);
    say('🃏 Les cartes sont distribuées : à toi de commencer !');
    g.info('👨‍👩‍👧‍👦 7 familles');
    render();
  };
})();
