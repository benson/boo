# boo: game design doc

Dec 17, 2026 · @Benson Perry

## Overview

boo is a first-person jump-and-balance platformer set in an endless, flooded, empty waterpark, played in the browser at bensonperry.com/boo. The player crosses clear teal water on ledges, lane ropes, pool toys and slides. Falling in is death. Far below the surface, shapes far too large for any pool drift past, as if an ocean sits under the tile.

**Player goal:** keep descending. Each room leads deeper and darker, from bright white tile to service tunnels to black halls lit only from under the water. At the bottom is a dry room with one last door.

**Design pillars**

- **The water is the horror.** One source of fear, always in view: the huge shapes below. They never surface on their own.
- **Looking down is dangerous.** You need to look down to land jumps, but staring at the water too long makes a shape rise and take you. Every jump trades precision against exposure.
- **Calm, wrong spaces.** No monsters chasing, no jump scares in rooms. Bright, quiet, empty places that feel slightly off: rooms too long, signs that make no sense, depth markers that read 4,000 m.
- **Hard and fair.** Precise controls, honest hitboxes, and checkpoints placed far apart. A death is always the player’s mistake.

**Session length:** about 45 to 75 minutes for a first clear by a skilled player, more with deaths.

**Platform:** desktop browsers (Chrome, Firefox, Safari, Edge) with mouse and keyboard. Mouse and keyboard only: no gamepad and no mobile support.

## Core mechanics

The player has three verbs: move, jump, and keep balance. Everything else comes from what they stand on and where they look.

**Controls:** WASD to move, mouse to look (pointer lock), Space to jump, Shift to walk slowly (narrower sway on beams), Esc to pause. No sprint button, no crouch, no double jump.

**Movement feel: tight, like Portal and Portal 2.** The player reaches full speed on the first frame a key is pressed and stops on the first frame it is released. There is no acceleration curve, no momentum on the ground, and no turn speed: the camera follows raw mouse input 1:1 with no smoothing or easing. No head bob and no landing camera dip. Balance roll on beams tilts the view but never moves the aim point. The only floaty element is the jump arc itself.

**Movement numbers (starting values, tune in playtests)**

| Parameter | Value |
| --- | --- |
| Walk speed | 4.0 m/s |
| Slow walk (Shift) | 1.6 m/s |
| Jump height | 1.1 m |
| Max jump distance (running start) | 3.6 m |
| Air control | Full steering in the air, capped at walk speed (as in Portal) |
| Coyote time (jump after leaving an edge) | 80 ms |
| Jump buffer (press before landing) | 100 ms |
| Gravity | 22 m/s² (heavier than real, for snappy jumps) |
| Eye height | 1.65 m |
| Player capsule | radius 0.3 m, height 1.8 m |

**Balance:** on any surface narrower than 0.4 m (ropes, noodles, pipes, flume rims), a hidden sway value builds while the player moves. The camera rolls with it, up to 12°. The player cancels sway by steering against it with A and D, or by slowing with Shift. At full sway they fall off toward the tilted side. Standing still on a beam slowly reduces sway. A landing on a narrow surface adds a burst of sway that scales with fall height.

**Falling in:** touching the water surface ends the run. The camera drops under the surface, sound goes muffled, and a dark mass moves across the view before a 2-second fade to black. There is no swimming.

**Platform types**

| Platform | Width | Behaviour | First appears |
| --- | --- | --- | --- |
| Tile ledge / coping | 0.3–2 m | Static. Wet tiles (darker, glossy) have 40% friction, so the player slides on landing. | Room 1-1 |
| Lane rope | 0.15 m | Sags 0.2 m under the player and sways. Balance applies. | Room 1-2 |
| Pool noodle | 0.12 m | Floats and bobs. Sinks 1.5 s after the player lands, resurfaces 4 s after they leave. | Room 1-3 |
| Inflatable ring / raft | 1–2 m | Tilts toward the player’s position, up to 25°. Deflates and sinks after 3 s of standing. | Room 1-3 |
| Lifeguard chair | 0.8 m seat | Static, tall (3–5 m). Ladder climbed by walking into it. Gives a high view of the room. | Room 1-4 |
| Slide flume | 0.9 m channel | Riding inside: no control except lean left/right; exits fast. Walking the rim: balance applies. | Room 1-4 |
| Pipe / catwalk | 0.3–0.8 m | Static. Catwalk grates rattle; some sections drop 0.3 m when stepped on. | Room 2-1 |
| Floating platform on current | 1–3 m | Drifts along a fixed path driven by pumps. | Room 2-2 |
| Locker tops / benches | 0.5 m | Static. Some lockers tip over 1 s after landing. | Room 2-3 |
| Wave-swept ledge | 1–2 m | Submerged by a periodic wave; standing on it when covered is death. | Room 3-2 |

