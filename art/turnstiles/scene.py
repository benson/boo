"""Lido / Turnstiles. X across, Y along the route, Z up, in metres."""

import sys
from collections import defaultdict
from contextlib import contextmanager
from math import cos, pi, radians, sin
from pathlib import Path
from random import Random

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "kit"))
import bmesh
import bpy
import rigging
from mathutils import Vector

here = Path(__file__).resolve().parent
cache = here / "build"
room = next(
    (int(a) for a in sys.argv[sys.argv.index("--") + 1 :] if a.isdecimal() and 1 <= int(a) <= 13), 1
)
length = [0, 32, 107, 51, 72, 39, 38, 40, 32, 44, 46, 54, 48, 8][room]
pool_end = 43 if room == 4 else length
previews = here.parent / "previews/zone1-hifi"
previews.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for device in prefs.devices:
    device.use = device.type == "OPTIX"
    if device.use:
        print("Cycles device", device.name, flush=True)
scene.cycles.device = "GPU"
scene.cycles.max_bounces = 4
scene.cycles.sample_clamp_indirect = 3
scene.world = bpy.data.worlds.new("Overcast")
scene.world.color = (0.14, 0.17, 0.20)

foundations = []
materials = {}
images = {}


def texture(nodes, name, linear=False):
    if name not in images:
        images[name] = bpy.data.images.load(str(cache / (name + ".webp")))
        if linear:
            images[name].colorspace_settings.name = "Non-Color"
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = images[name]
    return tex


def material(name, color="ffffff", rough=0.4, metal=0, emit=0, maps=None):
    m = materials[name] = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = [pow(int(color[i : i + 2], 16) / 255, 2.2) for i in (0, 2, 4)] + [1]
    m.roughness, m.metallic = rough, metal
    nodes, link = m.node_tree.nodes, m.node_tree.links.new
    bs = nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = m.diffuse_color
    bs.inputs["Metallic"].default_value = metal
    bs.inputs["Roughness"].default_value = rough
    if emit:
        bs.inputs["Emission Color"].default_value = m.diffuse_color
        bs.inputs["Emission Strength"].default_value = emit * 0.72
    if maps:
        m["finish"] = maps
        color_tex = texture(nodes, maps)
        tint = nodes.new("ShaderNodeMixRGB")
        tint.blend_type = "MULTIPLY"
        tint.inputs[0].default_value = 1
        tint.inputs[2].default_value = m.diffuse_color
        link(color_tex.outputs[0], tint.inputs[1])
        link(tint.outputs[0], bs.inputs["Base Color"])
        normal = nodes.new("ShaderNodeNormalMap")
        normal.uv_map = "Surface"
        link(texture(nodes, maps + "-n", True).outputs[0], normal.inputs["Color"])
        link(normal.outputs[0], bs.inputs["Normal"])
        rgb = nodes.new("ShaderNodeSeparateColor")
        link(texture(nodes, maps + "-orm", True).outputs[0], rgb.inputs[0])
        link(rgb.outputs[1], bs.inputs["Roughness"])
    return m


material("Porcelain", maps="ivory")
material("Glaze", maps="wet")
material("Mortar", maps="grout")
material("Terrazzo", maps="cast")
material("Milk", maps="enamel")
material("Pink", "ff94ad", maps="enamel")
material("Iris", "ac9ccc", maps="enamel")
material("Petrol", "106370", maps="enamel")
material("Lane", "144757", maps="ivory")
material("Coal", "102e39")
material("Rubber", "101c23", 0.8)
material("Chrome", "c6dae0", 0.18, 0.88)
material("Steel", "8ba6ac", 0.34, 0.6)
material("Ring", "fa593d", 0.26)
material("Blue", "a8f6ff", emit=2.4)
material("Tube", "ebfffe", emit=5)
material("AgedTube", "ffefce", emit=3.1)
material("Go", "52ffbf", emit=1.4)
material("Exit", "ffe5c6", emit=2.3)
material("Bone", "c2ceba", 0.78)

# Gather disconnected solids by bevel width, then join by lighting treatment.
batches = defaultdict(lambda: ([], [], []))
letters = []
material("Mint", "61d7c7", maps="enamel")
material("Spray", "a3eef2", 0.09, emit=0.23)
names = list(materials)


pivots = []
joint = 0


def pivot(kind, x, s, y, axis, length):
    pivots.append([float(kind), x, s, y, *axis, length])
    return len(pivots)


@contextmanager
def moving(slot):
    global joint
    previous = joint
    joint = slot
    try:
        yield
    finally:
        joint = previous


def solid(points, faces, mat, bevel, batch="Detail", segments=1):
    if joint:
        batch += f"@{joint}"
    verts, polys, indices = batches[batch, bevel, segments]
    offset = len(verts)
    verts.extend(points)
    polys.extend(tuple(offset + i for i in f) for f in faces)
    indices.extend([names.index(mat)] * len(faces))


