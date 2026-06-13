import { Color, Object3D, PointLight } from 'three'

// A small capped pool of dynamic point lights for weapon fire and explosions
// (docs/02 section 3: cap concurrent dynamic lights, fake the rest with emissive +
// bloom). flash() borrows the freshest free light (or steals the dimmest) and
// fades it over its life. No allocation in the hot path.
interface PooledLight {
  light: PointLight
  life: number
  maxLife: number
  base: number
}

const _c = new Color()

export class LightPool {
  private readonly lights: PooledLight[] = []

  constructor(parent: Object3D, max = 10) {
    for (let i = 0; i < max; i++) {
      const light = new PointLight(0xffffff, 0, 100, 2)
      light.visible = false
      parent.add(light)
      this.lights.push({ light, life: 0, maxLife: 1, base: 0 })
    }
  }

  flash(
    x: number,
    y: number,
    z: number,
    color: number | Color,
    intensity: number,
    distance: number,
    life: number,
  ): void {
    // pick a free light, else the one with the least remaining life
    let pick: PooledLight | null = null
    let minLife = Infinity
    for (const pl of this.lights) {
      if (pl.life <= 0) {
        pick = pl
        break
      }
      if (pl.life < minLife) {
        minLife = pl.life
        pick = pl
      }
    }
    if (!pick) return
    pick.light.position.set(x, y, z)
    pick.light.color.copy(_c.set(color as number))
    pick.light.distance = distance
    pick.light.intensity = intensity
    pick.life = life
    pick.maxLife = life
    pick.base = intensity
    pick.light.visible = true
  }

  update(dt: number): void {
    for (const pl of this.lights) {
      if (pl.life <= 0) continue
      pl.life -= dt
      if (pl.life <= 0) {
        pl.light.visible = false
        pl.light.intensity = 0
        continue
      }
      const t = pl.life / pl.maxLife
      pl.light.intensity = pl.base * t * t
    }
  }

  clear(): void {
    for (const pl of this.lights) {
      pl.life = 0
      pl.light.visible = false
      pl.light.intensity = 0
    }
  }
}
