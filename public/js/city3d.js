// The Paradise — 🏙️ La Ville en vraie 3D, rendu réaliste : lumière « appareil photo » (ACES), reflets du ciel sur les vitres,
// immeubles détaillés (étages, encadrements, fenêtres éclairées la nuit), tours en verre, trottoirs en relief, feux tricolores,
// voitures arrondies (qui roulent, garées, et la tienne), personnages arrondis, arbres, ciel avec soleil et nuages.
// La bibliothèque 3D (three.js) n'est chargée que si on choisit la vue 3D.
const City3D = (() => {
  let mode = 'top'; // 'top' = vue du dessus (2D) · 'third' = 3ᵉ personne · 'first' = 1ʳᵉ personne
  try { mode = localStorage.getItem('lc_city_view') || 'third'; } catch (e) {}
  if (mode === 'top') mode = 'third'; // la Ville est toujours en 3D (le plan vu du dessus n'existe plus)
  let no3d = false; // seulement si l'appareil ne sait pas faire de 3D : on garde alors le plan en secours
  let THREE = null, R = null, scene = null, camera = null, canvas = null, A = null, built = false, pad = null, carBtn = null;
  let camLen = 120, yaw = 0, pitch = -0.08, pos = { x: 0, y: 0 }, bob = 0, driving = false, speed = 0, lift = 0, lastSky = 0, starting = false, ray = null, nightNow = -1;
  const people = new Map(), solids = [], cars = [], glowMats = [], walls = []; // walls = le sol occupé par les bâtiments (on ne passe pas à travers)
  const mobile = () => innerWidth < 700;
  const FLOOR = 72, CURB = 0, HS = .62; // HS = taille des personnages (plus petits = plus réaliste à côté des immeubles)
  const SH = !mobile() || (navigator.hardwareConcurrency || 4) >= 6; // les ombres (aussi sur les téléphones assez puissants)
  const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const pick = l => l[Math.floor(rnd() * l.length)];

  // three.js et ses outils (chargeur de modèles 3D, ciel photo HDR, copie de personnages animés)
  let LIB = null, ASSET = null;
  const MEN = ['h1', 'h2'], WOMEN = ['f1', 'f2'];
  async function loadThree() {
    const V = '/js/vendor/';
    const [T, G, H, SK, MO, BGU] = await Promise.all([import(V + 'three.module.min.js'), import(V + 'jsm/loaders/GLTFLoader.js'), import(V + 'jsm/loaders/RGBELoader.js'), import(V + 'jsm/utils/SkeletonUtils.js'), import(V + 'jsm/libs/meshopt_decoder.module.js'), import(V + 'jsm/utils/BufferGeometryUtils.js')]);
    LIB = { GLTFLoader: G.GLTFLoader, RGBELoader: H.RGBELoader, SK, Meshopt: MO.MeshoptDecoder, BGU };
    return T;
  }
  // 🧍🚗🌤️ les vrais modèles : des humains animés (marche, course, danse), une vraie voiture, un ciel en photo, de l'herbe en photo
  function loadAssets() {
    if (ASSET) return Promise.resolve(ASSET);
    const gl = new LIB.GLTFLoader(); gl.setMeshoptDecoder(LIB.Meshopt);
    const glb = f => gl.loadAsync('/city3d/' + f);
    const hdr = new LIB.RGBELoader().loadAsync('/city3d/sky.hdr');
    const grass = new THREE.TextureLoader().loadAsync('/city3d/grass.jpg');
    const all = Promise.all([glb('anim_m.glb'), glb('anim_f.glb'), ...MEN.map(n => glb(n + '.glb')), ...WOMEN.map(n => glb(n + '.glb')), glb(mobile() ? 'car_lo.glb' : 'car_hi.glb'), glb('car_lo.glb'), hdr, grass]).then(([am, af, ...rest]) => {
      const ppl = rest.splice(0, MEN.length + WOMEN.length), [carHi, carLo, sky, gr] = rest;
      const { men, women } = PEOPLE || (PEOPLE = peopleFrom(am, af, ppl));
      // la voiture : on regroupe ses ~30 morceaux en 5 (carrosserie, vitres, noir, chrome, feux) pour que ça reste fluide
      sky.mapping = THREE.EquirectangularReflectionMapping;
      gr.wrapS = gr.wrapT = THREE.RepeatWrapping; gr.colorSpace = THREE.SRGBColorSpace; gr.anisotropy = R.capabilities.getMaxAnisotropy();
      ASSET = { men, women, carHi: processCar(carHi), carLo: processCar(carLo), sky, skyEnv: pmremOf(sky), grass: gr };
      return ASSET;
    });
    // si c'est trop long (mauvaise connexion), on démarre avec les formes simples
    return Promise.race([all, new Promise(r => setTimeout(() => r(null), 20000))]).catch(e => { console.warn('ville 3D : modèles', e); return null; });
  }
  // 🏎️ la sportive italienne (Italia 458) : on regroupe ses ~30 morceaux en 5 (carrosserie, vitres, noir, chrome, feux) pour que ça reste fluide
  const STD0 = o => new THREE.MeshStandardMaterial(o);
  let carMats = null;
  const mkCarMats = () => carMats || (carMats = { body: null, glass: STD0({ color: 0x080b10, metalness: .9, roughness: .06, envMapIntensity: .7 }), dark: STD0({ color: 0x141518, roughness: .55, metalness: .1 }), metal: STD0({ color: 0xc4c8ce, metalness: .95, roughness: .22 }), red: STD0({ color: 0x8a0d0d, emissive: 0xff2020, emissiveIntensity: .5, roughness: .25, metalness: .2 }) });
  const kindOf = (n, mesh) => /Body_Color/.test(n) ? 'body' : /Taillight|Turn_Signal/i.test(n) ? 'red' : /Glass/.test(n) ? 'glass' : /Leather|Interior|Carpet|Carbon|plastic|Tires/i.test(n) ? 'dark' : /chrome|metal_gray|Yellow|DodgerBlue/i.test(n) ? 'metal' : /lights_red|Taillight|Turn_Signal/i.test(n + ' ' + mesh) ? 'red' : 'dark';
  const processCar = g => {
    mkCarMats();
    g.scene.updateMatrixWorld(true); const parts = {};
    g.scene.traverse(o => { if (!o.isMesh) return; const k = kindOf(o.material.name || '', o.name + ' ' + (o.parent?.name || '')), ge = o.geometry.clone(); for (const a of Object.keys(ge.attributes)) { if (a !== 'position' && a !== 'normal') { ge.deleteAttribute(a); continue; } const at = ge.attributes[a], f = new Float32Array(at.count * 3); for (let i = 0; i < at.count; i++) { f[i * 3] = at.getX(i); f[i * 3 + 1] = at.getY(i); f[i * 3 + 2] = at.getZ(i); } ge.setAttribute(a, new THREE.BufferAttribute(f, 3)); } /* en vrais nombres (le fichier les stocke compressés) */ if (!ge.attributes.normal) ge.computeVertexNormals(); ge.applyMatrix4(o.matrixWorld); (parts[k] = parts[k] || []).push(ge.index ? ge : ge); if (k === 'body' && !carMats.body) carMats.body = o.material;  });
    { const cab = new THREE.CylinderGeometry(.62, .78, .5, 4, 1); cab.rotateY(Math.PI / 4); cab.scale(1.25, 1, 1.35); cab.deleteAttribute('uv'); cab.translate(0, .86, -.2); (parts.glass = parts.glass || []).push(cab.toNonIndexed()); } // l'habitacle fermé, en vitres teintées
    const out = new THREE.Group();
    for (const k in parts) { const list = parts[k].map(x => x.index ? x : x), merged = LIB.BGU.mergeGeometries(list.some(x => !x.index) ? list.map(x => x.index ? x.toNonIndexed() : x) : list); if (!merged) continue; const m = new THREE.Mesh(merged, carMats[k] || carMats.dark); m.castShadow = SH; if (k === 'body') m.userData.body = true; m.userData.kind = k; out.add(m); }
    return out;
  };
  // 🧍 les vrais personnages et leurs animations (aussi utilisés par le Laser Game)
  let PEOPLE = null;
  function peopleFrom(am, af, ppl) {
    const clip = (g, n) => g.animations.find(a => a.name === n);
    const inPlace = c => { const k = c.clone(); k.tracks = k.tracks.filter(t => !t.name.endsWith('.position')); return k; };
    // les os des animations (Mixamo) → les os des personnages (squelette « Bip01 »)
    const MAP = { Pelvis: 'Hips', Spine: 'Spine', Spine1: 'Spine1', Spine2: 'Spine2', Neck: 'Neck', Head: 'Head' };
    for (const [b, m] of [['L', 'Left'], ['R', 'Right']]) Object.assign(MAP, { [b + '_Clavicle']: m + 'Shoulder', [b + '_UpperArm']: m + 'Arm', [b + '_Forearm']: m + 'ForeArm', [b + '_Hand']: m + 'Hand', [b + '_Thigh']: m + 'UpLeg', [b + '_Calf']: m + 'Leg', [b + '_Foot']: m + 'Foot', [b + '_Toe0']: m + 'ToeBase' });
    const CHILD = {}; for (const b of ['L', 'R']) Object.assign(CHILD, { [b + '_Clavicle']: b + '_UpperArm', [b + '_UpperArm']: b + '_Forearm', [b + '_Forearm']: b + '_Hand', [b + '_Thigh']: b + '_Calf', [b + '_Calf']: b + '_Foot' });
    const nodes = (sc, f) => { const o = {}; sc.traverse(n => { const k = f(n.name); if (k) o[k] = n; }); return o; };
    const srcKey = n => (n.match(/^mixamorig:?(.+)$/) || [])[1], dstKey = n => (n.match(/^Bip01[_ ](.+)$/) || [])[1];
    const wq = o => o.getWorldQuaternion(new THREE.Quaternion()), wp = o => o.getWorldPosition(new THREE.Vector3());
    const yawOf = (L, Rr) => { const f = new THREE.Vector3(0, 1, 0).cross(wp(Rr).sub(wp(L))); return Math.atan2(f.x, f.z); }; // vers où regarde le personnage
    // on recopie chaque mouvement « dans l'espace » : la même rotation dans le monde, depuis la même pose en T
    const retarget = (c, src, tpose, dst) => {
      const sb = nodes(src, srcKey), db = nodes(dst, dstKey), order = []; dst.traverse(n => { const k = dstKey(n.name); if (k && n.isBone) order.push(k); });
      const mixer = new THREE.AnimationMixer(src), tp = tpose ? mixer.clipAction(tpose) : null; if (tp) { tp.play(); mixer.setTime(0); }
      src.updateMatrixWorld(true); dst.updateMatrixWorld(true);
      const F = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawOf(db.L_Thigh, db.R_Thigh) - yawOf(sb.LeftUpLeg, sb.RightUpLeg)), Fi = F.clone().invert();
      // le personnage n'a pas les bras en T au repos : on aligne chaque os des bras et des jambes sur la pose en T de l'animation
      const saveD = order.map(k => [db[k], db[k].quaternion.clone()]);
      for (const k of order) { const ch = CHILD[k]; if (!ch || !db[ch] || !sb[MAP[k]] || !sb[MAP[ch]]) continue;
        const sDir = wp(sb[MAP[ch]]).sub(wp(sb[MAP[k]])).normalize().applyQuaternion(F), tDir = wp(db[ch]).sub(wp(db[k])).normalize();
        const w = new THREE.Quaternion().setFromUnitVectors(tDir, sDir).multiply(wq(db[k])); db[k].quaternion.copy(wq(db[k].parent).invert().multiply(w)); dst.updateMatrixWorld(true); }
      const sRest = {}, dRest = {}, pRest = {}; for (const k of order) { dRest[k] = wq(db[k]); pRest[k] = wq(db[k].parent); const s0 = sb[MAP[k]]; if (s0) sRest[k] = wq(s0); } // la pose en T, prise pendant qu'elle est jouée
      if (tp) tp.stop();
      mixer.clipAction(c).play();
      const fps = 30, n = Math.ceil(c.duration * fps) + 1, times = new Float32Array(n), vals = {}; for (const k of order) vals[k] = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        times[i] = Math.min(c.duration, i / fps); mixer.setTime(times[i]); src.updateMatrixWorld(true); const W = {};
        for (const k of order) {
          const d = db[k], pk = dstKey(d.parent.name), pW = pk && W[pk] ? W[pk] : pRest[k], s0 = sb[MAP[k]];
          const w = s0 && sRest[k] ? F.clone().multiply(wq(s0).multiply(sRest[k].clone().invert())).multiply(Fi).multiply(dRest[k]) : pW.clone().multiply(d.quaternion);
          W[k] = w; pW.clone().invert().multiply(w).toArray(vals[k], i * 4);
        }
      }
      mixer.stopAllAction(); mixer.uncacheRoot(src); for (const [o, q] of saveD) o.quaternion.copy(q); dst.updateMatrixWorld(true);
      return new THREE.AnimationClip(c.name, c.duration, order.map(k => new THREE.QuaternionKeyframeTrack(db[k].name + '.quaternion', times, vals[k])));
    };
    const A0 = { idle: [am, 'Idle'], walk: [am, 'Walk'], run: [am, 'Run'], dance: [af, 'SambaDance'] };
    const prep = g => {
      g.scene.traverse(o => { if (o.isMesh) { o.castShadow = SH; o.frustumCulled = false; if (o.material.map) o.material.map.anisotropy = 4; } });
      g.scene.updateMatrixWorld(true); const b = nodes(g.scene, dstKey), hy = b.Head ? wp(b.Head).y - Math.min(wp(b.L_Foot).y, wp(b.R_Foot).y) + 4e-9 : 0;
      const clips = {}; for (const k in A0) { const [src, nm] = A0[k]; clips[k] = retarget(inPlace(clip(src, nm)), src.scene, clip(src, 'TPose'), g.scene); }
      return { scene: g.scene, k: hy > 0 ? 39 / hy : 1, turn: -yawOf(b.L_Thigh, b.R_Thigh), clips, foot: b.L_Foot ? Math.min(wp(b.L_Foot).y, wp(b.R_Foot).y) : 0 };
    };
    const people3d = ppl.map(prep);
    const by = {}; [...MEN, ...WOMEN].forEach((n, i) => { by[n] = people3d[i]; people3d[i].id = n; });
    return { men: people3d.slice(0, 2), women: people3d.slice(2), by, prep };
  }
  // 👗 les tenues du magasin de vêtements : chaque tenue est un vrai personnage, chargé seulement quand quelqu'un la porte
  const OUTFIT_IDS = ['m16', 'm01', 'm08', 'm04', 'm13', 'm06', 'm10', 'm12', 'f08', 'f17', 'f01', 'f15', 'f02', 'f12', 'f04', 'fp1', 'm11', 'm20', 'm18', 'm14', 'm02', 'm05', 'm07', 'f13', 'f14', 'f09', 'f05', 'f07', 'f11'];
  const outfitLoads = {};
  function loadOutfit(id) {
    if (!PEOPLE || !id) return Promise.resolve(null);
    if (PEOPLE.by[id]) return Promise.resolve(PEOPLE.by[id]);
    if (!OUTFIT_IDS.includes(id)) return Promise.resolve(null);
    if (!outfitLoads[id]) {
      const gl = new LIB.GLTFLoader(); gl.setMeshoptDecoder(LIB.Meshopt);
      outfitLoads[id] = gl.loadAsync('/city3d/outfits/' + id + '.glb').then(g => { PEOPLE.by[id] = PEOPLE.prep(g); PEOPLE.by[id].id = id; try { window.dispatchEvent(new CustomEvent('outfit3d', { detail: id })); } catch (e) {} return PEOPLE.by[id]; })
        .catch(e => { console.warn('tenue 3D', id, e); delete outfitLoads[id]; return null; });
    }
    return outfitLoads[id];
  }
  // quel personnage montrer pour ce joueur (sa tenue si elle est prête, sinon celle de départ en attendant)
  function outfitKey(p) {
    const o = p?.outfit || '';
    if (o && PEOPLE?.by[o]) return o;
    if (o) loadOutfit(o);
    const L = p?.gender === 'f' ? WOMEN : MEN; return L[Math.abs(p?.id || 0) % L.length];
  }
  const pickHuman = p => PEOPLE ? PEOPLE.by[outfitKey(p)] : null;
  // la clé complète du look (tenue + cheveux + accessoires) : si elle change, on rhabille le personnage
  const lookKey = p => outfitKey(p) + '#' + (p?.deco || '');
  // ---------- 💇💍 la teinture des cheveux et les accessoires 3D ----------
  const DYE = { noir: '#16110d', brun: '#4a2a17', chatain: '#7b4a24', roux: '#b5401b', blond: '#d8b062', platine: '#efe6cf', gris: '#b9bcc2', rose: '#ff4fa8', violet: '#8a4dff', bleu: '#2f78ff', vert: '#2bd18a', rouge: '#d3122e' };
  const parseDeco = d => { const o = {}; String(d || '').split(';').forEach(kv => { const [k, v] = kv.split('='); if (k && v) o[k] = v; }); return o; };
  const maskTex = {};
  const hairMask = id => maskTex[id] || (maskTex[id] = (() => { const t = new THREE.TextureLoader().load('/city3d/outfits/hair/' + id + '.png'); t.flipY = false; t.colorSpace = THREE.NoColorSpace; return t; })());
  function dyeMaterial(mat, hex, mask) {
    const m = mat.clone(), col = new THREE.Color(hex);
    m.onBeforeCompile = sh => {
      sh.uniforms.uDye = { value: col }; sh.uniforms.uMask = { value: mask || null }; sh.uniforms.uUseMask = { value: mask ? 1 : 0 };
      sh.fragmentShader = 'uniform vec3 uDye; uniform sampler2D uMask; uniform float uUseMask;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
  float hm = uUseMask > .5 ? texture2D(uMask, vMapUv).r : 1.0;
  float L = dot(diffuseColor.rgb, vec3(.3, .59, .11));
  vec3 dy = uDye * (.32 + 1.5 * L) + vec3(.06) * smoothstep(.25, .6, L);
  diffuseColor.rgb = mix(diffuseColor.rgb, dy, hm * .92);
#endif`);
    };
    m.customProgramCacheKey = () => 'dye' + (mask ? 'm' : 'a');
    return m;
  }
  const accMats = {};
  const AM = (k, o) => accMats[k] || (accMats[k] = new THREE.MeshStandardMaterial(o));
  const gold = () => AM('gold', { color: '#f2c14e', metalness: 1, roughness: .22 });
  // chaque accessoire est fabriqué en « unités de tête » (u ≈ le rayon de la tête), centré sur la tête (ou le dos, ou le cou)
  const ACC3D = {
    crown(u) { const g = new THREE.Group(); const band = new THREE.Mesh(new THREE.CylinderGeometry(.66 * u, .6 * u, .32 * u, 28, 1, true), gold()); band.material.side = THREE.DoubleSide; g.add(band);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, sp = new THREE.Mesh(new THREE.ConeGeometry(.12 * u, .34 * u, 8), gold()); sp.position.set(Math.sin(a) * .64 * u, .32 * u, Math.cos(a) * .64 * u); g.add(sp);
        const gem = new THREE.Mesh(new THREE.SphereGeometry(.07 * u, 10, 8), AM('gem' + i % 3, { color: ['#ff2d55', '#2f78ff', '#2bd18a'][i % 3], metalness: .2, roughness: .1, emissive: ['#ff2d55', '#2f78ff', '#2bd18a'][i % 3], emissiveIntensity: .35 })); gem.position.set(Math.sin(a) * .67 * u, 0, Math.cos(a) * .67 * u); g.add(gem); }
      g.position.y = 1.02 * u; g.rotation.x = -.12; return g; },
    tiara(u) { const g = new THREE.Group(); const arc = new THREE.Mesh(new THREE.TorusGeometry(.72 * u, .035 * u, 8, 32, Math.PI), AM('silver', { color: '#e9edf5', metalness: 1, roughness: .15 })); arc.rotation.x = -Math.PI / 2 + .35; g.add(arc);
      for (let i = 0; i < 7; i++) { const a = Math.PI * (i + .5) / 7, h = (i === 3 ? .34 : .16) * u, sp = new THREE.Mesh(new THREE.ConeGeometry(.06 * u, h, 6), AM('silver', {})); sp.position.set(Math.cos(a) * .72 * u, .1 * u + h / 2, Math.sin(a) * .66 * u); g.add(sp); }
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.11 * u), AM('pink', { color: '#ff7ac0', emissive: '#ff4fa8', emissiveIntensity: .5, roughness: .05 })); gem.position.set(0, .2 * u, .7 * u); g.add(gem);
      g.position.y = .72 * u; return g; },
    halo(u) { const m = new THREE.Mesh(new THREE.TorusGeometry(.6 * u, .07 * u, 10, 40), AM('halo', { color: '#fff3b0', emissive: '#ffd84a', emissiveIntensity: 2.2, roughness: .3 })); m.rotation.x = Math.PI / 2; m.position.y = 1.75 * u; return m; },
    flowers(u) { const g = new THREE.Group(); const C = ['#ff6fae', '#ffd84a', '#ffffff', '#b06cff', '#ff8a3d'];
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, f = new THREE.Mesh(new THREE.SphereGeometry(.13 * u, 10, 8), AM('fl' + i % 5, { color: C[i % 5], roughness: .7 })); f.scale.set(1, .6, 1); f.position.set(Math.sin(a) * .7 * u, 0, Math.cos(a) * .7 * u); g.add(f);
        const lf = new THREE.Mesh(new THREE.SphereGeometry(.08 * u, 8, 6), AM('leaf', { color: '#3a9a46', roughness: .8 })); lf.position.set(Math.sin(a + .26) * .72 * u, -.02 * u, Math.cos(a + .26) * .72 * u); g.add(lf); }
      g.position.y = .62 * u; g.rotation.x = -.18; return g; },
    cat(u) { const g = new THREE.Group(); for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.ConeGeometry(.36 * u, .72 * u, 4), AM('fur', { color: '#2a2230', roughness: .8 })); e.position.set(sx * .5 * u, 1.12 * u, -.05 * u); e.rotation.z = -sx * .35; g.add(e);
        const i = new THREE.Mesh(new THREE.ConeGeometry(.22 * u, .48 * u, 4), AM('pinkin', { color: '#ff9ac8', roughness: .6 })); i.position.set(sx * .5 * u, 1.08 * u, .06 * u); i.rotation.z = -sx * .35; g.add(i); } return g; },
    horns(u) { const g = new THREE.Group(); for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.ConeGeometry(.13 * u, .55 * u, 10), AM('horn', { color: '#c01025', roughness: .35, emissive: '#5a0008', emissiveIntensity: .4 })); h.position.set(sx * .42 * u, 1.02 * u, .12 * u); h.rotation.z = -sx * .45; h.rotation.x = -.2; g.add(h); } return g; },
    cap(u) { const g = new THREE.Group(), m = AM('cap', { color: '#d3122e', roughness: .7 });
      const top = new THREE.Mesh(new THREE.SphereGeometry(.84 * u, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m); top.scale.set(1, .78, 1.04); g.add(top);
      const visor = new THREE.Mesh(new THREE.CylinderGeometry(.62 * u, .62 * u, .05 * u, 24, 1, false, -Math.PI / 2, Math.PI), m); visor.scale.set(1, 1, .8); visor.position.set(0, .02 * u, .55 * u); visor.rotation.x = .12; g.add(visor);
      const btn = new THREE.Mesh(new THREE.SphereGeometry(.08 * u, 8, 6), m); btn.position.y = .66 * u; g.add(btn); g.position.y = .42 * u; return g; },
    beanie(u) { const g = new THREE.Group(), m = AM('wool', { color: '#2f78ff', roughness: .95 });
      const top = new THREE.Mesh(new THREE.SphereGeometry(.86 * u, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m); top.scale.set(1, .95, 1.02); g.add(top);
      const band = new THREE.Mesh(new THREE.TorusGeometry(.84 * u, .13 * u, 8, 32), AM('wool2', { color: '#ffffff', roughness: .95 })); band.rotation.x = Math.PI / 2; g.add(band);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(.24 * u, 12, 10), AM('wool2', {})); pom.position.y = .86 * u; g.add(pom); g.position.y = .42 * u; return g; },
    phones(u) { const g = new THREE.Group(), m = AM('phone', { color: '#151519', roughness: .35, metalness: .4 });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(.92 * u, .06 * u, 8, 32, Math.PI), m); g.add(arc);
      for (const sx of [-1, 1]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(.3 * u, .3 * u, .2 * u, 20), m); cup.rotation.z = Math.PI / 2; cup.position.set(sx * .9 * u, 0, 0); g.add(cup);
        const glow = new THREE.Mesh(new THREE.CylinderGeometry(.18 * u, .18 * u, .21 * u, 20), AM('phglow', { color: '#ff4fa8', emissive: '#ff4fa8', emissiveIntensity: 1.5 })); glow.rotation.z = Math.PI / 2; glow.position.set(sx * .92 * u, 0, 0); g.add(glow); }
      g.position.y = .2 * u; return g; },
    sun(u) { const g = new THREE.Group(), lens = AM('lens', { color: '#0b0b10', metalness: .6, roughness: .05 }), fr = AM('frame', { color: '#111', roughness: .4 });
      for (const sx of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.42 * u, .26 * u, .04 * u), lens); l.position.x = sx * .26 * u; g.add(l); const t = new THREE.Mesh(new THREE.BoxGeometry(.04 * u, .05 * u, .8 * u), fr); t.position.set(sx * .5 * u, .06 * u, -.38 * u); g.add(t); }
      const br = new THREE.Mesh(new THREE.BoxGeometry(.14 * u, .05 * u, .04 * u), fr); br.position.y = .06 * u; g.add(br); return g; },
    heart(u) { const g = new THREE.Group(), sh = new THREE.Shape(); sh.moveTo(0, -.18); sh.bezierCurveTo(.25, .02, .2, .2, 0, .1); sh.bezierCurveTo(-.2, .2, -.25, .02, 0, -.18);
      const geo = new THREE.ExtrudeGeometry(sh, { depth: .03, bevelEnabled: false }); geo.scale(u * 1.25, u * 1.25, u);
      for (const sx of [-1, 1]) { const h = new THREE.Mesh(geo, AM('heartg', { color: '#ff2d6a', emissive: '#ff2d6a', emissiveIntensity: .4, transparent: true, opacity: .85, roughness: .1 })); h.position.x = sx * .26 * u; g.add(h);
        const t = new THREE.Mesh(new THREE.BoxGeometry(.04 * u, .05 * u, .8 * u), AM('frameR', { color: '#ff2d6a' })); t.position.set(sx * .5 * u, .05 * u, -.38 * u); g.add(t); } return g; },
    round(u) { const g = new THREE.Group(), fr = AM('gframe', { color: '#2a1d14', roughness: .4, metalness: .3 });
      for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.18 * u, .025 * u, 8, 24), fr); r.position.x = sx * .25 * u; g.add(r); const t = new THREE.Mesh(new THREE.BoxGeometry(.03 * u, .03 * u, .8 * u), fr); t.position.set(sx * .45 * u, 0, -.38 * u); g.add(t); }
      const br = new THREE.Mesh(new THREE.BoxGeometry(.13 * u, .03 * u, .03 * u), fr); g.add(br); return g; },
    mask(u) { const sh = new THREE.Shape(); sh.moveTo(-.62, .05); sh.bezierCurveTo(-.55, .32, -.2, .28, 0, .14); sh.bezierCurveTo(.2, .28, .55, .32, .62, .05); sh.bezierCurveTo(.5, -.2, .15, -.22, 0, -.06); sh.bezierCurveTo(-.15, -.22, -.5, -.2, -.62, .05);
      for (const sx of [-1, 1]) { const hole = new THREE.Path(); hole.absellipse(sx * .25, .05, .12, .07, 0, Math.PI * 2, true); sh.holes.push(hole); }
      const geo = new THREE.ExtrudeGeometry(sh, { depth: .04, bevelEnabled: false }); geo.scale(u, u, u); return new THREE.Mesh(geo, AM('maskm', { color: '#6a1fb8', metalness: .5, roughness: .3, emissive: '#2a0050', emissiveIntensity: .3 })); },
    wings(u, dark) { const g = new THREE.Group(), sh = new THREE.Shape();
      if (dark) { sh.moveTo(0, 0); sh.lineTo(.4, 1.1); sh.lineTo(1.6, 1.5); sh.quadraticCurveTo(1.45, 1.05, 1.75, .8); sh.quadraticCurveTo(1.35, .6, 1.5, .2); sh.quadraticCurveTo(1.1, .15, 1.15, -.35); sh.quadraticCurveTo(.6, -.1, 0, 0); }
      else { sh.moveTo(0, 0); sh.bezierCurveTo(.3, 1.2, 1.2, 1.9, 1.9, 1.6); sh.bezierCurveTo(1.6, 1.2, 1.9, .9, 1.6, .55); sh.bezierCurveTo(1.7, .2, 1.3, -.1, 1.2, -.6); sh.bezierCurveTo(.8, -.5, .3, -.3, 0, 0); }
      const geo = new THREE.ShapeGeometry(sh, 16); geo.scale(u * 2.3, u * 2.3, u);
      const mat = dark ? AM('dwing', { color: '#3a0710', roughness: .6, side: THREE.DoubleSide, emissive: '#200006', emissiveIntensity: .5 }) : AM('wing', { color: '#ffffff', roughness: .8, side: THREE.DoubleSide, emissive: '#fff5e0', emissiveIntensity: .25 });
      for (const sx of [-1, 1]) { const w = new THREE.Mesh(geo, mat); w.scale.x = sx; w.position.set(sx * .2 * u, 0, 0); w.rotation.y = sx * .45; g.add(w); }
      g.position.set(0, -.2 * u, -1.2 * u); return g; },
    dwings(u) { return ACC3D.wings(u, true); },
    fly(u) { const g = new THREE.Group(), C = [['#ff4fa8', '#ffd84a'], ['#2f78ff', '#2bd18a']];
      for (const sx of [-1, 1]) for (const [i, [w, h, y]] of [[1.2, 1.0, .5], [.85, .75, -.45]].entries()) { const m = new THREE.Mesh(new THREE.CircleGeometry(.5, 24), AM('fly' + i, { color: C[i][0], emissive: C[i][1], emissiveIntensity: .35, transparent: true, opacity: .85, side: THREE.DoubleSide, roughness: .4 })); m.scale.set(w * u * 2.3, h * u * 2.3, 1); m.position.set(sx * (.5 + w * .9) * u, y * u * 1.6, 0); m.rotation.y = sx * .45; g.add(m); }
      g.position.set(0, 0, -1.25 * u); return g; },
    cape(u) { const m = new THREE.Mesh(new THREE.CylinderGeometry(1.15 * u, 1.9 * u, 6.2 * u, 20, 1, true, Math.PI * .6, Math.PI * .8), AM('cape', { color: '#c0102a', roughness: .7, side: THREE.DoubleSide }));
      m.position.set(0, -2.9 * u, -.35 * u); return m; },
    chain(u) { const g = new THREE.Group(), r = new THREE.Mesh(new THREE.TorusGeometry(.78 * u, .05 * u, 8, 36), gold()); r.rotation.x = Math.PI / 2 - .6; g.add(r);
      const pend = new THREE.Mesh(new THREE.OctahedronGeometry(.16 * u), gold()); pend.position.set(0, -.5 * u, .78 * u); g.add(pend); return g; },
    pearls(u) { const g = new THREE.Group(); for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, p = new THREE.Mesh(new THREE.SphereGeometry(.09 * u, 8, 6), AM('pearl', { color: '#fffaf2', roughness: .15, metalness: .1 })); p.position.set(Math.sin(a) * .86 * u, -Math.max(0, Math.cos(a)) * .5 * u, Math.cos(a) * .9 * u); g.add(p); } return g; },
    bow(u) { const g = new THREE.Group(), m = AM('bowm', { color: '#111', roughness: .5 }); for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(.16 * u, .3 * u, 4), m); c.rotation.z = sx * Math.PI / 2; c.position.x = sx * .15 * u; g.add(c); }
      const k = new THREE.Mesh(new THREE.SphereGeometry(.07 * u, 8, 6), m); g.add(k); g.position.set(0, -.25 * u, .78 * u); return g; },
  };
  const SLOT_OF = { crown: 'head', tiara: 'head', halo: 'head', flowers: 'head', cat: 'head', horns: 'head', cap: 'head', beanie: 'head', phones: 'head', sun: 'face', heart: 'face', round: 'face', mask: 'face', wings: 'back', dwings: 'back', fly: 'back', cape: 'back', chain: 'neck', pearls: 'neck', bow: 'neck' };
  // habiller un personnage : cheveux teints + accessoires accrochés aux os (ils suivent la tête et le dos quand il bouge)
  function dress(h, deco, src) {
    const D = parseDeco(deco); if (!Object.keys(D).length) return h;
    const m = h.model; m.updateMatrixWorld(true);
    if (D.hair && DYE[D.hair] && src?.id) {
      const mask = hairMask(src.id), cache = new Map();
      m.traverse(o => { if (!o.isMesh || !o.material) return; const n = o.material.name || '';
        if (/_head$/.test(n)) o.material = cache.get(n) || (cache.set(n, dyeMaterial(o.material, DYE[D.hair], mask)), cache.get(n));
        else if (/_opacity$/.test(n)) o.material = cache.get(n) || (cache.set(n, dyeMaterial(o.material, DYE[D.hair], null)), cache.get(n)); });
    }
    let head = null, neck = null, spine = null, footY = Infinity;
    m.traverse(o => { if (!o.isBone) return; if (/Head$/.test(o.name)) head = o; else if (/Neck$/.test(o.name)) neck = o; else if (/Spine2$/.test(o.name)) spine = o; else if (/Foot$/.test(o.name)) footY = Math.min(footY, o.getWorldPosition(new THREE.Vector3()).y); });
    if (!head) return h;
    const inv = new THREE.Matrix4().copy(h.g.matrixWorld).invert(), local = b => b.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    const hp = local(head), H = hp.y - (isFinite(footY) ? new THREE.Vector3(0, footY, 0).applyMatrix4(inv).y : 0), u = H * .068;
    const put = (obj, bone, at) => { obj.position.add(at); h.g.add(obj); h.g.updateMatrixWorld(true); bone.attach(obj); obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } }); };
    const center = hp.clone().add(new THREE.Vector3(0, .95 * u, .12 * u));
    if (D.head && ACC3D[D.head] && SLOT_OF[D.head] === 'head') put(ACC3D[D.head](u), head, center);
    if (D.face && ACC3D[D.face] && SLOT_OF[D.face] === 'face') put(ACC3D[D.face](u), head, center.clone().add(new THREE.Vector3(0, .06 * u, 1.16 * u)));
    if (D.back && ACC3D[D.back] && SLOT_OF[D.back] === 'back' && spine) put(ACC3D[D.back](u), spine, local(spine).add(new THREE.Vector3(0, .3 * u, 0)));
    if (D.neck && ACC3D[D.neck] && SLOT_OF[D.neck] === 'neck' && neck) put(ACC3D[D.neck](u), neck, local(neck).add(new THREE.Vector3(0, -.55 * u, .25 * u)));
    return h;
  }
  const pmremOf = t => { const g = new THREE.PMREMGenerator(R); const rt = g.fromEquirectangular(t); g.dispose(); return rt.texture; };
  // ---------- le bouton « 🎥 Vue » en haut de la Ville ----------
  const LABEL = { top: ['🗺️', 'Vue du dessus'], third: ['🎥', '3ᵉ personne'], first: ['👀', '1ʳᵉ personne'] };
  function ensureButton() {
    const root = window.Island?.root?.(); if (!root || !window.Island.isOpen()) return;
    const top = root.querySelector('.isl-top'); if (!top) return;
    let b = top.querySelector('.isl-cam');
    if (!b) { b = el('button', { class: 'btn btn-sm isl-cam', title: 'Changer de vue', onclick: () => cycle() }); top.insertBefore(b, top.querySelector('.isl-zoom') || null); }
    b.textContent = LABEL[mode][0] + ' ' + (mobile() ? '' : LABEL[mode][1]);
    b.classList.toggle('hidden', window.Island.kind() !== 'island');
  }
  function cycle() { setMode(mode === 'third' ? 'first' : 'third'); }
  async function setMode(m, quiet) {
    mode = m; try { localStorage.setItem('lc_city_view', m); } catch (e) {}
    ensureButton();
    if (m === 'top') return stop();
    if (!quiet) toast(m === 'first' ? '👀 Vue à la 1ʳᵉ personne : tu vois la Ville par tes yeux' : '🎥 Vue à la 3ᵉ personne · 🚗 touche « Conduire » pour prendre une voiture');
    try { THREE = await loadThree(); } catch (e) { toast('😕 La 3D ne marche pas sur cet appareil : on affiche le plan'); mode = 'top'; no3d = true; window.Island?.root?.()?.classList.remove('load3d'); return ensureButton(); }
    start();
  }
  // ---------- ⚡ résolution automatique ----------
  // Si l'ordinateur (ou le téléphone) n'arrive pas à afficher la Ville de façon fluide, on dessine un peu moins de pixels
  // (ça ne se voit presque pas) ; dès que ça redevient fluide, on remonte la qualité. Mesuré toutes les 2 secondes.
  const res = { now: 1, acc: 0, n: 0, last: 0, good: 0,
    max: () => Math.min(devicePixelRatio || 1, mobile() ? 1.5 : 1.75), min: () => Math.min(devicePixelRatio || 1, .75), f: 0,
    tick() {
      const ts = performance.now(), d = ts - this.last; this.last = ts;
      if (!R || document.hidden || d > 1500 || d <= 0) return; // onglet en arrière-plan ou pause : on ne compte pas
      this.acc += d; this.n++; if (this.acc < 2000) return;
      const avg = this.acc / this.n; this.acc = 0; this.n = 0;
      let v = this.now;
      if (avg > 24) { v = Math.max(this.min(), +(this.now - .25).toFixed(2)); this.good = 0; } // moins de 40 images/s : on allège
      else if (avg < 17.5 && this.now < this.max()) { if (++this.good >= 3) { v = Math.min(this.max(), +(this.now + .25).toFixed(2)); this.good = 0; } } // fluide depuis 6 s : on remonte
      else this.good = 0;
      if (v !== this.now) { this.now = v; R.setPixelRatio(v); fit(); }
    } };
  // ---------- démarrage ----------
  function start() {
    if (!LIB) return;
    const root = window.Island.root(); if (!root) return;
    A = window.Island.api3d();
    if (!canvas) {
      canvas = el('canvas', { class: 'isl-3d' }); root.insertBefore(canvas, root.querySelector('canvas').nextSibling);
      R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      R.setPixelRatio(res.now = res.max());
      R.outputColorSpace = THREE.SRGBColorSpace;
      R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; // la lumière d'un appareil photo
      if (SH) { R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; }
      camera = new THREE.PerspectiveCamera(60, 1, 4, 40000);
      addEventListener('resize', fit);
      let drag = null; // regarder autour : on fait glisser le doigt ou la souris
      // 👆 sur téléphone : on pose le doigt n'importe où et on glisse pour avancer (un joystick invisible qui apparaît sous le doigt) ;
      // un deuxième doigt tourne la caméra. À la souris : on fait glisser pour regarder autour.
      canvas.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse' && fstick.id == null) { fstick.start(e); canvas.setPointerCapture?.(e.pointerId); return; }
        drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; canvas.setPointerCapture?.(e.pointerId); });
      canvas.addEventListener('pointermove', e => { if (e.pointerId === fstick.id) return fstick.move(e); if (!drag || (drag.id != null && drag.id !== e.pointerId)) return; yaw -= (e.clientX - drag.x) * .006; pitch = Math.max(-.7, Math.min(.5, pitch - (e.clientY - drag.y) * .004)); drag = { x: e.clientX, y: e.clientY, id: drag.id }; });
      const end = e => { if (e.pointerId === fstick.id) return fstick.end(); if (!drag || drag.id === e.pointerId) drag = null; }; canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end); canvas.addEventListener('lostpointercapture', end);
      buildPad(root);
      carBtn = el('button', { class: 'btn car3d', onclick: () => toggleCar() }, '🚗 Conduire'); root.append(carBtn);
      // 🗺️ la mini-carte (comme un radar) et 🚕 le taxi pour aller directement à un lieu
      mini = el('canvas', { class: 'c3-map', width: 300, height: 300, title: 'Le plan de la Ville · touche pour le GPS', onclick: () => gpsMenu() }); root.append(mini);
      taxiBtn = el('button', { class: 'btn c3-taxi', onclick: () => gpsMenu() }, '📍 GPS'); root.append(taxiBtn);
      emoteBtn = el('button', { class: 'btn c3-emo', title: 'Émotes : saluer, applaudir, danser…', onclick: () => emotePanel() }, '😀 Émotes'); root.append(emoteBtn);
      if (window.Talkie) { talkBtn = Talkie.button(); root.append(talkBtn); }
      misBtn = el('button', { class: 'btn c3-mis', title: 'Missions : taxi, VTC, livraisons, petits boulots…', onclick: () => window.Missions?.open() }, '💼 Missions'); root.append(misBtn);
    }
    if (!built) { if (!window.CityMap) { toast('😕 Le plan de la Ville manque'); return; } if (!ASSET) { loadAssets().then(() => start()).catch(e => { console.error('ville 3D', e); toast('😕 La Ville 3D n\'a pas pu se charger : on affiche le plan'); mode = 'top'; no3d = true; root.classList.remove('load3d'); }); return; } buildWorld(); }
    canvas.classList.remove('hidden'); pad.classList.remove('hidden'); carBtn.classList.remove('hidden'); mini?.classList.remove('hidden'); taxiBtn?.classList.remove('hidden'); emoteBtn?.classList.remove('hidden'); misBtn?.classList.remove('hidden'); talkBtn?.classList.remove('hidden'); root.classList.add('view3d'); root.classList.remove('load3d');
    const m = A.players.get(A.me); if (m) pos = { x: m.x, y: m.y };
    fit(); window.Island.set3d({ step });
    if (!askedCreate) { askedCreate = true; setTimeout(() => window.Outfits?.maybeCreate?.(), 1500); } // 🧍 la première fois : on crée son personnage
    try { if (matchMedia('(pointer: coarse)').matches && !localStorage.getItem('lc_fjoy_hint')) { localStorage.setItem('lc_fjoy_hint', '1'); setTimeout(() => toast('👆 Pour avancer : pose ton doigt n\'importe où sur la Ville et glisse dans la direction voulue'), 2500); } } catch (e) {}
  }
  let askedCreate = false;
  function stop() {
    window.Island?.set3d?.(null);
    canvas?.classList.add('hidden'); pad?.classList.add('hidden'); carBtn?.classList.add('hidden'); mini?.classList.add('hidden'); taxiBtn?.classList.add('hidden'); emoteBtn?.classList.add('hidden'); misBtn?.classList.add('hidden'); talkBtn?.classList.add('hidden'); window.Island?.root?.()?.classList.remove('view3d');
    if (driving) toggleCar();
    for (const p of plugins) try { p.stop?.(); } catch (e) {}
    endRide(true); rideBtn?.classList.add('hidden'); rideUD?.classList.add('hidden');
  }
  function fit() { if (!canvas || !R) return; const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; R.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 72 : 58; camera.updateProjectionMatrix(); }
  const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = R.capabilities.getMaxAnisotropy(); return t; };
  const cnv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const noise = (g, w, h, n, a, s = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '255,255,255' : '0,0,0'},${rnd() * a})`; g.fillRect(rnd() * w, rnd() * h, s, s); } };
  const STD = (o) => new THREE.MeshStandardMaterial(o);

  // de vraies matières qui se répètent : l'asphalte (avec ses petits graviers) et les dalles du trottoir
  function asphaltTex() {
    const [c, g] = cnv(512, 512); g.fillStyle = '#35373b'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26000; i++) { const v = 30 + rnd() * 70 | 0; g.fillStyle = `rgba(${v},${v},${v + 3},${.35 + rnd() * .5})`; g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * .08})`; g.beginPath(); g.arc(rnd() * 512, rnd() * 512, 20 + rnd() * 70, 0, 7); g.fill(); }
    const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  function paverTex() {
    const [c, g] = cnv(256, 256); g.fillStyle = '#8f8c86'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = 160 + rnd() * 30 | 0; g.fillStyle = `rgb(${v},${v - 3},${v - 8})`; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); noise(g, 0, 0, 0, 0); for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '255,255,255' : '0,0,0'},${rnd() * .12})`; g.fillRect(x * 64 + 2 + rnd() * 58, y * 64 + 2 + rnd() * 58, 2, 2); } }
    const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  // ---------- 🏢 les façades réalistes : la couleur, et une deuxième image pour les fenêtres qui s'allument la nuit ----------
  const STYLES = [
    { wall: '#d8d2c6', glass: ['#9db8cf', '#3f5a75'], frame: '#f2efe8', kind: 'pierre' },
    { wall: '#9c4a2c', glass: ['#a7c2d6', '#465f78'], frame: '#e9e2d8', kind: 'brique' },
    { wall: '#e6e0d3', glass: ['#8fb0cc', '#36506b'], frame: '#ffffff', kind: 'pierre' },
    { wall: '#6f7a86', glass: ['#b5d2ea', '#4b6a88'], frame: '#3b434d', kind: 'beton' },
    { wall: '#c5ab84', glass: ['#97b4cf', '#3e5874'], frame: '#efe6d3', kind: 'pierre' },
    { wall: '#7f3a26', glass: ['#9fbbd2', '#3d5670'], frame: '#d9d0c4', kind: 'brique' },
    { wall: '#ece7de', glass: ['#a9c5dd', '#4a6784'], frame: '#c9c2b6', kind: 'beton' },
    { wall: '#2e3a48', glass: ['#7fb2dc', '#1c2f45'], frame: '#1b232d', kind: 'verre' },
  ];
  const facadeCache = new Map();
  function facadeTex(si) {
    if (facadeCache.has(si)) return facadeCache.get(si);
    const S = STYLES[si % STYLES.length], q = mobile() ? 1 : 2, [c, g] = cnv(256 * q, 256 * q), [e, ge] = cnv(256 * q, 256 * q); g.scale(q, q); ge.scale(q, q);
    ge.fillStyle = '#000'; ge.fillRect(0, 0, 256, 256);
    g.fillStyle = S.wall; g.fillRect(0, 0, 256, 256);
    if (S.kind === 'brique') { for (let y = 0; y < 256; y += 8) for (let x = (y / 8) % 2 ? -10 : 0; x < 256; x += 20) { g.fillStyle = `rgba(${rnd() < .5 ? '255,220,200' : '40,10,0'},${rnd() * .14})`; g.fillRect(x + 1, y + 1, 18, 6); } g.strokeStyle = 'rgba(230,220,210,.18)'; g.lineWidth = 1; for (let y = 0; y < 256; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); } }
    else noise(g, 256, 256, 3500, S.kind === 'verre' ? .04 : .09, 2);
    // le bandeau entre les étages
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 124, 256, 6); g.fillRect(0, 252, 256, 4); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, 122, 256, 2);
    // 2 étages × 2 fenêtres par image, avec encadrement, rebord, reflet du ciel, rideaux parfois
    for (let r = 0; r < 2; r++) for (let k = 0; k < 2; k++) {
      const x = k * 128 + 22, y = r * 128 + 18, w = 84, h = S.kind === 'verre' ? 98 : 84;
      if (S.kind !== 'verre') { g.fillStyle = S.frame; g.fillRect(x - 6, y - 6, w + 12, h + 12); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 8, y + h + 6, w + 16, 6); }
      const gl = g.createLinearGradient(x, y, x + w * .6, y + h); gl.addColorStop(0, S.glass[0]); gl.addColorStop(.55, S.glass[1]); gl.addColorStop(1, '#1b2633'); g.fillStyle = gl; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * .45, y); g.lineTo(x, y + h * .6); g.closePath(); g.fill(); // reflet
      g.fillStyle = S.kind === 'verre' ? 'rgba(20,30,40,.7)' : S.frame; g.fillRect(x + w / 2 - 2, y, 4, h); g.fillRect(x, y + h * .42, w, 3);
      if (rnd() < .3 && S.kind !== 'verre') { g.fillStyle = pick(['rgba(230,215,180,.85)', 'rgba(200,90,80,.7)', 'rgba(240,240,240,.8)']); g.fillRect(x + 2, y + 2, w * .3, h - 4); }
      // la nuit : certaines fenêtres sont allumées (chaudes), d'autres non
      if (rnd() < .65) { const wg = ge.createLinearGradient(x, y, x, y + h); wg.addColorStop(0, '#ffd890'); wg.addColorStop(1, '#ffb45a'); ge.fillStyle = wg; ge.fillRect(x, y, w, h); ge.fillStyle = '#000'; ge.fillRect(x + w / 2 - 2, y, 4, h); }
    }
    const t = tex(c), te = tex(e); for (const x of [t, te]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; }
    const out = { map: t, emissive: te, S }; facadeCache.set(si, out); return out;
  }
  function material(si, rx, ry) {
    const F = facadeTex(si), map = F.map.clone(), em = F.emissive.clone(); map.needsUpdate = em.needsUpdate = true; map.repeat.set(rx, ry); em.repeat.set(rx, ry);
    const glass = F.S.kind === 'verre';
    const m = STD({ map, emissiveMap: em, emissive: new THREE.Color('#ffcf8a'), emissiveIntensity: 0, roughness: glass ? .18 : .86, metalness: glass ? .55 : .02, envMapIntensity: glass ? 1.4 : .5 });
    glowMats.push(m); return m;
  }
  // une vitrine au rez-de-chaussée, avec l'enseigne lumineuse
  function storefront(name, icon, col) {
    const [c, g] = cnv(512, 256), [e, ge] = cnv(512, 256);
    ge.fillStyle = '#000'; ge.fillRect(0, 0, 512, 256);
    g.fillStyle = '#26272c'; g.fillRect(0, 0, 512, 256); noise(g, 512, 256, 2000, .08);
    g.fillStyle = '#121318'; rr(g, 18, 10, 476, 74, 12); g.fill();
    g.font = '900 48px Outfit, Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const G of [g, ge]) { G.font = g.font; G.textAlign = 'center'; G.textBaseline = 'middle'; G.shadowColor = col; G.shadowBlur = 16; G.fillStyle = col; G.fillText(`${icon} ${name}`, 256, 48, 450); G.shadowBlur = 0; }
    for (const x of [22, 302]) { const gl = g.createLinearGradient(x, 100, x + 190, 252); gl.addColorStop(0, '#d6ecff'); gl.addColorStop(.6, '#5e86a8'); gl.addColorStop(1, '#2a3e52'); g.fillStyle = gl; g.fillRect(x, 100, 188, 152); g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.moveTo(x, 100); g.lineTo(x + 90, 100); g.lineTo(x, 200); g.fill(); g.fillStyle = '#a7a9ae'; g.fillRect(x - 4, 96, 196, 6); ge.fillStyle = 'rgba(255,220,160,.55)'; ge.fillRect(x, 100, 188, 152); }
    g.fillStyle = '#3d2a1a'; g.fillRect(222, 116, 68, 140); g.fillStyle = 'rgba(180,220,255,.5)'; g.fillRect(230, 124, 52, 70); g.fillStyle = '#d4af37'; g.fillRect(276, 190, 6, 14);
    const t = tex(c), te = tex(e);
    const m = STD({ map: t, emissiveMap: te, emissive: new THREE.Color('#ffffff'), emissiveIntensity: .6, roughness: .5, metalness: .1 }); glowMats.push(m); m.userData.sign = true; m.userData.store = true; return m;
  }
  // une enseigne bien nette : grande image, lettres claires (cœur presque blanc, halo de la couleur), fond sombre, contour de couleur
  const signCache = new Map();
  function signMat(text, col) {
    const key = text + '|' + col; if (signCache.has(key)) return signCache.get(key);
    const W = 1024, Hh = 256, [c, g] = cnv(W, Hh), light = (() => { const k = new THREE.Color(col).lerp(new THREE.Color('#ffffff'), .55); return '#' + k.getHexString(); })();
    g.fillStyle = 'rgba(10,8,18,.95)'; rr(g, 8, 8, W - 16, Hh - 16, 36); g.fill(); g.strokeStyle = col; g.lineWidth = 10; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3; rr(g, 22, 22, W - 44, Hh - 44, 26); g.stroke();
    let size = 132; g.font = `900 ${size}px Outfit, Inter, "Noto Color Emoji", sans-serif`; while (g.measureText(text).width > W - 90 && size > 56) { size -= 6; g.font = `900 ${size}px Outfit, Inter, "Noto Color Emoji", sans-serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = col; g.shadowBlur = 26; g.fillStyle = col; g.fillText(text, W / 2, Hh / 2 + 6); // le halo
    g.shadowBlur = 8; g.fillStyle = light; g.fillText(text, W / 2, Hh / 2 + 6); g.shadowBlur = 0; // les lettres, bien lisibles
    const t = tex(c); t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }); signCache.set(key, m); return m; // (toujours devant la façade : plus de clignotement)
  }
  // =====================================================================================================
  // 🌍 LA VILLE DU BORD DE MER (le plan est dans citymap.js) : la mer et sa plage, les routes qui tournent,
  // les ponts, le centre-ville et ses tours, les hôtels Art déco du front de mer, les maisons et leurs jardins,
  // les villas des collines, la zone commerciale, la marina, la jetée et sa grande roue, le phare, les montagnes.
  // =====================================================================================================
  let dome = null, hemi = null, sun = null, skyMat = null, skyGeo = null, sunDisc = null, clouds = [];
  let CM = null, BD = null, waterMat = null, wheel = null, gondolas = null, beam = null, fireMats = [], jets = [], tlMats = null, carInst = null, foamMat = null;
  const OBB = [], obbGrid = new Map(), OC = 400;
  const okey = (i, j) => i * 10007 + j;
  // 🧱 un « chantier » de géométrie : on y ajoute plein de morceaux, puis tout devient un seul objet (très léger à dessiner)
  class GB {
    constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
    v(x, y, z, nx, ny, nz, u, w) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, w); return this.p.length / 3 - 1; }
    quad(a, b, c, d, n, uv) { const k = [a, b, c, d].map((q, j) => this.v(q[0], q[1], q[2], n[0], n[1], n[2], uv[j][0], uv[j][1])); this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); }
    tri(a, b, c, n, uv) { const k = [a, b, c].map((q, j) => this.v(q[0], q[1], q[2], n[0], n[1], n[2], uv[j][0], uv[j][1])); this.i.push(k[0], k[1], k[2]); }
    geom(g, m) { // une géométrie three.js, placée avec une matrice
      const G = g.index ? g.toNonIndexed() : g.clone(); if (m) G.applyMatrix4(m); if (!G.attributes.normal) G.computeVertexNormals();
      const P = G.attributes.position, N = G.attributes.normal, U = G.attributes.uv, o = this.p.length / 3;
      for (let k = 0; k < P.count; k++) { this.p.push(P.getX(k), P.getY(k), P.getZ(k)); this.n.push(N.getX(k), N.getY(k), N.getZ(k)); this.u.push(U ? U.getX(k) : 0, U ? U.getY(k) : 0); this.i.push(o + k); }
      G.dispose();
    }
    mesh(mat, shadow = true, recv = true) {
      if (!this.i.length) return null; const g = new THREE.BufferGeometry();
      // chaque triangle est tourné du côté de sa normale (pour que la lumière tombe juste)
      const P = this.p, N = this.n, I = this.i;
      for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx; if (cx * (N[a] + N[b] + N[c]) + cy * (N[a + 1] + N[b + 1] + N[c + 1]) + cz * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { const k = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = k; } }
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
      g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.castShadow = SH && shadow; m.receiveShadow = SH && recv; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); return m;
    }
  }
  const B = new Map(); const gb = k => { if (!B.has(k)) B.set(k, new GB()); return B.get(k); };
  // une boîte tournée (un bâtiment, un étage, un muret…) : murs, toit
  function box(cx, cz, y0, w, h, d, ang, wallK, topK, o = {}) {
    const c = Math.cos(ang), s = Math.sin(ang), P = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [cx + c * u - s * v, cz + s * u + c * v]);
    const bay = o.bay || (typeof wallK === 'string' && wallK.startsWith('s:') ? 150 : wallK === 'f:villa:#f7f7f5' ? 260 : 200), fl = o.fl || FLOOR * 2, v0 = (o.v0 ?? y0) / fl;
    if (wallK) for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, uw = o.u1 ? 1 : Math.max(1, Math.round(L / bay));
      gb(typeof wallK === 'function' ? wallK(k) : wallK).quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y0 + h, b[1]], [a[0], y0 + h, a[1]], [nx, 0, nz], [[0, v0], [uw, v0], [uw, v0 + h / fl], [0, v0 + h / fl]]); }
    if (topK) gb(topK).quad([P[3][0], y0 + h, P[3][1]], [P[2][0], y0 + h, P[2][1]], [P[1][0], y0 + h, P[1][1]], [P[0][0], y0 + h, P[0][1]], [0, 1, 0], [[P[3][0] / 300, P[3][1] / 300], [P[2][0] / 300, P[2][1] / 300], [P[1][0] / 300, P[1][1] / 300], [P[0][0] / 300, P[0][1] / 300]]);
    return P;
  }
  // un toit à deux pentes (les maisons)
  function roof(cx, cz, y0, w, d, ang, rise, roofK, gableK) {
    const c = Math.cos(ang), s = Math.sin(ang), W2 = w / 2 + 12, D2 = d / 2 + 14, at = (u, v, y) => [cx + c * u - s * v, y, cz + s * u + c * v];
    const a = at(-W2, -D2, y0), b = at(W2, -D2, y0), cc = at(W2, D2, y0), dd = at(-W2, D2, y0), r1 = at(-W2, 0, y0 + rise), r2 = at(W2, 0, y0 + rise);
    const sl = Math.hypot(D2, rise) / 120, ux = (W2 * 2) / 120, ny = D2 / Math.hypot(D2, rise), nh = rise / Math.hypot(D2, rise);
    gb(roofK).quad(a, b, r2, r1, [s * nh, ny, -c * nh], [[0, 0], [ux, 0], [ux, sl], [0, sl]]);
    gb(roofK).quad(cc, dd, r1, r2, [-s * nh, ny, c * nh], [[0, 0], [ux, 0], [ux, sl], [0, sl]]);
    const g1 = at(-w / 2, -d / 2, y0), g2 = at(-w / 2, d / 2, y0), g3 = at(-w / 2, 0, y0 + rise - 8), g4 = at(w / 2, -d / 2, y0), g5 = at(w / 2, d / 2, y0), g6 = at(w / 2, 0, y0 + rise - 8);
    gb(gableK).tri(g1, g2, g3, [-c, 0, -s], [[0, 0], [1, 0], [.5, .5]]); gb(gableK).tri(g5, g4, g6, [c, 0, s], [[0, 0], [1, 0], [.5, .5]]);
  }
  // un ruban le long d'une ligne (routes, trottoirs, marquages) : de l'écart a à l'écart b, à la hauteur y
  function strip(pts, a, b, y, k, vS = 300, uS = 0) {
    const g = gb(k); let s = 0, prev = null;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)]; let tx = q[0] - o[0], ty = q[1] - o[1]; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
      if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      const nx = -ty, ny = tx, ia = g.v(p[0] + nx * a, y, p[1] + ny * a, 0, 1, 0, 0, s / vS), ib = g.v(p[0] + nx * b, y, p[1] + ny * b, 0, 1, 0, uS ? (b - a) / uS : 1, s / vS);
      if (prev) g.i.push(prev[0], ia, prev[1], prev[1], ia, ib);
      prev = [ia, ib];
    }
  }
  // un muret vertical le long d'une ligne (bordures de trottoir, quais, glissières)
  function wall(pts, off, y0, y1, k, vS = 200) {
    const g = gb(k); let s = 0, prev = null;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)]; let tx = q[0] - o[0], ty = q[1] - o[1]; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
      if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      const nx = -ty * Math.sign(off || 1), ny = tx * Math.sign(off || 1), x = p[0] - ty * off, z = p[1] + tx * off;
      const ia = g.v(x, y0, z, nx, 0, ny, s / vS, 0), ib = g.v(x, y1, z, nx, 0, ny, s / vS, (y1 - y0) / vS);
      if (prev) g.i.push(prev[0], ia, prev[1], prev[1], ia, ib);
      prev = [ia, ib];
    }
  }
  // un morceau de route, entre deux distances
  function sub(r, s0, s1) {
    const out = [CM.at(r, s0)].map(p => [p.x, p.y]);
    for (let i = 0; i < r.pts.length; i++) if (r.cum[i] > s0 && r.cum[i] < s1) out.push(r.pts[i]);
    const e = CM.at(r, s1); out.push([e.x, e.y]); return out;
  }
  // où sont les carrefours sur cette route (pour y couper les trottoirs et les marquages)
  function sOn(r, x, y) { let best = null; for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)), d = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); if (!best || d < best.d) best = { d, s: r.cum[i] + Math.sqrt(L) * t }; } return best; }
  // jusqu'où le carrefour « mange » cette route : plus les routes se croisent en biais, plus c'est long
  function jCut(r, J, o, m) {
    const ot = CM.ROADS[J.a === r.id ? J.b : J.b === r.id ? J.a : -1]; if (!ot) return J.r + m;
    const oo = sOn(ot, J.x, J.y); if (!oo) return J.r + m;
    const a1 = CM.at(r, o.s).ang, a2 = CM.at(ot, oo.s).ang, sn = Math.max(.34, Math.abs(Math.sin(a1 - a2))), cs = Math.abs(Math.cos(a1 - a2));
    return Math.min(700, Math.max(J.r + m, (ot.w / 2 + (m > 0 ? CM.SW : 0) + m * .3) / sn + (r.w / 2 + CM.SW) * cs / sn + 6));
  }
  function freeRanges(r, margin) {
    if (r.closed && r.kind === 'ring') return [[0, r.len]];
    const cut = [];
    for (const J of CM.JUNCTIONS) { const o = sOn(r, J.x, J.y); if (o && o.d < r.w / 2 + 40) { const L = jCut(r, J, o, margin); cut.push([o.s - L, o.s + L]); } }
    if (r.kind === 'ring') return [[0, r.len]];
    cut.sort((a, b) => a[0] - b[0]); const out = []; let s = 0;
    for (const [a, b] of cut) { if (a > s + 20) out.push([s, Math.min(a, r.len)]); s = Math.max(s, b); }
    if (s < r.len - 20) out.push([s, r.len]); return out.filter(([a, b]) => b - a > 30);
  }
  // 🎨 les textures dessinées (sable, herbe des jardins, tuiles, eau…)
  function sandTex() { const [c, g] = cnv(512, 512); g.fillStyle = '#e3cf9c'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 40000; i++) { const v = 190 + rnd() * 60 | 0; g.fillStyle = `rgba(${v},${v - 18},${v - 60},${.25 + rnd() * .4})`; g.fillRect(rnd() * 512, rnd() * 512, 1.5, 1.5); } for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(150,120,70,${rnd() * .12})`; g.lineWidth = 2 + rnd() * 4; g.beginPath(); const y = rnd() * 512; g.moveTo(0, y); g.bezierCurveTo(170, y + (rnd() - .5) * 40, 340, y + (rnd() - .5) * 40, 512, y); g.stroke(); } const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  function roofTex() { const [c, g] = cnv(256, 256); g.fillStyle = '#9b4a32'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 256; y += 16) for (let x = (y / 16) % 2 ? -16 : 0; x < 256; x += 32) { const v = rnd() * 30 - 15; g.fillStyle = `rgb(${150 + v},${72 + v * .6},${50 + v * .4})`; rr(g, x + 1, y + 1, 30, 15, 6); g.fill(); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 1, y + 13, 30, 3); } const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  function gravelTex() { const [c, g] = cnv(256, 256); g.fillStyle = '#8b8a86'; g.fillRect(0, 0, 256, 256); noise(g, 256, 256, 9000, .25, 2); const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  function waterNormal() {
    const N = 256, h = new Float32Array(N * N); for (let k = 0; k < 9; k++) { const fx = (1 + Math.floor(rnd() * 6)) * 2 * Math.PI / N, fy = (1 + Math.floor(rnd() * 6)) * 2 * Math.PI / N, ph = rnd() * 6.28, a = 1 / (1 + k * .6); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] += Math.sin(x * fx + y * fy + ph) * a; }
    const [c, g] = cnv(N, N), im = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N], dy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x], i = (y * N + x) * 4; im.data[i] = 128 + dx * 40; im.data[i + 1] = 128 + dy * 40; im.data[i + 2] = 255; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  // 🏢 les façades des nouveaux quartiers (2 étages × 2 travées par image) : Art déco pastel, maisons, villas, hangars
  const NEWSTYLE = {
    deco: ['#f4b6c2', '#bfe8d4', '#f6e7a1', '#bcdcf2', '#f7c9a3', '#e9c8f0'], maison: ['#efe3c8', '#f4f1ea', '#e2c9a0', '#c9dbe6', '#e8d0c0', '#dfe8d2'],
    villa: ['#f7f7f5', '#efece6'], hangar: ['#9aa3ad', '#c7c2b8', '#b4bcc6'], podium: ['#20252d'],
  };
  const fCache = new Map();
  function facade2(kind, col) {
    const key = kind + col; if (fCache.has(key)) return fCache.get(key);
    const q = mobile() ? 1 : 2, [c, g] = cnv(256 * q, 256 * q), [e, ge] = cnv(256 * q, 256 * q); g.scale(q, q); ge.scale(q, q); ge.fillStyle = '#000'; ge.fillRect(0, 0, 256, 256);
    g.fillStyle = col; g.fillRect(0, 0, 256, 256); noise(g, 256, 256, 2500, .06, 2);
    const glass = (x, y, w, h, dark) => { const gl = g.createLinearGradient(x, y, x + w * .7, y + h); gl.addColorStop(0, dark ? '#5d7a92' : '#a9c8de'); gl.addColorStop(.6, dark ? '#24364a' : '#4f6f8c'); gl.addColorStop(1, '#16212d'); g.fillStyle = gl; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * .4, y); g.lineTo(x, y + h * .5); g.fill(); };
    const lit = (x, y, w, h) => { if (rnd() < .6) { const wg = ge.createLinearGradient(x, y, x, y + h); wg.addColorStop(0, '#ffd890'); wg.addColorStop(1, '#ffb45a'); ge.fillStyle = wg; ge.fillRect(x, y, w, h); } };
    for (let r = 0; r < 2; r++) for (let k = 0; k < 2; k++) {
      const X = k * 128, Y = r * 128;
      if (kind === 'deco') { g.fillStyle = '#ffffff'; g.fillRect(0, Y + 112, 256, 10); g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(0, Y + 122, 256, 4); glass(X + 16, Y + 26, 96, 70); g.fillStyle = '#fff'; g.fillRect(X + 12, Y + 22, 104, 5); g.fillRect(X + 62, Y + 26, 4, 70); lit(X + 16, Y + 26, 96, 70); }
      else if (kind === 'maison') { const sh = ['#3d6b4f', '#2f5d8a', '#8a3d2f', '#6b5a3d', '#eeeeee'][(k + r * 2 + col.length) % 5]; glass(X + 40, Y + 30, 48, 62); g.fillStyle = '#fff'; g.fillRect(X + 36, Y + 26, 56, 5); g.fillRect(X + 36, Y + 92, 56, 6); g.fillRect(X + 62, Y + 30, 4, 62); g.fillStyle = sh; for (let j = 0; j < 4; j++) { g.fillRect(X + 20, Y + 30 + j * 16, 18, 13); g.fillRect(X + 90, Y + 30 + j * 16, 18, 13); } lit(X + 40, Y + 30, 48, 62); }
      else if (kind === 'villa') { glass(X + 6, Y + 10, 116, 100, true); g.fillStyle = '#fff'; g.fillRect(X, Y + 112, 128, 16); g.fillRect(X + 62, Y + 10, 3, 100); lit(X + 6, Y + 10, 116, 100); }
      else if (kind === 'hangar') { for (let x = X; x < X + 128; x += 8) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x, Y, 3, 128); } if (r === 0) { glass(X + 10, Y + 20, 108, 24, true); lit(X + 10, Y + 20, 108, 24); } }
      else if (kind === 'podium') { glass(X + 4, Y + 6, 120, 118, true); g.fillStyle = '#3a4048'; g.fillRect(X, Y, 4, 128); ge.fillStyle = 'rgba(255,214,150,.55)'; ge.fillRect(X + 4, Y + 6, 120, 118); }
    }
    const t = tex(c), te = tex(e); for (const x of [t, te]) x.wrapS = x.wrapT = THREE.RepeatWrapping;
    const m = STD({ map: t, emissiveMap: te, emissive: new THREE.Color('#ffcf8a'), emissiveIntensity: 0, roughness: kind === 'villa' || kind === 'podium' ? .25 : .85, metalness: kind === 'podium' ? .4 : .02, envMapIntensity: kind === 'villa' ? 1.2 : .5 });
    glowMats.push(m); fCache.set(key, m); return m;
  }
  const MATS = {};
  function mats() {
    const M2 = MATS; if (M2.asph) return M2;
    const at = asphaltTex(), pv = paverTex();
    M2.asph = STD({ map: at, roughness: .93, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    M2.walk = STD({ map: pv, roughness: .9, color: 0xd8d6d0 });
    M2.curb = STD({ color: 0xbdbcb8, roughness: .85 });
    M2.white = STD({ color: 0xf2f2ee, roughness: .6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
    M2.yellow = STD({ color: 0xf2c230, roughness: .6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
    M2.grassM = STD({ color: 0x6f9a4e, roughness: 1 });
    const gt = ASSET?.grass ? ASSET.grass.clone() : null; if (gt) { gt.needsUpdate = true; gt.repeat.set(1 / 260, 1 / 260); }
    M2.land = STD({ map: gt, color: gt ? 0xc6d3ae : 0x6f9a4e, roughness: 1 });
    const st = sandTex(); st.repeat.set(1 / 400, 1 / 400); M2.sand = STD({ map: st, roughness: 1 });
    const pv2 = paverTex(); pv2.repeat.set(1 / 130, 1 / 130); M2.pave = STD({ map: pv2, color: 0xd6d2c8, roughness: .92 });
    const pv3 = paverTex(); pv3.repeat.set(1 / 200, 1 / 200); M2.concrete = STD({ map: pv3, color: 0xb9b8b3, roughness: .95 });
    const rt = roofTex(); M2.tile = STD({ map: rt, roughness: .8 });
    const gv = gravelTex(); M2.flat = STD({ map: gv, roughness: 1 });
    M2.trim = STD({ color: 0xf4f2ec, roughness: .6 }); M2.dark = STD({ color: 0x24272d, roughness: .7, metalness: .3 }); M2.metal = STD({ color: 0x9aa1aa, metalness: .8, roughness: .35 });
    M2.wood = STD({ color: 0x8a6440, roughness: .85 }); M2.hedge = STD({ color: 0x3f6e34, roughness: 1 }); M2.door = STD({ color: 0x4a2f1c, roughness: .6 }); M2.stone = STD({ color: 0x9c958a, roughness: .95 });
    M2.glassB = STD({ color: 0x1d2a38, metalness: .9, roughness: .06, envMapIntensity: 1.6 });
    const wn = waterNormal(); wn.repeat.set(1 / 360, 1 / 360);
    waterMat = M2.water = STD({ color: 0x1f6f8f, roughness: .07, metalness: .15, normalMap: wn, normalScale: new THREE.Vector2(.55, .55), envMapIntensity: 1.25 });
    const wn2 = wn.clone(); wn2.needsUpdate = true; wn2.repeat.set(1 / 140, 1 / 140); M2.pool = STD({ color: 0x29b6d8, roughness: .05, metalness: .1, normalMap: wn2, normalScale: new THREE.Vector2(.25, .25), envMapIntensity: 1 });
    return M2;
  }
  // un panneau lumineux (enseigne) posé devant une façade
  function signAt(text, col, x, z, y, ang, w = 260, h = 56) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMat(text, col)); const f = [Math.sin(ang), -Math.cos(ang)];
    s.position.set(x, y, z); s.rotation.y = Math.atan2(f[0], f[1]); s.renderOrder = 2; scene.add(s); return s;
  }
  const front = b => [Math.sin(b.ang), -Math.cos(b.ang)];
  const RAIN = ['#ff2d55', '#ff9500', '#ffe600', '#34c759', '#2fa8ff', '#af52de'];
  const PLACE_INFO = () => { const o = {}; for (const p of (window.Island?.PLACES || [])) o[p.slug || p.inst] = p; return o; };

  function buildWorld() {
    built = true; CM = window.CityMap; BD = CM.build(); const M2 = mats();
    scene = new THREE.Scene();
    hemi = new THREE.HemisphereLight(0xcfe6ff, 0x55623e, .6); scene.add(hemi);
    sun = new THREE.DirectionalLight(0xfff0d6, 2.6); sun.position.set(-700, 1100, 800);
    if (SH) { const ms = mobile() ? 1024 : 2048, e = mobile() ? 700 : 1100; sun.castShadow = true; sun.shadow.mapSize.set(ms, ms); Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 10, far: 5000 }); sun.shadow.bias = -.0005; sun.shadow.normalBias = 1.5; }
    scene.add(sun); scene.add(sun.target);
    // le ciel (la nuit), le soleil, les nuages
    skyGeo = new THREE.SphereGeometry(36000, 32, 16); const cols = []; for (let i = 0; i < skyGeo.attributes.position.count; i++) cols.push(1, 1, 1);
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false });
    dome = new THREE.Mesh(skyGeo, skyMat); dome.position.set(CM.W / 2, 0, CM.H / 2); dome.renderOrder = -2; scene.add(dome);
    const [sc, sg] = cnv(128, 128); const sgr = sg.createRadialGradient(64, 64, 4, 64, 64, 64); sgr.addColorStop(0, 'rgba(255,255,240,1)'); sgr.addColorStop(.2, 'rgba(255,245,210,.9)'); sgr.addColorStop(1, 'rgba(255,230,180,0)'); sg.fillStyle = sgr; sg.fillRect(0, 0, 128, 128);
    sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(sc), transparent: true, fog: false, depthWrite: false, toneMapped: false })); sunDisc.scale.set(2600, 2600, 1); scene.add(sunDisc);
    const [cc, cg] = cnv(256, 128); for (let i = 0; i < 24; i++) { const x = 40 + rnd() * 176, y = 50 + rnd() * 40, r = 18 + rnd() * 30, grd = cg.createRadialGradient(x, y, 2, x, y, r); grd.addColorStop(0, 'rgba(255,255,255,.95)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); cg.fillStyle = grd; cg.beginPath(); cg.arc(x, y, r, 0, 7); cg.fill(); }
    const ct = tex(cc);
    for (let i = 0; i < 26; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, transparent: true, fog: false, depthWrite: false, opacity: .85 })); const a = rnd() * 6.28, r = 9000 + rnd() * 12000; s.position.set(CM.W / 2 + Math.cos(a) * r, 4000 + rnd() * 3000, CM.H / 2 + Math.sin(a) * r); s.scale.set(5000 + rnd() * 4000, 1800 + rnd() * 1200, 1); scene.add(s); clouds.push(s); }
    if (XMAS()) { snowMats(M2); const Mk = CM.xmasMarket(); BD.trees = BD.trees.filter(t => Math.hypot(t.x - Mk.x, t.y - Mk.y) > 560); }
    ground(M2); roads(M2); buildings(M2); places(M2); nature(M2); props(M2); mountains();
    if (XMAS()) try { xmasDecor(); } catch (e) { console.warn('Noël 3D', e); }
    try { rideDecor(); } catch (e) { console.warn('héliport 3D', e); }
    for (const p of plugins) try { p.build?.(pctx()); } catch (e) { console.warn('3D plugin', e); }
    // tout ce qu'on a construit devient quelques gros objets
    const MAT = k => {
      if (M2[k]) return M2[k];
      if (k.startsWith('f:')) { const [, kind, col] = k.split(':'); return facade2(kind, col); }
      if (k.startsWith('s:')) return material(+k.slice(2), 1, 1);
      if (k.startsWith('c:')) return (M2[k] = STD({ color: k.slice(2), roughness: .6 }));
      if (k.startsWith('n:')) return (M2[k] = new THREE.MeshBasicMaterial({ color: k.slice(2), toneMapped: false }));
      if (k.startsWith('shop:')) { const [nm, ic, col] = A.SHOP_TYPES[+k.slice(5)] || ['Boutique', '🏪', '#ff4fd8']; return (M2[k] = storefront(nm, ic, col)); }
      return M2.dark;
    };
    for (const [k, g] of B) { const flat = k === 'asph' || k === 'white' || k === 'yellow' || k === 'walk' || k.startsWith('land') || k === 'sand' || k === 'pave' || k === 'concrete' || k === 'water'; g.mesh(MAT(k.replace(/^land\d*$/, 'land')), !flat && k !== 'n:', true); }
    B.clear();
    for (const b of BD.buildings) addWall(b.x, b.y, b.w + 8, b.d + 8, b.ang, (b.floors || 1) * FLOOR + 40);
    pmrem = new THREE.PMREMGenerator(R);
    sky(true);
  }
  // ==================== 🎄 NOËL : la neige, les guirlandes, le sapin géant, le marché, les bonshommes de neige, le traîneau, les cadeaux ====================
  const XMAS = () => { try { if (localStorage.getItem('lc_xmas_force') === '0') return false; if (localStorage.getItem('lc_xmas_force') === '1') return true; } catch (e) {} return !!window.LC?.site?.xmas || new Date().getMonth() === 11; };
  function snowTex(base = '#f4f8ff') { const [c, g] = cnv(256, 256); g.fillStyle = base; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { const v = 225 + Math.random() * 30 | 0; g.fillStyle = `rgba(${v - 12},${v - 4},${v},${.25 + Math.random() * .35})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3); } return tex(c); }
  function snowMats(M2) {
    const st = snowTex(); st.wrapS = st.wrapT = THREE.RepeatWrapping; st.repeat.set(1 / 300, 1 / 300);
    M2.land = STD({ map: st, color: 0xffffff, roughness: .95 }); M2.grassM = STD({ color: 0xeef4ff, roughness: .95 });
    const rt = snowTex('#eef3fb'); rt.wrapS = rt.wrapT = THREE.RepeatWrapping; M2.tile = STD({ map: rt, color: 0xffffff, roughness: .85 }); M2.flat = STD({ map: rt, color: 0xf2f6ff, roughness: .9 });
    M2.hedge = STD({ color: 0xdfe9e0, roughness: 1 });
  }
  let snowPts = null, sleigh = null, xLights = [], xmasTwinkle = 0;
  const XCOLS = [0xff2d3a, 0xffd23f, 0x2bff88, 0x38e8ff, 0xff4fd8, 0xffffff];
  function lights(pos, size = 3.4) { // des petites ampoules de toutes les couleurs (une seule pièce pour toute la Ville)
    if (!pos.length) return null; const im = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), pos.length), q = new THREE.Object3D(), col = new THREE.Color();
    pos.forEach((p, i) => { q.position.set(p[0], p[1], p[2]); q.updateMatrix(); im.setMatrixAt(i, q.matrix); im.setColorAt(i, col.setHex(XCOLS[(i + (p[3] || 0)) % XCOLS.length])); });
    im.frustumCulled = false; scene.add(im); xLights.push(im); return im; }
  function xmasDecor() {
    const P = CM.PLAZA, T = CM.xmasTree(), ST = (c, o = {}) => STD({ color: c, roughness: .7, ...o }), q = new THREE.Object3D();
    // 💡 des guirlandes sur toutes les maisons et les commerces (sous le toit, côté rue), et des couronnes aux lampadaires
    const L = [];
    for (const b of BD.buildings) { if (!['house', 'villa', 'shop', 'deco', 'flat'].includes(b.type) && b.style !== 'station') continue;
      const [fx, fz] = front(b), c = Math.cos(b.ang), s = Math.sin(b.ang), h = Math.min(9, b.floors || 1) * FLOOR - 6, n = Math.max(4, Math.round(b.w / 28));
      for (let k = 0; k <= n; k++) { const u = -b.w / 2 + k * b.w / n, sag = Math.sin(k / n * Math.PI * Math.min(6, n / 3)) * 6; L.push([b.x + c * u + fx * (b.d / 2 + 5), h - Math.abs(sag), b.y + s * u + fz * (b.d / 2 + 5), b.x | 0]); } }
    lights(L, 5.5);
    const wreathG = new THREE.TorusGeometry(14, 4.5, 6, 14), wreaths = new THREE.InstancedMesh(wreathG, ST(0x1f6b34), BD.lamps.length), bows = new THREE.InstancedMesh(new THREE.BoxGeometry(10, 8, 3), ST(0xd0142c), BD.lamps.length);
    BD.lamps.forEach((l, i) => { q.position.set(l.x, 150, l.y); q.rotation.set(0, -l.ang, 0); q.updateMatrix(); wreaths.setMatrixAt(i, q.matrix); q.position.y = 162; q.updateMatrix(); bows.setMatrixAt(i, q.matrix); });
    wreaths.frustumCulled = bows.frustumCulled = false; scene.add(wreaths, bows);
    // 🎄 le grand sapin de la place, avec ses boules, sa guirlande et son étoile
    const tree = new THREE.Group(); tree.position.set(T.x, 26, T.y);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(18, 24, 70, 10), ST(0x5a3a1e)); trunk.position.y = 35; tree.add(trunk);
    const green = ST(0x1d6b3a, { roughness: .9 });
    for (let k = 0; k < 6; k++) { const r = 150 - k * 22, h = 150, cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 18), green); cone.position.y = 70 + k * 85 + h / 2; cone.castShadow = SH; tree.add(cone); const sn = new THREE.Mesh(new THREE.ConeGeometry(r * .7, 24, 18, 1, true), ST(0xffffff)); sn.position.y = 70 + k * 85 + h - 12; tree.add(sn); }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(30, 0), new THREE.MeshBasicMaterial({ color: 0xffe36e, toneMapped: false })); star.position.y = 70 + 5 * 85 + 175; star.scale.set(1, 1.3, .4); tree.add(star); tree.userData.star = star;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => { const [c, g] = cnv(128, 128); const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64); gr.addColorStop(0, 'rgba(255,240,160,1)'); gr.addColorStop(1, 'rgba(255,220,100,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return tex(c); })(), transparent: true, depthWrite: false, toneMapped: false })); glow.scale.set(220, 220, 1); glow.position.copy(star.position); tree.add(glow);
    scene.add(tree); xmasTree3d = tree;
    const balls = [], tl = [];
    for (let i = 0; i < 140; i++) { const y = 116 + Math.random() * 560, r = Math.max(10, 150 - (y - 96) * .24) * .92, a = Math.random() * 6.28; balls.push([T.x + Math.cos(a) * r, y, T.y + Math.sin(a) * r, i]); }
    for (let i = 0; i < 360; i++) { const y = 106 + i * 1.65, r = Math.max(6, 150 - (y - 96) * .24) * .96, a = i * .42; tl.push([T.x + Math.cos(a) * r, y, T.y + Math.sin(a) * r, i]); }
    lights(balls, 9); lights(tl, 3);
    // les cadeaux au pied du sapin (décor)
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28 + .3, r = 120 + (i % 3) * 22, w = 26 + (i % 4) * 8, g = gift(XCOLS[i % 5], w); g.position.set(T.x + Math.cos(a) * r, 26, T.y + Math.sin(a) * r); g.rotation.y = a; scene.add(g); }
    // 🎪 le marché de Noël : deux rangées de chalets face à face (près de la mer, loin des routes), une arche lumineuse à l'entrée
    { const Mk = CM.xmasMarket(), STALLS = ['🍷 VIN CHAUD', '🥞 CRÊPES', '🍪 PAIN D\'ÉPICES', '🧸 JOUETS', '🌰 MARRONS', '☕ CHOCOLAT CHAUD', '🎅 PÈRE NOËL', '🍬 BONBONS'];
      STALLS.forEach((name, k) => { const row = k < 4 ? -1 : 1, x = Mk.x - 330 + (k % 4) * 220, z = Mk.y + row * 150, ang = row < 0 ? 0 : Math.PI; // la façade regarde l'allée du milieu
        box(x, z, 0, 160, 100, 95, ang, 'wood', null); roof(x, z, 100, 160, 95, ang, 46, 'tile', 'wood');
        const [fx, fz] = [Math.sin(ang), -Math.cos(ang)]; box(x + fx * 52, z + fz * 52, 0, 160, 48, 14, ang, 'c:#6b4a2c', 'c:#8a6440');
        signAt(name, '#ffd23f', x + fx * 56, z + fz * 56, 122, ang, 150, 30); addWall(x, z, 170, 110, ang, 150);
        const pts = []; for (let m = 0; m <= 10; m++) pts.push([x - 80 + m * 16, 98 - Math.sin(m / 10 * Math.PI) * 6, z + fz * 50, m]); lights(pts, 2.8); });
      // l'arche de l'entrée et des guirlandes au-dessus de l'allée
      for (const sd of [-1, 1]) box(Mk.x - 470, Mk.y + sd * 80, 0, 16, 230, 16, 0, 'wood', 'wood');
      box(Mk.x - 470, Mk.y, 228, 16, 16, 180, 0, 'wood', 'wood'); { signAt('🎄 MARCHÉ DE NOËL', '#ff2d3a', Mk.x - 478, Mk.y, 200, -Math.PI / 2, 230, 44); }
      for (let r = 0; r < 4; r++) { const pts = []; for (let m = 0; m <= 30; m++) { const t2 = m / 30; pts.push([Mk.x - 440 + t2 * 900, 190 - Math.sin(t2 * Math.PI) * 30, Mk.y - 90 + r * 60, m + r]); } lights(pts, 3.2); }
      // un petit sapin au bout de l'allée
      const st2 = new THREE.Group(); st2.position.set(Mk.x + 520, 0, Mk.y); for (let m = 0; m < 4; m++) { const cone = new THREE.Mesh(new THREE.ConeGeometry(80 - m * 16, 110, 14), ST(0x1d6b3a, { roughness: .9 })); cone.position.y = 40 + m * 60 + 55; st2.add(cone); } scene.add(st2); addWall(Mk.x + 520, Mk.y, 140, 140, 0, 300);
      const lt = []; for (let m = 0; m < 120; m++) { const y = 50 + m * 2.2, r = Math.max(5, 80 - (y - 40) * .25), a = m * .5; lt.push([Mk.x + 520 + Math.cos(a) * r, y, Mk.y + Math.sin(a) * r, m]); } lights(lt, 3);
      for (const [dx, dz] of [[-200, 0], [200, 0], [380, -70]]) scene.add(snowman(Mk.x + dx, Mk.y + dz, Math.random() * 6.28)); }
    // ⛄ des bonshommes de neige dans les jardins et les parcs
    const parks = BD.trees.filter((t, i) => t.kind !== 'palm' && i % 23 === 0).slice(0, 40);
    for (const t of parks) { const x = t.x + 70, z = t.y + 30, n = CM.roadNear(x, z); if (!CM.walk(x, z) || CM.inWater(x, z) || (n && n.e < CM.SW + 40) || wallAt(x, z)) continue; scene.add(snowman(x, z, Math.random() * 6.28)); }
    // 🍭 des sucres d'orge le long des trottoirs
    const caneT = (() => { const [c, g] = cnv(32, 128); for (let y = 0; y < 128; y += 16) { g.fillStyle = (y / 16) % 2 ? '#ffffff' : '#e0102c'; g.beginPath(); g.moveTo(0, y); g.lineTo(32, y + 8); g.lineTo(32, y + 16); g.lineTo(0, y + 8); g.fill(); } const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 4); return t; })();
    const caneM = STD({ map: caneT, roughness: .4 }), poleG = new THREE.CylinderGeometry(4, 4, 110, 8), hookG = new THREE.TorusGeometry(13, 4, 6, 10, Math.PI);
    const cl = BD.lamps.filter((l, i) => { if (i % 3 !== 1) return false; const x = l.x - Math.cos(l.ang) * 36, z = l.y - Math.sin(l.ang) * 36, n = CM.roadNear(x, z); return !n || n.e > 8; }), poles = new THREE.InstancedMesh(poleG, caneM, cl.length), hooks = new THREE.InstancedMesh(hookG, caneM, cl.length);
    cl.forEach((l, i) => { const x = l.x - Math.cos(l.ang) * 36, z = l.y - Math.sin(l.ang) * 36; q.position.set(x, 55, z); q.rotation.set(0, -l.ang, 0); q.updateMatrix(); poles.setMatrixAt(i, q.matrix); q.position.set(x + 13 * Math.cos(-l.ang), 110, z + 13 * Math.sin(-l.ang)); q.updateMatrix(); hooks.setMatrixAt(i, q.matrix); });
    poles.frustumCulled = hooks.frustumCulled = false; scene.add(poles, hooks);
    // ❄️ la neige qui tombe (autour de moi)
    const N = mobile() ? 1500 : 3200, g = new THREE.BufferGeometry(), arr = new Float32Array(N * 3); for (let i = 0; i < N; i++) { arr[i * 3] = (Math.random() - .5) * 3200; arr[i * 3 + 1] = Math.random() * 1400; arr[i * 3 + 2] = (Math.random() - .5) * 3200; }
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const fl = (() => { const [c, x] = cnv(32, 32); const gr = x.createRadialGradient(16, 16, 1, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); return tex(c); })();
    snowPts = new THREE.Points(g, new THREE.PointsMaterial({ size: 9, map: fl, transparent: true, depthWrite: false, opacity: .9 })); snowPts.frustumCulled = false; scene.add(snowPts);
    // 🛷 le traîneau du Père Noël qui fait le tour de la Ville
    sleigh = new THREE.Group(); const red = ST(0xc8102e), gold = ST(0xd4a24a, { metalness: .8, roughness: .3 }), brown = ST(0x6b4423);
    const body = new THREE.Mesh(new THREE.BoxGeometry(120, 40, 60), red); body.position.y = 30; sleigh.add(body); for (const sd of [-1, 1]) { const run = new THREE.Mesh(new THREE.BoxGeometry(150, 5, 5), gold); run.position.set(0, 2, sd * 26); sleigh.add(run); }
    const santa = new THREE.Mesh(new THREE.SphereGeometry(22, 12, 10), red); santa.position.set(-15, 70, 0); sleigh.add(santa); const face = new THREE.Mesh(new THREE.SphereGeometry(11, 10, 8), ST(0xf3c9a5)); face.position.set(-15, 100, 0); sleigh.add(face);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(11, 26, 10), red); hat.position.set(-15, 120, 0); sleigh.add(hat); const beard = new THREE.Mesh(new THREE.SphereGeometry(10, 10, 8), ST(0xffffff)); beard.position.set(-5, 92, 0); sleigh.add(beard);
    const sack = new THREE.Mesh(new THREE.SphereGeometry(26, 10, 8), brown); sack.position.set(35, 60, 0); sleigh.add(sack);
    for (let k = 0; k < 4; k++) { const d = new THREE.Group(); const b2 = new THREE.Mesh(new THREE.BoxGeometry(60, 26, 22), brown); b2.position.y = 40; d.add(b2); const hd = new THREE.Mesh(new THREE.BoxGeometry(18, 22, 16), brown); hd.position.set(36, 60, 0); d.add(hd);
      if (k === 0) { const nose = new THREE.Mesh(new THREE.SphereGeometry(5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false })); nose.position.set(47, 60, 0); d.add(nose); }
      for (const sd of [-1, 1]) { const an = new THREE.Mesh(new THREE.BoxGeometry(3, 22, 3), gold); an.position.set(36, 80, sd * 7); an.rotation.z = sd * .3; d.add(an); } d.position.set(110 + (k >> 1) * 80, 0, (k % 2 ? 1 : -1) * 22); sleigh.add(d); }
    sleigh.scale.setScalar(1.6); scene.add(sleigh);
  }
  let xmasTree3d = null;
  function gift(color, w = 30) { const g = new THREE.Group(), m = STD({ color, roughness: .45 }), rib = STD({ color: 0xffd23f, roughness: .3, metalness: .4 });
    const bx = new THREE.Mesh(new THREE.BoxGeometry(w, w * .8, w), m); bx.position.y = w * .4; g.add(bx);
    for (const r of [0, Math.PI / 2]) { const rb = new THREE.Mesh(new THREE.BoxGeometry(w + 1, w * .8 + 1, w * .16), rib); rb.position.y = w * .4; rb.rotation.y = r; g.add(rb); }
    for (const sd of [-1, 1]) { const bow = new THREE.Mesh(new THREE.TorusGeometry(w * .16, w * .05, 6, 10), rib); bow.position.set(sd * w * .14, w * .86, 0); bow.rotation.y = Math.PI / 2; g.add(bow); } return g; }
  function snowman(x, z, a) { const g = new THREE.Group(), W = STD({ color: 0xffffff, roughness: .9 }), B = STD({ color: 0x111111 });
    for (const [r, y] of [[32, 30], [24, 82], [17, 122]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), W); s.position.y = y; s.castShadow = SH; g.add(s); }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(3.5, 18, 8), STD({ color: 0xff7a1a })); nose.rotation.x = Math.PI / 2; nose.position.set(0, 122, 24); g.add(nose);
    for (const sd of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(2.6, 6, 4), B); e.position.set(sd * 6, 128, 15); g.add(e); }
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 20, 12), B); hat.position.y = 145; g.add(hat); const brim = new THREE.Mesh(new THREE.CylinderGeometry(19, 19, 3, 14), B); brim.position.y = 136; g.add(brim);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(17, 4, 6, 14), STD({ color: 0xd0142c })); scarf.rotation.x = Math.PI / 2; scarf.position.y = 104; g.add(scarf);
    g.position.set(x, 0, z); g.rotation.y = a; return g; }
  function xmasStep(t, dt) {
    if (snowPts) { const a = snowPts.geometry.attributes.position, p = a.array, cx = camera.position.x, cz = camera.position.z;
      for (let i = 0; i < p.length; i += 3) { p[i + 1] -= dt * (60 + (i % 7) * 9); p[i] += Math.sin(t + i) * dt * 8; if (p[i + 1] < 0) { p[i + 1] = 1400; p[i] = (Math.random() - .5) * 3200; p[i + 2] = (Math.random() - .5) * 3200; } }
      a.needsUpdate = true; snowPts.position.set(cx, 0, cz); }
    if (sleigh) { const P = CM.PLAZA, a = t * .06, R0 = 3200; sleigh.position.set(P.x + Math.cos(a) * R0, 1100 + Math.sin(t * .7) * 60, P.y + Math.sin(a) * R0); sleigh.rotation.y = -a - Math.PI / 2 + Math.PI; }
    if (xmasTree3d) xmasTree3d.userData.star.rotation.y = t * .8;
    if (t - xmasTwinkle > .6 && xLights.length) { xmasTwinkle = t; const col = new THREE.Color(), k = Math.floor(t / .6); for (const im of xLights) { const n = im.count; for (let j = 0; j < Math.min(n, 400); j++) { const i = Math.floor(Math.random() * n); im.setColorAt(i, col.setHex((i + k) % 5 === 0 ? 0x332211 : XCOLS[(i + k) % XCOLS.length])); } im.instanceColor.needsUpdate = true; } }
    xmasGiftsStep(t, dt);
  }
  // 🎁 les cadeaux cachés dans la Ville (de nouveaux chaque jour) et le gros cadeau du sapin
  let gifts = [], giftsAt = -999, giftBusy = false, giftHud = null;
  async function xmasGiftsLoad() { try { const d = await api('/api/xmas'); if (!d.live) return; for (const g of gifts) scene.remove(g.g); gifts = d.gifts.filter(g => !d.opened.includes(g.i)).map(g => { const o = gift(g.big ? 0xd0142c : XCOLS[g.i % 5], g.big ? 70 : 34); o.position.set(g.x, 0, g.y); scene.add(o); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => { const [c, x] = cnv(64, 64); x.font = '48px "Noto Color Emoji", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('✨', 32, 36); return tex(c); })(), transparent: true, depthWrite: false })); sp.scale.set(50, 50, 1); sp.position.y = g.big ? 120 : 70; o.add(sp); return { ...g, g: o }; });
    renderGiftHud(d); } catch (e) {} }
  function renderGiftHud(d) { const root = window.Island?.root?.(); if (!root) return; if (!giftHud || !root.contains(giftHud)) { giftHud = el('button', { class: 'btn c3-gifts', title: 'Les cadeaux de Noël cachés dans la Ville', onclick: () => giftHelp() }); root.append(giftHud); }
    giftHud.textContent = `🎁 ${d.found}/${d.total}`; giftHud.dataset.found = d.found; giftHud.dataset.total = d.total; }
  function giftHelp() { const m = A.players.get(A.me); const left = gifts.filter(g => !g.big).sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y)), big = gifts.find(g => g.big);
    const close = modal(el('h3', {}, '🎁 Les cadeaux de Noël'), el('p', { class: 'help' }, 'Chaque jour de décembre, des cadeaux sont cachés dans la Ville : marche (ou roule) jusqu\'à eux pour les ouvrir ! Et au pied du grand sapin de la place, un gros cadeau t\'attend une fois par jour.'),
      el('p', {}, `🎁 Trouvés aujourd'hui : ${giftHud?.dataset.found || 0} / ${giftHud?.dataset.total || 0}`),
      left[0] ? el('button', { class: 'btn btn-primary', style: 'width:100%', onclick: () => { close(); gpsPoint({ x: left[0].x, y: left[0].y, name: 'Un cadeau caché', icon: '🎁' }); toast('🎁 Le GPS te guide vers le cadeau le plus proche !'); } }, `📍 Le cadeau le plus proche (${Math.round(Math.hypot(left[0].x - m.x, left[0].y - m.y) / 24)} m)`) : el('p', { class: 'help' }, '🎉 Tu as trouvé tous les cadeaux cachés d\'aujourd\'hui ! Reviens demain.'),
      big ? el('button', { class: 'btn', style: 'width:100%;margin-top:6px', onclick: () => { close(); gpsPoint({ x: big.x, y: big.y + 260, name: 'Le grand sapin', icon: '🎄' }); } }, '🎄 Le gros cadeau du sapin (sur la place)') : null,
      el('button', { class: 'btn', style: 'width:100%;margin-top:6px', onclick: () => { close(); const Mk = CM.xmasMarket(); gpsPoint({ x: Mk.x - 560, y: Mk.y, name: 'Le marché de Noël', icon: '🎪' }); } }, '🎪 Aller au marché de Noël')); }
  function xmasGiftsStep(t, dt) {
    if (!gifts.length && t - giftsAt > 60) { giftsAt = t; xmasGiftsLoad(); }
    const m = A.players.get(A.me); if (!m) return;
    for (const g of gifts) { g.g.rotation.y += dt * (g.big ? .4 : 1.2); g.g.position.y = Math.abs(Math.sin(t * 2 + g.i)) * (g.opening ? 0 : 8);
      if (g.opening) { const k = (t - g.opening) / .6; g.g.scale.setScalar(1 + k * 1.5); if (k > 1) { scene.remove(g.g); g.gone = true; } continue; }
      if (!giftBusy && Math.hypot(m.x - g.x, m.y - g.y) < (g.big ? 290 : 110)) openGift(g, t); }
    if (gifts.some(g => g.gone)) gifts = gifts.filter(g => !g.gone);
  }
  async function openGift(g, t) { giftBusy = true; try { const m = A.players.get(A.me); const r = await api('/api/xmas/open', { method: 'POST', body: { i: g.i, x: m.x, y: m.y } }); g.opening = t;
      try { window.LC?.confetti?.(['🎁', '🎄', '⭐', '❄️']); } catch (e) {} toast(r.msg); try { if (r.coins != null) { state.me.coins = r.coins; window.Shop?.counter?.(); } } catch (e) {} renderGiftHud(r); if (gps?.name === 'Un cadeau caché') gpsStop(); }
    catch (e) { g.opening = t; toast(e.message); } finally { setTimeout(() => { giftBusy = false; }, 800); } }
  // ==================== 🌩️ LA MÉTÉO EN DIRECT : pluie, orage (éclairs et tonnerre), grand vent, brouillard, arc-en-ciel, neige,
  // et la nuit par beau temps : aurores boréales et étoiles filantes. Parfois une trombe d'eau au large. (La même pour tout le monde.)
  const WT = () => window.Weather?.type?.() || 'soleil';
  let wType = '', rainPts = null, windPts = null, rainbow = null, aurora = null, spout = null, boltLine = null, flashAt = -1, nextBolt = 0, stars = [], nextStar = 0, flashEl = null;
  function weatherLight() { if (!scene || !scene.fog) return; const t = WT(), dark = { pluie: .55, orage: .38, nuageux: .8, brouillard: .7, vent: .8, neige: .75 }[t] || 1;
    hemi.intensity *= .6 + dark * .4; sun.intensity *= dark; if ('environmentIntensity' in scene) scene.environmentIntensity = .35 + dark * .65; R.toneMappingExposure *= .75 + dark * .25;
    if (dark < .9) { const n = A.nightLevel(), gray = new THREE.Color(t === 'brouillard' ? '#b9c0c8' : t === 'orage' ? '#3c4350' : '#6b7480').lerp(new THREE.Color('#0b0f1c'), n); scene.background = gray; scene.fog.color.copy(gray); dome.visible = false; sunDisc.visible = false; for (const cl of clouds) cl.visible = false; }
    if (t === 'brouillard') { scene.fog.near = 200; scene.fog.far = 3200; scene.fog.color.set('#c9ced6'); } else if (t === 'pluie' || t === 'orage') { scene.fog.near = 600; scene.fog.far = 9000; scene.fog.color.lerp(new THREE.Color('#5d6673'), .6); } }
  function thunder(delay) { try { const C = new (window.AudioContext || window.webkitAudioContext)(), t = C.currentTime + delay, n = C.sampleRate * 3.2, b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); let v = 0; for (let i = 0; i < n; i++) { v = v * .985 + (Math.random() * 2 - 1) * .015; d[i] = v * 9 * Math.pow(1 - i / n, 1.5) * (i < C.sampleRate * .15 ? 1.6 : 1); }
    const s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(); f.type = 'lowpass'; f.frequency.value = 380; g.gain.value = .9; s.buffer = b; s.connect(f).connect(g).connect(C.destination); s.start(t); setTimeout(() => C.close(), (delay + 4) * 1000); } catch (e) {} }
  function particles(n, size, col, op) { const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = (Math.random() - .5) * 2600; a[i * 3 + 1] = Math.random() * 1200; a[i * 3 + 2] = (Math.random() - .5) * 2600; } g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size, color: col, transparent: true, opacity: op, depthWrite: false })); p.frustumCulled = false; scene.add(p); return p; }
  function weatherBuild(t) {
    for (const o of [rainPts, windPts, rainbow, aurora, spout]) if (o) scene.remove(o); rainPts = windPts = rainbow = aurora = spout = null;
    if (t === 'pluie' || t === 'orage') { // la pluie : des traits qui tombent vite
      const n = mobile() ? 1800 : 4200, g = new THREE.BufferGeometry(), a = new Float32Array(n * 6); for (let i = 0; i < n; i++) { const x = (Math.random() - .5) * 2400, y = Math.random() * 1100, z = (Math.random() - .5) * 2400; a.set([x, y, z, x + 3, y - 26, z], i * 6); }
      g.setAttribute('position', new THREE.BufferAttribute(a, 3)); rainPts = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xdcecff, transparent: true, opacity: t === 'orage' ? .8 : .65, fog: false })); rainPts.frustumCulled = false; scene.add(rainPts); }
    if (t === 'vent' || t === 'orage') windPts = particles(mobile() ? 260 : 600, 7, 0xc8b890, .75); // des feuilles et de la poussière qui volent
    if (t === 'arcenciel' || t === 'pluie') { // l'arc-en-ciel au-dessus de la mer
      rainbow = new THREE.Group(); ['#ff2d3a', '#ff8a1f', '#ffe14d', '#2bd46a', '#2fa8ff', '#5b4dff', '#a64dff'].forEach((c, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(5200 - i * 90, 45, 6, 80, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: t === 'pluie' ? .16 : .34, depthWrite: false, fog: false })); rainbow.add(m); });
      rainbow.position.set(CM.W / 2, -300, CM.coastY(CM.W / 2) + 4500); scene.add(rainbow); }
    if (t === 'orage' || t === 'vent') { // 🌪️ une trombe d'eau au large
      spout = new THREE.Group(); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(260 - i * 60, 40 + i * 10, 2600, 18, 1, true), new THREE.MeshBasicMaterial({ color: 0x9aa7b4, transparent: true, opacity: .22 - i * .05, side: THREE.DoubleSide, depthWrite: false })); m.position.y = 1300; spout.add(m); }
      spout.position.set(CM.W * (.3 + Math.random() * .4), 0, CM.coastY(CM.W / 2) + 3200); scene.add(spout); setTimeout(() => toast('🌪️ Une trombe d\'eau tourbillonne au large ! Regarde vers la mer'), 2500); }
  }
  function auroraMesh() { const g = new THREE.Group(), [c, x] = cnv(512, 128), gr = x.createLinearGradient(0, 128, 0, 0); gr.addColorStop(0, 'rgba(60,255,160,.85)'); gr.addColorStop(.45, 'rgba(60,255,200,.35)'); gr.addColorStop(1, 'rgba(160,80,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(255,255,255,${Math.random() * .15})`; x.fillRect(Math.random() * 512, 0, 2 + Math.random() * 6, 128); } const t = tex(c); t.wrapS = THREE.RepeatWrapping;
    for (let k = 0; k < 3; k++) { const geo = new THREE.PlaneGeometry(26000, 3200, 60, 1), p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) / 2600 + k) * 1600); const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
      m.position.set(CM.W / 2, 7000 + k * 900, CM.coastY(CM.W / 2) - 9000 - k * 1400); m.rotation.x = -.25; g.add(m); } return g; }
  function weatherStep(t, dt) {
    const ty = WT(); if (ty !== wType) { wType = ty; weatherBuild(ty); sky(true); }
    const cx = camera.position.x, cz = camera.position.z;
    if (rainPts) { const a = rainPts.geometry.attributes.position, p = a.array, sp = (wType === 'orage' ? 1500 : 1100) * dt; for (let i = 0; i < p.length; i += 6) { p[i + 1] -= sp; p[i + 4] -= sp; if (p[i + 4] < 0) { const y = 1100 + Math.random() * 100; p[i + 4] = y - 26; p[i + 1] = y; } } a.needsUpdate = true; rainPts.position.set(cx, 0, cz); }
    if (windPts) { const a = windPts.geometry.attributes.position, p = a.array; for (let i = 0; i < p.length; i += 3) { p[i] += dt * (500 + (i % 9) * 40); p[i + 1] += Math.sin(t * 3 + i) * dt * 40 - dt * 20; if (p[i] > 1300) p[i] = -1300; if (p[i + 1] < 0) p[i + 1] = 900; } a.needsUpdate = true; windPts.position.set(cx, 0, cz); }
    if (spout) { spout.rotation.y += dt * 1.6; spout.children.forEach((m, i) => { m.scale.x = m.scale.z = 1 + Math.sin(t * 2 + i) * .08; }); }
    // ⚡ l'orage : un éclair, un flash, puis le tonnerre
    if (wType === 'orage' && t > nextBolt) { nextBolt = t + 5 + Math.random() * 9; flashAt = t;
      const x0 = cx + (Math.random() - .5) * 6000, z0 = cz - 3000 - Math.random() * 5000, pts = []; let x = x0, y = 4200; while (y > 0) { pts.push(x, y, z0); x += (Math.random() - .5) * 260; y -= 160 + Math.random() * 220; pts.push(x, Math.max(0, y), z0); }
      if (boltLine) scene.remove(boltLine); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); boltLine = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xeaf4ff, fog: false, toneMapped: false })); scene.add(boltLine);
      if (!flashEl) { flashEl = el('div', { class: 'c3-flash' }); window.Island.root()?.append(flashEl); } flashEl.classList.remove('on'); void flashEl.offsetWidth; flashEl.classList.add('on'); thunder(.6 + Math.random() * 1.6); }
    if (boltLine && t - flashAt > .25) { scene.remove(boltLine); boltLine = null; }
    // 🌌 la nuit par beau temps : aurores boréales et étoiles filantes
    const n = A.nightLevel(), clear = ['soleil', 'eclaircies', 'neige'].includes(wType);
    if (n > .6 && clear) { if (!aurora) { aurora = auroraMesh(); scene.add(aurora); } aurora.children.forEach((m, i) => { m.material.map.offset.x = t * (.006 + i * .003); m.material.opacity = (.35 + Math.sin(t * .4 + i) * .2) * Math.min(1, (n - .6) * 3); }); }
    else if (aurora) { scene.remove(aurora); aurora = null; }
    if (n > .6 && clear && t > nextStar) { nextStar = t + 3 + Math.random() * 8; const x = cx + (Math.random() - .5) * 8000, y = 3500 + Math.random() * 2500, z = cz - 6000 - Math.random() * 6000, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x, y, z, x - 500, y - 240, z], 3));
      const L = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, fog: false, toneMapped: false })); scene.add(L); stars.push({ L, t0: t, dx: -2600, dy: -1250 }); }
    for (let i = stars.length - 1; i >= 0; i--) { const s = stars[i], k = (t - s.t0) / .9; if (k > 1) { scene.remove(s.L); stars.splice(i, 1); continue; } s.L.position.set(s.dx * k, s.dy * k, 0); s.L.material.opacity = 1 - k; }
    if (wType === 'neige' && !snowPts && !XMAS()) { snowPts = particles(mobile() ? 1500 : 3200, 9, 0xffffff, .9); }
  }
  function addWall(x, y, w, d, ang, h = 400) {
    const o = { x, y, w, d, c: Math.cos(ang), s: Math.sin(ang), h, r: Math.hypot(w, d) / 2 }; OBB.push(o);
    for (let i = Math.floor((x - o.r) / OC); i <= Math.floor((x + o.r) / OC); i++) for (let j = Math.floor((y - o.r) / OC); j <= Math.floor((y + o.r) / OC); j++) { const k = okey(i, j); if (!obbGrid.has(k)) obbGrid.set(k, []); obbGrid.get(k).push(o); }
  }
  // dans un mur ? (renvoie le mur, pour connaître sa hauteur)
  function wallAt(x, y) { const L = obbGrid.get(okey(Math.floor(x / OC), Math.floor(y / OC))); if (!L) return null; for (const o of L) { const dx = x - o.x, dy = y - o.y, u = dx * o.c + dy * o.s, v = -dx * o.s + dy * o.c; if (Math.abs(u) < o.w / 2 && Math.abs(v) < o.d / 2) return o; } return null; }

  // 🌱 le sol : la terre (de chaque côté de la rivière), le sable, les pavés du centre, l'eau
  function ground(M2) {
    const off = (pts, d) => pts.map((p, i) => { const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)]; let tx = q[0] - o[0], ty = q[1] - o[1]; const L = Math.hypot(tx, ty) || 1; return [p[0] - ty / L * d, p[1] + tx / L * d]; });
    const RV = CM.RIVER, west = off(RV.pts, RV.w / 2), east = off(RV.pts, -RV.w / 2), BIG = 9000, cy = x => CM.coastY(x) + 60;
    const cutAtSea = l => { const o = []; for (const p of l) { if (p[1] > cy(p[0]) - 10) break; o.push(p); } return o; };
    const wb = cutAtSea(west), eb = cutAtSea(east);
    const shapeOf = (pts, holes = []) => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1]))); for (const h of holes) s.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], -p[1])))); const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < P.count; i++) uv.setXY(i, P.getX(i), P.getZ(i)); return g; };
    const coast = (x0, x1, step = 200) => { const o = []; const n = Math.ceil(Math.abs(x1 - x0) / step); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; o.push([x, cy(x)]); } return o; };
    const L = CM.LAKE, lake = []; for (let i = 0; i < 64; i++) { const a = -i / 64 * Math.PI * 2; lake.push([L.x + Math.cos(a) * L.rx, L.y + Math.sin(a) * L.ry]); }
    const W0 = [[-BIG, -BIG], [wb[0][0], -BIG], ...wb, ...coast(wb[wb.length - 1][0], -BIG)];
    const E0 = [[CM.W + BIG, -BIG], [eb[0][0], -BIG], ...eb, ...coast(eb[eb.length - 1][0], CM.W + BIG)];
    gb('land').geom(shapeOf(W0)); gb('land').geom(shapeOf(E0, [lake]));
    // 🏖️ le sable, entre le front de mer et la mer
    const od = CM.ROADS.find(r => r.name === 'Ocean Drive'), edge = off(od.pts, od.w / 2 + CM.SW).filter(p => p[0] > -BIG);
    const rx = CM.BRIDGES.find(b => CM.ROADS[b.road] === od)?.x ?? 7400;
    const sandW = edge.filter(p => p[0] < rx - RV.w / 2 - 30), sandE = edge.filter(p => p[0] > rx + RV.w / 2 + 30);
    const sandPoly = (e, x0, x1) => [...e, ...coast(x1, x0, 150)];
    if (sandW.length > 2) { const g = shapeOf(sandPoly([[-BIG, sandW[0][1]], ...sandW], -BIG, sandW[sandW.length - 1][0])); g.translate(0, .25, 0); gb('sand').geom(g); }
    if (sandE.length > 2) { const g = shapeOf(sandPoly([...sandE, [CM.W + BIG, sandE[sandE.length - 1][1]]], sandE[0][0], CM.W + BIG)); g.translate(0, .25, 0); gb('sand').geom(g); }
    // les pavés du centre-ville et le béton de la zone commerciale
    const dt = [[-3520, -2320], [3520, -2320], [3520, 1700], [-3520, 1700]].map(([u, v]) => CM.toW(u, v)); const gd = shapeOf(dt); gd.translate(0, .35, 0); gb('pave').geom(gd);
    const com = [[13500, 2500], [17000, 2850], [18250, 4800], [18150, 6800], [17000, 7350], [15900, 7600], [13700, 7400]].map(([x, y]) => [x * 1.25, y * 1.25]); const gc = shapeOf(com); gc.translate(0, .3, 0); gb('concrete').geom(gc);
    // la grande place (au milieu du rond-point)
    const P = CM.PLAZA, pc = new THREE.CircleGeometry(P.r - 80, 48); pc.rotateX(-Math.PI / 2); pc.translate(P.x, .9, P.y); const uv = pc.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, pc.attributes.position.getX(i), pc.attributes.position.getZ(i)); gb('pave').geom(pc);
    // 🌊 l'eau : la mer jusqu'à l'horizon, la rivière, le lac
    const sea = new THREE.PlaneGeometry(160000, 160000); sea.rotateX(-Math.PI / 2); sea.translate(CM.W / 2, -10, CM.H / 2); const su = sea.attributes.uv; for (let i = 0; i < su.count; i++) su.setXY(i, sea.attributes.position.getX(i), sea.attributes.position.getZ(i)); gb('water').geom(sea);
    // les berges en pierre de la rivière, et la mousse des vagues au bord de la plage
    wall(wb, 0, -12, .5, 'stone'); wall(eb, 0, -12, .5, 'stone');
    const lk = lake.map(p => [p[0], p[1]]); lk.push(lk[0]); wall(lk, 0, -12, .5, 'stone');
    const foam = []; for (let x = -BIG; x < CM.W + BIG; x += 120) foam.push([x, CM.coastY(x) + 40]);
    const [fc, fg] = cnv(64, 256); for (let i = 0; i < 900; i++) { const y = Math.pow(rnd(), 2) * 256; fg.fillStyle = `rgba(255,255,255,${(1 - y / 256) * (.3 + rnd() * .5)})`; fg.beginPath(); fg.arc(rnd() * 64, y, 1 + rnd() * 2.5, 0, 7); fg.fill(); }
    const ft = tex(fc); ft.wrapS = THREE.RepeatWrapping; foamMat = new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false, opacity: .85 });
    const fgb = new GB(); { let s = 0, prev = null; for (let i = 0; i < foam.length; i++) { const p = foam[i]; if (i) s += Math.hypot(p[0] - foam[i - 1][0], p[1] - foam[i - 1][1]); const a = fgb.v(p[0], -8, p[1] - 30, 0, 1, 0, s / 120, 0), b = fgb.v(p[0], -8, p[1] + 170, 0, 1, 0, s / 120, 1); if (prev) fgb.i.push(prev[0], a, prev[1], prev[1], a, b); prev = [a, b]; } }
    const fm = fgb.mesh(foamMat, false, false); if (fm) fm.renderOrder = 1;
  }

  // 🛣️ les routes : l'asphalte, les carrefours, les trottoirs et leurs bordures, les marquages, les passages piétons, les ponts
  function roads(M2) {
    const SW = CM.SW, zebras = [];
    CM.ROADS.forEach((r, k) => {
      const y = .6 + (k % 4) * .12;
      strip(r.pts, -r.w / 2, r.w / 2, y, 'asph', 300, 0);
      const free = freeRanges(r, r.kind === 'hwy' ? 0 : SW);
      if (r.kind !== 'hwy') for (const [a, b] of free) { const p = sub(r, a, b);
        strip(p, r.w / 2, r.w / 2 + SW, 1.6, 'walk', 140, 140); strip(p, -r.w / 2 - SW, -r.w / 2, 1.6, 'walk', 140, 140);
        wall(p, r.w / 2, 0, 1.6, 'curb'); wall(p, -r.w / 2, 0, 1.6, 'curb'); }
      else for (const [a, b] of free) { const p = sub(r, a, b); for (const sd of [-1, 1]) { wall(p, sd * (r.w / 2 + 14), 0, 22, 'metal'); wall(p, sd * (r.w / 2 + 16), 0, 22, 'metal'); } }
      // le terre-plein des boulevards (avec ses palmiers)
      if (r.kind === 'blvd') for (const [a, b] of freeRanges(r, 30)) { const p = sub(r, a, b); strip(p, -16, 16, 2.2, 'c:#5d8a45', 100, 32); wall(p, -16, 0, 2.2, 'curb'); wall(p, 16, 0, 2.2, 'curb'); }
      // les marquages, coupés aux carrefours
      const mk = freeRanges(r, 10), dash = (off, len, gap, wdt, key) => { for (const [a, b] of mk) for (let s = a + 20; s + len < b - 20; s += len + gap) strip(sub(r, s, s + len), off - wdt / 2, off + wdt / 2, y + .05, key, 300, 0); };
      const solid = (off, wdt, key) => { for (const [a, b] of mk) strip(sub(r, a + 10, b - 10), off - wdt / 2, off + wdt / 2, y + .05, key, 300, 0); };
      if (r.kind === 'ring') { solid(r.w / 2 - 12, 5, 'white'); solid(-r.w / 2 + 12, 5, 'white'); dash(0, 50, 50, 5, 'white'); }
      else if (r.kind === 'hwy') { solid(-9, 5, 'yellow'); solid(9, 5, 'yellow'); for (const o of [r.w / 6, r.w / 3]) { dash(o + 4, 110, 140, 5, 'white'); dash(-o - 4, 110, 140, 5, 'white'); } solid(r.w / 2 - 12, 6, 'white'); solid(-r.w / 2 + 12, 6, 'white'); }
      else if (r.kind === 'blvd') { dash(r.w / 4 + 8, 70, 80, 5, 'white'); dash(-r.w / 4 - 8, 70, 80, 5, 'white'); solid(r.w / 2 - 10, 5, 'white'); solid(-r.w / 2 + 10, 5, 'white'); }
      else if (r.kind === 'ave') { solid(-5, 4, 'yellow'); solid(5, 4, 'yellow'); dash(r.w / 4, 70, 80, 5, 'white'); dash(-r.w / 4, 70, 80, 5, 'white'); }
      else { dash(0, 70, 70, 5, 'white'); }
      // les passages piétons de chaque côté des carrefours
      if (r.kind !== 'hwy') for (const J of CM.JUNCTIONS) { const o = sOn(r, J.x, J.y); if (!o || o.d > r.w / 2 + 40) continue;
        for (const sd of [-1, 1]) { const s0 = o.s + sd * (jCut(r, J, o, SW) - SW / 2); if (s0 < 40 || s0 > r.len - 40) continue;
          { const p0 = CM.at(r, s0), pts = [-1, 0, 1].map(k => [p0.x + p0.nx * k * r.w / 2, p0.y + p0.ny * k * r.w / 2]);
            if (pts.some(([x, z]) => CM.ROADS.some(r2 => r2 !== r && (() => { const q = sOn(r2, x, z); return q && q.d < r2.w / 2 + 40; })()))) continue;
            if (zebras.some(([x, z]) => Math.hypot(x - p0.x, z - p0.y) < r.w + 40)) continue; zebras.push([p0.x, p0.y]); }
          const pa = CM.at(r, s0 - 40), pb = CM.at(r, s0 + 40); if (Math.abs(Math.atan2(Math.sin(pa.ang - pb.ang), Math.cos(pa.ang - pb.ang))) > .25) continue; // (pas dans un virage)
          const p0 = CM.at(r, s0); for (let u = -r.w / 2 + 18; u <= r.w / 2 - 30; u += 28) { const cx = p0.x + p0.nx * (u + 7), cz = p0.y + p0.ny * (u + 7); box(cx, cz, y + .02, 64, .12, 14, p0.ang, null, 'white'); } } }
    });
    // les carrefours : l'asphalte par-dessus le croisement
    for (const J of CM.JUNCTIONS) {
      const c2 = new THREE.CircleGeometry(J.r + 4, 40); c2.rotateX(-Math.PI / 2); c2.translate(J.x, 1.15, J.y); const u2 = c2.attributes.uv; for (let i = 0; i < u2.count; i++) u2.setXY(i, c2.attributes.position.getX(i) / 300, c2.attributes.position.getZ(i) / 300); gb('asph').geom(c2);
    }
    // les ponts : le tablier, les garde-corps, les piliers dans l'eau
    for (const b of CM.BRIDGES) {
      const c = Math.cos(b.ang), s = Math.sin(b.ang), r = CM.ROADS[b.road], o = sOn(r, b.x, b.y);
      if (r && o) { const P = sub(r, Math.max(0, o.s - b.len / 2), Math.min(r.len, o.s + b.len / 2)); for (const sd of [-1, 1]) { wall(P, sd * (b.w / 2 - 4), 0, 26, 'trim'); wall(P, sd * (b.w / 2), -14, 1.6, 'stone'); } strip(P, -b.w / 2, b.w / 2, -2, 'stone', 200, 0);
        for (let k = -2; k <= 2; k++) { const q = CM.at(r, o.s + k * b.len / 5); for (const sd of [-1, 1]) box(q.x + q.nx * sd * (b.w / 2 - 10), q.y + q.ny * sd * (b.w / 2 - 10), -60, 30, 58, 30, q.ang, 'stone', null); } continue; }
      box(b.x, b.y, -14, b.len, 14, b.w, b.ang, 'stone', null, { u1: true });
      for (const sd of [-1, 1]) { const ox = -s * sd * (b.w / 2 - 6), oz = c * sd * (b.w / 2 - 6); box(b.x + ox, b.y + oz, 0, b.len, 30, 8, b.ang, 'trim', 'trim', { u1: true }); for (let k = -2; k <= 2; k++) box(b.x + ox + c * k * b.len / 5, b.y + oz + s * k * b.len / 5, -60, 30, 60, 30, b.ang, 'stone', null); }
    }
  }

  // 🏙️ tous les bâtiments
  const hash = s => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
  function buildings(M2) {
    for (const b of BD.buildings) {
      if (b.type === 'place') continue; // à part (chacun le sien)
      const h0 = hash(Math.round(b.x) + ',' + Math.round(b.y)), pickc = l => l[h0 % l.length];
      const [fx, fz] = front(b);
      if (b.type === 'tower') {
        const si = { pierre: 0, brique: 1, beton: 3, pierre2: 4, verre: 7 }[b.style] ?? 2, F = b.floors, podium = F > 8;
        let y = 0, w = b.w, d = b.d;
        if (podium) { box(b.x, b.y, 0, w, FLOOR * 1.4, d, b.ang, 'f:podium:' + NEWSTYLE.podium[0], 'flat', { fl: FLOOR * 1.4 * 2, v0: 0 }); y = FLOOR * 1.4; }
        const tiers = F > 22 ? 3 : F > 12 ? 2 : 1; let left = F - (podium ? 1 : 0);
        for (let t = 0; t < tiers; t++) { const f = t === tiers - 1 ? left : Math.ceil(left * (t === 0 ? .6 : .5)); const hh = f * FLOOR; box(b.x, b.y, y, w, hh, d, b.ang, 's:' + si, 'flat'); box(b.x, b.y, y + hh, w + 6, 5, d + 6, b.ang, 'trim', 'trim'); y += hh + 5; left -= f; w *= .78; d *= .78; if (left <= 0) break; }
        if (F > 18) { box(b.x, b.y, y, w * .5, 40, d * .5, b.ang, 'dark', 'dark'); if (h0 % 3 === 0) { box(b.x, b.y, y + 40, 6, 140, 6, b.ang, 'metal', 'metal'); } if (h0 % 2) box(b.x, b.y, y - 8, w + 2, 4, d + 2, b.ang, 'n:' + pickc(['#38e8ff', '#ff2bd6', '#ffd23f', '#ffffff']), 'n:' + pickc(['#38e8ff', '#ff2bd6', '#ffd23f', '#ffffff'])); }
        else { box(b.x - fx * d * .15, b.y - fz * d * .15, y, w * .22, 14, d * .2, b.ang, 'metal', 'metal'); }
      } else if (b.type === 'deco' || b.type === 'flat') {
        const col = pickc(NEWSTYLE.deco), F = b.floors, h = F * FLOOR;
        box(b.x, b.y, 0, b.w, h, b.d, b.ang, 'f:deco:' + col, 'flat');
        box(b.x, b.y, h, b.w + 8, 10, b.d + 8, b.ang, 'trim', 'trim');
        if (b.type === 'deco') { // la tour centrale de l'hôtel, avec sa bande néon
          box(b.x + fx * (b.d / 2 - 20), b.y + fz * (b.d / 2 - 20), h, b.w * .3, FLOOR * .9, 40, b.ang, 'f:deco:' + col, 'trim');
          box(b.x + fx * (b.d / 2 + 3), b.y + fz * (b.d / 2 + 3), FLOOR, 10, h - FLOOR + FLOOR * .9, 6, b.ang, 'n:' + pickc(['#ff2bd6', '#38e8ff', '#ffd23f', '#ff6a3d', '#7dff6a']), null);
        }
        for (let f = 1; f < F; f++) box(b.x + fx * (b.d / 2 + 8), b.y + fz * (b.d / 2 + 8), f * FLOOR - 4, b.w - 20, 6, 18, b.ang, 'trim', 'trim'); // les « sourcils » Art déco
      } else if (b.type === 'house') {
        const col = pickc(NEWSTYLE.maison), h = b.floors * FLOOR;
        box(b.x, b.y, 0, b.w, h, b.d, b.ang, 'f:maison:' + col, null);
        if (h0 % 4 === 0) box(b.x, b.y, h, b.w, 8, b.d, b.ang, 'trim', 'flat'); else roof(b.x, b.y, h, b.w, b.d, b.ang, 60 + (h0 % 3) * 14, 'tile', 'f:maison:' + col);
        box(b.x + fx * (b.d / 2 + 2), b.y + fz * (b.d / 2 + 2), 0, 36, 64, 4, b.ang, 'door', 'door'); // la porte
        // le jardin : la haie autour, l'allée, parfois la piscine
        const c = Math.cos(b.ang), s = Math.sin(b.ang), gw = b.w + 50, vf = -(b.d / 2 + 55), vb = b.d / 2 + 45, at2 = (u, v) => [b.x + c * u - s * v, b.y + s * u + c * v];
        const okAt = (u, v) => { const [x, z] = at2(u, v), n = CM.roadNear(x, z); return !n || n.e > CM.SW + 6; };
        // devant : une petite clôture blanche, avec l'ouverture de l'allée au milieu
        for (const sd of [-1, 1]) { const u = sd * (gw / 4 + 14), w2 = gw / 2 - 28; if (okAt(u - w2 / 2, vf) && okAt(u + w2 / 2, vf)) { const [x, z] = at2(u, vf); box(x, z, 0, w2, 13, 4, b.ang, 'trim', 'trim'); } }
        // sur les côtés et derrière : une haie basse
        for (const [u, v, w2, d2] of [[-gw / 2, (vf + vb) / 2, 10, vb - vf], [gw / 2, (vf + vb) / 2, 10, vb - vf], [0, vb, gw, 10]]) if (okAt(u, vf) && okAt(u, vb)) { const [x, z] = at2(u, v); box(x, z, 0, w2, 20, d2, b.ang, 'hedge', 'hedge'); }
        { const [x, z] = at2(0, vf / 2 - b.d / 4); box(x, z, .4, 34, .6, -vf - b.d / 2, b.ang, null, 'walk'); } // l'allée jusqu'à la porte
        if (b.pool) { const u = b.w / 2 + 10, v = -b.d / 2 - 10; box(b.x + c * u - s * v, b.y + s * u + c * v, -1, 80, 3, 60, b.ang, null, 'pool'); }
      } else if (b.type === 'villa') {
        const col = pickc(NEWSTYLE.villa);
        box(b.x, b.y, 0, b.w, FLOOR, b.d, b.ang, 'f:villa:' + col, 'flat');
        box(b.x + fx * 30, b.y + fz * 30, FLOOR, b.w * .7, FLOOR, b.d * .65, b.ang, 'f:villa:' + col, 'flat');
        box(b.x + fx * 30, b.y + fz * 30, FLOOR * 2, b.w * .74, 8, b.d * .7, b.ang, 'trim', 'trim');
        const c = Math.cos(b.ang), s = Math.sin(b.ang), u = 0, v = b.d / 2 + 70; box(b.x + c * u - s * v, b.y + s * u + c * v, -1, b.w * .8, 3, 90, b.ang, null, 'pool');
        box(b.x + c * u - s * (v), b.y + s * u + c * (v), -2, b.w * .8 + 40, 2.5, 130, b.ang, null, 'wood');
      } else if (b.type === 'box') {
        const col = pickc(NEWSTYLE.hangar), h = Math.max(2, b.floors) * FLOOR * .8;
        box(b.x, b.y, 0, b.w, h, b.d, b.ang, 'f:hangar:' + col, 'flat', { fl: h * 2 });
        box(b.x + fx * (b.d / 2 + 2), b.y + fz * (b.d / 2 + 2), h - 40, b.w * .6, 30, 4, b.ang, 'n:' + pickc(['#2fa8ff', '#ff4fd8', '#ffd34d', '#2bff88']), null);
        box(b.x + fx * (b.d / 2 + 2), b.y + fz * (b.d / 2 + 2), 0, 160, 90, 4, b.ang, 'glassB', null);
        // le parking devant
        const c = Math.cos(b.ang), s = Math.sin(b.ang); for (let k = -3; k <= 3; k++) { const u = k * 70, v = b.d / 2 + 70; box(b.x + c * u - s * v, b.y + s * u + c * v, .55, 4, .2, 100, b.ang, null, 'white'); }
      } else if (b.type === 'shop') {
        const F = b.floors, h = F * FLOOR, si = b.style === 'deco' ? -1 : [0, 1, 2, 4, 5, 6][h0 % 6];
        const up = si < 0 ? 'f:deco:' + pickc(NEWSTYLE.deco) : 's:' + si;
        box(b.x, b.y, 0, b.w, FLOOR * 1.1, b.d, b.ang, k => k === 0 ? 'shop:' + b.k : 'f:podium:' + NEWSTYLE.podium[0], null, { u1: true, fl: FLOOR * 1.1 });
        box(b.x, b.y, FLOOR * 1.1, b.w, h - FLOOR * 1.1, b.d, b.ang, up, 'flat', { v0: 0 });
        box(b.x, b.y, h, b.w + 6, 6, b.d + 6, b.ang, 'trim', 'trim');
        const [nm, ic, col] = A.SHOP_TYPES[b.k] || ['Boutique', '🏪', '#ff4fd8']; box(b.x + fx * (b.d / 2 + 16), b.y + fz * (b.d / 2 + 16), FLOOR * .95, b.w - 10, 4, 34, b.ang, 'c:' + col, 'c:' + col); // l'auvent
        { const w = Math.min(b.w - 30, 360); signAt(`${ic} ${nm.toUpperCase()}`, col, b.x + fx * (b.d / 2 + 14), b.y + fz * (b.d / 2 + 14), FLOOR * 1.1 + w / 8 + 8, b.ang, w, w / 4); } // l'enseigne lumineuse, bien lisible
      }
    }
  }

  // 📍 les lieux : chacun son bâtiment, son enseigne, et parfois quelque chose d'unique
  function places(M2) {
    const info = PLACE_INFO();
    for (const p of CM.PLACES) {
      const I = info[p.key] || {}, col = I.c === 'rainbow' ? '#ff4fd8' : I.c === 'gold' ? '#ffd34d' : (I.c || '#ff2bd6'), label = `${I.icon || '📍'} ${I.label || p.key}`;
      const b = p.b;
      if (b) {
        const [fx, fz] = front(b), F = Math.max(1, b.floors || 2), h = F * FLOOR, st = p.style;
        const wallK = { complex: 'f:podium:#20252d', luxe: 's:7', cinema: 's:3', verre: 's:7', club: 's:3', moderne: 's:6', pierre: 's:0', officiel: 's:2', aqua: 'f:villa:#f7f7f5', deco: 'f:deco:#e9c8f0', jardin: 'f:villa:#efece6', maison: 'f:maison:#efe3c8', garage: 'f:hangar:#9aa3ad', showroom: 'glassB', station: 'f:hangar:#c7c2b8', carwash: 'f:hangar:#b4bcc6', mall: 'f:hangar:#c7c2b8', hyper: 'f:hangar:#b4bcc6', phare: 'trim' }[st] || 's:2';
        if (st === 'phare') { lighthouse(p, b); continue; }
        box(b.x, b.y, 0, b.w, h, b.d, b.ang, wallK, 'flat');
        box(b.x, b.y, h, b.w + 10, 10, b.d + 10, b.ang, 'trim', 'trim');
        box(b.x + fx * (b.d / 2 + 2), b.y + fz * (b.d / 2 + 2), 0, Math.min(140, b.w * .4), 92, 5, b.ang, 'n:' + col, null); // la porte lumineuse
        signAt(label, col, b.x + fx * (b.d / 2 + 6), b.y + fz * (b.d / 2 + 6), Math.min(h + 40, 300), b.ang, Math.min(b.w + 40, 420), 80);
        if (st === 'complex') { for (const [cc, yy] of [['#ff2bd6', .3], ['#38e8ff', .55], ['#ffd23f', .8]]) box(b.x + fx * (b.d / 2 + 3), b.y + fz * (b.d / 2 + 3), h * yy, b.w + 2, 5, 3, b.ang, 'n:' + cc, null); signAt('🏬 PARADISE COMPLEX', '#ff2bd6', b.x, b.y, h + 120, b.ang, 520, 110); box(b.x + fx * (b.d / 2 + 40), b.y + fz * (b.d / 2 + 40), 100, 260, 8, 80, b.ang, 'dark', 'c:#ffe6f6'); }
        if (st === 'cinema') { box(b.x + fx * (b.d / 2 + 30), b.y + fz * (b.d / 2 + 30), 110, b.w * .8, 26, 60, b.ang, 'n:#fff3c4', 'dark'); }
        if (st === 'showroom') { for (let k = -1; k <= 1; k++) { /* des voitures exposées derrière la vitrine (ajoutées avec les voitures garées) */ BD.parked.push({ x: b.x + Math.cos(b.ang) * k * 170 + fx * 40, y: b.y + Math.sin(b.ang) * k * 170 + fz * 40, ang: b.ang + .6, c: [0, 4, 8][k + 1], show: true }); } box(b.x, b.y, 0, b.w - 6, 2, b.d - 6, b.ang, null, 'c:#e8e8e8'); }
        if (st === 'station') fuelStation(b);
        if (st === 'carwash') { const c = Math.cos(b.ang), s = Math.sin(b.ang); for (const k of [-1, 0, 1]) box(b.x + c * k * 60 + fx * (b.d / 2 + 30), b.y + s * k * 60 + fz * (b.d / 2 + 30), 0, 16, 130, 16, b.ang, 'c:' + ['#2fa8ff', '#ff4fd8', '#ffd34d'][k + 1], null); }
        if (st === 'aqua') { const c = Math.cos(b.ang), s = Math.sin(b.ang); for (const k of [-1, 1]) { const u = k * (b.w / 2 - 30), v = 40; box(b.x + c * u - s * v, b.y + s * u + c * v, h, 30, 140, 30, b.ang, 'c:#38dce6', 'c:#38dce6'); } box(b.x, b.y, h + 1, b.w * .6, 3, b.d * .5, b.ang, null, 'pool'); }
        if (st === 'club') box(b.x + fx * (b.d / 2 + 4), b.y + fz * (b.d / 2 + 4), h * .4, b.w * .9, 4, 3, b.ang, 'n:' + col, null);
        if (st === 'jardin' || st === 'maison') { const c = Math.cos(b.ang), s = Math.sin(b.ang); roof(b.x, b.y, h, b.w, b.d, b.ang, 70, 'tile', wallK); void c; void s; }
        continue;
      }
      // les lieux sans bâtiment
      if (p.style === 'fontaine') fountain(p);
      else if (p.style === 'roue') ferrisWheel(p);
      else if (p.style === 'arche') rainbowArch(p, col);
      else if (p.style === 'plage') campfire(p);
    }
  }
  function lighthouse(p, b) {
    const H = 620, g = new THREE.CylinderGeometry(52, 78, H, 24, 8, true), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * 4);
    const [c, x] = cnv(16, 64); x.fillStyle = '#f2f2ee'; x.fillRect(0, 0, 16, 64); x.fillStyle = '#c8202b'; x.fillRect(0, 0, 16, 32); const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const m = new THREE.Mesh(g, STD({ map: t, roughness: .6 })); m.position.set(b.x, H / 2, b.y); m.castShadow = SH; scene.add(m);
    box(b.x, b.y, 0, 220, 40, 220, 0, 'stone', 'stone');
    const top = new THREE.Mesh(new THREE.CylinderGeometry(66, 66, 10, 24), STD({ color: 0x22252b, metalness: .5, roughness: .4 })); top.position.set(b.x, H + 5, b.y); scene.add(top);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 60, 16), STD({ color: 0xfff6d0, emissive: 0xffe9a0, emissiveIntensity: 1.2, transparent: true, opacity: .9 })); lamp.position.set(b.x, H + 40, b.y); scene.add(lamp); glowMats.push(lamp.material); lamp.material.userData.sign = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(52, 50, 20), STD({ color: 0xc8202b, roughness: .5 })); cap.position.set(b.x, H + 95, b.y); scene.add(cap);
    const cg = new THREE.ConeGeometry(160, 2400, 24, 1, true); cg.translate(0, -1200, 0); cg.rotateZ(Math.PI / 2);
    beam = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: 0xfff4c8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })); beam.position.set(b.x, H + 40, b.y); scene.add(beam);
    signAt('📝 Patch note', '#7a5cff', b.x, b.y + 120, 80, 0, 260, 60);
    addWall(b.x, b.y, 230, 230, 0, H);
  }
  function fountain(p) {
    const P = CM.PLAZA, M2 = MATS;
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(190, 200, 34, 48, 1, true), M2.stone); basin.position.set(P.x, 17, P.y); scene.add(basin);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(195, 10, 8, 48), M2.trim); rim.rotation.x = Math.PI / 2; rim.position.set(P.x, 34, P.y); scene.add(rim);
    const w = new THREE.Mesh(new THREE.CircleGeometry(190, 48), XMAS() ? STD({ color: 0xdff2ff, roughness: .08, metalness: .2, envMapIntensity: 1.4 }) : M2.water); w.rotation.x = -Math.PI / 2; w.position.set(P.x, 26, P.y); scene.add(w);
    if (XMAS()) { /* 🎄 à Noël : la fontaine est gelée et le grand sapin pousse au milieu */ } else {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(18, 26, 150, 16), M2.trim); col.position.set(P.x, 75, P.y); scene.add(col);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(70, 30, 20, 24), M2.trim); bowl.position.set(P.x, 150, P.y); scene.add(bowl);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), STD({ color: 0xf2c14e, metalness: 1, roughness: .2 })); globe.position.set(P.x, 190, P.y); scene.add(globe);
    // les jets d'eau
    const jm = new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: .35, depthWrite: false });
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, j = new THREE.Mesh(new THREE.ConeGeometry(3, 110, 6, 1, true), jm); j.position.set(P.x + Math.cos(a) * 140, 80, P.y + Math.sin(a) * 140); j.rotation.set(Math.sin(a) * .5, 0, -Math.cos(a) * .5); scene.add(j); jets.push(j); }
    const top = new THREE.Mesh(new THREE.ConeGeometry(10, 120, 8, 1, true), jm); top.position.set(P.x, 260, P.y); scene.add(top); jets.push(top);
    }
    // des palmiers et des bancs autour
    const nearTree = () => false;
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + .2; if (!nearTree(a)) BD.trees.push({ x: P.x + Math.cos(a) * 270, y: P.y + Math.sin(a) * 270, s: 1, kind: 'palm' }); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; if (nearTree(a)) continue; box(P.x + Math.cos(a) * 230, P.y + Math.sin(a) * 230, 0, 70, 16, 22, a + Math.PI / 2, 'wood', 'wood'); }
    addWall(P.x, P.y, 390, 390, 0, 36);
  }
  function ferrisWheel(p) {
    const P = CM.PIER, cx = P.x, cz = P.y1 - 260, R0 = 420, hub = R0 + 80;
    const g = new THREE.Group(); g.position.set(cx, hub, cz); scene.add(g);
    const steel = STD({ color: 0xf4f4f4, metalness: .6, roughness: .35 });
    for (const z of [-30, 30]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(R0, 6, 8, 64), steel); ring.position.z = z; g.add(ring); }
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; for (const z of [-30, 30]) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, R0, 4), steel); sp.position.set(Math.cos(a) * R0 / 2, Math.sin(a) * R0 / 2, z); sp.rotation.z = a - Math.PI / 2; g.add(sp); } }
    const lights = new THREE.Mesh(new THREE.TorusGeometry(R0 + 6, 3, 6, 96), new THREE.MeshBasicMaterial({ color: 0xff7ad8, toneMapped: false })); g.add(lights);
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 80, 16).rotateX(Math.PI / 2), steel));
    // les jambes
    for (const z of [-60, 60]) for (const sd of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(8, 12, hub * 1.08, 8), steel); leg.position.set(cx + sd * hub * .2, hub / 2, cz + z); leg.rotation.z = sd * .4; scene.add(leg); }
    gondolas = new THREE.InstancedMesh(new THREE.BoxGeometry(46, 40, 40), STD({ color: 0xffffff, roughness: .5 }), 16);
    for (let i = 0; i < 16; i++) gondolas.setColorAt(i, new THREE.Color(RAIN[i % 6])); scene.add(gondolas);
    wheel = { g, cx, cz, hub, R0, a: 0 };
    addWall(cx, cz, 200, 160, 0, hub);
  }
  function rainbowArch(p, col) {
    const r = CM.roadNear(p.x, p.y), ang = r ? r.ang : 0, span = (r ? r.r.w : 270) / 2 + CM.SW + 20;
    for (let k = 0; k < 6; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(span - k * 9, 4.5, 8, 48, Math.PI), new THREE.MeshBasicMaterial({ color: RAIN[k], toneMapped: false })); t.position.set(p.x, 0, p.y); t.rotation.y = Math.atan2(Math.cos(ang), Math.sin(ang)) + Math.PI / 2; scene.add(t); }
    const s = signAt('🏳️‍🌈 Arc-en-ciel', '#ff4fd8', p.x, p.y, span + 40, ang + Math.PI / 2, 300, 64); void s;
  }
  function campfire(p) {
    const M2 = MATS;
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 70, 8), M2.wood); l.rotation.set(Math.PI / 2 - .5, i * .8, 0); l.position.set(p.x, 10, p.y); scene.add(l); }
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, s = new THREE.Mesh(new THREE.SphereGeometry(10, 6, 4), M2.stone); s.position.set(p.x + Math.cos(a) * 46, 4, p.y + Math.sin(a) * 46); scene.add(s); }
    const [c, g] = cnv(64, 128); const gr = g.createRadialGradient(32, 100, 4, 32, 80, 60); gr.addColorStop(0, 'rgba(255,255,200,1)'); gr.addColorStop(.3, 'rgba(255,170,40,.9)'); gr.addColorStop(.7, 'rgba(255,60,0,.4)'); gr.addColorStop(1, 'rgba(255,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(32, 0); g.quadraticCurveTo(64, 80, 40, 128); g.lineTo(24, 128); g.quadraticCurveTo(0, 80, 32, 0); g.fill();
    const fm = new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    for (let k = 0; k < 3; k++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(60, 110), fm); f.position.set(p.x, 55, p.y); f.rotation.y = k * Math.PI / 3; scene.add(f); fireMats.push(f); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, x = p.x + Math.cos(a) * 170, z = p.y + Math.sin(a) * 170; box(x, z, 0, 110, 20, 26, a + Math.PI / 2, 'wood', 'wood'); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + .4, x = p.x + Math.cos(a) * 260, z = p.y + Math.sin(a) * 260; box(x, z, 0, 6, 110, 6, 0, 'wood', null); const fl = new THREE.Mesh(new THREE.PlaneGeometry(24, 40), fm); fl.position.set(x, 125, z); scene.add(fl); fireMats.push(fl); }
  }

  // 🌴 les palmiers, les arbres, les lampadaires, les feux
  function frondTex() {
    const [c, g] = cnv(256, 64); g.clearRect(0, 0, 256, 64);
    g.strokeStyle = '#5b6b2a'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 32); g.quadraticCurveTo(128, 26, 256, 34); g.stroke();
    for (let x = 6; x < 250; x += 5) { const L = 26 * Math.sin(x / 256 * Math.PI) + 4, hue = 80 + rnd() * 25; g.strokeStyle = `hsl(${hue},${45 + rnd() * 20}%,${22 + rnd() * 16}%)`; g.lineWidth = 3.2; for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(x, 31); g.lineTo(x + 10, 31 + sd * L); g.stroke(); } }
    return tex(c);
  }
  function nature(M2) {
    const palms = BD.trees.filter(t => t.kind === 'palm'), broad = BD.trees.filter(t => t.kind !== 'palm'), q = new THREE.Object3D();
    if (palms.length) {
      // le tronc : légèrement courbé, plus fin en haut, avec ses anneaux
      const curve = new THREE.CatmullRomCurve3([0, 1, 2, 3, 4].map(i => new THREE.Vector3(i * i * 2.2, i * 72, 0))), trunkG = new THREE.TubeGeometry(curve, 10, 1, 6, false), TP = trunkG.attributes.position;
      for (let i = 0; i < TP.count; i++) { const y = TP.getY(i), c0 = curve.getPoint(Math.max(0, Math.min(1, y / 288))), k = 8.5 - Math.max(0, y) / 288 * 3.5; TP.setX(i, c0.x + (TP.getX(i) - c0.x) * k); TP.setZ(i, c0.z + (TP.getZ(i) - c0.z) * k); }
      trunkG.computeVertexNormals(); const px = curve.getPoint(1).x, py = 288;
      const [rc, rg] = cnv(32, 128); rg.fillStyle = '#8b7355'; rg.fillRect(0, 0, 32, 128); for (let y = 0; y < 128; y += 8) { rg.fillStyle = 'rgba(40,25,10,.35)'; rg.fillRect(0, y, 32, 2); rg.fillStyle = 'rgba(255,240,210,.12)'; rg.fillRect(0, y + 2, 32, 2); }
      const rt = tex(rc); rt.wrapS = rt.wrapT = THREE.RepeatWrapping; rt.repeat.set(1, 12); const tm = STD({ map: rt, roughness: 1 });
      const fg = []; for (let k = 0; k < 9; k++) { const pl = new THREE.PlaneGeometry(190, 46, 3, 1), P = pl.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i) + 95; P.setY(i, P.getY(i) * .5); P.setZ(i, -Math.pow(x / 190, 2) * 70 + P.getY(i) * .2); P.setX(i, x); } pl.rotateX(-Math.PI / 2 + .15); pl.rotateY(k / 9 * Math.PI * 2 + (k % 2) * .2); pl.translate(px, py, 0); fg.push(pl); }
      const frondG = LIB.BGU.mergeGeometries(fg); const ft = frondTex(); const fm = STD({ map: ft, alphaTest: .4, side: THREE.DoubleSide, roughness: .85 });
      const T = new THREE.InstancedMesh(trunkG, tm, palms.length), Fd = new THREE.InstancedMesh(frondG, fm, palms.length); Fd.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: ft, alphaTest: .4 });
      palms.forEach((p, i) => { q.position.set(p.x, 0, p.y); q.rotation.set(0, (p.x * 13 + p.y * 7) % 6.28, 0); q.scale.setScalar((p.s || 1) * 1.05); q.updateMatrix(); T.setMatrixAt(i, q.matrix); Fd.setMatrixAt(i, q.matrix); Fd.setColorAt(i, new THREE.Color().setHSL(.22, .25, .7 + ((p.x * 7) % 30) / 100)); });
      T.castShadow = Fd.castShadow = SH; scene.add(T, Fd);
    }
    if (broad.length) {
      const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(5, 8, 80, 7), STD({ color: 0x5a3d26, roughness: 1 }), broad.length);
      const t = leafTex(), parts = []; for (let k = 0; k < 4; k++) { const pg = new THREE.PlaneGeometry(150, 150); pg.rotateY(k * Math.PI / 4); pg.translate(0, 120, 0); parts.push(pg); }
      const geo = LIB.BGU.mergeGeometries(parts), P = geo.attributes.position, Nn = geo.attributes.normal, v = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) { v.set(P.getX(i), (P.getY(i) - 110) * 1.2, P.getZ(i)).normalize(); v.y = Math.max(v.y, -.2) + .9; v.normalize(); Nn.setXYZ(i, v.x, v.y, v.z); }
      const mat = STD({ map: t, alphaTest: .45, side: THREE.DoubleSide, roughness: .9 }), leaf = new THREE.InstancedMesh(geo, mat, broad.length); leaf.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t, alphaTest: .45 });
      broad.forEach((p, i) => { const s = p.s; q.position.set(p.x, 40 * s, p.y); q.rotation.set(0, 0, 0); q.scale.set(s, s, s); q.updateMatrix(); trunk.setMatrixAt(i, q.matrix); q.position.set(p.x, 0, p.y); q.rotation.set(0, (p.x * 3) % 3.14, 0); q.scale.setScalar(s * 1.15); q.updateMatrix(); leaf.setMatrixAt(i, q.matrix); leaf.setColorAt(i, new THREE.Color().setHSL(.25, .2, .72 + ((p.y * 3) % 25) / 100)); });
      trunk.castShadow = leaf.castShadow = SH; scene.add(trunk, leaf);
    }
    // 💡 les lampadaires (le bras au-dessus de la route)
    const NL = BD.lamps.length;
    if (NL) {
      const lm = STD({ color: 0x2b2f36, metalness: .7, roughness: .4 });
      const pg = new THREE.CylinderGeometry(1.5, 2.4, 190, 6, 1, true); pg.translate(0, 95, 0); const ag = new THREE.BoxGeometry(56, 2, 2); ag.translate(28, 188, 0);
      const pole = new THREE.InstancedMesh(LIB.BGU.mergeGeometries([pg, ag]), lm, NL);
      lampMat = STD({ color: 0xfff4d6, emissive: 0xffe2a8, emissiveIntensity: 0, roughness: .3 });
      const hg = new THREE.BoxGeometry(20, 4, 10); hg.translate(54, 186, 0); const head = new THREE.InstancedMesh(hg, lampMat, NL);
      BD.lamps.forEach((l, i) => { q.position.set(l.x, 0, l.y); q.rotation.set(0, -l.ang, 0); q.scale.setScalar(1); q.updateMatrix(); pole.setMatrixAt(i, q.matrix); head.setMatrixAt(i, q.matrix); });
      pole.castShadow = SH; scene.add(pole, head);
    }
    // 🚦 les feux aux grands carrefours
    const majors = CM.JUNCTIONS.filter(J => J.major && !CM.ROADS[J.a].closed && !CM.ROADS[J.b].closed), spots = [];
    for (const J of majors) for (const sd of [-1, 1]) { const r = CM.ROADS[J.a], o = sOn(r, J.x, J.y); if (!o) continue; const p = CM.at(r, o.s + sd * (J.r + 30)); const off = r.w / 2 + 20; spots.push({ x: p.x + p.nx * sd * off, y: p.y + p.ny * sd * off, ang: p.ang + (sd > 0 ? Math.PI : 0) }); }
    if (spots.length) {
      const pm = STD({ color: 0x1d2026, metalness: .5, roughness: .5 }), pg = new THREE.CylinderGeometry(3, 3, 140, 6); pg.translate(0, 70, 0); const bx = new THREE.BoxGeometry(14, 44, 14); bx.translate(0, 150, 0);
      const pole = new THREE.InstancedMesh(LIB.BGU.mergeGeometries([pg, bx]), pm, spots.length); scene.add(pole);
      tlMats = ['#ff3b30', '#ffcc00', '#34c759'].map(c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
      const lights = tlMats.map((m, k) => { const g = new THREE.SphereGeometry(5, 8, 6); g.translate(0, 163 - k * 13, 7.5); return new THREE.InstancedMesh(g, m, spots.length); });
      spots.forEach((s, i) => { q.position.set(s.x, 0, s.y); q.rotation.set(0, -s.ang + Math.PI / 2, 0); q.scale.setScalar(1); q.updateMatrix(); pole.setMatrixAt(i, q.matrix); lights.forEach(L => L.setMatrixAt(i, q.matrix)); });
      lights.forEach(L => scene.add(L));
    }
  }

  // ⛱️ la plage (parasols, transats, postes de secours), la jetée, la marina, les bateaux, les voitures (garées et qui roulent)
  function props(M2) {
    const q = new THREE.Object3D(), U = BD.umbrellas;
    if (U.length) {
      const cone = new THREE.ConeGeometry(70, 26, 12, 1, true); cone.translate(0, 92, 0); const pole = new THREE.CylinderGeometry(1.6, 1.6, 92, 5); pole.translate(0, 46, 0);
      const um = new THREE.InstancedMesh(cone, STD({ color: 0xffffff, roughness: .7, side: THREE.DoubleSide }), U.length), pm = new THREE.InstancedMesh(pole, MATS.trim, U.length);
      const lg = new THREE.BoxGeometry(80, 8, 30); lg.translate(0, 10, 50); const lounge = new THREE.InstancedMesh(lg, STD({ color: 0xf4f4f0, roughness: .6 }), U.length);
      const UC = ['#ff3b30', '#2fa8ff', '#ffd23f', '#ff4fd8', '#34c759', '#ffffff'];
      U.forEach((u, i) => { q.position.set(u.x, .3, u.y); q.rotation.set(0, u.a, 0); q.scale.setScalar(1); q.updateMatrix(); um.setMatrixAt(i, q.matrix); pm.setMatrixAt(i, q.matrix); lounge.setMatrixAt(i, q.matrix); um.setColorAt(i, new THREE.Color(UC[u.c % 6])); });
      um.castShadow = SH; scene.add(um, pm, lounge);
    }
    // 🥤 les distributeurs de snacks (ouverts 24 h/24) : rouges, avec leur vitrine lumineuse
    if (BD.vending?.length) {
      const [vc, vg] = cnv(128, 256); vg.fillStyle = '#0b1424'; vg.fillRect(0, 0, 128, 256); vg.fillStyle = '#38e8ff'; vg.font = '900 18px Outfit, sans-serif'; vg.textAlign = 'center'; vg.fillText('SNACKS 24/24', 64, 24);
      const E = ['🍫', '🥨', '🍪', '🥔', '🍬', '🥪', '🥤', '💧', '🧃', '☕', '🍫', '🥤']; vg.font = '26px "Noto Color Emoji", sans-serif'; E.forEach((e, i) => { vg.fillStyle = 'rgba(255,255,255,.08)'; vg.fillRect(8 + (i % 3) * 40, 38 + Math.floor(i / 3) * 44, 34, 38); vg.fillStyle = '#fff'; vg.fillText(e, 25 + (i % 3) * 40, 66 + Math.floor(i / 3) * 44); });
      vg.fillStyle = '#ffd23f'; vg.fillRect(20, 222, 88, 20); vg.fillStyle = '#1a1030'; vg.font = '900 13px Outfit, sans-serif'; vg.fillText('🥤 ouvert H24', 64, 237);
      const vm = new THREE.MeshBasicMaterial({ map: tex(vc), toneMapped: false });
      for (const v of BD.vending) { const [fx, fz] = front(v); box(v.x, v.y, 0, 44, 92, 34, v.ang, 'c:#c8102e', 'c:#9a0c22', { u1: true }); box(v.x, v.y, 92, 46, 6, 36, v.ang, 'n:#38e8ff', 'n:#38e8ff');
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(34, 68), vm); pl.position.set(v.x + fx * 17.5, 52, v.y + fz * 17.5); pl.rotation.y = Math.atan2(fx, fz); scene.add(pl); addWall(v.x, v.y, 48, 38, v.ang, 100); }
    }
    for (const t of BD.towers) { box(t.x, t.y, 0, 8, 70, 8, 0, 'wood', null); box(t.x + 60, t.y, 0, 8, 70, 8, 0, 'wood', null); box(t.x + 30, t.y, 70, 90, 50, 70, 0, 'c:#ff3b30', 'c:#f2f2ee'); }
    // la jetée de la grande roue, et les pontons de la marina
    const P = CM.PIER; box(P.x, (P.y0 + P.y1) / 2, 6, P.w, 8, P.y1 - P.y0, 0, 'wood', 'wood', { u1: true }); const disc = new THREE.CylinderGeometry(260, 260, 8, 32); disc.translate(P.x, 10, P.y1 - 80); gb('wood').geom(disc);
    for (let y = P.y0 + 40; y < P.y1; y += 160) for (const sd of [-1, 1]) box(P.x + sd * (P.w / 2 - 6), y, -40, 14, 46, 14, 0, 'wood', null);
    for (const sd of [-1, 1]) box(P.x + sd * (P.w / 2 - 3), (P.y0 + P.y1) / 2 - 130, 14, 4, 26, P.y1 - P.y0 - 260, 0, 'trim', 'trim', { u1: true });
    for (const d of CM.DOCKS) { box(d.x, (d.y0 + d.y1) / 2, 2, d.w, 6, d.y1 - d.y0, 0, 'wood', 'wood', { u1: true }); for (let y = d.y0 + 50; y < d.y1; y += 120) for (const sd of [-1, 1]) box(d.x + sd * (d.w / 2), y, -30, 8, 36, 8, 0, 'wood', null); }
    // ⛵ les bateaux
    const hullS = new THREE.Shape(); hullS.moveTo(-70, -24); hullS.lineTo(40, -24); hullS.quadraticCurveTo(80, -20, 95, 0); hullS.quadraticCurveTo(80, 20, 40, 24); hullS.lineTo(-70, 24); hullS.lineTo(-70, -24);
    const hullG = new THREE.ExtrudeGeometry(hullS, { depth: 22, bevelEnabled: true, bevelSize: 3, bevelThickness: 3, bevelSegments: 1 }); hullG.rotateX(-Math.PI / 2); hullG.translate(0, -8, 0);
    for (const b of BD.boats) { const m = new THREE.Matrix4().compose(new THREE.Vector3(b.x, -6, b.y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -b.a), new THREE.Vector3(b.s, b.s, b.s)); gb('c:#f6f6f4').geom(hullG, m);
      const cab = new THREE.BoxGeometry(60, 26, 34); cab.translate(-8, 26, 0); gb(b.kind === 1 ? 'c:#2f6fbf' : 'glassB').geom(cab, m);
      if (b.kind === 0 || b.kind === 3) { const mast = new THREE.CylinderGeometry(1.6, 2, 240, 5); mast.translate(10, 130, 0); gb('trim').geom(mast, m); const sail = new THREE.BufferGeometry(); sail.setAttribute('position', new THREE.Float32BufferAttribute([12, 30, 0, 12, 240, 0, -60, 30, 0], 3)); sail.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0], 2)); sail.computeVertexNormals(); gb('c:#fbfbf7').geom(sail, m); } }
    // 🚗 les voitures : toutes les voitures garées et celles qui roulent sont dessinées d'un coup (une seule fois par morceau)
    if (ASSET?.carLo) {
      const N = mobile() ? 22 : 44, CC = [0xb3261e, 0x1f4f9c, 0xe8e8e8, 0x16171b, 0xc9a227, 0x2c6b3f, 0x8f949c, 0xd65f12, 0x5a2a6e, 0xf4f1ea];
      const list = BD.parked.map(p => ({ x: p.x, y: p.y, ang: p.ang, c: CC[p.c % CC.length], show: p.show })), movers = [];
      for (let i = 0; i < N; i++) { const r = CM.ROADS[i % CM.ROADS.length]; if (r.len < 600) continue; const m = { r, s: rnd() * r.len, dir: rnd() < .5 ? 1 : -1, sp: (r.kind === 'hwy' ? 520 : 280) + rnd() * 140, c: CC[i % CC.length], x: 0, y: 0, ang: 0 }; movers.push(m); list.push(m); }
      for (const p of BD.parked) if (!p.show) addWall(p.x, p.y, 110, 50, p.ang, 60);
      // les voitures proches : le vrai modèle ; les autres : une voiture simplifiée (beaucoup plus légère)
      const HI = mobile() ? 10 : 24, hi = [];
      ASSET.carLo.traverse(o => { if (!o.isMesh) return; const g = o.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2).scale(new THREE.Vector3(24, 24, 24))); const body = !!o.userData.body;
        const mat = body ? o.material.clone() : o.material; if (body) { mat.color = new THREE.Color(0xffffff); mat.metalness = .7; mat.roughness = .22; }
        const im = new THREE.InstancedMesh(g, mat, HI); im.castShadow = SH; im.userData.body = body; im.count = 0; im.frustumCulled = false; hi.push(im); scene.add(im); });
      // la voiture simplifiée des lointaines : une berline en tranches arrondies (très peu de triangles)
      const pc = procCar('berline', 1), bp = [], dp = []; pc.updateMatrixWorld(true);
      pc.traverse(o => { if (!o.isMesh) return; const g2 = o.geometry.clone(); g2.applyMatrix4(o.matrixWorld); for (const k of Object.keys(g2.attributes)) if (k !== 'position' && k !== 'normal') g2.deleteAttribute(k); (o.userData.body ? bp : dp).push(g2.index ? g2.toNonIndexed() : g2); });
      for (const x of [-35, 35]) for (const z of [-20, 20]) { const w = new THREE.CylinderGeometry(10, 10, 7, 10); w.rotateX(Math.PI / 2); w.translate(x, 10, z); w.deleteAttribute('uv'); dp.push(w.toNonIndexed()); }
      const bodyG = LIB.BGU.mergeGeometries(bp), darkG = LIB.BGU.mergeGeometries(dp);
      const loB = new THREE.InstancedMesh(bodyG, STD({ color: 0xffffff, metalness: .55, roughness: .3, envMapIntensity: 1.1 }), list.length), loD = new THREE.InstancedMesh(darkG, STD({ color: 0x15171b, metalness: .4, roughness: .3 }), list.length);
      loB.frustumCulled = loD.frustumCulled = false; scene.add(loB, loD);
      const q2 = new THREE.Object3D(), col = new THREE.Color();
      const draw = (cam) => {
        const cx = cam.x, cz = cam.z; for (const c of list) c.d = Math.hypot(c.x - cx, c.y - cz);
        const near = list.filter(c => c.d < 1800).sort((a, b) => a.d - b.d).slice(0, HI), nearSet = new Set(near);
        near.forEach((c, k) => { q2.position.set(c.x, 0, c.y); q2.rotation.set(0, -c.ang, 0); q2.updateMatrix(); for (const im of hi) { im.setMatrixAt(k, q2.matrix); if (im.userData.body) im.setColorAt(k, col.set(c.c)); } });
        for (const im of hi) { im.count = near.length; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
        let n = 0; for (const c of list) { if (nearSet.has(c)) continue; q2.position.set(c.x, 0, c.y); q2.rotation.set(0, -c.ang, 0); q2.updateMatrix(); loB.setMatrixAt(n, q2.matrix); loD.setMatrixAt(n, q2.matrix); loB.setColorAt(n, col.set(c.c)); n++; }
        loB.count = loD.count = n; loB.instanceMatrix.needsUpdate = loD.instanceMatrix.needsUpdate = true; if (loB.instanceColor) loB.instanceColor.needsUpdate = true;
      };
      carInst = { movers, draw };
    }
  }
  // ⛰️ les montagnes autour de la ville, et les grandes lettres PARADISE sur la colline
  function mountains() {
    const W = CM.W, H = CM.H, g = new THREE.PlaneGeometry(W + 40000, H + 30000, 150, 110); g.rotateX(-Math.PI / 2); g.translate(W / 2, 0, H / 2 - 9000);
    const P = g.attributes.position, col = [], c1 = new THREE.Color('#5f7d45'), c2 = new THREE.Color('#7b7a55'), c3 = new THREE.Color('#9c9a92');
    const n2 = (x, z) => Math.sin(x / 1900) * Math.cos(z / 1500) + .5 * Math.sin(x / 700 + z / 900) + .25 * Math.sin(x / 300 - z / 400);
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i); const d = Math.max(-z - 200, x - W - 200, -x - 200, 0); let h = d > 0 ? (1 - Math.exp(-d / 3200)) * (2600 + 900 * n2(x, z)) + n2(x * 2, z * 2) * 120 * Math.min(1, d / 800) : -40; h = h > 0 ? h * Math.max(0, Math.min(1, (CM.coastY(x) - 300 - z) / 2500)) : h; if (z > CM.coastY(x) - 200) h = Math.min(h, -60); P.setY(i, h); const k = Math.max(0, Math.min(1, h / 2400)); const c = k < .5 ? c1.clone().lerp(c2, k * 2) : c2.clone().lerp(c3, (k - .5) * 2); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, STD({ vertexColors: true, roughness: 1, flatShading: false })); m.receiveShadow = false; scene.add(m);
    const [c, x] = cnv(2048, 360); x.font = '900 300px Outfit, Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#f6f4ee'; x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 18; x.fillText('PARADISE', 1024, 190);
    const t = tex(c), sign = new THREE.Mesh(new THREE.PlaneGeometry(5200, 920), STD({ map: t, transparent: true, roughness: .6 })); sign.position.set(W * .42, 900, -1500); sign.rotation.x = -.35; scene.add(sign);
  }
  function leafTex() {
    const [c, g] = cnv(256, 256), blobs = [];
    for (let i = 0; i < 16; i++) { const a = rnd() * 6.28, r = rnd() * 70; blobs.push([128 + Math.cos(a) * r, 118 + Math.sin(a) * r * .8, 34 + rnd() * 26]); }
    for (let i = 0; i < 5200; i++) {
      const [bx, by, br] = pick(blobs), a = rnd() * 6.28, d = Math.sqrt(rnd()) * br, x = bx + Math.cos(a) * d, y = by + Math.sin(a) * d;
      const light = 1 - y / 256 * .9 + (rnd() - .5) * .3; // plus clair en haut (le soleil), plus sombre dessous
      g.fillStyle = `hsl(${88 + rnd() * 26},${30 + rnd() * 25}%,${Math.max(8, Math.min(48, 12 + light * 30))}%)`;
      g.save(); g.translate(x, y); g.rotate(rnd() * 6.28); g.beginPath(); g.ellipse(0, 0, 2.2 + rnd() * 2.6, 1.2 + rnd() * 1.4, 0, 0, 7); g.fill(); g.restore();
    }
    g.strokeStyle = 'rgba(70,48,30,.9)'; g.lineWidth = 3; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(128, 250); g.quadraticCurveTo(128 + (rnd() - .5) * 40, 190, 128 + (rnd() - .5) * 120, 120 + rnd() * 50); g.stroke(); }
    const t = tex(c); return t;
  }
  let lampMat = null, traffic = [], pmrem = null, envRT = null;
  // ⛽ la station-service : une vraie piste avec son auvent, 3 îlots, 6 pompes (écran qui compte les litres), le totem des prix
  const pumps = [];
  const PRICES = [['SP95-E10', '1,79'], ['SP98', '1,89'], ['Gazole', '1,69'], ['⚡ Recharge', '0,39']];
  function pumpScreen(p, t) {
    const g = p.g, W = 256, H = 160; g.fillStyle = '#04120a'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    const f = p.fill, e = f ? (t - f.t0) : 99;
    const D = f?.dur || 3;
    if (f && e < D + .2) { const k = Math.min(1, e / D), L = f.liters * k, eur = L * (f.eur || 1.79);
      g.fillStyle = '#2bff88'; g.font = '700 20px Outfit, Inter, sans-serif'; g.fillText('⛽ ' + (f.name || 'SP95-E10'), W / 2, 22);
      g.font = '900 40px "Courier New", monospace'; g.fillStyle = '#9dffc8'; g.fillText(L.toFixed(2).replace('.', ',') + ' ' + (f.unit || 'L'), W / 2, 70);
      g.fillStyle = '#ffd23f'; g.fillText(eur.toFixed(2).replace('.', ',') + ' €', W / 2, 118); }
    else if (f && e < D + 5) { g.fillStyle = '#2bff88'; g.font = '900 30px Outfit, Inter, sans-serif'; g.fillText('✅ MERCI !', W / 2, 60); g.font = '700 22px Outfit, Inter, sans-serif'; g.fillStyle = '#fff'; g.fillText('Bonne route 🚗', W / 2, 105); }
    else { if (f) p.fill = null; g.fillStyle = '#2bff88'; g.font = '900 24px Outfit, Inter, sans-serif'; g.fillText('PARADISE', W / 2, 30); g.fillText('ÉNERGIES', W / 2, 58);
      g.font = '700 17px Outfit, Inter, sans-serif'; g.fillStyle = '#fff'; PRICES.slice(0, 3).forEach(([n, v], i) => g.fillText(`${n}  ${v} €`, W / 2, 92 + i * 22)); }
    p.tex.needsUpdate = true;
  }
  function fuelStation(b) {
    const P = CM.PAD; if (!P) return;
    const c = Math.cos(P.ang), sn = Math.sin(P.ang), fx = Math.sin(P.ang), fz = -Math.cos(P.ang);
    const at = (u, w) => [P.x + c * u + fx * w, P.y + sn * u + fz * w]; // u : le long de la station · w : vers la route
    const bx = (u, w, y0, wu, h, dw, wk, tk) => { const [x, z] = at(u, w); box(x, z, y0, wu, h, dw, P.ang, wk, tk); };
    // la piste en béton, avec ses marquages
    bx(0, 0, .2, P.w, 1, P.d, 'c:#8d9199', 'c:#9a9ea6');
    for (const u of [-270, -90, 90, 270]) bx(u, 10, 1.25, 4, .2, 300, null, 'white');
    // l'auvent : un grand toit blanc, une bande néon verte, des spots dessous
    bx(0, -15, 168, 600, 20, 270, 'c:#f4f4f2', 'c:#e6e6e6'); bx(0, -15, 176, 606, 7, 276, 'n:#2bff88', null);
    for (let u = -240; u <= 240; u += 120) for (const w of [-90, 0, 90]) bx(u, w - 15, 166, 40, 2, 40, null, 'n:#fffbe8');
    { const [x, z] = at(0, 120); signAt('⛽ PARADISE ÉNERGIES', '#2bff88', x, z, 205, P.ang, 420, 60); }
    // 3 îlots, 6 pompes
    const cols = ['#2bff88', '#ffd23f', '#1c1f26'];
    for (const u of [-180, 0, 180]) {
      bx(u, -10, 0, 46, 14, 200, 'c:#d8d8d8', 'c:#e6e6e6'); for (const w of [-104, 84]) bx(u, w, 0, 10, 44, 10, 'c:#ffd23f', 'c:#ffd23f');
      bx(u, -10, 14, 16, 154, 16, 'c:#c8ccd2', null); // le poteau de l'auvent
      { const [x, z] = at(u, -10); addWall(x, z, 50, 210, P.ang, 160); }
      for (const w of [-62, 42]) {
        bx(u, w, 14, 34, 104, 50, 'c:#f2f2f2', 'c:#2bff88'); bx(u, w, 118, 36, 16, 52, 'n:#2bff88', 'n:#2bff88');
        for (const sd of [-1, 1]) cols.forEach((col, i) => bx(u + sd * 18.5, w - 16 + i * 16, 56, 3, 14, 8, 'c:' + col, 'c:' + col)); // les pistolets
        // l'écran (des deux côtés) : il compte les litres pendant le plein
        const [cv, g] = cnv(256, 160), tx = tex(cv), p = { g, tex: tx, fill: null, x: at(u, w)[0], y: at(u, w)[1] };
        for (const sd of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 16), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false })); const [x, z] = at(u + sd * 17.6, w + 6); m.position.set(x, 92, z); m.rotation.y = Math.atan2(c * sd, sn * sd); scene.add(m); }
        p.spots = [-1, 1].map(sd => at(u + sd * 75, w)); pumps.push(p); pumpScreen(p, 0);
      }
    }
    // le totem des prix, au bord de la route
    { const [x, z] = at(P.w / 2 - 50, P.d / 2 - 20); box(x, z, 0, 80, 420, 26, P.ang, 'c:#1c1f26', 'c:#1c1f26'); box(x, z, 418, 86, 8, 30, P.ang, 'n:#2bff88', null);
      const [cv, g] = cnv(256, 512); g.fillStyle = '#0c0f14'; g.fillRect(0, 0, 256, 512); g.fillStyle = '#2bff88'; g.fillRect(0, 0, 256, 120); g.fillStyle = '#04120a'; g.textAlign = 'center'; g.font = '900 44px Outfit, Inter, sans-serif'; g.fillText('⛽', 128, 52); g.font = '900 26px Outfit, Inter, sans-serif'; g.fillText('PARADISE', 128, 92);
      PRICES.forEach(([n, v], i) => { const y = 170 + i * 84; g.fillStyle = '#1a1f27'; g.fillRect(14, y - 34, 228, 70); g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '700 22px Outfit, Inter, sans-serif'; g.fillText(n, 26, y + 8); g.textAlign = 'right'; g.fillStyle = i === 3 ? '#38e8ff' : '#ffd23f'; g.font = '900 34px "Courier New", monospace'; g.fillText(v, 232, y + 10); });
      const t2 = tex(cv); for (const sd of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(72, 144), new THREE.MeshBasicMaterial({ map: t2, toneMapped: false })); m.position.set(x + fx * sd * 13.5, 300, z + fz * sd * 13.5); m.rotation.y = Math.atan2(fx * sd, fz * sd); scene.add(m); } addWall(x, z, 90, 34, P.ang, 420); }
    // les bornes de recharge électrique et le gonfleur
    for (const [u, k] of [[-290, 0], [-250, 0], [290, 1]]) { bx(u, -P.d / 2 + 30, 0, 26, k ? 70 : 115, 20, k ? 'c:#e01b24' : 'c:#1c1f26', k ? 'c:#e01b24' : 'n:#38e8ff'); if (!k) bx(u, -P.d / 2 + 41, 60, 18, 26, 2, 'n:#38e8ff', null); }
  }
  // une voiture aux formes arrondies : carrosserie, vitres teintées, jantes, phares
  // 🔧 la voiture personnalisée au Garage Paradise : peinture, jantes (et chromes), néons sous la caisse
  let myCarCfg = null;
  // =====================================================================================================
  // 🚗 LES VOITURES : la sportive italienne, 9 voitures modélisées ici (citadine, van, berline, pick-up, SUV, 4x4, cabriolet,
  // muscle car, limousine) et 3 vrais modèles 3D (GT de course, supercar concept, monoplace) — toutes personnalisables
  // =====================================================================================================
  const CAR_FILES = { electrique: ['/city3d/cars/electrique.glb', 113, -Math.PI / 2], gt: ['/city3d/cars/gt.glb', 112], concept: ['/city3d/cars/concept.glb', 106], f1: ['/city3d/cars/f1.glb', 114] };
  // chaque voiture modélisée : sa longueur et largeur, ses roues, le haut de la carrosserie (vue de côté, de l'arrière à l'avant)
  // et le haut de l'habitacle ; la coque est faite de tranches arrondies, comme une vraie carrosserie
  const PROC = {
    citadine: { L: 92, W: 44, R: 9.5, gc: 6, wx: [29, -29], col: '#7cc4f0', n: 3.2, top: [[-46, 25], [-43.5, 30], [-30, 31], [10, 30], [30, 27.5], [43, 24.5], [46, 20]], cab: [[-43, 30.5], [-38, 45], [-8, 47], [2, 46], [16, 30.5]] },
    van: { L: 120, W: 50, R: 11, gc: 8, wx: [38, -38], col: '#f2f2ee', n: 5, top: [[-60, 40], [-58.5, 46], [0, 47], [38, 45.5], [52, 40], [60, 31]], cab: [[-58, 46.5], [-57.5, 66], [20, 67], [32, 62], [48, 46]], vanCab: true },
    berline: { L: 114, W: 46, R: 10, gc: 6, wx: [35, -35], col: '#5e0f1d', n: 3.2, top: [[-57, 24], [-54.5, 29.5], [-40, 31], [15, 30.5], [42, 27.5], [54, 24.5], [57, 19]], cab: [[-41, 31], [-27, 45.5], [-4, 46.5], [6, 45.5], [21, 30.5]] },
    pickup: { L: 124, W: 48, R: 12.5, gc: 9, wx: [40, -40], col: '#c0161c', n: 4, top: [[-62, 31], [-60, 38], [-20, 40], [20, 39.5], [47, 37], [60, 33], [62, 26]], cab: [[-21, 40], [-18, 58], [6, 59], [14, 57.5], [27, 40]], bed: true },
    suv: { L: 114, W: 48, R: 12.5, gc: 9, wx: [36, -36], col: '#0d0e12', n: 4, top: [[-57, 32], [-55, 38], [-30, 40], [20, 39.5], [45, 36.5], [55, 33], [57, 26]], cab: [[-56, 39.5], [-52, 58], [0, 59], [10, 57], [25, 39.5]] },
    jeep: { L: 102, W: 48, R: 13.5, gc: 10, wx: [32, -32], col: '#5b5f3a', n: 6, top: [[-51, 35], [-50, 40], [20, 40.5], [45, 39.5], [50.5, 36], [51, 28]], cab: [[-50, 40.5], [-49, 58], [13, 58], [17, 57], [22, 40.5]], spare: true },
    cabrio: { L: 106, W: 46, R: 10, gc: 6, wx: [33, -33], col: '#16b3c9', n: 3.2, top: [[-53, 24], [-50.5, 29], [-30, 30.5], [10, 29.5], [35, 26.5], [50, 23.5], [53, 18.5]], open: true },
    muscle: { L: 118, W: 48, R: 11, gc: 6, wx: [37, -37], col: '#f2c40c', n: 3.6, top: [[-59, 26], [-56.5, 31], [-35, 32], [15, 31.5], [45, 29.5], [57, 27], [59, 20]], cab: [[-49, 32], [-25, 43.5], [-6, 44.5], [2, 43.5], [17, 31.5]], stripes: true },
    limo: { L: 172, W: 48, R: 10, gc: 6, wx: [57, -57], col: '#0d0e12', n: 3.4, top: [[-86, 24], [-83, 29.5], [-60, 31], [40, 30.5], [70, 27.5], [84, 24.5], [86, 19]], cab: [[-67, 31], [-53, 45], [30, 46], [38, 45], [51, 30.5]] },
  };
  let carShared = null;
  const carM = () => carShared || (carShared = { glass: new THREE.MeshPhysicalMaterial({ color: 0x0c141c, metalness: .2, roughness: .04, transparent: true, opacity: .86, envMapIntensity: 1.6 }), rubber: new THREE.MeshStandardMaterial({ color: 0x111214, roughness: .9 }), rim: new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: .95, roughness: .2 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: .6, metalness: .2 }), well: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 1 }), head: new THREE.MeshStandardMaterial({ color: 0xfff7e0, emissive: 0xfff2d0, emissiveIntensity: .9, roughness: .1 }), tail: new THREE.MeshStandardMaterial({ color: 0x7a0606, emissive: 0xff1a1a, emissiveIntensity: .8, roughness: .2 }), seat: new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: .6 }) });
  // une courbe douce qui passe par les points (x, y) donnés
  const prof = pts => x => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; if (x <= x1) { const t = (x - x0) / (x1 - x0), k = (1 - Math.cos(t * Math.PI)) / 2; return y0 + (y1 - y0) * k; } } return pts[pts.length - 1][1]; };
  // une coque : des tranches arrondies (« super-ellipses ») le long de la voiture, fermées aux deux bouts
  function loft(x0, x1, top, bot, half, o = {}) {
    const NS = o.ns || 26, SG = o.sg || 18, n = o.n || 3.2, tum = o.tum || 0, pos = [], idx = [];
    const ring = x => { const yt = top(x), yb = bot(x), hw = half(x), yc = (yt + yb) / 2, ry = Math.max(.5, (yt - yb) / 2), r = [];
      for (let k = 0; k < SG; k++) { const a = k / SG * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), y = yc + ry * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n), w = hw * (1 - tum * Math.max(0, (y - yb) / (yt - yb + 1e-6))), z = w * Math.sign(c) * Math.pow(Math.abs(c), 2 / n); r.push([x, y, z]); }
      return r; };
    const rings = []; for (let i = 0; i <= NS; i++) { const t = i / NS, x = x0 + (x1 - x0) * (.5 - .5 * Math.cos(t * Math.PI)); rings.push(ring(x)); }
    for (const r of rings) for (const p of r) pos.push(...p);
    for (let i = 0; i < NS; i++) for (let k = 0; k < SG; k++) { const a = i * SG + k, b = i * SG + (k + 1) % SG, c = (i + 1) * SG + k, d = (i + 1) * SG + (k + 1) % SG; idx.push(a, c, b, b, c, d); }
    for (const [ri, flip] of [[0, true], [NS, false]]) { const ci = pos.length / 3, r = rings[ri], cy = r.reduce((s, p) => s + p[1], 0) / SG; pos.push(r[0][0] + (flip ? -1.2 : 1.2), cy, 0); for (let k = 0; k < SG; k++) { const a = ri * SG + k, b = ri * SG + (k + 1) % SG; if (flip) idx.push(ci, a, b); else idx.push(ci, b, a); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  function procCar(model, lod = 0) {
    const D = PROC[model], C = carM(), g = new THREE.Group(), body = new THREE.Group(); body.name = 'body'; g.add(body);
    const paint = new THREE.MeshPhysicalMaterial({ color: D.col, metalness: .55, roughness: .22, clearcoat: 1, clearcoatRoughness: .06 });
    const add = (geo, mat, flag) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; if (flag) m.userData[flag] = true; body.add(m); return m; };
    const L = D.L, xr = -L / 2, xf = L / 2, top = prof(D.top), belt = Math.max(...D.top.map(p => p[1]));
    const half = x => { const e = Math.abs(x) / (L / 2); return D.W / 2 * (e < .78 ? 1 : 1 - Math.pow((e - .78) / .22, 2) * .3); };
    const bot = x => { const e = Math.abs(x) / (L / 2); return D.gc + (e > .82 ? (e - .82) / .18 * 5 : 0); };
    const Q = lod ? { ns: 10, sg: 10 } : {};
    add(loft(xr, xf, top, bot, half, { n: D.n, ...Q }), paint, 'body');
    // les passages de roue (sombres) et les roues
    if (!lod) for (const x of D.wx) for (const sd of [-1, 1]) { const w = new THREE.CylinderGeometry(D.R + 2.2, D.R + 2.2, 2, 20, 1, false, 0, Math.PI); w.rotateX(Math.PI / 2); w.rotateZ(Math.PI / 2 * 0); w.translate(x, D.R, sd * (half(x) - .6)); add(w, C.well); }
    if (D.cab) { const c0 = D.cab[0][0], c1 = D.cab[D.cab.length - 1][0], ct = prof(D.cab), cb = x => top(x) - 2, ch = x => half(x) * .9;
      add(loft(c0, c1, ct, cb, ch, { n: D.vanCab ? 5 : 3.6, tum: .2, ...(lod ? { ns: 8, sg: 10 } : { ns: 20, sg: 16 }) }), D.vanCab ? paint : C.glass, D.vanCab ? 'body' : 'glass');
      // le toit, peint, posé sur les vitres (pas sur le van, déjà tout peint)
      if (!D.vanCab) { const t0 = c0 + (c1 - c0) * .14, t1 = c1 - (c1 - c0) * .3; add(loft(t0, t1, x => ct(x) + .6, x => ct(x) - 3.2, x => ch(x) * .9, { n: 4, ns: lod ? 6 : 14, sg: lod ? 8 : 14 }), paint, 'body'); }
      else { const ws = new THREE.PlaneGeometry(22, D.W * .78); ws.rotateY(Math.PI / 2); ws.rotateZ(-.62); ws.translate(c1 - 9, top(c1) + 11, 0); add(ws, C.glass, 'glass'); for (const sd of [-1, 1]) { const sw = new THREE.PlaneGeometry(46, 12); sw.translate(-20, top(0) + 11, sd * (half(0) * .9 + .3)); if (sd < 0) sw.rotateY(Math.PI); add(sw, C.glass, 'glass'); } } }
    if (lod) { g.userData = { len: L, h: D.cab ? Math.max(...D.cab.map(p => p[1])) : belt, w: D.W, proc: true }; return g; }
    if (D.open) { const ws = new THREE.BoxGeometry(1.4, 14, D.W * .82); ws.rotateZ(.55); ws.translate(14, belt + 6, 0); add(ws, C.glass, 'glass'); for (const sd of [-1, 1]) { const seat = new THREE.BoxGeometry(12, 16, 15); seat.translate(-10, belt + 1, sd * 10); add(seat, C.seat); } const tub = new THREE.BoxGeometry(46, 2, D.W * .78); tub.translate(-6, belt - .5, 0); add(tub, C.seat); }
    if (D.bed) { for (const [w, d, x, z] of [[40, 2.4, -41, D.W / 2 - 2], [40, 2.4, -41, -D.W / 2 + 2], [2.4, D.W - 3, -61, 0]]) { const b = new THREE.BoxGeometry(w, 9, d); b.translate(x, belt + 4, z); add(b, paint, 'body'); } const fl = new THREE.BoxGeometry(40, 1, D.W - 5); fl.translate(-41, belt + .6, 0); add(fl, C.dark); }
    if (D.stripes) for (const sd of [-1, 1]) { const st = new THREE.BoxGeometry(L - 10, .5, 5); st.translate(0, 0, 0); const m = add(st, new THREE.MeshStandardMaterial({ color: 0x111111, roughness: .4 })); m.position.set(0, belt + .8, sd * 4); }
    // les pare-chocs, la calandre, les phares, les feux, les rétroviseurs, les poignées
    const fy = top(xf) - 6, ry = top(xr) - 6;
    { const gr = new THREE.BoxGeometry(1.2, 5, D.W * .44); gr.translate(xf + .2, fy - 3, 0); add(gr, C.dark); }
    for (const [x, yy] of [[xf - 1, D.gc + 3], [xr + 1, D.gc + 3]]) { const b = new THREE.BoxGeometry(3, 4, half(x) * 1.7); b.translate(x, yy, 0); add(b, C.dark); }
    for (const sd of [-1, 1]) { const h = new THREE.SphereGeometry(3.4, 12, 8); h.scale(.5, .65, 1.4); h.translate(xf - 2.2, fy + 1, sd * half(xf - 3) * .62); add(h, C.head);
      const t = new THREE.SphereGeometry(3, 10, 6); t.scale(.45, .6, 1.5); t.translate(xr + 1.6, ry + 1, sd * half(xr + 2) * .6); add(t, C.tail);
      if (D.cab) { const mi = new THREE.SphereGeometry(2.6, 10, 8); mi.scale(1, .8, 1.3); mi.translate(D.cab[D.cab.length - 1][0] - 4, belt + 2.5, sd * (half(0) + 2.4)); add(mi, paint, 'body'); }
      for (const x of [D.wx[0] - 22, D.wx[1] + 24]) { const hd = new THREE.BoxGeometry(5, 1.2, 1); hd.translate(x, belt - 5, sd * (half(x) + .2)); add(hd, C.rim); } }
    if (D.spare) { const sp = new THREE.CylinderGeometry(D.R, D.R, 7, 18); sp.rotateZ(Math.PI / 2); sp.translate(xr - 4, 30, 0); add(sp, C.rubber); }
    // les roues : pneu, jante à rayons, moyeu
    const wheels = new THREE.Group(); wheels.name = 'wheels'; g.add(wheels);
    for (const x of D.wx) for (const sd of [-1, 1]) { const z = sd * (half(x) - 3.2);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(D.R, D.R, 7.5, 22), C.rubber); t.rotation.x = Math.PI / 2; t.position.set(x, D.R, z); t.castShadow = true; wheels.add(t);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(D.R * .66, D.R * .66, 7.9, 18), C.rim); rim.rotation.x = Math.PI / 2; rim.position.copy(t.position); rim.userData.rim = true; wheels.add(rim);
      for (let k = 0; k < 6; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(D.R * 1.22, 1.6, 1.2), C.dark); sp.rotation.z = k * Math.PI / 6 * 2 / 2 * 2 / 2; sp.rotation.z = k * Math.PI / 3; sp.position.set(x, D.R, z + sd * 4.1); wheels.add(sp); }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 8.6, 10), C.rim); hub.rotation.x = Math.PI / 2; hub.position.copy(t.position); hub.userData.rim = true; wheels.add(hub); }
    g.userData = { len: L, h: D.cab ? Math.max(...D.cab.map(p => p[1])) : belt, w: D.W, proc: true };
    return g;
  }
  // un vrai modèle 3D : on le tourne (l'avant vers +x), on le met à la bonne taille, les roues posées sur le sol
  function normalize(sc, len, rot) {
    sc.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(sc, true), size = box.getSize(new THREE.Vector3()), L = Math.max(size.x, size.z), k = len / L;
    const g = new THREE.Group(), inner = new THREE.Group(); inner.name = 'body'; g.add(inner); inner.add(sc); inner.rotation.y = rot; inner.scale.setScalar(k);
    sc.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    sc.traverse(o => { if (!o.isMesh) return; o.castShadow = true; const n = o.material?.name || ''; if (n === 'car_paint' || o.userData.body) { o.userData.body = true; } else if (n === 'car_glass' || o.userData.kind === 'glass') o.userData.glass = true; else if (n === 'car_chrome' || o.userData.kind === 'metal') o.userData.rim = true; });
    g.userData = { len, h: size.y * k, w: Math.min(size.x, size.z) * k };
    return g;
  }
  const carTpl = {};
  function italiaTpl() {
    if (carTpl.italia) return carTpl.italia;
    const ready = ASSET?.carHi ? Promise.resolve(ASSET.carHi) : (() => { const gl = new LIB.GLTFLoader(); gl.setMeshoptDecoder(LIB.Meshopt); return gl.loadAsync('/city3d/car_hi.glb').then(processCar); })();
    return (carTpl.italia = ready.then(c => normalize(c.clone(true), 108, -Math.PI / 2)).catch(e => { delete carTpl.italia; throw e; }));
  }
  function carTemplate(model) {
    if (PROC[model]) return carTpl[model] || (carTpl[model] = Promise.resolve(procCar(model)));
    if (!CAR_FILES[model]) return italiaTpl();
    if (carTpl[model]) return carTpl[model];
    const [file, len, rot0 = Math.PI / 2] = CAR_FILES[model], gl = new LIB.GLTFLoader(); gl.setMeshoptDecoder(LIB.Meshopt);
    return (carTpl[model] = gl.loadAsync(file).then(g => normalize(g.scene, len, rot0)).catch(e => { console.warn('voiture', model, e); delete carTpl[model]; return italiaTpl(); }));
  }
  // la plaque d'immatriculation
  const plateTex = {};
  function plateMat(text) {
    if (plateTex[text]) return plateTex[text];
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
    x.fillStyle = '#f7f7f2'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#1f4fbf'; x.fillRect(0, 0, 30, 64); x.fillRect(226, 0, 30, 64); x.fillStyle = '#ffd23f'; x.font = '900 16px sans-serif'; x.textAlign = 'center'; x.fillText('P', 15, 40); x.fillText('🌴', 241, 40);
    x.fillStyle = '#16171b'; x.font = '900 40px "Arial Narrow", Arial, sans-serif'; x.textBaseline = 'middle'; x.fillText(text, 128, 34, 186);
    x.strokeStyle = '#16171b'; x.lineWidth = 4; x.strokeRect(2, 2, 252, 60);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (plateTex[text] = new THREE.MeshStandardMaterial({ map: t, roughness: .4 }));
  }
  // 🎨 la peinture et sa finition (brillante, métallisée, mate, nacrée, chrome)
  function paintMat(cfg, base) {
    const col = new THREE.Color(cfg.paintHex || ({ concept: '#8a0f12', f1: '#d8261c', gt: '#f2f2f0' }[cfg.model]) || (base?.color ? '#' + base.color.getHexString() : '#c0161c')), f = cfg.finish || '';
    const m = new THREE.MeshPhysicalMaterial({ color: col, metalness: .55, roughness: .22, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.1 });
    if (f === 'metal') Object.assign(m, { metalness: .9, roughness: .32, clearcoat: .7 });
    if (f === 'mat') Object.assign(m, { metalness: .15, roughness: .78, clearcoat: 0 });
    if (f === 'nacre') Object.assign(m, { metalness: .6, roughness: .18, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [200, 800] });
    if (f === 'chrome') { m.color.lerp(new THREE.Color('#ffffff'), .45); Object.assign(m, { metalness: 1, roughness: .05, clearcoat: 1, envMapIntensity: 1.6 }); }
    return m;
  }
  function styleCar(g, cfg) {
    if (!g || !cfg) return g; const U = g.userData || {};
    g.traverse(o => { if (!o.isMesh) return;
      if (o.userData.body) { o.userData.base = o.userData.base || o.material; o.material = paintMat(cfg, o.userData.base); }
      if (o.userData.rim) { o.userData.base = o.userData.base || o.material; if (cfg.rimsHex) { o.material = o.userData.base.clone(); o.material.color = new THREE.Color(cfg.rimsHex); } else o.material = o.userData.base; }
      if (o.userData.glass) { o.userData.base = o.userData.base || o.material; const t = cfg.tint, m = o.material = o.userData.base.clone(); m.transparent = true;
        if (t === 'fumees') { m.color = new THREE.Color('#1a1f24'); m.opacity = .9; } else if (t === 'noires') { m.color = new THREE.Color('#030304'); m.opacity = .97; m.roughness = .04; } else if (t === 'miroir') { m.color = new THREE.Color('#b8c4d0'); m.metalness = 1; m.roughness = .02; m.opacity = 1; } }
    });
    for (const n of ['neon', 'spoiler', 'plate']) { let o; while ((o = g.getObjectByName(n))) o.parent.remove(o); }
    const L = U.len || 108, Wd = U.w || 46, Hh = U.h || 40;
    if (cfg.neonHex) {
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.25, Wd * 1.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(cfg.neonHex), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = 1.4; glow.name = 'neon'; g.add(glow);
    }
    if (cfg.spoiler) { // l'aileron, à l'arrière
      const sg = new THREE.Group(); sg.name = 'spoiler'; const pm = paintMat(cfg, null), y = U.proc ? Math.max(20, Hh * .62) : Hh * .55;
      if (cfg.spoiler === 'lip') { const lip = new THREE.Mesh(new THREE.BoxGeometry(8, 2.5, Wd * .9), pm); lip.position.set(-L / 2 + 6, y + 1.5, 0); sg.add(lip); }
      else { const wing = new THREE.Mesh(new THREE.BoxGeometry(12, 2, Wd * 1.02), pm); wing.position.set(-L / 2 + 6, y + 13, 0); wing.rotation.z = .08; sg.add(wing); for (const sd of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(3, 13, 2), carM().dark); post.position.set(-L / 2 + 7, y + 6, sd * Wd * .3); sg.add(post); } }
      sg.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.add(sg);
    }
    const body = g.getObjectByName('body'); if (body) { if (U.proc) body.position.y = cfg.lower ? -3.2 : 0; else body.scale.y = (body.userData.sy = body.userData.sy || body.scale.y) * (cfg.lower ? .93 : 1); }
    if (cfg.plate && cfg.model !== 'f1') for (const [x, ry] of [[-L / 2 - .6, -Math.PI / 2], [L / 2 + .6, Math.PI / 2]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(20, 5), plateMat(cfg.plate)); p.position.set(x, U.proc ? 14 : Hh * .32, 0); p.rotation.y = ry; p.name = 'plate'; g.add(p); }
    return g;
  }
  // une voiture prête à rouler (avec sa personnalisation)
  async function buildCar(cfg) { const tpl = await carTemplate(cfg?.model || 'italia'); const g = tpl.clone(true); g.userData = { ...tpl.userData }; return styleCar(g, cfg || {}); }
  const SPEED = { italia: 5, citadine: 2, van: 2, berline: 3, pickup: 3, suv: 3, jeep: 3, cabrio: 4, muscle: 4, limo: 3, gt: 5, concept: 5, f1: 5, electrique: 5 };
  const topSpeed = () => fuelLeft() <= 0 ? pushTop() : (600 + 60 * (SPEED[myCarCfg?.model] || 4)) * (myCarCfg?.fuelType === 'sp98' ? 1.05 : 1); // ⛽ le SP98 rend le moteur plus nerveux
  // 🤲 en panne : la voiture n'avance plus toute seule. On la pousse (moi, et les potes qui viennent aider)
  let pushMe = false, panneState = false, crankAt = -9, towing = false;
  const pushers = () => { let n = 0; if (A) for (const q of A.players.values()) if (q.seat?.d === A.me && q.seat.kind === 'push') n++; return n; };
  const pushTop = () => Math.min(140, (pushMe ? 42 : 0) + pushers() * 36); // ≈ 1,7 m/s tout seul, plus vite à plusieurs
  const sendPanne = () => { try { socket.emit('island_panne', { panne: panneState, pushing: pushMe }); } catch (e) {} };
  function panneTick(t, push) {
    const pn = fuelLeft() <= 0;
    if (pn !== panneState) { panneState = pn; if (pn) { pushMe = false; Engine.stall(); toast('⛽ Panne sèche ! Le moteur s\'arrête. 🤲 Pousse la voiture, 🛢️ verse un bidon, ou 🚨 appelle la dépanneuse'); } else { pushMe = false; Engine.on(); } sendPanne(); }
    if (pn && push > .1 && !pushMe && !pushers() && t - crankAt > 3.5) { crankAt = t; Engine.crank(); toast('🔑 Rrr… rrr… Le moteur ne démarre pas : il n\'y a plus d\'essence !'); }
  }
  function setPush(on) { if (!panneState) return; pushMe = !!on; sendPanne(); toast(pushMe ? '🤲 Tu pousses la voiture : avance doucement (des potes peuvent venir t\'aider)' : '✋ Tu ne pousses plus'); }
  // 🛢️ un bidon du coffre dans le réservoir
  async function useCan() {
    try { if (fuelPending > .05) { await api('/api/garage/fuel', { method: 'POST', body: { use: Math.min(5, fuelPending) } }).catch(() => {}); fuelPending = 0; }
      const r = await api('/api/garage/can/use', { method: 'POST' }); if (r.car) myCarCfg = r.car; fuelLocal = r.fuel; fuelWarned = false; pumpSound(2.4, r.used === 'elec');
      toast(r.used === 'elec' ? '🔋 Tu branches la batterie d\'appoint : +5 kWh, tu peux repartir !' : `🛢️ Tu verses le bidon de ${r.name} : +5 L, tu peux repartir jusqu'à la station !`); return true; } catch (e) { toast(e.message); return false; }
  }
  // 🚨 la dépanneuse t'emmène à la station-service (avec tes passagers)
  async function towCar() {
    if (towing) return; let r; try { r = await api('/api/garage/tow', { method: 'POST' }); } catch (e) { return toast(e.message); }
    if (r.coins != null) { state.me.coins = r.coins; window.Shop?.counter?.(); } towing = true; toast(`🚨 La dépanneuse arrive (${r.price} 💰)… ne bouge pas !`); Engine.siren?.();
    setTimeout(() => { try { socket.emit('island_taxi', 'station', a => { towing = false; if (a?.error) toast(a.error); else toast('🚨 La dépanneuse t\'a déposé à la station-service ⛽ : fais le plein !'); }); } catch (e) { towing = false; } }, 5000);
  }
  // ⛽ l'essence : un plein fait environ 8 km (les sportives boivent plus, les citadines moins)
  const THIRST = { citadine: .7, van: .9, berline: .9, cabrio: 1, suv: 1.2, jeep: 1.2, pickup: 1.3, muscle: 1.6, limo: 1.4, italia: 1.5, gt: 1.7, concept: 1.5, f1: 2, electrique: .35 };
  let fuelLocal = null, fuelPending = 0, fuelAt = 0, fuelWarned = false;
  const fuelLeft = () => fuelLocal ?? (myCarCfg?.fuel ?? 100);
  function burn(dist, t) {
    if (!dist) return; const use = dist / 200000 * 100 * (THIRST[myCarCfg?.model] || 1) * (myCarCfg?.fuelType === 'e85' ? 1.25 : 1); // l'E85 : moins cher mais on en consomme plus fuelLocal = Math.max(0, fuelLeft() - use); fuelPending += use;
    if (fuelLocal <= 0 && !fuelWarned) { fuelWarned = true; toast('⛽ Panne d\'essence ! Tu avances au ralenti : va à la station-service (GPS ⛽)'); }
    if (fuelLocal < 15 && fuelLocal > 0 && !fuelWarned && Math.round(fuelLocal) === 14) toast('⛽ Il te reste peu d\'essence : pense à faire le plein');
    if (t - fuelAt > 15 && fuelPending > .05) { fuelAt = t; const u = Math.min(5, fuelPending); fuelPending -= u; api('/api/garage/fuel', { method: 'POST', body: { use: Math.round(u * 100) / 100 } }).catch(() => {}); }
  }
  // 🖥️ le CarPlay : compteur, essence, radio, GPS, talkie, téléphone (et le plein à la station)
  let cp = null, cpAt = 0;
  function nearPump(m) { if (!m) return null; let best = null, bd = 150; for (const p of pumps) for (const [x, y] of p.spots) { const d = Math.hypot(m.x - x, m.y - y); if (d < bd) { bd = d; best = p; } } return best; }
  function carplay(show, m) {
    const root = window.Island.root(); document.body.classList.toggle('c3-driving', !!show);
    if (!show) { cp?.remove(); cp = null; return; }
    if (!cp) {
      cp = el('div', { class: 'cp' },
        el('div', { class: 'cp-dash' }, el('div', { class: 'cp-speed' }, el('b', {}, '0'), el('small', {}, 'km/h')), el('div', { class: 'cp-fuel' }, el('span', {}, '⛽'), el('i', {}, el('b')), el('em', {}, ''))),
        el('div', { class: 'cp-screen' },
          el('div', { class: 'cp-top' }, el('b', { class: 'cp-clock' }, ''), el('span', { class: 'cp-now' }, '')),
          el('div', { class: 'cp-apps' },
            el('button', { class: 'cp-app', title: 'Radio', onclick: () => cpRadio() }, el('span', {}, '🎵'), el('small', {}, 'Radio')),
            el('button', { class: 'cp-app', title: 'GPS', onclick: () => gpsMenu() }, el('span', {}, '🗺️'), el('small', {}, 'GPS')),
            el('button', { class: 'cp-app', title: 'Talkie-walkie', onclick: () => window.Talkie?.open() }, el('span', {}, '📻'), el('small', {}, 'Talkie')),
            el('button', { class: 'cp-app', title: 'Téléphone', onclick: () => window.Phone?.open() }, el('span', {}, '📞'), el('small', {}, 'Tél')),
            el('button', { class: 'cp-app', title: 'Klaxon (touche H)', onclick: () => Engine.horn() }, el('span', {}, '📯'), el('small', {}, 'Klaxon')),
            el('button', { class: 'cp-app', title: 'Couper / remettre le bruit du moteur', onclick: e => { const m = Engine.mute(); e.currentTarget.querySelector('span').textContent = m ? '🔇' : '🔊'; } }, el('span', {}, Engine.muted() ? '🔇' : '🔊'), el('small', {}, 'Moteur')),
            el('button', { class: 'cp-app cp-pump hidden', title: 'Faire le plein', onclick: () => refuel() }, el('span', {}, '⛽'), el('small', {}, 'Plein')))));
      root.append(cp);
    }
    if (performance.now() - cpAt < 200) return; cpAt = performance.now();
    cp.querySelector('.cp-speed b').textContent = Math.round(Math.abs(speed) / 24 * 3.6);
    const f = fuelLeft(); cp.querySelector('.cp-fuel b').style.width = f + '%'; cp.querySelector('.cp-fuel em').textContent = Math.round(f) + '%'; cp.querySelector('.cp-fuel').classList.toggle('low', f < 15);
    cp.querySelector('.cp-clock').textContent = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const M = typeof Media !== 'undefined' ? Media : window.Media, st = M?.current && M.playing ? `🎵 ${M.current.name}` : '';
    cp.querySelector('.cp-now').textContent = gps ? `📍 ${gps.name} · ${Math.max(1, Math.round((gps.len || 0) / 24))} m` : st || '🚗 Bonne route !';
    cp.querySelector('.cp-pump').classList.toggle('hidden', !nearPump(m));
  }
  function cpRadio() {
    const M = typeof Media !== 'undefined' ? Media : window.Media; if (!M) return toast('📻 La radio n\'est pas disponible');
    if (!M.stations?.length && !cpRadio.tried) { cpRadio.tried = true; return M.load().then(() => cpRadio()).catch(() => cpRadio()); }
    // les radios du site (réglées par l'équipe) ; s'il n'y en a pas, quelques radios publiques en direct
    const DEF = [['📻 FIP', 'https://icecast.radiofrance.fr/fip-midfi.mp3'], ['📻 France Inter', 'https://icecast.radiofrance.fr/franceinter-midfi.mp3'], ['📻 Mouv\'', 'https://icecast.radiofrance.fr/mouv-midfi.mp3'], ['📻 France Musique', 'https://icecast.radiofrance.fr/francemusique-midfi.mp3'], ['🌴 FIP Groove', 'https://icecast.radiofrance.fr/fipgroove-midfi.mp3'], ['🎸 FIP Rock', 'https://icecast.radiofrance.fr/fiprock-midfi.mp3'], ['🎷 FIP Jazz', 'https://icecast.radiofrance.fr/fipjazz-midfi.mp3'], ['🌍 FIP Monde', 'https://icecast.radiofrance.fr/fipworld-midfi.mp3']].map(([name, url]) => ({ name, url }));
    const list = M.stations?.length ? M.stations : DEF, cur = list.findIndex(x => x.url === M.current?.url);
    const body = el('div', { class: 'cp-radios' }, ...list.slice(0, 24).map((x, i) => el('button', { class: 'btn btn-sm' + (i === cur && M.playing ? ' btn-primary' : ''), onclick: () => { M.play(x); close(); toast(`🎵 ${x.name}`); } }, x.name)));
    const close = modal(el('h3', {}, '🎵 La radio de la voiture'), M.playing ? el('button', { class: 'btn btn-sm btn-danger', style: 'margin-bottom:8px', onclick: () => { M.stop(); close(); } }, '⏹ Couper la radio') : null, body, el('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:10px', onclick: () => close() }, 'Fermer'));
  }
  // ⛽ LA POMPE : comme une vraie. On choisit son carburant (chacun son prix), le plein ou un montant, on décroche le pistolet
  // et le compteur défile (litres, euros, pièces). Le diesel ne prend que du Gazole, l'électrique se branche à la borne.
  let pumpOpen = false;
  async function refuel() {
    if (pumpOpen) return false;
    let info; try { if (fuelPending > .05) { await api('/api/garage/fuel', { method: 'POST', body: { use: Math.min(5, fuelPending) } }).catch(() => {}); fuelPending = 0; } info = await api('/api/garage/pump'); } catch (e) { toast(e.message); return false; }
    const ENG = { essence: '⛽ Moteur essence', diesel: '🛢️ Moteur diesel', electrique: '⚡ Voiture électrique' }[info.engine];
    const F = info.fuels, ok = k => F[k].for === info.engine && (info.model !== 'f1' || k === 'sp98');
    const room = (100 - info.fuel) / 100 * info.tank, unit = info.engine === 'electrique' ? 'kWh' : 'L';
    let pick = info.fuelType && ok(info.fuelType) ? info.fuelType : Object.keys(F).find(ok), budget = 0, busy = false;
    const fr = n => n.toFixed(2).replace('.', ',');
    const box = el('div', { class: 'pmp' }), close = modal(box); pumpOpen = true;
    const done = () => { pumpOpen = false; close(); };
    new MutationObserver((_, o) => { if (!box.isConnected) { pumpOpen = false; o.disconnect(); } }).observe(document.body, { childList: true, subtree: true });
    const lcd = el('div', { class: 'pmp-lcd' }), nozzles = el('div', { class: 'pmp-noz' }), modes = el('div', { class: 'pmp-modes' }), go = el('button', { class: 'btn pmp-go' }), note = el('div', { class: 'pmp-note' });
    // 🛢️ un bidon de secours pour le coffre (en cas de panne)
    const cansBox = el('div', { class: 'pmp-cans' }), elecCar = info.engine === 'electrique';
    const drawCans = () => { const n = info.cans.length, k = ok(pick) ? pick : Object.keys(F).find(ok), price = info.canPrices[k];
      cansBox.replaceChildren(el('h4', {}, elecCar ? `🔋 Batterie d'appoint (coffre : ${n}/${info.canMax})` : `🛢️ Bidon de secours (coffre : ${n}/${info.canMax})`),
        el('small', {}, elecCar ? `${info.canL} kWh à brancher si la batterie est vide` : `${info.canL} L de ${F[k].name} à verser dans le réservoir si tu tombes en panne`),
        el('button', { class: 'btn btn-sm pmp-can', disabled: busy || n >= info.canMax, onclick: async () => { try { const r = await api('/api/garage/can/buy', { method: 'POST', body: { fuel: k } }); info.cans = r.cans; if (r.car) myCarCfg = r.car; if (r.coins != null) { state.me.coins = r.coins; window.Shop?.counter?.(); } toast(elecCar ? `🔋 Batterie d'appoint rangée dans le coffre (${r.price} 💰)` : `🛢️ Bidon de ${F[k].name} rangé dans le coffre (${r.price} 💰)`); drawCans(); } catch (e) { toast(e.message); } } },
          n >= info.canMax ? '🧳 Coffre plein' : `${elecCar ? '🔋' : '🛢️'} Acheter (${price} 💰)`)); };
    const est = () => { const f = F[pick], L = budget ? Math.min(room, budget / f.price) : room; return { L, coins: Math.max(1, Math.ceil(L * f.price - 1e-9)), eur: L * f.eur }; };
    const screen = (L, eur, c, head) => lcd.replaceChildren(el('small', {}, head || (F[pick].name + ' · ' + fr(F[pick].eur) + ' €/' + unit)),
      el('div', { class: 'pmp-row' }, el('span', {}, 'MONTANT'), el('b', {}, fr(eur) + ' €')), el('div', { class: 'pmp-row' }, el('span', {}, 'VOLUME'), el('b', {}, fr(L) + ' ' + unit)), el('div', { class: 'pmp-row pmp-c' }, el('span', {}, 'PIÈCES'), el('b', {}, c + ' 💰')));
    const draw = () => {
      nozzles.replaceChildren(...Object.entries(F).map(([k, f]) => el('button', { class: 'pmp-n' + (k === pick ? ' on' : '') + (ok(k) ? '' : ' no'), style: `--c:${f.color}`, disabled: busy, onclick: () => { if (!ok(k)) { toast(info.engine === 'electrique' ? '⚡ Ta voiture est électrique : prends la borne' : info.engine === 'diesel' ? '🚫 Ta voiture roule au Gazole' : k === 'gazole' ? '🚫 Le pistolet Gazole ne rentre pas dans un réservoir essence' : '🏆 La monoplace ne roule qu\'au SP98'); return; } pick = k; draw(); } },
        el('i', {}, k === 'elec' ? '🔌' : '⛽'), el('b', {}, f.short), el('span', {}, fr(f.eur) + ' €'), el('small', {}, f.price + ' 💰/' + (f.unit || 'L')))));
      modes.replaceChildren(...[[0, '🔝 Le plein'], [10, '10 💰'], [20, '20 💰'], [40, '40 💰']].map(([v, t]) => el('button', { class: 'btn btn-sm' + (budget === v ? ' btn-primary' : ''), disabled: busy, onclick: () => { budget = v; draw(); } }, t)));
      drawCans(); const e = est(); screen(0, 0, 0, `${F[pick].name} · ${fr(F[pick].eur)} €/${unit}`);
      note.textContent = `${F[pick].info} · ${budget ? 'environ' : 'le plein :'} ${fr(e.L)} ${unit} = ${e.coins} 💰`;
      go.textContent = busy ? (info.engine === 'electrique' ? '🔌 Charge en cours…' : '⛽ Ça coule… (ne raccroche pas !)') : info.engine === 'electrique' ? '🔌 Brancher et charger' : '⛽ Décrocher le pistolet'; go.disabled = busy || room < .5;
    };
    go.onclick = async () => {
      if (busy) return; busy = true; draw();
      let r; try { r = await api('/api/garage/refuel', { method: 'POST', body: { fuel: pick, budget } }); } catch (e) { busy = false; draw(); toast(e.message); return; }
      if (r.coins != null) { state.me.coins = r.coins; window.Shop?.counter?.(); }
      const P0 = nearPump(A.players.get(A.me)), dur = Math.min(7, 1.6 + r.liters / 12), t0 = performance.now();
      if (P0) P0.fill = { t0: t0 / 1000, liters: r.liters, dur, name: r.fuelName, eur: r.eur, unit };
      const snd = pumpSound(dur, info.engine === 'electrique');
      const tick = () => { const k = Math.min(1, (performance.now() - t0) / 1000 / dur), L = r.liters * k; screen(L, L * r.eur, Math.round(r.price * k), `${r.fuelName} · en cours…`); lcd.style.setProperty('--k', k);
        if (k < 1 && box.isConnected) return requestAnimationFrame(tick);
        snd?.click?.(); fuelLocal = null; fuelWarned = false; if (r.car) myCarCfg = r.car;
        screen(r.liters, r.liters * r.eur, r.price, r.full ? '✅ Plein terminé · Merci !' : '✅ Terminé · Merci !');
        note.replaceChildren(el('b', {}, '🧾 Ticket : '), `${fr(r.liters)} ${unit} de ${r.fuelName} — ${r.price} 💰`);
        go.textContent = '🚗 Raccrocher et repartir'; go.disabled = false; go.onclick = done; };
      requestAnimationFrame(tick);
    };
    box.append(el('div', { class: 'pmp-head' }, el('b', {}, '⛽ PARADISE ÉNERGIES'), el('small', {}, `${ENG} · ${info.tank} ${unit} · ${Math.round(info.fuel)} %`)),
      el('div', { class: 'pmp-gauge' }, el('i', { style: `width:${info.fuel}%` })), lcd, el('h4', {}, info.engine === 'electrique' ? 'La borne' : 'Choisis ton carburant'), nozzles, el('h4', {}, 'Combien ?'), modes, note, go, cansBox,
      el('button', { class: 'btn btn-ghost pmp-x', onclick: done }, 'Fermer'));
    draw(); return true;
  }
  // le bruit : le moteur de la pompe qui ronronne, l'essence qui coule (ou le bourdonnement de la borne), puis le « clac » du pistolet
  function pumpSound(dur, elec) {
    try { const C = new (window.AudioContext || window.webkitAudioContext)(), t = C.currentTime, out = C.createGain(); out.gain.value = .0001; out.connect(C.destination); out.gain.exponentialRampToValueAtTime(.5, t + .15); out.gain.setValueAtTime(.5, t + dur); out.gain.exponentialRampToValueAtTime(.0001, t + dur + .2);
      const n = C.sampleRate * 2, b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const ns = C.createBufferSource(); ns.buffer = b; ns.loop = true; const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = elec ? 3000 : 900; bp.Q.value = elec ? 4 : .8; const ng = C.createGain(); ng.gain.value = elec ? .02 : .09; ns.connect(bp).connect(ng).connect(out); ns.start(t); ns.stop(t + dur + .3);
      const o = C.createOscillator(); o.type = elec ? 'sine' : 'sawtooth'; o.frequency.value = elec ? 100 : 118; const og = C.createGain(); og.gain.value = elec ? .05 : .025; const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; o.connect(lp).connect(og).connect(out); o.start(t); o.stop(t + dur + .3);
      if (!elec) { // le glouglou dans le réservoir
        const gl = C.createBiquadFilter(); gl.type = 'bandpass'; gl.Q.value = 6; const gg = C.createGain(); gg.gain.value = .05; ns.connect(gl).connect(gg).connect(out); for (let x = 0; x < dur; x += .09) gl.frequency.setValueAtTime(300 + Math.random() * 500, t + x); }
      setTimeout(() => C.close().catch(() => {}), (dur + 2) * 1000);
      return { click() { try { const t2 = C.currentTime, s = C.createBufferSource(), g = C.createGain(), f = C.createBiquadFilter(); s.buffer = b; f.type = 'highpass'; f.frequency.value = 1500; g.gain.setValueAtTime(.6, t2); g.gain.exponentialRampToValueAtTime(.001, t2 + .06); s.connect(f).connect(g).connect(C.destination); s.start(t2); s.stop(t2 + .08); } catch (e) {} } };
    } catch (e) { return null; }
  }
  function carMesh(color, hi) {
    if (ASSET) { // la vraie voiture, avec sa couleur
      const g = new THREE.Group(), m = (hi ? ASSET.carHi : ASSET.carLo).clone(true), paint = new THREE.Color(color);
      m.traverse(o => { if (o.isMesh && o.userData.body) { o.material = o.material.clone(); o.material.color = paint; o.material.metalness = .7; o.material.roughness = .22; } });
      m.scale.setScalar(19); m.rotation.y = -Math.PI / 2; g.add(m); return g; // l'avant de la voiture dans le sens où elle roule
    }
    const g = new THREE.Group();
    const paint = STD({ color, metalness: .55, roughness: .28, envMapIntensity: 1.2 }); paint.userData = {}; const glass = STD({ color: 0x0f1a24, metalness: .3, roughness: .05, envMapIntensity: 1.5 });
    const tire = STD({ color: 0x111214, roughness: .9 }), rim = STD({ color: 0xc8ccd2, metalness: .9, roughness: .25 });
    const prof = new THREE.Shape(); prof.moveTo(-38, 6); prof.lineTo(38, 6); prof.quadraticCurveTo(40, 6, 40, 12); prof.lineTo(39, 18); prof.quadraticCurveTo(36, 21, 26, 21); prof.lineTo(14, 22); prof.lineTo(4, 33); prof.lineTo(-18, 33); prof.lineTo(-27, 22); prof.lineTo(-36, 21); prof.quadraticCurveTo(-40, 20, -40, 14); prof.lineTo(-40, 10); prof.quadraticCurveTo(-40, 6, -38, 6);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(prof, { depth: 32, bevelEnabled: true, bevelThickness: 2.5, bevelSize: 2, bevelSegments: 2, curveSegments: 6 }), paint); body.position.z = -16; body.userData.paint = true; g.add(body);
    const win = new THREE.Shape(); win.moveTo(12, 23); win.lineTo(3, 32); win.lineTo(-17, 32); win.lineTo(-25, 23); win.closePath();
    const wm = new THREE.Mesh(new THREE.ExtrudeGeometry(win, { depth: 34.5, bevelEnabled: false }), glass); wm.position.z = -17.25; wm.scale.set(1, 1, 1); g.add(wm);
    for (const x of [-24, 24]) for (const z of [-17.5, 17.5]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 6, 16), tire); w.rotation.x = Math.PI / 2; w.position.set(x, 7.5, z); g.add(w); const r = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 6.4, 10), rim); r.rotation.x = Math.PI / 2; r.position.set(x, 7.5, z); g.add(r); }
    const head = new THREE.MeshBasicMaterial({ color: 0xfff7e0, toneMapped: false }), tail = new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false });
    for (const z of [-11, 11]) { const h = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.5, 7), head); h.position.set(41.5, 14, z); g.add(h); const t = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.5, 7), tail); t.position.set(-41.5, 15, z); g.add(t); }
    g.traverse(o => { if (o.isMesh) { o.castShadow = SH; } });
    return g;
  }
  let shutNow = null;
  let skyRan = false;
  function sky(force) { skyRan = false; sky0(force); if (skyRan) weatherLight(); } // (la météo assombrit le ciel à chaque fois qu'il est redessiné)
  function sky0(force) {
    const n = A.nightLevel(), bucket = Math.round(n * 10);
    const shut = !!(window.CityMap && !CityMap.shopsOpen()); if (!force && bucket === nightNow && shut === shutNow) return; nightNow = bucket; shutNow = shut; skyRan = true;
    const top = new THREE.Color('#2f6fc0').lerp(new THREE.Color('#03071a'), n), mid = new THREE.Color('#8ec0ec').lerp(new THREE.Color('#0d1638'), n), hor = new THREE.Color('#e9f2fb').lerp(new THREE.Color('#2a2f55'), n);
    const p = skyGeo.attributes.position, c = skyGeo.attributes.color;
    for (let i = 0; i < p.count; i++) { const k = Math.max(0, p.getY(i) / 11000); const col = k < .25 ? hor.clone().lerp(mid, k / .25) : mid.clone().lerp(top, Math.min(1, (k - .25) / .75)); c.setXYZ(i, col.r, col.g, col.b); }
    c.needsUpdate = true;
    scene.fog = new THREE.Fog(hor.clone().lerp(mid, .35), mobile() ? 2200 : 3000, mobile() ? 14000 : 22000);
    hemi.intensity = .6 - n * .45; sun.intensity = 2.6 - n * 2.4; sun.color.set(n > .3 ? 0xaab8ff : 0xfff0d6);
    sunDisc.material.opacity = 1 - n; for (const cl of clouds) cl.material.opacity = .85 - n * .6;
    for (const m of glowMats) m.emissiveIntensity = m.userData.store && shut ? .02 : m.userData.sign ? .6 + n * .8 : n * 1.6; // 🕘 les vitrines s'éteignent quand les commerces ferment // les fenêtres et les vitrines s'allument la nuit
    if (ASSET) { // le jour : un vrai ciel en photo (nuages, lumière), la nuit : le ciel étoilé sombre
      const day = n < .55; dome.visible = !day; sunDisc.visible = !day; for (const cl of clouds) cl.visible = !day;
      R.toneMappingExposure = day ? .82 : 1.05; hemi.intensity *= day ? .45 : 1; sun.intensity *= day ? .85 : 1;
      if (day) { scene.background = ASSET.sky; scene.backgroundIntensity = 1 - n * 1.2; scene.backgroundBlurriness = 0; scene.environment = ASSET.skyEnv; scene.fog.color.set('#c3ccd6').lerp(new THREE.Color('#2a2f55'), n); if (lampMat) lampMat.emissiveIntensity = .2 + n * 3; return; }
      scene.background = null;
    }
    if (lampMat) lampMat.emissiveIntensity = .2 + n * 3;
    // les reflets du ciel (sur les vitres, la peinture des voitures…)
    const env = new THREE.Scene(); const eg = new THREE.SphereGeometry(100, 24, 12), ec = [];
    for (let i = 0; i < eg.attributes.position.count; i++) { const k = Math.max(-1, eg.attributes.position.getY(i) / 100); const col = k < 0 ? new THREE.Color(0x3a3f45).lerp(hor, 1 + k) : hor.clone().lerp(top, k); ec.push(col.r, col.g, col.b); }
    eg.setAttribute('color', new THREE.Float32BufferAttribute(ec, 3)); env.add(new THREE.Mesh(eg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const sunB = new THREE.Mesh(new THREE.SphereGeometry(8, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .95, .85).multiplyScalar(n > .3 ? 2 : 30) })); sunB.position.set(-50, 70, 55); env.add(sunB);
    envRT?.dispose(); envRT = pmrem.fromScene(env, .02); scene.environment = envRT.texture;
    eg.dispose();
  }
  // ---------- 🧍 les personnages, aux formes arrondies ----------
  const SKIN = ['#f1c7a4', '#e0ac85', '#c68863', '#8d5a3b', '#5c3a24'], HAIR = ['#2a1a10', '#6b3f1f', '#d8a64a', '#151515', '#8a4a24', '#c43b2b'];
  // un personnage animé : src = un des modèles, k = sa taille
  function makeHuman(src, k = src.k, deco = '') {
    const g = new THREE.Group(), m = LIB.SK.clone(src.scene);
    m.scale.multiplyScalar(k); m.rotation.y = src.turn; g.add(m);
    { const D = parseDeco(deco), t = +D.tall || 1, b = +D.build || 1; if (t !== 1 || b !== 1) m.scale.set(m.scale.x * b, m.scale.y * t, m.scale.z * b); } // 📏 sa taille et sa corpulence
    const mixer = new THREE.AnimationMixer(m), act = {};
    for (const n in src.clips) act[n] = mixer.clipAction(src.clips[n]);
    act.idle.play();
    const h = { g, mixer, act, cur: 'idle', model: m };
    if (deco) try { dress(h, deco, src); } catch (e) { console.warn('accessoires 3D', e); }
    return h;
  }
  // pour les autres jeux 3D : three.js, ses outils, et les personnages
  async function kit() {
    if (!THREE) THREE = await loadThree();
    if (!PEOPLE) {
      const gl = new LIB.GLTFLoader(); gl.setMeshoptDecoder(LIB.Meshopt); const glb = f => gl.loadAsync('/city3d/' + f);
      const [am, af, ...ppl] = await Promise.all([glb('anim_m.glb'), glb('anim_f.glb'), ...MEN.map(n => glb(n + '.glb')), ...WOMEN.map(n => glb(n + '.glb'))]);
      if (!PEOPLE) PEOPLE = peopleFrom(am, af, ppl);
    }
    return { THREE, LIB, people: PEOPLE, makeHuman, pick: pickHuman, outfitKey, lookKey, loadOutfit, ACC3D, car: cfg => styleCar(carMesh(new THREE.Color(cfg?.paintHex || '#c0161c'), true), cfg), carAsync: cfg => buildCar(cfg), hasRealCar: () => !!ASSET };
  }
  function human(p) {
    if (ASSET && PEOPLE) { const mk = outfitKey(p); return { ...makeHuman(PEOPLE.by[mk], undefined, p.deco || ''), mk, lk: lookKey(p) }; }
    const id = p.id || 0, g = new THREE.Group();
    const shirt = STD({ color: p.color || '#8b6cff', roughness: .8 }), pants = STD({ color: [0x2a3550, 0x3b3b40, 0x5a4632, 0x1d2430][id % 4], roughness: .85 }), skin = STD({ color: SKIN[id % SKIN.length], roughness: .7 }), hair = STD({ color: HAIR[id % HAIR.length], roughness: .9 }), shoe = STD({ color: 0x141414, roughness: .6 });
    const legL = new THREE.Group(), legR = new THREE.Group(), armL = new THREE.Group(), armR = new THREE.Group();
    for (const [L, x] of [[legL, -4.5], [legR, 4.5]]) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(3.8, 22, 4, 8), pants); m.position.y = -14; L.add(m); const s = new THREE.Mesh(new THREE.CapsuleGeometry(3.4, 5, 4, 8), shoe); s.rotation.x = Math.PI / 2; s.position.set(0, -28, 2.5); L.add(s); L.position.set(x, 31, 0); g.add(L); }
    const hips = new THREE.Mesh(new THREE.CapsuleGeometry(7.5, 4, 4, 10), pants); hips.rotation.z = Math.PI / 2; hips.position.y = 32; g.add(hips);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(8.5, 12, 6, 12), shirt); torso.position.y = 45; torso.scale.set(1, 1, .7); g.add(torso);
    for (const [Ar, x] of [[armL, -11.5], [armR, 11.5]]) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(2.8, 18, 4, 8), shirt); m.position.y = -10; Ar.add(m); const h = new THREE.Mesh(new THREE.SphereGeometry(2.8, 8, 6), skin); h.position.y = -22; Ar.add(h); Ar.position.set(x, 55, 0); g.add(Ar); }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 4, 8), skin); neck.position.y = 58.5; g.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 12), skin); head.position.y = 66; head.scale.set(.92, 1.05, .95); g.add(head);
    const hr = new THREE.Mesh(new THREE.SphereGeometry(7.4, 16, 10, 0, Math.PI * 2, 0, Math.PI * .55), hair); hr.position.y = 67; hr.rotation.x = -.25; g.add(hr);
    if (p.gender === 'f') { const lh = new THREE.Mesh(new THREE.CapsuleGeometry(5.5, 10, 4, 8), hair); lh.position.set(0, 60, -4.5); lh.scale.set(1.1, 1, .6); g.add(lh); }
    for (const x of [-2.6, 2.6]) { const e = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: 0x1a1a1a })); e.position.set(x, 67, 6.4); g.add(e); }
    g.traverse(o => { if (o.isMesh) o.castShadow = SH; }); g.scale.setScalar(HS);
    return { g, legL, legR, armL, armR };
  }
  function tag(p, o) {
    const said = p.said && Date.now() - (p.saidAt || 0) < 7000 ? p.said : '', key = (p.username || '') + '|' + said + '|' + (p.role || '') + (p.gender || '');
    if (o.tagKey === key) return; o.tagKey = key;
    const W = 512, H = 256, c = o.tagC || (o.tagC = document.createElement('canvas')); c.width = W; c.height = H; const g = c.getContext('2d');
    g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    const col = (p.role === 'admin' || p.role === 'superadmin') ? '#ff2d55' : p.gender === 'f' ? '#ff4fd8' : p.gender === 'h' ? '#2fa8ff' : '#c3b8ff';
    g.font = '800 40px Outfit, Inter, sans-serif'; const nm = p.username || '', tw = Math.min(W - 20, g.measureText(nm).width + 36);
    g.fillStyle = 'rgba(10,8,20,.6)'; rr(g, W / 2 - tw / 2, H - 62, tw, 54, 27); g.fill();
    g.fillStyle = col; g.fillText(nm, W / 2, H - 34, W - 40);
    if (said) {
      g.font = '700 32px Outfit, Inter, sans-serif'; const words = said.split(' '), lines = []; let line = '';
      for (const w of words) { const t2 = line ? line + ' ' + w : w; if (g.measureText(t2).width > W - 80 && line) { lines.push(line); line = w; } else line = t2; } if (line) lines.push(line);
      const L = lines.slice(0, 3), bw = Math.min(W - 16, Math.max(...L.map(l => g.measureText(l).width)) + 40), bh = L.length * 38 + 22, by = H - 78 - bh;
      g.fillStyle = 'rgba(255,255,255,.96)'; rr(g, W / 2 - bw / 2, by, bw, bh, 22); g.fill(); g.beginPath(); g.moveTo(W / 2 - 12, by + bh); g.lineTo(W / 2, by + bh + 14); g.lineTo(W / 2 + 12, by + bh); g.fill();
      g.fillStyle = '#1c1430'; L.forEach((l, i) => g.fillText(l, W / 2, by + 29 + i * 38));
    }
    if (!o.tag) { o.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), transparent: true, depthWrite: false, toneMapped: false })); o.tag.scale.set(56, 28, 1); o.tag.renderOrder = 10; scene.add(o.tag); }
    else o.tag.material.map.needsUpdate = true;
  }
  function person(p, t, dt) {
    let o = people.get(p.id);
    if (!o) { const h = human(p); scene.add(h.g); o = { ...h, x: p.x, y: p.y, face: 0, walk: 0 }; people.set(p.id, o); }
    else if (o.lk && o.lk !== lookKey(p)) { /* 👗 nouvelle tenue : on change le personnage */ scene.remove(o.g); const h = human(p); scene.add(h.g); Object.assign(o, h); }
    const mine = p.id === A.me, tx = mine ? pos.x : p.x, ty = mine ? pos.y : p.y;
    const nx = o.x + (tx - o.x) * .25, ny = o.y + (ty - o.y) * .25, dx = nx - o.x, dy = ny - o.y, sp = Math.hypot(dx, dy) / Math.max(dt, .001);
    if (Math.hypot(dx, dy) > .3) o.face = Math.atan2(dx, dy);
    if (Math.hypot(dx, dy) > .5) o.hd = Math.atan2(dy, dx);
    o.x = nx; o.y = ny; o.g.position.set(o.x, onWalk(o.x, o.y) ? CURB : 0, o.y);
    // 🚗 les autres qui conduisent : on voit leur voiture (personnalisée) à la place du personnage
    const drv = !mine && p.driving, ck = drv ? JSON.stringify(p.car || {}) : '';
    if (drv && o.carKey !== ck) { o.carKey = ck; const k = (o.carLoad = (o.carLoad || 0) + 1); buildCar(p.car || {}).then(g => { if (o.carLoad !== k || !scene) return; if (o.car) scene.remove(o.car); o.car = g; scene.add(g); }).catch(() => {}); }
    if (!drv && o.car) { scene.remove(o.car); o.car = null; o.carKey = ''; }
    if (o.car) { o.car.position.set(o.x, 0, o.y); o.car.rotation.y = -(o.hd || 0); } o.carMoving = sp > 8;
    o.g.userData.inCar = drv;
    o.g.rotation.y = mine ? Math.atan2(-Math.sin(yaw), -Math.cos(yaw)) : o.face;
    const moving = (sp > 12 || (mine && Math.abs(speed) > 5)) && !(mine ? ride : p.ride), run = mine ? Math.abs(speed) > 80 : sp > 80;
    if (o.mixer) { // le vrai personnage : on passe en douceur d'une animation à l'autre
      const want = p.action === 'dance' ? 'dance' : moving ? (run ? 'run' : 'walk') : 'idle';
      if (moving && EMOTES[p.action] && mine) stopEmote();
      if (want !== o.cur) { const a = o.act[want]; a.reset().play(); o.act[o.cur].crossFadeTo(a, .25, false); o.cur = want; }
      const v = mine ? Math.abs(speed) : sp; if (o.act.walk) o.act.walk.timeScale = Math.max(.7, Math.min(1.6, v / 36)); if (o.act.run) o.act.run.timeScale = Math.max(.8, Math.min(1.5, v / 100)); // les pas suivent la vitesse
      o.mixer.update(dt);
      emotePose(o, p.action, t);
      tag(p, o); o.tag.position.set(o.x, o.g.position.y + 54, o.y);
      return o;
    }
    o.walk += dt * (moving ? (run ? 15 : 10) : 0); const sw = moving ? Math.sin(o.walk) * (run ? .9 : .6) : 0;
    o.legL.rotation.x = sw; o.legR.rotation.x = -sw; o.armL.rotation.x = -sw * .9; o.armR.rotation.x = sw * .9;
    if (p.action === 'dance') { o.armL.rotation.z = Math.sin(t * 8) * 1.2 + .4; o.armR.rotation.z = -Math.sin(t * 8) * 1.2 - .4; o.g.position.y += Math.abs(Math.sin(t * 8)) * 2.5; } else { o.armL.rotation.z = .06; o.armR.rotation.z = -.06; }
    tag(p, o); o.tag.position.set(o.x, o.g.position.y + 60, o.y);
    return o;
  }
  // ---------- 🐾 les animaux de compagnie : ils trottinent derrière leur maître (le même dessin que sur le plan) ----------
  function petFollow(p, o, t, dt) {
    const P = p.pet;
    if (!P) { if (o.pet) { scene.remove(o.pet.s); o.pet.s.material.map.dispose(); o.pet.s.material.dispose(); o.pet = null; } return; }
    if (!o.pet) { const c = document.createElement('canvas'); c.width = c.height = 256; const T = new THREE.CanvasTexture(c); T.colorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T, transparent: true, depthWrite: false })); s.center.set(.5, .04); scene.add(s);
      const side = p.id % 2 ? 1 : -1; o.pet = { s, c, key: '', at: 0, x: o.x - side * 24, y: o.y + 14, side }; }
    const Q = o.pet, r = o.g.rotation.y, fx = Math.sin(r), fy = Math.cos(r);
    const tx = o.x - fx * 26 + fy * Q.side * 18, ty = o.y - fy * 26 - fx * Q.side * 18;
    const k = Math.min(1, dt * 4); Q.x += (tx - Q.x) * k; Q.y += (ty - Q.y) * k;
    const moving = Math.hypot(tx - Q.x, ty - Q.y) > 3, hop = moving ? Math.abs(Math.sin(t * 14 + p.id)) * 3 : Math.abs(Math.sin(t * 2.5 + p.id)) * .8;
    const size = ({ bebe: 15, ado: 18, adulte: 21, legende: 24 }[P.stage] || 17);
    Q.s.scale.set(size, size, 1); Q.s.position.set(Q.x, (onWalk(Q.x, Q.y) ? CURB : 0) + hop, Q.y); Q.s.visible = o.g.visible;
    // on redessine l'animal quand il change, et un peu en continu s'il marche (ses pattes bougent)
    const key = [P.icon, P.species, P.stage, P.acc, P.creature, P.mood].join('|');
    if (key !== Q.key || (P.creature && moving && t - Q.at > .12)) {
      Q.key = key; Q.at = t; const g = Q.c.getContext('2d'); g.clearRect(0, 0, 256, 256); g.save(); g.translate(128, 236);
      if (P.stage === 'legende') { g.shadowColor = '#ffd76a'; g.shadowBlur = 24; }
      if (P.creature && window.Look?.drawCreature) { const kk = 3.6; g.save(); g.translate(0, -20 * kk); g.scale(kk, kk); window.Look.drawCreature(g, P.species, { t, walking: moving, seed: p.id + 7 }); g.restore(); }
      else { g.font = '170px "Noto Color Emoji", "Apple Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(P.icon || '🐾', 0, 0); }
      g.shadowBlur = 0;
      if (P.acc) { g.font = '84px "Noto Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(P.acc, 0, -150); }
      if (P.mood === 'sad' || P.mood === 'starving') { g.font = '56px sans-serif'; g.fillText(P.mood === 'starving' ? '🍖' : '💧', 78, -110); }
      g.restore(); Q.s.material.map.needsUpdate = true;
    }
  }
  // est-ce qu'on est sur un trottoir (un peu plus haut que la route) ?
  const onWalk = () => false; // (les trottoirs sont presque au niveau de la rue)
  // ---------- 🚗 conduire une voiture ----------
  let myCar = null;
  // 🔧 la voiture réglée au Garage : on la charge, et on la refait quand on la change
  const loadCarCfg = () => api('/api/garage').then(r => { myCarCfg = r.car; }).catch(() => {});
  if (typeof socket !== 'undefined') { socket.on('garage_car', c => { const look = o => JSON.stringify({ ...o, fuel: 0, fuelType: 0, cans: 0 }), same = myCarCfg && look(myCarCfg) === look(c); myCarCfg = c; fuelLocal = null; if (same) return; /* ⛽ juste le plein : on ne reconstruit pas la voiture */ if (myCar && scene) { scene.remove(myCar); myCar = null; if (driving) spawnMyCar(); } }); socket.on('connect', loadCarCfg); }
  setTimeout(loadCarCfg, 3000);
  let carLoading = 0;
  function spawnMyCar() { const k = ++carLoading; buildCar(myCarCfg || {}).then(g => { if (k !== carLoading || !scene) return; if (myCar) scene.remove(myCar); myCar = g; scene.add(g); g.visible = driving; }).catch(e => console.warn('voiture', e)); }
  // 🔊 le bruit du moteur : un vrai régime qui monte, les vitesses qui passent, le klaxon, le choc
  // 🔊 LE MOTEUR : un vrai son de moteur, fabriqué en direct. Chaque cylindre « explose » au bon moment (selon le régime),
  // et ces explosions font résonner l'échappement et le silencieux, dont le timbre ne change pas (c'est ce qui rend le son réaliste).
  // Chaque voiture a son moteur : 3 cylindres, 4 cylindres, V6, diesel (qui claque), V8 américain (qui gronde), V8 / V10 / V12 italiens
  // (qui hurlent), la Formule 1, l'électrique (qui siffle) et le jet-ski. Une boîte automatique passe les vitesses, et les sportives
  // pétaradent quand on lâche l'accélérateur.
  const ENG_PROF = {
    i3: { fire: [0, 1 / 3, 2 / 3], amp: [1, .86, .93], idle: 850, red: 6200, gears: 5, f: [[125, 3, 1], [330, 4, .55], [950, 3, .25]], pipe: .0032, lp: 900, drive: 1.7, vol: 1 },
    i4: { fire: [0, .25, .5, .75], amp: [1, .9, .96, .88], idle: 780, red: 6800, gears: 6, f: [[105, 3, 1], [280, 3, .5], [820, 3, .22]], pipe: .0038, lp: 950, drive: 1.6, vol: 1.05 },
    v6: { fire: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6], amp: [1, .8, .95, .85, .97, .78], idle: 700, red: 6500, gears: 6, f: [[95, 3, 1], [250, 3, .55], [700, 3, .25]], pipe: .0042, lp: 900, drive: 1.6, vol: 1.1 },
    diesel: { fire: [0, .25, .5, .75], amp: [1, .92, .97, .9], idle: 760, red: 4600, gears: 6, diesel: 1, turbo: 1, f: [[82, 2.5, 1], [210, 3, .5], [1700, 2, .4]], pipe: .0046, lp: 1500, drive: 1.9, vol: 0.85 },
    v8: { fire: [0, .137, .25, .388, .5, .62, .75, .882], amp: [1, .62, .95, .58, 1, .7, .9, .6], idle: 650, red: 6200, gears: 6, f: [[68, 2.5, 1.2], [155, 3, .7], [470, 3, .3]], pipe: .0055, lp: 800, drive: 2.2, crackle: .9, vol: 1 },
    v8flat: { fire: [0, .125, .25, .375, .5, .625, .75, .875], amp: [1, .85, .97, .82, 1, .87, .95, .84], idle: 1000, red: 9000, gears: 7, f: [[120, 3, 1], [340, 3, .7], [1150, 3, .38]], pipe: .0031, lp: 1300, drive: 2, crackle: .7, vol: 1.15 },
    v10: { fire: [0, .1, .2, .3, .4, .5, .6, .7, .8, .9], amp: [1, .9, .97, .88, .95, 1, .9, .96, .87, .94], idle: 1000, red: 8800, gears: 7, f: [[150, 3, 1], [420, 3, .7], [1300, 3, .42]], pipe: .0028, lp: 1400, drive: 1.9, crackle: .6, vol: 1.35 },
    v12: { fire: [0, 1 / 12, 2 / 12, 3 / 12, 4 / 12, 5 / 12, 6 / 12, 7 / 12, 8 / 12, 9 / 12, 10 / 12, 11 / 12], amp: [1, .93, .97, .9, .98, .92, 1, .93, .96, .91, .97, .92], idle: 950, red: 9200, gears: 7, f: [[170, 3, 1], [470, 3, .7], [1500, 3, .45]], pipe: .0026, lp: 1600, drive: 1.8, crackle: .5, vol: 1.4 },
    f1: { fire: [0, .1, .2, .3, .4, .5, .6, .7, .8, .9], amp: [1, .95, .98, .94, .97, 1, .95, .98, .93, .96], idle: 4000, red: 16000, gears: 7, f: [[230, 3, 1], [620, 3, .8], [1900, 3, .5]], pipe: .0018, lp: 2600, drive: 1.6, crackle: .35, vol: 1.9 },
    jet: { fire: [0, 1 / 3, 2 / 3], amp: [1, .9, .95], idle: 1500, red: 7800, gears: 1, f: [[160, 3, 1], [430, 3, .6], [1250, 2, .3]], pipe: .003, lp: 1200, drive: 1.8, vol: .95 },
    ev: { ev: 1, idle: 0, red: 1, gears: 1, vol: 1 },
  };
  const ENG_OF = { citadine: 'i3', berline: 'i4', cabrio: 'i4', limo: 'v6', van: 'diesel', pickup: 'diesel', suv: 'diesel', jeep: 'diesel', muscle: 'v8', italia: 'v8flat', gt: 'v10', concept: 'v12', f1: 'f1', electrique: 'ev' };
  const ENG_WORKLET = `class E extends AudioWorkletProcessor {
    static get parameterDescriptors() { return [{ name: 'rpm', defaultValue: 800, minValue: 0, maxValue: 20000, automationRate: 'k-rate' }, { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }]; }
    constructor(o) { super(); const p = o.processorOptions || {}; this.fire = p.fire || [0, .25, .5, .75]; this.amp = p.amp || [1, 1, 1, 1]; this.n = this.fire.length; this.diesel = !!p.diesel;
      this.ph = 0; this.k = 0; this.env = 0; this.cl = 0; this.on = true; this.port.onmessage = e => { if (e.data === 'stop') this.on = false; }; }
    process(_, outs, P) { const o = outs[0][0], sr = sampleRate, rpm = P.rpm[0], load = P.load[0];
      const inc = rpm / 120 / sr, fr = rpm / 120 * this.n, tau = Math.min(.0024, .42 / Math.max(fr, 1)), dec = Math.exp(-1 / (tau * sr)), cdec = Math.exp(-1 / (.00035 * sr)), g = .5 + .5 * load;
      for (let i = 0; i < o.length; i++) {
        this.ph += inc; if (this.ph >= 1) { this.ph -= 1; this.k = 0; }
        if (this.k < this.n && this.ph >= this.fire[this.k]) { this.env = this.amp[this.k] * g * (.86 + Math.random() * .28); if (this.diesel) this.cl = .45 + .55 * load; this.k++; }
        const nz = Math.random() * 2 - 1; let y = this.env * (.72 + .28 * nz); this.env *= dec;
        if (this.cl > .002) { y += this.cl * nz * .55; this.cl *= cdec; }
        o[i] = y; }
      return this.on; } }
    registerProcessor('paradise-engine', E);`;
  // le son d'un moteur, branché sur n'importe quel contexte audio (aussi utilisé pour les tests, hors ligne)
  function engineGraph(C, P, dest, S) {
    const out = C.createGain(); out.gain.value = 0; out.connect(dest); const N = { out, P };
    const noise = (() => { const n = C.sampleRate * 2, b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = l * .98 + (Math.random() * 2 - 1) * .02; d[i] = l * 7; } const s = C.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s; })();
    // le roulement des pneus et le vent : ils montent avec la vitesse
    const road = C.createBiquadFilter(); road.type = 'lowpass'; road.frequency.value = 320; N.road = C.createGain(); N.road.gain.value = 0; noise.connect(road).connect(N.road).connect(out);
    const wind = C.createBiquadFilter(); wind.type = 'bandpass'; wind.frequency.value = 700; wind.Q.value = .6; N.wind = C.createGain(); N.wind.gain.value = 0; noise.connect(wind).connect(N.wind).connect(out);
    N.noise = noise;
    if (P.ev) { // ⚡ l'électrique : le sifflement du moteur et de l'onduleur
      N.w1 = C.createOscillator(); N.w1.type = 'sine'; N.w2 = C.createOscillator(); N.w2.type = 'triangle'; N.wg = C.createGain(); N.wg.gain.value = 0; const g2 = C.createGain(); g2.gain.value = .35;
      N.w1.connect(N.wg); N.w2.connect(g2).connect(N.wg); N.wg.connect(out); N.w1.start(); N.w2.start(); return N; }
    if (S) { // 🎙️ les vrais enregistrements : une boucle par régime (1000, 2000, 3000 tr/min…), on passe de l'une à l'autre en douceur
      const mix = C.createGain(); N.lp = C.createBiquadFilter(); N.lp.type = 'lowpass'; N.lp.frequency.value = 16000; N.lp.Q.value = .5; mix.connect(N.lp).connect(out);
      N.voices = S.map(x => { const src = C.createBufferSource(); src.buffer = x.b; src.loop = true; src.loopStart = .3; src.loopEnd = .3 + x.dur; const g = C.createGain(); g.gain.value = 0; src.connect(g).connect(mix); src.start(C.currentTime, .3 + Math.random() * x.dur); return { rpm: x.rpm, src, g }; });
      N.set = (rpm, load, k, hidden, t, tc = .04) => {
        const V = N.voices; let i = 0; while (i < V.length - 2 && rpm > V[i + 1].rpm) i++;
        const a = V[i], b = V[i + 1] || a, f = b === a ? 0 : Math.max(0, Math.min(1, (rpm - a.rpm) / (b.rpm - a.rpm)));
        V.forEach((v, j) => { const w = j === i ? Math.cos(f * Math.PI / 2) : j === i + 1 ? Math.sin(f * Math.PI / 2) : 0; v.g.gain.setTargetAtTime(w, t, tc); v.src.playbackRate.setTargetAtTime(Math.max(.25, Math.min(3, rpm / v.rpm)), t, tc); });
        // pied levé : le son devient sourd et plus bas (le moteur « retient »), pied au plancher : il s'ouvre
        N.lp.frequency.setTargetAtTime(load > .5 ? 16000 : load > .2 ? 6500 : 2200, t, .08);
        N.out.gain.setTargetAtTime(hidden ? 0 : (.6 + k * .3 + load * .25) * P.vol * (load > .2 ? 1 : .72), t, .07);
      };
      N.stopAll = () => N.voices.forEach(v => { try { v.src.stop(); } catch (e) {} });
      if (P.turbo) { N.tb = C.createOscillator(); N.tb.type = 'sine'; N.tb.frequency.value = 2000; N.tg = C.createGain(); N.tg.gain.value = 0; N.tb.connect(N.tg).connect(out); N.tb.start(); }
      return N;
    }
    const src = new AudioWorkletNode(C, 'paradise-engine', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { fire: P.fire, amp: P.amp, diesel: P.diesel } }); N.src = src;
    // l'échappement : un tuyau qui résonne (un écho très court qui se répète)
    const dly = C.createDelay(.05); dly.delayTime.value = P.pipe; const fb = C.createGain(); fb.gain.value = .45; const fl = C.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1500;
    const mix = C.createGain(); src.connect(mix); src.connect(dly); dly.connect(fl).connect(fb).connect(dly); dly.connect(mix);
    // le silencieux : quelques résonances fixes (le « timbre » du moteur)
    const sum = C.createGain(); for (const [f, q, g] of P.f) { const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const gg = C.createGain(); gg.gain.value = g * 1.6; mix.connect(bp).connect(gg).connect(sum); }
    const body = C.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 260; const bg = C.createGain(); bg.gain.value = .55; mix.connect(body).connect(bg).connect(sum);
    const sh = C.createWaveShaper(), cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(x * P.drive) / Math.tanh(P.drive); } sh.curve = cv;
    N.lp = C.createBiquadFilter(); N.lp.type = 'lowpass'; N.lp.frequency.value = P.lp; N.lp.Q.value = .6; const hp = C.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 30;
    N.eg = C.createGain(); N.eg.gain.value = 1; sum.connect(sh).connect(N.lp).connect(hp).connect(N.eg).connect(out);
    if (P.turbo) { N.tb = C.createOscillator(); N.tb.type = 'sine'; N.tb.frequency.value = 2000; N.tg = C.createGain(); N.tg.gain.value = 0; N.tb.connect(N.tg).connect(out); N.tb.start(); }
    N.set = (rpm, load, k, hidden, t) => { src.parameters.get('rpm').setTargetAtTime(rpm, t, .025); src.parameters.get('load').setTargetAtTime(load, t, .04); N.lp.frequency.setTargetAtTime(P.lp * (.7 + k * 1.6 + load * .9), t, .06); N.out.gain.setTargetAtTime(hidden ? 0 : (.38 + k * .55 + load * .18) * P.vol, t, .08); };
    return N;
  }
  // 🎙️ quel enregistrement pour quelle voiture : [moteur, ralenti, zone rouge, nombre de vitesses]
  // (moteurs enregistrés dans engine-sim par CryHam pour le jeu libre Stunt Rally, licence CC-BY 4.0)
  const ENG_SET = { citadine: ['su-oe', 900, 6500, 5], berline: ['b-i6r', 800, 7000, 6], cabrio: ['su-mid', 850, 7500, 6], limo: ['tsu', 700, 5800, 6], van: ['dsl', 650, 2350, 6], suv: ['dsl', 650, 2350, 6],
    pickup: ['gv8', 750, 5500, 6], jeep: ['gv8', 750, 5500, 5], muscle: ['b-v8', 750, 6500, 6], italia: ['v8f', 1000, 9000, 7], gt: ['ct-v8', 1000, 7000, 7], concept: ['v12d', 1000, 9500, 7], f1: ['tsp', 3000, 10000, 7], jet: ['su-sz', 1400, 7500, 1] };
  const SND = { man: null, sets: {} };
  function loadSet(C, name) {
    return SND.sets[name] || (SND.sets[name] = (async () => {
      if (!SND.man) SND.man = await fetch('/snd/engines/engines.json').then(r => r.json());
      const list = SND.man[name]; if (!list) throw new Error('moteur inconnu');
      return Promise.all(list.map(([rpm, f, dur]) => fetch('/snd/engines/' + f).then(r => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); }).then(a => new Promise((ok, ko) => C.decodeAudioData(a, ok, ko))).then(b => ({ rpm, b, dur }))));
    })().catch(e => { delete SND.sets[name]; throw e; }));
  }
  const Engine = (() => { let AC = null, nodes = null, last = 0, ready = null, comp = null;
    const ctx = () => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) {} return AC; };
    let muted = false; try { muted = localStorage.getItem('lc_engine_mute') === '1'; } catch (e) {}
    const loadWorklet = C => ready || (ready = C.audioWorklet ? C.audioWorklet.addModule(URL.createObjectURL(new Blob([ENG_WORKLET], { type: 'application/javascript' }))) : Promise.reject(new Error('pas de worklet')));
    // l'état de la boîte de vitesses
    const st = { gear: 1, rpm: 800, shift: 0, load: 0, crack: 0, lastLoad: 0, boost: 0 };
    let want = false;
    async function on(opt = {}) { const C = ctx(); if (!C || nodes) return; want = true;
      const key = ride?.kind === 'jet' ? 'jet' : myCarCfg?.model || 'italia', ES = ENG_SET[key];
      let P = ENG_PROF[key === 'jet' ? 'jet' : ENG_OF[key] || 'v8flat'], S = null;
      if (opt.crank && P.ev) return; // (une électrique ne « démarre » pas)
      if (ES && !P.ev && !opt.crank) { try { S = await Promise.race([loadSet(C, ES[0]), new Promise((_, ko) => setTimeout(() => ko(new Error('lent')), 6000))]); P = { ...P, idle: ES[1], red: ES[2], gears: ES[3], vol: 1 }; } catch (e) { S = null; } }
      if (!P.ev && !S) { try { await loadWorklet(C); } catch (e) { return; } }
      if (!want || nodes) return;
      if (!comp) { comp = C.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .2; comp.connect(C.destination); }
      try { nodes = engineGraph(C, P, comp, S); } catch (e) { console.warn('moteur', e); return; }
      const t = C.currentTime; Object.assign(st, { gear: 1, rpm: P.idle, shift: 0, load: 0, crack: 0, dead: false });
      if (opt.crank) { // 🔑 le démarreur tourne… mais le moteur ne prend pas (plus d'essence)
        const R = nodes.src.parameters.get('rpm'), L = nodes.src.parameters.get('load'); st.dead = true; L.setValueAtTime(.1, t);
        for (let i = 0; i <= 8; i++) R.linearRampToValueAtTime(P.idle * (i % 2 ? .3 : .19), t + i * .15); nodes.out.gain.setValueAtTime(muted ? 0 : .35 * P.vol, t);
        setTimeout(() => off(), 1300); return; }
      // 🔑 le démarreur : le moteur tourne lentement, puis il prend et monte un peu avant de se caler au ralenti
      if (nodes.voices) { // 🔑 le démarreur, puis le moteur prend : un petit coup de gaz, et il se cale au ralenti
        const n = nodes, I = P.idle; [[0, .3, 0], [180, .35, 0], [420, 1.6, 1], [700, 1.25, .3], [1000, 1, 0]].forEach(([ms, k, l]) => setTimeout(() => { if (nodes === n) n.set(I * k, l, 0, muted || document.hidden, AC.currentTime, ms ? .08 : .01); }, ms)); st.start = t + 1.1; }
      else if (nodes.src) { const R = nodes.src.parameters.get('rpm'), L = nodes.src.parameters.get('load'); R.setValueAtTime(P.idle * .25, t); R.linearRampToValueAtTime(P.idle * .3, t + .5); R.linearRampToValueAtTime(P.idle * 1.9, t + .8); R.setTargetAtTime(P.idle, t + .85, .25); L.setValueAtTime(.2, t); L.setValueAtTime(.9, t + .55); L.setTargetAtTime(.1, t + .9, .2); st.start = t + 1.5; }
      else st.start = t;
      if (!nodes.voices) { nodes.out.gain.setValueAtTime(0, t); nodes.out.gain.linearRampToValueAtTime(muted ? 0 : .5 * P.vol, t + .25); } }
    function off() { want = false; if (!nodes) return; const n = nodes, t = AC.currentTime; nodes = null; n.out.gain.cancelScheduledValues(t);
      if (n.src) { const R = n.src.parameters.get('rpm'); R.cancelScheduledValues(t); R.setTargetAtTime(n.P.idle * .3, t, .25); }
      if (n.voices) n.voices.forEach(v => { v.src.playbackRate.cancelScheduledValues(t); v.src.playbackRate.setTargetAtTime(.3, t, .3); }); // le moteur ralentit en s'arrêtant
      n.out.gain.setTargetAtTime(0, t + .2, .2); setTimeout(() => { try { n.src?.port.postMessage('stop'); n.stopAll?.(); n.noise.stop(); n.w1?.stop(); n.w2?.stop(); n.tb?.stop(); } catch (e) {} n.out.disconnect(); }, 1600); }
    // à chaque image : vitesse de la voiture → vitesse engagée → régime du moteur
    function update(sp, top, push) {
      if (!nodes || st.dead || AC.currentTime - last < .03) return; const t = AC.currentTime, dt = Math.min(.1, t - last); last = t;
      const P = nodes.P, v = Math.min(1.1, Math.abs(sp) / Math.max(1, top)), hidden = muted || document.hidden;
      const accel = push > .1 && Math.abs(sp) < Math.abs(push * top) - 10, cruise = push > .1 && !accel;
      let load = accel ? 1 : cruise ? .35 : 0;
      nodes.road.gain.setTargetAtTime(hidden ? 0 : Math.min(1, v) * .09, t, .2); nodes.wind.gain.setTargetAtTime(hidden ? 0 : v * v * .07, t, .3);
      if (P.ev) { const f = 60 + v * 1700; nodes.w1.frequency.setTargetAtTime(f, t, .06); nodes.w2.frequency.setTargetAtTime(f * 3.02, t, .06); nodes.wg.gain.setTargetAtTime(hidden ? 0 : .03 + v * .03 + load * .045, t, .1); st.lastLoad = load; return; }
      if (t < st.start) return; // le démarreur n'a pas fini
      // la boîte automatique : les premiers rapports sont courts, les derniers longs
      const G = P.gears, edge = g => Math.pow(g / G, 1.15) * 1.02, red = P.red;
      let g = st.gear; const rpmIn = gg => red * .95 * v / edge(gg);
      if (G > 1) { if (rpmIn(g) > red * (load > .5 ? .9 : .6) && g < G) { g++; st.shift = .16; if (P.crackle && load > .5) pop(.5); } else if (g > 1 && rpmIn(g) < red * .3) { g--; st.shift = .1; } }
      st.gear = g;
      let target = v < .015 ? P.idle + (push > .1 ? P.idle * .3 : 0) : Math.max(P.idle * (g === 1 ? 1.25 : 1.05), Math.min(red, rpmIn(g)));
      if (g === 1 && accel && v < edge(1) * .5) target = Math.max(target, P.idle + (red * .45 - P.idle) * Math.min(1, v / (edge(1) * .5) + .4)); // l'embrayage patine au démarrage
      if (st.shift > 0) { st.shift -= dt; load = 0; }
      st.rpm += (target - st.rpm) * Math.min(1, dt * (st.shift > 0 ? 18 : 7));
      // les pétarades : quand on lâche l'accélérateur à haut régime, l'échappement crache
      if (st.lastLoad > .5 && load === 0 && st.rpm > red * .5) { st.crack = .9; if (P.turbo && st.boost > .4) blowoff(); }
      if (st.crack > 0) { st.crack -= dt; if (P.crackle && Math.random() < P.crackle * .35) pop(Math.random() * .7 + .3); }
      st.boost += ((load > .5 ? st.rpm / red : 0) - st.boost) * Math.min(1, dt * (load > .5 ? 1.5 : 4)); st.lastLoad = load;
      const k = (st.rpm - P.idle) / (red - P.idle); nodes.set(st.rpm, load, k, hidden, t); // plus fort dans les tours
      if (nodes.tb) { nodes.tb.frequency.setTargetAtTime(1800 + st.boost * 4500, t, .1); nodes.tg.gain.setTargetAtTime(hidden ? 0 : st.boost * st.boost * .012, t, .1); }
    }
    // ⛽ la panne sèche : le moteur tousse, hoquette, puis s'arrête
    function stall() { want = false; if (!nodes) return; st.dead = true; const n = nodes, t = AC.currentTime;
      if (n.src) { const R = n.src.parameters.get('rpm'), L = n.src.parameters.get('load'), I = n.P.idle; R.cancelScheduledValues(t); L.cancelScheduledValues(t); R.setValueAtTime(Math.max(I, st.rpm), t);
        [[.25, .9, .1], [.35, 1.3, .8], [.6, .55, 0], [.7, .8, .6], [.95, .45, 0], [1.4, .1, 0]].forEach(([dt, k, l]) => { R.linearRampToValueAtTime(I * k, t + dt); L.setValueAtTime(l, t + dt); }); }
      if (n.voices) { const I = n.P.idle; [[0, .9, 0], [250, 1.3, 1], [450, .6, 0], [650, .85, 1], [900, .45, 0], [1150, .25, 0]].forEach(([ms, k, l]) => setTimeout(() => { if (nodes === n) n.set(I * k, l, 0, muted || document.hidden, AC.currentTime, .06); }, ms)); }
      setTimeout(() => { if (nodes === n) off(); }, 1300); }
    function crank() { if (!nodes) on({ crank: true }); }
    // 🚨 la sirène de la dépanneuse, qui arrive de loin
    function siren() { const C = ctx(); if (!C) return; const t = C.currentTime, o = C.createOscillator(), g = C.createGain(); o.type = 'triangle'; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + 3.5); g.gain.linearRampToValueAtTime(0, t + 5);
      for (let i = 0; i < 10; i++) { o.frequency.setValueAtTime(i % 2 ? 660 : 880, t + i * .5); } o.connect(g).connect(C.destination); o.start(t); o.stop(t + 5.1); }
    // 💥 une pétarade dans l'échappement
    function pop(k) { const C = AC; if (!C || !nodes || muted) return; const t = C.currentTime + Math.random() * .03, n = Math.round(C.sampleRate * .045), b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * .18));
      const s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 700 + Math.random() * 1500; f.Q.value = 1.2; g.gain.value = .9 * k; s.connect(f).connect(g).connect(nodes.out); s.start(t); }
    // le « pschhh » de la soupape du turbo
    function blowoff() { const C = AC; if (!C || !nodes || muted) return; const t = C.currentTime, n = Math.round(C.sampleRate * .45), b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
      const s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(); s.buffer = b; f.type = 'highpass'; f.frequency.value = 2500; g.gain.value = .12; s.connect(f).connect(g).connect(nodes.out); s.start(t); }
    // la carrosserie qui frotte contre un mur
    let scrAt = 0;
    function scrape(k) { const C = AC; if (!C || !nodes || muted || C.currentTime - scrAt < .18) return; scrAt = C.currentTime; const t = scrAt, n = Math.round(C.sampleRate * .22), b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n);
      const s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1800 + Math.random() * 1200; f.Q.value = 3; g.gain.value = .25 * Math.min(1, k); s.connect(f).connect(g).connect(C.destination); s.start(t); }
    function mute(m) { muted = m ?? !muted; try { localStorage.setItem('lc_engine_mute', muted ? '1' : ''); } catch (e) {} if (nodes) nodes.out.gain.setTargetAtTime(muted ? 0 : .45 * nodes.P.vol, AC.currentTime, .1); toast(muted ? '🔇 Bruit du moteur coupé' : '🔊 Bruit du moteur remis'); return muted; }
    function horn() { const C = ctx(); if (!C) return; const t = C.currentTime, g = C.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + .03); g.gain.setValueAtTime(.07, t + .4); g.gain.linearRampToValueAtTime(0, t + .55); const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; g.connect(lp).connect(C.destination);
      for (const f of [392, 494]) { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + .6); } }
    function bump(k) { const C = ctx(); if (!C) return; const t = C.currentTime, n = C.sampleRate * .3, b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); const s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(); f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = Math.min(.5, .1 + k * .4); s.buffer = b; s.connect(f).connect(g).connect(C.destination); s.start(t); }
    return { on, off, update, horn, bump, scrape, stall, crank, siren, mute, muted: () => muted, _st: () => ({ ...st, on: !!nodes }) }; })();
  addEventListener('keydown', e => { if (driving && e.key?.toLowerCase() === 'h' && !e.repeat && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) Engine.horn(); });
  function toggleCar() {
    if (ride) return toast('🚁 Descends d\'abord de ton engin');
    if (!driving && A?.players.get(A.me)?.seat) return toast('🚗 Tu es dans la voiture d\'un pote : descends d\'abord');
    driving = !driving; speed = 0; panneState = false; pushMe = false;
    try { socket.emit('island_drive', driving); } catch (e) {}
    if (driving) Engine.on(); else Engine.off();
    if (driving) { if (!myCar) spawnMyCar(); else myCar.visible = true; toast('🚗 Tu conduis ! Pousse le joystick (ou ▲) pour accélérer, tourne à gauche ou à droite · H pour klaxonner'); }
    else if (myCar) myCar.visible = false;
    carBtn.textContent = driving ? '🚶 Descendre' : '🚗 Conduire'; carBtn.classList.toggle('on', driving);
  }
  // ---------- 🕹️ le joystick (téléphone) ----------
  const stick = { x: 0, y: 0, on: false };
  // le joystick invisible : il naît là où le doigt se pose, et le suit s'il va trop loin
  const fstick = { id: null, x0: 0, y0: 0, el: null, knob: null,
    start(e) { const root = window.Island.root(), r = root.getBoundingClientRect(); this.id = e.pointerId; this.x0 = e.clientX; this.y0 = e.clientY;
      if (!this.el) { this.knob = el('i', { class: 'fjoy-knob' }); this.el = el('div', { class: 'fjoy' }, this.knob); }
      if (!root.contains(this.el)) root.append(this.el); this.el.style.left = (e.clientX - r.left) + 'px'; this.el.style.top = (e.clientY - r.top) + 'px'; this.el.classList.add('on'); this.knob.style.transform = '';
      stick.on = true; stick.x = stick.y = 0; try { if (!localStorage.getItem('lc_fjoy')) { localStorage.setItem('lc_fjoy', '1'); } } catch (err) {} },
    move(e) { const max = 56; let dx = e.clientX - this.x0, dy = e.clientY - this.y0; const d = Math.hypot(dx, dy);
      if (d > max * 1.6) { const k = (d - max * 1.6) / d; this.x0 += dx * k; this.y0 += dy * k; const r = window.Island.root().getBoundingClientRect(); this.el.style.left = (this.x0 - r.left) + 'px'; this.el.style.top = (this.y0 - r.top) + 'px'; dx = e.clientX - this.x0; dy = e.clientY - this.y0; } // (le rond suit le doigt)
      const dd = Math.hypot(dx, dy), m = Math.min(1, dd / max), ux = dd ? dx / dd : 0, uy = dd ? dy / dd : 0; this.knob.style.transform = `translate(${ux * m * max}px, ${uy * m * max}px)`;
      const dz = m < .12 ? 0 : (m - .12) / .88; stick.x = ux * dz; stick.y = uy * dz; },
    end() { this.id = null; stick.on = false; stick.x = stick.y = 0; this.el?.classList.remove('on'); },
  };
  addEventListener('blur', () => fstick.id != null && fstick.end()); document.addEventListener('visibilitychange', () => fstick.id != null && fstick.end());
  new MutationObserver(() => { if (fstick.id != null && document.querySelector('.modal-back, .ofs')) fstick.end(); }).observe(document.body, { childList: true });
  function buildPad(root) {
    const knob = el('div', { class: 'joy-knob' });
    pad = el('div', { class: 'joy hidden', 'aria-label': 'Se déplacer' }, el('i', { class: 'joy-ring' }), knob);
    let id = null;
    const move = e => { const r = pad.getBoundingClientRect(), Rr = r.width / 2; let dx = e.clientX - (r.left + Rr), dy = e.clientY - (r.top + Rr); const d = Math.hypot(dx, dy), max = Rr * .62; if (d > max) { dx *= max / d; dy *= max / d; } knob.style.transform = `translate(${dx}px, ${dy}px)`; stick.x = dx / max; stick.y = dy / max; };
    pad.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; pad.setPointerCapture?.(id); stick.on = true; pad.classList.add('on'); move(e); });
    pad.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    const up = e => { if (e.pointerId !== id) return; id = null; stick.on = false; stick.x = stick.y = 0; knob.style.transform = ''; pad.classList.remove('on'); };
    pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
    // si une fenêtre s'ouvre pendant qu'on a le doigt dessus (ou qu'on change d'appli), le joystick se relâche tout seul
    const release = () => { id = null; stick.on = false; stick.x = stick.y = 0; knob.style.transform = ''; pad.classList.remove('on'); };
    pad.addEventListener('lostpointercapture', release); addEventListener('blur', release); document.addEventListener('visibilitychange', release);
    new MutationObserver(() => { if (stick.on && document.querySelector('.modal-back, .ofs')) release(); }).observe(document.body, { childList: true });
    root.append(pad);
  }
  // ---------- 😀 les émotes : on fait bouger les bras, la tête, le corps par-dessus l'animation ----------
  const EMOTES = {
    wave: ['👋', 'Saluer', 4], clap: ['👏', 'Applaudir', 4], cheer: ['🙌', 'Hourra', 4], jump: ['🦘', 'Sauter', 3], yes: ['👍', 'Oui', 3], no: ['🙅', 'Non', 3],
    laugh: ['😂', 'Rire', 4], point: ['👉', 'Montrer', 4], flex: ['💪', 'Muscles', 4], kiss: ['😘', 'Bisou', 3], cry: ['😢', 'Pleurer', 5], think: ['🤔', 'Réfléchir', 5], sit: ['🪑', 'S\'asseoir', 0], dance: ['💃', 'Danser', 0],
  };
  let qa = null, qb = null, qc = null, ax = null;
  function bonesOf(o) { if (o.bones) return o.bones; const b = {}; o.model?.traverse(n => { const m = n.name.match(/^Bip01[_ ](.+)$/); if (m && n.isBone) b[m[1].replace(/ /g, '_')] = n; }); return (o.bones = b); }
  // tourne un os, dans le repère du personnage (x = sa gauche, y = le haut, z = devant lui)
  function turn(o, name, axis, ang) {
    const b = bonesOf(o)[name]; if (!b || !ang) return; if (!qa) { qa = new THREE.Quaternion(); qb = new THREE.Quaternion(); qc = new THREE.Quaternion(); ax = new THREE.Vector3(); }
    o.g.getWorldQuaternion(qa); ax.set(...axis).applyQuaternion(qa).normalize();
    b.parent.getWorldQuaternion(qb); b.getWorldQuaternion(qc); qc.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, ang));
    b.quaternion.copy(qb.invert().multiply(qc)); b.updateMatrixWorld(true);
  }
  function emotePose(o, a, t) {
    if (!EMOTES[a] || a === 'dance') { o.emoteAt = 0; return; }
    if (o.emote !== a) { o.emote = a; o.emoteAt = t; }
    const e = t - o.emoteAt, k = Math.min(1, e * 4), s = Math.sin(e * 9), up = Math.PI * .82 * k;
    // fw = lever le bras devant soi ; side = lever le bras sur le côté (R : -, L : +)
    const fw = (b, v) => turn(o, b, [1, 0, 0], -v), sideR = (b, v) => turn(o, b, [0, 0, 1], -v), sideL = (b, v) => turn(o, b, [0, 0, 1], v), yaw2 = (b, v) => turn(o, b, [0, 1, 0], v);
    o.model.updateMatrixWorld(true);
    if (a === 'wave') { sideR('R_UpperArm', up); sideR('R_Forearm', (.35 + s * .35) * k); }
    else if (a === 'cheer') { sideR('R_UpperArm', up); sideL('L_UpperArm', up); sideR('R_Forearm', s * .3 * k); sideL('L_Forearm', s * .3 * k); o.g.position.y = Math.abs(Math.sin(e * 7)) * 5; }
    else if (a === 'clap') { fw('R_UpperArm', 1.15 * k); fw('L_UpperArm', 1.15 * k); yaw2('R_UpperArm', (.55 - Math.abs(s) * .3) * k); yaw2('L_UpperArm', -(.55 - Math.abs(s) * .3) * k); fw('R_Forearm', .5 * k); fw('L_Forearm', .5 * k); }
    else if (a === 'jump') { const ph = (e * 1.6) % 1; o.g.position.y = Math.max(0, Math.sin(ph * Math.PI)) * 34; sideR('R_UpperArm', up * .9); sideL('L_UpperArm', up * .9); }
    else if (a === 'yes') { fw('Head', Math.max(0, s) * .45 * k); fw('R_UpperArm', .9 * k); fw('R_Forearm', 1.1 * k); }
    else if (a === 'no') { yaw2('Head', s * .55 * k); fw('R_UpperArm', .8 * k); yaw2('R_Forearm', s * .5 * k); }
    else if (a === 'laugh') { fw('Spine1', (.12 - Math.abs(s) * .1) * k); fw('Head', -.3 * k); fw('R_UpperArm', .5 * k); fw('L_UpperArm', .5 * k); fw('R_Forearm', 1.3 * k); fw('L_Forearm', 1.3 * k); }
    else if (a === 'point') { fw('R_UpperArm', 1.5 * k); yaw2('Head', -.1 * k); }
    else if (a === 'flex') { sideR('R_UpperArm', 1.55 * k); sideL('L_UpperArm', 1.55 * k); sideR('R_Forearm', 1.6 * k); sideL('L_Forearm', 1.6 * k); fw('Spine1', s * .04 * k); }
    else if (a === 'kiss') { const f = e < 1.2 ? 1 : Math.max(0, 1 - (e - 1.2) * 1.5); fw('R_UpperArm', 1.2 * k); fw('R_Forearm', 2 * k * f); }
    else if (a === 'cry') { fw('R_UpperArm', .9 * k); fw('L_UpperArm', .9 * k); fw('R_Forearm', 2.2 * k); fw('L_Forearm', 2.2 * k); fw('Head', .35 * k + s * .05); fw('Spine1', .15 * k); }
    else if (a === 'think') { fw('R_UpperArm', .6 * k); fw('R_Forearm', 2.3 * k); turn(o, 'Head', [0, 0, 1], .18 * k); fw('L_UpperArm', .4 * k); yaw2('L_Forearm', -1.2 * k); }
    else if (a === 'sit') { o.g.position.y = -10 * k; for (const b of ['R', 'L']) { fw(b + '_Thigh', 1.5 * k); fw(b + '_Calf', -1.5 * k); } }
  }
  let emoteBtn = null, emoteTimer = 0, talkBtn = null, misBtn = null;
  function playEmote(id) {
    const m = A.players.get(A.me); if (!m) return; clearTimeout(emoteTimer);
    if (driving) toggleCar();
    m.action = id; socket.emit('island_action', id, { x: m.x, y: m.y }); try { socket.emit('island_emote', EMOTES[id][0]); } catch (e) {}
    const d = EMOTES[id][2]; if (d) emoteTimer = setTimeout(() => { if (m.action === id) stopEmote(); }, d * 1000);
  }
  function stopEmote() { const m = A.players.get(A.me); clearTimeout(emoteTimer); if (!m || !m.action) return; m.action = ''; socket.emit('island_action', '', { x: m.x, y: m.y }); }
  function emotePanel() {
    const root = window.Island.root(); const old = root.querySelector('.c3-emotes'); if (old) return old.remove();
    const pan = el('div', { class: 'c3-emotes' }, ...Object.entries(EMOTES).map(([id, [ic, nm]]) => el('button', { class: 'c3-emote', onclick: () => { playEmote(id); pan.remove(); } }, el('span', {}, ic), el('small', {}, nm))), el('button', { class: 'c3-emote c3-perso', onclick: () => { pan.remove(); window.Outfits?.open('create'); } }, el('span', {}, '🧍'), el('small', {}, 'Mon perso')));
    root.append(pan);
  }
  // ---------- 🗺️ la mini-carte et 🚕 le taxi ----------
  let mini = null, taxiBtn = null, miniAt = 0;
  function drawMini(m) {
    const T = A.terrain || window.Island.api3d().terrain; if (!mini || !T || !m) return;
    const g = mini.getContext('2d'), S = 300, R = 2000, k = T.width / CM.W, sc = (S / 2) / R;
    g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 4, 0, 7); g.clip();
    g.fillStyle = '#2f86c4'; g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2); g.rotate(-yaw); g.scale(sc, sc);
    const x0 = Math.max(0, m.x - R * 1.5), y0 = Math.max(0, m.y - R * 1.5), x1 = Math.min(CM.W, m.x + R * 1.5), y1 = Math.min(CM.H, m.y + R * 1.5);
    if (x1 > x0 && y1 > y0) g.drawImage(T, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, x0 - m.x, y0 - m.y, x1 - x0, y1 - y0);
    // les lieux et les autres promeneurs
    g.font = `${Math.round(30 / sc / 10)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of window.Island.PLACES) { const dx = p.x - m.x, dy = p.y - m.y; if (Math.abs(dx) > R * 1.5 || Math.abs(dy) > R * 1.5) continue; g.save(); g.translate(dx, dy); g.rotate(yaw); g.fillStyle = 'rgba(12,10,24,.75)'; g.beginPath(); g.arc(0, 0, 13 / sc, 0, 7); g.fill(); g.font = `${Math.round(16 / sc)}px "Noto Color Emoji", sans-serif`; g.fillText(p.icon || '📍', 0, 1 / sc); g.restore(); }
    if (gps?.path) { g.strokeStyle = '#2f8cff'; g.lineWidth = 10 / sc * .5; g.lineJoin = g.lineCap = 'round'; g.beginPath(); gps.path.forEach((p, i) => i ? g.lineTo(p[0] - m.x, p[1] - m.y) : g.moveTo(p[0] - m.x, p[1] - m.y)); g.stroke(); g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(gps.x - m.x, gps.y - m.y, 12 / sc, 0, 7); g.fill(); }
    for (const p of A.players.values()) { if (p.id === A.me) continue; const dx = p.x - m.x, dy = p.y - m.y; if (Math.hypot(dx, dy) > R * 1.5) continue; g.fillStyle = p.gender === 'f' ? '#ff4fd8' : '#2fa8ff'; g.beginPath(); g.arc(dx, dy, 6 / sc, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2 / sc; g.stroke(); }
    g.restore();
    // moi : une flèche au milieu, qui regarde toujours vers le haut
    g.fillStyle = '#ffd23f'; g.strokeStyle = '#1a1030'; g.lineWidth = 3; g.beginPath(); g.moveTo(S / 2, S / 2 - 16); g.lineTo(S / 2 + 11, S / 2 + 12); g.lineTo(S / 2, S / 2 + 6); g.lineTo(S / 2 - 11, S / 2 + 12); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 6; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 4, 0, 7); g.stroke();
    // le nord
    const na = -yaw - Math.PI / 2; g.fillStyle = '#ff3b30'; g.font = '900 26px Outfit, sans-serif'; g.fillText('N', S / 2 + Math.cos(na) * (S / 2 - 22), S / 2 + Math.sin(na) * (S / 2 - 22));
  }
  // ---------- 📍 le GPS : l'itinéraire le plus court par les routes, tracé en bleu sur le sol et sur la mini-carte ----------
  let graph = null, gps = null, gpsMesh = null, gpsAt = 0, gpsBar = null;
  function roadGraph() {
    if (graph) return graph; const N = [], adj = [], add = (a, b) => { const d = Math.hypot(N[a][0] - N[b][0], N[a][1] - N[b][1]); adj[a].push([b, d]); adj[b].push([a, d]); };
    const idx = CM.ROADS.map(r => r.pts.map(p => { N.push(p); adj.push([]); return N.length - 1; }));
    CM.ROADS.forEach((r, k) => { for (let i = 0; i < r.pts.length - 1; i++) add(idx[k][i], idx[k][i + 1]); if (r.closed) add(idx[k][0], idx[k][r.pts.length - 1]); });
    const near = (r, x, y) => { let b = -1, bd = 1e9; r.pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; b = i; } }); return [b, bd]; };
    for (const J of CM.JUNCTIONS) { const a = near(CM.ROADS[J.a], J.x, J.y), b = near(CM.ROADS[J.b], J.x, J.y); if (a[1] < 200 && b[1] < 200) add(idx[J.a][a[0]], idx[J.b][b[0]]); }
    CM.ROADS.forEach((r, k) => { for (const e of [0, r.pts.length - 1]) { const p = r.pts[e]; CM.ROADS.forEach((o, m) => { if (m === k) return; const [i, d] = near(o, p[0], p[1]); if (d < 120) add(idx[k][e], idx[m][i]); }); } });
    return (graph = { N, adj });
  }
  function nearestNode(x, y) { const { N } = roadGraph(); let b = 0, bd = 1e18; for (let i = 0; i < N.length; i++) { const d = (N[i][0] - x) ** 2 + (N[i][1] - y) ** 2; if (d < bd) { bd = d; b = i; } } return b; }
  function route(x0, y0, x1, y1) { // A* sur le réseau de routes
    const { N, adj } = roadGraph(), s0 = nearestNode(x0, y0), g0 = nearestNode(x1, y1), G = new Float64Array(N.length).fill(Infinity), from = new Int32Array(N.length).fill(-1), done = new Uint8Array(N.length);
    const h = i => Math.hypot(N[i][0] - N[g0][0], N[i][1] - N[g0][1]), open = [[h(s0), s0]]; G[s0] = 0;
    while (open.length) { let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i; const [, u] = open[bi]; open[bi] = open[open.length - 1]; open.pop(); if (done[u]) continue; done[u] = 1; if (u === g0) break;
      for (const [v, d] of adj[u]) { const ng = G[u] + d; if (ng < G[v]) { G[v] = ng; from[v] = u; open.push([ng + h(v), v]); } } }
    if (!done[g0]) return null; const path = []; for (let u = g0; u !== -1; u = from[u]) path.push(N[u]); path.reverse();
    return [[x0, y0], ...path, [x1, y1]];
  }
  function gpsDraw(m) {
    if (!gps || !m) return;
    const P = route(m.x, m.y, gps.x, gps.y); if (!P) return; gps.path = P;
    let len = 0; for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); gps.len = len;
    if (gpsMesh) { scene.remove(gpsMesh); gpsMesh.geometry.dispose(); }
    const g = new GB(); let s0 = 0, prev = null;
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[Math.min(P.length - 1, i + 1)], o = P[Math.max(0, i - 1)]; let tx = q[0] - o[0], ty = q[1] - o[1]; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L; if (i) s0 += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]);
      const a = g.v(p[0] + ty * 16, 2.6, p[1] - tx * 16, 0, 1, 0, 0, s0 / 60), b = g.v(p[0] - ty * 16, 2.6, p[1] + tx * 16, 0, 1, 0, 1, s0 / 60); if (prev) g.i.push(prev[0], a, prev[1], prev[1], a, b); prev = [a, b]; }
    if (!gps.mat) { const [c, x] = cnv(64, 64); x.fillStyle = 'rgba(40,140,255,.85)'; x.fillRect(0, 0, 64, 64); x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.moveTo(16, 50); x.lineTo(32, 18); x.lineTo(48, 50); x.lineTo(32, 38); x.closePath(); x.fill(); const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; gps.mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6 }); }
    gpsMesh = g.mesh(gps.mat, false, false); gpsMesh.renderOrder = 3; gpsMesh.matrixAutoUpdate = true;
    if (gpsBar) gpsBar.querySelector('small').textContent = `${Math.max(1, Math.round(len / 24))} m`;
  }
  function gpsStop(msg) { gps = null; if (gpsMesh) { scene.remove(gpsMesh); gpsMesh = null; } gpsBar?.remove(); gpsBar = null; if (msg) toast(msg); }
  function gpsTo(k) {
    const P = CM.placeOf(k), info = PLACE_INFO()[k]; if (!P) return; gpsStop(); gps = { k, x: P.x, y: P.y, name: info?.label || k, icon: info?.icon || '📍' };
    gpsBar = el('div', { class: 'c3-gps-bar' }, el('span', {}, gps.icon), el('b', {}, gps.name), el('small', {}, '…'), el('button', { class: 'btn btn-sm', title: 'Arrêter le GPS', onclick: () => gpsStop() }, '✕'));
    window.Island.root().append(gpsBar); gpsAt = 0; toast(`📍 GPS : suis la ligne bleue jusqu'à ${gps.name}`);
  }
  function gpsPoint(o) { if (!o) return gpsStop(); gpsStop(); gps = { k: '', x: o.x, y: o.y, name: o.name || 'Destination', icon: o.icon || '📍', quiet: true };
    gpsBar = el('div', { class: 'c3-gps-bar' }, el('span', {}, gps.icon), el('b', {}, gps.name), el('small', {}, '…')); window.Island.root().append(gpsBar); gpsAt = 0; }
  function gpsMenu() {
    const groups = [['🏙️ Centre-ville', ['general', 'complex', 'membres', 'cinema', 'tv', 'musique', 'karaoke', 'thevoice', '18-25', '25-40', '40-plus', 'gaming', 'arcade', 'cafe', 'suggestions', 'blindtest', 'sommet', 'paroles', 'motdor', 'douane']], ['🏖️ La plage', ['fierte', 'pool', 'roue', 'campfire', 'fortune', 'patchnote']], ['🏡 Quartiers', ['rencontres', 'amitie', 'houses']], ['🛒 Zone commerciale', ['garage', 'dealer', 'station', 'carwash', 'mall', 'hyper']]];
    const info = PLACE_INFO(), rooms = new Set((state.rooms || []).map(r => r.slug)), m = A.players.get(A.me);
    const dist = k => { const P = CM.placeOf(k); return P && m ? Math.round(Math.hypot(P.x - m.x, P.y - m.y) / 24) : 0; };
    const body = el('div', { class: 'c3-taxi-list' }, ...groups.map(([title, keys]) => el('div', {}, el('b', {}, title), el('div', { class: 'c3-taxi-row' }, ...keys.filter(k => info[k] && (info[k].inst || rooms.has(k))).map(k => el('button', { class: 'btn btn-sm', onclick: () => { close(); gpsTo(k); } }, `${info[k].icon} ${info[k].label}`, el('small', { style: 'opacity:.6;margin-left:4px' }, `${dist(k)} m`)))))),
      el('div', {}, el('b', {}, '🚁 Les engins et la fête'), el('div', { class: 'c3-taxi-row' }, ...[['heli', '🚁', 'Héliport'], ['jet', '🌊', 'Location de jet-ski'], ['stage', '🎤', 'La scène du concert'], ['chapel', '💒', 'La chapelle']].map(([k, ic, nm]) => { const S2 = k === 'stage' ? { x: CM.STAGE.x, y: CM.STAGE.cy } : k === 'chapel' ? { x: CM.CHAPEL.x, y: CM.CHAPEL.y - 300 } : CM.RIDES[k]; return el('button', { class: 'btn btn-sm', onclick: () => { close(); gpsPoint({ x: S2.x, y: S2.y, name: nm, icon: ic }); } }, `${ic} ${nm}`, el('small', { style: 'opacity:.6;margin-left:4px' }, `${m ? Math.round(Math.hypot(S2.x - m.x, S2.y - m.y) / 24) : 0} m`)); }))));
    const close = modal(el('h3', {}, '📍 GPS Paradise'), el('p', { class: 'help' }, 'Où veux-tu aller ? Le GPS te trace le chemin le plus court par les routes.'), gps ? el('button', { class: 'btn btn-sm btn-danger', style: 'margin-bottom:8px', onclick: () => { close(); gpsStop('📍 GPS arrêté'); } }, '✕ Arrêter le GPS en cours') : null, body, el('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:10px', onclick: () => close() }, 'Fermer'));
  }
  function gpsStep(t, m) {
    if (!gps || !m) return;
    if (Math.hypot(m.x - gps.x, m.y - gps.y) < 160 && !gps.quiet) return gpsStop(`🏁 Tu es arrivé : ${gps.name} !`);
    if (t - gpsAt > 1.2) { gpsAt = t; gpsDraw(m); }
    if (gps.mat) gps.mat.map.offset.y = -t * 1.5;
  }
  // ---------- 🚶 les passants : de vrais gens qui se promènent sur les trottoirs autour de moi ----------
  const peds = []; let pedTry = 0;
  const PED_IDS = ['h1', 'h2', 'f1', 'f2', 'm11', 'f13', 'm20', 'f14', 'm14', 'f09'];
  const marks = new Map();
  function marker(id, o) {
    const old = marks.get(id); if (old) { scene.remove(old.g); marks.delete(id); }
    if (!o || !scene) return;
    const g = new THREE.Group(), col = new THREE.Color(o.color || '#ffd23f');
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(o.small ? 14 : 34, o.small ? 14 : 34, o.small ? 160 : 900, 20, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .32, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = o.small ? 80 : 450; g.add(beam);
    const ring = new THREE.Mesh(new THREE.RingGeometry(o.small ? 18 : 46, o.small ? 26 : 62, 32), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 3; g.add(ring);
    if (o.icon) { const [c, x] = cnv(128, 128); x.font = '90px "Noto Color Emoji", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(o.icon, 64, 70); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), transparent: true, depthWrite: false })); sp.scale.set(o.small ? 40 : 70, o.small ? 40 : 70, 1); sp.position.y = o.small ? 70 : 130; g.add(sp); g.userData.sp = sp; }
    const M = { g, beam, ring, npc: null };
    if (o.npc && PEOPLE) { const L = Math.random() < .5 ? PEOPLE.men : PEOPLE.women, src = L[Math.floor(Math.random() * L.length)], h = makeHuman(src); h.g.position.set(30, 0, 0); h.g.rotation.y = Math.random() * 6.28; g.add(h.g); M.npc = h; }
    g.position.set(o.x, 0, o.y); scene.add(g); marks.set(id, M);
  }
  function marksStep(t, dt) { for (const M of marks.values()) { M.ring.scale.setScalar(1 + Math.sin(t * 4) * .12); M.beam.material.opacity = .22 + Math.sin(t * 3) * .1; if (M.g.userData.sp) M.g.userData.sp.position.y = (M.g.userData.sp.position.y > 100 ? 130 : 70) + Math.sin(t * 2.5) * 6; if (M.npc) { M.npc.mixer.update(dt); if (Math.floor(t) % 4 === 0) M.npc.g.rotation.y += dt * .6; } } }
  function pedsStep(t, dt, m) {
    if (!PEOPLE || !m || !CM) return;
    const N = mobile() ? 5 : 11;
    if (peds.length < N && t - pedTry > .5) { pedTry = t;
      const a = Math.random() * 6.28, d = 500 + Math.random() * 1100, x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d, n = CM.roadNear(x, y);
      if (n && n.r.kind !== 'hwy' && n.e < 400) { const o = sOn(n.r, x, y), id = PED_IDS[Math.floor(Math.random() * PED_IDS.length)], src = PEOPLE.by[id];
        if (!src) loadOutfit(id);
        else if (o) { const h = makeHuman(src); h.act.walk?.reset().play(); h.act.idle?.stop(); h.cur = 'walk'; h.act.walk && (h.act.walk.timeScale = .9 + Math.random() * .3); scene.add(h.g); peds.push({ ...h, r: n.r, s: o.s, dir: Math.random() < .5 ? 1 : -1, side: Math.random() < .5 ? 1 : -1, sp: 38 + Math.random() * 16, off: n.r.w / 2 + 18 + Math.random() * 30 }); } } }
    for (let i = peds.length - 1; i >= 0; i--) {
      const P = peds[i]; P.s += P.dir * P.sp * dt;
      const p = CM.at(P.r, P.s), x = p.x + p.nx * P.side * P.off, y = p.y + p.ny * P.side * P.off;
      if (P.s < 10 || P.s > P.r.len - 10 || Math.hypot(x - m.x, y - m.y) > 2400 || wallAt(x, y)) { if (P.s < 10 || P.s > P.r.len - 10 || wallAt(x, y)) { P.dir *= -1; P.s += P.dir * 4; } if (Math.hypot(x - m.x, y - m.y) > 2400) { scene.remove(P.g); peds.splice(i, 1); continue; } }
      P.g.position.set(x, 0, y); const hx = Math.cos(p.ang) * P.dir, hy = Math.sin(p.ang) * P.dir; P.g.rotation.y = Math.atan2(hx, hy);
      P.mixer.update(dt);
    }
  }
  let actT = { all: 0, run: 0, walk: 0, drive: 0 };
  // ---------- chaque image ----------
  // ---------- 🚁 l'hélicoptère et 🌊 le jet-ski ----------
  // l'héliport est sur la plage à l'ouest de la jetée, la location de jet-ski à l'est. Les autres voient ton hélico voler et ton jet-ski filer.
  let ride = null, rideBtn = null, rideUD = null, rideAt = 0, parked = null;
  const rideKeys = { up: false, down: false };
  const RCOL = [0xd8262e, 0x1f5fd1, 0xf4f4f4, 0x111418, 0xffb000, 0x1fa65a];
  function heliMesh(col = 0xd8262e) {
    const g = new THREE.Group(), M = STD({ color: col, roughness: .32, metalness: .35, envMapIntensity: 1.2 }), W2 = STD({ color: 0xf2f2f2, roughness: .4 }), D = STD({ color: 0x1c1f24, roughness: .55, metalness: .5 }),
      G = new THREE.MeshPhysicalMaterial({ color: 0x0b1a26, roughness: .05, metalness: .3, transparent: true, opacity: .78, envMapIntensity: 1.6 });
    const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = SH; g.add(m); return m; };
    add(new THREE.SphereGeometry(62, 24, 16), M, 0, 78, 10, 1, .92, 1.75); // la cabine
    add(new THREE.SphereGeometry(56, 24, 16, 0, Math.PI * 2, 0, Math.PI * .62), G, 0, 84, -52, .98, .9, 1.15).rotation.x = -.5; // la verrière
    add(new THREE.BoxGeometry(126, 10, 150), W2, 0, 64, 20); // la bande blanche
    const boom = add(new THREE.CylinderGeometry(9, 20, 250, 12), M, 0, 96, 220); boom.rotation.x = Math.PI / 2 - .08;
    add(new THREE.BoxGeometry(5, 70, 46), M, 0, 128, 338).rotation.x = -.35; // la dérive
    add(new THREE.BoxGeometry(80, 4, 22), M, 0, 104, 318); // le stabilisateur
    add(new THREE.CylinderGeometry(14, 22, 26, 12), D, 0, 136, 6); // le moteur
    add(new THREE.CylinderGeometry(4, 4, 30, 8), D, 0, 160, 0); // le mât
    for (const s of [-1, 1]) { // les patins
      const sk = add(new THREE.CylinderGeometry(4, 4, 250, 8), D, s * 54, 6, 8); sk.rotation.x = Math.PI / 2;
      for (const z of [-50, 70]) add(new THREE.CylinderGeometry(3, 3, 44, 6), D, s * 46, 26, z).rotation.z = s * .35;
    }
    const rotor = new THREE.Group(); rotor.position.set(0, 172, 0); g.add(rotor);
    for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(300, 3, 18), D); b.position.x = 150; const h = new THREE.Group(); h.rotation.y = k * Math.PI / 2; h.add(b); rotor.add(h); }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(300, 40), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); disc.rotation.x = -Math.PI / 2; disc.position.y = 172; g.add(disc);
    const tail = new THREE.Group(); tail.position.set(9, 130, 342); g.add(tail);
    for (let k = 0; k < 2; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(3, 64, 7), D); b.rotation.x = k * Math.PI / 2; tail.add(b); }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 })); lamp.position.set(0, 168, 340); g.add(lamp);
    g.scale.setScalar(.72); g.rotation.order = 'YXZ'; g.userData = { rotor, tail, disc, lamp }; return g;
  }
  function jetMesh(col = 0xffc400) {
    const g = new THREE.Group(), M = STD({ color: col, roughness: .3, metalness: .2, envMapIntensity: 1.2 }), D = STD({ color: 0x16181c, roughness: .6 }), W2 = STD({ color: 0xf4f4f4, roughness: .35 });
    const sh = new THREE.Shape(); sh.moveTo(0, -62); sh.quadraticCurveTo(22, -30, 22, 10); sh.lineTo(19, 44); sh.lineTo(-19, 44); sh.lineTo(-22, 10); sh.quadraticCurveTo(-22, -30, 0, -62);
    const hull = new THREE.ExtrudeGeometry(sh, { depth: 14, bevelEnabled: true, bevelThickness: 4, bevelSize: 4, bevelSegments: 2 }); hull.rotateX(Math.PI / 2); hull.translate(0, 18, 0);
    const h = new THREE.Mesh(hull, M); h.castShadow = SH; g.add(h);
    const bot = new THREE.Mesh(hull.clone(), W2); bot.scale.set(.96, .5, .96); bot.position.y = -9; g.add(bot);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(18, 9, 46), D); seat.position.set(0, 22, 14); g.add(seat);
    const col2 = new THREE.Mesh(new THREE.BoxGeometry(14, 22, 12), M); col2.position.set(0, 28, -20); col2.rotation.x = -.5; g.add(col2);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 34, 6), D); bar.rotation.z = Math.PI / 2; bar.position.set(0, 38, -24); g.add(bar);
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(50, 220), new THREE.MeshBasicMaterial({ map: wakeTex(), transparent: true, opacity: 0, depthWrite: false })); wake.rotation.x = -Math.PI / 2; wake.position.set(0, 2, 150); g.add(wake);
    g.rotation.order = 'YXZ'; g.userData = { wake }; return g;
  }
  let wakeT = null;
  function wakeTex() { if (wakeT) return wakeT; const [c, x] = cnv(64, 256); for (let i = 0; i < 900; i++) { const v = Math.random(), w = 6 + v * 50, a = (1 - v) * .5; x.fillStyle = `rgba(255,255,255,${a * Math.random()})`; x.beginPath(); x.arc(32 + (Math.random() - .5) * w, v * 256, 1 + Math.random() * 3, 0, 7); x.fill(); } return (wakeT = tex(c)); }
  function rideDecor() {
    const H = CM.RIDES.heli, J = CM.RIDES.jet;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(200, 210, 10, 48), STD({ color: 0x5d6168, roughness: .85 })); pad.position.set(H.x, 5, H.y); pad.receiveShadow = true; scene.add(pad);
    const ring = new THREE.Mesh(new THREE.RingGeometry(160, 172, 48), new THREE.MeshBasicMaterial({ color: 0xffd400 })); ring.rotation.x = -Math.PI / 2; ring.position.set(H.x, 10.5, H.y); scene.add(ring);
    const Wm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const [w, d, x, z] of [[18, 140, -40, 0], [18, 140, 40, 0], [80, 18, 0, 0]]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(w, d), Wm); b.rotation.x = -Math.PI / 2; b.position.set(H.x + x, 10.6, H.y + z); scene.add(b); }
    const lampM = new THREE.MeshBasicMaterial({ color: 0x40ff70 });
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, l = new THREE.Mesh(new THREE.SphereGeometry(5, 8, 6), lampM); l.position.set(H.x + Math.cos(a) * 200, 12, H.y + Math.sin(a) * 200); scene.add(l); }
    const wsock = new THREE.Mesh(new THREE.ConeGeometry(12, 60, 10, 1, true), STD({ color: 0xff6a00, side: THREE.DoubleSide })); wsock.rotation.z = Math.PI / 2; wsock.position.set(H.x + 250, 150, H.y - 120); scene.add(wsock);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 150, 6), STD({ color: 0xcccccc })); pole.position.set(H.x + 220, 75, H.y - 120); scene.add(pole);
    signAt('🚁 HÉLIPORT', '#ff3b30', H.x, H.y - 250, 90, Math.PI, 300, 64);
    parked = heliMesh(); parked.position.set(H.x, 10, H.y); parked.rotation.y = .6; scene.add(parked);
    // 🌊 le ponton du jet-ski : des planches qui partent du sable vers l'eau, et des jet-skis qui attendent
    const wood = STD({ color: 0x9a6a3c, roughness: .8 }), y0 = CM.coastY(J.x);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(110, 8, J.wy - J.y + 60), wood); deck.position.set(J.x, 6, (J.y + J.wy) / 2 - 30); deck.castShadow = deck.receiveShadow = true; scene.add(deck);
    for (let z = J.y; z < J.wy; z += 80) for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 40, 6), wood); p.position.set(J.x + s * 52, -10, z); scene.add(p); }
    for (const [dx, c] of [[-120, 0xffc400], [120, 0x1f5fd1], [-210, 0xd8262e]]) { const j = jetMesh(c); j.position.set(J.x + dx, -8, y0 + 170); j.rotation.y = Math.PI; j.userData.bob = dx; scene.add(j); (parkedJets || (parkedJets = [])).push(j); }
    signAt('🌊 JET-SKI', '#2fa8ff', J.x - 190, J.y - 60, 60, Math.PI, 200, 46);
  }
  let parkedJets = null;
  // 🧩 les modules qui ajoutent des choses à la Ville 3D (le concert de la plage…) : ils construisent leur décor et bougent à chaque image
  const plugins = [];
  const pctx = () => ({ THREE, scene, camera, A, CM, R, pos, SH, STD, tex, cnv, signAt, wallAt, addWall, mobile, makeHuman, loadOutfit, PEOPLE, PED_IDS, night: A?.nightLevel?.() ?? 0, driving, ride: ride?.kind || '' });
  function plug(p) { plugins.push(p); if (built && scene) try { p.build?.(pctx()); } catch (e) { console.warn('3D plugin', e); } }
  // 🔊 le bruit de l'hélico : des « flap flap » de pales sur un souffle, et le sifflement de la turbine
  const Rotor = (() => { let C = null, n = null;
    function on() { try { C = C || new (window.AudioContext || window.webkitAudioContext)(); if (C.state === 'suspended') C.resume(); } catch (e) { return; } if (n) return;
      const len = C.sampleRate * 2, b = C.createBuffer(1, len, C.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < len; i++) { l = l * .9 + (Math.random() * 2 - 1) * .1; d[i] = l * 3; }
      const src = C.createBufferSource(); src.buffer = b; src.loop = true; const bp = C.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 520; const chop = C.createGain(); chop.gain.value = .5; const out = C.createGain(); out.gain.value = 0;
      const lfo = C.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 2; const lg = C.createGain(); lg.gain.value = .5; lfo.connect(lg).connect(chop.gain);
      const tw = C.createOscillator(); tw.type = 'sawtooth'; tw.frequency.value = 300; const tl = C.createBiquadFilter(); tl.type = 'bandpass'; tl.frequency.value = 2400; tl.Q.value = 6; const tg = C.createGain(); tg.gain.value = .0;
      src.connect(bp).connect(chop).connect(out); tw.connect(tl).connect(tg).connect(out); out.connect(C.destination); src.start(); lfo.start(); tw.start(); n = { src, lfo, tw, tg, out }; }
    function update(spin, load) { if (!n) return; const t = C.currentTime, mu = Engine.muted() || document.hidden; n.lfo.frequency.setTargetAtTime(1 + spin * 16 + load * 2, t, .2); n.tw.frequency.setTargetAtTime(200 + spin * 700, t, .3); n.tg.gain.setTargetAtTime(mu ? 0 : spin * .025, t, .2); n.out.gain.setTargetAtTime(mu ? 0 : spin * (.22 + load * .08), t, .2); }
    function off() { if (!n) return; const k = n, t = C.currentTime; n = null; k.out.gain.setTargetAtTime(0, t, .8); setTimeout(() => { try { k.src.stop(); k.lfo.stop(); k.tw.stop(); } catch (e) {} k.out.disconnect(); }, 4000); }
    return { on, off, update }; })();
  function near(S, m, extra = 60) { return m && Math.hypot(m.x - S.x, m.y - S.y) < S.r + extra; }
  function rideUI(m) {
    const root = window.Island.root(); if (!root) return;
    if (!rideBtn) { rideBtn = el('button', { class: 'btn c3-ride hidden', onclick: e => { e.currentTarget.blur(); rideToggle(); } }); root.append(rideBtn);
      const hold = (k, on) => e => { e.preventDefault(); e.stopPropagation(); rideKeys[k] = on; };
      const mk = (k, txt) => { const b = el('button', { class: 'btn c3-ud' }, txt); b.addEventListener('pointerdown', hold(k, true)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, hold(k, false)); return b; };
      rideUD = el('div', { class: 'c3-udw hidden' }, mk('up', '⬆️'), mk('down', '⬇️')); root.append(rideUD); }
    if (!root.contains(rideBtn)) root.append(rideBtn, rideUD);
    let txt = '';
    if (ride?.kind === 'heli') txt = ride.alt > 3 ? '🛬 Atterrir' : '🚪 Sortir de l\'hélico';
    else if (ride?.kind === 'jet') txt = '🏖️ Revenir sur la plage';
    else if (!driving && near(CM.RIDES.heli, m)) txt = '🚁 Piloter l\'hélicoptère';
    else if (!driving && near(CM.RIDES.jet, m, 90)) txt = '🌊 Faire du jet-ski';
    if (rideBtn.textContent !== txt) rideBtn.textContent = txt;
    rideBtn.classList.toggle('hidden', !txt || canvas.classList.contains('hidden'));
    rideUD.classList.toggle('hidden', ride?.kind !== 'heli' || canvas.classList.contains('hidden'));
    carBtn?.classList.toggle('hidden', !!ride || canvas.classList.contains('hidden'));
  }
  function rideToggle() {
    const m = A.players.get(A.me); if (!m) return;
    if (ride) {
      if (ride.kind === 'heli') {
        if (ride.alt > 3 || Math.abs(speed) > 30) { ride.landing = true; toast('🛬 L\'hélico descend se poser…'); return; }
        if (!CM.walk(m.x, m.y)) return toast('🌊 Pas ici : pose-toi sur la terre ferme');
      } else {
        let best = null; for (let r = 40; r <= 520 && !best; r += 40) for (let a = 0; a < 24; a++) { const x = m.x + Math.cos(a / 24 * 6.283) * r, y = m.y + Math.sin(a / 24 * 6.283) * r; if (CM.walk(x, y) && !wallAt(x, y)) { best = [x, y]; break; } }
        if (!best) return toast('🌊 Rapproche-toi du rivage pour descendre');
        A.moveMine(best[0], best[1], { free: true });
      }
      endRide(); return;
    }
    if (driving) return;
    const kind = near(CM.RIDES.heli, m) ? 'heli' : near(CM.RIDES.jet, m, 90) ? 'jet' : ''; if (!kind) return;
    stopEmote?.();
    ride = { kind, alt: 0, vy: 0, spin: 0, mesh: kind === 'heli' ? heliMesh([0xd8262e, 0x1f5fd1, 0xffb000][hash(A.me) % 3]) : jetMesh(RCOL[4]), bank: 0, t0: performance.now() };
    scene.add(ride.mesh); speed = 0;
    if (kind === 'heli') { if (parked) parked.visible = false; Rotor.on(); toast('🚁 Moteur allumé ! ⬆️ Espace (ou le bouton ⬆️) pour monter, ⬇️ Maj pour descendre, et avance comme d\'habitude'); }
    else { const J = CM.RIDES.jet; A.moveMine(J.wx, J.wy, { free: true, alt: 0 }); m.x = J.wx; m.y = J.wy; pos = { x: J.wx, y: J.wy }; yaw = 0; Engine.on(); toast('🌊 C\'est parti ! Avance pour accélérer, tourne pour faire des virages. Reste sur l\'eau 😉'); }
    try { socket.emit('island_ride', kind); } catch (e) {}
  }
  function endRide(silent) {
    if (!ride) return; scene?.remove(ride.mesh); if (ride.kind === 'heli') { Rotor.off(); if (parked) parked.visible = true; } else Engine.off();
    ride = null; speed = 0; rideKeys.up = rideKeys.down = false; try { socket.emit('island_ride', ''); } catch (e) {}
    if (!silent) toast('👋 Tu es descendu');
  }
  function rideStep(t, dt, push, turn, m) {
    const H = ride.kind === 'heli';
    let top;
    if (H) {
      top = 1250; ride.spin = Math.min(1, ride.spin + dt * .8); const ready = ride.spin > .6;
      let want = (rideKeys.up || rideKeys.kup) ? 280 : (rideKeys.down || rideKeys.kdown) ? -260 : 0;
      if (ride.landing) { want = ride.alt > 40 ? -320 : -90; push = 0; if (ride.alt <= 0.5 && Math.abs(speed) < 20) { ride.landing = false; if (CM.walk(m.x, m.y)) { endRide(); return; } toast('🌊 Ici c\'est de l\'eau : remonte et va te poser sur la terre ferme'); } }
      if (!ready) want = Math.min(0, want);
      ride.vy += (want - ride.vy) * Math.min(1, dt * 2.5);
      const w = wallAt(m.x, m.y), floor = w ? w.h + 12 : 0;
      ride.alt = Math.max(floor, Math.min(2600, ride.alt + ride.vy * dt));
      const air = ride.alt > floor + 2;
      speed += ((air ? push * top : 0) - speed) * Math.min(1, dt * (push ? .7 : 1.1)); yaw += turn * 1.25 * dt;
      ride.bank += (turn * .22 - ride.bank) * Math.min(1, dt * 3);
      Rotor.update(ride.spin, Math.abs(push) + Math.abs(ride.vy) / 300);
    } else {
      top = 820; speed += (push * (push < 0 ? 250 : top) - speed) * Math.min(1, dt * (push ? 1.1 : .6)); yaw += turn * 1.9 * dt * Math.max(.25, Math.min(1, Math.abs(speed) / 200));
      ride.bank += (turn * Math.min(1, Math.abs(speed) / 400) * .35 - ride.bank) * Math.min(1, dt * 4);
      Engine.update(speed, top, push);
    }
    const dir = { x: -Math.sin(yaw), y: -Math.cos(yaw) };
    if (Math.abs(speed) > 2) {
      const sp = speed * dt, nx = m.x + dir.x * sp, ny = m.y + dir.y * sp, M0 = 120;
      const ok = H ? (x, y) => x > M0 && y > M0 && x < CM.W - M0 && y < CM.H - M0 && (() => { const w = wallAt(x, y); return !w || ride.alt > w.h + 10; })()
        : (x, y) => CM.inWater(x, y) && x > M0 && x < CM.W - M0 && y < CM.H - M0;
      if (ok(nx, ny)) A.moveMine(nx, ny, { free: true, alt: ride.alt }); else if (ok(nx, m.y)) A.moveMine(nx, m.y, { free: true, alt: ride.alt }); else if (ok(m.x, ny)) A.moveMine(m.x, ny, { free: true, alt: ride.alt });
      else { if (!H && Math.abs(speed) > 200) { Engine.bump(.4); toast('🏖️ Plage en vue : demi-tour !'); } speed *= -.25; }
      pos = { x: m.x, y: m.y };
    } else if (H && t - rideAt > .5) { rideAt = t; A.moveMine(m.x, m.y, { free: true, alt: ride.alt }); }
    const g = ride.mesh, v = speed / top;
    if (H) { g.position.set(pos.x, ride.alt + 10, pos.y); g.rotation.set(-v * .16, yaw, ride.bank * (ride.alt > 5 ? 1 : 0)); const u = g.userData; u.rotor.rotation.y += dt * ride.spin * 26; u.tail.rotation.x += dt * ride.spin * 40; u.disc.material.opacity = ride.spin * .18; u.lamp.visible = Math.sin(t * 6) > 0; }
    else { g.position.set(pos.x, -8 + Math.sin(t * 2.7) * 1.6 + Math.abs(v) * 4, pos.y); g.rotation.set(Math.abs(v) * .1 + Math.sin(t * 2.1) * .02, yaw, -ride.bank); g.userData.wake.material.opacity = Math.min(.85, Math.abs(v) * 1.4); g.userData.wake.scale.y = .4 + Math.abs(v); g.userData.wake.position.z = 40 + 110 * (.4 + Math.abs(v)); }
    // la caméra suit de loin (en hélico, plus on monte, plus elle recule)
    const d = H ? 520 + ride.alt * .12 : 300, hy = H ? ride.alt + 80 : 30, h = hy + (H ? 170 : 90) - pitch * (H ? 300 : 200);
    camera.position.set(pos.x - dir.x * d, Math.max(14, h), pos.y - dir.y * d); camera.lookAt(pos.x + dir.x * 120, hy, pos.y + dir.y * 120);
  }
  function rideOthers(p, o) { // les autres en hélico / en jet-ski
    const k = p.ride || ''; if ((o.rideK || '') !== k) { if (o.rideM) scene.remove(o.rideM); o.rideM = k === 'heli' ? heliMesh([0xd8262e, 0x1f5fd1, 0xffb000][hash(p.id) % 3]) : k === 'jet' ? jetMesh(RCOL[4]) : null; if (o.rideM) scene.add(o.rideM); o.rideK = k; o.ralt = p.alt || 0; }
    if (!o.rideM) return false; const t = performance.now() / 1000; o.ralt += ((p.alt || 0) - o.ralt) * .15; const r = -(o.hd || 0) - Math.PI / 2;
    if (k === 'heli') { o.rideM.position.set(o.x, o.ralt + 10, o.y); o.rideM.rotation.y = r; o.rideM.userData.rotor.rotation.y = t * 26; o.rideM.userData.tail.rotation.x = t * 40; o.rideM.userData.disc.material.opacity = .18; o.g.visible = false; o.tag.position.y = o.ralt + 190; }
    else { o.rideM.position.set(o.x, -8 + Math.sin(t * 2.7) * 1.6, o.y); o.rideM.rotation.y = r; o.g.position.y = o.rideM.position.y + 30; o.tag.position.y = o.rideM.position.y + 100; }
    return true;
  }
  addEventListener('keydown', e => { if (ride?.kind !== 'heli' || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) return; const k = e.key.toLowerCase(); if (k === ' ' || k === 'e' || k === 'pageup') { rideKeys.kup = true; e.preventDefault(); } if (k === 'shift' || k === 'c' || k === 'pagedown') { rideKeys.kdown = true; e.preventDefault(); } });
  addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (k === ' ' && ride?.kind === 'heli') e.preventDefault(); if (k === ' ' || k === 'e' || k === 'pageup') rideKeys.kup = false; if (k === 'shift' || k === 'c' || k === 'pagedown') rideKeys.kdown = false; });
  // 🧱 la forme du corps : la voiture est un rectangle (5 m × 2,2 m), le personnage un petit cercle
  const CAR_PTS = [[0, 0], [58, 0], [58, 23], [58, -23], [29, 23], [29, -23], [0, 23], [0, -23], [-29, 23], [-29, -23], [-56, 23], [-56, -23], [-56, 0]];
  const WALK_PTS = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos(i / 8 * 6.283) * 13, Math.sin(i / 8 * 6.283) * 13])];
  function bodyHits(x, y, a) { const fx = -Math.sin(a), fy = -Math.cos(a), rx = -fy, ry = fx; let n = 0;
    for (const [f, r] of (driving ? CAR_PTS : WALK_PTS)) if (wallAt(x + fx * f + rx * r, y + fy * f + ry * r)) n++; return n; }
  function unstick(m) { for (let r = 20; r <= 900; r += 20) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283, x = m.x + Math.cos(a) * r, y = m.y + Math.sin(a) * r; if (A.onLand(x, y) && !bodyHits(x, y, yaw)) { A.moveMine(x, y, { free: true }); pos = { x, y }; return true; } } return false; }
  let shake = 0;
  // 🤲 les pousseurs : derrière la voiture (le conducteur pousse par sa portière ouverte)
  const pushPoseOn = p => (p.driving && (p.id === A.me ? pushMe && panneState : p.pushing)) || p.seat?.kind === 'push';
  function pushPose(p, o) {
    if (!pushPoseOn(p)) return; let car = null, hd = 0, back = 82, side = 0;
    const carOf = id => id === A.me ? (driving ? { x: pos.x, y: pos.y, hd: -yaw - Math.PI / 2 } : null) : (() => { const d = people.get(id); return d ? { x: d.x, y: d.y, hd: d.hd || 0 } : null; })();
    if (p.driving) { car = carOf(p.id); back = 6; side = 40; }
    else { car = carOf(p.seat.d); const list = [...A.players.values()].filter(q => q.seat?.d === p.seat.d && q.seat.kind === 'push').map(q => q.id).sort((a, b) => a - b); side = [0, -24, 24, -46, 46][Math.max(0, list.indexOf(p.id)) % 5]; }
    if (!car) return; hd = car.hd; const fx = Math.cos(hd), fy = Math.sin(hd), rx = -fy, ry = fx, x = car.x - fx * back + rx * side, y = car.y - fy * back + ry * side;
    o.g.position.set(x, 0, y); o.g.rotation.y = Math.atan2(fx, fy); o.g.visible = !(p.id === A.me && mode === 'first'); o.tag.position.set(x, 60, y);
  }
  // 🚗👥 les boutons : monter avec un pote, descendre, pousser, verser un bidon, appeler la dépanneuse
  let carx = null, carxKey = '', carxAt = 0; const seatAsks = [];
  const seatAsk = (d, kind) => { try { socket.emit('island_seat_ask', { d, kind }, r => { if (r?.error) toast(r.error); else if (r?.asked) toast('📨 Demande envoyée : on attend la réponse du conducteur…'); }); } catch (e) {} };
  function carxUI(m, t) {
    if (t - carxAt < .25) return; carxAt = t; const root = window.Island.root(); if (!root) return;
    const B = [], seat = m.seat, dname = id => A.players.get(id)?.username || 'ton pote';
    for (let i = seatAsks.length - 1; i >= 0; i--) if (t - seatAsks[i].t > 25 || !driving) seatAsks.splice(i, 1);
    if (seat?.kind === 'in') { B.push(['out', '🚪 Descendre de la voiture', () => socket.emit('island_seat_leave')]); if (A.players.get(seat.d)?.panne) B.push(['pushin', '🤲 Descendre pour pousser', () => seatAsk(seat.d, 'push')]); }
    else if (seat?.kind === 'push') B.push(['stop', '✋ Arrêter de pousser', () => socket.emit('island_seat_leave')], ['back', '🚗 Remonter dans la voiture', () => seatAsk(seat.d, 'in')]);
    else if (driving && !ride) {
      if (panneState) { B.push(['push' + pushMe, pushMe ? '✋ Arrêter de pousser' : '🤲 Pousser la voiture', () => setPush(!pushMe)]); B.push(['tow', '🚨 Dépanneuse (35 💰)', () => towCar()]); }
      const n = (myCarCfg?.cans || []).length; if (n && (panneState || fuelLeft() < 25)) B.push(['can' + n, `🛢️ Verser un bidon (${n})`, () => useCan()]);
    } else if (!ride) { let best = null, bd = 260; for (const q of A.players.values()) if (q.id !== A.me && q.driving && !q.ride) { const d = Math.hypot(q.x - m.x, q.y - m.y); if (d < bd) { bd = d; best = q; } }
      if (best) { if (best.panne) B.push(['help' + best.id, `🤲 Aider ${dname(best.id)} à pousser`, () => seatAsk(best.id, 'push')]); B.push(['ask' + best.id, `🚗 Monter avec ${dname(best.id)}`, () => seatAsk(best.id, 'in')]); } }
    const key = B.map(b => b[0]).join('|') + '#' + seatAsks.map(a => a.id).join(',');
    if (!carx || !root.contains(carx)) { carx = el('div', { class: 'c3-carx' }); root.append(carx); carxKey = '?'; }
    if (key === carxKey) return; carxKey = key;
    carx.replaceChildren(...seatAsks.map(a => el('div', { class: 'c3-ask' }, el('span', {}, `👋 ${a.name} veut monter dans ta voiture`),
      el('button', { class: 'btn btn-sm btn-primary', onclick: () => { socket.emit('island_seat_answer', { id: a.id, yes: true }); seatAsks.splice(seatAsks.indexOf(a), 1); carxKey = '?'; } }, '✅ Oui'),
      el('button', { class: 'btn btn-sm', onclick: () => { socket.emit('island_seat_answer', { id: a.id, yes: false }); seatAsks.splice(seatAsks.indexOf(a), 1); carxKey = '?'; } }, '❌ Non'))),
      ...B.map(([, label, fn]) => el('button', { class: 'btn c3-carx-b', onclick: e => { e.currentTarget.blur(); fn(); } }, label)));
  }
  if (typeof socket !== 'undefined') {
    socket.on('island_seat_ask', ({ id, name }) => { if (!driving) return socket.emit('island_seat_answer', { id, yes: false }); if (!seatAsks.some(a => a.id === id)) seatAsks.push({ id, name, t: performance.now() / 1000 }); carxKey = '?'; carxAt = 0; Engine.horn?.(); });
    socket.on('island_seat_note', ({ msg }) => toast(msg));
    socket.on('island_seat', ({ id, seat }) => { if (A && id === A.me) { carxKey = '?'; if (seat?.kind === 'in' && driving) toggleCar(); } });
  }
  function step(t, dt) {
    if (!window.Island.isOpen() || window.Island.kind() !== 'island' || window.LaserGame?.active?.() || window.Bowling?.active?.() || window.Casino?.active?.()) return;
    const K = A.keys, fwd = K.has('ArrowUp') || K.has('z') || K.has('w'), back = K.has('ArrowDown') || K.has('s');
    const left = K.has('ArrowLeft') || K.has('q') || K.has('a'), right = K.has('ArrowRight') || K.has('d');
    const dz = v => (Math.abs(v) < .18 ? 0 : v);
    let push = fwd ? 1 : back ? -.7 : 0, turn = (left ? 1 : 0) - (right ? 1 : 0);
    if (stick.on) { push = -dz(stick.y); turn = -dz(stick.x); }
    const m = A.players.get(A.me);
    // 🚗👥 assis dans la voiture d'un pote (ou derrière, à la pousser) : c'est lui qui conduit, on suit sa voiture
    const seat = m?.seat, seatD = seat ? A.players.get(seat.d) : null;
    if (seatD) { push = 0; turn = 0; m.x = m.dx = seatD.x; m.y = m.dy = seatD.y; const od = people.get(seat.d); if (od?.hd != null && od.carMoving) { let d = -od.hd - Math.PI / 2 - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yaw += d * Math.min(1, dt * 3); } }
    const carView = driving || seat?.kind === 'in';
    if (ride) { if (m) rideStep(t, dt, push, turn, m); } else {
    if (driving) { const target = push * topSpeed(); speed += (target - speed) * Math.min(1, dt * (push ? 1.3 : 2.5)); Engine.update(speed, topSpeed(), push); if (!ride) panneTick(t, push);
      // la voiture tourne… sauf si son coin rentrerait dans un mur
      const ny2 = yaw + turn * 1.7 * dt * Math.max(-1, Math.min(1, speed / 220)); if (!m || ny2 === yaw || bodyHits(m.x, m.y, ny2) <= bodyHits(m.x, m.y, yaw)) yaw = ny2; }
    else { yaw += turn * 2.3 * dt; const sl = window.Needs?.slow?.() || 1; speed = push * (Math.abs(push) > .85 ? 125 : 48) * sl; } // marcher ≈ 2 m/s, courir ≈ 5 m/s (24 unités = 1 m)
    const dir = { x: -Math.sin(yaw), y: -Math.cos(yaw) };
    if (m && Math.abs(speed) > 2) {
      const sp = speed * (window.CityGames?.speed?.() ?? 1) * dt;
      // 🧱 on se cogne contre les bâtiments : tout le corps est testé (la voiture entière, ou le personnage), par petits pas
      // pour ne jamais traverser un mur fin à grande vitesse. On glisse le long du mur quand on arrive en biais.
      if (wallAt(m.x, m.y)) unstick(m); // coincé dans un mur (téléportation, sortie de voiture…) : on ressort par le plus court chemin
      const cur = bodyHits(m.x, m.y, yaw), ok = (x, y) => A.onLand(x, y) && !wallAt(x, y) && bodyHits(x, y, yaw) <= cur;
      const steps = Math.max(1, Math.ceil(Math.abs(sp) / 14)), sx = dir.x * sp / steps, sy = dir.y * sp / steps;
      let x = m.x, y = m.y, slid = false, blocked = false;
      for (let i = 0; i < steps; i++) {
        if (ok(x + sx, y + sy)) { x += sx; y += sy; }
        else if (Math.abs(sx) > .3 && ok(x + sx, y)) { x += sx; slid = true; }
        else if (Math.abs(sy) > .3 && ok(x, y + sy)) { y += sy; slid = true; }
        else { blocked = true; break; }
      }
      if (x !== m.x || y !== m.y) A.moveMine(x, y);
      if (driving && blocked) { if (Math.abs(speed) > 80) { Engine.bump(Math.abs(speed) / topSpeed()); shake = Math.min(1, Math.abs(speed) / 900); } speed *= -.3; } // 💥 on rebondit
      else if (driving && slid) { speed *= Math.pow(.25, dt); if (Math.abs(speed) > 150) Engine.scrape(Math.abs(speed) / topSpeed()); } // ça frotte : on ralentit
      pos = { x: m.x, y: m.y }; bob += dt * 10;
    } else if (m) { pos.x += (m.x - pos.x) * .3; pos.y += (m.y - pos.y) * .3; m.moving = false; }
    if (driving && myCar) { myCar.position.set(pos.x, 0, pos.y); myCar.rotation.y = yaw + Math.PI / 2; }
    if (driving) burn(Math.abs(speed) * dt, t);
    carplay(driving, m); if (m) carxUI(m, t);
    // la caméra
    if (mode === 'first' && !carView) {
      const eye = 40 + (Math.abs(speed) > 5 ? Math.sin(bob) * 1.4 : 0);
      camera.position.set(pos.x, eye, pos.y); camera.lookAt(pos.x + dir.x * 100, eye + Math.tan(pitch) * 100, pos.y + dir.y * 100);
    } else {
      const d = carView ? 300 : 130, h = Math.max(22, (carView ? 120 : 62) - pitch * (carView ? 240 : 140)), hx = pos.x, hz = pos.y, hy = carView ? 60 : 38;
      const wx = pos.x - dir.x * d, wz = pos.y - dir.y * d, len = Math.hypot(d, h - hy);
      // un bâtiment gêne : la caméra se rapproche de moi tout de suite (elle ne passe jamais derrière un mur), puis repart doucement
      let want2 = len;
      for (let k = 1; k <= 24; k++) { const f = k / 24, x = hx + (wx - hx) * f, z = hz + (wz - hz) * f, y = hy + (h - hy) * f, o = wallAt(x, z); if (o && y < o.h) { want2 = Math.max(carView ? 150 : 85, len * (k - 1) / 24 - 6); break; } } // (vus de l'intérieur, les murs sont transparents : on garde le personnage bien en vue)
      camLen = want2 < camLen ? want2 : camLen + (want2 - camLen) * Math.min(1, dt * 3);
      const f = camLen / len; camera.position.set(hx + (wx - hx) * f, hy + (h - hy) * f, hz + (wz - hz) * f); camera.lookAt(pos.x, carView ? 50 : 32, pos.y);
      if (shake > .01) { camera.position.x += (Math.random() - .5) * shake * 14; camera.position.y += (Math.random() - .5) * shake * 10; shake *= Math.pow(.02, dt); } // 💥 la caméra tremble au choc
    }
    if (window.__c3cam) { const q = window.__c3cam; camera.position.set(q[0], q[1], q[2]); camera.lookAt(q[3], q[4], q[5]); } // (pour les tests : une caméra posée)
    if (window.__c3front) { camera.position.set(pos.x + dir.x * 90, 40, pos.y + dir.y * 90); camera.lookAt(pos.x, 30, pos.y); } // (pour les tests : vue de face)
    }
    if (m) rideUI(m); if (parkedJets) parkedJets.forEach((j, i) => { j.position.y = -8 + Math.sin(t * 2.2 + i * 1.7) * 1.8; j.rotation.z = Math.sin(t * 1.6 + i) * .04; });
    if (sun.castShadow) { sun.position.set(pos.x - 900, 1500, pos.y + 1000); sun.target.position.set(pos.x, 0, pos.y); }
    sunDisc.position.set(camera.position.x - 14000, 9000, camera.position.z + 16000);
    // 🚗 la circulation : les voitures suivent les routes (à droite), ralentissent devant les gens, font demi-tour au bout
    if (carInst) {
      const me2 = A.players.get(A.me);
      for (const c of carInst.movers) {
        const r = c.r; let v = c.sp;
        const p = CM.at(r, c.s), hx = Math.cos(p.ang) * c.dir, hy = Math.sin(p.ang) * c.dir, lo = r.kind === 'hwy' ? r.w / 3 : r.w / 4;
        const x = p.x + p.nx * c.dir * lo, y = p.y + p.ny * c.dir * lo;
        if (me2) { const dx = me2.x - x, dy = me2.y - y, ahead = dx * hx + dy * hy, side = Math.abs(-dx * hy + dy * hx); if (ahead > 0 && ahead < 260 && side < 70) v *= Math.max(0, (ahead - 90) / 170); }
        c.v = (c.v ?? v) + (v - (c.v ?? v)) * Math.min(1, dt * 3);
        c.s += c.v * c.dir * dt;
        if (r.closed) c.s = (c.s + r.len) % r.len; else if (c.s > r.len - 20 || c.s < 20) { c.dir *= -1; c.s = Math.max(21, Math.min(r.len - 21, c.s)); }
        c.x = x; c.y = y; c.ang = p.ang + (c.dir < 0 ? Math.PI : 0);
      }
      carInst.draw(camera.position);
    }
    for (const p of pumps) if (p.fill) pumpScreen(p, t); // ⛽ l'écran de la pompe compte pendant le plein
    // 🎡 la grande roue tourne, 💡 le phare balaie la mer, 🌊 l'eau bouge, 🔥 le feu danse
    if (wheel) { wheel.a += dt * .12; wheel.g.rotation.z = wheel.a; const q = new THREE.Object3D(); for (let i = 0; i < 16; i++) { const a = wheel.a + i / 16 * Math.PI * 2; q.position.set(wheel.cx + Math.cos(a) * wheel.R0, wheel.hub + Math.sin(a) * wheel.R0 - 30, wheel.cz); q.updateMatrix(); gondolas.setMatrixAt(i, q.matrix); } gondolas.instanceMatrix.needsUpdate = true; }
    const night = A.nightLevel();
    if (beam) { beam.rotation.y = t * .7; beam.material.opacity = night * .22; }
    if (waterMat?.normalMap) { waterMat.normalMap.offset.set(t * .006, t * .004); }
    if (foamMat) { foamMat.opacity = .55 + Math.sin(t * 1.3) * .3; foamMat.map.offset.x = t * .01; }
    for (const f of fireMats) { const k = .85 + Math.sin(t * 13 + f.id) * .12 + Math.sin(t * 7.3 + f.id * 2) * .08; f.scale.set(1, k, 1); }
    for (const j of jets) j.scale.y = .9 + Math.sin(t * 6 + j.id) * .12;
    if (tlMats) { const phase = Math.floor(t / 5) % 3; tlMats.forEach((mm, k) => mm.color.set(k === [2, 1, 0][phase] ? ['#ff3b30', '#ffcc00', '#34c759'][k] : '#1a1a1a')); }
    // les promeneurs (et moi)
    const seen = new Set();
    for (const p of A.players.values()) {
      const sIn = p.seat?.kind === 'in', hide = p.id === A.me && ((mode === 'first' && !pushPoseOn(p)) || (driving && !pushMe) || sIn);
      const o = person(p, t, dt); o.g.visible = !hide && !o.g.userData.inCar && !sIn; o.tag.visible = !hide; seen.add(p.id);
      if (sIn) o.tag.position.y += 26 * (1 + (p.id % 3)); // les passagers : leur nom au-dessus de la voiture
      pushPose(p, o);
      if (p.id === A.me) { if (ride?.kind === 'heli') o.g.visible = false; else if (ride) { o.g.position.y = ride.mesh.position.y + 30; o.tag.position.y = ride.mesh.position.y + 100; } } else rideOthers(p, o);
      petFollow(p, o, t, dt);
    }
    for (const [id, o] of people) if (!seen.has(id)) { scene.remove(o.g); if (o.rideM) scene.remove(o.rideM); if (o.car) scene.remove(o.car); if (o.pet) { scene.remove(o.pet.s); o.pet = null; } if (o.tag) { scene.remove(o.tag); o.tag.material.map.dispose(); o.tag.material.dispose(); } people.delete(id); }
    pedsStep(t, dt, m); gpsStep(t, m); marksStep(t, dt); if (XMAS()) xmasStep(t, dt); else if (snowPts) { const a = snowPts.geometry.attributes.position, p = a.array; for (let i = 0; i < p.length; i += 3) { p[i + 1] -= dt * 70; if (p[i + 1] < 0) p[i + 1] = 1200; } a.needsUpdate = true; snowPts.position.set(camera.position.x, 0, camera.position.z); } try { weatherStep(t, dt); } catch (e) { console.warn('météo 3D', e); }
    if (plugins.length) { const c = pctx(); for (const p of plugins) try { p.step?.(t, dt, c); } catch (e) { if (!p.warned) { p.warned = 1; console.warn('3D plugin', e); } } }
    // 🏃 ce qu'on fait (marcher, courir, conduire) : ça creuse et ça donne soif
    actT.all += dt; if (driving) actT.drive += dt; else if (Math.abs(speed) > 80) actT.run += dt; else if (Math.abs(speed) > 5) actT.walk += dt;
    window.__runFactor = driving ? .8 : Math.abs(speed) > 80 ? 2.1 : Math.abs(speed) > 5 ? 1.3 : 1;
    if (actT.all > 30) { try { socket.emit('needs_act', { run: actT.run / actT.all, walk: actT.walk / actT.all, drive: actT.drive / actT.all }); } catch (e) {} actT = { all: 0, run: 0, walk: 0, drive: 0 }; }
    if (t - lastSky > 15) { lastSky = t; sky(); }
    if (t - miniAt > .12) { miniAt = t; drawMini(m); }
    if (window.Outfits?.isOpen?.() || window.Garage?.isOpen?.()) return; /* 👗 la cabine d'essayage est ouverte par-dessus : on ne dessine pas la Ville en même temps */
    // ⚡ si l'appareil peine, les ombres sont recalculées une image sur deux (c'est un 2e dessin complet de la Ville)
    if (SH && R.shadowMap.enabled) { const lite = res.now < res.max(); R.shadowMap.autoUpdate = !lite; if (lite && (res.f = (res.f + 1) % 2) === 0) R.shadowMap.needsUpdate = true; }
    R.render(scene, camera); res.tick();
  }
  // on ajoute le bouton quand la Ville s'ouvre, et on relance la 3D si c'était la vue choisie
  setInterval(() => {
    if (!window.Island?.isOpen?.()) { if (canvas && !canvas.classList.contains('hidden')) stop(); return; }
    ensureButton();
    const inCity = window.Island.kind() === 'island';
    // tant que la 3D n'est pas prête : un écran de chargement à la place du plan
    window.Island.root()?.classList.toggle('load3d', inCity && !no3d && (!canvas || canvas.classList.contains('hidden')));
    if (!inCity && canvas && !canvas.classList.contains('hidden')) stop();
    if (inCity && mode !== 'top' && (!canvas || canvas.classList.contains('hidden')) && !starting) { starting = true; setMode(mode, true).finally(() => { starting = false; }); }
  }, 250);
  return { _wall: (x, y) => wallAt(x, y), _T: () => THREE, _eng: { graph: engineGraph, prof: ENG_PROF, worklet: ENG_WORKLET, st: () => Engine._st() }, _res: () => ({ now: res.now, sh: R?.shadowMap.autoUpdate }), plug, ride: () => ride?.kind || '', rideToggle: () => rideToggle(), marker, gpsPoint, isDriving: () => driving, speed: () => speed, refuel: () => refuel(), fuel: () => fuelLeft(), _scene: () => scene, _cam: () => camera, _render: () => R.render(scene, camera), kit, setMode, mode: () => mode, yaw: () => yaw, face: a => { yaw = a; }, drive: () => toggleCar(), debug: () => ({ m: (() => { const m = A?.players.get(A.me); return m ? [Math.round(m.x), Math.round(m.y), Math.round(m.dx), Math.round(m.dy)] : null; })(), pos: [Math.round(pos.x), Math.round(pos.y)], people: people.size, me: A?.me, players: A ? [...A.players.keys()] : [], vis: [...people.values()].map(o => [o.g.visible, Math.round(o.g.position.x), Math.round(o.g.position.y), Math.round(o.g.position.z)]), cam: camera ? camera.position.toArray().map(Math.round) : null, calls: R?.info.render.calls, tris: R?.info.render.triangles, geos: R?.info.memory.geometries, texs: R?.info.memory.textures, car: cars[0] ? (() => { const g = cars[0].car; const b = new THREE.Box3().setFromObject(g); return [g.children.length, g.children[0]?.children.map(m => m.geometry?.attributes.position.count), b.min.toArray().map(Math.round), b.max.toArray().map(Math.round)]; })() : null }) };
})();
window.City3D = City3D;
