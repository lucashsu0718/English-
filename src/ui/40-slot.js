/* 第二步：每一句出現一陣子之後，空格才填進去 */
Cloze.add(() => {
  const el = document.querySelector('.slot'); if (!el) return;
  const cap = Cloze.captions(el), bs = [...el.querySelectorAll('.sl')].map(e => { const [a, z] = e.dataset.at.split(' ').map(Number); return { e, at: a + (z - a) * .4 } });
  Cloze.scene(el, { frame(p) { cap(p); bs.forEach(b => b.e.classList.toggle('fill', p >= b.at)) } });
});
