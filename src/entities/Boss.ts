import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'
import { clamp, damp } from '../core/MathUtils'
import type { Faction, Hittable } from './Projectiles'
import type { EnemyWorld } from './Enemy'

// The Leviathan, the multi-phase climax boss of Last Light (docs/07 backlog T1 #2).
// PHASE 1 (shielded): a hex deflector shield protects the hull; four shield
// generators are the only vulnerable targets. PHASE 2 (exposed): the shield
// collapses, six tracking turrets fire and a telegraphed BEAM sweeps the field
// while drones launch. PHASE 3 (core): the heart opens and pulses; destroy it for
// a staged, brilliant death that frees the last star. Mirrors the Capital
// integration surface so CombatSystem drives it the same way.

export interface BossHooks {
  fire: (from: Vector3, toward: Vector3, pan: number, damage: number, speed: number) => void
  explode: (pos: Vector3, size: number, pan: number, hot?: number, cool?: number) => void
  spawnDrone: (pos: Vector3) => void
  damagePlayer: (amount: number, at: Vector3) => void
}

const _aim = new Vector3()
const _muzzle = new Vector3()
const _lead = new Vector3()
const _wp = new Vector3()
const _q = new Quaternion()
const _look = new Quaternion()
const _fwd = new Vector3()
const _beamDir = new Vector3()
const _toPlayer = new Vector3()
const _proj = new Vector3()

// ---- a destructible shield generator node ---------------------------------
class Generator implements Hittable {
  readonly group = new Group()
  readonly position = new Vector3()
  readonly radius = 6
  faction: Faction = 'enemy'
  hull = 120
  alive = true
  private readonly mat: MeshStandardMaterial
  private pulse = 0

  constructor(private readonly offset: Vector3) {
    this.mat = new MeshStandardMaterial({ color: 0x081018, emissive: new Color(0x49e7ff), emissiveIntensity: 3 })
    const core = new Mesh(new OctahedronGeometry(3.2, 0), this.mat)
    const cage = new Mesh(new TorusGeometry(4.2, 0.5, 8, 16), new MeshStandardMaterial({ color: 0x2a3444, metalness: 0.8, roughness: 0.4 }))
    cage.rotation.x = Math.PI / 2
    this.group.add(core, cage)
    this.group.position.copy(offset)
  }
  reset(): void {
    this.hull = 120
    this.alive = true
    this.mat.emissiveIntensity = 3
    this.group.visible = true
  }
  sync(): void {
    this.group.getWorldPosition(this.position)
  }
  update(dt: number, elapsed: number): void {
    if (!this.alive) return
    this.pulse = 0.7 + 0.3 * Math.sin(elapsed * 4 + this.offset.x)
    this.mat.emissiveIntensity = 3 * this.pulse
    this.group.rotation.y += dt * 0.8
  }
  hit(damage: number, _at: Vector3): void {
    if (!this.alive) return
    this.hull -= damage
    if (this.hull <= 0) {
      this.alive = false
      this.group.visible = false
    }
  }
}

// ---- a tracking, destructible turret --------------------------------------
class BossTurret implements Hittable {
  readonly group = new Group()
  private readonly barrel = new Group()
  readonly position = new Vector3()
  readonly radius = 5
  faction: Faction = 'enemy'
  hull = 150
  alive = true
  private fireTimer = 0
  private droop = 0
  private readonly eyeMat: MeshStandardMaterial

