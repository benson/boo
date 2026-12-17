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
near = "near" in sys.argv
lod = "lod" in sys.argv or near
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
dermis.alpha_mode = "CHANNEL_PACKED"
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
    if name not in ("Iris", "Eye"):
        bs.inputs["Specular IOR Level"].default_value = 0.21
    if emit:
        bs.inputs["Emission Color"].default_value = (*c, 1)
        bs.inputs["Emission Strength"].default_value = emit
    if not lod and name not in ("Iris", "Eye"):
        coord = nodes.new("ShaderNodeTexCoord")

        def texture(scale):
            t = nodes.new("ShaderNodeTexNoise")
            t.inputs["Scale"].default_value = scale
            t.inputs["Detail"].default_value = 5
            link(coord.outputs["Object"], t.inputs[0])
            return t.outputs[0]

        ramp = nodes.new("ShaderNodeValToRGB")
        a, b = ramp.color_ramp.elements
        a.position = 0.35
        a.color = (*(k * 0.23 for k in c), 1)
        b.position = 0.674
        b.color = (*(k * 1.9 for k in c), 1)
        link(texture(1.75), ramp.inputs[0])
        link(ramp.outputs[0], bs.inputs[0])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Distance"].default_value = 0.081
        bump.inputs["Strength"].default_value = 0.56
        link(texture(19), bump.inputs["Height"])
        if name in ("Fold", "Hide", "Mantle", "Arm"):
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


