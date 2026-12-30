"""Fabrique data/aero/<OACI>.json : voies de circulation, postes, points d'attente, feux bleus et panneaux.
Sources : OpenStreetMap (via Overture Maps, thème base, sous-type airport) et bâtiments de la BD TOPO (IGN).
Usage : aerodromes.py <aero.parquet> <dossier de cache> [OACI ...]"""
import sys, os, json, math, re, random, urllib.request, collections
from concurrent.futures import ThreadPoolExecutor
import pyarrow.parquet as pq, shapely, mapbox_vector_tile as mvt
from shapely.geometry import LineString, Point, Polygon, box
from shapely.strtree import STRtree
from shapely.ops import unary_union
from shapely import affinity
import sys as _s, os as _o; _s.path.insert(0, _o.path.join(_o.path.dirname(_o.path.abspath(__file__)), 'antilles')); import local # tuiles des Antilles
R = 6378137; W = 2 * math.pi * R; MX = lambda lo: math.radians(lo) * R; MY = lambda la: R * math.log(math.tan(math.pi / 4 + math.radians(la) / 2)); SC = lambda y: 1 / math.cosh(y / R)
src, cache, only = sys.argv[1], sys.argv[2], sys.argv[3:]; os.makedirs(cache, exist_ok=True); os.makedirs('data/aero', exist_ok=True)
APS = [r for r in json.load(open('data/airports.json'))]; F = pq.read_table(src, columns=['geometry', 'class', 'names', 'source_tags', 'bbox', 'surface']).to_pylist()
C = 20000; cells = collections.defaultdict(list)
for f in F:
    b = f['bbox']; f['tags'] = dict(f['source_tags'] or []); f['c'] = (MX((b['xmin'] + b['xmax']) / 2), MY((b['ymin'] + b['ymax']) / 2)); cells[(int(f['c'][0] // C), int(f['c'][1] // C))].append(f)

def tile(x, y):
    d = local.topo(x, y)
    if d is not None: return d
    p = f'{cache}/{x}_{y}.pbf'
    if not os.path.exists(p):
        for t in range(4):
            try: d = urllib.request.urlopen(f'https://data.geopf.fr/tms/1.0.0/BDTOPO/15/{x}/{y}.pbf', timeout=40).read(); break
            except urllib.error.HTTPError as e:
                d = b''
                if e.code == 404: break
            except Exception: d = b''
        open(p, 'wb').write(d)
    return open(p, 'rb').read()

def batis(ax, ay, s, x0, z0, x1, z1): # bâtiments en repère local
    S = W / 32768; X = lambda v: ax + v / s; out, aire, gare = [], [], []; i0, i1 = int((X(x0) + W / 2) // S), int((X(x1) + W / 2) // S); j0, j1 = int((W / 2 - (ay - z0 / s)) // S), int((W / 2 - (ay - z1 / s)) // S)
    T = [(i, j) for i in range(i0, i1 + 1) for j in range(j0, j1 + 1)]
    with ThreadPoolExecutor(8) as ex: D = list(ex.map(lambda t: tile(*t), T))
    for (i, j), d in zip(T, D):
        if not d: continue
        V = mvt.decode(d, default_options={'y_coord_down': True}); ox = i * S - W / 2; oy = W / 2 - j * S
        for nom, dest in (('batiment', out), ('piste_d_aerodrome', aire), ('equipement_de_transport', gare)):
            L = V.get(nom)
            if not L: continue
            e = L['extent']
            for f in L['features']:
                q = f['properties']
                if nom == 'piste_d_aerodrome' and 'dur' not in q.get('nature', '').lower() or nom == 'equipement_de_transport' and not q.get('nature', '').startswith('Aérogare'): continue
                g = shapely.geometry.shape(f['geometry']); g = affinity.affine_transform(g, [S / e * s, 0, 0, S / e * s, (ox - ax) * s, -(oy - ay) * s])
                if g.is_valid and g.geom_type.endswith('Polygon'): dest.append(g)
    return out, unary_union(aire) if aire else Polygon(), gare

SPAN = [65, 36, 26.3, 12.9, 8.8]; LEN = [67, 38, 24.5, 10.8, 7]  # A350, A320, Falcon 8X, TBM 930, DR400
def shape(k, x, z, h, m=0): # emprise au sol simplifiée : fuselage et ailes ; (x, z) = roulette de nez
    b, l = SPAN[k] / 2 + m, LEN[k]; P = [(-l * .05 - m, 0), (0, 3 + m), (l * .3, l * .06 + m), (l * .62, b), (l * .75 + m, b), (l * .62, l * .06 + m), (l * .95 + m, l * .17 + m)]; P += [(a, -c) for a, c in P[::-1]]
    r = math.radians(h); s, c = math.sin(r), math.cos(r); return Polygon([(x - s * a + c * e, z + c * a + s * e) for a, e in P])

def build(r):
    ident, iata, name, city, size, lat, lon, elev, rws = r; ax, ay = MX(lon), MY(lat); s = SC(ay); L = lambda lo, la: ((MX(lo) - ax) * s, -(MY(la) - ay) * s); rnd = random.Random(ident)
    RW = [(L(w[3], w[2]), L(w[5], w[4]), w[6], w[7], w[0], w[1], w[8], w[11], w[12]) for w in rws]; xs = [p[i][0] for p in RW for i in (0, 1)]; zs = [p[i][1] for p in RW for i in (0, 1)]; M = 1500; bb = (min(xs) - M, min(zs) - M, max(xs) + M, max(zs) + M)
    near = [f for i in (-1, 0, 1) for j in (-1, 0, 1) for f in cells.get((int(ax // C) + i, int(ay // C) + j), []) if bb[0] < (f['c'][0] - ax) * s < bb[2] and bb[1] < -(f['c'][1] - ay) * s < bb[3]]
    def geo(f): return shapely.transform(shapely.from_wkb(f['geometry']), lambda a: shapely.numpy.array([L(x, y) for x, y in a]) if False else __import__('numpy').array([L(x, y) for x, y in a]))
    nodes, idx, edges, refs, ew = [], {}, [], [], []; ref = lambda t: refs.index(t) if t in refs else (refs.append(t) or len(refs) - 1)
    def node(p):
        k = (round(p[0], 1), round(p[1], 1))
        if k not in idx: idx[k] = len(nodes); nodes.append(p)
        return idx[k]
    hard = any(w[3] == 'H' for w in RW); lines = []
    for f in near:
        if f['class'] not in ('taxiway', 'taxilane') or f['tags'].get('surface') in ('grass', 'ground', 'dirt', 'unpaved'): continue
        g = geo(f); q = (f['tags'].get('ref') or '').split(';')[0].strip().upper(); q = q if re.fullmatch(r'[A-Z]{1,3}\d{0,3}', q) else ''
        for l in getattr(g, 'geoms', [g]):
            if l.geom_type != 'LineString' or l.length < 1: continue
            c = list(l.coords); lines.append(l); e = ref(q)
            for a, b in zip(c, c[1:]):
                i, j = node(a), node(b)
                if i != j: edges.append((i, j, e))
    aprons = [g for f in near if f['class'] == 'apron' for g in [geo(f)] if g.is_valid and g.geom_type in ('Polygon', 'MultiPolygon')]; AP = unary_union(aprons) if aprons else Polygon()
    if not edges and AP.is_empty: return None
    far, TX, gare = batis(ax, ay, s, bb[0] + 300, bb[1] + 300, bb[2] - 300, bb[3] - 300); BT = STRtree(far) if far else None
    libre = lambda g, m: BT is None or not any(far[i].distance(g) < m for i in BT.query(g.buffer(m)))
    # pistes : (u le long, d de l'axe)
    def uv(k, p): (x0, z0), (x1, z1) = RW[k][0], RW[k][1]; l = math.hypot(x1 - x0, z1 - z0); dx, dz = (x1 - x0) / l, (z1 - z0) / l; return (p[0] - x0) * dx + (p[1] - z0) * dz, (p[1] - z0) * dx - (p[0] - x0) * dz, l
    adj = collections.defaultdict(list)
    for i, j, e in edges: adj[i].append((j, e)); adj[j].append((i, e))
    dist = lambda i, j: math.dist(nodes[i], nodes[j]); onrw = {}
    for n, p in enumerate(nodes):
        for k, w in enumerate(RW):
            u, d, l = uv(k, p)
            if -30 < u < l + 30 and abs(d) < w[2] / 2 + 2: onrw[n] = (k, u, d); break
    # accès : chaînes qui partent de la piste ; point d'attente à la distance réglementaire
    # un accès peut s'arrêter au bord : on garde le noeud le plus proche de l'axe de chaque branche
    holds, acc = [], []; DH = lambda k: 90 if math.dist(RW[k][0], RW[k][1]) > 1500 and RW[k][3] == 'H' else 50 if RW[k][3] == 'H' else 35
    def acces(DH, only=None):
        for n, (k, u, d) in sorted(onrw.items(), key=lambda t: RW[t[1][0]][3] != 'H'):  # les pistes en dur d'abord : leur point d'attente vaut pour l'herbe voisine
            if only is not None and k != only: continue
            for m, e in adj[n]:
                if m in onrw and abs(uv(k, nodes[m])[1]) <= abs(d) + 1: continue
                if m in onrw and not (RW[k][3] == 'H' and RW[onrw[m][0]][3] != 'H'): continue  # une bande en herbe le long d'une piste en dur se traverse
                a, b, q, seen, D, ok, length = n, m, e, {n}, DH(k), None, 0
                for _ in range(200):
                    da, db = abs(uv(k, nodes[a])[1]), abs(uv(k, nodes[b])[1]); length += dist(a, b)
                    if db >= D and b not in onrw: t = 1 if a in onrw and a != n else (D - da) / max(db - da, .1); ok = [nodes[a][i] + (nodes[b][i] - nodes[a][i]) * max(0, min(1, t)) for i in (0, 1)]; hd = math.degrees(math.atan2(nodes[a][0] - nodes[b][0], -(nodes[a][1] - nodes[b][1]))) % 360; break
                    nx = [(j, w) for j, w in adj[b] if j not in seen and j != a and abs(uv(k, nodes[j])[1]) > db - 3]
                    if not nx or length > 500: break
                    dr = math.atan2(nodes[b][1] - nodes[a][1], nodes[b][0] - nodes[a][0]); nx.sort(key=lambda t: abs((math.atan2(nodes[t[0]][1] - nodes[b][1], nodes[t[0]][0] - nodes[b][0]) - dr + math.pi) % (2 * math.pi) - math.pi)); seen.add(b); a, (b, q2) = b, nx[0]; q = q2 if refs[q2] else q
                if ok and not any(math.dist(ok, h[0]) < 12 for h in holds): holds.append((ok, hd, k, u, q, a, b))
                if ok: acc.append((n, k, u))
    acces(DH)
    for k, w in enumerate(RW): # piste en dur sans accès : point d'attente plus près du bord, ou voie dessinée jusqu'à la piste
        if w[3] != 'H' or not edges or any(x[1] == k for x in acc): continue
        pres = lambda q: w[2] / 2 + 14
        acces(pres, k)
        if any(x[1] == k for x in acc): continue
        c = []
        for n in range(len(nodes)):
            u, d, l = uv(k, nodes[n])
            if n in onrw or not adj[n] or not -60 < u < l + 60 or abs(d) > w[2] / 2 + 130: continue
            t = max(8, min(l - 8, u)) / l; P = [w[0][i] + (w[1][i] - w[0][i]) * t for i in (0, 1)]; g = LineString([nodes[n], P])
            if libre(g, 5): c.append((g.length + (0 if len(adj[n]) == 1 else 25), n, P))
        if not c: continue
        _, n, P = min(c); m = node(P); e = ref(''); edges.append((n, m, e)); adj[n].append((m, e)); adj[m].append((n, e)); onrw[m] = (k, uv(k, P)[0], 0); lines.append(LineString([nodes[n], P])); acces(pres, k)
    # postes : extrémités libres des lignes, loin des pistes
    deg = {n: len({j for j, _ in adj[n]}) for n in adj}; LT = STRtree(lines) if lines else None; stands = []; gates = [(geo(f), f['tags'].get('ref', '')) for f in near if f['class'] == 'airport_gate']
    lim = lambda p, D: all(abs(uv(k, p)[1]) > D or not -200 < uv(k, p)[0] < uv(k, p)[2] + 200 for k in range(len(RW))); com = bool(iata) and size >= 1 and max(math.dist(w[0], w[1]) for w in RW if w[3] == 'H') > 1600 if hard else False
    cand = []
    for n in adj:
        if deg[n] != 1 or n in onrw or not lim(nodes[n], 75): continue
        path, a, b, l = [n], n, adj[n][0][0], 0
        while True:
            l += dist(a, b); path.append(b)
            if deg[b] != 2 or l > 250: break
            c = [j for j, _ in adj[b] if j != a]
            if not c: break
            a, b = b, c[0]
        if l < 9 or b in onrw: continue
        # direction finale prise sur 12 m
        t = 0; p1 = nodes[path[1]]
        for i in range(1, len(path)):
            t += dist(path[i - 1], path[i]); p1 = nodes[path[i]]
            if t > 12: break
        p = nodes[n]; h = math.degrees(math.atan2(p[0] - p1[0], -(p[1] - p1[1]))) % 360; q = min(gates, key=lambda g: g[0].distance(Point(p)), default=None); q = q[1] if q and q[0].distance(Point(p)) < 45 else ''; cand.append((p, h, l, q, n))
    rnd.shuffle(cand); cand.sort(key=lambda c: -bool(c[3])); taken = []; TK = []
    for p, h, l, q, n in cand:
        inside = AP.is_empty or AP.buffer(12).contains(Point(p)); sizes = ([0, 1] if rnd.random() < (.45 if size == 2 else .1) and l > 45 else [1]) if com and l > 24 else []; sizes = sizes + [2, 3, 4]
        if not inside: sizes = [x for x in sizes if x > 1]
        for k in sizes:
            if l < LEN[k] * .55 and k < 3: continue
            nose = p; g = shape(k, *nose, h, 1.5 if k > 2 else 3)
            if not libre(g, 1): # avance trop loin : on recule un peu
                bk = 8; r_ = math.radians(h); nose = (p[0] - math.sin(r_) * bk, p[1] + math.cos(r_) * bk); g = shape(k, *nose, h, 1.5 if k > 2 else 3)
                if not libre(g, 1): continue
            if any(t.intersects(g) for t in TK): continue
            # ne pas barrer une autre voie
            own = Point(p).buffer(l + 2); bad = 0
            for i in LT.query(g):
                x = lines[i].intersection(shape(k, *nose, h, 0)); bad += 0 if x.is_empty else sum(1 for a in ([lines[i].coords[0], lines[i].coords[-1]]) if 0) or (x.length if x.distance(LineString([nose, (nose[0] - math.sin(math.radians(h)) * LEN[k], nose[1] + math.cos(math.radians(h)) * LEN[k])])) > 2 else 0)
            if bad > SPAN[k] * .3: continue
            TK.append(g); stands.append((nose, h, k, q, n)); break
    # postes au contact des aérogares : nez vers la façade, le long de chaque mur
    if com and LT is not None:
        GP = [g[0] for g in gates]; bld = unary_union([g for g in far if any(g.distance(p) < 40 for p in GP) or any(q.intersects(g) and q.intersection(g).area > .4 * g.area for q in gare)]); TXb = TX.buffer(2); walls = []
        for poly in getattr(bld.buffer(3).buffer(-3), 'geoms', [bld.buffer(3).buffer(-3)]) if not bld.is_empty else []:
            if poly.geom_type == 'Polygon' and poly.area > 900: walls.append(poly.exterior.simplify(3))
        for ring in walls:
            u, T_ = 8, ring.length; sens = 1 if ring.is_ccw else -1
            while u < T_:
                a, b = ring.interpolate(max(0, u - 6)), ring.interpolate(min(T_, u + 6)); t = math.atan2(b.y - a.y, b.x - a.x); c = ring.interpolate(u); nx, nz = math.sin(t) * sens, -math.cos(t) * sens; ok = False; h = math.degrees(math.atan2(-nx, nz)) % 360
                for k in ([0, 1] if rnd.random() < (.3 if size == 2 else .06) else [1]):
                    for gap in (9, 15, 22):
                        p = (c.x + nx * gap, c.y + nz * gap); g = shape(k, *p, h, 2.5)
                        if not libre(g, 1) or not TXb.contains(g) or any(t_.intersects(g) for t_ in TK) or not lim(p, 110): continue
                        if any(lines[i].distance(g) < (12 if k else 20) for i in LT.query(g.buffer(20))): continue
                        P1 = (p[0] + nx * (LEN[k] + 14), p[1] + nz * (LEN[k] + 14)); near_ = LT.query_nearest(Point(P1)); d_ = lines[near_[0]].distance(Point(P1))
                        if d_ > 220 or any(t_.intersects(LineString([p, P1]).buffer(2)) for t_ in TK): continue
                        q = lines[near_[0]].interpolate(lines[near_[0]].project(Point(P1))); q = (q.x, q.y)
                        if not libre(LineString([p, P1, q]).buffer(3), 1): continue
                        gt = min(gates, key=lambda x: x[0].distance(Point(p)), default=None); gt = gt[1] if gt and gt[0].distance(Point(p)) < 60 else ''
                        # raccord au réseau : le segment le plus proche est coupé en deux
                        e_ = min(range(len(edges)), key=lambda i: LineString([nodes[edges[i][0]], nodes[edges[i][1]]]).distance(Point(q)) if abs(nodes[edges[i][0]][0] - q[0]) + abs(nodes[edges[i][1]][0] - q[0]) < 1500 else 1e9); i, j, w_ = edges[e_]; m_ = node(q); n0, n1 = node(p), node(P1)
                        if m_ not in (i, j): edges[e_] = (i, m_, w_); edges.append((m_, j, w_))
                        edges.append((n0, n1, ref(''))); edges.append((n1, m_, ref(''))); TK.append(g); stands.append((p, h, k, gt, n0)); ok = True; break
                    if ok: break
                u += (SPAN[k] * .55 + 18) if ok else 6
    adj = collections.defaultdict(list)
    for i, j, e in edges: adj[i].append((j, e)); adj[j].append((i, e))
    deg = {n: len({j for j, _ in adj[n]}) for n in adj}
    # aviation légère : rangées sur les parkings sans lignes
    GA = []; ntot = 0; mx = 26 if size else 14; TB = [l.buffer(8) for l in lines]; TT = STRtree(TB) if TB else None
    if 'Air Base' not in name:
        for g in sorted(aprons, key=lambda g: g.area):
            for poly in getattr(g, 'geoms', [g]):
                if poly.area < 350 or poly.area > 60000 or ntot >= mx: continue
                rect = poly.minimum_rotated_rectangle; c = list(rect.exterior.coords); e = max(range(4), key=lambda i: math.dist(c[i], c[i + 1])); ang = math.atan2(c[e + 1][1] - c[e][1], c[e + 1][0] - c[e][0]); o = c[e]; l = math.dist(c[e], c[e + 1]); w = rect.area / max(l, 1); sg = 1 if rect.contains(Point(o[0] + math.cos(ang) * l / 2 - math.sin(ang) * w / 2, o[1] + math.sin(ang) * l / 2 + math.cos(ang) * w / 2)) else -1; row = 0; v = 7
                while v < w - 6 and ntot < mx:
                    u = 7
                    while u < l - 6 and ntot < mx:
                        k = 3 if rnd.random() < .22 else 4; x = o[0] + math.cos(ang) * u - math.sin(ang) * v * sg; z = o[1] + math.sin(ang) * u + math.cos(ang) * v * sg; h = (math.degrees(ang) + (180 if row % 2 else 0) + rnd.uniform(-4, 4)) % 360; q = shape(k, x, z, h, 1)
                        if rnd.random() < .72 and poly.contains(q) and lim((x, z), 45) and libre(q, 3) and not any(t.intersects(q) for t in TK) and not (TT and any(TB[i].intersects(q) for i in TT.query(q))): TK.append(q); GA.append(((x, z), h, k, '', -1)); ntot += 1; u += SPAN[k] + 2.5
                        else: u += 5
                    v += 19; row += 1
    # feux bleus : bords des voies, hors pistes, hors aires de trafic et hors croisements
    blue = []; lit = any(w[6] and w[3] == 'H' for w in RW)
    if lit and lines:
        hw = 11.5 if com and size == 2 else 9 if com else 6; U = unary_union([l.buffer(hw - .4) for l in lines]); RP = unary_union([LineString([w[0], w[1]]).buffer(w[2] / 2 + 4) for w in RW]); inner = AP.buffer(-6) if not AP.is_empty else AP; ring = U.boundary.difference(RP).difference(inner); step = 45 if com else 30
        for l in getattr(ring, 'geoms', [ring]):
            if l.geom_type != 'LineString' or l.length < 8: continue
            st = max(1, round(l.length / step))
            for i in range(st): blue.append(l.interpolate((i + .5) / st, normalized=True).coords[0])
        bord = TX.boundary; ST = STRtree(TK) if TK else None; blue = [p for p in blue if libre(Point(p), 2) and (TX.is_empty or not TX.contains(Point(p)) or bord.distance(Point(p)) < 9 or not (ST and len(ST.query(Point(p).buffer(110))))) and not (ST and any(TK[i].distance(Point(p)) < 3 for i in ST.query(Point(p).buffer(3))))]
    # panneaux : piste (rouge) au point d'attente, voies (jaune) aux croisements
    sign = []; off = (15 if com else 9.5)
    used = lambda p: any(math.dist(p, q[:2]) < 14 for q in sign); clear = lambda p: libre(Point(p), 3) and all(lines[i].distance(Point(p)) > off - 4 for i in LT.query(Point(p).buffer(off))) and lim(p, 28)
    for (p, h, k, u, q, a, b) in holds:
        if RW[k][3] != 'H': continue
        l = uv(k, p)[2]; nm = f'{RW[k][4]}-{RW[k][5]}'; right = (RW[k][0], RW[k][1]); r_ = math.radians(h); left = (math.sin(r_) * (right[1][1] - right[0][1]) - (-math.cos(r_)) * (right[1][0] - right[0][0])) # sens de lecture du panneau : QFU de gauche à gauche
        cr = math.sin(r_) * (right[1][1] - right[0][1]) + math.cos(r_) * (right[1][0] - right[0][0]); nm = nm if cr > 0 else f'{RW[k][5]}-{RW[k][4]}'
        if u < l * .06: nm = RW[k][4]
        elif u > l * .94: nm = RW[k][5]
        for sd in (-1, 1):
            t = (p[0] + math.cos(r_) * off * sd, p[1] + math.sin(r_) * off * sd)
            if clear(t) and not used(t): sign.append((*t, h, refs[q], nm, 1))
    if com:
        for n in adj:
            es = {e for _, e in adj[n] if refs[e]}
            if deg[n] < 3 or len(es) < 2 or n in onrw: continue
            for j, e in adj[n]:
                if not refs[e] or dist(n, j) < 1: continue
                d = math.atan2(nodes[n][1] - nodes[j][1], nodes[n][0] - nodes[j][0]); h = (math.degrees(d) + 90) % 360; bk = 32; t = (nodes[n][0] - math.cos(d) * bk + math.sin(d) * off, nodes[n][1] - math.sin(d) * bk - math.cos(d) * off)
                if not clear(t) or used(t) or (not AP.is_empty and AP.contains(Point(t))): continue
                ar = []
                for i, x in adj[n]:
                    if i == j or not refs[x] or x == e: continue
                    a = (math.degrees(math.atan2(nodes[i][1] - nodes[n][1], nodes[i][0] - nodes[n][0]) - d) + 180) % 360 - 180; ar.append((a, refs[x]))
                ar = sorted(set((('<' if a < -25 else '>' if a > 25 else '^') + q) for a, q in ar), key='<^>'.index if 0 else lambda t: '<^>'.index(t[0]))[:3]
                if ar: sign.append((*t, h, refs[e], ' '.join(ar), 0))
    I = lambda v: round(v * 10); jd = lambda P: [I(v) for p in P for v in p]
    out = {'n': jd(nodes), 'e': [v for t in edges for v in t], 'r': refs, 's': [[I(p[0]), I(p[1]), round(h, 1), k, q, n] for p, h, k, q, n in stands + GA], 'h': [[I(p[0]), I(p[1]), round(h, 1), k, I(u), q, a, b] for p, h, k, u, q, a, b in holds], 'a': [[n, k, I(u)] for n, k, u in acc], 'b': jd(blue), 'p': [[I(x), I(z), round(h, 1), a, b, c] for x, z, h, a, b, c in sign], 'c': int(com)}
    if not (out['s'] or out['b'] or out['h']): return None
    json.dump(out, open(f'data/aero/{ident}.json', 'w'), ensure_ascii=False, separators=(',', ':')); return ident, len(nodes), len(edges), collections.Counter(k for _, _, k, _, _ in stands), len(GA), len(holds), len(blue), len(sign), os.path.getsize(f'data/aero/{ident}.json') // 1024
if __name__ == '__main__':
    from multiprocessing import Pool
    L = [r for r in APS if not only or r[0] in only]; done = []
    with Pool(4) as P:
        for q in P.imap_unordered(build, L):
            if q: done.append(q[0]); (only or len(done) % 40 == 0) and print(q, flush=True)
    if not only: json.dump(sorted(done), open('data/aero/liste.json', 'w'), separators=(',', ':')); print(len(done), 'aérodromes')
