# Task: rebuild Room 1-1 (Turnstiles) at high visual fidelity

The current Zone 1 is playable but looks basic: primitive cubes and cylinders, flat colours, zero textures, tiles and caustics faked in shaders, no lightmap bakes. Benson's verdict: "extremely basic and low resolution". He also could not see any big shapes moving under the water at all, and those shapes are the core of the horror.

This task is **Room 1-1 only**, done to a high standard, so Benson can judge the look before the other rooms are redone. Keep rooms 1-2 to 1-4 working as they are.

Read DESIGN.md (look, lighting, Zone 1 / room 1-1, the shapes) before starting. `art/reference/zone1_cloud_draft.py` is an earlier draft generator for Zone 1 written elsewhere. Its helper modules (`lib`, `props`) are missing, so it will not run as is, but mine it for layout, gameplay data conventions and the shapes. Use whatever is good.

## Quality bar

You are good at Blender. Use it properly; this is an art task as much as a code task.

1. **Real modelling.** Model each kit piece as a proper mesh: tiles with real bevelled edges and recessed grout, rounded bullnose pool coping, gutters and drains, the turnstiles (posts, arms, hubs, base plates), arches along the wall, ladders, signage with depth markers, ceiling fixtures. No raw untouched primitives in the final scene. Bevels on every hard edge.
2. **Textures and PBR.** Tiling texture sets at 2048 px (base colour, normal, roughness, and AO where useful) for white tile, grout, wet tile, concrete and painted metal. Make them in Blender (procedural shader nodes baked to images) or another reproducible way that you commit. Proper UVs and a sensible texel density (tiles must look crisp at 1 m). Export as KTX2 or WebP inside the glb, and keep the total download for room 1-1 reasonable (aim for under 25 MB).
3. **Baked lighting.** Bake Cycles lightmaps (second UV set) on this machine's RTX 4090 for the static geometry, so the room has soft bounce light and contact shadows like the reference mood in DESIGN.md. Load them in Three.js as lightMap / aoMap.
4. **Water.** Replace the plain mirror with a real water surface: refraction of the pool floor, depth-based teal tint and absorption, animated normal-mapped ripples, screen-space or planar reflection with fresnel, and moving caustics projected on the floor and walls under the water.
5. **The shapes must be unmistakable.** Model at least one huge shape (an eel or whale-like body, tens of metres long, pale, featureless) and animate it slowly passing beneath room 1-1. Players must clearly notice something huge moving down there within the first 20 seconds of play, through a large dark silhouette, its shadow dimming the caustics as it passes, and a visible wake on the surface. It stays deep and soft-edged (never shown in detail), but it can't be missed. Make the pool deep enough and the water clear enough for that.

   **Benson's direction for the shapes:** they should evoke *cosmic terror*: leviathan, Cthulhu, something too large to be real and wildly disproportionate to the space. Not a big fish: a body so vast that only part of it is ever in view, much larger than the room or pool above it, as if the pool floor were a thin pane over an abyss. Think hundreds of metres long: a ridge of a back sliding past for a long time, a curve of something that never seems to end, the suggestion of appendages or folds at the edge of visibility. Scale cues matter: tiny tiles and lane lines above, an immense slow mass below, with depth fog swallowing its ends. Keep it featureless and soft-edged, never a clear creature design, but the sense of size must be overwhelming.
6. **Benson's direction on space and light:** the **ceiling must be lower** (oppressive, close overhead, not a tall hall). Lighting must be **super realistic, moody, dark and reflective**: this overrides the "bright white tile" reading of DESIGN.md for this room. Think a dim, after-hours natatorium: few sparse light sources, deep shadows between them, strong glossy reflections on wet tile, floor and water, light pooling and falling off realistically. Bake it in Cycles with high sample counts and use reflection probes or screen-space reflections at runtime so wet surfaces mirror the lights.
7. **Post-processing.** Subtle bloom on lights, tone mapping (ACES or AgX), light fog, anti-aliasing.

## Process

- Generator scripts go in `art/` and must rebuild the room from scratch with `$env:BLENDER` (portable Blender 4.5.18 LTS at `C:\Users\benso\Tools\blender\blender.exe`). Commit the scripts, the baked textures/lightmaps and the exported glb.
- Render Cycles previews as you go and look at them critically. Iterate until it looks like a finished indie game, not a prototype.
- Also capture **in-game screenshots** from the actual Three.js build (Playwright is available), including one with the shape clearly passing under the water.
- Put final renders and in-game screenshots in `art/previews/room1-hifi/` (PNG, 1920x1080), and commit them.
- Keep the game's existing tests passing and room 1-1 playable start to finish. Keep 60 fps on a desktop GPU.

## Deliver

Work on branch `room1-hifi`, commit in logical steps, push, and open a PR against `main`. Do **not** merge it. In the PR description, embed the in-game screenshots and list texture sizes, triangle counts and download size for room 1-1. Do not touch DESIGN.md.
