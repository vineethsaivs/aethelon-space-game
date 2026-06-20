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
- [04:05] Built the combat spine: pooled GPU-instanced ParticleSystem (additive +
  alpha pools, zero-alloc), capped LightPool, the staged Explosions choreographer
  (flash+light+trauma+hit-stop -> fireball cluster -> shockwave ring -> smoke ->
  embers), pooled Projectiles (plasma swept-segment collision so no tunneling +
  converging fire + muzzle flash/light; proportional-navigation missiles with
  smoke trails). Added hit-stop to Time/Loop (real-time counted). Player Ship now
  implements Hittable with shield (Fresnel hex-ripple shell) over hull, heat with
  overheat lockout, and a damage callback. CombatSystem ties it together: player
  fire cadence/heat gating, missile lock-on, enemy AI update, collisions, deaths
  -> explosions + score/salvage, target arrays with no per-frame allocation.
- Wired into game: LMB fires plasma, RMB holds to lock + release missiles, kills
  add score/salvage, player hits add trauma + shield/hull SFX. A test wave spawns
  per system. Engine drone + combat-music intensity driven by ship + alive count.
- Perf: combat headless avg ~64fps but a 234ms first-explosion shader-compile
  stall. Fixed with renderer.compile(scene,camera) at system load (all pooled
  meshes already parented) -> worst frame 234ms -> 83ms, avg ~69fps headless
  (ANGLE; real GPU much higher). Made the shield shader cheap (analytic hex, no
  5-octave noise) since the dome is near-fullscreen overdraw. Screenshot: p5-combat.

## P6 — Enemies + AI
- [04:00] Drones + gunships: blended steering AI (pursue-with-prediction, maintain
  range, strafe, separate, wander), lead-fire with inaccuracy (miss enough to be
  fair), banking visuals, spin-out death. Pooled + reused per system.
- [05:30] Capital ship boss (The Maw objective): a large procedural dreadnought
  with 6 independently destructible turrets that track the player with eased
  two-axis rotation + tracking lag and lead-fire; a core that stays shielded until
  every turret falls, then glows and becomes vulnerable; a STAGED death sequence
  (secondary explosions walk the hull over ~2.6s, then a final flash + shockwave).
  Integrated into CombatSystem (turrets/core join the player's target list, boss
  death detected + scored) and the HUD radar (generic blip iterator: drone/gunship/
  turret/core). The Maw objective is now 'destroy the capital'. Screenshot: p6-capital.

## P7 — HUD + radar + targeting
- [04:30] Canvas-overlay diegetic HUD: springy reticle, animated lock-on brackets,
  shield/hull/heat/boost bars (eased, flashing low), 3D radar with sweep +
  ship-local blips (height ticks), off-screen threat arrows, objective tracker,
  score/salvage/combo, gold wormhole waypoint marker, damage + low-hull vignette.
  Wired combo multiplier + damage flash. Screenshot: p7-hud.

## P8 — Game loop + progression
- [05:00] Full state machine in game.ts: TITLE -> (PLAYING <-> PAUSED) -> warp ->
  UPGRADE -> PLAYING -> WIN/DEAD, with eased fades (no hard cuts). Objectives via
  a 3-wave system per system; clearing waves -> 'reach the wormhole' phase with a
  HUD waypoint; flying into the wormhole triggers the WARP transition (wormhole
  intensity ramp + camera dive + FOV widen + chroma spike + white-out + audio
  whoosh), then the UPGRADE refit screen (spend salvage on engine/weapons/shields/
  hull via RunMods read by ship+combat by reference) -> next system. Final system
  win -> summary; ship death -> staged player explosion -> lose summary.
  Progression: salvage, combo-multiplied score, run stats, localStorage high score.
  Verified end-to-end headless (title->run->warp->upgrade->The Maw) with a clean
  console. Screenshots: p8-run, p8-warp, p8-upgrade, p8-system2.

