import { Group, PerspectiveCamera, Scene, Vector3 } from 'three'
import { ParticleSystem } from '../entities/Particles'
import { LightPool } from '../entities/LightPool'
import { Explosions } from '../entities/Explosions'
import { Projectiles, type Hittable } from '../entities/Projectiles'
import { Enemy, type EnemyType, type EnemyWorld } from '../entities/Enemy'
import { Capital } from '../entities/Capital'
import { Boss } from '../entities/Boss'
import { Ship } from '../entities/Ship'
import { WEAPONS } from '../config/combat'
import { defaultMods, type RunMods } from './Progression'
import type { Audio } from '../audio/Audio'

export interface CombatHooks {
  trauma: (amt: number) => void
  hitStop: (seconds: number, scale: number) => void
  onKill: (enemy: Enemy) => void
  audio: Audio
}

const _converge = new Vector3()
const _fwd = new Vector3()
const _muzzleMid = new Vector3()
const _to = new Vector3()

// The combat integration hub. Owns the shared VFX (particles, dynamic lights,
// explosions), the pooled projectiles, and the enemy pool, and ties together
// player firing, enemy AI, collisions, deaths, and feedback. The game feeds it
// input intents and the player ship each step; it reports kills via hooks.
export class CombatSystem {
  readonly group = new Group()
  readonly particles: ParticleSystem
  readonly lights: LightPool
  readonly explosions: Explosions
  readonly projectiles: Projectiles

  private readonly drones: Enemy[] = []
  private readonly gunships: Enemy[] = []
  private readonly activeEnemies: Enemy[] = []
  private readonly enemyTargets: Hittable[] = []
  private readonly playerTargets: Hittable[] = []
  private readonly world: EnemyWorld
  readonly capital: Capital
  readonly boss: Boss
  private bossDied = false
  private _cam: PerspectiveCamera | null = null
  private _ship: Ship | null = null
  private readonly panFn = (p: Vector3): number => (this._cam ? this.panOf(p, this._cam) : 0)

  private plasmaCd = 0
  private missileCd = 0
  private lockTarget: Enemy | null = null
  private lockProgress = 0
  private mods: RunMods = defaultMods()

  setMods(m: RunMods): void {
    this.mods = m
  }

  constructor(
    scene: Scene,
    private readonly hooks: CombatHooks,
    dronePool = 26,
    gunshipPool = 12,
  ) {
    scene.add(this.group)
    this.particles = new ParticleSystem(1500, 380)
    this.particles.addToScene(this.group)
    this.lights = new LightPool(this.group, 10)
    this.explosions = new Explosions(this.particles, this.lights, this.group, {
      trauma: hooks.trauma,
      hitStop: hooks.hitStop,
      sound: (size, pan) => hooks.audio.explosion(size, pan),
    })
    this.projectiles = new Projectiles(this.group, this.particles, this.lights, this.explosions)

    for (let i = 0; i < dronePool; i++) {
      const e = new Enemy('drone')
      this.group.add(e.group)
      e.group.visible = false
      this.drones.push(e)
    }
    for (let i = 0; i < gunshipPool; i++) {
      const e = new Enemy('gunship')
      this.group.add(e.group)
      e.group.visible = false
      this.gunships.push(e)
    }

    this.capital = new Capital({
      fire: (from, toward, pan, damage, speed) =>
        this.projectiles.firePlasma(from, toward, 'enemy', pan, damage, speed),
      explode: (pos, size, pan, hot, cool) => this.explosions.explode(pos, size, pan, hot, cool),
    })
    this.capital.group.visible = false
    this.group.add(this.capital.group)

    this.boss = new Boss({
      fire: (from, toward, pan, damage, speed) =>
        this.projectiles.firePlasma(from, toward, 'enemy', pan, damage, speed),
      explode: (pos, size, pan, hot, cool) => this.explosions.explode(pos, size, pan, hot, cool),
      spawnDrone: (pos) => this.spawn('drone', pos),
      damagePlayer: (amount, at) => this._ship?.hit(amount, at),
    })
    this.boss.group.visible = false
    this.group.add(this.boss.group)

    this.world = {
      playerPos: new Vector3(),
      playerVel: new Vector3(),
      playerAlive: true,
      playerEngaged: false,
      elapsed: 0,
      fire: (from, toward, pan, damage, speed) =>
        this.projectiles.firePlasma(from, toward, 'enemy', pan, damage, speed),
      peers: this.activeEnemies,
    }
  }

