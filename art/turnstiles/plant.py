"""Plant. Blender +Y follows the route, +Z is height above the open ocean."""

import sys
from math import cos, pi, sin

from lido_kit import (
    area,
    box,
    collider,
    deck,
    here,
    label,
    length,
    marker,
    material,
    names,
    pipe,
    rod,
    room,
    scene,
    solid,
    wall,
)
from halls import portal

sys.path.insert(0, str(here.parent / "kit"))
import pieces
import plant_parts
import studio

D = (-1, 1)
finish = dict(
    tile="Porcelain",
    wet="Glaze",
    slab="Terrazzo",
    lamp="Tube",
    ice="Blue",
    chalk="Bone",
    snow="Milk",
    steel="Steel",
    chrome="Chrome",
    navy="Coal",
    pool="Mint",
    teal="Petrol",
    pink="Pink",
    iris="Iris",
    mint="Mint",
    rubber="Rubber",
    coal="Coal",
    red="Ring",
)
for key, (color, rough, *rest) in studio.palette.items():
    if key not in finish:
        material(key, color, rough, *rest)
        names.append(key)


def kit(num, x, y, z, angle=0, scale=(1, 1, 1), batch="Detail"):
    # Use the same metric lofts as the review kit. Batch by finish before
    # baking, preserving one separate local-space mesh per movable type.
    fn = num if callable(num) else lambda: studio.catalog[num][0](0)
    studio.place(fn, (x, y, z), angle=angle, scale=scale)
    for m, (points, faces) in studio.parts.items():
        solid(points, faces, finish.get(m, m), 0, batch)
    studio.parts.clear()


def sign(x, y, z, text, angle=0, w=3.4):
    kit(lambda: studio.box(0, 0, 0, w, 0.08, 0.54, "iris", 0.035), x, y, z, angle)
    label(x + 0.05 * sin(angle), y - 0.05 * cos(angle), z, text, 0.23, "Coal", angle)


def lamp(x, y, h, angle=0, watts=170):
    kit(50, x, y, h - 0.982, angle)
    area((x, y, h - 0.98), watts, 1.94, 0.56, (0.76, 1, 0.94))


def gallery(height, bays, title, accent):
    portal(0, height, -1)
    portal(length, height, 1)
    deck(0, -1, 4, 10)
    deck(0, length + 1, 4, 10)
    wall(0, length / 2, height + 0.16, 18, length, 0.32, "Terrazzo")
    sign(0, 0.23, 3.7, title, pi)
    sign(0, length - 0.23, 3.7, "TRANSFER   /   2-" + str(room - 3))
    for d in D:
        wall(d * 8.9, length / 2, (height - 2) / 2, 0.34, length, height + 2, "Terrazzo")
        wall(d * 8.7, length / 2, 0.67, 0.15, length, 3.44)
        box(d * 8.58, length / 2, 2.18, 0.11, length, 0.24, accent)
        for j, m in enumerate(("Petrol", "Steel", accent)):
            x = d * (3.03 + j * 0.46)
            z = height - 0.56
            rod((x, 0, z), (x, length, z), 0.145, m, 24)
            for k in range(bays):
                y = (k + 0.5) * length / bays
                rod((x, y, z), (x, y + 0.09, z), 0.19, "Steel")
        for k in range(bays):
            y = (k + 0.5) * length / bays
            wall(d * 8.25, y, (height - 1) / 2, 0.71, 0.73, height + 1, "Terrazzo")
            box(d * 8.24, y, 2.18, 0.75, 0.77, 0.24, accent)
            label(d * 7.88, y, 1.7, f"{k+1:02}", 0.32, "Petrol", -d * pi / 2)
            if k % 2 == 0:
                kit(49, d * 8.28, y + 1.72, 2.74, -d * pi / 2)
            box(d * 8.58, y + 1.6, 0.33, 0.11, 1.32, 0.12, "Blue")
    for k in range(bays):
        y = (k + 0.5) * length / bays
        wall(0, y, height - 0.12, 17.7, 0.32, 0.29, "Terrazzo")
        for d in D:
            lamp(d * (2 if room != 6 else 3), y, height - 0.2, pi / 2, 268 if room == 6 else 145)
        if k % 2 == 0:
            sign(0, y, height - 1.04, title)
            for x in (-1.41, 1.41):
                rod((x, y, height - 1), (x, y, height), 0.015, "Steel")


def filters():
    gallery(4.85, 7, "2-1   /   FILTRATION", "Pink")
    station()
    filter_route()


def station():
    kit(10, -1.45, 1.5, 0.5, pi / 2)
    wall(-1.88, 1.55, 1.87, 0.15, 2.51, 2.86, "Petrol")
    box(-1.78, 1.55, 1.99, 0.064, 1.97, 1.22, "Coal")
    marker("chalk", -1.74, 1.55, 1.99)
    box(-1.77, 1.55, 2.87, 0.08, 2.42, 0.39, "Exit")
    label(-1.72, 1.55, 2.87, "LIFEGUARD ON DUTY", 0.18, "Coal", pi / 2)
    box(0, 1.48, 0.516, 2.32, 0.87, 0.032, "linen")
    for x in (-0.97, 0.97):
        box(x, 1.48, 0.533, 0.051, 0.87, 0.006, "Milk")
    collider(0, 1.48, 0.532, 2.32, 0.87, "towel")


