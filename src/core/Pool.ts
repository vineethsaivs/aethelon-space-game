// Generic object pool. Pre-allocate on system load, acquire/release in the hot
// path, and the projectile/particle/debris systems stay allocation-free at
// runtime (see docs/05-ARCHITECTURE.md, section 4).
export class Pool<T> {
  private readonly free: T[] = []
  private readonly active = new Set<T>()

  constructor(
    private readonly factory: () => T,
    private readonly onReset?: (item: T) => void,
    prealloc = 0,
  ) {
    for (let i = 0; i < prealloc; i++) this.free.push(this.factory())
  }

  acquire(): T {
    const item = this.free.pop() ?? this.factory()
    this.active.add(item)
    return item
  }

  release(item: T): void {
    if (!this.active.delete(item)) return
    this.onReset?.(item)
    this.free.push(item)
  }

  releaseAll(): void {
    for (const item of this.active) {
      this.onReset?.(item)
      this.free.push(item)
    }
    this.active.clear()
  }

  forEachActive(fn: (item: T) => void): void {
    this.active.forEach(fn)
  }

  get activeCount(): number {
    return this.active.size
  }
}
