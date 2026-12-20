"""Compare two BENCH runs. Requires Pillow. Use patterns like 'runA{}' for height."""
import json
import sys
from pathlib import Path
from statistics import mean
from PIL import Image, ImageChops, ImageStat

names = "1-1 1-2 1-3 1-4 2-1 2-2 2-3 2-4 3-1 3-2 3-3 3-4 Dry Entry".split()
rooms = list(range(1, 14)) + ["impact"]
passes = [
    "Physics", "Pose", "Wet footprints", "Water setup", "Thin film", "Swell",
    "Water + foam", "Capillaries", "Feedback", "MPM transfer", "MPM seed",
    "MPM scatter", "MPM grid", "MPM gather", "MPM pack", "MPM copy", "MPM submit", "MPM return", "Light atlas",
    "Condensation", "Ocean", "Shadow", "Mirror", "Planar", "Window", "Sediment",
    "Underwater", "Puddles", "Refraction", "Peeker depth", "Room + surface",
    "Breach", "Particle fluid", "Spray", "Gaze", "Bubbles", "Post",
]
failed = []


def row(items):
    print("| " + " | ".join(items) + " |")


def header(cols):
    row(cols)
    row(["---"] + ["---:"] * (len(cols) - 1))


def compare(a, b):
    with Image.open(a) as x, Image.open(b) as y:
        assert x.size == y.size
        delta = ImageChops.difference(x.convert("RGB"), y.convert("RGB"))
        stats = ImageStat.Stat(delta)
        bad = sum(sum(delta.histogram()[i+9:i+256]) for i in (0, 256, 512))
        error = mean(stats.mean)
        fraction = bad / (3 * x.width * x.height)
        if error > .05 or fraction > .002:
            failed.append(str(b))
        return f"{error:.5f}", f"{100*fraction:.4f}%"


def results(folder):
    data = [json.loads((folder / f"{n}.json").read_text())["result"] for n in rooms]
    for d in data:
        assert d["frames"] >= 20 and d["timer"]
    return data


def pair(values, decimals=2):
    return " → ".join(f"{x:.{decimals}f}" for x in values)


for h in (1080, 2160):
    dirs = [Path(x.format(h)) for x in sys.argv[1:3]]
    samples = list(map(results, dirs))
    print(f"\n## {h}p\n")
    header(["Room", "CPU ms", "GL ms", "Calls", "M triangles", "GL MiB", "Grid", "RGB MAE", ">8"])
    for n, name, data in zip(rooms, names, zip(*samples)):
        diff = compare(*(d / f"{n:02d}-fixed.png" for d in dirs)) if n != "impact" else ("—","—")
        row([name, pair(sum(d["cpu"].values()) for d in data),
             pair(sum(v for k,v in d["gpu"].items() if k not in passes[10:16]) for d in data),
             pair((d["calls"] for d in data),0),pair(d["triangles"]/1e6 for d in data),
             pair((d["MiB"] for d in data),0),data[0]["res"],*diff])
    for kind in ("cpu","gpu"):
        for offset in (0,7):
            print(f"\n### {kind.upper()} ms at {h}p, {names[offset]} through {names[offset+6]}\n")
            header(["Pass",*names[offset:offset+7]])
            for p in passes:
                cells = []
                for i in range(offset,offset+7):
                    values = [d[i][kind].get(p) for d in samples]
                    cells.append("—" if values == [None,None] else pair((v or 0 for v in values),3))
                if any(x!="—" for x in cells):
                    row([p,*cells])
if failed:
    sys.exit("Review pixel differences in " + ", ".join(failed))
