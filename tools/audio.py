#!/usr/bin/env python3
"""Звуки и музыка из ElevenLabs → файлы для игры (перенесено из «Такси», этап 5 PALM RUSH).

    python3 tools/audio.py split     склейки из art/audio/in разрезать на записи (art/audio/raw) и сверить md5
    python3 tools/audio.py stats     длина, пик и средняя громкость каждой записи
    python3 tools/audio.py build     собрать assets/audio: sfx.mp3, voice.mp3, loop-*.mp3, music-*.mp3 и manifest.json (с -v — громкость каждой записи)
    python3 tools/audio.py check     проверить собранное: разметку дорожки, тишину между звуками, швы петель
    python3 tools/audio.py fake      записи-заглушки для проверок (тон и шум вместо настоящих звуков)

Список звуков, номера записей на холсте ElevenLabs и настройки обработки — art/audio/sounds.json.
Звук может собираться из нескольких записей (from), с обработкой (fx: megaphone — рупор, street — эхо улицы).
Петли и темы с keep: true уже собраны (из «Такси») и берутся из assets/audio как есть — их исходников здесь нет.
Нужны numpy, scipy и ffmpeg с libmp3lame.
"""
import hashlib, json, os, shutil, subprocess, sys
import numpy as np
from scipy import signal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'art', 'audio')
OUT = os.path.join(ROOT, 'assets', 'audio')
SR = 44100
db = lambda x: 20 * np.log10(max(float(x), 1e-9))
amp = lambda d: 10 ** (d / 20)


def decode(path, ch=1):
    """Запись целиком: float32, (отсчёты, каналы), 44,1 кГц."""
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).reshape(-1, ch).copy()


def encode(x, path, kbps, extra=()):
    ch = x.shape[1]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-i', '-', *extra, '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-ac', str(ch), path],
                   input=np.clip(x, -1, 1).astype(np.float32).tobytes(), check=True)
    return os.path.getsize(path)


def kweight(x):
    """Взвешивание K (ITU-R BS.1770): подъём верхов и срез самого низа — так громкость ближе к слышимой."""
    out = x.astype(np.float64)
    for kind, fc, q, g in (('shelf', 1681.9744509555319, 0.7071752369554193, 3.99984385397), ('hp', 38.13547087613982, 0.5003270373253953, 0.0)):
        a_ = 10 ** (g / 40); w0 = 2 * np.pi * fc / SR; al = np.sin(w0) / (2 * q); c = np.cos(w0)
        if kind == 'shelf':
            b = [a_ * ((a_ + 1) + (a_ - 1) * c + 2 * np.sqrt(a_) * al), -2 * a_ * ((a_ - 1) + (a_ + 1) * c), a_ * ((a_ + 1) + (a_ - 1) * c - 2 * np.sqrt(a_) * al)]
            a = [(a_ + 1) - (a_ - 1) * c + 2 * np.sqrt(a_) * al, 2 * ((a_ - 1) - (a_ + 1) * c), (a_ + 1) - (a_ - 1) * c - 2 * np.sqrt(a_) * al]
        else:
            b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]
        out = signal.lfilter(np.array(b) / a[0], np.array(a) / a[0], out, axis=0)
    return out


def two(x): return x if x.shape[1] == 2 else np.repeat(x, 2, axis=1)  # моно звучит из обоих динамиков


def loud(x, min_sec=0.0):
    """Громкость записи целиком, LUFS. Короткий звук считается так, будто длится не меньше min_sec: ухо копит громкость около четверти секунды."""
    k = kweight(two(x))
    return -0.691 + 10 * np.log10(max((k ** 2).sum() / max(len(k), int(min_sec * SR)), 1e-12))


def loud_gated(x):
    """Громкость музыки по BS.1770: тихие места (вступление, пауза, затухание) в счёт не идут."""
    k = kweight(two(x)); w = int(0.4 * SR); h = w // 4
    c = np.cumsum(np.concatenate([[0.0], (k ** 2).sum(1)]))
    ms = (c[w::h] - c[:-w:h]) / w
    lk = -0.691 + 10 * np.log10(np.maximum(ms, 1e-12))
    keep = lk > -70
    rel = -0.691 + 10 * np.log10(ms[keep].mean()) - 10
    keep &= lk > rel
    return -0.691 + 10 * np.log10(ms[keep].mean())


