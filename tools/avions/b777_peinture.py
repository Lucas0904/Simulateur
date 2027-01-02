"""Peint la livrée inventée « France Sim » sur une planche du 777-300ER.
Usage : b777_peinture.py <Models/Liveries-300/AFR.png> <sortie.png>"""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFont
im = Image.open(sys.argv[1]).convert('RGB'); navy, red, blanc = (20, 38, 84), (196, 30, 44), (236, 236, 236)
K = 2.048; W = 1000; d = ImageDraw.Draw(im); R = lambda a, b, c, e, col=blanc: d.rectangle([a * K, b * K, c * K, e * K], fill=col)
porte = im.crop([int(v * K) for v in (439, 174, 461, 214)]); porteD = im.crop([int(v * K) for v in (540, 414, 562, 454)])
# effacer les titres et les logos d'origine, refaire les portes qu'ils touchaient
for a, b, c, e in [(104, 160, 320, 187), (104, 200, 142, 208), (40, 197, 80, 208), (46, 184, 62, 194), (266, 62, 288, 80), (600, 62, 624, 80)]:
    R(a, b, c, e)
for a, b, c, e in [(688, 400, 896, 427), (858, 440, 896, 448), (916, 438, 958, 448), (938, 424, 952, 434)]: R(a, b, c, e)
im.paste(porte, (int(223 * K), int(174 * K))); im.paste(porteD, (int(755 * K), int(414 * K)))
A = np.asarray(im).astype(float); S = 2
def teinte(P, c):
    global A
    L = Image.new('L', (im.width * S, im.height * S), 0); ImageDraw.Draw(L).polygon([(x * K * S, y * K * S) for x, y in P], fill=255)
    m = np.asarray(L.resize(im.size, Image.LANCZOS)).astype(float)[..., None] / 255; A = A * (1 - m) + np.array(c) * m
D = [(958, 20), (1002, 20), (1002, 262), (846, 262), (884, 151), (832, 151)]; D2 = [(884, 151), (874, 151), (836, 262), (846, 262)]
for P, c in [(D, navy), (D2, red)]: teinte(P, c); teinte([(W - x, y + 240) for x, y in P], c)
im = Image.fromarray(A.clip(0, 255).astype('uint8')); d = ImageDraw.Draw(im); F = lambda n: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', n)
for t, x, y, n, c in [('FRANCE SIM', 335, 175, 42, navy), ('FRANCE SIM', 665, 415, 42, navy), ('F-WTRP', 760, 177, 15, navy), ('F-WTRP', 240, 417, 15, navy), ('777', 935, 105, 48, (255, 255, 255)), ('777', 65, 345, 48, (255, 255, 255))]:
    d.text((x * K, y * K), t, font=F(n), fill=c, anchor='mm')
im.save(sys.argv[2], optimize=True)
