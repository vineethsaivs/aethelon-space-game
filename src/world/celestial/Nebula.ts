import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three'
import { GLSL_NOISE } from '../../shaders/noise'

// The signature nebula: a large inverted skydome whose fragment program samples
// multi-octave domain-warped fbm along the view direction, blends 2-3 palette
// colors by density and a second noise field, and drifts/turbulates over time
// (docs/04 section 2, cookbook option b — layered for cost). Emissive, HDR, soft.
// Parallax falls out of sampling along direction as the camera-anchored dome
// surrounds the player. A quality uniform scales octave detail per preset.

export interface NebulaOptions {
  colorA: number
  colorB: number
  colorC: number
  density?: number
  brightness?: number
  steps?: number
  bandColor?: number // galactic-band accent
  seed?: number
}

export class Nebula {
  readonly mesh: Mesh
  private readonly mat: ShaderMaterial

  constructor(opts: NebulaOptions, radius = 6400) {
    this.mat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      depthTest: false,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new Color(opts.colorA) },
        uColorB: { value: new Color(opts.colorB) },
        uColorC: { value: new Color(opts.colorC) },
        uBand: { value: new Color(opts.bandColor ?? opts.colorC) },
        uDensity: { value: opts.density ?? 1.0 },
        uBrightness: { value: opts.brightness ?? 1.0 },
        uSteps: { value: opts.steps ?? 1.0 },
        uSeed: { value: opts.seed ?? 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader:
        GLSL_NOISE +
        /* glsl */ `
        varying vec3 vDir;
        uniform float uTime, uDensity, uBrightness, uSteps, uSeed;
        uniform vec3 uColorA, uColorB, uColorC, uBand;
        void main(){
          vec3 d = normalize(vDir);
          vec3 p = d * 2.2 + vec3(uSeed);
          float t = uTime * 0.015;

          // large-scale cloud mask: most of the sky is deep black, clouds form
          // in slow domain-warped pockets. Restraint = negative space.
          vec3 q = p + vec3(0.0, t, t*0.6);
          float warp = warpFbm(q * 1.1, 2.4);
          float base = fbm6(q * 1.7 + warp * 0.9 + vec3(t*0.5,0.0,0.0));
          base = base * 0.5 + 0.5;

          // detail / turbulence (parallax), scaled by quality
          float detail = fbm(p * 4.6 + warp * 1.4 - vec3(0.0, t*1.3, 0.0));
          float raw = base + detail * 0.28 * uSteps;

          // carve out hard black: only the denser pockets light up
          float density = smoothstep(0.48, 0.95, raw);
          density = pow(density, 1.55) * uDensity;
          if(density < 0.002){ gl_FragColor = vec4(0.0,0.0,0.0,1.0); return; }

          // two color fields so it isn't monochrome: warm core, cool purple edges
          float mixer = fbm(p * 1.4 + 11.3 + vec3(t*0.3)) * 0.5 + 0.5;
          vec3 col = mix(uColorA, uColorB, smoothstep(0.25, 0.85, mixer));
          col = mix(uColorC, col, smoothstep(0.15, 0.6, density)); // purple in thin haze
          col += uColorB * pow(density, 3.0) * 0.6;                 // hot bright cores

          // a faint galactic band of denser haze
          float band = exp(-pow(d.y * 2.4, 2.0)) * smoothstep(0.3, 0.9, ridged(p*2.4 + t));
          col += uBand * band * 0.22;
          density = max(density, band * 0.3);

          // gentle pulse in dense pockets
          float pulse = 0.9 + 0.1 * sin(uTime*0.4 + base*6.2831);
          vec3 outc = col * density * uBrightness * pulse * 1.05;
          gl_FragColor = vec4(outc, 1.0);
        }
      `,
    })

    this.mesh = new Mesh(new SphereGeometry(radius, 48, 32), this.mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -10
  }

  update(elapsed: number): void {
    this.mat.uniforms.uTime.value = elapsed
  }

  setPalette(a: number, b: number, c: number, band?: number): void {
    this.mat.uniforms.uColorA.value.set(a)
    this.mat.uniforms.uColorB.value.set(b)
    this.mat.uniforms.uColorC.value.set(c)
    this.mat.uniforms.uBand.value.set(band ?? c)
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mat.dispose()
  }
}
