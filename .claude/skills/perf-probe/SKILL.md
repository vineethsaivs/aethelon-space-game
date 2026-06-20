---
name: perf-probe
description: Measure AETHELON's frame rate during combat. Use after adding heavy VFX or shaders to check the 60fps budget.
---

Dev server running. `node scripts/perf.mjs 7` measures avg fps, 1%-low fps, and the worst frame over a 7-second combat window (it holds throttle + fire).

- Headless ANGLE is much slower than a real GPU, so use RELATIVE before/after numbers, not absolutes.
- Watch the worst-frame ms: a spike over ~100ms is a hitch, usually a first-use shader compile. Fix it with `renderer.compile(scene, camera)` at system load.
- Budget: steady 60fps at 1080p on the High preset. Heavy passes (god-rays, streaks, DOF, SSAO, volumetrics, shadows) are gated per quality preset in `src/config/visuals.ts`.
- If you regress: degrade particle/asteroid counts and raymarch steps before dropping the frame rate. Pool everything; allocate nothing in the per-frame hot path.
