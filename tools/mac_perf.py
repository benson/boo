"""Mac viewport proxy, side-by-side preset timings and pass-ratio sensitivity.
Run from the checkout root. See docs/mac-perf.md for the reference revision.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from statistics import mean

root = Path("art/turnstiles/build")


def run(label):
    sizes = ["1080", "704"] if label == "Balanced" else ["704", "1080", "2160", "Steady"]
    for suffix in sizes:
        mac = suffix in ("704", "Steady")
        env = dict(os.environ)
        for flag in ["MAC", "UHD", "PRESET", "LAPTOP", "STUDY_MODE"]:
            env.pop(flag, None)
        env.update(BENCH="1", QUALITY="low" if mac else "high",
                   SHOTS=str(root / f"m3{label}{suffix}"))
        if mac:
            env["MAC"] = "1"
        if suffix == "Steady":
            env["STUDY_MODE"] = "steady"
        if suffix == "2160":
            env["UHD"] = "1"
        if label == "Balanced":
            env["PRESET"] = "balanced"
        rooms = ["1"] if mac else list(map(str, range(1, 14)))
        subprocess.run(["node", "tools/playthrough.mjs", *rooms], env=env, check=True)


def get(mode, size, n=1):
    path = root / f"m3{mode}{size}" / f"{n}.json"
    report = json.loads(path.read_text(encoding="utf8"))["result"]
    assert report["timer"] and report["frames"] >= 20
    return report


def row(*items):
    print("| " + " | ".join(map(str, items)) + " |")


def table(*items):
    row(*items)
    row("---", *(["---:"] * (len(items)-1)))


def ms(pass_name, device):
    values = device["gpu"]
    return sum(values.values()) if pass_name == "Sum" else values.get(pass_name, 0)


def report():
    from PIL import Image, ImageChops, ImageStat
    raw = Path("docs/perf-reports/m3-air-room1-2026-12-20.txt").read_text(encoding="utf8")
    mac = dict((label, float(value)) for label, value in re.findall(
        r"^(.+?)\s+[\d.]+\s+([\d.]+)$", raw, re.M))
    assert "Post" in mac and "MPM copy" not in mac
    a, b = [get(mode, 704) for mode in ("Before", "After")]
    assert (a["width"], a["height"], a["res"]) == (b["width"], b["height"], b["res"])
    assert b["width"] == 1011 and b["height"] == 704 and b["tierGrid"] == 192
    assert all(t >= 0 for t in get("After", 704, "impact")["gpu"].values())
    print("### Room 1 with 4× CPU throttling\n")
    table("Pass", "M3 original", "4090 before", "4090 after", "Ratio scenario")
    # Use only comparable passes, never extrapolate from zero or the invalid copy.
    for k in [*mac, "Sum"]:
        x, y = ms(k, a), ms(k, b)
        actual = sum(mac.values()) if k == "Sum" else mac[k]
        estimate = f"{actual*y/x:.2f}" if k != "Sum" and x >= .01 and actual >= .01 else "—"
        row(k, f"{actual:.3f}", f"{x:.3f}", f"{y:.3f}", estimate)
    print("\n### Room 1 steady sample with 4× CPU throttling\n")
    a, b = [get(mode, "Steady") for mode in ("Before", "After")]
    assert a["frames"] == b["frames"] == 100
    table("Pass", "4090 before", "4090 after")
    for k in ["Thin film", "Swell", "Water + foam", "Light atlas", "Shadow", "Ocean",
              "Sediment", "Planar", "Refraction", "Room + surface", "Post", "Sum"]:
        row(k, *(f"{ms(k, d):.3f}" for d in (a,b)))
    print()
    table("Ceiling only", "4090 before", "4090 after")
    for k in ["Ocean", "Sediment", "Planar"]:
        assert k not in b["ceiling"]["gpu"], k
    for k in ["calls", "triangles"]:
        row(k, *(round(d["ceiling"][k]) for d in (a,b)))
    for shot in ("fixed", "ceiling"):
        images = [Image.open(root / f"m3{mode}Steady/01-{shot}.png").convert("RGB")
                  for mode in ("Before", "After")]
        delta = ImageChops.difference(*images)
        error = mean(ImageStat.Stat(delta).mean)
        bad = sum(sum(delta.histogram()[i+9:i+256]) for i in (0, 256, 512))
        assert error <= .05 and bad <= .002*3*delta.width*delta.height
        print(f"\n{shot.title()} RGB MAE {error:.5f} out of 255.")
    print("\n### Stationary views, mean GL milliseconds across all 13 rooms\n")
    modes = ["Before", "After", "Balanced"]
    runs = [[get(mode, size, n) for n in range(1,14)] for size in [1080,2160]
            for mode in (modes if size == 1080 else modes[:2])]
    table("Pass", "1080p before", "High", "Balanced", "4K before", "High")
    for k in [*mac, "Window", "Upscale", "Sum"]:
        values = [mean(ms(k, d) for d in views) for views in runs]
        if max(values) > .0005:
            row(k, *(f"{v:.3f}" for v in values))
    print("\n### First plunge, 36 measured frames\n")
    table("Pass", "1080p before", "High", "Balanced", "4K before", "High")
    falls = [get(mode, size, "impact") for size in (1080, 2160)
             for mode in (modes if size == 1080 else modes[:2])]
    for item in falls[1:3]+falls[4:]:
        assert item.get("invalidIntervals", 0) == 0
        assert all(x >= 0 for x in item["gpu"].values())
    for k in ["Underwater", "Planar", "Particle fluid", "Post", "Upscale", "MPM copy"]:
        row(k, *(f"{ms(k, d):.3f}" for d in falls))
    def gl(d):
        return sum(v for k, v in d["gpu"].items() if not k.startswith("MPM ") or k == "MPM transfer")
    row("GL sum", *(f"{gl(d):.3f}" for d in falls))
    print("\n### 1080p preset comparison\n")
    table("Room", "High GL ms", "Balanced GL ms", "Grid both", "RGB MAE / 255")
    for n, (hi, alt) in enumerate(zip(*runs[1:3]), 1):
        assert (hi["res"],hi["steps"]) == (alt["res"],alt["steps"])
        assert alt["internal"] == "1440×810" and alt["width"] == 1920
        images = [Image.open(root / f"m3{mode}1080/{n:02d}-fixed.png").convert("RGB")
                  for mode in modes[1:]]
        error = mean(ImageStat.Stat(ImageChops.difference(*images)).mean)
        row(n, f'{ms("Sum",hi):.3f}', f'{ms("Sum",alt):.3f}', hi["res"], f"{error:.3f}")


if __name__ == "__main__":
    if len(sys.argv) == 2 and sys.argv[1] in ("Before", "After", "Balanced"):
        run(sys.argv[1])
    elif len(sys.argv) == 1:
        sys.stdout.reconfigure(encoding="utf8")
        report()
    else:
        raise SystemExit("Usage: python tools/mac_perf.py [Before|After|Balanced]")
