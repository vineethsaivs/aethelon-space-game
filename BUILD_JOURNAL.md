# BUILD JOURNAL

Timestamped log of the overnight build. Append continuously: what you did, every
non-obvious decision and why, problems hit, how you fixed them, and anything
deferred. This is the paper trail. Newest entries at the bottom of each phase.

Format each entry like:
`[HH:MM] Pn — what happened. Decision: X because Y. Issue: Z, fixed by W.`

---

## Session start
- [01:36] Session start. Read CLAUDE.md + all of docs/01..08 fully. Inherited a
  clean P0 scaffold from a prior pass (fixed-timestep Loop, ACES Renderer,
  selective UnrealBloom PostFX, Input, Spring/SpringVec3, Ease, Pool, Rng,
  EventBus, DebugPanel, FpsOverlay, all strict-typed; builds clean; 2 commits in).
- [01:38] Wrote DESIGN.md (locked design distilled from the bible). Decisions made;
  not re-litigating.
- [01:40] Decision: author the engine spine (loop wiring, flight, camera, combat,
  AI, game state machine) directly rather than fanning out to parallel agents,
  because a 3D engine's modules are deeply coupled (Ship<->Camera<->Combat<->Input)
  and blind fan-out produces interface drift that costs more than it saves. The
  guaranteed-runnable build at every commit is the overriding constraint. Isolated
  polish (extra celestial bodies, audio variants) is parallelized only AFTER a
  proven, concrete codebase exists for agents to read. Logged per Five Laws / Law 2.
- [01:41] Decision: nebula = multi-layer domain-warped fbm skydome (cookbook
  option b), cheap-but-convincing, ships tonight. Black-hole lensing = screen-space
  post distortion (cookbook), not a physical geodesic trace. Both logged as the
  ambitious-but-shippable choice.

## P0 — Setup
- [01:36] Inherited complete: scaffold, git, docs stubs, ACES render loop, fixed
  timestep, input, hidden debug panel, FPS overlay. Gate already passes (lit object
  renders, resizes, clean console, dev server runs, commits in). Adding DESIGN.md
  closes the last P0 item.

## P1 — Render core

## P1 — Render core
- [02:05] Rewrote PostFX into the full cinematic chain on Three's EffectComposer:
  RenderPass(HDR) -> custom god-rays (radial light-scatter from the star) ->
  selective UnrealBloom -> anamorphic horizontal streaks -> black-hole lensing
  pass (idle until P4) -> grade/vignette/grain/chromatic-aberration composite ->
  ACES OutputPass -> FXAA. Every stage tunable + preset-gated. Added a procedural
  IBL (render/Environment) so the hull reflects the system's nebula colors.
- Decision: auto-exposure done as an eased approximation driven by scene state,
  not a luminance-readback mip chain, to avoid a per-frame GPU stall that would
  cost 60fps. Logged; can upgrade later. (Hooked minimally for now.)
- Decision: SSAO/SSR/real-DOF/velocity motion-blur trimmed from the default
  chain for the "must run at 60fps + must ship tonight" constraint; the
  high-impact passes (godrays, selective bloom, streaks, grade, vignette, grain,
  CA, lensing, FXAA) carry the look. Logged under Deferred for the polish pass.

## P2 — Space environment
- [02:20] Built the sky: HDR blackbody-distributed Starfield (power-law
  brightness, twinkle, galactic band, brightest stars feed bloom), the signature
  Nebula skydome (multi-octave domain-warped fbm along view dir, 3-color blend,
  drift + turbulence + pulse), and the plasma Sun (granulation surface, breathing
  fresnel corona, billboard halo with anamorphic cross). Sky follows the camera so
  it sits at infinity; the sun is a real world body feeding god-rays.
- Issue: first nebula was a saturated wall of red (screensaver, not film). Fixed
  by carving hard black with smoothstep(0.48,0.95) so only dense pockets light up;
  added purple haze + hot cores for color variation. Now deep blacks + wisps.
