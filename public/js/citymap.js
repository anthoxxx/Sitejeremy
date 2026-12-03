// The Paradise — 🗺️ Le plan de la Ville du Paradise : une vraie ville du bord de mer.
// La mer au sud avec sa grande plage, le front de mer (Ocean Drive) qui suit la côte, une rivière avec ses ponts,
// le centre-ville et ses tours autour de la grande place ronde, les collines au nord, les quartiers résidentiels
// à l'ouest (rues qui tournent, impasses), la zone commerciale et la marina à l'est, l'autoroute qui fait le tour.
// Ce fichier sert à la fois au navigateur (le jeu, en 2D et en 3D) et au serveur (où l'on peut marcher, où sont les lieux).
// Unités : 24 unités = 1 mètre. x va vers l'est, y vers le sud (la mer).
(function (root) {
  const K = 1.25, W = 19200 * K, H = 12000 * K; // le plan est dessiné à l'échelle 1/K puis agrandi
  // ---------- petits outils ----------
  const SW = 70; // le trottoir (3 m)
  const rng = seed => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hyp = Math.hypot;
  // une courbe douce qui passe par tous les points (Catmull-Rom centripète), échantillonnée tous les « step » unités
  function smooth(ctrl, step = 60, closed = false) {
    const P = closed ? [ctrl[ctrl.length - 1], ...ctrl, ctrl[0], ctrl[1]] : [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]];
    const out = [];
    for (let i = 1; i < P.length - 2; i++) {
      const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
      const n = Math.max(1, Math.round(hyp(p2[0] - p1[0], p2[1] - p1[1]) / step));
      const t0 = 0, t1 = t0 + Math.sqrt(hyp(p1[0] - p0[0], p1[1] - p0[1])) + 1e-6, t2 = t1 + Math.sqrt(hyp(p2[0] - p1[0], p2[1] - p1[1])) + 1e-6, t3 = t2 + Math.sqrt(hyp(p3[0] - p2[0], p3[1] - p2[1])) + 1e-6;
      for (let k = 0; k < n; k++) {
        const t = t1 + (t2 - t1) * k / n, c = [0, 1].map(j => {
          const A1 = (t1 - t) / (t1 - t0) * p0[j] + (t - t0) / (t1 - t0) * p1[j], A2 = (t2 - t) / (t2 - t1) * p1[j] + (t - t1) / (t2 - t1) * p2[j], A3 = (t3 - t) / (t3 - t2) * p2[j] + (t - t2) / (t3 - t2) * p3[j];
          const B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2, B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3;
          return (t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2;
        });
        out.push(c);
      }
    }
    if (!closed) out.push(ctrl[ctrl.length - 1].slice()); else out.push(out[0].slice());
    return out;
  }
  const line = (a, b, step = 60) => { const n = Math.max(1, Math.round(hyp(b[0] - a[0], b[1] - a[1]) / step)), o = []; for (let i = 0; i <= n; i++) o.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); return o; };
  // distance d'un point à un segment
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1, t = clamp(((px - ax) * dx + (py - ay) * dy) / L, 0, 1), qx = ax + dx * t, qy = ay + dy * t;
    return [hyp(px - qx, py - qy), t, qx, qy];
  }
  function segX(a, b, c, d) { // intersection de deux segments
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + r[0] * t, a[1] + r[1] * t, t, u] : null;
  }

  // ---------- 🌊 la côte, la rivière, le lac ----------
  // la plage court tout le long du sud ; à l'ouest un cap avec son phare, à l'est une baie avec la marina
  const coastY0 = x => 10350 + 220 * Math.sin(x / 2100 + .5) + 120 * Math.sin(x / 830) + 900 * Math.exp(-(((x - 900) / 950) ** 2)) - 1350 * Math.exp(-(((x - 16200) / 1050) ** 2));
  const coastY = x => K * coastY0(x / K);
  const RIVER = { w: 460, pts: smooth([[5650, -600], [5350, 900], [5950, 2400], [5500, 4000], [6050, 5500], [5750, 7100], [6150, 8500], [5950, 11800]].map(p => [p[0] * K, p[1] * K]), 90) };
  const LAKE = { x: 10350 * K, y: 2950 * K, rx: 820 * K, ry: 360 * K };
  const PLAZA = { x: 0, y: 0, r: 330 * K }; // placée plus bas, au centre-ville
  // le centre-ville : un quadrillage un peu tourné (comme les vrais centres), centré sur la grande place
  const DT = { cx: 10050, cy: 5650, a: -0.13 };
  // (dans le plan dessiné) local → monde, et l'inverse (dans la ville agrandie)
  const toW0 = (u, v) => [DT.cx + u * Math.cos(DT.a) - v * Math.sin(DT.a), DT.cy + u * Math.sin(DT.a) + v * Math.cos(DT.a)];
  const toW = (u, v) => toW0(u, v).map(c => c * K);
  const toL = (x, y) => { const dx = x / K - DT.cx, dy = y / K - DT.cy; return [dx * Math.cos(DT.a) + dy * Math.sin(DT.a), -dx * Math.sin(DT.a) + dy * Math.cos(DT.a)]; };
  [PLAZA.x, PLAZA.y] = toW(0, 300);
  const AV = [-2100, -900, 300, 1500], ST = [-3300, -2000, -700, 700, 2000, 3300];

  // ---------- 🛣️ les routes ----------
  // w = largeur de la chaussée ; kind : hwy (autoroute), blvd (boulevard avec terre-plein), ave, street, ring (rond-point)
  const ROADS = [];
  const road = (name, kind, w, pts, o = {}) => { ROADS.push({ id: ROADS.length, name, kind, w, pts, ...o }); return ROADS[ROADS.length - 1]; };
  const [PX, PY] = toW0(0, 300), PR = 330;
  // le front de mer : il suit la côte, palmiers au milieu
  { const pts = []; for (let x = -600; x <= 19800; x += 400) pts.push([x, coastY0(x) - 1080 - 160 * Math.exp(-(((x - 16200) / 900) ** 2))]); road('Ocean Drive', 'blvd', 270, smooth(pts, 60)); }
  // l'autoroute : elle arrive de l'ouest, longe les collines, contourne la ville par l'est et redescend vers la mer
  road('Autoroute du Paradis', 'hwy', 300, smooth([[-700, 3150], [1800, 2850], [4200, 2560], [6800, 2380], [9000, 2250], [11800, 1900], [14600, 2150], [17200, 3150], [18450, 5000], [18350, 7000], [17700, 8350], [17950, coastY0(17950) - 1080]], 70));
  // le centre-ville : avenues (est-ouest) et rues (nord-sud)
  for (const v of AV) road(v === 300 ? 'Avenue du Paradis' : v === -900 ? 'Avenue des Palmiers' : v === -2100 ? 'Avenue du Parc' : 'Avenue de la Plage', 'ave', 210, line(toW0(-3300, v), toW0(3300, v)), { clip: v === 300 });
  for (const u of ST) road(u === -700 ? 'Rue de la Paix' : u === 700 ? 'Rue des Artistes' : 'Rue ' + (['du Port', 'Royale', '', '', 'du Commerce', 'des Lumières'][ST.indexOf(u)]), 'street', 170, line(toW0(u, -2100), toW0(u, 1500)));
  // le boulevard du Paradis : il traverse la grande place et descend jusqu'à la plage en tournant doucement
  road('Boulevard du Paradis', 'blvd', 250, [...line(toW0(0, -2100), toW0(0, 300), 60)], { clip: true });
  road('Boulevard du Paradis (sud)', 'blvd', 250, smooth([toW0(0, 300), toW0(0, 1500), toW0(150, 2300), toW0(-150, 3000), [PX - 120, coastY0(PX) - 1080]], 60), { clip: true });
  // vers le parc et l'autoroute, en contournant le lac
  road('Allée du Lac', 'street', 170, smooth([toW0(0, -2100), [9600, 3350], [9250, 2850], [9350, 2240]], 60));
  road('Promenade du Lac', 'street', 150, smooth([toW0(2000, -2100), [11600, 3250], [11500, 2600], [11250, 1990]], 60));
  // le rond-point de la grande place
  { const pts = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; pts.push([PX + Math.cos(a) * PR, PY + Math.sin(a) * PR]); } road('Place du Paradis', 'ring', 170, pts, { closed: true }); }
  // les rues du centre qui descendent vers la plage, en courbe
  road('Rue du Phare', 'street', 170, smooth([toW0(-3300, 1500), toW0(-3500, 2300), toW0(-3200, 3100), [toW0(-3200, 3100)[0], coastY0(toW0(-3200, 3100)[0]) - 1080]], 60));
  road('Rue des Mouettes', 'street', 170, smooth([toW0(-2000, 1500), toW0(-1800, 2400), [toW0(-1700, 2900)[0], coastY0(toW0(-1700, 2900)[0]) - 1080]], 60));
  road('Rue du Soleil', 'street', 170, smooth([toW0(2000, 1500), toW0(2300, 2300), [toW0(2150, 3000)[0], coastY0(toW0(2150, 3000)[0]) - 1080]], 60));
  road('Rue des Dauphins', 'street', 170, smooth([toW0(3300, 1500), toW0(3500, 2200), [13700, coastY0(13700) - 1080]], 60));
  // 🏡 l'ouest résidentiel : de longues rues qui serpentent, traversent la rivière et finissent en impasses
  road('Rue des Lilas', 'street', 160, smooth([toW0(-3300, -900), [5900, 4250], [4500, 4050], [3300, 4500], [2100, 4050], [900, 4350], [-500, 4150]], 60));
  road('Rue des Glycines', 'street', 160, smooth([toW0(-3300, 1500), [5950, 7300], [4700, 7550], [3400, 7150], [2100, 7650], [800, 7250], [-500, 7500]], 60));
  road('Chemin des Pins', 'street', 156, smooth([[3000, 2620], [3350, 3500], [3150, 4350], [2750, 5300], [3250, 6300], [3150, 7200], [3450, 8200], [3300, coastY0(3300) - 1080]], 60));
  road('Chemin des Oliviers', 'street', 156, smooth([[1150, 2950], [1350, 4100], [1000, 5200], [1450, 6300], [1150, 7300], [1500, coastY0(1500) - 1080]], 60));
  road('Avenue de la Rivière', 'street', 160, smooth([toW0(-3300, -2100), [6150, 3100], [5150, 3200], [4100, 3150], [3300, 3450]], 60));
  road('Rue des Roses', 'street', 156, smooth([[5250, 4100], [5000, 5000], [5250, 5900], [5000, 6800], [5150, 7500]], 60));
  // l'impasse des Mimosas : une boucle de maisons
  { const c = [4200, 5900], pts = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2; pts.push([c[0] + Math.cos(a) * 560, c[1] + Math.sin(a) * 430]); } road('Allée des Mimosas', 'street', 146, pts, { closed: true }); road('Rue des Mimosas', 'street', 146, line([3150, 5900], [3640, 5900])); road('Rue des Mimosas (est)', 'street', 146, line([4760, 5900], [5120, 5900])); }
  road('Impasse des Fleurs', 'street', 146, smooth([[2100, 4050], [2000, 4900], [2250, 5600]], 60), { deadEnd: true });
  road('Impasse du Moulin', 'street', 146, smooth([[2100, 7650], [2000, 8500]], 60), { deadEnd: true });
  // ⛰️ les collines au nord : une route en lacets jusqu'au belvédère et ses grandes lettres
  road('Route des Collines', 'street', 160, smooth([[1600, 2860], [1900, 1900], [2900, 1350], [2500, 700], [3700, 420], [4900, 900], [4500, 1650], [5600, 1500], [6900, 1150], [8000, 620], [9200, 820], [9700, 1350], [9350, 2240]], 60));
  road('Chemin du Belvédère', 'street', 146, smooth([[8000, 620], [7700, 250], [8600, 180]], 60), { deadEnd: true });
  // 🛒 l'est : la zone commerciale (concession, garage, centre commercial) et la marina
  road('Avenue du Commerce', 'ave', 210, smooth([toW0(3300, 300), [14800, 5000], [16200, 5350], [17400, 5100], [18420, 5600]], 60));
  road('Avenue des Affaires', 'ave', 210, smooth([toW0(3300, -900), [14800, 3800], [16300, 3550], [17500, 3500]], 60));
  road('Avenue de la Marina', 'street', 170, smooth([[15100, 2050], [14950, 3800], [15250, 5050], [14950, 6500], [15200, 7600], [14700, coastY0(14700) - 1080]], 60));
  road('Quai de la Marina', 'street', 156, smooth([[16200, 5350], [16350, 6300], [16100, 7300], [16250, coastY0(16250) - 1200]], 60), { deadEnd: true });
  road('Avenue de la Plage (est)', 'street', 170, smooth([toW0(3300, 1500), [14100, 6900], [14950, 6500]], 60));

  // on agrandit tout le plan (les largeurs des routes, elles, sont déjà en vraies unités)
  for (const r of ROADS) r.pts = r.pts.map(p => [p[0] * K, p[1] * K]);
  // ---------- les routes se raccordent proprement ----------
  // chaque bout de route est « collé » sur la route la plus proche (pour faire de vrais carrefours)
  function nearestOn(px, py, skip) {
    let best = null;
    for (const r of ROADS) { if (r === skip) continue; const p = r.pts; for (let i = 0; i < p.length - 1; i++) { const [d, t, qx, qy] = segDist(px, py, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]); if (!best || d < best.d) best = { d, r, i, t, x: qx, y: qy }; } }
    return best;
  }
  for (const r of ROADS) if (!r.closed) for (const end of [0, r.pts.length - 1]) { const p = r.pts[end], n = nearestOn(p[0], p[1], r); if (n && n.d < 330 && n.d > 1) { p[0] = n.x; p[1] = n.y; } }
  // ce qui est au milieu de la grande place est retiré (le rond-point fait le carrefour)
  for (const r of ROADS) if (r.clip) {
    const out = [];
    for (const p of r.pts) { const d = hyp(p[0] - PLAZA.x, p[1] - PLAZA.y); if (d >= PLAZA.r - 2) out.push(p); else if (out.length && out[out.length - 1] !== null) out.push(null); }
    // on garde le plus long morceau, et on fait des morceaux séparés pour le reste
    const parts = []; let cur = []; for (const p of out) { if (p === null) { if (cur.length > 1) parts.push(cur); cur = []; } else cur.push(p); } if (cur.length > 1) parts.push(cur);
    r.pts = parts[0] || r.pts; for (const extra of parts.slice(1)) ROADS.push({ ...r, id: ROADS.length, name: r.name + ' (est)', pts: extra, clip: false });
  }
  // longueur cumulée (pour placer des choses le long des routes)
  for (const r of ROADS) { r.cum = [0]; for (let i = 1; i < r.pts.length; i++) r.cum.push(r.cum[i - 1] + hyp(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1])); r.len = r.cum[r.cum.length - 1]; }
  // un point (et sa direction) à la distance s le long d'une route
  function at(r, s) {
    s = clamp(s, 0, r.len); let i = 0; while (i < r.cum.length - 2 && r.cum[i + 1] < s) i++;
    const a = r.pts[i], b = r.pts[i + 1] || a, L = (r.cum[i + 1] - r.cum[i]) || 1, t = (s - r.cum[i]) / L;
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, ang, nx: -Math.sin(ang), ny: Math.cos(ang) };
  }
  // grille pour trouver vite les routes proches d'un point
  const CELL = 500, grid = new Map();
  const key = (i, j) => i * 10007 + j;
  for (const r of ROADS) for (let i = 0; i < r.pts.length - 1; i++) {
    const a = r.pts[i], b = r.pts[i + 1], m = r.w / 2 + 200;
    for (let gx = Math.floor((Math.min(a[0], b[0]) - m) / CELL); gx <= Math.floor((Math.max(a[0], b[0]) + m) / CELL); gx++)
      for (let gy = Math.floor((Math.min(a[1], b[1]) - m) / CELL); gy <= Math.floor((Math.max(a[1], b[1]) + m) / CELL); gy++) { const k = key(gx, gy); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([r, i]); }
  }
  // la route la plus proche : distance au bord de la chaussée (négatif = sur la chaussée)
  function roadNear(x, y) {
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(y / CELL))); if (!list) return null;
    let best = null;
    for (const [r, i] of list) { const a = r.pts[i], b = r.pts[i + 1], [d, t, qx, qy] = segDist(x, y, a[0], a[1], b[0], b[1]), e = d - r.w / 2; if (!best || e < best.e) best = { e, d, r, i, t, x: qx, y: qy, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) }; }
    return best;
  }
  // les carrefours (là où deux routes se croisent ou se touchent)
  const JUNCTIONS = [];
  for (let a = 0; a < ROADS.length; a++) for (let b = a + 1; b < ROADS.length; b++) {
    const A = ROADS[a], B = ROADS[b];
    for (let i = 0; i < A.pts.length - 1; i++) for (let j = 0; j < B.pts.length - 1; j++) {
      const p = segX(A.pts[i], A.pts[i + 1], B.pts[j], B.pts[j + 1]);
      if (p && !JUNCTIONS.some(J => hyp(J.x - p[0], J.y - p[1]) < 160)) JUNCTIONS.push({ x: p[0], y: p[1], a: A.id, b: B.id, r: Math.max(A.w, B.w) / 2 + 30, major: A.kind !== 'street' && B.kind !== 'street' || A.kind === 'ring' || B.kind === 'ring' });
    }
  }
  // la rivière : les ponts sont là où une route la traverse
  const riverD = (x, y) => { let best = 1e9; const p = RIVER.pts; for (let i = 0; i < p.length - 1; i++) { if (Math.abs(p[i][1] - y) > 900 && Math.abs(p[i + 1][1] - y) > 900) continue; const d = segDist(x, y, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1])[0]; if (d < best) best = d; } return best; };
  const BRIDGES = [];
  for (const r of ROADS) for (let i = 0; i < r.pts.length - 1; i++) { const p = RIVER.pts; for (let j = 0; j < p.length - 1; j++) { const x = segX(r.pts[i], r.pts[i + 1], p[j], p[j + 1]); if (x) BRIDGES.push({ x: x[0], y: x[1], road: r.id, ang: Math.atan2(r.pts[i + 1][1] - r.pts[i][1], r.pts[i + 1][0] - r.pts[i][0]), w: r.w + 2 * SW, len: RIVER.w + 300 }); } }
  // la jetée de la grande roue, et les pontons de la marina
  const PIER = { x: 12050 * K, y0: coastY(12050 * K) - 300, y1: coastY(12050 * K) + 1250, w: 220 };
  const DOCKS = [0, 1, 2, 3].map(k => ({ x: (15500 + k * 480) * K, y0: coastY((15500 + k * 480) * K) - 40, y1: coastY((15500 + k * 480) * K) + 650, w: 90 }));
  // 🚁 l'héliport (sur la plage, à l'ouest de la jetée) et 🌊 la location de jet-ski (à l'est) : rien n'est posé dessus
  const RIDES = { heli: { x: PIER.x - 1500, y: coastY(PIER.x - 1500) - 330, r: 240 }, jet: { x: PIER.x + 650, y: coastY(PIER.x + 650) - 70, r: 220, wx: PIER.x + 650, wy: coastY(PIER.x + 650) + 220 } };
  // 🎤 la grande scène de concert, sur la plage entre l'héliport et la grande roue (la foule danse sur le sable devant)
  const STAGE = { x: PIER.x - 3200, y: coastY(PIER.x - 3200) - 230, cy: coastY(PIER.x - 3200) - 560, r: 780 };
  // 💒 la chapelle des mariages, sur la plage à l'ouest de la scène
  const CHAPEL = { x: PIER.x - 4750, y: coastY(PIER.x - 4750) - 470, r: 330 };
  const onRide = (x, y, m = 0) => Math.hypot(x - RIDES.heli.x, y - RIDES.heli.y) < RIDES.heli.r + m || Math.hypot(x - RIDES.jet.x, y - RIDES.jet.y) < RIDES.jet.r + m || Math.hypot(x - STAGE.x, y - STAGE.cy) < STAGE.r + m || Math.hypot(x - CHAPEL.x, y - CHAPEL.y) < CHAPEL.r + m;
  const onDeck = (x, y) => (Math.abs(x - PIER.x) < PIER.w / 2 && y > PIER.y0 && y < PIER.y1) || (Math.hypot(x - PIER.x, y - PIER.y1 + 80) < 260) || DOCKS.some(d => Math.abs(x - d.x) < d.w / 2 && y > d.y0 && y < d.y1);
  const onBridge = (x, y) => BRIDGES.some(b => { const dx = x - b.x, dy = y - b.y, u = dx * Math.cos(b.ang) + dy * Math.sin(b.ang), v = -dx * Math.sin(b.ang) + dy * Math.cos(b.ang); return Math.abs(u) < b.len / 2 + 40 && Math.abs(v) < b.w / 2; });
  // l'eau : la mer (un peu après la plage), la rivière, le lac
  const inSea = (x, y) => y > coastY(x) + 40;
  const inWater = (x, y) => inSea(x, y) || riverD(x, y) < RIVER.w / 2 || ((x - LAKE.x) / LAKE.rx) ** 2 + ((y - LAKE.y) / LAKE.ry) ** 2 < 1;
  // où l'on peut marcher (la même règle pour le serveur) : dans la ville, pas dans l'eau (sauf sur les ponts et les jetées)
  const walk = (x, y) => x > 60 && x < W - 60 && y > 60 && y < H - 60 && (!inWater(x, y) || onBridge(x, y) || onDeck(x, y));
  // les quartiers
  function district(x, y) {
    const [u, v] = toL(x, y); const c0 = coastY(x); x /= K; y /= K; const cy = c0 / K;
    if (y > cy - 1000) return 'beach';
    if (u > -3450 && u < 3450 && v > -2250 && v < 1650) return 'downtown';
    if (((x - LAKE.x / K) / (LAKE.rx / K + 700)) ** 2 + ((y - LAKE.y / K) / (LAKE.ry / K + 450)) ** 2 < 1) return 'park';
    if (x > 18560 || (y < 2350 + (x < 6000 ? 300 : 0) && x < 12000) || (x > 12000 && y < 1900 + (x - 12000) * .25)) return 'hills';
    if (x > 13300) return y > cy - 2300 ? 'marina' : 'commercial';
    if (y > cy - 2300) return 'seaside';
    return 'residential';
  }

  // ---------- 📍 les lieux : chacun a son bâtiment, posé au bord d'une route ----------
  // [clé, route, position (0 → 1), côté (+1 / -1), largeur, profondeur, étages, style]
  const R = n => ROADS.find(r => r.name === n);
  const SPOTS = [
    ['general', null], // ✨ sur la grande place (à part)
    ['complex', 'Avenue du Paradis', .66, 1, 520, 420, 9, 'complex'],
    ['membres', 'Avenue du Paradis (est)', .34, -1, 300, 260, 6, 'luxe'],
    ['cinema', 'Avenue des Palmiers', .3, 1, 340, 300, 4, 'cinema'],
    ['tv', 'Avenue des Palmiers', .553, -1, 260, 240, 12, 'verre'],
    ['musique', 'Avenue des Palmiers', .1, -1, 280, 240, 4, 'club'],
    ['karaoke', 'Avenue des Palmiers', .7, 1, 260, 240, 3, 'club'],
    ['thevoice', 'Avenue des Palmiers', .9, -1, 300, 260, 5, 'club'],
    ['18-25', 'Avenue du Parc', .3, 1, 260, 240, 7, 'moderne'],
    ['25-40', 'Avenue du Parc', .7, 1, 260, 240, 8, 'moderne'],
    ['40-plus', 'Avenue du Parc', .9, 1, 260, 240, 6, 'pierre'],
    ['gaming', 'Rue de la Paix', .167, 1, 260, 240, 5, 'moderne'],
    ['arcade', 'Rue de la Paix', .5, -1, 280, 240, 3, 'club'],
    ['cafe', 'Rue des Artistes', .5, 1, 240, 220, 3, 'pierre'],
    ['suggestions', 'Rue des Artistes', .167, -1, 240, 220, 4, 'pierre'],
    ['blindtest', 'Avenue de la Plage', .1, -1, 260, 240, 3, 'club'],
    ['sommet', 'Avenue de la Plage', .3, -1, 260, 240, 10, 'verre'],
    ['paroles', 'Avenue de la Plage', .7, 1, 260, 240, 3, 'club'],
    ['motdor', 'Avenue de la Plage', .9, -1, 260, 240, 4, 'luxe'],
    ['douane', 'Boulevard du Paradis (sud)', .12, 1, 260, 220, 2, 'officiel'],
    ['fierte', 'Ocean Drive', .505, -1, 0, 0, 0, 'arche'], // 🏳️‍🌈 la grande arche arc-en-ciel sur la promenade
    ['pool', 'Ocean Drive', .58, 1, 460, 360, 4, 'aqua'],
    ['roue', null], // 🎡 au bout de la jetée
    ['campfire', 'Ocean Drive', .36, 1, 0, 0, 0, 'plage'], // 🔥 sur le sable
    ['fortune', 'Ocean Drive', .44, -1, 200, 180, 2, 'deco'],
    ['patchnote', null], // 📝 le phare du cap
    ['rencontres', 'Promenade du Lac', .5, -1, 260, 220, 2, 'jardin'],
    ['amitie', 'Rue des Lilas', .2, 1, 260, 220, 2, 'maison'],
    ['houses', 'Rue des Lilas', .45, -1, 300, 240, 2, 'maison'],
    ['garage', 'Avenue du Commerce', .42, -1, 520, 380, 2, 'garage'],
    ['dealer', 'Avenue du Commerce', .58, 1, 640, 420, 2, 'showroom'],
    ['station', 'Avenue du Commerce', .74, -1, 420, 300, 1, 'station'],
    ['carwash', 'Avenue du Commerce', .86, 1, 360, 260, 1, 'carwash'],
    ['mall', 'Avenue des Affaires', .5, 1, 760, 520, 3, 'mall'],
    ['hyper', 'Avenue des Affaires', .72, -1, 700, 480, 2, 'hyper'],
  ];
  const PLACES = [];
  function lot(r, s, side, w, d, gap = 40) {
    const p = at(r, s), off = r.w / 2 + SW + gap;
    const door = [p.x + p.nx * side * (r.w / 2 + SW - 6), p.y + p.ny * side * (r.w / 2 + SW - 6)];
    const c = [p.x + p.nx * side * (off + d / 2), p.y + p.ny * side * (off + d / 2)];
    return { door, b: { x: c[0], y: c[1], w, d, ang: p.ang + (side < 0 ? Math.PI : 0) }, p }; // le bâtiment regarde la route
  }
  for (const [k, rn, t, side, w, d, floors, style] of SPOTS) {
    let P;
    if (k === 'general') { const [x, y] = toW(0, 300 - PLAZA.r - 95); P = { key: k, x: PLAZA.x, y: PLAZA.y + 262, b: null, style: 'fontaine', ang: 0 }; P.statue = { x: PLAZA.x, y: PLAZA.y }; void x; void y; }
    else if (k === 'roue') P = { key: k, x: PIER.x, y: PIER.y1 - 520, b: null, style: 'roue', ang: -Math.PI / 2 };
    else if (k === 'patchnote') { const x = 900 * K, y = coastY(900 * K) - 260; P = { key: k, x: x + 160, y, b: { x, y: y - 40, w: 150, d: 150, ang: 0 }, style: 'phare', floors: 0 }; }
    else {
      const r = R(rn); if (!r) continue; const L = lot(r, r.len * t, side, w, d, style === 'station' ? 380 : 40); // ⛽ la station est en retrait : sa piste avec les pompes est devant
      if (!w) { const p = at(r, r.len * t), off = style === 'plage' ? r.w / 2 + 520 : 0; P = { key: k, x: p.x + p.nx * side * off, y: p.y + p.ny * side * off, b: null, style, ang: p.ang }; }
      else P = { key: k, x: L.door[0], y: L.door[1], b: { ...L.b, floors, style }, style, ang: L.b.ang };
      if (style === 'station') { const fx = Math.sin(L.b.ang), fy = -Math.cos(L.b.ang); P.x = L.b.x + fx * (d / 2 + 30); P.y = L.b.y + fy * (d / 2 + 30); P.pad = { x: L.b.x + fx * (d / 2 + 190), y: L.b.y + fy * (d / 2 + 190), ang: L.b.ang, w: w + 220, d: 360 }; }
    }
    PLACES.push(P);
  }
  const placeOf = k => PLACES.find(p => p.key === k);
  // ⛽ la piste de la station (rien ne pousse dessus : ni arbre, ni lampadaire, ni voiture garée)
  const PAD = PLACES.find(p => p.pad)?.pad || null;
  const onPad = (x, y, m = 0) => { if (!PAD) return false; const dx = x - PAD.x, dy = y - PAD.y, c = Math.cos(PAD.ang), s = Math.sin(PAD.ang), u = dx * c + dy * s, v = -dx * s + dy * c; return Math.abs(u) < PAD.w / 2 + m && Math.abs(v) < PAD.d / 2 + m; };

  // ---------- 🌴 les palmiers et les arbres, les lampadaires (rangés le long des routes) ----------
  const deco = { trees: [], lamps: [], benches: [], umbrellas: [], boats: [] };
  // ---------- 🏙️ tous les bâtiments (seulement quand on en a besoin : le jeu, pas le serveur) ----------
  let BUILT = null;
  function build() {
    if (BUILT) return BUILT;
    const rnd = rng(20261129), B = [], shops = [];
    // le bâtiment ne touche ni les routes, ni l'eau, ni un autre bâtiment
    const corners = b => { const c = Math.cos(b.ang), s = Math.sin(b.ang), o = []; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0], [0, 0], [-.5, -1], [.5, -1], [-.5, 1], [.5, 1]]) o.push([b.x + c * u * b.w / 2 - s * v * b.d / 2, b.y + s * u * b.w / 2 + c * v * b.d / 2]); return o; };
    const bgrid = new Map(), BC = 600;
    const addB = b => { b.r = hyp(b.w, b.d) / 2; B.push(b); const R0 = b.r + 450; // (rangé dans toutes les cases qu'il touche, même s'il est très grand : sinon les voisins ne le voient pas et s'enfoncent dedans)
      for (let a = Math.floor((b.x - R0) / BC); a <= Math.floor((b.x + R0) / BC); a++) for (let c = Math.floor((b.y - R0) / BC); c <= Math.floor((b.y + R0) / BC); c++) { const k = key(a, c); if (!bgrid.has(k)) bgrid.set(k, []); bgrid.get(k).push(b); } };
    const sat = (A, Bb) => { // les deux rectangles se touchent-ils ?
      const ax = [[Math.cos(A.ang), Math.sin(A.ang)], [-Math.sin(A.ang), Math.cos(A.ang)], [Math.cos(Bb.ang), Math.sin(Bb.ang)], [-Math.sin(Bb.ang), Math.cos(Bb.ang)]];
      const ca = corners(A).slice(0, 4), cb = corners(Bb).slice(0, 4);
      for (const [x, y] of ax) { const pa = ca.map(p => p[0] * x + p[1] * y), pb = cb.map(p => p[0] * x + p[1] * y); const m = (A.type === 'house' || A.type === 'villa' || Bb.type === 'house' || Bb.type === 'villa') ? 70 : 14; if (Math.max(...pa) + m < Math.min(...pb) || Math.max(...pb) + m < Math.min(...pa)) return false; }
      return true;
    };
    const free = (b, margin = SW + 8) => {
      if (!b.r) b.r = hyp(b.w, b.d) / 2; // (sans son rayon, le test des voisins était sauté et les bâtiments s'enfonçaient les uns dans les autres)
      for (const [x, y] of corners(b)) { if (x < 100 || x > W - 100 || y < 100 || y > H - 100) return false; if (inWater(x, y) || riverD(x, y) < RIVER.w / 2 + 80) return false; const n = roadNear(x, y); if (n && n.e < margin) return false; }
      if (hyp(b.x - PLAZA.x, b.y - PLAZA.y) < PLAZA.r + 260 + b.r) return false;
      if (PAD && b.style !== 'station') { if (corners(b).some(([x, y]) => onPad(x, y, 30)) || onPad(b.x, b.y, 30)) return false; const c = Math.cos(PAD.ang), sn = Math.sin(PAD.ang), cb = Math.cos(b.ang), sb = Math.sin(b.ang);
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0], [0, 0]]) { const x = PAD.x + c * u * PAD.w / 2 - sn * v * PAD.d / 2, y = PAD.y + sn * u * PAD.w / 2 + c * v * PAD.d / 2, dx = x - b.x, dy = y - b.y; if (Math.abs(dx * cb + dy * sb) < b.w / 2 + 30 && Math.abs(-dx * sb + dy * cb) < b.d / 2 + 30) return false; } } // ⛽ pas sur la piste de la station
      if (((b.x - LAKE.x) / (LAKE.rx + 200 + b.r)) ** 2 + ((b.y - LAKE.y) / (LAKE.ry + 200 + b.r)) ** 2 < 1) return false;
      const list = bgrid.get(key(Math.floor(b.x / BC), Math.floor(b.y / BC))) || [];
      for (const o of list) if (hyp(o.x - b.x, o.y - b.y) < o.r + b.r + 20 && sat(o, b)) return false;
      for (const p of PLACES) if (!p.b && hyp(p.x - b.x, p.y - b.y) < b.r + (p.style === 'plage' ? 300 : p.style === 'arche' ? 120 : 200)) return false;
      return true;
    };
    // d'abord les bâtiments des lieux
    for (const p of PLACES) if (p.b) { const b = { ...p.b, type: 'place', place: p.key, floors: p.b.floors ?? 3 }; addB(b); p.b = b; }
    // puis les boutiques : au rez-de-chaussée, le long des rues commerçantes du centre et du front de mer
    const SHOP_ROADS = ['Avenue du Paradis', 'Avenue des Palmiers', 'Avenue de la Plage', 'Rue de la Paix', 'Rue des Artistes', 'Ocean Drive', 'Boulevard du Paradis (sud)', 'Rue Royale', 'Rue du Commerce', 'Avenue du Parc'];
    let sk = 0;
    for (const rn of SHOP_ROADS) for (const r of ROADS.filter(x => x.name === rn)) for (const side of [1, -1]) for (let s = 300; s < r.len - 300; s += 360 + rnd() * 200) {
      const dist = district(at(r, s).x, at(r, s).y); if (!['downtown', 'beach', 'seaside'].includes(dist)) continue;
      if (rn === 'Ocean Drive' && side > 0) continue; // côté plage : pas de boutiques
      const L = lot(r, s, side, 280, 250, 34), b = { ...L.b, type: 'shop', k: sk % 18, floors: 2 + Math.floor(rnd() * 4), style: dist === 'downtown' ? 'ville' : 'deco' };
      if (!free(b)) continue;
      if (JUNCTIONS.some(J => hyp(J.x - L.door[0], J.y - L.door[1]) < J.r + 90)) continue;
      addB(b); shops.push({ x: L.door[0], y: L.door[1], k: sk % 18, ang: b.ang, b, h: (b.floors - 2) / 4 }); sk++;
    }
    // ensuite les immeubles, les maisons, les villas, selon le quartier
    const T = {
      downtown: () => ({ w: 300 + rnd() * 260, d: 300 + rnd() * 200, gap: 30, floors: 0, type: 'tower' }),
      beach: () => ({ w: 280 + rnd() * 160, d: 200 + rnd() * 100, gap: 40, floors: 3 + Math.floor(rnd() * 5), type: 'deco' }),
      seaside: () => ({ w: 260 + rnd() * 120, d: 200 + rnd() * 90, gap: 60, floors: 2 + Math.floor(rnd() * 4), type: rnd() < .5 ? 'deco' : 'flat' }),
      residential: () => ({ w: 200 + rnd() * 70, d: 170 + rnd() * 60, gap: 80 + rnd() * 40, floors: 1 + (rnd() < .45 ? 1 : 0), type: 'house' }),
      hills: () => ({ w: 300 + rnd() * 100, d: 240 + rnd() * 80, gap: 130, floors: 2, type: 'villa' }),
      commercial: () => ({ w: 420 + rnd() * 260, d: 300 + rnd() * 120, gap: 140, floors: 1 + Math.floor(rnd() * 3), type: 'box' }),
      marina: () => ({ w: 260 + rnd() * 140, d: 200 + rnd() * 100, gap: 60, floors: 2 + Math.floor(rnd() * 3), type: 'deco' }),
    };
    for (const r of ROADS) { if (r.kind === 'hwy' || r.kind === 'ring') continue;
      for (const side of [1, -1]) for (let s = 120; s < r.len - 120;) {
        const p = at(r, s), dist = district(p.x, p.y), mk = T[dist]; if (!mk || (r.name === 'Ocean Drive' && side > 0)) { s += 200; continue; }
        const o = mk(); const L = lot(r, s + o.w / 2, side, o.w, o.d, o.gap);
        const b = { ...L.b, type: o.type, floors: o.floors, style: '' };
        if (o.type === 'tower') { const [u, v] = toL(b.x, b.y), c = Math.max(0, 1 - hyp(u, v - 300) / 3800); b.floors = Math.round(5 + c * c * 34 + rnd() * 8); b.style = b.floors > 18 ? 'verre' : ['pierre', 'brique', 'beton', 'pierre2'][Math.floor(rnd() * 4)]; }
        if (free(b)) { addB(b); if (o.type === 'house' || o.type === 'villa') b.pool = rnd() < (o.type === 'villa' ? .8 : .25); s += o.w + 26 + rnd() * 50; } else s += 70;
      }
    }
    // tout le monde a au moins une boutique de chaque sorte
    for (let k = 0; k < 18 && k < shops.length; k++) if (!shops.some(o => o.k === k)) { shops[k].k = k; shops[k].b.k = k; }
    // 🌴 les palmiers : sur le terre-plein des boulevards, le long de la plage ; 🌳 des arbres ailleurs
    const trees = [], lamps = [];
    // rien ne doit tomber sur une route (ni sur son trottoir) : on vérifie toutes les routes, sauf celle qu'on longe
    const offRoads = (x, y, m, skip) => { for (const r of ROADS) { if (r === skip) continue; for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1]; if (segDist(x, y, a[0], a[1], b[0], b[1])[0] - r.w / 2 < m) return false; } } return true; };
    const treeFree = (x, y, m = 30) => !onPad(x, y, 40) && !inWater(x, y) && !B.some(b => hyp(b.x - x, b.y - y) < b.r + m) && !JUNCTIONS.some(J => hyp(J.x - x, J.y - y) < J.r + 40);
    for (const r of ROADS) {
      if (r.kind === 'blvd') for (let s = 100; s < r.len; s += 230) { const p = at(r, s); if (treeFree(p.x, p.y, -9999) && !JUNCTIONS.some(J => hyp(J.x - p.x, J.y - p.y) < J.r + 90) && !onBridge(p.x, p.y) && offRoads(p.x, p.y, SW + 30, r)) trees.push({ x: p.x, y: p.y, s: .9 + rnd() * .3, kind: 'palm' }); }
      const stepL = r.kind === 'hwy' ? 900 : 760;
      for (let s = 80; s < r.len; s += stepL) for (const side of [1, -1]) { const p = at(r, s + (side > 0 ? 0 : stepL / 2)), o = r.w / 2 + 14; const x = p.x + p.nx * side * o, y = p.y + p.ny * side * o; if (walk(x, y) && !onPad(x, y, 30) && !JUNCTIONS.some(J => hyp(J.x - x, J.y - y) < J.r + 60) && !onBridge(x, y) && offRoads(x, y, SW + 10, r)) lamps.push({ x, y, ang: p.ang + (side > 0 ? -Math.PI / 2 : Math.PI / 2) }); }
      if (r.kind !== 'hwy') for (let s = 200; s < r.len; s += 300) for (const side of [1, -1]) { const p = at(r, s), o = r.w / 2 + SW + 26, x = p.x + p.nx * side * o, y = p.y + p.ny * side * o, dd = district(x, y); if (dd === 'commercial') continue; if (rnd() < .35 && treeFree(x, y) && walk(x, y) && offRoads(x, y, SW + 20)) trees.push({ x, y, s: .7 + rnd() * .35, kind: dd === 'beach' || dd === 'seaside' || dd === 'marina' ? 'palm' : 'tree' }); }
    }
    // la plage : des palmiers, des parasols, des transats, des postes de maître-nageur
    const umbrellas = [], towers = [];
    for (let x = 600; x < W - 300; x += 170) { const cy = coastY(x); if (x > 14900 * K && x < 17500 * K) continue; for (let k = 0; k < 2; k++) { const y = cy - 120 - rnd() * 560; if (rnd() < .3 && !onDeck(x, y)) (rnd() < .45 ? onRide(x, cy - 700, 60) || trees.push({ x: x + rnd() * 60, y: cy - 650 - rnd() * 140, s: .9 + rnd() * .4, kind: 'palm' }) : onRide(x + 40, y, 80) || umbrellas.push({ x: x + rnd() * 80, y, c: Math.floor(rnd() * 6), a: rnd() * 6.28 })); } }
    for (let x = 2000; x < W - 600; x += 3000) if (!(x > 14600 * K && x < 17600 * K)) towers.push({ x, y: coastY(x) - 300 });
    // 🌳 le parc du lac et les collines : beaucoup d'arbres
    for (let i = 0; i < 4000; i++) { const x = rnd() * W, y = rnd() * H, d = district(x, y); if (!(d === 'park' || d === 'hills' || (d === 'residential' && rnd() < .25))) continue; if (d === 'hills' && rnd() < .3) continue; const n = roadNear(x, y); if (n && n.e < 60) continue; if (treeFree(x, y, 40) && walk(x, y) && offRoads(x, y, SW + 30)) trees.push({ x, y, s: .75 + rnd() * .5, kind: 'tree' }); }
    // ⛵ les bateaux de la marina
    const boats = []; DOCKS.forEach((d, k) => { for (let j = 0; j < 4; j++) for (const sd of [-1, 1]) if (rnd() < .8) boats.push({ x: d.x + sd * 120, y: d.y0 + 150 + j * 140, a: sd > 0 ? 0 : Math.PI, kind: Math.floor(rnd() * 3), s: .8 + rnd() * .5 }); });
    for (let i = 0; i < 6; i++) boats.push({ x: (2000 + i * 2600) * K + rnd() * 800, y: coastY((2000 + i * 2600) * K) + 1100 + rnd() * 1100, a: rnd() * 6.28, kind: 3, s: 1.4 });
    // 🅿️ des voitures garées le long des rues des quartiers
    const parked = [];
    for (const r of ROADS) { if (r.kind !== 'street') continue; for (let s = 150; s < r.len - 150; s += 220 + rnd() * 300) { if (rnd() < .45) continue; const side = rnd() < .5 ? 1 : -1, p = at(r, s), o = r.w / 2 - 18, x = p.x + p.nx * side * o, y = p.y + p.ny * side * o; if (JUNCTIONS.some(J => hyp(J.x - x, J.y - y) < J.r + 120) || onBridge(x, y) || inWater(x, y) || onPad(x, y, 60) || !offRoads(x, y, 60, r)) continue; if (PLACES.some(P => hyp(P.x - x, P.y - y) < 160) || shops.some(o2 => hyp(o2.x - x, o2.y - y) < 120)) continue; parked.push({ x, y, ang: p.ang + (side < 0 ? Math.PI : 0), c: Math.floor(rnd() * 10) }); } }
    // 🥤 les distributeurs de snacks (ouverts jour et nuit) : sur les trottoirs, sur la plage, à la station, sur la grande place
    const vending = [], vfree = (x, y) => walk(x, y) && !onPad(x, y, 40) && offRoads(x, y, 12) && !inWater(x, y) && !B.some(b => hyp(b.x - x, b.y - y) < b.r + 25) && !JUNCTIONS.some(J => hyp(J.x - x, J.y - y) < J.r + 60) && !vending.some(v => hyp(v.x - x, v.y - y) < 1400) && !shops.some(o => hyp(o.x - x, o.y - y) < 120) && !PLACES.some(P => hyp(P.x - x, P.y - y) < 140);
    for (const r of ROADS) { if (r.kind === 'hwy' || r.kind === 'ring') continue; for (let s = 400; s < r.len - 400; s += 700) for (const side of [1, -1]) { const p = at(r, s), o = r.w / 2 + SW - 14, x = p.x + p.nx * side * o, y = p.y + p.ny * side * o; if (vfree(x, y)) vending.push({ x, y, ang: p.ang + (side < 0 ? Math.PI : 0) }); } }
    for (let x = 2500; x < W - 1500; x += 2600) { const y = coastY(x) - 520; if (vfree(x, y) && !(x > 14600 * K && x < 17600 * K)) vending.push({ x, y, ang: 0 }); }
    BUILT = { buildings: B, shops, trees, lamps, umbrellas, towers, boats, parked, corners, vending };
    return BUILT;
  }
  // ---------- 🏁 la course : un tour du centre-ville par les avenues ----------
  const CHECKPOINTS = (() => { const pts = [toW(-3300, -900), toW(-700, -900), toW(2000, -900), toW(3300, -900), toW(3300, 1500), toW(700, 1500), toW(-2000, 1500), toW(-3300, 1500)]; return pts.map(p => [Math.round(p[0]), Math.round(p[1])]); })();
  const spawn = (rand = Math.random) => { const a = Math.PI / 2 + (rand() - .5) * 1.2, r = 245 + rand() * 50; return [PLAZA.x + Math.cos(a) * r, PLAZA.y + Math.sin(a) * r]; }; // sur la grande place, devant la fontaine
  // la zone d'un point, en mots (pour les indices de la chasse au trésor)
  const zoneName = (x, y) => ({ downtown: 'au centre-ville', beach: 'près de la plage', seaside: 'près du front de mer', residential: 'dans les quartiers résidentiels', hills: 'sur les collines', commercial: 'dans la zone commerciale', marina: 'vers la marina', park: 'dans le parc du lac' }[district(x, y)] || 'en ville') + (x < W / 3 ? ' (à l\'ouest)' : x > W * 2 / 3 ? ' (à l\'est)' : '');
  // 🕘 les horaires des commerces : ouverts de 9 h à 20 h (heure de Paris), fermés la nuit (l'hôpital et l'hôtel restent ouverts)
  const OPEN_H = 9, CLOSE_H = 20, ALWAYS = ['Hôpital', 'Hôtel', 'Distributeur'];
  function parisHour() { let h; try { const f = typeof localStorage !== 'undefined' && localStorage.getItem('lc_hour'); if (f) return +f; } catch (e) {} const [a, b] = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':').map(Number); h = a + b / 60; return h; }
  // 👑 le créateur du site : pour lui, les commerces sont toujours ouverts (le serveur dit qui c'est)
  let ownerId = () => (typeof state !== 'undefined' && state.me?.devOwner ? state.me.id : 0);
  const setOwner = f => { ownerId = f; };
  const shopsOpen = (name = '', uid) => { if (ALWAYS.includes(name)) return true; if (uid == null && typeof state !== 'undefined') uid = state.me?.id; if (uid && uid === ownerId()) return true; return parisHour() >= OPEN_H && parisHour() < CLOSE_H; };
  const closedMsg = () => `🔒 C'est fermé ! Les commerces ouvrent à ${OPEN_H} h et ferment à ${CLOSE_H} h. Reviens demain matin 🌅`;
  const xmasTree = () => ({ x: PLAZA.x, y: PLAZA.y }); // 🎄 le grand sapin de Noël : au milieu de la fontaine de la place (gelée)
  const xmasMarket = () => ({ x: PLAZA.x - 750, y: PLAZA.y + 2700 }); // 🎪 le marché de Noël : un grand espace libre près de la mer, loin des routes
  const CityMap = { RIDES, STAGE, CHAPEL, onRide, xmasTree, xmasMarket, PAD, onPad, shopsOpen, setOwner, closedMsg, parisHour, OPEN_H, CLOSE_H, W, H, SW, coastY, RIVER, LAKE, PLAZA, PIER, DOCKS, ROADS, JUNCTIONS, BRIDGES, PLACES, placeOf, at, roadNear, inWater, inSea, onBridge, onDeck, walk, district, build, spawn, toW, toL, CHECKPOINTS, zoneName, smooth };
  if (typeof module !== 'undefined' && module.exports) module.exports = CityMap; else root.CityMap = CityMap;
})(typeof window !== 'undefined' ? window : globalThis);
