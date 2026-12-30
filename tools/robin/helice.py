# Disque flou de l'hélice bipale des Robin : python3 tools/robin/helice.py (depuis la racine)
import numpy as np
from PIL import Image
N = 256; y, x = (np.mgrid[0:N, 0:N] + .5 - N / 2) / (N / 2); r = np.hypot(x, y); t = np.arctan2(y, x)
pale = np.abs(np.cos(t)) ** 5 # traînée des deux pales
a = np.where(r < .985, (.34 + .5 * pale) * (1.05 - .45 * r), 0) * np.clip((.985 - r) / .02, 0, 1); c = np.full((N, N, 3), 62.)
b = (r > .885) & (r < .955); c[b] = (232, 226, 210); a[b] *= 1.15 # bouts de pale blancs
Image.fromarray(np.dstack([c, np.clip(a, 0, 1) * 255]).astype(np.uint8), 'RGBA').save('assets/dr400/prop.webp', quality=90, method=6)