## P9 — Audio
- [03:30] Procedural Web Audio module (agent, isolated): one context, master/sfx/
  music buses, plasma/missile/explosion(size)/shield/hull/lock/ui/warp one-shots,
  a continuous throttle+boost engine drone, and per-mood ambient pads + a combat
  arp layer driven by setCombatIntensity. Wired into the game (engine tracks
  throttle, music intensity tracks alive count, volumes via settings).

## P10 — Menus + title
- [05:00] Menus DOM layer: cinematic TITLE over the live orbiting flythrough (big
  glowing logo, BEGIN, settings), PAUSE, SETTINGS (quality presets, master/sfx/
  music volumes, FOV, shake, reduce-flashing, colorblind), the REFIT upgrade
  screen, and the run-summary (win/lose, stats, score, best, fly again). All
  eased fades sharing one holographic language. Settings actually change the game
  (preset/pixelratio/bloom, FOV, shake, volumes). Screenshot: p10-title.

## P11 — VFX + animation polish
- [06:00] Per-system color grades (warm Emberfall / cold Maw) via the composite
  pass; brightened the capital ship (running lights, belly/spine strips, scattered
  hull lights, hotter engines, faint menacing core) so the boss reads; relocated
  Emberfall's asteroid belt into the flight corridor to the wormhole so the field
  is actually seen in play; colorblind-safe HUD palette swap; reduce-flashing
  lowers bloom. Secondary motion is everywhere already (nebula drift, sun plasma,
  ring shimmer, idle ship sway, HUD flicker, twinkle, banking).

## P12 — Performance
- [06:15] Startup GPU probe (render/Quality) reads the unmasked renderer string +
  cores + screen px and auto-picks Cinematic/High/Performance; overridable in
  Settings. Material pre-compile at every system load kills the first-use shader
  stall. Pooling (projectiles, particles, debris-as-sparks, lights), GPU instancing
  (asteroids w/ vertex-shader tumble, particles), frustum-culled sky, capped
  dynamic lights, and preset-gated heavy passes (godrays/streaks/shadows/counts)
  are all in. Headless ANGLE combat avg ~64-69fps (real GPU much higher); 1%-low
  hitch cut from 234ms to ~83ms. Asteroid contact damage + knockback wired.

## P13 — QA + docs
- [06:30] Verified end-to-end headless flows with a clean console: title -> run ->
  combat -> warp -> upgrade -> The Maw -> capital. Production build verified.
  README rewritten (what it is, run, controls, presets, map). CREDITS updated
  (everything procedural; libs listed). Beauty screenshots captured. Morning
  Report written below.

## Backlog work
- (Time permitting after DoD; see docs/07. Logged here as attempted.)

## Deferred items (with reasons)
- SSAO / SSR / bokeh DOF / velocity motion blur: trimmed from the default post
  chain to protect 60fps and ship tonight. God-rays + selective bloom + anamorphic
  streaks + black-hole lensing + per-system grade + vignette + grain + CA + FXAA
  carry the cinematic look. The passes are scaffolded conceptually; add behind the
  Cinematic preset later.
- Auto-exposure (eye adaptation): static per-system exposure used instead of a
  luminance-readback mip chain, to avoid a per-frame GPU stall. Looks controlled;
  upgrade later.
- Cockpit + photo camera modes, gamepad, strafe (Q/E), and the time-dilation
  ability: deferred (backlog) to focus the night on the core loop + spectacle.
- The Emberfall "defend the light-ark" objective is abstracted to clearing waves
  then reaching the wormhole (no literal escort entity); reads as a defense beat.
- Missile lock targets drones/gunships, not capital turrets (plasma the capital).

---

## MORNING REPORT

