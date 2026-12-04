import * as THREE from 'three';
import type {
  BuiltVehicle,
  CurvatureVisualMode,
  ExplodedMicroNode,
  MeshTelemetry,
  PartInspectionInfo,
  SubAssemblyDef,
  SubAssemblyKey,
  VehicleSpec,
  ViewMode,
  WireframeSubMode,
  XRaySubsystem,
  XRayVisualStyle,
} from '../types/vehicle';
import { createSubAssemblyRig, type BuilderContext } from './builders/builderUtils';
import { buildCruiserRetroBike } from './builders/buildCruiserRetroBike';
import { buildFormulaRace } from './builders/buildFormulaRace';
import { buildHypercar } from './builders/buildHypercar';
import { buildSedanCoupe } from './builders/buildSedanCoupe';
import { buildSportBike } from './builders/buildSportBike';
import { buildSuvTruck } from './builders/buildSuvTruck';
import { buildDetailedInternals } from './internals/DetailedPowertrainFactory';
import { createVehicleMaterials, disposeVehicle, MODE_MATS } from './materials';

export interface ViewModeOptions {
  xrayFilters?: Record<XRaySubsystem, boolean>;
  xrayStyle?: XRayVisualStyle;
  xrayCutawayPlane?: THREE.Plane | null;
  wireframeSubMode?: WireframeSubMode;
  curvatureMode?: CurvatureVisualMode;
  showNormals?: boolean;
  lightsOn?: boolean;
  isolatePartKey?: SubAssemblyKey | null;
  hoveredPartKey?: SubAssemblyKey | null;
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
  const estTorqueNm = Math.round(spec.specs.hp * (isEV ? 1.15 : isMoto ? 0.62 : 1.08));

