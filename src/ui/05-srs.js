/* 間隔複習的排程（只有計算，不碰畫面；tests/srs.mjs 會單獨測它）。
   規則和 Anki 的 SM-2 一樣，數字用 Anki 的預設值。多了一條：下次會排到學測之後的卡，改排在考前一週，背過的考前都會再看一次。
   一張卡的紀錄是一個陣列，存起來比較小：[狀態, 到期, 間隔, 難易度, 步驟, 看過幾次, 忘過幾次]
   狀態 1 學習中、2 複習、3 忘了重學、9 早就會了。「到期」在學習中是第幾分鐘，複習時是第幾天。「難易度」是百分比，250 表示間隔每次乘 2.5。 */
const SRS = (() => {
  const EXAM = Date.UTC(2027, 0, 22) / 864e5;      /* 116 學測第一天。換年度只要改這裡，首頁的倒數也會跟著換 */
  const MIN = 6e4, DAY = 864e5, WEEK = 7;
  const STEPS = [1, 10], RELEARN = [10], GRADUATE = 1, EASY = 4, EASE = 250, LEAST = 130, HARD = 1.2, BONUS = 1.3;      /* 分鐘、天、百分比、倍數 */
  /* 凌晨四點才換日：熬夜背到一點，還是算前一天 */
  const dayOf = t => Math.floor((t - new Date(t).getTimezoneOffset() * MIN - 240 * MIN) / DAY), minOf = t => Math.round(t / MIN);
  const hash = (s, k = 0) => { let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); return (h ^ h >>> 13) >>> 0 };
  /* 間隔三天以上前後挪一點，同一天學的卡才不會永遠擠在同一天。挪多少由卡片決定，按鈕上寫幾天就是幾天 */
  function place(u, n, days, d) {
    if (days >= 3) days += Math.round(days * .12 * (hash(u, n) % 201 / 100 - 1));
    return d < EXAM - WEEK && d + days >= EXAM ? EXAM - WEEK + hash(u) % WEEK - d : days;
  }
  /* 按下一個按鈕之後，這張卡的新紀錄。g：1 重來、2 困難、3 良好、4 簡單；t：現在的時間；u：卡片代號 */
  function answer(r, g, t, u) {
    const d = dayOf(t), m = minOf(t); let [s, due, i, e, k, n, l] = r || [1, 0, 0, EASE, 0, 0, 0]; n++;
    if (s === 2) {
      if (g === 1) return [3, m + RELEARN[0], 1, Math.max(LEAST, e - 20), 0, n, l + 1];
      const late = Math.max(0, d - due), hard = Math.max(i + 1, Math.round(i * HARD)), good = Math.max(hard + 1, Math.round((i + late / 2) * e / 100)), easy = Math.max(good + 1, Math.round((i + late) * e / 100 * BONUS));
      const v = place(u, n, [0, 0, hard, good, easy][g], d); return [2, d + v, v, g === 2 ? Math.max(LEAST, e - 15) : g === 4 ? e + 15 : e, 0, n, l];
    }
    const st = s === 3 ? RELEARN : STEPS;
    if (g === 1) return [s, m + st[0], i, e, 0, n, l];
    if (g === 2) return [s, m + (k ? st[k] : st.length > 1 ? Math.ceil((st[0] + st[1]) / 2) : Math.round(st[0] * 1.5)), i, e, k, n, l];
    if (g === 3 && k + 1 < st.length) return [s, m + st[k + 1], i, e, k + 1, n, l];
    const v = place(u, n, s === 3 ? (g === 4 ? i + 1 : i) : g === 4 ? EASY : GRADUATE, d); return [2, d + v, v, e, 0, n, l];
  }
  /* 「一次背全部」用的，只有記得和不熟兩種答案，不管時間到了沒。
     不熟：和「重來」一樣。記得：時間到了的照「良好」，還沒到的不動；沒背過、第一眼就會的，排到 4～8 天後；剛才不熟、後來記得的，排到明天，明天滿了就往後兩天排。
     一次背幾百張，不能全部擠在同一天回來：busy(第幾天) 是那天已經有幾張，挑比較空的那一天 */
  const ROOM = 100;
  function pass(r, ok, t, u, busy = () => 0) {
    if (!ok) return answer(r, 1, t, u); const d = dayOf(t); if (r && r[0] === 2) return r[1] <= d ? answer(r, 3, t, u) : r;
    const span = r ? [1, 2, 3] : [4, 5, 6, 7, 8], n = span.map(k => busy(d + k)), calm = span[n.indexOf(Math.min(...n))], k = r ? span.find((_, i) => n[i] < ROOM) ?? calm : calm;
    const v = d < EXAM - WEEK && d + k >= EXAM ? EXAM - WEEK + hash(u) % WEEK - d : k, [, , , e, , c, l] = r || [1, 0, 0, EASE, 0, 0, 0]; return [2, d + v, v, e, 0, c + 1, l];
  }
  /* 按鈕上的字：多久之後再出現 */
  const wait = (r, t) => r[0] === 2 ? (v => v < 60 ? v + ' 天' : Math.round(v / 30) + ' 個月')(r[1] - dayOf(t)) : Math.max(1, r[1] - minOf(t)) + ' 分';
  return { EXAM, WEEK, dayOf, minOf, hash, answer, pass, wait };
})();
