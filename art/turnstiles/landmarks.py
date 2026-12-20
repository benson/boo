"""Recessed rooms, signs and the spaces on the far side of the glass."""

from math import cos, sin, pi
from lido_kit import area, box, label, marker, rod, room, wall


def hanger(x, y, base, ceiling, r):
    """Steel hanger with a flange on the ceiling and a lower clevis."""
    rod((x, y, base), (x, y, ceiling), r, "Steel", 20)
    box(x, y, ceiling - 0.03, r * 6, r * 6, 0.075, "Petrol")
    for z in (ceiling - 0.16, base + 0.03):
        rod((x, y, z), (x, y, z + 0.115), r * 1.6, "Chrome", 12)
    for d in (-1, 1):
        rod((x + d * 2 * r, y, ceiling - 0.09), (x + d * 2 * r, y, ceiling - 0.052), 0.022, "Chrome", 6)


def bearer(start, end, y, top):
    """Rolled beam between a platform and its wall shoe."""
    mid, span = (start + end) * 0.5, abs(end - start)
    box(mid, y, top - 0.14, span, 0.075, 0.25, "Petrol")
    for z in (top - 0.26, top - 0.016):
        box(mid, y, z, span, 0.26, 0.046, "Steel")
    box(end, y, top - 0.14, 0.14, 0.48, 0.55, "Steel")
    for d in (-1, 1):
        rod((end - 0.1, y + d * 0.18, top - 0.14), (end, y + d * 0.18, top - 0.14), 0.04, "Chrome", 6)


def passage(x, start, end, h, thickness, sign):
    d = 1 if x > 0 else -1
    width = end - start
    y = (start + end) / 2
    sill, head = 0.68, 3.78
    wall(x, y, sill / 2, thickness, width, sill)
    wall(x, y, (head + h) / 2, thickness, width, h - head)
    # The well between the sawn end of the gallery and the door is open.
    a = x + d * 1.24
    wall(a, y - 1.55, 0.54, 2.46, width - 3.1, 0.32, "Glaze")
    wall(a, end - 0.27, 0.54, 2.46, 0.54, 0.32)
    # Joists into the perimeter wall and a separate door threshold return.
    for i in range(7):
        station = start + 0.35 + i * (width - 3.7) / 6
        bearer(a - 1.18, a + 1.18, station, 0.386)
    for offset in (-0.73, 0.73):
        box(a + offset, end - 0.27, 0.28, 0.14, 0.54, 0.23, "Steel")
    wall(a, y, 3.94, 2.48, width, 0.24)
    wall(x + 2.43 * d, y, 2.18, 0.22, width, 3.6)
    box(x + 2.3 * d, y, 1.66, 0.06, width, 0.17, "Iris" if d > 0 else "Petrol")
    for s in (start, end):
        wall(a, s, 2.18, 2.48, 0.18, 3.6, "Terrazzo")
    box(a, end - 0.13, 1.84, 1.29, 0.16, 2.28, "Steel")
    box(a, end - 0.23, 1.79, 1.11, 0.08, 2.18, "Petrol")
    box(a, end - 0.28, 2.1, 0.32, 0.035, 0.56, "Rubber")
    box(a, end - 0.28, 0.88, 1.07, 0.04, 0.29, "Steel")
    rod((a + 0.39, end - 0.31, 1.64), (a + 0.39, end - 0.31, 1.89), 0.026)
    for z in (1.63, 1.87):
        rod((a + 0.39, end - 0.31, z), (a + 0.39, end - 0.25, z), 0.018)
    box(a, end - 0.16, 3.17, 0.87, 0.16, 0.28, "Go")
    label(a, end - 0.25, 3.17, "EXIT", 0.17)
    for z in (sill, head):
        box(x, y, z, thickness + 0.14, width, 0.084, "Steel")
    bays = round(width / 1.8)
    for i in range(bays + 1):
        box(x, start + i * width / bays, 2.23, 0.19, 0.055, 3.11, "Steel")
    marker("wired", x, y, 2.23, span=width, rise=head - sill, side=d, floor=0.7)
    for i in range(4):
        s = start + (i + 0.55) * width / 4
        box(a, s, 3.75, 0.36, 1.45, 0.14, "Steel")
        if i != (2 if d > 0 else 1):
            box(a, s, 3.67, 0.24, 1.32, 0.036, "AgedTube")
            area((a, s, 3.61), 128, 0.24, 1.32, (1, 0.81, 0.58))
        if i < 3:
            for k in range(2):
                box(x + 2.27 * d, s + k * 0.9, 1.98, 0.1, 0.81, 2.58, "Milk")
                box(x + 2.21 * d, s + k * 0.9, 1.9, 0.04, 0.68, 2.39, "Petrol" if i == 1 else "Bone")
                for z in (1.63, 1.86):
                    s0 = s + k * 0.9 + 0.21
                    rod((x + 2.16 * d, s0, z), (x + 2.21 * d, s0, z), 0.015)
                rod(
                    (x + 2.16 * d, s + k * 0.9 + 0.21, 1.61),
                    (x + 2.16 * d, s + k * 0.9 + 0.21, 1.88),
                    0.021,
                )
    for j in range(2):
        b = x + d * (1.89 + 0.19 * j)
        rod((b, start, 3.48), (b, end, 3.48), 0.071, "Steel" if j else "Petrol")
        for i in range(7):
            s = start + (i + 0.5) * width / 7
            rod((b, s, 3.48), (b, s + 0.09, 3.48), 0.087, "Chrome")
            rod((b, s, 3.48), (b, s, 3.83), 0.014)
    # A projecting blade at the first opening.
    blade(x - d * 1.33, start + 0.61, 3.16, sign, 2.64)
    # Bolt to the head of the opening. Do not load the wired glass.
    for offset in (0.42, 2.24):
        hanger(x - d * offset, start + 0.61, 3.5, h, 0.045)
    box(x - d * 1.33, start + 0.61, 3.54, 2.55, 0.19, 0.09, "Steel")


