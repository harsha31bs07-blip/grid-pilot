"""The cloud of a cyclone, seen from above: python tools/cloud.py shape <work> makes its height and thickness, Blender lights it
(tools/cloud.blend.py), python tools/cloud.py pack <work> writes public/map/cloud.webp: light, height, thickness, one under the other."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

what, work = sys.argv[1], Path(sys.argv[2])
N = 1024
rng = np.random.default_rng(7)
def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
def noise(x, y, z, seed):
    g = np.random.default_rng(seed).random((64, 64, 64)).astype(np.float32)
    i = [np.floor(v).astype(int) for v in (x, y, z)]
    f = [v - np.floor(v) for v in (x, y, z)]
    f = [v * v * (3 - 2 * v) for v in f]
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[0] if a else 1 - f[0]) * (f[1] if b else 1 - f[1]) * (f[2] if c else 1 - f[2])
                out = out + w * g[(i[0] + a) % 64, (i[1] + b) % 64, (i[2] + c) % 64]
    return out
if what == "shape":
    y, x = np.mgrid[0:N, 0:N].astype(np.float32) / (N / 2) - 1 + 1 / N
    r = np.hypot(x, y) + 1e-6
    a = np.arctan2(y, x)
    turn = 2.35 * np.log(r)  # against the clock and inwards, as north of the equator
    s = a - turn
    # noise that is drawn out along the arms, and noise like cauliflower on top
    def drawn(k, lengthwise, across, seed):
        return noise(np.cos(s) * lengthwise + 20, np.sin(s) * lengthwise + 20, np.log(r + 0.04) * across + 30, seed)
    big = sum(drawn(k, 1.6 * 2**k, 2.4 * 2**k, 10 + k) * 0.5**k for k in range(5)) / 1.94
    puff = sum((1 - np.abs(2 * noise(x * 9 * 2**k + 40, y * 9 * 2**k + 40, np.full_like(x, 3.5 + k), 30 + k) - 1)) * 0.55**k for k in range(5)) / 2.1
    arm = 0.5 + 0.5 * np.cos(2 * s + 1.1 * np.sin(s + 0.7))
    fine = 0.5 + 0.5 * np.cos(5 * s + 3 * big + 1.7 * np.sin(2 * s))  # thin bands between the big arms
    heart = step(0.50, 0.12, r)  # the thick middle
    body = heart * 1.0 + (1 - heart) * (0.62 * arm + 0.30 * fine + 0.12) * step(1.0, 0.38, r)
    thick = step(0.24, 0.92, body * (0.42 + 0.95 * big) + 0.22 * (puff - 0.5))
    veil = step(0.98, 0.35, r) * step(0.35, 0.75, big) * 0.30  # high thin ice cloud
    hole = step(0.026, 0.052, r)
    thick = np.maximum(thick, veil) * hole * step(0.99, 0.62, r)
    wall = np.exp(-(((r - 0.075) / 0.045) ** 2))
    high = thick * (0.26 + 0.36 * heart + 0.30 * wall + 0.34 * (puff - 0.45) + 0.26 * (big - 0.5))
    np.save(work / "cloud.npy", np.stack([np.clip(high, 0, 1), thick]).astype(np.float32))
else:
    high, thick = np.load(work / "cloud.npy")
    light = np.asarray(Image.open(work / "cloud.png")).astype(np.float32) / 65535
    print("light", np.percentile(light, [1, 25, 50, 75, 99]))
    lo, hi = np.percentile(light[thick > 0.3], [0.5, 99.5])
    light = np.clip((light - lo) / (hi - lo), 0, 1)
    tall = np.concatenate([light, high, thick])
    im = Image.fromarray((np.clip(tall, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((640, 1920), Image.LANCZOS)
    im.save("public/map/cloud.webp", quality=82, method=6)
    print(im.size, Path("public/map/cloud.webp").stat().st_size)