def env_end(m, a, n, lmin):
    """Конец петли для музыки: то место после lmin секунд от начала петли, где огибающая басов (удары) на двух секундах
    совпадает с началом петли лучше всего, — тогда удар после шва приходится ровно в такт. Совпадение самой волны тут
    не помогает: в музыке она каждый раз немного другая."""
    lo = signal.sosfilt(signal.butter(4, 160, 'low', fs=SR, output='sos'), m); h = SR // 1000
    env = np.sqrt(np.convolve(lo ** 2, np.ones(h * 10) / (h * 10), 'same'))[::h]          # огибающая с шагом 1 мс
    A = a // h; W = 2000; best = (-2.0, 0)
    for L in range(int(lmin * 1000), n // h - A - W):
        c = float(np.corrcoef(env[A: A + W], env[A + L: A + L + W])[0, 1])
        if c > best[0]: best = (c, L)
    return a + best[1] * h, best[0]


def seam(x, xf, search=0.0, match=0.0, head=0.25, tail=0.1, beat=0.0):
    """Петля без щелчка и без провала громкости: конец плавно переходит в то, что звучало перед началом.
    Края записи (там бывает короткий наплыв и уход звука) в петлю не берутся. Для ровного гула (мотор) место склейки
    ищется там, где волны совпадают на отрезке match; закон перехода держит мощность при любой схожести концов."""
    n = len(x) - int(tail * SR); m = x.mean(1).astype(np.float64)
    a = max(xf, int(head * SR)); mt = min(a, max(xf, int(match * SR))); ref = m[a - mt: a]
    if beat > 0:
        b, ce = env_end(m, a, n, beat); print(f"    ритм: петля {(b - a) / SR:.3f} с, огибающая басов на шве совпала на {ce:.2f}")
    elif search > 0:
        lo = n - int(search * SR); seg = m[lo - mt: n]
        num = np.correlate(seg, ref, 'valid'); c2 = np.cumsum(np.concatenate([[0.0], seg ** 2])); en = c2[mt:] - c2[:-mt]
        cc = num / np.sqrt(np.maximum(en * (ref ** 2).sum(), 1e-20)); k = int(np.argmax(cc)); b = lo + k
    else: b = n
    p, q = m[b - xf: b], m[a - xf: a]
    c = min(1.0, max(0.0, float((p * q).sum() / np.sqrt(max((p ** 2).sum() * (q ** 2).sum(), 1e-20)))))
    y = x[a: b].copy(); th = np.linspace(0, np.pi / 2, xf)[:, None]; go, gi = np.cos(th), np.sin(th)
    y[-xf:] = (x[b - xf: b] * go + x[a - xf: a] * gi) / np.sqrt(1 + 2 * c * go * gi)
    return y, c


def megaphone(x):
    """Рупор патрульной машины: узкая полоса динамика, лёгкий перегруз, одно короткое эхо от домов.
    Настройки подобраны по расшифровке речи: с полосой уже или эхом громче слова начинают теряться."""
    m = x[:, 0].astype(np.float64)
    y = signal.sosfilt(signal.butter(4, [350, 3600], 'bandpass', fs=SR, output='sos'), m)
    y /= max(np.abs(y).max(), 1e-9)
    y = np.tanh(y * 2.2) / np.tanh(2.2)                                                   # динамик на пределе
    y = signal.sosfilt(signal.butter(2, [420, 3420], 'bandpass', fs=SR, output='sos'), y)  # перегруз добавил верхов и низов — убрать
    d = int(0.11 * SR); e = np.zeros(len(y) + d)
    e[: len(y)] += y; e[d:] += 0.12 * y                                                    # эхо улицы
    return e[:, None].astype(np.float32)


# Голоса игра раскодирует по одной реплике: берёт из дорожки кусок MP3 по байтам. Для этого в манифесте у реплики — границы куска
# (целые кадры: VPRE кадров тишины до речи и VPOST после) и место начала речи внутри раскодированного куска.
MP3_DELAY = 1105      # на столько отсчётов кодировщик и раскодировщик MP3 вместе сдвигают звук (576 + 529)
VPRE, VPOST = 6, 3    # запас кадров (по 26 мс): первые кадры куска раскодировщик может потерять — им нужны данные предыдущих
def mp3_frames(data):
    """Звуковые кадры MP3 (MPEG-1 Layer III): [(смещение в файле, длина)] — без метки ID3 и служебного кадра Info/Xing."""
    BR = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]; RATE = [44100, 48000, 32000, 0]
    i = 0; out = []
    if data[:3] == b'ID3': i = 10 + ((data[6] & 127) << 21 | (data[7] & 127) << 14 | (data[8] & 127) << 7 | (data[9] & 127))
    while i + 4 <= len(data) and data[i] == 0xFF and (data[i + 1] & 0xFE) == 0xFA:
        br, sr, pad = BR[data[i + 2] >> 4], RATE[(data[i + 2] >> 2) & 3], (data[i + 2] >> 1) & 1
        if not br or sr != SR: raise ValueError(f'кадр MP3 на байте {i}: не та частота или поток')
        n = 144000 * br // sr + pad
        side = i + 4 + (0 if data[i + 1] & 1 else 2) + (17 if data[i + 3] >> 6 == 3 else 32)
        if out or data[side: side + 4] not in (b'Info', b'Xing'): out.append((i, n))
        elif data[side: side + 4] in (b'Info', b'Xing'): out.append(None)   # служебный кадр: место в счёте не занимает
        i += n
    return [f for f in out if f]


def raw_dir(): return os.path.join(A, 'raw-fake' if '--fake' in sys.argv else 'raw')
def takes(name): return sorted(f for f in os.listdir(raw_dir()) if f.rsplit('-', 1)[0] == name and f.endswith('.mp3'))


def street(x):
    """Голос на улице: срез самого низа и короткое эхо от домов напротив — записи голосов сухие, как в студии."""
    m = signal.sosfilt(signal.butter(2, 140, 'high', fs=SR, output='sos'), x[:, 0].astype(np.float64))
    e = np.zeros(len(m) + int(0.21 * SR))
    e[: len(m)] += m
    for d, k in ((0.075, 0.16), (0.13, 0.09), (0.21, 0.05)):                               # три отражения: дом напротив и дальше по улице
        n = int(d * SR); e[n: n + len(m)] += k * signal.sosfilt(signal.butter(2, 2600, 'low', fs=SR, output='sos'), m)
    return e[:, None].astype(np.float32)


