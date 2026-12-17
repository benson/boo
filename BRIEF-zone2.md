# Task: level select, then Zone 2 (Plant), then Zone 3 (Deep End)

Benson: "build some more levels and give me an easy way to move quickly between the levels." He is not reviewing between steps: make sensible calls from DESIGN.md and everything below, and keep going.

## 1. Level select (do this first, its own PR, small)

For fast testing:
- URL parameter: `?room=2-1` (any room id) starts there; also `?room=2` for a zone's first room.
- Hotkeys while playing: `]` next room, `[` previous room, and `L` (or the pause menu) opens a room list to click any room. Number keys in that list jump directly.
- A "Rooms" list on the title screen and in the pause menu (Esc).
- Show the current room id small in a corner while level select is in use.
- Keep it on in production builds for now (Benson tests on bensonperry.com/boo); make it easy to hide later with one flag.
- Tests for the room parameter and next/previous.

## 2. Zone 2: Plant (rooms 2-1 to 2-4), own PR

Follow DESIGN.md "Zone 2: Plant" for layout, what each room teaches and its horror beat, adapted to the decisions made since the doc was written:
- **Everything floats over the same endless ocean** with the same kilometre-scale whale/octopus creature far below (Zone 1's ocean and creature are shared). No floors anywhere; structures end a short way below the waterline.
- **Tone:** liminal and backrooms, not nightmare. Zone 2 is the pool's machinery: low concrete and tile tunnels, pipes, catwalks, buzzing tubes (at most one subtly flickering per room), faded pink and lavender signs. Moodier and more enclosed than Zone 1, but not dark, grimy horror. Water green-grey to teal, light shafts into the depth.
- **Stare rule v1 as merged:** looking down at your feet is safe; staring at the creature is the danger. Do not design rooms that require looking up to platform (Benson finds that unfun). Mirrors in 2-3 and 2-4 are optional aids and spooky set dressing, not the only way to aim.
- **Build from the approved asset kit** (`art/kit/`, `public/kit/`, 52 pieces, all approved by Benson) wherever pieces fit: pipes and service spines as beams, drop grilles, pump circuit platforms, lockers, benches, overflow channels, paging horns, tube lights, signage, etc. Add new pieces in the same style where the kit lacks something (filter tanks, a 30 m drain shaft ring), and add them to the kit manifest and gallery.
- Use the current jump (1.25 m high, 4.1 m running). Every room must be completable; extend the automated route tests to cover each new room.
- Stare limit 4 s for Zone 2 (per DESIGN.md). CP2 at the start of 2-1.
- Connect 1-4's exit into 2-1, and 2-4's exit to Zone 3's entrance.

## 3. Zone 3: Deep End (rooms 3-1 to 3-4), own PR, after Zone 2

Same approach, following DESIGN.md "Zone 3". Light mainly from below the surface, dimmer than Zone 2 but still liminal and readable, not pitch-black nightmare. 3-1's mirrored ceiling shows the creature closer than it looks from above, as eerie set dressing, but aiming by looking up must not be required. Stare limits 2.5 s, then 1.5 s in 3-4. Then the ending's dry room with one last door, if time allows.

## Rules

- Nothing may touch Benson's screen: Blender only with `-b`, browser tests headless only, no computer-use or GUI/input automation.
- Do not touch audio files (a separate sound pass runs elsewhere).
- Keep tests passing, 60 fps on a desktop GPU, each room's download under ~25 MB.
- For each PR: branch from up-to-date main, commit in logical steps, push, open a PR with in-game screenshots of every new room (1920x1080) in `art/previews/zone2/` or `art/previews/zone3/`. Do not merge; I will review and merge.
- Do not commit codex-run*.log.
