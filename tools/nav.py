#!/usr/bin/env python3
"""Crée data/nav.json : balises, points nommés, voies aériennes et ILS.

Balises : OurAirports (navaids.csv, domaine public). Le reste : FlightGear, dossier Navaids
(nav.dat, fix.dat, awy.dat, Robin Peel, GPL), données de 2013.
Usage : python3 tools/nav.py dossier [antilles : ajoute seulement les Petites Antilles au fichier existant]   (navaids.csv, nav.dat et awy.dat décompressés dedans)
"""
import csv, json, math, os, sys
D = sys.argv[1]; ICI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
LA, LO = (41.0, 51.4), (-5.8, 9.9)
ANT = 'antilles' in sys.argv[2:]
if ANT: LA, LO = (11.5, 19.2), (-65.5, -58.8)
dans = lambda a, o: LA[0] <= a <= LA[1] and LO[0] <= o <= LO[1]
def nm(a, o, b, p): return 60 * math.hypot(a - b, (o - p) * math.cos(math.radians((a + b) / 2)))
def nom(s): return s.replace('Ndb', '').replace('Vor', '').strip().replace(' D ', " d'").replace(' De ', ' de ').replace(' Des ', ' des ').replace(' Les ', ' les ').replace(' La ', ' la ')

# balises : type V (VOR seul), D (VOR-DME ou VORTAC), N (NDB), T (TACAN)
B, vu = [], set()
for r in csv.DictReader(open(os.path.join(D, 'navaids.csv'), encoding='utf8')):
    a, o, t = float(r['latitude_deg']), float(r['longitude_deg']), r['type']
    if not dans(a, o) or not r['frequency_khz']: continue
    k = {'VOR': 'V', 'VOR-DME': 'D', 'VORTAC': 'D', 'NDB': 'N', 'NDB-DME': 'N', 'TACAN': 'T'}.get(t)
    if not k or (k == 'T' and r['iso_country'] != 'FR'): continue
    c = (r['ident'], k, round(a, 1), round(o, 1))
    if c in vu: continue
    vu.add(c)
    p = {'N': {'HIGH': 75, 'MEDIUM': 50}.get(r['power'], 25), 'T': 130}.get(k, {'HIGH': 130, 'MEDIUM': 80}.get(r['power'], 40))
    B.append([r['ident'], nom(r['name']), k, int(r['frequency_khz']), round(a, 5), round(o, 5), round(float(r['elevation_ft'] or 0) * .3048), p, 1 if r['iso_country'] in ('FR', 'MC', 'GP', 'MQ', 'MF', 'BL') or ANT else 0])
for b in B: b[1] = {'St.mMarten': 'Saint-Martin', 'St.eEstatius': 'Saint-Eustache', 'Peste': 'Saint-Barthélemy', 'E T Joshua': 'Saint-Vincent', 'Point Salines': 'Grenade', 'Adams': 'La Barbade', 'Melville Hall': 'Dominique', 'V C Bird': 'Antigua', 'Vigie': 'Castries', 'Pointe A Pitre': 'Pointe-à-Pitre', 'Fort de France': 'Fort-de-France'}.get(b[1], b[1])
B.sort(key=lambda b: (b[0], b[2]))

# voies aériennes : points et tronçons
pts, idx, E = [], {}, []
def pt(i, a, o):
    for j, b in enumerate(B):
        if b[0] == i and b[2] in 'VD' and nm(a, o, b[4], b[5]) < 3: return -1 - j
    k = (i, round(a, 2), round(o, 2))
    if k not in idx: idx[k] = len(pts); pts.append([i, round(a, 5), round(o, 5)])
    return idx[k]
for l in open(os.path.join(D, 'awy.dat'), encoding='latin1'):
    p = l.split()
    if len(p) != 10: continue
    a, o, b, q = float(p[1]), float(p[2]), float(p[4]), float(p[5])
    if dans(a, o) and dans(b, q): E.append([pt(p[0], a, o), pt(p[3], b, q), p[9].split('-')[0], int(p[6])])

# ILS : rattachés aux pistes actuelles par la position de l'axe, pas par le nom
AP = json.load(open(os.path.join(ICI, 'airports.json'), encoding='utf8')); I, loc, dme, gs = {}, [], {}, set()
for l in open(os.path.join(D, 'nav.dat'), encoding='latin1'):
    p = l.split()
    if len(p) < 11 or p[0] not in ('4', '5', '6', '12'): continue
    if p[0] in '45': loc.append((float(p[1]), float(p[2]), int(p[4]) * 10, float(p[6]), p[7], p[8], p[0]))
    elif p[0] == '6': gs.add((p[7], p[8]))
    else: dme[(p[7], p[8])] = 1
for A in AP:
    if A[5] > 51.6 or ANT and not dans(A[5], A[6]): continue
    for w in A[8]:
        for e in (0, 1):
            n, (a0, o0), (a1, o1) = w[e], (w[2], w[3])[::1], (w[4], w[5])
            if e: a0, o0, a1, o1 = a1, o1, a0, o0
            c = math.cos(math.radians(a0)); h = math.degrees(math.atan2((o1 - o0) * c, a1 - a0)) % 360; s, k = math.sin(math.radians(h)), math.cos(math.radians(h)); L = nm(a0, o0, a1, o1); best = None
            for q in loc:
                if abs(q[0] - a0) > .1 or abs(q[1] - o0) > .15 or q[5] != A[0]: continue
                x, y = (q[1] - o0) * c * 60, (q[0] - a0) * 60; al, xt = x * s + y * k, x * k - y * s
                if abs((q[3] - h + 180) % 360 - 180) < 8 and 0 < al - L + .2 < 1.2 and abs(xt) < .12 and (not best or abs(xt) < ecart): best, ecart = q, abs(xt)
            if best: I.setdefault(A[0], {})[n] = [best[2], best[4], 1 if (best[4], best[5]) in dme else 0, 1 if (best[4], best[5]) in gs else 0]
if ANT: # à la suite des données de France, sans y toucher
    V = json.load(open(os.path.join(ICI, 'nav.json'), encoding='utf8')); hors = lambda q, i, j: not dans(q[i], q[j])
    if all(hors(q, 4, 5) for q in V['b']):
        nb, np_ = len(V['b']), len(V['p']); d = lambda i: i - nb if i < 0 else i + np_
        E = V['v'] + [[d(i), d(j), n, l] for i, j, n, l in E]; B = V['b'] + B; pts = V['p'] + pts; I = {**V['i'], **I}
    else: sys.exit('Antilles déjà présentes')
json.dump({'b': B, 'p': pts, 'v': E, 'i': I}, open(os.path.join(ICI, 'nav.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(len(B), 'balises,', len(pts), 'points,', len(E), 'tronçons,', sum(map(len, I.values())), 'ILS sur', len(I), 'terrains')
