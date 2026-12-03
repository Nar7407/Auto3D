import * as THREE from 'three';
import type {
  BuiltVehicle,
  SubAssemblyKey,
  VehicleSpec,
  WheelNode,
} from '../types/vehicle';
import {
  addBox,
  createSubAssemblyRig,
  makeHelixGeometry,
  makeTube,
  type BuilderContext,
} from './builders/builderUtils';
import { buildSignaturePowertrain } from './features/PowertrainXRayBuilder';
import { createVehicleMaterials } from './materials';
import {
  buildPartInspectionInfos,
  computeMeshTelemetry,
  computeSmartExplodeOffsets,
  decorateWireframeAndMeta,
} from './VehicleFactory';

function classifyMeshByNameAndBounds(
  mesh: THREE.Mesh,
  localBox: THREE.Box3,
  overallSize: THREE.Vector3,
  isMoto: boolean
): SubAssemblyKey {
  const n = `${mesh.name} ${(mesh.parent && mesh.parent.name) || ''}`.toLowerCase();
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const matName = (mat?.name || '').toLowerCase();
  const combined = `${n} ${matName}`;

  if (/wheel|tire|tyre|rim|brake|caliper|rotor|hub|spoke/.test(combined)) return 'wheels';
  if (/glass|window|windshield|windscreen|canopy|visor|interior|seat|cockpit|dash|steer|cabin/.test(combined)) {
    return 'cabin';
  }
  if (/wing|spoiler|diffuser|splitter|aero|bumper|grille|mirror|light|lamp|exhaust|tail/.test(combined)) {
    return 'aero';
  }
  if (/engine|motor|turbo|cylinder|manifold|block|powertrain/.test(combined)) return 'engine';
  if (/battery|fuel|tank|radiator|cooler/.test(combined)) return 'battery';
  if (/susp|shock|spring|fork|damper|wishbone|swingarm/.test(combined)) return 'suspension';
  if (/chassis|frame|underbody|floor|sill|axle|driveline/.test(combined)) return 'frame';

  // Spatial heuristic fallback
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  localBox.getCenter(center);
  localBox.getSize(size);

  const normY = center.y / Math.max(0.1, overallSize.y);
  const normAbsZ = Math.abs(center.z) / Math.max(0.1, overallSize.z * 0.5);
  const normAbsX = Math.abs(center.x) / Math.max(0.1, overallSize.x * 0.5);

  if (
    normY < 0.36 &&
    size.y < overallSize.y * 0.65 &&
    ((isMoto && normAbsZ > 0.38) || (!isMoto && normAbsX > 0.42 && normAbsZ > 0.25))
  ) {
    return 'wheels';
  }
  if (normY > 0.66) return 'cabin';
  if (normY < 0.18) return 'frame';
  if (normAbsZ > 0.72) return 'aero';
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
  // If the material has no diffuse map (solid color) or is metallic glossy, allow tinting
  return !mat.map;
}

/**
 * Spatial triangle splitter for single-mesh or low-mesh-count GLBs (e.g. TRELLIS.2, Tripo3D, Meshy).
 * Partitions triangles in normalized vehicle coordinates into distinct sub-assemblies so
 * Exploded View, Wireframe, X-Ray, and Drive Mode spinning wheels work seamlessly!
 */
