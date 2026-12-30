#!/usr/bin/env python3
"""Repères visibles de loin, tirés de la BD TOPO de l'IGN (service WFS) : éoliennes, phares, clochers, cheminées, antennes,
châteaux d'eau et lignes électriques. Écrit data/reperes/<x>-<y>.bin, une tuile de niveau 8 par fichier.
Usage : python3 tools/reperes.py [dossier_de_travail]

Fichier : u32 nombre de points, puis par point u16 x, u16 y, u8 genre, u8 hauteur (2 m) ; u32 nombre de lignes, puis par ligne
u16 classe, u16 nombre de sommets, et u16 x, u16 y par sommet. Coordonnées : part de tuile * 0,96 + 0,02, sur 65535."""
import json, math, os, re, struct, subprocess, sys, urllib.parse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
ANT = '--antilles' in sys.argv; A = [a for a in sys.argv[1:] if a[0] != '-']  # --antilles : ajoute la Guadeloupe et la Martinique aux tuiles déjà écrites
D = A[0] if A else '/tmp/rep'; os.makedirs(D, exist_ok=True)
WFS = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&SRSNAME=EPSG:4326&TYPENAMES=BDTOPO_V3:'

def couche(nom, table, filtre, champs):
    if ANT: nom = 'ant-' + nom; filtre = "BBOX(geometrie,-62,14.2,-60.5,16.7,'EPSG:4326')" + (' AND ' + filtre if filtre else '')
    f = f'{D}/{nom}.geo.json'
    if not os.path.exists(f):
        u = WFS + table + ('&CQL_FILTER=' + urllib.parse.quote(filtre) if filtre else ''); lit = lambda a: subprocess.run(['curl', '-sS', '-m', '100', u + a], capture_output=True, text=True).stdout
        n = int(re.search(r'numberMatched="(\d+)"', lit('&RESULTTYPE=hits'))[1])
        def page(i):
            for _ in range(5):
                try: return json.loads(lit(f'&OUTPUTFORMAT=application/json&COUNT=2000&STARTINDEX={i}&SORTBY=cleabs&PROPERTYNAME=geometrie,{champs}'))['features']
                except ValueError: pass
            raise SystemExit(f'{nom} : page {i} illisible')
        with ThreadPoolExecutor(6) as ex: L = [x for p in ex.map(page, range(0, n, 2000)) for x in p]
        assert len(L) == n, (nom, n, len(L)); json.dump([[x['geometry']['coordinates'], x['properties']] for x in L if x['geometry']], open(f, 'w'))
    L = json.load(open(f)); print(nom, len(L)); return L

N = 256; uv = lambda lo, la: ((lo / 360 + .5) * N, (.5 - math.log(math.tan(math.pi / 4 + la * math.pi / 360)) / 2 / math.pi) * N)
q = lambda v, t: max(0, min(65535, round(((v - t) * .96 + .02) * 65535)))
pts, lig = defaultdict(list), defaultdict(list)
def point(lo, la, genre, h): u, v = uv(lo, la); t = int(u), int(v); pts[t].append((q(u, t[0]), q(v, t[1]), genre, max(1, min(255, round(h / 2)))))
cp = lambda nom, f='': couche(nom, 'construction_ponctuelle', f"nature='{nom}'" + f, 'nature,nature_detaillee,hauteur')
for c, p in cp('Eolienne'): point(*c[:2], 0, p['hauteur'] or 130)
for c, p in cp('Phare'): point(*c[:2], 1, p['hauteur'] or 25)
for c, p in cp('Clocher'):
    h = p['hauteur'] or 0; point(*c[:2], 2, h if 12 <= h <= 142 else 21 + (c[0] * 7919 % 1) * 9)
for c, p in cp('Cheminée', ' AND hauteur>=18'): point(*c[:2], 3, p['hauteur'])
for c, p in cp('Antenne', ' AND hauteur>=35'): point(*c[:2], 4, p['hauteur'])
for c, p in couche('eau', 'reservoir', "nature='Château d''eau' AND hauteur>12", 'nature,hauteur'):
    r = c[0][0]; point(sum(a[0] for a in r) / len(r), sum(a[1] for a in r) / len(r), 5, min(70, p['hauteur']))
for c, p in couche('lignes', 'ligne_electrique', '', 'voltage,etat_de_l_objet'):
    k = {'400 kV': 2, '225 kV': 1, '150 kV': 1}.get(p['voltage'], 0); w = [uv(*a[:2]) for a in c]; t0 = None
    for a, b in zip(w, w[1:]):
        t = int(a[0]), int(a[1])
        if t != t0: lig[t].append((k, [(q(a[0], t[0]), q(a[1], t[1]))])); t0 = t
        lig[t][-1][1].append((q(b[0], t[0]), q(b[1], t[1])))
os.makedirs('data/reperes', exist_ok=True)
deja = json.load(open('data/reperes/index.json')) if ANT else []
if not ANT:
    for f in os.listdir('data/reperes'): os.remove('data/reperes/' + f)
T = sorted(set(pts) | set(lig)); total = 0
for t in T:
    b = struct.pack('<I', len(pts[t])) + b''.join(struct.pack('<HHBB', *p) for p in pts[t]) ; b += b'\0' * (len(b) % 4) + struct.pack('<I', len(lig[t])) + b''.join(struct.pack('<HH', k, len(L)) + b''.join(struct.pack('<HH', *p) for p in L) for k, L in lig[t])
    open(f'data/reperes/{t[0]}-{t[1]}.bin', 'wb').write(b); total += len(b)
json.dump(sorted({f'{x}-{y}' for x, y in T} | set(deja)), open('data/reperes/index.json', 'w'))
print(len(T), 'tuiles', total, 'octets')
