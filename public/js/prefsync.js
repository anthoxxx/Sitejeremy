// The Paradise — 💾 les réglages de l'appareil, gardés aussi sur le compte
// Le téléphone du site (sa configuration, sa langue, son code, ses applis et leur ordre, son fond d'écran…), la traduction, la vue de la Ville…
// sont rangés dans la mémoire du navigateur. L'iPhone l'efface parfois (et l'appli posée sur l'écran d'accueil a sa propre mémoire) :
// on en garde donc une copie sur le compte. À la connexion, ce qui manque sur l'appareil revient tout seul, sur le téléphone comme sur le PC.
(() => {
  const ST = () => { try { return typeof state !== 'undefined' ? state : null; } catch (e) { return null; } };
  const SYNC = k => /^(ph_|lc_)[\w.-]{1,48}$/.test(k) && !/^ph_(photos|wallimg|wallimgs|ret_pos)/.test(k) && !/^lc_(dev|hour|prefs_)/.test(k);
  const S = Storage.prototype, set0 = S.setItem, del0 = S.removeItem;
  let ready = false, quiet = false, timer = null; const pend = { set: {}, del: new Set() };
  const flush = () => { timer = null; if (!ready || !ST()?.me || ST().me.isGuest) return; const body = { set: pend.set, del: [...pend.del] }; pend.set = {}; pend.del.clear();
    if (!Object.keys(body.set).length && !body.del.length) return; try { api('/api/me/prefs', { method: 'PUT', body }).catch(() => {}); } catch (e) {} };
  const later = () => { if (!timer) timer = setTimeout(flush, 1500); };
  S.setItem = function (k, v) { set0.call(this, k, v); if (this === window.localStorage && !quiet && SYNC(k)) { pend.set[k] = String(v); pend.del.delete(k); later(); } };
  S.removeItem = function (k) { del0.call(this, k); if (this === window.localStorage && !quiet && SYNC(k)) { pend.del.add(k); delete pend.set[k]; later(); } };
  addEventListener('pagehide', () => { if (timer) { clearTimeout(timer); flush(); } });
  // à la connexion : on remet ce qui manque, et on envoie ce que le compte n'a pas encore
  async function restore() {
    let prefs = {}; try { prefs = (await api('/api/me/prefs')).prefs || {}; } catch (e) { return setTimeout(restore, 15000); }
    let changed = false; quiet = true;
    try { for (const [k, v] of Object.entries(prefs)) { if (!SYNC(k)) continue; if (localStorage.getItem(k) !== v) { set0.call(localStorage, k, v); changed = true; } } } catch (e) {}
    quiet = false;
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (SYNC(k) && !(k in prefs)) pend.set[k] = localStorage.getItem(k); } } catch (e) {}
    ready = true; later();
    if (changed) { try { if (typeof Translator !== 'undefined') Translator.init(); } catch (e) {} }
  }
  const wait = () => { if (ST()?.me && typeof api === 'function') { if (!ST().me.isGuest) restore(); } else setTimeout(wait, 400); };
  wait();
})();
