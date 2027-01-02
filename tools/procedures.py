#!/usr/bin/env python3
"""Départs (SID) et arrivées (STAR) officiels, lus dans les fiches « AD 2 <OACI> DATA » de l'AIP France (SIA).

Usage : python3 tools/procedures.py DOSSIER   (pdftotext installé)
DOSSIER contient pdf/ (AD_2_<OACI>_DATA_*.pdf), enr44.html (points) et enr41.html (balises), pris sur
www.sia.aviation-civile.gouv.fr, cycle AIRAC indiqué dans CYCLE. Écrit data/procedures.json.

Chaque tronçon est contrôlé : la distance et la route vraie publiées doivent correspondre aux coordonnées
publiées. Une procédure dont un point est inconnu, ou dont un tronçon ne correspond pas, est écartée.
"""
import collections, glob, html, json, math, os, re, subprocess, sys
CYCLE = '2026-12-24'
D = sys.argv[1]; PT = 'IF|TF|CF|DF|CA|VA|VI|VM|FA|FM|RF|CI|FC|CD|VD|CR|VR|AF|FD'
dms = lambda d, m, s, h: round((int(d) + int(m) / 60 + float(s.replace(',', '.')) / 3600) * (-1 if h in 'SW' else 1), 5)
COORD = re.compile(r"(\d{2})\s*°\s*(\d{2})\s*['’′]\s*([\d.,]+)\s*(?:''|\"|”|’’|″|′′)?\s*([NS])\s*,?\s*(\d{3})\s*°\s*(\d{2})\s*['’′]\s*([\d.,]+)\s*(?:''|\"|”|’’|″|′′)?\s*([EW])")
def texte(f): return subprocess.run(['pdftotext', '-layout', f, '-'], capture_output=True, text=True).stdout
def points_enr():
    P = {}
    for f, motif in (('enr44.html', r'<tr id="SP-([A-Z]{5})"'), ('enr41.html', r'<tr id="NAV-([A-Z]{2,3})-(?:VOR|DME|NDB|L|TACAN)[^"]*"')):
        s = open(os.path.join(D, f), errors='ignore').read(); L = list(re.finditer(motif, s))
        for k, m in enumerate(L):
            t = html.unescape(re.sub(r'<[^>]+>', ' ', s[m.end():L[k + 1].start() if k + 1 < len(L) else m.end() + 6000])); c = COORD.search(re.sub(r'\s+', ' ', t))
            if c: g = c.groups(); P.setdefault(m[1], []).append((dms(*g[:4]), dms(*g[4:])))
    return P
