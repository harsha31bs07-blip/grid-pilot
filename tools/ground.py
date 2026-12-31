"""Makes the ground of the map: python tools/ground.py <folder with the NASA pieces> <raw folder with net.json and net220.json>

public/map/night.webp, night-small.webp   NASA Black Marble 2016, pieces of GIBS zoom 7 joined (x 87 to 99, y 49 to 62)
public/map/fed.bin                        which substation feeds which piece of that picture: runs of (number, length), 65535 = not India
public/map/routes.bin                     the real way of every line of public/india.json, from OpenStreetMap, simplified to about 150 m
"""
import heapq, json, struct, sys
from collections import defaultdict
import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

pieces, raw = sys.argv[1:3]
X, Y, Z, SMALL = range(87, 100), range(49, 63), 7, 4
OUT = 'public/map/'
load = lambda f: json.load(open(f, encoding='utf-8'))

im = Image.new('RGB', (len(X) * 256, len(Y) * 256))
for x in X:
    for y in Y:
        im.paste(Image.open(f'{pieces}/{x}-{y}.png').convert('RGB'), ((x - X[0]) * 256, (y - Y[0]) * 256))
im.save(OUT + 'night.webp', quality=82, method=6)
im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(OUT + 'night-small.webp', quality=84, method=6)

# ---- which substation feeds which piece: that of the nearest square kilometre with people
n = 2**Z * 256


def spot(lon, lat):
    s = np.sin(np.radians(lat))
    return (np.asarray(lon) + 180) / 360 * n - X[0] * 256, (0.5 - np.log((1 + s) / (1 - s)) / 4 / np.pi) * n - Y[0] * 256


land, grid = load(OUT + 'land.json'), load('public/india.json')
W, H = im.width // SMALL, im.height // SMALL
mask = Image.new('1', (W * 4, H * 4))
draw = ImageDraw.Draw(mask)
for r in land['india']:
    a, b = spot(*np.array(r, float).T)
    draw.polygon(list(zip(a, b)), fill=1)
inside = np.array(mask.convert('L').resize((W, H), Image.BOX)) > 110
cells = np.frombuffer(open(OUT + 'lights.bin', 'rb').read(), np.dtype([('at', '<u2', 2), ('how', 'u1', 2), ('fed', '<u2', 2)]))
lon, lat = 66 + cells['at'][:, 0] / 65535 * 32, 6 + cells['at'][:, 1] / 65535 * 32
fed = np.where(cells['how'][:, 1] > 127, cells['fed'][:, 1], cells['fed'][:, 0])
tree = cKDTree(np.c_[spot(lon, lat)])
gy, gx = np.mgrid[0:H, 0:W]
near = fed[tree.query(np.c_[(gx.ravel() + 0.5) * SMALL, (gy.ravel() + 0.5) * SMALL])[1]].reshape(H, W)
ids = np.where(inside, near, 65535).astype(np.uint16).ravel()
cut = np.r_[0, np.flatnonzero(np.diff(ids)) + 1, len(ids)]
runs = []
for a, b in zip(cut[:-1], cut[1:]):
    while b - a > 65535:
        runs += [ids[a], 65535]
        a += 65535
    runs += [ids[a], b - a]
open(OUT + 'fed.bin', 'wb').write(np.array([W, H, *runs], np.uint16).tobytes())

# ---- the ways of the lines
key = lambda x, y: (round(x, 4), round(y, 4))


def simple(p, tol=0.0014):
    """Douglas and Peucker, with a stack."""
    p = np.array(p, float)
    if len(p) < 3:
        return p
    keep, todo = {0, len(p) - 1}, [(0, len(p) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        d, q = p[b] - p[a], p[a + 1 : b] - p[a]
        far = np.hypot(*q.T) if not d.any() else np.hypot(*(q - np.clip((q @ d) / (d @ d), 0, 1)[:, None] * d).T)
        i = int(far.argmax())
        if far[i] > tol:
            keep.add(a + 1 + i)
            todo += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[sorted(keep)]


net, low = load(f'{raw}/net.json'), load(f'{raw}/net220.json')
high = defaultdict(list)
for l in net['lines']:
    a, b = (net['buses'][l[k]] for k in 'ab')
    high[frozenset((key(a['lon'], a['lat']), key(b['lon'], b['lat'])))].append(l['path'])
# the 220 kV level: the shortest way over the mapped lines between two substations
home = {}
for i, b in enumerate(low['buses']):
    if b['sub'] is not None:
        s = low['subs'][b['sub']]
        home.setdefault(s['id'], []).append(i)
by_place = {}
for b in net['buses']:
    if b['sub'] is not None:
        s = net['subs'][b['sub']]
        by_place.setdefault(key(b['lon'], b['lat']), s['id'])
way = defaultdict(list)
for i, l in enumerate(low['lines']):
    way[l['a']].append((l['b'], l['km'], i, False))
    way[l['b']].append((l['a'], l['km'], i, True))


def route(a, b, most):
    start, goal = home.get(by_place.get(key(*a)), []), set(home.get(by_place.get(key(*b)), []))
    best, came, todo = {s: 0 for s in start}, {}, [(0, s) for s in start]
    while todo:
        d, v = heapq.heappop(todo)
        if v in goal:
            path = []
            while v in came:
                v, i, back = came[v]
                p = low['lines'][i]['path']
                path = [*(p[::-1] if back else p), *path]
            return path
        if d > best[v] or d > most:
            continue
        for o, km, i, back in way[v]:
            if d + km < best.get(o, 1e9):
                best[o] = d + km
                came[o] = (v, i, back)
                heapq.heappush(todo, (d + km, o))
    return None


def packed(q, known):
    """One byte per short step. Zero marks an absolute coordinate (see NightMap.read)."""
    data = bytearray(struct.pack('<H', len(q) | (0 if known else 32768)))
    last = [0, 0]
    for i, value in enumerate(q.flat):
        step = int(value) - last[i % 2]
        if -128 < step < 128:
            data.append(128 + step)
        else:
            data += struct.pack('<BH', 0, value)
        last[i % 2] = int(value)
    return data


out, seen, points, straight = bytearray(), defaultdict(int), 0, 0
for l in grid['lines']:
    a, b = grid['buses'][l[0]], grid['buses'][l[1]]
    pa, pb = (a[2], a[3]), (b[2], b[3])
    pair = frozenset((key(*pa), key(*pb)))
    path, known = None, True
    if l[2] >= 400:
        path = high[pair][min(seen[pair], len(high[pair]) - 1)]
        seen[pair] += 1
    elif l[2] == 220:
        path = route(pa, pb, max(l[4] * 2.2, 40))
        known = bool(path)
    if not path:
        path = [pa, pb]
        straight += l[2] == 220
    if np.hypot(path[0][0] - pa[0], path[0][1] - pa[1]) > np.hypot(path[-1][0] - pa[0], path[-1][1] - pa[1]):
        path = path[::-1]
    path = [pa, *path, pb]  # from substation to substation, without a gap
    q = np.round((simple(path) - [66, 5]) * 2000).astype(np.uint16)
    q = q[np.r_[True, np.any(np.diff(q.astype(int), axis=0) != 0, axis=1)]]
    if len(q) < 2:
        q = np.array([q[0], q[0]], np.uint16)
    out += packed(q, known)
    points += len(q)
open(OUT + 'routes.bin', 'wb').write(out)
print(len(grid['lines']), 'lines,', points, 'points,', straight, '220 kV ties without a mapped way;', len(runs) // 2, 'runs')
