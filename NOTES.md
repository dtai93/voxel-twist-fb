# LOADSTONE — build notes

A first-person 3D voxel sandbox for make.fun's "Make Minecraft (with a twist!)" bounty.
Twist, on every player-facing screen: **"Nothing floats: every block must hold its own weight."**

Session S1 built the playable foundation. S2 added the twist simulation: the stability field, the load
lens, collapsing debris, tremors and damage. S3 turned it into an expedition with a beginning, a
middle and an end: five heartstones, finite blocks, a forge, three hearts, game-over and victory
screens, a restart, a compass, and a bot that proves the valley can actually be won. S4 (this session)
is the v1 art and submission pass: four judge-facing renders, the bounty README, a checked and
deterministic hand-in, and a local script for the judge's static gates.

Read this file and `AGENT.md` first in any later session.

## Run it

- Play: `node serve.ts` then open http://localhost:8080 (seed random; `?seed=7` fixes it).
- Screenshots: `node tools/shoot.mjs title lens collapse victory` — writes `screenshots/1-title.jpg` etc.
  A single scene can be re-shot (`node tools/shoot.mjs lens`); the filename comes from the scene, not
  the argument order.
- Browser smoke test: `node tools/smoke.mjs` (plays the goal loop headlessly through real key/mouse events).
- Simulation tests: `node --test "tests/**/*.test.mjs"` (plain Node, no browser, no three.js).
- Simulation probe: `node tools/probe-stability.mjs 7` (solve timings, span budgets, collapse frame cost).
- Gate self-check: `node tools/gate-check.mjs` (symlinks, file cap, URLs, imports, one import map).
- Hand in: `rm -rf out && mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`, then check `out/dossier.json`.
- Bounty README: `README.md` is the official make.fun template filled in; its three badge lines are
  kept verbatim.

Controls: click to lock the pointer, WASD walk, Shift sprint, Space jump, mouse look, left click mine,
right click place, **E take a heartstone / use the forge / deliver at the beacon**, 1–5 or wheel pick a
block, **T toggle the load lens, Q hold to peek**, **R restart the whole run** (from any screen).

## The run

The valley is split by a chasm. The beacon tower stands on the far plateau; five heartstones are
scattered around it:

1. **The ruined tower** on the start plateau — walk in, press E. Teaches reach and the pack.
2. **An ember cave** under the start plateau — teaches mining and ore.
3. **A chasm ledge** halfway down the wall — the first build that has to hang over air.
4. **A deep seam** in a far-side cave — the first find that needs a real crossing.
5. **The far plateau** — within sight of the beacon, so the last stone is a short walk.

Each find must be carried to the beacon and handed over with E. Every delivery lights one ring, raises
the tremor pressure (bigger decay scale, shorter quiet between quakes) and adds 250 to the score.
Deliver all five to win.

The pack is finite: start with 18 stone, 8 timber, 6 girders, 2 wayflags and 2 lanterns. Mining natural
grass/dirt/stone gives stone, bark/timber gives timber, ember ore gives **iron**, and lanterns come back
whole. Player-laid blocks are recovered when mined. The forge beside the spawn turns **1 iron into 2
girders** (walk up, press E); that is the only source of girders, so ore is the real bottleneck.

Three hearts. A heart is lost to a chasm fall (drop below y 7.4 near the chasm, or y 0.5 anywhere), a
debris hit, or a collapse that buries you; the player respawns at the last checkpoint (spawn, or the
beacon once it is reached). At zero hearts the run ends with a reason, the score, and the best score
(localStorage `loadstone.best`, in try/catch — no cookies). `R` rebuilds the whole expedition in the
same valley, from any screen, including the title.

## Architecture map (all under `game/`; plain static ES modules, no build step)

- `index.html` — canvas, HUD markup (objective card, compass, hearts, score, find pips, hotbar counts,
  interaction prompt, stability bar, lens legend, tremor banner, toast/tips), all screen cards, styles,
  one import map (`three` → `./vendor/three.module.min.js`), boot-error banner. No network.
