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

## 單字卡

- `05-srs.js` 只算「下次什麼時候」，不碰畫面。改了之後跑 `node tests/srs.mjs`。
- `97-cards.js` 管一組一組的卡片：學測片語（讀各節的 `.ph>li`）和匯入的單字、每天的份量、`#sP` 那一頁、背的時候的全螢幕卡片。
- `06-read.js` 把貼上的文字變成卡片：認分隔符號、編碼、標題列、每一欄是什麼。只有計算，改了之後跑 `node tests/read.mjs`。`07-files.js` 讀檔案（Excel、Word、Anki），`98-import.js` 是匯入和「看全部的卡」的畫面。匯入的內容一律當純文字，畫面上顯示前要跳脫（`esc`），不要直接放進 `innerHTML`。
- 背的畫面有兩種背法，共用 `97-cards.js` 的 `frame()`、`ask()`、`flip()`：照時間背（`start()`、`press()`、`end()`），和「一次背全部」（`choose()`、`sweep()`、`tell()`、`finish()`，`ses.run` 有東西就是它）。後者的排程規則是 `SRS.pass`，還沒背完的順序存在 `localStorage` 的 `cloze-r`。
- `07-roots.js` 查一個字有哪些字根、怎麼拆、一堆字怎麼分組，只有計算；資料從 `src/roots/` 來，第一次用到才下載，還沒下載好的時候查什麼都是 `null`，用到的地方要能照常運作。改了之後跑 `node tests/roots.mjs`。`98-roots.js` 是「照字根排列」的畫面；只背一個字根用 `CARDS.sweep(…, true)`，這種不存進 `cloze-r`，才不會蓋掉上次還沒背完的。
- `09-layer.js` 是蓋住整個畫面的那一層，背卡片、匯入和字根共用，手機按「返回」就會關掉。新的全螢幕畫面也用它。
- 片語的朗讀用一個 `<audio>` 播 `assets/say/` 的檔案，一定要在點擊的當下呼叫 `play()`。不要改回 `speechSynthesis`：iPhone 開著靜音時它不會出聲。匯入的單字沒有語音檔，才用 `speechSynthesis`，而且先播一小段無聲的檔案，讓 iPhone 當成媒體聲音。`sw.js` 會把聽過的存起來，並回應 iPhone 要的 206 分段。
- 進度在 `localStorage` 的 `cloze-p`。一張卡是 `[狀態, 到期, 間隔, 難易度, 步驟, 看過幾次, 忘過幾次]`，片語的代號是 6 碼，匯入的是「組的代號.字的代號」。匯入的單字內容在 IndexedDB 的 `cloze`。格式上線後不要改，改了舊的進度會讀不到。

## 登入和同步

- `99-cloud.js` 管帳號和同步，`99-me.js` 是 `#sU` 那一頁，`05-merge.js` 只算「兩邊的紀錄怎麼合」。改了合併規則，跑 `node tests/merge.mjs`；改了其他的，跑 `python3 tests/login.py`。
- 要存的分成一份一份：`quiz` 作答、`cards` 單字卡的進度、`run` 還沒背完的「一次背全部」、`d.代號` 每一組匯入的單字。只送有變的那幾份。
- 裝置上留著「上次同步完的樣子」（IndexedDB 的 `cloze-sync`），合的時候三份一起比：只有一邊改過就用那一邊，兩邊都改過才要選。少了它就分不出「這台刪掉了」和「這台還沒拿到」。
- 刪掉牌組要經過 `CARDS.drop()`，它會在 `mem.z` 留下記號。手上沒有、又沒有記號的，會當成被瀏覽器清掉了，從雲端拿回來。
- 改了作答或單字卡的紀錄，存檔時會呼叫 `CLOUD.touch()`，大約十秒到一分鐘內送出。`CLOUD.state` 是空的就是同步好了。
- 只在登入後出現的東西加 `data-login="1"`，只在登入前出現的加 `data-login="0"`。
