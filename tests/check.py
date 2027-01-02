"""整站檢查：每一節都打開、每一題都作答一次、互動文意選填做一次、把片語背完一天、播一次朗讀、匯入各種檔案的單字、刪除牌組、一次背全部、照字根排列、登入和同步（tests/login.py），量四種螢幕寬度有沒有左右捲動，也看主控台有沒有錯誤。

用法（在儲存庫根目錄）：python3 tests/check.py
需要 Python 的 Playwright：pip install playwright && playwright install chromium
"""
import asyncio, json, re, subprocess, sys, time
from pathlib import Path
from playwright.async_api import async_playwright
import login

ROOT = Path(__file__).resolve().parent.parent
CHROME = '/usr/bin/google-chrome' if Path('/usr/bin/google-chrome').exists() else None
HOME = 'http://localhost:8765/'
SPY = 'window._a = []; const _o = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (!_a.includes(this)) _a.push(this); return _o.call(this) }'      # 記下網頁播了哪個聲音
HEADS = '''addEventListener('DOMContentLoaded', () => { const S = new Set(), go = () => { for (const e of document.querySelectorAll('h1,h2,h3,h4,.d,.eyebrow,.run,.gt,.cap')) { const t = e.textContent; if (t && !S.has(t)) { S.add(t); if (getComputedStyle(e).fontFamily.includes('Cloze TC')) _head(t) } } }; new MutationObserver(go).observe(document.body, { childList: true, subtree: true, characterData: true }); go() })'''      # 記下畫面上出現過的每一個標題

def glyphs(heads, bad):
    """標題字型只收用到的字。JavaScript 產生的標題，字要寫在 src/layout.py 的 data-d 裡，漏了那個字就會換成別的字型"""
    try: from fontTools.ttLib import TTFont
    except ImportError: return print('沒裝 fonttools，跳過標題字型的檢查')
    have = set(TTFont(ROOT / 'assets' / 'cloze-tc.woff2').getBestCmap()); miss = {c: t for t in heads for c in t if c > '\u2e7f' and ord(c) not in have}
    if miss: bad.append('標題字型少了：' + '、'.join(f'{c}（{t.strip()[:20]}）' for c, t in miss.items()))
    print(f'標題檢查了 {len(heads)} 個')

def audio_files(bad):
    """每個片語和例句都有語音檔，也沒有多出來的"""
    page = (ROOT / 'index.html').read_text('utf8'); cards = re.findall(r'<li data-u="\w+"[^>]*>', page); ids = {i for c in cards for i in ''.join(re.findall(r'data-s="([^"]*)"', c)).split()}; have = {f.stem for f in (ROOT / 'assets' / 'say').glob('*.mp3')}
    none = sum('data-s' not in c for c in cards)
    if none: bad.append(f'{none} 個片語沒有語音檔，照 src/say.py 開頭的說明補')
    if ids - have or have - ids: bad.append(f'語音檔對不上：少 {len(ids - have)} 個，多 {len(have - ids)} 個')

async def keep(pg, k):
    """備份的按鈕收在一個可以打開的框裡"""
    await pg.evaluate("document.querySelector('.cd-keep').open = true"); await pg.click(f'.cd-keep [data-do={k}]')

async def sections(pg, w, bad):
    """每一節都打開；390px 時每一題都點正解"""
    ids = await pg.evaluate("[...document.querySelectorAll('main>section')].map(s => s.id.slice(1))")
    for i in ids:
        await pg.evaluate(f"document.querySelector('[data-go=\"{i}\"]')?.click() ?? (location.hash = '#s{i}')"); await pg.wait_for_timeout(120)
        sw = await pg.evaluate('document.documentElement.scrollWidth')
        if sw > w: bad.append(f'{w}px 第 {i} 節左右會捲動（{sw}px）')
        if w == 390:
            for q in await pg.locator(f'#s{i} article.q').all():
                a = await q.get_attribute('data-a'); await q.locator(f'li[data-k="{a[0]}"] button.op').click()
                if 'right' not in (await q.get_attribute('class')): bad.append(f'{await q.get_attribute("id")} 點正解沒有判對')

async def cloze(pg, bad):
    await pg.evaluate("location.hash = '#s7'"); await pg.wait_for_timeout(200)
    sels = pg.locator('#s7 .cz-b select'); key = await pg.evaluate('CLOZE.roof.ans')
    for n in range(await sels.count()): await sels.nth(n).select_option(key[n])
    await pg.locator('#s7 .cz-ctl .btn').first.click()
    if '十格全對' not in await pg.locator('#s7 .cz-say').inner_text(): bad.append('互動文意選填全對時沒有顯示全對')

