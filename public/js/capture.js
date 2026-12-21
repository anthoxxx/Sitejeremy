// The Paradise — alertes « capture d'écran » et « caméra allumée » (comme Snapchat)
// Un site web ne peut repérer que les raccourcis clavier de capture sur ordinateur :
// Impr. écran, Windows + Maj + S, Cmd + Maj + 3 / 4 / 5 sur Mac.
const Capture = {
  last: 0,
  report(how) {
    if (Date.now() - this.last < 3000) return;
    this.last = Date.now();
    const ctx = {};
    if (!(typeof Call !== 'undefined' && Call.id) && state.view?.type === 'pm') ctx.pm = state.view.userId;
    socket.emit('screenshot', { ...ctx, how });
    toast('📸 Capture d\'écran : les personnes concernées ont été prévenues');
  },
};
// 🛡️ La protection contre les captures (tout le monde sauf les super-admins) :
// l'écran devient noir dès qu'on appuie sur Impr. écran ou qu'on commence Win + Maj / Cmd + Maj, l'image copiée est effacée
// du presse-papiers, le site se floute quand on passe sur un outil de capture, on ne peut ni imprimer ni enregistrer les photos.
// (Sur téléphone, un site ne peut pas bloquer le bouton de capture : on prévient quand même quand c'est repéré.)
const Shield = (() => {
  const free = () => state?.me?.role === 'superadmin';
  let box = null, tm = 0;
  const show = (ms = 1800) => { if (free()) return; if (!box) { box = el('div', { class: 'sc-shield' }, el('div', {}, el('b', {}, '🔒 Capture d\'écran bloquée'), el('small', {}, 'Le contenu de The Paradise est protégé'))); document.body.append(box); } box.classList.add('on'); clearTimeout(tm); if (ms) tm = setTimeout(() => box.classList.remove('on'), ms); };
  const hide = () => { clearTimeout(tm); box?.classList.remove('on'); };
  const wipe = () => { if (free()) return; try { navigator.clipboard?.writeText?.('🔒 Capture bloquée par The Paradise').catch(() => {}); } catch (e) {} };
  // le site se floute quand la fenêtre perd la main (outil capture d'écran, enregistreur…) et redevient net dès qu'on revient.
  // Sur téléphone et tablette, on ne floute que quand l'appli passe en arrière-plan (un site ne peut pas bloquer les captures du téléphone).
  // On enlève le flou au moindre signe de retour (toucher, souris, clavier, retour sur l'onglet) : personne ne doit rester coincé derrière.
  const touch = matchMedia('(pointer: coarse)').matches;
  const unblur = () => document.body.classList.remove('sc-blur');
  const inFrame = () => document.activeElement?.tagName === 'IFRAME';
  addEventListener('blur', () => setTimeout(() => { if (!free() && !touch && !inFrame() && !document.hasFocus()) document.body.classList.add('sc-blur'); }, 120));
  setInterval(() => { document.body.classList.toggle('sc-admin', free()); if (document.body.classList.contains('sc-blur') && !document.hidden && (document.hasFocus() || inFrame() || touch)) unblur(); }, 1000);
  addEventListener('focus', unblur);
  for (const ev of ['pointerdown', 'pointermove', 'touchstart', 'keydown', 'wheel', 'pageshow']) addEventListener(ev, unblur, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (!free()) document.body.classList.add('sc-blur'); } else setTimeout(unblur, 150); });
  // pas de clic droit « Enregistrer l'image » ni de glisser-déposer sur les photos et les vidéos
  document.addEventListener('contextmenu', e => { if (!free() && e.target.closest?.('img, video, canvas')) e.preventDefault(); });
  document.addEventListener('dragstart', e => { if (!free() && e.target.closest?.('img, video')) e.preventDefault(); });
  // pas d'impression (Ctrl + P)
  addEventListener('beforeprint', () => { if (!free()) document.body.classList.add('sc-noprint'); });
  addEventListener('afterprint', () => document.body.classList.remove('sc-noprint'));
  return { show, hide, wipe, free };
})();
document.addEventListener('keyup', e => {
  if (e.key === 'PrintScreen' || e.code === 'PrintScreen') { Shield.show(); Shield.wipe(); setTimeout(Shield.wipe, 300); Capture.report('impr'); }
  if (!e.metaKey && !e.shiftKey) setTimeout(() => Shield.hide(), 600);
});
document.addEventListener('keydown', e => {
  if (e.key === 'PrintScreen' || e.code === 'PrintScreen') { Shield.show(); return Capture.report('impr'); }
  // Win + Maj ou Cmd + Maj : l'écran devient noir tout de suite (avant le S / 3 / 4 / 5 de la capture)
  if (e.metaKey && e.shiftKey) Shield.show(4000);
  // Mac : Cmd + Maj + 3 / 4 / 5 · Windows : Win + Maj + S
  if (e.metaKey && e.shiftKey && ['Digit3', 'Digit4', 'Digit5', 'KeyS'].includes(e.code)) { Shield.wipe(); Capture.report('raccourci'); }
  if ((e.ctrlKey || e.metaKey) && e.key?.toLowerCase() === 'p' && !Shield.free()) { e.preventDefault(); toast('🔒 L\'impression est désactivée sur The Paradise'); }
});

// Quelqu'un a fait une capture de notre conversation privée
socket.on('screenshot_alert', ({ from, username }) => {
  // La notification (cloche + message) arrive déjà ; on ajoute juste une ligne dans la conversation ouverte
  if (state.view?.type === 'pm' && state.view.userId === from) addSys(`📸 ${username} a fait une capture d'écran`);
});
// Pendant un appel : capture d'écran ou caméra allumée par l'autre personne
socket.on('call_notice', ({ callId, text }) => {
  if (typeof Call === 'undefined' || callId !== Call.id) return;
  ding();
  toast(text);
  const ui = Call.ui;
  if (ui) {
    const n = el('div', { class: 'call-notice' }, text);
    ui.append(n);
    setTimeout(() => n.remove(), 5000);
  }
});
// Caméra allumée dans le vocal du salon où l'on se trouve
socket.on('cam_alert', ({ room, userId, username }) => {
  if (userId === state.me?.id) return;
  if (state.view?.type === 'room' && state.view.slug === room) toast(`📷 ${username} a allumé sa caméra`);
});
