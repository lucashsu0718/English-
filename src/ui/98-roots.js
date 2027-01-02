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
