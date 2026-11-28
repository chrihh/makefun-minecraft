[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/chrihh/makefun-minecraft/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/chrihh/makefun-minecraft/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

# Upfall Isles

A small voxel sandbox in the sky: two floating islands, eight buried crystals, and a
gravity switch that lets you walk on the ceiling. Probe a pond-side hill, mine a crystal
out of the rock, then press `G` and fall upward to the island hanging over your head.

Everything is static files — one HTML page, a handful of ES modules, and a vendored copy of
three.js. No build step, no network requests at runtime, no image or audio files: the block
textures are drawn into a canvas atlas at load, and every sound is synthesized with WebAudio.

## The twist

Press `G` and gravity turns over. The camera rolls 180° while you fall *up* into the gap
between the isles and land on the underside isle's downward-facing ground, under its
dangling trees. Movement, jumping, mining and placing all keep working while inverted, and
the sky and fog cool from daylight blue to a cold night tint so the state is unmistakable.
Press `G` again to fall back down to the top isle.

## How to play

Six sky crystals are buried across the two isles — three in each. Mine the block they are
hidden in to collect it; the HUD counts them (`Crystals 0/6`). A faint cyan glint shows
through rock where a buried crystal sits, so you can hunt without strip-mining. Mine all six
to win: "The isles are whole again", with your time and a Play Again button. Fall off the
isles entirely and you respawn on the top island (upright).

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | move |
| Mouse | look (pointer lock) |
| `Space` | jump |
| Left click | mine the highlighted block |
| Right click | place the selected block |
| `1` – `6` | choose block: grass, dirt, stone, planks, log, leaves |
| `G` | flip gravity |
| `R` | restart the run |
| `Esc` | pause (click to resume) |

## How it is built

- `game/index.html` — the page, HUD and title/pause/win overlays; loads the vendored
  `three.min.js` with a classic script tag, then `src/main.js` as a module.
- `game/src/config.js` — shared constants: the voxel volume, block ids and properties,
  atlas tile numbering, sky palettes, physics tuning, crystal count.
- `game/src/random.js` — mulberry32 plus value-noise and fbm helpers.
- `game/src/textures.js` — the procedural 16×16-per-tile canvas atlas (nearest filtering).
- `game/src/world.js` — the voxel store and seeded generation of both isles: noisy rims,
  hills, sand-rimmed pond, eight trees per isle (hanging below the underside isle), three
  buried crystals per isle, and a safe spawn.
- `game/src/mesher.js` — merged indexed geometry per isle with hidden-face culling, atlas
  UVs, baked per-face shade, and a separate translucent water mesh.
- `game/src/player.js` — AABB collision stepped per axis, gravity that points either way,
  a 0.6 s camera roll on flip, kill-plane respawn, and a voxel-traversal raycast for the
  block you look at plus the cell to place into.
- `game/src/input.js` — keyboard state, pointer lock, mouse look, and mining/placing callbacks.
- `game/src/sound.js` — tiny WebAudio synth: mine, place, flip, crystal, win.
- `game/src/shots.js` — `?shot=start|play|playflip|end&seed=N` screenshot staging.
- `game/src/main.js` — wires the scene, sky, lights, meshes, HUD, screens and loop together;
  rebuilds only the edited isle's mesh after a block change.

The world is one `Uint8Array`; each isle is meshed separately so a mined or placed block
costs one island rebuild, not the whole world.

## Run it

```sh
node serve.ts            # http://localhost:8080
```

Screenshot scenes, which skip pointer lock and set `window.__shotReady` once rendered:

```
http://localhost:8080/?shot=start&seed=7
http://localhost:8080/?shot=play&seed=7
http://localhost:8080/?shot=playflip&seed=7
http://localhost:8080/?shot=end&seed=7
```

Hand in (copies `game/` and `screenshots/`, writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
