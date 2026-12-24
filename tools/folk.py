#!/usr/bin/env python3
"""Люди из Tripo (модель со скелетом) → файлы для игры.

    python3 tools/folk.py [id …] [--mask]     модели группы person из art/models.json, у которых есть art/tripo/raw/<id>-rig1.glb
                                              --mask — рядом в shots/models/<id>-tint.png картинка: что перекрашивается

Пишет в assets/models/:
    <id>.mesh.json — сетка (как у машин и зданий), привязка вершин к костям, кости в исходной стойке и «канон» для клипов;
    <id>.webp, <id>.s.webp — цвет 512 и 256: одежда, кожа и волосы в нём серые (только светотень), цвет им даёт игра;
    <id>.m.webp, <id>.ms.webp — маски: красный канал — верх одежды, зелёный — низ, синий — кожа; волосы — в альфа-канале цвета;
    строку манифеста (kind: folk).

Человек приводится к общему виду: рост 1, подошвы на нуле, лицом к +Z. Движения (assets/models/mocap.json, собирает
tools/mocap.mjs) записаны не в костях модели, а в поворотах суставов «куклы», у которой руки и ноги в исходной стойке
смотрят прямо вниз: поворот кости = поворот сустава × исходная ориентация кости в этой стойке («канон»). Поэтому один
клип подходит любому человеку с таким набором костей.

Настройки в art/models.json:
    tint — что перекрашивается: {"top": правило, "bottom": правило, "skin": правило, "hair": правило}; правило — как у
           огней зданий: {"hue": [от, до], "sat": 0.3, "satMax": 1, "val": 0.2, "valMax": 1, "y": [от, до]} (y — доля роста);
           "close": N — затянуть в маске дырки до 2·N точек (тёмные волосы); общие правила — в groupDefaults.person;
    tex  — сторона текстуры (512).
Нужны numpy, scipy и Pillow.
"""
import base64, io, json, os, re, struct, sys
import numpy as np
from PIL import Image
from scipy import ndimage
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'art', 'tripo', 'raw')
OUT = os.path.join(ROOT, 'assets', 'models')
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

# (hsv и texel_map — из tools/props.py «Такси»)
def wrap1(u): return np.where((u >= 0) & (u <= 1), u, u % 1.0)  # ровно 1,0 — это край текстуры, а не 0: иначе треугольник тянется через всю текстуру (этап 21)

def hsv(rgb):
    r, g, b = [rgb[..., i].astype(np.float32) / 255 for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b); mn = np.minimum(np.minimum(r, g), b); d = mx - mn
    h = np.zeros_like(mx); nz = d > 1e-5
    rc = nz & (mx == r); gc = nz & (mx == g) & ~rc; bc = nz & ~rc & ~gc
    h[rc] = ((g - b)[rc] / d[rc]) % 6; h[gc] = (b - r)[gc] / d[gc] + 2; h[bc] = (r - g)[bc] / d[bc] + 4
    return h * 60, np.where(mx > 1e-5, d / np.maximum(mx, 1e-5), 0), mx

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

# суставы «куклы» → имена костей (скелет Tripo v1.0 с разметкой mixamo)
NAMES = {
    'hips': r'Hips$', 'spine': r'Spine$', 'spine1': r'Spine1$', 'spine2': r'Spine2$', 'neck': r'Neck$', 'head': r'Head$',
    'shL': r'LeftShoulder$', 'aL': r'LeftArm$', 'eL': r'LeftForeArm$', 'hL': r'LeftHand$',
    'shR': r'RightShoulder$', 'aR': r'RightArm$', 'eR': r'RightForeArm$', 'hR': r'RightHand$',
    'lL': r'LeftUpLeg$', 'kL': r'LeftLeg$', 'fL': r'LeftFoot$', 'lR': r'RightUpLeg$', 'kR': r'RightLeg$', 'fR': r'RightFoot$',
}
KEYS = list(NAMES)
DOWN = np.array([0.0, -1.0, 0.0])


