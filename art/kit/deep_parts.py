"""Deep End fixtures, local front faces -Y."""

from studio import D, TAU, box, cos, hoop, label, piece, post, rod, sin


@piece(
    58,
    "Surge gauge",
    "Count eight seconds between crests. The pink band marks the last surge.",
    angle=18,
)
def gauge(t):
    box(0, 0, 1.24, 0.53, 0.14, 2.48, "teal", 0.045)
    box(0, -0.073, 1.24, 0.46, 0.044, 2.41, "chalk")
    for i in range(22):
        z = 0.14 + i * 0.1
        box(-0.166 if i % 5 else -0.11, -0.101, z, 0.106 if i % 5 else 0.218, 0.016, 0.022, "navy")
        if i % 5 == 0:
            label(0.113, -0.104, z, str(i // 5), 0.132, "navy")
    for z, m in [(0.78, "iris"), (1.06, "pink")]:
        box(0, -0.115, z, 0.53, 0.031, 0.076, m)
    for d in D:
        post(d * 0.291, 0, 0.14, 2.23, 0.026)
        for z in (0.15, 2.37):
            rod((d * 0.24, 0, z), (d * 0.33, 0, z), 0.052, "steel")
    box(0, 0, 0.048, 0.84, 0.43, 0.095, "steel", 0.04)


@piece(
    59,
    "Pool floodlight",
    "Read the ledge above the recessed lens before the next bank goes out.",
    angle=28,
)
def lens(t):
    for y, r, m in [(0, 0.375, "steel"), (-0.053, 0.32, "navy"), (-0.11, 0.283, "ice")]:
        rod((0, y + 0.12, 0.38), (0, y - 0.026, 0.38), r, m, 40)
    hoop(0, -0.145, 0.38, 0.282, 0.017, "chrome", True)
    for i in range(8):
        a = i * TAU / 8
        x, z = 0.343 * sin(a), 0.38 + 0.343 * cos(a)
        rod((x, -0.025, z), (x, -0.043, z), 0.018, "chrome", 6)
    for j in range(-2, 3):
        x = 0.094 * j
        z = (0.29**2 - x**2) ** 0.5
        post(x, -0.158, 0.38 - z, 2 * z, 0.009, "steel", 8)