def radio(x):
    """Полицейская рация (этап 9): узкая полоса, перегруз динамика, тихий шум эфира под голосом,
    щелчок тангенты перед фразой и короткое «пшш» шумоподавителя после неё."""
    m = x[:, 0].astype(np.float64); rng = np.random.default_rng(9)
    y = signal.sosfilt(signal.butter(4, [380, 3000], 'bandpass', fs=SR, output='sos'), m)
    y /= max(np.abs(y).max(), 1e-9)
    y = np.tanh(y * 3.2) / np.tanh(3.2)
    y = signal.sosfilt(signal.butter(2, [430, 2900], 'bandpass', fs=SR, output='sos'), y)
    hs = signal.sosfilt(signal.butter(2, [1200, 5200], 'bandpass', fs=SR, output='sos'), rng.standard_normal(len(y)))
    y = y + 0.022 * hs / np.abs(hs).max()                                                  # эфир шипит под голосом
    k = int(0.004 * SR); pre = np.zeros(int(0.07 * SR)); pre[:k] = 0.55 * np.hanning(k) * np.sign(np.sin(np.arange(k) * 0.9))  # щелчок тангенты
    n = int(0.2 * SR); sq = signal.sosfilt(signal.butter(2, [900, 6000], 'bandpass', fs=SR, output='sos'), rng.standard_normal(n))
    sq *= 0.32 / np.abs(sq).max() * np.exp(-np.linspace(0, 5, n)) * np.minimum(1, np.linspace(0, 12, n))   # шумоподавитель закрывается
    return np.concatenate([pre, y, sq])[:, None].astype(np.float32)


def split():
    """Склейки узнаются по содержимому, а не по имени: телефон при скачивании может назвать файл как угодно."""
    idx = json.load(open(os.path.join(A, 'raw-index.json'), encoding='utf8'))
    src_dir = os.path.join(A, 'in')
    os.makedirs(os.path.join(A, 'raw'), exist_ok=True)
    have = {}
    for f in sorted(os.listdir(src_dir)) if os.path.isdir(src_dir) else []:
        data = open(os.path.join(src_dir, f), 'rb').read()
        have[hashlib.md5(data).hexdigest()] = (f, data)
    bad = 0
    for key, b in idx['bundles'].items():
        hit = have.get(b['md5'])
        if not hit:
            same = [f for f, d in have.values() if len(d) == b['bytes']]
            print(f"  {b['file']}: нет файла с такой суммой" + (f" (по размеру похож {same[0]}, но содержимое другое)" if same else '')); bad += 1; continue
        f, data = hit
        print(f"  {b['file']}: {len(data)} байт, сумма сошлась" + ('' if f == b['file'] else f' (файл назван {f})'))
        off = 0
        for p in b['parts']:
            part = data[off: off + p['bytes']]; off += p['bytes']
            if hashlib.md5(part).hexdigest() != p['md5']: bad += 1; print('    НЕ СОШЛАСЬ сумма:', p['name'])
            open(os.path.join(A, 'raw', p['name']), 'wb').write(part)
    print('готово' if not bad else f'ошибок: {bad}')
    return bad


def active(m, rel_db, floor_db=-60.0):
    """Границы звучащей части моно-сигнала: (начало, конец) в отсчётах."""
    w = max(1, SR // 500)
    n = len(m) // w
    env = np.abs(m[: n * w]).reshape(n, w).max(1)
    th = max(env.max() * amp(rel_db), amp(floor_db))
    on = np.nonzero(env > th)[0]
    if not len(on): return 0, len(m)
    return int(on[0] * w), int(min(len(m), (on[-1] + 1) * w))


def stats():
    d = raw_dir()
    for f in sorted(os.listdir(d)):
        if not f.endswith('.mp3'): continue
        x = decode(os.path.join(d, f), 1)[:, 0]
        a, b = active(x, -40)
        seg = x[a:b] if b > a else x
        spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)))) if len(seg) > 64 else np.ones(2)
        fr = np.fft.rfftfreq(len(seg), 1 / SR) if len(seg) > 64 else np.ones(2)
        cen = float((spec * fr).sum() / max(spec.sum(), 1e-9))
        print(f"{f:22s} {len(x) / SR:6.2f} с  звучит {a / SR:5.2f}–{b / SR:5.2f}  пик {db(np.abs(x).max()):6.1f}  средн. {db(np.sqrt((seg ** 2).mean())):6.1f}  центр спектра {cen:6.0f} Гц")


def fade(x, n_in, n_out):
    x = x.copy()
    if n_in > 0: x[:n_in] *= np.linspace(0, 1, n_in)[:, None]
    if n_out > 0: x[-n_out:] *= np.linspace(1, 0, n_out)[:, None]
    return x