# ---------- кватернионы (x, y, z, w) ----------
def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def qconj(q): return np.array([-q[0], -q[1], -q[2], q[3]])


def qrot(q, v):
    u = q[:3]; t = 2 * np.cross(u, v)
    return v + q[3] * t + np.cross(u, t)


def qmat(R):
    """Матрица поворота 3×3 → кватернион."""
    t = R[0, 0] + R[1, 1] + R[2, 2]
    if t > 0:
        s = np.sqrt(t + 1) * 2; q = [(R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s, s / 4]
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = np.sqrt(1 + R[0, 0] - R[1, 1] - R[2, 2]) * 2; q = [s / 4, (R[0, 1] + R[1, 0]) / s, (R[0, 2] + R[2, 0]) / s, (R[2, 1] - R[1, 2]) / s]
    elif R[1, 1] > R[2, 2]:
        s = np.sqrt(1 + R[1, 1] - R[0, 0] - R[2, 2]) * 2; q = [(R[0, 1] + R[1, 0]) / s, s / 4, (R[1, 2] + R[2, 1]) / s, (R[0, 2] - R[2, 0]) / s]
    else:
        s = np.sqrt(1 + R[2, 2] - R[0, 0] - R[1, 1]) * 2; q = [(R[0, 2] + R[2, 0]) / s, (R[1, 2] + R[2, 1]) / s, s / 4, (R[1, 0] - R[0, 1]) / s]
    q = np.array(q); return q / np.linalg.norm(q)


def qfrom(a, b):
    """Кратчайший поворот единичного вектора a в b."""
    d = float(np.dot(a, b))
    if d < -0.999999:
        ax = np.cross([1.0, 0, 0], a)
        if np.linalg.norm(ax) < 1e-6: ax = np.cross([0, 1.0, 0], a)
        ax /= np.linalg.norm(ax); return np.array([*ax, 0.0])
    q = np.array([*np.cross(a, b), 1 + d]); return q / np.linalg.norm(q)


def rot_of(M):
    """Поворот из матрицы 4×4 (масштаб и перекос отбрасываются)."""
    u, _, vt = np.linalg.svd(M[:3, :3]); R = u @ vt
    if np.linalg.det(R) < 0: u[:, -1] *= -1; R = u @ vt
    return R


# ---------- чтение модели со скелетом ----------
def read_rig(path):
    data = open(path, 'rb').read()
    assert data[:4] == b'glTF', 'не GLB'
    off, js, bins = 12, None, None
    while off < len(data):
        n, kind = struct.unpack_from('<I4s', data, off); chunk = data[off + 8: off + 8 + n]
        if kind == b'JSON': js = json.loads(chunk)
        elif kind[:3] == b'BIN': bins = chunk
        off += 8 + n

    def acc(i):
        a = js['accessors'][i]; v = js['bufferViews'][a['bufferView']]
        raw = bins[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]; stride = v.get('byteStride')
        dt, nc, cnt = np.dtype(CT[a['componentType']]), NC[a['type']], a['count']; o = a.get('byteOffset', 0)
        if stride and stride != dt.itemsize * nc: arr = np.ndarray((cnt, nc), dt, raw, o, (stride, dt.itemsize)).copy()
        else: arr = np.frombuffer(raw, dt, cnt * nc, o).reshape(cnt, nc).copy()
        if a.get('normalized') and dt.kind in 'iu': arr = arr.astype(np.float32) / np.iinfo(dt).max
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

    nodes = js['nodes']; par = [-1] * len(nodes)
    for i, n in enumerate(nodes):
        for c in n.get('children', []): par[c] = i
    W = [None] * len(nodes)

    def world(i):
        if W[i] is None: W[i] = local(nodes[i]) if par[i] < 0 else world(par[i]) @ local(nodes[i])
        return W[i]
    for i in range(len(nodes)): world(i)
    mesh_node = next(i for i, n in enumerate(nodes) if 'mesh' in n and 'skin' in n)
    skin = js['skins'][nodes[mesh_node]['skin']]; joints = skin['joints']
    ibm = acc(skin['inverseBindMatrices']).astype(np.float64).reshape(-1, 4, 4).transpose(0, 2, 1)
    prims = js['meshes'][nodes[mesh_node]['mesh']]['primitives']
    assert len(prims) == 1, 'ожидалась одна сетка'
    p = prims[0]; at = p['attributes']
    P = acc(at['POSITION']).astype(np.float64); N = acc(at['NORMAL']).astype(np.float64); UV = acc(at['TEXCOORD_0']).astype(np.float64)
    J = acc(at['JOINTS_0']).astype(np.int64); Wt = acc(at['WEIGHTS_0']).astype(np.float64)
    IDX = acc(p['indices']).reshape(-1, 3).astype(np.int64)
    mat = js['materials'][p['material']]; ti = mat['pbrMetallicRoughness']['baseColorTexture']['index']
    im = js['images'][js['textures'][ti]['source']]; v = js['bufferViews'][im['bufferView']]
    img = Image.open(io.BytesIO(bins[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']])).convert('RGB')
    return dict(nodes=nodes, par=par, W=W, joints=joints, ibm=ibm, P=P, N=N, UV=UV, J=J, Wt=Wt, IDX=IDX, img=img)


def rule_mask(g, hh, ss, vv, pm, hit):
    h0, h1 = g.get('hue', [0, 360])
    ok = ((hh >= h0) & (hh <= h1)) if h0 <= h1 else ((hh >= h0) | (hh <= h1))
    ok &= hit & (ss >= g.get('sat', 0)) & (ss <= g.get('satMax', 1)) & (vv >= g.get('val', 0)) & (vv <= g.get('valMax', 1))
    for ax, key in ((0, 'x'), (1, 'y'), (2, 'z')):
        if key in g: ok &= (pm[:, :, ax] >= g[key][0]) & (pm[:, :, ax] <= g[key][1])
    return ok


def build(m, spec, mask=False):
    mid = m['id']; g = read_rig(os.path.join(RAW, mid + '-rig1.glb'))
    nodes, par, W, joints = g['nodes'], g['par'], g['W'], g['joints']
    # вершины в исходной стойке, в мировых координатах файла
    S = np.einsum('jab,jbc->jac', np.array([W[j] for j in joints]), g['ibm'])  # кость × обратная исходная
    Wt = g['Wt'] / np.maximum(g['Wt'].sum(1, keepdims=True), 1e-9)
    P4 = np.concatenate([g['P'], np.ones((len(g['P']), 1))], 1)
    P = np.zeros((len(P4), 3)); N = np.zeros((len(P4), 3))
    for k in range(4):
        Sk = S[g['J'][:, k]]; w = Wt[:, k:k + 1]
        P += w * np.einsum('nab,nb->na', Sk, P4)[:, :3]; N += w * np.einsum('nab,nb->na', Sk[:, :3, :3], g['N'])
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    # кости: родитель раньше ребёнка
    jset = {j: i for i, j in enumerate(joints)}

    def jpar(j):
        p = par[j]
        while p >= 0 and p not in jset: p = par[p]
        return p
    order, seen = [], set()

    def visit(j):
        if j in seen: return
        p = jpar(j)
        if p >= 0: visit(p)
        seen.add(j); order.append(j)
    for j in joints: visit(j)
    new_of = {jset[j]: i for i, j in enumerate(order)}  # номер кости в файле → наш номер
    name = [re.sub(r'^mixamorig:?', '', nodes[j].get('name', '')) for j in order]
    bpar = [(order.index(jpar(j)) if jpar(j) >= 0 else -1) for j in order]
    pos = np.array([W[j][:3, 3] for j in order]); R = [rot_of(W[j]) for j in order]
    key = {}
    for k, pat in NAMES.items():
        hit = [i for i, nm in enumerate(name) if re.search(pat, nm)]
        assert hit, f'{mid}: нет кости {k}'
        key[k] = hit[0]
    # общий вид: лицом к +Z, рост 1, подошвы на нуле, таз над началом координат
    left = pos[key['aL']] - pos[key['aR']]; left[1] = 0; left /= np.linalg.norm(left)
    fwd = np.cross(left, [0, 1.0, 0]); fwd /= np.linalg.norm(fwd)
    ang = np.arctan2(fwd[0], fwd[2]); c, s = np.cos(-ang), np.sin(-ang)
    Ry = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]); fix = qmat(Ry)
    y0, y1 = P[:, 1].min(), P[:, 1].max(); sc = 1.0 / (y1 - y0)
    org = np.array([pos[key['hips']][0], y0, pos[key['hips']][2]])
    norm = lambda v: ((v - org) @ Ry.T) * sc
    P = norm(P); N = N @ Ry.T; pos = norm(pos); quat = [qmul(fix, qmat(r)) for r in R]
    # «канон»: ориентации костей в стойке куклы (руки и ноги прямо вниз) — тем же правилом, что в «Рыбаке»
    canon = {k: quat[key[k]].copy() for k in KEYS}
    at = {k: pos[key[k]] for k in KEYS}
    for a, b, tip in (('aL', 'eL', None), ('eL', 'hL', 'hL'), ('aR', 'eR', None), ('eR', 'hR', 'hR'), ('lL', 'kL', None), ('kL', 'fL', 'fL'), ('lR', 'kR', None), ('kR', 'fR', 'fR')):
        d = at[b] - at[a]; sw = qfrom(d / np.linalg.norm(d), DOWN)
        canon[a] = qmul(sw, quat[key[a]])
        if tip: canon[tip] = qmul(sw, quat[key[tip]])
    hip_y = float(at['hips'][1] - min(at['fL'][1], at['fR'][1]))
    # привязка: номера костей — в нашем порядке, веса — в байтах с суммой 255
    J = np.vectorize(new_of.get)(g['J']); Wq = np.round(Wt * 255).astype(np.int64)
    J[Wq == 0] = 0
    for i in np.nonzero(Wq.sum(1) != 255)[0]: Wq[i, np.argmax(Wq[i])] += 255 - Wq[i].sum()
    assert Wq.min() >= 0 and Wq.max() <= 255
    # голова и кисти: куда надевать шляпу и вешать сумку
    top = J[np.arange(len(J)), Wq.argmax(1)]
    hv = P[(top == key['head'])]
    head = {'y': round(float(hv[:, 1].max()), 4), 'c': [round(float(v), 4) for v in (hv[:, 0].mean(), (hv[:, 1].min() + hv[:, 1].max()) / 2, hv[:, 2].mean())],
            'r': round(float(max(np.ptp(hv[:, 0]), np.ptp(hv[:, 2])) / 2), 4)}
    tv = P[(top == key['spine1']) | (top == key['spine2'])]; back = round(float(tv[:, 2].min()), 4)
    # ---------- текстура и маски перекраски ----------
    T = int(m.get('tex') or (spec.get('groupDefaults', {}).get(m['group'], {}).get('tex')) or 512)
    T2 = T * 2  # считаем на двойном размере, потом уменьшаем: края масок получаются мягкими
    rgb = np.asarray(g['img'].resize((T2, T2), Image.LANCZOS)).copy()
    hh, ss, vv = hsv(rgb)
    pm, _nm, hit = texel_map(P, N, np.stack([g['UV'][:, 0], g['UV'][:, 1]], 1), g['IDX'], T2)
    rules = m.get('tint', {}); masks = {}; shade = rgb.astype(np.float32)
    hy0, hy1 = hv[:, 1].min(), hv[:, 1].max()
    eyes = hit & (vv < 0.16) & (pm[:, :, 1] > hy0 + 0.2 * (hy1 - hy0)) & (pm[:, :, 1] < hy0 + 0.7 * (hy1 - hy0)) & (pm[:, :, 2] > head['c'][2] + head['r'] * 0.45)
    head['eye'] = round(float(pm[eyes][:, 1].mean()) if eyes.sum() > 20 else float(hy0 + 0.42 * (hy1 - hy0)), 4)
    face = hv[np.abs(hv[:, 1] - head['eye']) < 0.25 * head['r']]
    head['f'] = round(float(face[:, 2].max()) if len(face) else head['c'][2] + head['r'], 4)
    info = []
    for part in ('top', 'bottom', 'skin', 'hair'):
        mk = np.zeros((T2, T2), bool)
        rl = rules.get(part)
        for r1 in (rl if isinstance(rl, list) else [rl] if rl else []):
            m1 = rule_mask(r1, hh, ss, vv, pm, hit)
            if r1.get('close'):  # затянуть дырки (у тёмных волос самые чёрные точки не проходят порог яркости), глаза не трогая
                m1 = ndimage.binary_closing(m1, iterations=int(r1['close']) * 2) & hit & ~ndimage.binary_dilation(eyes, iterations=3)
                if 'y' in r1: m1 &= (pm[:, :, 1] >= r1['y'][0]) & (pm[:, :, 1] <= r1['y'][1])
            mk |= m1
        for prev in masks.values(): mk &= ~prev
        masks[part] = mk
        if mk.any():
            ref = float(np.percentile(vv[mk & hit], 88)) if (mk & hit).any() else 1.0
            k = np.clip(vv / max(ref, 1e-3), 0, 1.0)
            shade[mk] = (k[mk] * 255)[:, None]
            info.append(f'{part} {mk[hit].mean() * 100:.0f}% (яркость {ref:.2f})')
    # поля вокруг лоскутов текстуры: незанятые точки берут цвет и маску ближайшей занятой, иначе на швах и в мелких
    # копиях текстуры проступает исходный цвет полей
    _, (iy, ix) = ndimage.distance_transform_edt(~hit, return_indices=True)
    shade = shade[iy, ix]; masks = {k: v[iy, ix] for k, v in masks.items()}; rgb_fill = rgb[iy, ix]
    small = lambda a, size: np.asarray(Image.fromarray(a).resize((size, size), Image.LANCZOS))
    os.makedirs(OUT, exist_ok=True)
    sizes = {}
    for suffix, size in (('', T), ('.s', T // 2)):
        col = small(np.clip(shade, 0, 255).astype(np.uint8), size)
        hair = small((masks['hair'] * 255).astype(np.uint8), size)
        rgba = np.dstack([col, 255 - (hair.astype(np.int32) * 127 // 255).astype(np.uint8)])
        Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, f'{mid}{suffix}.webp'), quality=88, method=6, exact=True)
        mm = np.dstack([small((masks[k] * 255).astype(np.uint8), size) for k in ('top', 'bottom', 'skin')])
        mf = os.path.join(OUT, f'{mid}.m{suffix[1:]}.webp'); tinted = any(masks[k].any() for k in ('top', 'bottom', 'skin'))
        if tinted: Image.fromarray(mm, 'RGB').save(mf, quality=88, method=6)
        elif os.path.exists(mf): os.remove(mf)  # перекрашивать нечего: чёрную маску игра берёт из кода (folk.js, blackMask)
        sizes[suffix] = os.path.getsize(os.path.join(OUT, f'{mid}{suffix}.webp')) + (os.path.getsize(mf) if tinted else 0)
    if mask:
        os.makedirs(os.path.join(ROOT, 'shots', 'models'), exist_ok=True)
        vis = (rgb_fill * 0.25).astype(np.uint8)
        for part, c in (('top', (255, 80, 80)), ('bottom', (80, 255, 120)), ('skin', (90, 140, 255)), ('hair', (255, 230, 80))): vis[masks[part]] = c
        Image.fromarray(vis).resize((1024, 1024), Image.LANCZOS).save(os.path.join(ROOT, 'shots', 'models', mid + '-tint.png'))
    # средние цвета частей в исходной текстуре — «родная» раскраска
    native = {}
    for part in ('top', 'bottom', 'skin', 'hair'):
        q = masks[part] & hit
        if q.any():
            ref = np.percentile(vv[q], 88); sel = q & (vv > ref * 0.9)
            native[part] = '%02x%02x%02x' % tuple(int(round(float(v))) for v in rgb[sel].mean(0))
    # ---------- сетка ----------
    pmin, pmax = P.min(0), P.max(0)
    qp = np.round((P - pmin) / (pmax - pmin) * 65535).astype('<u2')
    quv = np.round(np.clip(np.stack([wrap1(g['UV'][:, 0]), 1.0 - wrap1(g['UV'][:, 1])], 1), 0, 1) * 65535).astype('<u2')
    qn = np.round(N * 127).astype(np.int8)
    idx = g['IDX']; nv, ni = len(P), idx.size
    assert nv <= 65535
    buf = bytearray(struct.pack('<4sIII6f', b'TXC1', nv, ni, 0, *pmin, *pmax))
    buf += qp.tobytes() + quv.tobytes() + qn.tobytes(); buf += b'\0' * (-len(buf) % 4) + idx.astype('<u2').tobytes()
    skin = J.astype(np.uint8).tobytes() + Wq.astype(np.uint8).tobytes()
    r4 = lambda a: [round(float(v), 5) for v in a]
    out = {'format': 'TXC1', 'bytes': len(buf), 'data': base64.b64encode(bytes(buf)).decode('ascii'),
           'skin': base64.b64encode(skin).decode('ascii'),
           'bones': [{'name': name[i], 'parent': bpar[i], 'p': r4(pos[i]), 'q': r4(quat[i])} for i in range(len(order))],
           'keys': {k: key[k] for k in KEYS}, 'canon': {k: r4(canon[k]) for k in KEYS}, 'hipY': round(hip_y, 5), 'head': head, 'back': back}
    json.dump(out, open(os.path.join(OUT, mid + '.mesh.json'), 'w'))
    size = os.path.getsize(os.path.join(OUT, mid + '.mesh.json'))
    print(f"  {mid}: {len(idx)} треугольников, {nv} вершин, костей {len(order)}, файл {size // 1024} КБ, текстуры {T}px {sizes[''] // 1024} КБ и {T // 2}px {sizes['.s'] // 1024} КБ")
    print(f"     повёрнут на {np.degrees(-ang):+.0f}°, рост в файле {y1 - y0:.3f}, таз на высоте {at['hips'][1]:.3f} (над стопой {hip_y:.3f}), голова до {head['y']:.3f}, радиус {head['r']:.3f}, глаза на {head['eye']:.3f}, лицо z {head['f']:.3f}, спина z {back:.3f}")
    print('     перекраска: ' + (', '.join(info) or 'нет') + '; родные цвета: ' + json.dumps(native))
    meta = {'id': mid, 'group': m['group'], 'kind': 'folk', 'tris': int(len(idx)), 'verts': int(nv), 'bones': len(order), 'tex': T, 'h': float(m.get('h', 1.75)), 'native': native}
    if not tinted: meta['mask'] = False
    if 'name' in m: meta['name'] = m['name']
    return meta


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]; mask = '--mask' in sys.argv
    spec = json.load(open(os.path.join(ROOT, 'art', 'models.json'), encoding='utf8'))
    mpath = os.path.join(OUT, 'manifest.json')
    man = json.load(open(mpath, encoding='utf8')) if os.path.exists(mpath) else {'models': {}}
    n = 0
    for m in spec['models']:
        if m.get('group') != 'person' or (args and m['id'] not in args): continue
        if not os.path.exists(os.path.join(RAW, m['id'] + '-rig1.glb')):
            print(f"  {m['id']}: нет модели со скелетом — пропуск"); continue
        gd = spec.get('groupDefaults', {}).get('person', {})  # правила перекраски: общие, поверх — свои у модели (по частям)
        man['models'][m['id']] = build({**gd, **m, 'tint': {**gd.get('tint', {}), **m.get('tint', {})}}, spec, mask); n += 1
    # остальные модели манифеста (машины, здания, люди из «Такси») остаются на своих местах; новые — в конце
    json.dump(man, open(mpath, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    print(f'манифест: {os.path.relpath(mpath, ROOT)} — {len(man["models"])} моделей, людей собрано: {n}')


if __name__ == '__main__':
    main()
