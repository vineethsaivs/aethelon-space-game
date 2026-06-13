import { DEFAULT_PRESET, type PresetName } from '../config/visuals'

// All front-end screens (docs/06 P10): a cinematic title over the live flythrough,
// pause, settings, the between-systems upgrade screen, and the run summary. Built
// as styled DOM overlays with eased fades (no hard cuts) sharing one holographic
// visual language. The game drives them through callbacks and reads `settings`.

export type UpgradeKey = 'engine' | 'weapons' | 'shields' | 'hull'

export interface Settings {
  preset: PresetName
  master: number
  sfx: number
  music: number
  fov: number
  shake: number
  reduceFlashing: boolean
  colorblind: boolean
}

export interface RunStats {
  win: boolean
  systemsCleared: number
  kills: number
  salvage: number
  score: number
  timeSec: number
  best: number
  newBest: boolean
}

export interface MenusCallbacks {
  onStart: () => void
  onResume: () => void
  onRestart: () => void
  onQuit: () => void
  onUpgrade: (key: UpgradeKey) => boolean // returns true if afforded
  onContinue: () => void
  onSettingsChange: (s: Settings) => void
}

const CSS = `
#aeth-ui { position:fixed; inset:0; z-index:30; font-family: ui-monospace,SFMono-Regular,Menlo,monospace; color:#cfe6ff; pointer-events:none; }
.aeth-screen { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center;
  opacity:0; visibility:hidden; transition:opacity .6s ease, visibility .6s; pointer-events:none; }
.aeth-screen.show { opacity:1; visibility:visible; pointer-events:auto; }
.aeth-screen.dim { background:radial-gradient(ellipse at center, rgba(4,6,14,.35), rgba(2,3,8,.82)); backdrop-filter:blur(3px); }
.aeth-logo { font-size:clamp(48px,11vw,150px); font-weight:800; letter-spacing:.16em; margin:0;
  color:#eaf4ff; text-shadow:0 0 30px rgba(90,180,255,.55), 0 0 80px rgba(90,150,255,.3); }
.aeth-sub { font-size:clamp(12px,1.6vw,18px); letter-spacing:.5em; text-transform:uppercase; color:#7fb4e6; margin:.6em 0 2.4em; opacity:.85; }
.aeth-prompt { font-size:13px; letter-spacing:.3em; text-transform:uppercase; color:#9fe9ff; animation:aethPulse 2s ease-in-out infinite; }
@keyframes aethPulse { 0%,100%{opacity:.4} 50%{opacity:1} }
.aeth-title-h { font-size:clamp(26px,4vw,44px); font-weight:700; letter-spacing:.14em; margin:0 0 .4em; color:#eaf4ff; text-shadow:0 0 24px rgba(90,180,255,.4); }
.aeth-panel { pointer-events:auto; background:rgba(8,14,24,.55); border:1px solid rgba(110,200,255,.22); border-radius:10px;
  padding:26px 34px; min-width:340px; box-shadow:0 0 40px rgba(20,60,110,.4), inset 0 0 30px rgba(40,100,180,.08); }
.aeth-btn { display:block; width:100%; margin:8px 0; padding:12px 18px; cursor:pointer; text-align:left;
  background:rgba(20,40,66,.5); border:1px solid rgba(110,200,255,.28); color:#dff0ff; border-radius:6px;
  font:600 14px/1 ui-monospace,monospace; letter-spacing:.08em; transition:all .18s ease; }
.aeth-btn:hover { background:rgba(40,90,150,.6); border-color:#6fe9ff; box-shadow:0 0 18px rgba(80,180,255,.4); transform:translateX(3px); }
.aeth-btn.primary { background:rgba(40,90,150,.55); border-color:#6fe9ff; text-align:center; letter-spacing:.18em; }
.aeth-btn.buy { display:flex; justify-content:space-between; }
.aeth-btn:disabled { opacity:.4; cursor:not-allowed; transform:none; box-shadow:none; }
.aeth-row { display:flex; align-items:center; justify-content:space-between; margin:10px 0; gap:14px; font-size:12px; letter-spacing:.06em; }
.aeth-row label { color:#9fc4e6; text-transform:uppercase; }
.aeth-row input[type=range]{ width:150px; accent-color:#6fe9ff; }
.aeth-seg { display:flex; gap:6px; }
.aeth-seg button { padding:6px 12px; cursor:pointer; background:rgba(20,40,66,.5); border:1px solid rgba(110,200,255,.25);
  color:#cfe6ff; border-radius:5px; font:600 11px ui-monospace,monospace; letter-spacing:.05em; }
.aeth-seg button.on { background:#2a6cb0; border-color:#6fe9ff; color:#fff; box-shadow:0 0 14px rgba(80,180,255,.5); }
.aeth-stat { display:flex; justify-content:space-between; font-size:14px; margin:7px 0; letter-spacing:.06em; }
.aeth-stat b { color:#ffcf6a; }
.aeth-salvage { color:#9fe9ff; letter-spacing:.1em; margin-bottom:14px; font-size:13px; }
.aeth-win { color:#7affc0; } .aeth-lose { color:#ff5a6a; }
`

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (text !== undefined) el.textContent = text
  return el
}

