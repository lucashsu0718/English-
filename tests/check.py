"""整站檢查：每一節都打開、每一題都作答一次、互動文意選填做一次、把片語背完一天、播一次朗讀，量四種螢幕寬度有沒有左右捲動，也看主控台有沒有錯誤。

用法（在儲存庫根目錄）：python3 tests/check.py
需要 Python 的 Playwright：pip install playwright && playwright install chromium
"""
import asyncio, json, re, subprocess, sys, time
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
CHROME = '/usr/bin/google-chrome' if Path('/usr/bin/google-chrome').exists() else None
HOME = 'http://localhost:8765/'
SPY = 'window._a = []; const _o = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (!_a.includes(this)) _a.push(this); return _o.call(this) }'      # 記下網頁播了哪個聲音

def audio_files(bad):
    """每個片語和例句都有語音檔，也沒有多出來的"""
    page = (ROOT / 'index.html').read_text('utf8'); cards = re.findall(r'<li data-u="\w+"[^>]*>', page); ids = {i for c in cards for i in ''.join(re.findall(r'data-s="([^"]*)"', c)).split()}; have = {f.stem for f in (ROOT / 'assets' / 'say').glob('*.mp3')}
    none = sum('data-s' not in c for c in cards)
    if none: bad.append(f'{none} 個片語沒有語音檔，照 src/say.py 開頭的說明補')
    if ids - have or have - ids: bad.append(f'語音檔對不上：少 {len(ids - have)} 個，多 {len(have - ids)} 個')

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
    """背片語：作答、回到上一張、早就會了、上一頁、鍵盤、背完一天、一節一節背、遮住、備份碼"""
    n_ok = [0]
    def ok(name, cond):
        n_ok[0] += 1
        if not cond: bad.append('背片語：' + name)
    nums = lambda s: pg.evaluate(f"[...document.querySelectorAll('{s}')].map(x => +x.textContent)")
    mem = lambda: pg.evaluate("JSON.parse(localStorage.getItem('cloze-p') || '{\"c\":{}}')")
    go = lambda i: pg.evaluate(f"document.querySelector('[data-go=\"{i}\"]').click()")
    front = lambda: pg.locator('.ses .fc-q .fc-w').inner_text()
    await go('P'); await pg.wait_for_timeout(150); ok('第一次打開應該是 20、0、0', await nums('.cd-now dd') == [20, 0, 0])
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
    m = await mem(); await pg.click('[data-do=copy]'); await pg.wait_for_timeout(300); code = await pg.evaluate('navigator.clipboard.readText()'); ok('備份碼', bool(re.match(r'^C1\.[A-Za-z0-9+/=]{200,}$', code)))
    await pg.click('.cd-clr button'); await pg.click('.cd-clr .bad'); ok('清除', not (await mem())['c'])
    await pg.click('[data-do=paste]'); await pg.fill('.cd-out textarea', code[:-9]); await pg.click('.cd-out .btn >> nth=0'); await pg.wait_for_timeout(300); ok('不完整的備份碼要擋下來', '備份碼' in await pg.locator('.cd-msg').inner_text() and '還原之後' not in await pg.locator('.cd-msg').inner_text())
    await pg.fill('.cd-out textarea', code); await pg.click('.cd-out .btn >> nth=0'); await pg.wait_for_timeout(300); ok('讀得到張數', f'{len(m["c"])} 個背過的片語' in await pg.locator('.cd-msg').inner_text())
    await pg.click('.cd-out .btn >> nth=0'); await pg.wait_for_load_state('networkidle'); await pg.wait_for_timeout(400); ok('還原', (await mem())['c'] == m['c'])
    print(f'背片語檢查了 {n_ok[0]} 項')

async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', str(ROOT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    bad = []; audio_files(bad)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
            for w, h in [(360, 740), (390, 844), (768, 1024), (1440, 900)]:
                ctx = await b.new_context(viewport={'width': w, 'height': h}, service_workers='block', permissions=['clipboard-read', 'clipboard-write']); await ctx.add_init_script(SPY); pg = await ctx.new_page(); errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
                await pg.goto(HOME, wait_until='networkidle')
                await sections(pg, w, bad)
                if w == 390: await cloze(pg, bad); await cards(pg, bad)
                bad += [f'{w}px 主控台：{e}' for e in errs]
                await ctx.close()
            await b.close()
    finally: srv.kill()
    print('\n'.join(bad) or '全部通過')
    return 1 if bad else 0

sys.exit(asyncio.run(main()))