def build():
    cfg = json.load(open(os.path.join(A, 'sounds.json'), encoding='utf8'))
    os.makedirs(OUT, exist_ok=True)
    old = json.load(open(os.path.join(OUT, 'manifest.json'), encoding='utf8')) if os.path.exists(os.path.join(OUT, 'manifest.json')) else {}
    man = {'sync': 0.05, 'sfx': {}, 'loops': {}, 'music': {}}
    if '--fake' in sys.argv: man['fake'] = True
    # ---- короткие звуки: одна дорожка, в начале — щелчок-метка для сверки смещения после раскодирования
    gap = int(0.16 * SR)
    track = [np.zeros((int(0.3 * SR), 1), np.float32)]
    n0 = int(man['sync'] * SR); mk = np.arange(-22, 23)
    track[0][n0 - 22: n0 + 23, 0] = 0.9 * np.cos(2 * np.pi * 4000 * mk / SR) * np.hanning(45)  # метка: 1 мс тона, пик ровно в отметке
    pos = len(track[0]); rows = []; GMAX = 1.0  # громче полного размаха короткие звуки не играем: пик записи в дорожке — −1 дБ
    for s in cfg['sfx']:
        files = [f for src in s.get('from', [s['name']]) for f in takes(src)]
        use = s.get('use')
        var = []
        for f in files:
            k = int(f.rsplit('-', 1)[1].split('.')[0])
            if use and k not in use: continue
            x = decode(os.path.join(raw_dir(), f), 1)
            pk = np.abs(x).max()
            if not use and db(pk) < -30: print(f"  {f}: почти тишина (пик {db(pk):.1f} дБ) — не берём"); continue
            a, b = active(x[:, 0], s.get('trim', -42))
            a = max(0, a - int(0.004 * SR)); b = min(len(x), b + int(s.get('tail', 0.05) * SR))
            if s.get('maxDur'): b = min(b, a + int(s['maxDur'] * SR))
            x = x[a:b]
            if s.get('fx') == 'megaphone': x = megaphone(x)
            elif s.get('fx') == 'street': x = street(x)
            elif s.get('fx') == 'radio': x = radio(x)
            x = fade(x, int(0.002 * SR), int(s.get('fade', 0.03) * SR))
            x *= amp(-1.0) / max(np.abs(x).max(), 1e-6)  # в дорожке — в полный размах: так меньше шума сжатия
            # громкость при проигрывании: до заданной для этого звука, но не громче, чем позволяет запас по пикам
            lk = loud(x, 0.25); want = s.get('lufs', -22.0); drive = 1.0
            if lk + db(GMAX) < want - 0.4:
                # удар или всплеск с острым пиком: до нужной громкости не хватает запаса — пик мягко скругляется (как в студийном «клиппере»)
                lo_, hi_ = 1.0, 8.0
                for _ in range(18):
                    drive = (lo_ + hi_) / 2; y = np.tanh(x * drive); y *= amp(-1.0) / np.abs(y).max()
                    if loud(y, 0.25) + db(GMAX) < want: lo_ = drive
                    else: hi_ = drive
                x = y.astype(np.float32); lk = loud(x, 0.25)
            g = min(amp(want - lk), GMAX)
            track.append(x); track.append(np.zeros((gap, 1), np.float32))
            var.append([round(pos / SR, 4), round(len(x) / SR, 4), round(float(g), 3)]); pos += len(x) + gap
            rows.append(f"    {f:20s} {len(x) / SR:4.2f} с  в дорожке {lk:6.1f} LUFS → усиление {g:4.2f} → {lk + db(g):6.1f} (цель {want:.0f})" + (f'  пик скруглён ×{drive:.1f}' if drive > 1 else '') + ('  упёрлось в запас по пикам' if lk + db(g) < want - 0.5 else ''))
        if var: man['sfx'][s['name']] = var
        else: print(f"  {s['name']}: нет записей")
    tr = np.concatenate(track)
    n = encode(tr, os.path.join(OUT, 'sfx.mp3'), 128)
    print(f"  sfx.mp3: {len(man['sfx'])} звуков, {sum(len(v) for v in man['sfx'].values())} записей, {len(tr) / SR:.1f} с, {n // 1024} КБ")
    if '-v' in sys.argv: print('\n'.join(rows))
    # ---- голоса пассажиров: своя дорожка (игра качает её после старта), в начале та же метка
    # с этапа 11.3 — и английская дорожка: art/audio/voice-en.json → voice-en.mp3 (записи ve_*), в манифесте voice_en
    vc = cfg.get('voice')
    for vlist, vfile, vpre, vkey in (('voice.json', 'voice.mp3', 'v_', 'voice'), ('voice-en.json', 'voice-en.mp3', 've_', 'voice_en'), ('street.json', 'street.mp3', 'vs_', 'street'), ('heist.json', 'heist.mp3', 'vh_', 'heist')):  # street — голоса улиц и магазинов (этап 29)
      if vc and os.path.exists(os.path.join(A, vlist)):
        lines = json.load(open(os.path.join(A, vlist), encoding='utf8'))['lines']
        vt = [track[0].copy()]; pos = len(vt[0]); vman = {}; rows = []
        vgap = int(vc.get('gap', 0.30) * SR)  # пауза между репликами: в ней начинается и кончается кусок, который игра раскодирует отдельно
        for l in lines:
            files = [l['src']] if l.get('src') else takes(vpre + l['id'])  # src и cut — реплика из общей записи актёра
            if not files or not os.path.exists(os.path.join(raw_dir(), files[0])): print(f"  голос {vpre}{l['id']}: нет записи"); continue
            x = decode(os.path.join(raw_dir(), files[0]), 1)
            if l.get('cut'): x = x[int(l['cut'][0] * SR): int(l['cut'][1] * SR)]
            a, b = active(x[:, 0], vc.get('trim', -46))
            a = max(0, a - int(0.012 * SR)); b = min(len(x), b + int(vc.get('tail', 0.09) * SR))
            x = x[a:b]
            if l.get('fx') == 'megaphone': x = megaphone(x)
            if l.get('fx') == 'street': x = street(x)
            x = fade(x, int(0.004 * SR), int(vc.get('fade', 0.05) * SR))
            x *= amp(-1.0) / max(np.abs(x).max(), 1e-6)
            lk = loud(x, 0.25); want = l.get('lufs', vc.get('lufs', -17.5)); drive = 1.0
            if lk < want - 0.4:  # тихая речь с острыми пиками: пики мягко скругляются, пока громкость не дойдёт до нужной
                lo_, hi_ = 1.0, 6.0
                for _ in range(16):
                    drive = (lo_ + hi_) / 2; y = np.tanh(x * drive); y *= amp(-1.0) / np.abs(y).max()
                    if loud(y, 0.25) < want: lo_ = drive
                    else: hi_ = drive
                x = y.astype(np.float32); lk = loud(x, 0.25)
            g = min(amp(want - lk), 1.0)
            vt.append(x); vt.append(np.zeros((vgap, 1), np.float32))
            vman[l['id']] = [round(pos / SR, 4), round(len(x) / SR, 4), round(float(g), 3)]; pos += len(x) + vgap
            rows.append(f"    {l['id']:15s} {len(x) / SR:4.2f} с  в дорожке {lk:6.1f} LUFS → усиление {g:4.2f}" + (f'  пик скруглён ×{drive:.1f}' if drive > 1 else '') + ('  рупор' if l.get('fx') else ''))
        if vman:
            vtr = np.concatenate(vt); n = encode(vtr, os.path.join(OUT, vfile), vc.get('kbps', 80))
            fr = mp3_frames(open(os.path.join(OUT, vfile), 'rb').read())
            for k, (o, du, g) in vman.items():  # кусок реплики: [.., байт начала, байт конца, место начала речи в раскодированном куске, с]
                fa = max(0, (int(round(o * SR)) + MP3_DELAY) // 1152 - VPRE); fb = min(len(fr) - 1, (int(round((o + du) * SR)) + MP3_DELAY) // 1152 + VPOST)
                vman[k] = [o, du, g, fr[fa][0], fr[fb][0] + fr[fb][1], round((o * SR + MP3_DELAY - fa * 1152) / SR, 4)]
            # head — проба раскодировщика: кусок с началом дорожки [байт начала, байт конца, где в нём должен оказаться щелчок-метка, с]
            man[vkey] = {'file': vfile, 'kbps': vc.get('kbps', 80), 'head': [fr[0][0], fr[13][0] + fr[13][1], round((man['sync'] * SR + MP3_DELAY) / SR, 4)], 'lines': vman}
            print(f"  {vfile}: {len(vman)} реплик, {len(vtr) / SR:.1f} с, {n // 1024} КБ")
            if '-v' in sys.argv: print('\n'.join(rows))
    # ---- петли: нужный отрезок записи, чистка, шов без щелчка, по краям запас из другого конца петли
    pad = int(0.25 * SR)
    for s in cfg['loops']:
        if s.get('keep'):  # собрана раньше (в «Такси»): файл и границы петли — как были
            l = old.get('loops', {}).get(s['name'])
            if l and os.path.exists(os.path.join(OUT, l['file'])): man['loops'][s['name']] = l; print(f"  loop-{s['name']}.mp3: как была")
            else: print(f"  {s['name']}: нет собранной петли")
            continue
        files = takes(s['name'])
        if not files: print(f"  {s['name']}: нет записи"); continue
        ch = s.get('ch', 2)
        x = decode(os.path.join(raw_dir(), files[(s.get('use') or [1])[0] - 1]), ch).astype(np.float64)
        nom = int(round(s['sec'] * SR))
        if len(x) > nom: x = x[:nom]
        if s.get('cut'): x = x[int(s['cut'][0] * SR): int(s['cut'][1] * SR)]           # только ровная часть записи
        if s.get('hp'): x = signal.sosfiltfilt(signal.butter(6, s['hp'], 'high', fs=SR, output='sos'), x, axis=0)   # срез низа
        for f0 in s.get('notch', []):                                                    # узкая вырезка постороннего гула
            b_, a_ = signal.iirnotch(f0, 12, fs=SR); x = signal.filtfilt(b_, a_, x, axis=0)
        if s.get('flat'):                                                                # выровнять громкость по ходу записи
            w = int(0.05 * SR); m = x.mean(1); e = np.sqrt(np.convolve(m ** 2, np.ones(w) / w, 'same')); k = int(0.3 * SR)
            e = np.convolve(np.pad(e, k, mode='reflect'), np.hanning(2 * k + 1) / np.hanning(2 * k + 1).sum(), 'same')[k:-k]
            x *= (np.clip(np.median(e) / np.maximum(e, 1e-6), 0.4, 3.0) ** s['flat'])[:, None]
        xf = int(s.get('xfade', 0.04) * SR)
        y, corr = seam(x, xf, s.get('search', 0.0), s.get('match', 0.0), s.get('head', 0.25), s.get('tail', 0.1), s.get('beat', 0.0))
        y *= amp(s.get('lufs', -24.0) - loud(y))
        if s.get('ceil') is not None:                                                    # редкие острые всплески мягко прижать
            cl = amp(s['ceil']); y = cl * np.tanh(y / cl); y *= amp(s.get('lufs', -24.0) - loud(y))
        pk = np.abs(y).max()
        if pk > 0.9: y *= 0.9 / pk
        z = np.concatenate([y[-pad:], y, y[:pad]])
        n = encode(z, os.path.join(OUT, f"loop-{s['name']}.mp3"), s.get('kbps', 128 if ch == 2 else 96))
        # границы петли — с точностью до доли отсчёта: у ровного тона (сирена) сдвиг шва на пару отсчётов уже слышен как щелчок
        man['loops'][s['name']] = {'file': f"loop-{s['name']}.mp3", 'start': round(pad / SR, 6), 'end': round((pad + len(y)) / SR, 6)}
        print(f"  loop-{s['name']}.mp3: {len(y) / SR:.2f} с, схожесть концов на шве {corr:.2f}, громкость {loud(y):.1f} LUFS, пик {db(np.abs(y).max()):.1f} дБ, {n // 1024} КБ")
    # ---- музыка: запись кладётся как есть, без второго сжатия; игра сама пропускает тишину в начале,
    #      выравнивает громкость тем между собой (gain) и плавно уводит звук перед концом (end)
    for s in cfg['music']:
        if s.get('keep'):
            m = old.get('music', {}).get(s['name'])
            if m and os.path.exists(os.path.join(OUT, m['file'])): man['music'][s['name']] = m; print(f"  music-{s['name']}.mp3: как была")
            else: print(f"  {s['name']}: нет собранной темы")
            continue
        files = takes(s['name'])
        if not files: print(f"  {s['name']}: нет записи"); continue
        src = os.path.join(raw_dir(), files[(s.get('use') or [1])[0] - 1])
        x = decode(src, 2); m = x.mean(1)
        a, b = active(m, -50)
        end = min(len(x), b + int(0.25 * SR)) / SR
        if s.get('end'): end = min(end, s['end'])
        lk = loud_gated(x[a: int(end * SR)])
        gain = float(np.clip(amp(s.get('lufs', -15.0) - lk), 0.3, 1.0))
        f = f"music-{s['name']}.mp3"
        shutil.copyfile(src, os.path.join(OUT, f)); n = os.path.getsize(os.path.join(OUT, f))
        man['music'][s['name']] = {'file': f, 'dur': round(len(x) / SR, 2), 'start': round(max(0, a / SR - 0.02), 2), 'end': round(end, 2), 'gain': round(gain, 3)}
        print(f"  {f}: {len(x) / SR:.1f} с, играет {a / SR:.2f}–{end:.2f}, громкость {lk:.1f} LUFS → усиление {gain:.2f} → {lk + db(gain):.1f}, {n // 1024} КБ")
    # ---- музыка погони (этап 18): три темы одного темпа (120 ударов в минуту, такт 2 с, фраза 8 с) — игра держит
    #      их в памяти и крутит отрезок ls…le по кругу; при первом входе тема играет с начала. Шов сведён здесь:
    #      последняя секунда петли плавно переходит в секунду перед ls, а после le в файле лежит начало петли —
    #      поэтому прыжок le → ls не слышен, даже если раскодировщик браузера сдвинет запись на десятки миллисекунд
    man['heat'] = {}
    for s in cfg.get('heat', []):
        files = takes(s['name'])
        if not files: print(f"  {s['name']}: нет записи"); continue
        x = decode(os.path.join(raw_dir(), files[(s.get('use') or [1])[0] - 1]), 2).astype(np.float64)
        a, b = int(round(s['ls'] * SR)), min(len(x), int(round(s['le'] * SR))); nx = int(round(s.get('xfade', 1.0) * SR))
        y = x[:b].copy(); w = (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, nx)))[:, None]
        y[b - nx: b] = y[b - nx: b] * (1 - w) + x[a - nx: a] * w
        y = np.concatenate([y, x[a: a + int(0.3 * SR)]])
        lk = loud_gated(y[:b]); gain = float(np.clip(amp(s.get('lufs', -16.0) - lk), 0.3, 1.0))
        pk = np.abs(y).max()
        if pk > 0.97: y *= 0.97 / pk
        f = f"heat-{s['name']}.mp3"; n = encode(y.astype(np.float32), os.path.join(OUT, f), s.get('kbps', 160))
        man['heat'][s['name']] = {'file': f, 'dur': round(len(y) / SR, 3), 'ls': round(a / SR, 6), 'le': round(b / SR, 6), 'bar': s.get('bar', 2.0), 'gain': round(gain, 3)}
        print(f"  {f}: петля {a / SR:.2f}–{b / SR:.2f} с, шов {nx / SR:.2f} с, громкость {lk:.1f} LUFS → усиление {gain:.2f}, {n // 1024} КБ")
    # ---- короткие музыкальные сигналы (этап 18): «Потрачено», «Арестован», «Оторвались» — тишина по краям срезана, конец затухает
    man['sting'] = {}
    for s in cfg.get('stings', []):
        files = takes(s['name'])
        if not files: print(f"  {s['name']}: нет записи"); continue
        x = decode(os.path.join(raw_dir(), files[(s.get('use') or [1])[0] - 1]), 2).astype(np.float64)
        a, b = active(x.mean(1), -48)
        y = x[max(0, a - int(0.005 * SR)): min(len(x), b + int(0.05 * SR))].copy()
        if s.get('max'): y = y[: int(s['max'] * SR)]
        fo = min(len(y) // 3, int(s.get('fade', 0.6) * SR)); y[-fo:] *= (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, fo)))[:, None]
        # громкость выравнивается в самом файле (тихий сигнал можно и усилить), пик — не выше −1 дБ
        lk = loud_gated(y); k = min(amp(s.get('lufs', -16.0) - lk), amp(-1.0) / max(np.abs(y).max(), 1e-6)); y *= k
        f = f"sting-{s['name']}.mp3"; n = encode(y.astype(np.float32), os.path.join(OUT, f), s.get('kbps', 160))
        man['sting'][s['name']] = {'file': f, 'dur': round(len(y) / SR, 3), 'gain': 1}
        print(f"  {f}: {len(y) / SR:.2f} с (звучало {a / SR:.2f}–{b / SR:.2f}), громкость {lk:.1f} → {loud_gated(y):.1f} LUFS ({db(k):+.1f} дБ), пик {db(np.abs(y).max()):.1f} дБ, {n // 1024} КБ")
    json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    tot = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith('.mp3'))
    print(f"манифест: assets/audio/manifest.json; всего {tot / 1e6:.2f} МБ")