  constructor(private readonly offset: Vector3, private readonly hooks: BossHooks) {
    const mat = new MeshStandardMaterial({ color: 0x303a4a, metalness: 0.85, roughness: 0.4 })
    const base = new Mesh(new CylinderGeometry(2.6, 3.4, 2.4, 12), mat)
    this.group.add(base)
    const yoke = new Mesh(new BoxGeometry(3, 1.8, 2.6), mat)
    yoke.position.y = 1.6
    this.barrel.add(yoke)
    for (const sx of [-1, 1]) {
      const b = new Mesh(new CylinderGeometry(0.5, 0.5, 7, 8), mat)
      b.rotation.x = Math.PI / 2
      b.position.set(sx * 0.8, 1.6, -3)
      this.barrel.add(b)
    }
    this.eyeMat = new MeshStandardMaterial({ color: 0x000, emissive: new Color(0xff4a6a), emissiveIntensity: 3 })
    const eye = new Mesh(new SphereGeometry(0.6, 10, 8), this.eyeMat)
    eye.position.set(0, 1.6, -1)
    this.barrel.add(eye)
    this.group.add(this.barrel)
    this.group.position.copy(offset)
  }
  reset(): void {
    this.hull = 150
    this.alive = true
    this.droop = 0
    this.barrel.rotation.set(0, 0, 0)
    this.eyeMat.emissiveIntensity = 3
    this.group.visible = true
  }
  sync(): void {
    this.group.getWorldPosition(this.position)
  }
  update(dt: number, world: EnemyWorld, panOf: (p: Vector3) => number): void {
    this.group.getWorldPosition(this.position)
    if (!this.alive) {
      this.droop = Math.min(1, this.droop + dt * 1.5)
      this.barrel.rotation.x = this.droop * 0.5
      this.eyeMat.emissiveIntensity = Math.max(0, this.eyeMat.emissiveIntensity - dt * 4)
      return
    }
    _aim.copy(world.playerPos).sub(this.position)
    const dist = _aim.length()
    if (dist > 1e-3) {
      _aim.multiplyScalar(1 / dist)
      _look.setFromUnitVectors(_fwd.set(0, 0, -1), _aim)
      this.group.getWorldQuaternion(_q).invert()
      _look.premultiply(_q)
      this.barrel.quaternion.slerp(_look, damp(1.4, dt))
    }
    this.fireTimer -= dt
    if (world.playerAlive && world.playerEngaged && dist < 1100 && this.fireTimer <= 0) {
      const toHit = dist / 560
      _lead.copy(world.playerVel).multiplyScalar(toHit).add(world.playerPos)
      _lead.x += (Math.random() - 0.5) * 28
      _lead.y += (Math.random() - 0.5) * 28
      _muzzle.copy(_aim).multiplyScalar(6).add(this.position)
      this.hooks.fire(_muzzle, _lead, panOf(this.position), 13, 560)
      this.fireTimer = 1 / 1.3
    }
  }
  hit(damage: number, _at: Vector3): void {
    if (!this.alive) return
    this.hull -= damage
    if (this.hull <= 0) {
      this.alive = false
      this.group.getWorldPosition(_wp)
      this.hooks.explode(_wp, 0.9, 0, 0xffd0a0, 0xff3a1e)
    }
  }
}

export class Boss implements Hittable {
  readonly group = new Group()
  readonly position: Vector3
  readonly radius = 60
  faction: Faction = 'enemy'
  hull = 1400
  alive = false
  active = false
  exploded = false

  readonly generators: Generator[] = []
  readonly turrets: BossTurret[] = []
  phase: 1 | 2 | 3 = 1

  private readonly velocity = new Vector3()
  private coreMat!: MeshStandardMaterial
  private shieldMat!: ShaderMaterial
  private shield!: Mesh
  private beamMat!: ShaderMaterial
  private beam!: Mesh
  private deathSeq = -1
  private deathTimer = 0
  private readonly hullPoints: Vector3[] = []

  // attack timers
  private beamState: 'idle' | 'charge' | 'fire' = 'idle'
  private beamTimer = 0
  private beamAngle = 0
  private droneTimer = 6

  constructor(private readonly hooks: BossHooks) {
    this.position = this.group.position
    this.build()
  }