async def cards(pg, bad):
    """單字卡：作答、回到上一張、早就會了、上一頁、鍵盤、背完一天、一節一節背、遮住、備份碼"""
    n_ok = [0]
    def ok(name, cond):
        n_ok[0] += 1
        if not cond: bad.append('單字卡：' + name)
    nums = lambda s: pg.evaluate(f"[...document.querySelectorAll('{s}')].map(x => +x.textContent)")
    mem = lambda: pg.evaluate("JSON.parse(localStorage.getItem('cloze-p') || '{\"c\":{}}')")
    go = lambda i: pg.evaluate(f"document.querySelector('[data-go=\"{i}\"]').click()")
    front = lambda: pg.locator('.ses .fc-q .fc-w').inner_text()
    await go('P'); await pg.wait_for_timeout(150); await pg.click('.dk-h'); ok('第一次打開應該是 20、0、0', await nums('.cd-now dd') == [20, 0, 0])
    await pg.click('.cd-go'); await pg.wait_for_timeout(450); a = await front()
    ok('背的時候，後面的頁面要停用', await pg.evaluate("document.querySelector('main').inert"))
    await pg.click('.ses .say-b'); await pg.wait_for_function('_a.at(-1)?.currentTime > .1', timeout=8000); ok('朗讀：片語', await pg.evaluate('!_a.at(-1).error') and await pg.locator('.ses .say-b.on').count() == 1)
    await pg.click('.ses-go'); ok('四個按鈕上的時間', await pg.locator('.ses [data-g] small').all_inner_texts() == ['1 分', '6 分', '10 分', '4 天'])
    await pg.click('.ses [data-say=e]'); await pg.wait_for_function('_a.at(-1)?.currentTime > .1 && !_a.at(-1).paused', timeout=8000); ok('朗讀：例句', await pg.locator('.ses [data-say=e].on').count() == 1)
    await pg.click('.ses .g3'); ok('換下一張，聲音要停', await pg.evaluate('_a.at(-1).paused')); ok('按良好之後 19、1、0', await nums('.ses-n b') == [19, 1, 0]); ok('換下一張', await front() != a)
    await pg.click('.ses-u'); ok('回到上一張', await front() == a and await nums('.ses-n b') == [20, 0, 0] and not (await mem())['c'])
    await pg.click('.ses-k'); ok('早就會了：收起來、不佔今天的份量', await front() != a and await nums('.ses-n b') == [20, 0, 0] and [r[0] for r in (await mem())['c'].values()] == [9])
    await pg.go_back(); await pg.wait_for_timeout(500); ok('按上一頁只結束，不換頁', await pg.locator('.ses').count() == 0 and await pg.evaluate("document.querySelector('#sP').classList.contains('on') && !document.querySelector('main').inert"))
    ok('收起來的列在下面', a in await pg.locator('.cd-off').inner_text()); await pg.click('.cd-off button'); ok('放回去背', not (await mem())['c'])
    # 鍵盤：空白鍵翻面、數字作答、U 回上一張、Esc 結束
    await pg.click('.cd-go'); await pg.wait_for_timeout(450); await pg.keyboard.press('Space'); ok('空白鍵翻面', await pg.locator('.ses [data-g]').count() == 4)
    await pg.keyboard.press('4'); ok('按 4 是簡單', [r[:3] for r in (await mem())['c'].values()][0][2] >= 3); await pg.keyboard.press('u'); ok('U 回上一張', not (await mem())['c'])
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500); ok('Esc 結束', await pg.locator('.ses').count() == 0)
    # 背完一天
    await pg.click('.cd-go'); await pg.wait_for_timeout(300)
    n = await pg.evaluate("(() => { let n = 0; while (document.querySelector('.ses-go') && n < 400) { document.querySelector('.ses-go').click(); document.querySelectorAll('.ses [data-g]')[n++ % 7 ? 2 : 0].click() } return n })()")
    ok('背得完', '今天背完了' in await pg.locator('.ses-end').inner_text() and 40 <= n < 120); await pg.click('.ses-ok'); await pg.wait_for_timeout(500)
    ok('背完之後 0、0、0', await nums('.cd-now dd') == [0, 0, 0]); m = await mem(); ok('20 張都排到之後', len(m['c']) == 20 and all(r[0] == 2 for r in m['c'].values()))
    ok('各節的進度', await pg.evaluate("[...document.querySelectorAll('.cd-decks .num')].reduce((s, x) => s + parseInt(x.textContent), 0)") == 20)
    # 一節一節背：只出那一節的
    await go('31'); await pg.wait_for_timeout(150); await pg.click('#s31 [data-deck]'); await pg.wait_for_timeout(450); own = await pg.locator('#s31 .ph-w').all_inner_texts()
    got = await pg.evaluate("(() => { const a = []; while (document.querySelector('.ses-go') && a.length < 200) { a.push(document.querySelector('.fc-w').textContent); document.querySelector('.ses-go').click(); document.querySelectorAll('.ses [data-g]')[2].click() } return a })()")
    ok('一節一節背，只出那一節的', len(set(got)) >= 10 and set(got) <= set(own)); await pg.click('.ses-ok'); await pg.wait_for_timeout(500); ok('結束後還在那一節', await pg.evaluate("document.querySelector('#s31').classList.contains('on')"))
    await pg.click('#s31 [data-see=zh]'); ok('遮中文', await pg.evaluate("getComputedStyle(document.querySelector('#s31 .ph-m')).color") == 'rgba(0, 0, 0, 0)')
    await pg.click('#s31 .ph>li'); ok('按一下露出來', await pg.evaluate("getComputedStyle(document.querySelector('#s31 .ph-m')).color") != 'rgba(0, 0, 0, 0)'); await pg.click('#s31 [data-see=""]')
    # 三種正面都畫得出來
    for f in ('zh', 'cz', 'en'):
        await go('P'); await pg.click(f'[data-set=f] [data-v={f}]'); await pg.click('.cd-go'); await pg.wait_for_timeout(400); ok('正面 ' + f, await pg.locator('.ses .fc-' + f).count() == 1); await pg.click('.ses-go'); ok('背面 ' + f, await pg.locator('.ses .fc-a').count() == 1); await pg.click('.ses-x'); await pg.wait_for_timeout(500)
    # 備份碼：複製、清掉、貼回來
    m = await mem(); await keep(pg, 'copy'); await pg.wait_for_timeout(300); code = await pg.evaluate('navigator.clipboard.readText()'); ok('備份碼', bool(re.match(r'^C1\.[A-Za-z0-9+/=]{200,}$', code)))
    await pg.click('.cd-clr button'); await pg.click('.cd-clr .bad'); ok('清除', not (await mem())['c'])
    await keep(pg, 'back'); await pg.fill('.cd-out textarea', code[:-9]); await pg.click('.cd-out .btn >> nth=0'); await pg.wait_for_timeout(300); ok('不完整的備份碼要擋下來', '備份碼' in await pg.locator('.cd-msg').inner_text() and '還原之後' not in await pg.locator('.cd-msg').inner_text())
    await pg.fill('.cd-out textarea', code); await pg.click('.cd-out .btn >> nth=0'); await pg.wait_for_timeout(300); ok('讀得到張數', f'{len(m["c"])} 張背過的卡' in await pg.locator('.cd-msg').inner_text())
    await pg.click('.cd-out .btn >> nth=0'); await pg.wait_for_load_state('networkidle'); await pg.wait_for_timeout(400); ok('還原', (await mem())['c'] == m['c'])
    print(f'單字卡檢查了 {n_ok[0]} 項')

