"""Seamless hide with a normal in RGB and pigment / healed tissue in A."""

from pathlib import Path

import numpy as np
from build import noise
from PIL import Image

N = 1536
y, x = np.indices((N, N), dtype="f") / N
rng = np.random.default_rng(713)


def sample(field, u, v):
    # Periodic domain warp. Interpolate before differentiating the relief.
    a, b = (u % 1) * N, (v % 1) * N
    i, j = a.astype("i"), b.astype("i")
    a, b = a - i, b - j
    return ((1 - a) * ((1 - b) * field[j % N, i % N] + b * field[(j + 1) % N, i % N])
            + a * ((1 - b) * field[j % N, (i + 1) % N] + b * field[(j + 1) % N, (i + 1) % N]))


u = x + 0.034 * noise(6, N) + 0.002 * noise(32, N)
v = y + 0.022 * noise(7, N) + 0.003 * noise(29, N)
blotch = sample(noise(11, N), u, v)
patch = np.clip(0.46 + 0.39 * noise(4, N), 0, 1)
# Interrupted compression folds, smaller creases on the stretched skin.
folds = sample(noise(14, N), u, 3 * v)
creases = sample(noise(34, N), 3 * u, v)
h = 0.9 * blotch + 0.37 * folds + 0.2 * creases
h -= (0.22 + 0.86 * patch) * np.exp(-folds**2 * 12)
h -= 0.44 * (1 - patch) * np.exp(-creases**2 * 11)
grain = noise(108, N) + 0.48 * noise(223, N) + 0.28 * noise(492, N)
h += 0.19 * grain
pigment = 0.42 + 0.12 * blotch + 0.048 * grain + 0.051 * folds + 0.04 * noise(52, N)

# Rakes of varying lengths, raised rims and a darker healed seam. Each
# group follows a different arc and fades into small islands of pale tissue.
for j in range(9):
    cx, cy = rng.random(2)
    a = rng.uniform(-2, 2)
    dx, dy = (x - cx + 0.5) % 1 - 0.5, (y - cy + 0.5) % 1 - 0.5
    t = (np.cos(a)*dx + np.sin(a)*dy) / rng.uniform(0.045, 0.16)
    cross = np.sin(a)*dx - np.cos(a)*dy + 0.014*t*t + 0.00095*grain
    taper = np.maximum(0, 1-t*t)
    for i in range(rng.integers(1, 4)):
        width = rng.uniform(0.0024, 0.006) * (0.26 + 0.74*taper)
        r = (cross + i*0.013 + 0.003*np.sin(7*t+i)) / width
        rim = np.exp(-r*r*0.39)
        cut = np.exp(-r*r*4)
        h += (1.14*rim - 1.62*cut) * taper
        pigment += (0.42*rim - 0.29*cut) * taper

grad = [np.roll(h, 1, axis) - np.roll(h, -1, axis) for axis in (1, 0)]
normal = np.stack([*grad, np.full_like(h, 1.16)], axis=2)
normal /= np.linalg.norm(normal, axis=2, keepdims=True)
rgba = np.dstack((normal*0.5+0.5, np.clip(pigment, 0, 1)))
dest = Path(__file__).resolve().parents[2] / "public/assets/dermis.png"
skin = Image.fromarray(np.uint8(255 * rgba))
skin.save(dest)
# Filter the channels independently. Alpha is pigment, not coverage.
small = Image.merge("RGBA", [c.resize((256, 256), Image.Resampling.LANCZOS) for c in skin.split()])
small.save(dest.with_name("dermis-far.png"))
