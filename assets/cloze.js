/* 首頁的滑動敘事。這個檔是共用工具：捲動進度、字幕、WebGL；每個場景各一個檔案。
   一個場景是一段很高的 <section class="scene">，裡面的 .pin 會黏在畫面上，捲動進度 p 從 0 走到 1。
   沒有 .pin 的段落也可以用：p 是它從畫面下緣進來（0）到上緣離開（1）。 */
const Cloze = (() => {
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
  const ramp = (p, a, b) => { const t = clamp((p - a) / (b - a)); return t * t * (3 - 2 * t) };      /* p 從 a 走到 b 時，平滑地由 0 變 1 */
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  /* ---------- 捲動：只有看得到的場景才會畫；沒有東西在動就停下來，不耗電 ---------- */
  const list = []; let raf = 0, last = 0;
  const watch = new IntersectionObserver(es => { es.forEach(e => { const s = list.find(x => x.el === e.target); s.near = e.isIntersecting; if (s.near && !s.ready) { s.ready = true; s.o.start?.() } if (!s.near) s.o.rest?.() }); wake() }, { rootMargin: '60% 0px' });
  const only = new URLSearchParams(location.search).get('only');      /* 開發用：網址加 ?only=tide，只跑 .tide 那一個場景 */
  function scene(el, o) { if (!el || (only && !el.matches('.' + only))) return; const s = { el, o, pin: el.querySelector('.pin'), p: null, near: false, ready: false, dirty: true }; list.push(s); watch.observe(el); return { redraw() { s.dirty = true; wake() }, get p() { return s.p ?? 0 } } }
  function tick(t) {
    raf = 0; const dt = Math.min(.05, (t - last) / 1000); last = t; let busy = false; const H = innerHeight;
    for (const s of list) if (s.near && !document.hidden) {
      const r = s.el.getBoundingClientRect(); if (r.bottom < 0 || r.top > H) continue;
      const goal = clamp(s.pin ? -r.top / Math.max(1, r.height - s.pin.offsetHeight) : (H - r.top) / (H + r.height)), live = s.o.live && !still.matches;
      const p = s.p === null || still.matches ? goal : goal + (s.p - goal) * Math.exp(-dt * 11), at = Math.abs(p - goal) < 3e-4 ? goal : p;
      if (at !== s.p || live || s.dirty) { s.p = at; s.dirty = false; s.o.frame(at, still.matches ? 8 : t / 1000, dt) }
      if (live || at !== goal) busy = true;
    }
    if (busy) raf = requestAnimationFrame(tick);
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick) };
  addEventListener('scroll', wake, { passive: true }); addEventListener('resize', () => { list.forEach(s => s.dirty = true); wake() }); document.addEventListener('visibilitychange', wake);

  /* ---------- 字幕：<div class="beat" data-at="起 迄">，進度走到這一段才出現 ---------- */
  function captions(el) {
    const b = [...el.querySelectorAll('.beat')].map(e => { const [a, z] = e.dataset.at.split(' ').map(Number); return { e, a, z, on: null } });
    return p => { for (const x of b) { const w = Math.min(.045, (x.z - x.a) * .28), i = x.a <= 0 ? 1 : ramp(p, x.a, x.a + w), o = x.z >= 1 ? 0 : ramp(p, x.z - w, x.z), v = i * (1 - o); if (v === x.on) continue; x.on = v; x.e.style.opacity = v.toFixed(3); x.e.style.transform = `translate3d(0,${((1 - i) * 34 - o * 34).toFixed(1)}px,0)`; x.e.style.visibility = v < .01 ? 'hidden' : 'visible' } };
  }

  /* ---------- WebGL：一張畫布、一段片段著色器 ---------- */
  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
vec3 film(vec3 c,vec2 px){c=1.-exp(-c);return pow(c,vec3(.4545))+(hash(px)-.5)/160.;}`;
  /* 直接從電腦打開檔案（file://）時，瀏覽器不讓 WebGL 讀圖片，就用沒有 WebGL 的定格畫面 */
  const sealed = location.protocol === 'file:' || self.origin === 'null';
  function gl(canvas, frag, o = {}) {
    const g = !sealed && canvas.getContext('webgl', { alpha: !!o.alpha, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); if (!g) return null;
    let U = {}, dead = false, scale = 1, slow = 0, seen = 0; const tex = {}, held = {};
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS) && !g.isContextLost()) throw Error(g.getShaderInfoLog(x)); return x };
    function boot() {
      const P = g.createProgram(); g.attachShader(P, sh(g.VERTEX_SHADER, VERT)); g.attachShader(P, sh(g.FRAGMENT_SHADER, 'precision highp float;uniform vec2 R;uniform float T;' + NOISE + frag)); g.linkProgram(P); g.useProgram(P);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.bindAttribLocation(P, 0, 'a'); const at = g.getAttribLocation(P, 'a'); g.enableVertexAttribArray(at); g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);
      U = {}; const n = g.getProgramParameter(P, g.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = g.getActiveUniform(P, i), k = a.name.replace('[0]', ''); U[k] = { at: g.getUniformLocation(P, a.name), type: a.type, size: a.size } }
      Object.entries(held).forEach(([k, v]) => put(k, v)); Object.entries(tex).forEach(([k, v]) => v.img && load(k, v));
    }
    function put(k, v) { held[k] = v; const u = U[k]; if (!u) return; const a = Array.isArray(v) ? v : [v]; if (u.size > 1) { const w = a.length / u.size; g[`uniform${w}fv`](u.at, a) } else g[`uniform${a.length}f`](u.at, ...a) }
    function load(k, v) {
      const i = v.unit ??= Object.values(tex).filter(x => x !== v && x.unit !== undefined).length; g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, v.t = g.createTexture()); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, v.img);
      const w = v.img.naturalWidth || v.img.width, h = v.img.naturalHeight || v.img.height, two = x => (x & (x - 1)) === 0, mip = v.mip && two(w) && two(h);
      if (mip) g.generateMipmap(g.TEXTURE_2D); const s = (p, x) => g.texParameteri(g.TEXTURE_2D, p, x); s(g.TEXTURE_MIN_FILTER, mip ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR); s(g.TEXTURE_MAG_FILTER, g.LINEAR); s(g.TEXTURE_WRAP_S, v.wrap && two(w) ? g.REPEAT : g.CLAMP_TO_EDGE); s(g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      const u = U[k]; if (u) g.uniform1i(u.at, i);
    }
    const api = {
      set(o) { for (const k in o) put(k, o[k]); return api },
      /* 圖片網址、<img> 或 <canvas> 都可以；o：{mip, wrap} */
      texture(k, src, opt = {}) { const v = tex[k] ??= {}; Object.assign(v, opt); const go = img => { v.img = img; if (!dead) load(k, v); api.onload?.() }; if (typeof src !== 'string') { go(src); return Promise.resolve() } return new Promise(ok => { const i = new Image(); i.decoding = 'async'; i.onload = () => { go(i); ok() }; i.onerror = () => ok(); i.src = src }) },
      fit() {
        const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return false; let k = Math.min(devicePixelRatio || 1, 2) * scale; const max = (o.pixels || 1.1e6) * scale; if (w * h * k * k > max) k = Math.sqrt(max / (w * h));
        const W = Math.round(w * k), H = Math.round(h * k); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; g.viewport(0, 0, W, H) } api.w = w; api.h = h; return true
      },
      draw(t, dt) { if (dead || !api.fit()) return; if (dt && dt < .05) { slow = slow * .95 + dt * .05; if (++seen > 45 && slow > .026 && scale > .5) { scale *= .82; seen = 0; slow = .016 } } put('R', [canvas.width, canvas.height]); put('T', t % 4000); g.drawArrays(g.TRIANGLES, 0, 3) }
    };
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true }); canvas.addEventListener('webglcontextrestored', () => { dead = false; boot(); api.onload?.() });
    try { boot() } catch (e) { console.warn(e); return null }
    return api;
  }
  /* 沒有 WebGL：留著 <img class="still"> 的定格畫面 */
  const stage = (el, frag, o) => { const c = el.querySelector('canvas'), x = c && gl(c, frag, o); el.classList.toggle('no-gl', !x); return x };

  /* ---------- 進場：.rise 捲進畫面時浮上來，只做一次 ---------- */
  function reveal(root = document) { const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { rootMargin: '0px 0px -8% 0px', threshold: .12 }); root.querySelectorAll('.rise:not(.in)').forEach(e => io.observe(e)) }
  /* 導覽列的深淺：看畫面最上面那條線落在哪一段。.dark 的段落永遠是深色，其餘跟著日間／夜間 */
  function bar(tone) { if (document.body.dataset.bar === tone) return; document.body.dataset.bar = tone; dispatchEvent(new Event('bartone')) }      /* 手機狀態列的顏色由 app.js 跟著改 */
  function barTone() { const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) bar(getComputedStyle(e.target).colorScheme.includes('dark') ? 'dark' : 'light') }), { rootMargin: '-24px 0px -96% 0px' }), all = document.querySelectorAll('.home>.scene,.home>.band'); all.forEach(e => io.observe(e)); new MutationObserver(() => all.forEach(e => { io.unobserve(e); io.observe(e) })).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }) }
  /* <button data-to="idx">：捲到 id 是 idx 的那一段。不用 #網址，才不會被當成換節 */
  document.addEventListener('click', e => { const b = e.target.closest('[data-to]'), to = b && document.getElementById(b.dataset.to); if (to) { e.preventDefault(); scrollTo({ top: scrollY + to.getBoundingClientRect().top - 48, behavior: still.matches ? 'auto' : 'smooth' }) } });
  const asset = n => 'assets/' + n;

  const starts = []; let begun = false;
  return { clamp, mix, ramp, css, still, bar, scene, captions, gl, stage, wake, reveal, asset, add: f => starts.push(f), begin() { if (begun) return; begun = true; starts.forEach(f => { try { f() } catch (e) { console.error(e) } }); reveal(); barTone() } };
})();
/* 把一段文字壓成可以搬來搬去的一串，備份和同步共用。能壓縮就壓縮（開頭是 C1.），瀏覽器太舊就原樣（C0.）。 */
const ZIP = (() => {
  const b64 = { to: a => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s) }, from: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)) };
  const pipe = async (a, s) => new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(s)).arrayBuffer());
  async function pack(text) { const a = new TextEncoder().encode(text); try { return 'C1.' + b64.to(await pipe(a, new CompressionStream('deflate-raw'))) } catch (e) { return 'C0.' + b64.to(a) } }
  /* 打不開就丟出錯誤，訊息是代號：what 不是這種格式、old 瀏覽器太舊、hurt 不完整 */
  async function open(s) {
    const m = s.replace(/\s+/g, '').match(/^(C[01])\.([A-Za-z0-9+/=]+)$/); if (!m) throw Error('what'); let a; try { a = b64.from(m[2]) } catch (e) { throw Error('hurt') }
    if (m[1] === 'C1') { if (!('DecompressionStream' in globalThis)) throw Error('old'); try { a = await pipe(a, new DecompressionStream('deflate-raw')) } catch (e) { throw Error('hurt') } } return new TextDecoder().decode(a);
  }
  return { pack, open };
})();
/* 兩台裝置的紀錄合成一份（只有計算，不碰畫面；tests/merge.mjs 會單獨測它）。
   b 是上次同步完的樣子，m 是這台裝置現在的，t 是雲端現在的。只有一邊改過，就用改過的那一邊；兩邊都改過，留背得比較多的那一邊。
   沒有 b：這台裝置第一次接上這個帳號，兩邊有的全部留下來，不會有東西被當成「刪掉了」。 */
const MERGE = (() => {
  /* 寫成文字來比。欄位照固定的順序寫：{s,r} 和 {r,s} 是一樣的 */
  const sort = v => Array.isArray(v) || !v || typeof v !== 'object' ? v : Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])), text = v => JSON.stringify(sort(v)), same = (a, b) => a === b || text(a) === text(b);
  /* 一格：undefined 是沒有這一格 */
  const one = (B, M, T, pick) => same(M, T) || same(T, B) ? M : same(M, B) || M === undefined ? T : T === undefined ? M : pick(M, T, B);
  const map = (b, m, t, pick) => { const o = {}; for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) { const v = one(b?.[k], m[k], t[k], pick); if (v !== undefined) o[k] = v } return o };

  /* ---------- 單字卡的進度（格式見 97-cards.js 的 mem） ---------- */
  /* 同一張卡兩邊都背過：按過「早就會了」就算會了；不然留背過比較多次的，一樣多就留比較快要複習的，寧可多看一次 */
  const card = (x, y) => { const v = r => [r[0] === 9 ? 1 : 0, r[5], r[6], r[0] === 2 ? 0 : 1, -r[1]], a = v(x), b = v(y), i = a.findIndex((n, i) => n !== b[i]); return i < 0 || a[i] > b[i] ? x : y };
  function cards(b, m, t) {
    const sum = (M, T, B = 0) => b ? Math.max(0, M + T - B) : Math.max(M, T);      /* 次數：兩台各自多出來的加在一起 */
    const day = (M, T, B) => M.map((n, i) => sum(n, T[i], B?.[i])), pair = (M, T, B) => M[0] === T[0] ? [M[0], sum(M[1], T[1], B?.[0] === M[0] ? B[1] : 0)] : M[0] > T[0] ? M : T, set = (M, T) => b ? M : T;      /* 設定：兩邊都改過，用手上這台的；第一次接上，用帳號裡的 */
    const conf = (M, T, B) => ({ n: one(B?.n, M.n, T.n, set), x: one(B?.x, M.x, T.x, pair), t: one(B?.t, M.t, T.t, pair) });
    const o = { ...conf(m, t, b), c: map(b?.c, m.c, t.c, card), d: map(b?.d, m.d, t.d, day), g: map(b?.g, m.g, t.g, conf) }; for (const k of ['s', 'f', 'a', 'o', 'w', 'gone']) o[k] = one(b?.[k], m[k], t[k], set); return o;
  }

  /* ---------- 練習題的作答：{ q 每一題, c 檢核表, last 上次讀到哪一節 } ---------- */
  const quiz = (b, m, t) => ({ q: map(b?.q, m.q, t.q, (M, T) => b || M.r === 0 ? M : T), c: map(b?.c, m.c, t.c, () => 1), last: one(b?.last, m.last, t.last, (M, T) => b ? M : T || M) });      /* 第一次接上：有一邊答錯，就留在錯題本 */

  /* ---------- 匯入的單字 ---------- */
  const like = (a, b) => !!a && !!b && a.up === b.up && a.name === b.name && a.c.length === b.c.length;      /* 每次改都會換 up */
  /* 同一組兩邊都改過：一張一張比。小組在兩邊的順序可能不一樣，所以用名稱比 */
  function deck(B, M, T) {
    const N = (M.up || 0) >= (T.up || 0) ? M : T, O = N === M ? T : M, flat = D => Object.fromEntries(D.c.map(c => [c[0], [D.g[c[1]] ?? '', ...c.slice(2)]])), c = map(B && flat(B), flat(M), flat(T), (x, y) => N === M ? x : y), g = [...N.g];
    const at = name => { const i = g.indexOf(name); return i < 0 ? g.push(name) - 1 : i }; return { id: M.id, name: one(B?.name, M.name, T.name, () => N.name), at: Math.min(M.at, T.at), up: Math.max(M.up || 0, T.up || 0) + 1, g, c: [...new Set([...N.c, ...O.c].map(x => x[0]))].filter(u => c[u]).map(u => [u, at(c[u][0]), ...c[u].slice(1)]) };
  }
  /* 第一次接上時，兩台各自匯入過同一份單字：名稱一樣、八成以上的字一樣，就算同一組，不要變成兩組。卡片代號後半段只看單字，所以進度對得起來 */
  function align(m, t) {
    const to = {}, words = D => new Set(D.c.map(c => c[2])), mine = Object.values(m.decks), theirs = Object.values(t.decks);
    for (const M of mine) { if (t.decks[M.id]) continue; const w = words(M), T = theirs.find(T => { if (m.decks[T.id] || Object.values(to).includes(T.id) || T.name.trim() !== M.name.trim()) return false; const v = words(T); return [...w].filter(x => v.has(x)).length >= .8 * Math.min(v.size, w.size) }); if (T) to[M.id] = T.id }
    if (!Object.keys(to).length) return m; const id = u => { const [k, ...x] = u.split('.'); return [to[k] || k, ...x].join('.') }, keys = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]));
    return { ...m, decks: keys(Object.fromEntries(mine.map(D => [D.id, to[D.id] ? { ...D, id: to[D.id], c: D.c.map(c => [id(c[0]), ...c.slice(1)]) } : D])), id), cards: { ...m.cards, c: keys(m.cards.c, id), g: keys(m.cards.g, id) }, run: m.run && { ...m.run, s: m.run.s.split('/').map((x, i) => i ? x : id(x)).join('/'), q: m.run.q.map(id), bad: m.run.bad.map(id) } };
  }

  /* 全部：{ quiz, cards, run 還沒背完的, decks: { 代號: 牌組 } }。gone 是這台裝置自己刪掉的牌組 { 代號: 1 }。
     一組不見了，要看是刪掉的還是弄丟的：手上沒有、也沒有刪過它，就從雲端拿回來。一邊刪掉、另一邊後來又改過的，留著 */
  function all(b, m, t, gone = {}) {
    if (!b) m = align(m, t); const decks = {}, back = [];
    for (const k of new Set([...Object.keys(m.decks), ...Object.keys(t.decks)])) {
      const B = b?.decks[k], M = m.decks[k], T = t.decks[k];
      if (M && T) decks[k] = like(M, T) || like(T, B) ? M : like(M, B) ? T : deck(B, M, T);
      else if (M ? !like(M, B) : !gone[k] || !like(T, B)) { decks[k] = M || T; if (B) back.push([k, M ? m : t]) }
    }
    const C = cards(b?.cards, m.cards, t.cards), run = x => x?.run || undefined, of = u => u.split('.')[0];
    for (const [k, s] of back) { for (const u in s.cards.c) if (u.startsWith(k + '.')) C.c[u] ??= s.cards.c[u]; if (s.cards.g[k]) C.g[k] ??= s.cards.g[k] }      /* 留著的那一組，進度也要留著 */
    for (const u in C.c) if (u.includes('.') && !decks[of(u)]) delete C.c[u]; for (const k in C.g) if (!decks[k]) delete C.g[k];
    return { quiz: quiz(b?.quiz, m.quiz, t.quiz), cards: C, run: one(run(b), run(m), run(t), M => M) || null, decks };
  }
  return { same, text, cards, quiz, deck, all };
})();
/* 間隔複習的排程（只有計算，不碰畫面；tests/srs.mjs 會單獨測它）。
   規則和 Anki 的 SM-2 一樣，數字用 Anki 的預設值。多了一條：下次會排到學測之後的卡，改排在考前一週，背過的考前都會再看一次。
   一張卡的紀錄是一個陣列，存起來比較小：[狀態, 到期, 間隔, 難易度, 步驟, 看過幾次, 忘過幾次]
   狀態 1 學習中、2 複習、3 忘了重學、9 早就會了。「到期」在學習中是第幾分鐘，複習時是第幾天。「難易度」是百分比，250 表示間隔每次乘 2.5。 */
const SRS = (() => {
  const EXAM = Date.UTC(2027, 0, 22) / 864e5;      /* 116 學測第一天。換年度只要改這裡，首頁的倒數也會跟著換 */
  const MIN = 6e4, DAY = 864e5, WEEK = 7;
  const STEPS = [1, 10], RELEARN = [10], GRADUATE = 1, EASY = 4, EASE = 250, LEAST = 130, HARD = 1.2, BONUS = 1.3;      /* 分鐘、天、百分比、倍數 */
  /* 凌晨四點才換日：熬夜背到一點，還是算前一天 */
  const dayOf = t => Math.floor((t - new Date(t).getTimezoneOffset() * MIN - 240 * MIN) / DAY), minOf = t => Math.round(t / MIN);
  const hash = (s, k = 0) => { let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); return (h ^ h >>> 13) >>> 0 };
  /* 間隔三天以上前後挪一點，同一天學的卡才不會永遠擠在同一天。挪多少由卡片決定，按鈕上寫幾天就是幾天 */
  function place(u, n, days, d) {
    if (days >= 3) days += Math.round(days * .12 * (hash(u, n) % 201 / 100 - 1));
    return d < EXAM - WEEK && d + days >= EXAM ? EXAM - WEEK + hash(u) % WEEK - d : days;
  }
  /* 按下一個按鈕之後，這張卡的新紀錄。g：1 重來、2 困難、3 良好、4 簡單；t：現在的時間；u：卡片代號 */
  function answer(r, g, t, u) {
    const d = dayOf(t), m = minOf(t); let [s, due, i, e, k, n, l] = r || [1, 0, 0, EASE, 0, 0, 0]; n++;
    if (s === 2) {
      if (g === 1) return [3, m + RELEARN[0], 1, Math.max(LEAST, e - 20), 0, n, l + 1];
      const late = Math.max(0, d - due), hard = Math.max(i + 1, Math.round(i * HARD)), good = Math.max(hard + 1, Math.round((i + late / 2) * e / 100)), easy = Math.max(good + 1, Math.round((i + late) * e / 100 * BONUS));
      const v = place(u, n, [0, 0, hard, good, easy][g], d); return [2, d + v, v, g === 2 ? Math.max(LEAST, e - 15) : g === 4 ? e + 15 : e, 0, n, l];
    }
    const st = s === 3 ? RELEARN : STEPS;
    if (g === 1) return [s, m + st[0], i, e, 0, n, l];
    if (g === 2) return [s, m + (k ? st[k] : st.length > 1 ? Math.ceil((st[0] + st[1]) / 2) : Math.round(st[0] * 1.5)), i, e, k, n, l];
    if (g === 3 && k + 1 < st.length) return [s, m + st[k + 1], i, e, k + 1, n, l];
    const v = place(u, n, s === 3 ? (g === 4 ? i + 1 : i) : g === 4 ? EASY : GRADUATE, d); return [2, d + v, v, e, 0, n, l];
  }
  /* 「一次背全部」用的，只有記得和不熟兩種答案，不管時間到了沒。
     不熟：和「重來」一樣。記得：時間到了的照「良好」，還沒到的不動；沒背過、第一眼就會的，排到 4～8 天後；剛才不熟、後來記得的，排到明天，明天滿了就往後兩天排。
     一次背幾百張，不能全部擠在同一天回來：busy(第幾天) 是那天已經有幾張，挑比較空的那一天 */
  const ROOM = 100;
  function pass(r, ok, t, u, busy = () => 0) {
    if (!ok) return answer(r, 1, t, u); const d = dayOf(t); if (r && r[0] === 2) return r[1] <= d ? answer(r, 3, t, u) : r;
    const span = r ? [1, 2, 3] : [4, 5, 6, 7, 8], n = span.map(k => busy(d + k)), calm = span[n.indexOf(Math.min(...n))], k = r ? span.find((_, i) => n[i] < ROOM) ?? calm : calm;
    const v = d < EXAM - WEEK && d + k >= EXAM ? EXAM - WEEK + hash(u) % WEEK - d : k, [, , , e, , c, l] = r || [1, 0, 0, EASE, 0, 0, 0]; return [2, d + v, v, e, 0, c + 1, l];
  }
  /* 按鈕上的字：多久之後再出現 */
  const wait = (r, t) => r[0] === 2 ? (v => v < 60 ? v + ' 天' : Math.round(v / 30) + ' 個月')(r[1] - dayOf(t)) : Math.max(1, r[1] - minOf(t)) + ' 分';
  return { EXAM, WEEK, dayOf, minOf, hash, answer, pass, wait };
})();
/* 讀單字：把貼上的文字、文字檔、CSV、Anki 的 .apkg 讀成一列一列，再猜每一欄是什麼。只有計算，不碰畫面；tests/read.mjs 會單獨測它。
   讀出來的東西叫 sheet：{ name 牌組名, rows: [{ f: [每一欄的文字], g: 小組 }], cols: [欄位名稱], bad: [讀不懂的行], lost: { img, snd } }
   一張卡是 { w 英文, p 音標／詞性, m 中文, e 例句（==片語== 標出位置）, t 例句翻譯, x 備註, g 小組 }，全部是純文字，換行用 \n。 */
const READ = (() => {
  const CJK = /[\u3400-\u9fff\uf900-\ufaff]/, LAT = /[A-Za-z\u00c0-\u024f]/, has = (r, s) => r.test(s || ''), pure = s => has(LAT, s) && !has(CJK, s), count = s => (s.match(/[A-Za-z\u00c0-\u024f][\w'’\-\u00c0-\u024f]*/g) || []).length;
  const POS = '(?:n|v|vt|vi|adj|adv|a|ad|prep|conj|pron|int|interj|aux|art|num|det|phr|ph|abbr|pl|noun|verb|adjective|adverb)', POSCELL = new RegExp(`^[\\s(（\\[]*(?:${POS}\\.?|[名動形副介連代]詞?|片語)(?:\\s*[/&,;、；.．·\\s]\\s*(?:${POS}\\.?|[名動形副介連代]詞?|片語|\\[?[CU]\\]?))*[\\s)）\\].]*$`, 'i');
  const IPA = /^\s*(?:\[[^\]\u3400-\u9fff]{2,}\]|\/[^/\u3400-\u9fff]{2,}\/)\s*/, ENDS = /[.?!…]["'”’)]*$/;
  /* 標記：粗體、底線、螢光在例句裡是單字的位置，先留著（\1 \2）；Anki 的挖空是答案（\3 \4） */
  const LONG = 400, posy = x => x.length <= 90 && POSCELL.test(x);      /* 比這長的一行不是單字，不拿去慢慢比對，免得卡住 */
  const strip = s => s.replace(/[\u0001-\u0004]/g, ''), lines = s => s.split('\n').map(x => x.replace(/[ \t\u00a0\u3000]+/g, ' ').trim()).filter(x => strip(x)).join('\n');
  const half = s => s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, x => String.fromCharCode(x.charCodeAt() - 0xfee0));      /* 全形的英文、數字 → 半形 */
  const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', rarr: '→', larr: '←', times: '×', deg: '°', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', uuml: 'ü', ouml: 'ö', auml: 'ä', iuml: 'ï', ntilde: 'ñ', aelig: 'æ', eth: 'ð', ensp: ' ', emsp: ' ', thinsp: ' ', zwnj: '', zwj: '' };
  const entity = s => s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (all, k) => { if (k[0] !== '#') return NAMED[k] ?? NAMED[k.toLowerCase()] ?? all; const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : +k.slice(1); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '' });

  /* HTML → 文字。換行的標籤變成換行，表格的格子用空白隔開，圖片和聲音拿掉（數一下有幾個） */
  function flat(s, lost, html) {
    s = String(s ?? '').replace(/[\u0001-\u0004]/g, '').replace(/\r\n?/g, '\n').replace(/\[sound:[^\]]*\]|\[anki:[^\]]*\]/g, () => { lost.snd++; return '' });
    if (html || /<\/?[a-z][^<>]*>/i.test(s)) s = entity(s.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\n/g, html ? '\n' : ' ').replace(/<(?:img|audio|video|object|embed|svg)\b[^>]*>/gi, () => { lost.img++; return '' })
      .replace(/<\/t[dh]\s*>\s*<t[dh]\b[^>]*>/gi, ' ').replace(/<br\b[^>]*>|<\/?(?:div|p|tr|li|h[1-6]|table|ul|ol|blockquote|dl|dt|dd|hr|section|article)\b[^>]*>/gi, '\n').replace(/<rt\b[^>]*>([\s\S]*?)<\/rt\s*>/gi, '($1)').replace(/<(\/?)(?:b|strong|u|mark)\b[^>]*>/gi, (_, c) => c ? '\u0002' : '\u0001').replace(/<\/?[a-z!][^<>]*>/gi, ''));
    else s = entity(s);
    return lines(s.replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, '\u0003$1\u0004'));
  }
  /* 「喜歡 He is fond of music. 他喜歡音樂。」→ 三行。前面的「例句：」拿掉；括號裡寫了別的東西（有冒號）就不動 */
  const SENT = /(^|[\s:：。；;，,、)）」』\u3400-\u9fff])((?:["“'‘(]*[A-Z])[^\u3400-\u9fff]*?[A-Za-z][^\u3400-\u9fff]*?[.?!…]["”’')]*)(?=\s*[（(「『\u3400-\u9fff]|\s+(?:[a-z]{1,12}|[A-Z]{2,6}|\d+)\s?[\u3400-\u9fff]|\s*$)/, LABEL = /^\s*(?:例句?|例如|造句|[Ee]x(?:ample)?\b|[Ee]\.g\b)\s*[.:：]*\s*(?=["“'‘(]*[A-Z])/;
  function apart(x) {
    x = x.replace(LABEL, ''); if (x.length > LONG || !has(CJK, x)) return [x]; const m = strip(x) === x && x.match(SENT); if (!m || count(m[2]) < 3) return [x];
    const at = m.index + m[1].length, a = x.slice(0, at).replace(/\s*(?:例句?|例如|造句)?\s*[:：]?\s*$/, '').trim(), z = x.slice(at + m[2].length).trim(); if (/^[（(].*[:：]/.test(z)) return [x];
    return [a, m[2].trim(), z.replace(/^[（(]([^（()）]*)[)）]$/, '$1').trim()].filter(Boolean);
  }
  const isSent = x => pure(x) && count(x) >= 4 && ENDS.test(strip(x));
  /* 檔案的編碼：Excel 在台灣存的 CSV 常常是 Big5，「Unicode 文字」是 UTF-16 */
  function decode(b) {
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b); if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    for (const k of ['utf-8', 'big5', 'gb18030']) try { return new TextDecoder(k, { fatal: true }).decode(b) } catch (e) { }
    return new TextDecoder('utf-8').decode(b);
  }

  /* 照分隔符號切成表格。有引號的欄位裡面可以有分隔符號和換行（Excel、Anki 匯出的就是這樣）。
     引號要成對，而且後面馬上是分隔符號或換行才算；不然是內容裡本來就有的引號 */
  function table(t, d) {
    const out = []; let row = [], c = '', i = 0; const cell = () => { row.push(c); c = '' }, end = () => { cell(); out.push(row); row = [] };
    while (i < t.length) {
      if (t[i] === '"' && !c.trim()) {
        let j = i + 1; while (j < t.length && j - i < 2e4 && (t[j] !== '"' || t[j + 1] === '"')) j += t[j] === '"' ? 2 : 1;
        let z = j + 1; if (d !== ' ') while (t[z] === ' ') z++; if (t[j] === '"' && (z >= t.length || t[z] === '\n' || t.startsWith(d, z))) { c = t.slice(i + 1, j).replace(/""/g, '"'); i = z; if (i >= t.length) break; if (t[i] === '\n') { end(); i++ } else { cell(); i += d.length } continue }
      }
      if (t.startsWith(d, i)) { cell(); i += d.length } else if (t[i] === '\n') { end(); i++ } else c += t[i++];
    }
    if (c || row.length) end(); return out.filter(r => r.some(x => x.trim()));
  }
  /* 沒有分隔符號的一行：在英文和中文的交界切開。「abandon [əˋbændən] v. 拋棄」→ abandon／[əˋbændən]／v. 拋棄 */
  const TAIL = /[\s,，:：=＝|｜;；\-–—→]+$/, HEAD = /^[\s,，:：=＝|｜;；\-–—→]+/, SOUND = 'əɪʊɛæɑɔʌθðʃʒŋˈˌˋˊ', WORDEND = new RegExp(`\\s*(?=[\\[［【〔]|[(（]\\s*${POS}\\b[^)）]*[)）]\\s*(?:$|[\\[/(（,，:：=\\-–—]))|\\s*(?=/[^/\\s]*[${SOUND}][^/]*/)|\\s+(?=/[^/\\s][^/]*/)|(?:\\s+|[—–:：,，]\\s*)(?=${POS}\\.(?:\\s|$|[\\[/&,;、\\u3400-\\u9fff]))`, 'i');
  const LAST = new RegExp(`^(.*[\\u3400-\\u9fff].*?)\\s*(\\[[^\\]\\u3400-\\u9fff]*[${SOUND}][^\\]\\u3400-\\u9fff]*\\]|/[^/\\u3400-\\u9fff]*[${SOUND}][^/\\u3400-\\u9fff]*/)$`);      /* 音標寫在中文後面的 */
  const only = x => { if (x.length > 90) return false; const y = x.replace(/\[[^\]]*\]|\/[^/\s][^/]*\//g, ' ').trim(); return y !== x.trim() && !y || posy(y) };      /* 這一段只有音標和詞性 */
  function cut(s) {
    s = s.trim().replace(/\s{2,}/g, ' '); if (s.length > LONG) return null; const tag = s.match(/^[〔【［\[(（]\s*[\u3400-\u9fff]{1,3}\s*[〕】］\])）]\s*(?=[A-Za-z])/)?.[0]; if (tag) { const f = cut(s.slice(tag.length)); return f && [f[0], f[1], tag.trim() + f[2]] }      /* 〔片〕〔同〕這種標籤：留在中文前面 */
    const l = s.search(LAT), c = s.search(CJK); if (l < 0 || c < 0) return null;
    if (l < c) {
      const head = s.slice(0, c).replace(/[(（「『【〔《〈［]\s*$/, ''), at = head.search(WORDEND), w = (at > 0 ? head.slice(0, at).replace(/\s+[1-6]$/, '') : head).replace(TAIL, ''); let rest = s.slice(at > 0 ? at : head.length).replace(HEAD, ''); const p = rest.match(IPA)?.[0] || '';
      rest = rest.slice(p.length).replace(HEAD, '').trim(); const z = !p && rest.match(LAST);
      return w && (z ? [w, z[2], z[1]] : [w, p.trim(), rest]);
    }
    const m = s.match(/^(.*?[\u3400-\u9fff）)」』】〕、；。…]+)[\s,，:：=＝\-–—→]*([A-Za-z][^\u3400-\u9fff]*)$/); return m && [m[2].replace(TAIL, ''), '', m[1].trim()];
  }

  /* 一段文字有好幾種讀法，每種都試，看哪一種切出來「一邊英文、一邊中文」的最多 */
  const good = f => { const [a, ...b] = f.map(x => x.trim()).filter(x => x && !/^\(?\d+[.)]?$/.test(x)); if (!a || !b.length) return 0; if (pure(a) && count(a) <= 9) return b.some(x => has(CJK, x)) ? 1 : count(a) <= 5 ? .6 : .3; if (has(CJK, a) && !has(LAT, a)) return b.some(pure) ? .95 : .5; return .1 };
  function text(t, name = '', one = false) {
    t = half(t.replace(/[\u200b-\u200d\u2060\ufeff]/g, '')).replace(/\r\n?/g, '\n'); const S = { name, rows: [], cols: [], bad: [], lost: { img: 0, snd: 0 }, one }, opt = {};
    /* Anki 匯出的文字檔，開頭有 #separator:tab 這種設定 */
    let m; while ((m = t.match(/^#([a-z ]+):(.*)(?:\n|$)/i))) { opt[m[1].toLowerCase().trim()] = m[2].trim(); t = t.slice(m[0].length) }
    if (opt.separator || Object.keys(opt).length) t = t.replace(/^#.*\n/gm, '');
    if (!t.trim()) return S;
    const html = opt.html === 'true', SEP = { tab: '\t', comma: ',', semicolon: ';', space: ' ', pipe: '|', colon: ':' }; let sep = opt.separator && (SEP[opt.separator.toLowerCase()] || opt.separator), F = null;
    if (!sep) {
      const raw = t.split('\n').map(x => x.replace(/[ \u00a0\u3000]{3,}/g, '  ')).filter(x => x.trim() && !(/--/.test(x) && /^[\s|:\-]+$/.test(x))), tabs = raw.filter(x => x.includes('\t')).length;
      if (tabs >= raw.length * .5) sep = '\t';
      else {
        /* 編號、項目符號、Markdown 的粗體和標題符號都不是內容 */
        const NUM = /^\s*(?:#{1,6}\s*|[-•*]\s*)?(?:\*\*)?(?:\(?\d{1,4}[.)、．]\s*|\d{1,4}\s+(?=[A-Za-z\u3400-\u9fff]))/, words = raw.filter(x => has(LAT, x)), num = words.filter(x => NUM.test(x)).length >= words.length * .6;
        const plain = x => x.replace(/\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`/g, '$1$2$3').replace(/^\s*\|\s*|\s*\|\s*$/g, '').replace(/^\s*(?:[①-⑳●•・▪■□☐☑✓✔]|[-–—*>](?=\s)|#{1,6}\s)\s*/, '').trim(), tidy = x => plain(num ? x.replace(NUM, m => m.includes('**') ? '**' : '') : x), ls = raw.map(tidy).filter(x => x && !/^[A-HJ-Z]$/.test(x)), n = ls.length,      /* 單獨一行的 A、B、C 是分段用的 */
          tries = [];
        const add = (k, rows, bad = [], fine = 0) => { const s = rows.slice(0, 400).reduce((a, f) => a + good(f), 0) / Math.max(1, Math.min(n, 400)); tries.push([s + fine, k, rows, bad]) }, one = (rows, of, fine, k, bad) => rows.length && tries.push([rows.reduce((a, f) => a + good(f), 0) / of + fine, k, rows, bad]);
        for (const d of ['|', '｜', ';', ',', ' = ', ' - ', ' – ', ' — ', '：', ': ', '=']) if (ls.filter(x => x.includes(d)).length >= n * .6) add(d, table(ls.join('\n'), d));
        { const bad = [], rows = []; ls.forEach(x => { const f = cut(x); f ? rows.push(f) : bad.push(x) }); add('cut', rows, bad, -.04) }
        /* 一個單字占好幾行。第一行可能自己就有意思，也可能只有單字；後面的行交給 back() 去分 */
        const card = b => { const f = cut(b[0]); if (f && !isSent(f[0])) return [f[0], f[1], [f[2], ...b.slice(1)].join('\n')]; const at = b[0].search(WORDEND), tail = at > 0 ? b[0].slice(at).trim() : '', in1 = tail && only(tail), p = b[1] && !has(CJK, b[1]) && only(b[1]) ? b[1] : ''; return [in1 ? b[0].slice(0, at).replace(TAIL, '') : b[0], [in1 ? tail : '', p].filter(Boolean).join(' '), b.slice(p ? 2 : 1).join('\n')] }, stack = (k, B, fine) => { const ok = B.filter(b => b.length > 1 || cut(b[0])); one(ok.map(card), B.length, fine, k, B.filter(b => !ok.includes(b)).map(b => b.join(' '))) };
        /* 用空行隔開 */
        const blocks = t.replace(/[ \u00a0\u3000]{3,}/g, '  ').split(/\n\s*\n/).map(b => b.split('\n').map(tidy).filter(Boolean)).filter(b => b.length); if (blocks.length > 1 && blocks.filter(b => b.length > 1 && !(cut(b[0]) && b.slice(1).every(x => { const f = cut(x); return f && !isSent(f[0]) }))).length >= blocks.length * .7) stack('block', blocks, .03);
        /* 用編號隔開：1. 2. 3. 開頭的才是新的一個 */
        { const at = raw.map((x, i) => NUM.test(x) ? i : -1).filter(i => i >= 0); if (at.length > 1 && at.length < raw.length * .95 && at.length >= raw.length * .15) stack('number', at.map((a, i) => raw.slice(a, at[i + 1] ?? raw.length).map((x, j) => plain(j ? x : x.replace(NUM, m => m.includes('**') ? '**' : ''))).filter(Boolean)), .04) }
        /* 沒有空行也沒有編號：只有英文、不是句子的一行，是下一個單字的開頭 */
        { const B = []; for (const x of ls) { const b = B[B.length - 1]; if (!b || (pure(x) && count(x) <= 6 && !isSent(x) && !IPA.test(x) && !posy(x) && b.some((y, i) => i && has(CJK, y)))) B.push([x]); else b.push(x) } if (B.filter(b => pure(b[0]) && b.slice(1).some(y => has(CJK, y))).length >= Math.max(1, B.length * .7)) stack('stack', B, B.some(b => b.length > 2) ? .02 : -.02) }
        /* 全部擠在一兩行，用分號隔開（Quizlet 可以自己選分隔符號） */
        if (raw.length <= 2) { const B = t.split(/[;\n]/).map(x => tidy(x)).filter(Boolean); if (B.length > 2) { const f = B.map(x => { const i = x.search(/[,，:：=]/), a = x.slice(0, i); return i > 0 && pure(a) && has(CJK, x.slice(i)) ? [a.trim(), '', x.slice(i + 1).trim()] : cut(x) }); if (f.filter(Boolean).length >= B.length * .8) one(f.filter(Boolean), B.length, .05, 'row', B.filter((_, i) => !f[i])) } }
        const best = tries.sort((a, b) => b[0] - a[0])[0]; if (best && best[0] > .08) { F = best[2]; S.bad.push(...best[3]) } else F = ls.map(x => [x]);
      }
    }
    if (!F) { F = table(t, sep); if (sep === '\t' && !html && F.every(r => r.length <= 2)) F = F.map(r => { const f = r.filter(x => x.trim()).length === 1 && cut(r.join('')); return f ? [f[0], [f[1], f[2]].filter(Boolean).join(' ')] : r }) }      /* 有幾行忘了用 Tab：照一般的方式切 */
    const col = k => { const n = parseInt(opt[k + ' column'], 10); return n > 0 ? n - 1 : -1 }, skip = new Set(['tags', 'guid', 'notetype'].map(col)), dk = col('deck'), wide = F.reduce((a, r) => Math.max(a, r.length), 0), keep = [...Array(wide).keys()].filter(i => i !== dk && !skip.has(i));
    if (opt.columns) S.cols = table(opt.columns, sep || '\t')[0] || []; if (opt.deck && dk < 0) S.name = opt.deck;
    /* 一個檔案裡混了幾種卡片，每一種的欄位不一樣，要分開讀 */
    const nk = col('notetype'), kinds = nk < 0 ? [] : [...new Set(F.map(r => r[nk] || ''))]; if (kinds.length < 2) return grid(F, S, { keep, dk, html });
    const L = kinds.map(k => grid(F.filter(r => (r[nk] || '') === k), { ...S, kind: k, cols: [...S.cols], bad: [], lost: { img: 0, snd: 0 }, one: true }, { keep, dk, html, apart: true })).sort((a, b) => b.rows.length - a.rows.length), joint = group({ name: S.name, rows: L.flatMap(x => x.rows) }); L.forEach(x => { x.name = joint.name });
    return { ...L[0], bad: S.bad, more: L.slice(1) };
  }
  /* 給外面用的：一段文字 → 幾張 sheet。單獨一行的「Unit 1」「第 3 課」是標題，底下的單字放進那個小組 */
  const TITLE = /^\s*(?:#{1,6}\s*)?(?:\*\*)?((?:(?:unit|lesson|chapter|day|week|part|level|list|test)\s*\d{1,3}|第\s*[\d〇零一二三四五六七八九十百]{1,4}\s*[課單章回週天冊部篇])(?:\s*[:：\-–—]\s*\S.{0,24}|\s+[\u3400-\u9fff].{0,12})?)\s*(?:\*\*)?\s*$/i;
  function texts(t, name) {
    const L = t.replace(/\r\n?/g, '\n').split('\n'), at = /^\ufeff?#[a-z ]+:/i.test(t) ? [] : L.map((x, i) => !x.includes('\t') && TITLE.test(x) ? i : -1).filter(i => i >= 0), whole = (x, g) => { const { more = [], ...S } = text(x, name); if (g) S.rows.forEach(r => { r.g = r.g || g }); return [S, ...more] };
    if (!at.length) return whole(t); return [[-1, at[0]], ...at.map((a, i) => [a, at[i + 1] ?? L.length])].flatMap(([a, z]) => { const x = L.slice(a + 1, z).join('\n'); return x.trim() ? whole(x, a < 0 ? '' : L[a].match(TITLE)[1].replace(/\*\*/g, '').trim()) : [] });
  }
  /* 切好的表格 → sheet：認出標題列，清掉 HTML */
  function grid(F, S, { keep, dk = -1, html = false, apart = false } = {}) {
    keep ??= [...Array(F.reduce((a, r) => Math.max(a, r.length), 0)).keys()]; S.cols = keep.map(i => S.cols[i] || '');
    /* 第一列是「單字、中文」這種標題，不是單字 */
    const head = F.length > 1 && F[0].length > 1 ? F[0].filter(x => x.trim()).map(role) : [];      /* 只有「answer 答案」這種兩欄同一類的，是單字不是標題 */
    if (head.includes('w') && head.some(r => r && r !== 'w') && !head.includes(null)) { S.cols = keep.map(i => F[0][i]?.trim() || ''); F = F.slice(1) }
    /* 全部只有一欄：每一格裡自己有英文和中文 */
    if (keep.filter(i => F.some(r => r[i]?.trim())).length === 1 && dk < 0 && !html && !S.one) { const T = text(F.map(r => r.find(x => x?.trim())).join('\n'), S.name, true); return { ...S, rows: T.rows, cols: T.cols, bad: T.bad, lost: T.lost } }
    S.rows = F.map(r => ({ f: keep.map(i => flat(r[i], S.lost, html)), g: dk < 0 ? '' : (r[dk] || '').trim() })); return apart ? S : group(S);
  }
  /* Anki 的牌組名稱用 :: 分層：第一層一樣的話就是牌組，下面的是小組 */
  function group(S) {
    const all = [...new Set(S.rows.map(r => r.g).filter(Boolean))]; if (!all.length) return S;
    const paths = all.map(g => g.split('::').map(x => x.trim())); let k = 0; while (paths.every(p => p.length > k && p[k] === paths[0][k]) && (paths.length > 1 || k < paths[0].length)) k++;
    if (k) S.name = paths[0].slice(0, k).join(' '); S.rows.forEach(r => { r.g = r.g ? r.g.split('::').map(x => x.trim()).slice(k).join('・') : '' }); return S;
  }

  /* ---------- 每一欄是什麼：先看欄位名稱，再看內容 ---------- */
  function role(n) {
    n = n.trim().toLowerCase().replace(/[\s_\-*:：]+/g, ''); if (!n) return ''; if (n.length > 24) return null;
    if (/^(?:#|no|no\.|id|guid|index|sort|order|編號|序號|題號|\d+)$|audio|sound|image|picture|photo|^img|音檔|聲音|發音檔|圖片|自測|tags?$|標籤/.test(n)) return '';
    if (/詞性.*(?:中文|意思|字義|解釋|翻譯)|(?:中文|意思|字義|解釋|翻譯).*詞性/.test(n)) return 'm';
    if (/例句.*(?:翻|中|譯)|(?:翻譯|中譯).*例句|sentence.*(?:trans|mean|chinese)|exampletrans/.test(n)) return 't';
    if (/例句|example|sentence|用法例/.test(n)) return 'e';
    if (/音標|詞性|發音|phonetic|ipa|pronunciation|reading|partofspeech|^pos$|^kk$|wordclass/.test(n)) return 'p';
    if (/備註|註|筆記|補充|同義|反義|衍生|字根|note|hint|extra|remark|synonym|antonym|memo|搭配/.test(n)) return 'x';
    if (/^(?:中文.*|.*(?:字義|意思|解釋|中譯|翻譯|釋義|定義|背面|答案)|definition|meaning|translation|chinese|back|answer|def)$/.test(n)) return 'm';
    if (/^(?:英文.*|單字.*|生字|字彙|詞彙|片語|正面|題目|front|word|words|term|vocab|vocabulary|english|expression|phrase|question|text)$/.test(n)) return 'w';
    return null;
  }
  function guess(S) {
    const R = S.rows.slice(0, 400), n = Math.max(0, ...R.map(r => r.f.length)), map = Array(n).fill('x'), stat = [...Array(n).keys()].map(i => {
      const v = R.map(r => r.f[i] || '').filter(x => strip(x)), k = f => v.length ? v.filter(f).length / v.length : 0, one = x => strip(x).split('\n')[0];
      return { n: v.length, cjk: k(x => has(CJK, x)), lat: k(x => pure(one(x))), words: v.reduce((a, x) => a + count(one(x)), 0) / Math.max(1, v.length), pos: k(x => only(strip(x)) || IPA.test(strip(x))), num: k(x => /^\d+[.)]?$/.test(x) || !/[\p{L}\p{N}]/u.test(strip(x))), sent: k(x => isSent(x) || apart(one(x)).slice(0, 2).some((y, i, a) => a.length > 1 && isSent(y))), stop: k(x => /[。！？]」?$/.test(strip(x))), uniq: new Set(v).size / Math.max(1, v.length), cloze: k(x => /\u0003/.test(x)) };
    });
    const free = new Set(map.keys()), take = (i, r) => { if (i === undefined || i < 0) return -1; map[i] = r; free.delete(i); return i }, find = f => [...free].find(i => stat[i].n && f(stat[i], i));
    stat.forEach((s, i) => { if (!s.n || s.num > .9) take(i, '') });
    const named = {}; (S.cols || []).forEach((c, i) => { const r = c ? role(c) : null; if (r === '' && free.has(i)) take(i, ''); else if (r && free.has(i)) (named[r] ??= []).push(i) });
    for (const r of ['p', 'x']) (named[r] || []).forEach(i => take(i, r)); for (const r of ['w', 'm', 'e', 't']) if (named[r]) take(named[r].find(i => free.has(i)), r);
    const got = r => map.some((x, i) => x === r && !free.has(i));
    stat.forEach((s, i) => { if (free.has(i) && s.pos >= .6 && free.size > 1) take(i, 'p') });
    if (!got('w')) take(find(s => s.cloze > .5) ?? find(s => s.lat >= .6 && s.words <= 6 && s.sent < .5 && s.uniq > .5) ?? find(s => s.lat >= .5) ?? find(() => true), 'w');
    if (!got('m')) take(find(s => s.cjk >= .5 && s.stop < .6) ?? find(s => s.cjk >= .3) ?? find(s => s.sent < .6) ?? find(() => true), 'm');
    if (!got('e')) take(find(s => s.sent >= .4), 'e');
    if (got('e') && !got('t')) take(find((s, i) => s.cjk >= .6 && (s.stop >= .4 || i === map.indexOf('e') + 1)), 't');
    return map;
  }

  /* ---------- 組成卡片 ---------- */
  const LEAD = new RegExp(`^((?:${POS}\\.\\s*[/&,、]?\\s*)+)\\s([A-Za-z].*)$`, 'i'), norm = w => w.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
  /* 不規則變化：原形 其他形。withdraw、undergo 這種前面多了字首的，也從這裡查 */
  const ODD = new Map('become became|begin began begun|bend bent|bite bit bitten|bind bound|blow blew blown|break broke broken|breed bred|bring brought|build built|burst burst|buy bought|catch caught|choose chose chosen|cling clung|come came|creep crept|deal dealt|dig dug|do did done does|draw drew drawn|drink drank drunk|drive drove driven|eat ate eaten|fall fell fallen|feed fed|feel felt|fight fought|find found|flee fled|fly flew flown flies|forbid forbade forbidden|forget forgot forgotten|freeze froze frozen|get got gotten|give gave given|go went gone goes|grind ground|grow grew grown|hang hung|have had has having|hear heard|hide hid hidden|hold held|keep kept|know knew known|lay laid|lead led|leap leapt|leave left|lend lent|lie lay lain lying|light lit|lose lost|make made|mean meant|meet met|pay paid|ride rode ridden|ring rang rung|rise rose risen|run ran|say said|see saw seen|seek sought|sell sold|send sent|shake shook shaken|shine shone|shoot shot|show shown|shrink shrank shrunk|sing sang sung|sink sank sunk|sit sat|sleep slept|slide slid|speak spoke spoken|spend spent|spin spun|spring sprang sprung|stand stood|steal stole stolen|stick stuck|sting stung|strike struck stricken|swear swore sworn|sweep swept|swim swam swum|swing swung|take took taken|teach taught|tear tore torn|tell told|think thought|throw threw thrown|wake woke woken|wear wore worn|weave wove woven|weep wept|win won|wind wound|wring wrung|write wrote written|child children|man men|foot feet|tooth teeth|goose geese|mouse mice|person people|life lives|knife knives|leaf leaves|half halves|wolf wolves|thief thieves|good better best|bad worse worst|far farther further'.split('|').map(x => { const [a, ...b] = x.split(' '); return [a, b] }));
  const odd = x => { if (ODD.has(x)) return ODD.get(x); const m = x.match(/^(under|over|with|mis|fore|out|up|re|un|wo)(.{2,})$/); return m && ODD.has(m[2]) ? ODD.get(m[2]).map(y => m[1] + y) : null };
  /* 在例句裡找出這個單字（包括字尾變化），標成 ==…==，例句填空才知道要挖哪裡 */
  function light(w, e) {
    if (!e || e.includes('==') || e.length > LONG || w.length > 90) return e; const FORM = { be: "(?:be|am|is|are|was|were|been|being)", "one's": "(?:my|your|his|her|its|our|their|\\w+'s)", oneself: '(?:my|your|him|her|it|our|them)sel(?:f|ves)', sb: '(?:\\w+ ){0,2}\\w+', sth: '(?:\\w+ ){0,3}\\w+', somebody: '(?:\\w+ ){0,2}\\w+', something: '(?:\\w+ ){0,3}\\w+', '…': '.{1,40}?', '...': '.{1,40}?', '~': '.{1,40}?' };
    const k = norm(w).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\s+(?:v|v-ing|n|adj)\.?$/i, '').replace(/([…~]|\.\.\.)/g, ' $1 ').split(/[\s,;/]+/).filter(Boolean); if (!k.length || k.length > 8) return e;
    const one = x => { if (FORM[x]) return FORM[x]; const r = x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), o = odd(x); if (x.length < 3 && !o) return r; const s = r.replace(/(?:e|y)$/, ''), a = x.length < 4 ? `${r}(?:[a-z]?(?:s|es|d|ed|ing|er|est))?` : `${s}(?:e|y|i)?[a-z]{0,4}`; return o ? `(?:${a}|${o.join('|')})` : a };
    while (k.length > 1 && /^(?:…|\.\.\.|~|sb|sth|somebody|something)$/.test(k[k.length - 1])) k.pop();
    const m = e.match(new RegExp(`(^|[^A-Za-z])(${k.map(one).join("[\\s,'’-]+")})(?![A-Za-z])`, 'i')); if (!m) return e; const i = m.index + m[1].length; return e.slice(0, i) + '==' + m[2] + '==' + e.slice(i + m[2].length);
  }
  /* 背面有好幾行（Anki 的牌組常常全部塞在一欄）：第一行中文是意思，英文句子是例句，接著的中文是翻譯，其他當備註 */
  function back(s, w) {
    const pos = [], L = s.split('\n').flatMap(x => { const l = x.match(/^\s*[【〔［\[]?\s*([\u3400-\u9fff／/、]{1,8}|[A-Za-z ]{2,14})\s*[】〕］\]]?\s*[:：]\s*(?=\S)/), r = l && role(l[1]); if (r === 'p') { pos.push(x.slice(l[0].length)); return [] } return apart(r === 'm' || r === 'e' || r === 't' ? x.slice(l[0].length) : x) });
    if (L.length < 2) return { m: L[0] || '', p: pos.join(' ') }; const o = { m: '', e: '', t: '', x: [], p: pos.join(' ') }, any = L.some(x => has(CJK, x)), tag = x => /^[【〔\[（(][^】〕\]）)]{1,20}[】〕\]）)]$/.test(strip(x)), sent = x => pure(x) && ((count(x) >= 3 && ENDS.test(strip(x))) || (count(x) >= 4 && light(w, strip(x)).includes('==')));
    L.forEach((x, i) => {
      if (!o.m && !tag(x) && (any ? has(CJK, x) && !(o.e && /[。！？]$/.test(strip(x))) : !sent(x) || i === L.length - 1)) o.m = x;
      else if (!o.e && sent(x)) o.e = x; else if (o.e && !o.t && L[i - 1] === o.e && has(CJK, x) && count(x.slice(0, x.search(CJK))) < 2) o.t = x; else o.x.push(x);
    });
    if (!o.m) { o.m = o.x.shift() || o.e; if (o.m === o.e) o.e = '' } return { ...o, x: o.x.join('\n') };
  }
  function build(S, map) {
    const cards = [], bad = [];
    for (const { f, g } of S.rows) {
      const at = r => map.map((x, i) => x === r ? f[i] || '' : '').filter(x => strip(x)); let w0 = at('w')[0] || '', o = { w: '', p: '', m: '', e: '', t: '', x: '', g: g || '' };
      if (/\u0003/.test(w0)) { o.e = w0.split('\n')[0].replace(/[\u0001\u0002]/g, '').replace(/\u0003/g, '==').replace(/\u0004/g, '=='); o.w = [...w0.matchAll(/\u0003([\s\S]*?)\u0004/g)].map(x => x[1]).join(' … ') }
      else { const [a, ...b] = strip(w0).split('\n'); o.w = a; o.p = b.join(' ') }
      o.w = norm(half(o.w)).replace(/^[\d]+[.)、]\s*/, ''); if (o.w.length > 1) o.w = o.w.replace(/\s*[(（]\s*(?:L|Level)\s*[1-6]\s*[)）]$/i, '').replace(/[,，;；:：]$/, '').trim(); o.p = [o.p, ...at('p').map(x => strip(x).replace(/\n/g, ' '))].filter(Boolean).join(' ');
      { const v = o.w.length <= 90 && o.w.match(LEAD); if (v) { o.w = v[2]; o.p = [v[1], o.p].filter(Boolean).join(' ') } }      /* n. ability：詞性寫在前面 */
      const B = back(at('m')[0] || '', o.w), mark = x => x.replace(/\u0001\s*/g, '==').replace(/\s*\u0002/g, '==').replace(/====/g, ''); o.m = strip(B.m || ''); if (B.p) o.p = [o.p, strip(B.p)].filter(Boolean).join(' ');
      const e = at('e')[0] || B.e || ''; if (e) { let [a, ...b] = mark(e).split('\n'); { const p = apart(a), i = p.findIndex(isSent); if (p.length > 1 && i >= 0) { a = p[i]; b = [...p.slice(i + 1), ...b]; if (i) o.x = p[0] } } o.e = o.e || a; if (b.length && !at('t').length && !B.t) o.t = strip(b.join('\n')) }
      o.t = strip(at('t')[0] || '') || strip(B.t || '') || o.t; o.x = strip([o.x, B.x, ...at('x')].filter(Boolean).join('\n')); if ((o.e.match(/==/g) || []).length % 2) o.e = o.e.replace(/==/g, ''); if (/^==.*==$/.test(o.e) && !o.e.slice(2, -2).includes('==')) o.e = o.e.slice(2, -2); o.e = light(o.w, o.e);
      if (!o.m && o.x) { const L = o.x.split('\n'), i = Math.max(0, L.findIndex(x => has(CJK, x))); o.m = L[i]; L.splice(i, 1); o.x = L.join('\n') }      /* 沒有中文那一欄：拿備註的第一行中文 */
      if (!o.w || !(o.m || o.e || o.x || o.t)) { const s = strip(f.filter(Boolean).join(' ')).trim(); if (s) bad.push(s); continue }
      const q = cards[cards.length - 1]; if (q && isSent(o.w) && !isSent(q.w) && !o.e && light(q.w, o.w).includes('==')) { if (!q.e) { q.e = light(q.w, o.w); q.t = o.m } else q.x = [q.x, o.w + ' ' + o.m].filter(Boolean).join('\n'); continue }      /* 例句自己一行的：接回前面那個單字。第二句以後放進備註 */
      cards.push(o);
    }
    return { cards, bad: [...S.bad, ...bad] };
  }
  /* 檔名當牌組名稱：去掉副檔名和「Quizlet匯入」這種字 */
  const title = f => f.normalize('NFC').replace(/\.[a-z0-9]{1,6}$/i, '').replace(/^[0-9a-f]{8}-/, '').replace(/[_\s-]*(?:(?:quizlet|anki)?[\s_]*匯[入出].*|複習表|單字表)$/i, '').replace(/[_\s]+/g, ' ').replace(/^(unit|day|week|lesson|chapter|ch|level|book)(\d)/i, '$1 $2').trim();

  return { text, texts, grid, decode, flat, group, guess, build, role, light, norm, title, strip, cjk: s => has(CJK, s), latin: pure };
})();
/* 讀檔案：文字檔、CSV、Excel（.xlsx）、Word 的表格（.docx）、Anki 的牌組（.apkg、.colpkg），都變成 06-read.js 的 sheet。看內容判斷是哪一種，不看副檔名。
   .xlsx、.docx、.apkg 都是 zip。Anki 的裡面是 SQLite 資料庫：舊版匯出的是 collection.anki2 或 .anki21，新版是再用 zstd 壓過的 .anki21b；
   拆這兩層要用 assets/vendor/ 的 sql.js 和 fzstd，選了 .apkg 才下載。只讀單字內容，不讀圖片、聲音和 Anki 裡的複習進度。 */