- `vendor/three.module.min.js` — three.js r160 (MIT), vendored; `vendor/THREE-LICENSE.txt` beside it.
  Never edit either.
- `src/main.js` — boot, phases (title / playing / paused / won / lost), fixed 1/60 s loop, title
  fly-over camera, mining/placing against the pack, stability recompute, collapse → debris/effects/HUD,
  tremor refresh, damage and hearts, E interaction (collect / forge / deliver), void-fall check,
  beacon rings, compass/objective HUD, best-score storage, restart, shot staging entry.
- `src/shots.js` — deterministic `?shot=title|lens|collapse|gameover|victory` staging. `title` frames
  the valley from above with the huge menu card; `lens` stands on a three-wide girder walk whose
  timbers fail over open air, lens on and a red ghost verdict; `collapse` folds a timber derrick into
  dust mid-tremor with a held damage vignette; `gameover` fills the card from a real lost run;
  `victory` builds a stone-masonry bridge (one broad segmental arch with a stepped soffit, lanterns
  tracing the ring) beside the lit beacon and shows the real breakdown. Only title/lens/collapse/
  victory are handed in.
- `src/sim/rng.js` — seeded PRNG, helpers `int/range/between/chance/pick/fork`.
- `src/sim/noise.js` — hand-written value noise (`noise2`, `noise3`, `fbm2`, `fbm3`, `ridge2`).
- `src/sim/blocks.js` — 15 block kinds now, including the goal set: `HEARTSTONE=12` (glow, unmineable,
  mass 300), `FORGE=13`, `FLAG=14` (wayflag). `PLACEABLE_KINDS = [STONE, TIMBER, GIRDER, FLAG, LANTERN]`
  is the five-slot palette; `IRON` is a pack key, never a block.
- `src/sim/world.js` — 96×64×96 `Uint8Array` voxel storage, get/set, `natural` flag per voxel, chunk
  dirty tracking, bounds rules.
- `src/sim/worldgen.js` — deterministic valley: mountains, levelled plateaus, V-walled chasm with ore
  and crystal seams, caves, ore veins, lantern clusters, trees, beacon tower, spawn cairn.
- `src/sim/stability.js` — **the twist.** A `Uint8Array` stability field 0..100, bedrock and y=0
  anchored, per-kind/per-direction decay budgets. Balance that makes bridges possible: girder side
  decay is 5 (a 13-block span survives), natural terrain decays 0 below so generated land is one
  monolith, and the **vertical (`below`) decay is not multiplied by the tremor scale** — a quake shakes
  long spans sideways but never weakens the column holding them up. Solved with a bucket (Dial) flood,
  plus incremental `recomputeStability` for edits. Exports `predictStability`, `stabilityLabel`,
  `stabilityVerdict`, `pruneUnsupported`.
- `src/sim/collapse.js` — unsupported blocks become debris in budgeted steps (220/step); debris gravity,
  player damage, rubble that only settles where it holds; events carry `natural` so a death reads
  "Struck by falling debris" or "Crushed by your own bridge".
- `src/sim/tremors.js` — quake schedule (first at 50 s, interval shrinks toward 18 s, 8 s quiet floor),
  plus `setPressure(level)` from deliveries: `scale = peak + pressure * 0.08` (max 2.6) and shorter
  quiet. `force()`/`calm()` for shots and tests.
- `src/sim/inventory.js` — finite stock (`STARTING_STOCK`), `add/spend/count`, mining yields
  (`NATURAL_YIELDS`), recovery of player blocks, `forgeGirders()` (1 iron → 2 girders), and the
  hotbar row builder.
- `src/sim/heartstones.js` — deterministic site planning (ruined tower on a levelled 5×5 footprint with
  a doorway and a broken corner; cave, ledge, far cave, far plateau), forge placement, reach checks
  (`COLLECT_RANGE` 3.4, `DELIVER_RANGE` 5.5, `FORGE_RANGE` 3.4), `collectHeartstone`, `atBeacon`,
  `atForge`, `nextObjective` (nearest uncollected find, else the beacon), `siteSummary`.
