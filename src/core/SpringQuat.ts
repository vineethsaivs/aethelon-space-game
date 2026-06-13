import { Quaternion, Vector3 } from 'three'

// Angular spring for orientations. Tracks an angular velocity (rad/s in world
// space) and applies a critically-or-under-damped torque toward a target
// quaternion, integrated by delta time. Use for ship pose and camera framing so
// rotations accelerate, overshoot, and settle instead of snapping or lerping
// (docs/03-ANIMATION-SPEC.md). Quaternion path avoids gimbal lock.
const _delta = new Quaternion()
const _cur = new Quaternion()
const _axis = new Vector3()

export class SpringQuat {
  readonly value = new Quaternion()
  readonly angularVel = new Vector3()

  constructor(
    public stiffness = 90,
    public damping = 18,
  ) {}

  step(target: Quaternion, dt: number): Quaternion {
    // shortest-arc delta rotation from current to target
    _cur.copy(this.value).invert()
    _delta.copy(target).multiply(_cur)
    if (_delta.w < 0) _delta.set(-_delta.x, -_delta.y, -_delta.z, -_delta.w)
    let angle = 2 * Math.acos(Math.min(1, Math.abs(_delta.w)))
    if (angle > 1e-5) {
      const s = Math.sqrt(Math.max(1e-9, 1 - _delta.w * _delta.w))
      _axis.set(_delta.x / s, _delta.y / s, _delta.z / s)
      if (angle > Math.PI) angle -= 2 * Math.PI
      // torque = stiffness * angularError - damping * angularVelocity
      this.angularVel.addScaledVector(_axis, this.stiffness * angle * dt)
    }
    this.angularVel.multiplyScalar(Math.max(0, 1 - this.damping * dt))

    const av = this.angularVel
    const speed = av.length()
    if (speed > 1e-6) {
      const half = speed * dt * 0.5
      const sin = Math.sin(half) / speed
      _delta.set(av.x * sin, av.y * sin, av.z * sin, Math.cos(half))
      this.value.premultiply(_delta).normalize()
    }
    return this.value
  }

  set(q: Quaternion): void {
    this.value.copy(q)
    this.angularVel.set(0, 0, 0)
  }
}
