import {
  AdditiveBlending,
  Camera,
  Color,
  Group,
  Mesh,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from 'three'
import { ParticleSystem } from './Particles'
import { LightPool } from './LightPool'
import { Debris } from './Debris'

// The staged explosion choreographer (docs/03 section 6). One explode() fires a
// timed sequence: flash + light + trauma + hit-stop, then an expanding fireball
// cluster, a thin shockwave ring, drifting smoke, and lingering embers. Scale and
// duration ride the `size` so a drone pop and a capital-ship death are the same
// recipe at different magnitudes. Shockwave rings are a small billboarded pool.

export interface ExplosionHooks {
  trauma: (amt: number) => void
  hitStop: (seconds: number, scale: number) => void
  sound: (size: number, pan: number) => void
}

interface Shockwave {
  mesh: Mesh
  mat: ShaderMaterial
  life: number
  maxLife: number
  pos: Vector3
  radius: number
}

const _v = new Vector3()
const _vel = new Vector3()

export class Explosions {
  private readonly waves: Shockwave[] = []
  private readonly hot = new Color()
  private readonly cool = new Color()
  private readonly debris: Debris

  constructor(
    private readonly particles: ParticleSystem,
    private readonly lights: LightPool,
    private readonly group: Group,
    private readonly hooks: ExplosionHooks,
    waveCount = 10,
  ) {
    for (let i = 0; i < waveCount; i++) {
      const mat = new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uColor: { value: new Color(1, 0.7, 0.4) }, uAlpha: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
        `,
        fragmentShader: /* glsl */ `
          varying vec2 vUv; uniform vec3 uColor; uniform float uAlpha;
          void main(){
            float r = length(vUv - 0.5) * 2.0;
            float ring = smoothstep(0.78, 0.96, r) * smoothstep(1.02, 0.96, r);
            gl_FragColor = vec4(uColor, ring * uAlpha);
          }
        `,
      })
      const mesh = new Mesh(new RingGeometry(0.62, 1.0, 48), mat)
      mesh.visible = false
      mesh.renderOrder = 7
      group.add(mesh)
      this.waves.push({ mesh, mat, life: 0, maxLife: 1, pos: new Vector3(), radius: 1 })
    }
    this.debris = new Debris(this.group, 260)
  }

  // size ~0.4 (drone) .. 1.6 (capital). hotColor/coolColor default to fire.
  explode(
    pos: Vector3,
    size: number,
    pan = 0,
    hotColor = 0xfff2c0,
    coolColor = 0xff4a1e,
  ): void {
    this.hot.set(hotColor)
    this.cool.set(coolColor)
    const s = Math.max(0.3, size)

    // stage 0: flash + light + trauma + hit-stop + sound
    this.particles.fireball(pos, _vel.set(0, 0, 0), s * 9, 2.2, 2.0, 1.6, 0.16)
    this.lights.flash(pos.x, pos.y, pos.z, hotColor, 60 * s, 120 * s, 0.35)
    this.hooks.trauma(Math.min(0.9, 0.28 * s))
    this.hooks.hitStop(Math.min(0.09, 0.03 + 0.04 * s), 0.05)
    this.hooks.sound(s, pan)

    // stage 1: fireball cluster (hot core to cool edge)
    const cluster = Math.round(8 + s * 12)
    for (let i = 0; i < cluster; i++) {
      const spd = (4 + Math.random() * 16) * s
      _vel.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(spd)
      const mix = Math.random()
      const r = this.hot.r * (1 - mix) + this.cool.r * mix
      const g = this.hot.g * (1 - mix) + this.cool.g * mix
      const b = this.hot.b * (1 - mix) + this.cool.b * mix
      _v.copy(pos).addScaledVector(_vel, 0.05)
      this.particles.fireball(_v, _vel, s * (2 + Math.random() * 3), r * 1.6, g * 1.4, b * 1.2, 0.5 + Math.random() * 0.5)
    }

    // stage 1b: bright sparks shooting out
    const sparks = Math.round(14 + s * 22)
    for (let i = 0; i < sparks; i++) {
      const spd = (20 + Math.random() * 70) * s
      _vel.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(spd)
      this.particles.spark(pos, _vel, this.hot.r * 2, this.hot.g * 1.7, this.hot.b * 1.2, s * (0.8 + Math.random()), 0.3 + Math.random() * 0.5)
    }

    // stage 2: shockwave ring
    this.spawnWave(pos, s)

    // stage 3: smoke puffs
    const puffs = Math.round(4 + s * 6)
    for (let i = 0; i < puffs; i++) {
      _vel.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(6 * s)
      this.particles.smoke(pos, _vel, s * (6 + Math.random() * 6), 0.12 + Math.random() * 0.08, 1.4 + Math.random())
    }

    // stage 4: drifting embers
    const embers = Math.round(6 + s * 10)
    for (let i = 0; i < embers; i++) {
      _vel.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar((5 + Math.random() * 14) * s)
      this.particles.ember(pos, _vel, this.cool.r * 1.6, this.cool.g * 1.2, this.cool.b, 1.2 + Math.random() * 1.4)
    }

    // stage 5: tumbling mesh debris (real geometry) on larger blasts
    if (s > 0.6) {
      const shards = Math.round(6 + s * 14)
      this.debris.burst(pos, _vel.set(0, 0, 0), shards, hotColor, s * 1.6)
    }
  }

  // small impact burst (no shockwave / hit-stop), for projectile hits
  impact(pos: Vector3, normal: Vector3, color = 0x88ddff): void {
    this.hot.set(color)
    for (let i = 0; i < 8; i++) {
      _vel.copy(normal).addScalar(0).multiplyScalar(0)
      _vel.set(
        normal.x + (Math.random() - 0.5),
        normal.y + (Math.random() - 0.5),
        normal.z + (Math.random() - 0.5),
      ).normalize().multiplyScalar(18 + Math.random() * 30)
      this.particles.spark(pos, _vel, this.hot.r * 2, this.hot.g * 2, this.hot.b * 2, 0.7, 0.22)
    }
    this.particles.fireball(pos, _vel.set(0, 0, 0), 2.2, this.hot.r * 1.6, this.hot.g * 1.6, this.hot.b * 1.6, 0.16)
    this.lights.flash(pos.x, pos.y, pos.z, color, 18, 50, 0.12)
  }

  private spawnWave(pos: Vector3, size: number): void {
    for (const w of this.waves) {
      if (w.life > 0) continue
      w.life = 0.45
      w.maxLife = 0.45
      w.pos.copy(pos)
      w.radius = size * 34
      w.mesh.visible = true
      w.mat.uniforms.uColor.value.copy(this.hot)
      return
    }
  }

  update(dt: number, camera: Camera): void {
    this.debris.update(dt)
    for (const w of this.waves) {
      if (w.life <= 0) continue
      w.life -= dt
      if (w.life <= 0) {
        w.mesh.visible = false
        continue
      }
      const t = 1 - w.life / w.maxLife
      const scale = w.radius * (0.2 + t * 1.4)
      w.mesh.position.copy(w.pos)
      w.mesh.scale.setScalar(scale)
      w.mesh.quaternion.copy(camera.quaternion)
      w.mat.uniforms.uAlpha.value = (1 - t) * (1 - t) * 1.6
    }
  }
}
