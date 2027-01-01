#!/usr/bin/env python3
"""Relief des Petites Antilles hors relief précis de l'IGN : Copernicus DEM GLO-30 (30 m, sans les faux ravins du relief libre).
Au large, les fonds du relief libre restent. Écrit data/antilles/relief/<z>-<x>-<y>.png (format Terrarium, niveaux 10 à 13).
Usage : python3 tools/antilles/relief.py [île ...]"""
import io, math, os, sys, urllib.request, concurrent.futures as cf
import numpy as np, rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import Affine
from rasterio.vrt import WarpedVRT
from scipy.ndimage import gaussian_filter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from iles import B, IGN; B = {**B, **IGN}  # en Guadeloupe et en Martinique, le relief de l'IGN se pose par-dessus : il ne dit rien de la mer, où le relief libre laisse de fausses buttes
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR')
S = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'antilles', 'relief'); os.makedirs(S, exist_ok=True)
W = 2 * math.pi * 6378137; X = lambda lo: lo / 360 + .5; Y = lambda la: .5 - math.log(math.tan(math.pi / 4 + math.radians(la) / 2)) / (2 * math.pi)
def libre(z, x, y):
    for _ in range(4):
        try: a = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', timeout=30).read())).convert('RGB')).astype(np.float32); return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        except Exception as e: err = e
    raise err
def copernicus(z, x, y):
    px = W / 2 ** z / 256; x0 = x * W / 2 ** z - W / 2; y0 = W / 2 - y * W / 2 ** z; M = np.zeros((256, 256), np.float32); G = lambda m: math.degrees(m / 6378137); L = lambda m: math.degrees(2 * math.atan(math.exp(m / 6378137)) - math.pi / 2)
    for la in range(math.floor(L(y0 - 256 * px)), math.floor(L(y0)) + 1):
        for lo in range(math.floor(G(x0)), math.floor(G(x0 + 256 * px)) + 1):
            n = f'Copernicus_DSM_COG_10_N{la:02d}_00_W{-lo:03d}_00_DEM'
            try:
                with rasterio.open(f'/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif') as d, WarpedVRT(d, crs='EPSG:3857', transform=Affine(px, 0, x0, 0, -px, y0), width=256, height=256, resampling=Resampling.cubic if z > 11 else Resampling.average) as v: M = np.where(M != 0, M, v.read(1))
            except rasterio.errors.RasterioIOError: pass
    return M
def fait(t):
    c = copernicus(*t); terre = c > .35
    if terre.sum() < 6: return None
    l = libre(*t); d = np.where(terre, np.maximum(c, .8), np.minimum(l, -1.6)); q = np.round((d + 32768) * 4) / 4; o = np.stack([q // 256, q % 256 // 1, q % 1 * 256], -1).astype(np.uint8)
    Image.fromarray(o).save(f'{S}/{t[0]}-{t[1]}-{t[2]}.png', optimize=True); return t
T = set()
for k in sys.argv[1:] or B:
    b = B[k]
    for z in range(10, 14):
        n = 2 ** z; T |= {(z, x, y) for x in range(int(X(b[0]) * n), int(X(b[2]) * n) + 1) for y in range(int(Y(b[3]) * n), int(Y(b[1]) * n) + 1)}
with cf.ThreadPoolExecutor(8) as ex: R = [t for t in ex.map(fait, sorted(T)) if t]
print(len(T), 'tuiles,', len(R), 'avec de la terre,', sum(os.path.getsize(f'{S}/{f}') for f in os.listdir(S)) // 1024, 'Ko')
