import * as THREE from 'three';
import type {
  BuiltVehicle,
  MeshTelemetry,
  PartInspectionInfo,
  SubAssemblyDef,
  SubAssemblyKey,
  VehicleSpec,
  ViewMode,
  XRaySubsystem,
} from '../types/vehicle';
import { createSubAssemblyRig, type BuilderContext } from './builders/builderUtils';
import { buildCruiserRetroBike } from './builders/buildCruiserRetroBike';
import { buildFormulaRace } from './builders/buildFormulaRace';
import { buildHypercar } from './builders/buildHypercar';
import { buildSedanCoupe } from './builders/buildSedanCoupe';
import { buildSportBike } from './builders/buildSportBike';
import { buildSuvTruck } from './builders/buildSuvTruck';
import { createVehicleMaterials, disposeVehicle, MODE_MATS } from './materials';

export interface ViewModeOptions {
  xrayFilters?: Record<XRaySubsystem, boolean>;
  isolatePartKey?: SubAssemblyKey | null;
  explodeAmount?: number;
}

/**
 * Generates authentic engineering metadata for each sub-assembly so clicking any part
 * in Exploded View opens a detailed Part Inspection Card.
 */
export function buildPartInspectionInfos(
  spec: VehicleSpec,
  isMoto: boolean
): Record<SubAssemblyKey, PartInspectionInfo> {
  const totalKg = Math.round(spec.specs.weightLbs * 0.453592);
  const isCarbonTrack = spec.category === 'hypercar' || spec.category === 'formula_race';
  const isEV = spec.engineType === 'electric';
  const cyl = spec.visualDNA.internalLayout.cylinderCount;

  const pct = (fraction: number) => Math.max(2, Math.round(totalKg * fraction));

  if (isMoto) {
    return {
      body: {
        key: 'body',
        title: 'Aerodynamic Fairings & Cowling',
        subsystem: 'Exterior Bodywork',
        material: isCarbonTrack ? 'Autoclave Dry Carbon Fiber' : 'ABS / Pre-Preg Composite Panels',
        weightKg: pct(0.09),
        notes: 'Wind-tunnel sculpted fairing channels intake air to ram-air ducts while minimizing drag.',
      },
      cabin: {
        key: 'cabin',
        title: 'Rider Cockpit, Clip-Ons & Saddle',
        subsystem: 'Ergonomics & Controls',
        material: 'Forged Aluminum / Alcantara Foam',
        weightKg: pct(0.07),
        notes: 'TFT telemetry cluster, billet triple-clamp steering crown, and sculpted ergonomic saddle.',
      },
      frame: {
        key: 'frame',
        title: 'Tubular Trellis / Twin-Spar Frame',
        subsystem: 'Structural Chassis',
        material: 'Chromoly Steel / Die-Cast Aluminum Alloy',
        weightKg: pct(0.16),
        notes: 'Uses the engine block as a stressed member for optimal torsional rigidity and agile cornering.',
      },
      axles: {
        key: 'axles',
        title: 'Inverted Forks & Rear Swingarm',
        subsystem: 'Driveline & Articulation',
        material: 'CNC Billet Aluminum & Titanium Axles',
        weightKg: pct(0.11),
        notes: 'High-rigidity dual-sided swingarm and hollow-bore axles reduce unsprung mass.',
      },
      wheels: {
        key: 'wheels',
        title: 'Forged Wheels, Rotors & Tires',
        subsystem: 'Rolling Assembly',
        material: 'Forged Magnesium / Dual 330mm Brembo Steel Discs',
        weightKg: pct(0.15),
        notes: 'Lightweight multi-spoke rims minimize gyroscopic inertia for rapid flickability.',
      },
      suspension: {
        key: 'suspension',
        title: 'Öhlins USD Dampers & Monoshock',
        subsystem: 'Suspension & Damping',
        material: 'TiN-Coated Fork Tubes / Progressive Coil',
        weightKg: pct(0.07),
        notes: 'Fully adjustable preload, rebound, and high/low-speed compression damping.',
      },
      engine: {
        key: 'engine',
        title: isEV ? 'High-Torque Brushless E-Motor' : `${cyl} Powerplant & Exhaust`,
        subsystem: 'Powertrain',
        material: 'Sand-Cast Aluminum Block / Titanium Exhaust',
        weightKg: pct(0.24),
        notes: `${spec.engineDesc} producing ${spec.specs.hp} HP with titanium swept exhaust headers.`,
      },
      battery: {
        key: 'battery',
        title: isEV ? 'High-Voltage Li-Ion Battery Pack' : 'Sculpted Fuel Cell & Radiator',
        subsystem: 'Energy & Thermal',
        material: isEV ? 'Pouch Lithium Cells / Liquid Cooling' : 'Hydroformed Aluminum Tank',
        weightKg: pct(0.08),
        notes: 'Centralized mass packaging positioned low inside the frame for neutral handling balance.',
      },
      aero: {
        key: 'aero',
        title: 'Downforce Winglets & Tail Cowl',
        subsystem: 'Aerodynamics',
        material: 'Pre-Preg Carbon Fiber',
        weightKg: pct(0.03),
        notes: 'Generates front-wheel anti-wheelie downforce under hard acceleration above 180 km/h.',
      },
    };
  }

  return {
    body: {
      key: 'body',
      title: 'Sculpted Exterior Body Shell',
      subsystem: 'Exterior Bodywork',
      material: isCarbonTrack ? 'Autoclave Carbon-Kevlar Composite' : 'Stamped Aluminum & High-Strength Steel',
      weightKg: pct(0.17),
      notes: 'Double-curved fenders, recessed intake ducts, and flush glazing minimize turbulent wake.',
    },
    cabin: {
      key: 'cabin',
      title: 'Glasshouse Canopy & Cockpit',
      subsystem: 'Passenger Cell',
      material: 'Laminated Acoustic Glass / Carbon Buckets',
      weightKg: pct(0.12),
      notes: 'Reinforced rollover safety cell with panoramic laminated glass and bolster-contoured seating.',
    },
    frame: {
      key: 'frame',
      title: isCarbonTrack ? 'Carbon Fiber Monocoque Tub' : 'Hydroformed Chassis & Subframe',
      subsystem: 'Structural Chassis',
      material: isCarbonTrack ? 'T1000 Carbon Monocoque & Honeycomb' : 'High-Strength Boron Steel / Cast Aluminum',
      weightKg: pct(0.18),
      notes: 'High torsional rigidity core with integrated front/rear crash energy absorption structures.',
    },
    axles: {
      key: 'axles',
      title: `${spec.drivetrain} Driveline & Half-Shafts`,
      subsystem: 'Drivetrain',
      material: 'Forged Chromoly Shafts & E-Diff Housing',
      weightKg: pct(0.07),
      notes: 'Torque-vectoring differential and low-inertia driveshaft maximize traction out of corners.',
    },
    wheels: {
      key: 'wheels',
      title: 'Forged Alloy Wheels & Carbon-Ceramic Brakes',
      subsystem: 'Rolling & Braking',
      material: 'Forged Aluminum Rims / 6-Piston Monobloc Calipers',
      weightKg: pct(0.11),
      notes: 'Ventilated drilled rotors dissipate thermal load cleanly through unobstructed open spokes.',
    },
    suspension: {
      key: 'suspension',
      title: 'Double-Wishbone Adaptive Suspension',
      subsystem: 'Suspension & Handling',
      material: 'Forged Aluminum Control Arms / Magnetorheological Dampers',
      weightKg: pct(0.07),
      notes: 'Independent multi-link geometry maintains optimal camber curve across bump and rebound.',
    },
    engine: {
      key: 'engine',
      title: isEV ? 'Dual-Motor E-Axle & SiC Inverters' : `${cyl} Engine Block & Exhaust`,
      subsystem: 'Powertrain',
      material: isEV ? 'Permanent-Magnet Motors / Silicon-Carbide Inverter' : 'Cast Aluminum Block / Inconel Headers',
      weightKg: pct(0.15),
      notes: `${spec.engineDesc} rated at ${spec.specs.hp} HP (0–60 mph in ${spec.specs.zeroToSixty.toFixed(1)}s).`,
    },
    battery: {
      key: 'battery',
      title: isEV ? 'Under-Floor Prismatic Battery Array' : 'Fuel Cell, Hybrid Pack & Cooling',
      subsystem: 'Energy & Thermal',
      material: isEV ? '800V Structural Cell-to-Pack / Copper Busbars' : 'Kevlar Bladder Cell & Aluminum Radiators',
      weightKg: pct(0.09),
      notes: 'Positioned low within the wheelbase to lower center of gravity and equalize weight distribution.',
    },
    aero: {
      key: 'aero',
      title: 'Active Aero, Splitter & Rear Diffuser',
      subsystem: 'Aerodynamics',
      material: 'Exposed Twill Carbon Fiber',
      weightKg: pct(0.04),
      notes: 'Venturi underbody diffuser channels and rear wing balance high-speed downforce and drag.',
    },
  };
}

