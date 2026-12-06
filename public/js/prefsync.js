// The Paradise — 💾 les réglages de l'appareil, gardés aussi sur le compte
// Le téléphone du site (sa configuration, sa langue, son code, ses applis et leur ordre, son fond d'écran…), la traduction, la vue de la Ville…
// sont rangés dans la mémoire du navigateur. L'iPhone l'efface parfois (et l'appli posée sur l'écran d'accueil a sa propre mémoire) :
// on en garde donc une copie sur le compte. À la connexion, ce qui manque sur l'appareil revient tout seul, sur le téléphone comme sur le PC.
(() => {
  const ST = () => { try { return typeof state !== 'undefined' ? state : null; } catch (e) { return null; } };
  const SYNC = k => /^(ph_|lc_)[\w.-]{1,48}$/.test(k) && !/^ph_(photos|wallimg|wallimgs|ret_pos)/.test(k) && !/^lc_(dev|hour|prefs_)/.test(k);
  const S = Storage.prototype, set0 = S.setItem, del0 = S.removeItem, get0 = S.getItem;
  // 📝 les réglages changés sur CET appareil et pas encore bien arrivés sur le compte (gardés même si on ferme la page) :
  // tant qu'ils ne sont pas enregistrés, le compte ne peut pas les écraser avec une vieille version.
  const DK = 'lc_prefs_dirty';
  const dirty = (() => { try { return new Set(JSON.parse(get0.call(localStorage, DK) || '[]')); } catch (e) { return new Set(); } })();
  const keepDirty = () => { try { set0.call(localStorage, DK, JSON.stringify([...dirty])); } catch (e) {} };
  let ready = false, quiet = false, timer = null, sending = false;
  const me = () => ST()?.me && !ST().me.isGuest;
  // on envoie par paquets (le serveur en prend 60 à la fois), et on ne raye un réglage de la liste que s'il n'a pas rechangé entre-temps
  const send = (keys, beacon) => {
    const body = { set: {}, del: [] }; for (const k of keys) { const v = get0.call(localStorage, k); if (v == null) body.del.push(k); else body.set[k] = v; }
    const json = JSON.stringify(body);
    return fetch('/api/me/prefs', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-LC-Pid': window.LC_DEV?.pid || '', 'X-LC-Fp': window.LC_DEV?.fp || '' }, body: json, credentials: 'same-origin', keepalive: beacon && json.length < 60000 })
      .then(r => { if (!r.ok) throw new Error(r.status); for (const k of keys) if ((body.set[k] ?? null) === get0.call(localStorage, k)) dirty.delete(k); keepDirty(); });
  };
  const flush = async (beacon = false) => {
    timer = null; if (!ready || !me() || (sending && !beacon)) return; const all = [...dirty]; if (!all.length) return;
    sending = true;
    // (des paquets de 40 Ko au plus : le serveur refuse les envois trop gros)
    const packs = [[]]; let size = 0;
    for (const k of all) { const n = k.length + (get0.call(localStorage, k)?.length || 0) + 8; if (n > 13000) { dirty.delete(k); continue; } if (packs.at(-1).length >= 60 || size + n > 40000) { packs.push([]); size = 0; } packs.at(-1).push(k); size += n; }
    keepDirty();
    try { for (const p of packs) if (p.length) await send(p, beacon); }
    catch (e) { if (!beacon) timer = setTimeout(flush, 8000); } // pas de réseau : on réessaie un peu plus tard
    finally { sending = false; }
  };
  const later = () => { if (!timer) timer = setTimeout(flush, 700); };
  const mark = k => { dirty.add(k); keepDirty(); later(); };
  S.setItem = function (k, v) { set0.call(this, k, v); if (this === window.localStorage && !quiet && SYNC(k)) mark(k); };
  S.removeItem = function (k) { del0.call(this, k); if (this === window.localStorage && !quiet && SYNC(k)) mark(k); };
  // on quitte la page ou on change d'appli : on envoie tout de suite (même si la page se ferme)
  const now = () => { if (dirty.size) { clearTimeout(timer); flush(true); } };
  addEventListener('pagehide', now);
  document.addEventListener('visibilitychange', () => { if (document.hidden) now(); });
  // à la connexion : on remet ce qui manque (ou ce qui a changé sur un autre appareil), sans toucher à ce qui vient d'être changé ici
  async function restore() {
    let prefs = {}; try { prefs = (await api('/api/me/prefs')).prefs || {}; } catch (e) { return setTimeout(restore, 15000); }
    const changed = []; quiet = true;
    try { for (const [k, v] of Object.entries(prefs)) { if (!SYNC(k) || dirty.has(k)) continue; if (get0.call(localStorage, k) !== v) { set0.call(localStorage, k, v); changed.push(k); } } } catch (e) {}
    quiet = false;
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (SYNC(k) && !(k in prefs)) dirty.add(k); } } catch (e) {}
    keepDirty(); ready = true; later();
    if (changed.length) {
      try { if (typeof Translator !== 'undefined') Translator.init(); } catch (e) {}
      // les néons, la guirlande… s'affichent tout de suite avec les réglages du compte
      try { window.SiteNeon?.apply(); window.SiteNeon?.applyInput(); window.SiteNeon?.applyXmas?.(); } catch (e) {}
      document.dispatchEvent(new CustomEvent('prefs-restored', { detail: changed }));
    }
  }
  const wait = () => { if (ST()?.me && typeof api === 'function') { if (!ST().me.isGuest) restore(); } else setTimeout(wait, 400); };
  wait();
})();
