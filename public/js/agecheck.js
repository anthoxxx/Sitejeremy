// The Paradise — 🔞 La vérification par e-mail (code à 4 chiffres) pour entrer dans les salons -18
const AgeCheck = (() => {
  function open(onDone) {
    const me = state.me;
    if (me.isGuest) return toast('🔞 Les salons -18 sont réservés aux membres inscrits');
    if (me.adultOk) return onDone?.();
    const email = el('input', { class: 'input', type: 'email', placeholder: 'ton.adresse@gmail.com', value: me.email || '', autocomplete: 'email' });
    const adult = el('input', { type: 'checkbox' });
    const err = el('small', { class: 'help ag-err' }), info = el('p', { class: 'help' });
    const digits = [0, 1, 2, 3].map(i => el('input', { class: 'ag-d', inputmode: 'numeric', maxlength: 1, autocomplete: i ? 'off' : 'one-time-code', 'aria-label': `Chiffre ${i + 1}` }));
    digits.forEach((d, i) => {
      d.addEventListener('input', () => { d.value = d.value.replace(/\D/g, '').slice(-1); if (d.value && digits[i + 1]) digits[i + 1].focus(); if (digits.every(x => x.value)) check(); });
      d.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Backspace' && !d.value && digits[i - 1]) digits[i - 1].focus(); });
      d.addEventListener('paste', e => { const t = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 4); if (t.length === 4) { e.preventDefault(); t.split('').forEach((c, k) => { digits[k].value = c; }); check(); } });
    });
    const step2 = el('div', { class: 'ag-step2 hidden' }, info, el('div', { class: 'ag-digits' }, ...digits), el('button', { class: 'btn btn-ghost btn-sm', style: 'margin-top:6px', onclick: () => send() }, '🔁 Renvoyer un code'));
    let busy = false;
    async function send() {
      err.textContent = ''; if (busy) return; busy = true;
      try { const r = await api('/api/me/email/code', { method: 'POST', body: { email: email.value } }); info.textContent = `📧 Un code à 4 chiffres vient d'être envoyé à ${r.to} (regarde aussi dans les spams). Écris-le ici :`; step2.classList.remove('hidden'); sendBtn.textContent = '📧 Code envoyé'; digits[0].focus(); }
      catch (e) { err.textContent = e.message; } finally { busy = false; }
    }
    async function check() {
      err.textContent = '';
      if (!adult.checked) { err.textContent = '🔞 Coche « J\'ai 18 ans ou plus » pour continuer'; return; }
      try { await api('/api/me/email/verify', { method: 'POST', body: { code: digits.map(d => d.value).join(''), adult: true } }); state.me.emailVerified = true; state.me.adultOk = true; state.me.email = email.value.trim().toLowerCase() || state.me.email; close(); toast('✅ Adresse e-mail vérifiée : les salons 🔞 te sont ouverts'); onDone?.(); }
      catch (e) { err.textContent = e.message; digits.forEach(d => { d.value = ''; }); digits[0].focus(); }
    }
    const sendBtn = el('button', { class: 'btn btn-primary', style: 'width:100%', onclick: () => send() }, '📧 Recevoir mon code');
    const close = modal(el('div', { class: 'ag-box' }, el('div', { class: 'ag-big' }, '🔞'), el('h3', {}, 'Salon réservé aux adultes'),
      el('p', { class: 'help' }, 'Pour entrer, vérifie ton adresse e-mail : tu vas recevoir un code à 4 chiffres. Ça ne se fait qu\'une seule fois.'),
      el('label', { class: 'ag-label' }, 'Ton adresse e-mail', email),
      el('label', { class: 'ag-adult' }, adult, el('span', {}, 'Je certifie avoir ', el('b', {}, '18 ans ou plus'))),
      sendBtn, step2, err,
      el('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:8px', onclick: () => close() }, 'Annuler')));
  }
  return { open };
})();
window.AgeCheck = AgeCheck;
