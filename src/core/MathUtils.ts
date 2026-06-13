import { Vector3 } from 'three'

// Small math helpers shared across gameplay and render. Keep allocation-free in
// the hot path: reuse the exported scratch vectors rather than constructing.

export const TAU = Math.PI * 2

export const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

export const invLerp = (a: number, b: number, v: number): number =>
  a === b ? 0 : clamp01((v - a) / (b - a))

export const remap = (v: number, a: number, b: number, c: number, d: number): number =>
  c + (d - c) * invLerp(a, b, v)

export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a || 1))
  return t * t * (3 - 2 * t)
}

// Frame-rate independent exponential approach factor: x = lerp(x, target, damp(rate, dt))
export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt)

// Move `current` toward `target` by at most maxDelta.
export const approach = (current: number, target: number, maxDelta: number): number => {
  const d = target - current
  if (Math.abs(d) <= maxDelta) return target
  return current + Math.sign(d) * maxDelta
}

// Wrap an angle to [-PI, PI].
export const wrapAngle = (a: number): number => {
  a = (a + Math.PI) % TAU
  if (a < 0) a += TAU
  return a - Math.PI
}

export const randRange = (a: number, b: number): number => a + Math.random() * (b - a)

// Reusable scratch vectors. Borrow within a single synchronous call only; never
// hold a reference across an await or store one.
export const v0 = new Vector3()
export const v1 = new Vector3()
export const v2 = new Vector3()
export const v3 = new Vector3()
