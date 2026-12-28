# Cold Smoke: handoff

A one-thumb snowboarding simulator for phone browsers. three.js 0.188, WebGPU first, WebGL 2 as fallback. No server, no accounts, no trackers.

Play: https://cold-smoke-gamma.vercel.app

## Run it

| | |
|---|---|
| Develop | `npm ci`, `npm run dev`, open the printed address. A phone on the same Wi-Fi can open it, but tilt, offline and sharing need https. |
| Build | `npm run build` writes `dist/`, a static site (about 7 MB including the whole mountain). Any https host works. |
| Requires | Node 22 |
| Test | `npm test` (physics, every zone on every snow, ghosts, daily drop; about a minute) |
| Rebuild the mountain | `npm run bake` (about 15 s) rewrites `public/mtn/` |
| Deploy | The Vercel project `cold-smoke` was deployed from this repository's branch `claude/project-thread-u532ns`. |

Useful address options: `?gl` forces WebGL 2, `?q=0`, `?q=1`, `?q=2` force low, medium or high graphics.

## Controls

| On snow | |
|---|---|
| Slide left or right | Edge angle, fully analog |
| Slide down | Crouch: faster, loads the board |
| Flick up | Pop |
| Drag hard across | Throw the board sideways |

| In the air | |
|---|---|
| Carve into the lip | Winds up a spin |
| Lean back or forward off the lip | Starts a flip |
| Hold | Grab and tuck, rotation speeds up. Swipe picks the grab |
| Let go | Open up and slow the spin |

After a crash, swipe left to rewind or tap to get up. While riding, a second finger swiped left rewinds and a second finger tap pauses. The pause mark appears only when your thumb is off the glass. Keyboard for testing: arrows, Space to pop, Shift to slide.

## Where things live

| Path | What |
|---|---|
| `src/sim/tuning.js` | **Every physics tuning value**, with comments: carving, snow types, air, landings, assists, boards, avalanches |
| `src/sim/rider.js` | The 120 Hz rider: edge, grip, flex, air, landings, crashes, rails |
| `src/sim/run.js` | One run: input log, 8 s rewind ring, snow wear and its undo, exact replay |
| `src/sim/slab.js` | Avalanches |
| `src/sim/layout.js`, `mountain.js` | Zones, starts, hidden places, snow lookup |
| `src/core/dmath.js` | Own sin, cos, atan and so on, so every phone gets identical results |
| `src/game/` | `game.js` (modes and loop), `input.js` (thumb), `camera.js`, `line.js` (Draw Your Line), `daily.js`, `ghost.js`, `replay.js` (automatic edit), `progress.js`, `store.js` |
| `src/world/` | `terrain.js` and its snow shader, `tracks.js`, `sky.js` and `atmo.js`, `props.js` (trees, rocks), `structures.js`, `spray.js`, `shadows.js`, `env.js` (light presets), `world.js` (quality tiers, final grade) |
| `src/rider/` | Skeleton, pose from physics, ragdoll, outfit per board |
| `src/audio/audio.js` | All sound and music, synthesised live |
| `src/ui/`, `src/main.js` | Words on screen, startup, resolution scaler, sharing |
| `src/sw.js` | Offline worker; the build fills in its file list |
| `tools/bake/` | Builds the mountain and rider data. `tools/telemetry.mjs` prints carve radii, cruise speeds and stops |
| `dev.html` | Test bench used for screenshots; not part of the build |

## Decisions I made

- **Deterministic physics.** Only basic arithmetic plus my own trig, with inputs rounded to small steps. The same inputs give the same run to the last bit. Ghost links store the path at reduced precision, not the inputs, so they survive later tuning changes.
- **Holding is grabbing.** Your thumb is normally down while riding, so leaving a lip with it down starts a grab. Let go to open up.
- **Full lean rides the limit.** With assists on, the board never asks for much more grip than the snow has, so full thumb travel is fast instead of a washout. Raw removes this.
- **Stalled riders never get stranded.** Nearly stopped with a thumb down, the rider scoots, and turns the nose downhill if facing up.
- **Start points open by reaching places.** Skies open by finishing runs, reaching the resort, surviving a storm or finding three hidden places. Boards open by reaching the Glades, the resort, or landing five tricks.
- **Storms** come every 6 to 9 finished runs, or on request from Notes. They wipe all tracks.
- **Avalanches** cannot happen on your first two runs. After that a loaded slope can really go on about 4 runs in 10, and only if you ride it hard. The first "whumpf" always comes at least 1.8 s before the crack, and the crack 1.5 s before it moves.
- **Daily Drop** rolls over at midnight UTC so it is the same for everyone. It uses clean snow, so your own tracks give no advantage.
- **The whole mountain downloads at once** (about 7 MB). It was small enough that streaming files would only add loading risk. Terrain, trees and rocks are still streamed to the GPU by distance.
- **Flow** takes about 20 seconds of clean carving to fill. A skid drains it and a crash drops it at once.
- **Line runs have no ghost link.** They start wherever you drew them; ghosts belong to the named starts and the Daily Drop.
- **Sound follows the iPhone's silent switch.** If you hear nothing, check that first.
- **Automatic quality** starts most phones on Medium and lowers resolution first, then spray and tree detail. Physics is never touched. High is in Settings.

