import * as THREE from 'three';
import type { DriveEnvironmentId } from '../../types/vehicle';

export const BIOME_INDEX: Record<DriveEnvironmentId, number> = {
  race_circuit: 0,
  coastal_highway: 1,
  alpine_snow: 2,
  desert_dunes: 3,
  night_neon_city: 4,
};

export interface TerrainShaderUniforms {
  uBiome: { value: number };
  uWetness: { value: number };
  uTime: { value: number };
}

export interface RoadShaderUniforms {
  uBiome: { value: number };
  uWetness: { value: number };
  uRainIntensity: { value: number };
  uReflectorBlend: { value: number };
  uTime: { value: number };
}

export interface WindSwayUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
  uVehiclePos: { value: THREE.Vector3 };
}

const GLSL_NOISE_HELPERS = /* glsl */ `
  vec2 aaaHash2(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
  }

  float aaaNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = dot(aaaHash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
    float b = dot(aaaHash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
    float c = dot(aaaHash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
    float d = dot(aaaHash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
    return 0.5 + 0.5 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float aaaFbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 3; i++) {
      v += amp * aaaNoise(p);
      p = rot * p * 2.06 + vec2(13.1, 7.7);
      amp *= 0.48;
    }
    return v;
  }
`;

/**
 * Generates a 512x512 seamless procedural aggregate normal map for weathered PBR asphalt.
 */
