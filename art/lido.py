"""Build all halls, or a subset with python art/lido.py 2 4."""

import argparse
import os
import subprocess
import sys
from pathlib import Path

build = Path(__file__).resolve().parent / "turnstiles" / "build.py"
python = sys.executable
args = sys.argv[1:]
if "bpy" in sys.modules:
    # Also support the original Blender -b --python art/lido.py -- entry point.
    import bpy

    os.environ["BLENDER"] = bpy.app.binary_path
    python = "python"
    args = args[args.index("--") + 1 :] if "--" in args else []

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("rooms", nargs="*", type=int, choices=range(1, 14))
rooms = parser.parse_args(args).rooms or range(1, 14)
# The lightmap and unpacked GLB share a scratch directory. Build in order
# and only generate the common procedural surfaces on the first invocation.
for i, room in enumerate(rooms):
    cmd = [python, str(build), str(room)]
    subprocess.run(cmd + (["--reuse"] if i else []), check=True)
