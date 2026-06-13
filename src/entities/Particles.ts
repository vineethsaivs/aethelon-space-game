import {
  AdditiveBlending,
  Camera,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  NormalBlending,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three'

// Pooled GPU-instanced particle system (docs/02 section 5). Two billboard pools:
// an ADDITIVE pool for energy, sparks, fireballs, embers, and muzzle flashes, and
// an ALPHA pool for smoke/dust. Particles are pre-allocated; emit() borrows from a
// free list; update() integrates, compacts the active set to the front of each
// instanced mesh, and writes instance matrices (camera-billboarded) + per-instance
// rgba. Zero allocation in the hot path. Soft circular falloff is analytic (no
// texture). HDR colors feed bloom.

interface Particle {
  active: boolean
  smoke: boolean
  pos: Vector3
  vel: Vector3
  life: number
  maxLife: number
  size0: number
  size1: number
  rot: number
  rotVel: number
  r: number
  g: number
  b: number
  a0: number
  drag: number
  grav: number
}

const _m = new Matrix4()
const _right = new Vector3()
const _up = new Vector3()
const _dir = new Vector3()
const _r = new Vector3()
const _u = new Vector3()

function makeMat(blending: typeof AdditiveBlending | typeof NormalBlending): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending,
    uniforms: {},
    vertexShader: /* glsl */ `
      attribute vec4 aColor;
      varying vec4 vColor; varying vec2 vUv;
      void main(){
        vColor = aColor; vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 vColor; varying vec2 vUv;
      void main(){
        vec2 d = vUv - 0.5;
        float r = length(d) * 2.0;
        float soft = smoothstep(1.0, 0.0, r);
        soft *= soft;
        float a = soft * vColor.a;
        if(a < 0.004) discard;
        gl_FragColor = vec4(vColor.rgb, a);
      }
    `,
  })
}

export class ParticleSystem {
  private readonly pool: Particle[] = []
  private readonly addMesh: InstancedMesh
  private readonly smokeMesh: InstancedMesh
  private readonly addColor: InstancedBufferAttribute
  private readonly smokeColor: InstancedBufferAttribute
  private readonly maxAdd: number
  private readonly maxSmoke: number
  private cursor = 0

  constructor(maxAdditive = 1400, maxSmoke = 360) {
    this.maxAdd = maxAdditive
    this.maxSmoke = maxSmoke
    const total = maxAdditive + maxSmoke
    for (let i = 0; i < total; i++) {
      this.pool.push({
        active: false,
        smoke: false,
        pos: new Vector3(),
        vel: new Vector3(),
        life: 0,
        maxLife: 1,
        size0: 1,
        size1: 1,
        rot: 0,
        rotVel: 0,
        r: 1,
        g: 1,
        b: 1,
        a0: 1,
        drag: 0,
        grav: 0,
      })
    }

    const quad = new PlaneGeometry(1, 1)
    this.addMesh = new InstancedMesh(quad, makeMat(AdditiveBlending), maxAdditive)
    this.smokeMesh = new InstancedMesh(quad.clone(), makeMat(NormalBlending), maxSmoke)
    this.addColor = new InstancedBufferAttribute(new Float32Array(maxAdditive * 4), 4)
    this.smokeColor = new InstancedBufferAttribute(new Float32Array(maxSmoke * 4), 4)
    this.addMesh.geometry.setAttribute('aColor', this.addColor)
    this.smokeMesh.geometry.setAttribute('aColor', this.smokeColor)
    this.addMesh.frustumCulled = false
    this.smokeMesh.frustumCulled = false
    this.addMesh.renderOrder = 6
    this.smokeMesh.renderOrder = 5
    this.addMesh.count = 0
    this.smokeMesh.count = 0
  }

  addToScene(parent: { add: (o: InstancedMesh) => void }): void {
    parent.add(this.smokeMesh)
    parent.add(this.addMesh)
  }

  private grab(): Particle | null {
    for (let i = 0; i < this.pool.length; i++) {
      this.cursor = (this.cursor + 1) % this.pool.length
      if (!this.pool[this.cursor].active) return this.pool[this.cursor]
    }
    return null
  }

  spark(pos: Vector3, vel: Vector3, r: number, g: number, b: number, size = 1, life = 0.5): void {
    const p = this.grab()
    if (!p) return
    p.active = true
    p.smoke = false
    p.pos.copy(pos)
    p.vel.copy(vel)
    p.life = 0
    p.maxLife = life
    p.size0 = size
    p.size1 = size * 0.1
    p.rot = 0
    p.rotVel = 0
    p.r = r
    p.g = g
    p.b = b
    p.a0 = 1
    p.drag = 1.6
    p.grav = 0
  }

