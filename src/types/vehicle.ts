import type * as THREE from 'three';

export type BodyArchetype =
  | 'hypercar'
  | 'sedan_coupe'
  | 'suv_truck'
  | 'formula_race'
  | 'sport_bike'
  | 'cruiser_retro_bike';

export type VehicleCategory =
  | 'all'
  | 'hypercar'
  | 'sports_sedan'
  | 'suv_truck'
  | 'formula_race'
  | 'motorcycle';

export type SubVariant =
  | 'hypercar'
  | 'supercar'
  | 'coupe'
  | 'muscle'
  | 'sedan'
  | 'luxury'
  | 'wagon'
  | 'suv'
  | 'pickup'
  | 'f1'
  | 'lmp'
  | 'gt3'
  | 'rally'
  | 'superbike'
  | 'naked'
  | 'adventure'
  | 'dirt'
  | 'cruiser'
  | 'retro';

export type GrilleStyle =
  | 'horseshoe'
  | 'splitter'
  | 'kidney'
  | 'mesh'
  | 'bar'
  | 'slats'
  | 'ev_smooth';

export type EngineType = 'ice' | 'hybrid' | 'electric';

export type ViewMode = 'showcase' | 'wireframe' | 'xray';

export type AIProviderType = 'gemini' | 'openai' | 'anthropic';

export type TextTo3DProviderType = 'tripo3d' | 'meshy';

export type DriveEnvironmentId =
  | 'race_circuit'
  | 'coastal_highway'
  | 'alpine_snow'
  | 'desert_dunes'
  | 'night_neon_city';

export type XRaySubsystem = 'engine' | 'battery' | 'frame' | 'suspension';

export interface VehicleVisualDNA {
  noseSlope: 'flat-blunt' | 'wedge-sharp' | 'long-hood' | 'cab-over';
  cabinStyle:
    | 'teardrop-canopy'
    | 'fastback-coupe'
    | 'three-box-sedan'
    | 'boxy-upright'
    | 'open-cockpit-halo'
    | 'pickup-crew-cab';
  rearStyle:
    | 'kammback-diffuser'
    | 'ducktail'
    | 'gt-swan-wing'
    | 'spare-tire-tailgate'
    | 'open-bed'
    | 'twin-underglow-exhaust';
  frontDesign: {
    grilleShape:
      | 'bugatti-horseshoe'
      | 'bmw-twin-kidney'
      | 'ferrari-wide-mouth'
      | 'porsche-smooth-nose'
      | 'lamborghini-y-intakes'
      | 'jeep-seven-slot'
      | 'mercedes-panamericana'
      | 'gtr-v-motion'
      | 'none-ev';
    headlightStyle:
      | 'quad-led-slits'
      | 'round-halo'
      | 'angular-drl-blade'
      | 'pop-up'
      | 'single-round-retro'
      | 'twin-asymmetrical-bike';
  };
  sideDesign: {
    sideIntake:
      | 'bugatti-c-line'
      | 'side-scallop-vent'
      | 'exposed-carbon-blade'
      | 'flat-door-cladding'
      | 'open-tube-frame';
    fenderFlare:
      | 'widebody-bolted'
      | 'sculpted-haunch'
      | 'high-clearance-offroad'
      | 'open-wheel-carbon';
    exhaustLayout:
      | 'quad-round'
      | 'center-hex'
      | 'side-exit'
      | 'twin-underseat-bike'
      | 'shorty-gp-pipe'
      | 'none-ev';
  };
  internalLayout: {
    enginePosition:
      | 'mid-rear'
      | 'front-longitudinal'
      | 'rear-flat'
      | 'under-tank-inline4'
      | 'v-twin-exposed'
      | 'l-twin-trellis'
      | 'skateboard-ev-pack';
    cylinderCount:
      | 'W16'
      | 'V12'
      | 'V10'
      | 'V8'
      | 'Flat-6'
      | 'Inline-6'
      | 'Inline-4'
      | 'Inline-3'
      | 'V-Twin'
      | 'Single'
      | 'Dual-Motor-EV';
  };
}

export interface PaintOption {
  name: string;
  hex: string;
  metalness?: number;
  roughness?: number;
}

export interface TrimOption {
  name: string;
  price: number;
  hpDelta?: number;
  zeroDelta?: number;
  weightDelta?: number;
  aeroLevel?: number;
}

export interface VehicleDimensions {
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  groundClearance: number;
  wheelRadius: number;
  wheelWidth: number;
}

