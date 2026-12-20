"""Deep End: +Y follows the route. All heights relative to the still waterline."""

from math import cos, pi, sin

import deep_parts  # noqa: F401 - registers kit 58 and 59
import rigging
from lido_kit import (
    area,
    box,
    collider,
    deck,
    label,
    length,
    marker,
    rod,
    room,
    scene,
    strip,
    suspend,
    tube,
    wall,
)
from plant import D, kit, pieces, sign, station


def portal(end, h, z=0.5):
    y = length if end else 0
    d = 1 if end else -1
    for side in D:
        wall(side * 6.5, y, h / 2, 9, 0.32, h)
        wall(side * 2.13, y + d * 3.06, z + 1.6, 0.26, 5.88, 3.2)
        box(side * 1.986, y + d * 3, z + 1, 0.036, 6, 0.16, "Pink")
    # Stop the sill inside the slab. The deck owns the entire tread surface.
    wall(0, y, (z - .08) / 2, 4, 0.31, z - .08, "Lane")
    wall(0, y, (z + 3.16 + h) / 2, 4, 0.31, h - z - 3.16)
    wall(0, y + d * 3, z + 3.22, 4, 6, 0.22)
    wall(0, y + d * 6, z + 1.56, 4, 0.18, 3.16, "Exit" if end else "Lane")
    if end:
        area((0, y + 5.8, z + 1.56), 158, 3.9, 3.1, (1, .91, .76), (0, -1, 0))
    else:
        box(0, -3, z + 3.08, 2, 1, .06, "Tube")
        area((0, -3, z + 3), 40, 2, 1)
    if z == 0.5:
        deck(0, y + d, 4, 10)
    else:
        wall(0, y + d, z - 0.24, 4, 10, 0.48, "Glaze")
        collider(0, y + d, z, 4, 10)
    if end:
        sign(
            0,
            y - 0.21,
            z + 3.04,
            ["3-2   /   WAVES", "3-3   /   LIGHT", "3-4   /   DIVE", "WAY OUT"][room - 9],
        )


def shell(w, h):
    portal(False, h, 11.35 if room == 12 else 0.5)
    portal(True, h)
    for d in D:
        if room == 11 and d == -1:
            from landmarks import passage
            wall(-4.41, 8.1, h/2, .32, 16.2, h)
            wall(-4.41, 44.1, h/2, .32, 19.8, h)
            passage(-4.41,16.2,34.2,h,.32,"LIFT  B")
        elif room == 9 and d == 1:
            wall(9.16, 10, h/2, .32, 20, h)
            wall(9.16, 34, h/2, .32, 20, h)
            wall(9.16, 22, .21, .32, 4, .42)
            wall(9.16, 22, 5.91, .32, 4, 1.08)
        else:
            wall((w + 0.16) * d, length / 2, h / 2, 0.32, length, h, "Porcelain")
        for z, m in [(1.12, "Petrol"), (1.32, "Iris"), (h - 0.25, "Lane")]:
            if room==11 and d==-1 and z<2:
                for mid,span in [(8.1,16.2),(44.1,19.8)]:
                    box(-4.23,mid,z,.064,span,.15,m)
                continue
            if room==9 and d==1 and z<2:
                for y in (10,34):
                    box(8.98,y,z,.064,20,.15,m)
                continue
            box((w - 0.018) * d, length / 2, z, 0.064, length, 0.15, m)
    wall(0, length / 2, h + 0.15, w * 2, length, 0.28, "Lane")


def uplight(x, s, d, watts=124):
    # One real housing per light. The wall and water share the same falloff.
    kit(59, x, s, 0.96 if room == 10 else 0.16, -d * pi / 2)
    area((x - d * .31, s, .96 if room == 10 else .16), watts, .62, .62, (.41, .86, 1), (-d, 0, .28))


def service_strip(s, h, power):
    # Downward light on the walking surfaces between the banks of uplights.
    box(0, s, h - .11, 3.22, .34, .14, "Steel")
    for y in (-.077, .077):
        rod((-1.48, s + y, h - .206), (1.48, s + y, h - .206), .032, tube(0, s, y))
    area((0, s, h - .26), power, 3, .29, (.82, .96, 1))


