"""Cloze 的設定：網址、單元、內容檔、考試日期以外的文字。版面在 layout.py 和 ui/，內容在 content/。"""
NAME = '空格會說話'
TITLE = f'Cloze｜{NAME}'
URL = 'https://lucashsu0718.github.io/English-/'   # 分享預覽圖需要完整網址。換網址時只改這裡
KEY = 'cloze'                                       # 作答紀錄與配色在 localStorage 的鑰匙。上線後不要改，改了紀錄就找不到
# 登入和同步用的雲端（Supabase 專案的網址和公開金鑰，公開金鑰本來就是給網頁用的）。設成 None 就沒有登入，其他功能照常
CLOUD = ('https://pcqbewxwcblvwgacuuvr.supabase.co', 'sb_publishable_2GtriXjSgiNpXhgtQn9A8A_pMQAiulE')
FILES = ['1', '2a', '2b', '2c', '3a', '3b', '3c', 'appendix']      # src/content/ 裡的檔案，依序
# 單元：代號 →（名稱，這個單元回答的問題）。畫面上的篇名由 PART 決定
UNITS = {
    '1': ('看空格判斷詞性', '這一格要名詞、動詞、形容詞還是副詞？'),
    '2a': ('受詞與補語那一格', 'make him、see him、with his eyes、look 後面接什麼？'),
    '2b': ('動詞、形容詞後面那一格', 'to V、V-ing 還是原形？'),
    '2c': ('子句與特殊句型', '分詞構句、假設、倒裝、比較時動詞怎麼變？'),
    '3a': ('動詞片語', '同一個動詞，配上 up、out、off 就變成另一個意思'),
    '3b': ('固定搭配', '這個動詞、形容詞後面，要跟哪個介系詞？'),
    '3c': ('介系詞片語與慣用語', 'in、on、at、by 開頭的片語，和轉折、慣用語'),
    '附錄': ('考前與查閱', '考前翻這裡')}
PART = {'1': '第一篇', '2a': '第二篇', '2b': '第二篇', '2c': '第二篇', '3a': '第三篇', '3b': '第三篇', '3c': '第三篇', '附錄': '附錄'}
FIND = 'with'                                       # 搜尋框裡的例子

def desc(n, total, ph): return f'學測英文綜合測驗與文意選填：看空格判斷詞性、句型後面接什麼，加上 {ph} 個片語，用間隔複習每天背，也能匯入自己的單字；登入之後，每台裝置的進度都一樣。{n} 節、{total} 題，每個選項都有詳解。'
