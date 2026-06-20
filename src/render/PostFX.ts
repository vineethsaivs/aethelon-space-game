import {
  Camera,
  Color,
  PerspectiveCamera,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'
import { LensFlareShader } from './LensFlareShader'
import type { QualityPreset } from '../config/visuals'

// The full cinematic post chain (docs/02-VISUAL-TARGET). Order, front to back:
//   RenderPass (HDR) -> god-rays -> selective HDR bloom -> anamorphic streaks ->
//   black-hole lensing -> grade/vignette/grain/chromatic-aberration composite ->
//   ACES tone map + sRGB (OutputPass) -> FXAA.
// Every stage is tunable (debug panel) and gated by the quality preset. Heavy
// passes drop on the Performance preset. Bloom is selective: only true emissives
// (color > threshold) lift, never the whole frame.

const _v3 = new Vector3()

// ---- god-rays (radial light-scattering from the star) --------------------
const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null },
    uLight: { value: new Vector2(0.5, 0.5) },
    uIntensity: { value: 0.0 },
    uDecay: { value: 0.95 },
    uDensity: { value: 0.7 },
    uWeight: { value: 0.18 },
    uThreshold: { value: 0.72 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uLight; uniform float uIntensity, uDecay, uDensity, uWeight, uThreshold;
    varying vec2 vUv;
    const int SAMPLES = 48;
    void main(){
      vec4 scene = texture2D(tDiffuse, vUv);
      if(uIntensity <= 0.0001){ gl_FragColor = scene; return; }
      vec2 delta = (vUv - uLight) * (uDensity / float(SAMPLES));
      vec2 coord = vUv;
      float illum = 1.0;
      vec3 rays = vec3(0.0);
      for(int i=0;i<SAMPLES;i++){
        coord -= delta;
        vec3 s = texture2D(tDiffuse, coord).rgb;
        float b = max(0.0, dot(s, vec3(0.299,0.587,0.114)) - uThreshold);
        rays += s * b * illum * uWeight;
        illum *= uDecay;
      }
      gl_FragColor = vec4(scene.rgb + rays * uIntensity, scene.a);
    }
  `,
}

// ---- anamorphic horizontal streaks on the brightest sources --------------
const StreakShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTexel: { value: new Vector2(1 / 1920, 1 / 1080) },
    uIntensity: { value: 0.5 },
    uThreshold: { value: 1.1 },
    uLength: { value: 2.4 },
    uTint: { value: new Color(0.6, 0.78, 1.0) },
  },
  vertexShader: GodRaysShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uTexel;
    uniform float uIntensity, uThreshold, uLength; uniform vec3 uTint;
    varying vec2 vUv;
    void main(){
      vec4 scene = texture2D(tDiffuse, vUv);
      if(uIntensity <= 0.0001){ gl_FragColor = scene; return; }
      vec3 streak = vec3(0.0); float total = 0.0;
      for(int i=-24;i<=24;i++){
        float fi = float(i);
        float w = 1.0 - abs(fi)/25.0; w *= w;
        vec3 s = texture2D(tDiffuse, vUv + vec2(fi*uTexel.x*uLength*4.0, 0.0)).rgb;
        float b = max(0.0, max(s.r,max(s.g,s.b)) - uThreshold);
        streak += s * b * w; total += w;
      }
      streak /= max(total, 1e-3);
      gl_FragColor = vec4(scene.rgb + streak * uIntensity * uTint, scene.a);
    }
  `,
}

// ---- black-hole gravitational lensing (screen-space) ---------------------
const LensingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCenter: { value: new Vector2(-1, -1) },
    uStrength: { value: 0.0 },
    uRadius: { value: 0.18 },
    uHorizon: { value: 0.05 },
    uAspect: { value: 1.0 },
    uTime: { value: 0 },
  },
  vertexShader: GodRaysShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uCenter;
    uniform float uStrength, uRadius, uHorizon, uAspect, uTime;
    varying vec2 vUv;
    void main(){
      if(uStrength <= 0.0001){ gl_FragColor = texture2D(tDiffuse, vUv); return; }
      vec2 d = vUv - uCenter; d.x *= uAspect;
      float r = length(d);
      // deflection grows sharply near the hole, wobbles subtly for life
      float wob = 1.0 + 0.04*sin(uTime*1.3 + r*40.0);
      float bend = uStrength * uRadius*uRadius / (r*r + 1e-4) * wob;
      bend = min(bend, 0.6);
      vec2 dir = d / max(r, 1e-4);
      vec2 off = dir * bend; off.x /= uAspect;
      vec3 col = texture2D(tDiffuse, vUv - off).rgb;
      // crush toward the event horizon
      float ev = smoothstep(uHorizon, uHorizon*0.4, r);
      col *= (1.0 - ev);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
}

