"""Generate the round-three appendix in docs/perf.md from BENCH JSON and PNG pairs."""
from pathlib import Path
import json
import re
import sys
from statistics import mean
from PIL import Image, ImageChops, ImageStat

root = Path("art/turnstiles/build")
rooms = "1-1 1-2 1-3 1-4 2-1 2-2 2-3 2-4 3-1 3-2 3-3 3-4 Dry".split()
profiles = ["desktop-high", "desktop-balanced", "mac-high", "mac-balanced"]
raw = Path("docs/perf-reports/m3-air-room1-2026-12-20.txt").read_text(encoding="utf8")
weights = {k: float(v) for k, v in re.findall(r"^(.+?)\s+[\d.]+\s+([\d.]+)$", raw, re.M)}
targets = ["Room + surface", "Refraction", "Post", "Planar", "Water + foam", "Thin film", "Light atlas"]
records = {}
mistakes = []


def diff(a, b):
    with Image.open(a) as x, Image.open(b) as y:
        assert x.size == y.size
        delta = ImageChops.difference(x.convert("RGB"), y.convert("RGB"))
        mae = mean(ImageStat.Stat(delta).mean)
        hist = delta.histogram()
        fraction = sum(sum(hist[i+9:i+256]) for i in (0, 256, 512)) / (3*x.width*x.height)
        if mae > .05 or fraction > .002:
            mistakes.append((str(b), mae, fraction))
        return mae, fraction


def load(profile, n):
    # The final cable-only revision only affects Lap Pool. Accept a focused
    # rerun so that it can be profiled without remeasuring unrelated rooms.
    rerun = root / f"perf3-rope-{profile}"
    suffix = "rope" if n == 2 and (rerun / "2.json").exists() else "end"
    paths = [root / f"perf3-{name}-{profile}" for name in ("base", suffix)]
    pair = [json.loads((p / f"{n}.json").read_text())["result"] for p in paths]
    assert all(d["timer"] and d["frames"] >= 95 and d["tierGrid"] == 448 for d in pair)
    for key in ("width", "height", "internal", "res", "dpr"):
        assert pair[0][key] == pair[1][key], (n, profile, key)
    errors = [diff(*(p / f"{n:02}-{name}.png" for p in paths)) for name in ("fixed", "ceiling")]
    for data, (error, bad) in zip(pair, errors):
        data["error"], data["bad"] = error, bad
        data["GL"] = sum(data["gpu"].values())
        data["CPU"] = sum(data["cpu"].values())
    return pair


def row(*cells):
    print("| " + " | ".join(map(str, cells)) + " |")


def header(*cells):
    row(*cells)
    row("---", *(["---:"] * (len(cells)-1)))


def fmt(values, digits=2):
    return " → ".join(f"{x:.{digits}f}" for x in values)


def averages(data, key):
    return [mean(r[key] for r in side) for side in zip(*data)]


def sensitivity(pair):
    # Fixed historical weights, same room and pass in numerator and denominator.
    a, b = [r["gpu"] for r in pair]
    keys = [k for k in targets if a.get(k, 0) >= .01]
    return sum(weights[k] * b.get(k, 0) / a[k] for k in keys) / sum(weights[k] for k in keys)


def report():
    for label in profiles:
        records[label] = [load(label, n) for n in range(1,14)]
    if mistakes:
        sys.exit(str(mistakes))
    header("Profile", "CPU ms", "GL ms", "Calls", "M3 weighted index", "Max mean error", "Max >8")
    for label, data in records.items():
        shots = [shot for pair in data for shot in pair]
        row(label, fmt(averages(data,"CPU")), fmt(averages(data,"GL")),
            fmt(averages(data,"calls"), 0), f"100 → {100*sensitivity(data[0]):.1f}",
            f"{max(s['error'] for s in shots):.5f}", f"{100*max(s['bad'] for s in shots):.4f}%")
    print("\nMean GL ms across all entrances, counting skipped passes as zero. "
          "The combined row includes both room shading and refraction.\n")
    header("Pass", *profiles)
    for k in [*targets, "Swell", "Combined"]:
        cells = []
        keys = targets[:2] if k == "Combined" else [k]
        for data in records.values():
            cells.append(fmt([mean(sum(r["gpu"].get(key, 0) for key in keys)
                                   for r in side) for side in zip(*data)], 3))
        row(k, *cells)
    for label, data in records.items():
        print(f"\n<details>\n<summary>{label} per room and pass</summary>\n")
        header("Room","CPU ms","GL ms","Calls","Grid","Entry error","Ceiling error")
        for name, pair in zip(rooms, data):
            row(name, *(fmt([a[k] for a in pair]) for k in ("CPU","GL","calls")),
                pair[0]["res"], *(f"{a['error']:.5f}" for a in pair))
        for kind in ["gpu","cpu"]:
            keys = list(dict.fromkeys(k for pair in data for a in pair for k in a[kind]))
            for start in [0,7]:
                sl = slice(start,start+7)
                print()
                header(kind.upper()+" ms", *rooms[sl])
                for k in keys:
                    cells = [fmt([s[kind].get(k,0) for s in pair],3)
                             if any(k in s[kind] for s in pair) else "—" for pair in data[sl]]
                    if any(c != "—" for c in cells):
                        row(k,*cells)
        print("\n</details>\n")


if __name__=="__main__":
    sys.stdout.reconfigure(encoding="utf8")
    report()
