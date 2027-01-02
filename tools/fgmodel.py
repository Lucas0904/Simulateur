#!/usr/bin/env python3
"""Convertit un avion FlightGear (XML + AC3D) en modèle compact pour le simulateur.

Usage : fgmodel.py <dossier Aircraft contenant l'avion> <model.xml relatif> <sortie> [config.json]
Sortie : <sortie>/model.json, model.bin et les textures en WebP.
config : {"alias": {"Aircraft/X": "chemin"}, "const": {prop: valeur}, "maxtex": 2048, "tex": {nom: taille}, "skip": [motifs]}
"""
import gzip, hashlib, json, math, os, pickle, re, sys, xml.etree.ElementTree as ET
import numpy as np
from PIL import Image

root, main, out = sys.argv[1:4]
cfg = json.load(open(sys.argv[4])) if len(sys.argv) > 4 else {}
const, skip = cfg.get('const', {}), [re.compile(s) for s in cfg.get('skip', [])]
os.makedirs(out, exist_ok=True)

def locate(path, here):
    path = path.strip().replace('\\', '/')
    for a, b in cfg.get('alias', {}).items():
        if path.startswith(a): path = b + path[len(a):]; break
    for p in (os.path.join(here, path), os.path.join(root, path), path):
        if os.path.exists(p): return os.path.normpath(p)
    # noms à la casse différente
    for base in (here, root):
        cur = base
        for part in path.split('/'):
            if part in ('', '.'): continue
            if part == '..': cur = os.path.dirname(cur); continue
            m = [f for f in (os.listdir(cur) if os.path.isdir(cur) else []) if f.lower() == part.lower()]
            if not m: cur = None; break
            cur = os.path.join(cur, m[0])
        if cur and os.path.exists(cur): return cur
    return None

def sgi(path): # anciennes images .rgb de Silicon Graphics, avec ou sans compression, que PIL ne lit pas toutes
    b = open(path, 'rb').read(); magic, rle, bpc, dim, w, h, c = np.frombuffer(b[:12], '>u2,u1,u1,>u2,>u2,>u2,>u2')[0]
    if magic != 474 or bpc != 1: raise ValueError('pas une image SGI')
    c = int(c) if dim > 2 else 1; w, h = int(w), int(h); o = np.zeros((c, h, w), np.uint8)
    if not rle: o[:] = np.frombuffer(b[512:512 + c * h * w], np.uint8).reshape(c, h, w)
    else:
        deb = np.frombuffer(b[512:512 + 4 * h * c], '>u4').reshape(c, h)
        for z in range(c):
            for y in range(h):
                i, x = int(deb[z, y]), 0
                while x < w:
                    k = b[i]; i += 1; n = k & 127
                    if not n: break
                    if k & 128: o[z, y, x:x + n] = np.frombuffer(b[i:i + min(n, w - x)], np.uint8); i += n
                    else: o[z, y, x:x + n] = b[i]; i += 1
                    x += n
    return Image.fromarray(o[:, ::-1].transpose(1, 2, 0).squeeze(), {1: 'L', 2: 'LA', 3: 'RGB', 4: 'RGBA'}[c])

def load_xml(path):
    e = ET.fromstring(re.sub(rb'^[^<]*', b'', open(path, 'rb').read()))
    here = os.path.dirname(path)
    def expand(n, here):
        inc = n.get('include')
        if inc:
            p = locate(inc, here)
            if p:
                sub = load_xml(p); own = {c.tag for c in n}
                for c in list(sub): 
                    if c.tag not in own or c.tag in ('animation', 'model'): n.append(c)
            del n.attrib['include']
        for c in n: expand(c, here)
    expand(e, here); return e

def params(e, over):
    P = {c.tag: (c.text or '') for x in e.findall('params') for c in x}
    P.update(over)
    for n in e.iter():
        m = re.search(r'(?:^|/)params/([\w.-]+)', n.get('alias') or '')
        if m and m.group(1) in P: n.text = P[m.group(1)]
    return P

def num(n, tag, d=0.0):
    t = n.findtext(tag) if n is not None else None
    try: return float(t)
    except (TypeError, ValueError): return d

def rot(axis, deg):
    x, y, z = np.array(axis, float) / (np.linalg.norm(axis) or 1); a = math.radians(deg); c, s = math.cos(a), math.sin(a); C = 1 - c
    m = np.eye(4); m[:3, :3] = [[c + x*x*C, x*y*C - z*s, x*z*C + y*s], [y*x*C + z*s, c + y*y*C, y*z*C - x*s], [z*x*C - y*s, z*y*C + x*s, c + z*z*C]]; return m

