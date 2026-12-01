// The Paradise — 🛡️ La modération des messages privés
// Réservé au créateur du site et à ceux à qui il donne ce pouvoir (depuis leur profil).
// Les membres en sont prévenus dans chaque conversation privée, et chaque lecture est notée : le créateur voit qui a lu quelle conversation.
// Le créateur du site reste intouchable : ses conversations ne sont visibles que par lui.
const ModPm = (() => {
  const when = t => new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const who = u => el('b', { style: u?.color ? `color:${u.color}` : '' }, u?.username || '?');
  let box = null, close = null;
  function frame(...kids) { box.replaceChildren(el('div', { class: 'mp-head' }, el('h3', {}, '🛡️ Messages privés'), el('button', { class: 'btn btn-sm', onclick: () => close?.() }, '✕')), ...kids); }
  async function list(q = '') {
    const input = el('input', { class: 'input', placeholder: '🔎 Chercher un pseudo…', value: q, maxlength: 30 }), res = el('div', { class: 'mp-list' }, el('p', { class: 'help' }, 'Chargement…'));
    let t = 0; input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => load(input.value), 300); });
    frame(el('p', { class: 'help mp-warn' }, '⚠️ Outil de modération : à utiliser pour la sécurité des membres (harcèlement, menaces, arnaques…). Chaque conversation ouverte est notée dans le journal.'),
      el('div', { class: 'mp-tools' }, input, state.me.devOwner ? el('button', { class: 'btn btn-sm', onclick: () => audit() }, '📝 Journal') : null), res);
    async function load(v) {
      try { const { conversations } = await api('/api/modpm/convs?q=' + encodeURIComponent(v || ''));
        res.replaceChildren(...(conversations.length ? conversations.map(c => el('button', { type: 'button', class: 'mp-conv', onclick: () => thread(c.a.id, c.b.id, input.value) },
          el('div', { class: 'mp-pair' }, LC.avatar(c.a), who(c.a), el('span', {}, '↔'), LC.avatar(c.b), who(c.b)),
          el('small', {}, `${c.n} message${c.n > 1 ? 's' : ''} · ${when(c.last.at)} · ${c.last.from === c.a.id ? c.a.username : c.b.username} : ${c.last.content || '(média)'}`))) : [el('p', { class: 'help' }, 'Aucune conversation')]));
      } catch (e) { res.replaceChildren(el('p', { class: 'help' }, e.message)); }
    }
    load(q); setTimeout(() => input.focus(), 50);
  }
  async function thread(a, b, q) {
    frame(el('p', { class: 'help' }, 'Chargement…'));
    try {
      const d = await api(`/api/modpm/conv/${a}/${b}`);
      const msgs = d.messages.map(m => { const left = m.from === d.a.id, u = left ? d.a : d.b;
        const body = m.kind === 'audio' ? '🎤 Message vocal' : m.kind === 'image' || m.media ? (m.content || '🖼️ Image') : m.content;
        return el('div', { class: 'mp-msg' + (left ? '' : ' right') }, el('small', {}, `${u.username} · ${when(m.createdAt)}${m.editedAt ? ' · modifié' : ''}`), el('div', { class: 'mp-bubble' }, body),
          m.media && m.kind === 'image' ? el('img', { src: m.media, alt: '', class: 'mp-img', loading: 'lazy' }) : null); });
      frame(el('div', { class: 'mp-tools' }, el('button', { class: 'btn btn-sm', onclick: () => list(q) }, '← Retour'), el('div', { class: 'mp-pair' }, LC.avatar(d.a), who(d.a), el('span', {}, '↔'), LC.avatar(d.b), who(d.b)),
        el('button', { class: 'btn btn-sm', onclick: () => openProfile(d.a.id) }, '👤 ' + d.a.username), el('button', { class: 'btn btn-sm', onclick: () => openProfile(d.b.id) }, '👤 ' + d.b.username)),
        el('p', { class: 'help' }, `👀 Lecture seule : ils ne voient pas que tu as lu (leurs messages ne passent pas en « lu »). ${d.messages.length} derniers messages.`),
        el('div', { class: 'mp-thread' }, ...(msgs.length ? msgs : [el('p', { class: 'help' }, 'Aucun message')])));
      box.querySelector('.mp-thread')?.lastElementChild?.scrollIntoView({ block: 'end' });
    } catch (e) { frame(el('button', { class: 'btn btn-sm', onclick: () => list(q) }, '← Retour'), el('p', { class: 'help' }, e.message)); }
  }
  async function audit() {
    try { const d = await api('/api/modpm/audit');
      frame(el('div', { class: 'mp-tools' }, el('button', { class: 'btn btn-sm', onclick: () => list() }, '← Retour')),
        el('p', { class: 'help' }, `🛡️ Ont accès : toi${d.readers.length ? ', ' + d.readers.map(r => r.username).join(', ') : ''}. (Pour donner ou retirer l'accès : bouton sur le profil du membre.)`),
        el('div', { class: 'mp-list' }, ...(d.log.length ? d.log.map(l => el('div', { class: 'mp-log' }, el('b', {}, l.reader), ` a lu ${l.a} ↔ ${l.b}`, el('small', {}, ' · ' + when(l.at)))) : [el('p', { class: 'help' }, 'Personne n\'a encore lu de conversation')])));
    } catch (e) { toast(e.message); }
  }
  function open() { if (!state.me?.canReadPm) return toast('🛡️ Réservé au créateur du site'); box = el('div', { class: 'mp' }); close = modal(box); list(); }
  return { open };
})();
window.ModPm = ModPm;
