#!/usr/bin/env python3
"""Grands ponts (95 m et plus, avec l'altitude du tablier) et tours de refroidissement des centrales, tirés de la BD TOPO de l'IGN.
Écrit data/ouvrages.json. Usage : python3 tools/ouvrages.py [dossier_de_travail]
ponts : [nom, largeur (m), x0, y0, puis dx, dy, z par point (mètres Mercator et altitude)] ; tours : [x, y, rayon, hauteur]"""
import json, math, os, re, subprocess, sys, urllib.parse
from concurrent.futures import ThreadPoolExecutor
D = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rep'; os.makedirs(D, exist_ok=True)
WFS = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&SRSNAME=EPSG:4326&TYPENAMES=BDTOPO_V3:'

def couche(nom, table, filtre, champs):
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


R = 6378137; merc = lambda lo, la: (lo * math.pi / 180 * R, math.log(math.tan(math.pi / 4 + la * math.pi / 360)) * R)
LARGEUR = {'Pont de Saint-Nazaire': 15, "Pont d'Oléron": 11, 'Pont de Tancarville': 13}
def loin(P, k): return max(range(len(P)), key=lambda i: math.dist(P[i][:2], P[k][:2]))
def long(L): return sum(math.dist(a[:2], b[:2]) for a, b in zip(L, L[1:]))
def a(L, s): # point à la distance s
    for p, q in zip(L, L[1:]):
        d = math.dist(p[:2], q[:2])
        if s <= d and d > 0: return [u + (v - u) * s / d for u, v in zip(p, q)]
        s -= d
    return list(L[-1])
ponts = []
def pont(nom, w, L, sc):
    l = long(L) * sc
    if l < (68 if w > 13 else 95) or min(p[2] for p in L) < -400: return
    n = max(2, min(60, round(l / 60))); Q = [a(L, long(L) * i / n) for i in range(n + 1)]; x0, y0 = round(Q[0][0]), round(Q[0][1])
    ponts.append([nom or '', round(w, 1), x0, y0] + [v for p in Q for v in (round(p[0] - x0), round(p[1] - y0), round(p[2], 1))])
for c, p in couche('ponts_s', 'construction_surfacique', "nature='Pont'", 'nature,toponyme'):
    r = c[0][0]
    if len(r[0]) < 3: continue
    sc = math.cos(math.radians(r[0][1])); P = [[*merc(*q[:2]), q[2]] for q in r[:-1]]; i = loin(P, 0); j = loin(P, i); i, j = min(i, j), max(i, j); A, B = P[i:j + 1], (P[j:] + P[:i + 1])[::-1]
    if len(A) < 2 or len(B) < 2: continue
    aire = abs(sum(u[0] * v[1] - v[0] * u[1] for u, v in zip([[q[0] - P[0][0], q[1] - P[0][1]] for q in P], [[q[0] - P[0][0], q[1] - P[0][1]] for q in P[1:] + P[:1]]))) / 2
    la, lb = long(A), long(B); M = [[(u + v) / 2 for u, v in zip(a(A, la * k / 60), a(B, lb * k / 60))] for k in range(61)]; w = aire / max(1, (la + lb) / 2) * sc
    if w < 60: pont(p['toponyme'], max(5, w), M, sc)
for c, p in couche('ponts_tous', 'construction_lineaire', "nature='Pont'", 'nature,toponyme'):
    n = p['toponyme']
    if len(c) < 2 or math.dist(merc(*c[0][:2]), merc(*c[-1][:2])) < 160: continue
    pont(n if n != 'Viaduc' else '', LARGEUR.get(n, 11), [[*merc(*q[:2]), q[2]] for q in c], math.cos(math.radians(c[0][1])))
def axe(p): return [(p[2] + p[i], p[3] + p[i + 1], p[i + 2]) for i in range(4, len(p), 3)]
def ecart(x, y, L): # distance au tracé et abscisse
    m, s, r = 1e9, 0, 0
    for a_, b in zip(L, L[1:]):
        dx, dy = b[0] - a_[0], b[1] - a_[1]; q = dx * dx + dy * dy or 1; t = max(0, min(1, ((x - a_[0]) * dx + (y - a_[1]) * dy) / q)); d = math.hypot(x - a_[0] - t * dx, y - a_[1] - t * dy)
        if d < m: m, s = d, r + t * math.sqrt(q)
        r += math.sqrt(q)
    return m, s
