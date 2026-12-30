#!/usr/bin/env python3
"""Tours de piste publiés, relevés sur les cartes d'atterrissage à vue (VAC) du SIA.

Usage : python3 tools/vac.py DOSSIER   (pip install pdfplumber)
DOSSIER contient les cartes <OACI>.pdf, prises sur www.sia.aviation-civile.gouv.fr (Atlas VAC du cycle en
cours, AD-2.<OACI>.pdf). Écrit data/circuits.json.

Le tracé est celui du dessin vectoriel de la carte (trait noir plein de 1,41 pt), placé grâce aux graduations
de latitude et de longitude du cadre. Quel trait va avec quelle piste, l'altitude et le côté sont lus à l'œil
sur la carte, dans FICHES : à revoir si le SIA publie une nouvelle carte.
"""
import json, math, sys
import pdfplumber

# page (1 = première), pas des graduations en minutes, position approchée du terrain sur la page (points),
# boucles : (pistes, altitude ft AMSL, traits bout à bout, « - » = trait pris à l'envers),
# cotes : (pistes, altitude, côté du circuit) quand la carte ne dessine que la fin du circuit
F = {
    'LFXU': (2, 1, (168, 140), [('10L 10R 28L 28R', 1100, '0')], []),
    'LFPZ': (2, 1, (224, 283), [('11L 11R 29L 29R', 1200, '0 2')], []),
    'LFPX': (2, .5, (173, 225), [('10 28', 1300, '0'), ('05 23', 1300, '1')], []),
    'LFPN': (2, 1, (198, 93), [('07L 07R 25L 25R', 1200, '4')], []),
    'LFPL': (2, 1, (203, 165), [('08 26 08R 26L', 1200, '0 4 3')], []),
    'LFPE': (2, 1, (207, 281), [('16L 16R 34L 34R', 900, '0')], []),
    'LFPE+': (3, 1, (242, 281), [('07L 07R 25L 25R', 900, '0')], []),
    'LFPT': (2, .5, (214, 260), [('04 22', 1300, '0 1'), ('12 30', 1000, '4 5')], []),
    'LFPP': (2, .5, (177, 309), [('07 25', 1100, '0 1'), ('07R 25L', 1100, '-2 -3')], []),
    'LFPQ': (2, .5, (220, 159), [('12L 12R 30L 30R', 1200, '0')], []),
    'LFPK': (2, .5, (203, 268), [('09L 09C 09R 27L 27C 27R', 1200, '-4 -5')], []),
    'LFPA': (2, 1, (178, 200), [('10L 10R 28L 28R', 800, '5 4'), ('05 23', 800, '3 0')], []),
    'LFPH': (2, .5, (170, 172), [('11 29', 900, '0'), ('04 22', 900, '1')], []),
    'LFFQ': (2, 1 / 6, (194, 140), [('10 28', 1100, '0 1')], []),
    'LFAI': (2, .5, (176, 192), [('05 23 05L 23R 05R 23L', 1200, '0')], []),
    'LFPD': (1, .5, (240, 336), [('10 28', 1600, '0')], []),
    'LFPF': (2, .5, (208, 239), [], [('12 30', 900, 'S')]),
    'LFPU': (1, .5, (232, 293), [], [('06 24', 1000, 'N')]),
    'LFFE': (2, .5, (203, 250), [], [('07 25', 1000, 'N')]),
    'LFOX': (1, 1, (238, 262), [], [('06 24 06L 24R 06R 24L', 1500, 'N')]),
    'LFFC': (1, .5, (210, 280), [], [('12 30', 1200, 'S'), ('04 22', 1200, 'S')]),
    'LFFB': (1, .5, (227, 298), [], [('10 28', 1100, 'S'), ('01 19', 1100, 'O')]),
    'LFFG': (1, 1 / 6, (221, 286), [], [('04 22', 1200, 'S')]),
    'LFFH': (1, 1 / 6, (208, 339), [], [('03 21 04 22', 1400, 'N')]),
    'LFGN': (1, 1 / 6, (245, 297), [], [('13 31', 2000, 'N')]),
    'LFAD': (1, .5, (236, 337), [], [('05 23', 1000, 'N')]),
    'LFPM': (2, .5, (212, 305), [], [('10 28', 1300, 'S'), ('01 19', 1300, 'O')]),
}
DASH = {'LFPZ': [4], 'LFPU': [0, 5]}  # traits qui ne sont pas des tours de piste d'avion (arrivées, planeurs)
MT = 111195


