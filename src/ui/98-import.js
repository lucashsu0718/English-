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
  function shell(name, label) {
    const b = document.createElement('div'); b.className = 'ses sheet'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-modal', 'true'); b.setAttribute('aria-label', label || name);
    b.innerHTML = `<header class="ses-top"><button type="button" class="ses-x" aria-label="關閉"></button><p class="sh-t">${esc(name)}</p></header><div class="sh-main"><div class="sh-in"></div></div><footer class="ses-act"></footer>`; $('.ses-x', b).addEventListener('click', LAYER.close); return b;
  }
  function open() {
    box = shell('匯入單字');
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
    $('.sh-main', box).innerHTML = `<div class="ses-end im-end" tabindex="-1"><h2>匯入好了。</h2><p>${[add && `新增 ${add} 個`, old && `更新 ${old} 個`].filter(Boolean).join('、')}，放在「${esc(D.name)}」。每天會和片語一起出現。</p>${$('.cd-home')?.hidden === false ? '<p>這些單字只存在這台裝置。iPhone 的 Safari 會把一陣子沒開的網站資料清掉，先把這一頁加到主畫面再匯入，或到「換手機、備份」存一份檔案。</p>' : ''}<div class="cd-set" data-k="${D.id}"><div class="cd-row"><span id="im-n">這一組每天新的</span><div class="step" role="group" aria-labelledby="im-n"><button type="button" data-step="-5" aria-label="少 5 個"></button><output></output><button type="button" data-step="5" aria-label="多 5 個"></button></div></div><p class="cd-plan"></p></div></div>`; $('.sh-main', box).scrollTop = 0;
    const act = $('.ses-act', box); act.innerHTML = '<button type="button" class="btn ghost im-back">回到單字卡</button><button type="button" class="btn im-study">開始背這一組</button>'; CARDS.unfold(D.id, false);
    $('.im-study', act).addEventListener('click', () => CARDS.start(D.id)); $('.im-back', act).addEventListener('click', () => { LAYER.close(); CARDS.unfold(D.id) }); $('.im-end', box).focus({ preventScroll: true });
  }

  /* ---------- 看全部的卡：查、改、加、刪 ---------- */
  const FIELDS = [['w', '英文', 2], ['p', '音標、詞性', 3], ['m', '中文', 4], ['e', '例句', 5], ['t', '例句翻譯', 6], ['x', '備註', 7]];
  function browse(k, q = '') {
    if (!CARDS.raw(k)) return; const b = shell(CARDS.raw(k).name, '看全部的卡'), main = $('.sh-in', b); let room = 100, edit = null;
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