def filter_route():
    for d in D:
        for j in range(6):
            y = 4 + j * 6
            kit(53, 4.91 * d, y, 0.14, -d * pi * 0.36)
            wall(4.91 * d, y, -0.49, 2.68, 2.62, 1.26, "Terrazzo")
            rod((4.91 * d, y, 3.49), (4.91 * d, y, 4.85), 0.17, "Petrol")
            rod((4.91 * d, y, 3.84), (3 * d, y, 3.84), 0.14, "Petrol")
    kit(45, -1.52, 10, -2.76, 0.4)
    marker("sfx_underwater_pa", -1.52, 10, -0.19)
    area((-1.52, 9, 0.12), 24, 1, 0.5, (0.3, 1, 0.82))
    kit(31, 0, 0, -0.557, batch="Grille")
    for j, (x, num) in enumerate([(0, 15), (0.91, 14), (-0.38, 18), (-0.92, 15)]):
        y = 6 + j * 8
        top = {15: 0.95, 14: 1.044, 18: 0.64}[num]
        kit(num, x, y, 0.53 - top, pi / 2)
        collider(x, y, 0.53, 0.53 if num == 18 else 0.29, 3.72, "beam")
        if j != 3:
            collider(x, y + 4, 0.53, 1.72, 1.98, "grille")


def pumps():
    gallery(9.4, 6, "2-2   /   CIRCULATION", "Iris")
    kit(pieces.floatpad, 0, 1.46, -0.645, batch="Pad")
    kit(plant_parts.wheel, 0, 1.16, -1.57, batch="Wheel")
    for i, y in enumerate((9, 19, 29)):
        d = (-1) ** i
        kit(lambda: plant_parts.pump(0, True), 5.38 * d, y, 0.42, scale=(1.74,) * 3)
        marker("flywheel", 5.38 * d, y - 1.16 * 1.74, 0.42 + 1.57 * 1.74)
        wall(d * 5.38, y, -0.35, 4.98, 4.65, 1.56, "Terrazzo")
        for j in range(3):
            x = d * (4.03 + j * 1.26)
            pipe(
                [
                    (x, y + 1, 0.52),
                    (x, y + 1, 4.6),
                    (x, y + 1.3, 5.1),
                    (x, y + 1.7, 5.22),
                    (x, y + 2.5, 5.22),
                    (x, y + 2.9, 5.6),
                    (x, y + 2.9, 9.4),
                ],
                0.29,
                ["Petrol", "Milk", "Iris"][j],
                24,
            )
            for z in (4, 6.5, 7.5):
                a = y + (1 if z == 4 else 2.9)
                rod((x, a, z), (x, a, z + 0.15), 0.366, "Steel", 24)
        kit(15, -5.2 * d, y, 0.13, pi / 2, scale=(1.52,) * 3)
        box(-5.2 * d, y, 0.16, 1.19, 6.8, 0.39, "Steel")
        kit(46, -5.2 * d, y - 2, 0.38)
        sign(5.38 * d, y - 2.39, 0.92, "PUMP   /   0" + str(i + 1), w=2.8)
        area((d * 4, y - 3.1, 5.32), 380, 3, 1, (1, 0.78, 0.63))
        collider(0, y, 0.44, 1.56, 1.07, "pad")["phase"] = i * 1.4
        for j in range(20):
            a = pi * j / 10
            x, s = 2.12 * sin(a), y - 3.1 * cos(a)
            kit(lambda: studio.box(0, 0, 0, 0.31, 0.06, 0.05, "mint"), x, s, 0.013, a)
        if i != 2:
            deck(0, y + 5, 1.92, 1.84)


def changing():
    gallery(5.26, 7, "2-3   /   CHANGING", "Pink")
    kit(11, 0, 0, -1.235, batch="Bank")
    for d in D:
        for j in range(6):
            y = 5 + j * 6
            kit(11, 5 * d, y, -0.22, -d * pi / 2, scale=(1.32, 1, 1.36))
            kit(10, 4 * d, y, -0.11, pi / 2)
            wall(5.5 * d, y, 0.57, 0.32, 3.52, 2.72)
            box(5.5 * d, y, 1.91, 0.4, 3.55, 0.13, "Pink")
            if j % 2 == 0:
                marker("mirror", d * 5.18, y, 2.98, yaw=-d * pi / 2, dark=d == 1 and j == 2)
            else:
                kit(57, 5.26 * d, y, 1.94, -d * pi / 2)
                label(d * 4.961, y, 2.91, "RINSE", 0.22, "Petrol", -d * pi / 2)
    for i, x in enumerate((-0.32, 0.27, 1.1, 0.48, -0.64, -1.22, -0.4, 0.35, 0)):
        y = 7 + 3.39 * i
        if i % 3 == 0:
            kit(10, x, y, -0.036)
            collider(x, y, 0.512, 2.38, 0.54, "bench")
        elif i % 3 == 1:
            collider(x, y, 1.17, 1.98, 0.61, "bank")
        else:
            kit(57, x, y, -0.21)
            collider(x, y, 1.37, 2.22, 0.56, "partition")


