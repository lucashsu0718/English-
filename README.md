# Cloze

「空格會說話」：學測英文綜合測驗與文意選填的複習網站。25 節觀念、554 個片語、227 題練習，每個選項都有詳解。

第一篇教你看空格判斷詞性：選項分類、看空格位置、對單複數和時態，還有 113～115 學測文意選填的逐格示範和一篇互動文意選填。第二篇整理句型後面接什麼：使役動詞、感官動詞、with 的句型、to V 還是 V-ing、to 是介系詞、助動詞、形容詞句型、分詞構句、that 子句用原形、假設語氣、倒裝、比較和主詞動詞一致。附錄有速查總表和考前檢核表。

第三篇是 14 節片語，其中 272 個標了在哪一年的學測或指考出現過。每一節可以遮住中文或英文自己考自己；「單字卡」把全部片語做成卡片，用和 Anki 一樣的間隔複習（SM-2）每天背，背過的在考前最後一週都會再出現一次。

想一次複習全部，按「一次背全部」：選全部牌組、某一組或某個小組（也可以只選還沒背的、背過的、不熟的），每一張都會背到，不受每天幾個的限制。不熟的隔幾張再出現，到記得為止；背到一半離開，下次可以接著背。結果算進進度，而且會把之後的複習分散到不同天。

自己的單字也能匯入，和片語一起背：在「單字卡」按「匯入單字」，貼上「英文 中文」一行一個的文字，或選檔案（文字檔、CSV、Excel、Word 的表格、Anki 的 `.apkg`，可以一次選很多個）。程式會自己認分隔符號、編碼和每一欄是什麼，認錯了可以改。匯入的單字分成一組一組，各自有每天的份量，可以改、加、刪；同樣的字再匯入一次是更新內容，進度不變。每一組都能刪掉，學測片語也可以（進度會留著，之後放得回來）。

匯入的單字可以「照字根排列」：同一個字根的排在一起（spect「看」：inspect、respect、expect），點開看來源、每一段的意思和同字根的其他字。可以只背一個字根、照字根的順序把全部背一次，或讓每天的新單字照字根出現。沒有字根的排在最後。還沒匯入也能翻整張字根表，一共九百多組。

