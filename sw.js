/* 離線用：網頁先抓新的，抓不到才用存好的；樣式與程式的網址帶版本號，存過就直接用。
   網站根目錄的 sw.js 由 src/build.py 產生。快取是整個網域共用的，所以只清自己（cloze- 開頭）的舊版本；語音檔另外放，更新網站時不用重抓。 */
const NAME = 'cloze-76bb185453', SAY = 'cloze-say', FILES = ["./", "assets/cloze.css?v=2d0a4cba", "assets/cloze-sans.woff2?v=73a84aa0", "assets/cloze-sans-italic.woff2?v=73c6a9d1", "assets/cloze-tc.woff2?v=10b82cb9", "assets/sims.js?v=d51218ad", "assets/cloze.js?v=23f9878f", "assets/app.js?v=9eab8902", "assets/cloze-roots.txt?v=0bd891fb", "assets/icon.svg", "assets/licenses.txt", "manifest.webmanifest"];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES))) });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('cloze-') && n !== NAME && n !== SAY).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.includes('/assets/say/')) return e.respondWith(sound(r).catch(() => Response.error()));
  const page = r.mode === 'navigate', key = page ? new URL('./', self.registration.scope).href : r;      /* 只有一頁，不管網址後面帶什麼 */
  const store = res => { if (res.ok) { const copy = res.clone(); caches.open(NAME).then(c => c.put(key, copy)) } return res };
  const saved = () => caches.open(NAME).then(c => c.match(key));
  if (page) e.respondWith(fetch(r).then(store).catch(saved));
  else e.respondWith(saved().then(hit => hit || fetch(r).then(store)));
});
/* 語音檔：聽過的存起來，沒有網路也能播。檔名就是內容的代號，存了就不用再問。
   手機播聲音時是一段一段要的（Range），iPhone 一定要拿到 206 和它指定的那一段才肯播，所以從存好的整個檔案切給它 */
async function sound(r) {
  const c = await caches.open(SAY); let res = await c.match(r.url);
  if (!res) { res = await fetch(r.url); if (res.status !== 200) return res; await c.put(r.url, res.clone()) }
  const m = /^bytes=(\d*)-(\d*)$/.exec(r.headers.get('range') || ''); if (!m || (!m[1] && !m[2])) return res;
  const b = await res.arrayBuffer(), n = b.byteLength, a = m[1] ? +m[1] : Math.max(0, n - m[2]), z = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  if (a >= n) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${n}` } });
  return new Response(b.slice(a, z + 1), { status: 206, headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(z - a + 1), 'Content-Range': `bytes ${a}-${z}/${n}`, 'Accept-Ranges': 'bytes' } });
}
