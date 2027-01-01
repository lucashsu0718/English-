/* 「帳號」那一頁（#sU）：登入、註冊；登入之後是同步的狀態、改密碼、登出、刪除帳號。外框在 layout.py 的 account()，連線的部分在 99-cloud.js。
   導覽列、目錄、單字卡那一頁跟著變的地方也在這裡：[data-login="1"] 登入後才出現，[data-login="0"] 沒登入才出現。 */
const ME = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], P = $('#sU'); if (!P) return {};
  const esc = s => s.replace(/[&<>"]/g, x => `&#${x.charCodeAt()};`), two = n => String(n).padStart(2, '0');
  const F = $('.me-f', P), err = $('.me-f .im-err', P), mail = F.email, pw = F.password, act = $('.me-act', P); let fresh = false, news = '', working = false, awake;      /* fresh：正在看「註冊」那一邊。awake：false 是連不上雲端 */
  /* 同步的狀態，寫給人看的 */
  const STATE = { busy: '同步中…', off: '現在連不上雲端。進度先存在這台裝置，連上之後會自動補。', wait: '等一下就會同步。', account_full: '這個帳號的空間滿了。刪掉不用的牌組，就會接著同步。', service_full: '雲端的空間滿了，暫時存不進去。進度都還在這台裝置裡。', room: '這台裝置的空間滿了，雲端的單字放不下來。', old: '這個瀏覽器太舊，讀不了雲端的資料。更新系統之後再試。', bad: '這次沒有同步成功，等一下會再試。進度都還在這台裝置裡。' };
  const ago = t => { const s = (Date.now() - t) / 1e3, d = new Date(t); return s < 60 ? '剛剛' : s < 3600 ? `${Math.floor(s / 60)} 分鐘前` : d.toDateString() === new Date().toDateString() ? `今天 ${two(d.getHours())}:${two(d.getMinutes())}` : `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${two(d.getHours())}:${two(d.getMinutes())}` };
  const line = () => CLOUD.state ? STATE[CLOUD.state] || STATE.bad : CLOUD.at > 1 ? `已同步，${ago(CLOUD.at)}。` : '';
  const WHY = { invalid_credentials: 'email 或密碼不對。還沒有帳號的話，按上面的「註冊」。', off: '連不上，檢查一下網路再試一次。', over_request_rate_limit: '試太多次了，等幾分鐘再試。', mail: '這個 email 的格式不對。', validation_failed: '這個 email 的格式不對。', taken: '這個 email 註冊過了，直接登入就好。', short: '密碼至少要 8 個字。', long: '密碼太長了，最多 72 個英文字。', weak: '這個密碼太常見了，換一個。', weak_password: '這個密碼太常見了，換一個。', same_password: '和現在的密碼一樣，換一個。', slow: '現在註冊的人太多，晚一點再試。', full: '帳號滿了，暫時不能註冊。', out: '登入過期了，重新登入一次。' }, why = e => WHY[e.code] || '沒有成功，等一下再試一次。';
  const OUT = { 2: '登入過期了，或是在別的裝置改過密碼。重新登入就會接著同步，這台裝置上的進度都還在。', 3: '這個帳號已經刪掉了。這台裝置上的進度還在，想再同步就重新註冊。' };

  /* ---------- 畫面 ---------- */
  function draw() {
    const on = CLOUD.on, s = line(), sick = on && CLOUD.state && !/^(busy|wait)$/.test(CLOUD.state); $$('[data-login]').forEach(e => { e.hidden = (e.dataset.login === '1') !== on });
    $('h1', P).textContent = on ? '帳號' : fresh ? '註冊' : '登入'; $('.hook', P).hidden = on;
    $$('.to-u').forEach(a => { a.classList.toggle('in', on); a.classList.toggle('sick', !!sick); a.classList.toggle('bad', !!sick && CLOUD.state !== 'off'); a.setAttribute('aria-label', on ? '帳號，' + (s || '已登入') : '登入') }); $$('.me-t').forEach(e => { e.textContent = on ? '帳號' : '登入' }); $$('.me-pg').forEach(e => { e.textContent = on ? (sick ? '沒有同步' : '已登入') : '' });
    $$('.me-mail').forEach(e => { e.textContent = CLOUD.mail }); $$('.me-say').forEach(e => { e.textContent = s; e.classList.toggle('bad', !!sick && CLOUD.state !== 'off') });
    const w = $('.me-why', P); w.textContent = on ? '' : OUT[CLOUD.out] || (awake === false ? '現在連不上雲端，登入和註冊等一下再試。不登入也可以照常背，進度會留在這台裝置。' : ''); if (!on && CLOUD.out > 1 && !mail.value) mail.value = CLOUD.mail;
    if (on) { const n = [CARDS.been, CARDS.own.reduce((a, D) => a + D.c.length, 0), Object.keys(quizzed()).length]; $$('.me-n dd', P).forEach((e, i) => { e.textContent = n[i].toLocaleString() }); $('.me-news', P).textContent = news; $('[data-me=sync]', P).disabled = CLOUD.state === 'busy'; if (!act.childElementCount) menu() }
    $$('.me-f [data-me=in],.me-f [data-me=new]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.me === 'new') === fresh))); $('.me-go', F).textContent = working ? (fresh ? '註冊中…' : '登入中…') : fresh ? '註冊' : '登入'; $('.me-go', F).disabled = working; pw.autocomplete = fresh ? 'new-password' : 'current-password'; $('.me-tip', F).hidden = !fresh; $('[data-me=forgot]', F).hidden = fresh;
  }
  const quizzed = () => { try { return JSON.parse(localStorage.getItem(document.documentElement.dataset.key)).q || {} } catch (e) { return {} } };
  const show = (input, b) => { const v = input.type === 'password'; input.type = v ? 'text' : 'password'; b.textContent = v ? '隱藏' : '顯示'; b.setAttribute('aria-label', v ? '隱藏密碼' : '顯示密碼'); input.focus() };
  const oops = t => { err.textContent = t }, lost = shut => { $('.me-lost', P).hidden = shut; $('[data-me=forgot]', P).setAttribute('aria-expanded', String(!shut)) };

  /* 沒有確認信，email 打錯的話，別台裝置就登不進來：常見的網域打錯先問一聲 */
  const NEAR = ['gmail.com', 'yahoo.com.tw', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com'], far = (a, b) => { const d = [...Array(a.length + 1)].map((_, i) => [i]); for (let j = 1; j <= b.length; j++) { d[0][j] = j; for (let i = 1; i <= a.length; i++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1])), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && (d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)) } return d[a.length][b.length] };
  const near = m => { const [who, at] = m.split('@'); if (!at || NEAR.includes(at)) return ''; const x = NEAR.find(d => far(at, d) <= 1); return x ? `${who}@${x}` : '' }, clean = s => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  function hint() { const b = $('.me-near', F), x = fresh ? near(clean(mail.value)) : ''; if (b.dataset.x === x) return; b.dataset.x = x; b.hidden = !x; b.textContent = x ? `是不是 ${x}？` : '' }      /* 沒變就不要動它：正要按下去的時候換掉裡面的字，Safari 會以為沒按到 */
  mail.addEventListener('change', () => { mail.value = clean(mail.value); hint() }); F.addEventListener('input', () => oops(''));

  F.addEventListener('submit', async e => {
    e.preventDefault(); if (working) return; const m = mail.value = clean(mail.value), p = pw.value, join = fresh; oops('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m)) { oops(m ? WHY.mail : '先填 email。'); return mail.focus() } if (!p || (join && [...p].length < 8)) { oops(p ? WHY.short : '先填密碼。'); return pw.focus() }
    working = true; draw(); let x;
    try { if (join) await CLOUD.join(m, p); x = await CLOUD.login(m, p) } catch (e) { working = false; if (e.code === 'taken') fresh = false; draw(); oops(why(e)); return (e.code === 'mail' ? mail : pw).focus() }
    working = false; if (x) return whose(x, join); done(join);
  });
  /* 這台裝置上是另一個帳號的進度 */
  function whose(x, join) {
    const b = $('.me-ask', P), mix = `<button type="button" class="btn${join ? '' : ' ghost'}" data-w="">${join ? '帶過來' : '兩邊合在一起'}</button>`, swap = `<button type="button" class="btn${join ? ' ghost' : ''}" data-w="1">${join ? '不要，從頭開始' : '換成這個帳號的'}</button>`;
    b.innerHTML = `<h3>這台裝置上是另一個帳號的進度</h3><p>是 ${esc(x.was)} 的。${join ? '要帶到新的帳號嗎？' : ''}${x.loose ? `最近背的還沒存到它的雲端，選「${join ? '不要，從頭開始' : '換成這個帳號的'}」就找不回來了。` : join ? '選「不要」的話，只會從這台清掉，它的雲端還在。' : '都已經存在它的雲端，換掉也不會不見。'}</p>${join ? mix + swap : swap + mix}`; b.hidden = false; F.hidden = true; draw();
    $$('button', b).forEach(k => k.addEventListener('click', async () => { $$('button', b).forEach(y => { y.disabled = true }); k.textContent = '請等一下…'; await x.go(!!k.dataset.w); b.hidden = true; b.innerHTML = ''; F.hidden = false; done(join) })); $('.btn', b).focus();
  }
  function done(join) { pw.value = ''; if (pw.type === 'text') show(pw, $('[data-me=see]', F)); oops(''); news = CLOUD.state ? '' : join ? '註冊好了。這台裝置上的進度和單字都存到雲端了。' : '登入好了。這台裝置和雲端的進度已經合在一起。'; fresh = false; draw(); scrollTo(0, 0); const h = $('h1', P); h.tabIndex = -1; h.focus({ preventScroll: true }) }

  /* ---------- 登入之後：改密碼、登出、刪除帳號，就在原地問 ---------- */
  function menu(mode = '') {
    act.innerHTML = mode === 'pass' ? `<form class="me-p2"><input type="email" name="email" autocomplete="username" value="${esc(CLOUD.mail)}" hidden><label for="me-new">新密碼，至少 8 個字</label><span class="me-pw"><input id="me-new" name="password" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false"><button type="button" data-me="see2" aria-label="顯示密碼">顯示</button></span><p class="im-err" role="alert"></p><div><button type="submit" class="btn">儲存</button><button type="button" class="btn ghost" data-me="keep">取消</button></div></form>`
      : mode === 'out' ? '<p>自己的手機和電腦，選第一個就好。借用的電腦才需要清掉，雲端的不會不見。</p><button type="button" class="on" data-me="bye">登出，進度留在這台</button><button type="button" data-me="bye-clear">登出，並且清掉這台的</button><button type="button" data-me="keep">先不要</button>'
      : mode === 'del' ? '<p>帳號和雲端的資料會全部刪掉，不能復原。這台裝置上的進度和單字會留著。</p><button type="button" class="bad" data-me="gone">確定刪除帳號</button><button type="button" data-me="keep">先不要</button>'
      : '<button type="button" data-me="pass">改密碼</button><button type="button" data-me="out">登出</button><button type="button" class="del" data-me="del">刪除帳號</button>';
    if (mode) $('input:not([hidden]),button', act).focus(); const f = $('form', act); if (!f) return;
    f.addEventListener('submit', async e => {
      e.preventDefault(); const v = f.password.value, no = $('.im-err', f), b = $('.btn', f); if ([...v].length < 8) { no.textContent = WHY.short; return f.password.focus() } b.disabled = true;
      try { await CLOUD.repass(v); news = '密碼改好了。其他裝置要用新的密碼重新登入。'; menu(); draw(); $('[data-me=pass]', act)?.focus() } catch (x) { b.disabled = false; no.textContent = why(x); if (!CLOUD.on) draw() }
    });
  }
  P.addEventListener('click', async e => {
    const b = e.target.closest('[data-me]'), k = b?.dataset.me; if (!k || b.disabled) return;
    if (k === 'in' || k === 'new') { fresh = k === 'new'; oops(''); hint(); lost(true); draw() } else if (k === 'see') show(pw, b); else if (k === 'see2') show($('#me-new', act), b);
    else if (k === 'near') { mail.value = b.dataset.x; hint(); pw.focus() } else if (k === 'forgot') lost(!$('.me-lost', P).hidden);
    else if (k === 'sync') { news = ''; CLOUD.sync(true) } else if (/^(pass|out|del)$/.test(k)) { news = ''; menu(k); draw() } else if (k === 'keep') { menu(); $('button', act).focus() }
    else if (k === 'bye' || k === 'bye-clear') {
      const clear = k === 'bye-clear'; if (clear && !b.dataset.sure) { b.disabled = true; await CLOUD.sync(true); b.disabled = false; if (CLOUD.state) { b.dataset.sure = 1; $('p', act).textContent = '現在連不上雲端，這台可能還有沒存上去的進度。清掉就找不回來了。'; b.textContent = '還是要清掉'; return } }
      b.disabled = true; await CLOUD.logout(clear); news = ''; act.innerHTML = ''; draw(); $('h1', P).tabIndex = -1; $('h1', P).focus({ preventScroll: true }); scrollTo(0, 0);
    } else if (k === 'gone') { b.disabled = true; b.textContent = '刪除中…'; try { await CLOUD.leave(); news = ''; act.innerHTML = ''; draw(); $('.me-why', P).textContent = '帳號刪掉了，雲端的資料也一起刪掉了。'; scrollTo(0, 0) } catch (x) { $('p', act).textContent = why(x); b.disabled = false; b.textContent = '再試一次' } }
  });
  /* app.js 換到這一頁時呼叫 */
  async function open() { draw(); if (CLOUD.on || awake) return; awake = true; awake = await CLOUD.wake(); draw() }
  addEventListener('cloud', draw); setInterval(() => { if (!document.hidden && CLOUD.on && !CLOUD.state) $$('.me-say').forEach(e => { e.textContent = line() }) }, 3e4); draw();
  return { open };
})();