def strip(rings, mat, bevel=0, batch="Detail", segments=1, closed=False):
    n = len(rings[0])
    faces = [] if closed else [list(reversed(range(n))), list(range(len(rings[0:-1]) * n, len(rings) * n))]
    for i in range(len(rings) if closed else len(rings) - 1):
        for j in range(n):
            a, b = i * n, (i + 1) % len(rings) * n
            k = (j + 1) % n
            faces.append((a + j, a + k, b + k, b + j))
    solid([p for ring in rings for p in ring], faces, mat, bevel, batch, segments)


def box(x, y, z, w, l, h, mat="Porcelain", r=0.012, batch="Detail", seg=1):
    strip(
        [
            [(x + u * w / 2, y + v * l / 2, z + t * h / 2) for u, v in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
            for t in [-1, 1]
        ],
        mat,
        min(r, min(w, l, h) * 0.42),
        batch,
        seg,
    )


def wall(x, y, z, w, l, h, mat="Porcelain", r=0.014):
    # Keep hung decks clear. Carry masonry through the solver's -49 cm trough.
    bottom = z - h / 2
    equipment_base = room in (1, 5, 6, 7, 9, 11) and abs(x) > 3.45 and w > .5 and l > .35
    if room != 13 and -0.01 <= bottom <= 0.31 and (h >= 1 or bottom < 0.02 or equipment_base):
        drop = bottom + 0.56
        z -= drop / 2
        h += drop
        foundations.extend([x, y, w, l])
    box(x, y, z, w, l, h, mat, r, "Bath")


def suspend(x, y, w, l, base, roof):
    for d in [-1, 1]:
        rigging.sling(box, rod, x, y + d * l * 0.31, w, base, roof)


def shell(x, y, w, l, top, mat="Porcelain", base=0):
    wall(x, y, (top + base) / 2, w, l, top - base, mat)


def pipe(path, radius, mat="Chrome", n=12, axis=(1, 0, 0), closed=False, bevel=True):
    if room == 6 and radius >= .14:
        n = max(48, n)
    points = list(map(Vector, path))
    rings = []
    for i, p in enumerate(points):
        a = points[i - 1] if i or closed else p
        b = points[(i + 1) % len(points)] if i + 1 < len(points) or closed else p
        tangent = (b - a).normalized()
        v = tangent.cross(Vector(axis)).normalized()
        u = v.cross(tangent)
        rings.append([p + radius * (cos(j * 2 * pi / n) * u + sin(j * 2 * pi / n) * v) for j in range(n)])
    if room == 6 and radius >= .14 and not closed:
        # The long headers and their flanges need a cylindrical surface,
        # not a bevel along each longitudinal edge.
        strip(rings, mat, batch="Turned")
    else:
        strip(rings, mat, 0 if closed or not bevel else min(0.003, radius * 0.16), closed=closed)


def rod(a, b, r, mat="Chrome", n=12):
    pipe([a, b], r, mat, n, (0, 1, 0) if abs((Vector(b) - Vector(a)).normalized().x) > 0.9 else (1, 0, 0))


def label(x, y, z, text, size, mat="Coal", angle=0):
    curve = bpy.data.curves.new("Type", "FONT")
    curve.body, curve.size, curve.resolution_u = text, size, 4
    curve.align_x = curve.align_y = "CENTER"
    curve.materials.append(materials[mat])
    obj = bpy.data.objects.new(text, curve)
    scene.collection.objects.link(obj)
    obj.location, obj.rotation_euler = (x, y, z), (pi / 2, 0, angle)
    if joint:
        obj["joint"] = joint
    letters.append(obj)


def marker(name, x, y, z, **data):
    obj = bpy.data.objects.new(name, None)
    scene.collection.objects.link(obj)
    obj.location = (x, y, z)
    for k, v in data.items():
        obj[k] = v
    return obj


def collider(x, y, z, w, l, kind="tile"):
    obj = marker(kind + "_col", x, y, z - 0.05, w=w, l=l, top=z, type=kind)
    obj.empty_display_type = "CUBE"
    obj.scale = (w / 2, l / 2, 0.05)
    return obj


emitters = []
ballasts = {}
kiln = Random(517 + room)


def tube(x, y, pair=None):
    """Assign one service history to both the diffuser and its area light."""
    key = (x, y)
    if key not in ballasts:
        i = len(ballasts)
        failed = (room in (2, 3, 4, 6, 8) and i == 2)
        single = room in (1, 9, 10) and i == 0
        aged = (i + room) % 3 == 1
        if room == 1 and abs(y - 8) < .01:
            aged = False
        ballasts[key] = (failed, single, aged)
    failed, single, aged = ballasts[key]
    if failed or (single and pair is not None and pair < 0):
        return "Bone"
    return "AgedTube" if aged else "Tube"


def area(pos, watts, w, l, color=(1, 0.89, 0.72), direction=(0, 0, -1), spin=0):
    failed, single, aged = ballasts.get(tuple(pos[:2]), (False, False, False))
    if failed:
        return
    rng = Random(719 * room + len(emitters))
    if not (room == 1 and abs(pos[1] - 8) < .01):
        watts *= rng.uniform(.87, 1.04)
        if single:
            watts *= .5
        if aged:
            watts *= .62
            color = (1, .85, .62)
        else:
            tint = rng.uniform(-.045, .045)
            color = (min(1, color[0]*(1+tint)), color[1], min(1, color[2]*(1-tint)))
    light = bpy.data.lights.new("Fill", "AREA")
    light.shape, light.size, light.size_y = "RECTANGLE", w, l
    light.energy, light.color = watts * 0.76, color
    light.spread = radians(156)
    obj = bpy.data.objects.new("Fill", light)
    obj.visible_transmission = False
    obj.visible_glossy = False
    obj.location = pos
    obj.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
    obj.rotation_euler.rotate_axis("Z", spin)
    scene.collection.objects.link(obj)

    # Store actual Cycles rectangles in Three coordinates. The two
    # half axes also encode orientation for the one-sided area lights.
    def web(v):
        return [round(a, 5) for a in (v.x, v.z, -v.y)]

    basis = obj.rotation_euler.to_matrix()
    emitters.extend(web(obj.location) + web(basis @ Vector((w / 2, 0, 0)))
                    + web(basis @ Vector((0, l / 2, 0))) + list(light.color) + [light.energy])


def arcade(y):
    # Continuous spandrel with a radiused reveal and individual ceramic voussoirs.
    for sign in [-1, 1]:
        outline = [(0, 3.88), (2, 3.88), (2, 1.48)]
        outline += [(1.94 * cos(i * pi / 32), 1.48 + 1.94 * sin(i * pi / 32)) for i in range(17)]
        strip(
            [[(x, y + sign * d, z) for d, z in outline] for x in [-7.5, -6.7]], "Porcelain", 0.009, "Bath"
        )
    for i in range(30):
        a, b = i * pi / 30 + 0.001, (i + 1) * pi / 30 - 0.001
        strip(
            [
                [
                    (x, y + r * cos(t), 1.48 + r * sin(t))
                    for r, t in [(1.87, a), (2.06, a), (2.06, b), (1.87, b)]
                ]
                for x in [-7.52, -6.66]
            ],
            "Milk",
            0.008,
        )
    for s in [y - 2.16, y + 2.16]:
        wall(-7.1, s, 2.67, 0.8, 0.34, 2.4)
    shell(-7.1, y - 2.66, 0.82, 1.5, 1.49, base=0.1)
    for z, h, mat in [
        (0.19, 0.16, "Petrol"),
        (0.34, 0.1, "Pink"),
        (1.46, 0.18, "Milk"),
        (1.33, 0.09, "Iris"),
    ]:
        box(-7.1, y - 2.66, z, 0.9, 1.55, h, mat)
    wall(-7.04, y, 3.78, 1, 5.34, 0.18, "Terrazzo")
    shell(-11, y, 0.4, 5.34, 4, "Lane")
    if 15 < y < 23:
        wall(-10.76, y, 1.4, 0.06, 1.6, 2.6, "Exit")
        area((-10, y, 2.2), 15, 1.6, 2.8, (1, 0.45, 0.36), (1, 0, 0))


def hall():
    marker("room", 0, 0, 0, length=32)
    marker("wake_path_01", 0, 16, -7)
    marker("sfx_drip_03", 5, 6, 3)
    for sign in [-1, 1]:
        for y in [0, 32]:
            shell(sign * 6.6, y, 9.2, 0.36, 4.01)
            wall(sign * 2.13, y + (-3 if not y else 3), 2.12, 0.26, 6, 3.5)
            for z, h, mat in [(0.67, 0.3, "Petrol"), (2.99, 0.18, "Pink"), (3.16, 0.08, "Iris")]:
                box(sign * 1.99, y + (-3 if not y else 3), z, 0.046, 6, h, mat)
    for y in [0, 32]:
        wall(0, y, 3.81, 4.1, 0.36, 0.3)
        shell(0, y, 4, 0.36, 0.38)
        s = y + (-3 if not y else 3)
        wall(0, s, 3.82, 4, 6, 0.25, "Terrazzo")
        wall(0, s * 2 - y, 2.1, 4, 0.22, 3.5, "Exit" if y else "Porcelain")
        for k in [-1.9, 0, 1.9]:
            box(0, s + k, 3.62, 2.12, 0.32, 0.13, "Steel")
            for d in [-0.08, 0.08]:
                rod((-0.97, s + k + d, 3.54), (0.97, s + k + d, 3.54), 0.034, "Tube")
            area((0, s + k, 3.48), 19, 2, 0.3)
        if y:
            area((0, 37.8, 2.1), 92, 3.8, 3.4, (1, .91, .76), (0, -1, 0))
    wall(0, 31.72, 3.37, 4.25, 0.23, 0.64, "Petrol")
    label(0, 31.59, 3.36, "02    LAP POOL", 0.39, "Exit")
    shell(8.96, 16, 0.36, 32, 4.01)
    wall(-1, 16, 3.99, 20, 32, 0.24, "Terrazzo")
    for i in range(7):
        y = i * 16 / 3
        wall(0.9, y, 3.71, 16.4, 0.32, 0.34, "Terrazzo")
        shell(8.45, y, 0.84, 0.88, 3.96)
        box(8.41, y, 1.04, 0.96, 0.94, 0.2, "Pink")
        if i == 6:
            break
        s = y + 8 / 3
        arcade(s)
        for side in [-1, 1]:
            if i != 1 and side == (-1 if i % 2 else 1):
                continue
            x = side * 2.48
            box(x, s, 3.8, 0.38, 3.5, 0.14, "Steel")
            box(x, s, 3.72, 0.33, 3.4, 0.04, "Coal")
            for d in [-0.088, 0.088]:
                rod(
                    (x + d, s - 1.6, 3.66),
                    (x + d, s + 1.6, 3.66),
                    0.035,
                    tube(x, s, d),
                )
            for d in [-1.64, 1.64]:
                box(x, s + d, 3.67, 0.35, 0.11, 0.16, "Milk")
            area((x, s, 3.59), 307, 0.26, 3.2, (0.84, 0.97, 1))
        # A pipe chase hugging the low ceiling and long narrow return vents.
        for x in [5.26, 5.52, -5.5]:
            rod((x, y, 3.52), (x, y + 5.34, 3.52), 0.084, "Steel")
            for d in [-1.78, 1.78]:
                rod((x, s + d, 3.52), (x, s + d + 0.1, 3.52), 0.107, "Chrome")
                box(x, s + d, 3.73, 0.052, 0.06, 0.31, "Steel")
        wall(8.69, s, 3.32, 0.23, 4.25, 0.45, "Coal")
        for k in range(5):
            box(8.56, s, 3.15 + 0.08 * k, 0.11, 4.15, 0.029, "Steel")
        wall(8.69, s, 1.05, 0.23, 4.5, 0.21, "Pink")
        wall(8.69, s, 0.25, 0.23, 4.5, 0.16, "Petrol")
        # Recessed waterline washes, one shielded lens in each bay.
        box(8.61, s, .25, .12, 1.24, .24, "Steel", .02)
        box(8.54, s, .25, .03, 1.14, .115, "Blue")
        area((8.5, s, .25), 46, 1.14, .115, (.28, .81, 1), (-1, 0, -.32))
        depth = ["1.2 m", "2 m", "40 m", "400 m", "4,000 m", "4,000 m"][round(y * 3 / 16)]
        label(8.73, s, 2.38, depth, 0.76, "Petrol", -pi / 2)
        label(8.732, s, 1.75, "D E P T H", 0.23, "Coal", -pi / 2)
        if y < 12 or y > 25:
            label(-6.67, y + 5.33, 1.95, "NO RUNNING", 0.19, "Ring", pi / 2)
    shell(-7.1, 31.6, 0.82, 0.85, 1.49, base=0.1)


def deck(x, y, w, l, wet=False, island=False):
    obj = collider(x, y, 0.5, w, l, "wet" if wet else "tile")
    if island:
        from pontoons import hull

        slot = 1 + round((y - 6.7) / 3.65)
        hull(obj, slot, x, y, w - 0.14, l - 0.12, 0.174, 0.524, 0.077)
        with moving(-slot):
            finish_deck(x, y, w, l, wet, island)
    else:
        finish_deck(x, y, w, l, wet, island)


def finish_deck(x, y, w, l, wet, island):
    wall(x, y, 0.295, w - 0.06, l - 0.06, 0.19)
    if not island:
        for d in [-1, 1]:
            box(x + d * (w / 2 - 0.26), y, 0.143, 0.19, l, 0.13, "Petrol")
            box(x + d * (w / 2 - 0.26), y, 0.09, 0.24, l, 0.024, "Steel")
    wall(x, y, 0.405, w - 0.035, l - 0.035, 0.154, "Mortar" if island else "Porcelain")
    box(x, y, 0.265, w - 0.036, l - 0.036, 0.095, "Petrol" if wet else "Pink")
    # Individually fired tiles on the six landings, recessed into a grout bed.
    if island:
        for i in range(16):
            for j in range(18):
                box(
                    x + (i - 7.5) * 0.1,
                    y + (j - 8.5) * 0.1,
                    0.49 + kiln.choice((-.0005, 0., 0., 0., .0005)),
                    0.097,
                    0.097,
                    0.02,
                    "Glaze" if wet else "Porcelain",
                    0.002,
                    "Caps",
                )
    else:
        wall(x, y, 0.486, w - 0.24, l - 0.2, 0.028)
    for side in [-1, 1]:
        for i in range(round(w / 0.2)):
            pitch = w / round(w / 0.2)
            box(
                x - w / 2 + pitch * (i + 0.5),
                y + side * (l / 2 - 0.05),
                0.443,
                pitch - 0.003,
                0.1,
                0.114,
                "Petrol" if wet else "Milk",
                0.022,
                "Detail",
                3,
            )
        for i in range(round((l - 0.2) / 0.2)):
            box(
                x + side * (w / 2 - 0.061),
                y - l / 2 + 0.2 + i * 0.2,
                0.443,
                0.122,
                0.197,
                0.114,
                "Petrol" if wet else "Milk",
                0.022,
                "Detail",
                3,
            )
    if island:
        # Low, shielded spill onto the next jump face.
        for t in [1 if round(y / 3.65) % 2 else -1]:
            area((x + t * .69, y - 1.03, .204), 4.5, .21, .046, (.23, .82, 1), (0, -1, -.46))
            box(x + t * 0.69, y - 0.987, 0.204, 0.21, 0.035, 0.046, "Blue")


def fittings():
    for s in [3.1, 14.2, 26]:
        for y in (s - 0.32, s + 0.32):
            path = [(7.2, y, -0.54), (7.2, y, 0.9)]
            path += [
                (7.59 - 0.39 * cos(i * pi / 16), y, 0.9 + 0.39 * sin(i * pi / 16)) for i in range(1, 17)
            ]
            pipe(path + [(7.98, y, 0.35)], 0.044, axis=(0, 1, 0))
            rod((7.98, y, 0.34), (7.98, y, 0.41), 0.098, "Steel")
        box(7.2, s, 0.34, 0.135, 0.64, 0.048, "Steel")
        for h in [-.4, -.14, .12]:
            box(7.2, s, h, .09, .64, .047, "Steel")
        wall(8.35, s, 0.24, 1.24, 2.12, 0.24)

    # School pool pace clock, two hands and raised minute marks.
    for r, y, mat in [(0.98, 31.77, "Petrol"), (0.91, 31.68, "Chrome"), (0.88, 31.61, "Milk")]:
        rod((4.96, y, 2.22), (4.96, y - 0.12, 2.22), r, mat, 64)

    def hand(a, t, d=0):
        return (4.96 + t * sin(a), 31.48 - d, 2.22 + t * cos(a))

    for i in range(60):
        a = i * pi / 30
        major = i % 5 == 0
        rod(hand(a, 0.66 if major else 0.77), hand(a, 0.82), 0.022 if major else 0.01, "Coal", 8)
    for a, l, d, mat in [(0.97, 0.76, 0.04, "Ring"), (-1.3, 0.59, 0.02, "Petrol")]:
        rod(hand(a, -0.12, d), hand(a, l, d), 0.027, mat)
    rod((4.96, 31.48, 2.22), (4.96, 31.37, 2.22), 0.069, "Chrome")
    for y in [5.34, 21.33]:
        box(7.95, y, 1.91, 0.15, 0.1, 0.32, "Steel")
        for i in range(4):
            for a, b, mat in [(0, 1.21, "Ring"), (1.21, pi / 2, "Milk")]:
                angles = [i * pi / 2 + a + (b - a) * k / 9 for k in range(10)]
                pipe([(7.86, y + 0.37 * cos(t), 1.82 + 0.37 * sin(t)) for t in angles], 0.095, mat)
    for i, x in enumerate([0.3, 1.4, 0.4, -0.9, -1.5, -0.2]):
        deck(x, 6.7 + 3.65 * i, 1.85, 2, i in (1, 4), True)
    deck(0, -1, 4, 10)
    deck(0, 33, 4, 10)


def entrance():
    area((0, -1.44, 3.35), 2.2, 2, 0.17, (1, 0.79, 0.57), (0, 1, 0))
    area((0, -0.96, 2.88), 4, 1.35, 0.16, (0.55, 0.72, 1), (0, -0.1, -1))
    marker("spawn_cp1", 0, -4, 0.5)
    collider(-1.22, -2, 1, 1.18, 0.96, "towel")
    for y in [-2.36, -1.64]:
        box(-1.22, y, 0.69, 1, 0.086, 0.38, "Steel")
    for i in range(8):
        box(-1.22, -2 + (i - 3.5) * 0.133, 0.889, 1.22, 0.125, 0.072, "Milk")
    for z in [0.945, 0.98]:
        box(-1.22, -2, z, 1.18, 0.96, 0.04, "Pink", 0.017, "Detail", 3)
    for y in [-2.38, -2.31, -1.66]:
        box(-1.22, y, 1, 0.156 * 7, 0.034, 0.006, "Milk")
    wall(-1.91, -2, 1.76, 0.13, 2.09, 1.37, "Milk")
    box(-1.83, -2, 1.76, 0.037, 1.96, 1.23, "Coal")
    marker("chalk", -1.805, -2, 1.76)
    box(-1.9, -2, 2.71, 0.18, 2.75, 0.46, "Petrol")
    box(-1.8, -2, 2.71, 0.04, 2.66, 0.39, "Exit")
    label(-1.772, -2, 2.71, "LIFEGUARD ON DUTY", 0.223, "Coal", pi / 2)
    box(1.94, -1.7, 2.06, 0.085, 2.18, 0.52, "Milk")
    label(1.89, -1.7, 2.06, "NO RUNNING", 0.29, "Ring", -pi / 2)
    box(0, -0.44, 3.19, 3.94, 0.18, 0.68, "Petrol", 0.04)
    label(0, -0.54, 3.18, "01      L I D O", 0.48, "Milk")
    for d in [-1, 1]:
        x = d * 1.35
        collider(x, 0.4, 1.6, 1, 1.4, "barrier")
        box(x, 0.4, 0.535, 1, 1.4, 0.07, "Steel")
        wall(x, 0.4, 1.02, 0.9, 1.31, 0.9, "Milk", 0.065)
        box(x, 0.4, 0.63, 0.94, 1.35, 0.115, "Petrol")
        box(x, 0.4, 1.43, 0.98, 1.4, 0.22, "Chrome", 0.07, "Detail", 4)
        box(x, 0.4, 1.55, 0.996, 1.4, 0.1, "Pink", 0.046, "Detail", 4)
        for t in [-1, 1]:
            for k in [-1, 1]:
                rod(
                    (x + t * 0.443, 0.4 + k * 0.64, 0.55),
                    (x + t * 0.443, 0.4 + k * 0.64, 0.583),
                    0.028,
                    "Chrome",
                    6,
                )
        box(x, -0.266, 1.09, 0.63, 0.028, 0.38, "Steel")
        box(x, -0.29, 1.09, 0.59, 0.028, 0.34, "Coal")
        for k in [-1, 1]:
            rod((x, -0.318, 1.19), (x + k * 0.112, -0.318, 1.075), 0.024, "Go")
        rod((x, -0.318, 1.19), (x, -0.318, 0.98), 0.024, "Go")
        for j in range(3):
            box(x, -0.263, 0.77 + j * 0.037, 0.51, 0.016, 0.014, "Rubber")
        for i, (r, mat) in enumerate(
            [(0.21, "Steel"), (0.176, "Rubber"), (0.152, "Chrome"), (0.084, "Steel")]
        ):
            rod((d * (0.92 - 0.045 * i), 0.4, 1.12), (d * (0.87 - 0.045 * i), 0.4, 1.12), r, mat, 24)
        for angle in [-0.36, 1.73, 3.83]:

            def arm(t, d=d, angle=angle):
                return (
                    d * (0.8 - 0.51 * t),
                    0.4 + (0.1 + t * 0.44) * cos(angle),
                    1.12 + (0.1 + t * 0.44) * sin(angle),
                )

            rod(arm(0), arm(1), 0.035)
            rod(arm(0.02), arm(0.22), 0.055, "Steel")
            rod(arm(0.88), arm(1.04), 0.041, "Petrol")


def bind_joint(mesh, slot):
    attribute = mesh.attributes.new("_dock" if int(slot) < 0 else "_sway", "FLOAT", "POINT")
    attribute.data.foreach_set("value", [float(slot)] * len(mesh.vertices))


def assemble():
    groups = defaultdict(list)
    for (batch, radius, count), (vertices, faces, indices) in batches.items():
        batch, _, slot = batch.partition("@")
        mesh = bpy.data.meshes.new(batch)
        mesh.from_pydata(vertices, [], faces)
        for m in materials.values():
            mesh.materials.append(m)
        mesh.polygons.foreach_set("material_index", indices)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        if radius:
            bmesh.ops.bevel(
                bm, geom=bm.edges[:], offset=radius, segments=count, affect="EDGES", clamp_overlap=True
            )
        bm.normal_update()
        for f in bm.faces:
            f.smooth = batch in ("Rope", "Raft", "Noodle", "Ring", "Spray", "Flume") or (
                count > 1 and max(map(abs, f.normal)) < 0.999
            )
        if batch == "Turned" or (room == 6 and batch == "Wheel"):
            # Interpolate around barrels and formed bends, split end caps
            # and hard shoulders. Bake and export the same corner normals.
            for edge in bm.edges:
                edge.smooth = edge.calc_face_angle(pi) < radians(42)
            for face in bm.faces:
                face.smooth = len(face.verts) == 4
            if batch == "Turned":
                # Keep a temporary face selection across the join for the bake.
                sides = bm.faces.layers.int.new("barrel")
                for face in bm.faces:
                    face[sides] = int(face.smooth)
                batch = "Detail"
        uv = bm.loops.layers.uv.new("Surface")
        for f in bm.faces:
            axis = max(range(3), key=lambda i: abs(f.normal[i]))
            for loop in f.loops:
                p = loop.vert.co
                a, b = p[1 if axis == 0 else 0], p[1 if axis == 2 else 2]
                if batch == "Caps" and axis == 2:
                    b -= 0.05 * (round((p.y - 6.7) / 3.65) % 2)
                loop[uv].uv = (a / 1.6, b / 1.6)
        bm.to_mesh(mesh)
        bm.free()
        if slot:
            bind_joint(mesh, slot)
        obj = bpy.data.objects.new(batch, mesh)
        scene.collection.objects.link(obj)
        groups[batch].append(obj)
    for key, items in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = items[0]
        for o in items:
            o.select_set(True)
        if len(items) > 1:
            bpy.ops.object.join()
        items[0].name = key
    bpy.ops.object.select_all(action="DESELECT")
    for o in letters:
        o.select_set(True)
    bpy.context.view_layer.objects.active = letters[0]
    bpy.ops.object.convert(target="MESH")
    for obj in bpy.context.selected_objects:
        if "joint" in obj:
            bind_joint(obj.data, obj["joint"])
    bpy.ops.object.join()
    bpy.context.object.name = "Wayfinding"
    for name in ("Rope", "Raft", "Noodle", "Ring", "Grille", "Pad", "Bank", "Wheel", "Board", "Leaf"):
        if name in bpy.data.objects:
            bpy.data.objects[name].hide_render = True


def preview():
    water = material("Water", "43c1ba", 0.028)
    bs = water.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Transmission Weight"].default_value = 0.74
    bs.inputs["IOR"].default_value = 1.333
    normal = water.node_tree.nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = 0.03
    tex = texture(water.node_tree.nodes, "ripple0", True)
    water.node_tree.links.new(tex.outputs[0], normal.inputs[1])
    water.node_tree.links.new(normal.outputs[0], bs.inputs["Normal"])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, pool_end / 2, 0))
    surface = bpy.context.object
    surface.scale = (22, pool_end, 1)
    surface.data.materials.append(water)
    for uv in surface.data.uv_layers.active.data:
        uv.uv *= 31
    height = [0, 3.88, 4.6, 5.8, 16.5][room]
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, pool_end / 2, height / 2))
    mist = bpy.context.object
    mist.scale = (21, pool_end, height - 0.012)
    fog = bpy.data.materials.new("Mist")
    fog.use_nodes = True
    nodes = fog.node_tree.nodes
    volume = nodes.new("ShaderNodeVolumeScatter")
    volume.inputs["Density"].default_value = 0.009
    volume.inputs["Anisotropy"].default_value = 0.26
    output = nodes.get("Material Output")
    nodes.remove(nodes.get("Principled BSDF"))
    fog.node_tree.links.new(volume.outputs[0], output.inputs["Volume"])
    mist.data.materials.append(fog)
    bpy.ops.object.camera_add()
    scene.camera = cam = bpy.context.object
    cam.data.lens = 20
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
    draft = "--preview" in sys.argv
    scene.render.resolution_percentage = 55 if draft else 100
    scene.cycles.samples = 16 if draft else 128
    scene.cycles.use_denoising = True
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.49 if room == 4 else 0.12 if room == 3 else 0.22
    copies = [] if room == 1 else halls.preview_floats()
    for key, eye, target in views:
        cam.location = eye
        cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str((cache if draft else previews) / (f"cycles-{room}-" + key + ".png"))
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(surface, do_unlink=True)
    bpy.data.objects.remove(mist, do_unlink=True)
    for instance in copies:
        bpy.data.objects.remove(instance, do_unlink=True)