## Finished

Riding, six snow types, four boards, tricks and grabs, crashes, rewind and markers, six zones, eight hidden places, rails, persistent tracks, storms, avalanches, Draw Your Line, ghosts by link or file, Daily Drop, automatic edit with video saving, five skies including storm and full moon, adaptive sound and music, first-run gestures, settings, offline play, landscape.

## Partly done

- **Performance on real phones is unmeasured.** The scaler and quality tiers are in, but 60 fps and the 15 minute heat target are goals, not results.
- **Glades light shafts** are only haze and long shadows, not true volumetric beams.
- **Tree brushing** gives sound and near-miss credit; branches do not bend or drop their snow.
- **The Old Resort lift** stands still: no moving cable or chairs.
- **Clothing** moves with a ripple and body springs, not a cloth simulation.
- **Board spin landings on rails** are simple: 50-50 and boardslide only.

## Missing

- Haptics on iPhone (Safari does not offer them).
- A pull request: the build branch is the only branch in the repository, so there is nothing to compare it against.
- Tracks older than about 40,000 segments drop off oldest first; their wear on the snow stays.

## What was tested

All testing was simulated, on a Linux machine with no graphics chip. **Nothing here has run on a real phone.**

| Check | Result |
|---|---|
| Automated tests | 56 of 56 pass: 48 zone and snow combinations, 3 physics, 5 sharing and replay. No falling through the ground, no broken numbers. Scripted riders do hit some trees and recover; the longest pause was 15 s |
| Same inputs, same run | Identical to the last bit, including rewinds |
| Ghost code | About 3,000 characters for a 150 s run, path accurate to 0.4 m |
| Live link, simulated touch, phone size | First launch, ride, crash, rewind, resume, finish, draw a line and ride it, ghost link opened and raced, tracks kept after closing, reopening offline |
| Local build, same method | Storm, Daily Drop, edit playback and video saving, settings, landscape, rotation while riding, second finger scrub and tap, cancelled touch, first-run gestures |
| Screenshots | Every zone at 390 x 844, two rounds. Fixed most visibly: rocks, cave ice, spray too dense, sun too bright, notched tracks |
| Work per frame | Under 0.5 ms of game code on this machine, about 21 draw calls and 350,000 triangles |

Could not test:

- Any iPhone or Android phone: frame rate, heat, battery, notch, home bar, home screen install.
- **WebGPU on a real screen.** I could only render it off screen, where it looked right. Everything interactive was checked in WebGL 2. If the picture is wrong or black, open the link with `?gl` on the end. The game also falls back by itself after a graphics error or two failed starts.
- Sound by ear. Levels were measured and no errors appeared, but nobody has listened to it.
- Tilt steering, vibration, the iPhone share sheet, and saving video from Safari.

## Check first on your phone

1. Does it hold a steady frame rate for a full run, and does the phone get hot after 15 minutes? If it struggles, try Settings, Graphics, low.
2. Does full thumb travel feel right for your hand? Sensitivity is in Settings; the base distance is `R` in `src/game/input.js`.
3. Is a flick up reliably a pop, and never an accidental one while crouching?
4. Sound after the first touch, on speaker and headphones.
5. Add it to the home screen, turn on flight mode, and open it again.
6. Save the edit once and check that the video lands in Photos or Files.

## Assets and licences

| Asset | Source | Licence |
|---|---|---|
| Fir twigs, bark (`branch.webp`, `bark.webp`) | Poly Haven, Fir Tree 01, https://polyhaven.com/a/fir_tree_01 | CC0 |
| Rock (`rock.webp`, `rock_n.webp`) | Poly Haven, Rock Face 03, https://polyhaven.com/a/rock_face_03 | CC0 |
| Planks | Poly Haven, Weathered Planks, https://polyhaven.com/a/weathered_planks | CC0 |
| Rust | Poly Haven, Rust Coarse 01, https://polyhaven.com/a/rust_coarse_01 | CC0 |
| Corrugated iron | Poly Haven, Corrugated Iron 02, https://polyhaven.com/a/corrugated_iron_02 | CC0 |
| Typeface | Barlow Condensed 500 and 600, via Fontsource | SIL Open Font License 1.1 (`public/font/OFL.txt`) |
| Engine | three.js 0.188 | MIT |

The mountain, snow, wind and cloud textures, snow on the branches, rider, structures, icon, sound and music are generated by code in this repository.
