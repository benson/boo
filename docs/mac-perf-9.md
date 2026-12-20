# First draws and underwater feedback on the Air

The round 8 Air summary identifies a hitch during submission, but doesn't include the original trace or a Metal capture. First-use driver work is plausible. It is impossible to attribute every 35-90 ms pause to pipeline compilation from those numbers alone. Two underwater costs were directly reproducible.

## What was blocking

Water, gaze and sight already used WebGPU on Metal. A separate MPM boundary channel always used a WebGL pixel pack buffer, even on that path. The earlier Balanced route issued 2,783 PBO reads. A signalled fence doesn't guarantee a cheap getBufferSubData on ANGLE.

The new boundary strip writes four opaque RGB pixels per three float32 components, preserving all four bytes of each value. WebGPU imports the strip and maps a dedicated staging buffer asynchronously. It is independent of the later gameplay packet, since the particle dispatch needs those values earlier. The browser test copied 73,728 values through this path and compared every value exactly. The final cold Balanced route made 2,918 boundary transfers and 16,539 gameplay reads with zero PBO polls, reads or map time. An unavailable device on the Metal path uses a dedicated worker for gameplay feedback. In a forced no-WebGPU plunge it returned 97 packets. The existing non-Metal fenced path is still available. A busy ring retains the last complete sample. The uncapped route recorded 1,189 busy attempts.

The repeated upload was four 192 x 192 RGBA32F patches, exactly 2,359,296 bytes. Each deposit now records affected cells and uploads the union with the previous occupied bounds, clearing retired cells. Peak return varied from 24,960 to 111,552 bytes in two High plunges and 322,464 bytes on the full route. The solver, precision, particle budget, camera and resolution settings are unchanged.

## Pipeline build and replay

Run `npm run build:pipelines` with Playwright available to rebuild the checked-in manifest on a GPU host after changes to shaders, vertex formats or render passes. It records two 13-room routes, a three-tier camera sweep and a plunge. The High recording renders every fifth physics tick. The Balanced recording renders every second tick. Both include the grab, swim, climb, peek, mirrors and credits. `npm run build` packages the catalog separately so Pages builds need no GPU.

The key includes linked GLSL source fingerprints, vertex attributes, types, stride, offsets, divisors, draw mode, index type, instancing, effective blend, depth, stencil, colour mask, cull and attachment state. At load, replay uses the actual linked programs, a disposable VAO and matching 1 x 1 scissored targets. The queue yields after roughly 3 ms of submissions. A single driver call can still overrun that slice. The renderer also initializes the underwater attachments and particle buffers under cover. The 471 recorded combinations are shared across rooms and replayed once per linked program as rooms load.

With `?perf`, **Copy report** lists any cold PSO by room, shader fingerprint and state fingerprint. These are observed WebGL states. Browser-internal pipeline compiles and evictions aren't exposed. In the all-tier sweep 412 live states were observed, with zero cold. The final Balanced playthrough exercised 249 live states with zero cold, 263 links, zero late links and zero feedback violations across 4,269,292 draws.

## Startup and measurements

Headless Chrome on a 4090 with D3D11, a 4x CPU slowdown and Balanced at 1167 x 812. This is a CPU proxy. Neither the driver nor the GPU is the M3 Air.

| Production run | First frame | Reveal | Cold PSOs | Late links |
| --- | ---: | ---: | ---: | ---: |
| Empty browser profile | 9.586 s | 9.612 s | 0 | 0 |
| Repeat navigation | 2.396 s | 2.412 s | 0 | 0 |

The last required model finished transferring at 0.801 s locally. Between the start of reflection linking and the first hall warm draws the cold run spent 6.29 s and the repeat spent 0.55 s. This includes CPU preparation, shader compilation, linking, and driver waits. That makes shader and driver cache state a strong local explanation for a multi-second swing. It cannot establish Benson's exact cause without the original network or shader trace. The 1.3 s Mac run and the 10.3 s Mac run may also differ in cache and network conditions.

In the separate development test with shader disk caching disabled, time to first frame went from 10.61 to 9.30 s. The instrumented 12.5 s probe still had two gaps over 40 ms at entry. At 4x CPU the p95 went from 18.4 to 20.5 ms and the longest interval from 59.7 to 66.3 ms. The new tracing work runs only under ordinary perf diagnostics. Neither of these pauses was a cold pipeline state, so warming PSOs alone cannot eliminate every long CPU task. With diagnostics off the same probe measured an 11.7 ms median, 15.5 ms p95 and a single 51.9 ms gap.

The startup report now includes elapsed stage times and transfer sizes. Shared models and both skin maps get early preload hints. Models use content-versioned cache keys. Three, the pipeline manifest (5.59 kB gzip) and the game ship independently so game edits can reuse the renderer. All light-count and environment variants now queue before one link barrier. The renderer chunk still triggers Vite's size warning. GitHub Pages controls HTTP headers. There is no portable API to save native Metal PSOs in web storage.

## Reproduction

- After building, run `node tools/startup-pair.mjs` for two navigations in a fresh headless Chrome process. Run `node tools/pace.mjs` for the development cold-cache gameplay probe or set `PLAIN=1` to omit diagnostics.
- For the regression set `PSO=check`, `ASYNC_FEEDBACK=1`, `CHECK_FEEDBACK=1`, `QUALITY=balanced` and `COLD=route` and run `node tools/playthrough.mjs`. Repeat with `COLD=matrix`. Use `COLD=sample` with High to test the bit-exact boundary path. Add `NO_GPU=1` to test worker feedback without WebGPU.
- 224 tests and the build passed. The High world-lock checks passed. Six matched Balanced proxy views in rooms 1-1, 1-2 and 2-2 passed the image thresholds. Worst mean channel error was 0.02172 out of 255. At most 0.0131% of channels differed by more than eight.
