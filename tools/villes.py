#!/usr/bin/env python3
"""Silhouette des villes au loin : bâtiments de 15 m et plus de la BD TOPO de l'IGN, réduits à une boîte orientée.
Écrit data/villes/<x>-<y>.bin (tuiles de niveau 9) et index.json. Usage : python3 tools/villes.py [dossier_de_travail]

Par bâtiment, 8 octets : u16 x, u16 y (part de tuile sur 65535), u8 largeur (2 m), u8 longueur (2 m), u8 hauteur (m),
u8 cap de la longueur (0 à 59, par 3 degrés) + 60 * genre (0 logement, 1 bureaux et commerces, 2 industrie, 3 monument).
Dans une tuile, les bâtiments sont rangés par carreau de niveau 13 : 256 u16 donnent le nombre de chacun."""
import json, math, os, struct, subprocess, sys, urllib.parse, re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
ANT = '--antilles' in sys.argv; A = [a for a in sys.argv[1:] if a[0] != '-']  # --antilles : ajoute la Guadeloupe et la Martinique aux tuiles déjà écrites
D = A[0] if A else '/tmp/vil'; os.makedirs(D, exist_ok=True); N = 512
WFS = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&SRSNAME=EPSG:4326&TYPENAMES=BDTOPO_V3:batiment&CQL_FILTER='
uv = lambda lo, la: ((lo / 360 + .5) * N, (.5 - math.log(math.tan(math.pi / 4 + la * math.pi / 360)) / 2 / math.pi) * N)

def boite(r): # plus petit rectangle orienté, ramené à la surface réelle
    lo, la = r[0][:2]; k = math.cos(math.radians(la)) * 111320; P = [((q[0] - lo) * k, (q[1] - la) * 111200) for q in r]; b = None
    s = abs(sum(u[0] * v[1] - v[0] * u[1] for u, v in zip(P, P[1:]))) / 2
    if s < 60: return None
    for i in {round(math.degrees(math.atan2(v[0] - u[0], v[1] - u[1])) / 3) % 60 for u, v in zip(P, P[1:]) if u != v}:
        a = math.radians(i * 3); c, d = math.cos(a), math.sin(a); L = [p[0] * d + p[1] * c for p in P]; W = [p[0] * c - p[1] * d for p in P]; l, w = max(L) - min(L), max(W) - min(W)
        if b is None or l * w < b[0]: u, v = (max(L) + min(L)) / 2, (max(W) + min(W)) / 2; b = (l * w, l, w, i, u * d + v * c, u * c - v * d)
    if not b: return None
    A, l, w, i, x, y = b; f = max(.72, min(1, math.sqrt(s / A))); return lo + x / k, la + y / 111200, w * f, l * f, i

def genre(p):
    u = (p['nature'] or '') + (p['usage_1'] or ''); return 3 if re.search('Eglise|glise|Monument|Tour, donjon|Château', u) else 2 if re.search('Industriel|Silo|agricole', u) else 1 if re.search('Commercial|Sportif', u) else 0 if 'Résidentiel' in u else 1
def zone(a, b, c, d): # recoupée en quatre tant qu'elle dépasse une page
    f = f'{D}/{a}_{b}_{c}_{d}.json'
    if os.path.exists(f): return json.load(open(f))
    u = WFS + urllib.parse.quote(f"BBOX(geometrie,{a},{b},{c},{d},'EPSG:4326') AND hauteur>=15") + '&OUTPUTFORMAT=application/json&COUNT=5000&PROPERTYNAME=geometrie,hauteur,nature,usage_1'
    for _ in range(8):
        try: J = json.loads(subprocess.run(['curl', '-sS', '-m', '100', u], capture_output=True, text=True).stdout); break
        except ValueError: pass
    else: raise SystemExit(f'{f} illisible')
    if J['numberMatched'] > J['numberReturned']:
        m, n = round((a + c) / 2, 6), round((b + d) / 2, 6); R = zone(a, b, m, n) + zone(m, b, c, n) + zone(a, n, m, d) + zone(m, n, c, d)
    else: R = [[x['id']] + [round(b_[0], 6), round(b_[1], 6), round(b_[2]), round(b_[3]), b_[4], round(x['properties']['hauteur']), genre(x['properties'])] for x in J['features'] if x['geometry'] for b_ in [boite(x['geometry']['coordinates'][0][0])] if b_]
    json.dump(R, open(f, 'w')); return R
Z = [(x / 2, y / 2, x / 2 + .5, y / 2 + .5) for x in (range(-124, -121) if ANT else range(-10, 20)) for y in (range(28, 34) if ANT else range(82, 103))]
with ThreadPoolExecutor(8) as ex: B = list({b[0]: b[1:] for L in ex.map(lambda z: zone(*z), Z) for b in L}.values()) # un bâtiment à cheval sort deux fois
T = defaultdict(lambda: defaultdict(list))
for lo, la, w, l, i, h, g in sorted(B, key=lambda b: -b[2] * b[3] * b[5]): # du plus gros au plus petit
    if h > 330: continue
    u, v = uv(lo, la); x, y = int(u), int(v); c = int((v - y) * 16) * 16 + int((u - x) * 16)
    T[x, y][c].append(struct.pack('<HHBBBB', min(65535, int((u - x) * 65536)), min(65535, int((v - y) * 65536)), max(2, min(255, round(w / 2))), max(2, min(255, round(l / 2))), min(255, h), i + 60 * g))
os.makedirs('data/villes', exist_ok=True); tot = 0
deja = json.load(open('data/villes/index.json')) if ANT else []
if not ANT:
    for f in os.listdir('data/villes'): os.remove('data/villes/' + f)
for (x, y), C in T.items():
    b = struct.pack('<256H', *(len(C.get(c, ())) for c in range(256))) + b''.join(b''.join(C[c]) for c in sorted(C)); open(f'data/villes/{x}-{y}.bin', 'wb').write(b); tot += len(b)
json.dump(sorted({f'{x}-{y}' for x, y in T} | set(deja)), open('data/villes/index.json', 'w')); print(len(B), 'bâtiments', len(T), 'tuiles', tot, 'octets')
