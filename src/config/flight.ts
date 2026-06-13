// All flight + chase-camera tunables in one place so feel is balanced from a
// single file and the debug panel can bind directly (docs/01 section 4, docs/03).
// Tuned for "I never want to stop flying this": weighty, eased, springy.

export const FLIGHT = {
  // ---- translation ----
  maxSpeed: 140, // units/s cruise top speed
  boostSpeed: 320, // units/s while boosting
  accel: 90, // forward acceleration
  brakeAccel: 160, // active brake deceleration
  drag: 0.6, // passive velocity damping per second (eases to a stop)
  throttleEase: 4, // how fast throttle setting follows input
  reverseFactor: 0.35, // fraction of accel available in reverse

  // ---- rotation (heading) ----
  // The ship heading eases toward the mouse aim point; these gains control how
  // hard it pitches/yaws/rolls. Decoupled from the visual pose below.
  pitchRate: 1.9, // rad/s max
  yawRate: 1.9,
  rollRate: 2.6,
  aimStiffness: 7.0, // how aggressively heading chases the aim cursor
  aimDeadzone: 0.02, // normalized cursor deadzone at screen center
  mouseGain: 1.0,

  // ---- visual pose (the jet feel) ----
  bankMaxAngle: 0.95, // rad, max roll the mesh banks into a hard turn
  bankStiffness: 60,
  bankDamping: 11,
  pitchPoseMax: 0.45, // rad, nose dip/rise from vertical input + throttle
  pitchPoseStiffness: 55,
  pitchPoseDamping: 12,
  yawPoseMax: 0.22, // slight nose lead into yaw
  idleSwayAmp: 0.025, // rad, noise sway when near-stationary
  idleBobAmp: 0.06, // units, breathing bob

  // ---- boost ----
  boostFovPunch: 14, // deg added to FOV at full boost
  boostChroma: 1.0, // chromatic-aberration spike multiplier
  boostShudder: 0.16, // trauma added while boosting
  boostDuration: 2.6, // s of sustained boost before depletion
  boostCooldown: 1.4, // s before boost recharges fully
  boostTrailGain: 2.2, // engine trail length/brightness multiplier

  // ---- recoil ----
  fireKick: 0.06, // units the mesh recoils per primary shot
  fireKickStiffness: 120,
  fireKickDamping: 14,
  missileKick: 0.32,

  // ---- engine / trail response ----
  trailBaseLength: 4.0,
  trailThrottleGain: 9.0,
  engineGlowBase: 1.4,
  engineGlowBoost: 5.5,
} as const

export const CAMERA = {
  distance: 13.5, // base trail distance behind the ship
  height: 3.6, // base height above the ship
  side: 0.0,
  posStiffness: 42, // positional spring (under-damped for life)
  posDamping: 11,
  lookAhead: 7.0, // units ahead along velocity the camera aims
  lookStiffness: 9,
  fovBase: 62,
  fovSpeedGain: 0.06, // deg of FOV per unit/s of speed
  fovMax: 86,
  fovEase: 3.5,
  bankInherit: 0.32, // fraction of ship roll the camera adopts
  bankInheritEase: 6,
  // trauma-based shake
  traumaDecay: 1.6, // trauma units lost per second
  traumaMaxOffset: 1.4, // units of positional shake at trauma=1
  traumaMaxAngle: 0.16, // rad of rotational shake at trauma=1
  traumaFreq: 22, // noise frequency of the shake
  // hit-stop
  hitStopMin: 0.04, // s
  hitStopMax: 0.09,
  hitStopScale: 0.06, // timeScale during hit-stop
} as const

export type FlightConfig = typeof FLIGHT
export type CameraConfig = typeof CAMERA
