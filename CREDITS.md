# CREDITS

Everything you see and hear in AETHELON is generated procedurally in code. There
are no downloaded, paid, or third-party art, audio, model, or font assets. The
only external dependencies are open-source libraries (below).

## Audio
- 100% procedural Web Audio API synthesis (oscillators, filtered noise, ADSR
  envelopes, stereo panning). Engine drone, all weapon/explosion/shield/UI SFX,
  the per-system ambient pads, and the combat music layers are synthesized at
  runtime. No samples.

## Textures / models / shaders
- All meshes (ship, enemies, capital ship + turrets, asteroids, celestial bodies)
  are built procedurally from Three.js primitives.
- All textures are generated in GLSL or analytically in shaders; no image files.
- Hero shaders (nebula, sun, gas giant + rings, black hole, wormhole, shields,
  starfield, post-processing) are hand-authored GLSL.

## Fonts
- System monospace UI font stack only (`ui-monospace`, SF Mono, Menlo); no
  bundled font files.

## Libraries (open source)
- [Three.js](https://threejs.org) — MIT
- [Vite](https://vitejs.dev) — MIT
- [TypeScript](https://www.typescriptlang.org) — Apache-2.0
- [lil-gui](https://lil-gui.georgealways.com) — MIT (dev debug panel)

## Techniques / references (emulated, not copied)
- 3D simplex noise: Ashima Arts / Stefan Gustavson, public domain (used in the
  shared GLSL noise library).
- God-rays / light-scattering post pass after the classic GPU Gems radial-blur
  approach.
- ACES filmic tone mapping (Narkowicz approximation via Three.js).
- Screen-space gravitational lensing is an artistic approximation, not a physical
  geodesic trace.

`puppeteer-core` was used only as a local QA screenshot tool during development;
it is not a dependency of the game and is not bundled.
