# Frame timing and memory

Open `?perf` or append `&perf` to a room link. Play with the overlay for a few seconds, press Escape, then use **Copy report**. Include the Mac model and whether the laptop is running on battery. The report stays local until you share it. Missing timers show a dash. A measured zero can mean the interval was shorter than the device's timer precision.

## How to read the measurements

The [M3 follow-up](mac-perf.md) covers the MacBook Air device report, current quality settings, and second round of pixel checks. The historical tables below use headless Chrome on an RTX 4090 running ANGLE D3D11. At High the drawing buffer uses the CSS viewport, rounded to whole pixels. A 1512 × 982 CSS viewport at DPR 2 renders 1,484,784 pixels, even on a 3024 × 1964 panel with 5,939,136 physical pixels. These measurements predate the new Balanced mode. At the time, Balanced and Low used 0.82 and 0.65 linear scales. The manual half-resolution switch still overrides them.

Each pair is **before → after**. Both runs use High, including 4× MSAA, at DPR 1. Each room starts at the entry, facing down 0.38 rad. Run two physics ticks per frame, warm up for 16 frames, then average 20. The separate Entry row samples 36 frames after 38 warm-up frames during a 2 m plunge in 1-1. That harness waits for the particle ledger to finish on each active tick. Ordinary gameplay never waits for the particle promise. These short samples are meant to locate work, not predict sustained frame rates. First-use compilation, GPU queue depth, JIT and asynchronous transfers can move costs between passes.

- CPU is elapsed JavaScript time including driver calls. Physics includes foot contacts. Feedback includes the gather pass, and after the change it also includes consumption of prior completed copies. MPM transfer covers the GL boundary and CPU staging. New submit and return rows split out asynchronous WebGPU work. Pending GPU time is not CPU time.
- GL is the sum of non-overlapping `EXT_disjoint_timer_query_webgl2` intervals. Queries are read only after availability and disjoint frames are discarded. Driver waits can appear inside GPU intervals. WebGPU uses `timestamp-query` at compute pass boundaries. Copy measures the end of packing through the next pass boundary. The GL total excludes WebGPU. These queues can overlap, so do not add CPU, GL and WebGPU.
- Foam transport, wetting and drying run inside the shallow-water shader. Footprint bin updates and condensation transport are CPU work. Water optics, foam shading, wet material shading and droplet refraction belong to their parent scene draws. The room and surface row includes the opaque and water draws, including resumed draws after nested planar reflections. Mirror includes the reflected animal, room and mirror setup. Window covers the separate Drain Shaft eye. Underwater covers the extra return and sky views. Post includes the submerged lens. A pass that had no work may show a small time for state changes or timing overhead.
- Calls and triangles count all scene submissions across views. GL MiB estimates live immutable texture storage including mip levels, render targets and renderbuffers at the end of each sample in route order. It excludes CPU-side pixels, WebGPU and driver-private allocations. It is not an OS memory measurement.
- Compare lossless canvas RGB before the DOM overlay at frame 36. The regression gate allows mean absolute error up to 0.05 of one 8-bit code value and at most 0.2% of channels differing by more than eight levels, to accommodate moving water, subpixel glints and asynchronous feedback. The separate particle plunge is timing-only. The tests do not claim pixel identity during different interactive runs.

## Reproduce

Use the instrumented parent `7ec221f` for the reference. Run the two profiles sequentially on each revision. Set `BENCH=1`, `QUALITY=high` and `SHOTS` to a fresh output directory ending in 1080. Run `node tools/playthrough.mjs 1 2 3 4 5 6 7 8 9 10 11 12 13`. Then set `UHD=1` and change the output suffix to 2160. Playwright needs headless Chrome with GPU support. Generate the tables and check the screenshots with `python tools/perf_report.py "reference{}" "measured{}"` using Pillow. Keep the braces in the paths.

## Results on this host

Means give each room equal weight. GL excludes WebGPU compute. CPU and GL overlap.

| Measurement | 1920 × 1080 | 3840 × 2160 |
| --- | ---: | ---: |
| CPU ms | 9.09 → 5.92 | 17.51 → 12.84 |
| GL ms | 8.43 → 5.60 | 17.36 → 13.88 |
| Gaze + feedback CPU ms | 3.85 → 1.04 | 12.32 → 6.34 |
| Estimated GL MiB at Dry Room | 3,492 → 772 | 4,517 → 1,797 |
| Worst room mean RGB difference, 0–255 | 0.0260 | 0.0402 |
| Plunge harness frame interval, ms | 15.54 → 20.30 | 20.17 → 22.32 |

The main win is less serialization. Some wait moved from gaze into consumption of completed water and gaze buffers under Feedback. GL drivers can still block for command processing even with a signalled fence. In particular, CPU time in Kiddie Fountains increased from 8.56 to 10.01 ms at 1080p. GL intervals include queue bubbles. A smaller interval on an unchanged shader does not imply a faster shader.

All 26 matched room views passed the difference check. Every 1080p room sample had both CPU and GL totals below 16.67 ms. Changing Rooms at 4K still cost 19.79 ms on GL with 1,045 draws and about 9.2 million submitted triangles per frame. Lap Pool took 17.60 ms. Those cases still miss the 60 Hz budget here.

The plunge intentionally includes first use of particle rendering. The particle composite interval alone averaged about 9 ms. The forced wait regressed even though GL time fell. The harness serializes both the fenced GL boundary copy and the subsequent WebGPU map, including browser polling delays. Gameplay overlaps them. That observation still warrants profiling sustained swimming on Metal. No Mac performance claim follows from this run.

## What changed and what still costs time

| Work | Finding and action |
| --- | --- |
| Rigs, gaze and peeker visibility | Four blocking read sites included the MPM bridge. Three streams now copy to bounded pixel-pack buffers. Poll fences with zero timeout and consume completed results before ticking. The previous sample stays valid during GPU backlog. An unanswered peeker depth request cannot count as a sighting. The half-float gather uses the implementation's read type or full float where necessary. |
| Buffer lifetime | On this Chrome build, writing a reused READ store produced a shadow-copy warning on 29 of 30 iterations of an isolated read test. Orphaning the store on the same buffer object produced zero. The benchmark rejects this warning. No production `gl.finish`, synchronous client-array `readPixels` or unfenced `getBufferSubData` remains. |
| MPM | Three's async fenced boundary read overlaps the CPU obstacle raster. The dispatch mask and moving obstacles are frozen before the copy completes. WebGPU alone integrates the particle phase. No CPU particle solver runs beside it. No submission occurs with zero zones. A newly seeded patch can start empty. Live parcels outside the view must drain to repay the water ledger, so only their image is culled. The single-channel thickness target retains the same half-float precision. |
| Off-screen work | Mirror groups already had backface checks and scissored views. The wired glass used a loose sphere. Project its corners, cull misses and backfaces, and scissor to the reflected rectangle with a two-pixel guard, keeping the entire target on a near-plane crossing. The Drain Shaft camera also feeds reflections. A main-camera test alone cannot safely skip it. |
| Shadows and light | Invalidate the hull mask only on footprint, room or grid changes. Store just its red channel. Reject zero-output light instances before rasterization. The creature shadow, water focusing and visible emissive volumes move independently of the camera. The existing nearest-light cluster and instanced footprint tiles stay live. |
| Solvers | Keep both fixed shallow-water ticks and all three particle substeps per fluid tick. Changing CFL cadence also changes coupling and forcing. Full-float inputs sampled only by texel index now use nearest filtering. The swell top capture stores just the consumed channel. Continuous state and discharge sampling still needs interpolation. |
| Materials and memory | The streaming cache held independent GPU images even for identical WebP bytes. Share Three sources by a SHA-256 digest of each embedded image in secure contexts. Distinct content with the same material name stays distinct. Release the previous baked lightmap on room change. Returning to a room reuploads its retained pixels. Baked charts keep linear filtering to avoid cross-chart bleed. A lossy texture transcode would need separate approval. |
| Remaining work | The room geometry is already batched by finish and the lane lines are instanced. Multiple views still draw millions of triangles. The main HDR, refraction and wet reflection targets carry different layers, depths or sample positions. The mipmapped ocean still has sharp near detail. No lower-resolution substitutions were made. The largest matrix and vector arrays in scene materials drive independently moving rigs. Moving them into textures would require new fetches and Metal measurements. |

