import {
  AdditiveBlending,
  Camera,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  Vector3,
} from 'three'
import { ParticleSystem } from './Particles'
import { LightPool } from './LightPool'
import { Explosions } from './Explosions'
import { RibbonTrail } from './RibbonTrail'
import { WEAPONS } from '../config/combat'

export type Faction = 'player' | 'enemy'

// Anything a projectile can hit. Ships, enemies, and turrets implement it.
export interface Hittable {
  readonly position: Vector3
  readonly radius: number
  alive: boolean
  faction: Faction
  hit(damage: number, at: Vector3): void
}

interface Bolt {
  active: boolean
  mesh: Mesh
  pos: Vector3
  prev: Vector3
  vel: Vector3
  life: number
  faction: Faction
  damage: number
}

interface Missile {
  active: boolean
  group: Group
  pos: Vector3
  vel: Vector3
  dir: Vector3
  life: number
  faction: Faction
  damage: number
  target: Hittable | null
  smokeT: number
  ribbon: RibbonTrail
}

const _seg = new Vector3()
const _toP = new Vector3()
const _hit = new Vector3()
const _dir = new Vector3()
const _desired = new Vector3()
const _up = new Vector3(0, 1, 0)

// Pooled plasma + missiles (docs/03 section 5). Plasma bolts are stretched additive
// glow cylinders oriented along velocity, converging toward the aim point, with a
// muzzle flash + brief dynamic light; collision is a swept segment-vs-sphere test
// so fast bolts never tunnel. Missiles drop then track with proportional
// navigation, trailing smoke, and detonate into the staged explosion. Zero
// per-frame allocation.
export class Projectiles {
  private readonly bolts: Bolt[] = []
  private readonly missiles: Missile[] = []
  private readonly plasmaColor = new Color(WEAPONS.plasma.color)
  private readonly enemyColor = new Color(0xff2a7a) // hot magenta: reads against the red nebula and the cyan player fire
  private readonly missileColor = new Color(WEAPONS.missile.color)
  private readonly boltMatPlayer: ShaderMaterial
  private readonly boltMatEnemy: ShaderMaterial

