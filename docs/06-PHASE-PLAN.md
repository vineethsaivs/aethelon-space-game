# 06 — PHASE PLAN

Execute in order. Commit after every phase. Never pause between phases. Each
phase lists tasks and an acceptance gate; do not advance until the gate passes
and the build runs clean. Re-read `TODO.md` at the start of each phase. Times are
rough guidance for a 6 to 8 hour night, not hard limits; the gates are what
matter.

---

## P0 — Setup (~20 min)

Tasks: scaffold Vite + TypeScript + Three.js; `git init` and first commit; create
`DESIGN.md` (locked from the bible), `BUILD_JOURNAL.md`, `TODO.md`, `README.md`,
`CREDITS.md`, `screenshots/`; set up `core/Engine`, `core/Loop` (fixed timestep),
`core/Input`, `core/Time`, `render/Renderer` with correct color management + ACES;
add the debug panel (hidden) and an FPS/frame-time overlay (toggle).
Gate: a lit object renders, resizes correctly, console is clean, dev server runs,
first commit is in.

## P1 — Render core (~40 min)

Tasks: HDR render target; PBR test material; generate an IBL environment; build
the full `render/PostFX` chain from docs/02 (AA, bloom mip-chain, god-rays
scaffold, SSAO, DOF, motion-blur scaffold, chromatic aberration, lens dirt, grain,
vignette, color grade, dither) with every stage tunable; auto-exposure; wire the
three quality presets in `config/visuals`.
Gate: the test material looks rich; bloom only affects emissives; presets switch
cleanly; 60 FPS with the chain on an empty scene.

## P2 — Space environment (~50 min)

Tasks: starfield shader; the signature nebula shader (multi-layer, animated,
parallax); the sun (plasma surface + corona + flares) feeding god-rays + bloom;
ambient dust; per-system palette plumbing; bake the environment into the IBL.
Gate: standing still in an empty system already looks stunning; capture the first
"wow" screenshot.

## P3 — Ship + flight + camera (~60 min)

Tasks: the hero ship (procedural mesh + PBR hull material + emissive engines);
the full flight model (docs/01) with spring-eased heading; the banking/pitch/
recoil pose layer (docs/03); engine trails with throttle response and boost
afterburner; the spring chase camera with look-ahead, speed-FOV, banking
inheritance, and trauma shake; camera-mode scaffolding.
Gate: flying feels genuinely great and the camera feels cinematic. This is the
make-or-break gate; do not advance until flight feels incredible. Screenshot.

## P4 — Celestial set pieces (~60 min)

Tasks: gas giant + animated bands + atmospheric rim + self-shadowing rings; black
hole with gravitational lensing + accretion disk + photon ring; instanced
asteroid field (thousands, per-rock tumble, near-field collision); the wormhole
shader + the warp transition beat; place them into System I and System II
`SystemDef`s.
Gate: each set piece looks like a hero asset; the wormhole transition is a
highlight; flying among them holds frame rate. Screenshots of each.

## P5 — Combat core (~55 min)

Tasks: pooled plasma + missiles (proportional-navigation tracking); weapon energy
or heat with overheat; shields (Fresnel hex-ripple impacts) + hull HP; hit
feedback (sparks, decals, hit-stop, trauma); the staged explosion choreographer
(docs/03 section 6); damage states on the ship.
Gate: shooting things is satisfying and meaty; explosions are choreographed and
bloom-punchy; nothing pops in or out; no GC hitches under fire.

## P6 — Enemies + AI (~55 min)

Tasks: drone, gunship, and capital-ship archetypes; steering behaviors + state
machines; lead-firing; the capital ship's tracked, destructible turrets and its
staged death sequence; the `Spawner` (waves, encounters, difficulty ramp).
Gate: a full fight is fun and readable; capital-ship turrets track and die well;
enemies miss enough to be fair; frame rate holds with a full encounter.

## P7 — HUD + radar + targeting (~40 min)

Tasks: diegetic glowing HUD (reticle + lead indicator, shield/hull/heat bars,
boost); lock-on reticle animation; 3D radar; off-screen threat arrows; objective
tracker + waypoint to the wormhole; damage vignette + directional hit indicators;
HUD motion + glitch-on-damage (docs/03 section 8).
Gate: the player can always find threats and the objective; the HUD reads
clearly, animates well, and looks holographic, not flat.

## P8 — Game loop + progression (~50 min)

Tasks: objectives + win/lose per system; the wormhole transition wired to load
the next `SystemDef`; at least two distinct systems live; the upgrade screen
(spend salvage); scoring + combo multiplier + run timer; instant restart;
localStorage high score.
Gate: a full run is playable start to finish across two systems with a real win
and lose state and an upgrade beat between them.

## P9 — Audio (~40 min)

Tasks: Web Audio graph with master/sfx/music buses; procedural or CC0 sounds for
engine (throttle-pitched), plasma, missile, explosions (scaled by size), shield
hits, lock-on, UI; positional audio for nearby sources; an ambient drone bed and
dynamic combat music layering; volume sliders + mute.
Gate: every key action has sound; the mix is balanced; combat music rises and
falls; muting works. Credit any CC0 assets.

## P10 — Menus + title (~40 min)

Tasks: the cinematic title screen (live flythrough past the nebula/sun with the
logo and clean wide type); pause menu; settings (quality presets, volumes, FOV,
motion-blur toggle, shake slider, colorblind + reduce-flashing options); the
death/run-summary screen with stats and score; eased transitions between all
screens.
Gate: the title looks like a trailer; settings actually change the game; the
summary screen is stylish; no hard cuts anywhere.

## P11 — VFX + animation polish (~60 min, expand if time)

Tasks: tune every post-fx parameter per system; refine camera feel and trauma;
polish particles, lens flares, trails, transitions; add secondary motion (idle
noise everywhere, control surfaces, running-light flicker); refine explosions and
the capital-ship death; color-grade each system to its palette; kill anything
that ever sits perfectly still. Apply the docs/03 "taste test" to every motion.
Gate: every frame is screenshot-worthy; motion reads as expensive and alive.

## P12 — Performance (~40 min)

Tasks: profile; ensure GPU instancing, pooling, culling, and LODs are doing their
job; implement/verify the startup GPU probe + auto preset; cut the heavy passes
on Performance; eliminate every hitch; cap dynamic lights and particle counts
with graceful degradation.
Gate: steady 60 FPS at 1080p on High with a full combat encounter among set
pieces; Performance preset runs well on weak GPUs; no stutters.

## P13 — QA + docs (~40 min)

Tasks: a full playtest pass of every system and state; fix the bug list; finalize
`README.md` (what it is, how to run, controls, presets), `CREDITS.md`,
`BUILD_JOURNAL.md`, `TODO.md`; capture a set of beauty screenshots and at least
one GIF into `screenshots/`; final commit; write the Morning Report.
Gate: the Definition of Done (docs/08) passes in full.

---

When P0 through P13 are complete and the Definition of Done passes, move to
`docs/07-BACKLOG.md` and keep building until the night ends. You do not stop.
