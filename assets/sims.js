/* 互動練習。每個 <figure data-sim="名字"> 由 SIM[名字] 建立；app.js 換到那一節時呼叫 mountSims(那一節)。 */
const SIM = {};
function mountSims(root) { root.querySelectorAll('[data-sim]:not([data-on])').forEach(el => { el.dataset.on = 1; try { SIM[el.dataset.sim](el, JSON.parse(el.dataset.o || '{}')) } catch (err) { console.error(el.dataset.sim, err) } }) }
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e };
/* 第 7 節自編文意選填的題目：十格、十個選項、每一格的判斷。改題目改這裡 */
const CLOZE = {"roof": {"opts": [["A", "enthusiasts"], ["B", "turned to"], ["C", "remarkably"], ["D", "absorb"], ["E", "shelter"], ["F", "neglected"], ["G", "temperature"], ["H", "maintained"], ["I", "affordable"], ["J", "benefits"]], "ans": "IBAJDGEHFC", "text": ["In crowded cities, open space is hard to find, and land is rarely {1} enough for ordinary people to start a garden. Over the past decade, however, a growing number of city dwellers have {2} an unexpected place: the roofs of their own buildings. What began as a weekend hobby for a few {3} has now become a movement supported by local governments.", "Rooftop gardens bring several {4} to a city. First, plants and soil {5} heat from the sun, so the rooms below stay cooler in summer. On a hot afternoon, the {6} of a green roof can be much lower than that of a bare concrete one. Second, the gardens provide food and {7} for birds and insects that lost their homes as the city grew.", "Of course, a rooftop garden is not easy to keep. It must be {8} regularly; otherwise, the plants dry out and the roof may even leak. Yet even an old, {9} roof can be transformed: with some planning, people have turned empty spaces into gardens that are {10} productive."], "expl": [{"n": "1", "at": "is rarely ___ enough", "clue": "be ＋（副詞 rarely）＋ ___ ＋ enough → <span class=\"pos adj\">形容詞</span> → 候選 affordable、neglected", "ans": "(I) affordable", "why": "土地很少「便宜到」一般人負擔得起；neglected enough（被忽略得夠）意思不通，而且 neglected 要留給第 9 格。"}, {"n": "2", "at": "have ___ an unexpected place", "clue": "have ＋ ___ → 完成式 <span class=\"pos p\">p.p.</span> → 候選 turned to、maintained、neglected", "ans": "(B) turned to", "why": "「轉向」一個意想不到的地方；冒號後面說明是屋頂。maintained 是「維護」，還沒開始種，談不上維護。"}, {"n": "3", "at": "for a few ___", "clue": "a few ＋ 複數 <span class=\"pos n\">名詞</span> → 候選 enthusiasts、benefits", "ans": "(A) enthusiasts", "why": "週末嗜好是「少數愛好者」的；a few benefits 放在 hobby for 後面不通。"}, {"n": "4", "at": "bring several ___ to a city", "clue": "several ＋ 複數 <span class=\"pos n\">名詞</span> → 剩 benefits", "ans": "(J) benefits", "why": "後面 First、Second 就是在列好處。"}, {"n": "5", "at": "plants and soil ___ heat", "clue": "主詞 plants and soil（複數）缺動詞，後面有受詞 → 現在式原形 <span class=\"pos v\">動詞</span> → absorb", "ans": "(D) absorb", "why": "植物和土壤「吸收」熱。benefits 雖然也能當動詞，但主詞是複數，不能用三單 -s。"}, {"n": "6", "at": "the ___ of a green roof can be much lower", "clue": "the ＋ ___ ＋ of → 單數 <span class=\"pos n\">名詞</span> → 候選 temperature、shelter", "ans": "(G) temperature", "why": "能「比較低」的是溫度。"}, {"n": "7", "at": "provide food and ___ for birds", "clue": "food and ___ → 和 food 對等的 <span class=\"pos n\">名詞</span> → 剩 shelter", "ans": "(E) shelter", "why": "提供食物和「棲身處」；shelter 也能當動詞，但這裡和 food 並列，是名詞。"}, {"n": "8", "at": "It must be ___ regularly", "clue": "must be ＋ ___ → 被動 <span class=\"pos p\">p.p.</span> → 候選 maintained、neglected", "ans": "(H) maintained", "why": "花園必須定期「被維護」；否則（otherwise）植物會乾掉。neglected regularly 意思相反。"}, {"n": "9", "at": "an old, ___ roof", "clue": "an ＋ 形容詞 old ＋ ___ ＋ 名詞 roof → 和 old 並列的 <span class=\"pos adj\">形容詞</span> → 剩 neglected", "ans": "(F) neglected", "why": "老舊、「沒人管的」屋頂；過去分詞當形容詞。"}, {"n": "10", "at": "gardens that are ___ productive", "clue": "___ ＋ 形容詞 productive → <span class=\"pos adv\">副詞</span>", "ans": "(C) remarkably", "why": "副詞修飾形容詞：「非常」有生產力的花園。"}], "sort": [["n", "名詞", "(A) enthusiasts、(E) shelter、(G) temperature、(J) benefits"], ["v", "動詞形", "(B) turned to、(D) absorb、(H) maintained"], ["adj", "形容詞", "(I) affordable、(F) neglected（分詞兩用）"], ["adv", "副詞", "(C) remarkably"]]}};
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
