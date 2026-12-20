# Frame pacing on the Air, round 8

Benson measured 18.8 ms in the entrance on the M3 Air after #67. The five longest gaps clustered at 5.3 to 8.2 seconds. The old report recorded zero late program links and 37 busy feedback slots. It did not record enough to attribute the pauses to a particular pass, driver, or GC.

## What changed

- A tile, prop, its mirror image and its refraction used to resubmit the same arrays of transforms and light masks with each material. A 2,400-byte std140 block now carries them once per frame. It preserves 32-bit masks and full precision. The separate transmission view has a small switch for its indirect-light mode.
- A gaze-only packet occupies one row. The old WebGPU bridge resized its texture and map buffer down to that row and back up for water. It now reserves five slots at room size before play, rotates through free slots, and copies only the packet extent. A busy slot is never destroyed or waited on. Moving boundaries also copy only changed rectangles, including old locations where a hull moved away. The initial mask is uploaded under cover.
- Room loading reserves film, swell, water, gaze, and particle resources before use. Warm draws distinguish material, geometry layout, blend, depth, stencil, colour mask, instancing, target formats and sample counts. They use matching small scratch attachments so real histories survive. A driver can still defer work, and a first state observation does not prove a compilation.
- Prefetch was already a network-only fetch of the next GLB. It now consumes at most 256 KiB per animation frame at idle priority and defers assembly until entry. This limits application work, not network buffering. Large RGBA bitmaps use immutable storage and row transfers of at most 256 KiB. During loading only, allow up to eight such tiles or about 2 ms per slice. GLTFLoader already uses ImageBitmap on Chrome. Creature maps now use it too. Small maps and non-bitmap data use Three's native initialization. Live solver inputs must arrive on their own tick.
- The 120 Hz physics accumulator keeps its interpolation. The presentation clock smooths vblank intervals over eight samples, carries signed time debt and tolerates sub-millisecond jitter around 60 Hz. It cannot make a missed refresh visible. At 18.8 ms, conserving elapsed time still requires 2.26 fluid substeps per frame on average. Forcing two would slow the simulation. Lighting still follows the surface revision, and feedback consumes the same solved surface. Neither is delayed to a stale frame.

## Reading a hitch

Open Room 1 with `?perf&quality=balanced`, start, walk for at least 15 seconds and use **Copy report**. To test an automatic tier change, use just `?perf`. For gaps over 40 ms the console and report show time since first reveal, room, substeps, CPU submission, expensive CPU passes, upload bytes, prefetch work, compiles, links, first observed program/state/attachment combinations, allocations and WebGPU creates. The count includes ordinary command encoders. The report keeps the last 120 gaps. Long tasks can arrive after the console message. Chrome's long-task signal alone cannot identify garbage collection. GC is only labelled if independently exposed. A/B modes omit the state tracer to avoid taxing the measurement.

## Local measurements

Chrome headless, RTX 4090, ANGLE D3D11. Balanced at 1167 x 812 inside 1556 x 1083, async WebGPU feedback. Reference cf1d5fa. The proxy uses DevTools 4x CPU throttling. It cannot emulate Metal, the Air's memory bandwidth or thermal limits.

| Room 1 | Before | After |
| --- | ---: | ---: |
| Uncapped ablation baseline | 2.32 ms | 2.10 ms |
| 4x CPU ablation baseline | 14.74 ms | 11.39 ms |
| Cold 4x CPU, median frame interval | 12.5 ms | 10.4 ms |
| Cold 4x CPU, p95 | 17.5 ms | 14.8 ms |
| Cold 4x CPU, longest interval | 61.0 ms | 49.2 ms |
| Cold 4x CPU, intervals over 40 ms | 2 | 1 |

The CPU submission samples below come from the last reporting window of the 4x run. Balanced submits opaque room geometry in Refraction and reuses that colour and depth in Room + surface. This view includes more open water than the Air report suggests. Individual pass values vary with scheduling and scene movement.

| Pass | Before, ms | After, ms |
| --- | ---: | ---: |
| Refraction | 3.461 | 2.231 |
| Planar | 3.037 | 1.992 |
| Puddles | 1.284 | 0.781 |
| Room + surface | 0.230 | 0.181 |
| Water + foam | 2.285 | 2.004 |
| Creature | 0.296 | 0.231 |
| Swell capture | 0.167 | 0.136 |
| Gaze | 0.511 | 0.427 |

The 4x ablations had no feedback backpressure. Uncapped desktop submissions at roughly 475 fps outran the five slots more often (366 busy attempts versus 24). The existing fallback keeps the last completed sample. The solver continues at the same resolution, tick rate and particle budget. The local speedup includes CPU and driver time. It cannot be interpreted as 3.35 ms of GPU savings on Metal.

These are separate runs. The ablation uses 3.5 substeps per frame across the whole sweep. The cold probe uses real rAF and a fresh temporary profile with shader caching disabled. It enters play from the title and observes 12.5 seconds of stationary gameplay. The external rAF observer and game clock bracket slightly different intervals. Local startup under throttling and the development server took about 10 s. The reference used a Vite source override, so startup times are not directly comparable.

The cold proxy didn't reproduce the five delayed Air stalls. An intermediate trace caught a 1,311,744-byte mask upload on the first solve. The final trace at that step showed 152,156 bytes across nine patches, with a 47 ms game interval about 0.93 s after initial reveal. First use of the film, swell, water and feedback states overlapped it. No late links. The remaining interval and the 15 ms goal need an actual Air retest.

## Verification

- Run `node tools/pace.mjs` with Playwright on NODE_PATH. For the two ablations set ASYNC_FEEDBACK=1 and run `node tools/ablate.mjs` without and with MAC=1.
- Use `python tools/perf4.py base` and `python tools/perf4.py end` with the same P4_ROOT. Compare with `python tools/perf4.py`. The harness gives uncapped browsers time to return queued GPU queries. It never reduces the required 100 valid measurements. Dedicated ablations supply timings.
- All 64 matched frames passed. Worst mean channel difference 0.03702 out of 255 (limit 0.05). Worst fraction of channels differing by more than 8 was 0.0508% (limit 0.2%). The first concurrent High capture overran the query queue and one frame exceeded the threshold. After isolating the run, Room 5 still lost queries. The harness now yields when more than eight submitted samples are outstanding at a checkpoint. Both sides of the affected 3, 4, 5 sequence were repeated in order. These captures measure image error only. Some ran concurrently with route tests.
- The full cold Balanced route covered the plunge, grab, dive and climb, peek, lane ropes and ending. 262 links, zero late links or premature queries. Feedback guard checked 4,265,407 draws and 15,371 blits. High world reprojection passed. 220 tests and the production build passed.

## Scale study only

[Entrance](../art/previews/mac-perf-8/01-scale.png) and [Lap Pool](../art/previews/mac-perf-8/02-scale.png) show the existing 0.75 scale on the left and a capture-only 0.67 override on the right. The latter shades about 20% fewer internal pixels, with softer tile seams and thinner distant rails. Output, physics and simulation sizes are identical. This saving applies only to resolution-dependent work. No new tier, automatic downscale or dynamic resolution is enabled.
