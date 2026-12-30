# Livrée du DHC-6 : bandes de la livrée antillaise fournie avec le modèle (F-OGIZ), noms, immatriculation et emblème remplacés par les nôtres.
# python3 tools/avions/dhc6_peinture.py F-OGIZ.png sortie.png
import sys, math, numpy as np
from PIL import Image, ImageDraw, ImageFont
im = Image.open(sys.argv[1]).convert('RGB'); a = np.asarray(im).astype(float).copy()
F = lambda s, b=1: ImageFont.truetype('/usr/share/fonts/truetype/' + ('dejavu/DejaVuSans-Bold.ttf' if b else 'dejavu/DejaVuSans.ttf'), s)
def efface(x0, y0, x1, y1): # raccord vertical entre les lignes juste au-dessus et juste au-dessous
    t = np.linspace(0, 1, y1 - y0)[:, None, None]; h = a[y0 - 3:y0].mean(0); b = a[y1:y1 + 3].mean(0); a[y0:y1, x0:x1] = (h * (1 - t[:, :, 0:1]) + b * t)[:, x0:x1]
for q in [(578, 472, 900, 502), (1335, 388, 1472, 424), (572, 720, 702, 746), (1142, 804, 1466, 834), (1886, 46, 1924, 74), (118, 378, 152, 406)]: efface(*q)
for x0, y0, x1, y1 in [(168, 1900, 362, 1960)]: efface(x0, y0, x1, y1)
im = Image.fromarray(a.clip(0, 255).astype('uint8')); K = 4
def texte(t, cx, cy, h, c, w=None, rot=0):
    f = F(h * K * 14 // 10); b = f.getbbox(t); L = Image.new('L', (b[2] - b[0] + 8, b[3] - b[1] + 8)); ImageDraw.Draw(L).text((4 - b[0], 4 - b[1]), t, 255, font=f); k = h / (b[3] - b[1]); L = L.resize((w or round(L.width * k), round(L.height * k)), Image.LANCZOS)
    if rot: L = L.rotate(rot, expand=True)
    im.paste(Image.new('RGB', L.size, c), (round(cx - L.width / 2), round(cy - L.height / 2)), L)
def soleil(cx, cy, r): # emblème : soleil sur la mer
    s = 2 * r * K; L = Image.new('RGBA', (s, s)); d = ImageDraw.Draw(L); m = s / 2; d.ellipse((0, 0, s - 1, s - 1), '#f2f2ee'); d.ellipse((0, 0, s - 1, s - 1), None, '#f3b800', 5 * K)
    for i in range(16): t = i * math.pi / 8; q = .82 if i % 2 == 0 else .62; d.polygon([(m + math.cos(t) * m * q, m * .92 + math.sin(t) * m * q), (m + math.cos(t + .16) * m * .4, m * .92 + math.sin(t + .16) * m * .4), (m + math.cos(t - .16) * m * .4, m * .92 + math.sin(t - .16) * m * .4)], '#f5a300')
    d.ellipse((m * .6, m * .52, m * 1.4, m * 1.32), '#e8481f'); M = Image.new('L', (s, s)); ImageDraw.Draw(M).ellipse((5 * K, 5 * K, s - 5 * K, s - 5 * K), 255); V = Image.new('RGBA', (s, s)); v = ImageDraw.Draw(V)
    for j, c in enumerate(['#1b78b8', '#0f5590', '#0b3a68']): v.polygon([(x, m * (1.3 + j * .2) + math.sin(x / s * 14 + j * 1.7) * m * .05) for x in range(0, s + 1, 4)] + [(s, s), (0, s)], c)
    L.paste(V, (0, 0), Image.composite(V.getchannel('A'), Image.new('L', (s, s)), M)); L = L.resize((2 * r, 2 * r), Image.LANCZOS); im.paste(L, (cx - r, cy - r), L)
texte('ANTILLES SIM', 739, 487, 25, '#e6e4e0', 300); texte('ANTILLES SIM', 1304, 819, 25, '#e6e4e0', 300); texte('F-OSIM', 1404, 405, 29, '#0a0a0a', 118); texte('F-OSIM', 637, 737, 29, '#0a0a0a', 118); texte('IM', 1905, 60, 21, '#e6e4e0'); texte('IM', 135, 392, 21, '#e6e4e0'); texte('F-OSIM', 265, 1930, 46, '#0a0a0a', 180, 180)
soleil(1915, 162, 69); soleil(126, 494, 69); im.save(sys.argv[2])
