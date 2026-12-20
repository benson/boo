# M3 Air workload, round 6

## What we measured

Benson measured **25.97 ms** on the Air after #64. We still need a Metal run to know how close this gets to 16.7 ms. The two local tests both use an RTX 4090, Windows Chrome and ANGLE D3D11. The proxy slows the CPU 4×. It cannot reproduce the GPU, unified memory or thermal limits of the Air.

Reference `43df7a8`, Balanced, 1556 × 1083 CSS, DPR 2, 1167 × 812 internal, 448 × 732 water cells. Both builds used WebGPU feedback and averaged 3.5 fluid substeps per frame. To reproduce, run `node tools/ablate.mjs` with `ASYNC_FEEDBACK=1`, then repeat with `MAC=1`. Use Playwright and Chrome and leave the GPU free. The coverage estimate runs after timing stops.

Each value below the frame row is a change in milliseconds when omitting one group, averaged over two sweeps with adjacent control blocks. Each block discards 30 frames and measures 90 rAF intervals. Small negative savings and sign changes are noise. The groups overlap and their deltas cannot be added. We use no sum of Metal timestamps.

| Measurement | M3 before | Desktop before | Desktop after | Proxy before | Proxy after |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Frame** | **25.97** | **2.45** | **2.33** | **12.59** | **12.43** |
| Light atlas | 7.37 | 0.08 | 0.04 | 0.16 | 0.21 |
| Room + refraction | 6.99 | 0.57 | 0.52 | 2.88 | 2.84 |
| Water + foam | 4.31 | 0.61 | 0.49 | 2.66 | 2.28 |
| Feedback + gaze | 2.08 | 0.28 | 0.33 | 1.32 | 2.25 |
| Puddles | 1.76 | 0.13 | 0.15 | 0.69 | 0.87 |
| Planar | 1.58 | 0.54 | 0.48 | 2.84 | 2.46 |
| Thin film + swell | 1.21 | 0.16 | 0.21 | 0.77 | 1.33 |
| Ocean + sediment | 0.70 | 0.13 | 0.10 | 0.70 | 0.27 |
| Post | 0.33 | -0.01 | 0.01 | 0.03 | -0.42 |
| Shadow | 0.32 | 0.08 | 0.08 | 0.04 | 0.01 |
| Upscale | 0.05 | 0.00 | 0.00 | -0.20 | -0.24 |

The proxy's atlas pair was +0.63 / −0.32 before and +0.33 / +0.10 after. Neither that result nor the small change in total time establishes an Air speedup. For a live check open `?perf=ablate` in Chrome, keep the tab visible on the title until “Ablation complete”, then use **Copy report**. Compare the baseline and both control pairs. The report now includes tick counts, mask uploads and lighting refreshes around both water omissions.

## Why 2,000 triangles can be expensive

The room has 40 emitters, including 9 on moving supports. The previous renderer issued instanced quads with additive blending, one footprint per emitter per slice. The mesh count hides how often a fragment reads the water under the overlapping beams. There is no full-screen draw per lamp. Each pixel of the volume represents incident intensity, two components of the light direction moment and focused energy. The room also samples the air layers when integrating haze.

Each slice is 224 × 366. The old RGBA16F target was 896 × 1830, with 8 air and 12 underwater slices. #64 could reuse a volume on multiple renders of the **same** simulation state. The Air experiment advances one or two ticks every frame. Every tick changes the source slope and curvature. Even on a completely stationary camera the 40 × 12 submerged footprints had to be lit again. Mounted lights also caused repeated redraws of stationary sources sharing the same air regions.

