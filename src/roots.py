"""字根資料：把 src/roots/ 的表檢查一遍，接成 assets/cloze-roots.txt（網頁用到時才下載，由 src/ui/07-roots.js 讀）。
格式寫在 src/roots/README.md。單獨執行 python3 src/roots.py 只做檢查，順便列出還沒解釋的部分。"""
import re, sys
from pathlib import Path

SRC = Path(__file__).resolve().parent / 'roots'
WORD = re.compile(r"[A-Za-zé0-9]+(?:[-_+][A-Za-zé0-9]+)*")
plain = lambda s: re.sub(r'[\d-]', '', s).replace('_', '-').replace('+', ' ')      # in2-con-sist-ent → inconsistent
cut = lambda s: re.split(r'[-_+]', s.lower())

def rows(name, n):
    """一行一筆，用 | 分欄；# 開頭的是註解"""
    for i, l in enumerate((SRC / name).read_text('utf8').split('\n'), 1):
        if not l.strip() or l.startswith('#'): continue
        p = [x.strip() for x in l.split('|')]; assert len(p) <= n and all(p[:2]), (f'src/roots/{name} 第 {i} 行的格式不對', l)
        yield p + [''] * (n - len(p))

def load():
    pre, suf, com = {}, {}, {}
    for p in rows('prefix.txt', 4):
        head, _, more = p[0].partition(':')
        for v in [head, *more.split()]: k = v.lstrip('~'); assert k not in pre, ('字首重複', k); pre[k] = head
    for name, t in (('suffix.txt', suf), ('combine.txt', com)):
        for p in rows(name, 3):
            for k in p[0].split(): assert k not in t, (name, '重複', k); t[k] = p
    fams = []
    for f in sorted(SRC.glob('[0-9]*.txt')):
        for i, l in enumerate(f.read_text('utf8').split('\n'), 1):
            at = f'src/roots/{f.name} 第 {i} 行'
            if not l.strip() or l.startswith('#'): continue
            if l[0] in '=*':      # = 字根；* 只是開頭或結尾的聲音一樣，幫助記憶用
                p = [x.strip() for x in l[1:].split('|')]; assert len(p) == 4 and all(p[:3]), (at, '要有四欄：拼法|意思|來源|說明', l)
                fams.append(dict(kind=l[0], v=p[0].split(), head=p, words=[], at=at)); continue
            for x in l.split(';'):
                if not x.strip(): continue
                w, _, g = x.strip().partition(' '); assert WORD.fullmatch(w) and g.strip(), (at, '要寫成「拆法 中文」', x); fams[-1]['words'].append((w, g.strip()))
    return pre, suf, com, fams

def check(pre, suf, com, fams):
    """每個拆法都要含有那一組的字根；同一個字在不同組裡，拆法和中文要一樣（拼法剛好相同的兩個字除外）"""
    seen = {}
    for F in fams:
        assert F['words'], (F['at'], '沒有字'); assert len(set(F['v'])) == len(F['v']), (F['at'], '拼法重複'); mine = set(); used = set()
        for w, g in F['words']:
            p = plain(w).lower(); assert p not in mine, (F['at'], '同一組裡重複', p); mine.add(p); hit = [x for x in cut(w) if x in F['v']]; assert hit, (F['at'], '拆法裡沒有這個字根', w); used |= set(hit)
            if F['kind'] == '=': seen.setdefault(p, []).append((w, g, F))
        assert used == set(F['v']), (F['at'], '沒有用到的拼法', set(F['v']) - used)
    return seen

def unknown(pre, suf, com, seen):
    """拆出來、但是哪一張表都沒有解釋的部分（單獨的字母不算）"""
    out = {}
    for p, l in seen.items():
        roots = set().union(*(F['v'] for _, _, F in l))
        for x in cut(l[0][0]):
            if len(x) > 2 and not x.endswith('9') and not (x in roots or x in pre or x in suf or x in com): out.setdefault(x, []).append(p)
    return out

def build(to):
    pre, suf, com, fams = load(); seen = check(pre, suf, com, fams); out = []
    for t, name, n in (('字首', 'prefix.txt', 4), ('字尾', 'suffix.txt', 3), ('其他', 'combine.txt', 3)): out += ['#' + t] + ['|'.join(p).rstrip('|') for p in rows(name, n)]
    out.append('#字根')
    for F in fams: out += [F['kind'] + '|'.join([' '.join(F['v']), *F['head'][1:]]).rstrip('|'), ';'.join(f'{w} {g}' for w, g in F['words'])]
    to.write_text('\n'.join(out) + '\n', 'utf8'); return sum(F['kind'] == '=' for F in fams), len(seen)

if __name__ == '__main__':
    T = load(); seen = check(*T); print(f'{len(T[3])} 組，{len(seen)} 個字'); u = unknown(*T[:3], seen)
    print('沒有解釋的部分：', '、'.join(f'{k}（{" ".join(v[:4])}）' for k, v in sorted(u.items(), key=lambda x: -len(x[1]))) or '沒有')
