# M3 Air workload, round 7

Benson measured about 19 ms in two steady Balanced runs on the M3 Air. The earlier ablation had a large change in the baseline between sweeps. I used the ranking to prioritize the work and excluded it from the timing comparison. Reaching 60 fps from 19 ms requires a sustained saving of about 2.33 ms. Only a rerun on the Air can establish that result.

## What was being drawn

The indoor **Ocean** line counted the submerged animal. Only the Dry Room enables the horizon and runs the FFT. The indoor pass still needs the creature's colour and distance for visibility through water and for gaze. The profiler now calls it **Creature**. The ablation group is now **Creature + sediment**.

**Thin film** and **Swell** were also counting geometry. Each one measures the top of the moving hide, with different orthographic bounds and texel centres. Sampling one capture in place of the other would change the displaced volume. The profiler now separates the captures from the fullscreen grid work. The Room 1 fixed view used two triangles for the film solver and fourteen for swell. Both captures still use the full simulation mesh, including the animated lid.

**Shadow** contains just one moving caster. Static room occlusion is already separate. The shadow shader reads the second mip of a 384 m field, about 86 cm per sample on Balanced, and softens the comparison over another 80 cm. It now uses the distance rig with its original eye and lid. The primary image, breach and water forces do not inherit this substitution.

## Changes

* Distant water rows now span two or four grid cells only where a single cell has an estimated vertical pitch below 0.45 or 0.15 pixels in the resting view. All transverse vertices are shared across band boundaries. The heights, slopes, foam, optics and refraction textures stay at their original resolutions. Shared views, dives, grabs and surges retain the full sampling density. The solver, physics clock and MPM are unchanged.
* Smaller consecutive index ranges give both displacement cameras and the eye tighter culling. The ordinary submerged view also rejects entire padded cells below 45 m of depth, measured from the lower of the observer and sea level. At 45 m even green transmission is below 0.00000006. This restriction excludes dry ports and the exterior ocean.
* Both reflection cameras already have oblique clipping. The planar draw also has a projected water polygon, a scissor and a stencil. I kept the apron for distorted rays and rough mips. Where the camera is below every supporting bed, the mortar and rim hide the recessed landing tiles. The test uses the actual tilted, translated bed planes with a grazing margin. Reflections keep full detail on visible surfaces. A trial with four times as many culling cells on the general prop batches saved less than 1% of the Room 1 planar geometry, so I dropped it.
* The glass-block exit surround now uses two draws for its ten static parts, one per finish. The bricks and ladder fittings already use instancing.
* For an above-water camera, the atlas updates eight slices down to 44.7 m instead of twelve down to 280 m. The scattering integral stops at 20 m. Going underwater restores all twelve slices on the same frame, even if the simulation hasn't advanced. Estimated submerged coverage in Room 1 fell from 7,613,851 to 4,253,485 fragment contributions per refresh, down 44%. This counts light footprints at pixel centres and excludes the interface.
* Room materials reuse a single water-state lookup across wetting, rim light, caustics and puddles. The surface shader shares the refracted ray and skips the foam light lookup at zero coverage. The air integral hoists the ray span and atlas constants. I kept full precision for world coordinates, grazing refraction, depth and light transport. A desktop ANGLE comparison cannot certify half-precision rounding on Apple hardware.

## Room 1 measurements

Reference `65535b1` and candidate, Balanced, 1556 × 1083 CSS pixels, DPR 2, 1167 × 812 internal. Both runs used a 448 × 732 solver with 3.5 substeps on average, the same 1032 × 1685 capillary grid, WebGPU feedback and no active MPM particles in this stationary view.

| Submitted work | Before | After |
| --- | ---: | ---: |
| Draw calls | 218 | 199 |
| Triangles | 2,375,403 | 1,434,100 |
| Room + surface | 786k | 364k |
| Opaque scene shared with refraction | 283k | 283k |
| Planar | 282k | 206k |
| Puddles, averaged over refreshes | 95k | 69k |
| Shadow | 352k | 53k |
| Submerged animal | 295k | 208k |
| Exterior ocean | 0 | 0 |
| Film including capture | 101k | 84k |
| Swell including capture | 181k | 167k |