  if (isMoto) {
    return {
      body: {
        key: 'body',
        title: 'Aerodynamic Fairings & Cowling',
        subsystem: 'Exterior Bodywork',
        material: isCarbonTrack ? 'Autoclave Dry Carbon Fiber' : 'ABS / Pre-Preg Composite Panels',
        weightKg: pct(0.09),
        operatingSpec: '0.34 Cd · 280 km/h Wind Load',
        notes: 'Wind-tunnel sculpted fairing channels intake air to ram-air ducts while minimizing drag.',
      },
      cabin: {
        key: 'cabin',
        title: 'Rider Cockpit, Clip-Ons & Saddle',
        subsystem: 'Ergonomics & Controls',
        material: 'Forged Aluminum / Alcantara Foam',
        weightKg: pct(0.07),
        operatingSpec: '24 Nm Clamp Torque · 6-Axis IMU',
        notes: 'TFT telemetry cluster, billet triple-clamp steering crown, and sculpted ergonomic saddle.',
      },
      frame: {
        key: 'frame',
        title: 'Tubular Trellis / Twin-Spar Frame',
        subsystem: 'Structural Chassis',
        material: 'Chromoly Steel / Die-Cast Aluminum Alloy',
        weightKg: pct(0.16),
        operatingSpec: '28,500 Nm/deg Torsional Stiffness',
        notes: 'Uses the engine block as a stressed member for optimal torsional rigidity and agile cornering.',
      },
      axles: {
        key: 'axles',
        title: 'Inverted Forks & Rear Swingarm',
        subsystem: 'Driveline & Articulation',
        material: 'CNC Billet Aluminum & Titanium Axles',
        weightKg: pct(0.11),
        operatingSpec: '115 Nm Rear Axle Nut · 525 Chain',
        notes: 'High-rigidity dual-sided swingarm and hollow-bore axles reduce unsprung mass.',
      },
      wheels: {
        key: 'wheels',
        title: 'Forged Wheels, Rotors & Tires',
        subsystem: 'Rolling Assembly',
        material: 'Forged Magnesium / Dual 330mm Brembo Steel Discs',
        weightKg: pct(0.15),
        operatingSpec: '330mm Dual Disc · 620°C Peak Rotor',
        notes: 'Lightweight multi-spoke rims minimize gyroscopic inertia for rapid flickability.',
      },
      suspension: {
        key: 'suspension',
        title: 'Öhlins USD Dampers & Monoshock',
        subsystem: 'Suspension & Damping',
        material: 'TiN-Coated Fork Tubes / Progressive Coil',
        weightKg: pct(0.07),
        operatingSpec: '120mm Travel · 10.5 N/mm Spring',
        notes: 'Fully adjustable preload, rebound, and high/low-speed compression damping.',
      },
      engine: {
        key: 'engine',
        title: isEV ? 'High-Torque Brushless E-Motor' : `${cyl} Powerplant & Exhaust`,
        subsystem: 'Powertrain',
        material: 'Sand-Cast Aluminum Block / Titanium Exhaust',
        weightKg: pct(0.24),
        operatingSpec: isEV
          ? `${estTorqueNm} Nm Instant · 14,000 RPM`
          : `${estTorqueNm} Nm · 14,500 RPM Redline`,
        notes: `${spec.engineDesc} producing ${spec.specs.hp} HP with titanium swept exhaust headers.`,
      },
      battery: {
        key: 'battery',
        title: isEV ? 'High-Voltage Li-Ion Battery Pack' : 'Sculpted Fuel Cell & Radiator',
        subsystem: 'Energy & Thermal',
        material: isEV ? 'Pouch Lithium Cells / Liquid Cooling' : 'Hydroformed Aluminum Tank',
        weightKg: pct(0.08),
        operatingSpec: isEV ? '400V Pack · 45°C Thermal Target' : '17.0 L Capacity · 92°C Coolant',
        notes: 'Centralized mass packaging positioned low inside the frame for neutral handling balance.',
      },
      aero: {
        key: 'aero',
        title: 'Downforce Winglets & Tail Cowl',
        subsystem: 'Aerodynamics',
        material: 'Pre-Preg Carbon Fiber',
        weightKg: pct(0.03),
        operatingSpec: '37 kg Front Downforce @ 270 km/h',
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
      operatingSpec: isCarbonTrack ? '1.8 mm Dry-Carbon Skin · 350+ km/h' : '0.85 mm Alloy Panel · 12 Nm Clips',
      notes: 'Double-curved fenders, recessed intake ducts, and flush glazing minimize turbulent wake.',
    },
    cabin: {
      key: 'cabin',
      title: 'Glasshouse Canopy & Cockpit',
      subsystem: 'Passenger Cell',
      material: 'Laminated Acoustic Glass / Carbon Buckets',
      weightKg: pct(0.12),
      operatingSpec: 'FIA Rollover Rated · 4.2x Roof Crush',
      notes: 'Reinforced rollover safety cell with panoramic laminated glass and bolster-contoured seating.',
    },
    frame: {
      key: 'frame',
      title: isCarbonTrack ? 'Carbon Fiber Monocoque Tub' : 'Hydroformed Chassis & Subframe',
      subsystem: 'Structural Chassis',
      material: isCarbonTrack ? 'T1000 Carbon Monocoque & Honeycomb' : 'High-Strength Boron Steel / Cast Aluminum',
      weightKg: pct(0.18),
      operatingSpec: isCarbonTrack ? '60,000 Nm/deg Torsional Rigidity' : '38,500 Nm/deg Unibody Rigidity',
      notes: 'High torsional rigidity core with integrated front/rear crash energy absorption structures.',
    },
    axles: {
      key: 'axles',
      title: `${spec.drivetrain} Driveline & Half-Shafts`,
      subsystem: 'Drivetrain',
      material: 'Forged Chromoly Shafts & E-Diff Housing',
      weightKg: pct(0.07),
      operatingSpec: `${Math.round(estTorqueNm * 1.35)} Nm Peak Axle Load`,
      notes: 'Torque-vectoring differential and low-inertia driveshaft maximize traction out of corners.',
    },
    wheels: {
      key: 'wheels',
      title: 'Forged Alloy Wheels & Carbon-Ceramic Brakes',
      subsystem: 'Rolling & Braking',
      material: 'Forged Aluminum Rims / 6-Piston Monobloc Calipers',
      weightKg: pct(0.11),
      operatingSpec: isCarbonTrack ? '410mm CCM-R · 600 Nm Center-Lock' : '390mm Drilled · 140 Nm Lug Torque',
      notes: 'Ventilated drilled rotors dissipate thermal load cleanly through unobstructed open spokes.',
    },
    suspension: {
      key: 'suspension',
      title: 'Double-Wishbone Adaptive Suspension',
      subsystem: 'Suspension & Handling',
      material: 'Forged Aluminum Control Arms / Magnetorheological Dampers',
      weightKg: pct(0.07),
      operatingSpec: spec.category === 'suv_truck' ? '265 mm Travel · 3-Mode Air Ride' : '1,000 Hz Active Damper · 110 N/mm',
      notes: 'Independent multi-link geometry maintains optimal camber curve across bump and rebound.',
    },
    engine: {
      key: 'engine',
      title: isEV ? 'Dual-Motor E-Axle & SiC Inverters' : `${cyl} Engine Block & Exhaust`,
      subsystem: 'Powertrain',
      material: isEV ? 'Permanent-Magnet Motors / Silicon-Carbide Inverter' : 'Cast Aluminum Block / Inconel Headers',
      weightKg: pct(0.15),
      operatingSpec: isEV
        ? `${estTorqueNm} Nm · 20,000 RPM · 800V SiC`
        : `${estTorqueNm} Nm · 940°C Peak EGT`,
      notes: `${spec.engineDesc} rated at ${spec.specs.hp} HP (0–60 mph in ${spec.specs.zeroToSixty.toFixed(1)}s).`,
    },
    battery: {
      key: 'battery',
      title: isEV ? 'Under-Floor Prismatic Battery Array' : 'Fuel Cell, Hybrid Pack & Cooling',
      subsystem: 'Energy & Thermal',
      material: isEV ? '800V Structural Cell-to-Pack / Copper Busbars' : 'Kevlar Bladder Cell & Aluminum Radiators',
      weightKg: pct(0.09),
      operatingSpec: isEV ? '800V · 350 kW Peak · 38°C Active Cool' : '95°C Dual-Circuit · 1.6 Bar Pressure',
      notes: 'Positioned low within the wheelbase to lower center of gravity and equalize weight distribution.',
    },
    aero: {
      key: 'aero',
      title: 'Active Aero, Splitter & Rear Diffuser',
      subsystem: 'Aerodynamics',
      material: 'Exposed Twill Carbon Fiber',
      weightKg: pct(0.04),
      operatingSpec: isCarbonTrack ? '860 kg Peak Downforce @ 250 km/h' : '185 kg Rear Downforce · Active DRS',
      notes: 'Venturi underbody diffuser channels and rear wing balance high-speed downforce and drag.',
    },
  };
}

/**
 * Counts real triangles, vertices, distinct materials, and active sub-assemblies and computes
 * realistic aerodynamic Drag Coefficient (Cd) and Frontal Area (m²) for the Wireframe Telemetry HUD.
 */
export function computeMeshTelemetry(
  root: THREE.Object3D,
  spec: VehicleSpec,
  isGlb: boolean
): MeshTelemetry {
  let triangles = 0;
  let vertices = 0;
  const activeSubs = new Set<string>();
  const uniqueMats = new Set<string>();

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
      const matArr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of matArr) {
        if (m) uniqueMats.add(m.uuid);
      }
    }
  });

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

  // Aerodynamic downforce at 250 km/h (69.44 m/s): 0.5 * rho(1.225) * v^2 * Cl * A / 9.81
  let cl = 0.28;
  if (spec.subVariant === 'f1') cl = 3.25;
  else if (spec.subVariant === 'lmp') cl = 2.45;
  else if (spec.subVariant === 'gt3') cl = 1.85;
  else if (spec.aeroWing === 'gt') cl = 1.42;
  else if (spec.aeroWing === 'active') cl = 1.08;
  else if (spec.category === 'hypercar') cl = 1.15;
  else if (spec.category === 'sports_sedan') cl = 0.42;
  else if (spec.category === 'motorcycle') cl = spec.subVariant === 'superbike' ? 0.24 : 0.11;
  else if (spec.category === 'suv_truck') cl = 0.14;

  const downforce250Kg = Math.max(
    12,
    Math.round((0.5 * 1.225 * 69.44 * 69.44 * cl * frontalAreaM2) / 9.81)
  );

  return {
    triangles,
    vertices,
    materialCount: Math.max(1, uniqueMats.size),
    subAssemblies: Math.max(1, activeSubs.size),
    dragCd,
    downforce250Kg,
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
        microId: typeof mesh.userData.microId === 'string' ? mesh.userData.microId : undefined,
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

function ensureLazyWireframeEdges(built: BuiltVehicle): void {
  if (!built.wireOverlayMeshes) {
    built.wireOverlayMeshes = [];
  }

  // Build subtle cyan quad/tri wireframe overlay meshes (zero geometry duplication!)
  if (built.wireOverlayMeshes.length === 0 && built.meshTelemetry.triangles <= 85000) {
    for (const item of built.meshMeta) {
      if (item.mesh.userData.isWireOverlay) continue;
      const overlay = new THREE.Mesh(item.mesh.geometry, MODE_MATS.wireGridOverlay);
      overlay.userData.isWireOverlay = true;
      overlay.userData.partKey = item.partKey;
      overlay.visible = false;
      overlay.renderOrder = 1;
      overlay.raycast = () => {};
      item.mesh.add(overlay);
      built.wireOverlayMeshes.push(overlay);
    }
  }

  if (built.wireEdgesBuilt) return;
  built.wireEdgesBuilt = true;

  if (built.meshTelemetry.triangles > 60000) {
    return;
  }

  for (const item of built.meshMeta) {
    const mesh = item.mesh;
    const vertCount = mesh.geometry?.attributes?.position?.count ?? 0;
    const angle = vertCount > 18000 ? 22 : 16;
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
 * Lazily generates outward vertex surface-normal needles across exterior/mechanical meshes
 * for zoomed-in CAD topology inspection (capped at ~3,400 needles for locked 60 FPS).
 */
function ensureLazyNormalNeedles(built: BuiltVehicle): void {
  if (built.normalLinesBuilt) return;
  built.normalLinesBuilt = true;
  built.normalLines = [];

  const totalVerts = Math.max(1, built.meshTelemetry.vertices);
  const stride = Math.max(1, Math.ceil(totalVerts / 3200));
  const needleLen = built.isMoto ? 0.032 : 0.048;

  for (const item of built.meshMeta) {
    const mesh = item.mesh;
    if (mesh.userData.internalOnly) continue;
    const geo = mesh.geometry;
    const posAttr = geo?.attributes?.position;
    if (!posAttr || posAttr.count < 3) continue;

    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    const normAttr = geo.attributes.normal;
    if (!normAttr) continue;

    const verts: number[] = [];
    for (let i = 0; i < posAttr.count; i += stride) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const nx = normAttr.getX(i);
      const ny = normAttr.getY(i);
      const nz = normAttr.getZ(i);
      const len = Math.hypot(nx, ny, nz);
      if (len < 0.001) continue;
      const inv = needleLen / len;
      verts.push(x, y, z, x + nx * inv, y + ny * inv, z + nz * inv);
    }

    if (verts.length >= 6) {
      const nGeo = new THREE.BufferGeometry();
      nGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const lines = new THREE.LineSegments(nGeo, MODE_MATS.normalNeedle);
      lines.visible = false;
      lines.renderOrder = 3;
      lines.raycast = () => {};
      mesh.add(lines);
      built.normalLines.push(lines);
    }
  }
}

function setMaterialCutawayPlane(
  matOrArr: THREE.Material | THREE.Material[],
  plane: THREE.Plane | null
): void {
  const arr = Array.isArray(matOrArr) ? matOrArr : [matOrArr];
  for (const m of arr) {
    if (!m) continue;
    if (plane) {
      if (m.userData.__origSide === undefined) {
        m.userData.__origSide = m.side;
      }
      m.clippingPlanes = [plane];
      m.clipShadows = true;
      m.side = THREE.DoubleSide;
      m.needsUpdate = true;
    } else if (m.clippingPlanes && m.clippingPlanes.length > 0) {
      m.clippingPlanes = [];
      m.clipShadows = false;
      if (m.userData.__origSide !== undefined) {
        m.side = m.userData.__origSide as THREE.Side;
      }
      m.needsUpdate = true;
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

  const microNodes: ExplodedMicroNode[] = [];
  const ctx: BuilderContext = {
    spec,
    mats,
    trimIndex,
    parts,
    wheelNodes: [],
    microNodes,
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

  // Ensure every procedural vehicle also gets rich Tier 2/3 micro-nodes for cooling/cabin & wheel separation
  if (microNodes.length < 8) {
    const extraNodes = buildDetailedInternals({
      spec,
      mats,
      parts,
      isMoto,
      scale: isMoto ? 0.65 : 0.92,
      injectWheels: false,
      injectSuspension: false,
      injectCabinAndCooling: true,
      markInternalOnly: true,
    });
    microNodes.push(...extraNodes);
  }

  // Register procedural rolling wheels as Tier-2 outward micro-nodes (preserving exact restPos!)
  for (let i = 0; i < ctx.wheelNodes.length; i++) {
    const wn = ctx.wheelNodes[i];
    wn.pivot.userData.restX = wn.localX;
    wn.pivot.userData.restY = wn.baseY;
    wn.pivot.userData.restZ = wn.localZ;
    const cornerName = isMoto
      ? wn.front
        ? 'Front'
        : 'Rear'
      : `${wn.front ? 'Front' : 'Rear'}-${wn.side > 0 ? 'Left' : 'Right'}`;
    microNodes.push({
      id: `proc_wheel_${i}`,
      tier: 2,
      object: wn.pivot,
      parentPartKey: 'wheels',
      restPos: [wn.localX, wn.baseY, wn.localZ],
      explodeOffset: [
        isMoto ? 0 : wn.side * 0.64,
        0,
        isMoto ? (wn.front ? 0.52 : -0.52) : wn.front ? 0.14 : -0.14,
      ],
      title: `${cornerName} Forged Wheel, Rotor & Caliper`,
      parentSystem: 'Rolling & Braking Assembly',
      material: 'Forged Alloy Rim / Carbon-Ceramic Drilled Rotor',
      weightKg: isMoto ? 9 : 19,
      operatingSpec: `${Math.round(wn.radius * 2000)}mm Tire · 6-Piston Monobloc`,
      notes: 'Wheel assembly splits laterally from the chassis during Tier-2 teardown while maintaining exact rest pivot.',
    });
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
    microNodes,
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
  const isThermal = isXray && opts.xrayStyle === 'thermal';
  const cutawayPlane = isXray && !isThermal ? (opts.xrayCutawayPlane ?? null) : null;
  const wireSubMode: WireframeSubMode = opts.wireframeSubMode ?? 'cad';
  const curvatureMode: CurvatureVisualMode = opts.curvatureMode ?? 'zebra';
  const isCurvature = isWire && wireSubMode === 'zebra';
  const showNormals = isWire && wireSubMode === 'cad' && Boolean(opts.showNormals);
  const lightsOn = opts.lightsOn ?? false;
  const filters = opts.xrayFilters;
  const isolateKey = opts.isolatePartKey ?? null;
  const hoverKey = opts.hoveredPartKey ?? null;
  const explodeAmt = opts.explodeAmount ?? 0;
  const useFastGpuWireframe = built.meshTelemetry.triangles > 60000;

  // Interactive Showcase Lights ON/OFF toggle: crisp warm-white LED cores (1.4) without harsh white blowout
  if (built.mats.headlight) {
    built.mats.headlight.emissive.setHex(0xfff2d6);
    built.mats.headlight.emissiveIntensity = lightsOn ? 1.4 : 0.08;
  }
  if (built.mats.taillight) {
    built.mats.taillight.emissive.setHex(0xff1a1a);
    built.mats.taillight.emissiveIntensity = lightsOn ? 2.1 : 0.12;
  }

  if (isWire && !isCurvature) {
    ensureLazyWireframeEdges(built);
  }
  if (showNormals) {
    ensureLazyNormalNeedles(built);
  }

  for (const line of built.wireLines) {
    const parentMesh = line.parent as THREE.Mesh | null;
    const isInternalOnly = Boolean(parentMesh?.userData?.internalOnly);
    const isWheelShell = Boolean(parentMesh?.userData?.isGlbWheelShell);
    if ((isInternalOnly && !isXray && explodeAmt <= 0.04) || (isWheelShell && explodeAmt > 0.06)) {
      line.visible = false;
      continue;
    }
    if (isolateKey && parentMesh?.userData?.partKey && parentMesh.userData.partKey !== isolateKey) {
      line.visible = false;
      continue;
    }
    line.visible = isWire && !isCurvature && !useFastGpuWireframe;
  }

  if (built.wireOverlayMeshes) {
    for (const ov of built.wireOverlayMeshes) {
      const parentMesh = ov.parent as THREE.Mesh | null;
      const isInternalOnly = Boolean(parentMesh?.userData?.internalOnly);
      const isWheelShell = Boolean(parentMesh?.userData?.isGlbWheelShell);
      if ((isInternalOnly && !isXray && explodeAmt <= 0.04) || (isWheelShell && explodeAmt > 0.06)) {
        ov.visible = false;
        continue;
      }
      if (isolateKey && ov.userData?.partKey && ov.userData.partKey !== isolateKey) {
        ov.visible = false;
        continue;
      }
      ov.visible = isWire && wireSubMode === 'cad' && !useFastGpuWireframe;
    }
  }

  if (built.normalLines) {
    for (const nl of built.normalLines) {
      const parentMesh = nl.parent as THREE.Mesh | null;
      const isWheelShell = Boolean(parentMesh?.userData?.isGlbWheelShell);
      if (isWheelShell && explodeAmt > 0.06) {
        nl.visible = false;
        continue;
      }
      if (isolateKey && parentMesh?.userData?.partKey && parentMesh.userData.partKey !== isolateKey) {
        nl.visible = false;
        continue;
      }
      nl.visible = showNormals;
    }
  }

  for (const item of built.meshMeta) {
    const isInternalOnly = Boolean(item.mesh.userData.internalOnly);
    const isWheelShell = Boolean(item.mesh.userData.isGlbWheelShell);

    // Clear any stale cutaway clipping plane on origMat unless actively slicing shell in X-Ray Structural
    const sliceSolidShell = Boolean(cutawayPlane && item.xrayRole === 'shell');
    setMaterialCutawayPlane(item.origMat, sliceSolidShell ? cutawayPlane : null);

    if (isInternalOnly) {
      item.mesh.visible = isXray || explodeAmt > 0.04;
    } else if (isWheelShell) {
      // Hide baked single-mesh wheel arches during teardown so sculpted multi-part Tire/Rim/Rotor/Caliper take over!
      item.mesh.visible = explodeAmt <= 0.06;
    } else {
      item.mesh.visible = true;
    }

    if (isolateKey && item.partKey !== isolateKey) {
      item.mesh.material = MODE_MATS.isolateDim;
      item.mesh.castShadow = false;
      continue;
    }

    if (!isWire && !isXray && hoverKey && item.partKey === hoverKey && explodeAmt > 0.05) {
      item.mesh.material = MODE_MATS.hoverHighlight;
      item.mesh.castShadow = !isInternalOnly;
      continue;
    }

    if (isWire) {
      if (isCurvature) {
        item.mesh.material =
          curvatureMode === 'heatmap' ? MODE_MATS.curvatureHeatmap : MODE_MATS.zebraCurvature;
      } else {
        item.mesh.material = useFastGpuWireframe ? MODE_MATS.wireframeFast : MODE_MATS.wireFill;
      }
      item.mesh.castShadow = false;
    } else if (isXray) {
      item.mesh.castShadow = sliceSolidShell;
      if (isThermal) {
        if (item.xrayRole === 'shell') {
          item.mesh.material = MODE_MATS.xrayThermalShell;
        } else {
          const disabled =
            (item.xrayRole === 'engine' && filters && !filters.engine) ||
            (item.xrayRole === 'battery' && filters && !filters.battery) ||
            (item.xrayRole === 'frame' && filters && !filters.frame) ||
            ((item.xrayRole === 'suspension' || item.xrayRole === 'neutral') &&
              filters &&
              !filters.suspension);
          item.mesh.material = disabled ? MODE_MATS.xrayDimmed : MODE_MATS.xrayThermalInternal;
        }
      } else {
        switch (item.xrayRole) {
          case 'shell':
            // When Cutaway Plane is scrubbed (>0%), display solid OEM clearcoat paint on the un-sliced side!
            item.mesh.material = sliceSolidShell ? item.origMat : MODE_MATS.xrayShell;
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
            item.mesh.material =
              filters && !filters.suspension ? MODE_MATS.xrayDimmed : MODE_MATS.xrayNeutral;
            break;
        }
      }
    } else {
      item.mesh.material = item.origMat;
      item.mesh.castShadow = !isInternalOnly;
    }
  }
}