def blade(x, y, z, text, w):
    box(x, y, z, w, 0.23, 0.74, "Petrol", 0.045)
    box(x, y - 0.119, z, w - 0.09, 0.023, 0.63, "Exit")
    label(x, y - 0.14, z, text, 0.3, "Coal")
    area((x, y - 0.16, z), 46, w - 0.1, 0.56, (1, 0.87, 0.63), (0, -1, 0))


def scoreboard():
    s = 65.5
    x = -5.52
    for i in (-1, 1):
        hanger(x + i * 1.79, s, 3.78, 4.56, 0.055)
    box(x, s, 2.64, 4.94, 0.34, 2.36, "Petrol", 0.063)
    box(x, s - 0.18, 2.64, 4.73, 0.08, 2.17, "Rubber")
    label(x, s - 0.23, 3.44, "LANE       /       ELAPSED", 0.247, "Bone")
    for j, t in enumerate(("04       01 : 13 . 9", "05       00 : 00 . 0")):
        label(x, s - 0.235, 2.85 - j * 0.71, t, 0.49, "Exit" if not j else "Go")
        box(x, s - 0.223, 3.21 - j * 0.71, 4.52, 0.02, 0.018, "Steel")
    area((x, s - 0.26, 2.85), 86, 4.33, 0.51, (1, 0.63, 0.27), (0, -1, -0.5))


