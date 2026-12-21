"""Turns each character crop (PNG) into an icon (SVG) and a 3D model (GLB).

Run with:
uv run --no-project --with pillow --with numpy --with scipy --with potracer --with matplotlib python tools/model.py

Reads library/crops and writes library/icons, library/models and library/characters.json.
The body is inflated with the Poisson equation: a circle becomes an exact sphere, a pill becomes a capsule,
and the front view is always the outline of the SVG itself."""
import json, struct, sys
from pathlib import Path
import numpy as np, potrace
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
from scipy.spatial import Delaunay
from scipy.interpolate import LinearNDInterpolator
from matplotlib.path import Path as MP

ROOT = Path(__file__).resolve().parent.parent
K, A, B = 6, 160, 16  # tracing upscale, slices, rings (the last two must match src/shared/agents/geometry.js)

def trace(png):
    im = Image.open(png).convert('RGBA'); w, h = im.size
    al = im.getchannel('A').resize((w * K, h * K), Image.LANCZOS)
    rgb = np.asarray(im).reshape(-1, 4); col = np.median(rgb[rgb[:, 3] == 255][:, :3], axis=0).astype(int)
    curves = potrace.Bitmap(np.asarray(al) < 128).trace(turdsize=200, alphamax=1.2, opticurve=True, opttolerance=0.6)
    shapes = []
    for c in curves:
        d, pts = [], []
        p = np.array([c.start_point.x, c.start_point.y]) / K
        d.append('M%.2f %.2f' % tuple(p))
        for s in c.segments:
            q = np.array([s.end_point.x, s.end_point.y]) / K
            if s.is_corner:
                m = np.array([s.c.x, s.c.y]) / K
                for a, b in ((p, m), (m, q)): pts += [a + (b - a) * t for t in np.linspace(0, 1, 12, endpoint=False)]
                d.append('L%.2f %.2fL%.2f %.2f' % (*m, *q))
            else:
                a, b = np.array([s.c1.x, s.c1.y]) / K, np.array([s.c2.x, s.c2.y]) / K
                t = np.linspace(0, 1, 40, endpoint=False)[:, None]
                pts += list((1 - t) ** 3 * p + 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3 * q)
                d.append('C%.2f %.2f %.2f %.2f %.2f %.2f' % (*a, *b, *q))
            p = q
        pts = np.array(pts); x, y = pts.T
        area = abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2
        shapes.append((area, ''.join(d) + 'Z', pts))
    shapes.sort(key=lambda s: -s[0])
    return w, h, col, shapes[0], shapes[1:3]

def centroid(p):
    x, y = p.T; x2, y2 = np.roll(x, -1), np.roll(y, -1); c = x * y2 - x2 * y; a = c.sum() / 2
    return np.array([((x + x2) * c).sum(), ((y + y2) * c).sum()]) / (6 * a)

def outline(p, c):  # outline in equal slices, as seen from the centre
    q = p - c; t = np.unwrap(np.arctan2(q[:, 1], q[:, 0]))
    if t[-1] < t[0]: q, t = q[::-1], t[::-1]
    assert (np.diff(t) > -1e-3).all(), 'outline is not fully visible from its centre'
    t = np.maximum.accumulate(t) + np.arange(len(t)) * 1e-9; r = np.hypot(*q.T)
    a = np.linspace(t[0], t[0] + 2 * np.pi, A, endpoint=False)
    r = np.interp(a, np.r_[t, t[0] + 2 * np.pi], np.r_[r, r[0]])
    return c + np.c_[np.cos(a), np.sin(a)] * r[:, None]

