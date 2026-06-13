import {
  BackSide,
  Color,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three'

// Procedural image-based lighting. Renders a small gradient sky with a bright
// star blob into a PMREM environment so the ship hull reflects the system's
// nebula colors and sits in the world (docs/02 section 1). One generate() per
// system load; cheap and disposed immediately.

export interface EnvOptions {
  top: number
  horizon: number
  bottom: number
  sunColor: number
  sunDir: Vector3
  sunIntensity?: number
}

export function generateEnvironment(renderer: WebGLRenderer, o: EnvOptions): Texture {
  const scene = new Scene()
  const mat = new ShaderMaterial({
    side: BackSide,
    uniforms: {
      uTop: { value: new Color(o.top) },
      uHorizon: { value: new Color(o.horizon) },
      uBottom: { value: new Color(o.bottom) },
      uSun: { value: new Color(o.sunColor).multiplyScalar(o.sunIntensity ?? 6) },
      uSunDir: { value: o.sunDir.clone().normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform vec3 uTop, uHorizon, uBottom, uSun, uSunDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 sky = h > 0.0 ? mix(uHorizon, uTop, pow(h, 0.6)) : mix(uHorizon, uBottom, pow(-h, 0.7));
        float s = max(dot(d, uSunDir), 0.0);
        sky += uSun * pow(s, 64.0);            // sharp sun disc
        sky += uSun * 0.12 * pow(s, 3.0);      // broad glow
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  })
  const dome = new Mesh(new SphereGeometry(10, 32, 16), mat)
  scene.add(dome)

  const pmrem = new PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const rt = pmrem.fromScene(scene, 0.0)
  const tex = rt.texture
  dome.geometry.dispose()
  mat.dispose()
  pmrem.dispose()
  return tex
}
