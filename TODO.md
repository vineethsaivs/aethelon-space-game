# TODO — live task list

Update this constantly. Check items off as you go. At the start of every phase,
re-read this and `CLAUDE.md`. Add granular sub-tasks under each phase as you work.

## Bootstrap
- [ ] Read CLAUDE.md and all of docs/01..08
- [ ] Write DESIGN.md (locked design distilled from the bible)
- [ ] Start BUILD_JOURNAL.md and keep it timestamped

## Phases (see docs/06-PHASE-PLAN.md for tasks + gates)
- [x] P0  Setup  (scaffold, DESIGN.md, git, ACES core, fixed-timestep loop, input,
        debug panel, FPS overlay; builds + typechecks clean)
- [x] P1  Render core  (full PostFX chain: godrays, selective bloom, streaks,
        lensing pass, grade/vignette/grain/CA composite, OutputPass ACES, FXAA;
        procedural IBL; preset-gated)
- [x] P2  Space environment  (HDR starfield, signature nebula skydome, plasma sun
        + corona + halo; sky follows camera; tuned for deep blacks + restraint)
- [x] P3  Ship + flight + camera  (procedural hero ship, 6DOF flight, decoupled
        banking pose, engine trails, feed-forward spring chase camera + intro)
- [x] P4  Celestial set pieces  (gas giant + rings, black hole + lensing,
        asteroid field, wormhole; data-driven SystemLoader, two systems)
- [x] P5  Combat core  (pooled plasma+missiles, particles, staged explosions,
        shields, heat, hit-stop, trauma)
- [x] P6  Enemies + AI  (drones + gunships w/ steering AI + lead-fire; capital
        ship + 6 destructible tracking turrets + staged death)
- [x] P7  HUD + radar + targeting  (reticle, bars, radar, lock-on, threat arrows,
        objective waypoint, damage vignette)
- [x] P8  Game loop + progression  (state machine, 2 systems, warp transition, upgrade refit, win/lose, restart, hi-score)
- [x] P9  Audio  (procedural Web Audio: SFX, engine drone, ambient + combat music)
- [x] P10 Menus + title  (cinematic title, pause, settings, upgrade, run-summary)
- [x] P11 VFX + animation polish  (per-system grade, capital lighting, asteroid
        corridor, colorblind palette, reduce-flashing, death-cam VFX continuity)
- [x] P12 Performance  (startup GPU probe + auto preset, material pre-compile,
        pooling/instancing/culling, asteroid collision, preset-gated heavy passes)
- [x] P13 QA + docs + Morning Report  (clean-console flows, prod build verified,
        README/CREDITS/journal, beauty screenshots + gameplay GIF, report written)

## After the plan: backlog (see docs/07-BACKLOG.md)
- [x] Tier 4 #17 Settings persistence to localStorage (saved overrides GPU default)
- [x] Tier 1 #2 Capital-ship boss with destructible turrets + staged death (shipped in P6)
- [ ] Tier 1 #1 Third system "Last Light"; #3 Photo mode; #4 dynamic music swells
- [ ] Tier 2/3 items (more enemy archetypes, second weapon + ability, SSR, volumetrics)
- [ ] Open-ended polish loop

## Deferred / known issues (see BUILD_JOURNAL "Deferred items")
- SSAO / SSR / bokeh DOF / velocity motion blur / true auto-exposure: trimmed to
  hold 60fps; high-impact passes (godrays, bloom, streaks, lensing, grade) carry the look.
- Cockpit + photo camera modes, gamepad, strafe (Q/E), special ability: backlog.
- Headless GIF capture is flaky under resource contention; scripts/gif.mjs runs it
  isolated. A real GPU makes it trivial.
