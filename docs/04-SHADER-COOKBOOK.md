# 04 — SHADER COOKBOOK

Every hero visual is a custom shader. This is the recipe list: what each shader
must achieve and the technique to reach it. Implement as Three.js
`ShaderMaterial` / `RawShaderMaterial`, or extend the standard material via
`onBeforeCompile` when you want PBR lighting plus custom effects (the hull, the
shields). Build a small shared GLSL include library: noise (simplex 2D/3D/4D,
fbm, domain warp, curl, voronoi), hash/random, ease functions, rotation
matrices, and ray/sphere + ray/box intersection. Reuse it across all shaders.

General rules: animate by a `uTime` uniform, keep everything frame-rate
independent, prefer analytic derivatives for crisp edges, and always provide a
quality uniform that scales raymarch step counts so the Performance preset can
cut samples.

---

## 1. Starfield

- Thousands of stars as GPU points or a baked cubemap. Distribute by a hash over
  direction; vary brightness on a power-law (few very bright, many faint).
- Color by a blackbody temperature distribution (blue-white hot to red cool).
- Twinkle: per-star phase + time, modulating size and brightness subtly. Do not
  overdo it; space twinkle is gentle.
- Add a faint galactic band of denser, dimmer stars for depth.
- Render in HDR so the brightest stars feed bloom.

## 2. Nebula (the signature shader)

- Volumetric look via either: (a) raymarched 3D fbm/domain-warped noise inside a
  large bounding volume, accumulating emission and density with an absorption
  term, or (b) several parallaxed layers of 2D domain-warped fbm on nested
  shells for a cheaper but still convincing result. Start with (b), upgrade hot
  pockets to (a) if frame budget allows.
- Multi-color: blend 2 to 3 palette colors by density and a second noise field so
  it is not monochrome. Emissive, HDR, soft.
- Animate: slow scroll + internal turbulence (time-evolving noise) + gentle
  pulsing in dense regions. Parallax between layers as the camera moves.
- Quality uniform scales raymarch steps / layer count.

## 3. Sun / star

- Surface: domain-warped fbm scrolling over a sphere for plasma granulation,
  with a hot color ramp (white-yellow core to orange-red edge), HDR-bright.
- Limb darkening toward the edge; a fresnel-driven corona halo billboard or
  shell that breathes.
- Flares: occasional animated arc/loop prominences (additive billboards or a
  displaced ring), spawned on a timer, easing out and fading.
- Feeds god-rays and bloom hard. For dying stars, shift palette and add slow
  surface "cooling" mottling.

## 4. Gas giant

- Banded atmosphere: stack latitude bands with per-band color and per-band scroll
  speed; warp band boundaries with noise so they swirl and curl (curl noise is
  ideal). A large rotating storm spot via a displaced vortex.
- **Atmospheric scattering rim:** a fresnel-based halo approximating Rayleigh
  (blue forward) and Mie (bright forward-scatter near the terminator) so the
  limb glows and the day/night terminator is soft and colored.
- Self-shadowing with the ring system (the rings cast a moving shadow band on the
  planet; the planet casts a shadow across the rings).

## 5. Planetary rings

- Render as a flat disk with a radial texture (procedural banding: gaps, density
  variation via noise) and alpha. Light scatters differently front-lit vs
  back-lit (forward scattering makes back-lit rings glow); approximate both.
- Soft shadowing from the planet. Optionally seed a thin instanced particle layer
  of ring debris near the player for parallax.

## 6. Black hole (showpiece)

- **Gravitational lensing:** a full-screen or local post pass that bends the
  background based on screen-space distance to the hole center, pulling the
  starfield/nebula around the event horizon and creating the Einstein-ring smear.
  Approximate the deflection; it does not need to be physically exact, just
  convincing. Mask a true-black event-horizon disk in the center.
- **Accretion disk:** a bright, differentially-rotating disk shader (inner edge
  faster and hotter) with Doppler-style brightness asymmetry (one side brighter),
  domain-warped for turbulence, HDR, feeding bloom.
- **Photon ring:** a thin, intense ring just outside the horizon.
- Subtle wobble on the lensing and inflowing matter streams for life.

## 7. Wormhole

- A tube/tunnel mesh with inner walls textured by flowing, stretched warped
  noise, additive and bright. The center pulls toward a vanishing point.
- Entry/exit: a big eased transition driven from game code (camera dolly + FOV
  ramp + chromatic + radial light streaks + white-out and back). The shader
  intensifies as the player enters. Make this a highlight beat.

## 8. Shields

- Extend the ship material or overlay a slightly larger shell. Fresnel rim glow
  (edges brighter). On impact, spawn an expanding ripple from the hit point: a
  hex-grid or interference pattern that brightens then fades, driven by impact
  position + time uniforms (support several concurrent impacts via a small array
  of impact points). Color = shield health.

## 9. Atmosphere (for any planet you fly near)

- Rayleigh + Mie single-scattering approximation as a shell around the planet, or
  a fresnel halo for the cheap version. Sky color shifts with sun angle; a bright
  Mie glow where the sun is behind the limb. If you implement near-planet flight
  (stretch), upgrade this to proper in-scattering along the view ray.

## 10. Hull (the ship material)

- PBR base (albedo/normal/roughness/metalness/AO/emissive) extended via
  `onBeforeCompile` to add: animated emissive engine glow (pulsing, throttle-
  driven), a faint iridescent/anisotropic sheen on the metal, and damage
  blending (scorch + emissive cracks that grow as hull drops). Reflects the IBL
  environment so it sits in the world.

## 11. Engine trails

- Stretched additive billboards or a ribbon mesh updated along the engine path,
  with a hot-core-to-transparent color ramp, length and brightness driven by
  throttle, and a slight turbulent wobble. Boost extends and brightens them and
  adds an afterburner diamond-shock pattern.

## 12. Post-process shaders

You will also author/tune the post passes from docs/02: god-rays (radial
occlusion blur), mip-chain bloom, lens flare/streak, SSAO/GTAO, SSR (stretch),
bokeh DOF, motion blur (velocity buffer), chromatic aberration, film grain,
vignette, color grade/LUT, and final dithering. Keep each as an isolated,
tunable pass in the composer.

---

Build order for shaders: starfield + nebula + sun in P2 (so the world is
beautiful immediately), gas giant + rings + black hole + wormhole in P4, shields
+ impacts in P5, hull material refined in P3 and P11, all post passes P1 then
tuned through P11. Keep a `shaders/` folder with one file per effect and shared
includes, and surface every uniform in the debug panel.