export interface VehicleSpec {
  id: string;
  name: string;
  make: string;
  category: Exclude<VehicleCategory, 'all'>;
  categoryLabel: string;
  tagline: string;
  bodyArchetype: BodyArchetype;
  subVariant: SubVariant;
  grilleStyle: GrilleStyle;
  wheelCount: 2 | 4;
  engineType: EngineType;
  engineLayout: 'front' | 'mid' | 'rear' | 'dual_motor';
  engineDesc: string;
  drivetrain: string;
  aeroWing: 'none' | 'ducktail' | 'active' | 'gt' | 'f1';
  roofRack: boolean;
  spareRearWheel: boolean;
  modelUrl?: string;
  visualDNA: VehicleVisualDNA;
  dims: VehicleDimensions;
  specs: {
    hp: number;
    zeroToSixty: number;
    topSpeedMph: number;
    weightLbs: number;
  };
  paints: PaintOption[];
  trims: TrimOption[];
}

export interface EffectiveSpecs {
  hp: number;
  zeroToSixty: number;
  topSpeedMph: number;
  weightLbs: number;
}

export interface AIProviderConfig {
  provider: AIProviderType;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface TextTo3DConfig {
  provider: TextTo3DProviderType;
  apiKey: string;
  corsProxyUrl: string;
}

export interface WheelNode {
  pivot: THREE.Group;
  spin: THREE.Group;
  localX: number;
  localZ: number;
  baseY: number;
  radius: number;
  front: boolean;
  side: number;
}

export type SubAssemblyKey =
  | 'body'
  | 'cabin'
  | 'frame'
  | 'axles'
  | 'wheels'
  | 'suspension'
  | 'engine'
  | 'battery'
  | 'aero';

export interface PartInspectionInfo {
  key: SubAssemblyKey;
  title: string;
  subsystem: string;
  material: string;
  weightKg: number;
  notes: string;
}

export interface MeshTelemetry {
  triangles: number;
  vertices: number;
  subAssemblies: number;
  dragCd: number;
  frontalAreaM2: number;
  isGlb: boolean;
}

export interface SubAssemblyDef {
  key: SubAssemblyKey;
  label: string;
  offset: [number, number, number];
  baseMinY?: number;
  baseCenter?: [number, number, number];
  xrayRole: 'shell' | 'engine' | 'battery' | 'frame' | 'suspension' | 'neutral';
}

export interface VehicleMaterialSet {
  paint: THREE.MeshPhysicalMaterial;
  secondary: THREE.MeshStandardMaterial;
  carbon: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  chrome: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  alloy: THREE.MeshStandardMaterial;
  goldFork: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  caliper: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  taillight: THREE.MeshStandardMaterial;
  interior: THREE.MeshStandardMaterial;
  engineBlock: THREE.MeshStandardMaterial;
  batteryPack: THREE.MeshStandardMaterial;
  spring: THREE.MeshStandardMaterial;
}

export interface BuiltVehicle {
  root: THREE.Group;
  spec: VehicleSpec;
  isMoto: boolean;
  isGlb: boolean;
  parts: Record<SubAssemblyKey, THREE.Group>;
  subDefs: SubAssemblyDef[];
  partInfos: Record<SubAssemblyKey, PartInspectionInfo>;
  meshTelemetry: MeshTelemetry;
  wheelNodes: WheelNode[];
  paintMaterials: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  mats: VehicleMaterialSet;
  wireLines: THREE.LineSegments[];
  wireEdgesBuilt?: boolean;
  meshMeta: Array<{
    mesh: THREE.Mesh;
    partKey: SubAssemblyKey;
    origMat: THREE.Material | THREE.Material[];
    xrayRole: SubAssemblyDef['xrayRole'];
  }>;
}

export interface DriveControlsInput {
  throttle: boolean;
  brakeReverse: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
}

export interface MinimapBlip {
  dx: number;
  dz: number;
  kind: 'obstacle' | 'ramp';
}

export interface DriveTelemetry {
  speedKmh: number;
  speedMph: number;
  gear: string;
  rpmNorm: number;
  rpmText: string;
  surfaceStatus: string;
  suspensionMm: number;
  isSliding: boolean;
  isAirborne: boolean;
  x: number;
  z: number;
  heading: number;
  elapsedSeconds: number;
  distanceKm: number;
  nearbyBlips: MinimapBlip[];
}
