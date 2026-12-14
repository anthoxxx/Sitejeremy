// The Paradise — 🔞 La vérification par e-mail (un code à 4 chiffres)
// Pour entrer dans un salon marqué 🔞 (-18), il faut : une adresse e-mail confirmée avec un code à 4 chiffres reçu par e-mail,
// et avoir certifié avoir 18 ans ou plus. Le code est valable 10 minutes, 5 essais au maximum ; on ne garde que son empreinte.
const crypto = require('crypto');
const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
module.exports = function setupEmailCode({ app, auth, db, getUser, sendMail, mailOn, cleanEmail, tooMany, refresh = () => {} }) {
  for (const [c, t] of [['email_verified', 'INTEGER NOT NULL DEFAULT 0'], ['adult_ok', 'INTEGER NOT NULL DEFAULT 0']]) try { if (!db.prepare('PRAGMA table_info(users)').all().some(x => x.name === c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} ${t}`); } catch (e) {}
  try { if (!db.prepare('PRAGMA table_info(rooms)').all().some(x => x.name === 'adult')) db.exec('ALTER TABLE rooms ADD COLUMN adult INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
  const codes = new Map(); // uid -> { hash, email, exp, tries, sentAt }
  const mask = e => { const [a, d] = String(e).split('@'); return a.slice(0, 2) + '•••@' + d; };
  app.post('/api/me/email/code', auth, async (req, res) => {
    const u = req.user; if (u.is_guest) return res.status(403).json({ error: 'Inscris-toi d\'abord' });
    const fake = process.env.MAIL_LOG === '1' && process.env.NODE_ENV !== 'production'; // (tests en local : le code s'affiche dans la console au lieu de partir)
    if (!mailOn() && !fake) return res.status(503).json({ error: '📧 L\'envoi d\'e-mails n\'est pas encore réglé sur le site : préviens l\'équipe' });
    let email = u.email || '';
    if (req.body?.email !== undefined && String(req.body.email).trim()) { const e = cleanEmail(req.body.email); if (!e) return res.status(400).json({ error: 'Adresse e-mail invalide (exemple : prenom@gmail.com)' }); email = e; }
    if (!email) return res.status(400).json({ error: '📧 Écris ton adresse e-mail' });
    const prev = codes.get(u.id); if (prev && Date.now() - prev.sentAt < 60000) return res.status(429).json({ error: `⏳ Attends ${Math.ceil((60000 - (Date.now() - prev.sentAt)) / 1000)} s avant de redemander un code` });
    if (tooMany('emailcode:' + u.id, 6, 3600000)) return res.status(429).json({ error: 'Trop de codes demandés : réessaie dans une heure' });
    const code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
    if (fake) console.log(`📧 [MAIL_LOG] code pour ${u.username} : ${code}`);
    else try {
      await sendMail(email, `🔐 Ton code : ${code} — The Paradise`,
        `<div style="font-family:system-ui,sans-serif;text-align:center;padding:20px"><h2>🔐 Ton code de vérification</h2><p>Bonjour ${String(u.username).replace(/[<>&"]/g, '')}, voici ton code pour vérifier ton adresse e-mail sur The Paradise :</p><div style="font-size:40px;font-weight:900;letter-spacing:12px;margin:18px 0">${code}</div><p style="color:#777">Il est valable 10 minutes. Si ce n'est pas toi qui l'as demandé, ignore cet e-mail.</p></div>`,
        `Ton code de vérification The Paradise : ${code}\nIl est valable 10 minutes. Si ce n'est pas toi qui l'as demandé, ignore cet e-mail.`);
    } catch (e) { return res.status(502).json({ error: '😕 L\'e-mail n\'a pas pu partir : vérifie ton adresse, ou réessaie plus tard. Si ça continue, écris-nous à theparadise.js@gmail.com' }); }
    codes.set(u.id, { hash: sha(u.id + ':' + code), email, exp: Date.now() + 600000, tries: 0, sentAt: Date.now() });
    res.json({ ok: true, to: mask(email) });
  });
  app.post('/api/me/email/verify', auth, (req, res) => {
    const u = req.user, c = codes.get(u.id), code = String(req.body?.code || '').replace(/\D/g, '');
    if (!c || c.exp < Date.now()) return res.status(400).json({ error: '⌛ Le code a expiré : demande-en un nouveau' });
    if (c.tries >= 5) { codes.delete(u.id); return res.status(400).json({ error: 'Trop d\'essais : demande un nouveau code' }); }
    if (code.length !== 4 || sha(u.id + ':' + code) !== c.hash) { c.tries++; return res.status(400).json({ error: `❌ Mauvais code (encore ${5 - c.tries} essai${5 - c.tries > 1 ? 's' : ''})` }); }
    if (!req.body?.adult) return res.status(400).json({ error: '🔞 Coche « J\'ai 18 ans ou plus » pour continuer' });
    codes.delete(u.id);
    db.prepare('UPDATE users SET email=?, email_verified=1, adult_ok=1 WHERE id=?').run(c.email, u.id);
    try { refresh(u.id); } catch (e) {}
    res.json({ ok: true, emailVerified: true, adultOk: true });
  });
  const adultOk = u => !!(u && u.email_verified && u.adult_ok);
  return { adultOk };
};
