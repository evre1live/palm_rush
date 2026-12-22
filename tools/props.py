#!/usr/bin/env python3
"""Здания и предметы из Tripo → файлы для игры (перенесено из «Такси», этап 6 PALM RUSH).

    python3 tools/props.py [id …] [--mask]    модели групп landmark и prop из art/models.json, у которых есть сырой файл
                                              --mask — рядом в shots/models/<id>-glow.png картинка: что будет светиться

Читает art/tripo/raw/<id>.glb и пишет в assets/models/ сетку, текстуры и строку манифеста — в том же виде, что у машин.
Модель поворачивается входом к +Z, стены выравниваются по осям, плита-основание уходит под тротуар.
Настройки модели в art/models.json:
    yaw    — на сколько градусов повернуть вокруг вертикали, чтобы вход смотрел на +Z (мелкий перекос убирается сам);
    w      — ширина (по X после поворота) в метрах: под неё подбирается масштаб; либо h — высота, либо l — длина (по Z);
    slab   — false, если у модели нет плиты-основания; base — высота верха плиты над низом модели в долях высоты (если сама не нашлась);
    door   — смещение входа по X от середины стен, м (к нему привязывается остановка);
    pole   — начало координат — середина столба (для фонаря), а не середина «стен»
    skirt  — ниже какой высоты над тротуаром срезать кромки плиты и коврики (по умолчанию 0,22 м; у мелкого предмета — 0);
    reach  — у фонаря: вытянуть руку с плафоном от столба {"y": выше какой высоты, "from", "to": от и до какого расстояния от столба тянуть, "add": на сколько метров}
    hue    — перекраска: [{"from": [от, до], "to": куда, "sat": 1, "val": 1, "smin": 0.15}] — оттенки в градусах
    glow   — что светится вечером: [{"hue": [от, до], "sat": 0.4, "val": 0.6, "y": [от, до], "k": 1}] — оттенок в градусах,
             насыщенность и яркость не ниже; "x", "y", "z" — где на модели (метры); "core": N — заодно почти белая сердцевина
             трубок в N точках текстуры от найденного; "face": "front" — только фасад; "tint": "ffd08a" — найденное ещё и
             перекрашивается в этот цвет (серое стекло становится окном, в котором горит свет); "open": N — убрать найденное
             тоньше N точек текстуры (блики по краям деталей, которые ночью светились бы трещинами);
    tex    — сторона текстуры (по умолчанию 1024); рядом кладётся вдвое меньшая — для телефонов.
    whole  — true: предмет целиком, ничего не срезать (шляпа, антикрыло — этап 19); deskew: false — не выравнивать по осям
Нужны numpy и Pillow.
"""
import base64, json, os, struct, sys
import numpy as np
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cars import read_glb, ROOT, RAW, OUT  # noqa: E402

CURB = 0.14


def wrap1(u): return np.where((u >= 0) & (u <= 1), u, u % 1.0)  # ровно 1,0 — это край текстуры, а не 0: иначе треугольник тянется через всю текстуру (этап 21)

def hsv(rgb):
    r, g, b = [rgb[..., i].astype(np.float32) / 255 for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b); mn = np.minimum(np.minimum(r, g), b); d = mx - mn
    h = np.zeros_like(mx); nz = d > 1e-5
    rc = nz & (mx == r); gc = nz & (mx == g) & ~rc; bc = nz & ~rc & ~gc
    h[rc] = ((g - b)[rc] / d[rc]) % 6; h[gc] = (b - r)[gc] / d[gc] + 2; h[bc] = (r - g)[bc] / d[bc] + 4
    return h * 60, np.where(mx > 1e-5, d / np.maximum(mx, 1e-5), 0), mx


def rot_y(P, N, deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a)
    R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return P @ R.T, N @ R.T


