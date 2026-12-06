import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { getEffectiveSpecs } from '../../data/vehicleCatalog';
import type {
  BuiltVehicle,
  DriveCameraMode,
  DriveControlsInput,
  DriveEnvironmentId,
  DriveModeId,
  DriveTelemetry,
  DriveWeatherId,
  MinimapBlip,
  SpeedTrapFlash,
  VehicleSpec,
} from '../../types/vehicle';
import {
  BIOME_INDEX,
  createFresnelBeamMaterial,
  injectRoadAsphaltShader,
  injectTerrainSplattingShader,
  injectWindSwayShader,
  WheelArchSmokeSystem,
} from './DriveAAAShaders';
import {
  createAtmosphericSkyDome,
  createCoastalOceanWater,
  createUpgradedPropGeometries,
  DRIVE_ENV_VISUALS,
  getDrivePbrTextures,
  resolveDriveEnvVisualConfig,
} from './DriveEnvironmentPBR';
import { DriveVehicleFX } from './DriveVehicleFX';
import { DriveWorldExtras } from './DriveWorldExtras';

export interface SolidCollider {
  x: number;
  y: number;
  z: number;
  radius: number;
  type: 'tree' | 'rock' | 'pillar' | 'guardrail';
}

export interface JumpRamp {
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  heading: number; // Direction vehicle drives UP the ramp (radians, 0 = +Z)
}

export interface HighwaySample {
  distFromCenter: number;
  onRoad: boolean;
  isCenterline: boolean;
  isEdgeLine: boolean;
  isCurbZone: boolean;
  curbAlt: boolean;
  isLoop: boolean;
  isSpur: boolean;
  roadBlend: number; // 1 on road, smoothly 0 away from road
}

export interface EnvironmentLightingPreset {
  id: DriveEnvironmentId;
  label: string;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  asphaltGrip: number;
  offroadGrip: number;
  particleHex: number;
  particleOpacity: number;
  roadSurfaceLabel: string;
  offroadSurfaceLabel: string;
  isNight: boolean;
}

export const DRIVE_ENVIRONMENT_PRESETS: Record<DriveEnvironmentId, EnvironmentLightingPreset> = {
  race_circuit: {
    id: 'race_circuit',
    label: 'Race Circuit',
    skyHex: 0x68a6e2,
    fogHex: DRIVE_ENV_VISUALS.race_circuit.fogHex,
    fogDensity: DRIVE_ENV_VISUALS.race_circuit.fogDensity,
    hemiSky: DRIVE_ENV_VISUALS.race_circuit.hemiSky,
    hemiGround: DRIVE_ENV_VISUALS.race_circuit.hemiGround,
    hemiIntensity: DRIVE_ENV_VISUALS.race_circuit.hemiIntensity,
    sunColor: DRIVE_ENV_VISUALS.race_circuit.dirLightColor,
    sunIntensity: DRIVE_ENV_VISUALS.race_circuit.dirLightIntensity,
    asphaltGrip: 1.04,
    offroadGrip: 0.72,
    particleHex: 0xd8dee6,
    particleOpacity: 0.56,
    roadSurfaceLabel: 'FIA RACE ASPHALT',
    offroadSurfaceLabel: 'FIA GRAVEL RUNOFF',
    isNight: false,
  },
  coastal_highway: {
    id: 'coastal_highway',
    label: 'Coastal Highway',
    skyHex: 0xe89c6c,
    fogHex: DRIVE_ENV_VISUALS.coastal_highway.fogHex,
    fogDensity: DRIVE_ENV_VISUALS.coastal_highway.fogDensity,
    hemiSky: DRIVE_ENV_VISUALS.coastal_highway.hemiSky,
    hemiGround: DRIVE_ENV_VISUALS.coastal_highway.hemiGround,
    hemiIntensity: DRIVE_ENV_VISUALS.coastal_highway.hemiIntensity,
    sunColor: DRIVE_ENV_VISUALS.coastal_highway.dirLightColor,
    sunIntensity: DRIVE_ENV_VISUALS.coastal_highway.dirLightIntensity,
    asphaltGrip: 1.0,
    offroadGrip: 0.68,
    particleHex: 0xf6dca8,
    particleOpacity: 0.62,
    roadSurfaceLabel: 'COASTAL TARMAC',
    offroadSurfaceLabel: 'COASTAL SAND',
    isNight: false,
  },
  alpine_snow: {
    id: 'alpine_snow',
    label: 'Alpine Snow',
    skyHex: 0xa7c2dc,
    fogHex: DRIVE_ENV_VISUALS.alpine_snow.fogHex,
    fogDensity: DRIVE_ENV_VISUALS.alpine_snow.fogDensity,
    hemiSky: DRIVE_ENV_VISUALS.alpine_snow.hemiSky,
    hemiGround: DRIVE_ENV_VISUALS.alpine_snow.hemiGround,
    hemiIntensity: DRIVE_ENV_VISUALS.alpine_snow.hemiIntensity,
    sunColor: DRIVE_ENV_VISUALS.alpine_snow.dirLightColor,
    sunIntensity: DRIVE_ENV_VISUALS.alpine_snow.dirLightIntensity,
    asphaltGrip: 0.78,
    offroadGrip: 0.65,
    particleHex: 0xffffff,
    particleOpacity: 0.85,
    roadSurfaceLabel: 'PACKED ALPINE ROAD',
    offroadSurfaceLabel: 'PACKED SNOW',
    isNight: false,
  },
  desert_dunes: {
    id: 'desert_dunes',
    label: 'Desert Dunes',
    skyHex: 0xd99e6c,
    fogHex: DRIVE_ENV_VISUALS.desert_dunes.fogHex,
    fogDensity: DRIVE_ENV_VISUALS.desert_dunes.fogDensity,
    hemiSky: DRIVE_ENV_VISUALS.desert_dunes.hemiSky,
    hemiGround: DRIVE_ENV_VISUALS.desert_dunes.hemiGround,
    hemiIntensity: DRIVE_ENV_VISUALS.desert_dunes.hemiIntensity,
    sunColor: DRIVE_ENV_VISUALS.desert_dunes.dirLightColor,
    sunIntensity: DRIVE_ENV_VISUALS.desert_dunes.dirLightIntensity,
    asphaltGrip: 0.96,
    offroadGrip: 0.58,
    particleHex: 0xe6bc84,
    particleOpacity: 0.72,
    roadSurfaceLabel: 'DESERT BLACKTOP',
    offroadSurfaceLabel: 'LOOSE SAND DUNES',
    isNight: false,
  },
  night_neon_city: {
    id: 'night_neon_city',
    label: 'Night Neon City',
    skyHex: 0x070c1e,
    fogHex: DRIVE_ENV_VISUALS.night_neon_city.fogHex,
    fogDensity: DRIVE_ENV_VISUALS.night_neon_city.fogDensity,
    hemiSky: DRIVE_ENV_VISUALS.night_neon_city.hemiSky,
    hemiGround: DRIVE_ENV_VISUALS.night_neon_city.hemiGround,
    hemiIntensity: DRIVE_ENV_VISUALS.night_neon_city.hemiIntensity,
    sunColor: DRIVE_ENV_VISUALS.night_neon_city.dirLightColor,
    sunIntensity: DRIVE_ENV_VISUALS.night_neon_city.dirLightIntensity,
    asphaltGrip: 0.85,
    offroadGrip: 0.76,
    particleHex: 0x7dd3fc,
    particleOpacity: 0.65,
    roadSurfaceLabel: 'WET NEON ASPHALT',
    offroadSurfaceLabel: 'WET METRO PLAZA',
    isNight: true,
  },
};

function isInCoastalTunnel(envId: DriveEnvironmentId, x: number, z: number): boolean {
  return envId === 'coastal_highway' && Math.abs(x) < 12.5 && z >= 252 && z <= 332;
}

function isOnAlpineFrozenLake(envId: DriveEnvironmentId, x: number, z: number): boolean {
  return envId === 'alpine_snow' && x >= -158 && x <= -36 && z >= 46 && z <= 218;
}

/**
 * Polar radius of the ~4.05 km closed driving loop centered at (0, 0).
 */
export function getHighwayLoopRadius(theta: number): number {
  return 640 + 110 * Math.cos(2 * theta) + 55 * Math.sin(3 * theta);
}

/**
 * Precomputed highway loop coordinates for the HUD mini-map radar.
 */
export const HIGHWAY_MAP_POINTS: Array<{ x: number; z: number }> = (() => {
  const pts: Array<{ x: number; z: number }> = [];
  const count = 96;
  for (let i = 0; i < count; i++) {
    const theta = (i / count) * Math.PI * 2;
    const r = getHighwayLoopRadius(theta);
    pts.push({ x: Math.cos(theta) * r, z: Math.sin(theta) * r });
  }
  return pts;
})();

export const SPAWN_SPUR_Z_MIN = -45;
export const SPAWN_SPUR_Z_MAX = 486;

export const JUMP_RAMPS: JumpRamp[] = [
  { x: 0, z: 95, width: 10.5, length: 18, height: 3.1, heading: 0 },
  { x: 24, z: 145, width: 10, length: 16, height: 2.8, heading: 0.15 },
  { x: -24, z: 145, width: 10, length: 16, height: 2.8, heading: -0.15 },
  { x: 0, z: 225, width: 11, length: 20, height: 3.6, heading: 0 },
  { x: 34, z: 285, width: 10, length: 17, height: 3.0, heading: -0.25 },
  { x: -34, z: 285, width: 10, length: 17, height: 3.0, heading: 0.25 },
  { x: 750, z: 0, width: 11, length: 20, height: 3.2, heading: 0 },
  { x: -750, z: 0, width: 11, length: 20, height: 3.2, heading: Math.PI },
];

const ROAD_HALF_WIDTH = 9.5;

export function getHighwayInfo(x: number, z: number): HighwaySample {
  const sx = Number.isFinite(x) ? x : 0;
  const sz = Number.isFinite(z) ? z : 0;

  const r = Math.hypot(sx, sz);
  const theta = Math.atan2(sz, sx);
  const loopR = getHighwayLoopRadius(theta);
  const dLoop = Math.abs(r - loopR);

  let dSpur = 9999;
  if (sz >= SPAWN_SPUR_Z_MIN && sz <= SPAWN_SPUR_Z_MAX) {
    dSpur = Math.abs(sx);
  } else if (sz < SPAWN_SPUR_Z_MIN) {
    dSpur = Math.hypot(sx, sz - SPAWN_SPUR_Z_MIN);
  } else {
    dSpur = Math.hypot(sx, sz - SPAWN_SPUR_Z_MAX);
  }

  const isLoop = dLoop <= dSpur;
  const distFromCenter = Math.min(dLoop, dSpur);
  const onRoad = distFromCenter <= ROAD_HALF_WIDTH;
  const roadBlend = 1 - THREE.MathUtils.smoothstep(distFromCenter, ROAD_HALF_WIDTH, ROAD_HALF_WIDTH + 14);

  const along = isLoop ? theta * 640 : sz;
  const dash = ((along % 18) + 18) % 18 < 9;
  const isCenterline = onRoad && distFromCenter < 0.42 && dash;
  const isEdgeLine = onRoad && Math.abs(distFromCenter - (ROAD_HALF_WIDTH - 0.85)) < 0.42;
  const isCurbZone = distFromCenter > ROAD_HALF_WIDTH - 0.5 && distFromCenter <= ROAD_HALF_WIDTH + 2.1;
  const curbAlt = Math.floor((along + 10000) / 4.2) % 2 === 0;

  return {
    distFromCenter,
    onRoad,
    isCenterline,
    isEdgeLine,
    isCurbZone,
    curbAlt,
    isLoop,
    isSpur: !isLoop && dSpur <= ROAD_HALF_WIDTH,
    roadBlend,
  };
}

let activeEnvForTerrain: DriveEnvironmentId = 'race_circuit';

export function setTerrainEnvironment(env: DriveEnvironmentId): void {
  activeEnvForTerrain = env;
}

/**
 * Deterministic, NaN-proof open-world elevation function spanning 6 km x 6 km+.
 */
export function getTerrainHeight(x: number, z: number): number {
  const sx = Number.isFinite(x) ? x : 0;
  const sz = Number.isFinite(z) ? z : 0;
  const distOrigin = Math.hypot(sx, sz);

  const plazaBlend = THREE.MathUtils.smoothstep(distOrigin, 20, 62);
  const hw = getHighwayInfo(sx, sz);

  if (activeEnvForTerrain === 'night_neon_city') {
    const cityRoll = Math.sin(sx * 0.0025) * Math.cos(sz * 0.0025) * 1.4 * plazaBlend;
    return Number.isFinite(cityRoll) ? cityRoll : 0;
  }

  if (activeEnvForTerrain === 'race_circuit') {
    const hills =
      (Math.sin(sx * 0.0038) * Math.cos(sz * 0.0034) * 9.5 +
        Math.sin(sx * 0.0085 + sz * 0.0065) * 3.2) *
      plazaBlend;
    const trackElev = Math.sin(sx * 0.0032) * Math.cos(sz * 0.0028) * 3.2 * plazaBlend;
    const h = THREE.MathUtils.lerp(hills, trackElev, hw.roadBlend);
    return Number.isFinite(h) ? h : 0;
  }

  if (activeEnvForTerrain === 'coastal_highway') {
    const inlandHills =
      (Math.sin(sx * 0.004) * Math.cos(sz * 0.0036) * 14.0 +
        Math.sin(sx * 0.011 + sz * 0.008) * 4.2) *
      plazaBlend;
    const roadElev = Math.max(
      1.8,
      2.6 + Math.sin(sx * 0.003) * Math.cos(sz * 0.003) * 3.5 * plazaBlend
    );
    const coastDrop = THREE.MathUtils.smoothstep(sx, 110, 290);
    const offRoad = THREE.MathUtils.lerp(Math.max(0.8, inlandHills + 2.5), -4.5, coastDrop);
    const h = THREE.MathUtils.lerp(offRoad, roadElev, hw.roadBlend);
    return Number.isFinite(h) ? h : 0;
  }

  if (activeEnvForTerrain === 'desert_dunes') {
    const dunes =
      (Math.sin(sx * 0.006 + Math.sin(sz * 0.004) * 1.8) * 12.5 +
        Math.cos(sz * 0.009 - sx * 0.005) * 5.2 +
        Math.sin(sx * 0.024) * 1.1) *
      plazaBlend;
    const roadElev = Math.sin(sx * 0.003) * Math.cos(sz * 0.003) * 4.5 * plazaBlend;
    const h = THREE.MathUtils.lerp(dunes, roadElev, hw.roadBlend);
    return Number.isFinite(h) ? h : 0;
  }

  // Alpine Snow
  const macroHills =
    Math.sin(sx * 0.0042) * Math.cos(sz * 0.0038) * 16.5 +
    Math.sin(sx * 0.0095 + sz * 0.0072) * 6.4 +
    Math.cos(sx * 0.022 - sz * 0.019) * 1.85;
  const mountainRing = Math.pow(Math.max(0, (distOrigin - 950) / 1400), 1.6) * 48.0;
  const roadBaseElevation =
    (Math.sin(sx * 0.0034) * Math.cos(sz * 0.0031) * 7.2 +
      Math.sin(sx * 0.007 + sz * 0.006) * 2.4) *
    plazaBlend;
  const offRoadElevation = macroHills * plazaBlend + mountainRing;
  const h = THREE.MathUtils.lerp(offRoadElevation, roadBaseElevation, hw.roadBlend);
  return Number.isFinite(h) ? h : 0;
}

export function getRampSurface(x: number, z: number): { height: number; onRamp: boolean; slopePitch: number } {
  for (let i = 0; i < JUMP_RAMPS.length; i++) {
    const rm = JUMP_RAMPS[i];
    const dx = x - rm.x;
    const dz = z - rm.z;
    const c = Math.cos(-rm.heading);
    const s = Math.sin(-rm.heading);
    const localX = dx * c - dz * s;
    const localZ = dx * s + dz * c;

    if (Math.abs(localX) <= rm.width * 0.5 && Math.abs(localZ) <= rm.length * 0.5) {
      const baseH = getTerrainHeight(rm.x, rm.z);
      const t = (localZ + rm.length * 0.5) / rm.length;
      const rampY = baseH + Math.pow(t, 1.18) * rm.height;
      const slopePitch = Math.atan2(rm.height * 1.18 * Math.pow(Math.max(0.05, t), 0.18), rm.length);
      return { height: rampY, onRamp: true, slopePitch };
    }
  }
  return { height: -Infinity, onRamp: false, slopePitch: 0 };
}

export function getDrivableHeight(x: number, z: number): number {
  const th = getTerrainHeight(x, z);
  const rm = getRampSurface(x, z);
  return rm.onRamp ? Math.max(th, rm.height) : th;
}

export interface DriveWorldEnvironment {
  group: THREE.Group;
  colliders: SolidCollider[];
  currentEnv: DriveEnvironmentId;
  currentWeather: DriveWeatherId;
  fx: DriveVehicleFX;
  extras: DriveWorldExtras;
  setEnvironment: (envId: DriveEnvironmentId, worldX: number, worldZ: number) => void;
  setWeather: (weather: DriveWeatherId) => void;
  setReflectorCapturePaused: (paused: boolean) => void;
  updateStreamingWorld: (worldX: number, worldZ: number, timeSec?: number, cameraPos?: THREE.Vector3) => void;
  emitParticle: (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    isBurnoutOrDrift?: boolean
  ) => void;
  updateParticles: (dt: number) => void;
  dispose: () => void;
}

export type SnowEnvironment = DriveWorldEnvironment;

interface TerrainChunk {
  cx: number;
  cz: number;
  mesh: THREE.Mesh;
  geo: THREE.PlaneGeometry;
  primaryA: THREE.InstancedMesh; // Trunk / Skyscraper tower / Desert scrub
  primaryB: THREE.InstancedMesh; // Oak canopy / Alpine boughs / Palm fronds / Skyscraper crown
  primaryC: THREE.InstancedMesh; // Alpine snow cap (only visible in Alpine Snow)
  neonSignInst: THREE.InstancedMesh; // Glowing vertical neon billboards (Night Neon City)
  secondaryInst: THREE.InstancedMesh; // Tire barriers / Cliffs / Boulders / Mesas
  roadsideA: THREE.InstancedMesh; // Guardrails / Streetlamp poles / FIA catch-fence segments
  roadsideB: THREE.InstancedMesh; // Glowing streetlamp heads (Night Neon City)
  roadsideC: THREE.InstancedMesh; // Warm streetlamp road light pools (Night Neon City)
  lampConeInst: THREE.InstancedMesh; // Soft Fresnel volumetric light cones beneath Night City streetlamps
  grassInst: THREE.InstancedMesh; // Dense 3D wind-swaying roadside grass & scrub tufts
  detailInst: THREE.InstancedMesh; // 3D pebbles / boulders / Alpine snowdrifts / sandstone outcrops
  colliders: SolidCollider[];
}