**Wakes:** when a shape passes close below, floating platforms pitch and roll for a few seconds and lane ropes swing. Wakes are scripted per room so they are learnable, not random.

## The stare mechanic

The shapes below only lurk, but staring down at the water for too long makes one rise and take the player. Looking away in time makes it sink back. There is no on-screen meter: the room itself is the warning.

**What counts as staring.** Each frame, cast a 3×3 grid of rays from the camera across the centre 60% of the screen. The stare rate is the fraction of rays that hit water (0 to 1). A player looking at a platform with water around it builds stare slowly; a player looking straight into open water builds it at full speed. Looking at a mirror, a reflection, or the ceiling builds nothing.

**The stare meter.** A hidden value from 0 to the room’s stare limit (in seconds). It rises by the stare rate each second and drains at 0.6 per second when the rate is zero. It keeps rising in mid-air.

**Warning stages**

| Stage | Meter | What the player sees and hears |
| --- | --- | --- |
| Calm | 0–40% | Normal room. |
| Darkening | 40–65% | The water under the player’s view loses its teal and goes toward black. Caustics on the tile fade. A faint vignette. |
| Silence | 65–85% | All ambient sound (drips, PA, hum) ducks to silence over 0.5 s. Only the player’s footsteps and breathing remain. |
| Rising | 85–100% | A shape rises into view directly below: a pale, featureless mass growing larger. Platforms nearby start to rock. |
| Attack | 100% | The water surface bulges up and closes over the player. Death, same fade as falling in. |

When the meter drains back below a threshold, that stage reverses: the shape sinks, sound returns with a soft swell, colour comes back. Recovery is visible so the player learns the rule without a tutorial.

**Stare limit by zone**

| Zone | Stare limit | Notes |
| --- | --- | --- |
| 1. Lido | 6.0 s | Generous. Room 1-3 forces the first full warning sequence on a jump whose landing is below eye level. |
| 2. Plant | 4.0 s | Wider gaps; mirrors appear in room 2-3. |
| 3. Deep End | 2.5 s | Mirrored ceilings and lights from below are the main way to aim. |
| Room 3-4 (final descent) | 1.5 s | The hardest stretch. |

**Ways to aim without staring.** These are introduced in this order and become essential:

1. **Lifeguard chairs** (Zone 1): climb high, study the route from above while looking across the room rather than down.
2. **Wall mirrors** (Zone 2): angled panels show the next platform’s position from the side.
3. **Mirrored ceilings** (Zone 3): the whole room is reflected overhead; the player looks up to line up jumps.
4. **Light from below** (Zone 3): platforms cast sharp shadows on the ceiling and walls, giving their outlines without looking at the water.
5. **Sound:** each floating platform has a soft knock or squeak, panned in 3D, so the player can place it by ear.

**The shapes themselves.** Never shown clearly. They are dark silhouettes 50–400 m long, far below the surface, softened by depth fog. Three kinds: a very long body that passes the length of a room (an eel or whale outline, without a face), a broad flat pale mass that rises during the warning stage, and the single shape at the ending that looks back. They do not chase, do not surface outside a stare attack, and never make a sound the player can locate.

## Difficulty and checkpoints

The game is meant to be very hard, with only three checkpoints in the whole game: one at the start of each zone. A death sends the player back to the start of the zone, up to four rooms and roughly 10 to 20 minutes of play.

**Checkpoint rules**

- A checkpoint is a dry lifeguard station: a folded towel on a bench, a lit sign reading LIFEGUARD ON DUTY, and a chalkboard. Walking onto the towel saves.
- The chalkboard keeps a tally of the player’s deaths in this zone, in chalk marks. This is the only death counter.
- Checkpoints: CP1 at the start of room 1-1, CP2 at the start of room 2-1, CP3 at the start of room 3-1. No checkpoint before the ending: the player must clear all of Zone 3 in one run.
- Progress is saved to the browser’s localStorage, so closing the tab keeps the last checkpoint. A “New game” option on the title screen clears it.

