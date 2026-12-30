"""Tuiles fabriquées pour les Antilles : même contenu que les services en ligne, lu dans data/antilles (None si la tuile n'y est pas)."""
import gzip, os, struct
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'antilles')
P = {}
def topo(x, y):
    f = f'{D}/topo/{x >> 3}-{y >> 3}.gz'
    if f not in P: P[f] = gzip.decompress(open(f, 'rb').read()) if os.path.exists(f) else None
    b = P[f]
    if b is None: return None
    L = struct.unpack('<64I', b[:256]); i = (y & 7) * 8 + (x & 7); o = 256 + sum(L[:i]); return b[o:o + L[i]]
def relief(z, x, y):
    f = f'{D}/relief/{z}-{x}-{y}.png'; return open(f, 'rb').read() if os.path.exists(f) else None