- `src/sim/run.js` — the expedition: 3 hearts, `DEATH_REASONS`, collect/deliver counters, elapsed time,
  longest span, blocks placed/mined, checkpoint, `loseHeart`, `score` (delivery 250, collect 40, block
  2, second 3, span block 15, heart lost −120), `scoreBreakdown`, `objectiveText`, `gameOverSummary`.
- `src/sim/span.js` — `longestSurvivingSpan`: the longest contiguous run of player-laid
  STONE/TIMBER/GIRDER/FLAG with air beneath, along both horizontal axes; `spanLabel`. Measured at the
  end of every tremor and at the win, so it only counts spans the valley let stand.
- `src/sim/raycast.js` — voxel DDA (`raycastVoxel`), returns the hit cell and entered face.
- `src/sim/player.js` — AABB body, gravity, swept collision, walk/sprint/jump, eye position, look
  direction, respawn helpers (hearts live in `run.js` now).
- `src/render/chunk-mesher.js` — procedural canvas atlas (nearest-filtered, **5 columns / 18 tiles**,
  including heartstone, forge, forge_top, flag and flag_top), 16³ chunk meshing with hidden-face
  culling, vertex AO, face shading, depth jitter, opaque / glass / glow groups, incremental rebuilds.
- `src/render/scene.js` — renderer, camera, gradient sky dome with sun glow, fog, and four lights
  (hemisphere, sun, a warm west counter-light, and a soft south bounce so shaded south-facing stone
  does not go black).
- `src/render/stability-lens.js` — per-chunk tint overlay (subtle when safe, strong red when failing),
  incremental with a 6 ms/frame budget, nearest chunks first; ghost box and projected verdict label.
- `src/render/beacon.js` — the five rings and the light column; `setDelivered(n)` lights rings in order
  and grows the column; `update(t, tremor)` for the pulse.
- `src/render/effects.js` — instanced debris mesh, dust points, camera shake, rumble hook.
- `src/ui/hud.js` — crosshair, mining meter, hotbar with live counts (dimmed at zero), objective card,
  compass, hearts, score, find pips, interaction prompt, toasts, tips, stability readout and verdict,
  lens legend, tremor banner, damage flash and a held-vignette hook for staged shots;
  `setMode('playing'|'paused'|'title'|'won'|'lost'|'shot')` hides the in-game furniture on menus.
- `src/ui/compass.js` — `createCompass` (a strip that rotates a marker to the target bearing) and
  `bearingToTarget(player, target)`.
- `src/ui/screens.js` — title, pause, game-over and victory cards, the pointer-lock refusal note, the
  controls list, and the score tables; every card carries the twist sentence.
- `src/input/controls.js` — pointer lock, mouse look, movement, mine/place, hotbar keys,
  `onToggleLens` (T), `isPeeking()` (Q), `onInteract` (E), `takeRestart()` (R), `onLockRefused`.
- `tests/` — `helpers.mjs` builds worlds; `stability.test.mjs` covers the load rule; `run.test.mjs`
  covers inventory, hearts and scoring, the five sites, compass, collection, span measurement, tremor
  pressure, and the naive-bot win.
