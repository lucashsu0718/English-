/* 兩台裝置合在一起的規則。用法：node tests/merge.mjs */
import fs from 'node:fs'; import assert from 'node:assert/strict';
const src = f => fs.readFileSync(new URL('../src/ui/' + f, import.meta.url), 'utf8');
const { MERGE, SRS } = new Function(src('05-merge.js') + src('05-srs.js') + 'return { MERGE, SRS }')();
let n = 0; const ok = (name, f) => { f(); n++ }, copy = x => JSON.parse(JSON.stringify(x));
const C = (o = {}) => ({ c: {}, d: {}, g: {}, n: 20, x: [0, 0], t: [0, 0], s: 'all', f: 'en', a: '0', o: 'r', gone: 0, ...o }), Z = (o = {}) => ({ q: {}, c: {}, last: '', ...o }), S = (o = {}) => ({ quiz: Z(), cards: C(), run: null, decks: {}, ...o });
const D = (id, words, o = {}) => ({ id, name: '牌組', at: 1, up: 1, g: [''], c: words.map(w => [`${id}.${SRS.hash(w).toString(36)}`, 0, w, '', w + '的意思', '', '', '']), ...o }), W = X => X.c.map(c => c[2]);
ok('只有一邊改過，就用改過的那一邊；刪掉也算改過', () => {
  const b = C({ c: { a: [2, 5, 1, 250, 0, 3, 0], b: [2, 5, 1, 250, 0, 3, 0], e: [2, 9, 3, 250, 0, 4, 0] } }), m = copy(b), t = copy(b); m.c.a = [2, 9, 4, 250, 0, 4, 0]; delete m.c.e; t.c.b = [3, 99, 1, 230, 0, 4, 1]; t.c.z = [1, 9, 0, 250, 0, 1, 0];
  assert.deepEqual(MERGE.cards(b, m, t).c, { a: m.c.a, b: t.c.b, z: t.c.z });
});
ok('回到上一張：次數變少也算改過，不會被舊的蓋回去', () => { const b = C({ c: { a: [2, 9, 4, 250, 0, 5, 0] } }), m = C({ c: { a: [2, 5, 1, 250, 0, 4, 0] } }); assert.deepEqual(MERGE.cards(b, m, copy(b)).c, m.c); assert.deepEqual(MERGE.cards(b, copy(b), m).c, m.c) });
ok('同一張卡兩邊都背過：留次數多的，哪一邊先同步都一樣', () => { const b = C({ c: { a: [2, 5, 1, 250, 0, 3, 0] } }), x = C({ c: { a: [2, 9, 4, 250, 0, 4, 0] } }), y = C({ c: { a: [2, 20, 12, 250, 0, 6, 0] } }); assert.deepEqual(MERGE.cards(b, x, y).c, y.c); assert.deepEqual(MERGE.cards(b, y, x).c, y.c) });
ok('次數一樣：留比較快要複習的', () => { const x = C({ c: { a: [2, 9, 4, 250, 0, 4, 0] } }), y = C({ c: { a: [2, 7, 4, 250, 0, 4, 0] } }); assert.deepEqual(MERGE.cards(null, x, y).c, y.c); assert.deepEqual(MERGE.cards(null, y, x).c, y.c) });
ok('一邊清除進度、另一邊又背了幾張：背的那幾張留著', () => { const b = C({ c: { a: [2, 5, 1, 250, 0, 3, 0], b: [2, 5, 1, 250, 0, 3, 0] } }), m = C(), t = copy(b); t.c.a = [2, 9, 4, 250, 0, 4, 0]; assert.deepEqual(MERGE.cards(b, m, t).c, { a: t.c.a }) });
ok('每天的次數：兩台各自多的加起來；第一次接上取多的，不會變兩倍', () => {
  const b = C({ d: { 9: [5, 2, 1] } }), m = C({ d: { 9: [8, 2, 1], 10: [1, 0, 0] } }), t = C({ d: { 9: [5, 6, 2], 10: [2, 1, 0] } }); assert.deepEqual(MERGE.cards(b, m, t).d, { 9: [8, 6, 2], 10: [3, 1, 0] }); assert.deepEqual(MERGE.cards(null, m, m).d, m.d); assert.deepEqual(MERGE.cards(null, m, t).d, { 9: [8, 6, 2], 10: [2, 1, 0] });
});
ok('今天拿了幾個新的：同一天相加，不同天用新的那天', () => { const b = C({ t: [9, 4] }); assert.deepEqual(MERGE.cards(b, C({ t: [9, 10] }), C({ t: [9, 7] })).t, [9, 13]); assert.deepEqual(MERGE.cards(b, C({ t: [10, 3] }), C({ t: [9, 7] })).t, [10, 3]); assert.deepEqual(MERGE.cards(b, C({ t: [10, 3] }), C({ t: [10, 2] })).t, [10, 5]) });
ok('設定：只有一邊改過用那一邊；第一次接上用帳號裡的', () => { const b = C(), m = C({ n: 30 }), t = C({ f: 'zh' }); assert.deepEqual([MERGE.cards(b, m, t).n, MERGE.cards(b, m, t).f], [30, 'zh']); assert.deepEqual([MERGE.cards(null, C(), C({ n: 35, s: 'past' })).n, MERGE.cards(null, C(), C({ n: 35, s: 'past' })).s], [35, 'past']) });
ok('以後多了新的設定，舊的紀錄沒有那一格也沒關係', () => { const b = C(), m = C({ o: 'o', w: 'g' }), t = C(); delete b.o; delete t.o; for (const r of [MERGE.cards(b, m, t), MERGE.cards(b, t, m)]) assert.deepEqual([r.o, r.w], ['o', 'g']); assert.equal(MERGE.cards({ ...m }, { ...m, w: 'o' }, { ...m }).w, 'o') });
ok('作答：第一次接上，有一邊答錯就留在錯題本', () => { const r = MERGE.quiz(null, Z({ q: { a: { s: 'A', r: 1 }, b: { s: 'B', r: 0 }, c: { s: 'C', r: 1 } } }), Z({ q: { a: { s: 'B', r: 0 }, b: { s: 'A', r: 1 }, d: { s: '', r: 2 } }, last: '5' })); assert.deepEqual([r.q.a.r, r.q.b.r, r.q.c.r, r.q.d.r, r.last], [0, 0, 1, 2, '5']) });
ok('作答：重做答對了，錯題就離開', () => { const b = Z({ q: { a: { s: 'B', r: 0 } } }), m = Z({ q: { a: { s: 'A', r: 1 } } }); assert.equal(MERGE.quiz(b, m, copy(b)).q.a.r, 1); assert.equal(MERGE.quiz(b, copy(b), m).q.a.r, 1); assert.deepEqual(MERGE.quiz(b, Z(), copy(b)).q, {}) });
ok('欄位的順序不一樣，不算改過', () => { const b = Z({ q: { a: { r: 0, s: 'A' } } }), m = Z({ q: { a: { s: 'A', r: 0 } } }), t = Z({ q: { a: { r: 1, s: 'B' } } }); assert.equal(MERGE.quiz(b, m, t).q.a.r, 1); assert.equal(MERGE.quiz(b, t, m).q.a.r, 1); const R = { s: '', t: 'x', n: 2, q: ['a', 'b'], bad: [] }, S1 = S({ run: R }), S2 = S({ run: { bad: [], n: 2, q: ['a', 'b'], s: '', t: 'x' } }); assert.equal(MERGE.all(S2, S1, S({ run: { ...R, q: ['b'] } })).run.q.length, 1) });
ok('匯入的單字：各自新增、刪除、改，全部都留', () => {
  const b = D('k', ['a', 'b', 'c', 'd']), m = copy(b), t = copy(b); m.up = 5; m.c[0][4] = '改過的 a'; m.c.splice(1, 1); m.c.unshift(D('k', ['x']).c[0]); t.up = 9; t.g = ['', '第二組']; t.c.push([...D('k', ['y']).c[0].slice(0, 1), 1, 'y', '', 'y 的意思', '', '', '']); t.c[2][4] = '改過的 c'; t.name = '新名字';
  const r = MERGE.deck(b, m, t); assert.deepEqual([r.name, W(r).sort(), r.c.find(c => c[2] === 'a')[4], r.c.find(c => c[2] === 'c')[4], r.g[r.c.find(c => c[2] === 'y')[1]], r.up], ['新名字', ['a', 'c', 'd', 'x', 'y'], '改過的 a', '改過的 c', '第二組', 10]);
});
ok('小組在兩邊的順序不一樣，也不會分錯', () => { const b = D('k', ['a']), m = copy(b), t = copy(b); m.up = 3; t.up = 2; m.g = ['', 'U1', 'U2']; m.c.push(['k.p', 1, 'p', '', '', '', '', ''], ['k.q', 2, 'q', '', '', '', '', '']); t.g = ['', 'U2', 'U3']; t.c.push(['k.r', 1, 'r', '', '', '', '', ''], ['k.s', 2, 's', '', '', '', '', '']); const r = MERGE.deck(b, m, t); assert.deepEqual(Object.fromEntries(r.c.map(c => [c[2], r.g[c[1]]])), { a: '', p: 'U1', q: 'U2', r: 'U2', s: 'U3' }) });
const prog = (X, r = [2, 9, 4, 250, 0, 4, 0]) => Object.fromEntries(X.c.map(c => [c[0], r]));
ok('刪掉牌組：另一台沒動過就跟著刪，進度也一起', () => { const X = D('k', ['a', 'b']), b = S({ decks: { k: X }, cards: C({ c: { ...prog(X), zz: [2, 9, 4, 250, 0, 4, 0] }, g: { k: { n: 20, x: [0, 0], t: [0, 0] } } }) }), m = S({ cards: C({ c: { zz: [2, 9, 4, 250, 0, 4, 0] } }) }); for (const r of [MERGE.all(b, m, copy(b), { k: 1 }), MERGE.all(b, copy(b), m)]) assert.deepEqual([r.decks, Object.keys(r.cards.c), r.cards.g], [{}, ['zz'], {}]) });
ok('刪掉之前，另一台又背了幾張：還是刪掉，不留下沒有主人的進度', () => { const X = D('k', ['a', 'b']), b = S({ decks: { k: X }, cards: C({ c: prog(X) }) }), m = S(), t = copy(b); t.cards.c[X.c[0][0]] = [2, 30, 20, 250, 0, 7, 0]; const r = MERGE.all(b, m, t, { k: 1 }); assert.deepEqual([r.decks, r.cards.c], [{}, {}]) });
ok('一邊刪掉、另一邊後來又加了字：留著，進度也在', () => { const X = D('k', ['a', 'b']), b = S({ decks: { k: X }, cards: C({ c: prog(X) }) }), t = copy(b); t.decks.k.up = 8; t.decks.k.c.push(D('k', ['new']).c[0]); for (const r of [MERGE.all(b, S(), t, { k: 1 }), MERGE.all(b, t, S())]) assert.deepEqual([W(r.decks.k), r.cards.c], [['a', 'b', 'new'], prog(X)]) });
ok('這台的單字不見了，可是沒有刪過：從雲端拿回來', () => { const X = D('k', ['a', 'b']), b = S({ decks: { k: X }, cards: C({ c: prog(X) }) }), r = MERGE.all(b, S(), copy(b)); assert.deepEqual([r.decks.k, r.cards.c], [X, prog(X)]) });
ok('第一次接上：兩邊的牌組都留；同一份單字各自匯入過的合成一組，進度接得起來', () => {
  const A = D('aa', ['a', 'b', 'c', 'd', 'e'], { name: '大考單字' }), B = D('bb', ['a', 'b', 'c', 'd', 'f'], { name: '大考單字 ', up: 3 }), X = D('xx', ['x'], { name: '大考單字' }), m = S({ decks: { bb: B, xx: X }, cards: C({ c: prog(B, [2, 30, 20, 250, 0, 9, 0]), g: { bb: { n: 10, x: [0, 0], t: [0, 0] } } }), run: { s: 'bb/0', t: 'x', n: 5, q: B.c.map(c => c[0]), bad: [B.c[0][0]] } }), t = S({ decks: { aa: A }, cards: C({ c: prog(A) }) });
  const r = MERGE.all(null, m, t); assert.deepEqual(Object.keys(r.decks).sort(), ['aa', 'xx']); assert.deepEqual(W(r.decks.aa).sort(), ['a', 'b', 'c', 'd', 'e', 'f']); assert.ok(r.decks.aa.c.every(c => c[0].startsWith('aa.') && r.cards.c[c[0]])); assert.equal(r.cards.c[A.c[0][0]][5], 9); assert.ok(!Object.keys(r.cards.c).some(u => u.startsWith('bb.'))); assert.deepEqual([r.run.s, r.run.q.every(u => u.startsWith('aa.')), r.cards.g], ['aa/0', true, { aa: { n: 10, x: [0, 0], t: [0, 0] } }]);
});
ok('名稱一樣、內容不一樣的是兩組', () => { const r = MERGE.all(null, S({ decks: { b: D('b', ['x', 'y', 'z']) } }), S({ decks: { a: D('a', ['p', 'q', 'z']) } })); assert.deepEqual(Object.keys(r.decks).sort(), ['a', 'b']) });
ok('還沒背完的：背完就消失，另一台接著背就留新的', () => { const R = { s: '', t: '全部', n: 3, q: ['a', 'b'], bad: [] }, b = S({ run: R }); assert.equal(MERGE.all(b, S(), copy(b)).run, null); assert.equal(MERGE.all(b, copy(b), S()).run, null); const t = S({ run: { ...R, q: ['b'] } }); assert.deepEqual(MERGE.all(b, copy(b), t).run.q, ['b']); assert.deepEqual(MERGE.all(null, S(), t).run.q, ['b']) });

