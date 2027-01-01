#!/usr/bin/env python3
"""Antilles hors couverture de l'IGN : bâtiments, routes, plans d'eau, bois et aérodromes au format de la BD TOPO.

Sources : Overture Maps (OpenStreetMap, Google Open Buildings, Microsoft), ESA WorldCover 2021 pour les bois.
Usage : python3 tools/antilles/topo.py <dossier des .parquet> [île ...]
Écrit data/antilles/topo/<x>-<y>.gz : une tuile de niveau 12 par fichier, 64 longueurs u32 puis 64 tuiles vectorielles de niveau 15."""
import gzip, json, math, os, struct, sys, warnings, zlib
from concurrent.futures import ProcessPoolExecutor
import numpy as np, pyarrow.parquet as pq, shapely, mapbox_vector_tile as mvt
from shapely import affinity
from shapely.geometry import box, shape, mapping
from shapely.strtree import STRtree
from scipy.ndimage import gaussian_filter, label
warnings.filterwarnings('ignore')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from iles import B, TOPO, trous
ICI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
W = 2 * math.pi * 6378137; N = 32768; S = W / N; E = 4096; BORD = 80
MX = lambda lo: math.radians(lo) * 6378137; MY = lambda la: 6378137 * np.log(np.tan(math.pi / 4 + np.radians(la) / 2))
TX = lambda lo: (lo / 360 + .5) * N; TY = lambda la: (.5 - MY(la) / W) * N

ROUTES = {'motorway': ('Type autoroutier', 12, 4, 1), 'trunk': ('Route à 1 chaussée', 8, 2, 1), 'primary': ('Route à 1 chaussée', 7.5, 2, 2), 'secondary': ('Route à 1 chaussée', 6.5, 2, 3), 'tertiary': ('Route à 1 chaussée', 6, 2, 4),
          'unclassified': ('Route à 1 chaussée', 5, 2, 5), 'residential': ('Route à 1 chaussée', 4.5, 2, 5), 'living_street': ('Route à 1 chaussée', 4.5, 1, 5), 'service': ('Route à 1 chaussée', 3.5, 1, 6), 'track': ('Chemin', 3, 1, 6), 'footway': ('Sentier', 1, 1, 6), 'path': ('Sentier', 1, 1, 6)}
USAGE = {'residential': 'Résidentiel', 'commercial': 'Commercial et services', 'industrial': 'Industriel', 'agricultural': 'Agricole', 'religious': 'Religieux', 'education': 'Commercial et services', 'medical': 'Commercial et services', 'civic': 'Commercial et services', 'service': 'Annexe', 'outbuilding': 'Annexe', 'transportation': 'Commercial et services', 'entertainment': 'Commercial et services', 'military': 'Indifférencié'}

def lire(D, nom, b, cols):
    t = pq.read_table(f'{D}/{nom}.parquet', columns=['geometry', 'bbox', *cols]); L = []
    for r in t.to_pylist():
        q = r['bbox']
        if q['xmin'] < b[2] and q['xmax'] > b[0] and q['ymin'] < b[3] and q['ymax'] > b[1]: L.append(r)
    G = shapely.from_wkb([r['geometry'] for r in L]); return L, [g if g.is_valid else shapely.make_valid(g) for g in shapely.transform(G, lambda c: np.stack([MX(c[:, 0]) if False else np.radians(c[:, 0]) * 6378137, MY(c[:, 1])], 1))]

def hauteur(r, aire, alea):
    if r['height']: return round(min(120, max(2.5, float(r['height']))), 1)
    if r['num_floors']: return round(min(30, r['num_floors']) * 3 + 1.2, 1)
    s, c = r['subtype'], r['class']
    if s in ('outbuilding', 'service') or aire < 22: return round(2.4 + alea * .7, 1)
    if s == 'religious': return round(7 + alea * 3, 1)
    if s == 'industrial' or c in ('warehouse', 'hangar', 'industrial'): return round(6.5 + alea * 3, 1)
    if c in ('hotel', 'apartments'): return round(8 + alea * 4, 1)
    if s in ('commercial', 'education', 'medical', 'civic') or aire > 700: return round((4.6 if aire < 600 else 6.2) + alea * 3.2, 1)
    if aire > 230: return round((3.6 if alea < .35 else 6.4) + alea * .9, 1)
    return round((3.1 if alea < .74 else 5.2) + alea * .9, 1)   # case de plain-pied, parfois un étage

