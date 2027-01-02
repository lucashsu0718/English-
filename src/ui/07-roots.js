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