def offsets(n):
    m = np.eye(4)
    if n is None: return m
    r = rot((0, 0, 1), num(n, 'heading-deg')) @ rot((1, 0, 0), num(n, 'roll-deg')) @ rot((0, 1, 0), num(n, 'pitch-deg'))
    r[:3, 3] = [num(n, 'x-m'), num(n, 'y-m'), num(n, 'z-m')]; return r

# --- conditions : constantes résolues ici, le reste évalué en vol
def cond(n):
    L = [c for c in (one(x) for x in n) if c is not None]
    return ['and'] + L if len(L) != 1 else L[0]
def one(x):
    if x.tag == 'property': return ['p', (x.text or '').strip().lstrip('/')]
    if x.tag in ('and', 'or'): return [x.tag] + [one(c) for c in x if one(c) is not None]
    if x.tag == 'not': return ['not', cond(x)]
    m = {'less-than': '<', 'greater-than': '>', 'equals': '=', 'not-equals': '!=', 'less-than-equals': '<=', 'greater-than-equals': '>='}.get(x.tag)
    if not m: return None
    v = [['p', (c.text or '').strip().lstrip('/')] if c.tag == 'property' else ['v', (c.text or '').strip()] for c in x if c.tag in ('property', 'value')]
    return [m] + v if len(v) == 2 else None
live = [re.compile(x) for x in cfg['live']] if 'live' in cfg else None # propriétés suivies en vol ; les autres sont figées à leur valeur par défaut
def fixed(p): return const.get(p, 0) if p in const or live is not None and not any(x.search(p) for x in live) else None
def fold(c):
    if c[0] == 'p': v = fixed(c[1]); return c if v is None else v
    if c[0] == 'v':
        try: return float(c[1])
        except ValueError: return c[1]
    a = [fold(x) for x in c[1:]]; known = [not isinstance(x, list) for x in a]
    if c[0] == 'and':
        if any(k and not v for k, v in zip(known, a)): return False
        a = [x for x in a if isinstance(x, list)]; return ['and'] + a if len(a) > 1 else a[0] if a else True
    if c[0] == 'or':
        if any(k and v for k, v in zip(known, a)): return True
        a = [x for x in a if isinstance(x, list)]; return ['or'] + a if len(a) > 1 else a[0] if a else False
    if c[0] == 'not': return (not a[0]) if known[0] else ['not', a[0]]
    if all(known):
        x, y = a
        if isinstance(x, str) != isinstance(y, str): x, y = str(x), str(y)
        return {'<': x < y, '>': x > y, '=': x == y, '!=': x != y, '<=': x <= y, '>=': x >= y}[c[0]]
    return [c[0]] + [x if isinstance(x, list) else ['v', x] for x in a]

# --- AC3D
LU = {} # FGCACHE=<dossier> : garde les fichiers .ac déjà lus, pour reconvertir vite
def load_ac(path):
    c = os.environ.get('FGCACHE') and os.path.join(os.environ['FGCACHE'], hashlib.md5(path.encode()).hexdigest() + '.pkl')
    if c and os.path.exists(c): return pickle.load(open(c, 'rb'))
    r = lit_ac(path)
    if c: LU[c] = r
    return r