// ---- final grade composite (CA + grade + vignette + grain + dither) ------
const CompositeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new Vector2(1920, 1080) },
    uTime: { value: 0 },
    uChroma: { value: 1.0 },
    uVignette: { value: 1.0 },
    uGrain: { value: 0.035 },
    uExposure: { value: 1.0 },
    uSaturation: { value: 1.06 },
    uContrast: { value: 1.04 },
    uLift: { value: new Color(0.0, 0.0, 0.0) },
    uGain: { value: new Color(1.0, 1.0, 1.0) },
    uTint: { value: new Color(1.0, 1.0, 1.0) },
  },
  vertexShader: GodRaysShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uResolution; uniform float uTime;
    uniform float uChroma, uVignette, uGrain, uExposure, uSaturation, uContrast;
    uniform vec3 uLift, uGain, uTint;
    varying vec2 vUv;
    float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 d = uv - 0.5;
      float r2 = dot(d, d);
      vec2 dir = d / max(length(d), 1e-4);
      float ca = uChroma * (0.0016 + r2*0.018);
      vec3 col;
      col.r = texture2D(tDiffuse, uv - dir*ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv + dir*ca).b;
      col = max(col, 0.0) * uExposure;
      // lift/gain/tint grade (subtle, in HDR)
      col = col * uGain + uLift * (1.0 - col);
      col *= uTint;
      // contrast around mid grey
      col = (col - 0.5) * uContrast + 0.5;
      col = max(col, 0.0);
      // saturation
      float l = luma(col);
      col = mix(vec3(l), col, uSaturation);
      // vignette
      float vig = smoothstep(1.05, 0.18, r2 * uVignette * 2.6);
      col *= mix(1.0, vig, 0.9);
      // animated film grain
      float g = hash(uv * uResolution + fract(uTime)*vec2(91.7,113.3));
      col += (g - 0.5) * uGrain;
      // ordered dither against banding
      col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
}

export class PostFX {
  readonly composer: EffectComposer
  readonly renderPass: RenderPass
  readonly godrays: ShaderPass
  readonly bloom: UnrealBloomPass
  readonly streak: ShaderPass
  readonly lensFlare: ShaderPass
  readonly lensing: ShaderPass
  readonly composite: ShaderPass
  readonly output: OutputPass
  readonly fxaa: ShaderPass

  private readonly renderer: WebGLRenderer
  private size = new Vector2(1, 1)
  private lensFlareBoost = 1 // photo mode raises this for hero flares
  private lensFlareBase = 0.05 // subtle in gameplay; never blow out the frame

  constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    this.renderer = renderer
    this.composer = new EffectComposer(renderer)