def check():
    """Проверка собранных файлов после сжатия в MP3: тишина между звуками дорожки, метка, швы петель."""
    man = json.load(open(os.path.join(OUT, 'manifest.json'), encoding='utf8')); bad = 0
    x = decode(os.path.join(OUT, 'sfx.mp3'), 1)[:, 0]
    mk = int(np.argmax(np.abs(x[: int(0.3 * SR)]))); d = mk / SR - man['sync']
    print(f"  метка дорожки: {mk / SR:.4f} с (сдвиг {d * 1000:+.1f} мс), высота {np.abs(x[mk]):.2f}"); bad += abs(d) > 0.004
    worst_gap = -200.0; low = []
    spans = sorted((o, o + du, n) for n, v in man['sfx'].items() for o, du, *_ in v)
    for i, (a, b, n) in enumerate(spans):
        pk = db(np.abs(x[int(a * SR): int(b * SR)]).max())
        if pk < -4 or pk > 1.5: low.append(f'{n} {pk:.1f}')
        nxt = spans[i + 1][0] if i + 1 < len(spans) else len(x) / SR
        g = x[int((b + 0.03) * SR): int((nxt - 0.02) * SR)]
        if len(g): worst_gap = max(worst_gap, db(np.abs(g).max()))
    print(f"  дорожка: {len(spans)} записей; самый громкий остаток между ними {worst_gap:.0f} дБ; пики вне нормы: {low or 'нет'}"); bad += worst_gap > -45 or bool(low)
    for n, l in man['loops'].items():
        z = decode(os.path.join(OUT, l['file']), 2).mean(1); a, b = int(round(l['start'] * SR)), int(round(l['end'] * SR)); y = z[a:b]
        two_ = np.concatenate([y, y]); j = len(y)
        dif = np.abs(np.diff(two_)); typ = np.percentile(dif[: j - 2000], 99.9); jump = dif[j - 3: j + 3].max()
        w = int(0.02 * SR); e = lambda q: db(np.sqrt((q ** 2).mean()))
        body = np.array([e(y[k: k + w]) for k in range(0, len(y) - w, w)])
        around = [e(two_[j - 2 * w: j - w]), e(two_[j - w: j]), e(two_[j: j + w]), e(two_[j + w: j + 2 * w])]
        step = max(abs(around[1] - around[2]), abs(around[0] - around[1]), abs(around[2] - around[3])); typ_step = np.percentile(np.abs(np.diff(body)), 95)
        big = np.percentile(np.abs(np.diff(body)), 99.5)
        ok = jump <= typ * 1.5 and step <= max(big, 3.0)
        print(f"  петля {n:12s} {len(y) / SR:5.2f} с: скачок на шве {jump / max(typ, 1e-9):.2f} от обычного наибольшего, ступенька громкости {step:.1f} дБ (в самой записи обычно до {typ_step:.1f}, изредка до {big:.1f}) — {'норма' if ok else 'ПРОВЕРИТЬ'}"); bad += not ok
    for vkey in ('voice', 'voice_en', 'street', 'heist'):
      if man.get(vkey):
        VM = man[vkey]
        v = decode(os.path.join(OUT, VM['file']), 1)[:, 0]
        mk = int(np.argmax(np.abs(v[: int(0.3 * SR)]))); d = mk / SR - man['sync']
        sp = sorted((q[0], q[0] + q[1], n) for n, q in VM['lines'].items()); wg = -200.0; low = []
        for i, (a, b, n) in enumerate(sp):
            pk = db(np.abs(v[int(a * SR): int(b * SR)]).max())
            if pk < -4 or pk > 1.5: low.append(f'{n} {pk:.1f}')
            nxt = sp[i + 1][0] if i + 1 < len(sp) else len(v) / SR
            g = v[int((b + 0.03) * SR): int((nxt - 0.02) * SR)]
            if len(g): wg = max(wg, db(np.abs(g).max()))
        print(f"  {VM['file']}: {len(sp)} реплик, метка со сдвигом {d * 1000:+.1f} мс; самый громкий остаток между ними {wg:.0f} дБ; пики вне нормы: {low or 'нет'}"); bad += abs(d) > 0.004 or wg > -45 or bool(low)
        # куски: каждая реплика, раскодированная отдельно, должна совпасть с собой же в целой дорожке и лежать в тишине с обеих сторон
        raw = open(os.path.join(OUT, VM['file']), 'rb').read(); sh = []; worst = []; kb = VM.get('kbps', 80)
        hd = VM.get('head')
        if hd:
            r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'mp3', '-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], input=raw[hd[0]:hd[1]], capture_output=True)
            y = np.frombuffer(r.stdout, np.float32); mk2 = int(np.argmax(np.abs(y))) if len(y) else 0
            okh = len(y) > 0 and abs(mk2 / SR - hd[2]) < 0.004 and np.abs(y[mk2]) > 0.3
            print(f"  проба раскодировщика: метка в куске на {mk2 / SR:.4f} с (ждали {hd[2]:.4f}), высота {np.abs(y[mk2]) if len(y) else 0:.2f} — {'норма' if okh else 'НЕ НА МЕСТЕ'}"); bad += not okh
        else: print('  проба раскодировщика: в манифесте нет'); bad += 1
        for n, q in VM['lines'].items():
            if len(q) < 6: worst.append(f'{n}: нет границ куска'); continue
            o, du, _g, b0, b1, pre = q
            r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'mp3', '-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], input=raw[b0:b1], capture_output=True)
            y = np.frombuffer(r.stdout, np.float32); seg = v[int(round(o * SR)): int(round((o + du) * SR))]
            if r.returncode or len(y) < len(seg): worst.append(f'{n}: кусок не раскодирован'); continue
            T = (b1 - b0) / (kb * 125); ax, bx = active(seg, -40); ay, by = active(y, -40)
            shift = (ay - pre * SR - ax) / SR; sh.append(shift)
            cut = int((pre - 0.05) * SR); head = db(np.abs(y[: max(cut, 1)]).max()); tail = db(np.abs(y[min(len(y) - 1, int((pre + du + 0.012) * SR)):]).max())  # после конца реплики (с её затуханием) — тишина
            e = lambda z: db(np.sqrt((z.astype(np.float64) ** 2).mean()))
            why = []
            if abs(len(y) / SR - T) > 0.06: why.append(f'длина {len(y) / SR:.3f} с вместо {T:.3f}')
            if not -0.045 <= shift <= 0.03: why.append(f'сдвиг {shift * 1000:+.0f} мс')
            if abs((by - ay) - (bx - ax)) > 0.02 * SR: why.append(f'звучит {(by - ay) / SR:.2f} с вместо {(bx - ax) / SR:.2f}')
            if abs(e(y[ay:by]) - e(seg[ax:bx])) > 0.5: why.append(f'громкость {e(y[ay:by]) - e(seg[ax:bx]):+.1f} дБ')
            if head > -50: why.append(f'до речи не тишина ({head:.0f} дБ)')
            if tail > -50: why.append(f'после реплики не тишина ({tail:.0f} дБ)')
            if len(y) / SR - (pre + du) < 0.05: why.append('мал запас после реплики')
            if why: worst.append(n + ': ' + ', '.join(why))
        if sh: print(f"  {VM['file']}, куски: {len(sh)} реплик раскодированы по одной, сдвиг начала речи {min(sh) * 1000:+.1f}…{max(sh) * 1000:+.1f} мс; замечания: {worst[:6] or 'нет'}" + (f' и ещё {len(worst) - 6}' if len(worst) > 6 else ''))
        else: print('  куски:', worst[:6])
        bad += bool(worst)
    for n, m in man['music'].items():
        ok = os.path.exists(os.path.join(OUT, m['file'])) and 0 <= m['start'] < m['end'] <= m['dur'] + 0.01 and 0.3 <= m['gain'] <= 1.0
        if not ok: print('  музыка: непорядок в описании', n, m); bad += 1
    for n, m in man.get('heat', {}).items():  # темы погони (этап 18): после конца петли в файле — её начало, ступенька на шве не больше обычной
        z = decode(os.path.join(OUT, m['file']), 2); i, j, k = int(round(m['le'] * SR)), int(round(m['ls'] * SR)), int(0.25 * SR)
        sa, sb = z[i: i + k].mean(1), z[j: j + k].mean(1); cc = float(np.dot(sa, sb) / (np.linalg.norm(sa) * np.linalg.norm(sb) + 1e-9))
        st = float(np.abs(z[i - 1] - z[j]).max()); typ = float(np.percentile(np.abs(np.diff(z[j - k: j + k], axis=0)).max(1), 99))
        ok = cc > 0.9 and st <= typ and 0 < m['ls'] < m['le'] <= m['dur'] and 0.3 <= m['gain'] <= 1.0
        print(f"  {m['file']}: после конца петли — её начало (схожесть {cc:.3f}), ступенька на шве {st:.4f} (99 % обычных — до {typ:.4f})" + ('' if ok else ' — НЕ ТАК'))
        bad += not ok
    for n, m in man.get('sting', {}).items():
        z = decode(os.path.join(OUT, m['file']), 2); tail = db(np.abs(z[-int(0.05 * SR):]).max()); pk = db(np.abs(z).max())
        ok = 1.0 < m['dur'] < 12 and tail < pk - 20 and pk < 0.5
        print(f"  {m['file']}: {m['dur']:.2f} с, пик {pk:.1f} дБ, конец {tail:.1f} дБ" + ('' if ok else ' — НЕ ТАК')); bad += not ok
    print('проверка пройдена' if not bad else f'замечаний: {bad}')
    return bad


