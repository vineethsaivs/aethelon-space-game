import { Time } from './Time'

// Fixed-timestep game loop with interpolated rendering. Simulation runs in
// deterministic fixed steps; rendering happens once per animation frame with an
// interpolation alpha in [0, 1]. The accumulator is clamped so a stalled tab
// cannot trigger a spiral of death.
export class Loop {
  private rafId = 0
  private lastTime = 0
  private accumulator = 0
  private running = false

  constructor(
    private readonly time: Time,
    private readonly onUpdate: (dt: number) => void,
    private readonly onRender: (alpha: number) => void,
    private readonly maxFrameTime = 0.25,
  ) {}

  start(): void {
    if (this.running) return
    this.running = true
    this.lastTime = performance.now()
    this.rafId = requestAnimationFrame(this.tick)
  }

  stop(): void {
    this.running = false
    cancelAnimationFrame(this.rafId)
  }

  private tick = (now: number): void => {
    if (!this.running) return
    this.rafId = requestAnimationFrame(this.tick)

    let frameTime = (now - this.lastTime) / 1000
    this.lastTime = now
    if (frameTime > this.maxFrameTime) frameTime = this.maxFrameTime

    const step = this.time.fixedStep
    this.accumulator += frameTime * this.time.effectiveScale(frameTime)

    while (this.accumulator >= step) {
      this.onUpdate(step)
      this.time.elapsed += step
      this.accumulator -= step
    }

    this.time.alpha = this.accumulator / step
    this.onRender(this.time.alpha)
  }
}