/**
 * Counts real triangles, vertices, and active sub-assemblies and computes realistic aerodynamic
 * Drag Coefficient (Cd) and Frontal Area (m²) for the Wireframe Telemetry HUD.
 */
export function computeMeshTelemetry(
  root: THREE.Object3D,
  spec: VehicleSpec,
  isGlb: boolean
): MeshTelemetry {
  let triangles = 0;
  let vertices = 0;
  const activeSubs = new Set<string>();

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const geo = mesh.geometry;
      if (geo) {
        const pos = geo.attributes.position;
        if (pos) {
          vertices += pos.count;
          if (geo.index) {
            triangles += Math.floor(geo.index.count / 3);
          } else {
            triangles += Math.floor(pos.count / 3);
          }
        }
      }
      if (mesh.userData.partKey) {
        activeSubs.add(String(mesh.userData.partKey));
      }
    }
  });

  // Realistic category-based Cd & frontal area
  let dragCd = 0.31;
  if (spec.subVariant === 'f1') dragCd = 0.78;
  else if (spec.subVariant === 'lmp' || spec.subVariant === 'gt3') dragCd = 0.42;
  else if (spec.category === 'hypercar') dragCd = 0.28;
  else if (spec.engineType === 'electric' && spec.category === 'sports_sedan') dragCd = 0.21;
  else if (spec.category === 'sports_sedan') dragCd = 0.27;
  else if (spec.category === 'suv_truck') dragCd = 0.44;
  else if (spec.category === 'motorcycle') dragCd = spec.subVariant === 'superbike' ? 0.36 : 0.54;

  const areaCoeff = spec.wheelCount === 2 ? 0.62 : spec.category === 'suv_truck' ? 0.84 : 0.79;
  const frontalAreaM2 = Number((spec.dims.width * spec.dims.height * areaCoeff).toFixed(2));

  return {
    triangles,
    vertices,
    subAssemblies: Math.max(1, activeSubs.size),
    dragCd,
    frontalAreaM2,
    isGlb,
  };
}

