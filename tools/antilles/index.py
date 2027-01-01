#!/usr/bin/env python3
"""Écrit js/antilles-index.js : liste compacte des tuiles présentes dans data/antilles."""
import json, os, re, collections
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); D = f'{R}/data/antilles'
def compact(T):
    L = collections.defaultdict(list)
    for x, y in sorted(T): L[y].append(x)
    o = []
    for y, X in sorted(L.items()):
        q, a = [], X[0]
        for i, x in enumerate(X):
            if i + 1 == len(X) or X[i + 1] != x + 1:
                q.append(str(a) if a == x else f'{a}-{x}'); a = X[i + 1] if i + 1 < len(X) else 0
        o.append(f"{y}:{','.join(q)}")
    return ';'.join(o)
def ecrit():
    S = {'relief': collections.defaultdict(set), 'seul': collections.defaultdict(set), 'fond': collections.defaultdict(set), 'topo': {12: set()}}
    for f in os.listdir(f'{D}/relief'):
        z, x, y = map(int, re.findall(r'\d+', f)); S['relief'][z].add((x, y))
    for f in os.listdir(f'{D}/topo'): S['topo'][12].add(tuple(map(int, re.findall(r'\d+', f))))
    F = f'{D}/fond.json'; fond = {tuple(t) for t in json.load(open(F))} if os.path.exists(F) else set()
    if os.path.isdir(f'{D}/photo'):
        for f in os.listdir(f'{D}/photo'):
            z, x, y = map(int, re.findall(r'\d+', f.split('.')[0])); S['fond' if (z, x, y) in fond else 'seul'][z].add((x, y))
    F = f'{D}/blanc.json'; S['blanc'] = {15: {tuple(t) for t in json.load(open(F))} if os.path.exists(F) else set()}
    I = {k: {str(z): compact(t) for z, t in sorted(v.items())} for k, v in S.items()}
    open(f'{R}/js/antilles-index.js', 'w').write('// Écrit par tools/antilles/index.py : tuiles préparées, « rangée:colonnes »\nexport const I = ' + json.dumps(I, separators=(',', ':')) + ';\n')
if __name__ == '__main__': ecrit()