def fake():
    """Заглушки той же длины, что настоящие записи: тон своей высоты у каждого звука."""
    cfg = json.load(open(os.path.join(A, 'sounds.json'), encoding='utf8'))
    d = os.path.join(A, 'raw-fake'); os.makedirs(d, exist_ok=True)
    k = 0
    for grp in ('sfx', 'loops', 'music', 'heat', 'stings'):
        for s in cfg.get(grp, []):
            for t in range(1, s.get('takes', 1) + 1):
                n = int(s['sec'] * SR); tt = np.arange(n) / SR; f0 = 220 * 2 ** ((k % 24) / 12); k += 1
                x = 0.5 * np.sin(2 * np.pi * f0 * tt)
                if grp == 'sfx': x *= np.exp(-tt * 6); x[: int(0.05 * SR)] = 0
                x = np.stack([x, x], 1).astype(np.float32)
                encode(x, os.path.join(d, f"{s['name']}-{t}.mp3"), 96)
    print('заглушки:', len(os.listdir(d)), 'файлов в art/audio/raw-fake')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'split': sys.exit(1 if split() else 0)
    elif cmd == 'stats': stats()
    elif cmd == 'build': build()
    elif cmd == 'check': sys.exit(1 if check() else 0)
    elif cmd == 'fake': fake()
    else: print(__doc__)