function splitSingleMeshSpatially(
  sourceMeshes: THREE.Mesh[],
  overallBox: THREE.Box3,
  isMoto: boolean,
  parts: Record<SubAssemblyKey, THREE.Group>,
  wheelNodes: WheelNode[],
  paintMaterials: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>
): void {
  const size = new THREE.Vector3();
  overallBox.getSize(size);
  const halfL = Math.max(0.5, size.z * 0.5);
  const halfW = Math.max(0.25, size.x * 0.5);
  const H = Math.max(0.5, size.y);

  type BucketKey =
    | 'wheel_fl'
    | 'wheel_fr'
    | 'wheel_rl'
    | 'wheel_rr'
    | 'wheel_f'
    | 'wheel_r'
    | 'cabin'
    | 'aero'
    | 'frame'
    | 'body';

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const centroid = new THREE.Vector3();

  for (const srcMesh of sourceMeshes) {
    srcMesh.updateWorldMatrix(true, false);
    const geom = srcMesh.geometry.index ? srcMesh.geometry.toNonIndexed() : srcMesh.geometry.clone();
    geom.applyMatrix4(srcMesh.matrixWorld);

    const posAttr = geom.attributes.position as THREE.BufferAttribute;
    const normAttr = geom.attributes.normal as THREE.BufferAttribute | undefined;
    const uvAttr = geom.attributes.uv as THREE.BufferAttribute | undefined;

    const buckets: Record<
      BucketKey,
      { pos: number[]; norm: number[]; uv: number[] }
    > = {
      wheel_fl: { pos: [], norm: [], uv: [] },
      wheel_fr: { pos: [], norm: [], uv: [] },
      wheel_rl: { pos: [], norm: [], uv: [] },
      wheel_rr: { pos: [], norm: [], uv: [] },
      wheel_f: { pos: [], norm: [], uv: [] },
      wheel_r: { pos: [], norm: [], uv: [] },
      cabin: { pos: [], norm: [], uv: [] },
      aero: { pos: [], norm: [], uv: [] },
      frame: { pos: [], norm: [], uv: [] },
      body: { pos: [], norm: [], uv: [] },
    };

    const triCount = Math.floor(posAttr.count / 3);
    const frontWheelZ = halfL * (isMoto ? 0.54 : 0.46);
    const rearWheelZ = -halfL * (isMoto ? 0.54 : 0.46);
    const wheelZoneR = isMoto ? halfL * 0.34 : halfL * 0.25;
    const wheelMaxY = H * (isMoto ? 0.52 : 0.48);

    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3;
      const i1 = t * 3 + 1;
      const i2 = t * 3 + 2;

      vA.fromBufferAttribute(posAttr, i0);
      vB.fromBufferAttribute(posAttr, i1);
      vC.fromBufferAttribute(posAttr, i2);
      centroid.copy(vA).add(vB).add(vC).multiplyScalar(1 / 3);

      let target: BucketKey = 'body';

      if (isMoto) {
        if (centroid.y < wheelMaxY && Math.abs(centroid.z - frontWheelZ) < wheelZoneR && centroid.z > 0.15) {
          target = 'wheel_f';
        } else if (centroid.y < wheelMaxY && Math.abs(centroid.z - rearWheelZ) < wheelZoneR && centroid.z < -0.15) {
          target = 'wheel_r';
        } else if (centroid.y > H * 0.68) {
          target = 'cabin';
        } else if (centroid.z < -halfL * 0.52 || centroid.z > halfL * 0.58) {
          target = 'aero';
        } else if (centroid.y < H * 0.28) {
          target = 'frame';
        }
      } else {
        const nearOuterX = Math.abs(centroid.x) > halfW * 0.56;
        const inWheelY = centroid.y < wheelMaxY;
        if (inWheelY && nearOuterX && Math.abs(centroid.z - frontWheelZ) < wheelZoneR) {
          target = centroid.x >= 0 ? 'wheel_fl' : 'wheel_fr';
        } else if (inWheelY && nearOuterX && Math.abs(centroid.z - rearWheelZ) < wheelZoneR) {
          target = centroid.x >= 0 ? 'wheel_rl' : 'wheel_rr';
        } else if (centroid.y > H * 0.62 && Math.abs(centroid.z) < halfL * 0.52) {
          target = 'cabin';
        } else if (centroid.y < H * 0.16) {
          target = 'frame';
        } else if (centroid.z > halfL * 0.72 || centroid.z < -halfL * 0.72) {
          target = 'aero';
        }
      }

      const b = buckets[target];
      for (const idx of [i0, i1, i2]) {
        b.pos.push(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
        if (normAttr) {
          b.norm.push(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx));
        }
        if (uvAttr) {
          b.uv.push(uvAttr.getX(idx), uvAttr.getY(idx));
        }
      }
    }

    const baseMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
    const clonedBodyMat = baseMat ? baseMat.clone() : new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
    if (
      clonedBodyMat instanceof THREE.MeshStandardMaterial ||
      clonedBodyMat instanceof THREE.MeshPhysicalMaterial
    ) {
      if (!clonedBodyMat.map) {
        paintMaterials.push(clonedBodyMat);
      }
    }

    const makeSubMesh = (bKey: BucketKey): THREE.Mesh | null => {
      const b = buckets[bKey];
      if (b.pos.length < 9) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      if (b.norm.length === b.pos.length) {
        g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
      } else {
        g.computeVertexNormals();
      }
      if (b.uv.length === (b.pos.length / 3) * 2) {
        g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      }
      const m = new THREE.Mesh(g, bKey === 'body' ? clonedBodyMat : baseMat.clone());
      m.castShadow = true;
      m.receiveShadow = true;
      m.name = `${srcMesh.name || 'mesh'}_${bKey}`;
      return m;
    };

    // Add non-wheel buckets to sub-assembly groups
    const nonWheelKeys: Array<[BucketKey, SubAssemblyKey]> = [
      ['body', 'body'],
      ['cabin', 'cabin'],
      ['aero', 'aero'],
      ['frame', 'frame'],
    ];
    for (const [bk, pk] of nonWheelKeys) {
      const m = makeSubMesh(bk);
      if (m) parts[pk].add(m);
    }

    // Wrap each wheel bucket around its own center so it spins & steers authentically in Drive Mode
    const wheelBuckets: Array<{ key: BucketKey; front: boolean; side: number }> = isMoto
      ? [
          { key: 'wheel_f', front: true, side: 0 },
          { key: 'wheel_r', front: false, side: 0 },
        ]
      : [
          { key: 'wheel_fl', front: true, side: 1 },
          { key: 'wheel_fr', front: true, side: -1 },
          { key: 'wheel_rl', front: false, side: 1 },
          { key: 'wheel_rr', front: false, side: -1 },
        ];

    for (const wb of wheelBuckets) {
      const m = makeSubMesh(wb.key);
      if (!m) continue;
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox;
      if (!bb) continue;
      const wc = new THREE.Vector3();
      const ws = new THREE.Vector3();
      bb.getCenter(wc);
      bb.getSize(ws);

      // Re-center wheel geometry around (0,0,0) so spin.rotation.x rotates cleanly around axle
      m.geometry.translate(-wc.x, -wc.y, -wc.z);

      const pivot = new THREE.Group();
      pivot.position.copy(wc);
      const spin = new THREE.Group();
      spin.add(m);
      pivot.add(spin);
      parts.wheels.add(pivot);

      wheelNodes.push({
        pivot,
        spin,
        localX: wc.x,
        localZ: wc.z,
        baseY: wc.y,
        radius: Math.max(0.24, ws.y * 0.5),
        front: wb.front,
        side: wb.side,
      });
    }

    geom.dispose();
  }
}