Windows Chrome used ANGLE D3D11 on the RTX 4090. The proxy uses the same GPU plus 4× CPU throttling. Each run used the in-game ablation with 30 settle frames and 90 measured intervals per block. The first line is the baseline frame interval in ms. Subsequent lines are the average reduction in ms from omitting the indicated work. They overlap, vary with queue timing and can be negative. They cannot be summed or converted into a forecast for the Air.

| Measurement | 4090 before | 4090 after | Proxy before | Proxy after |
| --- | ---: | ---: | ---: | ---: |
| **Frame interval** | **2.44** | **2.41** | **13.10** | **12.88** |
| Room + refraction | 0.54 | 0.53 | 2.97 | 2.54 |
| Light atlas | 0.11 | 0.26 | 0.39 | 0.54 |
| Water + foam | 0.54 | 0.57 | 2.42 | 2.48 |
| Puddles | 0.20 | 0.14 | 1.05 | 0.12 |
| Thin film + swell | 0.17 | 0.19 | 0.95 | 1.16 |
| Planar | 0.57 | 0.53 | 3.27 | 2.76 |
| Upscale | 0.04 | −0.01 | 0.00 | 0.34 |
| Feedback + gaze | 0.33 | 0.54 | 1.92 | 1.69 |
| Creature + sediment | 0.13 | 0.10 | 0.44 | 0.91 |
| Shadow | 0.05 | 0.02 | 0.22 | 0.05 |
| Post | 0.01 | 0.01 | 0.05 | 0.33 |

The work reduction is repeatable. The net timing differences are small relative to sweep noise. In particular, the atlas omission measured 0.47 and 0.06 ms in the two desktop sweeps despite the same scissor. Even the unchanged upscale and post passes moved on the proxy. The local measurements do **not** demonstrate a 2.5–4 ms gain.

To reproduce the timings, use `ASYNC_FEEDBACK=1` with `node tools/ablate.mjs`. Repeat with `MAC=1` for the CPU proxy. Use the development server and leave other GPU workloads idle for the timing runs.

## Verification

All 64 fixed and ceiling image pairs passed the existing limits. These are worst cases, in 8-bit channel levels and percentage of channels changing by more than eight.

| Image set | Pairs | Mean absolute difference | Channels over eight |
| --- | ---: | ---: | ---: |
| High, all rooms | 26 | 0.02407 | 0.0432% |
| Balanced, all rooms | 26 | 0.04435 | 0.1184% |
| High, proxy | 6 | 0.01879 | 0.0134% |
| Balanced, proxy | 6 | 0.01356 | 0.0063% |
| Limit | | 0.05 | 0.2% |

The image runs overlapped other headless checks. Use the separate ablations above for performance. To repeat the image check, run the updated `tools/perf4.py` with `base` on the reference sources and `end` on the candidate, with a shared `P4_ROOT` and `ASYNC_FEEDBACK=1`. Run without arguments to compare. After an initial Chrome renderer crash entering the ending, the image harness gives the FFT its own browser on both builds. It polls pending warm-up queries before timing. One Balanced ending capture needed a retry to obtain all 100 valid samples. The uninterrupted game playthrough reached the credits.

Twelve additional 1920 × 1080 Lap Pool comparisons with `tools/creature-distance.mjs 2` covered the approach and blink. Worst mean difference was 0.00031 with zero channels changing by more than eight. The world-lock check tracked the iris, creature, caustic and central shaft with zero pixel error.

All 213 unit tests, the production build and the cold Balanced route passed. The development feedback check covered 4,257,943 draws and 15,333 blits. No programs linked after reveal. Room 1 reported 56 fps during concurrent captures and 318 fps when run separately on the 4090 with the same Balanced setting and feedback check.
