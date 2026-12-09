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

export type XRayCutawayAxis = 'x' | 'z' | 'y';

export type XRayVisualStyle = 'structural' | 'thermal';

export type DriveCameraMode = 'chase' | 'hood' | 'orbit' | 'wheel';

export type DriveModeId = 'comfort' | 'sport' | 'track';

export type DriveWeatherId =
  | 'golden_sunset'
  | 'clear_noon'
  | 'midnight'
  | 'rainstorm'
  | 'dense_fog';

export type StudioRigId = 'obsidian' | 'daylight' | 'golden_hangar';

export type ShowroomCameraPreset =
  | 'front34'
  | 'side'
  | 'rear'
  | 'top'
  | 'wheel'
  | 'gun34'
  | 'gunLeft'
  | 'gunMuzzle'
  | 'gunReceiver'
  | 'gunMagazine';

/** Global app domain: vehicle showroom or firearm armory. */
export type DomainMode = 'vehicle' | 'gun';

export type GunPlatform = 'AR' | 'AK' | 'BATTLE_RIFLE' | 'PISTOL' | 'ANTI_MATERIAL' | 'SHOTGUN';

export interface GunPartInfo {
  key: string;
  title: string;
  subsystem: string;
  material: string;
  weightG: number;
  spec: string;
  notes: string;
}

export interface GunInternals {
  bcg: string;
  firingPin: string;
  gasSystem: string;
  recoilSpring: string;
  magazineStack: string;
}

export type WireframeSubMode = 'cad' | 'zebra' | 'aero';

export type CurvatureVisualMode = 'zebra' | 'heatmap';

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

export type GlbVariantSource =
  | 'builtin'
  | 'upload'
  | 'sketchfab'
  | 'polyhaven'
  | 'polypizza'
  | 'thingiverse'
  | 'printables'
  | 'blendswap'
  | 'cgtrader'
  | 'turbosquid'
  | 'free3d'
  | 'fab'
  | 'myminifactory'
  | 'ai';

export interface CreatorCredit {
  author: string;
  username: string;
  license: string;
  viewerUrl: string;
}

export interface GlbVariant {
  id: string;
  label: string;
  sourceType: GlbVariantSource;
  modelUrl?: string;
  blobKey?: string;
  fileName?: string;
  polyCount?: number;
  fileSizeMb?: number;
  addedAt: number;
  creatorCredit?: CreatorCredit;
}

export type PaintFinish =
  | 'Gloss'
  | 'Metallic'
  | 'Pearl'
  | 'Matte / Satin'
  | 'Exposed Carbon';

export interface OfficialPaintOption {
  name: string;
  paintCode: string;
  manufacturer: string;
  hex: string;
  clearcoatHex?: string;
  finish: PaintFinish;
  isSignatureLaunchColor?: boolean;
  metalness?: number;
  roughness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
}

export type PaintOption = OfficialPaintOption;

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
  /** Domain discriminator; absent/'' means a vehicle. */
  kind?: 'vehicle' | 'gun';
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
  glbVariants?: GlbVariant[];
  creatorCredit?: CreatorCredit;
  visualDNA: VehicleVisualDNA;
  dims: VehicleDimensions;
  specs: {
    hp: number;
    zeroToSixty: number;
    topSpeedMph: number;
    weightLbs: number;
  };
  paints: OfficialPaintOption[];
  trims: TrimOption[];
}

/**
 * Firearm catalog entry. Extends the shared showroom shape so the existing
 * catalog/selection plumbing keeps working, while `kind` plus the ballistic
 * payload let Gun Mode branch cleanly.
 */
export interface GunSpec extends VehicleSpec {
  kind: 'gun';
  platform: GunPlatform;
  caliber: string;
  fireRateRpm: number;
  muzzleVelocity: number;
  weightKg: number;
  action: string;
  barrelLength: string;
  capacity: number;
  effectiveRange: string;
  parts: GunPartInfo[];
  internals: GunInternals;
}

export function isGunSpec(spec: VehicleSpec | null | undefined): spec is GunSpec {
  return Boolean(spec && spec.kind === 'gun');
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
  operatingSpec: string;
  notes: string;
}

export interface ExplodedMicroNode {
  id: string;
  tier: 1 | 2 | 3;
  object: THREE.Object3D;
  parentPartKey: SubAssemblyKey;
  restPos: [number, number, number];
  explodeOffset: [number, number, number];
  title: string;
  parentSystem: string;
  material: string;
  weightKg: number;
  operatingSpec: string;
  notes: string;
}

