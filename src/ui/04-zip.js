/* 把一段文字壓成可以搬來搬去的一串，備份和同步共用。能壓縮就壓縮（開頭是 C1.），瀏覽器太舊就原樣（C0.）。 */
const ZIP = (() => {
  const b64 = { to: a => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s) }, from: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)) };
  const pipe = async (a, s) => new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(s)).arrayBuffer());
  async function pack(text) { const a = new TextEncoder().encode(text); try { return 'C1.' + b64.to(await pipe(a, new CompressionStream('deflate-raw'))) } catch (e) { return 'C0.' + b64.to(a) } }
  /* 打不開就丟出錯誤，訊息是代號：what 不是這種格式、old 瀏覽器太舊、hurt 不完整 */
  async function open(s) {
    const m = s.replace(/\s+/g, '').match(/^(C[01])\.([A-Za-z0-9+/=]+)$/); if (!m) throw Error('what'); let a; try { a = b64.from(m[2]) } catch (e) { throw Error('hurt') }
    if (m[1] === 'C1') { if (!('DecompressionStream' in globalThis)) throw Error('old'); try { a = await pipe(a, new DecompressionStream('deflate-raw')) } catch (e) { throw Error('hurt') } } return new TextDecoder().decode(a);
  }
  return { pack, open };
})();
