# LOADSTONE - nothing floats: raise stone spans that must carry a loaded mule across the gorge, certified by a beacon

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/dtai93/voxel-twist-fb/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/dtai93/voxel-twist-fb/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

LOADSTONE is a first-person voxel expedition in a mountain valley split by a wide chasm: mine, forge
girders, build a bridge and carry five heartstones to the beacon tower on the far side. The twist is
load — nothing floats, because every block must hold its own weight — and the load lens paints your
span green where it holds and red where it is about to fall.

## Play

```sh
node serve.ts
```

Open http://localhost:8080 in a desktop browser. Add `?seed=7` for exactly the valley the screenshots
show; without it every run gets a fresh seed.

Controls: click to lock the pointer, WASD to walk, Space to jump, left click to mine, right click to
place, `E` to take a heartstone, work the forge or deliver at the beacon, `F` to send the proof-load
mule across your bridge, `1`–`7` to pick a block (stone, timber, girder, keystone, scaffold, flag,
lantern), `T` for the load lens, `Q` to peek, `M` to mute the synthesised sound, `R` to restart.

A keystone seated between two stones locks the arch around it; scaffold timber holds for twenty
seconds and then drops away. The title screen offers a daily seed (`D`) and shows the generated name
of the valley; the four `screenshots/` are real renders (`node tools/shoot.mjs`).

A bridge failure gets one tight, slow-motion shot of the tearing span with a count of the blocks that
fell, and a lost run ends on a fail card that shows the span that broke, block by block, beside the
reason, the grade and the score. Winning prints a short Span Code (`LS-7-SPAN13-H4`) on the stamp,
the HUD and the card, next to a six-still trail of the run and a stability sparkline of the deck you
built; `?span=LS-7-SPAN13-H4` returns to that valley.

## v3 polish

- **Cover:** one split story frame — a certified span glowing green with the stone mule, beside a failing span glowing red with its blocks falling.
- **Lens:** an “Add one pier” before/after inset and a small in-world held / working / will-fall legend beside the bridge.
- **Collapse:** the WEAK POINT plate now sits on the breaking joint instead of floating in the sky.
- **Victory:** a brighter right side and the lit beacon tower throwing light rays, with a size up on the score table.
- **Docs:** [`docs/DESIGN.md`](docs/DESIGN.md) explains the load-path solver, proof load, span code and stability lens in one line each.

## Hand in

```sh
# macOS / Linux / Git Bash
MAKEFUN_OUTPUT_DIR=out node main.ts

# Windows PowerShell
$env:MAKEFUN_OUTPUT_DIR="out"; node main.ts
```

The hand-in copies `game/` and `screenshots/` into the output directory and writes `dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=57606m4t&utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash rewards</sub>
