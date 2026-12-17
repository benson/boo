# boo · Lido

A desktop first-person platformer through four flooded halls. Use Node 22.12+ and a WebGL 2 browser.

```sh
npm install && npm run dev
```

Open the printed **/boo/** URL and click Enter Lido for mouse capture. WASD moves, the mouse looks, Space jumps, Shift slows movement and Esc pauses. Walk into ladders to climb and steer with A/D in the slide. The towel saves CP1 locally. New game clears the save and chalk tally.

## Rebuild the models

The GLBs are checked in. Set `BLENDER` to the Blender executable (tested with 4.5.18 LTS) and use system Python with NumPy and Pillow, Node dependencies from `npm ci` and an OptiX-capable GPU.

```powershell
python -m pip install numpy pillow
python art/lido.py
```

Append room numbers to rebuild a subset, e.g. `python art/lido.py 2 4`. For a fast lighting check, run `python art/turnstiles/build.py 3 --preview`. Append `--reuse` if the common maps already exist under `art/turnstiles/build/`. Blender runs in background mode. Full builds write Meshopt GLBs to `public/assets/` and 1080p Cycles images to `art/previews/zone1-hifi/`.

The halls share a kit of procedural PBR surfaces and fittings. Cycles bakes the architecture into UV1 and the fixtures, signs and flume per corner. Each hall embeds its lightmap, normal and caustic maps, and any moving props. Blender +Y becomes Three.js −Z. Platform dimensions and timings live in the GLB extras.

A perspective pass records the first obstruction below the water. A second view from above controls how the passing body cuts off caustics. The water shader integrates light and suspended particles down the remaining column. Each hall gets a reflection probe. With reflections enabled, water and wet decks also get half-resolution planar reflections.

## Verification and deployment

`npm test` simulates routes through the exported platforms and checks movement, death and stare timing. `npm run build` produces `dist/`. Use `npm run preview` to check the production build at /boo/.

Select GitHub Actions as the repository's Pages source before deployment. The Pages workflow tests, builds and publishes pushes to main for bensonperry.com/boo/. The user site owns the domain.

## Scope

Zone 1 runs from Turnstiles through Lap Pool and Kiddie Fountains to the Slide Tower descent. It ends at the entrance to Plant. Zones 2–3 and the ending remain unbuilt. At 4 m/s, a level jump reaches 1.25 m above takeoff and covers 4.1 m before edge allowances. Human difficulty tuning, cross-browser performance checks and recorded audio remain open.
