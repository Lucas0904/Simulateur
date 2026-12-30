"""Approches gênées par le relief : pente nécessaire, en degrés, pour passer au-dessus du terrain avec une marge, de 1 à 14 NM du seuil.
python3 tools/approches.py écrit js/approches.js (seulement les bouts de piste où 3 degrés ne suffisent pas)."""
import io, json, math, sys
from PIL import Image
import numpy as np
from relief import grille, X0, Y0
R = 6378137; G = grille() if '--antilles' not in sys.argv else None; px = 2 * math.pi * R / 512 / 256; NM = 1852
sys.path.insert(0, 'tools/antilles')
import local
LOC = {}
def antilles(lat, lon, r): # relief préparé des Antilles, niveau 11 (75 m)
    x = (math.radians(lon) * R + math.pi * R) / (2 * math.pi * R) * 2048 * 256; y = (math.pi * R - R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))) / (2 * math.pi * R) * 2048 * 256; m = 0; r = r * 4 - 2
    for tx in range(int(x - r) >> 8, (int(x + r) >> 8) + 1):
        for ty in range(int(y - r) >> 8, (int(y + r) >> 8) + 1):
            if (tx, ty) not in LOC:
                b = local.relief(11, tx, ty); a = b and np.asarray(Image.open(io.BytesIO(b)).convert('RGB')).astype(float); LOC[tx, ty] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768 if b else None
            g = LOC[tx, ty]
            if g is not None: i, j = int(x) - tx * 256, int(y) - ty * 256; m = max(m, g[max(0, j - r):max(0, j + r + 1), max(0, i - r):max(0, i + r + 1)].max(initial=0))
    return m
def alt(lat, lon, r):
    if lon < -50: return antilles(lat, lon, r)
    i = int((math.radians(lon) * R + math.pi * R) / px) - X0 * 256; j = int((math.pi * R - R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))) / px) - Y0 * 256
    if not (r <= i < G.shape[1] - r and r <= j < G.shape[0] - r): return 0
    return int(G[j - r:j + r + 1, i - r:i + r + 1].max())
SEUL = '--antilles' in sys.argv # garde les valeurs de métropole déjà écrites
out = json.loads(open('js/approches.js').read().split('RELIEF = ')[1].split(';')[0].replace("'", '"')) if SEUL else {}
for A in json.load(open('data/airports.json')):
    if SEUL and A[6] > -50: continue
    for w in A[8]:
        le, he, la0, lo0, la1, lo1 = w[:6]; e0, e1 = (A[7] if q is None else q for q in w[9:11]); c = math.cos(math.radians(la0)); dx, dy = (lo1 - lo0) * c, la1 - la0; n = math.hypot(dx, dy)
        if n * 111320 < 1100: continue
        for nom, la, lo, s, e in ((le, la0, lo0, -1, e0), (he, la1, lo1, 1, e1)):
            p = 0
            for k in range(10, 141, 2):
                a = k / 10; d = s * a * NM / 111320 / n; h = alt(la + dy * d, lo + dx * d / c, 1 + int(a / 5)); p = max(p, math.degrees(math.atan2(h + min(150, 50 * a) - e, a * NM)))
            # guidage radar : altitude minimale autour de l'interception, à 11 NM, marge de 2 000 pieds en montagne
            d = s * 11 * NM / 111320 / n; h = alt(la + dy * d, lo + dx * d / c, 40); p = max(p, math.degrees(math.atan2(h + (610 if h > 1500 else 305) - e, 13.5 * NM)))
            if p > 3.2: out[A[0] + nom] = round(p, 1)
open('js/approches.js', 'w').write("// Bouts de piste dont l'approche à 3 degrés est gênée par le relief : pente nécessaire. Créé par tools/approches.py.\nexport const RELIEF = " + json.dumps(out, separators=(',', ':')).replace('"', "'") + ";\n// pente d'un bout de piste ; une piste courte parallèle hérite de sa voisine\nexport const relief = (id, n) => RELIEF[id + n] || RELIEF[id + n.replace(/\\D+$/, '')] || 3;\n"); print(len(out))
