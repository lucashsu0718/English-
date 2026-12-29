/* 讀單字的測試：node tests/read.mjs。各種貼法、檔案格式，讀出來的卡片對不對 */
import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
const READ = new Function(readFileSync(new URL('../src/ui/06-read.js', import.meta.url), 'utf8') + ';return READ')();
let n = 0, fail = 0;
const go = (t, name) => { const S = READ.text(t, name); return { ...READ.build(S, READ.guess(S)), S, map: READ.guess(S) } };
const ok = (name, f) => { n++; try { f() } catch (e) { fail++; console.log('✗', name, '\n   ', String(e.message).split('\n').slice(0, 24).join('\n    ')) } };
/* 只比對寫出來的欄位 */
const is = (name, t, want, bad) => ok(name, () => { const r = go(t); assert.deepEqual(r.cards.map((c, i) => Object.fromEntries(Object.keys(want[i] || { w: 1, m: 1 }).map(k => [k, c[k]]))), want); if (bad) assert.deepEqual(r.bad, bad) });

/* ---------- 直接貼上 ---------- */
const A = [{ w: 'abandon', m: '拋棄；放棄' }, { w: 'get rid of', m: '擺脫' }, { w: 'ability', m: '能力' }];
is('空格', 'abandon 拋棄；放棄\nget rid of 擺脫\nability 能力', A);
is('Tab（Quizlet、Excel 複製）', 'abandon\t拋棄；放棄\nget rid of\t擺脫\nability\t能力', A);
is('逗號', 'abandon,拋棄；放棄\nget rid of,擺脫\nability,能力', A);
is('全形逗號', 'abandon，拋棄；放棄\nget rid of，擺脫\nability，能力', A);
is('冒號', 'abandon: 拋棄；放棄\nget rid of: 擺脫\nability: 能力', A);
is('全形冒號', 'abandon：拋棄；放棄\nget rid of：擺脫\nability：能力', A);
is('等號', 'abandon = 拋棄；放棄\nget rid of = 擺脫\nability=能力', A);
is('破折號', 'abandon - 拋棄；放棄\nget rid of - 擺脫\nability - 能力', A);
is('直線', 'abandon | 拋棄；放棄\nget rid of | 擺脫\nability | 能力', A);
is('有編號', '1. abandon 拋棄；放棄\n2. get rid of 擺脫\n3. ability 能力', A);
is('有編號（只有數字）', '1 abandon 拋棄；放棄\n2 get rid of 擺脫\n3 ability 能力', A);
is('有編號（括號、頓號）', '(1) abandon 拋棄；放棄\n2、get rid of 擺脫\n(3)ability 能力', A);
is('有項目符號', '• abandon 拋棄；放棄\n• get rid of 擺脫\n• ability 能力', A);
is('中文在前面', '拋棄；放棄 abandon\n擺脫 get rid of\n能力 ability', A);
is('中文在前面（Tab）', '拋棄；放棄\tabandon\n擺脫\tget rid of\n能力\tability', A);
is('英文一行、中文一行', 'abandon\n拋棄；放棄\nget rid of\n擺脫\nability\n能力', A);
is('中間有空行', 'abandon 拋棄；放棄\n\nget rid of 擺脫\n\n\nability 能力\n', A);
is('Windows 換行、前後空白', '  abandon\t拋棄；放棄 \r\nget rid of\t 擺脫\r\nability\t能力\r\n', A);
is('只有一個', 'abandon 拋棄', [{ w: 'abandon', m: '拋棄' }]);
is('意思裡有逗號', 'abandon 拋棄, 放棄\nability 能力, 才能\nable 能夠的', [{ w: 'abandon', m: '拋棄, 放棄' }, { w: 'ability', m: '能力, 才能' }, { w: 'able', m: '能夠的' }]);
is('詞性', 'abandon v. 拋棄\nability n. 能力\nhail n./v. 冰雹；招呼\nable (adj.) 能夠的', [{ w: 'abandon', m: 'v. 拋棄' }, { w: 'ability', m: 'n. 能力' }, { w: 'hail', m: 'n./v. 冰雹；招呼' }, { w: 'able', m: '(adj.) 能夠的' }]);
is('音標加詞性', 'abandon [əˋbændən] v. 拋棄\nability /əˈbɪləti/ n. 能力', [{ w: 'abandon', p: '[əˋbændən]', m: 'v. 拋棄' }, { w: 'ability', p: '/əˈbɪləti/', m: 'n. 能力' }]);
is('片語裡有 a、to、of', 'a piece of cake 很簡單的事\nbe responsible for … 對…負責\nas a matter of fact 事實上\nin terms of 就…而言\nout-of-date 過時的', [{ w: 'a piece of cake', m: '很簡單的事' }, { w: 'be responsible for …', m: '對…負責' }, { w: 'as a matter of fact', m: '事實上' }, { w: 'in terms of', m: '就…而言' }, { w: 'out-of-date', m: '過時的' }]);
is('大小寫是兩個字', 'polish 擦亮\nPolish 波蘭的', [{ w: 'polish', m: '擦亮' }, { w: 'Polish', m: '波蘭的' }]);
is('三態寫在中文那邊', 'grind\tv. 磨碎（grind, ground, ground）\ndesert\tv. 拋棄 〔同〕abandon', [{ w: 'grind', m: 'v. 磨碎（grind, ground, ground）' }, { w: 'desert', m: 'v. 拋棄 〔同〕abandon' }]);
is('有幾行不完整', 'abandon 拋棄\nability\nable 能夠的', [{ w: 'abandon', m: '拋棄' }, { w: 'able', m: '能夠的' }], ['ability']);
is('英英解釋', 'abandon - to leave something behind\nability - the power to do something\nable - having the skill', [{ w: 'abandon', m: 'to leave something behind' }, { w: 'ability', m: 'the power to do something' }, { w: 'able', m: 'having the skill' }]);
is('空行隔開、好幾行', 'abandon\nv. 拋棄\nHe abandoned his car.\n他棄車而去。\n\nability\nn. 能力\nShe has the ability to win.\n她有能力贏。', [{ w: 'abandon', m: 'v. 拋棄', e: 'He ==abandoned== his car.', t: '他棄車而去。' }, { w: 'ability', m: 'n. 能力', e: 'She has the ==ability== to win.', t: '她有能力贏。' }]);