  private build(): void {
    const mat = new MeshStandardMaterial({ color: 0x3a4a60, metalness: 0.85, roughness: 0.4, envMapIntensity: 1.2 })
    const dark = new MeshStandardMaterial({ color: 0x141c28, metalness: 0.7, roughness: 0.6 })
    const trim = new MeshStandardMaterial({ color: 0x000, emissive: new Color(0x6affd0), emissiveIntensity: 3 })

    // central spine + flared wings (a vast cathedral-ship silhouette)
    const spine = new Mesh(new CylinderGeometry(11, 16, 90, 12), mat)
    spine.rotation.x = Math.PI / 2
    spine.scale.set(1, 0.62, 1)
    this.group.add(spine)
    const prow = new Mesh(new ConeGeometry(11, 30, 12), mat)
    prow.rotation.x = -Math.PI / 2
    prow.position.z = -58
    prow.scale.set(1, 0.62, 1)
    this.group.add(prow)
    for (const sx of [-1, 1]) {
      const wing = new Mesh(new BoxGeometry(34, 3.4, 40), mat)
      wing.position.set(sx * 24, 0, 6)
      wing.rotation.z = sx * 0.18
      this.group.add(wing)
      const edge = new Mesh(new BoxGeometry(1.2, 1.2, 40), trim)
      edge.position.set(sx * 41, 0, 6)
      this.group.add(edge)
      const eng = new Mesh(new CylinderGeometry(4, 5, 6, 12), new MeshStandardMaterial({ color: 0x000, emissive: new Color(0x49e7ff), emissiveIntensity: 4.5 }))
      eng.rotation.x = Math.PI / 2
      eng.position.set(sx * 8, 0, 46)
      this.group.add(eng)
    }
    for (let i = 0; i < 8; i++) {
      const g = new Mesh(new BoxGeometry(7 + Math.random() * 8, 5, 9 + Math.random() * 7), dark)
      g.position.set((Math.random() - 0.5) * 16, 9, -42 + i * 11)
      this.group.add(g)
    }
    const spineTrim = new Mesh(new BoxGeometry(0.8, 0.8, 76), trim)
    spineTrim.position.set(0, 11, 0)
    this.group.add(spineTrim)

    // the heart core (dim until phase 3, then blazing)
    this.coreMat = new MeshStandardMaterial({ color: 0x200000, emissive: new Color(0xff3a1e), emissiveIntensity: 0.4 })
    const core = new Mesh(new IcosahedronGeometry(9, 1), this.coreMat)
    core.position.set(0, 3, 4)
    this.group.add(core)

    // four shield generators on the dorsal wings
    const genMounts = [new Vector3(-22, 8, -10), new Vector3(22, 8, -10), new Vector3(-16, 8, 24), new Vector3(16, 8, 24)]
    for (const m of genMounts) {
      const gen = new Generator(m)
      this.generators.push(gen)
      this.group.add(gen.group)
    }
    // six turrets along the spine
    const turMounts = [new Vector3(0, 11, -30), new Vector3(-12, 9, -8), new Vector3(12, 9, -8), new Vector3(0, 12, 14), new Vector3(-12, 9, 30), new Vector3(12, 9, 30)]
    for (const m of turMounts) {
      const t = new BossTurret(m, this.hooks)
      this.turrets.push(t)
      this.group.add(t.group)
    }

    // deflector shield shell (hex ripple), big enough to wrap the hull
    this.shieldMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: BackSide,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uHealth: { value: 1 }, uColor: { value: new Color(0x6affd0) } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vView; varying vec3 vLocal;
        void main(){
          vLocal = normalize(position);
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vN; varying vec3 vView; varying vec3 vLocal;
        uniform float uTime, uHealth; uniform vec3 uColor;
        void main(){
          float fres = pow(1.0 - max(dot(vN, vView), 0.0), 2.6);
          vec3 hp = vLocal * 9.0;
          vec3 a = abs(fract(hp) - 0.5);
          float cell = max(a.x, max(a.y, a.z));
          float grid = smoothstep(0.36, 0.5, cell);
          float pulse = 0.6 + 0.4 * sin(uTime * 1.6 + vLocal.y * 8.0);
          float al = (fres * (0.18 + 0.5 * grid)) * pulse * uHealth;
          gl_FragColor = vec4(uColor * (al * 2.4), clamp(al, 0.0, 0.9));
        }
      `,
    })
    this.shield = new Mesh(new SphereGeometry(72, 36, 24), this.shieldMat)
    this.shield.scale.set(1.1, 0.7, 1.25)
    this.group.add(this.shield)

    // sweeping beam (idle hidden); a long additive lance from the prow
    this.beamMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uCharge: { value: 0 }, uColor: { value: new Color(0xff5a8a) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform float uTime, uCharge; uniform vec3 uColor;
        void main(){
          float r = abs(vUv.y - 0.5) * 2.0;
          float core = pow(1.0 - r, 3.0);
          float flick = 0.8 + 0.2 * sin(uTime * 60.0 - vUv.x * 40.0);
          float a = (core * (0.3 + uCharge)) * flick;
          gl_FragColor = vec4(mix(uColor, vec3(1.4), core) * (1.5 + uCharge * 3.0), a);
        }
      `,
    })
    const beamGeo = new CylinderGeometry(2.4, 2.4, 1, 10, 1, true)
    beamGeo.rotateX(Math.PI / 2)
    beamGeo.translate(0, 0, -0.5) // base at z=0, extends toward -z
    this.beam = new Mesh(beamGeo, this.beamMat)
    this.beam.visible = false
    this.beam.position.set(0, 3, -60)
    this.group.add(this.beam)

