# MacBook Air performance

[Original M3 report](perf-reports/m3-air-room1-2026-12-20.txt) · [All per-room passes and pixel checks](mac-perf-tables.md)

**On this RTX 4090**, summed GL time across the 13 fixed views fell from 5.81 to 4.72 ms at 1080p and from 14.00 to 11.45 ms at 4K. The first 1080p plunge fell from 14.23 to 5.61 ms, primarily by moving first-use program preparation out of the splash. All 26 High image pairs passed. Worst RGB mean absolute error was 0.021 out of 255, with at most 0.0465% of channels changing by more than eight.

**Thin film remains a device question.** Its 13-room mean fell from 0.060 to 0.052 ms at 1080p and from 0.057 to 0.048 ms at 4K. In the 100-frame CPU-throttled Low test it rose from 1.007 to 1.136 ms. The much smaller grid taking longer illustrates how strongly submission stalls can affect elapsed queries. The total of that test fell from 12.274 to 8.738 ms. Pointing at the ceiling cut calls from 96 to 48 with identical pixels. The Mac needs a repeat run to establish how much of the outlier remains on Metal.

Moving the nested planar view changes query attribution. The old callback resumed the room timer even when invoked during a mirrored draw. Compare the combined room, mirror and planar work as well as individual rows. The first-plunge sample includes the cost of lazy program creation on the original revision. It represents the first encounter and overstates the gain for repeat splashes.

Balanced brought the 1080p mean to 4.03 ms. The Lap Pool showed essentially no gain and Slide Tower was slightly slower. Balanced RGB MAE across individual rooms ranged from 1.285 to 2.769 out of 255.

## What the Mac report tells us

The M3 Air ran Chrome 159 with ANGLE Metal, Low's 192 × 314 simulation and 1011 × 704 output. The CSS viewport was 1556 × 1083 at DPR 2. Low drew 711,744 pixels per frame. The browser's physical 3112 × 2166 area is about 9.5 times larger. The renderer already avoids multiplying the buffer by device pixel ratio.

The nonnegative GL rows add to 52.152 ms. The same 120-frame sample reports **21.1 ms between frames**, 2.2 water steps and 0.5 MPM substeps per frame. It includes immersion and particle activity. Those timer intervals include queue gaps and can charge other work to the active query. Their reciprocal is unreliable as a frame rate. The report has no camera trace. The stationary deck view here has more draw calls and no underwater pass. A separate fall exercises that path.

At the historical 0.04 and 0.28 ms reference costs, thin film and post were about 95× and 30× more expensive on the M3. Those ratios compare different view histories and tiers. A single 15–25× hardware multiplier would miss differences in shader cost, tile stores and waiting for submission. The ratio column below applies each pass's actual M3 time multiplied by the measured 4090 after/before ratio at the matching Low buffer size. A dash means no meaningful comparator. It is a sensitivity calculation only. Windows cannot run ANGLE Metal. A fresh Air capture is required to measure the result on that device.

## What changed without changing the picture

