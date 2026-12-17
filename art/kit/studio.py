"""Metric lofts, hard surfaces, vinyl and the common Cycles review set."""

from collections import defaultdict
from math import cos, pi, sin
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix
from mathutils import Vector as V

ROOT = Path(__file__).resolve().parent
TAU = 2 * pi
D = (-1, 1)
catalog = {}


def piece(num, name, role, moves=False, angle=32, elevation=26):
    def register(fn):
        catalog[num] = (fn, name, role, moves, angle, elevation)
        return fn

    return register


# Palette of the Lido. Colour, roughness, metalness and optional emission.
palette = {
    "snow": ("faf7ed", 0.28),
    "chalk": ("cee0dd", 0.32),
    "tile": ("ffffff", 0.22),
    "wet": ("a8dfdf", 0.065),
    "teal": ("067880", 0.23),
    "pool": ("1dbbbd", 0.18),
    "navy": ("104258", 0.34),
    "coal": ("092233", 0.46),
    "pink": ("ff91b4", 0.25),
    "iris": ("ab98de", 0.25),
    "mint": ("70decb", 0.22),
    "red": ("ff5039", 0.29),
    "gold": ("ffca63", 0.34),
    "steel": ("94aeb8", 0.31, 0.72),
    "chrome": ("e8f5ff", 0.15, 0.94),
    "rubber": ("153540", 0.7),
    "linen": ("f9beb6", 0.82),
    "sand": ("d9b588", 0.6),
    "leaf": ("267d60", 0.36),
    "lime": ("97c951", 0.43),
    "moss": ("5f8545", 0.39),
    "mud": ("384b30", 0.5),
    "water": ("34bdcb", 0.085, 0.16),
    "foam": ("cffbfa", 0.2, 0, 0.33),
    "glass": ("80c6ce", 0.1, 0.32),
    "lamp": ("fff1cf", 0.26, 0, 4),
    "ice": ("adfcff", 0.22, 0, 3),
    "green": ("18ffad", 0.2, 0, 1.4),
    "amber": ("ff7436", 0.34, 0, 1.4),
    "slab": ("aabdb9", 0.56),
    "floor": ("ffffff", 0.32),
}