export class Menus {
  readonly settings: Settings = {
    preset: DEFAULT_PRESET,
    master: 0.7,
    sfx: 0.8,
    music: 0.5,
    fov: 62,
    shake: 1,
    reduceFlashing: false,
    colorblind: false,
  }
  private readonly root: HTMLDivElement
  private readonly screens: Record<string, HTMLDivElement> = {}
  private current = ''

  constructor(private readonly cb: MenusCallbacks, initialPreset: PresetName = DEFAULT_PRESET) {
    this.settings.preset = initialPreset
    this.loadSettings() // saved settings override the GPU-detected defaults
    const style = h('style')
    style.textContent = CSS
    document.head.appendChild(style)
    this.root = h('div')
    this.root.id = 'aeth-ui'
    document.body.appendChild(this.root)
    this.buildTitle()
    this.buildPause()
    this.buildUpgrade()
    this.buildSummary()
  }

  // ---- settings persistence (backlog: localStorage) ----
  private applyAndSave(): void {
    this.persist()
    this.cb.onSettingsChange(this.settings)
  }

  private persist(): void {
    try {
      localStorage.setItem('aethelon.settings', JSON.stringify(this.settings))
    } catch {
      /* storage may be blocked; settings still apply this session */
    }
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem('aethelon.settings')
      if (!raw) return
      const saved = JSON.parse(raw) as Partial<Settings>
      const target = this.settings as unknown as Record<string, unknown>
      for (const k of Object.keys(this.settings) as (keyof Settings)[]) {
        if (saved[k] !== undefined) target[k] = saved[k]
      }
    } catch {
      /* corrupt/blocked storage; keep defaults */
    }
  }

  // ---- screen plumbing ----
  private add(name: string, dim: boolean): HTMLDivElement {
    const s = h('div', 'aeth-screen' + (dim ? ' dim' : ''))
    this.root.appendChild(s)
    this.screens[name] = s
    return s
  }

  show(name: string): void {
    for (const k in this.screens) this.screens[k].classList.toggle('show', k === name)
    this.current = name
  }

  hideAll(): void {
    for (const k in this.screens) this.screens[k].classList.remove('show')
    this.current = ''
  }

  get active(): string {
    return this.current
  }

  // ---- title ----
  private buildTitle(): void {
    const s = this.add('title', false)
    const wrap = h('div')
    wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;text-align:center'
    wrap.appendChild(h('h1', 'aeth-logo', 'AETHELON'))
    wrap.appendChild(h('div', 'aeth-sub', 'Drift of the Dying Stars'))
    const start = h('button', 'aeth-btn primary', 'BEGIN THE DRIFT')
    start.style.cssText += ';pointer-events:auto;min-width:280px'
    start.onclick = () => this.cb.onStart()
    wrap.appendChild(start)
    const settingsBtn = h('button', 'aeth-btn', 'SETTINGS')
    settingsBtn.style.pointerEvents = 'auto'
    settingsBtn.onclick = () => this.show('settings')
    wrap.appendChild(settingsBtn)
    wrap.appendChild(h('div', 'aeth-prompt', 'Mouse to fly  ·  LMB fire  ·  RMB missiles  ·  Shift boost'))
    s.appendChild(wrap)

    // settings screen shares the layout
    this.buildSettings()
  }

  // ---- settings ----
  private buildSettings(): void {
    const s = this.add('settings', true)
    const panel = h('div', 'aeth-panel')
    panel.appendChild(h('h2', 'aeth-title-h', 'SETTINGS'))

    // quality presets
    const presetRow = h('div', 'aeth-row')
    presetRow.appendChild(h('label', undefined, 'Quality'))
    const seg = h('div', 'aeth-seg')
    const presets: PresetName[] = ['cinematic', 'high', 'performance']
    for (const p of presets) {
      const b = h('button', this.settings.preset === p ? 'on' : '', p[0].toUpperCase() + p.slice(1))
      b.onclick = () => {
        this.settings.preset = p
        for (const c of Array.from(seg.children)) c.classList.remove('on')
        b.classList.add('on')
        this.applyAndSave()
      }
      seg.appendChild(b)
    }
    presetRow.appendChild(seg)
    panel.appendChild(presetRow)

    const slider = (label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void): void => {
      const row = h('div', 'aeth-row')
      row.appendChild(h('label', undefined, label))
      const input = h('input')
      input.type = 'range'
      input.min = String(min)
      input.max = String(max)
      input.step = String(step)
      input.value = String(get())
      input.oninput = () => {
        set(parseFloat(input.value))
        this.applyAndSave()
      }
      row.appendChild(input)
      panel.appendChild(row)
    }
    slider('Master', 0, 1, 0.01, () => this.settings.master, (v) => (this.settings.master = v))
    slider('SFX', 0, 1, 0.01, () => this.settings.sfx, (v) => (this.settings.sfx = v))
    slider('Music', 0, 1, 0.01, () => this.settings.music, (v) => (this.settings.music = v))
    slider('FOV', 55, 95, 1, () => this.settings.fov, (v) => (this.settings.fov = v))
    slider('Shake', 0, 1.5, 0.05, () => this.settings.shake, (v) => (this.settings.shake = v))

    const toggle = (label: string, get: () => boolean, set: (v: boolean) => void): void => {
      const row = h('div', 'aeth-row')
      row.appendChild(h('label', undefined, label))
      const b = h('button', undefined, get() ? 'ON' : 'OFF')
      b.style.cssText =
        'padding:5px 14px;cursor:pointer;border-radius:5px;border:1px solid rgba(110,200,255,.3);background:rgba(20,40,66,.5);color:#cfe6ff;font:600 11px ui-monospace'
      b.onclick = () => {
        set(!get())
        b.textContent = get() ? 'ON' : 'OFF'
        this.applyAndSave()
      }
      row.appendChild(b)
      panel.appendChild(row)
    }
    toggle('Reduce Flashing', () => this.settings.reduceFlashing, (v) => (this.settings.reduceFlashing = v))
    toggle('Colorblind HUD', () => this.settings.colorblind, (v) => (this.settings.colorblind = v))

    const back = h('button', 'aeth-btn primary', 'BACK')
    back.onclick = () => this.show(this.beforeSettings)
    panel.appendChild(back)
    s.appendChild(panel)
  }

  private beforeSettings = 'title'
  openSettings(from: string): void {
    this.beforeSettings = from
    this.show('settings')
  }

  // ---- pause ----
  private buildPause(): void {
    const s = this.add('pause', true)
    const panel = h('div', 'aeth-panel')
    panel.appendChild(h('h2', 'aeth-title-h', 'PAUSED'))
    const resume = h('button', 'aeth-btn primary', 'RESUME')
    resume.onclick = () => this.cb.onResume()
    const settings = h('button', 'aeth-btn', 'SETTINGS')
    settings.onclick = () => this.openSettings('pause')
    const restart = h('button', 'aeth-btn', 'RESTART RUN')
    restart.onclick = () => this.cb.onRestart()
    const quit = h('button', 'aeth-btn', 'QUIT TO TITLE')
    quit.onclick = () => this.cb.onQuit()
    panel.append(resume, settings, restart, quit)
    s.appendChild(panel)
  }

  // ---- upgrade ----
  private upgradeSalvageEl?: HTMLElement
  private upgradeButtons: { key: UpgradeKey; el: HTMLButtonElement; cost: () => number }[] = []
  private buildUpgrade(): void {
    const s = this.add('upgrade', true)
    const panel = h('div', 'aeth-panel')
    panel.appendChild(h('h2', 'aeth-title-h', 'REFIT'))
    const salv = h('div', 'aeth-salvage', 'SALVAGE 0')
    this.upgradeSalvageEl = salv
    panel.appendChild(salv)
    const defs: { key: UpgradeKey; label: string }[] = [
      { key: 'engine', label: 'ENGINE  +speed & boost' },
      { key: 'weapons', label: 'WEAPONS  +fire & heat cap' },
      { key: 'shields', label: 'SHIELDS  +capacity & regen' },
      { key: 'hull', label: 'HULL  +armor' },
    ]
    for (const d of defs) {
      const b = h('button', 'aeth-btn buy')
      b.innerHTML = `<span>${d.label}</span>`
      const cost = h('span')
      cost.style.color = '#ffcf6a'
      b.appendChild(cost)
      b.onclick = () => this.cb.onUpgrade(d.key)
      panel.appendChild(b)
      this.upgradeButtons.push({ key: d.key, el: b, cost: () => 0 })
      ;(b as HTMLButtonElement).dataset.cost = '0'
      ;(b as unknown as { _cost: HTMLElement })._cost = cost
    }
    const cont = h('button', 'aeth-btn primary', 'ENTER THE WORMHOLE')
    cont.onclick = () => this.cb.onContinue()
    panel.appendChild(cont)
    s.appendChild(panel)
  }

  updateUpgrade(salvage: number, costs: Record<UpgradeKey, number>, maxed: Record<UpgradeKey, boolean>): void {
    if (this.upgradeSalvageEl) this.upgradeSalvageEl.textContent = `SALVAGE ${salvage}`
    for (const ub of this.upgradeButtons) {
      const cost = costs[ub.key]
      const costEl = (ub.el as unknown as { _cost: HTMLElement })._cost
      if (maxed[ub.key]) {
        costEl.textContent = 'MAX'
        ub.el.disabled = true
      } else {
        costEl.textContent = `${cost}`
        ub.el.disabled = salvage < cost
      }
    }
  }

  // ---- summary ----
  private summaryPanel?: HTMLDivElement
  private buildSummary(): void {
    const s = this.add('summary', true)
    const panel = h('div', 'aeth-panel')
    this.summaryPanel = panel
    s.appendChild(panel)
  }

  showSummary(stats: RunStats): void {
    const panel = this.summaryPanel!
    panel.innerHTML = ''
    const title = h('h2', 'aeth-title-h ' + (stats.win ? 'aeth-win' : 'aeth-lose'), stats.win ? 'THE LAST LIGHT REACHED' : 'DRIVE CORE LOST')
    panel.appendChild(title)
    const rows: [string, string][] = [
      ['Systems cleared', String(stats.systemsCleared)],
      ['Enemies destroyed', String(stats.kills)],
      ['Salvage earned', String(stats.salvage)],
      ['Run time', `${Math.floor(stats.timeSec / 60)}:${String(Math.floor(stats.timeSec % 60)).padStart(2, '0')}`],
    ]
    for (const [k, v] of rows) {
      const r = h('div', 'aeth-stat')
      r.appendChild(h('span', undefined, k))
      r.appendChild(h('b', undefined, v))
      panel.appendChild(r)
    }
    const score = h('div', 'aeth-stat')
    score.style.cssText = 'font-size:20px;margin-top:14px;border-top:1px solid rgba(110,200,255,.2);padding-top:12px'
    score.appendChild(h('span', undefined, 'SCORE'))
    const sc = h('b', undefined, String(stats.score))
    sc.style.color = '#ffcf6a'
    score.appendChild(sc)
    panel.appendChild(score)
    if (stats.newBest) {
      const nb = h('div', undefined, '★ NEW BEST ★')
      nb.style.cssText = 'color:#7affc0;text-align:center;letter-spacing:.2em;margin:8px 0;font-size:12px'
      panel.appendChild(nb)
    } else {
      panel.appendChild(h('div', 'aeth-salvage', `BEST ${stats.best}`))
    }
    const again = h('button', 'aeth-btn primary', 'FLY AGAIN')
    again.onclick = () => this.cb.onRestart()
    const quit = h('button', 'aeth-btn', 'TITLE')
    quit.onclick = () => this.cb.onQuit()
    panel.append(again, quit)
    this.show('summary')
  }
}
