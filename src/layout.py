"""Cloze 的版面：外框、首頁、各節開頭、目錄，以及字型。

src/ui/ 裡的檔案依檔名順序接起來：
  *.html  首頁的每一段（{{n}} 節數、{{nc}} 其中講觀念的節數、{{total}} 題數、{{ph}} 片語數、{{past}} 考過的片語數、{{index}} 目次）
  *.css   → assets/cloze.css      *.js → assets/cloze.js
寫法與規則見 src/ui/README.md。
"""
import re, subprocess, urllib.request
from pathlib import Path
import config

SRC = Path(__file__).resolve().parent
UI = SRC / 'ui'
ASSETS = SRC.parent / 'assets'
NOTO = 'https://raw.githubusercontent.com/google/fonts/main/ofl/notosanstc/NotoSansTC%5Bwght%5D.ttf'
INTER = 'https://raw.githubusercontent.com/google/fonts/main/ofl/inter/'      # 英文字型：Inter%5Bopsz,wght%5D.ttf 與 Inter-Italic%5Bopsz,wght%5D.ttf

# ---------------------------------------------------------------- 標題字型
DISPLAY = 'd|eyebrow|run|gt|cap'      # 用標題字型的 class；h1～h4 不用寫
def display_text(page):
    """標題字型要收的中文字：h1～h4、上面那些 class，以及 data-d="…" 裡列的字（給 JavaScript 產生的標題用）"""
    out = ''.join(m[2] for m in re.finditer(r'<(h[1-4])\b[^>]*>(.*?)</\1>', page, re.S))
    out += ''.join(m[2] for m in re.finditer(rf'<(\w+)\b[^>]*\bclass="(?:[^"]* )?(?:{DISPLAY})(?: [^"]*)?"[^>]*>(.*?)</\1>', page, re.S))
    out += ''.join(re.findall(r'data-d="([^"]*)"', page))
    return {c for c in re.sub(r'<[^>]+>', '', out) if c > '\u2e7f'}

