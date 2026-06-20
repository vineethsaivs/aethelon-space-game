import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Camera,
  Color,
  DynamicDrawUsage,
  Group,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three'

// A camera-facing GPU ribbon trail for fast emitters (missiles, dashing ships).
// A ring buffer of the last N emitter world positions feeds a triangle-strip
// BufferGeometry with 2 verts per point. The strip WIDTH tapers from full at the
// head to zero at the tail; each vert pair is offset perpendicular to BOTH the
// local segment direction and the view direction (cross(segDir, viewDir)) so the
// ribbon always presents its broad face to the camera and reads from any angle.
// A per-vert aLife in [0..1] drives an additive HDR shader: a hot core that fades
// in brightness and alpha toward the tail, giving a glowing comet streak. push()
// only records a fresh point once the emitter has moved past a minimum distance,
// updating the head in place otherwise to avoid clustering when slow. update()
// rewrites a preallocated position Float32Array using module-scope scratch vectors
// only: zero per-frame allocation in the hot path.

const _seg = new Vector3()
const _next = new Vector3()
const _view = new Vector3()
const _side = new Vector3()
const _eye = new Vector3()

const MIN_DIST = 0.35

export class RibbonTrail {
  readonly group = new Group()

  private readonly points: Vector3[] = []
  private readonly maxPoints: number
  private readonly baseWidth: number

  private readonly geometry: BufferGeometry
  private readonly material: ShaderMaterial
  private readonly mesh: Mesh
  private readonly positions: Float32Array
  private readonly positionAttr: BufferAttribute

  // ring-buffer head index and how many of maxPoints are live
  private head = 0
  private count = 0

  constructor(maxPoints = 28, width = 1.2, color = 0xffa657) {
    this.maxPoints = Math.max(2, Math.floor(maxPoints))
    this.baseWidth = width

    for (let i = 0; i < this.maxPoints; i++) this.points.push(new Vector3())

    const vertCount = this.maxPoints * 2
    this.positions = new Float32Array(vertCount * 3)
    const life = new Float32Array(vertCount)
    for (let i = 0; i < this.maxPoints; i++) {
      const t = this.maxPoints > 1 ? i / (this.maxPoints - 1) : 0 // 0 head -> 1 tail
      life[i * 2] = t
      life[i * 2 + 1] = t
    }

    // strip indices: two triangles per quad between consecutive points (set once)
    const quads = this.maxPoints - 1
    const index = new Uint16Array(quads * 6)
    for (let i = 0; i < quads; i++) {
      const a = i * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      const o = i * 6
      index[o] = a
      index[o + 1] = b
      index[o + 2] = c
      index[o + 3] = b
      index[o + 4] = d
      index[o + 5] = c
    }

    this.geometry = new BufferGeometry()
    this.positionAttr = new BufferAttribute(this.positions, 3)
    this.positionAttr.setUsage(DynamicDrawUsage)
    this.geometry.setAttribute('position', this.positionAttr)
    this.geometry.setAttribute('aLife', new BufferAttribute(life, 1))
    this.geometry.setIndex(new BufferAttribute(index, 1))

    this.material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uColor: { value: new Color(color) },
        uHot: { value: new Color(0xffffff) },
      },
      vertexShader: /* glsl */ `
        attribute float aLife;
        varying float vLife;
        void main(){
          vLife = aLife;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform vec3 uHot;
        varying float vLife;
        void main(){
          float t = clamp(vLife, 0.0, 1.0);
          // hot white core near the head, settling to the body color down the trail
          vec3 col = mix(uHot, uColor, pow(t, 0.55));
          // brightness blows out at the head and ramps off toward the tail
          float bright = mix(2.2, 0.0, t);
          float a = pow(1.0 - t, 1.5);
          if(a < 0.004) discard;
          gl_FragColor = vec4(col * bright, a);
        }
      `,
    })

    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
    this.group.add(this.mesh)
  }

  // ring-buffer accessor: physical index 0 is the head (newest), increasing is older
  private pointAt(i: number): Vector3 {
    return this.points[(this.head - i + this.maxPoints * 2) % this.maxPoints]
  }

  reset(pos: Vector3): void {
    for (const p of this.points) p.copy(pos)
    this.head = 0
    this.count = this.maxPoints
    this.geometry.setDrawRange(0, 0)
  }

  push(pos: Vector3): void {
    if (this.count === 0) {
      this.reset(pos)
      return
    }
    const headPt = this.points[this.head]
    if (headPt.distanceToSquared(pos) >= MIN_DIST * MIN_DIST) {
      // advance the ring buffer and record a new head sample
      this.head = (this.head + 1) % this.maxPoints
      this.points[this.head].copy(pos)
      if (this.count < this.maxPoints) this.count++
    } else {
      // emitter barely moved: slide the head in place to avoid clustering
      headPt.copy(pos)
    }
  }

  update(_dt: number, camera: Camera): void {
    const n = this.count
    if (n < 2) {
      this.geometry.setDrawRange(0, 0)
      return
    }

    _eye.setFromMatrixPosition(camera.matrixWorld)
    const pos = this.positions

    for (let i = 0; i < n; i++) {
      const cur = this.pointAt(i)

      // segment direction toward the next-older point (tail-facing)
      if (i < n - 1) {
        _next.copy(this.pointAt(i + 1))
        _seg.subVectors(cur, _next)
      } else {
        // last point reuses the previous segment direction
        _next.copy(this.pointAt(i - 1))
        _seg.subVectors(_next, cur)
      }
      if (_seg.lengthSq() < 1e-8) _seg.set(0, 0, 1)
      else _seg.normalize()

      // view direction from the point to the camera
      _view.subVectors(_eye, cur)
      if (_view.lengthSq() < 1e-8) _view.set(0, 0, 1)
      else _view.normalize()

      // perpendicular to both segment and view: ribbon faces the camera
      _side.crossVectors(_seg, _view)
      if (_side.lengthSq() < 1e-8) {
        // degenerate (looking down the segment): pick any view-plane perpendicular
        _side.set(_view.y, -_view.x, 0)
        if (_side.lengthSq() < 1e-8) _side.set(1, 0, 0)
      }
      _side.normalize()

      // taper width: full at head (i=0) to 0 at tail (i=n-1)
      const taper = 1 - i / (n - 1)
      const halfW = this.baseWidth * 0.5 * taper

      const base = i * 6
      pos[base] = cur.x + _side.x * halfW
      pos[base + 1] = cur.y + _side.y * halfW
      pos[base + 2] = cur.z + _side.z * halfW
      pos[base + 3] = cur.x - _side.x * halfW
      pos[base + 4] = cur.y - _side.y * halfW
      pos[base + 5] = cur.z - _side.z * halfW
    }

    this.geometry.setDrawRange(0, (n - 1) * 6)
    this.positionAttr.needsUpdate = true
  }

  setColor(c: number): void {
    ;(this.material.uniforms.uColor.value as Color).set(c)
  }

  setVisible(v: boolean): void {
    this.group.visible = v
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
    this.group.clear()
  }
}
