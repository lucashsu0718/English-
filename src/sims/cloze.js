/* 第 7 節：一篇十格的文意選填。每格用下拉選單選，選項區會標出用過的；按「對答案」才批改，答案不寫進作答紀錄。 */
SIM.cloze = (el, o) => {
  const D = CLOZE[o.set], cap = el.querySelector('figcaption'), name = k => D.opts.find(x => x[0] === k)[1];
  const bank = h('ul', 'cz-bank'); bank.setAttribute('aria-label', '十個選項');
  D.opts.forEach(([k, w]) => bank.append(h('li', '', `<b>${k}</b><span>${w}</span>`)));
  const text = h('div', 'cz-text'), sels = [];
  D.text.forEach(p => {
    const para = h('p', 'en');
    para.innerHTML = p.replace(/\{(\d+)\}/g, (_, n) => `<label class="cz-b"><span class="vh">第 ${n} 格</span><select data-n="${n}"><option value="">${n}</option>${D.opts.map(([k, w]) => `<option value="${k}">(${k}) ${w}</option>`).join('')}</select></label>`);
    text.append(para);
  });
  text.querySelectorAll('select').forEach(s => sels.push(s));
  const ctl = h('div', 'cz-ctl'), check = h('button', 'btn', '對答案'), reset = h('button', 'btn ghost', '重來'), say = h('p', 'cz-say');
  check.type = reset.type = 'button'; say.setAttribute('role', 'status'); ctl.append(check, reset, say);
  const exp = h('details', 'cz-exp'); exp.innerHTML = `<summary>看每一格的判斷</summary><p class="cz-h">先把選項分類</p><ul class="cz-sort">${D.sort.map(([k, t, w]) => `<li><span class="pos ${k}">${t}</span><span class="en">${w}</span></li>`).join('')}</ul><ol class="wks">${D.expl.map(x => `<li class="wk"><p class="wk-s"><span class="wk-n">${x.n}</span><span class="en">${x.at.replace('___', '<span class="blank e"></span>')}</span></p><p class="wk-c"><b>位置</b><span>${x.clue}</span></p><p class="wk-a"><b>答案</b><span><strong>${x.ans}</strong>　${x.why}</span></p></li>`).join('')}</ol>`;
  el.insertBefore(bank, cap); el.insertBefore(text, cap); el.insertBefore(ctl, cap); el.insertBefore(exp, cap);
  /* 用過的選項變淡；同一個選項用了兩次，兩格都標出來 */
  const mark = () => {
    const used = {}; sels.forEach(s => { if (s.value) (used[s.value] ??= []).push(s) });
    [...bank.children].forEach((li, i) => { const k = D.opts[i][0]; li.classList.toggle('used', !!used[k]); li.classList.toggle('twice', (used[k] || []).length > 1) });
    sels.forEach(s => { s.parentNode.classList.toggle('on', !!s.value); s.parentNode.classList.toggle('twice', !!s.value && used[s.value].length > 1); s.options[0].textContent = s.dataset.n });
  };
  const clear = () => { sels.forEach(s => s.parentNode.classList.remove('ok', 'bad')); say.textContent = '' };
  sels.forEach(s => s.addEventListener('change', () => { clear(); mark() }));
  check.addEventListener('click', () => {
    let ok = 0, empty = 0;
    sels.forEach((s, i) => { const r = s.value === D.ans[i]; if (!s.value) empty++; if (r) ok++; s.parentNode.classList.toggle('ok', r); s.parentNode.classList.toggle('bad', !r) });
    say.innerHTML = ok === 10 ? '<b>十格全對。</b>' : `答對 <b>${ok}</b> / 10 格。` + (empty ? `還有 ${empty} 格沒填。` : '紅色的格子再想一次，或打開下面的判斷。');
    if (ok < 10) exp.open = true;
  });
  reset.addEventListener('click', () => { sels.forEach(s => s.value = ''); clear(); mark(); exp.open = false; sels[0].focus() });
  mark();
};
