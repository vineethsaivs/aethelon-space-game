import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { Time } from './core/Time'
import { Loop } from './core/Loop'
import { Input } from './core/Input'
import { createRenderer } from './render/Renderer'
import { detectPreset } from './render/Quality'
import { PostFX } from './render/PostFX'
import { CameraRig } from './render/CameraRig'
import { DebugPanel } from './render/DebugPanel'
import { FpsOverlay } from './ui/FpsOverlay'
import { Ship } from './entities/Ship'
import { LoadedSystem } from './world/SystemLoader'
import { CombatSystem } from './gameplay/CombatSystem'
import { Progression } from './gameplay/Progression'
import { Audio } from './audio/Audio'
import { Enemy } from './entities/Enemy'
import { Hud } from './ui/Hud'
import { Menus, type Settings, type UpgradeKey } from './ui/Menus'
import { SYSTEMS } from './config/systems'
import { PRESETS } from './config/visuals'
import { COMBO, DEFENSE } from './config/combat'
import { clamp, clamp01, damp, lerp, v0, v1, v2 } from './core/MathUtils'
import { Ease } from './core/Ease'
import type { Collider } from './world/celestial/AsteroidField'

type RunState = 'title' | 'playing' | 'paused' | 'dead' | 'upgrade' | 'win'
type Phase = 'combat' | 'reach' | 'warp'

const _entry = new Vector3()
const _fwd = new Vector3(0, 0, -1)

