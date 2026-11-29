# Gravity Yard — a physics sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/karyawan-001/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/karyawan-001/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)


Build it. Break it. A 2D physics sandbox that runs offline in a desktop browser
from static files — no network, no build step, no library.

## Play

Serve `game/` with any static server (or `node serve.ts`) and open
`http://localhost:8080` in desktop Chrome. Keyboard + mouse.

| Tool | Key | What it does |
| --- | --- | --- |
| Plank | 1 | Drag to draw a beam. Endpoints snap to nearby joints, so trusses hold. |
| Crate | 2 | Click to drop a crate. |
| Ball | 3 | Click to drop a bouncy ball. |
| Wheel | 4 | Click to drop a wheel. |
| Rope | 5 | Drag from point to point to tie a rope (pulls only). |
| Wrecker | 6 | Click to hang a wrecking ball from the ceiling, then swing it. |
| Grab | 7 | Drag parts around. |
| Erase | 8 | Click a part to remove it. |

| Action | Key |
| --- | --- |
| Rain balls | Space |
| Quake | E |
| Wind | W (toggles direction) |
| Gravity on/off | G |
| Presets: tower / bridge / car | T / B / V |
| Clear yard | C |
| Pause | P |
| Drive the car | A / D (hold) |

## What is in the yard

- A hand-written Verlet physics engine (`game/src/physics.js`): points, distance
  sticks that snap when overstretched, circle collisions with real bounce
  (balls rebound ~67 px from a 300 px drop; resting contacts don't jitter),
  point-vs-plank collisions so balls rest on beams, and ground friction.
  Sticks report their stress, so a beam about to snap flashes red.
- Three presets: a plank truss **tower**, a **suspension bridge** (deck hung by
  ropes from fixed anchors, balls roll across it), and a **car** (crate chassis,
  two wheels, rigid axles, motor drive with A/D — D drives right, A left;
  the metal wheel frames and axles are tough enough to survive their own motor).
- The renderer draws joint bolts on truss joints, spokes on wheels, cross-braces
  on crates and ground ticks, and flashes stressed beams red with a dashed outline.
- Chaos: wrecking ball, quake, wind, gravity toggle, ball rain.
- Score: parts built + sticks broken + balls dropped; best score is kept in
  localStorage and shown in the HUD. Beams within 10% of snapping flash red
  with a "BEAMS STRESSED" warning.

## Screenshots

Real renders of the game's own code in Chrome (`?shot=…&seed=1`, see `shots.json`):

1. `1-start.jpg` — title over the standing tower preset.
2. `2-motion.jpg` — balls and a wheel rolling on the suspension bridge.
3. `3-collapse.jpg` — the tower toppling under the wrecker + quake.
4. `4-build.jpg` — the car parked, intact, next to a player-built truss tower.

## Hand in

`main.ts` (Node 22, stdlib only) copies `game/` and `screenshots/` to `/output`
and writes `/output/dossier.json` with `buildDossier` from
`vendor/makefun-game.ts` (kit copy, unchanged):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Licence

MIT — see `LICENSE`.

<sub>Entered on [make.fun](https://make.fun/?ref=7n7dapse&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
