# 07 — BACKLOG (stretch goals)

When the phase plan is complete and the Definition of Done passes, you are NOT
done for the night. Work these in order of impact-per-hour. Each is independently
shippable: finish and commit one before starting the next, so the build is always
runnable. When this list is exhausted, do open-ended polish: find the worst-
looking thing on screen, make it beautiful, repeat. Never idle.

## Tier 1 — highest impact, do these first

1. **A third star system ("Last Light")** — the pristine living blue-white star,
   aurora nebula, the emotional climax. The payoff of the whole run.
2. **Boss encounter** — a giant capital ship with multiple destructible turrets,
   phases, and a choreographed multi-stage death set piece (docs/03 section 4).
3. **Photo mode** — free-fly camera, hide HUD, depth-of-field + exposure control,
   a "hide all UI and freeze" key. Makes the screenshots (and the human's
   reaction) far better.
4. **Dynamic music system** — layered stems that fade in/out with combat
   intensity and a swell on the boss and the wormhole.
5. **Cockpit camera mode** — an interior frame with a diegetic HUD projected on
   the glass; toggle with the existing camera-mode key.

## Tier 2 — depth and replay

6. **Second weapon type** and an **active ability** (time-dilation drift or EMP
   burst) with cooldown UI and VFX.
7. **More enemy archetypes** — a cloaking interceptor, a shielded bomber, a
   mine-layer. Each visually and behaviorally distinct.
8. **Salvage caches and secrets** hidden in asteroid fields and derelicts, with a
   scanner ping mechanic.
9. **A short scripted opening cinematic** before the title hands over control:
   the last scout launching as a star dies.
10. **Run modifiers / seeds** — share-a-seed, plus optional modifiers
    (iron-hull, double-enemies) for replay.

## Tier 3 — spectacle upgrades

11. **Near-planet atmospheric flight** — dive toward the gas giant with true
    in-scattering, clouds, and a speed-haze; pull back out to space.
12. **Screen-space reflections** on the hull, gated to Cinematic.
13. **Volumetric clouds** inside the densest nebula pockets (raymarched), gated
    to Cinematic.
14. **Destructible environment** — shootable asteroids that fracture into pooled
    debris; ring chunks that can be grazed.
15. **A supernova or solar-flare set-piece event** that reshapes the lighting of
    a whole system mid-fight.

## Tier 4 — platform and polish

16. **Gamepad support** with full rebinding and good defaults.
17. **Settings persistence** to localStorage (presets, volumes, options).
18. **Mobile/touch fallback** controls and an auto Performance preset on weak
    hardware.
19. **A short tutorial overlay** on the first system (fades after the player
    demonstrates each control).
20. **Subtle haptics / controller rumble** on hits and boost (if gamepad).

## Open-ended polish loop (after the backlog)

- Re-tune the color grade per system against the reference moods.
- Add more secondary motion anywhere something feels static.
- Improve the worst explosion, then the next worst.
- Add lens-flare variety and per-system lens dirt.
- Increase asteroid and particle variety where the frame budget allows.
- Hunt for any pop-in, hitch, or linear motion and fix it.
- Capture better screenshots and a longer GIF for the Morning Report.

Always: finish, verify it runs, commit, journal, then take the next item.
