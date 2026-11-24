// Revision Hub design: fluted glass room, a standalone version of the hub's background (13 November 2026).
// mountFlute(opts) puts one fixed canvas behind the page and draws only the room: the room colour, a soft glow of the accent
// in the middle, and vertical glass reeds on both sides that fade in from a clear middle (rings round a card on phones).
// Use with design.css / design.js (it reads --room, --accent and data-mood from <html>). Inline it at the end of <body>.
// Options, all optional: accent (CSS colour, default the page's --accent), around (an element: the clear middle follows it),
// clear (px, or a function of the screen width giving px: half-width of the clear middle with no `around`, at every width), reed (px, default 40), strength (default 0.6),
// animate (default false: a slow light wave, never with reduced motion). Returns { redraw(), destroy() }.
// A page at rest runs no animation: it draws on mount, resize, Night / Day, `around` moving and fonts loading.
// Without WebGL a static CSS stand-in (striped reeds under a mask, and the glow) takes its place.
(() => {
  const FS_BODY = `
uniform vec2 uRes, uCenter, uBox; uniform float uDpr, uR, uTime, uDay, uRing; uniform vec3 uRoom, uGlow, uFl;
// how far q is out into the reeds, in px: straight reeds from uFl.x off the middle on both sides,
// or rings that follow the box's outline from uFl.x off it
float boxSd(vec2 v){ vec2 q = abs(v) - uBox*0.5 + uR; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uR; }
float flDist(vec2 q){ return uRing > 0.5 ? boxSd(q) - uFl.x : abs(q.x) - uFl.x; }
float flSpan(){ return max(uRing > 0.5 ? max(uCenter.y, uRes.y - uCenter.y) - uBox.y*0.5 - uFl.x : uRes.x*0.5 - uFl.x, 1.0); }
float hash(vec2 v){ return fract(sin(dot(v, vec2(12.9898, 78.233)))*43758.5453); }
// how much light is behind the reeds at q: none where they start, full at the screen's edge, its edge a slow wave
float lightAt(vec2 q){
  float side = uRing > 0.5 ? q.x/uRes.x : q.x < 0.0 ? -1.0 : 1.0;   // rings run across the middle: no seam there
  float o = clamp(flDist(q)/flSpan(), 0.0, 1.0);
  float y = q.y/uRes.y;
  float wave = sin(y*3.4 + o*2.6 + uTime*0.22 + side*1.3) + 0.45*sin(y*7.3 - uTime*0.31 + o*4.0 - side);
  return smoothstep(0.0, 0.8, o)*(0.3 + 0.7*smoothstep(-0.7, 0.9, wave));
}
void main(){
  vec2 fc = vec2(gl_FragCoord.x, uRes.y*uDpr - gl_FragCoord.y)/uDpr;
  vec2 p = fc - uCenter;
  // every reed is a small cylinder lens that mirrors and squeezes the room behind it (uFl.z: how strongly). They grow in
  // over half their reach (fw), so the clear middle melts into them. fn points outward across the reeds; pb is where
  // the room is seen through them.
  vec2 pb = p, fn = vec2(p.x < 0.0 ? -1.0 : 1.0, 0.0);
  float fe = flDist(p);
  float fw = smoothstep(0.0, max(uFl.y*2.5, flSpan()*0.5), fe);
  float ft = fract(max(fe, 0.0)/uFl.y) - 0.5;
  if (uRing > 0.5) fn = normalize(vec2(flDist(p + vec2(1.0, 0.0)) - flDist(p - vec2(1.0, 0.0)), flDist(p + vec2(0.0, 1.0)) - flDist(p - vec2(0.0, 1.0))) + 1e-5);
  float lens = sin(3.14159*ft)*uFl.y*uFl.z*fw; pb -= fn*lens;
  vec2 q = pb/vec2(uRes.x*0.46, uRes.y*0.42);
  float glow = exp(-dot(q, q)*1.3);
  vec3 bg = mix(uRoom, uGlow, glow*mix(0.36, 0.24, uDay));
  if (fw > 0.0) {
    // behind the reeds: the accent rises from the screen's edges and fades, duller and dimmer, towards the middle;
    // each channel is seen through a slightly different lens (the rainbow fringes of real glass)
    vec3 I = vec3(lightAt(pb + fn*lens*0.14), lightAt(pb), lightAt(pb - fn*lens*0.14));
    float o = smoothstep(0.0, 1.0, clamp(fe/flSpan(), 0.0, 1.0));
    vec3 grey = vec3(dot(uGlow, vec3(0.3, 0.59, 0.11)));
    vec3 tone = mix(mix(grey, uGlow, 0.3 + 0.7*o), mix(uGlow, vec3(1.0), 0.3), I*I*0.7);
    bg = mix(mix(bg, tone, I*0.95), mix(bg, mix(tone, vec3(1.0), 0.3), I*0.5), uDay);
    // the reeds' own light: lit in their middle, darker at their sides, a fine bright line where two meet, a little grain
    float prof = cos(3.14159*ft);
    float hair = 1.0 - smoothstep(0.0, 1.3, (0.5 - abs(ft))*uFl.y);
    float spec = pow(clamp(1.0 - abs(ft + 0.18*fn.x)*3.0, 0.0, 1.0), 4.0);
    bg *= mix(1.0, mix(0.42 + 0.72*prof, 0.84 + 0.2*prof, uDay), fw);
    bg += fw*(hair*mix(0.08, 0.12, uDay) + spec*mix(0.05, 0.08, uDay)*(0.4 + I.g)) + (hash(fc) - 0.5)*0.035*fw;
  }
  FRAG = vec4(bg, 1.0);
}`;
  const UNIFORMS = ['uRes', 'uCenter', 'uBox', 'uDpr', 'uR', 'uTime', 'uDay', 'uRing', 'uRoom', 'uGlow', 'uFl'];

  window.mountFlute = (opts = {}) => {
    const root = document.documentElement, body = document.body;
    const reed = opts.reed || 40, strength = opts.strength == null ? 0.6 : opts.strength, around = opts.around || null;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, loop = !!opts.animate && !reduce;
    const cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';
    body.prepend(cv);
    // a layer at z-index -1 sits under the body's own background, which design.css paints with the room: clear it while
    // the flute is mounted (<html> still paints the room), so the reeds show whatever the body's height
    const bodyBg = body.style.background; body.style.background = 'transparent';

    // any CSS colour to [r, g, b] in 0..1, through a 1x1 canvas
    const px = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    px.canvas.width = px.canvas.height = 1;
    const parse = c => { px.clearRect(0, 0, 1, 1); px.fillStyle = '#000'; px.fillStyle = c; px.fillRect(0, 0, 1, 1); return Array.from(px.getImageData(0, 0, 1, 1).data.slice(0, 3), v => v / 255); };
    const token = n => getComputedStyle(root).getPropertyValue(n).trim();
    const isDay = () => root.dataset.mood === 'day';
    const room = () => parse(token('--room') || (isDay() ? '#e6e9f1' : '#0a0d1a'));
    const glow = () => parse(opts.accent || token('--accent') || '#0f9d6b');

    // where the reeds sit, in px of the viewport
    function geom() {
      const W = innerWidth, H = innerHeight, narrow = W < 700;
      const r = around && around.getBoundingClientRect();
      if (r && narrow) {
        const rad = Math.min(parseFloat(getComputedStyle(around).borderTopLeftRadius) || 0, r.width / 2, r.height / 2);
        return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, bw: r.width, bh: r.height, rad, x: 6, w: reed * 0.45, ring: 1 };
      }
      const cl = typeof opts.clear === 'function' ? opts.clear(W) : opts.clear;   // a number, or a function of the screen width
      const x = r ? r.width / 2 + 24 : cl != null ? cl : narrow ? W * 0.12 : Math.min(360, W * 0.3);
      return { cx: r ? r.left + r.width / 2 : W / 2, cy: r ? r.top + r.height / 2 : H / 2, bw: 0, bh: 0, rad: 0, x, w: reed, ring: 0 };
    }

    let gl = null, U = {}, raf = 0, queued = 0, dead = false, fallback = null, t0 = performance.now();
    const cleanups = [];

    function init() {
      const o = { antialias: false, premultipliedAlpha: true, alpha: false, preserveDrawingBuffer: false };
      let g = cv.getContext('webgl2', o), head, VS;
      if (g) {
        head = '#version 300 es\nprecision highp float;\nout vec4 fragOut;\n#define FRAG fragOut\n';
        VS = '#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
      } else {
        g = cv.getContext('webgl', o);
        if (!g) throw new Error('no WebGL');
        head = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n#define FRAG gl_FragColor\n';
        VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
      }
      const sh = (t, src) => { const s = g.createShader(t); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(g.getShaderInfoLog(s)); return s; };
      const prog = g.createProgram();
      g.attachShader(prog, sh(g.VERTEX_SHADER, VS)); g.attachShader(prog, sh(g.FRAGMENT_SHADER, head + FS_BODY)); g.linkProgram(prog);
      if (!g.getProgramParameter(prog, g.LINK_STATUS) && !g.isContextLost()) throw new Error(g.getProgramInfoLog(prog));
      g.useProgram(prog);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      const loc = g.getAttribLocation(prog, 'p'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
      U = {}; UNIFORMS.forEach(n => U[n] = g.getUniformLocation(prog, n));
      gl = g;
    }

    function draw() {
      queued = 0;
      if (dead || !gl) return;
      const dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight, G = geom();
      const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
      if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
      gl.viewport(0, 0, pw, ph);
      gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uCenter, G.cx, G.cy); gl.uniform2f(U.uBox, G.bw, G.bh);
      gl.uniform1f(U.uDpr, dpr); gl.uniform1f(U.uR, G.rad); gl.uniform1f(U.uRing, G.ring);
      gl.uniform1f(U.uTime, loop ? (performance.now() - t0) / 1000 : 0); gl.uniform1f(U.uDay, isDay() ? 1 : 0);
      gl.uniform3fv(U.uRoom, room()); gl.uniform3fv(U.uGlow, glow());
      gl.uniform3f(U.uFl, G.x, G.w, strength);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    // one frame per animation frame at most, however many things ask for it
    const redraw = () => { if (!queued && !dead) queued = requestAnimationFrame(draw); };

    // no WebGL (or the context is lost): the canvas goes and a static stand-in, striped reeds under a mask, takes its place
    function useFallback() {
      if (dead) return;
      cancelAnimationFrame(raf); cancelAnimationFrame(queued); queued = 0; gl = null;
      cv.remove(); dropFallback();
      const rm = Array.from(room(), v => Math.round(v * 255)).join(','), ac = Array.from(glow(), v => Math.round(v * 255)).join(',');
      const tone = isDay() ? '0,0,0' : '255,255,255';
      const layer = css => { const d = document.createElement('div'); d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;' + css; return d; };
      const MASK = 'linear-gradient(90deg,#000,transparent 35%,transparent 65%,#000)';
      // the room and its glow fill the screen; the stripes sit above them, faded out in the clear middle by the mask
      const glowLayer = layer(`background:radial-gradient(ellipse 46% 42% at 50% 50%,rgba(${ac},.3),rgba(${ac},0) 70%),rgb(${rm})`);
      fallback = layer(`background:repeating-linear-gradient(90deg,rgba(${tone},.1) 0 ${reed / 2}px,rgba(${tone},0) ${reed / 2}px ${reed}px);mask-image:${MASK};-webkit-mask-image:${MASK}`);
      body.prepend(fallback); body.prepend(glowLayer);
      fallback.glowLayer = glowLayer;
    }
    function dropFallback() {
      if (fallback) { fallback.glowLayer.remove(); fallback.remove(); fallback = null; }
    }

    // the light wave: a loop only when asked for, never in a hidden tab
    function tick() { draw(); raf = requestAnimationFrame(tick); }
    function sync() { cancelAnimationFrame(raf); raf = 0; if (loop && gl && !document.hidden) raf = requestAnimationFrame(tick); }

    try { init(); } catch (e) { useFallback(); }
    // design.css fades the room and accent colours over 0.8 s on a Night / Day change: draw every frame until they settle
    // (the stand-in has its colours baked in, so it is rebuilt once they have)
    let until = 0;
    function glide() {
      if (dead) return;
      if (fallback) { until = 0; setTimeout(() => fallback && useFallback(), 900); return; }
      draw(); if (performance.now() < until) requestAnimationFrame(glide);
    }
    const mo = new MutationObserver(() => { const idle = performance.now() >= until; until = performance.now() + 900; if (idle) glide(); }); mo.observe(root, { attributes: true });
    cleanups.push(() => mo.disconnect());
    if (gl) {
      const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); cleanups.push(() => t.removeEventListener(ev, fn, o)); };
      on(cv, 'webglcontextlost', e => { e.preventDefault(); useFallback(); });
      on(window, 'resize', redraw);
      on(document, 'visibilitychange', sync);
      if (around) on(window, 'scroll', redraw, { passive: true });
      if (around && window.ResizeObserver) { const ro = new ResizeObserver(redraw); ro.observe(around); cleanups.push(() => ro.disconnect()); }
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
      draw(); sync();
    }

    return {
      redraw,
      destroy() { dead = true; cancelAnimationFrame(raf); cancelAnimationFrame(queued); cleanups.forEach(f => f()); cv.remove(); dropFallback(); body.style.background = bodyBg; },
    };
  };
})();
