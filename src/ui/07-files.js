/* 讀檔案：文字檔、CSV、Excel（.xlsx）、Word 的表格（.docx）、Anki 的牌組（.apkg、.colpkg），都變成 06-read.js 的 sheet。看內容判斷是哪一種，不看副檔名。
   .xlsx、.docx、.apkg 都是 zip。Anki 的裡面是 SQLite 資料庫：舊版匯出的是 collection.anki2 或 .anki21，新版是再用 zstd 壓過的 .anki21b；
   拆這兩層要用 assets/vendor/ 的 sql.js 和 fzstd，選了 .apkg 才下載。只讀單字內容，不讀圖片、聲音和 Anki 裡的複習進度。 */
const FILES = (() => {
  const add = src => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(Error('讀 Anki 牌組的工具下載不下來，連上網路再試一次。')) }; document.head.append(s) });
  let sql; const engine = () => sql ??= add('assets/vendor/sql-wasm-browser.js').then(() => initSqlJs({ locateFile: f => 'assets/vendor/' + f })).catch(e => { sql = null; throw e.message?.includes('下載') ? e : Error('讀 Anki 牌組的工具下載不下來，連上網路再試一次。') });
  const blank = (name, more) => ({ name, rows: [], cols: [], bad: [], lost: { img: 0, snd: 0 }, ...more });

  /* zip：從檔案最後面的目錄找每個檔案在哪裡。只讀要用的那幾段：有錄音的 Anki 牌組可能好幾百 MB，整個讀進來手機會當掉 */
  async function unzip(blob) {
    const part = async (a, z) => new DataView(await blob.slice(a, z).arrayBuffer()), HURT = '這個檔案不完整，重新下載或匯出一次試試。', v = await part(Math.max(0, blob.size - 66000), blob.size); let e = v.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw Error(HURT); const at = v.getUint32(e + 16, true), d = await part(at, at + v.getUint32(e + 12, true)), files = new Map();
    for (let p = 0; p + 46 <= d.byteLength && d.getUint32(p, true) === 0x02014b50; p += 46 + d.getUint16(p + 28, true) + d.getUint16(p + 30, true) + d.getUint16(p + 32, true)) {
      const way = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true), from = d.getUint32(p + 42, true), name = new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, d.getUint16(p + 28, true)));
      files.set(name, async () => {
        const h = await part(from, from + 30); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw Error(HURT); const a = from + 30 + h.getUint16(26, true) + h.getUint16(28, true), body = blob.slice(a, a + size); if (!way) return new Uint8Array(await body.arrayBuffer());
        if (way !== 8 || !('DecompressionStream' in window)) throw Error('這支手機的系統太舊，打不開這種檔案。先另存成純文字（.txt 或 .csv）再匯入。');
        return new Uint8Array(await new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      });
    }
    if (!files.size) throw Error(HURT); return files;
  }
  const xml = async (files, name) => files.has(name) ? new DOMParser().parseFromString(new TextDecoder().decode(await files.get(name)()), 'application/xml') : null, tag = (n, t) => n ? [...n.getElementsByTagNameNS('*', t)] : [];

  /* Excel：一張工作表一個小組 */
  async function xlsx(files, name) {
    const str = tag(await xml(files, 'xl/sharedStrings.xml'), 'si').map(si => tag(si, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')), where = Object.fromEntries(tag(await xml(files, 'xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target').replace(/^\/?(?:xl\/)?/, 'xl/')])), out = [];
    for (const s of tag(await xml(files, 'xl/workbook.xml'), 'sheet')) {
      const doc = /hidden/i.test(s.getAttribute('state')) ? null : await xml(files, where[[...s.attributes].find(a => a.localName === 'id')?.value]);
      const F = tag(doc, 'row').map(r => { const row = []; tag(r, 'c').forEach((c, j) => { const at = c.getAttribute('r')?.match(/[A-Z]+/)?.[0], i = at ? [...at].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : j, t = c.getAttribute('t'), x = tag(c, 'v')[0]?.textContent ?? ''; row[i] = t === 's' ? str[+x] ?? '' : t === 'inlineStr' ? tag(c, 't').map(y => y.textContent).join('') : t === 'e' ? '' : x }); return Array.from(row, x => x ?? '') }).filter(r => r.some(x => x.trim()));
      if (F.length) out.push(READ.grid(F, blank(name, { tab: s.getAttribute('name') || '' })));
    }
    if (out.length > 1) out.forEach(S => S.rows.forEach(r => { r.g = S.tab })); return out;
  }
  /* Word：有表格就讀表格，沒有就一行一行讀 */
  async function docx(files, name) {
    const doc = await xml(files, 'word/document.xml'), up = n => { for (n = n.parentNode; n; n = n.parentNode) if (n.localName === 'tbl') return n }, line = p => [...p.getElementsByTagNameNS('*', '*')].map(n => n.localName === 't' ? n.textContent : /^(?:br|cr)$/.test(n.localName) ? '\n' : n.localName === 'tab' && n.parentNode.localName === 'r' ? '\t' : '').join('');
    const out = tag(doc, 'tbl').filter(t => !up(t)).map(t => tag(t, 'tr').filter(r => up(r) === t).map(r => tag(r, 'tc').filter(c => up(c) === t).map(c => tag(c, 'p').map(line).join('\n')))).filter(F => F.some(r => r.filter(x => x.trim()).length > 1)).map(F => READ.grid(F, blank(name)));
    return out.length ? out : READ.texts(tag(doc, 'p').filter(p => !/^(?:heading|title|subtitle|\d$)/i.test(tag(p, 'pStyle')[0]?.getAttributeNS(p.namespaceURI, 'val') || '')).map(line).join('\n'), name);
  }

  /* Anki：一種卡片（note type）一張表，因為每一種的欄位不一樣 */
  async function apkg(files, name, at) {
    let raw = await files.get(at)(); if (at.endsWith('b')) { await add('assets/vendor/fzstd.js'); raw = fzstd.decompress(raw) }
    const db = new (await engine()).Database(raw), all = q => { const r = db.exec(q)[0]; return r ? r.values : [] };
    try {
      /* 新版的表格用了 Anki 自己的排序規則（unicase），別的程式查不了：這是記憶體裡的副本，把定義裡的那幾個字拿掉就好 */
      db.run("pragma writable_schema=on; update sqlite_master set sql = replace(sql, 'COLLATE unicase', '') where sql like '%unicase%'; pragma writable_schema=reset");
      const has = t => all(`select 1 from sqlite_master where type='table' and name='${t}'`).length > 0; let decks = {}, types = {};
      if (has('notetypes')) { all('select id, name from decks').forEach(([i, n]) => { decks[i] = String(n).replace(/\x1f/g, '::') }); all('select id, name from notetypes').forEach(([i, n]) => { types[i] = { name: n, cols: [] } }); all('select ntid, ord, name from fields').forEach(([t, o, n]) => { if (types[t]) types[t].cols[o] = n }) }
      else { const [d, m] = all('select decks, models from col')[0].map(x => JSON.parse(x)); for (const i in d) decks[i] = d[i].name; for (const i in m) types[i] = { name: m[i].name, cols: m[i].flds.sort((a, b) => a.ord - b.ord).map(f => f.name) } }
      const home = new Map(all('select nid, min(did) from cards group by nid')), by = new Map();
      for (const [id, mid, flds] of all('select id, mid, flds from notes order by id')) {
        if (!by.has(mid)) by.set(mid, blank(name, { kind: types[mid]?.name || '', cols: types[mid]?.cols || [] }));
        const S = by.get(mid); S.rows.push({ f: String(flds).split('\x1f').map(x => READ.flat(x, S.lost, true)), g: decks[home.get(id)] || '' });
      }
      const L = [...by.values()].sort((a, b) => b.rows.length - a.rows.length); if (!L.length) throw Error('這個牌組檔裡沒有卡片。');
      /* 牌組名稱要全部一起看，才知道第一層是不是一樣 */
      const joint = READ.group({ name, rows: L.flatMap(S => S.rows) }); L.forEach(S => { S.name = joint.name }); return L;
    } finally { db.close() }
  }

  /* 一個檔案（File 或 Blob）→ 幾張 sheet */
  async function read(blob, file) {
    const a = new Uint8Array(await blob.slice(0, 4000).arrayBuffer()), name = READ.title(file), is = (...x) => x.every((v, i) => a[i] === v); if (!a.length) throw Error('這個檔案是空的。');
    if (is(0x50, 0x4b)) {
      const files = await unzip(blob), at = ['collection.anki21b', 'collection.anki21', 'collection.anki2'].find(f => files.has(f)); if (at) return apkg(files, name, at);
      if (files.has('xl/workbook.xml')) return xlsx(files, name); if (files.has('word/document.xml')) return docx(files, name);
      throw Error('讀不了這種檔案。可以用 .txt、.csv、.xlsx、.docx 或 Anki 的 .apkg。');
    }
    if (is(0xd0, 0xcf, 0x11, 0xe0)) throw Error('這是舊版的 .doc 或 .xls。另存成 .docx 或 .xlsx 再匯入。');
    if (is(0x25, 0x50, 0x44, 0x46)) throw Error('讀不了 PDF。打開 PDF 把文字複製下來，貼到上面的框框。');
    if (!is(0xff, 0xfe) && !is(0xfe, 0xff) && a.includes(0)) throw Error('讀不了這種檔案。可以用 .txt、.csv、.xlsx、.docx 或 Anki 的 .apkg。');
    if (blob.size > 2e7) throw Error('這個檔案太大了，分成幾份再匯入。');
    const t = READ.decode(new Uint8Array(await blob.arrayBuffer())); if (/^\s*C[01]\.[A-Za-z0-9+/=\s]{40,}$/.test(t)) throw Error('這是備份檔，不是單字。到「換手機、備份」那裡按「還原」。'); return READ.texts(t, name);
  }
  return { read };
})();
