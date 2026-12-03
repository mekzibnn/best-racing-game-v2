# Slipstream GP

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/mekzibnn/best-racing-game-v2/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/mekzibnn/best-racing-game-v2/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

**Tuck in. Charge up. Burn them on the straight. Two street circuits. Four hand-built GT cars. One named mechanic that wins races: SLIPSTREAM BOOST.**

Tuck behind a rival to charge your boost meter, then hold **Shift** and burn it down the straight — with tyre smoke, speed lines and a field of view that stretches as you go faster. Every lap changes the race: lap 1 is clean air, lap 2 doubles boost charging in the slipstream, and the final lap doubles boost power while the rivals push 3% harder — and the sun sets as you race, morning sun to golden hour to dusk. Every corner has a name on the HUD, every lap splits into S1/S2/S3, the rival ahead tells you how they brake into the next corner, and the harbour circuit races past containers, cranes and a cargo ship.

## What you get

- **2 circuits** — Apex Street GP (5.891 km, 16 named corners, traced from the Silverstone centreline) and Harbor Loop (2.828 km, 8 named corners along the harbour front, with water, docks, container stacks, gantry cranes and a cargo ship). Pick either on the title screen.
- **Slipstream Boost** — a named, numbered mechanic on the HUD: the meter charges while you race, twice as fast tucked behind a rival, and spending it adds up to +16 m/s on the final lap.
- **Lap gimmicks + 3 skies** — CLEAN AIR (+25% charge) → SLIPSTREAM SURGE (2× charge) → FINAL LAP (boost power ×2, rivals push). Shown in the HUD and as a banner every lap; the sun sets as you race, morning sun to golden hour to dusk.
- **Sector splits + named corners + rival tips** — S1/S2/S3 best sectors in the HUD and on the results screen; the next corner's name and distance to its apex on the HUD (T5 · ANCHOR — 180 m); and the rival ahead tells you how they brake into it (TIP · STORM BRAKES LATE INTO T1 — RUN DEEP).
- **Content catalogue on screen** — the cover and the results screen show what the game holds: 2 circuits, 4 GT cars, 24 named corners, 3 sectors, 3 lap gimmicks, 3 laps with 3 skies.
- **Live gaps** — the standings panel names every rival and shows the live gap to the leader, in seconds, from the exact same numbers as the results table.
- **4 GT cars modelled from scratch in Blender** — Falcon GT #7, Azure R #12, Volt S #23, Storm T #44, each a different silhouette (low-slung sprinter, long-tail GT, short wedge, wide-body shark nose), with glass canopies, GT wings, race numbers and liveries.
- **Real results screen** — full standings table with best lap per car and time/gap to the winner; the total time is exactly the sum of the lap times, everywhere it appears.
- **3D HD chase-cam racing** — three.js r160 vendored (no CDN), C1 chase / C2 cockpit with a turning steering wheel / C3 far, urban street circuit with barriers, towers, street lights, trees and grandstands, procedural engine sound.

## Play

Serve `game/` locally (no build step) and open it in desktop Chrome:

```sh
node serve.ts          # http://localhost:8080
```

| Key | Action |
| --- | --- |
| W / Up | Accelerate |
| S / Down | Brake / reverse |
| A D / Left Right | Steer |
| Space | Handbrake |
| Shift | Slipstream boost |
| C | Switch camera (chase / cockpit / far) |
| R | Restart race |
| P / Esc | Pause |
| M | Mute |

Pick your car and circuit with the mouse on the title screen, then race 3 laps against 3 AI rivals. The HUD shows lap, position, speed, lap times, live gaps and a track map. Finish first to win.

## Build

`main.ts` copies `game/` and `screenshots/` to the output directory and writes `dossier.json`:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

Deterministic: the world is built from one seeded RNG, so the same seed always produces the same game.
