// The Paradise — panneau d'administration
const { el, api } = LC;
const page = document.getElementById('page');
let me = null;
const isAdmin = () => LC.isAdminRole(me);
const isSuper = () => me && me.role === 'superadmin';

function toast(text) {
  const t = el('div', { class: 'toast', onclick: () => t.remove() }, text);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), 4000);
}
async function run(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast('✅ ' + okMsg); return r; } catch (e) { toast('❌ ' + e.message); throw e; }
}
const header = (title, sub) => [el('h1', {}, title), el('p', { class: 'subtitle' }, sub)];
const roleLabel = LC.roleLabel;

// ---------- Navigation ----------
const pages = { dashboard, users, sanctions, reports, photos, passwords, applications, messages, rooms, radios, fetes, settings, site, emails, backups, logs };
function go() {
  let name = location.hash.slice(1) || 'dashboard';
  if (!pages[name] || (!isAdmin() && ['rooms', 'radios', 'fetes', 'settings', 'applications', 'passwords'].includes(name)) || (!isSuper() && ['site', 'backups', 'emails'].includes(name))) name = 'dashboard';
  document.querySelectorAll('#nav [data-page]').forEach(x => x.classList.toggle('active', x.dataset.page === name));
  page.replaceChildren(el('p', { class: 'empty' }, 'Chargement…'));
  pages[name]().catch(e => page.replaceChildren(el('p', { class: 'empty' }, e.message)));
}
document.querySelectorAll('#nav [data-page]').forEach(x => x.onclick = () => { location.hash = x.dataset.page; });
window.addEventListener('hashchange', go);

// ---------- Diagnostic : ce que le site voit vraiment sur le serveur (admins) ----------
function diagPanel(d) {
  const t = d.turn;
  const row = (ok, label, detail) => el('div', { class: 'diag-row' }, el('span', { class: 'diag-ico' }, ok === true ? '✅' : ok === false ? '❌' : '⏳'), el('div', {}, el('b', {}, label), detail ? el('div', { class: 'help' }, detail) : null));
  const persistent = /^\/var\/|^\/data|^\/mnt\//.test(d.dataDir);
  const turnOk = t.configured && t.ok !== false;
  const rows = [
    row(d.adminPassword, 'Mot de passe de l\'espace admin (ADMIN_PASSWORD)', d.adminPassword ? 'Bien reçu.' : 'Pas reçu : la connexion « admin » est désactivée.'),
    row(persistent, 'Dossier des données (DATA_DIR)', persistent ? `${d.dataDir} : les données sont gardées.` : `${d.dataDir} : ⚠️ dossier du site, les données peuvent s'effacer à chaque mise à jour. Règle DATA_DIR = /var/data avec un disque.`),
    d.mail ? row(d.mail.emailjs || ((d.mail.brevo || d.mail.resend) && d.mail.from), 'Envoi d\'e-mails (mot de passe oublié)', d.mail.emailjs ? 'Bien reçu (EmailJS).' : (d.mail.brevo || d.mail.resend) && d.mail.from ? `Bien reçu (${d.mail.brevo ? 'Brevo' : 'Resend'}).` : 'Pas réglé : ajoute EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, EMAILJS_PUBLIC_KEY et EMAILJS_PRIVATE_KEY dans Environment. En attendant, les demandes « mot de passe oublié » arrivent dans 🔑 Mots de passe.') : null,
    row(t.cfKeyId, 'Relais vocal : CF_TURN_KEY_ID', t.cfKeyId ? 'Bien reçu.' : 'Pas reçu : vérifie le nom exact dans Environment.'),
    row(t.cfToken, 'Relais vocal : CF_TURN_API_TOKEN', t.cfToken ? 'Bien reçu.' : 'Pas reçu : vérifie le nom exact dans Environment.'),
    t.configured ? row(t.ok, 'Test du relais auprès de ' + (t.provider || 'Cloudflare'), t.ok === true ? 'Cloudflare accepte les codes : le vocal et la caméra passent partout.' : t.ok === false ? t.error : 'Pas encore testé (ça se fait au démarrage et au premier vocal).') : null,
    d.oddNames.length ? row(false, 'Noms de réglages mal écrits', 'Corrige-les dans Environment : ' + d.oddNames.join(', ')) : null,
  ];
  return el('details', { class: 'panel diag' + (turnOk && persistent && d.adminPassword ? '' : ' turn-warn'), open: !(turnOk && persistent && d.adminPassword) },
    el('summary', {}, turnOk && persistent && d.adminPassword ? '🔧 Diagnostic du serveur : tout est bon ✅' : '🔧 Diagnostic du serveur : quelque chose est à régler', el('small', { class: 'help' }, ` · version ${d.version}`)),
    ...rows.filter(Boolean));
}

// ---------- Tableau de bord ----------
async function dashboard() {
  const s = await api('/api/admin/stats');
  updateReportBadge(s.openReports);
  const kpi = (label, value) => el('div', { class: 'kpi' }, el('span', {}, label), el('b', {}, value));
  const max = Math.max(1, ...s.rooms.map(r => r.count));
  const text = el('input', { class: 'input', maxlength: 300, placeholder: 'Message à envoyer à tous les connectés…' });
  page.replaceChildren(
    ...header('Tableau de bord', `Bonjour ${s.me.username} 👋 Voici l'activité de The Paradise.`),
    s.diag ? diagPanel(s.diag) : s.turn ? '' : el('div', { class: 'panel turn-warn' }, el('b', {}, '⚠️ Vocal et appels : aucun serveur relais (TURN)'),
      el('p', { class: 'help', style: 'margin:6px 0 0' }, 'Un administrateur peut régler un relais gratuit (Cloudflare) dans les réglages de l\'hébergeur.')),
    el('div', { class: 'kpis' },
      kpi('🟢 En ligne', s.online), kpi('👤 Membres', s.members), kpi('🎭 Invités', s.guests),
      kpi('✨ Nouveaux (24 h)', s.newToday), kpi('💬 Messages (24 h)', s.messagesToday), kpi('💌 Privés (24 h)', s.pmToday),
      kpi('⚠️ Signalements', s.openReports), kpi('⛔ Bannis', s.banned)),
    el('div', { class: 'panel' }, el('h2', {}, '📢 Annonce instantanée'),
      el('div', { class: 'toolbar' }, text,
        el('button', { class: 'btn btn-primary', onclick: async () => { await run(() => api('/api/admin/broadcast', { method: 'POST', body: { text: text.value } }), 'Annonce envoyée'); text.value = ''; } }, 'Envoyer à tous'))),
    el('div', { class: 'panel' }, el('h2', {}, '🏠 Fréquentation des salons'),
      ...s.rooms.map(r => el('div', { style: 'margin-bottom:12px' },
        el('div', { style: 'display:flex;justify-content:space-between;margin-bottom:5px;font-size:.9rem' }, el('span', {}, `${r.icon} ${r.name}`), el('b', {}, r.count)),
        el('div', { class: 'bar' }, el('i', { style: `width:${(r.count / max) * 100}%` }))))));
}
function updateReportBadge(n) {
  const b = document.getElementById('navReports');
  b.textContent = n; b.classList.toggle('hidden', !n);
}