def dist(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b)); h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2; return 2 * 3440.065 * math.asin(math.sqrt(h))
def cap(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b)); return math.degrees(math.atan2(math.sin(lo2 - lo1) * math.cos(la2), math.cos(la1) * math.sin(la2) - math.sin(la1) * math.cos(la2) * math.cos(lo2 - lo1))) % 360
def alt(t): return None if t is None else int(t[2:]) * 100 if t.startswith('FL') else int(t) * (100 if int(t) < 500 else 1)  # « 300 » seul : niveau sans « FL »
def ligne(s):
    """Une ligne de tableau : type, point, route vraie, distance, sens du virage, altitude mini, maxi, vitesse maxi."""
    s = re.sub(r'\s+', ' ', re.sub(r'\bFL\s+(\d)', r'FL\1', re.sub(r'\(\d\)|[→←↑↓►◄]', ' ', s))).strip(); m = re.match(r'^(?:(?:-|\d{1,3}) )?(%s) (.*)$' % PT, s)
    if not m: return None
    t = [x for x in m[2].replace(',', '.').split(' ') if x not in ('RNAV', 'RNP', '1', '2')]
    if not t: return None
    wp = t[0] if re.match(r'^[A-Z][A-Z0-9]{1,5}$', t[0]) else None; r = t[1:]
    num = [(k, x) for k, x in enumerate(r) if x != '-'][:0]; cv = ds = None; fo = 0
    if r and r[0] in ('Yes', 'YES', 'Oui', 'Y', 'X'): fo = 1
    k = next((k for k, x in enumerate(r) if re.match(r'^\d{3}$', x) and k + 1 < len(r) and re.match(r'^\d{1,3}\.\d$', r[k + 1]) and k < 3), None)
    if k is not None:
        cv = float(r[k + 1]); q = r[k + 2:]
        if q and re.match(r'^\d{1,3}(\.\d)?$', q[0]): ds = float(q[0]); q = q[1:]
        elif q and q[0] == '-': q = q[1:]
    else: q = r[4:] if len(r) > 4 else r
    if q and re.match(r'^[01]\.\d$', q[-1]): q = q[:-1]
    tv = next((x for x in q if x in 'LR' and x), None); q = [x for x in q if x not in ('L', 'R')] if tv else q[1:] if q and q[0] == '-' and len(q) > 3 else q
    al = [x for x in q if re.match(r'^(FL\d{2,3}|\d{3,5})$', x)]; v = None
    if al and re.match(r'^(1[5-9]\d|2[0-9]\d)$', al[-1]) and q and q[-1] == al[-1]: v = int(al[-1]); al = al[:-1]
    pos = [k for k, x in enumerate(q) if x in al]; lo = hi = None
    if len(al) >= 2: lo, hi = alt(al[0]), alt(al[1])
    elif len(al) == 1: lo, hi = (None, alt(al[0])) if pos[0] >= 1 else (alt(al[0]), None)
    return [m[1], wp, cv, ds, tv, lo, hi, v, fo]
NOM = re.compile(r'^([A-Z]{2,5}) ?(\d[A-Z])\b(.*)$')
ENR = points_enr()
for b in json.load(open('data/nav.json'))['b']: # balises étrangères ou de terrain absentes de l'ENR 4.1
    if b[0] not in ENR: ENR[b[0]] = [(b[4], b[5])]
def recule(c, cv, ds): # point situé à ds NM avant c, sur la route cv
    la, lo, a, h = math.radians(c[0]), math.radians(c[1]), ds / 3440.065, math.radians(cv + 180); l2 = math.asin(math.sin(la) * math.cos(a) + math.cos(la) * math.sin(a) * math.cos(h)); return round(math.degrees(l2), 5), round(math.degrees(lo + math.atan2(math.sin(h) * math.sin(a) * math.cos(la), math.cos(a) - math.sin(la) * math.sin(l2))), 5)