def shaft():
    # Clockwise descent. Both portals occupy sector zero, 11.6 m apart.
    wall(0, 16, 17.2, 32, 32, 0.4, "Terrazzo")
    for i in range(20):
        a = i * pi / 10
        u, v = sin(a), -cos(a)
        x, y = 15 * u, 16 + 15 * v
        top = 12.1 - 0.58 * i
        opening = i in (9, 10, 11)
        if i:
            kit(lambda: plant_parts.sector(0, opening), x, y, top - 1.515, a + pi)
            b = collider(13.44 * u, 16 + 13.44 * v, top, 2.13, 3.12, "ledge")
            b["angle"] = a
            if i % 3 == 1 and not opening:
                marker("mirror", 14.57 * u, 16 + 14.57 * v, top + 1.8, yaw=a + pi, dark=False)
            if i % 2 == 0 and not opening:
                label(x - 0.16 * u, y - 0.16 * v, top + 0.95, f"{20-i:02}", 0.49, "Petrol", a + pi)
        # Concrete outside the modular lining. Leave one broad ocean aperture.
        lo, hi = top - 1.52, top + 1.62
        spans = [(-2, lo), (hi, 17)]
        if opening:
            spans = [(-2, 3.7), (10, 17)]
            kit(lambda: studio.box(0, 0, 0, 4.84, 0.06, 6.3, "coal"), x, y, 6.85, a, batch="Glass")
        if i == 0:
            spans = [(3.65, 11.77), (15.26, 17)]
        for z0, z1 in spans:
            if z1 > z0:
                kit(
                    lambda: studio.box(0, 0, 0, 4.88, 0.36, z1 - z0, "slab"),
                    x + 0.18 * u,
                    y + 0.18 * v,
                    (z0 + z1) / 2,
                    a,
                    batch="Bath",
                )
        if i and not opening:
            # Narrow service risers flank the panels and disappear into the concrete.
            for d in D:
                rx, ry = 14.8 * u + 1.97 * d * cos(a), 16 + 14.8 * v + 1.97 * d * sin(a)
                rod((rx, ry, -1.4), (rx, ry, 17), 0.064, "Petrol", 12)
                for z in (1, 5, 9, 13):
                    rod((rx, ry, z), (rx, ry, z + 0.11), 0.11, "Steel")
        if i % 2 == 0:
            lamp(11 * u, 16 + 11 * v, 16.85, a, 420)
        if i and not opening:
            lamp(14 * u, 16 + 14 * v, top + 4.25, a, 85)
            for d in D:
                rod(
                    (14 * u + cos(a) * 0.73 * d, 16 + 14 * v + sin(a) * 0.73 * d, top + 4.24),
                    (14 * u + cos(a) * 0.73 * d, 16 + 14 * v + sin(a) * 0.73 * d, 17),
                    0.019,
                    "Steel",
                )
    for z, title in [(12.1, "2-4   /   DRAIN"), (0.5, "3-1   /   DEEP END")]:
        wall(0, -0.5, z - 0.22, 4.7, 9, 0.44, "Glaze")
        collider(0, -0.5, z, 4.7, 9, "threshold")
        for d in D:
            wall(2.39 * d, -2, z + 1.6, 0.15, 6, 3.2)
            box(2.3 * d, -2, z + 1.05, 0.035, 6, 0.19, "Iris")
        wall(0, -2, z + 3.24, 4.86, 6, 0.19, "Terrazzo")
        wall(0, -5, z + 1.6, 4.87, 0.2, 3.2, "Exit")
        sign(0, 1.13, z + 2.8, title, pi)
        for j in range(3):
            box(0, -j * 1.28, z + 0.004, 1.4, 0.14, 0.011, "Pink")
        area((0, -1, z + 3), 155, 2, 2)
    # Suspended central manifold ends several metres above the water.
    for j in range(7):
        a = j * 2 * pi / 7
        x, y = 1.6 * sin(a), 16 + 1.6 * cos(a)
        rod((x, y, 3), (x, y, 17), 0.52, "Petrol", 32)
        for h in (3, 6, 11, 15):
            rod((x, y, h), (x, y, h + 0.18), 0.63, "Steel", 32)
    for z in (3.23, 10.5, 16.2):
        kit(lambda: studio.hoop(0, 0, 0, 2.36, 0.082, "ice", n=80), 0, 16, z)
        area((0, 16, z - 0.3), 330, 4, 4, (0.52, 1, 1))


def build():
    scene.world.color = (0.112, 0.19, 0.17)
    marker("room", 0, 0, 0, length=length, shaft=room == 8)
    [filters, pumps, changing, shaft][room - 5]()
