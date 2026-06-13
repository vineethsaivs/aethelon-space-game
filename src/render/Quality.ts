import type { WebGLRenderer } from 'three'
import type { PresetName } from '../config/visuals'

// Startup GPU probe (docs/02 section 9, docs/06 P12). Reads the unmasked renderer
// string and screen characteristics to pick a sane default quality preset. The
// player can always override in settings. Heuristic, deliberately conservative.
export function detectPreset(renderer: WebGLRenderer): PresetName {
  let gpu = ''
  try {
    const gl = renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    if (ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').toLowerCase()
  } catch {
    /* extension blocked; fall through to defaults */
  }

  const cores = navigator.hardwareConcurrency || 4
  const px = window.screen.width * window.screen.height * (window.devicePixelRatio || 1)

  // low-power / integrated / mobile GPUs -> Performance
  if (/swiftshader|llvmpipe|software|mali|adreno|powervr|intel.*(hd|uhd) graphics/.test(gpu)) {
    return 'performance'
  }
  // high-end discrete / Apple Silicon -> Cinematic on a capable display
  if (/rtx|radeon (rx|pro)|geforce (gtx 1[6-9]|rtx)|apple m[1-9]|radeon r9|quadro rtx/.test(gpu)) {
    return px > 4_000_000 && cores >= 8 ? 'cinematic' : 'high'
  }
  // everything else -> High, dropping to Performance on very weak machines
  if (cores <= 2) return 'performance'
  return 'high'
}