  constructor(
    private readonly group: Group,
    private readonly particles: ParticleSystem,
    private readonly lights: LightPool,
    private readonly explosions: Explosions,
    maxBolts = 180,
    maxMissiles = 40,
  ) {
    const boltGeo = new CylinderGeometry(0.35, 0.35, 1, 7, 1, true)
    boltGeo.rotateX(Math.PI / 2) // axis along +Z
    const makeBoltMat = (color: Color): ShaderMaterial =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uColor: { value: color } },
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vPos;
          void main(){ vUv = uv; vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
        `,
        fragmentShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vPos; uniform vec3 uColor;
          void main(){
            float radial = 1.0 - abs(vUv.x - 0.5) * 2.0;     // across the tube
            float core = pow(radial, 2.0);
            float head = smoothstep(-0.5, 0.5, vPos.z);       // brighter at the head
            vec3 c = mix(uColor, vec3(1.4), core*0.6);
            gl_FragColor = vec4(c * (1.6 + head*1.5), radial);
          }
        `,
      })
    this.boltMatPlayer = makeBoltMat(this.plasmaColor)
    this.boltMatEnemy = makeBoltMat(this.enemyColor)
    for (let i = 0; i < maxBolts; i++) {
      const mesh = new Mesh(boltGeo, this.boltMatPlayer)
      mesh.visible = false
      mesh.frustumCulled = false
      group.add(mesh)
      this.bolts.push({
        active: false,
        mesh,
        pos: new Vector3(),
        prev: new Vector3(),
        vel: new Vector3(),
        life: 0,
        faction: 'player',
        damage: 0,
      })
    }

    const bodyGeo = new ConeGeometry(0.5, 2.6, 8)
    bodyGeo.rotateX(-Math.PI / 2)
    const tipMat = new MeshBasicMaterial({ color: this.missileColor })
    const bodyMat = new MeshBasicMaterial({ color: 0x222428 })
    for (let i = 0; i < maxMissiles; i++) {
      const g = new Group()
      const body = new Mesh(bodyGeo, bodyMat)
      const tip = new Mesh(new ConeGeometry(0.55, 0.9, 8), tipMat)
      tip.rotation.x = -Math.PI / 2
      tip.position.z = -1.4
      g.add(body, tip)
      g.visible = false
      group.add(g)
      const ribbon = new RibbonTrail(24, 1.0, WEAPONS.missile.color)
      ribbon.setVisible(false)
      group.add(ribbon.group)
      this.missiles.push({
        active: false,
        group: g,
        pos: new Vector3(),
        vel: new Vector3(),
        dir: new Vector3(0, 0, -1),
        life: 0,
        faction: 'player',
        damage: 0,
        target: null,
        smokeT: 0,
        ribbon,
      })
    }
  }

  firePlasma(
    muzzle: Vector3,
    convergePoint: Vector3,
    faction: Faction,
    pan = 0,
    damage: number = WEAPONS.plasma.damage,
    speed: number = WEAPONS.plasma.speed,
  ): boolean {
    const b = this.bolts.find((x) => !x.active)
    if (!b) return false
    b.active = true
    b.mesh.visible = true
    b.mesh.material = faction === 'player' ? this.boltMatPlayer : this.boltMatEnemy
    b.pos.copy(muzzle)
    b.prev.copy(muzzle)
    _dir.copy(convergePoint).sub(muzzle).normalize()
    b.vel.copy(_dir).multiplyScalar(speed)
    b.life = WEAPONS.plasma.life
    b.faction = faction
    b.damage = damage
    const col = faction === 'player' ? this.plasmaColor : this.enemyColor
    this.particles.muzzle(muzzle, col.r * 2, col.g * 2, col.b * 2, faction === 'player' ? 2.4 : 1.6)
    this.lights.flash(muzzle.x, muzzle.y, muzzle.z, col.getHex(), 12, 36, 0.06)
    return true
  }

  fireMissile(origin: Vector3, dir: Vector3, target: Hittable | null, faction: Faction): boolean {
    const m = this.missiles.find((x) => !x.active)
    if (!m) return false
    m.active = true
    m.group.visible = true
    m.pos.copy(origin)
    m.dir.copy(dir).normalize()
    // eased launch: start slow, then ignite
    m.vel.copy(m.dir).multiplyScalar(WEAPONS.missile.speed * 0.4)
    m.life = WEAPONS.missile.life
    m.faction = faction
    m.damage = WEAPONS.missile.damage
    m.target = target
    m.smokeT = 0
    m.ribbon.reset(origin)
    m.ribbon.setVisible(true)
    return true
  }

  update(dt: number, camera: Camera, enemyTargets: Hittable[], playerTargets: Hittable[]): void {
    const speed = WEAPONS.plasma.speed
    // ---- plasma ----
    for (const b of this.bolts) {
      if (!b.active) continue
      b.life -= dt
      if (b.life <= 0) {
        b.active = false
        b.mesh.visible = false
        continue
      }
      b.prev.copy(b.pos)
      b.pos.addScaledVector(b.vel, dt)
      // orient + stretch along velocity
      b.mesh.position.copy(b.pos)
      _dir.copy(b.vel).normalize()
      b.mesh.quaternion.setFromUnitVectors(_up, _dir) // cylinder baked to +Z; approx
      b.mesh.lookAt(b.pos.x + b.vel.x, b.pos.y + b.vel.y, b.pos.z + b.vel.z)
      const len = speed * dt * 1.6 + 6
      b.mesh.scale.set(1, 1, len)

      const targets = b.faction === 'player' ? enemyTargets : playerTargets
      if (this.testHit(b.prev, b.pos, targets, b.damage)) {
        b.active = false
        b.mesh.visible = false
      }
    }

    // ---- missiles ----
    for (const m of this.missiles) {
      if (!m.active) continue
      m.life -= dt
      if (m.life <= 0) {
        this.detonate(m, camera)
        continue
      }
      // proportional navigation: steer velocity toward the (predicted) target
      if (m.target && m.target.alive) {
        _desired.copy(m.target.position).sub(m.pos).normalize()
        m.dir.lerp(_desired, Math.min(1, WEAPONS.missile.turnRate * dt)).normalize()
      }
      const sp = Math.min(WEAPONS.missile.maxSpeed, m.vel.length() + WEAPONS.missile.accel * dt)
      m.vel.copy(m.dir).multiplyScalar(sp)
      m.group.position.copy(m.pos)
      m.group.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), m.dir)
      m.pos.addScaledVector(m.vel, dt)
      m.ribbon.push(m.pos)
      m.ribbon.update(dt, camera)

      // smoke + ember trail
      m.smokeT -= dt
      if (m.smokeT <= 0) {
        m.smokeT = 0.02
        this.particles.smoke(m.pos, _toP.copy(m.dir).multiplyScalar(-4), 2.4, 0.16, 0.7)
        this.particles.ember(m.pos, _toP.copy(m.dir).multiplyScalar(-12), 2, 1.2, 0.5, 0.4)
      }

      // proximity / hit
      const targets = m.faction === 'player' ? enemyTargets : playerTargets
      let hit = false
      for (const t of targets) {
        if (!t.alive) continue
        if (m.pos.distanceToSquared(t.position) < (t.radius + WEAPONS.missile.radius + 4) ** 2) {
          t.hit(m.damage, m.pos)
          hit = true
          break
        }
      }
      if (hit) this.detonate(m, camera)
    }
  }

  private testHit(prev: Vector3, pos: Vector3, targets: Hittable[], damage: number): boolean {
    _seg.copy(pos).sub(prev)
    const segLen2 = _seg.lengthSq()
    for (const t of targets) {
      if (!t.alive) continue
      _toP.copy(t.position).sub(prev)
      let s = segLen2 > 1e-6 ? _toP.dot(_seg) / segLen2 : 0
      s = s < 0 ? 0 : s > 1 ? 1 : s
      _hit.copy(prev).addScaledVector(_seg, s)
      const r = t.radius + WEAPONS.plasma.radius
      if (_hit.distanceToSquared(t.position) <= r * r) {
        _dir.copy(_hit).sub(t.position).normalize()
        t.hit(damage, _hit)
        this.explosions.impact(_hit, _dir, WEAPONS.plasma.color)
        return true
      }
    }
    return false
  }

  private detonate(m: Missile, _camera: Camera): void {
    m.active = false
    m.group.visible = false
    m.ribbon.setVisible(false)
    this.explosions.explode(m.pos, 0.7, 0, WEAPONS.missile.color, 0xff3a1e)
  }

  clear(): void {
    for (const b of this.bolts) {
      b.active = false
      b.mesh.visible = false
    }
    for (const m of this.missiles) {
      m.active = false
      m.group.visible = false
      m.ribbon.setVisible(false)
    }
  }
}
