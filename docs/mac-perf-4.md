# Round 4 · Measure the frame on Metal

| Workload | Mean frame ms before → after | Triangles per frame before → after |
| --- | ---: | ---: |
| 1080p High, 13 rooms | 6.06 → 5.32 | 5.05M → 3.69M |
| 1080p Balanced, 13 rooms | 5.41 → 4.77 | 4.79M → 3.44M |
| Throttled High, 3 rooms | 33.31 → 29.10 | 6.05M → 4.55M |
| Throttled Balanced, 3 rooms | 31.27 → 26.24 | 5.67M → 4.19M |

The 4× CPU proxy on the RTX 4090 improved on Balanced from 16.35 to 15.43 ms in 1-1, 32.94 to 30.21 ms in 1-2 and 44.51 to 33.08 ms in 2-2. The last two still exceed 16.67 ms. The first room fell from 3.706M to 2.531M submitted triangles. Its combined Feedback time fell from 0.859 to 0.680 ms. On this driver the upscale draw cost about 0.073 ms in the same view. Looking straight up skipped all three of Ocean, Shadow and Sediment in these rooms. The 4090 cannot validate the 19 ms symptom on Mac. No M3 speedup is assumed.

There were desktop regressions of 0.23–0.29 ms in 1-1 High and 2-4, 3-3 and Dry Balanced. The 1-1 High proxy was flat. The automated 4090 ablation ranked Feedback + gaze first at 0.93 ms and water + foam second at 0.67 ms. Results can differ on Metal.

## Running it on the MacBook Air

