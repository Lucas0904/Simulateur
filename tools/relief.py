"""Relief de la France au niveau 9 (tuiles Terrarium), en un seul fichier, pour les essais sans affichage.
python3 tools/relief.py /tmp/relief9.bin : en-tête x0 y0 colonnes lignes (int32), puis mètres en int16. Aussi importé par tools/approches.py."""
import io, sys, urllib.request, concurrent.futures as cf
import numpy as np
from PIL import Image
Z, X0, Y0, NX, NY = 9, 248, 169, 23, 24

def tuile(k):
    for _ in range(4):
        try: return k, np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png', timeout=30).read())).convert('RGB')).astype(np.int32)
        except Exception as e: err = e
    raise err

def grille():
    G = np.zeros((NY * 256, NX * 256), np.int16)
    with cf.ThreadPoolExecutor(16) as ex:
        for (x, y), a in ex.map(tuile, [(X0 + i, Y0 + j) for i in range(NX) for j in range(NY)]):
            G[(y - Y0) * 256:(y - Y0 + 1) * 256, (x - X0) * 256:(x - X0 + 1) * 256] = np.maximum(0, a[..., 0] * 256 + a[..., 1] - 32768)
    return G

if __name__ == '__main__':
    with open(sys.argv[1], 'wb') as f: np.array([X0, Y0, NX * 256, NY * 256], np.int32).tofile(f); grille().tofile(f)
