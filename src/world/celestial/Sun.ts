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

// The star: a domain-warped plasma surface (granulation + flowing cells, hot
// color ramp, limb darkening), a breathing fresnel corona shell, animated rim
// prominences, and a billboarded halo that blooms hard. Dying stars cool toward
// red and mottle (docs/04 section 3). Feeds god-rays + bloom. The system loader
// owns the actual key light; this is the visible body.

export interface SunOptions {
  color?: number
  coolColor?: number
  radius?: number
  dying?: boolean
  intensity?: number
}

export class Sun {
  readonly group = new Group()
  readonly worldPosition = new Vector3()
  private readonly surfaceMat: ShaderMaterial
  private readonly coronaMat: ShaderMaterial
  private readonly haloMat: ShaderMaterial
  private readonly halo: Mesh
  private readonly radius: number

  constructor(opts: SunOptions = {}) {
    const radius = (this.radius = opts.radius ?? 60)
    const hot = new Color(opts.color ?? 0xffd9a0)
    const cool = new Color(opts.coolColor ?? (opts.dying ? 0xff5a2a : 0xff8a3a))
    const intensity = opts.intensity ?? 3.2

    // ---- plasma surface ----
    this.surfaceMat = new ShaderMaterial({
      side: FrontSide,
      uniforms: {
        uTime: { value: 0 },
        uHot: { value: hot },
        uCool: { value: cool },
        uIntensity: { value: intensity },
        uDying: { value: opts.dying ? 1 : 0 },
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
        uniform float uTime, uIntensity, uDying; uniform vec3 uHot, uCool;
        void main(){
          vec3 p = normalize(vPos);
          float t = uTime * 0.12;
          // granulation: domain-warped fbm flowing over the surface
          float warp = warpFbm(p*3.0 + vec3(0.0,t,0.0), 1.8);
          float g = fbm6(p*6.0 + warp*1.2 + vec3(t*0.6));
          g = g*0.5 + 0.5;
          float cells = ridged(p*10.0 + warp - vec3(t*1.1,0.0,0.0));
          float h = clamp(g*0.7 + cells*0.4, 0.0, 1.0);
          // cooling mottle for dying stars
          h = mix(h, h*0.6 + 0.15, uDying * smoothstep(0.3,0.7, fbm(p*4.0+5.0)));
          vec3 col = mix(uCool, uHot, pow(h, 1.4));
          // bright spots (faculae)
          col += uHot * pow(max(cells-0.55,0.0)*2.0, 2.0) * 0.8;
          // limb darkening from view (computed in the vertex stage)
          float limb = mix(0.45, 1.15, pow(vNdv, 0.55));
          gl_FragColor = vec4(col * uIntensity * limb, 1.0);
        }
      `,
    })
    const surface = new Mesh(new SphereGeometry(radius, 96, 64), this.surfaceMat)
    this.group.add(surface)

    // ---- corona shell (fresnel rim, breathing, rim prominences) ----
    this.coronaMat = new ShaderMaterial({
      side: BackSide,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: hot.clone().lerp(cool, 0.4) },
        uIntensity: { value: intensity * 0.6 },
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
          float fres = pow(1.0 - max(dot(vN, vView), 0.0), 2.4);
          vec3 p = normalize(vPos);
          float flare = fbm(p*4.0 + vec3(0.0, uTime*0.25, 0.0));
          float breathe = 0.8 + 0.2*sin(uTime*0.6);
          float a = fres * (0.6 + 0.6*flare) * breathe;
          gl_FragColor = vec4(uColor * uIntensity * a, a);
        }
      `,
    })
    const corona = new Mesh(new SphereGeometry(radius * 1.35, 64, 48), this.coronaMat)
    this.group.add(corona)

    // ---- billboard halo (soft radial bloom feeder) ----
    this.haloMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: hot.clone() },
        uIntensity: { value: intensity * 0.3 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform float uTime, uIntensity; uniform vec3 uColor;
        void main(){
          vec2 d = vUv - 0.5; float r = length(d) * 2.0;
          float glow = pow(max(1.0 - r, 0.0), 2.6);
          float core = pow(max(1.0 - r*1.6, 0.0), 6.0);
          float a = glow + core;
          // subtle anamorphic cross
          float cross = max(0.0, 1.0 - abs(d.y)*18.0) * max(0.0,1.0-r) * 0.4;
          a += cross;
          a *= 0.92 + 0.08*sin(uTime*1.3);
          gl_FragColor = vec4(uColor * uIntensity * a, a);
        }
      `,
    })
    this.halo = new Mesh(new PlaneGeometry(radius * 5, radius * 5), this.haloMat)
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

  get sunRadius(): number {
    return this.radius
  }

  dispose(): void {
    this.surfaceMat.dispose()
    this.coronaMat.dispose()
    this.haloMat.dispose()
  }
}