def lit_ac(path):
    L = open(path, 'r', errors='replace').read().split('\n'); i = 1; mats = []; objs = []
    def tok(s): return re.findall(r'"[^"]*"|\S+', s)
    def obj(i, T):
        kind = L[i].split()[1]; i += 1; o = dict(name='', tex=None, rep=(1, 1), off=(0, 0), v=[], f=[], crease=cfg.get('crease', 40), kind=kind); loc = np.zeros(3); R = np.eye(3)
        while i < len(L):
            t = tok(L[i])
            if not t: i += 1; continue
            k = t[0]
            if k == 'name': o['name'] = ' '.join(t[1:]).strip('"'); i += 1
            elif k == 'data': i += 2
            elif k == 'texture': o['tex'] = ' '.join(t[1:]).strip('"'); i += 1
            elif k == 'texrep': o['rep'] = (float(t[1]), float(t[2])); i += 1
            elif k == 'texoff': o['off'] = (float(t[1]), float(t[2])); i += 1
            elif k == 'crease': o['crease'] = float(t[1]); i += 1
            elif k == 'loc': loc = np.array(list(map(float, t[1:4]))); i += 1
            elif k == 'rot': R = np.array(list(map(float, t[1:10]))).reshape(3, 3).T; i += 1
            elif k == 'numvert':
                n = int(t[1]); o['v'] = [list(map(float, L[i + 1 + j].split()[:3])) for j in range(n)]; i += 1 + n
            elif k == 'numsurf':
                n = int(t[1]); i += 1
                for _ in range(n):
                    while not L[i].lstrip().startswith('SURF'): i += 1
                    fl = int(L[i].split()[1], 16); i += 1; mt = 0
                    if L[i].startswith('mat'): mt = int(L[i].split()[1]); i += 1
                    r = int(L[i].split()[1]); i += 1; f = [L[i + j].split() for j in range(r)]; i += r
                    if fl & 15 == 0 and r > 2: o['f'].append((mt, fl, [(int(a[0]), float(a[1]), float(a[2])) for a in f]))
            elif k == 'kids':
                n = int(t[1]); i += 1; M = np.eye(4); M[:3, :3] = R; M[:3, 3] = loc; W = T @ M
                if len(o['v']):
                    v = np.c_[np.array(o['v']), np.ones(len(o['v']))] @ W.T; o['v'] = np.c_[v[:, 0], -v[:, 2], v[:, 1]]; objs.append(o)
                for _ in range(n):
                    while i < len(L) and not L[i].startswith('OBJECT'): i += 1
                    if i >= len(L): break
                    i, sub = obj(i, W)
                    if o['kind'] == 'group' and o['name']:
                        for s in sub: s.setdefault('groups', []).append(o['name'])
                    objs_sub = sub
                    o.setdefault('all', []).extend(sub)
                return i, ([o] if len(o['v']) else []) + o.get('all', [])
            else: i += 1
        return i, []
    while i < len(L):
        if L[i].startswith('MATERIAL'):
            m = re.search(r'rgb (\S+) (\S+) (\S+).*?emis (\S+) (\S+) (\S+)\s+spec (\S+) (\S+) (\S+)\s+shi (\S+)\s+trans (\S+)', L[i]); mats.append([float(x) for x in m.groups()]); i += 1
        elif L[i].startswith('OBJECT'): i, _ = obj(i, np.eye(4))
        else: i += 1
    return mats, objs

def decoupe(p, n):
    """Triangles d'un polygone : éventail s'il est convexe, sinon oreilles coupées une à une"""
    ev = [(0, k, k + 1) for k in range(1, len(p) - 1)]
    if len(p) < 4: return ev
    tour = lambda a, b, c: np.cross(p[b] - p[a], p[c] - p[a]) @ n
    if all(tour(*t) > -1e-12 for t in ev): return ev
    L, R = list(range(len(p))), []
    while len(L) > 3:
        m = None
        for i in range(len(L)):
            a, b, c = L[i - 1], L[i], L[(i + 1) % len(L)]; s = tour(a, b, c)
            if s <= 1e-14: continue
            if any(q not in (a, b, c) and min(tour(a, b, q), tour(b, c, q), tour(c, a, q)) > -1e-14 and min(np.abs(p[q] - p[k]).max() for k in (a, b, c)) > 1e-9 for q in L): continue
            j = np.linalg.norm(p[a] - p[c]); m = (j, i) if m is None or j < m[0] else m
        if m is None: # polygone dégénéré : on retire le point le plus plat
            i = min(range(len(L)), key=lambda i: abs(tour(L[i - 1], L[i], L[(i + 1) % len(L)])))
        else: i = m[1]; R.append((L[i - 1], L[i], L[(i + 1) % len(L)]))
        L.pop(i)
    return R + [tuple(L)]