  fireball(pos: Vector3, vel: Vector3, size: number, r: number, g: number, b: number, life = 0.7): void {
    const p = this.grab()
    if (!p) return
    p.active = true
    p.smoke = false
    p.pos.copy(pos)
    p.vel.copy(vel)
    p.life = 0
    p.maxLife = life
    p.size0 = size * 0.3
    p.size1 = size
    p.rot = Math.random() * 6.28
    p.rotVel = (Math.random() - 0.5) * 2
    p.r = r
    p.g = g
    p.b = b
    p.a0 = 1
    p.drag = 2.5
    p.grav = 0
  }

  ember(pos: Vector3, vel: Vector3, r: number, g: number, b: number, life = 1.4): void {
    const p = this.grab()
    if (!p) return
    p.active = true
    p.smoke = false
    p.pos.copy(pos)
    p.vel.copy(vel)
    p.life = 0
    p.maxLife = life
    p.size0 = 0.6 + Math.random() * 0.5
    p.size1 = 0.1
    p.rot = 0
    p.rotVel = 0
    p.r = r
    p.g = g
    p.b = b
    p.a0 = 1
    p.drag = 0.6
    p.grav = 0
  }

  smoke(pos: Vector3, vel: Vector3, size: number, shade = 0.18, life = 1.6): void {
    const p = this.grab()
    if (!p) return
    p.active = true
    p.smoke = true
    p.pos.copy(pos)
    p.vel.copy(vel)
    p.life = 0
    p.maxLife = life
    p.size0 = size * 0.5
    p.size1 = size * 2.2
    p.rot = Math.random() * 6.28
    p.rotVel = (Math.random() - 0.5) * 0.8
    p.r = shade
    p.g = shade
    p.b = shade * 1.05
    p.a0 = 0.5
    p.drag = 1.0
    p.grav = 0
  }

  muzzle(pos: Vector3, r: number, g: number, b: number, size = 2): void {
    const p = this.grab()
    if (!p) return
    p.active = true
    p.smoke = false
    p.pos.copy(pos)
    p.vel.set(0, 0, 0)
    p.life = 0
    p.maxLife = 0.1
    p.size0 = size
    p.size1 = size * 0.3
    p.rot = Math.random() * 6.28
    p.rotVel = 0
    p.r = r
    p.g = g
    p.b = b
    p.a0 = 1
    p.drag = 0
    p.grav = 0
  }

  update(dt: number, camera: Camera): void {
    // camera basis for billboarding (constant per frame)
    _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize()
    _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize()
    _dir.crossVectors(_right, _up)

    let ai = 0
    let si = 0
    const addArr = this.addColor.array as Float32Array
    const smArr = this.smokeColor.array as Float32Array

    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i]
      if (!p.active) continue
      p.life += dt
      if (p.life >= p.maxLife) {
        p.active = false
        continue
      }
      const t = p.life / p.maxLife
      // integrate
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt))
      p.pos.addScaledVector(p.vel, dt)
      p.rot += p.rotVel * dt

      const size = p.size0 + (p.size1 - p.size0) * t
      // billboard basis (optionally rotated in view plane)
      if (p.rot !== 0) {
        const c = Math.cos(p.rot)
        const s = Math.sin(p.rot)
        _r.copy(_right).multiplyScalar(c).addScaledVector(_up, s).multiplyScalar(size)
        _u.copy(_right).multiplyScalar(-s).addScaledVector(_up, c).multiplyScalar(size)
      } else {
        _r.copy(_right).multiplyScalar(size)
        _u.copy(_up).multiplyScalar(size)
      }
      _m.makeBasis(_r, _u, _dir).setPosition(p.pos)

      if (p.smoke) {
        if (si >= this.maxSmoke) continue
        this.smokeMesh.setMatrixAt(si, _m)
        const a = p.a0 * Math.sin(t * Math.PI) // fade in then out
        const j = si * 4
        smArr[j] = p.r
        smArr[j + 1] = p.g
        smArr[j + 2] = p.b
        smArr[j + 3] = a
        si++
      } else {
        if (ai >= this.maxAdd) continue
        this.addMesh.setMatrixAt(ai, _m)
        const a = p.a0 * (1 - t) * (1 - t)
        const j = ai * 4
        addArr[j] = p.r
        addArr[j + 1] = p.g
        addArr[j + 2] = p.b
        addArr[j + 3] = a
        ai++
      }
    }

    this.addMesh.count = ai
    this.smokeMesh.count = si
    this.addMesh.instanceMatrix.needsUpdate = true
    this.smokeMesh.instanceMatrix.needsUpdate = true
    this.addColor.needsUpdate = true
    this.smokeColor.needsUpdate = true
  }

  clear(): void {
    for (const p of this.pool) p.active = false
    this.addMesh.count = 0
    this.smokeMesh.count = 0
  }
}
