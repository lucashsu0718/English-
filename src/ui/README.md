# src/ui

首頁的每一段、內頁樣式和互動。`src/build.py` 照檔名順序把 `*.css` 接成 `assets/cloze.css`、`*.js` 接成 `assets/cloze.js`、`*.html` 接成首頁。檔名前面的數字就是順序。

## 首頁的一段

一段是一個 `<section>`：

- `class="band"`：一般的段落，裡面放 `<div class="wrap">`。`.alt` 是淺灰底，`.dark` 永遠是深色。
- `class="scene"`：黏住的場景。`style="--len:300vh"` 是要捲多長；裡面的 `.pin` 會黏在畫面上，字幕是 `<div class="beat" data-at=".2 .5">`，兩個數字是出現和消失的進度（0 到 1）。
- 捲進畫面才浮上來的東西加 `class="rise"`。

場景的程式寫法：

```js
Cloze.add(() => {
  const el = document.querySelector('.sort'); if (!el) return;
  const cap = Cloze.captions(el);
  Cloze.scene(el, { frame(p) { cap(p); /* p 是進度，依它畫圖 */ } });
});
```

開發時在網址加 `?only=again`，就只跑 `.again` 那一個場景。

## 規則

- 顏色、圓角、字級只用 `00-base.css` 裡的變數，日間和夜間才會一起對。
- 標題的字（`h1`～`h4`、`.d`）用的是只收錄了用到的字的小字型。JavaScript 才產生的標題，要在 HTML 的 `data-d="…"` 列出來，建置時才收得到。
- 圖示用 CSS 或 SVG 畫，不用表情符號。按得到的東西至少 44px 高。
- 有動畫的都要在 `prefers-reduced-motion` 時停下來；沒有 JavaScript 時內容也要看得到。

## 背片語

- `05-srs.js` 只算「下次什麼時候」，不碰畫面。改了之後跑 `node tests/srs.mjs`。
- `97-cards.js` 讀各節的片語清單（`.ph>li`），管每天的份量、`#sP` 那一頁和背的時候的全螢幕卡片。
- 朗讀用一個 `<audio>` 播 `assets/say/` 的檔案，一定要在點擊的當下呼叫 `play()`。不要改回 `speechSynthesis`：iPhone 開著靜音時它不會出聲。`sw.js` 會把聽過的存起來，並回應 iPhone 要的 206 分段。
- 紀錄在 `localStorage` 的 `cloze-p`。一張卡是 `[狀態, 到期, 間隔, 難易度, 步驟, 看過幾次, 忘過幾次]`。格式上線後不要改，改了舊的進度會讀不到。