def tris(o):
    """Triangles avec normales lissées sous l'angle de pli ; renvoie {matière: (pos, nrm, uv)}"""
    if '_t' in o: return o['_t']
    V = o['v']; F = []; 
    for mt, fl, f in o['f']:
        idx = [a[0] for a in f]; p = V[idx]; n = np.zeros(3)
        for a in range(len(p)): q, r = p[a], p[(a + 1) % len(p)]; n += np.cross(q, r)
        l = np.linalg.norm(n)
        if l < 1e-14: continue
        F.append((mt, fl, f, n / l, l))
    at = {}
    for k, (mt, fl, f, n, l) in enumerate(F):
        for a in f: at.setdefault(a[0], []).append(k)
    c = math.cos(math.radians(o['crease'])); res = {}
    for mt, fl, f, n, l in F:
        P, N, U = res.setdefault((mt, bool(fl & 0x20)), ([], [], [])); vs = []
        for i, u, v in f:
            nn = n
            if fl & 0x10:
                nn = sum((F[k][3] * F[k][4] for k in at[i] if F[k][3] @ n >= c), np.zeros(3)); q = np.linalg.norm(nn); nn = nn / q if q > 1e-12 else n
            vs.append((V[i], nn, (u * o['rep'][0] + o['off'][0], v * o['rep'][1] + o['off'][1])))
        for t in decoupe([w[0] for w in vs], n):
            for w in (vs[t[0]], vs[t[1]], vs[t[2]]): P.append(w[0]); N.append(w[1]); U.append(w[2])
    o['_t'] = res = {k: tuple(np.array(x) for x in v) for k, v in res.items()}
    return res

# --- animations
def axis(n, V={}):
    a, c = n.find('axis'), n.find('center')
    on = (a.findtext('object-name') or '').strip() if a is not None else ''
    if on:
        if on not in V or len(V[on]) < 2: return np.zeros(3), np.zeros(3)
        p, q = V[on][0], V[on][1]; d = q - p; return d / (np.linalg.norm(d) or 1), (p + q) / 2
    if a is not None and a.find('x1-m') is not None:
        p = np.array([num(a, k + '1-m') for k in 'xyz']); q = np.array([num(a, k + '2-m') for k in 'xyz']); d = q - p; ctr = (p + q) / 2
    else: d = np.array([num(a, k) for k in 'xyz']); ctr = np.zeros(3)
    if c is not None and c.find('x-m') is not None or c is not None and c.find('y-m') is not None or c is not None and c.find('z-m') is not None: ctr = np.array([num(c, k + '-m') for k in 'xyz'])
    l = np.linalg.norm(d); return (d / l if l else d), ctr
def interp(n):
    t = n.find('interpolation'); return sorted([[num(e, 'ind'), num(e, 'dep')] for e in t.findall('entry')]) if t is not None else None