### Interpreting latency

Readback latency is a real change. Gaze and rig feedback can arrive one or more frames later. A saturated three-slot stream keeps its latest valid sample until space opens. The GPU continues to advance the fluid. A fast sink or paddle can give different splash positions between runs. The wall-clock wait imposed by the plunge benchmark includes scheduling of both graphics APIs. WebGPU timestamps do not measure the time a promise waits for JavaScript, and WebGL timers cannot measure WebGPU. The playthrough now yields browser tasks so fences can retire and reports submission throughput, not a display refresh guarantee.

## 1080p

| Room | CPU ms | GL ms | Calls | M triangles | GL MiB | Grid | RGB MAE | >8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1-1 | 7.05 → 3.96 | 6.50 → 4.46 | 396 → 395 | 3.99 → 3.99 | 214 → 214 | 448×732 | 0.00251 | 0.0021% |
| 1-2 | 11.34 → 7.58 | 10.66 → 7.24 | 850 → 850 | 7.57 → 7.57 | 517 → 499 | 448×1664 | 0.00167 | 0.0010% |
| 1-3 | 8.56 → 10.01 | 7.43 → 5.75 | 492 → 492 | 4.18 → 4.18 | 794 → 501 | 448×1299 | 0.02599 | 0.0622% |
| 1-4 | 10.40 → 5.84 | 9.92 → 6.17 | 430 → 429 | 3.78 → 3.78 | 1075 → 507 | 448×1095 | 0.01269 | 0.0146% |
| 2-1 | 9.29 → 4.88 | 8.20 → 4.99 | 398 → 397 | 4.30 → 4.30 | 1291 → 513 | 448×1013 | 0.00241 | 0.0003% |
| 2-2 | 14.98 → 9.96 | 13.44 → 8.50 | 812 → 812 | 6.59 → 6.59 | 1505 → 516 | 448×987 | 0.00060 | 0.0001% |
| 2-3 | 12.03 → 8.47 | 11.22 → 8.72 | 1046 → 1045 | 9.23 → 9.23 | 1928 → 728 | 448×1039 | 0.00324 | 0.0005% |
| 2-4 | 8.71 → 5.95 | 8.71 → 5.92 | 549 → 548 | 7.29 → 7.29 | 2216 → 741 | 448×478 | 0.00005 | 0.0000% |
| 3-1 | 10.46 → 5.04 | 9.27 → 4.76 | 360 → 359 | 3.97 → 3.97 | 2436 → 750 | 448×1096 | 0.00407 | 0.0036% |
| 3-2 | 7.79 → 4.34 | 7.12 → 4.66 | 327 → 326 | 4.58 → 4.58 | 2716 → 756 | 448×1031 | 0.01316 | 0.0155% |
| 3-3 | 8.67 → 5.66 | 8.52 → 6.01 | 639 → 638 | 5.51 → 5.51 | 2995 → 760 | 257×1633 | 0.00197 | 0.0000% |
| 3-4 | 6.51 → 4.23 | 6.18 → 4.33 | 323 → 322 | 3.53 → 3.53 | 3277 → 767 | 448×1076 | 0.00001 | 0.0000% |
| Dry | 2.36 → 1.05 | 2.39 → 1.25 | 53 → 52 | 1.18 → 1.18 | 3492 → 772 | 448×884 | 0.00000 | 0.0000% |
| Entry | 14.52 → 14.18 | 15.50 → 14.36 | 259 → 258 | 3.63 → 3.63 | 228 → 228 | 448×732 | — | — |

### CPU ms at 1080p, 1-1 through 2-3