FILES = ROOT / 'tests' / 'files'
async def imports(ctx, pg, bad):
    """匯入單字：貼上、各種檔案、改欄位、重複、分組背、改單字、備份還原、舊進度升級"""
    n_ok = [0]
    def ok(name, cond, more=''):
        n_ok[0] += 1
        if not cond: bad.append(f'匯入單字：{name} {more}')
    nums = lambda s: pg.evaluate(f"[...document.querySelectorAll('{s}')].map(x => +x.textContent)")
    mem = lambda: pg.evaluate("JSON.parse(localStorage.getItem('cloze-p') || '{}')"); own = lambda: pg.evaluate("CARDS.own.map(D => ({ name: D.name, g: D.g, w: D.c.map(c => c[2]), m: D.c.map(c => c[4]), e: D.c.map(c => c[5]), id: D.id }))")
    async def fresh(): await pg.evaluate("localStorage.clear(); STORE.swap([])"); await pg.goto(HOME + '#sP'); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300)
    async def sheet(): await pg.click('[data-im]'); await pg.wait_for_timeout(120)
    async def paste(t): await sheet(); await pg.fill('#im-t', t); await pg.wait_for_timeout(420)
    async def files(*f): await sheet(); await pg.set_input_files('.im-f input', list(f)); await pg.wait_for_function("!document.querySelector('.im-files').textContent.includes('讀取中')"); await pg.wait_for_timeout(150)
    async def commit(): await pg.click('.im-go'); await pg.wait_for_selector('.im-end')
    async def back(): await pg.click('.im-back'); await pg.wait_for_timeout(420)
    txt = lambda name, t, enc='utf8': dict(name=name, mimeType='text/plain', buffer=t.encode(enc))
    await fresh()

    # 貼上：讀到幾個、沒讀到的列出來、不小心關掉草稿還在、按上一頁只關掉這一層
    await paste('abandon [əˋbændən] v. 拋棄；放棄\nget rid of 擺脫\npolish 擦亮\nPolish 波蘭的\nhello\n<img src=x onerror="window.hacked=1"> 圖片'); t = await pg.inner_text('.im-see'); ok('讀到幾個', '讀到 4 個' in t and '有 2 行沒有讀進來' in t, t[:80])
    await pg.go_back(); await pg.wait_for_timeout(450); ok('按上一頁只關掉匯入', await pg.locator('.ses').count() == 0 and await pg.evaluate("document.querySelector('#sP').classList.contains('on')")); await sheet(); await pg.wait_for_timeout(100); ok('草稿還在', 'get rid of' in await pg.input_value('#im-t') and '讀到 4 個' in await pg.inner_text('.im-see'))
    await pg.fill('.im-n input', 'Unit 1'); await commit(); ok('匯入完成', '新增 4 個' in await pg.inner_text('.im-end')); await back(); d = (await own())[0]
    ok('存進去的內容', d['name'] == 'Unit 1' and d['w'] == ['abandon', 'get rid of', 'polish', 'Polish'] and d['m'][0] == 'v. 拋棄；放棄', d); ok('今天要背的加上這一組', await nums('.cd-now dd') == [24, 0, 0], await nums('.cd-now dd')); ok('打開的是剛匯入的那一組', await pg.locator('.dk:last-child .dk-b').is_visible())
    ok('惡意內容沒有執行', not await pg.evaluate('!!window.hacked'))

    # 只背這一組：只出這一組的，朗讀用內建語音，而且先播一段無聲的檔案
    await pg.evaluate("window._s = []; Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speaking: false, pending: false, cancel() { }, resume() { }, speak(u) { _s.push(u.text) } } }); window._a = []")
    await pg.click('.dk:last-child .dk-go'); await pg.wait_for_timeout(350); ok('只有這一組的', await nums('.ses-n b') == [4, 0, 0] and (await pg.inner_text('.ses .fc-w')).strip() == 'abandon'); await pg.click('.ses .say-b'); ok('內建語音', await pg.evaluate('_s.join()') == 'abandon' and await pg.evaluate("_a.some(x => x.src.startsWith('data:audio/wav'))"), await pg.evaluate('_s.join()'))
    await pg.click('.ses-go'); ok('背面', '拋棄' in await pg.inner_text('.fc-a') and 'Unit 1' in await pg.inner_text('.fc-s')); await pg.click('.ses .g4'); ok('只扣這一組的份量', await nums('.ses-n b') == [3, 0, 0]); await pg.click('.ses-u'); ok('回到上一張，份量也還回來', await nums('.ses-n b') == [4, 0, 0] and (await mem())['g'][d['id']]['t'][1] == 0); await pg.click('.ses-go'); await pg.click('.ses .g4'); await pg.click('.ses-x'); await pg.wait_for_timeout(420)
    ok('背過之後的數字', await nums('.dk:last-child .dk-n i') == [3, 0, 0] and await nums('.dk:first-child .dk-n i') == [20, 0, 0], str(await nums('.dk .dk-n i')))
    # 全部一起背：幾組輪流出現
    await pg.click('.cd-go'); await pg.wait_for_timeout(350); seq = await pg.evaluate("(() => { const a = []; for (let i = 0; i < 40 && document.querySelector('.ses-go'); i++) { document.querySelector('.ses-go').click(); a.push(document.querySelector('.fc-s').textContent.startsWith('Unit') ? 'u' : 'p'); document.querySelectorAll('.ses [data-g]')[3].click() } return a.join('') })()")
    ok('兩組一起背', seq.count('u') == 3 and seq.count('p') == 20 and 'u' in seq[-7:], seq); await pg.click('.ses-ok'); await pg.wait_for_timeout(420)

    # 同樣的字再匯入一次：內容更新、進度不變；新的字加進去變成另一個小組
    before = (await mem())['c']; await files(txt('Unit 1.txt', 'abandon\t放棄（新的）\tThey abandoned the plan.\nzebra\t斑馬\t')); ok('同名的牌組先選好', '1 個這一組已經有了' in await pg.inner_text('.im-to'), await pg.inner_text('.im-to')); await commit(); ok('更新和新增', '新增 1 個、更新 1 個' in await pg.inner_text('.im-end')); await back(); d = (await own())[0]
    ok('內容換成新的', d['m'][0] == '放棄（新的）' and d['e'][0] == 'They ==abandoned== the plan.' and d['w'][-1] == 'zebra', d); ok('進度沒有動', (await mem())['c'] == before)

    # 一次選很多個檔案：一個檔案一個小組，讀不了的說清楚
    await fresh(); await files(txt('Unit10_Quizlet匯入.txt', 'grind\tv. 磨碎（grind, ground, ground）\ngrain\tn. 穀物'), txt('Unit2_Quizlet匯入.csv', '單字,中文\r\nability,能力\r\nable,能夠的', 'big5'), dict(name='Unit1_複習表.docx', mimeType='application/zip', buffer=(FILES / 'Unit1_複習表.docx').read_bytes()), dict(name='x.pdf', mimeType='application/pdf', buffer=b'%PDF-1.7')); t = await pg.inner_text('.im-files')
    ok('照單元的順序', t.index('Unit1_') < t.index('Unit2_') < t.index('Unit10_'), t); ok('讀不了的說清楚', '讀不了 PDF' in t); await pg.fill('.im-n input', '大考必勝'); await commit(); await back(); d = (await own())[0]; ok('一個檔案一個小組', d['g'] == ['Unit 1', 'Unit 2', 'Unit 10'] and len(d['w']) == 7, d); ok('列出小組', await pg.locator('.dk:last-child .cd-decks>li').count() == 3)
    await pg.click('.dk:last-child .cd-decks>li:nth-child(3) button'); await pg.wait_for_timeout(350); ok('只背一個小組', await nums('.ses-n b') == [2, 0, 0]); await pg.click('.ses-x'); await pg.wait_for_timeout(420)

    # Excel、新舊兩種 Anki 牌組
    for f, name, n, g in (('two-sheets.xlsx', 'two-sheets', 6, ['Unit 1', 'Unit 2']), ('anki-old.apkg', '大考必勝單字', 8, ['Unit 1', 'Unit 2']), ('anki-new.apkg', '大考必勝單字', 8, ['Unit 1', 'Unit 2'])):
        await fresh(); await files(str(FILES / f)); ok(f, f'讀到 {n} 個' in await pg.inner_text('.im-see'), await pg.inner_text('.im-files')); await commit(); await back(); d = (await own())[0]; ok(f + ' 的內容', d['name'] == name and sorted(d['g']) == g and len(d['w']) == n and 'abandon' in d['w'], d)
    ok('Anki 的例句', 'He ==abandoned== his car.' in d['e'] and '擺脫' in d['m'], d)

    # 欄位對錯了：自己換
    await fresh(); await paste('拋棄\tabandon\n能力\tability'); ok('中文在前也認得', await pg.locator('.im-ex b').all_inner_texts() == ['abandon', 'ability']); await pg.click('.im-map summary'); await pg.select_option('.im-map select >> nth=0', 'w'); await pg.wait_for_timeout(100); ok('換欄位', await pg.locator('.im-ex b').all_inner_texts() == ['拋棄', '能力'] and [await pg.locator('.im-map select').nth(i).input_value() for i in (0, 1)] == ['w', 'm']); await pg.click('.ses-x'); await pg.wait_for_timeout(420)

    # 看全部的卡：找、改（進度跟著走）、加、刪
    await fresh(); await paste('\n'.join(f'word{chr(97 + i // 26)}{chr(97 + i % 26)} 意思{i}' for i in range(130))); await commit(); await back(); await pg.click('.dk:last-child .dk-go'); await pg.wait_for_timeout(350); await pg.click('.ses-go'); await pg.click('.ses .g4'); await pg.click('.ses-x'); await pg.wait_for_timeout(420); r = list((await mem())['c'].values())
    await pg.click('.dk:last-child [data-do=browse]'); await pg.wait_for_timeout(200); ok('先列 100 個', await pg.locator('.br-r').count() == 100); await pg.click('.br-more'); ok('再看 100 個', await pg.locator('.br-r').count() == 130 and not await pg.locator('.br-more').is_visible())
    await pg.click('.br-r >> nth=0'); await pg.fill('.br-f [name=w]', 'wordab'); await pg.click('.br-f [type=submit]'); ok('和別張重複要擋下來', '已經有 wordab' in await pg.inner_text('.br-f .im-err')); await pg.fill('.br-f [name=w]', 'sail'); await pg.fill('.br-f [name=e]', 'They sailed home.'); await pg.click('.br-f [type=submit]'); await pg.wait_for_timeout(200); d = (await own())[0]
    ok('改好了', d['w'][0] == 'sail' and d['e'][0] == 'They ==sailed== home.', d['e'][0]); ok('進度跟著走', list((await mem())['c'].values()) == r and (await pg.locator('.br-r .ph-k').count()) == 1)
    await pg.click('.br-add'); await pg.click('.br-f [type=submit]'); ok('空的要擋下來', '英文是空的' in await pg.inner_text('.br-f .im-err')); await pg.fill('.br-f [name=w]', 'kite'); await pg.fill('.br-f [name=m]', '風箏'); await pg.click('.br-f [type=submit]'); await pg.wait_for_timeout(200); ok('加一個', (await own())[0]['w'][0] == 'kite' and '一共 131 個' in await pg.inner_text('.br-n'))
    await pg.fill('.br-top input', '風箏'); await pg.wait_for_timeout(300); ok('用中文找', await pg.locator('.br-r').count() == 1); await pg.click('.br-r'); await pg.click('.br-del'); await pg.click('.br-del'); await pg.wait_for_timeout(200); ok('刪一張', len((await own())[0]['w']) == 130)
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(420); ok('Esc 關掉', await pg.locator('.ses').count() == 0)

    # 重新整理之後還在；備份、刪掉、還原
    await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300); ok('重新整理之後還在', len((await own())[0]['w']) == 130 and await nums('.dk:last-child .dk-n i') == [19, 0, 0], await nums('.dk .dk-n i')); m = await mem()
    async with pg.expect_download() as dl: await keep(pg, 'file')
    f = await (await dl.value).path(); ok('備份檔的名字', re.match(r'Cloze 備份 \d{4}-\d\d-\d\d\.txt$', (await dl.value).suggested_filename)); code = Path(f).read_text('utf8'); ok('備份檔', code.startswith('C1.'))
    await pg.click('.dk:last-child .dk-h'); await pg.click('.dk:last-child [data-do=name]'); await pg.fill('#dk-name', '改過的名字'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200); ok('改名', (await own())[0]['name'] == '改過的名字')
    await pg.click('.dk:last-child [data-do=drop]'); await pg.click('.dk:last-child [data-do=dropped]'); await pg.wait_for_timeout(250); ok('刪掉這一組，進度也清掉', await own() == [] and not (await mem())['c'] and await pg.locator('.dk').count() == 1)
    await keep(pg, 'back'); await pg.set_input_files('.cd-out input[type=file]', dict(name='b.txt', mimeType='text/plain', buffer=code.encode())); await pg.wait_for_timeout(300); ok('備份裡有什麼', '匯入的單字 1 組共 130 個' in await pg.inner_text('.cd-msg'), await pg.inner_text('.cd-msg')); await pg.click('.cd-out .btn >> nth=0'); await pg.wait_for_load_state('networkidle'); await pg.wait_for_timeout(500); ok('還原單字和進度', len((await own())[0]['w']) == 130 and (await mem())['c'] == m['c'])
    # 舊的備份碼（沒有匯入的單字）：這台裝置上匯入的和它的進度要留著
    old = 'C0.' + __import__('base64').b64encode(json.dumps(dict(q={}, p=dict(c={'aaaaaa': [2, 30000, 9, 250, 0, 3, 0]}, d={}, x=[0, 0], n=35, s='all', f='en', a='0', h=0))).encode()).decode(); await keep(pg, 'back'); await pg.fill('.cd-out textarea', old); await pg.click('.cd-out .btn >> nth=0'); await pg.wait_for_timeout(200); ok('說清楚會留著', '另外匯入的 1 組會留著' in await pg.inner_text('.cd-msg')); await pg.click('.cd-out .btn >> nth=0'); await pg.wait_for_load_state('networkidle'); await pg.wait_for_timeout(500); x = await mem(); ok('舊的備份碼', x['n'] == 35 and 'aaaaaa' in x['c'] and set(m['c']) <= set(x['c']) and len((await own())[0]['w']) == 130)

    # 更新前就在背的人：進度、每天幾個、今天背了幾個都要接得上
    day = await pg.evaluate('SRS.dayOf(Date.now())'); u = await pg.evaluate("document.querySelector('.ph>li').dataset.u"); await pg.evaluate(f"STORE.swap([]).then(() => localStorage.setItem('cloze-p', JSON.stringify({{ c: {{ '{u}': [2, {day}, 3, 250, 0, 4, 0] }}, d: {{ {day}: [5, 3, 1] }}, x: [{day}, 10], n: 30, s: 'past', f: 'zh', a: '1', h: 1 }})))"); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300)
    ok('舊的進度接得上', await nums('.cd-now dd') == [35, 0, 1], await nums('.cd-now dd')); ok('舊的設定接得上', await pg.evaluate("[...document.querySelectorAll('[data-set] [aria-pressed=true]')].map(b => b.dataset.v).join()") == 'past,zh,1,o')
    # 另一個分頁匯入的，回到這一頁就看得到
    p2 = await ctx.new_page(); await p2.goto(HOME + '#sP', wait_until='networkidle'); await p2.click('[data-im]'); await p2.fill('#im-t', 'kite 風箏'); await p2.wait_for_timeout(420); await p2.click('.im-go'); await p2.wait_for_selector('.im-end'); await p2.close(); await pg.wait_for_timeout(400); ok('兩個分頁', [x['w'] for x in await own()] == [['kite']] and await pg.locator('.dk').count() == 2)
    for w in (320, 360, 768, 1440):
        await pg.set_viewport_size(dict(width=w, height=800)); await sheet(); await pg.set_input_files('.im-f input', [str(FILES / 'anki-new.apkg')]); await pg.wait_for_timeout(500); await pg.evaluate("document.querySelector('.im-map details').open = true"); ok(f'{w}px 匯入畫面左右不會捲動', await pg.evaluate("document.querySelector('.sh-main').scrollWidth <= document.querySelector('.sh-main').clientWidth")); await pg.click('.im-x'); await pg.click('.ses-x'); await pg.wait_for_timeout(420)
        ok(f'{w}px 單字卡左右不會捲動', await pg.evaluate('document.documentElement.scrollWidth') <= w)
    print(f'匯入單字檢查了 {n_ok[0]} 項')

