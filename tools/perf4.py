"""Capture or compare matched Round 4 runs. Run from the checkout root.

Use 'python tools/perf4.py base' in the reference checkout and '... end'
in the candidate. Use a common absolute P4_ROOT for separate checkouts.
Run without arguments for a Markdown comparison (requires Pillow).
"""
from pathlib import Path
import json
import os
from statistics import mean
import subprocess
import sys

root = Path(os.environ.get("P4_ROOT", "art/turnstiles/build"))
profiles = ("high0", "high1", "balanced0", "balanced1")
# Preserve room load order, including the phase of the shared creature.
sample = [1, 2, 6]
rest = [3, 4, 5, 7, 8, 9, 10, 11, 12]
# The exterior FFT allocates its own large set of GPU targets. Give the
# ending a fresh renderer so its measurements don't depend on the
# preceding ten rooms' retained assets and pending timer queries.
ending = [13]


def folder(label, profile):
    return root / f"p4-{label}-{profile}"


def capture(label):
    for rooms in [sample, rest, ending]:
        for profile in profiles:
            if rooms != sample and profile.endswith("1"):
                continue
            env = dict(os.environ, BENCH="1", STUDY_MODE="steady", MAC=profile[-1],
                       QUALITY=profile[:-1], SHOTS=str(folder(label, profile)))
            # Cold verification wraps GL calls. Keep it separate from timings.
            for key in ("COLD", "LAPTOP", "UHD", "PRESET", "NO_GPU", "BASELINE"):
                env.pop(key, None)
            subprocess.run(["node", "tools/playthrough.mjs", *map(str, rooms)],
                           check=True, env=env)


def diff(profile, name):
    from PIL import Image, ImageChops, ImageStat
    with (Image.open(folder("base", profile) / name) as x,
          Image.open(folder("end", profile) / name) as y):
        assert x.size == y.size
        delta = ImageChops.difference(x.convert("RGB"), y.convert("RGB"))
        hist = delta.histogram()
        fraction = sum(sum(hist[i + 9:i + 256]) for i in (0, 256, 512)) / (3 * x.width * x.height)
        return mean(ImageStat.Stat(delta).mean), 100 * fraction


def row(*values):
    print("| " + " | ".join(map(str, values)) + " |")


def compare(profile):
    proxy = profile.endswith("1")
    print("###", profile[:-1].title(), "·", "Throttled proxy" if proxy else "1080p")
    print()
    row("Room", "Frame ms", "Calls", "M tris", "Feedback CPU ms", "Max mean", "Max >8")
    row("---", *(["---:"] * 6))
    samples = []
    for n in sample if proxy else range(1, 14):
        data = []
        for label in ["base", "end"]:
            path = folder(label, profile) / f"{n}.json"
            d = json.loads(path.read_text(encoding="utf8"))["result"]
            assert d["frames"] == 100, (profile, label, n, d["frames"])
            if label == "end" and n < 13:
                assert not d["geometry"].get("Ocean"), (profile, n, "exterior ocean")
            if label == "end" and n == 1:
                tris = d["geometry"]
                assert 0 < tris["Shadow"] < 60000
                # High also draws opaque geometry here for multisampling.
                limit = 800000 if profile.startswith("high") else 500000
                assert 0 < tris["Room + surface"] < limit
                for grid, capture in [("Thin film", "Film capture"), ("Swell", "Swell capture")]:
                    assert 0 < tris[grid] < 64 < tris[capture]
                assert not {"Shadow", "Ocean", "Creature", "Sediment"}.intersection(d["ceiling"]["gpu"])
            data.append([d["time"], d["calls"], d["triangles"] / 1e6,
                         d["cpu"].get("Feedback", 0) + d["cpu"].get("Feedback poll", 0)])
        errors = [diff(profile, f"{n:02}-{view}.png") for view in ["fixed", "ceiling"]]
        worst = [max(x) for x in zip(*errors)]
        if worst[0] > .05 or worst[1] > .2:
            failures.append((profile, n, errors))
        name = "Dry" if n == 13 else f"{(n-1)//4+1}-{(n-1)%4+1}"
        samples.append((*data[0], *data[1], *worst))
        report(name, samples[-1])
    report("Mean / worst", [mean(x) if i < 8 else max(x)
                            for i, x in enumerate(zip(*samples))])
    print()


def report(name, metrics):
    row(name, *(f"{metrics[i]:.{digits}f} → {metrics[i+4]:.{digits}f}"
                for i, digits in enumerate([2, 0, 3, 3])),
        f"{metrics[8]:.5f}", f"{metrics[9]:.4f}%")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        capture(sys.argv[1])
    else:
        failures = []
        for p in profiles:
            compare(p)
        if failures:
            sys.exit(str(failures))