def pas(L):
    L = sorted(L); R = []
    for v in L:
        if not R or v - R[-1][-1] > 4: R.append([v])
        else: R[-1].append(v)
    L = [sum(r) / len(r) for r in R]; d = sorted(b - a for a, b in zip(L, L[1:])); m = d[len(d) // 2]
    q = [x for x in d if abs(x - m) < .06 * m]; m = sum(q) / len(q)
    K = max(([(round((v - o) / m), v) for v in L if abs((v - o) / m - round((v - o) / m)) * m < 2.5] for o in L), key=len)
    n = len(K); si = sum(i for i, _ in K); sv = sum(v for _, v in K); b = (n * sum(i * v for i, v in K) - si * sv) / (n * sum(i * i for i, _ in K) - si * si)
    return (sv - b * si) / n, b


def noir(g):
    return [o for o in g.curves + g.lines if o['stroke'] and o['stroking_color'] in ((0., 0., 0., 1.), (0.,), (1.,)) and 1.3 <= o['linewidth'] <= 1.8 and max(o['x1'] - o['x0'], o['bottom'] - o['top']) > 9]


def plat(o):
    R = []
    for s in o['path']:
        if s[0] in 'ml': R.append(tuple(s[1]))
        elif s[0] in 'cvy':
            a = R[-1]; p = [tuple(q) for q in s[1:]]; b, c, e = p if len(p) == 3 else (a, p[0], p[1]) if s[0] == 'v' else (p[0], p[1], p[1])
            for i in range(1, 9):
                t = i / 8; u = 1 - t; R.append(tuple(u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * e[k] for k in (0, 1)))
    return R


def simple(P, tol):  # Douglas-Peucker
    if len(P) < 3: return P
    (ax, ay), (bx, by) = P[0], P[-1]; L = math.hypot(bx - ax, by - ay); m, k = 0, 0
    for i in range(1, len(P) - 1):
        x, y = P[i]; d = abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / L if L > 1e-6 else math.hypot(x - ax, y - ay)
        if d > m: m, k = d, i
    return [P[0], P[-1]] if m < tol else simple(P[:k + 1], tol)[:-1] + simple(P[k:], tol)


def angle(a, b, c):
    h = lambda p, q: math.atan2(q[0] - p[0], p[1] - q[1]); d = h(b, c) - h(a, b); return (d + math.pi) % (2 * math.pi) - math.pi


def fond(V):  # un virage arrondi relevé en plusieurs bouts devient un seul angle, à la rencontre des deux branches
    while True:
        L = []
        for i in range(1, len(V) - 2):
            a, b, c, d = V[i - 1:i + 3]; t, u = angle(a, b, c), angle(b, c, d); l = math.dist(b, c)
            if l > 700 or t * u < 0 or not .1 < abs(t + u) < 2.2: continue
            x1, y1, x2, y2 = b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]; D = x1 * y2 - y1 * x2
            if abs(D) < 1: continue
            k = ((c[0] - a[0]) * y2 - (c[1] - a[1]) * x2) / D; p = (a[0] + k * x1, a[1] + k * y1)
            if math.dist(p, b) < 500 and math.dist(p, c) < 500: L.append((l, i, p))
        if not L: return V
        l, i, p = min(L); V = V[:i] + [p] + V[i + 2:]


