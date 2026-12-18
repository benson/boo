# boo · Lido

A desktop first-person platformer through twelve flooded halls and a dry room. Use Node 22.12+ and a WebGL 2 browser.

```sh
npm install && npm run dev
```

Open the printed **/boo/** URL and click the live title screen to start with mouse capture. WASD moves, the mouse looks, Space jumps, Shift slows movement and Esc pauses. Walk into ladders to climb and steer with A/D in the slide. Walking onto the towel saves the zone checkpoint locally. Falls retry the current room. Lap Pool and Drain Shaft also remember a halfway landing until you leave the room. New game clears all three saves and chalk tallies.

Open `/boo/?room=2` to start Plant, `?room=3` for Deep End or `?room=end` for the Dry Room. Full room IDs like `?room=3-3` work too. During play, use `[` and `]` to cycle through rooms. Press L or Esc for the numbered room list. Use 1 through 9, 0, minus, equals or backslash to jump directly from the menu.

Under **Esc → Settings → Quality**, Auto watches frame times on the title and during play. Sustained slow frames reduce resolution, underwater shadow detail and live reflections. High, Balanced and Low lock the tier until you change it. Half resolution can reduce it further. Low uses the room probe and skips live reflections.

## Rebuild the models

The GLBs are checked in. Set `BLENDER` to the Blender executable (tested with 4.5.18 LTS) and use system Python with NumPy and Pillow, Node dependencies from `npm ci` and an OptiX-capable GPU.

```powershell
python -m pip install numpy pillow
python art/lido.py
```

Append room numbers to rebuild a subset, e.g. `python art/lido.py 2 4`. For a fast lighting check, run `python art/turnstiles/build.py 3 --preview`. Append `--reuse` if the common maps already exist under `art/turnstiles/build/`. Blender runs in background mode. Full builds write Meshopt GLBs to `public/assets/`. After rebuilding the entrance, run `node art/turnstiles/arrival.mjs` for its final mesh precision and WebP pass. Zone 1 builds also render Cycles previews. To rebuild Plant only, use `python art/lido.py 5 6 7 8`. Deep End and the Dry Room are 9–13. Both zones reuse the Blender kit builders in `art/kit/`. See [the kit guide](art/kit/README.md) for the original collection. Run `blender -b --factory-startup --python-exit-code 1 -P art/kit/afterhours.py` to regenerate the shared figures and deck props in `public/assets/afterhours.glb` and their studio close-ups.

The halls share a kit of procedural PBR surfaces and fittings. Cycles bakes the architecture into UV1 and the fixtures, signs and flume per corner. Each hall embeds its lightmap, normal and caustic maps, and any moving props. Blender +Y becomes Three.js −Z. Platform dimensions and timings live in the GLB extras.

## The shared ocean

One 24 m eye sits in a folded shelf about 4 km across. Sculpt units are metres and local +Z runs through the pupil. The halls use different origins in the same ocean. The camera, overhead shadow pass and water simulation share the shelf's pose. A turn takes nine minutes. Idle blinks last 6.6 seconds. At 3.8 of the six stare units, the lids sweep shut and reopen over about four seconds. The pupil dilates and the eye glances aside before refocusing.

The dark shape in the distance is the eye. Staring makes it rise where it is. The pupil follows you, but walking away leaves the socket and the swell behind. Horizontal drift under the halls stays below 0.53 m/s and slows to 8% of patrol speed during the approach. With clear, centred exposure the meter takes 19 seconds to fill in Zone 1, 18.5 in Plant, 18 in Deep End and 17.5 in High Dive. Partial visibility slows the fill. Direct eye contact accelerates it by 6%. When you turn away the meter drains at 0.25 of its six units per second. The mass keeps rising briefly before it sinks.

To regenerate the two browser meshes, run the following from the repository root. The existing hide maps can be rebuilt separately with `python art/turnstiles/dermis.py`. The older `leviathan.py` is for archival renders and its LOD commands would overwrite the new meshes.

```powershell
& $env:BLENDER -b --factory-startup --python-exit-code 1 --python art/turnstiles/strata.py
node art/turnstiles/arrival.mjs
node art/turnstiles/pack.mjs creature
```

The eye and lid use the same tessellation at every distance. High and Balanced stream extra relief for the shelf and roots. Low keeps the lighter mesh. See the [timed approach, blink and walk-away strips](art/previews/eye-read/). Set `TIDE=1` for `node tools/playthrough.mjs 2` to measure a sustained look between lane ropes and then strafe along a rope during a separate pass. Run `node tools/creature-distance.mjs 2` for fixed meter values. Set `WORLD_LOCK=1` for `node tools/playthrough.mjs` to check the yaw reprojection of the iris, distant shelf, caustics, shafts and a peeker.

## Streaming

The first scene needs the selected hall, the distance model and a small hide map. Once the title renders, the loader fetches the figures and deck props, the close rig, full skin and one room ahead. A failed speculative room load is retried at its entrance. Production builds include gzip-packed copies of the GLBs for browsers with DecompressionStream. The original GLBs remain available for other browsers and local development.

## Verification and deployment

`npm test` simulates routes through the exported platforms and checks movement, death and stare timing. `npm run build` produces `dist/`. Use `npm run preview` to check the production build at /boo/.

With Chrome and Playwright installed (locally or on `NODE_PATH`), run `node tools/startup.mjs` after a build to measure cold navigation to the enabled start prompt at 20 Mbps and 50 ms latency. Set `SHOTS` to a directory to capture loading and the live title.

`node tools/playthrough.mjs` runs continuously from the title through pause, a fall and retry, all thirteen routes and the credits in a headless browser. It supplies the pointer capture state directly and sends no input events. Pass room numbers to run a subset. It drives simulation state directly at 120 Hz, renders at 60 samples per simulated second and writes 1080p captures to `art/turnstiles/build/review/`. The report includes uncapped render throughput and remaining horizontal jump range in metres. For a normal landing it subtracts the distance to the nearest edge at landing time, without the extra reach of the player's radius. For the tower it measures travel until the next ladder catches.

Set `LAPTOP=1` for a 1280×720 viewport with 4× CPU throttling. This keeps the host GPU. Use `QUALITY=high`, `balanced` or `low` to test a manual setting. Set `PEEKS=1` for a separate review of each room's details, including the approach, retreat and empty view at the six special sightings and one waterline sighting. The review fixes the random delays and checks the actual visibility and turn gates.

Set `WATERLINE=1` on the same playthrough command for one hall view per room, a low angle in each flooded hall and an extra ring close-up. Set `SHOTS=art/previews/no-piers` to refresh the [waterline previews](art/previews/no-piers/). The kit gallery includes the drop rods, pipe saddle, twin pontoon and release grate as pieces 60–63.

Select GitHub Actions as the repository's Pages source before deployment. The Pages workflow tests, builds and publishes pushes to main for bensonperry.com/boo/. The user site owns the domain.

## Scope

Zone 1 runs from Turnstiles through Lap Pool and Kiddie Fountains to the Slide Tower descent. The flume leads to CP2 at Filter Gallery. Balance across pipes and leave the yellow grilles promptly. Ride each Pump Hall circuit to the next landing. Cross the benches, lockers and shower dividers in Changing Rooms, then descend the Drain Shaft to the Deep End entrance.

CP3 is at the Mirror Natatorium towel. Follow the suspended square trays directly ahead. In Wave Pool, wait on the high ledges for the eight-second surge to pass. Follow the rim of each dark platform through Light Hall. In High Dive, walk forward between the rails at the ends of boards 05 and 03 to descend the ladders. Approach the last door in the Dry Room and wait or walk through.

At 4 m/s, a level jump reaches 1.25 m above takeoff and covers 4.1 m before edge allowances. Human difficulty tuning and cross-browser performance checks remain open.

## Sound

All sounds are real recordings (CC0, public domain, or CC BY 4.0; see
[public/audio/CREDITS.md](public/audio/CREDITS.md)), played by `src/audio.js`
with HRTF panning and convolution reverb from measured impulse responses.
`tools/audio/build.py` turns the raw recordings into the game's samples, and
`node tools/audio/render.mjs <room> <scenario> out.wav` renders a scripted run
offline so the mix can be checked (`tools/audio/analyze.py` draws a spectrogram).