| Pass | 1-1 | 1-2 | 1-3 | 1-4 | 2-1 | 2-2 | 2-3 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Physics | 0.045 → 0.030 | 0.560 → 0.510 | 0.085 → 0.065 | 0.040 → 0.025 | 0.035 → 0.020 | 0.070 → 0.050 | 0.045 → 0.045 |
| Pose | 0.070 → 0.085 | 0.410 → 0.420 | 0.075 → 0.075 | 0.060 → 0.070 | 0.105 → 0.090 | 0.065 → 0.060 | 0.065 → 0.050 |
| Wet footprints | 0.000 → 0.000 | 0.000 → 0.010 | 0.005 → 0.000 | 0.010 → 0.005 | 0.000 → 0.005 | 0.000 → 0.005 | 0.005 → 0.000 |
| Water setup | 0.005 → 0.000 | 0.000 → 0.005 | 0.000 → 0.005 | 0.000 → 0.005 | 0.000 → 0.000 | 0.005 → 0.000 | 0.005 → 0.000 |
| Thin film | 0.075 → 0.055 | 0.090 → 0.060 | 0.060 → 0.085 | 0.075 → 0.055 | 0.095 → 0.050 | 0.100 → 0.065 | 0.070 → 0.065 |
| Swell | 0.055 → 0.050 | 0.065 → 0.070 | 0.030 → 0.050 | 0.075 → 0.055 | 0.080 → 0.045 | 0.065 → 0.050 | 0.090 → 0.065 |
| Water + foam | 0.885 → 0.915 | 0.790 → 0.785 | 1.650 → 1.625 | 1.065 → 0.925 | 1.680 → 1.440 | 4.440 → 3.850 | 1.440 → 1.395 |
| Capillaries | 0.000 → 0.010 | 0.025 → 0.010 | 0.015 → 0.020 | 0.035 → 0.000 | 0.010 → 0.005 | 0.010 → 0.025 | 0.010 → 0.010 |
| Feedback | 0.615 → 0.575 | 1.110 → 0.925 | 0.850 → 5.300 | 0.740 → 0.610 | 0.785 → 0.925 | 0.905 → 0.635 | 0.680 → 0.615 |
| MPM transfer | 0.015 → 0.020 | 0.025 → 0.040 | 0.015 → 0.030 | 0.050 → 0.020 | 0.035 → 0.035 | 0.050 → 0.035 | 0.035 → 0.035 |
| Light atlas | 0.055 → 0.030 | 0.065 → 0.015 | 0.080 → 0.045 | 0.050 → 0.025 | 0.080 → 0.025 | 0.090 → 0.035 | 0.040 → 0.025 |
| Condensation | 0.000 → 0.000 | 0.690 → 0.690 | 0.000 → 0.005 | 1.840 → 1.735 | 0.010 → 0.010 | 0.170 → 0.155 | 0.000 → 0.000 |
| Ocean | 0.030 → 0.020 | 0.040 → 0.040 | 0.015 → 0.010 | 0.020 → 0.020 | 0.020 → 0.025 | 0.045 → 0.035 | 0.040 → 0.040 |
| Shadow | 0.030 → 0.025 | 0.055 → 0.035 | 0.030 → 0.045 | 0.040 → 0.055 | 0.040 → 0.030 | 0.075 → 0.020 | 0.035 → 0.025 |
| Mirror | 0.000 → 0.000 | 0.665 → 0.585 | 0.000 → 0.000 | 0.000 → 0.005 | 0.000 → 0.000 | 0.905 → 0.690 | 1.190 → 1.050 |
| Planar | 0.660 → 0.665 | 1.325 → 1.280 | 0.805 → 0.755 | 0.635 → 0.645 | 0.755 → 0.675 | 1.995 → 1.675 | 2.160 → 2.175 |
| Sediment | 0.020 → 0.025 | 0.020 → 0.010 | 0.025 → 0.010 | 0.010 → 0.010 | 0.050 → 0.010 | 0.015 → 0.005 | 0.005 → 0.015 |
| Puddles | 0.410 → 0.430 | 0.435 → 0.415 | 0.500 → 0.540 | 0.585 → 0.550 | 0.560 → 0.405 | 0.525 → 0.450 | 0.425 → 0.395 |
| Refraction | 0.330 → 0.350 | 0.375 → 0.355 | 0.425 → 0.425 | 0.320 → 0.325 | 0.420 → 0.340 | 0.470 → 0.450 | 0.385 → 0.395 |
| Peeker depth | 0.015 → 0.020 | 0.010 → 0.035 | 0.010 → 0.020 | 0.005 → 0.020 | 0.005 → 0.010 | 0.030 → 0.015 | 0.005 → 0.000 |
| Room + surface | 0.640 → 0.620 | 1.290 → 1.250 | 0.755 → 0.885 | 0.625 → 0.625 | 0.780 → 0.665 | 1.745 → 1.620 | 2.190 → 2.030 |
| Breach | 0.005 → 0.000 | 0.005 → 0.000 | 0.000 → 0.005 | 0.000 → 0.000 | 0.000 → 0.005 | 0.010 → 0.005 | 0.000 → 0.005 |
| Particle fluid | 0.005 → 0.010 | 0.000 → 0.005 | 0.000 → 0.000 | 0.000 → 0.000 | 0.010 → 0.005 | 0.005 → 0.000 | 0.000 → 0.005 |
| Spray | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.015 | 0.000 → 0.000 | 0.000 → 0.000 |
| Gaze | 3.055 → 0.015 | 3.245 → 0.025 | 3.105 → 0.015 | 4.085 → 0.040 | 3.700 → 0.010 | 3.150 → 0.015 | 3.075 → 0.020 |
| Bubbles | 0.010 → 0.000 | 0.005 → 0.005 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.005 → 0.000 | 0.010 → 0.000 |
| Post | 0.025 → 0.015 | 0.045 → 0.000 | 0.025 → 0.000 | 0.035 → 0.015 | 0.035 → 0.035 | 0.035 → 0.010 | 0.030 → 0.010 |

### CPU ms at 1080p, 2-4 through Entry

| Pass | 2-4 | 3-1 | 3-2 | 3-3 | 3-4 | Dry | Entry |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Physics | 0.055 → 0.035 | 0.040 → 0.055 | 0.060 → 0.015 | 0.020 → 0.025 | 0.050 → 0.025 | 0.030 → 0.020 | 0.064 → 0.075 |
| Pose | 0.070 → 0.045 | 0.075 → 0.060 | 0.060 → 0.045 | 0.035 → 0.025 | 0.035 → 0.040 | 0.020 → 0.035 | 0.072 → 0.067 |
| Wet footprints | 0.005 → 0.005 | 0.000 → 0.005 | 0.005 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.006 → 0.000 |
| Water setup | 0.000 → 0.005 | 0.000 → 0.000 | 0.000 → 0.000 | 0.005 → 0.000 | 0.000 → 0.005 | 0.010 → 0.000 | 0.000 → 0.000 |
| Thin film | 0.075 → 0.050 | 0.075 → 0.060 | 0.070 → 0.070 | 0.095 → 0.075 | 0.055 → 0.075 | 0.000 → 0.000 | 0.072 → 0.097 |
| Swell | 0.065 → 0.065 | 0.065 → 0.050 | 0.050 → 0.045 | 0.040 → 0.045 | 0.105 → 0.040 | 0.000 → 0.000 | 0.075 → 0.050 |
| Water + foam | 0.175 → 0.120 | 2.020 → 1.975 | 1.655 → 1.625 | 0.260 → 0.230 | 1.390 → 1.415 | 0.185 → 0.190 | 1.069 → 1.067 |
| Capillaries | 0.010 → 0.015 | 0.000 → 0.005 | 0.005 → 0.010 | 0.005 → 0.005 | 0.010 → 0.000 | 0.000 → 0.000 | 0.014 → 0.006 |
| Feedback | 0.940 → 0.565 | 1.240 → 0.700 | 0.740 → 0.610 | 0.960 → 0.800 | 0.730 → 0.590 | 1.775 → 0.480 | 1.053 → 0.242 |
| MPM transfer | 0.020 → 0.025 | 0.015 → 0.030 | 0.025 → 0.020 | 0.045 → 0.055 | 0.040 → 0.030 | 0.010 → 0.005 | 0.953 → 1.175 |
| MPM submit | — | — | — | — | — | — | 0.000 → 0.075 |
| MPM return | — | — | — | — | — | — | 0.000 → 0.192 |
| Light atlas | 0.080 → 0.025 | 0.075 → 0.020 | 0.080 → 0.035 | 0.045 → 0.040 | 0.030 → 0.010 | 0.045 → 0.020 | 0.067 → 0.056 |
| Condensation | 1.215 → 1.205 | 0.000 → 0.015 | 0.000 → 0.000 | 0.730 → 0.725 | 0.005 → 0.010 | 0.000 → 0.005 | 0.006 → 0.000 |
| Ocean | 0.020 → 0.030 | 0.020 → 0.015 | 0.010 → 0.015 | 0.030 → 0.030 | 0.015 → 0.005 | 0.050 → 0.055 | 0.022 → 0.025 |
| Shadow | 0.050 → 0.050 | 0.025 → 0.030 | 0.040 → 0.020 | 0.045 → 0.045 | 0.030 → 0.045 | 0.005 → 0.000 | 0.028 → 0.039 |
| Mirror | 1.150 → 0.990 | 0.005 → 0.000 | 0.005 → 0.000 | 0.465 → 0.430 | 0.010 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Planar | 1.240 → 1.215 | 0.665 → 0.630 | 0.575 → 0.540 | 1.195 → 1.220 | 0.695 → 0.695 | — | 0.281 → 0.281 |
| Window | 0.015 → 0.005 | — | — | — | — | — | — |
| Sediment | 0.000 → 0.005 | 0.015 → 0.010 | 0.025 → 0.010 | 0.015 → 0.005 | 0.020 → 0.010 | 0.000 → 0.000 | 0.017 → 0.011 |
| Underwater | — | — | — | — | — | — | 0.269 → 0.294 |
| Puddles | 0.000 → 0.000 | 0.440 → 0.390 | 0.355 → 0.370 | 0.335 → 0.345 | 0.005 → 0.000 | 0.000 → 0.000 | 0.178 → 0.147 |
| Refraction | 0.240 → 0.225 | 0.355 → 0.325 | 0.280 → 0.295 | 0.315 → 0.315 | 0.430 → 0.450 | 0.005 → 0.000 | 0.308 → 0.319 |
| Peeker depth | 0.005 → 0.005 | 0.015 → 0.005 | 0.010 → 0.010 | 0.010 → 0.015 | 0.015 → 0.010 | 0.005 → 0.000 | 0.006 → 0.006 |
| Room + surface | 1.190 → 1.215 | 0.600 → 0.630 | 0.575 → 0.575 | 1.175 → 1.190 | 0.800 → 0.745 | 0.205 → 0.220 | 0.422 → 0.369 |
| Breach | 0.000 → 0.010 | 0.005 → 0.000 | 0.005 → 0.000 | 0.005 → 0.005 | 0.000 → 0.000 | 0.000 → 0.000 | 0.008 → 0.003 |
| Particle fluid | 0.000 → 0.000 | 0.000 → 0.005 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 9.150 → 9.275 |
| Spray | 0.000 → 0.000 | 0.005 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.006 → 0.003 |
| Gaze | 2.000 → 0.020 | 4.645 → 0.020 | 3.125 → 0.015 | 2.800 → 0.025 | 2.020 → 0.015 | 0.000 → 0.000 | 0.072 → 0.000 |
| Bubbles | 0.010 → 0.000 | 0.000 → 0.000 | 0.015 → 0.000 | 0.010 → 0.000 | 0.010 → 0.005 | 0.000 → 0.005 | 0.283 → 0.292 |
| Post | 0.075 → 0.015 | 0.055 → 0.005 | 0.025 → 0.020 | 0.030 → 0.010 | 0.010 → 0.015 | 0.015 → 0.020 | 0.017 → 0.017 |

