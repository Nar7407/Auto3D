import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { decomposeGlbToBuiltVehicle } from '../engine/GlbDecomposer';
import type { BuiltVehicle, VehicleSpec } from '../types/vehicle';

export type GlbLoadStage = 'Reading GLB...' | 'Parsing Geometry...' | 'Uploading to GPU...';

// Singleton decoders instantiated ONCE at module/app startup — never recreated per file!
let sharedDracoLoader: DRACOLoader | null = null;
let sharedKtx2Loader: KTX2Loader | null = null;
let sharedGltfLoader: GLTFLoader | null = null;
let ktx2Detected = false;

const DRACO_CDN_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
const BASIS_CDN_PATH = 'https://unpkg.com/three@0.174.0/examples/jsm/libs/basis/';

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'bumpMap',
  'alphaMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
] as const;

/**
 * Yields to the browser paint/event loop so loading overlays and animations stay responsive
 * before heavy parsing or GPU upload operations.
 */
export function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    if (
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function' &&
      typeof document !== 'undefined' &&
      !document.hidden
    ) {
      window.requestAnimationFrame(() => {
        window.setTimeout(resolve, 0);
      });
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/**
 * Instantiates and preloads singleton DRACOLoader (Web Workers), MeshoptDecoder, and KTX2Loader once.
 * Call once at WebGLRenderer startup so decoders are warm before any `.glb` is attached.
 */
export function preloadModelDecoders(renderer?: THREE.WebGLRenderer): GLTFLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(DRACO_CDN_PATH);
    sharedDracoLoader.setDecoderConfig({ type: 'wasm' });
    sharedDracoLoader.setWorkerLimit(Math.min(4, navigator.hardwareConcurrency || 2));
    sharedDracoLoader.preload();
  }

  if (!sharedKtx2Loader) {
    sharedKtx2Loader = new KTX2Loader();
    sharedKtx2Loader.setTranscoderPath(BASIS_CDN_PATH);
  }

  if (renderer && !ktx2Detected) {
    try {
      sharedKtx2Loader.detectSupport(renderer);
      ktx2Detected = true;
    } catch {
      // Ignore if running under software WebGL without compressed texture extensions
    }
  }

  if (!sharedGltfLoader) {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(sharedDracoLoader);
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.setKTX2Loader(sharedKtx2Loader);
    sharedGltfLoader = loader;
  }

  return sharedGltfLoader;
}

/**
 * Traverses all textures in a loaded GLB scene and downscales any oversized image (> 1024px)
 * onto an offscreen canvas, capping `anisotropy = 4` and enabling mipmaps for 60 FPS GPU performance.
 */
function optimizeGlbTextures(root: THREE.Object3D, maxSize = 1024): void {
  const seen = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const mat of mats) {
      if (!mat) continue;
      const rec = mat as unknown as Record<string, unknown>;
      for (const key of MATERIAL_TEXTURE_KEYS) {
        const val = rec[key];
        if (!val || !(val as THREE.Texture).isTexture) continue;
        const tex = val as THREE.Texture;
        if (seen.has(tex)) continue;
        seen.add(tex);

        tex.anisotropy = Math.min(4, tex.anisotropy || 4);
        tex.generateMipmaps = true;

        // Skip compressed textures (KTX2) — only downscale uncompressed raster images
        if ((tex as THREE.CompressedTexture).isCompressedTexture) continue;

        const img = tex.image as
          | HTMLImageElement
          | HTMLCanvasElement
          | ImageBitmap
          | { width?: number; height?: number }
          | undefined;

        const w = img?.width ?? 0;
        const h = img?.height ?? 0;
        if (w > maxSize || h > maxSize) {
          const scale = maxSize / Math.max(w, h);
          const nw = Math.max(1, Math.round(w * scale));
          const nh = Math.max(1, Math.round(h * scale));
          try {
            const canvas = document.createElement('canvas');
            canvas.width = nw;
            canvas.height = nh;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(img as CanvasImageSource, 0, 0, nw, nh);
              // Free ImageBitmap source immediately if present
              if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
                img.close();
              }
              tex.image = canvas;
              tex.needsUpdate = true;
            }
          } catch {
            // Keep original texture if canvas draw fails
          }
        }
      }
    }
  });
}

