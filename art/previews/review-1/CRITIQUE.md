# First playtest review

The strongest scare is the moment an apparently empty lane blinks. The weakest moments are the ones where the player is doing everything right and the room gives them no evidence of what is happening.

[Turnstiles · last eight seconds of a stare](turnstiles.webm) · [Drain Shaft · walking past the glass](drain.webm) · [High Dive · the eye under the stage](high-dive.webm)

## Ten findings, in order of impact

Each comparison has the original above and the revision below. The first seven findings have changes in this pass.

1. **Light Hall can drown a player who follows the ladder.** A right-side fall at the entrance carried me directly under the numbered buttress. Holding upward kept my feet at −2.31 m, exactly a body length below its −0.56 m soffit. The head stayed pinned from second two through second seven. I died on the way back. I moved both entry ladders 96 cm along the deck to a clear bay. The same input from the relocated ladder got out in 6.18 seconds. The concrete still blocks the swimmer. [Fall and seconds 2, 4 and 6](1-rescue.jpg)

2. **The Drain Shaft wastes its best sightline.** At the middle of the descent the black panes seemed painted. Each fragment looked up a fixed window coordinate, so the creature had no parallax against the mullions. Walking past now moves the optical viewpoint by the same distance. Six recessed wash lights illuminate the water beyond the glass. The pupil moves behind the steel, and a jump can cut the sighting short. [Descent](2-shaft.jpg)

3. **The first room lets the eye miss the route.** The old ten-metre patrol radius put the centre of the cornea beyond the usable water in several rooms. In Turnstiles the closest observation point was a side rest by the wall. In Slide Tower the service gallery test registered no exposure over 22 seconds. I narrowed the ordinary patrol, kept the bespoke long crossings, and added a small fixation before the big blink. The creature never follows the walking camera. [Turnstiles from the same tile at 5, 12, 13.5 and 17.5 seconds](3-crossing.jpg)

4. **Slide Tower looked like a black pipe with a projected image at the end.** The old virtual camera swivelled to track a moving target. That cancelled part of the rider’s travel. The sleeve now maps metres travelled down the actual incline to metres across the socket. The rim crosses the left side before the exit fills the view. The light budget comes from the lamps at the ends of the sleeve, independent of camera distance. [Slide pass](4-sleeve.jpg)

5. **Some falls cut to almost solid black.** In Filter Gallery and the Wave Pool only two or three bubble rims survived at the low point. The rescue lamps were visible meshes but missing from the underwater light field. I coupled the first illuminated rung to that field and distributed part of each diffuser’s power into a broader beam. The socket and globe take the same directional and diffuse light through the existing seawater. The darkest downward views are still very dim, particularly below the high landing where there is no low rung lamp. [Entry troughs in 2-1, 3-2, 3-4 and 1-1](5-lamps.jpg)

6. **The exits looked like missing textures.** A bright unbroken rectangle stopped the eye at the end of each transfer corridor. Repeating it across rooms gave away the level boundary. I added actual rounded glass blocks, grout, a lintel and metal rails around an open central bay. The old lit return remains behind it. The first version filled the entire opening and looked like a dead end, so I removed the middle blocks. [Approach to three exits](6-threshold.jpg)

7. **The final ocean looked like a polished table.** At the Dry Room door the creature moved, but its reflection stayed broad and nearly smooth. A low-resolution reflection used a fixed offset and a constant blend. The open sea now resolves long gravity waves on the mesh and shorter wavelengths in the normals. The reflected view follows the disturbed ray, with the same Fresnel calculation as the pools. [Doorway through the reveal](7-ending.jpg)

8. **Pump Hall has too much waiting between decisions.** The route took about 33 seconds. From a stationary deck the repeated flywheels are often more legible than the pad on its return journey. I would test a different motor phase on the second crossing before changing the route. The current traversal and wakes stay intact.
9. **High Dive asks too much of a swimmer at the entrance.** A fall from the top followed by a surface swim and climb took about 17 seconds. The long climb is safe once caught, but the next handhold is hard to judge from below. A recovery stage halfway up deserves a separate route test.
10. **The last door leaf competes with the eye.** Approaching straight on leaves a large dark slab at the left of the final composition. The opening has good scale, but the flat insert reads as much closer and sharper than anything beyond it. Keep the hinge and test a wider final swing against off-axis approaches.

## Creature check

The globe is 24 m across, with a 12.5 m iris. A rope, rung or guard rail crossing it does more for the scale than a clear view of the whole disc. The strongest close views read as wet tissue inside a mineral shelf. There is no identifiable whale profile. The tunnel still risks looking too much like an isolated iris if the player catches only one frame.

With the gaze held on a clear part of the moving body, Turnstiles reached attack at 18.20 s. The eye centre moved from x 3.70 to 4.03 m during that approach. The blink closes in about 1.7 s, pauses and takes almost two seconds to open. The smaller glance takes about 0.8 s, followed by a larger post-blink shift and a damped return. The turn takes nine minutes. The body and the pressure source share a trajectory. The walking test moves the player eight metres and compares the source with a stationary observer on every tick. Swimming still initiates pursuit.

## What is approximated

- The impossible side windows are optical portals into the same animated model. A rigid change of coordinates preserves movement and rotation, but these spaces could not physically adjoin both the horizontal pool surface and the same eye. The port uses an equivalent luminous aperture and a straight path through water. The curved sleeve does not solve multiple refractions through acrylic.
- The fixture atlas stores directional moments. A two-lobe spread approximates a diffuser without tracing every fixture per pixel. The glass blocks approximate the scattering of opal glass. The original baked indirect illumination remains in place.
- The exterior is a linear deep-water wave spectrum with gravity dispersion. Only the three longest bands displace vertices. The rest are filtered by the pixel footprint. This is an open-sea surface model, with no kilometre-wide breaking-wave or displaced-volume solve at the ending. The enclosed rooms retain their coupled solver.

## Baseline sheets and method

I ran the route, a stationary stare and a missed-edge swim as separate takes so a death could not skip a jump. The route uses the game simulation, platforms, lane ropes and checkpoints. The stare probe chooses an edge near the crossing and holds a fixed view using the real gaze readback. The swim starts at a ladder, goes over the edge and attempts a return. The Dry Room has only a walk and the doorway reveal.

Each sheet contains twelve eye-level views downsampled from 1920 × 1080. Read left to right, six route frames, three held looks and three swim frames. Lap Pool includes the route’s additional stare and rope shots. Light Hall ends under the footing. The Dry Room is chronological. The clips are silent, 1280 × 720 at 30 fps.

| Zone | Room sheets |
|---|---|
| 1 | [Turnstiles](room-01.jpg) · [Lap Pool](room-02.jpg) · [Kiddie Fountains](room-03.jpg) · [Slide Tower](room-04.jpg) |
| 2 | [Filter Gallery](room-05.jpg) · [Pump Hall](room-06.jpg) · [Changing Rooms](room-07.jpg) · [Drain Shaft](room-08.jpg) |
| 3 | [Mirror Natatorium](room-09.jpg) · [Wave Pool](room-10.jpg) · [Light Hall](room-11.jpg) · [High Dive](room-12.jpg) |
| Ending | [Dry Room](room-13.jpg) |

Run `node tools/playthrough.mjs` with `QUALITY=high` and `REVIEW=1` to collect the extra route frames. Separate runs with `WATCH=1` and `SWIM=1` take numeric room arguments 1 through 12. For video frames use `STUDY_MODE=film` with WATCH or `STUDY_MODE=passage` with the route in room 8. The comparisons replay the corresponding route or fixed sightline. The rescue starts at the corresponding rung after relocation.
