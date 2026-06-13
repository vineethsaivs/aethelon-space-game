import { Camera, Scene, Vector2, WebGLRenderer } from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

// The post-processing chain. This scaffold ships the most important pass,
// selective HDR bloom, plus tone mapping via OutputPass. The overnight build
// extends this into the full chain from docs/02-VISUAL-TARGET.md (god-rays,
// anamorphic flares, SSAO, DOF, motion blur, chromatic aberration, lens dirt,
// grain, vignette, color grade), and may swap to pmndrs/postprocessing for the
// richer effect set. Bloom only lifts true emissives because the threshold is
// high; that selective look is intentional.
export class PostFX {
  readonly composer: EffectComposer
  readonly bloom: UnrealBloomPass

  constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    this.composer = new EffectComposer(renderer)
    this.composer.addPass(new RenderPass(scene, camera))

    this.bloom = new UnrealBloomPass(
      new Vector2(window.innerWidth, window.innerHeight),
      0.9, // strength
      0.6, // radius
      0.85, // threshold (only bright emissives bloom)
    )
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())

    this.setSize(window.innerWidth, window.innerHeight)
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height)
    this.bloom.setSize(width, height)
  }

  render(): void {
    this.composer.render()
  }
}
