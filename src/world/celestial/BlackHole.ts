import {
  AdditiveBlending,
  Camera,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three'
import { GLSL_NOISE } from '../../shaders/noise'

// The black hole: a perfect occluding event horizon, a differentially-rotating
// domain-warped accretion disk (hot inner edge, cool outer, Doppler brightness
// asymmetry, inflowing spiral streams), and a blinding HDR photon ring that
// feeds bloom hard (docs/04 section 6). The screen-space gravitational lensing
// is owned by PostFX.LensingShader; this module only exposes worldPosition plus
// suggested lensStrength/lensRadius for the game to push into setLensing(). The
// disk sits in a steep plane (~75deg from face-on) so we see it edge-ish, like
// the Interstellar reference. Deep blacks, controlled color, one screenshot frame.

export interface BlackHoleOptions {
  radius?: number // event-horizon radius, default 120
  position?: Vector3
  diskColorInner?: number // hot inner edge, hex (e.g. white-blue)
  diskColorOuter?: number // cool outer, hex
  diskOuter?: number // multiple of radius for disk outer edge, default 3.2
  seed?: number
}

export class BlackHole {
  readonly group = new Group()
  readonly worldPosition = new Vector3()
  readonly lensStrength: number
  readonly lensRadius: number

  private readonly horizonMat: MeshBasicMaterial
  private readonly diskMat: ShaderMaterial
  private readonly photonMat: ShaderMaterial
  private readonly horizonGeo: SphereGeometry
  private readonly diskGeo: RingGeometry
  private readonly photonGeo: RingGeometry
  private readonly photon: Mesh

  constructor(opts: BlackHoleOptions = {}) {
    const radius = opts.radius ?? 120
    const diskOuter = opts.diskOuter ?? 3.2
    const inner = new Color(opts.diskColorInner ?? 0xcfe4ff) // white-blue, hot
    const outer = new Color(opts.diskColorOuter ?? 0xff6a1e) // cool ember orange
    const seed = opts.seed ?? 0

    // Lensing hints for the post pass; scale gently with size so a bigger hole
    // bends a touch more of the frame. Kept inside sane clamps for the shader.
    this.lensStrength = Math.min(1.15, 0.9 * (1 + (radius - 120) / 1200))
    this.lensRadius = Math.min(0.26, 0.17 * (1 + (radius - 120) / 900))

    // ---- event horizon: a pure-black sphere that occludes the disk behind it.
    // Slightly under the inner disk edge so nothing pokes through. Depth write
    // on so the far half of the disk is correctly hidden.
    this.horizonMat = new MeshBasicMaterial({
      color: 0x000000,
      fog: false,
      side: DoubleSide,
    })
    this.horizonGeo = new SphereGeometry(radius, 64, 48)
    const horizon = new Mesh(this.horizonGeo, this.horizonMat)
    horizon.renderOrder = 0
    this.group.add(horizon)

    // ---- accretion disk: flat ring in a steeply tilted plane. RingGeometry
    // lies in XY by default; we tilt the whole disk group so it reads edge-ish.
    const tiltGroup = new Group()
    tiltGroup.rotation.x = Math.PI * 0.5 - 0.26 // ~75deg from face-on
    tiltGroup.rotation.z = 0.12 // a hair of roll for asymmetry
    this.group.add(tiltGroup)

    const diskInnerR = radius * 1.15
    const diskOuterR = radius * diskOuter
    this.diskMat = new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uInner: { value: inner },
        uOuter: { value: outer },
        uSeed: { value: seed },
        uInnerR: { value: diskInnerR },
        uOuterR: { value: diskOuterR },
        // approaching side (where the disk rotates toward camera) is brighter:
        // a unit direction in the disk's local plane.
        uDoppler: { value: new Vector3(1.0, 0.0, 0.0) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        varying vec3 vViewDir;
        void main(){
          vLocal = position; // RingGeometry positions: radius in the XY plane
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader:
        GLSL_NOISE +
        /* glsl */ `
        varying vec3 vLocal;
        varying vec3 vViewDir;
        uniform float uTime, uSeed, uInnerR, uOuterR;
        uniform vec3 uInner, uOuter, uDoppler;

        void main(){
          float r = length(vLocal.xy);
          float ang = atan(vLocal.y, vLocal.x);
          // normalized radial position 0 (inner) -> 1 (outer)
          float rn = clamp((r - uInnerR) / max(uOuterR - uInnerR, 1e-3), 0.0, 1.0);

          // DIFFERENTIAL ROTATION: inner orbits far faster (Keplerian-ish 1/r).
          float orbit = uTime * (2.6 / (rn * 2.4 + 0.18));

          // sample turbulence in a polar-unwrapped, rotating frame so streaks
          // shear with the orbit. Domain-warped fbm = roiling plasma.
          vec3 sp = vec3(cos(ang + orbit), sin(ang + orbit), rn * 5.0) * 2.2 + uSeed;
          float warp = warpFbm(sp * 1.3, 1.7);
          float turb = fbm6(sp * 2.6 + warp * 1.1);
          turb = turb * 0.5 + 0.5;

          // INFLOWING SPIRAL STREAMS drifting inward over time: a logarithmic
          // spiral coordinate that scrolls toward the horizon.
          float spiral = sin(ang * 3.0 - log(max(r, 1.0)) * 7.0 + uTime * 1.6);
          float streams = smoothstep(0.2, 0.95, spiral * 0.5 + 0.5);
          float ridges = ridged(sp * 3.4 - vec3(uTime * 0.5, 0.0, 0.0));

          // density: brightest near the inner edge, ragged outer falloff
          float dens = mix(1.0, 0.18, pow(rn, 1.35));
          dens *= 0.55 + 0.55 * turb;
          dens *= 0.7 + 0.5 * streams;
          dens += pow(max(ridges - 0.55, 0.0), 2.0) * 0.6;
          // crisp bright inner lip, soft fade at the very outer edge
          float innerLip = smoothstep(0.0, 0.05, rn);
          float outerFade = 1.0 - smoothstep(0.78, 1.0, rn);
          dens *= innerLip * outerFade;

          // COLOR RAMP inner(hot) -> outer(cool); inner edge runs hotter still.
          vec3 col = mix(uInner, uOuter, pow(rn, 0.8));
          float heat = pow(1.0 - rn, 2.2); // extra blow-out toward the center
          col += uInner * heat * 1.4;

          // DOPPLER asymmetry: the side rotating toward the camera (velocity
          // aligned with view) is beamed brighter + blue-shifted; the receding
          // side dims + reddens. Velocity is tangent to the orbit in-plane.
          vec3 tangent = normalize(vec3(-sin(ang), cos(ang), 0.0));
          float beam = dot(tangent, normalize(uDoppler));
          float doppler = 0.55 + 0.85 * (beam * 0.5 + 0.5); // 0.55 .. 1.4
          col *= doppler;
          col = mix(col, col.bgr * vec3(0.9, 1.0, 1.2), max(beam, 0.0) * 0.25);

          // subtle shimmer so it never reads static
          float shimmer = 0.9 + 0.1 * sin(uTime * 2.0 + ang * 6.0 + r * 0.04);

          // HDR brightness: push values well past 1 so bloom catches the disk
          float intensity = 2.6 * shimmer;
          vec3 outc = col * dens * intensity;

          float alpha = clamp(dens, 0.0, 1.0);
          if(alpha < 0.003){ discard; }
          gl_FragColor = vec4(outc, alpha);
        }
      `,
    })
    this.diskGeo = new RingGeometry(diskInnerR, diskOuterR, 256, 64)
    const disk = new Mesh(this.diskGeo, this.diskMat)
    disk.renderOrder = 2
    disk.frustumCulled = false
    tiltGroup.add(disk)

    // ---- photon ring: a razor-thin, white-hot band hugging the horizon. Faces
    // the camera as a billboarded ring shell around the sphere so it survives
    // the steep disk tilt and reads as the lensed photon sphere. Blinding HDR.
    this.photonMat = new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new Color(0xeaf2ff) }, // white, faintly blue
        uInnerR: { value: radius * 1.0 },
        uOuterR: { value: radius * 1.12 },
        uDoppler: { value: new Vector3(1.0, 0.0, 0.0) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        void main(){
          vLocal = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vLocal;
        uniform float uTime, uInnerR, uOuterR;
        uniform vec3 uColor, uDoppler;
        void main(){
          float r = length(vLocal.xy);
          float ang = atan(vLocal.y, vLocal.x);
          float mid = (uInnerR + uOuterR) * 0.5;
          float halfw = (uOuterR - uInnerR) * 0.5;
          // a sharp gaussian band centered on the ring radius
          float band = exp(-pow((r - mid) / max(halfw, 1e-3), 2.0) * 3.0);
          band = pow(band, 1.6);

          // doppler-bright crescent: the approaching arc glows hardest, exactly
          // like the Interstellar photon ring's bright tip.
          vec3 tangent = normalize(vec3(-sin(ang), cos(ang), 0.0));
          float beam = dot(tangent, normalize(uDoppler));
          float crescent = 0.6 + 0.7 * (beam * 0.5 + 0.5);

          float flicker = 0.92 + 0.08 * sin(uTime * 5.0 + ang * 9.0);
          float a = band * crescent * flicker;
          // extreme HDR so this is the brightest thing in frame -> bloom core
          vec3 col = uColor * a * 6.0;
          if(a < 0.004){ discard; }
          gl_FragColor = vec4(col, a);
        }
      `,
    })
    // Billboard ring built in XY; we orient it to the camera every frame.
    this.photonGeo = new RingGeometry(radius * 1.0, radius * 1.12, 200, 1)
    this.photon = new Mesh(this.photonGeo, this.photonMat)
    this.photon.renderOrder = 3
    this.photon.frustumCulled = false
    this.group.add(this.photon)

    if (opts.position) {
      this.group.position.copy(opts.position)
    }
  }

  setPosition(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z)
  }

  update(elapsed: number, camera: Camera): void {
    this.diskMat.uniforms.uTime.value = elapsed
    this.photonMat.uniforms.uTime.value = elapsed
    this.group.getWorldPosition(this.worldPosition)
    // Billboard the photon ring to face the camera so it always frames the
    // horizon, regardless of the disk's steep tilt.
    this.photon.quaternion.copy(camera.quaternion)
  }

  dispose(): void {
    this.horizonGeo.dispose()
    this.diskGeo.dispose()
    this.photonGeo.dispose()
    this.horizonMat.dispose()
    this.diskMat.dispose()
    this.photonMat.dispose()
  }
}