const FILES = (() => {
  const add = src => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(Error('讀 Anki 牌組的工具下載不下來，連上網路再試一次。')) }; document.head.append(s) });
  let sql; const engine = () => sql ??= add('assets/vendor/sql-wasm-browser.js').then(() => initSqlJs({ locateFile: f => 'assets/vendor/' + f })).catch(e => { sql = null; throw e.message?.includes('下載') ? e : Error('讀 Anki 牌組的工具下載不下來，連上網路再試一次。') });
  const blank = (name, more) => ({ name, rows: [], cols: [], bad: [], lost: { img: 0, snd: 0 }, ...more });

  /* zip：從檔案最後面的目錄找每個檔案在哪裡。只讀要用的那幾段：有錄音的 Anki 牌組可能好幾百 MB，整個讀進來手機會當掉 */
  async function unzip(blob) {
    const part = async (a, z) => new DataView(await blob.slice(a, z).arrayBuffer()), HURT = '這個檔案不完整，重新下載或匯出一次試試。', v = await part(Math.max(0, blob.size - 66000), blob.size); let e = v.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw Error(HURT); const at = v.getUint32(e + 16, true), d = await part(at, at + v.getUint32(e + 12, true)), files = new Map();
    for (let p = 0; p + 46 <= d.byteLength && d.getUint32(p, true) === 0x02014b50; p += 46 + d.getUint16(p + 28, true) + d.getUint16(p + 30, true) + d.getUint16(p + 32, true)) {
      const way = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true), from = d.getUint32(p + 42, true), name = new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, d.getUint16(p + 28, true)));
      files.set(name, async () => {
        const h = await part(from, from + 30); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw Error(HURT); const a = from + 30 + h.getUint16(26, true) + h.getUint16(28, true), body = blob.slice(a, a + size); if (!way) return new Uint8Array(await body.arrayBuffer());
        if (way !== 8 || !('DecompressionStream' in window)) throw Error('這支手機的系統太舊，打不開這種檔案。先另存成純文字（.txt 或 .csv）再匯入。');
        return new Uint8Array(await new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      });
    }
    if (!files.size) throw Error(HURT); return files;
  }
  const xml = async (files, name) => files.has(name) ? new DOMParser().parseFromString(new TextDecoder().decode(await files.get(name)()), 'application/xml') : null, tag = (n, t) => n ? [...n.getElementsByTagNameNS('*', t)] : [];

  /* Excel：一張工作表一個小組 */
  async function xlsx(files, name) {
    const str = tag(await xml(files, 'xl/sharedStrings.xml'), 'si').map(si => tag(si, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')), where = Object.fromEntries(tag(await xml(files, 'xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target').replace(/^\/?(?:xl\/)?/, 'xl/')])), out = [];
    for (const s of tag(await xml(files, 'xl/workbook.xml'), 'sheet')) {
      const doc = /hidden/i.test(s.getAttribute('state')) ? null : await xml(files, where[[...s.attributes].find(a => a.localName === 'id')?.value]);
      const F = tag(doc, 'row').map(r => { const row = []; tag(r, 'c').forEach((c, j) => { const at = c.getAttribute('r')?.match(/[A-Z]+/)?.[0], i = at ? [...at].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : j, t = c.getAttribute('t'), x = tag(c, 'v')[0]?.textContent ?? ''; row[i] = t === 's' ? str[+x] ?? '' : t === 'inlineStr' ? tag(c, 't').map(y => y.textContent).join('') : t === 'e' ? '' : x }); return Array.from(row, x => x ?? '') }).filter(r => r.some(x => x.trim()));
      if (F.length) out.push(READ.grid(F, blank(name, { tab: s.getAttribute('name') || '' })));
    }
    if (out.length > 1) out.forEach(S => S.rows.forEach(r => { r.g = S.tab })); return out;
  }
  /* Word：有表格就讀表格，沒有就一行一行讀 */
  async function docx(files, name) {
    const doc = await xml(files, 'word/document.xml'), up = n => { for (n = n.parentNode; n; n = n.parentNode) if (n.localName === 'tbl') return n }, line = p => [...p.getElementsByTagNameNS('*', '*')].map(n => n.localName === 't' ? n.textContent : /^(?:br|cr)$/.test(n.localName) ? '\n' : n.localName === 'tab' && n.parentNode.localName === 'r' ? '\t' : '').join('');
    const out = tag(doc, 'tbl').filter(t => !up(t)).map(t => tag(t, 'tr').filter(r => up(r) === t).map(r => tag(r, 'tc').filter(c => up(c) === t).map(c => tag(c, 'p').map(line).join('\n')))).filter(F => F.some(r => r.filter(x => x.trim()).length > 1)).map(F => READ.grid(F, blank(name)));
    return out.length ? out : READ.texts(tag(doc, 'p').filter(p => !/^(?:heading|title|subtitle|\d$)/i.test(tag(p, 'pStyle')[0]?.getAttributeNS(p.namespaceURI, 'val') || '')).map(line).join('\n'), name);
  }

  /* Anki：一種卡片（note type）一張表，因為每一種的欄位不一樣 */
  async function apkg(files, name, at) {
    let raw = await files.get(at)(); if (at.endsWith('b')) { await add('assets/vendor/fzstd.js'); raw = fzstd.decompress(raw) }
    const db = new (await engine()).Database(raw), all = q => { const r = db.exec(q)[0]; return r ? r.values : [] };
    try {
      /* 新版的表格用了 Anki 自己的排序規則（unicase），別的程式查不了：這是記憶體裡的副本，把定義裡的那幾個字拿掉就好 */
      db.run("pragma writable_schema=on; update sqlite_master set sql = replace(sql, 'COLLATE unicase', '') where sql like '%unicase%'; pragma writable_schema=reset");
      const has = t => all(`select 1 from sqlite_master where type='table' and name='${t}'`).length > 0; let decks = {}, types = {};
      if (has('notetypes')) { all('select id, name from decks').forEach(([i, n]) => { decks[i] = String(n).replace(/\x1f/g, '::') }); all('select id, name from notetypes').forEach(([i, n]) => { types[i] = { name: n, cols: [] } }); all('select ntid, ord, name from fields').forEach(([t, o, n]) => { if (types[t]) types[t].cols[o] = n }) }
      else { const [d, m] = all('select decks, models from col')[0].map(x => JSON.parse(x)); for (const i in d) decks[i] = d[i].name; for (const i in m) types[i] = { name: m[i].name, cols: m[i].flds.sort((a, b) => a.ord - b.ord).map(f => f.name) } }
      const home = new Map(all('select nid, min(did) from cards group by nid')), by = new Map();
      for (const [id, mid, flds] of all('select id, mid, flds from notes order by id')) {
        if (!by.has(mid)) by.set(mid, blank(name, { kind: types[mid]?.name || '', cols: types[mid]?.cols || [] }));
        const S = by.get(mid); S.rows.push({ f: String(flds).split('\x1f').map(x => READ.flat(x, S.lost, true)), g: decks[home.get(id)] || '' });
      }
      const L = [...by.values()].sort((a, b) => b.rows.length - a.rows.length); if (!L.length) throw Error('這個牌組檔裡沒有卡片。');
      /* 牌組名稱要全部一起看，才知道第一層是不是一樣 */
      const joint = READ.group({ name, rows: L.flatMap(S => S.rows) }); L.forEach(S => { S.name = joint.name }); return L;
    } finally { db.close() }
  }

  /* 一個檔案（File 或 Blob）→ 幾張 sheet */
  async function read(blob, file) {
    const a = new Uint8Array(await blob.slice(0, 4000).arrayBuffer()), name = READ.title(file), is = (...x) => x.every((v, i) => a[i] === v); if (!a.length) throw Error('這個檔案是空的。');
    if (is(0x50, 0x4b)) {
      const files = await unzip(blob), at = ['collection.anki21b', 'collection.anki21', 'collection.anki2'].find(f => files.has(f)); if (at) return apkg(files, name, at);
      if (files.has('xl/workbook.xml')) return xlsx(files, name); if (files.has('word/document.xml')) return docx(files, name);
      throw Error('讀不了這種檔案。可以用 .txt、.csv、.xlsx、.docx 或 Anki 的 .apkg。');
    }
    if (is(0xd0, 0xcf, 0x11, 0xe0)) throw Error('這是舊版的 .doc 或 .xls。另存成 .docx 或 .xlsx 再匯入。');
    if (is(0x25, 0x50, 0x44, 0x46)) throw Error('讀不了 PDF。打開 PDF 把文字複製下來，貼到上面的框框。');
    if (!is(0xff, 0xfe) && !is(0xfe, 0xff) && a.includes(0)) throw Error('讀不了這種檔案。可以用 .txt、.csv、.xlsx、.docx 或 Anki 的 .apkg。');
    if (blob.size > 2e7) throw Error('這個檔案太大了，分成幾份再匯入。');
    const t = READ.decode(new Uint8Array(await blob.arrayBuffer())); if (/^\s*C[01]\.[A-Za-z0-9+/=\s]{40,}$/.test(t)) throw Error('這是備份檔，不是單字。到「換手機、備份」那裡按「還原」。'); return READ.texts(t, name);
  }
  return { read };
})();
/* 字根：一個單字屬於哪幾個字根、怎麼拆、一堆單字怎麼照字根分組。只有計算，不碰畫面（tests/roots.mjs 直接測它）。
   資料是 assets/cloze-roots.txt，由 src/roots.py 從 src/roots/ 產生，第一次用到才下載。畫面在 98-roots.js。 */