/* 實際上會貼進來的樣子 */
is('LINE 複製：勾選框、全形空格', '☐ abandon　拋棄\n☐ ability　能力', [{ w: 'abandon', m: '拋棄' }, { w: 'ability', m: '能力' }]);
is('單字後面馬上接中文', 'abandon拋棄\nability能力\nget rid of擺脫', [{ w: 'abandon', m: '拋棄' }, { w: 'ability', m: '能力' }, { w: 'get rid of', m: '擺脫' }]);
is('中文用括號包', 'abandon（拋棄）\nability（能力）', [{ w: 'abandon', m: '（拋棄）' }, { w: 'ability', m: '（能力）' }]);
is('分隔用箭頭', 'abandon → 拋棄\nability → 能力', [{ w: 'abandon', m: '拋棄' }, { w: 'ability', m: '能力' }]);
is('名詞可數標記', 'award n.[C] 獎；獎品\nadvice n.[U] 建議', [{ w: 'award', m: 'n.[C] 獎；獎品' }, { w: 'advice', m: 'n.[U] 建議' }]);
is('單字、詞性各一欄（中文詞性）', 'abandon,動詞,拋棄\nability,名詞,能力', [{ w: 'abandon', p: '動詞', m: '拋棄' }, { w: 'ability', p: '名詞', m: '能力' }]);
is('字母開頭的單字不會被當成編號', 'a 一個\nan 一個\nI 我', [{ w: 'a', m: '一個' }, { w: 'an', m: '一個' }, { w: 'I', m: '我' }]);
is('同一行有例句', 'abandon\t拋棄；放棄\tThey abandoned the plan. 他們放棄了計畫。\nability\t能力\tHe has the ability to lead. 他有領導的能力。', [{ w: 'abandon', m: '拋棄；放棄' }, { w: 'ability', m: '能力' }]);
is('分號隔開', 'abandon;拋棄\nability;能力;才能', [{ w: 'abandon', m: '拋棄' }, { w: 'ability', m: '能力' }]);
is('只有一欄英文', 'abandon\nability\nable', [], ['abandon', 'ability', 'able']);
is('空的', '   \n\n', []);
is('不是英文的牌組（中文問答）', '細胞膜的功能\t控制物質進出\n粒線體的功能\t產生能量', [{ w: '細胞膜的功能', m: '控制物質進出' }, { w: '粒線體的功能', m: '產生能量' }]);
is('看起來像 HTML 的符號', 'a < b\ta 比 b 小\nx > y\tx 比 y 大', [{ w: 'a < b', m: 'a 比 b 小' }, { w: 'x > y', m: 'x 比 y 大' }]);
is('惡意的 HTML 只剩文字', '#separator:tab\n#html:true\nabandon<img src=x onerror=alert(1)>\t拋棄<script>alert(1)</script>', [{ w: 'abandon', m: '拋棄' }]);