    this.renderPass = new RenderPass(scene, camera)
    this.godrays = new ShaderPass(GodRaysShader)
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), 0.85, 0.62, 0.82)
    this.streak = new ShaderPass(StreakShader)
    this.lensFlare = new ShaderPass(LensFlareShader)
    this.lensing = new ShaderPass(LensingShader)
    this.composite = new ShaderPass(CompositeShader)
    this.output = new OutputPass()
    this.fxaa = new ShaderPass(FXAAShader)

    this.composer.addPass(this.renderPass)
    this.composer.addPass(this.godrays)
    this.composer.addPass(this.bloom)
    this.composer.addPass(this.streak)
    this.composer.addPass(this.lensFlare)
    this.composer.addPass(this.lensing)
    this.composer.addPass(this.composite)
    this.composer.addPass(this.output)
    this.composer.addPass(this.fxaa)

    this.setSize(window.innerWidth, window.innerHeight)
  }

  setScene(scene: Scene, camera: Camera): void {
    this.renderPass.scene = scene
    this.renderPass.camera = camera
  }

  applyPreset(p: QualityPreset): void {
    this.bloom.strength = p.bloomStrength
    this.bloom.radius = p.bloomRadius
    this.bloom.threshold = p.bloomThreshold
    this.godrays.enabled = p.godrays
    this.streak.enabled = p.streaks
    this.lensFlare.enabled = p.lensFlare
    this.fxaa.enabled = p.fxaa
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, p.pixelRatioCap))
    this.setSize(this.size.x, this.size.y)
  }

  // photo mode boosts the hero lens flare; gameplay keeps it subtle (1)
  setLensFlareBoost(v: number): void {
    this.lensFlareBoost = v
  }

  // Update per-frame uniforms (sun screen pos, lensing center, grade) before render.
  setSunScreen(world: Vector3 | null, camera: PerspectiveCamera, intensity: number): void {
    const u = this.godrays.uniforms
    if (!world) {
      u.uIntensity.value = 0
      return
    }
    _v3.copy(world).project(camera)
    const onScreen = _v3.z < 1 && Math.abs(_v3.x) < 1.6 && Math.abs(_v3.y) < 1.6
    const sx = _v3.x * 0.5 + 0.5
    const sy = _v3.y * 0.5 + 0.5
    u.uLight.value.set(sx, sy)
    // fade rays as the sun leaves the frame
    const edge = Math.max(Math.abs(_v3.x), Math.abs(_v3.y))
    const fade = onScreen ? Math.max(0, 1 - Math.max(0, edge - 0.7) / 0.9) : 0
    u.uIntensity.value = intensity * fade
    // the lens flare shares the source projection (ghosts march through center)
    const lf = this.lensFlare.uniforms
    lf.uLight.value.set(sx, sy)
    lf.uIntensity.value = onScreen ? this.lensFlareBase * this.lensFlareBoost : 0
  }

  setLensing(world: Vector3 | null, camera: PerspectiveCamera, strength: number, radius: number): void {
    const u = this.lensing.uniforms
    if (!world || strength <= 0) {
      u.uStrength.value = 0
      return
    }
    _v3.copy(world).project(camera)
    if (_v3.z >= 1) {
      u.uStrength.value = 0
      return
    }
    u.uCenter.value.set(_v3.x * 0.5 + 0.5, _v3.y * 0.5 + 0.5)
    u.uStrength.value = strength
    u.uRadius.value = radius
    u.uAspect.value = this.size.x / this.size.y
  }

  setTime(t: number): void {
    this.composite.uniforms.uTime.value = t
    this.lensing.uniforms.uTime.value = t
    this.lensFlare.uniforms.uTime.value = t
  }

  // Per-system color grade applied to the composite pass (docs/02 section 13).
  applyGrade(g: {
    exposure: number
    saturation: number
    contrast: number
    vignette: number
    chroma: number
    grain: number
    lift: number
    gain: number
    tint: number
  }): void {
    const u = this.composite.uniforms
    u.uExposure.value = g.exposure
    u.uSaturation.value = g.saturation
    u.uContrast.value = g.contrast
    u.uVignette.value = g.vignette
    u.uChroma.value = g.chroma
    u.uGrain.value = g.grain
    ;(u.uLift.value as Color).set(g.lift)
    ;(u.uGain.value as Color).set(g.gain)
    ;(u.uTint.value as Color).set(g.tint)
  }

  // transient chromatic-aberration spike (boost / damage); composite multiplies it
  setChroma(mul: number): void {
    this.composite.uniforms.uChroma.value = mul
  }

  setSize(width: number, height: number): void {
    this.size.set(width, height)
    this.composer.setSize(width, height)
    this.bloom.setSize(width, height)
    const pr = this.renderer.getPixelRatio()
    this.streak.uniforms.uTexel.value.set(1 / (width * pr), 1 / (height * pr))
    this.lensFlare.uniforms.uResolution.value.set(width * pr, height * pr)
    this.composite.uniforms.uResolution.value.set(width * pr, height * pr)
    this.fxaa.material.uniforms.resolution.value.set(1 / (width * pr), 1 / (height * pr))
  }

  render(): void {
    this.composer.render()
  }
}
