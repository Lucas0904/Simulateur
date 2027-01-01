"""Extrait les bâtiments de la BD TOPO (IGN) à moins de 60 m des voies et des postes de chaque aérodrome.
Le résultat, un fichier par terrain en repère local, sert à tools/degagements.mjs. Usage : degagements.py <cache des tuiles> <sortie> [OACI ...]"""
import sys, os, json, math, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
import mapbox_vector_tile as mvt, shapely
from shapely.geometry import LineString, MultiPoint, shape
from shapely import affinity
import sys as _s, os as _o; _s.path.insert(0, _o.path.join(_o.path.dirname(_o.path.abspath(__file__)), 'antilles')); import local # tuiles des Antilles
R = 6378137; W = 2 * math.pi * R; S = W / 32768
MX = lambda lo: math.radians(lo) * R; MY = lambda la: R * math.log(math.tan(math.pi / 4 + math.radians(la) / 2))
cache, sortie, only = sys.argv[1], sys.argv[2], sys.argv[3:]; os.makedirs(cache, exist_ok=True); os.makedirs(sortie, exist_ok=True)

def tuile(t):
    d = local.topo(*t)
    if d is not None: return d
    p = f'{cache}/{t[0]}_{t[1]}.pbf'
    if not os.path.exists(p):
        d = None
        for _ in range(4):
            try: d = urllib.request.urlopen(f'https://data.geopf.fr/tms/1.0.0/BDTOPO/15/{t[0]}/{t[1]}.pbf', timeout=40).read(); break
            except urllib.error.HTTPError as e:
                if e.code == 404: d = b''; break
            except Exception: pass
        if d is None: raise RuntimeError(f'tuile {t} indisponible')
        open(p, 'wb').write(d)
    return open(p, 'rb').read()

def terrain(a):
    f = f'data/aero/{a[0]}.json'
    if not os.path.exists(f): return
    d = json.load(open(f)); ax, ay = MX(a[6]), MY(a[5]); s = 1 / math.cosh(ay / R); n = d['n']; P = {i: (n[2 * i] / 10, n[2 * i + 1] / 10) for i in range(len(n) // 2)}; pts = [(q[0] / 10, q[1] / 10) for q in d['s']]
    for k in range(0, len(d['e']), 3):
        (x, z), (X, Z) = P[d['e'][k]], P[d['e'][k + 1]]; m = max(1, int(math.hypot(X - x, Z - z) // 25)); pts += [(x + (X - x) * i / m, z + (Z - z) * i / m) for i in range(m + 1)]
    pts += [(q[0] / 10 + i, q[1] / 10 + j) for q in d['s'] if q[5] < 0 for i in range(-240, 241, 80) for j in range(-240, 241, 80)] # postes sans voie : trafic.js leur trace un chemin
    if not pts: return
    T = set()
    for x, z in pts:
        for e in (-60, 60):
            for g in (-60, 60): T.add((int((ax + (x + e) / s + W / 2) // S), int((W / 2 - (ay - (z + g) / s)) // S)))
    zone = MultiPoint(pts).buffer(60); out = []; formes = []; shapely.prepare(zone)
    for i, j in T:
        b = tuile((i, j))
        if not b: continue
        L = mvt.decode(b, default_options={'y_coord_down': True}).get('batiment')
        if not L: continue
        e = S / L['extent'] * s; ox, oy = i * S - W / 2, W / 2 - j * S
        for q in L['features']:
            g = affinity.affine_transform(shape(q['geometry']), [e, 0, 0, e, (ox - ax) * s, -(oy - ay) * s])
            if g.is_valid and zone.intersects(g):
                formes.append(g); out += [[round(v, 1) for p in h.exterior.coords[:-1] for v in p] for h in getattr(g, 'geoms', [g]) if h.geom_type == 'Polygon']
    voies = []; arbre = shapely.STRtree(formes) # voies à moins de 36 m d'un bâtiment : noeud, noeud, dégagement en décimètres
    for k in range(0, len(d['e']), 3) if formes else []:
        l = LineString([P[d['e'][k]], P[d['e'][k + 1]]]); m = l.distance(formes[arbre.nearest(l)])
        if m < 36: voies += [d['e'][k], d['e'][k + 1], int(m * 10)]
    json.dump({'b': out, 'v': voies, 'n': len(P)}, open(f'{sortie}/{a[0]}.json', 'w'), separators=(',', ':')); return len(out)

if __name__ == '__main__':
    A = [a for a in json.load(open('data/airports.json')) if not only or a[0] in only]
    with ThreadPoolExecutor(12) as ex: r = list(ex.map(terrain, A))
    print(sum(x is not None for x in r), 'terrains,', sum(x or 0 for x in r), 'bâtiments')
