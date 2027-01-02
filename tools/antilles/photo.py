#!/usr/bin/env python3
"""Photos des îles des Antilles que l'IGN ne couvre pas : mosaïques Sentinel-2 à 10 m (tools/antilles/mosaique.py), mises aux couleurs
de la photo aérienne de l'IGN (courbes relevées sur la Martinique), puis découpées en tuiles de niveaux 14 et 13.
photo.py DOSSIER_DES_MOSAIQUES ILE…   puis index.py"""
import sys, os, json, math, io, urllib.request, concurrent.futures as cf
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, zoom, binary_dilation, binary_opening
from iles import B
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'antilles'); os.makedirs(D + '/photo', exist_ok=True)
C = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'courbe.json')))
X = lambda lo: lo / 360 + .5
Y = lambda la: .5 - math.log(math.tan(math.pi / 4 + math.radians(la) / 2)) / (2 * math.pi)
U = 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX=%d&TILEROW=%d&TILECOL=%d'
def ign(z, x, y):
    for _ in range(4):
        try: return np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(U % (z, y, x), timeout=30).read())).convert('RGB'))
        except urllib.error.HTTPError as e:
            if e.code in (400, 404): return None
        except Exception: pass
    raise SystemExit(f'IGN injoignable {z}/{x}/{y}')
blanche = lambda a: a is None or (a.min(2) > 248).mean() > .995
def lit_relief(z, x, y):
    f = f'{D}/relief/{z}-{x}-{y}.png'
    if not os.path.exists(f): return np.full((256, 256), -5, np.float32)
    p = np.asarray(Image.open(f).convert('RGB')).astype(np.float32); return p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768
def nuages(S, R): # nuages restés sur les crêtes : blancs, au-dessus de 250 m ; remplacés par la forêt voisine, bords fondus
    m = binary_opening((S[2] > 620) & (S[2] > S[0] * .72) & (S[1] > 900) & (R > 250), iterations=2); m |= (S[1] < 30) & (R > 250); m = binary_dilation(m, iterations=9); q = 0
    if not m.any(): return S, 0
    F = S.astype(np.float32).copy(); reste = m.copy(); M = gaussian_filter(m.astype(np.float32), 2.5)
    for d in (60, 110, 170, 240, 330, 450, 600):
        for a, b in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1)):
            sh = (a * d, b * d); o = reste & ~np.roll(m, sh, (0, 1)) & (np.roll(R, sh, (0, 1)) > 200)
            if o.any(): F[:, o] = np.stack([np.roll(S[c], sh, (0, 1))[o] for c in range(3)]); reste &= ~o
        if not reste.any(): break
    k = np.maximum(M, m * .999); return S * (1 - k) + F * k, int(m.sum())
