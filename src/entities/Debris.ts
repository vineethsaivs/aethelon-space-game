import {
  Color,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  TetrahedronGeometry,
  Vector3,
} from 'three'

// Pooled tumbling mesh-shard system for explosions (docs/03: debris tumbles with
// real angular momentum). Unlike the billboard ParticleSystem these are REAL
// low-poly meshes so they catch the scene key light + IBL and read as hot metal
// chunks. maxShards meshes are pre-allocated up front, sharing two angular
// geometries (tetra + detail-0 ico) and a few MeshStandardMaterials (metallic,
// faintly emissive) so draw setup stays cheap. burst() borrows from a free list,
// gives each shard an outward velocity (baseVel + spread*scale) and a random spin
// axis/rate. update() integrates position (with mild drag), tumbles orientation
// via a scratch Quaternion, shrinks scale and fades emissive over life, then
// returns dead shards to the free list. Zero allocation in the hot path: all
// vector/quaternion math reuses module-scope scratch.

interface Shard {
  mesh: Mesh<TetrahedronGeometry | IcosahedronGeometry, MeshStandardMaterial>
  vel: Vector3
  spinAxis: Vector3
  spinRate: number
  life: number
  maxLife: number
  scale0: number
  emissive0: number
  active: boolean
}

const LINEAR_DRAG = 0.7

const _v = new Vector3()
const _spin = new Vector3()
const _q = new Quaternion()
const _color = new Color()

export class Debris {
  readonly group: Group
  private readonly shards: Shard[] = []
  private cursor = 0

  constructor(parent: Group, maxShards = 220) {
    this.group = new Group()
    this.group.frustumCulled = false
    parent.add(this.group)

    // Shared low-poly angular geometries: sharp tetra + chunkier ico.
    const tetra = new TetrahedronGeometry(0.5)
    const ico = new IcosahedronGeometry(0.5, 0)

    // A handful of shared metallic materials, each owning its own emissive so we
    // can tint and fade them per burst without per-shard material allocation.
    const matCount = Math.max(1, Math.min(8, Math.ceil(maxShards / 32)))
    const mats: MeshStandardMaterial[] = []
    for (let i = 0; i < matCount; i++) {
      mats.push(
        new MeshStandardMaterial({
          color: 0x2a2e34,
          metalness: 0.6,
          roughness: 0.5,
          emissive: new Color(0x000000),
          emissiveIntensity: 1,
          flatShading: true,
        }),
      )
    }

    for (let i = 0; i < maxShards; i++) {
      const geo = i % 2 === 0 ? tetra : ico
      const mat = mats[i % mats.length]
      const mesh = new Mesh(geo, mat)
      mesh.castShadow = false
      mesh.receiveShadow = false
      mesh.frustumCulled = false
      mesh.visible = false
      this.group.add(mesh)
      this.shards.push({
        mesh,
        vel: new Vector3(),
        spinAxis: new Vector3(0, 1, 0),
        spinRate: 0,
        life: 0,
        maxLife: 1,
        scale0: 1,
        emissive0: 1,
        active: false,
      })
    }
  }

  private grab(): Shard | null {
    const n = this.shards.length
    for (let i = 0; i < n; i++) {
      this.cursor = (this.cursor + 1) % n
      const s = this.shards[this.cursor]
      if (!s.active) return s
    }
    return null
  }

  // Spawn up to `count` shards at `pos`, inheriting `baseVel` plus an outward
  // spread scaled by `scale`. `color` tints the hot emissive ember; `scale` also
  // sets the overall shard size.
  burst(pos: Vector3, baseVel: Vector3, count: number, color: number, scale: number): void {
    _color.set(color)
    for (let n = 0; n < count; n++) {
      const s = this.grab()
      if (!s) return

      s.mesh.position.copy(pos)

      // outward spread: random unit-ish direction times speed scaled by `scale`
      _v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1)
      if (_v.lengthSq() < 1e-6) _v.set(0, 1, 0)
      _v.normalize().multiplyScalar((6 + Math.random() * 10) * scale)
      s.vel.copy(baseVel).add(_v)

      // random tumble axis + rate
      _spin.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1)
      if (_spin.lengthSq() < 1e-6) _spin.set(1, 0, 0)
      s.spinAxis.copy(_spin).normalize()
      s.spinRate = (Math.random() * 2 - 1) * 8

      s.life = 1.5 + Math.random() * 1.1
      s.maxLife = s.life

      const sz = scale * (0.4 + Math.random() * 0.6)
      s.scale0 = sz
      s.mesh.scale.setScalar(sz)

      // random start orientation so shards do not all face the same way
      _spin.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1)
      if (_spin.lengthSq() < 1e-6) _spin.set(0, 0, 1)
      _q.setFromAxisAngle(_spin.normalize(), Math.random() * Math.PI * 2)
      s.mesh.quaternion.copy(_q)

      // hot ember tint that cools as it fades
      s.emissive0 = 1.4 + Math.random() * 0.8
      s.mesh.material.emissive.copy(_color)
      s.mesh.material.emissiveIntensity = s.emissive0

      s.mesh.visible = true
      s.active = true
    }
  }

  update(dt: number): void {
    const drag = Math.max(0, 1 - LINEAR_DRAG * dt)
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i]
      if (!s.active) continue

      s.life -= dt
      if (s.life <= 0) {
        s.active = false
        s.mesh.visible = false
        continue
      }

      const t = s.life / s.maxLife // 1 at birth, 0 at death

      // integrate position with mild drag
      s.vel.multiplyScalar(drag)
      s.mesh.position.addScaledVector(s.vel, dt)

      // tumble: rotate current orientation by the angular velocity step
      _q.setFromAxisAngle(s.spinAxis, s.spinRate * dt)
      s.mesh.quaternion.premultiply(_q)

      // shrink toward zero and cool the ember over the last third of life
      s.mesh.scale.setScalar(s.scale0 * (0.25 + 0.75 * t))
      s.mesh.material.emissiveIntensity = s.emissive0 * t * t
    }
  }

  clear(): void {
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i]
      s.active = false
      s.life = 0
      s.mesh.visible = false
    }
  }

  dispose(): void {
    const geos = new Set<TetrahedronGeometry | IcosahedronGeometry>()
    const mats = new Set<MeshStandardMaterial>()
    for (let i = 0; i < this.shards.length; i++) {
      const m = this.shards[i].mesh
      geos.add(m.geometry)
      mats.add(m.material)
    }
    geos.forEach((g) => g.dispose())
    mats.forEach((m) => m.dispose())
    this.group.clear()
    this.group.parent?.remove(this.group)
  }
}