// ---------- Utilisateurs ----------
const usersState = { q: '', filter: 'all', page: 0 };
async function users() {
  const search = el('input', { class: 'input', placeholder: 'Rechercher un pseudo…', value: usersState.q });
  const filter = el('select', { class: 'input', style: 'max-width:190px' },
    ...[['all', 'Tous'], ['online', 'En ligne'], ['members', 'Membres'], ['guests', 'Invités'], ['staff', 'Équipe'], ['unverified', '🛂 À vérifier'], ['banned', 'Bannis'], ['badname', '🚫 Pseudo interdit']]
      .map(([v, l]) => el('option', { value: v, selected: usersState.filter === v }, l)));
  const tableBox = el('div', { class: 'table-wrap' });
  const pager = el('div', { class: 'pager' });
  page.replaceChildren(...header('Utilisateurs', 'Gère les comptes, les rôles et les sanctions.'),
    el('div', { class: 'panel' }, el('div', { class: 'toolbar' }, search, filter), tableBox, pager));

  let timer;
  search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { usersState.q = search.value; usersState.page = 0; load(); }, 250); };
  filter.onchange = () => { usersState.filter = filter.value; usersState.page = 0; load(); };

  async function load() {
    const d = await api(`/api/admin/users?q=${encodeURIComponent(usersState.q)}&filter=${usersState.filter}&page=${usersState.page}`);
    if (!d.users.length) { tableBox.replaceChildren(el('p', { class: 'empty' }, 'Aucun utilisateur trouvé')); pager.replaceChildren(); return; }
    tableBox.replaceChildren(el('table', {},
      el('thead', {}, el('tr', {}, ...['Utilisateur', 'Profil', 'Rôle', 'Statut', 'Inscrit le', 'Actions'].map(h => el('th', {}, h)))),
      el('tbody', {}, ...d.users.map(userRow))));
    const pages = Math.ceil(d.total / 25);
    pager.replaceChildren(
      el('button', { class: 'btn btn-sm', disabled: usersState.page === 0, onclick: () => { usersState.page--; load(); } }, '←'),
      `Page ${d.page + 1} / ${pages} · ${d.total} utilisateur(s)`,
      el('button', { class: 'btn btn-sm', disabled: usersState.page + 1 >= pages, onclick: () => { usersState.page++; load(); } }, '→'));
  }

  function userRow(u) {
    const self = u.id === me.id;
    const canAct = !self && (isSuper() || LC.rank(me) > LC.rank(u));
    const muted = u.mutedUntil && u.mutedUntil > Date.now();
    const status = u.banned ? el('span', { class: 'status-ban', title: u.banReason }, ({ kick: '👢 Expulsé', exclusion: '🚪 Exclu', ban: '⛔ Banni' }[u.banKind] || '⛔ Banni') + (u.banUntil ? ' jusqu\'au ' + LC.date(u.banUntil) : ''))
      : u.online ? el('span', { class: 'status-on' }, '🟢 En ligne') : el('span', { style: 'color:var(--muted)' }, 'Hors ligne');
    // Le super-admin peut donner tous les rôles ; un admin seulement membre / modérateur
    const assignable = isSuper() ? LC.ROLES : LC.ROLES.filter(r => LC.ROLES.indexOf(r) < LC.rank(me));
    // Les modérateurs ont 3 niveaux : « moderator:1 », « moderator:2 », « moderator:3 »
    const opts = assignable.flatMap(r => (r === 'moderator' ? [1, 2, 3].map(l => ['moderator:' + l, LC.MOD_LEVELS[l].label]) : [[r, roleLabel(r)]]));
    const cur = u.role === 'moderator' ? 'moderator:' + (u.modLevel || 1) : u.role;
    const role = isAdmin() && canAct && !u.isGuest
      ? el('select', { class: 'input', style: 'padding:6px 8px;width:auto;border-left:4px solid ' + (LC.roleColor(u) || 'var(--line)'), onchange: async e => {
        if (e.target.value === 'superadmin' && !confirm(`Donner le rôle SUPER-ADMIN à ${u.username} ? Il pourra tout modifier sur le site, y compris toi.`)) { e.target.value = cur; return; }
        const [r, l] = e.target.value.split(':');
        await run(() => api('/api/admin/users/' + u.id, { method: 'PATCH', body: { role: r, modLevel: l ? parseInt(l, 10) : undefined } }), 'Rôle modifié (notifié)').catch(() => {}); load();
      } }, ...opts.map(([v, l]) => el('option', { value: v, selected: v === cur }, l)))
      : el('span', { style: 'color:' + (LC.roleColor(u) || 'inherit') }, u.isGuest ? 'Invité' : LC.roleName(u));
    return el('tr', {},
      el('td', {}, el('div', { style: 'display:flex;gap:10px;align-items:center' }, LC.avatar(u), el('div', {}, el('b', {}, u.username), ' ', LC.badge(u),
        el('div', { style: 'color:var(--muted);font-size:.78rem' }, 'Vu : ' + LC.date(u.lastSeen)),
        u.linkedAccounts ? el('div', { style: 'color:var(--gold);font-size:.78rem', title: 'Comptes créés depuis le même appareil ou la même connexion' }, `🔗 ${u.linkedAccounts} autre(s) compte(s) lié(s)`) : null))),
      el('td', {}, `${LC.heartOf(u)} ${u.age || '?'} ans${u.city ? ' · ' + u.city : ''}`),
      el('td', {}, role),
      el('td', {}, status, !u.verified && u.role === 'user' ? el('div', { style: 'font-size:.78rem;color:' + (u.refused ? 'var(--red)' : '#4fb3ff') }, u.refused ? '❌ refusé' : `🛂 à vérifier · 🎙️ ${u.voiceOk ? '✅' : '⏳'} 📷 ${u.camOk ? '✅' : '⏳'}`) : null, muted ? el('div', { style: 'font-size:.78rem;color:var(--gold)' }, '🔇 muet') : null),
      el('td', {}, LC.date(u.createdAt)),
      el('td', {},
        el('button', { class: 'btn btn-sm', onclick: () => showHistory(u) }, '📄'),
        isSuper() && !u.isGuest ? el('button', { class: 'btn btn-sm' + (u.perks ? ' btn-ok' : ''), title: u.perks ? 'Retirer les privilèges 👑 (pseudo libre, couleur noire)' : 'Donner les privilèges 👑 : changer de pseudo comme il veut et la couleur noire', onclick: async () => { await run(() => api(`/api/admin/users/${u.id}/perks`, { method: 'POST', body: { on: !u.perks } }), u.perks ? 'Privilèges retirés' : '👑 Privilèges donnés'); load(); } }, '👑') : null,
        isSuper() && (u.role === 'admin' || u.role === 'superadmin') ? el('button', { class: 'btn btn-sm' + (u.grey ? ' btn-ok' : ''), title: u.grey ? 'Retirer le cœur gris 🩶' : 'Donner le cœur gris 🩶 (à côté du cœur rouge)', onclick: async () => { await run(() => api(`/api/admin/users/${u.id}/grey`, { method: 'POST', body: { on: !u.grey } }), u.grey ? 'Cœur gris retiré' : '🩶 Cœur gris ajouté'); load(); } }, '🩶') : null,
        u.role === 'user' && !(u.voiceOk && u.camOk) ? ['voice', 'cam'].map(k => {
          const on = k === 'voice' ? u.voiceOk : u.camOk;
          return el('button', { class: 'btn btn-sm ' + (on ? 'btn-ok' : 'btn-primary'), title: (k === 'voice' ? 'Voix' : 'Caméra') + (on ? ' validée (retirer)' : ' : valider'), onclick: async () => { await run(() => api('/api/customs/verify/' + u.id, { method: 'POST', body: { [k]: !on } }), `${k === 'voice' ? '🎙️ Voix' : '📷 Caméra'} ${on ? 'retirée' : 'validée'}`); load(); } }, (k === 'voice' ? '🎙️' : '📷') + (on ? ' ✓' : ''));
        }) : null,
        isSuper() && !u.verified && u.role === 'user' && !u.refused ? el('button', { class: 'btn btn-sm btn-danger', title: 'Refuser : aucun rôle, pas d\'accès', onclick: async () => { if (!confirm(`Refuser ${u.username} ?`)) return; await run(() => api('/api/customs/verify/' + u.id, { method: 'POST', body: { refuse: true } }), `${u.username} est refusé`); load(); } }, '❌ Refuser') : null,
        canAct ? [
          el('button', { class: 'btn btn-sm btn-danger', title: 'Sanctionner (avertir, muet, expulser, bannir)', onclick: () => LC.sanctionModal(u, { toast, onDone: load }) }, '🛡️ Sanctionner'),
          muted ? el('button', { class: 'btn btn-sm', title: 'Rendre la parole', onclick: async () => { await run(() => api(`/api/admin/users/${u.id}/mute`, { method: 'POST', body: { minutes: 0 } }), 'Parole rendue (notifié)'); load(); } }, '🔊') : null,
          u.banned ? el('button', { class: 'btn btn-sm', onclick: async () => { await run(() => api('/api/admin/users/' + u.id, { method: 'PATCH', body: { banned: false } }), 'Débanni (notifié)'); load(); } }, '✅ Débannir') : null,
          el('button', { class: 'btn btn-sm', title: 'Réinitialiser le profil (photo, bannière, bio…)', onclick: async () => { if (confirm(`Effacer la photo, la bannière, la bio et les infos de profil de ${u.username} ?`)) { await run(() => api(`/api/admin/users/${u.id}/reset-profile`, { method: 'POST' }), 'Profil réinitialisé'); load(); } } }, '🧹'),
          isAdmin() && !u.isGuest ? el('button', { class: 'btn btn-sm', title: 'Mot de passe oublié : créer un lien pour choisir un nouveau mot de passe', onclick: async () => {
            if (!confirm(`Créer un lien de nouveau mot de passe pour ${u.username} ?\n\nVérifie bien que c'est la vraie personne : le lien permet de changer le mot de passe de ce compte.`)) return;
            const x = await run(() => api(`/api/admin/users/${u.id}/pwlink`, { method: 'POST' })); x.link = location.origin + '/?reset=' + x.token;
            try { await navigator.clipboard.writeText(x.link); } catch (e) {}
            prompt(`🔑 Lien pour ${x.username} (déjà copié) : envoie-le en privé. Il marche une seule fois, pendant 24 heures.`, x.link);
          } }, '🔑') : null,
          isAdmin() ? el('button', { class: 'btn btn-sm btn-danger', title: 'Supprimer le compte', onclick: async () => { if (confirm(`Supprimer définitivement ${u.username} et tous ses messages ?`)) { await run(() => api('/api/admin/users/' + u.id, { method: 'DELETE' }), 'Compte supprimé'); load(); } } }, '🗑') : null,
        ] : null));
  }
  await load();
}

async function showHistory(u) {
  const { messages } = await run(() => api(`/api/admin/users/${u.id}/messages`));
  const back = el('div', { class: 'modal-back', onclick: e => { if (e.target === back) back.remove(); } },
    el('div', { class: 'card modal', style: 'max-width:600px' },
      el('h3', {}, 'Derniers messages de ' + u.username),
      messages.length ? el('div', {}, ...messages.map(m => el('div', { style: 'padding:8px 0;border-bottom:1px solid var(--line)' },
        el('div', { style: 'font-size:.78rem;color:var(--muted)' }, `${m.room} · ${LC.date(m.createdAt)}`), el('div', {}, m.content))))
        : el('p', { class: 'empty' }, 'Aucun message public'),
      el('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:14px', onclick: () => back.remove() }, 'Fermer')));
  document.body.append(back);
}

// ---------- Photos de profil à vérifier ----------
async function photos() {
  const d = await api('/api/admin/photos');
  setPhotoBadge(d.photos.length + (d.gallery || []).length);
  const decide = async (p, approve) => {
    let reason = '';
    if (!approve) { reason = prompt(`Refuser la photo de ${p.username} ? Raison (facultatif) :`, ''); if (reason === null) return; }
    await run(() => api('/api/admin/photos/' + p.id, { method: 'POST', body: { approve, reason } }), approve ? `Photo de ${p.username} vérifiée ✓` : `Photo de ${p.username} refusée`);
    photos();
  };
  page.replaceChildren(...header('📸 Photos à vérifier', 'Chaque nouvelle photo de profil attend ta vérification avant d\'être visible. Une fois acceptée, la personne a le badge V.'),
    d.photos.length ? el('div', { class: 'photo-grid' }, ...d.photos.map(p => el('div', { class: 'panel photo-card' },
      el('div', { class: 'photo-compare' },
        el('div', {}, el('small', { class: 'help' }, 'Actuelle'), p.current ? el('img', { src: p.current, alt: '' }) : el('div', { class: 'photo-none' }, 'Aucune')),
        el('div', {}, el('small', { class: 'help' }, 'Nouvelle'), el('img', { class: 'photo-new', src: p.pending, alt: '', onclick: () => window.open(p.pending, '_blank') }))),
      el('b', { style: 'color:' + (p.color || 'inherit') }, p.username), p.isGuest ? el('span', { class: 'badge guest' }, 'Invité') : null,
      el('div', { class: 'actions', style: 'margin-top:10px' },
        el('button', { class: 'btn btn-sm btn-primary', onclick: () => decide(p, true) }, '✓ Accepter'),
        el('button', { class: 'btn btn-sm btn-danger', onclick: () => decide(p, false) }, '✕ Refuser')))))
      : el('div', { class: 'panel' }, el('p', { class: 'empty' }, '✅ Aucune photo de profil à vérifier pour le moment.')),
    // 🖼️ les photos ajoutées aux galeries des profils
    el('h3', { style: 'margin:22px 0 8px' }, `🖼️ Photos de galerie à vérifier (${(d.gallery || []).length})`),
    (d.gallery || []).length ? el('div', { class: 'photo-grid' }, ...d.gallery.map(g => el('div', { class: 'panel photo-card' },
      el('img', { class: 'photo-new', src: g.url, alt: '', onclick: () => window.open(g.url, '_blank'), style: 'width:100%;max-height:220px;object-fit:cover;border-radius:12px' }),
      el('b', { style: 'color:' + (g.color || 'inherit') }, g.username),
      el('div', { class: 'actions', style: 'margin-top:10px' },
        el('button', { class: 'btn btn-sm btn-primary', onclick: async () => { await run(() => api('/api/admin/gallery/' + g.id, { method: 'POST', body: { approve: true } }), `Photo de ${g.username} vérifiée ✓`); photos(); } }, '✓ Accepter'),
        el('button', { class: 'btn btn-sm btn-danger', onclick: async () => { const reason = prompt(`Refuser la photo de ${g.username} ? Raison (facultatif) :`, ''); if (reason === null) return; await run(() => api('/api/admin/gallery/' + g.id, { method: 'POST', body: { approve: false, reason } }), `Photo de ${g.username} refusée`); photos(); } }, '✕ Refuser')))))
      : el('div', { class: 'panel' }, el('p', { class: 'empty' }, '✅ Aucune photo de galerie à vérifier.')));
}
// ---------- 🔑 Mots de passe oubliés (admins) ----------
function setPwBadge(n) { const b = document.getElementById('navPw'); if (b) { b.textContent = n; b.classList.toggle('hidden', !n); } }
const pwLinks = new Map();
async function passwords() {
  const d = await api('/api/admin/pwreq');
  const open = d.list.filter(r => r.status === 'open'); setPwBadge(open.length);
  const when = t => new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  const card = r => el('div', { class: 'panel pw-card' + (r.status === 'open' ? '' : ' done') },
    el('div', { class: 'pw-head' }, LC.avatar(r.user), el('div', {}, el('b', { style: 'color:' + (r.user.color || 'inherit') }, r.user.username), el('div', { class: 'help' }, `Demandé le ${when(r.createdAt)} · ${r.user.email ? '📧 a une adresse e-mail' : 'pas d\'adresse e-mail'}${r.user.google ? ' · 🔵 compte Google' : ''}`))),
    r.contact ? el('p', { class: 'pw-contact' }, '📞 Pour la recontacter : ', el('b', {}, r.contact)) : el('p', { class: 'help' }, 'Aucun moyen de contact laissé.'),
    r.status === 'open' ? el('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
      el('button', { class: 'btn btn-sm btn-primary', onclick: async () => {
        if (!confirm(`As-tu bien vérifié que c'est vraiment ${r.user.username} qui demande ?\n\nLe lien permet de changer le mot de passe de ce compte : ne le donne qu'à la vraie personne.`)) return;
        try { const x = await api(`/api/admin/pwreq/${r.id}/link`, { method: 'POST' }); x.link = location.origin + '/?reset=' + x.token; try { await navigator.clipboard.writeText(x.link); } catch (e) {}
          pwLinks.set(r.id, x.link); await passwords(); toast('📋 Lien copié : envoie-le à ' + x.username); } catch (e) { toast(e.message); } } }, '🔗 Créer un lien de nouveau mot de passe'),
      el('button', { class: 'btn btn-sm', onclick: async () => { if (!confirm('Refuser cette demande ?')) return; try { await api(`/api/admin/pwreq/${r.id}/refuse`, { method: 'POST' }); passwords(); } catch (e) { toast(e.message); } } }, '✖ Refuser'))
      : pwLinks.has(r.id) ? el('div', {}, el('p', { class: 'help' }, `🔗 Envoie ce lien à ${r.user.username}, en privé. Il marche une seule fois, pendant 24 heures :`), el('input', { class: 'input', value: pwLinks.get(r.id), readonly: true, onclick: e => e.target.select() }))
      : el('p', { class: 'help' }, r.status === 'done' ? '✅ Traitée' : '✖ Refusée'));
  // 📧 l'envoi d'e-mails : état, dernière erreur, et bouton de test
  let ms = null; try { ms = await api('/api/admin/mailstatus'); } catch (e) {}
  const out = el('div', { class: 'help', style: 'margin-top:8px' });
  const toIn = el('input', { class: 'input', type: 'email', placeholder: 'ton.adresse@gmail.com', value: me?.email || '', style: 'flex:1;min-width:180px' });
  const mailBox = ms ? el('div', { class: 'panel', style: 'margin-bottom:14px' },
    el('b', {}, ms.on ? '📧 Envoi d\'e-mails : réglé' : '📧 Envoi d\'e-mails : pas encore réglé'),
    !ms.on && ms.missing?.length ? el('p', { class: 'help' }, 'Il manque sur Render (Environment) : ' + ms.missing.join(', ')) : null,
    ms.last ? el('p', { class: 'help' }, ms.last.ok ? `✅ Dernier e-mail parti le ${when(ms.last.at)}` : `❌ Dernier essai raté le ${when(ms.last.at)} : ${ms.last.error}${ms.last.hint ? ' → ' + ms.last.hint : ''}`) : null,
    isSuper() ? el('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center' }, toIn,
      el('button', { class: 'btn btn-sm btn-primary', onclick: async e => { const b = e.currentTarget; b.disabled = true; out.textContent = '⏳ Envoi…';
        try { await api('/api/admin/mailtest', { method: 'POST', body: { to: toIn.value } }); out.textContent = '✅ E-mail de test envoyé ! Regarde ta boîte (et les spams).'; }
        catch (x) { out.textContent = '❌ ' + x.message; try { const st = await api('/api/admin/mailstatus'); if (st.last?.hint) out.textContent += ' → ' + st.last.hint; } catch (y) {} }
        b.disabled = false; } }, '📨 Tester l\'envoi d\'e-mail')) : null,
    out) : null;
  page.replaceChildren(
    el('h2', {}, '🔑 Mots de passe oubliés'),
    mailBox,
    el('p', { class: 'help' }, d.mail ? '📧 L\'envoi d\'e-mails est réglé : les membres qui ont une adresse e-mail reçoivent leur lien tout seuls. Ici, il reste ceux qui n\'en ont pas.' : '📧 L\'envoi d\'e-mails n\'est pas encore réglé : toutes les demandes arrivent ici. Vérifie que c\'est bien la personne (par exemple sur Snap, Insta ou Discord), puis crée-lui un lien.'),
    ...(d.list.length ? d.list.map(card) : [el('p', { class: 'empty' }, 'Aucune demande pour le moment 👍')]));
}
function setPhotoBadge(n) { const b = document.getElementById('navPhotos'); if (b) { b.textContent = n; b.classList.toggle('hidden', !n); } }

