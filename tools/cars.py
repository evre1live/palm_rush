#!/usr/bin/env python3
"""Машины из Tripo → файлы для игры.

    python3 tools/cars.py [id …]      все модели из art/models.json (или названные), у которых есть сырой файл

Читает art/tripo/raw/<id>.glb, разворачивает машину носом к +Z, ставит колёсами на землю, подгоняет длину
под кузов из игры и пишет в assets/models/:
    <id>.mesh.json — сетка (вершины в 16 битах, нормали в 8, координаты текстуры в 16; двоичные данные в base64)
    <id>.webp  — текстура цвета; в альфа-канале — маска фар, фонарей и таблички (светятся ночью)
    manifest.json — размеры, колёса, капот: игра читает его при сборке
        wheels — [x, y, z, r, полуширина] × 4 (передние слева и справа, задние); wheelTris — [первый треугольник, сколько]
        у колеса, которое в модели отдельной деталью (треугольники колёс лежат в сетке после кузова), иначе null
Нужны numpy и Pillow.
"""
import base64, io, json, os, struct, sys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'art', 'tripo', 'raw')
OUT = os.path.join(ROOT, 'assets', 'models')
# кузова из src/js/vehicles.js: зад, нос, ширина
KIND = {'sedan': (-2.25, 2.3, 1.78), 'sedan2': (-2.3, 2.35, 1.82), 'suv': (-2.45, 2.47, 1.94), 'mpv': (-2.52, 2.52, 1.96), 'wagon': (-2.38, 2.37, 1.8), 'van': (-2.45, 2.45, 1.9), 'conv': (-2.3, 2.32, 1.82), 'coupe': (-2.2, 2.26, 1.84), 'hatch': (-1.75, 1.75, 1.6), 'bus': (-4.6, 4.6, 2.5), 'amb': (-2.7, 2.7, 2.05)}  # автобус и скорая — этап 11.9
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def wrap1(u): return np.where((u >= 0) & (u <= 1), u, u % 1.0)  # ровно 1,0 — это край текстуры, а не 0: иначе треугольник тянется через всю текстуру (этап 21)

