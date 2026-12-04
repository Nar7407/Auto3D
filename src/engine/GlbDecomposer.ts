import * as THREE from 'three';
import type {
  BuiltVehicle,
  ExplodedMicroNode,
  SubAssemblyKey,
  VehicleSpec,
  WheelNode,
} from '../types/vehicle';
import { createSubAssemblyRig } from './builders/builderUtils';
import { buildDetailedInternals } from './internals/DetailedPowertrainFactory';
import { createVehicleMaterials } from './materials';
import {
  buildPartInspectionInfos,
  computeMeshTelemetry,
  computeSmartExplodeOffsets,
  decorateWireframeAndMeta,
} from './VehicleFactory';

/**
 * Checks whether a baked mesh (already in vehicle-root local space with the vehicle at (0,0,0))
 * is a genuine, individual rolling road wheel rather than a steering wheel, wheel arch,
 * spare tire, brake light, or a monolithic combined multi-wheel mesh.
 */
function isGenuineIndividualWheelMesh(
  mesh: THREE.Mesh,
  localBox: THREE.Box3,
  overallSize: THREE.Vector3,
  isMoto: boolean
): boolean {
  const n = `${mesh.name} ${(mesh.parent && mesh.parent.name) || ''}`.toLowerCase();
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const matName = (mat?.name || '').toLowerCase();
  const combined = `${n} ${matName}`;

  if (
    /steer|steering|wheel_?arch|wheel_?well|wheelhouse|fender|mudguard|mudflap|flywheel|spare|brake_?light|tail_?light|spoiler|hood|bonnet|roof|door|seat|dash|mirror|windshield|glass|window/.test(
      combined
    )
  ) {
    return false;
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  localBox.getCenter(center);
  localBox.getSize(size);

  const safeH = Math.max(0.2, overallSize.y);
  const safeL = Math.max(0.5, overallSize.z);
  const safeW = Math.max(0.25, overallSize.x);

  if (center.y > safeH * 0.50 || localBox.min.y > safeH * 0.24) {
    return false;
  }

  if (size.z > safeL * 0.36) return false;
  if (size.y > safeH * 0.62) return false;
  if (!isMoto && size.x > safeW * 0.42) return false;
  if (isMoto && size.x > safeW * 0.72) return false;

  if (size.y < safeH * 0.10 || size.z < safeL * 0.04) return false;

  const hasWheelName = /wheel|tire|tyre|rim|rotor|hub|spoke|tread|alloy/.test(combined);
  if (hasWheelName) {
    const normAbsZ = Math.abs(center.z) / (safeL * 0.5);
    const normAbsX = Math.abs(center.x) / (safeW * 0.5);
    if (isMoto) return normAbsZ > 0.22;
    return normAbsZ > 0.18 && normAbsX > 0.35;
  }

  const normAbsZ = Math.abs(center.z) / (safeL * 0.5);
  const normAbsX = Math.abs(center.x) / (safeW * 0.5);
  const aspectYZ = size.y / Math.max(0.01, size.z);
  const looksCircular = aspectYZ > 0.72 && aspectYZ < 1.38;
  if (!looksCircular) return false;

  if (isMoto) {
    return center.y < safeH * 0.44 && normAbsZ > 0.40;
  }
  return center.y < safeH * 0.42 && normAbsX > 0.52 && normAbsZ > 0.28;
}

function classifyNonWheelMesh(
  mesh: THREE.Mesh,
  localBox: THREE.Box3,
  overallSize: THREE.Vector3
): SubAssemblyKey {
  const n = `${mesh.name} ${(mesh.parent && mesh.parent.name) || ''}`.toLowerCase();
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const matName = (mat?.name || '').toLowerCase();
  const combined = `${n} ${matName}`;

  if (/glass|window|windshield|windscreen|canopy|visor|interior|seat|cockpit|dash|steer|cabin/.test(combined)) {
    return 'cabin';
  }
  if (/wing|spoiler|diffuser|splitter|aero|bumper|grille|mirror|light|lamp|exhaust|tail/.test(combined)) {
    return 'aero';
  }
  if (/engine|motor|turbo|cylinder|manifold|block|powertrain/.test(combined)) return 'engine';
  if (/battery|fuel|tank|radiator|cooler/.test(combined)) return 'battery';
  if (/susp|shock|spring|fork|damper|wishbone|swingarm|caliper/.test(combined)) return 'suspension';
  if (/chassis|frame|underbody|floor|sill|axle|driveline|wheel|tire|tyre/.test(combined)) return 'frame';

  const center = new THREE.Vector3();
  localBox.getCenter(center);
  const normY = center.y / Math.max(0.1, overallSize.y);
  const normAbsZ = Math.abs(center.z) / Math.max(0.1, overallSize.z * 0.5);

  if (normY > 0.66) return 'cabin';
  if (normY < 0.16) return 'frame';
  if (normAbsZ > 0.74) return 'aero';
  return 'body';
}

function isLikelyBodyPaintMaterial(mat: THREE.Material, partKey: SubAssemblyKey): boolean {
  if (partKey !== 'body') return false;
  if (!(mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial)) {
    return false;
  }
  if (mat.transparent && mat.opacity < 0.9) return false;
  const n = (mat.name || '').toLowerCase();
  if (/glass|window|rubber|tire|tyre|chrome|steel|black|dark|interior|leather|light|emissive|grill/.test(n)) {
    return false;
  }
  if (/paint|body|carpaint|coat|shell|fairing|exterior|chassis_paint|primary/.test(n)) {
    return true;
  }
  return !mat.map;
}

/**
 * Computes a smart Tier-1 directional panel explode vector for named multi-part GLB children
 * (Hood, Doors, Roof, Front Splitter/Bumper, Rear Wing/Diffuser, Fenders, Glass).
 */
function inferNamedPanelExplode(
  mesh: THREE.Mesh,
  localBox: THREE.Box3,
  overallSize: THREE.Vector3
): { title: string; offset: [number, number, number]; system: string } | null {
  const n = `${mesh.name} ${(mesh.parent && mesh.parent.name) || ''}`.toLowerCase();
  const c = new THREE.Vector3();
  localBox.getCenter(c);
  const side = c.x >= 0 ? 1 : -1;

  if (/hood|bonnet|frunk/.test(n)) {
    return { title: 'Front Hood / Bonnet Panel', offset: [0, 0.56, 0.58], system: 'Exterior Panel' };
  }
  if (/door/.test(n)) {
    return {
      title: `${side > 0 ? 'Left' : 'Right'} Sculpted Door Shell`,
      offset: [side * 0.78, 0.12, 0],
      system: 'Body Closure',
    };
  }
  if (/roof|canopy|targa|sunroof/.test(n)) {
    return { title: 'Roof Panel & Structural Canopy', offset: [0, 0.88, -0.06], system: 'Passenger Cell' };
  }
  if (/windshield|glass|window/.test(n)) {
    return { title: 'Laminated Glazing Assembly', offset: [0, 0.72, c.z > 0 ? 0.24 : -0.24], system: 'Glazing' };
  }
  if (/front|splitter|grille|bumper_f/.test(n) || (c.z > overallSize.z * 0.34 && /bumper/.test(n))) {
    return { title: 'Front Aero Bumper & Splitter', offset: [0, 0.08, 0.76], system: 'Front Aerodynamics' };
  }
  if (/wing|spoiler|diffuser|rear|bumper_r/.test(n)) {
    return { title: 'Rear Diffuser & Aero Tail', offset: [0, 0.28, -0.82], system: 'Rear Aerodynamics' };
  }
  if (/fender|quarter/.test(n)) {
    return {
      title: `${side > 0 ? 'Left' : 'Right'} Sculpted Fender`,
      offset: [side * 0.54, 0.16, c.z > 0 ? 0.22 : -0.22],
      system: 'Exterior Bodywork',
    };
  }
  return null;
}

/**
 * Fast spatial triangle-index bucket partitioner (< 80ms) for single-mesh `.glb` models
 * (e.g., TRELLIS.2 / Tripo3D / Meshy <= 90k triangles).
 * Shares the original GPU vertex/normal/UV buffers across sub-meshes (zero vertex duplication!)
 * and separates Front Fascia/Hood, Cabin/Roof, Left Side, Right Side, Rear Tail/Diffuser,
 * and baked Wheel Arch regions so Exploded View separates clean exterior panels AND swaps in
 * sculpted multi-part Tire + Rim + Drilled Rotor + Caliper + Suspension assemblies!
 */
function spatialPartitionSingleMeshGlb(
  src: THREE.Mesh,
  spec: VehicleSpec,
  parts: Record<SubAssemblyKey, THREE.Group>,
  microNodes: ExplodedMicroNode[],
  isMoto: boolean
): { wheelShellMeshes: THREE.Mesh[] } | null {
  const geo = src.geometry;
  const posAttr = geo.attributes.position;
  if (!posAttr) return null;

  const indexAttr = geo.index;
  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  if (triCount < 60 || triCount > 90000) return null;

  // Bake world transform into a single shared cloned BufferGeometry (fast single pass)
  src.updateWorldMatrix(true, false);
  const sharedGeo = geo.clone();
  sharedGeo.applyMatrix4(src.matrixWorld);
  sharedGeo.computeBoundingBox();
  const box = sharedGeo.boundingBox;
  if (!box || box.isEmpty()) return null;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const bakedPos = sharedGeo.attributes.position;
  const bakedIdx = sharedGeo.index;

  // 6 spatial buckets: front_hood, cabin_roof, side_left, side_right, rear_tail, wheel_arches
  type BucketKey = 'front_hood' | 'cabin_roof' | 'side_left' | 'side_right' | 'rear_tail' | 'wheel_arches';
  const buckets: Record<BucketKey, number[]> = {
    front_hood: [],
    cabin_roof: [],
    side_left: [],
    side_right: [],
    rear_tail: [],
    wheel_arches: [],
  };

  const frontZ = spec.dims.wheelbase * 0.5;
  const rearZ = -spec.dims.wheelbase * 0.5;
  const wheelR = spec.dims.wheelRadius * 1.06;
  const wheelYMax = box.min.y + wheelR * 2.02;
  const wheelXMin = isMoto ? 0 : size.x * 0.24;

  const zFrontCut = center.z + size.z * 0.22;
  const zRearCut = center.z - size.z * 0.24;
  const yRoofCut = box.min.y + size.y * 0.58;

  for (let t = 0; t < triCount; t++) {
    const i0 = bakedIdx ? bakedIdx.getX(t * 3) : t * 3;
    const i1 = bakedIdx ? bakedIdx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = bakedIdx ? bakedIdx.getX(t * 3 + 2) : t * 3 + 2;

    const cx = (bakedPos.getX(i0) + bakedPos.getX(i1) + bakedPos.getX(i2)) / 3;
    const cy = (bakedPos.getY(i0) + bakedPos.getY(i1) + bakedPos.getY(i2)) / 3;
    const cz = (bakedPos.getZ(i0) + bakedPos.getZ(i1) + bakedPos.getZ(i2)) / 3;

    // Check if triangle centroid sits inside a wheel volume (so it hides cleanly during explode
    // while our sculpted multi-part Tire + Rim + Rotor + Caliper takes over!)
    const nearFrontAxle = Math.abs(cz - frontZ) < wheelR * 0.96;
    const nearRearAxle = Math.abs(cz - rearZ) < wheelR * 0.96;
    const inWheelBand = cy < wheelYMax && (isMoto ? Math.abs(cx) < size.x * 0.34 : Math.abs(cx) > wheelXMin);

    let key: BucketKey;
    if (inWheelBand && (nearFrontAxle || nearRearAxle)) {
      key = 'wheel_arches';
    } else if (cy > yRoofCut && cz < zFrontCut + size.z * 0.06 && cz > zRearCut - size.z * 0.04) {
      key = 'cabin_roof';
    } else if (cz >= zFrontCut) {
      key = 'front_hood';
    } else if (cz <= zRearCut) {
      key = 'rear_tail';
    } else if (cx >= center.x) {
      key = 'side_left';
    } else {
      key = 'side_right';
    }

    buckets[key].push(i0, i1, i2);
  }

  const bucketMeta: Array<{
    key: BucketKey;
    partKey: SubAssemblyKey;
    title: string;
    system: string;
    explodeOffset: [number, number, number];
    isWheelShell?: boolean;
  }> = [
    {
      key: 'front_hood',
      partKey: 'body',
      title: 'Front Fascia, Hood & Splitter',
      system: 'Front Bodywork',
      explodeOffset: [0, 0.28, 0.78],
    },
    {
      key: 'cabin_roof',
      partKey: 'cabin',
      title: 'Canopy, Glazing & Roof Structure',
      system: 'Passenger Cell',
      explodeOffset: [0, 0.86, -0.06],
    },
    {
      key: 'side_left',
      partKey: 'body',
      title: 'Left Side Panel, Door & Sill',
      system: 'Left Bodywork',
      explodeOffset: [0.76, 0.14, 0],
    },
    {
      key: 'side_right',
      partKey: 'body',
      title: 'Right Side Panel, Door & Sill',
      system: 'Right Bodywork',
      explodeOffset: [-0.76, 0.14, 0],
    },
    {
      key: 'rear_tail',
      partKey: 'aero',
      title: 'Rear Quarter, Diffuser & Aero Tail',
      system: 'Rear Aerodynamics',
      explodeOffset: [0, 0.24, -0.82],
    },
    {
      key: 'wheel_arches',
      partKey: 'body',
      title: 'Baked Exterior Wheel Regions',
      system: 'Exterior Shell',
      explodeOffset: [0, 0, 0],
      isWheelShell: true,
    },
  ];

  const wheelShellMeshes: THREE.Mesh[] = [];
  const totalKg = Math.round(spec.specs.weightLbs * 0.453592);

  for (const bm of bucketMeta) {
    const idxArr = buckets[bm.key];
    if (idxArr.length < 3) continue;

    // Share all attribute buffers from sharedGeo — only allocate a compact Uint32/Uint16 index array!
    const subGeo = new THREE.BufferGeometry();
    for (const attrName of Object.keys(sharedGeo.attributes)) {
      subGeo.setAttribute(attrName, sharedGeo.attributes[attrName]);
    }
    const maxVert = bakedPos.count;
    const typedIndices = maxVert > 65535 ? new Uint32Array(idxArr) : new Uint16Array(idxArr);
    subGeo.setIndex(new THREE.BufferAttribute(typedIndices, 1));
    subGeo.computeBoundingBox();
    subGeo.computeBoundingSphere();

    const subMesh = new THREE.Mesh(subGeo, src.material);
    subMesh.name = `glb_panel_${bm.key}`;
    subMesh.castShadow = true;
    subMesh.receiveShadow = true;

    if (bm.isWheelShell) {
      subMesh.userData.isGlbWheelShell = true;
      wheelShellMeshes.push(subMesh);
      parts.body.add(subMesh);
    } else {
      const grp = new THREE.Group();
      grp.name = `glb_tier1_${bm.key}`;
      grp.add(subMesh);
      parts[bm.partKey].add(grp);

      const id = `glb_shell_${bm.key}`;
      subMesh.userData.microId = id;
      microNodes.push({
        id,
        tier: 1,
        object: grp,
        parentPartKey: bm.partKey,
        restPos: [0, 0, 0],
        explodeOffset: bm.explodeOffset,
        title: bm.title,
        parentSystem: bm.system,
        material: spec.category === 'hypercar' ? 'Pre-Preg Carbon Composite Shell' : 'Stamped Aluminum Exterior Panel',
        weightKg: Math.max(8, Math.round(totalKg * 0.038)),
        operatingSpec: 'Class-A Surface · Flush Panel Gap 2.5mm',
        notes: 'Spatially partitioned exterior bodywork panel revealing internal CAD powertrain and braking assemblies.',
      });
    }
  }

  return { wheelShellMeshes };
}

/**
 * Converts a normalized GLTF/GLB Scene (already centered in X/Z and grounded at y = 0)
 * into a complete `BuiltVehicle`:
 * - Multi-part GLBs (`meshCount > 2`): wraps each genuine individual wheel corner in clean
 *   `steerPivot -> spinPivot` wrapper groups positioned at exact `wheelCenter` in `root` local
 *   space, maps named panels to Tier-1 explode vectors, and injects sculpted CAD internals.
 * - Single-mesh GLBs (TRELLIS.2 / Tripo3D / Meshy): partitions into 5 exterior body panels +
 *   wheel-arch masks in <80ms (or stays intact above 90k tris) and injects full sculpted
 *   Tire/Rim/Drilled-Rotor/Caliper/Suspension + Powertrain CAD internals (`internalOnly = true`)!
 */
export function decomposeGlbToBuiltVehicle(
  glbScene: THREE.Object3D,
  spec: VehicleSpec,
  paintIndex: number
): BuiltVehicle {
  const isMoto =
    spec.wheelCount === 2 ||
    spec.bodyArchetype === 'sport_bike' ||
    spec.bodyArchetype === 'cruiser_retro_bike';

  const paint = spec.paints[paintIndex] || spec.paints[0];
  const mats = createVehicleMaterials(paint, spec);
  const root = new THREE.Group();
  root.name = `glb_vehicle_${spec.id}`;

  const { parts, subDefs } = createSubAssemblyRig(isMoto);
  for (const def of subDefs) {
    root.add(parts[def.key]);
  }

  glbScene.updateMatrixWorld(true);
  const rawMeshes: THREE.Mesh[] = [];
  let totalTriangles = 0;
  glbScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      const pos = m.geometry?.attributes?.position;
      if (pos && pos.count >= 3) {
        rawMeshes.push(m);
        totalTriangles += m.geometry.index
          ? Math.floor(m.geometry.index.count / 3)
          : Math.floor(pos.count / 3);
      }
    }
  });

  const overallBox = new THREE.Box3().setFromObject(glbScene);
  const overallSize = new THREE.Vector3();
  overallBox.getSize(overallSize);

  const wheelNodes: WheelNode[] = [];
  const microNodes: ExplodedMicroNode[] = [];
  let glbWheelShellMeshes: THREE.Mesh[] = [];
  const paintMaterials: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> = [mats.paint];

  if (rawMeshes.length <= 2) {
    // Single-mesh / dual-mesh GLB (TRELLIS.2 / Tripo3D / Meshy)
    let partitioned = false;
    if (rawMeshes.length === 1 && totalTriangles <= 90000) {
      const src = rawMeshes[0];
      const matArr = Array.isArray(src.material) ? src.material : [src.material];
      for (const mm of matArr) {
        if (mm && isLikelyBodyPaintMaterial(mm, 'body')) {
          paintMaterials.push(mm as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial);
        }
      }
      const res = spatialPartitionSingleMeshGlb(src, spec, parts, microNodes, isMoto);
      if (res) {
        glbWheelShellMeshes = res.wheelShellMeshes;
        partitioned = true;
      }
    }

    if (!partitioned) {
      for (const src of rawMeshes) {
        src.castShadow = true;
        src.receiveShadow = true;
        const matArr = Array.isArray(src.material) ? src.material : [src.material];
        for (const mm of matArr) {
          if (mm instanceof THREE.MeshStandardMaterial || mm instanceof THREE.MeshPhysicalMaterial) {
            mm.envMapIntensity = Math.min(mm.envMapIntensity ?? 1.0, 0.85);
            if ((mm as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
              const phys = mm as THREE.MeshPhysicalMaterial;
              if (phys.clearcoat > 0.65) phys.clearcoat = 0.65;
              if (phys.clearcoat > 0.05 && phys.clearcoatRoughness < 0.18) phys.clearcoatRoughness = 0.18;
            }
          }
          if (mm && isLikelyBodyPaintMaterial(mm, 'body')) {
            paintMaterials.push(mm as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial);
          }
        }
      }
      parts.body.add(glbScene);
    }
  } else if (totalTriangles > 60000) {
    // Ultra-high-poly multi-mesh GLB: preserve hierarchy with zero CPU vertex transforms (<100ms)
    for (const src of rawMeshes) {
      src.castShadow = true;
      src.receiveShadow = true;
      const matArr = Array.isArray(src.material) ? src.material : [src.material];
      for (const mm of matArr) {
        if (mm instanceof THREE.MeshStandardMaterial || mm instanceof THREE.MeshPhysicalMaterial) {
          mm.envMapIntensity = Math.min(mm.envMapIntensity ?? 1.0, 0.85);
          if ((mm as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
            const phys = mm as THREE.MeshPhysicalMaterial;
            if (phys.clearcoat > 0.65) phys.clearcoat = 0.65;
            if (phys.clearcoat > 0.05 && phys.clearcoatRoughness < 0.18) phys.clearcoatRoughness = 0.18;
          }
        }
        if (mm && isLikelyBodyPaintMaterial(mm, 'body')) {
          paintMaterials.push(mm as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial);
        }
      }
    }
    parts.body.add(glbScene);
  } else {
    // Multi-Part GLB: bake each child mesh into vehicle-root rest space (0, 0, 0)
    const wheelBuckets: Array<{
      mesh: THREE.Mesh;
      center: THREE.Vector3;
      size: THREE.Vector3;
    }> = [];
    let namedPanelIdx = 0;

    for (const src of rawMeshes) {
      src.updateWorldMatrix(true, false);
      const bakedGeo = src.geometry.clone();
      bakedGeo.applyMatrix4(src.matrixWorld);
      bakedGeo.computeBoundingBox();

      const localBox = bakedGeo.boundingBox || new THREE.Box3();
      const isWheel = isGenuineIndividualWheelMesh(src, localBox, overallSize, isMoto);
      const partKey: SubAssemblyKey = isWheel
        ? 'wheels'
        : classifyNonWheelMesh(src, localBox, overallSize);

      const clonedMat = Array.isArray(src.material)
        ? src.material.map((mm) => mm.clone())
        : src.material
          ? src.material.clone()
          : mats.paint;

      const matArr = Array.isArray(clonedMat) ? clonedMat : [clonedMat];
      for (const mm of matArr) {
        if (mm instanceof THREE.MeshStandardMaterial || mm instanceof THREE.MeshPhysicalMaterial) {
          mm.envMapIntensity = Math.min(mm.envMapIntensity ?? 1.0, 0.85);
          if ((mm as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
            const phys = mm as THREE.MeshPhysicalMaterial;
            if (phys.clearcoat > 0.65) phys.clearcoat = 0.65;
            if (phys.clearcoat > 0.05 && phys.clearcoatRoughness < 0.18) phys.clearcoatRoughness = 0.18;
          }
          if (mm.emissiveIntensity > 1.5 && /headlight|lamp|light/i.test(mm.name || src.name)) {
            mm.emissiveIntensity = 1.4;
          }
        }
        if (isLikelyBodyPaintMaterial(mm, partKey)) {
          paintMaterials.push(mm as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial);
        }
      }

      const bakedMesh = new THREE.Mesh(bakedGeo, clonedMat);
      bakedMesh.name = src.name || `glb_${partKey}`;
      bakedMesh.castShadow = true;
      bakedMesh.receiveShadow = true;

      if (partKey === 'wheels') {
        const c = new THREE.Vector3();
        const s = new THREE.Vector3();
        localBox.getCenter(c);
        localBox.getSize(s);
        wheelBuckets.push({ mesh: bakedMesh, center: c, size: s });
      } else {
        const panelHint = inferNamedPanelExplode(src, localBox, overallSize);
        if (panelHint) {
          const panelGrp = new THREE.Group();
          panelGrp.add(bakedMesh);
          parts[partKey].add(panelGrp);
          const id = `glb_named_${namedPanelIdx++}`;
          bakedMesh.userData.microId = id;
          microNodes.push({
            id,
            tier: 1,
            object: panelGrp,
            parentPartKey: partKey,
            restPos: [0, 0, 0],
            explodeOffset: panelHint.offset,
            title: panelHint.title,
            parentSystem: panelHint.system,
            material: 'OEM Painted Body / Composite Assembly',
            weightKg: 14,
            operatingSpec: 'Factory CAD Node · Exact Fitment',
            notes: `Separated directly from .glb child mesh "${src.name || partKey}" during Tier-1 teardown.`,
          });
        } else {
          parts[partKey].add(bakedMesh);
        }
      }
    }

    // Group individual wheel corner meshes cleanly into FL/FR/RL/RR (or F/R for bikes)
    type CornerId = 'fl' | 'fr' | 'rl' | 'rr' | 'f' | 'r';
    const cornerMap = new Map<
      CornerId,
      Array<{ mesh: THREE.Mesh; center: THREE.Vector3; size: THREE.Vector3 }>
    >();

    for (const wb of wheelBuckets) {
      let cid: CornerId;
      if (isMoto) {
        cid = wb.center.z >= 0 ? 'f' : 'r';
      } else if (wb.center.z >= 0) {
        cid = wb.center.x >= 0 ? 'fl' : 'fr';
      } else {
        cid = wb.center.x >= 0 ? 'rl' : 'rr';
      }
      const list = cornerMap.get(cid) || [];
      list.push(wb);
      cornerMap.set(cid, list);
    }

    // Wrap each verified corner wheel cluster in `steerPivot -> spinPivot` at exact `wheelCenter`
    for (const [cid, items] of cornerMap.entries()) {
      const combinedBox = new THREE.Box3();
      for (const it of items) {
        it.mesh.geometry.computeBoundingBox();
        if (it.mesh.geometry.boundingBox) combinedBox.union(it.mesh.geometry.boundingBox);
      }
      const wc = new THREE.Vector3();
      const ws = new THREE.Vector3();
      combinedBox.getCenter(wc);
      combinedBox.getSize(ws);

      const isCompactWheel =
        ws.z <= overallSize.z * 0.38 &&
        ws.y <= overallSize.y * 0.65 &&
        wc.y <= overallSize.y * 0.50 &&
        combinedBox.min.y <= overallSize.y * 0.25;

      if (!isCompactWheel) {
        for (const it of items) {
          parts.frame.add(it.mesh);
        }
        continue;
      }

      const steerPivot = new THREE.Group();
      steerPivot.name = `wheel_steer_${cid}`;
      steerPivot.position.copy(wc);
      steerPivot.userData.restX = wc.x;
      steerPivot.userData.restY = wc.y;
      steerPivot.userData.restZ = wc.z;

      const spinPivot = new THREE.Group();
      spinPivot.name = `wheel_spin_${cid}`;
      steerPivot.add(spinPivot);

      for (const it of items) {
        it.mesh.geometry.translate(-wc.x, -wc.y, -wc.z);
        spinPivot.add(it.mesh);
      }
      parts.wheels.add(steerPivot);

      const side = cid === 'fl' || cid === 'rl' ? 1 : cid === 'fr' || cid === 'rr' ? -1 : 0;
      const front = cid === 'f' || cid === 'fl' || cid === 'fr';
      wheelNodes.push({
        pivot: steerPivot,
        spin: spinPivot,
        localX: wc.x,
        localZ: wc.z,
        baseY: wc.y,
        radius: Math.max(0.22, ws.y * 0.5),
        front,
        side,
      });

      // Register GLB wheel pivot as a Tier-2 micro-node (moves outward on explode, returns EXACTLY to restPos!)
      microNodes.push({
        id: `glb_wheel_${cid}`,
        tier: 2,
        object: steerPivot,
        parentPartKey: 'wheels',
        restPos: [wc.x, wc.y, wc.z],
        explodeOffset: [
          isMoto ? (front ? 0 : 0) : side * 0.62,
          0,
          isMoto ? (front ? 0.54 : -0.54) : front ? 0.14 : -0.14,
        ],
        title: `${cid.toUpperCase()} Rolling Wheel & Tire Assembly`,
        parentSystem: 'Rolling Assembly',
        material: 'Forged Alloy Rim / Silica-Compound Tire',
        weightKg: isMoto ? 9 : 19,
        operatingSpec: `${Math.round(ws.y * 1000)}mm Outer Diameter · Balanced`,
        notes: 'Exact .glb wheel node wrapped in steerPivot -> spinPivot with locked rest coordinates.',
      });
    }
  }

  // Inject zero-box sculpted CAD internals (hidden in Showcase & Drive Mode, revealed in X-Ray & Exploded View)
  const internalMicroNodes = buildDetailedInternals({
    spec,
    mats,
    parts,
    isMoto,
    scale: isMoto ? 0.62 : 0.90,
    injectWheels: wheelNodes.length === 0,
    injectSuspension: parts.suspension.children.length === 0,
    injectCabinAndCooling: true,
    markInternalOnly: true,
  });
  microNodes.push(...internalMicroNodes);

  computeSmartExplodeOffsets(parts, subDefs, isMoto);
  // NEVER generate EdgesGeometry on GLB load (lazy on Wireframe click, skipped for >60k tris)
  const { wireLines, meshMeta } = decorateWireframeAndMeta(parts, subDefs, 18, true);
  const partInfos = buildPartInspectionInfos(spec, isMoto);
  const meshTelemetry = computeMeshTelemetry(root, spec, true);

  return {
    root,
    spec,
    isMoto,
    isGlb: true,
    parts,
    subDefs,
    partInfos,
    microNodes,
    glbWheelShellMeshes,
    meshTelemetry,
    wheelNodes,
    paintMaterials,
    mats,
    wireLines,
    wireEdgesBuilt: false,
    meshMeta,
  };
}
