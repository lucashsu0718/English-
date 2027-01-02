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