**On death**

- 2-second fade (described under Core mechanics), then respawn at the zone’s checkpoint, facing into the zone.
- All platforms, waves and wakes reset to their starting state. The stare meter resets to zero.
- No lives, no game over, no hints after repeated deaths.

**Keeping it fair**

- Every jump in the critical path must be clearable with at least 0.4 m of margin at the movement values above. Level layouts are checked against these numbers before art is final.
- Platform timings (sinking, tipping, waves) are fixed and repeatable. No random elements on the critical path.
- Hitboxes for platforms match the visible top surface. The water kill plane sits 5 cm below the visible surface.
- A difficulty setting is not planned. The stare limits and checkpoint count are the main values to tune if playtests show the game is too harsh.

## Level outline

The game has 12 rooms in three zones of four, plus the ending. Each zone ends in a vertical drop that takes the player physically lower, so the descent is felt, not just described.

### Zone 1: Lido (bright tile)

Bright white tile, warm hazy daylight from skylights that cannot be outside, teal water. The pool floor is visible 2 m down, but drains and missing tiles open onto blackness beneath it. Stare limit 6 s. Checkpoint CP1 at the entrance.

| Room | Layout | Teaches | Horror beat |
| --- | --- | --- | --- |
| 1-1 Turnstiles | Dry entry corridor with turnstiles, then a hall of tile ledges over 1–2 m gaps. Arches along one wall, as in the reference images. | Walk, jump, wet-tile sliding. | A shadow passes under an open drain in the floor, too long to see both ends. |
| 1-2 Lap Pool | A 100 m lap pool crossed on its lane ropes, with short tile islands between. | Balance on ropes, Shift to slow down. | One long shape swims the full length below the floor, bigger than the pool. A scripted wake swings the ropes. |
| 1-3 Kiddie Fountains | Splash area with pool noodles, inflatable rings and a raft, plus one jump to a landing below eye level. | Sinking and tilting platforms. First full stare warning, forced by the low landing. | The broad pale mass rises during the warning and sinks when the player looks up. |
| 1-4 Slide Tower | Climb three lifeguard chairs and a ladder to the top of a tower, then ride a long enclosed flume down through the floor. | Using height to plan; riding the flume. | The flume passes a window that shows the water from below, endless and blue-black. Exit into Zone 2. |

### Zone 2: Plant (service tunnels)

The pool’s machinery: low concrete and tile tunnels, buzzing fluorescent tubes, some flickering, pipes and catwalks, faded pink and lavender signage. Water is green-grey and no floor is visible. Stare limit 4 s. Checkpoint CP2 at the flume exit.

| Room | Layout | Teaches | Horror beat |
| --- | --- | --- | --- |
| 2-1 Filter Gallery | Rows of filter tanks joined by pipes and catwalks; some grates drop when stepped on. | Pipes as balance beams; drop-away catwalks. | A PA announcement, too muffled to understand, plays from a speaker that is underwater. |
| 2-2 Pump Hall | A huge hall with three slow pumps that drive a current. Floating platforms ride the current in loops. | Timing rides on moving platforms. | A shape passes under the current; its wake stalls the platforms for a few seconds. |
| 2-3 Changing Rooms | Flooded locker room: locker tops, benches, shower partitions. Mirrors line the walls. | Mirrors to aim; tipping lockers. | In one mirror, the water in the reflection is much darker than the real water. |
| 2-4 Drain Shaft | A giant round drain shaft, 30 m across. Ledges spiral down its wall. Angled mirror panels on the wall show the ledges below. | Descending while hardly looking down. | Halfway down, the shaft wall gives way to open water on one side, and something huge rises past the opening. Exit at the bottom into Zone 3. |

### Zone 3: Deep End (dark halls lit from below)

The only light comes from pool lights below the surface, so the water glows blue-white and everything above it is dark. Ceilings are mirrored. Stare limit 2.5 s, then 1.5 s in room 3-4. Checkpoint CP3 at the shaft bottom. No further checkpoint.