async def removing(pg, bad):
    """刪除牌組：匯入的（可以復原）、學測片語（進度留著，可以放回來）、全部刪光"""
    n_ok = [0]
    def ok(name, cond, more=''):
        n_ok[0] += 1
        if not cond: bad.append(f'刪除牌組：{name} {more}')
    nums = lambda s: pg.evaluate(f"[...document.querySelectorAll('{s}')].map(x => +x.textContent)"); mem = lambda: pg.evaluate("JSON.parse(localStorage.getItem('cloze-p') || '{}')"); names = lambda: pg.evaluate("[...document.querySelectorAll('.dk')].filter(x => x.offsetParent).map(x => x.querySelector('b').textContent)")
    async def drop(name): 
        d = pg.locator('.dk', has=pg.locator(f'.dk-t b:text-is("{name}")'))
        if await d.locator('.dk-h').get_attribute('aria-expanded') == 'false': await d.locator('.dk-h').click()
        await d.locator('[data-do=drop]').click(); await d.locator('[data-do=dropped]').click(); await pg.wait_for_timeout(200)
    async def study(k, n):
        await pg.evaluate(f"CARDS.start('{k}')"); await pg.wait_for_timeout(150)
        for _ in range(n): await pg.click('.ses-go'); await pg.click('.ses .g4')
        await pg.click('.ses-x'); await pg.wait_for_timeout(420)
    await pg.set_viewport_size(dict(width=390, height=844)); await pg.evaluate("localStorage.clear(); STORE.swap([])"); await pg.goto(HOME + '#sP'); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300)
    for i, n in enumerate('甲乙丙'):
        await pg.click('[data-im]'); await pg.fill('#im-t', '\n'.join(f'{w}{"abc"[i]} 意思{w}' for w in ('kite', 'zebra', 'apple'))); await pg.wait_for_timeout(420)
        if i: await pg.select_option('.im-to select', '')
        await pg.fill('.im-n input', n); await pg.click('.im-go'); await pg.wait_for_selector('.im-end'); await pg.click('.im-back'); await pg.wait_for_timeout(420)
    ids = await pg.evaluate("CARDS.own.map(D => D.id)"); await study(ids[1], 2); await study('ph', 3); await pg.evaluate(f"CARDS.unfold('{ids[1]}')"); await pg.click(f'.dk[data-k="{ids[1]}"] [data-step="-5"]'); before, raw = await mem(), await pg.evaluate(f"JSON.stringify(CARDS.raw('{ids[1]}'))")
    # 匯入的：刪掉、復原
    await pg.click(f'.dk[data-k="{ids[1]}"] [data-do=drop]'); ok('先問一次', '3 個單字和它們的進度' in await pg.inner_text(f'.dk[data-k="{ids[1]}"] .dk-act')); await pg.click(f'.dk[data-k="{ids[1]}"] [data-do=keep]'); ok('先不要', await names() == ['學測片語', '甲', '乙', '丙'])
    await drop('乙'); m = await mem(); ok('刪掉了', await names() == ['學測片語', '甲', '丙'] and not any(u.startswith(ids[1]) for u in m['c']) and ids[1] not in m['g'], await names()); ok('片語的進度不受影響', sum('.' not in u for u in m['c']) == 3); ok('復原的按鈕看得到', '刪掉了「乙」' in await pg.inner_text('.dk-bin') and await pg.evaluate("(() => { const r = document.querySelector('.dk-bin button').getBoundingClientRect(); return r.top > 50 && r.bottom < innerHeight })()"))
    await pg.click('.dk-bin button'); await pg.wait_for_timeout(200); m = await mem(); ok('復原：順序、內容、進度、份量都一樣', await names() == ['學測片語', '甲', '乙', '丙'] and m['c'] == before['c'] and m['g'] == before['g'] and await pg.evaluate(f"JSON.stringify(CARDS.raw('{ids[1]}'))") == raw, m['g']); ok('復原之後不再問', not await pg.locator('.dk-bin').is_visible())
    await drop('乙'); await pg.evaluate("location.hash = '#s1'"); await pg.wait_for_timeout(200); await pg.evaluate("location.hash = '#sP'"); await pg.wait_for_timeout(200); ok('換過頁就不能復原', not await pg.locator('.dk-bin').is_visible() and await names() == ['學測片語', '甲', '丙'])
    # 學測片語：刪掉之後今天不再出現，進度留著
    await drop('學測片語'); m = await mem(); ok('片語刪掉了', await names() == ['甲', '丙'] and await nums('.cd-now dd') == [6, 0, 0], str([await names(), await nums('.cd-now dd')])); ok('片語的進度留著', sum('.' not in u for u in m['c']) == 3 and await pg.locator('.dk-re').is_visible())
    await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300); ok('重新整理之後還是刪掉的', await names() == ['甲', '丙']); await pg.click('.cd-go'); await pg.wait_for_timeout(350); ok('只背得到自己的', await nums('.ses-n b') == [6, 0, 0]); await pg.click('.ses-x'); await pg.wait_for_timeout(420)
    await pg.evaluate("location.hash = '#s0'"); await pg.wait_for_timeout(200); ok('首頁不再算片語的進度', '片語' not in await pg.inner_text('.until-plan')); await pg.evaluate("location.hash = '#s31'"); await pg.wait_for_timeout(200); ok('那一節的按鈕說清楚', await pg.inner_text('#s31 [data-deck]') == '放回單字卡，背這一節')
    # 全部刪光
    await pg.evaluate("location.hash = '#sP'"); await pg.wait_for_timeout(200); await drop('甲'); await drop('丙'); ok('全部刪光', await names() == [] and '還沒有牌組' in await pg.inner_text('.cd-say') and not await pg.locator('.cd-go').is_visible() and '還沒有卡片' in await pg.inner_text('#sP .art')); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300); ok('刪光之後打得開', await names() == [])
    # 放回來：從按鈕，或從某一節直接背
    await pg.click('.dk-re'); await pg.wait_for_timeout(150); m = await mem(); ok('放回來，進度還在', await names() == ['學測片語'] and await nums('.dk .dk-n i') == [17, 0, 0] and m['c'] == {u: r for u, r in before['c'].items() if '.' not in u}, await nums('.dk .dk-n i')); await drop('學測片語'); await pg.evaluate("location.hash = '#s31'"); await pg.wait_for_timeout(200); await pg.click('#s31 [data-deck]'); await pg.wait_for_timeout(350); ok('從那一節放回來直接背', await pg.locator('.ses').count() == 1 and await pg.inner_text('#s31 [data-deck]') == '背這一節'); await pg.click('.ses-x'); await pg.wait_for_timeout(420)
    print(f'刪除牌組檢查了 {n_ok[0]} 項')

