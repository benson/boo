# Task: design and model a 50-piece asset kit for boo, for Benson to review

Benson wants to see about **50 distinct assets** for boo and say which look good before anyone builds levels with them. Read DESIGN.md first (mechanics, platform types, the liminal waterpark look). Match the current look on main: soft, hazy, slightly too bright liminal/backrooms waterpark; pale small square tile, teal water, pink/lavender accents, glossy wet surfaces, Cycles-quality materials.

## What to make

About 50 assets, each a complete, properly modelled piece (bevels, real materials, PBR textures where needed, no raw primitives), sized for the game's metres and the jump (1.25 m high, 4.1 m running). Spread across these categories, roughly:

- **Climb and platform pieces (~12):** tile islands of several sizes and heights, stepped coping, tile pillars, ladders and pool steps, lifeguard chairs, diving boards and platforms, starting blocks, bleachers, changing-room benches and locker tops, tile arch tops you can walk along.
- **Balance pieces (~8):** lane ropes, narrow tile beams, pipes, handrails, slide rims, gutter edges, floating boom lines, a sagging cable.
- **Timed and moving pieces (~12):** sinking pool noodles, tilting inflatable rings and rafts, deflating inflatables, rotating turnstiles, a wave-pool wall that floods ledges, sprinkler/fountain jets that push you, a slow conveyor/lazy-river float, a swinging rope or ring, retracting pool covers, timed drain grates, a pump-driven floating platform loop, a slide flume you ride.
- **Hazards (~8):** wet slippery tile, broken/missing tiles, a slick algae patch, crumbling coping, a strong current zone, a whirlpool drain, a spray that knocks you off, collapsing ceiling tiles or a falling light fixture, an electrified puddle under a broken lamp.
- **Set dressing and landmarks (~10):** signage (depth markers like "4,000 m", nonsense rules), clocks, lockers, vending machine, PA speaker, lifebuoy stations, potted plastic plants, pool-toy piles, ventilation grilles, tube lights, a ticket booth, a doorway with light beyond.

Feel free to swap in better ideas. Every gameplay piece must do something a player can learn: say what.

## Hard rules

- Blender only with `-b`. Browser checks headless only. Never use computer-use, the sky/cua tools, or any GUI or input automation: Benson is using this PC.
- Do **not** put these assets into any level yet. They are for review only.
- Do **not** touch audio files (a separate sound pass is running elsewhere), DESIGN.md, or the level files.

## Deliver

- Generator scripts in `art/kit/` (one shared library plus one function or file per asset), reproducible with `$env:BLENDER`.
- Per asset: a .glb in `public/kit/` and a Cycles render (1600x1000 PNG, consistent neutral liminal studio set: pale tile floor, soft haze, a 1.8 m human silhouette or scale bar for size) in `art/kit/renders/NN-slug.png`. For moving pieces also render a second frame or a small strip showing the motion (`NN-slug-b.png`).
- A manifest `art/kit/kit.json`: for each asset its number, name, slug, category, size in metres, one-line gameplay role (what the player does with it or how it hurts them), whether it moves, render filenames, triangle count.
- A single self-contained review page `art/kit/gallery.html` that loads `kit.json` and the renders by relative path: a scrollable grid grouped by category, each card showing the number, name, category, size, one-line role and the render(s), large enough to judge (click to enlarge). Plain HTML/CSS/JS, no build step, no external requests.
- Work on branch `asset-kit` from main, commit in logical steps, push, open a PR (do not merge). Keep tests passing.
