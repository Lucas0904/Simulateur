"""Repeint la texture du fuselage A320 (livrée d'usine verte) en livrée blanche et bleue sans marque réelle.
Usage : a320_peinture.py <Fuse-Main.png> <sortie.png>"""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
src = Image.open(sys.argv[1]).convert('RGBA'); N = 2048; k = N / 1024; im = src.resize((N, N), Image.LANCZOS); alpha = im.getchannel('A'); rgb = im.convert('RGB')
A = np.asarray(rgb).astype(np.float32) / 255; hsv = np.asarray(rgb.convert('HSV')).astype(np.float32); H, S, V = hsv[..., 0] * 360 / 255, hsv[..., 1] / 255, hsv[..., 2] / 255
yy, xx = np.mgrid[0:N, 0:N] / k; box = lambda a, b, c, d: (xx >= a) & (xx < c) & (yy >= b) & (yy < d)
# détail : écart à la teinte voisine, pour garder tôles, vis et panneaux
small = np.asarray(Image.fromarray((V * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.MedianFilter(9))).astype(np.float32) / 255
det = np.clip(V / np.maximum(small, .12), .45, 1.12)
primer = (S > .13) & (((H > 28) & (H < 95)) | ((H > 180) & (H < 230)))
def lay(m, c, d=det):
    A[m] = (np.array(c) * d[m][:, None]).clip(0, 1)
body = box(0, 58, 1024, 442); wings = box(100, 442, 780, 1024) | box(780, 632, 1024, 1024)
lay(primer & body, (.93, .94, .95)); lay(primer & wings, (.70, .72, .74))
dark = (V < .13) & (S < .3); soft = lambda m, r: np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(r))) / 255.
blk = dark & (soft(dark, 9) > .8); blk = soft(blk, 10) > .02; lay(dark & blk & (box(285, 118, 602, 326)), (.93, .94, .95), np.ones_like(det)); lay(dark & blk & (box(0, 100, 66, 345)), (.86, .87, .88), np.ones_like(det))
# dérive bleue
tail = box(780, 440, 1010, 656) & ~((S < .06) & (V > .9)) & ~box(955, 632, 1024, 660) & ~box(780, 650, 830, 660)
A[tail] = np.array([.045, .13, .33]) + .05 * (1 - (yy[tail][:, None] - 440) / 215)
im = Image.fromarray((A * 255).astype(np.uint8)); d = ImageDraw.Draw(im)
F = lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(s * k))
def text(t, cx, cy, s, col, flip=False, bg=None):
    w = Image.new('RGBA', (int(400 * k), int(60 * k)), (0, 0, 0, 0)); q = ImageDraw.Draw(w); q.text((w.width / 2, w.height / 2), t, font=F(s), fill=col, anchor='mm')
    if flip: w = w.rotate(180)
    if bg: im.paste(Image.new('RGB', (int(bg[0] * k), int(bg[1] * k)), (237, 240, 242)), (int((cx - bg[0] / 2) * k), int((cy - bg[1] / 2) * k)))
    im.paste(w, (int(cx * k - w.width / 2), int(cy * k - w.height / 2)), w)
blue = (16, 40, 92)
text('F-WSIM', 688, 120, 11, blue, bg=(52, 14)); text('F-WSIM', 688, 323, 11, blue, True, bg=(52, 14))
text('FRANCE SIM', 232, 82, 15, blue); text('FRANCE SIM', 232, 361, 15, blue, True)
im.putalpha(alpha); im.save(sys.argv[2])
