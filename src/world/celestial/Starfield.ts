import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Points,
  ShaderMaterial,
} from 'three'

// HDR starfield: thousands of points distributed over a sphere shell, brightness
// on a power law (few very bright, many faint), color by a blackbody temperature
// distribution, gentle per-star twinkle. The brightest stars exceed 1.0 so they
// feed bloom. A faint denser galactic band adds depth (docs/04 section 1).

// Approximate blackbody color (normalized) for a temperature in Kelvin.
function blackbody(kelvin: number, out: Color): Color {
  const t = kelvin / 100
  let r: number, g: number, b: number
  if (t <= 66) {
    r = 255
    g = 99.47 * Math.log(t) - 161.12
    b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04
  } else {
    r = 329.7 * Math.pow(t - 60, -0.1332)
    g = 288.12 * Math.pow(t - 60, -0.0755)
    b = 255
  }
  out.setRGB(
    Math.min(1, Math.max(0, r / 255)),
    Math.min(1, Math.max(0, g / 255)),
    Math.min(1, Math.max(0, b / 255)),
  )
  return out
}

export class Starfield {
  readonly points: Points
  private readonly mat: ShaderMaterial

  constructor(count: number, radius = 6800, pixelRatio = 1) {
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    const c = new Color()

    for (let i = 0; i < count; i++) {
      // direction on unit sphere
      const u = Math.random() * 2 - 1
      const theta = Math.random() * Math.PI * 2
      const s = Math.sqrt(1 - u * u)
      let dx = Math.cos(theta) * s
      let dy = u
      let dz = Math.sin(theta) * s

      // a third of stars cluster into a tilted galactic band for depth
      if (Math.random() < 0.34) {
        dy *= 0.18
        const n = Math.hypot(dx, dy, dz) || 1
        dx /= n
        dy /= n
        dz /= n
      }

      const r = radius * (0.92 + Math.random() * 0.16)
      positions[i * 3] = dx * r
      positions[i * 3 + 1] = dy * r
      positions[i * 3 + 2] = dz * r

      // power-law brightness: most faint, a few brilliant
      const roll = Math.random()
      const bright = Math.pow(roll, 6) * 5.5 + 0.25
      // temperature distribution: many cool, some hot blue-white
      const kelvin = 3200 + Math.pow(Math.random(), 1.6) * 11000
      blackbody(kelvin, c)
      colors[i * 3] = c.r * bright
      colors[i * 3 + 1] = c.g * bright
      colors[i * 3 + 2] = c.b * bright
      sizes[i] = 0.8 + Math.pow(roll, 3) * 3.4
      phases[i] = Math.random() * Math.PI * 2
    }

    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geo.setAttribute('aColor', new Float32BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new Float32BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new Float32BufferAttribute(phases, 1))

    this.mat = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uSize: { value: 46 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aSize; attribute float aPhase;
        uniform float uTime; uniform float uPixelRatio; uniform float uSize;
        varying vec3 vColor;
        void main(){
          // gentle twinkle: small size + brightness modulation
          float tw = 0.78 + 0.22 * sin(uTime * 1.7 + aPhase);
          vColor = aColor * (0.7 + 0.3 * tw);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uSize * uPixelRatio * tw / -mv.z;
          gl_PointSize = clamp(gl_PointSize, 0.6, 14.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d);
          float core = smoothstep(0.5, 0.0, r);
          float halo = smoothstep(0.5, 0.12, r);
          float a = core + halo * 0.5;
          if(a < 0.01) discard;
          gl_FragColor = vec4(vColor * a, a);
        }
      `,
    })

    this.points = new Points(geo, this.mat)
    this.points.frustumCulled = false
    this.points.renderOrder = -9
  }

  update(elapsed: number): void {
    this.mat.uniforms.uTime.value = elapsed
  }

  dispose(): void {
    this.points.geometry.dispose()
    this.mat.dispose()
  }
}