/* AI 整理好的樣子 */
is('Markdown 表格', '| 單字 | 詞性 | 中文 | 例句 |\n|---|:---:|---|---|\n| **abandon** | v. | 拋棄 | He abandoned his car. |\n| ability | n. | 能力 | She has the ability to win. |', [{ w: 'abandon', p: 'v.', m: '拋棄', e: 'He ==abandoned== his car.', x: '' }, { w: 'ability', p: 'n.', m: '能力', e: 'She has the ==ability== to win.', x: '' }]);
is('編號加粗體', '1. **abandon** /əˈbændən/ (v.) 拋棄；放棄\n2. **get rid of** 擺脫\n3. **ability** (n.) 能力', [{ w: 'abandon', p: '/əˈbændən/', m: '(v.) 拋棄；放棄' }, { w: 'get rid of', m: '擺脫' }, { w: 'ability', m: '(n.) 能力' }]);
is('編號，下面接例句', '1. abandon (v.) 拋棄\n   He abandoned his car. 他棄車而去。\n2. take place 發生\n   例句：The accident took place at night. 意外發生在晚上。\n3. ability (n.) 能力\n   She has the ability to win. (她有能力贏。)', [{ w: 'abandon', m: '(v.) 拋棄', e: 'He ==abandoned== his car.', t: '他棄車而去。' }, { w: 'take place', m: '發生', e: 'The accident ==took place== at night.', t: '意外發生在晚上。' }, { w: 'ability', m: '(n.) 能力', e: 'She has the ==ability== to win.', t: '她有能力贏。' }]);
is('項目符號，例句縮排在下面', '- **abandon** (v.) 拋棄\n  - He abandoned his car. 他棄車而去。\n- **ability** (n.) 能力\n  - She has the ability to win. 她有能力贏。', [{ w: 'abandon', m: '(v.) 拋棄', e: 'He ==abandoned== his car.', t: '他棄車而去。' }, { w: 'ability', m: '(n.) 能力', e: 'She has the ==ability== to win.', t: '她有能力贏。' }]);
is('四行一組，沒有空行', 'abandon\n拋棄\nHe abandoned his car.\n他棄車而去。\nability\n能力\nShe has the ability to win.\n她有能力贏。', [{ w: 'abandon', m: '拋棄', e: 'He ==abandoned== his car.', t: '他棄車而去。' }, { w: 'ability', m: '能力', e: 'She has the ==ability== to win.', t: '她有能力贏。' }]);
is('單字、音標、意思各一行', 'abandon\n[əˋbændən]\nv. 拋棄\nability\n[əˋbɪlətɪ]\nn. 能力', [{ w: 'abandon', p: '[əˋbændən]', m: 'v. 拋棄' }, { w: 'ability', p: '[əˋbɪlətɪ]', m: 'n. 能力' }]);
is('編號、換行才是中文', '1. abandon\n拋棄\n2. ability\n能力', [{ w: 'abandon', m: '拋棄' }, { w: 'ability', m: '能力' }]);
is('中文後面直接接例句', 'be fond of 喜歡 He is fond of music.\nbe good at 擅長 She is good at math. 她數學很好。', [{ w: 'be fond of', m: '喜歡', e: 'He ==is fond of== music.', t: '' }, { w: 'be good at', m: '擅長', e: 'She ==is good at== math.', t: '她數學很好。' }]);
is('例句欄裡有翻譯', 'abandon\t拋棄\tThey abandoned the plan. 他們放棄了計畫。\nability\t能力\tHe has the ability to lead. 他有領導的能力。', [{ w: 'abandon', m: '拋棄', e: 'They ==abandoned== the plan.', t: '他們放棄了計畫。', x: '' }, { w: 'ability', m: '能力', e: 'He has the ==ability== to lead.', t: '他有領導的能力。', x: '' }]);
is('全部是句子的時候，每一句都是一張', 'How are you doing today? 你今天好嗎？\nIt is raining cats and dogs. 下著大雨。\nI am on my way home. 我在回家的路上。', [{ w: 'How are you doing today?', m: '你今天好嗎？' }, { w: 'It is raining cats and dogs.', m: '下著大雨。' }, { w: 'I am on my way home.', m: '我在回家的路上。' }]);
is('字彙表的級數', 'abandon 4 v. 拋棄\nability 2 n. 能力', [{ w: 'abandon', m: 'v. 拋棄' }, { w: 'ability', m: 'n. 能力' }]);
is('AI 的詳細版：一個單字好幾行，每行有名稱', '以下是整理好的單字：\n\n### 1. abandon (v.) /əˈbændən/\n**中文：** 拋棄；放棄\n**例句：** He abandoned his car.（他棄車而去。）\n**同義詞：** desert, forsake\n\n### 2. ability (n.) /əˈbɪləti/\n**中文：** 能力\n**例句：** She has the ability to win.（她有能力贏。）\n**同義詞：** capability', [{ w: 'abandon', p: '(v.) /əˈbændən/', m: '拋棄；放棄', e: 'He ==abandoned== his car.', t: '他棄車而去。', x: '同義詞： desert, forsake' }, { w: 'ability', p: '(n.) /əˈbɪləti/', m: '能力', e: 'She has the ==ability== to win.', t: '她有能力贏。', x: '同義詞： capability' }]);
is('詳細版，沒有編號', 'abandon\n詞性：v.\n中文：拋棄\n例句：He abandoned his car.\n翻譯：他棄車而去。\nability\n詞性：n.\n中文：能力\n例句：She has the ability to win.\n翻譯：她有能力贏。', [{ w: 'abandon', p: 'v.', m: '拋棄', e: 'He ==abandoned== his car.', t: '他棄車而去。' }, { w: 'ability', p: 'n.', m: '能力', e: 'She has the ==ability== to win.', t: '她有能力贏。' }]);
is('詞性寫在前面', 'v. abandon 拋棄\nn. ability 能力\nadj. able 能夠的', [{ w: 'abandon', p: 'v.', m: '拋棄' }, { w: 'ability', p: 'n.', m: '能力' }, { w: 'able', p: 'adj.', m: '能夠的' }]);
is('單字書的標籤', 'grind v. 磨碎（grind, ground, ground）\n〔複〕grindstone 磨石\n〔片〕grind to a halt 慢慢停下來\n〔同〕crush 壓碎', [{ w: 'grind', m: 'v. 磨碎（grind, ground, ground）' }, { w: 'grindstone', m: '〔複〕磨石' }, { w: 'grind to a halt', m: '〔片〕慢慢停下來' }, { w: 'crush', m: '〔同〕壓碎' }]);
is('音標寫在中文後面', 'abandon 拋棄 [əˋbændən]\naward 獎 [C]', [{ w: 'abandon', p: '[əˋbændən]', m: '拋棄' }, { w: 'award', p: '', m: '獎 [C]' }]);
is('一個單字有好幾句例句', 'abandon 拋棄\nHe abandoned his car. 他棄車而去。\nThey abandoned the plan. 他們放棄計畫。\nability 能力', [{ w: 'abandon', m: '拋棄', e: 'He ==abandoned== his car.', t: '他棄車而去。', x: 'They abandoned the plan. 他們放棄計畫。' }, { w: 'ability', m: '能力' }]);
is('句型', '1. so…that… 如此…以至於…\n   例：He is so tall that he can touch the ceiling. 他高到可以碰到天花板。\n2. too…to… 太…而不能…\n   例：He is too young to drive. 他太小不能開車。', [{ w: 'so…that…', m: '如此…以至於…', e: 'He is ==so tall that== he can touch the ceiling.', t: '他高到可以碰到天花板。' }, { w: 'too…to…', m: '太…而不能…', e: 'He is ==too young to== drive.', t: '他太小不能開車。' }]);
is('字母分段', 'A\nabandon 拋棄\nability 能力\nB\nbake 烘焙\nball 球', [{ w: 'abandon', m: '拋棄' }, { w: 'ability', m: '能力' }, { w: 'bake', m: '烘焙' }, { w: 'ball', m: '球' }]);
is('線上字典', 'abandon\nverb [ T ]\n拋棄；遺棄\nWe had to abandon the car.\n我們不得不棄車。', [{ w: 'abandon', p: 'verb [ T ]', m: '拋棄；遺棄', e: 'We had to ==abandon== the car.', t: '我們不得不棄車。' }]);
is('級數、破折號接詞性', 'abandon (L4) v. 拋棄\nability—n.能力', [{ w: 'abandon', m: 'v. 拋棄' }, { w: 'ability', m: 'n.能力' }]);
is('Tab 但有幾行忘了用', 'abandon\t拋棄\nability\t能力\nbake v. 烘焙', [{ w: 'abandon', m: '拋棄' }, { w: 'ability', m: '能力' }, { w: 'bake', m: 'v. 烘焙' }]);
is('只讀得懂其中一行', '今天要背的單字有這些喔\n老師說要考\nabandon 拋棄\n加油', [{ w: 'abandon', m: '拋棄' }], ['今天要背的單字有這些喔', '老師說要考', '加油']);
is('第一個單字剛好像標題', 'answer\t答案\nquestion\t問題', [{ w: 'answer', m: '答案' }, { w: 'question', m: '問題' }]);
is('括號裡的 a 不是詞性，斜線不是音標', 'take (a) nap 小睡\nhis/her/their 他的／她的／他們的\nadapt/adopt 適應／採用', [{ w: 'take (a) nap', m: '小睡' }, { w: 'his/her/their', m: '他的／她的／他們的' }, { w: 'adapt/adopt', m: '適應／採用' }]);
is('Ex 開頭的字不會被切掉', 'exam\t考試<br>Exams are hard.<br>excellent result 好成績\nexit\t出口', [{ w: 'exam', m: '考試', e: '==Exams== are hard.', x: 'excellent result 好成績' }, { w: 'exit', m: '出口' }]);
is('全形英文、看不見的字元', 'ａｂａｎｄｏｎ 拋棄\n\u200bability\u200b 能力', [{ w: 'abandon', m: '拋棄' }, { w: 'ability', m: '能力' }]);
is('全部在同一行，用分號隔開', 'abandon 拋棄；放棄;ability 能力;get rid of 擺脫;able 能夠的', [{ w: 'abandon', m: '拋棄；放棄' }, { w: 'ability', m: '能力' }, { w: 'get rid of', m: '擺脫' }, { w: 'able', m: '能夠的' }]);
is('全部在同一行（Quizlet 自訂分隔）', 'abandon,拋棄;ability,能力;able,能夠的', [{ w: 'abandon', m: '拋棄' }, { w: 'ability', m: '能力' }, { w: 'able', m: '能夠的' }]);
ok('Unit 1、Unit 2 這種標題變成小組', () => { const c = READ.texts('Unit 1\nabandon 拋棄\nability 能力\n\n## Unit 2：旅行\ntravel 旅行\ntrip 旅程', '').flatMap(S => READ.build(S, READ.guess(S)).cards); assert.deepEqual(c.map(x => [x.w, x.m, x.g]), [['abandon', '拋棄', 'Unit 1'], ['ability', '能力', 'Unit 1'], ['travel', '旅行', 'Unit 2：旅行'], ['trip', '旅程', 'Unit 2：旅行']]) });

