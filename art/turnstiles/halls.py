"""The three halls beyond the gates. All distances match the controller's route."""

from math import cos, pi, sin

import bpy
from pontoons import hull, deck_top, trestle
from lido_kit import (
    area,
    box,
    collider,
    deck,
    label,
    length,
    marker,
    pipe,
    pool_end,
    rod,
    room,
    shell,
    strip,
    moving,
    tube,
    wall,
)

TAU = 2 * pi
poses = []


def floating(kind, x, y, z, w, l):
    obj = collider(x, y, z, w, l, kind)
    if kind == "rope":
        for j in range(8):
            poses.append(("Rope", (x, y - 3.5 + j, z - 0.18)))
    else:
        obj["sinkDelay"] = 1.5 if kind == "noodle" else 3
        obj["resurfaceDelay"] = 4
        poses.append((kind.title(), (x, y, z - {"ring": 0.62, "noodle": 0.12, "raft": 0.36}[kind])))


def preview_floats():
    copies = []
    for key, loc in poses:
        instance = bpy.data.objects[key].copy()
        instance.location = loc
        instance.hide_render = False
        bpy.context.scene.collection.objects.link(instance)
        copies.append(instance)
    return copies


def annulus(x, y, z, r, tube, mat, segments=36):
    pipe(
        [(x + r * cos(TAU * j / segments), y + r * sin(TAU * j / segments), z) for j in range(segments)],
        tube,
        mat,
        8,
        (0, 0, 1),
        True,
    )


def lathe(x, y, profile, mat, n=24, batch="Detail"):
    strip(
        [[(x + r * cos(TAU * i / n), y + r * sin(TAU * i / n), z) for i in range(n)] for r, z in profile],
        mat,
        batch=batch,
    )


def portal(y, h, sign):
    for d in (-1, 1):
        wall(5.5 * d, y, h / 2, 7, 0.3, h)
        wall(2.12 * d, y + 3 * sign, 2.1, 0.24, 6, 3.4)
        box(1.995 * d, y + 3 * sign, 1.2, 0.025, 6, 0.18, "Iris")
    wall(0, y, (h + 3.5) / 2, 4, 0.3, h - 3.5)
    shell(0, y, 4, 0.32, 0.38)
    wall(0, y + 3 * sign, 3.61, 4, 6, 0.22, "Terrazzo")
    wall(0, y + 6 * sign, 2.1, 4, 0.2, 3.5, "Exit")
    box(0, y + 3 * sign, 3.47, 1.8, 4, 0.08, "Exit")
    area((0, y + 3 * sign, 3.35), 105, 1.8, 4)
    area((0, y + 5.8 * sign, 2.1), 80, 3.9, 3.4, (1, .91, .76), (0, -sign, 0))