    for (let i = 0; i < 16; i++) this.hullPoints.push(new Vector3((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 14, -50 + Math.random() * 100))
  }

  spawn(pos: Vector3, faceDir: Vector3): void {
    this.group.position.copy(pos)
    this.group.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), faceDir.clone().normalize())
    this.velocity.set(0, 0, 0)
    this.hull = 1400
    this.alive = true
    this.active = true
    this.exploded = false
    this.deathSeq = -1
    this.phase = 1
    this.coreMat.emissiveIntensity = 0.4
    this.shield.visible = true
    this.shieldMat.uniforms.uHealth.value = 1
    this.beam.visible = false
    this.beamState = 'idle'
    this.beamTimer = 4
    this.droneTimer = 6
    for (const g of this.generators) g.reset()
    for (const t of this.turrets) t.reset()
    this.group.visible = true
  }

  deactivate(): void {
    this.active = false
    this.alive = false
    this.group.visible = false
  }

  get gensAlive(): number {
    let n = 0
    for (const g of this.generators) if (g.alive) n++
    return n
  }
  get turretsAlive(): number {
    let n = 0
    for (const t of this.turrets) if (t.alive) n++
    return n
  }
  get coreExposed(): boolean {
    return this.phase === 3
  }

  hit(damage: number, at: Vector3): void {
    if (!this.alive || this.phase !== 3) return // core only vulnerable in phase 3
    this.hull -= damage
    if (this.hull <= 0 && this.deathSeq < 0) {
      this.deathSeq = 0
      this.deathTimer = 0
      this.alive = false
    }
    void at
  }

  collectTargets(out: Hittable[]): void {
    if (!this.active || !this.alive) return
    if (this.phase === 1) {
      for (const g of this.generators) if (g.alive) out.push(g)
    } else if (this.phase === 2) {
      for (const t of this.turrets) if (t.alive) out.push(t)
    } else {
      out.push(this)
    }
  }

  update(dt: number, world: EnemyWorld, panOf: (p: Vector3) => number): void {
    if (!this.active) return
    this.shieldMat.uniforms.uTime.value = world.elapsed
    this.beamMat.uniforms.uTime.value = world.elapsed

    if (this.deathSeq >= 0) {
      this.deathTimer += dt
      this.coreMat.emissiveIntensity = 3 + Math.sin(this.deathTimer * 26) * 2
      this.beam.visible = false
      if (this.deathTimer > this.deathSeq * 0.16 && this.deathSeq < this.hullPoints.length) {
        _wp.copy(this.hullPoints[this.deathSeq]).applyQuaternion(this.group.quaternion).add(this.position)
        this.hooks.explode(_wp, 0.7 + Math.random() * 0.4, panOf(_wp), 0xffe6c0, 0xff3a1e)
        this.deathSeq++
      }
      if (this.deathTimer > this.hullPoints.length * 0.16 + 0.4) {
        this.hooks.explode(this.position, 2.4, panOf(this.position), 0xffffff, 0x9affd0)
        this.exploded = true
        this.deathSeq = -1
      }
      return
    }

    // slow drift + slow yaw to face the player
    _aim.copy(world.playerPos).sub(this.position)
    const dist = _aim.length()
    if (dist > 600) {
      _aim.normalize()
      this.velocity.lerp(_aim.multiplyScalar(8), damp(0.3, dt))
    } else this.velocity.multiplyScalar(1 - 0.6 * dt)
    this.position.addScaledVector(this.velocity, dt)
    _aim.copy(world.playerPos).sub(this.position).normalize()
    _look.setFromUnitVectors(_fwd.set(0, 0, -1), _aim)
    this.group.quaternion.slerp(_look, damp(0.1, dt))

    // ---- phase transitions ----
    if (this.phase === 1 && this.gensAlive === 0) {
      this.phase = 2
      this.shield.visible = false
      this.hooks.explode(this.position, 1.6, panOf(this.position), 0x6affd0, 0x49e7ff) // shield collapse
    } else if (this.phase === 2 && this.turretsAlive === 0) {
      this.phase = 3
    }
    this.shieldMat.uniforms.uHealth.value = this.phase === 1 ? clamp(this.gensAlive / 4, 0.2, 1) : 0

    // core glow rises as the boss is stripped
    const exposure = this.phase === 3 ? 1 : this.phase === 2 ? 0.5 : 0.15
    this.coreMat.emissiveIntensity = exposure * (1.6 + Math.sin(world.elapsed * 3) * 0.5) + 0.3

    for (const g of this.generators) g.update(dt, world.elapsed)
    for (const t of this.turrets) t.update(dt, world, panOf)

    if (this.phase >= 2 && world.playerEngaged) {
      this.updateBeam(dt, world)
      this.droneTimer -= dt
      if (this.droneTimer <= 0) {
        this.droneTimer = this.phase === 3 ? 7 : 11
        _wp.copy(this.position).addScaledVector(_aim, 30)
        this.hooks.spawnDrone(_wp)
        this.hooks.spawnDrone(_wp.clone().add(new Vector3(40, 0, 0)))
      }
    }
  }

  private updateBeam(dt: number, world: EnemyWorld): void {
    this.beamTimer -= dt
    if (this.beamState === 'idle') {
      if (this.beamTimer <= 0) {
        this.beamState = 'charge'
        this.beamTimer = 1.3
        this.beam.visible = true
        // aim the sweep to start to one side of the player
        this.beamAngle = -0.7
      }
    } else if (this.beamState === 'charge') {
      this.beamMat.uniforms.uCharge.value = clamp(1 - this.beamTimer / 1.3, 0, 1) * 0.6
      this.beam.scale.set(0.3, 0.3, 900)
      this.point(world)
      if (this.beamTimer <= 0) {
        this.beamState = 'fire'
        this.beamTimer = 1.6
      }
    } else {
      // sweeping fire: rotate the beam across the field, damage the player if in the lance
      this.beamMat.uniforms.uCharge.value = 1
      this.beamAngle += dt * 0.9
      this.beam.scale.set(1, 1, 1400)
      this.point(world)
      // beam ray test: player distance to the line from the emitter along beam forward
      this.beam.getWorldPosition(_wp)
      _beamDir.set(0, 0, -1).applyQuaternion(this.beam.getWorldQuaternion(_q))
      _toPlayer.copy(world.playerPos).sub(_wp)
      const along = _toPlayer.dot(_beamDir)
      if (along > 0) {
        _proj.copy(_wp).addScaledVector(_beamDir, along)
        if (_proj.distanceTo(world.playerPos) < 14 && world.playerAlive) {
          this.hooks.damagePlayer(34 * dt * 6, _proj) // continuous beam damage
        }
      }
      if (this.beamTimer <= 0) {
        this.beamState = 'idle'
        this.beam.visible = false
        this.beamTimer = this.phase === 3 ? 4 : 6.5
        this.beamMat.uniforms.uCharge.value = 0
      }
    }
  }

  // aim the beam emitter toward a swept direction around the player
  private point(world: EnemyWorld): void {
    _aim.copy(world.playerPos).sub(this.position).normalize()
    _aim.applyAxisAngle(new Vector3(0, 1, 0), this.beamAngle)
    _look.setFromUnitVectors(_fwd.set(0, 0, -1), _aim)
    // beam mesh is a child of the group; convert world aim to local
    this.group.getWorldQuaternion(_q).invert()
    _look.premultiply(_q)
    this.beam.quaternion.slerp(_look, 0.5)
  }

  forEachBlip(fn: (pos: Vector3, alive: boolean, kind: 'turret' | 'core') => void): void {
    if (!this.active) return
    for (const g of this.generators) {
      g.sync()
      fn(g.position, g.alive, 'turret')
    }
    for (const t of this.turrets) {
      t.sync()
      fn(t.position, t.alive, 'turret')
    }
    fn(this.position, this.alive, 'core')
  }

  get score(): number {
    return 12000
  }
  get salvage(): number {
    return 800
  }
}