R6 = lambda a: [round(float(x), 6) for x in a]
def anims(e, V={}):
    r = []; gr = {}
    for a in e.findall('animation'):
        ty = (a.findtext('type') or 'none').strip(); names = [x.text.strip() for x in a.findall('object-name') if x.text]
        if cfg.get('groupes'): # une animation nommée sans type déclare un groupe d'objets
            names = [y for x in names for y in gr.get(x, [x])]
            if a.find('type') is None and a.find('name') is not None: gr[a.findtext('name').strip()] = names; continue
        prop = (a.findtext('property') or '').strip().lstrip('/')
        ty = {'knob': 'rotate', 'slider': 'translate'}.get(ty, ty) if cfg.get('knob') else ty; c = a.find('condition'); cd = fold(cond(c)) if c is not None else True; cd = cd if isinstance(cd, list) else bool(cd); o = None
        if ty in ('rotate', 'spin', 'translate'):
            d, ctr = axis(a, V); o = dict(t=ty, p=prop, a=R6(d), f=num(a, 'factor', 1), o=num(a, 'offset-deg', 0) if ty != 'translate' else num(a, 'offset-m', 0) * num(a, 'factor', 1))
            if ty != 'translate': o['c'] = R6(ctr)
            it = interp(a)
            if it: o['i'] = it
            for k, q in (('lo', 'min-deg' if ty != 'translate' else 'min-m'), ('hi', 'max-deg' if ty != 'translate' else 'max-m')):
                v = a.findtext(q) or a.findtext(q.split('-')[0])
                if v: o[k] = float(v)
        elif ty == 'select' and c is not None: o = dict(t='select')
        elif ty in ('textranslate', 'texrotate'):
            ax = a.find('axis'); o = dict(t=ty, p=prop, a=R6([num(ax, 'x'), num(ax, 'y')]), f=num(a, 'factor', 1), s=num(a, 'step', 0), sc=num(a, 'scroll', 0), b=num(a, 'bias', 0), o=num(a, 'offset-deg', 0)); it = interp(a); c2 = a.find('center')
            if c2 is not None: o['c'] = [num(c2, 'x'), num(c2, 'y')]
            if it: o['i'] = it
        elif ty == 'scale':
            o = dict(t='scale', p=prop, f=[num(a, k + '-factor', 0) for k in 'xyz'], o=[num(a, k + '-offset', 1) for k in 'xyz'], c=R6([num(a.find('center'), k + '-m') for k in 'xyz'])); it = interp(a)
            if it: o['i'] = it
        elif ty == 'material':
            em = a.find('emission'); tx = a.findtext('texture'); o = dict(t='mat')
            if tx and not tx.strip().endswith('.rgb'): o['tex'] = tx.strip()
            if em is not None: o['e'] = [num(em, k, 0) for k in ('red', 'green', 'blue')]; o['p'] = (em.findtext('factor-prop') or prop or '').strip().lstrip('/')
            if not a.findtext('texture') and em is None: o = None
        if o is None or cd is False and ty != 'select': continue
        if ty in ('rotate', 'spin', 'translate') and (not np.any(o['a']) or prop and fixed(prop) is not None): # position figée
            v = float(fixed(prop) or 0) if prop and ty != 'spin' else 0; x = o.get('i'); v = (np.interp(v, [p[0] for p in x], [p[1] for p in x]) if x else v * o['f'] + o['o']) if ty != 'spin' else 0; v = min(max(v, o.get('lo', v)), o.get('hi', v))
            if abs(v) < 1e-9 or not np.any(o['a']): continue
            M = np.eye(4)
            if ty == 'translate': M[:3, 3] = np.array(o['a']) * v
            else: M = rot(o['a'], v); M[:3, 3] = np.array(o['c']) - M[:3, :3] @ np.array(o['c'])
            r.append((names, {'t': 'fix', 'M': M})); continue
        if cfg.get('uvfixe') and ty == 'textranslate' and fixed(prop) is not None and cd is True and 'i' not in o: r.append((names, {'t': 'uv', 'd': [x * fixed(prop) * o['f'] for x in o['a']]})); continue # texture décalée une fois pour toutes
        if ty in ('textranslate', 'texrotate', 'scale') and fixed(prop) is not None and not isinstance(cd, list): continue
        if ty == 'material' and 'e' in o and live is not None and fixed(o['p']) == 0 and 'tex' not in o: continue
        if ty == 'select': o['q'] = cd
        elif cd is not True: o['q'] = cd
        r.append((names, o))
    return r

parts, texs, props, miss = [], {}, set(), set()
skipobj = [re.compile(x) for x in cfg.get('skipobj', [])]; screens = []
def model(path, chain, over={}):
    if any(s.search(path) for s in skip): return
    here = os.path.dirname(path)
    if path.endswith('.ac'): e, ac = ET.Element('PropertyList'), path
    else:
        e = load_xml(path); params(e, over); p = e.findtext('path'); ac = locate(p, here) if p else None
        if p and not ac: miss.add(p)
        chain = chain + [offsets(e.find('offsets'))]
    mats, objs = load_ac(ac) if ac and ac.endswith('.ac') else ([], [])
    A = anims(e, {ob['name']: ob['v'] for ob in objs}); every = [o for n, o in A if not n and o['t'] != 'mat']
    if cfg.get('heirs') and A: chain = chain + [{'t': 'heir', 'A': A}] # animations d'un modèle parent visant un objet d'un sous-modèle
    own = lambda name, groups=(): [o for n, o in A if name in n or any(g in n for g in groups)] 
    if ac and ac.endswith('.ac'):
        seen = set()
        for ob in objs:
            if id(ob) in seen: continue
            seen.add(id(ob)); ch = chain + every + own(ob['name'], ob.get('groups', ()))
            ch = [y for x in ch for y in ([o for n, o in x['A'] if ob['name'] in n and x['A'] is not A] if isinstance(x, dict) and x['t'] == 'heir' else [x])]
            if any(isinstance(x, dict) and x['t'] == 'select' and x['q'] is False for x in ch): continue
            if ob['name'] in cfg.get('screens', []): screens.append((ob['name'], ch, ob['v'])); continue
            if any(x.search(ob['name']) for x in skipobj): continue
            if any(re.search(r['src'], ac) and not re.search(r['name'], ob['name']) for r in cfg.get('garde', [])): continue # d'un fichier, ne garder que certains objets
            tex = ob['tex']
            for x in ch:
                if isinstance(x, dict) and x.get('tex'): tex = x['tex']
            tex = next((t for r, t in cfg.get('peint', {}).items() if re.search(r, ob['name'])), tex) # pièces dont la livrée est posée par une animation
            tp = None
            if tex:
                tp = locate(tex, os.path.dirname(ac)) or locate(tex, here) or locate(os.path.basename(tex), os.path.dirname(ac))
                if not tp and tex.endswith('.rgb'): tp = locate(tex[:-4] + '.png', os.path.dirname(ac)) # converti par l'auteur sans corriger le modèle
                if not tp: miss.add(tex)
            for (mt, two), (P, N, U) in tris(ob).items(): parts.append(dict(name=ob['name'], src=os.path.relpath(ac, root), tex=tp, mat=mats[mt] if mt < len(mats) else [1]*3+[0]*3+[0]*3+[0, 0], two=two, ch=ch, P=np.array(P), N=np.array(N), U=np.array(U)))
    for n in e.findall('text'): # afficheurs à segments : position, sens de lecture, vertical, taille, alignement
        nm = (n.findtext('name') or '').strip()
        if nm in cfg.get('texts', []):
            M = Q.copy()
            for x in chain + every + [offsets(n.find('offsets'))]:
                if isinstance(x, np.ndarray): M = M @ x
            texts.append(dict(name=nm, o=R6(M[:3, 3]), u=R6(M[:3, 0]), v=R6(M[:3, 1]), s=num(n, 'character-size', .008), al=(n.findtext('alignment') or 'center').split('-')[0]))
    for m in e.findall('model'):
        p = m.findtext('path'); c = m.find('condition')
        if c is not None and fold(cond(c)) is False: continue
        q = locate(p, here) if p else None
        if not q: miss.add(p); continue
        nm = (m.findtext('name') or '').strip(); ch = chain + every + (own(nm) if nm else [])
        if any(isinstance(x, dict) and x['t'] == 'select' and x['q'] is False for x in ch): continue
        model(q, ch + [offsets(m.find('offsets'))], {c.tag: (c.text or '') for c in (m.findall('overlay/params/*'))})