// Top-level state machine wiring the whole game (docs/05 section 2):
// TITLE -> (PLAYING <-> PAUSED) -> warp -> UPGRADE -> PLAYING -> ... -> WIN/DEAD.
// A run flows through systems via the wormhole, with objectives, an upgrade beat,
// and real win/lose states.
export class Game {
  private readonly renderer = createRenderer()
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 20000)
  private readonly time = new Time(120)
  private readonly input = new Input()
  private readonly post: PostFX
  private readonly rig: CameraRig
  private readonly fps = new FpsOverlay()
  private readonly debug: DebugPanel
  private readonly loop: Loop
  private readonly ship: Ship
  private readonly audio = new Audio()
  private readonly combat: CombatSystem
  private readonly hud = new Hud()
  private readonly prog = new Progression()
  private readonly menus: Menus
  private readonly white: HTMLDivElement

  private preset = PRESETS.high
  private pr = 1
  private system!: LoadedSystem
  private systemIndex = 0
  private state: RunState = 'title'
  private phase: Phase = 'combat'

  private prevRight = false
  private audioStarted = false
  private lastRender = performance.now()

  private comboMult = 1
  private comboTimer = 0
  private damageFlash = 0
  private astHitCd = 0
  private readonly astBuf: Collider[] = Array.from({ length: 8 }, () => ({
    position: new Vector3(),
    radius: 0,
  }))

  // waves
  private waveIndex = 0
  private waveTotal = 3
  private waveCooldown = 0
  private objectiveDone = false
  private bossFight = false

  // warp
  private warpActive = false
  private warpT = 0
  private warpSwapped = false
  private warpWhite = 0

  // time-dilation ability (Drift)
  private driftActive = false
  private driftTimer = 0
  private driftCooldown = 0
  private driftAmt = 0
  private readonly drift: HTMLDivElement

  // photo mode (free orbit camera + clean frame)
  private photoMode = false
  private readonly photoCam = { yaw: 0, pitch: 0.2 }
  private readonly photoFocus = new Vector3()
  private photoDist = 34
  private readonly photoHint: HTMLDivElement

  constructor() {
    document.body.appendChild(this.renderer.domElement)
    const detected = detectPreset(this.renderer)
    this.preset = PRESETS[detected]

    this.white = document.createElement('div')
    this.white.style.cssText =
      'position:fixed;inset:0;background:#eaf2ff;opacity:0;pointer-events:none;z-index:25;transition:none'
    document.body.appendChild(this.white)

    // the Drift overlay: a cool radial vignette that blooms in during time-dilation
    this.drift = document.createElement('div')
    this.drift.style.cssText =
      'position:fixed;inset:0;opacity:0;pointer-events:none;z-index:24;mix-blend-mode:screen;' +
      'background:radial-gradient(ellipse at center, rgba(60,120,255,0) 38%, rgba(40,90,200,0.5) 100%)'
    document.body.appendChild(this.drift)

    this.photoHint = document.createElement('div')
    this.photoHint.style.cssText =
      'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);display:none;z-index:31;' +
      'color:#9fe9ff;font:600 11px/1.6 ui-monospace,monospace;letter-spacing:.18em;text-transform:uppercase;' +
      'text-shadow:0 0 10px rgba(60,180,255,.6);pointer-events:none;text-align:center'
    this.photoHint.textContent = 'PHOTO MODE   ·   mouse orbit   ·   WASD pan   ·   Q/E zoom   ·   Shift fast   ·   P exit'
    document.body.appendChild(this.photoHint)

    this.ship = new Ship()
    this.ship.setMods(this.prog.mods)
    this.scene.add(this.ship.group)
    this.ship.onDamage = (dmg, shieldHit) => {
      this.rig.addTrauma(Math.min(0.7, 0.12 + dmg * 0.012))
      this.damageFlash = Math.min(1, this.damageFlash + (shieldHit ? 0.3 : 0.6))
      if (shieldHit) this.audio.shieldHit(0)
      else this.audio.hullHit(0)
    }

    this.post = new PostFX(this.renderer, this.scene, this.camera)
    this.rig = new CameraRig(this.camera)
    this.debug = new DebugPanel(this.renderer, this.post.bloom)

    this.combat = new CombatSystem(this.scene, {
      trauma: (a) => this.rig.addTrauma(a),
      hitStop: (s, scale) => this.time.triggerHitStop(s, scale),
      onKill: (e) => this.onKill(e),
      audio: this.audio,
    })
    this.combat.setMods(this.prog.mods)

    this.menus = new Menus(
      {
        onStart: () => this.startRun(),
        onResume: () => this.resume(),
        onRestart: () => this.startRun(),
        onQuit: () => this.gotoTitle(),
        onUpgrade: (k) => this.buyUpgrade(k),
        onContinue: () => this.continueFromUpgrade(),
        onSettingsChange: (s) => this.applySettings(s),
      },
      detected,
    )

    this.applySettings(this.menus.settings)
    this.gotoTitle()

    const resume = (): void => {
      if (this.audioStarted) return
      this.audioStarted = true
      this.audio.resume()
      this.audio.startMusic(this.system.def.music)
      this.applySettings(this.menus.settings)
    }
    window.addEventListener('pointerdown', resume)
    window.addEventListener('keydown', resume)

    this.loop = new Loop(this.time, this.update, this.render)
    window.addEventListener('resize', this.onResize)
  }

  start(): void {
    this.loop.start()
    document.getElementById('boot-hint')?.remove()
  }

  // ---- world build ----
  private buildWorld(index: number): void {
    if (this.system) this.system.dispose()
    this.systemIndex = index
    const def = SYSTEMS[index % SYSTEMS.length]
    this.system = new LoadedSystem(def, this.scene, this.renderer, this.preset, this.pr)
    this.post.applyGrade(def.grade)
  }

  private gotoTitle(): void {
    this.state = 'title'
    this.buildWorld(0)
    this.combat.reset()
    this.ship.group.visible = false
    this.menus.show('title')
    if (this.audioStarted) this.audio.startMusic('calm')
  }

  private startRun(): void {
    this.prog.reset()
    this.score = 0
    this.comboMult = 1
    this.menus.hideAll()
    this.enterSystem(0)
    this.state = 'playing'
  }

  private enterSystem(index: number): void {
    this.buildWorld(index)
    this.combat.reset()
    this.ship.group.visible = true
    this.ship.spawn(_entry.set(0, 0, 700), _fwd.set(0, 0, -1))
    this.rig.snapBehind(this.ship)
    this.rig.startIntro(5.5)
    this.rig.setFovBase(this.menus.settings.fov)
    this.phase = 'combat'
    this.objectiveDone = false
    this.waveIndex = 0
    this.waveTotal = 3
    this.waveCooldown = 0
    this.damageFlash = 0
    this.warpActive = false
    this.warpWhite = 0
    const def = this.system.def
    this.bossFight = def.enemies.capital || !!def.enemies.boss
    if (this.bossFight) {
      // a set-piece boss + a light escort, imposing on arrival
      const cp = new Vector3(140, 40, def.enemies.boss ? -1150 : -950)
      _fwd.copy(this.ship.position).sub(cp).normalize()
      if (def.enemies.boss) this.combat.spawnBoss(cp, _fwd)
      else this.combat.spawnCapital(cp, _fwd)
      this.combat.spawn('drone', new Vector3(180, 30, -560))
      this.combat.spawn('drone', new Vector3(-160, -20, -600))
      this.combat.spawn('gunship', new Vector3(60, 60, -660))
    } else {
      this.spawnWave(0)
      this.waveIndex = 1
    }
    if (this.audioStarted) this.audio.startMusic(this.system.def.music)
    this.camera.updateMatrixWorld(true)
    this.renderer.compile(this.scene, this.camera)
  }

  private spawnWave(i: number): void {
    const def = this.system.def
    const drones = Math.ceil(def.enemies.drones / this.waveTotal)
    const guns = Math.ceil(def.enemies.gunships / this.waveTotal) + (def.enemies.capital && i === this.waveTotal - 1 ? 3 : 0)
    // spawn each wave in a tight cone DIRECTLY AHEAD of the ship (forward is -Z) so
    // the player faces a readable cluster of bracketed targets, not a scattered ring.
    const center = this.ship.position
    const place = (n: number, dist: number, type: 'drone' | 'gunship'): void => {
      for (let k = 0; k < n; k++) {
        const spread = dist * 0.3
        const p = new Vector3(
          center.x + (Math.random() - 0.5) * spread,
          center.y + (Math.random() - 0.5) * spread * 0.5,
          center.z - dist - Math.random() * 280,
        )
        this.combat.spawn(type, p)
      }
    }
    place(drones, 460, 'drone')
    place(guns, 680, 'gunship')
  }

  private onKill(e: Enemy): void {
    this.prog.kills++
    this.comboMult = Math.min(COMBO.max, this.comboMult + COMBO.step)
    this.comboTimer = COMBO.window
    const gained = Math.round(e.score * this.comboMult)
    this.score += gained
    this.prog.score = this.score
    this.prog.salvage += e.salvage
  }

  private score = 0

  // ---- pause / state ----
  private pauseGame(): void {
    if (this.state !== 'playing') return
    this.state = 'paused'
    this.menus.show('pause')
  }

  private resume(): void {
    if (this.state !== 'paused') return
    this.state = 'playing'
    this.menus.hideAll()
  }

  // ---- objective / warp flow ----
  private completeObjective(): void {
    this.objectiveDone = true
    this.phase = 'reach'
  }

  private beginWarp(): void {
    this.phase = 'warp'
    this.warpActive = true
    this.warpT = 0
    this.warpSwapped = false
    this.audio.warp()
  }

  private finishWarpSwap(): void {
    this.warpActive = false // stop the dive; the white-out now fades over the new screen
    this.prog.systemsCleared++
    if (this.systemIndex + 1 < SYSTEMS.length) {
      this.state = 'upgrade'
      this.menus.updateUpgrade(this.prog.salvage, this.prog.costs(), this.prog.maxedAll())
      this.menus.show('upgrade')
    } else {
      this.winRun()
    }
  }

  private continueFromUpgrade(): void {
    this.menus.hideAll()
    this.enterSystem(this.systemIndex + 1)
    this.state = 'playing'
  }

  private buyUpgrade(k: UpgradeKey): boolean {
    const ok = this.prog.buy(k)
    if (ok) this.audio.uiSelect()
    else this.audio.uiMove()
    this.menus.updateUpgrade(this.prog.salvage, this.prog.costs(), this.prog.maxedAll())
    return ok
  }

  private die(): void {
    if (this.state === 'dead') return
    this.state = 'dead'
    this.explodePlayer()
    const newBest = this.prog.commitHiscore()
    this.audio.stopMusic()
    window.setTimeout(() => {
      this.menus.showSummary({
        win: false,
        systemsCleared: this.prog.systemsCleared,
        kills: this.prog.kills,
        salvage: this.prog.salvage,
        score: this.score,
        timeSec: this.prog.timeSec,
        best: this.prog.hiscore,
        newBest,
      })
    }, 1400)
  }

  private winRun(): void {
    this.state = 'win'
    const newBest = this.prog.commitHiscore()
    this.menus.showSummary({
      win: true,
      systemsCleared: this.prog.systemsCleared,
      kills: this.prog.kills,
      salvage: this.prog.salvage,
      score: this.score,
      timeSec: this.prog.timeSec,
      best: this.prog.hiscore,
      newBest,
    })
  }

  private explodePlayer(): void {
    this.combat.explosions.explode(this.ship.position, 1.4, 0, 0x9fe9ff, 0xff5a3a)
    this.rig.addTrauma(1)
    this.time.triggerHitStop(0.12, 0.04)
    this.ship.group.visible = false
  }

  // ---- settings ----
  private applySettings(s: Settings): void {
    this.preset = PRESETS[s.preset]
    this.pr = Math.min(window.devicePixelRatio, this.preset.pixelRatioCap)
    this.renderer.setPixelRatio(this.pr)
    this.post.applyPreset(this.preset)
    if (this.system) this.post.applyGrade(this.system.def.grade)
    if (s.reduceFlashing) this.post.bloom.strength = this.preset.bloomStrength * 0.6
    this.rig.shakeScale = s.shake
    this.rig.setFovBase(s.fov)
    this.hud.setColorblind(s.colorblind)
    this.audio.setMaster(s.master)
    this.audio.setSfx(s.sfx)
    this.audio.setMusic(s.music)
  }

  // ---- main loop ----
  private update = (dt: number): void => {
    // the warp white-out fades in every state (the swap leaves PLAYING mid-flash)
    if (!this.warpActive && this.warpWhite > 0) this.warpWhite = Math.max(0, this.warpWhite - dt * 1.2)

    if (this.input.wasPressed('Backquote')) this.debug.toggle()
    if (this.input.wasPressed('F3')) this.fps.toggle()
    if (this.input.wasPressed('KeyH')) this.hud.toggle()
    if (this.input.wasPressed('Escape')) {
      if (this.photoMode) this.exitPhoto()
      else if (this.state === 'playing') this.pauseGame()
      else if (this.state === 'paused') this.resume()
    }
    if (this.input.wasPressed('KeyR') && (this.state === 'dead' || this.state === 'win')) this.startRun()
    // debug skips (also handy if the player gets stuck): O completes the objective,
    // M jumps straight into the warp.
    if (this.input.wasPressed('KeyO') && this.state === 'playing' && this.phase === 'combat')
      this.completeObjective()
    if (this.input.wasPressed('KeyM') && this.state === 'playing' && !this.warpActive) this.beginWarp()
    // debug level-jump (1/2/3): load a system directly
    if (this.state === 'playing' && !this.warpActive) {
      if (this.input.wasPressed('Digit1')) this.enterSystem(0)
      else if (this.input.wasPressed('Digit2')) this.enterSystem(1)
      else if (this.input.wasPressed('Digit3')) this.enterSystem(2)
    }
    // Photo mode toggle (P): freeze the scene, free the camera, clean the frame
    if (this.input.wasPressed('KeyP') && this.state === 'playing' && !this.warpActive) {
      if (this.photoMode) this.exitPhoto()
      else this.enterPhoto()
    }
    if (this.photoMode) {
      this.updatePhoto(dt)
      this.input.endStep()
      return
    }

    if (this.state === 'title') {
      this.input.endStep()
      return
    }
    if (this.state === 'paused' || this.state === 'upgrade' || this.state === 'win') {
      // keep VFX gently alive but freeze gameplay
      this.audio.update(dt)
      this.input.endStep()
      return
    }
    if (this.state === 'dead') {
      // death cam: let the explosion + camera play out before the summary fades in
      this.rig.update(dt, this.ship, this.time.elapsed)
      this.combat.update(dt, this.time.elapsed, this.camera, this.ship, false)
      this.audio.update(dt)
      this.input.endStep()
      return
    }

    // PLAYING (incl. warp)
    if (this.warpActive) {
      this.updateWarp(dt)
    } else {
      const controllable = !this.rig.inIntro && this.ship.alive && this.phase !== 'warp'
      if (this.input.wasPressed('Space') && this.rig.inIntro) this.rig.skipIntro()
      this.ship.update(dt, this.input, this.time.elapsed, controllable)
      this.rig.update(dt, this.ship, this.time.elapsed)

      if (controllable) {
        // Drift: time-dilation ability (F), on a cooldown
        if (this.input.wasPressed('KeyF') && !this.driftActive && this.driftCooldown <= 0) {
          this.driftActive = true
          this.driftTimer = 2.6
          this.rig.addTrauma(0.25)
          this.audio.lockConfirm()
        }
        this.combat.tryPrimary(this.ship, this.input.isMouseDown(0), dt)
        const right = this.input.isMouseDown(2)
        this.combat.updateLock(this.ship, right, this.prevRight && !right, dt)
        this.prevRight = right
      }
      this.updateObjective(dt)
      this.checkAsteroids(dt)
      if (!this.ship.alive) this.die()
    }

    const engaged = !this.rig.inIntro && this.ship.alive && !this.warpActive
    this.combat.update(dt, this.time.elapsed, this.camera, this.ship, engaged)

    if (this.comboTimer > 0) {
      this.comboTimer -= dt
      if (this.comboTimer <= 0) this.comboMult = 1
    }
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8)

    this.audio.engine(this.ship.alive ? this.ship.throttleNorm : 0, clamp01(this.ship.boost))
    this.audio.setCombatIntensity(clamp01(this.combat.aliveCount / 6))
    this.audio.update(dt)
    this.input.endStep()
  }

  private updateObjective(dt: number): void {
    if (this.phase === 'combat') {
      if (this.bossFight) {
        if (this.combat.consumeBossDeath()) {
          const b = this.system.def.enemies.boss ? this.combat.boss : this.combat.capital
          this.comboMult = Math.min(COMBO.max, this.comboMult + COMBO.step)
          this.score += Math.round(b.score * this.comboMult)
          this.prog.score = this.score
          this.prog.salvage += b.salvage
          this.prog.kills++
          this.completeObjective()
        }
        return
      }
      if (this.combat.aliveCount === 0) {
        if (this.waveIndex < this.waveTotal) {
          this.waveCooldown -= dt
          if (this.waveCooldown <= 0) {
            this.spawnWave(this.waveIndex)
            this.waveIndex++
            this.waveCooldown = 2.5
          }
        } else if (!this.objectiveDone) {
          this.completeObjective()
        }
      }
    } else if (this.phase === 'reach') {
      const d = this.ship.position.distanceTo(this.system.wormholePos)
      this.system.wormhole.setIntensity(0.5)
      if (d < 240) this.beginWarp()
    }
  }

  // asteroid contact: damage + knockback + spark when the hull strikes a rock
  private checkAsteroids(dt: number): void {
    if (this.astHitCd > 0) this.astHitCd -= dt
    if (!this.ship.alive || this.astHitCd > 0) return
    const n = this.system.queryAsteroids(this.ship.position, this.ship.radius + 36, this.astBuf, 8)
    for (let i = 0; i < n; i++) {
      const c = this.astBuf[i]
      const rr = this.ship.radius + c.radius
      if (this.ship.position.distanceToSquared(c.position) <= rr * rr) {
        this.ship.hit(DEFENSE.contactDamage, c.position)
        // knockback away from the rock
        _fwd.copy(this.ship.position).sub(c.position).normalize()
        this.ship.velocity.addScaledVector(_fwd, 60)
        this.combat.explosions.impact(this.ship.position, _fwd, 0x88ddff)
        this.rig.addTrauma(0.4)
        this.time.triggerHitStop(0.05, 0.08)
        this.astHitCd = 0.6
        break
      }
    }
  }

  private updateWarp(dt: number): void {
    this.warpT += dt
    const wp = this.system.wormholePos
    this.system.wormhole.setIntensity(Math.min(1.2, 0.5 + this.warpT * 1.0))

    if (this.warpT < 1.5) {
      const k = Ease.inCubic(clamp01(this.warpT / 1.4))
      this.camera.position.lerp(wp, Math.min(0.9, dt * 3 + k * 0.02))
      this.camera.lookAt(wp)
      this.rig.forceFov(lerp(this.menus.settings.fov, 115, k))
      this.post.setChroma(this.system.def.grade.chroma * (1 + k * 5))
      this.warpWhite = Ease.inQuad(clamp01((this.warpT - 0.5) / 1.0))
    }
    if (this.warpT >= 1.5 && !this.warpSwapped) {
      this.warpSwapped = true
      this.finishWarpSwap()
    }
    if (this.warpT >= 1.5) {
      this.warpWhite = Math.max(0, this.warpWhite - dt * 1.1)
      if (this.warpT >= 2.7) {
        this.warpActive = false
        this.phase = 'combat'
      }
    }
  }

  private render = (): void => {
    const e = this.time.elapsed
    const now = performance.now()
    const rdt = Math.min(0.1, (now - this.lastRender) / 1000)
    this.lastRender = now
    this.updateDrift(rdt)
    this.system.update(this.time.fixedStep, e, this.camera)

    if (this.state === 'title') {
      this.rig.titleOrbit(new Vector3(0, 0, 0), 260, e)
    }

    this.post.setSunScreen(this.system.sunWorldPos, this.camera, 0.32)
    if (this.system.blackHole) {
      this.post.setLensing(
        this.system.blackHole.worldPosition,
        this.camera,
        this.system.blackHole.lensStrength,
        this.system.blackHole.lensRadius,
      )
    } else {
      this.post.setLensing(null, this.camera, 0, 0)
    }
    if (!this.warpActive) {
      const base = this.system.def.grade.chroma
      this.post.setChroma(base * (1 + clamp01(this.ship.boost) * 1.6 + this.driftAmt * 2.2))
    }
    this.post.setTime(e)
    this.post.render()

    this.white.style.opacity = String(this.warpWhite)

    const showHud = this.state === 'playing' && !this.rig.inIntro && !this.warpActive && !this.photoMode
    if (showHud) this.drawHud(rdt)
    else this.hud.clear()
    this.fps.update()
  }

  // time-dilation: slow the simulation (the loop scales by timeScale) with a cool
  // vignette + chroma swell, on a cooldown. Counted in real time so the drift lasts
  // a fixed wall-clock duration regardless of how slow the sim is running.
  private updateDrift(rdt: number): void {
    if (this.state !== 'playing' || this.photoMode) this.driftActive = false
    if (this.driftActive) {
      this.driftTimer -= rdt
      if (this.driftTimer <= 0) {
        this.driftActive = false
        this.driftCooldown = 9
      }
    } else if (this.driftCooldown > 0) {
      this.driftCooldown = Math.max(0, this.driftCooldown - rdt)
    }
    this.driftAmt += ((this.driftActive ? 1 : 0) - this.driftAmt) * Math.min(1, rdt * 8)
    this.time.timeScale = 1 - this.driftAmt * 0.62
    this.drift.style.opacity = String(this.driftAmt * 0.6)
  }

  get driftReady(): number {
    if (this.driftActive) return 1
    return this.driftCooldown <= 0 ? 1 : 1 - this.driftCooldown / 9
  }

  // ---- photo mode: a free orbit camera over a frozen scene with a clean frame ----
  private enterPhoto(): void {
    this.photoMode = true
    this.photoFocus.copy(this.ship.position)
    this.photoDist = 34
    this.photoCam.yaw = 0
    this.photoCam.pitch = 0.2
    this.photoHint.style.display = 'block'
    this.post.setLensFlareBoost(5)
    this.camera.fov = this.menus.settings.fov
    this.camera.updateProjectionMatrix()
    this.audio.uiSelect()
  }

  private exitPhoto(): void {
    this.photoMode = false
    this.photoHint.style.display = 'none'
    this.post.setLensFlareBoost(1)
    this.rig.snapBehind(this.ship)
    this.audio.uiMove()
  }

  private updatePhoto(dt: number): void {
    const fast = this.input.isDown('ShiftLeft') || this.input.isDown('ShiftRight')
    const speed = (fast ? 200 : 64) * dt
    // mouse orbits the focus (eased)
    const tgtYaw = this.input.pointer.nx * Math.PI
    const tgtPitch = clamp(this.input.pointer.ny * 1.35, -1.45, 1.45)
    this.photoCam.yaw = lerp(this.photoCam.yaw, tgtYaw, damp(4, dt))
    this.photoCam.pitch = lerp(this.photoCam.pitch, tgtPitch, damp(4, dt))
    if (this.input.isDown('KeyQ')) this.photoDist = Math.max(8, this.photoDist - speed)
    if (this.input.isDown('KeyE')) this.photoDist += speed
    // WASD pans the focus in the camera-relative horizontal plane
    const y = this.photoCam.yaw
    const fwd = v0.set(-Math.sin(y), 0, -Math.cos(y))
    const right = v1.set(Math.cos(y), 0, -Math.sin(y))
    if (this.input.isDown('KeyW')) this.photoFocus.addScaledVector(fwd, speed)
    if (this.input.isDown('KeyS')) this.photoFocus.addScaledVector(fwd, -speed)
    if (this.input.isDown('KeyD')) this.photoFocus.addScaledVector(right, speed)
    if (this.input.isDown('KeyA')) this.photoFocus.addScaledVector(right, -speed)
    if (this.input.isDown('Space')) this.photoFocus.y += speed
    if (this.input.isDown('ControlLeft')) this.photoFocus.y -= speed
    // place the camera on the orbit sphere, looking at the focus
    const cp = Math.cos(this.photoCam.pitch)
    const sp = Math.sin(this.photoCam.pitch)
    v2.set(Math.sin(y) * cp, sp, Math.cos(y) * cp).multiplyScalar(this.photoDist)
    this.camera.position.copy(this.photoFocus).add(v2)
    this.camera.lookAt(this.photoFocus)
  }

  private bossSub(): string {
    const b = this.combat.boss
    if (b.phase === 1) return `${b.gensAlive} shield generators · hull SHIELDED`
    if (b.phase === 2) return `${b.turretsAlive} weapon arrays · shield DOWN`
    return 'THE CORE IS OPEN, strike now'
  }

  private drawHud(rdt: number): void {
    const def = this.system.def
    const reach = this.phase === 'reach'
    this.hud.draw(rdt, this.camera, this.ship, this.combat, {
      score: this.score,
      salvage: this.prog.salvage,
      combo: this.comboMult,
      systemName: def.name,
      systemSub: def.subtitle,
      objective: reach ? 'Reach the wormhole' : def.objectiveText,
      objectiveSub: reach
        ? 'the drift opens ahead'
        : this.bossFight
          ? def.enemies.boss
            ? this.bossSub()
            : `${this.combat.capital.turretsAlive} turrets · core ${this.combat.capital.coreExposed ? 'EXPOSED' : 'shielded'}`
          : `${this.combat.aliveCount} hostiles · wave ${Math.min(this.waveIndex, this.waveTotal)}/${this.waveTotal}`,
      damageFlash: this.damageFlash,
      enemyCount: this.combat.aliveCount,
      waypoint: reach ? this.system.wormholePos : null,
      waypointLabel: 'WORMHOLE',
      ability: this.driftReady,
    })
  }

  private onResize = (): void => {
    const w = window.innerWidth
    const h = window.innerHeight
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    this.post.setSize(w, h)
  }
}
