# 08 — DEFINITION OF DONE

The game is finished only when EVERY box below is true. Verify each by actually
running and looking, not by assuming. If any box fails, it goes back on `TODO.md`
and you keep working. Only after all boxes pass do you move to the backlog, and
only after the night is genuinely spent do you write the Morning Report.

## Runs and builds

- [ ] `npm install && npm run dev` works on the first try.
- [ ] `npm run build && npm run preview` produces and serves a working bundle.
- [ ] `npm run typecheck` passes (strict TS, no `any` sprawl).
- [ ] The browser console is free of errors and warnings during normal play.
- [ ] No uncaught exception can black-screen the game; subsystems fail soft.

## The look

- [ ] HDR + ACES + correct color management; the image is rich, not flat.
- [ ] The full post chain is present, tuned, and not overdone (no bloom-blowout,
      no garish chromatic aberration).
- [ ] Selective bloom affects only true emissives.
- [ ] Sun, nebula, gas giant + self-shadowing rings, black hole with lensing,
      asteroid field, and wormhole are all present and each looks like a hero
      asset.
- [ ] The title screen looks like a film trailer (live cinematic flythrough).
- [ ] Every frame during normal play is screenshot-worthy.

## The motion

- [ ] Flying feels weighty and great; the ship banks and settles like a jet.
- [ ] The chase camera is cinematic (spring lag, look-ahead, speed-FOV, trauma
      shake, hit-stop).
- [ ] Explosions are multi-stage and punchy; debris tumbles with real momentum.
- [ ] Nothing on screen ever sits perfectly still; secondary motion everywhere.
- [ ] The wormhole transition is a genuine highlight.
- [ ] No linear interpolation where a spring or eased curve belongs; nothing pops.

## The game

- [ ] At least two visually distinct, fully playable star systems.
- [ ] A full run plays start to finish: drop-in, combat, objective, wormhole,
      upgrade, next system, and a real win and a real lose state.
- [ ] At least two to three enemy archetypes with working AI that leads its shots
      and is fun to fight.
- [ ] A capital ship with tracked, destructible turrets and a staged death.
- [ ] Weapons, shields, hull, energy/heat, lock-on missiles, and targeting all
      work.
- [ ] Scoring with a combo multiplier; a stylish run-summary screen; instant
      restart; a persisted high score.

## HUD, menus, options

- [ ] Diegetic glowing HUD: reticle + lead indicator, bars, 3D radar, off-screen
      threat arrows, objective waypoint, damage feedback.
- [ ] Title, pause, settings, upgrade, and run-summary screens all work with
      eased transitions (no hard cuts).
- [ ] Settings actually change the game: three quality presets, volumes, FOV,
      motion-blur toggle, shake intensity, colorblind + reduce-flashing options.

## Audio

- [ ] Every key action has a sound; engine pitch tracks throttle.
- [ ] An ambient bed plus combat music that rises and falls.
- [ ] Master/SFX/music volumes and mute all work; the mix is balanced.

## Performance

- [ ] Steady 60 FPS at 1080p on the High preset during a full combat encounter
      among the set pieces.
- [ ] Performance preset runs smoothly on a weak GPU; the startup probe picks a
      sane default.
- [ ] No GC hitches; the projectile/particle/debris hot path allocates nothing
      per frame.

## Docs and delivery

- [ ] `README.md` explains what it is, how to run it, the controls, and the
      presets.
- [ ] `DESIGN.md`, `CREDITS.md`, `BUILD_JOURNAL.md`, and `TODO.md` exist and are
      accurate.
- [ ] `screenshots/` has several beauty shots and at least one GIF.
- [ ] Git history shows steady, clean commits across every phase.
- [ ] The Morning Report is written (in `BUILD_JOURNAL.md` and as the final chat
      message): summary, run command, controls, what was built per phase, what
      looks best, anything deferred and why, a "what I'd do next" list, and the
      screenshot paths.

When all of the above are checked, keep going on the backlog. The build is the
deliverable; the human should wake up, run one command, and say "wow".
