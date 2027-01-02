/* 字根的測試：node tests/roots.mjs（先跑 python3 src/build.py）。查得對不對、怎麼拆、怎麼分組，最後每一個字都跑一次 */
import { readFileSync } from 'node:fs'; import assert from 'node:assert/strict';
const ROOTS = new Function(readFileSync(new URL('../src/ui/07-roots.js', import.meta.url), 'utf8') + ';return ROOTS')(); let n = 0, fail = 0;
const ok = (name, f) => { n++; try { f() } catch (e) { fail++; console.log('✗', name, '\n   ', String(e.message).split('\n').slice(0, 20).join('\n    ')) } };
assert.equal(ROOTS.of('inspect'), null);      /* 還沒下載的時候，查什麼都是空的，不能壞掉 */
ROOTS.parse(readFileSync(new URL('../assets/cloze-roots.txt', import.meta.url), 'utf8'));
const roots = w => ROOTS.of(w)?.l.map(x => x.F.t).sort().join(' ') ?? null, split = w => { const h = ROOTS.of(w); return h && ROOTS.parts(h).map(p => p.t).join('-') }, part = (w, i) => ROOTS.parts(ROOTS.of(w))[i];
const is = (w, r, s) => ok(w, () => { assert.equal(roots(w), r); if (s) assert.equal(split(w), s) });

/* ---------- 查字 ---------- */
is('inspect', 'spect', 'in-spect'); is('Inspection', 'spect', 'in-spect-ion'); is('photography', 'graph photo', 'photo-graph-y'); is('biodiversity', 'bio vert', 'bio-di-vers-ity');
is('describing', 'scrib', 'de-scrib-ing'); is('described', 'scrib', 'de-scrib-ed'); is('committing', 'mit', 'com-mit-t-ing'); is('studies', 'stud', 'stud-ies'); is('respectfully', 'spect'); is('enemies', 'am'); is('productively', 'duc'); is('circumstances', 'circ stat');      /* 變化過的字 */
is('unacceptable', 'cap'); is('nonviolent', 'viol'); is('reconsidered', 'sider'); is('unhappiness', 'hap');
for (const [w, r] of [['to abandon', 'ban'], ['be stationed', 'stat'], ['a company', 'pan'], ['coexist（harmoniously）', 'stat'], ['except (for)', 'cap'], ['ascend／ascender', 'scal'], ['perceive / perception', 'cap'], ['résumé', 'sum'], ['self esteem', 'estim self'], ['self-esteem', 'estim self'], ['PREDICT', 'dict'], ['Monday', 'moon']]) is(w, r);      /* 卡片上的各種寫法 */
for (const w of ['recent', 'recently', 'tender', 'liver', 'banana', 'take off', 'get rid of', 'look forward to V-ing', '', '你好', '123', 'x', 'the', 'bus', 'gas', 'lens', 'king size bed', 'number one']) ok('查不到：' + w, () => assert.equal(ROOTS.of(w), null));      /* 長得像但不是的，不能亂猜 */
ok('長得像、來源不一樣的分開', () => { const f = w => ROOTS.of(w).l[0].F.i; assert.notEqual(f('pedal'), f('pediatrician')); assert.notEqual(f('accident'), f('decide')); assert.notEqual(f('territory'), f('terrible')); assert.notEqual(f('solar'), f('solitary')); assert.notEqual(f('appear'), f('prepare')); assert.notEqual(f('recommend'), f('mend')); assert.equal(f('pedal'), f('expedition')) });
ok('真的字根優先，聲音像的只在沒有別的時候用', () => { assert.ok(ROOTS.of('glow').l[0].F.aid); assert.ok(!ROOTS.of('slip').l.some(x => x.F.aid)); assert.deepEqual(ROOTS.parts(ROOTS.of('glow')), []) });