/**
 * Injects authentic scaled internal powertrain, EV battery/fuel cell, chassis rails, and suspension
 * coilovers inside `.glb` models so X-Ray and Exploded View reveal rich engineering internals
 * while remaining completely hidden (`userData.internalOnly = true`) during Showcase mode.
 */
function injectInternalPowertrainForGlb(
  spec: VehicleSpec,
  parts: Record<SubAssemblyKey, THREE.Group>,
  mats: ReturnType<typeof createVehicleMaterials>,
  isMoto: boolean
): void {
  const needsEngine = parts.engine.children.length === 0;
  const needsBattery = parts.battery.children.length === 0;
  const needsSuspension = parts.suspension.children.length === 0;
  const needsAxles = parts.axles.children.length === 0;

  if (!needsEngine && !needsBattery && !needsSuspension && !needsAxles) return;

  const frontZ = spec.dims.wheelbase * 0.5;
  const rearZ = -spec.dims.wheelbase * 0.5;
  const r = spec.dims.wheelRadius;
  const gc = spec.dims.groundClearance;
  const track = isMoto ? 0 : spec.dims.width * 0.42;

  const tempEng = new THREE.Group();
  const tempBat = new THREE.Group();
  const tempCtx: BuilderContext = {
    spec,
    mats,
    trimIndex: 0,
    parts: {
      ...parts,
      engine: needsEngine ? tempEng : new THREE.Group(),
      battery: needsBattery ? tempBat : new THREE.Group(),
    },
    wheelNodes: [],
  };

  if (needsEngine || needsBattery) {
    buildSignaturePowertrain(tempCtx, {
      frontZ,
      rearZ,
      scale: isMoto ? 0.55 : 0.88,
    });
    if (needsEngine) {
      tempEng.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.userData.internalOnly = true;
      });
      parts.engine.add(tempEng);
    }
    if (needsBattery) {
      tempBat.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.userData.internalOnly = true;
      });
      parts.battery.add(tempBat);
    }
  }

  if (needsAxles) {
    const axleGroup = new THREE.Group();
    if (isMoto) {
      const fork = makeTube(
        [
          [0, r, frontZ],
          [0, spec.dims.height * 0.72, frontZ - 0.25],
        ],
        0.028,
        mats.goldFork,
        8
      );
      axleGroup.add(fork);
    } else {
      for (const zPos of [frontZ, rearZ]) {
        const axle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.036, 0.036, track * 1.72, 10),
          mats.darkMetal
        );
        axle.rotation.z = Math.PI / 2;
        axle.position.set(0, r, zPos);
        axleGroup.add(axle);
      }
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.038, 0.038, Math.abs(frontZ - rearZ), 10),
        mats.chrome
      );
      shaft.rotation.x = Math.PI / 2;
      shaft.position.set(0, Math.max(r * 0.85, gc + 0.12), 0);
      axleGroup.add(shaft);
    }
    axleGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.userData.internalOnly = true;
    });
    parts.axles.add(axleGroup);
  }

  if (needsSuspension) {
    const suspGroup = new THREE.Group();
    if (isMoto) {
      const spring = new THREE.Mesh(makeHelixGeometry(0.042, 0.26, 5, 0.009), mats.spring);
      spring.position.set(0, r + 0.16, rearZ + 0.34);
      spring.rotation.x = 0.45;
      suspGroup.add(spring);
    } else {
      const corners = [
        [track, frontZ, 1],
        [-track, frontZ, -1],
        [track, rearZ, 1],
        [-track, rearZ, -1],
      ];
      for (const [cx, cz, side] of corners) {
        const innerX = side * track * 0.42;
        const outerX = cx - side * 0.14;
        suspGroup.add(
          makeTube(
            [
              [innerX, r + 0.06, cz + 0.14],
              [outerX, r + 0.03, cz],
              [innerX, r + 0.06, cz - 0.14],
            ],
            0.02,
            mats.darkMetal,
            6
          )
        );
        const spring = new THREE.Mesh(makeHelixGeometry(0.044, 0.24, 5, 0.01), mats.spring);
        spring.position.set(THREE.MathUtils.lerp(innerX, outerX, 0.55), r + 0.18, cz);
        suspGroup.add(spring);
      }
      addBox(suspGroup, track * 1.1, 0.05, spec.dims.wheelbase * 0.7, mats.darkMetal, 0, gc + 0.1, 0);
    }
    suspGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.userData.internalOnly = true;
    });
    parts.suspension.add(suspGroup);
  }
}

