# Task: liminal tone pass on Room 1-1, then rebuild rooms 1-2, 1-3, 1-4 to the same standard

Room 1-1 (merged in PR #2) set the fidelity bar: real modelling, PBR textures, Cycles lightmaps baked on the 4090, refraction water with caustics, and a leviathan that reads as a body. Keep that bar for every room.

## Benson's tone correction (applies to everything)

Room 1-1 went too far into "spooky hospital": too dark, too grimy, nightmare horror. Benson: "it doesn't need to be THIS dark, it should be liminal/backrooms, not just nightmare."

Target: **liminal / backrooms**. Hazy, soft, quiet, empty, slightly too bright and slightly wrong, as in the reference mood in DESIGN.md. Think an empty indoor waterpark after closing with every light still on: soft even fluorescent and skylight glow, pale tile, teal water, gentle haze, glossy reflections on wet tile and water, long sightlines, nobody there. Unsettling through emptiness, scale and wrongness, not through darkness, filth or flicker.

- Lighting: bright-ish and soft, mostly diffuse, low contrast, mild bloom and haze. Pools of slightly warmer/cooler light are fine; deep black shadows are not. At most a single subtle flickering fixture per room.
- Surfaces: clean-ish and slightly worn (a few water marks, slightly aged grout), not grimy, stained or rotten.
- Keep the lower ceilings (Benson asked for those) and the strong reflections.
- The horror stays in the water: the leviathan(s) below. Keep them cosmic in scale and clearly a body, and push them **deeper** so they feel abyssal rather than just under the surface: the water reads as far deeper than a pool should be, with the body softened by depth haze yet unmistakable. Room 1-1's leviathan is the model.

## Benson's later direction (sent mid-run)

- **Underwater light:** light shafts shining down through the water and fading into the depths, with particles, so the water reads as unreasonably deep. Realistic absorption with depth.
- **Creatures seen through the light:** reveal the leviathan mainly by how it affects that light (occluded shafts, a vast shadow sweeping through the beams, dimming caustics, stirred particles), with at most a faint outline. Still unmistakably enormous and noticed within 20 s.
- **Jump:** about 15% higher and further (roughly 1.25 m high, 4.1 m running), Portal-tight feel kept. Recheck all gaps and adjust layouts.

## Work

1. **Room 1-1 tone pass:** relight and clean up Room 1-1 to the target above (rebake), and push its leviathan deeper. Do not remodel it.
2. **Rooms 1-2 Lap Pool, 1-3 Kiddie Fountains, 1-4 Slide Tower:** rebuild each to the Room 1-1 standard, following DESIGN.md for layout, mechanics and what happens in the water in each room (e.g. 1-2: one long shape swims the full length below, bigger than the pool). Properly modelled lane ropes, floats, noodles, rings, rafts, fountains, lifeguard chairs, slide flumes, ladders, signage. Each room gets its own leviathan moment, varied (different body parts, angles, depths), always cosmic in scale.
3. Keep gameplay working end to end and all tests passing; 60 fps on a desktop GPU; keep each room's download reasonable (under ~25 MB).

## Hard rule: nothing may touch Benson's screen

Benson uses this PC while you work. Run Blender only with `-b`. Run every browser test headless (Playwright default headless, never headed, never bringToFront). Never use computer-use, the sky/cua tools, or any GUI or input automation.

## Deliver

Branch `zone1-hifi`, commit in logical steps, push, open a PR against `main`, and do not merge it. Put Cycles renders and in-game screenshots (1920x1080 PNG) for every room in `art/previews/zone1-hifi/`, including each room's leviathan moment, and embed them in the PR. Do not touch DESIGN.md.

- **Water surface:** mostly still for now: near-glassy, only faint slow ripples, no busy wake; caustics gentle and slow.
