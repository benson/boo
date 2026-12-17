"""Periodic pebbled hide normal map. Run once with system Python."""

from pathlib import Path

import numpy as np
from build import noise
from PIL import Image

N = 1024
y, x = np.indices((N, N), dtype="f") / N
rng = np.random.default_rng(238)


def plates(x, y, n):
    centers = rng.uniform(0.11, 0.89, (n, n, 2))
    u, v = x * n, y * n
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    a = b = np.full_like(x, 10)
    for s in [-1, 0, 1]:
        for t in [-1, 0, 1]:
            dx, dy = centers[(i + s) % n, (j + t) % n].transpose(2, 0, 1)
            dist = (u - i - s - dx) ** 2 + (v - j - t - dy) ** 2
            b = np.minimum(np.maximum(dist, a), b)
            a = np.minimum(dist, a)
    return np.minimum((b - a) * 7, 1) ** 0.52 - 0.38 * a


h = plates(x + 0.005 * noise(16, N), y + 0.006 * noise(15, N), 49)
h += noise(100, N) * 0.23 + noise(300, N) * 0.09 + noise(12, N) * 1.25
v = np.stack(
    [np.roll(h, 1, axis) - np.roll(h, -1, axis) for axis in [1, 0]] + [np.ones_like(h) * 1.28], axis=2
)
dest = Path(__file__).resolve().parents[2] / "public/assets/dermis.png"
Image.fromarray(np.uint8(127.5 + 127 * v / np.linalg.norm(v, axis=2, keepdims=True))).save(dest)
