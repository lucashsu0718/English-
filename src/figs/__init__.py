"""圖：每張圖是一段 HTML，字、格子和箭頭用 CSS 排版，不畫插畫。依名字登記在 F，內容檔用 [fig 名字] 叫出來。"""
F = {}

def add(name, html, cap):
    assert name not in F, ('圖的名字重複', name)
    F[name] = (html, cap)

def render(name): return F[name]

def raw(name): raise SystemExit(('沒有這塊 HTML', name))

from . import part1, part2      # noqa: E402  載入時登記