// ---------- Candidatures de modérateur (admins) ----------
async function applications() {
  const d = await api('/api/admin/applications');
  setAppsBadge(d.applications.filter(a => a.status === 'pending').length);
  const STATUS = { pending: '⏳ En attente', accepted: '✅ Acceptée', refused: '❌ Refusée' };
  const card = a => {
    const level = el('select', { class: 'input', style: 'width:auto;padding:6px 8px' }, ...[1, 2, 3].map(l => el('option', { value: l }, LC.MOD_LEVELS[l].label)));
    const note = el('input', { class: 'input', maxlength: 300, placeholder: 'Message pour la personne (facultatif)' });
    const decide = async accept => {
      await run(() => api('/api/admin/applications/' + a.id, { method: 'POST', body: { accept, level: parseInt(level.value, 10), note: note.value } }), accept ? `${a.username} est maintenant ${LC.MOD_LEVELS[level.value].label}` : 'Candidature refusée');
      applications();
    };
    return el('div', { class: 'panel app-card' + (a.status === 'pending' ? ' pending' : '') },
      el('div', { class: 'app-head' }, el('b', { style: 'color:' + (a.color || 'inherit') }, a.username),
        el('span', { class: 'help' }, ` · ${a.age || '?'} ans · membre depuis le ${LC.date(a.memberSince)} · demande du ${LC.date(a.createdAt)}`),
        el('span', { class: 'app-status' }, STATUS[a.status])),
      el('div', { class: 'app-field' }, el('small', {}, 'Motivation'), el('p', {}, a.motivation)),
      a.availability ? el('div', { class: 'app-field' }, el('small', {}, 'Disponibilités'), el('p', {}, a.availability)) : null,
      a.experience ? el('div', { class: 'app-field' }, el('small', {}, 'Expérience'), el('p', {}, a.experience)) : null,
      a.status === 'pending'
        ? el('div', { class: 'actions', style: 'margin-top:10px;align-items:center' }, level, note,
          el('button', { class: 'btn btn-sm btn-primary', onclick: () => decide(true) }, '✅ Accepter'),
          el('button', { class: 'btn btn-sm btn-danger', onclick: () => decide(false) }, '❌ Refuser'))
        : el('p', { class: 'help' }, `Traitée par ${a.decidedBy} le ${LC.date(a.decidedAt)}${a.note ? ' : « ' + a.note + ' »' : ''}`));
  };
  page.replaceChildren(...header('🙋 Candidatures de modérateur', 'Les membres peuvent proposer leur candidature 2 fois par an. Choisis le niveau (Modérateur 1, 2 ou 3) avant d\'accepter.'),
    d.applications.length ? el('div', {}, ...d.applications.map(card)) : el('div', { class: 'panel' }, el('p', { class: 'empty' }, 'Aucune candidature pour le moment.')));
}
function setAppsBadge(n) { const b = document.getElementById('navApps'); if (b) { b.textContent = n; b.classList.toggle('hidden', !n); } }

// ---------- Signalements ----------
// ---------- ⚖️ Sanctions en cours : les voir toutes et les lever (surtout si elles ont été mises par erreur) ----------
const SANC = {
  ban: ['⛔', 'Banni', '#ff3b4e'], exclusion: ['🚪', 'Exclu', '#ff8a1f'], shield: ['🛡️', 'Bloqué par le bouclier', '#8b6cff'], linked: ['🔗', 'Banni (même appareil)', '#c64dff'],
  mute: ['🔇', 'Muet', '#ffc94d'], room: ['🏠', 'Sanction de salon', '#2fa8ff'], warn: ['⚠️', 'Avertissement', '#ffd23f'],
};
const sancKey = x => (x.type === 'room' ? 'room' : x.type === 'warn' ? 'warn' : x.type === 'mute' ? 'mute' : x.kind);
async function sanctions() {
  let filter = 'all', q = '';
  const F = [['all', 'Tout'], ['account', '⛔ Bannis / exclus'], ['mute', '🔇 Muets'], ['room', '🏠 Salons'], ['warn', '⚠️ Avertissements']];
  const tabs = el('div', { class: 'filters sanc-tabs' });
  const search = el('input', { class: 'input', placeholder: '🔎 Chercher un pseudo…', style: 'max-width:280px' });
  const box = el('div', { class: 'sanc-list' });
  page.replaceChildren(...header('⚖️ Sanctions en cours', 'Toutes les sanctions actives. Une sanction mise par erreur ? Lève-la en un clic : la personne est prévenue, avec des excuses si tu coches « erreur ».'),
    el('div', { class: 'panel' }, el('div', { class: 'sanc-bar' }, tabs, search), box));
  let all = [];
  const draw = () => {
    const n = k => all.filter(x => k === 'all' || x.type === k).length;
    tabs.replaceChildren(...F.map(([k, l]) => el('button', { class: filter === k ? 'active' : '', onclick: () => { filter = k; draw(); } }, `${l} (${n(k)})`)));
    const f = q.trim().toLowerCase();
    const list = all.filter(x => (filter === 'all' || x.type === filter) && (!f || x.username.toLowerCase().includes(f)));
    if (!list.length) return box.replaceChildren(el('p', { class: 'empty' }, all.length ? 'Aucune sanction ne correspond' : '🎉 Aucune sanction en cours'));
    box.replaceChildren(...list.map(x => {
      const [ico, label, col] = SANC[sancKey(x)] || SANC.ban;
      return el('div', { class: 'sanc-card', style: `--sc:${col}` },
        LC.avatar({ username: x.username, avatar: x.avatar, color: x.color }),
        el('div', { class: 'sanc-main' },
          el('div', { class: 'sanc-top' }, el('b', {}, x.username), el('span', { class: 'sanc-badge' }, ico + ' ' + label + (x.type === 'room' ? ' · ' + x.room : ''))),
          el('div', { class: 'sanc-why' }, x.reason ? '« ' + x.reason + ' »' : 'Motif non précisé'),
          el('div', { class: 'sanc-meta' }, [x.by ? 'par ' + x.by : '', x.at ? 'le ' + LC.date(x.at) : '', x.type === 'warn' ? '' : x.until ? '⏳ jusqu\'au ' + LC.date(x.until) : '♾️ définitif'].filter(Boolean).join(' · '))),
        x.canLift ? el('button', { class: 'btn btn-sm btn-ok sanc-lift', onclick: () => lift(x) }, x.type === 'warn' ? '↺ Annuler' : '↺ Lever') : el('span', { class: 'help' }, 'Rang trop élevé'));
    }));
  };
  search.oninput = () => { q = search.value; draw(); };
  async function load() { all = (await api('/api/admin/sanctions')).sanctions; draw(); }
  function lift(x) {
    const [ico, label] = SANC[sancKey(x)] || SANC.ban;
    const mistake = el('input', { type: 'checkbox', checked: true });
    const announce = el('input', { type: 'checkbox' });
    const note = el('textarea', { class: 'input', rows: 2, maxlength: 200, placeholder: 'Un petit mot pour la personne (facultatif)' });
    const back = el('div', { class: 'modal-back', onclick: e => { if (e.target === back) back.remove(); } },
      el('div', { class: 'card modal', style: 'max-width:460px' },
        el('h3', {}, `↺ ${x.type === 'warn' ? 'Annuler l\'avertissement' : 'Lever la sanction'} de ${x.username}`),
        el('p', { class: 'help' }, `${ico} ${label}${x.room ? ' · ' + x.room : ''}${x.reason ? ' — « ' + x.reason + ' »' : ''}`),
        el('label', { class: 'sanc-check' }, mistake, el('span', {}, el('b', {}, 'C\'était une erreur'), el('br'), el('small', {}, 'La personne reçoit un message d\'excuses 🙏'))),
        x.type === 'account' ? el('label', { class: 'sanc-check' }, announce, el('span', {}, el('b', {}, 'Le dire à tout le monde'), el('br'), el('small', {}, 'Tout le site voit « X a été débanni : c\'était une erreur »'))) : null,
        note,
        el('div', { style: 'display:flex;gap:8px;margin-top:14px' },
          el('button', { class: 'btn btn-ghost', style: 'flex:1', onclick: () => back.remove() }, 'Annuler'),
          el('button', { class: 'btn btn-primary', style: 'flex:1', onclick: async () => {
            await run(() => api('/api/admin/sanctions/lift', { method: 'POST', body: { type: x.type, userId: x.userId, roomId: x.roomId, logId: x.logId, mistake: mistake.checked, announce: announce.checked && mistake.checked, note: note.value } }), `Sanction de ${x.username} levée (prévenu${mistake.checked ? ', avec des excuses' : ''})`);
            back.remove(); load();
          } }, '✅ Confirmer'))));
    document.body.append(back);
  }
  await load();
}