async def sweeping(pg, bad):
    """一次背全部：範圍和數量、不熟的隔幾張再出現、回到上一張、離開再接著背、算進進度的規則、刪掉牌組"""
    n_ok = [0]
    def ok(name, cond, more=''):
        n_ok[0] += 1
        if not cond: bad.append(f'一次背全部：{name} {more}')
    nums = lambda s: pg.evaluate(f"[...document.querySelectorAll('{s}')].map(x => +x.textContent)"); mem = lambda: pg.evaluate("JSON.parse(localStorage.getItem('cloze-p') || '{}')"); word = lambda: pg.evaluate("document.querySelector('.ses .fc-w').firstChild.textContent"); label = lambda: pg.inner_text('.cd-all'); go = '.sheet .ses-act .btn'
    async def one(g): await pg.click('.ses-go'); await pg.click(f'.ses [data-g="{g}"]')
    async def leave(): await pg.click('.ses-x'); await pg.wait_for_timeout(420)
    await pg.set_viewport_size(dict(width=390, height=844)); await pg.evaluate("localStorage.clear(); STORE.swap([])"); await pg.goto(HOME + '#sP'); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300)
    W = 'kite zebra apple banana cherry grape lemon mango orange peach'.split(); await pg.click('[data-im]'); await pg.fill('#im-t', 'Unit 1\n' + '\n'.join(f'{w} 意思{w}' for w in W) + '\nUnit 2\nplum 李子\nolive 橄欖'); await pg.wait_for_timeout(420); await pg.fill('.im-n input', '水果'); await pg.click('.im-go'); await pg.wait_for_selector('.im-end'); await pg.click('.im-back'); await pg.wait_for_timeout(420); k = await pg.evaluate("CARDS.own[0].id")
    # 選範圍
    await pg.click('.cd-all'); ok('全部牌組', await pg.inner_text(go) == '開始，一共 566 張' and await pg.input_value('#al-s') == ''); t = await pg.locator('#al-s option').all_inner_texts(); ok('範圍的選單', [t[0], t[1], t[2].strip(), t[-3], t[-1].strip()] == ['全部牌組（566 張）', '學測片語（554 張）', '考過的片語（272 張）', '水果（12 張）', 'Unit 2（2 張）'], t[:3] + t[-3:]); await pg.click('[data-al=f] [data-w=b]'); ok('沒有背過的就不能開始', await pg.locator(go).is_disabled() and await pg.inner_text(go) == '沒有這種卡片')
    await leave(); await pg.click(f'.dk[data-k="{k}"] [data-all]'); ok('從某一組按進來', await pg.input_value('#al-s') == k and await pg.inner_text(go) == '開始，一共 12 張'); await pg.select_option('#al-s', k + '/0'); ok('只背一個小組', await pg.inner_text(go) == '開始，一共 10 張'); await pg.click('[data-al=o] [data-w=o]'); await pg.click(go)
    # 背：照順序、不熟的隔 8 張再出現、回到上一張
    ok('照順序，從第一個開始', await word() == 'kite' and (await pg.inner_text('.ses-n')).split() == ['0', '/', '10', '張']); await pg.click('.ses-go'); ok('只有兩個按鈕，寫清楚下次什麼時候', await pg.locator('.ses [data-g]').all_inner_texts() == ['等一下再出現\n不熟', '4 天後再複習\n記得'], await pg.locator('.ses [data-g]').all_inner_texts()); await pg.click('.ses .g1'); ok('不熟的會記下來', '1\n不熟' in await pg.inner_text('.ses-n') or '1不熟' in (await pg.inner_text('.ses-n')).replace('\n', ''), await pg.inner_text('.ses-n'))
    await pg.click('.ses-u'); ok('回到上一張', await word() == 'kite' and not (await mem())['c'] and '不熟' not in await pg.inner_text('.ses-n')); await one(1); got = []
    for _ in range(8): got.append(await word()); await one(3)
    ok('中間隔了 8 張', got == W[1:9] and await word() == 'kite', got)
    # 離開、重新整理、接著背
    await pg.go_back(); await pg.wait_for_timeout(450); ok('離開後寫著還有幾張', await label() == '一次背全部，還有 2 張', await label()); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300); ok('重新整理之後還在', await label() == '一次背全部，還有 2 張'); await pg.click('.cd-all'); ok('上次背到哪裡', 'Unit 1。背過 8 張，還有 2 張' in await pg.inner_text('.al-last') and (await pg.inner_text(go)).startswith('重新開始')); await pg.click('.al-last .btn'); await pg.wait_for_timeout(150); ok('接著背同一張', await word() == 'kite'); await one(3); ok('剩最後一張', await word() == 'peach'); await pg.keyboard.press('Space'); await pg.keyboard.press('2'); await pg.wait_for_timeout(100)
    ok('背完的畫面', '全部背完了' in await pg.inner_text('.ses-end') and '一共 10 張，不熟的 1 張' in await pg.inner_text('.ses-end') and 'kite' in await pg.inner_text('.ses-end ul'), await pg.inner_text('.ses-end')); m = await mem(); day = await pg.evaluate('SRS.dayOf(Date.now())'); r = {w: m['c'][u] for w, u in zip(W, await pg.evaluate("CARDS.own[0].c.map(c => c[0])"))}
    ok('不熟的明天複習，記得的分散在 4～8 天後', r['kite'][:2] == [2, day + 1] and sorted(x[1] - day for w, x in r.items() if w != 'kite') == [4, 4, 5, 5, 6, 6, 7, 7, 8], [x[1] - day for x in r.values()]); ok('算進今天的份量', m['d'][str(day)] == [10, 0, 1] and m['g'][k]['t'] == [day, 10])
    await pg.click('.ses-more'); await pg.wait_for_timeout(150); ok('再背一次不熟的', await word() == 'kite' and '1 張' in await pg.inner_text('.ses-n')); await one(3); ok('這次都記得', '每一張都記得' in await pg.inner_text('.ses-end')); ok('明天的複習沒有被改掉', (await mem())['c'] == m['c']); await pg.click('.ses-ok'); await pg.wait_for_timeout(420); ok('背完就不再寫還有幾張', await label() == '一次背全部'); ok('這一組今天剩下沒背過的', await nums(f'.dk[data-k="{k}"] .dk-n i') == [2, 0, 0], await nums(f'.dk[data-k="{k}"] .dk-n i'))
    # 到期的照良好、還沒到期的不動；早就會了的不算
    u = await pg.evaluate("CARDS.own[0].c.map(c => c[0])"); await pg.evaluate(f"const m = JSON.parse(localStorage.getItem('cloze-p')); m.c['{u[1]}'] = [2, {day}, 3, 250, 0, 4, 0]; m.c['{u[2]}'] = [9, 0, 0, 250, 0, 0, 0]; localStorage.setItem('cloze-p', JSON.stringify(m))"); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300); await pg.click('.cd-all'); await pg.select_option('#al-s', k); ok('早就會了的不算', await pg.inner_text(go) == '開始，一共 11 張'); before = (await mem())['c']
    for w, n in (('x', 2), ('w', 0), ('b', 9)): await pg.click(f'[data-al=f] [data-w={w}]'); ok(f'篩選 {w}', await pg.inner_text(go) == (f'開始，一共 {n} 張' if n else '沒有這種卡片'), await pg.inner_text(go))
    await pg.click(go); await pg.wait_for_timeout(150); await pg.evaluate("(() => { let n = 0; while (document.querySelector('.ses-go') && n++ < 50) { document.querySelector('.ses-go').click(); document.querySelector('.ses .g3').click() } })()"); a = (await mem())['c']; ok('只有到期的那張往後排', a[u[1]][1] > day and a[u[1]][2] > 3 and {x: v for x, v in a.items() if x != u[1]} == {x: v for x, v in before.items() if x != u[1]}); await pg.click('.ses-ok'); await pg.wait_for_timeout(420)
    # 片語：打散、朗讀；背到一半刪掉牌組也不會壞；清除進度
    await pg.click('.cd-all'); await pg.select_option('#al-s', 'ph/31'); await pg.click('[data-al=o] [data-w=r]'); await pg.click(go); await pg.wait_for_timeout(200); await pg.click('.ses .say-b'); await pg.wait_for_function('_a.at(-1)?.currentTime > .1', timeout=8000); ok('朗讀', '/say/' in await pg.evaluate('_a.at(-1).src')); q = await pg.evaluate("JSON.parse(localStorage.getItem('cloze-r')).q"); o = await pg.evaluate("[...document.querySelectorAll('#s31 .ph>li')].map(x => x.dataset.u)"); ok('打散，一張都沒少', q != o and sorted(q) == sorted(o)); await leave()
    await pg.click('.cd-all'); await pg.select_option('#al-s', k); await pg.click(go); await pg.wait_for_timeout(200); await one(1); await leave(); ok('重新開始會蓋掉上次的', await label() == '一次背全部，還有 11 張'); await pg.evaluate(f"CARDS.unfold('{k}')"); await pg.click(f'.dk[data-k="{k}"] [data-do=drop]'); await pg.click(f'.dk[data-k="{k}"] [data-do=dropped]'); await pg.wait_for_timeout(200); ok('牌組刪掉了', await label() == '一次背全部'); await pg.click('.dk-bin button'); await pg.wait_for_timeout(200); ok('復原之後可以接著背', await label() == '一次背全部，還有 11 張')
    await pg.click('.cd-clr button'); await pg.click('.cd-clr .bad'); await pg.wait_for_timeout(150); ok('清除進度也一起清', await label() == '一次背全部')
    for w in (320, 360, 1440): await pg.set_viewport_size(dict(width=w, height=800)); await pg.click('.cd-all'); ok(f'{w}px 左右不會捲動', await pg.evaluate("(() => { const m = document.querySelector('.sh-main'); return m.scrollWidth <= m.clientWidth && [...document.querySelectorAll('.al-r .seg button')].every(b => b.scrollWidth <= b.clientWidth + 1) })()")); await leave()
    await pg.set_viewport_size(dict(width=390, height=844)); print(f'一次背全部檢查了 {n_ok[0]} 項')

