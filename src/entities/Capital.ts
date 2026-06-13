import {
  BoxGeometry,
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
import { ENEMIES } from '../config/combat'
import { clamp, damp } from '../core/MathUtils'
import type { Faction, Hittable } from './Projectiles'
import type { EnemyWorld } from './Enemy'

export interface CapitalHooks {
  fire: (from: Vector3, toward: Vector3, pan: number, damage: number, speed: number) => void
  explode: (pos: Vector3, size: number, pan: number, hot?: number, cool?: number) => void
}

const _aim = new Vector3()
const _muzzle = new Vector3()
const _lead = new Vector3()
const _wp = new Vector3()
const _q = new Quaternion()
const _look = new Quaternion()
const _fwd = new Vector3()

// A destructible turret on the capital hull (docs/03 section 4). Tracks the player
// with eased two-axis rotation and a tracking lag, recoils + fires on a timer with
// lead, and on death plays a local explosion, droops, and locks. Hittable.
class Turret implements Hittable {
  readonly group = new Group()
  private readonly barrel = new Group()
  readonly position = new Vector3()
  readonly radius = 5
  faction: Faction = 'enemy'
  hull = ENEMIES.capital.turretHull
  alive = true
  private fireTimer = 0
  private readonly localOffset: Vector3
  private readonly mat: MeshStandardMaterial
  private readonly emat: MeshStandardMaterial
  private droop = 0

  constructor(offset: Vector3, private readonly hooks: CapitalHooks) {
    this.localOffset = offset.clone()
    this.mat = new MeshStandardMaterial({ color: 0x3a4452, metalness: 0.8, roughness: 0.45 })
    this.emat = new MeshStandardMaterial({ color: 0x000000, emissive: new Color(0xff5a3a), emissiveIntensity: 2.4 })
    const base = new Mesh(new CylinderGeometry(2.4, 3, 2, 12), this.mat)
    this.group.add(base)
    const yoke = new Mesh(new BoxGeometry(2.6, 1.6, 2.2), this.mat)
    yoke.position.y = 1.4
    this.barrel.add(yoke)
    const b1 = new Mesh(new CylinderGeometry(0.4, 0.4, 6, 8), this.mat)
    b1.rotation.x = Math.PI / 2
    b1.position.set(-0.7, 1.6, -2.6)
    const b2 = b1.clone()
    b2.position.x = 0.7
    this.barrel.add(b1, b2)
    const eye = new Mesh(new SphereGeometry(0.5, 10, 8), this.emat)
    eye.position.set(0, 1.6, -1)
    this.barrel.add(eye)
    this.group.add(this.barrel)
    this.group.position.copy(offset)
  }

  syncWorld(capital: Group): void {
    this.group.getWorldPosition(this.position)
  }

  update(dt: number, world: EnemyWorld, panOf: (p: Vector3) => number): void {
    this.group.getWorldPosition(this.position)
    if (!this.alive) {
      // droop the barrel and lock
      this.droop = Math.min(1, this.droop + dt * 1.5)
      this.barrel.rotation.x = this.droop * 0.5
      this.emat.emissiveIntensity = Math.max(0, this.emat.emissiveIntensity - dt * 4)
      return
    }
    // track the player: aim the barrel group toward the player (world space, eased)
    _aim.copy(world.playerPos).sub(this.position)
    const dist = _aim.length()
    if (dist > 1e-3) {
      _aim.multiplyScalar(1 / dist)
      _look.setFromUnitVectors(_fwd.set(0, 0, -1), _aim)
      // convert to local space of the turret group (relative to capital orientation)
      this.group.getWorldQuaternion(_q).invert()
      _look.premultiply(_q)
      this.barrel.quaternion.slerp(_look, damp(ENEMIES.capital.turretTurn * 2, dt))
    }
    // fire
    this.fireTimer -= dt
    if (world.playerAlive && world.playerEngaged && dist < ENEMIES.capital.turretRange && this.fireTimer <= 0) {
      const toHit = dist / ENEMIES.capital.projSpeed
      _lead.copy(world.playerVel).multiplyScalar(toHit).add(world.playerPos)
      _lead.x += (Math.random() - 0.5) * 30
      _lead.y += (Math.random() - 0.5) * 30
      _muzzle.copy(_aim).multiplyScalar(6).add(this.position)
      this.hooks.fire(_muzzle, _lead, panOf(this.position), ENEMIES.capital.turretDamage, ENEMIES.capital.projSpeed)
      this.fireTimer = 1 / ENEMIES.capital.turretFireRate
    }
  }

  hit(damage: number, _at: Vector3): void {
    if (!this.alive) return
    this.hull -= damage
    if (this.hull <= 0) {
      this.alive = false
      this.group.getWorldPosition(_wp)
      this.hooks.explode(_wp, 0.8, 0, 0xffb060, 0xff3a1e)
    }
  }
}

// The capital ship set piece / boss (docs/01 s5, docs/03 s4): slow, massive, with
// independently destructible turrets that must fall before the glowing core is
// vulnerable. Killing the core triggers a staged death: secondary explosions walk
// the hull, then a final flash + shockwave. Hittable (the core).
export class Capital implements Hittable {
  readonly group = new Group()
  readonly position: Vector3
  readonly radius = ENEMIES.capital.radius
  faction: Faction = 'enemy'
  hull = ENEMIES.capital.coreHull
  alive = false
  active = false
  exploded = false
  readonly turrets: Turret[] = []
  private readonly velocity = new Vector3()
  private coreMat!: MeshStandardMaterial
  private deathSeq = -1
  private deathTimer = 0
  private readonly hullPoints: Vector3[] = []

  constructor(private readonly hooks: CapitalHooks) {
    this.position = this.group.position
    this.build()
  }

  private build(): void {
    const mat = new MeshStandardMaterial({ color: 0x3a4458, metalness: 0.85, roughness: 0.42, envMapIntensity: 1.2 })
    const dark = new MeshStandardMaterial({ color: 0x1c232f, metalness: 0.7, roughness: 0.6, envMapIntensity: 1 })
    const trim = new MeshStandardMaterial({ color: 0x000000, emissive: new Color(0x5a92ff), emissiveIntensity: 3.4 })

    // main hull: long spine
    const hull = new Mesh(new CylinderGeometry(9, 13, 64, 10), mat)
    hull.rotation.x = Math.PI / 2
    hull.scale.set(1, 0.7, 1)
    this.group.add(hull)
    const prow = new Mesh(new ConeGeometry(9, 22, 10), mat)
    prow.rotation.x = -Math.PI / 2
    prow.position.z = -42
    prow.scale.set(1, 0.7, 1)
    this.group.add(prow)
    // dorsal greebles
    for (let i = 0; i < 5; i++) {
      const g = new Mesh(new BoxGeometry(6 + Math.random() * 6, 4, 8 + Math.random() * 6), dark)
      g.position.set((Math.random() - 0.5) * 10, 7, -28 + i * 13)
      this.group.add(g)
    }
    // running-light trims (port/starboard + dorsal spine)
    for (const sx of [-1, 1]) {
      const strip = new Mesh(new BoxGeometry(0.7, 0.7, 56), trim)
      strip.position.set(sx * 9.5, -2, 0)
      this.group.add(strip)
      const belly = new Mesh(new BoxGeometry(0.5, 0.5, 48), trim)
      belly.position.set(sx * 4, -6, 2)
      this.group.add(belly)
    }
    const spine = new Mesh(new BoxGeometry(0.6, 0.6, 50), trim)
    spine.position.set(0, 9.5, 0)
    this.group.add(spine)
    // scattered hull lights
    for (let i = 0; i < 8; i++) {
      const dot = new Mesh(new BoxGeometry(0.5, 0.5, 0.5), trim)
      dot.position.set((Math.random() - 0.5) * 16, 5 + Math.random() * 3, -34 + Math.random() * 68)
      this.group.add(dot)
    }
    // engine bank
    for (const sx of [-1, 1]) {
      const e = new Mesh(new CylinderGeometry(3, 3.4, 4, 12), new MeshStandardMaterial({ color: 0x000, emissive: new Color(0x6a9aff), emissiveIntensity: 4.5 }))
      e.rotation.x = Math.PI / 2
      e.position.set(sx * 5, 0, 32)
      this.group.add(e)
    }
    // exposed core (faint menace until turrets fall, then blazing)
    this.coreMat = new MeshStandardMaterial({ color: 0x110000, emissive: new Color(0xff3a1e), emissiveIntensity: 0.5 })
    const core = new Mesh(new IcosahedronGeometry(6, 1), this.coreMat)
    core.position.set(0, 2, 6)
    this.group.add(core)

    // turrets along the dorsal spine
    const mounts = [
      new Vector3(0, 8, -22),
      new Vector3(-7, 6, -6),
      new Vector3(7, 6, -6),
      new Vector3(0, 9, 8),
      new Vector3(-6, 6, 22),
      new Vector3(6, 6, 22),
    ]
    for (const m of mounts) {
      const t = new Turret(m, this.hooks)
      this.turrets.push(t)
      this.group.add(t.group)
    }

    // hull sample points for the death walk
    for (let i = 0; i < 14; i++) {
      this.hullPoints.push(new Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 10, -38 + Math.random() * 76))
    }
  }

  spawn(pos: Vector3, faceDir: Vector3): void {
    this.group.position.copy(pos)
    this.group.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), faceDir.clone().normalize())
    this.velocity.set(0, 0, 0)
    this.hull = ENEMIES.capital.coreHull
    this.alive = true
    this.active = true
    this.exploded = false
    this.deathSeq = -1
    this.coreMat.emissiveIntensity = 0.5
    for (const t of this.turrets) {
      t.hull = ENEMIES.capital.turretHull
      t.alive = true
    }
    this.group.visible = true
  }

  deactivate(): void {
    this.active = false
    this.alive = false
    this.group.visible = false
  }

  get turretsAlive(): number {
    let n = 0
    for (const t of this.turrets) if (t.alive) n++
    return n
  }

  get coreExposed(): boolean {
    return this.turretsAlive === 0
  }

  // player bolts hit turrets first; the core only takes damage once turrets fall.
  hit(damage: number, at: Vector3): void {
    if (!this.alive) return
    if (!this.coreExposed) return // shielded by the turrets
    this.hull -= damage
    if (this.hull <= 0 && this.deathSeq < 0) {
      this.deathSeq = 0
      this.deathTimer = 0
      this.alive = false
    }
    void at
  }

  // all the parts the player can target right now
  collectTargets(out: Hittable[]): void {
    if (!this.active) return
    for (const t of this.turrets) if (t.alive) out.push(t)
    if (this.coreExposed && this.alive) out.push(this)
  }

  update(dt: number, world: EnemyWorld, panOf: (p: Vector3) => number): void {
    if (!this.active) return

    if (this.deathSeq >= 0) {
      // staged death: walk explosions across the hull, then a final blast
      this.deathTimer += dt
      this.coreMat.emissiveIntensity = 2 + Math.sin(this.deathTimer * 30) * 1.5
      if (this.deathTimer > this.deathSeq * 0.18 && this.deathSeq < this.hullPoints.length) {
        const lp = this.hullPoints[this.deathSeq]
        _wp.copy(lp).applyQuaternion(this.group.quaternion).add(this.position)
        this.hooks.explode(_wp, 0.6 + Math.random() * 0.3, panOf(_wp), 0xffd0a0, 0xff3a1e)
        this.deathSeq++
      }
      if (this.deathTimer > this.hullPoints.length * 0.18 + 0.3) {
        this.hooks.explode(this.position, 1.8, panOf(this.position), 0xffffff, 0xff5a2a)
        this.exploded = true
        this.deathSeq = -1
      }
      return
    }

    // slow drift + turn toward the player
    _aim.copy(world.playerPos).sub(this.position)
    const dist = _aim.length()
    if (dist > 400) {
      _aim.normalize()
      this.velocity.lerp(_aim.multiplyScalar(ENEMIES.capital.speed), damp(0.3, dt))
    } else {
      this.velocity.multiplyScalar(1 - 0.5 * dt)
    }
    this.position.addScaledVector(this.velocity, dt)
    // slow yaw to face the player
    _aim.copy(world.playerPos).sub(this.position).normalize()
    _look.setFromUnitVectors(_fwd.set(0, 0, -1), _aim)
    this.group.quaternion.slerp(_look, damp(ENEMIES.capital.turn, dt))

    // expose the core as turrets fall
    const exposure = 1 - this.turretsAlive / this.turrets.length
    this.coreMat.emissiveIntensity = 0.5 + exposure * exposure * 3.0 * (0.8 + Math.sin(world.elapsed * 3) * 0.2)

    for (const t of this.turrets) t.update(dt, world, panOf)
  }

  get score(): number {
    return ENEMIES.capital.score
  }
  get salvage(): number {
    return ENEMIES.capital.salvage
  }

  forEachBlip(fn: (pos: Vector3, alive: boolean, kind: 'turret' | 'core') => void): void {
    if (!this.active) return
    for (const t of this.turrets) {
      t.syncWorld(this.group)
      fn(t.position, t.alive, 'turret')
    }
    fn(this.position, this.alive, 'core')
  }
}
