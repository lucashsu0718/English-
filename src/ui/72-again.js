/* 忘記與複習：虛線是只看一次，實線是每次快忘記時再看一次。畫到哪裡由捲動決定。
   複習的時間和 05-srs.js 一樣（每次都按「良好」）：隔 1 天、3 天、8 天，最後一次在考前一週。線的形狀只是示意，不是量出來的 */
Cloze.add(() => {
  const el = document.querySelector('.again'), box = el?.querySelector('.again-box'); if (!box) return;
  const cap = Cloze.captions(el), LOW = .5, at = [0, .13, .32, .6, .85], names = ['', '隔 1 天', '再隔 3 天', '再隔 8 天', '考前一週'];      /* at：每次複習在橫軸上的位置，1 是學測當天 */
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), mk = (t, c, p = svg) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); if (c) e.setAttribute('class', c); p.append(e); return e }, set = (e, o) => { for (const k in o) e.setAttribute(k, o[k]) };
  const cut = ['a', 'b'].map(k => { const c = mk('clipPath'); c.id = 'again-' + k; return mk('rect', '', c) }), ax = mk('path', 'ax'), ex = mk('path', 'ex'), no = mk('path', 'no'), ok = mk('path', 'ok'); set(no, { 'clip-path': 'url(#again-a)' }); set(ok, { 'clip-path': 'url(#again-b)' });
  const dots = at.slice(1).map(() => mk('circle')), say = (c, t) => { const s = document.createElement('span'); s.className = c; s.textContent = t; box.append(s); return s }, tags = names.slice(1).map(t => say('again-d', t)), once = box.querySelector('.again-n'); say('again-e', '學測'); box.prepend(svg);
  let W = 0, H = 0;
  function fit() {
    if (W === box.clientWidth && H === box.clientHeight) return; W = box.clientWidth; H = box.clientHeight; set(svg, { viewBox: `0 0 ${W} ${H}` });
    const P = (x, y) => `${(x * W).toFixed(1)} ${((1 - y) * H).toFixed(1)}`, path = (f, a, z, n = 40) => [...Array(n + 1)].map((_, i) => { const x = a + (z - a) * i / n; return P(x, f(x)) });
    set(ax, { d: `M0 ${H}H${W}` }); set(ex, { d: `M${W} 0V${H}` }); set(no, { d: 'M' + path(x => Math.pow(LOW, x / at[1]), 0, 1, 90).join('L') });
    set(ok, { d: 'M' + at.flatMap((a, i) => { const z = at[i + 1] ?? 1, full = i < 4 ? z - a : (z - a) * 2.6; return path(x => Math.pow(LOW, (x - a) / full), a, z) }).join('L') });
    dots.forEach((c, i) => set(c, { cx: at[i + 1] * W, cy: 0, r: 6 })); tags.forEach((t, i) => t.style.left = at[i + 1] * 100 + '%'); once.style.left = .3 * W + 'px'; once.style.top = (1 - Math.pow(LOW, .3 / at[1])) * H - 30 + 'px';
  }
  Cloze.scene(el, {
    frame(p) {
      cap(p); fit(); const a = Cloze.ramp(p, 0, .2) * .92 + .08, x = Cloze.ramp(p, .27, .48) * .34 + Cloze.ramp(p, .56, .8) * .67;
      set(cut[0], { x: -9, y: -20, width: a * W + 9, height: H + 40 }); set(cut[1], { x: -9, y: -20, width: x ? x * W + 9 : 0, height: H + 40 });
      dots.forEach((c, i) => { const on = x >= at[i + 1] ? 1 : 0; c.style.opacity = on; tags[i].style.opacity = on }); once.style.opacity = a > .35 ? 1 : 0;
    }
  });
});
