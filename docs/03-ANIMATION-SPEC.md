# 03 — ANIMATION & MOTION SPEC

Motion is what separates "a 3D scene" from "alive". This is the most important
document for making the game feel real and expensive. The rule: **nothing moves
linearly, nothing teleports, everything has weight, follow-through, and settle.**
Every motion has anticipation, action, and reaction. Borrow the animation
principles of the masters (squash and stretch, anticipation, follow-through and
overlapping action, ease in/out, arcs, secondary action, exaggeration) and apply
them to a space game.

---

## 1. Foundations: how motion is computed

- **Frame-rate independent.** Drive every animation by delta time, not frame
  count. Use a fixed-timestep simulation (for example 120 Hz) with interpolated
  rendering so motion is smooth and deterministic regardless of display refresh.
- **Springs over lerps.** Replace naive `lerp(a, b, 0.1)` with critically-damped
  or under-damped spring integrators (stiffness + damping + mass). Springs give
  natural acceleration, overshoot, and settle. Build a tiny reusable spring
  utility for scalars, vectors, and quaternions and use it everywhere: camera,
  ship banking, HUD elements, reticles, UI transitions.
- **Easing curves.** For scripted/timed motion (cinematics, UI, explosions) use a
  shared easing library (easeOutCubic, easeInOutQuint, easeOutBack for a little
  overshoot, easeOutElastic sparingly). No linear timing on anything a player
  sees except constant rotation.
- **Quaternion slerp** for all 3D rotations to avoid gimbal lock and get smooth
  arcs. Never euler-lerp a rotation that matters.
- **Noise-driven idle.** Layer low-amplitude Perlin/simplex noise onto cameras,
  idling ships, floating debris, and the HUD so nothing is ever perfectly still.
  Stillness reads as dead.

---

## 2. The player ship (the feel the whole game rests on)

The ship's **heading** (where it flies) and its **visual orientation** (how the
mesh is posed) are decoupled. Heading eases toward the aim cursor via a spring;
the mesh then adds expressive pose on top:

- **Bank into turns.** Roll the mesh into horizontal turns proportional to yaw
  rate (a hard right turn banks the ship steeply right), spring back to level
  when input stops. This is the single most important animation in the game.
  Tune the max bank angle and spring stiffness until it feels like a jet.
- **Pitch attitude.** Nose dips/rises with throttle changes and vertical aim;
  small, springy.
- **Throttle response.** Engine nacelles flare (emissive intensity + trail
  length + light) on acceleration with a brief lag, and dim/contract on braking.
  Boost adds an afterburner bloom, an FOV punch, a chromatic spike, and a body
  shudder that decays.
- **Recoil.** Firing kicks the mesh back slightly and shakes the camera a touch;
  it springs back. Missiles give a heavier, slower kick.
- **Idle life.** Subtle noise sway and a slow breathing bob when near-stationary.
- **Control surfaces.** Animate small flaps/fins reacting to turn input
  (procedural, driven by the same input signals). Optional but it sells realism.
- **Damage motion.** Below 30% hull: an intermittent stutter/jitter, a smoke
  trail with drift, sparks, and an engine sputter (trail flickers). Near death:
  a slow tumble tendency the player must correct.

All of the above are procedural, driven by the input and physics state, not
baked clips. Expose every gain/stiffness in `config/flight.ts`.

---

## 3. The camera (half the cinematic feel)

A spring-arm chase camera, never rigidly parented:

- **Positional spring** trails the ship with lag, so quick maneuvers let the ship
  pull ahead before the camera catches up. Slightly under-damped for life.
- **Look-ahead.** The camera aims slightly ahead of the ship along its velocity,
  and leads into turns, so the player sees where they are going.
- **Speed FOV.** FOV eases up with speed and punches on boost, then eases back.
- **Banking inheritance.** The camera partially inherits the ship's roll so
  turns feel immersive, but damped so the horizon never spins nauseously.
- **Trauma-based shake.** Maintain a `trauma` scalar [0..1]; events add trauma
  (firing a little, explosions nearby a lot, taking damage a lot). Shake
  magnitude = trauma squared, driven by Perlin noise on position and rotation, decaying
  over time. This is far better than random jitter. Expose an intensity slider
  and respect it.
- **Hit-stop.** On a kill or heavy hit, freeze or heavily slow the simulation for
  ~40 to 90 ms, then resume. Tiny, but it makes impacts feel meaty.
- **Camera modes:** chase (default), cockpit (stretch), cinematic orbit (for
  title and drop-ins), photo (stretch). Transitions between modes are eased
  blends, never cuts.
- **Drop-in cinematic.** Each system starts with a scripted eased camera move
  (sweep past the hero celestial object, settle behind the ship, hand over
  control) using keyframes + easing. Skippable.

---

## 4. Enemies and capital ships

- **Drones:** banking turns like the player (smaller, snappier), thruster flares
  on acceleration, a violent spin-out tumble on death before exploding.
- **Gunships:** heavier, slower eased turns, recoil on firing, a stagger when
  shields break.
