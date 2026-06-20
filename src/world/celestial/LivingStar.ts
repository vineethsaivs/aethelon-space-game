import {
  AdditiveBlending,
  BackSide,
  Camera,
  Color,
  FrontSide,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three'
import { GLSL_NOISE } from '../../shaders/noise'

// The living star: the hopeful, blue-white opposite of the dying red giant and
// the emotional climax of the run. A pristine plasma surface (domain-warped fbm
// granulation on a hot white-blue ramp, limb darkening computed in the vertex
// stage), a vivid breathing corona shell with noise-driven rim flares and
// looping prominence pulses, and a brilliant billboarded halo with a sharp
// starburst cross that feeds bloom hard. HDR, deep blacks, restraint.

export interface LivingStarOptions {
  color?: number
  radius?: number
  intensity?: number
}

export class LivingStar {
  readonly group = new Group()
  readonly worldPosition = new Vector3()
  private readonly surfaceMat: ShaderMaterial
  private readonly coronaMat: ShaderMaterial
  private readonly haloMat: ShaderMaterial
  private readonly surfaceGeo: SphereGeometry
  private readonly coronaGeo: SphereGeometry
  private readonly haloGeo: PlaneGeometry
  private readonly halo: Mesh
  private readonly radius: number

  constructor(opts: LivingStarOptions = {}) {
    const radius = (this.radius = opts.radius ?? 140)
    const core = new Color(opts.color ?? 0xbfe3ff)
    // a hotter near-white core and a cooler saturated blue for the ramp ends
    const hot = core.clone().lerp(new Color(0xffffff), 0.55)
    const cool = core.clone().lerp(new Color(0x3a78ff), 0.5)
    const intensity = opts.intensity ?? 3.6

    // ---- plasma surface (white-blue granulation, vertex-stage limb darkening) ----
    this.surfaceMat = new ShaderMaterial({
      side: FrontSide,
      uniforms: {
        uTime: { value: 0 },
        uHot: { value: hot },
        uCool: { value: cool },
        uIntensity: { value: intensity },
      },
      vertexShader: /* glsl */ `
        varying vec3 vPos; varying float vNdv;
        void main(){
          vPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec3 wn = normalize(mat3(modelMatrix) * normal);
          vNdv = max(dot(wn, normalize(cameraPosition - wp.xyz)), 0.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader:
        GLSL_NOISE +
        /* glsl */ `
        varying vec3 vPos; varying float vNdv;
        uniform float uTime, uIntensity; uniform vec3 uHot, uCool;
        void main(){
          vec3 p = normalize(vPos);
          float t = uTime * 0.14;
          // granulation: domain-warped fbm flowing over the surface
          float warp = warpFbm(p*3.2 + vec3(0.0,t,0.0), 1.9);
          float g = fbm6(p*6.5 + warp*1.25 + vec3(t*0.7));
          g = g*0.5 + 0.5;
          float cells = ridged(p*11.0 + warp - vec3(t*1.2,0.0,0.0));
          float h = clamp(g*0.72 + cells*0.42, 0.0, 1.0);
          // hot white-blue ramp: cool blue in the troughs, near-white at the peaks
          vec3 col = mix(uCool, uHot, pow(h, 1.3));
          // brilliant faculae: hot bright spots biased white
          col += uHot * pow(max(cells-0.52,0.0)*2.0, 2.0) * 1.1;
          // limb darkening from view (ndotv passed from the vertex stage)
          float limb = mix(0.4, 1.2, pow(vNdv, 0.5));
          gl_FragColor = vec4(col * uIntensity * limb, 1.0);
        }
      `,
    })
    this.surfaceGeo = new SphereGeometry(radius, 96, 64)
    this.group.add(new Mesh(this.surfaceGeo, this.surfaceMat))

    // ---- corona shell (fresnel rim, breathing, rim flares + prominence arcs) ----
    this.coronaMat = new ShaderMaterial({
      side: BackSide,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: core.clone().lerp(hot, 0.35) },
        uIntensity: { value: intensity * 0.7 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vView; varying vec3 vPos;
        void main(){
          vPos = position;
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader:
        GLSL_NOISE +
        /* glsl */ `
        varying vec3 vN; varying vec3 vView; varying vec3 vPos;
        uniform float uTime, uIntensity; uniform vec3 uColor;
        void main(){
          float fres = pow(1.0 - max(dot(vN, vView), 0.0), 2.2);
          vec3 p = normalize(vPos);
          // slow flowing rim flares
          float flare = fbm(p*4.5 + vec3(0.0, uTime*0.3, 0.0));
          // vivid breathing of the whole shell
          float breathe = 0.82 + 0.22*sin(uTime*0.5);
          // looping prominence arcs: a few bright bands that swell and fade on a
          // staggered timer, additive pulses riding the rim noise
          float prom = 0.0;
          for(int i=0;i<3;i++){
            float fi = float(i);
            float phase = fract(uTime*0.07 + fi*0.37);
            float life = sin(phase*3.14159265);                 // 0 -> 1 -> 0
            float band = fbm(p*6.0 + vec3(fi*11.3, -uTime*0.4, fi*4.1));
            prom += smoothstep(0.55, 0.92, band) * life;
          }
          float a = fres * (0.55 + 0.6*flare) * breathe;
          a += fres * prom * 0.9;
          gl_FragColor = vec4(uColor * uIntensity * a, a);
        }
      `,
    })
    this.coronaGeo = new SphereGeometry(radius * 1.4, 64, 48)
    this.group.add(new Mesh(this.coronaGeo, this.coronaMat))

    // ---- billboard halo (soft radial glow + sharp starburst cross, bloom feeder) ----
    this.haloMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: core.clone() },
        uIntensity: { value: intensity * 0.36 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform float uTime, uIntensity; uniform vec3 uColor;
        void main(){
          vec2 d = vUv - 0.5; float r = length(d) * 2.0;
          // soft radial glow with a tight hot core
          float glow = pow(max(1.0 - r, 0.0), 2.4);
          float core = pow(max(1.0 - r*1.55, 0.0), 6.5);
          float a = glow + core * 1.2;
          // sharp four-point starburst cross feeding bloom
          float burst = max(0.0, 1.0 - abs(d.y)*22.0) * max(0.0, 1.0 - r);
          burst += max(0.0, 1.0 - abs(d.x)*22.0) * max(0.0, 1.0 - r);
          a += burst * 0.55;
          // gentle alive shimmer
          a *= 0.93 + 0.07*sin(uTime*1.4);
          gl_FragColor = vec4(uColor * uIntensity * a, a);
        }
      `,
    })
    this.haloGeo = new PlaneGeometry(radius * 5.2, radius * 5.2)
    this.halo = new Mesh(this.haloGeo, this.haloMat)
    this.halo.renderOrder = -5
    this.group.add(this.halo)
  }

  setPosition(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z)
  }

  update(elapsed: number, camera: Camera): void {
    this.surfaceMat.uniforms.uTime.value = elapsed
    this.coronaMat.uniforms.uTime.value = elapsed
    this.haloMat.uniforms.uTime.value = elapsed
    this.group.getWorldPosition(this.worldPosition)
    // billboard the halo toward the camera
    this.halo.quaternion.copy(camera.quaternion)
  }

  get starRadius(): number {
    return this.radius
  }

  dispose(): void {
    this.surfaceGeo.dispose()
    this.coronaGeo.dispose()
    this.haloGeo.dispose()
    this.surfaceMat.dispose()
    this.coronaMat.dispose()
    this.haloMat.dispose()
  }
}
