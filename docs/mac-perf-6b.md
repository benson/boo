# Separating Air drift from a renderer regression

## Running the tests

Open the build in Chrome at `?perf=ab` (equivalently `?perf=ab&ab=cache`). Leave the tab visible on the title, without starting the game. Wait about two minutes for **A/B complete**, then choose **Copy report**. Repeat with `?perf=ab&ab=blit`. For comparable runs use the same window size and power settings and allow the laptop to return to its starting temperature. Keep both reports, including the individual block rows.

Each run uses the Balanced Room 1 entrance, with the same scripted time and 3.5 fluid substeps per rendered frame as the original ablation. The two modes change one thing each.

| Mode | A, shipped | B, control |
| --- | --- | --- |
| cache | Reuse the moving bank if the emitters stayed put | Refresh the moving row and repack the air tiles every frame, just as when a tray moves |
| blit | Blit colour and depth from the opaque room | Draw the old centre-sample copy shader over the same rectangle, including fragment depth |

## What the Air report establishes

The post-#65 Air baseline averaged 31.95 ms. Around the first water omission, controls took 21.66 and 21.12 ms with 90 and 89 direct updates. The later controls took 58.88 and 51.48 ms with zero direct updates. **All six rows still updated the underwater volume 90 times.** Direct counts describe the moving row and air refresh. The stationary row was already cached. These six windows alone cannot establish when the slowdown began. The second omission also cost more for many unrelated groups. There was little transfer backpressure (2 over 5,159 feedback submissions). Neither a temperature nor an ANGLE fallback was measured.

## Audit of the render targets

- The stationary and moving rows share one RGBA16F attachment. The writer uses only interpolated lamp parameters, no texture sampler. Its scissor preserves the stationary row. The derivative passes write separate half-float targets from the solver textures. The submerged batch samples those and the obstruction mask while drawing to the volume. The interface shader reads the direct target, slope and obstruction, also writing the volume. It never reads the volume. With reuse it draws only the zero-depth slice. On a refresh it also copies the two packed air tiles. The volume is unbound before the room and water sample it.
- The sixteen-sampler room material reads packed air from the volume, independent of the attached room framebuffer. Neither the direct target nor the volume regenerates mipmaps. The separate obstruction mask has mipmaps and refreshes on changes to the occluders. The gradient caches keep their own resolution and halo. No shader tries to filter a texture while rendering to it.
- The opaque draw and refraction copy have distinct colour and depth objects. The blit binds HDR for reading and the normalized refraction target for drawing, then rebinds the read target to refraction. The room returns to HDR before sampling the copy. Colour crosses RGBA16F to RGBA8, with nearest depth between matching 24-bit single-sample attachments. This can require conversion on a driver. A GL binding trace cannot tell whether Metal implements it as a draw. That copy runs regardless of the moving bank.
- Water, capillary and long-wave resolves alternate distinct inputs and outputs. Reusing the continuation shader changes the impulse loop, not the ping-pong order. An unchanged boundary mask is a sampled data texture only.

Development builds with `?perf` track framebuffer attachments and texture units, inspect active samplers once per linked program, and check draw calls and self-blits. Inactive sampler bindings and an unbound framebuffer retaining a texture are legal. The guard doesn't issue synchronous GL state queries on each draw. Its JS overhead is excluded from production. No application feedback hazard was found. No speculative extra copies, flushes or barriers were added to play.

## Interpreting an A/B run

Each block discards 20 rAF intervals and measures 60. The experiment alternates A and B for about 120 seconds and finishes on a whole pair. Hidden interruptions discard partial blocks. Calibration runs outside those intervals. A fixed 1024 × 1024 off-screen shader runs a dependent arithmetic chain per pixel. A priming draw and an asynchronously polled fence drain the preceding queue. Eight additive draws are then timed as a batch through a second fence. Each draw took about 1 ms on the RTX 4090. The measurement includes submission, scheduling and fence latency. It avoids summing unreliable pass timestamps. It measures a constant workload, not temperature or bandwidth directly.

The report compares the first and last quarters by median. If calibration slows by over 20% and game time by over 15%, that supports general slowdown. Heat and competing work can both do this. A feature gap compares each B to the average of the surrounding A blocks, rejecting trios with more than 15% calibration spread. For cache comparisons A must reuse at least 54 of 60 times and B must refresh all 60. With at least four comparable trios, an A penalty over 10% by median and over 5% in at least three quarters of them flags a feature regression. These are practical thresholds for a large effect. Both signals can coexist. Lack of either is inconclusive, particularly under vsync or changing CPU load.

## Local evidence

Headless Chrome, RTX 4090, ANGLE D3D11, WebGPU feedback, DPR 2, 1556 × 1083 CSS and 1167 × 812 internal. Each run used the development guard. A negative gap favours A.

| Mode | Blocks | A median | B median | Matched gap | Comparable trios | Calibration drift | Frame drift |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cache | 576 | 2.44 ms | 2.46 ms | −0.7% | 278 | −1.3% | −1.4% |
| Blit | 566 | 2.50 ms | 2.51 ms | −0.5% | 282 | −1.3% | −2.5% |

Neither local run reproduces the Air slowdown. Across both runs the guard checked 20,491,084 draws and 73,652 blits. Both controls matched the shipped pixels exactly in frozen entrance and downward views. The Air cause remains open until there is a Metal comparison.

To reproduce locally, run `node tools/ablate.mjs` with `AB=cache` or `AB=blit` and `ASYNC_FEEDBACK=1`. Add `AB_DIFF=1` for the frozen A/B image check instead of the timed run. Use `CHECK_FEEDBACK=1` on `node tools/playthrough.mjs` to enable and verify the development guard through the route.
