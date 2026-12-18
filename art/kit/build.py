"""Run with blender -b --factory-startup --python-exit-code 1 -P art/kit/build.py -- [numbers]."""

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import carriers  # noqa: F401
import deep_parts  # noqa: F401
import numpy as np
import pieces  # noqa: F401
import plant_parts  # noqa: F401
import studio as s

out = s.ROOT / "renders"
dest = s.ROOT.parents[1] / "public/kit"
out.mkdir(exist_ok=True)
dest.mkdir(parents=True, exist_ok=True)
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
preview = "draft" in args
if preview:
    out = s.ROOT / "draft"
    out.mkdir(exist_ok=True)
manifest = s.ROOT / "kit.json"
records = {r["number"]: r for r in json.loads(manifest.read_text())} if manifest.exists() else {}
groups = ["Climb and platform", "Balance", "Timed and moving", "Hazards", "Landmarks"]


def build(num):
    fn, name, role, moves, az, el = s.catalog[num]
    slug = re.sub("[^a-z0-9]+", "-", name.lower()).strip("-")
    key = f"{num:02}-{slug}"
    print("Building", key, flush=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "OPTIX"
    if any(d.use for d in prefs.devices):
        scene.cycles.device = "GPU"
    scene.cycles.samples = 8 if preview else 48
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.volume_bounces = 1
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 40 if preview else 100
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.color_mode = "RGB"
    s.init()
    fn(0)
    obj, origin = s.assemble(key)
    obj["role"] = role
    obj["number"] = num
    obj["moves"] = moves
    xyz = np.array([v.co[:] for v in obj.data.vertices])
    size = np.ptp(xyz, axis=0).round(3).tolist()
    scene.frame_end = 97
    if moves:
        fn(1)
        other, _ = s.assemble("Pose", origin)
        assert len(other.data.vertices) == len(obj.data.vertices)
        # Keep both endpoints above the review tiles, including a sinking pose.
        lift = -min(0, min(v.co.z for v in other.data.vertices))
        for mesh in (obj.data, other.data):
            for v in mesh.vertices:
                v.co.z += lift
        xyz[:, 2] += lift
        obj.shape_key_add(name="Basis")
        morph = obj.shape_key_add(name="Action")
        for a, b in zip(morph.data, other.data.vertices):
            a.co = b.co
        xyz = np.vstack((xyz, np.array([v.co[:] for v in other.data.vertices])))
        bpy.data.objects.remove(other, do_unlink=True)
        for f, value in [(1, 0), (49, 1), (97, 0)]:
            morph.value = value
            morph.keyframe_insert("value", frame=f)
    scene.frame_set(1)
    if not preview:
        path = dest / (key + ".glb")
        bpy.ops.export_scene.gltf(
            filepath=str(path),
            export_extras=True,
            export_format="GLB",
            export_animations=moves,
            export_morph_normal=True,
        )
        data = path.read_bytes()
        doc = json.loads(data[20 : 20 + int.from_bytes(data[12:16], "little")])
        tris = sum(
            doc["accessors"][p["indices"]]["count"] // 3
            for mesh in doc["meshes"]
            for p in mesh["primitives"]
        )
        assert not moves or doc.get("animations")
    s.studio(xyz, az, el)
    images = []
    for f, suffix in [(1, ""), (49, "-b")] if moves else [(1, "")]:
        scene.frame_set(f)
        images.append(key + suffix + ".png")
        scene.render.filepath = str(out / images[-1])
        bpy.ops.render.render(write_still=True)
    if not preview:
        records[num] = {
            "number": num,
            "slug": slug,
            "name": name,
            "category": "Suspension and floats"
            if num >= 60
            else groups[sum(num > i for i in (12, 20, 33, 41))],
            "size": size,
            "role": role,
            "moves": moves,
            "renders": images,
            "glb": path.name,
            "triangles": tris,
        }
        manifest.write_text(json.dumps([records[k] for k in sorted(records)], indent=2) + "\n")


for i in [int(i) for i in args if i.isnumeric()] or sorted(s.catalog):
    build(i)


if not preview:
    # File URLs cannot fetch JSON in most browsers. Keep the fallback in sync.
    gallery = s.ROOT / "gallery.html"
    html = gallery.read_text(encoding="utf8")
    fallback = json.dumps([records[k] for k in sorted(records)], separators=(",", ":"))
    html = re.sub(r'(?s)(id="offline">).*?(</script>)', lambda m: m[1] + fallback + m[2], html)
    gallery.write_text(html, encoding="utf8")
