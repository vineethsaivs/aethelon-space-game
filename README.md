# AETHELON — Drift of the Dying Stars

A cinematic 3D space game that runs entirely in the browser. You pilot the last
Aethelon-class scout through a galaxy whose stars are going out: drop into a
collapsing system, fly a weighty 6DOF ship through volumetric nebulae past a dying
star and a ringed gas giant, dogfight scavenger drones and gunships, dive a
wormhole to a black-hole system, refit with salvage, and bring down a capital ship
with destructible turrets. Built with Three.js + TypeScript + Vite, custom GLSL,
and the Web Audio API. Everything is procedural; there are no paid or downloaded
art assets.

## Run it

```
npm install
npm run dev
```

Open the local URL it prints (defaults to http://localhost:5173/). Click **BEGIN
THE DRIFT**.

Production build and preview:

```
npm run build && npm run preview
```

Requires Node 18+ and a WebGL2-capable browser (Chrome, Edge, Safari, Firefox).

## Controls

| Action | Input |
| --- | --- |
| Aim / fly | Mouse (the ship eases toward the flight cursor) |
| Fire plasma | Left mouse |
| Lock + fire missiles | Hold right mouse to lock, release to fire a salvo |
| Throttle up / down | W / S |
| Boost | Shift |
| Brake | Space or Ctrl |
| Roll | A / D |
| Pause | Esc |
| Toggle HUD | H |
| Restart (on death / win) | R |
| FPS overlay | F3 |
| Debug panel | backtick (`) |

(Also: O completes the current objective and M jumps into the wormhole, handy if
you ever want to skip ahead.)

## The run

Drop-in cinematic → free flight → waves of combat tied to the system objective →
clear the sector → fly to the wormhole → **warp** to the next system → spend
salvage at the **Refit** screen → harder system → capital-ship boss → win, or a
stylish death summary. Score chains a combo multiplier; the high score persists in
localStorage.

Two fully distinct systems ship:

- **Emberfall** — a dying red giant bleeding god-rays, a banded gas giant with
  self-shadowing rings, warm amber palette. Defend, then reach the wormhole.
- **The Maw** — a black hole with gravitational lensing and a glowing accretion
  disk, cold blue-violet palette. Destroy the scavenger capital ship.

## The look

HDR linear pipeline with ACES tone mapping and correct color management, a
procedural IBL environment so the hull reflects the nebula, and a tuned post chain:
volumetric god-rays from the star, selective HDR bloom on emissives only,
anamorphic streaks, screen-space black-hole lensing, a per-system color grade,
vignette, film grain, chromatic aberration, and FXAA. Every celestial body is a
custom shader (raymarched-feel nebula, plasma sun, banded gas giant, black hole,
wormhole). Motion is spring-driven throughout: the ship banks into turns like a
jet, the chase camera trails with feed-forward lag and trauma shake, and
explosions are choreographed multi-stage set pieces.

## Quality presets

**Cinematic / High / Performance**, chosen automatically at startup from a GPU
probe and overridable in Settings. Performance trims god-rays, streaks, shadows,
and particle/asteroid counts and caps resolution scaling; Cinematic turns
everything up.

## Project map

- `src/core/` — fixed-timestep loop, input, springs, easing, pooling, RNG, time.
- `src/render/` — renderer, the PostFX chain, the spring chase camera, IBL, GPU probe.
- `src/world/` — data-driven systems + every celestial set piece shader.
- `src/entities/` — ship, enemies, capital + turrets, projectiles, particles, explosions, shields.
- `src/gameplay/` — combat system, progression/upgrades.
- `src/audio/` — procedural Web Audio (SFX, engine, music).
- `src/ui/` — HUD and all menus.
- `src/config/` — every tunable (flight, combat, visuals, systems).
- `docs/` — the design bible, visual target, animation spec, shader cookbook,
  architecture, phase plan, backlog, and definition of done.
- `BUILD_JOURNAL.md` — the timestamped build log and the Morning Report.

## Credits

All visuals, audio, and meshes are generated procedurally in code. See
`CREDITS.md`. Built with [Three.js](https://threejs.org), Vite, TypeScript, and
lil-gui.