/**
 * Computes exact local bounding-box centers & non-overlapping radial separation vectors
 * for every sub-assembly, recording `baseMinY` so Exploded View clamps every part strictly
 * above the studio floor (`minY >= 0.05`).
 */
export function computeSmartExplodeOffsets(
  parts: Record<SubAssemblyKey, THREE.Group>,
  subDefs: SubAssemblyDef[],
  isMoto: boolean
): void {
  const vehicleBox = new THREE.Box3();
  const partBoxes = new Map<SubAssemblyKey, THREE.Box3>();

  for (const def of subDefs) {
    const g = parts[def.key];
    g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g);
    if (!b.isEmpty()) {
      partBoxes.set(def.key, b);
      vehicleBox.union(b);
    }
  }

  const vehCenter = new THREE.Vector3(0, isMoto ? 0.6 : 0.72, 0);
  if (!vehicleBox.isEmpty()) {
    vehicleBox.getCenter(vehCenter);
  }

  // Dedicated radial-tiered separation vectors guarantee zero clipping between assemblies
  const presetDirs: Record<SubAssemblyKey, [number, number, number]> = isMoto
    ? {
        cabin: [0, 1.25, -0.22],
        body: [0, 0.82, 0.42],
        aero: [0, 0.56, -0.92],
        battery: [0, 0.78, -0.04],
        frame: [0, 0.24, 0],
        engine: [0.85, 0.14, 0.04],
        suspension: [-0.82, 0.18, -0.18],
        axles: [0, 0.04, 0.68],
        wheels: [0, -0.34, 0],
      }
    : {
        cabin: [0, 1.85, -0.18],
        body: [0, 1.08, 0.06],
        aero: [0, 0.72, -1.42],
        engine: [0, 0.42, 1.28],
        frame: [0, 0.06, 0],
        suspension: [0, -0.10, 0.68],
        axles: [0, -0.32, 0],
        battery: [0, -0.58, -0.22],
        wheels: [0, -0.44, 0],
      };

  const partCenter = new THREE.Vector3();
  const dir = new THREE.Vector3();

  for (const def of subDefs) {
    const b = partBoxes.get(def.key);
    const base = presetDirs[def.key] || def.offset;

    if (b && !b.isEmpty()) {
      b.getCenter(partCenter);
      def.baseMinY = b.min.y;
      def.baseCenter = [partCenter.x, partCenter.y, partCenter.z];

      // Blend outward radial direction from vehicle center with deterministic tier offset
      dir.copy(partCenter).sub(vehCenter);
      if (dir.lengthSq() > 0.001) {
        dir.normalize();
      } else {
        dir.set(0, 1, 0);
      }

      const radialBoost = isMoto ? 0.22 : 0.34;
      def.offset = [
        base[0] + dir.x * radialBoost,
        base[1] + Math.max(-0.12, dir.y * radialBoost * 0.6),
        base[2] + dir.z * radialBoost,
      ];
    } else {
      def.baseMinY = 0.2;
      def.baseCenter = [0, vehCenter.y, 0];
      def.offset = [...base];
    }
  }
}