/**
 * Loads a `.glb` / `.gltf` Blob directly via `URL.createObjectURL(blob)` (zero Base64 conversion),
 * immediately revokes the object URL after parsing, downscales oversized >1024px textures,
 * auto-orients/normalizes/grounds the model, and runs fast-path decomposition (<200ms even on high-poly TRELLIS.2 models).
 */
export async function loadGlbBlobAsBuiltVehicle(
  blob: Blob,
  spec: VehicleSpec,
  paintIndex: number,
  onStage?: (stage: GlbLoadStage) => void
): Promise<BuiltVehicle> {
  onStage?.('Reading GLB...');
  await yieldToMainThread();

  const objectUrl = URL.createObjectURL(blob);
  let gltfScene: THREE.Object3D | null = null;
  try {
    const loader = preloadModelDecoders();
    const gltf = await loader.loadAsync(objectUrl);
    gltfScene = gltf.scene || gltf.scenes[0] || null;
  } finally {
    // Revoke Blob URL immediately after parsing completes
    URL.revokeObjectURL(objectUrl);
  }

  if (!gltfScene) {
    throw new Error('GLB file contained no 3D scene');
  }

  onStage?.('Parsing Geometry...');
  await yieldToMainThread();

  // Downscale any oversized >1024px textures & cap anisotropy = 4 before GPU upload
  optimizeGlbTextures(gltfScene, 1024);

  // Wrap in normalization pivot to orient along +Z, scale to spec length, center X/Z, and ground min.y === 0
  const wrapper = new THREE.Group();
  wrapper.add(gltfScene);
  wrapper.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(wrapper);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  // Auto-orient: if vehicle longest horizontal axis is X instead of Z, rotate 90 deg around Y
  if (rawSize.x > rawSize.z * 1.15) {
    gltfScene.rotation.y += Math.PI / 2;
    wrapper.updateMatrixWorld(true);
  }

  const orientedBox = new THREE.Box3().setFromObject(wrapper);
  const orientedSize = new THREE.Vector3();
  orientedBox.getSize(orientedSize);

  const maxHoriz = Math.max(0.01, orientedSize.z, orientedSize.x);
  const targetLen = Math.max(1.8, spec.dims.length);
  const scaleFactor = targetLen / maxHoriz;
  gltfScene.scale.multiplyScalar(scaleFactor);
  wrapper.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  // Center X and Z at 0, ground lowest tire/wheel strictly at y = 0
  gltfScene.position.x -= scaledCenter.x;
  gltfScene.position.z -= scaledCenter.z;
  gltfScene.position.y -= scaledBox.min.y;
  wrapper.updateMatrixWorld(true);

  const built = decomposeGlbToBuiltVehicle(wrapper, spec, paintIndex);

  onStage?.('Uploading to GPU...');
  await yieldToMainThread();

  return built;
}

/**
 * Quickly inspects a local `.glb` File/Blob via Object URL to preview triangle & mesh count,
 * immediately disposing temporary geometries/materials/textures and revoking the Object URL.
 */
export async function inspectGlbStats(
  blob: Blob
): Promise<{ triangles: number; meshes: number; sizeMb: string }> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const loader = preloadModelDecoders();
    const gltf = await loader.loadAsync(objectUrl);
    let triangles = 0;
    let meshes = 0;
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();

    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        meshes++;
        const m = o as THREE.Mesh;
        const g = m.geometry;
        if (g?.attributes?.position) {
          triangles += g.index
            ? Math.floor(g.index.count / 3)
            : Math.floor(g.attributes.position.count / 3);
        }
        if (g && !disposedGeos.has(g)) {
          g.dispose();
          disposedGeos.add(g);
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat && !disposedMats.has(mat)) {
            const rec = mat as unknown as Record<string, unknown>;
            for (const key of MATERIAL_TEXTURE_KEYS) {
              const t = rec[key];
              if (t && (t as THREE.Texture).isTexture) {
                (t as THREE.Texture).dispose();
              }
            }
            mat.dispose();
            disposedMats.add(mat);
          }
        }
      }
    });
    return {
      triangles,
      meshes,
      sizeMb: (blob.size / (1024 * 1024)).toFixed(2),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
