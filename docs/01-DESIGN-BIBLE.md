# 01 — DESIGN BIBLE

The complete game design. Read it, then distill the locked version into
`DESIGN.md` at the project root within the first 30 minutes. You may improve on
any of this, but lock your decisions early and then build without re-litigating.

---

## 1. Pitch

**AETHELON — Drift of the Dying Stars.** You pilot the last Aethelon-class scout
through a galaxy whose stars are going out. Each run is a flight through a
collapsing star system: explore, fight off scavenger drones and capital ships,
survive set-piece hazards, and dive through a wormhole to the next, more
spectacular system, chasing the rumor of the last living star. Short, intense,
replayable, gorgeous.

Genre: cinematic 6-degrees-of-freedom space flight, arcade dogfighting, light
exploration, run-based progression. Single player. Browser. Mouse + keyboard,
with gamepad support as a stretch goal.

Tone: awe and melancholy. Beautiful death of light. Not grimdark, not goofy.
Think reverent and cinematic. The visuals tell the story; keep text minimal.

---

## 2. The core loop (must be fully playable)

1. **Drop in** to a star system with a short cinematic camera move, then hand
   control to the player.
2. **Fly** with a juicy, weighty flight model through a sector dense with
   celestial set pieces (sun, nebula, gas giant, asteroid field, derelicts).
3. **Engage**: enemies arrive in waves tied to objectives. Dogfight with lasers
   and lock-on missiles; manage shields, hull, and weapon energy/heat.
4. **Complete the system objective** (for example: defend a stranded light-ark,
   destroy a scavenger capital ship, survive a solar flare event, then reach the
   wormhole).
5. **Warp** through the wormhole in a spectacular transition to the next system.
6. **Upgrade** between systems by spending salvage on speed, weapons, shields,
   hull, or special abilities.
7. **Death** ends the run with a stylish summary screen. **Restart** is instant.
8. Difficulty and visual drama escalate each system. The final designed system
   is the showpiece.

The loop must be satisfying within the first 60 seconds of play. A new player
should be smiling at how the ship feels before they even fight anything.

---

## 3. Systems / worlds

Ship at least **two** fully distinct, beautiful systems (Definition of Done).
Aim for three if time allows. Each system is an art-directed mood, not a reskin.

- **System I — "Emberfall":** a swollen dying red giant bleeding god-rays, warm
  amber-to-crimson palette, drifting ember particles, a banded gas giant with
  bright rings, a sparse asteroid belt. Tutorial-grade combat. Calm, awe-first.
- **System II — "The Maw":** a black hole with strong gravitational lensing,
  cold blue-violet palette, a dense tumbling asteroid field funneling into the
  accretion disk, derelict capital ships, a gravity-current hazard that pulls
  the player. Heavier combat, a mini-boss.
- **System III (stretch) — "Last Light":** a pristine blue-white living star, a
  vivid aurora-lit nebula, the boss capital ship with destructible turrets, the
  emotional climax. Full spectacle budget.

Each system defines: a skybox/nebula palette, key light color and direction, a
hero celestial object, an enemy mix, an objective, and a hazard.

---

## 4. The player ship

- Sleek, asymmetric scout silhouette readable from behind (the player sees its
  back constantly). Emissive engine nacelles, a glowing cockpit, animated
  control surfaces, a subtle hull-panel normal map.
- Three engine states with distinct trail length and color temperature: cruise,
  boost, brake.
- Banking model: the visual mesh rolls into turns and pitches with input,
  independent of the heading vector, then springs back to neutral. This is the
  number-one thing that sells "this feels like a real ship". See docs/03.
- Damage states: shield ripple on hit, hull scorch decals, smoke trail and
  sparking when below 30% hull, engine sputter near death.

### Flight model (arcade, weighty, tunable)

- 6DOF: pitch, yaw, roll, plus throttle (forward/back), with strafe as a stretch.
- Mouse aims a flight cursor; the ship eases toward it (not 1:1) for a weighty
  feel. Keyboard for roll, throttle, boost, brake, fire, missiles, abilities.
- Inertia and drag: the ship carries momentum, eases to new headings, and has a
  satisfying boost with a brief cooldown and an FOV/chromatic punch.
