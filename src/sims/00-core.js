/* 互動練習。每個 <figure data-sim="名字"> 由 SIM[名字] 建立；app.js 換到那一節時呼叫 mountSims(那一節)。 */
const SIM = {};
function mountSims(root) { root.querySelectorAll('[data-sim]:not([data-on])').forEach(el => { el.dataset.on = 1; try { SIM[el.dataset.sim](el, JSON.parse(el.dataset.o || '{}')) } catch (err) { console.error(el.dataset.sim, err) } }) }
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e };
