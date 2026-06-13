# 05 — ARCHITECTURE

Keep the engine clean and modular so you can move fast all night and never get
stuck in spaghetti. Favor small, focused modules, explicit data flow, and a
single config surface for tunables. Type everything; strict TypeScript; no `any`
sprawl.

---

## 1. Folder layout

```
aethelon/
  index.html
  vite.config.ts
  tsconfig.json
  package.json
  public/                 static assets, generated textures, audio, models
  src/
    main.ts               entry: boot the engine, mount the game
    core/
      Engine.ts           renderer, scene, composer, clock, resize
      Loop.ts             fixed-timestep update + interpolated render
      Input.ts            keyboard/mouse/gamepad, action mapping
      Time.ts             delta, fixed step, time scale (for hit-stop)
      Events.ts           typed event bus
      Assets.ts           load/generate textures, models, audio
      Pool.ts             generic object pool
      Rng.ts              seeded RNG (deterministic systems)
      Spring.ts           scalar/vector/quaternion spring integrators
      Ease.ts             easing functions
      math/               vec/quat helpers, noise wrappers, intersections
    render/
      Renderer.ts         WebGL/WebGPU setup, color mgmt, tone mapping
      PostFX.ts           the full effect chain + quality presets
      Lighting.ts         key/fill/rim, shadows, dynamic light pool
      Environment.ts      IBL generation, skybox, fog
      CameraRig.ts        spring chase camera, modes, trauma shake
      DebugPanel.ts       tweakpane, hidden by default
    world/
      SystemDef.ts        data describing each star system (palette, hazards)
      SystemLoader.ts     build/teardown a system
      celestial/          Sun, Nebula, GasGiant, Rings, BlackHole, Wormhole,
                          AsteroidField, Station (each its own module)
      Spawner.ts          enemy/wave/objective spawning
    entities/
      Ship.ts             player ship: flight, banking, trails, damage
      Enemy.ts + archetypes (Drone, Gunship, Capital)
      Turret.ts           tracked, destructible
      Projectile.ts       pooled plasma + missiles
      Particles.ts        pooled particle systems + emitters
      Explosion.ts        the staged explosion choreographer
      Debris.ts           tumbling pooled shards
    gameplay/
      Flight.ts           flight model (reads config/flight.ts)
      Combat.ts           damage, shields, hull, weapon energy/heat
      AI.ts               steering behaviors + state machines
      Objectives.ts       per-system goals, win/lose conditions
      Progression.ts      salvage, upgrades, run state, score, highscore
      Targeting.ts        lock-on, lead solving, radar data
    audio/
      Audio.ts            Web Audio graph, master/sfx/music buses
      Sounds.ts           sound definitions + procedural synths
      Music.ts            ambient bed + dynamic combat layering
    ui/
      Hud.ts              reticle, bars, radar, indicators, damage fx
      Menus.ts            title, pause, settings, upgrade, run-summary
      Screens.ts          screen state machine + eased transitions
    shaders/              one .glsl/.ts per effect + shared includes
    config/
      flight.ts           all flight tunables
      combat.ts           weapon/enemy/balance tunables
      visuals.ts          post-fx defaults + the three presets
      systems.ts          the SystemDef data for each star system
    game.ts               top-level state machine wiring it all together
```

Adjust as needed, but keep the separation of core / render / world / entities /
gameplay / audio / ui / config. Do not let rendering logic leak into gameplay or
vice versa.

---

## 2. Game state machine

Top-level states: `BOOT → TITLE → (PLAYING ↔ PAUSED) → DEAD → UPGRADE → PLAYING`
and `→ TITLE`. Drive with an explicit state machine in `game.ts`; each state
owns its update + render-overlay and its enter/exit transitions (eased, never
hard cuts). System transitions (wormhole) are a sub-state of PLAYING with a
scripted camera sequence.

---

## 3. The loop

- Fixed-timestep accumulator (for example 1/120 s). Run gameplay/physics/
  animation in fixed steps; render once per frame with interpolation `alpha`
  between the last two states for buttery motion at any refresh rate.
- A global `timeScale` (Time.ts) enables hit-stop and slow-motion abilities by
  scaling the fixed step; rendering and audio respect it.
- Hard-cap the accumulator to avoid spiral-of-death after a tab stall.

---

## 4. Entities and pooling

- Prefer a lightweight component/system or "entity bag" approach over deep
  inheritance. An entity is data (transform, velocity, health, type) plus the
  systems that act on it (flight, AI, combat, render-sync).
- **Pool everything that spawns:** projectiles, particles, debris, decals,
  dynamic lights, damage popups. Pre-allocate on system load; acquire/release;
  zero allocation in the hot path. Reuse scratch vectors/quaternions.
- Spatial partition (a uniform grid or simple broad-phase) for collision and
  for culling AI/animation updates of distant entities.

---

## 5. Collision

- Arcade, not simulation. Sphere/sphere and sphere/box broad checks; resolve with
  simple impulses or just damage + a knockback nudge. Only test near-player and
  near-projectile pairs. Asteroids only collide when close to the player.
- Projectiles use ray/swept checks against target spheres to avoid tunneling at
  high speed.

---

## 6. Config-driven tuning

Every gameplay and visual constant lives in `config/`. No magic numbers buried in
logic. This lets you (and the debug panel) retune feel without hunting through
code, and it makes the all-night balancing pass fast. The debug panel binds
directly to these config objects.

---

## 7. Data-driven systems

A star system is a `SystemDef` data object (palette, key-light color/direction,
which celestial modules to spawn and where, enemy mix, objective type, hazard,
music mood). `SystemLoader` reads it and builds/tears down the scene. Adding a
new system is authoring data, not writing new engine code. This is how you ship
two or three distinct systems without tripling the work.

---

## 8. Determinism and seeds

Seed the RNG per system so layouts are reproducible (useful for debugging and for
a "share a seed" stretch feature). Keep gameplay logic deterministic under the
fixed timestep; keep only visual flourishes (idle noise, twinkle) free-running.

---

## 9. Error resilience

Wrap subsystem init in try/catch so one failing celestial shader cannot black-
screen the whole game; log, fall back to a simpler version, and keep running. An
asset that fails to load falls back to a generated placeholder that still looks
intentional. The game must survive a missing optional dependency.

---

## 10. Build and tooling

Vite for dev/build. Strict tsconfig. A `npm run typecheck`. Keep the dev server
runnable in the background and reload-checked after each phase. `npm run build`
must succeed and `npm run preview` must serve the production bundle. Keep the
bundle reasonable: lazy-load heavy generation where it helps startup.
