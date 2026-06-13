import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { CAMERA } from '../config/flight'
import { clamp, damp, lerp } from '../core/MathUtils'
import { Ease } from '../core/Ease'

// The chase camera as a character (docs/03 section 3). A world-space spring with
// ship-velocity feed-forward trails the ship: at constant velocity the camera
// sits at the ideal pose (no lag), while acceleration and turns build a transient
// lag that gives life and settles. The look target leads along velocity, FOV
// eases with speed and punches on boost, the camera partially inherits the ship's
// roll, and a trauma scalar drives squared shake that decays. A scripted drop-in
// intro sweeps from a wide orbit into the chase pose.

export interface ShipView {
  position: Vector3
  quaternion: Quaternion
  velocity: Vector3
  speed: number
  bankRoll: number
  boost: number // 0..1
}

const _fwd = new Vector3()
const _up = new Vector3()
const _ideal = new Vector3()
const _err = new Vector3()
const _look = new Vector3()
const _m = new Matrix4()
const _q = new Quaternion()
const _orbitPos = new Vector3()
const _shake = new Vector3()

export class CameraRig {
  private readonly chasePos = new Vector3()
  private readonly camVel = new Vector3()
  private readonly lookTarget = new Vector3()
  private fov: number
  private fovBaseValue: number = CAMERA.fovBase
  private bankInherit = 0
  trauma = 0
  private maxTrauma = 1
  shakeScale = 1

  private introActive = false
  private introT = 0
  private introDur = 6.0
  private introAngle = 0

  constructor(readonly camera: PerspectiveCamera) {
    this.fov = CAMERA.fovBase
  }

  private idealPos(ship: ShipView, out: Vector3): Vector3 {
    _fwd.set(0, 0, -1).applyQuaternion(ship.quaternion)
    _up.set(0, 1, 0).applyQuaternion(ship.quaternion)
    return out
      .copy(ship.position)
      .addScaledVector(_fwd, -(CAMERA.distance + ship.boost * 4.5))
      .addScaledVector(_up, CAMERA.height)
  }

  snapBehind(ship: ShipView): void {
    this.idealPos(ship, this.chasePos)
    this.camVel.set(0, 0, 0)
    this.lookTarget.copy(ship.position)
    this.camera.position.copy(this.chasePos)
    this.camera.lookAt(ship.position)
  }

  startIntro(duration = 6): void {
    this.introActive = true
    this.introT = 0
    this.introDur = duration
    this.introAngle = -2.2
  }

  skipIntro(): void {
    this.introActive = false
  }

  get inIntro(): boolean {
    return this.introActive
  }