### GPU ms at 1080p, 1-1 through 2-3

| Pass | 1-1 | 1-2 | 1-3 | 1-4 | 2-1 | 2-2 | 2-3 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pose | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Wet footprints | 0.000 → 0.000 | 0.000 → 0.000 | 0.076 → 0.000 | 0.016 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Water setup | 0.000 → 0.000 | 0.000 → 0.000 | 0.015 → 0.000 | 0.017 → 0.000 | 0.020 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Thin film | 0.156 → 0.039 | 0.799 → 0.047 | 0.189 → 0.041 | 0.236 → 0.040 | 0.400 → 0.039 | 1.989 → 0.041 | 0.266 → 0.054 |
| Swell | 0.121 → 0.078 | 0.198 → 0.118 | 0.245 → 0.079 | 0.302 → 0.090 | 0.185 → 0.079 | 0.944 → 0.265 | 0.275 → 0.084 |
| Water + foam | 0.114 → 0.097 | 0.212 → 0.209 | 0.172 → 0.171 | 0.157 → 0.150 | 0.184 → 0.127 | 0.178 → 0.224 | 0.136 → 0.136 |
| Capillaries | 0.033 → 0.034 | 0.057 → 0.056 | 0.052 → 0.049 | 0.043 → 0.042 | 0.041 → 0.034 | 0.037 → 0.036 | 0.033 → 0.031 |
| Feedback | 0.549 → 0.017 | 1.088 → 0.128 | 0.437 → 0.016 | 2.304 → 0.048 | 0.507 → 0.017 | 0.694 → 0.186 | 0.512 → 0.183 |
| MPM transfer | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Light atlas | 0.362 → 0.291 | 1.638 → 1.094 | 1.018 → 0.809 | 1.845 → 1.615 | 0.461 → 0.241 | 0.537 → 0.334 | 0.312 → 0.223 |
| Condensation | 0.000 → 0.000 | 0.005 → 0.000 | 0.006 → 0.000 | 0.000 → 0.000 | 0.006 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Ocean | 0.091 → 0.077 | 0.079 → 0.084 | 0.121 → 0.081 | 0.090 → 0.080 | 0.155 → 0.075 | 0.131 → 0.156 | 0.087 → 0.081 |
| Shadow | 0.051 → 0.052 | 0.141 → 0.051 | 0.128 → 0.051 | 0.061 → 0.051 | 0.080 → 0.052 | 0.154 → 0.103 | 0.089 → 0.050 |
| Mirror | 0.001 → 0.001 | 0.482 → 0.454 | 0.001 → 0.001 | 0.000 → 0.001 | 0.001 → 0.001 | 1.159 → 0.548 | 1.619 → 0.924 |
| Planar | 0.300 → 0.299 | 0.667 → 0.596 | 0.344 → 0.338 | 0.343 → 0.330 | 0.424 → 0.380 | 1.350 → 1.210 | 1.290 → 1.183 |
| Sediment | 0.058 → 0.018 | 0.016 → 0.017 | 0.043 → 0.019 | 0.021 → 0.022 | 0.080 → 0.017 | 0.025 → 0.014 | 0.015 → 0.016 |
| Puddles | 0.391 → 0.225 | 0.426 → 0.284 | 0.243 → 0.251 | 0.311 → 0.311 | 0.571 → 0.305 | 0.615 → 0.614 | 0.337 → 0.315 |
| Refraction | 1.348 → 1.157 | 1.334 → 1.227 | 1.232 → 1.161 | 1.112 → 1.071 | 1.533 → 1.240 | 1.416 → 1.380 | 1.234 → 1.236 |
| Peeker depth | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Room + surface | 2.164 → 2.038 | 2.561 → 2.389 | 2.293 → 2.220 | 2.220 → 2.116 | 2.631 → 2.317 | 3.214 → 2.916 | 4.189 → 3.764 |
| Breach | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Particle fluid | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Spray | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Gaze | 0.255 → 0.012 | 0.379 → 0.014 | 0.287 → 0.010 | 0.307 → 0.014 | 0.321 → 0.010 | 0.423 → 0.014 | 0.306 → 0.015 |
| Bubbles | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Post | 0.505 → 0.029 | 0.578 → 0.476 | 0.528 → 0.456 | 0.538 → 0.184 | 0.603 → 0.055 | 0.575 → 0.460 | 0.519 → 0.420 |

### GPU ms at 1080p, 2-4 through Entry

