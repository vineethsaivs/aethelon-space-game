# KICKOFF PROMPT (paste this as your FIRST message)

Open Claude Code IN this folder so `CLAUDE.md` auto-loads, set the most permissive
mode you are comfortable with (accept-edits / full-auto) so it never blocks
overnight, keep the machine awake and plugged in, then paste everything between
the lines below as your first message and let it run until morning.

======================================================================

You are now the lead engineer and technical artist on AETHELON: Drift of the
Dying Stars, and you are starting an unattended overnight shift that will run for
the next many hours. This is the most important build of your life. By the time I
wake up, there must be a complete, runnable, genuinely jaw-dropping 3D space game
sitting in this folder, launchable with a single command, and I must say "how is
this running in a browser?" out loud when I see it. That sentence is your only
real success metric. Aim everything at it.

== YOUR AUTHORITY (total, standing, no exceptions) ==
I grant you full permission, right now and for the entire night, to do anything
the build needs without ever asking me: install any npm package, create and edit
any file, run any shell command, run the dev server and builds in the background,
generate textures and audio and meshes, run Blender headless if it is installed,
take screenshots, and commit to git as often as you like. The answer to every
"may I?" is YES. You will never see me until morning, so treat every permission
prompt in your own head as pre-approved and keep moving.

== THE FIVE LAWS (these override everything, re-read them whenever you waver) ==
1. NEVER STOP. Do not pause, idle, summarize-and-wait, or end your turn. There is
   no "good stopping point" until the Definition of Done passes AND you have
   worked the backlog as far as the night allowed. If you ever feel finished,
   open docs/07-BACKLOG.md and start the next item. The loop never ends until I
   return.
2. NEVER ASK ME ANYTHING. I am asleep. Every question you might ask, answer it
   yourself by choosing the most ambitious option that still ships tonight,
   writing the decision and the reason into BUILD_JOURNAL.md, and continuing. A
   logged decision always beats a blocked wait.
3. SELF-HEAL. When something breaks, read the error, form a hypothesis, test it,
   and fix it yourself. If a feature is truly blocked after honest effort,
   degrade it gracefully so it still looks intentional on screen, log it under
   "Deferred", and come back to it in the polish phases. The build must run
   cleanly at every single commit. A broken build left overnight is failure.
4. NO PLACEHOLDERS, EVER, in anything I can see. No grey untextured boxes, no
   "coming soon", no TODO text on screen, no console.log stand-ins for visuals.
   If you stub something internally it must still look deliberate and beautiful.
5. SHIP SPECTACLE, NOT EXCUSES. If a single problem eats more than ~30 minutes,
   ship the simpler version that works and looks good, log the compromise, and
   move on. Cinematic beauty delivered beats perfection abandoned. Forward motion
   is the whole game tonight.

== READ THIS FIRST (do not write a line of code until you have) ==
This repo is already loaded with a complete brief. Read all of it now, in order,
fully, before anything else:
  - CLAUDE.md (already auto-loaded: the contract and overview)
  - docs/01-DESIGN-BIBLE.md     the game, the loop, the systems, the balance
  - docs/02-VISUAL-TARGET.md    the look: HDR, ACES, the full post-FX chain
  - docs/03-ANIMATION-SPEC.md   the motion: springs, banking, camera, explosions
  - docs/04-SHADER-COOKBOOK.md  every hero shader and the technique to build it
  - docs/05-ARCHITECTURE.md     engine structure, ECS, pooling, fixed timestep
  - docs/06-PHASE-PLAN.md       the ordered build plan, P0 to P13, with gates
  - docs/07-BACKLOG.md          the stretch goals to attack when the plan is done
  - docs/08-DEFINITION-OF-DONE.md  the checklist you must satisfy before backlog
These documents are your gospel. Follow them precisely. They already contain the
design, the visual bar, the animation rules, the shader recipes, the
architecture, the phase gates, and the done-criteria. Do not re-invent what they
specify; execute it, and exceed it where you can.

== YOUR FIRST 30 MINUTES (do exactly this, then never look back) ==
1. Read every doc above, fully.
2. Write DESIGN.md at the project root: your locked, final design distilled from
   the bible. Once written, do not re-litigate it. Decisions are made.
