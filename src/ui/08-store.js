/* 匯入的單字存在這台裝置的 IndexedDB，一組一筆：{ id, name, at 建立的時間, up 最後修改, g: [小組名稱], c: [[代號, 第幾個小組, 英文, 音標／詞性, 中文, 例句, 例句翻譯, 備註], …] }。
   全部是純文字，例句裡的 ==…== 是這個單字的位置。進度不在這裡，和片語的進度一起放在 localStorage（見 97-cards.js）。 */
const STORE = (() => {
  let db; const open = () => db ??= new Promise((ok, no) => {
    const slow = setTimeout(() => no(Error('timeout')), 8000), r = indexedDB.open('cloze', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('decks', { keyPath: 'id' });
    r.onsuccess = () => { clearTimeout(slow); const d = r.result; d.onversionchange = () => { d.close(); db = null }; d.onclose = () => { db = null }; ok(d) };
    r.onerror = () => { clearTimeout(slow); no(r.error) };
  }).catch(e => { db = null; throw e });
  const once = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('decks', mode), q = f(t.objectStore('decks')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || Error('abort')) }) };
  /* 手機把網頁放到背景一陣子之後，Safari 有時會切斷連線：重新打開再試一次 */
  const run = (mode, f) => once(mode, f).catch(e => { if (e?.name === 'QuotaExceededError') throw e; db = null; return once(mode, f) });
  return { all: () => run('readonly', s => s.getAll()), put: d => run('readwrite', s => s.put(d)), del: id => run('readwrite', s => s.delete(id)), swap: list => run('readwrite', s => { s.clear(); list.forEach(d => s.put(d)) }) };
})();