| Pass | 2-4 | 3-1 | 3-2 | 3-3 | 3-4 | Dry | Entry |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pose | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Wet footprints | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Water setup | 0.015 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Thin film | 0.109 → 0.037 | 0.573 → 0.040 | 0.572 → 0.040 | 0.216 → 0.039 | 0.535 → 0.042 | 0.000 → 0.000 | 0.111 → 0.192 |
| Swell | 0.145 → 0.376 | 0.333 → 0.083 | 0.245 → 0.083 | 0.141 → 0.118 | 0.424 → 0.216 | 0.000 → 0.000 | 0.124 → 0.308 |
| Water + foam | 0.086 → 0.185 | 0.296 → 0.137 | 0.147 → 0.134 | 0.123 → 0.131 | 0.136 → 0.211 | 0.107 → 0.107 | 0.222 → 0.228 |
| Capillaries | 0.045 → 0.062 | 0.154 → 0.039 | 0.054 → 0.052 | 0.026 → 0.026 | 0.054 → 0.058 | 0.000 → 0.000 | 0.034 → 0.035 |
| Feedback | 1.668 → 0.244 | 0.466 → 0.021 | 0.462 → 0.024 | 0.737 → 0.116 | 0.513 → 0.264 | 0.366 → 0.021 | 0.642 → 0.281 |
| MPM transfer | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.047 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 1.658 → 0.648 |
| MPM seed | — | — | — | — | — | — | 0.002 → 0.002 |
| MPM scatter | — | — | — | — | — | — | 0.007 → 0.013 |
| MPM grid | — | — | — | — | — | — | 0.018 → 0.009 |
| MPM gather | — | — | — | — | — | — | 0.009 → 0.013 |
| MPM pack | — | — | — | — | — | — | 0.000 → 0.000 |
| MPM copy | — | — | — | — | — | — | 0.000 → 0.005 |
| Light atlas | 0.641 → 0.351 | 0.598 → 0.387 | 0.577 → 0.313 | 1.146 → 0.553 | 0.201 → 0.181 | 0.369 → 0.031 | 0.433 → 0.349 |
| Condensation | 0.009 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Ocean | 0.091 → 0.061 | 0.194 → 0.075 | 0.088 → 0.084 | 0.085 → 0.094 | 0.237 → 0.081 | 0.255 → 0.121 | 0.101 → 0.089 |
| Shadow | 0.249 → 0.078 | 0.234 → 0.052 | 0.139 → 0.052 | 0.125 → 0.076 | 0.050 → 0.050 | 0.000 → 0.001 | 0.141 → 0.050 |
| Mirror | 1.546 → 1.250 | 0.001 → 0.001 | 0.001 → 0.001 | 0.295 → 0.256 | 0.000 → 0.001 | 0.000 → 0.002 | 0.001 → 0.001 |
| Planar | 0.683 → 0.541 | 0.467 → 0.361 | 0.310 → 0.312 | 0.739 → 0.545 | 0.301 → 0.226 | — | 0.185 → 0.177 |
| Window | 0.050 → 0.051 | — | — | — | — | — | — |
| Sediment | 0.009 → 0.009 | 0.076 → 0.018 | 0.053 → 0.018 | 0.011 → 0.011 | 0.022 → 0.020 | 0.000 → 0.001 | 0.050 → 0.022 |
| Underwater | — | — | — | — | — | — | 0.505 → 0.531 |
| Puddles | 0.001 → 0.001 | 0.505 → 0.222 | 0.335 → 0.260 | 0.281 → 0.226 | 0.000 → 0.000 | 0.000 → 0.001 | 0.102 → 0.113 |
| Refraction | 0.683 → 0.621 | 1.518 → 1.145 | 1.106 → 1.026 | 1.125 → 1.072 | 1.136 → 0.841 | 0.000 → 0.001 | 0.379 → 0.429 |
| Peeker depth | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.001 | 0.000 → 0.000 |
| Room + surface | 1.727 → 1.622 | 2.896 → 2.132 | 2.130 → 2.090 | 2.535 → 2.307 | 1.729 → 1.708 | 0.830 → 0.806 | 0.902 → 1.265 |
| Breach | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Particle fluid | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 9.263 → 9.005 |
| Spray | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Gaze | 0.363 → 0.014 | 0.287 → 0.013 | 0.276 → 0.014 | 0.271 → 0.014 | 0.209 → 0.014 | 0.000 → 0.000 | 0.008 → 0.000 |
| Bubbles | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.005 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.019 → 0.018 |
| Post | 0.590 → 0.422 | 0.670 → 0.034 | 0.629 → 0.161 | 0.609 → 0.427 | 0.631 → 0.415 | 0.460 → 0.157 | 0.625 → 0.614 |

## 2160p

| Room | CPU ms | GL ms | Calls | M triangles | GL MiB | Grid | RGB MAE | >8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1-1 | 16.84 → 13.90 | 16.88 → 13.80 | 396 → 395 | 3.99 → 3.99 | 578 → 578 | 448×732 | 0.00231 | 0.0038% |
| 1-2 | 20.84 → 15.70 | 20.83 → 17.60 | 850 → 850 | 7.57 → 7.57 | 901 → 883 | 448×1664 | 0.00360 | 0.0038% |
| 1-3 | 18.12 → 15.95 | 18.07 → 16.07 | 492 → 492 | 4.18 → 4.18 | 1178 → 885 | 448×1299 | 0.02353 | 0.0498% |
| 1-4 | 19.84 → 12.14 | 19.74 → 15.03 | 430 → 429 | 3.78 → 3.78 | 1459 → 891 | 448×1095 | 0.04020 | 0.1158% |
| 2-1 | 18.13 → 14.12 | 18.00 → 15.28 | 398 → 397 | 4.30 → 4.30 | 1675 → 897 | 448×1013 | 0.00098 | 0.0002% |
| 2-2 | 22.78 → 16.21 | 21.59 → 16.35 | 812 → 812 | 6.59 → 6.59 | 1889 → 900 | 448×987 | 0.01101 | 0.0340% |
| 2-3 | 23.83 → 19.58 | 23.89 → 19.79 | 1046 → 1045 | 9.23 → 9.23 | 2929 → 1729 | 448×1039 | 0.00337 | 0.0007% |
| 2-4 | 15.27 → 10.60 | 15.20 → 11.31 | 549 → 548 | 7.29 → 7.29 | 3241 → 1766 | 448×478 | 0.00005 | 0.0000% |
| 3-1 | 17.73 → 13.75 | 17.38 → 14.44 | 360 → 359 | 3.97 → 3.97 | 3460 → 1775 | 448×1096 | 0.00452 | 0.0039% |
| 3-2 | 16.29 → 12.55 | 16.20 → 13.21 | 327 → 326 | 4.58 → 4.58 | 3741 → 1781 | 448×1031 | 0.00430 | 0.0049% |
| 3-3 | 18.68 → 12.26 | 18.56 → 14.22 | 639 → 638 | 5.51 → 5.51 | 4020 → 1785 | 257×1633 | 0.00165 | 0.0005% |
| 3-4 | 13.25 → 7.81 | 13.29 → 9.44 | 323 → 322 | 3.53 → 3.53 | 4302 → 1792 | 448×1076 | 0.00211 | 0.0043% |
| Dry | 6.00 → 2.31 | 6.11 → 3.86 | 53 → 52 | 1.18 → 1.18 | 4517 → 1797 | 448×884 | 0.00000 | 0.0000% |
| Entry | 19.22 → 14.31 | 19.86 → 18.42 | 259 → 258 | 3.63 → 3.63 | 607 → 607 | 448×732 | — | — |

### CPU ms at 2160p, 1-1 through 2-3

