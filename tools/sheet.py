"""Puts the pictures of one walk side by side: python tools/sheet.py look-phone start,before,end"""
import sys
from PIL import Image
n, keys = sys.argv[1], sys.argv[2].split(',')
a = [Image.open(f'shots/{n}-{k}.png') for k in keys]
tall = a[0].height > a[0].width
w = Image.new('RGB', (sum(i.width for i in a) + 20 * len(a), a[0].height) if tall else (a[0].width, sum(i.height for i in a) + 20 * len(a)))
at = 0
for i in a:
    w.paste(i, (at, 0) if tall else (0, at)); at += (i.width if tall else i.height) + 20
w.thumbnail((1900, 1900)); w.save(f'shots/{n}-sheet.png')
