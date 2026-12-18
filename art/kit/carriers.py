"""Shallow platforms for the open-water halls."""

import pieces
import rigging
from studio import D, box, piece, post, rod


def hardware(fn):
    finishes = {
        "Petrol": "teal",
        "Coal": "coal",
        "Steel": "steel",
        "Chrome": "chrome",
        "Bone": "chalk",
        "Pink": "pink",
    }

    def emit(*args):
        fn(*(finishes.get(a, a) for a in args))

    return emit


@piece(60, "Drop rod cradle", "Land between the four drop rods. The pink bands mark the sill.")
def suspended(t):
    for d in D:
        rigging.sling(hardware(box), hardware(rod), 0, d * 0.62, 1.85, 0.12, 3.8)
    for z, h, m in [(0.2, 0.16, "tile"), (0.31, 0.07, "pink"), (0.377, 0.07, "tile")]:
        box(0, 0, z, 1.85, 2, h, m)


@piece(61, "Pipe saddle", "Balance between the flanges of a suspended return pipe.")
def saddle(t):
    rod((-1.86, 0, 0.23), (1.86, 0, 0.23), 0.15, "teal", 32)
    for d in D:
        pieces.flange(d * 1.32, 0.23, 0.212)
        pieces.flange(d * 1.78, 0.23, 0.186)
        rod((d * 0.46, 0, 0.23), (d * 0.54, 0, 0.23), 0.154, "snow", 32)
        box(d * 1.32, 0, 0.04, 0.21, 0.51, 0.08, "steel")
        for e in D:
            post(d * 1.32, e * 0.21, 0.074, 0.15, 0.021, "chrome", 8)


@piece(62, "Twin pontoon", "Ride the paired floats around each pump. Jump at the bend.")
def pontoon(t):
    pieces.floatpad()
    for d in D:
        x = d * 0.514
        box(x, -1.46, 0.231, 0.406, 1.086, 0.346, "teal", 0.147)
        box(x, -1.46, 0.198, 0.417, 1.097, 0.045, "mint", 0.022)
        for y in [-1.22, -1.7]:
            box(x, y, 0.206, 0.428, 0.069, 0.316, "steel", 0.032)
            for e in D:
                post(x + e * 0.14, y, 0.063, 0.04, 0.021, "chrome", 6)


@piece(63, "Release grate", "The catches release after 0.88 seconds. Jump before the grate falls.")
def grate(t):
    for d in D:
        box(d * 0.79, 0, 0.066, 0.13, 1.94, 0.132, "navy")
        box(0, d * 0.94, 0.066, 1.58, 0.109, 0.132, "navy")
        box(d * 0.79, 0, 0.132, 0.129, 1.92, 0.027, "gold")
        for i in range(8):
            box(d * 0.79, (i - 3.5) * 0.227, 0.151, 0.138, 0.071, 0.014, "coal", rot=-0.32)
    for i in range(18):
        box((i - 8.5) * 0.08, 0, 0.111, 0.033, 1.76, 0.094, "steel", 0.005)
    for j in range(8):
        box(0, (j - 3.5) * 0.237, 0.067, 1.45, 0.053, 0.07, "chrome")
