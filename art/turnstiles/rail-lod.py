"""Run from repo root with Blender -b --factory-startup --python art/turnstiles/rail-lod.py."""
import bpy
import json
from math import cos, sin, pi, hypot
from pathlib import Path

# Same open half torus as the Three.js ladder template, in metres.
points, triangles = [], []
for j in range(21):
    a = pi*j/20
    for i in range(10):
        b = pi*i/5
        r = .2 + .036*cos(b)
        points.append((r*cos(a), r*sin(a), .036*sin(b)))
        if j:
            u, v = (j-1)*10+i, (j-1)*10+(i+1)%10
            triangles.extend(((u, u+10, v), (v, u+10, v+10)))
mesh = bpy.data.meshes.new("Return")
mesh.from_pydata(points, [], triangles)
arc = bpy.data.objects.new("Return", mesh)
bpy.context.collection.objects.link(arc)
simplify = arc.modifiers.new("Distant return", 'DECIMATE')
simplify.ratio = .42
simple = arc.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
pos, normal = [], []
for vertex in simple.vertices:
    x,y,z = vertex.co
    r = hypot(x,y)
    # Project the collapsed vertices back onto the stock tube and
    # reconstruct radial normals so the highlight survives decimation.
    d = hypot(r-.2,z)
    axis = [x/r*(r-.2)/d, y/r*(r-.2)/d, z/d]
    normal.extend(round(a,6) for a in axis)
    pos.extend(round(p + .036*a,7) for p,a in zip((.2*x/r,.2*y/r,0),axis))
indices = [i for f in simple.polygons for i in f.vertices]
assert 0 < len(indices) < 1200
Path("src/rail-lod.json").write_text(json.dumps(dict(pos=pos, normal=normal, indices=indices), separators=(',', ':'))+'\n')
