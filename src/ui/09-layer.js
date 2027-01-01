/* 蓋住整個畫面的一層：背卡片、匯入單字、看全部的卡都用它，一次只有一層。
   打開時在瀏覽紀錄裡多放一筆，手機按「返回」就是關掉這一層，不會離開這一頁。app.js 按上一頁時先問 LAYER.popped()。 */
const LAYER = (() => {
  const $ = s => document.querySelector(s), behind = () => [$('main'), $('.bar')], still = matchMedia('(prefers-reduced-motion:reduce)'), vv = window.visualViewport;
  let now = null, leaving = false;
  /* shut(swap)：關掉之前要做的事。swap 是換成另一層，不是真的關掉 */
  function open(box, shut) {
    if (now) { const was = now; was.shut?.(true); was.box.remove(); box.classList.add('cut'); now = { ...was, box, shut } }      /* 換成另一層：瀏覽紀錄那一筆留著用 */
    else { now = { box, shut, from: document.activeElement, y: scrollY }; behind().forEach(e => e.inert = true); document.body.style.overflow = 'hidden'; try { history.pushState({ ...history.state, run: 1 }, '') } catch (e) { } }
    document.body.append(box); fit();
  }
  function gone() {
    const { box, shut, from, y } = now; now = null; box.classList.add('out'); setTimeout(() => box.remove(), still.matches ? 0 : 260); behind().forEach(e => e.inert = false); document.body.style.overflow = ''; const el = shut?.();
    if (el) return; if (Math.abs(scrollY - y) > 1) scrollTo(0, y); (from?.isConnected && from !== document.body ? from : $('main>.on h1'))?.focus({ preventScroll: true });      /* shut 傳回 true：它自己決定了要捲到哪裡 */
  }
  function close() { if (!now) return; const back = history.state?.run; gone(); if (back) { leaving = true; history.back() } }
  const popped = () => { if (now) { gone(); return true } if (leaving) { leaving = false; return true } return false };
  /* 手機打字時鍵盤會蓋住下半部：把這一層縮到鍵盤上面，最下面的按鈕才按得到 */
  function fit() { if (!now || !vv) return; const up = vv.scale < 1.02 && innerHeight - vv.height > 90, s = now.box.style; s.top = up ? vv.offsetTop + 'px' : ''; s.height = up ? vv.height + 'px' : ''; s.bottom = up ? 'auto' : '' }
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
  addEventListener('keydown', e => { if (now && e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) { e.stopImmediatePropagation(); close() } }, true);      /* 輸入法選字時的 Esc 不算 */
  /* 一頁的外框：上面是標題和關閉，中間可以捲動（.sh-in），下面放按鈕（.ses-act）。匯入、看全部的卡、一次背全部的選項用它 */
  function sheet(name, label = name) {
    const b = document.createElement('div'); b.className = 'ses sheet'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-modal', 'true'); b.setAttribute('aria-label', label);
    b.innerHTML = '<header class="ses-top"><button type="button" class="ses-x" aria-label="關閉"></button><p class="sh-t"></p></header><div class="sh-main"><div class="sh-in"></div></div><footer class="ses-act"></footer>'; b.querySelector('.sh-t').textContent = name; b.querySelector('.ses-x').addEventListener('click', close); return b;
  }
  return { open, close, popped, sheet, get on() { return !!now } };
})();
