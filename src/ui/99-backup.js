/* 換手機、備份：每張卡的進度、匯入的單字、練習題的作答紀錄，合成一串文字。能壓縮就壓縮（開頭是 C1.），不能就原樣（C0.）。
   存成檔案和複製出來的是同一串。還原時，裡面有的換成裡面的；這台裝置上另外匯入的單字和它們的進度會留著。 */
const BACKUP = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], KEY = document.documentElement.dataset.key, MINE = KEY + '-p';
  const b64 = { to: a => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s) }, from: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)) };
  const pipe = async (a, s) => new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(s)).arrayBuffer());
  async function pack() {
    const a = new TextEncoder().encode(JSON.stringify({ q: JSON.parse(localStorage.getItem(KEY)) || {}, p: CARDS.mem, k: CARDS.own }));
    try { return 'C1.' + b64.to(await pipe(a, new CompressionStream('deflate-raw'))) } catch (e) { return 'C0.' + b64.to(a) }
  }
  const HURT = '備份碼不完整，重新複製一次試試。', all = (o, f) => o && typeof o === 'object' && Object.entries(o).every(f), nums = (r, n) => Array.isArray(r) && r.length === n && r.every(Number.isFinite);
  /* 內容是從外面來的，每個欄位都要對才收 */
  const isDeck = D => /^[a-z0-9]{1,16}$/.test(D?.id) && typeof D.name === 'string' && Number.isFinite(D.at) && Array.isArray(D.g) && D.g.every(x => typeof x === 'string') && Array.isArray(D.c) && D.c.every(c => Array.isArray(c) && c.length === 8 && /^[a-z0-9]+\.[a-z0-9]+$/.test(c[0]) && Number.isInteger(c[1]) && c.every((x, i) => i === 1 || typeof x === 'string'));
  async function unpack(s) {
    s = s.replace(/\s+/g, ''); const m = s.match(/^(C[01])\.([A-Za-z0-9+/=]+)$/); if (!m) throw Error('這不是備份碼。要整串貼上，開頭是 C1. 或 C0.。'); let a, o;
    try { a = b64.from(m[2]) } catch (e) { throw Error(HURT) }
    if (m[1] === 'C1') { if (!('DecompressionStream' in window)) throw Error('這個瀏覽器太舊，打不開這份備份。更新系統之後再試。'); try { a = await pipe(a, new DecompressionStream('deflate-raw')) } catch (e) { throw Error(HURT) } }
    try { o = JSON.parse(new TextDecoder().decode(a)) } catch (e) { throw Error(HURT) }
    if (!all(o?.p?.c, ([, r]) => nums(r, 7)) || !(o.k === undefined || (Array.isArray(o.k) && o.k.every(isDeck)))) throw Error('備份的內容不對，讀不出來。');
    if (!all(o.p.g ?? {}, ([, g]) => Number.isFinite(g?.n) && nums(g.x, 2) && nums(g.t, 2))) o.p.g = {}; o.k ??= []; return o;
  }
  async function restore({ q, p, k }) {
    const now = CARDS.mem, mine = CARDS.own.filter(D => !k.some(x => x.id === D.id)); p.g ??= {};
    for (const D of mine) { for (const c of D.c) if (now.c[c[0]]) p.c[c[0]] = now.c[c[0]]; if (now.g[D.id]) p.g[D.id] = now.g[D.id] } p.v = now.v + 1;
    if (k.length) await STORE.swap([...mine, ...k]); localStorage.setItem(KEY, JSON.stringify(q || {})); localStorage.setItem(MINE, JSON.stringify(p)); location.reload();
  }

  const say = t => { $('.cd-out').innerHTML = `<p>${t}</p>` }, apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  async function toFile() {
    const d = new Date(), two = n => String(n).padStart(2, '0'), name = `Cloze 備份 ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.txt`, f = new File([await pack()], name, { type: 'text/plain' });
    if (apple && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); say('選「儲存到檔案」的話，之後按「還原」就選得到它。') } catch (e) { if (e.name !== 'AbortError') copy() } return }      /* iPhone：主畫面的 App 不能直接下載，用分享選單存到「檔案」 */
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); say(`存成「${name}」了，在下載的資料夾裡。`);
  }
  async function copy() {
    let s; const made = pack().then(x => s = x);
    try { if (window.ClipboardItem && navigator.clipboard?.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': made.then(x => new Blob([x], { type: 'text/plain' })) })]); else await navigator.clipboard.writeText(await made); return say('複製好了。貼到備忘錄存起來，或直接到新的地方貼上。') } catch (e) { }      /* 先交出一個還沒做好的內容：Safari 只准在按下去的當下複製 */
    try { await navigator.clipboard.writeText(await made); say('複製好了。貼到備忘錄存起來，或直接到新的地方貼上。') }
    catch (e) { say('這個瀏覽器不能自動複製。長按下面的文字，全選之後複製。'); const t = document.createElement('textarea'); t.readOnly = true; t.rows = 4; t.setAttribute('aria-label', '備份碼'); t.value = await made; $('.cd-out').append(t); t.focus(); t.select() }
  }
  function ask() {
    const out = $('.cd-out'); out.innerHTML = '<textarea rows="3" aria-label="貼上備份碼" placeholder="把整串備份碼貼在這裡，或選備份檔" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea><p class="cd-msg" role="status"></p><p class="cd-do"><button type="button" class="btn">讀取</button><label class="btn ghost im-f"><input type="file">選備份檔</label><button type="button" class="btn ghost">取消</button></p>';
    const t = $('textarea', out), msg = $('.cd-msg', out), [ok, no] = $$('.cd-do button', out), f = $('input', out); let data; t.focus({ preventScroll: true });
    const tell = async s => {
      try {
        data = await unpack(s); const cards = Object.keys(data.p.c).length, n = data.k.length, w = data.k.reduce((a, D) => a + D.c.length, 0), more = CARDS.own.filter(D => !data.k.some(x => x.id === D.id)).length;
        msg.textContent = `這份備份裡有 ${cards} 張背過的卡${n ? `、匯入的單字 ${n} 組共 ${w} 個` : ''}、${Object.keys(data.q?.q || {}).length} 題作答紀錄。還原之後，這台裝置現在的進度會換成這些${more ? `；這台裝置上另外匯入的 ${more} 組會留著` : ''}。`; ok.textContent = '確定還原';
      } catch (e) { data = null; ok.textContent = '讀取'; msg.textContent = READ.cjk(e.message) ? e.message : HURT }
    };
    no.addEventListener('click', () => { out.innerHTML = '' }); t.addEventListener('input', () => { data = null; ok.textContent = '讀取' });
    f.addEventListener('change', async () => { if (f.files[0]) await tell(await f.files[0].text()); f.value = '' });
    ok.addEventListener('click', async () => { if (!data) return tell(t.value); try { await restore(data) } catch (e) { msg.textContent = '存不下來，沒有還原。可能是無痕模式，或手機空間滿了。' } });
  }
  document.addEventListener('click', e => { const d = e.target.closest('.cd-keep [data-do]')?.dataset.do; if (d === 'file') toFile(); else if (d === 'copy') copy(); else if (d === 'back') ask() });
  return { pack, unpack };
})();
