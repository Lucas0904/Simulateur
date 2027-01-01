#!/usr/bin/env python3
"""Balisage publié des pistes : fiches AD 2 de l'AIP France (SIA), tableaux 2.12 (seuils) et 2.14 (approche, PAPI, axe, bords).
Usage : balisage.py <dossier des pages HTML, une par terrain (LFBO.html…)>   écrit data/balisage.json
Avec --ecrit, corrige aussi data/airports.json : seuils décalés, altitudes des bouts, largeurs. À relancer après tools/airports.py et tools/pistes.mjs.
Une piste dont les extrémités publiées sont à plus de 60 m de celles de data/airports.json est signalée."""
import re, html, sys, os, json, math, collections
D = sys.argv[1]; A = {a[0]: a for a in json.load(open('data/airports.json'))}
def rangs(f):
    s = re.sub(r'<(del)\b.*?</\1>', '', open(f, errors='ignore').read(), flags=re.S)
    for m in re.finditer(r'<tr\b.*?</tr>', s, flags=re.S): yield [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', x))).strip() for x in re.findall(r'<t[dh]\b[^>]*>(.*?)</t[dh]>', m[0], flags=re.S)]
dms = lambda t: [(1 if h in 'NE' else -1) * (int(d) + int(m) / 60 + float(s) / 3600) for d, m, s, h in re.findall(r'(\d+)°(\d+)\'([\d.]+)"([NSEW])', t)]
FIX = '--ecrit' in sys.argv; nb = collections.Counter()
R = {}; st = collections.Counter(); ecarts = []
for f in sorted(os.listdir(D)):
    i = f[:4]
    if i not in A or not f.endswith('.html'): continue
    m = None; E = collections.defaultdict(dict)
    for c in rangs(os.path.join(D, f)):
        if not c: continue
        j = ' '.join(c)
        if re.match(r'RWY (ID|NR)', c[0]): m = 'D' if 'Dimensions of RWY' in j else 'L' if 'APCH' in j else 'E' if 'latéral' in j else 'T' if 'TORA' in j else None; continue
        q = re.match(r'(\d\d[LRC]?)( .*)?$', c[0])
        if not m or not q: continue
        e = E[q[1]]
        if m == 'D' and 'pos' not in e:
            p = dms(j); w = re.search(r'(\d+) ?x ?(\d+)', j); z = re.findall(r'(D?)THR : (-?[\d.]+) ?ft', j)
            if len(p) >= 2: e['pos'] = p[:2]
            if len(p) >= 4: e['dpos'] = p[2:4]
            if w: e['dim'] = [int(w[1]), int(w[2])]
            for d, v in z: e['dz' if d else 'z'] = float(v)
            e['dur'] = not re.search(r'herbe|grass', j, re.I)
        elif m == 'L' and 'lum' not in e:
            e['lum'] = 1; g = next((k for k, x in enumerate(c[1:], 1) if re.match(r'(D?THR ?: ?)?[GWRV]\b', x)), None)
            ap = c[1] if len(c) > 1 and (g is None or g > 1) and not re.search('PAPI|VASI', c[1]) else ''
            n = [int(x) for x in re.findall(r'(\d{3,4}) ?m', ap)]; e['ap'] = max(n) if n else 0; e['cat'] = 3 if re.search(r'III', ap) else 2 if re.search(r'CAT ?-?II\b', ap) else 1 if n and max(n) >= 400 else 0; e['ecl'] = 1 if re.search(r'éclat|flash|RTIL', j, re.I) else 0
            k = next((k for k, x in enumerate(c) if re.search(r'PAPI|VASI', x)), None)
            if k is not None:
                a = re.search(r'([\d.]+) ?°', c[k]); e['papi'] = float(a[1]) if a else 3.0; e['apapi'] = 1 if 'APAPI' in c[k] else 0; h = re.match(r'([\d.]+) ?ft', c[k + 1]) if k + 1 < len(c) else None; e['meht'] = float(h[1]) if h else 0
            r = c[(k + 2 if k is not None else (g or 1) + 1):]; r = [x for x in r if x]
            e['tdz'] = 1 if r and re.match(r'9\d\d ?m$|[3-8]\d\d ?m$', r[0]) and len(r) > 1 and not re.match(r'NIL|nil', r[1]) else 0
            s = next((x for x in r if re.match(r'(\d\d?) ?m\b', x) ), None); e['axe'] = int(re.match(r'\d+', s)[0]) if s else 0
        elif m == 'E' and 'bord' not in e:
            s = next((x for x in c[1:] if re.match(r'\d\d ?m\b', x)), None); e['bord'] = int(s[:2]) if s else 60 if re.search(r'\bW\b', j) else 0
    O = {}; a_elev = A[i][7]
    for k, r in enumerate(A[i][8]):
        for b in (0, 1):
            e = E.get(r[b])
            if not e: continue
            P = (r[2], r[3]) if b == 0 else (r[4], r[5])
            if 'pos' in e:
                d = math.hypot((e['pos'][0] - P[0]) * 111195, (e['pos'][1] - P[1]) * 111195 * math.cos(math.radians(P[0]))); dp = math.hypot((e['dpos'][0] - e['pos'][0]) * 111195, (e['dpos'][1] - e['pos'][1]) * 111195 * math.cos(math.radians(P[0]))) if 'dpos' in e else 0
                ecarts.append((i, r[b], round(d), 'décalé', r[11 + b], round(dp), 'larg', r[6], e.get('dim', [0, 0])[1], 'alt', r[9 + b], round(e.get('z', -999) * .3048, 1)))
            if FIX and 'pos' in e:
                T = e.get('dpos', e['pos']); K = 111195 * math.cos(math.radians(P[0])); F = (r[4], r[5]) if b == 0 else (r[2], r[3]); ux, uy = (F[1] - P[1]) * K, (F[0] - P[0]) * 111195; L = math.hypot(ux, uy); tx, ty = (T[1] - P[1]) * K, (T[0] - P[0]) * 111195; u = (tx * ux + ty * uy) / L; w = abs(tx * uy - ty * ux) / L
                if w < 25 and -40 < u < L * .45: # seuil d'atterrissage publié, mesuré depuis notre bout de piste (calé sur la photo)
                    u = round(u) if u > 12 else 0
                    if abs(u - (r[11 + b] or 0)) > 12: nb['seuils'] += 1; print(i, r[b], 'seuil', r[11 + b], '→', u); r[11 + b] = u
                    z = e.get('z')
                    if z is not None and abs(z * .3048 - a_elev) < 60 and (r[9 + b] is None or abs(r[9 + b] - z * .3048) > .4): nb['altitudes'] += 1; r[9 + b] = round(z * .3048, 1)
                    if b == 0 and e.get('dur') and e.get('dim') and abs(e['dim'][1] - r[6]) > 2 and 8 < e['dim'][1] < 90 and abs(e['dim'][0] - L) < 150 and r[7] == 'H': nb['largeurs'] += 1; print(i, r[0], 'largeur', r[6], '→', e['dim'][1]); r[6] = e['dim'][1]
            if 'lum' in e: O[r[b]] = [e['ap'], e['cat'], e['ecl'], e.get('papi', 0), round(e.get('meht', 0) * .3048, 1), e['tdz'], e['axe'], e.get('bord', 0), e.get('apapi', 0)]; st[('ap', e['ap'])] += 1; st[('axe', e['axe'])] += 1; st[('papi', e.get('papi', 0))] += 1
    if O: R[i] = O
json.dump({'cycle': '2026-12-24', 'ad': R}, open('data/balisage.json', 'w'), separators=(',', ':'))
print(len(R), 'terrains', sum(map(len, R.values())), 'bouts', os.path.getsize('data/balisage.json'), 'octets'); print(sorted(st.items(), key=str))
json.dump(ecarts, open('/tmp/ecarts.json', 'w'))
print('positions', len(ecarts), 'écart > 60 m', [q for q in ecarts if q[2] > 60][:60]); print('seuil décalé', [q[:6] for q in ecarts if abs((q[4] or 0) - q[5]) > 25]); print('largeur', [(q[0], q[1], q[7], q[8]) for q in ecarts if q[8] and abs(q[7] - q[8]) > 3]); print('altitude', [(q[0], q[1], q[10], q[11]) for q in ecarts if q[10] is not None and q[11] > -50 and abs(q[10] - q[11]) > 2], sum(q[10] is None for q in ecarts))
if FIX: B = sorted(A.values(), key=lambda q: q[0]); open('data/airports.json', 'w', encoding='utf8').write('[\n' + ',\n'.join(json.dumps(o, ensure_ascii=False, separators=(',', ':')) for o in B) + '\n]\n'); print(dict(nb))
