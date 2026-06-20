import {
  AdditiveBlending,
  Color,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three'

// A directional shield shell that overlays the ship (docs/04 section 8). A Fresnel
// rim glow is always faintly visible; on impact a hex-interference ripple expands
// from the hit point and fades. Up to MAXI concurrent impacts are tracked as local
// directions + ages. Color tracks shield health (cyan full -> red failing). The
// whole shell flashes brighter the more recently it was struck.
const MAXI = 5
const _local = new Vector3()

export class Shield {
  readonly mesh: Mesh
  private readonly mat: ShaderMaterial
  private readonly impactDir: Vector3[] = []
  private readonly impactAge: number[] = []
  private flash = 0

  constructor(radius: number, color = 0x49e7ff) {
    const impacts = new Array<number>(MAXI * 4).fill(0)
    this.mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new Color(color) },
        uImpacts: { value: impacts }, // xyz dir, w age (<0 = inactive)
        uFlash: { value: 0 },
        uHealth: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vView; varying vec3 vLocal;
        void main(){
          vLocal = normalize(position);
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vN; varying vec3 vView; varying vec3 vLocal;
        uniform float uTime, uFlash, uHealth; uniform vec3 uColor;
        uniform vec4 uImpacts[${MAXI}];
        void main(){
          float fres = pow(1.0 - max(dot(vN, vView), 0.0), 3.0);
          // cheap analytic hex-ish cells (no noise) for a faint shell texture
          vec3 a3 = abs(fract(vLocal * 9.0 + uTime * 0.05) - 0.5);
          float cell = max(a3.x, max(a3.y, a3.z));
          float base = fres * (0.05 + 0.06 * smoothstep(0.35, 0.5, cell));

          float ripple = 0.0;
          for(int i=0;i<${MAXI};i++){
            float age = uImpacts[i].w;
            if(age < 0.0) continue;
            vec3 dir = uImpacts[i].xyz;
            float ang = acos(clamp(dot(vLocal, dir), -1.0, 1.0));
            float wave = sin(ang*22.0 - age*26.0) * 0.5 + 0.5;
            float env = exp(-age*5.0) * exp(-ang*3.0) * smoothstep(2.2, 0.0, ang);
            ripple += wave * env;
          }
          vec3 hcol = mix(vec3(1.0,0.25,0.2), uColor, clamp(uHealth,0.0,1.0));
          float al = base*0.7 + ripple*0.8 + fres*uFlash*0.6;
          if(al < 0.004) discard;
          // keep the shell see-through so it never blocks the view of enemies
          gl_FragColor = vec4(hcol * (al*1.7), clamp(al, 0.0, 0.42));
        }
      `,
    })
    this.mesh = new Mesh(new SphereGeometry(radius, 32, 24), this.mat)
    this.mesh.renderOrder = 4
    this.mesh.visible = false
    for (let i = 0; i < MAXI; i++) {
      this.impactDir.push(new Vector3(0, 0, 0))
      this.impactAge.push(-1)
    }
  }

  // worldDir: direction from ship center to the hit, in WORLD space. shipQuat lets
  // us convert to the shell's local frame.
  registerImpact(localDir: Vector3): void {
    // find a free slot or the oldest
    let slot = 0
    let oldest = -1
    for (let i = 0; i < MAXI; i++) {
      if (this.impactAge[i] < 0) {
        slot = i
        break
      }
      if (this.impactAge[i] > oldest) {
        oldest = this.impactAge[i]
        slot = i
      }
    }
    this.impactDir[slot].copy(localDir).normalize()
    this.impactAge[slot] = 0
    this.flash = 1
    this.mesh.visible = true
  }

  setHealth(frac: number): void {
    this.mat.uniforms.uHealth.value = frac
  }

  update(dt: number, elapsed: number): void {
    this.mat.uniforms.uTime.value = elapsed
    this.flash = Math.max(0, this.flash - dt * 3)
    this.mat.uniforms.uFlash.value = this.flash
    const arr = this.mat.uniforms.uImpacts.value as number[]
    let anyActive = this.flash > 0.01
    for (let i = 0; i < MAXI; i++) {
      if (this.impactAge[i] >= 0) {
        this.impactAge[i] += dt
        if (this.impactAge[i] > 1.4) this.impactAge[i] = -1
        else anyActive = true
      }
      const d = this.impactDir[i]
      arr[i * 4] = d.x
      arr[i * 4 + 1] = d.y
      arr[i * 4 + 2] = d.z
      arr[i * 4 + 3] = this.impactAge[i]
    }
    if (!anyActive) this.mesh.visible = false
  }

  // helper: convert a world hit position to a local direction on the shell
  worldHitToLocal(worldHit: Vector3, center: Vector3, out: Vector3): Vector3 {
    return out.copy(worldHit).sub(center).normalize()
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mat.dispose()
  }

  get scratchLocal(): Vector3 {
    return _local
  }
}
