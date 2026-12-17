"""Black tide. Build studio geometry or resample its sections for the game."""

# Strand and patch callbacks are sampled synchronously inside their loops.
# ruff: noqa: B023
import sys
from collections import defaultdict
from math import cos, exp, pi, sin
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector as V
from mathutils import noise

root = Path(__file__).resolve().parents[2]
out = root / "art/previews/leviathan"
out.mkdir(exist_ok=True, parents=True)
cache = root / "art/turnstiles/build"
cache.mkdir(exist_ok=True)
lod = "lod" in sys.argv
draft = "draft" in sys.argv
rng = Random(713)
tau = 2 * pi
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for device in prefs.devices:
    device.use = device.type == "OPTIX"
scene.cycles.device = "GPU"
scene.cycles.max_bounces = 4
scene.cycles.samples = 12 if draft else 96
scene.cycles.use_denoising = True
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 52 if draft else 100
scene.view_settings.look = "AgX - Medium High Contrast"
scene.world = bpy.data.worlds.new("Slate")
scene.world.color = (0.008, 0.011, 0.018)
dermis = bpy.data.images.load(str(root / "public/assets/dermis.png"))
dermis.colorspace_settings.name = "Non-Color"
materials = {}


def material(name, c, r=0.38, sss=0, emit=0):
    m = bpy.data.materials.new(name)
    materials[name] = m
    m.use_nodes = True
    nodes = m.node_tree.nodes
    link = m.node_tree.links.new
    bs = nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = (*c, 1)
    bs.inputs["Roughness"].default_value = r
    bs.inputs["Subsurface Weight"].default_value = sss
    bs.inputs["Subsurface Scale"].default_value = 0.085
    if emit:
        bs.inputs["Emission Color"].default_value = (*c, 1)
        bs.inputs["Emission Strength"].default_value = emit
    if not lod and name not in ("Iris", "Jet"):
        coord = nodes.new("ShaderNodeTexCoord")

        def texture(scale):
            t = nodes.new("ShaderNodeTexNoise")
            t.inputs["Scale"].default_value = scale
            t.inputs["Detail"].default_value = 5
            link(coord.outputs["Object"], t.inputs[0])
            return t.outputs[0]

        ramp = nodes.new("ShaderNodeValToRGB")
        a, b = ramp.color_ramp.elements
        a.position = 0.31
        a.color = (*(k * 0.23 for k in c), 1)
        b.position = 0.71
        b.color = (*(k * 1.9 for k in c), 1)
        link(texture(1.75), ramp.inputs[0])
        link(ramp.outputs[0], bs.inputs[0])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Distance"].default_value = 0.049
        bump.inputs["Strength"].default_value = 0.56
        link(texture(19), bump.inputs["Height"])
        if name in ("Keel", "Hide", "Web"):
            tex = nodes.new("ShaderNodeTexImage")
            tex.image = dermis
            tex.projection = "BOX"
            tex.projection_blend = 0.32
            link(coord.outputs["Object"], tex.inputs[0])
            normal = nodes.new("ShaderNodeNormalMap")
            normal.space = "OBJECT"
            normal.inputs["Strength"].default_value = 0.32
            link(tex.outputs[0], normal.inputs["Color"])
            link(normal.outputs[0], bump.inputs["Normal"])
        link(bump.outputs[0], bs.inputs["Normal"])
    return m


material("Hide", (0.027, 0.046, 0.051), 0.4, 0.16)
material("Keel", (0.056, 0.074, 0.069), 0.35, 0.09)
material("Web", (0.038, 0.052, 0.059), 0.43, 0.23)
material("Gum", (0.156, 0.034, 0.038), 0.29, 0.32)
material("Throat", (0.044, 0.004, 0.009), 0.32, 0.23)
material("Ivory", (0.51, 0.375, 0.204), 0.3, 0.19)
material("Horn", (0.083, 0.069, 0.046), 0.38, 0.07)
material("Jet", (0.002, 0.001, 0.002), 0.14)
material("Iris", (0.74, 0.23, 0.024), 0.16, emit=0.46)
material("Scar", (0.19, 0.135, 0.104), 0.39, 0.12)
data = defaultdict(lambda: ([], []))


