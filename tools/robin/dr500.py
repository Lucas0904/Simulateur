# DR500 tiré du modèle du DR400 : python3 tools/robin/dr500.py (depuis la racine)
# Cotes du manuel de vol : longueur 7,22 m, cabine large de 1,20 m et haute de 1,30 m. Le modèle fait 6,91 m, 1,10 m et 1,25 m.
import json, numpy as np, copy
A, B = 'assets/dr400/', 'assets/dr500/'; j = json.load(open(A + 'model.json')); b = bytearray(open(A + 'model.bin', 'rb').read())
S = lambda x, a, c: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (c - a), 0, 1))
def f(p, leg=1):
    p = np.atleast_2d(np.asarray(p, float)).copy(); x, y, z = p.T.copy(); a = np.abs(x); cab = S(z, -2.75, -1.95) * (1 - S(z, .3, 2.3))
    p[:, 0] += np.sign(x) * .05 * S(a, .44, .54) * (1 - S(a, .7, 1.3)) * cab # largeur
    p[:, 1] += .05 * S(y, .45, .8) * S(z, -1.95, -1.55) * (1 - S(z, .5, 2.2)) # hauteur du toit
    h = S(y, .0, .2) # vitres arrière et cabine allongées, puis tout l'arrière du fuselage
    p[:, 2] += .15 * (h * S(z, -.9, 0) + (1 - h) * S(z, -.05, .27)) - .16 * (1 - S(z, -3.05, -2.1)) * leg; return p
for i, p in enumerate(j['parts']):
    leg = .25 if i in (8, 9, 10) else 1; q = np.frombuffer(b, '<u2', p['n'] * 4, p['op']).reshape(-1, 4).copy(); v = f(q[:, :3] / 65535 * p['sz'] + p['lo'], leg); lo = v.min(0); sz = np.maximum(v.max(0) - lo, 1e-6)
    q[:, :3] = np.round((v - lo) / sz * 65535); b[p['op']:p['op'] + q.nbytes] = q.tobytes(); p['lo'] = [round(float(k), 6) for k in lo]; p['sz'] = [round(float(k), 6) for k in sz]
    for o in p.get('ops') or []:
        if len(o.get('c') or []) == 3: o['c'] = [round(float(k), 6) for k in f(o['c'], leg)[0]]
    p.pop('sans', None)
for s in j['screens']: s['o'] = [round(float(k), 6) for k in f(s['o'])[0]]
j['parts'][212]['sans'] = 1 # plaque « moteur de 118 cv »
h = j['parts'][28]; h['m'][:3] = [.16, .34, .95] # bouton bleu : commande d'hélice
open(B + 'model.bin', 'wb').write(b); json.dump(j, open(B + 'model.json', 'w'), separators=(',', ':'), ensure_ascii=False)
P = [np.array(p['lo']) for p in j['parts']]; Q = [np.array(p['lo']) + p['sz'] for p in j['parts']]; print('taille', (np.max(Q, 0) - np.min(P, 0)).round(2))