| Room | Layout | Teaches | Horror beat |
| --- | --- | --- | --- |
| 3-1 Mirror Natatorium | Large hall with a fully mirrored ceiling; small tile pillars spaced 2.5–3.5 m apart. | Aiming by looking up. | In the ceiling reflection, the shapes are visible, much closer to the surface than they look from above. |
| 3-2 Wave Pool | A wave pool with low ledges that a wave covers every 8 s, and high ledges that stay dry. | Timing against waves. | The waves are caused by a shape turning over far below; the last wave in the room is larger than the rest. |
| 3-3 Light Hall | A long corridor where the pool lights are the only reference; platforms show as black silhouettes against the light and as shadows on the walls. | Reading shadows and sound to place platforms. | Lights below go out one by one as a shape passes over them. |
| 3-4 High Dive | A row of diving boards and narrow ladders descending through a vast dark space toward one lit doorway. Stare limit 1.5 s. | Everything at once. | The shapes are everywhere below, and wakes rock the boards on a fixed rhythm. |

### Ending: The Dry Room

A small, dry, warmly lit tile room with a bench and a towel, the first dry room since the checkpoints. The player has full control and nothing can hurt them here. A single door is in the far wall.

When the player opens it, the door opens onto an ocean, endless, calm, level with the doorway’s floor, under a pale sky with no sun. After a few seconds, one shape surfaces partly in the middle distance and turns toward the player. It does not approach. If the player steps through the door, or after 30 s, the screen fades to white, then the title “boo” and the credits. The player is never told what the shape is.

## Art direction

The look follows the two reference images: small square white tile on every surface, arches and square columns, teal water with caustic light on the tile, soft haze, and openings that lead into brighter or darker rooms. Vaporwave enters through colour accents and signage, not through neon everywhere.

**Palette**

| Use | Colour |
| --- | --- |
| Tile | #EDEFE8 (warm off-white), grout #BFC7C0 |
| Shallow water | #5FD3C0 |
| Deep water (Zone 2) | #2F5A52 |
| Deep water (Zone 3) | #0B2A33, glowing #9FE8FF near lights |
| Haze, Zone 1 | #F4EBD0 |
| Accent (signs, tiles, inflatables) | pink #F2A7C3, lavender #B9A7E8 |

**Lighting.** Static lighting is baked in Blender (Cycles) into lightmaps, so rooms look soft and bright at low runtime cost. Each zone adds a small number of real-time lights: one directional “skylight” in Zone 1, flickering tube lights in Zone 2, and upward spot lights from under the water in Zone 3.

**Water.** One custom shader used everywhere, with:

- planar reflection of the room on the surface;
- refraction, with colour fading from the zone’s shallow to deep colour by depth;
- animated caustics projected onto tile near the surface;
- two scrolling normal maps for ripples;
- a `darkness` input from 0 to 1 driven by the stare meter.

Below the pool floor there is no geometry, only a depth-fog gradient to near-black, so the water reads as bottomless.

**Fog.** Exponential fog per zone: warm white in Zone 1, grey-green in Zone 2, black-blue in Zone 3.

**Post-processing.** Soft bloom on bright tile and light sources; slight chromatic aberration and barrel distortion at the screen edges, as in the second reference image; light film grain; vignette that strengthens with the stare meter.

**Signage.** Clean pool signage that is slightly wrong: NO RUNNING, depth markers reading 1.2 m, 2 m, then 40 m, 400 m and 4,000 m, and room numbers that skip. Text in a plain 1980s sans serif.

## Audio

There is no music until the ending. The soundscape is room tone, the player’s own body, and a low presence from below.

| Layer | Sounds | Notes |
| --- | --- | --- |
| Room tone | Echoing drips, water lapping at the pool edge, ventilation hum, fluorescent buzz (Zone 2) | Per-room convolution reverb: long and bright in tiled halls, short and dead in tunnels. |
| Distant PA | Chimes and muffled announcements, never intelligible | One every 1–3 minutes from a random speaker. Underwater speakers in Zone 2 and 3 sound wetter. |
| From below | Sub-bass hum (30–60 Hz) that swells when a shape passes; slow, very low groans | Felt more than heard. Mixed under everything; louder each zone. |
| Player | Footsteps (dry tile, wet tile, metal grate, rubber), breathing, cloth, rope creak, inflatable squeak | Breathing gets faster during the Silence stage of the stare meter. |
| Platforms | Noodle knock, inflatable squeak, rope creak, locker clang, flume rush | 3D-panned so the player can locate platforms by ear. |
| Stare warnings | Silence stage ducks every layer except Player; Rising adds a pressure tone; Attack is a deep, muffled roar into silence | The ducking is the main sound cue. |
| Death | Splash, then underwater muffle, then silence |  |
| Ending | Ocean wind and gentle waves when the door opens; one long, low tone when the shape turns | The only musical sound in the game. |

