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

  // Strict exclusions: interior steering wheels, fenders/arches, spare wheels, brake lights, etc.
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

  // Must sit in the lower chassis wheel zone (never up near the hood/roof/cabin)
  if (center.y > safeH * 0.50 || localBox.min.y > safeH * 0.24) {
    return false;
  }

  // Must be compact like a SINGLE wheel — rejects combined 4-wheel meshes spanning width or wheelbase!
  if (size.z > safeL * 0.36) return false;
  if (size.y > safeH * 0.62) return false;
  if (!isMoto && size.x > safeW * 0.42) return false;
  if (isMoto && size.x > safeW * 0.72) return false;

  // Reject tiny specks or degenerate sliver geometry
  if (size.y < safeH * 0.10 || size.z < safeL * 0.04) return false;

  const hasWheelName = /wheel|tire|tyre|rim|rotor|hub|spoke|tread|alloy/.test(combined);
  if (hasWheelName) {
    // Still require wheel to be plausibly positioned near front/rear axles
    const normAbsZ = Math.abs(center.z) / (safeL * 0.5);
    const normAbsX = Math.abs(center.x) / (safeW * 0.5);
    if (isMoto) return normAbsZ > 0.22;
    return normAbsZ > 0.18 && normAbsX > 0.35;
  }

  // Spatial heuristic fallback for unnamed multi-part wheel meshes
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
 * Injects authentic scaled internal powertrain, EV battery/fuel cell, chassis rails, and suspension
 * coilovers inside `.glb` models so X-Ray and Exploded View reveal rich engineering internals
 * while remaining completely hidden (`userData.internalOnly = true`) during Showcase & Drive Mode.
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

  // For single-mesh / high-poly fast-path GLBs where `parts.wheels` has no separated wheel child nodes,
  // inject lightweight modular brake rotor + wheel hub assemblies (`internalOnly = true`) so X-Ray
  // and Exploded View show complete rolling/braking internals while Showcase & Drive Mode stay 100% intact!
  if (parts.wheels.children.length === 0) {
    const wheelInternalGroup = new THREE.Group();
    const wheelCoords: Array<[number, number, number]> = isMoto
      ? [
          [0, r, frontZ],
          [0, r, rearZ],
        ]
      : [
          [track, r, frontZ],
          [-track, r, frontZ],
          [track, r, rearZ],
          [-track, r, rearZ],
        ];
    const rotorGeo = new THREE.CylinderGeometry(r * 0.56, r * 0.56, 0.04, 18);
    rotorGeo.rotateZ(Math.PI / 2);
    const ringGeo = new THREE.TorusGeometry(r * 0.82, r * 0.14, 10, 22);
    ringGeo.rotateY(Math.PI / 2);
    const caliperGeo = new THREE.BoxGeometry(0.1, r * 0.32, r * 0.22);

    for (const [wx, wy, wz] of wheelCoords) {
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      const rotor = new THREE.Mesh(rotorGeo, mats.chrome);
      const rim = new THREE.Mesh(ringGeo, mats.alloy);
      const caliper = new THREE.Mesh(caliperGeo, mats.caliper);
      caliper.position.set(0, r * 0.12, -r * 0.34);
      wg.add(rotor, rim, caliper);
      wheelInternalGroup.add(wg);
    }
    wheelInternalGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.userData.internalOnly = true;
    });
    parts.wheels.add(wheelInternalGroup);
  }
}

/**
 * Converts a normalized GLTF/GLB Scene (already centered in X/Z and grounded at y = 0)
 * into a complete `BuiltVehicle`:
 * - Multi-part GLBs (`meshCount > 2`): wraps each genuine individual wheel corner in clean
 *   `steerPivot -> spinPivot` wrapper groups positioned at the wheel's exact bounding-box center
 *   `wheelCenter` in `root` local space, with the wheel geometry centered at `(0, 0, 0)` inside
 *   `spinPivot` and `pivot.userData.restX/restY/restZ` locked to exact rest coordinates.
 * - Single-mesh GLBs (`meshCount <= 2`, e.g. TRELLIS.2 / Tripo3D / Meshy) or GLBs without
 *   separated wheel child nodes: keeps the unified `.glb` mesh 100% intact in `parts.body`
 *   without detaching or spawning floating wheel meshes on top of the vehicle!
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
  const paintMaterials: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> = [mats.paint];

  // Fast-Path Decomposition (<200ms):
  // For high-poly GLBs (> 40,000 triangles, e.g. TRELLIS.2 or raw Sketchfab exports) OR monolithic single-mesh GLBs,
  // keep the normalized GLB hierarchy intact in `parts.body` WITHOUT cloning/transforming hundreds of thousands
  // of vertices on the CPU, and inject lightweight internal modular assemblies for X-Ray & Exploded View.
  if (totalTriangles > 40000 || rawMeshes.length <= 2) {
    for (const src of rawMeshes) {
      src.castShadow = true;
      src.receiveShadow = true;
      const matArr = Array.isArray(src.material) ? src.material : [src.material];
      for (const mm of matArr) {
        if (mm && isLikelyBodyPaintMaterial(mm, 'body')) {
          paintMaterials.push(mm as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial);
        }
      }
    }
    parts.body.add(glbScene);
  } else {
    // Low/Medium-Poly Multi-Part GLB: bake each child mesh into vehicle-root rest space (0, 0, 0)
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

      // Final safety check: if combined corner cluster is abnormally tall/long/high (not a compact wheel),
      // leave its meshes stationary inside `parts.frame` so they NEVER detach or float!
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
        // Center geometry at (0,0,0) inside spinPivot so rest world coords === exact original .glb coords!
        it.mesh.geometry.translate(-wc.x, -wc.y, -wc.z);
        spinPivot.add(it.mesh);
      }
      parts.wheels.add(steerPivot);

      wheelNodes.push({
        pivot: steerPivot,
        spin: spinPivot,
        localX: wc.x,
        localZ: wc.z,
        baseY: wc.y,
        radius: Math.max(0.22, ws.y * 0.5),
        front: cid === 'f' || cid === 'fl' || cid === 'fr',
        side: cid === 'fl' || cid === 'rl' ? 1 : cid === 'fr' || cid === 'rr' ? -1 : 0,
      });
    }
  }

  // Note: If wheelNodes.length === 0 (e.g. single-mesh TRELLIS.2 / Tripo3D GLB), we deliberately
  // DO NOT spawn detached synthetic wheel meshes on top of the body. DriveSimulator samples
  // virtual ground contact probes directly from `spec.dims` while keeping the unified mesh intact!

  // Inject authentic internal powertrain & suspension (hidden in Showcase & Drive Mode, revealed in X-Ray & Exploded View)
  injectInternalPowertrainForGlb(spec, parts, mats, isMoto);

  computeSmartExplodeOffsets(parts, subDefs, isMoto);
  // NEVER generate EdgesGeometry on GLB load (lazy on Wireframe click, skipped for >60k triangles)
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
    meshTelemetry,
    wheelNodes,
    paintMaterials,
    mats,
    wireLines,
    wireEdgesBuilt: false,
    meshMeta,
  };
}
