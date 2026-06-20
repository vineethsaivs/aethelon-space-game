import {
  AmbientLight,
  Color,
  DirectionalLight,
  Light,
  Mesh,
  PerspectiveCamera,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { SystemDef, Vec3 } from './SystemDef'
import type { QualityPreset } from '../config/visuals'
import { generateEnvironment } from '../render/Environment'
import { Nebula } from './celestial/Nebula'
import { AuroraNebula } from './celestial/AuroraNebula'
import { Starfield } from './celestial/Starfield'
import { Sun } from './celestial/Sun'
import { LivingStar } from './celestial/LivingStar'
import { GasGiant } from './celestial/GasGiant'
import { BlackHole } from './celestial/BlackHole'
import { AsteroidField, type Collider } from './celestial/AsteroidField'
import { Wormhole } from './celestial/Wormhole'

const v = (t: Vec3): Vector3 => new Vector3(t[0], t[1], t[2])

// A built star system: every celestial instance plus the lights and IBL, with one
// update() that follows the sky to the camera and animates every body, and
// accessors the game needs (sun position for god-rays, black-hole lensing params,
// asteroid colliders, wormhole). Build from a SystemDef; dispose tears it all down
// so switching systems leaks nothing (docs/05 section 7).
export class LoadedSystem {
  readonly def: SystemDef
  readonly nebula: Nebula | null = null
  readonly aurora: AuroraNebula | null = null
  readonly starfield: Starfield
  readonly sun: Sun | null = null
  readonly livingStar: LivingStar | null = null
  readonly gasGiant: GasGiant | null = null
  readonly blackHole: BlackHole | null = null
  readonly asteroids: AsteroidField | null = null
  readonly wormhole: Wormhole
  readonly sunDir: Vector3

  private readonly scene: Scene
  private readonly lights: Light[] = []
  private readonly env: Texture
  private readonly skyMesh: Mesh

  constructor(def: SystemDef, scene: Scene, renderer: WebGLRenderer, preset: QualityPreset, pr: number) {
    this.def = def
    this.scene = scene
    this.sunDir = v(def.lighting.sunDir).normalize()

    scene.background = new Color(def.env.bottom)

    // ---- IBL ----
    this.env = generateEnvironment(renderer, {
      top: def.env.top,
      horizon: def.env.horizon,
      bottom: def.env.bottom,
      sunColor: def.env.sunColor,
      sunDir: this.sunDir,
      sunIntensity: def.env.sunIntensity,
    })
    scene.environment = this.env
    scene.environmentIntensity = 0.9

    // ---- sky (aurora curtains for the climax, fbm clouds otherwise) ----
    if (def.aurora) {
      this.aurora = new AuroraNebula(
        {
          colorA: def.nebula.colorA,
          colorB: def.nebula.colorB,
          colorC: def.nebula.colorC,
          brightness: def.nebula.brightness,
          seed: def.seed % 97,
        },
        6400,
      )
      this.skyMesh = this.aurora.mesh
    } else {
      this.nebula = new Nebula(
        {
          colorA: def.nebula.colorA,
          colorB: def.nebula.colorB,
          colorC: def.nebula.colorC,
          bandColor: def.nebula.band,
          density: def.nebula.density,
          brightness: def.nebula.brightness,
          steps: preset.nebulaSteps,
          seed: def.seed % 97,
        },
        6400,
      )
      this.skyMesh = this.nebula.mesh
    }
    this.starfield = new Starfield(preset.starCount, 6200, pr)
    scene.add(this.skyMesh, this.starfield.points)

    // ---- lights ----
    const L = def.lighting
    const key = new DirectionalLight(L.keyColor, L.keyIntensity)
    key.position.copy(this.sunDir).multiplyScalar(100)
    const amb = new AmbientLight(L.ambientColor, L.ambientIntensity)
    const rim = new DirectionalLight(L.rimColor, L.rimIntensity)
    rim.position.set(-this.sunDir.x * 80, 40, -this.sunDir.z * 80)
    const fill = new DirectionalLight(L.fillColor, L.fillIntensity)
    fill.position.set(this.sunDir.x * 40, -60, this.sunDir.z * 40)
    this.lights.push(key, amb, rim, fill)
    scene.add(key, amb, rim, fill)

    // ---- celestial bodies ----
    if (def.sun) {
      this.sun = new Sun({
        color: def.sun.color,
        coolColor: def.sun.coolColor,
        radius: def.sun.radius,
        dying: def.sun.dying,
        intensity: def.sun.intensity,
      })
      this.sun.setPosition(
        this.sunDir.x * def.sun.distance,
        this.sunDir.y * def.sun.distance,
        this.sunDir.z * def.sun.distance,
      )
      scene.add(this.sun.group)
    }
    if (def.livingStar) {
      const s = def.livingStar
      this.livingStar = new LivingStar({ color: s.color, radius: s.radius, intensity: s.intensity })
      this.livingStar.setPosition(this.sunDir.x * s.distance, this.sunDir.y * s.distance, this.sunDir.z * s.distance)
      scene.add(this.livingStar.group)
    }
    if (def.gasGiant) {
      const g = def.gasGiant
      this.gasGiant = new GasGiant({
        position: v(g.position),
        radius: g.radius,
        bandColorA: g.bandColorA,
        bandColorB: g.bandColorB,
        bandColorC: g.bandColorC,
        atmoColor: g.atmoColor,
        ringColor: g.ringColor,
        ringInner: g.ringInner,
        ringOuter: g.ringOuter,
        sunDir: this.sunDir,
        seed: def.seed,
      })
      scene.add(this.gasGiant.group)
    }
    if (def.blackHole) {
      const b = def.blackHole
      this.blackHole = new BlackHole({
        position: v(b.position),
        radius: b.radius,
        diskColorInner: b.diskColorInner,
        diskColorOuter: b.diskColorOuter,
        diskOuter: b.diskOuter,
        seed: def.seed,
      })
      scene.add(this.blackHole.group)
    }
    if (def.asteroids) {
      const a = def.asteroids
      this.asteroids = new AsteroidField({
        count: Math.round(a.count * preset.asteroidScale),
        center: v(a.center),
        innerRadius: a.innerRadius,
        outerRadius: a.outerRadius,
        thickness: a.thickness,
        color: a.color,
        minScale: a.minScale,
        maxScale: a.maxScale,
        seed: def.seed,
      })
      scene.add(this.asteroids.group)
    }

    // ---- wormhole (the exit) ----
    const w = def.wormhole
    this.wormhole = new Wormhole({
      radius: w.radius,
      colorA: w.colorA,
      colorB: w.colorB,
      position: v(w.position),
      seed: def.seed,
    })
    this.wormhole.setIntensity(0.35)
    scene.add(this.wormhole.group)
  }

  get sunWorldPos(): Vector3 | null {
    if (this.sun) return this.sun.worldPosition
    if (this.livingStar) return this.livingStar.worldPosition
    if (this.blackHole) return this.blackHole.worldPosition
    return null
  }

  get wormholePos(): Vector3 {
    return this.wormhole.worldPosition
  }

  queryAsteroids(point: Vector3, radius: number, out: Collider[], maxOut: number): number {
    return this.asteroids ? this.asteroids.queryNearby(point, radius, out, maxOut) : 0
  }

  update(dt: number, elapsed: number, camera: PerspectiveCamera): void {
    this.skyMesh.position.copy(camera.position)
    this.starfield.points.position.copy(camera.position)
    this.nebula?.update(elapsed)
    this.aurora?.update(elapsed)
    this.starfield.update(elapsed)
    this.sun?.update(elapsed, camera)
    this.livingStar?.update(elapsed, camera)
    this.gasGiant?.update(elapsed, camera)
    this.blackHole?.update(elapsed, camera)
    this.asteroids?.update(dt, elapsed)
    this.wormhole.update(elapsed, camera)
  }

  dispose(): void {
    for (const l of this.lights) this.scene.remove(l)
    this.scene.remove(this.skyMesh, this.starfield.points, this.wormhole.group)
    this.nebula?.dispose()
    this.aurora?.dispose()
    this.starfield.dispose()
    this.wormhole.dispose()
    if (this.sun) {
      this.scene.remove(this.sun.group)
      this.sun.dispose()
    }
    if (this.livingStar) {
      this.scene.remove(this.livingStar.group)
      this.livingStar.dispose()
    }
    if (this.gasGiant) {
      this.scene.remove(this.gasGiant.group)
      this.gasGiant.dispose()
    }
    if (this.blackHole) {
      this.scene.remove(this.blackHole.group)
      this.blackHole.dispose()
    }
    if (this.asteroids) {
      this.scene.remove(this.asteroids.group)
      this.asteroids.dispose()
    }
    this.env.dispose()
  }
}
