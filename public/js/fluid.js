// The Paradise — 🌈 La traînée fluide : de la fumée de couleur qui suit la souris (ou le doigt), comme de l'encre dans l'eau
// Une petite simulation de fluide sur la carte graphique (WebGL 2) : la vitesse est transportée, on garde les tourbillons,
// on retire la divergence (le fluide ne se comprime pas), puis la couleur suit le courant et s'efface doucement.
// Elle est posée par-dessus le site sans gêner les clics, et ne s'affiche pas dans la Ville ni dans les jeux 3D.
// Elle s'arrête toute seule quand on ne bouge plus (pour la batterie). On peut la couper dans le menu.
(() => {
  const OFF_KEY = 'lc_fluid';
  let off = false; try { off = localStorage.getItem(OFF_KEY) === '0'; } catch (e) {}
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) off = true;
  const busy = () => document.body.classList.contains('island-open') || window.Casino?.active?.() || window.Bowling?.active?.() || window.LaserGame?.active?.() || window.Outfits?.isOpen?.() || window.Garage?.isOpen?.() || document.hidden;
  const small = Math.min(innerWidth, innerHeight) < 700;
  const C = { SIM: small ? 96 : 128, DYE: small ? 384 : 768, DENS: .975, VEL: .985, PRESS: .8, ITER: small ? 14 : 20, CURL: 22, RADIUS: small ? .34 : .28, FORCE: 5200 };
  const canvas = document.createElement('canvas'); canvas.className = 'fluid-fx'; canvas.setAttribute('aria-hidden', 'true');
  let gl = null, ok = false;
  function setup() {
    gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    if (!gl) return false;
    const hf = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); if (!hf) return false;
    gl.getExtension('OES_texture_float_linear');
    return true;
  }
  // ---------- les petits programmes de la carte graphique ----------
  const VS = `#version 300 es
  in vec2 p; out vec2 uv, L, R, T, B; uniform vec2 tx;
  void main(){ uv = p * .5 + .5; L = uv - vec2(tx.x, 0.); R = uv + vec2(tx.x, 0.); T = uv + vec2(0., tx.y); B = uv - vec2(0., tx.y); gl_Position = vec4(p, 0., 1.); }`;
  const FS = {
    splat: `uniform sampler2D t; uniform float ar; uniform vec3 col; uniform vec2 pt; uniform float r;
      void main(){ vec2 d = uv - pt; d.x *= ar; vec3 s = exp(-dot(d, d) / r) * col; o = vec4(texture(t, uv).xyz + s, 1.); }`,
    adv: `uniform sampler2D v, s; uniform vec2 tx; uniform float dt, dis;
      void main(){ vec2 c = uv - dt * texture(v, uv).xy * tx; o = dis * texture(s, c); o.a = 1.; }`,
    div: `uniform sampler2D v; void main(){ float l = texture(v, L).x, r = texture(v, R).x, t = texture(v, T).y, b = texture(v, B).y; vec2 c = texture(v, uv).xy;
      if (L.x < 0.) l = -c.x; if (R.x > 1.) r = -c.x; if (T.y > 1.) t = -c.y; if (B.y < 0.) b = -c.y; o = vec4(.5 * (r - l + t - b), 0., 0., 1.); }`,
    curl: `uniform sampler2D v; void main(){ o = vec4(.5 * (texture(v, R).y - texture(v, L).y - texture(v, T).x + texture(v, B).x), 0., 0., 1.); }`,
    vort: `uniform sampler2D v, c; uniform float k, dt; void main(){ float l = texture(c, L).x, r = texture(c, R).x, t = texture(c, T).x, b = texture(c, B).x, m = texture(c, uv).x;
      vec2 f = .5 * vec2(abs(t) - abs(b), abs(r) - abs(l)); f /= length(f) + .0001; f *= k * m; f.y *= -1.; o = vec4(clamp(texture(v, uv).xy + f * dt, -1000., 1000.), 0., 1.); }`,
    press: `uniform sampler2D p, d; void main(){ o = vec4((texture(p, L).x + texture(p, R).x + texture(p, B).x + texture(p, T).x - texture(d, uv).x) * .25, 0., 0., 1.); }`,
    grad: `uniform sampler2D p, v; void main(){ vec2 g = vec2(texture(p, R).x - texture(p, L).x, texture(p, T).x - texture(p, B).x); o = vec4(texture(v, uv).xy - g, 0., 1.); }`,
    mul: `uniform sampler2D t; uniform float k; void main(){ o = k * texture(t, uv); }`,
    show: `uniform sampler2D t; void main(){ vec3 c = texture(t, uv).rgb; c = pow(c, vec3(.85)); float a = clamp(max(c.r, max(c.g, c.b)), 0., 1.); o = vec4(c * a, a) * .95; }`,
  };
  const P = {};
  function prog(name) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; precision highp sampler2D; in vec2 uv, L, R, T, B; out vec4 o; ${FS[name]}`));
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  // ---------- les textures (on lit dans l'une et on écrit dans l'autre, puis on échange) ----------
  function fbo(w, h, fmt) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt[0], w, h, 0, fmt[1], gl.HALF_FLOAT, null);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h, tx: [1 / w, 1 / h] };
  }
  const pair = (w, h, fmt) => { let a = fbo(w, h, fmt), b = fbo(w, h, fmt); return { get r() { return a; }, get w() { return b; }, swap() { [a, b] = [b, a]; } }; };
  let vel, dye, div, curl, pres, W = 0, H = 0;
  const size = base => { const ar = innerWidth / innerHeight; return ar > 1 ? [Math.round(base * ar), base] : [base, Math.round(base / ar)]; };
  function resize() {
    const dpr = Math.min(1.5, devicePixelRatio || 1), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (w === W && h === H) return; W = canvas.width = w; H = canvas.height = h;
    const [sw, sh] = size(C.SIM), [dw, dh] = size(C.DYE), RG = [gl.RG16F, gl.RG], RGBA = [gl.RGBA16F, gl.RGBA], R1 = [gl.R16F, gl.RED];
    vel = pair(sw, sh, RG); dye = pair(dw, dh, RGBA); div = fbo(sw, sh, R1); curl = fbo(sw, sh, R1); pres = pair(sw, sh, R1);
  }
  function init() {
    if (!setup()) return false;
    try { for (const k of Object.keys(FS)) P[k] = prog(k); } catch (e) { console.warn('traînée fluide', e); return false; }
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    const e = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.enableVertexAttribArray(0);
    resize(); addEventListener('resize', resize);
    return true;
  }
  let unit = 0;
  const use = (name, target) => { const pr = P[name]; gl.useProgram(pr.p); unit = 0; if (target) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.f); gl.viewport(0, 0, target.w, target.h); gl.uniform2f(pr.u.tx, ...target.tx); } else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); } return pr; };
  const tex = (pr, name, o) => { gl.uniform1i(pr.u[name], unit); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, o.t); unit++; };
  const draw = () => gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  function splat(x, y, dx, dy, col) {
    let pr = use('splat', vel.w); tex(pr, 't', vel.r); gl.uniform1f(pr.u.ar, W / H); gl.uniform2f(pr.u.pt, x, y); gl.uniform3f(pr.u.col, dx, dy, 0); gl.uniform1f(pr.u.r, C.RADIUS / 100); draw(); vel.swap();
    pr = use('splat', dye.w); tex(pr, 't', dye.r); gl.uniform1f(pr.u.ar, W / H); gl.uniform2f(pr.u.pt, x, y); gl.uniform3f(pr.u.col, ...col); gl.uniform1f(pr.u.r, C.RADIUS / 100); draw(); dye.swap();
  }
  function step(dt) {
    gl.disable(gl.BLEND);
    let pr = use('curl', curl); tex(pr, 'v', vel.r); draw();
    pr = use('vort', vel.w); tex(pr, 'v', vel.r); tex(pr, 'c', curl); gl.uniform1f(pr.u.k, C.CURL); gl.uniform1f(pr.u.dt, dt); draw(); vel.swap();
    pr = use('div', div); tex(pr, 'v', vel.r); draw();
    pr = use('mul', pres.w); tex(pr, 't', pres.r); gl.uniform1f(pr.u.k, C.PRESS); draw(); pres.swap();
    for (let i = 0; i < C.ITER; i++) { pr = use('press', pres.w); tex(pr, 'p', pres.r); tex(pr, 'd', div); draw(); pres.swap(); }
    pr = use('grad', vel.w); tex(pr, 'p', pres.r); tex(pr, 'v', vel.r); draw(); vel.swap();
    pr = use('adv', vel.w); tex(pr, 'v', vel.r); tex(pr, 's', vel.r); gl.uniform1f(pr.u.dt, dt); gl.uniform1f(pr.u.dis, C.VEL); draw(); vel.swap();
    pr = use('adv', dye.w); tex(pr, 'v', vel.r); tex(pr, 's', dye.r); gl.uniform2f(pr.u.tx, ...vel.r.tx); gl.uniform1f(pr.u.dt, dt); gl.uniform1f(pr.u.dis, C.DENS); draw(); dye.swap();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    pr = use('show', null); tex(pr, 't', dye.r); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); draw();
  }
  // ---------- la souris, le doigt ----------
  let hue = Math.random(), last = null, raf = 0, prevT = 0, quietAt = 0;
  const color = () => { hue = (hue + .009) % 1; const h = hue * 6, i = Math.floor(h), f = h - i, q = 1 - f, v = [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][i % 6]; return v.map(c => c * .3); };
  function move(x, y) {
    if (off || !ok || busy()) { last = null; return; }
    const nx = x / innerWidth, ny = 1 - y / innerHeight;
    if (last) { const dx = (nx - last[0]) * C.FORCE, dy = (ny - last[1]) * C.FORCE; if (Math.abs(dx) + Math.abs(dy) > .5) { splat(nx, ny, dx, dy, color()); wake(); } }
    last = [nx, ny];
  }
  function wake() { quietAt = performance.now() + 5000; canvas.classList.add('on'); if (!raf) { prevT = performance.now(); raf = requestAnimationFrame(loop); } }
  function loop(t) {
    raf = 0; if (off || busy()) { canvas.classList.remove('on'); return; }
    const dt = Math.min(.033, (t - prevT) / 1000 || .016); prevT = t; step(dt);
    if (t < quietAt) raf = requestAnimationFrame(loop); else { canvas.classList.remove('on'); gl.clearColor(0, 0, 0, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clear(gl.COLOR_BUFFER_BIT); }
  }
  const start = () => {
    if (ok || off) return; document.body.append(canvas); ok = init(); if (!ok) { canvas.remove(); return; }
    addEventListener('pointermove', e => { if (e.pointerType === 'touch' && !e.isPrimary) return; move(e.clientX, e.clientY); }, { passive: true });
    addEventListener('touchmove', e => { const t = e.touches[0]; if (t) move(t.clientX, t.clientY); }, { passive: true });
    addEventListener('pointerdown', e => { last = null; move(e.clientX, e.clientY); }, { passive: true });
    addEventListener('touchend', () => { last = null; }, { passive: true });
  };
  window.FluidFx = { on: () => !off, toggle(v) { off = v === undefined ? !off : !v; try { localStorage.setItem(OFF_KEY, off ? '0' : '1'); } catch (e) {} if (!off) { start(); } else canvas.classList.remove('on'); return !off; } };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
})();
