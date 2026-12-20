# Room 1 performance on the M3 workload

## Paired ablations

Headless Chrome on Windows, RTX 4090 and ANGLE D3D11. Both runs use Balanced at 1556 x 1083 CSS pixels, DPR 2 and 1167 x 812 internal. The proxy adds 4x CPU throttling. The reference is `7a0d985`. The candidate forces the Metal feedback path on D3D11. No Mac hardware was available for a retest.

Run `node tools/ablate.mjs` with Playwright installed and Chrome available. Set `MAC=1` for the throttled run. On the candidate, set `ASYNC_FEEDBACK=1` to exercise the WebGPU transfer on non-Apple GPUs. Leave the GPU free between runs. Each omission has two sweeps with 30 settling and 90 measured intervals per block. Values are milliseconds. The first row gives full frame time. Other rows show savings from omitting each group relative to its two neighbouring full blocks. These overlap and cannot be added.

| Measurement | M3 original | Desktop before | Desktop after | Proxy before | Proxy after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baseline | 28.08 | 3.52 | 2.72 | 15.41 | 14.11 |
| Feedback + gaze | -0.27 | 0.91 | 0.17 | 0.82 | 1.51 |
| Thin film + swell | 1.43 | 0.18 | 0.29 | 1.07 | 1.42 |
| Water + foam | 1.80 | 0.63 | 0.63 | 2.90 | 3.28 |
| Light atlas | 7.32 | 0.23 | 0.08 | 0.42 | 0.36 |
| Ocean + sediment | 2.59 | 0.16 | 0.19 | 0.21 | 0.58 |
| Shadow | 0.14 | 0.01 | 0.08 | 0.41 | 0.53 |
| Puddles | 5.42 | 0.32 | 0.14 | 0.73 | 0.60 |
| Planar | 1.53 | 0.34 | 0.54 | 0.65 | 2.77 |
| Room + refraction | 6.62 | 0.33 | 0.56 | -0.34 | 2.92 |
| Post | 0.46 | -0.04 | 0.01 | 0.00 | -0.15 |
| Upscale | 0.37 | -0.05 | 0.05 | -0.26 | -0.15 |

The default Windows path with fenced WebGL measured 3.32 ms after the changes. The WebGPU runs above exercise the path selected on Apple or Metal when a compute device is available. Under the proxy the savings from omitting feedback and gaze rose from 0.82 to 1.51 ms, even as overall frame time fell. A lower poll time alone does not establish a cheaper transfer.

## What the renderer can reuse

- Air slices already cache static fixtures and repaint moving splats. Repeated views now retain the submerged slices too when the water revision, occluder mask and lights agree. During simulation the long-wave slope and curvature stencil is shared across all 12 slices. A one-cell halo preserves edge clamping. Float filtering uses a 32-bit intermediate and falls back to direct taps without the extension. Short ripples still use their own lattice.
- Deck reflections use a different camera from the water plane. Projecting the ceiling into the water reflection gave 0.414 mean RGB error in the High entrance against a 0.05 limit. The dedicated pass remains on movement. At a fixed eye in the first hall the capture is reused for less than 1/15 second, with immediate refresh on pose, projection or size changes. Reflected animated caustics can be that much older.
- Room 1 looks through water. The submerged target supplies both optical path length and gaze coverage. Removing that draw and sediment changed the entrance image even with no obvious creature silhouette. The renderer rejects empty grid bands and omits the ocean, shadow and sediment draws when no surface can contribute. Sediment transport continues for the next view. There is no blanket Room 1 bypass.
- The 803k triangles attributed to Room + surface are the displaced surface grid. Single-sample Balanced already reuses the opaque room. High retains separate centre samples for refraction because resolved MSAA changes edge pixels. Conservative lateral clipping removes offscreen triangles while retaining grid spacing, displacement and index order. Shared views retain the full mesh.

## Feedback

The original single PBO already contains filtered water probes, sight and gaze. The basin consumes all probe cells to find impacts. On Metal with WebGPU available the renderer encodes their binary16 components and the red channels of the 3 x 3 and 5 x 5 checks in an opaque canvas strip. Post overwrites it before presentation. WebGPU imports that region, copies to a staging buffer and calls mapAsync. Five slots bound outstanding work. Too-small canvases, unavailable devices and transfer failure fall back to fenced WebGL. The separate MPM boundary queue stays on WebGL. Run `node tools/check-bridge.mjs` for a byte comparison against WebGL.

- Desktop before had 0.801 ms in Feedback poll. 5158 PBO reads averaged 0.757 ms of mapping CPU time. Backpressure skipped 0 requests.
- Desktop after had 0.002 ms in Feedback poll. 5153 asynchronous reads averaged 0.070 ms of submission CPU time. Backpressure skipped 12 requests.
- Proxy before had 1.454 ms in Feedback poll. 5158 PBO reads averaged 1.363 ms of mapping CPU time. Backpressure skipped 0 requests.
- Proxy after had 0.005 ms in Feedback poll. 5159 asynchronous reads averaged 0.407 ms of submission CPU time. Backpressure skipped 0 requests.

The poll interval excludes the WebGPU submission in Gaze and asynchronous callbacks. The browser can still synchronize during the external image import. A real M3 run is needed to verify that cost and end-to-end latency.

## Verification

All 196 tests, the production build, the 13-room headless playthrough and world-lock check passed. The build warned about bundle size. The transfer fixture matched 29,952 half-float values and 34 red-channel probes.

The existing `tools/perf4.py` image gates passed across 64 matched entry and ceiling pairs with WebGPU feedback enabled on the candidate. The worst mean RGB error was 0.04047 on High and 0.04754 on Balanced. The largest fractions of channels changing by more than eight levels were 0.1451% and 0.1153%, respectively.

High rooms 3 and 4 initially missed the mean limit under concurrent GPU load. An unchanged control also missed the limit against the original captures. Repeating the reference and candidate sequentially without other headless runs gave 0.04047 and 0.00469 mean error. The dry room was recaptured after only 87 timing samples returned. The image suite timings include competing sessions and should not be used for speed comparisons. The ablation table uses isolated runs.