- **Capital ships:** slow, massive, with independently animated parts:
  - **Turrets** track the player with eased rotation on two axes (base yaw +
    barrel pitch), with a slight tracking lag and a clamped range so they look
    mechanical and heavy. Recoil per shot. When destroyed: a local explosion,
    the turret droops/locks, sparks, smoke.
  - **Running lights** pulse; engine banks glow and flicker.
  - **Death sequence:** staged. Secondary explosions walk across the hull over a
    couple of seconds, panels blow off and tumble, the hull cracks with emissive
    seams, then a final flash, shockwave, and a slow drifting debris field.
    This sequence is a set piece; choreograph it with timed easing.
- Use skeletal rigging or hierarchical transforms (parented `Object3D`s) for
  multi-part ships so parts animate independently. If you generate models in
  Blender, rig turrets as bones/empties and drive them procedurally in-engine.

---

## 5. Weapons and projectiles

- **Plasma bolts:** stretched along velocity (motion-streak), additive glow, a
  point light, a faint trail, and a fast-fading muzzle flash at spawn. Convergent
  aim toward the lock point.
- **Missiles:** an eased launch (drop then ignite), a curving pursuit using
  proportional navigation (lead the target, not chase its current position) with
  a banking model on the missile itself, a thick smoke trail, and a hard
  detonation.
- **Impacts:** an oriented decal/flash on the surface, sparks along the surface
  normal, and a brief shield hex-ripple if it hit a shield.
- Everything pooled; spawn and despawn animate (scale-in, fade-out), never pop.

---

## 6. Explosions and destruction (choreographed, multi-stage)

A good explosion is a timed sequence, not one puff:

1. **t=0** bright white flash sprite + a strong point light + screen trauma +
   hit-stop.
2. **t+30ms** fireball: expanding billboard cluster, hot core to cool edge color
   ramp, animated by an eased scale + a noise-distorted alpha.
3. **t+60ms** shockwave: a thin expanding ring (shader-distorted refraction if
   cheap, otherwise an additive ring) that fades as it grows.
4. **t+80ms** debris: pooled mesh shards with real angular momentum, tumbling and
   drifting outward, fading or burning out.
5. **t+150ms** smoke: alpha billboards drifting, expanding, dissipating with
   turbulent noise.
6. **t+300ms+** sparks and embers: small additive motes with gravity-less drift
   and flicker.

Layer them. Vary timing and scale by explosion size (a drone pop vs a capital
ship death are the same recipe at different magnitudes and durations).

---

## 7. Celestial and environmental motion

- **Sun:** surface plasma flows via scrolling domain-warped noise; corona
  breathes; occasional flare arcs animate out and fade.
- **Gas giant:** banded atmosphere flows at different speeds per band (shader
  time scroll); the great-storm spot rotates slowly; rings shimmer and the
  shadow band creeps as the system "rotates".
- **Nebula:** slow multi-layer parallax drift, internal turbulence via animated
  noise, faint pulsing in denser pockets.
- **Black hole:** the accretion disk rotates with differential speed (faster
  inner), the photon ring shimmers, the lensing distortion subtly wobbles, and
  matter streams spiral inward.
- **Wormhole:** the tunnel walls flow and warp; entering and exiting is a big
  eased camera + FOV + chromatic + light-streak transition (a "jump to
  lightspeed" beat). Make this transition a highlight.
- **Asteroids:** each tumbles on a unique random axis at a unique rate (set once,
  integrated by delta time). Near ones drift; the field as a whole may slowly
  rotate around the hero object.
- **Ambient:** dust/embers stream past scaled by player speed; running lights and
  HUD elements flicker on subtle noise.

---

## 8. UI / HUD motion

- Elements ease in on spawn (slide + fade + a touch of overshoot), never pop.
- The crosshair and lead indicator track with a slight spring lag.
- Lock-on reticles animate: rings converge and snap with a confirm pulse + a
  sound. Multi-lock shows each lock acquiring in sequence.
- Bars (shield/hull/heat) ease toward their values and flash on change; the hull
  bar shakes on a big hit.
- Damage vignette pulses; directional hit indicators bloom from the hit angle and
  fade. The whole HUD glitches/desyncs briefly on heavy damage.
- Menu and screen transitions are eased crossfades or camera moves, never cuts.

---

## 9. Performance rules for animation

- Animate in the fixed-timestep update, render interpolated; never tie logic to
  the render frame.
- Pool everything that spawns (projectiles, particles, debris, decals, damage
  numbers). Zero allocation in the per-frame hot path; reuse vectors/quaternions.
- Cap concurrent dynamic lights and heavy particle emitters; degrade gracefully
  under load (reduce particle counts before dropping frames).
- Prefer GPU instancing and vertex/shader-driven animation (asteroid tumble,
  ring shimmer, nebula drift, starfield twinkle) over per-object CPU updates.
- Use spatial culling: do not update or animate off-screen, far-away entities at
  full rate.

---

## 10. The taste test

Before calling any motion "done", ask: does it have weight? Does it anticipate
and follow through? Does it ever sit perfectly still (it should not)? Would it
survive a slow-motion replay without looking robotic? If the ship feels like a
jet, the camera feels like a film, the explosions feel like impacts, and nothing
on screen is ever frozen, you have hit the bar.
