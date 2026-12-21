"""Twin rotomoulded floats with a through-bolted aluminium cross frame.
Coordinates are in hall metres. Export the waterplane dimensions alongside
the standing surfaces so the solver works on the actual pair of hulls.
"""

from lido_kit import box, rod, pipe, moving, room


def hull(obj, slot, x, y, width, length, draft, beam, cap):
    offset = width / 2 - beam / 2
    obj["dock"] = slot
    obj["waterplane"] = [x, y, width, length, draft, beam, cap]
    with moving(-slot):
        for side in (-1, 1):
            a = x + side * offset
            # Sealed foam cores, equatorial moulding seam, wear runners.
            box(a, y, (cap - draft) / 2, beam, length, cap + draft, "Petrol", 0.067, seg=3)
            box(a, y, cap * 0.46, beam + 0.022, length + 0.022, 0.047, "Milk", 0.015)
            box(a, y, -draft + 0.009, beam * 0.62, length - 0.17, 0.036, "Coal")
            for d in (-1, 1):
                b = y + d * (length / 2 - 0.21)
                box(a, b, cap + 0.036, beam - 0.09, 0.175, 0.078, "Steel")
                # Rubber corner fender with two stainless retaining straps.
                edge = x + side * width / 2
                box(edge, b, cap - 0.036, 0.113, 0.389, 0.192, "Rubber", 0.049, seg=3)
                for k in (-1, 1):
                    box(edge, b + k * 0.112, cap - 0.036, 0.119, 0.029, 0.198, "Steel", 0.012)
        for d in (-1, 1):
            box(x, y + d * (length / 2 - 0.21), cap + 0.096, width - 0.12, 0.154, 0.085, "Steel")
    # Stagger the three lap-lane bridles. The longer central pair passes
    # underneath the outside pontoons. Both ends remain attached in motion.
    for side in (-1, 1):
        end = side * 8.76
        start = x + side * width / 2
        s = y + side * length * 0.22
        if room == 1 and side < 0:
            # Through the open arches run back to the tiled return wall.
            pier = round(s * 3 / 16) * 16 / 3
            if abs(s - pier) < 0.84:
                s = max(pier - 0.59, min(pier + 0.59, s))
                end = -6.69
            else:
                end = -10.77
            obj["portCleat"] = end
        if room == 2:
            s = y + x * 0.137 + side * 0.11
        z = cap * 0.58
        with moving(-slot):
            box(start, s, z, 0.077, 0.113, 0.14, "Steel")
            rod((start, s, z), (start + side * 0.092, s, z), 0.028, "Chrome", 8)
        with moving(0):
            box(end, s, 0.06, 0.17, 0.21, 0.24, "Steel")
            rod((end, s - 0.12, 0.06), (end, s + 0.12, 0.06), 0.035, "Chrome", 8)
        # Tag the two sides separately for pinning in the shared rig buffer.
        with moving(-(slot + (100 if side < 0 else 200))):
            sag = 0.9 if room == 2 and x * side <= 0 else 0.39
            path = []
            for j in range(13):
                t = j / 12
                path.append(
                    (start + (end - start) * t, s, z + (0.06 - z) * t - 4 * sag * t * (1 - t))
                )
            pipe(path, 0.014, "Coal", 6, (0, 1, 0), bevel=False)


def deck_top(x, y, top, w, l, colour):
    # Light textured GRP treads with drainage slots and a rolled contrast nosing.
    box(x, y, top - 0.16, w - 0.05, l - 0.05, 0.18, "Milk", 0.031, seg=2)
    box(x, y, top - 0.156, w, l, 0.058, colour)
    count = round(l / 0.216)
    pitch = (l - 0.146) / count
    for i in range(count):
        box(
            x,
            y + (i + 0.5 - count / 2) * pitch,
            top - 0.039,
            w - 0.092,
            pitch - 0.008,
            0.078,
            "Terrazzo",
            0.007,
        )
    for d in (-1, 1):
        box(x, y + d * (l / 2 - 0.039), top - 0.04, w, 0.078, 0.08, "Milk", 0.019, seg=2)
        box(x + d * (w / 2 - 0.022), y, top - 0.059, 0.045, l - 0.154, 0.115, "Steel")
        for k in (-1, 1):
            a, b = x + d * (w / 2 - 0.096), y + k * (l / 2 - 0.186)
            rod((a, b, top - 0.012), (a, b, top + 0.003), 0.023, "Steel", 8)


def trestle(x, y, w, l, bottom, top, beam):
    for side in (-1, 1):
        a = x + side * w
        for d in (-1, 1):
            b = y + d * l
            box(a, b, (top + bottom) / 2, beam, beam, top - bottom, "Steel")
            box(a, b, bottom + 0.046, beam + 0.09, beam + 0.09, 0.1, "Petrol")
            box(x, b, top - 0.051, 2 * w + 0.14, 0.145, 0.108, "Steel")
        rows = max(1, round((top - bottom) / 2.25))
        for j in range(rows):
            low = bottom + (top - bottom) * j / rows
            high = bottom + (top - bottom) * (j + 1) / rows
            for d in (-1, 1):
                rod(
                    (a + d * 0.018, y - d * l, low),
                    (a + d * 0.018, y + d * l, high),
                    0.029,
                    "Steel",
                    8,
                )
            box(a, y, high - 0.062, beam, 2 * l, 0.126, "Petrol")
