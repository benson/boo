# Task: build Zone 1 of boo

Read DESIGN.md in this repo first. It is the source of truth for the game.

Build **Zone 1 only**, as described in DESIGN.md, as a playable browser game:

- **Engine:** Three.js, plain ES modules, built with Vite. Keep dependencies minimal.
- **Assets:** model the Zone 1 environment pieces (tile rooms, ledges, lane ropes, pool toys, slides, signage, the huge shapes under the water) in Blender with Python (`blender -b --python ...`), and export them to glTF (.glb). Commit both the Blender generator scripts (under `art/`) and the exported .glb files (under `public/assets/`), so assets can be regenerated.
- **Blender on this machine:** portable Blender 4.5.18 LTS at `C:\Users\benso\Tools\blender\blender.exe` (not on PATH; also in the `BLENDER` env var). Run headless with `& $env:BLENDER -b --factory-startup --python art\script.py -- args`. Make generator scripts read the Blender path from `BLENDER` so they also work elsewhere. Render preview images of your models from Blender and look at them to judge the design; the look matters.
- **Feel:** follow the movement numbers, controls, and the looking-down / water mechanic exactly as DESIGN.md specifies (tight Portal-style movement, coyote time, jump buffer, pointer lock).
- **Deploy:** the game must work when served from the subpath `/boo/` (set Vite `base: '/boo/'`). Add a GitHub Actions workflow that builds and deploys to GitHub Pages, so it serves at bensonperry.com/boo (the user site benson.github.io already has the bensonperry.com custom domain).
- **Docs:** a short README covering how to run locally (`npm install && npm run dev`), how to regenerate assets with Blender, and what is done vs. still to do.

Work on a branch, commit in logical steps, and open a pull request against `main` when Zone 1 is playable start to finish. Do not touch DESIGN.md. Note any place where you deviated from DESIGN.md and why in the PR description.