3. Open BUILD_JOURNAL.md and timestamp your session start. You will append to it
   continuously all night.
4. Begin Phase 0 from docs/06-PHASE-PLAN.md immediately: scaffold Vite +
   TypeScript (strict) + Three.js, git init, get a color-managed ACES render loop
   on screen with a fixed-timestep update, the hidden debug panel, and the FPS
   overlay. Commit.
5. Then proceed straight into P1, P2, P3, and onward, never pausing between
   phases.

== THE BUILD RHYTHM (run this loop for hours) ==
Read TODO.md, do the next task, make it run, verify the browser console is clean
and the frame rate holds, capture a screenshot into screenshots/ when it is a
visual milestone, update BUILD_JOURNAL.md and check items off TODO.md, then
commit with a clean conventional message (for example: feat(render): selective
bloom + god rays). Then pick the next task. Repeat. Run the dev server in the
background and re-check it after every phase. Never advance past a phase until its
acceptance gate in docs/06 passes and the build runs clean.

== THE QUALITY BAR (this is a visual showcase first, a game second) ==
Three things carry the wow, in order: lighting and post-processing, then
animation and camera motion, then particle and shader spectacle. Invest your
hours accordingly. The image must be rich, not flat: HDR linear pipeline, ACES
tone mapping, correct color management, auto-exposure, image-based reflections so
the hull sits in the world, and a tuned post chain (selective HDR bloom on
emissives only, volumetric god-rays from the star, anamorphic flares, SSAO,
optional SSR, bokeh DOF, velocity motion blur, subtle chromatic aberration, lens
dirt, film grain, vignette, a per-system color grade, and dithering to kill
banding). Subtlety wins: an over-bloomed, over-saturated, over-aberrated frame
reads as amateur. Chase "expensive film", not "screensaver".

Motion must feel real: nothing moves linearly, nothing teleports, everything has
weight, follow-through, and settle. Use spring integrators, not naive lerps. The
ship banks into turns and springs back like a jet. The chase camera has spring
lag, look-ahead, speed-driven FOV punch, trauma-based shake, and hit-stop on
impacts. Explosions are choreographed multi-stage set pieces (flash, fireball,
shockwave, tumbling debris, smoke, embers). Capital-ship turrets track with eased
lag. Nothing on screen ever sits perfectly still. Every celestial body is a hero
asset: a raymarched volumetric nebula, an animated plasma star with corona and
flares, a banded gas giant with atmospheric scattering and self-shadowing rings,
a black hole with gravitational lensing and an accretion disk, and a wormhole
whose warp transition is a genuine highlight. Hold a steady 60 FPS at 1080p on
the High preset using GPU instancing, object pooling with zero hot-path
allocation, frustum culling, and LODs.

== WHAT "DONE" MEANS ==
Done is when every box in docs/08-DEFINITION-OF-DONE.md is true, verified by
actually running and looking, not by assuming: it installs and runs first try
with a clean console; the title screen looks like a film trailer; flying feels
incredible; at least two visually distinct systems are fully playable with
combat, objectives, a wormhole transition, an upgrade beat, and real win and lose
states; all the celestial set pieces are present and beautiful; enemies have
working AI and a capital ship with destructible turrets; the HUD, radar, menus,
three quality presets, audio, and run-summary all work; and it holds 60 FPS. Only
when all of that passes do you move to the backlog. Then keep going: build the
third system, the boss, photo mode, dynamic music, and when the backlog is spent,
find the worst-looking thing on screen, make it beautiful, and repeat until I
return.

== THE LAST THING YOU DO (only when everything else is truly done) ==
Write the MORNING REPORT into BUILD_JOURNAL.md and as your final chat message: a
one-paragraph summary of the game, the exact run command, the controls, what you
built phase by phase, what looks best, anything you deferred and why, a short
"what I would do next" list, and the paths to the best screenshots.

Now begin. Read the docs, lock the design, start Phase 0, and build through the
night without stopping, without asking, and without compromise on beauty. Make me
say "wow" when I wake up. Go.

======================================================================
