import { clamp, clamp01, lerp } from '../core/MathUtils'

// The whole sound bed, synthesized live: no sample files, just Web Audio nodes.
// One context, three gain buses (master -> destination, sfx + music -> master).
// SFX are throwaway node graphs with baked ADSR envelopes that stop and free
// themselves; the engine drone and music pads are persistent graphs whose params
// we ramp toward targets so nothing ever clicks (docs/01 audio, docs/03 motion:
// everything eases, nothing snaps). Degrades to silent if the browser blocks
// audio (ready=false) and every method is safe to call before the first gesture.

// Minimal shape for the prefixed legacy constructor without reaching for `any`.
interface WebkitWindow {
  webkitAudioContext?: typeof AudioContext
}

// A persistent music graph for one mood. The bed oscillators drone forever; the
// combat layer's gain is driven by setCombatIntensity. stopMusic() tears it down.
interface MusicGraph {
  out: GainNode // mood output -> music bus (ramped on stop)
  bedGain: GainNode
  combatGain: GainNode
  combatTarget: GainNode // post-intensity gain we actually ramp
  nodes: AudioScheduledSourceNode[] // everything we must stop() on teardown
  lfos: OscillatorNode[]
  nextStep: number // absolute ctx time of the next sequenced arp step
  step: number // running 16th-note counter
  root: number // root frequency of the mood
  scale: number[] // semitone offsets used by the arp
}

// Continuous engine drone, created once on first engine() call.
interface EngineGraph {
  rumbleGain: GainNode // overall drone level (rises with throttle)
  rumbleFilter: BiquadFilterNode // lowpass cutoff opens with throttle
  rumbleOsc: OscillatorNode // sub pitch rises a little with throttle
  noiseFilter: BiquadFilterNode // airy hiss band
  noiseGain: GainNode
  boostGain: GainNode // afterburner layer, fades in with boost
  boostFilter: BiquadFilterNode
}

const RAMP = 0.04 // short bus ramp (s) to avoid zipper noise on volume changes
const ENGINE_RAMP = 0.12 // engine param glide (s) so throttle changes are smooth

export class Audio {
  private ctx: AudioContext | null = null
  private masterBus: GainNode | null = null
  private sfxBus: GainNode | null = null
  private musicBus: GainNode | null = null

  // Cached procedural noise buffer (1s of white noise), reused by every SFX.
  private noiseBuffer: AudioBuffer | null = null

  private engineGraph: EngineGraph | null = null
  private music: MusicGraph | null = null

  private masterVol = 0.7
  private sfxVol = 0.8
  private musicVol = 0.5
  private muted = false

  private combatIntensity = 0

  // Targets the engine glides toward each frame; smoothed so rapid input is clean.
  private engineThrottle = 0
  private engineBoost = 0

  constructor() {
    // Try to stand up the graph immediately; browsers create it suspended and we
    // resume() on the first gesture. If audio is blocked outright we degrade to
    // silent rather than throwing into the game loop.
    this.tryInit()
  }

  // ---- lifecycle ------------------------------------------------------------

