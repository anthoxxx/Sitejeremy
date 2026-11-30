// The Paradise — 🚗 La Concession Paradise et 🔧 le Garage : on achète de vraies voitures (en pièces du site),
// on choisit celle qu'on conduit, et on la personnalise au garage : peinture, finition, néons, jantes, vitres teintées,
// aileron, voiture rabaissée, plaque d'immatriculation. Tout le monde voit ta voiture quand tu roules dans la Ville.
const MODELS = {
  italia: { name: 'Italia 458', kind: 'Sportive', price: 0, icon: '🏎️', speed: 5, desc: 'La sportive italienne de départ : offerte à tout le monde' },
  citadine: { name: 'Citadine Bijou', kind: 'Citadine', price: 150, icon: '🚗', speed: 2, desc: 'Petite, maligne, parfaite pour se garer en ville' },
  van: { name: 'Van Surf', kind: 'Van', price: 250, icon: '🚐', speed: 2, desc: 'Pour partir à la plage avec toute la bande' },
  berline: { name: 'Berline Riviera', kind: 'Berline', price: 350, icon: '🚘', speed: 3, desc: 'Élégante et confortable, la voiture des grands boulevards' },
  pickup: { name: 'Pick-up Ranch', kind: 'Pick-up', price: 450, icon: '🛻', speed: 3, desc: 'Costaud, avec une grande benne à l\'arrière' },
  suv: { name: 'SUV Montagne', kind: 'SUV', price: 550, icon: '🚙', speed: 3, desc: 'Haut, large, il passe partout' },
  jeep: { name: '4x4 Safari', kind: '4x4', price: 600, icon: '🚙', speed: 3, desc: 'Le tout-terrain pour monter dans les collines' },
  cabrio: { name: 'Cabriolet Azur', kind: 'Cabriolet', price: 700, icon: '🚗', speed: 4, desc: 'Cheveux au vent sur Ocean Drive' },
  muscle: { name: 'Muscle Thunder', kind: 'Muscle car', price: 850, icon: '🏁', speed: 4, desc: 'Le gros moteur américain qui gronde' },
  limo: { name: 'Limousine VIP', kind: 'Limousine', price: 1400, icon: '🥂', speed: 3, desc: 'Pour arriver comme une star au Paradise Complex' },
  gt: { name: 'GT Racing 300', kind: 'Voiture de course', price: 1800, icon: '🏁', speed: 5, desc: 'Une vraie voiture de course, avec son grand aileron' },
  concept: { name: 'Hyper Concept', kind: 'Supercar', price: 2400, icon: '⚡', speed: 5, desc: 'La voiture du futur, toute en courbes' },
  electrique: { name: 'Électrique Model 3', kind: 'Berline électrique', price: 2000, icon: '⚡', speed: 5, desc: 'La berline 100 % électrique : silencieuse, très rapide, et presque pas de recharge à faire' },
  f1: { name: 'Formule Classique', kind: 'Monoplace', price: 3500, icon: '🏆', speed: 5, desc: 'Une monoplace de course : la plus rapide de la Ville' },
};
const PAINT = {
  rouge: { name: 'Rouge Ferrari', hex: '#c0161c' }, noir: { name: 'Noir brillant', hex: '#0d0e12' }, blanc: { name: 'Blanc nacré', hex: '#f2f2f0' },
  gris: { name: 'Gris métal', hex: '#7a8088' }, bleu: { name: 'Bleu électrique', hex: '#1d4fd8' }, cyan: { name: 'Bleu lagon', hex: '#16b3c9' },
  vert: { name: 'Vert racing', hex: '#0f6b3a' }, jaune: { name: 'Jaune soleil', hex: '#f2c40c' }, orange: { name: 'Orange fluo', hex: '#ff6a00' },
  rose: { name: 'Rose bonbon', hex: '#ff4fa8' }, violet: { name: 'Violet', hex: '#6a2bd8' }, or: { name: 'Or', hex: '#d4a24a' },
  bordeaux: { name: 'Bordeaux', hex: '#5e0f1d' }, kaki: { name: 'Kaki militaire', hex: '#5b5f3a' }, ciel: { name: 'Bleu ciel', hex: '#7cc4f0' }, menthe: { name: 'Vert menthe', hex: '#7fe0b8' },
};
const NEON = { rose: '#ff2bd6', bleu: '#2f9bff', vert: '#2bff88', violet: '#a24dff', rouge: '#ff2d3d', blanc: '#ffffff', or: '#ffc93c', cyan: '#38e8ff' };
const RIMS = { argent: { name: 'Argent', hex: '#c8ccd2' }, noir: { name: 'Noir mat', hex: '#18181c' }, or: { name: 'Or', hex: '#e0b04a' }, rose: { name: 'Rose', hex: '#ff6fbf' }, bleu: { name: 'Bleu', hex: '#2f78ff' }, rouge: { name: 'Rouge', hex: '#d3122e' } };
const FINISH = { metal: { name: 'Métallisée', price: 30 }, mat: { name: 'Mate', price: 50 }, nacre: { name: 'Nacrée (reflets)', price: 80 }, chrome: { name: 'Chrome miroir', price: 160 } };
const TINT = { fumees: { name: 'Vitres fumées', price: 20 }, noires: { name: 'Vitres noires', price: 35 }, miroir: { name: 'Vitres miroir', price: 50 } };
const SPOILER = { lip: { name: 'Petit becquet', price: 40 }, gt: { name: 'Grand aileron GT', price: 90 } };
const LOWER = { bas: { name: 'Rabaissée', price: 40 } };
const PRICE = { paint: 25, neon: 40, rims: 30, plate: 15 };
const PARTS = ['paint', 'neon', 'rims', 'finish', 'tint', 'spoiler', 'lower', 'plate'];
const cleanPlate = s => String(s || '').toUpperCase().normalize('NFD').replace(/[^A-Z0-9 -]/g, '').replace(/\s+/g, ' ').trim().slice(0, 8);
module.exports = function setupGarage({ db, coins = null, emitToUser = () => {}, onChange = () => {} }) {
  try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === 'car3d')) db.exec("ALTER TABLE users ADD COLUMN car3d TEXT NOT NULL DEFAULT '{}'"); } catch (e) {}
  // ce qui est enregistré : { active, owned: [...], cfg: { modèle: { paint, neon, … } } } (l'ancien format { paint, neon, rims } devient la config de l'Italia)
  function load(uid) {
    let c = {}; try { c = JSON.parse(db.prepare('SELECT car3d FROM users WHERE id = ?').get(uid)?.car3d || '{}') || {}; } catch (e) {}
    if (!c.cfg) c = { active: 'italia', owned: ['italia'], cfg: { italia: { paint: c.paint || '', neon: c.neon || '', rims: c.rims || '' } } };
    c.owned = [...new Set(['italia', ...(c.owned || []).filter(m => MODELS[m])])]; if (!MODELS[c.active] || !c.owned.includes(c.active)) c.active = 'italia';
    for (const m of c.owned) c.cfg[m] = c.cfg[m] || {};
    return c;
  }
  const save = (uid, c) => db.prepare('UPDATE users SET car3d = ? WHERE id = ?').run(JSON.stringify(c), uid);
  const valid = (part, id) => ({ paint: PAINT, neon: NEON, rims: RIMS, finish: FINISH, tint: TINT, spoiler: SPOILER, lower: LOWER }[part] || {})[id];
  const out = (model, f = {}) => ({ model, paint: valid('paint', f.paint) ? f.paint : '', neon: valid('neon', f.neon) ? f.neon : '', rims: valid('rims', f.rims) ? f.rims : '', finish: valid('finish', f.finish) ? f.finish : '', tint: valid('tint', f.tint) ? f.tint : '', spoiler: valid('spoiler', f.spoiler) ? f.spoiler : '', lower: valid('lower', f.lower) ? f.lower : '', plate: cleanPlate(f.plate), fuel: Math.round(Number.isFinite(f.fuel) ? f.fuel : 100),
    paintHex: PAINT[f.paint]?.hex || '', neonHex: NEON[f.neon] || '', rimsHex: RIMS[f.rims]?.hex || '' });
  const active = uid => { const c = load(uid); return out(c.active, c.cfg[c.active]); };
  const cost = (part, id) => !id ? 0 : PRICE[part] ?? valid(part, id)?.price ?? 0;
  const changed = uid => { const car = active(uid); emitToUser(uid, 'garage_car', car); try { onChange(uid, car); } catch (e) {} return car; };
  function set(uid, part, id) {
    if (!PARTS.includes(part)) return { error: 'Je ne connais pas cette option' };
    id = part === 'plate' ? cleanPlate(id) : String(id || ''); if (part !== 'plate' && id && !valid(part, id)) return { error: 'Cette option n\'existe pas' };
    if (part === 'plate' && id && id.length < 2) return { error: 'La plaque doit avoir au moins 2 caractères' };
    const c = load(uid), f = c.cfg[c.active]; if ((f[part] || '') === id) return { ok: true, car: active(uid) };
    const p = cost(part, id), label = { paint: 'peinture', neon: 'néons', rims: 'jantes', finish: 'finition', tint: 'vitres', spoiler: 'aileron', lower: 'suspension', plate: 'plaque' }[part];
    if (p && coins && !coins.spend(uid, p, `🔧 Garage : ${label}`)) return { error: `Il te faut ${p} pièces 💰` };
    f[part] = id; save(uid, c);
    return { ok: true, car: changed(uid), coins: coins ? coins.balance(uid) : null };
  }
  function buy(uid, model) {
    const M = MODELS[model]; if (!M) return { error: 'Ce modèle n\'existe pas' };
    const c = load(uid); if (c.owned.includes(model)) return select(uid, model);
    if (M.price && coins && !coins.spend(uid, M.price, `🚗 Concession : ${M.name}`)) return { error: `Il te manque ${M.price - (coins ? coins.balance(uid) : 0)} pièces 💰` };
    c.owned.push(model); c.active = model; c.cfg[model] = c.cfg[model] || {}; save(uid, c);
    return { ok: true, car: changed(uid), owned: c.owned, coins: coins ? coins.balance(uid) : null };
  }
  function select(uid, model) {
    const c = load(uid); if (!c.owned.includes(model)) return { error: 'Tu n\'as pas encore cette voiture' };
    c.active = model; save(uid, c); return { ok: true, car: changed(uid), owned: c.owned };
  }
  // ⛽ l'essence : elle baisse quand on roule (le navigateur dit combien), on fait le plein à la station-service (ouverte jour et nuit)
  const FUEL_PRICE = .6; // pièces par % du réservoir (le plein complet = 60 pièces)
  function useFuel(uid, amt) { amt = Math.max(0, Math.min(5, Number(amt) || 0)); if (!amt) return { ok: true }; const c = load(uid), f = c.cfg[c.active]; f.fuel = Math.max(0, (Number.isFinite(f.fuel) ? f.fuel : 100) - amt); save(uid, c); return { ok: true, fuel: Math.round(f.fuel * 10) / 10 }; }
  function refuel(uid) {
    const c = load(uid), f = c.cfg[c.active], cur = Number.isFinite(f.fuel) ? f.fuel : 100, need = 100 - cur; if (need < 1) return { error: 'Ton réservoir est déjà plein ⛽' };
    const price = Math.ceil(need * FUEL_PRICE); if (coins && !coins.spend(uid, price, '⛽ Station-service : le plein')) return { error: `Il te faut ${price} pièces 💰 pour faire le plein` };
    f.fuel = 100; save(uid, c); return { ok: true, price, car: changed(uid), coins: coins ? coins.balance(uid) : null };
  }
  const info = uid => { const c = load(uid); return { car: active(uid), owned: c.owned, active: c.active, fuelPrice: FUEL_PRICE, models: MODELS, paint: PAINT, neon: NEON, rims: RIMS, finish: FINISH, tint: TINT, spoiler: SPOILER, lower: LOWER, price: PRICE }; };
  return {
    get: uid => active(uid),
    routes(app, auth) {
      const guest = (req, res) => { if (req.user.is_guest) { res.status(403).json({ error: 'Inscris-toi d\'abord' }); return true; } return false; };
      const CM = require('./public/js/citymap.js'), reply = (res, r) => res.status(r.error ? 400 : 200).json(r), shut = (res, req) => { if (CM.shopsOpen('', req?.user?.id)) return false; res.status(400).json({ error: CM.closedMsg() }); return true; };
      app.get('/api/garage', auth, (req, res) => res.json(info(req.user.id)));
      app.post('/api/garage', auth, (req, res) => { if (guest(req, res) || shut(res, req)) return; reply(res, set(req.user.id, String(req.body?.part || ''), req.body?.id)); });
      app.post('/api/garage/fuel', auth, (req, res) => reply(res, useFuel(req.user.id, req.body?.use)));
      app.post('/api/garage/refuel', auth, (req, res) => { if (guest(req, res)) return; reply(res, refuel(req.user.id)); });
      app.post('/api/garage/buy', auth, (req, res) => { if (guest(req, res) || shut(res, req)) return; reply(res, buy(req.user.id, String(req.body?.model || ''))); });
      app.post('/api/garage/select', auth, (req, res) => { if (guest(req, res)) return; reply(res, select(req.user.id, String(req.body?.model || ''))); });
    },
  };
};
