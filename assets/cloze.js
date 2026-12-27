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
  /* 按鈕上的字：多久之後再出現 */
  const wait = (r, t) => r[0] === 2 ? (v => v < 60 ? v + ' 天' : Math.round(v / 30) + ' 個月')(r[1] - dayOf(t)) : Math.max(1, r[1] - minOf(t)) + ' 分';
  return { EXAM, WEEK, dayOf, minOf, hash, answer, wait };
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
  let drawn = -1;
  function count() {
    const d0 = today(); if (drawn === d0) return; drawn = d0;
    const left = EXAM - d0, big = $('.until .big'), plan = $('.until-plan'); if (!big) return;
    if (left > 0) {
      big.innerHTML = `再 <b>${left}</b> 天<wbr>學測。`;
      const days = Math.max(1, left - 3), per = Math.ceil(PART2 / days);
      const q = CARDS.daily || 20, wd = Math.ceil(CARDS.past / q), words = wd <= left - SRS.WEEK ? `片語每天背 ${q} 個新的，考過的 ${CARDS.past} 個 ${wd} 天背完。` : '片語先複習背過的，不用急著學新的。';
      plan.innerHTML = (per <= 1 ? `第二篇有 ${PART2} 節，每天讀一節、做完練習，${PART2} 天讀完。` : left > 3 ? `第二篇有 ${PART2} 節，每天讀 ${per} 節、做完練習，考前三天就只重做錯題本。` : '考前三天，重做錯題本、看速查總表就好。') + words;
    } else if (left >= -2) { big.innerHTML = '今天考學測。<wbr>加油。'; plan.textContent = '英文考前，翻一下速查總表就好，不要再讀新的東西。' }
    else { big.innerHTML = '116 學測<wbr>考完了。'; plan.textContent = '辛苦了。這個網站會一直留著，之後想複習還是可以用。' }
  }
  function home() { Cloze.begin(); Cloze.wake(); count() }
  /* 各節開頭的進度：做了幾題；片語那幾節是背過幾個 */
  function opener(id, n) {
    const art = $(`#s${id} .art`); if (!art) return; let f = 0, t = '';
    const ph = CARDS.part(id);
    if (ph) { const [a, b] = ph; f = a / b; t = !a ? `<b>${b}</b> 個片語` : a < b ? `背過 <b>${a}</b> / ${b} 個` : `<b>${b}</b> 個全部背過` }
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
/* 背片語：卡片、每天的份量、「背片語」那一頁（#sP），還有背的時候蓋住整個畫面的卡片。
   卡片的內容直接讀各節的片語清單（.ph>li，由 build.py 產生）；下次什麼時候再出現，由 05-srs.js 算。
   紀錄存在 localStorage 的 cloze-p，和作答紀錄分開。app.js 換頁時呼叫 CARDS.show()，按上一頁時先問 CARDS.popped()。 */
const CARDS = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = document.documentElement.dataset.key, MINE = KEY + '-p';
  const AHEAD = 20;                     /* 沒有別的卡時，20 分鐘內要出現的學習卡先拿出來，和 Anki 一樣 */
  const SOLID = 7;                      /* 間隔幾天以上算「記牢了」 */
  /* c 每張卡的紀錄、d 每天 [新的, 複習, 按重來]、x [哪一天, 多加幾個新的]、n 每天新的、s 先背哪些、f 卡片正面、a 自動唸、h 用過朗讀 */
  const mem = { c: {}, d: {}, x: [0, 0], n: 20, s: 'all', f: 'en', a: '0', h: 0 };
  const load = () => { try { Object.assign(mem, JSON.parse(localStorage.getItem(MINE))) } catch (e) { } }; load();
  const save = () => { try { localStorage.setItem(MINE, JSON.stringify(mem)) } catch (e) { } };
  const all = $$('.ph>li').map(el => ({ el, u: el.dataset.u, n: el.closest('main>section').id.slice(1), past: 'y' in el.dataset, w: $('.ph-w', el).innerHTML, m: $('.ph-m', el).innerHTML, e: $('.ph-e', el).innerHTML, t: $('.ph-t', el).innerHTML, x: $('.ph-n', el)?.innerHTML || '', y: $$('.ph-y', el).map(y => y.outerHTML).join(''), s: el.dataset.s?.split(' ') || [] }));
  /* 新卡的順序：考過的先。同一批裡打散，長得像的才不會連著出現、互相干擾 */
  const order = [...all].sort((a, b) => b.past - a.past || SRS.hash(a.u) - SRS.hash(b.u)), of = n => all.filter(c => c.n === n), decks = [...new Set(all.map(c => c.n))];
  const rec = c => mem.c[c.u], today = () => SRS.dayOf(Date.now());
  const kind = c => { const r = rec(c); return !r ? 'x' : r[0] === 9 || (r[0] === 2 && r[2] >= SOLID) ? 'k' : r[0] === 2 ? 'r' : 'l' };      /* k 記牢了、r 複習中、l 學習中、x 還沒背 */
  const been = c => { const r = rec(c); return !!r && r[0] !== 1 };                                                                             /* 背過：學會過至少一次 */
  const quota = d => Math.max(0, mem.n + (mem.x[0] === d ? mem.x[1] : 0) - (mem.d[d]?.[0] || 0));                                               /* 今天還能拿幾個新的 */
  const date = d => { const x = new Date(d * 864e5); return `${x.getUTCMonth() + 1} 月 ${x.getUTCDate()} 日` };

  /* 三疊：L 學習中、R 今天要複習、N 新的。s 是節次；空的是全部（「只背考過的」只管新卡，學過的到期一定要複習） */
  function piles(s) {
    const t = Date.now(), d = SRS.dayOf(t), m = SRS.minOf(t), L = [], R = [], N = [];
    for (const c of order) {
      if (s && c.n !== s) continue; const r = rec(c);
      if (!r) { if (s || mem.s === 'all' || c.past) N.push(c) } else if (r[0] === 1 || r[0] === 3) L.push(c); else if (r[0] === 2 && r[1] <= d) R.push(c);
    }
    L.sort((a, b) => rec(a)[1] - rec(b)[1]); R.sort((a, b) => rec(a)[1] - rec(b)[1] || SRS.hash(a.u, d) - SRS.hash(b.u, d)); return { d, m, L, R, N };
  }
  const due = (d, exact) => all.filter(c => { const r = rec(c); return r && r[0] === 2 && (exact ? r[1] === d : r[1] <= d) }).length;

  /* ---------- 唸出來：播做好的語音檔（assets/say/，代號在 data-s，由 src/say.py 產生） ----------
     不用裝置內建的語音，是因為 iPhone 開著靜音時 Safari 的內建語音不會出聲；語音檔算媒體聲音，不受影響。讀不到檔案時才退回內建語音 */
  const player = new Audio(), speech = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window, file = (c, k) => c.s.length ? `assets/say/${c.s[k === 'w' ? 0 : 1]}.mp3` : ''; let on = '', utter;
  const mark = k => { on = k; if (ses) $$('[data-say]', ses.box).forEach(b => b.classList.toggle('on', b.dataset.say === on)) };      /* 正在唸的那顆喇叭會動 */
  const hush = () => { player.pause(); if (speech && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel(); mark('') };
  function builtin(h) {
    if (!speech) return; const b = document.createElement('i'); b.innerHTML = h; const t = b.textContent.replace(/…/g, ' ').replace(/\s+V(-ing)?$/, '').replace(/\bsb\b/g, 'somebody').replace(/\s+/g, ' ').trim();
    try { utter = new SpeechSynthesisUtterance(t); utter.lang = 'en-US'; utter.rate = .9; utter.onend = utter.onerror = () => mark(''); speechSynthesis.resume(); speechSynthesis.speak(utter) } catch (e) { }
  }
  function speak(c, k) {      /* 一定要在按下去的當下呼叫：手機瀏覽器只准手指碰出來的聲音 */
    hush(); const url = file(c, k); if (!mem.h) { mem.h = 1; save(); warm(c) } mark(k); if (!url) return builtin(c[k]);
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) { }      /* 告訴 iPhone 這是媒體聲音，不是提示音 */
    if (player.src.endsWith(url) && !player.error) player.currentTime = 0; else player.src = url;
    player.play()?.catch(e => { if (e.name === 'AbortError') return; mark(''); if (e.name === 'NotAllowedError') return; mark(k); builtin(c[k]); toast(navigator.onLine === false ? '現在沒有網路，這一個還沒存下來。' : '讀不到聲音檔，再按一次試試。') });
  }
  ['ended', 'pause', 'error'].forEach(t => player.addEventListener(t, () => { if ((player.paused || t === 'error') && !(speech && (speechSynthesis.speaking || speechSynthesis.pending))) mark('') }));      /* pause 會晚一點才到：那時已經在唸下一段的話，不要把它的動畫關掉 */
  /* 用過朗讀之後，先把這一張和接下來幾張的聲音拿好，按下去才會馬上唸；sw.js 會把它們存起來，沒有網路也能播 */
  const got = new Set(); function warm(...cs) { if (mem.h || mem.a === '1') cs.forEach(c => ['w', 'e'].forEach(k => { const u = file(c, k); if (u && !got.has(u)) { got.add(u); fetch(u).then(r => r.ok ? r.arrayBuffer() : got.delete(u)).catch(() => got.delete(u)) } })) }
  const sayBtn = (c, k, name) => c.s.length || speech ? `<button type="button" class="say-b" data-say="${k}" aria-label="${name}"></button>` : '';

  /* ---------- 卡片的正面與背面 ---------- */
  const hint = w => w.replace(/[A-Za-z]+(?:'s)?(?:-ing)?/g, x => /^(V|V-ing|sb|one's)$/.test(x) ? x : `<span class="fc-l">${x[0]}${'<i></i>'.repeat(x.replace(/'s$/, '').length - 1)}</span>`);      /* 中文 → 英文：只給每個字的第一個字母 */
  const holes = e => e.replace(/<mark>(.*?)<\/mark>/g, (_, x) => `<span class="blank e" style="min-width:${Math.max(2.4, x.length * .52).toFixed(1)}em"></span>`);
  function face(c, f, open) {
    const w = `<p class="fc-w en">${c.w}${sayBtn(c, 'w', '唸片語')}</p>`, y = c.y ? `<p class="fc-y">${c.y}</p>` : '', m = `<p class="fc-m">${c.m}</p>`, t = `<p class="fc-t">${c.t}</p>`, x = c.x ? `<p class="fc-x">${c.x}</p>` : '', e = `<p class="fc-e en">${c.e}${sayBtn(c, 'e', '唸例句')}</p>`;
    const [q, a] = f === 'zh' ? [m + (open ? '' : `<p class="fc-h en" aria-label="開頭的字母">${hint(c.w)}</p>`), w + y + e + t + x] : f === 'cz' ? [(open ? e : `<p class="fc-e en">${holes(c.e)}</p>`) + t, w + y + m + x] : [w, y + m + e + t + x];
    return `<div class="fc fc-${f}"><div class="fc-q">${q}</div>${open ? `<div class="fc-a">${a}<p class="fc-s">第 ${c.n} 節　${$('#s' + c.n).dataset.t}</p></div>` : ''}</div>`;
  }

  /* ---------- 背的時候：蓋住整個畫面 ----------
     打開時在瀏覽紀錄裡多放一筆，手機按「返回」就是結束，不會離開這一頁 */
  let ses = null, leaving = false; const behind = () => [$('main'), $('.bar')];
  function start(s = '') {
    if (ses) return; load(); const d = today(), box = document.createElement('div'); box.className = 'ses'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '背片語');
    box.innerHTML = '<header class="ses-top"><button type="button" class="ses-x" aria-label="結束"></button><p class="ses-n"></p><button type="button" class="ses-u" aria-label="回到上一張" disabled></button><i class="ses-p"></i></header><div class="ses-card" aria-live="polite"></div><footer class="ses-act"></footer>';
    ses = { box, s, left: s ? Math.max(quota(d), 10) : quota(d), mix: 0, n: 0, fresh: 0, seen: 0, again: new Map(), undo: [], from: document.activeElement, y: scrollY };
    document.body.append(box); behind().forEach(e => e.inert = true); document.body.style.overflow = 'hidden';
    try { history.pushState({ ...history.state, run: 1 }, '') } catch (e) { }
    $('.ses-x', box).addEventListener('click', close); $('.ses-u', box).addEventListener('click', undo);
    box.addEventListener('click', e => { if (!ses) return; const b = e.target.closest('[data-say]'); if (b) { e.stopPropagation(); speak(ses.c, b.dataset.say); return } if (ses.stage === 'front' && e.target.closest('.ses-card')) flip() });
    ask();
  }
  function hide() {
    const { box, from, y } = ses; hush(); ses = null; box.classList.add('out'); setTimeout(() => box.remove(), Cloze.still.matches ? 0 : 260); behind().forEach(e => e.inert = false); document.body.style.overflow = '';
    refresh(); if (Math.abs(scrollY - y) > 1) scrollTo(0, y); if (from?.isConnected) from.focus({ preventScroll: true });
  }
  function close() { if (!ses) return; const back = history.state?.run; hide(); if (back) { leaving = true; history.back() } }
  const popped = () => { if (ses) { hide(); return true } if (leaving) { leaving = false; return true } return false };

  /* 下一張：到時間的學習卡 → 新的和複習照比例穿插 → 快到時間的學習卡 */
  function pick() {
    const p = piles(ses.s), nl = Math.min(p.N.length, ses.left), l = p.L[0]; ses.count = [nl, p.L.length, p.R.length];
    if (l && rec(l)[1] <= p.m) return l;
    if (nl || p.R.length) { if (!p.R.length) return p.N[0]; ses.mix += nl / (nl + p.R.length); if (ses.mix >= 1) { ses.mix--; return p.N[0] } return p.R[0] }
    return l && rec(l)[1] <= p.m + AHEAD ? l : null;
  }
  function draw(open) {
    const { box, c, count } = ses, on = !c ? -1 : !rec(c) ? 0 : rec(c)[0] === 2 ? 2 : 1, left = count[0] + count[1] + count[2];
    $('.ses-n', box).innerHTML = ['新的', '學習中', '複習'].map((t, i) => `<span class="${'nlr'[i]}${i === on ? ' on' : ''}"><b class="num">${count[i]}</b>${t}</span>`).join(''); $('.ses-p', box).style.setProperty('--f', (ses.n / Math.max(1, ses.n + left)).toFixed(3)); $('.ses-u', box).disabled = !ses.undo.length;
    const card = $('.ses-card', box), was = open && $('.fc-q', card)?.getBoundingClientRect().top; card.innerHTML = face(c, mem.f, open); card.scrollTop = 0; mark(on);
    if (open && !Cloze.still.matches) { const q = $('.fc-q', card), dy = was - q.getBoundingClientRect().top; q.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.22,.61,.21,1)' }) }      /* 翻面時，正面的字滑到上面，答案在下面出現 */
  }
  function ask(c = pick()) {
    hush(); if (!c) return end(); ses.c = c; ses.stage = 'front'; draw(false); { const p = piles(ses.s); warm(c, ...p.N.slice(0, 2), ...p.R.slice(0, 2)) } const act = $('.ses-act', ses.box);
    act.innerHTML = `${rec(c) ? '' : '<button type="button" class="ses-k">早就會了，不用背</button>'}<button type="button" class="btn ses-go">顯示答案</button>`;
    $('.ses-go', act).addEventListener('click', flip); $('.ses-k', act)?.addEventListener('click', known); $('.ses-go', act).focus({ preventScroll: true });
  }
  function flip() {
    if (ses.stage !== 'front') return; const { c, box } = ses, t = Date.now(), act = $('.ses-act', box); ses.stage = 'back'; draw(true);
    act.innerHTML = '<div class="ses-g">' + ['重來', '困難', '良好', '簡單'].map((n, i) => `<button type="button" class="g${i + 1}" data-g="${i + 1}"><small>${SRS.wait(SRS.answer(rec(c), i + 1, t, c.u), t)}</small><b>${n}</b></button>`).join('') + '</div>';
    $$('[data-g]', act).forEach(b => b.addEventListener('click', () => press(+b.dataset.g))); $('.g3', act).focus({ preventScroll: true }); if (mem.a === '1') speak(c, 'w');
  }
  function toast(t) { if (!ses) return; $('.ses-msg', ses.box)?.remove(); const m = document.createElement('p'); m.className = 'ses-msg'; m.setAttribute('role', 'status'); m.textContent = t; ses.box.append(m); setTimeout(() => m.remove(), 4000) }
  /* 按下之前先記住，才能回到上一張 */
  const note = d => ses.undo.push({ c: ses.c, r: rec(ses.c), d, day: mem.d[d] && [...mem.d[d]], left: ses.left, mix: ses.mix, n: ses.n, fresh: ses.fresh, seen: ses.seen, again: new Map(ses.again) });
  function press(g) {
    if (ses.stage !== 'back') return; const c = ses.c, t = Date.now(), d = SRS.dayOf(t), r = rec(c); note(d);
    if (!Object.keys(mem.c).length) navigator.storage?.persist?.().catch(() => { });      /* 第一張：請瀏覽器把紀錄留久一點 */
    const day = mem.d[d] ??= [0, 0, 0]; mem.c[c.u] = SRS.answer(r, g, t, c.u);
    if (!r) { day[0]++; ses.left--; ses.fresh++ } else if (r[0] === 2) { day[1]++; ses.seen++ } if (g === 1) { day[2]++; ses.again.set(c.u, (ses.again.get(c.u) || 0) + 1) }
    ses.n++; for (const k in mem.d) if (k < d - 60) delete mem.d[k]; save(); ask();
  }
  function known() { note(today()); mem.c[ses.c.u] = [9, 0, 0, 250, 0, 0, 0]; save(); ask() }
  function undo() {
    const u = ses.undo.pop(); if (!u) return; if (u.r) mem.c[u.c.u] = u.r; else delete mem.c[u.c.u]; if (u.day) mem.d[u.d] = u.day; else delete mem.d[u.d];
    for (const k of ['left', 'mix', 'n', 'fresh', 'seen', 'again']) ses[k] = u[k]; save(); const p = piles(ses.s); ses.count = [Math.min(p.N.length, ses.left), p.L.length, p.R.length]; ask(u.c);
  }
  function end() {
    const { box, s, n, fresh, seen, again } = ses, p = piles(s), more = p.N.length, d = p.d, tom = due(d + 1), hard = [...again].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([u]) => all.find(c => c.u === u)); ses.stage = 'end'; ses.c = null; ses.count = [0, 0, 0];
    $('.ses-n', box).innerHTML = ''; $('.ses-p', box).style.setProperty('--f', 1); $('.ses-u', box).disabled = !ses.undo.length;
    $('.ses-card', box).innerHTML = `<div class="ses-end"><h2>${!s ? '今天背完了。' : more ? '這一輪背完了。' : '這一節背完了。'}</h2><p>${n ? [fresh && `新的 ${fresh} 個`, seen && `複習 ${seen} 個`].filter(Boolean).join('、') + (fresh || seen ? '，' : '') + `一共翻了 ${n} 次卡片。` : '現在沒有要背的。'}${tom ? `明天有 ${tom} 個要複習。` : ''}</p>${hard.length ? `<h3>剛才按過重來的</h3><ul>${hard.map(c => `<li><b class="en">${c.w}</b><span>${c.m}</span></li>`).join('')}</ul>` : ''}</div>`; $('.ses-card', box).scrollTop = 0;
    const act = $('.ses-act', box); act.innerHTML = `${more ? '<button type="button" class="btn ghost ses-more">再背 10 個新的</button>' : ''}<button type="button" class="btn ses-ok">先到這裡</button>`;
    $('.ses-ok', act).addEventListener('click', close); $('.ses-more', act)?.addEventListener('click', () => { extra(10); ses.left = 10; ask() }); $('.ses-ok', act).focus({ preventScroll: true });
  }
  function extra(k) { const d = today(), used = mem.d[d]?.[0] || 0; mem.x = [d, Math.max(used - mem.n, mem.x[0] === d ? mem.x[1] : 0) + k]; save() }
  addEventListener('keydown', e => {
    if (!ses || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(), at = document.activeElement, go = k === ' ' || k === 'enter';
    if (k === 'escape') { e.stopImmediatePropagation(); close() }
    else if (k === 'u' || k === 'z') undo();
    else if (k === 'r' && ses.c && (ses.stage === 'back' || mem.f === 'en')) speak(ses.c, 'w');
    else if (ses.stage === 'back' && /^[1-4]$/.test(k)) press(+k);
    else if (go && !at?.closest?.('.ses button')) { e.preventDefault(); if (ses.stage === 'front') flip(); else if (ses.stage === 'back') press(3) }      /* 焦點在按鈕上時，交給那顆按鈕 */
  }, true);

  /* ---------- 各節的進度、導覽列上的數字 ---------- */
  function tally() {
    for (const n of decks) { const a = of(n), k = a.filter(been).length; $$(`.pg[data-p="${n}"]`).forEach(x => { if (x.classList.contains('lv')) x.style.setProperty('--f', (k / a.length).toFixed(3)); else x.textContent = `${k}/${a.length}`; x.setAttribute('aria-label', `背過 ${k} 個，共 ${a.length} 個`) }) }
    const p = piles(''), begun = Object.keys(mem.c).length > 0, sum = Math.min(p.N.length, quota(p.d)) + p.L.length + p.R.length;
    $$('.pg[data-p="now"]').forEach(x => x.textContent = begun && sum ? `今天 ${sum} 個` : ''); $$('.pg[data-p="bar"]').forEach(x => { x.textContent = begun && sum ? sum : ''; x.setAttribute('aria-label', begun && sum ? `今天還有 ${sum} 個` : '') });
  }
  /* 各節開頭用的：背過幾個、一共幾個。P 是全部 */
  const part = id => { const a = id === 'P' ? all : of(id); return a.length ? [a.filter(been).length, a.length] : null };
  const when = c => { const r = rec(c); if (!r) return ''; if (r[0] === 9) return '早就會了'; if (r[0] !== 2) return '學習中'; const k = r[1] - today(); return k <= 0 ? '今天複習' : k === 1 ? '明天複習' : k + ' 天後複習' };
  function list(id) { of(id).forEach(c => { const t = when(c); let p = $('.ph-k', c.el); if (!t) return p?.remove(); if (!p) { p = document.createElement('p'); p.className = 'ph-k'; c.el.append(p) } p.textContent = t; p.dataset.k = kind(c) }) }

  /* ---------- 「背片語」那一頁 ---------- */
  function plan(d) {
    const q = mem.n, first = quota(d), left = all.filter(c => !rec(c)), a = left.filter(c => c.past).length, b = left.length, el = $('.cd-plan'), last = SRS.EXAM - SRS.WEEK - 1;      /* last：考前一週的前一天 */
    const fin = k => k <= first ? d : d + Math.ceil((k - first) / q); el.innerHTML = '';
    if (!b) { el.textContent = `${all.length} 個都背過了，接下來只要複習。`; return } if (!q) { el.textContent = '不學新的，每天只複習到期的。'; return }
    const goal = mem.s === 'past' ? a : b; el.textContent = (a ? `考過的還有 ${a} 個，${fin(a) === d ? '今天就能背完' : date(fin(a)) + '背完'}` : '考過的都背過了') + (mem.s === 'all' && b > a ? `；全部還有 ${b} 個，${date(fin(b))}背完。` : '。');
    const tip = (t, k, set) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = k; x.addEventListener('click', () => { Object.assign(mem, set); save(); page(); tally() }); el.append(' ' + t, x) };
    if (d > last && d < SRS.EXAM) return tip('考前最後一週，時間留給複習比較划算。', '新的先停', { n: 0 });
    if (d <= last && fin(goal) > last) {
      const need = Math.ceil((goal - first) / Math.max(1, last - d) / 5) * 5;
      if (need <= 60) tip(`想在 ${date(last + 1)}（考前一週）以前背完，每天要 ${need} 個。`, `改成每天 ${need} 個`, { n: need });
      else if (mem.s === 'all') tip('考前背不完全部，先把考過的背熟。', '只背考過的', { s: 'past' });
    }
  }
  function page() {
    const P = $('#sP'), p = piles(''), n = Math.min(p.N.length, quota(p.d)), sum = n + p.L.length + p.R.length, log = mem.d[p.d], begun = Object.keys(mem.c).length > 0, go = $('.cd-go', P), tom = due(p.d + 1);
    $$('.cd-now dd', P).forEach((x, i) => x.textContent = [n, p.L.length, p.R.length][i]);
    go.hidden = !sum && !p.N.length; go.classList.toggle('ghost', !sum); go.textContent = sum ? (log ? '繼續背' : '開始背') : '再背 10 個新的'; go.dataset.more = sum ? '' : 1;
    $('.cd-say', P).textContent = !begun ? '看到片語，先自己想意思，再翻面對答案。' : !sum ? `今天背完了。${tom ? `明天有 ${tom} 個要複習。` : ''}` : log ? `今天學了 ${log[0]} 個新的，複習了 ${log[1]} 個。` : '';
    $('.cd-home', P).hidden = !(/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) || navigator.standalone || matchMedia('(display-mode:standalone)').matches;
    $('.step output', P).textContent = mem.n; $('[data-step="-5"]', P).disabled = mem.n <= 0; $('[data-step="5"]', P).disabled = mem.n >= 100; $$('.seg[data-set]', P).forEach(g => $$('button', g).forEach(b => b.setAttribute('aria-pressed', String(mem[g.dataset.set] === b.dataset.v)))); plan(p.d);
    const k = { k: 0, r: 0, l: 0, x: 0 }; all.forEach(c => k[kind(c)]++); const bar = $('.cd-bar', P); for (const i in k) { const b = $('i.' + i, bar); if (b) { b.style.flexGrow = k[i]; b.hidden = !k[i] } $(`.cd-key .${i} b`, P).textContent = k[i] } bar.style.setProperty('--x', k.x); bar.setAttribute('aria-label', `記牢了 ${k.k} 個，複習中 ${k.r} 個，學習中 ${k.l} 個，還沒背 ${k.x} 個`);
    const w = [...Array(7)].map((_, i) => i ? due(p.d + i, true) : p.L.length + p.R.length), top = Math.max(...w); $('.cd-week', P).hidden = !top;
    $('.cd-week ol', P).innerHTML = w.map((v, i) => `<li style="--h:${(v / (top || 1)).toFixed(3)}"><b class="num">${v}</b><i></i><span>${i === 0 ? '今天' : i === 1 ? '明天' : '週' + '日一二三四五六'[(p.d + i + 4) % 7]}</span></li>`).join('');
    const hard = all.filter(c => rec(c)?.[6] >= 2 && rec(c)[0] !== 9).sort((a, b) => rec(b)[6] - rec(a)[6]).slice(0, 8); $('.cd-hard', P).hidden = !hard.length;
    $('.cd-hard ul', P).innerHTML = hard.map(c => `<li><a href="#s${c.n}" data-go="${c.n}"><b class="en">${c.w}</b><span>${c.m}</span><small>忘了 ${rec(c)[6]} 次</small></a></li>`).join('');
    $$('.cd-decks>li', P).forEach(li => { const a = of(li.dataset.n), b = a.filter(been).length, r = a.filter(c => { const x = rec(c); return x && (x[0] === 1 || x[0] === 3 || (x[0] === 2 && x[1] <= p.d)) }).length; $('.c', li).innerHTML = `${r ? `<em>${r} 個到期</em>` : ''}<span class="num">${b}/${a.length}</span>`; li.style.setProperty('--f', (b / a.length).toFixed(3)) });
    const off = all.filter(c => rec(c)?.[0] === 9); $('.cd-off', P).hidden = !off.length; $('.cd-off ul', P).innerHTML = off.map(c => `<li><b class="en">${c.w}</b><button type="button" data-back="${c.u}">放回去背</button></li>`).join('');
    clear(begun);
  }
  function clear(begun) {
    const c = $('.cd-clr'); c.innerHTML = ''; if (!begun) return; const btn = (t, f, k = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.className = k; b.addEventListener('click', f); c.append(b) };
    btn('清除背片語的紀錄', () => { c.innerHTML = '<span>清除後，每一個都會變回還沒背。</span>'; btn('確定清除', () => { mem.c = {}; mem.d = {}; mem.x = [0, 0]; save(); refresh() }, 'bad'); btn('先不要', page) });
  }

  /* ---------- 備份碼：背片語的進度加上練習的作答紀錄。能壓縮就壓縮（C1.），不能就原樣（C0.） ---------- */
  const b64 = { to: a => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s) }, from: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)) };
  const pipe = async (a, s) => new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(s)).arrayBuffer());
  async function pack() {
    const a = new TextEncoder().encode(JSON.stringify({ q: JSON.parse(localStorage.getItem(KEY)) || {}, p: mem }));
    try { return 'C1.' + b64.to(await pipe(a, new CompressionStream('deflate-raw'))) } catch (e) { return 'C0.' + b64.to(a) }
  }
  async function unpack(s) {
    s = s.replace(/\s+/g, ''); const m = s.match(/^(C[01])\.([A-Za-z0-9+/=]+)$/); if (!m) throw Error('這不是備份碼。要整串貼上，開頭是 C1. 或 C0.。'); let a, o;
    try { a = b64.from(m[2]) } catch (e) { throw Error('備份碼不完整，重新複製一次試試。') }
    if (m[1] === 'C1') { if (!('DecompressionStream' in window)) throw Error('這個瀏覽器太舊，打不開這串備份碼。更新系統之後再試。'); try { a = await pipe(a, new DecompressionStream('deflate-raw')) } catch (e) { throw Error('備份碼不完整，重新複製一次試試。') } }
    try { o = JSON.parse(new TextDecoder().decode(a)) } catch (e) { throw Error('備份碼不完整，重新複製一次試試。') }
    const c = o?.p?.c; if (!c || typeof c !== 'object' || !Object.values(c).every(r => Array.isArray(r) && r.length === 7 && r.every(Number.isFinite))) throw Error('備份碼的內容不對，讀不出進度。'); return o;
  }
  async function copy() {
    const out = $('.cd-out'), s = await pack(); try { await navigator.clipboard.writeText(s); out.innerHTML = '<p>複製好了。貼到備忘錄存起來，或直接到新的地方貼上。</p>' }
    catch (e) { out.innerHTML = '<p>這個瀏覽器不能自動複製。長按下面的文字，全選之後複製。</p><textarea readonly rows="4" aria-label="備份碼"></textarea>'; const t = $('textarea', out); t.value = s; t.focus(); t.select() }
  }
  function paste() {
    const out = $('.cd-out'); out.innerHTML = '<textarea rows="4" aria-label="貼上備份碼" placeholder="把整串備份碼貼在這裡" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea><p class="cd-msg"></p><p class="cd-do"><button type="button" class="btn">讀取</button><button type="button" class="btn ghost">取消</button></p>';
    const t = $('textarea', out), msg = $('.cd-msg', out), [ok, no] = $$('.cd-do button', out); let data; t.focus(); no.addEventListener('click', () => { out.innerHTML = '' }); t.addEventListener('input', () => { data = null; ok.textContent = '讀取' });
    ok.addEventListener('click', async () => {
      if (data) { try { localStorage.setItem(KEY, JSON.stringify(data.q || {})); localStorage.setItem(MINE, JSON.stringify(data.p)); location.reload() } catch (e) { msg.textContent = '這個瀏覽器不讓網站存資料，沒有還原。' } return }
      try { data = await unpack(t.value); msg.textContent = `這串裡面有 ${Object.keys(data.p.c).length} 個背過的片語、${Object.keys(data.q?.q || {}).length} 題作答紀錄。還原之後，這台裝置現在的紀錄會換成這些。`; ok.textContent = '確定還原' } catch (e) { msg.textContent = e.message }
    });
  }

  /* ---------- 按鈕 ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (b && !ses) {
      const d = b.dataset;
      if (b.matches('.cd-go')) { if (d.more) extra(10); start() }
      else if (d.deck) start(d.deck);
      else if (d.step) { mem.n = Math.min(100, Math.max(0, mem.n + +d.step)); save(); page(); tally() }
      else if (d.v && b.closest('[data-set]')) { mem[b.closest('[data-set]').dataset.set] = d.v; save(); page(); tally() }
      else if (d.do === 'copy') copy(); else if (d.do === 'paste') paste();
      else if (d.back) { delete mem.c[d.back]; save(); refresh() }
      else if ('see' in d) { const s = b.closest('section'); s.dataset.see = d.see; $$('[data-see]', b.parentNode).forEach(x => x.setAttribute('aria-pressed', String(x === b))); $$('.ph>.peek', s).forEach(x => x.classList.remove('peek')); const t = $('.ph-tip span', s); if (t) t.hidden = !d.see }
    }
    const li = e.target.closest('.ph>li'); if (li && li.closest('section').dataset.see) li.classList.toggle('peek');      /* 遮住的時候，按一下那一條就露出來 */
  });

  /* ---------- 給 app.js 用的 ---------- */
  let cur = ''; const show = id => { cur = id; if (id === 'P') page(); else list(id) };
  const refresh = () => { tally(); if (!cur) return; show(cur); if (part(cur)) COVER.opener(cur) };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !ses) { load(); refresh() } });      /* 可能在另一個分頁背過了，先讀最新的 */
  addEventListener('storage', e => { if (e.key === MINE && !ses) { load(); refresh() } });
  tally();
  return { show, part, popped, start, total: all.length, past: all.filter(c => c.past).length, get daily() { return mem.n } };
})();