/* ---------- 表格 ---------- */
is('四欄：單字、詞性、中文、例句', 'abandon\tv.\t拋棄\tHe abandoned his car.\nability\tn.\t能力\tShe has the ability to win.', [{ w: 'abandon', p: 'v.', m: '拋棄', e: 'He ==abandoned== his car.' }, { w: 'ability', p: 'n.', m: '能力', e: 'She has the ==ability== to win.' }]);
is('有標題列', '編號,單字,詞性,中文,例句,例句翻譯,備註\n1,abandon,v.,拋棄,He abandoned his car.,他棄車而去。,同 desert\n2,ability,n.,能力,She has the ability.,她有能力。,', [{ w: 'abandon', p: 'v.', m: '拋棄', e: 'He ==abandoned== his car.', t: '他棄車而去。', x: '同 desert' }, { w: 'ability', p: 'n.', m: '能力', e: 'She has the ==ability==.', t: '她有能力。', x: '' }]);
is('CSV 有引號、逗號和換行', '"abandon","拋棄, 放棄","He said, ""Don\'t abandon me."""\n"ability","能力\n才能","She has the ability to win."', [{ w: 'abandon', m: '拋棄, 放棄', e: 'He said, "Don\'t ==abandon== me."' }, { w: 'ability', m: '能力', x: '才能' }]);
is('引號沒有成對', 'abandon\t"拋棄\nability\t能力', [{ w: 'abandon', m: '"拋棄' }, { w: 'ability', m: '能力' }]);
is('英文標題列', 'Word\tMeaning\tExample\nabandon\t拋棄\tHe abandoned his car.', [{ w: 'abandon', m: '拋棄', e: 'He ==abandoned== his car.' }]);
is('第一列的單字剛好像標題，但不是', 'word\t字；單字\nterm\t術語', [{ w: 'word', m: '字；單字' }, { w: 'term', m: '術語' }]);