def read_glb(path):
    """Все треугольники файла в мировых координатах и картинка цвета."""
    data = open(path, 'rb').read()
    magic, _ver, _total = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF', 'не GLB'
    off, js, bins = 12, None, None
    while off < len(data):
        n, kind = struct.unpack_from('<I4s', data, off)
        chunk = data[off + 8: off + 8 + n]
        if kind == b'JSON': js = json.loads(chunk)
        elif kind[:3] == b'BIN': bins = chunk
        off += 8 + n
    for ext in js.get('extensionsRequired', []):
        assert ext in ('KHR_mesh_quantization', 'EXT_texture_webp', 'KHR_materials_emissive_strength', 'KHR_texture_transform'), f'сжатие {ext} не поддержано'

    def view(i):
        v = js['bufferViews'][i]
        return bins[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']], v.get('byteStride')

    def acc(i):
        a = js['accessors'][i]
        assert 'sparse' not in a
        raw, stride = view(a['bufferView'])
        dt, nc, cnt = np.dtype(CT[a['componentType']]), NC[a['type']], a['count']
        o = a.get('byteOffset', 0)
        if stride and stride != dt.itemsize * nc:
            arr = np.ndarray((cnt, nc), dt, raw, o, (stride, dt.itemsize)).copy()
        else:
            arr = np.frombuffer(raw, dt, cnt * nc, o).reshape(cnt, nc).copy()
        if a.get('normalized') and dt.kind in 'iu':
            arr = arr.astype(np.float32) / np.iinfo(dt).max
            if dt.kind == 'i': arr = np.maximum(arr, -1)
        return arr

    def local(n):
        if 'matrix' in n: return np.array(n['matrix'], np.float64).reshape(4, 4).T
        m = np.eye(4)
        if 'scale' in n: m = np.diag([*n['scale'], 1.0]) @ m
        if 'rotation' in n:
            x, y, z, w = n['rotation']
            r = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
            rm = np.eye(4); rm[:3, :3] = r; m = rm @ m
        if 'translation' in n: t = np.eye(4); t[:3, 3] = n['translation']; m = t @ m
        return m

    P, N, UV, IDX, img_i, base = [], [], [], [], None, 0

    def walk(i, parent):
        nonlocal base, img_i
        n = js['nodes'][i]; m = parent @ local(n)
        if 'mesh' in n:
            for pr in js['meshes'][n['mesh']]['primitives']:
                assert pr.get('mode', 4) == 4 and 'KHR_draco_mesh_compression' not in pr.get('extensions', {})
                at = pr['attributes']
                p = acc(at['POSITION']).astype(np.float64)
                p = p @ m[:3, :3].T + m[:3, 3]
                nm = acc(at['NORMAL']).astype(np.float64) @ np.linalg.inv(m[:3, :3]) if 'NORMAL' in at else np.zeros_like(p)
                uv = acc(at['TEXCOORD_0']).astype(np.float64) if 'TEXCOORD_0' in at else np.zeros((len(p), 2))
                ix = acc(pr['indices']).reshape(-1).astype(np.int64) if 'indices' in pr else np.arange(len(p))
                P.append(p); N.append(nm); UV.append(uv); IDX.append(ix + base); base += len(p)
                mat = js['materials'][pr['material']] if 'material' in pr else {}
                t = mat.get('pbrMetallicRoughness', {}).get('baseColorTexture')
                if t is not None and img_i is None:
                    tx = js['textures'][t['index']]
                    img_i = tx.get('source', tx.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
        for c in n.get('children', []): walk(c, m)

    sc = js['scenes'][js.get('scene', 0)]
    for r in sc['nodes']: walk(r, np.eye(4))
    P, N, UV, IDX = np.concatenate(P), np.concatenate(N), np.concatenate(UV), np.concatenate(IDX).reshape(-1, 3)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    img = None
    if img_i is not None:
        im = js['images'][img_i]
        raw, _ = view(im['bufferView'])
        img = Image.open(io.BytesIO(raw)); img.load()
    return P, N, UV, IDX, img


def read_normal(path):
    """Карта нормалей первого материала (glTF: нормали в пространстве касательных, зелёный — вверх по v) или None."""
    data = open(path, 'rb').read()
    n = struct.unpack('<I', data[12:16])[0]; js = json.loads(data[20:20 + n])
    off = 20 + n; ln = struct.unpack('<I', data[off:off + 4])[0]; bin_ = data[off + 8:off + 8 + ln]
    for mat in js.get('materials', []):
        t = mat.get('normalTexture')
        if t is None: continue
        tx = js['textures'][t['index']]; src = tx.get('source', tx.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
        bv = js['bufferViews'][js['images'][src]['bufferView']]; o = bv.get('byteOffset', 0)
        img = Image.open(io.BytesIO(bin_[o:o + bv['byteLength']])); img.load(); return img
    return None


def sample(img_arr, uv):
    """Цвет текстуры в точках uv (v в glTF идёт сверху вниз)."""
    h, w = img_arr.shape[:2]
    x = np.clip((uv[:, 0] % 1.0) * w, 0, w - 1).astype(int); y = np.clip((uv[:, 1] % 1.0) * h, 0, h - 1).astype(int)
    return img_arr[y, x, :3].astype(np.float64) / 255.0


def tri_parts(P, IDX):
    """Связные куски сетки: вершины склеиваются по месту (1 мм), куски — по общим треугольникам. → номер куска у каждого треугольника."""
    key = np.round(P * 1000).astype(np.int64)
    _, wid = np.unique(key, axis=0, return_inverse=True); wid = wid.reshape(-1)
    parent = np.arange(wid.max() + 1)
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for a, b, c in wid[IDX]:
        ra = find(a)
        for v in (b, c):
            rv = find(v)
            if rv != ra: parent[rv] = ra
    root = np.array([find(i) for i in range(len(parent))])
    return root[wid[IDX[:, 0]]]


def tread_circle(P, N, sel, cy, cz, r0):
    """Круг протектора в плоскости YZ: точки, у которых нормаль смотрит от оси колеса (кромка крыла и борт так не смотрят).
    Несколько проходов: центр и радиус уточняются, далёкие от круга точки отбрасываются. → (cy, cz, r) или None."""
    res = None
    for _ in range(8):
        dy, dz = P[:, 1] - cy, P[:, 2] - cz; rad = np.hypot(dy, dz) + 1e-9
        out = (N[:, 1] * dy + N[:, 2] * dz) / ((np.hypot(N[:, 1], N[:, 2]) + 1e-9) * rad)
        t = sel & (out > 0.85) & (np.abs(N[:, 0]) < 0.55) & (rad > 0.6 * r0) & (rad < 1.3 * r0)
        if res is not None: t &= np.abs(rad - res[2]) < 0.04
        if t.sum() < 8: break
        y, z = P[t, 1], P[t, 2]
        A = np.c_[y, z, np.ones_like(y)]; s, *_ = np.linalg.lstsq(A, y * y + z * z, rcond=None)
        cy, cz = s[0] / 2, s[1] / 2; r = float(np.sqrt(max(1e-6, s[2] + cy * cy + cz * cz)))
        if res is not None and abs(r - res[2]) < 1e-4 and abs(cy - res[0]) < 1e-4 and abs(cz - res[1]) < 1e-4: res = (cy, cz, r); break
        res = (cy, cz, r)
    return res


def wheels_of(P, N, IDX, hw):
    """Колёса: [x, y, z, r, hw] × 4 (передние, потом задние; слева — +X), средний радиус и треугольники колёс-деталей.
    Сначала грубо — по пятнам касания и хордам у земли. Потом, если колесо в модели отдельным куском сетки (обычно так),
    берётся этот кусок: он крутится целиком, без кусочков крыла. Центр и радиус — по кругу протектора, середина — по ширине
    колеса. Колесо, слитое с кузовом, вырезается в игре цилиндром по тем же меркам."""
    rough = []
    for sz in (1, -1):
        for sx in (1, -1):
            q = (P[:, 0] * sx > hw * 0.45) & (P[:, 2] * sz > 0.5)
            low = q & (P[:, 1] < 0.035)
            if low.sum() < 3: low = q & (P[:, 1] < 0.08)
            cz, cx = np.median(P[low, 2]), np.median(P[low, 0])
            est = []
            for ym in (0.08, 0.12, 0.16, 0.2):
                b = q & (np.abs(P[:, 0] - cx) < 0.14) & (np.abs(P[:, 2] - cz) < 0.6) & (np.abs(P[:, 1] - ym) < 0.025)
                if b.sum() >= 2:
                    wz = (P[b, 2].max() - P[b, 2].min()) / 2
                    est.append((wz * wz + ym * ym) / (2 * ym))
            rough.append([float(cx), float(np.median(est)) if est else 0.33, float(cz)])
    r0 = float(np.clip(np.median([w[1] for w in rough]), 0.26, 0.48))
    part = tri_parts(P, IDX); cen = P[IDX].mean(1)
    us, cnt = np.unique(part, return_counts=True); size = dict(zip(us.tolist(), cnt.tolist())); main = int(us[np.argmax(cnt)])
    got = []
    for k, (cx, _, cz) in enumerate(rough):
        # круг протектора по всей области колеса — чтобы искать деталь уже по точному кругу (грубая оценка бывает мала)
        f0 = tread_circle(P, N, np.abs(P[:, 0] - cx) < 0.3, r0, cz, r0)
        ccy, ccz, cr = f0 if f0 else (r0, cz, r0)
        inside = (np.abs(cen[:, 0] - cx) < 0.32) & (np.hypot(cen[:, 1] - ccy, cen[:, 2] - ccz) < cr + 0.08)
        own = [int(c) for c in np.unique(part[inside]) if c != main and size[int(c)] >= 30 and (inside & (part == c)).sum() >= 0.85 * size[int(c)]]
        if own:
            tri = np.flatnonzero(np.isin(part, own)); vi = np.unique(IDX[tri])
            sel = np.zeros(len(P), bool); sel[vi] = True
            xs = (float(P[vi, 0].min()), float(P[vi, 0].max()))
        else:
            tri = None; sel = (np.abs(P[:, 0] - cx) < 0.3); xs = None
        if own:
            # деталь целиком — её рамка и есть круг колеса (низ шины бывает приплюснут — тогда центр от верха)
            V = P[vi]; ey, ez = float(V[:, 1].max() - V[:, 1].min()), float(V[:, 2].max() - V[:, 2].min())
            r = max(ey, ez) / 2; cz2 = float(V[:, 2].min() + V[:, 2].max()) / 2
            cy = float(V[:, 1].min() + V[:, 1].max()) / 2 if abs(ey - ez) < 0.02 else float(V[:, 1].max()) - r
            fit = (cy, cz2, r)
        else:
            fit = f0
            cy, cz2, r = fit if fit else (r0, cz, r0)
        got.append([cx, tri, sel, xs, float(cy), float(cz2), float(r), fit is not None])
    # проверка слитых: колесо стоит на земле (центр на высоте радиуса), радиус как у остальных; иначе — как у колеса напротив
    good = [g for g in got if g[1] is not None] or [g for g in got if g[7] and abs(g[4] - g[6]) < 0.04]
    if good:
        rm = float(np.median([g[6] for g in good]))
        for k, g in enumerate(got):
            if g[1] is None and not (g[7] and abs(g[4] - g[6]) < 0.04 and 0.85 * rm < g[6] < 1.15 * rm):
                m_ = got[k ^ 1]
                if m_[1] is not None or (m_[7] and abs(m_[4] - m_[6]) < 0.04 and 0.85 * rm < m_[6] < 1.15 * rm): g[4], g[5], g[6] = m_[4], m_[5], m_[6]
                else: g[4], g[6] = rm, rm
                g[7] = False
    # ширина слитого колеса: как у колёс-деталей этой же модели (или 25 см); внешняя сторона — по ободу и боковине
    # в нижней половине колеса, нормали которых смотрят наружу (крыло — выше оси, его не берём)
    hws = [(g[3][1] - g[3][0]) / 2 for g in got if g[3]]
    hwr = float(np.median(hws)) if hws else 0.125
    out, pieces = [], []
    for k, (cx, tri, sel, xs, cy, cz2, r, ok) in enumerate(got):  # noqa: B007
        if xs is None:
            sg = 1.0 if cx > 0 else -1.0
            rr = np.hypot(P[:, 1] - cy, P[:, 2] - cz2)
            t = sel & (rr < 0.95 * r) & (P[:, 1] < cy + 0.05) & (sg * N[:, 0] > 0.6)
            xo = float(np.percentile(sg * P[t, 0], 90)) if t.sum() > 10 else abs(cx) + hwr
            xs = tuple(sorted((sg * (xo - 2 * hwr), sg * xo)))
        out.append([round((xs[0] + xs[1]) / 2, 3), round(cy, 3), round(cz2, 3), round(r, 3), round((xs[1] - xs[0]) / 2, 3)])
        pieces.append(tri)
        print(f"  колесо {k}: {'деталь' if tri is not None else 'слито с кузовом'}, центр ({out[-1][0]:+.3f}, {out[-1][1]:.3f}, {out[-1][2]:+.3f}), r {out[-1][3]:.3f}, полуширина {out[-1][4]:.3f}"
              f"{'' if ok or tri is not None else ' — круг не нашёлся или не сходится, взят как у соседнего колеса'}")
    wr = round(float(np.mean([w[3] for w in out])), 3)
    return out, wr, pieces


def split_wheels(P, N, UV, IDX, wheels, pieces):
    """Колёса, слитые с кузовом, становятся колёсами-деталями (этап 12.5: у подробных моделей Tripo сетка часто цельная).
    Из кузова вырезается цилиндр колеса (радиус протектора + 12 мм, ширина + 15 мм — те же мерки, по которым игра раньше вырезала
    слитое колесо в шейдере). Колесом становится нижняя половина цилиндра и её отражение наверх: верх колеса в модели прикрыт крылом
    и сращён с аркой — его кусочки крутились бы вместе с колесом; у отражения шов совпадает сам собой. Треугольники на границе
    режутся: по ширине и по высоте оси — точно, по кругу — касательной плоскостью (треугольники мелкие).
    Так колёса крутятся и у машин потока (там колесо поворачивает шейдер по номеру детали), а у такси не нужна вырезка в шейдере.
    → P, N, UV, IDX, pieces (номера треугольников каждого колеса)"""
    A = np.concatenate([P, N, UV], 1).astype(np.float64)   # вершина: x y z nx ny nz u v
    nv0 = len(A); new_v = []

    def clip(poly, d):   # часть многоугольника, где d >= 0
        out = []
        for i in range(len(poly)):
            a, b, da, db = poly[i], poly[(i + 1) % len(poly)], d[i], d[(i + 1) % len(poly)]
            if da >= 0: out.append(a)
            if (da >= 0) != (db >= 0): out.append(a + (b - a) * (da / (da - db)))
        return out

    def fan(poly, flip=False):   # многоугольник → треугольники веером (вершины новые; одинаковые склеит запись сетки)
        if len(poly) < 3: return []
        base = nv0 + len(new_v); new_v.extend(poly)
        return [[base, base + i + 1, base + i] if flip else [base, base + i, base + i + 1] for i in range(1, len(poly) - 1)]

    keep = np.ones(len(IDX), bool); body_new = []; wheel_new = {}
    MIR, SH = np.array([1, -1, 1, 1, -1, 1, 1, 1.0]), np.zeros(8)
    for k, w in enumerate(wheels):
        if pieces[k] is not None: continue
        wx, cy, cz, r, hw = w; R = r + 0.012; X0, X1 = wx - hw - 0.015, wx + hw + 0.015
        T = A[IDX]
        rad = np.hypot(T[:, :, 1] - cy, T[:, :, 2] - cz)
        vin = (T[:, :, 0] > X0) & (T[:, :, 0] < X1) & (rad < R)
        cand = np.flatnonzero(vin.any(1) & keep)
        mark = len(new_v); bt, wt = [], []; SH[1] = 2 * cy
        for t in cand:
            poly = [T[t, i] for i in range(3)]
            if not vin[t].all():
                c = np.mean(poly, 0); u = np.array([c[1] - cy, c[2] - cz]); u /= max(1e-9, float(np.hypot(u[0], u[1])))
                rd = lambda q: [(v[1] - cy) * u[0] + (v[2] - cz) * u[1] - R for v in q]   # noqa: E731, B023
                bt += fan(clip(poly, [X0 - v[0] for v in poly]))             # кузову — всё, что вне цилиндра
                rest = clip(poly, [v[0] - X0 for v in poly])
                bt += fan(clip(rest, [v[0] - X1 for v in rest]))
                mid = clip(rest, [X1 - v[0] for v in rest])
                bt += fan(clip(mid, rd(mid)))
                poly = clip(mid, [-x for x in rd(mid)])
            low = clip(poly, [cy - v[1] for v in poly]) if len(poly) >= 3 else []   # колесу — нижняя половина и её отражение
            if len(low) >= 3: wt += fan(low) + fan([v * MIR + SH for v in low], flip=True)
        if len(wt) < 40:   # колеса тут не нашлось — оставляем как было (игра вырежет цилиндр сама)
            del new_v[mark:]; print(f'  колесо {k}: в нижней половине цилиндра пусто — деталью не стало'); continue
        keep[cand] = False; body_new += bt; wheel_new[k] = wt
    if not wheel_new: return P, N, UV, IDX, pieces
    A2 = np.concatenate([A, np.array(new_v)]) if new_v else A
    old = np.flatnonzero(keep); remap = -np.ones(len(IDX), np.int64); remap[old] = np.arange(len(old))
    parts = [IDX[old].astype(np.int64)] + ([np.array(body_new, np.int64)] if body_new else []); n = len(old) + len(body_new)
    pieces2 = []
    for k in range(4):
        if k in wheel_new:
            wt = np.array(wheel_new[k], np.int64); parts.append(wt); pieces2.append(np.arange(n, n + len(wt))); n += len(wt)
            print(f'  колесо {k}: стало деталью — {len(wt)} треугольников (нижняя половина и отражение)')
        else: pieces2.append(remap[pieces[k]][remap[pieces[k]] >= 0] if pieces[k] is not None else None)
    Nn = A2[:, 3:6] / np.maximum(np.linalg.norm(A2[:, 3:6], axis=1, keepdims=True), 1e-9)
    return A2[:, 0:3].astype(P.dtype), Nn.astype(N.dtype), A2[:, 6:8].astype(UV.dtype), np.concatenate(parts), pieces2


def raster(pos_map, hit, uv3, p3, nmap=None, nrm=None):
    """Записывает в карту положений (h×w×3) точки треугольника: uv3 — в пикселях текстуры, p3 — вершины в метрах.
    nmap, nrm — заодно карта нормалей: в те же точки пишется нормаль грани."""
    h, w = hit.shape
    x0, y0 = np.floor(uv3.min(0)).astype(int); x1, y1 = np.ceil(uv3.max(0)).astype(int)
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
    if x1 < x0 or y1 < y0: return
    # треугольник-щепка через весь лист (его точки на разных краях развёртки) метил бы чужие места — пропускаем
    (ax_, ay_), (bx_, by_), (cx_, cy_) = uv3
    if (x1 - x0 + 1) * (y1 - y0 + 1) > max(3000.0 * (w / 1024.0) ** 2, 40.0 * abs((bx_ - ax_) * (cy_ - ay_) - (cx_ - ax_) * (by_ - ay_))): return
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    (ax, ay), (bx, by), (cx, cy) = uv3
    d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(d) < 1e-12: return
    l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / d; l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / d; l3 = 1 - l1 - l2
    e = -0.6 / max(1.0, np.sqrt(abs(d)))  # чуть шире — без щелей между треугольниками
    inside = (l1 >= e) & (l2 >= e) & (l3 >= e)
    sub = pos_map[y0:y1 + 1, x0:x1 + 1]
    sub[inside] = (l1[..., None] * p3[0] + l2[..., None] * p3[1] + l3[..., None] * p3[2])[inside]
    hit[y0:y1 + 1, x0:x1 + 1][inside] = True
    if nmap is not None: nmap[y0:y1 + 1, x0:x1 + 1][inside] = nrm


def hsv_of(a):
    """Цвета …×3 (0…1) → тон в градусах, насыщенность, яркость."""
    mx, mn = a.max(-1), a.min(-1); d = mx - mn; dd = np.maximum(d, 1e-6)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    h = np.where(mx == r, ((g - b) / dd) % 6, np.where(mx == g, (b - r) / dd + 2, (r - g) / dd + 4)) * 60
    return h, d / np.maximum(mx, 1e-3), mx


def ink_alpha(G, bg):
    """Насколько точка — «чернила» надписи на ровном фоне bg (0…1): другой тон, другая насыщенность или светлее фона.
    Темнее фона того же тона (швы дверей, тени) — не чернила: их перенос и стирание не трогают."""
    h, s, v = hsv_of(G); hb, sb, vb = [float(x) for x in hsv_of(np.asarray(bg, np.float32))]
    dh = np.abs((h - hb + 180) % 360 - 180)
    a = np.maximum((np.abs(s - sb) - 0.10) / 0.15, (v - vb - 0.07) / 0.12)
    if sb > 0.25: a = np.maximum(a, np.where(s > 0.25, (dh - 22) / 15, 0))
    return np.clip(a, 0, 1).astype(np.float32)


def face_grid(rgbf, pm, hit, nm, axis, side, ur, vr, wr, res):
    """Грань машины в рамке, вид без перспективы. axis 0 — борт (смотрим вдоль X): по горизонтали z, по вертикали y;
    axis 2 — перёд или зад (вдоль Z): по горизонтали x. side — с какой стороны (+1 или −1). ur — рамка по горизонтали,
    vr — по высоте, wr — по глубине (или None). → сетка (h×w×3, сверху вниз), маска «есть данные», точки текстуры в рамке, их столбцы и строки."""
    ua = 2 if axis == 0 else 0
    q = hit & (nm[:, :, axis] * side > 0.45) & (pm[:, :, ua] >= ur[0]) & (pm[:, :, ua] <= ur[1]) & (pm[:, :, 1] >= vr[0]) & (pm[:, :, 1] <= vr[1])
    q &= (pm[:, :, axis] * side > 0) if wr is None else ((pm[:, :, axis] >= wr[0]) & (pm[:, :, axis] <= wr[1]))
    w, h = int(round((ur[1] - ur[0]) / res)) + 1, int(round((vr[1] - vr[0]) / res)) + 1
    fu = (pm[:, :, ua][q] - ur[0]) / res; fv = (vr[1] - pm[:, :, 1][q]) / res
    iu = np.clip(np.round(fu).astype(int), 0, w - 1); iv = np.clip(np.round(fv).astype(int), 0, h - 1)
    order = np.argsort(pm[:, :, axis][q] * side, kind='stable')   # наружная поверхность пишется последней — она и видна
    G = np.zeros((h, w, 3), np.float32); ok = np.zeros((h, w), bool)
    G[iv[order], iu[order]] = rgbf[q][order]; ok[iv, iu] = True
    if (~ok).any() and ok.any():
        import cv2
        G8 = cv2.inpaint(np.clip(G * 255, 0, 255).astype(np.uint8), (~ok).astype(np.uint8), 2, cv2.INPAINT_NS).astype(np.float32) / 255
        G[~ok] = G8[~ok]
    return G, ok, q, fu, fv


def face_sel(pm, hit, nm, axis, side, ur, vr, wr, res, nmin=0.45):
    """Точки текстуры грани в рамке и их место на сетке (столбец, строка — дробные). nmin — насколько грань должна смотреть наружу."""
    ua = 2 if axis == 0 else 0
    q = hit & (nm[:, :, axis] * side > nmin) & (pm[:, :, ua] >= ur[0]) & (pm[:, :, ua] <= ur[1]) & (pm[:, :, 1] >= vr[0]) & (pm[:, :, 1] <= vr[1])
    q &= (pm[:, :, axis] * side > 0) if wr is None else ((pm[:, :, axis] >= wr[0]) & (pm[:, :, axis] <= wr[1]))
    return q, (pm[:, :, ua][q] - ur[0]) / res, (vr[1] - pm[:, :, 1][q]) / res


def grid_put(rgb, q, fu, fv, Gn, changed, flat=None):
    """Сетку грани — обратно в текстуру (только там, где она менялась). flat — карта «здесь рельеф уже не тот»: изменённые точки
    помечаются, и в карте нормалей на их месте будет гладко (у Tripo всё нарисованное ещё и выдавлено рельефом)."""
    h, w = changed.shape
    u0 = np.clip(np.floor(fu).astype(int), 0, w - 2); v0 = np.clip(np.floor(fv).astype(int), 0, h - 2)
    a = np.clip(fu - u0, 0, 1)[:, None]; b = np.clip(fv - v0, 0, 1)[:, None]
    val = (Gn[v0, u0] * (1 - a) + Gn[v0, u0 + 1] * a) * (1 - b) + (Gn[v0 + 1, u0] * (1 - a) + Gn[v0 + 1, u0 + 1] * a) * b
    ch = changed[np.clip(np.round(fv).astype(int), 0, h - 1), np.clip(np.round(fu).astype(int), 0, w - 1)]
    px = rgb[q]; px[ch] = np.clip(val[ch] * 255 + 0.5, 0, 255).astype(np.uint8); rgb[q] = px
    if flat is not None: f = flat[q]; f[ch] = True; flat[q] = f
    return int(ch.sum())


def label_copy(rgb, pm, hit, nm, lab, T, flat=None):
    """Надпись с одного борта на другой. Tripo видит машину с одной стороны, а надпись на другом борту выдумывает — выходит
    неразборчиво. Берём чернила надписи с хорошего борта и ставим на второй, развернув, чтобы читалось; старое стираем.
    {"from": "left", "to": "right", "z": [..], "y": [..]} — рамка надписи на хорошем борту;
    "dz", "dy" — сдвиг надписи на втором борту; "toZ", "toY" — рамка, в которой на втором борту стирается старое (иначе — рамка надписи со сдвигом);
    "cut": [[z, y], [z, y]] — прямая: что ниже неё, не трогаем на обоих бортах (полоса-волна под надписью);
    "flip": false — без разворота; from == to — разворот надписи на месте (у зеркальной модели)."""
    import cv2
    res = float(lab.get('res', 0.003 * 2048 / T))
    zr, yr = lab['z'], lab['y']; dz, dy = float(lab.get('dz', 0.0)), float(lab.get('dy', 0.0))
    if 'mid' in lab: dz = 2 * float(lab['mid']) - (zr[0] + zr[1])   # общая ось разворота для нескольких рамок одной надписи
    if lab.get('erase'):   # только стереть старое в рамке на борту "to"
        dst = 1 if lab.get('to', 'right') == 'left' else -1
        Gd, okd, qd, fu, fv = face_grid(rgb.astype(np.float32) / 255, pm, hit, nm, 0, dst, zr, yr, None, res)
        if okd.sum() < 50: print('  стирание: в рамке пусто', lab); return
        Ad = ink_alpha(Gd, np.median(Gd[okd], 0) if 'bg' not in lab else np.array(lab['bg'], np.float32))
        k = max(3, int(round(0.012 / res)) | 1); erase = cv2.dilate((Ad > 0.25).astype(np.uint8), np.ones((k, k), np.uint8))
        clean = cv2.inpaint(np.clip(Gd * 255, 0, 255).astype(np.uint8), erase, 4, cv2.INPAINT_TELEA).astype(np.float32) / 255
        n = grid_put(rgb, qd, fu, fv, clean, erase > 0, flat)
        print(f"  стёрто на борту {lab.get('to', 'right')}: z {zr}, y {yr}, {n} точек текстуры"); return
    ez = lab.get('toZ', [zr[0] + dz, zr[1] + dz]); ey = lab.get('toY', [yr[0] + dy, yr[1] + dy])
    ez = [min(ez[0], zr[0] + dz), max(ez[1], zr[1] + dz)]; ey = [min(ey[0], yr[0] + dy), max(ey[1], yr[1] + dy)]
    src = 1 if lab.get('from', 'left') == 'left' else -1; dst = 1 if lab.get('to', 'right') == 'left' else -1
    rgbf = rgb.astype(np.float32) / 255
    Gs, oks, _, _, _ = face_grid(rgbf, pm, hit, nm, 0, src, zr, yr, None, res)
    Gd, okd, qd, fu, fv = face_grid(rgbf, pm, hit, nm, 0, dst, ez, ey, None, res)
    if oks.sum() < 50 or okd.sum() < 50: print('  надпись: в рамке пусто', lab); return
    bgS = np.median(Gs[oks], 0) if 'bg' not in lab else np.array(lab['bg'], np.float32); bgD = np.median(Gd[okd], 0) if 'bg' not in lab else bgS
    As = ink_alpha(Gs, bgS); Ad = ink_alpha(Gd, bgD)
    hs, ws = As.shape; hd, wd = Ad.shape
    def under(zz, yy, key='cut'):   # ниже прямой key: [[z, y], [z, y]]
        c = lab.get(key)
        return (yy < c[0][1] + (zz - c[0][0]) * (c[1][1] - c[0][1]) / (c[1][0] - c[0][0])) if c else np.zeros(np.broadcast(zz, yy).shape, bool)
    zs = zr[0] + np.arange(ws) * res; ysrc = yr[1] - np.arange(hs) * res
    As[under(zs[None, :], ysrc[:, None])] = 0
    zd = ez[0] + np.arange(wd) * res; yd = ey[1] - np.arange(hd) * res
    lowD = under(zd[None, :], yd[:, None], 'cutTo' if 'cutTo' in lab else 'cut')   # "cutTo" — своя прямая для второго борта
    Ad[lowD] = 0
    # шов двери, который на хорошем борту пересекает буквы, оставил бы в них просвет — закрываем узкие просветы по горизонтали
    kc = max(3, int(round(0.016 / res)) | 1); closed = cv2.morphologyEx(As, cv2.MORPH_CLOSE, np.ones((1, kc), np.uint8))
    gap = (closed - As) > 0.3
    if gap.any(): Gs = Gs.copy(); Gs[gap] = cv2.inpaint(np.clip(Gs * 255, 0, 255).astype(np.uint8), gap.astype(np.uint8), 2, cv2.INPAINT_TELEA).astype(np.float32)[gap] / 255; As = closed
    if lab.get('flip', True): Gs, As = Gs[:, ::-1], As[:, ::-1]
    # надпись — на своё место в рамке второго борта
    c0 = int(round((zr[0] + dz - ez[0]) / res)); r0 = int(round((ey[1] - (yr[1] + dy)) / res))
    Af = np.zeros((hd, wd), np.float32); Gf = np.zeros((hd, wd, 3), np.float32)
    hh, ww = min(hs, hd - r0), min(ws, wd - c0)
    Af[r0:r0 + hh, c0:c0 + ww] = As[:hh, :ww]; Gf[r0:r0 + hh, c0:c0 + ww] = Gs[:hh, :ww]
    Af[lowD] = 0
    k = max(3, int(round(0.012 / res)) | 1)
    erase = cv2.dilate((Ad > 0.25).astype(np.uint8), np.ones((k, k), np.uint8)); erase[lowD] = 0
    clean = cv2.inpaint(np.clip(Gd * 255, 0, 255).astype(np.uint8), erase, 4, cv2.INPAINT_TELEA).astype(np.float32) / 255
    A = cv2.GaussianBlur(Af, (0, 0), 0.6)[..., None]
    Gn = clean * (1 - A) + Gf * A
    n = grid_put(rgb, qd, fu, fv, Gn, (erase > 0) | (Af > 0.03), flat)
    print(f"  надпись {lab.get('from', 'left')} → {lab.get('to', 'right')}: z {zr}, y {yr}, изменено {n} точек текстуры")


def text_stamp(rgb, pm, hit, nm, st, T, flat=None):
    """Слово шрифтом на плоской грани — для таблички «TAXI», если Tripo написал на ней с ошибкой.
    {"face": "front"|"back", "x": [..], "y": [..], "z": [..], "text": "TAXI", "ink": [r, g, b] (иначе — тёмный цвет самой грани), "fill": 0.8}"""
    import cv2
    from PIL import ImageDraw, ImageFont
    res = float(st.get('res', 0.003 * 2048 / T)) * 0.75
    side = 1 if st['face'] == 'front' else -1
    rgbf = rgb.astype(np.float32) / 255
    G, ok, q, fu, fv = face_grid(rgbf, pm, hit, nm, 2, side, st['x'], st['y'], st['z'], res)
    if ok.sum() < 30: print('  табличка: в рамке пусто', st); return
    h, w = ok.shape
    v = G.max(-1); thr = (np.percentile(v[ok], 15) + np.percentile(v[ok], 85)) / 2
    light = v >= thr; dark = v < thr
    if st.get('lightText'): light, dark = dark, light
    bg = np.median(G[light], 0); ink = np.array(st['ink'], np.float32) / 255 if 'ink' in st else (np.median(G[dark], 0) if dark.sum() > 20 else bg * 0.15)
    k = max(3, int(round(0.01 / res)) | 1)
    clean = cv2.inpaint(np.clip(G * 255, 0, 255).astype(np.uint8), cv2.dilate(dark.astype(np.uint8), np.ones((k, k), np.uint8)), 4, cv2.INPAINT_TELEA).astype(np.float32) / 255
    # слово: по размеру рамки, посередине
    fill = float(st.get('fill', 0.8)); size = h
    for _ in range(40):
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', max(6, int(size)))
        x0, y0, x1, y1 = font.getbbox(st['text'])
        if (x1 - x0) <= w * fill and (y1 - y0) <= h * fill: break
        size *= 0.93
    msk = Image.new('L', (w, h), 0)
    ImageDraw.Draw(msk).text(((w - (x1 - x0)) / 2 - x0, (h - (y1 - y0)) / 2 - y0), st['text'], font=font, fill=255)
    A = np.asarray(msk).astype(np.float32)[..., None] / 255
    if side < 0: A = A[:, ::-1]   # сзади ось X идёт справа налево — слово разворачиваем, чтобы читалось
    Gn = clean * (1 - A) + ink * A
    # буквы у Tripo ещё и выпуклые: их боковые стенки тоже красим (иначе старое слово остаётся тёмным контуром)
    q, fu, fv = face_sel(pm, hit, nm, 2, side, st['x'], st['y'], st['z'], res, -0.3)
    n = grid_put(rgb, q, fu, fv, Gn, np.ones((h, w), bool), flat)
    if os.environ.get('CARS_DEBUG'):
        Image.fromarray(np.clip(np.concatenate([G, clean, Gn], 0) * 255, 0, 255).astype(np.uint8)).resize((w * 3, h * 9), Image.NEAREST).save(os.path.join(os.environ['CARS_DEBUG'], f"stamp-{st['face']}.png"))
    print(f"  табличка {st['face']}: «{st['text']}», {n} точек текстуры")


def glass_band(P, N, UV, IDX, img, hoodY, H, L0, L1, opts):
    """Где у машины стёкла: полоса по высоте и по длине, в которой тёмные точки текстуры — это окна (стекло в текстуре
    тёмное, кузов и стойки — в цвет краски). Низ полосы — чуть выше капота, верх — где на бортах кончается тёмное (крыша).
    → {y: [низ, верх], z: [зад, перёд], lum: порог яркости}. Поправки в art/models.json: "glass": {"y": […], "z": […], "lum": 0.3, "up": 0.03}."""
    T = 256
    rgb = np.asarray(img.convert('RGB').resize((T, T), Image.LANCZOS)).astype(np.float32) / 255
    lum = 0.3 * rgb[:, :, 0] + 0.59 * rgb[:, :, 1] + 0.11 * rgb[:, :, 2]
    pm = np.zeros((T, T, 3), np.float32); nm = np.zeros((T, T, 3), np.float32); hit = np.zeros((T, T), bool)
    fn = np.cross(P[IDX[:, 1]] - P[IDX[:, 0]], P[IDX[:, 2]] - P[IDX[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    for i, tri in enumerate(IDX):
        if P[tri, 1].max() < hoodY - 0.25: continue
        h0 = hit.copy(); raster(pm, hit, UV[tri] % 1.0 * T, P[tri]); nm[hit & ~h0] = fn[i]
    lim = float(opts.get('lum', 0.3))
    side = hit & (nm[:, :, 1] < 0.86) & (nm[:, :, 1] > -0.3)   # борта, лобовое и заднее стекло; крыша и днище не в счёт
    dark = side & (lum < lim)
    y0 = hoodY + float(opts.get('up', 0.03))
    ys = np.arange(y0, H, 0.02); y1 = y0
    miss = 0
    for y in ys:
        q = side & (pm[:, :, 1] >= y) & (pm[:, :, 1] < y + 0.02)
        if q.sum() > 12 and dark[q].mean() > 0.12: y1 = float(y + 0.02); miss = 0
        else:
            miss += 1
            if miss > 4: break
    if 'y' in opts: y0, y1 = opts['y']
    if y1 - y0 < 0.15: return None
    g = dark & (pm[:, :, 1] >= y0 + 0.04) & (pm[:, :, 1] <= y1)
    if g.sum() < 30: return None
    z0, z1 = float(np.percentile(pm[g][:, 2], 0.5) - 0.03), float(np.percentile(pm[g][:, 2], 99.5) + 0.03)
    if 'z' in opts: z0, z1 = opts['z']
    return {'y': [round(y0, 3), round(y1, 3)], 'z': [round(z0, 3), round(z1, 3)], 'lum': lim}


def glass_shell(P, gb, W, opts):
    """Стёкла: у моделей Tripo окна — проёмы, стекла в них нет. Стеклом служит выпуклая оболочка кабины выше пояса, утопленная
    на пару сантиметров: там, где кузов (стойки, крыша), её не видно за ним, а в проёмах она и есть стекло.
    → (точки n×3, треугольники m×3) или None."""
    from scipy.spatial import ConvexHull
    y0, y1 = gb['y']; z0, z1 = gb['z']
    q = (P[:, 1] >= y0) & (P[:, 1] <= y1 + float(opts.get('top', 0.03))) & (np.abs(P[:, 0]) <= W / 2 + 0.005) & (P[:, 2] >= z0 - 0.02) & (P[:, 2] <= z1 + 0.02)
    pts = P[q]
    if len(pts) < 20: return None
    pts = np.unique(np.round(pts / 0.03) * 0.03, axis=0)   # грубая сетка: оболочка из сотни граней, а не из тысяч
    pts[:, 0] = np.clip(pts[:, 0], -W / 2, W / 2); pts[:, 1] = np.clip(pts[:, 1], y0, None)
    pts = np.concatenate([pts, pts * [-1, 1, 1]])            # машина симметрична — и стёкла тоже
    hull = ConvexHull(pts)
    V = pts[hull.vertices]; remap = {v: i for i, v in enumerate(hull.vertices)}
    tris = []; cen = V.mean(0); vn = np.zeros_like(V)
    for simp, eq in zip(hull.simplices, hull.equations):
        n = eq[:3]
        a, b, c = [remap[i] for i in simp]
        if np.dot(np.cross(V[b] - V[a], V[c] - V[a]), n) < 0: b, c = c, b
        for k in (a, b, c): vn[k] += n
        if n[1] < -0.5 or n[1] > 0.93: continue              # дно и потолок оболочки не нужны
        tris.append([a, b, c])
    # внутрь: каждая точка — по своей нормали, только по горизонтали
    vn[:, 1] = 0; ln = np.linalg.norm(vn, axis=1, keepdims=True); vn = np.where(ln > 1e-6, vn / np.maximum(ln, 1e-6), 0)
    V = V - vn * float(opts.get('inset', 0.022))
    tris = np.array(tris); used = np.unique(tris); V = V[used]; tris = np.searchsorted(used, tris)
    return V, tris


def cabin_height(P, IDX, belt, L0, L1, W, step=0.025):
    """Салон сверху: для каждой клетки (x, z) — высота самой верхней поверхности ниже пояса (сиденья, пол, панель)."""
    nx, nz = int(W / step) + 1, int((L1 - L0) / step) + 1
    hm = np.full((nz, nx), -1.0, np.float32)
    x0 = -W / 2
    tri = P[IDX]; keep = tri[:, :, 1].min(1) < belt
    for a, b, c in tri[keep]:
        e1, e2 = b - a, c - a
        n = max(2, int(max(np.abs(e1[[0, 2]]).max(), np.abs(e2[[0, 2]]).max()) / (step * 0.6)) + 1)
        u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, n)); q = (u + v) <= 1.0
        pts = a + u[q][:, None] * e1 + v[q][:, None] * e2
        pts = pts[pts[:, 1] <= belt]
        if not len(pts): continue
        ix = np.clip(((pts[:, 0] - x0) / step).astype(int), 0, nx - 1); iz = np.clip(((pts[:, 2] - L0) / step).astype(int), 0, nz - 1)
        np.maximum.at(hm, (iz, ix), pts[:, 1])
    return hm, x0, step


def seats_of(P, IDX, belt, roof, L0, L1, W, hood_z0, show=False):
    """Сиденья в салоне модели: подушки — ровные площадки высотой между полом и поясом. → ряды [[z подушки, высота], …] от переднего,
    x водителя (левый руль: +X) и место руля."""
    hm, x0, st = cabin_height(P, IDX, belt, L0, L1, W)
    rows = []
    prof = {}
    for sx in (0.36, -0.36):
        ix = int((sx - x0) / st); col = hm[:, max(0, ix - 3): ix + 4]
        h = np.where(col > 0, col, np.nan); h = np.nanmedian(h, axis=1)  # высота вдоль машины на этой полосе
        prof[sx] = h
    h = np.nanmean(np.stack([prof[0.36], prof[-0.36]]), 0)
    zs = L0 + (np.arange(len(h)) + 0.5) * st
    if show: print('   салон (высота вдоль машины, от носа к хвосту, шаг 5 см, дм):', ' '.join('--' if not np.isfinite(v) else '%02d' % int(round(v * 10)) for v in h[::-1][::2]))
    # подушка: участок длиной от 25 см, где высота почти не меняется и лежит ниже пояса на 25–60 см
    lo, hi = belt - 0.52, belt - 0.2
    i = len(h) - 1; zmax = hood_z0 + 0.1
    while i > 0:
        if np.isfinite(h[i]) and lo < h[i] < hi and zs[i] < zmax:
            j = i
            while j > 0 and np.isfinite(h[j - 1]) and abs(h[j - 1] - h[i]) < 0.06: j -= 1
            hh = float(np.nanmedian(h[j:i + 1]))
            if (i - j) * st >= 0.25 and (not rows or abs(hh - rows[0][1]) < 0.13):
                rows.append([round(float(zs[(i + j) // 2]), 3), round(hh, 3)]); i = j - int(0.35 / st); continue
        i -= 1
    return rows[:3], prof


def unstain(rgb, hues):
    """Цветное пятно, которое нейросеть нарисовала на краске ("unstain": [от, до] — тона пятна, градусы): точки пятна и мягкий переход
    вокруг него берут тон и насыщенность краски, светлота остаётся своей. Лампы, диски и стёкла не трогаются: они темнее, бледнее или
    другого тона (этап 21)."""
    hsv = np.asarray(Image.fromarray(rgb).convert('HSV')).astype(np.float32); h, s, v = hsv[..., 0] * 360 / 255, hsv[..., 1] / 255, hsv[..., 2] / 255
    ph, ps, pv = paint_of(rgb); spot = (h > hues[0]) & (h < hues[1]) & (s > 0.10) & (v > 0.55); spot = ndimage.binary_opening(spot, iterations=2)
    near = ndimage.distance_transform_edt(~spot); k = np.clip(1 - near / (rgb.shape[0] / 22), 0, 1)
    body = (v > 0.55) & ((s > 0.10) | spot) & ~((s > 0.62) & (np.abs((h - ph + 180) % 360 - 180) > 40)) & ~((h > 180) & (h < 260))
    k = ndimage.gaussian_filter(np.where(body, np.minimum(1, k * 2.2), 0), rgb.shape[0] / 1024)
    full = np.zeros_like(hsv); full[..., 0] = ph * 255 / 360; full[..., 1] = ps * 255; full[..., 2] = np.clip(np.maximum(v, pv * 0.94), 0, 1) * 255
    good = np.asarray(Image.fromarray(full.astype(np.uint8), 'HSV').convert('RGB')).astype(np.float32); print(f'  пятно на краске: {spot.mean() * 100:.2f} % текстуры')
    return np.clip(rgb * (1 - k[..., None]) + good * k[..., None], 0, 255).astype(np.uint8)


def paint_of(rgb, skip=None):
    """Главный насыщенный цвет текстуры — краска кузова: [тон в градусах, насыщенность, яркость]. skip — точки не в счёт (стёкла, лампы)."""
    a = rgb.reshape(-1, 3).astype(np.float32) / 255
    if skip is not None: a = a[~skip.reshape(-1)]
    mx, mn = a.max(1), a.min(1); d = mx - mn
    sat = d / np.maximum(mx, 1e-3)
    dd = np.maximum(d, 1e-6)
    h = np.where(mx == a[:, 0], ((a[:, 1] - a[:, 2]) / dd) % 6, np.where(mx == a[:, 1], (a[:, 2] - a[:, 0]) / dd + 2, (a[:, 0] - a[:, 1]) / dd + 4)) * 60
    q = (sat > 0.22) & (mx > 0.3)   # бледная краска (мятная) тоже краска; тёмное и серое — нет
    hist = np.bincount((h[q] // 4).astype(int) % 90, minlength=90).astype(np.float64)
    hist = hist + np.roll(hist, 1) + np.roll(hist, -1)   # соседние тона вместе: пик не дробится на границе
    peak = float(hist.argmax() * 4 + 2)
    sel = q & (np.abs((h - peak + 180) % 360 - 180) < 14)
    return [round(float(np.median(h[sel])), 1), round(float(np.median(sat[sel])), 3), round(float(np.median(mx[sel])), 3)]


def build(m, spec):
    mid = m['id']; src = os.path.join(RAW, mid + '.glb')
    P, N, UV, IDX, img = read_glb(src)
    assert img is not None, 'в файле нет текстуры цвета'
    tex0 = np.asarray(img.convert('RGB'))
    kind = m['kind']; L0, L1, W = KIND[kind]
    # ось длины и где нос
    ext = P.max(0) - P.min(0)
    ax = 0 if ext[0] > ext[2] else 2
    front = m.get('front')
    if not front:
        # сзади красные фонари: считаем красные вершины у обоих концов
        col = sample(tex0, UV); red = (col[:, 0] > 0.5) & (col[:, 1] < 0.3) & (col[:, 2] < 0.3)
        t = (P[:, ax] - P[:, ax].min()) / ext[ax]
        lo, hi = red[t < 0.05].sum(), red[t > 0.95].sum()
        front = ('+' if lo >= hi else '-') + 'xz'[ax // 2]
        print(f'  нос: {front} (красных вершин у концов: {lo} и {hi})')
    ang = {'+z': 0.0, '-z': np.pi, '+x': -np.pi / 2, '-x': np.pi / 2}[front]
    c, s = np.cos(ang), np.sin(ang)
    R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    P = P @ R.T; N = N @ R.T
    if m.get('mirror'):   # зеркально слева направо (двери автобуса — к тротуару); надписи потом разворачиваются ("labels")
        P[:, 0] *= -1; N[:, 0] *= -1; IDX = IDX[:, [0, 2, 1]]
    # масштаб по длине, колёса на землю, середина по ширине
    k = (L1 - L0) / (P[:, 2].max() - P[:, 2].min())
    P *= k
    P[:, 1] -= np.percentile(P[:, 1], 0.15)
    H = float(P[:, 1].max())
    bodyq = P[:, 1] < H * 0.5
    xs = P[bodyq, 0]; P[:, 0] -= (np.percentile(xs, 0.3) + np.percentile(xs, 99.7)) / 2
    xs = P[bodyq, 0]; Wm = float(np.percentile(xs, 99.7) - np.percentile(xs, 0.3))
    gd0 = spec.get('groupDefaults', {}).get(m['group'], {})
    if m.get('by', gd0.get('by', 'length')) == 'width':
        # модель короче и шире кузова игры (по одной картинке Tripo часто сжимает длину): подгоняем целиком по ширине, без растяжения —
        # машина выходит короче кузова из KIND, её настоящие L0 и L1 идут в манифест (и в dims машины в src/js/vehicles.js)
        s2 = W * float(m.get('wide', 1.0)) / Wm
        P *= s2; Wm *= s2; H *= s2; fit = 1.0
    else:
        fit = float(np.clip(W / Wm, 0.93, 1.07)) if m.get('fitW', True) else 1.0
        P[:, 0] *= fit
        N[:, 0] /= fit; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    P[:, 2] += (L0 + L1) / 2 - (P[:, 2].min() + P[:, 2].max()) / 2   # середина модели — в середине кузова игры
    L0, L1 = float(P[:, 2].min()), float(P[:, 2].max())
    wheels, wr, pieces = wheels_of(P, N, IDX, Wm * fit / 2)
    # колёса, у которых круг протектора нашёлся неверно: "wheelFix": {"front": [y, z, r], "rear": […]} — центр и радиус оси руками
    for axle, ks in (('front', (0, 1)), ('rear', (2, 3))):
        fx = m.get('wheelFix', {}).get(axle)
        if fx:
            for k_ in ks: wheels[k_][1], wheels[k_][2], wheels[k_][3] = fx[0], fx[1], fx[2]
    if m.get('wheelFix'): wr = round(float(np.mean([w[3] for w in wheels])), 3); print('  колёса поправлены руками:', m['wheelFix'])
    # капот: высота и где начинается стекло
    midq = np.abs(P[:, 0]) < 0.35
    hoodY = float(np.percentile(P[midq & (P[:, 2] > L1 - 1.0) & (P[:, 2] < L1 - 0.45), 1], 98))
    zf = L1 - 0.5
    for z in np.arange(L1 - 0.5, 0.0, -0.05):
        sl = midq & (np.abs(P[:, 2] - z) < 0.05)
        if sl.sum() and P[sl, 1].max() > hoodY + 0.1: zf = float(z + 0.05); break
    # текстура
    gd = spec.get('groupDefaults', {}).get(m['group'], {})
    T = int(m.get('tex', gd.get('tex', 1024)))
    rgb = np.asarray(img.convert('RGB').resize((T, T), Image.LANCZOS)).copy()
    if m.get('unstain'): rgb = unstain(rgb, m['unstain'])
    # где на текстуре какая точка машины и куда смотрит её грань — для всей модели (лампы, стёкла, надписи)
    pm = np.zeros((T, T, 3), np.float32); nm = np.zeros((T, T, 3), np.float32); hit = np.zeros((T, T), bool)
    fn = np.cross(P[IDX[:, 1]] - P[IDX[:, 0]], P[IDX[:, 2]] - P[IDX[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    for i, tri in enumerate(IDX): raster(pm, hit, UV[tri] % 1.0 * T, P[tri], nm, fn[i])
    # надписи: с хорошего борта — на второй; слово на табличке — шрифтом
    flat = np.zeros((T, T), bool)
    for lab in m.get('labels', []): label_copy(rgb, pm, hit, nm, lab, T, flat)
    for st in m.get('stamps', []): text_stamp(rgb, pm, hit, nm, st, T, flat)
    r, gg, b = [rgb[:, :, i].astype(np.float32) / 255 for i in range(3)]
    lum = 0.3 * r + 0.59 * gg + 0.11 * b
    hue, sat, mx = hsv_of(rgb.astype(np.float32) / 255)
    box = lambda g: (hit & (np.abs(pm[:, :, 0]) >= g.get('ax', [0, 9])[0]) & (np.abs(pm[:, :, 0]) <= g.get('ax', [0, 9])[1]) & (pm[:, :, 1] >= g.get('y', [0, 9])[0]) & (pm[:, :, 1] <= g.get('y', [0, 9])[1])
                     & (pm[:, :, 2] >= g.get('z', [-9, 9])[0]) & (pm[:, :, 2] <= g.get('z', [-9, 9])[1]) & (pm[:, :, 0] * g.get('side', 0) >= 0))
    glow = np.zeros((T, T), np.uint8)
    rules = m.get('glow', [])
    if not rules and m['group'] == 'traffic':
        # фары и поворотники — светлое и тёплое спереди, фонари — красное сзади
        rules = [{'z': [L1 - 0.35, 9], 'y': [0.35, 1.25], 'face': 'front', 'lum': 0.58, 'warm': 0.08, 'k': 1.0}, {'z': [-9, L0 + 0.35], 'y': [0.35, 1.35], 'face': 'back', 'hot': True, 'k': 0.85}]
    lamp_y = {}
    for g in rules:
        ok = box(g)
        if g.get('face') == 'front': ok &= nm[:, :, 2] > 0.15
        if g.get('face') == 'back': ok &= nm[:, :, 2] < -0.15
        if 'lum' in g: ok &= lum > g['lum']
        if 'dark' in g: ok &= lum < g['dark']
        if 'sat' in g: ok &= sat < g['sat']
        if 'satMin' in g: ok &= sat > g['satMin']
        if 'hue' in g: ok &= (np.abs((hue - (g['hue'][0] + g['hue'][1]) / 2 + 180) % 360 - 180) <= (g['hue'][1] - g['hue'][0]) / 2) & (sat > 0.2)
        if 'warm' in g: ok &= (r - b) > g['warm']
        if g.get('red'): ok &= (r > 0.42) & (gg < r * 0.4) & (b < r * 0.45)
        if g.get('hot'): ok &= (r > 0.5) & (b < r * 0.42) & (gg < r * 0.7)
        glow[ok] = np.maximum(glow[ok], int(round(127 * g.get('k', 1.0))))
        if ok.any() and 'z' in g and (g['z'][1] <= -1 or g['z'][0] >= 1):  # высота задних и передних огней — для ореолов стоп-сигналов в игре
            lamp_y.setdefault('rear' if g['z'][1] <= -1 else 'front', []).append((int(ok.sum()), float(np.median(pm[:, :, 1][ok]))))
    if rules: print(f"  лампы: {int((glow > 0).sum())} точек текстуры")
    # краска кузова в текстуре: по ней игра перекрашивает машину (гараж, цвета потока). "paint": [тон, насыщенность, яркость] в art/models.json —
    # своя (у чёрной машины насыщенность 0: краской считается тёмное и бесцветное)
    paint = m['paint'] if 'paint' in m else paint_of(rgb, (glow > 0) | ~hit)
    # Стёкла. У новых моделей (этап 12.5) стекло — тёмная поверхность самого кузова (образы рисовались с глухими стёклами), салона нет.
    # Чтобы краска из гаража и перекраска потока не трогали стекло (бирюзовое стекло близко по тону к мятной и синей краске),
    # его точки помечаются в альфа-канале числом 250: для огней это почти ноль, а краска красит только то, где альфа 255.
    gopt = m.get('glass', {})
    gb = glass_band(P, N, UV, IDX, img, hoodY, H, L0, L1, gopt) if gopt is not False else None
    keep = np.zeros((T, T), bool)
    if gb and m.get('keepGlass', gd.get('keepGlass', True)):
        y0g, y1g = gb['y'][0], gb['y'][1] + 0.04
        keep = hit & (pm[:, :, 1] >= y0g) & (pm[:, :, 1] <= y1g) & (pm[:, :, 2] >= gb['z'][0] - 0.05) & (pm[:, :, 2] <= gb['z'][1] + 0.05) & (lum < float(gopt.get('keepLum', 0.3)))
        if paint[1] < 0.05: keep &= (sat > float(gopt.get('keepSat', 0.3))) & (np.abs((hue - 183 + 180) % 360 - 180) < 35)   # чёрный кузов: стекло — тёмное, но цветное (бирюзовое); стойки и крыша — бесцветные
        else: keep &= ~((np.abs((hue - paint[0] + 180) % 360 - 180) < float(gopt.get('keepHue', 24))) & (sat > 0.2))   # тёмное того же тона, что краска, — тень на кузове, а не стекло
        if keep.any(): print(f"  стёкла в текстуре: {int(keep.sum())} точек «не красить», тон стекла около {float(np.median(hue[keep])):.0f}°, насыщенность {float(np.median(sat[keep])):.2f}")
    for kb in m.get('keep', []): keep |= box(kb)   # ещё места, которые краска не трогает: {ax, y, z, side} — как у ламп
    alpha = 255 - glow
    alpha[keep & (glow == 0)] = 250
    rgba = np.dstack([rgb, alpha])
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, mid + '.webp'), quality=int(m.get('q', 88)), method=6, exact=True)
    # телефонам — вдвое меньшая текстура (этап 12.5): .s.webp; карта нормалей Tripo (мелкий рельеф: швы, решётки, фары) — .n.webp и .ns.webp
    Image.merge('RGBA', [*Image.fromarray(rgb).resize((T // 2, T // 2), Image.LANCZOS).split(), Image.fromarray(alpha).resize((T // 2, T // 2), Image.BOX)]).save(os.path.join(OUT, mid + '.s.webp'), quality=int(m.get('q', 88)), method=6, exact=True)
    nimg = read_normal(src) if m.get('nrm', True) else None
    if nimg is not None:
        nr = nimg.convert('RGB').resize((T, T), Image.LANCZOS)
        if flat.any():   # где надпись переписана — рельеф старой надписи убираем (гладко), с мягким краем
            import cv2
            k = cv2.GaussianBlur(cv2.dilate(flat.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 1.5)[..., None]
            nr = Image.fromarray(np.clip(np.asarray(nr).astype(np.float32) * (1 - k) + np.array([128, 128, 255], np.float32) * k, 0, 255).astype(np.uint8))
        nr.save(os.path.join(OUT, mid + '.n.webp'), quality=92, method=6)
        nr.resize((T // 2, T // 2), Image.LANCZOS).save(os.path.join(OUT, mid + '.ns.webp'), quality=92, method=6)
    # слитые с кузовом колёса — в детали (после текстуры: карта «где на текстуре какая точка машины» снята с исходной сетки)
    if m.get('splitWheels', gd.get('splitWheels', True)):
        P, N, UV, IDX, pieces = split_wheels(P, N, UV, IDX, wheels, pieces)
    # сетка: квантуем и склеиваем одинаковые вершины
    pmin, pmax = P.min(0), P.max(0)
    qp = np.round((P - pmin) / (pmax - pmin) * 65535).astype(np.uint16)
    quv = np.round(np.clip(np.stack([wrap1(UV[:, 0]), 1.0 - wrap1(UV[:, 1])], 1), 0, 1) * 65535).astype(np.uint16)
    qn = np.round(N * 127).astype(np.int8)
    key = np.concatenate([qp.astype(np.int32), quv.astype(np.int32), qn.astype(np.int32)], 1)
    uniq, inv = np.unique(key, axis=0, return_inverse=True)
    idx = inv.reshape(-1)[IDX]
    good = (idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])
    # порядок треугольников: сначала кузов, потом колёса-детали по одному — игре хватает номеров первых треугольников колёс
    lab = np.full(len(IDX), -1)
    for k, tri in enumerate(pieces):
        if tri is not None: lab[tri] = k
    lab = lab[good]; idx = idx[good]
    order = np.argsort(lab, kind='stable'); idx = idx[order]; lab = lab[order]
    wheel_tris = [[int(np.flatnonzero(lab == k)[0]), int((lab == k).sum())] if (lab == k).any() else None for k in range(4)]
    nv, ni = len(uniq), idx.size
    wide = nv > 65535
    buf = bytearray(struct.pack('<4sIII6f', b'TXC1', nv, ni, 1 if wide else 0, *pmin, *pmax))
    buf += uniq[:, 0:3].astype('<u2').tobytes() + uniq[:, 3:5].astype('<u2').tobytes() + uniq[:, 5:8].astype(np.int8).tobytes()
    buf += b'\0' * (-len(buf) % 4)
    buf += idx.astype('<u4' if wide else '<u2').tobytes()
    # сетка едет в JSON (двоичные данные в base64): такие файлы раздаёт любой хостинг, включая страницу-артефакт
    mesh_out = {'format': 'TXC1', 'bytes': len(buf), 'data': base64.b64encode(bytes(buf)).decode('ascii')}
    old = os.path.join(OUT, mid + '.bin')
    if os.path.exists(old): os.remove(old)
    tb = os.path.getsize(os.path.join(OUT, mid + '.webp'))
    print(f'  {mid}: {len(idx)} треугольников, {nv} вершин, сетка {len(buf) // 1024} КБ, текстура {T}px {tb // 1024} КБ; ширина {Wm:.2f}→{Wm * fit:.2f} (кузов игры {W}), высота {H:.2f}, колесо r={wr}, оси {wheels[2][2]} и {wheels[0][2]}')
    meta = {'id': mid, 'group': m['group'], 'kind': kind, 'tris': int(len(idx)), 'verts': int(nv), 'bin': len(buf), 'tex': T, 'webp': tb,
            'L0': round(float(P[:, 2].min()), 3), 'L1': round(float(P[:, 2].max()), 3), 'W': round(Wm * fit, 3), 'H': round(H, 3),
            'wheels': wheels, 'wr': wr, 'wheelTris': wheel_tris, 'hood': {'y': round(hoodY, 3), 'z0': round(zf, 3), 'z1': round(L1 - 0.14, 3)}}
    meta['sm'] = True  # есть .s.webp
    if nimg is not None: meta['nrm'] = True
    meta['paint'] = paint; print('  краска:', paint)
    glass3d = None
    if gb:
        rows, _ = seats_of(P, IDX, gb['y'][0], gb['y'][1], L0, L1, Wm * fit, zf, show='--cabin' in sys.argv)
        print('  сиденья (z, высота подушки):', rows)
        if rows and not m.get('seats3d'): meta['seats3d'] = rows
        # оболочка-стекло нужна только моделям с пустыми проёмами окон; у моделей с глухим стеклом её нет ("shell": false)
        gs = glass_shell(P, gb, Wm * fit, m.get('glass', {})) if m.get('shell', gd.get('shell', True)) else None
        if gs:
            gb['tris'] = int(len(gs[1])); glass3d = {'p': [round(float(v), 3) for v in gs[0].reshape(-1)], 'i': [int(v) for v in gs[1].reshape(-1)]}
            print(f"  стёкла-оболочка: {len(gs[0])} точек, {len(gs[1])} треугольников")
    if gb: meta['glass'] = gb; print('  стёкла:', gb)
    else: print('  стёкла: не найдены')
    if m.get('seats3d') and not meta.get('seats3d'): meta['seats3d'] = m['seats3d']  # сиденья не нашлись по модели — заданы руками в art/models.json
    for k2 in ('car', 'name', 'seats', 'sign', 'parts', 'paintKeep'):
        if k2 in m: meta[k2] = m[k2]
    if m.get('hollow', gd.get('hollow')): meta['hollow'] = True   # кузов пустой внутри (салона нет): игра рисует его изнанку тёмной — видно в проёме открытой двери
    if rules: meta['glow'] = True
    # Высота, ниже которой огни считаются стоп-сигналами и поворотниками (в игре — uLamp.z, обычно 1.18 м: выше — табличка и мигалки).
    # У фургонов и автобуса фонари стоят выше: берём верх правил задних огней из art/models.json
    rear_top = [g['y'][1] for g in rules if 'y' in g and g['y'][1] < 5 and g.get('z', [-9, 9])[1] <= -1]
    if rear_top and max(rear_top) + 0.03 > 1.18: meta['lampY'] = round(max(rear_top) + 0.03, 3)
    if lamp_y: meta['lampH'] = [round(max(lamp_y[k2])[1], 3) if k2 in lamp_y else d for k2, d in (('rear', 0.74), ('front', 0.7))]  # [сзади, спереди]
    if glass3d: mesh_out['glass'] = glass3d
    json.dump(mesh_out, open(os.path.join(OUT, mid + '.mesh.json'), 'w'))
    return meta


def main():
    spec = json.load(open(os.path.join(ROOT, 'art', 'models.json'), encoding='utf8'))
    want = [a for a in sys.argv[1:] if not a.startswith('-')]
    mpath = os.path.join(OUT, 'manifest.json')
    built = {}
    for m in spec['models']:
        if m['group'] not in ('taxi', 'traffic', 'car') or (want and m['id'] not in want): continue  # car — машины PALM RUSH (этап 4)  # здания и предметы собирает tools/props.py
        if not os.path.exists(os.path.join(RAW, m['id'] + '.glb')):
            print(f"  {m['id']}: сырого файла нет — пропуск"); continue
        built[m['id']] = build(m, spec)
    # манифест читается заново прямо перед записью и под замком: несколько запусков сразу (по одной машине) не затирают друг друга
    import fcntl, tempfile
    with open(os.path.join(tempfile.gettempdir(), 'taxi-manifest.lock'), 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        man = json.load(open(mpath, encoding='utf8')) if os.path.exists(mpath) else {'models': {}}
        man['models'].update(built)
        # остальные модели манифеста (из «Такси», люди, здания) остаются на месте, новые — в конце
        json.dump(man, open(mpath, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    print('манифест:', os.path.relpath(mpath, ROOT), '—', len(man['models']), 'моделей')


if __name__ == '__main__':
    main()