外觀和 [solunar](https://github.com/lucashsu0718/solunar.github.io)、[Tides](https://github.com/lucashsu0718/tides) 同一套：首頁往下滑是介紹，各節一次顯示一節，作答紀錄、錯題本、搜尋和夜間配色都一樣。開過一次之後，離線也能用。

不登入也能用全部的功能，進度存在裝置裡。用 email 和密碼登入之後，單字卡的進度、匯入的單字和作答紀錄會自動存到雲端，每台裝置都一樣：兩台都背過就合在一起，沒有網路的時候先留在裝置裡，連上再補。不想登入，也可以在「單字卡」那一頁存一份備份檔自己搬。

## 打開網站

第一次要在 GitHub 打開網頁功能，用瀏覽器操作一次就好：

1. **Settings → Pages**，Branch 選 `main`、資料夾選 `/ (root)`，按 **Save**。
2. 等幾分鐘，打開 <https://lucashsu0718.github.io/English-/>。

用手機的瀏覽器打開後，選「加到主畫面」，就會像 App 一樣有自己的圖示。

## 改內容

文字和題目都在 `src/content/`。改完執行下面這行，再把變動推上 GitHub：

```
python3 src/build.py
```

只需要 Python 3。`index.html`、`sw.js`、`assets/cloze.css`、`assets/cloze.js`、`assets/sims.js`、`assets/cloze-roots.txt` 是產生出來的，不要直接改。標題出現新的字時，程式會重做標題字型，需要 `pip install fonttools brotli`；沒裝也能用，新字會先用系統字型顯示。

一節的第一行：

```
#S 9|使役動詞：~make、have、let、get、help|2a
```

依序是節次、標題（`~` 是可以換行的地方）、單元（`1`、`2a`～`2c`、`3a`～`3c`、`附錄`）、近三年學測考過的年度（可省略）。

片語寫在 `[deck]` 和 `[/deck]` 中間，一行一個，會同時變成那一節的清單和「單字卡」裡的學測片語：

```
lead to|導致；通往|Too much stress can ==lead to== health problems.|壓力太大會導致健康問題。|後面接名詞或 V-ing|108,114
```

依序是片語、中文、例句（`==…==` 標出片語）、例句翻譯、備註（可空白）、考過的年度（可空白，`108z` 是 108 指考）。改中文或例句不會影響已經背的進度；改片語本身，那一張會變成新的卡。

片語的朗讀播的是 `assets/say/` 裡做好的語音檔（匯入的單字用裝置內建的語音）。新增或修改片語、例句之後，那一個會先改用裝置內建的語音（iPhone 要關掉靜音才聽得到）；要補語音檔，照 `src/say.py` 開頭的說明執行，再重新建置一次。

題目的寫法：

```
#Q 新編|single|B|core
The teacher made the students {_} the essay again.
A. to rewrite :: 主動的 make 後面不加 to
B. rewrite :: make＋受詞＋原形
C. rewriting :: make 叫人去做事時，後面不接 V-ing
D. rewritten :: 學生是自己重寫，不是被重寫
```

行內的記號：

| 寫法 | 變成 |
|---|---|
| `**粗體**` | 粗體 |
| `*He made me cry.*` | 英文例句（斜體） |
| `==cry==` | 螢光筆標出決定詞形的字 |
| `{n:名詞}`、`{v:原形}`、`{adj:形容詞}`、`{adv:副詞}`、`{p:p.p.}`、`{ph:片語}` | 詞性標籤 |
| `{_}`、`{_21}` | 空格（可以帶題號） |
| `{s9}`、`{s9:使役動詞}` | 連到第 9 節 |

區塊：`[table 標題]…[/table]`（用 `|` 分欄）、`[box key|標題]`／`[box trap|標題]`／`[box note|標題]`…`[/box]`、`[eq]公式[/eq]`、`[ex]`…`[/ex]`（例句，一行一句，`✓` 對、`✗` 錯，` :: ` 後面是說明）、`[wk]`…`[/wk]`（逐格示範：題號|句子|位置|答案|為什麼）、`[steps 標題]`…`[/steps]`、`[fig 圖名]`（圖在 `src/figs/`）、`[sim cloze {"set":"roof"}|圖說]`（第 7 節的互動文意選填，題目在 `src/sims/cloze-data.js`）。

換年度時，改 `src/ui/05-srs.js` 開頭的 `EXAM`（學測第一天），首頁的倒數和片語的考前複習就會跟著換。

## 登入和同步

帳號和資料放在 [Supabase](https://supabase.com) 的免費專案。網址和公開金鑰寫在 `src/config.py` 的 `CLOUD`（公開金鑰本來就是給網頁用的，誰看得到什麼由資料庫的規則管）；改成 `None` 再建置一次，登入就整個收起來，其他功能照常。

- 資料表、安全規則和次數上限在 `supabase/migrations/`；註冊和刪除帳號的函式在 `supabase/functions/account/`。
- 註冊不寄確認信，所以也不能用信箱重設密碼。忘記密碼的話，到還登入著的裝置改，或換一個 email 註冊，裝置上的進度會帶過去。
- 免費專案大約一個禮拜沒有人用會暫停，這時網站照常能用，只是不會同步。一年內到 Supabase 的控制台按 **Resume project** 就會恢復，資料不會不見。
- 免費方案的資料庫上限是 500 MB，所以限制每個帳號 12 MB、全部 3,000 個帳號。

在自己的電腦上測：裝好 [Supabase CLI](https://supabase.com/docs/guides/local-development) 和 Docker，執行 `supabase start`，再用下面「檢查」裡的方法接過去。

## 檔案

| 位置 | 內容 |
|---|---|
| `src/content/` | 各節觀念、題目、附錄 |
| `src/figs/` | 圖：都是排好的字和格子，不畫插畫 |
| `src/sims/` | 第 7 節的互動文意選填 |
| `src/ui/` | 首頁的每一段、內頁樣式；`96-cloze.css` 是詞性標籤、空格、例句這些英文專用的元件；`05-srs.js` 是複習間隔的計算，`06-read.js`、`07-files.js` 讀匯入的文字和檔案，`08-store.js` 存匯入的單字，`97-cards.js` 是單字卡，`98-import.js` 是匯入的畫面，`07-roots.js`、`98-roots.js` 是照字根排列，`99-backup.js` 是備份，`05-merge.js` 把兩台裝置的紀錄合在一起，`99-cloud.js` 登入和同步，`99-me.js` 是帳號那一頁 |
| `supabase/` | 雲端的資料表、安全規則和函式 |
| `src/roots/`、`src/roots.py` | 字根表，和檢查它、產生 `assets/cloze-roots.txt` 的程式（寫法在 `src/roots/README.md`） |
| `src/config.py` | 網站名稱、網址、單元、雲端的網址和公開金鑰 |
| `src/build.py`、`src/layout.py` | 組成 `index.html`，挑出標題字型要用的字 |
| `assets/app.js` | 換節、作答、錯題本、搜尋 |
| `src/say.py`、`assets/say/` | 做語音檔的程式，和做好的語音檔（檔名是內容的代號） |
| `assets/vendor/` | 讀 Anki 的 `.apkg` 用的 [sql.js](https://github.com/sql-js/sql.js) 和 [fzstd](https://github.com/101arrowz/fzstd)（MIT 授權），選了 `.apkg` 才會下載 |
| `assets/cloze-phrases.txt` | 同一份片語的 Anki 匯入檔（產生出來的） |
| `tests/check.py`、`tests/login.py` | 整站檢查、登入和同步的檢查（`tests/files/` 是匯入用的範例檔） |
| `tests/srs.mjs`、`tests/read.mjs`、`tests/merge.mjs`、`tests/roots.mjs` | 複習間隔、讀單字、合併紀錄、查字根的檢查 |

## 檢查

```
python3 tests/check.py
```

會真的打開瀏覽器：每一節都打開、每一題都作答一次、互動文意選填做一次，把片語從頭背完一天、匯入各種檔案的單字、刪除牌組、一次背全部、照字根排列，再用幾個分開的瀏覽器當作手機和電腦，註冊、登入、各自背、各自匯入，看最後是不是一樣。也檢查四種螢幕寬度和主控台錯誤。需要 `pip install playwright && playwright install chromium`。

登入的部分用的是測試裡的假雲端，不會碰到真的資料。要接到本機真正的 Supabase，先 `supabase start`，再把網址和公開金鑰給它：

```
python3 tests/login.py http://127.0.0.1:54321 sb_publishable_…
```

只檢查複習間隔算得對不對、各種貼法和檔案讀得對不對、兩台裝置合得對不對、字根查得對不對（需要 Node）：

```
node tests/srs.mjs
node tests/read.mjs
node tests/merge.mjs
node tests/roots.mjs
```

## 來源

第 6 節的例句節錄自大學入學考試中心 113～115 學年度學科能力測驗英文考科，只節錄空格所在的句子，供非營利學習使用。其他文章、例句和練習題都是這個網站自己編寫的。片語的年度標記，100～112 整理自 [CP English〈歷屆學測、指考片語整理〉](https://hackmd.io/@CPEnglish/BkThjMZWu)，113～115 對照考卷。字根的來源對照過[英文維基詞典](https://en.wiktionary.org/)，拆法和說明是自己寫的。字型是 Inter 和 Noto Sans TC（SIL Open Font License），讀 Anki 牌組的程式是 sql.js 和 fzstd（MIT），授權全文在 `assets/licenses.txt`。
