"""Cloze 的設定：網址、單元、內容檔、考試日期以外的文字。版面在 layout.py 和 ui/，內容在 content/。"""
NAME = '空格會說話'
TITLE = f'Cloze｜{NAME}'
URL = 'https://lucashsu0718.github.io/English-/'   # 分享預覽圖需要完整網址。換網址時只改這裡
KEY = 'cloze'                                       # 作答紀錄與配色在 localStorage 的鑰匙。上線後不要改，改了紀錄就找不到
FILES = ['1', '2a', '2b', '2c', 'appendix']         # src/content/ 裡的檔案，依序
# 單元：代號 →（名稱，這個單元回答的問題）。畫面上的篇名由 PART 決定
UNITS = {
    '1': ('看空格判斷詞性', '這一格要名詞、動詞、形容詞還是副詞？'),
    '2a': ('受詞與補語那一格', 'make him、see him、with his eyes、look 後面接什麼？'),
    '2b': ('動詞、形容詞後面那一格', 'to V、V-ing 還是原形？'),
    '2c': ('子句與特殊句型', '分詞構句、假設、倒裝、比較時動詞怎麼變？'),
    '附錄': ('考前與查閱', '考前翻這裡')}
PART = {'1': '第一篇', '2a': '第二篇', '2b': '第二篇', '2c': '第二篇', '附錄': '附錄'}
FIND = 'with'                                       # 搜尋框裡的例子

def desc(n, total): return f'學測英文綜合測驗與文意選填：看空格判斷詞性、句型後面接什麼。{n} 節觀念、{total} 題練習，每個選項都有詳解。'
