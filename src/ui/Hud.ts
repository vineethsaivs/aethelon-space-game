import { PerspectiveCamera, Quaternion, Vector3 } from 'three'
import type { Ship } from '../entities/Ship'
import type { CombatSystem } from '../gameplay/CombatSystem'

// Diegetic, thin, glowing holographic HUD drawn on a 2D canvas overlay (docs/02
// section 8, docs/03 section 8): a springy reticle + lead indicator, shield / hull
// / heat / boost bars, a 3D radar, an animated lock-on reticle, off-screen threat
// arrows, the objective tracker, and damage feedback. Everything eases and
// flickers subtly; nothing is a flat opaque box.

export interface HudExtras {
  score: number
  salvage: number
  combo: number
  systemName: string
  systemSub: string
  objective: string
  objectiveSub: string
  damageFlash: number
  enemyCount: number
  waypoint: Vector3 | null
  waypointLabel: string
  ability: number // Drift readiness 0..1 (1 = ready)
}

const _proj = new Vector3()
const _rel = new Vector3()
const _invQ = new Quaternion()
const ACCENT = '#6fe9ff'
// hostile / objective colors; swapped for a colorblind-safe palette via setColorblind
let WARN = '#ff5a6a'
let GOLD = '#ffcf6a'

export class Hud {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private w = 0
  private h = 0
  private dpr = 1
  private t = 0
  visible = true
  // eased display values
  private dShield = 1
  private dHull = 1
  private dHeat = 0
  private dBoost = 1

  constructor() {
    const canvas = document.createElement('canvas')
    canvas.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:20'
    document.body.appendChild(canvas)
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.resize()
    window.addEventListener('resize', this.resize)
  }

  private resize = (): void => {
    this.dpr = Math.min(window.devicePixelRatio, 2)
    this.w = window.innerWidth
    this.h = window.innerHeight
    this.canvas.width = this.w * this.dpr
    this.canvas.height = this.h * this.dpr
  }

  toggle(): void {
    this.visible = !this.visible
    this.canvas.style.display = this.visible ? '' : 'none'
  }

  clear(): void {
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    this.ctx.clearRect(0, 0, this.w, this.h)
  }

  // colorblind-safe palette: amber hostiles + bright yellow objectives read
  // distinctly from the cyan friendly/HUD color for red-green color deficiency.
  setColorblind(on: boolean): void {
    WARN = on ? '#ff9e1f' : '#ff5a6a'
    GOLD = on ? '#ffe14d' : '#ffcf6a'
  }

  private project(camera: PerspectiveCamera, world: Vector3): { x: number; y: number; on: boolean } {
    _proj.copy(world).project(camera)
    const on = _proj.z < 1 && Math.abs(_proj.x) <= 1 && Math.abs(_proj.y) <= 1
    return { x: (_proj.x * 0.5 + 0.5) * this.w, y: (-_proj.y * 0.5 + 0.5) * this.h, on }
  }

  draw(dt: number, camera: PerspectiveCamera, ship: Ship, combat: CombatSystem, x: HudExtras): void {
    if (!this.visible) return
    this.t += dt
    const ctx = this.ctx
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, this.w, this.h)

    // ease bar values
    const k = 1 - Math.exp(-10 * dt)
    this.dShield += (ship.shieldFrac - this.dShield) * k
    this.dHull += (ship.hullFrac - this.dHull) * k
    this.dHeat += (ship.heatFrac - this.dHeat) * k
    this.dBoost += (ship.boostFuelFrac - this.dBoost) * k

