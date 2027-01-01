/* 登入和同步。帳號和資料放在 Supabase，網址和公開金鑰寫在 src/config.py（沒寫的話，登入整個收起來，網站照常用）。資料表和安全規則在 supabase/migrations/。
   每次只送有變的那幾份；雲端有這台沒看過的，先合在一起（05-merge.js）再送，所以哪一台先同步都一樣，誰都不會蓋掉誰。
   什麼時候同步：打開網頁、切回這一頁、背完一輪、離開這一頁，背的時候大約一分鐘一次。沒有網路就先留在這台，連上再補。
   畫面在 99-me.js。狀態有變時發出 cloud 事件，CLOUD.state 是 '' 同步好了、busy 正在同步、off 連不上，其他見 99-me.js 的 STATE。 */
const CLOUD = (() => {
  const root = document.documentElement, KEY = root.dataset.key, MINE = KEY + '-u', HOST = root.dataset.cloud || '', PUB = root.dataset.pub || '';
  class Oops extends Error { constructor(code, status = 0) { super(code); this.code = code; this.status = status } }
  let state = ''; const say = s => { state = s; dispatchEvent(new Event('cloud')) };

  /* ---------- 帳號，存在 localStorage 的 cloze-u ----------
     { id, mail, a 通行證, x 通行證什麼時候過期, r 換新通行證用的, at 上次同步完的時間, out 沒有登入：1 自己登出、2 過期或改過密碼、3 帳號刪掉了 }。登出之後還留著 id，才知道這台的進度是誰的 */
  let me = null, deaf = false;      /* deaf：localStorage 存不了東西，只記在記憶體裡 */
  const peek = () => { if (!deaf) try { me = JSON.parse(localStorage.getItem(MINE)) } catch (e) { } return me }; peek();
  const keep = x => { me = x; try { if (x) localStorage.setItem(MINE, JSON.stringify(x)); else localStorage.removeItem(MINE); deaf = false } catch (e) { deaf = true } };
  const on = () => !!HOST && !!me && !me.out, out = why => keep({ id: me.id, mail: me.mail, at: me.at, out: why });
  const enter = s => keep({ id: s.user.id, mail: s.user.email, a: s.access_token, x: Date.now() + s.expires_in * 1e3, r: s.refresh_token, at: me?.id === s.user.id ? me.at : 0 });

  async function call(path, body, { token, method = 'POST', wait = 15e3 } = {}) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), wait), send = body ? JSON.stringify(body) : undefined; let r, j = null;
    try { r = await fetch(HOST + path, { method, body: send, signal: stop.signal, keepalive: document.hidden && (!send || send.length < 6e4), headers: { apikey: PUB, 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) } }); const s = await r.text(); try { j = JSON.parse(s) } catch (e) { } }
    catch (e) { throw new Oops('off') } finally { clearTimeout(t) }      /* keepalive：離開這一頁之後也會送完，瀏覽器只准 64 KB 以內 */
    if (r.ok) return j; const code = j?.error_code || (j?.code === 'P0001' ? j.message : typeof j?.code === 'string' && j.code); throw new Oops(r.status >= 500 && !path.startsWith('/functions') ? 'off' : code || 'http', r.status);      /* 專案暫停、資料庫忙不過來，都當作連不上 */
  }
  const queue = (name, f) => navigator.locks?.request ? navigator.locks.request(KEY + name, f) : f();
  /* 通行證一小時過期一次。兩個分頁同時換的話，有一張會失效，所以要排隊。stale 是剛才被退回來的那一張 */
  const pass = stale => queue('-pass', async () => {
    peek(); if (!on()) throw new Oops('out'); if (me.a !== stale && me.x > Date.now() + 6e4) return me.a;
    try { enter(await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: me.r })) } catch (e) { if (e.status >= 400 && e.status < 500 && e.status !== 429 && e.code !== 'http') { out(2); throw new Oops('out') } throw e }
    return me.a;
  });

  /* ---------- 上次同步完的樣子 ----------
     { id 誰的, mark 記號, rev: { 哪一份: 版本 }, text: { 哪一份: 內容 } }，存在 IndexedDB 的 cloze-sync。有了它才分得出「這台刪掉了」和「這台還沒拿到」。
     記號在作答紀錄和單字卡的進度裡也各有一份，三個要一樣才算數：瀏覽器清掉了其中一份、或還原過備份，就當作第一次接上，兩邊有的全部留下來 */
  const disk = IDB(KEY + '-sync', 'kv'); let base = null, quiz = null, calm = false;
  const store = () => disk('readwrite', s => base ? s.put(base, 'base') : s.delete('base')).catch(() => { });
  async function recall() { if (!base) try { base = await disk('readonly', s => s.get('base')) || null } catch (e) { } return base && base.id === me.id && base.mark && base.mark === quiz.mem.u && base.mark === CARDS.mem.u ? base : null }
  const quiet = f => { calm = true; try { return f() } finally { calm = false } };      /* 同步自己寫進去的，不算使用者改過 */
  const mark = () => { const u = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); quiet(() => { quiz.mem.u = CARDS.mem.u = u; quiz.save(); CARDS.save() }); return u };

  /* ---------- 分成一份一份：quiz、cards、run、d.牌組代號 ---------- */
  const { text } = MERGE, made = new WeakMap();
  const mine = () => ({ quiz: quiz.give(), cards: CARDS.give(), run: CARDS.run, decks: Object.fromEntries(CARDS.own.map(D => [D.id, D])) });
  const split = s => { const o = { quiz: text(s.quiz), cards: text(s.cards) }; if (s.run) o.run = text(s.run); for (const k in s.decks) { const D = s.decks[k]; if (!made.has(D)) made.set(D, text(D)); o['d.' + k] = made.get(D) } return o };
  const whole = t => { const s = { quiz: { q: {}, c: {}, last: '' }, cards: CARDS.blank(), run: null, decks: {} }; for (const p in t) { const v = JSON.parse(t[p]); if (p.startsWith('d.')) s.decks[p.slice(2)] = v; else s[p] = p === 'cards' ? { ...s.cards, ...v } : v } return s };
  const put = o => quiet(() => { quiz.take(o.quiz); return CARDS.take(o.cards, o.run, Object.values(o.decks)) }).catch(() => { throw new Oops('room') });

  const rpc = async (body, stale) => { const a = await pass(stale); try { return await call('/rest/v1/rpc/sync', body, { token: a, wait: 45e3 }) } catch (e) { if (e.status === 401 && !stale) return rpc(body, a); throw e } };
  /* 一輪：送有變的，或把雲端新的合進來。傳回 true 就是兩邊一樣了。look：沒有東西要送，也去看看雲端有沒有新的 */
  async function round(look) {
    await CARDS.latest(); quiz.latest(); let B = await recall(), m = mine(), now = split(m);
    /* 少了一組、又沒有刪過它：這台的資料被瀏覽器清掉了，用上次同步的補回來 */
    if (B && Object.keys(B.text).some(p => p.startsWith('d.') && !now[p] && !CARDS.mem.z?.[p.slice(2)])) { const b = whole(B.text); await put(MERGE.all(b, m, b, CARDS.mem.z)); m = mine(); now = split(m) }
    const send = B ? [...new Set([...Object.keys(B.text), ...Object.keys(now)])].filter(p => now[p] !== B.text[p]) : []; if (B && !send.length && !look) return true;
    const r = await rpc({ have: B ? B.rev : {}, send: await Promise.all(send.map(async p => ({ p, b: p in now ? await ZIP.pack(now[p]) : null }))) });
    if (r.ok) {
      if (!B) { base = { id: me.id, mark: mark(), rev: {}, text: {} }; await store(); return false }      /* 帳號是空的：下一輪把這台的全部存上去 */
      for (const p of send) if (p in now) { B.text[p] = now[p]; B.rev[p] = r.rev } else { delete B.text[p]; delete B.rev[p] }
      const z = CARDS.mem.z || {}, told = Object.keys(z).filter(k => !B.text['d.' + k]); if (told.length) quiet(() => { told.forEach(k => delete z[k]); CARDS.save() }); await store(); return true;
    }
    const T = { ...B?.text }, rev = { ...B?.rev };
    for (const p in r.newer) {
      const x = r.newer[p]; if (!x) { delete T[p]; delete rev[p]; continue } let v; try { v = JSON.parse(await ZIP.open(x[1])) } catch (e) { throw new Oops(e.message === 'old' ? 'old' : 'bad') }
      if (!(p.startsWith('d.') ? FIT.deck(v) : p === 'cards' ? FIT.cards({ ...CARDS.blank(), ...v }) : FIT[p]?.(v))) throw new Oops('bad'); T[p] = text(v); rev[p] = x[0];
    }
    if (LAYER.on && !CARDS.studying) throw new Oops('wait');      /* 正在匯入、改單字：等那一層關掉再合 */
    if (!T.quiz || !T.cards) B = null;      /* 雲端被清空了，不是每一張都刪掉了 */
    await put(MERGE.all(B && whole(B.text), mine(), whole(T), CARDS.mem.z)); base = { id: me.id, mark: mark(), rev, text: T }; await store(); return false;
  }

  /* ---------- 排時間 ---------- */
  let busy = null, next = null, look = false, dirty = 0, timer = 0, fresh = true, left = 0, held = 0;      /* dirty：最早一筆還沒送的是什麼時候改的。fresh：還沒拿到別台裝置的進度。held：上次為了開始背而等它，是什麼時候 */
  const later = ms => { clearTimeout(timer); timer = setTimeout(sync, ms) };
  async function go() {
    const had = dirty, l = look; dirty = 0; look = false; say('busy');
    try {
      if (navigator.onLine === false) throw new Oops('off');
      await queue('-sync', async () => { for (let i = 0; i < 9; i++) if (await round(l && !i)) return; throw new Oops('off') }); peek(); if (on()) keep({ ...me, at: Date.now() }); fresh = false; say('');
    } catch (e) {
      dirty ||= had; look ||= l; if (!(e instanceof Oops)) console.error(e); const c = e.code === '23503' ? 'gone' : e instanceof Oops && /^(off|out|wait|room|old|account_full|service_full)$/.test(e.code) ? e.code : 'bad';
      if (c === 'gone') { out(3); base = null; store() } say(c);
      if (c === 'wait') later(4e3); else if (c === 'off' || c === 'bad') later(c === 'off' ? 6e4 : 3e5);      /* 空間滿了之類的，再試也一樣：等使用者改了東西再說 */
    }
  }
  /* 正在同步的時候又要同步：等這次完了再來一次，才不會漏掉中間改的 */
  function sync(l) { clearTimeout(timer); look ||= l === true; if (!quiz || !on()) return Promise.resolve(); if (busy) return next ??= busy.then(() => { next = null; return sync() }); return busy = go().finally(() => { busy = null }) }
  const touch = () => { if (calm || !on()) return; dirty ||= Date.now(); later(Math.max(0, Math.min(1e4, dirty + 6e4 - Date.now()))) }, soon = () => { if (dirty) sync() };
  /* 開始背之前：別台裝置的進度還沒拿到，就先等它，最多三秒；等過一次，五分鐘內不再等。不用等的時候傳回 null */
  const ready = () => { const t = Date.now(); if (!quiz || !on() || navigator.onLine === false || t - held < 3e5 || (!fresh && t - me.at < 3e5)) return null; return Promise.race([sync(true), new Promise(ok => setTimeout(ok, 3e3))]).then(() => { held = Date.now() }) };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { left = Date.now(); return soon() } peek(); if (on() && (dirty || Date.now() - left > 1e4)) { if (Date.now() - left > 3e5) fresh = true; sync(true) } });
  addEventListener('pagehide', soon); addEventListener('online', () => sync(true)); addEventListener('storage', e => { if (e.key === MINE) { peek(); base = null; if (!busy) say(on() ? state : '') } });      /* 另一個分頁登入、登出或同步過 */

  /* ---------- 給 99-me.js 的：不成功就丟出 Oops，code 是原因 ---------- */
  const some = () => !!(Object.keys(CARDS.mem.c).length || CARDS.own.length || Object.keys(quiz.mem.q).length);
  async function wipe() { base = null; await store(); await quiet(() => { CARDS.mem.z = {}; quiz.take({ q: {}, c: {}, last: '' }); return CARDS.take(CARDS.blank(), null, []) }) }
  async function start(s, swap) { if (swap) await wipe(); enter(s); dirty = 0; fresh = true; await sync(true) }
  /* 登入。這台裝置上是另一個帳號的進度時，先不動，傳回 { was: 那個帳號, loose: 有沒有還沒存到它雲端的, go(要不要換掉) }。同一個 email 刪掉帳號再註冊的，還是同一個人 */
  async function login(mail, pw) {
    const s = await call('/auth/v1/token?grant_type=password', { email: mail, password: pw }); if (!me?.id || me.id === s.user.id || me.mail === s.user.email || me.out === 3 || !some()) return start(s);
    await CARDS.latest(); const B = await recall(), now = split(mine()); return { was: me.mail, loose: !B || [...new Set([...Object.keys(B.text), ...Object.keys(now)])].some(p => now[p] !== B.text[p]), go: swap => start(s, swap) };
  }
  const join = (mail, pw) => call('/functions/v1/account', { do: 'join', email: mail, password: pw }, { wait: 3e4 });
  async function logout(clear) { if (dirty) await sync(); const a = me.a; if (clear) { await wipe(); keep(null) } else out(1); dirty = 0; say(''); call('/auth/v1/logout?scope=local', null, { token: a }).catch(() => { }) }
  /* 打開登入頁的時候先叫醒它：註冊的函式一陣子沒人用，第一次要等好幾秒。傳回連不連得上 */
  const wake = () => call('/functions/v1/account', { do: 'check' }, { wait: 2e4 }).then(() => true, e => e.code !== 'off');
  const repass = async pw => call('/auth/v1/user', { password: pw }, { token: await pass(), method: 'PUT' });
  async function leave() { await call('/functions/v1/account', { do: 'leave' }, { token: await pass(), wait: 3e4 }); base = null; await store(); keep(null); dirty = 0; say('') }

  return { has: !!HOST, begin(q) { quiz = q; if (on()) sync(true); else say('') }, touch, soon, sync, ready, login, join, wake, logout, repass, leave, get on() { return on() }, get state() { return state }, get mail() { return me?.mail || '' }, get at() { return me?.at || 0 }, get out() { return me?.out || 0 }, get dirty() { return !!dirty } };
})();