is('自己的複習表：#、單字／片語、詞性／中文、自測', '#\t單字／片語\t詞性／中文\t自測\n1\tgrind\tv. 磨碎（grind, ground, ground）\t□□□\n2\tgrind to a halt\t慢慢停下來\t□□□', [{ w: 'grind', m: 'v. 磨碎（grind, ground, ground）', x: '' }, { w: 'grind to a halt', m: '慢慢停下來', x: '' }]);
is('沒有標題的 □□□ 也不要', '1\tgrind\tv. 磨碎\t□□□\n2\tgrain\tn. 穀物\t□□□', [{ w: 'grind', m: 'v. 磨碎', x: '' }, { w: 'grain', m: 'n. 穀物', x: '' }]);

/* ---------- Anki 匯出的文字檔 ---------- */
is('Anki 純文字', '#separator:tab\n#html:false\nabandon\t拋棄\nability\t能力', [{ w: 'abandon', m: '拋棄' }, { w: 'ability', m: '能力' }]);
is('Anki：HTML、聲音、圖片', '#separator:tab\n#html:true\n#tags column:3\n<b>abandon</b>[sound:a.mp3]\t拋棄<br>He <b>abandoned</b> his car.<br>他棄車而去。<img src="a.jpg">\tunit1\nability&nbsp;\t能力 &amp; 才能\tunit1', [{ w: 'abandon', m: '拋棄', e: 'He ==abandoned== his car.', t: '他棄車而去。' }, { w: 'ability', m: '能力 & 才能', e: '', t: '' }]);
ok('Anki：數了拿掉的圖片和聲音', () => { const r = go('#separator:tab\n#html:true\nabandon[sound:a.mp3]\t拋棄<img src="a.jpg">\nability\t能力'); assert.deepEqual(r.S.lost, { img: 1, snd: 1 }) });
ok('Anki：牌組欄變成小組', () => { const r = go('#separator:tab\n#html:true\n#deck column:3\nabandon\t拋棄\t大考必勝::Unit 1\nability\t能力\t大考必勝::Unit 2'); assert.equal(r.S.name, '大考必勝'); assert.deepEqual(r.cards.map(c => c.g), ['Unit 1', 'Unit 2']) });
ok('Anki：只有一個牌組', () => { const r = go('#separator:tab\n#deck:我的單字\nabandon\t拋棄'); assert.equal(r.S.name, '我的單字'); assert.equal(r.cards[0].g, '') });
is('Anki：挖空題', '#separator:tab\n#html:true\nHe {{c1::abandoned}} his car.\t他棄車而去。\nShe has the {{c1::ability::n.}} to win.\t她有能力贏。', [{ w: 'abandoned', e: 'He ==abandoned== his car.', m: '他棄車而去。' }, { w: 'ability', e: 'She has the ==ability== to win.', m: '她有能力贏。' }]);