    this.drawTargetBrackets(ctx, camera, ship, combat)
    this.drawThreatArrows(ctx, camera, ship, combat)
    this.drawRadar(ctx, ship, combat)
    if (x.waypoint) this.drawWaypoint(ctx, camera, ship, x.waypoint, x.waypointLabel)
    this.drawReticle(ctx, camera, ship)
    this.drawLock(ctx, camera, combat)
    this.drawBars(ctx, ship, x.ability)
    this.drawTopBar(ctx, x)
    this.drawObjective(ctx, x)
    this.drawDamage(ctx, ship, x.damageFlash)
  }

  private drawWaypoint(ctx: CanvasRenderingContext2D, camera: PerspectiveCamera, ship: Ship, world: Vector3, label: string): void {
    const p = this.project(camera, world)
    _proj.copy(world).project(camera)
    const behind = _proj.z > 1
    const dist = Math.round(ship.position.distanceTo(world))
    ctx.save()
    this.glowLine(ctx, GOLD, 10)
    ctx.fillStyle = GOLD
    ctx.strokeStyle = GOLD
    ctx.lineWidth = 1.5
    if (p.on && !behind) {
      ctx.globalAlpha = 0.9
      const s = 9 + Math.sin(this.t * 3) * 2
      ctx.beginPath()
      ctx.moveTo(p.x, p.y - s)
      ctx.lineTo(p.x + s, p.y)
      ctx.lineTo(p.x, p.y + s)
      ctx.lineTo(p.x - s, p.y)
      ctx.closePath()
      ctx.stroke()
      ctx.shadowBlur = 0
      ctx.font = '600 11px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(`${label}  ${dist}`, p.x, p.y - 18)
    } else {
      const cx = this.w / 2
      const cy = this.h / 2
      let dx = p.x - cx
      let dy = p.y - cy
      if (behind) {
        dx = -dx
        dy = -dy
      }
      const ang = Math.atan2(dy, dx)
      const rad = Math.min(this.w, this.h) * 0.36
      const ax = cx + Math.cos(ang) * rad
      const ay = cy + Math.sin(ang) * rad
      ctx.translate(ax, ay)
      ctx.rotate(ang)
      ctx.globalAlpha = 0.9
      ctx.beginPath()
      ctx.moveTo(12, 0)
      ctx.lineTo(-7, -7)
      ctx.lineTo(-7, 7)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }

  private glowLine(ctx: CanvasRenderingContext2D, color: string, blur: number): void {
    ctx.strokeStyle = color
    ctx.shadowColor = color
    ctx.shadowBlur = blur
  }

  private drawReticle(ctx: CanvasRenderingContext2D, camera: PerspectiveCamera, ship: Ship): void {
    // ship forward aim point
    _rel.copy(ship.forward).multiplyScalar(400).add(ship.position)
    const p = this.project(camera, _rel)
    if (!p.on) return
    const pulse = 1 + Math.sin(this.t * 4) * 0.04
    ctx.save()
    this.glowLine(ctx, ACCENT, 8)
    ctx.lineWidth = 1.5
    ctx.globalAlpha = 0.9
    // rotating brackets
    const r = 18 * pulse
    ctx.beginPath()
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + this.t * 0.4
      const a2 = a + 0.5
      ctx.moveTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r)
      ctx.arc(p.x, p.y, r, a, a2)
    }
    ctx.stroke()
    // center dot
    ctx.fillStyle = ACCENT
    ctx.beginPath()
    ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  private drawLock(ctx: CanvasRenderingContext2D, camera: PerspectiveCamera, combat: CombatSystem): void {
    const lock = combat.currentLock
    if (!lock || !lock.active) return
    const p = this.project(camera, lock.position)
    if (!p.on) return
    const frac = combat.lockFrac
    ctx.save()
    const col = frac >= 1 ? WARN : GOLD
    this.glowLine(ctx, col, 10)
    ctx.lineWidth = 2
    // converging brackets
    const spread = 40 - frac * 22
    const s = 12
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const cx = p.x + sx * spread
      const cy = p.y + sy * spread
      ctx.beginPath()
      ctx.moveTo(cx + sx * s, cy)
      ctx.lineTo(cx, cy)
      ctx.lineTo(cx, cy + sy * s)
      ctx.stroke()
    }
    if (frac >= 1) {
      ctx.globalAlpha = 0.7 + Math.sin(this.t * 18) * 0.3
      ctx.beginPath()
      ctx.arc(p.x, p.y, 30, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = WARN
      ctx.font = '600 11px ui-monospace, monospace'
      ctx.fillText('LOCK', p.x + 36, p.y - 28)
    }
    ctx.restore()
  }

  // A bracket box around every on-screen enemy so the player can always see what
  // and where to shoot, plus its distance. Off-screen enemies use the threat arrows.
  private drawTargetBrackets(ctx: CanvasRenderingContext2D, camera: PerspectiveCamera, ship: Ship, combat: CombatSystem): void {
    ctx.save()
    ctx.textAlign = 'center'
    combat.forEachBlip((pos, alive, kind) => {
      if (!alive) return
      _proj.copy(pos).project(camera)
      if (_proj.z > 1) return // behind the camera
      const sx = (_proj.x * 0.5 + 0.5) * this.w
      const sy = (-_proj.y * 0.5 + 0.5) * this.h
      const onScreen = Math.abs(_proj.x) <= 1 && Math.abs(_proj.y) <= 1
      if (!onScreen) return // edge arrows handle these
      const dist = ship.position.distanceTo(pos)
      const col = kind === 'core' ? '#ff3aa0' : kind === 'gunship' ? GOLD : WARN
      // bracket scales gently with proximity so close threats read bigger
      const half = kind === 'core' ? 52 : Math.max(20, Math.min(40, 8000 / Math.max(dist, 40)))
      const len = half * 0.5
      const pulse = 1 + Math.sin(this.t * 6 + sx) * 0.08
      this.glowLine(ctx, col, 9)
      ctx.lineWidth = 2.2
      ctx.globalAlpha = 0.95
      for (const [dx, dy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const bx = sx + dx * half * pulse
        const by = sy + dy * half * pulse
        ctx.beginPath()
        ctx.moveTo(bx - dx * len, by)
        ctx.lineTo(bx, by)
        ctx.lineTo(bx, by - dy * len)
        ctx.stroke()
      }
      // a bright center pip so even a tiny distant enemy is unmistakable
      ctx.beginPath()
      ctx.arc(sx, sy, 2.4, 0, Math.PI * 2)
      ctx.fillStyle = col
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.fillStyle = col
      ctx.font = '600 9px ui-monospace, monospace'
      ctx.fillText(`${Math.round(dist)}m`, sx, sy + half + 12)
    })
    ctx.restore()
  }

  private drawThreatArrows(ctx: CanvasRenderingContext2D, camera: PerspectiveCamera, ship: Ship, combat: CombatSystem): void {
    const cx = this.w / 2
    const cy = this.h / 2
    ctx.save()
    combat.forEachBlip((pos, alive) => {
      if (!alive) return
      const p = this.project(camera, pos)
      // is it behind or off screen?
      _proj.copy(pos).project(camera)
      const behind = _proj.z > 1
      if (p.on && !behind) return
      // direction from center to the (clamped) target
      let dx = p.x - cx
      let dy = p.y - cy
      if (behind) {
        dx = -dx
        dy = -dy
      }
      const ang = Math.atan2(dy, dx)
      const rad = Math.min(this.w, this.h) * 0.4
      const ax = cx + Math.cos(ang) * rad
      const ay = cy + Math.sin(ang) * rad
      ctx.translate(ax, ay)
      ctx.rotate(ang)
      const pulse = 1 + Math.sin(this.t * 7) * 0.18
      this.glowLine(ctx, WARN, 12)
      ctx.fillStyle = WARN
      ctx.globalAlpha = 0.9
      ctx.beginPath()
      ctx.moveTo(20 * pulse, 0)
      ctx.lineTo(-9, -11)
      ctx.lineTo(-3, 0)
      ctx.lineTo(-9, 11)
      ctx.closePath()
      ctx.fill()
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    })
    ctx.restore()
  }

  private drawRadar(ctx: CanvasRenderingContext2D, ship: Ship, combat: CombatSystem): void {
    const R = 78
    const cx = this.w / 2
    const cy = this.h - R - 24
    const range = 1600
    ctx.save()
    ctx.translate(cx, cy)
    // disc
    this.glowLine(ctx, ACCENT, 6)
    ctx.lineWidth = 1.2
    ctx.globalAlpha = 0.5
    ctx.beginPath()
    ctx.arc(0, 0, R, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 0.25
    ctx.beginPath()
    ctx.arc(0, 0, R * 0.6, 0, Math.PI * 2)
    ctx.moveTo(-R, 0)
    ctx.lineTo(R, 0)
    ctx.moveTo(0, -R)
    ctx.lineTo(0, R)
    ctx.stroke()
    // sweep line
    ctx.globalAlpha = 0.35
    const sweep = this.t * 1.4
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(Math.cos(sweep) * R, Math.sin(sweep) * R)
    ctx.stroke()
    // player marker (forward = up)
    ctx.shadowBlur = 0
    ctx.fillStyle = ACCENT
    ctx.beginPath()
    ctx.moveTo(0, -6)
    ctx.lineTo(-4, 4)
    ctx.lineTo(4, 4)
    ctx.closePath()
    ctx.fill()
    // blips in ship-local frame
    _invQ.copy(ship.quaternion).invert()
    combat.forEachBlip((pos, alive, kind) => {
      if (!alive) return
      _rel.copy(pos).sub(ship.position).applyQuaternion(_invQ)
      const d = Math.hypot(_rel.x, _rel.z)
      if (d > range) return
      const rx = (_rel.x / range) * R
      const ry = (-_rel.z / range) * R // forward (-z local) -> up
      const high = _rel.y > 40
      const low = _rel.y < -40
      ctx.globalAlpha = 0.95
      const col = kind === 'core' ? '#ff3aa0' : kind === 'gunship' ? GOLD : WARN
      const size = kind === 'core' ? 4.5 : kind === 'gunship' || kind === 'turret' ? 3 : 2.2
      this.glowLine(ctx, col, 6)
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.arc(rx, ry, size, 0, Math.PI * 2)
      ctx.fill()
      if (high || low) {
        ctx.beginPath()
        ctx.moveTo(rx, ry)
        ctx.lineTo(rx, ry + (high ? -5 : 5))
        ctx.stroke()
      }
    })
    ctx.restore()
  }

  private bar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    frac: number,
    color: string,
    label: string,
    flash = false,
  ): void {
    ctx.save()
    ctx.shadowBlur = 0
    ctx.globalAlpha = 0.85
    ctx.fillStyle = 'rgba(10,18,28,0.55)'
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = 'rgba(120,200,255,0.25)'
    ctx.lineWidth = 1
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
    // fill
    this.glowLine(ctx, color, flash ? 14 : 6)
    ctx.fillStyle = color
    ctx.globalAlpha = flash ? 0.9 + Math.sin(this.t * 30) * 0.1 : 0.9
    ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * frac), h - 2)
    ctx.shadowBlur = 0
    ctx.fillStyle = 'rgba(180,220,255,0.8)'
    ctx.font = '600 9px ui-monospace, monospace'
    ctx.fillText(label, x, y - 4)
    ctx.restore()
  }

  private drawBars(ctx: CanvasRenderingContext2D, ship: Ship, ability: number): void {
    const bx = 28
    const by = this.h - 116
    const bw = 200
    this.bar(ctx, bx, by, bw, 9, this.dShield, ship.shieldFrac < 0.3 ? WARN : ACCENT, 'SHIELD')
    this.bar(ctx, bx, by + 22, bw, 9, this.dHull, this.dHull < 0.3 ? WARN : '#7affc0', 'HULL', this.dHull < 0.3)
    // heat (fills toward red; overheat flashes)
    const heatCol = ship.overheated ? WARN : this.dHeat > 0.7 ? GOLD : '#ff8a5a'
    this.bar(ctx, bx, by + 44, bw, 7, this.dHeat, heatCol, ship.overheated ? 'OVERHEAT' : 'HEAT', ship.overheated)
    this.bar(ctx, bx, by + 64, bw, 7, this.dBoost, '#9a7aff', 'BOOST')
    // Drift ability: full + bright cyan when ready, refilling while on cooldown
    const ready = ability >= 0.999
    this.bar(ctx, bx, by + 84, bw, 7, ability, ready ? '#49e7ff' : '#3a6a9a', ready ? 'DRIFT [F]' : 'DRIFT', ready)
  }

  private drawTopBar(ctx: CanvasRenderingContext2D, x: HudExtras): void {
    ctx.save()
    ctx.shadowBlur = 0
    ctx.textAlign = 'right'
    ctx.fillStyle = GOLD
    ctx.shadowColor = GOLD
    ctx.shadowBlur = 8
    ctx.font = '700 22px ui-monospace, monospace'
    ctx.fillText(String(x.score).padStart(6, '0'), this.w - 28, 40)
    ctx.shadowBlur = 0
    ctx.font = '600 11px ui-monospace, monospace'
    ctx.fillStyle = 'rgba(180,220,255,0.7)'
    ctx.fillText('SCORE', this.w - 28, 54)
    ctx.fillStyle = ACCENT
    ctx.fillText(`SALVAGE ${x.salvage}`, this.w - 28, 72)
    if (x.combo > 1) {
      ctx.fillStyle = WARN
      ctx.shadowColor = WARN
      ctx.shadowBlur = 8
      ctx.font = '700 16px ui-monospace, monospace'
      ctx.fillText(`x${x.combo.toFixed(1)}`, this.w - 28, 94)
    }
    ctx.restore()
  }

  private drawObjective(ctx: CanvasRenderingContext2D, x: HudExtras): void {
    ctx.save()
    ctx.shadowBlur = 0
    ctx.textAlign = 'left'
    ctx.fillStyle = ACCENT
    ctx.shadowColor = ACCENT
    ctx.shadowBlur = 6
    ctx.font = '700 13px ui-monospace, monospace'
    ctx.fillText(x.systemName, 28, 38)
    ctx.shadowBlur = 0
    ctx.font = '500 10px ui-monospace, monospace'
    ctx.fillStyle = 'rgba(160,200,240,0.6)'
    ctx.fillText(x.systemSub.toUpperCase(), 28, 52)
    // objective
    ctx.fillStyle = GOLD
    ctx.shadowColor = GOLD
    ctx.shadowBlur = 6
    ctx.font = '600 12px ui-monospace, monospace'
    ctx.fillText('OBJECTIVE  ' + x.objective, 28, 78)
    ctx.shadowBlur = 0
    ctx.fillStyle = 'rgba(160,200,240,0.6)'
    ctx.font = '500 10px ui-monospace, monospace'
    ctx.fillText(x.objectiveSub, 28, 92)
    ctx.restore()
  }

  private drawDamage(ctx: CanvasRenderingContext2D, ship: Ship, flash: number): void {
    const low = ship.hullFrac < 0.3 ? (0.3 - ship.hullFrac) / 0.3 : 0
    const amt = Math.max(flash, low * (0.4 + Math.sin(this.t * 6) * 0.15))
    if (amt < 0.01) return
    const g = ctx.createRadialGradient(
      this.w / 2,
      this.h / 2,
      Math.min(this.w, this.h) * 0.3,
      this.w / 2,
      this.h / 2,
      Math.max(this.w, this.h) * 0.7,
    )
    g.addColorStop(0, 'rgba(255,40,60,0)')
    g.addColorStop(1, `rgba(255,30,50,${0.55 * amt})`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, this.w, this.h)
  }
}
