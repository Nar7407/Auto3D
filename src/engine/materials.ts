import * as THREE from 'three';
import { resolvePbrForPaint } from '../data/oemPaintLibrary';
import type {
  BuiltVehicle,
  OfficialPaintOption,
  PaintOption,
  VehicleMaterialSet,
  VehicleSpec,
} from '../types/vehicle';

export interface SharedTextureSet {
  tireTread: THREE.CanvasTexture;
  carbon: THREE.CanvasTexture;
  studioFloor: THREE.CanvasTexture;
  snow: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
}

let cachedTextures: SharedTextureSet | null = null;

function createTireTreadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#090a0d';
  ctx.lineWidth = 6;
  for (let y = -32; y < 288; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(116, y + 26);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(256, y);
    ctx.lineTo(140, y + 26);
    ctx.stroke();
  }
  ctx.fillStyle = '#0d0e12';
  ctx.fillRect(118, 0, 20, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 6);
  return tex;
}

function createCarbonTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#161922';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const odd = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = odd ? '#232836' : '#11141c';
      ctx.fillRect(x, y, 6, 4);
      ctx.fillStyle = odd ? '#131720' : '#2a3040';
      ctx.fillRect(x, y + 4, 6, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStudioFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
  grad.addColorStop(0, '#1d2434');
  grad.addColorStop(0.55, '#131823');
  grad.addColorStop(1, '#0b0e14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(249, 115, 22, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(256, 256, 132, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSnowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e6eef7';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.58)' : 'rgba(182, 204, 228, 0.28)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export function getSharedTextures(): SharedTextureSet {
  if (!cachedTextures) {
    cachedTextures = {
      tireTread: createTireTreadTexture(),
      carbon: createCarbonTexture(),
      studioFloor: createStudioFloorTexture(),
      snow: createSnowTexture(),
      contactShadow: createContactShadowTexture(),
    };
  }
  return cachedTextures;
}

/**
 * Shared shader uniforms for Next-Gen X-Ray Cutaway Slicer & Thermal / Aero Stress View.
 */
export const ENGINEERING_SHADER_UNIFORMS = {
  uTime: { value: 0 },
  uClipEnabled: { value: 0 },
  uClipNormal: { value: new THREE.Vector3(1, 0, 0) },
  uClipConstant: { value: 0 },
  uEnginePos: { value: new THREE.Vector3(0, 0.55, -0.85) },
  uWheelHalfX: { value: 0.85 },
  uWheelFrontZ: { value: 1.35 },
  uWheelRearZ: { value: -1.35 },
  uWheelY: { value: 0.34 },
  uNoseZ: { value: 2.25 },
  uVehicleOrigin: { value: new THREE.Vector3(0, 0, 0) },
};

export function updateEngineeringShaderUniforms(
  timeSec: number,
  clipEnabled: boolean,
  clipNormal: THREE.Vector3,
  clipConstant: number,
  spec: VehicleSpec,
  vehicleRootY: number
): void {
  ENGINEERING_SHADER_UNIFORMS.uTime.value = timeSec;
  ENGINEERING_SHADER_UNIFORMS.uClipEnabled.value = clipEnabled ? 1.0 : 0.0;
  ENGINEERING_SHADER_UNIFORMS.uClipNormal.value.copy(clipNormal);
  ENGINEERING_SHADER_UNIFORMS.uClipConstant.value = clipConstant;
  ENGINEERING_SHADER_UNIFORMS.uVehicleOrigin.value.set(0, vehicleRootY, 0);

  const dims = spec.dims;
  const halfWb = dims.wheelbase * 0.5;
  const halfL = dims.length * 0.5;
  const engPos = spec.visualDNA.internalLayout.enginePosition;
  let engZ = -halfWb * 0.48;
  let engY = dims.groundClearance + dims.height * 0.34;
  if (engPos === 'front-longitudinal') engZ = halfWb * 0.65;
  else if (engPos === 'rear-flat') engZ = -halfWb * 0.88;
  else if (engPos === 'skateboard-ev-pack') {
    engZ = 0;
    engY = dims.groundClearance + 0.14;
  } else if (
    engPos === 'under-tank-inline4' ||
    engPos === 'v-twin-exposed' ||
    engPos === 'l-twin-trellis'
  ) {
    engZ = 0.04;
    engY = dims.wheelRadius * 1.15;
  }

  ENGINEERING_SHADER_UNIFORMS.uEnginePos.value.set(0, engY, engZ);
  ENGINEERING_SHADER_UNIFORMS.uWheelHalfX.value = spec.wheelCount === 2 ? 0.08 : dims.width * 0.44;
  ENGINEERING_SHADER_UNIFORMS.uWheelFrontZ.value = halfWb;
  ENGINEERING_SHADER_UNIFORMS.uWheelRearZ.value = -halfWb;
  ENGINEERING_SHADER_UNIFORMS.uWheelY.value = dims.wheelRadius;
  ENGINEERING_SHADER_UNIFORMS.uNoseZ.value = halfL;
}

/**
 * True GLSL Fresnel Rim Shader for X-Ray Ghosted Exterior Shell:
 * pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.8)
 * with crisp ice-blue (#38bdf8) outlines, depthWrite: false, and live laser-cyan cutaway slicing.
 */
function createFresnelXrayShellMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: ENGINEERING_SHADER_UNIFORMS.uTime,
      uClipEnabled: ENGINEERING_SHADER_UNIFORMS.uClipEnabled,
      uClipNormal: ENGINEERING_SHADER_UNIFORMS.uClipNormal,
      uClipConstant: ENGINEERING_SHADER_UNIFORMS.uClipConstant,
      uRimColor: { value: new THREE.Color('#38bdf8') },
      uCoreColor: { value: new THREE.Color('#0c4a6e') },
      uCutColor: { value: new THREE.Color('#67e8f9') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uClipEnabled;
      uniform vec3 uClipNormal;
      uniform float uClipConstant;
      uniform vec3 uRimColor;
      uniform vec3 uCoreColor;
      uniform vec3 uCutColor;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;

      void main() {
        float planeDist = dot(vWorldPos, uClipNormal) + uClipConstant;
        if (uClipEnabled > 0.5 && planeDist < 0.0) {
          discard;
        }

        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(N, V)), 2.8);

        // Subtle animated blueprint scanline shimmer
        float scan = 0.038 * sin(vWorldPos.y * 28.0 - uTime * 3.2);
        vec3 col = mix(uCoreColor, uRimColor, clamp(fresnel * 1.2 + 0.14, 0.0, 1.0)) + uRimColor * (fresnel * 0.72 + scan);
        float alpha = clamp(0.13 + fresnel * 0.68, 0.11, 0.80);

        // Laser-cyan glowing cut seam right along the active cutaway plane
        if (uClipEnabled > 0.5 && planeDist < 0.055) {
          float edge = 1.0 - smoothstep(0.0, 0.055, planeDist);
          col = mix(col, uCutColor * 1.9, edge);
          alpha = max(alpha, edge * 0.96);
        }

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

/**
 * Live Thermal / Aero Stress Heatmap GLSL Shader:
 * Maps blue -> cyan -> green -> amber -> blazing red/white peaking at engine/exhaust,
 * brake rotors, and front aerodynamic splitter stagnation zone.
 */
function createThermalHeatmapMaterial(isShell: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: ENGINEERING_SHADER_UNIFORMS.uTime,
      uClipEnabled: ENGINEERING_SHADER_UNIFORMS.uClipEnabled,
      uClipNormal: ENGINEERING_SHADER_UNIFORMS.uClipNormal,
      uClipConstant: ENGINEERING_SHADER_UNIFORMS.uClipConstant,
      uEnginePos: ENGINEERING_SHADER_UNIFORMS.uEnginePos,
      uWheelHalfX: ENGINEERING_SHADER_UNIFORMS.uWheelHalfX,
      uWheelFrontZ: ENGINEERING_SHADER_UNIFORMS.uWheelFrontZ,
      uWheelRearZ: ENGINEERING_SHADER_UNIFORMS.uWheelRearZ,
      uWheelY: ENGINEERING_SHADER_UNIFORMS.uWheelY,
      uNoseZ: ENGINEERING_SHADER_UNIFORMS.uNoseZ,
      uVehicleOrigin: ENGINEERING_SHADER_UNIFORMS.uVehicleOrigin,
      uIsShell: { value: isShell ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uClipEnabled;
      uniform vec3 uClipNormal;
      uniform float uClipConstant;
      uniform vec3 uEnginePos;
      uniform float uWheelHalfX;
      uniform float uWheelFrontZ;
      uniform float uWheelRearZ;
      uniform float uWheelY;
      uniform float uNoseZ;
      uniform vec3 uVehicleOrigin;
      uniform float uIsShell;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;

      vec3 thermalRamp(float t) {
        vec3 c0 = vec3(0.06, 0.14, 0.56); // Deep cobalt cool
        vec3 c1 = vec3(0.04, 0.68, 0.92); // Cyan
        vec3 c2 = vec3(0.16, 0.88, 0.44); // Thermal green
        vec3 c3 = vec3(0.98, 0.72, 0.08); // Amber
        vec3 c4 = vec3(0.98, 0.18, 0.10); // Hot red
        vec3 c5 = vec3(1.00, 0.92, 0.72); // White-hot core
        if (t < 0.25) return mix(c0, c1, t / 0.25);
        if (t < 0.50) return mix(c1, c2, (t - 0.25) / 0.25);
        if (t < 0.72) return mix(c2, c3, (t - 0.50) / 0.22);
        if (t < 0.90) return mix(c3, c4, (t - 0.72) / 0.18);
        return mix(c4, c5, clamp((t - 0.90) / 0.10, 0.0, 1.0));
      }

      void main() {
        float planeDist = dot(vWorldPos, uClipNormal) + uClipConstant;
        if (uIsShell > 0.5 && uClipEnabled > 0.5 && planeDist < 0.0) {
          discard;
        }

        vec3 p = vWorldPos - uVehicleOrigin;
        float pulse = 0.05 * sin(uTime * 3.8 + p.z * 3.0);

        // 1. Engine / Turbo / Exhaust Core Peak
        float dEng = length((p - uEnginePos) * vec3(1.2, 1.35, 0.92));
        float heatEng = exp(-dEng * dEng * 1.45) * (1.02 + pulse);

        // 2. Exhaust Rear Path Peak
        float dExh = length(vec3(p.x * 1.6, (p.y - uWheelY) * 2.1, (p.z + uNoseZ * 0.85) * 1.2));
        float heatExh = exp(-dExh * dExh * 2.2) * (0.94 + pulse);

        // 3. Brake Rotor & Tire Thermal Zones (4 corners or 2 bike hubs)
        vec3 bFL = vec3(abs(p.x) - uWheelHalfX, p.y - uWheelY, p.z - uWheelFrontZ);
        vec3 bRL = vec3(abs(p.x) - uWheelHalfX, p.y - uWheelY, p.z - uWheelRearZ);
        float heatBrake = max(
          exp(-dot(bFL, bFL) * 7.2) * 0.94,
          exp(-dot(bRL, bRL) * 7.2) * 0.80
        );
        // Tire shoulder & contact-patch thermal zone (warm green-amber ring around outer tires)
        float heatTire = max(
          exp(-dot(bFL * vec3(1.1, 1.0, 1.0), bFL * vec3(1.1, 1.0, 1.0)) * 3.1) * 0.58,
          exp(-dot(bRL * vec3(1.1, 1.0, 1.0), bRL * vec3(1.1, 1.0, 1.0)) * 3.1) * 0.64
        );

        // 4. Front Aero Splitter / Nose Stagnation Pressure
        vec3 noseD = vec3(p.x * 0.85, (p.y - 0.34) * 2.2, (p.z - uNoseZ * 0.92) * 1.4);
        float heatAero = exp(-dot(noseD, noseD) * 1.9) * 0.68;

        float heat = clamp(
          0.14 + max(max(heatEng, heatExh), max(max(heatBrake, heatTire), heatAero)),
          0.0,
          1.0
        );
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(N, V)), 2.2);
        float ndotl = abs(dot(N, normalize(vec3(0.4, 0.85, 0.5))));

        vec3 col = thermalRamp(heat) * (0.68 + 0.42 * ndotl) + vec3(0.18, 0.45, 0.65) * fresnel * 0.35;

        if (uIsShell > 0.5) {
          float alpha = clamp(0.18 + heat * 0.32 + fresnel * 0.48, 0.14, 0.84);
          if (uClipEnabled > 0.5 && planeDist < 0.055) {
            float edge = 1.0 - smoothstep(0.0, 0.055, planeDist);
            col = mix(col, vec3(0.42, 0.95, 1.0) * 1.8, edge);
            alpha = max(alpha, edge * 0.95);
          }
          gl_FragColor = vec4(col, alpha);
        } else {
          gl_FragColor = vec4(col * 1.12, 1.0);
        }
      }
    `,
    transparent: isShell,
    depthWrite: !isShell,
    side: THREE.FrontSide,
  });
}

/**
 * Automotive CAD Class-A Zebra Stripe Curvature Analysis GLSL Shader:
 * Projects crisp, high-contrast black-and-white reflection stripes derived from
 * the reflected view vector so designers can inspect panel continuity (G1/G2/G3).
 */
function createZebraCurvatureMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uStripeFreq: { value: 18.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uStripeFreq;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);
        float angleCoord = R.y * 0.85 + R.x * 0.32 + R.z * 0.24;
        float wave = sin(angleCoord * uStripeFreq * 3.14159265);
        float stripe = smoothstep(-0.08, 0.08, wave);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 darkBand = vec3(0.05, 0.07, 0.10);
        vec3 brightBand = vec3(0.95, 0.97, 1.0);
        vec3 col = mix(darkBand, brightBand, stripe);
        col = mix(col, vec3(0.55, 0.72, 0.90), fresnel * 0.22);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.FrontSide,
  });
}

/**
 * Gaussian & Mean Curvature Stress Heatmap GLSL Shader:
 * Computes screen-space differential surface curvature (|dN/dP|) in real time,
 * mapping smooth Class-A panels to deep slate-cyan and sharp aero creases,
 * fender flares, and intake lips to glowing cyan -> violet -> blazing magenta.
 */
function createCurvatureHeatmapMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSensitivity: { value: 0.42 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSensitivity;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      vec3 curvatureRamp(float k) {
        vec3 c0 = vec3(0.03, 0.12, 0.24); // Smooth flat panel (deep indigo-cyan)
        vec3 c1 = vec3(0.04, 0.66, 0.92); // Mild sweep (electric cyan)
        vec3 c2 = vec3(0.45, 0.36, 0.96); // Sculpted shoulder (indigo-violet)
        vec3 c3 = vec3(0.92, 0.22, 0.68); // Sharp aero crease (magenta)
        vec3 c4 = vec3(1.00, 0.68, 0.90); // Razor edge / intake lip highlight
        if (k < 0.28) return mix(c0, c1, k / 0.28);
        if (k < 0.56) return mix(c1, c2, (k - 0.28) / 0.28);
        if (k < 0.82) return mix(c2, c3, (k - 0.56) / 0.26);
        return mix(c3, c4, clamp((k - 0.82) / 0.18, 0.0, 1.0));
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 dNdx = dFdx(N);
        vec3 dNdy = dFdy(N);
        vec3 dPdx = dFdx(vWorldPos);
        vec3 dPdy = dFdy(vWorldPos);

        float denom = max(length(dPdx) + length(dPdy), 0.0008);
        float rawK = (length(dNdx) + length(dNdy)) / denom;
        float k = clamp(pow(rawK * uSensitivity, 0.62), 0.0, 1.0);

        float ndotl = 0.55 + 0.45 * abs(dot(N, normalize(vec3(0.45, 0.85, 0.4))));
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 col = curvatureRamp(k) * ndotl + vec3(0.22, 0.82, 1.0) * rim * 0.24;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.FrontSide,
  });
}

export const MODE_MATS = {
  // Dual-Layer CAD Core: Deep obsidian (#070b14, opacity 0.90) so back-facing wires never clutter silhouette
  wireFill: new THREE.MeshStandardMaterial({
    color: 0x070b14,
    roughness: 0.86,
    metalness: 0.22,
    transparent: true,
    opacity: 0.90,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  }),
  wireLine: new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.95,
  }),
  // Subtle quad/tri topology mesh lines overlaid cleanly on top of obsidian core
  wireGridOverlay: new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.17,
    depthWrite: false,
  }),
  // Outward surface-normal needles for zoomed CAD topology inspection
  normalNeedle: new THREE.LineBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.86,
  }),
  // Class-A Surface Curvature Zebra Stripe Shader
  zebraCurvature: createZebraCurvatureMaterial(),
  // Differential Curvature Stress Heatmap Shader (cyan -> violet -> magenta)
  curvatureHeatmap: createCurvatureHeatmapMaterial(),
  // Lightweight GPU wireframe fallback for high-poly (>60k triangles) GLB meshes (zero CPU EdgesGeometry cost)
  wireframeFast: new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.72,
  }),
  // True GLSL Fresnel Ghosted Exterior Shell for X-Ray Mode (with cutaway plane slicing)
  xrayShell: createFresnelXrayShellMaterial(),
  // Live Thermal / Aero Stress Heatmap shaders (shell & internal assemblies)
  xrayThermalShell: createThermalHeatmapMaterial(true),
  xrayThermalInternal: createThermalHeatmapMaterial(false),
  // Color-Coded Thermal & Engineering X-Ray Subsystems
  xrayEngine: new THREE.MeshStandardMaterial({
    color: 0xff6b00,
    emissive: 0xff5500,
    emissiveIntensity: 1.25,
    roughness: 0.24,
    metalness: 0.62,
  }),
  xrayBattery: new THREE.MeshStandardMaterial({
    color: 0x00e5ff,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.15,
    roughness: 0.22,
    metalness: 0.52,
  }),
  xrayFrame: new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.95,
    roughness: 0.34,
    metalness: 0.68,
  }),
  xraySuspension: new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 1.05,
    roughness: 0.28,
    metalness: 0.6,
  }),
  xrayDimmed: new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.6,
    metalness: 0.3,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  }),
  xrayNeutral: new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.48,
    metalness: 0.4,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  }),
  // Dimmed material for Exploded View "Isolate Part" mode (10% opacity ghosting)
  isolateDim: new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.55,
    metalness: 0.25,
    transparent: true,
    opacity: 0.10,
    depthWrite: false,
  }),
  // Subtle rim-highlighted material for hovering exploded sub-assemblies
  hoverHighlight: new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.55,
    roughness: 0.24,
    metalness: 0.38,
    clearcoat: 0.85,
  }),
};

export const SHARED_MAT_SET = new Set<THREE.Material>(Object.values(MODE_MATS));

export function applyOfficialPaintToMaterial(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  paint: OfficialPaintOption,
  carbonTex?: THREE.Texture
): void {
  const pbr = resolvePbrForPaint(paint);
  mat.color.set(paint.hex);
  mat.metalness = pbr.metalness;
  mat.roughness = pbr.roughness;
  mat.envMapIntensity = pbr.envMapIntensity;

  if (mat.userData?.isProceduralPaint && carbonTex) {
    if (paint.finish === 'Exposed Carbon') {
      mat.map = carbonTex;
    } else if (mat.map === carbonTex) {
      mat.map = null;
    }
  }

  if ((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
    const phys = mat as THREE.MeshPhysicalMaterial;
    phys.clearcoat = pbr.clearcoat;
    phys.clearcoatRoughness = pbr.clearcoatRoughness;
    phys.sheen = pbr.sheen;
    phys.sheenRoughness = pbr.sheenRoughness;
    if (paint.clearcoatHex) {
      phys.sheenColor = new THREE.Color(paint.clearcoatHex);
    } else if (paint.finish === 'Pearl') {
      phys.sheenColor = new THREE.Color(paint.hex).lerp(new THREE.Color('#ffffff'), 0.45);
    } else {
      phys.sheenColor = new THREE.Color('#ffffff');
    }
  }

  mat.needsUpdate = true;
}

export function createVehicleMaterials(paint: PaintOption, spec: VehicleSpec): VehicleMaterialSet {
  const tex = getSharedTextures();
  const isTrack = spec.category === 'formula_race' || spec.category === 'hypercar';

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paint.hex),
    metalness: 0.72,
    roughness: 0.24,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.85,
  });
  paintMat.userData.isProceduralPaint = true;
  applyOfficialPaintToMaterial(paintMat, paint, tex.carbon);

  return {
    paint: paintMat,
    secondary: new THREE.MeshStandardMaterial({
      color: 0x151922,
      metalness: 0.32,
      roughness: 0.56,
      envMapIntensity: 0.75,
    }),
    carbon: new THREE.MeshStandardMaterial({
      color: 0x222631,
      map: tex.carbon,
      metalness: 0.42,
      roughness: 0.32,
      envMapIntensity: 0.8,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x0b1320,
      metalness: 0.1,
      roughness: 0.1,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
      envMapIntensity: 0.85,
      transparent: true,
      opacity: 0.84,
      ior: 1.5,
      reflectivity: 0.72,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xd8e0ea,
      metalness: 0.9,
      roughness: 0.18,
      envMapIntensity: 0.85,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x2a313e,
      metalness: 0.78,
      roughness: 0.36,
      envMapIntensity: 0.8,
    }),
    alloy: new THREE.MeshStandardMaterial({
      color: isTrack ? 0x3e4654 : 0xc0cbd8,
      metalness: 0.85,
      roughness: 0.24,
      envMapIntensity: 0.85,
    }),
    goldFork: new THREE.MeshStandardMaterial({
      color: 0xd49f3f,
      metalness: 0.82,
      roughness: 0.24,
      envMapIntensity: 0.85,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x1a1d22,
      bumpMap: tex.tireTread,
      bumpScale: 0.015,
      roughness: 0.86,
      metalness: 0.05,
      envMapIntensity: 0.45,
    }),
    caliper: new THREE.MeshStandardMaterial({
      color: isTrack ? 0xef4444 : 0xdc2626,
      metalness: 0.48,
      roughness: 0.28,
      envMapIntensity: 0.8,
    }),
    headlight: new THREE.MeshStandardMaterial({
      color: 0xf4f1ea,
      emissive: 0xfff2d6,
      emissiveIntensity: 0.1,
      roughness: 0.16,
      metalness: 0.1,
      envMapIntensity: 0.75,
    }),
    taillight: new THREE.MeshStandardMaterial({
      color: 0xc81e1e,
      emissive: 0xff1a1a,
      emissiveIntensity: 0.14,
      roughness: 0.18,
      metalness: 0.1,
      envMapIntensity: 0.75,
    }),
    interior: new THREE.MeshStandardMaterial({
      color: 0x1d2028,
      roughness: 0.78,
      metalness: 0.08,
    }),
    engineBlock: new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.84,
      roughness: 0.28,
    }),
    batteryPack: new THREE.MeshStandardMaterial({
      color: spec.engineType === 'electric' ? 0x0ea5e9 : 0x475569,
      emissive: spec.engineType === 'electric' ? 0x0369a1 : 0x000000,
      emissiveIntensity: spec.engineType === 'electric' ? 0.45 : 0,
      metalness: 0.65,
      roughness: 0.32,
    }),
    spring: new THREE.MeshStandardMaterial({
      color: 0xf97316,
      metalness: 0.55,
      roughness: 0.32,
    }),
  };
}

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'bumpMap',
  'alphaMap',
  'displacementMap',
  'lightMap',
  'envMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularColorMap',
  'specularIntensityMap',
  'transmissionMap',
  'thicknessMap',
] as const;

export function disposeVehicle(built: BuiltVehicle | null): void {
  if (!built) return;
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();
  const sharedTexs = cachedTextures
    ? new Set<THREE.Texture>(Object.values(cachedTextures))
    : new Set<THREE.Texture>();

  const disposeMatAndTextures = (m: THREE.Material | null | undefined) => {
    if (!m || SHARED_MAT_SET.has(m) || disposedMats.has(m)) return;
    const rec = m as unknown as Record<string, unknown>;
    for (const slot of TEXTURE_SLOTS) {
      const t = rec[slot];
      if (t && (t as THREE.Texture).isTexture) {
        const tex = t as THREE.Texture;
        if (!sharedTexs.has(tex) && !disposedTexs.has(tex)) {
          tex.dispose();
          disposedTexs.add(tex);
        }
      }
    }
    m.dispose();
    disposedMats.add(m);
  };

  built.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh || (obj as THREE.LineSegments).isLineSegments) {
      const renderable = obj as THREE.Mesh | THREE.LineSegments;
      if (renderable.geometry && !disposedGeos.has(renderable.geometry)) {
        renderable.geometry.dispose();
        disposedGeos.add(renderable.geometry);
      }
      const mats = Array.isArray(renderable.material) ? renderable.material : [renderable.material];
      for (const m of mats) {
        disposeMatAndTextures(m);
      }
    }
  });

  for (const m of Object.values(built.mats)) {
    disposeMatAndTextures(m);
  }

  for (const item of built.meshMeta) {
    const arr = Array.isArray(item.origMat) ? item.origMat : [item.origMat];
    for (const m of arr) {
      disposeMatAndTextures(m);
    }
  }

  for (const line of built.wireLines) {
    if (line.geometry && !disposedGeos.has(line.geometry)) {
      line.geometry.dispose();
      disposedGeos.add(line.geometry);
    }
  }

  if (built.normalLines) {
    for (const nl of built.normalLines) {
      if (nl.geometry && !disposedGeos.has(nl.geometry)) {
        nl.geometry.dispose();
        disposedGeos.add(nl.geometry);
      }
    }
  }

  built.root.clear();
}
