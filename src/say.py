#!/usr/bin/env python3
"""片語和例句的語音檔：assets/say/<代號>.mp3。背學測片語時按喇叭播的就是這些。

為什麼不用手機內建的語音：iPhone 開著靜音時，Safari 的內建語音不會出聲；語音檔是媒體聲音，不受影響，而且每支手機唸得一樣。

build.py 只用到上半部（算代號）。改了片語或例句之後，要重做語音檔才需要執行這支程式，它只做缺的、刪掉用不到的：

  uv venv -p 3.12 .say && . .say/bin/activate
  uv pip install kokoro-onnx "misaki[en]" https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl
  python src/say.py

另外要有 ffmpeg。語音模型（Kokoro，約 350 MB）第一次會自動下載到 ~/.cache/cloze-say。沒有語音檔的片語，網站會改用裝置內建的語音。
"""
import hashlib, re, sys
from pathlib import Path

SRC = Path(__file__).resolve().parent
OUT = SRC.parent / 'assets' / 'say'

# ---------------------------------------------------------------- 要唸的文字，和它的代號
SAID = {'vary from … to …': 'vary from A to B', 'range from … to …': 'range from A to B'}
def spoken(w):
    """片語怎麼唸：… 唸成 something、sb 唸成 somebody，最後的 V 和 V-ing 不唸"""
    return SAID.get(w) or re.sub(r'\s+V(-ing)?$', '', re.sub(r'\bsb\b', 'somebody', w).replace(' … ', ' something '))
def plain(ex): return ex.replace('==', '')
def sid(text): return hashlib.sha1(text.encode()).hexdigest()[:10]
def pair(w, ex):
    """這個片語和例句的語音檔代號；檔案還沒做的就是空的"""
    ids = [sid(spoken(w)), sid(plain(ex))]
    return ids if all((OUT / f'{i}.mp3').exists() for i in ids) else []

# ---------------------------------------------------------------- 以下只有重做語音檔時才會用到
VOICE, SPEED = 'af_heart', .9
MODEL = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/'
# 自動判斷會唸錯的字，直接指定音標（misaki 的寫法）。新增片語後，先看印出來的音標對不對
FIX = [(r"\b(be|I'm) used to\b", r'\1 [used](/jˈust/) to'), (r'^consist of', '[consist](/kənsˈɪst/) of'), (r'\b([Cc]atch)\b', r'[\1](/kˈæʧ/)'), (r'\bdisguise\b', '[disguise](/dɪsɡˈIz/)'),
       (r'\bprogress\b', '[progress](/pɹˈɑɡɹˌɛs/)'), (r'\boutdoor activities', '[outdoor](/ˈWtdˌɔɹ/) activities'), (r'\bhandful\b', '[handful](/hˈændfˌʊl/)'), (r'\bhouses\b', '[houses](/hˈWzᵻz/)'), (r'\byou update\b', 'you [update](/ˌʌpdˈAt/)'),
       (r'\bHualien\b', '[Hualien](/hwˌɑliˈɛn/)'), (r'\bPenghu\b', '[Penghu](/pˌʌŋhˈu/)'), (r'\bKaohsiung\b', '[Kaohsiung](/kˌWʃiˈʊŋ/)')]

# 兩個字的片語很短，照一般速度唸會糊在一起。這幾個是用語音辨識試出來最清楚的念法：（音標，速度）
ODD = {'set up': ('sˈɛt ˈʌp.', 1), 'set out': ('sˈɛt ˈWt.', 1), 'set off': ('sˈɛt ˈɔf.', 1), 'wear out': (', wˈɛɹ ˈWt.', .9), 'put off': ('pˌʊt ˈɔf', .75), 'see off': ('sˈi ˈɔf', 1.1), 'cool off': ('kˈuːl ˈɔːf.', .75), 'vary with': ('vˈɛɹi wɪð.', .8),
       'stare at': ('stˈɛɹ ˈæt.', .95), 'result from': ('ɹəzˈʌlt fɹʌm.', 1), 'indulge in': ('ɪndˈʌlʤ ˈɪn.', .8), 'burn the midnight oil': (', bˈɜɹn ðə mˈɪdnˌIt ˈYl', .9), 'point to': (', pˈYnt tu', .9)}

def main():
    import subprocess, time, urllib.request, warnings; warnings.filterwarnings('ignore')
    import numpy as np
    from kokoro_onnx import Kokoro
    from misaki import en, espeak
    sys.argv = sys.argv[:1]; import build
    texts = {}
    for S in build.load().values():
        for c in S['ph']: texts[sid(spoken(c['w']))] = (spoken(c['w']), 1); texts[sid(plain(c['src']))] = (plain(c['src']), 0)
    OUT.mkdir(parents=True, exist_ok=True)
    for f in OUT.glob('*.mp3'):
        if f.stem not in texts: f.unlink(); print('刪掉用不到的', f.name)
    todo = {i: t for i, t in texts.items() if not (OUT / f'{i}.mp3').exists()}; print(f'一共 {len(texts)} 段，要做 {len(todo)} 段')
    if not todo: return
    cache = Path.home() / '.cache' / 'cloze-say'; cache.mkdir(parents=True, exist_ok=True)
    for n in ('kokoro-v1.0.onnx', 'voices-v1.0.bin'):
        if not (cache / n).exists(): print('下載', n); urllib.request.urlretrieve(MODEL + n, cache / n)
    k = Kokoro(str(cache / 'kokoro-v1.0.onnx'), str(cache / 'voices-v1.0.bin')); g2p = en.G2P(trf=False, british=False, fallback=espeak.EspeakFallback(british=False)); t0 = time.time()
    for n, (i, (t, phrase)) in enumerate(todo.items(), 1):
        x = t
        for a, b in FIX: x = re.sub(a, b, x)
        p, v = ODD.get(t) or (g2p(x)[0] + ('.' if phrase else ''), SPEED); s, sr = k.create(p, voice=VOICE, speed=v, is_phonemes=True); s = np.asarray(s, np.float32).squeeze()
        loud = np.flatnonzero(np.abs(s) > .012); a, z = max(0, loud[0] - int(.03 * sr)), min(len(s), loud[-1] + int(.12 * sr)); s = s[a:z]      # 去掉頭尾的空白
        s = s * min(.16 / np.sqrt((s[np.abs(s) > .02] ** 2).mean()), 6)                                                                  # 每一段一樣大聲
        s = np.concatenate([np.zeros(int(.04 * sr), np.float32), s, np.zeros(int(.12 * sr), np.float32)])
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', 'alimiter=limit=0.89:level=disabled', '-ac', '1', '-ar', '24000', '-b:a', '40k', '-map_metadata', '-1', str(OUT / f'{i}.mp3')], input=s.tobytes(), check=True)
        if n % 25 == 0 or n == len(todo): print(f'{n}/{len(todo)}　{time.time() - t0:.0f} 秒　{t} | {p}', flush=True)

if __name__ == '__main__': main()