const ROOTS = (() => {
  const bare = s => s.replace(/\d/g, ''), cut = s => s.split(/[-_+]/), spell = s => bare(s).replace(/-/g, '').replace(/_/g, '-').replace(/\+/g, ' ');      /* in2-con-sist-ent → inconsistent；_ 是真的連字號，+ 是空格 */
  const key = s => s.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '');                                                                           /* 查字用：self-esteem、résumé、Monday 都只留小寫字母 */
  let T = null, memo = new Map();

  /* ---------- 讀資料 ---------- */
  function parse(text) {
    const pre = new Map(), suf = new Map(), com = new Map(), fams = [], at = new Map(); let part = '', F;
    for (const l of text.split('\n')) {
      if (!l) continue; if (l[0] === '#') { part = l.slice(1); continue } const p = l.split('|');
      if (part === '字首') { const [h, v] = p[0].split(':'); for (const x of [h, ...v.split(' ')]) if (x) pre.set(x.replace('~', ''), { b: bare(h), t: bare(x.replace('~', '')), old: x[0] === '~', m: p[1], o: p[2] || '', n: p[3] || '' }) }
      else if (part === '字尾') p[0].split(' ').forEach(x => suf.set(x, { m: p[2], o: p[1] })); else if (part === '其他') p[0].split(' ').forEach(x => com.set(x, { m: p[1], o: p[2] || '' }));
      else if (l[0] === '=' || l[0] === '*') { const v = p[0].slice(1).split(' '); fams.push(F = { i: fams.length, aid: l[0] === '*', v, t: bare(v[0]), all: [...new Set(v.map(bare))], m: p[1], o: p[2], n: p[3] || '', w: [] }) }
      else for (const x of l.split(';')) { const i = x.indexOf(' '), e = { F, n: F.w.length, s: x.slice(0, i), g: x.slice(i + 1) }, k = key(e.w = spell(e.s)); F.w.push(e); (at.get(k) || at.set(k, []).get(k)).push(e) }
    }
    T = { pre, suf, com, fams, at }; memo = new Map(); return T;
  }

  /* ---------- 查一個字 ---------- */
  /* 卡片上的英文不一定只有一個字：拿掉括號、斜線後面的、前面的 to 和 a */
  const main = w => w.replace(/[（(\[【].*?[)）\]】]/g, ' ').split(/[/／,，;；、~…]|\bor\b/)[0].trim().replace(/^(to|be|a|an|the)\s+(?=\S)/i, '').replace(/\s+/g, ' ');
  /* 表裡沒有的，看是不是表裡的字加了字尾或字首：[字尾, 換回去的字母, 剩下至少幾個字母]。太短的不猜，才不會把 recent 當成 re- ＋ cent */
  const ENDS = [['s', '', 3], ['es', '', 3], ['ies', 'y', 3], ['ed', '', 3], ['ed', 'e', 3], ['ied', 'y', 3], ['ing', '', 3], ['ing', 'e', 3], ['ly', '', 4], ['ily', 'y', 4], ['ally', '', 4], ['ably', 'able', 4], ['ibly', 'ible', 4], ['ness', '', 3], ['iness', 'y', 3], ['less', '', 3], ['ful', '', 3], ['iful', 'y', 3], ['ment', '', 4], ['er', '', 5], ['er', 'e', 5], ['or', '', 5], ['or', 'e', 5], ['able', '', 4], ['able', 'e', 4], ['ability', 'able', 4], ['ibility', 'ible', 4], ['ity', '', 5], ['ity', 'e', 5], ['al', '', 5], ['al', 'e', 5], ['ive', '', 5], ['ive', 'e', 5], ['ion', '', 5], ['ion', 'e', 5], ['ation', '', 5], ['ation', 'e', 5], ['ization', 'ize', 5], ['ize', '', 5], ['ism', '', 5], ['ist', '', 5], ['ship', '', 4], ['hood', '', 4]];
  const HEADS = [['un', 4], ['non', 4], ['dis', 4], ['mis', 4], ['over', 4], ['under', 4], ['inter', 4], ['super', 4], ['anti', 4], ['self', 4], ['semi', 4], ['multi', 4], ['sub', 5], ['pre', 5], ['re', 6]];
  function look(k, deep = 2, need = 0) {      /* need：表裡那個字至少要幾個字母 */
    const e = k.length >= need && T.at.get(k); if (e) return e.map(x => ({ F: x.F, n: x.n, s: x.s })); if (!deep || k.length < 5) return null;
    for (const [end, back, min] of ENDS) {
      if (!k.endsWith(end)) continue; const stem = k.slice(0, -end.length); if (stem.length < min) continue;
      const h = look(stem + back, deep - 1, need) || (!back && /([b-df-hj-np-tv-z])\1$/.test(stem) && stem.length > 3 && look(stem.slice(0, -1), deep - 1, need)); if (h) return h.map(x => ({ ...x, n: x.n + .5, s: join(x.s, stem) + '-' + end }));
    }
    for (const [x, min] of HEADS) if (k.startsWith(x) && k.length - x.length >= min) { const h = look(k.slice(x.length), deep - 1, min); if (h) return h.map(y => ({ ...y, n: y.n + .5, s: x + '-' + y.s })) }
    return null;
  }
  /* 把原來那個字的拆法改成新的拼法：describe 的 de-scrib-e 遇到 describing，變成 de-scrib */
  function join(s, stem) {
    const out = []; let left = stem; for (const x of cut(s)) { const t = key(bare(x)); let i = 0; while (i < t.length && t[i] === left[i]) i++; if (!i) break; out.push(i === t.length ? x : left.slice(0, i) + (/\d/.test(x) ? x.slice(-1) : '')); left = left.slice(i); if (i < t.length) break }
    if (left) out.push(left + '9'); return out.join('-');
  }
  /* 傳回 { l: [{ F 字根, n 在那一組裡的位置, s 拆法 }…] }；查不到是 null。真的字根優先，只有聲音像的（記憶用）沒有別的才用 */
  function of(w) {
    if (!T) return null; const c = memo.get(w); if (c !== undefined) return c; const m = main(w), h = m && m.length < 40 ? look(key(m), /\s/.test(m) ? 0 : 2) : null, real = h?.filter(x => !x.F.aid), l = real?.length ? real : h;
    const r = l ? { l } : null; memo.set(w, r); return r;
  }

  /* ---------- 怎麼拆 ---------- */
  /* 每一段：{ t 拼法, k 種類（p 字首、r 字根、s 字尾、c 別的字、'' 沒有單獨的意思）, m 意思, o 來源或詞性, n 怎麼變來的 } */
  function parts(h) {
    const { s, F: first } = h.l[0], S = cut(s), fs = h.l.filter(x => x.s === s).map(x => x.F), got = new Map(); if (first.aid) return [];
    for (const F of fs) { const i = S.findIndex((x, i) => !got.has(i) && F.v.includes(x.toLowerCase())); if (i >= 0) got.set(i, F) } const a = Math.min(...got.keys()), z = Math.max(...got.keys());
    return S.map((x, i) => {
      const t = bare(x), v = x.toLowerCase(), F = got.get(i); if (F) return { t, k: 'r', m: F.m, o: F.o, n: '', F }; if (x.endsWith('9')) return { t, k: '', m: '' };
      const P = i < z && (t.length > 1 || S.slice(0, i).every(y => T.pre.has(y.toLowerCase()))) && T.pre.get(v), Z = i > a && T.suf.get(v), C = T.com.get(v);      /* 只有一個母音的（acr-o-bat 的 o），前面全部都是字首才算字首，不然只是連接用的 */
      if (P) return { t, k: 'p', m: P.m, o: P.o, n: [P.t !== P.b && `原形是 ${P.b}-，${P.old ? '後來變成' : `在 ${S[i + 1][0]} 前面寫成`} ${P.t}-`, P.n].filter(Boolean).join('；') };
      return Z ? { t, k: 's', m: Z.m, o: Z.o, n: '' } : C ? { t, k: 'c', m: C.m, o: C.o, n: '' } : { t, k: '', m: '' };
    });
  }

  /* 卡片上的英文裡，哪一段是這個字根：[從第幾個字, 到第幾個字]。x 是 of() 裡的一筆 */
  function span(w, x) {
    const m = main(w), o = w.indexOf(m), S = cut(x.s), i = S.findIndex(y => x.F.v.includes(y.toLowerCase())), a = S.slice(0, i).reduce((n, y) => n + key(bare(y)).length, 0), z = a + key(bare(S[i])).length, at = [];
    for (let j = 0; j < m.length; j++) if (key(m[j])) at.push(o + j); return o < 0 || at[z - 1] === undefined ? null : [at[a], at[z - 1] + 1];
  }

  /* ---------- 分組 ---------- */
  const by = { n: (a, b) => b.l.length - a.l.length || name(a, b), a: (a, b) => name(a, b) }, name = (a, b) => a.F.t < b.F.t ? -1 : a.F.t > b.F.t ? 1 : a.F.i - b.F.i;
  /* list 是任何東西，word 取出它的英文。傳回 { fams: [{ F, l }…] 一個字有兩個字根就兩邊都放, aid 記憶用的那幾組, rest 查不到的單字, ph 片語 } */
  function group(list, word, how = 'n') {
    const G = new Map(), rest = [], ph = [];
    for (const x of list) { const w = word(x), h = of(w); if (!h) (/\s/.test(main(w)) ? ph : rest).push(x); else for (const y of h.l) (G.get(y.F) || G.set(y.F, []).get(y.F)).push([y.n, x]) }
    const all = [...G].map(([F, l]) => ({ F, l: l.sort((a, b) => a[0] - b[0]).map(x => x[1]) })).sort(by[how]); return { fams: all.filter(g => !g.F.aid), aid: all.filter(g => g.F.aid), rest, ph };
  }
  /* 排成一列，背的時候用：每張只出現一次，放在字最多的那一組 */
  function line(list, word, how = 'n') {
    const g = group(list, word, how), size = new Map(), home = new Map(); [...g.fams, ...g.aid].forEach(x => { for (const c of x.l) if (!home.has(c) || x.l.length > size.get(home.get(c))) home.set(c, x.F); size.set(x.F, x.l.length); });
    return [...g.fams, ...g.aid].flatMap(x => x.l.filter(c => home.get(c) === x.F)).concat(g.rest, g.ph);
  }

  /* ---------- 下載 ---------- */
  let wait; const load = () => T ? Promise.resolve(T) : wait ??= fetch(document.documentElement.dataset.roots).then(r => r.ok ? r.text() : Promise.reject(Error(r.status))).then(parse).catch(e => { wait = null; throw e });
  return { parse, load, of, parts, span, group, line, main, key, spell, by, get on() { return !!T }, get fams() { return T ? T.fams : [] } };
})();
/* 存在這台裝置上的東西。三種：
   NOTE  localStorage 的一筆紀錄（作答、單字卡的進度）
   STORE 匯入的單字，在 IndexedDB，一組一筆：{ id, name, at 建立的時間, up 最後修改, g: [小組名稱], c: [[代號, 第幾個小組, 英文, 音標／詞性, 中文, 例句, 例句翻譯, 備註], …] }。全部是純文字，例句裡的 ==…== 是這個單字的位置
   FIT   從備份檔或雲端拿回來的東西，格式對不對 */
const IDB = (name, table, how) => {
  let db; const open = () => db ??= new Promise((ok, no) => {
    const slow = setTimeout(() => no(Error('timeout')), 8000), r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(table, how);
    r.onsuccess = () => { clearTimeout(slow); const d = r.result; d.onversionchange = () => { d.close(); db = null }; d.onclose = () => { db = null }; ok(d) };
    r.onerror = () => { clearTimeout(slow); no(r.error) };
  }).catch(e => { db = null; throw e });
  const once = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(table, mode), q = f(t.objectStore(table)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || Error('abort')) }) };
  /* 手機把網頁放到背景一陣子之後，Safari 有時會切斷連線：重新打開再試一次 */
  return (mode, f) => once(mode, f).catch(e => { if (e?.name === 'QuotaExceededError') throw e; db = null; return once(mode, f) });
};
const STORE = (() => { const run = IDB('cloze', 'decks', { keyPath: 'id' }); return { all: () => run('readonly', s => s.getAll()), put: d => run('readwrite', s => s.put(d)), del: id => run('readwrite', s => s.delete(id)), swap: list => run('readwrite', s => { s.clear(); list.forEach(d => s.put(d)) }) } })();

/* mem 是手上的紀錄，改完呼叫 write()。同一台裝置開了兩個分頁時，別的分頁寫過的先合進來再存，才不會蓋掉它：mix(這個分頁上次看到的, 手上的, 別的分頁寫的) 傳回合好的 */
const NOTE = (key, mem, mix) => {
  let was = null; const get = () => { try { return localStorage.getItem(key) } catch (e) { return null } };
  return {
    read() { const s = get(); if (!s || s === was) return false; try { Object.assign(mem, JSON.parse(s)) } catch (e) { return false } was = s; return true },
    write() { let s = get(); if (s && s !== was) try { Object.assign(mem, mix(JSON.parse(was), mem, JSON.parse(s))) } catch (e) { } localStorage.setItem(key, s = JSON.stringify(mem)); was = s }      /* 空間滿了會丟出錯誤 */
  };
};

const FIT = (() => {
  const each = (o, f) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).every(f), nums = (r, n) => Array.isArray(r) && r.length === n && r.every(Number.isFinite), conf = g => Number.isFinite(g?.n) && nums(g.x, 2) && nums(g.t, 2), words = a => Array.isArray(a) && a.every(x => typeof x === 'string');
  return {
    quiz: o => each(o?.q, r => r && typeof r.s === 'string' && [0, 1, 2].includes(r.r)) && each(o.c, x => x === 1) && typeof o.last === 'string',
    cards: o => each(o?.c, r => nums(r, 7)) && each(o.d, r => nums(r, 3)) && each(o.g, conf) && conf(o), conf, each, nums,
    run: o => typeof o?.s === 'string' && typeof o.t === 'string' && Number.isFinite(o.n) && words(o.q) && words(o.bad),
    deck: D => /^[a-z0-9]{1,16}$/.test(D?.id) && typeof D.name === 'string' && Number.isFinite(D.at) && words(D.g) && Array.isArray(D.c) && D.c.every(c => Array.isArray(c) && c.length === 8 && /^[a-z0-9]+\.[a-z0-9]+$/.test(c[0]) && Number.isInteger(c[1]) && c.every((x, i) => i === 1 || typeof x === 'string'))
  };
})();
/* 蓋住整個畫面的一層：背卡片、匯入單字、看全部的卡都用它，一次只有一層。
   打開時在瀏覽紀錄裡多放一筆，手機按「返回」就是關掉這一層，不會離開這一頁。app.js 按上一頁時先問 LAYER.popped()。 */
const LAYER = (() => {
  const $ = s => document.querySelector(s), behind = () => [$('main'), $('.bar')], still = matchMedia('(prefers-reduced-motion:reduce)'), vv = window.visualViewport;
  let now = null, leaving = false;
  /* shut(swap)：關掉之前要做的事。swap 是換成另一層，不是真的關掉 */
  function open(box, shut) {
    if (now) { const was = now; was.shut?.(true); was.box.remove(); box.classList.add('cut'); now = { ...was, box, shut } }      /* 換成另一層：瀏覽紀錄那一筆留著用 */
    else { now = { box, shut, from: document.activeElement, y: scrollY }; behind().forEach(e => e.inert = true); document.body.style.overflow = 'hidden'; try { history.pushState({ ...history.state, run: 1 }, '') } catch (e) { } }
    document.body.append(box); fit();
  }
  function gone() {
    const { box, shut, from, y } = now; now = null; box.classList.add('out'); setTimeout(() => box.remove(), still.matches ? 0 : 260); behind().forEach(e => e.inert = false); document.body.style.overflow = ''; const el = shut?.();
    if (el) return; if (Math.abs(scrollY - y) > 1) scrollTo(0, y); (from?.isConnected && from !== document.body ? from : $('main>.on h1'))?.focus({ preventScroll: true });      /* shut 傳回 true：它自己決定了要捲到哪裡 */
  }
  function close() { if (!now) return; const back = history.state?.run; gone(); if (back) { leaving = true; history.back() } }
  const popped = () => { if (now) { gone(); return true } if (leaving) { leaving = false; return true } return false };
  /* 手機打字時鍵盤會蓋住下半部：把這一層縮到鍵盤上面，最下面的按鈕才按得到 */
  function fit() { if (!now || !vv) return; const up = vv.scale < 1.02 && innerHeight - vv.height > 90, s = now.box.style; s.top = up ? vv.offsetTop + 'px' : ''; s.height = up ? vv.height + 'px' : ''; s.bottom = up ? 'auto' : '' }
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
  addEventListener('keydown', e => { if (now && e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) { e.stopImmediatePropagation(); close() } }, true);      /* 輸入法選字時的 Esc 不算 */
  /* 一頁的外框：上面是標題和關閉，中間可以捲動（.sh-in），下面放按鈕（.ses-act）。匯入、看全部的卡、一次背全部的選項用它 */
  function sheet(name, label = name) {
    const b = document.createElement('div'); b.className = 'ses sheet'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-modal', 'true'); b.setAttribute('aria-label', label);
    b.innerHTML = '<header class="ses-top"><button type="button" class="ses-x" aria-label="關閉"></button><p class="sh-t"></p></header><div class="sh-main"><div class="sh-in"></div></div><footer class="ses-act"></footer>'; b.querySelector('.sh-t').textContent = name; b.querySelector('.ses-x').addEventListener('click', close); return b;
  }
  return { open, close, popped, sheet, get on() { return !!now } };
})();
/* 開場：113～115 學測文意選填的三十個選項，加上第二篇的句型字，像遠近不同的星星慢慢飄；往下捲時往上散開。
   字的顏色是它的詞性。只用 Canvas 2D，不需要 WebGL；減少動態時只畫一張不動的。 */
