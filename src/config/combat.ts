// Weapon, defense, and enemy balance. One file so the all-night tuning pass and
// the debug panel can retune feel without hunting through logic (docs/01 s5).

export const WEAPONS = {
  plasma: {
    fireRate: 9, // shots/s per cannon
    speed: 620, // units/s
    damage: 9,
    life: 2.4, // s before despawn
    heatPerShot: 0.06, // fraction of heat capacity
    overheatLock: 1.1, // s lockout when heat hits 1.0
    heatCooldown: 0.42, // heat fraction shed per second
    converge: 900, // distance the two barrels converge toward
    color: 0x66ddff,
    radius: 0.5,
  },
  missile: {
    speed: 130,
    accel: 240,
    maxSpeed: 360,
    damage: 46,
    life: 6.0,
    turnRate: 3.2, // rad/s proportional-navigation steering cap
    lockTime: 0.55, // s to acquire one lock
    maxLocks: 3,
    salvoSpacing: 0.09, // s between salvo launches
    reload: 1.4,
    color: 0xffa657,
    radius: 0.7,
  },
} as const

export const DEFENSE = {
  shieldMax: 100,
  shieldRegen: 14, // per second
  shieldRegenDelay: 2.4, // s after damage before regen resumes
  hullMax: 100,
  contactDamage: 18, // asteroid / ship collision
} as const

// Enemy archetypes. Instanced where cheap; pooled meshes otherwise.
export const ENEMIES = {
  drone: {
    hull: 18,
    speed: 120,
    accel: 130,
    turn: 2.6,
    fireRate: 1.2,
    burst: 2,
    damage: 4,
    projSpeed: 380,
    range: 360,
    salvage: 12,
    score: 100,
    radius: 2.2,
    color: 0xff5a7a,
  },
  gunship: {
    hull: 70,
    speed: 78,
    accel: 70,
    turn: 1.4,
    fireRate: 3.5,
    burst: 1,
    damage: 7,
    projSpeed: 440,
    range: 520,
    salvage: 40,
    score: 350,
    radius: 4.5,
    color: 0xff8a3a,
  },
  capital: {
    hull: 900,
    coreHull: 600,
    turretHull: 90,
    speed: 10,
    turn: 0.12,
    turretTurn: 1.1, // rad/s eased tracking
    turretFireRate: 1.1,
    turretDamage: 11,
    turretRange: 900,
    projSpeed: 520,
    salvage: 400,
    score: 5000,
    radius: 34,
  },
} as const

export const COMBO = {
  window: 3.2, // s to chain a kill before the multiplier resets
  step: 0.5, // multiplier gained per chained kill
  max: 8,
} as const

export type WeaponConfig = typeof WEAPONS
export type EnemyConfig = typeof ENEMIES

// Common shape of the drone/gunship archetypes (widened to numbers so a single
// field can hold either).
export interface EnemyArchetype {
  hull: number
  speed: number
  accel: number
  turn: number
  fireRate: number
  burst: number
  damage: number
  projSpeed: number
  range: number
  salvage: number
  score: number
  radius: number
  color: number
}
