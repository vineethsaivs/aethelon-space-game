import { ACESFilmicToneMapping, PCFSoftShadowMap, SRGBColorSpace, WebGLRenderer } from 'three'

// The WebGL renderer with correct color management: linear working space, sRGB
// output, ACES Filmic tone mapping, soft shadows. Tone mapping is applied at the
// end of the post chain via OutputPass (see PostFX.ts). Getting color management
// right here is the difference between "flat" and "rich" (docs/02-VISUAL-TARGET).
export function createRenderer(): WebGLRenderer {
  const renderer = new WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.domElement.id = 'aethelon-canvas'
  return renderer
}