async function reports() {
  let status = 'open';
  const box = el('div', { class: 'table-wrap' });
  const tabs = el('div', { class: 'filters', style: 'max-width:300px;margin:0 0 14px' },
    el('button', { class: 'active', 'data-s': 'open' }, 'Ouverts'), el('button', { 'data-s': 'closed' }, 'Traités'));
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => { status = b.dataset.s; tabs.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b)); load(); });
  page.replaceChildren(...header('Signalements', 'Les alertes envoyées par les utilisateurs.'), el('div', { class: 'panel' }, tabs, box));
  async function load() {
    const { reports } = await api('/api/admin/reports?status=' + status);
    if (status === 'open') updateReportBadge(reports.length);
    if (!reports.length) return box.replaceChildren(el('p', { class: 'empty' }, status === 'open' ? '🎉 Aucun signalement en attente' : 'Aucun signalement traité'));
    box.replaceChildren(el('table', {},
      el('thead', {}, el('tr', {}, ...['Date', 'Par', 'Contre', 'Raison', ''].map(h => el('th', {}, h)))),
      el('tbody', {}, ...reports.map(r => el('tr', {},
        el('td', {}, LC.date(r.createdAt)), el('td', {}, r.reporter || '—'), el('td', {}, el('b', {}, r.target || '—')),
        el('td', { style: 'max-width:380px' }, r.reason),
        el('td', {},
          r.target ? el('button', { class: 'btn btn-sm', onclick: () => { usersState.q = r.target; usersState.filter = 'all'; location.hash = 'users'; } }, '👤 Voir') : null,
          el('button', { class: 'btn btn-sm' + (status === 'open' ? ' btn-primary' : ''), onclick: async () => { await run(() => api('/api/admin/reports/' + r.id, { method: 'PATCH', body: { status: status === 'open' ? 'closed' : 'open' } }), 'Mis à jour'); load(); } },
            status === 'open' ? '✓ Traité' : '↺ Rouvrir')))))));
  }
  await load();
}

// ---------- Messages ----------
async function messages() {
  const search = el('input', { class: 'input', placeholder: 'Rechercher un mot ou un pseudo…' });
  const box = el('div', { class: 'table-wrap' });
  page.replaceChildren(...header('Messages', 'Les 100 derniers messages publics, avec recherche.'),
    el('div', { class: 'panel' }, el('div', { class: 'toolbar' }, search), box));
  let timer;
  search.oninput = () => { clearTimeout(timer); timer = setTimeout(load, 250); };
  async function load() {
    const { messages } = await api('/api/admin/messages?q=' + encodeURIComponent(search.value));
    if (!messages.length) return box.replaceChildren(el('p', { class: 'empty' }, 'Aucun message'));
    box.replaceChildren(el('table', {},
      el('thead', {}, el('tr', {}, ...['Date', 'Salon', 'Auteur', 'Message', ''].map(h => el('th', {}, h)))),
      el('tbody', {}, ...messages.map(m => el('tr', {},
        el('td', { style: 'white-space:nowrap' }, LC.date(m.createdAt)), el('td', {}, m.room), el('td', {}, el('b', {}, m.username)),
        el('td', { style: 'max-width:420px;overflow-wrap:anywhere' }, m.content),
        el('td', {}, el('button', { class: 'btn btn-sm btn-danger', onclick: async () => { await run(() => api('/api/admin/messages/' + m.id, { method: 'DELETE' }), 'Message supprimé'); load(); } }, '🗑')))))));
  }
  await load();
}

// ---------- Salons ----------
async function rooms() {
  const { rooms } = await api('/api/admin/rooms');
  const form = roomForm({}, async body => { await run(() => api('/api/admin/rooms', { method: 'POST', body }), 'Salon créé'); rooms_(); });
  page.replaceChildren(...header('Salons', 'Crée, modifie, réordonne ou supprime les salons.'),
    el('div', { class: 'panel' }, el('h2', {}, '➕ Nouveau salon'), form),
    el('div', { class: 'panel' }, el('h2', {}, 'Salons existants'), el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['', 'Nom', 'Description', 'Ordre', 'Accès', 'Connectés', 'Vocal', 'Actions'].map(h => el('th', {}, h)))),
      el('tbody', {}, ...rooms.map(r => el('tr', {},
        el('td', { style: 'font-size:1.3rem' }, r.icon), el('td', {}, el('b', {}, r.name), el('div', { style: 'font-size:.75rem;color:var(--muted)' }, '#' + r.slug)),
        el('td', {}, r.description, r.station ? el('div', { style: 'font-size:.75rem;color:var(--muted)' }, '📻 ' + r.station.name) : null),
        el('td', {}, r.ownerId ? '—' : r.sort),
        el('td', {}, r.ownerId ? `${r.temporary ? '⏳ temporaire' : '📌 permanent'} · 👑 ${r.ownerName}${r.isPrivate ? ' · 🔒 fermé' : ''}` : (r.membersOnly ? '💎 Membres' : 'Tous') + (r.adult ? ' · 🔞 -18' : '')),
        el('td', {}, r.count), el('td', {}, r.voiceEnabled ? `🎙️ ${r.voice}` : 'off'),
        el('td', {},
          el('button', { class: 'btn btn-sm', title: 'Modifier', onclick: () => editRoom(r) }, '✏️'),
          el('button', { class: 'btn btn-sm', title: 'Vider les messages', onclick: async () => { if (confirm(`Vider tous les messages de ${r.name} ?`)) await run(() => api(`/api/admin/rooms/${r.id}/messages`, { method: 'DELETE' }), 'Salon vidé'); } }, '🧹'),
          el('button', { class: 'btn btn-sm btn-danger', onclick: async () => { if (confirm(`Supprimer le salon ${r.name} ?`)) { await run(() => api('/api/admin/rooms/' + r.id, { method: 'DELETE' }), 'Salon supprimé'); rooms_(); } } }, '🗑')))))))));
}

// ---------- Radios ----------
async function radios() {
  const { stations, checking } = await api('/api/admin/stations');
  const preview = new Audio();
  const statusOf = st => st.status === 'ok' ? el('span', { class: 'status-on', title: st.check_note }, '✅ Marche')
    : st.status === 'broken' ? el('span', { class: 'status-ban', title: st.check_note }, '❌ En panne (masquée)')
    : el('span', { style: 'color:var(--muted)' }, '❔ Pas encore testée');
  const checkBtn = el('button', { class: 'btn btn-primary', disabled: checking, onclick: async () => {
    checkBtn.disabled = true;
    checkBtn.textContent = '⏳ Vérification en cours (1 à 2 minutes)…';
    try {
      const { report } = await api('/api/admin/stations/check', { method: 'POST', body: { repair: true } });
      toast(`📻 ${report.ok} radio(s) OK · ${report.repaired.length} réparée(s) · ${report.broken.length} en panne (masquée(s))`);
    } catch (e) { toast('❌ ' + e.message); }
    radios();
  } }, checking ? '⏳ Vérification en cours…' : '🔍 Vérifier et réparer toutes les radios');
  let previewId = null;
  const form = (st, onSave) => {
    const icon = el('input', { class: 'input', maxlength: 4, value: st.icon || '📻', style: 'max-width:70px' });
    const name = el('input', { class: 'input', maxlength: 40, placeholder: 'Nom (ex : NRJ)', value: st.name || '' });
    const url = el('input', { class: 'input', placeholder: 'Lien du flux https://…', value: st.url || '', style: 'min-width:260px;flex:2' });
    const genre = el('input', { class: 'input', maxlength: 40, placeholder: 'Style', value: st.genre || '' });
    const sort = el('input', { class: 'input', type: 'number', value: st.sort ?? 20, style: 'max-width:80px', title: 'Ordre' });
    return el('div', { class: 'toolbar' }, icon, name, url, genre, sort,
      el('button', { class: 'btn btn-primary', onclick: () => onSave({ icon: icon.value, name: name.value, url: url.value, genre: genre.value, sort: sort.value }) }, st.id ? 'Enregistrer' : 'Ajouter'));
  };
  const test = (st, btn) => {
    if (previewId === st.id) { preview.pause(); previewId = null; btn.textContent = '▶ Tester'; return; }
    previewId = st.id; preview.src = st.url;
    document.querySelectorAll('.test-btn').forEach(b => { b.textContent = '▶ Tester'; });
    btn.textContent = '⏳';
    preview.play().then(() => { btn.textContent = '⏸ Stop'; }).catch(() => { btn.textContent = '❌ Ne marche pas'; previewId = null; });
  };
  page.replaceChildren(...header('Radios', 'Les radios que tout le monde peut écouter dans le lecteur et mettre dans les salons.'),
    el('div', { class: 'panel' }, el('h2', {}, '➕ Ajouter une radio'), form({}, async body => { await run(() => api('/api/admin/stations', { method: 'POST', body }), 'Radio ajoutée'); radios(); }),
      el('p', { style: 'color:var(--muted);font-size:.85rem;margin:6px 0 0' }, 'Astuce : le lien doit être un flux audio direct (mp3/aac) en https. Tu trouves les liens officiels sur le site de chaque radio ou sur radio-browser.info.')),
    el('div', { class: 'panel' }, el('h2', {}, '🩺 État des radios'),
      el('p', { class: 'help', style: 'margin:0 0 12px' }, 'Le site teste chaque radio au démarrage puis toutes les 6 heures. Une radio qui ne marche plus est réparée automatiquement si un nouveau lien officiel est trouvé, sinon elle est masquée pour les utilisateurs (tu peux corriger son lien à la main).'),
      checkBtn,
      el('p', { class: 'help', style: 'margin:10px 0 0' }, `✅ ${stations.filter(x => x.status === 'ok').length} qui marchent · ❌ ${stations.filter(x => x.status === 'broken').length} en panne · ❔ ${stations.filter(x => !x.status || x.status === 'unknown').length} pas encore testées`)),
    el('div', { class: 'panel' }, el('h2', {}, `📻 ${stations.length} radio(s)`),
      stations.length ? el('div', { class: 'table-wrap' }, el('table', {},
        el('thead', {}, el('tr', {}, ...['', 'Nom', 'Style', 'État', 'Lien', 'Actions'].map(h => el('th', {}, h)))),
        el('tbody', {}, ...stations.map(st => {
          const testBtn = el('button', { class: 'btn btn-sm test-btn' }, '▶ Tester');
          testBtn.onclick = () => test(st, testBtn);
          return el('tr', {},
            el('td', { style: 'font-size:1.3rem' }, st.icon), el('td', {}, el('b', {}, st.name)), el('td', {}, st.genre),
            el('td', {}, statusOf(st), st.checked_at ? el('div', { class: 'help' }, LC.date(st.checked_at)) : null, st.check_note && st.status === 'broken' ? el('div', { class: 'help' }, st.check_note) : null),
            el('td', { style: 'max-width:280px;overflow-wrap:anywhere;font-size:.8rem;color:var(--muted)' }, st.url),
            el('td', {}, testBtn,
              el('button', { class: 'btn btn-sm', title: 'Vérifier / réparer cette radio', onclick: async e => {
                e.target.textContent = '⏳';
                try { const { report } = await api('/api/admin/stations/check', { method: 'POST', body: { ids: [st.id] } }); toast(report.ok ? '✅ Elle marche' : report.repaired.length ? '🔧 Réparée !' : '❌ En panne, masquée'); } catch (err) { toast('❌ ' + err.message); }
                radios();
              } }, '🩺'),
              el('button', { class: 'btn btn-sm', onclick: () => {
                const back = el('div', { class: 'modal-back', onclick: e => { if (e.target === back) back.remove(); } });
                back.append(el('div', { class: 'card modal', style: 'max-width:820px' }, el('h3', {}, 'Modifier ' + st.name),
                  form(st, async body => { await run(() => api('/api/admin/stations/' + st.id, { method: 'PATCH', body }), 'Radio modifiée'); back.remove(); radios(); })));
                document.body.append(back);
              } }, '✏️'),
              el('button', { class: 'btn btn-sm btn-danger', onclick: async () => { if (confirm(`Supprimer ${st.name} ?`)) { await run(() => api('/api/admin/stations/' + st.id, { method: 'DELETE' }), 'Radio supprimée'); radios(); } } }, '🗑')));
        })))) : el('p', { class: 'empty' }, 'Aucune radio')));
  window.addEventListener('hashchange', () => preview.pause(), { once: true });
}
const rooms_ = () => rooms().catch(() => {});
function roomForm(r, onSave) {
  const icon = el('input', { class: 'input', maxlength: 4, value: r.icon || '💬', style: 'max-width:80px' });
  const name = el('input', { class: 'input', maxlength: 30, placeholder: 'Nom du salon', value: r.name || '' });
  const desc = el('input', { class: 'input', maxlength: 120, placeholder: 'Description', value: r.description || '' });
  const sort = el('input', { class: 'input', type: 'number', value: r.sort ?? 10, style: 'max-width:90px', title: 'Ordre' });
  const members = el('input', { type: 'checkbox', checked: !!r.membersOnly });
  const adult = el('input', { type: 'checkbox', checked: !!r.adult });
  return el('div', { class: 'toolbar' }, icon, name, desc, sort,
    el('label', { style: 'display:flex;gap:6px;align-items:center;font-size:.9rem' }, members, 'Membres seulement'),
    el('label', { style: 'display:flex;gap:6px;align-items:center;font-size:.9rem', title: 'E-mail vérifié par un code à 4 chiffres + 18 ans certifiés' }, adult, '🔞 -18'),
    el('button', { class: 'btn btn-primary', onclick: () => onSave({ icon: icon.value, name: name.value, description: desc.value, sort: sort.value, membersOnly: members.checked, adult: adult.checked }) }, r.id ? 'Enregistrer' : 'Créer'));
}
function editRoom(r) {
  const back = el('div', { class: 'modal-back', onclick: e => { if (e.target === back) back.remove(); } });
  back.append(el('div', { class: 'card modal', style: 'max-width:720px' }, el('h3', {}, 'Modifier ' + r.name),
    roomForm(r, async body => { await run(() => api('/api/admin/rooms/' + r.id, { method: 'PATCH', body }), 'Salon modifié'); back.remove(); rooms_(); })));
  document.body.append(back);
}

