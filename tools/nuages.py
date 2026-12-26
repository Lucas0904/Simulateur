#!/usr/bin/env python3
"""Bouffées de nuage en volume, éclairées de cinq côtés, pour js/sky.js. Écrit assets/ciel/nuages.webp (gris) :
six planches l'une sous l'autre, chacune de 4 x 2 bouffées : opacité, lumière de droite, de gauche, du dessus, de face, de derrière.
Usage : python3 tools/nuages.py [côté d'une bouffée en pixels]"""
import os, sys
import numpy as np
from PIL import Image
S = int(sys.argv[1]) if len(sys.argv) > 1 else 384; Z = S // 2; rng = np.random.default_rng(7)
fy, fx, fz = np.meshgrid(np.fft.fftfreq(S) * S, np.fft.fftfreq(S) * S, np.fft.rfftfreq(Z) * S, indexing='ij'); K = np.sqrt(fx * fx + fy * fy + fz * fz).astype(np.float32); del fx, fy, fz
def bande(k): # bruit lisse autour de k ondulations par côté, d'écart type 1
    w = np.fft.rfftn(rng.standard_normal((S, S, Z), dtype=np.float32)); n = np.fft.irfftn(w * np.exp(-((K - k) / (k * .45)) ** 2), s=(S, S, Z), axes=(0, 1, 2)).astype(np.float32); return n / n.std()
ax = np.linspace(-.8, .8, S, dtype=np.float32); X, Y = ax[None, :, None], -ax[:, None, None]; W = np.linspace(-.5, .5, Z, dtype=np.float32)[None, None, :] * 1.25
planches = [np.zeros((S * 2, S * 4), np.uint8) for _ in range(6)]
for p in range(8):
    F = np.full((S, S, Z), -9, np.float32) # lobes : gros en bas, plus petits sur le pourtour et le dessus
    for i in range(15):
        a = rng.uniform(0, 2 * np.pi); d = np.sqrt(rng.random()) * (.30 if i < 5 else .56); r = rng.uniform(.27, .38) if i < 5 else rng.uniform(.13, .24); cx, cy, cz = np.cos(a) * d, np.sin(a) * d * .72 - .04, rng.uniform(-.2, .2)
        F = np.maximum(F, (r - np.sqrt((X - cx) ** 2 + (Y - cy) ** 2 + (W - cz) ** 2)) / .22)
    bosses = sum(w * (np.abs(bande(k * .8)) - .8) for k, w in ((5, .20), (10, .17), (21, .12), (42, .075))) # plis creusés, comme un chou-fleur
    fil = sum(w * bande(k) for k, w in ((7, .10), (16, .07), (36, .05), (80, .03)))
    R = np.sqrt(X * X + (Y * 1.05) ** 2 + W * W * .7); D = F + bosses + fil - np.clip((R - .64) / .2, 0, 3); D = np.clip(D * 1.35, 0, 1); D *= D * (3 - 2 * D); D *= np.clip((.79 - R) / .09, 0, 1)
    pas = 1.6 / S; sig = 34. * pas; tr = lambda od: .62 * np.exp(-od * .55) + .38 * np.exp(-od * .11) # deux échelles : lumière directe, puis diffusée dans la masse
    vue = D * sig; T = np.exp(-(np.cumsum(vue[:, :, ::-1], 2)[:, :, ::-1] - vue)); poids = T * (1 - np.exp(-vue)); A = poids.sum(2) # l'œil est vers +z
    cum = lambda a, ax_, inv: np.flip(np.cumsum(np.flip(a, ax_), ax_), ax_) if inv else np.cumsum(a, ax_)
    L = [cum(vue, 1, True), cum(vue, 1, False), cum(vue, 0, False), cum(vue, 2, True), cum(vue, 2, False)] # droite, gauche, dessus, face, derrière
    y, x = divmod(p, 4); sl = (slice(y * S, y * S + S), slice(x * S, x * S + S)); planches[0][sl] = np.clip(A * 255, 0, 255)
    for j, od in enumerate(L):
        v = (poids * tr(od)).sum(2) / np.maximum(A, 1e-3); v = np.where(A < .02, .75, v); planches[j + 1][sl] = np.clip(v * 255, 0, 255)
    print(p, 'opacité', round(float(A.mean()), 2), flush=True)
os.makedirs('assets/ciel', exist_ok=True); im = Image.fromarray(np.vstack(planches)); im.save('assets/ciel/nuages.webp', quality=82, method=5); im.save('/tmp/t/nuages.png'); print(im.size, os.path.getsize('assets/ciel/nuages.webp'))