def booth():
    y = 19
    # The slab bears on a continuous tiled caisson. wall() carries it
    # through the trough and exports its footprint to the fluid and swimmer.
    wall(6.64, y, 0.345, 4.04, 4.9, 0.69, "Porcelain")
    box(6.64, y, 0.615, 4.09, 4.96, 0.105, "Petrol")
    for s in (16.72, 21.28):
        box(4.597, s, 0.544, 0.058, 0.2, 0.26, "Steel")
        for z in (0.46, 0.61):
            rod((4.58, s, z), (4.55, s, z), 0.027, "Chrome", 6)
    wall(6.64, y, 0.84, 4.15, 5, 0.32, "Terrazzo")
    wall(6.64, y, 3.7, 4.15, 5, 0.2, "Milk")
    for s in (16.56, 21.44):
        wall(6.64, s, 2.27, 4.15, 0.12, 2.66, "Petrol")
        box(4.62, s, 2.28, 0.14, 0.16, 2.62, "Steel")
    wall(4.68, y, 1.13, 0.2, 4.85, 0.26, "Lane")
    box(4.66, y, 1.26, 0.41, 4.84, 0.07, "Milk")
    marker("wired", 4.68, y, 2.44, span=4.84, rise=2.32, side=1, floor=0.0)
    for s in (17.5, 19.9):
        box(4.68, s, 2.44, 0.08, 0.052, 2.32, "Steel")
    box(6.22, 16.49, 2.98, 2.45, 0.12, 0.54, "Steel")
    blade(6.22, 16.45, 2.98, "OFFICE", 2.68)
    # Writing desk with a deep CRT, vents, keyboard and a stack of forms.
    box(5.43, y, 1.8, 1.14, 3.45, 0.09, "Bone")
    for s in (17.56, 20.45):
        box(5.42, s, 1.38, 1, 0.42, 0.76, "Steel")
    box(5.36, 19.54, 1.9, 0.38, 0.41, 0.115, "Rubber")
    box(5.36, 19.54, 2.2, 0.55, 0.64, 0.51, "Bone", 0.06, seg=4)
    box(5.65, 19.54, 2.22, 0.054, 0.54, 0.39, "Coal", 0.025)
    box(5.05, 19.54, 2.2, 0.18, 0.41, 0.32, "Bone", 0.06, seg=4)
    for j in range(7):
        box(4.952, 19.41 + j * 0.045, 2.22, 0.021, 0.014, 0.16, "Steel")
    box(5.85, 19.53, 1.875, 0.19, 0.62, 0.054, "Coal")
    for i in range(5):
        box(5.53, 18.47 + i * 0.012, 1.85 + i * 0.01, 0.34, 0.29, 0.01, "Milk")
    for i in range(5):
        angle = i * 2 * pi / 5
        p = (6.71 + 0.36 * cos(angle), 18.9 + 0.36 * sin(angle), 1.09)
        rod((6.71, 18.9, 1.12), p, 0.029)
        rod(p, (p[0], p[1], 1.0), 0.047, "Rubber")
    rod((6.71, 18.9, 1.09), (6.71, 18.9, 1.44), 0.057)
    box(6.71, 18.9, 1.46, 0.61, 0.62, 0.13, "Coal", 0.06, seg=4)
    box(6.99, 18.9, 1.87, 0.12, 0.59, 0.79, "Coal", 0.06, seg=4)
    rod((5.32, 18, 1.84), (5.32, 18, 1.88), 0.122, "Petrol", 24)
    for a, b in [((5.32, 18, 1.85), (5.17, 18, 2.38)), ((5.17, 18, 2.38), (5.51, 18, 2.59))]:
        rod(a, b, 0.026, "Chrome")
    rod((5.51, 18, 2.59), (5.51, 18, 2.44), 0.18, "Petrol", 24)
    rod((5.51, 18, 2.44), (5.51, 18, 2.41), 0.17, "Exit", 24)
    area((5.51, 18, 2.39), 41, 0.32, 0.32, (1, 0.67, 0.32))
    box(6.14, 19.8, 3.565, 0.25, 1.48, 0.07, "AgedTube")
    area((6.14, 19.8, 3.45), 125, 0.25, 1.48)


