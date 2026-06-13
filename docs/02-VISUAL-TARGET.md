# 02 — VISUAL TARGET

The look is the product. This document is the rendering and post-processing
bible. Implement it carefully and tune by eye against the reference moods in
section 10. When in doubt, favor deep blacks, controlled color, physical light,
and restraint. Over-bloomed, over-saturated, over-aberrated frames read as
amateur. The goal is "expensive film", not "screensaver".

---

## 1. Render core (get this perfect first, in P1)

- **Color management:** linear working space, sRGB output. Set Three's
  `outputColorSpace` correctly and author all input textures in the right space.
  Getting this right is the difference between "flat" and "rich".
- **Tone mapping:** ACES Filmic. Expose an exposure tunable. Consider AgX as an
  alternative tone curve if it reads better for the neon-on-black palette; A/B
  them and keep the winner.
- **HDR throughout:** render to a float or half-float HDR target so bloom and
  god-rays have real highlight energy to work with. Do not clamp before post.
- **Auto-exposure (eye adaptation):** measure average scene luminance (downsample
  mip chain) and ease exposure toward a target so flying from the dark side of a
  planet into sunlight feels real. Clamp the range; ease slowly (~1s).
- **Physically based materials:** metalness/roughness workflow everywhere.
  Author or generate albedo, normal, roughness, metalness, emissive, and ambient
  occlusion for the hero ship and capital ships.
- **Environment / IBL:** generate a high-dynamic-range environment (render the
  nebula + sun to a cubemap, or build an equirect HDR procedurally) and use it
  for image-based reflections and ambient light. The hull must reflect the
  nebula. This single thing makes the ship look grounded in the world.

---

## 2. The post-processing chain (P1, tuned through P11)

Order matters. A reasonable chain, front to back:

1. **Anti-aliasing:** TAA if you can manage the velocity buffer and reprojection
   cleanly; otherwise SMAA. Jagged edges on a dark starfield are very visible.
2. **Depth of field (Bokeh):** subtle by default, strong in cinematic/title/photo
   modes. Hexagonal bokeh on bright points looks premium.
3. **Screen-space ambient occlusion (SSAO/GTAO):** contact shadows in the hull
   panel gaps and around docked objects. Keep it subtle.
4. **Screen-space reflections (stretch):** on the hull metal only, faded by
   roughness. Expensive; gate behind the Cinematic preset.
5. **Volumetric god-rays / light shafts:** radial blur occlusion pass from the
   sun (and the wormhole, and the black hole disk). One of the biggest wow
   sources. Mask by an occlusion buffer so ships and planets eclipse the rays.
6. **Bloom (selective, HDR):** mip-chain bloom (multiple downsample/upsample
   passes) for a soft, wide, cinematic falloff. Drive it from a luminance
   threshold so only true emissives (engines, weapons, stars, UI glow) bloom.
   Avoid the cheap single-pass "glow everything" look.
7. **Anamorphic flares + streaks:** horizontal lens streaks and ghosts on the
   brightest sources. Tasteful. The sun and engine afterburners earn them.
8. **Lens dirt:** a faint dirt texture modulating bloom, so highlights smear
   across "smudges" on the lens. Cinematic, cheap, very effective.
9. **Motion blur:** velocity-buffer based, scaled by camera and object speed.
   Tune so boost feels fast but the player never gets nauseous. Provide an off
   toggle.
10. **Chromatic aberration:** very subtle, increasing toward the frame edges and
    spiking briefly on boost and damage. Overuse is a classic tell of amateur
    work; keep it barely perceptible at rest.
11. **Film grain:** fine, animated, low intensity. Adds texture and hides
    banding.
12. **Vignette:** soft, dark corners to focus the eye.
13. **Color grade:** a final tone curve / LUT for the system's palette (warm for
    Emberfall, cold for The Maw, clean for Last Light). Lift the blacks slightly
    toward the system's shadow hue; never pure-black-crush.
14. **Dithering:** apply before output to kill gradient banding on the nebula.

Every stage above is a tunable exposed in the debug panel and folded into the
three quality presets. Performance preset disables SSR, DOF, god-rays heavy
samples, and motion blur; Cinematic enables everything at full sample counts.

---

