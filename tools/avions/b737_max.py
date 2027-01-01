"""Prépare le Boeing 737 MAX 8 à partir du 737-800 de FlightGear (GPL-2) : nacelles LEAP-1B plus grosses, plus hautes, plus avancées
et à chevrons, train avant rallongé, livrée « France Sim ».
Usage : b737_max.py <dossier 737-800YV> <dossier de sortie> <livrée.png>"""
import sys, os, math, shutil
from PIL import Image, ImageDraw, ImageFont
import numpy as np
SRC, OUT, LIV = sys.argv[1:4]
if os.path.exists(OUT): shutil.rmtree(OUT)
shutil.copytree(SRC, OUT, ignore=shutil.ignore_patterns('Liveries-800', 'Human', 'Paintkit', '.git', 'Sounds', 'Nasal', 'passengers'))
NAC = ('ductinner', 'engcore', 'engnose', 'fan', 'fwdpylon', 'lreverser', 'rreverser', 'tailpipe'); M = OUT + '/Models/'
def patch(f, fn):
    L = open(f, errors='ignore').read().split('\n'); n, loc = '', (0, 0, 0)
    for i, l in enumerate(L):
        if l.startswith('OBJECT'): loc = (0, 0, 0); n = ''
        elif l.startswith('name'): n = l[5:].strip('"')
        elif l.startswith('loc'): loc = tuple(map(float, l.split()[1:]))
        elif l.startswith('numvert'):
            k = int(l.split()[1]); P = [[float(a) + b for a, b in zip(x.split()[:3], loc)] for x in L[i + 1:i + 1 + k]]; Q = fn(n, P)
            if Q: L[i + 1:i + 1 + k] = [' '.join('%.5f' % (a - b) for a, b in zip(q, loc)) for q in Q]
    open(f, 'w').write('\n'.join(L))
def centre(f): # axe du moteur : milieu de la soufflante
    c = []
    def g(n, P):
        if n.startswith('fan') and not c and max(p[0] for p in P) < -4.4 and len(P) > 5000: c.append([(min(p[j] for p in P) + max(p[j] for p in P)) / 2 for j in (1, 2)])
    patch(f, g); return c[0]
for w in ('LWing.ac', 'RWing.ac'):
    cy, cz = centre(M + w)
    def nac(n, P):
        if not n.startswith(NAC) or max(p[0] for p in P) > 1 or min(p[0] for p in P) < -6: return
        R = []; rev = 'reverser' in n; xm = max(p[0] for p in P)
        for x, y, z in P:
            a, b = y - cy, z - cz; r = math.hypot(a, b); u = min(1, max(0, (x + 5.3) / 4.5)); k = 1.17 - .1 * max(0, (x + 1.6) / 1.5) if x > -1.6 else 1.17 # plus gros devant, presque inchangé à la tuyère
            if n.startswith('fwdpylon'): k = 1; X = x - .2 * (1 - u); R.append([X, y + .17 * (1 - u), z]); continue
            X = x - .52 + .3 * u
            if rev and x > xm - .012 and r > .7: X += .11 * (1 - abs((math.degrees(math.atan2(a, b)) % 20) - 10) / 5) # chevrons de la soufflante
            R.append([X, cy + .15 + a * k, cz + b * k])
        return R
    patch(M + w, nac)
patch(M + 'nosegear.ac', lambda n, P: [[x, y - .2 * min(1, max(0, (-1.2 - y) / .6)) if min(p[1] for p in P) < -1.5 and 'door' not in n else y, z] for x, y, z in P] if n not in ('Tires', 'Bearing') else None)

# panneau du levier de train ramené au milieu : deux grands écrans de chaque côté, comme sur le MAX
import glob
for f in glob.glob(M + '**/flightdesk.ac', recursive=True): patch(f, lambda n, P: [[x, y, z + .14] for x, y, z in P] if n in ('Cube.007', 'lghandle') else None)

# --- livrée
im = Image.open(SRC + '/Models/Liveries-800/blnk.png').convert('RGB'); A = np.asarray(im).astype(float).copy(); navy = np.array((20, 38, 84.)); rouge = (214, 52, 52); ciel = (140, 170, 230); yy, xx = np.mgrid[0:2048, 0:2048] / 2.048; lum = (A.mean(2) / 232).clip(0, 1.08)
L = Image.new('L', im.size, 0); d = ImageDraw.Draw(L); S = lambda P: [(x * 2.048, y * 2.048) for x, y in P]
mk = np.zeros(lum.shape, bool); fin = [(12, 785), (68, 785), (200, 948), (339, 979), (339, 984), (58, 997)]; W1, W2 = [(142, 784), (178, 784), (212, 880), (235, 886), (232, 893), (160, 893)], [(236, 847), (270, 847), (303, 942), (330, 950), (326, 955), (245, 955)]
mir = lambda P: [(1006 - x, y) for x, y in P]
for p in (fin, mir(fin), W1, W2, mir(W1), mir(W2)): d.polygon(S(p), fill=255)
mk |= np.asarray(L) > 0
bas = lambda x, y0: y0 - 46 * np.clip((x - 700) / 240, 0, 1) ** 1.7 # le bleu du ventre remonte vers la queue
mk |= (yy < 109) & (yy > bas(1000 - xx, 84)); mk |= (yy > 112) & (yy < 218) & (yy > bas(xx, 194)); mk |= (yy > 279) & (yy < 328) & (xx > 141) & (xx < 842); mk |= (xx > 747) & (yy > 329) & (yy < 556); mk |= (yy > 282) & (yy < 322) & (xx > 850) & (xx < 972); mk |= (yy > 198) & (yy < 238) & (xx > 853) & (xx < 968); mk |= (yy > 229) & (yy < 276) & (xx > 870) & (xx < 950)
gris = abs(A - A.mean(2, keepdims=True)).max(2) < 14; z = mk & gris; A[z] = (navy * lum[..., None])[z]
im = Image.fromarray(A.clip(0, 255).astype('uint8')); d = ImageDraw.Draw(im); n = tuple(int(v) for v in navy); F = lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(s * 2.048))
# filet rouge au-dessus du bleu
for f, y0 in ((lambda x: 1000 - x, 84), (lambda x: x, 194)):
    P = [(x, float(bas(np.float64(f(x)), y0)) - 1.2) for x in range(40, 962, 6)]; d.line(S(P), fill=rouge, width=4)
for x0, y0, x1, y1 in ((254, 63, 331, 73), (673, 175, 750, 185)): d.rectangle([v * 2.048 for v in (x0, y0, x1, y1)], fill=(229, 229, 229)) # ancien nom de type
def t(s, x, y, h, c=n): d.text((x * 2.048, y * 2.048), s, font=F(h), fill=c, anchor='mm')
t('FRANCE SIM', 735, 27, 17); t('FRANCE SIM', 268, 137, 17); t('737 MAX 8', 292, 66, 7); t('737 MAX 8', 712, 178, 7); t('F-WMAX', 175, 50, 7); t('F-WMAX', 826, 162, 7)
for x, s in ((92, 1), (914, -1)): # signe de la compagnie : trois traits
    for i, c in enumerate([(255, 255, 255), rouge, ciel]): X = x - s * 22 + s * i * 20; d.polygon(S([(X, 940), (X + s * 12, 940), (X - s * 14, 850), (X - s * 26, 850)]), fill=c)
im.save(LIV); im.save(M + '737-800.png')
