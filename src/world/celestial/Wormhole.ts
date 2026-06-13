import {
  AdditiveBlending,
  BackSide,
  Camera,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from 'three'
import { GLSL_NOISE } from '../../shaders/noise'

// The wormhole: an open-ended cylinder seen from the INSIDE (BackSide) whose
// inner walls run stretched, domain-warped noise scrolling fast toward the
// vanishing point on cylindrical UVs (longitude scrolls, angle swirls), ramped
// from cool mouth walls to a hot bright pull-point; plus a fresnel/additive
// event-horizon disc and a shimmering rim ring so it reads as a luminous portal
// from afar (docs/04 section 7). Additive, HDR, depthWrite off. setIntensity()
// drives brightness/flow/swirl from a calm idle glow to a blinding active warp;
// the game owns the camera dolly + FOV ramp + white-out, this only intensifies.

export interface WormholeOptions {
  radius?: number // mouth radius, default 90
  length?: number // tunnel depth, default 1400
  colorA?: number // hex, hot core
  colorB?: number // hex, cool walls
  position?: Vector3
  seed?: number
}

export class Wormhole {
  readonly group = new Group()
  readonly worldPosition = new Vector3()
  private readonly tunnelMat: ShaderMaterial
  private readonly discMat: ShaderMaterial
  private readonly ringMat: ShaderMaterial
  private readonly ring: Mesh
  private readonly disc: Mesh
  private intensity = 0.3

  constructor(opts: WormholeOptions = {}) {
    const radius = opts.radius ?? 90
    const length = opts.length ?? 1400
    const hot = new Color(opts.colorA ?? 0x9fe8ff)
    const cool = new Color(opts.colorB ?? 0x3a4cff)
    const seed = opts.seed ?? 0

    // ---- tunnel walls (flowing stretched noise, cool->hot toward the pull) ----
    this.tunnelMat = new ShaderMaterial({
      side: BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uHot: { value: hot },
        uCool: { value: cool },
        uIntensity: { value: this.intensity },
        uSeed: { value: seed },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;     // x = angle (0..1), y = longitude (0 mouth .. 1 deep)
        varying float vAxial; // 0 at near mouth .. 1 at far vanishing point
        void main(){
          vUv = uv;
          // cylinder built along +Y then rotated to -Z: depth runs along uv.y.
          vAxial = 1.0 - uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader:
        GLSL_NOISE +
        /* glsl */ `
        varying vec2 vUv; varying float vAxial;
        uniform float uTime, uIntensity, uSeed; uniform vec3 uHot, uCool;
        void main(){
          float ang = vUv.x;            // 0..1 around the bore
          float depth = vAxial;         // 0 mouth .. 1 deep
          float t = uTime;
          float spd = 0.7 + uIntensity * 2.6;   // flow accelerates when active
          float swirl = uTime * (0.25 + uIntensity * 1.1);

          // wrap the angular coord onto a circle so noise is seamless around the bore,
          // and swirl it; the longitudinal coord is heavily stretched and scrolls fast
          // toward the vanishing point (depth grows -> pulled inward).
          float a = ang * 6.2831853 + swirl;
          vec2 ring = vec2(cos(a), sin(a)) * (1.2 + depth * 0.8);
          float flow = depth * 7.0 - t * spd;   // stretched longitudinal streaks
          vec3 p = vec3(ring, flow) + uSeed;

          // domain-warped, anisotropic fbm: stretch along the flow axis so the
          // texture reads as long light streaks racing toward the center.
          vec3 ps = vec3(p.xy * 1.6, p.z * 0.35);
          float warp = warpFbm(ps * 0.9, 2.0);
          float streaks = fbm6(ps + warp * 1.1 + vec3(0.0, 0.0, -t * spd * 0.4));
          streaks = streaks * 0.5 + 0.5;
          float fine = ridged(vec3(ring * 3.0, flow * 0.8) + warp);

          float energy = clamp(streaks * 0.85 + fine * 0.4, 0.0, 1.0);
          energy = pow(energy, 1.4);

          // color ramp: cool walls near the mouth, hot bright toward the deep pull.
          vec3 col = mix(uCool, uHot, smoothstep(0.1, 0.95, depth));
          col += uHot * pow(depth, 3.0) * 0.9;        // glowing pull-point bloom
          col = mix(col, uHot, pow(max(energy - 0.55, 0.0) * 2.2, 1.5)); // hot ridges

          // brighten toward the vanishing point so the center reads as a pull.
          float pull = mix(0.35, 1.6, pow(depth, 1.3));
          // fade the very near lip so the mouth opening stays soft, not a hard rim.
          float lip = smoothstep(0.0, 0.18, depth);
          float pulse = 0.85 + 0.15 * sin(t * (1.2 + uIntensity * 2.0) + depth * 9.0);

          float a2 = energy * pull * lip * pulse;
          gl_FragColor = vec4(col * a2 * uIntensity * 3.2, a2);
        }
      `,
    })
    const tunnelGeo = new CylinderGeometry(radius, radius, length, 96, 64, true)
    // cylinder axis is +Y by default; rotate so the bore runs along -Z and push
    // it back so the near mouth sits at the group origin (player approaches +Z).
    tunnelGeo.rotateX(Math.PI / 2)
    tunnelGeo.translate(0, 0, -length / 2)
    const tunnel = new Mesh(tunnelGeo, this.tunnelMat)
    tunnel.frustumCulled = false
    this.group.add(tunnel)

    // ---- event-horizon disc (swirling additive maw at the mouth) ----
    this.discMat = new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uHot: { value: hot },
        uCool: { value: cool },
        uIntensity: { value: this.intensity },
        uSeed: { value: seed },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader:
        GLSL_NOISE +
        /* glsl */ `
        varying vec2 vUv;
        uniform float uTime, uIntensity, uSeed; uniform vec3 uHot, uCool;
        void main(){
          vec2 d = vUv - 0.5;
          float r = length(d) * 2.0;          // 0 center .. 1 rim
          if(r > 1.0) discard;
          float ang = atan(d.y, d.x);
          float t = uTime;
          float swirl = t * (0.4 + uIntensity * 1.4);

          // logarithmic-spiral coordinate: arms wind into the center.
          vec3 p = vec3(cos(ang + swirl) * r, sin(ang + swirl) * r, -log(r + 0.05) * 1.5) * 2.4 + uSeed;
          float warp = warpFbm(p * 1.1, 1.8);
          float swirlField = fbm6(p + warp - vec3(0.0, 0.0, t * (0.6 + uIntensity)));
          swirlField = swirlField * 0.5 + 0.5;

          // hot bright core, cool spiralled arms, soft falloff to the rim.
          vec3 col = mix(uCool, uHot, smoothstep(0.2, 0.95, 1.0 - r));
          col += uHot * pow(max(1.0 - r * 1.4, 0.0), 5.0) * 1.4;  // blown-out eye
          float arms = swirlField * smoothstep(1.0, 0.15, r);
          float core = pow(max(1.0 - r, 0.0), 2.2);
          float a = (core * 0.8 + arms * 0.9) * (0.9 + 0.1 * sin(t * 1.5));
          gl_FragColor = vec4(col * a * uIntensity * 2.4, a);
        }
      `,
    })
    this.disc = new Mesh(new RingGeometry(0.0, radius * 1.04, 128, 1), this.discMat)
    this.disc.position.z = -2 // a hair inside the mouth so it sits behind the rim
    this.disc.renderOrder = -3
    this.group.add(this.disc)

    // ---- rim ring (fresnel shimmer outlining the portal from a distance) ----
    this.ringMat = new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uHot: { value: hot },
        uCool: { value: cool },
        uIntensity: { value: this.intensity },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime, uIntensity; uniform vec3 uHot, uCool;
        void main(){
          // RingGeometry uv.y runs 0 (inner edge) .. 1 (outer edge).
          float band = vUv.y;
          float t = uTime;
          // a thin glowing edge with a soft inner falloff, shimmering around the bore.
          float edge = pow(smoothstep(0.0, 0.5, band) * smoothstep(1.0, 0.45, band), 0.8);
          float shimmer = 0.7 + 0.3 * sin(vUv.x * 62.83 + t * (2.0 + uIntensity * 3.0));
          float pulse = 0.85 + 0.15 * sin(t * 1.1);
          vec3 col = mix(uHot, uCool, band);
          float a = edge * shimmer * pulse;
          gl_FragColor = vec4(col * a * uIntensity * 3.0, a);
        }
      `,
    })
    this.ring = new Mesh(new RingGeometry(radius * 0.98, radius * 1.22, 160, 1), this.ringMat)
    this.ring.renderOrder = -2
    this.group.add(this.ring)

    if (opts.position) this.group.position.copy(opts.position)
  }

  setPosition(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z)
  }

  // 0 idle .. 1 fully active; scales brightness, flow speed, and swirl.
  setIntensity(v: number): void {
    this.intensity = Math.max(0, Math.min(1, v))
  }

  update(elapsed: number, camera: Camera): void {
    this.tunnelMat.uniforms.uTime.value = elapsed
    this.discMat.uniforms.uTime.value = elapsed
    this.ringMat.uniforms.uTime.value = elapsed
    this.tunnelMat.uniforms.uIntensity.value = this.intensity
    this.discMat.uniforms.uIntensity.value = this.intensity
    this.ringMat.uniforms.uIntensity.value = this.intensity

    // slow swirl of the whole portal about its bore axis (-Z) for ambient motion.
    this.group.rotateZ(0.04 * (0.5 + this.intensity))

    // face the flat portal elements roughly toward the camera so the maw and rim
    // read as a luminous disc from any approach, without spinning the tunnel.
    const localCam = this.group.worldToLocal(camera.getWorldPosition(_tmp))
    const faceZ = localCam.z >= 0 ? 0 : Math.PI
    this.disc.rotation.y = faceZ
    this.ring.rotation.y = faceZ

    this.group.getWorldPosition(this.worldPosition)
  }

  dispose(): void {
    this.tunnelMat.dispose()
    this.discMat.dispose()
    this.ringMat.dispose()
    this.disc.geometry.dispose()
    this.ring.geometry.dispose()
    this.group.traverse((obj) => {
      if (obj instanceof Mesh) obj.geometry.dispose()
    })
  }
}

const _tmp = new Vector3()
