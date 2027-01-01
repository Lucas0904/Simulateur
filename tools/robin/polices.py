# Polices libres (OFL) de Google Fonts, gardées dans /tmp/fonts : github.com/google/fonts/raw/main/ofl/<famille>/<fichier>
from PIL import ImageFont
DOS = '/tmp/fonts/'
police = lambda f, h: ImageFont.truetype(DOS + f, int(h))
