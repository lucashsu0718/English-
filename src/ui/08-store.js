/* 存在這台裝置上的東西。三種：
   NOTE  localStorage 的一筆紀錄（作答、單字卡的進度）
   STORE 匯入的單字，在 IndexedDB，一組一筆：{ id, name, at 建立的時間, up 最後修改, g: [小組名稱], c: [[代號, 第幾個小組, 英文, 音標／詞性, 中文, 例句, 例句翻譯, 備註], …] }。全部是純文字，例句裡的 ==…== 是這個單字的位置
   FIT   從備份檔或雲端拿回來的東西，格式對不對 */
const IDB = (name, table, how) => {
  let db; const open = () => db ??= new Promise((ok, no) => {
    const slow = setTimeout(() => no(Error('timeout')), 8000), r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(table, how);
    r.onsuccess = () => { clearTimeout(slow); const d = r.result; d.onversionchange = () => { d.close(); db = null }; d.onclose = () => { db = null }; ok(d) };
    r.onerror = () => { clearTimeout(slow); no(r.error) };
  }).catch(e => { db = null; throw e });
  const once = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(table, mode), q = f(t.objectStore(table)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || Error('abort')) }) };
  /* 手機把網頁放到背景一陣子之後，Safari 有時會切斷連線：重新打開再試一次 */
  return (mode, f) => once(mode, f).catch(e => { if (e?.name === 'QuotaExceededError') throw e; db = null; return once(mode, f) });
};
const STORE = (() => { const run = IDB('cloze', 'decks', { keyPath: 'id' }); return { all: () => run('readonly', s => s.getAll()), put: d => run('readwrite', s => s.put(d)), del: id => run('readwrite', s => s.delete(id)), swap: list => run('readwrite', s => { s.clear(); list.forEach(d => s.put(d)) }) } })();

/* mem 是手上的紀錄，改完呼叫 write()。同一台裝置開了兩個分頁時，別的分頁寫過的先合進來再存，才不會蓋掉它：mix(這個分頁上次看到的, 手上的, 別的分頁寫的) 傳回合好的 */
const NOTE = (key, mem, mix) => {
  let was = null; const get = () => { try { return localStorage.getItem(key) } catch (e) { return null } };
  return {
    read() { const s = get(); if (!s || s === was) return false; try { Object.assign(mem, JSON.parse(s)) } catch (e) { return false } was = s; return true },
    write() { let s = get(); if (s && s !== was) try { Object.assign(mem, mix(JSON.parse(was), mem, JSON.parse(s))) } catch (e) { } localStorage.setItem(key, s = JSON.stringify(mem)); was = s }      /* 空間滿了會丟出錯誤 */
  };
};

const FIT = (() => {
  const each = (o, f) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).every(f), nums = (r, n) => Array.isArray(r) && r.length === n && r.every(Number.isFinite), conf = g => Number.isFinite(g?.n) && nums(g.x, 2) && nums(g.t, 2), words = a => Array.isArray(a) && a.every(x => typeof x === 'string');
  return {
    quiz: o => each(o?.q, r => r && typeof r.s === 'string' && [0, 1, 2].includes(r.r)) && each(o.c, x => x === 1) && typeof o.last === 'string',
    cards: o => each(o?.c, r => nums(r, 7)) && each(o.d, r => nums(r, 3)) && each(o.g, conf) && conf(o), conf, each, nums,
    run: o => typeof o?.s === 'string' && typeof o.t === 'string' && Number.isFinite(o.n) && words(o.q) && words(o.bad),
    deck: D => /^[a-z0-9]{1,16}$/.test(D?.id) && typeof D.name === 'string' && Number.isFinite(D.at) && words(D.g) && Array.isArray(D.c) && D.c.every(c => Array.isArray(c) && c.length === 8 && /^[a-z0-9]+\.[a-z0-9]+$/.test(c[0]) && Number.isInteger(c[1]) && c.every((x, i) => i === 1 || typeof x === 'string'))
  };
})();
