/* 首頁下方的倒數，和各節開頭的進度。app.js 換頁時呼叫 COVER.home()、COVER.opener()。 */
const COVER = (() => {
  const EXAM = SRS.EXAM;                                /* 學測第一天，寫在 05-srs.js */
  const TW = 288e5, DAY = 864e5, $ = (s, r = document) => r.querySelector(s), today = () => Math.floor((Date.now() + TW) / DAY);
  const PART2 = 17;                                     /* 第二篇的節數 */
  let drawn = '';
  function count() {
    const d0 = today(), key = [d0, CARDS.phrases, CARDS.daily].join(); if (drawn === key) return; drawn = key;
    const left = EXAM - d0, big = $('.until .big'), plan = $('.until-plan'); if (!big) return;
    if (left > 0) {
      big.innerHTML = `再 <b>${left}</b> 天<wbr>學測。`;
      const days = Math.max(1, left - 3), per = Math.ceil(PART2 / days);
      const q = CARDS.daily || 20, wd = Math.ceil(CARDS.past / q), words = !CARDS.phrases ? '' : wd <= left - SRS.WEEK ? `片語每天背 ${q} 個新的，考過的 ${CARDS.past} 個 ${wd} 天背完。` : '片語先複習背過的，不用急著學新的。';
      plan.innerHTML = (per <= 1 ? `第二篇有 ${PART2} 節，每天讀一節、做完練習，${PART2} 天讀完。` : left > 3 ? `第二篇有 ${PART2} 節，每天讀 ${per} 節、做完練習，考前三天就只重做錯題本。` : '考前三天，重做錯題本、看速查總表就好。') + words;
    } else if (left >= -2) { big.innerHTML = '今天考學測。<wbr>加油。'; plan.textContent = '英文考前，翻一下速查總表就好，不要再讀新的東西。' }
    else { big.innerHTML = '116 學測<wbr>考完了。'; plan.textContent = '辛苦了。這個網站會一直留著，之後想複習還是可以用。' }
  }
  function home() { Cloze.begin(); Cloze.wake(); count() }
  /* 各節開頭的進度：做了幾題；片語那幾節是背過幾個 */
  function opener(id, n) {
    const art = $(`#s${id} .art`); if (!art) return; let f = 0, t = '';
    const ph = CARDS.part(id);
    if (ph) { const [a, b] = ph, u = id === 'P' ? ' 張' : ' 個'; f = b ? a / b : 0; t = !b ? '還沒有卡片' : !a ? `<b>${b}</b>${id === 'P' ? ' 張卡' : ' 個片語'}` : a < b ? `背過 <b>${a}</b> / ${b}${u}` : `<b>${b}</b>${u}全部背過` }
    else if (id === 'W') { const w = n.wrong; f = w ? Math.max(.06, 1 - w / 12) : 1; t = w ? `還有 <b>${w}</b> 題要重做` : '目前沒有錯題' }
    else if (n[id]) { const [a, b] = n[id]; f = a / b; t = !a ? `<b>${b}</b> 題練習` : a < b ? `做了 <b>${a}</b> / ${b} 題` : `<b>${b}</b> 題全部做完` }
    else return;
    if (!$('.meter', art)) art.innerHTML = '<span class="meter"><i></i></span><small></small>';
    $('.meter', art).style.setProperty('--f', f.toFixed(3)); $('small', art).innerHTML = t;
  }
  const atHome = () => document.body.classList.contains('at-home') && !document.hidden;
  setInterval(() => { if (atHome()) count() }, 6e4); document.addEventListener('visibilitychange', () => { if (atHome()) count() });
  return { home, opener };
})();