def texel_map(P, N, UV, IDX, T):
    """Для каждой точки текстуры: где она на модели и куда смотрит (карты T×T×3) и занята ли."""
    pm = np.zeros((T, T, 3), np.float32); nm = np.zeros((T, T, 3), np.float32); hit = np.zeros((T, T), bool)
    uv = (UV % 1.0) * T
    for t3 in IDX:
        a, b, c = uv[t3]
        x0 = max(int(np.floor(min(a[0], b[0], c[0]))), 0); x1 = min(int(np.ceil(max(a[0], b[0], c[0]))), T - 1)
        y0 = max(int(np.floor(min(a[1], b[1], c[1]))), 0); y1 = min(int(np.ceil(max(a[1], b[1], c[1]))), T - 1)
        if x1 < x0 or y1 < y0: continue
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12: continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / d; l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d; l3 = 1 - l1 - l2
        e = -0.6 / max(1.0, np.sqrt(abs(d)))
        ins = (l1 >= e) & (l2 >= e) & (l3 >= e)
        if not ins.any(): continue
        p3 = P[t3]; n = np.cross(p3[1] - p3[0], p3[2] - p3[0]); n = n / max(np.linalg.norm(n), 1e-12)
        pm[y0:y1 + 1, x0:x1 + 1][ins] = (l1[..., None] * p3[0] + l2[..., None] * p3[1] + l3[..., None] * p3[2])[ins]
        nm[y0:y1 + 1, x0:x1 + 1][ins] = n
        hit[y0:y1 + 1, x0:x1 + 1][ins] = True
    return pm, nm, hit


