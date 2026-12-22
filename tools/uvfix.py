#!/usr/bin/env python3
"""Правка развёртки у готовых моделей (этап 21): координата текстуры ровно 1,0 при сборке превращалась в 0,0 (остаток от деления),
и треугольник у края развёртки растягивался через всю текстуру — «полосатый осколок» на модели.

    python3 tools/uvfix.py [--dry]     все assets/models/*.mesh.json: вершина на краю развёртки (0 или 1), соседи которой
                                       по треугольникам лежат у другого края, переносится к ним
"""
import base64, glob, json, os, struct, sys
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def main():
    dry = '--dry' in sys.argv; total = 0
    for f in sorted(glob.glob(os.path.join(ROOT, 'assets', 'models', '*.mesh.json'))):
        j = json.load(open(f)); b = bytearray(base64.b64decode(j['data']))
        if b[:4] != b'TXC1': continue
        nv, ni, fl = struct.unpack_from('<III', b, 4); o = 40 + nv * 6
        uv = np.frombuffer(b, '<u2', nv * 2, o).reshape(-1, 2).astype(np.int64).copy()
        k = 40 + nv * 6 + nv * 4 + nv * 3; k += -k % 4
        idx = np.frombuffer(b, '<u4' if fl & 1 else '<u2', ni, k).reshape(-1, 3).astype(np.int64); n = 0
        for c in (0, 1):
            for lo in (True, False):
                edge = uv[:, c] == (0 if lo else 65535)
                if not edge.any(): continue
                s = np.zeros(nv); m = np.zeros(nv)
                for a in range(3):
                    for q in (1, 2):
                        i, w = idx[:, a], idx[:, (a + q) % 3]; good = ~edge[w]
                        np.add.at(s, i[good], uv[w[good], c]); np.add.at(m, i[good], 1)
                mean = np.divide(s, m, out=np.full(nv, -1.0), where=m > 0)
                bad = edge & (m > 0) & ((mean > 40000) if lo else (mean < 25000))
                uv[bad, c] = 65535 if lo else 0; n += int(bad.sum())
        if n:
            total += n; print(f'{os.path.basename(f)[:-10]}: вершин {n}')
            if not dry:
                b[o:o + nv * 4] = uv.astype('<u2').tobytes(); j['data'] = base64.b64encode(bytes(b)).decode('ascii')
                json.dump(j, open(f, 'w'))
    print('всего', total)
main()
