// The Paradise — 💡 des néons sur l'accueil (de toutes les couleurs, et en or avec des enseignes de fin d'année pendant les fêtes) : un cadre lumineux autour de l'écran
// et des enseignes (palmier, étoile, cœur, note de musique…) qui s'allument, changent de couleur en fondu, puis s'éteignent doucement.
// Tout est en SVG + CSS (pas d'images). Derrière le contenu, ne bloque aucun clic. Fixe (sans animation) si « animations réduites ».
(() => {
  const land = document.querySelector('.landing');
  if (!land || document.querySelector('.home-neons')) return;
  const P = {
    palm: '<path d="M32 60 C33 46 33 34 30 24"/><path d="M30 24 C22 14 12 14 6 20 C14 18 22 20 30 24"/><path d="M30 24 C36 12 48 10 56 16 C46 16 38 19 30 24"/><path d="M30 24 C26 14 28 6 34 2 C33 10 32 17 30 24"/><path d="M30 24 C40 22 50 28 54 36 C46 30 38 27 30 24"/><path d="M30 24 C20 24 12 30 10 38 C17 32 24 27 30 24"/><path d="M14 60 H50"/>',
    star: '<path d="M32 4 L39.5 23 L60 24.5 L44 37.5 L49.5 58 L32 46.5 L14.5 58 L20 37.5 L4 24.5 L24.5 23 Z"/>',
    heart: '<path d="M32 56 C10 40 4 30 4 20 C4 11 11 5 19 5 C25 5 29.5 8.5 32 13 C34.5 8.5 39 5 45 5 C53 5 60 11 60 20 C60 30 54 40 32 56 Z"/>',
    note: '<path d="M24 50 V12 L54 6 V44"/><ellipse cx="17" cy="50" rx="8" ry="6"/><ellipse cx="47" cy="44" rx="8" ry="6"/><path d="M24 20 L54 14"/>',
    cocktail: '<path d="M8 8 H56 L32 34 Z"/><path d="M32 34 V56"/><path d="M20 58 H44"/><circle cx="48" cy="6" r="6"/><path d="M40 2 L28 22"/>',
    moon: '<path d="M44 6 C30 8 20 20 20 34 C20 48 32 58 46 58 C38 54 32 44 32 33 C32 20 38 10 44 6 Z"/><path d="M52 18 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 Z"/>',
    bolt: '<path d="M36 2 L12 36 H30 L26 62 L52 26 H34 Z"/>',
    wave: '<path d="M2 26 C10 16 18 16 26 26 C34 36 42 36 50 26 C54 21 58 19 62 20"/><path d="M2 42 C10 32 18 32 26 42 C34 52 42 52 50 42 C54 37 58 35 62 36"/>',
    sun: '<circle cx="32" cy="32" r="12"/><path d="M32 4 V12 M32 52 V60 M4 32 H12 M52 32 H60 M12 12 L18 18 M46 46 L52 52 M52 12 L46 18 M18 46 L12 52"/>',
    chat: '<path d="M8 10 H56 Q60 10 60 14 V40 Q60 44 56 44 H26 L14 56 V44 H8 Q4 44 4 40 V14 Q4 10 8 10 Z"/><circle cx="20" cy="27" r="2.5"/><circle cx="32" cy="27" r="2.5"/><circle cx="44" cy="27" r="2.5"/>',
    // 🎆 les enseignes de fin d'année
    flutes: '<path d="M14 6 H26 L24 26 Q20 32 16 26 Z"/><path d="M20 30 V50 M14 52 H26"/><path d="M38 10 H50 L48 30 Q44 36 40 30 Z"/><path d="M44 34 V54 M38 56 H50"/><path d="M28 4 L31 0 M32 8 L36 6 M27 10 L30 12"/>',
    burst: '<circle cx="32" cy="32" r="3"/><path d="M32 22 V6 M32 42 V58 M22 32 H6 M42 32 H58 M25 25 L14 14 M39 39 L50 50 M39 25 L50 14 M25 39 L14 50"/><circle cx="32" cy="4" r="1.5"/><circle cx="60" cy="32" r="1.5"/><circle cx="52" cy="52" r="1.5"/><circle cx="12" cy="12" r="1.5"/>',
    clock: '<circle cx="32" cy="34" r="24"/><path d="M32 34 V16 M32 34 L33 14"/><path d="M32 12 V14 M54 34 H52 M32 56 V54 M10 34 H12"/><path d="M22 6 L14 12 M42 6 L50 12"/>',
    gift: '<rect x="8" y="24" width="48" height="34" rx="2"/><path d="M4 16 H60 V24 H4 Z"/><path d="M32 16 V58"/><path d="M32 16 C24 4 12 8 18 16 M32 16 C40 4 52 8 46 16"/>',
    bottle: '<path d="M27 4 H37 V16 Q46 22 46 34 V58 Q46 60 44 60 H20 Q18 60 18 58 V34 Q18 22 27 16 Z"/><path d="M18 38 H46 M18 50 H46"/><path d="M30 2 L28 -4 M34 2 L38 -3"/>',
    hat: '<path d="M32 4 L52 54 H12 Z"/><path d="M18 40 L44 34 M22 28 L40 24"/><circle cx="32" cy="4" r="3"/><path d="M8 58 H56"/>',
    year: '<path d="M4 18 Q4 8 12 8 Q20 8 20 16 Q20 22 4 34 H20"/><rect x="24" y="8" width="14" height="26" rx="7"/><path d="M42 18 Q42 8 50 8 Q58 8 58 16 Q58 22 42 34 H58"/><path d="M8 44 H58 M14 52 H52"/>',
  };
  const FETES = () => ['noel', 'nouvel-an'].includes(document.documentElement.dataset.season);
  const NY_SPOTS = [
    ['flutes', 3.5, 22, 92, 0], ['burst', 95.5, 18, 64, 2.5], ['gift', 4, 58, 60, 5], ['clock', 96, 46, 62, 1.2], ['bottle', 3.5, 86, 62, 7],
    ['hat', 95.5, 76, 60, 3.8], ['star', 46, 4, 40, 6, 1], ['burst', 92, 94, 60, 8.6, 1], ['year', 30, 95, 64, 4.4, 1], ['flutes', 62, 92, 58, 9.8, 1],
  ];
  // où on les accroche (en % de l'écran) : surtout sur les bords, pour ne pas gêner la lecture
  const SPOTS = [
    ['palm', 3.5, 22, 96, 0], ['star', 95.5, 18, 54, 2.5], ['heart', 4, 58, 60, 5], ['note', 96, 46, 62, 1.2], ['cocktail', 3.5, 86, 58, 7],
    ['moon', 95.5, 76, 60, 3.8], ['bolt', 46, 4, 40, 6, 1], ['wave', 92, 94, 70, 8.6, 1], ['sun', 30, 95, 48, 4.4, 1], ['chat', 62, 92, 58, 9.8, 1],
  ]; // le dernier 1 = au milieu de l'écran : caché sur téléphone pour ne pas passer derrière le texte
  let wrap = null, frame = null, sign = null;
  function draw() {
    const gold = FETES(), spots = gold ? NY_SPOTS : SPOTS;
    wrap?.remove(); frame?.remove(); sign?.remove();
    document.documentElement.classList.toggle('neon-gold', gold);
    wrap = document.createElement('div');
    wrap.className = 'home-neons'; wrap.setAttribute('aria-hidden', 'true');
    // chaque enseigne = un tube de verre coloré + un fil blanc brûlant au milieu (comme un vrai néon)
    // ✨ pendant les fêtes : tout en or (de l'or pâle au vieil or), avec des enseignes de fin d'année
    wrap.innerHTML = spots.map(([k, x, y, s, d, mid], i) =>
      `<div class="hn-sign${i % 2 ? ' hn-alt' : ''}${mid ? ' hn-mid' : ''}" style="left:${x}%;top:${y}%;width:${s}px;height:${s}px;--d:${-d}s;--h:${gold ? (i % 3) * 8 - 8 : (i * 36) % 360}deg"><svg viewBox="0 0 64 64"><g class="tube">${P[k]}</g><g class="core">${P[k]}</g></svg></div>`).join('');
    frame = document.createElement('div'); frame.className = 'hn-frame'; frame.setAttribute('aria-hidden', 'true');
    land.prepend(wrap); land.append(frame);
    // 🔤 l'enseigne au-dessus du titre (« Bonne année » pendant les fêtes)
    const h1 = land.querySelector('.hero h1');
    if (h1) {
      sign = document.createElement('div'); sign.className = 'neon-sign'; sign.setAttribute('aria-hidden', 'true');
      const d = new Date(), y = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
      sign.innerHTML = document.documentElement.dataset.season === 'nouvel-an' ? `Bonne année <span class="ns-b">${y}</span>` : document.documentElement.dataset.season === 'noel' ? 'Joyeux <span class="ns-b">Noël</span>' : 'Bienvenue <span class="ns-b">au Paradise</span>';
      h1.before(sign);
    }
  }
  draw();
  let last = FETES() + document.documentElement.dataset.season;
  new MutationObserver(() => { const k = FETES() + document.documentElement.dataset.season; if (k !== last) { last = k; draw(); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-season'] });
})();
