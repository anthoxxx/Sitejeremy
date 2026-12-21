// The Paradise — chat vocal dans les salons (WebRTC, connexions directes entre participants)
// ---------- Volume réglable de 0 à 200 % (au-delà de 100 % le son est amplifié) ----------
// Si le navigateur bloque l'amplificateur (iPhone, onglet pas encore touché…), le son passe
// directement par l'élément audio : on n'a jamais de silence, seulement pas d'amplification.
function volumeChain(audioEl, stream) {
  const chain = { gain: null, src: null, v: 1 };
  const ctx = Voice.audioCtx();
  if (ctx) {
    try {
      chain.src = ctx.createMediaStreamSource(stream);
      chain.gain = ctx.createGain();
      chain.src.connect(chain.gain).connect(ctx.destination);
    } catch (e) { chain.gain = null; }
  }
  chain.set = v => {
    chain.v = v;
    const amp = chain.gain && ctx && ctx.state === 'running';
    if (amp) { chain.gain.gain.value = v; audioEl.muted = true; }
    else {
      if (chain.gain) chain.gain.gain.value = 0;
      audioEl.muted = v === 0; audioEl.volume = Math.max(0, Math.min(1, v));
      audioEl.play().catch(() => Voice.needUnlock());
    }
  };
  chain.close = () => { try { chain.src?.disconnect(); chain.gain?.disconnect(); } catch (e) {} };
  return chain;
}
const loadNum = (k, d) => { try { const v = parseFloat(localStorage.getItem(k)); return Number.isFinite(v) ? v : d; } catch (e) { return d; } };
const pct = v => Math.round(v * 100) + ' %';

