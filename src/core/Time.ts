// Central time state. The Loop integrates the simulation in fixed steps and
// exposes an interpolation alpha so rendering stays smooth at any refresh rate.
// timeScale enables hit-stop and slow-motion (see docs/03-ANIMATION-SPEC.md).
export class Time {
  readonly fixedStep: number
  timeScale = 1
  elapsed = 0
  alpha = 0

  constructor(fixedHz = 120) {
    this.fixedStep = 1 / fixedHz
  }
}