  addTrauma(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, this.maxTrauma)
  }

  update(dt: number, ship: ShipView, elapsed: number): void {
    this.idealPos(ship, _ideal)
    _fwd.set(0, 0, -1).applyQuaternion(ship.quaternion)

    // ---- feed-forward + spring follow (world space) ----
    this.chasePos.addScaledVector(ship.velocity, dt) // track the moving frame
    _err.copy(_ideal).sub(this.chasePos)
    // camVel += (k*err - c*camVel) * dt
    this.camVel.addScaledVector(_err, CAMERA.posStiffness * dt)
    this.camVel.multiplyScalar(Math.max(0, 1 - CAMERA.posDamping * dt))
    this.chasePos.addScaledVector(this.camVel, dt)
    // clamp pathological lag (after a stall / huge dt)
    const maxLag = CAMERA.distance * 2.2
    _err.copy(this.chasePos).sub(_ideal)
    if (_err.lengthSq() > maxLag * maxLag) {
      this.chasePos.copy(_ideal).addScaledVector(_err.setLength(maxLag), 1)
    }

    // ---- look target leads ahead ----
    _look
      .copy(ship.position)
      .addScaledVector(_fwd, CAMERA.lookAhead)
      .addScaledVector(ship.velocity, 0.03)
    this.lookTarget.lerp(_look, damp(CAMERA.lookStiffness, dt))

    // ---- bank inheritance + speed FOV ----
    const targetBank = ship.bankRoll * CAMERA.bankInherit
    this.bankInherit = lerp(this.bankInherit, targetBank, damp(CAMERA.bankInheritEase, dt))
    const targetFov = Math.min(
      CAMERA.fovMax + 20,
      this.fovBaseValue + ship.speed * CAMERA.fovSpeedGain + ship.boost * 14,
    )
    this.fov = lerp(this.fov, targetFov, damp(CAMERA.fovEase, dt))

    // ---- orientation ----
    _up.set(0, 1, 0).applyQuaternion(ship.quaternion)
    _up.applyAxisAngle(_fwd, this.bankInherit)
    this.camera.position.copy(this.chasePos)
    _m.lookAt(this.chasePos, this.lookTarget, _up)
    this.camera.quaternion.setFromRotationMatrix(_m)
    let fov = this.fov

    // ---- drop-in intro blend ----
    if (this.introActive) {
      this.introT += dt
      const k = clamp(this.introT / this.introDur, 0, 1)
      const blend = Ease.inOutCubic(clamp(k * 1.12, 0, 1))
      const ang = this.introAngle + k * 2.4
      const radius = lerp(170, CAMERA.distance, blend)
      const height = lerp(48, CAMERA.height, blend)
      _orbitPos.set(
        ship.position.x + Math.cos(ang) * radius,
        ship.position.y + height + Math.sin(k * Math.PI) * 26,
        ship.position.z + Math.sin(ang) * radius,
      )
      this.camera.position.lerpVectors(_orbitPos, this.chasePos, blend)
      _m.lookAt(this.camera.position, ship.position, _up)
      _q.setFromRotationMatrix(_m)
      _m.lookAt(this.camera.position, this.lookTarget, _up)
      this.camera.quaternion.setFromRotationMatrix(_m)
      this.camera.quaternion.slerp(_q, 1 - blend)
      fov = lerp(50, this.fov, blend)
      if (k >= 1) this.introActive = false
    }

    // ---- trauma shake (squared, decaying) ----
    this.trauma = Math.max(0, this.trauma - CAMERA.traumaDecay * dt)
    const shake = this.trauma * this.trauma * this.shakeScale
    if (shake > 0.0001) {
      const f = CAMERA.traumaFreq
      _shake.set(
        this.noise(elapsed * f, 1.3),
        this.noise(elapsed * f, 7.1),
        this.noise(elapsed * f, 13.7),
      )
      this.camera.position.addScaledVector(_shake, shake * CAMERA.traumaMaxOffset)
      _q.setFromAxisAngle(_fwd, this.noise(elapsed * f, 21.2) * shake * CAMERA.traumaMaxAngle)
      this.camera.quaternion.multiply(_q)
    }

    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
    }
  }

  setMaxTrauma(v: number): void {
    this.maxTrauma = v
  }

  setFovBase(fov: number): void {
    this.fovBaseValue = fov
  }

  // direct FOV override (used by the warp transition)
  forceFov(fov: number): void {
    this.fov = fov
    this.camera.fov = fov
    this.camera.updateProjectionMatrix()
  }

  // Slow cinematic orbit for the title screen: circle a center point, looking at
  // it, with a gentle bob. A trailer frame over the live flythrough.
  titleOrbit(center: Vector3, radius: number, elapsed: number): void {
    const ang = elapsed * 0.08
    this.camera.position.set(
      center.x + Math.cos(ang) * radius,
      center.y + 18 + Math.sin(elapsed * 0.13) * 10,
      center.z + Math.sin(ang) * radius,
    )
    _m.lookAt(this.camera.position, center, _up.set(0, 1, 0))
    this.camera.quaternion.setFromRotationMatrix(_m)
    const fov = 58 + Math.sin(elapsed * 0.1) * 4
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
    }
  }

  private noise(t: number, seed: number): number {
    return (
      Math.sin(t * 1.0 + seed) * 0.5 +
      Math.sin(t * 2.17 + seed * 1.7) * 0.3 +
      Math.sin(t * 4.3 + seed * 2.9) * 0.2
    )
  }
}
