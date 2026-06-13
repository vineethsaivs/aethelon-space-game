// Keyboard + mouse input. Tracks held keys, edge-triggered presses (cleared each
// fixed step), the pointer position (raw and normalized to [-1, 1]), and mouse
// buttons. Gamepad support is a backlog item (docs/07-BACKLOG.md).
export class Input {
  private readonly down = new Set<string>()
  private readonly pressed = new Set<string>()
  readonly pointer = { x: 0, y: 0, nx: 0, ny: 0 }
  readonly mouseButtons = new Set<number>()

  constructor() {
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('pointermove', this.onPointerMove)
    window.addEventListener('pointerdown', this.onPointerDown)
    window.addEventListener('pointerup', this.onPointerUp)
    window.addEventListener('blur', this.onBlur)
    window.addEventListener('contextmenu', this.onContextMenu)
  }

  isDown(code: string): boolean {
    return this.down.has(code)
  }

  wasPressed(code: string): boolean {
    return this.pressed.has(code)
  }

  isMouseDown(button = 0): boolean {
    return this.mouseButtons.has(button)
  }

  // Call at the end of each fixed step so edge-triggered presses fire once.
  endStep(): void {
    this.pressed.clear()
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('pointerdown', this.onPointerDown)
    window.removeEventListener('pointerup', this.onPointerUp)
    window.removeEventListener('blur', this.onBlur)
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.down.has(e.code)) this.pressed.add(e.code)
    this.down.add(e.code)
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    this.down.delete(e.code)
  }

  private onPointerMove = (e: PointerEvent): void => {
    this.pointer.x = e.clientX
    this.pointer.y = e.clientY
    this.pointer.nx = (e.clientX / window.innerWidth) * 2 - 1
    this.pointer.ny = -((e.clientY / window.innerHeight) * 2 - 1)
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.mouseButtons.add(e.button)
  }

  private onPointerUp = (e: PointerEvent): void => {
    this.mouseButtons.delete(e.button)
  }

  private onBlur = (): void => {
    this.down.clear()
    this.mouseButtons.clear()
  }

  private onContextMenu = (e: Event): void => {
    e.preventDefault()
  }
}
