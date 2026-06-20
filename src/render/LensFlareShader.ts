import { Color, Vector2 } from 'three'

// Anamorphic lens flare, screen-space post pass (John Chapman technique, tasteful).
// No depth buffer needed. The host sets uLight to the brightest source's screen
// position each frame and ramps uIntensity (0 = off). We build a thresholded bright
// buffer from tDiffuse, then additively sum: (1) chromatic ghosts marched along the
// center->light vector with radial falloff, (2) a chroma-shifted halo ring, (3) a
// blue-tinted horizontal anamorphic streak through the light, (4) an angular
// starburst at the light. The whole flare is modulated by a static, screen-space
// procedural lens-dirt field (overlapping fbm smudges) so highlights smear across
// the lens. Output = scene.rgb + flare * uIntensity * uTint. Matches the
// ShaderPass-object pattern in PostFX.ts (GodRaysShader / StreakShader).

export const LensFlareShader = {
  uniforms: {
    tDiffuse: { value: null },
    uLight: { value: new Vector2(0.5, 0.5) }, // screen pos [0..1] of brightest source; host sets per frame
    uIntensity: { value: 0.0 }, // 0 = fully off
    uResolution: { value: new Vector2(1920, 1080) },
    uTime: { value: 0 },
    uTint: { value: new Color(0.7, 0.85, 1.0) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uLight, uResolution;
    uniform float uIntensity, uTime;
    uniform vec3 uTint;
    varying vec2 vUv;

    // ---- thresholded bright cores (keep emissive highlights only) ----------
    vec3 bright(vec2 uv){
      // clamp keeps wide ghosts from sampling off-screen mirror noise
      vec3 s = texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).rgb;
      return max(s - 0.6, 0.0);
    }
    // chroma-split bright sample: each channel pulled along the spread vector
    vec3 brightCA(vec2 uv, vec2 dir, float amt){
      vec3 c;
      c.r = bright(uv + dir * amt).r;
      c.g = bright(uv).g;
      c.b = bright(uv - dir * amt).b;
      return c;
    }

    // ---- static lens-dirt field (hash + fbm, screen space) -----------------
    float hash21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    float vnoise(vec2 p){
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }
    float fbm2(vec2 p){
      float v = 0.0, a = 0.5;
      for(int i = 0; i < 4; i++){ v += a * vnoise(p); p *= 2.07; a *= 0.5; }
      return v;
    }
    // a few overlapping smudgy blobs, modulated by fbm; stays put on the lens
    float lensDirt(vec2 uv){
      float d = 0.55;
      d += 0.45 * smoothstep(0.5, 0.0, length(uv - vec2(0.32, 0.6)) * 1.6);
      d += 0.40 * smoothstep(0.5, 0.0, length(uv - vec2(0.7, 0.35)) * 1.9);
      d += 0.35 * smoothstep(0.5, 0.0, length(uv - vec2(0.55, 0.75)) * 2.2);
      d *= 0.6 + 0.6 * fbm2(uv * 7.0);
      return clamp(d, 0.0, 1.4);
    }

    void main(){
      vec4 scene = texture2D(tDiffuse, vUv);
      if(uIntensity <= 0.0001){ gl_FragColor = scene; return; }

      // aspect-correct radial space (square coords centered on screen)
      float aspect = uResolution.x / max(uResolution.y, 1.0);
      vec2 toCenter = vec2(0.5) - vUv;

      // direction from the current pixel toward screen center (ghost march line)
      vec2 ghostDir = toCenter;
      vec2 caDir = normalize(toCenter + 1e-4) / uResolution * 8.0;

      vec3 flare = vec3(0.0);

      // ---- (1) ghosts: marched along center->light vector --------------------
      const int GHOSTS = 7;
      float ghostSpacing = 0.32;
      for(int i = 0; i < GHOSTS; i++){
        vec2 offset = ghostDir * (ghostSpacing * float(i + 1));
        vec2 suv = vUv + offset;
        // radial falloff: ghosts fade away from the frame center
        vec2 dc = (suv - 0.5) * vec2(aspect, 1.0);
        float w = pow(1.0 - clamp(length(dc) / 0.9, 0.0, 1.0), 2.0);
        flare += brightCA(suv, caDir, 1.2 + float(i)) * w * 0.4;
      }

      // ---- (2) halo: ring sampled around the direction to the light ----------
      vec2 haloDir = normalize(toCenter + 1e-4);
      float haloRadius = 0.42;
      vec2 haloUv = vUv + haloDir * haloRadius;
      vec2 hd = (haloUv - 0.5) * vec2(aspect, 1.0);
      float haloW = pow(1.0 - clamp(abs(length(hd) - haloRadius) / 0.32, 0.0, 1.0), 2.0);
      flare += brightCA(haloUv, caDir, 3.0) * haloW * 0.4;

      // ---- (3) anamorphic horizontal streak through the light ----------------
      vec2 lp = (vUv - uLight) * vec2(aspect, 1.0);
      float streak = exp(-lp.y * lp.y * 1400.0) * exp(-abs(lp.x) * 4.0);
      vec3 streakCore = bright(uLight) + bright(vUv * vec2(1.0, 0.0) + uLight * vec2(0.0, 1.0));
      flare += streakCore * streak * uTint * 0.5;

      // ---- (4) starburst: angular cosine ripples at the light, tightly local --
      float ang = atan(lp.y, lp.x);
      float burst = pow(max(0.5 + 0.5 * cos(ang * 12.0 + uTime * 0.4), 0.0), 6.0);
      float burstFall = exp(-length(lp) * 11.0);
      flare += bright(uLight) * burst * burstFall * 0.45;

      // ---- lens dirt: smear highlights across the static lens grime ----------
      flare *= 0.35 + 0.5 * lensDirt(vUv);

      gl_FragColor = vec4(scene.rgb + flare * uIntensity * uTint, scene.a);
    }
  `,
}
