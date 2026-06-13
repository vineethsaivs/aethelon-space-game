import { Vector3 } from 'three'

// Numerical springs for natural acceleration, overshoot, and settle. Use these
// instead of naive lerps for camera follow, ship banking, HUD elements, and
// reticles (see docs/03-ANIMATION-SPEC.md). Higher stiffness snaps faster; higher
// damping reduces overshoot. damping ~= 2 * sqrt(stiffness) is critically damped.

export class Spring {
  value: number
  velocity = 0

  constructor(
    value = 0,
    public stiffness = 120,
    public damping = 18,
  ) {
    this.value = value
  }

  step(target: number, dt: number): number {
    const accel = this.stiffness * (target - this.value) - this.damping * this.velocity
    this.velocity += accel * dt
    this.value += this.velocity * dt
    return this.value
  }

  set(value: number): void {
    this.value = value
    this.velocity = 0
  }
}

export class SpringVec3 {
  readonly value: Vector3
  readonly velocity = new Vector3()
  private readonly accel = new Vector3()

  constructor(
    value = new Vector3(),
    public stiffness = 120,
    public damping = 18,
  ) {
    this.value = value.clone()
  }

  step(target: Vector3, dt: number): Vector3 {
    this.accel.copy(target).sub(this.value).multiplyScalar(this.stiffness)
    this.accel.addScaledVector(this.velocity, -this.damping)
    this.velocity.addScaledVector(this.accel, dt)
    this.value.addScaledVector(this.velocity, dt)
    return this.value
  }

  set(value: Vector3): void {
    this.value.copy(value)
    this.velocity.set(0, 0, 0)
  }
}