// ---------- Réglages ----------
async function settings() {
  const { settings: s } = await api('/api/admin/settings');
  const announcement = el('textarea', { class: 'input', rows: 2, maxlength: 300, placeholder: 'Affichée en haut de chaque salon (laisser vide pour aucune)' }, s.announcement);
  const words = el('textarea', { class: 'input', rows: 3, placeholder: 'mot1, mot2, mot3…' }, s.bannedWords);
  const modOn = el('input', { type: 'checkbox', checked: s.modBotEnabled !== '0' });
  const modWarn = el('input', { class: 'input', type: 'number', min: 1, max: 10, value: s.modBotWarnings || 3, style: 'max-width:100px' });
  const modMute = el('input', { class: 'input', type: 'number', min: 1, max: 1440, value: s.modBotMuteMinutes || 5, style: 'max-width:100px' });
  const reg = el('input', { type: 'checkbox', checked: s.registrationOpen === '1' });
  const gOnly = el('input', { type: 'checkbox', checked: s.googleOnly === '1' });
  const minAge = el('input', { class: 'input', type: 'number', min: 13, max: 99, value: s.minAge, style: 'max-width:100px' });
  const voiceOn = el('input', { type: 'checkbox', checked: s.voiceEnabled === '1' });
  const shieldOnBox = el('input', { type: 'checkbox', checked: s.shieldEnabled !== '0' });
  const vpnSel = el('select', { class: 'input', style: 'max-width:260px' },
    ...[['block', '🚫 Bloquer les nouveaux comptes en VPN'], ['flag', '👀 Prévenir l\'équipe seulement'], ['off', 'Désactivé']].map(([v, t]) => el('option', { value: v, selected: (s.antiVpn || 'block') === v }, t)));
  const voiceMax = el('input', { class: 'input', type: 'number', min: 2, max: 30, value: s.voiceMax || 10, style: 'max-width:100px' });
  const micTimer = el('input', { type: 'checkbox', checked: s.micTimer !== '0' });
  const staffHide = el('input', { type: 'checkbox', checked: s.staffListenHidden !== '0' });
  const meSuper = isSuper();
  const micStep = el('input', { class: 'input', type: 'number', min: 1, max: 120, value: s.micStep || 10, style: 'max-width:100px' });
  const userRooms = el('input', { type: 'checkbox', checked: s.userRoomsEnabled === '1' });
  const maxRooms = el('input', { class: 'input', type: 'number', min: 0, max: 20, value: s.maxUserRooms, style: 'max-width:100px' });
  const tempOn = el('input', { type: 'checkbox', checked: s.tempRoomsEnabled !== '0' });
  const customsOnBox = el('input', { type: 'checkbox', checked: s.customsEnabled === '1' });
  const mediaBox = el('input', { type: 'checkbox', checked: s.mediaVerify === '1' });
  const tempMin = el('input', { class: 'input', type: 'number', min: 1, max: 1440, value: s.tempRoomMinutes || 5, style: 'max-width:100px' });
  page.replaceChildren(...header('Réglages', 'Configure le fonctionnement général du chat.'),
    el('div', { class: 'panel' },
      el('div', { class: 'field' }, el('label', {}, '📢 Annonce permanente'), announcement),
      el('div', { class: 'switch' }, el('span', {}, '🛡️ Soldat76-Modo : masque les gros mots et insultes dans tous les salons, avertit puis rend muet'), modOn),
      el('div', { class: 'switch' }, el('span', {}, '⚠️ Avertissements avant le muet (une insulte grave compte double)'), modWarn),
      el('div', { class: 'switch' }, el('span', {}, '🔇 Durée du premier muet en minutes (doublée à chaque récidive)'), modMute),
      el('div', { class: 'field' }, el('label', {}, '🚫 Mots interdits en plus (remplacés par des ***), séparés par des virgules'), words),
      el('div', { class: 'switch' }, el('span', {}, '✍️ Inscriptions ouvertes'), reg),
      el('div', { class: 'switch' }, el('span', {}, '🔒 Inscription seulement avec Google (un compte Google = un compte sur le site)'), gOnly),
      el('small', { class: 'help', style: 'display:block;margin:-4px 0 10px' }, 'Ne marche que si la connexion Google est réglée sur Render (GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET). Sinon, l\'inscription normale reste ouverte. Les membres déjà inscrits se connectent toujours avec leur mot de passe.'),
      el('div', { class: 'switch' }, el('span', {}, '🔞 Âge minimum'), minAge),
      el('div', { class: 'switch' }, el('span', {}, '🎙️ Chat vocal activé'), voiceOn),
      el('div', { class: 'switch' }, el('span', {}, '🎙️ Nombre de micros par vocal (les autres peuvent écouter 🎧)'), voiceMax),
      el('div', { class: 'switch' }, el('span', {}, '⏱️ Temps de micro : le 1er micro n\'a pas de limite, le 2e a 2 fois le temps ci-dessous, le 3e 3 fois, etc.'), micTimer),
      el('div', { class: 'switch' }, el('span', {}, '⏱️ Minutes par place (10 → 2e micro 20 min, 3e micro 30 min…)'), micStep),
      meSuper ? el('div', { class: 'switch' }, el('span', {}, '🕵️ Écoute staff invisible : coché, les membres ne voient pas le staff qui écoute le vocal. Décoché, ils voient « 👮 Staff » dans ceux qui écoutent. (super-admin seulement)'), staffHide) : null,
      el('div', { class: 'switch' }, el('span', {}, '🏠 Les membres peuvent créer leur salon'), userRooms),
      el('div', { class: 'switch' }, el('span', {}, '🔢 Salons permanents maximum par membre'), maxRooms),
      el('div', { class: 'switch' }, el('span', {}, '🎙️📷 Validation de la voix et de la caméra : il faut le badge 🎙️ pour parler et 📷 pour la caméra (validés par l\'équipe dans le salon Vérification). Le reste du site est ouvert à tous.'), mediaBox),
      el('div', { class: 'switch' }, el('span', {}, '🛂 Douane stricte : les nouveaux arrivants ne voient rien du site tant qu\'un super-admin ne les a pas acceptés (déconseillé pour un site qui démarre)'), customsOnBox),
      el('div', { class: 'switch' }, el('span', {}, '⏳ Tout le monde peut créer un salon temporaire (même les invités)'), tempOn),
      el('div', { class: 'switch' }, el('span', {}, '⏱️ Un salon temporaire vide se ferme après (minutes)'), tempMin),
      el('button', { class: 'btn btn-primary', style: 'margin-top:18px', onclick: () => run(() => api('/api/admin/settings', { method: 'PUT', body: {
        announcement: announcement.value, bannedWords: words.value, modBotEnabled: modOn.checked, modBotWarnings: modWarn.value, modBotMuteMinutes: modMute.value, registrationOpen: reg.checked, googleOnly: gOnly.checked, minAge: minAge.value,
        shieldEnabled: shieldOnBox.checked, antiVpn: vpnSel.value, voiceEnabled: voiceOn.checked, voiceMax: voiceMax.value, micTimer: micTimer.checked, ...(meSuper ? { staffListenHidden: staffHide.checked } : {}), micStep: micStep.value, userRoomsEnabled: userRooms.checked, maxUserRooms: maxRooms.value,
        tempRoomsEnabled: tempOn.checked, tempRoomMinutes: tempMin.value, customsEnabled: customsOnBox.checked, mediaVerify: mediaBox.checked,
      } }), 'Réglages enregistrés') }, 'Enregistrer les réglages')),
    shieldPanel(shieldOnBox, vpnSel));
}

