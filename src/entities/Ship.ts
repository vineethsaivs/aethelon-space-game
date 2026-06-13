import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three'
import { Input } from '../core/Input'
import { Spring, SpringVec3 } from '../core/Spring'
import { FLIGHT } from '../config/flight'
import { DEFENSE } from '../config/combat'
import { clamp, clamp01, damp, lerp, v0, v1 } from '../core/MathUtils'
import { EngineTrail } from './EngineTrail'
import { Shield } from './Shield'
import { defaultMods, type RunMods } from '../gameplay/Progression'
import type { ShipView } from '../render/CameraRig'
import type { Faction, Hittable } from './Projectiles'

// The player ship: a sleek asymmetric scout built from primitives with a PBR hull
// that reflects the IBL, emissive nacelles + cockpit, and the full flight model.
// Heading (where it flies) and visual pose (how the mesh is posed) are decoupled:
// the heading quaternion eases toward the aim cursor; the inner model banks into
// turns, pitches with input, recoils on fire, and sways on idle noise, all spring
// driven (docs/01 s4, docs/03 s2). Forward is -Z.

const _dq = new Quaternion()
const _av = new Vector3()

export interface ShipInputState {
  fire: boolean
  lock: boolean
}

export class Ship implements ShipView, Hittable {
  readonly group = new Group()
  private readonly model = new Group() // inner: carries the expressive pose
  readonly position: Vector3
  readonly quaternion: Quaternion
  readonly velocity = new Vector3()
  speed = 0
  bankRoll = 0
  boost = 0

  // combat state (Hittable)
  readonly radius = 6
  faction: Faction = 'player'
  shield: number = DEFENSE.shieldMax
  hull: number = DEFENSE.hullMax
  private shieldRegenTimer = 0
  private readonly shield3d: Shield
  private readonly _invQ = new Quaternion()
  private readonly _hitLocal = new Vector3()
  private mods: RunMods = defaultMods()
  onDamage?: (damage: number, shieldHit: boolean) => void

  // flight state
  private throttle = 0
  private boostFuel = 1
  private boostCooldown = 0
  private heat = 0
  private overheat = 0
  hullFrac = 1

  // eased rate state for weighty turning
  private yawRate = 0
  private pitchRate = 0
  private rollRate = 0

  // pose springs
  private readonly bankSpring = new Spring(0, FLIGHT.bankStiffness, FLIGHT.bankDamping)
  private readonly pitchSpring = new Spring(0, FLIGHT.pitchPoseStiffness, FLIGHT.pitchPoseDamping)
  private readonly recoilSpring = new Spring(0, FLIGHT.fireKickStiffness, FLIGHT.fireKickDamping)
  private readonly poseOffset = new SpringVec3(new Vector3(), 90, 16)

  private readonly trailL = new EngineTrail(new Color(0x66ddff))
  private readonly trailR = new EngineTrail(new Color(0x66ddff))
  private readonly engineMats: MeshStandardMaterial[] = []
  private readonly cockpitMat: MeshStandardMaterial

  // muzzle local offsets (relative to heading)
  private readonly muzzleOffsets = [new Vector3(-2.6, -0.1, -3.4), new Vector3(2.6, -0.1, -3.4)]
  readonly muzzleWorld = [new Vector3(), new Vector3()]
  readonly forward = new Vector3(0, 0, -1)

  alive = true