export function createRoadAggregateNormalMap(): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const data = img.data;
  const hMap = new Float32Array(S * S);

  // Deterministic pseudo-random mineral stone aggregate height field
  let seed = 918273;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < S; y++) {
    const wy = (y / S) * Math.PI * 2;
    for (let x = 0; x < S; x++) {
      const wx = (x / S) * Math.PI * 2;
      const macro =
        Math.sin(wx * 3 + wy * 2) * 0.14 +
        Math.cos(wx * 5 - wy * 6) * 0.11 +
        Math.sin(wx * 11 + wy * 9) * 0.07;
      const grain = (rand() - 0.5) * 0.72;
      hMap[y * S + x] = macro + grain;
    }
  }

  // Smooth box pass for realistic multi-pixel stone pebbles
  const smooth = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) % S;
    const yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S;
      const xp = (x + 1) % S;
      smooth[y * S + x] =
        hMap[y * S + x] * 0.44 +
        (hMap[y * S + xm] + hMap[y * S + xp] + hMap[ym * S + x] + hMap[yp * S + x]) * 0.14;
    }
  }

  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) % S;
    const yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S;
      const xp = (x + 1) % S;
      const dx = (smooth[y * S + xp] - smooth[y * S + xm]) * 3.1;
      const dy = (smooth[yp * S + x] - smooth[ym * S + x]) * 3.1;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const idx = (y * S + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Injects 4-layer world-space slope, elevation & dual-frequency distance-faded terrain splatting
 * into a PBR MeshStandardMaterial via onBeforeCompile (zero tiling grid artifacts 1m..2km away).
 */
export function injectTerrainSplattingShader(
  mat: THREE.MeshStandardMaterial
): TerrainShaderUniforms {
  const uniforms: TerrainShaderUniforms = {
    uBiome: { value: 0 },
    uWetness: { value: 0 },
    uTime: { value: 0 },
  };

  mat.customProgramCacheKey = () => 'drive_aaa_terrain_splat_v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBiome = uniforms.uBiome;
    shader.uniforms.uWetness = uniforms.uWetness;
    shader.uniforms.uTime = uniforms.uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vAaaWorldPos;
        varying vec3 vAaaWorldNormal;
      `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vec4 aaaWp = modelMatrix * vec4(transformed, 1.0);
        vAaaWorldPos = aaaWp.xyz;
        vAaaWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
      `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uBiome;
        uniform float uWetness;
        uniform float uTime;
        varying vec3 vAaaWorldPos;
        varying vec3 vAaaWorldNormal;
        ${GLSL_NOISE_HELPERS}
      `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        vec2 wp = vAaaWorldPos.xz;
        float wElev = vAaaWorldPos.y;
        vec3 wNorm = normalize(vAaaWorldNormal);
        float flatness = clamp(dot(wNorm, vec3(0.0, 1.0, 0.0)), 0.0, 1.0);
        float slope = 1.0 - flatness;

        // Dual-frequency world-space sampling (crisp 1m micro-detail + seamless 2km macro variation)
        float camDist = length(cameraPosition - vAaaWorldPos);
        float nearFade = 1.0 - smoothstep(22.0, 260.0, camDist);
        float macroNoise = aaaFbm(wp * 0.016);
        float midNoise = aaaNoise(wp * 0.095 + vec2(macroNoise * 2.2));
        float microGrain = aaaNoise(wp * 0.62) * 0.65 + aaaNoise(wp * 1.95) * 0.35;

        // Striated geological cliff rock layer revealed on steep terrain slopes
        float rockStrata = 0.5 + 0.5 * sin(wElev * 1.45 + macroNoise * 5.2 + microGrain * 1.4);
        float cliffMask = smoothstep(0.06, 0.28, slope);

        vec3 splatTint = vec3(1.0);
        if (uBiome < 0.5) {
          // 0: Race Circuit (mowed emerald turf + clover/soil patches + crushed gravel + cliff slate)
          vec3 lushGrass = vec3(0.24, 0.44, 0.19);
          vec3 dryGrass = vec3(0.42, 0.48, 0.24);
          vec3 gravelSoil = vec3(0.56, 0.53, 0.47);
          vec3 slateRock = vec3(0.36, 0.38, 0.40) * (0.82 + rockStrata * 0.32);
          vec3 layer = mix(lushGrass, dryGrass, smoothstep(0.32, 0.72, macroNoise));
          layer = mix(layer, gravelSoil, smoothstep(0.64, 0.84, midNoise) * 0.42);
          layer = mix(layer, slateRock, cliffMask * 0.86);
          float blades = (microGrain - 0.5) * 0.22 * nearFade;
          splatTint = mix(diffuseColor.rgb, layer + blades, 0.56);
        } else if (uBiome < 1.5) {
          // 1: Coastal Highway (warm beach sand near water + Mediterranean scrub + limestone cliff strata)
          vec3 wetSand = vec3(0.76, 0.67, 0.49);
          vec3 scrubGrass = vec3(0.34, 0.45, 0.23);
          vec3 coastalSoil = vec3(0.62, 0.54, 0.38);
          vec3 limestone = vec3(0.68, 0.60, 0.48) * (0.78 + rockStrata * 0.38);
          float sandZone = 1.0 - smoothstep(0.8, 3.8, wElev);
          vec3 layer = mix(coastalSoil, scrubGrass, smoothstep(0.35, 0.72, macroNoise));
          layer = mix(layer, wetSand, sandZone * 0.85);
          layer = mix(layer, limestone, cliffMask * 0.90);
          float grain = (microGrain - 0.5) * 0.20 * nearFade;
          splatTint = mix(diffuseColor.rgb, layer + grain, 0.58);
        } else if (uBiome < 2.5) {
          // 2: Alpine Snow (wind-crusted powder + blue shadow hollows + exposed granite crags + crystal glint)
          vec3 powderSnow = vec3(0.92, 0.96, 1.0);
          vec3 snowDrift = vec3(0.74, 0.84, 0.95);
          vec3 granite = vec3(0.34, 0.39, 0.46) * (0.78 + rockStrata * 0.35);
          float windRipple = 0.5 + 0.5 * sin(wp.x * 0.32 + wp.y * 0.19 + macroNoise * 4.0);
          vec3 layer = mix(snowDrift, powderSnow, smoothstep(0.25, 0.78, windRipple * 0.6 + macroNoise * 0.4));
          layer = mix(layer, granite, smoothstep(0.08, 0.30, slope) * 0.88);
          float crystal = step(0.86, aaaNoise(wp * 4.8)) * nearFade * 0.14;
          splatTint = mix(diffuseColor.rgb, layer + vec3(crystal), 0.54);
        } else if (uBiome < 3.5) {
          // 3: Desert Dunes (wind-rippled golden sand + cracked terracotta hardpan + striated red sandstone)
          vec3 goldSand = vec3(0.86, 0.65, 0.39);
          vec3 hardpan = vec3(0.66, 0.45, 0.27);
          vec3 redMesa = vec3(0.68, 0.31, 0.18) * (0.74 + rockStrata * 0.44);
          float sandWave = 0.5 + 0.5 * sin(wp.y * 1.15 + sin(wp.x * 0.18) * 3.0 + macroNoise * 2.5);
          vec3 layer = mix(hardpan, goldSand, smoothstep(0.22, 0.78, macroNoise));
          layer += vec3(0.09, 0.06, 0.03) * (sandWave - 0.5) * nearFade;
          layer = mix(layer, redMesa, cliffMask * 0.92);
          float crack = smoothstep(0.04, 0.0, abs(midNoise - 0.5)) * (1.0 - cliffMask) * nearFade;
          layer *= 1.0 - crack * 0.26;
          splatTint = mix(diffuseColor.rgb, layer, 0.60);
        } else {
          // 4: Night Neon City (wet concrete metro tiles + subtle puddles + cyberpunk reflection bounce)
          vec3 wetPlaza = vec3(0.08, 0.10, 0.16);
          vec3 dampSlab = vec3(0.14, 0.18, 0.25);
          float puddle = smoothstep(0.54, 0.72, macroNoise);
          vec3 layer = mix(dampSlab, wetPlaza, puddle);
          layer += (microGrain - 0.5) * 0.06 * nearFade;
          splatTint = mix(diffuseColor.rgb, layer, 0.52);
        }

        // Darken slightly when storm-soaked
        splatTint *= mix(1.0, 0.78, uWetness);
        diffuseColor.rgb = splatTint;
      `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        float rMacro = aaaFbm(vAaaWorldPos.xz * 0.022);
        float rPuddle = smoothstep(0.56, 0.74, rMacro);
        if (uBiome > 3.5) {
          // Wet neon metro plaza
          roughnessFactor = mix(0.46, 0.12, rPuddle);
        } else if (uWetness > 0.1) {
          roughnessFactor = mix(roughnessFactor, mix(0.52, 0.14, rPuddle), uWetness);
        } else if (uBiome > 1.5 && uBiome < 2.5) {
          // Alpine snow subtle icy sheen on wind-scoured patches
          roughnessFactor = mix(0.76, 0.34, rPuddle * 0.65);
        }
      `
      );
  };
  mat.needsUpdate = true;
  return uniforms;
}

/**
 * Injects weathered PBR road asphalt GLSL shader (racing-line rubber grooves, wet puddles,
 * animated raindrop ripples, curb-gutter dirt accumulation, and planar reflector puddle alpha).
 */
export function injectRoadAsphaltShader(
  mat: THREE.MeshStandardMaterial
): RoadShaderUniforms {
  const uniforms: RoadShaderUniforms = {
    uBiome: { value: 0 },
    uWetness: { value: 0 },
    uRainIntensity: { value: 0 },
    uReflectorBlend: { value: 0 },
    uTime: { value: 0 },
  };

  mat.customProgramCacheKey = () => 'drive_aaa_road_asphalt_v3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBiome = uniforms.uBiome;
    shader.uniforms.uWetness = uniforms.uWetness;
    shader.uniforms.uRainIntensity = uniforms.uRainIntensity;
    shader.uniforms.uReflectorBlend = uniforms.uReflectorBlend;
    shader.uniforms.uTime = uniforms.uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vRoadWorldPos;
        varying vec2 vRoadUv;
      `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRoadUv = uv;
      `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uBiome;
        uniform float uWetness;
        uniform float uRainIntensity;
        uniform float uReflectorBlend;
        uniform float uTime;
        varying vec3 vRoadWorldPos;
        varying vec2 vRoadUv;
        ${GLSL_NOISE_HELPERS}
      `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        vec2 rWp = vRoadWorldPos.xz;
        float rDist = length(cameraPosition - vRoadWorldPos);
        float rNear = 1.0 - smoothstep(18.0, 195.0, rDist);

        // Dual-frequency aggregate & macro asphalt weathering (zero repetitive tiling)
        float wearMacro = aaaFbm(rWp * 0.025);
        float microAgg = aaaNoise(rWp * 1.65) * 0.6 + aaaNoise(rWp * 5.2) * 0.4;
        float puddleNoise = aaaFbm(rWp * 0.055 + vec2(4.2, -3.1));
        float puddleMask = smoothstep(0.46, 0.68, puddleNoise) * clamp(uWetness, 0.0, 1.0);

        // Dark sealed tar crack seams snaking organically across weathered tarmac
        float crackField = abs(aaaFbm(rWp * 0.21 + vec2(11.3, 4.7)) - 0.5);
        float crackSub = abs(aaaNoise(rWp * 0.58 - vec2(2.4, 8.1)) - 0.5);
        float tarCrack = smoothstep(0.022, 0.003, crackField) * smoothstep(0.28, 0.68, wearMacro);
        tarCrack = max(tarCrack, smoothstep(0.014, 0.002, crackSub) * 0.55) * rNear;

        // Darkened rubberized racing lines in both lanes (u ~ 0.28 & 0.72) + braking zone intensification
        float uAcross = vRoadUv.x;
        float leftGroove = exp(-pow((uAcross - 0.28) * 11.5, 2.0));
        float rightGroove = exp(-pow((uAcross - 0.72) * 11.5, 2.0));
        float brakingWave = smoothstep(0.42, 0.82, aaaNoise(vec2(vRoadUv.y * 0.14, 2.5)));
        float rubberGroove = (leftGroove + rightGroove) * (0.45 + 0.55 * brakingWave);

        // Organic feathered gravel/sand/snow shoulder transition along outer road margins
        float edgeDist = abs(uAcross - 0.5) * 2.0; // 0 center -> 1 outer edge
        float edgeNoise = aaaFbm(rWp * 0.36 + vec2(3.1, 7.8));
        float organicEdge = smoothstep(0.76, 0.99, edgeDist + (edgeNoise - 0.5) * 0.19);
        vec3 shoulderTint = vec3(0.46, 0.43, 0.36); // Race / gravel shoulder
        if (uBiome > 0.5 && uBiome < 1.5) {
          shoulderTint = vec3(0.68, 0.60, 0.44); // Coastal sandy grit
        } else if (uBiome > 1.5 && uBiome < 2.5) {
          shoulderTint = vec3(0.84, 0.89, 0.95); // Alpine snow shoulder crust
        } else if (uBiome > 2.5 && uBiome < 3.5) {
          shoulderTint = vec3(0.78, 0.55, 0.34); // Desert windblown sand drift
        } else if (uBiome > 3.5) {
          shoulderTint = vec3(0.14, 0.17, 0.23); // Wet urban concrete curb gutter
        }

        // Apply aggregate modulation, rubber grooves, dark tar cracks, shoulder blending & wet darkening
        diffuseColor.rgb *= 0.90 + wearMacro * 0.18 + (microAgg - 0.5) * 0.12 * rNear;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.68, rubberGroove * 0.52);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.038, 0.045), tarCrack * 0.82);
        diffuseColor.rgb = mix(diffuseColor.rgb, shoulderTint, organicEdge * (uBiome > 3.5 ? 0.55 : 0.72));
        diffuseColor.rgb *= mix(1.0, 0.66, puddleMask * 0.72);

        // Reflective glass-bead lane-paint micro-glints along center & shoulder lane stripes
        float centerStripe = smoothstep(0.035, 0.0, abs(uAcross - 0.5));
        float edgeStripe = smoothstep(0.028, 0.0, abs(uAcross - 0.085)) + smoothstep(0.028, 0.0, abs(uAcross - 0.915));
        float paintMask = clamp(centerStripe + edgeStripe, 0.0, 1.0) * smoothstep(0.38, 0.72, dot(diffuseColor.rgb, vec3(0.333)));
        if (paintMask > 0.05 && rNear > 0.05) {
          float beadSparkle = pow(aaaNoise(rWp * 9.5 + vec2(cameraPosition.x * 0.08, cameraPosition.z * 0.08)), 6.0);
          float viewGrazing = 1.0 - clamp(abs(normalize(cameraPosition - vRoadWorldPos).y), 0.0, 1.0);
          diffuseColor.rgb += vec3(0.95, 0.92, 0.80) * beadSparkle * paintMask * (0.28 + viewGrazing * 0.58) * rNear;
        }

        // Animated raindrop ripple sparkles inside puddles during Rainstorm
        if (uRainIntensity > 0.2 && puddleMask > 0.15 && rNear > 0.05) {
          vec2 cell = floor(rWp * 1.4);
          vec2 local = fract(rWp * 1.4) - 0.5;
          float phase = fract(uTime * 1.85 + dot(cell, vec2(0.37, 0.71)));
          float ringDist = abs(length(local) - phase * 0.46);
          float ripple = smoothstep(0.055, 0.0, ringDist) * (1.0 - phase) * puddleMask * uRainIntensity * rNear;
          diffuseColor.rgb += vec3(0.32, 0.42, 0.54) * ripple * 0.65;
        }

        // Open subtle translucent puddle windows over the real-time planar Reflector in Night City / Rainstorm
        if (uReflectorBlend > 0.02) {
          float centerRoadMask = 1.0 - smoothstep(0.74, 0.92, edgeDist);
          float reflectWindow = puddleMask * centerRoadMask * uReflectorBlend;
          diffuseColor.a = mix(1.0, 0.52, reflectWindow);
        }
      `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        vec2 rWpR = vRoadWorldPos.xz;
        float rPuddleMap = smoothstep(0.46, 0.68, aaaFbm(rWpR * 0.055 + vec2(4.2, -3.1)));
        float uA = vRoadUv.x;
        float rGroove = exp(-pow((uA - 0.28) * 11.5, 2.0)) + exp(-pow((uA - 0.72) * 11.5, 2.0));
        float rTarCrack = smoothstep(0.022, 0.003, abs(aaaFbm(rWpR * 0.21 + vec2(11.3, 4.7)) - 0.5));
        float rEdgeDist = abs(uA - 0.5) * 2.0;
        float rOrganicEdge = smoothstep(0.78, 0.99, rEdgeDist + (aaaFbm(rWpR * 0.36 + vec2(3.1, 7.8)) - 0.5) * 0.18);
        // Dry tarmac 0.78 -> rubberized grooves 0.42 -> shiny tar seams 0.24 -> gravel shoulder 0.94 -> wet puddles 0.14
        float dryRough = mix(0.78, 0.42, clamp(rGroove, 0.0, 1.0) * 0.85);
        dryRough = mix(dryRough, 0.24, rTarCrack * 0.75);
        dryRough = mix(dryRough, 0.94, rOrganicEdge * 0.65);
        float wetRough = mix(0.36, 0.14, rPuddleMap);
        roughnessFactor = mix(dryRough, wetRough, clamp(uWetness, 0.0, 1.0));
      `
      );
  };
  mat.needsUpdate = true;
  return uniforms;
}

