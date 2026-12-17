"""Check the review bundle with standard Python, without launching Blender."""

import json
import math
import struct
from pathlib import Path

root = Path(__file__).resolve().parent
models = root.parents[1] / "public/kit"
items = json.loads((root / "kit.json").read_text())
page = (root / "gallery.html").read_text(encoding="utf8")
assert json.loads(page.split('id="offline">')[1].split("</script>")[0]) == items
assert [a["number"] for a in items] == list(range(1, 60))
assert {a["glb"] for a in items} == {f.name for f in models.glob("*.glb")}
renders = {r for a in items for r in a["renders"]}
assert renders == {f.name for f in (root / "renders").glob("*.png")}


def check(row):
    key = f"{row['number']:02}-{row['slug']}"
    assert row["glb"] == key + ".glb"
    assert row["renders"] == [key + ".png"] + ([key + "-b.png"] if row["moves"] else [])
    assert row["name"] and row["category"] and row["role"]
    for file in row["renders"]:
        with (root / "renders" / file).open("rb") as image:
            header = image.read(24)
            assert header.startswith(b"\x89PNG\r\n\x1a\n")
            assert struct.unpack_from(">II", header, 16) == (1600, 1000)
    data = (models / row["glb"]).read_bytes()
    magic, version, size, length = struct.unpack_from("<4sIII", data)
    assert (magic, version, size) == (b"glTF", 2, len(data))
    doc = json.loads(data[20 : 20 + length])
    assert all("bufferView" in i for i in doc.get("images", []))
    assert len(doc["meshes"]) == 1
    assert bool(doc.get("animations")) == row["moves"]
    access = doc["accessors"]
    prim = doc["meshes"][0]["primitives"]
    assert sum(access[p["indices"]]["count"] for p in prim) == 3 * row["triangles"]
    bounds = [access[p["attributes"]["POSITION"]] for p in prim]
    for axis, actual in zip((0, 2, 1), row["size"]):
        span = max(a["max"][axis] for a in bounds) - min(a["min"][axis] for a in bounds)
        assert math.isclose(span, actual, abs_tol=0.001), (row["name"], span, actual)
    if row["moves"]:
        assert any(c["target"]["path"] == "weights" for c in doc["animations"][0]["channels"])
        deltas = [access[t["POSITION"]] for p in prim for t in p["targets"]]
        assert max(abs(x) for d in deltas for x in d["min"] + d["max"]) > 0.01, key


for item in items:
    check(item)
print(len(items), "models,", sum(a["moves"] for a in items), "animated,", len(renders), "renders")