def stairs():
    # An open stairwell cut into the spectator gallery.
    wall(8.1, 22, 0.315, 1.8, 4, 0.21, "Lane")
    for s in (20, 24):
        wall(12.21, s, 3.46, 6.18, 0.2, 6.3, "Terrazzo")
    wall(15.2, 22, 3.46, 0.2, 4, 6.3, "Coal")
    wall(12.12, 22, 6.52, 6.15, 4, 0.2, "Coal")
    for i in range(18):
        x = 9.16 + i * 0.32
        z = 0.59 + i * 0.17
        wall(x, 22, z - 0.12, 0.32, 3.82, 0.24, "Lane")
        box(x - 0.139, 22, z, 0.04, 3.82, 0.019, "Milk")
        if i % 3 == 0:
            rod((x, 22, z), (x, 22, z + 0.98), 0.033)
            for s in (20.12, 23.88):
                box(x, s, z + 0.24, 0.17, 0.06, 0.09, "Exit")
                area(
                    (x, s + (0.055 if s < 22 else -0.055), z + 0.24),
                    9,
                    0.17,
                    0.09,
                    (1, 0.65, 0.33),
                    (0, 22 - s, -1),
                )
    rod((9.05, 22, 1.52), (14.63, 22, 4.49), 0.048, "Steel")
    blade(7.73, 20.34, 4.03, "C", 2.65)
    for x in (6.7, 8.76):
        hanger(x, 20.34, 4.36, 6.45, 0.047)
    # Carry the first tread into the existing landing, and the top step
    # all the way to the rear wall rather than leaving an open slot.
    wall(14.94, 22, 3.36, 0.46, 3.82, 0.24, "Lane")
    for s in (21, 23):
        rod((8.9, s, 0.18), (14.94, s, 3.38), 0.112, "Petrol", 16)


def dial(x, y, z, r, clock):
    rod((x, y, z), (x, y - 0.22, z), r, "Petrol", 64)
    rod((x, y - 0.22, z), (x, y - 0.25, z), r * 0.92, "Bone", 64)
    for i in range(60):
        a = i * pi / 30

        def point(t):
            return x + r * t * sin(a), y - 0.252, z + r * t * cos(a)

        rod(
            point(0.69 if i % 5 == 0 else 0.79),
            point(0.86),
            r * (0.021 if i % 5 == 0 else 0.009),
            "Coal",
            8,
        )
    for dx, dz, m in [(0.29, 0.44, "Coal"), (-0.69, -0.19, "Ring")]:
        rod((x, y - 0.3, z), (x + dx * r, y - 0.3, z + dz * r), 0.031 * r, m)
    rod((x, y - 0.23, z), (x, y - 0.38, z), r * 0.084, "Steel")
    for d in (-1, 1):
        box(x + d * 0.36 * r, y - 0.22, z + r * 0.948, 0.056, 0.35, r * 0.13, "Steel")
    box(x, y - 0.42, z + r, 1.54 * r, 0.35, 0.13, "Steel")
    box(x, y - 0.45, z + r - 0.072, 1.38 * r, 0.21, 0.046, "AgedTube")
    area((x, y - 0.46, z + r - 0.12), 117, 1.4 * r, 0.24, (1, 0.84, 0.58), (0, 0.16, -1))
    if clock:
        label(x, y - 0.27, z - r * 0.43, "QUARTZ", 0.124, "Petrol")
    else:
        label(x, y - 0.27, z - r * 0.46, "BAR", 0.16, "Coal")