- All constants (turn rate, acceleration, drag, boost multiplier, FOV punch,
  bank angle, spring stiffness) live in one `config/flight.ts` so balancing is a
  single file. Tune for "I never want to stop flying this".

---

## 5. Combat

- **Primary:** rapid plasma cannons. Converging bolts, glow + light + bloom,
  tracer streak, energy or heat cost, overheat lockout if spammed.
- **Secondary:** lock-on missiles. Hold to acquire one or more locks (reticle
  animates), release to fire a salvo that arcs and tracks with proportional
  navigation, trailing smoke and light.
- **Defense:** directional or omni shield with a regen delay after taking
  damage, then a hull HP layer beneath. Shield impact plays a hex-ripple shader.
- **Optional ability:** a short time-dilation "drift" or an EMP burst, on
  cooldown, for flashy escapes. Stretch goal.
- Targeting: nearest-or-aimed target lock, a lead indicator showing where to
  shoot for moving enemies, off-screen threat arrows, and a 3D radar.

### Enemy archetypes (at least 2 to 3)

- **Scavenger drone:** fast, fragile, swarms, strafes, fires in bursts. Spawns
  in groups. Cheap to render in numbers via instancing where possible.
- **Gunship:** medium, armored, circles and lays sustained fire, occasional
  missile. The bread-and-butter threat.
- **Capital ship / turret platform (set piece + boss):** large, slow, with
  multiple independently targetable, destructible turrets that track the player
  with eased rotation. Killing turrets opens its core. The System II mini-boss
  and System III boss.

AI uses steering behaviors (seek, flee, pursue with prediction, evade, separate,
wander) blended per archetype, plus a simple state machine (idle → engage →
reposition → retreat). Enemies lead their shots based on player velocity.
Believable, not perfect: they should miss enough to be fun.

---

## 6. Progression and economy

- Killing enemies and finding salvage caches grants **salvage** (currency).
- Between systems, an upgrade screen spends salvage on: engine (top speed +
  boost), weapons (fire rate, damage, heat capacity), shields (capacity +
  regen), hull (HP), and one unlockable ability.
- A run is a sequence of systems; death ends it; the summary shows systems
  cleared, enemies destroyed, salvage earned, time, and a final score with a
  combo multiplier for chained kills.
- No meta-progression required for the night, but a persisted high score in
  localStorage is a nice, cheap touch.

---

## 7. Objectives and hazards (per system)

Rotate among these so systems feel different:

- **Defend:** keep a stranded light-ark alive for N waves.
- **Destroy:** take down a scavenger capital ship (kill its turrets, then core).
- **Survive:** weather a timed solar-flare or gravity-surge event while fighting.
- **Reach:** navigate a hazard (asteroid funnel, gravity current) to the wormhole.

Hazards: solar flares (bright bloom pulse + damage zone), asteroid collisions,
black-hole gravity pull near The Maw, ring debris near the gas giant.

---

## 8. Pacing of a single run (target ~8 to 15 minutes)

Awe (drop-in, look around) → first easy fight (learn controls) → objective ramp
→ set-piece hazard → wormhole spectacle → upgrade beat → repeat harder → boss →
victory or death summary. Every system should open with a held cinematic beat
before combat, so the player always gets to breathe and admire the view.

---

## 9. Controls (default, list them in the README and pause menu)

- Mouse: aim flight cursor. Left click: fire primary. Right click: hold to lock,
  release to fire missiles.
- W/S or scroll: throttle up/down. Shift: boost. Space or Ctrl: brake.
- A/D: roll. Q/E: optional strafe. F: ability. Tab: cycle target. R: restart on
  death. Esc: pause. C: camera mode. H: toggle HUD. Backtick: debug panel.
- Gamepad (stretch): left stick aim, triggers throttle/boost, face buttons fire.

---

## 10. Accessibility and options

Motion-blur toggle, camera-shake intensity slider, FOV slider, master + SFX +
music volume, three quality presets, a colorblind-safe HUD palette option, and a
"reduce flashing" toggle that tames the brightest bloom pulses. These are cheap
and they matter; include them in the settings menu.