- The new direct cache packs eight air intensities into two RGBA tiles and the unoccluded interface into a third. Its permanent row survives until a room or size change. A second row updates for moving mounts and the failing bank in 3-3. Four heights in one fetch also let the room integrate haze with one bilinear lookup per step except across the middle interval.
- At zero depth, refraction has zero lateral reach. All emitters see the same local occlusion and focus. We factor them out of the light sum, applying them once over 81,984 texels. Deeper down, each light sees a different surface point. The remaining 40 × 11 footprints still use individual paths in one draw. Those slices keep their original pitch and depth spacing. The sampled volume is now 896 × 1464, including packed air. This avoids a seventeenth fragment sampler on the tiled room material.
- Both slope fields now use linearly filterable half-float targets. The long-wave derivative and curvature cache is 450 × 734 RGBA16F. Short waves use a separate 1034 × 1687 RG16F cache. Each includes a one-cell halo to preserve samples across clamped boundaries. Finite differences and bilinear interpolation commute at the original sample spacing. Resampling the capillaries onto the coarse grid would violate that condition.
- Scanning the final projected footprints at pixel centres gives about 351,008 contributions at the interface and 7,613,851 below it. With float-linear available the old path took nine taps per long-wave derivative, one filtered derivative per contribution and four ripple taps per deeper contribution. That is roughly **41.4 million water texture lookups** per update. The new path takes nine taps per long-wave derivative, four per short-wave derivative, one filtered read at each interface texel and two per deeper contribution, about **25.3 million**. Without float-linear the previous shader repeated the nine-tap stencil for every contribution. We cannot tell from the Air report which path it used. These are workload estimates excluding shadow reads, cache hits and writes. There is no hardware trace isolating the 7.37 ms.
- This trades about 5.65 MB of extra render-target storage in room 1 for fewer overlapping samples, including the second cache row and the smaller output. It does not change a solver texture.

## Refraction

On Balanced the 283k triangles under Refraction are the opaque room itself. The main view keeps its colour and depth and only draws foreground layers afterwards. We replaced the full-screen fragment pass writing depth with a single colour and depth framebuffer blit. This keeps the normalized sampling format and avoids sampling an attached texture. High still needs a centre sample separate from the multisampled room, and 1-3 has interleaved transparent jets.

The transfer or separate capture covers the projected water bounds plus the full 1.2 m refracted path, the 6.13 m screen reflection search and a bilinear apron. Near the surface, including at the entrance, this can require the whole frame. Detached fluid sheets, windows, mirrors and wet views keep full coverage. A peeker outside the crop can request complete depth. Rays outside the screen keep the existing open-water and reflection fallbacks. There is no second off-screen copy of the room.

Only the independent above-water transmission draw can omit the analytic rectangle lights. It keeps baked illumination, wet response, volume light and caustics. The shared room and secondary cameras retain full lighting. Eight paired High views looking straight down over ladders in 1-1 and 1-2 measured at most 0.0052 mean RGB change and 0.0157% of channels changing by more than eight levels.

## The inconsistent water runs

On the Air the water omissions measured −0.64 and +9.26 ms. The old experiment froze the surface revision on an omission. That could also skip the lighting update when the fixtures had settled. We now preserve the scheduled invalidation even with frozen water textures. In the new proxy run both omissions had 90 atlas refreshes. The first had 90 direct updates and the second had zero. The four controls submitted 157 or 158 ticks in 90 frames, at most two per frame. Their mask upload counts were 66, 8, 0 and 4. Their impulse counts were 2, 1, 0 and 1.

The old path submitted a 1,311,744-byte obstacle texture every active frame even if the encoded mask was identical. The new comparison includes old and new extents and all four bytes, including velocities. This saved 282 of 360 uploads in the proxy controls. When no impulse or wave-machine clock needs the first-step shader, both half steps use the existing loop-free program. The grid, timesteps, momentum exchange, capillaries and MPM are unchanged.

Desktop water pairs went from 0.57 / 0.66 to 0.51 / 0.48 ms and proxy pairs from 2.46 / 2.86 to 2.44 / 2.12 ms. A development run also had a negative first pair. There is no evidence of a scheduled reseed. The counters expose a measurement confound and a redundant upload. They do not establish that GC, driver scheduling or any one of those effects caused the entire Air outlier.

## Image checks

All 64 pairs passed the existing `tools/perf4.py` limits of 0.05 mean RGB levels and 0.2% of channels differing by more than eight levels. Each comparison uses fixed and ceiling views, with the same WebGPU feedback path on both builds.

| Profile | Rooms | Pairs | Worst mean RGB | Largest fraction above 8 |
| --- | --- | ---: | ---: | ---: |
| High, 1080p | All | 26 | 0.02032 | 0.0331% |
| Balanced, 1080p | All | 26 | 0.01587 | 0.0301% |
| High, proxy | 1-1, 1-2, 2-2 | 6 | 0.01890 | 0.0121% |
| Balanced, proxy | 1-1, 1-2, 2-2 | 6 | 0.01627 | 0.0064% |

The first High Dry Room reference returned 99 of 100 timing samples. Recapturing this room alone still lost GPU queries. We spaced out both Dry Room comparison runs by an extra 12 ms per frame, with identical simulation steps and images taken at the same step. All profiles then returned 100 samples. The ablations above used the unmodified cadence. Image capture times include waiting for queries and other tooling, so they are excluded from speed estimates.