All audio runs through the Web Audio API with one master bus and separate gain nodes per layer, so the stare system can duck groups. Files are .ogg with an .m4a fallback for Safari, mono for positioned sounds, stereo for beds.

## Blender asset list

Rooms are built from a modular kit on a 1 m grid, so Codex can assemble all 12 rooms from the same parts. Each room is exported as one .glb; shared props are separate .glb files placed by the room file.

**Export rules (all assets)**

- glTF 2.0 binary (.glb), metres, Blender’s default +Y-up conversion, origin at the base centre of each prop.
- Meshopt or Draco geometry compression; textures as KTX2 (Basis), max 2048 px, most 1024 px.
- Lightmaps baked in Cycles into a second UV set (UV1), one 2048 px lightmap per room.
- Colliders are separate, simple meshes named `<name>_col` (boxes and low-poly hulls), hidden in the render.
- Gameplay data goes in Blender custom properties, which export as glTF `extras`, e.g. `type: "noodle"`, `sinkDelay: 1.5`, `resurfaceDelay: 4`. Markers (empties) mark spawns, checkpoints, wake paths and sound emitters: `spawn_cp1`, `wake_path_01`, `sfx_drip_03`.
- One room file should stay under 8 MB compressed.

**Modular architecture kit**

| Asset | Variants | Triangles (each) |
| --- | --- | --- |
| Wall, tiled | 1 m, 2 m, 4 m wide × 4 m high; inner and outer corners | ≤ 200 |
| Arch opening | 2 m and 4 m wide, round top | ≤ 800 |
| Square column | 0.6 m and 1 m | ≤ 150 |
| Floor and ceiling slabs | 1 m, 2 m, 4 m; mirrored-ceiling variant | ≤ 50 |
| Pool edge / coping | straight, corner, with gutter | ≤ 300 |
| Steps into water | 3-step, 5-step | ≤ 400 |
| Tile ledge | 0.3, 0.6, 1, 2 m wide; lengths 1–4 m | ≤ 100 |
| Skylight panel | 2 × 2 m | ≤ 100 |
| Tunnel section (Zone 2) | straight, corner, T-junction; concrete and tile | ≤ 600 |
| Pipe kit | straight 1/2/4 m, elbow, valve, flange | ≤ 300 |
| Catwalk | 1 m and 2 m sections, railing, drop-away variant | ≤ 500 |
| Drain shaft ring | 30 m diameter wall segment with spiral ledge | ≤ 3,000 |

**Platforms and props**

| Asset | Notes | Triangles |
| --- | --- | --- |
| Lane rope | 1 m segment with float discs; rigged with 8 bones for sag and sway | ≤ 1,200 |
| Pool noodle | 1.5 m; pink, lavender, teal | ≤ 300 |
| Inflatable ring and raft | Shape keys for deflating | ≤ 1,500 |
| Lifeguard chair | 3 m and 5 m tall, with ladder | ≤ 2,000 |
| Slide flume | straight, 45° and 90° curves, drop, enclosed tube with window | ≤ 1,500 |
| Ladder and handrails | pool ladder, 2 m and 4 m wall ladders | ≤ 600 |
| Turnstile |  | ≤ 1,500 |
| Lockers, bench, shower partition | Locker has a tip-over pivot marker | ≤ 800 |
| Pump | large, with rotating paddle as a separate object | ≤ 5,000 |
| Wall mirror panel | flat and angled | ≤ 50 |
| Diving board and high-dive tower | 1 m, 3 m, 10 m | ≤ 2,500 |
| Underwater pool light |  | ≤ 200 |
| PA speaker, wall clock, signage plates | Text on a signage texture atlas | ≤ 300 |
| Checkpoint station | towel, bench, lit sign, chalkboard (tally drawn in code) | ≤ 2,000 |
| Ending door and frame | Opens on a hinge | ≤ 800 |

**Shapes and ending**

| Asset | Notes | Triangles |
| --- | --- | --- |
| Long shape | 300 m body, eel or whale outline, no face; animated by vertex sway in the shader | ≤ 4,000 |
| Pale mass | Broad flat form for the stare attack; scales up as it rises | ≤ 3,000 |
| Ending shape | Partly surfaced form that turns its head toward the player; only one with an armature | ≤ 8,000 |
| Ocean set | Large ocean plane, sky dome, horizon | ≤ 2,000 |