ok('Anki：一個檔案裡有兩種卡片', () => {
  const L = READ.texts('#separator:tab\n#html:true\n#notetype column:1\n#deck column:2\n單字卡\t大考::Unit 1\t1\tabandon\tv.\t拋棄\n單字卡\t大考::Unit 1\t2\tability\tn.\t能力\nBasic\t大考::Unit 2\tget rid of\t擺脫\t\t', '匯出'), c = L.flatMap(S => READ.build(S, READ.guess(S)).cards);
  assert.equal(L.length, 2); assert.deepEqual(c.map(x => [x.w, x.p, x.m]), [['abandon', 'v.', '拋棄'], ['ability', 'n.', '能力'], ['get rid of', '', '擺脫']]); assert.deepEqual(L.map(S => S.name), ['大考', '大考']); assert.deepEqual(c.map(x => x.g), ['Unit 1', 'Unit 1', 'Unit 2']);
});

/* ---------- 真的檔案 ---------- */
const file = f => READ.decode(new Uint8Array(readFileSync(f)));
ok('這個網站自己的 Anki 匯入檔', () => {
  const r = go(file(new URL('../assets/cloze-phrases.txt', import.meta.url))); assert.equal(r.cards.length, 554); assert.deepEqual(r.bad, []); assert.equal(r.S.name, 'Cloze 片語');
  const c = r.cards.find(c => c.w === 'lead to'); assert.deepEqual([c.m, c.e, c.t], ['導致；通往', 'Too much stress can ==lead to== health problems.', '壓力太大會導致健康問題。']); assert.match(c.g, /^31 固定搭配一/);
  const e = r.cards.filter(c => c.e && c.t).length; assert.ok(e >= 545, '有例句和翻譯的只有 ' + e); assert.ok(r.cards.filter(c => c.e.includes('==')).length >= 545);
});
/* 全站的片語，用各種寫法寫出來再讀回來，要一個字都不差 */
{
  const P = go(file(new URL('../assets/cloze-phrases.txt', import.meta.url))).cards, all = (k, line, sep = '\n', pick = c => [c.w, c.m]) => ok('全部片語：' + k, () => {
    const r = go(P.map(line).join(sep)), got = new Map(r.cards.map(c => [c.w, c])), wrong = P.filter(c => { const g = got.get(c.w); return !g || JSON.stringify(pick(g)) !== JSON.stringify(pick(c)) }); assert.ok(!wrong.length && r.cards.length === P.length, `${wrong.length} 個不對，讀到 ${r.cards.length} 張：` + JSON.stringify(wrong.slice(0, 4).map(c => [c.w, c.m, got.get(c.w)]))) });
  all('空格', c => `${c.w} ${c.m}`); all('Tab', c => `${c.w}\t${c.m}`); all('冒號', c => `${c.w}：${c.m}`); all('半形冒號', c => `${c.w}: ${c.m}`); all('等號', c => `${c.w} = ${c.m}`); all('破折號', c => `${c.w} - ${c.m}`); all('直線', c => `${c.w} | ${c.m}`); all('編號', (c, i) => `${i + 1}. ${c.w} ${c.m}`); all('粗體', (c, i) => `${i + 1}. **${c.w}**：${c.m}`); all('項目符號', c => `- ${c.w} ${c.m}`);
  all('兩行一個', c => `${c.w}\n${c.m}`); all('中文在前', c => `${c.m}\t${c.w}`); const full = c => [c.w, c.m, c.e, c.t], bare = c => c.e.replace(/==/g, '');
  const near = c => [c.w, c.m, bare(c), c.t];      /* 螢光的位置是重新找的，只比文字 */
  all('四行一個', c => `${c.w}\n${c.m}\n${bare(c)}\n${c.t}`, '\n', near); all('空行隔開', c => `${c.w}\n${c.m}\n${bare(c)}\n${c.t}`, '\n\n', near); all('編號加例句', (c, i) => `${i + 1}. ${c.w} ${c.m}\n   ${bare(c)} ${c.t}`, '\n', near); all('Markdown 表格', c => `| ${c.w} | ${c.m} | ${bare(c)} | ${c.t} |`, '\n', near); all('CSV', c => [c.w, c.m, bare(c), c.t].map(x => `"${x.replace(/"/g, '""')}"`).join(','), '\n', near); all('詳細版', (c, i) => `### ${i + 1}. ${c.w}\n**中文：** ${c.m}\n**例句：** ${bare(c)}（${c.t}）`, '\n\n', near);
  ok('例句裡找得到單字', () => { const miss = P.filter(c => !READ.light(c.w, bare(c)).includes('==')); if (process.argv[2]) console.log('找不到的', miss.length, miss.slice(0, 30).map(c => c.w + ' ← ' + c.e)); assert.ok(miss.length <= P.length * .06, miss.length + ' 個找不到：' + miss.slice(0, 12).map(c => c.w + ' ← ' + c.e).join(' ｜ ')) });
}
for (const f of ['學測英文 113-115 單字 Anki匯入.txt', '學測英文 113-115 片語 Anki匯入.txt']) if (existsSync('/home/claude/anki/' + f)) ok('之前做的 ' + f, () => {
  const r = go(file('/home/claude/anki/' + f)); assert.deepEqual(r.bad, []); assert.ok(r.cards.length > 290); if (process.argv[2]) console.log(r.S.name, r.cards.length, r.map, JSON.stringify(r.cards.slice(0, 2), null, 1));
  assert.ok(r.cards.every(c => c.m && READ.cjk(c.m)), '有些沒有中文：' + JSON.stringify(r.cards.filter(c => !c.m || !READ.cjk(c.m)).slice(0, 2)));
});
ok('編碼：UTF-8、BOM、UTF-16、Big5', () => {
  const s = 'abandon,拋棄', u16 = new Uint8Array([0xff, 0xfe, ...[...s].flatMap(c => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]), big5 = new Uint8Array([...'abandon,'].map(c => c.charCodeAt(0)).concat([0xa9, 0xdf, 0xb1, 0xf3]));
  assert.equal(READ.decode(new TextEncoder().encode(s)), s); assert.equal(READ.decode(new TextEncoder().encode('\ufeff' + s)), s); assert.equal(READ.decode(u16), s); assert.equal(READ.decode(big5), s);
});
ok('檔名變成牌組名稱', () => assert.deepEqual(['Unit1_Quizlet匯入.txt', '學測英文 113-115 單字 Anki匯入.txt', '大考必勝單字.csv', 'ee00445a-unit_2.tsv', 'Unit12_複習表.docx'].map(READ.title), ['Unit 1', '學測英文 113-115 單字', '大考必勝單字', 'unit 2', 'Unit 12']));
ok('例句裡找單字', () => {
  const t = (w, e, x) => assert.equal(READ.light(w, e), x);
  t('study', 'She studies hard.', 'She ==studies== hard.'); t('make', 'He is making a cake.', 'He is ==making== a cake.'); t('run', 'She was running.', 'She was ==running==.'); t('look forward to', "I'm looking forward to it.", "I'm ==looking forward to== it."); t('be fond of', 'He is fond of cats.', 'He ==is fond of== cats.'); t("make up one's mind", 'She made up her mind.', 'She ==made up her mind==.'); t("change one's mind", 'She changed her mind.', 'She ==changed her mind==.'); t('take … into account', 'Take the cost into account.', '==Take the cost into account==.'); t('art', 'The party started.', 'The party started.'); t('cat', 'Cats sleep a lot.', '==Cats== sleep a lot.'); t('go through', 'She went through a lot.', 'She ==went through== a lot.'); t('withdraw', 'He withdrew his money.', 'He ==withdrew== his money.'); t('child', 'The children laughed.', 'The ==children== laughed.');
});
ok('很大的檔案也很快', () => { const t = Array.from({ length: 8000 }, (_, i) => `word${i}\t意思${i}\tThis is word${i} here.`).join('\n'), a = Date.now(), r = go(t); assert.equal(r.cards.length, 8000); assert.ok(Date.now() - a < 3000, Date.now() - a + 'ms') });
console.log(fail ? `讀單字：${n} 項有 ${fail} 項不對` : `讀單字 ${n} 項都通過`); process.exit(fail ? 1 : 0);