  reset(): void {
    for (const e of this.drones) e.deactivate()
    for (const e of this.gunships) e.deactivate()
    this.capital.deactivate()
    this.boss.deactivate()
    this.bossDied = false
    this.projectiles.clear()
    this.particles.clear()
    this.lights.clear()
    this.lockTarget = null
    this.lockProgress = 0
  }

  spawnCapital(pos: Vector3, faceDir: Vector3): void {
    this.capital.spawn(pos, faceDir)
    this.bossDied = false
  }

  spawnBoss(pos: Vector3, faceDir: Vector3): void {
    this.boss.spawn(pos, faceDir)
    this.bossDied = false
  }

  get capitalActive(): boolean {
    return this.capital.active
  }

  get bossActive(): boolean {
    return this.boss.active
  }

  // true exactly once after the capital's death sequence completes
  consumeBossDeath(): boolean {
    if (this.bossDied) {
      this.bossDied = false
      return true
    }
    return false
  }

  spawn(type: EnemyType, pos: Vector3): Enemy | null {
    const pool = type === 'drone' ? this.drones : this.gunships
    const e = pool.find((x) => !x.active)
    if (!e) return null
    e.spawn(pos)
    return e
  }

  get aliveCount(): number {
    let n = 0
    for (const e of this.drones) if (e.active && e.alive) n++
    for (const e of this.gunships) if (e.active && e.alive) n++
    return n
  }

  get currentLock(): Enemy | null {
    return this.lockTarget
  }
  get lockFrac(): number {
    return this.lockProgress
  }

  // primary fire intent; cadence + heat gating handled here
  tryPrimary(ship: Ship, firing: boolean, dt: number): void {
    this.plasmaCd -= dt
    if (!firing || !ship.alive || this.plasmaCd > 0 || !ship.canFire()) return
    this.plasmaCd = 1 / (WEAPONS.plasma.fireRate * this.mods.fireRate)
    _fwd.copy(ship.forward)
    _converge.copy(ship.position).addScaledVector(_fwd, WEAPONS.plasma.converge)
    const dmg = WEAPONS.plasma.damage * this.mods.damage
    this.projectiles.firePlasma(ship.muzzleWorld[0], _converge, 'player', 0, dmg)
    this.projectiles.firePlasma(ship.muzzleWorld[1], _converge, 'player', 0, dmg)
    ship.registerShot()
    this.hooks.trauma(0.04)
    this.hooks.audio.plasma(0)
  }

  // missile lock + fire intent. Hold to acquire a lock on the nearest forward
  // enemy; release to fire.
  updateLock(ship: Ship, locking: boolean, released: boolean, dt: number): void {
    this.missileCd -= dt
    if (locking && ship.alive) {
      const t = this.nearestForward(ship)
      if (t !== this.lockTarget) {
        this.lockTarget = t
        this.lockProgress = 0
      }
      if (this.lockTarget) {
        const was = this.lockProgress
        this.lockProgress = Math.min(1, this.lockProgress + dt / WEAPONS.missile.lockTime)
        if (was < 1 && this.lockProgress >= 1) this.hooks.audio.lockConfirm()
        else if (Math.floor(was * 6) !== Math.floor(this.lockProgress * 6)) this.hooks.audio.lock()
      }
    }
    if (released && this.lockTarget && this.lockProgress >= 1 && this.missileCd <= 0) {
      this.missileCd = WEAPONS.missile.reload
      _fwd.copy(ship.forward)
      _muzzleMid.copy(ship.position).addScaledVector(_fwd, -1)
      this.projectiles.fireMissile(_muzzleMid, _fwd, this.lockTarget, 'player')
      ship.registerMissile()
      this.hooks.trauma(0.1)
      this.hooks.audio.missile(0)
      this.lockProgress = 0
    }
    if (!locking) {
      this.lockProgress = 0
    }
  }

