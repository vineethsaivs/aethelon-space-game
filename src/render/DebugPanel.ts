import GUI from 'lil-gui'
import type { WebGLRenderer } from 'three'
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

// In-dev debug panel (toggle with the backtick key). Hidden by default and in
// the shipped build. Bind every important tunable here as systems are built
// (docs/05-ARCHITECTURE.md). Wrapped in try/catch so a panel failure can never
// black-screen the game.
export class DebugPanel {
  private gui?: GUI
  private visible = false

  constructor(renderer: WebGLRenderer, bloom: UnrealBloomPass) {
    try {
      const gui = new GUI({ title: 'AETHELON debug' })

      const params = { exposure: renderer.toneMappingExposure }
      gui.add(params, 'exposure', 0.1, 3, 0.01).onChange((v: number) => {
        renderer.toneMappingExposure = v
      })

      const bloomFolder = gui.addFolder('bloom')
      bloomFolder.add(bloom, 'strength', 0, 3, 0.01)
      bloomFolder.add(bloom, 'radius', 0, 1, 0.01)
      bloomFolder.add(bloom, 'threshold', 0, 1, 0.01)

      gui.hide()
      this.gui = gui
    } catch (err) {
      console.warn('Debug panel unavailable:', err)
    }
  }

  toggle(): void {
    this.visible = !this.visible
    if (!this.gui) return
    if (this.visible) this.gui.show()
    else this.gui.hide()
  }
}
