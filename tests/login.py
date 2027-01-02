"""登入和同步的檢查：用兩三個分開的瀏覽器當作手機、電腦和平板，註冊、登入、各自背、各自匯入，看最後是不是一樣、有沒有東西不見。

用法（在儲存庫根目錄）：
  python3 tests/login.py                                   用這個檔案裡的假雲端，不用網路，也不會碰到真的資料
  python3 tests/login.py http://127.0.0.1:54321 公開金鑰      接到本機的 Supabase（先執行 supabase start，網址和金鑰用 supabase status 看）
後面加 webkit 就用 Safari 的核心跑。
"""
import asyncio, functools, http.server, json, re, secrets, sys, threading, time, traceback
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
CHROME = '/usr/bin/google-chrome' if Path('/usr/bin/google-chrome').exists() else None

# ---------------------------------------------------------------- 假雲端：規則和 supabase/ 裡的一樣，只存在記憶體裡
class Fake:
    def __init__(s): s.users, s.access, s.refresh, s.saves, s.rev, s.lock = {}, {}, {}, {}, 1000, threading.Lock()
    def session(s, mail, sid=None):
        a, r, sid = 'a' + secrets.token_hex(8), 'r' + secrets.token_hex(8), sid or secrets.token_hex(4); u = s.users[mail]; s.access[a] = (mail, sid); s.refresh[r] = (mail, sid); return dict(access_token=a, refresh_token=r, expires_in=3600, user=dict(id=u['id'], email=mail))
    def handle(s, method, path, body, token):
        with s.lock:
            who = s.access.get(token)
            if path.startswith('/functions/v1/account'):
                if body['do'] == 'join':
                    m = body['email'].lower()
                    if m in s.users: return 409, dict(code='taken')
                    s.users[m] = dict(id=secrets.token_hex(8), pw=body['password']); return 200, dict(code='ok')
                if body['do'] == 'check': return 200, dict(code='ok')
                if body['do'] == 'leave':
                    if not who or who[0] not in s.users: return 401, dict(code='login')
                    s.saves.pop(s.users.pop(who[0])['id'], None); s.refresh = {k: v for k, v in s.refresh.items() if v[0] != who[0]}; return 200, dict(code='ok')
            if 'grant_type=password' in path:
                u = s.users.get(body['email'].lower()); return (200, s.session(body['email'].lower())) if u and u['pw'] == body['password'] else (400, dict(code=400, error_code='invalid_credentials', msg=''))
            if 'grant_type=refresh_token' in path:
                x = s.refresh.pop(body['refresh_token'], None); return (200, s.session(*x)) if x else (400, dict(code=400, error_code='refresh_token_not_found', msg=''))
            if not who: return 401, dict(code='PGRST301', message='')
            if path.startswith('/auth/v1/logout'): s.refresh = {k: v for k, v in s.refresh.items() if v != who}; return 204, None
            if method == 'PUT':
                if s.users[who[0]]['pw'] == body['password']: return 422, dict(code=422, error_code='same_password', msg='')
                s.users[who[0]]['pw'] = body['password']; s.refresh = {k: v for k, v in s.refresh.items() if v[0] != who[0] or v[1] == who[1]}; return 200, dict(id=s.users[who[0]]['id'])
            if who[0] not in s.users: return (409, dict(code='23503', message='')) if body['send'] else (200, dict(ok=True, rev=0))
            box = s.saves.setdefault(s.users[who[0]]['id'], {}); have = body['have']; newer = {p: box[p] if p in box else None for p in {*box, *have} if p not in box or have.get(p) != box[p][0]}
            if newer: return 200, dict(ok=False, newer=newer)
            s.rev += 1
            for x in body['send']:
                if x['b'] is None: box.pop(x['p'], None)
                else: assert re.fullmatch(r'quiz|cards|run|d\.[a-z0-9]{1,16}', x['p']) and x['b'][:3] in ('C0.', 'C1.'); box[x['p']] = [s.rev, x['b']]
            return 200, dict(ok=True, rev=s.rev)

class Site(http.server.SimpleHTTPRequestHandler):
    """網站，把雲端的網址換成測試用的；/cloud/ 底下是假雲端"""
    def log_message(s, *a): pass
    def send(s, code, data, kind): s.send_response(code); s.send_header('Content-Type', kind); s.send_header('Content-Length', str(len(data))); s.end_headers(); s.wfile.write(data)
    def do_GET(s):
        if s.path.split('?')[0] in ('/', '/index.html'): return s.send(200, re.sub(r'data-cloud="[^"]*" data-pub="[^"]*"', s.server.link, (ROOT / 'index.html').read_text('utf8')).encode(), 'text/html; charset=utf-8')
        super().do_GET()
    def cloud(s):
        b = s.rfile.read(int(s.headers.get('Content-Length') or 0)); code, out = s.server.fake.handle(s.command, s.path[6:], json.loads(b) if b else {}, (s.headers.get('Authorization') or '')[7:]); s.send(code, b'' if out is None else json.dumps(out).encode(), 'application/json')
    do_POST = do_PUT = cloud

