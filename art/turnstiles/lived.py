"""After closing. Metric fittings in local wall space. -Y faces the room."""

from math import cos, pi, sin

from lido_kit import (
    batches,
    box,
    collider,
    label,
    length,
    letters,
    material,
    moving,
    names,
    pipe,
    pivot,
    pivots,
    rod,
    room,
    strip,
)

TAU = 2 * pi
material("Ochre", "e4b446", maps="enamel")
names.append("Ochre")


def place(fn, x, y, z, a=0):
    # Work directly in the static batches, including nested assemblies.
    starts = {k: len(b[0]) for k, b in batches.items()}
    first = len(letters)
    start_joints = len(pivots)
    fn()

    def move(u, v, w):
        return x + cos(a) * u - sin(a) * v, y + cos(a) * v + sin(a) * u, z + w

    for key, (verts, _, _) in batches.items():
        for i in range(starts.get(key, 0), len(verts)):
            verts[i] = move(*verts[i])
    for joint in pivots[start_joints:]:
        joint[1:4] = move(*joint[1:4])
        u, v = joint[4:6]
        joint[4:6] = cos(a) * u - sin(a) * v, sin(a) * u + cos(a) * v
    for obj in letters[first:]:
        obj.location = move(*obj.location)
        obj.rotation_euler.z += a


def rivet(x, y, z):
    rod((x, y + 0.003, z), (x, y - 0.004, z), 0.009, "Steel", 8)
    box(x, y - 0.004, z, 0.011, 0.002, 0.002, "Coal", 0)


def plate(w, h, z, mat, depth=0.036):
    box(0, -depth / 2, z, w, depth, h, mat, min(0.009, depth * 0.23), seg=2)
    for d in [-1, 1]:
        for e in [-1, 1]:
            rivet(d * (w / 2 - 0.028), -depth, z + e * (h / 2 - 0.028))


