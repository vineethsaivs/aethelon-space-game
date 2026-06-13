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
        asteroid field, wormhole + transition)
- [ ] P5  Combat core
- [ ] P6  Enemies + AI
- [ ] P7  HUD + radar + targeting
- [ ] P8  Game loop + progression
- [ ] P9  Audio
- [ ] P10 Menus + title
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