# repère du simulateur : droite, haut, arrière
Q = np.eye(4); Q[:3, :3] = [[0, 1, 0], [0, 0, 1], [1, 0, 0]]; texts = []
model(locate(main, root), [])
def allege(P, U, tex, err):
    """Réduit une pièce trop détaillée (soupe de triangles) sans bouger la surface de plus de `err` mètres, puis refait les normales."""
    import meshoptimizer as mo
    W = np.c_[np.round(P, 5), np.round(U, 4)] if tex else np.round(P, 5)
    uq, I = np.unique(W, axis=0, return_inverse=True); I = I.ravel().astype(np.uint32); V = uq[:, :3].astype(np.float32) - uq[:, :3].mean(0).astype(np.float32); V = np.ascontiguousarray(V)
    out_ = np.zeros(len(I), np.uint32); n = mo.simplify(out_, I, V, target_index_count=3, target_error=err, options=mo.SIMPLIFY_ERROR_ABSOLUTE | mo.SIMPLIFY_PRUNE); I = out_[:n]
    P = uq[I, :3]; U = uq[I, 3:] if tex else np.zeros((n, 2)); T = P.reshape(-1, 3, 3); F = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); ok = np.linalg.norm(F, axis=1) > 1e-14; k = np.repeat(ok, 3); P, U, F = P[k], U[k], F[ok]
    if not len(P): return P, P, U
    d = F / np.linalg.norm(F, axis=1, keepdims=True); _, g = np.unique(np.round(P, 5), axis=0, return_inverse=True); g = g.ravel(); o = np.argsort(g, kind='stable'); c = np.bincount(g); deb = np.r_[0, np.cumsum(c)[:-1]] # lissage entre faces à moins de 40°
    i = np.repeat(np.arange(len(P)), c[g]); m = np.arange(len(i)) - np.repeat(np.cumsum(c[g]) - c[g], c[g]); j = o[deb[g[i]] + m]; fi, fj = i // 3, j // 3; v = (d[fi] * d[fj]).sum(1) > .766
    N = np.zeros_like(P); [np.add.at(N[:, q], i[v], F[fj[v], q]) for q in range(3)]; return P, N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12), U
