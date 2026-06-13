// Visual quality presets. Wire these into PostFX and a startup GPU probe in the
// performance phase (docs/06-PHASE-PLAN.md P12). The overnight build expands each
// preset to gate the heavier passes (SSR, DOF, god-ray samples, motion blur,
// shadow resolution) as described in docs/02-VISUAL-TARGET.md, section 9.
export type PresetName = 'cinematic' | 'high' | 'performance'

export interface QualityPreset {
  name: string
  bloomStrength: number
  bloomRadius: number
  bloomThreshold: number
  pixelRatioCap: number
}

export const PRESETS: Record<PresetName, QualityPreset> = {
  cinematic: {
    name: 'Cinematic',
    bloomStrength: 1.1,
    bloomRadius: 0.7,
    bloomThreshold: 0.8,
    pixelRatioCap: 2,
  },
  high: {
    name: 'High',
    bloomStrength: 0.9,
    bloomRadius: 0.6,
    bloomThreshold: 0.85,
    pixelRatioCap: 2,
  },
  performance: {
    name: 'Performance',
    bloomStrength: 0.7,
    bloomRadius: 0.5,
    bloomThreshold: 0.9,
    pixelRatioCap: 1,
  },
}

export const DEFAULT_PRESET: PresetName = 'high'
