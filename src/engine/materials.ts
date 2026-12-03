import * as THREE from 'three';
import type { BuiltVehicle, PaintOption, VehicleMaterialSet, VehicleSpec } from '../types/vehicle';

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
 * Custom Fresnel Rim-Lit Ghosted Shell for X-Ray Mode:
 * Keeps outer bodywork at ~12% opacity in center with crisp ice-blue rim highlights
 * at grazing angles so the silhouette stays legible while revealing internal powertrains.
 */
function createFresnelXrayShellMaterial(): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.32,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      float fresnelTerm = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.6);
      gl_FragColor.rgb += vec3(0.55, 0.85, 1.0) * fresnelTerm * 0.85;
      gl_FragColor.a = clamp(gl_FragColor.a + fresnelTerm * 0.42, 0.08, 0.62);
      #include <dithering_fragment>
      `
    );
  };
  return mat;
}

export const MODE_MATS = {
  // Dual-Layer CAD Core: Dark slate semi-opaque core so back-side wireframe lines don't tangle
  wireFill: new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.85,
    metalness: 0.25,
    transparent: true,
    opacity: 0.86,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  }),
  wireLine: new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
  }),
  // Lightweight GPU wireframe fallback for high-poly (>60k triangles) GLB meshes (zero CPU EdgesGeometry cost)
  wireframeFast: new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.72,
  }),
  // Fresnel Ghosted Exterior Shell for X-Ray Mode
  xrayShell: createFresnelXrayShellMaterial(),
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
  // Dimmed material for Exploded View "Isolate Part" mode (15% opacity)
  isolateDim: new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.55,
    metalness: 0.25,
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
  }),
};

export const SHARED_MAT_SET = new Set<THREE.Material>(Object.values(MODE_MATS));

export function createVehicleMaterials(paint: PaintOption, spec: VehicleSpec): VehicleMaterialSet {
  const tex = getSharedTextures();
  const isTrack = spec.category === 'formula_race' || spec.category === 'hypercar';

  return {
    paint: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(paint.hex),
      metalness: paint.metalness ?? 0.78,
      roughness: paint.roughness ?? 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.4,
    }),
    secondary: new THREE.MeshStandardMaterial({
      color: 0x151922,
      metalness: 0.32,
      roughness: 0.54,
    }),
    carbon: new THREE.MeshStandardMaterial({
      color: 0x222631,
      map: tex.carbon,
      metalness: 0.48,
      roughness: 0.30,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x0b1320,
      metalness: 0.12,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.84,
      ior: 1.52,
      reflectivity: 0.96,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xe8eef5,
      metalness: 0.96,
      roughness: 0.1,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x2a313e,
      metalness: 0.82,
      roughness: 0.34,
    }),
    alloy: new THREE.MeshStandardMaterial({
      color: isTrack ? 0x3e4654 : 0xc8d2de,
      metalness: 0.9,
      roughness: 0.2,
    }),
    goldFork: new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      metalness: 0.88,
      roughness: 0.2,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x1a1d22,
      bumpMap: tex.tireTread,
      bumpScale: 0.015,
      roughness: 0.86,
      metalness: 0.05,
    }),
    caliper: new THREE.MeshStandardMaterial({
      color: isTrack ? 0xef4444 : 0xdc2626,
      metalness: 0.52,
      roughness: 0.26,
    }),
    headlight: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe0f2fe,
      emissiveIntensity: 2.35,
      roughness: 0.1,
    }),
    taillight: new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1111,
      emissiveIntensity: 2.5,
      roughness: 0.14,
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

  built.root.clear();
}
