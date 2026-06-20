import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three'
import { GLSL_NOISE } from '../../shaders/noise'

// The climax-system skydome: instead of fbm clouds this paints luminous VERTICAL
// CURTAINS of light, an aurora borealis cast across deep space (docs/04). The
// fragment works in object space along the view direction: an angular coordinate
// (atan2 of the horizontal components) gives the curtain phase, elevation (vDir.y)
// places a soft horizon band the ribbons rise from. Domain-warped fbm folds the
// angular coordinate so the curtains wave; a fast time-scrolled noise along
// elevation adds vertical shimmer, a slow drift sweeps them sideways. The 3 palette
// colors blend by phase + elevation; smoothstep carves DEEP BLACK between ribbons
// so the starfield reads through. Emissive, HDR, soft, hopeful, alive.

export interface AuroraNebulaOptions {
  colorA?: number
  colorB?: number
  colorC?: number
  brightness?: number
  seed?: number
}

export class AuroraNebula {
  readonly mesh: Mesh
  private readonly mat: ShaderMaterial

  constructor(opts: AuroraNebulaOptions = {}, radius = 6400) {
    this.mat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      depthTest: false,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new Color(opts.colorA ?? 0x2affa6) },
        uColorB: { value: new Color(opts.colorB ?? 0x9a6aff) },
        uColorC: { value: new Color(opts.colorC ?? 0xff7ad0) },
        uBrightness: { value: opts.brightness ?? 1.0 },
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
        uniform float uTime, uBrightness, uSeed;
        uniform vec3 uColorA, uColorB, uColorC;

        const float PI = 3.14159265359;

        void main(){
          vec3 d = normalize(vDir);
          float t = uTime;

          // angular coordinate around the horizon (the curtain runs along this) and
          // elevation toward zenith/nadir (the ribbon rises along this).
          float ang = atan(d.z, d.x);            // -PI..PI, wraps seamlessly
          float elev = d.y;                       // -1 at nadir, +1 at zenith

          // domain-warp the angular coordinate with fbm so the curtains wave and
          // fold rather than running as straight verticals. Slow horizontal drift.
          float drift = t * 0.018;
          vec3 wp = vec3(ang * 1.6 + drift, elev * 1.3, uSeed * 7.0);
          float warp = warpFbm(wp, 2.2);
          float phaseAng = ang * 3.0 + warp * 2.4 + drift * 2.0;

          // the curtain field: ridged noise gives sharp bright crests with dark
          // gaps between, exactly the look of folded sheets of light.
          float curtain = ridged(vec3(phaseAng, elev * 0.9 + uSeed, warp * 0.7));
          curtain = curtain * 0.5;
          // sharpen into discrete ribbons; smoothstep carves the deep black gaps.
          float ribbons = smoothstep(0.26, 0.86, curtain);

          // fast VERTICAL SHIMMER: high-frequency noise scrolling up the elevation
          // axis, the flickering dance along the height of a real aurora.
          float shimmer = fbm(vec3(phaseAng * 1.7, elev * 6.0 - t * 0.9, uSeed * 3.0));
          shimmer = shimmer * 0.5 + 0.5;
          ribbons *= 0.55 + 0.55 * shimmer;

          // wide aurora band: brightest in a belt but present across most of the sky
          // (the player flies in all directions in space), with a floor so the
          // curtains never vanish toward the zenith or nadir.
          float band = exp(-pow(elev * 1.05, 2.0)) * 0.7 + 0.3;
          float rise = smoothstep(-0.6, 0.5, elev);
          float horizon = band * (0.55 + 0.45 * rise);

          float density = ribbons * horizon;
          density = pow(saturatef(density), 1.0);
          if(density < 0.002){ gl_FragColor = vec4(0.0,0.0,0.0,1.0); return; }

          // blend the 3 aurora colors by curtain phase + elevation. Teal-green low,
          // violet mid, rose feathering the bright crests and upper tips.
          float phase = fract(phaseAng * 0.15 + warp * 0.08) ;
          vec3 col = mix(uColorA, uColorB, smoothstep(0.0, 0.7, phase));
          float top = smoothstep(0.0, 0.85, elev);
          col = mix(col, uColorC, top * 0.6);
          col += uColorC * pow(ribbons, 3.0) * 0.5;   // rose pop on the hot crests
          col += uColorA * shimmer * 0.06;             // faint green wash in the gaps

          // gentle breathing pulse so the whole sky feels alive.
          float pulse = 0.92 + 0.08 * sin(t * 0.3 + ang * 2.0);
          vec3 outc = col * density * uBrightness * pulse * 2.8;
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

  setPalette(a: number, b: number, c: number): void {
    this.mat.uniforms.uColorA.value.set(a)
    this.mat.uniforms.uColorB.value.set(b)
    this.mat.uniforms.uColorC.value.set(c)
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mat.dispose()
  }
}
