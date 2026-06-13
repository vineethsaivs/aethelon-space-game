// Lightweight FPS / frame-time overlay. Visible in dev, toggle with F3. The
// overnight build should hide this by default in the shipped menu build and keep
// the toggle (docs/02-VISUAL-TARGET.md, performance presets).
export class FpsOverlay {
  private readonly el: HTMLDivElement
  private last = performance.now()
  private accum = 0
  private frames = 0
  private visible = true

  constructor() {
    const el = document.createElement('div')
    el.style.cssText = [
      'position:fixed',
      'bottom:10px',
      'left:12px',
      'z-index:50',
      'font:600 12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace',
      'color:#8fe9ff',
      'text-shadow:0 0 8px rgba(60,200,255,.6)',
      'pointer-events:none',
      'letter-spacing:.05em',
    ].join(';')
    el.textContent = 'fps --'
    document.body.appendChild(el)
    this.el = el
  }

  update(): void {
    const now = performance.now()
    const dt = (now - this.last) / 1000
    this.last = now
    this.accum += dt
    this.frames++
    if (this.accum >= 0.5) {
      const fps = this.frames / this.accum
      this.frames = 0
      this.accum = 0
      if (this.visible) {
        const ms = (1000 / Math.max(fps, 1)).toFixed(1)
        this.el.textContent = `fps ${fps.toFixed(0)}  ${ms}ms`
      }
    }
  }

  toggle(): void {
    this.visible = !this.visible
    this.el.style.display = this.visible ? '' : 'none'
  }
}