const Voice = {
  master: loadNum('lc_voice_vol', 1),   // volume général du vocal
  userVols: (() => { try { return JSON.parse(localStorage.getItem('lc_user_vol') || '{}'); } catch (e) { return {}; } })(), // volume par personne
  slug: null,          // salon dont on est dans le vocal
  stream: null,        // notre micro
  peers: new Map(),    // socketId -> { pc, audio, chain, pending }
  muted: false,
  deaf: false,
  ice: null,
  meters: new Map(),   // clé -> analyseur de volume (pour l'effet "parle")
  ctx: null,
  joining: false,
  cam: null,           // piste vidéo de notre caméra (null = caméra coupée)
  listening: false,    // on écoute seulement (sans micro)
  camBlocked: new Set(),  // personnes (userId) à qui je ne partage pas ma caméra
  blockedMe: new Set(),   // caméras (socketId) qui ne me sont pas partagées
  camViewers: [],         // qui regarde ma caméra en ce moment
  camAsk: (() => { try { return localStorage.getItem('lc_camask') !== '0'; } catch (e) { return true; } })(), // 🔒 demander la permission avant qu'on voie ma caméra
  camAllowed: new Set(),  // personnes (userId) qui ont eu ma permission
  askMe: new Set(),       // caméras (socketId) qu'il faut demander à voir
  camAsked: new Set(),    // caméras (socketId) à qui j'ai déjà demandé
  peerUsers: new Map(),   // socketId -> userId des personnes du vocal
  relayTo: new Set(),  // personnes à qui on envoie notre voix par le site (connexion directe impossible)
  relayProc: null,
  autoListen: (() => { try { return localStorage.getItem('lc_autolisten') === '1'; } catch (e) { return false; } })(),
  autoGhost: (() => { try { return localStorage.getItem('lc_autoghost') === '1'; } catch (e) { return false; } })(), // 🕵️ staff : écoute invisible en ouvrant un salon
  ghost: false,   // j'écoute en invisible (staff)
  forced: false,  // 🔴 mon micro a été coupé par le staff
  facing: 'user',      // caméra avant / arrière (téléphone)

  // listen = true : écouter le vocal sans micro
  async join(listen = false, ghost = false) {
    if (this.joining || state.view?.type !== 'room') return;
    window.ProxVoice?.stop(true); // un seul vocal à la fois
    if (!listen && state.view.slug !== 'douane' && !mediaOk('voice')) return askVerify('voice');
    this.unlock(); // tout de suite, pendant le clic : sinon le navigateur bloque le son
    if (!window.RTCPeerConnection || (!listen && !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)))
      return toast('🎤 Le vocal nécessite un navigateur récent et un site en https');
    if (this.slug) this.leave();
    this.joining = true;
    renderVoice();
    if (!listen) {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        this.joining = false; renderVoice();
        return toast('🎤 Accès au micro refusé : autorise le micro dans ton navigateur');
      }
    }
    if (!this.ice) {
      try { this.ice = (await Promise.race([api('/api/ice'), new Promise((_, no) => setTimeout(() => no(new Error('lent')), 6000))])).iceServers; } catch (e) { this.ice = [{ urls: 'stun:stun.l.google.com:19302' }]; }
    }
    const slug = state.view?.slug;
    // ⏱️ si le serveur ne répond pas (connexion qui saute), on ne reste pas coincé sur « connexion au vocal… »
    let answered = false;
    const guard = setTimeout(() => { if (answered) return; answered = true; this.joining = false; this.stopLocal(); renderVoice(); toast('🎤 Le vocal ne répond pas : vérifie ta connexion et réessaie'); socket.emit('voice_leave'); }, 12000);
    socket.emit('voice_join', ghost ? { listen: true, ghost: true } : listen ? { listen: true } : null, res => {
      if (answered) { if (res && !res.error) socket.emit('voice_leave'); return; } // réponse trop tardive : on ressort proprement
      answered = true; clearTimeout(guard);
      this.joining = false;
      if (!res || res.error) { this.stopLocal(); renderVoice(); return res?.needVoice ? askVerify('voice') : toast(res ? res.error : 'Erreur vocal'); }
      this.slug = slug;
      this.listening = listen || ghost;
      this.ghost = !!ghost; this.ghostVisible = !!ghost && !res.invisible;
      this.muted = listen || ghost;
      this.forced = !!res.forced;
      if (this.forced) { this.muted = true; this.stream?.getAudioTracks().forEach(t => { t.enabled = false; }); socket.emit('voice_mute', true); toast('🔴 Les micros sont coupés par le staff pour le moment : tu es bien dans le vocal, tu entends tout'); }
      this.audioCtx();
      if (this.stream) this.meter('me', this.stream);
      this.camBlocked = new Set(res.camBlocked || []);
      res.peers.forEach(p => this.peerUsers.set(p.socketId, p.userId));
      res.peers.forEach(p => this.createPeer(p.socketId, true));
      renderVoice();
    });
  },

  leave(notify = true) {
    try { window.VoiceCap?.onLeave(); } catch (e) {}
    if (notify && this.slug) socket.emit('voice_leave');
    if (this.cam) { this.cam.stop(); this.cam = null; }
    for (const id of [...this.peers.keys()]) this.closePeer(id);
    this.relayTo.clear();
    this.stopRelayCapture();
    this.stopLocal();
    this.slug = null;
    this.listening = false; this.ghost = false; this.forced = false;
    this.camViewers = []; this.blockedMe = new Set(); this.askMe = new Set(); this.camAsked = new Set(); this.camAllowed = new Set(); lastWatch = '';
    this.joining = false;
    renderVoice();
  },
  setAutoGhost(on) {
    this.autoGhost = on;
    try { localStorage.setItem('lc_autoghost', on ? '1' : '0'); } catch (e) {}
    if (on) maybeAutoListen();
    renderVoice();
  },
  setAutoListen(on) {
    this.autoListen = on;
    try { localStorage.setItem('lc_autolisten', on ? '1' : '0'); } catch (e) {}
    renderVoice();
  },

  stopLocal() {
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.unmeter('me');
  },

  createPeer(id, initiator) {
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    const audio = new Audio();
    audio.autoplay = true;
    audio.muted = this.deaf;
    const p = { pc, audio, chain: Promise.resolve(), pending: [], videoSender: null, videoStream: null };
    this.peers.set(id, p);
    if (this.stream) this.stream.getTracks().forEach(t => pc.addTrack(t, this.stream));
    else if (initiator) pc.addTransceiver('audio', { direction: 'recvonly' }); // auditeur : on reçoit seulement
    // Un canal vidéo est toujours prévu : allumer la caméra n'a pas besoin de renégocier
    if (initiator) { p.videoSender = pc.addTransceiver('video', { direction: 'sendrecv' }).sender; this.applyCamBlocks(); } /* même sans micro, on peut montrer sa caméra */
    pc.onicecandidate = e => { if (e.candidate) socket.emit('voice_signal', { to: id, data: { candidate: e.candidate } }); };
    pc.ontrack = e => {
      if (e.track.kind === 'video') {
        p.videoStream = new MediaStream([e.track]);
        renderVideoGrid();
        return;
      }
      const stream = e.streams[0] || new MediaStream([e.track]);
      audio.srcObject = stream;
      audio.play().catch(() => this.needUnlock());
      p.vol?.close();
      p.vol = volumeChain(audio, stream);
      this.applyVolumes();
      this.meter(id, stream);
    };
    // Pas connecté au bout de 7 s : le son passera par le site
    p.relayTimer = setTimeout(() => { if (this.peers.get(id) === p && pc.connectionState !== 'connected') this.useRelay(id); }, 7000);
    pc.onconnectionstatechange = () => {
      p.state = pc.connectionState;
      if (pc.connectionState === 'connected') clearTimeout(p.relayTimer);
      renderVoice();
      if (pc.connectionState !== 'failed') return;
      // Nouvel essai de connexion (une fois), puis message clair
      if (initiator && !p.restarted) {
        p.restarted = true;
        p.chain = p.chain.then(async () => {
          pc.restartIce?.();
          await pc.setLocalDescription(await pc.createOffer({ iceRestart: true }));
          socket.emit('voice_signal', { to: id, data: { sdp: pc.localDescription } });
        }).catch(() => {});
        return;
      }
      this.useRelay(id);
    };
    if (initiator) {
      p.chain = p.chain.then(async () => {
        await pc.setLocalDescription(await pc.createOffer());
        socket.emit('voice_signal', { to: id, data: { sdp: pc.localDescription } });
      }).catch(e => console.warn('vocal', e));
    }
    return p;
  },

  closePeer(id) {
    const p = this.peers.get(id);
    if (!p) return;
    try { p.pc.close(); } catch (e) {}
    clearTimeout(p.relayTimer);
    try { p.relayGain?.disconnect(); } catch (e) {}
    this.relayTo.delete(id);
    p.vol?.close();
    p.audio.srcObject = null;
    this.peers.delete(id);
    this.unmeter(id);
  },

  signal(from, data) {
    if (!this.slug || (!this.stream && !this.listening)) return;
    const p = this.peers.get(from) || this.createPeer(from, false);
    p.chain = p.chain.then(async () => {
      if (data.sdp) {
        await p.pc.setRemoteDescription(data.sdp);
        for (const c of p.pending) await p.pc.addIceCandidate(c).catch(() => {});
        p.pending = [];
        if (data.sdp.type === 'offer') {
          const t = p.pc.getTransceivers().find(x => x.receiver.track && x.receiver.track.kind === 'video');
          if (t) { t.direction = 'sendrecv'; p.videoSender = t.sender; this.applyCamBlocks(); }
          await p.pc.setLocalDescription(await p.pc.createAnswer());
          socket.emit('voice_signal', { to: from, data: { sdp: p.pc.localDescription } });
        }
      } else if (data.candidate) {
        if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.candidate).catch(() => {});
        else p.pending.push(data.candidate);
      }
    }).catch(e => console.warn('vocal', e));
  },

  toggleMute() {
    if (this.forced && this.muted) return toast('🔴 Ton micro a été coupé par le staff : il sera rendu quand ça se sera calmé');
    this.muted = !this.muted;
    if (this.stream) this.stream.getAudioTracks().forEach(t => { t.enabled = !this.muted; });
    socket.emit('voice_mute', this.muted);
    renderVoice();
  },

  async toggleCam() {
    if (!this.cam && this.slug !== 'douane' && !mediaOk('cam')) return askVerify('cam');
    if (this.cam) {
      this.cam.stop();
      this.cam = null;
      this.camAllowed = new Set();
      this.applyCamBlocks();
      socket.emit('voice_video', { on: false, ask: this.camAsk });
      this.camViewers = [];
      renderVoice(); renderVideoGrid();
      return;
    }
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: this.facing, width: { ideal: 640 }, height: { ideal: 480 } } });
      this.cam = st.getVideoTracks()[0];
    } catch (e) { return toast('📷 Accès à la caméra refusé ou aucune caméra trouvée'); }
    this.applyCamBlocks();
    socket.emit('voice_video', { on: true, ask: this.camAsk });
    // 🎧 sans micro : on se connecte aussi aux autres auditeurs pour qu'ils voient la caméra
    if (this.listening) for (const p of state.voice.get(this.slug) || []) if (p.socketId !== socket.id && !this.peers.has(p.socketId)) { this.peerUsers.set(p.socketId, p.userId); this.createPeer(p.socketId, true); }
    renderVoice(); renderVideoGrid();
  },
  setCamAsk(on) {
    this.camAsk = !!on;
    try { localStorage.setItem('lc_camask', on ? '1' : '0'); } catch (e) {}
    if (this.cam) socket.emit('voice_video', { on: true, ask: this.camAsk });
    this.applyCamBlocks(); renderVoice();
  },
  // 🔒 répondre à une demande « voir ta caméra »
  answerCam(userId, ok) {
    socket.emit('cam_answer', { userId, ok }, r => {
      if (r?.error) return toast(r.error);
      this.camAllowed = new Set(r.allowed || []);
      this.applyCamBlocks();
    });
  },
  requestCam(ownerSocket) {
    socket.emit('cam_request', ownerSocket, r => {
      if (r?.error) return toast(r.error);
      this.camAsked.add(ownerSocket); renderVideoGrid();
      if (!r.already) toast('📷 Demande envoyée : on attend sa réponse…');
    });
  },
  async switchCam() {
    if (!this.cam) return;
    this.facing = this.facing === 'user' ? 'environment' : 'user';
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: this.facing, width: { ideal: 640 }, height: { ideal: 480 } } });
      const old = this.cam;
      this.cam = st.getVideoTracks()[0];
      this.applyCamBlocks(true);
      old.stop();
      renderVideoGrid();
    } catch (e) { toast('📷 Impossible de changer de caméra'); }
  },

  // Envoie ma caméra à chaque personne du vocal, sauf à celles à qui je ne la partage pas
  applyCamBlocks(force = false) {
    for (const [id, p] of this.peers) {
      if (!p.videoSender) continue;
      const uid = this.peerUsers.get(id);
      const ok = uid && !this.camBlocked.has(uid) && (!this.camAsk || this.camAllowed.has(uid));
      const track = this.cam && ok ? this.cam : null;
      if (!force && p.sentTrack === track) continue;
      p.sentTrack = track;
      p.videoSender.replaceTrack(track).catch(() => {});
    }
  },
  async setCamBlock(userId, block) {
    return new Promise(ok => socket.emit('cam_block', { userId, block }, r => {
      if (r?.error) { toast(r.error); return ok(false); }
      this.camBlocked = new Set(r.blocked || []);
      this.applyCamBlocks();
      ok(true);
    }));
  },
  toggleDeaf() {
    this.deaf = !this.deaf;
    this.applyVolumes();
    renderVoice();
  },
  // Applique : son coupé, sourdine personnelle, volume général × volume de la personne
  applyVolumes() {
    const parts = state.voice.get(this.slug) || [];
    for (const [id, p] of this.peers) {
      const who = parts.find(x => x.socketId === id);
      const silenced = this.deaf || (who && typeof isUserMuted === 'function' && isUserMuted(who.userId));
      const v = silenced ? 0 : this.master * (who ? this.userVols[who.userId] ?? 1 : 1);
      if (p.vol) p.vol.set(v); else p.audio.muted = v === 0;
      if (p.relayGain) p.relayGain.gain.value = v;
    }
  },
  setMaster(v) {
    this.master = v;
    try { localStorage.setItem('lc_voice_vol', String(v)); } catch (e) {}
    this.applyVolumes();
  },
  setUserVol(userId, v) {
    this.userVols[userId] = v;
    try { localStorage.setItem('lc_user_vol', JSON.stringify(this.userVols)); } catch (e) {}
    this.applyVolumes();
  },

  // ----- Son relayé par le site -----
  // Quand deux personnes n'arrivent pas à se connecter directement (4G, box…), la voix passe par
  // le serveur du site, par la même connexion que les messages du chat. Qualité téléphone, mais ça marche partout.
  useRelay(id) {
    const p = this.peers.get(id);
    if (!p || p.relay) return;
    p.relay = true;
    socket.emit('voice_relay_need', id);
    renderVoice();
  },
  onRelayPeer(peer) {
    let p = this.peers.get(peer);
    if (!p && this.slug) p = this.createPeer(peer, false);
    if (!p) return;
    p.relay = true;
    clearTimeout(p.relayTimer);
    if (this.stream) { this.relayTo.add(peer); this.startRelayCapture(); }
    renderVoice();
  },
  startRelayCapture() {
    if (this.relayProc || !this.stream) return;
    const ctx = this.audioCtx();
    if (!ctx) return;
    const src = ctx.createMediaStreamSource(this.stream);
    const proc = ctx.createScriptProcessor(2048, 1, 1);
    const ratio = ctx.sampleRate / 16000;
    let loudAt = 0;
    proc.onaudioprocess = e => {
      e.outputBuffer.getChannelData(0).fill(0);
      if (this.muted || !this.relayTo.size) return;
      const input = e.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
      if (Math.sqrt(sum / input.length) > 0.008) loudAt = Date.now();
      if (Date.now() - loudAt > 600) return; // silence : on n'envoie rien
      const n = Math.floor(input.length / ratio);
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) out[i] = muEncode(input[Math.floor(i * ratio)]);
      // Seulement vers ceux qu'on n'arrive pas à joindre directement
      const to = [...this.relayTo].filter(id => this.peers.get(id)?.state !== 'connected');
      if (to.length) socket.emit('voice_relay_audio', { to, data: out.buffer });
    };
    src.connect(proc);
    proc.connect(ctx.destination);
    this.relayProc = { src, proc };
  },
  stopRelayCapture() {
    if (!this.relayProc) return;
    try { this.relayProc.src.disconnect(); this.relayProc.proc.disconnect(); } catch (e) {}
    this.relayProc = null;
  },
  playRelay(from, data) {
    const p = this.peers.get(from);
    const ctx = this.audioCtx();
    if (!p || !ctx || !this.slug) return;
    if (!p.relay) { p.relay = true; renderVoice(); }
    if (!p.relayGain) {
      p.relayGain = ctx.createGain();
      p.relayGain.connect(ctx.destination);
      const an = ctx.createAnalyser(); an.fftSize = 256; p.relayGain.connect(an);
      this.meters.set(from, { src: { disconnect: () => an.disconnect() }, an, data: new Uint8Array(an.frequencyBinCount) });
      p.relayAt = 0;
      this.applyVolumes();
    }
    if (p.state === 'connected') return; // la connexion directe marche : pas de double son
    if (ctx.state !== 'running') return this.needUnlock();
    const bytes = new Uint8Array(data);
    const buf = ctx.createBuffer(1, bytes.length, 16000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bytes.length; i++) ch[i] = muDecode(bytes[i]);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(p.relayGain);
    // Petite réserve de 150 ms pour absorber les à-coups du réseau
    const t = ctx.currentTime;
    if (p.relayAt < t + 0.03 || p.relayAt > t + 1) p.relayAt = t + 0.15;
    src.start(p.relayAt);
    p.relayAt += buf.duration;
  },

  // ----- Détection de la parole -----
  audioCtx() {
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.ctx.onstatechange = () => this.applyVolumes();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (e) {}
    return this.ctx;
  },
  // Débloque le son : à appeler pendant un clic ou un toucher de l'utilisateur
  unlock() {
    this.audioCtx();
    for (const [, p] of this.peers) if (p.audio.srcObject) p.audio.play().catch(() => {});
    if (this.locked) { this.locked = false; renderVoice(); }
  },
  needUnlock() {
    if (this.locked || !this.slug) return;
    this.locked = true;
    renderVoice();
  },
  meter(key, stream) {
    const ctx = this.audioCtx();
    if (!ctx) return;
    this.unmeter(key);
    try {
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      this.meters.set(key, { src, an, data: new Uint8Array(an.frequencyBinCount) });
    } catch (e) {}
  },
  unmeter(key) {
    const m = this.meters.get(key);
    if (m) { try { m.src.disconnect(); } catch (e) {} this.meters.delete(key); }
  },
};

