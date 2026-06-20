---
name: star-system
description: Add a new playable star system to AETHELON. Use when authoring a system (palette, celestial bodies, enemies, objective).
---

Systems are DATA, not code (types in `src/world/SystemDef.ts`).

1. Add a `SystemDef` to `src/config/systems.ts`: nebula palette, lighting (sun dir + key/ambient/rim/fill), env IBL gradient, color grade, optional sun/gasGiant/blackHole/asteroids, a wormhole, the objective, the enemy mix (drones/gunships/capital), a hazard, and a music mood. Push it into the `SYSTEMS` array (order = run order).
2. `SystemLoader.ts` builds, animates, and disposes it automatically. No loader edits unless you add a NEW celestial type.
3. New celestial type: author the module in `src/world/celestial/` (see hero-shader skill), then wire it in `SystemLoader.ts` (build in the constructor, animate in `update`, free in `dispose`, plus an accessor the game needs). Reference it from the def.
4. Verify (verify-game skill) and capture a beauty shot (capture skill).

The run advances when the player clears the objective and reaches the wormhole; the LAST system in `SYSTEMS` triggers the win. Keep each system a tight, distinct palette and mood (warm Emberfall, cold The Maw); do not reskin.