  constructor() {
    this.position = this.group.position
    this.quaternion = this.group.quaternion
    this.group.add(this.model)

    const hullMat = new MeshStandardMaterial({
      color: 0xb3c0d8,
      metalness: 0.9,
      roughness: 0.27,
      envMapIntensity: 1.7,
      emissive: new Color(0x0a1422),
      emissiveIntensity: 1,
    })
    const darkMat = new MeshStandardMaterial({
      color: 0x2a3344,
      metalness: 0.85,
      roughness: 0.5,
      envMapIntensity: 0.8,
    })
    const accentMat = new MeshStandardMaterial({
      color: 0x141a26,
      metalness: 0.6,
      roughness: 0.6,
      emissive: new Color(0x12407a),
      emissiveIntensity: 0.6,
    })
    this.cockpitMat = new MeshStandardMaterial({
      color: 0x06121f,
      metalness: 0.3,
      roughness: 0.15,
      emissive: new Color(0x49e7ff),
      emissiveIntensity: 2.4,
    })

    // ---- fuselage (tapered, nose at -Z) ----
    const body = new Mesh(new CylinderGeometry(0.55, 1.3, 7.2, 16), hullMat)
    body.rotation.x = Math.PI / 2
    body.scale.set(1, 1.35, 1)
    this.model.add(body)

    const nose = new Mesh(new ConeGeometry(0.55, 3.2, 16), hullMat)
    nose.rotation.x = -Math.PI / 2
    nose.position.z = -5.2
    this.model.add(nose)

    const spine = new Mesh(new IcosahedronGeometry(1.0, 1), darkMat)
    spine.scale.set(0.9, 0.6, 2.6)
    spine.position.set(0, 0.55, -0.4)
    this.model.add(spine)

    // ---- cockpit canopy ----
    const cockpit = new Mesh(new SphereGeometry(0.8, 20, 16), this.cockpitMat)
    cockpit.scale.set(0.85, 0.7, 1.5)
    cockpit.position.set(0, 0.62, -2.2)
    this.model.add(cockpit)

    // ---- swept wings (asymmetric) ----
    const wing = (sx: number, asym: number) => {
      const w = new Mesh(new ConeGeometry(0.18, 7.5, 4), hullMat)
      w.rotation.z = Math.PI / 2
      w.rotation.y = sx * (0.5 + asym)
      w.scale.set(1, 1, 3.4 + asym)
      w.position.set(sx * 3.6, -0.1, 1.4)
      this.model.add(w)
      const edge = new Mesh(new ConeGeometry(0.07, 7.6, 4), accentMat)
      edge.rotation.copy(w.rotation)
      edge.scale.copy(w.scale)
      edge.position.copy(w.position)
      this.model.add(edge)
    }
    wing(-1, 0.0)
    wing(1, 0.35) // asymmetric: right wing longer

    // ---- tail fin ----
    const fin = new Mesh(new ConeGeometry(0.15, 3.4, 4), hullMat)
    fin.scale.set(1, 1, 1.6)
    fin.position.set(0, 1.3, 3.0)
    this.model.add(fin)

    // ---- engine nacelles (emissive) + trails ----
    const nacelleGeo = new CylinderGeometry(0.62, 0.55, 2.4, 16)
    const ringGeo = new CylinderGeometry(0.66, 0.66, 0.4, 16, 1, true)
    const placeEngine = (sx: number, trail: EngineTrail) => {
      const nac = new Mesh(nacelleGeo, darkMat)
      nac.rotation.x = Math.PI / 2
      nac.position.set(sx * 1.7, -0.15, 3.0)
      this.model.add(nac)
      const emat = new MeshStandardMaterial({
        color: 0x000000,
        emissive: new Color(0x49c9ff),
        emissiveIntensity: FLIGHT.engineGlowBase,
      })
      this.engineMats.push(emat)
      const ring = new Mesh(ringGeo, emat)
      ring.rotation.x = Math.PI / 2
      ring.position.set(sx * 1.7, -0.15, 4.1)
      this.model.add(ring)
      trail.group.position.set(sx * 1.7, -0.15, 4.3)
      this.model.add(trail.group)
    }
    placeEngine(-1, this.trailL)
    placeEngine(1, this.trailR)

    // directional shield shell
    this.shield3d = new Shield(6.4, 0x49e7ff)
    this.group.add(this.shield3d.mesh)
  }