- `tools/` — development only, never shipped: `cdp.mjs`, `shoot.mjs`, `smoke.mjs`,
  `probe-stability.mjs`, `probe-world.mjs`, and `gate-check.mjs` (the judge's static gates).
- `main.ts` — the deterministic hand-in: checks `game/index.html` and 3–4 screenshots (each under
  240 KiB), clears stale copies in the output directory, copies `game/` and `screenshots/`, and writes
  `dossier.json` with the vendored builder.
- `README.md` — the bounty template filled in (badges verbatim, two-sentence description, play and
  dossier commands).

Pure simulation modules (`src/sim/*`) import no three.js and touch no DOM or browser globals, so the
tests and probes run them in Node — including the winning bot.

## Feature checklist

Done (S1):
- [x] three.js r160 vendored + import map; 96×64×96 voxel world, deterministic seed-7 world.
- [x] Valley, chasm, plateaus, beacon tower, trees, caves, ore, glowing crystals.
- [x] Chunked meshing with culling, procedural atlas, vertex AO/shading, glass and glow groups.
- [x] First-person movement, pointer lock, gravity, AABB collision.
- [x] Mining and placing (reach, collision, self-overlap guard), hotbar, crosshair, title/pause.
- [x] Incremental remeshing from world dirty tracking.
- [x] Deterministic shot scenes and a 1280×800 JPEG harness under 240 KB.
- [x] `main.ts` hand-in writes `out/dossier.json`.

Done (S2, the twist):
- [x] Stability field + per-kind/per-direction decay budgets; bedrock/ground anchors; monolithic
      natural terrain; span budgets for player builds.
- [x] Full bucket-queue solve and incremental recompute on every mine/place; loose generated stones are
      pruned at boot so the world starts with nothing floating.
- [x] Cascading collapse into gravity-driven debris, rubble that only settles where it holds.
- [x] Tremors on a shrinking schedule, HUD banner, stronger decay while active.
- [x] Stability lens (T toggle, Q peek): per-chunk tint, ghost box, projected verdict label.
- [x] HUD stability readout, lens legend, damage flash.
- [x] Shot scenes `lens` and `collapse`; acceptance tests, probe, browser smoke test.

Done (S3, the expedition):
- [x] Five deterministic heartstone sites on real rock (ruined tower, cave, chasm ledge, far cave, far
      plateau) plus a forge by the spawn; each find is a real voxel, unmineable, glowing.
- [x] Finite pack with counts on the hotbar; mining yields, ore → iron, forge → girders.
- [x] E interaction: collect, forge, deliver; prompts and toasts for each.
- [x] Three hearts, death reasons, checkpoint respawn, chasm-fall detection.
- [x] Beacon display: five rings and a column that light up per delivery.
- [x] Compass and objective card: nearest uncollected find, then the beacon.
- [x] Tremor pressure that rises with each delivery.
- [x] Score, score breakdown, best score in localStorage (try/catch), run timer.
- [x] Title (real fly-over), pause with controls, game-over and victory screens, pointer-lock fallback.
- [x] R restarts the whole run from any screen in the same valley.
- [x] Shot scenes `title`, `lens` (alias `play`), `collapse`, `gameover`, `victory`; four hand-in
      screenshots at the time, art-directed again in S4.
- [x] Naive-bot Node test that mines, forges, bridges the chasm, takes five finds and wins.
- [x] Browser smoke test driving the real key/mouse path through the whole loop.

Done (S4, v1 art and submission):
- [x] Four judge-facing renders (`1-title`, `2-lens`, `3-collapse`, `4-victory`): a huge LOADSTONE
      title over the real fly-over, a first-person lens build with a red ghost verdict, a held damage
      vignette under a tremor, and a lit stone arch bridge with the victory breakdown.
- [x] Styled the projected lens label (it was unstyled and clipped), widened the lens span, added a
      south bounce light, and fixed screenshot filenames so single-scene re-shoots stay in order.
- [x] Bounty README from the official template, badges unchanged.
- [x] `main.ts` input checks, stale-output cleanup, and a verified byte-identical repeat hand-in.
- [x] `tools/gate-check.mjs`: no symlinks, 28 files, no external references from our code, every
      import resolves inside `game/`, exactly one import map.

Todo (next sessions):
- [ ] Sounds (generated with WebAudio), mining particles, block-drop animation.
- [ ] Save/undo and a run-history screen; a real difficulty curve beyond the naive bot.
- [ ] Faster tremor re-solve (the ~70 ms hitch) and a cheaper lens on large edits.
- [ ] Mobile/touch controls (desktop browser is the target today).

## Balance and design notes

- **Why bridges work now.** S2's girder side decay of 8 made any span longer than about 9 blocks fall
  on its own; the chasm is 13 wide. Girder side decay is now 5, and the vertical decay term is not
  scaled by tremors, so a column never shakes itself apart from underneath. A 13-girder deck at y=27
  passes both a calm solve and a late-run tremor solve (`scale 2.2 + 0.4`) with zero unsupported cells.
- **Tremor pressure** adds `0.08 × delivered` to the peak decay scale (cap 2.6) and shortens the quiet
  window (floor 8 s). The fifth delivery therefore has to be carried over a bridge that has already
  survived four stronger quakes — the twist gets harder exactly as the goal gets closer.
- **Scoring** rewards the twist itself: every surviving bridge block is worth 15, more than seven times
  a placed block, so a long span that stands is the best thing a run can do. Lost hearts cost 120.
- **The pack** starts at 18 stone / 8 timber / 6 girders: enough to learn the rules and fail once, not
  enough to bridge the chasm. One ore is worth exactly one girders-pair, so the crossing is paid for by
  mining, not by hoarding the starting stock.
- **The bot is deliberately naive**: it knows the sites and teleports its feet between them, but every
  world edit, load solve, inventory spend and run transition is the real module. It proves the valley is
  winnable under the real rules; it does not prove it is walkable. That is what the smoke test and a
  human are for.

## Known bugs / limitations

- A tremor forces a full stability re-solve (~70 ms), a visible hitch at the first tremor and after
  collapse bursts. The incremental path is fine for mining/placing.
- The lens tints chunks within a 40-block radius and rebuilds on a 6 ms/frame budget, so distant or
  just-edited terrain can lag a frame or two behind the truth.
- Debris is capped at 480 instances; larger collapses recycle old debris, so dust trails can look
  thinner than the amount that actually fell.
- `pruneUnsupported` deletes loose generated stones at boot (26 in seed 7), so the terrain is slightly
  different from raw `worldgen` output.
- An "arch" is simulated as stepped voxels with filled spandrels, not a true curved arch.
- No auto step-up: a one-block ledge needs a jump.
- Vendored three.js carries an XHTML namespace constant and a deprecation-warning link containing
  `http(s)://`. Neither is fetched; the namespace cannot be rewritten without editing the library.
  `gate-check.mjs` reports them as notes and still fails on any external reference from our code.
- The staged victory bridge is world geometry built by the shot code, not the player's actual span;
  it is there to frame the win, and the score card's longest-span number is still the run's own.
- The bot has no pathfinding — it teleports to sites and builds a straight deck. A human route over the
  ledge and down into the far cave is not machine-verified.
- Pointer-lock refusal (headless, or after Esc) shows the fallback note; the smoke test drives the pause
  overlay rather than a real lock. The fallback note itself is not exercised headlessly.
- Audio deferred; no shadows/SSAO; no mobile/touch controls.

## QA log

S1:
- `node tools/probe-world.mjs 7` — generation 76–84 ms; spawn (22.5, 31, 48.5) on solid grass; chasm
  profile and far rim as designed; drop test settles at y≈31.01.
- `node tools/smoke.mjs` — walk, mining, 152 chunk rebuilds after edits, placing, gravity.
- `node tools/shoot.mjs title play depth` — three real renders, 1280×800, ≤ 240 KB.
- `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` — `out/dossier.json` (14 sources, 3 images).
- Constraints: one import map, no remote URLs in `game/`, `src/sim/*` free of three.js/DOM,
  `vendor/makefun-game.ts` untouched.

S2:
- `node --test "tests/**/*.test.mjs"` — 8/8: pillar stands; 12-block timber cantilever falls; girder
  cantilever holds; stepped arch holds where a flat slab fails; mining a column drops everything above;
  generated terrain is one monolith; solve is deterministic; labels map ranges.
- `node tools/probe-stability.mjs 7` — calm full solve 93.5 ms (284k visits), tremor-scale solve 70.6 ms,
  zero unsupported after `pruneUnsupported` (26 pruned), timber span fell at 18 blocks, worst collapse
  frame 2.21 ms.
- `node tools/smoke.mjs` — 18/18 checks, including "nothing floats at boot", lens 21,609 tinted faces,
  6.5 ms lens frame, a placed floating block falls, tremor banner with decay scale 2.2.
- Four shots (title 226.0, lens 190.6, collapse 229.4, depth 192.0 KiB), reviewed by eye.

S3:
- `node --test "tests/**/*.test.mjs"` — 16/16: 8 load-rule tests plus 8 goal-loop tests (finite pack and
  forge economy; three hearts and scoring; exactly five finds on real rock; compass to nearest find then
  beacon; reach-based collection; span measured over air; pressure climbing per delivery; **naive bot
  mines, forges a 13-girder deck at y=27, takes all five finds and lights the beacon**).
- `node tools/smoke.mjs` — 32/32 checks through the real page: title and twist line, five finds and the
  forge present, mining and placing decrement/increment the pack, hotbar counts, lens 21,813 faces in
  6.8 ms, E collects / forges / delivers, tremor scale 2.28 after deliveries, three chasm falls end the
  run with the reason on the game-over card, and R restarts with a fresh pack, hearts and unlit beacon.
- `node tools/shoot.mjs title play gameover victory` — four real renders, each exactly 1280×800 and under
  240 KB (title 235.5, play 199.3, gameover 182.2, victory 138.7 KiB). Reviewed by eye: title shows the
  gorge, ruins and forge from above under the menu card; play is a side-on girder span with the lens
  legend; gameover puts the "Fell into the chasm" card over the gap with two rings lit; victory shows the
  five-ring breakdown card with the lit tower to its right.
- `rm -rf out && mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` — `out/dossier.json` written
  (schema makefun/dossier/v1, 4 images, sources covering the new modules and `tests/run.test.mjs`).
- Constraint checks re-run: one import map, no external references from our code, no CDN, `@import`
  or `url()` in `game/`, `src/sim/*` imports no three.js and touches no DOM, `vendor/makefun-game.ts`
  unmodified.

S4 (this session):
- `node tools/shoot.mjs title lens collapse victory` — four real renders, exactly 1280×800 and under
  240 KB (title 217.7, lens 186.8, collapse 204.2, victory 174.0 KiB). Reviewed by eye at full size: the
  title is ~148 px and stays legible shrunk to 768×480; the lens frame shows the three-wide span, the
  green-to-red tip, the red ghost label, hearts 2, finds 2/5, the tremor countdown, objective and
  crosshair; collapse has debris, dust, the TREMOR banner, one heart and a clear red vignette; victory
  has the lit beacon, the lantern-traced stone arch and the breakdown with "Press R to play again".
- `node --test "tests/**/*.test.mjs"` — 16/16 again after the S4 render and lens-tint changes.
- `node tools/smoke.mjs` — 32/32 again; no page exceptions, forge, collect, deliver, tremor, falls,
  game over and restart all still pass.
- `node tools/gate-check.mjs` — pass: `game/` 28 files, 0 symlinks, 1 import map entry, every import
  resolves inside `game/`, no network API or external URL in our code. One note: vendored three.js has
  two non-fetching URL strings (XHTML namespace, deprecation link).
- `rm -rf out && mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` twice — every output file
  matches byte for byte (`diff` of sha256 lists empty); `dossier.json` is schema makefun/dossier/v1,
  4 images, cover 0, 163,792 text bytes (under the 163,840 cap).
- README checked against the fetched template: title, three badge lines verbatim, two-sentence
  description, `node serve.ts` + localhost:8080, and the dossier command.
- Constraints: `vendor/makefun-game.ts` untouched; `main.ts` deterministic and copy-only; screenshots
  are unedited harness captures.

## Next steps

1. Kill the tremor hitch: spread a full re-solve over frames, or make the scale pass incremental.
2. Add generated mining/placing/collapse sounds and mining particles; refresh the shots with them.
3. Give the run a difficulty beyond the naive bot: a seventh find, moving hazard, or a second beacon
   that demands a longer span — then extend the bot test to cover it.
