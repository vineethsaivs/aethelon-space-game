import {
  Color,
  ConeGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
} from 'three'
import { ENEMIES, type EnemyArchetype } from '../config/combat'
import { clamp, damp, lerp } from '../core/MathUtils'
import type { Faction, Hittable } from './Projectiles'

export type EnemyType = 'drone' | 'gunship'

// AI world snapshot passed to each enemy each step.
export interface EnemyWorld {
  playerPos: Vector3
  playerVel: Vector3
  playerAlive: boolean
  playerEngaged: boolean // false during the cinematic intro: enemies hold fire
  elapsed: number
  fire: (from: Vector3, toward: Vector3, pan: number, damage: number, speed: number) => void
  peers: Enemy[]
}

const _to = new Vector3()
const _desired = new Vector3()
const _strafe = new Vector3()
const _sep = new Vector3()
const _lead = new Vector3()
const _muzzle = new Vector3()
const _fwd = new Vector3()
const _up = new Vector3(0, 1, 0)
const _q = new Quaternion()

// Scavenger enemies (docs/01 s5, docs/03 s4). Drones are fast, fragile, swarming
// strafers that fire bursts; gunships are heavier, circle at range, and lay
// sustained fire. AI blends steering behaviors (pursue-with-prediction, maintain
// range, strafe, separate, wander) over a light state machine, leads its shots
// (missing enough to be fair), banks into turns, and spins out on death before the
// game explodes it. Pooled + reusable.
export class Enemy implements Hittable {
  readonly group = new Group()
  private readonly model = new Group()
  readonly position: Vector3
  readonly quaternion: Quaternion
  readonly velocity = new Vector3()
  readonly type: EnemyType
  readonly radius: number
  faction: Faction = 'enemy'
  hull = 1
  alive = false
  active = false
  exploded = false
  dying = 0

  private readonly cfg: EnemyArchetype
  private fireTimer = 0
  private burstLeft = 0
  private burstTimer = 0
  private strafeSign = 1
  private wander = 0
  private bankRoll = 0
  private spinAxis = new Vector3(0, 1, 0)
  private readonly engineMat: MeshStandardMaterial

  constructor(type: EnemyType) {
    this.type = type
    this.cfg = ENEMIES[type]
    this.radius = this.cfg.radius
    this.position = this.group.position
    this.quaternion = this.group.quaternion
    this.group.add(this.model)

    const hullMat = new MeshStandardMaterial({
      color: type === 'drone' ? 0x5a3040 : 0x6a4a36,
      metalness: 0.6,
      roughness: 0.45,
      envMapIntensity: 1.3,
      emissive: new Color(this.cfg.color),
      emissiveIntensity: 0.7, // a faint faction-colored glow so the hull reads against dark space
    })
    this.engineMat = new MeshStandardMaterial({
      color: 0x000000,
      emissive: new Color(this.cfg.color),
      emissiveIntensity: 5,
    })

    if (type === 'drone') {
      const body = new Mesh(new OctahedronGeometry(2.2, 0), hullMat)
      body.scale.set(1, 0.55, 1.6)
      this.model.add(body)
      const eye = new Mesh(new OctahedronGeometry(0.7, 0), this.engineMat)
      eye.position.z = -1.6
      this.model.add(eye)
      const wingGeo = new ConeGeometry(0.2, 4.5, 4)
      for (const sx of [-1, 1]) {
        const w = new Mesh(wingGeo, hullMat)
        w.rotation.z = Math.PI / 2
        w.position.set(sx * 1.8, 0, 0.6)
        this.model.add(w)
      }
    } else {
      const body = new Mesh(new IcosahedronGeometry(3.4, 1), hullMat)
      body.scale.set(1.1, 0.8, 1.7)
      this.model.add(body)
      const nose = new Mesh(new ConeGeometry(1.0, 3.5, 8), hullMat)
      nose.rotation.x = -Math.PI / 2
      nose.position.z = -3.2
      this.model.add(nose)
      for (const sx of [-1, 1]) {
        const pod = new Mesh(new IcosahedronGeometry(1.1, 0), hullMat)
        pod.scale.set(1, 1, 2)
        pod.position.set(sx * 3.4, -0.3, 0.5)
        this.model.add(pod)
        const glow = new Mesh(new ConeGeometry(0.5, 1.2, 8), this.engineMat)
        glow.rotation.x = Math.PI / 2
        glow.position.set(sx * 3.4, -0.3, 2.4)
        this.model.add(glow)
      }
    }
  }

  spawn(pos: Vector3): void {
    this.group.position.copy(pos)
    this.velocity.set(0, 0, 0)
    this.hull = this.cfg.hull
    this.alive = true
    this.active = true
    this.exploded = false
    this.dying = 0
    this.fireTimer = 1 + Math.random()
    this.strafeSign = Math.random() < 0.5 ? -1 : 1
    this.wander = Math.random() * 6.28
    this.spinAxis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
    this.engineMat.emissiveIntensity = 3
    this.group.visible = true
  }

  deactivate(): void {
    this.active = false
    this.alive = false
    this.group.visible = false
  }

  hit(damage: number, _at: Vector3): void {
    if (!this.alive) return
    this.hull -= damage
    if (this.hull <= 0) {
      this.alive = false
      this.dying = this.type === 'drone' ? 0.45 : 0.7
      // a sharp kick on death
      this.velocity.multiplyScalar(0.6)
    }
  }