export interface MeshTelemetry {
  triangles: number;
  vertices: number;
  materialCount: number;
  subAssemblies: number;
  dragCd: number;
  downforce250Kg: number;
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
  microNodes: ExplodedMicroNode[];
  glbWheelShellMeshes?: THREE.Mesh[];
  meshTelemetry: MeshTelemetry;
  wheelNodes: WheelNode[];
  paintMaterials: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  mats: VehicleMaterialSet;
  wireLines: THREE.LineSegments[];
  wireOverlayMeshes?: THREE.Mesh[];
  normalLines?: THREE.LineSegments[];
  wireEdgesBuilt?: boolean;
  normalLinesBuilt?: boolean;
  meshMeta: Array<{
    mesh: THREE.Mesh;
    partKey: SubAssemblyKey;
    origMat: THREE.Material | THREE.Material[];
    xrayRole: SubAssemblyDef['xrayRole'];
    microId?: string;
  }>;
}

export interface DriveControlsInput {
  throttle: boolean;
  brakeReverse: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  /** 0..1 analog throttle from XInput; merged with the digital flag. */
  throttleAxis?: number;
  /** 0..1 analog brake from XInput; merged with the digital flag. */
  brakeAxis?: number;
  /** -1..1 progressive steering from XInput; added to the digital flags. */
  steerAxis?: number;
  /** Gamepad/bridge handbrake, kept separate so keyboard release cannot cancel it. */
  nativeHandbrake?: boolean;
  gearUp?: boolean;
  gearDown?: boolean;
}

/** Boolean on/off controls, excluding the optional analog axes and shift edges. */
export type DigitalDriveControlKey = 'throttle' | 'brakeReverse' | 'left' | 'right' | 'handbrake';

export interface MinimapBlip {
  dx: number;
  dz: number;
  kind: 'obstacle' | 'ramp' | 'traffic' | 'speedtrap' | 'driftzone';
}

export interface SpeedTrapFlash {
  gateName: string;
  speedKmh: number;
  isRecord: boolean;
  expiresAt: number;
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
  lateralG: number;
  longitudinalG: number;
  driftAngleDeg: number;
  tractionControlActive: boolean;
  lapNumber: number;
  currentLapSec: number;
  bestLapSec: number | null;
  onRaceCircuit: boolean;
  inTunnel: boolean;
  cameraMode: DriveCameraMode;
  driveMode: DriveModeId;
  weather: DriveWeatherId;
  launchControlActive: boolean;
  launchRpm: number;
  speedTrapFlash: SpeedTrapFlash | null;
  speedTrapRecordKmh: number;
  driftScore: number;
  activeDriftPoints: number;
  inDriftZone: boolean;
  propsKnocked: number;
  downforceKg: number;
  /** 0..1 pulse used by the native controller rumble bridge. */
  shiftPulse?: number;
}

export interface SavedGarageBuild {
  id: string;
  customName: string;
  savedAt: number;
  domainMode: DomainMode;
  vehicleId: string;
  vehicleSpec: VehicleSpec;
  isAiGenerated: boolean;
  paintIndex: number;
  paintName: string;
  paintHex: string;
  paintFinish: PaintFinish;
  paintCode: string;
  trimIndex: number;
  trimName: string;
  trimPrice: number;
  variantId: string | null;
  variantLabel: string | null;
  variantSourceType: GlbVariantSource | null;
  studioRig: StudioRigId;
  shineMode: boolean;
  thumbnailDataUrl?: string;
}

export type PhotoFilterId =
  | 'none'
  | 'cinematic'
  | 'noir'
  | 'golden_film'
  | 'cyber_cold'
  | 'vintage_35mm'
  | 'motorsport';

export type PhotoResolutionId = 'viewport' | '2k' | '4k';

export interface PhotoModeSettings {
  fov: number; // 20 - 85 degrees (default 42)
  exposure: number; // 0.4 - 2.2 multiplier (default 1.0)
  filter: PhotoFilterId;
  contrast: number; // 0.6 - 1.6 (default 1.0)
  saturation: number; // 0.0 - 1.8 (default 1.0)
  vignette: number; // 0 - 0.85 (default 0.15)
  letterbox: boolean;
  showGrid: boolean;
  turntablePaused: boolean;
  resolution: PhotoResolutionId;
}

export interface ShowroomCaptureHandle {
  capturePhotoPng: (
    settings: PhotoModeSettings,
    filenameBase: string
  ) => Promise<{ width: number; height: number; filename: string } | null>;
  captureQuickThumbnail: () => string | null;
}