def basin(h, bays, accent):
    marker("room", 0, 0, 0, length=length)
    marker("wake_path_01", 0, 16, -14)
    marker("sfx_drip_03", 4, 7, 3)
    L = pool_end
    pitch = L / bays
    portal(0, h, -1)
    deck(0, -1, 4, 10)
    if room != 4:
        portal(L, h, 1)
        deck(0, L + 1, 4, 10)
        title = "06    FOUNTAINS" if room == 2 else "09    SLIDE TOWER"
        box(0, L - 0.24, 3.78, 4.4, 0.18, 0.6, "Petrol")
        label(0, L - 0.34, 3.78, title, 0.39, "Milk")
    else:
        # The descending tube continues through the far wall.
        for d in [-1, 1]:
            wall(5.5 * d, L, h / 2, 7, 0.4, h)
        wall(0, L, (h + 6) / 2, 4, 0.4, h - 6)
        # Fit a square-to-round bulkhead to the sloping flume. Its
        # centre follows the tube through the thickness of the wall.
        for i in range(40):
            a, b = TAU * i / 40, TAU * (i + 1) / 40

            def corner(t):
                return 2 / max(abs(sin(t)), abs(cos(t)))

            for inner, outer, depth, mat in [
                (1.59, 1.72, 0.28, "Petrol"),
                (1.72, 1.79, 0.24, "Steel"),
                (1.79, None, 0.195, "Porcelain"),
            ]:
                strip(
                    [
                        [
                            (r * sin(t), s, 14.05 - 0.45 * (s - 20) - r * cos(t))
                            for r, t in [
                                (inner, a),
                                (outer or corner(a), a),
                                (outer or corner(b), b),
                                (inner, b),
                            ]
                        ]
                        for s in [L - depth, L + depth]
                    ],
                    mat,
                )
        wall(0, L, 0.90, 4, 0.4, 1.8)
        wall(0, L, 5.8, 4, 0.4, 0.4)
    wall(0, L / 2, h + 0.12, 18, L, 0.24, "Terrazzo")
    for d in (-1, 1):
        if room == 2 and d == 1:
            from landmarks import passage, scoreboard
            wall(9, 3*pitch, h/2, .36, 6*pitch, h)
            wall(9, 13.5*pitch, h/2, .36, 9*pitch, h)
            passage(9,6*pitch,9*pitch,h,.36,"S / 04")
            scoreboard()
        else:
            wall(9 * d, L / 2, h / 2, 0.36, L, h)
        for z, mat in [(0.16, "Petrol"), (1.13, accent), (h - 0.57, "Iris")]:
            if room==2 and d==1 and z==1.13:
                for mid,span in [(3,6),(13.5,9)]:
                    box(8.8,mid*pitch,z,.1,span*pitch,.16,mat)
                continue
            box(d * 8.8, L / 2, z, 0.1, L, 0.16, mat)
        # A waterline gutter with rolled lips and slotted returns.
        for z in [0.38, 0.54]:
            box(8.71 * d, L / 2, z, 0.22, L, 0.08, "Milk", 0.026, seg=2)
        box(8.75 * d, L / 2, 0.46, 0.1, L, 0.12, "Coal")
        for i in range(bays):
            y = (i + 0.5) * pitch
            wall(8.52 * d, y - pitch / 2, h / 2, 0.73, 0.68, h)
            box(8.49 * d, y - pitch / 2, 1.13, 0.82, 0.76, 0.17, accent)
            if room == 2 and d == 1 and 6 <= i < 9:
                continue
            depth = ["1.2", "2", "40", "400", "4,000"][min(i, 4)]
            label(8.76 * d, y, 1.89, depth + " m", 0.48, "Petrol", -d * pi / 2)
            if room != 4:
                # Recessed translucent clerestory with mullions and sill.
                wall(8.76 * d, y, h - 1.34, 0.15, pitch - 0.85, 1.13, "Exit" if i % 3 != 1 else "Glaze")
                if i % 3 != 1:
                    area((8.54 * d, y, h - 1.34), 136, pitch - .85, 1.13, (.78, .94, 1), (-d, 0, 0))
                box(8.6 * d, y, h - 1.94, 0.4, pitch - 0.8, 0.095, "Milk")
                for j in [-1, 0, 1]:
                    box(8.64 * d, y + j * pitch * 0.22, h - 1.34, 0.1, 0.075, 1.18, "Milk")
    for i in range(bays):
        y = (i + 0.5) * pitch
        wall(0, y - pitch / 2, h - 0.17, 18, 0.32, 0.38, "Terrazzo")
        for x in [-5, 0, 5]:
            if x == (5 if i % 2 else -5) or (not x and i % 2):
                continue
            width = 2.45 if not x else 0.48
            box(x, y, h - 0.097, width + 0.2, pitch - 0.52, 0.19, "Milk")
            box(x, y, h - 0.21, width, pitch - 0.65, 0.065, "Exit" if not x else tube(x, y))
            for k in [-1, 0, 1]:
                box(x, y + k * pitch * 0.23, h - 0.25, width + 0.1, 0.044, 0.06, "Steel")
            area(
                (x, y, h - 0.37),
                (380 if room != 4 else 510) * pitch / 6,
                width,
                pitch - 0.65,
                (0.81, 0.95, 1) if i % 3 == 1 else (1, 0.95, 0.84),
            )