/**
 * Injects GPU vertex wind wave + vehicle proximity crush/rustle into instanced 3D roadside grass & scrub.
 */
export function injectWindSwayShader(
  mat: THREE.MeshStandardMaterial
): WindSwayUniforms {
  const uniforms: WindSwayUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 1.0 },
    uVehiclePos: { value: new THREE.Vector3(0, -100, 0) },
  };

  mat.customProgramCacheKey = () => 'drive_aaa_wind_grass_v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uVehiclePos = uniforms.uVehiclePos;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec3 uVehiclePos;
      `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        float bladeTip = clamp(position.y, 0.0, 1.5);
        vec4 instWorldOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          instWorldOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif

        // Multi-frequency traveling wind gusts across road verges
        float gustPhase = instWorldOrigin.x * 0.28 + instWorldOrigin.z * 0.21 + uTime * 2.35;
        float swayX = (sin(gustPhase) * 0.16 + sin(gustPhase * 2.1 + 1.4) * 0.06) * bladeTip * uWindStrength;
        float swayZ = cos(gustPhase * 0.85) * 0.10 * bladeTip * uWindStrength;
        transformed.x += swayX;
        transformed.z += swayZ;

        // Flatten & rustle grass blades smoothly when the vehicle drives near or over them
        vec2 toCar = instWorldOrigin.xz - uVehiclePos.xz;
        float carDist = length(toCar);
        float crush = 1.0 - smoothstep(0.9, 3.1, carDist);
        if (crush > 0.001) {
          vec2 pushDir = carDist > 0.01 ? (toCar / carDist) : vec2(1.0, 0.0);
          transformed.y *= (1.0 - crush * 0.72 * clamp(bladeTip, 0.0, 1.0));
          transformed.x += pushDir.x * crush * bladeTip * 0.55;
          transformed.z += pushDir.y * crush * bladeTip * 0.55;
        }
      `
      );
  };
  mat.needsUpdate = true;
  return uniforms;
}