def ile(a):
    D, k = a; import rasterio; from rasterio.features import shapes, rasterize; from rasterio.transform import Affine; from rasterio.vrt import WarpedVRT; from rasterio.enums import Resampling
    os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY='4'); b = B[k]; bm = [b[0] - .01, b[1] - .01, b[2] + .01, b[3] + .01]
    bat, gb = lire(D, 'building', bm, ['subtype', 'class', 'height', 'num_floors', 'is_underground', 'roof_material']); seg, gs = lire(D, 'segment', bm, ['subtype', 'class', 'subclass', 'road_surface', 'road_flags', 'level_rules', 'access_restrictions'])
    eau, ge = lire(D, 'water', bm, ['subtype', 'class', 'is_intermittent']); inf, gi = lire(D, 'infrastructure', bm, ['subtype', 'class', 'surface', 'source_tags']); us, gu = lire(D, 'land_use', bm, ['subtype', 'class'])
    F = []   # couche, propriétés, géométrie Mercator
    pistes = [g for r, g in zip(inf, gi) if r['class'] == 'runway']; aeros = [g for r, g in zip(inf, gi) if r['subtype'] == 'airport' and 'airport' in (r['class'] or '') and g.area > 0]
    sc = math.cos(math.radians((b[1] + b[3]) / 2))
    for r, g in zip(bat, gb):
        if r['is_underground'] or g.area <= 0: continue
        m = g.area * sc * sc; c = g.centroid; h = abs(math.sin(c.x * 12.9898 + c.y * 78.233) * 43758.5453) % 1; s, cl = r['subtype'], r['class']
        nat = 'Industriel, agricole ou commercial' if s == 'industrial' or cl in ('warehouse', 'hangar', 'supermarket', 'retail') or (s is None and m > 1500) else 'Eglise' if s == 'religious' and False else 'Indifférenciée'
        if cl == 'hangar': s = 'industrial'
        F.append(('batiment', {'nature': nat, 'usage_1': USAGE.get(s) or ('Industriel' if m > 1500 else 'Résidentiel'), 'hauteur': hauteur(r, m, h), **({'nombre_d_etages': int(r['num_floors'])} if r['num_floors'] else {})}, g))
    for r, g in zip(seg, gs):
        q = ROUTES.get(r['class'])
        if r['subtype'] != 'road' or not q: continue
        fl = [v for f in r['road_flags'] or [] for v in f['values'] or []]; niv = max([v['value'] for v in r['level_rules'] or []] or [0], key=abs)
        if 'is_tunnel' in fl: niv = -1
        elif 'is_bridge' in fl: niv = 1
        sur = [v['value'] for v in r['road_surface'] or []]; nat = q[0]
        if nat == 'Route à 1 chaussée' and any(v in ('unpaved', 'gravel', 'dirt') for v in sur): nat = 'Route empierrée'
        one = any(x.get('access_type') == 'denied' and (x.get('when') or {}).get('heading') == 'backward' for x in r['access_restrictions'] or [])
        F.append(('troncon_de_route', {'nature': nat, 'largeur_de_chaussee': q[1], 'nombre_de_voies': q[2], 'importance': str(q[3]), 'sens_de_circulation': 'Sens direct' if one else 'Double sens', 'position_par_rapport_au_sol': str(niv)}, g))
    for r, g in zip(eau, ge):
        if r['subtype'] in ('ocean', 'physical', 'spring') or g.area <= 0 or g.area * sc * sc < (30 if r['class'] == 'swimming_pool' else 200): continue
        F.append(('surface_hydrographique', {'nature': 'Plan d\'eau', 'persistance': 'Intermittent' if r['is_intermittent'] else 'Permanent'}, g))
    LARGE = {'A': 7.5, 'B': 10.5, 'C': 15, 'D': 18, 'E': 23, 'F': 25}
    for r, g in zip(inf, gi):
        c = r['class']; tg = dict(r['source_tags'] or [])
        if c in ('taxiway', 'taxilane', 'apron', 'runway', 'stopway', 'helipad'):
            if g.length <= 0: continue
            if g.area <= 0:
                try: w = float(str(tg.get('width', '')).split()[0])
                except Exception: w = 0
                g = g.buffer(max(w, 0) / 2 / sc or (15 if c == 'runway' else 8) / sc, cap_style='flat' if c == 'runway' else 'round', join_style='round')
            if tg.get('surface') in ('grass', 'dirt', 'ground', 'sand'): continue
            F.append(('piste_d_aerodrome', {'nature': 'Piste en dur'}, g))
        elif c in ('airport', 'international_airport', 'regional_airport', 'private_airport') and g.area > 0: F.append(('aerodrome', {'nature': 'Aérodrome'}, g))
        elif c == 'parking' and g.area > 0: F.append(('equipement_de_transport', {'nature': 'Parking'}, g))
        elif c == 'storage_tank' and g.area > 0: F.append(('reservoir', {'nature': 'Réservoir industriel', 'hauteur': 8}, g))
    for r, g in zip(us, gu):
        if r['class'] in ('airport', 'aerodrome') and g.area > 0: F.append(('aerodrome', {'nature': 'Aérodrome'}, g))
    T = STRtree([q[2] for q in F]); x0, x1 = int(TX(b[0])), int(TX(b[2])); y0, y1 = int(TY(b[3])), int(TY(b[1])); out = {}; P = 256
    wc = {}   # bois : WorldCover, classes 10 (arbres) et 95 (mangrove)
    X0, Y0 = x0 * S - W / 2, W / 2 - y0 * S; w, h = (x1 - x0 + 1) * P, (y1 - y0 + 1) * P; M = np.zeros((h, w), np.uint8)
    for la in {int(b[1] // 3 * 3), int(b[3] // 3 * 3)}:
        for lo in {int(b[0] // 3 * 3), int(b[2] // 3 * 3)}:
            try:
                with rasterio.open(f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{la:02d}W{-lo:03d}_Map.tif') as d, WarpedVRT(d, crs='EPSG:3857', transform=Affine(S / P, 0, X0, 0, -S / P, Y0), width=w, height=h, resampling=Resampling.nearest) as v: M = np.maximum(M, v.read(1))
            except rasterio.errors.RasterioIOError: pass
    A = gaussian_filter(((M == 10) | (M == 95)).astype(np.float32), 1.6) > .5; dur = np.zeros((h, w), np.uint8); tr = Affine(S / P, 0, X0, 0, -S / P, Y0)
    O = [q[2].buffer(3 / sc) for q in F if q[0] in ('batiment', 'piste_d_aerodrome', 'reservoir', 'surface_hydrographique')] + [q[2].buffer((q[1]['largeur_de_chaussee'] / 2 + 1.5) / sc) for q in F if q[0] == 'troncon_de_route' and q[1]['nature'] not in ('Sentier',)] + [g.buffer(60) for g in pistes]
    if O: rasterize([(o, 1) for o in O], out=dur, transform=tr)
    A &= dur == 0; l, n = label(A); t = np.bincount(l.ravel()); A &= t[l] >= 8
    terre = np.isin(M, (10, 20, 30, 40, 50, 60, 90, 95)); nb = 0
    for ty in range(y0, y1 + 1):
        for tx in range(x0, x1 + 1):
            if not trous(tx + .5, ty + .5, 15): continue
            j, i = (ty - y0) * P, (tx - x0) * P; ox, oy = tx * S - W / 2, W / 2 - ty * S; C = {}; k2 = E / S
            for q in T.query(box(ox - S * .02, oy - S * 1.02, ox + S * 1.02, oy + S * .02)):
                L, p, g = F[q]; g = affinity.affine_transform(g, [k2, 0, 0, -k2, -ox * k2, oy * k2]); g = shapely.clip_by_rect(g, -BORD, -BORD, E + BORD, E + BORD)
                if g.is_empty: continue
                C.setdefault(L, []).append({'geometry': g, 'properties': p})
            a = A[j:j + P, i:i + P]
            if a.any():
                for g, v in shapes(a.astype(np.uint8), mask=a, connectivity=4):
                    g = shape(g).simplify(1.1); g = affinity.scale(g, E / P, E / P, origin=(0, 0))
                    if g.is_valid and g.area > 0: C.setdefault('zone_de_vegetation', []).append({'geometry': g, 'properties': {'nature': 'Forêt fermée de feuillus'}})
            if not C: continue
            out[(tx, ty)] = mvt.encode([{'name': L, 'features': f} for L, f in C.items()], default_options={'y_coord_down': True, 'extents': E, 'on_invalid_geometry': mvt.encoder.on_invalid_geometry_make_valid}); nb += len(C.get('batiment', []))
    print(k, len(bat), 'bâtiments,', len(out), 'tuiles,', sum(map(len, out.values())) // 1024, 'Ko', flush=True); return out

if __name__ == '__main__':
    D = sys.argv[1]; K = sys.argv[2:] or TOPO; R = {}
    with ProcessPoolExecutor(2) as ex:
        for o in ex.map(ile, [(D, k) for k in K]): R.update({k: v for k, v in o.items() if len(v) > len(R.get(k, b''))})
    os.makedirs(ICI + '/data/antilles/topo', exist_ok=True); G = {}
    for (x, y), v in R.items(): G.setdefault((x >> 3, y >> 3), {})[(y & 7) * 8 + (x & 7)] = v
    tot = 0
    for (x, y), v in G.items():
        b = b''.join([struct.pack('<64I', *[len(v.get(i, b'')) for i in range(64)]), *[v.get(i, b'') for i in range(64)]]); z = gzip.compress(b, 9, mtime=0); open(f'{ICI}/data/antilles/topo/{x}-{y}.gz', 'wb').write(z); tot += len(z)
    print(len(G), 'paquets,', tot // 1024, 'Ko')