Cloze.add(() => {
  const el = document.querySelector('.hero'); if (!el) return;
  const cv = el.querySelector('canvas'), g = cv.getContext('2d'), copy = el.querySelector('.copy'), cap = Cloze.captions(el);
  const W = 'n:bridge n:sorrow n:hope n:mechanism v:passed on v:brought forth v:housed adj:manageable adj:fateful p:departed n:reference n:celebration n:restoration v:bearing v:retained v:survived adj:familiar adj:faithful adj:silent p:noted n:atmosphere n:risk n:function v:retain v:delay v:depend on v:point to adj:unproductive adj:minimal adj:dramatic v:make v:let v:have x:with adv:hardly adv:never x:despite v:remember v:look forward to adv:remarkably n:enthusiasts n:shelter n:temperature adj:affordable p:neglected v:absorb n:benefits p:maintained'.split(' ').reduce((a, x) => { if (x.includes(':')) a.push(x.split(':')); else a[a.length - 1][1] += ' ' + x; return a }, []);
  const col = { n: '#86b4ff', v: '#ff9466', adj: '#5ee08f', adv: '#c9a2ff', p: '#5fd3ea', x: '#9ba6b2' };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cols = 4, items = W.map(([k, w], i) => ({ w, c: col[k], x: ((i % cols) + .15 + rnd() * .7) / cols, y: (Math.floor(i / cols) + rnd() * .6) / Math.ceil(W.length / cols), z: .2 + rnd() * .8, ph: rnd() * 6.28 }));
  let cw = 0, ch = 0, k = 1;
  const fit = () => { const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return false; k = Math.min(devicePixelRatio || 1, 2); if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k) } cw = w; ch = h; return true };
  const font = getComputedStyle(document.documentElement).getPropertyValue('--sans');
  function draw(p, t) {
    if (!fit()) return; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, cw, ch); g.textBaseline = 'middle'; g.textAlign = 'center';
    const lift = p * ch * 1.15, cx = cw / 2, cy = ch * .44, r0 = Math.min(cw, ch) * .34;
    for (const o of items) {
      const s = 11 + o.z * 17, span = ch + 160, y = ((o.y * span - t * (4 + o.z * 9) - lift * o.z) % span + span) % span - 80, x = o.x * cw + Math.sin(t * .07 + o.ph) * 14 * o.z;
      const d = Math.hypot((x - cx) / 1.5, y - cy) / r0, near = Math.min(1, Math.max(.05, (d - .6) / .7)) * (y > ch * .7 ? .35 : 1);      /* 字標和下面的字附近，飄的字淡一點 */
      g.globalAlpha = (.07 + o.z * .26) * near * (1 - Cloze.ramp(p, .55, .95) * .7); g.fillStyle = o.c; g.font = `${o.z > .7 ? 600 : 500} ${s.toFixed(1)}px ${font}`; g.fillText(o.w, x, y);
    }
    g.globalAlpha = 1;
  }
  Cloze.scene(el, {
    live: true,
    frame(p, t) { cap(p); draw(p, t); const f = Cloze.ramp(p, .22, .5); copy.style.opacity = (1 - f).toFixed(3); copy.style.transform = `translate3d(0,${(-f * 48).toFixed(1)}px,0)`; copy.style.visibility = f > .99 ? 'hidden' : 'visible' }
  });
});
/* 一段話逐句亮起；數字從 0 數上來 */
Cloze.add(() => {
  const p = document.querySelector('[data-say]'); if (!p) return;
  /* 以 <wbr> 為界切成一小句一小句，各包一個 span */
  const wrap = n => { [...n.childNodes].forEach(c => { if (c.nodeType === 3 && c.data.trim()) { const s = document.createElement('span'); s.textContent = c.data; c.replaceWith(s) } else if (c.nodeType === 1 && c.tagName !== 'WBR') wrap(c) }) }; wrap(p);
  const bits = [...p.querySelectorAll('span')]; let lit = -1;
  Cloze.scene(p.closest('section'), { frame() { const r = p.getBoundingClientRect(), H = innerHeight, k = Cloze.clamp((H * .86 - r.top) / (r.height + H * .34)), n = Cloze.still.matches ? bits.length : Math.round(k * (bits.length + 1)); if (n === lit) return; lit = n; bits.forEach((b, i) => b.classList.toggle('on', i < n)) } });
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; io.unobserve(e.target); const el = e.target, to = +el.dataset.count; if (Cloze.still.matches || !to) return;
    const t0 = performance.now(), run = t => { const k = Cloze.clamp((t - t0) / 1400), v = 1 - Math.pow(1 - k, 4); el.textContent = Math.round(to * v); if (k < 1) requestAnimationFrame(run) }; el.textContent = 0; requestAnimationFrame(run)
  }), { threshold: .6 });
  document.querySelectorAll('.home [data-count]').forEach(e => io.observe(e));
});
/* 第一步：十個選項先散在畫面上，捲到一半時依詞性排成三欄。位置每次依畫面大小重算 */
Cloze.add(() => {
  const el = document.querySelector('.sort'); if (!el) return;
  const st = el.querySelector('.sort-st'), cs = [...st.querySelectorAll('.sort-c')], hs = [...st.querySelectorAll('.sort-h')], cap = Cloze.captions(el), K = ['n', 'v', 'adj'];
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, mess = cs.map(() => [rnd(), rnd()]);
  let box = null;
  const measure = () => {
    const W = st.clientWidth, H = st.clientHeight, top = Math.max(84, H * .14), colW = Math.min(W - 32, 640) / 3, x0 = (W - colW * 3) / 2, gap = Math.min(54, H * .065);
    const n = { n: 0, v: 0, adj: 0 };
    box = { W, H, head: K.map((k, i) => [x0 + colW * i + 6, top]), cells: cs.map((c, i) => { const k = c.dataset.k, j = n[k]++, w = c.offsetWidth, ci = K.indexOf(k); const gx = (i % 2) * .5 + .04 + mess[i][0] * .32, gy = Math.floor(i / 2); return { w, h: c.offsetHeight, a: [Math.min(W - w - 12, gx * (W - 24) + 12), top - 20 + gy * Math.min(76, H * .085) + mess[i][1] * 18], b: [x0 + colW * ci + 4, top + 44 + j * gap] } }) };
  };
  addEventListener('resize', () => box = null);
  Cloze.scene(el, {
    frame(p) {
      cap(p); if (!box || box.W !== st.clientWidth) measure();
      const t = Cloze.ramp(p, .32, .62);
      cs.forEach((c, i) => { const q = box.cells[i], x = q.a[0] + (q.b[0] - q.a[0]) * t, y = q.a[1] + (q.b[1] - q.a[1]) * t; c.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; c.classList.toggle('on', t > .9) });
      hs.forEach((e, i) => { e.style.transform = `translate3d(${box.head[i][0].toFixed(1)}px,${box.head[i][1].toFixed(1)}px,0)`; e.classList.toggle('on', t > .6) });
    }
  });
});
/* 第二步：每一句出現一陣子之後，空格才填進去 */
Cloze.add(() => {
  const el = document.querySelector('.slot'); if (!el) return;
  const cap = Cloze.captions(el), bs = [...el.querySelectorAll('.sl')].map(e => { const [a, z] = e.dataset.at.split(' ').map(Number); return { e, at: a + (z - a) * .4 } });
  Cloze.scene(el, { frame(p) { cap(p); bs.forEach(b => b.e.classList.toggle('fill', p >= b.at)) } });
});
/* 忘記與複習：虛線是只看一次，實線是每次快忘記時再看一次。畫到哪裡由捲動決定。
   複習的時間和 05-srs.js 一樣（每次都按「良好」）：隔 1 天、3 天、8 天，最後一次在考前一週。線的形狀只是示意，不是量出來的 */
Cloze.add(() => {
  const el = document.querySelector('.again'), box = el?.querySelector('.again-box'); if (!box) return;
  const cap = Cloze.captions(el), LOW = .5, at = [0, .13, .32, .6, .85], names = ['', '隔 1 天', '再隔 3 天', '再隔 8 天', '考前一週'];      /* at：每次複習在橫軸上的位置，1 是學測當天 */
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), mk = (t, c, p = svg) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); if (c) e.setAttribute('class', c); p.append(e); return e }, set = (e, o) => { for (const k in o) e.setAttribute(k, o[k]) };
  const cut = ['a', 'b'].map(k => { const c = mk('clipPath'); c.id = 'again-' + k; return mk('rect', '', c) }), ax = mk('path', 'ax'), ex = mk('path', 'ex'), no = mk('path', 'no'), ok = mk('path', 'ok'); set(no, { 'clip-path': 'url(#again-a)' }); set(ok, { 'clip-path': 'url(#again-b)' });
  const dots = at.slice(1).map(() => mk('circle')), say = (c, t) => { const s = document.createElement('span'); s.className = c; s.textContent = t; box.append(s); return s }, tags = names.slice(1).map(t => say('again-d', t)), once = box.querySelector('.again-n'); say('again-e', '學測'); box.prepend(svg);
  let W = 0, H = 0;
  function fit() {
    if (W === box.clientWidth && H === box.clientHeight) return; W = box.clientWidth; H = box.clientHeight; set(svg, { viewBox: `0 0 ${W} ${H}` });
    const P = (x, y) => `${(x * W).toFixed(1)} ${((1 - y) * H).toFixed(1)}`, path = (f, a, z, n = 40) => [...Array(n + 1)].map((_, i) => { const x = a + (z - a) * i / n; return P(x, f(x)) });
    set(ax, { d: `M0 ${H}H${W}` }); set(ex, { d: `M${W} 0V${H}` }); set(no, { d: 'M' + path(x => Math.pow(LOW, x / at[1]), 0, 1, 90).join('L') });
    set(ok, { d: 'M' + at.flatMap((a, i) => { const z = at[i + 1] ?? 1, full = i < 4 ? z - a : (z - a) * 2.6; return path(x => Math.pow(LOW, (x - a) / full), a, z) }).join('L') });
    dots.forEach((c, i) => set(c, { cx: at[i + 1] * W, cy: 0, r: 6 })); tags.forEach((t, i) => t.style.left = at[i + 1] * 100 + '%'); once.style.left = .3 * W + 'px'; once.style.top = (1 - Math.pow(LOW, .3 / at[1])) * H - 30 + 'px';
  }
  Cloze.scene(el, {
    frame(p) {
      cap(p); fit(); const a = Cloze.ramp(p, 0, .2) * .92 + .08, x = Cloze.ramp(p, .27, .48) * .34 + Cloze.ramp(p, .56, .8) * .67;
      set(cut[0], { x: -9, y: -20, width: a * W + 9, height: H + 40 }); set(cut[1], { x: -9, y: -20, width: x ? x * W + 9 : 0, height: H + 40 });
      dots.forEach((c, i) => { const on = x >= at[i + 1] ? 1 : 0; c.style.opacity = on; tags[i].style.opacity = on }); once.style.opacity = a > .35 ? 1 : 0;
    }
  });
});
/* 先試一題：選了就批改，五個選項的說明一起展開。只在這一頁看，不寫進作答紀錄 */
Cloze.add(() => {
  const el = document.querySelector('.try'), key = el?.querySelector('.try-key'); if (!key) return;
  const $ = s => el.querySelector(s), right = key.dataset.a, say = $('.try-say'), ask = say.textContent, tip = $('.try-tip'), next = $('.try-do'), why = key.querySelectorAll('ol>li');
  const items = [...el.querySelectorAll('.try-g>ol>li')].map((li, i) => {
    const b = document.createElement('button'), tag = document.createElement('span'), box = document.createElement('div'), into = document.createElement('div'); why[i].firstElementChild.remove();
    b.type = 'button'; b.className = 'try-o'; tag.className = 'try-tag'; box.className = 'try-why'; b.append(...li.childNodes, tag); into.append(...why[i].childNodes); box.append(into); li.append(b, box);
    return { li, b, tag, k: li.querySelector('.try-k').textContent };
  });
  key.remove();
  function pick(x) {
    if (el.classList.contains('done')) return; el.classList.add('done');
    for (const o of items) { const a = o.k === right, p = o === x; o.li.classList.toggle('a', a); o.li.classList.toggle('p', p); o.tag.textContent = a ? '正確答案' : p ? '你選的' : ''; o.b.setAttribute('aria-disabled', 'true'); if (p) o.b.setAttribute('aria-pressed', 'true') }
    say.textContent = x.k === right ? '答對了。' : `答錯了，正確答案是 ${right}。`; tip.hidden = true; next.hidden = false;
  }
  items.forEach(o => o.b.addEventListener('click', () => pick(o)));
  next.querySelector('button').addEventListener('click', () => {
    el.classList.remove('done'); for (const o of items) { o.li.classList.remove('a', 'p'); o.tag.textContent = ''; o.b.removeAttribute('aria-disabled'); o.b.removeAttribute('aria-pressed') }
    say.textContent = ask; tip.hidden = false; next.hidden = true; items[0].b.focus({ preventScroll: true }); const y = items[0].li.getBoundingClientRect().top; if (y < 80) scrollTo({ top: scrollY + y - 120, behavior: Cloze.still.matches ? 'auto' : 'smooth' });
  });
});
/* 首頁下方的倒數，和各節開頭的進度。app.js 換頁時呼叫 COVER.home()、COVER.opener()。 */
const COVER = (() => {
  const EXAM = SRS.EXAM;                                /* 學測第一天，寫在 05-srs.js */
  const TW = 288e5, DAY = 864e5, $ = (s, r = document) => r.querySelector(s), today = () => Math.floor((Date.now() + TW) / DAY);
  const PART2 = 17;                                     /* 第二篇的節數 */
  let drawn = '';
  function count() {
    const d0 = today(), key = [d0, CARDS.phrases, CARDS.daily].join(); if (drawn === key) return; drawn = key;
    const left = EXAM - d0, big = $('.until .big'), plan = $('.until-plan'); if (!big) return;
    if (left > 0) {
      big.innerHTML = `再 <b>${left}</b> 天<wbr>學測。`;
      const days = Math.max(1, left - 3), per = Math.ceil(PART2 / days);
      const q = CARDS.daily || 20, wd = Math.ceil(CARDS.past / q), words = !CARDS.phrases ? '' : wd <= left - SRS.WEEK ? `片語每天背 ${q} 個新的，考過的 ${CARDS.past} 個 ${wd} 天背完。` : '片語先複習背過的，不用急著學新的。';
      plan.innerHTML = (per <= 1 ? `第二篇有 ${PART2} 節，每天讀一節、做完練習，${PART2} 天讀完。` : left > 3 ? `第二篇有 ${PART2} 節，每天讀 ${per} 節、做完練習，考前三天就只重做錯題本。` : '考前三天，重做錯題本、看速查總表就好。') + words;
    } else if (left >= -2) { big.innerHTML = '今天考學測。<wbr>加油。'; plan.textContent = '英文考前，翻一下速查總表就好，不要再讀新的東西。' }
    else { big.innerHTML = '116 學測<wbr>考完了。'; plan.textContent = '辛苦了。這個網站會一直留著，之後想複習還是可以用。' }
  }
  function home() { Cloze.begin(); Cloze.wake(); count() }
  /* 各節開頭的進度：做了幾題；片語那幾節是背過幾個 */
  function opener(id, n) {
    const art = $(`#s${id} .art`); if (!art) return; let f = 0, t = '';
    const ph = CARDS.part(id);
    if (ph) { const [a, b] = ph, u = id === 'P' ? ' 張' : ' 個'; f = b ? a / b : 0; t = !b ? '還沒有卡片' : !a ? `<b>${b}</b>${id === 'P' ? ' 張卡' : ' 個片語'}` : a < b ? `背過 <b>${a}</b> / ${b}${u}` : `<b>${b}</b>${u}全部背過` }
    else if (id === 'W') { const w = n.wrong; f = w ? Math.max(.06, 1 - w / 12) : 1; t = w ? `還有 <b>${w}</b> 題要重做` : '目前沒有錯題' }
    else if (n[id]) { const [a, b] = n[id]; f = a / b; t = !a ? `<b>${b}</b> 題練習` : a < b ? `做了 <b>${a}</b> / ${b} 題` : `<b>${b}</b> 題全部做完` }
    else return;
    if (!$('.meter', art)) art.innerHTML = '<span class="meter"><i></i></span><small></small>';
    $('.meter', art).style.setProperty('--f', f.toFixed(3)); $('small', art).innerHTML = t;
  }
  const atHome = () => document.body.classList.contains('at-home') && !document.hidden;
  setInterval(() => { if (atHome()) count() }, 6e4); document.addEventListener('visibilitychange', () => { if (atHome()) count() });
  return { home, opener };
})();
/* 單字卡：每天的份量、背的時候蓋住整個畫面的卡片、「單字卡」那一頁（#sP）。
   卡片分成一組一組：第一組是各節的片語（直接讀 .ph>li，由 build.py 產生），其他是匯入的（內容在 08-store.js，匯入的畫面在 98-import.js）。
   下次什麼時候再出現由 05-srs.js 算。進度存在 localStorage 的 cloze-p，和作答紀錄分開。app.js 換頁時呼叫 CARDS.show()。
   範圍寫成一個字串：'' 全部、'own' 全部匯入的、'ph' 一組、'ph/31' 一組裡的一個小組（片語的小組就是節次）。 */