def lap():
    basin(4.56, 18, "Iris")

    # One repeating metre of lane divider. Rounded bobbins, cable, collars.
    def spool(profile, mat):
        strip(
            [[(r * cos(i * pi / 6), s, 1.8 * r * sin(i * pi / 6)) for i in range(12)] for s, r in profile],
            mat,
            batch="Rope",
        )

    spool([(-0.5, 0.018), (0.5, 0.018)], "Petrol")
    for j in range(6):
        y = (j + 0.5) / 6 - 0.5
        spool(
            [(y + d, r) for d, r in [(-0.078, 0.062), (-0.06, 0.096), (0.06, 0.096), (0.078, 0.062)]],
            "Ring" if j < 3 else "Milk",
        )
        spool([(y - 0.012, 0.1), (y + 0.012, 0.1)], "Pink" if j < 3 else "Iris")
    for lane in [-4, 0, 4]:
        for i in range(10):
            x = lane + (i % 2 - 0.5) * 0.72
            floating("rope", x, 8 + i * 10, 0.32, 0.15, 8)
            if i < 9:
                y = 13 + i * 10
                slot = 1 + i + 9 * (1 + lane // 4)
                obj = collider(lane, y, 0.5, 2, 2)
                hull(obj, slot, lane, y, 1.86, 1.89, 0.16, 0.52, 0.126)
                with moving(-slot):
                    deck_top(lane, y, 0.5, 2, 2, "Iris" if i % 3 else "Pink")
                    for d in [-1, 1]:
                        sx = lane - d * (x - lane)
                        box(sx, y + d * 0.941, 0.218, 0.14, 0.103, 0.137, "Steel")
                        rod((sx, y + d * 0.94, 0.17), (sx, y + d * 1.01, 0.17), 0.044, "Chrome")
                    label(lane, y - 1.002, 0.341, str(i + 1).zfill(2), 0.135, "Petrol")
    # Suspended backstroke flags. Double sided folded pennants.
    for y in [7, 37, 67, 97]:
        rod((-8.8, y, 3.28), (8.8, y, 3.28), 0.018, "Steel", 8)
        for j in range(31):
            x = (j - 15) * 0.55
            strip(
                [
                    [(x - 0.245, y + d, 3.27), (x + 0.245, y + d, 3.27), (x + 0.03, y + 0.083 + d, 2.74)]
                    for d in [-0.01, 0.01]
                ],
                ["Pink", "Milk", "Petrol", "Milk"][j % 4],
                0.003,
            )
    for y in [4, 24, 44, 64, 84, 104]:
        for d in [-1, 1]:
            for z in [2.85, 3.52]:
                box(d * 8.02, y, z, 0.14, 2.72, 0.085, "Chrome")
            box(d * 8.02, y, 3.18, 0.16, 2.68, 0.64, "Petrol")
            label(7.926 * d, y, 3.18, f"{y - 4:03}   M", 0.4, "Milk", -d * pi / 2)
    return [("lanes", (1.25, 3.52, 2.13), (-1, 13, 1.28))]


def inflatable(x, y, rx, ry, r, h, mat, batch):
    # Closed vinyl extrusion with rounded welds on the two ends.
    rings = []
    end = min(0.09, ry * 0.86)
    for sign in [-1, 1]:
        weld = [(0, 0.04), (0.16, 0.76), (0.52, 0.97), (1, 1)]
        for f, k in weld if sign < 0 else reversed(weld):
            s = sign * (ry - end * f)
            rings.append(
                [(x + k * rx * cos(i * TAU / 20), y + s, h + k * r * sin(i * TAU / 20)) for i in range(20)]
            )
    strip(rings, mat, batch=batch)


def float_kit():
    for i in range(6):
        inflatable((i - 2.5) * 0.29, 0, 0.167, 1, 0.16, 0.168, "Pink" if i % 2 else "Milk", "Raft")
    for d in [-1, 1]:
        inflatable(0.78 * d, 0, 0.12, 0.985, 0.15, 0.21, "Petrol", "Raft")
        # Grab loops on the outer bolsters.
        for y in [-0.54, 0.54]:
            strip(
                [
                    [
                        (0.75 * d + 0.014 * cos(a), y + dy, z + 0.014 * sin(a))
                        for a in (TAU * j / 8 for j in range(8))
                    ]
                    for dy, z in [(-0.117, 0.31), (-0.094, 0.398), (0.094, 0.398), (0.117, 0.31)]
                ],
                "Milk",
                batch="Raft",
            )
    inflatable(0, 0, 0.06, 0.75, 0.06, 0.06, "Pink", "Noodle")
    for d in [-1, 1]:
        for j in range(3):
            inflatable(
                0,
                d * (0.52 + 0.054 * j),
                0.061,
                0.019,
                0.061,
                0.06,
                "Milk" if j % 2 else "Petrol",
                "Noodle",
            )
    # Keep a continuous torus with alternating fabric panels and piping.
    for i in range(16):
        rings = []
        for j in range(6):
            a = (i + j / 5) * TAU / 16
            r = 0.31 - 0.009 * (j in [0, 5])
            rings.append(
                [
                    ((0.68 + r * cos(t)) * cos(a), (0.68 + r * cos(t)) * sin(a), 0.31 + r * sin(t))
                    for t in (k * TAU / 24 for k in range(24))
                ]
            )
        strip(rings, "Iris" if i % 4 else "Milk", batch="Ring")
    for r in [0.378, 0.982]:
        strip(
            [
                [
                    ((r + 0.012 * cos(t)) * cos(a), (r + 0.012 * cos(t)) * sin(a), 0.31 + 0.012 * sin(t))
                    for t in (TAU * j / 8 for j in range(8))
                ]
                for a in (TAU * k / 80 for k in range(80))
            ],
            "Pink",
            batch="Ring",
            closed=True,
        )


def fountain(x, y, h, mat):
    # Overhead feed, swaged collar and scalloped shower rose.
    rod((x, y, h + 0.54), (x, y, 6.24), 0.126, "Steel")
    for z in (h + 0.82, 6.08):
        annulus(x, y, z, 0.136, 0.038, mat)
    lathe(x, y, [(0.18, h - 0.35), (0.43, h - 0.24), (0.8, h - 0.16)], "Milk")
    for i in range(16):
        path = []
        for k in range(6):
            a = (i + k / 5) * TAU / 16
            path.append(
                [
                    (x + r * cos(a), y + r * sin(a), h + z + 0.047 * sin(8 * a) * (r / 1.55) ** 4)
                    for r, z in [
                        (0.06, 0.61),
                        (0.49, 0.57),
                        (0.98, 0.44),
                        (1.33, 0.27),
                        (1.51, 0.12),
                        (1.57, 0.02),
                        (1.55, -0.06),
                        (1.46, -0.1),
                        (0.24, -0.13),
                    ]
                ]
            )
        strip(path, mat if i % 4 else "Milk", 0.008)
    lathe(x, y, [(0.23, h + 0.58), (0.24, h + 0.63), (0.16, h + 0.69), (0.02, h + 0.73)], "Petrol")
    annulus(x, y, h - 0.115, 1.42, 0.042, "Chrome")
    for i in range(48):
        a = i * TAU / 48
        r = 1.42
        fall = []
        for k in range(9):
            t = k / 8
            d = r + 0.32 * t + 0.054 * cos(i * 3) * t
            jet = 0.011 + 0.013 * (1 - t) + 0.013 * (i % 3 == 0)
            fall.append(
                [
                    (
                        x + d * cos(a) + jet * cos(b),
                        y + d * sin(a) + jet * sin(b),
                        (h - 0.12) * (1 - t**1.5),
                    )
                    for b in (j * TAU / 5 for j in range(5))
                ]
            )
        strip(fall, "Spray", batch="Spray")


def fountains():
    basin(6.24, 9, "Pink")
    float_kit()
    for i in range(4):
        y, top = 5.8 + i * 3.6, 1.12 + i * 0.62
        obj = collider(0, y, top, 2, 3.3)
        hull(obj, i + 1, 0, y, 2.51, 3.25, 0.19 + i * 0.023, 0.55, 0.28)
        with moving(-i - 1):
            trestle(0, y, 0.866, 1.415, 0.387, top - 0.23, 0.11)
            deck_top(0, y, top, 2, 3.3, "Iris")
    for x, y, key in [
        (0, 22.5, "raft"),
        (0.45, 26.68, "ring"),
        (0.5, 31.1, "noodle"),
        (-0.2, 35.45, "noodle"),
        (-0.65, 39.36, "ring"),
        (0, 43.85, "raft"),
    ]:
        w, l, h = {"raft": (1.8, 2, 0.33), "ring": (1.98, 1.98, 0.55), "noodle": (0.12, 1.5, 0.105)}[key]
        floating(key, x, y, h, w, l)
    for d in [-1, 1]:
        for i, s in enumerate([12, 26, 41]):
            fountain(
                d * 4.35, s, 2.6 + 0.75 * ((i + d) % 3), ["Pink", "Iris", "Mint"][i if d == 1 else 2 - i]
            )
        for y in [6, 19.6, 33.3, 46]:
            # Inverted spray gates hung from the canopy.
            for side in [-1, 1]:
                box(d * 5.6 + side * 1.29, y + 0.48, 6.16, 0.34, 1.45, 0.17, "Steel")
            for j, mat in enumerate(["Pink", "Milk", "Mint"]):
                path = [
                    (d * 5.6 + 1.29 * cos(a), y + 0.48 * j, 5.75 - 1.29 * sin(a))
                    for a in (k * pi / 24 for k in range(25))
                ]
                pipe(
                    [(d * 5.6 + 1.29, y + 0.48 * j, 6.1), *path, (d * 5.6 - 1.29, y + 0.48 * j, 6.1)],
                    0.105,
                    mat,
                    12,
                    (0, 1, 0),
                )
        for i in range(9):
            label(d * 8.77, (i + 0.5) * 51 / 9, 3.02, "SHALLOW END", 0.34, "Petrol", -d * pi / 2)
    return [("canopies", (0.43, 17.39, 4.63), (-1.2, 26, 1.35))]


def chair(i, x):
    y = 3 + i * 4
    z = 0.5 + 3 * i
    top = z + 3
    last = i == 3
    obj = collider(x, y, top, 0.8, 0.8, "ladder" if last else "seat")
    obj["base"] = z
    obj["dock"] = 1
    deck_col = collider(x, y + 1.6, top, 2.5, 2.4)
    deck_col["dock"] = 1
    # A single ballasted catamaran carries all four flights. The first
    # landing projects over the apron, with the runners clear either side.
    if i == 0:
        hull(deck_col, 1, 0, 10.55, 6.18, 15.1, 0.43, 0.984, 0.38)
    mid, half = (4.97, 0.64) if i == 0 else (y + 1.6, 1.01)
    trestle(x, mid, 1.09, half, 0.48, top - 0.44, 0.157)
    for d in (-1, 1):
        box(0, mid + d * half, 0.474, 5.96, 0.187, 0.171, "Steel")
    for side in (-1, 1):
        box(side * 2.67, y + 1.51, 0.424, 0.21, 3.96, 0.115, "Petrol")
    wall(x, y + 1.6, top - 0.22, 2.5, 2.4, 0.44)
    box(x, y + 1.6, top - 0.21, 2.54, 2.43, 0.095, "Iris")
    box(x, y, top - 0.092, 0.82, 0.83, 0.176, "Glaze" if last else "Ring", 0.064, seg=4)
    for j in range(10):
        h = z + 0.19 + j * 0.299
        s = y - 0.54 + 0.023 * j
        box(x, s, h, 0.8, 0.155, 0.075, "Steel", 0.02, seg=2)
        for k in [-1, 0, 1]:
            box(x, s + 0.037 * k, h + 0.041, 0.68, 0.018, 0.01, "Rubber", 0.004)
    for d in [-1, 1]:
        a = x + d * 0.401
        # Bent rails and rounded arm rests. The centre opens onto the next deck.
        pipe(
            [
                (a, y - 0.56, z),
                (a, y - 0.32, top),
                (a, y - 0.32, top + 0.39),
                (a, y - 0.29, top + 0.49),
                (a, y - 0.2, top + 0.52),
                (a, y + 0.27, top + 0.52),
                (a, y + 0.35, top + 0.49),
                (a, y + 0.4, top + 0.41),
                (a, y + 0.4, z - 0.04),
            ],
            0.044,
        )
        rod((a, y - 0.17, top + 0.52), (a, y + 0.23, top + 0.52), 0.058, "Petrol" if last else "Ring")
        rod((a, y + 0.4, z + 0.22), (a, y - 0.36, top - 0.41), 0.028, "Steel")
        rod((a, y + 0.4, z - 0.02), (a, y + 0.4, z + 0.18), 0.078, "Chrome")
        if not last:
            for k in range(3):
                box(a, y + 0.29, top + 0.63 + 0.135 * k, 0.095, 0.28, 0.124, "Ring", 0.034, seg=2)
        for s in [y + 0.83, y + 2.44]:
            rod((x + d * 1.14, s, top - 0.12), (x + d * 1.14, s, top + 0.84), 0.064, "Steel")
            annulus(x + d * 1.14, s, top + 0.04, 0.09, 0.03, "Chrome", 16)
        for h in [0.46, 0.84]:
            rod(
                (x + d * 1.14, y + 0.83, top + h),
                (x + d * 1.14, y + 2.44, top + h),
                0.045,
                "Ring" if h > 0.5 else "Steel",
            )
        box(x + 0.827 * d, y + 0.377, top - 0.257, 0.65, 0.066, 0.52, "Petrol")
        label(x + 0.827 * d, y + 0.339, top - 0.257, f"0{i + 1}", 0.359, "Milk")
    if not last:
        # Strapped rescue buoy hanging off the outside of each chair.
        cx = x + (-1 if i % 2 else 1) * 1.59
        cy = y + 0.77
        cz = top + 0.22
        for j in range(8):
            arc = [(j + t / 8) * pi / 4 for t in range(9)]
            pipe(
                [(cx + 0.382 * sin(a), cy, cz + 0.382 * cos(a)) for a in arc],
                0.116,
                "Ring" if j % 2 else "Milk",
                12,
                (0, 1, 0),
            )
        pipe(
            [(cx + 0.53 * sin(a), cy, cz + 0.53 * cos(a)) for a in (t * pi / 32 for t in range(64))],
            0.014,
            "Milk",
            8,
            (0, 1, 0),
            True,
        )
        rod((cx, cy, top + 0.84), (x + (cx - x) * 0.71, cy, top + 0.84), 0.048, "Steel")
        box(cx, cy, top + 0.731, 0.115, 0.03, 0.187, "Petrol")
    for k in range(4):
        box(x, y - 0.29 + 0.18 * k, top, 0.704, 0.156, 0.028, "Milk" if last else "Ring")


def flume():
    for d in [-1, 1]:
        collider(d * 0.58, 19, 12.5, 0.24, 2, "rim")
        box(d * 0.58, 18.94, 12.45, 0.24, 2.28, 0.1, "Pink")

    def point(s, a, r):
        return (r * sin(a), s, 14.05 - 0.45 * max(0, s - 20) - r * cos(a))

    def panel(start, end, a, b, r, mat, n):
        arc = [a + (b - a) * i / n for i in range(n + 1)]
        strip(
            [
                [point(s, t, r) for t in arc] + [point(s, t, r + 0.071) for t in reversed(arc)]
                for s in [start, end]
            ],
            mat,
            batch="Flume",
        )

    # Fibreglass halves. The wide observation section looks into the deep.
    # Beyond the moving launch the flume is part of the building. Saddle
    # brackets bridge the two side galleries, clear of the observation tube.
    for s in range(20, 43, 6):
        z = point(s, 0, 1.62)[2]
        box(0, s, z - 0.106, 17.7, 0.18, 0.224, "Steel")
        for d in (-1, 1):
            box(d * 8.73, s, z - 0.15, 0.16, 0.51, 0.71, "Petrol")
            rod((d * 8.71, s, z - 0.49), (d * 6.82, s, z - 0.14), 0.064, "Steel")
            rod((d * 1.66, s, z), (d * 1.22, s, z + 0.555), 0.09, "Petrol")
    for start in range(18, 72, 2):
        end = start + 2
        window = 48 <= start < 64
        limit = 0.86 if window or start == 18 else pi
        panel(start, end, -limit, limit, 1.55, "Milk" if start % 8 else "Iris", 16 if window else 64)
        for d in [-1, 1]:
            panel(start, end, d * 0.68, d * 0.77, 1.535, "Pink", 3)
            if not window and start != 18:
                panel(start, end, d * 1.94, d * 2.036, 1.529, "Exit" if start % 6 == 2 else "Petrol", 3)
                if start % 6 == 2:
                    area(point(start + 1, d * 1.988, 1.48), 62, 2, .14, (.7, .89, 1), (-d, 0, -.45))
            else:
                rod(point(start, d * limit, 1.56), point(end, d * limit, 1.56), 0.055, "Chrome")
        if start >= 20:
            if not window or start % 4 == 0:
                path = [point(start, TAU * i / 56, 1.529) for i in range(56)]
                pipe(path, 0.044, "Blue" if start % 6 == 0 else "Steel", 8, (0, 1, 0), True)
    # Continuous observation sleeve. The game shades the water beyond it.
    angles = [0.86 + (TAU - 1.72) * i / 72 for i in range(73)]
    strip(
        [
            [point(s, a, 1.573) for a in angles] + [point(s, a, 1.6) for a in reversed(angles)]
            for s in [48, 64]
        ],
        "Milk",
        batch="Glass",
    )
    box(0, 73.6, -9.64, 12, 0.35, 12, "Exit")
    area((0, 73.18, -9.64), 175, 3, 3, (.8, .96, 1), (0, -1, 0))
    label(0, 73.38, -9.62, "02   PLANT", 0.67)


def tower():
    basin(16.6, 7, "Ring")
    for d in [-1, 1]:
        for i in range(4):
            z = 3.5 + i * 3
            wall(8.13 * d, 21.5, z - 0.23, 1.59, 43, 0.46, "Terrazzo")
            box(7.33 * d, 21.5, z - 0.19, 0.073, 43, 0.21, "Pink" if i % 2 else "Petrol")
            for y in range(1, 43, 3):
                rod((7.43 * d, y, z), (7.43 * d, y, z + 0.98), 0.042)
            for h in [0.55, 0.98]:
                rod((7.43 * d, 0.22, z + h), (7.43 * d, 42.78, z + h), 0.038, "Steel")
            for y in [4, 14, 24, 34]:
                if (y // 10 + i) % 4 == 1:
                    continue
                box(8.1 * d, y, z - 0.51, 0.4, 7, 0.084, tube(8.1 * d, y))
                area((8.1 * d, y, z - .61), 38, .4, 7, (.84, .97, 1))
                wall(8.72 * d, y, z + 1.63, 0.18, 5, 1.06, "Exit")
                area((8.47 * d, y, z + 1.63), 106, 5, 1.06, (0.91, 0.96, 1), (-d, 0, -0.45))
    for i, x in enumerate([0, 0.65, 0, 0]):
        with moving(-1):
            chair(i, x)
    flume()
    return [
        ("chairs", (-2.8, 0.88, 3.09), (0.54, 6.4, 4.5)),
        ("summit", (-0.76, 15.62, 14.1), (0.17, 20, 13.84)),
    ]