/**
 * Converts a normalized GLTF/GLB Scene into a complete `BuiltVehicle` supporting:
 * - Case A: Multi-part GLBs (`meshCount > 2`) with semantic & spatial classification + wheel pivots
 * - Case B: Single-mesh GLBs (`meshCount <= 2`, e.g. TRELLIS.2 / Tripo3D / Meshy) via spatial triangle splitting
 * - Internal Powertrain & Suspension injection for X-Ray & Exploded View
 * - Live factory paint swatch tinting + CAD Wireframe + Drive Mode spinning/steering wheels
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

  // Collect all source meshes from the already-normalized GLB scene
  glbScene.updateMatrixWorld(true);
  const rawMeshes: THREE.Mesh[] = [];
  glbScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      if (m.geometry && m.geometry.attributes.position && m.geometry.attributes.position.count >= 3) {
        rawMeshes.push(m);
      }
    }
  });

  const overallBox = new THREE.Box3().setFromObject(glbScene);
  const overallSize = new THREE.Vector3();
  overallBox.getSize(overallSize);

  const wheelNodes: WheelNode[] = [];
  const paintMaterials: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> = [mats.paint];

  if (rawMeshes.length <= 2) {
    // CASE B: Single-Mesh / Monolithic GLB (TRELLIS.2 / Tripo3D / Meshy)
    splitSingleMeshSpatially(rawMeshes, overallBox, isMoto, parts, wheelNodes, paintMaterials);
  } else {
    // CASE A: Multi-Part GLB
    const wheelBuckets: Array<{
      mesh: THREE.Mesh;
      center: THREE.Vector3;
      size: THREE.Vector3;
    }> = [];

    for (const src of rawMeshes) {
      src.updateWorldMatrix(true, false);
      const bakedGeo = src.geometry.clone();
      bakedGeo.applyMatrix4(src.matrixWorld);
      bakedGeo.computeBoundingBox();

      const localBox = bakedGeo.boundingBox || new THREE.Box3();
      const partKey = classifyMeshByNameAndBounds(src, localBox, overallSize, isMoto);

      const clonedMat = Array.isArray(src.material)
        ? src.material.map((mm) => mm.clone())
        : src.material
          ? src.material.clone()
          : mats.paint;

      const matArr = Array.isArray(clonedMat) ? clonedMat : [clonedMat];
      for (const mm of matArr) {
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
        parts[partKey].add(bakedMesh);
      }
    }

    // Group wheel meshes by quadrant (FL, FR, RL, RR or F, R for bikes) around true local pivots
    type CornerId = 'fl' | 'fr' | 'rl' | 'rr' | 'f' | 'r';
    const cornerMap = new Map<CornerId, Array<{ mesh: THREE.Mesh; center: THREE.Vector3; size: THREE.Vector3 }>>();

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

      const pivot = new THREE.Group();
      pivot.position.copy(wc);
      const spin = new THREE.Group();
      pivot.add(spin);

      for (const it of items) {
        it.mesh.geometry.translate(-wc.x, -wc.y, -wc.z);
        spin.add(it.mesh);
      }
      parts.wheels.add(pivot);

      wheelNodes.push({
        pivot,
        spin,
        localX: wc.x,
        localZ: wc.z,
        baseY: wc.y,
        radius: Math.max(0.24, ws.y * 0.5),
        front: cid === 'f' || cid === 'fl' || cid === 'fr',
        side: cid === 'fl' || cid === 'rl' ? 1 : cid === 'fr' || cid === 'rr' ? -1 : 0,
      });
    }
  }

  // Fallback synthetic wheel nodes if a GLB has unusual bounding dimensions so Drive Mode still rides smoothly
  if (wheelNodes.length === 0) {
    const fz = spec.dims.wheelbase * 0.5;
    const rz = -spec.dims.wheelbase * 0.5;
    const r = spec.dims.wheelRadius;
    const trk = isMoto ? 0 : spec.dims.width * 0.44;
    const fallbackCoords = isMoto
      ? [
          { x: 0, z: fz, front: true, side: 0 },
          { x: 0, z: rz, front: false, side: 0 },
        ]
      : [
          { x: trk, z: fz, front: true, side: 1 },
          { x: -trk, z: fz, front: true, side: -1 },
          { x: trk, z: rz, front: false, side: 1 },
          { x: -trk, z: rz, front: false, side: -1 },
        ];
    for (const fc of fallbackCoords) {
      const pivot = new THREE.Group();
      pivot.position.set(fc.x, r, fc.z);
      const spin = new THREE.Group();
      pivot.add(spin);
      parts.wheels.add(pivot);
      wheelNodes.push({
        pivot,
        spin,
        localX: fc.x,
        localZ: fc.z,
        baseY: r,
        radius: r,
        front: fc.front,
        side: fc.side,
      });
    }
  }

  // Inject authentic internal powertrain & suspension (hidden in Showcase, revealed in X-Ray & Exploded View)
  injectInternalPowertrainForGlb(spec, parts, mats, isMoto);

  computeSmartExplodeOffsets(parts, subDefs, isMoto);
  const { wireLines, meshMeta } = decorateWireframeAndMeta(parts, subDefs, 18);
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
    meshTelemetry,
    wheelNodes,
    paintMaterials,
    mats,
    wireLines,
    meshMeta,
  };
}