AETHELON: Drift of the Dying Stars is a complete, runnable, cinematic browser space
game. You pilot a sleek scout through two visually distinct collapsing star systems
(warm Emberfall with a dying red giant + ringed gas giant; cold The Maw with a
gravitationally-lensed black hole), flying a weighty spring-driven 6DOF ship with a
banking jet feel and a feed-forward cinematic chase camera, dogfighting scavenger
drones and gunships, diving a spectacular wormhole between systems, refitting with
salvage, and bringing down a capital ship with six destructible tracking turrets
and a staged death. HDR + ACES + a tuned post chain (god-rays, selective bloom,
anamorphic streaks, screen-space lensing, per-system grade, vignette, grain,
chromatic aberration, FXAA), a procedural IBL the hull reflects, custom GLSL for
every celestial body, a diegetic glowing HUD, full menus + settings + three quality
presets with a startup GPU probe, fully procedural Web Audio, scoring with a combo
multiplier, a persisted high score, and instant restart.

RUN IT:
    npm install && npm run dev
Then open the printed URL (http://localhost:5173/) and click BEGIN THE DRIFT.
Production build: npm run build && npm run preview

CONTROLS: Mouse to fly; LMB plasma; hold RMB to lock, release for missiles; W/S
throttle; Shift boost; Space/Ctrl brake; A/D roll; Esc pause; H toggle HUD; R
restart; F3 FPS; backtick debug. (O completes the objective, M jumps to the warp.)

BUILT, PHASE BY PHASE: P0 scaffold (inherited) -> P1 full post chain + IBL -> P2
starfield/nebula/sun -> P3 hero ship + flight + chase camera -> P4 gas giant/black
hole/asteroids/wormhole (data-driven systems, four modules fanned out to agents
against a frozen interface) -> P5 pooled projectiles/particles/staged explosions/
shields/hit-stop -> P6 drone+gunship AI and the capital boss -> P7 diegetic HUD +
radar + lock-on -> P8 state machine, objectives, warp, upgrades, win/lose ->
P9 procedural audio -> P10 cinematic title + menus + settings + summary -> P11
polish -> P12 GPU probe + perf + asteroid collision -> P13 docs.

WHAT LOOKS BEST: the dying star with its anamorphic flare and god-rays over the
wisping nebula (screenshots/p2-tuned.png), the black hole in The Maw
(screenshots/p4-blackhole.png, p8-system2.png), the chase view of the ship banking
through Emberfall (screenshots/p3-ship-flight.png, p8-run.png), and the title
screen as a trailer frame (screenshots/p10-title.png).

DEFERRED (and why): SSAO/SSR/DOF/motion-blur and true auto-exposure were trimmed to
hold 60fps and ship tonight; cockpit/photo modes, gamepad, strafe, and the special
ability are backlog. See "Deferred items" above for the full honest list.

WHAT I'D DO NEXT: the third system "Last Light" with a true final boss; a photo
mode (free cam, hide HUD, DOF) to make the screenshots sing; real auto-exposure +
bokeh for hero shots; more enemy archetypes + formation AI; asteroid LODs and a
denser hazard funnel; gamepad + touch. 

SCREENSHOTS: screenshots/p10-title.png (title), p2-tuned.png (dying star + nebula),
p3-ship-flight.png + p8-run.png (chase flight + combat), p4-blackhole.png +
p8-system2.png (The Maw black hole), p4-gasgiant.png (ringed gas giant),
p5-combat.png + p7-hud.png (combat + HUD), final-capital.png (capital boss),
p8-warp.png + p8-upgrade.png (warp + refit). Animated: screenshots/aethelon.gif.

## POSTSCRIPT, the Spectacle Pass

A second expansion (documented fully in DEVELOPMENT_LOG.md section 23) added: dev
skills + an operational CLAUDE.md; an anamorphic lens-flare post pass (ghosts, halo,
starburst, lens dirt); a third climax system "Last Light" with a living blue-white
star and a flowing aurora-curtain nebula; a multi-phase Leviathan boss (shield
generators, then tracking turrets + a sweeping beam + drone launches, then an
exposed core, then a staged death); time-dilation "Drift" (F); photo mode (P, free
orbit camera + clean frame + hero flares); tumbling mesh debris and missile ribbon
trails. Verified green across all three systems with a clean console, then published
to a public GitHub repo. New shots: s1-lensflare, s3-aurora, s3-drift, s3-boss,
s4-photo-lastlight.
