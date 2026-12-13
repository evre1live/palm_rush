#!/usr/bin/env python3
"""Комиксы сюжета (этап 10): нарезка листов из GPT Image на кадры игры.

Листы нарисованы в ElevenLabs (модель gpt-image-2.6-sunburst) по четыре кадра на лист 2048×1536 — так герои и стиль не «плавают»
от кадра к кадру и выходит вдвое дешевле. Что на каком листе и по каким описаниям нарисовано — art/comics/comics.json.
Сами листы в репозитории не лежат (тяжёлые): их номера генераций записаны в comics.json (перенос — через временную ветку).

  python3 tools/comics.py <папка с листами S1.png … S4.png и coupe.png>   → assets/comics/<кадр>.webp (960×720)
  python3 tools/comics.py check                                           → проверка: все кадры из story.js на месте

Белые поля листа и середина находятся по яркости строк и столбцов; тёмная рамка кадра срезается; кадр приводится к 4:3.
(Порт tools/comics.py из «Такси».)
"""
import json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'comics')
META = json.load(open(os.path.join(ROOT, 'art', 'comics', 'comics.json'), encoding='utf8'))
W, H, Q = 960, 720, 78

def names():
    out = [META['trial']['panel']]
    for s in META['sheets'].values(): out += s['panels']
    return out

def band(white, lo, hi, thr=0.85):
    """самая широкая полоса подряд идущих «белых» линий в окне [lo, hi) → (начало, конец)"""
    best = cur = None
    for i in range(lo, hi):
        if white[i] >= thr:
            cur = (cur[0], i + 1) if cur else (i, i + 1)
            if not best or cur[1] - cur[0] > best[1] - best[0]: best = cur
        else: cur = None
    return best

def inset(a, x0, y0, x1, y1, n=24):
    """срезать рамку: на каждой стороне в полосе n точек ищем самую внутреннюю линию, которая в основном тёмная или белая,
    и режем за ней (ещё 4 точки запаса: край рамки размыт)"""
    def bad(line):
        return (line.max(axis=1) < 90).mean() > 0.45 or (line.min(axis=1) > 225).mean() > 0.45
    t = max([k for k in range(n) if bad(a[y0 + k, x0 + n:x1 - n])], default=-1)
    b = max([k for k in range(n) if bad(a[y1 - 1 - k, x0 + n:x1 - n])], default=-1)
    l = max([k for k in range(n) if bad(a[y0 + n:y1 - n, x0 + k])], default=-1)
    r = max([k for k in range(n) if bad(a[y0 + n:y1 - n, x1 - 1 - k])], default=-1)
    return x0 + l + 4, y0 + t + 4, x1 - r - 4, y1 - b - 4

def build(src):
    import numpy as np
    from PIL import Image
    os.makedirs(OUT, exist_ok=True)
    for sh, meta in META['sheets'].items():
        im = Image.open(os.path.join(src, sh + '.png')).convert('RGB'); a = np.asarray(im); h, w = a.shape[:2]
        wh = a.min(axis=2) > 232; rows, cols = wh.mean(axis=1), wh.mean(axis=0)
        top = band(rows, 0, h // 8) or (0, 0); bot = band(rows, h - h // 8, h) or (h, h)
        lef = band(cols, 0, w // 8) or (0, 0); rig = band(cols, w - w // 8, w) or (w, w)
        mh, mv = band(rows, h // 2 - h // 10, h // 2 + h // 10), band(cols, w // 2 - w // 10, w // 2 + w // 10)
        if not mh or not mv: sys.exit(f'{sh}: не нашлись белые поля между кадрами')
        xs, ys = [(lef[1], mv[0]), (mv[1], rig[0])], [(top[1], mh[0]), (mh[1], bot[0])]
        for k, name in enumerate(meta['panels']):
            (x0, x1), (y0, y1) = xs[k % 2], ys[k // 2]
            x0, y0, x1, y1 = inset(a, x0, y0, x1, y1)
            pw, ph = x1 - x0, y1 - y0
            if pw * 3 > ph * 4: nw = ph * 4 // 3; x0 += (pw - nw) // 2; x1 = x0 + nw
            else: nh = pw * 3 // 4; y0 += (ph - nh) // 2; y1 = y0 + nh
            if x1 - x0 < 880: sys.exit(f'{sh}/{name}: кадр вышел слишком узким ({x1 - x0}) — рамка найдена неверно')
            im.crop((x0, y0, x1, y1)).resize((W, H), Image.LANCZOS).save(os.path.join(OUT, name + '.webp'), 'WEBP', quality=Q, method=6)
            print(f'  {name}: {x1 - x0}×{y1 - y0} из листа {sh}')
    t = META['trial']
    Image.open(os.path.join(src, t['file'] + '.png')).convert('RGB').resize((W, H), Image.LANCZOS).save(os.path.join(OUT, t['panel'] + '.webp'), 'WEBP', quality=Q, method=6)
    print(f"  {t['panel']}: целый кадр {t['file']}")
    check()

def check():
    """все кадры из story.js есть в assets/comics, лишних нет, размер у всех 960×720"""
    from PIL import Image
    js = open(os.path.join(ROOT, 'src', 'js', 'story.js'), encoding='utf8').read()
    used = re.findall(r"img: '([a-z0-9-]+)'", js); have = sorted(f[:-5] for f in os.listdir(OUT) if f.endswith('.webp'))
    bad = [n for n in used if n not in have] + [n for n in have if n not in used] + [n for n in names() if n not in have]
    for n in have:
        if Image.open(os.path.join(OUT, n + '.webp')).size != (W, H): bad.append(n + ': размер')
    size = sum(os.path.getsize(os.path.join(OUT, n + '.webp')) for n in have)
    print(f'кадров в игре {len(used)}, файлов {len(have)}, всего {size // 1024} КБ' + ('; ЗАМЕЧАНИЯ: ' + ', '.join(bad) if bad else '; замечаний нет'))
    return not bad

if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'check': sys.exit(0 if check() else 1)
    if len(sys.argv) < 2: sys.exit(__doc__)
    build(sys.argv[1])
