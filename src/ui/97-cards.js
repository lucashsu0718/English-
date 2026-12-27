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
