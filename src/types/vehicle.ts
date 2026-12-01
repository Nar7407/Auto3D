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

export interface WheelNode {
  pivot: THREE.Group;
  spin: THREE.Group;
  localX: number;
  localZ: number;
  baseY: number;
  radius: number;
  front: boolean;
  side: number; // -1 right, 0 center (moto), +1 left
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

export interface SubAssemblyDef {
  key: SubAssemblyKey;
  label: string;
  offset: [number, number, number];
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
  parts: Record<SubAssemblyKey, THREE.Group>;
  subDefs: SubAssemblyDef[];
  wheelNodes: WheelNode[];
  mats: VehicleMaterialSet;
  wireLines: THREE.LineSegments[];
  meshMeta: Array<{
    mesh: THREE.Mesh;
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

export interface DriveTelemetry {
  speedMph: number;
  speedKmh: number;
  gear: string;
  rpmNorm: number;
  rpmText: string;
  surfaceStatus: string;
  suspensionMm: number;
  isSliding: boolean;
}
