"""Blender -b -t 6 -P art/turnstiles/strata.py
Then run node art/turnstiles/arrival.mjs and node art/turnstiles/pack.mjs creature.
Coordinates in metres. Local +Z through the pupil, +Y towards the upper lid.
"""
from math import cos, sin, exp, log, sqrt, pi
from pathlib import Path

import bpy
from mathutils import Vector, noise

root = Path(__file__).resolve().parents[2]
cache = root / "art/turnstiles/build"
cache.mkdir(exist_ok=True)
tau = 2 * pi


def grid(name, segments, rows, point, count=1):
    verts, faces, weights = [], [], []
    for k in range(count):
        start = len(verts)
        for j in range(rows + 1):
            for i in range(segments):
                xyz = point(i * tau / segments, j / rows, k)
                x, y, z = xyz
                verts.append((x, -z, y))
                if name == "Lid":
                    weights.append(j / rows)
                if j:
                    a = start + (j - 1) * segments
                    b, c = a + i, a + (i + 1) % segments
                    faces.append((b, b + segments, c + segments, c))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    if weights:
        mesh.attributes.new("_rim", 'FLOAT', 'POINT').data.foreach_set("value", weights)
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (.022, .039, .043, 1)
    mat.roughness = .09 if name == "Eye" else .79
    mesh.materials.append(mat)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, mesh))


def globe(a, t, k):
    b = t * pi
    return 12 * cos(a) * sin(b), 12 * sin(a) * sin(b), 12 * cos(b)


def lid(a, t, k):
    # Roll of cartilage wrapped around the cornea. The radial seam
    # parameter is retained for the GPU to draw the two margins together.
    x = cos(a) * (11.35 + 3.35 * t)
    y = sin(a) * (7.95 + 4.36 * t) * (1 + .08 * cos(a + .5)) + .46 * cos(2*a)
    z = sqrt(max(.25, 144 - x*x - y*y) + 3)
    rim = exp(-((t - .07) * 13)**2)
    rolls = sin(20*t + .42*sin(a*7)) * sin(t*pi)
    return x, y, z + .25 + .27*rim + .49*rolls + 1.72*t - 10*t**12


def shelf(a, t, k):
    # Log spacing retains tiny creases immediately around the globe.
    d = 3.7 * (exp(5.96*t) - 1)
    p = a + .067 * sin(7*t + a)
    x = (10 + d * (1.28 + .18*sin(5*p))) * cos(a)
    y = (8 + d * (.87 + .12*cos(3*p))) * sin(a)
    fold = d + .11*d*sin(3*p) + .042*d*sin(9*p) + .013*d*sin(21*p)
    crest = 3.7*exp(-((fold-6)/4)**2) + 2.8*exp(-((fold-17)/7)**2)
    steps = 1.54*sin(fold*.67+.55*sin(p*8)) + .63*sin(fold*1.43 + sin(3*p))
    rock = noise.fractal(Vector((x*.06, y*.06, 1.7)), .84, 2, 4)
    z = -2 + crest + steps*exp(-d/38) + 1.21*rock
    z += min(1,d/28)*(4.7*sin(p*5+t*16)+2.15*cos(p*8-t*10))
    z -= .125*d + .00042*d*d
    return x, y, z


def rootlet(a, t, k):
    # Split, fluted buttresses continue below the escarpment.
    side = -1 if k % 2 else 1
    b = k * 2.39996
    axis = Vector((cos(b), sin(b), 0))
    tangent = Vector((-sin(b), cos(b), 0))
    curl = 39*sin(7*t+b) + 89*side*t
    extent = 96+25*(k%4)+217*t+32*sin(9*t+b)
    z = -116 + 145*sin(4.6*t+.39) - t*t*1320
    radius = (18 + 6*sin(b))*(1-.86*t)*(.91+.06*cos(a*5+11*t)+.04*sin(a*11-27*t))
    radius *= min(1., (1-t)*35)
    v = axis*(extent+radius*cos(a)) + tangent*(curl+radius*sin(a))
    # Grow out of the underside at the exact height of the local strata.
    # Keep the root embedded when the shelf flexes and taper its far end.
    if t < .26:
        spread = 19*cos(a)
        anchor = shelf(b + .13*sin(a), log(1 + (96+25*(k%4)+spread)/3.7)/5.96, 0)
        u = t / .26
        u = u*u*(3-2*u)
        x, y, h = anchor
        return x+(v.x-x)*u, y+(v.y-y)*u, h+1-(h-z+1)*u-24*t*(1-u)
    return v.x, v.y, z


for near in [False, True]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    grid("Eye", 128, 68, globe)
    grid("Lid", 160, 32, lid)
    grid("Strata", 480 if near else 96, 340 if near else 79, shelf)
    grid("Vault", 48 if near else 12, 126 if near else 32, rootlet, 13)
    bpy.ops.export_scene.gltf(
        filepath=str(cache / "near.glb" if near else root / "public/assets/leviathan.glb"),
        export_format="GLB", export_attributes=True, export_image_format="NONE")