def build(m, spec, mask=False):
    mid = m['id']
    P, N, UV, IDX, img = read_glb(os.path.join(RAW, mid + '.glb'))
    assert img is not None, 'в файле нет текстуры цвета'
    P, N = rot_y(P, N, m.get('yaw', 0))
    # мелкий перекос: куда смотрят стены (по площади), остаток от деления на 90°
    tri = P[IDX]; nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); area = np.linalg.norm(nrm, axis=1) / 2; un = nrm / np.maximum(area[:, None] * 2, 1e-12)
    wq = np.abs(un[:, 1]) < 0.2
    ang = np.degrees(np.arctan2(un[wq, 0], un[wq, 2])) % 90
    hist, _ = np.histogram(ang, bins=180, range=(0, 90), weights=area[wq]); hist = hist + np.roll(hist, 1) + np.roll(hist, -1)
    pk = (int(np.argmax(hist)) + 0.5) * 0.5
    dd = (ang - pk + 45) % 90 - 45; near = np.abs(dd) < 4
    skew = pk + float(np.average(dd[near], weights=area[wq][near])) if near.any() else 0.0
    skew = (skew + 45) % 90 - 45
    if abs(skew) > 0.15 and m.get('deskew', True): P, N = rot_y(P, N, -skew)  # нормаль под углом skew к +Z → к +Z
    ext = P.max(0) - P.min(0)
    k = m['w'] / ext[0] if 'w' in m else m['h'] / ext[1] if 'h' in m else m['l'] / ext[2] if 'l' in m else 1.0  # l — длина по Z (судно)
    P = P * k
    P[:, 1] -= P[:, 1].min()
    H0 = float(P[:, 1].max())
    # плита-основание: самая большая горизонтальная площадка в нижней части модели; её верх уходит чуть под тротуар
    tri = P[IDX]; cen = tri.mean(1); nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); area = np.linalg.norm(nrm, axis=1) / 2; un = nrm / np.maximum(area[:, None] * 2, 1e-12)
    slab_top = 0.0
    if 'base' in m: slab_top = float(m['base']) * H0
    elif m.get('slab', True):
        q = (un[:, 1] > 0.92) & (cen[:, 1] < H0 * 0.14)
        if q.any():
            # верх плиты неровный: берём самую большую площадку и всё, что лежит вплотную выше неё, — под тротуар уходит плита целиком
            hist, edges = np.histogram(cen[q, 1], bins=60, range=(0, H0 * 0.14), weights=area[q]); i = int(np.argmax(hist)); pk = hist[i]
            for j in range(i + 1, len(hist)):
                if edges[j] > edges[i] + 0.35: break
                if hist[j] > pk * 0.08: i = j
            slab_top = float(edges[i + 1])
    P[:, 1] += (CURB - 0.02 - slab_top) if slab_top > 0.02 else CURB - 0.02
    # то, что целиком под тротуаром (плита, дно), в игру не идёт
    under = (P[IDX][:, :, 1] < CURB - 0.005).all(1)
    if m.get('whole'): under[:] = False  # предмет целиком (шляпа, антикрыло — этап 19): ничего не срезать
    if under.any(): print(f'  под землёй убрано треугольников: {int(under.sum())}'); IDX = IDX[~under]; un = un[~under]; area = area[~under]
    H = float(P[:, 1].max())
    # стены (всё, что заметно выше земли): по ним столкновения и место на участке; середина стен — начало координат
    tri = P[IDX]; cen = tri.mean(1)
    wq = (np.abs(un[:, 1]) < 0.3) & (cen[:, 1] > CURB + 0.6) & (cen[:, 1] < CURB + max(3.0, H * 0.3))
    # стены — самый большой связный кусок модели в поясе от 0,6 до 3,2 м над тротуаром: отдельно стоящие столбы, вазоны
    # и колонны крыльца в него не входят, козырьки и карнизы выше пояса — тоже
    b0, b1, cs = CURB + 0.6, CURB + min(3.2, max(2.0, H * 0.3)), 0.3
    if H - CURB < 1.0: b0, b1, cs = CURB - 0.05, H + 1.0, 0.03   # мелкий предмет (сумка, этап 9): «стены» — весь предмет, клетка мельче
    band = (cen[:, 1] > b0) & (cen[:, 1] < b1)
    tb_ = tri[band]; pts = np.concatenate([tb_.reshape(-1, 3), tb_.mean(1), (tb_[:, 0] + tb_[:, 1]) / 2, (tb_[:, 1] + tb_[:, 2]) / 2, (tb_[:, 2] + tb_[:, 0]) / 2])[:, [0, 2]]
    cell = np.floor(pts / cs).astype(int); occ = {tuple(c) for c in cell}; seen = set(); comps = []
    for k0 in occ:
        if k0 in seen: continue
        comp, stack = [], [k0]; seen.add(k0)
        while stack:
            c = stack.pop(); comp.append(c)
            for dx in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    n = (c[0] + dx, c[1] + dz)
                    if n in occ and n not in seen: seen.add(n); stack.append(n)
        comps.append(np.array(comp))
    # здание бывает из нескольких кусков (раскрытые ворота гаража делят контур, у маяка башня и домик стоят рядом): берём все крупные
    big = max(len(c) for c in comps); a = np.concatenate([c for c in comps if len(c) >= 0.25 * big])
    inb = np.isin(cell[:, 0] * 100003 + cell[:, 1], a[:, 0] * 100003 + a[:, 1]); mp = pts[inb]
    cb = [float(np.percentile(mp[:, 0], 0.4)), float(np.percentile(mp[:, 1], 0.4)), float(np.percentile(mp[:, 0], 99.6)), float(np.percentile(mp[:, 1], 99.6))]
    # уточнение: если по оси есть две большие плоские стены (главный фасад и задняя стена), берём их — крыльцо и пристройки
    # тогда остаются снаружи; у стеклянных и круглых зданий таких плоскостей нет — остаётся рамка связного куска
    def face_line(axis, sign):
        q = wq & (un[:, axis] * sign > 0.8)
        if not q.any(): return None
        v = cen[q, axis]; hist, edges = np.histogram(v, bins=200, weights=area[q]); thr = hist.max() * 0.25
        idx = np.nonzero(hist > thr)[0]; i = idx[-1] if sign > 0 else idx[0]
        return float((edges[i] + edges[i + 1]) / 2)
    wb = list(cb)
    for ax_, (i0, i1) in ((0, (0, 2)), (2, (1, 3))):
        a0, a1 = face_line(ax_, -1), face_line(ax_, 1)
        if a0 is not None and a1 is not None and a1 - a0 >= 0.6 * (cb[i1] - cb[i0]) and a0 > cb[i0] - 0.5 and a1 < cb[i1] + 0.5: wb[i0], wb[i1] = a0, a1
    ox, oz = (wb[0] + wb[2]) / 2, (wb[1] + wb[3]) / 2
    P[:, 0] -= ox; P[:, 2] -= oz; wb = [wb[0] - ox, wb[1] - oz, wb[2] - ox, wb[3] - oz]
    # «pole»: начало координат — середина столба (фонарь): берётся тонкая часть от 1,5 до 3,5 м над тротуаром
    if m.get('pole'):
        bd = (P[:, 1] > CURB + 1.5) & (P[:, 1] < CURB + 3.5); q2 = P[bd][:, [0, 2]]; c2 = (q2.min(0) + q2.max(0)) / 2
        P[:, 0] -= c2[0]; P[:, 2] -= c2[1]; wb = [wb[0] - c2[0], wb[1] - c2[1], wb[2] - c2[0], wb[3] - c2[1]]
        print(f'  середина столба сдвинута на ({c2[0]:.2f}, {c2[1]:.2f}), столб {np.ptp(q2[:, 0]):.2f}×{np.ptp(q2[:, 1]):.2f} м')
    # «reach»: рука фонаря с плафоном вытягивается от столба — плафон встаёт туда же, где он у фонаря из кода (ночью там рисуется ореол):
    # всё выше y, что дальше from от столба (в сторону руки), сдвигается наружу, к to — на add целиком; между ними рука растягивается
    if 'reach' in m:
        rc = m['reach']; up = P[:, 1] > rc['y']; d = P[up][:, [0, 2]].mean(0); d = d / np.linalg.norm(d)
        t = P[:, 0] * d[0] + P[:, 2] * d[1]; sh = rc['add'] * np.clip((t - rc['from']) / (rc['to'] - rc['from']), 0, 1) * up
        P[:, 0] += d[0] * sh; P[:, 2] += d[1] * sh
        gq = up & (t > rc['to']); gc = P[gq].mean(0); print(f'  рука вытянута на {rc["add"]} м в сторону ({d[0]:.2f}, {d[1]:.2f}); плафон: ({gc[0]:.2f}, {gc[1]:.2f}, {gc[2]:.2f}), от столба {np.hypot(gc[0], gc[2]):.2f} м')
    tri = P[IDX]; cen = tri.mean(1)
    # кромки плиты, коврики и ступеньки, едва торчащие из тротуара (площадки ниже skirt над тротуаром, стеночки — ещё ниже), и вырезанное вручную
    # («cut»: ящики x0, y0, z0, x1, y1, z1 в метрах, как на листе видов)
    sk = float(m.get('skirt', 0.22)); top = tri[:, :, 1].max(1)
    drop = ((np.abs(un[:, 1]) > 0.7) & (top < CURB + sk)) | (top < CURB + sk * 0.64)
    for bx in m.get('cut', []): drop |= (cen[:, 0] >= bx[0]) & (cen[:, 1] >= bx[1]) & (cen[:, 2] >= bx[2]) & (cen[:, 0] <= bx[3]) & (cen[:, 1] <= bx[4]) & (cen[:, 2] <= bx[5])
    if m.get('whole'): drop[:] = False
    if drop.any(): print(f'  у стен и по списку убрано треугольников: {int(drop.sum())}'); IDX = IDX[~drop]; un = un[~drop]; area = area[~drop]; tri = P[IDX]; cen = tri.mean(1)
    # столбы и столбики, стоящие отдельно у здания (фонарь, стойки ограждения, вазоны), — круглые препятствия
    posts, rects = [], []
    if m.get('posts', True) is not False:
        PU = P[np.unique(IDX)]
        lowv = PU[(PU[:, 1] > CURB + 0.25) & (PU[:, 1] < CURB + 1.1) & ((PU[:, 0] < wb[0] - 0.3) | (PU[:, 0] > wb[2] + 0.3) | (PU[:, 2] < wb[1] - 0.3) | (PU[:, 2] > wb[3] + 0.3))]
        if len(lowv):
            cell = np.floor(lowv[:, [0, 2]] / 0.45).astype(int); keys = {tuple(c) for c in cell}; seen = set()
            for k0 in sorted(keys):
                if k0 in seen: continue
                comp, stack = [], [k0]; seen.add(k0)
                while stack:
                    c = stack.pop(); comp.append(c)
                    for dx in (-1, 0, 1):
                        for dz in (-1, 0, 1):
                            n = (c[0] + dx, c[1] + dz)
                            if n in keys and n not in seen: seen.add(n); stack.append(n)
                q = np.isin(cell[:, 0] * 100003 + cell[:, 1], [c[0] * 100003 + c[1] for c in comp]); pts = lowv[q][:, [0, 2]]
                c0 = (pts.min(0) + pts.max(0)) / 2; r = float(np.linalg.norm(pts - c0, axis=1).max())
                if len(pts) >= 6 and r <= 1.3: posts.append([round(float(c0[0]), 2), round(float(c0[1]), 2), round(max(0.18, r), 2)])
                elif len(pts) >= 12 and np.prod(np.ptp(pts, axis=0)) < 70: rects.append([round(float(v), 2) for v in (*pts.min(0), *pts.max(0))])
            posts = posts[:14]; rects = rects[:6]
            if posts: print('  столбики у здания:', posts)
            if rects: print('  отдельные части (крыльцо, пристройки):', rects)
    if isinstance(m.get('posts'), list): posts = m['posts']
    # высота основной крыши и цвета — для заглушки, которая стоит на месте модели, пока та грузится
    T = int(m.get('tex', 1024))
    rgb = np.asarray(img.convert('RGB').resize((T, T), Image.LANCZOS)).copy()
    # «hue»: перекраска текстуры — оттенки из диапазона from (градусы, по кругу) сдвигаются так, что его середина встаёт на to;
    # насыщенность и яркость умножаются на sat и val; бледные точки (насыщенность ниже smin) не трогаются
    for hr in m.get('hue', []):
        f = rgb.astype(np.float32) / 255; mx = f.max(2); mn = f.min(2); c = mx - mn; cc = np.maximum(c, 1e-6)
        r_, g_, b_ = f[..., 0], f[..., 1], f[..., 2]
        h = np.where(mx == r_, ((g_ - b_) / cc) % 6, np.where(mx == g_, (b_ - r_) / cc + 2, (r_ - g_) / cc + 4)) * 60 % 360
        sv = np.where(mx > 0, c / np.maximum(mx, 1e-6), 0)
        lo, hi = hr['from']; span = (hi - lo) % 360; sel = (c > 1e-6) & (sv >= hr.get('smin', 0.15)) & (((h - lo) % 360) <= span)
        h2 = (h + hr['to'] - (lo + span / 2)) % 360; s2 = np.clip(sv * hr.get('sat', 1.0), 0, 1); v2 = np.clip(mx * hr.get('val', 1.0), 0, 1)
        k6 = h2 / 60; i6 = np.floor(k6).astype(int) % 6; fr = k6 - np.floor(k6)
        P_, Q_, T_ = v2 * (1 - s2), v2 * (1 - s2 * fr), v2 * (1 - s2 * (1 - fr))
        R2 = np.choose(i6, [v2, Q_, P_, P_, T_, v2]); G2 = np.choose(i6, [T_, v2, v2, Q_, P_, P_]); B2 = np.choose(i6, [P_, P_, T_, v2, v2, Q_])
        new = (np.stack([R2, G2, B2], 2) * 255 + 0.5).clip(0, 255).astype(np.uint8); rgb[sel] = new[sel]
        print(f'  перекраска {lo}–{hi}° → {hr["to"]}°: {sel.mean() * 100:.1f} % текстуры')
    cuv = (UV[IDX].mean(1) % 1.0); cx_ = np.clip((cuv[:, 0] * T).astype(int), 0, T - 1); cy_ = np.clip((cuv[:, 1] * T).astype(int), 0, T - 1); ccol = rgb[cy_, cx_].astype(np.float64)
    rq = (un[:, 1] > 0.8) & (cen[:, 1] > H * 0.3)
    if rq.any():
        o = np.argsort(cen[rq, 1]); cw = np.cumsum(area[rq][o]); roof_y = float(cen[rq, 1][o][np.searchsorted(cw, cw[-1] * 0.5)])
        c_roof = (ccol[rq] * area[rq][:, None]).sum(0) / area[rq].sum()
    else: roof_y, c_roof = H * 0.7, np.array([200, 180, 180.0])
    sq = (np.abs(un[:, 1]) < 0.3) & (cen[:, 1] > CURB + 0.5)
    c_wall = np.array([220, 150, 130.0])
    if sq.any():
        # главный цвет стен: самый «тяжёлый» по площади оттенок среди освещённых стен (среднее по всем стенам темнее и грязнее)
        cc, aa = ccol[sq], area[sq]; lum = cc.max(1); keep = lum >= np.percentile(lum, 45); cc, aa = cc[keep], aa[keep]
        key = (cc // 24).astype(int); kk = key[:, 0] * 10000 + key[:, 1] * 100 + key[:, 2]
        uk, inv = np.unique(kk, return_inverse=True); wsum = np.bincount(inv.reshape(-1), weights=aa); top = int(np.argmax(wsum)); q = inv.reshape(-1) == top
        c_wall = (cc[q] * aa[q][:, None]).sum(0) / aa[q].sum()
    hexc = lambda c: '%02x%02x%02x' % tuple(int(round(float(v))) for v in np.clip(c, 0, 255))
    # маска свечения и огни для отражений
    glow = np.zeros((T, T), np.uint8); lights = []
    rules = m.get('glow', [])
    if rules:
        hh, ss, vv = hsv(rgb)
        pm, nm, hit = texel_map(P, N, UV, IDX, T)
        for g in rules:
            h0, h1 = g.get('hue', [0, 360])
            ok = ((hh >= h0) & (hh <= h1)) if h0 <= h1 else ((hh >= h0) | (hh <= h1))
            ok &= hit & (ss >= g.get('sat', 0)) & (ss <= g.get('satMax', 1)) & (vv >= g.get('val', 0)) & (vv <= g.get('valMax', 1))
            for ax, key in ((0, 'x'), (1, 'y'), (2, 'z')):
                if key in g: ok &= (pm[:, :, ax] >= g[key][0]) & (pm[:, :, ax] <= g[key][1])
            if g.get('face') == 'front': ok &= nm[:, :, 2] > 0.3
            if g.get('face') == 'side': ok &= np.abs(nm[:, :, 1]) < 0.5
            if g.get('face') == 'up': ok &= nm[:, :, 1] > 0.5
            if g.get('face') == 'notup': ok &= nm[:, :, 1] < 0.6
            if g.get('min'):  # мелкие крапинки не считаются: оставляем только пятна от N точек
                im = Image.fromarray((ok * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(2)); ok &= np.asarray(im) > int(255 * g['min'] / 25)
            if g.get('open'):  # тонкие блики и полоски по краям деталей не считаются: остаются пятна шире open точек (окна, лампы)
                n_ = 2 * (int(g['open']) // 2) + 1
                ok = np.asarray(Image.fromarray((ok * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(n_)).filter(ImageFilter.MaxFilter(n_))) > 0
            if g.get('core'):
                near = np.asarray(Image.fromarray((ok * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(2 * int(g['core']) + 1))) > 0
                ok |= near & hit & (vv > g.get('coreVal', 0.93)) & (ss < g.get('coreSat', 0.3))
            glow[ok] = np.maximum(glow[ok], int(round(127 * g.get('k', 1.0))))
            if g.get('tint'):  # стекло, которое в текстуре серое: красим в тёплый свет, чтобы вечером окно горело
                tc = np.array([int(g['tint'][i:i + 2], 16) for i in (0, 2, 4)], np.float64); tk = float(g.get('tintK', 0.75))
                rgb = rgb.copy(); rgb[ok] = np.clip(rgb[ok] * (1 - tk) + tc * tk * (0.55 + 0.45 * vv[ok][:, None] / max(float(vv[ok].max()), 1e-3)), 0, 255).astype(np.uint8)
        on = glow > 0
        print(f'  огни: {int(on.sum())} точек текстуры ({on.mean() * 100:.1f} %)')
        # огни для отражений в асфальте: светящиеся точки, собранные в клетки по 2 м (только то, что смотрит не вниз и видно с улицы)
        sel = on & (glow >= 60)
        if sel.any():
            pts = pm[sel]; col = rgb[sel].astype(np.float64); cell = np.floor(pts / np.array([2.0, 2.5, 2.0])).astype(int)
            keys, inv, cnt = np.unique(cell, axis=0, return_inverse=True, return_counts=True); inv = inv.reshape(-1)
            cand = []
            for i in np.argsort(-cnt):
                if cnt[i] < max(40, on.sum() * 0.004): break
                q = inv == i; c = pts[q].mean(0); cc = col[q].mean(0); cc = cc / max(cc.max(), 1) * 255
                cand.append((int(cnt[i]), c, cc, float(np.ptp(pts[q][:, 0])), float(np.ptp(pts[q][:, 2]))))
            for cnt_i, c, cc, ex, ez in cand:
                if len(lights) >= int(m.get('lights', 10)): break
                if any(abs(c[0] - l[0]) < 2.4 and abs(c[2] - l[2]) < 2.4 for l in lights): continue
                lights.append([round(float(c[0]), 2), round(float(c[1]), 2), round(float(c[2]), 2), round(min(2.6, max(0.9, max(ex, ez))), 2), hexc(cc)])
            print('  огни для отражений:', len(lights))
    os.makedirs(OUT, exist_ok=True)
    rgba = Image.fromarray(np.dstack([rgb, 255 - glow]), 'RGBA')
    rgba.save(os.path.join(OUT, mid + '.webp'), quality=int(m.get('q', 86)), method=6, exact=True)
    small = Image.merge('RGBA', [*Image.fromarray(rgb).resize((T // 2, T // 2), Image.LANCZOS).split(), Image.fromarray(255 - glow).resize((T // 2, T // 2), Image.BOX)])
    small.save(os.path.join(OUT, mid + '.s.webp'), quality=int(m.get('q', 86)), method=6, exact=True)
    if mask:
        os.makedirs(os.path.join(ROOT, 'shots', 'models'), exist_ok=True)
        dim = (rgb * 0.22).astype(np.uint8); dim[glow > 0] = rgb[glow > 0]
        Image.fromarray(dim).save(os.path.join(ROOT, 'shots', 'models', mid + '-glow.png'))
    pmin, pmax = P.min(0), P.max(0)
    qp = np.round((P - pmin) / (pmax - pmin) * 65535).astype(np.uint16)
    quv = np.round(np.clip(np.stack([wrap1(UV[:, 0]), 1.0 - wrap1(UV[:, 1])], 1), 0, 1) * 65535).astype(np.uint16)
    qn = np.round(N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9) * 127).astype(np.int8)
    uniq, inv = np.unique(np.concatenate([qp.astype(np.int32), quv.astype(np.int32), qn.astype(np.int32)], 1), axis=0, return_inverse=True)
    idx = inv.reshape(-1)[IDX]; idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]
    used, idx = np.unique(idx, return_inverse=True); uniq = uniq[used]; idx = idx.reshape(-1, 3)  # вершины убранных треугольников в файл не идут
    nv, ni = len(uniq), idx.size; wide = nv > 65535
    buf = bytearray(struct.pack('<4sIII6f', b'TXC1', nv, ni, 1 if wide else 0, *pmin, *pmax))
    buf += uniq[:, 0:3].astype('<u2').tobytes() + uniq[:, 3:5].astype('<u2').tobytes() + uniq[:, 5:8].astype(np.int8).tobytes()
    buf += b'\0' * (-len(buf) % 4) + idx.astype('<u4' if wide else '<u2').tobytes()
    json.dump({'format': 'TXC1', 'bytes': len(buf), 'data': base64.b64encode(bytes(buf)).decode('ascii')}, open(os.path.join(OUT, mid + '.mesh.json'), 'w'))
    tb = os.path.getsize(os.path.join(OUT, mid + '.webp')); ts = os.path.getsize(os.path.join(OUT, mid + '.s.webp'))
    print(f"  {mid}: {len(idx)} треугольников, {nv} вершин, сетка {len(buf) // 1024} КБ, текстура {T}px {tb // 1024} КБ и {T // 2}px {ts // 1024} КБ; перекос {skew:+.1f}°, "
          f"размер {pmax[0] - pmin[0]:.1f}×{pmax[2] - pmin[2]:.1f} м, высота {H:.1f} м (крыша {roof_y:.1f}), плита {slab_top:.2f} м, стены {wb[2] - wb[0]:.1f}×{wb[3] - wb[1]:.1f}")
    meta = {'id': mid, 'group': m['group'], 'kind': 'prop', 'tris': int(len(idx)), 'verts': int(nv), 'bin': len(buf), 'tex': T, 'webp': tb, 'webpS': ts,
            'box': [round(float(v), 2) for v in (pmin[0], pmin[2], pmax[0], pmax[2])], 'wall': [round(v, 2) for v in wb], 'H': round(H, 2), 'roofY': round(roof_y, 2),
            'cWall': hexc(c_wall), 'cRoof': hexc(c_roof), 'door': float(m.get('door', 0))}
    for k2 in ('name', 'poi'):
        if k2 in m: meta[k2] = m[k2]
    if posts: meta['posts'] = posts
    if rects: meta['rects'] = rects
    if rules: meta['glow'] = True
    if m.get('warm'): meta['warm'] = float(m['warm'])  # стекло по маске вечером горит тёплым светом (models.js, propMat)
    if lights: meta['lights'] = lights
    return meta


def main():
    spec = json.load(open(os.path.join(ROOT, 'art', 'models.json'), encoding='utf8'))
    want = [a for a in sys.argv[1:] if not a.startswith('-')]
    mpath = os.path.join(OUT, 'manifest.json')
    man = json.load(open(mpath, encoding='utf8')) if os.path.exists(mpath) else {'models': {}}
    for m0 in spec['models']:
        if m0['group'] not in ('landmark', 'prop') or (want and m0['id'] not in want): continue
        if not os.path.exists(os.path.join(RAW, m0['id'] + '.glb')): print(f"  {m0['id']}: сырого файла нет — пропуск"); continue
        man['models'][m0['id']] = build({**spec.get('groupDefaults', {}).get(m0['group'], {}), **m0}, spec, '--mask' in sys.argv)
    order = [m['id'] for m in spec['models']]  # чужие модели манифеста (из «Такси» и других инструментов) остаются на месте, после своих
    man['models'] = {**{k: man['models'][k] for k in order if k in man['models']}, **{k: v for k, v in man['models'].items() if k not in order}}
    json.dump(man, open(mpath, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    print('манифест:', os.path.relpath(mpath, ROOT), '—', len(man['models']), 'моделей')


if __name__ == '__main__':
    main()
