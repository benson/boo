# Room 1 on the M3 Air

Entry already awaits the close rig, dermis, figures and corners. Delaying those requests delays reveal. The next hall streams bytes only. Blinks and gaze change uniforms. The eight-second fidget uses decoded audio. None explains a scheduled stall at 7–10 s.

Warm draws could skip distinct meshes sharing a material and layout. They also missed the final water grid and the camera-specific index buffers allocated on first partial visibility. These now warm in idle slices before reveal. Moving views keep unchanged index prefixes. Hitch reports flag buffer allocations and writes of at least 64 KiB. Live simulation and animation still upload changes.

Balanced already draws opaque geometry once for refraction and the main view. HDR now uses discardable 24-bit depth after the final foreground pass. Planar also discards stencil. Narrow water strips reuse displaced vertices with the same triangles and winding. A 32-entry LRU model of the full 448 × 896 grid at stride one counted 465,696 misses versus 804,608 in row order. Actual Metal reuse is unknown. The index tables cost about 16 MiB of CPU memory on Balanced, plus earlier allocation of camera buffers. No shader, resolution or simulation changes.

## A/B on the Air

From the candidate checkout with Chrome, Playwright and Python Pillow available. Use the same pace probe on both sides. The six image pairs use the throttled Balanced proxy. Pace and title ablation are unthrottled.

```sh
export NODE_PATH="$HOME/Projects/tomebound/node_modules"
export P4_ROOT="$(mktemp -d)" ASYNC_FEEDBACK=1
mkdir "$P4_ROOT/base"
git archive main | tar -x -C "$P4_ROOT/base"
cp tools/pace.mjs "$P4_ROOT/base/tools/"
ln -s "$PWD/node_modules" "$P4_ROOT/base/node_modules"
measure_boo() {
  RATE=1 HITCHES=1 node tools/pace.mjs
  RATE=1 PLAIN=1 node tools/pace.mjs
  RATE=1 PERF=ablate WAIT=80 node tools/pace.mjs
  MAC=1 QUALITY=balanced BENCH=1 STUDY_MODE=steady \
    SHOTS="$P4_ROOT/p4-$1-balanced1" node tools/playthrough.mjs 1 2 6
}
(cd "$P4_ROOT/base" && measure_boo base)
measure_boo end
python3 -c 'from tools import perf4 as p; p.failures=[]; p.compare("balanced1"); assert not p.failures, p.failures'
```

Check median below 16.7 ms, p95, gaps above 40 ms and cold states. Repeat the live warm-cache walk with diagnostics for 15 s to check the original symptom. Image limits are 0.05 mean channel error and 0.2% of channels over eight per view. Air timings and pixel parity remain unverified.