**Textures**

- Tile set (albedo, normal, roughness): white 5 cm tile, white 10 cm tile, pink accent tile, dark grout grime variant.
- Concrete, painted metal, rubber, vinyl (inflatables), towel cloth.
- Water normal maps (2), caustics animation (512 px, 16-frame flipbook).
- Decals: water stains, rust drips, depth marker numbers.
- Signage atlas, chalk tally sheet.

## Tech and hosting

The game is a static web app: Three.js for rendering, Rapier for physics, built with Vite and TypeScript, stored on GitHub and served at bensonperry.com/boo.

**Stack**

| Part | Choice | Why |
| --- | --- | --- |
| Rendering | Three.js, WebGLRenderer (WebGL 2) | Widest browser support; loads glTF from Blender directly. |
| Physics and player | Rapier (`@dimforge/rapier3d-compat`), kinematic character controller | Reliable capsule movement, slopes and moving platforms. |
| Asset loading | GLTFLoader with KTX2Loader and Meshopt/Draco decoders | Matches the export rules. |
| Post-processing | `postprocessing` (pmndrs) library | Bloom, chromatic aberration, vignette, grain in one pass chain. |
| Audio | Web Audio API, small wrapper of our own | Needs per-layer ducking for the stare system. |
| Build | Vite + TypeScript, `base: '/boo/'` | All asset paths resolve under /boo. |

**Repository layout**

```
boo/
  blender/          .blend source files (Git LFS)
  public/assets/    exported .glb, .ktx2, audio
  src/
    main.ts         boot, title screen, loop
    player/         controller, balance, camera roll
    stare/          raycast grid, meter, warning stages
    water/          water shader and darkness input
    platforms/      noodle, inflatable, rope, wave, locker logic
    rooms/          room loader, markers, wakes, checkpoints
    audio/          buses, ducking, emitters
    save/           localStorage checkpoint save
  index.html
```

**Rooms load one at a time.** The next room’s .glb loads in the background while the player is in the current one. Doorways between rooms are short corridors that hide the swap.

**Performance budget (target: 60 fps on a recent laptop with integrated graphics, 1080p)**

| Measure | Budget |
| --- | --- |
| Visible triangles | ≤ 300,000 |
| Draw calls | ≤ 150 |
| Real-time lights | ≤ 4 per room |
| Planar reflections | 1 per room (the water), at half resolution |
| First download before play | ≤ 25 MB |
| Each later room | ≤ 8 MB |

A settings menu offers half-resolution rendering and reflections off for slower machines.

**Hosting at bensonperry.com/boo.** bensonperry.com is served by GitHub Pages behind Cloudflare, so a repository `benson/boo` with Pages turned on is served at bensonperry.com/boo with no extra domain setup. Deploy with a GitHub Actions workflow that runs `vite build` and publishes `dist/` to Pages. Check that Cloudflare caching does not hold old builds: give built files hashed names (Vite’s default) and keep `index.html` uncached.

## Build milestones

Build the feel first in grey boxes, then the stare system, then art. Each milestone ends with something playable in the browser.

1. **Grey-box movement.** Vite + Three.js + Rapier project, player controller with the movement numbers above, one test room of plain boxes over a water plane, death and respawn. Deployed to bensonperry.com/boo from the start.
2. **Platforms.** All platform types from the table working on placeholder meshes, including balance and camera roll.
3. **Stare system.** Raycast grid, meter, all four warning stages with placeholder visuals and audio ducking, plus one placeholder shape.
4. **Water and look test.** Water shader, caustics, fog and post-processing in room 1-1 built from the first Blender kit pieces. Compare against the reference images.
5. **Zone 1 complete.** Rooms 1-1 to 1-4 with final art, checkpoint station, save, audio. Playtest for difficulty here before building further.
6. **Zone 2 complete.** Rooms 2-1 to 2-4, mirrors, pumps and currents.
7. **Zone 3 and ending.** Rooms 3-1 to 3-4, mirrored ceilings, waves, lights from below, the Dry Room and the ocean.
8. **Polish.** Title screen, settings (sensitivity, volume, quality), performance pass against the budget, loading between rooms.

## Open questions

- [ ] Is one checkpoint per zone the right level of harshness? Decide after the Zone 1 playtest.