  update(dt: number, world: EnemyWorld): void {
    if (!this.active) return

    if (!this.alive) {
      // spin-out tumble, then signal the game to explode + recycle
      this.dying -= dt
      this.position.addScaledVector(this.velocity, dt)
      this.velocity.multiplyScalar(1 - 0.5 * dt)
      _q.setFromAxisAngle(this.spinAxis, dt * 14)
      this.quaternion.multiply(_q)
      this.engineMat.emissiveIntensity = Math.max(0, this.engineMat.emissiveIntensity - dt * 8)
      if (this.dying <= 0) this.exploded = true
      return
    }

    const cfg = this.cfg
    _to.copy(world.playerPos).sub(this.position)
    const dist = _to.length()
    const range = cfg.range

    // ---- desired velocity from blended steering ----
    _desired.set(0, 0, 0)
    if (dist > 1e-3) {
      const along = _to.clone().multiplyScalar(1 / dist)
      const radialErr = clamp((dist - cfg.range * 0.6) / cfg.range, -1, 1)
      _desired.addScaledVector(along, radialErr * cfg.speed)
      // strafe perpendicular to keep moving
      _strafe.crossVectors(along, _up).normalize().multiplyScalar(this.strafeSign * cfg.speed * 0.75)
      _desired.add(_strafe)
    }
    // separation from peers
    for (const o of world.peers) {
      if (o === this || !o.active) continue
      _sep.copy(this.position).sub(o.position)
      const d2 = _sep.lengthSq()
      const sepR = (this.radius + o.radius) * 3
      if (d2 < sepR * sepR && d2 > 1e-4) {
        _desired.addScaledVector(_sep.normalize(), cfg.speed * 0.6 * (1 - Math.sqrt(d2) / sepR))
      }
    }
    // wander jitter
    this.wander += dt * 1.3
    _desired.x += Math.sin(this.wander) * cfg.speed * 0.15
    _desired.y += Math.sin(this.wander * 0.7 + 1.3) * cfg.speed * 0.18

    // accelerate toward desired, cap speed
    this.velocity.lerp(_desired, damp(cfg.accel / Math.max(40, cfg.speed) * 2.2, dt))
    const sp = this.velocity.length()
    if (sp > cfg.speed) this.velocity.multiplyScalar(cfg.speed / sp)
    this.position.addScaledVector(this.velocity, dt)

    // occasionally flip strafe direction
    if (Math.random() < dt * 0.3) this.strafeSign *= -1

    // ---- orientation: face the player, banked by turn ----
    _fwd.copy(_to).normalize()
    if (_fwd.lengthSq() > 1e-4) {
      _q.setFromUnitVectors(new Vector3(0, 0, -1), _fwd)
      this.quaternion.slerp(_q, damp(cfg.turn * 2.2, dt))
    }
    // bank visual from lateral velocity
    const lateral = this.velocity.dot(_strafe.normalize())
    this.bankRoll = lerp(this.bankRoll, clamp(-lateral / cfg.speed, -1, 1) * 0.7, damp(5, dt))
    this.model.rotation.z = this.bankRoll
    this.model.rotation.x = Math.sin(world.elapsed * 2 + this.wander) * 0.03

    // ---- firing with lead + inaccuracy (hold fire until the player is engaged) ----
    this.fireTimer -= dt
    if (world.playerAlive && world.playerEngaged && dist < range && this.fireTimer <= 0) {
      const toHit = dist / cfg.projSpeed
      _lead.copy(world.playerVel).multiplyScalar(toHit).add(world.playerPos)
      // inaccuracy so they miss enough to be fair
      const spread = cfg.range * 0.06
      _lead.x += (Math.random() - 0.5) * spread
      _lead.y += (Math.random() - 0.5) * spread
      _lead.z += (Math.random() - 0.5) * spread
      _muzzle.copy(_fwd).multiplyScalar(this.radius + 1).add(this.position)
      world.fire(_muzzle, _lead, 0, cfg.damage, cfg.projSpeed)
      if (this.type === 'drone') {
        this.burstLeft = cfg.burst - 1
        this.burstTimer = 0.12
        this.fireTimer = this.burstLeft > 0 ? 0.12 : 1 / cfg.fireRate
      } else {
        this.fireTimer = 1 / cfg.fireRate
      }
    } else if (this.burstLeft > 0) {
      this.burstTimer -= dt
      if (this.burstTimer <= 0) {
        const toHit = dist / cfg.projSpeed
        _lead.copy(world.playerVel).multiplyScalar(toHit).add(world.playerPos)
        _muzzle.copy(_fwd).multiplyScalar(this.radius + 1).add(this.position)
        world.fire(_muzzle, _lead, 0, cfg.damage, cfg.projSpeed)
        this.burstLeft--
        this.burstTimer = 0.12
        if (this.burstLeft <= 0) this.fireTimer = 1 / cfg.fireRate
      }
    }
  }

  get salvage(): number {
    return this.cfg.salvage
  }
  get score(): number {
    return this.cfg.score
  }
  get explosionSize(): number {
    return this.type === 'drone' ? 0.5 : 0.9
  }
}