- **Film and shadows.** The top and light-depth draws used the full skin program, including a conditional discard. Both have small dedicated fragment programs with the same animated vertex shader. Only the breach variant can discard. When the highest possible lid vertex is below the exchange stencil, the film program compiles without four neighbouring flux calculations. Flooded cells below that stencil skip film history. The R32F height is nearest-sampled. Changing a height stored around 300 to half precision would quantize it in roughly 25 cm steps before differencing. Film, HDR and shadow storage was already half precision. The filtered full-float long-wave state remains full precision for conservation.
- **Post and entry.** Dry post used to carry the escape-cone and scattering code behind an immersion condition. Only the wet program has it now. The eight bloom taps use precomputed offsets and the same order. A first-plunge benchmark exposed a shader link pause. On Chrome we schedule preparation of the immersion and particle composite materials during idle time after the first frame. There is no extra MPM step. Only an available WebGPU device requests particle material preparation.
- **Visibility.** Whole rows of the displaced mesh outside the frustum are skipped. A sky-only view can skip the ocean colour, shadow, refraction, planar reflection, water shading and sediment image. Marine snow continues to advect. Independent glass, mirror and slide cameras retain their full inputs. A dry viewer looking through the water sees the creature and snow via refracted rays. Removing those buffers from every dry view would visibly erase them. The underwater return and zenith captures require immersion within the 22 cm lens margin and a possible upward ray, conservatively retaining both when lens drops can deflect rays.
- **Tile memory.** The planar camera now finishes before the room target is bound. It retains the same materials, reflected frustum and oblique clip. Opaque room geometry precedes the expensive water shader. Scratch depth is invalidated while bound after its last consumer. Room and wall mirror MSAA depth resolves are disabled. Three clears fresh targets. Additive and composite draws deliberately preserve prior colour and depth. Refraction depth must survive for SSR, swimmer optics and peeker occlusion. Simulation feedback, film and collision height must remain valid even outside the view, since flow crosses the frustum and the player can turn back.
- **Direct light.** The existing nearest-fixture cluster has eight rectangles at High and Balanced, three at Low. Before two LTC evaluations, the room shader skips extinguished fixtures and rejects the back hemisphere using Three's own rectangle-plane test. A distance cutoff would remove nonzero irradiance. An extra full depth prepass would resubmit geometry and add a pass boundary. No distance LOD or lower resolution was introduced in High or Low.
- **Timing.** An empty timestamp marker after the two staging copies could leave a zero query. With timestamps enabled, the marker now repacks one already-staged workgroup after the measured interval. Missing and reversed intervals are flagged and excluded. Equal timestamps can still report zero at device precision. Reports distinguish internal and output size and restart the averaging window when changing between same-grid presets.

## Choosing a setting

Auto starts at High. It skips 24 warm-up intervals and ignores tab-sized stalls over 500 ms. If at least 24 of the next 72 active intervals exceed the 60 Hz budget plus 1 ms of jitter allowance, it switches once to Balanced. It never changes the simulation grid. Pause → Quality directly selects a preset. A link with `?quality=balanced&perf` overrides a stored preference for this load. Use `?quality=high&perf` for comparison.

Balanced renders 1440 × 810 for 1920 × 1080 output. At the Air's CSS size the corresponding values are 1167 × 812 and 1556 × 1083. The surface reflection uses half the internal width and height with a four-tap spatial and luminance bilateral reconstruction. Rougher lobes retain the same mip chain. A display-space 12-tap edge-directed spatial reconstruction, directional post AA and locally limited sharpening replace 4× MSAA. There is no temporal history. High and Balanced share the 448 target grid width, room-specific grid limits, step clock, particle budget, near geometry, light count, mirror count and puddles. **The previous Low preset is still available manually.** Balanced can be more expensive than Low on the Air because Low uses a smaller simulation and fewer lights. The Balanced speed comparison is against High. At the Air viewport the throttled 20-frame 4090 sample took 17.20 ms of summed GL time for Balanced versus 8.15 ms for updated Low. That comparison changes both the rendering and simulation workload. Use Low to retain the original M3 report's exact configuration.

Each [entry](../art/previews/mac-perf/01.webp), [lap pool](../art/previews/mac-perf/02.webp) and [changing rooms](../art/previews/mac-perf/07.webp) pair has High on the left and Balanced on the right at the same output size. Open at 100%. Look at the turnstile arms, lane rope, grout and rails. Angular edges can step, small lettering loses definition and narrow reflected highlights soften. Stationary pairs cannot measure shimmer in motion.

## Reproduction

Run from a clean checkout with the project's headless Chrome and Playwright dependencies and Pillow. Use this branch's `tools/playthrough.mjs`, `tools/perf.mjs` and `tools/mac_perf.py` on both revisions. Use the same build output tree when comparing results.

1. On reference `82f7b40`, run `python tools/mac_perf.py Before`.
2. With the updated renderer run `python tools/mac_perf.py After` and `python tools/mac_perf.py Balanced` sequentially.
3. Run `python tools/mac_perf.py` for the summary, matching-grid checks, long Low comparison and ceiling culling test. Run `python tools/perf_report.py "art/turnstiles/build/m3Before{}" "art/turnstiles/build/m3After{}"` for per-room High tables and image gates.

