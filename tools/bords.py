"""Étend la couleur des îlots d'une planche de texture sur 8 pixels, pour que le fond ne déborde pas sur les arêtes.
Usage : bords.py <avion> <texture> [texture ...]"""
import sys, json, gzip, os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt
D = f'assets/{sys.argv[1]}/'; j = json.load(open(D + 'model.json')); b = gzip.open(D + 'model.bin.gz').read() if os.path.exists(D + 'model.bin.gz') else open(D + 'model.bin', 'rb').read()
for t in sys.argv[2:]:
    f = D + t + '.webp'; im = Image.open(f); W, H = im.size; m = Image.new('L', (W, H)); d = ImageDraw.Draw(m); n = 0
    for p in j['parts']:
        if p.get('tex') != t: continue
        uv = np.frombuffer(b, np.float32, p['n'] * 2, p['ou']).reshape(-1, 2); ix = np.frombuffer(b, np.uint32 if p['w'] == 4 else np.uint16, p['i'], p['oi']).reshape(-1, 3)
        for q in uv[ix]:
            q = q - np.floor(q.mean(0))
            if np.ptp(q[:, 0]) * np.ptp(q[:, 1]) > .3: continue  # face plaquée sur toute la planche
            d.polygon([(x * W - .5, (1 - y) * H - .5) for x, y in q], fill=255); n += 1
    a = np.array(im); k = np.array(m) > 0; e, (y, x) = distance_transform_edt(~k, return_indices=True); r = a[y, x]
    # couleur prise 2 pixels à l'intérieur de l'îlot : le bord lui-même est déjà mêlé au fond
    s, (y2, x2) = distance_transform_edt(~(distance_transform_edt(k) > 2.5), return_indices=True); near = (s < 12) & (e < 9) & (distance_transform_edt(k) <= 2.5)
    a[near] = a[y2, x2][near]; Image.fromarray(a).save(f, quality=88, method=6); print(t, W, H, n, 'triangles', round(k.mean(), 2), os.path.getsize(f))
