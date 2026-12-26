/* 開場：113～115 學測文意選填的三十個選項，加上第二篇的句型字，像遠近不同的星星慢慢飄；往下捲時往上散開。
   字的顏色是它的詞性。只用 Canvas 2D，不需要 WebGL；減少動態時只畫一張不動的。 */
Cloze.add(() => {
  const el = document.querySelector('.hero'); if (!el) return;
  const cv = el.querySelector('canvas'), g = cv.getContext('2d'), copy = el.querySelector('.copy'), cap = Cloze.captions(el);
  const W = 'n:bridge n:sorrow n:hope n:mechanism v:passed on v:brought forth v:housed adj:manageable adj:fateful p:departed n:reference n:celebration n:restoration v:bearing v:retained v:survived adj:familiar adj:faithful adj:silent p:noted n:atmosphere n:risk n:function v:retain v:delay v:depend on v:point to adj:unproductive adj:minimal adj:dramatic v:make v:let v:have x:with adv:hardly adv:never x:despite v:remember v:look forward to adv:remarkably n:enthusiasts n:shelter n:temperature adj:affordable p:neglected v:absorb n:benefits p:maintained'.split(' ').reduce((a, x) => { if (x.includes(':')) a.push(x.split(':')); else a[a.length - 1][1] += ' ' + x; return a }, []);
  const col = { n: '#86b4ff', v: '#ff9466', adj: '#5ee08f', adv: '#c9a2ff', p: '#5fd3ea', x: '#9ba6b2' };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cols = 4, items = W.map(([k, w], i) => ({ w, c: col[k], x: ((i % cols) + .15 + rnd() * .7) / cols, y: (Math.floor(i / cols) + rnd() * .6) / Math.ceil(W.length / cols), z: .2 + rnd() * .8, ph: rnd() * 6.28 }));
  let cw = 0, ch = 0, k = 1;
  const fit = () => { const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return false; k = Math.min(devicePixelRatio || 1, 2); if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k) } cw = w; ch = h; return true };
  const font = getComputedStyle(document.documentElement).getPropertyValue('--sans');
  function draw(p, t) {
    if (!fit()) return; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, cw, ch); g.textBaseline = 'middle'; g.textAlign = 'center';
    const lift = p * ch * 1.15, cx = cw / 2, cy = ch * .44, r0 = Math.min(cw, ch) * .34;
    for (const o of items) {
      const s = 11 + o.z * 17, span = ch + 160, y = ((o.y * span - t * (4 + o.z * 9) - lift * o.z) % span + span) % span - 80, x = o.x * cw + Math.sin(t * .07 + o.ph) * 14 * o.z;
      const d = Math.hypot((x - cx) / 1.5, y - cy) / r0, near = Math.min(1, Math.max(.05, (d - .6) / .7)) * (y > ch * .7 ? .35 : 1);      /* 字標和下面的字附近，飄的字淡一點 */
      g.globalAlpha = (.07 + o.z * .26) * near * (1 - Cloze.ramp(p, .55, .95) * .7); g.fillStyle = o.c; g.font = `${o.z > .7 ? 600 : 500} ${s.toFixed(1)}px ${font}`; g.fillText(o.w, x, y);
    }
    g.globalAlpha = 1;
  }
  Cloze.scene(el, {
    live: true,
    frame(p, t) { cap(p); draw(p, t); const f = Cloze.ramp(p, .22, .5); copy.style.opacity = (1 - f).toFixed(3); copy.style.transform = `translate3d(0,${(-f * 48).toFixed(1)}px,0)`; copy.style.visibility = f > .99 ? 'hidden' : 'visible' }
  });
});
