"""The Earth of the map from NASA pictures: python tools/earth.py <folder with wide.jpg, box.jpg>

wide.jpg, box.jpg  Blue Marble with shaded relief and sea floor, from GIBS (EPSG:3857): 12 to 152 E and 48 S to 64 N; the frame of night.webp
public/map/earth.webp, soil.webp   the same two, smaller
"""
import sys
from PIL import Image

D, OUT = sys.argv[1], 'public/map/'
for name, src, size, q in (('earth', 'wide', (1536, 1536), 72), ('soil', 'box', (1664, 1792), 74)):
    Image.open(f'{D}/{src}.jpg').convert('RGB').resize(size, Image.LANCZOS).save(f'{OUT}{name}.webp', quality=q, method=6)
