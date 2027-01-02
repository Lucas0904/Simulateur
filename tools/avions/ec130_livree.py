#!/usr/bin/env python3
"""Livrée inventée de l'EC130 (blanc, bleu nuit, filet jaune, F-HMBL), peinte sur la livrée blanche du modèle FlightGear.
Usage : ec130_livree.py <Liveries_ec130b4/WHITE.png> <sortie.png>"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
K = 2.56; S = 2048; G = 2 # planche de 800 x 800 unités ; dessin au double pour lisser
src = Image.open(sys.argv[1]).convert('RGB').resize((S, S), Image.LANCZOS)
im = Image.new('RGB', (S * G, S * G), (244, 245, 246)); d = ImageDraw.Draw(im); k = K * G
bleu, jaune, gris = (18, 38, 84), (246, 186, 28), (88, 91, 95)
xs = [0, 60, 120, 200, 270, 350, 420, 500]; ys = [496, 508, 517, 519, 507, 494, 488, 486]
X = np.linspace(0, 492, 200); Y = np.interp(X, xs, ys); Y = np.convolve(np.pad(Y, 12, 'edge'), np.ones(25) / 25, 'valid')
for cote in (1, -1): # flanc gauche, puis droit en miroir autour de y = 315
    m = lambda y: y if cote > 0 else 630 - y
    bande = lambda a, b, c: d.polygon([(x * k, m(y + a) * k) for x, y in zip(X, Y)] + [(x * k, m(b if b > 100 else y + b) * k) for x, y in zip(X[::-1], Y[::-1])], fill=c)
    bande(0, 640, bleu); bande(-5, 0, jaune); bande(-11, -8.5, bleu)
d.rectangle([0, 590 * k, 492 * k, 800 * k], fill=bleu) # ventre et entourage du nez
d.rectangle([500 * k, 0, 800 * k, 396 * k], fill=bleu); d.polygon([(500 * k, 0), (800 * k, 0), (800 * k, 96 * k), (500 * k, 96 * k)], fill=(244, 245, 246)); d.rectangle([500 * k, 96 * k, 800 * k, 104 * k], fill=jaune)
for x in (587, 725): d.ellipse([(x - 36) * k, 182 * k, (x + 36) * k, 325 * k], fill=(244, 245, 246))
d.rectangle([481 * k, 420 * k, 800 * k, 800 * k], fill=gris)
def texte(t, h, x, y, c, tourne):
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(h * k)); b = f.getbbox(t); q = Image.new('L', (b[2] - b[0], b[3] - b[1])); ImageDraw.Draw(q).text((-b[0], -b[1]), t, fill=255, font=f)
    if tourne: q = q.rotate(180)
    im.paste(c, (int(x * k - q.width / 2), int(y * k - q.height / 2)), q)
texte('F-HMBL', 22, 362, 510, (255, 255, 255), 0); texte('F-HMBL', 22, 362, 120, (255, 255, 255), 1)
im = im.resize((S, S), Image.LANCZOS); a = np.array(im).astype(float); s = np.array(src).astype(float); l = s.min(2, keepdims=True) / 255
net = np.clip((l - .55) / .4, 0, 1); a = a * net + s * (1 - net) # garde les traits, grilles et échappements d'origine
Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(sys.argv[2])
