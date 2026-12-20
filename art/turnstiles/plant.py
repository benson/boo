"""Plant. Blender +Y follows the route, +Z is height above the open ocean."""

import sys
from math import cos, pi, sin

from halls import portal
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
    moving,
    names,
    pipe,
    pivot,
    rod,
    room,
    scene,
    solid,
    suspend,
    strip,
    tube,
    wall,
)

sys.path.insert(0, str(here.parent / "kit"))
import carriers  # noqa: F401 - registers the open-water fittings
import pieces
import plant_parts
import rigging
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
    if num in (10, 11, 12):
        angle += .031 * sin(x * 7 + y * 3 + room)
    studio.place(fn, (x, y, z), angle=angle, scale=scale)
    for m, (points, faces) in studio.parts.items():
        solid(points, faces, finish.get(m, m), 0, batch)
    studio.parts.clear()


def sign(x, y, z, text, angle=0, w=3.4):
    kit(lambda: studio.box(0, 0, 0, w, 0.08, 0.54, "iris", 0.035), x, y, z, angle)
    label(x + 0.05 * sin(angle), y - 0.05 * cos(angle), z, text, 0.23, "Coal", angle)


def lamp(x, y, h, angle=0, watts=170):
    finish["lamp"] = tube(x, y)
    kit(50, x, y, h - 0.982, angle)
    finish["lamp"] = "Tube"
    area((x, y, h - 0.98), watts, 1.94, 0.56, (0.76, 1, 0.94), spin=angle)


def gallery(height, bays, title, accent):
    portal(0, height, -1)
    portal(length, height, 1)
    deck(0, -1, 4, 10)
    deck(0, length + 1, 4, 10)
    wall(0, length / 2, height + 0.16, 18, length, 0.32, "Terrazzo")
    sign(0, 0.23, 3.7, title, pi)
    sign(0, length - 0.23, 3.7, "TRANSFER   /   2-" + str(room - 3))
    for d in D:
        wall(d * 8.9, length / 2, height / 2, 0.34, length, height, "Terrazzo")
        wall(d * 8.7, length / 2, 1.2, 0.15, length, 2.4)
        box(d * 8.58, length / 2, 2.18, 0.11, length, 0.24, accent)
        for j, m in enumerate(("Petrol", "Steel", accent)):
            x = d * (3.03 + j * 0.46)
            z = height - 0.56
            rod((x, 0, z), (x, length, z), 0.145, m, 24)
            for k in range(bays):
                y = (k + 0.5) * length / bays
                rod((x, y, z), (x, y + 0.09, z), 0.19, "Steel")
                for side in D:
                    rod((x + side*.17, y+.045, z), (x + side*.17, y+.045, height), .012)
                box(x, y+.045, z-.194, .43, .081, .036, "Steel", .004)
        for k in range(bays):
            y = (k + 0.5) * length / bays
            wall(d * 8.25, y, height / 2, 0.78, 0.73, height, "Terrazzo")
            box(d * 8.24, y, 2.18, 0.75, 0.77, 0.24, accent)
            label(d * 7.88, y, 1.7, f"{k + 1:02}", 0.32, "Petrol", -d * pi / 2)
            if k % 2 == 0:
                kit(49, d * 8.28, y + 1.72, 2.74, -d * pi / 2)
            box(d * 8.58, y + 1.6, 0.33, 0.11, 1.32, 0.12, "Blue")
    for k in range(bays):
        y = (k + 0.5) * length / bays
        wall(0, y, height - 0.12, 17.7, 0.32, 0.29, "Terrazzo")
        for d in D:
            if k and d == (-1 if k % 2 else 1):
                continue
            lamp(d * (2 if room != 6 else 3), y, height - 0.2, pi / 2, 268 if room == 6 else 145)
        if k % 2 == 0:
            with moving(pivot(7, 0, y, height-.25, (1,0,0), .79)):
                sign(0, y, height - 1.04, title)
                for x in (-1.41, 1.41):
                    for i in range(14):
                        path = []
                        for j in range(12):
                            t = j*pi/6
                            d = .017*cos(t)
                            path.append((x+(d if i%2 else 0), y+(0 if i%2 else d),
                                         height-.266-i*.039+.026*sin(t)))
                        pipe(path,.0045,"Steel",6,(0,1,0) if i%2 else (1,0,0),True)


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
            kit(53, 4.91 * d, y, 0.36, -d * pi * 0.36)
            wall(6.18 * d, y, 0.267, 5.25, 2.62, 0.19, "Terrazzo")
            for k in D:
                rigging.span(box, 6.18 * d, y + k * 0.87, 0.12, 5.25)
                rod((3.71 * d, y + k * 0.87, 0.14), (3.71 * d, y + k * 0.87, 4.85), 0.035, "Steel")
            rod((4.91 * d, y, 3.49), (4.91 * d, y, 4.85), 0.17, "Petrol")
            rod((4.91 * d, y, 3.84), (3 * d, y, 3.84), 0.14, "Petrol")
    kit(45, -4.1, 8.91, 0.33, 0.4)
    wall(-6.3, 8.91, 0.237, 4.72, 0.56, 0.196, "Petrol")
    marker("sfx_underwater_pa", -1.52, 10, -0.19)
    box(-3.57, 9, .233, .032, .5, .088, "Blue")
    area((-3.53, 9, .233), 24, .5, .088, (.3, 1, .82), (1, 0, -.31))
    kit(63, 0, 0, -0.158, batch="Grille")
    for j, (x, num) in enumerate([(0, 15), (0.91, 14), (-0.38, 18), (-0.92, 15)]):
        y = 6 + j * 8
        if num == 15:
            kit(61, x, y, 0.15, pi / 2)
            base = 0.15
        else:
            base = 0.18
            kit(num, x, y, base, pi / 2, scale=(1, 1, 0.35 / (1.044 if num == 14 else 0.647)))
        suspend(x, y, 0.68, 4.25, base, 4.85)
        collider(x, y, 0.53, 0.53 if num == 18 else 0.29, 3.72, "beam")
        if j != 3:
            # The yellow grate releases from four fixed breakaway catches.
            for side in D:
                for end in D:
                    a, b = x + side * 0.89, y + 4 + end * 0.79
                    rod((a, b, 0.35), (a, b, 4.85), 0.023, "Steel")
                    box(a, b, 4.8, 0.21, 0.21, 0.11, "Steel")
                    box(a - side * 0.035, b, 0.447, 0.082, 0.12, 0.12, "Petrol")
                    rod((a, b, 0.439), (a - side * 0.09, b, 0.439), 0.024, "Chrome", 8)
            collider(x, y + 4, 0.53, 1.72, 1.98, "grille")


