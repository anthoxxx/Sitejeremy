// The Paradise — 🍔💧❤️ Les barres de faim, de soif et de santé (affichées dans la Ville et le Paradise Complex)
// Le serveur les fait baisser pendant qu'on joue ; manger, boire et se soigner les remontent.
const Needs = (() => {
  let st = { hunger: 100, thirst: 100, health: 100, sick: '', sickInfo: null, slow: 1 }, loaded = false;
  const bars = new Set();
  const COL = { hunger: '#ff9a3d', thirst: '#38c8ff', health: '#ff3b6a' };
  function bar(extra = '') { const b = el('div', { class: 'nd-bars ' + extra, title: 'Faim, soif et santé de ton personnage' }); bars.add(b); render(); if (!loaded) load(); return b; }
  // 🎯 l'affichage : les barres baissent doucement en continu, clignotent quand c'est bas, et un « +28 🍔 » s'envole quand on mange
  let shown = { hunger: 100, thirst: 100, health: 100 }, lastAt = Date.now();
  function render() {
    for (const b of bars) {
      if (!b.isConnected && b.__seen) { bars.delete(b); continue; } b.__seen = true;
      if (!b.__rows) { b.__rows = {}; const row = (k, ic) => { const fill = el('b', { style: `background:${COL[k]}` }), num = el('em', {}, ''), r = el('div', { class: 'nd-row nd-' + k }, el('span', {}, ic), el('i', {}, fill), num); b.__rows[k] = { r, fill, num }; return r; };
        b.replaceChildren(row('hunger', '🍔'), row('thirst', '💧'), row('health', '❤️'), el('div', { class: 'nd-sick hidden' })); }
      for (const k of ['hunger', 'thirst', 'health']) { const R2 = b.__rows[k], v = Math.max(0, Math.min(100, shown[k])); R2.fill.style.width = v + '%'; R2.num.textContent = Math.round(v); R2.r.classList.toggle('low', v < 25); R2.r.classList.toggle('crit', v < 10); }
      const sk = b.querySelector('.nd-sick'); sk.classList.toggle('hidden', !st.sick); sk.textContent = st.sick ? `${st.sickInfo?.icon || '🤧'} ${st.sickInfo?.name || ''}` : '';
    }
    mood();
  }
  // l'écran prend la couleur de ce qui manque (bord orange : faim, bleu : soif, rouge : santé)
  let vig = null;
  function mood() {
    const inCity = window.Island?.isOpen?.() || window.Casino?.active?.(); if (!vig) { vig = el('div', { class: 'nd-vig' }); document.body.append(vig); }
    const low = !inCity ? '' : shown.health < 20 ? 'health' : shown.thirst < 15 ? 'thirst' : shown.hunger < 15 ? 'hunger' : '';
    vig.className = 'nd-vig' + (low ? ' on ' + low : '');
  }
  function popup(k, d) { for (const b of bars) { const R2 = b.__rows?.[k]; if (!R2 || !b.isConnected) continue; const p = el('span', { class: 'nd-pop' }, `${d > 0 ? '+' : ''}${Math.round(d)}`); R2.r.append(p); setTimeout(() => p.remove(), 1300); R2.r.classList.add('bump'); setTimeout(() => R2.r.classList.remove('bump'), 500); } }
  // entre deux nouvelles du serveur (chaque minute), on fait baisser doucement à l'écran
  setInterval(() => { const now = Date.now(), dt = (now - lastAt) / 60000; lastAt = now; const inCity = window.Island?.isOpen?.() || window.Casino?.active?.(); if (inCity) { shown.hunger = Math.max(st.hunger - 1.5, shown.hunger - 1.1 * dt * (window.__runFactor || 1)); shown.thirst = Math.max(st.thirst - 2, shown.thirst - 1.6 * dt * (window.__runFactor || 1)); } render(); }, 1000);
  // 🫃 le ventre gargouille quand on a très faim
  setInterval(() => { if (!(window.Island?.isOpen?.()) || shown.hunger > 12 || Math.random() > .5) return; try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(48, t + .8); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.07, t + .1); g.gain.exponentialRampToValueAtTime(.0001, t + .9); const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; o.connect(f).connect(g).connect(AC.destination); o.start(t); o.stop(t + 1); } catch (e) {} }, 40000);
  async function load() { loaded = true; try { set(await api('/api/needs')); } catch (e) {} }
  function set(d) { if (!d) return; for (const k of ['hunger', 'thirst', 'health']) if (d[k] != null) { const diff = d[k] - shown[k]; if (loaded && diff > 3) popup(k, diff); shown[k] = d[k]; } st = { ...st, ...d }; render(); }
  // 🤧 quand on est malade, le personnage tousse de temps en temps (on l'entend, et les autres voient l'émoji)
  let AC = null;
  const cough = () => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); const t = AC.currentTime;
    for (let k = 0; k < 2; k++) { const n = Math.ceil(AC.sampleRate * .18), b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
      const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 500 + k * 150; f.Q.value = 1.2; g.gain.value = .35; s.connect(f).connect(g).connect(AC.destination); s.start(t + k * .26); } } catch (e) {} };
  setInterval(() => {
    if (!st.sick || !st.sickInfo || Math.random() > .5) return;
    const inCity = window.Island?.isOpen?.() && window.Island.kind?.() === 'island', inClub = window.Casino?.active?.();
    if (!inCity && !inClub) return;
    if (st.sickInfo.sound === 'cough') cough();
    if (inClub) socket.emit('cs_emote', st.sickInfo.icon); else socket.emit('island_emote', st.sickInfo.icon);
  }, 25000);
  socket.on('needs', d => { const was = st.sick; set(d); if (d.msg) toast(d.msg); if (d.sick && !was && d.sickInfo?.sound === 'cough') cough(); });
  socket.on('needs_faint', () => { try { window.LC?.confetti?.(['😵', '🚑']); } catch (e) {} });
  socket.on('connect', () => { if (loaded) load(); });
  return { bar, set, slow: () => st.slow || 1, state: () => ({ ...st }) };
})();
window.Needs = Needs;