material("Hide", (0.017, 0.023, 0.026), 0.69, 0.08)
material("Fold", (0.034, 0.043, 0.045), 0.64, 0.12)
material("Mantle", (0.023, 0.029, 0.033), 0.72, 0.1)
material("Arm", (0.037, 0.046, 0.052), 0.58, 0.16)
material("Sucker", (0.098, 0.086, 0.075), 0.57, 0.08)
material("Eye", (0.0012, 0.0026, 0.0031), 0.114)
material("Iris", (0.026, 0.027, 0.02), 0.14)
material("Pit", (0.009, 0.007, 0.005), 0.8)
material("Bruise", (0.071, 0.046, 0.042), 0.86)
material("Mouth", (0.005, 0.003, 0.004), 0.57)
material("Shell", (0.143, 0.126, 0.104), 0.83)
material("Scar", (0.116, 0.106, 0.09), 0.68, 0.09)
data = defaultdict(lambda: ([], []))
cups = defaultdict(list)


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
    n = 64 if near else 12 if lod else 28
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
    if near:
        n = {"Arm": 36, "Fold": 20, "Hide": 16}.get(mat, 10)
        if mat == "Arm":
            steps = 256
    elif lod:
        steps = max(4, steps // 3)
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
        row = []
        for k in range(n):
            a = tau * k / n
            axis = cos(a) * u + flat * sin(a) * v
            q = p + rad * axis
            if near and mat in ("Fold", "Arm"):
                # Long creases and small compression rings, tapered at the tips.
                s = min(1, rad * 5)
                crease = cos(7 * a + 5 * t + 0.6 * sin(19 * t))
                q += axis * s * (0.014 * crease + 0.023 * noise.noise(q * 3.1))
            row.append(q)
        rows.append(row)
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


# A broad U-shaped seam wraps from the chin to the two jaw hinges.
def lip(a):
    x = sin(a)
    return V(
        (4.96 * x, -5.93 + 5.24 * abs(x) ** 3, -1.48 - 0.69 * x * x + 0.054 * cos(a) + 0.064 * sin(6 * x))
    )


def wear(p):
    return noise.noise_vector(p * 0.78) * 0.107 + noise.noise_vector(p * 3.3) * 0.034


def barrel(a, y):
    s, c = sin(a), cos(a)
    f = max(0.005, 1 - ((y - 4) / 19) ** 2) ** 0.54
    width = 6.08 * f * (1 - 0.009 * (y - 4))
    h = 5.09 * f
    # Weight settling into the underside of the mantle.
    sag = 0.7 * sin(y * 0.32) + 0.11 * (y - 4)
    p = V((width * s + 0.64 * sin(0.23 * (y - 4)), y, h * c + 0.56 - sag))
    fold = 0.23 * sin(2.24 * y + 2 * c + 0.64 * sin(3 * a)) * exp(-(((y - 7) / 4) ** 2))
    p += V((s, 0, c)) * (fold + 0.13 * sin(8 * a + 0.16 * y))
    return p


def muzzle(a, t):
    s, c = sin(a), cos(a)
    start = lip(a)
    end = barrel(a, 4)
    # A heavy melon over the thin lip, with pleated expandable throat below.
    u = 1 - t
    upper = max(c, 0)
    lower = max(-c, 0)
    q = V((5.51 * s, start.y - 0.65 - 1.42 * upper, -1.74 + 6.71 * upper - 3.34 * lower))
    r = V((6.94 * s, -2.91 + 1.63 * abs(s), 0.32 + 6.57 * upper - 5.8 * lower))
    p = start * u**3 + 3 * q * u * u * t + 3 * r * u * t * t + end * t**3
    p.z -= lower**3 * (0.088 * cos(34 * a) + 0.06 * cos(58 * a)) * sin(t * pi)
    p.y += 0.13 * sin(28 * t + 2 * s) * sin(t * pi) * upper
    return p


def hide(fn, a, t):
    p = fn(a, t)
    p += wear(p)
    if fn == muzzle:
        # Healed rake wounds. A dished trough with swollen, uneven margins.
        for aa, tt in [(0.47, 0.22), (0.76, 0.63), (2.02, 0.22)]:
            if not tt - 0.04 < t < tt + 0.34:
                continue
            v = (t - tt) / 0.30
            for i in range(3):
                x = abs(a) - aa - 0.069 * i - 0.71 * v - 0.013 * sin(12 * v + aa)
                r = exp(-1350 * x * x)
                p += V((sin(a), -0.68, cos(a))) * 0.125 * r * (1 - 2 * r) * max(0, sin(pi * v))
    return p


def patch(fn, lo, hi, n, m, mat):
    mesh([[hide(fn, tau * i / n, lo + (hi - lo) * j / m) for i in range(n)] for j in range(m + 1)], mat)


patch(muzzle, 0, 1, 288 if near else 116 if lod else 380, 112 if near else 40 if lod else 156, "Hide")
patch(barrel, 4, 23, 288 if near else 116 if lod else 380, 135 if near else 58 if lod else 220, "Mantle")


def cleft(a, t):
    p = lip(a)
    p.y += 4 * t
    p.x *= 1 - t
    p.z -= 0.62 * t
    return p


patch(cleft, 0, 1, 96, 8, "Mouth")
for j in range(2):
    strand(
        lambda t: hide(muzzle, tau * t, 0.015 + j * (0.045 + 0.017 * cos(t * tau * 3))),
        lambda t: (0.107 + 0.086 * j) * (0.95 + 0.23 * sin(6 * tau * t)),
        "Fold",
        288,
        closed=True,
    )


def frame(fn, a, t):
    p = fn(a, t)
    u = (fn(a + 0.001, t) - p).normalized()
    w = (fn(a, t + 0.001) - p).normalized()
    n = u.cross(w).normalized()
    if n.dot(V((sin(a), -0.3, cos(a)))) < 0:
        n = -n
    return p, u, n.cross(u), n


def circle(p, u, v, n, profile, mat, steps=16):
    if near and mat in ("Shell", "Scar", "Sucker"):
        # Split calcareous lips and eroded rims. Keep the small central pits
        # open and bias each mouth to one side of its foot.
        phase = p.x * 7.49 + p.y * 1.3 + p.z * 11.2
        shell = mat != "Sucker"
        rows = []
        for z, r in profile:
            row = []
            for i in range(steps):
                a = i * tau / steps
                w = cos(3*a+phase) + 0.6 * sin(5*a-phase)
                flute = cos(9*a+phase)
                span = r * (1 + (0.07 if shell else 0.036)*w + (0.05 if shell else 0.008)*flute)
                height = z * (1 + (0.17 if shell else 0.04)*w)
                if mat != "Scar":
                    cups[mat].append((min(1, r / profile[0][1]), 0.5 + 0.5 * sin(phase)))
                row.append(p + height*n + span*(u*cos(a) + v*sin(a)) + 0.14*z*sin(phase)*v)
            rows.append(row)
        mesh(rows, mat)
        return
    mesh(
        [
            [p + z * n + r * (u * cos(a) + v * sin(a)) for a in (i * tau / steps for i in range(steps))]
            for z, r in profile
        ],
        mat,
    )


def crust(fn, a, t, count, scale):
    p, u, v, n = frame(fn, a, t)
    for j in range(count):
        b = a + rng.gauss(0, 0.102)
        h = t + rng.gauss(0, 0.086 if fn == muzzle else 0.74)
        if fn == muzzle and not 0.07 < h < 0.97:
            continue
        p, u, v, n = frame(fn, b, h)
        p += wear(p)
        r = scale * rng.uniform(0.24, 1) ** 2
        if near:
            # Small satellites follow the same seeded colonies as the coarse mesh.
            p = hide(fn, b, h)
        if lod and r < scale * (0.18 if near else 0.63):
            continue
        circle(
            p,
            u,
            v,
            n,
            [(z * r, w * r) for z, w in [(-0.8, 1.18), (0.29, 1), (0.94, 0.64), (1, 0.44), (0.54, 0.29)]],
            "Shell" if j % 4 else "Scar",
            (24 if r > scale * 0.58 else 12) if near else 7 if lod else 11,
        )
        if not lod or near:
            circle(p, u, v, n, [(r * 0.81, r * 0.38), (r * 0.62, 0.015)], "Pit", 10)
    for j in range(8):
        b = a + rng.gauss(0.15, 0.07)
        h = t + rng.gauss(0, 0.056 if fn == muzzle else 0.52)
        p, u, v, n = frame(fn, b, h)
        r = scale * rng.uniform(0.5, 1.66)
        circle(
            p + wear(p),
            u,
            v,
            n,
            [(z * r, w * r) for z, w in [(-0.58, 1), (0.24, 0.67), (0.069, 0.22)]],
            "Bruise",
            10,
        )


for d in [-1, 1]:
    # Just two eyes. Wet globes lie under an overhanging fold and a soft lower lid.
    a = d * 1.147
    p, u, v, n = frame(muzzle, a, 0.405)
    v *= -1
    u *= -d
    p += wear(p)
    # Lower the outer corners and break the eye socket up into bags and a brow.
    ball(p + n * 0.09, (0.71, 0.71, 0.71), "Eye")
    circle(p, u, v, n, [(0.626, 0.38), (0.763, 0.31), (0.79, 0.27)], "Iris", 96 if near else 40)
    circle(p, u, v, n, [(0.752, 0.26), (0.797, 0.212), (0.809, 0.01)], "Eye", 96 if near else 40)
    for j in range(2):
        for side in [1, -1]:

            def lid(t):
                w = (2 * t - 1) * (1.05 + 0.63 * j)
                h = side * (0.405 + 0.30 * j) * sin(pi * t) ** 0.87 + 0.51 * w - 0.068 * w * w
                h += 0.055 * sin(t * 9 + side)
                return (
                    p
                    + v * w
                    + u * h
                    + n * (0.52 + 0.095 * side - 0.235 * j - 0.39 * w * w + 0.057 * cos(t * 10))
                )

            strand(
                lid,
                lambda t: 0.075 + (0.208 + 0.036 * side + 0.085 * j) * sin(t * pi) ** 0.59,
                "Fold" if not j else "Hide",
                84,
            )
    for i in range(7):
        strand(
            lambda t: (
                p
                + v * (0.51 + t * 1.14)
                + u * (-0.14 + i * 0.083 + 0.24 * t + i * t * 0.078 + 0.029 * sin(t * 14 + i))
                + n * (0.41 - 0.83 * t + 0.044 * sin(i * 5 + t * 4))
            ),
            lambda t: (0.037 + 0.033 * sin(t * pi)) * (1 - t) ** 0.5,
            "Fold",
            25,
        )
    # Heavy seams below the eye and behind the hinge.
    for j in range(4):
        strand(
            lambda t: hide(muzzle, d * (1.65 + 0.094 * j + 0.064 * sin(t * 4)), 0.09 + 0.91 * t),
            lambda t: (0.095 + 0.043 * j) * sin(pi * t) ** 0.7,
            "Fold",
            85,
        )
    for j in range(4):
        strand(
            lambda t: hide(barrel, d * (0.53 + 1.91 * t), 4.8 + j * 1.13 + 1.7 * sin(t * 3.5)),
            lambda t: (0.33 - 0.043 * j) * sin(pi * t) ** 0.55,
            "Fold",
            88,
        )
    # Long, asymmetrical rake marks with a puckered margin.
    for i, (aa, tt) in enumerate([(0.47, 0.22), (0.76, 0.63), (2.02, 0.22)]):
        for j in range(3 if d == 1 else 2):

            def gash(t):
                a = d * (aa + 0.069 * j + 0.71 * t + 0.013 * sin(12 * t + aa))
                return hide(muzzle, a, tt + 0.3 * t)

            strand(gash, lambda t: (0.047 + 0.019 * sin(40 * t + j)) * sin(pi * t) ** 0.8, "Scar", 99)
    crust(muzzle, d * 0.85, 0.235, 138 if d == 1 else 62, 0.231)
    crust(muzzle, d * 1.71, 0.578, 94, 0.19)
    for j in range(4):

        def wound(t):
            a = d * (1.18 + j * 0.049 + 0.44 * t + 0.013 * sin(17 * t + j))
            return hide(barrel, a, 6.5 + 7.3 * t + 0.25 * j)

        strand(wound, lambda t: (0.081 + 0.026 * sin(35 * t + j)) * sin(t * pi) ** 0.56, "Scar", 112)
    crust(barrel, d * 0.72, 6, 192, 0.31)
    crust(barrel, d * 1.27, 14, 112, 0.22)

    # Wide flippers with missing bites and a frayed trailing margin.
    def flipper(t, b):
        s = cos(b)
        edge = max(s, 0.0) ** 4
        tear = sum(
            depth * exp(-(((t - at) / width) ** 2))
            for at, width, depth in [
                (0.38, 0.04, 0.31),
                (0.51, 0.016, 0.39),
                (0.77, 0.065, 0.54),
                (0.89, 0.022, 0.28),
            ]
        )
        notch = edge * (tear + 0.058 * sin(162 * t) + 0.074 * sin(64 * t + d))
        chord = (0.46 + 0.68 * sin(pi * t) ** 0.46) * (1 - t) ** 0.39
        return V(
            (
                d * (4.45 + 9.75 * t + sin(4 * t) + 0.42 * s),
                5.9 + 9.24 * t + chord * (4 * s - 6 * notch),
                -1.4 - 5.92 * t + 1.46 * sin(6 * t + 0.38 * d) + 0.61 * chord * sin(b) + 0.51 * s,
            )
        )

    mesh(
        [
            [
                flipper(t, b) + 0.4 * wear(flipper(t, b))
                for b in (tau * i / (18 if lod else 48) for i in range(18 if lod else 48))
            ]
            for t in (j / (85 if lod else 240) for j in range(86 if lod else 241))
        ],
        "Mantle",
    )

    # Eight curling arms. Transport paired rows of recessed suckers along
    # the underside of each arm. The last part of each tip curls back.
    for j in range(4):
        length = [23, 33, 39, 31][j] + d * 2

        def arm(t):
            curl = t * t
            a = 5.67 * t + 0.82 * j + 0.42 * d
            return V(
                (
                    d
                    * (
                        (2.05 + 1.84 * j) * (0.31 + 0.69 * min(1, t * 2.9))
                        + (0.55 + j * 0.45) * sin(a)
                        + curl * 4.92 * cos(a * 1.81)
                    ),
                    13.8 + length * t - 5.4 * t**6 + curl * 2.21 * sin(a * 1.81),
                    -3.05
                    + j * 0.75
                    - (12.3 - j * 2.56) * t
                    + 2.82 * sin(a + 0.56)
                    + 6.4 * curl * sin(1.81 * a),
                )
            )

        def girth(t):
            return (2.05 - 0.12 * j) * (1.004 - t) ** 0.74 * (0.95 + 0.064 * cos(13 * t + j))

        strand(arm, girth, "Arm", 222)
        for i in range(6, 62, 2 if lod else 1):
            t = i / 69
            w = (arm(t + 0.001) - arm(t - 0.001)).normalized()
            for k in [-1, 1]:
                normal = V((d * (0.74 + 0.43 * k), -0.31, -0.64 + 0.38 * k))
                u = normal.cross(w).normalized()
                n = w.cross(u).normalized()
                radius = girth(t) * 0.293
                if near:
                    radius *= 0.94 + 0.083 * sin(6.7 * i + d + k)
                p = arm(t) + n * girth(t) * 0.91
                circle(
                    p,
                    u,
                    w,
                    n,
                    [
                        (a * radius, b * radius)
                        for a, b in (
                            [(-1.12, 0.89), (-0.31, 0.83), (0.15, 0.72), (0.4, 0.79), (0.59, 0.95),
                             (0.69, 0.94), (0.76, 0.76), (0.7, 0.65), (0.38, 0.49), (0.21, 0.02)]
                            if near else [(-0.51, 0.84), (0.26, 0.71), (0.67, 1), (0.76, 0.72), (0.31, 0.05)]
                        )
                    ],
                    "Sucker",
                    22 if near else 7 if lod else 16,
                )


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
        if name in cups:
            attr = m.attributes.new("_cup", "FLOAT2", "POINT")
            assert len(cups[name]) == len(m.vertices)
            for item, uv in zip(attr.data, cups[name]):
                item.vector = uv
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
    light((-7, 4, -9), (0, 4, 0), 2200, 6, (0.25, 0.64, 0.68))
    light((13, -11, 5), (3, 0, 1), 1750, 3, (0.81, 0.85, 0.78))
    light((-14, -9, 1), (-4, 0, 0), 980, 2, (0.73, 0.8, 0.84))
    light((14, 28, -12), (0, 20, -4), 7400, 9, (0.45, 0.64, 0.74))
    light((4, -5, -5), (1, 2, 1), 148, 4, (0.78, 0.72, 0.65))
    shot("creature-maw", (16, -24, 1.4), (1, 1, 0.14), 33)
    shot("creature-flank", (-26, -10, 2), (-1, 6, -1.4), 26)
    shot("creature-spine", (55, 4, 17), (0, 18, -4.9), 28)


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
            rng.uniform(440, 2020) if far else rng.uniform(300, 1320),
            1,
            (0.43, 0.91, 1),
        )
        obj.data.shape = "RECTANGLE"
        obj.data.size = 1.35 if far else 0.58
        obj.data.size_y = 5
        obj.data.spread = 1.05 if far else 0.24
    if far:
        light((-8, 36, -6), (0, 41, 1), 6800, 12, (0.1, 0.64, 0.85))
        light((18, 6, 12), (0, 18, 0), 14500, 12, (0.14, 0.56, 0.74))
        light((-14, 19, -20), (0, 22, 0), 22000, 17, (0.13, 0.58, 0.84))
    else:
        light((-12, -9, 1), (0, 2, 0), 4300, 7, (0.43, 0.86, 1))
        light((6, 12, 6), (0, 8, 0), 9600, 7, (0.22, 0.78, 1))
        shot("creature-submerged", (-18, -20, -4), (0, 4, 0.45), 33)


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
        ("scale-ocean", (88, 6, 43), (0, 21, -4), 25),
        ("scale-waterline", (19, -2.2, 6), (0, -1.72, 0), 29),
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
        filepath=str(cache / "near.glb" if near else root / "public/assets/leviathan.glb"),
        export_format="GLB",
        export_attributes=near,
        export_cameras=False,
        export_lights=False,
        export_image_format="NONE",
    )
elif "scale" in sys.argv:
    for obj in scene.objects:
        if obj.type == "MESH":
            obj.location.y += 4
    rng = Random(713)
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
