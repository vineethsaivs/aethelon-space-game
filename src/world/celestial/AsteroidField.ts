import {
  BufferAttribute,
  Color,
  DynamicDrawUsage,
  Euler,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { Rng } from '../../core/Rng'
import { TAU } from '../../core/MathUtils'

// A deep, parallaxing belt of thousands of unique tumbling rocks (docs/06 P4,
// docs/03 section 7). Rocks are GPU-instanced low-poly icosahedra, deformed once
// per-instance at bake time (per-vertex fbm-ish lumps + non-uniform scale +
// random orientation) so each silhouette reads differently, then lit as rough
// PBR stone by the scene's key light + IBL. The tumble is done entirely in the
// VERTEX SHADER from per-instance (axis, rate, phase) attributes, so the CPU
// touches zero instance matrices per frame and the field holds 60fps with
// thousands of bodies. Collision data is kept in world space (the field does not
// rotate as a whole) so queryNearby is an allocation-free linear scan.

export interface AsteroidFieldOptions {
  count?: number
  center?: Vector3
  innerRadius?: number
  outerRadius?: number
  thickness?: number
  color?: number
  minScale?: number
  maxScale?: number
  seed?: number
}

export interface Collider {
  position: Vector3
  radius: number
}

// GLSL injected into MeshStandardMaterial: rotate the instance about its own
// random axis by angle = phase + rate*uTime, BEFORE Three transforms the vertex.
// We rotate both position and normal so lighting stays correct as a rock spins.
const SPIN_PARS = /* glsl */ `
  attribute vec3 aSpinAxis;
  attribute float aSpinRate;
  attribute float aSpinPhase;
  uniform float uTime;
  mat3 axisAngle(vec3 axis, float angle){
    float c = cos(angle), s = sin(angle), t = 1.0 - c;
    vec3 a = normalize(axis);
    return mat3(
      t*a.x*a.x + c,      t*a.x*a.y - s*a.z,  t*a.x*a.z + s*a.y,
      t*a.x*a.y + s*a.z,  t*a.y*a.y + c,      t*a.y*a.z - s*a.x,
      t*a.x*a.z - s*a.y,  t*a.y*a.z + s*a.x,  t*a.z*a.z + c
    );
  }
`

export class AsteroidField {
  readonly group = new Group()
  readonly count: number

  private readonly meshes: InstancedMesh[] = []
  private readonly geometries: BufferGeometry[] = []
  private readonly material: MeshStandardMaterial
  private readonly uTime = { value: 0 }

  // Flat world-space collision store: positions packed xyz, radii parallel.
  private readonly colPos: Float32Array
  private readonly colRadius: Float32Array

  constructor(opts: AsteroidFieldOptions = {}) {
    const count = (this.count = opts.count ?? 2000)
    const center = opts.center ?? new Vector3()
    const innerRadius = opts.innerRadius ?? 600
    const outerRadius = opts.outerRadius ?? 2200
    const thickness = opts.thickness ?? 180
    const minScale = opts.minScale ?? 3
    const maxScale = opts.maxScale ?? 28
    const rng = new Rng(opts.seed ?? 0x5eed)

    this.colPos = new Float32Array(count * 3)
    this.colRadius = new Float32Array(count)

    // One rough-stone PBR material shared by every base mesh; IBL handles the
    // reflections, the key light handles the form. Spin is injected per-vertex.
    this.material = new MeshStandardMaterial({
      color: new Color(opts.color ?? 0x6b6258),
      metalness: 0.1,
      roughness: 0.92,
      flatShading: true,
    })
    this.material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uTime = this.uTime
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + SPIN_PARS)
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          mat3 aethSpin = axisAngle(aSpinAxis, aSpinPhase + aSpinRate * uTime);
          vec3 objectNormal = aethSpin * normal;
          #ifdef USE_TANGENT
            vec3 objectTangent = aethSpin * tangent.xyz;
          #endif
          `,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `vec3 transformed = aethSpin * position;`,
        )
    }

    // 3 distinct deformed base geometries for silhouette variety; instances are
    // split evenly across them. Each is a low-poly icosahedron with per-vertex
    // lumps baked in, so deformation costs nothing at runtime.
    const baseCount = 3
    const perBase = Math.ceil(count / baseCount)

    const m4 = new Matrix4()
    const pos = new Vector3()
    const quat = new Quaternion()
    const scl = new Vector3()
    const euler = new Euler()
    const axis = new Vector3()

    let written = 0
    for (let b = 0; b < baseCount; b++) {
      const remaining = count - written
      if (remaining <= 0) break
      const instances = Math.min(perBase, remaining)

      const geo = this.makeRockGeometry(rng, b)
      this.geometries.push(geo)

      const mesh = new InstancedMesh(geo, this.material, instances)
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      mesh.frustumCulled = false // field spans the whole belt; one big draw

      const aAxis = new Float32Array(instances * 3)
      const aRate = new Float32Array(instances)
      const aPhase = new Float32Array(instances)

      for (let i = 0; i < instances; i++) {
        const gi = written + i

        // ---- belt placement: ring radius, angle, gaussian-ish vertical spread.
        const radius = innerRadius + (outerRadius - innerRadius) * Math.sqrt(rng.next())
        const angle = rng.range(0, TAU)
        // average two samples -> triangular distribution, denser at the plane.
        const yT = (rng.next() + rng.next() - 1) * thickness
        pos.set(
          center.x + Math.cos(angle) * radius,
          center.y + yT,
          center.z + Math.sin(angle) * radius,
        )

        // ---- non-uniform scale for lumpy, asymmetric rocks.
        const base = rng.range(minScale, maxScale)
        scl.set(
          base * rng.range(0.7, 1.3),
          base * rng.range(0.7, 1.3),
          base * rng.range(0.7, 1.3),
        )

        // ---- random static orientation so each rock seats differently.
        euler.set(rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU))
        quat.setFromEuler(euler)

        m4.compose(pos, quat, scl)
        mesh.setMatrixAt(i, m4)

        // ---- per-instance tumble: own axis, own rate, own phase (shader spin).
        axis.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1))
        if (axis.lengthSq() < 1e-6) axis.set(0, 1, 0)
        axis.normalize()
        aAxis[i * 3] = axis.x
        aAxis[i * 3 + 1] = axis.y
        aAxis[i * 3 + 2] = axis.z
        aRate[i] = rng.range(0.08, 0.5) * rng.sign()
        aPhase[i] = rng.range(0, TAU)

        // ---- world-space collider: position + bounding radius (largest extent
        // of the non-uniform scale times the geometry's unit bounding radius).
        const boundR = Math.max(scl.x, scl.y, scl.z) * ROCK_BOUND_RADIUS
        this.colPos[gi * 3] = pos.x
        this.colPos[gi * 3 + 1] = pos.y
        this.colPos[gi * 3 + 2] = pos.z
        this.colRadius[gi] = boundR
      }

      const axisAttr = new InstancedBufferAttribute(aAxis, 3)
      const rateAttr = new InstancedBufferAttribute(aRate, 1)
      const phaseAttr = new InstancedBufferAttribute(aPhase, 1)
      geo.setAttribute('aSpinAxis', axisAttr)
      geo.setAttribute('aSpinRate', rateAttr)
      geo.setAttribute('aSpinPhase', phaseAttr)

      mesh.instanceMatrix.needsUpdate = true
      this.meshes.push(mesh)
      this.group.add(mesh)
      written += instances
    }
  }

  // Build one deformed low-poly rock. Detail varies per base index for variety;
  // each vertex is pushed in/out by layered value noise so the silhouette is
  // chunky and irregular. Bakes a unit-ish geometry (bound radius ~1) so scale
  // maps cleanly to collider radius. Allocation here is one-time setup only.
  private makeRockGeometry(rng: Rng, baseIndex: number): BufferGeometry {
    const detail = baseIndex === 0 ? 1 : 2 // mix of coarser and rounder rocks
    const geo = new IcosahedronGeometry(1, detail)
    const p = geo.getAttribute('position') as BufferAttribute
    const v = new Vector3()
    // Per-geometry random offsets so the three bases lump differently.
    const ox = rng.range(0, 100)
    const oy = rng.range(0, 100)
    const oz = rng.range(0, 100)
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i), p.getZ(i)).normalize()
      // layered value noise on the unit sphere -> craggy displacement
      let n = 0
      n += valueNoise3(v.x * 1.7 + ox, v.y * 1.7 + oy, v.z * 1.7 + oz) * 0.5
      n += valueNoise3(v.x * 3.6 + ox, v.y * 3.6 + oy, v.z * 3.6 + oz) * 0.28
      n += valueNoise3(v.x * 7.4 + ox, v.y * 7.4 + oy, v.z * 7.4 + oz) * 0.15
      const disp = 0.72 + n * 0.62 // keep radius in a bounded, lumpy band
      v.multiplyScalar(disp)
      p.setXYZ(i, v.x, v.y, v.z)
    }
    p.needsUpdate = true
    geo.computeVertexNormals()
    return geo
  }

  // Advance the shader clock. CPU-cheap: one uniform write, no matrix churn.
  update(_dt: number, elapsed: number): void {
    this.uTime.value = elapsed
  }

  // Fill `out` (caller pre-allocated) with up to maxOut colliders whose bodies
  // overlap the sphere (`point`, `radius`). Linear scan over world-space stores,
  // zero allocation: the Collider objects in `out` are reused in place.
  queryNearby(point: Vector3, radius: number, out: Collider[], maxOut: number): number {
    const px = point.x
    const py = point.y
    const pz = point.z
    const cp = this.colPos
    const cr = this.colRadius
    const n = this.count
    let found = 0
    for (let i = 0; i < n && found < maxOut; i++) {
      const dx = cp[i * 3] - px
      const dy = cp[i * 3 + 1] - py
      const dz = cp[i * 3 + 2] - pz
      const rockR = cr[i]
      const reach = radius + rockR
      if (dx * dx + dy * dy + dz * dz <= reach * reach) {
        const c = out[found]
        c.position.set(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2])
        c.radius = rockR
        found++
      }
    }
    return found
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      this.group.remove(mesh)
      mesh.dispose()
    }
    for (const geo of this.geometries) geo.dispose()
    this.material.dispose()
    this.meshes.length = 0
    this.geometries.length = 0
  }
}

// The unit IcosahedronGeometry deformed by makeRockGeometry stays within roughly
// this radius (disp = 0.72 + n*0.62, |n| < ~0.93). Used to map instance scale to
// a slightly generous collider radius so hits land before visual interpenetration.
const ROCK_BOUND_RADIUS = 1.25

// Cheap deterministic value noise (smoothed integer-lattice hash), used only at
// bake time to crag the rock vertices. Self-contained so no GLSL is needed here.
function hash3(x: number, y: number, z: number): number {
  let h = x * 374761393 + y * 668265263 + z * 2147483647
  h = (h ^ (h >>> 13)) * 1274126177
  h = h ^ (h >>> 16)
  return (h >>> 0) / 4294967296
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t)
}

function valueNoise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const zi = Math.floor(z)
  const xf = x - xi
  const yf = y - yi
  const zf = z - zi
  const u = smooth(xf)
  const v = smooth(yf)
  const w = smooth(zf)
  const c000 = hash3(xi, yi, zi)
  const c100 = hash3(xi + 1, yi, zi)
  const c010 = hash3(xi, yi + 1, zi)
  const c110 = hash3(xi + 1, yi + 1, zi)
  const c001 = hash3(xi, yi, zi + 1)
  const c101 = hash3(xi + 1, yi, zi + 1)
  const c011 = hash3(xi, yi + 1, zi + 1)
  const c111 = hash3(xi + 1, yi + 1, zi + 1)
  const x00 = c000 + (c100 - c000) * u
  const x10 = c010 + (c110 - c010) * u
  const x01 = c001 + (c101 - c001) * u
  const x11 = c011 + (c111 - c011) * u
  const y0 = x00 + (x10 - x00) * v
  const y1 = x01 + (x11 - x01) * v
  return (y0 + (y1 - y0) * w) * 2 - 1 // -> [-1, 1]
}