sys.path.insert(0, str(here))
sys.modules["lido_kit"] = sys.modules[__name__]
if room == 1:
    hall()
    fittings()
    entrance()
    views = [("hall", (1.32, 3.66, 2.15), (-2, 12, 1.25)), ("gate", (0, -3.86, 1.94), (0, 5, 1.65))]
else:
    if room >= 9:
        import deep

        deep.build()
    elif room >= 5:
        import plant

        plant.build()
    else:
        import halls

        views = getattr(halls, ["", "", "lap", "fountains", "tower"][room])()
import lived

lived.populate()
import landmarks
landmarks.build()
assemble()
bpy.data.objects["room"]["emitters"] = emitters
if pivots:
    bpy.data.objects["room"]["pivots"] = [v for row in pivots for v in row]
if foundations:
    bpy.data.objects["room"]["foundations"] = foundations
if "--preview" in sys.argv and room < 5:
    preview()


def bake():
    shell = bpy.data.objects["Bath"]
    caps = bpy.data.objects.get("Caps")
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = shell
    shell.select_set(True)
    mesh = shell.data
    mesh.uv_layers.new(name="Bounce")
    mesh.uv_layers.active_index = 1
    mesh.uv_layers[0].active_render = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=radians(65),
        island_margin=0.0024,
        margin_method="FRACTION",
        rotate_method="AXIS_ALIGNED",
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    light = bpy.data.images.new("Bounce", 2048, 2048, float_buffer=True)
    for mat in materials.values():
        nodes = mat.node_tree.nodes
        node = nodes.new("ShaderNodeTexImage")
        node.image = light
        nodes.active = node
    # Bake the continuous bed, then transfer its affine UVs to the individual
    # bevelled tiles. This keeps hundreds of tiny UV islands out of the atlas.
    if caps:
        caps.hide_render = True
    scene.cycles.samples = 512 if room == 1 else 320
    scene.render.bake.margin_type = "EXTEND"
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=4, uv_layer="Bounce")
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = -2.5
    light.save_render(str(cache / "bounce.png"), scene=scene)
    scene.view_settings.exposure = 0
    scene.view_settings.view_transform = "AgX"
    if not caps:
        mesh.uv_layers.active_index = 0
        return
    caps.hide_render = False
    from mathutils.interpolate import poly_3d_calc

    beds = []
    for f in mesh.polygons:
        if names[f.material_index] == "Mortar" and f.normal.z > 0.999 and f.area > 1:
            coords = [mesh.vertices[i].co for i in f.vertices]
            uvs = [mesh.uv_layers[1].data[i].uv for i in f.loop_indices]
            beds.append((f.center.copy(), coords, uvs))
    assert len(beds) == 6
    dest = caps.data.uv_layers.new(name="Bounce")
    mapped = []
    for v in caps.data.vertices:
        p = v.co.copy()
        center, coords, uvs = min(beds, key=lambda item: abs(p.y - item[0].y))
        p.z = center.z
        weights = poly_3d_calc(coords, p)
        # Store once per vertex, then expand to corners below.
        mapped.append(sum((u * w for u, w in zip(uvs, weights)), Vector((0, 0))))
    for loop in caps.data.loops:
        dest.data[loop.index].uv = mapped[loop.vertex_index]
    mesh.uv_layers.active_index = 0
    caps.data.uv_layers.active_index = 0