const CARDS = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = document.documentElement.dataset.key, MINE = KEY + '-p', PH = 'ph';
  const AHEAD = 20;                     /* 沒有別的卡時，20 分鐘內要出現的學習卡先拿出來，和 Anki 一樣 */
  const SOLID = 7;                      /* 間隔幾天以上算「記牢了」 */
  const today = () => SRS.dayOf(Date.now());
  /* c 每張卡的紀錄、d 每天 [新的, 複習, 按重來]、s 先背哪些片語、f 卡片正面、a 自動唸、h 用過朗讀、v 牌組改過幾次、gone 學測片語刪掉了（內容在各節裡，進度留著，隨時放得回來）、o 一次背全部的順序（r 打散、o 照順序、g 照字根）、w 每天新單字的順序（o 照加入的順序、g 照字根）、z 刪掉了、還沒告訴雲端的牌組、u 同步用的記號（見 99-cloud.js）。
     每一組各有 n 每天新的、x [哪一天, 多加幾個]、t [哪一天, 已經拿了幾個]：片語的放在最外層，匯入的放在 g[組的代號] */
  const blank = () => ({ c: {}, d: {}, x: [0, 0], t: [0, 0], n: 20, g: {}, s: 'all', f: 'en', a: '0', gone: 0, o: 'r', w: 'o' }), mem = { ...blank(), t: undefined, h: 0, v: 0 }; let full = false;
  const book = NOTE(MINE, mem, (b, m, t) => ({ ...MERGE.cards(b && { ...blank(), ...b }, m, { ...blank(), ...t }), h: m.h || t.h, v: Math.max(m.v, t.v || 0), z: { ...t.z, ...m.z }, u: t.u }));
  const load = () => { book.read(); mem.t ??= [today(), mem.d[today()]?.[0] || 0] }; load();
  const save = () => { try { book.write(); full = false } catch (e) { full = true } CLOUD.touch() };

  /* ---------- 一組一組的卡片 ---------- */
  const phrases = $$('.ph>li').map(el => ({ el, k: PH, u: el.dataset.u, n: el.closest('main>section').id.slice(1), past: 'y' in el.dataset, w: $('.ph-w', el).innerHTML, m: $('.ph-m', el).innerHTML, e: $('.ph-e', el).innerHTML, t: $('.ph-t', el).innerHTML, x: $('.ph-n', el)?.innerHTML || '', p: '', y: $$('.ph-y', el).map(y => y.outerHTML).join(''), s: el.dataset.s?.split(' ') || [] }));
  const voice = new Map(phrases.map(c => [$('.ph-w', c.el).textContent, c.s[0]])), esc = s => s.replace(/[&<>"]/g, x => `&#${x.charCodeAt()};`);
  /* 片語的新卡：考過的先。同一批裡打散，長得像的才不會連著出現、互相干擾 */
  const BASE = { id: PH, name: '學測片語', cards: phrases, order: [...phrases].sort((a, b) => b.past - a.past || SRS.hash(a.u) - SRS.hash(b.u)), groups: [...new Set(phrases.map(c => c.n))].map(n => ({ n, name: $('#s' + n).dataset.t })) };
  /* 匯入的：照檔案裡的順序。存的是純文字，要用的時候才變成 HTML */
  function dress(D) {
    const cards = D.c.map(([u, n, ...own]) => ({ u, k: D.id, n: String(n), own, y: '', s: voice.get(own[0]) ? [voice.get(own[0])] : [], get w() { return esc(own[0]) }, get p() { return esc(own[1]) }, get m() { return esc(own[2]) }, get e() { return esc(own[3]).replace(/==(.+?)==/g, '<mark>$1</mark>') }, get t() { return esc(own[4]) }, get x() { return esc(own[5]) } })), used = new Set(cards.map(c => c.n));
    return { id: D.id, name: D.name, cards, order: mem.w === 'g' && ROOTS.on ? ROOTS.line(cards, word) : cards, groups: D.g.map((name, n) => ({ n: String(n), name })).filter(g => used.has(g.n)) };
  }
  const word = c => c.own[0];
  const own = new Map(); let decks = [BASE], all = phrases, seen = 0, lost = false;
  const rebuild = () => { decks = [...(mem.gone ? [] : [BASE]), ...[...own.values()].sort((a, b) => a.at - b.at).map(dress)]; all = decks.flatMap(D => D.cards) };
  const fetchOwn = () => STORE.all().then(l => { own.clear(); l.forEach(D => own.set(D.id, D)); lost = false; seen = mem.v; rebuild() }, () => { lost = true }).then(() => refresh()); let loaded;
  /* 每天新的要照字根出現時，先把字根資料拿好；拿不到就照加入的順序，不擋著 */
  let asked = 0; const sorted = () => { if (mem.w !== 'g' || !own.size || ROOTS.on || Date.now() - asked < 60e3) return null; asked = Date.now(); return Promise.race([ROOTS.load().then(() => { rebuild(); refresh() }, () => { }), new Promise(ok => setTimeout(ok, 3000))]) };
  const deckOf = k => decks.find(D => D.id === k), of = n => phrases.filter(c => c.n === n);

  const rec = c => mem.c[c.u];
  const kind = c => { const r = rec(c); return !r ? 'x' : r[0] === 9 || (r[0] === 2 && r[2] >= SOLID) ? 'k' : r[0] === 2 ? 'r' : 'l' };      /* k 記牢了、r 複習中、l 學習中、x 還沒背 */
  const been = c => { const r = rec(c); return !!r && r[0] !== 1 };                                                                             /* 背過：學會過至少一次 */
  const isDue = (c, d) => { const r = rec(c); return !!r && (r[0] === 1 || r[0] === 3 || (r[0] === 2 && r[1] <= d)) };
  const conf = k => k === PH ? mem : (mem.g[k] ??= { n: 20, x: [0, 0], t: [0, 0] }), took = (k, d) => conf(k).t[0] === d ? conf(k).t[1] : 0;
  const quota = (k, d) => { const c = conf(k); return Math.max(0, c.n + (c.x[0] === d ? c.x[1] : 0) - took(k, d)) };                            /* 這一組今天還能拿幾個新的 */
  const date = d => { const x = new Date(d * 864e5); return `${x.getUTCMonth() + 1} 月 ${x.getUTCDate()} 日` };

  /* 三疊：L 學習中、R 今天要複習、N 新的（一組一疊）。「只背考過的」只管新的片語：學過的到期一定要複習，指定某一節時全部都給 */
  function piles(s = '') {
    const t = Date.now(), d = SRS.dayOf(t), m = SRS.minOf(t), L = [], R = [], N = new Map(), [k, g] = s.split('/');
    for (const D of decks) {
      if (k && D.id !== k) continue; const n = []; N.set(D.id, n);
      for (const c of D.order) { if (g && c.n !== g) continue; const r = rec(c); if (!r) { if (g || D !== BASE || mem.s === 'all' || c.past) n.push(c) } else if (r[0] === 1 || r[0] === 3) L.push(c); else if (r[0] === 2 && r[1] <= d) R.push(c) }
    }
    L.sort((a, b) => rec(a)[1] - rec(b)[1]); R.sort((a, b) => rec(a)[1] - rec(b)[1] || SRS.hash(a.u, d) - SRS.hash(b.u, d)); return { d, m, L, R, N };
  }
  const fresh = (p, left = k => quota(k, p.d)) => { let a = 0; for (const [k, n] of p.N) a += Math.min(n.length, left(k)); return a }, unseen = p => [...p.N.values()].reduce((a, n) => a + n.length, 0);
  const due = (d, exact, s = '') => { const [k, g] = s.split('/'); return all.filter(c => { const r = rec(c); return r && r[0] === 2 && (exact ? r[1] === d : r[1] <= d) && (!k || c.k === k) && (!g || c.n === g) }).length };

  /* ---------- 唸出來 ----------
     片語播做好的語音檔（assets/say/，代號在 data-s，由 src/say.py 產生）：iPhone 開著靜音時 Safari 的內建語音不會出聲，語音檔算媒體聲音，不受影響。
     匯入的單字沒有語音檔，用裝置內建的語音；先用 <audio> 播一小段沒有聲音的檔案，iPhone 才會把內建語音也當成媒體聲音 */
  const player = new Audio(), hold = new Audio(`data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACA${'gICA'.repeat(133)}`), speech = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window; let on = '', utter;
  const file = (c, k) => { const id = c.s[k === 'w' ? 0 : 1]; return id ? `assets/say/${id}.mp3` : '' }, media = () => { try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) { } };      /* 告訴 iPhone 這是媒體聲音，不是提示音 */
  const canSay = (c, k) => !!file(c, k) || (speech && (!c.own || READ.latin(c.own[k === 'w' ? 0 : 3])));
  const mark = k => { on = k; if (ses) $$('[data-say]', ses.box).forEach(b => b.classList.toggle('on', b.dataset.say === on)) };      /* 正在唸的那顆喇叭會動 */
  const hush = () => { player.pause(); if (speech && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel(); mark('') };
  function builtin(h) {
    if (!speech) return; const b = document.createElement('i'); b.innerHTML = h; const t = b.textContent.replace(/…|\.\.\.|~/g, ' ').replace(/\s+V(-ing)?$/, '').replace(/\bsb\b/g, 'somebody').replace(/\bsth\b/g, 'something').replace(/\s*\/\s*/g, ', ').replace(/\s+/g, ' ').trim();
    try { media(); hold.currentTime = 0; hold.play()?.catch(() => { }) } catch (e) { }
    try { utter = new SpeechSynthesisUtterance(t); utter.lang = 'en-US'; utter.rate = .9; utter.onend = utter.onerror = () => mark(''); speechSynthesis.resume(); speechSynthesis.speak(utter) } catch (e) { }
  }
  function speak(c, k) {      /* 一定要在按下去的當下呼叫：手機瀏覽器只准手指碰出來的聲音 */
    if (!canSay(c, k)) return; hush(); const url = file(c, k); if (!mem.h) { mem.h = 1; save(); warm(c) } mark(k); if (!url) return builtin(c[k]);
    media(); if (player.src.endsWith(url) && !player.error) player.currentTime = 0; else player.src = url;
    player.play()?.catch(e => { if (e.name === 'AbortError') return; mark(''); if (e.name === 'NotAllowedError') return; mark(k); builtin(c[k]); toast(navigator.onLine === false ? '現在沒有網路，這一個還沒存下來。' : '讀不到聲音檔，再按一次試試。') });
  }
  ['ended', 'pause', 'error'].forEach(t => player.addEventListener(t, () => { if ((player.paused || t === 'error') && !(speech && (speechSynthesis.speaking || speechSynthesis.pending))) mark('') }));      /* pause 會晚一點才到：那時已經在唸下一段的話，不要把它的動畫關掉 */
  /* 用過朗讀之後，先把這一張和接下來幾張的聲音拿好，按下去才會馬上唸；sw.js 會把它們存起來，沒有網路也能播 */
  const got = new Set(); function warm(...cs) { if (mem.h || mem.a === '1') cs.forEach(c => ['w', 'e'].forEach(k => { const u = file(c, k); if (u && !got.has(u)) { got.add(u); fetch(u).then(r => r.ok ? r.arrayBuffer() : got.delete(u)).catch(() => got.delete(u)) } })) }
  const sayBtn = (c, k, name) => canSay(c, k) ? `<button type="button" class="say-b" data-say="${k}" aria-label="${name}"></button>` : '';

  /* ---------- 卡片的正面與背面 ---------- */
  const hint = w => w.replace(/[A-Za-z]+(?:'s)?(?:-ing)?|[&<>]/g, x => /^[&<>]$/.test(x) ? esc(x) : /^(V|V-ing|sb|sth|one's)$/.test(x) ? x : `<span class="fc-l">${x[0]}${'<i></i>'.repeat(x.replace(/'s$/, '').length - 1)}</span>`);      /* 中文 → 英文：只給每個字的第一個字母 */
  const holes = e => e.replace(/<mark>(.*?)<\/mark>/g, (_, x) => `<span class="blank e" style="min-width:${Math.max(2.4, x.length * .52).toFixed(1)}em"></span>`);
  const place = c => { const D = deckOf(c.k), g = D.groups.find(g => g.n === c.n); return c.own ? esc(D.name) + (D.groups.length > 1 && g ? '　' + esc(g.name) : '') : `第 ${c.n} 節　${g.name}` };
  const rootOf = c => { const h = ROOTS.of(c.own[0]); return h ? ROOTVIEW.how(h) : '' };      /* 匯入的單字：in- 往內 ＋ spect 看 */
  function face(c, f, open) {
    if (f === 'cz' && !c.e.includes('<mark>')) f = 'zh'; if (f === 'zh' && !c.m) f = 'en';      /* 匯入的不一定有例句：例句填空改成看中文想英文 */
    const [W, , M, , , X] = c.own || [], big = !c.own ? '' : W.length > 60 ? ' l2' : W.length > 24 ? ' l1' : '', many = (s, n) => s && (s.includes('\n') || s.length > n) ? ' lg' : '', P = (k, h, c = '') => h ? `<p class="${k}${c}">${h}</p>` : '';      /* 匯入的可能很長：字縮小、靠左 */
    const w = P('fc-w en', c.w + sayBtn(c, 'w', c.own ? '唸單字' : '唸片語'), big), p = P('fc-p', c.p), y = P('fc-y', c.y), m = P('fc-m', c.m, many(M, 40)), t = P('fc-t', c.t), x = P('fc-x', c.x, many(X, 56)), R = open && c.own ? P('fc-r', rootOf(c)) : '', e = c.e ? P('fc-e en', c.e + sayBtn(c, 'e', '唸例句')) : '';
    const clue = !open && (!W || READ.latin(W)) ? `<p class="fc-h en" aria-label="開頭的字母">${hint(W ?? c.w)}</p>` : '';
    const [q, a] = f === 'zh' ? [m + clue, w + p + R + y + e + t + x] : f === 'cz' ? [(open ? e : P('fc-e en', holes(c.e))) + t, w + p + R + y + m + x] : [w + p, y + m + R + e + t + x];
    return `<div class="fc fc-${f}"><div class="fc-q">${q}</div>${open ? `<div class="fc-a">${a}<p class="fc-s">${place(c)}</p></div>` : ''}</div>`;
  }

  /* ---------- 背的時候：蓋住整個畫面 ---------- */
  let ses = null;
  /* 外框。x：這次背的狀態；有 run 的是「一次背全部」，沒有的是照時間背 */
  function frame(name, x) {
    const box = document.createElement('div'); box.className = 'ses' + (x.run ? ' all' : ''); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', name);
    box.innerHTML = '<header class="ses-top"><button type="button" class="ses-x" aria-label="結束"></button><p class="ses-n"></p><button type="button" class="ses-u" aria-label="回到上一張" disabled></button><i class="ses-p"></i></header><div class="ses-card" aria-live="polite"></div><footer class="ses-act"></footer>';
    LAYER.open(box, () => { hush(); ses = null; refresh(); CLOUD.soon() }); ses = { box, undo: [], ...x };
    $('.ses-x', box).addEventListener('click', LAYER.close); $('.ses-u', box).addEventListener('click', undo); if (own.size) ROOTS.load().then(() => { if (ses?.stage === 'back' && ses.box === box) draw(true, true) }, () => { });
    box.addEventListener('click', e => { if (!ses) return; const b = e.target.closest('[data-say]'); if (b) { e.stopPropagation(); speak(ses.c, b.dataset.say); return } if (ses.stage === 'front' && e.target.closest('.ses-card')) flip() });
    ask();
  }
  function start(s = '') {
    if (ses) return; load(); const d = today(), [k, g] = s.split('/'); if (k && !deckOf(k)) return;
    const left = new Map(decks.filter(D => !k || D.id === k).map(D => [D.id, g ? Math.max(quota(D.id, d), 10) : quota(D.id, d)]));      /* left：每一組這次還要拿幾個新的 */
    frame('背單字卡', { s, left, mix: 0, n: 0, fresh: 0, seen: 0, again: new Map() });
  }
  const left = k => ses.left.get(k) || 0;
  /* 新的從哪一組拿：還沒拿的份量最多的那一組，所以幾組會輪流出現 */
  const next = p => { let a, b = 0; for (const [k, n] of p.N) { const v = Math.min(n.length, left(k)); if (v > b) { b = v; a = n } } return a[0] };
  /* 下一張：到時間的學習卡 → 新的和複習照比例穿插 → 快到時間的學習卡 */
  function pick() {
    const p = piles(ses.s), nl = fresh(p, left), l = p.L[0]; ses.count = [nl, p.L.length, p.R.length];
    if (l && rec(l)[1] <= p.m) return l;
    if (nl || p.R.length) { if (!p.R.length) return next(p); ses.mix += nl / (nl + p.R.length); if (ses.mix >= 1) { ses.mix--; return next(p) } return p.R[0] }
    return l && rec(l)[1] <= p.m + AHEAD ? l : null;
  }
  /* 最上面那一排：照時間背的是三疊各剩幾張，一次背全部的是背過幾張、不熟幾張 */
  function top() {
    const { box, c, count, run } = ses, N = $('.ses-n', box), bar = f => $('.ses-p', box).style.setProperty('--f', f.toFixed(3)); $('.ses-u', box).disabled = !ses.undo.length;
    if (run) { const k = run.n - run.q.length; N.innerHTML = `<span><b class="num">${k}</b>/ ${run.n} 張</span>${run.bad.length ? `<span class="l"><b class="num">${run.bad.length}</b>不熟</span>` : ''}`; return bar(k / run.n) }
    const at = !c ? -1 : !rec(c) ? 0 : rec(c)[0] === 2 ? 2 : 1, rest = count[0] + count[1] + count[2];
    N.innerHTML = ['新的', '學習中', '複習'].map((t, i) => `<span class="${'nlr'[i]}${i === at ? ' on' : ''}"><b class="num">${count[i]}</b>${t}</span>`).join(''); bar(ses.n / Math.max(1, ses.n + rest));
  }
  function draw(open, still) {
    const { box, c } = ses; top(); const card = $('.ses-card', box), was = open && !still && $('.fc-q', card)?.getBoundingClientRect().top; card.innerHTML = face(c, mem.f, open); card.scrollTop = 0; mark(on);
    if (open && !still && !Cloze.still.matches) { const q = $('.fc-q', card), dy = was - q.getBoundingClientRect().top; q.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.22,.61,.21,1)' }) }      /* 翻面時，正面的字滑到上面，答案在下面出現 */
  }
  function ask(c = ses.run ? card(ses.run.q[0]) : pick()) {
    hush(); if (!c) return ses.run ? finish() : end(); ses.c = c; ses.stage = 'front'; draw(false); if (ses.run) warm(...ses.run.q.slice(0, 4).map(card)); else { const p = piles(ses.s); warm(c, ...[...p.N.values()].flatMap(n => n.slice(0, 2)), ...p.R.slice(0, 2)) } const act = $('.ses-act', ses.box);
    act.innerHTML = `${rec(c) ? '' : '<button type="button" class="ses-k">早就會了，不用背</button>'}<button type="button" class="btn ses-go">顯示答案</button>`;
    $('.ses-go', act).addEventListener('click', flip); $('.ses-k', act)?.addEventListener('click', known); $('.ses-go', act).focus({ preventScroll: true });
  }
  function flip() {
    if (ses.stage !== 'front') return; const { c, box } = ses, t = Date.now(), act = $('.ses-act', box); ses.stage = 'back'; draw(true);
    act.innerHTML = ses.run ? `<div class="ses-g two"><button type="button" class="g1" data-g="1"><small>等一下再出現</small><b>不熟</b></button><button type="button" class="g3" data-g="3"><small>${SRS.wait(SRS.pass(rec(c), true, t, c.u, busy), t)}後再複習</small><b>記得</b></button></div>`
      : '<div class="ses-g">' + ['重來', '困難', '良好', '簡單'].map((n, i) => `<button type="button" class="g${i + 1}" data-g="${i + 1}"><small>${SRS.wait(SRS.answer(rec(c), i + 1, t, c.u), t)}</small><b>${n}</b></button>`).join('') + '</div>';
    $$('[data-g]', act).forEach(b => b.addEventListener('click', () => answer(+b.dataset.g))); $('.g3', act).focus({ preventScroll: true }); if (mem.a === '1') speak(c, 'w');
  }
  function toast(t) { if (!ses) return; $('.ses-msg', ses.box)?.remove(); const m = document.createElement('p'); m.className = 'ses-msg'; m.setAttribute('role', 'status'); m.textContent = t; ses.box.append(m); setTimeout(() => m.remove(), 4000) }
  const answer = g => ses.run ? tell(g > 1) : press(g);
  /* 按下之前先記住，才能回到上一張 */
  const note = d => ses.undo.push({ c: ses.c, r: rec(ses.c), d, day: mem.d[d] && [...mem.d[d]], t: conf(ses.c.k).t, left: new Map(ses.left), mix: ses.mix, n: ses.n, fresh: ses.fresh, seen: ses.seen, again: new Map(ses.again) });
  function press(g) {
    if (ses.stage !== 'back') return; const c = ses.c, t = Date.now(), d = SRS.dayOf(t), r = rec(c); note(d);
    if (!Object.keys(mem.c).length) navigator.storage?.persist?.().catch(() => { });      /* 第一張：請瀏覽器把紀錄留久一點 */
    const day = mem.d[d] ??= [0, 0, 0]; mem.c[c.u] = SRS.answer(r, g, t, c.u);
    if (!r) { day[0]++; conf(c.k).t = [d, took(c.k, d) + 1]; ses.left.set(c.k, left(c.k) - 1); ses.fresh++ } else if (r[0] === 2) { day[1]++; ses.seen++ } if (g === 1) { day[2]++; ses.again.set(c.u, (ses.again.get(c.u) || 0) + 1) }
    ses.n++; for (const k in mem.d) if (k < d - 60) delete mem.d[k]; save(); ask(); if (full) toast('進度存不下來：這台裝置給網站的空間滿了。');
  }
  function known() { const r = ses.run; r ? snap(today()) : note(today()); mem.c[ses.c.u] = [9, 0, 0, 250, 0, 0, 0]; save(); if (r) { r.q.shift(); keep(r) } ask() }
  function undo() {
    if (ses.run) return unsnap();
    const u = ses.undo.pop(); if (!u) return; if (u.r) mem.c[u.c.u] = u.r; else delete mem.c[u.c.u]; if (u.day) mem.d[u.d] = u.day; else delete mem.d[u.d]; conf(u.c.k).t = u.t;
    for (const k of ['left', 'mix', 'n', 'fresh', 'seen', 'again']) ses[k] = u[k]; save(); const p = piles(ses.s); ses.count = [fresh(p, left), p.L.length, p.R.length]; ask(u.c);
  }
  function end() {
    const { box, s, n, fresh, seen, again } = ses, p = piles(s), more = unseen(p), tom = due(p.d + 1, false, s), hard = [...again].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([u]) => all.find(c => c.u === u)); ses.stage = 'end'; ses.c = null; ses.count = [0, 0, 0];
    $('.ses-n', box).innerHTML = ''; $('.ses-p', box).style.setProperty('--f', 1); $('.ses-u', box).disabled = !ses.undo.length;
    $('.ses-card', box).innerHTML = `<div class="ses-end"><h2>${!s ? '今天背完了。' : more ? '這一輪背完了。' : s.startsWith(PH + '/') ? '這一節背完了。' : '這一組背完了。'}</h2><p>${n ? [fresh && `新的 ${fresh} 個`, seen && `複習 ${seen} 個`].filter(Boolean).join('、') + (fresh || seen ? '，' : '') + `一共翻了 ${n} 次卡片。` : '現在沒有要背的。'}${tom ? `明天有 ${tom} 個要複習。` : ''}</p>${hard.length ? `<h3>剛才按過重來的</h3><ul>${hard.map(c => `<li><b class="en">${c.w}</b><span>${c.m}</span></li>`).join('')}</ul>` : ''}</div>`; $('.ses-card', box).scrollTop = 0;
    const act = $('.ses-act', box); act.innerHTML = `${more ? '<button type="button" class="btn ghost ses-more">再背 10 個新的</button>' : ''}<button type="button" class="btn ses-ok">先到這裡</button>`;
    $('.ses-ok', act).addEventListener('click', LAYER.close); $('.ses-more', act)?.addEventListener('click', () => { ses.left = extra(10, s); ask() }); $('.ses-ok', act).focus({ preventScroll: true });
  }
  /* 今天再多拿 k 個新的。範圍是全部時，由還有新卡的幾組平分（每天新的設成 0 的那幾組先不拿） */
  function extra(k, s = '') {
    const p = piles(s), d = p.d, give = new Map(); let on = [...p.N].filter(([, n]) => n.length); if (!s) { const x = on.filter(([id]) => conf(id).n > 0); if (x.length) on = x }
    for (; k > 0; k--) { const best = on.filter(([id, n]) => n.length > (give.get(id) || 0)).sort((a, b) => (give.get(a[0]) || 0) - (give.get(b[0]) || 0))[0]; if (!best) break; give.set(best[0], (give.get(best[0]) || 0) + 1) }
    for (const [id, v] of give) { const c = conf(id); c.x = [d, Math.max(took(id, d) - c.n, c.x[0] === d ? c.x[1] : 0) + v] } save(); return give;
  }
  /* ---------- 一次背全部 ----------
     選好範圍，每一張都背到，不管每天幾個、也不管時間到了沒。按「不熟」的隔幾張再出現，記得了才算過。結果也算進進度，規則在 SRS.pass。
     還沒背完的存在 localStorage 的 cloze-r，離開再回來可以接著背：{ s 範圍, t 範圍的名稱, n 一共幾張, q 剩下的代號（第一個就是現在這張）, bad 按過不熟的 }。
     只背一個字根的那幾張時多一個 once：不存，才不會把上次還沒背完的蓋掉 */
  const RUN = KEY + '-r', GAP = 8, card = u => all.find(c => c.u === u), busy = d => due(d, true);
  const keep = r => { if (r?.once) return; try { if (r) localStorage.setItem(RUN, JSON.stringify(r)); else localStorage.removeItem(RUN) } catch (e) { full = true } };
  /* 上次沒背完的。牌組可能刪掉了、單字可能改過，找不到的就跳過 */
  function rest() {
    let r; try { r = JSON.parse(localStorage.getItem(RUN)) } catch (e) { } if (!r) return null; const has = new Map(all.map(c => [c.u, c])), q = r.q.filter(u => has.has(u) && rec(has.get(u))?.[0] !== 9);
    return q.length ? { ...r, n: r.n - r.q.length + q.length, q, bad: r.bad.filter(u => has.has(u)) } : null;
  }
  /* 範圍裡的卡。f：x 還沒背的、b 背過的、w 不熟的（忘過、按過困難、正在學的）。按過「早就會了」的都不算；ph/past 是考過的片語 */
  const WHICH = [['', '全部'], ['x', '還沒背的'], ['b', '背過的'], ['w', '不熟的']];
  const within = (s = '') => { const [k, g] = s.split('/'); return all.filter(c => (!k || c.k === k || (k === 'own' && c.own)) && (!g || (g === 'past' ? c.past : c.n === g))) };
  const pool = (s, f = '') => within(s).filter(c => { const r = rec(c); return r?.[0] !== 9 && (f === 'x' ? !r : f === 'b' ? !!r : f === 'w' ? !!r && (r[6] > 0 || r[0] !== 2 || r[3] < 250) : true) });
  /* 範圍的選單：全部牌組 → 每一組 → 裡面的小組 */
  const ranges = () => [...(decks.length > 1 ? [['', '全部牌組', 0]] : []), ...(own.size > 1 && !mem.gone ? [['own', '全部匯入的單字', 0]] : []), ...decks.flatMap(D => [[D.id, D.name, 0], ...(D === BASE ? [['ph/past', '考過的片語', 1]] : []), ...(D.groups.length > 1 ? D.groups.map(g => [`${D.id}/${g.n}`, D === BASE ? `第 ${g.n} 節　${g.name}` : g.name || '沒有名稱', 1]) : [])])];
  /* how：從「照字根排列」進來的，先幫他選好照字根，只用這一次，不改掉平常選的順序 */
  function choose(s, how) {
    if (ses || !decks.length) return; load(); let o = how || mem.o; const R = rest(), b = LAYER.sheet('一次背全部'), L = ranges(), seg = (id, name, items) => `<div class="al-r"><span id="al-${id}">${name}</span><div class="seg" role="group" aria-labelledby="al-${id}" data-al="${id}">${items.map(([v, t]) => `<button type="button" data-w="${v}">${t}</button>`).join('')}</div></div>`; let f = '';
    $('.sh-in', b).innerHTML = (R ? `<div class="al-last"><p><b>上次還沒背完</b><span>${esc(R.t)}。背過 ${R.n - R.q.length} 張，還有 ${R.q.length} 張。</span></p><button type="button" class="btn">接著背</button></div>` : '')
      + `<div class="al-r"><label for="al-s">範圍</label><select id="al-s">${L.map(([v, t, sub]) => `<option value="${v}">${sub ? '　' : ''}${esc(t)}（${pool(v).length} 張）</option>`).join('')}</select></div>${seg('f', '要背哪些', WHICH)}${seg('o', '順序', [['r', '打散'], ['o', '照順序'], ['g', '照字根']])}
<p class="im-p">範圍裡的每一張都會背到，不受每天幾個的限制。按「不熟」的，隔幾張會再出現，到記得為止。</p><p class="im-p">結果會算進進度：記得的過幾天再複習，不熟的這幾天就會再看到。背到一半可以離開，下次接著背。</p>`;
    $('.ses-act', b).innerHTML = `<p class="im-err al-no" role="alert"></p><button type="button" class="btn${R ? ' ghost' : ''}"></button>`; const sel = $('select', b), go = $('.ses-act .btn', b); sel.value = L.some(x => x[0] === s) ? s : L[0][0];
    const some = () => !!own.size && !sel.value.startsWith(PH), now = () => o === 'g' && !some() ? 'o' : o;      /* 片語沒有字根，照順序 */
    const show = () => { const n = pool(sel.value, f).length; $('.al-no', b).textContent = ''; $('[data-w=g]', b).disabled = !some(); go.disabled = !n; go.textContent = n ? `${R ? '重新開始' : '開始'}，一共 ${n} 張` : '沒有這種卡片'; $$('.seg button', b).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.w === (x.parentNode.dataset.al === 'f' ? f : now())))) };
    sel.addEventListener('change', show); $$('.seg button', b).forEach(x => x.addEventListener('click', () => { if (x.parentNode.dataset.al === 'f') f = x.dataset.w; else { o = mem.o = x.dataset.w; save() } show() }));
    go.addEventListener('click', async () => {
      if (now() === 'g' && !ROOTS.on) { go.disabled = true; try { await ROOTS.load() } catch (e) { } if (!b.isConnected) return; go.disabled = false; if (!ROOTS.on) { $('.al-no', b).textContent = '讀不到字根資料。連上網路再試一次，或先選別的順序。'; return } }
      sweep(pool(sel.value, f), sel.value, L.find(x => x[0] === sel.value)[1] + (f ? '，' + WHICH.find(x => x[0] === f)[1] : ''), now());
    }); $('.al-last .btn', b)?.addEventListener('click', () => frame('一次背全部', { run: R }));
    LAYER.open(b); show(); $('.al-last .btn', b)?.focus({ preventScroll: true }) ?? $('.ses-x', b).focus({ preventScroll: true });
  }
  /* how：r 打散、o 照順序、g 照字根。片語沒有字根，放在最後 */
  function sweep(cards, s, t, how, once) {
    if (how === 'g' && ROOTS.on) cards = [...ROOTS.line(cards.filter(c => c.own), word, ROOTVIEW.order), ...cards.filter(c => !c.own)]; const q = cards.map(c => c.u); if (how === 'r') for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]] }
    const run = { s, t, n: q.length, q, bad: [] }; if (once) run.once = 1; keep(run); frame(once ? t : '一次背全部', { run });
  }
  const snap = d => { const { c, run, undo } = ses; undo.push({ c, r: rec(c), d, day: mem.d[d] && [...mem.d[d]], t: conf(c.k).t, q: [...run.q], bad: [...run.bad] }); if (undo.length > 50) undo.shift() };
  function unsnap() {
    const u = ses.undo.pop(); if (!u) return; if (u.r) mem.c[u.c.u] = u.r; else delete mem.c[u.c.u]; if (u.day) mem.d[u.d] = u.day; else delete mem.d[u.d]; conf(u.c.k).t = u.t; ses.run.q = u.q; ses.run.bad = u.bad; save(); keep(ses.run); ask(u.c);
  }
  function tell(ok) {
    if (ses.stage !== 'back') return; const { c, run } = ses, t = Date.now(), d = SRS.dayOf(t), r = rec(c); snap(d); if (!Object.keys(mem.c).length) navigator.storage?.persist?.().catch(() => { });
    const day = mem.d[d] ??= [0, 0, 0]; mem.c[c.u] = SRS.pass(r, ok, t, c.u, busy); if (!r) { day[0]++; conf(c.k).t = [d, took(c.k, d) + 1] } else if (r[0] === 2) day[1]++;
    run.q.shift(); if (!ok) { day[2]++; if (!run.bad.includes(c.u)) run.bad.push(c.u); run.q.splice(GAP, 0, c.u) } save(); keep(run); ask(); if (full) toast('進度存不下來：這台裝置給網站的空間滿了。');
  }
  function finish() {
    const { box, run } = ses, bad = run.bad.map(card).filter(Boolean), tom = due(today() + 1); ses.stage = 'end'; ses.c = null; if (!run.once) keep(null); top();
    $('.ses-card', box).innerHTML = `<div class="ses-end"><h2>${run.once ? '這一組背完了。' : '全部背完了。'}</h2><p>一共 ${run.n} 張，${bad.length ? `不熟的 ${bad.length} 張。` : '每一張都記得。'}${tom ? `明天有 ${tom} 個要複習。` : ''}</p>${bad.length ? `<h3>這一輪不熟的</h3><ul>${bad.slice(0, 60).map(c => `<li><b class="en">${c.w}</b><span>${c.m}</span></li>`).join('')}</ul>${bad.length > 60 ? '<p>先列前 60 張。</p>' : ''}` : ''}</div>`; $('.ses-card', box).scrollTop = 0;
    const act = $('.ses-act', box); act.innerHTML = `${bad.length ? `<button type="button" class="btn ghost ses-more">再背一次不熟的 ${bad.length} 張</button>` : ''}<button type="button" class="btn ses-ok">${run.once ? '回到字根排列' : '先到這裡'}</button>`;
    $('.ses-ok', act).addEventListener('click', run.once ? () => ROOTVIEW.back() : LAYER.close); $('.ses-more', act)?.addEventListener('click', () => sweep(bad, run.s, run.t.replace(/，這一輪不熟的$/, '') + '，這一輪不熟的', 'r', run.once)); $('.ses-ok', act).focus({ preventScroll: true });
  }

  addEventListener('keydown', e => {
    if (!ses || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(), at = document.activeElement, go = k === ' ' || k === 'enter';
    if (k === 'u' || k === 'z') undo();
    else if (k === 'r' && ses.c && (ses.stage === 'back' || mem.f === 'en')) speak(ses.c, 'w');
    else if (ses.stage === 'back' && /^[1-4]$/.test(k)) answer(+k);
    else if (go && !at?.closest?.('.ses button')) { e.preventDefault(); if (ses.stage === 'front') flip(); else if (ses.stage === 'back') answer(3) }      /* 焦點在按鈕上時，交給那顆按鈕 */
  }, true);

  /* ---------- 各節的進度、導覽列上的數字 ---------- */
  function tally() {
    for (const { n } of BASE.groups) { const a = of(n), k = a.filter(been).length; $$(`.pg[data-p="${n}"]`).forEach(x => { if (x.classList.contains('lv')) x.style.setProperty('--f', (k / a.length).toFixed(3)); else x.textContent = `${k}/${a.length}`; x.setAttribute('aria-label', `背過 ${k} 個，共 ${a.length} 個`) }) }
    const p = piles(), begun = Object.keys(mem.c).length > 0 || own.size > 0, sum = fresh(p) + p.L.length + p.R.length;
    $$('.pg[data-p="now"]').forEach(x => x.textContent = begun && sum ? `今天 ${sum} 個` : ''); $$('.pg[data-p="bar"]').forEach(x => { x.textContent = begun && sum ? sum : ''; x.setAttribute('aria-label', begun && sum ? `今天還有 ${sum} 個` : '') });
  }
  /* 各節開頭用的：背過幾個、一共幾個。P 是全部 */
  const part = id => { const a = id === 'P' ? all : of(id); return a.length || id === 'P' ? [a.filter(been).length, a.length] : null };
  const when = c => { const r = rec(c); if (!r) return ''; if (r[0] === 9) return '早就會了'; if (r[0] !== 2) return '學習中'; const k = r[1] - today(); return k <= 0 ? '今天複習' : k === 1 ? '明天複習' : k + ' 天後複習' };
  function list(id) { const b = $(`#s${id} .ph-bar [data-deck]`); if (b) b.textContent = mem.gone ? '放回單字卡，背這一節' : '背這一節'; of(id).forEach(c => { const t = mem.gone ? '' : when(c); let p = $('.ph-k', c.el); if (!t) return p?.remove(); if (!p) { p = document.createElement('p'); p.className = 'ph-k'; c.el.append(p) } p.textContent = t; p.dataset.k = kind(c) }) }

  /* ---------- 「單字卡」那一頁：一組一列，打開來是這一組的份量和小組 ---------- */
  let unfolded = '';
  function row(D) {
    const li = document.createElement('li'); li.className = 'dk'; li.dataset.k = D.id;
    li.innerHTML = `<button type="button" class="dk-h" aria-expanded="false"><span class="dk-t"><b>${esc(D.name)}</b><small></small><span class="vh"></span></span><span class="dk-n num" aria-hidden="true"><i class="n"></i><i class="l"></i><i class="r"></i></span></button>
<div class="dk-b" hidden><div class="dk-two"><button type="button" class="btn dk-go" data-deck="${D.id}"></button><button type="button" class="btn ghost" data-all="${D.id}">一次背全部</button></div><div class="dk-act"></div><div class="cd-set"><div class="cd-row"><span id="n-${D.id}">每天新的</span><div class="step" role="group" aria-labelledby="n-${D.id}"><button type="button" data-step="-5" aria-label="少 5 個"></button><output></output><button type="button" data-step="5" aria-label="多 5 個"></button></div></div><p class="cd-plan"></p></div>
${D.groups.length > 1 ? `<ol class="cd-decks">${D.groups.map(g => `<li data-n="${g.n}"><button type="button" data-deck="${D.id}/${g.n}"><span class="t">${esc(g.name) || '沒有名稱'}</span><span class="c"></span></button></li>`).join('')}</ol>` : ''}</div>`;
    act(li); return li;
  }
  /* 每一組最上面的小按鈕；改名和刪除就在原地問 */
  function act(li, mode = '') {
    const box = $('.dk-act', li), D = own.get(li.dataset.k);      /* 學測片語沒有 D */
    box.innerHTML = mode === 'name' ? `<label for="dk-name">這一組的名稱</label><input id="dk-name" type="text" maxlength="60" autocomplete="off" enterkeyhint="done"><button type="button" class="on" data-do="named">儲存</button><button type="button" data-do="keep">取消</button>`
      : mode === 'drop' ? `<p>${D ? `這 ${D.c.length} 個單字和它們的進度都會刪掉。` : '每天要背的就不會再有片語。進度會留著，之後想背可以再放回來。'}</p><button type="button" class="bad" data-do="dropped">確定刪除</button><button type="button" data-do="keep">先不要</button>`
      : `${D ? '<button type="button" data-do="browse">看全部的卡</button><button type="button" data-do="roots">照字根排列</button><button type="button" data-do="name">改名</button>' : ''}<button type="button" class="del" data-do="drop">刪除</button>`;
    if (mode === 'name') { const i = $('input', box); i.value = D.name; i.focus(); i.select(); i.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); $('[data-do=named]', box).click() } }) } else if (mode) $('button', box).focus();
  }
  /* 今天到哪一天背得完，趕不上考試就建議怎麼調 */
  function plan(D, el, d) {
    const C = conf(D.id), q = C.n, first = quota(D.id, d), rest = D.cards.filter(c => !rec(c)), a = rest.filter(c => c.past).length, b = rest.length, last = SRS.EXAM - SRS.WEEK - 1, ph = D === BASE;      /* last：考前一週的前一天 */
    const more = decks.filter(X => X !== D && X.cards.some(c => !rec(c))).reduce((s, X) => s + conf(X.id).n, 0);      /* 其他組每天新的，加起來才是一天的份量 */
    const fin = k => k <= first ? d : d + Math.ceil((k - first) / q), by = k => fin(k) === d ? '今天就能背完' : date(fin(k)) + '背完'; el.innerHTML = '';
    if (!b) { el.textContent = `${D.cards.length} 個都背過了，接下來只要複習。`; return } if (!q) { el.textContent = '不學新的，每天只複習到期的。'; return }
    const goal = ph && mem.s === 'past' ? a : b; el.textContent = !ph ? `還有 ${b} 個，${by(b)}。` : (a ? `考過的還有 ${a} 個，${by(a)}` : '考過的都背過了') + (mem.s === 'all' && b > a ? `；全部還有 ${b} 個，${date(fin(b))}背完。` : '。'); if (more) el.append(`加上其他組，每天一共 ${q + more} 個新的。`);
    const tip = (t, k, set) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = k; x.addEventListener('click', () => { set(); save(); page(); tally() }); el.append(t, x) };
    if (d > last && d < SRS.EXAM) return tip('考前最後一週，時間留給複習比較划算。', '新的先停', () => { C.n = 0 });
    if (d <= last && fin(goal) > last) {
      const need = Math.ceil((goal - first) / Math.max(1, last - d) / 5) * 5;
      if (need + more <= 60) tip(`想在 ${date(last + 1)}（考前一週）以前背完，每天要 ${need} 個。`, `改成每天 ${need} 個`, () => { C.n = need });
      else if (!ph) el.append('照這個速度，考前背不完全部，會照順序先背前面的。'); else if (mem.s === 'all') tip('考前背不完全部，先把考過的背熟。', '只背考過的', () => { mem.s = 'past' });
    }
  }
  /* 每一組的數字。匯入完成的畫面上也有一塊 data-k，一起更新 */
  function panels() {
    const ul = $('.dks'), d = today(); let prev = $('.dk[data-k=ph]', ul);
    for (const D of decks) if (D !== BASE) { const sig = JSON.stringify([D.name, D.groups, own.get(D.id).up]); let li = $(`.dk[data-k="${D.id}"]`, ul); if (li?.dataset.sig !== sig) { const x = row(D); x.dataset.sig = sig; if (li) li.replaceWith(x); else prev.after(x); li = x } prev = li }      /* 照順序放：復原的那一組要回到原來的位置 */
    $$('.dk', ul).forEach(li => { const k = li.dataset.k; if (k === PH) { li.hidden = !!mem.gone; if (!$('.dk-act', li).childElementCount) act(li) } else if (!deckOf(k)) li.remove() }); $('.dk-top').hidden = ul.hidden = !decks.length;
    for (const D of decks) {
      const p = piles(D.id), v = [fresh(p), p.L.length, p.R.length], sum = v[0] + v[1] + v[2], C = conf(D.id);
      $$(`[data-k="${D.id}"]`).forEach(el => {
        const h = $('.dk-h', el), go = $('.dk-go', el);
        if (h) { $('small', h).textContent = `${D.cards.length} 個，每天新的 ${C.n} 個`; $$('.dk-n i', h).forEach((x, i) => { x.textContent = v[i]; x.classList.toggle('z', !v[i]) }); h.setAttribute('aria-expanded', String(unfolded === D.id)); $('.vh', h).textContent = `。今天新的 ${v[0]} 個，學習中 ${v[1]} 個，複習 ${v[2]} 個`; $('.dk-b', el).hidden = unfolded !== D.id }
        if (go) { go.hidden = !sum && !unseen(p); go.classList.toggle('ghost', !sum); go.textContent = sum ? '背這一組' : '再背 10 個新的'; go.dataset.more = sum ? '' : 1 }
        $('.step output', el).textContent = C.n; $('[data-step="-5"]', el).disabled = C.n <= 0; $('[data-step="5"]', el).disabled = C.n >= 100; plan(D, $('.cd-plan', el), d);
        $$('.cd-decks>li', el).forEach(li => { const a = D.cards.filter(c => c.n === li.dataset.n), b = a.filter(been).length, r = a.filter(c => isDue(c, d)).length; $('.c', li).innerHTML = `${r ? `<em>${r} 個到期</em>` : ''}<span class="num">${b}/${a.length}</span>`; li.style.setProperty('--f', (b / Math.max(1, a.length)).toFixed(3)) });
      });
    }
  }
  function page() {
    const P = $('#sP'), p = piles(), n = fresh(p), sum = n + p.L.length + p.R.length, log = mem.d[p.d], begun = Object.keys(mem.c).length > 0, go = $('.cd-go', P), tom = due(p.d + 1);
    $$('.cd-now dd', P).forEach((x, i) => x.textContent = [n, p.L.length, p.R.length][i]);
    go.hidden = !sum && !unseen(p); go.classList.toggle('ghost', !sum); go.textContent = sum ? (log ? '繼續背' : '開始背') : '再背 10 個新的'; go.dataset.more = sum ? '' : 1;
    const R = rest(); $('.cd-all', P).hidden = !decks.length; $('.cd-w', P).hidden = !own.size; $('.cd-all', P).textContent = '一次背全部' + (R ? `，還有 ${R.q.length} 張` : '');
    $('.cd-say', P).textContent = full ? '進度存不下來：這台裝置給網站的空間滿了。先到下面存一份備份檔。' : !decks.length ? '還沒有牌組。匯入自己的單字，或把學測片語放回來。' : !begun ? '看到正面，先自己想答案，再翻面對。' : !sum ? `今天背完了。${tom ? `明天有 ${tom} 個要複習。` : ''}` : log ? `今天學了 ${log[0]} 個新的，複習了 ${log[1]} 個。` : '';
    $('.cd-ios', P).hidden = !(/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) || navigator.standalone || matchMedia('(display-mode:standalone)').matches;
    $('.dk-lost', P).hidden = !lost; $('.dk-re', P).hidden = !mem.gone; const z = $('.dk-bin', P); z.hidden = !bin; z.innerHTML = bin ? `<span>刪掉了「${esc(bin.D.name)}」。</span><button type="button" data-do="undrop">復原</button>` : ''; panels(); $$('.seg[data-set]', P).forEach(g => $$('button', g).forEach(b => b.setAttribute('aria-pressed', String(mem[g.dataset.set] === b.dataset.v))));
    const k = { k: 0, r: 0, l: 0, x: 0 }; all.forEach(c => k[kind(c)]++); const bar = $('.cd-bar', P); for (const i in k) { const b = $('i.' + i, bar); if (b) { b.style.flexGrow = k[i]; b.hidden = !k[i] } $(`.cd-key .${i} b`, P).textContent = k[i] } bar.style.setProperty('--x', k.x); bar.setAttribute('aria-label', `記牢了 ${k.k} 個，複習中 ${k.r} 個，學習中 ${k.l} 個，還沒背 ${k.x} 個`);
    const w = [...Array(7)].map((_, i) => i ? due(p.d + i, true) : p.L.length + p.R.length), top = Math.max(...w); $('.cd-week', P).hidden = !top;
    $('.cd-week ol', P).innerHTML = w.map((v, i) => `<li style="--h:${(v / (top || 1)).toFixed(3)}"><b class="num">${v}</b><i></i><span>${i === 0 ? '今天' : i === 1 ? '明天' : '週' + '日一二三四五六'[(p.d + i + 4) % 7]}</span></li>`).join('');
    const hard = all.filter(c => rec(c)?.[6] >= 2 && rec(c)[0] !== 9).sort((a, b) => rec(b)[6] - rec(a)[6]).slice(0, 8); $('.cd-hard', P).hidden = !hard.length;
    $('.cd-hard ul', P).innerHTML = hard.map(c => { const h = `<b class="en">${c.w}</b><span>${c.m}</span><small>忘了 ${rec(c)[6]} 次</small>`; return `<li>${c.own ? `<button type="button" data-look="${c.u}">${h}</button>` : `<a href="#s${c.n}" data-go="${c.n}">${h}</a>`}</li>` }).join('');
    const off = all.filter(c => rec(c)?.[0] === 9); $('.cd-off', P).hidden = !off.length; $('.cd-off ul', P).innerHTML = off.map(c => `<li><b class="en">${c.w}</b><button type="button" data-back="${c.u}">放回去背</button></li>`).join('');
    clear(begun);
  }
  function clear(begun) {
    const c = $('.cd-clr'); c.innerHTML = ''; if (!begun) return; const btn = (t, f, k = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.className = k; b.addEventListener('click', f); c.append(b) };
    btn('清除單字卡的進度', () => { c.innerHTML = '<span>清除後，每一張都會變回還沒背。匯入的單字會留著。</span>'; btn('確定清除', () => { mem.c = {}; mem.d = {}; mem.x = mem.t = [0, 0]; for (const k in mem.g) mem.g[k].x = mem.g[k].t = [0, 0]; save(); keep(null); refresh() }, 'bad'); btn('先不要', page) });
  }

  /* ---------- 按鈕 ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (b && !ses) {
      const d = b.dataset, li = b.closest('.dk'), k = b.closest('[data-k]')?.dataset.k, late = (b.matches('.cd-go') || d.deck || 'all' in d) && (CLOUD.ready() || sorted());
      if (late) { if (b.ariaBusy !== 'true') { b.ariaBusy = 'true'; late.then(() => { b.ariaBusy = null; if (b.isConnected && b.offsetParent && !LAYER.on) b.click() }) } return }      /* 剛打開，別台裝置的進度還沒拿到：等一下再開始 */
      if (b.matches('.cd-go')) { if (d.more) extra(10); start() }
      else if (d.do === 'undrop') undrop(); else if (d.do === 'rejoin') rejoin(); else if ('all' in d) choose(d.all);
      else if (b.matches('.dk-h')) { unfolded = unfolded === k ? '' : k; act(li); panels() }
      else if (d.deck) { if (mem.gone && d.deck.startsWith(PH)) rejoin(); if (d.more) extra(10, d.deck); start(d.deck) }
      else if (d.step) { const C = conf(k); C.n = Math.min(100, Math.max(0, C.n + +d.step)); save(); if (cur === 'P') page(); tally() }
      else if (d.v && b.closest('[data-set]')) { const k = b.closest('[data-set]').dataset.set; mem[k] = d.v; save(); if (k === 'w') { rebuild(); sorted() } page(); tally() }
      else if (d.back) { delete mem.c[d.back]; save(); refresh() }
      else if (d.look) IMPORT.browse(d.look.split('.')[0], all.find(c => c.u === d.look)?.own[0]);
      else if (li && d.do === 'browse') IMPORT.browse(k); else if (d.do === 'roots') ROOTVIEW.open(li ? k : '');
      else if (li && /^(name|drop|keep)$/.test(d.do)) { act(li, d.do === 'keep' ? '' : d.do); if (d.do === 'keep') $('.dk-act [data-do=drop]', li).focus() }
      else if (li && d.do === 'named') { const D = own.get(k), v = $('input', li).value.trim(); if (v && v !== D.name) put({ ...D, name: v }).catch(() => { $('label', li).textContent = '存不下來，再試一次。' }); else act(li) }
      else if (li && d.do === 'dropped') drop(k).catch(() => { $('.dk-act p', li).textContent = '刪不掉，重新整理之後再試一次。' });
      else if ('see' in d) { const s = b.closest('section'); s.dataset.see = d.see; $$('[data-see]', b.parentNode).forEach(x => x.setAttribute('aria-pressed', String(x === b))); $$('.ph>.peek', s).forEach(x => x.classList.remove('peek')); const t = $('.ph-tip span', s); if (t) t.hidden = !d.see }
    }
    const it = e.target.closest('.ph>li'); if (it && it.closest('section').dataset.see) it.classList.toggle('peek');      /* 遮住的時候，按一下那一條就露出來 */
  });

  /* ---------- 匯入的單字：存起來、刪掉、打開那一組（給 98-import.js、99-backup.js 用） ---------- */
  async function put(D) { D = { ...D, up: Date.now() }; await STORE.put(D); own.set(D.id, D); conf(D.id); seen = ++mem.v; save(); rebuild(); refresh() }
  /* bin：剛刪掉的那一組（內容、進度、每天幾個），換頁之前都能復原。學測片語只是收起來 */
  let bin = null; const changed = () => { seen = ++mem.v; save(); rebuild(); refresh() };
  async function drop(k) {
    if (k === PH) { mem.gone = 1; bin = null }
    else { const c = Object.fromEntries(Object.entries(mem.c).filter(([u]) => u.startsWith(k + '.'))); await STORE.del(k); bin = { D: own.get(k), c, g: mem.g[k] }; own.delete(k); for (const u in c) delete mem.c[u]; delete mem.g[k]; mem.z = { ...mem.z, [k]: 1 } }
    if (unfolded === k) unfolded = ''; changed(); const b = $(k === PH ? '.dk-re' : '.dk-bin button'), r = b.getBoundingClientRect(); b.focus({ preventScroll: true }); if (r.top < 90 || r.bottom > innerHeight - 20) scrollTo(0, scrollY + r.top - innerHeight / 2);      /* 復原的按鈕要看得到 */
  }
  async function undrop() { const { D, c, g } = bin; try { await STORE.put(D) } catch (e) { $('.dk-bin span').textContent = '沒有復原，再按一次試試。'; return } bin = null; own.set(D.id, D); Object.assign(mem.c, c); if (g) mem.g[D.id] = g; if (mem.z) delete mem.z[D.id]; unfolded = D.id; changed(); $(`.dk[data-k="${D.id}"] .dk-h`).focus({ preventScroll: true }) }
  function rejoin() { mem.gone = 0; changed(); if (cur === 'P') $('.dk[data-k=ph] .dk-h').focus({ preventScroll: true }) }
  /* 改了單字的拼法：代號會變，進度跟著搬過去。to 是空的就是刪掉這張卡 */
  function move(from, to) { if (to && mem.c[from]) mem.c[to] = mem.c[from]; delete mem.c[from]; save() }
  function unfold(k, jump = true) { unfolded = k; page(); const li = $(`.dk[data-k="${k}"]`); if (!li || !jump) return; scrollTo(0, scrollY + li.getBoundingClientRect().top - 90); $('.dk-h', li).focus({ preventScroll: true }) }

  /* ---------- 同步用的（99-cloud.js） ---------- */
  const give = () => { const o = {}; for (const k in blank()) o[k] = mem[k]; return o };
  /* 換成合好的：C 進度、R 還沒背完的、L 全部的牌組。正在背的時候也會來：手上這張沒有變就不動它 */
  async function take(C, R, L) {
    const old = new Map(own), c = ses?.c, r = c && JSON.stringify(rec(c)), { gone, w } = mem; Object.assign(mem, C); own.clear(); L.forEach(D => own.set(D.id, D)); const put = L.filter(D => old.get(D.id) !== D), del = [...old.keys()].filter(k => !own.has(k));
    if (put.length || del.length || mem.gone !== gone || mem.w !== w) { seen = ++mem.v; rebuild(); sorted() } if (mem.z) for (const k in mem.z) if (own.has(k)) delete mem.z[k]; if (!ses?.run || ses.run.once) keep(R); save();
    if (!ses) refresh(); else if (ses.stage !== 'end') { const q = ses.run; if (q) { const n = q.q.length; q.q = q.q.filter(card); q.n -= n - q.q.length } const now = card(c.u); if (!now || JSON.stringify(rec(now)) !== r) ask(); else { ses.c = now; if (!q) { const p = piles(ses.s); ses.count = [fresh(p, left), p.L.length, p.R.length] } top() } }
    if (!lost) { for (const D of put) await STORE.put(D); for (const k of del) await STORE.del(k) }      /* 讀不到 IndexedDB 的時候只放在記憶體裡，不去動它 */
  }
  /* 先讀最新的：可能在另一個分頁背過、匯入過 */
  const latest = async () => { load(); await loaded; if (lost || mem.v !== seen) await (loaded = fetchOwn()) };

  /* ---------- 給 app.js 用的 ---------- */
  let cur = ''; const show = id => { if (id !== 'P') bin = null; cur = id; if (id === 'P') page(); else list(id) };
  const refresh = () => { tally(); if (!cur) return; show(cur); if (part(cur)) COVER.opener(cur) };
  const again = () => { if (ses) return; load(); if (mem.v !== seen) fetchOwn(); else refresh() };      /* 可能在另一個分頁背過、匯入過，先讀最新的 */
  document.addEventListener('visibilitychange', () => { if (!document.hidden) again() }); addEventListener('storage', e => { if (e.key === MINE) again() });
  rebuild(); tally(); loaded = fetchOwn(); loaded.then(sorted);
  return { show, part, start, choose, sweep, within, put, drop, move, unfold, when, kind, rec, mem, blank, save, give, take, latest, get run() { try { return ses?.run && !ses.run.once ? ses.run : JSON.parse(localStorage.getItem(RUN)) } catch (e) { return null } }, get studying() { return !!ses }, get been() { return all.filter(been).length }, total: phrases.length, past: phrases.filter(c => c.past).length, get daily() { return mem.gone ? 0 : mem.n }, get phrases() { return !mem.gone }, get own() { return [...own.values()].sort((a, b) => a.at - b.at) }, raw: k => own.get(k), card: u => all.find(c => c.u === u) };
})();
/* 匯入單字的畫面，和「看全部的卡」（查、改、加、刪）。
   讀檔在 06-read.js、07-files.js，存檔在 08-store.js，進度在 97-cards.js，蓋住整個畫面的那一層在 09-layer.js。 */