// ---------- 📧 Suivi des adresses e-mail (super-admin) ----------
async function emails() {
  const q = el('input', { class: 'input', placeholder: 'Chercher un pseudo ou une adresse…', style: 'max-width:320px' });
  const list = el('div', { class: 'email-list' });
  const stats = el('div', { class: 'kpis' });
  const fmt = t => (t ? new Date(t).toLocaleDateString('fr-FR') : '—');
  let timer;
  const load = async () => {
    const d = await api('/api/admin/emails?q=' + encodeURIComponent(q.value.trim()));
    stats.replaceChildren(
      el('div', { class: 'kpi' }, el('b', {}, d.total), el('span', {}, '👤 Membres')),
      el('div', { class: 'kpi' }, el('b', {}, d.withEmail), el('span', {}, '📧 Avec une adresse')),
      el('div', { class: 'kpi' }, el('b', {}, d.google), el('span', {}, '🔐 Inscrits avec Google')),
      el('div', { class: 'kpi' }, el('b', {}, d.total ? Math.round(d.withEmail * 100 / d.total) + ' %' : '—'), el('span', {}, '📈 Taux d\'adresses')));
    list.replaceChildren(...(d.rows.length ? [el('table', { class: 'email-table' },
      el('thead', {}, el('tr', {}, ...['Pseudo', 'Adresse e-mail', 'Origine', 'Inscription', 'Dernière visite'].map(h => el('th', {}, h)))),
      el('tbody', {}, ...d.rows.map(r => el('tr', { class: r.banned ? 'banned' : '' },
        el('td', {}, r.online ? '🟢 ' : '', el('b', {}, r.username), r.role !== 'user' ? el('small', { class: 'email-role' }, ' ' + roleLabel(r.role)) : null, r.banned ? el('small', { class: 'email-role' }, ' ⛔ banni') : null),
        el('td', {}, r.email ? el('span', {}, r.email, r.dup > 1 ? el('small', { class: 'email-dup', title: 'Cette adresse est utilisée par plusieurs comptes' }, ` ⚠️ ${r.dup} comptes`) : null) : el('span', { class: 'help' }, '— pas d\'adresse —')),
        el('td', {}, r.google ? '🔐 Google' : r.email ? '✍️ Formulaire' : ''),
        el('td', {}, fmt(r.createdAt)), el('td', {}, fmt(r.lastSeen))))))] : [el('p', { class: 'empty' }, 'Aucun membre trouvé')]));
  };
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(() => load().catch(e => toast(e.message)), 250); };
  page.replaceChildren(...header('📧 Adresses e-mail', 'Le suivi des adresses e-mail des membres inscrits. Réservé au super-admin : ces adresses sont privées, ne les partage avec personne.'),
    el('div', { class: 'panel' }, stats,
      el('div', { class: 'row', style: 'gap:8px;margin:14px 0;flex-wrap:wrap;align-items:center' }, q,
        el('a', { class: 'btn btn-sm', href: '/api/admin/emails.csv', style: 'flex:none' }, '⬇️ Exporter (Excel / CSV)')),
      el('p', { class: 'help' }, 'Les adresses viennent du formulaire d\'inscription (facultatif), du profil, ou du compte Google. ⚠️ = la même adresse est utilisée par plusieurs comptes (souvent la même personne).'),
      list));
  await load();
}

// ---------- 🎉 Soirées événements et 💰 Paradise Coins ----------
async function fetes() {
  let d = await api('/api/admin/events');
  const fmt = ts => new Date(ts).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
  const post = async body => { try { d = await api('/api/admin/events', { method: 'POST', body }); toast('✅ C\'est enregistré'); draw(); } catch (e) { toast('❌ ' + e.message); } };
  const box = el('div');
  function draw() {
    const c = d.cfg, live = d.live;
    const themeSel = () => el('select', { class: 'input' }, ...d.themes.map(t => el('option', { value: t.id }, `${t.icon} ${t.title}`)));
    const auto = el('input', { type: 'checkbox', checked: c.auto });
    const day = el('select', { class: 'input' }, ...d.days.map((n, i) => el('option', { value: i, selected: i === c.day }, n)));
    const hour = el('input', { class: 'input', type: 'number', min: 0, max: 23, value: c.hour, style: 'max-width:90px' });
    const dur = el('input', { class: 'input', type: 'number', min: 30, max: 360, step: 15, value: c.duration, style: 'max-width:110px' });
    const nowTheme = themeSel(), nowDur = el('input', { class: 'input', type: 'number', min: 15, max: 360, step: 15, value: 120, style: 'max-width:110px' });
    const planTheme = themeSel(), planAt = el('input', { class: 'input', type: 'datetime-local', style: 'max-width:240px' }), planDur = el('input', { class: 'input', type: 'number', min: 15, max: 360, step: 15, value: 180, style: 'max-width:110px' });
    const who = el('input', { class: 'input', placeholder: 'Pseudo du membre', style: 'max-width:220px' }), amount = el('input', { class: 'input', type: 'number', value: 100, style: 'max-width:120px' });
    box.replaceChildren(
      el('div', { class: 'panel' }, el('h3', {}, live ? `🔴 En ce moment : ${live.icon} ${live.title}` : '🌙 Pas de soirée en ce moment'),
        live ? el('p', { class: 'help' }, `Jusqu'à ${fmt(live.end)} · Les jeux rapportent le double de pièces et le Paradise Club passe la musique du thème.`) : null,
        d.next ? el('p', { class: 'help' }, `Prochaine soirée : ${d.next.icon} ${d.next.title}, ${fmt(d.next.start)}`) : null,
        live ? el('button', { class: 'btn btn-danger', onclick: () => confirm('Arrêter la soirée maintenant ?') && post({ action: 'stop' }) }, '⏹ Arrêter la soirée') : null),
      el('div', { class: 'panel' }, el('h3', {}, '🚀 Lancer une soirée maintenant'),
        el('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, nowTheme, el('span', {}, 'pendant'), nowDur, el('span', {}, 'minutes'),
          el('button', { class: 'btn btn-primary', onclick: () => confirm('Lancer la soirée tout de suite ? Tous les membres seront prévenus.') && post({ action: 'start', theme: nowTheme.value, minutes: Number(nowDur.value) }) }, '🎉 C\'est parti !'))),
      el('div', { class: 'panel' }, el('h3', {}, '📅 Programmer une soirée spéciale'),
        el('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, planTheme, el('span', {}, 'le'), planAt, el('span', {}, 'pendant'), planDur, el('span', {}, 'minutes'),
          el('button', { class: 'btn', onclick: () => { if (!planAt.value) return toast('Choisis la date et l\'heure'); post({ action: 'plan', theme: planTheme.value, start: new Date(planAt.value).getTime(), minutes: Number(planDur.value) }); } }, '📅 Programmer'))),
      el('div', { class: 'panel' }, el('h3', {}, '🔁 La soirée de chaque semaine (automatique)'),
        el('label', { class: 'row', style: 'gap:8px;align-items:center' }, auto, 'Lancer une soirée automatiquement chaque semaine'),
        el('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px' }, el('span', {}, 'Le'), day, el('span', {}, 'à'), hour, el('span', {}, 'h, pendant'), dur, el('span', {}, 'minutes'),
          el('button', { class: 'btn btn-primary', onclick: () => post({ auto: auto.checked, day: Number(day.value), hour: Number(hour.value), duration: Number(dur.value) }) }, '💾 Enregistrer')),
        el('p', { class: 'help' }, 'Le thème change chaque semaine (Années 80, Tropicale, Néon, Disco, Zouk & Afro, Blanche). Pour Halloween, la Saint-Valentin et Noël, le thème s\'adapte tout seul. Le 31 décembre, le Réveillon commence à 22 h avec le compte à rebours jusqu\'à minuit 🎆.'),
        el('div', { class: 'ev-upcoming' }, ...(d.upcoming || []).map(e => el('div', { class: 'help' }, `${e.icon} ${e.title} · ${fmt(e.start)}`)))),
      el('div', { class: 'panel' }, el('h3', {}, '💰 Donner ou retirer des Paradise Coins'),
        el('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, who, amount,
          el('button', { class: 'btn btn-primary', onclick: async () => { try { const r = await api('/api/admin/coins', { method: 'POST', body: { username: who.value.trim(), amount: Number(amount.value) } }); toast(`✅ ${r.username} a maintenant ${r.coins} pièces`); } catch (e) { toast('❌ ' + e.message); } } }, 'Valider')),
        el('p', { class: 'help' }, 'Un nombre positif donne des pièces (le membre est prévenu), un nombre négatif en retire. Pratique pour récompenser le gagnant d\'un concours !')));
  }
  page.replaceChildren(...header('🎉 Soirées & pièces', 'Les soirées événements de l\'Île du Paradise et les Paradise Coins 💰 des membres.'), box);
  draw();
}

// ---------- Bouclier anti-bots ----------
function shieldPanel(toggle, vpnSel) {
  const box = el('div', { class: 'panel shield-panel' });
  const fmt = t => new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  const load = async () => {
    let d;
    let v;
    try { d = await api('/api/admin/shield'); v = await api('/api/admin/antivpn'); } catch (e) { box.replaceChildren(el('p', { class: 'help' }, e.message)); return; }
    const raid = d.raidUntil > Date.now();
    box.replaceChildren(...[
      el('h3', {}, '🛡️ Bouclier anti-bots'),
      el('p', { class: 'help' }, 'Il bloque tout seul les attaques : trop de comptes créés depuis la même connexion (4 en 1 h), une vague de faux comptes sur tout le site (12 en 3 min → inscriptions fermées pendant la durée que tu choisis), plusieurs comptes tout neufs qui envoient le même message, ou plus de 6 comptes connectés en même temps depuis la même connexion. Les comptes de l\'équipe ne sont jamais bloqués.'),
      el('div', { class: 'switch' }, el('span', {}, '🛡️ Bouclier activé (clique ensuite sur « Enregistrer les réglages »)'), toggle),
      (() => { // 🔒 fermer les inscriptions : on choisit combien de temps
        const DUR = [[15, '15 minutes'], [30, '30 minutes'], [60, '1 heure'], [120, '2 heures'], [360, '6 heures'], [720, '12 heures'], [1440, '24 heures'], [4320, '3 jours'], [10080, '7 jours'], [43200, '30 jours'], [-1, 'Jusqu\'à ce que je rouvre']];
        const pick = el('select', { class: 'input', style: 'max-width:240px' }, ...DUR.map(([v, l]) => el('option', { value: v, selected: v === 60 }, l)));
        const auto = el('select', { class: 'input', style: 'max-width:240px', onchange: () => run(() => api('/api/admin/shield/raid', { method: 'POST', body: { autoMinutes: auto.value } }), 'Durée enregistrée') }, ...DUR.filter(([v]) => v > 0 && v <= 10080).map(([v, l]) => el('option', { value: v, selected: v === d.raidMinutes }, l)));
        const untilTxt = d.forever ? 'jusqu\'à ce que tu les rouvres' : `jusqu'au ${new Date(d.raidUntil).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`;
        return el('div', { class: 'shield-raid' + (raid ? ' on' : '') },
          el('b', {}, raid ? `🔒 Inscriptions FERMÉES ${untilTxt}` : '✅ Les inscriptions sont ouvertes'),
          raid ? el('button', { class: 'btn btn-sm btn-primary', onclick: () => run(() => api('/api/admin/shield/raid', { method: 'POST', body: { on: false } }), 'Inscriptions rouvertes').then(load) }, '🔓 Rouvrir les inscriptions maintenant') : null,
          el('div', { class: 'row', style: 'gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px' }, el('span', {}, raid ? 'Changer la durée :' : 'Fermer pendant :'), pick,
            el('button', { class: 'btn btn-sm btn-danger', onclick: () => run(() => api('/api/admin/shield/raid', { method: 'POST', body: { on: true, minutes: pick.value } }), 'Inscriptions fermées').then(load) }, '🔒 Fermer les inscriptions')),
          el('div', { class: 'row', style: 'gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px' }, el('small', { class: 'help', style: 'margin:0' }, '🤖 En cas d\'attaque de faux comptes, le bouclier les ferme tout seul pendant :'), auto));
      })(),
      el('h4', {}, '🕵️ Anti-VPN'),
      el('p', { class: 'help' }, 'Repère les VPN, proxys, le réseau Tor et les serveurs loués (d\'où viennent la plupart des bots). En mode « Bloquer », on ne peut pas créer de compte ni entrer en invité avec un VPN ; les membres déjà inscrits qui utilisent un VPN sont signalés à l\'équipe. Pour un membre de confiance : ouvre son profil → « 🕵️ Autoriser son VPN ».'),
      el('div', { class: 'switch' }, el('span', {}, '🕵️ Anti-VPN (clique ensuite sur « Enregistrer les réglages »)'), vpnSel),
      v.seen.length ? el('details', { class: 'vpn-seen' }, el('summary', {}, `Connexions VPN repérées récemment (${v.seen.length})`),
        ...v.seen.map(r => el('div', { class: 'shield-row' }, el('div', {}, el('b', {}, r.ip), el('small', {}, `${r.kind} · ${r.isp || '?'}${r.country ? ' · ' + r.country : ''} · ${fmt(r.checked_at)}`))))) : null,
      el('h4', {}, `🚫 Connexions bloquées (${d.blocked.length})`),
      d.blocked.length ? el('div', { class: 'shield-list' }, ...d.blocked.map(r => el('div', { class: 'shield-row' },
        el('div', {}, el('b', {}, r.ip), el('small', {}, `${r.reason} · ${r.accounts} compte(s) · le ${fmt(r.created_at)}${r.until ? ' · jusqu\'au ' + fmt(r.until) : ''}`)),
        el('button', { class: 'btn btn-sm', onclick: () => { if (confirm(`Débloquer ${r.ip} ? Les comptes bloqués par le bouclier depuis cette connexion seront aussi débloqués.`)) run(() => api('/api/admin/shield/unblock', { method: 'POST', body: { ip: r.ip, unbanAccounts: true } }), 'Connexion débloquée').then(load); } }, '↺ Débloquer'))))
        : el('p', { class: 'help' }, 'Aucune connexion bloquée pour le moment 👍')].filter(Boolean));
  };
  load();
  return box;
}