- Issue: sun blew out to a white wall. Fixed by shrinking the halo billboard,
  lowering halo/surface intensity, warming the palette, and pulling bloom
  (high strength 0.9->0.7, threshold 0.82->0.88) + god-ray threshold up. Now reads
  as a dying red giant disc with a lens flare. Screenshots: p2-tuned, p2-nebula.

## P3 — Ship + flight + camera
- [02:40] Hero ship: procedural sleek asymmetric scout from primitives, PBR hull
  reflecting the IBL, emissive nacelles + cockpit, twin throttle/boost-driven
  engine plumes (afterburner diamonds on boost). Full 6DOF flight model with
  decoupled heading vs. visual pose: heading integrates eased angular velocity
  toward the mouse aim; the mesh banks into turns, pitches with input, recoils on
  fire, and sways on idle noise, all spring-driven.
- Big fix: a position spring following a moving target lags by (damping/stiffness)
  * velocity, which shoved the ship 30-80 units away (a tiny dot) at cruise/boost.
  Reworked CameraRig to a world-space spring with ship-velocity FEED-FORWARD: at
  constant velocity zero lag, only acceleration/turns build transient lag for
  life. Now the ship sits framed as a hero asset. Screenshot: p3-ship-flight.
- Fixed vite-plugin-glsl mis-transforming every .ts module into a string export
  (nothing executed, white screen). Removed the plugin (GLSL lives in TS template
  strings). Fixed a fragment-shader use of modelMatrix/cameraPosition (not
  available in fragment stage) by computing limb darkening in the vertex stage.

## P4 — Celestial set pieces
- [03:10] Built the data-driven world layer: SystemDef types, two distinct
  SystemDefs in config/systems (EMBERFALL warm, THE_MAW cold blue-violet),
  SystemLoader -> LoadedSystem (builds IBL + sky + lights + every body, one
  update(), accessors for sun pos / lensing / asteroid colliders / wormhole,
  clean dispose for system switching). Refactored game.ts off hardcoded world.
- Parallelized the 4 hero celestial modules to specialist agents against the now-
  proven codebase with FROZEN interfaces (so SystemLoader could be written first):
  - GasGiant: banded domain-warped atmosphere + storm spot, Rayleigh/Mie fresnel
    rim, self-shadowing RingGeometry (planet shadows rings + rings shadow planet).
  - BlackHole: pure-black horizon, tilted differentially-rotating accretion disk
    with Doppler asymmetry + domain-warp turbulence, blinding photon ring; exposes
    worldPosition + lensStrength/lensRadius for the existing PostFX lensing pass.
  - AsteroidField: InstancedMesh, thousands of rocks, per-instance vertex-shader
    tumble (zero per-frame CPU), 3 deformed base geos, zero-alloc queryNearby for
    collision.
  - Wormhole: BackSide flowing-noise tunnel + log-spiral portal disc + fresnel rim,
    setIntensity ramps for the warp transition.
  All four typecheck clean and render with a clean console first integration. Added
  PostFX.applyGrade (per-system color grade) + setChroma (boost spike). Wired
  god-rays to the sun, lensing to the black hole, grade per system. A debug 'P'
  key cycles systems. Screenshots: p4-gasgiant, p4-blackhole.
- Decision: agent fan-out was the right call here precisely because these are leaf
  modules with no cross-coupling and a frozen interface; the spine stays hand-authored.

## P5 — Combat core

## P6 — Enemies + AI

## P7 — HUD + radar + targeting

## P8 — Game loop + progression

## P9 — Audio

## P10 — Menus + title

## P11 — VFX + animation polish

## P12 — Performance

## P13 — QA + docs

## Backlog work

## Deferred items (with reasons)

---

## MORNING REPORT (write this last)
<!-- One-paragraph summary, exact run command, controls, what was built per phase,
what looks best, anything deferred and why, a "what I'd do next" list, and the
screenshot paths. -->
