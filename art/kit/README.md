# Lido review kit

Open [gallery.html](gallery.html) from a local checkout. Pick favourites with the star. Picks stay in local browser storage where available. Select a thumbnail to switch poses and open the main image for a larger view or a GLB download. A web server reads [kit.json](kit.json) directly. The file version uses an identical copy embedded by the generator.

## Build and verify

From the repository root with Blender 4.5 and PowerShell, set `$env:BLENDER` to the Blender executable. Blender's bundled Python includes NumPy. Cycles uses OptiX when available and otherwise falls back to CPU.

```powershell
& $env:BLENDER -b --factory-startup --python-exit-code 1 -P art/kit/build.py --
python art/kit/check.py
```

Append numbers after `--` to rebuild individual pieces. For example, `-- 13 25` updates the divider and rotor. Use `-- draft 13 25` to write small test images to the ignored draft directory without changing the published files.

The builders in `pieces.py` use shared metric geometry, materials and lighting from `studio.py`. The survey rule is 1.8 m tall with 10 cm divisions. The manifest reports overall rest-pose **width × depth × height** in metres, including fittings. The GLBs use glTF Y up. Triangle counts come from exported indices.

Animated examples interpolate between rest and action and back over four seconds. These are motion studies for review. The role text describes proposed gameplay, including timings for future implementation. The models have no level placement, collision logic or audio. Meshes and embedded materials prioritise inspection detail. Budget for simplification and shared texture packing before using many of them together in a room.