async def rooted(pg, bad):
    """照字根排列：沒有單字時看整張表、分組、拆法、跳到另一個字根、搜尋、只背一個字根、照字根的順序背、每天新的照字根、卡片背面、讀不到資料"""
    n_ok = [0]
    def ok(name, cond, more=''):
        n_ok[0] += 1
        if not cond: bad.append(f'字根：{name} {more}')
    mem = lambda: pg.evaluate("JSON.parse(localStorage.getItem('cloze-p') || '{}')"); word = lambda: pg.evaluate("document.querySelector('.ses .fc-w').firstChild.textContent"); say = lambda: pg.inner_text('.rt-say')
    fams = lambda: pg.evaluate("[...document.querySelectorAll('.rt>li')].map(x => x.querySelector('.rt-k').innerText.replace(/\\s+/g, ' ') + ' ' + x.querySelector('.rt-n').textContent)")
    async def leave(): await pg.click('.ses-x'); await pg.wait_for_timeout(420)
    async def find(q): await pg.fill('.rt-top input', q); await pg.wait_for_timeout(320)
    async def head(t): await pg.evaluate("t => [...document.querySelectorAll('.rt-h')].find(x => x.querySelector('b').textContent === t).click()", t); await pg.wait_for_timeout(60)
    async def run(g, most=40):      # 一路背到底，傳回出現的順序
        got = []
        while await pg.locator('.ses-go').count() and len(got) < most: got.append(await word()); await pg.click('.ses-go'); await pg.click(f'.ses [data-g="{g}"]')
        return got
    await pg.set_viewport_size(dict(width=390, height=844)); await pg.evaluate("localStorage.clear(); STORE.swap([])"); await pg.goto(HOME + '#sP'); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300)
    # 還沒匯入：整張字根表，可以找，也可以從這裡去匯入
    ok('沒有匯入的單字，就不用選新單字的順序', await pg.locator('.cd-w').is_hidden()); await pg.click('.cd-two [data-do=roots]'); await pg.wait_for_selector('.rt li'); n = await pg.evaluate('ROOTS.fams.length'); ok('整張字根表', await pg.locator('.rt>li').count() == n > 900 and (await say()).startswith('學測範圍的字根') and await pg.locator('.rts .ses-act').is_hidden(), await say())
    await find('發光'); ok('用中文找：意思一樣的在最前面', (await fams())[0].startswith('splend 發光'), (await fams())[:3]); await find('spect'); ok('只有一組就直接打開', len(await fams()) == 1 and await pg.locator('.rt-h[aria-expanded=true]').count() == 1); await find('zzzz'); ok('找不到', (await say()).startswith('找不到'))
    await pg.click('.rts [data-im]'); await pg.wait_for_timeout(420); await pg.fill('#im-t', 'take off 起飛\nrespect 尊重\nphotograph 照片\ndog 狗\ninspect 檢查\ngraph 圖表\nphoto 照片\nbiography 傳記\nglow 發光\nto expect (sth) 期待\n<b>bold</b> 粗體'); await pg.wait_for_timeout(420); await pg.fill('.im-n input', '字根'); await pg.click('.im-go'); await pg.wait_for_selector('.im-end'); await pg.click('.im-back'); await pg.wait_for_timeout(420); k = await pg.evaluate('CARDS.own[0].id')
    # 分組：字多的在前、兩個字根的兩邊都有、聲音一樣的和沒有字根的在後面
    await pg.click(f'.dk[data-k="{k}"] [data-do=roots]'); await pg.wait_for_selector('.rt li'); await pg.wait_for_timeout(100); ok('分組', await fams() == ['graph 寫、畫 3', 'spect 看 3', 'photo 光、顯現 2', 'bio 生命 1', 'gl 發亮 1', '單字 2', '片語 1'] and await say() == '排成 5 組。沒有字根的 3 個在最後。', [await fams(), await say()]); await pg.click('[data-how=a]'); ok('照字母', [x.split()[0] for x in (await fams())[:4]] == ['bio', 'graph', 'photo', 'spect'], await fams()); await pg.click('[data-how=n]')
    await head('graph'); g = pg.locator('.rt>li').nth(0); ok('來源、也寫成、這一組的字', '希臘 graphein' in await g.inner_text() and 'gram' in await g.inner_text() and await g.locator('.rt-r>b').all_inner_texts() == ['graph', 'photograph', 'biography'] and await g.locator('.rt-r mark').all_inner_texts() == ['graph'] * 3, await g.locator('.rt-r>b').all_inner_texts())
    await g.locator('button.rt-r').nth(0).click(); ok('一個字怎麼拆', [x.split('\n')[0] for x in await g.locator('.rt-d dt').all_inner_texts()] == ['photo', 'graph'], await g.locator('.rt-d dt').all_inner_texts()); await g.locator('.rt-d [data-to]').click(); await pg.wait_for_timeout(120); ok('跳到另一個字根', await pg.evaluate("document.activeElement.querySelector('b').textContent === 'photo' && document.activeElement.getAttribute('aria-expanded') === 'true' && Math.abs(document.activeElement.getBoundingClientRect().top - document.querySelector('.sh-main').getBoundingClientRect().top) < 30")); ok('自己沒有的字，也列出來', 'photographer' in await pg.locator('.rt>li').nth(2).locator('.rt-o').inner_text())
    # 只背這一個字根：上次還沒背完的不能被蓋掉；背完回到原來的地方
    await pg.evaluate(f"localStorage.setItem('cloze-r', JSON.stringify({{ s: '{k}', t: '字根', n: 9, q: [CARDS.own[0].c[3][0]], bad: [] }}))"); y = await pg.evaluate("document.querySelector('.sh-main').scrollTop"); await pg.locator('.rt>li').nth(1).locator('.rt-h').click(); await pg.evaluate("y => document.querySelector('.sh-main').scrollTop = y", y); await pg.evaluate("document.querySelectorAll('.rt>li')[1].querySelector('.rt-go').click()"); await pg.wait_for_timeout(450); ok('照字根表的順序，一共三張', await word() == 'inspect' and '3' in await pg.inner_text('.ses-n'), await word()); await pg.click('.ses-go'); ok('卡片背面寫怎麼拆', (await pg.inner_text('.ses .fc-r')).replace('\n', ' ') == 'in- 往內、在…上 ＋ spect 看', await pg.inner_text('.ses .fc-r')); await pg.click('.ses [data-g="3"]')
    ok('剩下兩張', await run(3) == ['respect', 'to expect (sth)'] and '這一組背完了' in await pg.inner_text('.ses-end')); await pg.click('.ses-ok'); await pg.wait_for_timeout(450); ok('回到字根排列，打開的還開著、捲到一樣的地方', await pg.locator('.rt-h[aria-expanded=true]').count() == 3 and abs(await pg.evaluate("document.querySelector('.sh-main').scrollTop") - y) < 3, [y, await pg.evaluate("document.querySelector('.sh-main').scrollTop")]); ok('寫著什麼時候複習', '天' in await pg.locator('.rt>li').nth(1).locator('.ph-k').first.inner_text()); await leave(); ok('上次還沒背完的還在', await pg.inner_text('.cd-all') == '一次背全部，還有 1 張', await pg.inner_text('.cd-all')); ok('算進進度', len((await mem())['c']) == 3)
    # 全部照字根的順序背；平常選的順序不變
    await pg.evaluate("localStorage.clear()"); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300); await pg.click('.cd-two [data-do=roots]'); await pg.wait_for_selector('.rt li'); await pg.click('.rts .ses-act .btn'); await pg.wait_for_timeout(420); ok('選好照字根和範圍', await pg.locator('[data-al=o] [data-w=g]').get_attribute('aria-pressed') == 'true' and await pg.input_value('#al-s') == k); await pg.select_option('#al-s', 'ph'); ok('片語沒有字根，改成照順序', await pg.locator('[data-al=o] [data-w=g]').is_disabled() and await pg.locator('[data-al=o] [data-w=o]').get_attribute('aria-pressed') == 'true'); await pg.select_option('#al-s', k); await pg.click('.sheet .ses-act .btn'); await pg.wait_for_timeout(420)
    line = ['graph', 'photograph', 'biography', 'inspect', 'respect', 'to expect (sth)', 'photo', 'glow', 'dog', 'bold', 'take off']; got = await run(3); ok('同一個字根連著出現，沒有字根的在最後', got == line, got); await pg.click('.ses-ok'); await pg.wait_for_timeout(420); await pg.click('.cd-all'); ok('平常選的順序沒有被改掉', await pg.locator('[data-al=o] [data-w=r]').get_attribute('aria-pressed') == 'true'); await leave()
    # 每天新的單字照字根出現；換回來就照加入的順序
    await pg.evaluate("localStorage.clear()"); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300); ok('新單字的順序，一開始照加入的順序', await pg.locator('.cd-w').is_visible() and await pg.locator('[data-set=w] [data-v=o]').get_attribute('aria-pressed') == 'true'); await pg.click('[data-set=w] [data-v=g]'); await pg.wait_for_function('ROOTS.on'); await pg.reload(wait_until='networkidle'); await pg.wait_for_function('ROOTS.on'); await pg.wait_for_timeout(300); await pg.evaluate(f"CARDS.unfold('{k}')"); await pg.click(f'.dk[data-k="{k}"] [data-deck]'); await pg.wait_for_timeout(420); got = await run(4); ok('重新整理之後也照字根', got == line and (await mem())['w'] == 'g', got); await pg.click('.ses-ok, .ses-x'); await pg.wait_for_timeout(420)
    await pg.evaluate("localStorage.clear()"); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300); await pg.evaluate(f"CARDS.unfold('{k}')"); await pg.click(f'.dk[data-k="{k}"] [data-deck]'); await pg.wait_for_timeout(420); ok('沒有選就照加入的順序', await run(4, 3) == ['take off', 'respect', 'photograph']); await leave()
    # 兩組一起看；資料讀不到要說清楚，也不能卡住別的
    await pg.click('[data-im]'); await pg.fill('#im-t', 'spectator 觀眾\nbanana 香蕉'); await pg.wait_for_timeout(420); await pg.fill('.im-n input', '第二組'); await pg.click('.im-go'); await pg.wait_for_selector('.im-end'); await pg.click('.im-back'); await pg.wait_for_timeout(420); await pg.click('.cd-two [data-do=roots]'); await pg.wait_for_selector('.rt li'); ok('全部匯入的單字', await pg.inner_text('.rt-top select option:checked') == '全部匯入的單字（13 個）' and (await fams())[0] == 'spect 看 4', (await fams())[:2]); await leave()
    await pg.route('**/cloze-roots.txt*', lambda r: r.abort()); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300); await pg.click('.cd-two [data-do=roots]'); await pg.wait_for_timeout(500); ok('讀不到字根資料', '讀不到字根資料' in await say(), await say()); await leave(); await pg.click('.cd-all'); await pg.select_option('#al-s', k); await pg.click('[data-al=o] [data-w=g]'); await pg.click('.sheet .ses-act .btn'); await pg.wait_for_timeout(300); ok('照字根背也會說讀不到', '讀不到字根資料' in await pg.inner_text('.al-no')); await pg.click('[data-al=o] [data-w=o]'); await pg.click('.sheet .ses-act .btn'); await pg.wait_for_timeout(420); ok('換成照順序就可以背', await word() == 'take off'); await pg.click('.ses-go'); ok('背面少一行，其他都在', await pg.locator('.ses .fc-r').count() == 0 and '起飛' in await pg.inner_text('.ses-card')); await leave(); await pg.unroute('**/cloze-roots.txt*')
    await pg.evaluate("localStorage.clear()"); await pg.reload(wait_until='networkidle'); await pg.wait_for_timeout(300)
    for w in (320, 360, 1440):
        await pg.set_viewport_size(dict(width=w, height=800)); await pg.click('.cd-two [data-do=roots]'); await pg.wait_for_selector('.rt li'); await pg.select_option('.rt-top select', '*'); await head('spect'); await head('stat'); await pg.evaluate("document.querySelectorAll('.rt-b:not([hidden]) button.rt-r').forEach(b => b.click())"); await pg.wait_for_timeout(100); ok(f'{w}px 左右不會捲動', await pg.evaluate("(() => { const m = document.querySelector('.sh-main'); return m.scrollWidth <= m.clientWidth && [...document.querySelectorAll('.rt-top .seg button')].every(b => b.scrollWidth <= b.clientWidth + 1) })()")); await leave()
    await pg.set_viewport_size(dict(width=390, height=844)); print(f'照字根排列檢查了 {n_ok[0]} 項')

