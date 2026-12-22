#!/usr/bin/env python3
"""Нормали кузовов (этап 22). Борта машин Tripo слегка бугристые: глазом сетку не видно, но лак отражает небо и дома и бугры
превращаются в «мятую фольгу». Здесь правятся только нормали (сетка та же): у каждой вершины нормаль усредняется по соседям на
расстоянии до R метров, если они смотрят почти туда же (рёбра, арки и щели остаются острыми).

    python3 tools/smoothn.py [id …]     машины и катера: assets/models/*.mesh.json; повторный запуск ничего не меняет (метка smooth)
"""
import base64, glob, json, os, struct, sys
import numpy as np
from scipy.spatial import cKDTree
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R, COS, STEPS = 0.085, np.cos(np.radians(34)), 4
def main():
    ids = sys.argv[1:] or sorted(os.path.basename(f)[:-10] for p in ('taxi-*', 'traffic-*', 'pr-*', 'bt-jetski', 'bt-speed', 'bt-police') for f in glob.glob(os.path.join(ROOT, 'assets', 'models', p + '.mesh.json')))
    for i in ids:
        f = os.path.join(ROOT, 'assets', 'models', i + '.mesh.json'); j = json.load(open(f))
        if j.get('smooth'): print(i, 'уже'); continue
        b = bytearray(base64.b64decode(j['data'])); nv, ni, fl = struct.unpack_from('<III', b, 4); mn = np.array(struct.unpack_from('<3f', b, 16)); mx = np.array(struct.unpack_from('<3f', b, 28))
        P = mn + np.frombuffer(b, '<u2', nv * 3, 40).reshape(-1, 3) * (mx - mn) / 65535; on = 40 + nv * 10
        N = np.frombuffer(b, np.int8, nv * 3, on).reshape(-1, 3).astype(np.float64); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); N0 = N.copy()
        k = on + nv * 3; k += -k % 4; idx = np.frombuffer(b, '<u4' if fl & 1 else '<u2', ni, k).reshape(-1, 3).astype(np.int64)
        a = np.zeros(nv); fa = np.linalg.norm(np.cross(P[idx[:, 1]] - P[idx[:, 0]], P[idx[:, 2]] - P[idx[:, 0]]), axis=1) / 2
        for c in range(3): np.add.at(a, idx[:, c], fa)
        pr = cKDTree(P).query_pairs(R, output_type='ndarray'); A, B = pr[:, 0], pr[:, 1]; w = np.exp(-((P[A] - P[B]) ** 2).sum(1) / (0.5 * R * R))
        for _ in range(STEPS):
            ok = (N[A] * N[B]).sum(1) > COS; S = N * (a[:, None] + 1e-7)
            for c in range(3):
                S[:, c] += np.bincount(A[ok], w[ok] * a[B[ok]] * N[B[ok], c], nv) + np.bincount(B[ok], w[ok] * a[A[ok]] * N[A[ok], c], nv)
            N = S / np.maximum(np.linalg.norm(S, axis=1, keepdims=True), 1e-12)
        b[on:on + nv * 3] = np.round(N * 127).astype(np.int8).tobytes(); j['data'] = base64.b64encode(bytes(b)).decode('ascii'); j['smooth'] = 1; json.dump(j, open(f, 'w'))
        print(f'{i}: вершин {nv}, пар {len(A)}, поворот нормали в среднем {np.degrees(np.arccos(np.clip((N * N0).sum(1), -1, 1))).mean():.1f}°')
main()
