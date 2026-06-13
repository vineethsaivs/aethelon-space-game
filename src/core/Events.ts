export type Handler<T> = (payload: T) => void

// Minimal typed event bus. Declare an event map and get fully typed on/emit.
//   type GameEvents = { 'enemy:killed': { id: number }, 'player:dead': void }
//   const bus = new EventBus<GameEvents>()
export class EventBus<Events extends Record<string, unknown>> {
  private readonly handlers: { [K in keyof Events]?: Set<Handler<Events[K]>> } = {}

  on<K extends keyof Events>(type: K, fn: Handler<Events[K]>): () => void {
    let set = this.handlers[type]
    if (!set) {
      set = new Set()
      this.handlers[type] = set
    }
    set.add(fn)
    return () => this.off(type, fn)
  }

  off<K extends keyof Events>(type: K, fn: Handler<Events[K]>): void {
    this.handlers[type]?.delete(fn)
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    this.handlers[type]?.forEach((fn) => fn(payload))
  }
}
