"""Surface lisse des parkings et des voies de circulation, ajoutée à data/aero/<OACI>.json (champ z).

Le relief mondial garde la trace des bâtiments et des avions garés : sur un parking, il fait des bosses.
On garde le niveau bas du voisinage, puis on lisse. Usage : python3 tools/aires.py [OACI ...]
z = [x0, z0, pas, nx, ny, base, [altitudes en dm au-dessus de la base], "poids 0 à 9"], mètres locaux (x est, z sud).
"""
import sys, json, math, io, os, urllib.request, concurrent.futures as cf
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'antilles')); import local # relief des Antilles
from PIL import Image
from scipy.ndimage import percentile_filter, gaussian_filter, distance_transform_edt
R = 6378137; W = 2 * math.pi * R; Z = 14; PAS = 50; ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AP = {a[0]: a for a in json.load(open(ICI + '/data/airports.json')) if isinstance(a, list)} if isinstance(json.load(open(ICI + '/data/airports.json')), list) else None
def tuile(k):
    b = local.relief(13, k[0] >> 1, k[1] >> 1)
    if b: a = np.asarray(Image.open(io.BytesIO(b)).convert('RGB')).astype(np.int32); i, j = (k[0] & 1) * 128, (k[1] & 1) * 128; return k, a[j:j + 128, i:i + 128].repeat(2, 0).repeat(2, 1)
    for i in range(4):
        try: return k, np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png', timeout=30).read())).convert('RGB')).astype(np.int32)
        except Exception as e: err = e
    raise err
def fait(oaci):
    f = f'{ICI}/data/aero/{oaci}.json'; d = json.load(open(f)); a = AP[oaci]; la, lo = a[5], a[6]; mx = lo / 360 * W; my = R * math.log(math.tan(math.pi / 4 + math.radians(la) / 2)); s = 1 / math.cosh(my / R)
    n = np.array(d['n'], float).reshape(-1, 2) / 10; P = [n] if len(n) else []
    e = np.array(d['e'], int).reshape(-1, 3)
    for i, j, _ in e:
        l = np.hypot(*(n[i] - n[j]))
        if l > 30: u = np.linspace(0, 1, int(l / 25) + 1)[:, None]; P.append(n[i] * (1 - u) + n[j] * u)
    if d['s']: P.append(np.array([[q[0] / 10, q[1] / 10] for q in d['s']]))
    if not P: return oaci, 0
    P = np.concatenate(P); M = 450; x0 = math.floor((P[:, 0].min() - M) / PAS) * PAS; z0 = math.floor((P[:, 1].min() - M) / PAS) * PAS; nx = int((P[:, 0].max() + M - x0) / PAS) + 1; ny = int((P[:, 1].max() + M - z0) / PAS) + 1
    X, Y = np.meshgrid(x0 + np.arange(nx) * PAS, z0 + np.arange(ny) * PAS); px = ((mx + X / s) / W + .5) * 2 ** Z * 256; py = (.5 - (my - Y / s) / W) * 2 ** Z * 256
    T = {(int(i), int(j)) for i in range(int(px.min() // 256), int((px.max() + 1) // 256) + 1) for j in range(int(py.min() // 256), int((py.max() + 1) // 256) + 1)}; H = dict(cf.ThreadPoolExecutor(12).map(tuile, T))
    ix, iy = px.astype(int), py.astype(int); h = np.zeros(X.shape)
    for k, t in H.items():
        m = (ix // 256 == k[0]) & (iy // 256 == k[1]); q = t[iy[m] % 256, ix[m] % 256]; h[m] = q[:, 0] * 256 + q[:, 1] + q[:, 2] / 256 - 32768
    b = gaussian_filter(percentile_filter(h, 35, size=9, mode='nearest'), 2.2, mode='nearest'); m = np.ones(X.shape, bool); m[np.clip(((P[:, 1] - z0) / PAS).round().astype(int), 0, ny - 1), np.clip(((P[:, 0] - x0) / PAS).round().astype(int), 0, nx - 1)] = False
    dist = distance_transform_edt(m) * PAS; w = np.clip((330 - dist) / 200, 0, 1); w = np.round(w * 9).astype(int); base = int(b.min()); v = np.round((b - base) * 10).astype(int); v[w == 0] = 0
    d['z'] = [x0, z0, PAS, nx, ny, base, v.ravel().tolist(), ''.join(map(str, w.ravel()))]; json.dump(d, open(f, 'w'), separators=(',', ':'), ensure_ascii=False); return oaci, os.path.getsize(f) // 1024, 'écart max', round(float(np.abs(h - b)[w == 9].max()), 1)
L = sys.argv[1:] or [f[:4] for f in sorted(os.listdir(ICI + '/data/aero')) if len(f) == 9 and json.load(open(f'{ICI}/data/aero/{f}')).get('c')]
for r in cf.ThreadPoolExecutor(5).map(fait, L): print(*r, flush=True)
