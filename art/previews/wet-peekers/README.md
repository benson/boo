# Lap Pool · behind the lane floats

| View | Before | After |
| --- | --- | --- |
| Full frame, 1920 × 1080 | [Peripheral](peripheral-before.webm) | [Peripheral](peripheral-after.webm) |
| Detail, 704 × 396 | [Close](close-before.webm) | [Close](close-after.webm) |

The camera turns toward the bather at 1.13 s. Follow the lower edge of the reflected window after the cap disappears. The close views are fixed native-resolution crops from the full frames, preserving the peripheral trigger and the same camera movement. Each clip lasts 3.6 s at 30 fps.

![Lap Pool at 0.83, 1.27 and 1.53 seconds. Before on top, after below.](compare.png)

## Repeat the encounter

Run with Playwright available to Node. The probe fixes the reaction time and the random encounter roll. The game still checks angle, distance and occlusion and advances water at the usual fixed timestep.

~~~powershell
$env:PEEKS = '1'
$env:QUALITY = 'high'
$env:STUDY_MODE = 'wet-check'
node tools/playthrough.mjs 2
$env:STUDY_MODE = 'wet'
$env:SHOTS = 'art/turnstiles/build/lap-pool'
node tools/playthrough.mjs 2
~~~

The first command measures the encounter without encoding frames. It checks for idle particle zones, carried film and a post-dive wake above the pre-encounter baseline 75 cm away. The second records the same sequence. Use `STUDY_MODE=sites` across all rooms to check visibility.
