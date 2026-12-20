"""One deterministic builder per exhibit. t is the rest or action pose."""

from studio import (
    TAU,
    D,
    Matrix,
    ball,
    box,
    cos,
    hoop,
    label,
    loft,
    pi,
    piece,
    place,
    post,
    rod,
    sin,
    tube,
)


def plinth(w, l, h, x=0, y=0, m="pink"):
    box(x, y, h / 2, w - 0.08, l - 0.08, h, "tile", 0.035)
    box(x, y, h - 0.14, w - 0.045, l - 0.045, 0.082, m, 0.02)
    box(x, y, h - 0.046, w, l, 0.094, "tile", 0.024)
    for d in D:
        box(x, y + d * (l / 2 - 0.034), h - 0.019, w, 0.071, 0.045, "snow", 0.015)


def badge(x, y, z, value, size=0.16, m="teal"):
    box(x, y, z, size * max(2.5, 0.8 * len(value)), 0.03, size * 1.32, m, 0.025)
    label(x, y - 0.017, z, value, size)


def foot(x, y, z, r=0.045):
    post(x, y, z, 0.035, r * 2.1, "steel", 24)
    post(x, y, z + 0.025, 0.026, r * 1.45, "chrome")
    for d in D:
        post(x + d * r * 1.73, y, z + 0.035, 0.009, 0.009, "navy", 6)


def handle(x, y, z, w, h, m="chrome", r=0.03):
    a = min(h * 0.65, w * 0.4)
    path = [(-w / 2, 0)]
    for d in D:
        for j in range(7):
            t = (j / 6 if d < 0 else 1 - j / 6) * pi / 2
            path.append((d * (w / 2 - a + a * cos(t)), h - a + a * sin(t)))
    path.append((w / 2, 0))
    tube([(x + u, y, z + v) for u, v in path], r, m)


@piece(1, "First landing", "Jump to the broad centre and line up the next takeoff.")
def island(t):
    plinth(1.8, 1.8, 0.74)
    badge(0, -0.87, 0.34, "01", 0.25)
    for d in D:
        box(0.67 * d, -0.872, 0.35, 0.16, 0.055, 0.085, "chrome")
        box(0.67 * d, -0.904, 0.35, 0.127, 0.015, 0.049, "ice")


@piece(2, "Split coping", "Use either terrace to clear the next 0.48 m rise.")
def split(t):
    for i in range(3):
        plinth(1.55, 0.74, 0.32 + i * 0.48, 0, (i - 1) * 0.74, ["teal", "iris", "pink"][i])
        for j in range(3):
            box(0, (i - 1) * 0.74 - 0.24 + j * 0.031, 0.324 + i * 0.48, 1.38, 0.014, 0.009, "teal")


@piece(3, "High marker", "Land on the small crown and turn before the next jump.")
def pillar(t):
    plinth(0.92, 0.92, 1.98, m="teal")
    badge(0, -0.439, 1.43, "40 m")
    for i in range(6):
        box(-0.29, -0.43, 0.17 + i * 0.21, 0.14 if i % 2 else 0.23, 0.025, 0.034, "navy")
    box(0, 0, 0.065, 1.06, 1.06, 0.13, "iris", 0.04)


def handrail(x, y, z, l, h=0.78):
    place(lambda: handle(0, 0, 0, l, h, r=0.035), (x, y, z), "Z", pi / 2)
    for d in D:
        foot(x, y + d * l / 2, z)


def steps(z, w=0.7):
    for d in D:
        x = w * 0.5 * d
        path = [(x, -0.27, 0.03), (x, -0.27, z + 0.42)]
        path += [
            (x, -0.035 - 0.235 * cos(i * pi / 12), z + 0.42 + 0.235 * sin(i * pi / 12))
            for i in range(1, 13)
        ]
        tube(path + [(x, 0.2, z)], 0.037)
        foot(x, 0.2, z)
        for h in [0.12, z - 0.14]:
            rod((x, -0.27, h), (x, 0, h), 0.029, "steel")
    for i in range(round(z / 0.29)):
        h = z - i * 0.29 - 0.12
        box(0, -0.27, h, w, 0.146, 0.054, "steel")
        for j in D:
            box(0, -0.27 + j * 0.037, h + 0.029, w - 0.09, 0.024, 0.012, "rubber")


@piece(4, "Deep end ladder", "Climb the steel rungs to reach the high tiled shelf.")
def ladder(t):
    plinth(1.35, 0.93, 2.1, 0, 0.465, "teal")
    steps(2.1)


@piece(5, "Therapy stairs", "Walk up the ribbed treads between the curved rails.")
def stairs(t):
    for i in range(5):
        y = -0.76 + 0.38 * i
        h = 0.22 * (i + 1)
        box(0, y, h / 2, 1.68, 0.38, h, "tile")
        box(0, y - 0.173, h, 0.03 + 1.68, 0.061, 0.04, "teal")
        for j in range(4):
            box(0, y - 0.09 + j * 0.046, h + 0.008, 1.16, 0.028, 0.016, "chalk", 0.007)
    for d in D:
        x = d * 0.73
        tube(
            [
                (x, -0.81, 0.23),
                (x, -0.81, 0.83),
                (x, -0.78, 0.91),
                (x, -0.7, 0.98),
                (x, 0.64, 1.78),
                (x, 0.75, 1.79),
                (x, 0.81, 1.7),
                (x, 0.81, 1.1),
            ],
            0.039,
        )
        for s in D:
            foot(x, s * 0.81, 0.22 if s < 0 else 1.1)


@piece(
    6, "Watch chair", "Climb to the 3 m seat and scout the route over the water.", angle=39, elevation=19
)
def chair(t):
    for d in D:
        for e in D:
            rod((d * 0.71, e * 0.81, 0), (d * 0.46, e * 0.47, 2.92), 0.05)
            foot(d * 0.71, e * 0.81, 0, 0.06)
        for h in [0.38, 1.6, 2.61]:
            a = 0.71 - 0.25 * h / 2.92
            b = 0.81 - 0.34 * h / 2.92
            rod((-a, d * b, h), (a, d * b, h), 0.035, "steel")
            rod((d * a, -b, h), (d * a, b, h), 0.035, "steel")
        rod((d * 0.68, -0.76, 0.38), (d * 0.48, 0.49, 2.65), 0.029)
        handrail(d * 0.46, 0, 3, 0.84, 0.46)
    for j in range(9):
        z = 0.31 * (j + 1)
        box(0, -0.81 + 0.34 * z / 2.92, z, 1.4 - 0.16 * z, 0.19, 0.065, "snow")
        box(0, -0.81 + 0.34 * z / 2.92, z + 0.033, 0.71, 0.12, 0.014, "teal")
    box(0, 0, 2.91, 1.09, 1.12, 0.13, "teal", 0.04)
    box(0, 0, 3, 0.86, 0.86, 0.12, "red", 0.08)
    for i in range(5):
        box(0, 0.412 + 0.02 * i, 3.13 + i * 0.113, 0.94, 0.13, 0.102, "red", 0.04)
    badge(0, -0.594, 2.97, "GUARD", 0.202)


@piece(7, "Springboard", "Run the length and jump at the striped end for full reach.", angle=56)
def board(t):
    box(0, 0.75, 0.13, 0.94, 1.27, 0.26, "tile")
    for d in D:
        for y in [0.41, 1.22]:
            foot(0.26 * d, y, 0.26)
        box(0.26 * d, 0.8, 0.37, 0.125, 0.94, 0.17, "teal")
    for y in [0.4, 1.21]:
        rod((-0.39, y, 0.46), (0.39, y, 0.46), 0.073, "steel")
    box(0, 0, 0.592, 0.68, 3.3, 0.125, "mint", 0.046)
    for i in range(7):
        box(0, -1.56 + i * 0.048, 0.658, 0.63, 0.024, 0.011, "snow")
    for i in range(11):
        box(0.052 * (i - 5), 0.04, 0.658, 0.009, 2.34, 0.012, "teal")
    for d in D:
        handrail(0.43 * d, 0.79, 0.26, 1.09, 0.99)


