# Water audit

## Two faults, two different causes

**The stripe was in the room mesh.** At the 3-1 entrance the dark 31 cm sill ended exactly at the dry deck height. Both faces competed for the same pixels. At the sides the corridor cheeks also met the jambs on the same plane. The sill now ends 8 cm inside the slab and the cheeks start 12 cm into the return. This fixes the shared entry and exit geometry in all four Deep End assets. The existing lighting bake is retained. The flood sheet, wetness map and particle depth pass were innocent.

**The boiling began below the surface.** With the animal held still, the 1-1 water was quiet. Letting it move far below sent vertical speed to 8.46 m/s. At a fold or silhouette the highest triangle seen from above can change abruptly. The long-wave solver was sending the full change in that column straight to the surface above, even through metres of intervening water. The particle solver reacted to the spike. Its trigger thresholds are unchanged.

The fix spreads **changes in displaced water**, leaving the mesh, contact and collision heights sharp. The upper 70 cm act locally. The next 1.3 m and deeper water use separate normalized footprints with widths of 1.35 m and 3.2 m and response times of about 0.37 and 0.57 seconds. This approximates the loss of short wavelengths with depth. The same calculation works in reverse as the creature sinks. The outer ocean boundary remains open.

A second source of point impacts turned up under the fountains in 1-3. The old sampling concentrated each rose's force at one randomly chosen outlet per tick. The field now evaluates all nearby outlets at each cell. In the idle test the largest single-cell speed under this version was 0.078 m/s in 1-3.

## What makes the water move and look wet?

**Real** means the game advances a physical quantity and draws the result. **Approximated** identifies where we simplify the physics or the picture to fit a browser frame. **Fake** records a visual trick removed or replaced in this change.