print(len(ENR), 'points nationaux')
R, rejet, garde = {}, collections.Counter(), 0
fich = collections.defaultdict(list)
for f in sorted(glob.glob(os.path.join(D, 'pdf', '*.pdf'))): fich[re.search(r'AD_2_(LF..)', f)[1]].append(f)
for icao, L in fich.items():
    loc = {}
    for f in L:
        if not re.search(r'DATA_\d+\.pdf$', f): continue
        for l in texte(f).split('\n'):
            c = COORD.search(l); n = re.search(r'\b([A-Z]{2}\d{3}|[A-Z]{3}\d{2}|[A-Z]{5}|[A-Z]{2,3})\b', l[:c.start()] if c else '')
            if c and n: g = c.groups(); loc[n[1]] = (dms(*g[:4]), dms(*g[4:]))
    ref = next(iter(loc.values()), None); O = {'sid': [], 'star': []}; aeros = json.load(open('data/airports.json')); A = next(a for a in aeros if a[0] == icao); ref = (A[5], A[6]); pistes = [q for r in A[8] for q in r[:2]]
    def ou(n):
        if n in loc: return loc[n]
        q = sorted(ENR.get(n, []), key=lambda p: dist(p, ref)); return q[0] if q and dist(q[0], ref) < 400 else None
    for f in L:
        b = os.path.basename(f); m = re.search(r'DATA_(SID|STAR)_(.*?)\.pdf', b)
        if not m or 'INSTR' in b: continue
        genre = m[1].lower(); q = m[2]; rw = [x for x in re.findall(r'(?<![A-Z0-9])(?:RWY)?(\d{2}[LRC]?)(?=[_\-])', q.replace('CODE', '') + '_')] if 'ALL' not in q else []; rw = [p for p in pistes if any(p == x or len(x) == 2 and p[:2] == x for x in rw)] if rw else []
        cur, vus = None, []
        for l in texte(f).split('\n'):
            s = re.sub(r'\s+', ' ', re.sub(r'[→←↑↓]', '', l)).strip(); t = ligne(s)
            if t and cur: cur['l'].append(t); continue
            if t: continue
            n = NOM.match(s)
            if n and len(s) < 190: cur = {'n': n[1] + ' ' + n[2], 'note': n[3].strip(), 'rw': rw, 'l': []}; vus.append(cur); continue
            if re.search(r'DEP INI|INITIAL|HLDG|ATTENTE|^SID|^STAR', s): cur = None
        # une même description peut porter plusieurs noms d'affilée
        for k in range(len(vus) - 2, -1, -1):
            if not vus[k]['l'] and vus[k + 1]['l']: vus[k]['l'] = vus[k + 1]['l']
        for p in vus:
            if not p['l']: rejet['sans tronçon'] += 1; continue
            legs, prec, bon = [], None, True
            for ix, (t, wp, cv, ds, tv, lo, hi, v, fo) in enumerate(p['l']):
                if not wp: continue
                c = ou(wp)
                if not c and ix + 1 < len(p['l']): # point sans coordonnées publiées : retrouvé par la branche suivante, sinon premier virage dans l'axe de piste, laissé de côté
                    u = p['l'][ix + 1]
                    if u[0] == 'TF' and u[1] and ou(u[1]) and u[2] is not None and u[3]: c = loc[wp] = recule(ou(u[1]), u[2], u[3]); rejet[f'retrouvé {wp} {icao}'] += 1
                    elif genre == 'sid' and not legs and t == 'CF': rejet[f'virage omis {wp} {icao}'] += 1; continue
                if not c: bon = False; rejet[f'point {wp} {icao}'] += 1; break
                if t == 'TF' and prec and ds and ds > 1.5 and (abs(dist(prec, c) - ds) > max(.25, .02 * ds) or abs((cap(prec, c) - cv + 180) % 360 - 180) > 1.6): bon = False; rejet[f'tronçon faux {icao}'] += 1; break
                legs.append([wp, lo, hi, v, 1 if fo else 0, tv if tv in ('L', 'R') else 0, cv if t == 'CF' else None]); prec = c
            if not bon or len(legs) < 1: continue
            note = p['note']; O[genre].append({'n': p['n'], 'rw': p['rw'], 'i': 1 if re.search('instruction', note, re.I) else 0, 'c': 'H' if re.search('only', note) and re.search('Propellers', note) and not re.search('Jets', note) else 'J' if re.search('Jets only|for jets|Réservé réacteurs', note) else '', 'l': legs}); garde += 1
    for g in O: # doublons d'une page à l'autre
        v = {}
        for p in O[g]: v[(p['n'], tuple(p['rw']))] = p
        O[g] = list(v.values())
    if O['sid'] or O['star']:
        P = {}
        for g in O:
            for p in O[g]:
                for x in p['l']: P[x[0]] = ou(x[0])
        R[icao] = {'p': P, 'sid': [[p['n'], ' '.join(p['rw']), p['i'], p['c'], p['l']] for p in O['sid']], 'star': [[p['n'], ' '.join(p['rw']), p['i'], p['c'], p['l']] for p in O['star']]}
json.dump({'cycle': CYCLE, 'ad': R}, open('data/procedures.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(garde, 'procédures,', len(R), 'terrains,', os.path.getsize('data/procedures.json') // 1024, 'Ko'); print(rejet.most_common(40)); print({k: (len(v['sid']), len(v['star'])) for k, v in R.items()})
