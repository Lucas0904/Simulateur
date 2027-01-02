#!/usr/bin/env python3
"""Livrée du planeur : blanc d'usine, immatriculation inventée (F-CSIM) sur les flancs, sous l'aile et sur la dérive.
   python3 tools/avions/ask21_livree.py <ask21.png d'origine> <sortie.png>"""
import sys
from PIL import Image, ImageDraw, ImageFont, ImageOps
im = Image.open(sys.argv[1]).convert('RGB'); d = ImageDraw.Draw(im); BL, RO = (24, 58, 124), (206, 38, 44)
P = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'
def texte(t, c, h, col, tour=0, miroir=False):
    f = ImageFont.truetype(P, int(h * 1.39)); b = f.getbbox(t); q = Image.new('L', (b[2] - b[0] + 4, b[3] - b[1] + 4)); ImageDraw.Draw(q).text((2 - b[0], 2 - b[1]), t, font=f, fill=255)
    if miroir: q = ImageOps.flip(q)
    q = q.rotate(tour, expand=True); im.paste(col, (int(c[0] - q.width / 2), int(c[1] - q.height / 2)), q)
def filet(a, b, e, col): # trait effilé de a (pointe) vers b (hauteur e)
    d.polygon([a, (b[0], b[1] - e / 2), (b[0], b[1] + e / 2)], fill=col)
texte('F-CSIM', (1321, 117), 42, BL); texte('F-CSIM', (633, 280), 42, BL)
filet((120, 172), (640, 116), 20, BL); filet((170, 184), (640, 138), 9, RO)
filet((1912, 334), (1400, 282), 20, BL); filet((1862, 346), (1400, 304), 9, RO)
texte('S21', (280, 712), 92, BL, miroir=True); texte('S21', (672, 832), 92, BL)
for x, y, m in ((672, 690, 1), (280, 860, -1)): # drapeau : bleu côté mât, vers l'avant
    for i, c in enumerate((BL, (255, 255, 255), RO)): d.rectangle([x - 39 + 26 * i, y - 24, x - 13 + 26 * i, y + 24], fill=c)
texte('F-CSIM', (1120, 1590), 98, BL, tour=180)
d.rectangle([0, 1585, 70, 1861], fill=RO); d.rectangle([1466, 1136, 1534, 1412], fill=RO)
im.save(sys.argv[2])