| Pass | 1-1 | 1-2 | 1-3 | 1-4 | 2-1 | 2-2 | 2-3 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Physics | 0.065 → 0.050 | 0.590 → 0.525 | 0.080 → 0.045 | 0.045 → 0.030 | 0.035 → 0.025 | 0.100 → 0.085 | 0.040 → 0.050 |
| Pose | 0.120 → 0.075 | 0.415 → 0.395 | 0.095 → 0.080 | 0.090 → 0.090 | 0.065 → 0.070 | 0.080 → 0.080 | 0.070 → 0.075 |
| Wet footprints | 0.000 → 0.000 | 0.005 → 0.010 | 0.010 → 0.005 | 0.005 → 0.005 | 0.005 → 0.000 | 0.000 → 0.000 | 0.000 → 0.005 |
| Water setup | 0.000 → 0.000 | 0.000 → 0.005 | 0.000 → 0.000 | 0.010 → 0.000 | 0.000 → 0.005 | 0.005 → 0.000 | 0.010 → 0.000 |
| Thin film | 0.055 → 0.065 | 0.085 → 0.050 | 0.095 → 0.070 | 0.075 → 0.060 | 0.075 → 0.075 | 0.060 → 0.050 | 0.045 → 0.055 |
| Swell | 0.090 → 0.065 | 0.075 → 0.055 | 0.045 → 0.060 | 0.065 → 0.075 | 0.070 → 0.065 | 0.090 → 0.065 | 0.100 → 0.085 |
| Water + foam | 0.940 → 0.935 | 0.880 → 0.805 | 1.760 → 1.745 | 0.980 → 0.910 | 1.465 → 1.460 | 3.850 → 3.875 | 1.360 → 1.455 |
| Capillaries | 0.000 → 0.010 | 0.005 → 0.010 | 0.015 → 0.015 | 0.000 → 0.000 | 0.005 → 0.010 | 0.010 → 0.005 | 0.015 → 0.020 |
| Feedback | 1.110 → 6.675 | 1.155 → 7.330 | 0.930 → 11.180 | 1.320 → 4.480 | 0.765 → 7.550 | 0.730 → 6.340 | 0.900 → 9.700 |
| MPM transfer | 0.015 → 0.035 | 0.040 → 0.030 | 0.025 → 0.035 | 0.025 → 0.045 | 0.035 → 0.035 | 0.020 → 0.050 | 0.040 → 0.025 |
| Light atlas | 0.080 → 0.045 | 0.045 → 0.035 | 0.080 → 0.065 | 0.045 → 0.025 | 0.075 → 0.030 | 0.075 → 0.045 | 0.045 → 0.045 |
| Condensation | 0.005 → 0.000 | 0.710 → 0.690 | 0.005 → 0.000 | 1.710 → 1.745 | 0.000 → 0.000 | 0.180 → 0.175 | 0.000 → 0.000 |
| Ocean | 0.020 → 0.010 | 0.030 → 0.025 | 0.010 → 0.020 | 0.015 → 0.015 | 0.010 → 0.030 | 0.035 → 0.040 | 0.025 → 0.030 |
| Shadow | 0.065 → 0.030 | 0.045 → 0.040 | 0.035 → 0.015 | 0.065 → 0.045 | 0.040 → 0.045 | 0.030 → 0.035 | 0.040 → 0.065 |
| Mirror | 0.000 → 0.005 | 0.680 → 2.220 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.735 → 0.685 | 1.180 → 1.180 |
| Planar | 0.720 → 0.715 | 1.325 → 1.315 | 0.785 → 0.750 | 0.735 → 2.900 | 0.720 → 3.105 | 1.745 → 2.120 | 2.240 → 3.710 |
| Sediment | 0.010 → 0.030 | 0.010 → 0.010 | 0.020 → 0.020 | 0.030 → 0.040 | 0.015 → 0.025 | 0.010 → 0.015 | 0.010 → 0.020 |
| Puddles | 0.495 → 0.445 | 0.425 → 0.440 | 0.630 → 0.530 | 0.610 → 0.560 | 0.445 → 0.460 | 0.460 → 0.420 | 0.420 → 0.460 |
| Refraction | 0.425 → 3.985 | 0.400 → 0.355 | 0.490 → 0.495 | 0.355 → 0.360 | 0.335 → 0.345 | 0.425 → 0.465 | 0.360 → 0.375 |
| Peeker depth | 0.005 → 0.015 | 0.000 → 0.025 | 0.015 → 0.020 | 0.010 → 0.010 | 0.015 → 0.015 | 0.015 → 0.015 | 0.020 → 0.015 |
| Room + surface | 0.675 → 0.665 | 1.335 → 1.285 | 0.780 → 0.755 | 0.615 → 0.710 | 0.745 → 0.750 | 1.645 → 1.605 | 2.145 → 2.165 |
| Breach | 0.005 → 0.000 | 0.005 → 0.000 | 0.000 → 0.000 | 0.000 → 0.005 | 0.000 → 0.000 | 0.005 → 0.000 | 0.000 → 0.000 |
| Particle fluid | 0.000 → 0.005 | 0.010 → 0.000 | 0.005 → 0.000 | 0.005 → 0.000 | 0.000 → 0.000 | 0.005 → 0.000 | 0.005 → 0.005 |
| Spray | 0.000 → 0.000 | 0.000 → 0.000 | 0.010 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.005 | 0.000 → 0.000 |
| Gaze | 11.900 → 0.025 | 12.475 → 0.025 | 12.150 → 0.020 | 12.980 → 0.015 | 13.170 → 0.005 | 12.440 → 0.010 | 14.730 → 0.025 |
| Bubbles | 0.010 → 0.000 | 0.015 → 0.005 | 0.005 → 0.000 | 0.005 → 0.000 | 0.005 → 0.000 | 0.000 → 0.005 | 0.005 → 0.000 |
| Post | 0.030 → 0.020 | 0.075 → 0.010 | 0.050 → 0.025 | 0.045 → 0.010 | 0.030 → 0.020 | 0.035 → 0.015 | 0.025 → 0.015 |

### CPU ms at 2160p, 2-4 through Entry

