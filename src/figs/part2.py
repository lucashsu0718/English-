"""第二篇的圖：一律是排好的字和格子，不畫插畫。.fx 是共用的「看到 → 接什麼 → 例子」一列。"""
from . import add

def rows(items, cls=''):
    """items：(看到, 接什麼, 例子)。接什麼可以含詞性標籤"""
    return f'<div class="fx {cls}">' + ''.join(f'<div class="fx-r"><p class="fx-a">{a}</p><p class="fx-b">{b}</p><p class="fx-c en">{c}</p></div>' for a, b, c in items) + '</div>'

add('lanes', rows([
    ('<b>make</b>・<b>have</b>・<b>let</b>＋人', '<span class="pos v">原形</span>', 'make him <mark>cry</mark>'),
    ('<b>get</b>＋人（ask、tell、allow 也是）', '<span class="pos v">to V</span>', 'get him <mark>to help</mark>'),
    ('<b>help</b>＋人', '<span class="pos v">（to）V</span>', 'help me <mark>(to) carry</mark> it'),
    ('<b>have</b>・<b>get</b>＋物', '<span class="pos p">p.p.</span>', 'have my hair <mark>cut</mark>'),
    ('被動 <b>be made</b>', '<span class="pos v">to V</span>', 'He was made <mark>to wait</mark>.'),
]), '使役動詞的五條路：受詞是人，看是哪一個字；受詞是被做的東西，一律 p.p.')

add('view', '<div class="fv">'
    '<div class="fv-r"><p class="fv-k"><span class="pos v">原形</span>看到整件事</p><p class="fv-bar"><i class="all"></i></p><p class="fv-e en">I saw him <mark>cross</mark> the street.</p></div>'
    '<div class="fv-r"><p class="fv-k"><span class="pos p">V-ing</span>看到正在進行的一刻</p><p class="fv-bar"><i class="dot"></i></p><p class="fv-e en">I saw him <mark>crossing</mark> the street.</p></div>'
    '<div class="fv-r"><p class="fv-k"><span class="pos p">p.p.</span>受詞是被做的</p><p class="fv-pp"><span>有人</span><i></i><span class="en">my name</span></p><p class="fv-e en">I heard my name <mark>called</mark>.</p></div>'
    '</div>', '橫線是動作從開始到結束。原形看到整段，V-ing 只看到中間一點，p.p. 是受詞被別人做')

add('with', '<p class="fw-top en">with ＋ <b>受詞</b> ＋ <span class="blank e"></span></p>' + rows([
    ('受詞自己在做', '<span class="pos p">V-ing</span>', 'with tears <mark>running</mark> down her face'),
    ('受詞被做', '<span class="pos p">p.p.</span>', 'with his eyes <mark>closed</mark>'),
    ('受詞是什麼狀態', '<span class="pos adj">形容詞</span>', 'with her mouth <mark>full</mark>'),
    ('開著、關著、在不在', '<span class="pos adv">副詞</span>', 'with the lights <mark>on</mark>'),
    ('在哪裡、帶著什麼', '<span class="pos ph">介系詞片語</span>', 'with a pen <mark>in his hand</mark>'),
    ('還沒做、等著要做', '<span class="pos v">to V</span>', 'with a lot of work <mark>to do</mark>'),
]), 'with 後面那一格：先問受詞跟後面的動作是什麼關係')

add('time', '<div class="ft">'
    '<p class="ft-line" aria-hidden="true"><span>過去</span><b>現在</b><span>未來</span></p>'
    '<div class="ft-r"><p class="ft-l"><span class="pos p">V-ing</span>已經做過</p><p class="ft-rr"><span class="pos v">to V</span>還沒做、要去做</p></div>'
    '<div class="ft-x"><p class="en">I remember <mark>locking</mark> the door.</p><p class="en">Remember <mark>to lock</mark> the door.</p></div>'
    '<div class="ft-x"><p class="en">I regret <mark>telling</mark> him.</p><p class="en">I regret <mark>to tell</mark> you…</p></div>'
    '<div class="ft-x"><p class="en">She stopped <mark>buying</mark> bread.</p><p class="en">She stopped <mark>to buy</mark> bread.</p></div>'
    '</div>', 'remember、regret、stop 的兩種意思：V-ing 指向做過的事，to V 指向還沒做的事')

add('to', rows([
    ('look forward to ＿ → 放 <i class="en">the trip</i> 進去：通', '介系詞 → <span class="pos p">V-ing</span>', 'look forward to <mark>seeing</mark> you'),
    ('want to ＿ → 放 <i class="en">the trip</i> 進去：不通', '不定詞 → <span class="pos v">原形</span>', 'want to <mark>see</mark> you'),
]), '判斷 to 是哪一種：把名詞放進空格試試看')

add('part', '<div class="fp">'
    '<p class="fp-s en"><s>When</s> <s>he</s> <b>saw</b> the police, <u>he</u> ran away.</p>'
    '<ol class="fp-st"><li>去掉連接詞 When</li><li>去掉和後面相同的主詞 he</li><li>saw 是他主動看 → Seeing</li></ol>'
    '<p class="fp-s en"><mark>Seeing</mark> the police, <u>he</u> ran away.</p>'
    '</div>', '分詞構句的三個步驟：分詞的主詞，就是逗號後面那個主詞')

add('shift', '<div class="fs">'
    '<div class="fs-r fs-h"><p></p><p>if 子句</p><p>主要子句</p></div>'
    '<div class="fs-r"><p><b>和現在相反</b><span class="en">I am not you.</span></p><p><mark>過去式</mark><span class="en">If I were you,</span></p><p><mark>would＋原形</mark><span class="en">I would go.</span></p></div>'
    '<div class="fs-r"><p><b>和過去相反</b><span class="en">I didn’t know.</span></p><p><mark>had p.p.</mark><span class="en">If I had known,</span></p><p><mark>would have p.p.</mark><span class="en">I would have gone.</span></p></div>'
    '</div>', '假設語氣：和事實相反時，動詞往過去推一格')

add('inv', '<div class="fi">'
    '<p class="fi-s en"><span>I</span> <span class="aux">have</span> <span class="neg">never</span> <span>seen</span> it.</p>'
    '<p class="fi-m">never 搬到句首，助動詞 have 跟著搬到主詞前面</p>'
    '<p class="fi-s en"><span class="neg">Never</span> <span class="aux">have</span> <span>I</span> <span>seen</span> it.</p>'
    '<p class="fi-s en"><span class="neg">Little</span> <span class="aux">did</span> <span>he</span> <span>know</span> the truth.</p>'
    '<p class="fi-m">原句沒有助動詞時，補 do、does、did，後面的動詞還原</p>'
    '</div>', '倒裝：否定的字放句首，後面的語序就像問句')

add('agree', '<div class="fg">'
    '<p class="en"><b class="s">The teacher</b><span class="x">, along with her students,</span> <b class="v">is</b> going to the museum.</p>'
    '<p class="en"><b class="s">The quality</b><span class="x"> of these products</span> <b class="v">is</b> good.</p>'
    '<p class="en"><span class="x">Neither my parents nor</span> <b class="s">my brother</b> <b class="v">is</b> at home.</p>'
    '</div>', '底線是真正的主詞，淡色的是插進來的片語，動詞只看底線那個')
