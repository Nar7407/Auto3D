import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { decomposeGlbToBuiltVehicle } from '../engine/GlbDecomposer';
import type { BuiltVehicle, VehicleSpec } from '../types/vehicle';

let sharedGltfLoader: GLTFLoader | null = null;

function getGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) {
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
    loader.setDRACOLoader(draco);
    sharedGltfLoader = loader;
  }
  return sharedGltfLoader;
}

/**
 * Loads a `.glb` / `.gltf` Blob via GLTFLoader + DRACOLoader, auto-orients the vehicle along +Z,
 * normalizes its length to `spec.dims.length`, centers X/Z at 0, grounds lowest vertex strictly
 * at `y = 0`, and decomposes it into a full `BuiltVehicle` compatible with Showcase, Wireframe,
 * X-Ray, Exploded View, Paint Swatches, and Drive Mode.
 */
export async function loadGlbBlobAsBuiltVehicle(
  blob: Blob,
  spec: VehicleSpec,
  paintIndex: number
): Promise<BuiltVehicle> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const loader = getGltfLoader();
    const gltf = await loader.loadAsync(objectUrl);
    const glbRoot = gltf.scene || gltf.scenes[0];
    if (!glbRoot) {
      throw new Error('GLB file contained no 3D scene');
    }

    // Wrap in normalization pivot to orient, scale, center, and ground cleanly
    const wrapper = new THREE.Group();
    wrapper.add(glbRoot);
    wrapper.updateMatrixWorld(true);

    const rawBox = new THREE.Box3().setFromObject(wrapper);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    // Auto-orient: if vehicle longest horizontal axis is X instead of Z, rotate 90 deg around Y
    if (rawSize.x > rawSize.z * 1.15) {
      glbRoot.rotation.y += Math.PI / 2;
      wrapper.updateMatrixWorld(true);
    }

    const orientedBox = new THREE.Box3().setFromObject(wrapper);
    const orientedSize = new THREE.Vector3();
    orientedBox.getSize(orientedSize);

    const maxHoriz = Math.max(0.01, orientedSize.z, orientedSize.x);
    const targetLen = Math.max(1.8, spec.dims.length);
    const scaleFactor = targetLen / maxHoriz;
    glbRoot.scale.multiplyScalar(scaleFactor);
    wrapper.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(wrapper);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);

    // Center X and Z at 0, ground lowest tire/wheel strictly at y = 0
    glbRoot.position.x -= scaledCenter.x;
    glbRoot.position.z -= scaledCenter.z;
    glbRoot.position.y -= scaledBox.min.y;
    wrapper.updateMatrixWorld(true);

    const built = decomposeGlbToBuiltVehicle(wrapper, spec, paintIndex);
    return built;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Quickly inspects a local `.glb` File/Blob to preview triangle & mesh count before saving.
 */
export async function inspectGlbStats(
  blob: Blob
): Promise<{ triangles: number; meshes: number; sizeMb: string }> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const loader = getGltfLoader();
    const gltf = await loader.loadAsync(objectUrl);
    let triangles = 0;
    let meshes = 0;
    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        meshes++;
        const g = (o as THREE.Mesh).geometry;
        if (g?.attributes?.position) {
          triangles += g.index
            ? Math.floor(g.index.count / 3)
            : Math.floor(g.attributes.position.count / 3);
        }
        g?.dispose();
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