def headline_font(page):
    """標題的粗體中文字。許多 Android 手機只有一種粗細的中文字型，所以把用到的字做成一個小檔。出現新字才重做"""
    need = display_text(page); seen = UI / 'tc.chars'; old = set(seen.read_text('utf8')) if seen.exists() else set()
    if need <= old and (ASSETS / 'cloze-tc.woff2').exists(): return
    full, bold = SRC / 'NotoSansTC-wght.ttf', SRC / 'NotoSansTC-700.ttf'
    try:
        if not bold.exists():
            if not full.exists(): print('下載 Noto Sans TC（約 12 MB，只有標題出現新字時需要）……'); urllib.request.urlretrieve(NOTO, full)
            subprocess.run(['fonttools', 'varLib.instancer', str(full), 'wght=700', '-o', str(bold)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        chars = UI / 'tc.new'; chars.write_text(''.join(sorted(need)), 'utf8')
        subprocess.run(['pyftsubset', str(bold), f'--text-file={chars}', '--flavor=woff2', f'--output-file={ASSETS / "cloze-tc.woff2"}', '--layout-features=kern,palt', '--no-hinting', '--desubroutinize'], check=True)
        chars.replace(seen)
    except (OSError, subprocess.CalledProcessError) as e:
        (UI / 'tc.new').unlink(missing_ok=True); print('標題字型沒有更新，這些新字會用系統字型顯示：', ''.join(sorted(need - old)), e)

# ---------------------------------------------------------------- 首頁
def decks(groups): return next(u for u, _, _, g in groups if any(S['ph'] for S in g))      # 「單字卡」列在第一個片語單元的最上面

def index(groups, label):
    """目次：像規格表，一個單元一欄。做過幾成由 app.js 填進 .pg[data-n]，片語背過幾成由 97-cards.js 填進 .pg[data-p]"""
    out = ''
    for u, name, ask, group in groups:
        out += f'<section class="idx-u rise"><header><b>{label(u)}</b><h3>{name}</h3><p>{ask}</p></header><ol>'
        if u == decks(groups): out += '<li><a href="#sP" data-go="P"><span class="n"></span><span class="t">單字卡<em>可以匯入自己的單字</em></span><span class="wn pg" data-p="now"></span></a></li>'
        for S in group:
            i = S['id']; year = f'<em>{S["year"]} 考過</em>' if S['year'] else ''
            pg = f'<i class="lv pg" data-{"p" if S["ph"] else "n"}="{i}" role="img"></i>' if S['items'] else '<i></i>'
            out += f'<li><a href="#s{i}" data-go="{i}"><span class="n">{i if i.isdigit() else ""}</span><span class="t">{S["h1"]}{year}</span>{pg}</a></li>'
        if u == '附錄': out += '<li><a href="#sW" data-go="W"><span class="n"></span><span class="t">錯題本</span><span class="wn pg" data-n="W"></span></a></li>'
        out += '</ol></section>'
    return out

def home(n, total, secs, groups, label):
    parts = ''.join(p.read_text('utf8').strip() + '\n' for p in sorted(UI.glob('*.html')))
    ph = [c for S in secs.values() for c in S['ph']]
    for k, v in dict(n=n, nc=n - sum(1 for S in secs.values() if S['ph']), total=total, ph=len(ph), past=sum(1 for c in ph if c['years']), index=index(groups, label)).items(): parts = parts.replace('{{%s}}' % k, str(v))
    left = re.findall(r'\{\{\w+\}\}', parts); assert not left, ('首頁有不認得的欄位', left)
    return f'<section id="s0" class="on home" data-t="首頁">\n{parts}</section>'

# ---------------------------------------------------------------- 內頁
def opener(i, unit, title, hook):
    """各節開頭：單元、節次、標題、一句話，和這一節的進度（由 95-cover.js 填）"""
    no = f'<span>第 {i} 節</span>' if i.isdigit() else ''
    return f'<header class="open"><p class="run"><span>{unit}</span>{no}</p><h1>{title}</h1><p class="hook">{hook}</p><div class="art" aria-live="polite"></div></header>'

def deck_bar(i):
    """片語那幾節的最上面：遮住一邊自己考自己，或把這一節拿去背"""
    see = ''.join(f'<button type="button" data-see="{k}" aria-pressed="{"false" if k else "true"}">{t}</button>' for k, t in (('', '全部顯示'), ('zh', '遮中文'), ('en', '遮英文')))
    return f'<div class="ph-bar"><div class="seg" role="group" aria-label="遮住一邊，自己考自己">{see}</div><button type="button" class="btn" data-deck="ph/{i}">背這一節</button><p class="ph-tip">標年度的，是那一年的考卷裡出現過的片語。<span hidden>按一下那一條，就會露出來。</span></p></div>'

def cards(secs):
    """「單字卡」那一頁的外框。數字、圖和按鈕的動作由 97-cards.js 填，匯入的單字也由它加在「牌組」底下；標題寫在這裡，標題字型才收得到那些字。
    data-d：由 JavaScript 產生的標題會用到的字"""
    ph = [c for S in secs for c in S['ph']]
    seg = lambda k, name, items: f'<div class="cd-row"><span id="cd-{k}">{name}</span><div class="seg" role="group" aria-labelledby="cd-{k}" data-set="{k}">' + ''.join(f'<button type="button" data-v="{v}" aria-pressed="false">{t}</button>' for v, t in items) + '</div></div>'
    rows = ''.join(f'<li data-n="{S["id"]}"><button type="button" data-deck="ph/{S["id"]}"><span class="t"><small>第 {S["id"]} 節</small>{S["h1"]}</span><span class="c"></span></button></li>' for S in secs)
    key = ''.join(f'<li class="g{i}"><b>{b}</b><span>{t}</span></li>' for i, (b, t) in enumerate((('重來', '想不起來，或想錯了。這張卡從頭學起，一下子就會再出現。'), ('困難', '想起來了，但想很久。下次的間隔只拉長一點點。'), ('良好', '想一下就想起來。大部分的卡都按這個。'), ('簡單', '看到就會。間隔會拉得最長。')), 1))
    home = ('<aside class="cd-home" data-login="0"><h2>登入，換手機也接得上</h2><p>現在的進度只存在這台裝置裡。登入之後會自動存到雲端，手機和電腦都一樣。</p><p class="cd-ios" hidden>先不登入的話，把這一頁加到主畫面再開始背：iPhone 的 Safari 會把一陣子沒打開的網站資料清掉，主畫面上的 App 不會。</p><a class="btn ghost" href="#sU" data-go="U">登入或註冊</a></aside>' if config.CLOUD
            else '<aside class="cd-home cd-ios"><h2>先加到主畫面，再開始背</h2><p>進度存在這台裝置裡。iPhone 的 Safari 會把一陣子沒打開的網站資料清掉，主畫面上的 App 不會跟著清。按分享鈕，選「加入主畫面」，之後都從那個圖示打開。</p></aside>')
    move = '<p data-login="0">登入之後，進度、匯入的單字和作答紀錄會自動同步。換手機只要在新的那一台登入，就接得起來。</p><p class="cd-do" data-login="0"><a class="btn" href="#sU" data-go="U">登入或註冊</a></p><p data-login="1" hidden>已經登入 <b class="me-mail"></b>，進度、匯入的單字和作答紀錄會自動同步。換手機只要在新的那一台登入，就接得起來。</p>' if config.CLOUD else ''
    return f"""<div class="text cards" data-d="今天背完了。這一輪背完了。這一節背完了。這一組背完了。全部背完了。匯入好了。讀到個讀不出單字放進哪一組這叫什麼兩個字以上的只有一個聲音一樣，可以一起記的沒有字根片語同其他這一輪不熟的">
<div class="cd-now"><dl><div class="cd-n"><dt>新的</dt><dd class="num">0</dd></div><div class="cd-l"><dt>學習中</dt><dd class="num">0</dd></div><div class="cd-r"><dt>複習</dt><dd class="num">0</dd></div></dl><button type="button" class="btn cd-go">開始背</button><div class="cd-two"><button type="button" class="btn ghost cd-all" data-all="">一次背全部</button><button type="button" class="btn ghost" data-do="roots">照字根排列</button></div><p class="cd-say" role="status"></p></div>
{home}
<h2><span>牌組</span></h2>
<div class="dk-top" aria-hidden="true"><span class="n">新的</span><span class="l">學習中</span><span class="r">複習</span></div>
<ul class="dks"><li class="dk" data-k="ph"><button type="button" class="dk-h" aria-expanded="false"><span class="dk-t"><b>學測片語</b><small>{len(ph)} 個</small><span class="vh"></span></span><span class="dk-n num" aria-hidden="true"><i class="n"></i><i class="l"></i><i class="r"></i></span></button>
<div class="dk-b" hidden><div class="dk-two"><button type="button" class="btn dk-go" data-deck="ph">背這一組</button><button type="button" class="btn ghost" data-all="ph">一次背全部</button></div><div class="dk-act"></div>
<div class="cd-set"><div class="cd-row"><span id="cd-n">每天新的</span><div class="step" role="group" aria-labelledby="cd-n"><button type="button" data-step="-5" aria-label="少 5 個"></button><output>20</output><button type="button" data-step="5" aria-label="多 5 個"></button></div></div>
<p class="cd-plan"></p>
{seg('s', '先背哪些', (('all', '全部，考過的先'), ('past', '只背考過的')))}</div>
<p class="dk-p">想集中背同一類的，從下面選一節。背過的一樣會照時間回來複習。</p>
<ol class="cd-decks">{rows}</ol></div></li></ul>
<p class="dk-bin" role="status" hidden></p>
<p class="dk-lost" hidden>讀不到匯入的單字。重新整理一次試試，資料還在這台裝置裡。</p>
<div class="dk-add"><button type="button" class="btn" data-im="open">匯入單字</button><p>貼上自己的單字，或選 Quizlet、Excel、Word、Anki 的檔案，就會變成新的一組。</p></div>
<button type="button" class="btn ghost dk-re" data-do="rejoin" hidden>把學測片語放回來</button>
<h2><span>怎麼背</span></h2>
<div class="cd-set">{seg('f', '卡片正面', (('en', '英文'), ('zh', '中文'), ('cz', '例句填空')))}
{seg('a', '自動唸出來', (('0', '不要'), ('1', '翻面時唸')))}
{seg('w', '新單字的順序', (('o', '照加入的順序'), ('g', '照字根'))).replace('class="cd-row"', 'class="cd-row cd-w" hidden')}</div>
<h2><span>背到哪裡</span></h2>
<div class="cd-far"><div class="cd-bar" role="img"><i class="k"></i><i class="r"></i><i class="l"></i></div><ul class="cd-key"><li class="k"><span>記牢了</span><b class="num">0</b></li><li class="r"><span>複習中</span><b class="num">0</b></li><li class="l"><span>學習中</span><b class="num">0</b></li><li class="x"><span>還沒背</span><b class="num">{len(ph)}</b></li></ul><p class="note">「記牢了」是間隔拉長到 7 天以上的，和按了「早就會了」的。</p></div>
<div class="cd-week" hidden><h3>接下來七天要複習的</h3><ol></ol></div>
<div class="cd-hard" hidden><h3>常常忘記的</h3><p>複習時忘過兩次以上的在這裡。回去看例句，換個方式記，會比一直按重來有用。</p><ul></ul></div>
<h2><span>四個按鈕怎麼按</span></h2>
<p>先看正面，自己想出答案，再按「顯示答案」。然後老實選一個，按鈕上寫的就是下次出現的時間。</p>
<ul class="cd-how">{key}</ul>
<p>間隔的算法和 Anki 傳統的那一套（SM-2）一樣，數字也用它的預設值。只多了一條：下次會排到學測之後的，改排在考前最後一週，所以背過的每一個，考前都會再看到一次。</p>
<h2><span>換手機、備份</span></h2>
{move}<details class="cd-keep"{"" if config.CLOUD else " open"}><summary>自己存一份備份</summary><p>備份檔裡有每張卡的進度、匯入的單字，和練習題的作答紀錄。在別的地方打開這一頁，按「還原」選那個檔案，就接得起來。</p><p class="cd-do"><button type="button" class="btn ghost" data-do="file">存成檔案</button><button type="button" class="btn ghost" data-do="back">還原</button><button type="button" class="btn ghost" data-do="copy">複製成文字</button></p><div class="cd-out" role="status"></div></details>
<p>想用 Anki 背這些片語，可以<a href="assets/cloze-phrases.txt" download="學測片語 Anki 匯入.txt">下載匯入檔</a>，裡面是同樣的 {len(ph)} 個，照節次分好牌組。</p>
<div class="cd-off" hidden><h3>早就會了的</h3><ul></ul></div>
<p class="clr cd-clr"></p>
</div>"""

def account():
    """「帳號」那一頁：沒登入時是登入和註冊，登入之後是同步的狀態。動作在 99-me.js，連線在 99-cloud.js"""
    eye = lambda k: f'<button type="button" data-me="{k}" aria-label="顯示密碼">顯示</button>'
    return f"""<section id="sU" data-t="帳號"><header class="open"><p class="run"><span>每台裝置都一樣</span></p><h1>登入</h1><p class="hook">手機背到一半，<wbr>換電腦也能接著背。</p></header>
<div class="text me" data-d="登入註冊帳號這台裝置上是另一個帳號的進度">
<p class="me-why" role="status"></p>
<div data-login="0"><form class="me-f" method="post" action="./" novalidate>
<div class="seg" role="group" aria-label="登入或註冊"><button type="button" data-me="in" aria-pressed="true">登入</button><button type="button" data-me="new" aria-pressed="false">註冊</button></div>
<label for="me-mail">Email</label><input id="me-mail" name="email" type="email" inputmode="email" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next">
<button type="button" class="me-near" data-me="near" data-x="" hidden></button>
<label for="me-pass">密碼</label><span class="me-pw"><input id="me-pass" name="password" type="password" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go">{eye("see")}</span>
<p class="me-tip" hidden>至少 8 個字。這個網站不會寄信，忘了密碼沒辦法用信箱重設，讓手機或瀏覽器幫你記住最保險。</p>
<p class="im-err" role="alert"></p>
<button type="submit" class="btn me-go">登入</button>
<button type="button" class="me-x" data-me="forgot" aria-expanded="false">忘記密碼</button>
<div class="me-lost" hidden><p>這個網站不會寄信，所以不能用信箱重設。</p><ul><li>別台裝置還登入著：到那一台的「帳號」改一個新的密碼，再回來登入。</li><li>每一台都登出了：用另一個 email 註冊。這台裝置上的進度和單字會自動存到新的帳號。</li></ul></div>
</form><div class="me-ask" hidden></div></div>
<h2 data-login="0"><span>登入之後</span></h2><ul data-login="0"><li>單字卡的進度、匯入的單字和作答紀錄會自動存到雲端，不用再搬備份。</li><li>兩台都背過也沒關係，會合在一起。</li><li>沒有網路照樣能背，連上之後自動補。</li><li>iPhone 上，Safari 和主畫面的 App 要各登入一次。</li></ul>
<h2 data-login="0"><span>不登入也可以</span></h2><p data-login="0">每個功能都能用，只是進度留在這台裝置裡。</p>
<div class="me-in" data-login="1" hidden><p class="me-news" role="status"></p>
<div class="me-box"><p class="me-mail"></p><p class="me-say" role="status"></p><dl class="me-n"><div><dt>背過的卡</dt><dd class="num">0</dd></div><div><dt>匯入的單字</dt><dd class="num">0</dd></div><div><dt>作答</dt><dd class="num">0</dd></div></dl><a class="btn" href="#sP" data-go="P">背單字卡</a><button type="button" class="btn ghost" data-me="sync">立刻同步</button></div></div>
<h2 data-login="1" hidden><span>別台裝置</span></h2><p data-login="1" hidden>在那一台打開這個網站，用同一個 email 和密碼登入，就會接到一樣的進度。iPhone 上，Safari 和主畫面的 App 要各登入一次。</p>
<h2 data-login="1" hidden><span>密碼、登出</span></h2><div class="dk-act me-act" data-login="1" hidden></div>
<h2><span>存了哪些東西</span></h2><p>雲端用的是 Supabase，放在東京。存的是 email、處理過看不出原文的密碼，還有進度、單字和作答紀錄。其他人看不到你的資料；管理網站的人看得到 email 和進度，看不到密碼。刪除帳號，雲端的就全部刪掉。</p>
</div></section>"""

def toc(groups, label):
    """抽屜裡的目錄"""
    out = ''
    for u, name, _, group in groups:
        out += f'<h3>{label(u)}　{name}</h3><ol>'
        if u == decks(groups): out += '<li><a href="#sP" data-go="P"><span class="n"></span><span class="t">單字卡</span><span class="pg" data-p="now"></span></a></li>'
        for S in group:
            i = S['id']; pg = f'<span class="pg" data-{"p" if S["ph"] else "n"}="{i}"></span>' if S['items'] else '<span></span>'
            out += f'<li><a href="#s{i}" data-go="{i}"><span class="n">{i if i.isdigit() else ""}</span><span class="t">{S["h1"]}</span>{pg}</a></li>'
        if u == '附錄': out += '<li><a href="#sW" data-go="W"><span class="n"></span><span class="t">錯題本</span><span class="pg" data-n="W"></span></a></li>'
        out += '</ol>'
    return out

def frame(content, toc, desc, url):
    face = lambda name, file, w: f'@font-face{{font-family:"{name}";src:url({url(file)}) format("woff2");font-weight:{w};font-display:swap}}'
    cloud = f' data-cloud="{config.CLOUD[0]}" data-pub="{config.CLOUD[1]}"' if config.CLOUD else ''
    door = '<a class="to-u" href="#sU" data-go="U" aria-label="登入"><span class="me-t">登入</span></a>' if config.CLOUD else ''; row = '<li><a href="#sU" data-go="U"><span class="n"></span><span class="t me-t">登入</span><span class="pg me-pg"></span></a></li>' if config.CLOUD else ''
    return f"""<!DOCTYPE html>
<html lang="zh-Hant-TW" class="nojs" data-key="{config.KEY}" data-roots="{url("cloze-roots.txt")}"{cloud}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{config.TITLE}</title>
<meta name="description" content="{desc}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Cloze">
<meta property="og:title" content="{config.TITLE}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{config.URL}">
<meta property="og:image" content="{config.URL}assets/share.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#000000">
<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="assets/icon-180.png">
<link rel="manifest" href="manifest.webmanifest">
<link rel="preload" href="{url("cloze-sans.woff2")}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{url("cloze-tc.woff2")}" as="font" type="font/woff2" crossorigin>
<style>{face("Cloze Sans", "cloze-sans.woff2", "100 900")}{face("Cloze Sans", "cloze-sans-italic.woff2", "100 900").replace("font-display", "font-style:italic;font-display")}{face("Cloze TC", "cloze-tc.woff2", "600 900")}</style>
<link rel="stylesheet" href="{url("cloze.css")}">
<script>document.documentElement.className='js';try{{const t=JSON.parse(localStorage.getItem('{config.KEY}')||'{{}}').theme;if(t)document.documentElement.dataset.theme=t}}catch(e){{}}</script>
<script defer src="{url("sims.js")}"></script>
<script defer src="{url("cloze.js")}"></script>
<script defer src="{url("app.js")}" onerror="document.documentElement.className='nojs'"></script>
</head>
<body class="at-home" data-bar="dark">
<header class="bar"><div class="bar-in"><a class="brand" href="#s0" data-go="0" aria-label="Cloze 首頁">Cloze</a><span class="now-at"></span><a class="to-p" href="#sP" data-go="P">單字卡<i class="pg" data-p="bar"></i></a>{door}<button type="button" id="btnTheme">夜間</button><button type="button" id="btnToc" aria-haspopup="dialog">目錄</button><a class="pill" href="#s1" data-go="1" id="barGo">開始讀</a></div><div class="read" aria-hidden="true"><i></i></div></header>
<nav id="toc" class="toc" aria-label="目錄" hidden><div class="toc-top"><a class="brand" href="#s0" data-go="0" aria-label="Cloze 首頁">Cloze</a><b>目錄</b><button type="button" id="tocX">關閉</button></div>
<div class="find"><input type="search" id="find" placeholder="搜尋觀念或片語，例如 {config.FIND}" aria-label="搜尋觀念或片語" autocomplete="off" enterkeyhint="search"></div><div id="hits" role="status" hidden></div>
<div id="tocList"><ol><li><a href="#s0" data-go="0"><span class="n"></span><span class="t">首頁</span><span></span></a></li>{row}</ol>{toc}</div></nav><div class="shade" aria-hidden="true"></div>
<main>{content}</main>
</body></html>
"""