/* 模擬：三台裝置隨便背、匯入、改、刪、離線，隨便哪一台先同步。最後全部同步完要一模一樣，而且沒有東西不見 */
ok('模擬三台裝置', () => {
  let seed = 7; const rnd = k => { seed = Math.imul(seed ^ seed >>> 15, 2246822507) + 0x9e3779b9 | 0; return ((seed ^ seed >>> 13) >>> 0) % k }, sort = v => Array.isArray(v) || !v || typeof v !== 'object' ? v : Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])), text = s => JSON.stringify(sort(s)); let syncs = 0, acts = 0, fights = 0;
  for (let round = 0; round < 400; round++) {
    let cloud = null, rev = 0, clock = 100; const dev = [0, 1, 2].map(() => ({ s: S(), b: null, r: -1, gone: {} })), made = new Set(), killed = new Set(), most = {}, ids = [...Array(12)].map((_, i) => 'p' + i);
    const sync = d => { syncs++; for (let i = 0; i < 9; i++) { if (cloud && d.r !== rev) { const o = MERGE.all(d.b, copy(d.s), copy(cloud), d.gone); d.s = copy(o); d.b = copy(cloud); d.r = rev; d.gone = {}; continue } if (!cloud || text(d.s) !== text(cloud)) { cloud = copy(d.s); rev++; d.r = rev } d.b = copy(cloud); d.gone = {}; return } assert.fail('一直同步不完') };
    for (let step = 0; step < 60; step++) {
      const d = dev[rnd(3)], s = d.s, k = rnd(20); acts++; clock++;
      if (k < 9) { const pool = [...ids, ...Object.values(s.decks).flatMap(x => x.c.map(c => c[0]))], u = pool[rnd(pool.length)], r = s.cards.c[u] || [2, 0, 1, 250, 0, 0, 0]; s.cards.c[u] = [2, clock, rnd(9) + 1, 250, 0, r[5] + 1, r[6] + (rnd(5) ? 0 : 1)]; most[u] = Math.max(most[u] || 0, s.cards.c[u][5]); const y = s.cards.d[9] ??= [0, 0, 0]; y[1]++ }
      else if (k < 11) s.quiz.q['q' + rnd(8)] = { s: 'A', r: rnd(2) };
      else if (k < 13) { const id = 'k' + round + step; s.decks[id] = D(id, ['w' + step, 'w' + (step + 1)], { name: id, at: clock, up: clock }); made.add(id) }
      else if (k < 15) { const L = Object.values(s.decks); if (L.length) { const x = L[rnd(L.length)]; x.c.push([`${x.id}.n${step}`, 0, 'n' + step, '', '', '', '', '']); x.up = clock; made.add(`${x.id}.n${step}`) } }
      else if (k === 15) { const L = Object.keys(s.decks); if (L.length) { const id = L[rnd(L.length)]; delete s.decks[id]; for (const u in s.cards.c) if (u.startsWith(id + '.')) delete s.cards.c[u]; d.gone[id] = 1; killed.add(id) } }
      else sync(d);
    }
    for (let i = 0; i < 2; i++) dev.forEach(sync); dev.forEach(d => assert.equal(text(d.s), text(cloud), `第 ${round} 輪，三台不一樣`));
    for (const x of made) { const id = x.split('.')[0], X = cloud.decks[id]; if (killed.has(id)) continue; assert.ok(X, `牌組 ${id} 不見了`); if (x.includes('.')) assert.ok(X.c.some(c => c[0] === x), `單字 ${x} 不見了`) }
    for (const u in most) { if (u.includes('.') && !cloud.decks[u.split('.')[0]]) { assert.ok(!cloud.cards.c[u]); continue } if (killed.has(u.split('.')[0])) continue; assert.ok(cloud.cards.c[u], `${u} 的進度不見了`); assert.equal(cloud.cards.c[u][5], most[u], `${u} 的次數變少了`) }
  }
  console.log(`   ${acts} 個動作、${syncs} 次同步，三台最後都一樣，沒有東西不見`);
});
console.log(`合併 ${n} 項都通過`);