1. After deployment, open [the automatic benchmark](https://bensonperry.com/boo/?perf=ablate) in Chrome. Match the last window size, zoom and power setup if possible.
2. Keep the tab in front. It loads the first room on Balanced and runs by itself. Reflections or water can freeze during the test. Allow roughly 2–3 minutes at 34 fps.
3. Wait for **Ablation complete**, click **Copy report** and paste the whole report back. Mention other busy applications. Reload without the query for normal play.

## Reading the ranking

In the [second M3 report](perf-reports/m3-air-room1-balanced-2026-12-20.txt), the GPU intervals cannot fit inside the 29.0 ms frame. Apple/Metal therefore gets no elapsed queries. We rank by animation-frame intervals. Where usable, one EXT elapsed query for the whole GL frame gives a second delta over complete 90-sample blocks.

The diagnostic camera stays at the entrance, pitched down 0.38 radians. Its clock advances 7/240 s per render to reproduce 3.5 substeps on average. The solver timestep stays fixed. After the reveal and a three-second grace period, two sweeps in opposite order alternate full renders with omissions. Each omission shares a baseline with its neighbours. Discard 30 intervals after each change, measure 90, then subtract the omitted mean from the mean of its two adjacent full runs. Restart interrupted blocks after tab suspension.

Positive values are milliseconds saved per frame. The pair shows repeatability. Keep negative results. Background load, thermal drift, scene motion and display refresh quantization matter. At the refresh cap a cheaper pass can save zero presented time. Omissions also change downstream costs. Do not add the rows or use a stationary test to price an active MPM splash. The upscale comparison presents one texture sample so Chrome keeps compositing.

## Findings

- **Feedback.** The old 19.277 ms combined polls before physics and rendering, completed browser-to-JS copies, callbacks and issuing the next water gather. The old code already used zero-timeout waits. That aggregate cannot pinpoint a Metal stall. The report now separates submission, polling, retrieval and CPU application. Water, optional 3×3 sight and 5×5 gaze share one packet and an end-of-frame fence. The three-slot ring polls before the next update. Only explicit success permits a read. Busy slots keep their contents and the game retains the last valid sample. The MPM bridge polls its own ring asynchronously because it can finish between frames. Chrome can still incur IPC cost on a signalled buffer.
- **Triangles.** Low used the smaller creature and water mesh. At 1080p Balanced the original 1-1 entrance submitted 511,296 creature triangles four times, 802,816 water triangles and about 286k room triangles per reflection or refraction view. The four creature draws now total about 895k triangles at this pose. Each camera reuses an ordered index list while the visible cells stay within its guard. Each mirror and each water reflection inside a mirror keeps a stable list, even when Three reuses a virtual camera. Bounds include deformation. Both solver cameras keep the original surfaces within their domains. Combined room Detail and Caps meshes use the same conservative frustum test. We avoid guessing at occlusion behind transparent walls.
- **Ladders.** Rails, lights and sleeves use instanced height batches. The bend drops from 400 to 167 triangles below 2.4 pixels of rail diameter and returns to full detail above 2.8. Regenerate with `blender -b --factory-startup --python art/turnstiles/rail-lod.py`. With `RAIL_DIFF=1`, run `node tools/playthrough.mjs 1 2` to force both meshes at both thresholds. Eight 1080p pairs tested distances of 19.0 and 22.1 m on High and 14.4 and 16.7 m on Balanced. At worst 60 pixels changed by more than eight and the mean maximum RGB difference per pixel was below 0.0011.
- **Ocean and sediment.** In pools, Ocean draws the submerged animal for refraction. A dry camera sees both animal and particles through visible water. The FFT and projected grid are prepared and drawn only in the Dry Room. Looking at the ceiling in 1-1 skips the creature, shadow and sediment draws. A missed wired window can now skip them too. Currents continue moving particles off camera. Independent side and slide views keep their own inputs.
- **Lighting.** Lightmaps and an unchanged occluder mask stay cached. Lamps dirty the union of their old and new footprints in each affected air slice. The flicker bank dirties its affected regions during the cycle. Overlaps retain additive order. The twelve underwater slices need current surface gradients and curvature. The shadow texture contains only the animated creature. Reuse requires an identical pose, time, clearance map and resolution.
- **Film and water.** Both run at grid resolution and already store sheets and water in half floats. The R32F height capture feeds velocity by differencing successive positions. Halving it would change the forcing. The small RG32F swimmer input also stays intact. Capillaries keep their own physical spacing. The CPU now evaluates separable hull coverage once per column and row with double-precision scratch storage. On 192 and 448 grids, 240 moving and tilting twin-hull updates each produced byte-identical masks against the parent. The isolated 448 run in Node took 73 ms total, down from 160. Grid sizes, substeps, fluid equations and MPM budgets stay unchanged.
- **Upscale and gaze.** Reconstruction draws one two-triangle pass at output size from an RGBA8 image, keeping twelve taps and two edge samples. It never renders the scene again. Gaze draws two triangles into a 5×5 RGBA8 target and contributes 100 bytes to the packet.

## Running the diagnostic locally

This example used the 4090 at the Mac viewport, Balanced and DPR 2, with CPU throttling and vsync disabled. It completed 5,400 intervals with zero late links. The 5,158 feedback reads had no queue drops. Mean CPU times were 0.002 ms per fence poll, 0.761 ms per buffer retrieval and 0.049 ms per application. This still leaves real browser transfer overhead. The upscale result straddles zero.

```text
30 settle + 90 measured rAF intervals per block
Baseline 3.51 ms
Ranked frame savings (ms) · mean   [paired runs]   GL total delta
Feedback + gaze        0.93   [1.02, 0.84]    0.82
Water + foam           0.67   [0.68, 0.65]    0.64
Room + refraction      0.36   [0.36, 0.35]    1.28
Planar                 0.34   [0.35, 0.33]    0.51
Light atlas            0.22   [0.06, 0.38]    0.25
Thin film + swell      0.22   [0.19, 0.25]    0.45
Puddles                0.21   [0.27, 0.15]    0.40
Ocean + sediment       0.14   [0.17, 0.12]    0.11
Shadow                 0.06   [0.10, 0.01]    0.08
Post                   0.02   [0.00, 0.04]    -0.01
Upscale               -0.02   [-0.06, 0.01]    -0.08
Vsync can hide gains. Deltas are not additive.
```

## Matched measurements

Reference `a949107` → candidate. Headless Chrome on RTX 4090, ANGLE D3D11, presentation limit disabled. The proxy uses the same GPU with 4× CPU throttling, 1556×1083 CSS and DPR 2. Balanced reconstructs 1167×812 there and 1440×810 at 1080p. The proxy cannot reproduce Metal queueing, memory bandwidth or thermal limits.

Each entrance gets 60 warm frames and 100 measured frames at two 120 Hz game ticks per render, followed by eight ceiling frames. Frame is mean begin-to-begin wall time. Feedback includes poll and submission on both revisions. Counts include reflected views. The last columns are the worse of entrance and ceiling, mean absolute 8-bit RGB error and percent of channels differing by more than eight. Limits are 0.05 and 0.2%. Use the same `tools/perf4.py` on both checkouts with a shared absolute `P4_ROOT`. Run it with `base` on the parent, `end` on the candidate and no arguments to compare via Pillow. Playwright needs headless Chrome. The separate 5,400-frame experiment runs via `node tools/ablate.mjs`.

### High · 1080p

| Room | Frame ms | Calls | M tris | Feedback CPU ms | Max mean | Max >8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1-1 | 4.00 → 4.26 | 399 → 335 | 3.992 → 2.831 | 0.693 → 0.923 | 0.00070 | 0.0006% |
| 1-2 | 7.86 → 6.72 | 856 → 517 | 7.573 → 6.002 | 0.813 → 0.639 | 0.00223 | 0.0020% |
| 1-3 | 5.84 → 5.06 | 497 → 437 | 4.181 → 3.017 | 0.783 → 0.778 | 0.01550 | 0.0413% |
| 1-4 | 7.80 → 6.05 | 434 → 384 | 3.776 → 2.532 | 0.806 → 0.590 | 0.01072 | 0.0245% |
| 2-1 | 5.19 → 4.70 | 401 → 361 | 4.302 → 3.138 | 0.659 → 1.230 | 0.00125 | 0.0019% |
| 2-2 | 9.87 → 7.59 | 821 → 739 | 6.596 → 4.950 | 0.832 → 0.538 | 0.00992 | 0.0152% |
| 2-3 | 8.72 → 8.24 | 1057 → 1007 | 9.232 → 7.200 | 0.726 → 0.528 | 0.00074 | 0.0001% |
| 2-4 | 7.66 → 6.65 | 560 → 623 | 7.290 → 5.007 | 0.879 → 0.412 | 0.00005 | 0.0000% |
| 3-1 | 4.89 → 4.44 | 363 → 335 | 3.967 → 2.818 | 0.639 → 0.782 | 0.00299 | 0.0040% |
| 3-2 | 4.70 → 4.29 | 330 → 282 | 4.585 → 3.427 | 0.622 → 0.975 | 0.01768 | 0.0339% |
| 3-3 | 6.08 → 5.86 | 645 → 558 | 5.513 → 3.994 | 0.837 → 0.647 | 0.00077 | 0.0000% |
| 3-4 | 4.47 → 3.70 | 326 → 306 | 3.452 → 2.322 | 0.697 → 0.507 | 0.00024 | 0.0004% |
| Dry | 1.73 → 1.54 | 68 → 68 | 1.149 → 0.714 | 0.640 → 0.470 | 0.00000 | 0.0000% |
| Mean / worst | 6.06 → 5.32 | 520 → 458 | 5.047 → 3.689 | 0.740 → 0.694 | 0.01768 | 0.0413% |

### High · Throttled proxy

| Room | Frame ms | Calls | M tris | Feedback CPU ms | Max mean | Max >8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1-1 | 18.12 → 18.13 | 393 → 329 | 3.992 → 2.815 | 0.901 → 0.683 | 0.00492 | 0.0053% |
| 1-2 | 35.55 → 32.00 | 854 → 517 | 7.573 → 5.981 | 1.505 → 1.404 | 0.00475 | 0.0013% |
| 2-2 | 46.25 → 37.17 | 811 → 732 | 6.575 → 4.859 | 0.939 → 0.769 | 0.01282 | 0.0228% |
| Mean / worst | 33.31 → 29.10 | 686 → 526 | 6.047 → 4.552 | 1.115 → 0.952 | 0.01282 | 0.0228% |

### Balanced · 1080p

| Room | Frame ms | Calls | M tris | Feedback CPU ms | Max mean | Max >8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1-1 | 3.49 → 3.33 | 310 → 262 | 3.706 → 2.547 | 0.514 → 0.384 | 0.00153 | 0.0031% |
| 1-2 | 7.06 → 6.25 | 732 → 444 | 7.077 → 5.518 | 0.735 → 0.654 | 0.00234 | 0.0030% |
| 1-3 | 5.67 → 4.87 | 498 → 438 | 4.181 → 3.017 | 0.754 → 0.520 | 0.00937 | 0.0101% |
| 1-4 | 6.00 → 5.68 | 340 → 302 | 3.547 → 2.340 | 0.733 → 0.589 | 0.00612 | 0.0138% |
| 2-1 | 4.27 → 3.50 | 311 → 281 | 3.938 → 2.778 | 0.585 → 0.420 | 0.00106 | 0.0004% |
| 2-2 | 8.99 → 7.08 | 708 → 639 | 6.247 → 4.620 | 0.691 → 0.405 | 0.01052 | 0.0147% |
| 2-3 | 7.91 → 7.56 | 945 → 903 | 8.849 → 6.816 | 0.619 → 0.419 | 0.00145 | 0.0000% |
| 2-4 | 6.17 → 6.46 | 525 → 576 | 7.155 → 4.926 | 0.597 → 0.400 | 0.00012 | 0.0000% |
| 3-1 | 5.92 → 3.67 | 283 → 262 | 3.688 → 2.544 | 0.873 → 0.451 | 0.00591 | 0.0099% |
| 3-2 | 4.21 → 3.32 | 258 → 222 | 4.151 → 3.002 | 0.595 → 0.421 | 0.01823 | 0.0360% |
| 3-3 | 5.54 → 5.77 | 558 → 485 | 5.317 → 3.803 | 0.825 → 0.697 | 0.00124 | 0.0002% |
| 3-4 | 3.84 → 3.10 | 221 → 209 | 3.218 → 2.088 | 0.617 → 0.440 | 0.00051 | 0.0010% |
| Dry | 1.26 → 1.49 | 69 → 69 | 1.149 → 0.714 | 0.424 → 0.597 | 0.00000 | 0.0000% |
| Mean / worst | 5.41 → 4.77 | 443 → 392 | 4.786 → 3.439 | 0.659 → 0.492 | 0.01823 | 0.0360% |

### Balanced · Throttled proxy

| Room | Frame ms | Calls | M tris | Feedback CPU ms | Max mean | Max >8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1-1 | 16.35 → 15.43 | 306 → 258 | 3.706 → 2.531 | 0.859 → 0.680 | 0.00415 | 0.0048% |
| 1-2 | 32.94 → 30.21 | 730 → 444 | 7.077 → 5.497 | 1.496 → 1.357 | 0.00594 | 0.0047% |
| 2-2 | 44.51 → 33.08 | 698 → 632 | 6.226 → 4.528 | 0.907 → 0.745 | 0.01318 | 0.0187% |
| Mean / worst | 31.27 → 26.24 | 578 → 445 | 5.670 → 4.186 | 1.087 → 0.927 | 0.01318 | 0.0187% |
