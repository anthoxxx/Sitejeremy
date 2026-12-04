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
const FUELS = {
  sp95: { name: 'SP95-E10', short: 'SP95', eur: 1.79, price: .9, color: '#2bff88', for: 'essence', info: 'Le sans-plomb de tous les jours' },
  sp98: { name: 'SP98', short: 'SP98', eur: 1.89, price: 1.05, color: '#1fa65a', for: 'essence', info: 'Le super : le moteur est plus nerveux (+5 % de vitesse)' },
  e85: { name: 'E85 Superéthanol', short: 'E85', eur: .89, price: .5, color: '#38b6ff', for: 'essence', info: 'Le moins cher, mais la voiture consomme 25 % de plus' },
  gazole: { name: 'Gazole', short: 'Gazole', eur: 1.69, price: .85, color: '#ffd23f', for: 'diesel', info: 'Pour les moteurs diesel' },
  elec: { name: 'Recharge rapide', short: '⚡ kWh', eur: .39, price: .4, color: '#38e8ff', for: 'electrique', info: 'La borne de recharge : 100 % électrique', unit: 'kWh' },
};
const ENGINE = { van: 'diesel', pickup: 'diesel', suv: 'diesel', jeep: 'diesel', electrique: 'electrique' }; // les autres roulent à l'essence
const TANK = { citadine: 40, van: 70, berline: 55, pickup: 80, suv: 65, jeep: 75, cabrio: 50, muscle: 70, limo: 80, italia: 86, gt: 90, concept: 80, f1: 110, electrique: 60 };
const engineOf = model => ENGINE[model] || 'essence', tankOf = model => TANK[model] || 55;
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
  const out = (model, f = {}) => ({ model, paint: valid('paint', f.paint) ? f.paint : '', neon: valid('neon', f.neon) ? f.neon : '', rims: valid('rims', f.rims) ? f.rims : '', finish: valid('finish', f.finish) ? f.finish : '', tint: valid('tint', f.tint) ? f.tint : '', spoiler: valid('spoiler', f.spoiler) ? f.spoiler : '', lower: valid('lower', f.lower) ? f.lower : '', plate: cleanPlate(f.plate), fuel: Math.round(Number.isFinite(f.fuel) ? f.fuel : 100), fuelType: FUELS[f.fuelType] ? f.fuelType : '', engine: engineOf(model), cans: Array.isArray(f.cans) ? f.cans.filter(k => FUELS[k]) : [],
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
  // ⛽ une vraie station : on choisit son carburant (chacun son prix au litre) et on fait le plein ou on met un montant.
  // Chaque voiture a son moteur : essence, diesel ou électrique, et la taille de son réservoir (ou de sa batterie).
  const FUEL_PRICE = .6; // (ancien prix, gardé pour les vieux écrans)
  function useFuel(uid, amt) { amt = Math.max(0, Math.min(5, Number(amt) || 0)); if (!amt) return { ok: true }; const c = load(uid), f = c.cfg[c.active]; f.fuel = Math.max(0, (Number.isFinite(f.fuel) ? f.fuel : 100) - amt); save(uid, c); return { ok: true, fuel: Math.round(f.fuel * 10) / 10 }; }
  // fuel : le carburant choisi · budget : un montant en pièces (sinon, le plein)
  function refuel(uid, fuel, budget) {
    const c = load(uid), f = c.cfg[c.active], eng = engineOf(c.active), tank = tankOf(c.active);
    fuel = FUELS[fuel] ? fuel : ({ essence: 'sp95', diesel: 'gazole', electrique: 'elec' })[eng];
    const F = FUELS[fuel];
    if (F.for !== eng) return { error: eng === 'electrique' ? '⚡ Ta voiture est électrique : prends la borne de recharge' : eng === 'diesel' ? '🚫 Ta voiture roule au Gazole : pas d\'essence dans un moteur diesel !' : fuel === 'gazole' ? '🚫 Le pistolet Gazole ne rentre pas dans un réservoir essence' : '🚫 Ce n\'est pas le bon carburant pour ta voiture' };
    if (c.active === 'f1' && fuel !== 'sp98') return { error: '🏆 La monoplace ne roule qu\'au SP98' };
    const cur = Number.isFinite(f.fuel) ? f.fuel : 100, room = (100 - cur) / 100 * tank; // les litres qui manquent
    if (room < .5) return { error: eng === 'electrique' ? '⚡ Ta batterie est déjà pleine' : 'Ton réservoir est déjà plein ⛽' };
    let liters = room; const b = Math.floor(Number(budget) || 0);
    if (b > 0) liters = Math.min(room, b / F.price);
    if (liters < .5) return { error: 'Ce montant est trop petit pour remplir un litre' };
    const price = Math.max(1, Math.ceil(liters * F.price - 1e-9));
    if (coins && !coins.spend(uid, price, `⛽ Station-service : ${liters.toFixed(1).replace('.', ',')} ${F.unit || 'L'} de ${F.name}`)) return { error: `Il te faut ${price} pièces 💰` };
    f.fuel = Math.min(100, cur + liters / tank * 100); f.fuelType = fuel; save(uid, c);
    return { ok: true, price, liters: Math.round(liters * 100) / 100, fuel, fuelName: F.name, eur: F.eur, full: f.fuel >= 99.9, car: changed(uid), coins: coins ? coins.balance(uid) : null };
  }
  // 🛢️ les bidons de secours : 5 L (ou une batterie d'appoint de 5 kWh pour l'électrique), rangés dans le coffre (2 au maximum)
  const CAN_L = 5, CAN_MAX = 2, CAN_BOX = 6, TOW = 35;
  const canPrice = fuel => Math.ceil(CAN_L * FUELS[fuel].price) + CAN_BOX;
  function buyCan(uid, fuel) {
    const c = load(uid), f = c.cfg[c.active], eng = engineOf(c.active); if (!FUELS[fuel]) fuel = ({ essence: 'sp95', diesel: 'gazole', electrique: 'elec' })[eng];
    if (FUELS[fuel].for !== eng || (c.active === 'f1' && fuel !== 'sp98')) return { error: '🚫 Ce bidon ne va pas avec ta voiture' };
    f.cans = Array.isArray(f.cans) ? f.cans.filter(k => FUELS[k]) : []; if (f.cans.length >= CAN_MAX) return { error: `🛢️ Ton coffre est plein (${CAN_MAX} bidons au maximum)` };
    const price = canPrice(fuel), F = FUELS[fuel]; if (coins && !coins.spend(uid, price, `🛢️ Station-service : ${fuel === 'elec' ? 'batterie d\'appoint' : 'bidon de ' + F.name}`)) return { error: `Il te faut ${price} pièces 💰` };
    f.cans.push(fuel); save(uid, c); return { ok: true, price, cans: f.cans, car: changed(uid), coins: coins ? coins.balance(uid) : null };
  }
  function useCan(uid) {
    const c = load(uid), f = c.cfg[c.active], eng = engineOf(c.active), tank = tankOf(c.active); f.cans = Array.isArray(f.cans) ? f.cans : [];
    const i = f.cans.findIndex(k => FUELS[k]?.for === eng && (c.active !== 'f1' || k === 'sp98')); if (i < 0) return { error: f.cans.length ? '🚫 Ces bidons ne vont pas dans cette voiture' : '🛢️ Tu n\'as pas de bidon dans le coffre (on en achète à la station-service)' };
    const cur = Number.isFinite(f.fuel) ? f.fuel : 100; if (cur > 97) return { error: 'Ton réservoir est déjà plein ⛽' };
    const k = f.cans.splice(i, 1)[0]; f.fuel = Math.min(100, cur + CAN_L / tank * 100); f.fuelType = k; save(uid, c);
    return { ok: true, fuel: f.fuel, used: k, name: FUELS[k].name, cans: f.cans, car: changed(uid) };
  }
  function tow(uid) { if (coins && !coins.spend(uid, TOW, '🚨 La dépanneuse')) return { error: `Il te faut ${TOW} pièces 💰 pour la dépanneuse` }; return { ok: true, price: TOW, coins: coins ? coins.balance(uid) : null }; }
  const pumpInfo = uid => { const c = load(uid), f = c.cfg[c.active]; return { model: c.active, engine: engineOf(c.active), tank: tankOf(c.active), fuel: Number.isFinite(f.fuel) ? f.fuel : 100, fuelType: f.fuelType || '', fuels: FUELS, cans: Array.isArray(f.cans) ? f.cans : [], canMax: CAN_MAX, canL: CAN_L, canPrices: Object.fromEntries(Object.keys(FUELS).map(k => [k, canPrice(k)])), tow: TOW }; };
  const info = uid => { const c = load(uid); return { car: active(uid), owned: c.owned, active: c.active, fuelPrice: FUEL_PRICE, models: MODELS, paint: PAINT, neon: NEON, rims: RIMS, finish: FINISH, tint: TINT, spoiler: SPOILER, lower: LOWER, price: PRICE }; };
  return {
    get: uid => active(uid),
    routes(app, auth) {
      const guest = (req, res) => { if (req.user.is_guest) { res.status(403).json({ error: 'Inscris-toi d\'abord' }); return true; } return false; };
      const CM = require('./public/js/citymap.js'), reply = (res, r) => res.status(r.error ? 400 : 200).json(r), shut = (res, req) => { if (CM.shopsOpen('', req?.user?.id)) return false; res.status(400).json({ error: CM.closedMsg() }); return true; };
      app.get('/api/garage', auth, (req, res) => res.json(info(req.user.id)));
      app.post('/api/garage', auth, (req, res) => { if (guest(req, res) || shut(res, req)) return; reply(res, set(req.user.id, String(req.body?.part || ''), req.body?.id)); });
      app.post('/api/garage/fuel', auth, (req, res) => reply(res, useFuel(req.user.id, req.body?.use)));
      app.post('/api/garage/can/buy', auth, (req, res) => { if (guest(req, res)) return; reply(res, buyCan(req.user.id, String(req.body?.fuel || ''))); });
      app.post('/api/garage/can/use', auth, (req, res) => reply(res, useCan(req.user.id)));
      app.post('/api/garage/tow', auth, (req, res) => { if (guest(req, res)) return; reply(res, tow(req.user.id)); });
      app.get('/api/garage/pump', auth, (req, res) => res.json(pumpInfo(req.user.id)));
      app.post('/api/garage/refuel', auth, (req, res) => { if (guest(req, res)) return; reply(res, refuel(req.user.id, String(req.body?.fuel || ''), req.body?.budget)); });
      app.post('/api/garage/buy', auth, (req, res) => { if (guest(req, res) || shut(res, req)) return; reply(res, buy(req.user.id, String(req.body?.model || ''))); });
      app.post('/api/garage/select', auth, (req, res) => { if (guest(req, res)) return; reply(res, select(req.user.id, String(req.body?.model || ''))); });
    },
  };
};
