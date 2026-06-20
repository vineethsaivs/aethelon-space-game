# AETHELON, Drift of the Dying Stars

This file is read by every Claude Code session in this folder. It is the operating
contract for an existing, complete, running game and how to extend it without
breaking it. Read it fully before editing.

## What this is

A cinematic 3D space game that runs entirely in the browser: Vite + TypeScript
(strict) + Three.js (WebGL2), custom GLSL for every hero visual, and the Web Audio
API for all sound. Everything is procedural; there are zero downloaded, paid, or
sampled assets. The player flies a scout through visually distinct dying-star
systems, dogfights enemies, dives wormholes, refits with salvage, and fights a
capital-ship boss, with real win and lose states.

Run: `npm install && npm run dev` (serves http://localhost:5173).
Build: `npm run build && npm run preview`.

## The North Star (this overrides convenience)

One success metric: a person opens it and says "how is this running in a browser?"
It is a visual showcase first and a game second. Chase the feeling of a sci-fi
film's opening shot, not a tech demo. Three things carry the wow, in order:
(1) lighting and post-processing, (2) animation and camera motion, (3) particle and
shader spectacle. Invest accordingly. Subtlety wins: deep blacks, controlled color,
physical light, restraint. An over-bloomed, over-saturated, over-aberrated frame
reads as amateur. Every frame should be screenshot-worthy. Nothing on screen ever
sits perfectly still.

## Where everything is

- `DEVELOPMENT_LOG.md` is the exhaustive technical reference: architecture, every
  module, every shader technique, every bug and fix, and the recovery incidents.
  Read it before any non-trivial change.
- `DESIGN.md` is the locked game design. `BUILD_JOURNAL.md` is the timestamped log.
- `docs/01..08` are the original design bible, visual target, animation spec, shader
  cookbook, architecture, phase plan, backlog, and definition of done.
- Source map: `src/core` (loop, time, input, springs, pooling), `src/render` (post
  chain, chase camera, IBL, GPU probe), `src/world` (data-driven systems + celestial
  shaders), `src/entities` (ship, enemies, capital boss, projectiles, particles,
  explosions, shields), `src/gameplay` (combat hub, progression), `src/audio`,
  `src/ui` (HUD, menus), `src/config` (every tunable), `src/shaders/noise.ts`.

## Skills (use them; this is Claude Code at full power)

Invoke the matching skill before the task it names:

- `verify-game` after any code change, before committing.
- `safe-commit` for every git operation (the rules below are mandatory).
- `hero-shader` when adding any ShaderMaterial or GLSL.
- `star-system` when adding a playable system.
- `capture` to produce beauty shots or verify a frame.
- `perf-probe` after adding heavy VFX, to protect the 60fps budget.

For larger work, parallelize: spawn subagents for isolated leaf modules (a new
celestial shader, a self-contained VFX, a menu screen) against a FROZEN interface
you define, then integrate and verify yourself. Use the Workflow tool to fan out
several such modules and verify them adversarially. Keep the tightly coupled spine
(loop, flight, camera, combat, state machine) hand-authored.

## Safe git protocol (mandatory, learned the hard way)

NEVER run `pkill -9 git`. SIGKILL mid-write corrupts `.git` (it once deleted the
master ref and the index). Run git serially, never in parallel background tasks. On
a stuck lock, remove the stale lock file and retry; do not kill processes. Stage
explicitly (`git add src docs scripts screenshots .claude *.md`), never `git add -A`
that walks node_modules. See the `safe-commit` skill for the retry loop and the
plumbing-based recovery if a ref or index is damaged. Chrome is safe to SIGKILL; git
is not.

## Build discipline

- The build must run cleanly at every commit. Verify with `npm run build` and
  capture the REAL exit code (`> /tmp/b.txt 2>&1; echo $?`); a pipe like `| tail`
  masks failures (that once hid a red build).
- Strict TypeScript, no `any` sprawl. Beware `as const` config objects: annotate
  mutable fields as `number` and cast records through `unknown`.
- Pool everything that spawns; zero allocation in the per-frame hot path; reuse
  scratch vectors. Animate in the fixed 120Hz step, render once per frame.
- Gate heavy passes and high counts behind the quality presets in
  `config/visuals.ts`. Degrade counts and raymarch steps before dropping frames.
- No placeholders the player can see: no grey boxes, no "coming soon", no
  console.log stand-ins. If you stub internally it must still look intentional.

## Working rhythm

Read the relevant module and `DEVELOPMENT_LOG.md`, make the change, run `verify-game`,
capture a frame and judge it by eye, tune toward "expensive film", then `safe-commit`
with a clean conventional message. Keep `BUILD_JOURNAL.md` current. Commit small and
often. When extending the spectacle, be limitless on beauty but never ship a broken
build; degrade gracefully and log any compromise.

## Style

No em dashes anywhere (writing, code, comments, UI text, commits). Use commas,
colons, parentheses, or separate sentences. Match the comment density and idiom of
the surrounding code: a concise technique-summary header on each module that
references the relevant doc.
