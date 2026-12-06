// The Paradise — 🎄 la déco de Noël du site (tant que le thème « Noël » est actif, du 1er au 26 décembre)
// Tout est dessiné à la main en SVG et en canvas (pas d'emojis) :
//   • une vraie neige qui tombe, avec de la profondeur (flocons lointains, proches et flous) et du vent ;
//   • une guirlande d'ampoules à l'ancienne qui pend sous la barre du haut, avec des petits glaçons ;
//   • une forêt de sapins enneigés en bas de l'écran, avec deux grands sapins décorés (boules, lumières, étoile, cadeaux) ;
//   • de la neige posée sur la bannière « Joyeux Noël » et sur la carte de connexion.
(() => {
  const root = document.documentElement, NS = 'http://www.w3.org/2000/svg';
  const isChat = () => !!document.querySelector('.app-header');
  const small = () => innerWidth < 760;
  const fxOn = () => { try { return window.LC?.fxEnabled ? LC.fxEnabled() : true; } catch (e) { return true; } };
  const lite = () => root.classList.contains('lite');
  // un hasard « fixe » : la forêt garde la même forme à chaque fois
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const f1 = n => Math.round(n * 10) / 10;
  let on = false, parts = [], snow = null, resizeT = 0;

  // ---------- ❄️ la neige (canvas) ----------
  function makeSnow() {
    const cv = document.createElement('canvas'); cv.className = 'xm-snow'; cv.setAttribute('aria-hidden', 'true');
    const ctx = cv.getContext('2d'); let W = 0, H = 0, dpr = 1, flakes = [], raf = 0, last = 0, t = 0;
    // trois sortes de flocons : petits et nets au loin, moyens, gros et flous tout près
    const sprite = (r, blur) => { const c = document.createElement('canvas'), s = Math.ceil(r * 2 + 2); c.width = c.height = s; const g = c.getContext('2d'), gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(blur, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); return c; };
    const S = [sprite(8, .45), sprite(10, .35), sprite(16, .12)];
    const LAY = [{ r: [.8, 1.6], v: [18, 34], a: [.35, .7], k: .45 }, { r: [1.6, 2.8], v: [34, 60], a: [.6, .95], k: .8 }, { r: [4, 7.5], v: [70, 110], a: [.35, .6], k: 1.3 }];
    const R = (a, b) => a + Math.random() * (b - a);
    const spawn = (f, top) => { const L = LAY[f.l]; f.r = R(...L.r); f.v = R(...L.v); f.a = R(...L.a); f.x = Math.random() * W; f.y = top ? -10 - Math.random() * 40 : Math.random() * H; f.p = Math.random() * 6.28; f.s = R(.4, 1.2); f.w = R(8, 26); return f; };
    const size = () => { dpr = Math.min(1.5, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      let n = Math.min(small() ? 90 : 200, Math.round(W * H / (small() ? 4200 : 7000))); if (lite()) n = Math.round(n * .5); if (isChat()) n = Math.round(n * .6);
      flakes = []; for (let i = 0; i < n; i++) flakes.push(spawn({ l: i % 13 === 0 ? 2 : i % 5 < 2 ? 1 : 0 }, false)); };
    const busy = () => document.hidden || document.body.classList.contains('island-open');
    const frame = now => { raf = requestAnimationFrame(frame); const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; if (busy()) return; t += dt;
      const wind = 10 + Math.sin(t * .11) * 22 + Math.max(0, Math.sin(t * .37)) * 18; // le vent souffle par rafales
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) { const L = LAY[f.l]; f.y += f.v * dt; f.x += (wind * L.k + Math.sin(f.p + t * f.s) * f.w) * dt;
        if (f.y > H + 12) spawn(f, true); if (f.x > W + 12) f.x = -10; else if (f.x < -12) f.x = W + 10;
        const d = f.r * 2 * (f.l === 2 ? 1.6 : 1.25); ctx.globalAlpha = f.a; ctx.drawImage(S[f.l], f.x - d / 2, f.y - d / 2, d, d); }
      ctx.globalAlpha = 1; };
    size(); raf = requestAnimationFrame(frame);
    return { el: cv, size, stop: () => cancelAnimationFrame(raf) };
  }

  // ---------- SVG : petits outils ----------
  const svg = (w, h, cls) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', cls); s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('width', w); s.setAttribute('height', h); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false'); return s; };
  let uid = 0; const id = p => `${p}${++uid}`;
  // les couleurs des ampoules à l'ancienne : rouge, or, vert, bleu, blanc chaud
  const BULBS = ['#ff3d3d', '#ffc43a', '#2fd17a', '#3f9bff', '#fff1c9', '#ff7a2f'];
  const glowDefs = (pre) => BULBS.map((c, i) => `<radialGradient id="${pre}g${i}"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset=".35" stop-color="${c}" stop-opacity=".45"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('');

  // ---------- 💡 la guirlande ----------
  function garland(chat, mode = '', width = 0) {
    const W = Math.ceil(width || innerWidth), H = chat ? 34 : small() ? 46 : 58, s = svg(W, H, 'xm-garland'), r = rng(7), pre = id('xg');
    const span = small() ? 150 : 230, n = Math.max(2, Math.round(W / span)), sp = W / n, sag = chat ? 9 : small() ? 16 : 22, bs = chat ? .72 : 1;
    let icicles = '', wire = '', bulbs = '';
    // des glaçons sous la barre du haut
    if (mode !== 'bulbs') for (let x = 4; x < W; x += 9 + r() * 22) { const h = 4 + r() * r() * (chat ? 9 : small() ? 14 : 20), w = 2.5 + r() * 3.5; icicles += `<path d="M${f1(x - w)} 0 Q${f1(x - w * .3)} ${f1(h * .55)} ${f1(x)} ${f1(h)} Q${f1(x + w * .3)} ${f1(h * .55)} ${f1(x + w)} 0Z"/>`; }
    if (mode !== 'ice') for (let i = 0; i < n; i++) {
      const x0 = i * sp, x1 = x0 + sp, cx = x0 + sp / 2, cy = 3 + sag * 2; // une courbe qui pend entre deux attaches
      wire += `M${f1(x0)} 3 Q${f1(cx)} ${f1(cy)} ${f1(x1)} 3 `;
      const k = Math.max(4, Math.round(sp / (chat ? 40 : small() ? 30 : 34)));
      for (let j = 1; j < k; j++) {
        const t = j / k, x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1, y = (1 - t) * (1 - t) * 3 + 2 * (1 - t) * t * cy + t * t * 3;
        const ci = (i * 7 + j) % BULBS.length, c = BULBS[ci], rot = f1((r() - .5) * 26), d = f1(r() * 2.4), du = f1(1.6 + r() * 1.8);
        bulbs += `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${rot}) scale(${bs})"><circle class="xm-tw" style="animation-duration:${du}s;animation-delay:-${d}s" cy="11" r="13" fill="url(#${pre}g${ci})"/><rect x="-2.4" y="0" width="4.8" height="5" rx="1" fill="#1d3a2a"/><path d="M0 4 C4.6 4 5 9 4 12 C3 15.5 1.2 17 0 17 C-1.2 17 -3 15.5 -4 12 C-5 9 -4.6 4 0 4Z" fill="${c}"/><ellipse cx="-1.5" cy="8.5" rx="1.2" ry="2.4" fill="#fff" opacity=".55"/></g>`;
      }
    }
    s.innerHTML = `<defs>${glowDefs(pre)}<linearGradient id="${pre}ice" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#bfe3ff" stop-opacity=".25"/></linearGradient></defs>
      <g fill="url(#${pre}ice)">${icicles}</g><path d="${wire}" fill="none" stroke="#173322" stroke-width="1.8" stroke-linecap="round"/>${bulbs}`;
    return s;
  }

  // ---------- 🌲 un sapin en silhouette (pour la forêt du fond) ----------
  function pinePath(x, base, h, w, r) {
    const tiers = 4 + Math.floor(r() * 3), top = base - h; let L = '', Rt = '';
    for (let i = 1; i <= tiers; i++) {
      const y = top + h * .9 * i / tiers, hw = w / 2 * (i / tiers) * (.9 + r() * .2), yIn = y - h * .9 / tiers * .35, inw = hw * .45;
      Rt += ` L${f1(x + hw)} ${f1(y)} L${f1(x + inw)} ${f1(yIn + (i === tiers ? h * .09 : 0))}`;
      L = ` L${f1(x - inw)} ${f1(yIn + (i === tiers ? h * .09 : 0))} L${f1(x - hw)} ${f1(y)}` + L;
    }
    return `M${f1(x)} ${f1(top)}${Rt} L${f1(x + w * .05)} ${f1(base)} L${f1(x - w * .05)} ${f1(base)}${L}Z`;
  }
  // la neige posée sur les branches d'un sapin de la forêt
  function pineSnow(x, base, h, w, r) {
    const tiers = 4, top = base - h; let d = '';
    for (let i = 1; i <= tiers; i++) { const y = top + h * .9 * i / tiers, hw = w / 2 * (i / tiers), yy = y - h * .9 / tiers * .55, sw = hw * .7;
      d += `M${f1(x - sw)} ${f1(yy + 2)} Q${f1(x)} ${f1(yy - 5)} ${f1(x + sw)} ${f1(yy + 2)} Q${f1(x + sw * .5)} ${f1(yy + 5)} ${f1(x)} ${f1(yy + 3)} Q${f1(x - sw * .5)} ${f1(yy + 5)} ${f1(x - sw)} ${f1(yy + 2)}Z`; }
    return d;
  }
  // une colline de neige
  function hill(W, H, y0, amp, r, k = 4) {
    let d = `M0 ${H} L0 ${f1(y0 + (r() - .5) * amp)}`; const n = k + Math.floor(r() * 3), sx = W / n;
    for (let i = 0; i < n; i++) d += ` Q${f1(sx * i + sx / 2)} ${f1(y0 - amp * (.3 + r() * .7))} ${f1(sx * (i + 1))} ${f1(y0 + (r() - .5) * amp)}`;
    return d + ` L${W} ${H}Z`;
  }

  // ---------- 🎄 un grand sapin décoré ----------
  function bigTree(cx, base, h, r, pre) {
    const w = h * .62, tiers = 5, top = base - h * .92; let g = '';
    g += `<rect x="${f1(cx - h * .045)}" y="${f1(base - h * .1)}" width="${f1(h * .09)}" height="${f1(h * .1)}" rx="2" fill="#4a2c1a"/>`;
    const tierY = i => top + (h * .82) * (i + 1) / tiers;
    for (let i = 0; i < tiers; i++) { // les étages de branches, avec un bord en petites pointes
      const yT = i === 0 ? top : tierY(i - 1) - h * .07, yB = tierY(i), hw = w / 2 * (.38 + .62 * (i + 1) / tiers), pts = 7 + i * 2;
      let d = `M${f1(cx)} ${f1(yT)} L${f1(cx + hw)} ${f1(yB)}`;
      for (let k = pts; k >= 0; k--) { const x = cx - hw + 2 * hw * k / pts; d += ` L${f1(x)} ${f1(yB + (k % 2 ? h * .018 : -h * .006))}`; }
      d += ` L${f1(cx - hw)} ${f1(yB)}Z`;
      g += `<path d="${d}" fill="url(#${pre}leaf)"/>`;
      // la neige sur l'étage
      const sy = yT + (yB - yT) * .2, sw = hw * .55;
      g += `<path d="M${f1(cx - sw * .5)} ${f1(sy)} Q${f1(cx)} ${f1(yT - 2)} ${f1(cx + sw * .5)} ${f1(sy)} L${f1(cx + sw)} ${f1(sy + (yB - yT) * .25)} Q${f1(cx + sw * .6)} ${f1(sy + (yB - yT) * .2)} ${f1(cx + sw * .35)} ${f1(sy + (yB - yT) * .3)} Q${f1(cx)} ${f1(sy + (yB - yT) * .15)} ${f1(cx - sw * .4)} ${f1(sy + (yB - yT) * .32)} Q${f1(cx - sw * .7)} ${f1(sy + (yB - yT) * .2)} ${f1(cx - sw)} ${f1(sy + (yB - yT) * .25)}Z" fill="#f4f9ff" opacity=".93"/>`;
    }
    // la guirlande de lumières qui fait le tour du sapin
    for (let i = 0; i < tiers; i++) { const y0 = tierY(i) - h * .06, hw = w / 2 * (.3 + .62 * (i + 1) / tiers) * .86, n = 5 + i * 2;
      g += `<path d="M${f1(cx - hw)} ${f1(y0 - h * .05)} Q${f1(cx)} ${f1(y0 + h * .05)} ${f1(cx + hw)} ${f1(y0 - h * .07)}" fill="none" stroke="#d9b45a" stroke-opacity=".45" stroke-width="${f1(Math.max(.8, h * .005))}"/>`;
      for (let k = 0; k <= n; k++) { const t = k / n, x = (1 - t) * (1 - t) * (cx - hw) + 2 * (1 - t) * t * cx + t * t * (cx + hw), y = (1 - t) * (1 - t) * (y0 - h * .05) + 2 * (1 - t) * t * (y0 + h * .05) + t * t * (y0 - h * .07), ci = (k + i) % BULBS.length;
        g += `<circle class="xm-tw" style="animation-duration:${f1(1.2 + r() * 2)}s;animation-delay:-${f1(r() * 2)}s" cx="${f1(x)}" cy="${f1(y)}" r="${f1(h * .028)}" fill="url(#${pre}g${ci})"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(Math.max(1.2, h * .008))}" fill="${BULBS[ci]}"/>`; } }
    // les boules
    const BALLS = ['#d7263d', '#e8b33a', '#2a6fdb', '#c0c6d6', '#9b2bd1'];
    for (let i = 0; i < 16; i++) { const t = .18 + r() * .78, y = top + h * .82 * t, hw = w / 2 * t * .78, x = cx + (r() * 2 - 1) * hw, rr = h * (.018 + r() * .014), c = BALLS[i % BALLS.length];
      g += `<line x1="${f1(x)}" y1="${f1(y - rr * 2.2)}" x2="${f1(x)}" y2="${f1(y - rr)}" stroke="#d9c08a" stroke-width=".7"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(rr)}" fill="${c}"/><circle cx="${f1(x - rr * .35)}" cy="${f1(y - rr * .35)}" r="${f1(rr * .35)}" fill="#fff" opacity=".6"/>`; }
    // l'étoile, qui brille doucement
    const sr = h * .055, sy = top - sr * .35; let st = '';
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? sr * .45 : sr; st += `${k ? 'L' : 'M'}${f1(cx + Math.cos(a) * rr)} ${f1(sy + Math.sin(a) * rr)} `; }
    g += `<circle class="xm-star" cx="${f1(cx)}" cy="${f1(sy)}" r="${f1(sr * 2.6)}" fill="url(#${pre}g1)"/><path d="${st}Z" fill="url(#${pre}gold)" stroke="#fff3c0" stroke-width=".8"/>`;
    // les cadeaux au pied du sapin
    const gifts = [[-.28, .13, '#c8102e', '#ffd35a'], [.2, .11, '#1f6f4a', '#f2f2f2'], [-.05, .085, '#2a4fb3', '#ffcf5a'], [.36, .07, '#e8b33a', '#c8102e']];
    for (const [dx, s, c, rb] of gifts) { const gw = h * s, gh = gw * .8, gx = cx + dx * h - gw / 2, gy = base - gh;
      g += `<rect x="${f1(gx)}" y="${f1(gy)}" width="${f1(gw)}" height="${f1(gh)}" rx="2" fill="${c}"/><rect x="${f1(gx + gw * .43)}" y="${f1(gy)}" width="${f1(gw * .14)}" height="${f1(gh)}" fill="${rb}"/><rect x="${f1(gx)}" y="${f1(gy + gh * .25)}" width="${f1(gw)}" height="${f1(gh * .13)}" fill="${rb}"/>`
        + `<path d="M${f1(gx + gw / 2)} ${f1(gy)} q${f1(-gw * .3)} ${f1(-gh * .35)} ${f1(-gw * .32)} ${f1(-gh * .05)} q${f1(gw * .05)} ${f1(gh * .12)} ${f1(gw * .32)} ${f1(gh * .05)} q${f1(gw * .3)} ${f1(-gh * .35)} ${f1(gw * .32)} ${f1(-gh * .05)} q${f1(-gw * .05)} ${f1(gh * .12)} ${f1(-gw * .32)} ${f1(gh * .05)}Z" fill="${rb}"/>`; }
    return g;
  }

  // ---------- 🏔️ la forêt enneigée ----------
  function forest(W, H, opt) {
    const s = svg(W, H, 'xm-forest ' + (opt.cls || '')), r = rng(opt.seed || 11), pre = id('xf'); let g = '';
    // trois rangées de sapins, de plus en plus proches
    const rows = [{ n: W / 26, y: H * .58, h: [H * .18, H * .3], fill: '#2b416b', op: .55, hill: '#3a5683' }, { n: W / 40, y: H * .74, h: [H * .24, H * .4], fill: '#1a2c4b', op: .85, hill: '#c9d9ef' }, { n: W / 70, y: H * .92, h: [H * .3, H * .5], fill: '#0e1c32', op: 1, hill: '#eef5ff', snow: true }];
    rows.forEach((row, ri) => {
      g += `<path d="${hill(W, H, row.y, H * .06, r)}" fill="${ri === 2 ? `url(#${pre}snow)` : row.hill}" opacity="${ri === 0 ? .5 : 1}"/>`;
      let p = '', sn = ''; const n = Math.max(6, Math.round(row.n));
      for (let i = 0; i < n; i++) { const x = (i + r() * .8) * W / n, h = row.h[0] + r() * (row.h[1] - row.h[0]); if (opt.gap && Math.abs(x - W / 2) < opt.gap && ri === 2) continue;
        p += pinePath(x, row.y + 4, h, h * (.5 + r() * .15), r); if (row.snow || ri === 1) sn += pineSnow(x, row.y + 4, h, h * .55, r); }
      g += `<path d="${p}" fill="${row.fill}" opacity="${row.op}"/>`; if (sn) g += `<path d="${sn}" fill="#f2f7ff" opacity="${ri === 1 ? .35 : .85}"/>`;
    });
    g += `<path d="${hill(W, H, H * .965, H * .03, r, 6)}" fill="url(#${pre}snow)"/>`;
    // des paillettes sur la neige
    for (let i = 0; i < W / 18; i++) g += `<circle class="xm-tw" style="animation-duration:${f1(1.5 + r() * 3)}s;animation-delay:-${f1(r() * 3)}s" cx="${f1(r() * W)}" cy="${f1(H * (.93 + r() * .06))}" r="${f1(.6 + r() * .9)}" fill="#fff"/>`;
    if (opt.trees) for (const [x, h] of opt.trees) g += bigTree(x, H * .985, h, r, pre);
    s.innerHTML = `<defs>${glowDefs(pre)}<linearGradient id="${pre}snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#bcd0ea"/></linearGradient>
      <linearGradient id="${pre}leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2f7d4f"/><stop offset=".55" stop-color="#1b5a38"/><stop offset="1" stop-color="#0f3a24"/></linearGradient>
      <linearGradient id="${pre}gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2b0"/><stop offset=".5" stop-color="#ffcc33"/><stop offset="1" stop-color="#d48a00"/></linearGradient></defs>${g}`;
    return s;
  }

  // ---------- ☃️ de la neige posée sur un élément ----------
  function cap(el) {
    if (!el || el.querySelector(':scope > .xm-cap')) return;
    const W = Math.max(40, Math.round(el.offsetWidth + 6)), H = 16, s = svg(W, H, 'xm-cap'), r = rng(W);
    let d = `M0 ${H - 3}`, x = 0; while (x < W) { const w = 14 + r() * 34, h = 4 + r() * 8; d += ` Q${f1(x + w / 2)} ${f1(H - 3 - h * 2)} ${f1(Math.min(W, x + w))} ${f1(H - 3 - r() * 2)}`; x += w; }
    d += ` L${W} ${H - 1} Q${f1(W * .75)} ${H + 1} ${f1(W / 2)} ${H - 1} Q${f1(W * .25)} ${H + 1} 0 ${H - 1}Z`;
    // et quelques gouttes de neige qui pendent
    for (let i = 0; i < W / 60; i++) { const cx = 10 + r() * (W - 20), l = 3 + r() * 6; d += `M${f1(cx - 3)} ${H - 2} Q${f1(cx)} ${f1(H - 2 + l * 2)} ${f1(cx + 3)} ${H - 2}Z`; }
    s.innerHTML = `<path d="${d}" fill="#fbfdff"/><path d="${d}" fill="none" stroke="#b9cfe8" stroke-width=".8" opacity=".7"/>`;
    s.setAttribute('preserveAspectRatio', 'none'); el.classList.add('xm-capped'); el.prepend(s);
  }

  // ---------- on pose / on enlève la déco ----------
  function place() {
    parts.forEach(p => p.remove()); parts = [];
    document.querySelectorAll('.xm-cap').forEach(c => c.remove());
    if (!on) return;
    const chat = isChat(), W = Math.ceil(innerWidth);
    // la guirlande
    // (dans le chat : des glaçons sous la barre du haut, et la guirlande sous le nom du salon)
    const ga = garland(chat, chat ? 'ice' : ''); const gw = document.createElement('div'); gw.className = 'xm-garland-wrap' + (chat ? ' in-chat' : ''); gw.append(ga);
    if (chat) { const hd = document.querySelector('.app-header'); gw.style.top = Math.round(hd.getBoundingClientRect().bottom) + 'px'; }
    document.body.append(gw); parts.push(gw);
    const main = chat && document.querySelector('.main'), rh = main && main.querySelector('.room-head');
    if (rh && rh.offsetHeight && !small()) { const mb = main.getBoundingClientRect(), gb = document.createElement('div'); gb.className = 'xm-garland-wrap in-main';
      gb.style.top = Math.round(rh.getBoundingClientRect().bottom - mb.top) + 'px'; gb.append(garland(true, 'bulbs', Math.round(mb.width))); main.append(gb); parts.push(gb); }
    // la forêt
    if (chat) {
      if (main) { const mw = Math.max(320, Math.round(main.clientWidth)), H = small() ? 120 : 180;
        const fw = document.createElement('div'); fw.className = 'xm-forest-wrap in-chat'; const msgs = document.getElementById('messages'); let low = main.getBoundingClientRect().bottom; // juste au-dessus de ce qui est en bas du salon (zone « Message », « lecture seule »…)
        for (let n = msgs?.nextElementSibling; n; n = n.nextElementSibling) if (n.offsetHeight && !n.classList.contains('xm-forest-wrap') && !n.classList.contains('xm-garland-wrap') && getComputedStyle(n).position !== 'absolute') { low = Math.min(low, n.getBoundingClientRect().top); break; }
        fw.style.bottom = Math.max(0, Math.round(main.getBoundingClientRect().bottom - low - 6)) + 'px';
        fw.append(forest(mw, H, { seed: 5, trees: [[mw - (small() ? 46 : 80), small() ? 100 : 150]] })); main.append(fw); parts.push(fw); }
    } else {
      const H = Math.round(Math.min(small() ? 190 : 300, innerHeight * (small() ? .24 : .34)));
      const fw = document.createElement('div'); fw.className = 'xm-forest-wrap'; fw.append(forest(W, H, { seed: 3, gap: small() ? 0 : W * .16, trees: small() ? [[44, H * .75], [W - 44, H * .75]] : [[W * .09, H * .95], [W * .91, H * .95]] }));
      (document.querySelector('.hv-bg') || document.body).append(fw); parts.push(fw);
      document.querySelectorAll('#authCard, .season-greet:not(.hidden)').forEach(cap);
    }
    root.classList.toggle('xm-still', !fxOn() || lite());
  }
  function start() {
    if (on) return; on = true; root.classList.add('xm-on');
    if (fxOn()) { snow = makeSnow(); document.body.append(snow.el); }
    place();
  }
  function stop() { if (!on) return; on = false; root.classList.remove('xm-on'); snow?.stop(); snow?.el.remove(); snow = null; place(); }
  function check() { const want = root.dataset.season === 'noel'; if (want && !on) start(); else if (!want && on) stop(); else if (on) { const f = fxOn(); if (f && !snow) { snow = makeSnow(); document.body.append(snow.el); } else if (!f && snow) { snow.stop(); snow.el.remove(); snow = null; } root.classList.toggle('xm-still', !f || lite()); } }
  const boot = () => {
    new MutationObserver(check).observe(root, { attributes: true, attributeFilter: ['data-season'] });
    document.addEventListener('site', () => setTimeout(() => { check(); if (on) place(); }, 50));
    document.addEventListener('viewchange', () => setTimeout(() => { if (on) place(); }, 120)); // on change de salon : la forêt se recale
    addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { snow?.size(); if (on) place(); }, 250); });
    // la bannière « Joyeux Noël » réapparaît, ou la page d'accueil s'affiche : on remet la neige dessus
    const recap = () => { if (!on) return; document.querySelectorAll('#authCard, .season-greet:not(.hidden)').forEach(e => { if (!e.querySelector(':scope > .xm-cap') && e.offsetWidth) cap(e); }); };
    document.querySelectorAll('.season-greet').forEach(e => new MutationObserver(recap).observe(e, { childList: true, attributes: true, attributeFilter: ['class'] }));
    new MutationObserver(recap).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const fxb = document.getElementById('fxBtn'); fxb?.addEventListener('click', () => setTimeout(check, 30));
    check();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.Noel = { place: () => on && place(), on: () => on };
})();