def riser(x, y, finish):
    # Two tangent quarter bends, with the cross-section normal to the
    # centreline even next to a long straight. Return to the ceiling.
    segments = 64

    def ring(s, z, angle, r):
        return [
            (x + r * cos(a), y + s + r * sin(a) * cos(angle), z - r * sin(a) * sin(angle))
            for a in (2 * pi * i / segments for i in range(segments))
        ]

    rings = [ring(1, 0.41, 0, 0.29)]
    for i in range(13):
        a = i * pi / 24
        rings.append(ring(1.62 - 0.62 * cos(a), 4.6 + 0.62 * sin(a), a, 0.29))
    for i in range(13):
        a = (12 - i) * pi / 24
        rings.append(ring(2.38 + 0.52 * cos(a), 5.74 - 0.52 * sin(a), a, 0.29))
    rings.append(ring(2.9, 9.41, 0, 0.29))
    strip(rings, finish, batch="Turned")
    for s, z in [(1, 0.42), (1, 4), (2.9, 6.5), (2.9, 7.5), (2.9, 9.25)]:
        strip(
            [ring(s, z + dz, 0, r) for dz, r in [(0, 0.35), (0.012, 0.366), (0.138, 0.366), (0.15, 0.35)]],
            "Steel",
            batch="Turned",
        )


def pumps():
    gallery(9.4, 6, "2-2   /   CIRCULATION", "Iris")
    kit(62, 0, 1.46, -0.645, batch="Pad")
    kit(plant_parts.wheel, 0, 1.16, -1.57, batch="Wheel")
    for i, y in enumerate((9, 19, 29)):
        d = (-1) ** i
        kit(lambda: plant_parts.pump(0, True, 64), 5.38 * d, y, 0.42, scale=(1.74,) * 3, batch="Turned")
        marker("flywheel", 5.38 * d, y - 1.16 * 1.74, 0.42 + 1.57 * 1.74)
        wall(d * 5.86, y, 0.32, 5.98, 4.65, 0.21, "Terrazzo")
        for k in D:
            rigging.span(box, 5.86 * d, y + 1.71 * k, 0.15, 5.98)
            rod((2.99 * d, y + k * 1.71, 0.14), (2.99 * d, y + k * 1.71, 9.4), 0.048, "Steel")
        for j in range(3):
            riser(d * (4.03 + j * 1.26), y, ["Petrol", "Milk", "Iris"][j])
        if i != 1:  # The duty office replaces this access platform.
            kit(15, -5.2 * d, y, 0.36, pi / 2, scale=(1.52,) * 3)
            wall(-5.2 * d, y, 0.28, 1.19, 6.8, 0.17, "Steel")
            suspend(-5.2 * d, y, 1.19, 6.8, 0.195, 9.4)
            kit(46, -5.2 * d, y - 2, 0.38)
        for offset in (-1.1, 1.1):
            x = 5.38 * d + offset
            box(x, y - 2.28, 0.54, 0.081, 0.1, 0.61, "Steel")
            box(x, y-2.34, .79, .081, .14, .12, "Steel")
        sign(5.38 * d, y - 2.39, 0.92, "PUMP   /   0" + str(i + 1), w=2.8)
        box(d * 4, y - 3.1, 5.47, 3.14, 1.12, .14, "Steel")
        box(d * 4, y - 3.1, 5.38, 3, 1, .044, "Exit")
        for end in D:
            rod((d * 4 + end, y - 3.1, 5.5), (d * 4 + end, y - 3.1, 9.4), .018, "Steel")
        area((d * 4, y - 3.1, 5.32), 380, 3, 1, (1, 0.78, 0.63))
        collider(0, y, 0.44, 1.56, 1.07, "pad")["phase"] = i * 1.4
        if i != 2:
            suspend(0, y + 5, 1.92, 1.84, 0.2, 9.4)
            deck(0, y + 5, 1.92, 1.84)