The 704 profile sets the reported CSS size and DPR with 4× CPU throttling via CDP. All GPU work runs on the RTX 4090 with ANGLE D3D11. The 1080p and 4K profiles run unthrottled at DPR 1. Each room starts at pitch −0.38 radians and steps twice per frame for 16 warm-up and 20 measured frames. The steady Low run uses 60 warm-up and 100 measured frames, then an eight-frame ceiling view. The separate 2 m plunge uses 38 warm-up and 36 measured frames, synchronizing the async particle ledger in the harness. CPU and GPU overlap. Pass query sums do not predict sustainable FPS. Room means weight each of the 13 rooms equally. Image checks use RGB mean absolute error at most 0.05 out of 255 and at most 0.2% of channels differing by more than eight.

## Measurements

### Room 1 with 4× CPU throttling

| Pass | M3 original | 4090 before | 4090 after | Ratio scenario |
| --- | ---: | ---: | ---: | ---: |
| Feedback | 0.366 | 0.411 | 0.077 | 0.07 |
| Pose | 0.000 | 0.007 | 0.000 | — |
| Wet footprints | 0.000 | 0.000 | 0.000 | — |
| Water setup | 0.001 | 0.000 | 0.000 | — |
| Thin film | 3.801 | 1.160 | 1.035 | 3.39 |
| Swell | 1.375 | 0.476 | 0.419 | 1.21 |
| Water + foam | 4.661 | 0.144 | 0.382 | 12.33 |
| Capillaries | 0.523 | 0.037 | 0.069 | 0.97 |
| MPM transfer | 0.049 | 0.000 | 0.000 | — |
| Light atlas | 2.454 | 0.164 | 0.210 | 3.14 |
| Condensation | 0.000 | 0.000 | 0.000 | — |
| Ocean | 0.958 | 0.149 | 0.148 | 0.95 |
| Shadow | 1.081 | 0.285 | 0.223 | 0.85 |
| Mirror | 0.000 | 0.001 | 0.000 | — |
| Sediment | 1.269 | 0.140 | 0.055 | 0.50 |
| Underwater | 1.251 | 0.000 | 0.000 | — |
| Puddles | 0.000 | 0.000 | 0.000 | — |
| Refraction | 6.716 | 3.639 | 2.353 | 4.34 |
| Peeker depth | 0.000 | 0.000 | 0.000 | — |
| Room + surface | 12.532 | 3.016 | 1.729 | 7.18 |
| Breach | 0.000 | 0.000 | 0.000 | — |
| Particle fluid | 0.000 | 0.000 | 0.000 | — |
| Spray | 1.182 | 0.000 | 0.000 | — |
| Gaze | 0.000 | 0.019 | 0.024 | — |
| Bubbles | 0.517 | 0.000 | 0.000 | — |
| Post | 8.331 | 0.182 | 0.014 | 0.62 |
| Planar | 5.085 | 2.640 | 1.412 | 2.72 |
| Sum | 52.152 | 12.472 | 8.151 | — |

### Room 1 steady sample with 4× CPU throttling

| Pass | 4090 before | 4090 after |
| --- | ---: | ---: |
| Thin film | 1.007 | 1.136 |
| Swell | 0.345 | 0.299 |
| Water + foam | 0.262 | 0.418 |
| Light atlas | 0.140 | 0.164 |
| Shadow | 0.223 | 0.088 |
| Ocean | 0.202 | 0.243 |
| Sediment | 0.103 | 0.098 |
| Planar | 2.338 | 1.114 |
| Refraction | 3.334 | 2.784 |
| Room + surface | 3.666 | 1.909 |
| Post | 0.179 | 0.045 |
| Sum | 12.274 | 8.738 |

| Ceiling only | 4090 before | 4090 after |
| --- | ---: | ---: |
| calls | 96 | 48 |
| triangles | 827834 | 273458 |

Fixed RGB MAE 0.00137 out of 255.

Ceiling RGB MAE 0.00000 out of 255.

### Stationary views, mean GL milliseconds across all 13 rooms

