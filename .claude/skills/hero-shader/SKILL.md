---
name: hero-shader
description: Author a custom GLSL hero shader (celestial body, VFX, or post pass) in AETHELON. Use when adding any ShaderMaterial.
---

- GLSL lives in TS template strings: `` /* glsl */ `...` ``. No .glsl files, no vite-plugin-glsl.
- Reuse the shared library: `import { GLSL_NOISE } from '../../shaders/noise'` and prepend it to the FRAGMENT source. It provides snoise (3D simplex), fbm, fbm6, ridged, warpFbm (domain warp), rot2, hashes, and raySphere.
- HARD RULE: `modelMatrix`, `modelViewMatrix`, `normalMatrix`, and `cameraPosition` exist ONLY in the vertex shader. Compute any view-dependent term (fresnel, limb darkening) in the vertex stage and pass it via a varying. Breaking this is the #1 shader-compile failure here.
- HDR: emissives may exceed 1.0 to feed bloom. Keep deep blacks; carve hard black with smoothstep for restraint (over-bright reads as amateur).
- Animate with a `uTime` uniform (frame-rate independent). Expose a quality uniform that scales raymarch steps or octave count so the Performance preset can cut cost.
- Class shape: `readonly group` (or `mesh`), `readonly worldPosition` if the post chain needs it, `update(elapsed, camera)`, and `dispose()` that frees every geometry + material. Match `src/world/celestial/Sun.ts` and `Nebula.ts`.
- Verify with the verify-game skill; pre-warm new materials via `renderer.compile(scene, camera)` at load to avoid a first-use frame stall.
