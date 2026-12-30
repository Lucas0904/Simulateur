"""Livrée inventée « France Sim » de l'ATR 72-600.
Usage : atr72_peinture.py <ATR72-pax.png> <sortie.png>"""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
src = Image.open(sys.argv[1]).convert('RGBA'); al = src.getchannel('A'); im = src.convert('RGB'); k = im.width / 2000; d = ImageDraw.Draw(im)
B = lambda *q: tuple(int(v * k) for v in q); navy = np.array((20, 38, 84)); F = lambda n: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(n * k))
# nom de type : la porte avant gauche, dessinée dessous, garde son contour
P = im.load()
for x0, x1, y0, y1 in [(1322, 1524, 368, 397), (486, 686, 866, 895)]:
    for y in range(int(y0 * k), int(y1 * k)):
        for x in range(int(x0 * k), int(x1 * k)):
            r, g, b = P[x, y]
            if abs(r - g) < 10 and abs(g - b) < 10: P[x, y] = (255, 255, 255)
d.rounded_rectangle(B(1447, 321, 1485, 390), radius=int(7 * k), outline=(150, 150, 155), width=2)
A = np.asarray(im).astype(int).copy(); yy, xx = np.mgrid[0:im.height, 0:im.width] / k
L = Image.new('L', im.size, 0); q = ImageDraw.Draw(L) # dérive entière
for p in [[(10, 0), (190, 0), (260, 130), (385, 222), (420, 240), (640, 276), (640, 281), (112, 293), (8, 30)], [(2000, 500), (1815, 500), (1755, 630), (1625, 725), (1590, 738), (1370, 774), (1370, 780), (1902, 792), (2000, 530)]]: q.polygon([(x * k, y * k) for x, y in p], fill=255)
fin = np.asarray(L) > 0; lum = A.mean(2)
gris = (abs(A - 165).max(2) < 8)
fus = gris & ((yy > 250) & (yy < 470) & (yy > 275) | (yy > 745)) # bande du fuselage
ouvre = np.asarray(Image.fromarray((gris * 255).astype('uint8')).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(7))) > 0; fus &= ouvre # les traits fins (portes, hublots) restent gris
trait = fin & (lum < 120)
A[fin] = navy; A[trait] = navy * .55
A[fus] = navy
nac = ((yy < 255) & (xx > 510)) | ((yy > 480) & (yy < 740) & (xx > 600) & (xx < 1730)) # nacelles : blanches, dessous bleu
g = nac & gris; A[g] = (236, 238, 241)
im = Image.fromarray(A.astype('uint8')); d = ImageDraw.Draw(im); n = tuple(int(v) for v in navy)
for t, x, y, s in [('FRANCE SIM', 1330, 303, 30), ('FRANCE SIM', 690, 803, 30), ('ATR 72-600', 330, 372, 13), ('ATR 72-600', 1690, 870, 13), ('F-WSIR', 420, 330, 17), ('F-WSIR', 1592, 828, 17)]: d.text(B(x, y), t, font=F(s), fill=n, anchor='mm')
for x, y, s in [(165, 115, 1), (1835, 613, -1)]: # signe de la compagnie : trois traits
    for i, c in enumerate([(255, 255, 255), (220, 60, 60), (140, 170, 230)]): d.polygon([B(x - s * 45 + s * i * 26, y + 40), B(x - s * 30 + s * i * 26, y + 40), B(x - s * 62 + s * i * 26, y - 40), B(x - s * 77 + s * i * 26, y - 40)], fill=c)
im.putalpha(al); im.save(sys.argv[2])
