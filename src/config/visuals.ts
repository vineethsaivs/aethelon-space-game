// Visual quality presets. Each gates the heavier passes and scales counts so the
// Performance preset stays smooth on weak GPUs while Cinematic turns everything to
// full (docs/02-VISUAL-TARGET section 9). A startup GPU probe picks the default
// (see render/Quality.ts); the player can override in settings.
export type PresetName = 'cinematic' | 'high' | 'performance'

export interface QualityPreset {
  name: string
  bloomStrength: number
  bloomRadius: number
  bloomThreshold: number
  godrays: boolean
  streaks: boolean
  lensFlare: boolean
  fxaa: boolean
  lensing: boolean
  pixelRatioCap: number
  shadowMapSize: number
  shadows: boolean
  asteroidScale: number // multiplier on asteroid-field counts
  particleScale: number // multiplier on particle pool budgets
  starCount: number
  nebulaSteps: number // raymarch/layer quality uniform
}

export const PRESETS: Record<PresetName, QualityPreset> = {
  cinematic: {
    name: 'Cinematic',
    bloomStrength: 0.82,
    bloomRadius: 0.7,
    bloomThreshold: 0.85,
    godrays: true,
    streaks: true,
    lensFlare: true,
    fxaa: true,
    lensing: true,
    pixelRatioCap: 2,
    shadowMapSize: 2048,
    shadows: true,
    asteroidScale: 1.0,
    particleScale: 1.0,
    starCount: 9000,
    nebulaSteps: 1.0,
  },
  high: {
    name: 'High',
    bloomStrength: 0.7,
    bloomRadius: 0.62,
    bloomThreshold: 0.88,
    godrays: true,
    streaks: true,
    lensFlare: true,
    fxaa: true,
    lensing: true,
    pixelRatioCap: 1.75,
    shadowMapSize: 1024,
    shadows: true,
    asteroidScale: 0.7,
    particleScale: 0.8,
    starCount: 6500,
    nebulaSteps: 0.8,
  },
  performance: {
    name: 'Performance',
    bloomStrength: 0.7,
    bloomRadius: 0.5,
    bloomThreshold: 0.9,
    godrays: false,
    streaks: false,
    lensFlare: false,
    fxaa: true,
    lensing: true,
    pixelRatioCap: 1,
    shadowMapSize: 512,
    shadows: false,
    asteroidScale: 0.4,
    particleScale: 0.5,
    starCount: 3500,
    nebulaSteps: 0.55,
  },
}

export const DEFAULT_PRESET: PresetName = 'high'

// Per-system color grade applied to the composite pass. Subtle; sets the mood.
export interface GradeConfig {
  exposure: number
  saturation: number
  contrast: number
  vignette: number
  chroma: number
  grain: number
  lift: number // hex shadow tint added in shadows
  gain: number // hex highlight tint
  tint: number // hex overall multiply
}