def changing():
    gallery(5.26, 7, "2-3   /   CHANGING", "Pink")
    kit(lambda: pieces.lockers(4, 0.68), 0, 0, -0.735, batch="Bank")
    for d in D:
        for j in range(6):
            y = 5 + j * 6
            if (d, j) in [(-1, 1), (1, 4)]:
                kit(lambda: pieces.lockers(4, 1.18, 2), 5*d, y, .35, -d*pi/2, scale=(1.32, 1, 1.36))
            else:
                kit(11, 5 * d, y, 0.35, -d * pi / 2, scale=(1.32, 1, 1.36))
            kit(10, 4 * d, y, 0.35, pi / 2)
            wall(6.18 * d, y, 0.25, 5.28, 3.58, 0.2, "Lane")
            for k in D:
                rigging.span(box, 6.18 * d, y + k * 1.24, 0.106, 5.28, 0.1)
            wall(5.5 * d, y, 1.12, 0.32, 3.52, 1.64)
            box(5.5 * d, y, 1.91, 0.4, 3.55, 0.13, "Pink")
            if j % 2 == 0:
                marker("mirror", d * 5.18, y, 2.98, yaw=-d * pi / 2, dark=d == 1 and j == 2)
            else:
                kit(57, 5.26 * d, y, 1.94, -d * pi / 2)
                label(d * 4.961, y, 2.91, "RINSE", 0.22, "Petrol", -d * pi / 2)
    for i, x in enumerate((-0.32, 0.27, 1.1, 0.48, -0.64, -1.22, -0.4, 0.35, 0)):
        y = 7 + 3.39 * i
        if i % 3 == 0:
            kit(10, x, y, 0.178, scale=(1, 1, 0.61))
            suspend(x, y, 2.38, 0.58, 0.178, 5.26)
            collider(x, y, 0.512, 2.38, 0.54, "bench")
        elif i % 3 == 1:
            # A longitudinal pivot through the locker roof. Put both
            # bearings just below foot level on separate cross straps.
            for d in D:
                s = y + d * 0.425
                rigging.sling(box, rod, x, s, 2.53, 1.105, 5.26)
                rod((x, y + d * 0.28, 1.128), (x, s + d * 0.045, 1.128), 0.049, "Steel")
            collider(x, y, 1.17, 1.98, 0.61, "bank")
        else:
            kit(57, x, y, 0.19, scale=(1, 1, 1.18 / 1.58))
            suspend(x, y, 2.24, 0.6, 0.19, 5.26)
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
            base = top - 1.515
            glass = 6.85 - base if opening else None
            kit(lambda g=glass, b=base: plant_parts.sector(0, g, max(0, -b)), x, y, base, a + pi)
            b = collider(13.44 * u, 16 + 13.44 * v, top, 2.13, 3.12, "ledge")
            b["angle"] = a
            if i % 3 == 1 and not opening:
                marker("mirror", 14.57 * u, 16 + 14.57 * v, top + 1.8, yaw=a + pi, dark=False)
            if i % 2 == 0 and not opening:
                label(x - 0.16 * u, y - 0.16 * v, top + 0.95, f"{20 - i:02}", 0.49, "Petrol", a + pi)
        # Concrete outside the modular lining. Leave one broad ocean aperture.
        lo, hi = top - 1.52, top + 1.62
        spans = [(0, lo), (hi, 17)]
        if opening:
            spans = [(0, 3.7), (10, 17)]
            kit(lambda: studio.box(0, 0, 0, 4.84, 0.06, 6.3, "coal"), x, y, 6.85, a, batch="Glass")
        if i == 0:
            spans = [(3.65, 11.77), (15.26, 17)]
        # Full circumference including the exit sill.
        kit(lambda: studio.box(0, 0, 0, 4.88, .36, .61, "slab"),
            x + .18*u, y + .18*v, -.255, a, batch="Bath")
        for z0, z1 in spans:
            if z1 > z0:
                kit(
                    lambda h=z1 - z0: studio.box(0, 0, 0, 4.88, 0.36, h, "slab"),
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
                rod((rx, ry, -0.54), (rx, ry, 17), 0.064, "Petrol", 12)
                box(rx, ry, 0.23, 0.49, 0.49, 0.13, "Steel")
                for z in (1, 5, 9, 13):
                    rod((rx, ry, z), (rx, ry, z + 0.11), 0.11, "Steel")
        if i % 4 == 0:
            lamp(11 * u, 16 + 11 * v, 16.85, a, 420)
        if i and not opening and i not in (2, 6, 14, 18):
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
        area((0, -4.8, z + 1.6), 155, 4.7, 3, (1, .91, .76), (0, 1, 0))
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
