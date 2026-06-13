# AETHELON — Drift of the Dying Stars

A cinematic 3D space game that runs in the browser. Built with Three.js +
TypeScript + Vite. This repository is set up for an unattended, multi-hour,
overnight autonomous build by Claude Code.

> Status: scaffolded (Phase 0 done). A working color-managed ACES render core,
> fixed-timestep loop, input, selective HDR bloom, a debug panel, an FPS overlay,
> and the core utility modules are in place and build clean. The full build brief
> lives in `CLAUDE.md` (auto-loaded by Claude Code) and the deep-dive specs in
> `docs/`. The rest of the game is created during the overnight session.

## Run the scaffold right now

```
npm install
npm run dev
```

You should see a metallic knot reflecting a generated environment, a bloom-lit
proto-star, and a starfield, with an FPS overlay (toggle F3) and a debug panel
(toggle the backtick key). This proves the render pipeline; the overnight build
replaces the placeholder scene with the real game.

## How to start the overnight build

1. Open Claude Code in this folder (so `CLAUDE.md` loads automatically).
2. Use the most permissive mode you are comfortable with so it does not stop for
   permission prompts overnight.
3. Paste the kickoff prompt from `.claude/KICKOFF-PROMPT.md` as your first
   message, then let it run.

## How to run the game (after the build)

```
npm install
npm run dev
```

Open the local URL it prints. For a production build: `npm run build && npm run
preview`.

## Controls (default)

Mouse aims. Left click fires; right click holds to lock and releases to fire
missiles. W/S throttle, Shift boost, Space brake, A/D roll, F ability, Tab cycle
target, C camera, H toggle HUD, Esc pause, R restart, backtick opens the debug
panel. Full list in the in-game pause menu.

## Project map

- `CLAUDE.md` — the master autonomous build contract (auto-loaded).
- `docs/01-DESIGN-BIBLE.md` — the game design.
- `docs/02-VISUAL-TARGET.md` — the rendering and post-processing look.
- `docs/03-ANIMATION-SPEC.md` — motion, animation, camera, physics feel.
- `docs/04-SHADER-COOKBOOK.md` — every hero shader and its technique.
- `docs/05-ARCHITECTURE.md` — engine structure and data flow.
- `docs/06-PHASE-PLAN.md` — the ordered build plan and acceptance gates.
- `docs/07-BACKLOG.md` — stretch goals.
- `docs/08-DEFINITION-OF-DONE.md` — the final checklist.
- `BUILD_JOURNAL.md` — the build log and Morning Report.
- `TODO.md` — the live task list.
- `.claude/KICKOFF-PROMPT.md` — paste this to start the session.

## Credits

See `CREDITS.md` for any third-party CC0 assets used.
