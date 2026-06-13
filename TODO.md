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
- [ ] P11 VFX + animation polish
- [ ] P12 Performance
- [ ] P13 QA + docs + Morning Report

## After the plan: backlog (see docs/07-BACKLOG.md)
- [ ] Tier 1 items
- [ ] Tier 2 items
- [ ] Tier 3 items
- [ ] Tier 4 items
- [ ] Open-ended polish loop until the night ends

## Deferred / known issues (move things here instead of getting stuck)
- (none yet)