def filter_barrels(mesh):
    """Denoise the Cycles irradiance along continuous curved metal only."""
    sides = mesh.attributes.get("barrel")
    if sides is None:
        return
    # A single noisy corner can streak down metres of straight pipe.
    # Average neighbouring samples on the surface, never across a split
    # normal, end cap, or the long edges between the bends.
    corners = defaultdict(list)
    neighbours = defaultdict(set)
    normals = mesh.corner_normals
    for face, side in zip(mesh.polygons, sides.data):
        if not side.value:
            continue
        keys = []
        for i in face.loop_indices:
            key = mesh.loops[i].vertex_index, normals[i].vector.to_tuple(4)
            corners[key].append(i)
            keys.append(key)
        for a, b in zip(keys, keys[1:] + keys[:1]):
            if (mesh.vertices[a[0]].co - mesh.vertices[b[0]].co).length < 0.1:
                neighbours[a].add(b)
                neighbours[b].add(a)

    data = mesh.color_attributes["Bounce"].data

    def mean(values):
        values = list(values)
        return sum(values, Vector((0, 0, 0, 0))) / len(values)

    light = {k: mean(Vector(data[i].color) for i in indices) for k, indices in corners.items()}
    for _ in range(4):
        light.update(
            {
                k: light[k].lerp(mean(light[j] for j in adjacent), 0.55)
                for k, adjacent in neighbours.items()
            }
        )
    for k, indices in corners.items():
        for i in indices:
            data[i].color = light[k]
    mesh.attributes.remove(sides)