/**
 * Custom additive Fresnel volumetric light-cone ShaderMaterial for headlights and streetlamps.
 * Softly fades silhouette edges so cones feel like real atmospheric light beams.
 */
export function createFresnelBeamMaterial(
  colorHex: number,
  opacity = 0.24
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        // Soft grazing-angle edge fade (center brightest, silhouette edges fade to 0)
        float edgeSoft = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.75);
        // Longitudinal attenuation from emitter apex (vUv.y = 1) to far beam end (vUv.y = 0)
        float along = pow(clamp(vUv.y, 0.0, 1.0), 1.45);
        float tipFade = smoothstep(1.0, 0.88, vUv.y);
        float alpha = edgeSoft * along * tipFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * Generates procedural soft starburst & hex bokeh textures for Three.js Lensflare.
 */
export function createSunLensflareTextures(): {
  mainFlare: THREE.CanvasTexture;
  ringFlare: THREE.CanvasTexture;
  hexFlare: THREE.CanvasTexture;
} {
  // 1. Soft sunlit starburst core
  const c1 = document.createElement('canvas');
  c1.width = 256;
  c1.height = 256;
  const ctx1 = c1.getContext('2d')!;
  const g1 = ctx1.createRadialGradient(128, 128, 2, 128, 128, 124);
  g1.addColorStop(0.0, 'rgba(255, 252, 240, 0.95)');
  g1.addColorStop(0.18, 'rgba(255, 230, 185, 0.55)');
  g1.addColorStop(0.45, 'rgba(255, 190, 120, 0.16)');
  g1.addColorStop(1.0, 'rgba(255, 180, 100, 0.0)');
  ctx1.fillStyle = g1;
  ctx1.fillRect(0, 0, 256, 256);

  // Subtle horizontal anamorphic streak
  const streak = ctx1.createLinearGradient(0, 128, 256, 128);
  streak.addColorStop(0.0, 'rgba(255, 224, 175, 0.0)');
  streak.addColorStop(0.5, 'rgba(255, 240, 210, 0.34)');
  streak.addColorStop(1.0, 'rgba(255, 224, 175, 0.0)');
  ctx1.fillStyle = streak;
  ctx1.fillRect(0, 122, 256, 12);

  // 2. Soft halo bokeh ring
  const c2 = document.createElement('canvas');
  c2.width = 128;
  c2.height = 128;
  const ctx2 = c2.getContext('2d')!;
  const g2 = ctx2.createRadialGradient(64, 64, 24, 64, 64, 60);
  g2.addColorStop(0.0, 'rgba(255, 210, 150, 0.0)');
  g2.addColorStop(0.65, 'rgba(255, 215, 165, 0.16)');
  g2.addColorStop(0.84, 'rgba(255, 232, 195, 0.26)');
  g2.addColorStop(1.0, 'rgba(255, 210, 150, 0.0)');
  ctx2.fillStyle = g2;
  ctx2.fillRect(0, 0, 128, 128);

  // 3. Soft translucent hexagon aperture bokeh
  const c3 = document.createElement('canvas');
  c3.width = 128;
  c3.height = 128;
  const ctx3 = c3.getContext('2d')!;
  ctx3.save();
  ctx3.translate(64, 64);
  ctx3.beginPath();
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const x = Math.cos(ang) * 46;
    const y = Math.sin(ang) * 46;
    if (i === 0) ctx3.moveTo(x, y);
    else ctx3.lineTo(x, y);
  }
  ctx3.closePath();
  const g3 = ctx3.createRadialGradient(0, 0, 4, 0, 0, 48);
  g3.addColorStop(0.0, 'rgba(255, 236, 200, 0.18)');
  g3.addColorStop(0.8, 'rgba(255, 204, 140, 0.24)');
  g3.addColorStop(1.0, 'rgba(255, 190, 120, 0.0)');
  ctx3.fillStyle = g3;
  ctx3.fill();
  ctx3.restore();

  const mainFlare = new THREE.CanvasTexture(c1);
  mainFlare.colorSpace = THREE.SRGBColorSpace;
  const ringFlare = new THREE.CanvasTexture(c2);
  ringFlare.colorSpace = THREE.SRGBColorSpace;
  const hexFlare = new THREE.CanvasTexture(c3);
  hexFlare.colorSpace = THREE.SRGBColorSpace;
  return { mainFlare, ringFlare, hexFlare };
}

