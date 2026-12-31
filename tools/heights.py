"""Puts the height tiles of zoom 7 together: python tools/heights.py <folder with x-y.png> <work folder>
Source: Terrain Tiles (Mapzen, on AWS Open Data): SRTM, GMTED2010, ETOPO1. x 87 to 99, y 49 to 62, the same piece of the world as the night photo.
Writes heights.npy (metres) for Blender, and public/map/heights.webp for the page: the root of the height, 255 is 8,848 m."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

tiles, work = map(Path, sys.argv[1:3])
all_ = np.zeros((14 * 256, 13 * 256), np.float32)
for x in range(13):
    for y in range(14):
        r, g, b = np.moveaxis(np.asarray(Image.open(tiles / f"{x + 87}-{y + 49}.png").convert("RGB"), np.float32), 2, 0)
        all_[y * 256 : (y + 1) * 256, x * 256 : (x + 1) * 256] = r * 256 + g + b / 256 - 32768
print("metres", all_.min(), all_.max())
all_ = np.clip(all_, 0, 8848)
np.save(work / "heights.npy", all_)
small = all_.reshape(14 * 32, 8, 13 * 32, 8).mean((1, 3))
im = Image.fromarray((np.sqrt(small / 8848) * 255 + 0.5).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))
im.save("public/map/heights.webp", lossless=True)
print(im.size, Path("public/map/heights.webp").stat().st_size)
