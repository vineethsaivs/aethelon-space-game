import {
  AdditiveBlending,
  Color,
  ConeGeometry,
  Group,
  Mesh,
  ShaderMaterial,
} from 'three'

// A stretched additive engine plume: a tapered cone with a hot-core-to-transparent
// ramp, turbulent longitudinal flicker, and a boost afterburner diamond-shock
// pattern. Length and brightness are throttle/boost driven (docs/04 section 11).
// Two nested cones (bright core + soft halo) read as volume from any angle.

function makePlume(color: Color, halo: boolean): { mesh: Mesh; mat: ShaderMaterial } {
  // unit cone: base at z=0, apex toward -z; scale.z sets length at runtime
  const geo = new ConeGeometry(0.5, 1, halo ? 18 : 14, 1, true)
  geo.translate(0, 0.5, 0)
  geo.rotateX(-Math.PI / 2)
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: color.clone() },
      uHot: { value: new Color(0xdff2ff) },
      uIntensity: { value: 1 },
      uBoost: { value: 0 },
      uHalo: { value: halo ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying float vT; varying vec2 vR;
      void main(){
        vT = -position.z;          // 0 at nozzle, 1 at tail
        vR = position.xy * 2.0;    // radial coord for soft edge
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vT; varying vec2 vR;
      uniform float uTime, uIntensity, uBoost, uHalo; uniform vec3 uColor, uHot;
      void main(){
        float t = clamp(vT, 0.0, 1.0);
        float radial = 1.0 - clamp(length(vR), 0.0, 1.0);
        // taper + flicker along the length
        float flick = 0.85 + 0.15*sin(uTime*55.0 - t*30.0);
        float body = pow(1.0 - t, 1.6) * radial * flick;
        // afterburner diamonds on boost
        float diamond = uBoost * pow(max(sin(t*40.0 - uTime*30.0),0.0), 6.0) * radial;
        vec3 col = mix(uColor, uHot, pow(1.0 - t, 2.2));
        float a = body + diamond * 0.6;
        if(uHalo > 0.5){ a *= 0.5; col *= 0.8; }
        gl_FragColor = vec4(col * uIntensity * (1.0 + uBoost*0.8), a);
      }
    `,
  })
  return { mesh: new Mesh(geo, mat), mat }
}

export class EngineTrail {
  readonly group = new Group()
  private readonly coreMat: ShaderMaterial
  private readonly haloMat: ShaderMaterial
  private readonly core: Mesh
  private readonly halo: Mesh
  private len = 0
  private width = 0
  private bright = 0

  constructor(color = new Color(0x66ddff), private readonly baseWidth = 1.1) {
    const core = makePlume(color, false)
    const halo = makePlume(color.clone().multiplyScalar(0.7), true)
    this.core = core.mesh
    this.coreMat = core.mat
    this.halo = halo.mesh
    this.haloMat = halo.mat
    this.group.add(this.halo)
    this.group.add(this.core)
  }

  // throttle 0..1, boost 0..1
  set(throttle: number, boost: number, dt: number): void {
    const targetLen = (3.5 + throttle * 9 + boost * 14) * (0.6 + throttle * 0.6)
    const targetWidth = this.baseWidth * (0.7 + throttle * 0.5 + boost * 0.5)
    const targetBright = 0.6 + throttle * 1.8 + boost * 3.2
    const k = 1 - Math.exp(-12 * dt)
    this.len += (targetLen - this.len) * k
    this.width += (targetWidth - this.width) * k
    this.bright += (targetBright - this.bright) * k
    this.core.scale.set(this.width, this.width, this.len)
    this.halo.scale.set(this.width * 2.1, this.width * 2.1, this.len * 1.15)
    this.coreMat.uniforms.uIntensity.value = this.bright
    this.haloMat.uniforms.uIntensity.value = this.bright * 0.6
    this.coreMat.uniforms.uBoost.value = boost
    this.haloMat.uniforms.uBoost.value = boost
  }

  update(elapsed: number): void {
    this.coreMat.uniforms.uTime.value = elapsed
    this.haloMat.uniforms.uTime.value = elapsed
  }

  setColor(c: Color): void {
    this.coreMat.uniforms.uColor.value.copy(c)
    this.haloMat.uniforms.uColor.value.copy(c).multiplyScalar(0.7)
  }
}