def natatorium():
    shell(9, 6.45)
    station()
    for s in (6, 22, 38):
        service_strip(s, 6.45, 54)
    for x in range(-8, 9, 2):
        box(x, 22, 6.37, 0.04, 44, 0.07, "Steel")
    for i in range(12):
        box(0, i * 4, 6.37, 18, 0.048, 0.07, "Steel")
    for d in D:
        for i in range(11):
            s = 2 + 4 * i
            if d==1 and i==5:
                continue
            wall(d * 6.96, s, 3.36, 0.69, 0.69, 6.12)
            wall(d * 7.8, s, 0.315, 2.45, 4, 0.21, "Lane")
            rigging.span(box, d * 7.81, s, 0.15, 2.44)
            for h, m in [(1.24, "Pink"), (5.92, "Iris")]:
                box(d * 6.96, s, h, 0.77, 0.77, 0.21, m)
            if d == (1 if i%2 else -1):
                uplight(6.59 * d, s, d, 175)
            if i != 10 and not (d==1 and i in (4,5)):
                kit(12, 7 * d, s + 2, 0.42, -d * pi / 2, (1.27, 1, 1.62))
            if i % 2 == 0:
                label(d * 6.6, s, 2.14, str(4 * 10 ** (i // 2)) + " m", 0.167, "Lane", -d * pi / 2)
        kit(42, 5.12 * d, 5, 0.42, -d * 0.57)
        wall(5.5 * d, 5, 0.315, 2.67, 0.84, 0.21)
    for i, x in enumerate([0, -1.14, -0.68, 0.74, 1.32, 0.12, -1.17, -1.59, -0.38, 0.42]):
        s = 7 + i * 3.34
        top = 0.72 + 0.08 * (i % 3)
        kit(lambda: pieces.plinth(1.21, 1.21, 0.25, m="teal"), x, s, top - 0.25)
        suspend(x, s, 1.21, 1.21, top - 0.25, 6.45)
        collider(x, s, top, 1.21, 1.21, "marker")
        for d in D:
            box(x + d * 0.46, s - 0.61, top - 0.14, 0.2, 0.04, 0.053, "Blue")
            area((x + d * .46, s - .66, top - .14), 16, .2, .053, (.46, .83, 1), (0, -1, -.55))
    kit(43, 0, length - 0.3, 4.28)


def waves():
    shell(10, 8.2)
    for i in range(6):
        if i % 2:
            service_strip(3.63 + i * 7.65, 8.2, 106)
    for d in D:
        for i in range(6):
            s = 3.63 + i * 7.65
            wall(8.15 * d, s, 1.01, 3.7, 7.61, 0.31)
            for j in D:
                kit(9, 8.52 * d, s + j * 1.89, 1.16, -d * pi / 2)
            if d == (1 if i%2 else -1):
                uplight(6.76 * d, s, d, 210)
            kit(58, d * 6.46, s, 1.16, -d * pi / 2)
            wall(d * 7.02, s + 3.71, 4.6, 0.32, 0.4, 7.2)
            label(d * 6.84, s + 3.71, 2.5, str(i + 1).zfill(2), 0.3, "Petrol", -d * pi / 2)
    for i in range(7):
        s = i * 7.65
        for j in range(20):
            a, b = j * pi / 20, (j + 1) * pi / 20
            strip(
                [
                    [
                        (r * cos(t), s + y, 3.16 + r * sin(t) * 0.55)
                        for r, y in [(7, -0.22), (7, 0.22), (7.61, 0.22), (7.61, -0.22)]
                    ]
                    for t in [a, b]
                ],
                "Terrazzo",
            )
        if i % 2:
            kit(43, 0, s, 5.48)
            for d in D:
                rod((d * 0.3, s, 6.67), (d * 0.3, s, 8.18), 0.02, "Steel")
    for i, x in enumerate([0, 0.84, 1.45, 0.33, -0.74, -1.41, -0.22, 0.93, 1.32, 0.32, -0.34]):
        s = 7 + 3.2 * i
        low = i % 2 == 0
        top = 0.225 if low else 0.9
        if low:
            # The crest briefly overtops the entire thin tray.
            wall(x, s, top - 0.048, 1.65, 1.55, 0.096, "Glaze")
            box(x, s, top - 0.072, 1.668, 1.57, 0.041, "Iris")
            suspend(x, s, 1.65, 1.55, top - 0.096, 8.2)
            for j in range(5):
                box(x - 0.54 + j * 0.27, s - 0.66, top + 0.003, 0.17, 0.107, 0.012, "Petrol")
        else:
            kit(lambda: pieces.plinth(1.8, 1.8, 0.26), x, s, top - 0.26)
            suspend(x, s, 1.8, 1.8, top - 0.26, 8.2)
        collider(x, s, top, 1.65 if low else 1.8, 1.55 if low else 1.8, "wash" if low else "refuge")
        face = s - (.79 if low else .92)
        box(x, face, top - .054, .89, .022, .044, "Blue")
        area((x, face - .03, top - .054), 26, .89, .044, (.42, .95, 1), (0, -1, -.63))
    sign(0, 4, 3.57, "SURGE   /   08 s")
    for d in D:
        rod((1.53 * d, 4, 3.71), (1.53 * d, 4, 8.15), 0.013, "Steel")


def light_hall():
    shell(4.25, 4.85)
    for j in range(15):
        s = 1.8 + j * 3.6
        for d in D:
            wall(4 * d, s, 2.46, 0.49, 0.36, 4.92, "Lane")
            wall(3.69 * d, s, 2.5, 0.22, 0.38, 4.8)
            box(3.56 * d, s, 1.26, 0.065, 0.42, 0.24, "Pink")
            if d == (1 if j%2 else -1):
                uplight(3.55 * d, s, d, 106)
            strip(
                [
                    [(d * x, y, z) for x, z in [(2.06, 4.84), (2.57, 4.84), (3.68, 3.42), (3.68, 2.88)]]
                    for y in (s - 0.18, s + 0.18)
                ],
                "Petrol",
                0.012,
            )
            if j % 3 == 0:
                label(d * 3.56, s, 1.81, f"{j + 1:02}", 0.22, "Coal", -d * pi / 2)
        wall(0, s, 4.72, 7.48, 0.38, 0.29, "Terrazzo")
    for i, x in enumerate([-0.46, -1.31, -0.5, 0.76, 1.43, 0.22, -0.94, -1.5, -0.24, 0.87, 1.41, 0.23]):
        s = 7 + 3.6 * i
        top = 0.55 + 0.17 * (i % 2)
        kit(lambda: pieces.plinth(1.44, 1.38, 0.25, m="teal"), x, s, top - 0.25)
        d = 1 if x > 0 else -1
        reach = 4.28 - abs(x) + 0.64
        for end in D:
            a = s + end * 0.45
            rigging.span(box, d * (4.28 - reach / 2), a, top - 0.34, reach, 0.19)
            box(d * 4.19, a, top - 0.12, 0.149, 0.26, 0.78, "Steel")
            for z in [top - 0.44, top + 0.17]:
                rod((d * 4.14, a, z), (d * 4.08, a, z), 0.041, "Coal", 6)
        collider(x, s, top, 1.44, 1.38, "shadow")
        for d in D:
            box(x + d * 0.62, s, top + 0.006, 0.055, 1.27, 0.012, "Mint")
        # Recessed downlight on the outer end of each cantilever.
        box(x, s - .708, top - .17, .74, .042, .061, "Blue")
        area((x, s - .75, top - .17), 48, .74, .061, (.46, .86, 1), (0, -1, -.72))
    for d in D:
        wall(d * 3.97, 12.4, 0.17, 0.63, 0.44, 0.18, "Steel")
        kit(45, d * 3.81, 12.4, 0.26, -d * pi / 2)


def dive():
    shell(10, 17.6)
    kit(7, 0, 0, -0.664, pi, batch="Board")
    for d in D:
        for j in range(6):
            s = 4 + 8 * j
            wall(8.82 * d, s, 8.91, 1.18, 1.08, 17.38, "Terrazzo")
            for z in (1, 5, 9, 13, 17):
                box(8.82 * d, s, z, 1.22, 1.14, 0.19, "Iris")
            label(8.212 * d, s, 9.9, str(6 - j), 1.08, "Milk", -d * pi / 2)
            if d == (1 if j%2 else -1):
                uplight(8.19 * d, s, d, 340)
            for z in (3.7, 7.7, 11.7):
                wall(9.24 * d, s, z, 1.52, 7.95, 0.29, "Lane")
                rod((d * 8.5, s - 4, z + 1), (d * 8.5, s + 4, z + 1), 0.041)
                for k in range(5):
                    rod((8.5 * d, s - 4 + k * 1.6, z), (8.5 * d, s - 4 + k * 1.6, z + 1), 0.031)
            if j % 2:
                kit(45, 8.71 * d, s + 2.88, 7.81, -d * pi / 2)
    for s in (1, 17, 33):
        wall(0, s, 17.04, 20, 0.65, 0.95, "Terrazzo")
    for i, (x, s, h) in enumerate(
        [
            (0, 7, 10.4),
            (-0.93, 13, 9.45),
            (0.42, 21, 6.35),
            (1.16, 27, 5.4),
            (-0.36, 35, 2.3),
            (0.26, 41, 1.35),
        ]
    ):
        collider(x, s, h, 0.68, 3.3, "board")["phase"] = i * 0.86
        # The moving springboard rocks in a rubber bearing above its cradle.
        suspend(x, s - 0.8, 1.18, 1.28, h - 1.01, 17.6)
        wall(x, s - 0.8, h - 0.82, 0.94, 1.21, 0.38)
        box(x, s - 0.8, h - 0.656, 0.99, 1.25, 0.139, "Rubber", 0.04)
        box(x, s - 0.8, h - 0.945, 0.97, 1.24, 0.094, "Pink")
        label(x, s - 1.418, h - 0.8, f"{6 - i:02}", 0.159, "Petrol")
        box(x, s - 1.426, h - 0.949, 0.6, 0.038, 0.08, "Blue")
        area((x, s - 1.47, h - .949), 78, .6, .08, (.48, .83, 1), (0, -1, -.56))
        if i in (1, 3):
            # Face the ladder down the route. The handrails mark where to walk off.
            kit(lambda: pieces.steps(2.1), x, s + 1.55, h - 2.1, pi)
            collider(x, s + 1.82, h, 0.75, 0.42, "down")["base"] = h - 2.1
            kit(1, x, s + 2.87, h - 2.84)
            collider(x, s + 2.87, h - 2.1, 1.8, 1.8, "stage")
            suspend(x, s + 2.87, 1.8, 1.8, h - 2.84, 17.6)
    kit(52, 0, length + 0.4, 0.5)


def dry():
    scene.world.color = (0.47, 0.48, 0.44)
    wall(0, 2, 0.36, 6.6, 12.3, 0.28)
    collider(0, 2, 0.5, 6.6, 12.3)
    wall(0, 2, 4.27, 6.6, 12.6, 0.23, "Terrazzo")
    wall(0, -4, 2.24, 6.6, 0.24, 4)
    for s in (-3, 0.5, 4, 7.95):
        rigging.span(box, 0, s, 0.15, 6.54)
    for d in D:
        wall(3.22 * d, 2, 2.17, 0.24, 12.4, 4.1)
        wall(2.36 * d, 8, 2.17, 1.76, 0.42, 4.1)
        box(3.09 * d, 2, 1.59, 0.06, 12, 0.14, "Pink")
        box(2.36 * d, 7.77, 1.59, 1.78, 0.05, 0.14, "Pink")
        for s in (-2, 1, 4, 7):
            wall(2.93 * d, s, 2.31, 0.33, 0.33, 3.78)
            box(2.91 * d, s, 1.59, 0.34, 0.36, 0.15, "Iris")
    wall(0, 8, 3.87, 3.05, 0.47, 0.76)
    kit(10, -2.28, 4.65, 0.5, pi / 2)
    kit(lambda: pieces.exit_door(0, False), 0, 8, 0.5)
    marker("hinge", -0.77, 8.02, 0.5)
    box(0.77, 0, 1.2, 1.55, 0.082, 2.39, "Milk", 0.024, "Leaf")
    for z in (0.43, 1.83):
        box(0.77, -0.046, z, 1.34, 0.023, 0.54, "Bone", 0.01, "Leaf")
    box(1.28, -0.061, 1.08, 0.18, 0.04, 0.43, "Steel", 0.01, "Leaf")
    box(1.28, -0.1, 1.08, 0.057, 0.11, 0.3, "Chrome", 0.018, "Leaf")
    for s in (-1, 6):
        box(0, s, 4.115, 1.58, 1.58, 0.14, "Exit")
        area((0, s, 3.98), 116, 1.66, 1.66, (1, 0.71, 0.44))
    area((0, 8.75, 1.84), 184, 1.58, 2.4, (1, 0.89, 0.69), (0, -1, 0))
    label(3.08, 5.52, 2, "THANK YOU", 0.24, "Petrol", -pi / 2)


def build():
    scene.world.color = (0.034, 0.075, 0.106)
    marker("room", 0, 0, 0, length=length)
    [natatorium, waves, light_hall, dive, dry][room - 9]()