const IMPORT = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], esc = s => String(s).replace(/[&<>"]/g, x => `&#${x.charCodeAt()};`), lit = s => esc(s).replace(/==(.+?)==/g, '<mark>$1</mark>'), bare = s => s.replace(/==/g, '');
  const ROLES = [['w', '英文'], ['p', '音標、詞性'], ['m', '中文'], ['e', '例句'], ['t', '例句翻譯'], ['x', '備註'], ['', '不要']];
  const day = () => { const d = new Date(); return `${d.getMonth() + 1} 月 ${d.getDate()} 日` };

  /* ---------- 計算：不碰畫面 ---------- */
  /* 卡片的代號：同一組裡同一個字永遠是同一個代號，重新匯入才接得上原來的進度。大小寫不同算兩個字（polish、Polish） */
  const code = (k, w) => k + '.' + (SRS.hash(w) * 1048576 + (SRS.hash(w, 7) >>> 12)).toString(36);
  /* 同一次匯入裡重複的字合成一張：意思不一樣就接在後面 */
  function unique(cards) {
    const by = new Map(), han = s => s.match(/[\u3400-\u9fff]{2,}/g) || [s], within = (a, b) => b.includes(a) || han(a).every(x => b.includes(x));
    for (const c of cards) {
      const o = by.get(c.w); if (!o) { by.set(c.w, { ...c }); continue }
      if (c.m && !within(c.m, o.m)) o.m = !o.m || within(o.m, c.m) ? c.m : o.m + '；' + c.m; if (c.p && !o.p) o.p = c.p; if (c.e && !o.e) { o.e = c.e; o.t = c.t } if (c.x && !o.x.includes(c.x)) o.x = [o.x, c.x].filter(Boolean).join('\n');
    }
    return [...by.values()];
  }
  /* 放進一組：已經有的字換成新的內容，進度和小組都不動 */
  function merge(D, cards) {
    D = { ...D, g: [...D.g], c: D.c.map(c => [...c]) }; const at = new Map(D.c.map((c, i) => [c[0], i])); let add = 0, old = 0;
    for (const c of cards) {
      const u = code(D.id, c.w), i = at.get(u); if (i !== undefined) { const o = D.c[i]; D.c[i] = [u, o[1], c.w, c.p || o[3], c.m || o[4], c.e || o[5], c.e ? c.t : c.t || o[6], c.x || o[7]]; old++; continue }
      let n = D.g.indexOf(c.g); if (n < 0) n = D.g.push(c.g) - 1; at.set(u, D.c.length); D.c.push([u, n, c.w, c.p, c.m, c.e, c.t, c.x]); add++;
    }
    return { D, add, old };
  }

  /* ---------- 匯入：貼上或選檔案 → 看讀到什麼 → 選放進哪一組 ---------- */
  const blank = () => ({ text: '', files: [], maps: new Map(), to: null, name: null }); let st = blank(), box, got, timer;      /* st 是草稿：不小心關掉，再打開還在 */
  const sheets = () => [...(st.text.trim() ? READ.texts(st.text).map(S => ({ ...S, from: '' })) : []), ...st.files.flatMap(f => (f.sheets || []).map(S => ({ ...S, from: f.title })))];
  const sig = S => [S.kind || '', S.cols.join('|'), S.rows[0]?.f.length || 0].join('¦');      /* 欄位一樣的檔案，改一次就一起改 */
  function gather() {
    const L = sheets(), cards = [], bad = []; let img = 0, snd = 0;
    for (const S of L) { const r = READ.build(S, st.maps.get(sig(S)) || READ.guess(S)); r.cards.forEach(c => { c.g = c.g || S.from || day(); cards.push(c) }); bad.push(...r.bad); img += S.lost.img; snd += S.lost.snd }
    const one = unique(cards), first = L[0], name = !L.length ? '' : L.every(S => S.name === first.name) && first.name ? first.name : '我的單字';
    return { L, cards: one, twice: cards.length - one.length, bad, img, snd, name: name.slice(0, 60) };
  }
  function open() {
    box = LAYER.sheet('匯入單字');
    $('.sh-in', box).innerHTML = `<label class="im-l" for="im-t">貼上單字，一行一個</label>
<textarea id="im-t" rows="6" placeholder="abandon 拋棄&#10;get rid of 擺脫&#10;ability n. 能力" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false"></textarea>
<p class="im-p">英文和中文中間空一格就好。從 Quizlet、Excel、Google 試算表複製過來的也可以直接貼。</p>
<label class="btn ghost im-f"><input type="file" multiple>選檔案</label>
<p class="im-p">可以一次選很多個：文字檔、CSV、Excel、Word 的表格、Anki 的 .apkg。</p>
<ul class="im-files"></ul><div class="im-see" role="status"></div><div class="im-map"></div><div class="im-to" hidden><h3></h3><select aria-label="放進哪一組"></select><label class="im-r im-n"><span>名稱</span><input type="text" aria-label="這一組的名稱" maxlength="60" autocomplete="off" enterkeyhint="done"></label><p class="im-p im-sum"></p></div>`;
    $('.ses-act', box).innerHTML = '<p class="im-err" role="alert"></p><button type="button" class="btn im-go" disabled>匯入</button>';
    const t = $('textarea', box), f = $('.im-f input', box), to = $('.im-to select', box), name = $('.im-n input', box); t.value = st.text;
    t.addEventListener('input', () => { st.text = t.value; clearTimeout(timer); timer = setTimeout(see, 260) });
    f.addEventListener('change', () => { take([...f.files]); f.value = '' });
    to.addEventListener('change', () => { st.to = to.value; sum() }); name.addEventListener('input', () => { st.name = name.value; sum() });
    /* 電腦上可以把檔案拖進來 */
    box.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); box.classList.add('drop') } }); box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) box.classList.remove('drop') });
    box.addEventListener('drop', e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); box.classList.remove('drop'); take([...e.dataTransfer.files]) });
    box.addEventListener('click', e => { const x = e.target.closest('[data-off]'); if (x) { st.files.splice(+x.dataset.off, 1); names(); see(); $('.im-f input', box).focus() } });
    $('.im-go', box).addEventListener('click', commit); LAYER.open(box, () => { clearTimeout(timer); box = null }); names(); see(); if (matchMedia('(hover:hover)').matches) t.focus(); else $('.ses-x', box).focus();
  }
  /* 讀選的檔案。照檔名排：Unit 2 排在 Unit 10 前面 */
  async function take(fs) {
    fs.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant-TW', { numeric: true })); const add = fs.map(f => ({ f, name: f.name.normalize('NFC'), title: READ.title(f.name), wait: true })); st.files.push(...add); names();
    for (const x of add) { try { x.sheets = await FILES.read(x.f, x.name); x.n = x.sheets.reduce((a, S) => a + READ.build(S, READ.guess(S)).cards.length, 0); if (!x.n) x.err = '裡面讀不出單字。' } catch (e) { x.err = READ.cjk(e.message) ? e.message : '讀不了這個檔案。' } x.wait = false; delete x.f; names() }
    see();
  }
  function names() { if (box) $('.im-files', box).innerHTML = st.files.map((x, i) => `<li${x.err ? ' class="no"' : ''}><span><b>${esc(x.name)}</b><small>${x.wait ? '讀取中…' : x.err ? esc(x.err) : `${x.n} 個`}</small></span><button type="button" class="im-x" data-off="${i}" aria-label="拿掉 ${esc(x.name)}"></button></li>`).join('') }
  /* 讀到什麼：幾個、前面幾張長什麼樣子、哪幾行沒讀到 */
  function see(keep) {
    if (!box) return; got = gather(); const { L, cards, bad, twice, img, snd } = got, some = L.length > 0, el = $('.im-see', box), ex = cards.slice(0, 5);
    el.innerHTML = !some ? '' : !cards.length ? '<h3>讀不出單字</h3><p class="im-p">一行放一個，英文和中文中間空一格。整份都是英文、沒有中文的話，先補上意思再貼。</p>'
      : `<h3>讀到 ${cards.length} 個</h3><p class="im-p">${[twice && `重複的 ${twice} 個已經合在一起。`, (img || snd) && `只匯入文字，${[img && '圖片', snd && '聲音'].filter(Boolean).join('和')}沒有放進來。`].filter(Boolean).join('')}</p><ul class="im-ex">${ex.map(c => `<li><p><b class="en">${esc(c.w)}</b>${c.p ? `<small>${esc(c.p)}</small>` : ''}</p><p>${esc(c.m).replace(/\n/g, '<br>')}</p>${c.e ? `<p class="en ex">${lit(c.e)}</p>` : ''}${c.t ? `<p class="tr">${esc(c.t)}</p>` : ''}${c.x ? `<p class="nt">${esc(c.x)}</p>` : ''}</li>`).join('')}</ul>${cards.length > 5 ? `<p class="im-p">先列前 5 個，匯入之後可以看全部。</p>` : ''}`
      + (bad.length ? `<details class="im-bad"><summary>有 ${bad.length} 行沒有讀進來</summary><ul>${bad.slice(0, 60).map(x => `<li>${esc(x.length > 80 ? x.slice(0, 80) + '…' : x)}</li>`).join('')}</ul>${bad.length > 60 ? '<p class="im-p">先列 60 行。</p>' : ''}</details>` : '');
    if (!keep) maps(); dest();
  }
  /* 欄位對錯了的話，自己選每一欄是什麼 */
  function maps() {
    const by = new Map(); got.L.forEach(S => { if (S.rows[0]?.f.length > 1 && !by.has(sig(S))) by.set(sig(S), S) }); const el = $('.im-map', box), open = $('details', el)?.open;
    el.innerHTML = by.size ? `<details${open ? ' open' : ''}><summary>欄位對錯了嗎？</summary>${[...by].map(([k, S], j) => {
      const map = st.maps.get(k) || READ.guess(S); return `<fieldset data-j="${j}">${by.size > 1 ? `<legend>${esc(S.kind || S.from || '貼上的')}</legend>` : ''}${map.map((r, i) => { const v = S.rows.map(x => READ.strip(x.f[i] || '').replace(/\n/g, ' ')).filter(Boolean).slice(0, 3).join('　'); return !v ? '' : `<label class="im-r"><span><b>${esc(S.cols[i] || `第 ${i + 1} 欄`)}</b><small>${esc(v.length > 46 ? v.slice(0, 46) + '…' : v)}</small></span><select data-i="${i}">${ROLES.map(([x, t]) => `<option value="${x}"${x === r ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` }).join('')}</fieldset>`;
    }).join('')}</details>` : '';
    $$('fieldset', el).forEach(f => { const [k, S] = [...by][+f.dataset.j]; $$('select', f).forEach(s => s.addEventListener('change', () => {
      const map = [...(st.maps.get(k) || READ.guess(S))], i = +s.dataset.i, r = s.value, was = map[i]; map[i] = r;
      if (r === 'w' || r === 'm') map.forEach((x, j) => { if (j !== i && x === r) { map[j] = was === 'w' || was === 'm' ? was : 'x'; $(`select[data-i="${j}"]`, f).value = map[j] } });      /* 英文、中文各只有一欄：選了新的，原來那一欄跟它對調 */
      st.maps.set(k, map); see(true);
    })) });
  }
  /* 放進哪一組：名字一樣的就預先選好，再匯入一次就是更新 */
  function dest() {
    const el = $('.im-to', box), own = CARDS.own; el.hidden = !got.cards.length; if (el.hidden) return sum();
    const pre = st.to ?? (own.find(D => D.name === got.name)?.id || ''), s = $('select', el); s.innerHTML = `<option value="">新的一組</option>${own.map(D => `<option value="${D.id}">${esc(D.name)}（${D.c.length} 個）</option>`).join('')}`; s.value = own.some(D => D.id === pre) ? pre : ''; s.hidden = !own.length; $('h3', el).textContent = own.length ? '放進哪一組' : '這一組叫什麼'; $('.im-n span', el).hidden = !own.length;
    const n = $('.im-n input', el); if (st.name === null) n.value = got.name; else n.value = st.name; sum();
  }
  function sum() {
    const go = $('.im-go', box), n = got.cards.length, k = $('.im-to select', box).value, D = CARDS.raw(k), line = $('.im-sum', box); $('.im-n', box).hidden = !!k; $('.im-err', box).textContent = ''; go.disabled = !n || st.files.some(f => f.wait); go.textContent = n ? `匯入 ${n} 個` : '匯入'; if (!n) return;
    if (D) { const r = merge(D, got.cards); line.textContent = r.old ? `其中 ${r.old} 個這一組已經有了，內容會換成新的，進度不變。` : '' } else { const g = new Set(got.cards.map(c => c.g)).size; line.textContent = g > 1 ? `會分成 ${g} 個小組，可以一組一組背。` : '' }
  }
  async function commit() {
    const go = $('.im-go', box), k = $('.im-to select', box).value, name = $('.im-n input', box).value.trim() || got.name || '我的單字'; if (go.disabled) return; go.disabled = true;
    const r = merge(CARDS.raw(k) || { id: Date.now().toString(36), name, at: Date.now(), g: [], c: [] }, got.cards);
    try { await CARDS.put(r.D) } catch (e) { go.disabled = false; $('.im-err', box).textContent = '存不下來。可能是無痕模式，或手機空間滿了。'; return }
    navigator.storage?.persist?.().catch(() => { }); st = blank(); if (box) done(r);
  }
  function done({ D, add, old }) {
    $('.sh-main', box).innerHTML = `<div class="ses-end im-end" tabindex="-1"><h2>匯入好了。</h2><p>${[add && `新增 ${add} 個`, old && `更新 ${old} 個`].filter(Boolean).join('、')}，放在「${esc(D.name)}」。每天會和片語一起出現。</p>${CLOUD.on ? '' : `<p>這些單字只存在這台裝置。${CLOUD.has ? '登入之後會存到雲端，換手機也在。' : ''}${$('.cd-ios')?.hidden === false ? 'iPhone 的 Safari 會把一陣子沒開的網站資料清掉，' + (CLOUD.has ? '不登入的話，' : '') + '先把這一頁加到主畫面。' : ''}</p>`}<div class="cd-set" data-k="${D.id}"><div class="cd-row"><span id="im-n">這一組每天新的</span><div class="step" role="group" aria-labelledby="im-n"><button type="button" data-step="-5" aria-label="少 5 個"></button><output></output><button type="button" data-step="5" aria-label="多 5 個"></button></div></div><p class="cd-plan"></p></div></div>`; $('.sh-main', box).scrollTop = 0;
    const act = $('.ses-act', box); act.innerHTML = '<button type="button" class="btn ghost im-back">回到單字卡</button><button type="button" class="btn im-study">開始背這一組</button>'; CARDS.unfold(D.id, false);
    $('.im-study', act).addEventListener('click', () => CARDS.start(D.id)); $('.im-back', act).addEventListener('click', () => { LAYER.close(); CARDS.unfold(D.id) }); $('.im-end', box).focus({ preventScroll: true });
  }

  /* ---------- 看全部的卡：查、改、加、刪 ---------- */
  const FIELDS = [['w', '英文', 2], ['p', '音標、詞性', 3], ['m', '中文', 4], ['e', '例句', 5], ['t', '例句翻譯', 6], ['x', '備註', 7]];
  function browse(k, q = '') {
    if (!CARDS.raw(k)) return; const b = LAYER.sheet(CARDS.raw(k).name, '看全部的卡'), main = $('.sh-in', b); let room = 100, edit = null;
    main.innerHTML = '<div class="br-top"><input type="search" aria-label="在這一組裡找" placeholder="找英文或中文" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="search"><button type="button" class="btn ghost br-add">加一個</button><select aria-label="只看一個小組"></select></div><p class="im-p br-n" role="status"></p><div class="br-new"></div><ul class="br-l"></ul><button type="button" class="btn ghost br-more">再看 100 個</button>'; $('.ses-act', b).remove();
    const find = $('input', main), pick = $('select', main), ul = $('.br-l', main), slot = $('.br-new', main), info = $('.br-n', main); find.value = q;
    const low = s => s.toLowerCase(), hits = () => { const v = low(find.value.trim()), g = pick.value; return CARDS.raw(k).c.filter(x => (g === '' || x[1] === +g) && (!v || low(bare(x.slice(2).join('\n'))).includes(v))) };
    function groups() { const D = CARDS.raw(k), n = D.g.map((_, i) => D.c.filter(c => c[1] === i).length), was = pick.value; pick.innerHTML = '<option value="">全部小組</option>' + D.g.map((g, i) => n[i] ? `<option value="${i}">${esc(g || '沒有名稱')}（${n[i]} 個）</option>` : '').join(''); pick.value = n[+was] && was !== '' ? was : ''; pick.hidden = n.filter(Boolean).length < 2 }
    const line = c => { const card = CARDS.card(c[0]), t = card && CARDS.when(card); return `<li data-u="${c[0]}"><button type="button" class="br-r"><b class="en">${esc(c[2])}</b><span>${esc(c[4].split('\n')[0] || bare(c[5]))}</span>${t ? `<small class="ph-k" data-k="${CARDS.kind(card)}">${t}</small>` : ''}</button></li>` };
    function draw() { const h = hits(), all = CARDS.raw(k).c.length; edit = null; slot.innerHTML = ''; ul.innerHTML = h.slice(0, room).map(line).join(''); info.textContent = find.value.trim() ? `找到 ${h.length} 個` : `一共 ${pick.value ? h.length : all} 個。按一下就能改。`; if (pick.value && !find.value.trim()) info.insertAdjacentHTML('beforeend', '<button type="button">刪除這個小組</button>'); $('.br-more', main).hidden = h.length <= room }
    /* c 是空的就是加一個新的。一次只改一張 */
    function form(at, c) {
      edit?.(); const v = c || ['', 0, '', '', '', '', '', ''], f = document.createElement('form'); f.className = 'br-f'; f.noValidate = true;
      f.innerHTML = (c ? '' : '<p class="im-p">只有英文和中文一定要填。</p>') + FIELDS.map(([n, t, i]) => `<label><span>${t}</span>${i > 3 ? `<textarea name="${n}" rows="${i === 7 ? 3 : 1}"></textarea>` : `<input name="${n}" type="text" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false">`}</label>`).join('') + `<p class="im-err" role="alert"></p><div class="br-do"><button type="submit" class="btn">${c ? '儲存' : '加進去'}</button><button type="button" class="btn ghost" data-x="no">取消</button>${c ? '<button type="button" class="br-del" data-x="del">刪除這一張</button>' : ''}</div>`;
      FIELDS.forEach(([n, , i]) => { f[n].value = bare(v[i]) }); const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px' }, err = t => { $('.im-err', f).textContent = t };
      if (c) { at.innerHTML = ''; at.append(f); edit = () => { edit = null; const n = document.createElement('ul'); n.innerHTML = line(CARDS.raw(k).c.find(x => x[0] === c[0]) || c); at.replaceWith(n.firstChild) } } else { slot.append(f); edit = () => { edit = null; slot.innerHTML = '' } }
      $$('textarea', f).forEach(t => { grow(t); t.addEventListener('input', () => grow(t)) }); f.w.focus();
      f.addEventListener('submit', async e => {
        e.preventDefault(); const n = {}; FIELDS.forEach(([x]) => { n[x] = f[x].value.trim() }); n.w = READ.norm(n.w); if (!n.w) return err('英文是空的。'), f.w.focus(); if (!(n.m || n.e || n.x)) return err('中文是空的。'), f.m.focus();
        const D = CARDS.raw(k), u = code(k, n.w), same = D.c.some(x => x[0] === u && x[0] !== c?.[0]); if (same) return err(`這一組已經有 ${n.w} 了。`); let g = [...D.g], gi = c?.[1]; if (!c) { gi = g.indexOf('自己加的'); if (gi < 0) gi = g.push('自己加的') - 1 }
        const keep = c && n.w === c[2] && n.e === bare(c[5]) ? c[5] : READ.light(n.w, n.e), rowNew = [u, gi, n.w, n.p, n.m, keep, n.t, n.x], cs = c ? D.c.map(x => x[0] === c[0] ? rowNew : x) : [rowNew, ...D.c];
        try { if (c && u !== c[0]) CARDS.move(c[0], u); await CARDS.put({ ...D, g, c: cs }) } catch (x) { if (c && u !== c[0]) CARDS.move(u, c[0]); return err('存不下來，再試一次。') }
        if (c) { edit = null; const li = document.createElement('ul'); li.innerHTML = line(rowNew); const nw = li.firstChild; at.replaceWith(nw); $('button', nw).focus({ preventScroll: true }) } else { groups(); draw(); info.textContent = `加了 ${n.w}。一共 ${cs.length} 個。`; form(null, null) }
      });
      f.addEventListener('click', async e => {
        const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return; if (x === 'no') return edit?.(); const b = e.target.closest('button'); if (x === 'del' && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = '再按一次就刪除'; return }
        const D = CARDS.raw(k); try { await CARDS.put({ ...D, c: D.c.filter(y => y[0] !== c[0]) }); CARDS.move(c[0]) } catch (y) { return err('刪不掉，再試一次。') } edit = null; at.remove(); groups(); info.textContent = `刪掉了 ${c[2]}。剩 ${CARDS.raw(k).c.length} 個。`;
      });
    }
    find.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { room = 100; draw() }, 160) }); $('.br-more', main).addEventListener('click', () => { const n = room; room += 100; draw(); $$('.br-r', ul)[n]?.focus({ preventScroll: true }) }); $('.br-add', main).addEventListener('click', () => form(null, null));
    ul.addEventListener('click', e => { const r = e.target.closest('.br-r'); if (r) { const li = r.parentNode; form(li, CARDS.raw(k).c.find(x => x[0] === li.dataset.u)) } });
    pick.addEventListener('change', () => { room = 100; draw() });
    /* 匯錯檔案的時候：整個小組一起刪 */
    info.addEventListener('click', async e => {
      const x = e.target.closest('button'), g = +pick.value; if (!x) return; const D = CARDS.raw(k), gone = D.c.filter(c => c[1] === g), n = gone.length; if (!x.dataset.sure) { x.dataset.sure = 1; x.textContent = `再按一次，刪除這 ${n} 個`; return }
      try { await CARDS.put({ ...D, c: D.c.filter(c => c[1] !== g) }); gone.forEach(c => CARDS.move(c[0])) } catch (y) { x.textContent = '刪不掉，再試一次'; return } groups(); draw(); info.textContent = `刪掉了 ${n} 個。`; $('.ses-x', b).focus();
    });
    LAYER.open(b, () => { clearTimeout(timer) }); groups(); draw(); $('.ses-x', b).focus();
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-im]')) open() });
  return { open, browse, code, merge, unique };
})();
/* 「照字根排列」的畫面：同一個字根的單字排在一起，點開看來源和拆法，可以只背那一組。
   查字根、拆字、分組在 07-roots.js，背的流程在 97-cards.js，蓋住整個畫面的那一層在 09-layer.js。 */
const ROOTVIEW = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], esc = s => String(s).replace(/[&<>"]/g, x => `&#${x.charCodeAt()};`);
  const ALL = '*', FEW = 12;      /* ALL：不看自己的單字，看整張字根表 */
  const fresh = () => ({ s: '', q: '', open: new Set(), y: 0 }); let st = { ...fresh(), how: 'n' }, box, groups = [], timer;

  /* ---------- 一個字怎麼拆 ---------- */
  const shape = p => p.k === 'p' ? p.t + '-' : p.k === 's' ? '-' + p.t : p.t, KIND = { p: '字首', r: '字根', s: '字尾', c: '' }, short = p => p.k === 's' ? p.o : p.m;
  /* 一行：in- 往內、在…上 ＋ spect 看 ＋ -ion 名詞。卡片背面也用它 */
  const how = h => ROOTS.parts(h).filter(p => p.m).map(p => `<span><b class="en">${esc(shape(p))}</b> ${esc(short(p))}</span>`).join('<i>＋</i>');
  /* 單字，字根塗上螢光筆 */
  function paint(w, x) { const r = ROOTS.span(w, x); return r ? esc(w.slice(0, r[0])) + '<mark>' + esc(w.slice(...r)) + '</mark>' + esc(w.slice(r[1])) : esc(w) }
  /* 點開一個字：每一段的意思、來源，和它怎麼變成這個樣子 */
  const table = (h, F) => '<dl class="rt-d">' + ROOTS.parts(h).filter(p => p.m).map(p => { const more = p.k === 's' || p.F === F && F ? '' : [p.o, p.n].filter(Boolean).join('。'); return `<div><dt><b class="en">${esc(shape(p))}</b><small>${KIND[p.k]}</small></dt><dd>${p.k === 's' ? esc(p.o) + '，' : ''}${esc(p.m)}${more ? `<small>${esc(more)}</small>` : ''}${p.F && p.F !== F ? `<button type="button" data-to="${p.F.i}">看這個字根的其他字</button>` : ''}</dd></div>` }).join('') + '</dl>';

  /* ---------- 哪些字、怎麼分組 ---------- */
  /* 一列要用的東西：自己的卡片和字根表裡的字，都變成 { w 英文, m 中文, c 卡片, e 字根表的那一筆 } */
  const mine = c => ({ w: c.own[0], m: c.own[2].split('\n')[0] || c.own[3].replace(/==/g, ''), c }), entry = e => ({ w: e.w, m: e.g, e });
  const hit = (x, F) => ROOTS.of(x.w)?.l.find(y => y.F === F) || (x.e && { F, s: x.e.s });
  function gather() {
    const all = st.s === ALL, list = all ? [] : CARDS.within(st.s).map(mine), q = st.q.trim().toLowerCase();
    const g = all ? { fams: ROOTS.fams.filter(F => !F.aid).map(F => ({ F, l: F.w.map(entry) })), aid: ROOTS.fams.filter(F => F.aid).map(F => ({ F, l: F.w.map(entry) })), rest: [], ph: [] } : ROOTS.group(list, x => x.w, st.how); if (all) { g.fams.sort(ROOTS.by[st.how]); g.aid.sort(ROOTS.by[st.how]) }
    const has = x => x.w.toLowerCase().includes(q) || x.m.toLowerCase().includes(q), low = y => y.w.toLowerCase();
    /* 找東西的時候，越像的排越前面：字根本身、意思剛好一樣、字剛好一樣，最後才是中文裡有提到的。-1 是不像 */
    const rank = ({ F, l }) => F.all.includes(q) || F.m.split('、').includes(q) || l.some(y => low(y) === q) ? 0 : F.all.some(v => v.startsWith(q)) || F.m.includes(q) ? 1 : l.some(y => low(y).startsWith(q)) ? 2 : l.some(has) ? 3 : q.length > 2 && F.w.some(e => low(e).startsWith(q)) ? 4 : -1;
    const sift = l => !q ? l : l.map(x => [rank(x), x]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0]).map(x => x[1]), n = all ? ROOTS.fams.reduce((a, F) => a + F.w.length, 0) : list.length;
    return { n, fams: sift(g.fams), aid: sift(g.aid), rest: g.rest.filter(x => !q || has(x)).sort((a, b) => a.w.toLowerCase() < b.w.toLowerCase() ? -1 : 1), ph: g.ph.filter(x => !q || has(x)), q };
  }
  const many = l => { const s = l.slice(0, 14).map(x => esc(x.w)).join('、'); return s + (l.length > 14 ? '…' : '') };
  const line = (x, i) => `<li data-i="${i}"><button type="button" class="rt-h" aria-expanded="false">${x.F ? `<span class="rt-k"><b class="en">${esc(x.F.t)}</b><span>${esc(x.F.m)}</span></span>` : `<span class="rt-k"><b>${x.t}</b></span>`}<span class="rt-n num">${x.l.length}</span><span class="rt-w en">${many(x.l)}</span></button><div class="rt-b" hidden></div></li>`;

  /* ---------- 畫出來 ---------- */
  function draw() {
    if (!box) return; const g = gather(), say = $('.rt-say', box), split = st.how === 'n' && !g.q, two = split ? g.fams.filter(x => x.l.length > 1) : g.fams, one = split ? g.fams.filter(x => x.l.length < 2) : [];
    const parts = [[one.length && two.length ? '兩個字以上的' : '', two], ['只有一個字的', one], ['聲音一樣，可以一起記的', g.aid], ['沒有字根的', [...(g.rest.length ? [{ t: '單字', l: g.rest }] : []), ...(g.ph.length ? [{ t: '片語', l: g.ph }] : [])]]].filter(x => x[1].length); groups = parts.flatMap(x => x[1]); let i = 0;
    const left = g.rest.length + g.ph.length, count = g.fams.length + g.aid.length;
    say.textContent = g.q ? (groups.length ? `找到 ${count} 組。` : '找不到。換個字根、英文或中文試試。') : st.s === ALL ? `學測範圍的字根 ${g.fams.length} 組。` : !g.n ? '這一組還沒有單字。' : `排成 ${count} 組。${left ? `沒有字根的 ${left} 個在最後。` : ''}`;
    $('.rt-in', box).innerHTML = parts.map(([t, l]) => (t ? `<h3>${t}</h3>` : '') + `<ul class="rt">${l.map(x => line(x, i++)).join('')}</ul>`).join('');
    $$('.rt-top .seg button', box).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.how === st.how))); const act = $('.ses-act', box); act.hidden = st.s === ALL || !g.n;
    groups.forEach((x, j) => { if (st.open.has(id(x)) || (g.q && count && count <= 3 && x.F)) toggle($(`.rt>li[data-i="${j}"]`, box), true) });
  }
  const id = x => x.F ? x.F.i : x.t;
  /* 一個字一列。x.c 是自己的卡片，右邊寫下次什麼時候背。拆得開的才能點 */
  function row(x, F) {
    const h = F && hit(x, F), P = h && !F.aid ? { l: same(x, h) } : null, t = x.c ? CARDS.when(x.c) : '', many = P && ROOTS.parts(P).filter(p => p.m).length > 1;
    const h2 = `<b class="en">${h ? paint(x.w, h) : esc(x.w)}</b><span>${esc(x.m)}</span>${many ? `<span class="rt-how">${how(P)}</span>` : ''}${t ? `<small class="ph-k" data-k="${CARDS.kind(x.c)}">${t}</small>` : ''}`;
    return `<li>${many ? `<button type="button" class="rt-r" aria-expanded="false">${h2}</button>` : `<div class="rt-r">${h2}</div>`}</li>`;
  }
  const same = (x, h) => { const l = ROOTS.of(x.w)?.l || []; return [h, ...l.filter(y => y.F !== h.F && y.s === h.s)] };
  function toggle(li, on = $('.rt-h', li).getAttribute('aria-expanded') !== 'true') {
    const x = groups[+li.dataset.i], b = $('.rt-b', li); $('.rt-h', li).setAttribute('aria-expanded', String(on)); li.classList.toggle('on', on); b.hidden = !on; if (on) st.open.add(id(x)); else st.open.delete(id(x)); if (!on || b.childElementCount) return;
    const { F, l } = x, todo = l.filter(y => y.c && CARDS.rec(y.c)?.[0] !== 9), alias = F ? F.all.slice(1).filter(v => !v.startsWith(F.t)) : [], got = new Set(l.map(y => ROOTS.key(ROOTS.main(y.w)))), others = F && !F.aid && st.s !== ALL ? F.w.filter(e => !got.has(ROOTS.key(e.w))) : [];
    b.innerHTML = (F ? `<dl class="rt-i">${F.aid ? '' : `<div><dt>來源</dt><dd>${esc(F.o)}</dd></div>`}${alias.length ? `<div><dt>也寫成</dt><dd class="en">${alias.map(esc).join('、')}</dd></div>` : ''}${F.n ? `<div><dt>說明</dt><dd>${F.n.split('；').map(t => `<p>${esc(t)}</p>`).join('')}</dd></div>` : ''}${F.aid ? '<div><dt>記憶用</dt><dd>不是真的字根，只是聲音一樣、意思也接近，放在一起比較好記。</dd></div>' : ''}</dl>` : x.t === '單字' ? '<p class="im-p">多半是英文自己的字，拆不出字根。</p>' : '')
      + '<ul class="rt-c"></ul><button type="button" class="btn ghost rt-more"></button>' + (others.length ? '<h4>同字根的其他字</h4><p class="rt-o"></p>' : '') + (todo.length ? `<button type="button" class="btn ghost rt-go">背這 ${todo.length} 個</button>` : '');
    const ul = $('.rt-c', b), more = $('.rt-more', b); let n = 0; const add = () => { ul.insertAdjacentHTML('beforeend', l.slice(n, n + 60).map(y => row(y, F)).join('')); n += 60; more.hidden = n >= l.length; more.textContent = `再看 ${Math.min(60, l.length - n)} 個` }; add(); more.addEventListener('click', () => { const k = n; add(); $$('.rt-r', ul)[k]?.focus({ preventScroll: true }) });
    if (others.length) { const o = $('.rt-o', b), put = k => { o.innerHTML = others.slice(0, k).map(e => `<span><b class="en">${paint(e.w, { F, s: e.s })}</b> ${esc(e.g)}</span>`).join('') + (others.length > k ? `<button type="button">再看 ${others.length - k} 個</button>` : '') }; put(FEW); o.addEventListener('click', e => { if (e.target.closest('button')) put(1e4) }) }
    ul.addEventListener('click', e => { const t = e.target.closest('[data-to]'); if (t) return jump(+t.dataset.to); const r = e.target.closest('button.rt-r'); if (!r) return; const i = [...ul.children].indexOf(r.parentNode), y = l[i], now = r.getAttribute('aria-expanded') !== 'true'; r.setAttribute('aria-expanded', String(now)); const d = $('.rt-d', r.parentNode); if (!now) d?.remove(); else if (!d) r.insertAdjacentHTML('afterend', table({ l: same(y, hit(y, F)) }, F)) });
    $('.rt-go', b)?.addEventListener('click', () => CARDS.sweep(todo.map(y => y.c), st.s, F ? `${F.t} ${F.m}` : `沒有字根的${x.t}`, 'o', true));
  }
  /* 跳到另一個字根 */
  function jump(i) {
    if (st.q) { st.q = $('input', box).value = ''; draw() } const k = groups.findIndex(x => x.F?.i === i), li = k >= 0 && $(`.rt>li[data-i="${k}"]`, box); if (!li) return; toggle(li, true); const m = $('.sh-main', box); m.scrollTop += li.getBoundingClientRect().top - m.getBoundingClientRect().top - 12; $('.rt-h', li).focus({ preventScroll: true });
  }

  /* ---------- 打開 ---------- */
  function open(s = '', again) {
    const own = CARDS.own, n = own.reduce((a, D) => a + D.c.length, 0); if (!again) st = { ...fresh(), how: st.how, s: !own.length ? ALL : s || (own.length > 1 ? 'own' : own[0].id) };
    const b = box = LAYER.sheet('照字根排列'); b.classList.add('rts');
    $('.sh-in', b).innerHTML = `${own.length ? '' : '<div class="al-last"><p><b>還沒有匯入單字</b><span>匯入之後，會照字根排在這裡。現在先看整張字根表。</span></p><button type="button" class="btn" data-im="open">匯入單字</button></div>'}<div class="rt-top"><select aria-label="範圍">${own.length > 1 ? `<option value="own">全部匯入的單字（${n} 個）</option>` : ''}${own.map(D => `<option value="${D.id}">${esc(D.name)}（${D.c.length} 個）</option>`).join('')}<option value="${ALL}">整張字根表</option></select><input type="search" aria-label="找字根、英文或中文" placeholder="找字根、英文或中文" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="search"><div class="seg" role="group" aria-label="順序"><button type="button" data-how="n">字多的在前</button><button type="button" data-how="a">照字母</button></div></div><p class="im-p rt-say" role="status">讀取中…</p><div class="rt-in"></div>`;
    $('.ses-act', b).innerHTML = '<button type="button" class="btn">照這個順序背</button>'; $('.ses-act', b).hidden = true;
    const pick = $('select', b), find = $('input', b); pick.value = [...pick.options].some(o => o.value === st.s) ? st.s : pick.options[0].value; st.s = pick.value; find.value = st.q; if (pick.options.length < 2) pick.hidden = true;
    pick.addEventListener('change', () => { st.s = pick.value; st.open.clear(); draw() }); find.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { st.q = find.value; draw() }, 180) });
    $('.rt-top .seg', b).addEventListener('click', e => { const x = e.target.closest('button'); if (x) { st.how = x.dataset.how; draw() } }); $('.rt-in', b).addEventListener('click', e => { const h = e.target.closest('.rt-h'); if (h) toggle(h.parentNode) });
    $('.ses-act .btn', b).addEventListener('click', () => CARDS.choose(st.s, 'g'));
    LAYER.open(b, () => { clearTimeout(timer); st.y = $('.sh-main', b).scrollTop; box = null }); $('.ses-x', b).focus({ preventScroll: true });
    return ROOTS.load().then(() => { if (box !== b) return; draw(); if (again) $('.sh-main', b).scrollTop = st.y }, () => { if (box === b) $('.rt-say', b).textContent = '讀不到字根資料。連上網路，再打開一次。' });
  }
  return { open, back: () => open(st.s, true), how, get order() { return st.how } };      /* order：上面選的順序，照字根背的時候也照它 */
})();
/* 換手機、備份：每張卡的進度、匯入的單字、練習題的作答紀錄，合成一串文字。能壓縮就壓縮（開頭是 C1.），不能就原樣（C0.）。
   存成檔案和複製出來的是同一串。還原時，裡面有的換成裡面的；這台裝置上另外匯入的單字和它們的進度會留著。 */
