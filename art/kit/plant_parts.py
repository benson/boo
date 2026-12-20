"""Plant extensions to the Lido catalogue."""

from pieces import badge, motor
from studio import (
    TAU,
    D,
    ball,
    box,
    cos,
    hoop,
    loft,
    pi,
    piece,
    place,
    post,
    rod,
    sin,
    tube,
)


@piece(
    53,
    "Sand filter",
    "Pressure vessel with sight gauge and backwash valve. Follow the return mains between paired banks.",
)
def tank(t):
    profile = [
        (0.72, 0.1),
        (0.97, 0.27),
        (1.08, 0.49),
        (1.08, 2.65),
        (1.04, 2.78),
        (0.91, 2.91),
        (0.7, 3.01),
        (0.29, 3.08),
    ]
    loft(
        [[(r * cos(a), r * sin(a), h) for a in [TAU * i / 48 for i in range(48)]] for r, h in profile],
        "chalk",
    )
    for z in (0.55, 2.55):
        hoop(0, 0, z, 1.08, 0.047, "steel")
    post(0, 0, 1.91, 0.25, 1.086, "teal", 48)
    badge(0, -1.09, 2.04, "F  /  07", 0.13)
    post(0, 0, 3.05, 0.1, 0.36, "navy", 32)
    post(0, 0, 3.15, 0.33, 0.2, "teal", 32)
    for d in D:
        for e in D:
            post(d * 0.49, e * 0.49, 0, 0.58, 0.12, "steel")
    rod((0, -0.93, 0.97), (0, -1.45, 0.97), 0.124, "teal")
    hoop(0, -1.46, 0.97, 0.235, 0.029, "red", True)
    for i in range(3):
        a = i * pi / 3
        rod(
            (0.22 * cos(a), -1.46, 0.97 + 0.22 * sin(a)),
            (-0.22 * cos(a), -1.46, 0.97 - 0.22 * sin(a)),
            0.012,
            "red",
        )
    rod((0, -1, 1.58), (0, -1.18, 1.58), 0.151, "steel", 32)
    rod((0, -1.18, 1.58), (0, -1.2, 1.58), 0.134, "snow", 32)
    rod((0, -1.21, 1.58), (0.063, -1.21, 1.66), 0.009, "navy")


@piece(
    54,
    "Drain shaft sector",
    "One twentieth of a 30 m bore. Step down onto the pink nosing of the next cantilever.",
)
def sector(t, glass_center=None, sill=0):
    # Local origin on the bore wall. Axis 15 m in front.
    for z, h, r, m in [
        (sill, 3.12 - sill, 15, "tile"),
        (sill + 0.15, 0.095, 14.95, "teal"),
        (2.72, 0.17, 14.95, "iris"),
        (3.02, 0.1, 14.9, "steel"),
    ]:
        if glass_center is not None:
            break
        loft(
            [
                [
                    (d * sin(a), d * cos(a) - 15, b)
                    for d, b in [(r, z), (15.31, z), (15.31, z + h), (r, z + h)]
                ]
                for a in [(i - 4) * pi / 80 for i in range(9)]
            ],
            m,
        )
    box(0, -1.49, 1.31, 2.11, 3.12, 0.25, "slab", 0.038)
    box(0, -1.49, 1.47, 2.13, 3.12, 0.09, "tile")
    box(0, -3.04, 1.45, 2.14, 0.11, 0.13, "pink")
    for d in D:
        # Across the glass the bracket feet land on full-height mullions.
        x = d * 0.8
        if glass_center is not None:
            box(x, -0.08, glass_center, 0.124, 0.18, 6.54, "navy")
        z = sill + 0.2
        box(x, -0.108, z, 0.24, 0.125, 0.35, "steel")
        for h in [z - 0.105, z + 0.105]:
            rod((x, -0.162, h), (x, -0.19, h), 0.034, "chrome", 6)
        box(x, -2.46, 1.154, 0.205, 0.35, 0.083, "navy")
        rod((x, -0.144, z), (x, -2.52, 1.22), 0.059, "steel")
        box(d * 0.99, -1.5, 1.51, 0.083, 3, 0.018, "pink")
        box(d * 0.66, -3.06, 1.32, 0.48, 0.04, 0.062, "ice")


