#!/usr/bin/env python3
"""Ajoute à data/airports.json les aérodromes des Petites Antilles, de l'Anguilla à la Grenade et à la Barbade.
Fiches : OurAirports ; extrémités de piste : OpenStreetMap (Overture Maps), morceaux alignés réunis, seuils décalés compris.
Usage : python3 tools/antilles/aeroports.py <dossier avec airports.csv, runways.csv et infrastructure.parquet>"""
import csv, json, math, os, sys
import pyarrow.parquet as pq, shapely
D = sys.argv[1]; F = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'airports.json')
ILE = {'TFFR': 'Guadeloupe', 'TFFA': 'Guadeloupe', 'TFFB': 'Guadeloupe', 'TFFC': 'Guadeloupe', 'TFFM': 'Guadeloupe', 'TFFS': 'Guadeloupe', 'TFFF': 'Martinique', 'TFFG': 'Saint-Martin', 'TFFJ': 'Saint-Barthélemy', 'TNCM': 'Sint Maarten', 'TQPF': 'Anguilla', 'TNCS': 'Saba', 'TNCE': 'Saint-Eustache', 'TKPK': 'Saint-Christophe', 'TKPN': 'Niévès',
       'TAPA': 'Antigua', 'TAPB': 'Barbuda', 'TRPG': 'Montserrat', 'TDPD': 'Dominique', 'TDCF': 'Dominique', 'TLPC': 'Sainte-Lucie', 'TLPL': 'Sainte-Lucie', 'TVSA': 'Saint-Vincent', 'TVSB': 'Bequia, Saint-Vincent', 'TVSM': 'Moustique, Saint-Vincent', 'TVSC': 'Canouan, Saint-Vincent', 'TVSU': 'Union, Saint-Vincent', 'TGPZ': 'Carriacou, Grenade', 'TGPY': 'Grenade', 'TBPB': 'Barbade'}
M = 111195; f = lambda s: float(s) if s not in ('', None) else None
G = [(shapely.from_wkb(r['geometry']), dict(r['source_tags'] or [])) for r in pq.read_table(D + '/infrastructure.parquet').to_pylist() if r['class'] == 'runway']; G = [q for q in G if q[0].geom_type == 'LineString' and q[1].get('surface') != 'grass']
RW = {}
for r in csv.DictReader(open(D + '/runways.csv', encoding='utf8')):
    if r['closed'] == '0': RW.setdefault(r['airport_ident'], []).append(r)
out = []
for a in csv.DictReader(open(D + '/airports.csv', encoding='utf8')):
    i = a['icao_code'] or a['ident']
    if i not in ILE: continue
    la, lo = float(a['latitude_deg']), float(a['longitude_deg']); c = math.cos(math.radians(la)); XY = lambda p: ((p[0] - lo) * M * c, (p[1] - la) * M); LL = lambda x, y: (round(la + y / M, 6), round(lo + x / M / c, 6))
    S = [(XY(g.coords[0]), XY(g.coords[-1]), t) for g, t in G if math.hypot(*XY(g.centroid.coords[0])) < 2600]; m = max(S, key=lambda s: math.dist(s[0], s[1]) + (900 if 'ref' in s[2] else 0)); (x0, y0), (x1, y1), t = m; L = math.dist(m[0], m[1]); u = ((x1 - x0) / L, (y1 - y0) / L)
    ref = t['ref'].split('/'); h = math.degrees(math.atan2(*u)) % 360
    if abs((h - int(ref[0][:2]) * 10 + 180) % 360 - 180) > 90: x0, y0, x1, y1 = x1, y1, x0, y0; u = (-u[0], -u[1]); h = (h + 180) % 360
    P = lambda p: ((p[0] - x0) * u[0] + (p[1] - y0) * u[1], (p[1] - y0) * u[0] - (p[0] - x0) * u[1]); s0, s1 = 0., L; ch = True
    while ch:
        ch = False
        for a0, b0, _ in S:
            (p, d), (q, e) = P(a0), P(b0); p, q = min(p, q), max(p, q)
            if abs(d) < 9 and abs(e) < 9 and p < s1 + 15 and q > s0 - 15 and (p < s0 - 2 or q > s1 + 2): s0, s1 = min(s0, p), max(s1, q); ch = True
    r = (RW.get(a['ident']) or [{}])[0]; w = f(r.get('width_ft')); w = round(w * .3048) if w else round(float(t.get('width', 20))); w = {60: 30}.get(w, w)
    dec = [round((f(r.get(k)) or 0) * .3048) for k in ('le_displaced_threshold_ft', 'he_displaced_threshold_ft')]; dec = [max(v, 0) or (round(e) if 60 < e < .3 * (s1 - s0) else 0) for v, e in zip(dec, (-s0, s1 - L))]
    e = [f(r.get(k)) for k in ('le_elevation_ft', 'he_elevation_ft')]; e = [None if v is None else round(v * .3048, 1) for v in e]; T = s1 - s0
    p, q = LL(x0 + u[0] * s0, y0 + u[1] * s0), LL(x0 + u[0] * s1, y0 + u[1] * s1); lit = 1 if r.get('lighted') == '1' or T > 1500 else 0
    out.append([i, a['iata_code'], a['name'], f"{a['municipality']}, {ILE[i]}", {'s': 0, 'm': 1, 'l': 2}[a['type'][0]] if i != 'TRPG' else 0, round(la, 5), round(lo, 5), round((f(a['elevation_ft']) or 0) * .3048, 1), [[*ref, *p, *q, w, 'H', lit, *e, *dec, 0]]])
    print(i, ref, round(h), 'm', round(T), 'annoncée', r.get('length_ft') and round(float(r['length_ft']) * .3048), 'large', w, 'seuils', dec, 'alt', e, out[-1][7])
A = [q for q in json.load(open(F, encoding='utf8')) if q[0] not in ILE] + out; A.sort(key=lambda q: q[0])
open(F, 'w', encoding='utf8').write('[\n' + ',\n'.join(json.dumps(o, ensure_ascii=False, separators=(',', ':')) for o in A) + '\n]\n'); print(len(out), 'ajoutés,', len(A), 'en tout')