async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', str(ROOT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    bad = []; heads = set(); audio_files(bad)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
            for w, h in [(360, 740), (390, 844), (768, 1024), (1440, 900)]:
                ctx = await b.new_context(viewport={'width': w, 'height': h}, service_workers='block', permissions=['clipboard-read', 'clipboard-write']); await ctx.add_init_script(SPY); await ctx.expose_function('_head', lambda t: heads.add(t)); await ctx.add_init_script(HEADS); await ctx.route('**/*.supabase.co/**', lambda r: r.fulfill(status=200, body='{"code":"ok"}', content_type='application/json', headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'})); pg = await ctx.new_page(); errs = []      # 不要連到真的雲端
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
                await pg.goto(HOME, wait_until='networkidle')
                await sections(pg, w, bad)
                if w == 390: await cloze(pg, bad); await cards(pg, bad); await imports(ctx, pg, bad); await removing(pg, bad); await sweeping(pg, bad); await rooted(pg, bad)
                bad += [f'{w}px 主控台：{e}' for e in errs if 'ERR_FAILED' not in e]      # 測讀不到資料的時候，瀏覽器自己會寫一行
                await ctx.close()
            glyphs(heads, bad); bad += await login.run(browser=b); await b.close()
    finally: srv.kill()
    print('\n'.join(bad) or '全部通過')
    return 1 if bad else 0

sys.exit(asyncio.run(main()))
