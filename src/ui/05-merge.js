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
