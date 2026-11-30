// The Paradise — 🏠 les maisons en 3D
// La maison de chaque membre (son plan « Construire », ses sols, ses murs, ses meubles, ses étages) est dessinée en vraie 3D,
// avec les vrais personnages 3D de la Ville. La logique reste celle de la maison (island.js) : on se déplace, on s'assoit,
// on dort, on regarde la télé exactement pareil ; la 3D ne fait que dessiner. Ranger ses meubles et « Construire » se font
// sur le plan vu du dessus (plus précis pour placer les choses au centimètre).
// Unités : 1 unité = 1 px du plan de la maison = 1 cm.
const House3D = (() => {
  let K = null, THREE = null, R = null, canvas = null, scene = null, camera = null, loading = null, failed = false, H = null;
  let built = '', world = null, walls = [], wallMesh = null, glassMesh = null, hotSprites = [], tvScreen = null, lamps = [];
  const people = new Map(), mats = new Map(), texCache = new Map(), spots = new Map();
  let hemi = null, sun = null, camPos = null, camAt = null, ray = null, ptr = null, lastTex = 0;
  const HK = 160 / 43; // les personnages de la Ville font 43 unités : ici ils font 1,60 m (à l'échelle des meubles)
  const isOn = () => !!(R && H && window.Island?.isOpen?.() && window.Island.kind() === 'house' && !H.editing() && canvas && !failed);

  // ---------- démarrage ----------
  async function init() {
    if (R || loading || failed) return loading;
    loading = (async () => {
      try { K = await window.City3D.kit(); THREE = K.THREE; } catch (e) { failed = true; console.warn('maison 3D', e); return; }
      H = window.Island.house3d();
      const root = window.Island.root(); if (!root) { loading = null; return; }
      canvas = el('canvas', { class: 'isl-3dh hidden' }); root.insertBefore(canvas, root.querySelector('canvas').nextSibling);
      try { R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { failed = true; canvas.remove(); return; }
      R.setPixelRatio(Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1.5 : 1.75)); R.outputColorSpace = THREE.SRGBColorSpace;
      R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.08; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
      scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(48, 1, 10, 20000); camPos = new THREE.Vector3(900, 900, 1600); camAt = new THREE.Vector3(900, 80, 700);
      hemi = new THREE.HemisphereLight(0xfff4e6, 0x6b5a4a, 1.6); scene.add(hemi);
      sun = new THREE.DirectionalLight(0xfff0dd, 1.6); sun.position.set(500, 1400, 1500); sun.target.position.set(900, 0, 650); sun.castShadow = true;
      Object.assign(sun.shadow.camera, { left: -1100, right: 1100, top: 800, bottom: -800, near: 100, far: 4000 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; scene.add(sun, sun.target);
      ray = new THREE.Raycaster(); ptr = new THREE.Vector2();
      addEventListener('resize', fit);
      // toucher : un endroit, un meuble, une action
      let down = null;
      canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
      canvas.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) return (down = null); down = null; tap(e); });
    })();
    return loading;
  }
  function fit() { if (!R || !canvas) return; const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; R.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  function tap(e) {
    const r = canvas.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ptr, camera);
    const hs = ray.intersectObjects(hotSprites, false)[0]; if (hs) return H.tap(hs.object.userData.x, hs.object.userData.y);
    const hit = ray.intersectObjects(world ? [world] : [], true).find(h => h.object.userData.furn || h.object.userData.floor);
    if (hit?.object.userData.furn) { const f = hit.object.userData.furn; return H.tap(f.x, f.y); }
    // sinon : le point du sol visé
    const t = -ray.ray.origin.y / ray.ray.direction.y; if (!(t > 0)) return;
    const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t); H.tap(p.x, p.z);
  }

  // ---------- matériaux ----------
  const M = (col, o = {}) => { const k = col + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: col, roughness: .75, metalness: 0, ...o })); return mats.get(k); };
  const canvasTex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } return t; };
  const shade = (h, k) => { const c = new THREE.Color(h); c.multiplyScalar(k); return '#' + c.getHexString(); };

  // ---------- 🧱 le sol, les murs, les fenêtres ----------
  const DEFAULT_ROOMS = [[0, 200, 900, 650, 'p'], [900, 200, 1800, 650, 'c'], [0, 650, 900, 1100, 'p'], [900, 650, 1800, 1100, 'n']];
  function floorCanvas(plan, th) {
    const c = document.createElement('canvas'); c.width = 1800 / 2; c.height = 900 / 2; const g = c.getContext('2d'); g.scale(.5, .5); g.translate(0, -200);
    const T = H.TILES, cell = (k, x, y, w, h, r, cc) => {
      const col = k === 'm' ? shade(th.accent, .75) : T[k]?.[2] || th.floor || '#c99566'; g.fillStyle = col; g.fillRect(x, y, w, h);
      if (k === 'p' || k === 'd') { g.fillStyle = 'rgba(60,30,8,.16)'; for (let yy = y; yy < y + h; yy += 17) g.fillRect(x, yy + 15, w, 2); for (let yy = y, i = 0; yy < y + h; yy += 17, i++) for (let xx = x + ((i % 3) * 37) % 90; xx < x + w; xx += 90) g.fillRect(xx, yy, 2, 17); }
      else if (k === 'c') { for (let yy = y; yy < y + h; yy += 50) for (let xx = x; xx < x + w; xx += 50) { g.fillStyle = ((xx + yy) / 50) % 2 ? '#e6f4fb' : '#cfe7f3'; g.fillRect(xx, yy, 50, 50); g.strokeStyle = 'rgba(255,255,255,.85)'; g.strokeRect(xx + .5, yy + .5, 49, 49); } }
      else if (k === 'n') { for (let yy = y; yy < y + h; yy += 50) for (let xx = x; xx < x + w; xx += 50) { g.fillStyle = ((xx + yy) / 50) % 2 ? '#f4f1ea' : '#2a2f3b'; g.fillRect(xx, yy, 50, 50); } }
      else if (k === 'b') { g.strokeStyle = 'rgba(150,150,160,.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y + ((cc || 0) * 7 % 40)); g.quadraticCurveTo(x + 25, y + 10 + ((r || 0) * 11 % 30), x + w, y + ((r || 0) * 5 % 45)); g.stroke(); }
      else if (k === 'h') { g.fillStyle = '#4e9c46'; for (let i = 0; i < 6; i++) g.fillRect(x + (i * 17 + (r || 0) * 7) % 46, y + (i * 11 + (cc || 0) * 13) % 44, 2, 6); }
      else if (k === 'k') { g.strokeStyle = 'rgba(0,0,0,.12)'; g.strokeRect(x + .5, y + .5, w - 1, h - 1); }
      else if (k === 'x') { g.fillStyle = '#0d0a16'; g.fillRect(x, y, w, h); }
    };
    if (plan) { const { BC, BR, BS } = H; for (let r = 0; r < BR; r++) for (let cc = 0; cc < BC; cc++) { let k = plan[r * BC + cc]; if ('#fgo'.includes(k)) k = 'p'; if (k === 'u' || k === 'v' || k === 'w') k = 'k'; cell(k, cc * BS, 200 + r * BS, BS, BS, r, cc); } }
    else for (const [x0, y0, x1, y1, k] of DEFAULT_ROOMS) cell(k, x0, y0, x1 - x0, y1 - y0);
    return c;
  }
  // les murs : une liste de blocs { x, z, w, d, k } (k : '#' plein, 'f' avec fenêtre, 'g' en verre)
  function wallList(plan) {
    const out = [], { BC, BR, BS } = H;
    if (plan) {
      for (let r = 0; r < BR; r++) { let c = 0; while (c < BC) { const k = plan[r * BC + c]; if (!'#fg'.includes(k)) { c++; continue; } let e = c; while (e + 1 < BC && plan[r * BC + e + 1] === k) e++; out.push({ x: (c + e + 1) / 2 * BS, z: 200 + r * BS + BS / 2, w: (e - c + 1) * BS, d: BS, k }); c = e + 1; } }
      // le tour de la maison
      out.push({ x: -10, z: 650, w: 20, d: 900, k: '#' }, { x: 1810, z: 650, w: 20, d: 900, k: '#' }, { x: 900, z: 1110, w: 1840, d: 20, k: '#', front: true });
    } else {
      const seg = (x0, z0, x1, z1, gaps, k = '#') => { const hz = Math.abs(z1 - z0) < 1, a = hz ? x0 : z0, b = hz ? x1 : z1; let s = a; for (const [g0, g1] of [...gaps, [b, b]]) { if (g0 > s) out.push(hz ? { x: (s + g0) / 2, z: z0, w: g0 - s, d: 20, k } : { x: x0, z: (s + g0) / 2, w: 20, d: g0 - s, k }); s = g1; } };
      seg(900, 215, 900, 1090, [[424, 536], [824, 936]]); seg(20, 650, 1780, 650, [[404, 516], [1284, 1396]]);
      seg(20, 215, 20, 1090, []); seg(1780, 215, 1780, 1090, []); seg(20, 1090, 1780, 1090, [[405, 545]]);
      for (const w of out) if (w.z > 1080) w.front = true;
    }
    return out;
  }
  function buildWalls(list, th, wc) {
    const n = list.length || 1, geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, .5, 0);
    wallMesh = new THREE.InstancedMesh(geo, M(wc, { roughness: .9 }), n); wallMesh.castShadow = wallMesh.receiveShadow = true;
    glassMesh = new THREE.InstancedMesh(geo, new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, roughness: .05, transmission: .6, transparent: true, opacity: .35, depthWrite: false }), n);
    walls = list.map(w => ({ ...w, low: null }));
    world.add(wallMesh, glassMesh);
    // les fenêtres des murs « avec fenêtre » : une vitre bleu ciel posée sur le mur
    for (const w of walls) if (w.k === 'f') { const pane = new THREE.Mesh(new THREE.BoxGeometry(Math.max(10, w.w - 16), 100, w.d + 2), new THREE.MeshStandardMaterial({ color: 0x8fd8ff, emissive: 0x2a6f9a, emissiveIntensity: .35, roughness: .1 })); pane.position.set(w.x, 145, w.z); w.pane = pane; world.add(pane); }
    cutaway(-1e9, true);
  }
  // 🔪 les murs devant moi (entre la caméra et moi) deviennent bas, comme dans les jeux de maison
  let lastCut = null;
  function cutaway(myZ, force) {
    const key = Math.round(myZ / 25); if (!force && key === lastCut) return; lastCut = key;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(); let a = 0, b = 0;
    for (const w of walls) {
      const low = w.front || w.z + w.d / 2 > myZ + 12, h = low ? 28 : 250;
      p.set(w.x, 0, w.z); s.set(w.w, h, w.d); m.compose(p, q, s);
      if (w.k === 'g') glassMesh.setMatrixAt(b++, m); else wallMesh.setMatrixAt(a++, m);
      if (w.pane) w.pane.visible = !low;
    }
    wallMesh.count = a; glassMesh.count = b; wallMesh.instanceMatrix.needsUpdate = true; glassMesh.instanceMatrix.needsUpdate = true;
  }
  function backWall(bw, night) {
    const g = new THREE.Group(), wall = new THREE.Mesh(new THREE.BoxGeometry(1840, 300, 20), M(bw, { roughness: .9 })); wall.position.set(900, 150, 190); wall.receiveShadow = true; g.add(wall);
    const sky = new THREE.Color('#8fd8ff').lerp(new THREE.Color('#1a3a8a'), night * .7);
    for (const wx of [380, 760, 1150, 1520]) { const fr = new THREE.Mesh(new THREE.BoxGeometry(152, 112, 6), M('#ffffff')); fr.position.set(wx, 170, 202); const gl = new THREE.Mesh(new THREE.PlaneGeometry(140, 100), new THREE.MeshBasicMaterial({ color: sky })); gl.position.set(wx, 170, 205.5); const bar = new THREE.Mesh(new THREE.BoxGeometry(6, 100, 2), M('#ffffff')); bar.position.set(wx, 170, 206); g.add(fr, gl, bar); }
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1840, 14, 4), M(shade(bw, .8))); plinth.position.set(900, 7, 201); g.add(plinth);
    return g;
  }

  // ---------- 🛋️ les meubles ----------
  // Les meubles les plus courants ont un vrai modèle 3D ; les autres (déco, néons, objets rares) gardent leur dessin,
  // posé debout dans la pièce comme une figurine en carton peint, avec un socle en volume.
  const SPEC = { sofa: [92, 88], armchair: [84, 92], bed: [205, 56], table: [92, 76], chair: [48, 92], kitchen: [64, 92], fridge: [70, 186], tv: [46, 0], rug: [0, 0], plant: [46, 0], lamp: [40, 0], shelf: [36, 186], bath: [86, 58], wardrobe: [62, 205], nightstand: [44, 56], toilet: [66, 0], sink: [48, 0], shower: [96, 0], desk: [120, 76], piano: [110, 120], fireplace: [50, 115], arcade: [70, 175], aquarium: [50, 130], jacuzzi: [150, 70], throne: [80, 150] };
  function box(g, w, h, d, col, x, y, z, o) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof col === 'string' ? M(col, o) : col); m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; }
  function cyl(g, r1, r2, h, col, x, y, z, seg = 14) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), typeof col === 'string' ? M(col) : col); m.position.set(x, y + h / 2, z); m.castShadow = true; g.add(m); return m; }
  const TVW = 164, TVH = 92, WOOD = '#9a6a42', WOOD2 = '#6b4423', WHITE = '#f4f2ee', STEEL = '#c9ced6';
  const glow = (c, i = 1) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, roughness: .4 });
  // une chaise (utilisée seule, à la table, au bureau)
  function chairAt(g, x, z, face, col = WOOD) { const c = new THREE.Group(); box(c, 44, 5, 44, col, 0, 44, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(c, 4, 44, 4, WOOD2, sx * 18, 0, sz * 18); box(c, 44, 44, 4, col, 0, 48, -20); c.position.set(x, 0, z); c.rotation.y = face; g.add(c); return c; }
  // la vapeur, l'eau, les flammes : de petits nuages qui montent
  function puffs(g, n, col, x, y, z, w, d, op = .5) { const L = []; for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(6, 8, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false })); m.visible = false; g.add(m); L.push({ m, k: i / n, x: x + (Math.random() - .5) * w, z: z + (Math.random() - .5) * d }); } return L; }
  // Chaque meuble utilisable sait où l'on s'y met (dans son repère : x à droite, y en haut, z vers l'avant) :
  //  seats : [x, y, z, sens] pour s'asseoir · beds : [x, y, z] (la tête) pour s'allonger · soak : dans le bain · stand : debout devant
  function model(t, d, A, f) {
    const g = new THREE.Group(), w = d.w, [dep, ht] = SPEC[t] || [], U = g.userData;
    switch (t) {
      case 'sofa': case 'armchair': { const W2 = w - 6, D = dep; box(g, W2, 20, D, WOOD2, 0, 4, 0); box(g, W2 - 8, 22, D - 18, A, 0, 22, 6, { roughness: .95 }); box(g, W2, 50, 20, A, 0, 30, -D / 2 + 10, { roughness: .95 }); for (const s of [-1, 1]) box(g, 20, 34, D, shade(A, .9), s * (W2 / 2 - 10), 22, 0, { roughness: .95 });
        const n = t === 'sofa' ? Math.max(2, Math.min(4, Math.round((W2 - 46) / 70))) : 1; U.seats = []; for (let i = 0; i < n; i++) { const x = -((W2 - 46) / 2) + (i + .5) * (W2 - 46) / n; box(g, (W2 - 46) / n - 6, 8, D - 30, shade(A, 1.12), x, 44, 6, { roughness: .95 }); U.seats.push([x, 52, 4, 0]); } break; }
      case 'throne': { box(g, 80, 50, 70, '#d4a24a', 0, 0, 0, { metalness: .8, roughness: .3 }); box(g, 66, 8, 58, '#b8333a', 0, 50, 4); box(g, 80, 110, 14, '#d4a24a', 0, 40, -30, { metalness: .8, roughness: .3 }); for (const s of [-1, 1]) box(g, 12, 30, 66, '#d4a24a', s * 36, 50, 0, { metalness: .8, roughness: .3 }); cyl(g, 10, 6, 20, '#ffd34d', 0, 150, -30); U.seats = [[0, 58, 4, 0]]; break; }
      case 'chair': { chairAt(g, 0, 0, 0); U.seats = [[0, 49, 0, 0]]; break; }
      case 'bed': { const L = dep, W2 = w - 10; box(g, W2, 28, L, WOOD, 0, 0, 0); box(g, W2, 100, 10, WOOD2, 0, 0, -L / 2 + 5); box(g, W2 - 10, 22, L - 16, WHITE, 0, 28, 2); box(g, W2 - 6, 6, L * .55, A, 0, 50, L * .2, { roughness: .95 }); for (const s of [-1, 1]) box(g, W2 / 2 - 22, 14, 38, '#ffffff', s * (W2 / 4), 50, -L / 2 + 34);
        U.beds = W2 > 150 ? [[-W2 / 4, 62, -L / 2 + 34], [W2 / 4, 62, -L / 2 + 34]] : [[0, 62, -L / 2 + 34]]; break; }
      case 'table': { const D = dep; box(g, w - 10, 5, D, WOOD, 0, ht - 5, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 6, ht - 5, 6, WOOD2, sx * (w / 2 - 14), 0, sz * (D / 2 - 10));
        // des chaises autour (on s'y assoit pour manger)
        U.seats = []; const n = Math.max(1, Math.min(3, Math.floor((w - 20) / 60))); for (let i = 0; i < n; i++) { const x = -((w - 20) / 2) + (i + .5) * (w - 20) / n; chairAt(g, x, D / 2 + 14, Math.PI); U.seats.push([x, 49, D / 2 + 14, Math.PI]); } break; }
      case 'desk': { const D = 72; box(g, w - 10, 5, D, '#3b3f48', 0, ht - 5, -20); for (const sx of [-1, 1]) box(g, 5, ht - 5, D - 10, '#2d2f35', sx * (w / 2 - 12), 0, -20); box(g, 60, 36, 4, '#16171b', 0, ht, -44); const scr = box(g, 54, 30, 1, glow('#5ab0ff', .6), 0, ht + 3, -41.5); box(g, 40, 2, 14, '#22252b', 0, ht, -14);
        chairAt(g, 0, 30, Math.PI, '#2d2f35'); U.seats = [[0, 49, 30, Math.PI]]; U.anim = (tt, on) => { scr.material.emissiveIntensity = on ? .9 + Math.sin(tt * 5) * .1 : .35; }; break; }
      case 'piano': { const W2 = Math.min(w, 150); box(g, W2, 120, 50, '#141418', 0, 0, -30, { roughness: .25, metalness: .2 }); box(g, W2, 6, 26, '#f4f4f0', 0, 72, 4); for (let i = 0; i < 14; i++) box(g, 3, 4, 14, '#111', -W2 / 2 + 8 + i * (W2 - 16) / 13, 78, -2); box(g, W2 + 4, 4, 54, '#141418', 0, 120, -30);
        const bench = new THREE.Group(); box(bench, 80, 6, 34, '#141418', 0, 44, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(bench, 4, 44, 4, '#141418', sx * 34, 0, sz * 13); bench.position.z = 48; g.add(bench); U.seats = [[0, 50, 48, Math.PI]]; break; }
      case 'kitchen': { const D = dep; box(g, w - 4, 86, D, WHITE, 0, 0, 0); box(g, w, 5, D + 4, '#2d2f35', 0, 86, 0); for (let i = 0; i < Math.floor(w / 55); i++) box(g, 2, 70, 1, '#d8d6d0', -w / 2 + (i + 1) * w / Math.floor(w / 55 + 1), 8, D / 2 + .5);
        const z1 = cyl(g, 10, 10, 1, '#111', -w / 4, 91, 0), z2 = cyl(g, 10, 10, 1, '#111', -w / 4 + 26, 91, 0); box(g, 46, 2, 30, STEEL, w / 4, 90, 0, { metalness: .8, roughness: .3 }); cyl(g, 9, 8, 12, '#3b3f48', -w / 4, 92, 0);
        const st = puffs(g, 8, '#ffffff', -w / 4, 104, 0, 16, 16, .45); z1.material = glow('#1a1a1a', 0); z2.material = glow('#1a1a1a', 0);
        U.stand = [0, D / 2 + 30, Math.PI]; U.anim = (tt, on) => { for (const z of [z1, z2]) { z.material.emissive.set(on ? '#ff3b1a' : '#000'); z.material.emissiveIntensity = on ? .9 : 0; } for (const q of st) { q.m.visible = on; if (on) { const k = (tt * .5 + q.k) % 1; q.m.position.set(q.x + Math.sin(tt + q.k * 9) * 4, 104 + k * 70, q.z); q.m.scale.setScalar(.6 + k * 1.6); q.m.material.opacity = .45 * (1 - k); } } }; break; }
      case 'fridge': { box(g, w - 4, ht, dep - 6, '#eef1f4', 0, 0, -3, { metalness: .2, roughness: .35 }); const inside = box(g, w - 14, ht - 20, 4, glow('#e9f6ff', .5), 0, 10, dep / 2 - 9); inside.visible = false;
        for (let i = 0; i < 4; i++) box(g, 12, 18, 12, ['#ff5f5f', '#ffd34d', '#5fbf5f', '#5fa8ff'][i], -20 + i * 14, ht * .35 + (i % 2) * 40, dep / 2 - 20);
        const door = new THREE.Group(); door.position.set(w / 2 - 2, 0, dep / 2 - 3); g.add(door); box(door, w - 4, ht, 6, '#f6f8fa', -(w - 4) / 2, 0, 3, { metalness: .2, roughness: .3 }); box(door, 3, 40, 4, STEEL, -(w - 4) + 12, ht * .6, 8, { metalness: .9, roughness: .2 });
        U.stand = [-w / 2 - 6, dep / 2 + 62, Math.PI * .85]; U.anim = (tt, on, dt) => { door.rotation.y += ((on ? 1.7 : 0) - door.rotation.y) * Math.min(1, dt * 5); inside.visible = door.rotation.y > .2; }; break; }
      case 'shelf': { box(g, w, ht, dep, WOOD2, 0, 0, -2); for (let i = 1; i < 5; i++) { box(g, w - 8, 3, dep - 4, WOOD, 0, i * ht / 5, 0); for (let k = 0; k < 7; k++) box(g, 7 + (k % 3) * 2, ht / 5 - 12, dep - 12, ['#c0392b', '#2980b9', '#27ae60', '#f1c40f', '#8e44ad', '#e67e22', '#ecf0f1'][(k + i) % 7], -w / 2 + 12 + k * (w - 24) / 7, i * ht / 5 + 3, 2); } U.stand = [0, dep / 2 + 34, Math.PI]; break; }
      case 'wardrobe': { box(g, w - 4, ht, dep, WOOD, 0, 0, 0); box(g, 2, ht - 20, 1, WOOD2, 0, 10, dep / 2 + .5); for (const s of [-1, 1]) box(g, 3, 24, 3, '#d4af37', s * 8, ht * .5, dep / 2 + 2, { metalness: .9, roughness: .3 }); U.stand = [0, dep / 2 + 34, Math.PI]; break; }
      case 'nightstand': { box(g, w - 6, ht, dep, WOOD, 0, 0, 0); box(g, w - 14, 2, 1, WOOD2, 0, ht * .5, dep / 2 + .5); cyl(g, 7, 9, 18, '#f4e4c1', 0, ht, 0); cyl(g, 14, 10, 16, '#fff6dc', 0, ht + 18, 0); break; }
      case 'tv': { const sw = TVW, sh = TVH; box(g, Math.min(w, 200), 48, dep, '#2a2d33', 0, 0, 0); box(g, sw + 12, sh + 12, 6, '#0c0d10', 0, 62, -6, { roughness: .3 });
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ color: 0x07080c })); scr.position.set(0, 62 + 6 + sh / 2, -2.9); g.add(scr); U.screen = scr;
        U.anim = tt => { const on = !!H.media?.()?.current; scr.material.color.set(on ? '#2a4a7a' : '#07080c'); }; break; }
      case 'rug': { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5, d.h), M(A, { roughness: 1 })); m.position.y = .8; m.receiveShadow = true; g.add(m); const b = new THREE.Mesh(new THREE.BoxGeometry(w - 30, 1.6, d.h - 30), M(shade(A, 1.25), { roughness: 1 })); b.position.y = 1; g.add(b); break; }
      case 'plant': { cyl(g, 16, 12, 30, '#c0703f', 0, 0, 0); for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(16 + (i % 3) * 3, 10, 8), M(['#2e8b57', '#3cab6a', '#27794b'][i % 3])); const a = i / 7 * 6.28; l.position.set(Math.cos(a) * 12, 48 + (i % 3) * 14, Math.sin(a) * 12); l.scale.y = 1.3; l.castShadow = true; g.add(l); } break; }
      case 'lamp': { cyl(g, 14, 16, 4, '#2d2f35', 0, 0, 0); cyl(g, 2, 2, 130, '#2d2f35', 0, 4, 0); const sh = cyl(g, 14, 24, 30, '#fff3d6', 0, 130, 0); sh.material = glow('#ffd590', .8); U.light = 150; break; }
      case 'bath': case 'jacuzzi': { const D = dep, round = t === 'jacuzzi'; if (round) { cyl(g, w / 2 - 6, w / 2 - 6, ht, WHITE, 0, 0, 0, 28); } else box(g, w - 10, ht, D, WHITE, 0, 0, 0, { roughness: .2 });
        const water = new THREE.Mesh(round ? new THREE.CylinderGeometry(w / 2 - 16, w / 2 - 16, 2, 28) : new THREE.BoxGeometry(w - 34, 2, D - 24), new THREE.MeshStandardMaterial({ color: 0x7fd3ff, roughness: .05, transparent: true, opacity: .8 })); water.position.y = ht - 8; g.add(water);
        if (!round) cyl(g, 3, 3, 26, STEEL, w / 2 - 22, ht, -D / 2 + 10);
        const bub = puffs(g, 12, '#ffffff', 0, ht - 6, 0, round ? w * .6 : w - 50, round ? w * .6 : D - 30, .7);
        U.soak = round ? [[-w / 5, ht - 46, 0, Math.PI / 2], [w / 5, ht - 46, 0, -Math.PI / 2]] : [[-w / 2 + 40, ht - 46, 0, Math.PI / 2]];
        U.anim = (tt, on) => { for (const q of bub) { q.m.visible = on || round; if (q.m.visible) { const k = (tt * .8 + q.k) % 1; q.m.position.set(q.x, ht - 6 + k * 8, q.z); q.m.scale.setScalar(.5 + k); q.m.material.opacity = .6 * (1 - k); } } }; break; }
      case 'toilet': { box(g, 40, 40, 20, WHITE, 0, 0, -24, { roughness: .2 }); box(g, 40, 70, 18, WHITE, 0, 0, -38, { roughness: .2 }); cyl(g, 19, 16, 42, WHITE, 0, 0, -4); box(g, 40, 3, 44, '#f8f8f8', 0, 42, -6); U.seats = [[0, 46, 0, 0]]; break; }
      case 'sink': { box(g, Math.min(w, 80), 84, 44, WOOD, 0, 0, 0); box(g, Math.min(w, 80), 8, 48, WHITE, 0, 84, 0, { roughness: .2 }); cyl(g, 2, 2, 22, STEEL, 0, 92, -16); box(g, 60, 70, 3, new THREE.MeshStandardMaterial({ color: 0xdff4ff, metalness: .9, roughness: .05 }), 0, 120, -22);
        const wt = puffs(g, 6, '#9fdcff', 0, 108, -8, 2, 2, .8); U.stand = [0, 54, Math.PI]; U.anim = (tt, on) => { for (const q of wt) { q.m.visible = on; if (on) { const k = (tt * 2 + q.k) % 1; q.m.position.set(q.x, 108 - k * 20, q.z + 4); q.m.scale.setScalar(.25); } } }; break; }
      case 'shower': { const W2 = Math.min(w, 100); box(g, W2, 6, 96, '#e9eef2', 0, 0, 0); for (const s of [-1, 1]) box(g, 2, 200, 96, new THREE.MeshPhysicalMaterial({ color: 0xdff4ff, transmission: .6, transparent: true, opacity: .3, roughness: .05 }), s * (W2 / 2 - 1), 6, 0); cyl(g, 2, 2, 200, STEEL, 0, 6, -44); cyl(g, 10, 10, 3, STEEL, 0, 190, -36);
        const drops = puffs(g, 40, '#8fd4ff', 0, 186, -20, 44, 40, .9); U.stand = [0, -6, 0]; U.anim = (tt, on) => { for (const q of drops) { q.m.visible = on; if (on) { const k = (tt * 1.6 + q.k) % 1; q.m.position.set(q.x, 186 - k * 180, q.z); q.m.scale.set(.3, 2.2, .3); } } }; break; }
      case 'fireplace': { box(g, w, ht, dep, '#9b8f84', 0, 0, 0, { roughness: 1 }); box(g, w - 50, 70, 10, '#1a1412', 0, 8, dep / 2 - 4); box(g, w + 20, 10, dep + 10, '#7a6f66', 0, ht, 0);
        const fl = []; for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(10, 36, 8), glow(['#ff7a1a', '#ffb02e', '#ff4d1a'][i % 3], 1.4)); m.position.set(-36 + i * 18, 26, dep / 2 - 6); g.add(m); fl.push(m); }
        U.light = 60; U.stand = [0, dep / 2 + 50, Math.PI]; U.anim = tt => { fl.forEach((m, i) => { m.scale.y = .8 + Math.sin(tt * 11 + i * 2) * .25; m.scale.x = .9 + Math.sin(tt * 7 + i) * .1; }); }; break; }
      case 'arcade': { box(g, w - 4, ht, dep, '#2a1150', 0, 0, 0); const scr = box(g, w - 18, 46, 2, glow('#38e8ff', .9), 0, 110, dep / 2 - 14); box(g, w - 8, 10, 30, '#1a0a38', 0, 88, dep / 2 - 4); cyl(g, 3, 3, 10, '#ff2d55', -12, 98, dep / 2 + 2); box(g, w - 4, 16, dep, glow('#ff4fd8', .8), 0, ht - 16, 0);
        U.stand = [0, dep / 2 + 30, Math.PI]; U.anim = (tt, on) => { scr.material.emissive.setHSL((tt * (on ? .3 : .05)) % 1, .9, .5); }; break; }
      case 'aquarium': { box(g, w, 70, dep, '#2d2f35', 0, 0, 0); const tank = box(g, w - 6, 56, dep - 6, new THREE.MeshPhysicalMaterial({ color: 0x5fc8ff, transmission: .4, transparent: true, opacity: .55, roughness: .05 }), 0, 70, 0); void tank;
        const fish = []; for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(5, 8, 6), glow(['#ff7a1a', '#ffd34d', '#ff4fd8', '#38e8ff'][i], .5)); m.scale.set(1.6, 1, .6); g.add(m); fish.push(m); }
        U.stand = [0, dep / 2 + 34, Math.PI]; U.anim = tt => fish.forEach((m, i) => { const a = tt * (.6 + i * .15) + i * 2; m.position.set(Math.sin(a) * (w / 2 - 20), 88 + i * 8, Math.cos(a * 1.3) * (dep / 2 - 14)); m.rotation.y = Math.cos(a) > 0 ? 0 : Math.PI; }); break; }
      default: return null;
    }
    return g;
  }
  // le dessin du meuble (comme sur le plan), pour ceux qui n'ont pas de modèle 3D
  function spriteOf(f, d, th, flat) {
    const key = [f.t, f.o || 0, f.f || 0, f.b || 0, f.c || '', flat ? f.r || 0 : 0, th.accent].join('|'); if (texCache.has(key)) return texCache.get(key);
    const pad = 24, W2 = d.w + pad * 2, H2 = d.h + pad * 2, k = Math.min(2, 512 / Math.max(W2, H2));
    const c = H.sprite3d(() => H.drawFurn({ ...f, x: 0, y: 0, r: flat ? f.r || 0 : 0 }, 1, th), 0, 0, W2, H2, W2 / 2, H2 / 2, k);
    const v = { tex: canvasTex(c), W2, H2, pad }; texCache.set(key, v); return v;
  }
  function furniture(f, th) {
    const base = H.FURN[f.t]; if (!base) return null;
    const d = H.FD(f), A = th.accent, wrap = new THREE.Group();
    const isWall = base.neon || ['painting', 'neonsign', 'horloge'].includes(f.t);
    let g = !isWall && model(f.t, base, A, f);
    if (g) {
      // on le place : son dos là où le dessin le place, puis sa rotation
      const dep = SPEC[f.t][0] || base.h, back = f.t === 'rug' ? 0 : base.h / 2 - dep / 2; g.position.z = f.t === 'rug' ? 0 : back;
      let a = -(f.r || 0); if (faceTV(f)) a += Math.PI; else if (f.o && f.t !== 'tv') a += f.f ? Math.PI / 2 : -Math.PI / 2; else if (f.b) a += Math.PI; if (f.f && !f.o) g.scale.x = -1;
      wrap.add(g); wrap.rotation.y = a; wrap.position.set(f.x, 0, f.y);
      if (f.t === 'tv') { tvScreen = g.userData.screen; }
      if (g.userData.light) lamps.push({ x: f.x, y: f.y, h: g.userData.light });
      wrap.traverse(o => { if (o.isMesh) o.userData.furn = f; });
      // les places : là où l'on s'assoit, s'allonge, se baigne, se met debout (dans le repère de la maison)
      wrap.updateMatrixWorld(true); const U = g.userData, yaw = new THREE.Vector3(), q = new THREE.Quaternion(); g.getWorldQuaternion(q);
      const W = ([x, y, z, fa = 0]) => { const p = g.localToWorld(new THREE.Vector3(x, y, z)), v = new THREE.Vector3(Math.sin(fa), 0, Math.cos(fa)).applyQuaternion(q); return { x: p.x, y: p.y, z: p.z, face: Math.atan2(v.x, v.z) }; };
      const bk = new THREE.Vector3(0, 0, -1).applyQuaternion(q); void yaw;
      spots.set(f, { f, seats: (U.seats || []).map(W), beds: (U.beds || []).map(b => ({ ...W(b), face: Math.atan2(bk.x, bk.z) })), soak: (U.soak || []).map(W), stand: U.stand ? W(U.stand) : null, anim: U.anim || null });
      return wrap;
    }
    // la figurine : le dessin du meuble, debout (ou à plat pour les tapis)
    const flat = !!base.flat, S = spriteOf(f, d, th, flat);
    const mat = new THREE.MeshStandardMaterial({ map: S.tex, transparent: true, alphaTest: .35, side: THREE.DoubleSide, roughness: .8, ...(base.neon || f.t === 'neonsign' ? { emissive: 0xffffff, emissiveMap: S.tex, emissiveIntensity: .9 } : {}) });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(S.W2, S.H2), mat); pl.castShadow = !flat; pl.userData.furn = f;
    if (flat) { pl.rotation.x = -Math.PI / 2; pl.position.set(f.x, 1.2, f.y); wrap.add(pl); return wrap; }
    if (isWall) { const z = wallBehind(f.x, f.y + d.h / 2); pl.position.set(f.x, 150, z + 3); pl.scale.setScalar(.85); wrap.add(pl); return wrap; }
    // debout : le bas du dessin posé au sol, sur la ligne où il touche le sol dans le plan
    pl.position.set(f.x, S.H2 / 2 - S.pad * .6, f.y + d.h / 2 - 8); wrap.add(pl);
    return wrap;
  }
  // 🛋️ un canapé (ou un fauteuil) juste devant la télé : on le tourne vers elle, et on s'y assoit face à l'écran
  function faceTV(f) { if (!['sofa', 'armchair'].includes(f?.t) || f.b || f.o || f.r) return false; const tv = H.furn().find(x => x.t === 'tv'); return !!tv && tv.y < f.y - 60 && f.y - tv.y < 520 && Math.abs(tv.x - f.x) < 260; }
  // un mur derrière ce point ? (pour accrocher les tableaux et les néons)
  function wallBehind(x, y) { for (let k = 0; k < 400; k += 10) if (!H.walk(x, y - k)) return y - k + 2; return Math.max(205, y - 60); }

  // ---------- 🏗️ la maison entière (refaite quand quelque chose change) ----------
  function sig() { const h = H.house(); return JSON.stringify([H.scene(), H.floor(), h?.theme, h?.floors, h?.build?.wc, h?.build?.bw, H.plan(), H.furn().map(f => [f.t, f.x, f.y, f.r, f.o, f.f, f.b, f.c]), Math.round(H.nightLevel() * 4)]); }
  function build() {
    const s = sig(); if (s === built) return; built = s;
    if (world) { scene.remove(world); world.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    world = new THREE.Group(); scene.add(world); lamps = []; tvScreen = null; lastCut = null; spots.clear();
    const h = H.house(), th = H.THEME[h?.theme] || H.THEME.cosy, plan = H.plan(), wc = h?.build?.wc || th.wall || '#f3e2c7', bw = h?.build?.bw || wc, night = H.nightLevel();
    const ft = canvasTex(floorCanvas(plan, th)); const floor = new THREE.Mesh(new THREE.PlaneGeometry(1800, 900), new THREE.MeshStandardMaterial({ map: ft, roughness: .7 })); floor.rotation.x = -Math.PI / 2; floor.position.set(900, 0, 650); floor.receiveShadow = true; floor.userData.floor = true; world.add(floor);
    const out = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), M('#2a2238', { roughness: 1 })); out.rotation.x = -Math.PI / 2; out.position.set(900, -2, 650); world.add(out);
    world.add(backWall(bw, night));
    buildWalls(wallList(plan), th, wc);
    // l'eau de la piscine et les escaliers dessinés dans le plan
    if (plan) { const { BC, BR, BS } = H; for (let r = 0; r < BR; r++) for (let c = 0; c < BC; c++) { const k = plan[r * BC + c], x = c * BS + 25, z = 200 + r * BS + 25;
      if (k === 'w') { const wt = new THREE.Mesh(new THREE.BoxGeometry(BS, 2, BS), new THREE.MeshStandardMaterial({ color: 0x2fa8ff, roughness: .05, metalness: .1, transparent: true, opacity: .85 })); wt.position.set(x, 1, z); world.add(wt); }
      if (k === 'u' || k === 'v') for (let i = 0; i < 4; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(BS, 8 + i * 8, BS / 4), M(i % 2 ? '#8a5a2b' : '#a86b3a')); st.position.set(x, (8 + i * 8) / 2, z - BS / 2 + BS / 8 + i * BS / 4); st.castShadow = true; world.add(st); } } }
    else if ((h?.floors || 1) > 1) for (let i = 0; i < 6; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(220 - i * 12, 18 + i * 18, 20), M(i % 2 ? '#8a5a2b' : '#a86b3a')); st.position.set(130 - i * 6 + i * 6, (18 + i * 18) / 2, 224 + i * 20); st.castShadow = true; world.add(st); }
    if (!H.floor()) { const mat2 = new THREE.Mesh(new THREE.BoxGeometry(130, 1.5, 40), M('#c0392b', { roughness: 1 })); mat2.position.set(475, 1, 1070); world.add(mat2); }
    for (const f of H.furn()) { const o = furniture(f, th); if (o) world.add(o); }
    // la lumière : douce le jour, et les lampes allumées la nuit
    hemi.intensity = 1.55 - night * .75; sun.intensity = 1.7 - night * 1.2; R.toneMappingExposure = 1.08 - night * .12;
    for (const L of lamps.slice(0, 4)) { const pl = new THREE.PointLight(0xffc98a, 900 + night * 2600, 900, 1.6); pl.position.set(L.x, L.h, L.y); world.add(pl); }
    if (night > .3) { const pl = new THREE.PointLight(0xffd6a0, 2500 * night, 1800, 1.4); pl.position.set(900, 230, 650); world.add(pl); }
    for (const o of people.values()) { if (o.tag) scene.remove(o.tag); scene.remove(o.g); } people.clear(); // (les personnages sont refaits au besoin)
  }

  // ---------- 🧍 les personnages ----------
  let qa, qb, qc, ax;
  function bonesOf(o) { if (o.bones) return o.bones; const b = {}; o.model?.traverse(n => { const m = n.name.match(/^Bip01[_ ](.+)$/); if (m && n.isBone) b[m[1].replace(/ /g, '_')] = n; }); return (o.bones = b); }
  function turn(o, name, axis, ang) { const b = bonesOf(o)[name]; if (!b || !ang) return; if (!qa) { qa = new THREE.Quaternion(); qb = new THREE.Quaternion(); qc = new THREE.Quaternion(); ax = new THREE.Vector3(); }
    o.g.getWorldQuaternion(qa); ax.set(...axis).applyQuaternion(qa).normalize(); b.parent.getWorldQuaternion(qb); b.getWorldQuaternion(qc); qc.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, ang)); b.quaternion.copy(qb.invert().multiply(qc)); b.updateMatrixWorld(true); }
  function human(p) {
    const L = p.gender === 'f' ? K.people.women : K.people.men, src = (K.pick && K.pick(p)) || L[Math.abs(p.id) % L.length];
    const h = K.makeHuman(src, src.k * HK, p.deco || ''); h.lk = K.lookKey ? K.lookKey(p) : ''; h.g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } }); return h;
  }
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  function tag(p, o) {
    const said = p.said && Date.now() - (p.saidAt || 0) < 7000 ? p.said : '', key = (p.username || '') + '|' + said + '|' + (p.action || '');
    if (o.tagKey === key) return; o.tagKey = key;
    const W = 512, Hh = 256, c = o.tagC || (o.tagC = document.createElement('canvas')); c.width = W; c.height = Hh; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
    const col = (p.role === 'admin' || p.role === 'superadmin') ? '#ff2d55' : p.gender === 'f' ? '#ff4fd8' : p.gender === 'h' ? '#2fa8ff' : '#c3b8ff';
    g.font = '800 40px Outfit, Inter, sans-serif'; const nm = (p.pet ? p.pet.icon + ' ' : '') + (p.username || ''), tw = Math.min(W - 20, g.measureText(nm).width + 36);
    g.fillStyle = 'rgba(10,8,20,.6)'; rr(g, W / 2 - tw / 2, Hh - 62, tw, 54, 27); g.fill(); g.fillStyle = col; g.fillText(nm, W / 2, Hh - 34, W - 40);
    if (said) { g.font = '700 32px Outfit, Inter, sans-serif'; const words = said.split(' '), lines = []; let line = ''; for (const w of words) { const t2 = line ? line + ' ' + w : w; if (g.measureText(t2).width > W - 80 && line) { lines.push(line); line = w; } else line = t2; } if (line) lines.push(line);
      const Ls = lines.slice(0, 3), bw2 = Math.min(W - 16, Math.max(...Ls.map(l => g.measureText(l).width)) + 40), bh = Ls.length * 38 + 22, by = Hh - 78 - bh; g.fillStyle = 'rgba(255,255,255,.96)'; rr(g, W / 2 - bw2 / 2, by, bw2, bh, 22); g.fill(); g.fillStyle = '#1c1430'; Ls.forEach((l, i) => g.fillText(l, W / 2, by + 29 + i * 38)); }
    if (!o.tag) { o.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(c), transparent: true, depthWrite: false, toneMapped: false })); o.tag.scale.set(150, 75, 1); o.tag.renderOrder = 10; scene.add(o.tag); }
    else o.tag.material.map.needsUpdate = true;
  }
  function person(p, t, dt) {
    let o = people.get(p.id);
    if (!o || (o.lk && K.lookKey && o.lk !== K.lookKey(p))) { if (o) { scene.remove(o.g); if (o.tag) scene.remove(o.tag); } const h = human(p); scene.add(h.g); o = { ...h, x: p.dx ?? p.x, y: p.dy ?? p.y, face: 0, tag: o?.tag, tagC: o?.tagC }; if (o.tag) scene.add(o.tag); people.set(p.id, o); }
    const mine = p.id === H.me, tx = mine ? p.x : (p.dx ?? p.x), ty = mine ? p.y : (p.dy ?? p.y);
    const dx = tx - o.x, dy = ty - o.y, d = Math.hypot(dx, dy); o.x = tx; o.y = ty;
    const sp = d / Math.max(dt, .001), moving = p.moving || sp > 25;
    if (d > .4) o.face = Math.atan2(dx, dy);
    const use = !moving && p.action ? useSpot(p, o) : null;
    o.g.position.set(o.x, 0, o.y); o.g.rotation.set(0, o.face, 0, 'YXZ');
    let want = p.action === 'dance' && !moving ? 'dance' : moving ? (sp > 330 ? 'run' : 'walk') : 'idle';
    if (want !== o.cur && o.act[want]) { const a = o.act[want]; a.reset().play(); o.act[o.cur]?.crossFadeTo(a, .25, false); o.cur = want; }
    if (o.act.walk) o.act.walk.timeScale = Math.max(.7, Math.min(1.6, sp / 150));
    o.mixer.update(dt);
    let tagY = 200;
    if (use) {
      const S = use.slot, HIP = 80;
      if (use.kind === 'beds') { // 🛏️ allongé, la tête sur l'oreiller
        const bx = Math.sin(S.face), bz = Math.cos(S.face); o.g.position.set(S.x - bx * 150, S.y + 6, S.z - bz * 150); o.g.rotation.set(-Math.PI / 2, S.face + Math.PI, 0, 'YXZ'); tagY = S.y + 70;
      } else if (use.kind === 'seats' || use.kind === 'soak') { // 🪑 assis pour de vrai (dans le bain : les jambes allongées)
        o.g.position.set(S.x, S.y - HIP, S.z); o.g.rotation.set(0, S.face, 0, 'YXZ'); o.g.updateMatrixWorld(true);
        for (const b of ['R', 'L']) { turn(o, b + '_Thigh', [1, 0, 0], -1.45); if (use.kind === 'seats') turn(o, b + '_Calf', [1, 0, 0], 1.45); }
        tagY = S.y + 85;
      } else { o.g.position.set(S.x, 0, S.z); o.g.rotation.set(0, S.face, 0, 'YXZ'); } // debout, face au meuble
    }
    tag(p, o); o.tag.position.set(o.g.position.x, tagY + (o.g.position.y > 0 && !use ? o.g.position.y : 0), o.g.position.z);
    // 🐾 son animal trottine derrière
    if (p.pet) { const side = p.id % 2 ? 1 : -1, px = o.x - side * 70, py = o.y + 16; if (!o.pet) { o.pet = new THREE.Sprite(new THREE.SpriteMaterial({ map: petTex(p.pet.icon), transparent: true, depthWrite: false })); o.pet.scale.set(60, 60, 1); o.px = px; o.py = py; scene.add(o.pet); }
      const k = Math.min(1, dt * 4); o.px += (px - o.px) * k; o.py += (py - o.py) * k; o.pet.position.set(o.px, 32 + Math.abs(Math.sin(t * 9)) * (Math.hypot(px - o.px, py - o.py) > 3 ? 8 : 0), o.py); }
    else if (o.pet) { scene.remove(o.pet); o.pet = null; }
    return o;
  }
  const KIND = { sit: 'seats', sleep: 'beds', bath: 'soak' };
  let taken = new Set(), active = new Set();
  function useSpot(p, o) {
    const kind = KIND[p.action] || 'stand'; let best = null, bd = 260;
    for (const sp of spots.values()) {
      if (H.FD(sp.f)?.act !== p.action) continue;
      const list = kind === 'stand' ? (sp.stand ? [sp.stand] : []) : sp[kind]?.length ? sp[kind] : kind === 'soak' && sp.beds.length ? sp.beds : [];
      list.forEach((slot, i) => { const key = sp.f.t + sp.f.x + ',' + sp.f.y + '#' + kind + i; if (taken.has(key)) return; const dd = Math.hypot(slot.x - o.x, slot.z - o.y); if (dd < bd) { bd = dd; best = { slot, key, sp, kind: kind === 'soak' && !sp.soak.length ? 'beds' : kind }; } });
    }
    if (!best) return null; taken.add(best.key); active.add(best.sp.f); return best;
  }
  function petTex(icon) { const k = 'pet:' + icon; if (texCache.has(k)) return texCache.get(k); const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.font = '100px "Noto Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(icon, 64, 70); const t = canvasTex(c); texCache.set(k, t); return t; }
  // les points où l'on peut faire quelque chose (s'asseoir, dormir, l'escalier, la porte…)
  function hotsDraw(t) {
    const list = (H.hots() || []).filter(h => h.x != null), key = list.map(h => h.icon + h.x + ',' + h.y).join('|');
    if (key !== hotsDraw.key) { hotsDraw.key = key; for (const s of hotSprites) scene.remove(s); hotSprites = list.map(h => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = h.exit ? 'rgba(255,79,163,.85)' : 'rgba(20,14,40,.72)'; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 5; g.stroke(); g.font = '62px "Noto Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(h.icon, 64, 70);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(c), transparent: true, depthWrite: false, toneMapped: false })); s.scale.set(44, 44, 1); s.renderOrder = 9; s.userData = { x: h.x, y: h.y }; scene.add(s); return s; }); }
    hotSprites.forEach((s, i) => s.position.set(s.userData.x, 120 + Math.sin(t * 2 + i) * 6, s.userData.y));
  }

  // ---------- 🎥 chaque image ----------
  function step(t, dt) {
    if (!isOn()) return;
    if (canvas.classList.contains('hidden')) { canvas.classList.remove('hidden'); fit(); built = ''; }
    build();
    const me = H.players.get(H.me), seen = new Set(), fl = H.floor();
    taken = new Set(); active = new Set();
    for (const p of H.players.values()) { if ((p.floor || 0) !== fl) continue; person(p, t, dt); seen.add(p.id); }
    for (const sp of spots.values()) if (sp.anim) try { sp.anim(t, active.has(sp.f), dt); } catch (e) {}
    for (const [id, o] of people) if (!seen.has(id)) { scene.remove(o.g); if (o.tag) scene.remove(o.tag); if (o.pet) scene.remove(o.pet); people.delete(id); }
    hotsDraw(t);
    // la caméra suit mon personnage, en hauteur, un peu en arrière (la pièce vue « de 3/4 »)
    const mx = me ? me.x : 900, mz = me ? me.y : 650, z = H.zoom ? H.zoom() : 1, D = (innerWidth < 700 ? 760 : 680) / Math.max(.5, z);
    const want = new THREE.Vector3(mx, 110 + D * .78, mz + D * .62), at = new THREE.Vector3(mx, 70, mz - 40), k = Math.min(1, dt * 4);
    camPos.lerp(want, k); camAt.lerp(at, k); camera.position.copy(camPos); camera.lookAt(camAt);
    if (window.__h3cam) { const c = window.__h3cam; camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); } // (pour les tests)
    cutaway(mz);
    sun.position.set(mx - 500, 1500, mz + 900); sun.target.position.set(mx, 0, mz);
    R.render(scene, camera);
  }
  // 📺 là où la télé est à l'écran (pour poser la vidéo YouTube dessus)
  const v3 = () => new THREE.Vector3();
  function screenBox() {
    if (!tvScreen || !camera) return null; tvScreen.updateMatrixWorld(true);
    const w = TVW / 2, h = TVH / 2, pts = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => v3().set(x, y, 0).applyMatrix4(tvScreen.matrixWorld));
    const n = new THREE.Vector3(0, 0, 1).transformDirection(tvScreen.matrixWorld), toCam = camera.position.clone().sub(pts[0]); if (n.dot(toCam) < 0) return false; // vue de dos
    const cw = canvas.clientWidth, ch = canvas.clientHeight; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of pts) { p.project(camera); if (p.z > 1) return false; const sx = (p.x + 1) / 2 * cw, sy = (1 - p.y) / 2 * ch; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  // quand on n'est plus dans une maison (ou qu'on range ses meubles) : on cache la 3D
  setInterval(() => {
    if (!window.Island?.isOpen?.()) { if (canvas && !canvas.classList.contains('hidden')) canvas.classList.add('hidden'); return; }
    const inHouse = window.Island.kind() === 'house';
    if (inHouse && !R && !failed) { init(); return; }
    if (canvas && (!inHouse || H?.editing())) canvas.classList.add('hidden');
    window.Island.root()?.classList.toggle('view3dh', !!(inHouse && isOn() && canvas && !canvas.classList.contains('hidden')));
  }, 200);
  const api = { on: isOn, step, screenBox };
  const hook = () => { if (window.Island?.set3dHouse) window.Island.set3dHouse(api); else setTimeout(hook, 300); }; hook();
  return { ...api, _dbg: () => [...people.values()].map(o => { const b = new THREE.Box3().setFromObject(o.g); return [o.g.position.toArray().map(Math.round), o.g.rotation.toArray().slice(0, 3).map(v => +(+v).toFixed(2)), b.min.toArray().map(Math.round), b.max.toArray().map(Math.round)]; }), _scene: () => scene, _cam: () => camera, _render: () => R?.render(scene, camera) };
})();
window.House3D = House3D;