/**
 * Populates `meshMeta` and optionally attaches crisp CAD-grade EdgesGeometry overlays.
 * For `.glb` models, pass `skipEdges = true` so load never blocks the main thread;
 * edges are generated lazily on first Wireframe activation (or skipped for >60k tris).
 */
export function decorateWireframeAndMeta(
  parts: Record<SubAssemblyKey, THREE.Group>,
  subDefs: SubAssemblyDef[],
  edgeAngleDeg = 16,
  skipEdges = false
): {
  wireLines: THREE.LineSegments[];
  meshMeta: BuiltVehicle['meshMeta'];
} {
  const wireLines: THREE.LineSegments[] = [];
  const meshMeta: BuiltVehicle['meshMeta'] = [];

  for (const def of subDefs) {
    const group = parts[def.key];
    const meshesToDecorate: THREE.Mesh[] = [];
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshesToDecorate.push(obj as THREE.Mesh);
      }
    });

    for (const mesh of meshesToDecorate) {
      mesh.userData.partKey = def.key;
      meshMeta.push({
        mesh,
        partKey: def.key,
        origMat: mesh.material,
        xrayRole: def.xrayRole,
      });

      if (!skipEdges) {
        const vertCount = mesh.geometry?.attributes?.position?.count ?? 0;
        const angle = vertCount > 18000 ? 22 : edgeAngleDeg;
        try {
          const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, angle);
          const line = new THREE.LineSegments(edgesGeo, MODE_MATS.wireLine);
          line.visible = false;
          line.renderOrder = 2;
          mesh.add(line);
          wireLines.push(line);
        } catch {
          // Skip malformed non-indexed degenerate geometry safely
        }
      }
    }
  }

  return { wireLines, meshMeta };
}

/**
 * Lazily builds `EdgesGeometry` overlays ONLY when Wireframe mode is requested
 * AND total model triangles are <= 60,000. Models above 60,000 triangles use lightweight
 * `material.wireframe = true` (`MODE_MATS.wireframeFast`) so the browser never hangs.
 */
function ensureLazyWireframeEdges(built: BuiltVehicle): void {
  if (built.wireEdgesBuilt) return;
  built.wireEdgesBuilt = true;

  if (built.meshTelemetry.triangles > 60000) {
    return;
  }

  for (const item of built.meshMeta) {
    const mesh = item.mesh;
    const vertCount = mesh.geometry?.attributes?.position?.count ?? 0;
    const angle = vertCount > 18000 ? 24 : 18;
    try {
      const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, angle);
      const line = new THREE.LineSegments(edgesGeo, MODE_MATS.wireLine);
      line.visible = false;
      line.renderOrder = 2;
      mesh.add(line);
      built.wireLines.push(line);
    } catch {
      // Skip degenerate geometry safely
    }
  }
}

/**
 * Strictly disposes any previous BuiltVehicle, clears the container group,
 * and constructs a brand-new procedural 3D model using the dedicated archetype builder.
 */