async def check(b, home, cloud, bad):
    n_ok = [0]; errs = []
    def ok(name, cond, more=''):
        n_ok[0] += 1
        if not cond: bad.append(f'登入：{name} {more}')
    mail, pw = f'test{secrets.token_hex(4)}@example.com', secrets.token_urlsafe(9)
    async def device(name, w=390, h=844, **o):      # 主控台的錯誤都要記下來，故意斷線造成的那幾種不算
        c = await b.new_context(viewport=dict(width=w, height=h), service_workers='block', **o); pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(f'{name}：{e}') if 'access control checks' not in str(e) else None); pg.on('console', lambda m: errs.append(f'{name}：{m.text}') if m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_' not in m.text and 'access control checks' not in m.text else None); await pg.goto(home); await pg.wait_for_timeout(350); return pg
    go = lambda pg, i: pg.evaluate(f"document.querySelector('[data-go=\"{i}\"]').click()"); state = lambda pg: pg.evaluate("[CLOUD.on, CLOUD.state]")
    async def sync(*ps):
        for pg in ps: await pg.evaluate('CLOUD.sync(true)'); ok('同步', await state(pg) == [True, ''], await state(pg))
    data = lambda pg: pg.evaluate("""async () => { const sort = v => Array.isArray(v) || !v || typeof v !== 'object' ? v : Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])), m = JSON.parse(localStorage.getItem('cloze-p')), q = JSON.parse(localStorage.getItem('cloze') || '{}'); return JSON.stringify(sort({ c: m.c, d: m.d, g: m.g, n: m.n, s: m.s, f: m.f, t: m.t, gone: m.gone, q: q.q || {}, k: q.c || {}, run: JSON.parse(localStorage.getItem('cloze-r')), decks: Object.fromEntries((await STORE.all()).map(D => [D.id, D])) })) }""")
    async def same(name, *ps): x = [await data(p) for p in ps]; ok(name + '，每台都一樣', len(set(x)) == 1, [len(y) for y in x])
    async def login(pg, m=mail, p=pw, new=False, wait=True):
        await go(pg, 'U'); await pg.click(f'[data-me={"new" if new else "in"}]'); await pg.fill('#me-mail', m); await pg.fill('#me-pass', p); await pg.click('.me-go')
        if wait: await pg.wait_for_selector('.me-in:not([hidden])', timeout=20000); await pg.wait_for_timeout(120)
    async def study(pg, n, g=3):
        await go(pg, 'P'); await pg.click('.cd-go'); await pg.wait_for_selector('.ses')
        for i in range(n): await pg.click('.ses-go'); await pg.click(f'.ses .g{g}')
        await pg.click('.ses-x'); await pg.wait_for_timeout(330)
    async def bring(pg, name, text):
        await go(pg, 'P'); await pg.click('[data-im]'); await pg.fill('#im-t', text); await pg.wait_for_timeout(420)
        if await pg.locator('.im-to select').is_visible(): await pg.select_option('.im-to select', '')
        await pg.fill('.im-n input', name); await pg.click('.im-go'); await pg.wait_for_selector('.im-end'); await pg.click('.im-back'); await pg.wait_for_timeout(330); return await pg.evaluate("n => CARDS.own.find(D => D.name === n)?.id", name)
    async def answer(pg, s, nth, right):
        await go(pg, s); q = pg.locator(f'#s{s} article.q').nth(nth); a = await q.get_attribute('data-a'); k = a[0] if right else next(x for x in 'ABCD' if x not in a); await q.locator(f'li[data-k="{k}"] button.op').click(); return await q.get_attribute('data-u')
    def slow(sec, cut=False):
        async def wait(r):
            try: await asyncio.sleep(sec); await (r.abort() if cut else r.continue_())
            except Exception: pass      # 那一頁已經關掉或重新整理了
        return wait
    names = lambda pg: pg.evaluate('CARDS.own.map(D => D.name)'); cards = lambda pg: pg.evaluate('Object.keys(CARDS.mem.c).length'); offline = lambda pg, v: pg.context.set_offline(v)

    # ---- 表單
    a = await device('手機'); ok('沒登入時，導覽列寫著登入', await a.inner_text('.to-u') == '登入'); await study(a, 3); ok('沒登入也能背', await cards(a) == 3); await go(a, 'U'); ok('第一次看到的是登入', await a.inner_text('#sU h1') == '登入' and await a.get_attribute('#me-pass', 'autocomplete') == 'current-password')
    await a.click('.me-go'); ok('email 沒填', 'email' in await a.inner_text('.me-f .im-err')); await a.fill('#me-mail', 'abc'); await a.click('.me-go'); ok('email 格式不對', '格式' in await a.inner_text('.me-f .im-err')); await login(a, wait=False); await a.wait_for_function("document.querySelector('.me-f .im-err').textContent", timeout=15000); ok('沒註冊過就登入', '密碼不對' in await a.inner_text('.me-f .im-err') and not (await state(a))[0], await a.inner_text('.me-f .im-err'))
    await a.click('[data-me=new]'); ok('換到註冊', await a.inner_text('#sU h1') == '註冊' and await a.inner_text('.me-go') == '註冊' and await a.get_attribute('#me-pass', 'autocomplete') == 'new-password'); await a.fill('#me-pass', '1234567'); await a.click('.me-go'); ok('密碼太短', '8 個字' in await a.inner_text('.me-f .im-err'))
    for x, y in (('lin@gmial.com', 'lin@gmail.com'), ('lin@gmail.con', 'lin@gmail.com'), ('ｌｉｎ@hotmial.com', 'lin@hotmail.com'), ('lin@gmail.com', ''), ('lin@yahoo.com.tw', ''), ('lin@school.edu.tw', '')): await a.fill('#me-mail', x); await a.evaluate("document.querySelector('#me-mail').dispatchEvent(new Event('change'))"); t = await a.evaluate("(b => b.hidden ? '' : b.dataset.x)(document.querySelector('.me-near'))"); ok(f'打錯網域 {x}', t == y, t)
    await a.fill('#me-mail', 'lin@gmial.com'); await a.evaluate("document.querySelector('#me-mail').dispatchEvent(new Event('change'))"); await a.click('.me-near'); ok('按一下就改好', await a.input_value('#me-mail') == 'lin@gmail.com' and await a.locator('.me-near').is_hidden())
    await a.fill('#me-pass', 'abcdefgh'); await a.click('[data-me=see]'); ok('看得到密碼', await a.get_attribute('#me-pass', 'type') == 'text' and await a.inner_text('[data-me=see]') == '隱藏'); await a.click('[data-me=see]'); await a.click('[data-me=in]'); await a.click('[data-me=forgot]'); ok('忘記密碼有說怎麼辦', '不會寄信' in await a.inner_text('.me-lost')); await a.click('[data-me=forgot]')
    y = await device('沒有網路的'); await y.route(cloud + '/**', lambda r: r.abort()); await go(y, 'U'); await y.wait_for_selector('.me-why:not(:empty)', timeout=5000); ok('雲端連不上，登入頁先說', '連不上雲端' in await y.inner_text('.me-why')); await y.fill('#me-mail', mail); await y.fill('#me-pass', pw); await y.click('.me-go'); await y.wait_for_function("document.querySelector('.me-f .im-err').textContent", timeout=5000); ok('按登入也說連不上', '連不上' in await y.inner_text('.me-f .im-err') and not await y.locator('.me-go').is_disabled()); await y.context.close()
    # ---- 註冊，第二台登入
    await login(a, new=True); ok('註冊之後直接登入，也存上去了', await state(a) == [True, ''] and '都存到雲端' in await a.inner_text('.me-news') and mail in await a.inner_text('.me-box'), await a.inner_text('.me-in')); ok('導覽列換成帳號', (await a.get_attribute('.to-u', 'aria-label')).startswith('帳號') and await a.evaluate("document.querySelector('.cd-home').hidden"))
    k = await device('電腦', 1280, 860); await login(k); ok('第二台拿到進度', await cards(k) == 3 and '合在一起' in await k.inner_text('.me-news'), await cards(k)); await same('登入第二台', a, k); ok('密碼沒有留在格子裡', await k.input_value('#me-pass') == '')
    x = await device('路人'); await login(x, new=True, wait=False); await x.wait_for_function("document.querySelector('.me-f .im-err').textContent", timeout=15000); ok('email 註冊過了：換到登入那一邊', '註冊過了' in await x.inner_text('.me-f .im-err') and await x.inner_text('#sU h1') == '登入'); await x.context.close()
    # ---- 登入前後各自的段落；登入不會動到別的地方
    await go(a, '7'); await a.wait_for_timeout(200); await go(a, 'P'); await a.evaluate("dispatchEvent(new Event('cloud'))"); ok('登入之後，提醒登入的收起來', await a.locator('.cd-home').is_hidden() and await a.locator('#sP [data-login="1"]').first.is_visible()); await go(a, '7'); ok('第 7 節的互動題還在', await a.locator('#s7 .cz-b select').first.is_visible()); await go(a, 'P'); await a.click('[data-im]'); await a.set_input_files('.im-f input', dict(name='x.txt', mimeType='text/plain', buffer='tea 茶'.encode())); await a.wait_for_selector('.im-files .im-x'); await a.evaluate("dispatchEvent(new Event('cloud'))"); ok('選好的檔案還拿得掉', await a.locator('.im-files .im-x').is_visible()); await a.click('.im-files .im-x'); await a.click('.ses-x'); await a.wait_for_timeout(330)
    # ---- 兩台輪流用
    u = await answer(a, 1, 0, False); await study(a, 4); d1 = await bring(a, '水果', 'apple 蘋果\nbanana 香蕉\ncherry 櫻桃\ngrape 葡萄'); await sync(a, k); await same('手機背過、答過、匯入過', a, k); await go(k, 'P'); ok('電腦的畫面也換了', '水果' in await k.inner_text('.dks') and await k.evaluate(f"document.querySelector('[data-u=\"{u}\"]').classList.contains('wrong')")); await go(k, 'W'); ok('錯題本也有', await k.locator('#wl .wl li').count() == 1)
    await k.click('#wl .wl button'); q = k.locator(f'article[data-u="{u}"]'); await q.locator(f'li[data-k="{await q.get_attribute("data-a")}"] .op').click(); await go(k, 'P'); await k.evaluate(f"CARDS.unfold('{d1}')"); await k.click(f'.dk[data-k="{d1}"] [data-do=name]'); await k.fill('#dk-name', '水果單字'); await k.click('[data-do=named]'); await k.wait_for_timeout(150); await k.click('.dk[data-k=ph] .dk-h'); await k.click('.dk[data-k=ph] [data-step="5"]'); await k.click('[data-set=f] [data-v=zh]'); await k.click('[data-set=w] [data-v=g]'); await sync(k, a); await same('電腦重做、改名、改設定', a, k); ok('手機的題目變成答對', await a.evaluate(f"document.querySelector('article[data-u=\"{u}\"]').classList.contains('right')")); ok('名稱和設定', await names(a) == ['水果單字'] and await a.evaluate("[CARDS.mem.n, CARDS.mem.f, CARDS.mem.w].join()") == '25,zh,g'); await a.wait_for_function('ROOTS.on', timeout=15000); ok('手機也改成照字根', await a.locator('[data-set=w] [data-v=g]').get_attribute('aria-pressed') == 'true')
    await k.click('[data-set=f] [data-v=en]'); await k.click('[data-set=w] [data-v=o]'); await sync(k, a)
    # ---- 兩台都離線，各背各的，再接上
    for pg in (a, k): await offline(pg, True)
    await study(a, 5); await study(k, 6); da = await bring(a, '手機匯入的', 'dog 狗\ncat 貓'); dk = await bring(k, '電腦匯入的', 'sun 太陽\nmoon 月亮'); await answer(a, 2, 0, True); await answer(k, 2, 1, False); await k.evaluate("IMPORT.browse(CARDS.own[0].id)"); await k.click('.br-add'); await k.fill('.br-f [name=w]', 'mango'); await k.fill('.br-f [name=m]', '芒果'); await k.click('.br-f [type=submit]'); await k.wait_for_timeout(200); await k.click('.ses-x'); await k.wait_for_timeout(330)
    await a.evaluate('CLOUD.sync(true)'); ok('沒有網路：說清楚，進度還在', (await state(a)) == [True, 'off']); await go(a, 'U'); ok('畫面上也寫了', '連不上雲端' in await a.inner_text('.me-say') and await a.evaluate("document.querySelector('.to-u').classList.contains('sick')")); seen = [await a.evaluate("CARDS.mem.d[SRS.dayOf(Date.now())][0]"), await k.evaluate("CARDS.mem.d[SRS.dayOf(Date.now())][0]")]
    for pg in (a, k): await offline(pg, False)
    await a.wait_for_function("!CLOUD.state", timeout=15000); ok('網路回來就自己補上', True); await sync(a, k, a); await same('離線各背各的', a, k); ok('兩邊匯入的都在', sorted(await names(a)) == sorted(['水果單字', '手機匯入的', '電腦匯入的']), await names(a)); ok('加的單字也在', await a.evaluate(f"CARDS.raw('{d1}').c.some(c => c[2] === 'mango')")); ok('作答都在', await a.evaluate("Object.keys(JSON.parse(localStorage.getItem('cloze')).q).length") == 3); ok('今天學的新字加在一起', await a.evaluate("CARDS.mem.d[SRS.dayOf(Date.now())][0]") > max(seen), seen)
    # ---- 刪掉牌組：另一台也會不見；復原也跟著回來；學測片語收起來
    await go(a, 'P'); await a.evaluate(f"CARDS.unfold('{da}')"); await a.click(f'.dk[data-k="{da}"] [data-do=drop]'); await a.click(f'.dk[data-k="{da}"] [data-do=dropped]'); await a.wait_for_timeout(150); await sync(a, k); ok('刪掉的牌組，另一台也沒有了', '手機匯入的' not in await names(k) and await k.evaluate("STORE.all().then(l => l.length)") == 2, await names(k)); await a.click('.dk-bin [data-do=undrop]'); await a.wait_for_timeout(150); await sync(a, k); ok('復原之後又回來了', '手機匯入的' in await names(k)); await same('刪掉又復原', a, k)
    await k.evaluate("CARDS.drop('ph')"); await k.wait_for_timeout(100); await sync(k, a); await go(a, 'P'); ok('收起來的學測片語也一樣', await a.locator('.dk[data-k=ph]').is_hidden() and await a.locator('.dk-re').is_visible()); await a.click('.dk-re'); await sync(a, k); ok('放回來也一樣', await k.evaluate('CARDS.phrases'))
    # ---- 一次背全部：換一台接著背
    await go(a, 'P'); await a.click('.cd-all'); await a.select_option('#al-s', 'ph/31'); await a.click('.sheet .ses-act .btn'); await a.wait_for_timeout(150)
    for i in range(5): await a.click('.ses-go'); await a.click('.ses .g3' if i else '.ses .g1')
    await a.click('.ses-x'); await a.wait_for_timeout(330); t = await a.inner_text('.cd-all'); await sync(a, k); await go(k, 'P'); ok('電腦接得到手機背到一半的', await k.inner_text('.cd-all') == t and '還有' in t, [t, await k.inner_text('.cd-all')]); await k.click('.cd-all'); await k.click('.al-last .btn'); await k.evaluate("(() => { while (document.querySelector('.ses-go')) { document.querySelector('.ses-go').click(); document.querySelector('.ses .g3').click() } })()"); await k.click('.ses-ok'); await k.wait_for_timeout(330); await sync(k, a); ok('電腦背完，手機就不再寫還有幾張', await a.inner_text('.cd-all') == '一次背全部', await a.inner_text('.cd-all')); await same('一次背全部', a, k)
    # ---- 自動同步：背完關掉就送；切回來就拿；剛打開就按開始背，會先等進度
    r0 = await k.evaluate('CLOUD.at'); await study(a, 2); await a.wait_for_function("!CLOUD.state && !CLOUD.dirty", timeout=15000); await k.reload(); await k.wait_for_function(f"CLOUD.at > {r0} && !CLOUD.state", timeout=15000); await same('背完自動送，打開自動拿', a, k)
    await study(a, 2); await a.wait_for_function("!CLOUD.state && !CLOUD.dirty", timeout=15000); await k.route(cloud + '/**', slow(1.2)); await k.goto(home + '#sP'); await k.reload(wait_until='load'); await k.wait_for_function("window.CARDS || typeof CARDS === 'object'"); await k.click('.cd-go'); ok('先等別台的進度', await k.get_attribute('.cd-go', 'aria-busy') == 'true' and await k.locator('.ses').count() == 0); await k.wait_for_selector('.ses', timeout=8000); ok('拿到了才開始', await cards(k) == await cards(a), [await cards(k), await cards(a)]); await k.click('.ses-x'); await k.wait_for_timeout(300); await k.unroute(cloud + '/**')
    await k.route(cloud + '/**', slow(9, True)); await k.reload(wait_until='load'); t0 = time.time(); await k.click('.cd-go'); await k.wait_for_selector('.ses', timeout=8000); ok('雲端太慢，最多等三秒就開始', 2 < time.time() - t0 < 4.5, time.time() - t0); await k.click('.ses-x'); await k.wait_for_timeout(330); t0 = time.time(); await k.click('.cd-go'); await k.wait_for_selector('.ses', timeout=3000); ok('等過一次就不再等', time.time() - t0 < 1); await k.click('.ses-x'); await k.unroute(cloud + '/**')
    await k.evaluate("(() => { const m = JSON.parse(localStorage.getItem('cloze-u')); m.at = 1000; localStorage.setItem('cloze-u', JSON.stringify(m)) })()"); await k.route(cloud + '/**', lambda r: r.abort()); await k.reload(wait_until='load'); await k.click('.cd-go'); await k.wait_for_selector('.ses', timeout=8000); ok('很久沒同步、雲端又連不上，一樣背得起來', True); await k.click('.ses-go'); await k.click('.ses .g3'); await k.click('.ses-x'); await k.unroute(cloud + '/**')
    await k.route(cloud + '/**', lambda r: r.fulfill(status=540, body='{"code":"project_paused"}', content_type='application/json', headers={'access-control-allow-origin': '*'})); await k.evaluate('CLOUD.sync(true)'); ok('雲端暫停了：說連不上，不會被登出', await state(k) == [True, 'off'], await state(k)); await k.unroute(cloud + '/**'); await k.reload(); await k.wait_for_timeout(300); await sync(k)
    # ---- 正在背、正在匯入的時候，別台的東西來了
    await go(k, 'P'); await k.click('.cd-go'); await k.wait_for_selector('.ses'); await study(a, 3); dz = await bring(a, '新來的', 'zebra 斑馬'); await sync(a); w = await k.inner_text('.ses .fc-w'); await k.evaluate('CLOUD.sync(true)'); ok('正在背的時候也合得進來', await state(k) == [True, ''] and '新來的' in await names(k) and await k.locator('.ses .ses-go').count() == 1); await k.click('.ses-go'); await k.click('.ses .g3'); await k.click('.ses-x'); await k.wait_for_timeout(330); await sync(k, a); await same('背到一半合進來', a, k)
    await k.click('[data-im]'); await k.fill('#im-t', 'kiwi 奇異果'); await study(a, 1); await sync(a); await k.evaluate('CLOUD.sync(true)'); ok('正在匯入：先等著，不動畫面', await state(k) == [True, 'wait'] and await k.input_value('#im-t') == 'kiwi 奇異果'); await k.click('.ses-x'); await k.wait_for_function("!CLOUD.state", timeout=12000); await same('關掉匯入之後自己補上', a, k)
    # ---- 通行證過期、被退回來、別的分頁
    await a.evaluate("(() => { const m = JSON.parse(localStorage.getItem('cloze-u')); m.x = 0; localStorage.setItem('cloze-u', JSON.stringify(m)) })()"); await study(a, 1); await sync(a, k); await same('通行證過期會自己換', a, k); await a.evaluate("(() => { const m = JSON.parse(localStorage.getItem('cloze-u')); m.a = m.a.slice(0, -8) + 'AAAAAAAA'; localStorage.setItem('cloze-u', JSON.stringify(m)) })()"); await a.evaluate('CLOUD.sync(true)'); ok('通行證被退回來也會換', await state(a) == [True, ''], await state(a))
    a2 = await a.context.new_page(); await a2.goto(home + '#sP'); await a2.wait_for_timeout(700); await study(a2, 2); u2 = await answer(a2, 3, 0, True); await study(a, 2); await answer(a, 3, 1, True); await sync(a, a2, k); await same('兩個分頁輪流用，不會互相蓋掉', a, k); ok('兩個分頁的作答都在', await k.evaluate(f"!!JSON.parse(localStorage.getItem('cloze')).q['{u2}']") and await k.evaluate("Object.keys(JSON.parse(localStorage.getItem('cloze')).q).length") == 5, await k.evaluate("Object.keys(JSON.parse(localStorage.getItem('cloze')).q).length")); await a2.close()
    # ---- 瀏覽器清掉了一部分：從雲端補回來，不會當成刪掉
    full = await data(k); wipe = "new Promise((ok, no) => { const r = indexedDB.open('cloze'); r.onsuccess = () => { const t = r.result.transaction('decks', 'readwrite'); t.objectStore('decks').clear(); t.oncomplete = () => { r.result.close(); ok() } } })"
    await a.evaluate(wipe); await a.reload(); await a.wait_for_timeout(300); await sync(a, k); ok('匯入的單字被清掉：補回來', await data(a) == full and await data(k) == full, [len(await data(a)), len(full)]); await a.evaluate("localStorage.removeItem('cloze-p')"); await a.reload(); await a.wait_for_timeout(300); await sync(a, k); ok('進度被清掉：補回來', await a.evaluate("JSON.stringify(Object.keys(CARDS.mem.c).sort())") == await k.evaluate("JSON.stringify(Object.keys(CARDS.mem.c).sort())") and len(await data(k)) >= len(full) - 40, [len(await data(k)), len(full)]); await a.evaluate("localStorage.removeItem('cloze')"); await a.reload(); await a.wait_for_timeout(300); await sync(a, k); await same('作答被清掉：補回來', a, k); ok('作答沒有少', await k.evaluate("Object.keys(JSON.parse(localStorage.getItem('cloze')).q).length") == 5)
    # ---- 備份檔：還原之後和雲端合在一起
    await study(a, 2); await sync(a); code = await a.evaluate('BACKUP.pack()'); inside = await a.evaluate("s => ZIP.open(s)", code); ok('備份裡沒有同步的記號和帳號', all(x not in inside for x in ('"u":"', '"z":', mail)) and '"c":{' in inside); await sync(k); await study(k, 3); await sync(k); await go(a, 'P'); await a.click('.cd-keep summary'); await a.click('[data-do=back]'); await a.fill('.cd-out textarea', code); await a.click('.cd-do button >> text=讀取'); await a.wait_for_timeout(200); await a.click('text=確定還原'); await a.wait_for_load_state('load'); await a.wait_for_timeout(600); await sync(a, k, a); await same('還原舊的備份，雲端新的進度不會不見', a, k)
    # ---- 改密碼、別台被登出、重新登入接著同步
    await go(a, 'U'); await a.click('[data-me=pass]'); await a.fill('#me-new', 'short'); await a.click('.me-p2 [type=submit]'); ok('新密碼太短', '8 個字' in await a.inner_text('.me-p2 .im-err')); await a.fill('#me-new', pw); await a.click('.me-p2 [type=submit]'); await a.wait_for_function("document.querySelector('.me-p2 .im-err')?.textContent.includes('一樣')", timeout=15000); pw2 = pw + 'N'; await a.fill('#me-new', pw2); await a.click('.me-p2 [type=submit]'); await a.wait_for_selector('.me-news:not(:empty)', timeout=15000); ok('改好了', '密碼改好了' in await a.inner_text('.me-news')); await sync(a)
    await study(k, 2); await k.evaluate("(() => { const m = JSON.parse(localStorage.getItem('cloze-u')); m.x = 0; localStorage.setItem('cloze-u', JSON.stringify(m)) })()"); await k.evaluate('CLOUD.sync(true)'); n = await cards(k); ok('別台要重新登入，進度還在', (await state(k))[0] is False and n > 0); await go(k, 'U'); ok('說清楚為什麼，email 也填好了', '重新登入' in await k.inner_text('.me-why') and await k.input_value('#me-mail') == mail, await k.inner_text('.me-why')); await login(k, p=pw, wait=False); await k.wait_for_function("document.querySelector('.me-f .im-err').textContent", timeout=15000); ok('舊密碼不能用', '密碼不對' in await k.inner_text('.me-f .im-err')); await login(k, p=pw2); await sync(a); await same('重新登入之後接著同步', a, k)
    # ---- 登出：留著或清掉；換人登入
    await go(k, 'U'); await k.click('[data-me=out]'); await k.click('[data-me=bye]'); await k.wait_for_timeout(200); ok('登出，進度留在這台', (await state(k))[0] is False and await cards(k) > 0 and await k.inner_text('#sU h1') == '登入' and await k.locator('.me-f').is_visible()); await study(k, 2); await login(k, p=pw2); await sync(a); await same('登出期間背的，登入之後補上', a, k)
    other = f'other{secrets.token_hex(3)}@example.com'; await go(k, 'U'); await k.click('[data-me=out]'); await k.click('[data-me=bye]'); await k.wait_for_timeout(200); mine = await data(a); await login(k, other, pw, new=True, wait=False); await k.wait_for_selector('.me-ask:not([hidden]) button', timeout=15000); t = await k.inner_text('.me-ask'); ok('這台是另一個帳號的進度：先問。註冊時第一個是帶過來', mail in t and '它的雲端還在' in t and await k.locator('.me-ask button').all_inner_texts() == ['帶過來', '不要，從頭開始'], t); await k.click('.me-ask button >> nth=1'); await k.wait_for_selector('.me-in:not([hidden])', timeout=15000); await k.wait_for_timeout(300); ok('換成自己的：從零開始', await cards(k) == 0 and await names(k) == []); await sync(a); ok('原來那個人的沒有變', await data(a) == mine); await bring(k, '別人的', 'tree 樹'); await sync(k)
    await go(k, 'U'); await k.click('[data-me=out]'); await k.click('[data-me=bye]'); await k.wait_for_timeout(200); await study(k, 1); await login(k, p=pw2, wait=False); await k.wait_for_selector('.me-ask:not([hidden]) button', timeout=15000); t = await k.inner_text('.me-ask'); ok('登入已經有的帳號：第一個是換掉，還沒存的會提醒', '還沒存到它的雲端' in t and await k.locator('.me-ask button').all_inner_texts() == ['換成這個帳號的', '兩邊合在一起'], t); await k.click('.me-ask button >> nth=0'); await k.wait_for_selector('.me-in:not([hidden])', timeout=15000); await k.wait_for_timeout(300); await sync(a); await same('換成自己的帳號，別人的不會混進來', a, k); ok('別人的單字沒有混進來', '別人的' not in await names(a))
    await go(k, 'U'); await k.click('[data-me=out]'); await k.click('[data-me=bye]'); await k.wait_for_timeout(200); await login(k, other, pw, wait=False); await k.wait_for_selector('.me-ask:not([hidden]) button', timeout=15000); ok('都存好了就說換掉也不會不見', '換掉也不會不見' in await k.inner_text('.me-ask'), await k.inner_text('.me-ask')); await k.click('.me-ask button >> nth=0'); await k.wait_for_selector('.me-in:not([hidden])', timeout=15000); await k.wait_for_timeout(300); ok('換回來，他的還在', await names(k) == ['別人的'])
    lost = f'new{secrets.token_hex(3)}@example.com'; z = await device('忘記密碼的'); await login(z, other, pw); n = await cards(z); await study(z, 2); await go(z, 'U'); await z.click('[data-me=out]'); await z.click('[data-me=bye]'); await z.wait_for_timeout(200); await login(z, lost, pw, new=True, wait=False); await z.wait_for_selector('.me-ask:not([hidden]) button', timeout=15000); await z.click('.me-ask button >> nth=0'); await z.wait_for_selector('.me-in:not([hidden])', timeout=15000); await z.wait_for_timeout(300); ok('忘記密碼，換 email 重新註冊：進度和單字都帶過來', await names(z) == ['別人的'] and await cards(z) == n + 2 and await state(z) == [True, ''], [await names(z), await cards(z), n]); await z.context.close()
    await go(k, 'U'); await k.click('[data-me=out]'); await k.click('[data-me=bye-clear]'); await k.wait_for_function("!CLOUD.on", timeout=15000); await k.wait_for_timeout(200); ok('登出並清掉：這台什麼都不留', await cards(k) == 0 and await names(k) == [] and await k.evaluate("[localStorage.getItem('cloze-u'), CLOUD.mail].join()") == ','); await login(k, other, pw); ok('再登入又回來了', await names(k) == ['別人的']); await go(k, 'U'); await k.click('[data-me=out]'); await k.click('[data-me=bye-clear]'); await k.wait_for_function("!CLOUD.on", timeout=15000)
    # ---- 登入功能出現以前存的進度：少了好幾個欄位，也要完整存上去
    v = await device('舊版的'); old = await v.evaluate("(() => { const u = [...document.querySelectorAll('.ph>li')].slice(0, 40).map(x => x.dataset.u), d = SRS.dayOf(Date.now()), c = {}; u.forEach((x, i) => { c[x] = i % 9 ? [2, d + i % 5, 3, 250, 0, 4, i % 6 ? 0 : 1] : [9, 0, 0, 250, 0, 0, 0] }); localStorage.setItem('cloze-p', JSON.stringify({ c, d: { [d]: [12, 5, 2] }, x: [0, 0], n: 35, s: 'past', f: 'en', a: '0', h: 1 })); localStorage.setItem('cloze', JSON.stringify({ q: { abc1234: { s: 'A', r: 0 } }, c: { ck1: 1 }, last: '9', theme: 'dark' })); return JSON.stringify(c) })()"); await v.reload(); await v.wait_for_timeout(300); m = f'old{secrets.token_hex(3)}@example.com'; await login(v, m, pw, new=True); t = await device('新的'); await login(t, m, pw); await same('舊版的進度，新裝置接得到', v, t); ok('一張都沒少，設定也在', json.loads(old) == await t.evaluate('CARDS.mem.c') and await t.evaluate("[CARDS.mem.n, CARDS.mem.s, CARDS.mem.d[SRS.dayOf(Date.now())].join('/'), JSON.parse(localStorage.getItem('cloze')).q.abc1234.r].join()") == '35,past,12/5/2,0', await t.evaluate("[CARDS.mem.n, CARDS.mem.s].join()")); ok('配色只管自己那台', await v.evaluate("document.documentElement.dataset.theme") == 'dark' and await t.evaluate("document.documentElement.dataset.theme || ''") == ''); await v.context.close(); await t.context.close()
    # ---- 第一次登入時，兩台各自匯入過同一份
    await bring(k, '水果單字', 'apple 蘋果\nbanana 香蕉\ncherry 櫻桃\ngrape 葡萄\nmango 芒果'); await k.click('.dk:not([data-k=ph]) [data-all]'); await k.click('.sheet .ses-act .btn'); await k.wait_for_timeout(150); await k.click('.ses-go'); await k.click('.ses .g3'); await k.click('.ses-x'); await k.wait_for_timeout(330); n = len(await names(a)); await login(k, p=pw2); await sync(a); ok('同一份單字不會變成兩組', len(await names(k)) == n and (await names(k)).count('水果單字') == 1, await names(k)); await same('同一份單字合成一組', a, k)
    # ---- 刪除帳號
    await go(k, 'U'); await k.click('[data-me=del]'); await k.click('[data-me=keep]'); ok('先不要', await k.locator('.me-act [data-me=del]').is_visible()); await k.click('[data-me=del]'); await k.click('[data-me=gone]'); await k.wait_for_function("!CLOUD.on", timeout=15000); await k.wait_for_timeout(200); ok('刪除帳號，這台的進度還在', await cards(k) > 0 and '刪掉了' in await k.inner_text('.me-why')); await study(a, 1); await a.evaluate('CLOUD.sync(true)'); ok('另一台也知道帳號沒了，進度還在', (await state(a))[0] is False and await cards(a) > 0, await state(a)); await login(a, p=pw2, new=True); ok('同一個 email 可以重新註冊，進度直接存上去', await state(a) == [True, '']); await login_twice(ok, device, login, sync, same, a, pw2)
    # ---- 窄螢幕
    for w in (320, 344, 360, 375, 390, 412, 430, 480, 600, 768, 1440):
        await a.set_viewport_size(dict(width=w, height=800))
        for i in ('0', 'U', 'P'):
            await go(a, i); await a.wait_for_timeout(60); z = await a.evaluate("(() => { document.querySelector('.to-p i').textContent = '188'; const r = document.querySelector('.bar-in'), R = r.getBoundingClientRect().right, k = [...r.children].filter(e => e.offsetWidth && !e.matches('.now-at')), L = k.map(e => e.getBoundingClientRect()); return [document.documentElement.scrollWidth - innerWidth, Math.round(L.at(-1).right - R), L.every((x, i) => !i || x.left >= L[i - 1].right - .5), Math.min(...k.map(e => e.offsetHeight))] })()"); ok(f'{w}px 第 {i} 頁的導覽列放得下', z[0] <= 0 and z[1] <= 0 and z[2], z)
    bad += [f'登入：主控台 {e}' for e in errs]; print(f'登入和同步檢查了 {n_ok[0]} 項'); await a.context.close(); await k.context.close()

async def login_twice(ok, device, login, sync, same, a, pw2):
    """第三台：什麼都沒有的新裝置"""
    t = await device('平板', 820, 1180); m = await a.evaluate('CLOUD.mail'); await login(t, m, pw2); await sync(a); await same('重新註冊的帳號，新裝置登入', a, t); await t.context.close()

async def run(cloud=None, key='test', webkit=False, browser=None):
    bad = []; srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Site, directory=str(ROOT))); home = f'http://127.0.0.1:{srv.server_port}/'; srv.fake = Fake(); cloud = cloud or home + 'cloud'; srv.link = f'data-cloud="{cloud}" data-pub="{key}"'; threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        if browser: await check(browser, home, cloud, bad)
        else:
            async with async_playwright() as p: b = await (p.webkit.launch() if webkit else p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])); await check(b, home, cloud, bad); await b.close()
    except Exception as e: bad.append('登入：測到一半停了：' + ' '.join(str(e).split())[:400]); bad += [f'　停在第 {x.lineno} 行第 {x.colno} 字：' + x._line[x.colno:x.colno + 160] if hasattr(x, '_line') and x._line else f'　停在第 {x.lineno} 行第 {x.colno} 字' for x in traceback.extract_tb(e.__traceback__) if x.filename == __file__]
    finally: srv.shutdown()
    return bad

if __name__ == '__main__':
    arg = [a for a in sys.argv[1:] if a != 'webkit']; bad = asyncio.run(run(*arg[:2], webkit='webkit' in sys.argv)); print('\n'.join(bad) or '全部通過'); sys.exit(1 if bad else 0)