/**
 * Generates a 2x2 soft-alpha procedural smoke/spray puff flipbook sprite atlas (zero external files).
 */
function createSmokeFlipbookTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  let seed = 44219;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 4 distinct organic multi-lobe volumetric cloud puffs in 2x2 grid
  for (let tileY = 0; tileY < 2; tileY++) {
    for (let tileX = 0; tileX < 2; tileX++) {
      const cx = tileX * 128 + 64;
      const cy = tileY * 128 + 64;
      for (let lobe = 0; lobe < 9; lobe++) {
        const ang = rand() * Math.PI * 2;
        const rad = lobe === 0 ? 0 : 10 + rand() * 22;
        const lx = cx + Math.cos(ang) * rad;
        const ly = cy + Math.sin(ang) * rad;
        const lr = 24 + rand() * 24;
        const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, lr);
        g.addColorStop(0.0, 'rgba(255, 255, 255, 0.42)');
        g.addColorStop(0.45, 'rgba(242, 246, 252, 0.22)');
        g.addColorStop(1.0, 'rgba(220, 230, 245, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const MAX_SMOKE_PUFFS = 260;

/**
 * GPU-Instanced Billboarded Wheel-Arch Tire Smoke & Surface Spray System:
 * Spawns soft-alpha 2x2 flipbook cloud puffs inside the rear wheel arches & tire contact patches,
 * pools briefly under fenders during burnouts/drifts, then ejects rearward with curl-noise swirl.
 */
export class WheelArchSmokeSystem {
  public readonly mesh: THREE.Mesh;

  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly flipbookTex: THREE.CanvasTexture;

  private readonly posAttr: THREE.InstancedBufferAttribute;
  private readonly metaAttr: THREE.InstancedBufferAttribute; // (size, alpha, rotation, tileIndex)
  private readonly posArr = new Float32Array(MAX_SMOKE_PUFFS * 3);
  private readonly metaArr = new Float32Array(MAX_SMOKE_PUFFS * 4);

  private readonly velX = new Float32Array(MAX_SMOKE_PUFFS);
  private readonly velY = new Float32Array(MAX_SMOKE_PUFFS);
  private readonly velZ = new Float32Array(MAX_SMOKE_PUFFS);
  private readonly age = new Float32Array(MAX_SMOKE_PUFFS);
  private readonly maxLife = new Float32Array(MAX_SMOKE_PUFFS);
  private readonly baseSize = new Float32Array(MAX_SMOKE_PUFFS);
  private readonly spinRate = new Float32Array(MAX_SMOKE_PUFFS);
  private readonly poolTime = new Float32Array(MAX_SMOKE_PUFFS);

  private cursor = 0;
  private elapsed = 0;
  private baseOpacity = 0.56;

  constructor(initialColorHex: number, initialOpacity: number) {
    this.baseOpacity = initialOpacity;
    this.flipbookTex = createSmokeFlipbookTexture();

    const baseQuad = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = baseQuad.index;
    this.geo.attributes.position = baseQuad.attributes.position;
    this.geo.attributes.uv = baseQuad.attributes.uv;
    baseQuad.dispose();

    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      this.posArr[i * 3 + 1] = -999;
      this.metaArr[i * 4 + 1] = 0;
      this.age[i] = 99;
      this.maxLife[i] = 1;
    }

    this.posAttr = new THREE.InstancedBufferAttribute(this.posArr, 3);
    this.metaAttr = new THREE.InstancedBufferAttribute(this.metaArr, 4);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.metaAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aOffset', this.posAttr);
    this.geo.setAttribute('aMeta', this.metaAttr);
    this.geo.instanceCount = MAX_SMOKE_PUFFS;

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.flipbookTex },
        uColor: { value: new THREE.Color(initialColorHex) },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aOffset;
        attribute vec4 aMeta; // x: size, y: alpha, z: rot, w: tileIdx
        varying vec2 vUv;
        varying float vAlpha;

        void main() {
          vAlpha = aMeta.y;
          if (vAlpha <= 0.002) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            vUv = vec2(0.0);
            return;
          }

          float c = cos(aMeta.z);
          float s = sin(aMeta.z);
          vec2 rotPos = vec2(
            position.x * c - position.y * s,
            position.x * s + position.y * c
          ) * aMeta.x;

          // Camera-facing spherical billboard in view space
          vec4 mvCenter = modelViewMatrix * vec4(aOffset, 1.0);
          mvCenter.xy += rotPos;
          gl_Position = projectionMatrix * mvCenter;

          // 2x2 flipbook tile UVs
          float idx = floor(mod(aMeta.w, 4.0));
          float tx = mod(idx, 2.0);
          float ty = floor(idx * 0.5);
          vUv = uv * 0.5 + vec2(tx * 0.5, ty * 0.5);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vAlpha;

        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * vAlpha;
          if (a < 0.01) discard;
          // Subtle soft volumetric lighting gradient across puff
          vec3 litCol = uColor * (0.86 + tex.r * 0.24);
          gl_FragColor = vec4(litCol, a);
        }
      `,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  public setStyle(colorHex: number, opacity: number): void {
    this.mat.uniforms.uColor.value.setHex(colorHex);
    this.baseOpacity = opacity;
  }

  public emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    isBurnoutOrDrift = false
  ): void {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_SMOKE_PUFFS;

    // Spawn tightly inside rear wheel-arch / contact patch
    this.posArr[idx * 3] = x + (Math.random() - 0.5) * 0.34;
    this.posArr[idx * 3 + 1] = y + 0.16 + Math.random() * 0.22;
    this.posArr[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.34;

    this.velX[idx] = vx + (Math.random() - 0.5) * 1.35;
    this.velY[idx] = vy + 0.45 + Math.random() * 0.75;
    this.velZ[idx] = vz + (Math.random() - 0.5) * 1.35;

    this.age[idx] = 0;
    this.maxLife[idx] = isBurnoutOrDrift ? 1.15 + Math.random() * 0.65 : 0.72 + Math.random() * 0.45;
    this.baseSize[idx] = isBurnoutOrDrift ? 0.65 + Math.random() * 0.45 : 0.46 + Math.random() * 0.32;
    this.spinRate[idx] = (Math.random() - 0.5) * 2.1;
    // Brief fender-arch pooling phase before rearward slip ejection
    this.poolTime[idx] = isBurnoutOrDrift ? 0.14 + Math.random() * 0.12 : 0.05;

    this.metaArr[idx * 4] = this.baseSize[idx];
    this.metaArr[idx * 4 + 1] = this.baseOpacity * 0.25;
    this.metaArr[idx * 4 + 2] = Math.random() * Math.PI * 2;
    this.metaArr[idx * 4 + 3] = Math.floor(Math.random() * 4);
  }

  public update(dt: number): void {
    this.elapsed += dt;
    let dirty = false;

    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      if (this.age[i] >= this.maxLife[i]) continue;
      dirty = true;
      this.age[i] += dt;
      const t = this.age[i] / this.maxLife[i];

      if (t >= 1) {
        this.posArr[i * 3 + 1] = -999;
        this.metaArr[i * 4 + 1] = 0;
        continue;
      }

      // Pooling drag near fender followed by buoyant curl-noise billowing drift
      const inPool = this.age[i] < this.poolTime[i];
      const drag = inPool ? Math.exp(-dt * 4.5) : Math.exp(-dt * 1.85);
      this.velX[i] *= drag;
      this.velZ[i] *= drag;
      this.velY[i] = this.velY[i] * Math.exp(-dt * 2.2) + 0.52 * dt; // warm smoke rises gently

      const px = this.posArr[i * 3];
      const pz = this.posArr[i * 3 + 2];
      // Lightweight procedural curl-noise swirl
      const swirlX = Math.sin(pz * 0.75 + this.elapsed * 2.4 + i) * 0.95;
      const swirlZ = Math.cos(px * 0.75 - this.elapsed * 2.1 + i) * 0.95;

      this.posArr[i * 3] = px + (this.velX[i] + swirlX * (1 - t * 0.3)) * dt;
      this.posArr[i * 3 + 1] += this.velY[i] * dt;
      this.posArr[i * 3 + 2] = pz + (this.velZ[i] + swirlZ * (1 - t * 0.3)) * dt;

      // Expand puff organically over lifetime & fade in/out smoothly
      const size = this.baseSize[i] * (0.85 + Math.pow(t, 0.72) * 3.15);
      const fadeIn = Math.min(1, t * 5.2);
      const fadeOut = Math.pow(1 - t, 1.55);
      this.metaArr[i * 4] = size;
      this.metaArr[i * 4 + 1] = this.baseOpacity * fadeIn * fadeOut;
      this.metaArr[i * 4 + 2] += this.spinRate[i] * dt;
    }

    if (dirty) {
      this.posAttr.needsUpdate = true;
      this.metaAttr.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.flipbookTex.dispose();
  }
}

/**
 * Speed-Reactive Radial Edge Vignette & Chromatic Aberration Post-Processing ShaderPass.
 * Smoothly activates above 200 km/h in Drive Mode without blurring the center vehicle or HUD.
 */
export const SpeedPostShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSpeedIntensity: { value: 0.0 },
    uBaseVignette: { value: 0.14 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSpeedIntensity;
    uniform float uBaseVignette;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      float edgeMask = smoothstep(0.28, 0.78, dist);

      // Subtle speed-proportional chromatic aberration strictly at outer screen edges
      float caShift = uSpeedIntensity * 0.0048 * edgeMask;
      vec2 dir = dist > 0.0001 ? (centered / dist) : vec2(0.0);

      vec4 baseCol = texture2D(tDiffuse, vUv);
      vec3 rgb = baseCol.rgb;
      if (caShift > 0.0002) {
        rgb.r = texture2D(tDiffuse, vUv + dir * caShift).r;
        rgb.b = texture2D(tDiffuse, vUv - dir * caShift).b;
      }

      // Cinematic subtle edge vignette deepening gently above 200 km/h
      float vigStrength = uBaseVignette + uSpeedIntensity * 0.28;
      float vig = 1.0 - edgeMask * vigStrength;
      gl_FragColor = vec4(rgb * vig, baseCol.a);
    }
  `,
};
