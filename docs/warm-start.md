# Cold startup

Open `?perf` and use **Copy report** to compare machines. First frame measures navigation start to submission of the first complete room image. Reveal measures navigation start to the start of the fade, after the GPU fence. The report retains the five longest animation-frame gaps in the first 60 seconds after the initial reveal. It excludes hidden tabs and loading intervals. Late links include the program number, room and time since that reveal. The counter stays active beyond 60 seconds.

## Cold Chrome measurements

Windows, RTX 4090, 1920 × 1080 High, headless Chrome with GPU acceleration, vsync and frame limits disabled, local Vite assets, `?perf` on both builds. Each trial started with a disposable browser profile, cleared Chromium GPU caches inside it and shader disk caching disabled. OS and driver caches were left alone. These are local startup measurements. Mac GPU times and network transfer times still need a measurement on the Air.

| Build | First frame (ms) | Reveal (ms) | Worst visible gap (ms) | Late links |
| --- | ---: | ---: | ---: | ---: |
| #58, run 1 | 25,590 | 25,591 | 432.5 | 21 |
| #58, run 2 | 25,968 | 25,969 | 453.3 | 21 |
| #58, run 3 | 27,628 | 27,629 | 448.1 | 21 |
| Warm, run 1 | 9,452 | 9,494 | 15.2 | 0 |
| Warm, run 2 | 9,264 | 9,305 | 26.6 | 0 |
| Warm, run 3 | 9,473 | 9,523 | 28.9 | 0 |

The independent observer times the first unscissored canvas draw, the title becoming ready, and animation-frame intervals across the title, 50 standing frames and 110 frames of a two-metre plunge. Loading fades are excluded from gaps. This short test isolates the first use of the fluid and underwater paths. The full route harness batches simulation frames, captures images and pauses transitions, so use it for coverage only. Each warm sample linked 144 WebGL programs by reveal. The parent linked 70 by the end of the sample, including 21 during visible play.

## What runs under the loading screen

- Fetch the room, both creature meshes, skin, dressing and corner figures. Decode before enumerating material variants. Budget source uploads at roughly 4 MiB or 2 ms per frame, yielding between textures. A single large lightmap can exceed the budget. The current assets have no KTX2 transcode stage.
- Queue shader links for actual scene and effect materials, including hidden meshes, both light counts, the room probe, mirrored views, underwater and dry post-processing and Balanced reconstruction. Three r181's `WebGLProgram.isReady()` polls `COMPLETION_STATUS_KHR` when available. Without the extension WebGL offers no equivalent readiness query and first use can still block behind the loading screen.
- Submit small draws with matching colour formats, sample counts and attachment counts. Scratch targets isolate simulation history. Display shaders draw through a 4 × 4 scissor on the hidden canvas for the correct output colour space. Run one isolated workgroup of each asynchronously created WebGPU kernel with empty particle slots, then wait on the queue. The existing spray fallback remains available without WebGPU.
- The bar tracks completed tasks, uploads, links and draws within weighted stages. Poll a final WebGL fence with a zero timeout before fading in. Ignore loading and the first three seconds of each reveal for Auto.
- Keep one upcoming room at low fetch priority, cancelling superseded requests and respecting Save-Data. Defer unpacking and uploading it until the transition. This avoids a competing decode during play at the cost of more work behind the next fade.

The front-loaded creature detail and dressing add about 10 MB to the first room's transfer on the packed build. A slow network can therefore take longer to reach the title. The previous title could appear before these assets arrived.

## Reproduce

Use the existing Playwright setup with Chrome and a writable temporary directory. Choose a separate `SHOTS` folder per run to retain the raw `cold.json` logs. These commands are for PowerShell.

```powershell
$env:QUALITY = 'high'
$env:COLD = 'sample'
node tools/playthrough.mjs
$env:COLD = 'matrix'
node tools/playthrough.mjs
$env:COLD = 'route'
node tools/playthrough.mjs
```

`matrix` switches Balanced, Low and High and turns through four views in each room. `route` exercises the title, plunge, grab, dive, climb, peripheral peeker, all thirteen routes and credits. Both check for early link-status access and late links. For a historical comparison copy the two harness files into a clean checkout of `200834a` and set `REFERENCE=1` for the sample to allow recording its late links.