def ile(src, k):
    b = B[k]; n = 2 ** 14; x0, x1 = int(X(b[0]) * n), int(X(b[2]) * n) + 1; y0, y1 = int(Y(b[3]) * n), int(Y(b[1]) * n) + 1
    S = np.load(f'{src}/{k}.npy'); H, W = S.shape[1:]; assert (H, W) == ((y1 - y0) * 256, (x1 - x0) * 256)
    # terre d'après le relief préparé (niveau 13 : un point pour deux)
    a0, b0 = x0 // 2, y0 // 2; R = np.concatenate([np.concatenate([lit_relief(13, x, y) for x in range(a0, (x1 - 1) // 2 + 1)], 1) for y in range(b0, (y1 - 1) // 2 + 1)], 0)
    T = (R > .3).repeat(2, 0).repeat(2, 1)[(y0 - 2 * b0) * 256:, (x0 - 2 * a0) * 256:][:H, :W]
    # Montserrat : les cendres claires du volcan seraient prises pour des nuages
    Z = R.repeat(2, 0).repeat(2, 1)[(y0 - 2 * b0) * 256:, (x0 - 2 * a0) * 256:][:H, :W]; S, nb = (S, 0) if k == 'MNI' else nuages(S, Z); print(k, 'nuages retirés :', nb, 'points')
    px = 40075016.7 / n / 256 * math.cos(math.radians((b[1] + b[3]) / 2)); d = distance_transform_edt(~T) * px
    O = np.stack([np.interp(S[c], np.r_[0, C[c][0], C[c][0][-1] * 1.8], np.r_[max(0, C[c][1][0] - 8), C[c][1], 250]) for c in range(3)], 2).astype(np.float32)
    # eau : lissée (vagues et reflets de la mosaïque), puis blanche au large, où le simulateur dessine sa propre mer ; le blanc pur veut dire « pas de photo »
    L = np.stack([gaussian_filter(O[..., c], 2.5) for c in range(3)], 2); w = np.clip(d / 60, 0, 1)[..., None]; O = O * (1 - w) + L * w
    d[(S <= 0).all(0) & ~T] = 1e4  # aucun passage : pas de photo
    # la mosaïque tire vers le violet sur les sols nus : le vert est remonté au moins à la moyenne du rouge et du bleu
    e = np.maximum(0, (O[..., 0] + O[..., 2]) / 2 * 1.01 - O[..., 1]) * (1 - w[..., 0]); O[..., 1] += e * .62; O[..., 0] -= e * .38; O[..., 2] -= e * .38
    l = O.mean(2, keepdims=True); O = l + (O - l) * .9
    # au large, la photo s'assombrit jusqu'à la teinte du fond, puis s'arrête net
    f = np.clip((d - 130) / 200, 0, 1)[..., None]; O = O * (1 - f) + np.array([24, 58, 84], np.float32) * f; O = np.minimum(O, 238); O[d > 330] = 255
    O = O.clip(0, 255).astype(np.uint8); fond, blanc, n14 = [], [], 0; ecrit = {}
    P = [(x, y) for y in range(y0, y1) for x in range(x0, x1) if (d[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] < 330).any()]
    with cf.ThreadPoolExecutor(12) as ex:
        I = dict(zip(P, ex.map(lambda p: ign(14, *p), P)))
        for p in P: ecrit[(14, *p)] = O[(p[1] - y0) * 256:(p[1] - y0 + 1) * 256, (p[0] - x0) * 256:(p[0] - x0 + 1) * 256]
        for p in P:
            if not blanche(I[p]): fond.append((14, *p))
        Q = [(z, x * 2 + i, y * 2 + j) for z, x, y in fond for i in (0, 1) for j in (0, 1) for z in (15,)]; blanc = [q[1:] for q, a in zip(Q, ex.map(lambda q: ign(*q), Q)) if blanche(a)]
        for x, y in sorted({(x // 2, y // 2) for x, y in P}):
            c = np.full((512, 512, 3), 255, np.uint8)
            for i in (0, 1):
                for j in (0, 1):
                    t = ecrit.get((14, x * 2 + i, y * 2 + j))
                    if t is not None: c[j * 256:j * 256 + 256, i * 256:i * 256 + 256] = t
            ecrit[(13, x, y)] = np.asarray(Image.fromarray(c).resize((256, 256), Image.BOX))
            if not blanche(ign(13, x, y)): fond.append((13, x, y))
    for (z, x, y), t in ecrit.items(): # tuile partagée par deux îles : l'autre reste
        F = f'{D}/photo/{z}-{x}-{y}.webp'
        if os.path.exists(F): v = np.asarray(Image.open(F).convert('RGB')); t = np.where(t.min(2, keepdims=True) > 250, v, t)
        Image.fromarray(t).save(F, quality=82, method=6)
    for nom, L in (('fond', fond), ('blanc', blanc)):
        F = f'{D}/{nom}.json'; o = {tuple(t) for t in json.load(open(F))} if os.path.exists(F) else set(); json.dump(sorted(o | {tuple(t) for t in L}), open(F, 'w'), separators=(',', ':'))
    print(k, len(ecrit), 'tuiles,', len(fond), 'en partie couvertes par l\'IGN,', len(blanc), 'morceaux blancs', flush=True)
if __name__ == '__main__':
    for k in sys.argv[2:]: ile(sys.argv[1], k)