setInterval(() => {
  for (const [key, m] of Voice.meters) {
    m.an.getByteFrequencyData(m.data);
    let sum = 0;
    for (const v of m.data) sum += v;
    const avg = sum / m.data.length, speaking = avg > 14 && !(key === 'me' && Voice.muted);
    // 🎶 quand on parle : le cercle pulse avec la voix, les barres bougent et des notes de musique s'envolent à droite et à gauche
    const lvl = speaking ? Math.min(1, (avg - 10) / 60) : 0;
    document.querySelectorAll(`[data-voice="${key}"]`).forEach(c => {
      c.classList.toggle('speaking', speaking); c.style.setProperty('--lvl', lvl.toFixed(2));
      if (!c.querySelector('.vfx-eq')) c.append(el('span', { class: 'vfx-eq' }, el('i'), el('i'), el('i'), el('i')));
      const bars = c.querySelectorAll('.vfx-eq i'); bars.forEach((b, i) => { const v = m.data[2 + i * 5] || 0; b.style.height = speaking ? (3 + v / 255 * 13) + 'px' : '2px'; });
      if (speaking && Math.random() < .35 + lvl * .4 && !document.hidden) {
        const n = el('span', { class: 'vfx-note', style: `--dx:${(Math.random() < .5 ? -1 : 1) * (18 + Math.random() * 30)}px;--rot:${(Math.random() - .5) * 60}deg;color:${['#ff5fa2', '#4fb3ff', '#ffd34d', '#33d6a6', '#c86bff'][Math.floor(Math.random() * 5)]}` }, ['♪', '♫', '♬', '🎵', '🎶'][Math.floor(Math.random() * 5)]);
        c.append(n); setTimeout(() => n.remove(), 1400);
      }
    });
  }
}, 150);