def mesh(rows, mat, loop=False):
    vertices, faces = data[mat]
    n = len(rows[0])
    start = len(vertices)
    for row in rows:
        vertices.extend(row)
    for j in range(len(rows) if loop else len(rows) - 1):
        a = start + n * j
        b = start + n * ((j + 1) % len(rows))
        for i in range(n):
            k = (i + 1) % n
            faces.append((a + i, a + k, b + k, b + i))


def ball(p, r, mat):
    n = 12 if lod else 28
    mesh(
        [
            [
                V(p) + V((r[0] * sin(a) * cos(b), r[1] * sin(a) * sin(b), r[2] * cos(a)))
                for b in (tau * i / n for i in range(n))
            ]
            for a in (0.001 + (pi - 0.002) * j / (n // 2) for j in range(n // 2 + 1))
        ],
        mat,
    )


def strand(fn, r, mat="Hide", steps=24, flat=1, closed=False):
    n = 6 if lod else 12
    steps = max(4, steps // 3) if lod else steps
    rows = []
    u = V((0, 1, 0))
    for i in range(steps + (not closed)):
        t = i / steps
        p = V(fn(t))
        w = (V(fn(min(t + 0.001, 1))) - V(fn(max(t - 0.001, 0)))).normalized()
        if abs(w.dot(u)) > 0.995:
            u = V((1, 0, 0))
        v = w.cross(u).normalized()
        u = v.cross(w)
        rad = r(t) if callable(r) else r
        rows.append([p + rad * (cos(a) * u + flat * sin(a) * v) for a in (tau * k / n for k in range(n))])
    mesh(rows, mat, closed)


def bez(points, r, mat="Hide", steps=24, flat=1):
    a, b, c, d = map(V, points)
    strand(
        lambda t: a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + d * t**3,
        r,
        mat,
        steps,
        flat,
    )


# Radial sections continue uninterrupted from the pharynx to the tail.
def lip(a):
    s, c = sin(a), cos(a)
    return V(
        (
            3.23 * s * (1 - 0.21 * c),
            -0.08 - 3.46 * abs(c) ** 1.63 - 0.32 * max(0, -c),
            -0.76 + 2.98 * c + 0.19 * cos(6 * a) * max(0, c) ** 3,
        )
    )


def trunk(y):
    t = max(0, y - 5)
    return V(
        (
            0.0012 * t**2.5 * sin(0.121 * t),
            y - 0.000119 * t**3,
            0.24 + 0.42 * sin(0.31 * y) - 0.30 * t + 0.004 * t * t + 1.6 * sin(0.2 * t),
        )
    )


def skin(a, y):
    s, c = sin(a), cos(a)
    w = 4.37 / (1 + (y / 12) ** 1.69) + 0.36 * exp(-(((y - 5) / 3) ** 2))
    h = 4.12 / (1 + (y / 14) ** 1.67)
    muscle = 0.093 * cos(6 * a + 0.22 * sin(y)) + 0.038 * cos(12 * a + 0.3 * y)
    fold = 0.048 * sin(3.3 * y + 2 * cos(a * 4)) ** 5
    keel = 0.23 * exp(-43 * (1 - c))
    f = 1 + muscle + fold + keel
    p = trunk(y) + V((s * w * f, 0, c * h * f))
    if y > 39:
        p = trunk(y) + (p - trunk(y)) * max(0.01, (49 - y) / 10)
    return p


def face(a, t):
    p = lip(a)
    q = skin(a, 3.6)
    d = V((sin(a), 0, cos(a)))
    return p.lerp(q, t) + sin(pi * t) * (d * (1.26 + 0.12 * cos(18 * a)) + V((0, -2.25, 0)))


def displace(p):
    amp = 0.033 if lod else 0.074
    return p + amp * noise.noise_vector(p * 2.65) + 0.022 * noise.noise_vector(p * 9)


def shell(fn, n, m, mat):
    mesh([[displace(fn(t / m, tau * i / n)) for i in range(n)] for t in range(m + 1)], mat)


n = 80 if lod else 320
shell(lambda t, a: face(a, t), n, 20 if lod else 114, "Hide")
shell(lambda t, a: skin(a, 3.6 + 45.4 * t), n, 88 if lod else 490, "Hide")


def palate(a, t):
    p = lip(a)
    k = (1 - t) ** 0.68 * (1 - 0.12 * sin(18 * t) ** 4 - 0.065 * sin(26 * a + 3 * t))
    return V((p.x * k, p.y + 6 * t, (p.z + 0.76) * k - 0.76))


shell(lambda t, a: palate(a, t), n, 22 if lod else 108, "Throat")
for j in range(3):
    strand(
        lambda t: lip(t * tau) + V((0.19 * j * sin(t * tau), j * 0.06, 0.19 * j * cos(t * tau))),
        lambda t: (0.177 + 0.024 * sin(58 * tau * t)) * (1 if j == 0 else 1.43),
        "Gum" if j == 0 else "Keel",
        192,
        closed=True,
    )
for j in range(2 if lod else 3):
    for i in range(68 - j * 6):
        a = tau * (i + rng.uniform(-0.27, 0.27)) / (68 - j * 6)
        p = palate(a, 0.018 + j * 0.067)
        d = V((-0.72 * sin(a), -0.14, -cos(a))).normalized()
        L = (
            (1.06 + 0.39 * cos(a * 12) + rng.uniform(-0.31, 0.31))
            * (1 - 0.19 * j)
            * (0.58 + 0.5 * abs(cos(a)))
        )
        if i % 7 == 0:
            L *= 1.38
        radius = 0.10 * L**0.55
        bez(
            [
                p - d * 0.21,
                p + d * L * 0.42 + V((0, -0.27, 0)),
                p + d * L * 0.84,
                p + d * L + V((0, 0.32, 0)),
            ],
            lambda t: radius * (1.01 - t) ** 0.81,
            "Ivory" if j < 2 else "Horn",
            14,
        )
        if not lod:
            ball(p, (radius * 1.38, 0.126, 0.165), "Gum")

# Hypertrophied brows with inset clusters of amber eyes.
for d in [-1, 1]:
    for j, (x, y, z, r) in enumerate(
        [(2.36, -2.87, 2.07, 0.53), (3.27, -2.03, 1.71, 0.33), (3.85, -1.15, 1.16, 0.21)]
    ):
        x *= d
        ball((x, y + 0.17, z), (r * 1.55, r * 1.45, r * 1.43), "Web")
        ball((x, y - 0.17 * r, z), (r * 1.1, r, r), "Jet")
        ball((x + d * r * 0.25, y - r * 0.917, z), (r * 0.49, r * 0.29, r * 0.48), "Iris")
        ball((x + d * r * 0.29, y - r * 1.19, z), (r * 0.16, r * 0.087, r * 0.43), "Jet")
        for side in [-1, 1]:
            strand(
                lambda t: (
                    x + d * r * 1.24 * cos(t * pi),
                    y - r * (0.52 + 0.29 * sin(pi * t)),
                    z + r * (side * 0.62 * sin(t * pi) + 0.39 * cos(t * pi)),
                ),
                lambda t: r * (0.14 + 0.23 * sin(t * pi)),
                "Keel",
                30,
            )
    for j in range(4):
        x = j * 0.24
        bez(
            [
                (d * (0.44 + x), -3.47, 2.6),
                (d * 2.6, -3.99 + x, 2.32 + x),
                (d * (3.46 + x), -2, 4.42 + x),
                (d * (4.2 + x), 2.43, 4.8 + x),
            ],
            lambda t: (0.09 + 0.52 * sin(pi * t) ** 0.78) * (1.01 - t) ** 0.58,
            "Keel" if j != 3 else "Horn",
            44,
        )
    for j in range(6):
        # Stacked opercula and exposed red gill slits
        y = 2.6 + j * 1.07
        for k in range(2):
            strand(
                lambda t: (
                    skin(d * (0.74 + 1.49 * t), y + 1.63 * sin(pi * t) + 0.3 * k) + V((d * 0.25, 0, 0))
                ),
                lambda t: (0.11 if k else 0.45) * sin(pi * t) ** 0.55,
                "Throat" if k else "Keel",
                46,
                1.66,
            )
    for i in range(5):
        p = lip(d * (2.78 + 0.076 * i))
        bez(
            [
                p,
                p + V((d * 0.8, -0.94, -0.67)),
                (d * (4 + i), -0.42, -4.9),
                (d * (4.7 + i), 4 + i, -6.4 - i),
            ],
            lambda t: 0.22 * (1 - t) ** 0.73,
            "Hide",
            49,
        )

    # Pectoral fins supported by swept, branching rays.
    for y, A in [(7, 13), (18, 6), (28, 4), (40, 5)]:

        def wing(t, u):
            p = skin(d * (1.66 + 0.32 * u), y + u * 3)
            return p + V(
                (
                    d * A * t * (1 - 0.61 * u),
                    A * t * (0.62 + u),
                    A * t * (0.26 - 0.72 * u + 0.2 * sin(5 * t)),
                )
            )

        mesh(
            [
                [
                    wing(t, u) + V((0, 0, z * (0.033 + 0.15 * (1 - t))))
                    for z in [-1, 1]
                    for u in (j / 32 for j in (range(33) if z == 1 else reversed(range(33))))
                ]
                for t in (i / 30 for i in range(31))
            ],
            "Web",
        )
        for i in range(13):
            strand(
                lambda t: wing(t, i / 12),
                lambda t: (0.63 if i == 0 else 0.19) * (1 - t) ** 0.66,
                "Keel",
                36,
            )
    for j in range(4):

        def barb(t):
            return (
                d * (3 + (0.96 + 0.31 * j) * t * 11 + 2.2 * sin(8 * t + j) * t),
                0.8 + 28 * t + 0.9 * j,
                -1.5 - j * 0.6 - (2 + j) * sin(pi * t) + 3 * t * sin(11 * t + j),
            )

        strand(barb, lambda t: 0.422 * (1 - t) ** 0.87 * (1 + 0.05 * cos(138 * t)), "Hide", 122)
        if not lod:
            for i in range(38):
                t = i / 50
                ball(
                    V(barb(t)) + V((0, 0, -0.36 * (1 - t))), (0.15 * (1 - t), 0.23, 0.13 * (1 - t)), "Horn"
                )
    for j in range(5):
        strand(
            lambda t: skin(d * (0.35 + 0.126 * j + 0.056 * sin(16 * t)), 4.3 + t * 31),
            lambda t: 0.245 * sin(pi * t) ** 0.5,
            "Keel",
            104,
        )
for i in range(34):
    y = 3.6 + i * 1.15
    p = skin(0, y)
    h = (2.32 + 0.81 * cos(i * 0.42)) * rng.uniform(0.49, 1.18) * exp(-i * 0.044)
    bez(
        [p - V((0, 0, 0.6)), p + V((0, 0.26, h)), p + V((0, 1.34, h)), p + V((0, 2.38, 1.35 * h))],
        lambda t: 0.66 * (1 - t) ** 1.5,
        "Keel",
        27,
        0.48,
    )


# Armour follows the changing planes of the skull rather than a sphere.
def armour(surface, a, t):
    center = surface(a, t)
    f = (surface(a + 0.01, t) - center).normalized()
    w = (surface(a, t + 0.001) - center).normalized()
    normal = f.cross(w).normalized()
    if normal.dot(V((sin(a), 0, cos(a)))) < 0:
        normal = -normal
    return center, f, w, normal


def scute(frame, size):
    p, u, v, n = frame
    rows = []
    count = 5 if lod else 12
    for z, r in [(-0.39, 0.53), (0.04, 1), (0.28, 0.68), (0.49, 0.03)]:
        rows.append(
            [
                p + size * (u * r * cos(b) * 0.65 + v * (r * sin(b) + z * 1.62) + n * z)
                for b in (k * tau / count for k in range(count))
            ]
        )
    mesh(rows, "Keel")


for d in (-1, 1):
    for j in range(8):
        for k in range(12):
            a = d * (0.73 + 0.137 * k + 0.044 * (j % 2))
            t = 0.15 + 0.092 * j
            scute(armour(face, a, t), rng.uniform(0.23, 0.53))
    for j in range(52):
        for k in range(9):
            if lod and (j % 2 or k % 2):
                continue
            y = 4 + 0.49 * j
            a = d * (0.26 + 0.18 * k + 0.075 * (j % 2))
            scute(armour(skin, a, y), rng.uniform(0.35, 0.58) * (1.35 if lod else 1) * (1 - 0.009 * j))
    for j in range(9):
        a = d * (0.74 + j * 0.15)
        bez(
            [
                face(a, 0.41),
                face(a, 0.57) + V((d * 1, 0, 0.1)),
                face(a, 0.85) + V((d * 1, 0.15, 0.1)),
                skin(a, 5 + j * 0.09) + V((d * 1.6, -1, 0.51)),
            ],
            lambda t: 0.29 * sin(t * pi) ** 0.64,
            "Keel",
            39,
        )
    for j in range(8):
        bez(
            [
                (d * (0.62 + 0.09 * j), -3.43, 2.42 + 0.024 * j),
                (d * 2.5, -3.77 + j * 0.08, 2.46 + j * 0.11),
                (d * 3.73, -1.86, 3.81 + j * 0.11),
                (d * (4.25 + j * 0.16), 1 + j * 0.43, 4.21 + j * 0.24),
            ],
            lambda t: 0.162 * sin(t * pi) ** 0.5,
            "Horn",
            42,
        )
    # Splintered scars along one side of the muzzle.
    for j in range(3 if d < 0 else 1):
        strand(
            lambda t: (
                face(d * (1.37 + 0.46 * t + 0.076 * j), 0.156 + t * 0.46)
                + V((d * 0.265, -0.16, 0.056 * sin(36 * t)))
            ),
            lambda t: 0.066 * sin(pi * t) ** 0.45,
            "Scar",
            36,
        )
    for j in range(6):
        a = d * rng.uniform(0.77, 2.38)
        t = rng.uniform(0.27, 0.81)
        for k in range(5 if lod else 25):
            p, u, v, n = armour(face, a + rng.gauss(0, 0.061), t + rng.gauss(0, 0.038))
            radius = rng.uniform(0.042, 0.162)
            rows = []
            for z, r in [(-1, 1.24), (0.38, 1), (0.91, 0.68), (1.02, 0.41), (0.22, 0.02)]:
                rows.append(
                    [
                        p + radius * (n * z + (cos(b) * u + sin(b) * v) * r * (1 + 0.13 * cos(6 * b)))
                        for b in (i * tau / 12 for i in range(12))
                    ]
                )
            mesh(rows, "Scar")


def assemble():
    import bmesh

    for name, (verts, faces) in data.items():
        m = bpy.data.meshes.new(name)
        m.from_pydata(verts, [], faces)
        bm = bmesh.new()
        bm.from_mesh(m)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        for f in bm.faces:
            f.smooth = True
        bm.to_mesh(m)
        bm.free()
        m.materials.append(materials[name])
        obj = bpy.data.objects.new(name, m)
        scene.collection.objects.link(obj)


assemble()


def light(pos, target, power, size, color):
    l = bpy.data.lights.new("Bank", "AREA")
    l.energy = power
    l.shape = "DISK"
    l.size = size
    l.color = color
    obj = bpy.data.objects.new("Bank", l)
    scene.collection.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = (V(target) - V(pos)).to_track_quat("-Z", "Y").to_euler()
    return obj


bpy.ops.object.camera_add()
cam = scene.camera = bpy.context.object


def shot(key, pos, target, lens):
    cam.location = pos
    cam.rotation_euler = (V(target) - V(pos)).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    scene.render.filepath = str((cache if draft else out) / (key + ".png"))
    bpy.ops.render.render(write_still=True)


def studio():
    light((-9, -9, 12), (0, 1, 0), 3400, 7, (0.74, 0.92, 1))
    light((7, 8, 9), (0, 2, 1), 6200, 7, (0.29, 0.74, 1))
    light((6, -10, -1), (0, 1, 0), 640, 5, (1, 0.53, 0.29))
    light((-9, 21, 12), (0, 24, -2), 10500, 12, (0.37, 0.75, 1))
    light((-7, 4, -7), (0, 4, 0), 2200, 6, (0.25, 0.64, 0.68))
    shot("creature-maw", (2, -21, 1.3), (0, 0, 0.23), 29)
    shot("creature-flank", (-20, -16, 6), (-1, 4, 0), 28)
    shot("creature-spine", (46, -12, 28), (0, 16, -1), 35)


def sea(far=False):
    # Light entering through a rippled interface. An anisotropic volume
    # catches the shafts between the occluders and camera.
    height = 7 if far else 12
    bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 65 if far else 0, 0 if far else -38))
    vol = bpy.context.object
    vol.scale = (330, 72, 330) if far else (100, 100, 50)
    m = bpy.data.materials.new("Suspension")
    vol.data.materials.append(m)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    nodes.remove(nodes["Principled BSDF"])
    scatter = nodes.new("ShaderNodeVolumeScatter")
    scatter.inputs["Density"].default_value = 0.012 if far else 0.037
    scatter.inputs["Color"].default_value = (0.064, 0.43, 0.59, 1)
    scatter.inputs["Anisotropy"].default_value = 0.48
    m.node_tree.links.new(scatter.outputs[0], nodes["Material Output"].inputs["Volume"])
    scene.world.color = (0.002, 0.025, 0.042)
    for j in range(12):
        x = rng.uniform(-19, 19)
        z = rng.uniform(-13, 9)
        pos = (x, -height, z) if far else (x, z, height)
        obj = light(
            pos,
            (x + 3, 8, 0),
            rng.uniform(650, 3100) if far else rng.uniform(300, 1320),
            1,
            (0.43, 0.91, 1),
        )
        obj.data.shape = "RECTANGLE"
        obj.data.size = 1.35 if far else 0.58
        obj.data.size_y = 5
        obj.data.spread = 1.05 if far else 0.24
    if far:
        light((18, 6, 12), (0, 18, 0), 14500, 12, (0.14, 0.56, 0.74))
        light((-14, 19, -20), (0, 22, 0), 22000, 17, (0.13, 0.58, 0.84))
    else:
        light((-6, -10, 3), (0, 2, 0), 2200, 7, (0.43, 0.86, 1))
        light((6, 12, 6), (0, 8, 0), 9600, 7, (0.22, 0.78, 1))
        shot("creature-submerged", (-6, -20, -3), (0, 3, 1), 29)


def offshore():
    from mathutils import Matrix

    # A sculpt unit is 24 m. Bring the actual shell into the same frame,
    # with game up pointing towards the leading edge of the jaws.
    bpy.ops.import_scene.gltf(filepath=str(cache / "turnstiles.glb"))
    for obj in bpy.context.selected_objects:
        if obj.parent is None:
            obj.matrix_world = (
                Matrix.Translation((0, -7, 0))
                @ Matrix.Rotation(pi / 2, 4, "X")
                @ Matrix.Scale(1 / 24, 4)
                @ Matrix.Translation((0, -16, 0))
                @ obj.matrix_world
            )
    light((1, -6.2, 1), (0, -7, 0), 12, 0.8, (1, 0.74, 0.36))
    for x in [-0.33, 0.33]:
        light((x, -6.91, 0), (x, -6, 0), 3, 0.2, (0.58, 0.93, 1))
    # Underside of the wind-rippled sea. Keep a hole above the lens of water.
    bpy.ops.mesh.primitive_grid_add(
        x_subdivisions=320, y_subdivisions=320, size=570, location=(0, -7.21, 0), rotation=(pi / 2, 0, 0)
    )
    surface = bpy.context.object
    for v in surface.data.vertices:
        v.co.z = 0.11 * noise.noise(v.co * 0.76) + 0.027 * noise.noise(v.co * 3.2)
    surface.data.materials.append(material("Surface", (0.049, 0.27, 0.32), 0.17, emit=0.28))
    for f in surface.data.polygons:
        f.use_smooth = True
    # Extinguish the far edge of the illuminated surface.
    nodes = surface.active_material.node_tree.nodes
    links = surface.active_material.node_tree.links
    falloff = nodes.new("ShaderNodeMapRange")
    falloff.inputs[1].default_value = 66
    falloff.inputs[2].default_value = 210
    falloff.inputs[3].default_value = 0.28
    falloff.inputs[4].default_value = 0.01
    links.new(nodes.new("ShaderNodeCameraData").outputs["View Distance"], falloff.inputs[0])
    links.new(falloff.outputs[0], nodes["Principled BSDF"].inputs["Emission Strength"])
    # Suspended detritus gives the viewpoints a common scale cue.
    vv = []
    ff = []
    for i in range(6300):
        p = V((rng.uniform(-12, 69), rng.uniform(-6.9, 43), rng.uniform(-19, 28)))
        r = rng.uniform(0.005, 0.026)
        vv.extend([p + V(v) * r for v in [(1, 0, 0), (0, 1.5, 0), (0, 0, 1), (-1, -1, -1)]])
        ff.extend([tuple(i * 4 + j for j in f) for f in [(0, 1, 2), (1, 0, 3), (2, 1, 3), (0, 2, 3)]])
    snow = bpy.data.meshes.new("Snow")
    snow.from_pydata(vv, [], ff)
    snow.materials.append(material("Plankton", (0.18, 0.37, 0.41), 0.42, emit=0.23))
    scene.collection.objects.link(bpy.data.objects.new("Snow", snow))
    for name, pos, target, lens in [
        ("scale-ocean", (74, 3, 29), (0, 15, -3), 27),
        ("scale-waterline", (12, -3.1, 5), (0, -3.8, 0), 30),
    ]:
        cam.location = pos
        forward = (V(target) - V(pos)).normalized()
        right = forward.cross(V((0, -1, 0))).normalized()
        cam.rotation_euler = Matrix([right, right.cross(forward), -forward]).transposed().to_euler()
        cam.data.lens = lens
        cam.data.clip_end = 1600
        scene.render.filepath = str((cache if draft else out) / (name + ".png"))
        bpy.ops.render.render(write_still=True)


if lod:
    bpy.ops.export_scene.gltf(
        filepath=str(root / "public/assets/leviathan.glb"),
        export_format="GLB",
        export_cameras=False,
        export_lights=False,
        export_image_format="NONE",
    )
elif "scale" in sys.argv:
    sea(True)
    offshore()
elif "water" in sys.argv:
    sea()
else:
    studio()
    for o in list(scene.objects):
        if o.type == "LIGHT":
            bpy.data.objects.remove(o, do_unlink=True)
    sea()