@piece(8, "Starting block", "Vault onto the textured top and launch from the forward lip.")
def starting(t):
    box(0, 0, 0.05, 0.86, 0.72, 0.1, "steel", 0.04)
    for d in D:
        for s in D:
            post(0.36 * d, 0.28 * s, 0.1, 0.026, 0.038, "chrome", 6)
    loft(
        [
            [(x * w, y * l, z) for x, y in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
            for w, l, z in [(0.35, 0.26, 0.1), (0.24, 0.19, 0.4), (0.29, 0.26, 0.62)]
        ],
        "snow",
    )
    badge(0, -0.235, 0.41, "04", 0.2)
    box(0, 0, 0.68, 0.89, 0.86, 0.14, "navy", 0.04)
    for i in range(19):
        box(0, 0.04 * (i - 9), 0.76, 0.83, 0.032, 0.034, "pool")
    for d in D:
        rod((0.23 * d, -0.37, 0.66), (0.23 * d, -0.56, 0.48), 0.027)
    rod((-0.35, -0.56, 0.48), (0.35, -0.56, 0.48), 0.027)
    box(0, 0.267, 0.83, 0.67, 0.16, 0.085, "pink", 0.02, Matrix.Rotation(0.51, 3, "X"))


@piece(9, "Spectator bank", "Hop up three rows and cross along the highest bench.")
def bank(t):
    for i in range(3):
        y = 0.69 * (i - 1)
        h = 0.43 + i * 0.47
        for d in D:
            x = 1.37 * d
            for s in D:
                post(x, y + s * 0.18, 0, h, 0.042, "steel")
                foot(x, y + s * 0.18, 0)
            box(x, y, h - 0.076, 0.14, 0.62, 0.087, "steel")
        box(0, y, h - 0.106, 3.52, 0.075, 0.108, "navy")
        for j in range(5):
            box(0, y + 0.118 * (j - 2), h, 3.75, 0.106, 0.085, ["mint", "iris", "pink"][i], 0.022)
    for x in [-1.6, 0, 1.6]:
        post(x, 1, 1.35, 0.8, 0.035)
    for h in [1.77, 2.15]:
        rod((-1.64, 1, h), (1.64, 1, h), 0.035)


@piece(10, "Changing bench", "Land on the slats and run along the 0.5 m seat.")
def bench(t):
    for d in D:
        x = 0.88 * d
        for e in D:
            foot(x, 0.18 * e, 0)
            post(x, 0.18 * e, 0, 0.46, 0.04, "teal")
        box(x, 0, 0.43, 0.12, 0.52, 0.084, "teal")
    rod((-0.9, 0, 0.22), (0.9, 0, 0.22), 0.036, "steel")
    for j in range(5):
        y = 0.105 * (j - 2)
        box(0, y, 0.51, 2.38, 0.097, 0.075, "sand", 0.017)
        for d in D:
            post(0.88 * d, y, 0.548, 0.006, 0.014, "steel", 8)
    for i in range(3):
        box(-0.44, 0, 0.585 + i * 0.065, 0.54, 0.44, 0.069, "linen" if i != 1 else "snow", 0.055)


def lockers(count, h, ajar=-1):
    for i in range(count):
        x = (i - (count - 1) / 2) * 0.485
        box(x, 0, h / 2, 0.483, 0.53, h, "navy")

        def leaf(x=x, i=i):
            box(x, -0.268, h / 2, 0.463, 0.046, h - 0.045, ["mint", "chalk", "iris", "pink"][i % 4])
            for j in range(5):
                box(x, -0.293, h - 0.09 - j * 0.027, 0.26, 0.012, 0.012, "navy", 0.005)
                box(x, -0.298, h - 0.081 - j * 0.027, 0.275, 0.021, 0.009, "snow", 0.003)
            badge(x, -0.3, h * 0.66, str(17 + i), 0.076)
            box(x - 0.164, -0.3, h * 0.49, 0.083, 0.042, 0.19, "steel")
            rod((x - 0.164, -0.318, h * 0.49), (x - 0.164, -0.36, h * 0.49), 0.028, "navy")
            for j in D:
                box(x + 0.21, -0.292, h * (0.5 + j * 0.34), 0.028, 0.026, 0.094, "chrome")

        if i == ajar:
            # Pivot vents, escutcheon and handle with the door.
            hinge = x + .21
            place(lambda hinge=hinge: place(leaf, (-hinge, .292, 0)), (hinge, -.292, 0), angle=.52)
        else:
            leaf()
    box(0, 0, h + 0.026, count * 0.485 + 0.04, 0.61, 0.059, "snow")


@piece(11, "Day lockers", "Jump up from the bench and traverse the shallow enamel roof.")
def day(t):
    lockers(4, 1.18)


@piece(12, "Arcade crown", "Cross the narrow top of the arch or jump through the opening.", angle=24)
def arch(t):
    for d in D:
        plinth(0.52, 0.78, 1.52, d * 1.27, 0, "teal")
    for i in range(24):
        a = pi * i / 24 + 0.002
        b = a + pi / 24 - 0.004
        loft(
            [
                [
                    (r * cos(u), y, 1.52 + r * sin(u))
                    for u, r in [(a, 1.01), (a, 1.53), (b, 1.53), (b, 1.01)]
                ]
                for y in [-0.37, 0.37]
            ],
            "tile",
        )
    for d in D:
        tube(
            [(1.04 * cos(i * pi / 48), 0.38 * d, 1.52 + 1.04 * sin(i * pi / 48)) for i in range(49)],
            0.041,
            "pink",
        )
    box(0, 0, 3.062, 1.26, 0.79, 0.115, "tile")


@piece(13, "Lane divider", "Balance on the bobbins and slow down as the line sags.", True, 25, 27)
def divider(t):
    def arc(x):
        return (x, 0.12 * t * cos(0.9 * x), 0.43 - 0.29 * t * (1 - (x / 2.25) ** 2))

    tube([arc(j * 0.075) for j in range(-30, 31)], 0.017, "navy")
    for i in range(30):
        x = (i - 14.5) * 0.15
        m = "red" if i // 5 % 2 else "snow"
        tube(
            [arc(x + s) for s in [-0.065, -0.056, -0.041, 0.041, 0.056, 0.065]],
            [0.036, 0.063, 0.075, 0.075, 0.063, 0.036],
            m,
        )
        rod(arc(x - 0.011), arc(x + 0.011), 0.077, "gold" if i in (14, 15) else "teal")


@piece(14, "Service spine", "Stay centred on the 0.28 m beam between landing pads.")
def spine(t):
    for d in D:
        plinth(0.59, 0.63, 0.89, d * 1.62)
    box(0, 0, 0.94, 3.68, 0.28, 0.18, "tile")
    for d in D:
        box(0, 0.134 * d, 1.032, 3.68, 0.021, 0.024, "teal")
    for i in range(9):
        box(0.38 * (i - 4), 0, 1.037, 0.028, 0.16, 0.008, "iris")


def flange(x, z, r=0.19):
    for d in D:
        rod((x + d * 0.006, 0, z), (x + d * 0.064, 0, z), r, "steel", 32)
    for i in range(8):
        a = TAU * i / 8
        y, h = r * 0.82 * cos(a), z + r * 0.82 * sin(a)
        rod((x - 0.078, y, h), (x + 0.078, y, h), 0.016, "navy", 6)


@piece(15, "Return main", "Walk the curved pipe and step over the flange bolts.")
def mainpipe(t):
    tube(
        [(-2, 0, 0), (-2, 0, 0.4)]
        + [(-1.6 - 0.4 * cos(i * pi / 24), 0, 0.4 + 0.4 * sin(i * pi / 24)) for i in range(1, 13)]
        + [(2, 0, 0.8)],
        0.15,
        "teal",
        32,
    )
    for x in [-1.4, 0.7, 1.89]:
        flange(x, 0.8, 0.226)
    for x in [-0.7, -0.58]:
        rod((x, 0, 0.8), (x + 0.066, 0, 0.8), 0.151, "snow", 32)
    post(-2, 0, 0, 0.09, 0.234, "steel", 32)


@piece(16, "Centre rail", "Cross the single chrome rail with slow steps.")
def rail(t):
    handle(0, 0, 0, 3.6, 0.96, "chrome", 0.062)
    for x in [-1.8, 0, 1.8]:
        foot(x, 0, 0, 0.067)
        if x == 0:
            post(0, 0, 0, 0.96, 0.048)
    rod((-1.8, 0, 0.45), (1.8, 0, 0.45), 0.035, "steel")
    for d in D:
        rod((d * 1.04, 0, 0.96), (d * 1.31, 0, 0.96), 0.067, "pink")


def trough(curve, depth):
    for side in D:
        for j in range(4):

            def pt(u, a, r):
                ang = (u - 0.5) * curve
                return (
                    (3.6 / curve + r * sin(a)) * sin(ang),
                    (3.6 / curve + r * sin(a)) * cos(ang) - 3.6 / curve,
                    depth * (1 - u) + 0.76 - r * cos(a),
                )

            rows = []
            for i in range(13):
                u = (j + i / 12) / 4
                rows.append(
                    [
                        pt(u, side * k * 0.083, r)
                        for r, ks in [(0.72, range(16)), (0.79, reversed(range(16)))]
                        for k in ks
                    ]
                )
            loft(rows, "mint" if j % 2 else "pool")
            tube([pt(j / 4, side * k * 0.083, 0.793) for k in range(16)], 0.028, "steel")
            tube([pt((j + i / 12) / 4, side * 1.25, 0.75) for i in range(13)], 0.056, "snow")


@piece(
    17,
    "Flume lip",
    "Follow the white rim around the curve without slipping inside.",
    angle=23,
    elevation=38,
)
def lip(t):
    trough(1.65, 0)


@piece(18, "Overflow channel", "Walk the narrow tiled edge beside the slotted return.")
def gutter(t):
    box(0, 0, 0.26, 3.7, 0.54, 0.52, "tile")
    box(0, 0, 0.525, 3.66, 0.32, 0.036, "navy")
    for i in range(72):
        box((i - 35.5) * 0.05, 0, 0.56, 0.031, 0.34, 0.063, "snow", 0.01)
    for d in D:
        box(0, d * 0.219, 0.556, 3.71, 0.112, 0.123, "teal", 0.033)
        for i in range(12):
            box(0.3 * (i - 5.5), d * 0.219, 0.623, 0.296, 0.118, 0.048, "snow", 0.015)


@piece(19, "Safety boom", "Step between the hinged floats and avoid the gaps.", True)
def boom(t):
    for i in range(5):
        x = (i - 2) * 0.86
        z = 0.34 + 0.17 * t * sin(2 * i)
        rod((x - 0.35, 0, z), (x + 0.35, 0, z), 0.173, "gold" if i % 2 else "red", 28)
        for d in D:
            rod((x + 0.21 * d, 0, z), (x + 0.31 * d, 0, z), 0.177, "snow", 24)
            rod((x + 0.34 * d, 0, z), (x + 0.4 * d, 0, z), 0.098, "steel")
        if i:
            rod((x - 0.48, 0, 0.34 + 0.17 * t * sin(2 * (i - 1))), (x - 0.38, 0, z), 0.032, "navy")


@piece(20, "Slack line", "Allow for the cable dropping as you approach the middle.", True, 21)
def cable(t):
    for d in D:
        x = 2.21 * d
        foot(x, 0, 0, 0.11)
        post(x, 0, 0, 1.18, 0.105, "chrome")
        post(x, 0, 1.15, 0.085, 0.126, "teal")
        hoop(x - d * 0.131, 0, 0.95, 0.11, 0.027, "steel", True)
    for i in range(3):
        path = []
        for j in range(121):
            u = j / 120
            a = u * TAU * 15 + i * TAU / 3
            path.append(
                ((u - 0.5) * 4, 0.028 * cos(a), 0.95 - (0.16 + 0.48 * t) * 4 * u * (1 - u) + 0.028 * sin(a))
            )
        tube(path, 0.029, ["pink", "snow", "iris"][i], 8)


@piece(21, "Foam noodle", "Cross the hollow foam in 1.5 s before it sinks.", True, 22, 27)
def noodle(t):
    for i in range(5):

        def profile(u, i=i):
            x = (i - 2.5 + u) * 0.3
            return [
                (x, r * cos(a), 0.52 - 0.44 * t * (1 - 0.42 * x * x) + r * sin(a))
                for r, ks in [(0.06, range(25)), (0.022, reversed(range(25)))]
                for a in [TAU * k / 24 for k in ks]
            ]

        loft([profile(j / 6) for j in range(7)], "pink" if i % 2 == 0 else "iris")
    for d in D:
        x = 0.536 * d
        rod(
            (x - 0.014, 0, 0.52 - 0.44 * t * (1 - 0.42 * x * x)),
            (x + 0.014, 0, 0.52 - 0.44 * t * (1 - 0.42 * x * x)),
            0.061,
            "snow",
        )


def ring(r=0.61, w=0.23, m="iris", n=12):
    for i in range(n):
        loft(
            [
                [
                    ((r + w * cos(b)) * cos(a), (r + w * cos(b)) * sin(a), w * sin(b))
                    for b in [TAU * k / 24 for k in range(24)]
                ]
                for a in [TAU * (i + j / 8) / n for j in range(9)]
            ],
            m if i % 3 else "snow",
        )
    for d in D:
        hoop(0, 0, 0, r + d * w, 0.009, "pink", n=72)
    for d in D:
        handle(0, r * d, w - 0.024, 0.28, 0.09, "teal", 0.021)


@piece(
    22, "Cloud ring", "Land over the inflated rim and counter the tilt before it sinks.", True, elevation=38
)
def donut(t):
    place(ring, axis="Y", angle=0.436 * t)


def cushion(x, y, z, w, l, h, m):
    rows = []
    for d in D:
        for k in [0.08, 0.44, 0.76, 0.94, 1] if d < 0 else [1, 0.94, 0.76, 0.44, 0.08]:
            rows.append(
                [
                    (
                        x + w * 0.5 * k * cos(a),
                        y + d * (l * 0.5 - 0.13 * (1 - (1 - k * k) ** 0.5)),
                        z + h * 0.5 * k * sin(a),
                    )
                    for a in [TAU * j / 20 for j in range(20)]
                ]
            )
    loft(rows, m)


@piece(23, "Channel raft", "Balance between the bolsters and leave before the three-second sink.", True)
def raft(t):
    def floatbed():
        for i in range(6):
            cushion((i - 2.5) * 0.262, 0, 0, 0.286, 2, 0.32, "pink" if i % 2 else "snow")
        for d in D:
            x = d * 0.833
            cushion(x, 0, 0.03, 0.25, 1.97, 0.34, "teal")
            for y in [-0.54, 0.54]:
                place(lambda: handle(0, 0, 0, 0.3, 0.078, "gold", 0.02), (x, y, 0.188), "Z", pi / 2)

    place(floatbed, axis="X", angle=-0.38 * t)


@piece(
    24, "Paddle duck", "Take off while the back is firm. The duck folds flat in three seconds.", True, 49
)
def duck(t):
    def toy():
        ball(0, 0, 0.37, 0.79, 0.94, 0.4, "gold", 36)
        ball(0, -0.63, 0.92, 0.46, 0.45, 0.49, "gold", 32)
        ball(0, -1.02, 0.85, 0.29, 0.28, 0.099, "red")
        ball(0, -1, 0.79, 0.25, 0.23, 0.065, "red")
        for d in D:
            ball(d * 0.31, -0.957, 1.03, 0.065, 0.074, 0.09, "navy")
            ball(d * 0.327, -1.01, 1.069, 0.021, 0.026, 0.025, "snow")
            ball(d * 0.66, 0.04, 0.53, 0.21, 0.58, 0.21, "gold")
            for j in range(3):
                ball(d * 0.81, 0.03 + j * 0.136, 0.56, 0.076, 0.16, 0.078, "pink")
        post(0, 0.55, 0.62, 0.04, 0.052, "teal")

    place(toy, scale=(1 + 0.15 * t, 1, 1 - 0.71 * t))


@piece(25, "Admission rotor", "Time the jump between the padded arms as they rotate.", True)
def rotor(t):
    post(0, 0, 0, 0.12, 0.36, "steel", 32)
    post(0, 0, 0.08, 1.2, 0.244, "teal", 40)
    for h in [0.16, 1.17]:
        post(0, 0, h, 0.05, 0.248, "chrome", 36)
    post(0, 0, 1.26, 0.11, 0.28, "snow", 40)
    post(0, 0, 1.368, 0.016, 0.175, "green", 36)
    for j in range(3):

        def arm():
            rod((0.19, 0, 0.84), (1.53, 0, 0.84), 0.061)
            rod((0.44, 0, 0.84), (1.51, 0, 0.84), 0.106, "pink")
            for i in range(3):
                rod((1.09 + i * 0.12, 0, 0.84), (1.15 + i * 0.12, 0, 0.84), 0.108, "snow")
            ball(1.52, 0, 0.84, 0.08, 0.099, 0.099, "navy")

        place(arm, angle=j * TAU / 3 + t * 1.12)


@piece(26, "Surge gate", "Wait on the high step until the surge uncovers the low shelf.", True)
def gate(t):
    plinth(3, 0.92, 0.47, 0, -0.42)
    plinth(0.87, 1, 1.21, -1.06, -0.42, "iris")
    box(0, 0.21, 1, 3, 0.41, 2, "tile")
    badge(0.25, -0.018, 1.64, "SURGE", 0.23)
    for i in range(13):
        box(-0.74 + i * 0.175, -0.018, 0.86, 0.113, 0.08, 0.68, "navy", 0.035)
    for i in range(15):
        x = -0.74 + i * 0.15
        h = 0.69 + 0.12 * cos(i * 1.5)
        tube(
            [
                (x, -0.03, 0.78),
                (x, -0.09 - 0.23 * t, 0.74 + t * h * 0.32),
                (x, -0.12 - 0.63 * t, 0.53 + t * h * 0.58),
                (x, -0.15 - 0.88 * t, 0.35 + 0.22 * t),
            ],
            [0.079, 0.11, 0.108, 0.087],
            "water",
        )
        ball(x, -0.15 - 0.88 * t, 0.35 + 0.22 * t, 0.12, 0.1, 0.08 + 0.05 * sin(i), "foam")


@piece(27, "Mushroom shower", "Cross on the dry beat before the water curtain pushes you sideways.", True)
def mushroom(t):
    post(0, 0, 0, 0.17, 0.57, "teal", 40)
    post(0, 0, 0.15, 1.86, 0.19, "snow", 36)
    for z in [0.23, 0.39, 1.63, 1.82]:
        post(0, 0, z, 0.067, 0.213, "mint")
    for i in range(16):
        loft(
            [
                [
                    (r * cos(u), r * sin(u), z)
                    for r, z in [
                        (0.03, 2.48),
                        (0.52, 2.4),
                        (0.96, 2.27),
                        (1.24, 2.08),
                        (1.29, 1.94),
                        (1.21, 1.9),
                        (0.04, 1.94),
                    ]
                ]
                for u in [TAU * (i + j / 6) / 16 for j in range(7)]
            ],
            "pink" if i % 2 else "snow",
        )
    hoop(0, 0, 1.91, 1.21, 0.044, "teal")
    for i in range(40):
        a = TAU * i / 40
        tube(
            [
                (
                    (1.22 + 0.37 * u) * cos(a),
                    (1.22 + 0.37 * u) * sin(a),
                    1.9 - (0.15 + 0.095 * sin(i * 2) + 1.63 * t) * u * u,
                )
                for u in [j / 8 for j in range(9)]
            ],
            0.019,
            "water" if i % 3 else "foam",
            8,
        )


@piece(
    28,
    "Lazy river shuttle",
    "Board the slatted float when it passes and step off at the next stop.",
    True,
    22,
    32,
)
def shuttle(t):
    for d in D:
        rod((-2.3, d * 0.66, 0.21), (2.3, d * 0.66, 0.21), 0.058, "steel")
        for s in D:
            post(2.25 * s, d * 0.66, 0, 0.38, 0.108, "teal")
    x = -1.22 + 2.44 * t
    for d in D:
        rod((x - 0.84, d * 0.52, 0.35), (x + 0.84, d * 0.52, 0.35), 0.145, "iris")
    for i in range(9):
        box(x + (i - 4) * 0.19, 0, 0.51, 0.18, 1.46, 0.102, "chalk" if i % 2 else "snow", 0.023)
    for d in D:
        box(x, d * 0.09, 0.569, 0.33, 0.064, 0.02, "teal", rot=-d * 0.55)
        handle(x, d * 0.67, 0.56, 0.64, 0.097, "pink")


@piece(
    29, "Trapeze buoy", "Catch the hanging ring on the backswing and release over the far edge.", True, 20
)
def trapeze(t):
    rod((-1.86, 0, 3.16), (1.86, 0, 3.16), 0.124, "teal", 24)
    for d in D:
        post(d * 1.77, 0, 0, 3.18, 0.077, "steel")
    for d in D:
        foot(d * 1.77, 0, 0, 0.09)
    rod((-0.18, 0, 3.16), (0.18, 0, 3.16), 0.151, "chrome")

    def swing():
        post(0, 0, -1.56, 1.55, 0.035, "sand")
        for j in range(7):
            post(0, 0, -1.59 + j * 0.031, 0.026, 0.057, "teal")
        hoop(0, 0, -2.06, 0.434, 0.083, "red", True)
        hoop(0, 0, -2.06, 0.514, 0.013, "snow", True)

    place(swing, (0, 0, 3.16), "Y", -0.39 + 0.78 * t)


@piece(30, "Roll cover", "Run across the vinyl slats before they wind onto the reel.", True)
def cover(t):
    for d in D:
        box(d * 0.98, 0, 0.34, 0.18, 3.55, 0.68, "tile")
        box(d * 0.98, 0, 0.68, 0.2, 3.56, 0.07, "teal")
        box(d * 0.98, 1.29, 0.87, 0.17, 0.44, 0.58, "steel", 0.08)
    rod((-1.15, 1.29, 1.02), (1.15, 1.29, 1.02), 0.079)
    rod((-0.9, 1.29, 1.02), (0.9, 1.29, 1.02), 0.294 + 0.112 * t, "pool", 48)
    for j in range(23):
        u = j * 0.121
        a = max(0, 5.4 * t - u / 0.4)
        y = 1.29 - max(u - 2.16 * t, 0) + 0.4 * sin(a)
        z = 0.62 + 0.4 * (1 - cos(a))
        box(0, y, z, 1.79, 0.119, 0.047, "mint" if j % 3 else "snow", 0.016, Matrix.Rotation(a, 3, "X"))


@piece(31, "Drop grille", "Step off the grating before the yellow border drops 0.3 m.", True, elevation=36)
def grille(t):
    for d in D:
        box(d * 0.79, 0, 0.265, 0.13, 1.94, 0.53, "navy")
        box(0, d * 0.94, 0.265, 1.58, 0.109, 0.53, "navy")
        box(d * 0.79, 0, 0.531, 0.129, 1.92, 0.027, "gold")
        for i in range(8):
            box(d * 0.79, (i - 3.5) * 0.227, 0.55, 0.138, 0.071, 0.014, "coal", rot=-0.32)
    z = 0.51 - 0.3 * t
    for i in range(18):
        box((i - 8.5) * 0.08, 0, z, 0.033, 1.76, 0.094, "steel", 0.005)
    for j in range(8):
        box(0, (j - 3.5) * 0.237, z - 0.044, 1.45, 0.053, 0.07, "chrome")


def motor(x, y, z, segments=None):
    rod((x - 0.36, y, z), (x + 0.36, y, z), 0.235, "teal", segments or 32)
    for i in range(9):
        a = x - 0.224 + i * 0.056
        rod((a, y, z), (a + 0.02, y, z), 0.251, "pool", segments or 28)
    for d in D:
        rod((x + 0.31 * d, y, z), (x + 0.38 * d, y, z), 0.25, "steel", segments or 32)
    box(x, y, z - 0.245, 0.7, 0.43, 0.117, "navy")
    box(x, y, z + 0.228, 0.27, 0.23, 0.135, "teal")


@piece(32, "Pump circuit", "Ride the pump-driven float around the loop and jump at the bend.", True, 24, 37)
def circuit(t):
    for r in [1.09, 1.82]:
        hoop(0, 0, 0.23, r, 0.083, "teal", n=72)
    for i in range(8):
        a = i * TAU / 8
        post(1.82 * cos(a), 1.82 * sin(a), 0, 0.24, 0.093, "steel")
    motor(0, 0, 0.32)
    for d in D:
        rod((0.33 * d, 0, 0.32), (1.09 * d, 0, 0.23), 0.091, "chrome")

    place(floatpad, angle=-0.65 + t * 1.3)


def floatpad():
    box(0, -1.46, 0.44, 1.56, 1.07, 0.33, "pink", 0.152)
    for j in range(7):
        box(0.2 * (j - 3), -1.46, 0.614, 0.182, 0.93, 0.061, "snow", 0.029)
    for d in D:
        handle(d * 0.48, -1.91, 0.617, 0.31, 0.076, "teal", 0.02)


@piece(33, "Fast flume", "Ride the chute and lean to line up the exit.", True, 33, 33)
def flume(t):
    trough(0.73, 1.24)

    def surface(u, a, r):
        theta = 0.73 * (u - 0.5)
        return (
            (3.6 / 0.73 + r * sin(a)) * sin(theta),
            (3.6 / 0.73 + r * sin(a)) * cos(theta) - 3.6 / 0.73,
            1.24 * (1 - u) + 0.76 - r * cos(a),
        )

    loft(
        [
            [
                surface(i / 32, k * 0.072, r)
                for r, ks in [(0.67, range(-7, 8)), (0.72, reversed(range(-7, 8)))]
                for k in ks
            ]
            for i in range(33)
        ],
        "water",
    )
    for i in range(9):
        u = 0.07 + 0.029 * i + 0.53 * t
        tube([surface(u + 0.03 * cos(i + 2 * j), 0.052 * j, 0.646) for j in range(-8, 9)], 0.018, "foam", 8)
    for i in range(17):
        ball(
            *surface(0.17 + 0.01 * i + t * 0.53, 0.4 * sin(i), 0.62 + 0.02 * sin(i)),
            0.039,
            0.034,
            0.039,
            "foam",
            10,
        )


def puddle(x, y, z, w, l, m):
    loft(
        [
            [
                (
                    x + r * w * cos(a) * (1 + 0.084 * sin(5 * a) + 0.1 * cos(3 * a)),
                    y + r * l * sin(a) * (1 + 0.16 * cos(6 * a)),
                    z + h,
                )
                for a in [TAU * i / 80 for i in range(80)]
            ]
            for r, h in [(1, 0), (0.96, 0.007), (0.61, 0.009)]
        ],
        m,
    )


def warning(x, y, z):
    def sign():
        for d in D:
            box(0, d * 0.108, 0.32, 0.426, 0.045, 0.66, "gold", 0.018, Matrix.Rotation(d * 0.34, 3, "X"))
        rod((-0.22, 0, 0.639), (0.22, 0, 0.639), 0.033, "coal")

        def plate():
            box(0, 0, 0, 0.31, 0.019, 0.19, "navy")
            label(0, -0.011, 0, "WET", 0.114, "gold")

        place(plate, (0, -0.143, 0.318), "X", -0.34)

    place(sign, (x, y, z))


@piece(34, "Wet threshold", "Release movement before landing to avoid sliding off the glaze.", elevation=34)
def slippery(t):
    plinth(2.2, 1.54, 0.32, m="iris")
    box(0, 0, 0.332, 2.05, 1.38, 0.04, "wet")
    puddle(0.18, -0.12, 0.354, 0.66, 0.37, "glass")
    for i in range(7):
        ball(-0.51 + i * 0.178, 0.35 + 0.053 * sin(i * 5), 0.356, 0.054, 0.037, 0.013, "water")
    warning(-0.73, 0.3, 0.352)


@piece(35, "Stripped tiles", "Take the intact outer row and jump across the missing corner.", elevation=39)
def broken(t):
    box(0, 0, 0.2, 2.12, 1.39, 0.4, "slab")
    for i in range(12):
        for j in range(8):
            if (i > 8 and j < 3) or (3 <= i <= 6 and abs(j - 4) < 2 and (i + j) % 3):
                continue
            box(
                (i - 5.5) * 0.175,
                (j - 3.5) * 0.171,
                0.433,
                0.169,
                0.165,
                0.056,
                "iris" if j == 5 else "snow",
                0.007,
            )
    for i in range(17):
        x = 0.54 + i * 0.027
        y = -0.47 + 0.15 * sin(4 * i)
        loft(
            [
                [(x + u, y + v, h) for u, v in [(0, 0), (0.064, 0.015), (0.011, 0.08)]]
                for h in [0.402, 0.432 + i % 3 * 0.013]
            ],
            "snow" if i % 2 else "chalk",
        )
    for j in range(6):
        box(-0.195, -0.186 + j * 0.062, 0.403, 0.48, 0.022, 0.01, "sand")


@piece(36, "Algae run", "Use the clean stepping stones between the slippery green patches.", elevation=36)
def algae(t):
    plinth(2.57, 1.24, 0.47, m="teal")
    for i in range(5):
        x = (i - 2) * 0.51
        y = 0.18 * cos(pi * i)
        # Islands of scum feather out into fine strands and trapped bubbles.
        puddle(x, y, 0.475, 0.242, 0.264, "mud")
        for j in range(19):
            a = j * 2.39 + i
            u = x + 0.207 * cos(a)
            v = y + 0.199 * sin(a)
            path = [
                (u + 0.058 * sin(a + 3 * k), v + 0.096 * k - 0.035, 0.486 + 0.002 * cos(a))
                for k in (0, 0.25, 0.5, 0.75, 1)
            ]
            tube(path, [0.003, 0.012, 0.019, 0.011, 0.003], ["moss", "leaf", "lime"][j % 3], 6)
            ball(u, v, 0.486, 0.023, 0.037, 0.009, "moss", 8)
        for j in range(4):
            puddle(
                x + 0.06 * sin(i + j * 3),
                y + 0.065 * j - 0.1,
                0.484 + 0.003 * j,
                0.166 - 0.025 * j,
                0.091,
                ["leaf", "moss", "leaf", "moss"][j],
            )
        box(x, -y * 1.64, 0.493, 0.376, 0.312, 0.046, "tile", 0.022)


@piece(37, "Spalling edge", "Move right away when the loose coping starts to fall.", True)
def spall(t):
    box(0, 0.17, 0.61, 2.48, 0.51, 1.22, "tile")
    box(0, -0.084, 1.08, 2.46, 0.05, 0.12, "pink")
    for i in range(10):
        x = (i - 4.5) * 0.247
        f = t * max(0, 1 - abs(i - 5) * 0.29)
        rod((x, -0.06, 1.157), (x, -0.32, 1.157), 0.015, "steel")
        box(
            x,
            -0.27 - f * 0.36,
            1.244 - 0.96 * f,
            0.239,
            0.38,
            0.167,
            "snow",
            0.025,
            Matrix.Rotation(f * 1.24, 3, "X"),
        )
        for j in range(3):
            ball(
                x + 0.06 * j,
                -0.177 - 0.43 * f,
                1.191 - (0.67 + 0.14 * j) * f,
                0.026,
                0.031,
                0.024,
                "slab",
                8,
            )


@piece(38, "Cross current", "Jump against the marked current to stay on the pad.", True, elevation=40)
def current(t):
    box(0, 0, 0.13, 2.9, 1.44, 0.26, "water", 0.085)
    for d in D:
        box(1.38 * d, 0, 0.23, 0.21, 1.5, 0.46, "tile")
        for j in range(7):
            box(1.38 * d, 0.197 * (j - 3), 0.47, 0.16, 0.119, 0.029, "teal")
    for i in range(3):
        x = -0.98 + i * 0.68 + 0.63 * t
        for d in D:
            box(x, d * 0.14, 0.277, 0.43, 0.098, 0.034, "foam", rot=-d * 0.86)
    for i in range(24):
        x = -1 + 0.38 * t + (i % 6) * 0.327
        y = (0.42 + 0.082 * (i % 3)) * (-1 if i < 12 else 1)
        ball(x, y, 0.263, 0.119, 0.019, 0.02, "ice" if i % 4 else "mint", 12)


@piece(
    39,
    "Intake vortex",
    "Jump past the spiral before the current pulls you into the intake.",
    True,
    elevation=49,
)
def vortex(t):
    post(0, 0, 0, 0.137, 1.34, "navy", 64)
    for j in range(4):
        hoop(0, 0, 0.15, 0.106 + j * 0.113, 0.023, "chrome")
    for i in range(9):
        a = TAU * i / 9
        rod((0, 0, 0.154), (0.46 * cos(a), 0.46 * sin(a), 0.154), 0.013, "steel")
    loft(
        [
            [(r * cos(a), r * sin(a), z) for a in [TAU * i / 72 for i in range(72)]]
            for r, z in [
                (1.32, 0.145),
                (1.32, 0.71),
                (0.98, 0.68),
                (0.63, 0.54),
                (0.453, 0.23),
                (0.451, 0.15),
            ]
        ],
        "water",
        True,
    )
    for i in range(5):
        path = []
        for k in range(43):
            u = k / 42
            a = i * TAU / 5 + u * (2.33 + 0.91 * t) + t * 0.61
            r = 0.471 + 0.81 * u
            path.append((r * cos(a), r * sin(a), 0.29 + 0.43 * (1 - (1 - u) ** 3.8)))
        tube(path, 0.027, "foam")
        for j in range(8):
            ball(*path[j * 5], 0.039, 0.039, 0.055, "foam", 10)
    hoop(0, 0, 0.72, 1.32, 0.044, "teal", n=72)


@piece(40, "Pressure cannon", "Wait for the stream to drop before crossing its path.", True, 24)
def cannon(t):
    plinth(0.77, 0.72, 0.36, -1, 0)
    post(-1, 0, 0.36, 0.57, 0.129, "teal", 28)
    post(-1, 0, 0.86, 0.097, 0.214, "steel", 28)
    tube(
        [(-1, 0, 0.9), (-1, 0, 1.03), (-0.93, 0, 1.14), (-0.79, 0, 1.21), (-0.55, 0, 1.25)],
        0.124,
        "red",
        24,
    )
    rod((-0.59, 0, 1.24), (-0.39, 0, 1.27), 0.137, "chrome", 24)
    handle(-0.95, 0, 1.11, 0.38, 0.25, "gold")
    for i in range(8):
        a = TAU * i / 8
        tube(
            [
                (
                    -0.38 + u * (0.19 + t * 2.29),
                    (0.049 + 0.086 * u) * cos(a),
                    1.27 + 0.058 * sin(a) + 0.37 * u * t - (0.25 + t * 0.95) * u * u,
                )
                for u in [j / 15 for j in range(16)]
            ],
            0.027,
            "water" if i % 3 else "foam",
            9,
        )
    for j in range(12):
        ball(
            -0.19 + 2.29 * t + 0.071 * sin(j * 3),
            0.129 * cos(j),
            1.012 - 0.58 * t + 0.13 * sin(j),
            0.033,
            0.027,
            0.07,
            "water",
            10,
        )


def tubes(x, y, z, w=1.96):
    box(x, y, z, w, 0.42, 0.153, "steel", 0.032)
    box(x, y, z - 0.064, w - 0.06, 0.37, 0.082, "snow")
    for d in D:
        a = y + d * 0.103
        rod((x - w * 0.456, a, z - 0.17), (x + w * 0.456, a, z - 0.17), 0.048, "lamp", 24)
        for e in D:
            box(x + e * w * 0.451, a, z - 0.137, 0.065, 0.13, 0.148, "navy")


@piece(
    41, "Live ballast", "Wait for the arcs to disappear before stepping over the flooded cable.", True, 22
)
def ballast(t):
    plinth(2.81, 1.39, 0.2)
    puddle(0.27, 0, 0.211, 0.88, 0.49, "glass")
    for d in D:
        post(d * 1.01, 0.49, 0.21, 2.24, 0.036, "steel")
        foot(d * 1.01, 0.49, 0.21)
    rod((-1.01, 0.49, 2.43), (1.01, 0.49, 2.43), 0.047)
    place(lambda: tubes(0, 0, 0), (0, 0.44, 1.79), "Y", 0.39)
    for d in D:
        x = 0.76 * d
        rod((x, 0.46, 2.43), (x, 0.46, 1.87 - x * 0.4), 0.012, "navy")
    tube(
        [(0.9, 0.43, 1.41), (0.98, 0.35, 1.08), (0.86, 0.16, 0.84), (0.88, 0.04, 0.48), (0.73, 0, 0.23)],
        0.025,
        "coal",
    )
    for i in range(4):
        tube(
            [
                (
                    0.73 - j * (0.004 + 0.132 * t),
                    0.084 * sin(j * 3 + i) + t * (i - 1.5) * j * 0.019,
                    0.225 + t * 0.17 * (0.5 + 0.5 * sin(i + 4 * j)),
                )
                for j in range(11)
            ],
            0.013,
            "ice",
            8,
        )


@piece(
    42,
    "Deep end notice",
    "Use the impossible depth marker to recognise a return to the same hall.",
    angle=20,
    elevation=16,
)
def signpost(t):
    for d in D:
        foot(d * 0.49, 0, 0, 0.055)
        post(d * 0.49, 0, 0, 2.04, 0.049, "steel")
        ball(d * 0.49, 0, 2.055, 0.054, 0.054, 0.054, "chrome")
    for z, h, m in [(1.65, 0.72, "teal"), (1.047, 0.37, "pink"), (0.662, 0.34, "snow")]:
        box(0, -0.09, z, 1.64, 0.112, h, m, 0.055)
        for d in D:
            rod((d * 0.749, -0.14, z), (d * 0.749, -0.16, z), 0.019, "chrome", 8)
    label(0, -0.15, 1.68, "4,000 m", 0.373)
    label(0, -0.15, 1.414, "SHALLOW   END", 0.089)
    label(0, -0.15, 1.048, "NO   REMEMBERING", 0.121, "navy")
    label(0, -0.15, 0.658, "RETURN   BY   06:60", 0.112, "navy")


@piece(43, "Pace clock", "Orient by the red hand frozen one minute before closing.", angle=24, elevation=14)
def clock(t):
    for y, r, m in [(0.09, 0.754, "steel"), (0.028, 0.737, "teal"), (-0.029, 0.67, "snow")]:
        rod((0, y + 0.045, 0.76), (0, y - 0.045, 0.76), r, m, 80)
    hoop(0, -0.044, 0.76, 0.694, 0.034, "navy", True, 80)
    for j in range(60):
        a = j * TAU / 60
        r = 0.576 if j % 5 else 0.515
        rod(
            (r * sin(a), -0.08, 0.76 + r * cos(a)),
            (0.623 * sin(a), -0.08, 0.76 + 0.623 * cos(a)),
            0.007 if j % 5 else 0.016,
            "navy",
            8,
        )
        if j % 5 == 0:
            label(0.444 * sin(a), -0.082, 0.76 + 0.444 * cos(a), str(j or 60), 0.115, "navy")
    label(0, -0.083, 0.53, "L I D O", 0.062, "teal")
    for a, l, m, y in [(0.96, 0.47, "navy", -0.1), (-0.1047, 0.609, "red", -0.136)]:
        rod((-0.117 * sin(a), y, 0.76 - 0.117 * cos(a)), (l * sin(a), y, 0.76 + l * cos(a)), 0.019, m)
    rod((0, -0.09, 0.76), (0, -0.17, 0.76), 0.049, "chrome")


@piece(44, "Cold drinks", "Find the vending machine to identify the dry rest bay.", angle=26, elevation=17)
def vendor(t):
    for d in D:
        for s in D:
            foot(d * 0.424, s * 0.3, 0, 0.053)
    box(0, 0, 1.033, 1.17, 0.87, 1.98, "teal", 0.072)
    box(0, -0.414, 1.048, 1.14, 0.153, 1.92, "iris", 0.043)
    box(-0.107, -0.493, 1.27, 0.806, 0.067, 1.214, "navy", 0.034)
    for j in range(3):
        z = 0.788 + j * 0.351
        for i in range(5):
            x = -0.403 + i * 0.147
            post(x, -0.576, z, 0.228, 0.064, ["pink", "pool", "mint", "gold", "iris"][(i + j) % 5], 24)
            for h in [0, 0.224]:
                post(x, -0.576, z + h, 0.008, 0.065, "chrome")
            post(x, -0.576, z + 0.079, 0.057, 0.065, "snow")
            box(x, -0.629, z - 0.039, 0.088, 0.026, 0.023, "green", 0.007)
        box(-0.107, -0.569, z - 0.04, 0.789, 0.13, 0.072, "steel")
        box(-0.107, -0.579, z + 0.275, 0.76, 0.042, 0.019, "ice")
    box(0.419, -0.501, 1.117, 0.195, 0.049, 0.681, "teal")
    box(0.419, -0.535, 1.347, 0.143, 0.027, 0.102, "coal")
    label(0.419, -0.552, 1.35, "0.00", 0.053, "green")
    for i in range(12):
        box(0.419 + (i % 3 - 1) * 0.048, -0.541, 1.214 - (i // 3) * 0.058, 0.038, 0.023, 0.042, "snow")
    box(0.419, -0.54, 0.884, 0.127, 0.025, 0.028, "coal")
    box(-0.081, -0.507, 0.391, 0.661, 0.082, 0.261, "coal", 0.055)
    box(-0.081, -0.556, 0.455, 0.617, 0.073, 0.102, "steel")
    label(-0.06, -0.496, 1.937, "S P R I N G", 0.12)
    for j in range(4):
        box(0.4, -0.492, 0.26 + 0.044 * j, 0.196, 0.023, 0.017, "navy")


@piece(45, "Paging horns", "Locate the announcement post at the junction of two halls.")
def pa(t):
    post(0, 0, 0, 2.64, 0.06, "steel")
    foot(0, 0, 0, 0.112)
    box(0, 0, 0.623, 0.26, 0.213, 0.45, "teal")
    badge(0, -0.117, 0.63, "PA", 0.076)

    def horn():
        rod((0, 0.01, 0), (0, 0.21, 0), 0.145, "steel")
        loft(
            [
                [(r * cos(a), y, r * sin(a)) for a in [TAU * j / 36 for j in range(36)]]
                for y, r in [
                    (0.12, 0.11),
                    (-0.16, 0.14),
                    (-0.42, 0.302),
                    (-0.475, 0.32),
                    (-0.48, 0.296),
                    (-0.162, 0.117),
                    (0, 0.083),
                ]
            ],
            "snow",
        )
        hoop(0, -0.473, 0, 0.32, 0.019, "teal", True)
        rod((0, 0.035, 0), (0, -0.336, 0), 0.069, "navy")

    for d in D:
        rod((0, 0, 2.39), (0.31 * d, 0, 2.39), 0.053, "chrome")
        place(horn, (0.31 * d, 0, 2.39), "Z", 0.68 * d)


@piece(46, "Rescue station", "Use the orange ring and coiled line as a landmark across the water.")
def rescue(t):
    post(0, 0.069, 0, 2.11, 0.074, "teal")
    foot(0, 0.069, 0, 0.1)
    box(0, 0, 1.415, 1.26, 0.133, 1.54, "navy", 0.135)
    label(0, -0.071, 2, "RESCUE", 0.157)
    place(lambda: ring(0.429, 0.121, "red", 12), (0, -0.183, 1.334), "X", pi / 2)
    hoop(0, -0.187, 1.34, 0.592, 0.014, "sand", True)
    for i in range(5):
        hoop(0, -0.14 - i * 0.018, 1.34, 0.166, 0.014, "sand", True)
    for d in D:
        box(0.271 * d, -0.152, 0.833, 0.07, 0.27, 0.12, "chrome")


@piece(47, "Plastic palm", "Recognise the lobby by the striped ceramic planter.", angle=24)
def palm(t):
    loft(
        [
            [(r * cos(a), r * sin(a), z) for a in [TAU * j / 36 for j in range(36)]]
            for r, z in [
                (0.27, 0),
                (0.31, 0.049),
                (0.392, 0.611),
                (0.417, 0.631),
                (0.413, 0.703),
                (0.36, 0.702),
                (0.35, 0.63),
            ]
        ],
        "pink",
    )
    hoop(0, 0, 0.63, 0.403, 0.02, "snow")
    post(0, 0, 0.623, 0.031, 0.352, "mud", 36)
    for i in range(27):
        a = i * 2.4
        r = 0.302 * ((i + 1) / 27) ** 0.5
        ball(r * cos(a), r * sin(a), 0.664, 0.044, 0.042, 0.032, "sand", 9)
    for i in range(22):

        def leaf(i=i):
            rows = []
            for k in range(15):
                u = k / 14
                x = 0.05 + (0.41 + 0.51 * (i % 5) / 4) * u**1.65
                z = 0.64 + (1.13 + 0.7 * sin(i * 3.41)) * u + (0.26 + 0.66 * cos(i * 3)) * sin(u * pi)
                w = 0.004 + 0.115 * sin(pi * u) ** 0.83
                rows.append(
                    [
                        (x, y, z + h)
                        for y, h in [
                            (-w, 0.052),
                            (0.001, 0.008),
                            (w, 0.038),
                            (w, 0.029),
                            (0, 0),
                            (-w, 0.044),
                        ]
                    ]
                )
            loft(rows, ["leaf", "teal", "lime", "leaf"][i % 4])
            tube([row[1] for row in rows], 0.006, "lime", 6)

        place(leaf, angle=i * 2.4)


@piece(48, "Toy trolley", "Spot the return cart at the entrance to the shallow baths.")
def toys(t):
    box(0, 0, 0.19, 1.41, 0.81, 0.091, "mint", 0.048)
    for d in D:
        for s in D:
            x, y = d * 0.61, s * 0.326
            rod((x, y - 0.047, 0.098), (x, y + 0.047, 0.098), 0.093, "rubber")
            rod((x, y - 0.056, 0.098), (x, y + 0.056, 0.098), 0.044, "chrome")
        handrail(0.64 * d, 0, 0.212, 0.72, 0.8)
        for j in range(9):
            post(0.14 * (j - 4), d * 0.352, 0.2, 0.58, 0.014, "snow")
        rod((-0.65, d * 0.35, 0.78), (0.65, d * 0.35, 0.78), 0.026, "teal")
    for i in range(6):
        x = -0.56 + 0.122 * i
        rod(
            (x, 0.16, 0.24),
            (x - 0.3 + 0.09 * i, 0.11, 1.41 + 0.27 * cos(i * 2)),
            0.061,
            ["gold", "iris", "mint", "pink"][i % 4],
        )
    for i, m in enumerate(["pink", "pool", "iris"]):
        place(lambda m=m: ring(0.282, 0.097, m), (0.28, -0.02, 0.35 + i * 0.214))
    badge(0, -0.457, 0.592, "RETURN", 0.112)


@piece(49, "Air return", "Identify the entrance to Plant by its double row of extractors.")
def vent(t):
    box(0, 0, 0.596, 2.63, 0.34, 1.182, "steel", 0.064)
    for d in D:
        x = 0.624 * d
        box(x, -0.18, 0.596, 1.186, 0.08, 1.036, "navy", 0.045)
        hoop(x, -0.243, 0.596, 0.457, 0.023, "chrome", True)
        for j in range(7):
            a = TAU * j / 7
            box(
                x + 0.254 * cos(a),
                -0.242,
                0.596 + 0.254 * sin(a),
                0.402,
                0.046,
                0.149,
                "teal",
                0.041,
                Matrix.Rotation(-a + 0.31, 3, "Y"),
            )
        rod((x, -0.19, 0.596), (x, -0.289, 0.596), 0.118, "steel")
        for j in range(15):
            box(
                x,
                -0.31,
                0.12 + 0.068 * j,
                1.16,
                0.076,
                0.021,
                "chalk",
                0.009,
                Matrix.Rotation(-0.42, 3, "X"),
            )
        for s in D:
            box(x + 0.533 * s, -0.337, 0.596, 0.031, 0.036, 1.023, "chrome")


@piece(
    50,
    "Twin fluorescent",
    "Follow the suspended light banks to trace the main lane.",
    angle=31,
    elevation=15,
)
def light(t):
    tubes(0, 0, 0.25)
    for d in D:
        x = 0.733 * d
        post(x, 0, 0.293, 0.653, 0.012, "steel")
        post(x, 0, 0.921, 0.061, 0.079, "chrome")
    for j in range(13):
        box(-0.48 + j * 0.08, -0.215, 0.25, 0.042, 0.012, 0.042, "navy")
    tube(
        [(-0.55, 0, 0.31), (-0.55, 0, 0.548), (-0.34, 0, 0.774), (0.16, 0, 0.769), (0.353, 0, 0.31)],
        0.019,
        "rubber",
    )


@piece(51, "Ticket kiosk", "Find the entry gate beneath the striped canopy.", angle=28, elevation=16)
def kiosk(t):
    plinth(1.83, 1.42, 1, m="pool")
    box(0, 0, 1.04, 2, 1.61, 0.085, "teal", 0.042)
    for d in D:
        for s in D:
            post(0.821 * d, 0.616 * s, 1.05, 1.25, 0.046, "chrome")
        box(d * 0.82, 0, 1.647, 0.033, 1.22, 1.128, "glass")
    box(0, 0.618, 1.632, 1.641, 0.049, 1.119, "mint")
    box(0, 0, 2.28, 2.11, 1.74, 0.121, "navy")
    for i in range(13):
        x = (i - 6) * 0.159
        m = "pink" if i % 2 else "snow"
        box(x, 0, 2.38, 0.157, 1.73, 0.134, m)
        box(x, -0.866, 2.21, 0.157, 0.083, 0.273, m, 0.048)
    badge(0, -0.751, 0.614, "TICKETS", 0.291)
    box(0.46, -0.38, 1.231, 0.406, 0.421, 0.31, "iris", 0.044)
    box(0.46, -0.593, 1.281, 0.346, 0.022, 0.109, "navy")
    label(0.46, -0.61, 1.28, "00.00", 0.082, "green")
    post(-0.43, -0.42, 1.082, 0.04, 0.113, "coal")
    ball(-0.43, -0.42, 1.131, 0.093, 0.093, 0.076, "gold")
    post(-0.43, -0.42, 1.18, 0.052, 0.021, "chrome")
    for i in range(4):
        box(0.04, -0.483, 1.09 + 0.012 * i, 0.235, 0.131, 0.011, "pink", rot=i * 0.16)


@piece(
    52,
    "Door to daylight",
    "Walk between the push plates into the white light to leave the hall.",
    angle=19,
    elevation=13,
)
def exit_door(t, daylight=True):
    for d in D:
        box(d * 1.17, 0, 1.515, 0.68, 0.48, 3.03, "tile")
        box(d * 1.17, -0.251, 1.09, 0.675, 0.031, 0.14, "pink")
        box(d * 0.821, -0.187, 1.228, 0.128, 0.216, 2.456, "teal")
        box(d * 0.699, -0.18, 1.092, 0.089, 0.145, 0.52, "steel")
        rod((d * 0.694, -0.259, 0.888), (d * 0.694, -0.259, 1.286), 0.022, "chrome")
    box(0, 0, 2.726, 1.748, 0.481, 0.61, "tile")
    box(0, -0.19, 2.436, 1.708, 0.235, 0.143, "teal")
    if daylight:
        box(0, 0.113, 1.198, 1.661, 0.025, 2.387, "lamp")
    badge(0, -0.259, 2.759, "WAY OUT", 0.206)
    box(0, -0.269, 0.031, 1.637, 0.96, 0.062, "steel")
    for j in range(7):
        box(0, -0.649 + 0.064 * j, 0.067, 1.474, 0.027, 0.011, "rubber")
