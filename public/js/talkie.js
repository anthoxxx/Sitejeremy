// The Paradise — 📻 Le talkie-walkie : on choisit un canal (1 à 99) et on maintient le bouton pour parler.
// Tous ceux qui sont sur le même canal entendent le message, avec le petit « bip » d'une vraie radio.
// Le canal est retenu sur cet appareil. Rien n'est enregistré sur le serveur.
const Talkie = (() => {
  let ch = 0, n = 0, rec = null, chunks = [], t0 = 0, stream = null, panel = null, btn = null, log = [], AC = null;
  try { ch = +localStorage.getItem('lc_talkie') || 0; } catch (e) {}
  const beep = (f1, f2) => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); const t = AC.currentTime;
    for (const [f, d] of [[f1, 0], [f2, .09]]) { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.06, t + d + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d + .08); o.connect(g).connect(AC.destination); o.start(t + d); o.stop(t + d + .09); }
    const nb = AC.createBuffer(1, AC.sampleRate * .12, AC.sampleRate), dd = nb.getChannelData(0); for (let i = 0; i < dd.length; i++) dd[i] = (Math.random() * 2 - 1) * .08 * (1 - i / dd.length); const s = AC.createBufferSource(); s.buffer = nb; s.connect(AC.destination); s.start(t + .2); } catch (e) {} };
  function join(c) { socket.emit('talkie_join', c, r => { ch = r?.ch || 0; n = r?.n || 0; try { localStorage.setItem('lc_talkie', ch || ''); } catch (e) {} render(); if (ch) toast(`📻 Tu es sur le canal ${ch}`); }); }
  async function start() {
    if (!ch) return toast('📻 Choisis d\'abord un canal');
    if (rec) return;
    try { stream = stream || await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { return toast('🎤 Autorise le micro pour parler au talkie'); }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
    try { rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined); } catch (e) { return toast('😕 Ton navigateur ne sait pas enregistrer le son'); }
    chunks = []; t0 = Date.now(); rec.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
    rec.onstop = async () => { const ms = Date.now() - t0, b = new Blob(chunks, { type: rec?.mimeType || type || 'audio/webm' }); rec = null; render(); if (ms < 350) return;
      const data = await b.arrayBuffer(); socket.emit('talkie_msg', { data, type: b.type, ms }, r => { if (r?.error) toast(r.error); else { add({ me: true, from: 'Toi', ms }); if (!r.n) toast('📻 Personne d\'autre n\'écoute ce canal pour l\'instant'); } }); };
    rec.start(); beep(900, 1300); render();
    setTimeout(() => { if (rec && Date.now() - t0 > 14500) stop(); }, 15000);
  }
  function stop() { if (!rec) return; try { rec.stop(); } catch (e) { rec = null; } beep(1300, 700); }
  function add(m) { log.unshift({ ...m, at: Date.now() }); log = log.slice(0, 8); render(); }
  socket.on('talkie_msg', m => {
    const url = URL.createObjectURL(new Blob([m.data], { type: m.type })), a = new Audio(url); beep(1200, 800);
    setTimeout(() => a.play().catch(() => toast('🔊 Touche l\'écran pour entendre le talkie')), 250); a.onended = () => URL.revokeObjectURL(url);
    add({ from: m.from, color: m.color, ms: m.ms, url: URL.createObjectURL(new Blob([m.data], { type: m.type })) });
    if (!panel?.isConnected) toast(`📻 ${m.from} (canal ${m.ch}) parle…`);
  });
  socket.on('talkie_count', d => { if (d.ch === ch) { n = d.n; render(); } });
  socket.on('connect', () => { if (ch) socket.emit('talkie_join', ch, r => { n = r?.n || 0; render(); }); });
  // le gros bouton à maintenir (souris, doigt, ou la touche T)
  const ptt = cls => { const b = el('button', { class: cls, title: 'Maintiens pour parler (ou la touche T)' });
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); start(); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => stop()); return b; };
  addEventListener('keydown', e => { if (e.key?.toLowerCase() === 't' && !e.repeat && ch && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && window.Island?.isOpen?.()) start(); });
  addEventListener('keyup', e => { if (e.key?.toLowerCase() === 't') stop(); });
  function render() {
    if (btn) { btn.classList.toggle('on', !!ch); btn.classList.toggle('talk', !!rec); btn.querySelector('b').textContent = ch ? `📻 ${ch}` : '📻 Talkie'; btn.querySelector('small').textContent = rec ? 'Je parle…' : ch ? 'Maintiens' : ''; }
    if (!panel?.isConnected) return;
    const chans = [1, 2, 3, 7, 12, 22, 42, 69, 99];
    panel.replaceChildren(
      el('div', { class: 'tk-head' }, el('b', {}, '📻 Talkie-walkie'), el('button', { class: 'btn btn-sm', onclick: () => panel.remove() }, '✕')),
      el('p', { class: 'help' }, ch ? `Canal ${ch} · ${n} à l'écoute` : 'Choisis un canal, puis maintiens le gros bouton pour parler. Tout le monde sur le même canal t\'entend.'),
      el('div', { class: 'tk-chans' }, ...chans.map(c => el('button', { class: 'btn btn-sm' + (ch === c ? ' btn-primary' : ''), onclick: () => join(c) }, c)),
        el('input', { class: 'input tk-num', type: 'number', min: 1, max: 99, placeholder: '…', onchange: e => join(+e.target.value) }), ch ? el('button', { class: 'btn btn-sm btn-ghost', onclick: () => join(0) }, 'Éteindre') : null),
      (() => { const b = ptt('tk-ptt' + (rec ? ' talk' : '')); b.append(el('span', {}, rec ? '🔴' : '🎙️'), el('b', {}, rec ? 'Je parle…' : 'Maintiens pour parler')); return b; })(),
      el('small', { class: 'help' }, '⌨️ Sur ordinateur : maintiens la touche T'),
      log.length ? el('div', { class: 'tk-log' }, ...log.map(m => el('div', { class: 'tk-m' + (m.me ? ' me' : '') }, el('b', { style: m.color ? `color:${m.color}` : '' }, m.from), el('small', {}, `${Math.max(1, Math.round(m.ms / 1000))} s`), m.url ? el('button', { class: 'btn btn-sm', onclick: () => new Audio(m.url).play() }, '▶️') : null))) : null);
  }
  function open() { if (panel?.isConnected) return panel.remove(); panel = el('div', { class: 'tk-panel' }); (window.Island?.root?.() && window.Island.isOpen() ? window.Island.root() : document.body).append(panel); render(); }
  // le bouton de la Ville : un toucher ouvre le panneau ; maintenir parle tout de suite
  function button() {
    btn = el('button', { class: 'tk-btn', title: 'Talkie-walkie : touche pour choisir le canal, maintiens pour parler' }, el('b', {}, '📻 Talkie'), el('small', {}));
    let held = 0, timer = null;
    btn.addEventListener('pointerdown', e => { held = Date.now(); if (ch) timer = setTimeout(() => start(), 220); });
    const up = () => { clearTimeout(timer); if (rec) return stop(); if (Date.now() - held < 260) open(); };
    btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', () => { clearTimeout(timer); stop(); });
    render(); return btn;
  }
  return { open, button, join, channel: () => ch };
})();
window.Talkie = Talkie;
