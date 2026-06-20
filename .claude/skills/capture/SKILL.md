---
name: capture
description: Capture a screenshot or GIF of AETHELON via the headless QA harness. Use to produce beauty shots or verify a frame visually.
---

Dev server must be running (`npm run dev`). The harness drives the installed Chrome via puppeteer-core (a QA-only tool, not shipped). Install once if missing: `npm install --no-save puppeteer-core`.

- Title or menu shot: `node scripts/shot.mjs screenshots/x.png 3500`
- Steered flight + fire: `PRESS="Space" MOUSE="1100,470" node scripts/shot.mjs screenshots/x.png 7000 "KeyW,m0"` (m0 holds fire; MOUSE steers the flight cursor).
- Full flow (title to combat): `node scripts/flow.mjs screenshots/x.png 7000`
- Warp to upgrade to The Maw: `node scripts/warp.mjs`
- Capital boss: `node scripts/boss.mjs`
- GIF: `node scripts/gif.mjs` (captures frames, assembles with ffmpeg). Run it ALONE: only one headless Chrome at a time, concurrent instances deadlock the GPU.

Then Read the PNG and judge it by eye. Re-tune toward "expensive film": deep blacks, controlled color, restraint, intentional glow. If a launch hangs, kill stray Chrome with `pkill -9 -f "Google Chrome"` (Chrome is safe to SIGKILL; git is not).