def main(D):
    A = {a[0]: a for a in json.load(open('data/airports.json'))}; S = {}
    for cle, (page, st, ou, boucles, cotes) in F.items():
        nom = cle[:4]; a = A[nom]; la0, lo0 = a[5], a[6]; g = pdfplumber.open(f'{D}/{nom}.pdf').pages[page - 1]
        B = [o for o in g.lines + g.curves if o['stroke'] and o['stroking_color'] == (1., .5, 0., 0.) and len(o['pts']) == 2 and 3 < max(o['x1'] - o['x0'], o['bottom'] - o['top']) < 14]
        x0, dx = pas([o['x0'] for o in B if o['x1'] - o['x0'] < 1.2]); y0, dy = pas([o['top'] for o in B if o['bottom'] - o['top'] < 1.2])
        px, py = dx / (st / 60), dy / (st / 60)
        rw = a[8]; cla = sum(w[2] + w[4] for w in rw) / len(rw) / 2; clo = sum(w[3] + w[5] for w in rw) / len(rw) / 2  # milieu des pistes
        cx = x0 + clo * px; cy = y0 - cla * py; cx += round((ou[0] - cx) / dx) * dx; cy += round((ou[1] - cy) / dy) * dy
        kx, ky = MT * math.cos(math.radians(la0)) / px, MT / py; ox = (clo - lo0) * MT * math.cos(math.radians(la0)); oy = -(cla - la0) * MT
        M = lambda p: ((p[0] - cx) * kx + ox, (p[1] - cy) * ky + oy)
        print(f'{cle:6} échelle {kx:.1f} × {ky:.1f} m par point, écart de lecture {math.hypot((ou[0] - cx) * kx, (ou[1] - cy) * ky):.0f} m')
        L = noir(g); T = [[M(p) for p in plat(o)] for o in L]; f = S.setdefault(nom, {'t': [], 'c': {}})
        P = lambda q: [[round(v) for v in p] for p in simple(q, 6)]; pris = set()
        for pistes, z, suite in boucles:
            B = []
            for s in suite.split(): i = abs(int(s.lstrip('-'))); pris.add(i); B += T[i][::-1] if s[0] == '-' else T[i]
            f['t'].append([z] + P(B)); C = simple(B, 45)
            for n in pistes.split():
                w = next((w for w in rw if n in w[:2]), None)
                if not w: continue
                e = [((lo - lo0) * MT * math.cos(math.radians(la0)), -(la - la0) * MT) for la, lo in ((w[2], w[3]), (w[4], w[5]))]
                if n == w[1]: e.reverse()
                (ax, ay), (bx, by) = e; l = math.hypot(bx - ax, by - ay); ux, uy = (bx - ax) / l, (by - ay) / l
                Q = C if ((C[0][0] - C[-1][0]) * ux + (C[0][1] - C[-1][1]) * uy) > 0 else C[::-1]  # du décollage vers la finale
                # les bouts qui longent l'axe sont remplacés par l'axe de cette piste
                long = lambda p: (p[0] - ax) * ux + (p[1] - ay) * uy; lat = lambda p: -(p[0] - ax) * uy + (p[1] - ay) * ux
                Q = Q[:]; ax_ = lambda i, j: abs(lat(Q[i]) - lat(Q[j])) < .45 * math.hypot(Q[i][0] - Q[j][0], Q[i][1] - Q[j][1])
                while len(Q) > 3 and ax_(0, 1) and abs(lat(Q[1])) < 450: Q.pop(0)
                while len(Q) > 3 and ax_(-1, -2) and abs(lat(Q[-2])) < 450: Q.pop()
                pose = lambda u: (ax + ux * u, ay + uy * u)
                Q[0] = pose(max(long(Q[0]), l + 250)); Q[-1] = pose(min(long(Q[-1]), -450))
                def cale(Q):  # le dernier angle est ramené sur l'axe de la piste
                    b, c = Q[-3], Q[-2]; db, dc = lat(b), lat(c)
                    if abs(dc) > 420 or abs(db - dc) < 300: return Q
                    k = db / (db - dc); return Q[:-2] + [(b[0] + k * (c[0] - b[0]), b[1] + k * (c[1] - b[1]))]
                Q = fond(Q); Q = cale(Q); Q = cale(Q[::-1])[::-1]
                V = [pose(l * .6)] + Q + [pose(300)]
                R = [(p, 0) for p in fond([V[0]] + Q + [V[-1]])]; V = [p for p, _ in R]; R = [[V[i], abs(angle(V[i - 1], V[i], V[i + 1]))] for i in range(1, len(V) - 1)]
                r = []
                for i, (p, t) in enumerate(R):
                    k = math.tan(min(t, 2.6) / 2); d = [math.dist(V[i], V[i + 1]), math.dist(V[i + 1], V[i + 2])]
                    r.append(min(420, *(.49 * v / k for v in d)) if k > .03 else 420)
                q = sum(lat(p) for p in Q); f['c'][n] = {'z': z, 'cote': 1 if q > 0 else -1, 'p': [[round(p[0]), round(p[1]), round(q)] for (p, _), q in zip(R, r)]}
                m = min(r)
                if m < 170: print('   ', n, 'virage serré', round(m), 'm', f['c'][n]['p'])
        for i, q in enumerate(T):
            if i in pris or i in DASH.get(cle, []) or (L[i].get('dash') and L[i]['dash'][0]): continue
            if len(q) > 2: f['t'].append([0] + P(q))
        for pistes, z, cote in cotes:
            for n in pistes.split():
                w = next((w for w in rw if n in w[:2]), None)
                if not w: continue
                h = math.atan2((w[5] - w[3]) * math.cos(math.radians(la0)), w[4] - w[2]) + (math.pi if n == w[1] else 0)  # côté droit : cap + 90°
                dr = {'N': -math.sin(h), 'S': math.sin(h), 'E': math.cos(h), 'O': -math.cos(h)}[cote]; f['c'][n] = {'z': z, 'cote': 1 if dr > 0 else -1}
    json.dump(S, open('data/circuits.json', 'w'), separators=(',', ':')); print(len(S), 'terrains', len(json.dumps(S, separators=(',', ':'))), 'octets')


main(sys.argv[1])