## 3. Lighting model

- One strong **key light** per system (the star), colored to the palette, with a
  matched ambient from the IBL. Add a subtle cool **rim/fill** from the opposite
  side so the ship silhouette never goes fully black.
- Emissive surfaces (engines, weapons, UI, star) are the bloom sources; keep
  non-emissive materials from blowing out.
- Real shadows from the key light on the ship, asteroids, and rings. Use a
  reasonable shadow map resolution with cascade-style tightening near the
  player. Soft shadow edges (PCF). The gas giant's rings cast a band of shadow
  across the planet and vice versa.
- Dynamic point lights for weapon fire and explosions, pooled and budget-capped
  (for example, at most N concurrent dynamic lights; beyond that, fake with
  emissive + bloom only).

---

## 4. Hero shaders (detail in docs/04)

Nebula (raymarched/fbm volumetric, multi-layer, parallax), sun (animated plasma
surface + corona + flares), gas giant (banded flow + atmospheric scattering),
black hole (gravitational lensing + accretion disk + photon ring), wormhole
(warped light tunnel), shields (Fresnel hex ripple on impact), atmosphere
(Rayleigh/Mie scattering halo), starfield (HDR points with realistic twinkle and
color temperature distribution). Each must look like a hero asset on its own.

---

## 5. Particles and volumetrics (P5, P11)

- A GPU-friendly pooled particle system: additive blending for energy/light,
  alpha for smoke/dust, soft particles (depth-fade so they don't hard-clip
  against geometry).
- Effects: engine trails (ribbon or stretched billboards), weapon impacts,
  multi-stage explosions (flash → fireball → expanding shockwave ring → tumbling
  debris → lingering smoke → drifting sparks), shield ripples, ambient space
  dust streaking past to convey speed, ember/snow motes per system, and a thin
  volumetric fog inside the nebula and near the wormhole.
- Soft, HDR, color-graded. Explosions should bloom hard for a frame then settle.

---

## 6. Camera and lens (the cinematic layer)

The camera is a character. See docs/03 for motion. Visually: a slight barrel /
lens curvature is acceptable in cinematic mode; FOV ~60 to 75 in play, punching
up on boost; depth of field racks focus to the locked target in cinematic
moments; lens flares and dirt sell that we are looking through real glass. A
**photo mode** (free camera, hide HUD, DOF, exposure control) is a stretch goal
that makes the screenshots sing.

---

## 7. Color and palette discipline

Pick a tight palette per system and hold it. Use color to direct the eye:
emissive accents (engines, weapons, objective markers) pop against a controlled,
desaturated environment. Complementary contrast (warm ship engines against a
cool nebula) reads as intentional and premium. Never let everything glow; glow
is a spotlight, and a spotlight on everything lights nothing.

---

## 8. UI / HUD aesthetic

Diegetic, thin, glowing, holographic. Subtle scanlines and a faint flicker on
the HUD. Soft additive glow, never flat opaque boxes. Animated reticles and
lock-on rings. Damage states tint and distort the HUD. Menus share the language:
the title screen is a live cinematic flythrough with the logo set in clean,
wide, confident type. Treat the title screen as a trailer frame.

---

## 9. Quality presets (build into settings + auto-detect)

- **Cinematic:** every effect, full samples, SSR + heavy DOF + full god-rays +
  4K shadow maps. For strong GPUs and screenshots.
- **High (default target):** the full look at 60 FPS on a modern laptop. SSR off
  or cheap, moderate samples, motion blur on.
- **Performance:** post chain trimmed to bloom + tone map + light grade, reduced
  particle counts, half-res heavy passes, shadows tightened. Still must look
  good, just calmer.

A startup probe (GPU renderer string + a quick frame-time test) picks the
default; the player can override in settings.

---

## 10. Reference moods (emulate the FEEL, do not copy assets)

The opening shot of a prestige sci-fi film. Gravitational-lensing black-hole
renders. Volumetric nebula photography from space telescopes, stylized. A
fighter cockpit afterburner streak. Anamorphic lens flares on a neon-on-black
frame. Deep-space HDR with rich, controlled color and true blacks. The emotional
register is awe. Build frames the human would want to screenshot and set as a
wallpaper.
