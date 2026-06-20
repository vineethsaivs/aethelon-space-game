// A star system is pure data (docs/05 section 7). SystemLoader reads a SystemDef
// and builds/tears down the scene; adding a system is authoring data, not engine
// code. Vectors are [x,y,z] tuples for terse data; the loader converts them.

export type Vec3 = [number, number, number]

export type ObjectiveType = 'defend' | 'destroy' | 'survive' | 'reach'
export type HazardType = 'solarflare' | 'gravity' | 'none'

export interface NebulaDef {
  colorA: number
  colorB: number
  colorC: number
  band: number
  density: number
  brightness: number
}

export interface LightingDef {
  sunDir: Vec3 // direction TO the star (normalized in loader)
  keyColor: number
  keyIntensity: number
  ambientColor: number
  ambientIntensity: number
  rimColor: number
  rimIntensity: number
  fillColor: number
  fillIntensity: number
}

export interface EnvDef {
  top: number
  horizon: number
  bottom: number
  sunColor: number
  sunIntensity: number
}

export interface GradeDef {
  exposure: number
  saturation: number
  contrast: number
  vignette: number
  chroma: number
  grain: number
  lift: number // hex shadow tint
  gain: number // hex highlight tint
  tint: number // hex overall multiply
}

export interface SunDef {
  color: number
  coolColor: number
  radius: number
  dying: boolean
  intensity: number
  distance: number // placed at sunDir * distance
}

export interface LivingStarDef {
  color: number
  radius: number
  intensity: number
  distance: number // placed at sunDir * distance
}

export interface GasGiantDef {
  position: Vec3
  radius: number
  bandColorA: number
  bandColorB: number
  bandColorC: number
  atmoColor: number
  ringColor: number
  ringInner: number
  ringOuter: number
}

export interface BlackHoleDef {
  position: Vec3
  radius: number
  diskColorInner: number
  diskColorOuter: number
  diskOuter: number
}

export interface AsteroidsDef {
  count: number
  center: Vec3
  innerRadius: number
  outerRadius: number
  thickness: number
  color: number
  minScale: number
  maxScale: number
}

export interface WormholeDef {
  position: Vec3
  radius: number
  colorA: number
  colorB: number
}

export interface EnemyMixDef {
  drones: number
  gunships: number
  capital: boolean
  boss?: boolean // the multi-phase Leviathan boss (climax)
}

export interface SystemDef {
  id: string
  name: string
  subtitle: string
  seed: number
  nebula: NebulaDef
  aurora?: boolean // use the aurora-curtain nebula instead of the fbm cloud nebula
  lighting: LightingDef
  env: EnvDef
  grade: GradeDef
  sun?: SunDef
  livingStar?: LivingStarDef
  gasGiant?: GasGiantDef
  blackHole?: BlackHoleDef
  asteroids?: AsteroidsDef
  wormhole: WormholeDef
  objective: ObjectiveType
  objectiveText: string
  enemies: EnemyMixDef
  hazard: HazardType
  music: 'calm' | 'tense' | 'climax'
}