def bake_fixtures():
    # A lightmap chart per curved fitting or letter would waste more area
    # on padding than on shading. Store their diffuse bake at mesh corners.
    scene.cycles.samples = 384 if room == 6 else (96 if room >= 5 else 256)
    for name in ["Detail", "Wayfinding", "Flume"]:
        if name not in bpy.data.objects:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        obj = bpy.data.objects[name]
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        obj.data.color_attributes.new(name="Bounce", type="FLOAT_COLOR", domain="CORNER")
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS")
        filter_barrels(obj.data)
    scene.render.bake.target = "IMAGE_TEXTURES"


def export():
    # WebP and packed ORM are attached by pack.mjs. Keep the emission nodes.
    for m in materials.values():
        if "finish" in m:
            m.use_nodes = False
    bpy.ops.export_scene.gltf(
        filepath=str(cache / "shell.glb"),
        export_extras=True,
        export_attributes=True,
        export_format="GLB",
        export_image_format="NONE",
        export_vertex_color="ACTIVE",
    )
    if room == 1:
        # Uncompressed source for the offshore scale view.
        (cache / "turnstiles.glb").write_bytes((cache / "shell.glb").read_bytes())


if "--preview" not in sys.argv:
    bake_fixtures()
    bake()
    if "--no-preview" not in sys.argv and room < 5:
        preview()
    export()
