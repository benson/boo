# boo · Lido

A desktop first-person platformer through four flooded halls. Use Node 22.12+ and a WebGL 2 browser.

```sh
npm install && npm run dev
```

Open the printed **/boo/** URL and click Enter Lido for mouse capture. WASD moves, the mouse looks, Space jumps, Shift slows movement and Esc pauses. Walk into ladders to climb and steer with A/D in the slide. The towel saves CP1 locally. New game clears the save and chalk tally.

## Rebuild the models

The exported GLBs are checked in. To regenerate them, set `BLENDER` to the Blender executable (tested with 4.5.18 LTS) and run `python art/lido.py`. Alternatively, in PowerShell run

```powershell
& $env:BLENDER -b --factory-startup --python-exit-code 1 --python art/lido.py --
```

Room 1-1 also requires Node dependencies from `npm ci`, system Python with NumPy and Pillow, and an OptiX-capable GPU. To rebuild just Turnstiles and its two 1080p Cycles renders, run

```powershell
python -m pip install numpy pillow
python art/turnstiles/build.py
```

Use `--preview` for quick lighting checks in `art/turnstiles/build/` or `--reuse` to reuse previously generated surface maps. The generator bakes diffuse light into UV1 for the architecture and landings and per corner for the fittings and lettering. The Meshopt GLB embeds all WebP maps, including the lightmap, ripple normals and caustic texture. The game renders the rolling body from the player's perspective and uses a separate overhead view for its shadow and wake. A reflection probe covers the room. With reflections enabled, the water and wet landings each get a half-resolution planar reflection.

Append numbers to either `art/lido.py` command to select shared props (0) or rooms (1–4). The generator writes GLBs to `public/assets/` and local Cycles previews to `art/previews/`. Room coordinates use metres with forward along Blender +Y, converted to Three.js −Z. Platform dimensions and timings live in the GLB extras.

## Verification and deployment

`npm test` simulates routes through the exported platforms and checks movement, death and stare timing. `npm run build` produces `dist/`. Use `npm run preview` to check the production build at /boo/.

Select GitHub Actions as the repository's Pages source before deployment. The Pages workflow tests, builds and publishes pushes to main for bensonperry.com/boo/. The user site owns the domain.

## Scope

Zone 1 runs from Turnstiles through Lap Pool and Kiddie Fountains to the Slide Tower descent. It ends at the entrance to Plant. Zones 2–3 and the ending remain unbuilt. The controller uses the specified speed, jump height and gravity, giving 2.53 m of level flight before edge allowances. Human difficulty tuning, cross-browser performance checks, baked lighting for rooms 1-2 through 1-4 and recorded audio remain open.