# viaducs de chemin de fer classiques : en maçonnerie, à arches (choix d'aspect ; la base ne donne pas la structure)
from collections import defaultdict
C = defaultdict(list)
for i, p in enumerate(ponts):
    L = axe(p); q = L[len(L) // 2]
    for u in (-1, 0, 1):
        for v in (-1, 0, 1): C[int(q[0] // 400) + u, int(q[1] // 400) + v].append((i, L))
genre = {}
for c, p in couche('rail', 'troncon_de_voie_ferree', "position_par_rapport_au_sol IN ('1','2','3')", 'nature'):
    r = [merc(*q[:2]) for q in c]
    for x, y in r + [((r[0][0] + r[-1][0]) / 2, (r[0][1] + r[-1][1]) / 2)]:
        for i, L in C.get((int(x // 400), int(y // 400)), []):
            if ecart(x, y, L)[0] < 14: genre[i] = 'lgv' if re.search('LGV|grande vitesse', p['nature'] or '') else genre.get(i, 'arches')
gr = {i: {'t': 'arches'} for i, g in genre.items() if g == 'arches'}
for i, p in enumerate(ponts):
    if re.search('Aqueduc', p[0]) and 'Caronte' not in p[0]: gr[i] = {'t': 'arches'}
    if re.search('Garabit|Viaur', p[0]) and i in gr: gr[i] = {'t': 'fer'}
    if re.search('Caronte|Cubzac|Moselle|Haute Colme|Oise-Aisne|Nogent', p[0]): gr.pop(i, None)
# ponts à câbles : pylônes relevés par l'IGN ; hauteur du sommet au-dessus du tablier (publiée ou estimée d'après des photos)
CABLES = {'Millau': ('axial', 88), 'Normandie': ('haubans', 156), 'Iroise': ('axial', 82), 'Brotonne': ('axial', 72), 'Saint-Nazaire': ('haubans', 68), 'Tancarville': ('suspendu', 66), "d'Aquitaine": ('suspendu', 52), 'Charles Albert': ('suspendu', 20), 'Chavanon': ('suspendu', 24), 'Rochemaure': ('suspendu', 11), 'Chaban': ('levant', 65), 'Flaubert': ('levant', 74)}
nor = [i for i, p in enumerate(ponts) if p[0] == 'Pont de Normandie' or (p[2], p[3]) == (30491, 6348832)]
if len(nor) == 2: # le pont de Normandie est livré en deux moitiés
    A, B = (axe(ponts[i]) for i in nor); A = A if math.dist(A[-1][:2], B[0][:2]) < 200 or math.dist(A[-1][:2], B[-1][:2]) < 200 else A[::-1]; B = B if math.dist(A[-1][:2], B[0][:2]) < 200 else B[::-1]; L = A + B[1:]; x0, y0 = L[0][:2]
    ponts[nor[0]] = ['Pont de Normandie', 21.6, x0, y0] + [v for q in L for v in (q[0] - x0, q[1] - y0, q[2])]; ponts[nor[1]] = None
P0 = [(merc(*c[:2])) for c, p in couche('pylones_pont', 'construction_ponctuelle', "nature_detaillee='Pylône de pont'", 'nature,toponyme,hauteur')]
for i, p in enumerate(ponts):
    k = p and next((k for k in CABLES if k in p[0]), None)
    if not k: continue
    L = axe(p); s = []
    for x, y in P0:
        d, u = ecart(x, y, L)
        if d < 60 and not any(abs(u - v) < 45 for v in s): s.append(round(u))
    if s: gr[i] = {'t': CABLES[k][0], 'h': CABLES[k][1], 's': sorted(s)}; print(p[0], gr[i])
def dedans(r, x, y):
    k = False
    for a_, b in zip(r, r[1:]):
        if (a_[1] > y) != (b[1] > y) and x < (b[0] - a_[0]) * (y - a_[1]) / (b[1] - a_[1]) + a_[0]: k = not k
    return k
# sur un aérodrome, le « pont » porte une voie de circulation : le sol du simulateur suffit
AD = [[merc(*q[:2]) for q in g[0]] for c, p in couche('aerodromes', 'aerodrome', '', 'nature') for g in c]; AD = [(min(q[0] for q in r), max(q[0] for q in r), min(q[1] for q in r), max(q[1] for q in r), r) for r in AD]
n0 = sum(p is not None for p in ponts)
for i, p in enumerate(ponts):
    if p and any(b[0] < x < b[1] and b[2] < y < b[3] and dedans(b[4], x, y) for x, y, z in axe(p)[::3] for b in AD): ponts[i] = None
print('sur aérodromes', n0 - sum(p is not None for p in ponts))
ordre = [i for i, p in enumerate(ponts) if p]; gr = {str(ordre.index(i)): g for i, g in gr.items() if i in set(ordre)}; ponts = [ponts[i] for i in ordre]
# hauteurs publiées par les exploitants, arrondies
CENTRALES = {'cruas': (44.633, 4.757, 155), 'bugey': (45.798, 5.271, 128), 'cattenom': (49.416, 6.218, 165), 'chooz': (50.09, 4.79, 172), 'nogent': (48.515, 3.518, 165), 'dampierre': (47.733, 2.517, 165), 'belleville': (47.51, 2.875, 165), 'civaux': (46.457, .653, 178), 'golfech': (44.107, .845, 178), 'saint-laurent': (47.72, 1.578, 120)}
tours = []
for n, (la, lo, h) in CENTRALES.items():
    k = math.cos(math.radians(la)); v = []
    for c, p in couche('tours_' + n, 'batiment', f"BBOX(geometrie,{lo - .02},{la - .02},{lo + .02},{la + .02},'EPSG:4326')", 'nature,hauteur'):
        r = c[0][0]; X = [q[0] for q in r]; Y = [q[1] for q in r]; w = (max(X) - min(X)) * 111320 * k; d = (max(Y) - min(Y)) * 111200
        if min(w, d) > 78 and .92 < w / d < 1.09 and len(r) > 14:
            s = abs(sum(u[0] * z[1] - z[0] * u[1] for u, z in zip([(q[0] - X[0], q[1] - Y[0]) for q in r], [(q[0] - X[0], q[1] - Y[0]) for q in r[1:]]))) / 2 * 111320 * k * 111200
            if .72 < s / (w * d) < .84: x, y = merc((max(X) + min(X)) / 2, (max(Y) + min(Y)) / 2); rr = round(min(w / 2, h * .42)); w > 90 and not any(math.dist((x, y), t[:2]) < 60 for t in v) and v.append([round(x), round(y), rr, h])
    print(n, len(v), v); tours += v
json.dump({'ponts': ponts, 'genres': gr, 'tours': tours}, open('data/ouvrages.json', 'w'), ensure_ascii=False, separators=(',', ':')); print(len(ponts), 'ponts', sum(g['t'] == 'arches' for g in gr.values()), 'à arches', len(tours), 'tours', os.path.getsize('data/ouvrages.json'))