// ----- Affichage -----
function renderVoice() {
  const r = state.currentRoom;
  const bar = $('voiceBar');
  const btn = $('headVoice');
  renderVoiceMini(); renderMicFloat();
  if (typeof renderVideoGrid === 'function' && $('videoGrid')) renderVideoGrid();
  if (!r || state.view?.type !== 'room') { bar.classList.add('hidden'); return; }
  const parts = state.voice.get(r.slug) || [];
  const speakers = parts.filter(p => !p.listener), listeners = parts.filter(p => p.listener);
  const inThis = Voice.slug === r.slug;
  const speaking = inThis && !Voice.listening;
  const listening = inThis && Voice.listening;

  btn.className = 'btn btn-sm ' + (speaking ? 'btn-danger' : 'btn-primary') + (!state.voiceEnabled || !r.voiceEnabled ? ' hidden' : '');
  btn.textContent = Voice.joining ? '🎙️ Connexion…' : speaking ? '📞 Quitter le vocal' : `🎙️ Vocal${speakers.length ? ' (' + speakers.length + ')' : ''}`;
  btn.onclick = () => (speaking ? Voice.leave() : Voice.join());

  if (!speakers.length && !inThis) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  const manage = canManage(r);
  /* 🎧 ceux qui écoutent : on voit leur pseudo (les 8 premiers, puis « +N ») */
  const listenInfo = listeners.length ? el('div', { class: 'voice-listeners', title: 'En écoute : ' + listeners.map(p => p.username).join(', ') },
    el('span', { class: 'vl-lbl' }, `🎧 ${listeners.length} écoute${listeners.length > 1 ? 'nt' : ''} :`),
    ...listeners.slice(0, 8).map(p => el('span', { class: 'vl-chip', title: p.username + ' écoute', onclick: () => typeof openProfile === 'function' && openProfile(p.userId) }, LC.avatar(p), el('span', { class: 'vl-name' }, p.username), p.hidden ? el('span', { title: 'Écoute invisible (staff)' }, '🕵️') : p.staffListen ? el('span', { class: 'vl-staff', title: 'Le staff écoute le vocal' }, '👮 Staff') : null, p.video ? el('span', { title: 'Caméra allumée' }, '📷') : null)),
    listeners.length > 8 ? el('span', { class: 'vl-more' }, '+' + (listeners.length - 8)) : null) : null;
  let ctrl;
  if (speaking) {
    ctrl = el('div', { class: 'voice-ctrl' },
      Voice.forced ? el('button', { class: 'btn btn-sm btn-danger mic-forced-btn', title: 'Micro coupé par le staff', onclick: () => Voice.toggleMute() }, '🔴', el('span', { class: 'lbl' }, ' Coupé par le staff'))
        : el('button', { class: 'btn btn-sm' + (Voice.muted ? ' btn-danger' : ''), title: Voice.muted ? 'Rallumer le micro' : 'Couper le micro', onclick: () => Voice.toggleMute() }, Voice.muted ? '🔇' : '🎤', el('span', { class: 'lbl' }, Voice.muted ? ' Micro coupé' : ' Micro')),
      ...camButtons(),
      el('button', { class: 'btn btn-sm' + (Voice.deaf ? ' btn-danger' : ''), title: 'Son', onclick: () => Voice.toggleDeaf() }, Voice.deaf ? '🔈' : '🎧', el('span', { class: 'lbl' }, Voice.deaf ? ' Son coupé' : ' Son')),
      el('button', { class: 'btn btn-sm', title: 'Régler le volume', onclick: () => openVoiceVolume() }, '🔊', el('span', { class: 'lbl' }, ' ' + pct(Voice.master))),
      el('button', { class: 'btn btn-sm', title: 'Écrire pour parler : les autres entendent ton texte à voix haute', onclick: () => A11y.sayBox() }, '⌨️'),
      el('button', { class: 'btn btn-sm' + (window.VoiceCap?.talking ? ' btn-ok' : ''), title: 'Traduction du vocal et sous-titres', onclick: () => VoiceCap.panel() }, '🌐', el('span', { class: 'lbl' }, window.VoiceCap?.talking ? ' Sous-titres' : ' Traduire')),
      el('button', { class: 'btn btn-sm btn-danger', onclick: () => Voice.leave() }, '📞'));
  } else if (listening) {
    ctrl = el('div', { class: 'voice-ctrl' },
      el('span', { class: 'voice-listening' + (Voice.ghost ? ' ghost' : '') }, Voice.ghostVisible ? '👮 Écoute staff (visible)' : Voice.ghost ? '🕵️ Écoute invisible' : '🎧 Tu écoutes'),
      ...camButtons(),
      el('button', { class: 'btn btn-sm', title: 'Régler le volume', onclick: () => openVoiceVolume() }, '🔊', el('span', { class: 'lbl' }, ' ' + pct(Voice.master))),
      el('button', { class: 'btn btn-sm btn-primary', title: 'Prendre la parole (avec ton micro)', onclick: () => Voice.join() }, '🎙️', el('span', { class: 'lbl' }, ' Parler')),
      isStaff() ? ghostAutoBtn() : null,
      el('button', { class: 'btn btn-sm' + (Voice.autoListen ? ' btn-ok' : ''), title: 'Écouter tout seul le vocal quand j\'arrive dans un salon', onclick: () => Voice.setAutoListen(!Voice.autoListen) }, Voice.autoListen ? '🔁 Auto ✓' : '🔁 Auto'),
      el('button', { class: 'btn btn-sm', title: 'Traduction du vocal', onclick: () => VoiceCap.panel() }, '🌐'),
      el('button', { class: 'btn btn-sm', title: 'Écrire pour parler : les autres entendent ton texte à voix haute', onclick: () => A11y.sayBox() }, '⌨️'),
      el('button', { class: 'btn btn-sm btn-danger', title: 'Arrêter d\'écouter', onclick: () => Voice.leave() }, '⏹'));
  } else {
    ctrl = el('div', { class: 'voice-ctrl' },
      el('button', { class: 'btn btn-sm', title: 'Entendre le vocal sans y aller (sans micro)', onclick: () => Voice.join(true) }, '🎧 Écouter'),
      isStaff() ? el('button', { class: 'btn btn-sm', title: 'Staff : écouter le vocal (invisible ou visible selon le réglage du super-admin)', onclick: () => Voice.join(true, true) }, '🕵️ Écoute staff') : null,
      isStaff() ? ghostAutoBtn() : null,
      el('button', { class: 'btn btn-sm btn-primary', onclick: () => Voice.join() }, 'Rejoindre'));
  }
  // 🔴 micros rouges : le staff coupe tout le monde d'un coup (sans retirer personne)
  const lock = state.voiceLock?.get(r.slug);
  const mod = isStaff() || manage;
  const lockInfo = lock ? el('span', { class: 'voice-lock-info', title: 'Les micros sont coupés par le staff' }, `🔴 Micros coupés par ${lock.by}`) : null;
  const lockBtn = mod && speakers.length ? el('button', { class: 'btn btn-sm ' + (lock ? 'btn-ok' : 'btn-danger') + ' voice-lock-btn', title: lock ? 'Rendre les micros à tout le monde' : 'Ça part en vrille : couper tous les micros (personne n\'est retiré du vocal)',
    onclick: () => socket.emit('voice_lock', !lock, res => res?.error ? toast(res.error) : toast(lock ? '🟢 Micros rendus' : `🔴 ${res.n} micro${res.n > 1 ? 's' : ''} coupé${res.n > 1 ? 's' : ''}`)) }, lock ? '🟢 Rendre les micros' : '🔴 Couper les micros') : null;
  const unlockBtn = inThis && Voice.locked ? el('button', { class: 'btn btn-sm btn-primary voice-unlock', onclick: () => Voice.unlock() }, '🔊 Touche ici pour activer le son') : null;
  bar.replaceChildren(...[
    unlockBtn,
    el('span', { class: 'voice-label' }, '🎙️ Vocal'), lockInfo, lockBtn,
    el('div', { class: 'voice-people' }, ...speakers.filter(p => !(inThis && micPos.has(micKey(p)))).map(p => {
      const mine = p.socketId === socket.id;
      return micDraggable(p, el('div', { class: 'voice-chip' + (p.muted ? ' muted' : '') + (p.forced ? ' forced' : '') + (p.hidden ? ' ghost' : ''), 'data-voice': mine ? 'me' : p.socketId, 'data-uid': p.userId, title: p.username },
        LC.avatar(p),
        el('span', { class: 'vname' }, p.username), (typeof roomModBadge === 'function' ? roomModBadge(p.userId) : null), micTimeTag(p, speakers), p.video ? (Voice.blockedMe.has(p.socketId) ? el('span', { title: 'Ne partage pas sa caméra avec toi' }, '📷🚫') : el('span', {}, '📷')) : null, p.forced ? el('span', { title: 'Micro coupé par le staff' }, '🔴') : p.muted ? el('span', {}, '🔇') : null,
        mod && !mine && p.userId !== r.ownerId && !p.hidden ? el('button', { class: 'voice-x mic-force', title: p.forced ? 'Rendre son micro' : 'Couper son micro (sans le retirer du vocal)', onclick: e => { e.stopPropagation(); socket.emit('voice_force', { to: p.socketId, on: !p.forced }, res => res?.error && toast(res.error)); } }, p.forced ? '🟢' : '🔴') : null,
        !mine && inThis ? connBadge(Voice.peers.get(p.socketId)) : null,
        inThis ? el('button', { class: 'voice-x mic-detach', title: 'Détacher et déplacer ce micro', onclick: e => { e.stopPropagation(); micDetach(p, e.currentTarget.parentNode.getBoundingClientRect()); } }, '⤢') : null,
        manage && !mine && p.userId !== r.ownerId ? el('button', { class: 'voice-x', title: 'Retirer du vocal', onclick: () => socket.emit('voice_kick', p.socketId, res => res?.error && toast(res.error)) }, '✕') : null));
    }), listenInfo),
    ctrl].filter(Boolean));
}
// 🎙️ Micros détachés : comme les caméras, on peut sortir la bulle d'une personne en vocal et la poser n'importe où sur l'écran
// (la place est retenue sur cet appareil, pour chaque personne). Glisser = déplacer, ↩ = remettre dans la barre.
const micKey = p => 'u' + p.userId;
const micPos = new Map(); try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem('lc_mic_float') || '{}'))) micPos.set(k, v); } catch (e) {}
const micSave = () => { try { localStorage.setItem('lc_mic_float', JSON.stringify(Object.fromEntries(micPos))); } catch (e) {} };
const micEls = new Map();
function micLayer() { let f = document.getElementById('micFloat'); if (!f) { f = el('div', { id: 'micFloat', class: 'video-float mic-float-layer' }); document.body.append(f); } return f; }
function micPlace(t, pos) { const w = t.offsetWidth || 150, h = t.offsetHeight || 48; pos.x = clamp(pos.x, 0, Math.max(0, innerWidth - w)); pos.y = clamp(pos.y, 0, Math.max(0, innerHeight - h)); t.style.left = pos.x + 'px'; t.style.top = pos.y + 'px'; }
function micDetach(p, rc) { micPos.set(micKey(p), { x: rc ? rc.left : innerWidth / 2 - 70, y: rc ? rc.top + 50 : innerHeight / 3 }); micSave(); renderVoice(); }
// rend une bulle déplaçable : sur ordinateur on peut la tirer directement depuis la barre (ça la détache)
function micDraggable(p, chip, floating) {
  chip.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('button')) return;
    if (!floating && e.pointerType !== 'mouse') return;
    const key = micKey(p), rc = chip.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
    let moved = false, t = chip;
    const move = ev => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (!moved) { moved = true; if (!micPos.has(key)) { micPos.set(key, { x: rc.left, y: rc.top }); renderVoice(); t = micEls.get(key) || chip; } t.classList.add('dragging'); }
      ev.preventDefault(); const pos = micPos.get(key); pos.x = rc.left + dx; pos.y = rc.top + dy; micPlace(t, pos);
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); t.classList.remove('dragging'); if (moved) micSave(); };
    addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  return chip;
}
function renderMicFloat() {
  const layer = micLayer();
  const parts = Voice.slug ? (state.voice.get(Voice.slug) || []).filter(p => !p.listener) : [];
  const want = new Set();
  for (const p of parts) {
    const key = micKey(p); if (!micPos.has(key)) continue; want.add(key);
    const mine = p.socketId === socket.id;
    let t = micEls.get(key);
    if (!t) { t = micDraggable(p, el('div', { class: 'voice-chip mic-float' }), true); micEls.set(key, t); layer.append(t); }
    t.dataset.voice = mine ? 'me' : p.socketId; t.classList.toggle('muted', !!p.muted); t.classList.toggle('forced', !!p.forced); t.title = p.username + ' · glisse pour déplacer';
    const keep = [...t.querySelectorAll('.vfx-eq, .vfx-note')];
    t.replaceChildren(LC.avatar(p), el('span', { class: 'vname' }, mine ? 'Toi' : p.username), p.forced ? el('span', { title: 'Micro coupé par le staff' }, '🔴') : p.muted ? el('span', {}, '🔇') : null,
      mine && !Voice.listening ? el('button', { class: 'voice-x', title: Voice.muted ? 'Rallumer le micro' : 'Couper le micro', onclick: e => { e.stopPropagation(); Voice.toggleMute(); } }, Voice.muted ? '🎤' : '🔇') : null,
      el('button', { class: 'voice-x', title: 'Remettre dans la barre du vocal', onclick: e => { e.stopPropagation(); micPos.delete(key); micSave(); renderVoice(); } }, '↩'), ...keep);
    micPlace(t, micPos.get(key));
  }
  for (const [k, t] of micEls) if (!want.has(k)) { t.remove(); micEls.delete(k); }
}
addEventListener('resize', () => { for (const [k, t] of micEls) micPlace(t, micPos.get(k)); });
// 🕵️ staff : écouter en invisible tout seul à chaque ouverture de salon
function ghostAutoBtn() { return el('button', { class: 'btn btn-sm' + (Voice.autoGhost ? ' btn-ok' : ''), title: 'Staff : écouter tout seul (écoute staff) quand j\'ouvre un salon où ça parle', onclick: () => Voice.setAutoGhost(!Voice.autoGhost) }, Voice.autoGhost ? '🕵️ Auto ✓' : '🕵️ Auto'); }
// 📷 boutons de la caméra (avec ou sans micro)
function camButtons() {
  return [
    el('button', { class: 'btn btn-sm' + (Voice.cam ? ' btn-primary' : ''), title: Voice.cam ? 'Couper la caméra' : 'Allumer la caméra', onclick: () => Voice.toggleCam() }, '📷', el('span', { class: 'lbl' }, Voice.cam ? ' Caméra on' : ' Caméra')),
    Voice.cam ? el('button', { class: 'btn btn-sm', title: 'Changer de caméra', onclick: () => Voice.switchCam() }, '🔄') : null,
    Voice.cam ? el('button', { class: 'btn btn-sm cam-viewers-btn', title: Voice.camAsk ? 'Qui regarde ma caméra (on doit te demander la permission)' : 'Qui regarde ma caméra', onclick: () => openCamViewers() }, (Voice.camAsk ? '🔒 ' : '') + '👁 ' + Voice.camViewers.length) : null,
  ].filter(Boolean);
}
// Temps de micro : le 1er n'a pas de limite, les suivants ont un compte à rebours
const micFmt = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); const m = Math.floor(t / 60), sec = t % 60; return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`; };
function micTimeTag(p, speakers) {
  if (!speakers.some(x => x.micEnd)) return null; // minuteur désactivé ou personne de limité
  if (!p.micEnd) return el('span', { class: 'mic-left first', title: '1er micro : pas de limite de temps' }, '🎙️1');
  return el('span', { class: 'mic-left' + (p.micEnd - Date.now() < 60000 ? ' low' : ''), 'data-mic-end': p.micEnd, title: 'Temps de micro restant' }, '⏱ ' + micFmt(p.micEnd - Date.now()));
}
setInterval(() => document.querySelectorAll('[data-mic-end]').forEach(e => {
  const left = +e.dataset.micEnd - Date.now();
  e.textContent = '⏱ ' + micFmt(left);
  e.classList.toggle('low', left < 60000);
}), 1000);
// Petite barre « tu es en vocal ailleurs » : le vocal reste connecté quand on change de salon ou qu'on ouvre un message privé
function renderVoiceMini() {
  const mini = $('voiceMini');
  if (!mini) return;
  const here = state.view?.type === 'room' && state.view.slug === Voice.slug;
  if (!Voice.slug || here) { mini.classList.add('hidden'); return; }
  const room = state.rooms.find(x => x.slug === Voice.slug);
  const n = (state.voice.get(Voice.slug) || []).filter(p => !p.listener).length;
  mini.classList.remove('hidden');
  mini.replaceChildren(
    el('span', { class: 'vm-dot' }),
    el('button', { class: 'vm-where', title: 'Revenir au salon du vocal', onclick: () => joinRoom(Voice.slug) },
      Voice.listening ? '🎧 Tu écoutes : ' : '🔊 En vocal : ', el('b', {}, room ? room.name : 'un salon'), el('small', {}, ` · ${n} en vocal`)),
    Voice.listening ? null : el('button', { class: 'btn btn-sm' + (Voice.muted ? ' btn-danger' : ''), title: Voice.muted ? 'Rallumer le micro' : 'Couper le micro', onclick: () => Voice.toggleMute() }, Voice.muted ? '🔇' : '🎤'),
    el('button', { class: 'btn btn-sm', title: 'Revenir au salon', onclick: () => joinRoom(Voice.slug) }, '↩'),
    el('button', { class: 'btn btn-sm btn-danger', title: 'Quitter le vocal', onclick: () => Voice.leave() }, '📞'));
}
// Pendant un vocal ou un appel, les liens vers d'autres pages (Admin, Histoire…) s'ouvrent dans un nouvel onglet pour ne pas couper
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href]');
  if (!a || a.target === '_blank' || e.defaultPrevented) return;
  const busy = Voice.slug || (typeof Call !== 'undefined' && Call.id);
  if (!busy) return;
  let url;
  try { url = new URL(a.href, location.href); } catch (err) { return; }
  if (url.origin !== location.origin || url.pathname === location.pathname) return;
  e.preventDefault();
  window.open(url.href, '_blank');
  toast('🎙️ Ouvert dans un nouvel onglet pour ne pas couper ton vocal');
});
// Petit indicateur de connexion avec chaque personne du vocal
function connBadge(peer) {
  const st = peer?.state;
  if (peer?.relay && st !== 'connected') return el('span', { class: 'conn-relay', title: 'Son relayé par le site (connexion directe impossible) : la caméra ne passe pas' }, '📡');
  if (!peer || st === 'connected') return null;
  if (st === 'failed') return el('span', { class: 'conn-bad', title: 'Connexion impossible avec cette personne (réseau)' }, '⚠️');
  return el('span', { class: 'conn-wait', title: 'Connexion en cours…' }, '⏳');
}
// Écoute automatique : en arrivant dans un salon où ça parle, on écoute tout seul
function maybeAutoListen() {
  const r = state.currentRoom;
  const ghost = Voice.autoGhost && isStaff();
  if (!(Voice.autoListen || ghost) || Voice.slug || Voice.joining || !r || state.view?.type !== 'room' || state.view.slug !== r.slug) return;
  if (!state.voiceEnabled || !r.voiceEnabled) return;
  if ((state.voice.get(r.slug) || []).some(p => !p.listener)) Voice.join(true, ghost);
}
document.addEventListener('viewchange', () => setTimeout(maybeAutoListen, 300));

// Compression « µ-law » : 8 bits par échantillon, comme le téléphone
function muEncode(x) {
  const s = Math.max(-1, Math.min(1, x)) * 32767;
  const sign = s < 0 ? 0x80 : 0;
  let v = Math.min(Math.abs(s) + 132, 32635), exp = 7;
  for (let m = 0x4000; (v & m) === 0 && exp > 0; m >>= 1) exp--;
  return ~(sign | (exp << 4) | ((v >> (exp + 3)) & 0x0f)) & 0xff;
}
function muDecode(b) {
  b = ~b & 0xff;
  const sign = b & 0x80, exp = (b >> 4) & 7, mant = b & 0x0f;
  const v = (((mant << 3) + 132) << exp) - 132;
  return (sign ? -v : v) / 32768;
}

// ----- Événements serveur -----
socket.on('voice_state', ({ slug, participants: all, locked }) => {
  const t0 = Date.now();
  all.forEach(p => { p.micEnd = p.micLeft ? t0 + p.micLeft : 0; });
  (state.voiceLock ||= new Map()).set(slug, locked || null);
  // 🕵️ les écoutes invisibles du staff ne s'affichent pas (sauf pour le staff) ; leur connexion est gardée pour que le son passe
  const participants = all.filter(p => !p.hidden || isStaff());
  state.voice.set(slug, participants);
  if (Voice.slug === slug) {
    participants.forEach(p => Voice.peerUsers.set(p.socketId, p.userId));
    Voice.applyCamBlocks();
    // nettoyer les connexions des personnes parties
    const ids = new Set(all.map(p => p.socketId));
    for (const id of [...Voice.peers.keys()]) if (!ids.has(id)) Voice.closePeer(id);
  }
  renderVoice();
  renderVideoGrid();
  renderRooms();
  if (Voice.slug === slug) Voice.applyVolumes();
  maybeAutoListen();
  // Plus personne ne parle : l'auditeur arrête d'écouter
  if (Voice.slug === slug && Voice.listening && !Voice.cam && !participants.some(p => !p.listener || (p.video && p.socketId !== socket.id))) Voice.leave();
  if (typeof afterMuteChange === 'function' && Voice.slug === slug) setTimeout(afterMuteChange, 500);
});
socket.on('voice_signal', ({ from, data }) => Voice.signal(from, data));
// 🔴 le staff coupe / rend mon micro (je reste dans le vocal)
socket.on('voice_forced', ({ on, by }) => {
  if (!Voice.slug || Voice.listening) return;
  Voice.forced = !!on;
  if (on) { Voice.muted = true; Voice.stream?.getAudioTracks().forEach(t => { t.enabled = false; }); toast(`🔴 ${by ? by + ' (staff)' : 'Le staff'} a coupé ton micro pour calmer le vocal. Tu restes dans le vocal et tu entends tout 👂`); }
  else toast('🟢 Ton micro est rendu : touche 🎤 pour reparler');
  renderVoice();
});
// Le serveur refuse la caméra (badge 📷 manquant) : on l'éteint
socket.on('voice_cam_refused', ({ error }) => { if (Voice.cam) { Voice.cam.stop(); Voice.cam = null; Voice.applyCamBlocks(); renderVoice(); renderVideoGrid(); } toast(error); });
// Qui regarde ma caméra / quelles caméras ne me sont pas partagées
socket.on('cam_viewers', ({ viewers }) => { Voice.camViewers = viewers || []; renderVoice(); });
socket.on('cam_blocked_me', ({ sockets, ask }) => { Voice.blockedMe = new Set(sockets || []); Voice.askMe = new Set(ask || []); for (const id of [...Voice.camAsked]) if (!Voice.askMe.has(id)) Voice.camAsked.delete(id); renderVideoGrid(); renderVoice(); });
// 🔒 quelqu'un demande à voir ma caméra
socket.on('cam_request', u => {
  if (!Voice.cam) return;
  document.querySelector(`.cam-req[data-uid="${u.userId}"]`)?.remove();
  const box = document.getElementById('camReqs') || document.body.appendChild(el('div', { id: 'camReqs', class: 'cam-reqs' }));
  const card = el('div', { class: 'cam-req', 'data-uid': u.userId });
  const done = ok => { Voice.answerCam(u.userId, ok); card.remove(); if (ok) toast(`📷 ${u.username} peut voir ta caméra`); };
  card.append(LC.avatar(u), el('div', { class: 'cr-txt' }, el('b', { style: 'color:' + (u.color || 'inherit') }, u.username), el('span', {}, ' veut voir ta caméra')),
    el('button', { class: 'btn btn-sm btn-ok', onclick: () => done(true) }, '✅ Accepter'),
    el('button', { class: 'btn btn-sm btn-danger', onclick: () => done(false) }, '❌ Refuser'));
  box.append(card);
  try { LC.sound?.('notif'); } catch (e) {}
  setTimeout(() => card.remove(), 60000);
});
socket.on('cam_answered', ({ ownerSocket, ok, username }) => { Voice.camAsked.delete(ownerSocket); toast(ok ? `✅ ${username} a accepté : tu vois sa caméra` : `❌ ${username} n'a pas accepté que tu voies sa caméra`); renderVideoGrid(); });
socket.on('voice_relay_peer', ({ peer }) => Voice.onRelayPeer(peer));
socket.on('voice_relay_audio', ({ from, data }) => Voice.playRelay(from, data));
socket.on('voice_peer_left', ({ socketId }) => Voice.closePeer(socketId));
// Temps de micro écoulé : on repasse en écoute
socket.on('voice_time_up', ({ reason }) => {
  const slug = Voice.slug;
  Voice.leave(false);
  toast(reason || '⏱️ Ton temps de micro est terminé');
  if (slug && state.view?.type === 'room' && state.view.slug === slug) setTimeout(() => Voice.join(true), 400);
});
socket.on('voice_kicked', ({ reason }) => {
  Voice.leave(false);
  if (reason !== 'Tu as été retiré du vocal') toast('🎙️ ' + reason); // le retrait par le propriétaire arrive en notification
});
window.addEventListener('beforeunload', () => Voice.leave());
// Le moindre toucher ou clic débloque le son s'il était bloqué
['pointerdown', 'keydown', 'touchend'].forEach(ev => document.addEventListener(ev, () => { if (Voice.slug && (Voice.locked || Voice.ctx?.state === 'suspended')) Voice.unlock(); }, { passive: true }));

