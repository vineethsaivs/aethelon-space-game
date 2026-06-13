import type { UpgradeKey } from '../ui/Menus'

// Per-run modifiers the ship and combat read by reference, so buying an upgrade
// updates feel instantly. Salvage spent between systems raises levels; mods are
// recomputed from levels. Run stats + persisted high score live here too
// (docs/01 section 6).
export interface RunMods {
  speed: number
  boost: number
  fireRate: number
  heatCap: number
  damage: number
  shieldMax: number
  shieldRegen: number
  hullMax: number
}

export function defaultMods(): RunMods {
  return { speed: 1, boost: 1, fireRate: 1, heatCap: 1, damage: 1, shieldMax: 1, shieldRegen: 1, hullMax: 1 }
}

const HISCORE_KEY = 'aethelon.hiscore'

export class Progression {
  readonly mods = defaultMods()
  readonly levels: Record<UpgradeKey, number> = { engine: 0, weapons: 0, shields: 0, hull: 0 }
  readonly maxLevel = 4
  salvage = 0
  score = 0
  systemsCleared = 0
  kills = 0
  startTime = performance.now()

  reset(): void {
    this.levels.engine = 0
    this.levels.weapons = 0
    this.levels.shields = 0
    this.levels.hull = 0
    this.salvage = 0
    this.score = 0
    this.systemsCleared = 0
    this.kills = 0
    this.startTime = performance.now()
    this.recompute()
  }

  cost(key: UpgradeKey): number {
    const lvl = this.levels[key]
    return Math.round(120 * Math.pow(1.7, lvl))
  }

  maxed(key: UpgradeKey): boolean {
    return this.levels[key] >= this.maxLevel
  }

  costs(): Record<UpgradeKey, number> {
    return {
      engine: this.cost('engine'),
      weapons: this.cost('weapons'),
      shields: this.cost('shields'),
      hull: this.cost('hull'),
    }
  }

  maxedAll(): Record<UpgradeKey, boolean> {
    return {
      engine: this.maxed('engine'),
      weapons: this.maxed('weapons'),
      shields: this.maxed('shields'),
      hull: this.maxed('hull'),
    }
  }

  buy(key: UpgradeKey): boolean {
    if (this.maxed(key)) return false
    const c = this.cost(key)
    if (this.salvage < c) return false
    this.salvage -= c
    this.levels[key]++
    this.recompute()
    return true
  }

  private recompute(): void {
    const m = this.mods
    m.speed = 1 + this.levels.engine * 0.14
    m.boost = 1 + this.levels.engine * 0.1
    m.fireRate = 1 + this.levels.weapons * 0.13
    m.heatCap = 1 + this.levels.weapons * 0.18
    m.damage = 1 + this.levels.weapons * 0.1
    m.shieldMax = 1 + this.levels.shields * 0.2
    m.shieldRegen = 1 + this.levels.shields * 0.22
    m.hullMax = 1 + this.levels.hull * 0.22
  }

  get hiscore(): number {
    const v = Number(localStorage.getItem(HISCORE_KEY) || '0')
    return Number.isFinite(v) ? v : 0
  }

  commitHiscore(): boolean {
    const best = this.hiscore
    if (this.score > best) {
      try {
        localStorage.setItem(HISCORE_KEY, String(this.score))
      } catch {
        /* storage may be blocked; ignore */
      }
      return true
    }
    return false
  }

  get timeSec(): number {
    return (performance.now() - this.startTime) / 1000
  }
}
