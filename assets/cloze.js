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
  const EXAM = Date.UTC(2027, 0, 22) / 864e5;            /* 116 學測第一天（臺灣時間）。換年度只要改這裡 */
  const TW = 288e5, DAY = 864e5, $ = (s, r = document) => r.querySelector(s), today = () => Math.floor((Date.now() + TW) / DAY);
  const PART2 = 17;                                     /* 第二篇的節數 */
  let drawn = -1;
  function count() {
    const d0 = today(); if (drawn === d0) return; drawn = d0;
    const left = EXAM - d0, big = $('.until .big'), plan = $('.until-plan'); if (!big) return;
    if (left > 0) {
      big.innerHTML = `再 <b>${left}</b> 天<wbr>學測。`;
      const days = Math.max(1, left - 3), per = Math.ceil(PART2 / days);
      plan.innerHTML = per <= 1 ? `第二篇有 ${PART2} 節。每天讀一節、做完那一節的練習，${PART2} 天讀完，考前還有 ${Math.max(0, left - PART2)} 天可以重做錯題本。` : `第二篇有 ${PART2} 節。每天讀 ${per} 節、做完練習，考前三天就只重做錯題本和看速查總表。`;
    } else if (left >= -2) { big.innerHTML = '今天考學測。<wbr>加油。'; plan.textContent = '英文考前，翻一下速查總表就好，不要再讀新的東西。' }
    else { big.innerHTML = '116 學測<wbr>考完了。'; plan.textContent = '辛苦了。這個網站會一直留著，之後想複習還是可以用。' }
  }
  function home() { Cloze.begin(); Cloze.wake(); count() }
  /* 各節開頭的進度：做了幾題 */
  function opener(id, n) {
    const art = $(`#s${id} .art`); if (!art) return; let f = 0, t = '';
    if (id === 'W') { const w = n.wrong; f = w ? Math.max(.06, 1 - w / 12) : 1; t = w ? `還有 <b>${w}</b> 題要重做` : '目前沒有錯題' }
    else if (n[id]) { const [a, b] = n[id]; f = a / b; t = !a ? `<b>${b}</b> 題練習` : a < b ? `做了 <b>${a}</b> / ${b} 題` : `<b>${b}</b> 題全部做完` }
    else return;
    if (!$('.meter', art)) art.innerHTML = '<span class="meter"><i></i></span><small></small>';
    $('.meter', art).style.setProperty('--f', f.toFixed(3)); $('small', art).innerHTML = t;
  }
  const atHome = () => document.body.classList.contains('at-home') && !document.hidden;
  setInterval(() => { if (atHome()) count() }, 6e4); document.addEventListener('visibilitychange', () => { if (atHome()) count() });
  return { home, opener };
})();