// ----- Mosaïque vidéo du salon -----
const videosHidden = () => { try { return localStorage.getItem('lc_videos_hidden') === '1'; } catch (e) { return false; } };
const setVideosHidden = v => { try { localStorage.setItem('lc_videos_hidden', v ? '1' : '0'); } catch (e) {} };
const videoEls = new Map(); // clé -> élément <div class="vtile">
const floatPos = new Map(); // clé -> { x, y, w } : caméras détachées et déplacées par l'utilisateur
function floatLayer() {
  let f = document.getElementById('videoFloat');
  if (!f) { f = el('div', { id: 'videoFloat', class: 'video-float' }); document.body.append(f); }
  return f;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FLOAT_MIN = 100;
const floatMax = () => Math.min(innerWidth - 16, 900);
// Change la taille d'une caméra détachée en gardant son centre au même endroit
function setFloatWidth(key, tile, w) {
  const pos = floatPos.get(key);
  if (!pos) return;
  const nw = clamp(w, FLOAT_MIN, floatMax());
  const cx = pos.x + pos.w / 2, cy = pos.y + pos.w * 0.375;
  pos.w = nw;
  pos.x = clamp(cx - nw / 2, 0, innerWidth - nw);
  pos.y = clamp(cy - nw * 0.375, 0, innerHeight - 50);
  tile.style.left = pos.x + 'px'; tile.style.top = pos.y + 'px'; tile.style.width = pos.w + 'px';
}
function zoomFloat(key, tile, f) { const pos = floatPos.get(key); if (pos) setFloatWidth(key, tile, pos.w * f); }
// Crée une vignette : clic = agrandir, ⤢ = détacher, glisser = déplacer, coin = redimensionner
function makeVideoTile(key, mine) {
  const v = el('video', { autoplay: true, playsinline: true, muted: true });
  v.muted = true;
  const tile = el('div', { class: 'vtile' + (mine ? ' mine' : ''), onclick: () => {
    if (tile._dragged || floatPos.has(key)) return;
    const big = !tile.classList.contains('big');
    videoEls.forEach(t => t.classList.remove('big'));
    tile.classList.toggle('big', big);
    renderVideoGrid();
  } }, v, el('span', { class: 'vtile-name' }),
  el('button', { class: 'vt-btn vt-detach', title: 'Détacher et déplacer', onclick: e => {
    e.stopPropagation();
    if (floatPos.has(key)) floatPos.delete(key);
    else {
      const rc = tile.getBoundingClientRect();
      const w = Math.min(innerWidth - 16, innerWidth < 760 ? 170 : 260);
      floatPos.set(key, { x: clamp(rc.left, 8, innerWidth - w - 8), y: clamp(rc.top + 20, 8, innerHeight - w * 0.75 - 8), w });
    }
    renderVideoGrid();
  } }, '⤢'),
  el('div', { class: 'vt-zoom' },
    el('button', { class: 'vt-btn vt-minus', title: 'Réduire', onclick: e => { e.stopPropagation(); zoomFloat(key, tile, 0.8); } }, '−'),
    el('button', { class: 'vt-btn vt-plus', title: 'Agrandir', onclick: e => { e.stopPropagation(); zoomFloat(key, tile, 1.25); } }, '+')),
  el('span', { class: 'vt-resize', title: 'Agrandir / réduire' }));
  // Pincer avec deux doigts pour agrandir ou réduire (téléphone, tablette)
  const touches = new Map();
  let pinch = null;
  tile.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && floatPos.has(key)) touches.set(e.pointerId, e); }, true);
  tile.addEventListener('pointermove', e => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, e);
    if (touches.size !== 2) return;
    const [a, b] = [...touches.values()];
    const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const pos = floatPos.get(key);
    if (!pinch) pinch = { d, w: pos.w };
    setFloatWidth(key, tile, pinch.w * d / pinch.d);
    e.preventDefault();
  }, { passive: false });
  const endTouch = e => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; };
  tile.addEventListener('pointerup', endTouch);
  tile.addEventListener('pointercancel', endTouch);
  // Glisser : sur ordinateur depuis la bande (ça la détache), partout pour une caméra déjà détachée
  tile.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('.vt-btn')) return;
    if (e.pointerType === 'touch' && touches.size > 1) return;
    const resizing = !!e.target.closest('.vt-resize');
    if (!floatPos.has(key) && (e.pointerType !== 'mouse' || resizing)) return;
    const rc = tile.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    let moved = false;
    const move = ev => {
      if (ev.pointerId !== e.pointerId || pinch) return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (!moved) {
        moved = true;
        if (!floatPos.has(key)) { floatPos.set(key, { x: rc.left, y: rc.top, w: Math.max(200, rc.width) }); renderVideoGrid(); }
        tile.classList.add('dragging');
      }
      ev.preventDefault();
      const pos = floatPos.get(key);
      if (resizing) pos.w = clamp(rc.width + dx, FLOAT_MIN, floatMax());
      else { pos.x = clamp(rc.left + dx, 0, innerWidth - pos.w); pos.y = clamp(rc.top + dy, 0, innerHeight - 50); }
      tile.style.left = pos.x + 'px'; tile.style.top = pos.y + 'px'; tile.style.width = pos.w + 'px';
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      tile.classList.remove('dragging');
      if (moved) { tile._dragged = true; setTimeout(() => { tile._dragged = false; }, 0); }
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
  videoEls.set(key, tile);
  return tile;
}
// Si la fenêtre change de taille, les caméras détachées restent visibles
window.addEventListener('resize', () => {
  for (const [k, pos] of floatPos) { pos.w = Math.min(pos.w, innerWidth - 16); pos.x = clamp(pos.x, 0, innerWidth - pos.w); pos.y = clamp(pos.y, 0, innerHeight - 50); }
  if (floatPos.size) renderVideoGrid();
});
// 🔒 Vignette d'une caméra qu'il faut demander à voir
function lockTile(p) {
  const key = 'lock:' + p.socketId;
  let t = videoEls.get(key);
  if (!t) { t = el('div', { class: 'vtile vlock' }); videoEls.set(key, t); }
  const asked = Voice.camAsked.has(p.socketId);
  t.replaceChildren(el('div', { class: 'vlock-in' }, el('div', { class: 'vlock-ic' }, '🔒'), el('small', {}, 'Caméra privée'),
    el('button', { class: 'btn btn-sm' + (asked ? '' : ' btn-primary'), disabled: asked, onclick: e => { e.stopPropagation(); Voice.requestCam(p.socketId); } }, asked ? '⏳ Demande envoyée' : '👀 Demander à voir')),
    el('span', { class: 'vtile-name' }, p.username));
  return t;
}
function renderVideoGrid() {
  const grid = $('videoGrid');
  const r = state.currentRoom;
  const inThis = r && state.view?.type === 'room' && Voice.slug === r.slug;
  // Toutes les caméras du vocal où l'on est (les caméras détachées restent visibles même dans un autre salon)
  const parts = Voice.slug ? (state.voice.get(Voice.slug) || []).filter(p => p.video) : [];
  const tiles = [];
  for (const p of parts) {
    const mine = p.socketId === socket.id;
    if (!mine && Voice.blockedMe.has(p.socketId)) continue; // cette personne ne me partage pas sa caméra
    if (!mine && Voice.askMe.has(p.socketId)) { tiles.push(['lock:' + p.socketId, lockTile(p)]); continue; } // 🔒 il faut demander à voir
    const stream = mine ? (Voice.cam ? new MediaStream([Voice.cam]) : null) : Voice.peers.get(p.socketId)?.videoStream;
    if (!stream) continue;
    const key = mine ? 'me' : p.socketId;
    let tile = videoEls.get(key);
    if (!tile) tile = makeVideoTile(key, mine);
    const v = tile.querySelector('video');
    const track = stream.getVideoTracks()[0];
    if (!v.srcObject || v.srcObject.getVideoTracks()[0] !== track) { v.srcObject = stream; v.play().catch(() => {}); }
    tile.querySelector('.vtile-name').textContent = mine ? 'Toi' : p.username;
    tiles.push([key, tile]);
  }
  for (const k of [...videoEls.keys()]) if (!tiles.some(([key]) => key === k)) { videoEls.get(k).remove(); videoEls.delete(k); floatPos.delete(k); }
  const hidden = videosHidden();
  const docked = inThis ? tiles.filter(([k]) => !floatPos.has(k)) : [];
  const floating = tiles.filter(([k]) => floatPos.has(k));
  // Bande compacte : petites vignettes, un toucher agrandit, et on peut tout masquer
  const toggle = el('button', { class: 'vgrid-toggle', title: hidden ? 'Afficher les caméras' : 'Masquer les caméras', onclick: () => { setVideosHidden(!hidden); renderVideoGrid(); } },
    hidden ? `📷 ${tiles.length} caméra${tiles.length > 1 ? 's' : ''} · afficher` : '▁');
  grid.replaceChildren(...(hidden ? [] : docked.map(([, t]) => t)), toggle);
  grid.classList.toggle('hidden', !inThis || !tiles.length);
  grid.classList.toggle('collapsed', hidden);
  grid.classList.toggle('has-big', !hidden && docked.some(([, t]) => t.classList.contains('big')));
  grid.dataset.count = Math.min(tiles.length, 4);
  // Caméras détachées : petites fenêtres posées n'importe où sur l'écran
  const layer = floatLayer();
  for (const [k, t] of floating) {
    const pos = floatPos.get(k);
    t.classList.add('floating'); t.classList.remove('big');
    t.style.left = pos.x + 'px'; t.style.top = pos.y + 'px'; t.style.width = pos.w + 'px';
    t.classList.toggle('hidden', hidden);
    if (t.parentNode !== layer) { layer.append(t); t.querySelector('video')?.play().catch(() => {}); }
  }
  for (const [, t] of docked) { t.classList.remove('floating', 'hidden'); t.style.left = t.style.top = t.style.width = ''; }
  // Caméras de la bande quand on regarde un autre salon : on les retire de l'écran
  for (const [k, t] of tiles) if (!floatPos.has(k) && !inThis) t.remove();
  docked.forEach(([, t]) => t.querySelector('video')?.play().catch(() => {}));
  for (const [k, t] of docked) { const b = t.querySelector('.vt-detach'); if (b) { b.textContent = '⤢'; b.title = 'Détacher et déplacer'; } }
  for (const [k, t] of floating) { const b = t.querySelector('.vt-detach'); if (b) { b.textContent = '↩'; b.title = 'Remettre dans la bande'; } }
  // Badge « 👁 n » sur ma propre caméra
  const meTile = videoEls.get('me');
  if (meTile) {
    let eye = meTile.querySelector('.vt-eye');
    if (!eye) { eye = el('button', { class: 'vt-eye', title: 'Qui regarde ma caméra', onclick: e => { e.stopPropagation(); openCamViewers(); } }); meTile.append(eye); }
    eye.textContent = '👁 ' + Voice.camViewers.length;
  }
  // Dire au serveur quelles caméras j'ai vraiment à l'écran
  const shown = hidden ? [] : [...docked, ...floating].map(([k]) => k).filter(k => k !== 'me' && !k.startsWith('lock:'));
  const sig = shown.sort().join(',');
  if (Voice.slug && sig !== lastWatch) { lastWatch = sig; socket.emit('cam_watching', shown); }
}
let lastWatch = '';
// Fenêtre « Qui regarde ma caméra » : bloquer / débloquer
function openCamViewers() {
  const body = el('div');
  const close = modal(el('h3', {}, '👁 Qui regarde ta caméra'), body,
    el('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:12px', onclick: () => close() }, 'Fermer'));
  const draw = () => socket.emit('cam_blocks', ({ blocked }) => {
    const person = (u, btn) => el('div', { class: 'cv-person' }, LC.avatar(u), el('b', { style: 'color:' + (u.color || 'inherit') }, u.username), u.listener ? el('small', { class: 'help' }, ' 🎧') : null, el('span', { style: 'flex:1' }), btn);
    const block = u => el('button', { class: 'btn btn-sm btn-danger', title: 'Ne plus lui montrer ta caméra', onclick: async () => { if (await Voice.setCamBlock(u.userId, true)) { toast(`🚫 ${u.username} ne voit plus ta caméra`); draw(); } } }, '🚫 Ne plus partager');
    const viewers = Voice.camViewers;
    const viewerIds = new Set(viewers.map(v => v.userId));
    const others = (state.voice.get(Voice.slug) || []).filter(p => p.userId !== state.me.id && !viewerIds.has(p.userId) && !Voice.camBlocked.has(p.userId));
    const askBox = el('label', { class: 'cv-ask' }, el('input', { type: 'checkbox', checked: Voice.camAsk, onchange: e => { Voice.setCamAsk(e.target.checked); draw(); } }),
      el('span', {}, '🔒 Demander ma permission avant qu\'on voie ma caméra'));
    const allowed = (state.voice.get(Voice.slug) || []).filter(p => Voice.camAllowed.has(p.userId) && p.userId !== state.me.id).filter((p, i, a) => a.findIndex(x => x.userId === p.userId) === i);
    body.replaceChildren(...[
      askBox,
      Voice.camAsk && allowed.length ? el('h4', { class: 'cv-title' }, '✅ Ont ta permission') : null,
      ...(Voice.camAsk ? allowed.map(p => person(p, el('button', { class: 'btn btn-sm', title: 'Retirer la permission', onclick: () => { Voice.answerCam(p.userId, false); Voice.camAllowed.delete(p.userId); toast(`🔒 ${p.username} ne voit plus ta caméra`); setTimeout(draw, 300); } }, '🔒 Retirer'))) : []),
      el('p', { class: 'help', style: 'margin:-4px 0 10px' }, Voice.cam ? 'Les personnes qui ont ta caméra à l\'écran en ce moment.' : 'Ta caméra est éteinte. Tu peux quand même choisir à qui tu ne veux pas la montrer.'),
      ...(viewers.length ? viewers.map(v => person(v, block(v))) : [el('p', { class: 'empty', style: 'padding:10px' }, 'Personne ne regarde ta caméra pour le moment')]),
      others.length ? el('h4', { class: 'cv-title' }, 'Autres personnes du vocal') : null,
      ...others.map(p => person(p, block(p))),
      blocked.length ? el('h4', { class: 'cv-title' }, '🚫 Ne voient pas ta caméra') : null,
      ...blocked.map(u => person(u, el('button', { class: 'btn btn-sm', onclick: async () => { if (await Voice.setCamBlock(u.userId, false)) { toast(`✅ ${u.username} peut de nouveau voir ta caméra`); draw(); } } }, '✅ Débloquer')))].filter(Boolean));
  });
  draw();
}

