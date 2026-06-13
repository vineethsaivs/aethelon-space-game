# DESIGN — AETHELON: Drift of the Dying Stars (locked)

Distilled and locked from `docs/01-DESIGN-BIBLE.md`. Decisions are made; this file
is the contract for the build. Tunables live in `src/config/`.

## North star
A browser space game whose first 60 seconds make a person say "how is this
running in a browser?" Cinematic, high-end, awe-and-melancholy. A visual showcase
first, a game second. Three wow pillars, in order: (1) lighting + post, (2)
animation + camera, (3) particle + shader spectacle.

## Pitch
You pilot the last Aethelon-class scout through a galaxy whose stars are dying.
Each run is a flight through a collapsing system: drop in, admire, fight scavenger
drones / gunships / a capital ship, complete an objective, dive a wormhole to a
more spectacular system, upgrade with salvage, repeat until victory or death.

## Core loop (must be fully playable)
Drop-in cinematic -> free flight through set pieces -> waves of combat tied to an
objective -> set-piece hazard -> wormhole warp (highlight) -> upgrade beat ->
harder system -> capital-ship climax -> win or stylish death summary -> instant
restart. Target run length 8-15 min.

## Systems (ship at least 2, aim for 3)
- **I — Emberfall:** swollen dying red giant, warm amber/crimson, drifting embers,
  banded gas giant + bright rings, sparse asteroid belt. Calm, awe-first, tutorial
  combat. Objective: defend a stranded light-ark for N waves, then reach the
  wormhole. Hazard: solar-flare pulse.
- **II — The Maw:** black hole with gravitational lensing, cold blue-violet, dense
  tumbling asteroid funnel, derelicts, a capital-ship mini-boss with destructible
  turrets. Objective: destroy the capital ship (turrets then core). Hazard:
  gravity current pulling the player.
- **III — Last Light (stretch):** pristine blue-white living star, aurora nebula,
  full boss. Emotional climax. Built if time allows after the Definition of Done.

## Player ship
Sleek asymmetric scout, readable from behind, emissive nacelles + glowing cockpit.
6DOF arcade flight: mouse aims a flight cursor, ship eases toward it (weighty, not
1:1). Throttle/boost/brake, roll on A/D. Heading and visual pose are decoupled:
the mesh **banks into turns** (the #1 feel), pitches with input, recoils on fire,
idles with noise sway, all spring-driven and procedural. Three engine states
(cruise/boost/brake) with distinct trail length + color temp. Damage states:
shield ripple, hull scorch, smoke + sparks under 30% hull.

## Combat
Primary: rapid plasma cannons (converging bolts, glow + light + bloom, heat with
overheat lockout). Secondary: lock-on missiles (hold to acquire, release a salvo,
proportional-navigation tracking, smoke trails). Defense: directional shield with
regen delay over a hull HP layer; hex-ripple impact shader. Ability (stretch):
time-dilation drift. Targeting: nearest/aimed lock, lead indicator, off-screen
threat arrows, 3D radar.

Enemies: **drone** (fast, fragile, swarms, instanced), **gunship** (medium,
armored, circles + sustained fire), **capital ship** (set-piece boss: slow, multi
independently-targetable destructible turrets that track with eased lag; kill
turrets to open the core; staged death). AI = blended steering (seek/pursue with
prediction/evade/separate/wander) + a small state machine; enemies lead their
shots and miss enough to be fair.

## Progression
Kills + salvage caches grant salvage. Between systems an upgrade screen spends it
on engine / weapons / shields / hull / ability. Death ends the run; the summary
shows systems cleared, kills, salvage, time, and a combo-multiplier score.
High score persisted in localStorage.

## The look (full spec in docs/02)
HDR linear pipeline, ACES tone mapping, correct color management, auto-exposure,
generated IBL so the hull reflects the nebula. Post chain (tuned, restrained):
SMAA/FXAA, selective HDR mip bloom on emissives only, volumetric god-rays from the
star, anamorphic streaks, SSAO (subtle), bokeh DOF (hero/photo), velocity motion
blur, subtle edge chromatic aberration, lens dirt, film grain, vignette, a
per-system color grade, dithering. "Expensive film," not "screensaver." Deep
blacks, controlled color, physical light, restraint.

Hero shaders: raymarched/layered volumetric nebula, animated plasma sun + corona +
flares, banded gas giant + atmospheric rim + self-shadowing rings, black hole with
lensing + accretion disk + photon ring, wormhole tunnel + warp transition,
Fresnel hex-ripple shields, HDR twinkling starfield, instanced tumbling asteroids.

## Motion (full spec in docs/03)
Nothing linear, nothing teleports; weight, follow-through, settle everywhere.
Spring integrators over lerps. Ship banks and springs back like a jet. Chase
camera: positional spring lag, look-ahead, speed-FOV punch on boost, partial bank
inheritance, trauma-squared Perlin shake, hit-stop on kills/heavy hits. Explosions
are choreographed (flash -> fireball -> shockwave -> tumbling debris -> smoke ->
embers). Capital turrets track with eased lag. Idle noise on everything; nothing
sits perfectly still.

## Performance
Steady 60 FPS at 1080p on High. GPU instancing (asteroids, particles), object
pooling with zero hot-path allocation, frustum culling, LODs, resolution scaling
on heavy passes. Three presets (Cinematic / High / Performance) with a startup GPU
probe picking the default. Dynamic lights capped and pooled.

## Controls
Mouse aim; LMB fire primary; RMB hold to lock, release missiles. W/S or scroll
throttle; Shift boost; Space/Ctrl brake; A/D roll; F ability; Tab cycle target;
C camera mode; H toggle HUD; Esc pause; R restart on death; backtick debug panel.

## Tech (locked)
Vite + TypeScript (strict) + Three.js (WebGL2), pmndrs/postprocessing-style custom
passes on Three's EffectComposer, custom GLSL for hero effects, lil-gui debug
panel, Web Audio for all sound (procedural), object pooling, fixed 120 Hz timestep
with interpolated render. Zero paid assets: everything procedural or CC0.

## Build decision log
- Engine spine (loop, flight, camera, combat, AI, game state) is authored directly
  for cohesion and a guaranteed-runnable build at every commit; isolated polish is
  parallelized only against the proven codebase. Logged per the Five Laws.
- Nebula shipped as a multi-layer domain-warped fbm skydome (cookbook option b),
  the cheap-but-convincing path, with the sun/black hole as the raymarched-feel
  hero pockets. Upgrade to volumetric raymarch only if frame budget allows.
- Black-hole lensing done as a screen-space post distortion pass (cookbook), not a
  physical geodesic trace: convincing, cheap, ships tonight.
