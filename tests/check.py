"""整站檢查：每一節都打開、每一題都作答一次、互動文意選填做一次，量四種螢幕寬度有沒有左右捲動，也看主控台有沒有錯誤。

用法（在儲存庫根目錄）：python3 tests/check.py
需要 Python 的 Playwright：pip install playwright && playwright install chromium
"""
import asyncio, re, subprocess, sys, time
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
CHROME = '/usr/bin/google-chrome' if Path('/usr/bin/google-chrome').exists() else None

async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', str(ROOT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    bad = []
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
            for w, h in [(360, 740), (390, 844), (768, 1024), (1440, 900)]:
                ctx = await b.new_context(viewport={'width': w, 'height': h}, service_workers='block'); pg = await ctx.new_page(); errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
                await pg.goto('http://localhost:8765/', wait_until='networkidle')
                ids = await pg.evaluate("[...document.querySelectorAll('main>section')].map(s => s.id.slice(1))")
                for i in ids:
                    await pg.evaluate(f"document.querySelector('[data-go=\"{i}\"]')?.click() ?? (location.hash = '#s{i}')"); await pg.wait_for_timeout(120)
                    sw = await pg.evaluate('document.documentElement.scrollWidth')
                    if sw > w: bad.append(f'{w}px 第 {i} 節左右會捲動（{sw}px）')
                    if w == 390:
                        for q in await pg.locator(f'#s{i} article.q').all():
                            a = await q.get_attribute('data-a'); await q.locator(f'li[data-k="{a[0]}"] button.op').click()
                            if 'right' not in (await q.get_attribute('class')): bad.append(f'{await q.get_attribute("id")} 點正解沒有判對')
                if w == 390:
                    await pg.evaluate("location.hash = '#s7'"); await pg.wait_for_timeout(200)
                    sels = pg.locator('#s7 .cz-b select'); key = await pg.evaluate('CLOZE.roof.ans')
                    for n in range(await sels.count()): await sels.nth(n).select_option(key[n])
                    await pg.locator('#s7 .cz-ctl .btn').first.click()
                    if '十格全對' not in await pg.locator('#s7 .cz-say').inner_text(): bad.append('互動文意選填全對時沒有顯示全對')
                bad += [f'{w}px 主控台：{e}' for e in errs]
                await ctx.close()
            await b.close()
    finally: srv.kill()
    print('\n'.join(bad) or '全部通過')
    return 1 if bad else 0

sys.exit(asyncio.run(main()))