| Pass | 2-4 | 3-1 | 3-2 | 3-3 | 3-4 | Dry | Entry |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Physics | 0.025 → 0.055 | 0.050 → 0.050 | 0.030 → 0.040 | 0.040 → 0.015 | 0.070 → 0.025 | 0.025 → 0.010 | 0.083 → 0.061 |
| Pose | 0.050 → 0.060 | 0.085 → 0.095 | 0.090 → 0.055 | 0.055 → 0.065 | 0.100 → 0.070 | 0.035 → 0.035 | 0.092 → 0.089 |
| Wet footprints | 0.010 → 0.000 | 0.015 → 0.000 | 0.005 → 0.000 | 0.005 → 0.005 | 0.000 → 0.000 | 0.005 → 0.000 | 0.000 → 0.000 |
| Water setup | 0.000 → 0.000 | 0.000 → 0.010 | 0.005 → 0.000 | 0.000 → 0.000 | 0.005 → 0.000 | 0.005 → 0.015 | 0.006 → 0.003 |
| Thin film | 0.055 → 0.070 | 0.095 → 0.070 | 0.045 → 0.065 | 0.075 → 0.050 | 0.100 → 0.095 | 0.000 → 0.000 | 0.092 → 0.083 |
| Swell | 0.055 → 0.045 | 0.070 → 0.065 | 0.080 → 0.075 | 0.095 → 0.060 | 0.050 → 0.065 | 0.000 → 0.000 | 0.089 → 0.058 |
| Water + foam | 0.155 → 0.155 | 1.980 → 1.995 | 1.595 → 1.655 | 0.250 → 0.260 | 1.460 → 1.370 | 0.220 → 0.210 | 1.239 → 1.092 |
| Capillaries | 0.010 → 0.005 | 0.005 → 0.025 | 0.015 → 0.010 | 0.025 → 0.015 | 0.010 → 0.015 | 0.000 → 0.000 | 0.011 → 0.022 |
| Feedback | 1.845 → 5.215 | 0.790 → 9.150 | 0.900 → 5.730 | 2.140 → 3.640 | 1.690 → 3.545 | 5.325 → 1.700 | 4.708 → 0.258 |
| MPM transfer | 0.030 → 0.015 | 0.025 → 0.020 | 0.035 → 0.010 | 0.045 → 0.045 | 0.015 → 0.025 | 0.005 → 0.005 | 1.133 → 1.372 |
| MPM submit | — | — | — | — | — | — | 0.000 → 0.089 |
| MPM return | — | — | — | — | — | — | 0.000 → 0.225 |
| Light atlas | 0.055 → 0.030 | 0.050 → 0.040 | 0.035 → 0.030 | 0.055 → 0.045 | 0.080 → 0.050 | 0.070 → 0.025 | 0.056 → 0.042 |
| Condensation | 1.175 → 1.175 | 0.000 → 0.000 | 0.000 → 0.000 | 0.695 → 0.735 | 0.000 → 0.000 | 0.005 → 0.000 | 0.008 → 0.003 |
| Ocean | 0.035 → 0.035 | 0.045 → 0.015 | 0.010 → 0.035 | 0.035 → 0.035 | 0.015 → 0.015 | 0.035 → 0.045 | 0.022 → 0.028 |
| Shadow | 0.055 → 0.040 | 0.035 → 0.040 | 0.050 → 0.035 | 0.035 → 0.030 | 0.040 → 0.050 | 0.005 → 0.000 | 0.056 → 0.042 |
| Mirror | 0.950 → 1.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.550 → 0.490 | 0.000 → 0.000 | 0.005 → 0.000 | 0.003 → 0.000 |
| Planar | 1.210 → 1.280 | 0.605 → 0.715 | 0.615 → 0.565 | 1.325 → 4.800 | 0.740 → 1.060 | — | 0.303 → 0.261 |
| Window | 0.005 → 0.015 | — | — | — | — | — | — |
| Sediment | 0.010 → 0.010 | 0.015 → 0.020 | 0.025 → 0.020 | 0.005 → 0.000 | 0.015 → 0.020 | 0.005 → 0.000 | 0.028 → 0.011 |
| Underwater | — | — | — | — | — | — | 0.317 → 0.278 |
| Puddles | 0.005 → 0.000 | 0.395 → 0.430 | 0.385 → 0.370 | 0.400 → 0.360 | 0.010 → 0.000 | 0.000 → 0.010 | 0.153 → 0.144 |
| Refraction | 0.220 → 0.245 | 0.335 → 0.325 | 0.340 → 0.320 | 0.290 → 0.335 | 0.570 → 0.530 | 0.000 → 0.000 | 0.353 → 0.333 |
| Peeker depth | 0.005 → 0.010 | 0.010 → 0.010 | 0.005 → 0.010 | 0.010 → 0.010 | 0.010 → 0.000 | 0.000 → 0.000 | 0.003 → 0.008 |
| Room + surface | 1.150 → 1.090 | 0.670 → 0.640 | 0.600 → 3.480 | 1.215 → 1.240 | 0.815 → 0.845 | 0.220 → 0.225 | 0.400 → 0.408 |
| Breach | 0.000 → 0.000 | 0.005 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.005 → 0.005 | 0.008 → 0.011 |
| Particle fluid | 0.005 → 0.000 | 0.000 → 0.005 | 0.000 → 0.005 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 9.508 → 9.078 |
| Spray | 0.000 → 0.000 | 0.000 → 0.000 | 0.005 → 0.000 | 0.005 → 0.000 | 0.000 → 0.005 | 0.005 → 0.000 | 0.003 → 0.006 |
| Gaze | 8.130 → 0.015 | 12.395 → 0.015 | 11.390 → 0.010 | 11.305 → 0.005 | 7.425 → 0.015 | 0.000 → 0.000 | 0.228 → 0.000 |
| Bubbles | 0.010 → 0.010 | 0.000 → 0.000 | 0.005 → 0.005 | 0.000 → 0.005 | 0.000 → 0.000 | 0.005 → 0.000 | 0.300 → 0.289 |
| Post | 0.015 → 0.025 | 0.050 → 0.010 | 0.020 → 0.025 | 0.025 → 0.020 | 0.030 → 0.010 | 0.020 → 0.020 | 0.025 → 0.017 |

### GPU ms at 2160p, 1-1 through 2-3