function hash2D(ix: number, iz: number, salt: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Builds a high-resolution textured PBR asphalt ribbon geometry for both the 4.05km loop
 * and the spawn straightaway spur, conforming cleanly to getTerrainHeight(x, z) + 0.036.
 */
function buildAsphaltRoadRibbonGeometry(): THREE.BufferGeometry {
  const halfW = ROAD_HALF_WIDTH + 1.45; // includes FIA apex curbs / highway shoulders
  const loopSegs = 360;
  const spurSegs = 80;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const appendRibbonStrip = (pts: Array<{ x: number; z: number }>, closed: boolean) => {
    const baseVert = positions.length / 3;
    let accumDist = 0;

    for (let i = 0; i <= pts.length - (closed ? 0 : 1); i++) {
      const idx = closed ? i % pts.length : i;
      const prevIdx = closed ? (idx - 1 + pts.length) % pts.length : Math.max(0, idx - 1);
      const nextIdx = closed ? (idx + 1) % pts.length : Math.min(pts.length - 1, idx + 1);

      const cur = pts[idx];
      const prev = pts[prevIdx];
      const next = pts[nextIdx];

      if (i > 0) {
        const pPrev = pts[(i - 1) % pts.length];
        accumDist += Math.hypot(cur.x - pPrev.x, cur.z - pPrev.z);
      }

      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tLen = Math.max(0.0001, Math.hypot(tx, tz));
      const nx = -tz / tLen;
      const nz = tx / tLen;

      const lx = cur.x - nx * halfW;
      const lz = cur.z - nz * halfW;
      const rx = cur.x + nx * halfW;
      const rz = cur.z + nz * halfW;

      const ly = getTerrainHeight(lx, lz) + 0.036;
      const cy = getTerrainHeight(cur.x, cur.z) + 0.048; // subtle road crown camber
      const ry = getTerrainHeight(rx, rz) + 0.036;

      const vCoord = accumDist / 16.0;

      // 3-vertex cross section (left edge, center crown, right edge)
      positions.push(lx, ly, lz, cur.x, cy, cur.z, rx, ry, rz);
      uvs.push(0, vCoord, 0.5, vCoord, 1, vCoord);
    }

    const segCount = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < segCount; i++) {
      const a0 = baseVert + i * 3;
      const a1 = a0 + 1;
      const a2 = a0 + 2;
      const b0 = baseVert + (i + 1) * 3;
      const b1 = b0 + 1;
      const b2 = b0 + 2;

      indices.push(a0, b0, a1, a1, b0, b1);
      indices.push(a1, b1, a2, a2, b1, b2);
    }
  };

  // 1. Closed 4.05km circuit/highway loop
  const loopPts: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < loopSegs; i++) {
    const theta = (i / loopSegs) * Math.PI * 2;
    const r = getHighwayLoopRadius(theta);
    loopPts.push({ x: Math.cos(theta) * r, z: Math.sin(theta) * r });
  }
  appendRibbonStrip(loopPts, true);

  // 2. Spawn straightaway spur
  const spurPts: Array<{ x: number; z: number }> = [];
  for (let i = 0; i <= spurSegs; i++) {
    const z = THREE.MathUtils.lerp(SPAWN_SPUR_Z_MIN, SPAWN_SPUR_Z_MAX, i / spurSegs);
    spurPts.push({ x: 0, z });
  }
  appendRibbonStrip(spurPts, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds raised 3D beveled FIA apex curbs (Race Circuit) or concrete beveled highway shoulder curbs
 * with vertex colors along both edges of the 4.05km loop and spawn straightaway.
 */
function buildSculptedCurbRibbonGeometry(envId: DriveEnvironmentId): THREE.BufferGeometry {
  const isRace = envId === 'race_circuit';
  const isCity = envId === 'night_neon_city';
  const innerOffset = ROAD_HALF_WIDTH + 0.12;
  const crownOffset = ROAD_HALF_WIDTH + 0.55;
  const outerOffset = ROAD_HALF_WIDTH + 1.38;
  const curbHeight = isRace ? 0.16 : 0.22;

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const cRed = new THREE.Color(0xc82323);
  const cWhite = new THREE.Color(0xeef2f7);
  const cConcrete = new THREE.Color(isCity ? 0x334155 : 0x94a3b8);
  const cConcreteDark = new THREE.Color(isCity ? 0x1e293b : 0x64748b);
  const cNeonEdge = new THREE.Color(0x38bdf8);

  const appendCurbSide = (pts: Array<{ x: number; z: number }>, closed: boolean, side: -1 | 1) => {
    const segCount = closed ? pts.length : pts.length - 1;
    let accumDist = 0;

    for (let i = 0; i < segCount; i++) {
      const i0 = i % pts.length;
      const i1 = (i + 1) % pts.length;
      const iPrev = closed ? (i0 - 1 + pts.length) % pts.length : Math.max(0, i0 - 1);
      const iNext = closed ? (i1 + 1) % pts.length : Math.min(pts.length - 1, i1 + 1);

      const p0 = pts[i0];
      const p1 = pts[i1];
      const segLen = Math.hypot(p1.x - p0.x, p1.z - p0.z);

      const t0x = pts[i1].x - pts[iPrev].x;
      const t0z = pts[i1].z - pts[iPrev].z;
      const l0 = Math.max(0.0001, Math.hypot(t0x, t0z));
      const n0x = (-t0z / l0) * side;
      const n0z = (t0x / l0) * side;

      const t1x = pts[iNext].x - pts[i0].x;
      const t1z = pts[iNext].z - pts[i0].z;
      const l1 = Math.max(0.0001, Math.hypot(t1x, t1z));
      const n1x = (-t1z / l1) * side;
      const n1z = (t1x / l1) * side;

      const stripeAlt = Math.floor(accumDist / 4.2) % 2 === 0;
      const topCol = isRace ? (stripeAlt ? cRed : cWhite) : isCity && stripeAlt ? cNeonEdge : cConcrete;
      const baseCol = isRace ? topCol.clone().multiplyScalar(0.76) : cConcreteDark;

      const baseVert = positions.length / 3;
      const addProfile = (px: number, pz: number, nx: number, nz: number) => {
        const ix = px + nx * innerOffset;
        const iz = pz + nz * innerOffset;
        const cx = px + nx * crownOffset;
        const cz = pz + nz * crownOffset;
        const ox = px + nx * outerOffset;
        const oz = pz + nz * outerOffset;

        const iy = getTerrainHeight(ix, iz) + 0.032;
        const cy = getTerrainHeight(cx, cz) + 0.036 + curbHeight;
        const oy = getTerrainHeight(ox, oz) + 0.025;

        positions.push(ix, iy, iz, cx, cy, cz, ox, oy, oz);
        colors.push(
          baseCol.r, baseCol.g, baseCol.b,
          topCol.r, topCol.g, topCol.b,
          baseCol.r, baseCol.g, baseCol.b
        );
      };

      addProfile(p0.x, p0.z, n0x, n0z);
      addProfile(p1.x, p1.z, n1x, n1z);

      // Build beveled inner ramp + outer drop faces with consistent outward winding
      if (side > 0) {
        indices.push(baseVert + 0, baseVert + 3, baseVert + 1, baseVert + 1, baseVert + 3, baseVert + 4);
        indices.push(baseVert + 1, baseVert + 4, baseVert + 2, baseVert + 2, baseVert + 4, baseVert + 5);
      } else {
        indices.push(baseVert + 0, baseVert + 1, baseVert + 3, baseVert + 1, baseVert + 4, baseVert + 3);
        indices.push(baseVert + 1, baseVert + 2, baseVert + 4, baseVert + 2, baseVert + 5, baseVert + 4);
      }

      accumDist += segLen;
    }
  };

  const loopPts: Array<{ x: number; z: number }> = [];
  const loopSegs = 240;
  for (let i = 0; i < loopSegs; i++) {
    const theta = (i / loopSegs) * Math.PI * 2;
    const r = getHighwayLoopRadius(theta);
    loopPts.push({ x: Math.cos(theta) * r, z: Math.sin(theta) * r });
  }
  appendCurbSide(loopPts, true, 1);
  appendCurbSide(loopPts, true, -1);

  const spurPts: Array<{ x: number; z: number }> = [];
  const spurSegs = 96;
  for (let i = 0; i <= spurSegs; i++) {
    spurPts.push({ x: 0, z: THREE.MathUtils.lerp(SPAWN_SPUR_Z_MIN, SPAWN_SPUR_Z_MAX, i / spurSegs) });
  }
  appendCurbSide(spurPts, false, 1);
  appendCurbSide(spurPts, false, -1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const CHUNK_SIZE = 600;
const CHUNK_SEGS = 44;
const PROPS_PRIMARY_PER_CHUNK = 48;
const PROPS_SECONDARY_PER_CHUNK = 24;
const ROADSIDE_PER_CHUNK = 46;
const GRASS_PER_CHUNK = 260;
const DETAIL_PER_CHUNK = 54;

export function buildDriveEnvironment(
  initialEnv: DriveEnvironmentId = 'race_circuit',
  isSoftwareGl = false
): DriveWorldEnvironment {
  setTerrainEnvironment(initialEnv);

  const group = new THREE.Group();
  group.name = 'drive_open_world';
  group.visible = false;

  const pbrTex = getDrivePbrTextures();
  const propGeos = createUpgradedPropGeometries();
  const fx = new DriveVehicleFX();
  group.add(fx.group);
  const extras = new DriveWorldExtras(getHighwayLoopRadius, getTerrainHeight);
  group.add(extras.group);

  // 4-Layer Slope, Elevation & Dual-Frequency GLSL Terrain Splatting Material (anisotropy = 16)
  const terrainMat = new THREE.MeshStandardMaterial({
    map: pbrTex.terrains[initialEnv].map,
    roughnessMap: pbrTex.terrains[initialEnv].roughnessMap,
    bumpMap: pbrTex.terrains[initialEnv].bumpMap,
    bumpScale: 0.22,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.04,
  });
  const terrainUniforms = injectTerrainSplattingShader(terrainMat);

  // High-Res Procedural PBR Asphalt Road Ribbon Material + Aggregate Normal Map + GLSL Puddles/Grooves
  const roadMat = new THREE.MeshStandardMaterial({
    map: pbrTex.roads[initialEnv].map,
    roughnessMap: pbrTex.roads[initialEnv].roughnessMap,
    normalMap: pbrTex.roadNormalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    bumpMap: pbrTex.roads[initialEnv].bumpMap,
    bumpScale: 0.06,
    roughness: 0.78,
    metalness: 0.08,
    transparent: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadUniforms = injectRoadAsphaltShader(roadMat);

  let roadGeo = buildAsphaltRoadRibbonGeometry();
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.renderOrder = 2;
  group.add(roadMesh);

  // 3D Sculpted Raised Beveled FIA Curbs / Concrete Shoulder Curbs
  const curbMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.74,
    metalness: 0.06,
  });
  let curbGeo = buildSculptedCurbRibbonGeometry(initialEnv);
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.castShadow = true;
  curbMesh.receiveShadow = true;
  curbMesh.renderOrder = 3;
  group.add(curbMesh);

  // Real-Time Half-Resolution Planar Reflector beneath Wet Asphalt (Night Neon City & Rainstorm)
  let wetReflector: Reflector | null = null;
  let wetReflectorGeo: THREE.PlaneGeometry | null = null;
  let reflectorCapturePaused = false;
  if (!isSoftwareGl) {
    wetReflectorGeo = new THREE.PlaneGeometry(240, 240);
    wetReflector = new Reflector(wetReflectorGeo, {
      clipBias: 0.004,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x6b7c98,
    });
    wetReflector.rotation.x = -Math.PI / 2;
    wetReflector.position.set(0, 0.015, 0);
    wetReflector.visible = false;
    wetReflector.renderOrder = 1;
    group.add(wetReflector);
  }

  // Rayleigh/Mie Atmospheric Scattering Sky Dome + Dual-Layer Clouds + Sun Lensflare
  const skyDome = createAtmosphericSkyDome(resolveDriveEnvVisualConfig(initialEnv, 'clear_noon'));
  group.add(skyDome.mesh);

  // Animated Reflective Coastal Ocean Water Shader (visible only in coastal_highway)
  const oceanWater = createCoastalOceanWater();
  oceanWater.syncVisualConfig(resolveDriveEnvVisualConfig(initialEnv, 'clear_noon'));
  oceanWater.mesh.visible = initialEnv === 'coastal_highway';
  group.add(oceanWater.mesh);

  // Environment-adapted PBR Prop Materials
  const primaryAMat = new THREE.MeshStandardMaterial({
    map: pbrTex.barkMap,
    bumpMap: pbrTex.barkBump,
    bumpScale: 0.14,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.04,
  });
  const skyscraperMat = new THREE.MeshStandardMaterial({
    map: pbrTex.skyscraperMap,
    emissiveMap: pbrTex.skyscraperEmissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.35,
    roughness: 0.22,
    metalness: 0.65,
  });
  const primaryBMat = new THREE.MeshStandardMaterial({
    color: 0x245932,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const neonCrownMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.1,
    roughness: 0.25,
    metalness: 0.4,
  });
  const snowCapMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.62,
    metalness: 0.05,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    map: pbrTex.cliffMap,
    bumpMap: pbrTex.cliffBump,
    bumpScale: 0.25,
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.06,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e24,
    roughness: 0.88,
    metalness: 0.06,
  });
  const roadsideAMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.42,
    metalness: 0.72,
  });
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.6,
    roughness: 0.2,
  });
  const neonBillboardMat = new THREE.MeshStandardMaterial({
    map: pbrTex.neonBillboardMap,
    emissiveMap: pbrTex.neonBillboardMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 2.35,
    roughness: 0.2,
    metalness: 0.3,
  });
  const lampPoolMat = new THREE.MeshBasicMaterial({
    map: pbrTex.lampPoolMap,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const streetlampConeMat = createFresnelBeamMaterial(0xffd89c, 0.14);
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0x4b7d38,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const windUniforms = injectWindSwayShader(grassMat);
  const detailMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.86,
    metalness: 0.05,
  });

  const fixedColliders: SolidCollider[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [
    terrainMat,
    roadMat,
    curbMat,
    primaryAMat,
    skyscraperMat,
    primaryBMat,
    neonCrownMat,
    snowCapMat,
    secondaryMat,
    tireMat,
    roadsideAMat,
    lampHeadMat,
    neonBillboardMat,
    lampPoolMat,
    streetlampConeMat,
    grassMat,
    detailMat,
  ];

  // Dynamic Landmarks Group (Jump Ramps, Sponsor Gantries, FIA Grandstands, Catch-Fencing, Brake Markers, Alpine Peaks, Coastal Cliffs)
  const landmarksGroup = new THREE.Group();
  group.add(landmarksGroup);

  const rampDeckMat = new THREE.MeshStandardMaterial({ color: 0x2a3444, roughness: 0.62, metalness: 0.42 });
  const rampStripeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0x9a3412,
    emissiveIntensity: 0.42,
    roughness: 0.35,
  });
  const archMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.58, roughness: 0.32 });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: pbrTex.gantryRaceBanner,
    emissive: 0x1e293b,
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });
  const grandstandConcreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78, metalness: 0.08 });
  const grandstandSeatMat = new THREE.MeshStandardMaterial({
    map: pbrTex.spectatorStandMap,
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.08,
  });
  const grandstandRoofMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.36, metalness: 0.45 });
  const catchFenceMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.45,
    metalness: 0.8,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
  });
  const mountainPeakMat = new THREE.MeshStandardMaterial({
    map: pbrTex.cliffMap,
    bumpMap: pbrTex.cliffBump,
    bumpScale: 0.3,
    color: 0x8ea0b5,
    roughness: 0.85,
  });
  const mountainSnowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.68 });
  const neonTubeMat = new THREE.MeshStandardMaterial({
    color: 0xec4899,
    emissive: 0xec4899,
    emissiveIntensity: 2.5,
    roughness: 0.2,
  });
  const brakeMat300 = new THREE.MeshStandardMaterial({ map: pbrTex.brakeBoard300, roughness: 0.45 });
  const brakeMat200 = new THREE.MeshStandardMaterial({ map: pbrTex.brakeBoard200, roughness: 0.45 });
  const brakeMat100 = new THREE.MeshStandardMaterial({ map: pbrTex.brakeBoard100, roughness: 0.45 });

  disposableMats.push(
    rampDeckMat,
    rampStripeMat,
    archMat,
    bannerMat,
    grandstandConcreteMat,
    grandstandSeatMat,
    grandstandRoofMat,
    catchFenceMat,
    mountainPeakMat,
    mountainSnowMat,
    neonTubeMat,
    brakeMat300,
    brakeMat200,
    brakeMat100
  );

  const pillarGeo = new THREE.CylinderGeometry(0.42, 0.52, 9.2, 10);
  const beamGeo = new THREE.BoxGeometry(24.2, 0.85, 0.85);
  const signGeo = new THREE.BoxGeometry(15.2, 2.25, 0.34);
  const brakeBoardGeo = new THREE.BoxGeometry(1.4, 1.4, 0.14);
  const brakePostGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6);
  const neonArcGeo = new THREE.TorusGeometry(12.2, 0.22, 8, 28, Math.PI);
  disposableGeos.push(pillarGeo, beamGeo, signGeo, brakeBoardGeo, brakePostGeo, neonArcGeo);

  const landmarkTempGeos: THREE.BufferGeometry[] = [];
  const landmarkTempTex: THREE.Texture[] = [];
  const festivalFlags: Array<{ mesh: THREE.Mesh; phase: number; baseRotY: number }> = [];

  const createKmMarkerTexture = (kmLabel: string): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 240, 112);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(14, 14, 228, 28);
    ctx.fillStyle = '#090d16';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HORIZON ROUTE', 128, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px monospace';
    ctx.fillText(kmLabel, 128, 96);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    landmarkTempTex.push(tex);
    return tex;
  };

  const buildGrandstandAt = (x: number, z: number, yaw: number) => {
    const gy = getTerrainHeight(x, z);
    const gs = new THREE.Group();
    gs.position.set(x, gy - 0.15, z);
    gs.rotation.y = yaw;

    // 4 stepped concrete + red spectator seating tiers
    for (let t = 0; t < 4; t++) {
      const stepG = new THREE.BoxGeometry(28, 1.05, 1.8);
      landmarkTempGeos.push(stepG);
      const step = new THREE.Mesh(stepG, t % 2 === 0 ? grandstandConcreteMat : grandstandSeatMat);
      step.position.set(0, 0.55 + t * 1.05, t * 1.65);
      step.castShadow = true;
      step.receiveShadow = true;
      gs.add(step);
    }

    // Back wall + cantilevered FIA aerodynamic roof canopy
    const backG = new THREE.BoxGeometry(28, 7.6, 0.45);
    const roofG = new THREE.BoxGeometry(29.2, 0.32, 9.5);
    landmarkTempGeos.push(backG, roofG);
    const back = new THREE.Mesh(backG, grandstandConcreteMat);
    back.position.set(0, 3.8, 6.2);
    back.castShadow = true;
    gs.add(back);

    const roof = new THREE.Mesh(roofG, grandstandRoofMat);
    roof.position.set(0, 7.8, 2.2);
    roof.rotation.x = 0.08;
    roof.castShadow = true;
    gs.add(roof);

    // Steel canopy columns + front FIA catch-fencing panel
    const colG = new THREE.CylinderGeometry(0.16, 0.2, 7.8, 8);
    const fenceG = new THREE.PlaneGeometry(29.0, 2.8);
    landmarkTempGeos.push(colG, fenceG);
    for (const cx of [-13.4, -4.5, 4.5, 13.4]) {
      const col = new THREE.Mesh(colG, archMat);
      col.position.set(cx, 3.9, 5.8);
      gs.add(col);
    }
    const fence = new THREE.Mesh(fenceG, catchFenceMat);
    fence.position.set(0, 1.5, -2.4);
    gs.add(fence);

    landmarksGroup.add(gs);
  };

  const rebuildLandmarks = (envId: DriveEnvironmentId) => {
    landmarksGroup.clear();
    landmarkTempGeos.forEach((g) => g.dispose());
    landmarkTempGeos.length = 0;
    landmarkTempTex.forEach((t) => t.dispose());
    landmarkTempTex.length = 0;
    festivalFlags.length = 0;
    fixedColliders.length = 0;

    if (envId === 'night_neon_city') {
      archMat.color.setHex(0x1e293b);
      bannerMat.map = pbrTex.gantryNeonBanner;
      bannerMat.emissive.setHex(0x38bdf8);
      bannerMat.emissiveMap = pbrTex.gantryNeonBanner;
      bannerMat.emissiveIntensity = 1.45;
      rampStripeMat.color.setHex(0xec4899);
      rampStripeMat.emissive.setHex(0xec4899);
      rampStripeMat.emissiveIntensity = 1.6;
    } else if (envId === 'race_circuit') {
      archMat.color.setHex(0xf1f5f9);
      bannerMat.map = pbrTex.gantryRaceBanner;
      bannerMat.emissive.setHex(0x1e293b);
      bannerMat.emissiveMap = null;
      bannerMat.emissiveIntensity = 0.22;
      rampStripeMat.color.setHex(0xef4444);
      rampStripeMat.emissive.setHex(0x991b1b);
      rampStripeMat.emissiveIntensity = 0.4;
    } else {
      archMat.color.setHex(0xdbe2ea);
      bannerMat.map = pbrTex.gantryHighwayBanner;
      bannerMat.emissive.setHex(0x0f172a);
      bannerMat.emissiveMap = null;
      bannerMat.emissiveIntensity = 0.15;
      rampStripeMat.color.setHex(0xf59e0b);
      rampStripeMat.emissive.setHex(0x92400e);
      rampStripeMat.emissiveIntensity = 0.35;
    }
    bannerMat.needsUpdate = true;

    // 1. Jump Ramps
    for (const rm of JUMP_RAMPS) {
      const baseH = getTerrainHeight(rm.x, rm.z);
      const shape = new THREE.Shape();
      shape.moveTo(-rm.length * 0.5, 0);
      shape.lineTo(rm.length * 0.5, 0);
      shape.lineTo(rm.length * 0.5, rm.height);
      shape.quadraticCurveTo(0, rm.height * 0.42, -rm.length * 0.5, 0.04);
      shape.closePath();

      const rampGeo = new THREE.ExtrudeGeometry(shape, { depth: rm.width, bevelEnabled: false });
      rampGeo.translate(0, 0, -rm.width * 0.5);
      rampGeo.rotateY(-Math.PI / 2);
      landmarkTempGeos.push(rampGeo);

      const rampMesh = new THREE.Mesh(rampGeo, rampDeckMat);
      rampMesh.position.set(rm.x, baseH - 0.12, rm.z);
      rampMesh.rotation.y = rm.heading;
      rampMesh.castShadow = true;
      rampMesh.receiveShadow = true;
      landmarksGroup.add(rampMesh);

      for (const s of [-1, 1]) {
        const railGeo = new THREE.BoxGeometry(0.28, 0.28, rm.length);
        landmarkTempGeos.push(railGeo);
        const rail = new THREE.Mesh(railGeo, rampStripeMat);
        const railAngle = Math.atan2(rm.height, rm.length);
        rail.position.set(
          rm.x + Math.cos(rm.heading) * (s * (rm.width * 0.5 - 0.14)),
          baseH + rm.height * 0.48,
          rm.z - Math.sin(rm.heading) * (s * (rm.width * 0.5 - 0.14))
        );
        rail.rotation.order = 'YXZ';
        rail.rotation.y = rm.heading;
        rail.rotation.x = -railAngle;
        landmarksGroup.add(rail);
      }
    }

    // 2. Overhead Sponsor Gantries / Neon Overpass Arches
    const archSpots: Array<{ x: number; z: number; yaw: number }> = [
      { x: 0, z: 38, yaw: 0 },
      { x: 0, z: 360, yaw: 0 },
    ];
    for (let i = 0; i < 8; i++) {
      const theta = (i / 8) * Math.PI * 2;
      const r = getHighwayLoopRadius(theta);
      const rNext = getHighwayLoopRadius(theta + 0.02);
      const x0 = Math.cos(theta) * r;
      const z0 = Math.sin(theta) * r;
      const x1 = Math.cos(theta + 0.02) * rNext;
      const z1 = Math.sin(theta + 0.02) * rNext;
      archSpots.push({ x: x0, z: z0, yaw: Math.atan2(x1 - x0, z1 - z0) });
    }

    for (const a of archSpots) {
      const gy = getTerrainHeight(a.x, a.z);
      const archGroup = new THREE.Group();
      archGroup.position.set(a.x, gy, a.z);
      archGroup.rotation.y = a.yaw;

      const beam = new THREE.Mesh(beamGeo, archMat);
      beam.position.y = 8.6;
      beam.castShadow = true;
      archGroup.add(beam);

      const sign = new THREE.Mesh(signGeo, bannerMat);
      sign.position.set(0, 8.75, 0.46);
      archGroup.add(sign);

      // Glowing neon light arch for Night Neon City!
      if (envId === 'night_neon_city') {
        const neonArc = new THREE.Mesh(neonArcGeo, neonTubeMat);
        neonArc.position.set(0, 0.2, 0);
        archGroup.add(neonArc);
      }

      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(pillarGeo, archMat);
        p.position.set(side * 11.6, 4.5, 0);
        p.castShadow = true;
        archGroup.add(p);

        const px = a.x + Math.cos(a.yaw) * (side * 11.6);
        const pz = a.z - Math.sin(a.yaw) * (side * 11.6);
        fixedColliders.push({ x: px, y: gy, z: pz, radius: 0.72, type: 'pillar' });
      }
      landmarksGroup.add(archGroup);
    }

    // 2b. Illuminated Horizon Festival Outpost Arches (with animated fluttering flags, floodlights & spectator decks)
    const festTrussGeo = new THREE.BoxGeometry(0.65, 11.2, 0.65);
    const festHeaderGeo = new THREE.BoxGeometry(25.2, 1.55, 1.15);
    const festGlowStripGeo = new THREE.BoxGeometry(24.2, 0.28, 1.24);
    const festFlagGeo = new THREE.PlaneGeometry(1.15, 2.25);
    festFlagGeo.translate(0.58, 0, 0);
    const festFloodBeamGeo = new THREE.ConeGeometry(4.6, 11.5, 12, 1, true);
    const festDeckGeo = new THREE.BoxGeometry(16, 0.45, 7.5);
    const festPostGeo = new THREE.CylinderGeometry(0.14, 0.18, 3.8, 7);
    const festCanopyGeo = new THREE.BoxGeometry(16.6, 0.24, 7.8);
    const stoneWallGeo = new THREE.BoxGeometry(1.3, 2.2, 22);
    const kmSignGeo = new THREE.BoxGeometry(1.75, 0.92, 0.12);
    const kmPostGeo = new THREE.CylinderGeometry(0.06, 0.07, 2.4, 6);
    landmarkTempGeos.push(
      festTrussGeo,
      festHeaderGeo,
      festGlowStripGeo,
      festFlagGeo,
      festFloodBeamGeo,
      festDeckGeo,
      festPostGeo,
      festCanopyGeo,
      stoneWallGeo,
      kmSignGeo,
      kmPostGeo
    );

    const festPinkMat = new THREE.MeshStandardMaterial({
      color: 0xec4899,
      emissive: 0xec4899,
      emissiveIntensity: 2.2,
      roughness: 0.25,
    });
    const festAmberMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.0,
      roughness: 0.25,
    });
    const festCyanMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.0,
      roughness: 0.25,
    });
    const festWoodMat = new THREE.MeshStandardMaterial({
      color: 0x8b623f,
      roughness: 0.82,
      metalness: 0.05,
    });
    const stoneWallMat = new THREE.MeshStandardMaterial({
      map: pbrTex.cliffMap,
      bumpMap: pbrTex.cliffBump,
      bumpScale: 0.25,
      color: envId === 'desert_dunes' ? 0xc0683c : envId === 'alpine_snow' ? 0x9aa9bc : 0x8e8a80,
      roughness: 0.9,
    });
    const festBeamMat = createFresnelBeamMaterial(0xfff1d0, 0.14);
    const flagMats = [festPinkMat, festAmberMat, festCyanMat].map((src) => {
      const fm = new THREE.MeshStandardMaterial({
        color: src.color,
        emissive: src.emissive,
        emissiveIntensity: 0.55,
        roughness: 0.55,
        side: THREE.DoubleSide,
      });
      disposableMats.push(fm);
      return fm;
    });
    disposableMats.push(festPinkMat, festAmberMat, festCyanMat, festWoodMat, stoneWallMat, festBeamMat);

    // Place 3 Horizon Festival Outpost Arches + Spectator Viewing Decks around the world
    const outpostSpots: Array<{ x: number; z: number; yaw: number }> = [
      { x: 0, z: 96, yaw: 0 },
    ];
    for (const th of [Math.PI * 0.42, Math.PI * 1.42]) {
      const r0 = getHighwayLoopRadius(th);
      const r1 = getHighwayLoopRadius(th + 0.02);
      const x0 = Math.cos(th) * r0;
      const z0 = Math.sin(th) * r0;
      outpostSpots.push({
        x: x0,
        z: z0,
        yaw: Math.atan2(Math.cos(th + 0.02) * r1 - x0, Math.sin(th + 0.02) * r1 - z0),
      });
    }

    for (let oi = 0; oi < outpostSpots.length; oi++) {
      const op = outpostSpots[oi];
      const oy = getTerrainHeight(op.x, op.z);
      const og = new THREE.Group();
      og.position.set(op.x, oy, op.z);
      og.rotation.y = op.yaw;

      for (const side of [-1, 1]) {
        const tower = new THREE.Mesh(festTrussGeo, archMat);
        tower.position.set(side * 12.1, 5.6, 0);
        tower.castShadow = true;
        og.add(tower);

        // Floodlight volumetric beam angled down across the roadway
        const beam = new THREE.Mesh(festFloodBeamGeo, festBeamMat);
        beam.position.set(side * 7.5, 5.4, 0);
        beam.rotation.z = side * 0.28;
        og.add(beam);

        const px = op.x + Math.cos(op.yaw) * (side * 12.1);
        const pz = op.z - Math.sin(op.yaw) * (side * 12.1);
        fixedColliders.push({ x: px, y: oy, z: pz, radius: 0.78, type: 'pillar' });
      }

      const header = new THREE.Mesh(festHeaderGeo, archMat);
      header.position.y = 10.6;
      header.castShadow = true;
      og.add(header);

      const stripTop = new THREE.Mesh(festGlowStripGeo, oi % 2 === 0 ? festPinkMat : festCyanMat);
      stripTop.position.y = 11.45;
      const stripBot = new THREE.Mesh(festGlowStripGeo, festAmberMat);
      stripBot.position.y = 9.75;
      og.add(stripTop, stripBot);

      // 8 Colorful Fluttering Festival Pennant Flags mounted along the outpost header
      for (let f = 0; f < 8; f++) {
        const fx = -10.5 + f * 3.0;
        const flag = new THREE.Mesh(festFlagGeo, flagMats[(f + oi) % flagMats.length]);
        flag.position.set(fx, 12.55, 0);
        og.add(flag);
        festivalFlags.push({ mesh: flag, phase: f * 0.85 + oi * 1.7, baseRotY: 0.15 });
      }

      // Elevated Spectator Viewing Deck flanking the festival outpost
      const deckGroup = new THREE.Group();
      deckGroup.position.set(19.5, 0, 0);
      const deckFloor = new THREE.Mesh(festDeckGeo, festWoodMat);
      deckFloor.position.y = 3.2;
      deckFloor.castShadow = true;
      deckFloor.receiveShadow = true;
      const canopy = new THREE.Mesh(festCanopyGeo, oi % 2 === 0 ? festPinkMat : festAmberMat);
      canopy.position.y = 6.5;
      deckGroup.add(deckFloor, canopy);
      for (const sx of [-7.2, 7.2]) {
        for (const sz of [-3.1, 3.1]) {
          const post = new THREE.Mesh(festPostGeo, archMat);
          post.position.set(sx, 3.2, sz);
          post.scale.set(1, 1.7, 1);
          deckGroup.add(post);
        }
      }
      og.add(deckGroup);
      landmarksGroup.add(og);
    }

    // 2c. Kilometer Distance Marker Signs (1 KM, 2 KM, 3 KM, 4 KM) along the 4.05km Loop + Spawn Spur
    const kmSpots: Array<{ label: string; x: number; z: number; yaw: number }> = [
      { label: '0.5 KM', x: ROAD_HALF_WIDTH + 3.1, z: 220, yaw: 0 },
    ];
    for (let k = 1; k <= 4; k++) {
      const th = (k / 4) * Math.PI * 2 + 0.12;
      const r = getHighwayLoopRadius(th);
      const x = Math.cos(th) * (r + ROAD_HALF_WIDTH + 3.2);
      const z = Math.sin(th) * (r + ROAD_HALF_WIDTH + 3.2);
      kmSpots.push({ label: `${k} KM`, x, z, yaw: -th + Math.PI * 0.5 });
    }
    for (const ks of kmSpots) {
      const ky = getTerrainHeight(ks.x, ks.z);
      const kmMat = new THREE.MeshStandardMaterial({
        map: createKmMarkerTexture(ks.label),
        roughness: 0.35,
        metalness: 0.18,
      });
      disposableMats.push(kmMat);
      const kg = new THREE.Group();
      kg.position.set(ks.x, ky, ks.z);
      kg.rotation.y = ks.yaw;
      const post = new THREE.Mesh(kmPostGeo, archMat);
      post.position.y = 1.2;
      const sign = new THREE.Mesh(kmSignGeo, kmMat);
      sign.position.y = 2.35;
      sign.castShadow = true;
      kg.add(post, sign);
      landmarksGroup.add(kg);
    }

    // 2d. Stone Retaining Walls along hillside road cuts (Coastal, Alpine, Race Circuit, Desert)
    if (envId !== 'night_neon_city') {
      for (const wz of [68, 196, 342]) {
        const side = wz === 196 ? 1 : -1;
        const wx = side * (ROAD_HALF_WIDTH + 4.4);
        const wy = getTerrainHeight(wx, wz);
        const wall = new THREE.Mesh(stoneWallGeo, stoneWallMat);
        wall.position.set(wx, wy + 0.85, wz);
        wall.castShadow = true;
        wall.receiveShadow = true;
        landmarksGroup.add(wall);
      }
    }

    // 3. Environment-Specific Hero Landmarks
    if (envId === 'race_circuit') {
      // FIA Grandstands flanking the Start/Finish straight and main corners
      buildGrandstandAt(22.5, 22, -Math.PI / 2);
      buildGrandstandAt(-22.5, 22, Math.PI / 2);
      buildGrandstandAt(22.5, 165, -Math.PI / 2);
      buildGrandstandAt(-22.5, 315, Math.PI / 2);

      // FIA Pit-Lane Paddock Building with Glass Hospitality Deck, Illuminated Garage Bays & Digital LED Flag Panels
      const pitWallGeo = new THREE.BoxGeometry(10.5, 5.2, 86);
      const pitUpperGlassGeo = new THREE.BoxGeometry(9.8, 3.2, 84);
      const pitRoofGeo = new THREE.BoxGeometry(13.5, 0.7, 90);
      const pitBayGeo = new THREE.BoxGeometry(0.4, 3.4, 8.2);
      const pitGlowMat = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.95,
        roughness: 0.18,
      });
      const pitGlassMat = new THREE.MeshStandardMaterial({
        color: 0x16243b,
        roughness: 0.12,
        metalness: 0.85,
        envMapIntensity: 1.35,
      });
      const fiaFlagGreenMat = new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x22c55e,
        emissiveIntensity: 2.2,
        roughness: 0.25,
      });
      const drainGrateGeo = new THREE.BoxGeometry(0.55, 0.04, 1.35);
      const drainMat = new THREE.MeshStandardMaterial({ color: 0x272d38, roughness: 0.55, metalness: 0.78 });
      landmarkTempGeos.push(pitWallGeo, pitUpperGlassGeo, pitRoofGeo, pitBayGeo, drainGrateGeo);
      disposableMats.push(pitGlowMat, pitGlassMat, fiaFlagGreenMat, drainMat);

      const pitY = getTerrainHeight(-24, 84);
      const pitBuilding = new THREE.Group();
      pitBuilding.position.set(-24.5, pitY, 84);
      const pitBody = new THREE.Mesh(pitWallGeo, archMat);
      pitBody.position.y = 2.6;
      pitBody.castShadow = true;
      pitBody.receiveShadow = true;
      const pitUpper = new THREE.Mesh(pitUpperGlassGeo, pitGlassMat);
      pitUpper.position.set(0.3, 6.8, 0);
      pitUpper.castShadow = true;
      const pitRoof = new THREE.Mesh(pitRoofGeo, grandstandRoofMat);
      pitRoof.position.set(1.2, 8.65, 0);
      pitRoof.castShadow = true;
      pitBuilding.add(pitBody, pitUpper, pitRoof);
      for (let b = 0; b < 7; b++) {
        const bay = new THREE.Mesh(pitBayGeo, pitGlowMat);
        bay.position.set(5.32, 1.85, -34 + b * 11.4);
        pitBuilding.add(bay);
      }
      landmarksGroup.add(pitBuilding);

      // FIA Digital LED Marshalling Flag Panels & Trackside Drainage Grates along Main Straight
      const flagBoxGeo = new THREE.BoxGeometry(1.15, 0.92, 0.18);
      landmarkTempGeos.push(flagBoxGeo);
      for (const fz of [65, 165, 265, 365]) {
        for (const side of [-1, 1]) {
          const fxPos = side * (ROAD_HALF_WIDTH + 2.6);
          const fyPos = getTerrainHeight(fxPos, fz);
          const post = new THREE.Mesh(brakePostGeo, archMat);
          post.position.set(fxPos, fyPos + 1.4, fz);
          post.scale.set(1.2, 2.3, 1.2);
          const panel = new THREE.Mesh(flagBoxGeo, fiaFlagGreenMat);
          panel.position.set(fxPos, fyPos + 3.0, fz);
          landmarksGroup.add(post, panel);

          // Recessed steel drainage grate along gutter line
          const gx = side * (ROAD_HALF_WIDTH - 0.35);
          const grate = new THREE.Mesh(drainGrateGeo, drainMat);
          grate.position.set(gx, getTerrainHeight(gx, fz) + 0.045, fz);
          landmarksGroup.add(grate);
        }
      }

      // Braking distance boards (300m, 200m, 100m) along the straight approaching the loop junction
      const brakeBoards: Array<{ z: number; mat: THREE.MeshStandardMaterial }> = [
        { z: 185, mat: brakeMat300 },
        { z: 285, mat: brakeMat200 },
        { z: 385, mat: brakeMat100 },
      ];
      for (const bb of brakeBoards) {
        for (const side of [-1, 1]) {
          const bx = side * (ROAD_HALF_WIDTH + 3.2);
          const by = getTerrainHeight(bx, bb.z);
          const bg = new THREE.Group();
          bg.position.set(bx, by, bb.z);
          const post = new THREE.Mesh(brakePostGeo, archMat);
          post.position.y = 0.6;
          const board = new THREE.Mesh(brakeBoardGeo, bb.mat);
          board.position.y = 1.65;
          board.castShadow = true;
          bg.add(post, board);
          landmarksGroup.add(bg);
        }
      }
    } else if (envId === 'alpine_snow') {
      // Wide Reflective Frozen Lake Expanse with Subsurface Glacial Blue Tint (x: -158..-36, z: 46..218)
      const lakeGeo = new THREE.PlaneGeometry(126, 174);
      lakeGeo.rotateX(-Math.PI / 2);
      const lakeMat = new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x0c4a6e,
        emissiveIntensity: 0.24,
        roughness: 0.07,
        metalness: 0.32,
        envMapIntensity: 1.55,
      });
      landmarkTempGeos.push(lakeGeo);
      disposableMats.push(lakeMat);
      const lakeY = getTerrainHeight(-95, 130) + 0.16;
      const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
      lakeMesh.position.set(-97, lakeY, 132);
      lakeMesh.receiveShadow = true;
      landmarksGroup.add(lakeMesh);

      // Dramatic snow-dusted jagged alpine mountain peaks ring surrounding the valley
      const peakCount = 26;
      for (let i = 0; i < peakCount; i++) {
        const ang = (i / peakCount) * Math.PI * 2;
        const dist = 1080 + (i % 3) * 190;
        const px = Math.cos(ang) * dist;
        const pz = Math.sin(ang) * dist;
        const py = getTerrainHeight(px, pz) - 18;
        const h = 155 + (i % 4) * 58;
        const r = 115 + (i % 3) * 42;

        const baseGeo = new THREE.ConeGeometry(r, h, 7);
        const pos = baseGeo.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < pos.count; k++) {
          const vx = pos.getX(k);
          const vy = pos.getY(k);
          const vz = pos.getZ(k);
          if (vy < h * 0.45) {
            const jag = 1 + Math.sin(vx * 0.05 + i) * 0.22 + Math.cos(vz * 0.05 - i) * 0.18;
            pos.setXYZ(k, vx * jag, vy, vz * jag);
          }
        }
        baseGeo.computeVertexNormals();
        landmarkTempGeos.push(baseGeo);

        const peak = new THREE.Mesh(baseGeo, mountainPeakMat);
        peak.position.set(px, py + h * 0.5, pz);
        peak.rotation.y = i * 1.1;
        landmarksGroup.add(peak);

        // Snow-dusted upper crest cap
        const capH = h * 0.42;
        const capGeo = new THREE.ConeGeometry(r * 0.43, capH, 7);
        landmarkTempGeos.push(capGeo);
        const cap = new THREE.Mesh(capGeo, mountainSnowMat);
        cap.position.set(px, py + h - capH * 0.48, pz);
        cap.rotation.y = i * 1.1;
        landmarksGroup.add(cap);
      }
    } else if (envId === 'coastal_highway') {
      // Textured stepped coastal cliffs towering on the inland west side (x < -38)
      for (let i = 0; i < 16; i++) {
        const cz = -120 + i * 48;
        const cx = -55 - (i % 3) * 28;
        const cy = getTerrainHeight(cx, cz) - 4;
        const ch = 22 + (i % 4) * 12;
        const cw = 26 + (i % 3) * 14;
        const cliffG = new THREE.CylinderGeometry(cw * 0.68, cw, ch, 8);
        landmarkTempGeos.push(cliffG);
        const cliff = new THREE.Mesh(cliffG, secondaryMat);
        cliff.position.set(cx, cy + ch * 0.45, cz);
        cliff.rotation.y = i * 0.85;
        cliff.castShadow = true;
        cliff.receiveShadow = true;
        landmarksGroup.add(cliff);
      }

      // Iconic Arched Suspension Bridge Towers with Parabolic Catenary & Vertical Steel Suspender Cables
      const towerGeo = new THREE.BoxGeometry(1.75, 28, 1.95);
      const crossBeamGeo = new THREE.BoxGeometry(24.5, 1.4, 1.5);
      const suspenderGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 6);
      const bridgeRedMat = new THREE.MeshStandardMaterial({
        color: 0xc2410c,
        roughness: 0.42,
        metalness: 0.48,
      });
      const cableSteelMat = new THREE.MeshStandardMaterial({
        color: 0xdbe2ea,
        roughness: 0.32,
        metalness: 0.82,
      });
      landmarkTempGeos.push(towerGeo, crossBeamGeo, suspenderGeo);
      disposableMats.push(bridgeRedMat, cableSteelMat);

      for (const bz of [112, 168]) {
        const by = getTerrainHeight(0, bz);
        for (const side of [-1, 1]) {
          const t = new THREE.Mesh(towerGeo, bridgeRedMat);
          t.position.set(side * 12.2, by + 13.5, bz);
          t.castShadow = true;
          landmarksGroup.add(t);
          fixedColliders.push({ x: side * 12.2, y: by, z: bz, radius: 1.2, type: 'pillar' });
        }
        const topBeam = new THREE.Mesh(crossBeamGeo, bridgeRedMat);
        topBeam.position.set(0, by + 23.5, bz);
        const midBeam = new THREE.Mesh(crossBeamGeo, bridgeRedMat);
        midBeam.position.set(0, by + 13.0, bz);
        landmarksGroup.add(topBeam, midBeam);
      }

      // Curved parabolic main cables & vertical hanger rods between the two towers
      const midBaseY = getTerrainHeight(0, 140);
      for (const side of [-1, 1]) {
        const sx = side * 12.2;
        const catCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx, midBaseY + 25.5, 112),
          new THREE.Vector3(sx, midBaseY + 17.5, 126),
          new THREE.Vector3(sx, midBaseY + 14.2, 140),
          new THREE.Vector3(sx, midBaseY + 17.5, 154),
          new THREE.Vector3(sx, midBaseY + 25.5, 168),
        ]);
        const catGeo = new THREE.TubeGeometry(catCurve, 18, 0.14, 6, false);
        landmarkTempGeos.push(catGeo);
        const catMesh = new THREE.Mesh(catGeo, bridgeRedMat);
        landmarksGroup.add(catMesh);

        for (let k = 1; k <= 7; k++) {
          const t = k / 8;
          const pt = catCurve.getPoint(t);
          const roadY = getTerrainHeight(sx, pt.z);
          const rodH = Math.max(1, pt.y - roadY);
          const rod = new THREE.Mesh(suspenderGeo, cableSteelMat);
          rod.position.set(sx, roadY + rodH * 0.5, pt.z);
          rod.scale.set(1, rodH, 1);
          landmarksGroup.add(rod);
        }
      }

      // Coastal Rock Tunnel (z = 252..332) with Warm Sodium Lights & Volumetric Fresnel Cones
      const tunnelLen = 80;
      const tunnelGeo = new THREE.CylinderGeometry(12.2, 12.6, tunnelLen, 16, 1, true, 0, Math.PI);
      tunnelGeo.rotateZ(Math.PI / 2);
      tunnelGeo.rotateY(Math.PI / 2);
      const tunnelMat = new THREE.MeshStandardMaterial({
        color: 0x262930,
        roughness: 0.9,
        metalness: 0.08,
        side: THREE.DoubleSide,
      });
      const lampStripGeo = new THREE.BoxGeometry(0.45, 0.25, 4.2);
      const lampStripMat = new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xf59e0b,
        emissiveIntensity: 2.2,
      });
      const tunnelBeamGeo = new THREE.ConeGeometry(4.8, 9.8, 12, 1, true);
      const tunnelBeamMat = createFresnelBeamMaterial(0xffb85c, 0.16);
      landmarkTempGeos.push(tunnelGeo, lampStripGeo, tunnelBeamGeo);
      disposableMats.push(tunnelMat, lampStripMat, tunnelBeamMat);
      const ty = getTerrainHeight(0, 292);
      const tunnelMesh = new THREE.Mesh(tunnelGeo, tunnelMat);
      tunnelMesh.position.set(0, ty - 0.5, 292);
      tunnelMesh.receiveShadow = true;
      landmarksGroup.add(tunnelMesh);
      for (let lz = 260; lz <= 324; lz += 16) {
        const lamp = new THREE.Mesh(lampStripGeo, lampStripMat);
        lamp.position.set(0, ty + 10.9, lz);
        const beam = new THREE.Mesh(tunnelBeamGeo, tunnelBeamMat);
        beam.position.set(0, ty + 5.8, lz);
        landmarksGroup.add(lamp, beam);
      }
    } else if (envId === 'desert_dunes') {
      // Monumental Red-Rock Canyon Arches spanning over the desert highway
      const archGeo = new THREE.TorusGeometry(15.5, 2.85, 8, 22, Math.PI);
      const redRockMat = new THREE.MeshStandardMaterial({
        map: pbrTex.cliffMap,
        bumpMap: pbrTex.cliffBump,
        bumpScale: 0.32,
        color: 0xc2592c,
        roughness: 0.92,
        metalness: 0.04,
      });
      landmarkTempGeos.push(archGeo);
      disposableMats.push(redRockMat);
      for (const az of [145, 315]) {
        const ay = getTerrainHeight(0, az);
        const rockArch = new THREE.Mesh(archGeo, redRockMat);
        rockArch.position.set(0, ay - 1.2, az);
        rockArch.scale.set(1.08, 1.15, 1.65);
        rockArch.castShadow = true;
        rockArch.receiveShadow = true;
        landmarksGroup.add(rockArch);
        fixedColliders.push({ x: -16.5, y: ay, z: az, radius: 2.6, type: 'rock' });
        fixedColliders.push({ x: 16.5, y: ay, z: az, radius: 2.6, type: 'rock' });
      }
    } else if (envId === 'night_neon_city') {
      // Multi-Tier Elevated Cyberpunk Expressway Overpass Viaducts with Glowing Edge Strips
      const deckGeo = new THREE.BoxGeometry(110, 1.4, 12.5);
      const railNeonGeo = new THREE.BoxGeometry(110, 0.24, 0.24);
      const pierGeo = new THREE.BoxGeometry(2.4, 12.5, 3.2);
      const deckMat = new THREE.MeshStandardMaterial({
        color: 0x161f33,
        roughness: 0.42,
        metalness: 0.52,
      });
      const cyanStripMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x22d3ee,
        emissiveIntensity: 2.4,
      });
      landmarkTempGeos.push(deckGeo, railNeonGeo, pierGeo);
      disposableMats.push(deckMat, cyanStripMat);

      for (const vz of [125, 280]) {
        const vy = getTerrainHeight(0, vz);
        const deck = new THREE.Mesh(deckGeo, deckMat);
        deck.position.set(0, vy + 12.2, vz);
        deck.castShadow = true;
        deck.receiveShadow = true;
        const railF = new THREE.Mesh(railNeonGeo, cyanStripMat);
        railF.position.set(0, vy + 12.9, vz + 6.2);
        const railB = new THREE.Mesh(railNeonGeo, neonTubeMat);
        railB.position.set(0, vy + 12.9, vz - 6.2);
        landmarksGroup.add(deck, railF, railB);

        for (const px of [-38, -16.5, 16.5, 38]) {
          const pier = new THREE.Mesh(pierGeo, deckMat);
          pier.position.set(px, vy + 6.1, vz);
          pier.castShadow = true;
          landmarksGroup.add(pier);
          fixedColliders.push({ x: px, y: vy, z: vz, radius: 1.9, type: 'pillar' });
        }
      }
    }
  };

  // Reusable 3x3 Streaming Terrain + Upgraded Instanced Prop Chunk Pool
  const chunks: TerrainChunk[] = [];
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();

  for (let i = 0; i < 9; i++) {
    const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SEGS, CHUNK_SEGS);
    geo.rotateX(-Math.PI / 2);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    disposableGeos.push(geo);

    const mesh = new THREE.Mesh(geo, terrainMat);
    mesh.receiveShadow = true;
    group.add(mesh);

    const primaryA = new THREE.InstancedMesh(propGeos.oakTrunk, primaryAMat, PROPS_PRIMARY_PER_CHUNK);
    const primaryB = new THREE.InstancedMesh(propGeos.oakCanopy, primaryBMat, PROPS_PRIMARY_PER_CHUNK);
    const primaryC = new THREE.InstancedMesh(propGeos.alpineSnowCap, snowCapMat, PROPS_PRIMARY_PER_CHUNK);
    const neonSignInst = new THREE.InstancedMesh(propGeos.neonBillboard, neonBillboardMat, PROPS_PRIMARY_PER_CHUNK);
    const secondaryInst = new THREE.InstancedMesh(propGeos.cliffBoulder, secondaryMat, PROPS_SECONDARY_PER_CHUNK);
    const roadsideA = new THREE.InstancedMesh(propGeos.guardrailPost, roadsideAMat, ROADSIDE_PER_CHUNK);
    const roadsideB = new THREE.InstancedMesh(propGeos.streetlampHead, lampHeadMat, ROADSIDE_PER_CHUNK);
    const roadsideC = new THREE.InstancedMesh(propGeos.lampLightPool, lampPoolMat, ROADSIDE_PER_CHUNK);
    const lampConeInst = new THREE.InstancedMesh(propGeos.streetlampCone, streetlampConeMat, ROADSIDE_PER_CHUNK);
    const grassInst = new THREE.InstancedMesh(propGeos.grassTuft, grassMat, GRASS_PER_CHUNK);
    const detailInst = new THREE.InstancedMesh(propGeos.pebbleCluster, detailMat, DETAIL_PER_CHUNK);

    primaryA.castShadow = true;
    primaryA.receiveShadow = true;
    primaryB.castShadow = true;
    primaryB.receiveShadow = true;
    secondaryInst.castShadow = true;
    secondaryInst.receiveShadow = true;
    roadsideA.castShadow = true;
    roadsideC.renderOrder = 2;
    lampConeInst.renderOrder = 5;
    grassInst.receiveShadow = true;
    detailInst.castShadow = true;
    detailInst.receiveShadow = true;

    for (const inst of [
      primaryA,
      primaryB,
      primaryC,
      neonSignInst,
      secondaryInst,
      roadsideA,
      roadsideB,
      roadsideC,
      lampConeInst,
      grassInst,
      detailInst,
    ]) {
      inst.frustumCulled = false;
      group.add(inst);
    }

    chunks.push({
      cx: 99999,
      cz: 99999,
      mesh,
      geo,
      primaryA,
      primaryB,
      primaryC,
      neonSignInst,
      secondaryInst,
      roadsideA,
      roadsideB,
      roadsideC,
      lampConeInst,
      grassInst,
      detailInst,
      colliders: [],
    });
  }

  const colliders: SolidCollider[] = [];
  let currentEnv: DriveEnvironmentId = initialEnv;

  const isNearRamp = (wx: number, wz: number): boolean => {
    for (let i = 0; i < JUMP_RAMPS.length; i++) {
      const rm = JUMP_RAMPS[i];
      if (Math.hypot(wx - rm.x, wz - rm.z) < rm.length * 0.95) return true;
    }
    return false;
  };

  let currentWeather: DriveWeatherId = 'clear_noon';

  const applyWeatherRoadSurface = () => {
    const isRain = currentWeather === 'rainstorm';
    const isCity = currentEnv === 'night_neon_city';
    const isWet = isRain || isCity;

    terrainUniforms.uBiome.value = BIOME_INDEX[currentEnv];
    terrainUniforms.uWetness.value = isRain ? 0.95 : isCity ? 0.82 : 0.0;

    roadUniforms.uBiome.value = BIOME_INDEX[currentEnv];
    roadUniforms.uWetness.value = isRain ? 1.0 : isCity ? 0.92 : currentEnv === 'alpine_snow' ? 0.35 : 0.0;
    roadUniforms.uRainIntensity.value = isRain ? 1.0 : 0.0;
    const enableReflector = Boolean(wetReflector) && isWet && !reflectorCapturePaused;
    roadUniforms.uReflectorBlend.value = enableReflector ? (isCity ? 0.88 : 0.72) : 0.0;
    if (wetReflector) {
      wetReflector.visible = enableReflector;
    }
    roadMat.transparent = roadUniforms.uReflectorBlend.value > 0.02;

    // Mirror-finish wet urban asphalt (roughness 0.14 in puddles) in Night Neon City & Rainstorm
    roadMat.roughness = isWet ? 0.22 : currentEnv === 'alpine_snow' ? 0.56 : 0.78;
    roadMat.metalness = isWet ? 0.38 : 0.08;
    roadMat.envMapIntensity = isWet ? 1.32 : 0.88;
    roadMat.normalScale.set(isWet ? 0.32 : 0.65, isWet ? 0.32 : 0.65);
    roadMat.bumpScale = isWet ? 0.025 : 0.065;
    roadMat.needsUpdate = true;

    windUniforms.uWindStrength.value = isRain ? 1.75 : currentEnv === 'coastal_highway' ? 1.35 : 0.95;

    const vis = resolveDriveEnvVisualConfig(currentEnv, currentWeather);
    skyDome.updateVisualConfig(vis);
    oceanWater.syncVisualConfig(vis);

    const preset = DRIVE_ENVIRONMENT_PRESETS[currentEnv];
    smokeSystem.setStyle(isRain ? 0xcbe8ff : preset.particleHex, isRain ? 0.62 : preset.particleOpacity);
  };

  const applyEnvMaterialStyles = (envId: DriveEnvironmentId) => {
    oceanWater.mesh.visible = envId === 'coastal_highway';

    // Swap high-res 1024x1024 procedural PBR road & terrain maps
    const rSet = pbrTex.roads[envId];
    roadMat.map = rSet.map;
    roadMat.roughnessMap = rSet.roughnessMap;
    roadMat.bumpMap = rSet.bumpMap;
    applyWeatherRoadSurface();

    const tSet = pbrTex.terrains[envId];
    terrainMat.map = tSet.map;
    terrainMat.roughnessMap = tSet.roughnessMap;
    terrainMat.bumpMap = tSet.bumpMap;
    terrainMat.roughness = envId === 'night_neon_city' ? 0.22 : envId === 'alpine_snow' ? 0.76 : 0.90;
    terrainMat.metalness = envId === 'night_neon_city' ? 0.36 : 0.04;
    terrainMat.bumpScale = envId === 'desert_dunes' ? 0.34 : 0.22;
    terrainMat.needsUpdate = true;

    // Configure upgraded multi-part prop geometries & PBR materials per environment (ZERO plain cones!)
    for (const ch of chunks) {
      if (envId === 'race_circuit') {
        ch.primaryA.geometry = propGeos.oakTrunk;
        ch.primaryA.material = primaryAMat;
        ch.primaryB.geometry = propGeos.oakCanopy;
        ch.primaryB.material = primaryBMat;
        ch.primaryB.visible = true;
        ch.primaryC.visible = false;
        ch.neonSignInst.visible = false;
        ch.secondaryInst.geometry = propGeos.tireBarrier;
        ch.secondaryInst.material = tireMat;
        ch.roadsideA.geometry = propGeos.catchFenceSegment;
        ch.roadsideA.material = roadsideAMat;
        ch.roadsideB.visible = false;
        ch.roadsideC.visible = false;
        ch.lampConeInst.visible = false;
        ch.grassInst.visible = true;
        ch.detailInst.geometry = propGeos.pebbleCluster;
        ch.detailInst.material = detailMat;
        ch.detailInst.visible = true;
      } else if (envId === 'coastal_highway') {
        ch.primaryA.geometry = propGeos.palmTrunk;
        ch.primaryA.material = primaryAMat;
        ch.primaryB.geometry = propGeos.palmFronds;
        ch.primaryB.material = primaryBMat;
        ch.primaryB.visible = true;
        ch.primaryC.visible = false;
        ch.neonSignInst.visible = false;
        ch.secondaryInst.geometry = propGeos.cliffBoulder;
        ch.secondaryInst.material = secondaryMat;
        ch.roadsideA.geometry = propGeos.guardrailPost;
        ch.roadsideA.material = roadsideAMat;
        ch.roadsideB.visible = false;
        ch.roadsideC.visible = false;
        ch.lampConeInst.visible = false;
        ch.grassInst.visible = true;
        ch.detailInst.geometry = propGeos.pebbleCluster;
        ch.detailInst.material = detailMat;
        ch.detailInst.visible = true;
      } else if (envId === 'alpine_snow') {
        ch.primaryA.geometry = propGeos.alpineTrunk;
        ch.primaryA.material = primaryAMat;
        ch.primaryB.geometry = propGeos.alpineBoughs;
        ch.primaryB.material = primaryBMat;
        ch.primaryB.visible = true;
        ch.primaryC.geometry = propGeos.alpineSnowCap;
        ch.primaryC.material = snowCapMat;
        ch.primaryC.visible = true;
        ch.neonSignInst.visible = false;
        ch.secondaryInst.geometry = propGeos.cliffBoulder;
        ch.secondaryInst.material = secondaryMat;
        ch.roadsideA.geometry = propGeos.guardrailPost;
        ch.roadsideA.material = primaryAMat; // Wooden alpine guardrails!
        ch.roadsideB.visible = false;
        ch.roadsideC.visible = false;
        ch.lampConeInst.visible = false;
        ch.grassInst.visible = false;
        ch.detailInst.geometry = propGeos.snowdriftMound;
        ch.detailInst.material = snowCapMat;
        ch.detailInst.visible = true;
      } else if (envId === 'desert_dunes') {
        ch.primaryA.geometry = propGeos.desertScrub;
        ch.primaryA.material = primaryBMat;
        ch.primaryB.visible = false;
        ch.primaryC.visible = false;
        ch.neonSignInst.visible = false;
        ch.secondaryInst.geometry = propGeos.desertMesa;
        ch.secondaryInst.material = secondaryMat;
        ch.roadsideA.geometry = propGeos.guardrailPost;
        ch.roadsideA.material = roadsideAMat;
        ch.roadsideB.visible = false;
        ch.roadsideC.visible = false;
        ch.lampConeInst.visible = false;
        ch.grassInst.visible = true; // Sparse golden desert scrub grass tufts
        ch.detailInst.geometry = propGeos.pebbleCluster;
        ch.detailInst.material = detailMat;
        ch.detailInst.visible = true;
      } else {
        // night_neon_city
        ch.primaryA.geometry = propGeos.skyscraperTower;
        ch.primaryA.material = skyscraperMat;
        ch.primaryB.geometry = propGeos.skyscraperCrown;
        ch.primaryB.material = neonCrownMat;
        ch.primaryB.visible = true;
        ch.primaryC.visible = false;
        ch.neonSignInst.visible = true;
        ch.secondaryInst.geometry = propGeos.cliffBoulder;
        ch.secondaryInst.material = skyscraperMat;
        ch.roadsideA.geometry = propGeos.streetlampPole;
        ch.roadsideA.material = roadsideAMat;
        ch.roadsideB.geometry = propGeos.streetlampHead;
        ch.roadsideB.material = lampHeadMat;
        ch.roadsideB.visible = true;
        ch.roadsideC.visible = true;
        ch.lampConeInst.visible = true;
        ch.grassInst.visible = false;
        ch.detailInst.visible = false;
      }
    }

    // Tune biome foliage / rock / grass / steel colors
    if (envId === 'race_circuit') {
      primaryAMat.color.setHex(0xb89c84);
      primaryBMat.color.setHex(0x2d6a36);
      grassMat.color.setHex(0x4b8739);
      detailMat.color.setHex(0x8c877c);
      roadsideAMat.color.setHex(0xd4dce6);
      roadsideAMat.metalness = 0.78;
      roadsideAMat.roughness = 0.34;
    } else if (envId === 'coastal_highway') {
      primaryAMat.color.setHex(0xc8a986);
      primaryBMat.color.setHex(0x3a8b46);
      grassMat.color.setHex(0x6d8e46);
      detailMat.color.setHex(0xc4b092);
      secondaryMat.color.setHex(0xd6c7b2);
      roadsideAMat.color.setHex(0xcbd5e1);
      roadsideAMat.metalness = 0.82;
      roadsideAMat.roughness = 0.32;
    } else if (envId === 'alpine_snow') {
      primaryAMat.color.setHex(0x8c6d52);
      primaryBMat.color.setHex(0x1b4531);
      secondaryMat.color.setHex(0x9fb0c4);
    } else if (envId === 'desert_dunes') {
      primaryBMat.color.setHex(0x557146);
      grassMat.color.setHex(0xa89254);
      detailMat.color.setHex(0xb9683f);
      secondaryMat.color.setHex(0xd47d52); // Layered red-ochre sandstone mesas
      roadsideAMat.color.setHex(0x94897d);
      roadsideAMat.metalness = 0.55;
      roadsideAMat.roughness = 0.55;
    } else {
      // night_neon_city
      roadsideAMat.color.setHex(0x334155);
      roadsideAMat.metalness = 0.78;
      roadsideAMat.roughness = 0.28;
    }
  };

  const rebuildChunk = (chunk: TerrainChunk, cx: number, cz: number) => {
    chunk.cx = cx;
    chunk.cz = cz;
    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;
    chunk.mesh.position.set(baseX, 0, baseZ);

    const pos = chunk.geo.attributes.position as THREE.BufferAttribute;
    const col = chunk.geo.attributes.color as THREE.BufferAttribute;
    const colArr = col.array as Float32Array;

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const wy = getTerrainHeight(wx, wz);
      pos.setY(i, wy);

      const hw = getHighwayInfo(wx, wz);
      const slopeX = (getTerrainHeight(wx + 4, wz) - getTerrainHeight(wx - 4, wz)) * 0.125;
      const slopeZ = (getTerrainHeight(wx, wz + 4) - getTerrainHeight(wx, wz - 4)) * 0.125;
      const slope = Math.hypot(slopeX, slopeZ);
      const rockMask = THREE.MathUtils.smoothstep(slope, 0.14, 0.52);
      const microNoise = (Math.sin(wx * 0.043 + wz * 0.031) * 0.5 + 0.5) * 0.07;

      // Slope- & height-blended vertex tinting so steep hillsides reveal rock cliff strata while flats show biome detail
      if (currentEnv === 'race_circuit') {
        if (hw.distFromCenter < ROAD_HALF_WIDTH + 6.8) {
          tmpCol.setRGB(0.86, 0.83, 0.76); // Warm FIA gravel runoff trap
        } else {
          const gShade = THREE.MathUtils.clamp((wy + 6) / 24, 0, 1);
          const rFlat = 0.84 + gShade * 0.14 + microNoise;
          const gFlat = 0.93 + gShade * 0.07 + microNoise * 0.5;
          const bFlat = 0.82 + gShade * 0.10;
          tmpCol.setRGB(
            THREE.MathUtils.lerp(rFlat, 0.68, rockMask),
            THREE.MathUtils.lerp(gFlat, 0.66, rockMask),
            THREE.MathUtils.lerp(bFlat, 0.64, rockMask)
          );
        }
      } else if (currentEnv === 'coastal_highway') {
        if (wy < 1.35) {
          tmpCol.setRGB(1.0, 0.94, 0.82); // Warm golden shoreline sand
        } else {
          const hShade = THREE.MathUtils.clamp(wy / 24, 0, 1);
          const rFlat = 0.80 + hShade * 0.16 + microNoise;
          const gFlat = 0.91 + hShade * 0.07;
          const bFlat = 0.76 + hShade * 0.10;
          // Steep coastal cliffs transition into sunlit limestone rock faces
          tmpCol.setRGB(
            THREE.MathUtils.lerp(rFlat, 0.88, rockMask),
            THREE.MathUtils.lerp(gFlat, 0.80, rockMask),
            THREE.MathUtils.lerp(bFlat, 0.69, rockMask)
          );
        }
      } else if (currentEnv === 'desert_dunes') {
        const dShade = THREE.MathUtils.clamp((wy + 8) / 28, 0, 1);
        const rFlat = 0.94 + dShade * 0.06;
        const gFlat = 0.87 + dShade * 0.10 - microNoise * 0.4;
        const bFlat = 0.74 + dShade * 0.12;
        // Steep canyon walls shift toward deep red-ochre sandstone
        tmpCol.setRGB(
          THREE.MathUtils.lerp(rFlat, 0.84, rockMask),
          THREE.MathUtils.lerp(gFlat, 0.56, rockMask),
          THREE.MathUtils.lerp(bFlat, 0.42, rockMask)
        );
      } else if (currentEnv === 'night_neon_city') {
        tmpCol.setRGB(0.80 + microNoise, 0.86 + microNoise, 0.98);
      } else {
        // alpine_snow: crisp white snow flats with exposed dark slate granite on steep mountain slopes
        const shade = THREE.MathUtils.clamp((wy + 8) / 36, 0, 1);
        const rFlat = 0.90 + shade * 0.10;
        const gFlat = 0.94 + shade * 0.06;
        const bFlat = 0.99;
        tmpCol.setRGB(
          THREE.MathUtils.lerp(rFlat, 0.56, rockMask * 0.85),
          THREE.MathUtils.lerp(gFlat, 0.62, rockMask * 0.85),
          THREE.MathUtils.lerp(bFlat, 0.70, rockMask * 0.85)
        );
      }

      colArr[i * 3] = tmpCol.r;
      colArr[i * 3 + 1] = tmpCol.g;
      colArr[i * 3 + 2] = tmpCol.b;
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    chunk.geo.computeVertexNormals();

    chunk.colliders = [];

    // Primary Instanced Props (Oak Trees / Alpine Snow Firs / Swaying Palms / Desert Scrub / Lit Skyscrapers)
    let pCount = 0;
    let neonSignCount = 0;
    const isCity = currentEnv === 'night_neon_city';
    const isDesert = currentEnv === 'desert_dunes';
    const isCoast = currentEnv === 'coastal_highway';
    const isRace = currentEnv === 'race_circuit';

    for (let i = 0; i < PROPS_PRIMARY_PER_CHUNK * 3 && pCount < PROPS_PRIMARY_PER_CHUNK; i++) {
      const rx = (hash2D(cx, cz, i * 3 + 1) - 0.5) * (CHUNK_SIZE - 18);
      const rz = (hash2D(cx, cz, i * 3 + 2) - 0.5) * (CHUNK_SIZE - 18);
      const wx = baseX + rx;
      const wz = baseZ + rz;

      if (Math.hypot(wx, wz) < 34) continue;
      if (getHighwayInfo(wx, wz).distFromCenter < (isCity ? 20.5 : isRace ? 24.0 : 16.5)) continue;
      if (isNearRamp(wx, wz)) continue;

      const wy = getTerrainHeight(wx, wz);
      if (isCoast && wy < 0.25) continue;

      const sc = 0.88 + hash2D(cx, cz, i * 3 + 3) * 0.85;

      if (isCity) {
        const bw = 8.0 + hash2D(cx, cz, i * 5 + 4) * 11.5;
        const bd = 8.0 + hash2D(cx, cz, i * 5 + 5) * 11.5;
        const bh = 22 + hash2D(cx, cz, i * 5 + 6) * 52;
        dummy.position.set(wx, wy - 0.2, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(bw, bh, bd);
        dummy.updateMatrix();
        chunk.primaryA.setMatrixAt(pCount, dummy.matrix);

        dummy.position.set(wx, wy + bh - 0.1, wz);
        dummy.scale.set(bw + 0.35, 0.65, bd + 0.35);
        dummy.updateMatrix();
        chunk.primaryB.setMatrixAt(pCount, dummy.matrix);

        // Mount glowing vertical neon billboards on taller skyscrapers facing the road/origin
        if (bh > 30 && neonSignCount < PROPS_PRIMARY_PER_CHUNK) {
          const faceYaw = Math.atan2(-wx, -wz);
          const signOffset = Math.max(bw, bd) * 0.54;
          dummy.position.set(
            wx + Math.sin(faceYaw) * signOffset,
            wy + bh * 0.56,
            wz + Math.cos(faceYaw) * signOffset
          );
          dummy.rotation.set(0, faceYaw, 0);
          dummy.scale.set(1.15, 1.0 + hash2D(cx, cz, i * 9 + 7) * 0.55, 1);
          dummy.updateMatrix();
          chunk.neonSignInst.setMatrixAt(neonSignCount, dummy.matrix);
          neonSignCount++;
        }

        chunk.colliders.push({ x: wx, y: wy, z: wz, radius: Math.max(bw, bd) * 0.52, type: 'pillar' });
      } else if (isDesert) {
        dummy.position.set(wx, wy - 0.08, wz);
        dummy.rotation.set(0, hash2D(cx, cz, i * 7 + 11) * Math.PI * 2, 0);
        dummy.scale.set(sc * 1.15, sc * 0.95, sc * 1.15);
        dummy.updateMatrix();
        chunk.primaryA.setMatrixAt(pCount, dummy.matrix);
        chunk.colliders.push({ x: wx, y: wy, z: wz, radius: 0.72 * sc, type: 'tree' });
      } else {
        // Oak Trees / Layered Snow Firs / Curved Coastal Palms
        dummy.position.set(wx, wy - 0.15, wz);
        dummy.rotation.set(0, hash2D(cx, cz, i * 7 + 11) * Math.PI * 2, 0);
        dummy.scale.set(sc, isCoast ? sc * 1.18 : sc * 1.08, sc);
        dummy.updateMatrix();

        chunk.primaryA.setMatrixAt(pCount, dummy.matrix);
        chunk.primaryB.setMatrixAt(pCount, dummy.matrix);
        chunk.primaryC.setMatrixAt(pCount, dummy.matrix);
        chunk.colliders.push({ x: wx, y: wy, z: wz, radius: 0.62 * sc, type: 'tree' });
      }
      pCount++;
    }
    chunk.primaryA.count = pCount;
    chunk.primaryB.count = pCount;
    chunk.primaryC.count = pCount;
    chunk.neonSignInst.count = neonSignCount;
    chunk.primaryA.instanceMatrix.needsUpdate = true;
    chunk.primaryB.instanceMatrix.needsUpdate = true;
    chunk.primaryC.instanceMatrix.needsUpdate = true;
    chunk.neonSignInst.instanceMatrix.needsUpdate = true;

    // Secondary Instanced Props (Stacked Tire Barriers / Sandstone Mesas / Coastal & Alpine Boulders)
    let rCount = 0;
    for (let i = 0; i < PROPS_SECONDARY_PER_CHUNK * 3 && rCount < PROPS_SECONDARY_PER_CHUNK; i++) {
      const rx = (hash2D(cx, cz, 500 + i * 3) - 0.5) * (CHUNK_SIZE - 18);
      const rz = (hash2D(cx, cz, 501 + i * 3) - 0.5) * (CHUNK_SIZE - 18);
      const wx = baseX + rx;
      const wz = baseZ + rz;

      if (Math.hypot(wx, wz) < 32) continue;
      const hwInfo = getHighwayInfo(wx, wz);
      if (isRace) {
        // Place stacked FIA tire barriers closer to the track runoff outside the gravel trap
        if (hwInfo.distFromCenter < ROAD_HALF_WIDTH + 6.5 || hwInfo.distFromCenter > ROAD_HALF_WIDTH + 18) {
          continue;
        }
      } else if (hwInfo.distFromCenter < 17.5) {
        continue;
      }
      if (isNearRamp(wx, wz)) continue;
      if (isCity) continue; // Keep city plazas crisp for skyscrapers

      const wy = getTerrainHeight(wx, wz);
      if (isCoast && wy < -0.2) continue;

      if (isRace) {
        dummy.position.set(wx, wy, wz);
        dummy.rotation.set(0, hash2D(cx, cz, 1300 + i) * Math.PI, 0);
        dummy.scale.set(1.25, 1.25, 1.25);
        dummy.updateMatrix();
        chunk.secondaryInst.setMatrixAt(rCount, dummy.matrix);
        chunk.colliders.push({ x: wx, y: wy, z: wz, radius: 0.75, type: 'rock' });
      } else if (isDesert) {
        // Monumental layered sandstone mesas!
        const sx = 2.6 + hash2D(cx, cz, 900 + i) * 3.8;
        const sy = 2.2 + hash2D(cx, cz, 1000 + i) * 4.5;
        const sz = 2.6 + hash2D(cx, cz, 1100 + i) * 3.8;
        dummy.position.set(wx, wy - 0.4, wz);
        dummy.rotation.set(0, hash2D(cx, cz, 1300 + i) * Math.PI * 2, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        chunk.secondaryInst.setMatrixAt(rCount, dummy.matrix);
        chunk.colliders.push({ x: wx, y: wy, z: wz, radius: Math.max(sx, sz) * 2.8, type: 'rock' });
      } else {
        const sx = 1.0 + hash2D(cx, cz, 900 + i) * 1.8;
        const sy = 0.8 + hash2D(cx, cz, 1000 + i) * 1.3;
        const sz = 1.0 + hash2D(cx, cz, 1100 + i) * 1.8;
        dummy.position.set(wx, wy + sy * 0.2, wz);
        dummy.rotation.set(hash2D(cx, cz, 1200 + i) * 1.2, hash2D(cx, cz, 1300 + i) * 6, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        chunk.secondaryInst.setMatrixAt(rCount, dummy.matrix);
        chunk.colliders.push({ x: wx, y: wy, z: wz, radius: Math.max(sx, sz) * 1.1, type: 'rock' });
      }
      rCount++;
    }
    chunk.secondaryInst.count = rCount;
    chunk.secondaryInst.instanceMatrix.needsUpdate = true;

    // Roadside Guardrails (Steel/Timber) or Glowing LED Streetlamps (Night Neon City)
    let rsCount = 0;
    const minX = baseX - CHUNK_SIZE * 0.5;
    const maxX = baseX + CHUNK_SIZE * 0.5;
    const minZ = baseZ - CHUNK_SIZE * 0.5;
    const maxZ = baseZ + CHUNK_SIZE * 0.5;

    for (let k = 0; k < 144 && rsCount < ROADSIDE_PER_CHUNK; k++) {
      const th = (k / 144) * Math.PI * 2;
      const rr = getHighwayLoopRadius(th);
      for (const side of [-1, 1]) {
        if (rsCount >= ROADSIDE_PER_CHUNK) break;
        const offset = ROAD_HALF_WIDTH + (isCity ? 2.4 : 2.3);
        const px = Math.cos(th) * (rr + side * offset);
        const pz = Math.sin(th) * (rr + side * offset);
        if (px < minX || px > maxX || pz < minZ || pz > maxZ) continue;
        const py = getTerrainHeight(px, pz);

        dummy.position.set(px, py, pz);
        // Aim streetlamp arm inward toward road center; align guardrail/catch-fence tangent to road
        dummy.rotation.set(0, isCity ? -th + (side > 0 ? Math.PI : 0) : -th, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chunk.roadsideA.setMatrixAt(rsCount, dummy.matrix);
        chunk.roadsideB.setMatrixAt(rsCount, dummy.matrix);
        chunk.lampConeInst.setMatrixAt(rsCount, dummy.matrix);

        if (isCity) {
          const poolX = Math.cos(th) * (rr + side * (ROAD_HALF_WIDTH - 2.6));
          const poolZ = Math.sin(th) * (rr + side * (ROAD_HALF_WIDTH - 2.6));
          const poolY = getTerrainHeight(poolX, poolZ) + 0.08;
          dummy.position.set(poolX, poolY, poolZ);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          chunk.roadsideC.setMatrixAt(rsCount, dummy.matrix);
        }

        chunk.colliders.push({ x: px, y: py, z: pz, radius: 0.44, type: 'guardrail' });
        rsCount++;
      }
    }

    if (minX <= 14 && maxX >= -14) {
      for (let pz = 18; pz <= 462 && rsCount < ROADSIDE_PER_CHUNK; pz += 26) {
        if (pz < minZ || pz > maxZ) continue;
        for (const side of [-1, 1]) {
          if (rsCount >= ROADSIDE_PER_CHUNK) break;
          const px = side * (ROAD_HALF_WIDTH + 2.35);
          const py = getTerrainHeight(px, pz);
          dummy.position.set(px, py, pz);
          dummy.rotation.set(0, isCity ? (side > 0 ? Math.PI : 0) : 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          chunk.roadsideA.setMatrixAt(rsCount, dummy.matrix);
          chunk.roadsideB.setMatrixAt(rsCount, dummy.matrix);
          chunk.lampConeInst.setMatrixAt(rsCount, dummy.matrix);

          if (isCity) {
            const poolX = side * (ROAD_HALF_WIDTH - 2.6);
            const poolY = getTerrainHeight(poolX, pz) + 0.08;
            dummy.position.set(poolX, poolY, pz);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            chunk.roadsideC.setMatrixAt(rsCount, dummy.matrix);
          }

          chunk.colliders.push({ x: px, y: py, z: pz, radius: 0.44, type: 'guardrail' });
          rsCount++;
        }
      }
    }

    chunk.roadsideA.count = rsCount;
    chunk.roadsideB.count = rsCount;
    chunk.roadsideC.count = isCity ? rsCount : 0;
    chunk.lampConeInst.count = isCity ? rsCount : 0;
    chunk.roadsideA.instanceMatrix.needsUpdate = true;
    chunk.roadsideB.instanceMatrix.needsUpdate = true;
    chunk.roadsideC.instanceMatrix.needsUpdate = true;
    chunk.lampConeInst.instanceMatrix.needsUpdate = true;

    // Dense 3D Wind-Swaying Roadside Grass & Wildflower/Scrub Tufts along Verges
    let gCount = 0;
    if (!isCity && currentEnv !== 'alpine_snow') {
      const grassAttempts = GRASS_PER_CHUNK * 4;
      for (let i = 0; i < grassAttempts && gCount < GRASS_PER_CHUNK; i++) {
        // Bias heavily near road verges (11.2m..34m from road centerline) for lush roadside density
        let wx: number;
        let wz: number;
        if (i < GRASS_PER_CHUNK * 2 && minX <= 38 && maxX >= -38) {
          const side = i % 2 === 0 ? 1 : -1;
          wx = side * (ROAD_HALF_WIDTH + 2.2 + hash2D(cx, cz, 2100 + i) * 26);
          wz = THREE.MathUtils.lerp(
            Math.max(minZ + 4, SPAWN_SPUR_Z_MIN),
            Math.min(maxZ - 4, SPAWN_SPUR_Z_MAX),
            hash2D(cx, cz, 2400 + i)
          );
        } else {
          wx = baseX + (hash2D(cx, cz, 2700 + i) - 0.5) * (CHUNK_SIZE - 14);
          wz = baseZ + (hash2D(cx, cz, 3100 + i) - 0.5) * (CHUNK_SIZE - 14);
        }
        const hwG = getHighwayInfo(wx, wz);
        if (hwG.distFromCenter < ROAD_HALF_WIDTH + 1.85) continue;
        if (isRace && hwG.distFromCenter < ROAD_HALF_WIDTH + 5.8) continue; // Keep gravel runoff clean
        if (isNearRamp(wx, wz)) continue;
        const wy = getTerrainHeight(wx, wz);
        if (isCoast && wy < 0.65) continue;

        const gSc = 0.72 + hash2D(cx, cz, 3500 + i) * 0.95;
        dummy.position.set(wx, wy - 0.04, wz);
        dummy.rotation.set(0, hash2D(cx, cz, 3900 + i) * Math.PI * 2, 0);
        dummy.scale.set(gSc * 1.15, gSc * (isDesert ? 0.68 : 1.0), gSc * 1.15);
        dummy.updateMatrix();
        chunk.grassInst.setMatrixAt(gCount, dummy.matrix);

        // Per-instance organic color tinting (dense emerald ferns, sunlit grass & multi-hued wildflowers)
        const tintPick = hash2D(cx, cz, 4300 + i);
        if (isDesert) {
          tmpCol.setRGB(0.86 + tintPick * 0.14, 0.78 + tintPick * 0.12, 0.52);
        } else if (tintPick > 0.92) {
          tmpCol.setRGB(0.98, 0.86, 0.34); // Golden roadside wildflowers
        } else if (tintPick > 0.86) {
          tmpCol.setRGB(0.95, 0.44, 0.52); // Wild poppies / pink clover blooms
        } else if (tintPick > 0.81) {
          tmpCol.setRGB(0.76, 0.62, 0.96); // Wild lavender clusters
        } else {
          tmpCol.setRGB(0.56 + tintPick * 0.32, 0.78 + tintPick * 0.22, 0.44 + tintPick * 0.18);
        }
        chunk.grassInst.setColorAt(gCount, tmpCol);
        gCount++;
      }
    }
    chunk.grassInst.count = gCount;
    chunk.grassInst.instanceMatrix.needsUpdate = true;
    if (chunk.grassInst.instanceColor) chunk.grassInst.instanceColor.needsUpdate = true;

    // 3D Pebbles, Sandstone Outcrops & Wind-Sculpted Alpine Snowdrift Banks along Shoulders
    let dCount = 0;
    if (!isCity) {
      for (let i = 0; i < DETAIL_PER_CHUNK * 4 && dCount < DETAIL_PER_CHUNK; i++) {
        let wx: number;
        let wz: number;
        if (i < DETAIL_PER_CHUNK * 2 && minX <= 26 && maxX >= -26) {
          const side = i % 2 === 0 ? 1 : -1;
          wx = side * (ROAD_HALF_WIDTH + 2.4 + hash2D(cx, cz, 5100 + i) * 14);
          wz = THREE.MathUtils.lerp(
            Math.max(minZ + 6, SPAWN_SPUR_Z_MIN),
            Math.min(maxZ - 6, SPAWN_SPUR_Z_MAX),
            hash2D(cx, cz, 5400 + i)
          );
        } else {
          wx = baseX + (hash2D(cx, cz, 5700 + i) - 0.5) * (CHUNK_SIZE - 16);
          wz = baseZ + (hash2D(cx, cz, 6100 + i) - 0.5) * (CHUNK_SIZE - 16);
        }
        const hwD = getHighwayInfo(wx, wz);
        if (hwD.distFromCenter < ROAD_HALF_WIDTH + 2.15) continue;
        if (isNearRamp(wx, wz)) continue;
        const wy = getTerrainHeight(wx, wz);
        if (isCoast && wy < 0.2) continue;

        const dSc =
          currentEnv === 'alpine_snow'
            ? 0.9 + hash2D(cx, cz, 6500 + i) * 1.15
            : 0.65 + hash2D(cx, cz, 6500 + i) * 1.25;
        dummy.position.set(wx, wy - 0.05, wz);
        dummy.rotation.set(0, hash2D(cx, cz, 6900 + i) * Math.PI * 2, 0);
        dummy.scale.set(dSc, dSc * 0.85, dSc);
        dummy.updateMatrix();
        chunk.detailInst.setMatrixAt(dCount, dummy.matrix);
        dCount++;
      }
    }
    chunk.detailInst.count = dCount;
    chunk.detailInst.instanceMatrix.needsUpdate = true;
  };

  let lastCenterCx = 99999;
  let lastCenterCz = 99999;

  const refreshColliders = () => {
    colliders.length = 0;
    for (let i = 0; i < fixedColliders.length; i++) {
      colliders.push(fixedColliders[i]);
    }
    for (let i = 0; i < chunks.length; i++) {
      const cc = chunks[i].colliders;
      for (let j = 0; j < cc.length; j++) {
        colliders.push(cc[j]);
      }
    }
  };

  const dummyCam = new THREE.Vector3();
  const updateStreamingWorld = (worldX: number, worldZ: number, timeSec = 0, cameraPos?: THREE.Vector3) => {
    skyDome.updatePosition(worldX, worldZ, timeSec);
    terrainUniforms.uTime.value = timeSec;
    roadUniforms.uTime.value = timeSec;
    windUniforms.uTime.value = timeSec;
    windUniforms.uVehiclePos.value.set(worldX, 0, worldZ);

    if (wetReflector && wetReflector.visible) {
      const roadY = getTerrainHeight(worldX, worldZ);
      wetReflector.position.set(worldX, roadY + 0.015, worldZ);
    }

    if (oceanWater.mesh.visible) {
      oceanWater.update(timeSec, cameraPos ?? dummyCam);
    }

    // Subtle ocean-breeze sway on Coastal Highway palms
    if (currentEnv === 'coastal_highway') {
      const sway = Math.sin(timeSec * 1.45) * 0.025;
      for (let i = 0; i < chunks.length; i++) {
        chunks[i].primaryB.rotation.z = sway;
      }
    } else if (chunks[0].primaryB.rotation.z !== 0) {
      for (let i = 0; i < chunks.length; i++) {
        chunks[i].primaryB.rotation.z = 0;
      }
    }

    // Animate Horizon Festival Outpost pennant flags fluttering in the breeze
    for (let i = 0; i < festivalFlags.length; i++) {
      const f = festivalFlags[i];
      f.mesh.rotation.y = f.baseRotY + Math.sin(timeSec * 4.2 + f.phase) * 0.38;
      f.mesh.rotation.z = Math.cos(timeSec * 2.9 + f.phase) * 0.08;
    }

    if (fallingSnow.visible) {
      fallingSnow.position.set(worldX, getTerrainHeight(worldX, worldZ), worldZ);
      const sArr = (snowGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
      for (let i = 0; i < SNOW_COUNT; i++) {
        sArr[i * 3] += Math.sin(timeSec * 0.85 + i * 0.37) * 0.024 + 0.012;
        sArr[i * 3 + 1] -= 0.13 + (i % 5) * 0.012;
        sArr[i * 3 + 2] += Math.cos(timeSec * 0.7 + i * 0.29) * 0.014;
        if (sArr[i * 3 + 1] < 0) sArr[i * 3 + 1] = 30;
        if (sArr[i * 3] > 55) sArr[i * 3] = -55;
        if (sArr[i * 3] < -55) sArr[i * 3] = 55;
      }
      (snowGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    const cx = Math.round(worldX / CHUNK_SIZE);
    const cz = Math.round(worldZ / CHUNK_SIZE);
    if (cx === lastCenterCx && cz === lastCenterCz) return;
    lastCenterCx = cx;
    lastCenterCz = cz;

    const needed = new Set<string>();
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        needed.add(`${cx + dx},${cz + dz}`);
      }
    }

    const kept = new Set<string>();
    const freeChunks: TerrainChunk[] = [];
    for (const ch of chunks) {
      const key = `${ch.cx},${ch.cz}`;
      if (needed.has(key)) {
        kept.add(key);
      } else {
        freeChunks.push(ch);
      }
    }

    let freeIdx = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const tx = cx + dx;
        const tz = cz + dz;
        const key = `${tx},${tz}`;
        if (!kept.has(key) && freeIdx < freeChunks.length) {
          rebuildChunk(freeChunks[freeIdx++], tx, tz);
        }
      }
    }
    refreshColliders();
  };

  // GPU-Instanced Billboarded Wheel-Arch Tire Smoke, Powder Snow Spray & Desert Dust System
  const smokeSystem = new WheelArchSmokeSystem(
    DRIVE_ENVIRONMENT_PRESETS[initialEnv].particleHex,
    DRIVE_ENVIRONMENT_PRESETS[initialEnv].particleOpacity
  );
  group.add(smokeSystem.mesh);

  // Alpine Falling Snow Weather System (1,200 drifting particles with wind turbulence)
  const SNOW_COUNT = 1200;
  const snowPos = new Float32Array(SNOW_COUNT * 3);
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 110;
    snowPos[i * 3 + 1] = Math.random() * 30;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 110;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.25,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  disposableGeos.push(snowGeo);
  disposableMats.push(snowMat);
  const fallingSnow = new THREE.Points(snowGeo, snowMat);
  fallingSnow.frustumCulled = false;
  fallingSnow.visible = initialEnv === 'alpine_snow';
  group.add(fallingSnow);

  const setWeather = (weather: DriveWeatherId) => {
    currentWeather = weather;
    envHandle.currentWeather = weather;
    extras.setWeather(weather);
    applyWeatherRoadSurface();
  };

  const setReflectorCapturePaused = (paused: boolean) => {
    reflectorCapturePaused = paused;
    if (wetReflector) {
      const isWet = currentWeather === 'rainstorm' || currentEnv === 'night_neon_city';
      wetReflector.visible = !paused && isWet;
    }
  };

  const setEnvironment = (envId: DriveEnvironmentId, worldX: number, worldZ: number) => {
    currentEnv = envId;
    envHandle.currentEnv = envId;
    setTerrainEnvironment(envId);
    fallingSnow.visible = envId === 'alpine_snow';

    fx.clearSkidMarks();
    applyEnvMaterialStyles(envId);

    // Rebuild road ribbon & sculpted 3D beveled curbs to conform tightly to the new biome's terrain!
    roadGeo.dispose();
    roadGeo = buildAsphaltRoadRibbonGeometry();
    roadMesh.geometry = roadGeo;

    curbGeo.dispose();
    curbGeo = buildSculptedCurbRibbonGeometry(envId);
    curbMesh.geometry = curbGeo;

    rebuildLandmarks(envId);
    extras.syncPositionsToTerrain();

    lastCenterCx = 99999;
    lastCenterCz = 99999;
    for (const ch of chunks) {
      ch.cx = 99999;
      ch.cz = 99999;
    }
    updateStreamingWorld(worldX, worldZ, 0);
  };

  const emitParticle = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    isBurnoutOrDrift = false
  ) => {
    smokeSystem.emit(x, y, z, vx, vy, vz, isBurnoutOrDrift);
  };

  const updateParticles = (dt: number) => {
    smokeSystem.update(dt);
  };

  const dispose = () => {
    roadGeo.dispose();
    curbGeo.dispose();
    if (wetReflector) {
      wetReflector.dispose();
    }
    if (wetReflectorGeo) {
      wetReflectorGeo.dispose();
    }
    smokeSystem.dispose();
    skyDome.dispose();
    oceanWater.dispose();
    propGeos.dispose();
    fx.dispose();
    extras.dispose();
    landmarkTempGeos.forEach((g) => g.dispose());
    landmarkTempTex.forEach((t) => t.dispose());
    disposableGeos.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
  };

  const envHandle: DriveWorldEnvironment = {
    group,
    colliders,
    currentEnv,
    currentWeather,
    fx,
    extras,
    setEnvironment,
    setWeather,
    setReflectorCapturePaused,
    updateStreamingWorld,
    emitParticle,
    updateParticles,
    dispose,
  };

  applyEnvMaterialStyles(initialEnv);
  rebuildLandmarks(initialEnv);
  updateStreamingWorld(0, 0, 0);

  return envHandle;
}

export const buildSnowEnvironment = buildDriveEnvironment;

export class DriveSimulator {
  private x = 0;
  private y = 0;
  private z = 0;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private heading = 0;
  private steerAngle = 0;
  private pitchAngle = 0;
  private rollAngle = 0;
  private rpmNorm = 0.12;
  private wheelTravel: number[] = [0, 0, 0, 0];
  private collisionShake = 0;
  private impactFlash = 0;
  private elapsedSeconds = 0;
  private distanceMeters = 0;
  private wasOnRamp = false;
  private lastGearNum = 0;
  private manualGear: number | null = null;
  private prevGearUp = false;
  private prevGearDown = false;
  private gearCount = 7;
  private prevThrottle = 0;
  private upshiftPopTimer = 0;
  private prevForwardVel = 0;
  private prevLateralVel = 0;
  private lateralG = 0;
  private longitudinalG = 0;
  private driftAngleDeg = 0;

  // Race Circuit Live Lap Timer, Launch Control, Speed Trap & Drift Score State
  private lapNumber = 1;
  private currentLapSec = 0;
  private bestLapSec: number | null = null;
  private lapCheckpointPassed = false;
  private prevZForLap = 0;
  private launchControlArmed = false;
  private launchBoostTimer = 0;
  private activeSpeedTrapFlash: SpeedTrapFlash | null = null;
  private driftScore = 0;
  private activeDriftPoints = 0;
  private lastHornTime = 0;

  // Orbit Chase Camera User Angles
  private orbitYaw = 0;
  private orbitPitch = 0.28;

  // Multi-Harmonic Web Audio Engine (Engine + Tire Screech + Wind Rush + Turbo BOV)
  private audioCtx: AudioContext | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private osc3: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private tireNoiseGain: GainNode | null = null;
  private tireNoiseFilter: BiquadFilterNode | null = null;
  private windNoiseGain: GainNode | null = null;
  private windNoiseFilter: BiquadFilterNode | null = null;
  private lastThudTime = 0;

  private readonly camGoal = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private readonly sunVec = new THREE.Vector3();

  public getPosition(): { x: number; z: number } {
    return { x: this.x, z: this.z };
  }

  public addOrbitDelta(dx: number, dy: number): void {
    this.orbitYaw -= dx * 0.0065;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.005, 0.06, 1.08);
  }

  public snapToGround(vehicle: BuiltVehicle | null): void {
    this.y = getDrivableHeight(this.x, this.z);
    this.vy = 0;
    if (vehicle) {
      vehicle.root.position.set(this.x, this.y, this.z);
    }
  }

  public initAudio(): void {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      return;
    }
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.audioCtx = ctx;

      this.osc1 = ctx.createOscillator();
      this.osc2 = ctx.createOscillator();
      this.osc3 = ctx.createOscillator();
      this.filter = ctx.createBiquadFilter();
      this.gain = ctx.createGain();

      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      this.osc3.type = 'square';
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 340;
      this.gain.gain.value = 0;

      const subGain = ctx.createGain();
      subGain.gain.value = 0.25;
      this.osc1.connect(this.filter);
      this.osc2.connect(this.filter);
      this.osc3.connect(subGain);
      subGain.connect(this.filter);
      this.filter.connect(this.gain);
      this.gain.connect(ctx.destination);

      this.osc1.start();
      this.osc2.start();
      this.osc3.start();

      // Shared 2-second white noise buffer for tire screech, wind rush, and turbo blow-off whoosh
      const sampleRate = ctx.sampleRate;
      const buf = ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Tire screech bandpass noise loop
      const tireSrc = ctx.createBufferSource();
      tireSrc.buffer = buf;
      tireSrc.loop = true;
      this.tireNoiseFilter = ctx.createBiquadFilter();
      this.tireNoiseFilter.type = 'bandpass';
      this.tireNoiseFilter.frequency.value = 1150;
      this.tireNoiseFilter.Q.value = 5.5;
      this.tireNoiseGain = ctx.createGain();
      this.tireNoiseGain.gain.value = 0;
      tireSrc.connect(this.tireNoiseFilter);
      this.tireNoiseFilter.connect(this.tireNoiseGain);
      this.tireNoiseGain.connect(ctx.destination);
      tireSrc.start();

      // High-speed aerodynamic wind rush loop
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      this.windNoiseFilter = ctx.createBiquadFilter();
      this.windNoiseFilter.type = 'bandpass';
      this.windNoiseFilter.frequency.value = 420;
      this.windNoiseFilter.Q.value = 0.9;
      this.windNoiseGain = ctx.createGain();
      this.windNoiseGain.gain.value = 0;
      windSrc.connect(this.windNoiseFilter);
      this.windNoiseFilter.connect(this.windNoiseGain);
      this.windNoiseGain.connect(ctx.destination);
      windSrc.start();
    } catch {
      // Ignore blocked audio context
    }
  }

  public stopAudio(): void {
    if (!this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    this.gain?.gain.setTargetAtTime(0, now, 0.06);
    this.tireNoiseGain?.gain.setTargetAtTime(0, now, 0.05);
    this.windNoiseGain?.gain.setTargetAtTime(0, now, 0.06);
  }

  private playTurboWhoosh(enabled: boolean): void {
    if (!enabled || !this.audioCtx || !this.noiseBuffer) return;
    try {
      const ctx = this.audioCtx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, now);
      bp.frequency.exponentialRampToValueAtTime(680, now + 0.24);
      bp.Q.value = 2.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.085, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.26);
    } catch {
      // ignore
    }
  }

  private playImpactThud(intensity: number, enabled: boolean): void {
    if (!enabled || !this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    if (now - this.lastThudTime < 0.18) return;
    this.lastThudTime = now;
    try {
      const osc = this.audioCtx.createOscillator();
      const g = this.audioCtx.createGain();
      osc.type = 'sine';
      const power = THREE.MathUtils.clamp(intensity, 1, 20);
      osc.frequency.setValueAtTime(95 + power * 3.2, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.17);
      g.gain.setValueAtTime(Math.min(0.24, power * 0.015), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g);
      g.connect(this.audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } catch {
      // ignore
    }
  }

  private playTrafficHorn(enabled: boolean): void {
    if (!enabled || !this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    if (now - this.lastHornTime < 2.2) return;
    this.lastHornTime = now;
    try {
      const ctx = this.audioCtx;
      for (const freq of [392, 493.88]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * 1.06, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.94, now + 0.34); // Doppler shift!
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1200;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.042, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(lp);
        lp.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.36);
      }
    } catch {
      // ignore
    }
  }

  private updateAudio(
    enabled: boolean,
    spec: VehicleSpec,
    isMoto: boolean,
    speedKmh: number,
    slipRatio: number,
    onAsphalt: boolean
  ): void {
    if (!this.audioCtx || !this.gain || !this.osc1 || !this.osc2 || !this.osc3 || !this.filter) return;
    const now = this.audioCtx.currentTime;
    if (!enabled) {
      this.gain.gain.setTargetAtTime(0, now, 0.06);
      this.tireNoiseGain?.gain.setTargetAtTime(0, now, 0.05);
      this.windNoiseGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const isEV = spec.engineType === 'electric';
    const isF1 = spec.subVariant === 'f1' || spec.subVariant === 'lmp';

    if (isEV) {
      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';
      this.osc3.type = 'sine';
      const f = 185 + this.rpmNorm * 820;
      this.osc1.frequency.setTargetAtTime(f, now, 0.045);
      this.osc2.frequency.setTargetAtTime(f * 1.5, now, 0.045);
      this.osc3.frequency.setTargetAtTime(f * 2.0, now, 0.045);
      this.filter.frequency.setTargetAtTime(980 + this.rpmNorm * 1450, now, 0.05);
      this.gain.gain.setTargetAtTime(0.025 + this.rpmNorm * 0.045, now, 0.05);
    } else if (isF1) {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'sawtooth';
      this.osc3.type = 'triangle';
      const f = 98 + this.rpmNorm * 310;
      this.osc1.frequency.setTargetAtTime(f, now, 0.04);
      this.osc2.frequency.setTargetAtTime(f * 1.5, now, 0.04);
      this.osc3.frequency.setTargetAtTime(f * 2.0, now, 0.04);
      this.filter.frequency.setTargetAtTime(420 + this.rpmNorm * 1850, now, 0.04);
      this.gain.gain.setTargetAtTime(0.036 + this.rpmNorm * 0.052, now, 0.05);
    } else if (isMoto) {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      this.osc3.type = 'sawtooth';
      const f = 76 + this.rpmNorm * 245;
      this.osc1.frequency.setTargetAtTime(f, now, 0.04);
      this.osc2.frequency.setTargetAtTime(f * 2.0, now, 0.04);
      this.osc3.frequency.setTargetAtTime(f * 1.5, now, 0.04);
      this.filter.frequency.setTargetAtTime(300 + this.rpmNorm * 1250, now, 0.045);
      this.gain.gain.setTargetAtTime(0.038 + this.rpmNorm * 0.055, now, 0.05);
    } else {
      // Deep V8 / V12 / W16 growl with sub-harmonic rumble
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      this.osc3.type = 'square';
      const f = 42 + this.rpmNorm * 162;
      this.osc1.frequency.setTargetAtTime(f, now, 0.045);
      this.osc2.frequency.setTargetAtTime(f * 1.98, now, 0.045);
      this.osc3.frequency.setTargetAtTime(f * 0.5, now, 0.045);
      this.filter.frequency.setTargetAtTime(195 + this.rpmNorm * 920, now, 0.045);
      this.gain.gain.setTargetAtTime(0.042 + this.rpmNorm * 0.062, now, 0.05);
    }

    // Tire screech scaled by slip angle on asphalt (softer rumble off-road)
    if (this.tireNoiseGain && this.tireNoiseFilter) {
      const screech = THREE.MathUtils.clamp((slipRatio - 0.14) * 1.65, 0, 1) * (onAsphalt ? 0.075 : 0.032);
      this.tireNoiseFilter.frequency.setTargetAtTime(onAsphalt ? 1120 + slipRatio * 420 : 480, now, 0.05);
      this.tireNoiseGain.gain.setTargetAtTime(screech, now, 0.04);
    }

    // High-speed aerodynamic wind rush scaling dramatically above 160 km/h
    if (this.windNoiseGain && this.windNoiseFilter) {
      const windLow = THREE.MathUtils.clamp((speedKmh - 95) / 220, 0, 1);
      const windHigh = THREE.MathUtils.clamp((speedKmh - 160) / 160, 0, 1);
      this.windNoiseFilter.frequency.setTargetAtTime(340 + windLow * 520 + windHigh * 480, now, 0.08);
      this.windNoiseGain.gain.setTargetAtTime(windLow * windLow * 0.032 + windHigh * windHigh * 0.068, now, 0.08);
    }
  }

  public reset(
    vehicle: BuiltVehicle | null,
    camera?: THREE.PerspectiveCamera,
    worldEnv?: DriveWorldEnvironment | null
  ): void {
    this.x = 0;
    this.z = 0;
    this.y = getTerrainHeight(0, 0);
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.heading = 0;
    this.steerAngle = 0;
    this.pitchAngle = 0;
    this.rollAngle = 0;
    this.rpmNorm = 0.12;
    this.wheelTravel = [0, 0, 0, 0];
    this.collisionShake = 0;
    this.impactFlash = 0;
    this.elapsedSeconds = 0;
    this.distanceMeters = 0;
    this.wasOnRamp = false;
    this.lastGearNum = 0;
    this.manualGear = null;
    this.prevGearUp = false;
    this.prevGearDown = false;
    this.prevThrottle = 0;
    this.upshiftPopTimer = 0;
    this.prevForwardVel = 0;
    this.prevLateralVel = 0;
    this.lateralG = 0;
    this.longitudinalG = 0;
    this.driftAngleDeg = 0;
    this.lapNumber = 1;
    this.currentLapSec = 0;
    this.bestLapSec = null;
    this.lapCheckpointPassed = false;
    this.prevZForLap = 0;
    this.launchControlArmed = false;
    this.launchBoostTimer = 0;
    this.activeSpeedTrapFlash = null;
    this.driftScore = 0;
    this.activeDriftPoints = 0;
    this.orbitYaw = 0;
    this.orbitPitch = 0.28;

    if (worldEnv) {
      worldEnv.fx.clearSkidMarks();
      worldEnv.extras.syncPositionsToTerrain();
    }

    if (vehicle) {
      vehicle.root.position.set(0, this.y, 0);
      vehicle.root.rotation.set(0, 0, 0);
      for (const wn of vehicle.wheelNodes) {
        const restX = typeof wn.pivot.userData.restX === 'number' ? wn.pivot.userData.restX : wn.localX;
        const restY = typeof wn.pivot.userData.restY === 'number' ? wn.pivot.userData.restY : wn.baseY;
        const restZ = typeof wn.pivot.userData.restZ === 'number' ? wn.pivot.userData.restZ : wn.localZ;
        wn.pivot.position.set(restX, restY, restZ);
        wn.pivot.rotation.y = 0;
        wn.spin.rotation.x = 0;
      }
      if (camera) {
        camera.position.set(0, this.y + (vehicle.isMoto ? 2.0 : 2.75), -7.2);
        camera.lookAt(0, this.y + 0.9, 2.0);
      }
    }
  }

  public step(
    rawDt: number,
    vehicle: BuiltVehicle,
    trimIndex: number,
    input: DriveControlsInput,
    worldEnv: DriveWorldEnvironment,
    camera: THREE.PerspectiveCamera,
    keyLight: THREE.DirectionalLight,
    opts: {
      cameraMode: DriveCameraMode;
      driveMode: DriveModeId;
      weather: DriveWeatherId;
      tractionControl: boolean;
      audioEnabled: boolean;
      timeSec?: number;
    }
  ): DriveTelemetry {
    const dt = Math.min(0.05, Math.max(0.001, Number.isFinite(rawDt) ? rawDt : 0.016));
    const spec = vehicle.spec;
    const eff = getEffectiveSpecs(spec, trimIndex);
    const isMoto = vehicle.isMoto;
    const isEV = spec.engineType === 'electric';
    const driveMode = opts.driveMode;
    const weather = opts.weather;
    const envPreset = DRIVE_ENVIRONMENT_PRESETS[worldEnv.currentEnv];
    const envVis = resolveDriveEnvVisualConfig(worldEnv.currentEnv, weather);

    worldEnv.updateStreamingWorld(this.x, this.z, opts.timeSec ?? this.elapsedSeconds, camera.position);

    const curbWeightKg = Math.max(110, eff.weightLbs * 0.453592);
    const topSpeedKmh = Math.max(115, eff.topSpeedMph * 1.60934);
    const topSpeedMs = topSpeedKmh / 3.6;
    const hpPerTon = (eff.hp * 1000) / curbWeightKg;

    // Drive Mode calibration (Comfort | Sport | Track/Drift)
    const modeThrottleScale = driveMode === 'comfort' ? 0.84 : driveMode === 'track' ? 1.09 : 1.0;
    const modeBrakeScale = driveMode === 'comfort' ? 0.92 : driveMode === 'track' ? 1.12 : 1.02;
    const modeTcTightness = driveMode === 'comfort' ? 1.24 : driveMode === 'track' ? 0.62 : 0.96;

    const accelRate = THREE.MathUtils.clamp(7.8 + hpPerTon * 0.029, 9.8, 33.5) * modeThrottleScale;
    const isSuv = spec.category === 'suv_truck';
    const aeroDragFactor = isSuv ? 1.18 : spec.subVariant === 'f1' ? 1.06 : 1.0;
    const dragCoeff = (accelRate / (topSpeedMs * topSpeedMs)) * aeroDragFactor;

    const isAWD = spec.drivetrain.includes('AWD') || spec.drivetrain.includes('4WD');
    const isFWD = spec.drivetrain.includes('FWD');
    const isRWD = !isAWD && !isFWD;
    const tcOn = opts.tractionControl && driveMode !== 'track';

    const throttleAxis = THREE.MathUtils.clamp(
      Math.max(input.throttle ? 1 : 0, input.throttleAxis ?? 0),
      0,
      1
    );
    let throttle = throttleAxis;
    const brakeInput = THREE.MathUtils.clamp(
      Math.max(input.brakeReverse ? 1 : 0, input.brakeAxis ?? 0),
      0,
      1
    );
    const reverseIn = brakeInput > 0.05 ? 1 : 0;
    const steerIn = THREE.MathUtils.clamp(
      (input.left ? 1 : 0) - (input.right ? 1 : 0) + (input.steerAxis ?? 0),
      -1,
      1
    );
    const handbrake = Boolean(input.handbrake || input.nativeHandbrake);
    // Manual gearbox over-rev protection: cut drive torque at the limiter.
    if (this.manualGear !== null && this.rpmNorm > 0.975) {
      throttle = 0;
    }

    const hw = getHighwayInfo(this.x, this.z);
    const isOffroad =
      spec.category === 'suv_truck' || spec.subVariant === 'rally' || spec.subVariant === 'dirt';
    const isStiffRace = spec.category === 'formula_race' || spec.category === 'hypercar';
    const onAsphalt = hw.onRoad;
    const onFrozenLake = isOnAlpineFrozenLake(worldEnv.currentEnv, this.x, this.z);
    const inTunnel = isInCoastalTunnel(worldEnv.currentEnv, this.x, this.z);
    const inGravelTrap =
      worldEnv.currentEnv === 'race_circuit' &&
      !onAsphalt &&
      hw.distFromCenter < ROAD_HALF_WIDTH + 16;

    const baseGripRaw = onFrozenLake
      ? 0.42
      : onAsphalt
        ? envPreset.asphaltGrip
        : isOffroad
          ? Math.min(0.95, envPreset.offroadGrip + 0.16)
          : envPreset.offroadGrip;

    // Rainstorm reduces tire grip by 18%
    const rainGripScale = weather === 'rainstorm' ? 0.82 : 1.0;
    const drivetrainTractionBonus = isAWD ? 1.09 : isRWD ? 0.98 : 0.95;

    const currentGround = getDrivableHeight(this.x, this.z);
    const isCurrentlyAirborne = this.y > currentGround + 0.18;

    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    let forwardVel = this.vx * sinH + this.vz * cosH;
    let lateralVel = this.vx * cosH - this.vz * sinH;

    // Quadratic Aero Downforce (speed²) — F1/Hypercars stick in 280+ km/h sweepers!
    const downforceCoeff =
      spec.subVariant === 'f1'
        ? 0.145
        : spec.subVariant === 'lmp' || spec.subVariant === 'gt3'
          ? 0.105
          : spec.category === 'hypercar'
            ? 0.082
            : isSuv
              ? 0.012
              : 0.032;
    const downforceKg = Math.round(forwardVel * forwardVel * downforceCoeff);
    const aeroGripBonus = 1 + Math.min(0.68, (downforceKg / Math.max(400, curbWeightKg)) * 0.72);
    const surfaceGrip = baseGripRaw * rainGripScale * drivetrainTractionBonus * aeroGripBonus;

    // Launch Control: Hold Brake + Full Gas from standstill (< 1.2 m/s) holds optimal launch boost RPM!
    const launchControlActive =
      !isCurrentlyAirborne &&
      Math.abs(forwardVel) < 1.2 &&
      throttle > 0 &&
      (reverseIn > 0 || handbrake);
    if (launchControlActive) {
      this.launchControlArmed = true;
      forwardVel = 0;
      lateralVel = 0;
      if (!isEV && Math.random() < 0.16) {
        this.upshiftPopTimer = 0.16;
      }
    } else if (this.launchControlArmed && throttle > 0 && reverseIn === 0 && !handbrake) {
      // Launch cleanly on brake release!
      this.launchControlArmed = false;
      this.launchBoostTimer = 1.85;
      if (!isEV) {
        this.upshiftPopTimer = 0.28;
        this.playTurboWhoosh(opts.audioEnabled);
      }
    } else if (throttle === 0) {
      this.launchControlArmed = false;
    }
    this.launchBoostTimer = Math.max(0, this.launchBoostTimer - dt);
    const launchMultiplier = this.launchBoostTimer > 0 ? 1.26 : 1.0;

    // Pacejka-Inspired Per-Axle Tire Slip Curves (`frontGrip`, `rearGrip`)
    const slipAngleRad = Math.abs(Math.atan2(lateralVel, Math.max(2.5, Math.abs(forwardVel))));
    const pacejka = (slip: number, stiffnessB: number, peakD: number) =>
      peakD * Math.sin(1.42 * Math.atan(stiffnessB * Math.max(0.05, slip)));
    const frontSlipSaturation = pacejka(Math.abs(this.steerAngle) + slipAngleRad * 0.65, 6.2, 1.08);
    const frontGrip = THREE.MathUtils.clamp(
      surfaceGrip * (isFWD ? 0.92 : isAWD ? 0.96 : 1.04) * (1.12 - frontSlipSaturation * 0.18),
      0.42,
      1.65
    );
    const rearThrottleLoad = isRWD && throttle > 0 ? (driveMode === 'track' ? 0.34 : tcOn ? 0.08 : 0.24) : 0;
    const rearGrip = THREE.MathUtils.clamp(
      surfaceGrip * (1.0 - rearThrottleLoad) * (handbrake ? 0.42 : 1.0),
      0.32,
      1.65
    );

    // RWD Power-Oversteer when entering corners with throttle + steer (especially in Sport/Track or TC OFF)
    const rwdPowerOversteer =
      !isMoto &&
      isRWD &&
      (!tcOn || (driveMode === 'sport' && eff.hp > 500)) &&
      throttle > 0 &&
      Math.abs(steerIn) > 0 &&
      forwardVel > 8.5 &&
      eff.hp > 240;

    // Manual mode only: keep the tuned automatic acceleration untouched.
    const manualTorqueMul =
      this.manualGear === null
        ? 1
        : 0.78 + 0.22 * Math.sin(Math.PI * THREE.MathUtils.clamp(this.rpmNorm, 0.05, 0.99));

    if (!isCurrentlyAirborne && !launchControlActive) {
      if (throttle > 0) {
        const tcScale = tcOn && Math.abs(lateralVel) > 2.2 ? 0.80 : 1.0;
        forwardVel += accelRate * surfaceGrip * tcScale * launchMultiplier * throttle * manualTorqueMul * dt;
      } else if (brakeInput > 0.05) {
        if (forwardVel > 0.8) {
          forwardVel = Math.max(0, forwardVel - 34.5 * surfaceGrip * modeBrakeScale * brakeInput * dt);
        } else {
          forwardVel = Math.max(-14.5, forwardVel - 11.5 * brakeInput * dt);
        }
      } else {
        const extraGravelDrag = inGravelTrap ? 7.5 : 0;
        const rollDrag = (handbrake ? 22.0 : (onAsphalt ? 2.2 : 4.2) + extraGravelDrag) * dt;
        if (Math.abs(forwardVel) <= rollDrag) forwardVel = 0;
        else forwardVel -= Math.sign(forwardVel) * rollDrag;
      }

      if (inGravelTrap && forwardVel > 8.0) {
        forwardVel = Math.max(8.0, forwardVel - 6.8 * dt);
      }

      if (handbrake && forwardVel > 0) {
        forwardVel = Math.max(0, forwardVel - 15.5 * dt);
      }
    }

    forwardVel -= Math.sign(forwardVel) * dragCoeff * forwardVel * forwardVel * dt;
    forwardVel = THREE.MathUtils.clamp(forwardVel, -15, topSpeedMs);

    const speedNorm = Math.min(1, Math.abs(forwardVel) / 52);
    const maxSteer = isMoto ? 0.45 : handbrake || rwdPowerOversteer ? 0.60 : 0.46;
    // FWD/AWD understeer naturally softens turn-in when entering hot corners above frontGrip limit
    const understeerFactor =
      !isMoto && (isFWD || isAWD) && Math.abs(forwardVel) > 22 && throttle > 0
        ? THREE.MathUtils.clamp(frontGrip / 1.08, 0.72, 1.0)
        : 1.0;
    const targetSteer = steerIn * maxSteer * (1 - speedNorm * 0.58) * understeerFactor;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer, driveMode === 'track' ? 11.5 : 9.2, dt);

    const turnDir = forwardVel >= 0 ? 1 : -1;
    const wheelbase = Math.max(1.3, spec.dims.wheelbase);
    const driftingInput = (handbrake || rwdPowerOversteer) && !isMoto;
    const oversteerBoost =
      driftingInput ? (driveMode === 'track' ? 1.52 : 1.40) : onFrozenLake ? 1.18 : 1.0 + Math.max(0, frontGrip - rearGrip) * 0.25;
    const steerScale = isCurrentlyAirborne ? 0.12 : 1.0;
    const yawRate =
      (Math.abs(forwardVel) / wheelbase) * Math.tan(this.steerAngle) * oversteerBoost * turnDir * steerScale;
    this.heading += yawRate * dt;

    if (!isCurrentlyAirborne && !launchControlActive) {
      const lateralGripRate = driftingInput
        ? tcOn
          ? 3.1
          : driveMode === 'track'
            ? 1.48
            : 1.75
        : onFrozenLake
          ? 1.95
          : (onAsphalt ? 10.2 : isOffroad ? 7.4 : 5.6) * rearGrip * modeTcTightness;
      lateralVel = THREE.MathUtils.damp(lateralVel, 0, lateralGripRate, dt);
      if (driftingInput && Math.abs(forwardVel) > 5.0 && Math.abs(steerIn) > 0) {
        const kick = handbrake ? 0.44 : driveMode === 'track' ? 0.36 : 0.28;
        lateralVel += -steerIn * Math.abs(forwardVel) * kick * dt;
      }
      if (Math.abs(lateralVel) > 1.8 && Math.sign(steerIn) === Math.sign(lateralVel)) {
        lateralVel = THREE.MathUtils.damp(lateralVel, 0, 2.5, dt);
      }
    }

    // Real Longitudinal & Lateral G-Forces + Slip / Drift Angle
    const rawLonG = (forwardVel - this.prevForwardVel) / (dt * 9.81);
    const rawLatG = (forwardVel * yawRate + (lateralVel - this.prevLateralVel) / dt) / 9.81;
    this.longitudinalG = THREE.MathUtils.damp(
      this.longitudinalG,
      THREE.MathUtils.clamp(rawLonG, -2.5, 2.5),
      8.5,
      dt
    );
    this.lateralG = THREE.MathUtils.damp(
      this.lateralG,
      THREE.MathUtils.clamp(rawLatG, -2.5, 2.5),
      8.5,
      dt
    );
    this.prevForwardVel = forwardVel;
    this.prevLateralVel = lateralVel;

    const rawDriftDeg =
      Math.abs(forwardVel) > 2.5
        ? Math.abs((Math.atan2(lateralVel, Math.abs(forwardVel)) * 180) / Math.PI)
        : 0;
    this.driftAngleDeg = THREE.MathUtils.damp(this.driftAngleDeg, rawDriftDeg, 9.0, dt);

    const newSin = Math.sin(this.heading);
    const newCos = Math.cos(this.heading);
    this.vx = newSin * forwardVel + newCos * lateralVel;
    this.vz = newCos * forwardVel - newSin * lateralVel;

    let nx = this.x + this.vx * dt;
    let nz = this.z + this.vz * dt;

    // Solid Object Collision Detection (Tier-1 immovable world obstacles)
    const bodyRad = isMoto ? 0.88 : Math.max(1.28, spec.dims.width * 0.66);
    for (let i = 0; i < worldEnv.colliders.length; i++) {
      const ob = worldEnv.colliders[i];
      const dx = nx - ob.x;
      const dz = nz - ob.z;
      const minD = ob.radius + bodyRad;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.0001) {
        const dist = Math.sqrt(dSq);
        const normX = dx / dist;
        const normZ = dz / dist;
        nx = ob.x + normX * (minD + 0.02);
        nz = ob.z + normZ * (minD + 0.02);

        const impactSpeed = -(this.vx * normX + this.vz * normZ);
        if (impactSpeed > 0) {
          const speedMag = Math.hypot(this.vx, this.vz);
          const headOnRatio =
            speedMag > 0.1 ? THREE.MathUtils.clamp(impactSpeed / speedMag, 0, 1) : 1;
          const restitution = headOnRatio > 0.55 ? 0.32 : 0.18;
          this.vx += (1 + restitution) * impactSpeed * normX;
          this.vz += (1 + restitution) * impactSpeed * normZ;
          const damping = THREE.MathUtils.lerp(0.86, 0.36, headOnRatio);
          this.vx *= damping;
          this.vz *= damping;

          this.heading += (normX * newCos - normZ * newSin) * Math.min(0.24, impactSpeed * 0.018);

          if (impactSpeed > 1.6) {
            this.collisionShake = Math.min(0.42, this.collisionShake + impactSpeed * 0.028);
            this.impactFlash = 0.65;
            this.playImpactThud(impactSpeed, opts.audioEnabled);
            for (let k = 0; k < 7; k++) {
              worldEnv.emitParticle(
                ob.x + normX * ob.radius,
                ob.y + 0.65,
                ob.z + normZ * ob.radius,
                normX * 2.8 + (Math.random() - 0.5) * 2.8,
                1.6 + Math.random() * 2.0,
                normZ * 2.8 + (Math.random() - 0.5) * 2.8
              );
            }
          }
        }
      }
    }

    // Living World Extras Step: Rainstorm + AI Traffic + Speed Trap Gates + Drift Zones + Knockable Props
    const extrasRes = worldEnv.extras.update(
      dt,
      nx,
      this.y,
      nz,
      this.vx,
      this.vz,
      Math.abs(forwardVel) * 3.6,
      bodyRad,
      camera.position
    );

    if (extrasRes.trafficCollision) {
      const tc = extrasRes.trafficCollision;
      nx = tc.nx;
      nz = tc.nz;
      this.vx *= -0.35;
      this.vz *= -0.35;
      this.collisionShake = Math.min(0.48, this.collisionShake + tc.impactSpeed * 0.032);
      this.impactFlash = 0.72;
      this.playImpactThud(tc.impactSpeed, opts.audioEnabled);
      this.playTrafficHorn(opts.audioEnabled);
    } else if (extrasRes.passedCloseToTraffic) {
      this.playTrafficHorn(opts.audioEnabled);
    }

    if (extrasRes.newlyKnockedProps > 0) {
      this.collisionShake = Math.min(0.22, this.collisionShake + 0.06);
      this.playImpactThud(4.5, opts.audioEnabled);
    }

    if (extrasRes.triggeredSpeedTrap) {
      this.activeSpeedTrapFlash = extrasRes.triggeredSpeedTrap;
    } else if (this.activeSpeedTrapFlash && Date.now() > this.activeSpeedTrapFlash.expiresAt) {
      this.activeSpeedTrapFlash = null;
    }

    // Coastal ocean shoreline safety curb
    if (worldEnv.currentEnv === 'coastal_highway' && nx > 235) {
      nx = 235;
      if (this.vx > 0) this.vx *= -0.3;
    }

    const MAX_WORLD = 2950;
    if (Math.abs(nx) > MAX_WORLD) {
      nx = Math.sign(nx) * MAX_WORLD;
      this.vx *= -0.3;
    }
    if (Math.abs(nz) > MAX_WORLD) {
      nz = Math.sign(nz) * MAX_WORLD;
      this.vz *= -0.3;
    }

    const prevX = this.x;
    const prevZ = this.z;
    this.x = Number.isFinite(nx) ? nx : 0;
    this.z = Number.isFinite(nz) ? nz : 0;

    const stepDist = Math.hypot(this.x - prevX, this.z - prevZ);
    if (Number.isFinite(stepDist) && stepDist < 20) {
      this.distanceMeters += stepDist;
    }
    if (Math.abs(forwardVel) > 0.3 || this.elapsedSeconds > 0) {
      this.elapsedSeconds += dt;
      if (worldEnv.currentEnv === 'race_circuit') {
        this.currentLapSec += dt;
      }
    }

    // Race Circuit Live Lap Timing (Start/Finish gantry at z = 0 on main straight)
    if (worldEnv.currentEnv === 'race_circuit') {
      if (this.z > 260 || Math.hypot(this.x, this.z) > 420) {
        this.lapCheckpointPassed = true;
      }
      const crossedStartLine =
        this.lapCheckpointPassed &&
        Math.abs(this.x) < 22 &&
        ((this.prevZForLap < 0 && this.z >= 0) || (this.prevZForLap > 0 && this.z <= 0));
      if (crossedStartLine && this.currentLapSec > 12) {
        if (this.bestLapSec === null || this.currentLapSec < this.bestLapSec) {
          this.bestLapSec = this.currentLapSec;
        }
        this.lapNumber += 1;
        this.currentLapSec = 0;
        this.lapCheckpointPassed = false;
      }
      this.prevZForLap = this.z;
    }

    // Ground Contact Probes + Real Wheel Pivots (preserving exact GLB pivot positions!)
    const wNodes = vehicle.wheelNodes;
    let avgH = 0;
    let frontH = 0;
    let rearH = 0;
    let leftH = 0;
    let rightH = 0;
    let fCount = 0;
    let rCount = 0;
    let lCount = 0;
    let riCount = 0;
    let suspSum = 0;

    const isSliding =
      !isCurrentlyAirborne &&
      (this.driftAngleDeg > 9.5 ||
        Math.abs(lateralVel) > 2.2 ||
        (handbrake && Math.abs(forwardVel) > 4.0));

    if (wNodes.length > 0) {
      for (let i = 0; i < wNodes.length; i++) {
        const wn = wNodes[i];
        const wx = this.x + wn.localX * newCos + wn.localZ * newSin;
        const wz = this.z - wn.localX * newSin + wn.localZ * newCos;
        const gh = getDrivableHeight(wx, wz);

        avgH += gh;
        if (wn.front) {
          frontH += gh;
          fCount++;
        } else {
          rearH += gh;
          rCount++;
        }
        if (wn.side >= 0) {
          leftH += gh;
          lCount++;
        }
        if (wn.side <= 0) {
          rightH += gh;
          riCount++;
        }

        // Rotate ONLY spinPivot.rotation.x and front steerPivot.rotation.y — never touch pivot X/Z
        wn.spin.rotation.x += (forwardVel / Math.max(0.2, wn.radius)) * dt;
        if (wn.front) {
          wn.pivot.rotation.y = this.steerAngle * 1.15;
        }

        const driven = !wn.front || isAWD;
        const rainSpray = weather === 'rainstorm' && !isCurrentlyAirborne && Math.abs(forwardVel) > 10 ? 0.45 : 0;
        const sprayProb = Math.max(
          rainSpray,
          isCurrentlyAirborne || onAsphalt
            ? isSliding && !isCurrentlyAirborne
              ? 0.68
              : 0
            : isSliding
              ? 0.92
              : driven && Math.abs(forwardVel) > 2.2
                ? Math.min(0.75, Math.abs(forwardVel) * 0.03)
                : 0
        );
        const burnoutSpin = launchControlActive && !wn.front;
        if ((sprayProb > 0 && Math.random() < sprayProb) || (burnoutSpin && Math.random() < 0.72)) {
          worldEnv.emitParticle(
            wx,
            gh,
            wz,
            -this.vx * 0.34,
            0.55 + Math.abs(forwardVel) * 0.035 + (isSliding || burnoutSpin ? 0.55 : 0),
            -this.vz * 0.34,
            isSliding || burnoutSpin
          );
        }
      }
      avgH = avgH / wNodes.length;
    } else {
      // Single-mesh .glb (TRELLIS.2 / Tripo3D): sample virtual ground contact probes from spec.dims
      const halfWb = Math.max(0.65, spec.dims.wheelbase * 0.5);
      const halfTrk = isMoto ? 0 : Math.max(0.55, spec.dims.width * 0.42);
      const virtualProbes: Array<{ lx: number; lz: number; front: boolean; side: number }> = isMoto
        ? [
            { lx: 0, lz: halfWb, front: true, side: 0 },
            { lx: 0, lz: -halfWb, front: false, side: 0 },
          ]
        : [
            { lx: halfTrk, lz: halfWb, front: true, side: 1 },
            { lx: -halfTrk, lz: halfWb, front: true, side: -1 },
            { lx: halfTrk, lz: -halfWb, front: false, side: 1 },
            { lx: -halfTrk, lz: -halfWb, front: false, side: -1 },
          ];

      for (const p of virtualProbes) {
        const wx = this.x + p.lx * newCos + p.lz * newSin;
        const wz = this.z - p.lx * newSin + p.lz * newCos;
        const gh = getDrivableHeight(wx, wz);

        avgH += gh;
        if (p.front) {
          frontH += gh;
          fCount++;
        } else {
          rearH += gh;
          rCount++;
        }
        if (p.side >= 0) {
          leftH += gh;
          lCount++;
        }
        if (p.side <= 0) {
          rightH += gh;
          riCount++;
        }

        const driven = !p.front || isAWD;
        const sprayProb =
          isCurrentlyAirborne || onAsphalt
            ? isSliding && !isCurrentlyAirborne
              ? 0.68
              : 0
            : isSliding
              ? 0.92
              : driven && Math.abs(forwardVel) > 2.2
                ? Math.min(0.75, Math.abs(forwardVel) * 0.03)
                : 0;
        const burnoutSpinV = launchControlActive && !p.front;
        if ((sprayProb > 0 && Math.random() < sprayProb) || (burnoutSpinV && Math.random() < 0.72)) {
          worldEnv.emitParticle(
            wx,
            gh,
            wz,
            -this.vx * 0.34,
            0.55 + Math.abs(forwardVel) * 0.035 + (isSliding || burnoutSpinV ? 0.55 : 0),
            -this.vz * 0.34,
            isSliding || burnoutSpinV
          );
        }
      }
      avgH = avgH / virtualProbes.length;
    }

    const rampNow = getRampSurface(this.x, this.z);
    const rampAhead = getRampSurface(this.x + newSin * 1.2, this.z + newCos * 1.2);

    if (this.wasOnRamp && !rampNow.onRamp && Math.abs(forwardVel) > 8) {
      this.vy = Math.max(this.vy, Math.abs(forwardVel) * Math.sin(0.24));
    }
    this.wasOnRamp = rampNow.onRamp;

    if (rampNow.onRamp && !rampAhead.onRamp && forwardVel > 10) {
      this.vy = Math.max(this.vy, forwardVel * Math.sin(rampNow.slopePitch));
    }

    this.vy -= 9.81 * dt;
    const nextY = this.y + this.vy * dt;
    let isAirborne = false;

    if (nextY <= avgH + 0.02) {
      if (this.vy < -3.5) {
        this.collisionShake = Math.min(0.32, this.collisionShake + Math.abs(this.vy) * 0.024);
        this.playImpactThud(Math.abs(this.vy) * 0.9, opts.audioEnabled);
      }
      this.y = THREE.MathUtils.damp(this.y, avgH, 18.0, dt);
      this.vy = Math.max(0, (avgH - this.y) / Math.max(0.016, dt));
      if (rampNow.onRamp && forwardVel > 4) {
        this.vy = Math.max(this.vy, forwardVel * Math.sin(rampNow.slopePitch));
      }
    } else {
      this.y = nextY;
      isAirborne = this.y > avgH + 0.22;
    }

    if (!Number.isFinite(this.y)) this.y = avgH;
    if (!Number.isFinite(this.vy)) this.vy = 0;

    // Dynamic Weight Transfer: Pitch (squat/dive) & Chassis-Stiffness Roll (or up to 42° moto lean!)
    const stiffness = isStiffRace ? 0.55 : isOffroad ? 1.55 : 1.0;
    const targetPitch = isAirborne
      ? THREE.MathUtils.clamp(-this.vy * 0.032, -0.32, 0.28)
      : -Math.atan2(frontH / Math.max(1, fCount) - rearH / Math.max(1, rCount), wheelbase);
    const weightTransferPitch = isAirborne
      ? 0
      : THREE.MathUtils.clamp(-this.longitudinalG * 0.042 * stiffness * (isMoto ? 1.45 : 1.0), -0.095, 0.095);
    this.pitchAngle = THREE.MathUtils.damp(this.pitchAngle, targetPitch + weightTransferPitch, 8.0, dt);

    if (isMoto) {
      // Motorcycles lean smoothly into corners up to 42 deg (0.733 rad) based on speed & steering
      const targetLean = THREE.MathUtils.clamp(
        -this.steerAngle * Math.min(1, Math.abs(forwardVel) / 13) * 1.68,
        -0.733,
        0.733
      );
      this.rollAngle = THREE.MathUtils.damp(this.rollAngle, targetLean, 7.5, dt);
    } else {
      const terrainRoll = isAirborne
        ? 0
        : Math.atan2(
            leftH / Math.max(1, lCount) - rightH / Math.max(1, riCount),
            Math.max(1.2, spec.dims.width * 0.85)
          );
      const latRoll = isAirborne
        ? 0
        : THREE.MathUtils.clamp(this.lateralG * 0.068 * stiffness, -0.16, 0.16);
      this.rollAngle = THREE.MathUtils.damp(this.rollAngle, terrainRoll + latRoll, 8.0, dt);
    }

    // Bounded GLB vertical suspension travel (±0.06m around restY) so wheels never detach or float above fenders
    const maxTravel = vehicle.isGlb ? 0.06 : isOffroad ? 0.22 : 0.14;
    for (let i = 0; i < wNodes.length; i++) {
      const wn = wNodes[i];
      const wx = this.x + wn.localX * newCos + wn.localZ * newSin;
      const wz = this.z - wn.localX * newSin + wn.localZ * newCos;
      const localDiff = isAirborne ? -maxTravel * 0.72 : getDrivableHeight(wx, wz) - this.y;
      const targetTravel = THREE.MathUtils.clamp(localDiff * 0.68, -maxTravel, maxTravel);
      const prev = this.wheelTravel[i] ?? 0;
      const next = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(prev, targetTravel, 16.0, dt),
        -maxTravel,
        maxTravel
      );
      this.wheelTravel[i] = next;
      const restY = typeof wn.pivot.userData.restY === 'number' ? wn.pivot.userData.restY : wn.baseY;
      wn.pivot.position.y = restY + next;
      suspSum += Math.abs(next);
    }

    vehicle.root.position.set(this.x, this.y, this.z);
    vehicle.root.rotation.order = 'YXZ';
    vehicle.root.rotation.set(this.pitchAngle, this.heading, this.rollAngle);

    // Tight 45m x 45m vehicle-tracking PCFSoftShadowMap frustum centered 12m ahead of the car
    const shadowLeadX = this.x + newSin * 12.0;
    const shadowLeadZ = this.z + newCos * 12.0;
    this.sunVec.set(envVis.sunDir[0], envVis.sunDir[1], envVis.sunDir[2]).normalize();
    keyLight.position.set(
      shadowLeadX + this.sunVec.x * 52,
      this.y + this.sunVec.y * 52,
      shadowLeadZ + this.sunVec.z * 52
    );
    keyLight.target.position.set(shadowLeadX, this.y, shadowLeadZ);
    keyLight.target.updateMatrixWorld();
    keyLight.shadow.camera.updateProjectionMatrix();

    this.collisionShake = THREE.MathUtils.damp(this.collisionShake, 0, 10.0, dt);
    this.impactFlash = Math.max(0, this.impactFlash - dt);

    const speedKmhExact = Number.isFinite(forwardVel) ? Math.abs(forwardVel) * 3.6 : 0;
    const speedKmh = Math.round(speedKmhExact);
    const speedMph = Math.round(speedKmhExact / 1.60934);

    // 4-Mode Driving Camera System + Speed/Curb/Rough-Terrain Micro-Shake
    const camMode = opts.cameraMode;
    const onCurbOrRough = !isAirborne && (!onAsphalt || hw.isCurbZone);
    const microShakeAmp = onCurbOrRough
      ? Math.min(0.055, (speedKmhExact / 220) * 0.055)
      : speedKmhExact > 160
        ? Math.min(0.026, ((speedKmhExact - 160) / 180) * 0.026)
        : 0;
    const roadVib =
      !isAirborne && speedKmhExact > 40
        ? Math.sin((opts.timeSec ?? this.elapsedSeconds) * 44) *
          Math.max(microShakeAmp, Math.min(0.022, (speedKmhExact / 320) * 0.016))
        : 0;

    let camDamp = 6.8;
    let targetFov = 55 + Math.min(20, (speedKmhExact / 300) * 20); // 55° at rest -> 75° at 300+ km/h

    if (camMode === 'hood') {
      const hoodDist = isMoto ? 0.25 : spec.dims.length * 0.24;
      const hoodH = isMoto ? 1.24 : spec.dims.height + 0.14;
      this.camGoal.set(this.x + newSin * hoodDist, this.y + hoodH + roadVib, this.z + newCos * hoodDist);
      this.camLook.set(this.x + newSin * 32, this.y + hoodH - 0.35, this.z + newCos * 32);
      camDamp = 18;
      targetFov = 64 + Math.min(10, (speedKmhExact / 300) * 10);
    } else if (camMode === 'orbit') {
      const dist = isMoto ? 6.2 : 9.2;
      const yaw = this.heading + Math.PI + this.orbitYaw;
      const horiz = Math.cos(this.orbitPitch) * dist;
      const vert = Math.sin(this.orbitPitch) * dist;
      const bx = this.x + Math.sin(yaw) * horiz;
      const bz = this.z + Math.cos(yaw) * horiz;
      const bg = getTerrainHeight(bx, bz);
      this.camGoal.set(bx, Math.max(this.y + 1.0 + vert, bg + 1.2), bz);
      this.camLook.set(this.x, this.y + (isMoto ? 0.78 : 0.95), this.z);
      camDamp = 9.0;
      targetFov = 56;
    } else if (camMode === 'wheel') {
      // Low trackside / wheel-quarter cinematic angle framing spinning rim, caliper & smoke
      const sideX = isMoto ? 1.55 : spec.dims.width * 0.5 + 1.38;
      const backZ = -(spec.dims.wheelbase * 0.5 + 1.15);
      const wx = this.x + sideX * newCos + backZ * newSin;
      const wz = this.z - sideX * newSin + backZ * newCos;
      const wg = getTerrainHeight(wx, wz);
      this.camGoal.set(wx, Math.max(this.y + 0.58 + roadVib, wg + 0.42), wz);
      this.camLook.set(
        this.x + (sideX * 0.25) * newCos + (spec.dims.wheelbase * 0.42) * newSin,
        this.y + spec.dims.wheelRadius * 1.1,
        this.z - (sideX * 0.25) * newSin + (spec.dims.wheelbase * 0.42) * newCos
      );
      camDamp = 14.5;
      targetFov = 52 + Math.min(10, (speedKmhExact / 260) * 10);
    } else {
      // Dynamic Chase Cam with speed-reactive velocity lag & FOV expansion (55° -> 74°)
      const lagExtra = Math.min(1.65, (speedKmhExact / 280) * 1.65);
      const camDist = (isMoto ? 4.8 : 7.3) + lagExtra;
      const camH = isMoto ? 1.92 : 2.55;
      const bx = this.x - newSin * camDist;
      const bz = this.z - newCos * camDist;
      const bg = getTerrainHeight(bx, bz);
      this.camGoal.set(bx, Math.max(this.y + camH + roadVib, bg + 1.15), bz);
      this.camLook.set(this.x + newSin * 5.2, this.y + (isMoto ? 0.85 : 1.05), this.z + newCos * 5.2);
      camDamp = 6.6;
    }

    const sx = this.collisionShake > 0.005 ? (Math.random() - 0.5) * this.collisionShake : 0;
    const sy = this.collisionShake > 0.005 ? (Math.random() - 0.5) * this.collisionShake * 0.7 : 0;
    const nextCamX = THREE.MathUtils.damp(camera.position.x, this.camGoal.x + sx, camDamp, dt);
    const nextCamY = THREE.MathUtils.damp(camera.position.y, this.camGoal.y + sy, camDamp, dt);
    const nextCamZ = THREE.MathUtils.damp(camera.position.z, this.camGoal.z, camDamp, dt);
    if (Number.isFinite(nextCamX) && Number.isFinite(nextCamY) && Number.isFinite(nextCamZ)) {
      camera.position.set(nextCamX, nextCamY, nextCamZ);
    }
    camera.lookAt(this.camLook);

    if (Math.abs(camera.fov - targetFov) > 0.06) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5.2, dt);
      camera.updateProjectionMatrix();
    }

    // Multi-Gear Transmission (6/7/8-speed progressive ratios + redline bounce!)
    const gearThresholds = isMoto
      ? [0.22, 0.39, 0.56, 0.72, 0.87, 1.0] // 6-speed moto
      : spec.subVariant === 'f1' || spec.category === 'hypercar'
        ? [0.16, 0.28, 0.41, 0.54, 0.67, 0.79, 0.90, 1.0] // 8-speed race/hypercar
        : [0.18, 0.32, 0.47, 0.62, 0.76, 0.89, 1.0]; // 7-speed performance
    this.gearCount = gearThresholds.length;
    const ratio = Math.min(0.999, speedKmhExact / Math.max(90, topSpeedKmh));

    let autoGear = gearThresholds.length;
    let autoLow = 0;
    let autoHigh = 1;
    for (let i = 0; i < gearThresholds.length; i++) {
      if (ratio <= gearThresholds[i]) {
        autoGear = i + 1;
        autoLow = i === 0 ? 0 : gearThresholds[i - 1] * 0.74;
        autoHigh = gearThresholds[i];
        break;
      }
    }

    // Sequential manual gearbox: first shift captures the current auto gear.
    const shiftUp = Boolean(input.gearUp) && !this.prevGearUp;
    const shiftDown = Boolean(input.gearDown) && !this.prevGearDown;
    this.prevGearUp = Boolean(input.gearUp);
    this.prevGearDown = Boolean(input.gearDown);
    if (!isEV && (shiftUp || shiftDown)) {
      const seed = this.manualGear ?? Math.max(1, autoGear);
      this.manualGear = THREE.MathUtils.clamp(
        seed + (shiftUp ? 1 : -1),
        1,
        gearThresholds.length
      );
    }

    let gear = 'N';
    let gearNum = 0;
    let targetRpm = 0.12;
    if (forwardVel < -0.35) {
      gear = 'R';
      gearNum = -1;
      targetRpm = Math.min(0.85, 0.22 + Math.abs(forwardVel) / 14);
    } else if (forwardVel > 0.4) {
      if (isEV) {
        gear = 'D';
        gearNum = 1;
        targetRpm = Math.min(1.0, 0.14 + (speedKmhExact / topSpeedKmh) * 0.86);
      } else {
        const g = this.manualGear ?? autoGear;
        const low = g === 1 ? 0 : gearThresholds[g - 2] * 0.74;
        const high = gearThresholds[g - 1];
        gear = String(g);
        gearNum = g;
        const frac = THREE.MathUtils.clamp((ratio - low) / Math.max(0.05, high - low), 0, 1);
        targetRpm = THREE.MathUtils.clamp(0.24 + frac * 0.72 + (throttle > 0 ? 0.06 : -0.05), 0.14, 0.995);
        // Rev-limiter bounce near redline
        if (targetRpm > 0.96 && throttle > 0) {
          targetRpm = 0.94 + Math.abs(Math.sin((opts.timeSec ?? this.elapsedSeconds) * 42)) * 0.055;
        }
      }
    } else if (launchControlActive) {
      gear = 'LC';
      gearNum = 1;
      targetRpm = 0.64 + Math.abs(Math.sin((opts.timeSec ?? this.elapsedSeconds) * 34)) * 0.14;
    } else if (throttle > 0) {
      targetRpm = 0.45;
    }

    // Trigger exhaust flame pop + turbo blow-off whoosh on high-RPM upshift (ICE / Hybrid)
    if (!isEV) {
      const upshifted = gearNum > this.lastGearNum && this.lastGearNum >= 1 && this.rpmNorm > 0.68;
      const throttleLiftPop =
        this.prevThrottle > 0.6 && throttle < 0.1 && this.rpmNorm > 0.72 && speedKmhExact > 55;
      if (upshifted || throttleLiftPop) {
        this.upshiftPopTimer = 0.24;
        if (upshifted) this.playTurboWhoosh(opts.audioEnabled);
      }
    }
    this.lastGearNum = gearNum;
    this.prevThrottle = throttle;
    this.upshiftPopTimer = Math.max(0, this.upshiftPopTimer - dt);

    this.rpmNorm = THREE.MathUtils.damp(this.rpmNorm, targetRpm, 9.5, dt);
    const slipRatio = Math.min(1, this.driftAngleDeg / 32);
    this.updateAudio(opts.audioEnabled, spec, isMoto, speedKmhExact, isSliding ? Math.max(0.35, slipRatio) : slipRatio, onAsphalt);
    worldEnv.updateParticles(dt);

    // Surface-specific skid/rut tint (black rubber on asphalt, pale slush on snow, ochre rut on sand)
    const skidColorHex =
      onAsphalt || worldEnv.currentEnv === 'night_neon_city'
        ? 0x0b0d11
        : worldEnv.currentEnv === 'alpine_snow'
          ? 0x8da6bf
          : worldEnv.currentEnv === 'desert_dunes'
            ? 0x8a5b32
            : 0x2a241c;

    // Drift Zone Scoring (live `driftAngle × speed` points inside Drift Zones or extended drifts)
    if (!isAirborne && isSliding && speedKmhExact > 26 && this.driftAngleDeg > 10) {
      const mult = extrasRes.inDriftZone ? 2.4 : 1.0;
      this.activeDriftPoints += this.driftAngleDeg * speedKmhExact * 0.045 * mult * dt;
    } else if (this.activeDriftPoints > 20) {
      this.driftScore += Math.round(this.activeDriftPoints);
      this.activeDriftPoints = 0;
    } else if (!isSliding) {
      this.activeDriftPoints = Math.max(0, this.activeDriftPoints - 45 * dt);
    }

    // Biome-matched gravel/snow/sand debris color for rear-tire kick-up pellets
    const gravelColorHex =
      worldEnv.currentEnv === 'alpine_snow'
        ? 0xe2eef8
        : worldEnv.currentEnv === 'desert_dunes'
          ? 0xc88a4b
          : worldEnv.currentEnv === 'coastal_highway'
            ? 0xbba47e
            : onAsphalt
              ? 0x3b3834
              : 0x6b5c49;

    // Update Contact Shadows, Dynamic Emissive Brake/Reverse/Turn Lights, SpotLight Headlights & Continuous Ribbon Tire Tracks
    const isBraking = Boolean((brakeInput > 0.05 && forwardVel > -0.2) || handbrake);
    const isReversing = forwardVel < -0.25;
    const turnSignal: -1 | 0 | 1 = Math.abs(this.steerAngle) > 0.24 ? (this.steerAngle > 0 ? 1 : -1) : 0;
    const autoHeadlights = envVis.isDarkHeadlights || inTunnel;
    worldEnv.fx.update({
      vehicle,
      x: this.x,
      y: this.y,
      z: this.z,
      groundY: avgH,
      heading: this.heading,
      pitch: this.pitchAngle,
      roll: this.rollAngle,
      isNight: envPreset.isNight || weather === 'midnight',
      forceHeadlights: autoHeadlights,
      skidColorHex,
      onAsphalt,
      gravelColorHex,
      isBraking,
      isReversing,
      turnSignal,
      timeSec: opts.timeSec ?? this.elapsedSeconds,
      isSliding,
      forwardSpeedMs: forwardVel,
      rpmNorm: this.rpmNorm,
      upshiftPopTimer: this.upshiftPopTimer,
      wheelTravel: this.wheelTravel,
      dt,
      getGroundHeight: getDrivableHeight,
    });

    const avgSuspMm = wNodes.length > 0 ? Math.round((suspSum / wNodes.length) * 1000) : 0;
    let surfaceStatus = onFrozenLake
      ? 'FROZEN LAKE ICE'
      : inTunnel
        ? 'COASTAL ROCK TUNNEL'
        : weather === 'rainstorm' && onAsphalt
          ? 'WET STORM ASPHALT'
          : onAsphalt
            ? envPreset.roadSurfaceLabel
            : envPreset.offroadSurfaceLabel;
    if (launchControlActive) surfaceStatus = 'LAUNCH CONTROL ARMED';
    else if (this.impactFlash > 0.05) surfaceStatus = 'SOLID IMPACT';
    else if (isAirborne) surfaceStatus = 'AIRBORNE JUMP';
    else if (extrasRes.inDriftZone && isSliding) surfaceStatus = 'DRIFT ZONE BONUS x2.4';
    else if (isSliding) {
      surfaceStatus = onFrozenLake
        ? 'ICE DRIFT'
        : onAsphalt
          ? 'TIRES DRIFTING'
          : 'OFF-ROAD SLIDE';
    }

    const nearbyBlips: MinimapBlip[] = [];
    const RADAR_RANGE_SQ = 260 * 260;
    for (let i = 0; i < JUMP_RAMPS.length; i++) {
      const rm = JUMP_RAMPS[i];
      const dx = rm.x - this.x;
      const dz = rm.z - this.z;
      if (dx * dx + dz * dz < RADAR_RANGE_SQ) {
        nearbyBlips.push({ dx, dz, kind: 'ramp' });
      }
    }
    worldEnv.extras.appendMinimapBlips(this.x, this.z, RADAR_RANGE_SQ, nearbyBlips);
    for (let i = 0; i < worldEnv.colliders.length && nearbyBlips.length < 56; i++) {
      const ob = worldEnv.colliders[i];
      if (ob.type === 'guardrail') continue;
      const dx = ob.x - this.x;
      const dz = ob.z - this.z;
      if (dx * dx + dz * dz < RADAR_RANGE_SQ) {
        nearbyBlips.push({ dx, dz, kind: 'obstacle' });
      }
    }

    const maxRpm = isMoto ? 13500 : spec.subVariant === 'f1' ? 14200 : 7600;
    const launchRpm = launchControlActive ? Math.round(4800 + (this.rpmNorm - 0.6) * 6500) : 0;

    return {
      speedKmh,
      speedMph,
      gear,
      rpmNorm: this.rpmNorm,
      rpmText: isEV
        ? `${Math.round(this.rpmNorm * 100)}% PWR`
        : `${Math.round(900 + this.rpmNorm * maxRpm)} RPM`,
      surfaceStatus,
      suspensionMm: avgSuspMm,
      isSliding,
      isAirborne,
      x: this.x,
      z: this.z,
      heading: this.heading,
      elapsedSeconds: this.elapsedSeconds,
      distanceKm: this.distanceMeters / 1000,
      nearbyBlips,
      lateralG: Number(this.lateralG.toFixed(2)),
      longitudinalG: Number(this.longitudinalG.toFixed(2)),
      driftAngleDeg: Math.round(this.driftAngleDeg),
      tractionControlActive: tcOn,
      lapNumber: this.lapNumber,
      currentLapSec: this.currentLapSec,
      bestLapSec: this.bestLapSec,
      onRaceCircuit: worldEnv.currentEnv === 'race_circuit',
      inTunnel,
      cameraMode: camMode,
      driveMode,
      weather,
      launchControlActive,
      launchRpm,
      speedTrapFlash: this.activeSpeedTrapFlash,
      speedTrapRecordKmh: worldEnv.extras.getBestSpeedTrapKmh(),
      driftScore: this.driftScore,
      activeDriftPoints: Math.round(this.activeDriftPoints),
      inDriftZone: extrasRes.inDriftZone,
      propsKnocked: worldEnv.extras.getPropsKnockedCount(),
      downforceKg,
      shiftPulse: Math.min(1, this.upshiftPopTimer / 0.24),
    };
  }
}