| What you see | What produces it | Verdict |
| --- | --- | --- |
| Ripples meeting, reflecting and passing around obstacles | Twice per game tick, water passes between neighbouring cells. A wall blocks that flow. Moving floats and ladders change the openings. The visible mesh and its slopes come from these heights. | Real |
| Water moving up the walls and overflowing a deck | The room shell blocks near-surface flow. Deeper flow can leave underneath. A separate depth and flow on top of the slabs carry spilled water downhill and back over the edge. | Real |
| The heave above the animal | We measure changes in the height of the actual animated hide, eye and lids. Deep movement spreads over a wide area and takes time to reach the surface. Contact stays local. | Approximated. A few depth ranges and a long-wave model replace a three-dimensional ocean of unbounded depth. |
| Sudden jets in quiet open water | A jump between two parts of the deep mesh used to hit one surface cell like a piston. Now we spread the signed change in displaced volume **before** the wave solve. | Fake, removed. The jets were a numerical error. |
| Water slipping off folds and blinking lids | A thin layer moves down the measured slopes, collects in hollows and feeds back into the bath. | Approximated. A top view can store one film per column and misses overhangs. |
| Fine ripples, a tiny rise at contact and damp tile | Vent pressure, falling drops and surface acceleration drive a finer wave grid. At solid edges, upward flow raises water by up to 2.71 mm. Tile remembers the highest recent level and dries. | Approximated. Millimetre contact angles and porous grout are smaller than the grid. |
| Slow circulation and air movement | Inlets and skimmers supply and remove water. Grilles supply shear and fluctuating pressure. The water carries the resulting currents. | Approximated. The pipe network and air in the building are boundary conditions. |
| Ceiling drips and rings | Beads detach at seeded intervals, fall under gravity and air drag and transfer momentum on hitting the moving surface. | Real |
| Fountain jets | The six roses have 48 outlets each. Gravity accelerates and narrows each stream. Every impact puts momentum into the surrounding cells. | Approximated. Thin jets use free flight and a spread impact footprint because the grid cannot resolve each stream. |
| Glowing fountain strands and random concentrated kicks | Removed self-lighting and the lottery that assigned a whole rose to one outlet. | Fake, converted to the jet model above. |
| The timed breaker in 3-2 | A moving sequence of pump strokes injects and recovers volume. Reflected waves can cross it. The old controller that pulled the surface toward a prescribed shape is gone. | Approximated. The stroke is an authored input to preserve the timed traversal. |
| Ropes, floats, swinging platforms and the swimmer | Immersion, relative flow, drag, gravity, constraints and loads move the bodies. Their motion pushes water back. | Real |
| A cap pushing through the surface, then a hollow closing over it | The head and shoulders move through the same water as the lane floats. The solver spreads a deep movement over more water than a shallow one. The lip around the neck follows the speed of the skin relative to the surface. | Approximated. Thirteen elliptical sections fit the bather. The room grid resolves the wake but cannot resolve individual cap folds. |
| Water draining over the face | A thin layer travels downhill from the crown. Water on the bather comes out of the bath and drains back into it. Its thickness changes the wet highlights and the surface of the cap. | Approximated. Vertical strips follow the face where the top-down solver would see only the crown. |
| Spray during a startled dive | A fast dive relative to the water can open a local particle zone. Its wet contacts and flow determine which droplets actually launch. The usual breaking-wave path still runs without WebGPU. | Real |
| A fall, a landing or the slide entering water | A simplified moving torso and impact impulses displace water. Deck contact, cable motion and impacts can start spray. | Approximated. The player has no articulated swimming mesh. The hulls use a coarser readback and travel limits for fair jumps. |
| Breaking sheets and plunges close by | On WebGPU, local groups of particles transfer mass and momentum to a 3D grid, collide, move and return to the bath. A ledger charges the bath at launch and credits it on return. | Real |
| Where those particles appear | Breaking speed, slope, moving boundaries and player contact nominate nearby regions. The tier permits one to four regions, with 4–6 cm particle spacing. | Approximated. WebGL and WebGPU exchange bounded patches through memory. Whole-room 3D and immediate shared textures are unavailable here. |
| The surface of a detached sheet | Particle depth, thickness and air content are filtered into a continuous surface. It shares the pool’s lighting and water shader. | Approximated. We reconstruct the visible layer instead of meshing every droplet. |
| Fine spray, distant splashes and devices without WebGPU | A measured splash launches a fan under gravity. Representative drops return impulses on impact. Resolved particle zones take priority. | Approximated. Several drawn drops share a trajectory sample. This fallback has no full 3D pressure solve. |
| Repeating holes in spray sheets | Removed the oscillating cutout. Stretch per unit of emitted material now controls sheet thickness and breakup. | Fake, converted to a stretch estimate. |
| Trails of whitewater | Compression, impacts and breaking fronts entrain air. The surface transports and loses it. In 3D, density and deformation drive aeration carried by each particle. | Real |
| Repeating foam texture | Removed the repeating bubble map. Both short currents and the long surge move the coordinates used for detail. | Fake, removed. |
| Individual bright rims | Air fraction sets coverage and typical radius. Irregular sub-cell rims follow the flow and average out in the distance. No entrained air means no foam. | Approximated. Resolving millimetre gas bubbles individually would exceed the particle budget. |
| Sinking specks | World positions integrate current and small random steps, stronger in moving water. Depth attenuates drift and light. Removed the extra animation applied only while drawing. | Approximated. The little eddies are below grid scale. |
| Murk, beams, caustics, the eye and the surrounding hide | Fixture light bends and concentrates according to surface slope and curvature. The same seawater coefficients absorb and scatter light along the wet part of each ray. | Approximated. Three colour samples, a lighting volume and single scattering stand in for full light transport. |
| Reflections, refraction and mirrors | Surface slopes steer rays through the room image, a reflected camera and a room capture. A wall mirror renders the room, lights, ocean and surface again from the reflected eye. The glass reflects more light at grazing angles. | Approximated. Recursive reflections use the room capture and secondary wet-floor reflections are limited to keep frame time bounded. |
| Solid-colour mirror water, bright ribs on glass, coloured crest highlights and a halo at the ending | Removed colour overrides, drawn rails, added glints, the extra water-only distance tint and the fixed glow on the hide. The ending uses the simulated slopes, reflected scene and an overcast sky. | Fake, removed. The distant horizon beyond the simulated patch remains an optical approximation. |
| Diving and losing sight of the room | The lens compares its position with the local surface and traces to the nearer solid or animal. The death transition blurs that view and fades to restart. | Approximated. A short lens transition covers near-plane clipping. The fade is presentation. |
| A head just above the waves | Waterline peekers now sample their local height in every room. Removed the separate predicted wave used to position them. | Fake, converted. The character still chooses when to hide. |
| Tiny pits and salt stains on solid objects | The hall textures called `waves` supply stationary glaze pores and metal wear only. A separate wetness history controls fresh darkening and reflection. | Approximated. Existing wear is authored material detail. |

## Where to look in the code

- `surface.js`, `swell.js`, `boundaries.js`, `displacement.js` and `waves.js` manage the grids, obstacles, film and feedback. The CPU-only wave step is a test fallback. The browser reads back the GPU water.
- `air.js` and `services.js` supply ambient forces. `buoyancy.js`, `cable.js`, `swimming.js` and `game.js` handle the bodies. Mechanically driven pads, tipping boards and the slide follow authored paths. Their controls are gameplay inputs. The old `crest()` function remains a timing reference for audio, the test driver and non-rendering physics.
- `mpm.js` selects local regions. `particles.wgsl` advances the 3D fluid. `coupling.js` accounts for transfers. `particle-view.js`, `spray.js` and `foam.js` draw the results.
- `turnstiles.js`, `view.js`, `panels.js`, `sediment.js`, `lighting.js`, `optics.js`, `hide.js` and `ocean.js` cover light transport, motes, glass, immersion and the final doorway. `peekers.js` reads the local level.

## Moving platforms and water in mirrors

Pump Hall used to force the water under an entire pad toward the motor speed on every solver step. That acted like a pump at the edge of the mask. The two hulls now move water at the bow and leave room at the stern. The solver compares the submerged volume before and after each move at the same local water level. It spreads that change across the hull footprint, including heave and tilt. Water can pass below the keel. Moving ladder rails, hanging trays and tipping surfaces use the same calculation. The footprints are simplified cross sections because the grid cannot resolve the hardware. A steep but unbroken wake alone cannot launch spray.