// ---------- Site (super-admin) : tout le contenu modifiable ----------
async function site() {
  const { site: s } = await api('/api/site');
  const input = (key, max, ph) => el('input', { class: 'input', maxlength: max, value: s[key] || '', placeholder: ph || '' });
  const area = (key, rows) => el('textarea', { class: 'input', rows, style: 'font-family:inherit' }, s[key] || '');
  const name = input('siteName', 40), domain = input('siteDomain', 60), title = input('heroTitle', 120), footer = input('footerText', 120);
  const heroText = area('heroText', 3);
  const colors = ['colorViolet', 'colorRose', 'colorGold'].map(k => el('input', { type: 'color', value: s[k] || '#8b6cff', class: 'color-input', style: 'width:56px;height:40px' }));
  const maxAcc = el('input', { class: 'input', type: 'number', min: 0, max: 20, value: s.maxAccounts, style: 'max-width:100px' });
  const permColor = el('input', { type: 'color', value: s.colorRoomPerm || '#4fb3ff', class: 'color-input', style: 'width:56px;height:40px' });
  const tempColor = el('input', { type: 'color', value: s.colorRoomTemp || '#ffb547', class: 'color-input', style: 'width:56px;height:40px' });
  const roomPreview = el('div', { class: 'room-color-preview' });
  const drawRoomPreview = () => roomPreview.replaceChildren(
    el('span', { style: `color:${permColor.value}` }, '📌 Général (permanent)'), el('span', { style: `color:${tempColor.value}` }, '⏳ Salon de Lina (temporaire)'));
  [permColor, tempColor].forEach(c => c.addEventListener('input', drawRoomPreview));
  drawRoomPreview();
  // Thème de fête
  let themeMode = s.themeMode || 'auto';
  const themeBox = el('div', { class: 'theme-grid' });
  const drawThemes = () => themeBox.replaceChildren(...[
    ['auto', '📅', 'Automatique', 'Selon la date'], ['none', '🚫', 'Aucun', 'Thème normal'],
    ...Object.entries(LC.SEASONS).map(([k, t]) => [k, t.icon, t.label, 'Toujours actif']),
  ].map(([k, icon, label, sub]) => el('button', {
    type: 'button', class: 'theme-card' + (themeMode === k ? ' active' : ''),
    style: LC.SEASONS[k] ? `--t1:${LC.SEASONS[k].colors[0]};--t2:${LC.SEASONS[k].colors[1]};--t3:${LC.SEASONS[k].colors[2]}` : '',
    onclick: () => { themeMode = k; drawThemes(); LC.applySeason(k === 'auto' ? s.theme : k === 'none' ? '' : k); },
  }, el('span', { class: 'theme-ico' }, icon), el('b', {}, label), el('small', {}, sub))));
  drawThemes();
  const editor = (key, label) => {
    const ta = area(key, 16);
    const prev = el('div', { class: 'page-content rich-preview' });
    const draw = () => prev.replaceChildren(LC.richText(ta.value));
    ta.addEventListener('input', draw); draw();
    return { ta, box: el('div', { class: 'panel' }, el('h2', {}, label),
      el('p', { class: 'help', style: 'margin:0 0 10px' }, 'Mise en forme : « # Titre », « ## Sous-titre », « - élément de liste », « **gras** ». Les liens sont cliquables.'),
      el('div', { class: 'rich-editor' }, ta, prev)) };
  };
  const hist = editor('historyContent', '📖 Page « Notre histoire »');
  const rules = editor('rulesContent', '📜 Page « Règlement »');
  const save = async () => {
    const body = {
      siteName: name.value, siteDomain: domain.value, heroTitle: title.value, heroText: heroText.value, footerText: footer.value,
      colorViolet: colors[0].value, colorRose: colors[1].value, colorGold: colors[2].value, maxAccounts: maxAcc.value, theme: themeMode,
      colorRoomPerm: permColor.value, colorRoomTemp: tempColor.value,
      historyContent: hist.ta.value, rulesContent: rules.ta.value,
    };
    const { site: saved } = await run(() => api('/api/admin/site', { method: 'PUT', body }), 'Site mis à jour pour tout le monde');
    LC.applySite(saved);
    try { localStorage.setItem('lc_site', JSON.stringify(saved)); } catch (e) {}
  };
  colors.forEach((c, i) => c.addEventListener('input', () => document.documentElement.style.setProperty(['--violet', '--rose', '--gold'][i], c.value)));
  page.replaceChildren(...header('🌐 Site', 'Réservé au super-admin : modifie le nom, les textes, les couleurs, l\'histoire et le règlement du site.'),
    el('div', { class: 'panel' }, el('h2', {}, '🏷️ Identité'),
      el('div', { class: 'row' }, el('div', { class: 'field' }, el('label', {}, 'Nom du site'), name), el('div', { class: 'field' }, el('label', {}, 'Nom de domaine'), domain)),
      el('div', { class: 'field' }, el('label', {}, 'Grand titre de l\'accueil (mets un mot entre *étoiles* pour le colorer)'), title),
      el('div', { class: 'field' }, el('label', {}, 'Texte de présentation de l\'accueil'), heroText),
      el('div', { class: 'field' }, el('label', {}, 'Texte du bas de page'), footer)),
    el('div', { class: 'panel' }, el('h2', {}, '🎉 Thème de fête'),
      el('p', { class: 'help', style: 'margin:0 0 12px' }, `En automatique : 🍂 Automne-Hiver (feuilles et flocons) du 22 sept. au 30 nov., ❄️ Hiver du 4 janv. au 20 mars (hors Saint-Valentin), 🎄 Noël du 1er au 26 déc., 🎆 Nouvel An du 27 déc. au 3 janv., 💘 Saint-Valentin du 10 au 15 févr., 🐣 Pâques (3 jours avant à 1 jour après). Thème actif aujourd'hui : ${s.theme ? LC.SEASONS[s.theme].icon + ' ' + LC.SEASONS[s.theme].label : 'aucun'}. Les couleurs du thème remplacent les couleurs du site pendant la fête.`),
      themeBox),
    el('div', { class: 'panel' }, el('h2', {}, '🎨 Couleurs du site'),
      el('div', { class: 'toolbar' }, ...['Couleur 1', 'Couleur 2', 'Couleur 3'].map((l, i) => el('label', { style: 'display:flex;gap:8px;align-items:center' }, colors[i], l)),
        el('button', { class: 'btn btn-sm', onclick: () => { ['#8b6cff', '#ff5fa2', '#ffb547'].forEach((c, i) => { colors[i].value = c; colors[i].dispatchEvent(new Event('input')); }); } }, '↺ Couleurs d\'origine')),
      el('div', { class: 'grad-preview' }, 'Aperçu du dégradé')),
    el('div', { class: 'panel' }, el('h2', {}, '🏠 Couleur des noms de salons'),
      el('div', { class: 'toolbar' },
        el('label', { style: 'display:flex;gap:8px;align-items:center' }, permColor, '📌 Salons permanents'),
        el('label', { style: 'display:flex;gap:8px;align-items:center' }, tempColor, '⏳ Salons temporaires')),
      roomPreview),
    el('div', { class: 'panel' }, el('h2', {}, '👥 Comptes'),
      el('div', { class: 'switch' }, el('span', {}, 'Nombre maximum de comptes par personne (même appareil ou même connexion) — 0 = illimité'), maxAcc)),
    hist.box, rules.box,
    el('div', { class: 'save-bar' }, el('button', { class: 'btn btn-primary', onclick: save }, '💾 Enregistrer tout le site')));
}

// ---------- Journal ----------
// ---------- Sauvegardes (super-admin) ----------
async function backups() {
  const info = await api('/api/admin/backup/info');
  const roleCount = r => info.counts[r] || 0;
  const file = el('input', { type: 'file', accept: '.json,application/json', class: 'hidden' });
  const optRoles = el('input', { type: 'checkbox', checked: true });
  const optSettings = el('input', { type: 'checkbox' });
  const result = el('div', {});
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    result.replaceChildren(el('p', { class: 'help' }, '⏳ Restauration en cours…'));
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.users)) throw new Error('Ce fichier n\'est pas une sauvegarde des membres');
      if (!confirm(`Restaurer ${data.users.length} membre(s) depuis ce fichier ?`)) { result.replaceChildren(); return; }
      const { report } = await api('/api/admin/backup/import', { method: 'POST', body: { users: data.users, settings: data.settings, options: { roles: optRoles.checked, settings: optSettings.checked } } });
      result.replaceChildren(el('div', { class: 'backup-ok' },
        el('b', {}, '✅ Restauration terminée'),
        el('div', {}, `✨ ${report.created} compte(s) recréé(s) · 🎖️ ${report.updated} rôle(s) remis · ${report.skipped} déjà à jour ou ignoré(s)`),
        el('div', { class: 'help' }, 'Les membres restaurés se connectent avec leur pseudo et leur mot de passe habituels.')));
      toast('✅ Sauvegarde restaurée');
    } catch (e) { result.replaceChildren(el('p', { class: 'error' }, '❌ ' + e.message)); }
    file.value = '';
  };
  const fmtSize = n => (n > 1048576 ? (n / 1048576).toFixed(1) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko');
  page.replaceChildren(...header('💾 Sauvegardes', 'Garde une copie de tes membres et de leurs rôles, et remets-les en place si besoin.'),
    el('div', { class: 'kpis' },
      el('div', { class: 'kpi' }, el('span', {}, '👤 Membres inscrits'), el('b', {}, info.total)),
      el('div', { class: 'kpi' }, el('span', {}, '👑 Super-admins'), el('b', {}, roleCount('superadmin'))),
      el('div', { class: 'kpi' }, el('span', {}, '🛡️ Admins'), el('b', {}, roleCount('admin'))),
      el('div', { class: 'kpi' }, el('span', {}, '🎖️ Modérateurs'), el('b', {}, roleCount('moderator')))),
    el('div', { class: 'panel' }, el('h2', {}, '⬇️ Télécharger une sauvegarde'),
      el('p', { class: 'help', style: 'margin:0 0 12px' }, 'Le fichier contient tous les membres inscrits avec leur rôle, leur profil et leur mot de passe (chiffré : personne ne peut le lire). Garde-le précieusement, ne le partage pas.'),
      el('div', { class: 'toolbar' },
        el('a', { class: 'btn btn-primary', href: '/api/admin/backup/users', download: '' }, '👥 Membres + rôles (.json)'),
        el('a', { class: 'btn', href: '/api/admin/backup/db', download: '' }, '🗄️ Sauvegarde complète (.db)')),
      el('p', { class: 'help', style: 'margin:8px 0 0' }, 'La sauvegarde complète contient tout (messages, salons, scores…) : utile pour déménager le site sur un autre serveur.')),
    el('div', { class: 'panel' }, el('h2', {}, '⬆️ Restaurer les membres'),
      el('p', { class: 'help', style: 'margin:0 0 10px' }, 'Choisis un fichier « sauvegarde-membres-….json ». Les comptes manquants sont recréés ; les comptes déjà présents ne sont pas touchés (sauf leur rôle si tu coches la case).'),
      el('label', { class: 'switch' }, el('span', {}, '🎖️ Remettre les rôles (super-admin, admin, modérateur)'), optRoles),
      el('label', { class: 'switch' }, el('span', {}, '🌐 Restaurer aussi les réglages du site (nom, textes, règlement, couleurs…)'), optSettings),
      el('button', { class: 'btn btn-primary', style: 'margin-top:12px', onclick: () => file.click() }, '📂 Choisir le fichier de sauvegarde'),
      file, result),
    el('div', { class: 'panel' }, el('h2', {}, '🕒 Sauvegardes automatiques du serveur'),
      el('p', { class: 'help', style: 'margin:0 0 10px' }, 'Le site fait une sauvegarde tout seul chaque jour et garde les 14 derniers jours. ⚠️ Elles sont sur le serveur : si le serveur est effacé (ex. Render gratuit), elles disparaissent aussi. Télécharge régulièrement une copie sur ton ordinateur.'),
      info.auto.length ? el('div', { class: 'table-wrap' }, el('table', {},
        el('thead', {}, el('tr', {}, ...['Fichier', 'Taille', 'Date', ''].map(h => el('th', {}, h)))),
        el('tbody', {}, ...info.auto.map(a => el('tr', {}, el('td', {}, a.name.endsWith('.json') ? '👥 ' + a.name : '🗄️ ' + a.name), el('td', {}, fmtSize(a.size)), el('td', {}, LC.date(a.date)),
          el('td', {}, el('a', { class: 'btn btn-sm', href: '/api/admin/backup/auto/' + encodeURIComponent(a.name), download: '' }, '⬇️')))))))
        : el('p', { class: 'empty' }, 'La première sauvegarde automatique sera faite quelques secondes après le démarrage du site.')));
}

