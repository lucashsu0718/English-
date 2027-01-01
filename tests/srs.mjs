/* 排程的測試：node tests/srs.mjs。數字對照 Anki 說明書的預設值（步驟 1 分、10 分，畢業 1 天，簡單 4 天，難易度 250%）。 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
process.env.TZ = 'Asia/Taipei';
const src = readFileSync(new URL('../src/ui/05-srs.js', import.meta.url), 'utf8'), SRS = new Function(src + ';return SRS')();
const at = s => Date.parse(s + '+08:00'), T = at('2026-12-27T20:00:00'), D = SRS.dayOf(T), u = 'abc123';
let n = 0; const ok = (name, f) => { f(); n++; console.log('✓', name) };

ok('凌晨四點換日', () => {
  assert.equal(SRS.dayOf(at('2026-12-28T03:59:00')), D); assert.equal(SRS.dayOf(at('2026-12-28T04:01:00')), D + 1);
  assert.equal(SRS.dayOf(at('2027-01-22T09:00:00')), SRS.EXAM);
});
ok('新卡四個按鈕：1 分、6 分、10 分、4 天', () => assert.deepEqual([1, 2, 3, 4].map(g => SRS.wait(SRS.answer(null, g, T, u), T)), ['1 分', '6 分', '10 分', '4 天']));
ok('良好兩次就畢業，隔天複習', () => { const a = SRS.answer(null, 3, T, u), b = SRS.answer(a, 3, T + 6e5, u); assert.deepEqual([a[0], a[4]], [1, 1]); assert.deepEqual(b.slice(0, 4), [2, D + 1, 1, 250]) });
ok('第二步按困難，再等 10 分；按重來回到第一步', () => { const a = SRS.answer(null, 3, T, u); assert.equal(SRS.wait(SRS.answer(a, 2, T, u), T), '10 分'); assert.deepEqual([SRS.answer(a, 1, T, u)[4], SRS.wait(SRS.answer(a, 1, T, u), T)], [0, '1 分']) });
ok('間隔 1 天時：困難 2 天、良好 3 天、簡單 4 天', () => { const r = [2, D, 1, 250, 0, 2, 0]; assert.deepEqual([2, 3, 4].map(g => SRS.answer(r, g, T, u)[2]), [2, 3, 4]) });
ok('間隔 100 天（考後）：困難約 120、良好約 250、簡單約 325，誤差 12% 內', () => {
  const t = at('2027-03-01T20:00:00'), d = SRS.dayOf(t), r = [2, d, 100, 250, 0, 9, 0], v = [2, 3, 4].map(g => SRS.answer(r, g, t, u)[2]);
  [120, 250, 325].forEach((x, i) => assert.ok(Math.abs(v[i] - x) <= x * .12 + 1, `${v[i]} vs ${x}`));
  assert.deepEqual([2, 3, 4].map(g => SRS.answer(r, g, t, u)[3]), [235, 250, 265]);
});
ok('複習時忘了：難易度少 20、10 分後重學、之後隔天再看', () => { const a = SRS.answer([2, D, 8, 250, 0, 4, 0], 1, T, u); assert.deepEqual([a[0], a[2], a[3], a[6], SRS.wait(a, T)], [3, 1, 230, 1, '10 分']); const b = SRS.answer(a, 3, T + 6e5, u); assert.deepEqual([b[0], b[1]], [2, D + 1]) });
ok('難易度最低 130', () => { let r = [2, D, 5, 140, 0, 4, 0]; assert.equal(SRS.answer(r, 1, T, u)[3], 130); assert.equal(SRS.answer(r, 2, T, u)[3], 130) });
ok('晚了才複習，間隔會多算', () => { const t = at('2027-03-01T20:00:00'), d = SRS.dayOf(t); assert.ok(SRS.answer([2, d - 20, 10, 250, 0, 4, 0], 3, t, u)[2] > SRS.answer([2, d, 10, 250, 0, 4, 0], 3, t, u)[2]) });
ok('困難 < 良好 < 簡單（考後，各種間隔）', () => { const t = at('2027-03-01T20:00:00'), d = SRS.dayOf(t); for (let i = 1; i < 200; i++) for (const e of [130, 200, 250, 310]) for (const k of ['a', 'b7', 'zz9']) { const v = [2, 3, 4].map(g => SRS.answer([2, d, i, e, 0, 5, 0], g, t, k)[2]); assert.ok(v[0] > i - 1 && v[0] <= v[1] && v[1] <= v[2], `${i} ${e} ${v}`) } });
ok('每張卡在考前一週一定會再出現一次', () => {
  /* 模擬：從 12/27 到 1/14 每天新學幾張，隨機作答，每天把到期的都複習完；1/15～1/21 每張至少出現一次 */
  let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, cards = {}, last = {};
  for (let d = D; d < SRS.EXAM; d++) {
    const t = T + (d - D) * 864e5;
    if (d < SRS.EXAM - 8) for (let i = 0; i < 20; i++) cards['c' + d + '-' + i] = null;
    for (const k in cards) { let r = cards[k], s = 0; if (r && r[0] === 2 && r[1] > d) continue; while (!r || r[0] !== 2 || r[1] <= d) { r = SRS.answer(r, [1, 2, 3, 3, 3, 3, 4][Math.floor(rnd() * 7)], t + s++ * 6e4, k); if (s > 60) throw Error('停不下來') } cards[k] = r; last[k] = d }
  }
  const miss = Object.keys(cards).filter(k => last[k] < SRS.EXAM - SRS.WEEK); assert.equal(miss.length, 0, miss.slice(0, 5).map(k => k + ' ' + cards[k]).join('; '));
  console.log('   模擬', Object.keys(cards).length, '張');
});
ok('考前一週的複習平均分在七天', () => { const c = Array(7).fill(0); for (let i = 0; i < 700; i++) c[SRS.answer([2, D, 20, 250, 0, 5, 0], 3, T, 'k' + i)[1] - (SRS.EXAM - 7)]++; assert.ok(Math.min(...c) > 60 && Math.max(...c) < 145, String(c)) });
ok('一次背全部：沒背過的，第一眼就會 → 4～8 天後，挑最空的一天', () => {
  assert.deepEqual(SRS.pass(undefined, true, T, u).slice(0, 7), [2, D + 4, 4, 250, 0, 1, 0]); assert.equal(SRS.pass(null, true, T, u, d => d === D + 6 ? 2 : 9)[1], D + 6);
});
ok('一次背全部：不熟 → 和重來一樣；後來記得 → 明天', () => {
  const a = SRS.pass(undefined, false, T, u); assert.deepEqual(a, SRS.answer(null, 1, T, u)); assert.deepEqual(SRS.pass(a, true, T + 6e4, u).slice(0, 4), [2, D + 1, 1, 250]);
  const b = SRS.pass([2, D + 9, 12, 250, 0, 4, 0], false, T, u); assert.deepEqual([b[0], b[3], b[6]], [3, 230, 1]); assert.deepEqual(SRS.pass(b, true, T + 6e4, u), [2, D + 1, 1, 230, 0, 6, 1]);
});
ok('一次背全部：到期的照「良好」，還沒到期的不動', () => { const r = [2, D, 3, 250, 0, 4, 0], x = [2, D + 5, 9, 250, 0, 4, 0]; assert.deepEqual(SRS.pass(r, true, T, u), SRS.answer(r, 3, T, u)); assert.deepEqual(SRS.pass(x, true, T, u), x) });
ok('一次背全部：一天背 900 張，不會全部擠在同一天回來', () => {
  const c = {}, n = {}, busy = d => n[d] || 0; let s = 0; for (let i = 0; i < 900; i++) { const k = 'w' + i; let r = undefined; if (i % 5 < 2) r = SRS.pass(r, false, T + s++, k); r = SRS.pass(r, true, T + s++, k, busy); c[k] = r; n[r[1]] = busy(r[1]) + 1 }
  const v = [1, 2, 3, 4, 5, 6, 7, 8].map(k => busy(D + k)); assert.equal(v.reduce((a, b) => a + b), 900); assert.ok(Math.max(...v) <= 125 && v[0] >= 100, String(v)); console.log('   接下來八天', v.join('、'));
});
ok('一次背全部：少的時候，不熟的全部排在明天', () => { const n = {}; for (let i = 0; i < 60; i++) { const r = SRS.pass(SRS.pass(undefined, false, T, 'w' + i), true, T, 'w' + i, d => n[d] || 0); n[r[1]] = (n[r[1]] || 0) + 1 } assert.deepEqual(n, { [D + 1]: 60 }) });
ok('一次背全部：不會排到學測那天以後', () => { for (let d = D; d < SRS.EXAM - SRS.WEEK; d++) for (let i = 0; i < 20; i++) { const t = T + (d - D) * 864e5; for (const r of [undefined, [1, 0, 0, 250, 0, 1, 0]]) { const a = SRS.pass(r, true, t, 'k' + i, x => x % 7); assert.ok(a[1] > d && a[1] < SRS.EXAM, `${d - D} ${a}`) } } });
console.log(`排程 ${n} 項都通過`);
