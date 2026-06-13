import {
  AdditiveBlending,
  AmbientLight,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  SphereGeometry,
  TorusKnotGeometry,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Time } from './Time'
import { Loop } from './Loop'
import { Input } from './Input'
import { createRenderer } from '../render/Renderer'
import { PostFX } from '../render/PostFX'
import { DebugPanel } from '../render/DebugPanel'
import { FpsOverlay } from '../ui/FpsOverlay'

// Engine: the scaffold's heart. It owns the renderer, scene, camera, the
// fixed-timestep loop, input, the post chain, the debug panel, and the FPS
// overlay, and proves the render core (HDR + ACES + bloom + reflections + a
// fixed-timestep, interpolated loop) works end to end.
//
// What is on screen now is a placeholder showcase: a metallic knot reflecting a
// generated environment, a bright proto-star feeding bloom, and a starfield.
// The overnight build replaces this with the real game (Phase 2 onward) while
// reusing every core system in this folder. See docs/06-PHASE-PLAN.md.
export class Engine {
  private readonly renderer = createRenderer()
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(
    60,
    window.innerWidth / window.innerHeight,
    0.1,
    8000,
  )
  private readonly time = new Time(120)
  private readonly input = new Input()
  private readonly post: PostFX
  private readonly debug: DebugPanel
  private readonly fps = new FpsOverlay()
  private readonly loop: Loop

  private readonly showcase: Mesh
  private readonly star: Mesh

  constructor() {
    document.body.appendChild(this.renderer.domElement)
    this.scene.background = new Color(0x05070d)

    // Generated environment so the hull has something to reflect (image-based
    // lighting). The overnight build replaces this with a nebula + sun cubemap.
    const pmrem = new PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()

    // Lighting: a warm key, a cool ambient fill, and a point light at the star.
    const key = new DirectionalLight(0xfff0e0, 2.2)
    key.position.set(5, 4, 6)
    this.scene.add(key)
    this.scene.add(new AmbientLight(0x223044, 0.6))
    const starLight = new PointLight(0xffb060, 80, 240, 2)
    starLight.position.set(-9, 2, -6)
    this.scene.add(starLight)

    // Proto-star: bright enough (color > 1) to feed the bloom threshold.
    this.star = new Mesh(
      new SphereGeometry(2.4, 48, 48),
      new MeshBasicMaterial({ color: new Color(0xffd9a0).multiplyScalar(3) }),
    )
    this.star.position.set(-9, 2, -6)
    this.scene.add(this.star)

    // Showcase PBR object: polished metal reflecting the environment.
    this.showcase = new Mesh(
      new TorusKnotGeometry(1.1, 0.34, 220, 36),
      new MeshStandardMaterial({
        color: 0x9fb4d8,
        metalness: 1,
        roughness: 0.18,
        envMapIntensity: 1.4,
        emissive: new Color(0x1133aa),
        emissiveIntensity: 0.25,
      }),
    )
    this.scene.add(this.showcase)

    this.scene.add(this.createStarfield(2500, 1400))

    this.camera.position.set(0, 1.4, 7.5)
    this.camera.lookAt(0, 0, 0)

    this.post = new PostFX(this.renderer, this.scene, this.camera)
    this.debug = new DebugPanel(this.renderer, this.post.bloom)

    this.loop = new Loop(this.time, this.update, this.render)
    window.addEventListener('resize', this.onResize)
  }

  start(): void {
    this.loop.start()
    document.getElementById('boot-hint')?.remove()
  }

  // Fixed-step simulation. Real gameplay (flight, AI, combat) lives here in the
  // overnight build. For now it only handles debug toggles.
  private update = (_dt: number): void => {
    if (this.input.wasPressed('Backquote')) this.debug.toggle()
    if (this.input.wasPressed('F3')) this.fps.toggle()
    this.input.endStep()
  }

  // Interpolated render. The placeholder motion is derived from elapsed time so
  // it stays smooth regardless of refresh rate (uses the loop's alpha).
  private render = (alpha: number): void => {
    const t = this.time.elapsed + alpha * this.time.fixedStep
    this.showcase.rotation.set(t * 0.3, t * 0.45, 0)
    this.star.rotation.y = t * 0.05

    const r = 7.5
    this.camera.position.set(
      Math.sin(t * 0.12) * r,
      1.4 + Math.sin(t * 0.2) * 0.4,
      Math.cos(t * 0.12) * r,
    )
    this.camera.lookAt(0, 0, 0)

    this.post.render()
    this.fps.update()
  }

  private createStarfield(count: number, radius: number): Points {
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      // Uniform point on a sphere shell with slight radial jitter for depth.
      const u = Math.random() * 2 - 1
      const theta = Math.random() * Math.PI * 2
      const s = Math.sqrt(1 - u * u)
      const r = radius * (0.6 + Math.random() * 0.4)
      positions[i * 3] = Math.cos(theta) * s * r
      positions[i * 3 + 1] = u * r
      positions[i * 3 + 2] = Math.sin(theta) * s * r
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
    const mat = new PointsMaterial({
      color: 0xcfe6ff,
      size: 1.7,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      blending: AdditiveBlending,
      depthWrite: false,
    })
    return new Points(geo, mat)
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
