#!/usr/bin/env python3
"""Postes sans numéro loin de toute aérogare (anciennes bases, usines) : réservés aux avions d'affaires.

Les données d'OpenStreetMap ne disent pas à quels avions sert un poste sans nom. Sans ce tri, un vol de ligne
pouvait partir d'un ancien abri militaire. À relancer après tools/aerodromes.py : python3 tools/gares.py [--ecrit]
"""
import json, math, os, subprocess, sys, urllib.parse

LOIN = 420  # mètres entre le poste et l'aérogare la plus proche


def wfs(layer, cql, n=5000):
    u = ('https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&SRSNAME=EPSG:4326&TYPENAMES=BDTOPO_V3:'
         f'{layer}&OUTPUTFORMAT=application/json&COUNT={n}&CQL_FILTER=' + urllib.parse.quote(cql))
    return json.loads(subprocess.run(['curl', '-sS', '-m', '100', u], capture_output=True, text=True, check=True).stdout)['features']


def lire(a):
    return a[0], a[5], a[6]


def points(c):
    if isinstance(c[0], (int, float)):
        yield c
    else:
        for q in c:
            yield from points(q)


if __name__ == '__main__':
    G = [[(p[0], p[1]) for p in points(f['geometry']['coordinates'])] for f in wfs('equipement_de_transport', "nature='Aérogare'")]
    A = json.load(open('data/airports.json'))

    for a in A:
        ident, lat, lon = lire(a)
        f = f'data/aero/{ident}.json'
        if not os.path.exists(f):
            continue
        d = json.load(open(f))
        k = math.cos(math.radians(lat))
        T = [((x - lon) * k * 111320, (lat - y) * 111320) for g in G for x, y in g if abs(x - lon) < .08 and abs(y - lat) < .06]
        gros = [s for s in d['s'] if s[3] <= 1]
        if not T or not gros:
            continue
        dist = lambda s: min(math.hypot(s[0] / 10 - x, s[1] / 10 - z) for x, z in T)
        lim = LOIN if sum(dist(s) < LOIN / 3 for s in gros) < 8 else LOIN / 3  # assez de postes au contact : ne garder qu'eux
        loin = [s for s in gros if not s[4] and dist(s) > lim]
        reste = [s for s in gros if s[3] == 0 and s not in loin]
        if not reste:  # garder au moins les postes gros-porteurs du terrain
            loin = [s for s in loin if s[3]]
        if len(loin) > .9 * len(gros):  # plateforme de fret : ses postes sont loin de l'aérogare exprès
            loin = []
        print(ident, len(gros), 'gros postes,', len(loin), 'loin')
        rangs = [i for i, s in enumerate(d['s']) if s in gros and not s[4] and s not in loin]
        for i, s in zip(rangs, sorted((d['s'][i] for i in rangs), key=dist)):  # premier poste proposé : le plus près de l'aérogare
            d['s'][i] = s
        if '--ecrit' in sys.argv:
            for s in loin:
                s[3] = 2
            json.dump(d, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