def telephone():
    plate(0.40, 0.6, 1, "Ring", 0.088)
    box(0, -0.09, 1.216, 0.35, 0.01, 0.076, "Milk", 0.003)
    label(0, -0.097, 1.215, "EMERGENCY", 0.043)
    box(0.067, -0.09, 0.994, 0.147, 0.024, 0.241, "Steel", 0.006)
    for i in range(12):
        box(0.028 + 0.039 * (i % 3), -0.108, 1.05 - 0.039 * (i // 3), 0.03, 0.019, 0.03, "Coal", 0.004)
    for s in [-1, 1]:
        z = 0.98 + 0.119 * s
        rod((-0.094, -0.086, z), (-0.094, -0.148, z), 0.062, "Coal", 24)
        rod((-0.094, -0.09, z), (-0.094, -0.105, z), 0.066, "Rubber", 24)
    box(-0.094, -0.155, 0.98, 0.069, 0.059, 0.274, "Rubber", 0.023, seg=4)
    # Coiled lead, hung from the receiver to the cable gland.
    lead = []
    for i in range(181):
        t = i / 180
        lead.append(
            (
                -0.1 + 0.217 * t + 0.012 * sin(42 * pi * t),
                -0.139 + 0.077 * t + 0.012 * cos(42 * pi * t),
                0.84 - 0.134 * t - 0.395 * sin(t * pi),
            )
        )
    with moving(pivot(1, *lead[0], [b - a for a, b in zip(lead[0], lead[-1])], 0.34)):
        pipe(lead, 0.005, "Coal", 6, axis=(0, 1, 0), bevel=False)
    label(0.061, -0.091, 0.782, "999", 0.066, "Milk")


def drain():
    box(0, 0, 0.002, 0.83, 0.139, 0.009, "Steel", 0.004)
    box(0, 0, 0.007, 0.754, 0.109, 0.004, "Rubber", 0.001)
    for i in range(35):
        box((i - 17) * 0.022, 0, 0.01, 0.012, 0.117, 0.008, "Steel", 0.002)
    for side in [-0.395, 0.395]:
        rod((side, 0, 0.006), (side, 0, 0.009), 0.011, "Chrome", 8)


def tie():
    pipe(
        [(0.052 * cos(i * pi / 14), 0.036 * sin(i * pi / 14), 0.006) for i in range(28)],
        0.005,
        "Iris",
        8,
        (0, 0, 1),
        True,
    )
    rod((0.05, -0.01, 0.006), (0.05, 0.008, 0.006), 0.007, "Steel")


def hoop(x, y, z, r, t, m, n=36):
    pipe(
        [(x + r * cos(i * TAU / n), y, z + r * sin(i * TAU / n)) for i in range(n)],
        t,
        m,
        8,
        (0, 1, 0),
        True,
    )


def stopped():
    for i, (r, m) in enumerate([(0.335, "Petrol"), (0.312, "Steel"), (0.295, "Milk")]):
        rod((0, -0.027 * i, 1.78), (0, -0.027 * (i + 1), 1.78), r, m, 64)

    def hand(t, r, y=-0.085):
        return sin(t) * r, y, 1.78 + cos(t) * r

    for i in range(60):
        t = i * pi / 30
        major = not i % 5
        rod(hand(t, 0.233 if major else 0.265), hand(t, 0.28), 0.009 if major else 0.003, "Coal", 6)
        if major:
            label(*hand(t, 0.194), str(i // 5 or 12), 0.06)
    for t, l, d, m in [
        (2.93, 0.144, -0.102, "Coal"),
        (5.18, 0.228, -0.116, "Petrol"),
        (0.55, 0.24, -0.13, "Ring"),
    ]:
        rod(hand(t, -0.042, d), hand(t, l, d), 0.004 if m == "Ring" else 0.012, m)
    rod((0, -0.08, 1.78), (0, -0.14, 1.78), 0.018, "Steel")


def reel():
    drum = pivot(2, 0, 0, 0.576, (1, 0, 0), 0.34)
    # Small portable take-up trolley. Both flanges have a continuous rim.
    for d in [-1, 1]:
        x = d * 0.387
        for v in [-0.24, 0.24]:
            rod((x - 0.031, v, 0.066), (x + 0.031, v, 0.066), 0.066, "Rubber", 16)
            rod((x - 0.039, v, 0.066), (x + 0.039, v, 0.066), 0.028, "Chrome")
            rod((x, v, 0.1), (x, 0, 0.576), 0.024, "Petrol")
        rod((x, -0.288, 0.124), (x, 0.288, 0.124), 0.024, "Steel")
        with moving(drum):
            pipe(
                [
                    (d * 0.34, 0.34 * cos(i * pi / 24), 0.576 + 0.34 * sin(i * pi / 24))
                    for i in range(48)
                ],
                0.017,
                "Chrome",
                10,
                closed=True,
            )
            for i in range(6):
                t = i * pi / 3 + 0.39
                rod(
                    (d * 0.34, 0, 0.576),
                    (d * 0.34, 0.34 * cos(t), 0.576 + 0.34 * sin(t)),
                    0.013,
                    "Steel",
                )
    with moving(drum):
        rod((-0.44, 0, 0.576), (0.466, 0, 0.576), 0.049, "Chrome", 18)
        rod((0.46, 0, 0.576), (0.46, -0.063, 0.414), 0.016)
        rod((0.46, -0.063, 0.414), (0.59, -0.063, 0.414), 0.026, "Rubber")
        rod((-0.32, 0, 0.576), (0.32, 0, 0.576), 0.122, "Petrol", 28)
        for i in range(65):
            a = i * 0.479
            x = -0.282 + i * 0.0088

            def point(t, x=x, a=a):
                return x + 0.018 * (t - a), 0.193 * cos(t), 0.576 + 0.193 * sin(t)

            rod(point(a), point(a + 0.427), 0.057, "Ring" if (i // 8) % 2 else "Bone", 12)


def first_aid():
    plate(0.55, 0.53, 1.53, "Steel", 0.138)
    box(0, -0.151, 1.53, 0.54, 0.04, 0.52, "Milk", 0.012, seg=3)
    box(0, -0.176, 1.55, 0.225, 0.012, 0.069, "Petrol", 0.002)
    box(0, -0.176, 1.55, 0.069, 0.013, 0.222, "Petrol", 0.002)
    label(0, -0.174, 1.357, "FIRST AID", 0.052, "Petrol")
    for z in (1.38, 1.68):
        rod((-0.27, -0.133, z - 0.043), (-0.27, -0.133, z + 0.043), 0.012)
    box(0.224, -0.175, 1.53, 0.035, 0.022, 0.119, "Steel", 0.004)
    rivet(0.224, -0.19, 1.53)


def no_dive():
    plate(0.59, 0.72, 1.69, "Milk")
    hoop(0, -0.043, 1.743, 0.228, 0.024, "Ring", 48)
    rod((0.07, -0.041, 1.72), (0.07, -0.053, 1.72), 0.039, "Coal", 18)
    for a, b in [
        ((-0.16, 0.075), (-0.032, 0.102)),
        ((-0.032, 0.102), (0.018, 0.02)),
        ((-0.01, 0.022), (0.157, -0.042)),
    ]:
        rod((a[0], -0.05, 1.735 + a[1]), (b[0], -0.05, 1.735 + b[1]), 0.023, "Coal")
    for i in [-1, 1]:
        pipe(
            [(x * 0.012, -0.048, 1.624 + 0.023 * i + 0.011 * sin(x * 0.64)) for x in range(-13, 14)],
            0.007,
            "Petrol",
            6,
            (0, 1, 0),
        )
    rod((-0.159, -0.075, 1.904), (0.159, -0.075, 1.583), 0.02, "Ring")
    label(0, -0.041, 1.436, "NO DIVING", 0.071)


def rescue():
    for h in [0.74, 1.74]:
        box(0, -0.055, h, 0.084, 0.11, 0.12, "Steel", 0.006)
        rod((0, -0.103, h - 0.033), (0, -0.103, h + 0.033), 0.043, "Coal")
    with moving(pivot(3, 0, -0.105, 1.74, (0, 1, 0), 0.92)):
        rod((0, -0.105, 0.14), (0, -0.105, 2.24), 0.026, "Chrome")
        rod((0, -0.105, 0.14), (0, -0.105, 0.55), 0.034, "Ring")
        pipe(
            [
                (0.203 - 0.203 * cos(i * pi / 24), -0.105, 2.24 + 0.33 * sin(i * pi / 24))
                for i in range(31)
            ],
            0.023,
            "Ring",
            12,
            (0, 1, 0),
        )


def sandal():
    strip(
        [
            [
                (0.048 * cos(t) * (1 + 0.16 * sin(t)), 0.134 * sin(t), z)
                for t in [i * pi / 16 for i in range(32)]
            ]
            for z in [0, 0.019]
        ],
        "Iris",
        0.004,
        segments=2,
    )
    for d in [-1, 1]:
        pipe(
            [
                (0, 0.078, 0.016),
                (0, 0.07, 0.052),
                (0.026 * d, 0.04, 0.065),
                (0.042 * d, -0.012, 0.049),
                (0.044 * d, -0.047, 0.016),
            ],
            0.008,
            "Milk",
        )


def towel():
    for x in [-0.424, 0.424]:
        rod((x, 0, 1.253), (x, -0.16, 1.253), 0.019)
        rod((x, 0, 1.253), (x, -0.03, 1.253), 0.051, "Steel")
    rod((-0.44, -0.16, 1.253), (0.44, -0.16, 1.253), 0.022)
    path = [
        (-0.124, 0.599),
        (-0.127, 1.078),
        (-0.127, 1.252),
        (-0.133, 1.272),
        (-0.153, 1.285),
        (-0.17, 1.285),
        (-0.19, 1.271),
        (-0.194, 1.25),
        (-0.201, 0.94),
        (-0.216, 0.58),
        (-0.216, 0.545),
        (-0.219, 0.521),
        (-0.214, 0.505),
        (-0.217, 0.444),
    ]

    def row(y, z):
        return [
            (
                -0.265 + i * 0.013,
                y + min(1, abs(1.262 - z) * 5) * (0.019 * sin(i * 0.6) + 0.007 * cos(i * 1.5)) + dy,
                z + 0.005 * sin(i * 0.531) + 0.0015 * i * max(0, 1.23 - z),
            )
            for dy, ids in [(0, range(33)), (0.007, range(32, -1, -1))]
            for i in ids
        ]

    for i in range(len(path) - 1):
        strip([row(*path[j]) for j in (i, i + 1)], "Milk" if i in (9, 11) else "Iris")


def dosing():
    for i, x in enumerate([-0.343, -0.159, 0.125, 0.281]):
        y = -0.126
        mat = ["Petrol", "Steel", "Chrome", "Milk"][i]
        rod((x, y, 0.17), (x, y, 2.73), 0.04, mat, 16)
        for h in [0.17, 2.73]:
            rod((x, 0.01, h), (x, y, h), 0.049, mat)
            rod((x, 0.006, h), (x, -0.034, h), 0.083, "Steel", 16)
        for z in [0.57, 2.19]:
            box(x, -0.071, z, 0.13, 0.141, 0.06, "Steel", 0.006)
            rod((x, y, z - 0.027), (x, y, z + 0.027), 0.059, "Steel")
            rivet(x, -0.184, z)
        z = 1.28 + 0.33 * (i % 2) + 0.085 * i
        rod((x, y, z - 0.103), (x, y, z + 0.103), 0.069, "Petrol", 8)
        rod((x, y, z), (x, -0.268, z), 0.028, "Steel")
        for a in range(3):
            t = a * TAU / 3
            rod((x, -0.26, z), (x + 0.093 * cos(t), -0.26, z + 0.093 * sin(t)), 0.009, "Steel")
        hoop(x, -0.26, z, 0.098, 0.012, "Ring" if i < 2 else "Ochre")
        rod((x, y, z - 0.201), (x, y, z - 0.154), 0.045, "Ochre")
    box(0, -0.19, 2.36, 0.72, 0.043, 0.136, "Coal")
    label(0, -0.215, 2.36, "Cl     /     DOSING", 0.065, "Milk")


def caution():
    for d in [-1, 1]:
        strip(
            [
                [
                    (x, y, z)
                    for x, y in [
                        (-w, d * v - 0.014),
                        (w, d * v - 0.014),
                        (w, d * v + 0.014),
                        (-w, d * v + 0.014),
                    ]
                ]
                for z, w, v in [(0.05, 0.18, 0.177), (0.57, 0.13, 0.026)]
            ],
            "Ochre",
            0.007,
            segments=2,
        )
        for x in [-0.145, 0.145]:
            box(x, d * 0.18, 0.03, 0.061, 0.051, 0.06, "Ochre", 0.005)
        for x in [-0.104, 0.104]:
            rod((x, d * 0.022, 0.565), (x, 0, 0.657), 0.022, "Ochre")
    rod((-0.123, 0, 0.653), (0.123, 0, 0.653), 0.022, "Ochre")

    def panel():
        for p, q in [
            ((-0.116, -0.1), (0.116, -0.1)),
            ((-0.116, -0.1), (0, 0.112)),
            ((0.116, -0.1), (0, 0.112)),
        ]:
            rod((p[0], 0, p[1]), (q[0], 0, q[1]), 0.009, "Coal")
        label(0, -0.009, -0.019, "!", 0.139)
        label(0, -0.009, -0.16, "WET FLOOR", 0.046)

    # Follow the slope of the moulded sign.
    start = {k: len(b[0]) for k, b in batches.items()}
    first = len(letters)
    place(panel, 0, -0.117, 0.332)
    for key, (vs, _, _) in batches.items():
        for j in range(start.get(key, 0), len(vs)):
            x, y, z = vs[j]
            vs[j] = (x, y + 0.29 * (z - 0.332), z)
    for obj in letters[first:]:
        obj.location.y += 0.29 * (obj.location.z - 0.332)
        obj.rotation_euler.x -= 0.282


def fire_exit():
    plate(0.86, 0.295, 2.146, "Petrol", 0.05)
    label(-0.123, -0.056, 2.15, "FIRE EXIT", 0.108, "Milk")
    for end in [(0.145, 0), (0.247, 0.071), (0.247, -0.071)]:
        rod((0.33, -0.065, 2.146), (end[0], -0.065, 2.146 + end[1]), 0.013, "Milk")


def depth():
    plate(0.736, 0.28, 1.518, "Bone")
    label(0, -0.041, 1.518, "1.20 m", 0.177, "Petrol")


def key_board():
    plate(0.82, 0.556, 1.58, "Petrol")
    for row in range(2):
        for i in range(5):
            x = (i - 2) * 0.153
            z = 1.67 - 0.235 * row
            box(x, -0.046, z + 0.103, 0.105, 0.022, 0.059, "Bone", 0.002)
            label(x, -0.061, z + 0.103, f"{row * 5 + i + 1:02}", 0.043)
            pipe([(x, -0.038, z), (x, -0.101, z), (x, -0.108, z + 0.03)], 0.007)
            if i == (3 if room == 13 else 1) and row == 0:
                hoop(x, -0.087, z - 0.036, 0.035, 0.004, "Chrome", 20)
                rod((x, -0.086, z - 0.065), (x + 0.023, -0.089, z - 0.148), 0.007, "Steel")
                box(x + 0.034, -0.089, z - 0.137, 0.021, 0.01, 0.021, "Steel", 0.003)
                rod((x - 0.015, -0.103, z - 0.075), (x - 0.015, -0.089, z - 0.075), 0.033, "Ochre", 16)
                label(x - 0.015, -0.105, z - 0.075, f"{i + 1:02}", 0.028)


def loose_panel():
    # A service panel hanging off its last two clips, held by a safety lead.
    box(0, 0, -0.009, 0.632, 0.63, 0.022, "Coal", 0.004)
    with moving(pivot(4, 0, 0.29, -0.019, (1, 0, 0), 0.58)):
        strip(
            [
                [(-0.297, y, z), (0.297, y, z), (0.297, y, z - 0.017), (-0.297, y, z - 0.017)]
                for y, z in [(-0.29, -0.111), (0.29, -0.019)]
            ],
            "Bone",
            0.004,
        )
        for d in [-1, 1]:
            rod((d * 0.227, -0.255, 0), (d * 0.227, -0.255, -0.105), 0.005, "Steel")


def slack():
    # Short unsupported section of conduit between two wall junction boxes.
    for x in [-1.26, 1.26]:
        box(x, -0.046, 0, 0.17, 0.093, 0.208, "Steel")
        box(x, -0.095, 0, 0.149, 0.018, 0.188, "Bone", 0.005)
        for z in [-0.067, 0.067]:
            rivet(x, -0.105, z)
    for i in range(2):
        with moving(pivot(5, 0, -0.064, 0.054 * i, (1, 0, 0), 0.23 + i * 0.135)):
            pipe(
                [
                    (1.189 * t, -0.064, -(0.23 + i * 0.135) * (1 - t * t) + 0.054 * i)
                    for t in [j / 14 for j in range(-14, 15)]
                ],
                0.012,
                "Rubber",
                8,
                (0, 1, 0),
            )


def lifebuoy():
    box(0, -0.079, 1.73, 0.103, 0.16, 0.21, "Steel")
    for i in range(4):
        t = i * pi / 2 + 0.13
        for a, b, m in [(0, 1.22, "Ring"), (1.22, pi / 2, "Bone")]:
            pipe(
                [
                    (
                        0.298 * cos(t + a + (b - a) * j / 10),
                        -0.18,
                        1.43 + 0.298 * sin(t + a + (b - a) * j / 10),
                    )
                    for j in range(11)
                ],
                0.079,
                m,
                12,
                (0, 1, 0),
                bevel=False,
            )
        points = []
        for j in range(13):
            u = j / 12
            angle = t - 0.175 + u * pi / 2
            radius = 0.375 + 0.079 * sin(pi * u)
            points.append(
                (radius * cos(angle), -0.18, 1.43 + radius * sin(angle) - 0.044 * sin(pi * u))
            )
        pipe(points, 0.009, "Bone", 6, (0, 1, 0), bevel=False)


def populate():
    side = 1 if room % 2 else -1
    h = {8: 12.1, 12: 11.35}.get(room, 0.5)
    width = {8: 2.315, 13: 3.1}.get(room, 2)
    angle = -side * pi / 2

    def mount(fn, s, gap=0, yaw=0):
        place(fn, side * (width - gap), s, h, angle + yaw)

    if room in (1, 3, 4, 8, 9, 10, 12):
        # Emergency pull with a weighted triangular grip.
        x = side * (width - 0.364)
        s = {1: -0.83, 10: -1.23}.get(room, -0.41)
        roof = h + {1: 3.195, 8: 3.145}.get(room, 3.11 if room >= 9 else 3)
        rod((x, s, roof), (x, s, roof - 0.078), 0.064, "Milk", 20)
        with moving(pivot(6, x, s, roof - 0.078, (1, 0, 0), 1.48)):
            bottom = roof - 1.54
            rod((x, s, roof - 0.078), (x, s, bottom), 0.009, "Ring", 8)
            pipe(
                [(x, s, bottom), (x, s - 0.086, bottom - 0.14), (x, s + 0.086, bottom - 0.14)],
                0.016,
                "Ring",
                10,
                closed=True,
            )
            rod((x, s - 0.063, bottom - 0.14), (x, s + 0.063, bottom - 0.14), 0.021, "Bone")

    if room == 1:
        mount(telephone, -1.09)
        place(loose_panel, 1.32, 7.33, 3.87)
        place(tie, -0.78, -1.9, 1.002, 0.58)
    elif room == 2:
        mount(stopped, -1.27)
        place(lifebuoy, 8.155, 107 * 2 / 18, 0.15, -pi / 2)
        place(first_aid, -8.155, 107 * 13 / 18, 0.32, pi / 2)
        mount(reel, -0.91, 0.42, 0.067)
        collider(-1.58, -0.85, h + 0.92, 0.78, 1.09, "barrier")
    elif room == 3:
        mount(towel, -0.94)
        place(lifebuoy, -8.155, 17, 0.2, pi / 2)
        mount(sandal, -0.63, 0.39, 0.64)
    elif room == 4:
        mount(no_dive, -1.32)
        mount(rescue, -0.89)
        place(caution, 8.11, 17, 9.5, -1.86)
        place(fire_exit, -8.82, 26.65, 6.5, pi / 2)
    elif room == 5:
        mount(dosing, -0.953)
        place(first_aid, -7.86, 39 * 1.5 / 7, 0.329, pi / 2)
        place(slack, 8.73, 19.1, 3.54, -pi / 2)
    elif room == 6:
        mount(caution, -0.84, 0.52, -0.85)
        mount(fire_exit, -1.39)
        collider(-1.48, -0.84, h + 0.66, 0.47, 0.47, "barrier")
        place(dosing, -8.645, 12.6, 0, pi / 2)
    elif room == 7:
        mount(first_aid, -0.771)
        place(sandal, 4.026, 17.43, 0.898, 0.6)
        mount(tie, -0.97, 0.315, 0.13)
        place(slack, -8.73, 21.16, 3.27, pi / 2)
    elif room == 8:
        mount(rescue, -1.354)
        mount(depth, -0.563)
        place(first_aid, 2.315, -0.55, 0.5, -pi / 2)
    elif room == 9:
        mount(key_board, -1.124)
        place(first_aid, -6.615, 6, 0.13, pi / 2)
        mount(tie, -0.926, 0.452, 0.4)
    elif room == 10:
        mount(rescue, -1.904)
        mount(telephone, -0.638)
        place(caution, 7.54, 17.8, 1.168, -1.68)
    elif room == 11:
        mount(stopped, -0.75)
        place(lifebuoy, 4.25, 10.88, 0.36, -pi / 2)
        place(slack, -4.25, 32.4, 2.34, pi / 2)
        mount(towel, -1.81)
    elif room == 12:
        mount(no_dive, -0.932)
        place(caution, -9.03, 8.47, 11.845, 1.45)
        place(fire_exit, 10, 23, 7.85, -pi / 2)
        mount(sandal, -1.13, 0.23, 0.8)
    else:
        mount(fire_exit, -0.78)
        mount(key_board, 0.192)
        place(sandal, -1.954, 4.39, 0.5, -0.2)
    if room in (3, 5, 8, 10, 13):
        ceiling = {8: 3.145, 10: 3.11, 13: 3.655}.get(room, 3)
        place(loose_panel, -side * 1.451, -1.51, h + ceiling)
    # A second, distant point of interest. Leave the actual door clear.
    if room in (2, 6, 9, 12):
        place(fire_exit, side * 2, length + 0.726, 0.5, angle)
    if room in (3, 5, 7, 10, 11):
        place(
            {3: first_aid, 5: telephone, 7: key_board, 10: depth, 11: rescue}[room],
            -side * 2,
            length + 1.556,
            0.5,
            -angle,
        )
    if room in (1, 2, 4, 6, 7, 9, 10, 11):
        place(drain, side * 0.79, 1.12 + 0.28 * (room % 4), h)
