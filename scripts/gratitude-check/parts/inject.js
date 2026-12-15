// Parts counter (from Audit C): injected before the page's own scripts (Playwright addInitScript).
// Works on the production build: everything happens at the WebGL level.
//  - classifies each shader program into a "part" by tokens from chortenScene.ts
//  - window.__cHide = Set of parts: their draws are skipped (also the lens's
//    depth pre-pass draws of the same geometry), so nothing the scene turns
//    back on each frame can undo it
//  - per frame: draw calls / triangles per part; GPU time per render pass
//    (EXT_disjoint_timer_query_webgl2), passes split at framebuffer changes
//  - compiles, links, texture uploads (with CPU time), live textures, buffers
//  - optional: freeze the quality governor (window.__cFreeze, set before load)
(() => {
  const T0 = performance.now.bind(performance);
  window.__cNow = T0;
  if (window.__cFreezeGovernor) {
    // The governor (chortenScene.ts watchFrames) ignores any frame gap over
    // 250 ms. Every call here is 300 ms after the last, so it never acts and
    // quality stays at 1. rAF timestamps (frame timing) are not affected.
    let k = 0;
    performance.now = () => T0() + ++k * 300;
  }
  const RULES = window.__cRules; // [[token, part], ...] in priority order
  const st = (window.__c = {
    frames: [], cur: null, progPart: new Map(), bufPart: new Map(), compiles: [], uploads: [],
    tex: new Map(), bufs: new Map(), rbs: new Map(), ext: null, contexts: 0, hidden: () => window.__cHide || new Set(),
  });
  // Every WebGL context the page asks for; live = not lost (forceContextLoss, or the GPU's).
  st.ctxs = new Set();
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...a) {
    const c = getContext.apply(this, a);
    if (c && /webgl/.test(a[0])) st.ctxs.add(c);
    return c;
  };
  st.liveContexts = () => [...st.ctxs].filter((g) => !g.isContextLost()).length;
  // Which context made each texture, buffer and renderbuffer: a lost context frees all of
  // its own, whether or not each was deleted. live(map) = the keys whose context is not lost.
  const owner = new WeakMap();
  st.live = (map) => [...map.keys()].filter((k) => !owner.get(k)?.isContextLost());
  const P = WebGL2RenderingContext.prototype;
  const srcOf = new WeakMap();
  const shadersOf = new WeakMap();
  const wrap = (name, before, after) => {
    const o = P[name];
    P[name] = function (...a) {
      const r0 = before ? before.call(this, a) : undefined;
      if (r0 === "skip") return;
      const r = o.apply(this, a);
      if (after) after.call(this, a, r);
      return r;
    };
  };
  wrap("shaderSource", function (a) {
    srcOf.set(a[0], a[1]);
  });
  wrap("attachShader", null, function (a) {
    const l = shadersOf.get(a[0]) || [];
    l.push(a[1]);
    shadersOf.set(a[0], l);
  });
  const classify = (src) => {
    const m = /#define SHADER_TYPE (\w+)/.exec(src);
    const builtin = m && m[1] !== "ShaderMaterial" && m[1] !== "RawShaderMaterial";
    for (const [tok, part] of RULES) if (src.includes(tok) && !(builtin && part === "copy")) return part;
    if (m) if (src.includes("getDirection( uv, faceIndex )")) return "envmap";
    return m[1] === "MeshDepthMaterial" ? "@depth" : m[1] === "MeshStandardMaterial" ? "sites" : m[1] === "MeshBasicMaterial" ? "misc" : `?${m[1]}`;
    return "?unknown";
  };
  let linkT = 0;
  wrap("compileShader", function () { linkT = T0(); }, function (a) { st.compiles.push({ t: T0(), kind: "compile", ms: T0() - linkT }); });
  wrap("linkProgram", function () { linkT = T0(); }, function (a) {
    const src = (shadersOf.get(a[0]) || []).map((s) => srcOf.get(s) || "").join("\n");
    const part = classify(src);
    st.progPart.set(a[0], part);
    if (part.startsWith("?")) (st.unknown ||= []).push(src.replace(/^[\s\S]*?void main/m, "main").slice(0, 300));
    st.compiles.push({ t: T0(), kind: "link", part, ms: T0() - linkT });
  });
  let curProg = null;
  wrap("useProgram", function (a) { curProg = a[0]; });
  // first use of a program (the driver finishes the compile then)
  const used = new WeakSet();
  // texture tracking
  let boundTex = new Map(); // unit target -> texture
  let activeUnit = 0;
  wrap("activeTexture", function (a) { activeUnit = a[0]; });
  wrap("bindTexture", function (a) { boundTex.set(`${activeUnit}:${a[0]}`, a[1]); });
  wrap("createTexture", null, function (a, t) { owner.set(t, this); st.tex.set(t, { w: 0, h: 0, fmt: 0, levels: 0, bytes: 0, label: "" }); });
  wrap("deleteTexture", function (a) { st.tex.delete(a[0]); });
  const bpp = (internal, gl) => {
    const m = { 0x8058: 4, 0x8C43: 4, 0x881A: 8, 0x8814: 16, 0x822F: 4, 0x8230: 8, 0x8229: 1, 0x822B: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8D62: 2, 0x8C3A: 4, 0x8051: 3, 0x8C41: 3, 0x1908: 4, 0x1907: 3, 0x1909: 1, 0x190A: 2, 0x1906: 1 };
    return m[internal] ?? 4;
  };
  const texRec = (gl, target) => st.tex.get(boundTex.get(`${activeUnit}:${target}`));
  const up = (name, bytes, ms, extra) => st.uploads.push({ t: T0(), name, bytes, ms, ...extra });
  wrap("texStorage2D", function () { this.__t = T0(); }, function (a) {
    const r = texRec(this, a[0]);
    if (r) { let b = 0, w = a[3], h = a[4]; for (let i = 0; i < a[1]; i++) { b += Math.max(1, w) * Math.max(1, h) * bpp(a[2]); w >>= 1; h >>= 1; } Object.assign(r, { w: a[3], h: a[4], fmt: a[2], levels: a[1], bytes: b, kind: "storage" }); }
  });
  wrap("texImage2D", function () { this.__t = T0(); }, function (a) {
    const ms = T0() - this.__t;
    const r = texRec(this, a[0] === 0x8513 ? 0x8513 : a[0] >= 0x8515 && a[0] <= 0x851A ? 0x8513 : a[0]);
    let w, h, src;
    if (a.length >= 8) { w = a[3]; h = a[4]; src = a[8]; } else { src = a[5]; w = src?.width ?? src?.videoWidth ?? 0; h = src?.height ?? 0; }
    const lvl = a[1];
    const b = w * h * bpp(a[2]);
    if (r) { if (lvl === 0) Object.assign(r, { w, h, fmt: a[2], levels: 1, bytes: b * (a[0] !== 0x0DE1 ? 1 : 1), kind: src ? (src.constructor?.name || "data") : "target" }); else { r.levels++; r.bytes += b; } }
    if (src && lvl === 0) up("texImage2D", b, ms, { w, h, src: src.constructor?.name });
  });
  wrap("texSubImage2D", function () { this.__t = T0(); }, function (a) {
    const ms = T0() - this.__t;
    const src = a.length >= 9 ? a[8] : a[6];
    const w = a.length >= 9 ? a[4] : src?.width, h = a.length >= 9 ? a[5] : src?.height;
    if (a[1] === 0) up("texSubImage2D", (w || 0) * (h || 0) * 4, ms, { w, h, src: src?.constructor?.name });
  });
  wrap("compressedTexImage2D", function () { this.__t = T0(); }, function (a) {
    const ms = T0() - this.__t;
    const r = texRec(this, a[0]);
    const bytes = a[6]?.byteLength ?? 0;
    if (r) { if (a[1] === 0) Object.assign(r, { w: a[3], h: a[4], fmt: a[2], levels: 1, bytes, kind: "compressed" }); else { r.levels++; r.bytes += bytes; } }
    if (a[1] === 0) up("compressedTexImage2D", bytes, ms, { w: a[3], h: a[4], fmt: a[2] });
  });
  wrap("compressedTexSubImage2D", function () { this.__t = T0(); }, function (a) {
    const r = texRec(this, a[0]);
    const bytes = a[8]?.byteLength ?? 0;
    if (r) { r.bytes += bytes; r.kind = "compressed"; if (a[1] === 0) r.fmt = a[6]; }
    up("compressedTexSubImage2D", bytes, T0() - this.__t, { level: a[1] });
  });
  wrap("generateMipmap", function () { this.__t = T0(); }, function (a) {
    const r = texRec(this, a[0]);
    if (r && r.levels <= 1) { r.bytes = Math.round(r.bytes * 4 / 3); r.mips = true; }
    up("generateMipmap", 0, T0() - this.__t, {});
  });
  // buffers
  let boundBuf = new Map();
  wrap("bindBuffer", function (a) { boundBuf.set(a[0], a[1]); });
  wrap("createBuffer", null, function (a, b) { owner.set(b, this); st.bufs.set(b, 0); });
  wrap("deleteBuffer", function (a) { st.bufs.delete(a[0]); });
  wrap("bufferData", function (a) { const b = boundBuf.get(a[0]); if (b) st.bufs.set(b, typeof a[1] === "number" ? a[1] : a[1]?.byteLength ?? 0); });
  wrap("createRenderbuffer", null, function (a, r) { owner.set(r, this); st.rbs.set(r, 0); });
  wrap("deleteRenderbuffer", function (a) { st.rbs.delete(a[0]); });
  let boundRb = null;
  wrap("bindRenderbuffer", function (a) { boundRb = a[1]; });
  wrap("renderbufferStorage", function (a) { if (boundRb) st.rbs.set(boundRb, a[2] * a[3] * bpp(a[1])); });
  wrap("renderbufferStorageMultisample", function (a) { if (boundRb) st.rbs.set(boundRb, a[3] * a[4] * bpp(a[2]) * a[1]); });

  // ---- passes and GPU timing ----
  let ctxGl = null;
  const pending = [];
  let q = null; // active query {query, label, frame}
  let fbLabel = "screen";
  let passFirst = null; // first part drawn in this segment
  let passIdx = 0;
  const pool = [];
  // window.__cFinish: time passes by gl.finish() at each framebuffer change
  // (forces the GPU to complete; per-pass cost, not pipelined frame cost).
  const FIN = !!window.__cFinish;
  const finish = P.finish;
  let segT = 0, seg = null;
  // A 1-pixel read of the bound framebuffer blocks until its work is done
  // (gl.finish does not, in Chrome: measured ~0.1 ms for any pass).
  const readPx = P.readPixels;
  const sync = (gl) => {
    try {
      const fmt = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT);
      const typ = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE);
      const buf = typ === gl.FLOAT ? new Float32Array(4) : typ === gl.HALF_FLOAT ? new Uint16Array(4) : typ === gl.UNSIGNED_INT ? new Uint32Array(4) : new Uint8Array(4);
      readPx.call(gl, 0, 0, 1, 1, fmt, typ, buf);
    } catch (e) { finish.call(gl); }
  };
  const finSeg = (gl) => {
    sync(gl);
    const t = T0();
    if (seg && st.cur) st.cur.passes.push({ idx: seg.idx, fb: seg.fb, first: seg.first, calls: seg.calls, ms: t - segT });
    seg = null;
    segT = t;
  };
  const startQ = (gl) => {
    if (FIN) { if (!seg) seg = { idx: passIdx, fb: fbLabel, first: null, calls: 0 }; q = seg; return; }
    if (!st.ext || q) return;
    const query = pool.pop() || gl.createQuery();
    gl.beginQuery(st.ext.TIME_ELAPSED_EXT, query);
    q = { query, frame: st.cur, idx: passIdx, fb: fbLabel, first: null, calls: 0 };
  };
  const endQ = (gl) => {
    if (FIN) { if (seg) finSeg(gl); else { sync(gl); segT = T0(); } q = null; return; }
    if (!q) return;
    gl.endQuery(st.ext.TIME_ELAPSED_EXT);
    pending.push(q);
    q = null;
  };
  const poll = (gl) => {
    if (!st.ext) return;
    const disjoint = gl.getParameter(st.ext.GPU_DISJOINT_EXT);
    for (let i = 0; i < pending.length; ) {
      const p = pending[i];
      if (!gl.getQueryParameter(p.query, gl.QUERY_RESULT_AVAILABLE)) { i++; continue; }
      const ns = gl.getQueryParameter(p.query, gl.QUERY_RESULT);
      pending.splice(i, 1);
      pool.push(p.query);
      if (!disjoint && p.frame) p.frame.passes.push({ idx: p.idx, fb: p.fb, first: p.first, calls: p.calls, ms: ns / 1e6 });
    }
  };
  const fbName = new WeakMap();
  let fbN = 0;
  wrap("bindFramebuffer", function (a) {
    if (a[0] === 0x8CA9 || a[0] === 0x8D40) {
      endQ(this);
      if (!a[1]) fbLabel = "screen";
      else { if (!fbName.has(a[1])) fbName.set(a[1], `fb${++fbN}`); fbLabel = fbName.get(a[1]); }
      passIdx++;
    }
  });
  wrap("clear", function () { if (st.cur && !q) startQ(this); if (q) q.calls += 0; });
  // the program's geometry: position buffer
  const posLoc = new WeakMap();
  const geomKey = (gl) => {
    if (!curProg) return null;
    let loc = posLoc.get(curProg);
    if (loc === undefined) { loc = gl.getAttribLocation(curProg, "position"); posLoc.set(curProg, loc); }
    return loc >= 0 ? gl.getVertexAttrib(loc, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) : null;
  };
  const tris = (mode, count, inst) => (mode === 4 ? (count / 3) * inst : mode === 5 || mode === 6 ? Math.max(0, count - 2) * inst : 0);
  const onDraw = (gl, mode, count, inst) => {
    if (ctxGl !== gl) {
      // a new context (the page mounted again): queries of the old one are dropped
      ctxGl = gl;
      st.contexts++;
      q = null;
      pending.length = 0;
      pool.length = 0;
      st.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    }
    let part = st.progPart.get(curProg) || "?unlinked";
    const g = geomKey(gl);
    if (part === "@depth" || part === "misc") {
      const bp = g && st.bufPart.get(g);
      part = bp ? `${part === "@depth" ? "depth:" : ""}${bp}` : part === "@depth" ? "depth:?" : part;
    } else if (g && !st.bufPart.has(g)) st.bufPart.set(g, part);
    const base = part.startsWith("depth:") ? part.slice(6) : part;
    const hid = st.hidden();
    if (hid.has(base) || hid.has(part) || (part.startsWith("depth:") && hid.has("lens"))) return "skip";
    if (st.cur) {
      if (!q) startQ(gl);
      if (q && !q.first) q.first = part;
      if (q) q.calls++;
      const f = st.cur;
      const e = (f.parts[part] ||= { calls: 0, tris: 0, points: 0 });
      e.calls++;
      e.tris += tris(mode, count, inst);
      if (mode === 0) e.points += count * inst;
      if (!used.has(curProg)) { used.add(curProg); f.firstUse.push(part); }
    }
  };
  wrap("drawArrays", function (a) { return onDraw(this, a[0], a[2], 1); });
  wrap("drawElements", function (a) { return onDraw(this, a[0], a[1], 1); });
  wrap("drawArraysInstanced", function (a) { return onDraw(this, a[0], a[2], a[3]); });
  wrap("drawElementsInstanced", function (a) { return onDraw(this, a[0], a[1], a[4]); });

  // ---- frames, grouped by rAF timestamp ----
  const raf = window.requestAnimationFrame.bind(window);
  let curTs = -1;
  const close = () => {
    if (!st.cur) return;
    if (ctxGl) { endQ(ctxGl); poll(ctxGl); }
    st.frames.push(st.cur);
    if (st.frames.length > 60000) st.frames.splice(0, 10000);
    st.cur = null;
  };
  window.requestAnimationFrame = (cb) => raf((ts) => {
    if (ts !== curTs) {
      close();
      curTs = ts;
      st.cur = { ts, js: 0, parts: {}, passes: [], firstUse: [], up0: st.uploads.length, c0: st.compiles.length };
    }
    const s = T0();
    try { cb(ts); } finally { st.cur && (st.cur.js += T0() - s); if (ctxGl) endQ(ctxGl); }
  });
})();