  private nearestForward(ship: Ship): Enemy | null {
    let best: Enemy | null = null
    let bestScore = Infinity
    const consider = (e: Enemy) => {
      if (!e.active || !e.alive) return
      _to.copy(e.position).sub(ship.position)
      const dist = _to.length()
      if (dist > WEAPONS.missile.life * WEAPONS.missile.maxSpeed) return
      _to.multiplyScalar(1 / dist)
      const facing = _to.dot(ship.forward)
      if (facing < 0.3) return // must be roughly in front
      const score = dist * (2 - facing)
      if (score < bestScore) {
        bestScore = score
        best = e
      }
    }
    for (const e of this.drones) consider(e)
    for (const e of this.gunships) consider(e)
    return best
  }

  update(dt: number, elapsed: number, camera: PerspectiveCamera, ship: Ship, engaged: boolean): void {
    this._cam = camera
    this._ship = ship
    // refresh active lists + target arrays (no allocation)
    this.activeEnemies.length = 0
    this.enemyTargets.length = 0
    for (const e of this.drones) {
      if (e.active) this.activeEnemies.push(e)
      if (e.active && e.alive) this.enemyTargets.push(e)
    }
    for (const e of this.gunships) {
      if (e.active) this.activeEnemies.push(e)
      if (e.active && e.alive) this.enemyTargets.push(e)
    }
    this.playerTargets.length = 0
    if (ship.alive) this.playerTargets.push(ship)

    // AI world snapshot
    this.world.playerPos.copy(ship.position)
    this.world.playerVel.copy(ship.velocity)
    this.world.playerAlive = ship.alive
    this.world.playerEngaged = engaged
    this.world.elapsed = elapsed

    for (const e of this.activeEnemies) {
      e.update(dt, this.world)
      if (e.exploded) {
        const pan = this.panOf(e.position, camera)
        this.explosions.explode(e.position, e.explosionSize, pan, this.type2hot(e), 0xff3a1e)
        this.hooks.onKill(e)
        if (this.lockTarget === e) this.lockTarget = null
        e.deactivate()
      }
    }

    // capital boss: update, expose its live parts as targets, detect death
    if (this.capital.active) {
      this.capital.update(dt, this.world, this.panFn)
      this.capital.collectTargets(this.enemyTargets)
      if (this.capital.exploded) {
        this.bossDied = true
        this.capital.deactivate()
      }
    }
    // the Leviathan (multi-phase climax boss)
    if (this.boss.active) {
      this.boss.update(dt, this.world, this.panFn)
      this.boss.collectTargets(this.enemyTargets)
      if (this.boss.exploded) {
        this.bossDied = true
        this.boss.deactivate()
      }
    }

    this.projectiles.update(dt, camera, this.enemyTargets, this.playerTargets)
    this.particles.update(dt, camera)
    this.lights.update(dt)
    this.explosions.update(dt, camera)
  }

  // generic radar/threat blips: drones, gunships, and capital parts
  forEachBlip(fn: (pos: Vector3, alive: boolean, kind: 'drone' | 'gunship' | 'turret' | 'core') => void): void {
    for (const e of this.drones) if (e.active) fn(e.position, e.alive, 'drone')
    for (const e of this.gunships) if (e.active) fn(e.position, e.alive, 'gunship')
    this.capital.forEachBlip(fn)
    this.boss.forEachBlip(fn)
  }

  private type2hot(e: Enemy): number {
    return e.type === 'drone' ? 0xff8aa0 : 0xffb060
  }

  private panOf(pos: Vector3, camera: PerspectiveCamera): number {
    _to.copy(pos).project(camera)
    return Math.max(-1, Math.min(1, _to.x))
  }

  // for HUD/radar: iterate active enemies
  forEachEnemy(fn: (e: Enemy) => void): void {
    for (const e of this.drones) if (e.active) fn(e)
    for (const e of this.gunships) if (e.active) fn(e)
  }
}