On High in 2-2, the first three seconds of patrol peaked at **0.391 m/s** in a single cell and **0.281 m/s** at the hull sampling scale. The test continues to 13 seconds so the animal passes under the platforms and the surge comes back. The peaks reached **0.806 and 0.723 m/s** with no spray bursts or 3D transfers. The fastest cells must also stay within 0.30 m/s of their four neighbours' average. The separate 60-second Low idle run keeps platform drives running. Its peak in 2-2 was **0.277 m/s** at cell scale.

Wall mirrors clip the reflected view at the glass and draw only the visible rectangle, with one reflected pixel per rendered pixel and the main view's multisampling. Coplanar panes share a camera. High and Balanced render up to two planes, Low one. Other planes, mirrors seen in mirrors and views with live reflection disabled use the room capture. The mirrored ocean reads the same simulation tick without advancing it.

## Historical measurements from the first water audit

These figures predate the platform fix. The old harness stepped the water without advancing the pad motors.

The patrol comparison runs three seconds with the camera stationary, the animal moving and the plant operating. The 3-2 wave machine is powered here. Peak speed is the largest absolute vertical speed in the same averaged samples used by the hulls. Parcel exchanges count transfers **in both directions**, not unique particles. They help identify where a surface spike also caused 3D activity.

The idle regression runs 3,600 game ticks per water room at Low, with no swimmer, no animal motion and the timed wave machine switched off. Ventilation, circulation, drips, ropes and fountains stay active. All 12 rooms had **zero 3D dispatches and zero parcel transfers**. The test checks the vertical speed of every cell of the combined surface each tick, before averaging. The separate fine capillary grid contributes to shading and is outside that measurement.

The energy index is the average of ½[9.81 × height² + 0.612 × horizontal speed²] on the hull grid, using excursions from the initial submerged slab level. It tracks growth in the shallow layer, not total ocean energy. Divergence measures how quickly neighbouring currents spread apart or converge. The per-second history records instantaneous energy and running maxima for divergence and vertical speed.

| Room | Patrol peak before → after (m/s) | Patrol parcel exchanges before → after | Idle peak, any cell (m/s) | Idle peak energy index × 10⁶ | Idle peak divergence (/s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1-1 | 8.461 → 0.112 | 1976 → 0 | 0.051 | 0.72 | 0.130 |
| 1-2 | 0.483 → 0.064 | 0 → 0 | 0.346 | 1.08 | 0.106 |
| 1-3 | 6.449 → 0.136 | 2476 → 0 | 0.078 | 2.87 | 0.144 |
| 1-4 | 7.820 → 0.114 | 3487 → 0 | 0.055 | 1.04 | 0.097 |
| 2-1 | 12.156 → 0.102 | 2055 → 0 | 0.052 | 0.92 | 0.115 |
| 2-2 | 0.405 → 0.021 | 0 → 0 | 0.049 | 0.91 | 0.118 |
| 2-3 | 8.656 → 0.128 | 3680 → 0 | 0.050 | 1.03 | 0.127 |
| 2-4 | 4.770 → 0.066 | 277 → 0 | 0.051 | 0.52 | 0.047 |
| 3-1 | 6.980 → 0.072 | 1311 → 0 | 0.052 | 1.03 | 0.108 |
| 3-2 | 6.543 → 0.696 | 3884 → 0 | 0.051 | 0.75 | 0.074 |
| 3-3 | 8.492 → 0.069 | 1340 → 0 | 0.050 | 2.16 | 0.139 |
| 3-4 | 1.688 → 0.019 | 0 → 0 | 0.052 | 0.75 | 0.086 |

[Per-second readings and paired captures](../art/previews/water-audit/)

## Reproduce

Use Playwright Chromium with hardware WebGPU available. The audit requires a working particle backend so an unavailable adapter cannot produce a false pass. These commands use the repository’s headless route harness. Set `NODE_PATH` if Playwright is installed outside the repository.

```powershell
$env:AUDIT = '1'
$env:QUALITY = 'low'
$env:STUDY_MODE = 'rest'
node tools/playthrough.mjs
$env:QUALITY = 'high'
$env:STUDY_MODE = 'moving'
node tools/playthrough.mjs
$env:STUDY_MODE = 'pads'
node tools/playthrough.mjs 6
$env:STUDY_MODE = 'stripe'
node tools/playthrough.mjs
$env:STUDY_MODE = 'movie'
node tools/playthrough.mjs
$env:AUDIT = '0'
$env:PEEKS = '1'
$env:STUDY_MODE = 'mirror'
node tools/playthrough.mjs 7 8
$env:STUDY_MODE = 'sites'
node tools/playthrough.mjs 1 2 3 4 5 6 7 8 9 10 11 12
```

The stripe check moves the camera over 100 frames. It projects 21 patches back to the threshold each frame and compares their mean green channel with the tiles 24 cm to either side. It fails below 60% of the neighbours or above a six-count jump on an eight-bit scale. On the original mesh the lowest ratio was 12.7% and the biggest jump was 56.7 counts. The repaired mesh measured 79.9% and 0.45 counts.