avant = apres = 0
groups = {}; inside = re.compile(cfg['inside']) if 'inside' in cfg else None
for p in parts:
    ops, M = [], Q.copy(); emis = None
    for x in p['ch']:
        if isinstance(x, np.ndarray): M = M @ x
        elif x['t'] == 'fix': M = M @ x['M']
        elif x['t'] == 'uv': p['U'] = p['U'] + np.array(x['d'])
        elif x['t'] == 'mat':
            if 'e' in x: emis = {'e': x['e'], 'p': x['p'], **({'q': x['q']} if 'q' in x else {})}
        elif x['t'] == 'select' and x['q'] is True: pass
        else:
            o = dict(x)
            if 'c' in o and o['t'] in ('rotate', 'spin', 'scale'): o['c'] = R6((M @ np.array(o['c'] + [1]))[:3])
            if o['t'] in ('rotate', 'spin', 'translate'): o['a'] = R6(M[:3, :3] @ np.array(o['a']))
            ops.append(o); [props.add(o['p']) for _ in [0] if o.get('p')]
    # toutes les opérations sont exprimées dans le repère final : les sommets portent déjà la partie fixe
    P = (np.c_[p['P'], np.ones(len(p['P']))] @ M.T)[:, :3]; N = p['N'] @ M[:3, :3].T
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    # Les ops étant toutes appliquées de l'extérieur vers l'intérieur en repère final, l'ordre reste celui de la chaîne.
    for r in cfg.get('drop', []): # triangles à retirer au-delà d'une limite vers l'arrière
        if re.search(r['name'], p['name']):
            m = np.repeat(P[:, 2].reshape(-1, 3).mean(1) < r['z'], 3); P, N, p['U'] = P[m], N[m], p['U'][m]
    if not len(P): continue
    for r in cfg.get('vide', []): # triangles à retirer d'une boîte [min, max] du repère du simulateur : place faite à des pièces redessinées
        if re.search(r.get('name', ''), p['name']) and re.search(r.get('src', ''), p['src']):
            g = P.reshape(-1, 3, 3).mean(1); m = np.repeat(~((g >= r['min']) & (g <= r['max'])).all(1), 3); P, N, p['U'] = P[m], N[m], p['U'][m]
    if not len(P): continue
    for r in cfg.get('split', []): # partie arrière d'une pièce passée dans une autre matière
        if p['name'] == r['name'] and not p.get('done'):
            m = np.repeat(P[:, 2].reshape(-1, 3).mean(1) > r['z'], 3)
            if m.any():
                k = json.dumps([r, p['two']]); g = groups.setdefault(k, dict(tex=None, mat=r['mat'], two=p['two'], ops=[], em=None, inn=False, names=[r['as']], P=[], N=[], U=[])); g['P'].append(P[m]); g['N'].append(N[m]); g['U'].append(p['U'][m]); P, N, p['U'] = P[~m], N[~m], p['U'][~m]
    if not len(P): continue
    for r in cfg.get('simplifie', []): # première règle qui convient : {name, src, err (m), min (triangles)}
        if re.search(r.get('name', ''), p['name']) and re.search(r.get('src', ''), p['src']):
            if len(P) // 3 > r.get('min', 40) and r['err']: avant += len(P) // 3; P, N, p['U'] = allege(P, p['U'], p['tex'], r['err']); apres += len(P) // 3
            break
    if not len(P): continue
    tn = None
    if p['tex']:
        if p['tex'] not in texs:
            b = re.sub(r'\W+', '-', os.path.splitext(os.path.relpath(p['tex'], os.path.join(root, os.path.dirname(main))))[0]).strip('-').lower(); texs[p['tex']] = b
        tn = texs[p['tex']]
    key = json.dumps([tn, [round(v, 3) for v in p['mat']] , p['two'], ops, emis, bool(inside and inside.search(p['src'])), p['name'] if cfg.get('names') or p['name'] in cfg.get('keep', []) else ''], sort_keys=True)
    g = groups.setdefault(key, dict(tex=tn, mat=p['mat'], two=p['two'], ops=ops, em=emis, inn=bool(inside and inside.search(p['src'])), names=[], P=[], N=[], U=[])); g['P'].append(P); g['N'].append(N); g['U'].append(p['U'])
    if p['name'] not in g['names']: g['names'].append(p['name'])
SC = []
for name, ch, v in screens: # écran : coin bas gauche, vecteurs largeur et hauteur
    M = Q.copy()
    for x in ch:
        if isinstance(x, np.ndarray): M = M @ x
    lo, hi = v.min(0), v.max(0); w = lambda q: (M @ np.array([*q, 1]))[:3]; o = w((hi[0], lo[1], lo[2])); SC.append(dict(name=name, o=R6(o), w=R6(w((hi[0], hi[1], lo[2])) - o), h=R6(w((hi[0], lo[1], hi[2])) - o)))