const BACKUP = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], KEY = document.documentElement.dataset.key, MINE = KEY + '-p';
  const pack = () => { const { u, z, ...p } = CARDS.mem, { u: _, ...q } = JSON.parse(localStorage.getItem(KEY)) || {}; return ZIP.pack(JSON.stringify({ q, p, k: CARDS.own })) };      /* u、z 是這台裝置和雲端之間的記號，不跟著搬 */
  const HURT = '備份碼不完整，重新複製一次試試。', WHY = { what: '這不是備份碼。要整串貼上，開頭是 C1. 或 C0.。', old: '這個瀏覽器太舊，打不開這份備份。更新系統之後再試。' };
  /* 內容是從外面來的，每個欄位都要對才收 */
  async function unpack(s) {
    let o; try { s = await ZIP.open(s) } catch (e) { throw Error(WHY[e.message] || HURT) } try { o = JSON.parse(s) } catch (e) { throw Error(HURT) }
    if (!FIT.each(o?.p?.c, r => FIT.nums(r, 7)) || !(o.k === undefined || (Array.isArray(o.k) && o.k.every(FIT.deck)))) throw Error('備份的內容不對，讀不出來。');
    if (!FIT.each(o.p.g ?? {}, FIT.conf)) o.p.g = {}; delete o.p.u; delete o.p.z; o.k ??= []; return o;
  }
  async function restore({ q, p, k }) {
    const now = CARDS.mem, mine = CARDS.own.filter(D => !k.some(x => x.id === D.id)); p.g ??= {};
    for (const D of mine) { for (const c of D.c) if (now.c[c[0]]) p.c[c[0]] = now.c[c[0]]; if (now.g[D.id]) p.g[D.id] = now.g[D.id] } p.v = now.v + 1;
    if (k.length) await STORE.swap([...mine, ...k]); localStorage.setItem(KEY, JSON.stringify(q || {})); localStorage.setItem(MINE, JSON.stringify(p)); location.reload();
  }

  const say = t => { $('.cd-out').innerHTML = `<p>${t}</p>` }, apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  async function toFile() {
    const d = new Date(), two = n => String(n).padStart(2, '0'), name = `Cloze 備份 ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.txt`, f = new File([await pack()], name, { type: 'text/plain' });
    if (apple && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); say('選「儲存到檔案」的話，之後按「還原」就選得到它。') } catch (e) { if (e.name !== 'AbortError') copy() } return }      /* iPhone：主畫面的 App 不能直接下載，用分享選單存到「檔案」 */
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); say(`存成「${name}」了，在下載的資料夾裡。`);
  }
  async function copy() {
    let s; const made = pack().then(x => s = x);
    try { if (window.ClipboardItem && navigator.clipboard?.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': made.then(x => new Blob([x], { type: 'text/plain' })) })]); else await navigator.clipboard.writeText(await made); return say('複製好了。貼到備忘錄存起來，或直接到新的地方貼上。') } catch (e) { }      /* 先交出一個還沒做好的內容：Safari 只准在按下去的當下複製 */
    try { await navigator.clipboard.writeText(await made); say('複製好了。貼到備忘錄存起來，或直接到新的地方貼上。') }
    catch (e) { say('這個瀏覽器不能自動複製。長按下面的文字，全選之後複製。'); const t = document.createElement('textarea'); t.readOnly = true; t.rows = 4; t.setAttribute('aria-label', '備份碼'); t.value = await made; $('.cd-out').append(t); t.focus(); t.select() }
  }
  function ask() {
    const out = $('.cd-out'); out.innerHTML = '<textarea rows="3" aria-label="貼上備份碼" placeholder="把整串備份碼貼在這裡，或選備份檔" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea><p class="cd-msg" role="status"></p><p class="cd-do"><button type="button" class="btn">讀取</button><label class="btn ghost im-f"><input type="file">選備份檔</label><button type="button" class="btn ghost">取消</button></p>';
    const t = $('textarea', out), msg = $('.cd-msg', out), [ok, no] = $$('.cd-do button', out), f = $('input', out); let data; t.focus({ preventScroll: true });
    const tell = async s => {
      try {
        data = await unpack(s); const cards = Object.keys(data.p.c).length, n = data.k.length, w = data.k.reduce((a, D) => a + D.c.length, 0), more = CARDS.own.filter(D => !data.k.some(x => x.id === D.id)).length;
        msg.textContent = `這份備份裡有 ${cards} 張背過的卡${n ? `、匯入的單字 ${n} 組共 ${w} 個` : ''}、${Object.keys(data.q?.q || {}).length} 題作答紀錄。還原之後，這台裝置現在的進度會換成這些${more ? `；這台裝置上另外匯入的 ${more} 組會留著` : ''}。`; ok.textContent = '確定還原';
      } catch (e) { data = null; ok.textContent = '讀取'; msg.textContent = READ.cjk(e.message) ? e.message : HURT }
    };
    no.addEventListener('click', () => { out.innerHTML = '' }); t.addEventListener('input', () => { data = null; ok.textContent = '讀取' });
    f.addEventListener('change', async () => { if (f.files[0]) await tell(await f.files[0].text()); f.value = '' });
    ok.addEventListener('click', async () => { if (!data) return tell(t.value); try { await restore(data) } catch (e) { msg.textContent = '存不下來，沒有還原。可能是無痕模式，或手機空間滿了。' } });
  }
  document.addEventListener('click', e => { const d = e.target.closest('.cd-keep [data-do]')?.dataset.do; if (d === 'file') toFile(); else if (d === 'copy') copy(); else if (d === 'back') ask() });
  return { pack, unpack };
})();
/* 登入和同步。帳號和資料放在 Supabase，網址和公開金鑰寫在 src/config.py（沒寫的話，登入整個收起來，網站照常用）。資料表和安全規則在 supabase/migrations/。
   每次只送有變的那幾份；雲端有這台沒看過的，先合在一起（05-merge.js）再送，所以哪一台先同步都一樣，誰都不會蓋掉誰。
   什麼時候同步：打開網頁、切回這一頁、背完一輪、離開這一頁，背的時候大約一分鐘一次。沒有網路就先留在這台，連上再補。
   畫面在 99-me.js。狀態有變時發出 cloud 事件，CLOUD.state 是 '' 同步好了、busy 正在同步、off 連不上，其他見 99-me.js 的 STATE。 */
