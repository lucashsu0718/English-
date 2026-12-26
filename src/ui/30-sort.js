/* 第一步：十個選項先散在畫面上，捲到一半時依詞性排成三欄。位置每次依畫面大小重算 */
Cloze.add(() => {
  const el = document.querySelector('.sort'); if (!el) return;
  const st = el.querySelector('.sort-st'), cs = [...st.querySelectorAll('.sort-c')], hs = [...st.querySelectorAll('.sort-h')], cap = Cloze.captions(el), K = ['n', 'v', 'adj'];
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, mess = cs.map(() => [rnd(), rnd()]);
  let box = null;
  const measure = () => {
    const W = st.clientWidth, H = st.clientHeight, top = Math.max(84, H * .14), colW = Math.min(W - 32, 640) / 3, x0 = (W - colW * 3) / 2, gap = Math.min(54, H * .065);
    const n = { n: 0, v: 0, adj: 0 };
    box = { W, H, head: K.map((k, i) => [x0 + colW * i + 6, top]), cells: cs.map((c, i) => { const k = c.dataset.k, j = n[k]++, w = c.offsetWidth, ci = K.indexOf(k); const gx = (i % 2) * .5 + .04 + mess[i][0] * .32, gy = Math.floor(i / 2); return { w, h: c.offsetHeight, a: [Math.min(W - w - 12, gx * (W - 24) + 12), top - 20 + gy * Math.min(76, H * .085) + mess[i][1] * 18], b: [x0 + colW * ci + 4, top + 44 + j * gap] } }) };
  };
  addEventListener('resize', () => box = null);
  Cloze.scene(el, {
    frame(p) {
      cap(p); if (!box || box.W !== st.clientWidth) measure();
      const t = Cloze.ramp(p, .32, .62);
      cs.forEach((c, i) => { const q = box.cells[i], x = q.a[0] + (q.b[0] - q.a[0]) * t, y = q.a[1] + (q.b[1] - q.a[1]) * t; c.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; c.classList.toggle('on', t > .9) });
      hs.forEach((e, i) => { e.style.transform = `translate3d(${box.head[i][0].toFixed(1)}px,${box.head[i][1].toFixed(1)}px,0)`; e.classList.toggle('on', t > .6) });
    }
  });
});