/* ---------- 怎麼拆 ---------- */
ok('字首：原形和變化', () => { assert.deepEqual([part('assist', 0).k, part('assist', 0).n.split('；')[0]], ['p', '原形是 ad-，在 s 前面寫成 as-']); assert.match(part('collect', 0).n, /^原形是 com-，在 l 前面寫成 col-/); assert.match(part('purpose', 0).n, /^原形是 pro-，後來變成 pur-/); assert.equal(part('inspect', 0).n, '') });
ok('字首：拼法一樣、意思不一樣', () => { assert.equal(part('inspect', 0).m, '往內、在…上'); assert.equal(part('inactive', 0).m, '不'); assert.equal(part('atom', 0).m, '沒有、不'); assert.equal(part('ascend', 0).m, '往、向'); assert.equal(part('asleep', 0).m, '在…上'); assert.equal(part('unanimous', 0).k, 'r') });
ok('字尾和沒有單獨意思的部分', () => { assert.deepEqual([part('inspection', 2).k, part('inspection', 2).o], ['s', '名詞']); assert.equal(part('second', 1).m, ''); assert.equal(part('aqueduct', 1).m, '') });

/* ---------- 標出字根 ---------- */
ok('字根在卡片上的哪裡', () => { const s = w => { const r = ROOTS.span(w, ROOTS.of(w).l[0]); return w.slice(...r) }; assert.deepEqual(['inspect', 'be stationed', 'coexist（harmoniously）', 'Self-Esteem', 'résumé', 'to  abandon'].map(s), ['spect', 'stat', 'ist', 'Esteem', 'sum', 'band']) });

/* ---------- 分組 ---------- */
const L = ['respect', 'photograph', 'dog', 'inspect', 'look forward to', 'graph', 'photo', 'glow', 'biography', 'expect', 'banana'];
ok('字多的在前；有兩個字根的兩邊都放', () => { const g = ROOTS.group(L, x => x); assert.deepEqual(g.fams.map(x => [x.F.t, x.l]), [['graph', ['graph', 'photograph', 'biography']], ['spect', ['inspect', 'respect', 'expect']], ['photo', ['photograph', 'photo']], ['bio', ['biography']]]); assert.deepEqual([g.aid.map(x => x.l), g.rest, g.ph], [[['glow']], ['dog', 'banana'], ['look forward to']]) });
ok('照字母', () => assert.deepEqual(ROOTS.group(L, x => x, 'a').fams.map(x => x.F.t), ['bio', 'graph', 'photo', 'spect']));
ok('背的順序：每張一次，同一組連在一起，查不到的在最後', () => assert.deepEqual(ROOTS.line(L, x => x), ['graph', 'photograph', 'biography', 'inspect', 'respect', 'expect', 'photo', 'glow', 'dog', 'banana', 'look forward to']));
ok('空的', () => { assert.deepEqual(ROOTS.line([], x => x), []); assert.deepEqual(ROOTS.group([], x => x).fams, []) });

/* ---------- 每一個字 ---------- */
ok('字根表裡的每一個字', () => {
  const bad = []; let k = 0; for (const F of ROOTS.fams) for (const e of F.w) { k++; const h = ROOTS.of(e.w), x = h?.l.find(y => y.F === F) || (F.aid && { F, s: e.s }), r = x && ROOTS.span(e.w, x), t = r && ROOTS.key(e.w.slice(...r)), P = h && ROOTS.parts(h); if (!x || !F.all.some(v => ROOTS.key(v) === t) || (!h.l[0].F.aid && (ROOTS.key(P.map(p => p.t).join('')) !== ROOTS.key(e.w) || !P.some(p => p.k === 'r')))) bad.push(`${F.t}：${e.w}（${t}）`) }
  assert.deepEqual(bad, []); assert.ok(k > 7000, String(k));
});
ok('變化形和單字都不會出現數字', () => assert.ok(!ROOTS.fams.some(F => F.all.some(v => /\d/.test(v)) || F.w.some(e => /\d/.test(e.w)))));
console.log(fail ? `${fail} 項沒過，一共 ${n} 項` : `${n} 項都通過`); process.exit(fail ? 1 : 0);
