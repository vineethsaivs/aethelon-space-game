import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { Time } from './core/Time'
import { Loop } from './core/Loop'
import { Input } from './core/Input'
import { createRenderer } from './render/Renderer'
import { PostFX } from './render/PostFX'
import { CameraRig } from './render/CameraRig'
import { DebugPanel } from './render/DebugPanel'
import { FpsOverlay } from './ui/FpsOverlay'
import { Ship } from './entities/Ship'
import { LoadedSystem } from './world/SystemLoader'
import { SYSTEMS } from './config/systems'
import { PRESETS, DEFAULT_PRESET } from './config/visuals'
import { clamp01 } from './core/MathUtils'

// Top-level orchestrator. Owns the renderer, fixed-timestep loop, input, post
// chain, camera rig, the player ship, and the active star system (built from data
// by SystemLoader). The combat/enemy/HUD/menu layers build on this spine
// (docs/05-ARCHITECTURE section 2). System switching (wormhole) disposes the old
// system and loads the next, leaking nothing.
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
  private readonly ship: Ship

  private readonly preset = PRESETS[DEFAULT_PRESET]
  private readonly pr: number
  private system!: LoadedSystem
  private systemIndex = 0

  constructor() {
    document.body.appendChild(this.renderer.domElement)
    this.pr = Math.min(window.devicePixelRatio, this.preset.pixelRatioCap)
    this.renderer.setPixelRatio(this.pr)

    this.ship = new Ship()
    this.scene.add(this.ship.group)

    this.post = new PostFX(this.renderer, this.scene, this.camera)
    this.post.applyPreset(this.preset)
    this.rig = new CameraRig(this.camera)
    this.debug = new DebugPanel(this.renderer, this.post.bloom)

    this.loadSystem(0)

    this.loop = new Loop(this.time, this.update, this.render)
    window.addEventListener('resize', this.onResize)
  }

  start(): void {
    this.loop.start()
    document.getElementById('boot-hint')?.remove()
  }

  private loadSystem(index: number): void {
    if (this.system) this.system.dispose()
    this.systemIndex = index
    const def = SYSTEMS[index % SYSTEMS.length]
    this.system = new LoadedSystem(def, this.scene, this.renderer, this.preset, this.pr)
    this.post.applyGrade(def.grade)

    // spawn the ship near the system entry, facing the action
    this.ship.spawn(new Vector3(0, 0, 600), new Vector3(0, 0, -1))
    this.rig.snapBehind(this.ship)
    this.rig.startIntro(6.5)
  }

  private update = (dt: number): void => {
    if (this.input.wasPressed('Backquote')) this.debug.toggle()
    if (this.input.wasPressed('F3')) this.fps.toggle()
    if (this.input.wasPressed('KeyP')) this.loadSystem(this.systemIndex + 1)
    if ((this.input.wasPressed('Space') || this.input.isMouseDown(0)) && this.rig.inIntro)
      this.rig.skipIntro()

    const controllable = !this.rig.inIntro
    this.ship.update(dt, this.input, this.time.elapsed, controllable)
    this.rig.update(dt, this.ship, this.time.elapsed)

    this.input.endStep()
  }

  private render = (): void => {
    const e = this.time.elapsed
    this.system.update(this.time.fixedStep, e, this.camera)

    this.post.setSunScreen(this.system.sunWorldPos, this.camera, 0.32)
    if (this.system.blackHole) {
      this.post.setLensing(
        this.system.blackHole.worldPosition,
        this.camera,
        this.system.blackHole.lensStrength,
        this.system.blackHole.lensRadius,
      )
    } else {
      this.post.setLensing(null, this.camera, 0, 0)
    }
    // boost spikes chromatic aberration
    const base = this.system.def.grade.chroma
    this.post.setChroma(base * (1 + clamp01(this.ship.boost) * 1.6))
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
