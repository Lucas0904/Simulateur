"""Parkings estimés des petits terrains que la carte ne décrit pas : data/aero/<OACI>.json avec "est": 1.
Avions légers rangés le long de la piste la plus longue, du côté des hangars (bâtiments de la BD TOPO de l'IGN), jamais sur un bâtiment, un arbre ou une route.
Le chemin vers la piste est tracé par js/trafic.js (herbe, bandes). Usage : petits.py <dossier de cache> [OACI ...]"""
import sys, os, json, math, urllib.request
from concurrent.futures import ThreadPoolExecutor
import mapbox_vector_tile as mvt, shapely
from shapely import affinity
from shapely.geometry import Point, shape
from shapely.strtree import STRtree
R = 6378137; W = 2 * math.pi * R; MX = lambda lo: math.radians(lo) * R; MY = lambda la: R * math.log(math.tan(math.pi / 4 + math.radians(la) / 2)); cache = sys.argv[1]; only = sys.argv[2:]; os.makedirs(cache, exist_ok=True)
def tile(x, y):
    p = f'{cache}/{x}_{y}.pbf'
    if not os.path.exists(p):
        d = None
        for t in range(4):
            try: d = urllib.request.urlopen(f'https://data.geopf.fr/tms/1.0.0/BDTOPO/15/{x}/{y}.pbf', timeout=40).read(); break
            except urllib.error.HTTPError as e:
                if e.code == 404: d = b''; break
            except Exception: pass
        if d is None: raise SystemExit(f'tuile {x} {y} illisible')
        open(p, 'wb').write(d)
    return open(p, 'rb').read()
def carte(ax, ay, s, r): # bâtiments, puis obstacles (bois, routes, eau), en mètres autour du terrain : X est, Z sud
    S = W / 32768; B, O = [], []; i0, i1 = int((ax - r / s + W / 2) // S), int((ax + r / s + W / 2) // S); j0, j1 = int((W / 2 - ay - r / s) // S), int((W / 2 - ay + r / s) // S); T = [(i, j) for i in range(i0, i1 + 1) for j in range(j0, j1 + 1)]
    with ThreadPoolExecutor(8) as ex: D = list(ex.map(lambda t: tile(*t), T))
    for (i, j), d in zip(T, D):
        if not d: continue
        V = mvt.decode(d, default_options={'y_coord_down': True}); ox = i * S - W / 2; oy = W / 2 - j * S
        for nom, L in V.items():
            if nom not in ('batiment', 'zone_de_vegetation', 'troncon_de_route', 'surface_hydrographique', 'cimetiere', 'terrain_de_sport'): continue
            e = L['extent']
            for f in L['features']:
                g = affinity.affine_transform(shape(f['geometry']), [S / e * s, 0, 0, S / e * s, (ox - ax) * s, -(oy - ay) * s])
                if not g.is_valid: g = g.buffer(0)
                if g.is_empty: continue
                if nom == 'troncon_de_route': g = g.buffer(4)
                (B if nom == 'batiment' else O).append(g)
    return B, O
def fait(r):
    ident, iata, nom, ville, taille, lat, lon, elev, rws = r; ax, ay = MX(lon), MY(lat); s = 1 / math.cosh(ay / R); L = lambda lo, la: ((MX(lo) - ax) * s, -(MY(la) - ay) * s); P = [(L(w[3], w[2]), L(w[5], w[4]), w[6]) for w in rws]; q = max(P, key=lambda p: math.dist(p[0], p[1]))
    (x0, z0), (x1, z1), lar = q; l = math.hypot(x1 - x0, z1 - z0)
    if l < 300: return None
    ux, uz = (x1 - x0) / l, (z1 - z0) / l; B, O = carte(ax, ay, s, max(math.hypot(x0, z0), math.hypot(x1, z1)) + 400); TB, TO = STRtree(B) if B else None, STRtree(O) if O else None; demi = min((lar or 30) / 2, 40); PI = [shapely.geometry.LineString([a, b]).buffer(min((c or 30) / 2, 40) + 24) for a, b, c in P]
    libre = lambda x, z, m: not any(p.contains(Point(x, z)) for p in PI) and not any(T is not None and len(T.query(Point(x, z).buffer(m), predicate='intersects')) for T in (TB, TO)); best = None
    for c in (1, -1):
        for d in (demi + 42, demi + 58, demi + 80):
            for k in range(3, 18):
                u = l * k / 20; pts = []
                for n in range(8):
                    v = u + (n - 3.5) * 15; x, z = x0 + ux * v - uz * d * c, z0 + uz * v + ux * d * c
                    if 20 < v < l - 20 and libre(x, z, 9): pts.append((x, z))
                if len(pts) < 3: continue
                X, Z = x0 + ux * u - uz * d * c, z0 + uz * u + ux * d * c; h = min((b.distance(Point(X, Z)) for b in B if 60 < b.area < 6000), default=900); note = len(pts) * 12 - min(h, 900) * .6 - (d - demi)
                if not best or note > best[0]: best = (note, pts, c, h)
    if not best: return None
    _, pts, c, h = best; cap = math.degrees(math.atan2(uz * c, ux * c)) % 360 # nez vers la piste : à l'opposé du décalage (-uz c, ux c)
    n = 6 if l > 800 else 5 if l > 600 else 4; pts = pts[:n]
    return {'n': [], 'e': [], 'r': [''], 's': [[round(x * 10), round(z * 10), round(cap, 1), 4, '', -1] for x, z in pts], 'h': [], 'a': [], 'b': [], 'p': [], 'c': 0, 'est': 1}, h
if __name__ == '__main__':
    nb = 0
    for r in json.load(open('data/airports.json')):
        f = f'data/aero/{r[0]}.json'
        if only and r[0] not in only or not only and (not r[0].startswith('LF')): continue
        o = json.load(open(f)) if os.path.exists(f) else None
        if o and (o.get('est') and not only or o['c'] or len(o['s']) > 2): continue # déjà décrit par la carte
        q = fait(r)
        if not q: print(r[0], r[2], 'aucune place'); continue
        if o and not o.get('est'): o['s'] += [p for p in q[0]['s'] if all(math.hypot(p[0] - z[0], p[1] - z[1]) > 300 for z in o['s'])]; o['est'] = 1; q = (o, q[1])
        json.dump(q[0], open(f, 'w'), separators=(',', ':')); nb += 1; print(r[0], r[2], len(q[0]['s']), 'places, hangar à', round(q[1]), 'm')
    print(nb, 'terrains')
