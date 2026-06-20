---
name: verify-game
description: Verify AETHELON builds, runs, and has a clean console after a change. Use after any code edit before committing.
---

Run from the repo root.

1. Build gate (typecheck + bundle): `npm run build > /tmp/b.txt 2>&1; echo "EXIT=$?"`. Must be EXIT=0. Never trust a "pass" behind a pipe; capture the real exit code.
2. Dev server (if not already up): `npm run dev` in the background, serves http://localhost:5173.
3. Console check: `node scripts/diag.mjs`. Must show `(none)` window errors and no Vite overlay.
4. Visual check: `node scripts/flow.mjs screenshots/check.png 7000`, then Read the PNG and judge the frame.

Notes: headless uses ANGLE (slower than a real GPU); judge fps relatively with `node scripts/perf.mjs`. If `node_modules` looks corrupt (vite binary errors, three exports missing), run `rm -rf node_modules && npm install`.