const CLOUD = (() => {
  const root = document.documentElement, KEY = root.dataset.key, MINE = KEY + '-u', HOST = root.dataset.cloud || '', PUB = root.dataset.pub || '';
  class Oops extends Error { constructor(code, status = 0) { super(code); this.code = code; this.status = status } }
  let state = ''; const say = s => { state = s; dispatchEvent(new Event('cloud')) };

  /* ---------- 帳號，存在 localStorage 的 cloze-u ----------
     { id, mail, a 通行證, x 通行證什麼時候過期, r 換新通行證用的, at 上次同步完的時間, out 沒有登入：1 自己登出、2 過期或改過密碼、3 帳號刪掉了 }。登出之後還留著 id，才知道這台的進度是誰的 */
  let me = null, deaf = false;      /* deaf：localStorage 存不了東西，只記在記憶體裡 */
  const peek = () => { if (!deaf) try { me = JSON.parse(localStorage.getItem(MINE)) } catch (e) { } return me }; peek();
  const keep = x => { me = x; try { if (x) localStorage.setItem(MINE, JSON.stringify(x)); else localStorage.removeItem(MINE); deaf = false } catch (e) { deaf = true } };
  const on = () => !!HOST && !!me && !me.out, out = why => keep({ id: me.id, mail: me.mail, at: me.at, out: why });
  const enter = s => keep({ id: s.user.id, mail: s.user.email, a: s.access_token, x: Date.now() + s.expires_in * 1e3, r: s.refresh_token, at: me?.id === s.user.id ? me.at : 0 });

  async function call(path, body, { token, method = 'POST', wait = 15e3 } = {}) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), wait), send = body ? JSON.stringify(body) : undefined; let r, j = null;
    try { r = await fetch(HOST + path, { method, body: send, signal: stop.signal, keepalive: document.hidden && (!send || send.length < 6e4), headers: { apikey: PUB, 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) } }); const s = await r.text(); try { j = JSON.parse(s) } catch (e) { } }
    catch (e) { throw new Oops('off') } finally { clearTimeout(t) }      /* keepalive：離開這一頁之後也會送完，瀏覽器只准 64 KB 以內 */
    if (r.ok) return j; const code = j?.error_code || (j?.code === 'P0001' ? j.message : typeof j?.code === 'string' && j.code); throw new Oops(r.status >= 500 && !path.startsWith('/functions') ? 'off' : code || 'http', r.status);      /* 專案暫停、資料庫忙不過來，都當作連不上 */
  }
  const queue = (name, f) => navigator.locks?.request ? navigator.locks.request(KEY + name, f) : f();
  /* 通行證一小時過期一次。兩個分頁同時換的話，有一張會失效，所以要排隊。stale 是剛才被退回來的那一張 */
  const pass = stale => queue('-pass', async () => {
    peek(); if (!on()) throw new Oops('out'); if (me.a !== stale && me.x > Date.now() + 6e4) return me.a;
    try { enter(await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: me.r })) } catch (e) { if (e.status >= 400 && e.status < 500 && e.status !== 429 && e.code !== 'http') { out(2); throw new Oops('out') } throw e }
    return me.a;
  });

  /* ---------- 上次同步完的樣子 ----------
     { id 誰的, mark 記號, rev: { 哪一份: 版本 }, text: { 哪一份: 內容 } }，存在 IndexedDB 的 cloze-sync。有了它才分得出「這台刪掉了」和「這台還沒拿到」。
     記號在作答紀錄和單字卡的進度裡也各有一份，三個要一樣才算數：瀏覽器清掉了其中一份、或還原過備份，就當作第一次接上，兩邊有的全部留下來 */
  const disk = IDB(KEY + '-sync', 'kv'); let base = null, quiz = null, calm = false;
  const store = () => disk('readwrite', s => base ? s.put(base, 'base') : s.delete('base')).catch(() => { });
  async function recall() { if (!base) try { base = await disk('readonly', s => s.get('base')) || null } catch (e) { } return base && base.id === me.id && base.mark && base.mark === quiz.mem.u && base.mark === CARDS.mem.u ? base : null }
  const quiet = f => { calm = true; try { return f() } finally { calm = false } };      /* 同步自己寫進去的，不算使用者改過 */
  const mark = () => { const u = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); quiet(() => { quiz.mem.u = CARDS.mem.u = u; quiz.save(); CARDS.save() }); return u };

  /* ---------- 分成一份一份：quiz、cards、run、d.牌組代號 ---------- */
  const { text } = MERGE, made = new WeakMap();
  const mine = () => ({ quiz: quiz.give(), cards: CARDS.give(), run: CARDS.run, decks: Object.fromEntries(CARDS.own.map(D => [D.id, D])) });
  const split = s => { const o = { quiz: text(s.quiz), cards: text(s.cards) }; if (s.run) o.run = text(s.run); for (const k in s.decks) { const D = s.decks[k]; if (!made.has(D)) made.set(D, text(D)); o['d.' + k] = made.get(D) } return o };
  const whole = t => { const s = { quiz: { q: {}, c: {}, last: '' }, cards: CARDS.blank(), run: null, decks: {} }; for (const p in t) { const v = JSON.parse(t[p]); if (p.startsWith('d.')) s.decks[p.slice(2)] = v; else s[p] = p === 'cards' ? { ...s.cards, ...v } : v } return s };
  const put = o => quiet(() => { quiz.take(o.quiz); return CARDS.take(o.cards, o.run, Object.values(o.decks)) }).catch(() => { throw new Oops('room') });

  const rpc = async (body, stale) => { const a = await pass(stale); try { return await call('/rest/v1/rpc/sync', body, { token: a, wait: 45e3 }) } catch (e) { if (e.status === 401 && !stale) return rpc(body, a); throw e } };
  /* 一輪：送有變的，或把雲端新的合進來。傳回 true 就是兩邊一樣了。look：沒有東西要送，也去看看雲端有沒有新的 */
  async function round(look) {
    await CARDS.latest(); quiz.latest(); let B = await recall(), m = mine(), now = split(m);
    /* 少了一組、又沒有刪過它：這台的資料被瀏覽器清掉了，用上次同步的補回來 */
    if (B && Object.keys(B.text).some(p => p.startsWith('d.') && !now[p] && !CARDS.mem.z?.[p.slice(2)])) { const b = whole(B.text); await put(MERGE.all(b, m, b, CARDS.mem.z)); m = mine(); now = split(m) }
    const send = B ? [...new Set([...Object.keys(B.text), ...Object.keys(now)])].filter(p => now[p] !== B.text[p]) : []; if (B && !send.length && !look) return true;
    const r = await rpc({ have: B ? B.rev : {}, send: await Promise.all(send.map(async p => ({ p, b: p in now ? await ZIP.pack(now[p]) : null }))) });
    if (r.ok) {
      if (!B) { base = { id: me.id, mark: mark(), rev: {}, text: {} }; await store(); return false }      /* 帳號是空的：下一輪把這台的全部存上去 */
      for (const p of send) if (p in now) { B.text[p] = now[p]; B.rev[p] = r.rev } else { delete B.text[p]; delete B.rev[p] }
      const z = CARDS.mem.z || {}, told = Object.keys(z).filter(k => !B.text['d.' + k]); if (told.length) quiet(() => { told.forEach(k => delete z[k]); CARDS.save() }); await store(); return true;
    }
    const T = { ...B?.text }, rev = { ...B?.rev };
    for (const p in r.newer) {
      const x = r.newer[p]; if (!x) { delete T[p]; delete rev[p]; continue } let v; try { v = JSON.parse(await ZIP.open(x[1])) } catch (e) { throw new Oops(e.message === 'old' ? 'old' : 'bad') }
      if (!(p.startsWith('d.') ? FIT.deck(v) : p === 'cards' ? FIT.cards({ ...CARDS.blank(), ...v }) : FIT[p]?.(v))) throw new Oops('bad'); T[p] = text(v); rev[p] = x[0];
    }
    if (LAYER.on && !CARDS.studying) throw new Oops('wait');      /* 正在匯入、改單字：等那一層關掉再合 */
    if (!T.quiz || !T.cards) B = null;      /* 雲端被清空了，不是每一張都刪掉了 */
    await put(MERGE.all(B && whole(B.text), mine(), whole(T), CARDS.mem.z)); base = { id: me.id, mark: mark(), rev, text: T }; await store(); return false;
  }

  /* ---------- 排時間 ---------- */
  let busy = null, next = null, look = false, dirty = 0, timer = 0, fresh = true, left = 0, held = 0;      /* dirty：最早一筆還沒送的是什麼時候改的。fresh：還沒拿到別台裝置的進度。held：上次為了開始背而等它，是什麼時候 */
  const later = ms => { clearTimeout(timer); timer = setTimeout(sync, ms) };
  async function go() {
    const had = dirty, l = look; dirty = 0; look = false; say('busy');
    try {
      if (navigator.onLine === false) throw new Oops('off');
      await queue('-sync', async () => { for (let i = 0; i < 9; i++) if (await round(l && !i)) return; throw new Oops('off') }); peek(); if (on()) keep({ ...me, at: Date.now() }); fresh = false; say('');
    } catch (e) {
      dirty ||= had; look ||= l; if (!(e instanceof Oops)) console.error(e); const c = e.code === '23503' ? 'gone' : e instanceof Oops && /^(off|out|wait|room|old|account_full|service_full)$/.test(e.code) ? e.code : 'bad';
      if (c === 'gone') { out(3); base = null; store() } say(c);
      if (c === 'wait') later(4e3); else if (c === 'off' || c === 'bad') later(c === 'off' ? 6e4 : 3e5);      /* 空間滿了之類的，再試也一樣：等使用者改了東西再說 */
    }
  }
  /* 正在同步的時候又要同步：等這次完了再來一次，才不會漏掉中間改的 */
  function sync(l) { clearTimeout(timer); look ||= l === true; if (!quiz || !on()) return Promise.resolve(); if (busy) return next ??= busy.then(() => { next = null; return sync() }); return busy = go().finally(() => { busy = null }) }
  const touch = () => { if (calm || !on()) return; dirty ||= Date.now(); later(Math.max(0, Math.min(1e4, dirty + 6e4 - Date.now()))) }, soon = () => { if (dirty) sync() };
  /* 開始背之前：別台裝置的進度還沒拿到，就先等它，最多三秒；等過一次，五分鐘內不再等。不用等的時候傳回 null */
  const ready = () => { const t = Date.now(); if (!quiz || !on() || navigator.onLine === false || t - held < 3e5 || (!fresh && t - me.at < 3e5)) return null; return Promise.race([sync(true), new Promise(ok => setTimeout(ok, 3e3))]).then(() => { held = Date.now() }) };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { left = Date.now(); return soon() } peek(); if (on() && (dirty || Date.now() - left > 1e4)) { if (Date.now() - left > 3e5) fresh = true; sync(true) } });
  addEventListener('pagehide', soon); addEventListener('online', () => sync(true)); addEventListener('storage', e => { if (e.key === MINE) { peek(); base = null; if (!busy) say(on() ? state : '') } });      /* 另一個分頁登入、登出或同步過 */

  /* ---------- 給 99-me.js 的：不成功就丟出 Oops，code 是原因 ---------- */
  const some = () => !!(Object.keys(CARDS.mem.c).length || CARDS.own.length || Object.keys(quiz.mem.q).length);
  async function wipe() { base = null; await store(); await quiet(() => { CARDS.mem.z = {}; quiz.take({ q: {}, c: {}, last: '' }); return CARDS.take(CARDS.blank(), null, []) }) }
  async function start(s, swap) { if (swap) await wipe(); enter(s); dirty = 0; fresh = true; await sync(true) }
  /* 登入。這台裝置上是另一個帳號的進度時，先不動，傳回 { was: 那個帳號, loose: 有沒有還沒存到它雲端的, go(要不要換掉) }。同一個 email 刪掉帳號再註冊的，還是同一個人 */
  async function login(mail, pw) {
    const s = await call('/auth/v1/token?grant_type=password', { email: mail, password: pw }); if (!me?.id || me.id === s.user.id || me.mail === s.user.email || me.out === 3 || !some()) return start(s);
    await CARDS.latest(); const B = await recall(), now = split(mine()); return { was: me.mail, loose: !B || [...new Set([...Object.keys(B.text), ...Object.keys(now)])].some(p => now[p] !== B.text[p]), go: swap => start(s, swap) };
  }
  const join = (mail, pw) => call('/functions/v1/account', { do: 'join', email: mail, password: pw }, { wait: 3e4 });
  async function logout(clear) { if (dirty) await sync(); const a = me.a; if (clear) { await wipe(); keep(null) } else out(1); dirty = 0; say(''); call('/auth/v1/logout?scope=local', null, { token: a }).catch(() => { }) }
  /* 打開登入頁的時候先叫醒它：註冊的函式一陣子沒人用，第一次要等好幾秒。傳回連不連得上 */
  const wake = () => call('/functions/v1/account', { do: 'check' }, { wait: 2e4 }).then(() => true, e => e.code !== 'off');
  const repass = async pw => call('/auth/v1/user', { password: pw }, { token: await pass(), method: 'PUT' });
  async function leave() { await call('/functions/v1/account', { do: 'leave' }, { token: await pass(), wait: 3e4 }); base = null; await store(); keep(null); dirty = 0; say('') }

  return { has: !!HOST, begin(q) { quiz = q; if (on()) sync(true); else say('') }, touch, soon, sync, ready, login, join, wake, logout, repass, leave, get on() { return on() }, get state() { return state }, get mail() { return me?.mail || '' }, get at() { return me?.at || 0 }, get out() { return me?.out || 0 }, get dirty() { return !!dirty } };
})();
/* 「帳號」那一頁（#sU）：登入、註冊；登入之後是同步的狀態、改密碼、登出、刪除帳號。外框在 layout.py 的 account()，連線的部分在 99-cloud.js。
   導覽列、目錄、單字卡那一頁跟著變的地方也在這裡：[data-login="1"] 登入後才出現，[data-login="0"] 沒登入才出現。 */
const ME = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], P = $('#sU'); if (!P) return {};
  const esc = s => s.replace(/[&<>"]/g, x => `&#${x.charCodeAt()};`), two = n => String(n).padStart(2, '0');
  const F = $('.me-f', P), err = $('.me-f .im-err', P), mail = F.email, pw = F.password, act = $('.me-act', P); let fresh = false, news = '', working = false, awake;      /* fresh：正在看「註冊」那一邊。awake：false 是連不上雲端 */
  /* 同步的狀態，寫給人看的 */
  const STATE = { busy: '同步中…', off: '現在連不上雲端。進度先存在這台裝置，連上之後會自動補。', wait: '等一下就會同步。', account_full: '這個帳號的空間滿了。刪掉不用的牌組，就會接著同步。', service_full: '雲端的空間滿了，暫時存不進去。進度都還在這台裝置裡。', room: '這台裝置的空間滿了，雲端的單字放不下來。', old: '這個瀏覽器太舊，讀不了雲端的資料。更新系統之後再試。', bad: '這次沒有同步成功，等一下會再試。進度都還在這台裝置裡。' };
  const ago = t => { const s = (Date.now() - t) / 1e3, d = new Date(t); return s < 60 ? '剛剛' : s < 3600 ? `${Math.floor(s / 60)} 分鐘前` : d.toDateString() === new Date().toDateString() ? `今天 ${two(d.getHours())}:${two(d.getMinutes())}` : `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${two(d.getHours())}:${two(d.getMinutes())}` };
  const line = () => CLOUD.state ? STATE[CLOUD.state] || STATE.bad : CLOUD.at > 1 ? `已同步，${ago(CLOUD.at)}。` : '';
  const WHY = { invalid_credentials: 'email 或密碼不對。還沒有帳號的話，按上面的「註冊」。', off: '連不上，檢查一下網路再試一次。', over_request_rate_limit: '試太多次了，等幾分鐘再試。', mail: '這個 email 的格式不對。', validation_failed: '這個 email 的格式不對。', taken: '這個 email 註冊過了，直接登入就好。', short: '密碼至少要 8 個字。', long: '密碼太長了，最多 72 個英文字。', weak: '這個密碼太常見了，換一個。', weak_password: '這個密碼太常見了，換一個。', same_password: '和現在的密碼一樣，換一個。', slow: '現在註冊的人太多，晚一點再試。', full: '帳號滿了，暫時不能註冊。', out: '登入過期了，重新登入一次。' }, why = e => WHY[e.code] || '沒有成功，等一下再試一次。';
  const OUT = { 2: '登入過期了，或是在別的裝置改過密碼。重新登入就會接著同步，這台裝置上的進度都還在。', 3: '這個帳號已經刪掉了。這台裝置上的進度還在，想再同步就重新註冊。' };

  /* ---------- 畫面 ---------- */
  function draw() {
    const on = CLOUD.on, s = line(), sick = on && CLOUD.state && !/^(busy|wait)$/.test(CLOUD.state); $$('[data-login]').forEach(e => { e.hidden = (e.dataset.login === '1') !== on });
    $('h1', P).textContent = on ? '帳號' : fresh ? '註冊' : '登入'; $('.hook', P).hidden = on;
    $$('.to-u').forEach(a => { a.classList.toggle('in', on); a.classList.toggle('sick', !!sick); a.classList.toggle('bad', !!sick && CLOUD.state !== 'off'); a.setAttribute('aria-label', on ? '帳號，' + (s || '已登入') : '登入') }); $$('.me-t').forEach(e => { e.textContent = on ? '帳號' : '登入' }); $$('.me-pg').forEach(e => { e.textContent = on ? (sick ? '沒有同步' : '已登入') : '' });
    $$('.me-mail').forEach(e => { e.textContent = CLOUD.mail }); $$('.me-say').forEach(e => { e.textContent = s; e.classList.toggle('bad', !!sick && CLOUD.state !== 'off') });
    const w = $('.me-why', P); w.textContent = on ? '' : OUT[CLOUD.out] || (awake === false ? '現在連不上雲端，登入和註冊等一下再試。不登入也可以照常背，進度會留在這台裝置。' : ''); if (!on && CLOUD.out > 1 && !mail.value) mail.value = CLOUD.mail;
    if (on) { const n = [CARDS.been, CARDS.own.reduce((a, D) => a + D.c.length, 0), Object.keys(quizzed()).length]; $$('.me-n dd', P).forEach((e, i) => { e.textContent = n[i].toLocaleString() }); $('.me-news', P).textContent = news; $('[data-me=sync]', P).disabled = CLOUD.state === 'busy'; if (!act.childElementCount) menu() }
    $$('.me-f [data-me=in],.me-f [data-me=new]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.me === 'new') === fresh))); $('.me-go', F).textContent = working ? (fresh ? '註冊中…' : '登入中…') : fresh ? '註冊' : '登入'; $('.me-go', F).disabled = working; pw.autocomplete = fresh ? 'new-password' : 'current-password'; $('.me-tip', F).hidden = !fresh; $('[data-me=forgot]', F).hidden = fresh;
  }
  const quizzed = () => { try { return JSON.parse(localStorage.getItem(document.documentElement.dataset.key)).q || {} } catch (e) { return {} } };
  const show = (input, b) => { const v = input.type === 'password'; input.type = v ? 'text' : 'password'; b.textContent = v ? '隱藏' : '顯示'; b.setAttribute('aria-label', v ? '隱藏密碼' : '顯示密碼'); input.focus() };
  const oops = t => { err.textContent = t }, lost = shut => { $('.me-lost', P).hidden = shut; $('[data-me=forgot]', P).setAttribute('aria-expanded', String(!shut)) };

  /* 沒有確認信，email 打錯的話，別台裝置就登不進來：常見的網域打錯先問一聲 */
  const NEAR = ['gmail.com', 'yahoo.com.tw', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com'], far = (a, b) => { const d = [...Array(a.length + 1)].map((_, i) => [i]); for (let j = 1; j <= b.length; j++) { d[0][j] = j; for (let i = 1; i <= a.length; i++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1])), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && (d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)) } return d[a.length][b.length] };
  const near = m => { const [who, at] = m.split('@'); if (!at || NEAR.includes(at)) return ''; const x = NEAR.find(d => far(at, d) <= 1); return x ? `${who}@${x}` : '' }, clean = s => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  function hint() { const b = $('.me-near', F), x = fresh ? near(clean(mail.value)) : ''; if (b.dataset.x === x) return; b.dataset.x = x; b.hidden = !x; b.textContent = x ? `是不是 ${x}？` : '' }      /* 沒變就不要動它：正要按下去的時候換掉裡面的字，Safari 會以為沒按到 */
  mail.addEventListener('change', () => { mail.value = clean(mail.value); hint() }); F.addEventListener('input', () => oops(''));

  F.addEventListener('submit', async e => {
    e.preventDefault(); if (working) return; const m = mail.value = clean(mail.value), p = pw.value, join = fresh; oops('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m)) { oops(m ? WHY.mail : '先填 email。'); return mail.focus() } if (!p || (join && [...p].length < 8)) { oops(p ? WHY.short : '先填密碼。'); return pw.focus() }
    working = true; draw(); let x;
    try { if (join) await CLOUD.join(m, p); x = await CLOUD.login(m, p) } catch (e) { working = false; if (e.code === 'taken') fresh = false; draw(); oops(why(e)); return (e.code === 'mail' ? mail : pw).focus() }
    working = false; if (x) return whose(x, join); done(join);
  });
  /* 這台裝置上是另一個帳號的進度 */
  function whose(x, join) {
    const b = $('.me-ask', P), mix = `<button type="button" class="btn${join ? '' : ' ghost'}" data-w="">${join ? '帶過來' : '兩邊合在一起'}</button>`, swap = `<button type="button" class="btn${join ? ' ghost' : ''}" data-w="1">${join ? '不要，從頭開始' : '換成這個帳號的'}</button>`;
    b.innerHTML = `<h3>這台裝置上是另一個帳號的進度</h3><p>是 ${esc(x.was)} 的。${join ? '要帶到新的帳號嗎？' : ''}${x.loose ? `最近背的還沒存到它的雲端，選「${join ? '不要，從頭開始' : '換成這個帳號的'}」就找不回來了。` : join ? '選「不要」的話，只會從這台清掉，它的雲端還在。' : '都已經存在它的雲端，換掉也不會不見。'}</p>${join ? mix + swap : swap + mix}`; b.hidden = false; F.hidden = true; draw();
    $$('button', b).forEach(k => k.addEventListener('click', async () => { $$('button', b).forEach(y => { y.disabled = true }); k.textContent = '請等一下…'; await x.go(!!k.dataset.w); b.hidden = true; b.innerHTML = ''; F.hidden = false; done(join) })); $('.btn', b).focus();
  }
  function done(join) { pw.value = ''; if (pw.type === 'text') show(pw, $('[data-me=see]', F)); oops(''); news = CLOUD.state ? '' : join ? '註冊好了。這台裝置上的進度和單字都存到雲端了。' : '登入好了。這台裝置和雲端的進度已經合在一起。'; fresh = false; draw(); scrollTo(0, 0); const h = $('h1', P); h.tabIndex = -1; h.focus({ preventScroll: true }) }

  /* ---------- 登入之後：改密碼、登出、刪除帳號，就在原地問 ---------- */
  function menu(mode = '') {
    act.innerHTML = mode === 'pass' ? `<form class="me-p2"><input type="email" name="email" autocomplete="username" value="${esc(CLOUD.mail)}" hidden><label for="me-new">新密碼，至少 8 個字</label><span class="me-pw"><input id="me-new" name="password" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false"><button type="button" data-me="see2" aria-label="顯示密碼">顯示</button></span><p class="im-err" role="alert"></p><div><button type="submit" class="btn">儲存</button><button type="button" class="btn ghost" data-me="keep">取消</button></div></form>`
      : mode === 'out' ? '<p>自己的手機和電腦，選第一個就好。借用的電腦才需要清掉，雲端的不會不見。</p><button type="button" class="on" data-me="bye">登出，進度留在這台</button><button type="button" data-me="bye-clear">登出，並且清掉這台的</button><button type="button" data-me="keep">先不要</button>'
      : mode === 'del' ? '<p>帳號和雲端的資料會全部刪掉，不能復原。這台裝置上的進度和單字會留著。</p><button type="button" class="bad" data-me="gone">確定刪除帳號</button><button type="button" data-me="keep">先不要</button>'
      : '<button type="button" data-me="pass">改密碼</button><button type="button" data-me="out">登出</button><button type="button" class="del" data-me="del">刪除帳號</button>';
    if (mode) $('input:not([hidden]),button', act).focus(); const f = $('form', act); if (!f) return;
    f.addEventListener('submit', async e => {
      e.preventDefault(); const v = f.password.value, no = $('.im-err', f), b = $('.btn', f); if ([...v].length < 8) { no.textContent = WHY.short; return f.password.focus() } b.disabled = true;
      try { await CLOUD.repass(v); news = '密碼改好了。其他裝置要用新的密碼重新登入。'; menu(); draw(); $('[data-me=pass]', act)?.focus() } catch (x) { b.disabled = false; no.textContent = why(x); if (!CLOUD.on) draw() }
    });
  }
  P.addEventListener('click', async e => {
    const b = e.target.closest('[data-me]'), k = b?.dataset.me; if (!k || b.disabled) return;
    if (k === 'in' || k === 'new') { fresh = k === 'new'; oops(''); hint(); lost(true); draw() } else if (k === 'see') show(pw, b); else if (k === 'see2') show($('#me-new', act), b);
    else if (k === 'near') { mail.value = b.dataset.x; hint(); pw.focus() } else if (k === 'forgot') lost(!$('.me-lost', P).hidden);
    else if (k === 'sync') { news = ''; CLOUD.sync(true) } else if (/^(pass|out|del)$/.test(k)) { news = ''; menu(k); draw() } else if (k === 'keep') { menu(); $('button', act).focus() }
    else if (k === 'bye' || k === 'bye-clear') {
      const clear = k === 'bye-clear'; if (clear && !b.dataset.sure) { b.disabled = true; await CLOUD.sync(true); b.disabled = false; if (CLOUD.state) { b.dataset.sure = 1; $('p', act).textContent = '現在連不上雲端，這台可能還有沒存上去的進度。清掉就找不回來了。'; b.textContent = '還是要清掉'; return } }
      b.disabled = true; await CLOUD.logout(clear); news = ''; act.innerHTML = ''; draw(); $('h1', P).tabIndex = -1; $('h1', P).focus({ preventScroll: true }); scrollTo(0, 0);
    } else if (k === 'gone') { b.disabled = true; b.textContent = '刪除中…'; try { await CLOUD.leave(); news = ''; act.innerHTML = ''; draw(); $('.me-why', P).textContent = '帳號刪掉了，雲端的資料也一起刪掉了。'; scrollTo(0, 0) } catch (x) { $('p', act).textContent = why(x); b.disabled = false; b.textContent = '再試一次' } }
  });
  /* app.js 換到這一頁時呼叫 */
  async function open() { draw(); if (CLOUD.on || awake) return; awake = true; awake = await CLOUD.wake(); draw() }
  addEventListener('cloud', draw); setInterval(() => { if (!document.hidden && CLOUD.on && !CLOUD.state) $$('.me-say').forEach(e => { e.textContent = line() }) }, 3e4); draw();
  return { open };
})();
