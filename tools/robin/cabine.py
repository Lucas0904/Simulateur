# Gravures et cadrans de cabine des Robin : python3 cabine.py <gsrk|hlmd> <dossier des images d'origine> <sortie>
# Originaux : assets/dr400 du commit 25f1955 (modèle FlightGear dr400-dauphin, GPL).
import sys, math, numpy as np
from PIL import Image, ImageDraw, ImageFont
from polices import police
qui, src, out = sys.argv[1:4]; HL = qui == 'hlmd'; I = 'interior-instruments-'
ouvre = lambda n: Image.open(f'{src}/{n}.webp').convert('RGB')
def garde(im, n, q=88): im.save(f'{out}/{n}.webp', quality=q, method=6)
def mot(d, x, y, t, h, c=(235, 235, 235), f='BarlowSemiCondensed-SemiBold.ttf'): d.text((x, y), t, font=police(f, h), fill=c, anchor='mm')
S = 4 # suréchantillonnage
def grand(im): return im.resize((im.width * S, im.height * S), Image.LANCZOS)
def petit(im): return im.resize((im.width // S, im.height // S), Image.LANCZOS)

# plaques du bandeau et du bouton
im = ouvre('interior-interior'); c = im.crop((553, 117, 707, 163)); g = grand(c); d = ImageDraw.Draw(g)
d.rectangle((3 * S, 3 * S, (c.width - 3) * S, (c.height - 3) * S), fill=(9, 9, 12)); d.rounded_rectangle((5 * S, 4 * S, (c.width - 5) * S, (c.height - 5) * S), 2 * S, outline=(190, 190, 195), width=S)
mot(d, c.width * S / 2, 13 * S, 'DR400/500' if HL else 'DR400/120', 12 * S); mot(d, c.width * S / 2, 29 * S, 'F-HLMD' if HL else 'F-GSRK', 23 * S); im.paste(petit(g), (553, 117))
if HL: # injection : le bouton devient la commande d'hélice
    b = (765, 898, 819, 951); g = grand(im.crop(b)); d = ImageDraw.Draw(g); w, h = g.size; d.rectangle((3 * S, 3 * S, w - 3 * S, h - 3 * S), fill=(8, 8, 10)); d.rectangle((3 * S, 3 * S, w - 3 * S, h - 3 * S), outline=(225, 225, 225), width=int(1.5 * S))
    mot(d, w / 2, 14 * S, 'HÉLICE', 14 * S); mot(d, w / 2, 27 * S, 'TIRER', 11 * S); mot(d, w / 2, 39 * S, 'GRAND PAS', 10 * S); im.paste(petit(g), b[:2])
garde(im, 'interior-interior', 86)

# anémomètre : arc jaune de 260 à 308 km/h (même marquage dans les deux manuels)
im = ouvre(I + 'asi-asi'); a = np.asarray(im).astype(np.float32).copy(); N = a.shape[0]; y, x = np.mgrid[0:N, 0:N]; cx, cy = 259 * N / 512, 262 * N / 512
r = np.hypot(x - cx, y - cy) / N; ang = np.degrees(np.arctan2(x - cx, cy - y)) % 360; m = (a[..., 0] > 60) & (a[..., 0] > 1.6 * a[..., 1]) & (r > .418) & (ang > 80) & (ang < 139); k = a[..., 0:1] / 255; a[m] = (k * np.array([250, 226, 40]))[m]
garde(Image.fromarray(a.astype(np.uint8)), I + 'asi-asi')

if HL:
    # compte-tours : vert de 1 800 à 2 700, trait rouge à 2 700 tr/min
    im = ouvre(I + 'rpm-rpm'); g = grand(im); d = ImageDraw.Draw(g); C = (127 * S, 129 * S); 
    a = np.asarray(im).astype(int); yy, xx = np.where((a[..., 1] > 180) & (a[..., 0] < 90)); R = np.hypot(xx - 127, yy - 129)
    r1, r0 = np.percentile(R, 97) * S, np.percentile(R, 5) * S
    b = (C[0] - r1 - S, C[1] - r1 - S, C[0] + r1 + S, C[1] + r1 + S)
    A = lambda n: 148 + n * 242 / 3000 # d'après les graduations : 0 à 148 degrés, 3 000 à 30 degrés
    d.arc(b, A(2700), A(2860), fill=(0, 0, 0), width=int(r1 - r0 + 9 * S)); 
    for n in (2700, 2800): t = math.radians(A(n)); d.line([(C[0] + q * math.cos(t), C[1] + q * math.sin(t)) for q in (r0, r1)], fill=(230, 20, 20) if n == 2700 else (235, 235, 235), width=int((3 if n == 2700 else 2) * S))
    garde(petit(g), I + 'rpm-rpm', 92)
    # l'ancien thermomètre de carburateur devient l'indicateur de pression d'admission, 10 à 30 pouces, vert de 15 à 25
    im = ouvre(I + 'carb-temp-carb-temp'); g = grand(im); d = ImageDraw.Draw(g); d.rectangle((0, 20 * S, 256 * S, 128 * S), fill=(26, 26, 26)); C = (127 * S, 131 * S)
    T = lambda p: np.interp((p - 20) * 3, [-30, -20, -10, 0, 10, 20, 30], [-64, -40, -22, 0, 22, 40, 64]) - 90; R = 78 * S
    d.arc((C[0] - R, C[1] - R, C[0] + R, C[1] + R), T(15), T(25), fill=(60, 175, 70), width=9 * S)
    for p in range(10, 31):
        t = math.radians(T(p)); G = p % 5 == 0; d.line([(C[0] + q * math.cos(t), C[1] + q * math.sin(t)) for q in ((78 if G else 74) * S, (92 if G else 80) * S)], fill=(240, 240, 240), width=int((3.4 if G else 1.6) * S))
        if G: mot(d, C[0] + 103 * S * math.cos(t), C[1] + 103 * S * math.sin(t), str(p), 17 * S)
    mot(d, C[0], 96 * S, 'P. ADM.', 17 * S); mot(d, C[0], 113 * S, 'POUCES HG', 11 * S); garde(petit(g), I + 'carb-temp-carb-temp', 92)

# jauges : réservoir principal de 105 L et ailes de 40 L sur F-HLMD, un seul réservoir de 109 L sur F-GSRK
def jauge(n, titre, vol, l):
    g = grand(ouvre(n)); d = ImageDraw.Draw(g); d.rectangle((24 * S, 156 * S, 232 * S, 188 * S), fill=(27, 27, 27)); mot(d, 128 * S, 164 * S, titre, 19 * S); mot(d, 128 * S, 179 * S, vol, 14 * S)
    d.rectangle((48 * S, 210 * S, 208 * S, 226 * S), fill=(27, 27, 27))
    for i, v in enumerate(l): mot(d, (80 + 21 * i + (4 if v > 99 else 0)) * S, 218 * S, str(v), 14 * S)
    garde(petit(g), n, 92)
jauge(I + 'fuel-fuelc', 'RÉSERVOIR PRINCIPAL', '105 litres', [0, 37, 63, 83, 105]) if HL else jauge(I + 'fuel-fuelc', 'RÉSERVOIR ESSENCE', '109 litres', [0, 38, 65, 87, 109])
if HL: jauge(I + 'fuel-fuell', "RÉSERVOIR D'AILE", '40 litres', [0, 13, 25, 33, 40])

else: # emplacements des jauges d'aile fermés par une plaque au ton de la planche
    n = I + 'fuel-fuell'; r = np.random.default_rng(3).normal(0, 2.2, (256, 256, 1)); y, x = np.mgrid[0:256, 0:256]; a = 112 + 10 * (128 - y[..., None]) / 128 + r; garde(Image.fromarray(np.clip(a * np.array([1, 1.01, 1.05]), 0, 255).astype(np.uint8)), n, 88)

# robinet d'essence
n = 'interior-parts-fuel-valve-tank-select'; im = ouvre(n); g = grand(im); d = ImageDraw.Draw(g); C = (115 * S, 146 * S)
def oblique(t, x, y, h, a):
    f = police('BarlowSemiCondensed-SemiBold.ttf', h * S); L = Image.new('L', (110 * S, 40 * S)); ImageDraw.Draw(L).text((55 * S, 20 * S), t, font=f, fill=235, anchor='mm'); L = L.rotate(a, Image.BICUBIC, expand=True); g.paste((228, 232, 236), (int(x * S - L.width / 2), int(y * S - L.height / 2)), L)
def tache(pts, c): 
    from PIL import ImageFilter
    global g; m = Image.new('L', g.size); ImageDraw.Draw(m).polygon([(a * S, b * S) for a, b in pts], fill=255); g.paste(c, (0, 0), m.filter(ImageFilter.GaussianBlur(1.2 * S)))
F = (39, 51, 60)
if HL: tache([(38, 176), (46, 168), (90, 212), (82, 220)], F); oblique('105 litres', 65, 194, 14, -45)
else:
    tache([(10, 122), (12, 104), (58, 50), (72, 62), (88, 118), (72, 130), (50, 124), (16, 142)], F); tache([(134, 172), (148, 158), (216, 158), (212, 184), (178, 226), (160, 232), (142, 208), (152, 186)], F); tache([(22, 180), (32, 168), (92, 224), (82, 240)], F); oblique('OUVERT', 57, 203, 21, -45)
garde(petit(g), n, 90)