// Curseur de volume réutilisable (0 à 200 %)
function volumeSlider(value, onChange) {
  const label = el('b', { class: 'vol-val' }, pct(value));
  const range = el('input', { type: 'range', min: 0, max: 2, step: 0.05, value, class: 'vol-range' });
  range.oninput = () => { const v = parseFloat(range.value); label.textContent = pct(v); onChange(v); };
  return el('div', { class: 'vol-row' }, el('span', {}, '🔈'), range, el('span', {}, '🔊'), label);
}
// Fenêtre : volume général du vocal + volume de chaque personne
function openVoiceVolume() {
  const parts = (state.voice.get(Voice.slug) || []).filter(p => p.socketId !== socket.id && !p.listener);
  const close = modal(
    el('h3', {}, '🔊 Volume du vocal'),
    el('div', { class: 'field' }, el('label', {}, 'Volume général'), volumeSlider(Voice.master, v => { Voice.setMaster(v); renderVoice(); })),
    parts.length ? el('div', { class: 'field' }, el('label', {}, 'Volume de chaque personne'),
      ...parts.map(p => el('div', { class: 'vol-person' }, el('div', { class: 'vol-who' }, LC.avatar(p), el('span', {}, p.username)),
        volumeSlider(Voice.userVols[p.userId] ?? 1, v => Voice.setUserVol(p.userId, v)))))
      : el('p', { class: 'help' }, 'Personne d\'autre dans le vocal pour le moment.'),
    el('p', { class: 'help' }, 'Au-dessus de 100 %, le son est amplifié. Ces réglages sont gardés sur cet appareil.'),
    el('button', { class: 'btn btn-ghost', style: 'width:100%', onclick: () => close() }, 'Fermer'));
}

