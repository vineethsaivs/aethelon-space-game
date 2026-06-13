import {
  AmbientLight,
  Color,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  Vector3,
} from 'three'
import { Time } from './core/Time'
import { Loop } from './core/Loop'
import { Input } from './core/Input'
import { createRenderer } from './render/Renderer'
import { PostFX } from './render/PostFX'
import { CameraRig } from './render/CameraRig'
import { generateEnvironment } from './render/Environment'
import { DebugPanel } from './render/DebugPanel'
import { FpsOverlay } from './ui/FpsOverlay'
import { Starfield } from './world/celestial/Starfield'
import { Nebula } from './world/celestial/Nebula'
import { Sun } from './world/celestial/Sun'
import { Ship } from './entities/Ship'
import { PRESETS, DEFAULT_PRESET } from './config/visuals'

// Top-level orchestrator. This is the first runnable slice: a color-managed ACES
// pipeline, the nebula/starfield/sun environment, the hero ship with the full
// flight model, and the cinematic chase camera with a drop-in intro. The game
// state machine, combat, enemies, HUD, and menus build on this spine
// (docs/05-ARCHITECTURE section 2).

export class Game {
  private readonly renderer = createRenderer()
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(
    62,
    window.innerWidth / window.innerHeight,
    0.5,
    20000,
  )
  private readonly time = new Time(120)
  private readonly input = new Input()
  private readonly post: PostFX
  private readonly rig: CameraRig
  private readonly fps = new FpsOverlay()
  private readonly debug: DebugPanel
  private readonly loop: Loop

  private readonly nebula: Nebula
  private readonly starfield: Starfield
  private readonly sun: Sun
  private readonly ship: Ship

  private readonly preset = PRESETS[DEFAULT_PRESET]
  private readonly sunDir = new Vector3(-0.4, 0.25, -1).normalize()

  constructor() {
    document.body.appendChild(this.renderer.domElement)
    this.scene.background = new Color(0x02030a)

    const pr = Math.min(window.devicePixelRatio, this.preset.pixelRatioCap)
    this.renderer.setPixelRatio(pr)

    // ---- environment / IBL ----
    this.scene.environment = generateEnvironment(this.renderer, {
      top: 0x1a0d12,
      horizon: 0x3a1410,
      bottom: 0x06040a,
      sunColor: 0xff7a3a,
      sunDir: this.sunDir,
      sunIntensity: 7,
    })
    this.scene.environmentIntensity = 0.9

    // ---- sky (follows the camera so it sits at infinity) ----
    this.nebula = new Nebula(
      { colorA: 0x4a1020, colorB: 0xff5a2a, colorC: 0x2a1840, bandColor: 0xff9a5a, density: 1.1 },
      6400,
    )
    this.starfield = new Starfield(this.preset.starCount, 6200, pr)
    this.scene.add(this.nebula.mesh)
    this.scene.add(this.starfield.points)

    // ---- the dying star ----
    this.sun = new Sun({ color: 0xffcaa0, coolColor: 0xff4a1e, radius: 120, dying: true, intensity: 2.1 })
    this.sun.setPosition(this.sunDir.x * 2600, this.sunDir.y * 2600, this.sunDir.z * 2600)
    this.scene.add(this.sun.group)

    // ---- lighting ----
    const key = new DirectionalLight(0xffb070, 3.4)
    key.position.copy(this.sunDir).multiplyScalar(100)
    this.scene.add(key)
    this.scene.add(new AmbientLight(0x2a3550, 0.6))
    const rim = new DirectionalLight(0x5a86ff, 1.4)
    rim.position.set(-this.sunDir.x * 80, 40, -this.sunDir.z * 80)
    this.scene.add(rim)
    // soft fill from below so the underside never goes fully black
    const fill = new DirectionalLight(0xff8a5a, 0.5)
    fill.position.set(this.sunDir.x * 40, -60, this.sunDir.z * 40)
    this.scene.add(fill)

    // ---- player ship ----
    this.ship = new Ship()
    this.ship.spawn(new Vector3(0, 0, 0), new Vector3(0, 0, -1))
    this.scene.add(this.ship.group)

    // ---- post + camera ----
    this.post = new PostFX(this.renderer, this.scene, this.camera)
    this.post.applyPreset(this.preset)
    this.rig = new CameraRig(this.camera)
    this.rig.snapBehind(this.ship)
    this.rig.startIntro(6.5)

    this.debug = new DebugPanel(this.renderer, this.post.bloom)

    this.loop = new Loop(this.time, this.update, this.render)
    window.addEventListener('resize', this.onResize)
  }

  start(): void {
    this.loop.start()
    document.getElementById('boot-hint')?.remove()
  }

  private update = (dt: number): void => {
    if (this.input.wasPressed('Backquote')) this.debug.toggle()
    if (this.input.wasPressed('F3')) this.fps.toggle()
    if (this.input.wasPressed('Space') && this.rig.inIntro) this.rig.skipIntro()
    if (this.input.isMouseDown(0) && this.rig.inIntro) this.rig.skipIntro()

    const controllable = !this.rig.inIntro
    this.ship.update(dt, this.input, this.time.elapsed, controllable)
    this.rig.update(dt, this.ship, this.time.elapsed)

    this.input.endStep()
  }

  private render = (): void => {
    const e = this.time.elapsed
    // sky follows the camera
    this.nebula.mesh.position.copy(this.camera.position)
    this.starfield.points.position.copy(this.camera.position)
    this.nebula.update(e)
    this.starfield.update(e)
    this.sun.update(e, this.camera)

    this.post.setSunScreen(this.sun.worldPosition, this.camera, 0.32)
    this.post.setTime(e)
    this.post.render()
    this.fps.update()
  }

  private onResize = (): void => {
    const w = window.innerWidth
    const h = window.innerHeight
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    this.post.setSize(w, h)
  }
}
