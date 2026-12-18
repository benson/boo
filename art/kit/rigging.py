"""Drop rods and rolled steel trays. All elevations are absolute metres."""


def sling(box, rod, x, y, width, floor, roof):
    # A shallow I section, rubber bearing strip and two pinned drop rods.
    for dz, h, l, m in [
        (-0.045, 0.06, 0.05, "Petrol"),
        (-0.084, 0.022, 0.143, "Steel"),
        (-0.01, 0.025, 0.135, "Coal"),
    ]:
        box(x, y, floor + dz, width + 0.28, l, h, m, 0.004)
    for side in [-1, 1]:
        a = x + side * (width / 2 + 0.081)

        def stem(z, end, r, mat, n=10, a=a):
            rod((a, y, z), (a, y, end), r, mat, n)

        box(a, y, roof - 0.028, 0.24, 0.21, 0.064, "Steel")
        stem(roof - 0.105, roof - 0.048, 0.069, "Coal")
        stem(floor, roof - 0.094, 0.019, "Steel")
        stem(floor - 0.102, floor + 0.084, 0.047, "Chrome", 6)
        stem(floor + 0.08, floor + 0.29, 0.034, "Petrol")
        stem(floor + 0.285, floor + 0.313, 0.038, "Steel")
        for d in [-1, 1]:
            rod((a + d * 0.084, y, roof - 0.081), (a + d * 0.084, y, roof - 0.053), 0.019, "Chrome", 6)
        for dz, m in [(0.128, "Pink"), (0.155, "Bone"), (0.267, "Coal")]:
            stem(floor + dz, floor + dz + 0.014, 0.035, m)
        stem(floor + 0.33, floor + 0.49, 0.031, "Chrome", 6)
        stem(floor + 0.49, floor + 0.508, 0.034, "Coal", 6)
        rod((a, y - 0.088, floor - 0.043), (a, y + 0.088, floor - 0.043), 0.022, "Chrome", 6)


def span(box, x, y, z, width, l=0.125, mat="Petrol"):
    box(x, y, z, width, 0.062, l, mat, 0.006)
    for sign in [-1, 1]:
        box(x, y, z + sign * (l / 2 - 0.009), width, 0.166, 0.018, "Steel", 0.004)