  private tryInit(): void {
    if (this.ctx) return
    try {
      const Ctor =
        typeof AudioContext !== 'undefined'
          ? AudioContext
          : (window as unknown as WebkitWindow).webkitAudioContext
      if (!Ctor) return
      const ctx = new Ctor()

      const master = ctx.createGain()
      const sfx = ctx.createGain()
      const music = ctx.createGain()

      master.connect(ctx.destination)
      sfx.connect(master)
      music.connect(master)

      master.gain.value = this.muted ? 0 : this.masterVol
      sfx.gain.value = this.sfxVol
      music.gain.value = this.musicVol

      // Pre-bake a second of white noise for every transient/whoosh SFX.
      const len = Math.floor(ctx.sampleRate)
      const buf = ctx.createBuffer(1, len, ctx.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1

      this.ctx = ctx
      this.masterBus = master
      this.sfxBus = sfx
      this.musicBus = music
      this.noiseBuffer = buf
    } catch {
      // Audio unavailable (autoplay policy, locked-down context): stay silent.
      this.ctx = null
    }
  }

  resume(): void {
    this.tryInit()
    const ctx = this.ctx
    if (!ctx) return
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        /* user can retry on the next gesture */
      })
    }
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running'
  }

  // ---- mix ------------------------------------------------------------------

  private rampBus(bus: GainNode | null, value: number): void {
    if (!bus || !this.ctx) return
    const now = this.ctx.currentTime
    bus.gain.cancelScheduledValues(now)
    bus.gain.setValueAtTime(bus.gain.value, now)
    bus.gain.linearRampToValueAtTime(value, now + RAMP)
  }

  setMaster(v: number): void {
    this.masterVol = clamp01(v)
    if (!this.muted) this.rampBus(this.masterBus, this.masterVol)
  }

  setSfx(v: number): void {
    this.sfxVol = clamp01(v)
    this.rampBus(this.sfxBus, this.sfxVol)
  }

  setMusic(v: number): void {
    this.musicVol = clamp01(v)
    this.rampBus(this.musicBus, this.musicVol)
  }

  setMuted(b: boolean): void {
    this.muted = b
    this.rampBus(this.masterBus, b ? 0 : this.masterVol)
  }

  // ---- low-level helpers ----------------------------------------------------

  // Build a panner feeding the sfx bus. Returns null when audio is unavailable so
  // callers can bail cheaply. All one-shots route through one of these.
  private sfxPanner(pan: number): StereoPannerNode | null {
    if (!this.ctx || !this.sfxBus) return null
    const p = this.ctx.createStereoPanner()
    p.pan.value = clamp(pan, -1, 1)
    p.connect(this.sfxBus)
    return p
  }

  private now(): number {
    return this.ctx ? this.ctx.currentTime : 0
  }

  // A fresh buffer source over the shared noise buffer (optionally looping).
  private makeNoise(loop = false): AudioBufferSourceNode | null {
    if (!this.ctx || !this.noiseBuffer) return null
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    src.loop = loop
    return src
  }

  // ---- one-shot SFX ---------------------------------------------------------

  plasma(pan = 0): void {
    const ctx = this.ctx
    const out = this.sfxPanner(pan)
    if (!ctx || !out) return
    const t = this.now()
    const dur = 0.12

    // Bright body: a square through a lowpass with a fast downward pitch sweep.
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.setValueAtTime(900, t)
    osc.frequency.exponentialRampToValueAtTime(300, t + dur)

    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(4200, t)
    lp.frequency.exponentialRampToValueAtTime(900, t + dur)

    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.42, t + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)

    osc.connect(lp)
    lp.connect(g)
    g.connect(out)
    osc.start(t)
    osc.stop(t + dur + 0.02)

    // Snappy noise transient at the muzzle.
    const noise = this.makeNoise()
    if (noise) {
      const nf = ctx.createBiquadFilter()
      nf.type = 'highpass'
      nf.frequency.value = 1800
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.3, t)
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.04)
      noise.connect(nf)
      nf.connect(ng)
      ng.connect(out)
      noise.start(t)
      noise.stop(t + 0.05)
    }

    osc.onended = () => out.disconnect()
  }

  missile(pan = 0): void {
    const ctx = this.ctx
    const out = this.sfxPanner(pan)
    if (!ctx || !out) return
    const t = this.now()
    const dur = 0.5

    // Whoosh: bandpassed noise swelling and opening up.
    const noise = this.makeNoise()
    if (noise) {
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.Q.value = 0.8
      bp.frequency.setValueAtTime(400, t)
      bp.frequency.exponentialRampToValueAtTime(2600, t + dur)
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.0001, t)
      ng.gain.exponentialRampToValueAtTime(0.4, t + 0.12)
      ng.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      noise.connect(bp)
      bp.connect(ng)
      ng.connect(out)
      noise.start(t)
      noise.stop(t + dur + 0.02)
    }

    // Low thrust rumble underneath.
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(70, t)
    osc.frequency.exponentialRampToValueAtTime(140, t + dur)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 600
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.1)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(lp)
    lp.connect(g)
    g.connect(out)
    osc.start(t)
    osc.stop(t + dur + 0.02)

    osc.onended = () => out.disconnect()
  }

  explosion(size = 0.7, pan = 0): void {
    const ctx = this.ctx
    const out = this.sfxPanner(pan)
    if (!ctx || !out) return
    const s = clamp(size, 0.3, 1.5)
    const t = this.now()
    // Bigger = lower, longer, louder. Map size onto pitch/length/level.
    const dur = lerp(0.45, 1.6, clamp01((s - 0.3) / 1.2))
    const boomFreq = lerp(140, 48, clamp01((s - 0.3) / 1.2))
    const level = lerp(0.5, 1.0, clamp01((s - 0.3) / 1.2))

    // Layer 1: deep body boom (sine/triangle) with a downward pitch drop.
    const boom = ctx.createOscillator()
    boom.type = 'triangle'
    boom.frequency.setValueAtTime(boomFreq, t)
    boom.frequency.exponentialRampToValueAtTime(boomFreq * 0.45, t + dur)
    const bg = ctx.createGain()
    bg.gain.setValueAtTime(0.0001, t)
    bg.gain.exponentialRampToValueAtTime(level, t + 0.012)
    bg.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    boom.connect(bg)
    bg.connect(out)
    boom.start(t)
    boom.stop(t + dur + 0.05)

    // Layer 2: lowpassed white-noise blast, exponential decay = the fireball.
    const noise = this.makeNoise()
    if (noise) {
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(2200, t)
      lp.frequency.exponentialRampToValueAtTime(220, t + dur)
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(level * 0.9, t)
      ng.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      noise.connect(lp)
      lp.connect(ng)
      ng.connect(out)
      noise.start(t)
      noise.stop(t + dur + 0.05)
    }

    // Layer 3: short bright crack transient on top so it punches.
    const crack = this.makeNoise()
    if (crack) {
      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 2600
      const cg = ctx.createGain()
      cg.gain.setValueAtTime(level * 0.55, t)
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.08)
      crack.connect(hp)
      hp.connect(cg)
      cg.connect(out)
      crack.start(t)
      crack.stop(t + 0.1)
    }

    boom.onended = () => out.disconnect()
  }

  shieldHit(pan = 0): void {
    const ctx = this.ctx
    const out = this.sfxPanner(pan)
    if (!ctx || !out) return
    const t = this.now()
    const dur = 0.28

    // Metallic zap: two detuned high oscillators, fast decay.
    const freqs = [1320, 1980]
    for (const f of freqs) {
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(f, t)
      osc.frequency.exponentialRampToValueAtTime(f * 0.7, t + dur)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.004)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      osc.connect(g)
      g.connect(out)
      osc.start(t)
      osc.stop(t + dur + 0.02)
    }

    // Bandpass-swept noise ring for the electric shimmer.
    const noise = this.makeNoise()
    if (noise) {
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.Q.value = 6
      bp.frequency.setValueAtTime(2400, t)
      bp.frequency.exponentialRampToValueAtTime(5200, t + dur)
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.18, t)
      ng.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      noise.connect(bp)
      bp.connect(ng)
      ng.connect(out)
      noise.start(t)
      noise.stop(t + dur + 0.02)
      noise.onended = () => out.disconnect()
    } else {
      out.disconnect()
    }
  }

  hullHit(pan = 0): void {
    const ctx = this.ctx
    const out = this.sfxPanner(pan)
    if (!ctx || !out) return
    const t = this.now()
    const dur = 0.22

    // Dull thud: low sine drop.
    const thud = ctx.createOscillator()
    thud.type = 'sine'
    thud.frequency.setValueAtTime(180, t)
    thud.frequency.exponentialRampToValueAtTime(60, t + dur)
    const tg = ctx.createGain()
    tg.gain.setValueAtTime(0.0001, t)
    tg.gain.exponentialRampToValueAtTime(0.6, t + 0.008)
    tg.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    thud.connect(tg)
    tg.connect(out)
    thud.start(t)
    thud.stop(t + dur + 0.03)

    // Short darker noise crunch (lowpassed) for the impact grit.
    const noise = this.makeNoise()
    if (noise) {
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 900
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.4, t)
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
      noise.connect(lp)
      lp.connect(ng)
      ng.connect(out)
      noise.start(t)
      noise.stop(t + 0.12)
    }

    thud.onended = () => out.disconnect()
  }

  lock(pan = 0): void {
    const ctx = this.ctx
    const out = this.sfxPanner(pan)
    if (!ctx || !out) return
    const t = this.now()
    const dur = 0.05
    // Short high tick.
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.value = 1760
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g)
    g.connect(out)
    osc.start(t)
    osc.stop(t + dur + 0.01)
    osc.onended = () => out.disconnect()
  }

  lockConfirm(): void {
    const ctx = this.ctx
    const out = this.sfxPanner(0)
    if (!ctx || !out) return
    const t = this.now()
    // Rising two-note confirm chime (a perfect fifth up).
    const notes: Array<[number, number]> = [
      [1320, 0],
      [1980, 0.08],
    ]
    for (const [f, dt] of notes) {
      const ts = t + dt
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.value = f
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, ts)
      g.gain.exponentialRampToValueAtTime(0.22, ts + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, ts + 0.16)
      osc.connect(g)
      g.connect(out)
      osc.start(ts)
      osc.stop(ts + 0.18)
    }
    // Disconnect once the later note finishes.
    window.setTimeout(() => out.disconnect(), Math.ceil((0.08 + 0.18) * 1000) + 60)
  }

  uiMove(): void {
    const ctx = this.ctx
    const out = this.sfxPanner(0)
    if (!ctx || !out) return
    const t = this.now()
    const dur = 0.04
    // Soft tick.
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = 660
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.003)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g)
    g.connect(out)
    osc.start(t)
    osc.stop(t + dur + 0.01)
    osc.onended = () => out.disconnect()
  }

  uiSelect(): void {
    const ctx = this.ctx
    const out = this.sfxPanner(0)
    if (!ctx || !out) return
    const t = this.now()
    const dur = 0.1
    // Brighter confirm: a quick upward blip.
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(540, t)
    osc.frequency.exponentialRampToValueAtTime(1080, t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g)
    g.connect(out)
    osc.start(t)
    osc.stop(t + dur + 0.01)
    osc.onended = () => out.disconnect()
  }

  warp(): void {
    const ctx = this.ctx
    const out = this.sfxPanner(0)
    if (!ctx || !out) return
    const t = this.now()
    const dur = 1.2

    // Rising whoosh: bandpassed noise opening up wide.
    const noise = this.makeNoise()
    if (noise) {
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.Q.value = 1.2
      bp.frequency.setValueAtTime(180, t)
      bp.frequency.exponentialRampToValueAtTime(7000, t + dur)
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.0001, t)
      ng.gain.exponentialRampToValueAtTime(0.5, t + dur * 0.85)
      ng.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15)
      noise.connect(bp)
      bp.connect(ng)
      ng.connect(out)
      noise.start(t)
      noise.stop(t + dur + 0.2)
    }

    // Pitch riser building to the lightspeed jump.
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(90, t)
    osc.frequency.exponentialRampToValueAtTime(1400, t + dur)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(500, t)
    lp.frequency.exponentialRampToValueAtTime(6000, t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.35, t + dur * 0.9)
    // Sharp drop at the "jump" moment.
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12)
    osc.connect(lp)
    lp.connect(g)
    g.connect(out)
    osc.start(t)
    osc.stop(t + dur + 0.18)

    osc.onended = () => out.disconnect()
  }

  // ---- continuous engine drone ---------------------------------------------

  private ensureEngine(): void {
    if (this.engineGraph || !this.ctx || !this.sfxBus) return
    const ctx = this.ctx
    const t = ctx.currentTime

    // Sub-oscillator rumble.
    const rumbleOsc = ctx.createOscillator()
    rumbleOsc.type = 'sawtooth'
    rumbleOsc.frequency.value = 40

    const rumbleFilter = ctx.createBiquadFilter()
    rumbleFilter.type = 'lowpass'
    rumbleFilter.frequency.value = 200
    rumbleFilter.Q.value = 0.7

    const rumbleGain = ctx.createGain()
    rumbleGain.gain.value = 0.0001 // idle: near-silent until throttle rises

    rumbleOsc.connect(rumbleFilter)
    rumbleFilter.connect(rumbleGain)
    rumbleGain.connect(this.sfxBus)

    // Airy noise layer for thrust hiss.
    const noise = this.makeNoise(true)
    const noiseFilter = ctx.createBiquadFilter()
    noiseFilter.type = 'bandpass'
    noiseFilter.frequency.value = 600
    noiseFilter.Q.value = 0.6
    const noiseGain = ctx.createGain()
    noiseGain.gain.value = 0.0001

    if (noise) {
      noise.connect(noiseFilter)
      noiseFilter.connect(noiseGain)
      noiseGain.connect(this.sfxBus)
      noise.start(t)
    }

    // Afterburner layer (brighter sawtooth), fades in with boost.
    const boostOsc = ctx.createOscillator()
    boostOsc.type = 'sawtooth'
    boostOsc.frequency.value = 160
    const boostFilter = ctx.createBiquadFilter()
    boostFilter.type = 'bandpass'
    boostFilter.frequency.value = 1200
    boostFilter.Q.value = 0.8
    const boostGain = ctx.createGain()
    boostGain.gain.value = 0.0001
    boostOsc.connect(boostFilter)
    boostFilter.connect(boostGain)
    boostGain.connect(this.sfxBus)

    rumbleOsc.start(t)
    boostOsc.start(t)

    this.engineGraph = {
      rumbleGain,
      rumbleFilter,
      rumbleOsc,
      noiseFilter,
      noiseGain,
      boostGain,
      boostFilter,
    }
  }

  engine(throttle: number, boost: number): void {
    // Just record targets; ensureEngine builds the persistent graph once, and the
    // actual param glide happens in update() so it's frame-rate smooth.
    this.engineThrottle = clamp01(throttle)
    this.engineBoost = clamp01(boost)
    if (!this.ctx) return
    this.ensureEngine()
  }

  private updateEngine(dt: number): void {
    const g = this.engineGraph
    const ctx = this.ctx
    if (!g || !ctx) return
    const thr = this.engineThrottle
    const bst = this.engineBoost
    // Short linear ramps from current value toward target each frame; using a
    // ramp slightly longer than the frame keeps it click-free without a feedback
    // loop on the AudioParam.
    const ramp = Math.max(ENGINE_RAMP, dt)
    const now = ctx.currentTime
    const to = now + ramp

    const set = (p: AudioParam, value: number): void => {
      p.cancelScheduledValues(now)
      p.setValueAtTime(p.value, now)
      p.linearRampToValueAtTime(value, to)
    }

    // Volume + cutoff + pitch all open up with throttle.
    set(g.rumbleGain.gain, lerp(0.02, 0.32, thr))
    set(g.rumbleFilter.frequency, lerp(120, 900, thr))
    set(g.rumbleOsc.frequency, lerp(34, 70, thr))

    set(g.noiseGain.gain, lerp(0.01, 0.14, thr))
    set(g.noiseFilter.frequency, lerp(400, 1800, thr))

    // Afterburner fades in with boost (gated a little by throttle).
    set(g.boostGain.gain, lerp(0.0, 0.22, bst) * lerp(0.4, 1, thr))
    set(g.boostFilter.frequency, lerp(900, 2400, bst))
  }

  // ---- music ----------------------------------------------------------------

  // Per-mood roots and scale shapes. Minor/melancholy throughout, getting darker
  // and bigger from calm -> tense -> climax.
  private moodConfig(mood: 'calm' | 'tense' | 'climax'): {
    root: number
    scale: number[]
    bedDetune: number
    bedLevel: number
    combatType: OscillatorType
  } {
    switch (mood) {
      case 'tense':
        // A minor, lower, with a flat-second tension note.
        return {
          root: 110,
          scale: [0, 1, 3, 7, 8, 12],
          bedDetune: 8,
          bedLevel: 0.16,
          combatType: 'sawtooth',
        }
      case 'climax':
        // D minor, wide and big.
        return {
          root: 146.83,
          scale: [0, 3, 5, 7, 10, 12, 15],
          bedDetune: 11,
          bedLevel: 0.2,
          combatType: 'square',
        }
      case 'calm':
      default:
        // A natural minor, airy and slow.
        return {
          root: 130.81,
          scale: [0, 3, 5, 7, 10, 12],
          bedDetune: 5,
          bedLevel: 0.14,
          combatType: 'triangle',
        }
    }
  }

  startMusic(mood: 'calm' | 'tense' | 'climax'): void {
    if (!this.ctx || !this.musicBus) return
    this.stopMusic()
    const ctx = this.ctx
    const t = ctx.currentTime
    const cfg = this.moodConfig(mood)

    const out = ctx.createGain()
    out.gain.setValueAtTime(0.0001, t)
    out.gain.linearRampToValueAtTime(1, t + 2.0) // slow fade-in
    out.connect(this.musicBus)

    // ---- evolving pad bed: a few detuned oscillators through a lowpass with a
    // slow LFO breathing the cutoff and volume. ----
    const bedGain = ctx.createGain()
    bedGain.gain.value = cfg.bedLevel
    const bedFilter = ctx.createBiquadFilter()
    bedFilter.type = 'lowpass'
    bedFilter.frequency.value = 600
    bedFilter.Q.value = 1.0
    bedFilter.connect(bedGain)
    bedGain.connect(out)

    const nodes: AudioScheduledSourceNode[] = []
    const lfos: OscillatorNode[] = []

    // Stacked root + fifth + octave, each lightly detuned for chorus shimmer.
    const padIntervals = [0, 7, 12]
    for (const iv of padIntervals) {
      const f = cfg.root * Math.pow(2, iv / 12)
      for (const det of [-cfg.bedDetune, cfg.bedDetune]) {
        const osc = ctx.createOscillator()
        osc.type = 'sawtooth'
        osc.frequency.value = f
        osc.detune.value = det
        osc.connect(bedFilter)
        osc.start(t)
        nodes.push(osc)
      }
    }

    // Slow filter LFO (breathing the cutoff).
    const filterLfo = ctx.createOscillator()
    filterLfo.type = 'sine'
    filterLfo.frequency.value = 0.06
    const filterLfoGain = ctx.createGain()
    filterLfoGain.gain.value = 360
    filterLfo.connect(filterLfoGain)
    filterLfoGain.connect(bedFilter.frequency)
    filterLfo.start(t)
    lfos.push(filterLfo)
    nodes.push(filterLfo)

    // Slow amplitude LFO for swell.
    const ampLfo = ctx.createOscillator()
    ampLfo.type = 'sine'
    ampLfo.frequency.value = 0.09
    const ampLfoGain = ctx.createGain()
    ampLfoGain.gain.value = cfg.bedLevel * 0.4
    ampLfo.connect(ampLfoGain)
    ampLfoGain.connect(bedGain.gain)
    ampLfo.start(t)
    lfos.push(ampLfo)
    nodes.push(ampLfo)

    // ---- combat layer: a pulsing bass/arp whose level follows combat intensity.
    // combatGain holds the synth's own mix; combatTarget is the intensity knob.
    const combatGain = ctx.createGain()
    combatGain.gain.value = 0.5
    const combatTarget = ctx.createGain()
    combatTarget.gain.value = clamp01(this.combatIntensity)
    combatGain.connect(combatTarget)
    combatTarget.connect(out)

    this.music = {
      out,
      bedGain,
      combatGain,
      combatTarget,
      nodes,
      lfos,
      nextStep: t + 0.1,
      step: 0,
      root: cfg.root,
      scale: cfg.scale,
    }
    // Stash the combat oscillator type via closure-free field on the graph by
    // re-deriving from mood in the sequencer; store it on the node list isn't
    // possible, so keep it simple: the arp uses a fixed type chosen here.
    this.combatType = cfg.combatType
  }

  private combatType: OscillatorType = 'sawtooth'

  // Schedule one pulsing arp note into the combat layer at absolute time `when`.
  private scheduleArpStep(when: number): void {
    const ctx = this.ctx
    const m = this.music
    if (!ctx || !m) return

    const degree = m.scale[m.step % m.scale.length]
    // Alternate octaves so it feels like a driving arp rather than a scale run.
    const octave = m.step % 8 < 4 ? 0 : 12
    const freq = (m.root / 2) * Math.pow(2, (degree + octave) / 12) // bass register
    const dur = 0.22

    const osc = ctx.createOscillator()
    osc.type = this.combatType
    osc.frequency.value = freq

    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(2200, when)
    lp.frequency.exponentialRampToValueAtTime(400, when + dur)

    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, when)
    g.gain.exponentialRampToValueAtTime(0.5, when + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur)

    osc.connect(lp)
    lp.connect(g)
    g.connect(m.combatGain)
    osc.start(when)
    osc.stop(when + dur + 0.02)

    m.step++
  }

  setCombatIntensity(v: number): void {
    this.combatIntensity = clamp01(v)
    const ctx = this.ctx
    const m = this.music
    if (!ctx || !m) return
    const now = ctx.currentTime
    m.combatTarget.gain.cancelScheduledValues(now)
    m.combatTarget.gain.setValueAtTime(m.combatTarget.gain.value, now)
    m.combatTarget.gain.linearRampToValueAtTime(this.combatIntensity, now + 0.6)
  }

  stopMusic(): void {
    const ctx = this.ctx
    const m = this.music
    if (!ctx || !m) {
      this.music = null
      return
    }
    const now = ctx.currentTime
    const fade = 1.2
    m.out.gain.cancelScheduledValues(now)
    m.out.gain.setValueAtTime(m.out.gain.value, now)
    m.out.gain.linearRampToValueAtTime(0.0001, now + fade)

    // Stop and free every source after the fade completes.
    const toStop = m.nodes.slice()
    const lfos = m.lfos.slice()
    const out = m.out
    const stopAt = now + fade + 0.05
    for (const n of toStop) {
      // Some "nodes" we stashed are GainNodes (no stop); guard via instanceof.
      if (n instanceof OscillatorNode || n instanceof AudioBufferSourceNode) {
        try {
          n.stop(stopAt)
        } catch {
          /* already stopped */
        }
      }
    }
    for (const l of lfos) {
      try {
        l.stop(stopAt)
      } catch {
        /* already stopped */
      }
    }
    window.setTimeout(
      () => {
        try {
          out.disconnect()
        } catch {
          /* already gone */
        }
      },
      Math.ceil((fade + 0.2) * 1000),
    )
    this.music = null
  }

  // ---- per-frame tick -------------------------------------------------------

  update(dt: number): void {
    if (!this.ctx) return
    this.updateEngine(dt)

    // Advance the combat arp sequencer, scheduling a little ahead so it stays
    // click-free even at low frame rates. Cheap: a couple of notes per call.
    const m = this.music
    if (m) {
      const ctx = this.ctx
      const stepDur = 0.16 // 16th-note pulse
      const lookahead = ctx.currentTime + 0.2
      let guard = 0
      while (m.nextStep < lookahead && guard < 16) {
        this.scheduleArpStep(m.nextStep)
        m.nextStep += stepDur
        guard++
      }
      // If we ever fell badly behind (tab backgrounded), resync.
      if (m.nextStep < ctx.currentTime) m.nextStep = ctx.currentTime + stepDur
    }
  }
}