@piece(
    55,
    "Late swimmer",
    "Only the cap, brow and curled fingertips break the surface. Sinks when watched.",
    angle=21,
    elevation=12,
)
def swimmer(t):
    ball(0, 0, 0.201, 0.164, 0.165, 0.216, "slab", 32)
    ball(0, -0.134, 0.227, 0.103, 0.034, 0.038, "rubber")
    loft(
        [
            [
                (
                    0.176 * cos(a) * cos(b),
                    0.182 * sin(a) * cos(b),
                    0.254 + 0.19 * sin(b) + 0.012 * sin(a),
                )
                for a in [j * TAU / 40 for j in range(40)]
            ]
            for b in [i * 0.13 for i in range(13)]
        ],
        "snow",
    )
    for h, m in [(0.261, "chalk"), (0.278, "pink")]:
        tube(
            [
                (0.176 * cos(a), 0.182 * sin(a), h + 0.012 * sin(a))
                for a in [i * TAU / 48 for i in range(48)]
            ],
            0.009,
            m,
            8,
            True,
        )
    tube(
        [
            (0, 0.183 * sin(a), 0.255 + 0.19 * cos(a) + 0.012 * sin(a))
            for a in [(i - 12) * pi / 24 for i in range(25)]
        ],
        0.004,
        "chalk",
        8,
    )
    for d in D:
        for j in range(4):
            x = d * (0.19 + j * 0.027)
            h = 0.214 - (j - 1) ** 2 * 0.006
            tube(
                [
                    (x, -0.06, 0.04),
                    (x, -0.118, h - 0.027),
                    (x, -0.155, h),
                    (x, -0.182, h - 0.013),
                    (x, -0.19, h - 0.06),
                ],
                [0.016, 0.016, 0.014, 0.014, 0.009],
                "chalk",
                10,
            )


@piece(56, "Circulation pump", "The slow flywheel sets the pace of the floating circuit.")
def pump(t, moving=False, segments=None):
    box(0, 0, 0.2, 2.8, 1.75, 0.4, "slab", 0.05)
    for d in D:
        box(d * 0.78, 0, 0.68, 0.33, 1.22, 0.6, "steel")
    place(lambda: motor(0, 0, 0, segments), (0, 0, 1.57), "Z", pi / 2, (2.8, 2.8, 2.8))
    if not moving:
        wheel()


def wheel():
    hoop(0, -1.16, 1.57, 1.05, 0.116, "pink", True, 64)
    for j in range(8):
        a = j * pi / 4
        rod((0, -1.16, 1.57), (cos(a), -1.16, 1.57 + sin(a)), 0.057, "pink")
    rod((0, -1.31, 1.57), (0, -1, 1.57), 0.226, "steel", 32)


@piece(57, "Rinse partition", "Use the tiled divider between the tilting locker banks as a stable landing.")
def rinse(t):
    box(0, 0, 0.79, 2.22, 0.56, 1.58, "tile")
    box(0, 0, 1.49, 2.24, 0.58, 0.082, "iris")
    for x in (-0.6, 0.6):
        post(x, -0.32, 0.19, 1.17, 0.021)
        rod((x, -0.31, 1.34), (x, -0.53, 1.34), 0.022)
        post(x, -0.53, 1.26, 0.089, 0.079, "steel", 24)
        for d in D:
            rod(
                (x + d * 0.15, -0.28, 0.61),
                (x + d * 0.15, -0.4, 0.61),
                0.052,
                "pink" if d > 0 else "teal",
            )
