// Central time state. The Loop integrates the simulation in fixed steps and
// exposes an interpolation alpha so rendering stays smooth at any refresh rate.
// timeScale enables slow-motion abilities; the hit-stop timer (counted in REAL
// time by the Loop) briefly crushes the effective time scale on kills and heavy
// hits so impacts feel meaty (docs/03-ANIMATION-SPEC section 3).
export class Time {
  readonly fixedStep: number
  timeScale = 1
  elapsed = 0
  alpha = 0
  hitStopTimer = 0
  hitStopScale = 0.05

  constructor(fixedHz = 120) {
    this.fixedStep = 1 / fixedHz
  }

  // Crush time for `realSeconds` to `scale` of normal, then resume.
  triggerHitStop(realSeconds: number, scale = 0.05): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, realSeconds)
    this.hitStopScale = scale
  }

  // Effective scale this frame, after applying any active hit-stop. Advances the
  // hit-stop timer by the real frame time.
  effectiveScale(realDt: number): number {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= realDt
      return this.timeScale * this.hitStopScale
    }
    return this.timeScale
  }
}
