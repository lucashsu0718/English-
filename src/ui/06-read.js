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
