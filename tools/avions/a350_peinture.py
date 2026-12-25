"""Remplace la livrée constructeur de l'A350 par la livrée inventée « France Sim ».
Usage : a350_peinture.py <a350xwb.png> <sortie.png>"""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFont
src = Image.open(sys.argv[1]).convert('RGBA'); k = src.width / 1024; al = src.getchannel('A'); im = src.convert('RGB'); d = ImageDraw.Draw(im)
B = lambda a, b, c, e: tuple(int(v * k) for v in (a, b, c, e)); navy, white = (20, 38, 84), (255, 255, 255)
# marques et textes du constructeur
for q in [(623, 72, 838, 108), (606, 98, 714, 140), (458, 380, 674, 412), (596, 402, 705, 442), (598, 228, 642, 240), (662, 560, 704, 571), (550, 680, 932, 744), (240, 466, 278, 492), (240, 540, 278, 562), (166, 68, 184, 94), (97, 216, 114, 242), (215, 825, 365, 880)]: d.rectangle(B(*q), fill=white)
A = np.asarray(im).copy(); yy, xx = np.mgrid[0:im.height, 0:im.width] / k; box = lambda a, b, c, e: (xx >= a) & (xx < c) & (yy >= b) & (yy < e)
# dérive et ailettes : bleu uni, sans dessin ni lettres
fin = box(8, 796, 290, 1002) | box(306, 796, 590, 1002); m = np.zeros(xx.shape, bool)
L = Image.new('L', im.size, 0); q = ImageDraw.Draw(L)
for P in [[(13, 801), (69, 799), (250, 987), (139, 998), (74, 931)], [(583, 799), (527, 798), (346, 987), (458, 998), (522, 931)]]: q.polygon([(x * k, y * k) for x, y in P], fill=255)
m = np.asarray(L) > 0; A[m] = navy
sat = A.max(2).astype(int) - A.min(2)
for a, b, c, e in [(45, 300, 215, 386), (55, 392, 190, 452), (50, 452, 215, 536), (70, 537, 205, 606)]:
    z = box(a, b, c, e) & ((sat > 8) | (A.astype(int).sum(2) < 690))
    for y in np.where(z.any(1))[0]:
        x = np.where(z[y])[0]; A[y, x[0]:x[-1] + 1] = navy
im = Image.fromarray(A); F = lambda n: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(n * k)); d = ImageDraw.Draw(im)
for t, x, y, n in [('FRANCE SIM', 735, 95, 21), ('FRANCE SIM', 560, 399, 21), ('F-WSIA', 620, 236, 9), ('F-WSIA', 684, 566, 9)]: d.text((x * k, y * k), t, font=F(n), fill=navy, anchor='mm')
im.putalpha(al); im.save(sys.argv[2])
