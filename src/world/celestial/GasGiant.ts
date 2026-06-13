import {
  AdditiveBlending,
  BackSide,
  Camera,
  Color,
  DoubleSide,
  Group,
  Mesh,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three'
import { GLSL_NOISE } from '../../shaders/noise'

// The hero gas giant (docs/04 sections 4 + 5): a banded plasma sphere whose
// latitude bands blend three palette colors, warp their boundaries with
// domain-warped fbm and scroll at different speeds, plus one slowly-drifting
// vortex storm. A fresnel atmosphere shell approximates Rayleigh (cool forward)
// + Mie (warm forward-scatter near the back-lit limb). A flat self-shadowing
// ring disk in the equatorial plane has procedural radial banding, back/front
// scatter, the planet's shadow cast across it, and casts its own soft shadow
// band back onto the planet. All animated by uTime; tilted a few degrees so the
// rings read in 3D. Opaque planet, additive atmosphere, transparent rings.

export interface GasGiantOptions {
  radius?: number
  position?: Vector3
  bandColorA?: number
  bandColorB?: number
  bandColorC?: number
  atmoColor?: number
  ringColor?: number
  ringInner?: number
  ringOuter?: number
  sunDir?: Vector3
  seed?: number
}

export class GasGiant {
  readonly group = new Group()
  private readonly worldPosition = new Vector3()
  private readonly spin = new Group()
  private readonly tilt = new Group()
  private readonly planetMat: ShaderMaterial
  private readonly atmoMat: ShaderMaterial
  private readonly ringMat: ShaderMaterial
  private readonly planet: Mesh
  private readonly atmosphere: Mesh
  private readonly rings: Mesh
  private readonly sunDir: Vector3
  private readonly radius: number
  private readonly ringTiltDeg = 8

  constructor(opts: GasGiantOptions = {}) {
    const radius = (this.radius = opts.radius ?? 520)
    const bandA = new Color(opts.bandColorA ?? 0xd8b48a)
    const bandB = new Color(opts.bandColorB ?? 0x9a6a44)
    const bandC = new Color(opts.bandColorC ?? 0xf2e2c4)
    const atmo = new Color(opts.atmoColor ?? 0x7fb4ff)
    const ring = new Color(opts.ringColor ?? 0xcdbfa6)
    const ringInner = (opts.ringInner ?? 1.35) * radius
    const ringOuter = (opts.ringOuter ?? 2.3) * radius
    const seed = opts.seed ?? 0
    this.sunDir = (opts.sunDir ?? new Vector3(1, 0.2, 0.4)).clone().normalize()

    // ---- banded atmosphere sphere ----
    // The ring shadow is approximated in the planet shader: the ring plane is
    // the equatorial plane (local XZ before tilt), so a fragment is occluded
    // when the sun ray from it crosses that plane within the ring annulus.
    this.planetMat = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBandA: { value: bandA },
        uBandB: { value: bandB },
        uBandC: { value: bandC },
        uAtmo: { value: atmo },
        uSunDir: { value: this.sunDir.clone() },
        uSeed: { value: seed },
        uRingInner: { value: opts.ringInner ?? 1.35 },
        uRingOuter: { value: opts.ringOuter ?? 2.3 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vPos; varying vec3 vNormal; varying vec3 vView;
        void main(){
          vPos = position;
          vNormal = normalize(normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vView = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader:
        GLSL_NOISE +
        /* glsl */ `
        varying vec3 vPos; varying vec3 vNormal; varying vec3 vView;
        uniform float uTime, uSeed, uRingInner, uRingOuter;
        uniform vec3 uBandA, uBandB, uBandC, uAtmo, uSunDir;

        // sample the banded field at a unit-sphere point, scrolling bands at
        // different speeds in longitude and warping their latitude boundaries.
        float bandField(vec3 n, float t, out float lat){
          float lon = atan(n.z, n.x);
          lat = n.y;
          // domain-warp the latitude so band edges swirl/curl
          vec3 wp = vec3(lon*1.2, lat*5.0, uSeed);
          float warp = warpFbm(wp + vec3(t*0.04, t*0.02, 0.0), 2.2);
          float l = lat + warp * 0.10;
          // stacked latitude bands; high frequency near equator
          float bands = sin(l * 16.0 + warp * 1.4);
          // per-band longitudinal scroll (alternating direction) for flow
          float flow = fbm(vec3(lon*2.5 + t*0.18*sign(bands), l*7.0, uSeed+3.0));
          return bands * 0.55 + flow * 0.45;
        }

        void main(){
          vec3 n = normalize(vPos);
          float t = uTime;
          float lat;
          float b = bandField(n, t, lat);
          float bn = b * 0.5 + 0.5;

          // blend three palette colors by band value + a slow color field
          float tone = fbm(n * 2.2 + vec3(0.0, t*0.05, uSeed)) * 0.5 + 0.5;
          vec3 col = mix(uBandB, uBandA, smoothstep(0.2, 0.8, bn));
          col = mix(col, uBandC, smoothstep(0.7, 1.0, bn) * (0.5 + 0.5*tone));
          // subtle inter-band turbulence streaks
          float streak = ridged(n * vec3(3.0, 14.0, 3.0) + vec3(t*0.12, 0.0, 0.0));
          col *= 0.82 + 0.28 * streak;

          // one large slow vortex storm: an offset oval region with swirling noise
          vec3 stormCenter = normalize(vec3(0.55, -0.32, 0.78));
          // rotate the storm slowly around the axis over time
          float sa = t * 0.012;
          mat2 sr = rot2(sa);
          vec3 sc = stormCenter; sc.xz = sr * sc.xz;
          // oval falloff (wider in longitude than latitude)
          vec3 dN = n - sc;
          float oval = length(vec3(dN.x*0.7, dN.y*1.6, dN.z*0.7));
          float storm = smoothstep(0.42, 0.0, oval);
          if(storm > 0.001){
            // swirl coordinates around the storm center for the eye
            float ang = atan(dN.y, dN.x) + (0.5 - oval) * 6.0 + t*0.25;
            float swirl = fbm(vec3(cos(ang), sin(ang), oval*4.0) * 3.0 + uSeed);
            vec3 stormCol = mix(uBandC, vec3(1.0,0.86,0.7), swirl);
            col = mix(col, stormCol * (0.8 + 0.5*swirl), storm * 0.9);
          }

          // ---- day/night terminator from sunDir, soft colored edge ----
          float ndl = dot(n, normalize(uSunDir));
          float day = smoothstep(-0.12, 0.18, ndl);
          // warm-tinted soft terminator glow on the lit edge
          float term = smoothstep(0.0, 0.28, ndl) * smoothstep(0.42, 0.06, ndl);
          col *= mix(0.06, 1.0, day);
          col += uAtmo * 0.0;                 // (atmosphere handled in its shell)
          col += vec3(1.0, 0.6, 0.35) * term * 0.18 * day;

          // ---- ring shadow band cast onto the planet ----
          // ring plane = equatorial (local XZ). March the sun ray from this
          // point; if it crosses y=0 within the ring annulus, it's shadowed.
          vec3 sd = normalize(uSunDir);
          if(abs(sd.y) > 1e-3){
            float k = -n.y / sd.y;            // distance to y=0 plane along sun ray
            if(k > 0.0){                       // plane is toward the sun
              vec3 hit = n + sd * k;           // hit point in unit-radius space
              float rr = length(hit.xz);       // radius in planet-radii units
              if(rr > uRingInner && rr < uRingOuter){
                // soft-edged shadow with a little density noise so it shimmers
                float dens = 0.55 + 0.45 * fbm(vec3(rr*9.0, 0.0, uTime*0.03));
                float edge = smoothstep(uRingInner, uRingInner+0.06, rr)
                           * smoothstep(uRingOuter, uRingOuter-0.18, rr);
                col *= 1.0 - 0.6 * dens * edge * day;
              }
            }
          }

          // limb darkening toward the silhouette for a rounded read
          float limb = mix(0.5, 1.1, pow(max(dot(vNormal, vView), 0.0), 0.5));
          col *= limb;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    this.planet = new Mesh(new SphereGeometry(radius, 128, 96), this.planetMat)

    // ---- atmospheric scattering rim (fresnel halo shell, additive) ----
    this.atmoMat = new ShaderMaterial({
      side: BackSide,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uAtmo: { value: atmo },
        uSunDir: { value: this.sunDir.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalW; varying vec3 vView; varying vec3 vPos;
        void main(){
          vPos = position;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vView = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vNormalW; varying vec3 vView; varying vec3 vPos;
        uniform float uTime; uniform vec3 uAtmo, uSunDir;
        void main(){
          vec3 nrm = normalize(vNormalW);
          float fres = pow(1.0 - max(dot(nrm, vView), 0.0), 3.0);
          vec3 sd = normalize(uSunDir);
          float ndl = dot(nrm, sd);

          // Rayleigh: cool day-side haze, present on the lit hemisphere
          float rayleigh = smoothstep(-0.1, 0.6, ndl);
          vec3 cool = uAtmo;

          // Mie forward-scatter: a bright warm crescent on the back-lit limb,
          // where the sun is just behind the planet's edge.
          float backlit = smoothstep(0.0, -0.55, ndl);     // dark side of limb
          float crescent = smoothstep(0.55, 1.0, fres) * backlit;
          vec3 warm = mix(uAtmo, vec3(1.0, 0.7, 0.45), 0.85);

          float pulse = 0.92 + 0.08 * sin(uTime * 0.5);
          float aRay = fres * rayleigh;
          float aMie = crescent * 1.6;
          vec3 col = cool * aRay * 0.9 + warm * aMie;
          float a = (aRay * 0.8 + aMie) * pulse;
          gl_FragColor = vec4(col * pulse, a);
        }
      `,
    })
    this.atmosphere = new Mesh(new SphereGeometry(radius * 1.035, 96, 64), this.atmoMat)
    this.atmosphere.renderOrder = 2

    // ---- self-shadowing ring system (flat disk in equatorial plane) ----
    this.ringMat = new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: ring },
        uSunDir: { value: this.sunDir.clone() },
        uInner: { value: ringInner },
        uOuter: { value: ringOuter },
        uPlanetR: { value: radius },
        uSeed: { value: seed },
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocal; varying vec3 vView; varying vec3 vWorld;
        void main(){
          vLocal = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          vView = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader:
        GLSL_NOISE +
        /* glsl */ `
        varying vec3 vLocal; varying vec3 vView; varying vec3 vWorld;
        uniform float uTime, uInner, uOuter, uPlanetR, uSeed;
        uniform vec3 uColor, uSunDir;
        void main(){
          // ring geometry lies in local XY; radius from center.
          float r = length(vLocal.xy);
          float span = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);

          // procedural radial banding: density variation + carved gaps
          float coarse = fbm(vec3(span * 22.0, uSeed, 0.0)) * 0.5 + 0.5;
          float fine = ridged(vec3(span * 90.0, uSeed + 5.0, 0.0));
          float dens = coarse * 0.7 + fine * 0.35;
          // a few sharp Cassini-style gaps
          dens *= smoothstep(0.012, 0.05, abs(span - 0.34));
          dens *= smoothstep(0.010, 0.04, abs(span - 0.62));
          dens *= smoothstep(0.008, 0.03, abs(span - 0.82));
          // fade the very inner / outer edges
          dens *= smoothstep(0.0, 0.04, span) * smoothstep(1.0, 0.92, span);
          dens = clamp(dens, 0.0, 1.0);

          // ---- planet shadow cast across the rings ----
          // the planet is a sphere of radius uPlanetR at local origin; a ring
          // point is shadowed when the sun ray from it passes through the sphere.
          vec3 sd = normalize(uSunDir);
          // local ring point in planet-radii space (z=0 in ring plane)
          vec3 ro = vec3(vLocal.xy, 0.0);
          // closest approach of ray (ro + sd*s) to the origin, s >= 0 toward sun
          float s = dot(-ro, sd);
          float shadow = 1.0;
          if(s > 0.0){
            vec3 closest = ro + sd * s;
            float d = length(closest);
            // soft penumbra around the planet silhouette
            shadow = smoothstep(uPlanetR * 0.96, uPlanetR * 1.10, d);
            shadow = mix(0.12, 1.0, shadow);
          }

          // ---- back-lit forward scatter vs dimmer front-lit ----
          vec3 vd = normalize(vView);
          // view alignment with the sun (looking toward the sun through the ring)
          float toward = max(dot(vd, sd), 0.0);
          float forward = pow(toward, 3.0);          // bright when back-lit
          float ambient = 0.35;
          float lit = ambient + forward * 1.5 + (1.0 - forward) * 0.25;

          // gentle temporal shimmer of fine particles
          float shimmer = 0.92 + 0.08 * fbm(vec3(span * 60.0, uTime * 0.25, uSeed));

          vec3 col = uColor * lit * shimmer;
          // forward-scatter warms the color slightly
          col = mix(col, col * vec3(1.1, 1.0, 0.85), forward * 0.5);
          float alpha = dens * shadow * (0.55 + 0.5 * lit) * shimmer;
          alpha = clamp(alpha, 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
    // RingGeometry lies in the XY plane; lay it flat into the equatorial (XZ)
    // plane by rotating -90deg about X, then the tilt group adds the drama.
    const ringGeo = new RingGeometry(ringInner, ringOuter, 256, 8)
    this.rings = new Mesh(ringGeo, this.ringMat)
    this.rings.rotation.x = -Math.PI / 2
    this.rings.renderOrder = 1

    // ---- assemble hierarchy ----
    // tilt -> spin -> planet/atmosphere (spin axis), rings ride the tilt.
    this.spin.add(this.planet)
    this.spin.add(this.atmosphere)
    this.tilt.add(this.spin)
    this.tilt.add(this.rings)
    this.tilt.rotation.z = (this.ringTiltDeg * Math.PI) / 180
    this.tilt.rotation.x = (this.ringTiltDeg * 0.4 * Math.PI) / 180
    this.group.add(this.tilt)

    if (opts.position) this.group.position.copy(opts.position)
  }

  setPosition(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z)
  }

  setSunDir(dir: Vector3): void {
    this.sunDir.copy(dir).normalize()
    this.planetMat.uniforms.uSunDir.value.copy(this.sunDir)
    this.atmoMat.uniforms.uSunDir.value.copy(this.sunDir)
    this.ringMat.uniforms.uSunDir.value.copy(this.sunDir)
  }

  update(elapsed: number, _camera: Camera): void {
    this.planetMat.uniforms.uTime.value = elapsed
    this.atmoMat.uniforms.uTime.value = elapsed
    this.ringMat.uniforms.uTime.value = elapsed
    // slow axial spin of the planet body (rings stay on the tilt frame)
    this.spin.rotation.y = elapsed * 0.02
    this.group.getWorldPosition(this.worldPosition)
  }

  dispose(): void {
    this.planet.geometry.dispose()
    this.atmosphere.geometry.dispose()
    this.rings.geometry.dispose()
    this.planetMat.dispose()
    this.atmoMat.dispose()
    this.ringMat.dispose()
  }
}