// ----- Validation de la voix 🎙️ et de la caméra 📷 par l'équipe -----
function mediaOk(kind) {
  if (!state.customs?.media || isStaff()) return true;
  return kind === 'voice' ? !!state.me?.voiceOk : !!state.me?.camOk;
}
function askVerify(kind) {
  const voice = kind === 'voice';
  const close = modal(
    el('h3', {}, voice ? '🎙️ Ta voix n\'est pas encore validée' : '📷 Ta caméra n\'est pas encore validée'),
    el('p', { class: 'help', style: 'margin:-4px 0 12px' }, voice
      ? 'Pour parler dans le vocal et passer des appels, l\'équipe doit d\'abord valider ta voix. En attendant, tu peux écouter le vocal 🎧.'
      : 'Pour allumer ta caméra dans le vocal et en appel vidéo, l\'équipe doit d\'abord valider ta caméra.'),
    el('div', { class: 'verify-steps' },
      el('div', {}, '1️⃣ Va dans le salon ', el('b', {}, 'Vérification'), ' : là-bas, le micro et la caméra marchent pour tout le monde.'),
      el('div', {}, '2️⃣ Rejoins le vocal avec ton micro', voice ? '' : ' et ta caméra', '.'),
      el('div', {}, '3️⃣ Un membre de l\'équipe te valide : tu reçois le badge ', voice ? '🎙️' : '📷', '.')),
    el('div', { class: 'actions', style: 'margin-top:14px' },
      el('button', { class: 'btn btn-primary', onclick: () => { close(); joinRoom('douane'); } }, '🛂 Aller à la Vérification'),
      el('button', { class: 'btn', onclick: async () => {
        try { const r = await api('/api/verify/request', { method: 'POST' }); toast(r.already ? '✅ Tu as déjà tes badges' : r.staffOnline ? `📣 Demande envoyée à ${r.staffOnline} membre(s) de l'équipe en ligne` : '📣 Demande envoyée : l\'équipe te répondra dès qu\'elle sera connectée'); }
        catch (e) { toast(e.message); }
      } }, '📣 Prévenir l\'équipe'),
      voice && state.view?.type === 'room' && state.view.slug !== 'douane' ? el('button', { class: 'btn', onclick: () => { close(); Voice.join(true); } }, '🎧 Écouter seulement') : null),
    el('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:8px', onclick: () => close() }, 'Fermer'));
}

// 🎶🎄 Ceux qui sont au micro : des notes de musique de chaque côté de leur pseudo et des couleurs de Noël qui clignotent
function markMic() {
  const ids = new Set();
  for (const parts of state.voice?.values?.() || []) for (const p of parts) if (!p.listener) ids.add(String(p.userId));
  document.querySelectorAll('#userList .list-item[data-uid], .msg .who[data-uid], .voice-chip[data-uid]').forEach(e => e.classList.toggle('on-mic', ids.has(e.dataset.uid)));
}
setInterval(markMic, 1000);
socket.on('voice_state', () => setTimeout(markMic, 50));