  spawn(pos: Vector3, lookDir: Vector3): void {
    this.group.position.copy(pos)
    this.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), lookDir.clone().normalize())
    this.velocity.set(0, 0, 0)
    this.throttle = 0.35
    this.boostFuel = 1
    this.heat = 0
    this.overheat = 0
    this.hullFrac = 1
    this.shield = this.effShieldMax
    this.hull = this.effHullMax
    this.shieldRegenTimer = 0
    this.alive = true
    this.group.updateMatrixWorld(true)
  }

  setMods(m: RunMods): void {
    this.mods = m
  }

  get effShieldMax(): number {
    return DEFENSE.shieldMax * this.mods.shieldMax
  }
  get effHullMax(): number {
    return DEFENSE.hullMax * this.mods.hullMax
  }

  // Hittable: take damage to shield then hull, with a shield ripple from the hit.
  hit(damage: number, at: Vector3): void {
    if (!this.alive) return
    this._invQ.copy(this.quaternion).invert()
    this._hitLocal.copy(at).sub(this.position).applyQuaternion(this._invQ).normalize()
    this.shield3d.registerImpact(this._hitLocal)
    const shieldHit = this.shield > 0
    if (this.shield > 0) {
      this.shield -= damage
      if (this.shield < 0) {
        this.hull += this.shield
        this.shield = 0
      }
    } else {
      this.hull -= damage
    }
    this.shieldRegenTimer = DEFENSE.shieldRegenDelay
    this.hull = Math.max(0, this.hull)
    this.hullFrac = this.hull / this.effHullMax
    if (this.hull <= 0) this.alive = false
    this.onDamage?.(damage, shieldHit)
  }

  get shieldFrac(): number {
    return this.shield / this.effShieldMax
  }

  get throttleNorm(): number {
    return clamp01(this.throttle)
  }

  // Returns whether a primary shot can fire this step (heat-gated).
  canFire(): boolean {
    return this.alive && this.overheat <= 0 && this.heat < 1
  }

  registerShot(): void {
    this.heat = clamp01(this.heat + 0.06 / this.mods.heatCap)
    if (this.heat >= 1) this.overheat = 1.1
    this.recoilSpring.velocity -= FLIGHT.fireKick * FLIGHT.fireKickStiffness * 0.06
  }

  registerMissile(): void {
    this.recoilSpring.velocity -= FLIGHT.missileKick * FLIGHT.fireKickStiffness * 0.06
  }

  get heatFrac(): number {
    return this.heat
  }
  get overheated(): boolean {
    return this.overheat > 0
  }
  get boostFuelFrac(): number {
    return this.boostFuel
  }

  update(dt: number, input: Input, elapsed: number, controllable: boolean): void {
    // ---- read inputs ----
    let yawIn = 0
    let pitchIn = 0
    let rollIn = 0
    let throttleIn = 0
    let braking = false
    let boosting = false

    if (controllable && this.alive) {
      const nx = Math.abs(input.pointer.nx) < FLIGHT.aimDeadzone ? 0 : input.pointer.nx
      const ny = Math.abs(input.pointer.ny) < FLIGHT.aimDeadzone ? 0 : input.pointer.ny
      yawIn = clamp(nx * FLIGHT.mouseGain, -1, 1)
      pitchIn = clamp(ny * FLIGHT.mouseGain, -1, 1)
      if (input.isDown('KeyA')) rollIn += 1
      if (input.isDown('KeyD')) rollIn -= 1
      if (input.isDown('KeyW')) throttleIn += 1
      if (input.isDown('KeyS')) throttleIn -= 1
      braking = input.isDown('Space') || input.isDown('ControlLeft')
      boosting =
        (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) && this.boostFuel > 0.02
    }

    // ---- boost fuel ----
    if (boosting) {
      this.boostFuel = clamp01(this.boostFuel - dt / FLIGHT.boostDuration)
      this.boost = lerp(this.boost, 1, damp(8, dt))
      if (this.boostFuel <= 0.02) this.boostCooldown = FLIGHT.boostCooldown
    } else {
      this.boost = lerp(this.boost, 0, damp(6, dt))
      if (this.boostCooldown > 0) this.boostCooldown -= dt
      else this.boostFuel = clamp01(this.boostFuel + dt / (FLIGHT.boostDuration * 1.8))
    }

    // ---- eased turn rates (weighty) ----
    const rateK = damp(6, dt)
    this.yawRate = lerp(this.yawRate, -yawIn * FLIGHT.yawRate, rateK)
    this.pitchRate = lerp(this.pitchRate, pitchIn * FLIGHT.pitchRate, rateK)
    this.rollRate = lerp(this.rollRate, rollIn * FLIGHT.rollRate, rateK)

    // integrate heading quaternion from local angular velocity
    _av.set(this.pitchRate, this.yawRate, this.rollRate)
    const w = _av.length()
    if (w > 1e-5) {
      const half = w * dt * 0.5
      const s = Math.sin(half) / w
      _dq.set(_av.x * s, _av.y * s, _av.z * s, Math.cos(half))
      this.quaternion.multiply(_dq).normalize()
    }

    // ---- throttle + velocity ----
    const tTarget =
      throttleIn > 0 ? 1 : throttleIn < 0 ? -FLIGHT.reverseFactor : this.throttle
    this.throttle = lerp(this.throttle, braking ? 0 : tTarget, damp(FLIGHT.throttleEase, dt))
    this.throttle = clamp(this.throttle, -FLIGHT.reverseFactor, 1)

    this.forward.set(0, 0, -1).applyQuaternion(this.quaternion)
    const maxSpeed =
      (this.boost > 0.5 ? FLIGHT.boostSpeed * this.mods.boost : FLIGHT.maxSpeed) * this.mods.speed
    const targetSpeed = this.throttle * maxSpeed * (1 + this.boost * 0.4)
    v0.copy(this.forward).multiplyScalar(targetSpeed)
    const accelRate = braking
      ? FLIGHT.brakeAccel / Math.max(1, maxSpeed)
      : FLIGHT.accel / Math.max(1, maxSpeed)
    const k = damp(accelRate * 3 + this.boost * 2, dt)
    this.velocity.lerp(v0, k)
    // passive drag toward zero when coasting
    this.velocity.multiplyScalar(1 - FLIGHT.drag * 0.12 * dt)
    this.position.addScaledVector(this.velocity, dt)
    this.speed = this.velocity.length()

    // ---- heat cooldown ----
    if (this.overheat > 0) this.overheat = Math.max(0, this.overheat - dt)
    this.heat = clamp01(this.heat - 0.42 * dt)

    // ---- shield regen (after a delay) + shell visual ----
    if (this.shieldRegenTimer > 0) this.shieldRegenTimer -= dt
    else if (this.shield < this.effShieldMax)
      this.shield = Math.min(this.effShieldMax, this.shield + DEFENSE.shieldRegen * this.mods.shieldRegen * dt)
    this.shield3d.setHealth(this.shieldFrac)
    this.shield3d.update(dt, elapsed)

    // ---- pose layer (decoupled visual) ----
    const bankTarget = clamp(this.yawRate / FLIGHT.yawRate, -1, 1) * FLIGHT.bankMaxAngle
    this.bankRoll = this.bankSpring.step(bankTarget + rollIn * 0.3, dt)
    const pitchTarget = pitchIn * FLIGHT.pitchPoseMax + (this.throttle - 0.5) * 0.12
    const pitchPose = this.pitchSpring.step(pitchTarget, dt)
    const recoil = this.recoilSpring.step(0, dt)

    // idle noise sway when slow
    const idle = clamp01(1 - this.speed / 30)
    const swayX = Math.sin(elapsed * 1.3) * FLIGHT.idleSwayAmp * idle
    const swayZ = Math.sin(elapsed * 0.9 + 1.7) * FLIGHT.idleSwayAmp * idle
    const bob = Math.sin(elapsed * 1.1) * FLIGHT.idleBobAmp * idle

    this.model.rotation.set(pitchPose + swayX, this.yawRate * 0.05, this.bankRoll + swayZ)
    v1.set(0, bob, -recoil)
    this.poseOffset.step(v1, dt)
    this.model.position.copy(this.poseOffset.value)

    // ---- engine + trail response ----
    const tn = clamp01(this.throttle)
    const glow = lerp(FLIGHT.engineGlowBase, FLIGHT.engineGlowBoost, tn * 0.5 + this.boost * 0.5)
    const flicker = this.hullFrac < 0.3 ? 0.4 + Math.random() * 0.6 : 1
    for (const m of this.engineMats) m.emissiveIntensity = glow * flicker
    this.trailL.set(tn, this.boost, dt)
    this.trailR.set(tn, this.boost, dt)
    this.trailL.update(elapsed)
    this.trailR.update(elapsed)

    // ---- muzzle world positions (relative to heading) ----
    for (let i = 0; i < 2; i++) {
      this.muzzleWorld[i].copy(this.muzzleOffsets[i]).applyQuaternion(this.quaternion).add(this.position)
    }

    // damage flicker on cockpit
    this.cockpitMat.emissiveIntensity = this.hullFrac < 0.3 ? 1 + Math.random() * 2 : 2.4
  }

  setHull(frac: number): void {
    this.hullFrac = clamp01(frac)
  }
}