def body(p):
    c = centroid(p); o = outline(p, c)
    s = np.sin(np.linspace(0, np.pi / 2, B + 1))[1:]  # rings closer together near the edge
    v = np.vstack([c[None], *[c + (o - c) * k for k in s]])
    tri = [(0, 1 + i, 1 + (i + 1) % A) for i in range(A)]
    for j in range(B - 1):
        for i in range(A):
            a, b = 1 + j * A + i, 1 + j * A + (i + 1) % A
            tri += [(a, a + A, b), (b, a + A, b + A)]
    tri = np.array(tri); P = v[tri]; e1, e2 = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]
    ar = (e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
    if ar.mean() < 0: tri = tri[:, [0, 2, 1]]; P = v[tri]; ar = -ar
    G = np.stack([np.c_[P[:, (k + 1) % 3, 1] - P[:, (k + 2) % 3, 1], P[:, (k + 2) % 3, 0] - P[:, (k + 1) % 3, 0]] / (2 * ar[:, None]) for k in range(3)], 1)
    Ke = np.einsum('nid,njd,n->nij', G, G, ar); n = len(v)
    Km = coo_matrix((Ke.ravel(), (np.repeat(tri, 3, 1).ravel(), np.tile(tri, 3).ravel())), (n, n)).tocsr()
    f = np.bincount(tri.ravel(), np.repeat(4 * ar / 3, 3), n)
    free = n - A; u = np.zeros(n); u[:free] = spsolve(Km[:free, :free].tocsc(), f[:free]); u = np.maximum(u, 0)
    z = np.sqrt(u); g = v[:free]; inr = np.min(np.linalg.norm(g[:, None] - o[None], axis=2), 1).max()
    k = inr / z.max()
    return v, tri, z * k, LinearNDInterpolator(v, u * k * k, fill_value=0)

def eye(p, U):
    lo, hi = p.min(0), p.max(0); step = max(hi - lo) / 14
    gx, gy = np.meshgrid(np.arange(lo[0], hi[0], step), np.arange(lo[1], hi[1], step)); g = np.c_[gx.ravel(), gy.ravel()]
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[p, p[:1]], axis=0), axis=1))]
    ts = np.linspace(0, L[-1], 72, endpoint=False); q = np.r_[p, p[:1]]
    o = np.c_[np.interp(ts, L, q[:, 0]), np.interp(ts, L, q[:, 1])]; path = MP(o)
    g = g[path.contains_points(g)]; g = g[np.min(np.linalg.norm(g[:, None] - o[None], axis=2), 1) > step * .5] if len(g) else g
    v = np.vstack([o, g]); t = Delaunay(v).simplices; t = t[path.contains_points(v[t].mean(1))]
    P = v[t]; s = np.cross(np.c_[P[:, 1] - P[:, 0], np.zeros(len(P))], np.c_[P[:, 2] - P[:, 0], np.zeros(len(P))])[:, 2] < 0
    t[s] = t[s][:, [0, 2, 1]]
    S = lambda x: np.sqrt(np.maximum(U(x), 0)); h = .8
    n = np.c_[S(v - [h, 0]) - S(v + [h, 0]), S(v - [0, h]) - S(v + [0, h]), np.full(len(v), 2 * h)]
    return np.c_[v, S(v)], t, n / np.linalg.norm(n, axis=1)[:, None]

def quat(m):
    w = np.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
    x = np.copysign(np.sqrt(max(0, 1 + m[0, 0] - m[1, 1] - m[2, 2])) / 2, m[2, 1] - m[1, 2])
    y = np.copysign(np.sqrt(max(0, 1 - m[0, 0] + m[1, 1] - m[2, 2])) / 2, m[0, 2] - m[2, 0])
    z = np.copysign(np.sqrt(max(0, 1 - m[0, 0] - m[1, 1] + m[2, 2])) / 2, m[1, 0] - m[0, 1])
    return [float(t) for t in (x, y, z, w)]

