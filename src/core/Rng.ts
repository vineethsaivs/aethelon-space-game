// Seeded pseudo-random generator (mulberry32). Deterministic per seed so star
// systems and layouts are reproducible for debugging and a future share-a-seed
// feature (docs/05-ARCHITECTURE.md, section 8). Use this for gameplay/world
// generation; keep free-running Math.random only for cosmetic flourishes.
export class Rng {
  private state: number

  constructor(seed = 0x9e3779b9) {
    this.state = seed >>> 0
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next()
  }

  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1))
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)]
  }

  sign(): number {
    return this.next() < 0.5 ? -1 : 1
  }
}