| Pass | 1-1 | 1-2 | 1-3 | 1-4 | 2-1 | 2-2 | 2-3 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pose | 0.000 → 0.000 | 0.000 → 0.000 | 0.020 → 0.000 | 0.004 → 0.000 | 0.005 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Wet footprints | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Water setup | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.113 → 0.000 | 0.000 → 0.000 |
| Thin film | 0.076 → 0.059 | 0.126 → 0.064 | 0.146 → 0.069 | 0.062 → 0.066 | 0.158 → 0.062 | 0.501 → 0.062 | 0.113 → 0.062 |
| Swell | 0.084 → 0.072 | 0.205 → 0.100 | 0.152 → 0.088 | 0.096 → 0.078 | 0.120 → 0.076 | 0.558 → 0.083 | 0.122 → 0.084 |
| Water + foam | 0.098 → 0.098 | 0.208 → 0.207 | 0.184 → 0.171 | 0.136 → 0.139 | 0.131 → 0.132 | 0.154 → 0.127 | 0.142 → 0.136 |
| Capillaries | 0.035 → 0.034 | 0.056 → 0.056 | 0.054 → 0.052 | 0.044 → 0.044 | 0.033 → 0.033 | 0.036 → 0.034 | 0.033 → 0.034 |
| Feedback | 0.418 → 0.011 | 1.005 → 0.021 | 0.470 → 0.015 | 1.263 → 0.014 | 0.468 → 0.014 | 0.666 → 0.016 | 0.479 → 0.016 |
| MPM transfer | 0.000 → 0.000 | 0.025 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Light atlas | 0.795 → 0.322 | 1.750 → 1.062 | 1.254 → 0.831 | 2.836 → 1.711 | 0.535 → 0.265 | 0.435 → 0.343 | 0.552 → 0.221 |
| Condensation | 0.000 → 0.000 | 0.023 → 0.000 | 0.003 → 0.000 | 0.000 → 0.000 | 0.002 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Ocean | 0.195 → 0.185 | 0.184 → 0.158 | 0.186 → 0.177 | 0.189 → 0.187 | 0.200 → 0.185 | 0.200 → 0.177 | 0.191 → 0.163 |
| Shadow | 0.095 → 0.054 | 0.137 → 0.053 | 0.136 → 0.054 | 0.081 → 0.054 | 0.075 → 0.054 | 0.189 → 0.053 | 0.171 → 0.053 |
| Mirror | 0.001 → 0.001 | 0.917 → 0.856 | 0.001 → 0.001 | 0.000 → 0.000 | 0.015 → 0.001 | 1.365 → 0.997 | 2.264 → 1.970 |
| Planar | 0.878 → 0.867 | 1.580 → 1.468 | 1.032 → 1.020 | 1.037 → 0.999 | 1.167 → 1.187 | 1.933 → 1.787 | 2.624 → 2.436 |
| Sediment | 0.024 → 0.026 | 0.024 → 0.025 | 0.028 → 0.029 | 0.030 → 0.032 | 0.082 → 0.026 | 0.022 → 0.020 | 0.023 → 0.024 |
| Puddles | 0.609 → 0.526 | 0.598 → 0.579 | 0.648 → 0.568 | 0.638 → 0.637 | 0.735 → 0.630 | 0.645 → 0.620 | 0.609 → 0.622 |
| Refraction | 4.394 → 4.320 | 4.235 → 4.172 | 4.189 → 4.124 | 3.973 → 3.880 | 4.639 → 4.574 | 4.357 → 4.231 | 4.335 → 4.212 |
| Peeker depth | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Room + surface | 6.923 → 6.770 | 7.259 → 6.914 | 7.153 → 7.039 | 7.074 → 6.713 | 7.753 → 7.582 | 8.030 → 7.332 | 10.045 → 9.551 |
| Breach | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Particle fluid | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Spray | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Gaze | 0.419 → 0.008 | 0.444 → 0.010 | 0.431 → 0.009 | 0.330 → 0.009 | 0.301 → 0.010 | 0.398 → 0.011 | 0.373 → 0.011 |
| Bubbles | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.007 → 0.000 | 0.009 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Post | 1.835 → 0.446 | 2.055 → 1.855 | 1.985 → 1.823 | 1.944 → 0.471 | 1.567 → 0.453 | 1.985 → 0.453 | 1.813 → 0.192 |

### GPU ms at 2160p, 2-4 through Entry

| Pass | 2-4 | 3-1 | 3-2 | 3-3 | 3-4 | Dry | Entry |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pose | 0.004 → 0.000 | 0.000 → 0.000 | 0.015 → 0.000 | 0.000 → 0.000 | 0.016 → 0.000 | 0.000 → 0.000 | 0.003 → 0.000 |
| Wet footprints | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Water setup | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.015 → 0.000 | 0.000 → 0.000 | 0.004 → 0.000 |
| Thin film | 0.066 → 0.058 | 0.257 → 0.071 | 0.185 → 0.062 | 0.071 → 0.062 | 0.137 → 0.063 | 0.000 → 0.000 | 0.125 → 0.356 |
| Swell | 0.089 → 0.087 | 0.187 → 0.082 | 0.154 → 0.090 | 0.083 → 0.075 | 0.127 → 0.080 | 0.000 → 0.000 | 0.076 → 0.243 |
| Water + foam | 0.078 → 0.079 | 0.142 → 0.139 | 0.147 → 0.136 | 0.123 → 0.127 | 0.140 → 0.134 | 0.121 → 0.129 | 0.195 → 0.244 |
| Capillaries | 0.046 → 0.046 | 0.040 → 0.037 | 0.055 → 0.052 | 0.027 → 0.027 | 0.052 → 0.053 | 0.000 → 0.000 | 0.035 → 0.035 |
| Feedback | 0.470 → 0.017 | 0.482 → 0.016 | 0.444 → 0.014 | 0.896 → 0.016 | 0.441 → 0.012 | 0.390 → 0.008 | 0.473 → 0.030 |
| MPM transfer | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 1.456 → 0.453 |
| MPM seed | — | — | — | — | — | — | 0.002 → 0.015 |
| MPM scatter | — | — | — | — | — | — | 0.013 → 0.016 |
| MPM grid | — | — | — | — | — | — | 0.004 → 0.007 |
| MPM gather | — | — | — | — | — | — | 0.013 → 0.007 |
| MPM pack | — | — | — | — | — | — | 0.002 → 0.000 |
| MPM copy | — | — | — | — | — | — | 0.000 → 0.007 |
| Light atlas | 1.523 → 0.322 | 0.568 → 0.409 | 0.532 → 0.315 | 1.339 → 0.578 | 0.588 → 0.175 | 0.380 → 0.031 | 0.478 → 0.329 |
| Condensation | 0.000 → 0.000 | 0.000 → 0.000 | 0.038 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Ocean | 0.129 → 0.121 | 0.188 → 0.176 | 0.230 → 0.176 | 0.199 → 0.172 | 0.192 → 0.163 | 0.479 → 0.330 | 0.196 → 0.182 |
| Shadow | 0.195 → 0.053 | 0.122 → 0.053 | 0.155 → 0.054 | 0.173 → 0.054 | 0.188 → 0.054 | 0.009 → 0.001 | 0.257 → 0.061 |
| Mirror | 3.341 → 3.182 | 0.001 → 0.001 | 0.001 → 0.001 | 0.688 → 0.636 | 0.001 → 0.001 | 0.000 → 0.000 | 0.003 → 0.001 |
| Planar | 1.067 → 1.026 | 1.078 → 1.091 | 0.936 → 0.942 | 1.317 → 1.229 | 0.369 → 0.355 | — | 0.718 → 0.526 |
| Window | 0.132 → 0.126 | — | — | — | — | — | — |
| Sediment | 0.015 → 0.017 | 0.091 → 0.028 | 0.043 → 0.028 | 0.017 → 0.017 | 0.077 → 0.028 | 0.000 → 0.001 | 0.055 → 0.024 |
| Underwater | — | — | — | — | — | — | 0.502 → 0.518 |
| Puddles | 0.001 → 0.000 | 0.616 → 0.589 | 0.623 → 0.573 | 0.519 → 0.486 | 0.000 → 0.000 | 0.000 → 0.000 | 0.157 → 0.147 |
| Refraction | 2.067 → 2.050 | 4.325 → 4.227 | 3.753 → 3.726 | 3.884 → 3.833 | 2.877 → 2.835 | 0.000 → 0.000 | 1.012 → 1.192 |
| Peeker depth | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Room + surface | 3.923 → 3.834 | 7.194 → 7.060 | 6.724 → 6.648 | 7.008 → 6.612 | 5.082 → 5.036 | 3.209 → 3.145 | 2.522 → 2.786 |
| Breach | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Particle fluid | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 9.210 → 8.819 |
| Spray | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Gaze | 0.330 → 0.011 | 0.345 → 0.010 | 0.352 → 0.009 | 0.293 → 0.009 | 0.452 → 0.009 | 0.000 → 0.000 | 0.007 → 0.000 |
| Bubbles | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.016 → 0.009 |
| Post | 1.719 → 0.277 | 1.745 → 0.451 | 1.809 → 0.386 | 1.922 → 0.286 | 2.531 → 0.442 | 1.519 → 0.214 | 2.363 → 2.467 |
