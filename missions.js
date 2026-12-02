// The Paradise — 💼 Les missions de la Ville (côté serveur)
// Taxi, chauffeur VTC, livreur de repas, facteur, fleuriste, pharmacie, réparer une clôture, nettoyer la plage, promener un chien…
// Le serveur choisit les adresses, vérifie qu'on y est vraiment allé (sans téléportation : il faut le temps de faire le trajet),
// et paie à la fin (avec un plafond par jour pour éviter la triche).
module.exports = function setupMissions({ app, auth, coins }) {
  const CM = require('./public/js/citymap.js');
  const B = CM.build(), SW = CM.SW;
  const SHOP = ['Boulangerie', 'Pizzeria', 'Pharmacie', 'Hôtel', 'Banque', 'Fleuriste', 'Sushi', 'Coiffeur', 'Burger', 'Glacier', 'Boutique', 'Salle de sport', 'Bar', 'Hôpital', 'Poste', 'Librairie', 'Supermarché', 'Bijouterie', 'Distributeur'];
  const ICON = ['🥖', '🍕', '💊', '🏨', '🏦', '💐', '🍣', '💇', '🍔', '🍦', '👗', '🏋️', '🍸', '🏥', '📮', '📚', '🛒', '💍', '🥤'];
  const now = () => Date.now(), hyp = Math.hypot, rnd = Math.random, pick = a => a[Math.floor(rnd() * a.length)];
  const DAY_CAP = 2500, VMAX = 1000; // pièces par jour au maximum · vitesse maximale crédible (unités/seconde)
  const TYPES = {
    taxi: { name: '🚕 Taxi Paradise', desc: 'Prends un client sur le trottoir et dépose-le à destination. Il paie plus si tu es rapide.', car: true, base: 25 },
    vtc: { name: '🚘 Chauffeur VTC', desc: 'Des clients exigeants, des longues courses, un pourboire et une note sur 5 étoiles.', car: true, base: 40 },
    eats: { name: '🍔 Livreur Paradise Eats', desc: 'Récupère la commande au restaurant et livre-la chaude chez le client.', base: 25 },
    colis: { name: '📦 Facteur', desc: 'Prends 3 colis à la Poste et distribue-les dans les maisons de la Ville.', base: 45 },
    fleurs: { name: '💐 Livreur de fleurs', desc: 'Un bouquet à livrer de la part d\'un admirateur secret…', base: 25 },
    pharma: { name: '💊 Urgence pharmacie', desc: 'Des médicaments à apporter très vite à un malade.', base: 30 },
    cloture: { name: '🔨 Réparer une clôture', desc: 'Va chez un habitant et répare sa clôture cassée, planche par planche.', base: 30 },
    plage: { name: '🧹 Nettoyer la plage', desc: 'Ramasse les déchets laissés sur le sable par les touristes.', base: 35 },
    chien: { name: '🐕 Promener un chien', desc: 'Va chercher le chien chez sa maîtresse, emmène-le au parc et ramène-le.', base: 30 },
  };
  // les adresses
  const roads = CM.ROADS.filter(r => r.kind !== 'hwy' && r.kind !== 'ring' && r.len > 600);
  const addr = (x, y) => { const n = CM.roadNear(x, y); return n?.r?.name ? `${1 + Math.floor(rnd() * 98)} ${n.r.name}` : 'en Ville'; };
  function sidewalk(from, max = 2600) { for (let k = 0; k < 200; k++) { const r = pick(roads), s = 200 + rnd() * (r.len - 400), p = CM.at(r, s), sd = rnd() < .5 ? 1 : -1, o = r.w / 2 + SW / 2, x = p.x + p.nx * sd * o, y = p.y + p.ny * sd * o; if (CM.walk(x, y) && (!from || k > 160 || (hyp(x - from.x, y - from.y) < max && hyp(x - from.x, y - from.y) > 500)) && !CM.JUNCTIONS.some(J => hyp(J.x - x, J.y - y) < J.r + 80)) return { x, y }; } return { x: CM.PLAZA.x, y: CM.PLAZA.y + 400 }; }
  const houses = B.buildings.filter(b => b.type === 'house' || b.type === 'villa');
  const door = b => { const fx = Math.sin(b.ang), fy = -Math.cos(b.ang); return { x: b.x + fx * (b.d / 2 + 45), y: b.y + fy * (b.d / 2 + 45) }; };
  const house = (from, min = 900, max = 6000) => { const L = houses.filter(b => { const d = hyp(b.x - from.x, b.y - from.y); return d > min && d < max; }); const b = pick(L.length ? L : houses), p = door(b); return { ...p, label: `la maison au ${addr(p.x, p.y)}` }; };
  const shopOf = (ks, from) => { const L = B.shops.filter(s => ks.includes(s.k)).sort((a, b) => hyp(a.x - from.x, a.y - from.y) - hyp(b.x - from.x, b.y - from.y)); const s = L[Math.floor(rnd() * Math.min(3, L.length))]; return s ? { x: s.x, y: s.y, label: `${ICON[s.k]} ${SHOP[s.k]}`, shop: SHOP[s.k] } : null; };
  const dests = () => { const L = []; for (const s of B.shops) if (s.k !== 18) L.push({ x: s.x, y: s.y, label: `${ICON[s.k]} ${SHOP[s.k]} (${addr(s.x, s.y)})` }); for (const P of CM.PLACES) if (P.b && PLACE_NAMES[P.key]) L.push({ x: P.x, y: P.y, label: placeName(P.key) }); return L; };
  const PLACE_NAMES = { complex: '🏬 le Paradise Complex', cinema: '🎬 le cinéma', station: '⛽ la station-service', garage: '🔧 le Garage Paradise', dealer: '🚗 la Concession', hyper: '🛒 l\'Hypermarché', mall: '🛍️ le Centre commercial', carwash: '🫧 le lavage auto' };
  const placeName = k => PLACE_NAMES[k] || '📍 ' + k;
  const beach = (from) => { const L = []; const x0 = Math.max(1500, Math.min(CM.W - 3500, from.x - 1500 + rnd() * 3000)); for (let i = 0; i < 6; i++) { const x = x0 + i * 330 + rnd() * 120, y = CM.coastY(x) - 200 - rnd() * 420; if (!CM.inWater(x, y)) L.push({ x, y, label: 'un déchet sur la plage', act: 'collect' }); } return L; };
  function plan(type, from) {
    const D = dests();
    if (type === 'taxi' || type === 'vtc') { const p = sidewalk(from), far = type === 'vtc' ? 5000 : 1800, L = D.filter(d => { const k = hyp(d.x - p.x, d.y - p.y); return k > far && k < far * 3; }), d = pick(L.length ? L : D);
      return [{ ...p, label: 'ton client, sur le trottoir', act: 'pickup', npc: true }, { ...d, act: 'drop' }]; }
    if (type === 'eats') { const r = shopOf([1, 6, 8, 0, 9], from); return [{ ...r, label: r.label + ' : la commande', act: 'pickup' }, { ...house(r), act: 'drop' }]; }
    if (type === 'colis') { const po = shopOf([14], from); const a = house(po, 700, 4000), b = house(a, 700, 4000), c = house(b, 700, 4000); return [{ ...po, label: '📮 la Poste : les 3 colis', act: 'pickup' }, { ...a, act: 'drop' }, { ...b, act: 'drop' }, { ...c, act: 'drop' }]; }
    if (type === 'fleurs') { const f = shopOf([5], from); return [{ ...f, label: '💐 le Fleuriste : le bouquet', act: 'pickup' }, { ...house(f), act: 'drop' }]; }
    if (type === 'pharma') { const f = shopOf([2], from); return [{ ...f, label: '💊 la Pharmacie : les médicaments', act: 'pickup' }, { ...house(f, 600, 3500), act: 'drop' }]; }
    if (type === 'cloture') { const h = house(from, 400, 4000); return [{ ...h, act: 'fix' }]; }
    if (type === 'plage') return beach(from);
    if (type === 'chien') { const h = house(from, 400, 3500), L = CM.LAKE, park = { x: L.x + L.rx + 260, y: L.y, label: '🌳 le parc du lac', act: 'walk' }; return [{ ...h, label: h.label + ' : le chien', act: 'pickup' }, park, { ...h, label: 'retour chez sa maîtresse', act: 'drop' }]; }
    return [];
  }
  const active = new Map(), day = new Map(); // uid → mission en cours · uid → { d, got, done }
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const dayOf = uid => { const d = day.get(uid); if (!d || d.d !== today()) { const n = { d: today(), got: 0, done: 0 }; day.set(uid, n); return n; } return d; };
  const out = m => m && { id: m.id, type: m.type, name: TYPES[m.type].name, steps: m.steps.map(({ x, y, label, act, npc }) => ({ x: Math.round(x), y: Math.round(y), label, act, npc: !!npc })), i: m.i, limit: m.limit, startedAt: m.t0 };
  app.get('/api/missions', auth, (req, res) => { const d = dayOf(req.user.id); res.json({ types: Object.entries(TYPES).map(([id, t]) => ({ id, ...t })), today: { got: d.got, done: d.done, cap: DAY_CAP }, active: out(active.get(req.user.id)) }); });
  app.post('/api/missions/start', auth, (req, res) => {
    if (req.user.is_guest) return res.status(403).json({ error: 'Inscris-toi pour faire des missions 💼' });
    const type = String(req.body?.type || ''); if (!TYPES[type]) return res.status(400).json({ error: 'Mission inconnue' });
    const x = Number(req.body?.x), y = Number(req.body?.y); if (!Number.isFinite(x) || !Number.isFinite(y)) return res.status(400).json({ error: 'Position inconnue' });
    const steps = plan(type, { x, y }); if (!steps.length || steps.some(s => !s || !Number.isFinite(s.x))) return res.status(500).json({ error: 'Pas de mission disponible pour le moment, réessaie' });
    let dist = 0, p = { x, y }; for (const s of steps) { dist += hyp(s.x - p.x, s.y - p.y); p = s; }
    const m = { id: now().toString(36), type, steps, i: 0, t0: now(), last: { x, y, t: now() }, dist, limit: Math.round(dist * 1.6 / (TYPES[type].car ? 520 : 125) + 30 + steps.filter(s => s.act === 'fix').length * 45) };
    active.set(req.user.id, m); res.json({ mission: out(m) });
  });
  app.post('/api/missions/step', auth, (req, res) => {
    const m = active.get(req.user.id); if (!m) return res.status(400).json({ error: 'Aucune mission en cours' });
    const s = m.steps[m.i], x = Number(req.body?.x), y = Number(req.body?.y);
    if (!Number.isFinite(x) || hyp(x - s.x, y - s.y) > 260) return res.status(400).json({ error: 'Tu n\'es pas encore arrivé 📍' });
    const need = hyp(s.x - m.last.x, s.y - m.last.y) / VMAX * 1000 - 1000; if (now() - m.last.t < need) return res.status(400).json({ error: '😮 Trop rapide pour être vrai…' });
    if (s.act === 'fix' && !(Number(req.body?.score) >= 3)) return res.status(400).json({ error: '🔨 La clôture n\'est pas encore réparée' });
    m.last = { x: s.x, y: s.y, t: now() }; m.i++;
    if (m.i < m.steps.length) return res.json({ ok: true, mission: out(m) });
    // 🏁 fini : la paie (plus si on a été rapide), dans la limite du jour
    active.delete(req.user.id);
    const T = TYPES[m.type], secs = (now() - m.t0) / 1000, fast = secs <= m.limit, d = dayOf(req.user.id);
    let pay = Math.round((T.base + Math.min(60, m.dist / 160)) * (fast ? 1 : .6)), tip = fast && (m.type === 'vtc' || m.type === 'taxi' || m.type === 'eats') ? Math.round(5 + rnd() * 10) : 0;
    const stars = m.type === 'vtc' ? (secs <= m.limit * .75 ? 5 : fast ? 4 : secs <= m.limit * 1.5 ? 3 : 2) : 0;
    pay = Math.max(0, Math.min(pay + tip, DAY_CAP - d.got));
    const got = pay ? coins.earn(req.user.id, pay, `💼 Mission : ${T.name}`) : 0; d.got += got; d.done++;
    res.json({ ok: true, done: true, pay: got, tip, stars, fast, secs: Math.round(secs), limit: m.limit, capped: d.got >= DAY_CAP, today: { got: d.got, done: d.done, cap: DAY_CAP } });
  });
  app.post('/api/missions/cancel', auth, (req, res) => { active.delete(req.user.id); res.json({ ok: true }); });
};
