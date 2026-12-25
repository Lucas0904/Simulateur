#!/usr/bin/env python3
"""Fréquences radio des aérodromes : data/frequences.json, d'après OurAirports (domaine public).
Usage : python3 tools/frequences.py airport-frequencies.csv
Le fichier vient de https://davidmegginson.github.io/ourairports-data/airport-frequencies.csv
Roissy et Orly sont écrits à la main dans js/atc-donnees.js, d'après l'AIP."""
import collections, csv, json, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
KIND = [  # rôle, types OurAirports
    ('atis', r'^ATIS'), ('del', r'^(PFLT|CLD|DEL)'), ('sol', r'^(GND|SOL)'), ('tour', r'^TWR'), ('dep', r'^DEP'),
    ('app', r'^(APP|A/D|ARR)'), ('afis', r'^(AFIS|INFO)'), ('auto', r'^(A/A|CTAF|AUTO|RADIO|RDO)'),
]
ids = {a[0] for a in json.load(open(os.path.join(ROOT, 'data/airports.json')))}
out = collections.defaultdict(dict)
for r in csv.DictReader(open(sys.argv[1], encoding='utf-8')):
    a = r['airport_ident']
    try:
        f = float(r['frequency_mhz'])
    except ValueError:
        continue
    if a not in ids or not 117.9 < f < 137:
        continue
    t = r['type'].upper().replace('AUTO-', 'AUTO ')
    role = next((k for k, p in KIND if re.match(p, t)), None)
    if role:
        khz = round(f * 1000)
        if khz % 100 in (20, 70):  # 121,12 et 121,17 : ancien affichage tronqué des pas de 25 kHz
            khz += 5
        out[a].setdefault(role, []).append(khz)
        n = re.sub(r'\b(APP(ROACH)?|TWR|GND|ATIS|INFO|DEP|SOL|AFIS|GCA)\b', '', r['description'].upper()).strip()
        if role == 'app' and n:
            out[a].setdefault('nom', n.title())
res = {k: {x: (y if isinstance(y, str) else y[:2]) for x, y in v.items()} for k, v in sorted(out.items())}
json.dump(res, open(os.path.join(ROOT, 'data/frequences.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(res), 'aérodromes')
