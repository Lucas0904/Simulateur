"""Peint la livrée inventée « France Sim » sur la texture neutre de l'A380.
Usage : a380_peinture.py <Models/Liveries/blank.png> <sortie.png>"""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFont
src = Image.open(sys.argv[1]).convert('RGBA'); al = src.getchannel('A'); im = src.convert('RGB')
navy, red = (20, 38, 84), (196, 30, 44)
A = np.asarray(im).astype(float); S = 4
def masque(P):  # polygone lissé
    L = Image.new('L', (im.width * S // 2, im.height * S // 2), 0); ImageDraw.Draw(L).polygon([(x * S / 2, y * S / 2) for x, y in P], fill=255)
    return np.asarray(L.resize(im.size, Image.LANCZOS)).astype(float)[..., None] / 255
def teinte(P, c):  # garde les joints et l'ombre de la peinture d'origine
    global A
    m = masque(P); A = A * (1 - m) + (A / 250).clip(0, 1) * np.array(c) * m
W = 2047
# dérive gauche (haut de la planche) et droite (bas) : bleu, liseré rouge, calotte arrière en biseau
def miroir(P): return [(W - x, y + 424) for x, y in P]
D = [(-5, -5), (118, -5), (432, 318), (475, 343), (540, 343), (650, 580), (318, 520), (110, 255)]
D2 = [(540, 343), (562, 343), (672, 582), (650, 580)]
for P, c in [(D, navy), (D2, red)]:
    teinte(P, c); teinte(miroir(P), c)
# ailettes de bout d'aile
teinte([(30, 580), (460, 580), (460, 760), (30, 760)], navy); teinte([(500, 580), (920, 580), (920, 760), (500, 760)], navy)
im = Image.fromarray(A.clip(0, 255).astype('uint8'))
F = lambda n: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', n); d = ImageDraw.Draw(im)
for t, x, y, n, c in [('FRANCE SIM', 1300, 426, 46, navy), ('FRANCE SIM', W - 1300, 848, 46, navy), ('F-WSUP', 690, 426, 16, navy), ('F-WSUP', W - 690, 848, 16, navy), ('A380', 236, 240, 46, (255, 255, 255)), ('A380', W - 236, 664, 46, (255, 255, 255))]:
    d.text((x, y), t, font=F(n), fill=c, anchor='mm')
im.putalpha(al); im.save(sys.argv[2], optimize=True)
