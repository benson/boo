"""Run with system Python. Blender uses its bundled Python for scene.py."""

import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

here = Path(__file__).resolve().parent
cache = here / "build"
cache.mkdir(exist_ok=True)
rng = np.random.default_rng(112)
N = 2048


def noise(n, size=N):
    # Repeat the border before bicubic interpolation for seamless wrapping.
    field = rng.normal(size=(n, n)).astype("f")
    return np.array(
        Image.fromarray(np.pad(field, 2, mode="wrap")).resize(
            (size, size), Image.Resampling.BICUBIC, box=(2, 2, n + 2, n + 2)
        )
    )


def image(key, *channels):
    pixels = np.stack(np.broadcast_arrays(*channels), axis=2).clip(0, 255)
    Image.fromarray(pixels.astype("uint8")).save(cache / (key + ".webp"), quality=91, method=4)


def normal(key, height, strength):
    image(
        key,
        128 + strength * (np.roll(height, 1, 1) - np.roll(height, -1, 1)),
        128 + strength * (np.roll(height, -1, 0) - np.roll(height, 1, 0)),
        252,
    )


def caustics():
    # Trace parallel rays across a periodic height field. Each destination
    # texel stores the density of rays landing there, including folds.
    wave = noise(10, N) + 0.24 * noise(19, N) + 0.036 * noise(38, N)
    y, x = np.indices(wave.shape, dtype="f")

    def shift(p, axis):
        delta = np.roll(wave, 1, axis) - np.roll(wave, -1, axis)
        return ((p + delta * 2940) % N / 4).astype(int) % 512

    flux = np.bincount((shift(x, 1) + 512 * shift(y, 0)).ravel(), minlength=512**2)
    flux = flux.reshape(512, 512).astype("f") * 3
    for axis in [0, 1, 0, 1]:
        flux = 0.5 * flux + 0.25 * (np.roll(flux, 1, axis) + np.roll(flux, -1, axis))
    image("focus", flux, flux, flux)


def textures():
    # A 1.6 m repeat. The grout bed and glaze have different microstructure.
    edge = np.abs((np.arange(N, dtype="f") + 0.5) % 128 - 64)
    distance = 64 - np.maximum(edge, edge[:, None])
    for key, color, rough, grain in [
        ("ivory", (237, 239, 232), 68, 2),
        ("wet", (144, 191, 189), 21, 3),
        ("grout", (183, 191, 183), 195, 9),
        ("cast", (211, 209, 198), 175, 7),
        ("enamel", (242, 242, 241), 80, 2),
    ]:
        print(key, flush=True)
        clouds = noise(7) + noise(21) * 0.6 + noise(64) * 0.35
        pits = noise(380) * 0.58 + noise(980) * 0.34 + noise(N) * 0.22
        variation = clouds * grain * 0.6 + pits * grain
        ao = 252
        if key in ("ivory", "wet"):
            variation += rng.normal(0, 4, (16, 16)).repeat(128, 0).repeat(128, 1)
            seam = np.clip((2.6 - distance + pits * 0.22) * 1.5, 0, 1)
            bevel = np.clip(1 - distance / 6, 0, 1) ** 2
            ao = 252 - 55 * bevel
            rough = rough + seam * 125 + clouds * 9 + pits * 6
            variation += seam * (-64 + pits * 13) + bevel * 8
            height = -0.95 * bevel + clouds * 0.05 + pits * (0.004 + 0.07 * seam) + noise(120) * 0.018
        else:
            height = pits * grain * 0.004 + noise(82) * 0.03
            rough = rough + pits * 11 + clouds * 6
            ao = 248 + np.minimum(0, pits) * grain
        image(key, *(v + variation for v in color))
        image(key + "-orm", ao, rough, 255)
        normal(key + "-n", height, 136)
    for i in range(2):
        height = noise(10 + i * 4, 512) + 0.4 * noise(22, 512) + 0.14 * noise(40, 512) + 0.04 * noise(89, 512)
        normal("ripple" + str(i), height, 97)


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--reuse" not in args:
        textures()
    # Keep the focus map identical for incremental and full builds.
    rng = np.random.default_rng(112)
    caustics()
    if "--textures" not in args:
        subprocess.run(
            [
                os.environ["BLENDER"],
                "-b",
                "--factory-startup",
                "--python-exit-code",
                "1",
                "--python",
                here / "scene.py",
                "--",
                *args,
            ],
            check=True,
        )
        if "--preview" not in args:
            light = Image.open(cache / "bounce.png").convert("RGB")
            light.filter(ImageFilter.GaussianBlur(0.82)).save(cache / "bounce.webp", quality=96)
            subprocess.run(["node", here / "pack.mjs"], check=True)
