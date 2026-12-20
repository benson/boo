# ABYSSAL and the Dry Room

**Keep the spectral sea for the ending. Keep the existing interactive solver indoors.** The door frames a long, low view of the water under a very large eye. The old foreground reflected the body in almost unbroken horizontal streaks. A broader range of wave directions breaks up that reflection, and the body now intersects the moving surface. The cost is a small increase in GPU time in this scene.

I read the supplied local source of [ABYSSAL](https://github.com/Token-Gremlin/natural-disasters) as text. I did not install its dependencies or run it. The comparison of algorithms below comes from source inspection. The measurements compare two versions of **boo**. See the [MIT notice](../THIRD_PARTY.md).

## Ocean decisions

| Technique | What I found | Decision for boo |
| --- | --- | --- |
| Spectrum | The previous `src/ocean.js` evaluated 12 fixed directions for the normal, three for geometry, and added a clamped pool slope outside the pool domain. ABYSSAL’s `src/ocean/OceanFFT.js` combines directional wave systems in three bands. Its default tile lengths of 4099, 389 and 41.3 m accommodate storm seas. | Use three shorter, non-harmonic tiles. Model one modest wind sea. Keep a fixed seed and absolute time, so turning or changing frame rate never moves the phase origin. |
| Compression and foam | ABYSSAL transforms eight real fields. Its whitewater uses the horizontal Jacobian, steepness, decay history and procedural breakup. | Compute the Jacobian from centred differences of the displaced positions. Integrate production and decay in material coordinates on the longer two bands. No decorative noise or foam on the shortest ripples. This approximates air entrainment, with no individual bubble dynamics offshore. |
| Mesh | ABYSSAL projects camera rays onto a curved Earth, with special treatment for disasters. The old mesh in boo was a stretched 240 × 320 plane fixed to the room. | Project 288 × 216 cells onto a sea-level tangent plane, padding the frustum for displacement. Concentrate rows toward the horizon. Intersect at rest before displacement to avoid jumping between roots at grazing incidence. The wave data stays in world metres. Ignore planetary curvature at this doorway. |
| Roughness | ABYSSAL uses both footprint axes, a geometric mean and a wind-based estimate of missing slope variance. The old shader used the larger axis alone. | Filter slope and squared slope over the same footprint with mipmaps and up to 4× anisotropy. Estimate missing variance as the second moment minus the square of the mean. Sum independent bands and use twice the RMS slope for the width of the reflection. The reflection itself still uses the virtual camera and isotropic mip levels. |
| Air | ABYSSAL’s `src/sky/Atmosphere.js` integrates sunlight and multiple scattering through lookup tables. The old ending faded the body by distance and left the sea clear. | Integrate Beer–Lambert transmission through a homogeneous haze with a linear increase in extinction above 14 m. A uniform overcast sky supplies in-scattered light. Split reflected paths at mean sea level so haze between the camera and water is counted once. No moving sun, clouds or atmosphere LUT required. The underwater Jerlov coefficients are unchanged. |

### Scale and limits

The art direction is a cold, quiet ocean. I chose a significant wave height of 0.56 m and peak period of 4.4 s, putting the deep-water peak near 30 m. These are scene choices. They are not observations of a real sea.

- `src/sea-state.js` samples a directional JONSWAP spectrum with a peak enhancement of 3.3 and converts angular frequency to energy per wave-vector cell. The three 128² tiles span 211, 26.7 and 3.37 m. The cutoffs keep at least three samples per wavelength. Their disjoint annuli prevent duplicate energy. Normalizing the seeded amplitudes sets four times the elevation standard deviation to the chosen significant height.
- `src/offshore.js` evolves a conjugate pair per bin with deep-water dispersion. All bands share one atlas and one set of draws. One phase pass, seven inverse FFT stages per axis and one three-output resolve add 16 draws. Pack height and the two horizontal displacements in two complex signals. A single RGBA32F seed, two RGBA16F transform targets and two sets of three mipmapped RGBA16F maps use about 2.5 MiB before driver overhead. The resolves alternate history targets to avoid copying foam. Allocate and warm these only when entering the Dry Room.
- `src/horizon.js` samples all three bands for shading and fades unresolved geometric displacements with grid spacing. The projected mesh redistributes vertices as the camera turns. Small interpolation differences are expected. Anisotropy depends on driver support.
- The direct view depth-tests the moving waves against the hide. The reflected view still clips at mean sea level, so tiny reflected troughs can be missing near the contact line. A planar image cannot reconstruct hidden geometry behind a crest. The spectrum describes free waves with horizontal orbital displacement. It does not model the creature forcing a second open-ocean hydrodynamic simulation. Pools retain their obstacle-aware solver, particle coupling, buoyancy and swimmer interaction.

## Performance review

| Reference path | What might transfer | Decision |
| --- | --- | --- |
| `core/Quality.js` | Consider both elapsed time and frame count when closing a sample window. ABYSSAL uses 24 frames or 400 ms with a minimum of four samples. It uses the median for catastrophic slowdown and can skip tiers. | Useful idea for a future responsiveness study. Its continuous scale changes down to 0.5 and tier drops change the image. A busy laptop could also trigger them. Keep boo’s existing hysteresis and manual settings. |
| `core/GpuProfiler.js` | Collect disjoint-aware timers without waiting and limit outstanding queries. | boo already polls, reuses queries and reports CPU, GPU and WebGPU costs separately. The reference drops older pending queries per label. That can bias a slow-device comparison. Keep the current profiler. |
| `sky/Atmosphere.js`, `ocean/OceanFFT.js` | Cache expensive invariant data. Static transmittance and multiscattering tables are rebuilt on medium changes. FFT butterfly indices and weights are precomputed. | Precompute initial amplitudes, pairs and the input permutation once. No per-frame noise generation or copy of the previous foam field. At this size stage indices need only integer operations. An extra lookup table for the twiddles would need benchmarking on Metal. Keep analytic fog and the existing indoor lighting tables. |
| `sky/Clouds.js`, `post/PostFX.js` | Low-resolution clouds with reprojected history, a downsampled bloom chain and half-resolution bokeh spread cost over fewer pixels. | No equivalent cloud or depth-of-field workload here. Half-resolution indoor optics would change highlights and silhouettes. History rejection is particularly visible through refracting waves. No indoor change. |

No renderer-wide optimization met the unchanged-image requirement in this review. There is no M3 measurement for this revision.

## Evidence

| Seconds since the door began opening | Parent | This branch |
| --- | --- | --- |
| 8, looking down | [Before](../art/previews/ocean-abyssal/13-before-sea.webp) | [After](../art/previews/ocean-abyssal/13-after-sea.webp) |
| 10.8, facing the eye | [Before](../art/previews/ocean-abyssal/13-before-rise.webp) | [After](../art/previews/ocean-abyssal/13-after-rise.webp) |
| 13, epilogue camera | [Before](../art/previews/ocean-abyssal/13-before-final.webp) | [After](../art/previews/ocean-abyssal/13-after-final.webp) |

At 1920 × 1080 High on the RTX 4090 in headless Chrome, 100 timed frames at the epilogue pose gave these results. The Ocean timer includes the virtual view and main ocean draw. This is a visual improvement with a measurable cost, not a speedup.

| Metric | Parent 5cd1885 | Spectral sea |
| --- | ---: | ---: |
| Mean Ocean GPU ms | 0.188 | 0.250 |
| Whole-frame draw calls | 26 | 42 |
| Whole-frame triangles | 1,188,815 | 1,159,663 |

The measured timings are single-run means, sensitive to other GPU work. The small draws may cost more on a tile-based GPU. None are submitted in rooms 1–12.

The headless ending check reads GPU displacement in all three bands and compares height and both horizontal components at four grid points per band against a direct sum of the initial travelling waves. Maximum component errors were 0.88, 0.18 and 0.022 mm respectively, rounded up. Foam was sparse at this wind strength. At 13 s the mean foam fractions on the two longer bands were about 0.000001 and 0.000046, with zero on the shortest. Most visible white streaks are reflections of bright sky. A frozen 0.18 radian turn reduced the mean absolute difference in the foreground to 6.3% of the unshifted error when comparing corresponding world rays. This checks the projected geometry and shading together.

Balanced returned the same displacement samples and a reprojection error ratio of 7.6%.

All 24 indoor image pairs passed the existing #60 thresholds at 1080p High. Across entry and ceiling views in rooms 1–12, the worst mean absolute RGB error was 0.0081 on the 0–255 scale and at most 0.0102% of channels changed by more than eight levels. The baseline uses #60’s saved desktop High images, including its final Lap Pool rerun.

### Reproduction

With Chrome and Playwright available to the existing harness, run `node tools/playthrough.mjs 13` with `ENDING=1`, `QUALITY=high`, `STUDY_MODE=after` and `SHOTS=art/previews/ocean-abyssal`. For the baseline, copy the two harness files `tools/ending.mjs` and `tools/playthrough.mjs` to a checkout of the parent and switch the label to `before`. The parent has no spectral data to probe. Both use the same poses, step at 1/60 s, capture before timing, and drain pending GPU queries. The readbacks are confined to the test harness. Run the regular Lap Pool world-lock suite with `WORLD_LOCK=1` and the route with `COLD=route` in separate runs without `ENDING`.