| Pass | 1080p before | High | Balanced | 4K before | High |
| --- | ---: | ---: | ---: | ---: | ---: |
| Feedback | 0.105 | 0.147 | 0.211 | 0.015 | 0.015 |
| Pose | 0.000 | 0.000 | 0.003 | 0.000 | 0.000 |
| Thin film | 0.060 | 0.052 | 0.060 | 0.057 | 0.048 |
| Swell | 0.163 | 0.179 | 0.300 | 0.075 | 0.071 |
| Water + foam | 0.171 | 0.157 | 0.360 | 0.135 | 0.135 |
| Capillaries | 0.043 | 0.041 | 0.059 | 0.039 | 0.040 |
| Light atlas | 0.498 | 0.505 | 0.534 | 0.509 | 0.513 |
| Ocean | 0.086 | 0.089 | 0.076 | 0.185 | 0.194 |
| Shadow | 0.052 | 0.031 | 0.036 | 0.050 | 0.029 |
| Mirror | 0.262 | 0.411 | 0.365 | 0.590 | 0.793 |
| Sediment | 0.015 | 0.018 | 0.016 | 0.023 | 0.027 |
| Puddles | 0.243 | 0.245 | 0.238 | 0.451 | 0.436 |
| Refraction | 1.029 | 0.998 | 0.685 | 3.572 | 3.436 |
| Room + surface | 2.202 | 1.385 | 0.739 | 6.511 | 4.499 |
| Spray | 0.000 | 0.000 | 0.000 | 0.000 | 0.004 |
| Gaze | 0.088 | 0.013 | 0.012 | 0.009 | 0.009 |
| Post | 0.292 | 0.030 | 0.019 | 0.657 | 0.118 |
| Planar | 0.496 | 0.410 | 0.283 | 1.114 | 1.071 |
| Window | 0.004 | 0.004 | 0.003 | 0.010 | 0.011 |
| Upscale | 0.000 | 0.000 | 0.028 | 0.000 | 0.000 |
| Sum | 5.809 | 4.717 | 4.027 | 14.001 | 11.450 |

### First plunge, 36 measured frames

| Pass | 1080p before | High | Balanced | 4K before | High |
| --- | ---: | ---: | ---: | ---: | ---: |
| Underwater | 0.532 | 0.582 | 0.577 | 0.525 | 0.504 |
| Planar | 0.175 | 0.146 | 0.086 | 0.492 | 0.564 |
| Particle fluid | 9.008 | 0.777 | 0.650 | 8.932 | 0.672 |
| Post | 0.610 | 0.411 | 0.249 | 2.465 | 1.709 |
| Upscale | 0.000 | 0.000 | 0.026 | 0.000 | 0.000 |
| MPM copy | 0.005 | 0.005 | 0.005 | 0.007 | 0.004 |
| GL sum | 14.230 | 5.608 | 5.077 | 18.625 | 9.230 |

### 1080p preset comparison

| Room | High GL ms | Balanced GL ms | Grid both | RGB MAE / 255 |
| --- | ---: | ---: | ---: | ---: |
| 1 | 3.711 | 3.204 | 448×732 | 1.888 |
| 2 | 5.945 | 5.951 | 448×1664 | 2.487 |
| 3 | 4.641 | 4.371 | 448×1299 | 2.249 |
| 4 | 5.499 | 5.620 | 448×1095 | 2.769 |
| 5 | 5.588 | 3.866 | 448×1013 | 2.109 |
| 6 | 6.864 | 5.329 | 448×987 | 1.829 |
| 7 | 6.899 | 5.605 | 448×1039 | 2.017 |
| 8 | 4.805 | 4.684 | 448×478 | 1.812 |
| 9 | 4.319 | 3.356 | 448×1096 | 1.697 |
| 10 | 4.214 | 3.150 | 448×1031 | 1.564 |
| 11 | 4.745 | 4.083 | 257×1633 | 1.587 |
| 12 | 3.074 | 2.313 | 448×1076 | 1.285 |
| 13 | 1.013 | 0.820 | 448×884 | 1.393 |