bin_ = bytearray(); J = []
for g in groups.values():
    P, N, U = (np.concatenate(g[k]).astype(np.float32) for k in 'PNU')
    A = np.c_[np.round(P, 5), np.round(N, 3), np.round(U, 5)].astype(np.float32); uq, inv = np.unique(A, axis=0, return_inverse=True); inv = inv.ravel()
    lo, hi = uq[:, :3].min(0), uq[:, :3].max(0); sz = np.maximum(hi - lo, 1e-6)
    pos = np.round((uq[:, :3] - lo) / sz * 65535).astype(np.uint16); nn = np.round(uq[:, 3:6] * 127).astype(np.int8); uv = uq[:, 6:].astype(np.float32); I = inv.astype(np.uint32 if len(uq) > 65535 else np.uint16)
    def put(a):
        while len(bin_) % 4: bin_.append(0)
        o = len(bin_); bin_.extend(a.tobytes()); return o
    d = dict(n=len(uq), i=len(I), w=int(I.itemsize), op=put(np.c_[pos, np.zeros(len(pos), np.uint16)]), on=put(np.c_[nn, np.zeros(len(nn), np.int8)]), ou=put(uv), oi=put(I), lo=R6(lo), sz=R6(sz), m=[round(v, 3) for v in g['mat']], name=g['names'][:4])
    if g['tex']: d['tex'] = g['tex']
    if g['two']: d['two'] = 1
    if g['inn']: d['in'] = 1
    if g['ops']: d['ops'] = g['ops']
    for a in cfg.get('ajoute', []): # animation ajoutée devant celles du modèle
        if re.search(a['name'], d['name'][0]): d['ops'] = [a['op']] + d.get('ops', [])
    if g['em']: d['em'] = g['em']
    J.append(d)
T = {}
for p, n in texs.items():
    p = cfg.get('replace', {}).get(n, p)
    try: im = sgi(p) if re.search(r'\.(rgba?|sgi)$', p) else Image.open(p)
    except Exception: im = Image.new('RGB', (4, 4), (160, 160, 160)); print('image illisible, gris à la place :', p) # anciens .rgb
    im = im.convert('RGBA' if 'A' in im.getbands() or im.mode == 'P' and 'transparency' in im.info else 'RGB'); mx = cfg.get('tex', {}).get(n, cfg.get('maxtex', 1024)); k = min(1, mx / max(im.size)); size = [max(4, round(s * k)) for s in im.size]
    a = 0
    if im.mode == 'RGBA':
        h = np.array(im)[..., 3]; a = 0 if h.min() > 250 else 1 if ((h > 12) & (h < 243)).mean() < .04 else 2
        if not a: im = im.convert('RGB')
    if n in cfg.get('lift', {}): # relève les teintes très sombres sans toucher aux claires
        g = cfg['lift'][n]; lut = [min(255, round(v + g * v / 43 * 2.718281828 ** (1 - v / 43))) for v in range(256)]; im = im.point(lut * 3 + (list(range(256)) if im.mode == 'RGBA' else []))
    if k < 1: im = im.resize(size, Image.LANCZOS)
    im.save(f'{out}/{n}.webp', quality=cfg.get('q', 86), method=6); T[n] = dict(a=a, s=size)
open(f'{out}/model.bin', 'wb').write(bin_) if not cfg.get('gz') else open(f'{out}/model.bin.gz', 'wb').write(gzip.compress(bytes(bin_), 9, mtime=0)); json.dump(dict(parts=J, tex=T, screens=SC, **({'texts': texts} if texts else {}), **({'gz': 1} if cfg.get('gz') else {})), open(f'{out}/model.json', 'w'), separators=(',', ':'))
print(len(parts), 'objets ->', len(J), 'pièces ;', sum(g['i'] for g in J) // 3, 'triangles ;', len(bin_) // 1024, 'Ko ;', len(T), 'textures', sum(os.path.getsize(f'{out}/{n}.webp') for n in T) // 1024, 'Ko')
avant and print('simplifié :', avant, '->', apres, 'triangles')
print('manquants :', sorted(x for x in miss if x)); print('propriétés :'); [print('  ', p) for p in sorted(props)]
for c, r in LU.items(): pickle.dump(r, open(c, 'wb'))