export function buildVehicleModel(
  spec: VehicleSpec,
  paintIndex: number,
  trimIndex: number,
  previous?: BuiltVehicle | null
): BuiltVehicle {
  if (previous) {
    if (previous.root.parent) {
      previous.root.parent.remove(previous.root);
    }
    disposeVehicle(previous);
  }

  const paint = spec.paints[paintIndex] || spec.paints[0];
  const mats = createVehicleMaterials(paint, spec);
  const isMoto =
    spec.wheelCount === 2 ||
    spec.bodyArchetype === 'sport_bike' ||
    spec.bodyArchetype === 'cruiser_retro_bike';

  const root = new THREE.Group();
  root.name = `vehicle_${spec.id}`;

  const { parts, subDefs } = createSubAssemblyRig(isMoto);
  for (const def of subDefs) {
    root.add(parts[def.key]);
  }

  const ctx: BuilderContext = {
    spec,
    mats,
    trimIndex,
    parts,
    wheelNodes: [],
  };

  switch (spec.bodyArchetype) {
    case 'hypercar':
      buildHypercar(ctx);
      break;
    case 'sedan_coupe':
      buildSedanCoupe(ctx);
      break;
    case 'suv_truck':
      buildSuvTruck(ctx);
      break;
    case 'formula_race':
      buildFormulaRace(ctx);
      break;
    case 'sport_bike':
      buildSportBike(ctx);
      break;
    case 'cruiser_retro_bike':
      buildCruiserRetroBike(ctx);
      break;
  }

  computeSmartExplodeOffsets(parts, subDefs, isMoto);
  const { wireLines, meshMeta } = decorateWireframeAndMeta(parts, subDefs, 16);
  const partInfos = buildPartInspectionInfos(spec, isMoto);
  const meshTelemetry = computeMeshTelemetry(root, spec, false);

  return {
    root,
    spec,
    isMoto,
    isGlb: false,
    parts,
    subDefs,
    partInfos,
    meshTelemetry,
    wheelNodes: ctx.wheelNodes,
    paintMaterials: [mats.paint],
    mats,
    wireLines,
    wireEdgesBuilt: true,
    meshMeta,
  };
}

export function applyVehicleViewMode(
  built: BuiltVehicle,
  mode: ViewMode,
  opts: ViewModeOptions = {}
): void {
  const isWire = mode === 'wireframe';
  const isXray = mode === 'xray';
  const filters = opts.xrayFilters;
  const isolateKey = opts.isolatePartKey ?? null;
  const explodeAmt = opts.explodeAmount ?? 0;
  const useFastGpuWireframe = built.meshTelemetry.triangles > 60000;

  if (isWire) {
    ensureLazyWireframeEdges(built);
  }

  for (const line of built.wireLines) {
    const parentMesh = line.parent as THREE.Mesh | null;
    const isInternalOnly = Boolean(parentMesh?.userData?.internalOnly);
    if (isInternalOnly && !isXray && explodeAmt <= 0.04) {
      line.visible = false;
      continue;
    }
    if (isolateKey && parentMesh?.userData?.partKey && parentMesh.userData.partKey !== isolateKey) {
      line.visible = false;
      continue;
    }
    line.visible = isWire && !useFastGpuWireframe;
  }

  for (const item of built.meshMeta) {
    const isInternalOnly = Boolean(item.mesh.userData.internalOnly);
    // Injected internal powertrain/suspension inside single-mesh GLBs stay hidden in assembled Showcase
    if (isInternalOnly) {
      item.mesh.visible = isXray || explodeAmt > 0.04;
    } else {
      item.mesh.visible = true;
    }

    if (isolateKey && item.partKey !== isolateKey) {
      item.mesh.material = MODE_MATS.isolateDim;
      item.mesh.castShadow = false;
      continue;
    }

    if (isWire) {
      item.mesh.material = useFastGpuWireframe ? MODE_MATS.wireframeFast : MODE_MATS.wireFill;
      item.mesh.castShadow = false;
    } else if (isXray) {
      item.mesh.castShadow = false;
      switch (item.xrayRole) {
        case 'shell':
          item.mesh.material = MODE_MATS.xrayShell;
          break;
        case 'engine':
          item.mesh.material = filters && !filters.engine ? MODE_MATS.xrayDimmed : MODE_MATS.xrayEngine;
          break;
        case 'battery':
          item.mesh.material = filters && !filters.battery ? MODE_MATS.xrayDimmed : MODE_MATS.xrayBattery;
          break;
        case 'frame':
          item.mesh.material = filters && !filters.frame ? MODE_MATS.xrayDimmed : MODE_MATS.xrayFrame;
          break;
        case 'suspension':
          item.mesh.material =
            filters && !filters.suspension ? MODE_MATS.xrayDimmed : MODE_MATS.xraySuspension;
          break;
        default:
          // Wheels also belong to braking/suspension toggle in X-Ray
          item.mesh.material =
            filters && !filters.suspension ? MODE_MATS.xrayDimmed : MODE_MATS.xrayNeutral;
          break;
      }
    } else {
      item.mesh.material = item.origMat;
      item.mesh.castShadow = !isInternalOnly;
    }
  }
}
