// The Paradise — 📲 « Ajouter sur l'écran d'accueil » : en arrivant sur le site, une petite carte propose d'installer The Paradise
// comme une appli (téléphone Android, iPhone, et PC avec Chrome ou Edge). « Plus tard » la cache pendant 7 jours.
(() => {
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  const KEY = 'lc_install_later', WAIT = 7 * 24 * 3600 * 1000;
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const later = () => { try { return Date.now() - (+localStorage.getItem(KEY) || 0) < WAIT; } catch (e) { return false; } };
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const iosSafari = isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Instagram|FBAN|FBAV/.test(ua);
  let prompt = null, card = null, shown = false;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; schedule(); });
  addEventListener('appinstalled', () => { hide(); try { localStorage.setItem(KEY, String(Date.now() + 3650 * 24 * 3600 * 1000)); } catch (e) {} });
  // on attend un peu, et que l'intro vidéo de l'accueil soit terminée
  function schedule() {
    if (shown || installed() || later()) return;
    setTimeout(function tryShow() {
      if (document.body.classList.contains('hv-locked') || document.body.classList.contains('hub-open') || document.documentElement.classList.contains('hv-pre') || document.querySelector('.modal-back')) return setTimeout(tryShow, 2500);
      show();
    }, 4000);
  }
  function hide() { if (!card) return; card.classList.remove('in'); const c = card; card = null; setTimeout(() => c.remove(), 350); }
  function show() {
    if (shown || installed() || later() || (!prompt && !iosSafari)) return;
    shown = true;
    card = document.createElement('div');
    card.className = 'inst-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Installer The Paradise');
    card.innerHTML = `<img src="/img/icon-192.png" alt="" width="56" height="56"><div class="inst-txt"><b>The Paradise</b><small>${matchMedia('(hover: none)').matches ? 'Ajouter sur l\'écran d\'accueil' : 'Installer l\'appli sur ton ordinateur'}</small></div>
      <button type="button" class="inst-go">Installer</button><button type="button" class="inst-later">Plus tard</button>`;
    document.body.append(card);
    requestAnimationFrame(() => requestAnimationFrame(() => card?.classList.add('in')));
    card.querySelector('.inst-later').onclick = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} hide(); };
    card.querySelector('.inst-go').onclick = async () => {
      if (prompt) { prompt.prompt(); const r = await prompt.userChoice.catch(() => null); prompt = null; if (r?.outcome !== 'accepted') try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} hide(); return; }
      // 🍏 sur iPhone, Safari ne sait pas installer tout seul : on explique les 2 gestes
      card.querySelector('.inst-txt').innerHTML = `<b>Sur iPhone</b><small>Touche <span class="inst-share" aria-label="Partager"></span> <b>Partager</b> en bas, puis <b>« Sur l'écran d'accueil »</b> ➕</small>`;
      card.querySelector('.inst-go').remove(); card.querySelector('.inst-later').textContent = 'OK';
    };
  }
  if (iosSafari) schedule();
})();