def build():
    if room == 3:
        dial(4.1, 22.7, 3.86, 1.55, True)
        for x in (3.49, 4.71):
            hanger(x, 22.63, 5.18, 6.24, 0.059)
    elif room == 4:
        # A four-storey enamel call tower with one landing lit.
        box(-6.12, 25, 8, 2.54, 0.36, 13.02, "Petrol")
        for i in range(4):
            z = 3.85 + 3 * i
            box(-6.12, 24.78, z, 2.28, 0.11, 2.72, "Coal")
            label(-6.12, 24.71, z, str(i + 1), 2.53, "Exit" if i == 2 else "Bone")
            # Rear spine bolted to the fascia of each gallery slab.
            box(-7.33, 25.31, z - 0.57, 0.14, 0.62, 0.39, "Steel")
            box(-6.24, 25.27, z - 0.57, 2.24, 0.24, 0.18, "Petrol")
            rod((-7.36, 25.29, z - 0.57), (-5.21, 25.29, z + 0.67), 0.066, "Steel")
        for x in (-7.14, -5.12):
            hanger(x, 25, 14.42, 16.6, 0.072)
        area((-6.12, 24.64, 9.85), 162, 1.22, 2, (1, 0.74, 0.4), (0, -1, -0.14))
    elif room == 5:
        for x, r in ((-3.31, 1.02), (-5, 0.55)):
            hanger(x, 18.96, 2.82, 4.85, 0.105)
            dial(x, 19, 2.65, r, False)
        rod((-5, 19, 3.31), (-3.31, 19, 3.31), 0.11, "Steel")
    elif room == 6:
        booth()
    elif room == 7:
        # Linen chute over the gap in the lockers.
        box(5.13, 20, 2.39, 3.15, 1.72, 3.68, "Petrol")
        for side in (-1, 1):
            bearer(3.55, 8.68, 20 + side * 0.67, 0.55)
        box(4.67, 19.135, 3.92, 2.15, 0.19, 0.43, "Steel")
        for i in range(3):
            x = 4.18 + i * 0.95
            box(x, 19.12, 2.21, 0.87, 0.12, 2.76, "Bone")
            box(x, 19.04, 2.64, 0.72, 0.12, 0.51, "Rubber")
            box(x, 18.98, 2.4, 0.74, 0.32, 0.066, "Chrome")
            hanger(x, 20, 4.18, 5.26, 0.083)
        blade(4.67, 19, 3.92, "TOWELS", 3.28)
        label(3.53, 20, 2.98, "03", 0.82, "Milk", -pi / 2)
    elif room == 9:
        stairs()
    elif room == 10:
        for i in range(6):
            z = 1.35 + 0.81 * i
            box(-5.41, 21.1, z, 1.37, 0.26, 0.8, "Milk" if i % 2 else "Ring")
            label(-5.4, 20.95, z, str(i * 50).zfill(3), 0.46, "Coal")
            for j in range(5):
                box(-5.98, 20.95, z - 0.32 + j * 0.16, 0.19, 0.04, 0.032, "Coal")
        blade(-5.41, 21.1, 6.02, "cm", 1.59)
        box(-5.41, 20.81, 5.742, 1.46, 0.69, 0.094, "Steel")
        box(-5.41, 21.26, 3.62, 1.38, 0.115, 5.41, "Petrol")
        box(-5.41, 20.69, 5.67, 1.36, 0.48, 0.06, "AgedTube")
        area((-5.41, 20.64, 5.62), 152, 1.36, 0.47, (1, 0.85, 0.72), (0, 0.16, -1))
        for d in (-1, 1):
            hanger(-5.41 + d * 0.56, 21.1, 6.34, 8.2, 0.06)
            box(-5.41 + d * 0.698, 21.1, 3.19, 0.048, 0.39, 4.53, "Steel")
    elif room == 12:
        # Judges' balcony, vacant at all three stations.
        wall(6.22, 24, 7.67, 5.07, 5, 0.32, "Lane")
        for y in (22, 26):
            bearer(3.64, 9.99, y, 7.51)
            hanger(3.84, y, 7.17, 17.6, 0.098)
            rod((8.59, y, 4.13), (4.26, y, 7.32), 0.136, "Steel", 20)
            box(8.59, y, 3.97, 0.35, 0.44, 0.32, "Petrol")
        # Guard the exposed side and back of the gallery.
        for x in (3.77, 8.58):
            rod((x, 21.58, 8.87), (x, 26.4, 8.87), 0.046)
            for s in (21.58, 23.99, 26.4):
                rod((x, s, 7.8), (x, s, 8.87), 0.036)
        rod((3.77, 26.4, 8.87), (8.58, 26.4, 8.87), 0.046)
        for i in range(3):
            x = 4.46 + 1.42 * i
            box(x, 22.63, 8.29, 1.34, 0.53, 0.92, "Milk")
            box(x, 22.62, 8.77, 1.41, 0.62, 0.065, "Petrol")
            box(x, 23.52, 8.11, 0.43, 0.49, 0.57, "Steel")
            box(x, 23.8, 8.57, 0.093 + 0.44, 0.1, 0.66, "Petrol")
            label(x, 22.34, 8.32, "0" + str(i + 1), 0.44, "Coal")
        blade(5.91, 22, 10.86, "J U D G E S", 4.46)
        box(5.91, 22.118, 10.86, 4.31, 0.137, 0.6, "Steel")
        hanger(7.95, 22, 11.17, 17.6, 0.052)
        box(5.91, 22, 10.45, 3.95, 0.2, 0.08, "Tube")
        area((5.91, 22, 10.39), 275, 3.96, 0.2)