// ---------- Logs : tout ce qui se passe sur le site (accès staff) ----------
const LOG_LABELS = {
  ban: '⛔ Bannissement', unban: '✅ Débannissement', kick: '👢 Expulsion', mute: '🔇 Mute', unmute: '🔊 Parole rendue', warn: '⚠️ Avertissement', warn_cancel: '✅ Avertissement annulé',
  role: '🎖️ Rôle', delete_user: '🗑 Compte supprimé', profile_reset: '🧹 Profil réinitialisé', broadcast: '📢 Annonce',
  report_open: '⚠️ Signalement rouvert', report_closed: '✅ Signalement traité', report_new: '🚨 Nouveau signalement',
  message_delete: '🗑 Message supprimé', room_clear: '🧹 Salon vidé',
  register: '✨ Inscription', login: '🔑 Connexion', logout: '🚪 Déconnexion', guest: '🎭 Invité', admin_auto: '👑 Super-admin', profile_update: '🖼️ Profil modifié', account_limit: '🚫 Limite de comptes',
  room_create: '🏠 Salon créé', room_edit: '✏️ Salon modifié', room_delete: '🗑 Salon supprimé', room_kick: '🚪 Exclusion de salon', room_invite: '🎟️ Invitation', room_private: '🔒 Salon fermé/ouvert', room_background: '🖼️ Fond de salon',
  voice_join: '🎙️ Vocal', call: '📞 Appel',
  settings: '⚙️ Réglages', site: '🌐 Site', station_create: '📻 Radio ajoutée', station_edit: '📻 Radio modifiée', station_delete: '📻 Radio supprimée', stations_check: '🩺 Radios vérifiées', ghost: '👻 Mode fantôme', staff_code: '🔑 Code staff', admin_login: '🔐 Espace admin', verify_request: '📣 Demande de validation', application: '🙋 Candidature', screenshot: '📸 Capture d\'écran', photo_ok: '📸 Photo vérifiée', photo_refused: '📸 Photo refusée', modbot: '🛡️ Soldat76-Modo', verify: '✅ Douane passée', unverify: '🛂 Renvoyé à la douane', customs: '🛂 Douane', backup: '💾 Sauvegarde',
};
const LOG_TABS = [['all', '📜 Tout'], ['moderation', '🛡️ Modération'], ['messages', '🗑 Messages supprimés'], ['accounts', '👤 Comptes'], ['rooms', '🏠 Salons'], ['voice', '🎙️ Vocal & appels'], ['reports', '🚨 Signalements'], ['system', '⚙️ Système']];
let logsPoll = null;
async function logs() {
  clearInterval(logsPoll);
  let category = 'all', q = '', newest = 0, oldest = 0;
  const list = el('div', { class: 'log-list' });
  const more = el('button', { class: 'btn btn-ghost hidden', style: 'width:100%;margin-top:12px' }, 'Voir plus ancien');
  const tabs = el('div', { class: 'log-tabs' });
  const search = el('input', { class: 'input', placeholder: 'Rechercher un pseudo, un mot…' });
  const live = el('span', { class: 'live-dot' }, '● En direct');

  const row = l => {
    const extra = [];
    if (l.action === 'message_delete' && l.data?.content) {
      extra.push(el('div', { class: 'log-deleted' },
        el('div', { class: 'help' }, `Message de ${l.data.author || '?'} dans ${l.data.room || '?'}${l.data.sentAt ? ' · envoyé le ' + LC.date(l.data.sentAt) : ''}`),
        l.data.kind === 'audio' && l.data.media ? audioPlayerAdmin(l.data.media)
          : l.data.kind === 'image' && l.data.media ? el('div', {}, el('a', { href: l.data.media, target: '_blank' }, el('img', { class: 'log-img', src: l.data.media, alt: '' })), l.data.content !== '🖼️ Photo' ? el('div', { class: 'log-quote' }, l.data.content) : null)
          : el('div', { class: 'log-quote' }, l.data.content)));
    }
    if (l.data?.image) extra.push(el('a', { href: l.data.image, target: '_blank' }, el('img', { class: 'log-img', src: l.data.image, alt: '', loading: 'lazy' })));
    return el('div', { class: 'log-row cat-' + l.category, 'data-id': l.id },
      el('div', { class: 'log-time' }, LC.date(l.createdAt)),
      el('div', { class: 'log-main' },
        el('div', { class: 'log-head' },
          el('span', { class: 'log-tag' }, LOG_LABELS[l.action] || l.action),
          el('button', { class: 'log-actor', title: 'Voir toutes les actions de ' + l.actor, onclick: () => { search.value = l.actor; q = l.actor; load(); } }, l.actor || 'système'),
          l.ip ? el('span', { class: 'log-ip', title: 'Adresse IP (visible par le super-admin uniquement)' }, l.ip) : null),
        l.action === 'message_delete' ? null : el('div', { class: 'log-details' }, l.details),
        ...extra));
  };
  const drawTabs = counts => tabs.replaceChildren(...LOG_TABS.map(([k, label]) => el('button', {
    class: 'choice' + (category === k ? ' active' : ''), onclick: () => { category = k; load(); },
  }, label, k !== 'all' && counts?.[k] ? el('span', { class: 'pill', style: 'margin-left:6px' }, counts[k]) : null)));

  const url = extra => `/api/admin/logs?category=${category}&q=${encodeURIComponent(q)}${extra}`;
  async function load() {
    const d = await api(url(''));
    drawTabs(d.counts);
    list.replaceChildren(...(d.logs.length ? d.logs.map(row) : [el('p', { class: 'empty' }, 'Rien pour le moment')]));
    newest = d.logs[0]?.id || newest;
    oldest = d.logs[d.logs.length - 1]?.id || 0;
    more.classList.toggle('hidden', !d.more);
  }
  more.onclick = async () => {
    const d = await api(url('&before=' + oldest));
    list.append(...d.logs.map(row));
    oldest = d.logs[d.logs.length - 1]?.id || oldest;
    more.classList.toggle('hidden', !d.more);
  };
  let t;
  search.oninput = () => { clearTimeout(t); t = setTimeout(() => { q = search.value.trim(); load(); }, 300); };

  page.replaceChildren(...header('📜 Logs', 'Tout ce qui se passe sur le site : connexions, inscriptions, messages supprimés (avec leur contenu), salons, vocal, appels, sanctions… Gardés 90 jours.'),
    el('div', { class: 'panel' }, el('div', { class: 'toolbar' }, search, live), tabs, list, more));
  await load();
  // Mise à jour en direct
  logsPoll = setInterval(async () => {
    if (!document.body.contains(list)) return clearInterval(logsPoll);
    if (!newest) return;
    try {
      const d = await api(url('&after=' + newest));
      if (!d.logs.length) return;
      if (list.querySelector('.empty')) list.replaceChildren();
      d.logs.slice().reverse().forEach(l => { const r = row(l); r.classList.add('fresh'); list.prepend(r); });
      newest = d.logs[0].id;
      drawTabs(d.counts);
    } catch (e) {}
  }, 4000);
}
function audioPlayerAdmin(url) {
  return el('audio', { controls: true, preload: 'none', src: url, style: 'width:100%;max-width:320px;margin-top:6px' });
}

// ---------- Connexion à l'espace admin ----------
function showAdminLogin() {
  const user = el('input', { class: 'input', name: 'username', required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', placeholder: 'admin' });
  const pass = el('input', { class: 'input', name: 'password', type: 'password', required: true, autocomplete: 'current-password' });
  const err = el('div', { class: 'error' });
  const btn = el('button', { class: 'btn btn-primary', style: 'width:100%' }, 'Se connecter');
  const form = el('form', {}, el('div', { class: 'field' }, el('label', {}, "Nom d'utilisateur"), user),
    el('div', { class: 'field' }, el('label', {}, 'Mot de passe'), pass), err, btn);
  form.onsubmit = async ev => {
    ev.preventDefault(); err.textContent = ''; btn.disabled = true;
    try {
      await api('/api/admin-login', { method: 'POST', body: { username: user.value, password: pass.value } });
      location.reload();
    } catch (x) { err.textContent = x.message; btn.disabled = false; pass.value = ''; pass.focus(); }
  };
  page.replaceChildren(el('div', { class: 'card admin-login' },
    el('div', { class: 'staff-ico' }, '🛡️'), el('h1', {}, 'Espace admin'),
    el('p', { class: 'help center' }, 'Connecte-toi pour gérer les utilisateurs et le site.'),
    form, el('p', { class: 'help center', style: 'margin-top:14px' }, el('a', { href: '/' }, "← Retour à l'accueil"))));
  user.focus();
}

// ---------- Démarrage ----------
(async () => {
  try {
    const d = await api('/api/admin/stats');
    me = d.me; LC.me = me;
  } catch (e) {
    document.getElementById('nav').classList.add('hidden');
    document.querySelector('.admin-layout').classList.add('locked');
    showAdminLogin();
    return;
  }
  api('/api/admin/photos').then(d => setPhotoBadge(d.photos.length + (d.gallery || []).length)).catch(() => {});
  if (isAdmin()) api('/api/admin/pwreq/count').then(d => setPwBadge(d.count)).catch(() => {});
  if (isAdmin()) api('/api/admin/applications').then(d => setAppsBadge(d.applications.filter(a => a.status === 'pending').length)).catch(() => {});
  if (!isAdmin()) document.querySelectorAll('.admin-only').forEach(x => x.remove());
  if (!isSuper()) document.querySelectorAll('.super-only').forEach(x => x.remove());
  go();
})();

// Sur téléphone, les tableaux deviennent des fiches : chaque cellule reçoit le nom de sa colonne
function labelTables(root) {
  root.querySelectorAll('table').forEach(t => {
    const heads = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim());
    if (!heads.length) return;
    t.classList.add('cards-on-mobile');
    t.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => { if (heads[i] && !td.dataset.label) td.dataset.label = heads[i]; }));
  });
}
new MutationObserver(() => labelTables(document.getElementById('page'))).observe(document.getElementById('page'), { childList: true, subtree: true });
