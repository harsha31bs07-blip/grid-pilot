"""The Earth of the map from NASA pictures: python tools/earth.py <folder with wide.jpg, box.jpg, amphan.jpg>

wide.jpg, box.jpg  Blue Marble with shaded relief and sea floor, from GIBS (EPSG:3857): 12 to 152 E and 48 S to 64 N; the frame of night.webp
amphan.jpg         Cyclone Amphan on 18 May 2020, VIIRS on Suomi NPP, from GIBS
public/map/earth.webp, soil.webp   the same two, smaller
public/map/cloud.webp              the cloud around the eye: its light and, under it, how thick it is
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

D, OUT = sys.argv[1], 'public/map/'
for name, src, size, q in (('earth', 'wide', (1536, 1536), 72), ('soil', 'box', (1664, 1792), 74)):
    Image.open(f'{D}/{src}.jpg').convert('RGB').resize(size, Image.LANCZOS).save(f'{OUT}{name}.webp', quality=q, method=6)

a = np.asarray(Image.open(f'{D}/amphan.jpg').convert('RGB')).astype(np.float32) / 255
EX, EY, R, N = 1500, 1792, 1080, 1024  # the eye and how far we look, in points of the photo (100 are one degree)
# the darkest spot near the guess is the eye
g = gaussian_filter(a.min(2), 5)[EY - 60 : EY + 60, EX - 60 : EX + 60]
dy, dx = np.unravel_index(g.argmin(), g.shape)
EX, EY = EX - 60 + dx, EY - 60 + dy
print('eye', EX, EY)
yy, xx = np.mgrid[0:N, 0:N]
u, v = (xx + 0.5) / N * 2 - 1, (yy + 0.5) / N * 2 - 1
r, w = np.hypot(u, v), np.arctan2(v, u)


def look(angle):
    """The photo turned by an angle; and whether there is a photo of the same moment at that place."""
    x, y = EX + r * R * np.cos(w + angle), EY + r * R * np.sin(w + angle)
    seam = 1040 / 800 * 0 + (795 + (y - 0) * 0.2167)  # left of it lies the picture of another pass of the satellite
    good = np.clip((x - seam - 20) / 130, 0, 1) * np.clip((2960 - y) / 120, 0, 1) * np.clip((2960 - x) / 120, 0, 1)
    c = np.stack([map_coordinates(a[..., k], [y, x], order=1, mode='nearest') for k in range(3)], -1)
    return c, good


pic, sure = look(0)
for turn in (2.2, -1.7, 3.1):  # where the photo ends, the storm's own other side goes on
    c, good = look(turn)
    k = (1 - sure) * good
    pic, sure = pic + (c - pic) * k[..., None], sure + k
low, high = pic.min(2), pic.max(2)
white = low - 0.9 * (high - low)  # clouds are white; land and sea have a colour
thick = np.clip((white - 0.27) / 0.6, 0, 1) ** 1.1
rim = np.clip((1 - r) / 0.55, 0, 1)
thick *= rim * rim * (3 - 2 * rim)
# light: the photo is almost burnt out in the middle, so its fine relief gets more contrast
soft = gaussian_filter(low, 22)
mid = gaussian_filter(low, 5)
shape = (mid - soft) * 3.2 + (low - mid) * 2.4
# round and round the storm its bands: what differs from the mean of the ring
big = (gaussian_filter(low, 14) - gaussian_filter(low, 60)) * 1.5
# the middle of the photo is almost white: there every small difference counts, measured against its surroundings
detail = low - gaussian_filter(low, 26)
spread = np.sqrt(gaussian_filter(detail**2, 40)) + 0.012
light = np.clip(0.73 + 0.25 * np.tanh(detail / spread * 0.85) + 0.10 * np.tanh((low - mid) / 0.03), 0, 1)
im = np.concatenate([light, thick])
Image.fromarray((im * 255).astype(np.uint8)).save(OUT + 'cloud.webp', quality=80, method=6)
Image.fromarray((np.concatenate([light * thick, thick], 1) * 255).astype(np.uint8)).save('shots/cloud.png')