def glb(out, name, col, parts, extras):
    lin = [((c / 255 + .055) / 1.055) ** 2.4 if c > 10 else c / 255 / 12.92 for c in col]
    mat = lambda n, c: dict(name=n, pbrMetallicRoughness=dict(baseColorFactor=[*c, 1], metallicFactor=0, roughnessFactor=1), extensions=dict(KHR_materials_unlit={}))
    J = dict(asset=dict(version='2.0', generator='model.py'), extensionsUsed=['KHR_materials_unlit'], scene=0, scenes=[dict(nodes=[0])],
             nodes=[dict(name=name, children=list(range(1, len(parts) + 1)), extras=extras)], meshes=[], accessors=[], bufferViews=[], materials=[mat('body', lin), mat('eye', [1, 1, 1])], buffers=[])
    blob = b''
    for i, (n, v, t, pos, q) in enumerate(parts):
        v = v.astype('<f4'); t = t.astype('<u2')
        for arr, tgt, typ, ct in ((v, 34962, 'VEC3', 5126), (t.ravel(), 34963, 'SCALAR', 5123)):
            J['bufferViews'].append(dict(buffer=0, byteOffset=len(blob), byteLength=arr.nbytes, target=tgt))
            ac = dict(bufferView=len(J['bufferViews']) - 1, componentType=ct, count=len(arr), type=typ)
            if typ == 'VEC3': ac.update(min=v.min(0).tolist(), max=v.max(0).tolist())
            J['accessors'].append(ac); blob += arr.tobytes(); blob += b'\0' * (-len(blob) % 4)
        J['meshes'].append(dict(name=n, primitives=[dict(attributes=dict(POSITION=2 * i), indices=2 * i + 1, material=int(i > 0))]))
        J['nodes'].append(dict(name=n, mesh=i, translation=[float(x) for x in pos], rotation=q))
    J['buffers'] = [dict(byteLength=len(blob))]
    js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    out.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + blob)

meta = {}
for png in sorted((ROOT / 'library/crops').glob('img*.png')):
    if 'cropped' in png.stem: continue
    w, h, col, main, holes = trace(png)
    hex_color = '#%02x%02x%02x' % tuple(col)
    (ROOT / f'library/icons/{png.stem}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><path fill="{hex_color}" fill-rule="evenodd" d="{main[1]}{"".join(e[1] for e in holes)}"/></svg>\n')
    v, t, z, U = body(main[2])
    lo, hi = main[2].min(0), main[2].max(0); mid, s = (lo + hi) / 2, 2 / max(hi - lo)
    to = lambda p: np.c_[(p[:, 0] - mid[0]) * s, -(p[:, 1] - mid[1]) * s, p[:, 2] * s]
    f = to(np.c_[v, z]); n = len(v); rim = n - A
    back = f[:rim] * [1, 1, -1]; idx = np.where(np.arange(n) < rim, np.arange(n) + n, np.arange(n))
    T = t[:, [0, 2, 1]]  # flipping y flips the winding
    parts = [('body', np.vstack([f, back]), np.vstack([T, idx[T[:, [0, 2, 1]]]]), [0, 0, 0], [0, 0, 0, 1])]
    eyes = []
    for i, e in enumerate(sorted(holes, key=lambda e: e[2][:, 0].mean())):
        ev, et, en = eye(e[2], U); ev = to(ev); en = en * [1, -1, 1]
        ev = ev + en * .003; et = et[:, [0, 2, 1]]
        c = ev[:72].mean(0); nz = en.mean(0); nz /= np.linalg.norm(nz)
        d = ev[:72] - c; _, sv, ax = np.linalg.svd(d, full_matrices=False); long = ax[0] if sv[0] > sv[1] * 1.4 else np.array([0., 1, 0]); long -= nz * (long @ nz); long /= np.linalg.norm(long)
        if long[1] < 0: long = -long
        R = np.c_[np.cross(long, nz), long, nz]
        parts.append((f'eye{i + 1}', (ev - c) @ R, et, c, quat(R))); eyes.append((c, nz, long))
    nz = eyes[0][1] + eyes[1][1]; nz /= np.linalg.norm(nz)
    rx = eyes[1][0] - eyes[0][0]; up = eyes[0][2] + eyes[1][2]
    radius = np.hypot(*(main[2] - mid).T); round_ = radius.std() / radius.mean() < .006
    m = dict(color=hex_color, halfWidth=float((hi - lo)[0] * s / 2), halfHeight=float((hi - lo)[1] * s / 2), round=bool(round_), front=[float(x) for x in nz], up=[float(x) for x in up / np.linalg.norm(up)], eyes=len(holes), width=w, height=h, cx=float(mid[0]), cy=float(mid[1]), scale=float(s))
    meta[png.stem] = m
    glb(ROOT / f'library/models/{png.stem}.glb', png.stem, col, parts, m)
    print(png.stem, hex_color, 'eyes', len(holes), 'round' if round_ else '', f'{(ROOT / f"library/models/{png.stem}.glb").stat().st_size // 1024}KB')
(ROOT / 'library/characters.json').write_text(json.dumps(meta, indent=2))