def maps():
    # 8 x 8 glazed ceramic squares with mineral variation and bevelled grout.
    y, x = np.indices((512, 512))
    edge = np.minimum(31.5 - abs(x % 64 - 31.5), 31.5 - abs(y % 64 - 31.5))
    rng = np.random.default_rng(19)
    grain = rng.normal(size=edge.shape)
    tone = rng.normal(0, 0.018, (8, 8))[y // 64, x // 64]
    line = np.clip((edge - 0.5) / 1.9, 0, 1)
    height = 0.7 * line + 0.016 * grain
    dy, dx = np.gradient(height)
    normal = np.stack([-dx, -dy, np.ones_like(dx)], 2)
    normal = normal / np.linalg.norm(normal, axis=2)[:, :, None] * 0.5 + 0.5

    def image(name, data, linear=False):
        im = bpy.data.images.new(name, 512, 512, alpha=False)
        if linear:
            im.colorspace_settings.name = "Non-Color"
        im.pixels.foreach_set(np.dstack((data, np.ones_like(line))).astype("f").ravel())
        im.pack()
        return im

    base = (0.87 + 0.009 * grain + tone) * (0.62 + 0.38 * line)
    return image("Porcelain", base[:, :, None] * [0.98, 1, 0.985]), image("Joint", normal, True)


materials = {}


def init():
    global albedo, bump
    albedo, bump = maps()
    for name, (color, r, *extra) in palette.items():
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        bs = nodes.get("Principled BSDF")
        col = tuple((int(color[i : i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1,)
        bs.inputs["Base Color"].default_value = col
        bs.inputs["Roughness"].default_value = r
        if extra:
            bs.inputs["Metallic"].default_value = extra[0]
        if len(extra) > 1:
            bs.inputs["Emission Color"].default_value = col
            bs.inputs["Emission Strength"].default_value = extra[1]
        if name in ("tile", "wet", "floor"):
            link = mat.node_tree.links.new
            tex = nodes.new("ShaderNodeTexImage")
            tex.image = albedo
            if name == "floor":
                tex.image = albedo.copy()
                tex.image.name = "Pale mint"
                tex.image.pixels[:] = (
                    np.array(albedo.pixels[:]).reshape(-1, 4) * [0.81, 0.91, 0.91, 1]
                ).ravel()
            link(tex.outputs[0], bs.inputs[0])
            tex = nodes.new("ShaderNodeTexImage")
            tex.image = bump
            normal = nodes.new("ShaderNodeNormalMap")
            normal.inputs["Strength"].default_value = 0.67 if name != "floor" else 0.35
            link(tex.outputs[0], normal.inputs[1])
            link(normal.outputs[0], bs.inputs["Normal"])
        materials[name] = mat


parts = defaultdict(lambda: [[], []])


def loft(rows, m, loop=False):
    verts, faces = parts[m]
    start = len(verts)
    n = len(rows[0])
    for row in rows:
        verts.extend(row)
    last = start + (len(rows) - 1) * n
    if not loop:
        faces.append(tuple(reversed(range(start, start + n))))
        faces.append(tuple(range(last, last + n)))
    for j in range(len(rows) if loop else len(rows) - 1):
        a = start + j * n
        b = start + ((j + 1) % len(rows)) * n
        for i in range(n):
            k = (i + 1) % n
            faces.append((a + i, a + k, b + k, b + i))


def box(x, y, z, w, l, h, m="snow", r=0.014, rot=0):
    # Rounded plan with a small rolled lip along both long edges.
    r = min(r, w * 0.48, l * 0.48)
    b = min(r * 0.67, h * 0.45)
    mat = Matrix.Rotation(rot, 3, "Z") if isinstance(rot, (int, float)) else rot
    center = V((x, y, z))
    rows = []
    for dz, rad in [(-h / 2, r - b), (-h / 2 + b, r), (h / 2 - b, r), (h / 2, r - b)]:
        row = []
        for i, (a, c) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
            for j in range(4 if r > 0.025 else 2):
                t = (i + j / (3 if r > 0.025 else 1)) * pi / 2
                row.append(
                    center + mat @ V((a * (w / 2 - r) + rad * cos(t), c * (l / 2 - r) + rad * sin(t), dz))
                )
        rows.append(row)
    loft(rows, m)


def tube(points, r, m="chrome", n=16, loop=False):
    points = list(map(V, points))
    rows = []
    for i, p in enumerate(points):
        a = points[i - 1] if i or loop else p
        b = points[(i + 1) % len(points)] if i + 1 < len(points) or loop else p
        t = (b - a).normalized()
        if i == 0:
            u = V((0, 0, 1)) if abs(t.z) < 0.94 else V((1, 0, 0))
        v = t.cross(u).normalized()
        u = v.cross(t).normalized()
        radius = r[i] if isinstance(r, list) else r
        rows.append([p + radius * (u * cos(j * TAU / n) + v * sin(j * TAU / n)) for j in range(n)])
    loft(rows, m, loop)


def rod(a, b, r, m="chrome", n=16):
    a, b = V(a), V(b)
    v = b - a
    d = min(0.2, r * 0.15 / v.length)
    tube([a, a + d * v, b - d * v, b], [0.88 * r, r, r, 0.88 * r], m, n)


def post(x, y, z, h, r, m="chrome", n=16):
    rod((x, y, z), (x, y, z + h), r, m, n)


def hoop(x, y, z, r, s, m="chrome", vertical=False, n=48):
    tube(
        [
            (x + r * cos(a), y if vertical else y + r * sin(a), z + r * sin(a) if vertical else z)
            for a in [TAU * i / n for i in range(n)]
        ],
        s,
        m,
        10,
        True,
    )


def ball(x, y, z, w, l, h, m, n=20):
    loft(
        [
            [
                (x + w * cos(a) * cos(b), y + l * sin(a) * cos(b), z + h * sin(b))
                for a in [TAU * i / n for i in range(n)]
            ]
            for b in [1.566 * (j / 6 - 1) for j in range(13)]
        ],
        m,
    )


def label(x, y, z, text, size, m="snow", flat=False, angle=0):
    curve = bpy.data.curves.new("Type", "FONT")
    curve.body = text
    curve.size = size
    curve.align_x = curve.align_y = "CENTER"
    curve.resolution_u = 4
    ob = bpy.data.objects.new(text, curve)
    bpy.context.scene.collection.objects.link(ob)
    ob.rotation_euler = (0 if flat else pi / 2, 0, angle)
    ob.location = (x, y, z)
    bpy.context.view_layer.update()
    mesh = ob.to_mesh()
    verts, faces = parts[m]
    start = len(verts)
    verts.extend([ob.matrix_world @ v.co for v in mesh.vertices])
    faces.extend(tuple(start + i for i in p.vertices) for p in mesh.polygons)
    ob.to_mesh_clear()
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.curves.remove(curve)


def assemble(name, origin=None):
    data = bpy.data.meshes.new(name)
    verts = []
    faces = []
    for m, (v, f) in parts.items():
        k = len(verts)
        faces.extend([tuple(i + k for i in face) for face in f])
        verts.extend(v)
        data.materials.append(materials[m])
    xyz = np.array(verts)
    if origin is None:
        origin = (xyz.max(0) + xyz.min(0)) / 2
        origin[2] = xyz[:, 2].min()
    data.from_pydata((xyz - origin).tolist(), [], faces)
    data.polygons.foreach_set(
        "material_index",
        np.repeat(np.arange(len(parts), dtype="i"), [len(f) for _, f in parts.values()]).astype("i"),
    )
    parts.clear()
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    for e in bm.edges:
        e.smooth = e.calc_face_angle(0) < 0.96
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(data)
    bm.free()
    data.update()
    uv = data.uv_layers.new()
    for f in data.polygons:
        material = data.materials[f.material_index].name
        if material not in ("tile", "wet", "floor"):
            continue
        axis = max(range(3), key=lambda j: abs(f.normal[j]))
        u, v = [a for a in range(3) if a != axis]
        for k in f.loop_indices:
            p = data.vertices[data.loops[k].vertex_index].co
            scale = 1.6 if material == "floor" else 0.8
            uv.data[k].uv = (p[u] / scale, p[v] / scale)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj, origin


def lamp(p, target, size, watts, col, aspect=1):
    data = bpy.data.lights.new("Softbox", "AREA")
    data.shape = "RECTANGLE"
    data.energy = watts
    data.size = size
    data.size_y = size * aspect
    data.color = col
    ob = bpy.data.objects.new("Softbox", data)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = p
    ob.rotation_euler = (V(target) - V(p)).to_track_quat("-Z", "Y").to_euler()


def studio(points, angle, elevation):
    scene = bpy.context.scene
    az, el = angle * pi / 180, elevation * pi / 180
    front = V((sin(az), -cos(az), 0))
    right = V((cos(az), sin(az), 0))
    view = front * cos(el) + V((0, 0, sin(el)))
    up = right.cross(view) * -1

    def limits(axis):
        values = points @ np.array(axis)
        return values.min(), values.max()

    x0, x1 = limits(right)
    y0, y1 = limits(up)
    # A freestanding survey rule, with a division every ten centimetres.
    scale = max(3.6, (x1 - x0) * 1.28, (max(y1, 1.8 * cos(el)) - min(y0, 0)) * 1.96)
    x = x1 + 0.085 * scale
    cx, cy = right.x * x, right.y * x
    post(cx, cy, 0, 0.03, 0.105, "navy", 32)
    box(cx, cy, 0.91, 0.057, 0.04, 1.8, "navy", 0.006, az)
    for i in range(18):
        p = right * x + front * 0.022
        if i % 2:
            box(p.x, p.y, 0.06 + i * 0.1, 0.054, 0.006, 0.099, "snow", 0.002, az)
        if i % 5 == 4:
            p += right * 0.034
            box(p.x, p.y, 0.11 + i * 0.1, 0.1, 0.01, 0.008, "navy", 0.002, az)
    box(cx, cy, 1.878, 0.35, 0.046, 0.14, "navy", 0.013, az)
    p = right * x + front * 0.026
    label(p.x, p.y, 1.878, "1.8 m", 0.104, "snow", angle=az)
    box(0, 0, -0.06, 90, 90, 0.12, "floor")
    assemble("Studio", np.zeros(3))
    center = right * ((x0 + x1) / 2 + scale * 0.042) + up * ((max(y1, 1.94 * cos(el)) + min(y0, 0)) / 2)
    cam = bpy.data.cameras.new("Review")
    cam.type = "ORTHO"
    cam.ortho_scale = scale
    obj = bpy.data.objects.new("Review", cam)
    scene.collection.objects.link(obj)
    obj.location = center + view * 14
    obj.rotation_euler = (-view).to_track_quat("-Z", "Y").to_euler()
    scene.camera = obj
    lamp((-3, -4, 6), (0, 0, 1), 3, 780, (1, 0.92, 0.86))
    lamp((1, 4, 5), (0, 0, 1), 5, 910, (0.7, 0.95, 1), 0.32)
    lamp((5, -1, 4), (0, 0, 0.6), 2.3, 300, (0.74, 0.91, 1), 0.32)
    scene.world = bpy.data.worlds.new("Skylight")
    scene.world.color = (0.28, 0.4, 0.44)
    # A light suspended mist over the set.
    fog = bpy.data.materials.new("Mist")
    fog.use_nodes = True
    nodes = fog.node_tree.nodes
    nodes.remove(nodes.get("Principled BSDF"))
    vol = nodes.new("ShaderNodeVolumeScatter")
    vol.inputs["Density"].default_value = 0.0035
    fog.node_tree.links.new(vol.outputs[0], nodes["Material Output"].inputs["Volume"])
    bpy.ops.mesh.primitive_cube_add(size=40)
    bpy.context.object.data.materials.append(fog)


def place(fn, xyz=(0, 0, 0), axis="Z", angle=0, scale=(1, 1, 1)):
    start = {k: len(v[0]) for k, v in parts.items()}
    fn()
    mat = Matrix.Rotation(angle, 3, axis) @ Matrix.Diagonal(V(scale))
    for k, (pts, _) in parts.items():
        for i in range(start.get(k, 0), len(pts)):
            pts[i] = V(xyz) + mat @ V(pts[i])
