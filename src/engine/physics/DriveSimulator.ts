import * as THREE from 'three';
import { getEffectiveSpecs } from '../../data/vehicleCatalog';
import type {
  BuiltVehicle,
  DriveControlsInput,
  DriveEnvironmentId,
  DriveTelemetry,
  MinimapBlip,
} from '../../types/vehicle';
import {
  createCoastalOceanWater,
  createUpgradedPropGeometries,
  DRIVE_ENV_VISUALS,
  getDrivePbrTextures,
} from './DriveEnvironmentPBR';
import { DriveVehicleFX } from './DriveVehicleFX';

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
    asphaltGrip: 1.24,
    offroadGrip: 0.94,
    particleHex: 0xd8dee6,
    particleOpacity: 0.56,
    roadSurfaceLabel: 'FIA RACE ASPHALT',
    offroadSurfaceLabel: 'TRACK RUNOFF',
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
    asphaltGrip: 1.18,
    offroadGrip: 0.92,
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
    asphaltGrip: 1.12,
    offroadGrip: 0.84,
    particleHex: 0xffffff,
    particleOpacity: 0.82,
    roadSurfaceLabel: 'ALPINE ICE TARMAC',
    offroadSurfaceLabel: 'ALPINE SNOW',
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
    asphaltGrip: 1.15,
    offroadGrip: 0.86,
    particleHex: 0xe6bc84,
    particleOpacity: 0.72,
    roadSurfaceLabel: 'DESERT BLACKTOP',
    offroadSurfaceLabel: 'SAND DUNES',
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
    asphaltGrip: 1.08,
    offroadGrip: 0.98,
    particleHex: 0x7dd3fc,
    particleOpacity: 0.65,
    roadSurfaceLabel: 'WET NEON EXPRESSWAY',
    offroadSurfaceLabel: 'METRO PLAZA',
    isNight: true,
  },
};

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
  fx: DriveVehicleFX;
  setEnvironment: (envId: DriveEnvironmentId, worldX: number, worldZ: number) => void;
  updateStreamingWorld: (worldX: number, worldZ: number, timeSec?: number, cameraPos?: THREE.Vector3) => void;
  emitParticle: (x: number, y: number, z: number, vx: number, vy: number, vz: number) => void;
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
  secondaryInst: THREE.InstancedMesh; // Tire barriers / Cliffs / Boulders / Mesas
  roadsideA: THREE.InstancedMesh; // Guardrails / Streetlamp poles / Track catch-fence posts
  roadsideB: THREE.InstancedMesh; // Glowing streetlamp heads (Night Neon City)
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

const CHUNK_SIZE = 600;
const CHUNK_SEGS = 44;
const PROPS_PRIMARY_PER_CHUNK = 48;
const PROPS_SECONDARY_PER_CHUNK = 24;
const ROADSIDE_PER_CHUNK = 38;

export function buildDriveEnvironment(initialEnv: DriveEnvironmentId = 'race_circuit'): DriveWorldEnvironment {
  setTerrainEnvironment(initialEnv);

  const group = new THREE.Group();
  group.name = 'drive_open_world';
  group.visible = false;

  const pbrTex = getDrivePbrTextures();
  const propGeos = createUpgradedPropGeometries();
  const fx = new DriveVehicleFX();
  group.add(fx.group);

  // High-Res Procedural PBR Terrain Material (swaps diffuse/roughness/bump per biome)
  const terrainMat = new THREE.MeshStandardMaterial({
    map: pbrTex.terrains[initialEnv].map,
    roughnessMap: pbrTex.terrains[initialEnv].roughnessMap,
    bumpMap: pbrTex.terrains[initialEnv].bumpMap,
    bumpScale: 0.22,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.04,
  });

  // High-Res Procedural PBR Asphalt Road Ribbon Material (swaps textures per biome)
  const roadMat = new THREE.MeshStandardMaterial({
    map: pbrTex.roads[initialEnv].map,
    roughnessMap: pbrTex.roads[initialEnv].roughnessMap,
    bumpMap: pbrTex.roads[initialEnv].bumpMap,
    bumpScale: 0.08,
    roughness: 0.85,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  let roadGeo = buildAsphaltRoadRibbonGeometry();
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.renderOrder = 1;
  group.add(roadMesh);

  // Animated Reflective Coastal Ocean Water Shader (visible only in coastal_highway)
  const oceanWater = createCoastalOceanWater();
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

  const fixedColliders: SolidCollider[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [
    terrainMat,
    roadMat,
    primaryAMat,
    skyscraperMat,
    primaryBMat,
    neonCrownMat,
    snowCapMat,
    secondaryMat,
    tireMat,
    roadsideAMat,
    lampHeadMat,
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
  const grandstandSeatMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.52, metalness: 0.1 });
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

    // 3. Environment-Specific Hero Landmarks
    if (envId === 'race_circuit') {
      // FIA Grandstands flanking the Start/Finish straight and main corners
      buildGrandstandAt(22.5, 22, -Math.PI / 2);
      buildGrandstandAt(-22.5, 22, Math.PI / 2);
      buildGrandstandAt(22.5, 165, -Math.PI / 2);
      buildGrandstandAt(-22.5, 315, Math.PI / 2);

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
    const secondaryInst = new THREE.InstancedMesh(propGeos.cliffBoulder, secondaryMat, PROPS_SECONDARY_PER_CHUNK);
    const roadsideA = new THREE.InstancedMesh(propGeos.guardrailPost, roadsideAMat, ROADSIDE_PER_CHUNK);
    const roadsideB = new THREE.InstancedMesh(propGeos.streetlampHead, lampHeadMat, ROADSIDE_PER_CHUNK);

    primaryA.castShadow = true;
    primaryA.receiveShadow = true;
    primaryB.castShadow = true;
    primaryB.receiveShadow = true;
    secondaryInst.castShadow = true;
    secondaryInst.receiveShadow = true;
    roadsideA.castShadow = true;

    for (const inst of [primaryA, primaryB, primaryC, secondaryInst, roadsideA, roadsideB]) {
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
      secondaryInst,
      roadsideA,
      roadsideB,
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

  const applyEnvMaterialStyles = (envId: DriveEnvironmentId) => {
    oceanWater.mesh.visible = envId === 'coastal_highway';

    // Swap high-res procedural PBR road & terrain maps
    const rSet = pbrTex.roads[envId];
    roadMat.map = rSet.map;
    roadMat.roughnessMap = rSet.roughnessMap;
    roadMat.bumpMap = rSet.bumpMap;
    roadMat.roughness = envId === 'night_neon_city' ? 0.18 : envId === 'alpine_snow' ? 0.62 : 0.84;
    roadMat.metalness = envId === 'night_neon_city' ? 0.42 : 0.08;
    roadMat.bumpScale = envId === 'night_neon_city' ? 0.04 : 0.09;
    roadMat.needsUpdate = true;

    const tSet = pbrTex.terrains[envId];
    terrainMat.map = tSet.map;
    terrainMat.roughnessMap = tSet.roughnessMap;
    terrainMat.bumpMap = tSet.bumpMap;
    terrainMat.roughness = envId === 'night_neon_city' ? 0.24 : envId === 'alpine_snow' ? 0.78 : 0.92;
    terrainMat.metalness = envId === 'night_neon_city' ? 0.34 : 0.04;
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
        ch.secondaryInst.geometry = propGeos.tireBarrier;
        ch.secondaryInst.material = tireMat;
        ch.roadsideA.geometry = propGeos.guardrailPost;
        ch.roadsideA.material = roadsideAMat;
        ch.roadsideB.visible = false;
      } else if (envId === 'coastal_highway') {
        ch.primaryA.geometry = propGeos.palmTrunk;
        ch.primaryA.material = primaryAMat;
        ch.primaryB.geometry = propGeos.palmFronds;
        ch.primaryB.material = primaryBMat;
        ch.primaryB.visible = true;
        ch.primaryC.visible = false;
        ch.secondaryInst.geometry = propGeos.cliffBoulder;
        ch.secondaryInst.material = secondaryMat;
        ch.roadsideA.geometry = propGeos.guardrailPost;
        ch.roadsideA.material = roadsideAMat;
        ch.roadsideB.visible = false;
      } else if (envId === 'alpine_snow') {
        ch.primaryA.geometry = propGeos.alpineTrunk;
        ch.primaryA.material = primaryAMat;
        ch.primaryB.geometry = propGeos.alpineBoughs;
        ch.primaryB.material = primaryBMat;
        ch.primaryB.visible = true;
        ch.primaryC.geometry = propGeos.alpineSnowCap;
        ch.primaryC.material = snowCapMat;
        ch.primaryC.visible = true;
        ch.secondaryInst.geometry = propGeos.cliffBoulder;
        ch.secondaryInst.material = secondaryMat;
        ch.roadsideA.geometry = propGeos.guardrailPost;
        ch.roadsideA.material = primaryAMat; // Wooden alpine guardrails!
        ch.roadsideB.visible = false;
      } else if (envId === 'desert_dunes') {
        ch.primaryA.geometry = propGeos.desertScrub;
        ch.primaryA.material = primaryBMat;
        ch.primaryB.visible = false;
        ch.primaryC.visible = false;
        ch.secondaryInst.geometry = propGeos.desertMesa;
        ch.secondaryInst.material = secondaryMat;
        ch.roadsideA.geometry = propGeos.guardrailPost;
        ch.roadsideA.material = roadsideAMat;
        ch.roadsideB.visible = false;
      } else {
        // night_neon_city
        ch.primaryA.geometry = propGeos.skyscraperTower;
        ch.primaryA.material = skyscraperMat;
        ch.primaryB.geometry = propGeos.skyscraperCrown;
        ch.primaryB.material = neonCrownMat;
        ch.primaryB.visible = true;
        ch.primaryC.visible = false;
        ch.secondaryInst.geometry = propGeos.cliffBoulder;
        ch.secondaryInst.material = skyscraperMat;
        ch.roadsideA.geometry = propGeos.streetlampPole;
        ch.roadsideA.material = roadsideAMat;
        ch.roadsideB.geometry = propGeos.streetlampHead;
        ch.roadsideB.material = lampHeadMat;
        ch.roadsideB.visible = true;
      }
    }

    // Tune biome foliage / rock / steel colors
    if (envId === 'race_circuit') {
      primaryAMat.color.setHex(0xb89c84);
      primaryBMat.color.setHex(0x2d6a36);
      roadsideAMat.color.setHex(0xd4dce6);
      roadsideAMat.metalness = 0.78;
      roadsideAMat.roughness = 0.34;
    } else if (envId === 'coastal_highway') {
      primaryAMat.color.setHex(0xc8a986);
      primaryBMat.color.setHex(0x3a8b46);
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

      // Subtle multiplicative vertex tinting so high-res PBR diffuse/roughness/bump textures shine!
      if (currentEnv === 'race_circuit') {
        if (hw.distFromCenter < ROAD_HALF_WIDTH + 6.5) {
          tmpCol.setRGB(0.86, 0.84, 0.78); // Warm gravel runoff trap
        } else {
          const gShade = THREE.MathUtils.clamp((wy + 6) / 24, 0, 1);
          tmpCol.setRGB(0.86 + gShade * 0.14, 0.92 + gShade * 0.08, 0.85 + gShade * 0.10);
        }
      } else if (currentEnv === 'coastal_highway') {
        if (wy < 1.2) {
          tmpCol.setRGB(1.0, 0.95, 0.84); // Sunlit warm shoreline sand
        } else {
          const hShade = THREE.MathUtils.clamp(wy / 24, 0, 1);
          tmpCol.setRGB(0.82 + hShade * 0.16, 0.92 + hShade * 0.06, 0.78 + hShade * 0.10);
        }
      } else if (currentEnv === 'desert_dunes') {
        const dShade = THREE.MathUtils.clamp((wy + 8) / 28, 0, 1);
        tmpCol.setRGB(0.92 + dShade * 0.08, 0.86 + dShade * 0.12, 0.76 + dShade * 0.14);
      } else if (currentEnv === 'night_neon_city') {
        tmpCol.setRGB(0.82, 0.88, 1.0);
      } else {
        // alpine_snow
        const shade = THREE.MathUtils.clamp((wy + 8) / 36, 0, 1);
        tmpCol.setRGB(0.88 + shade * 0.12, 0.92 + shade * 0.08, 0.98 + shade * 0.02);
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
    chunk.primaryA.instanceMatrix.needsUpdate = true;
    chunk.primaryB.instanceMatrix.needsUpdate = true;
    chunk.primaryC.instanceMatrix.needsUpdate = true;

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
        // Aim streetlamp arm inward toward road center; align guardrail tangent to road
        dummy.rotation.set(0, isCity ? -th + (side > 0 ? Math.PI : 0) : -th, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chunk.roadsideA.setMatrixAt(rsCount, dummy.matrix);
        chunk.roadsideB.setMatrixAt(rsCount, dummy.matrix);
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
          chunk.colliders.push({ x: px, y: py, z: pz, radius: 0.44, type: 'guardrail' });
          rsCount++;
        }
      }
    }

    chunk.roadsideA.count = rsCount;
    chunk.roadsideB.count = rsCount;
    chunk.roadsideA.instanceMatrix.needsUpdate = true;
    chunk.roadsideB.instanceMatrix.needsUpdate = true;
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

  // Tire Smoke / Snow Spray / Sand Dust / Wet Mist Particle System
  const PARTICLE_COUNT = 280;
  const partPos = new Float32Array(PARTICLE_COUNT * 3);
  const partVel = new Float32Array(PARTICLE_COUNT * 3);
  const partLife = new Float32Array(PARTICLE_COUNT);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    partPos[i * 3 + 1] = -999;
    partLife[i] = 0;
  }
  const partGeo = new THREE.BufferGeometry();
  partGeo.setAttribute('position', new THREE.BufferAttribute(partPos, 3));
  const partMat = new THREE.PointsMaterial({
    color: DRIVE_ENVIRONMENT_PRESETS[initialEnv].particleHex,
    size: 0.44,
    transparent: true,
    opacity: DRIVE_ENVIRONMENT_PRESETS[initialEnv].particleOpacity,
    depthWrite: false,
  });
  disposableGeos.push(partGeo);
  disposableMats.push(partMat);
  const particles = new THREE.Points(partGeo, partMat);
  particles.frustumCulled = false;
  group.add(particles);

  const setEnvironment = (envId: DriveEnvironmentId, worldX: number, worldZ: number) => {
    currentEnv = envId;
    envHandle.currentEnv = envId;
    setTerrainEnvironment(envId);
    const preset = DRIVE_ENVIRONMENT_PRESETS[envId];
    partMat.color.setHex(preset.particleHex);
    partMat.opacity = preset.particleOpacity;

    fx.clearSkidMarks();
    applyEnvMaterialStyles(envId);

    // Rebuild road ribbon geometry so it conforms tightly to the new biome's terrain elevation!
    roadGeo.dispose();
    roadGeo = buildAsphaltRoadRibbonGeometry();
    roadMesh.geometry = roadGeo;

    rebuildLandmarks(envId);

    lastCenterCx = 99999;
    lastCenterCz = 99999;
    for (const ch of chunks) {
      ch.cx = 99999;
      ch.cz = 99999;
    }
    updateStreamingWorld(worldX, worldZ, 0);
  };

  let cursor = 0;
  const emitParticle = (x: number, y: number, z: number, vx: number, vy: number, vz: number) => {
    const idx = cursor;
    cursor = (cursor + 1) % PARTICLE_COUNT;
    partPos[idx * 3] = x + (Math.random() - 0.5) * 0.24;
    partPos[idx * 3 + 1] = y + 0.08;
    partPos[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.24;
    partVel[idx * 3] = vx + (Math.random() - 0.5) * 1.15;
    partVel[idx * 3 + 1] = vy + Math.random() * 0.95;
    partVel[idx * 3 + 2] = vz + (Math.random() - 0.5) * 1.15;
    partLife[idx] = 0.58 + Math.random() * 0.42;
  };

  const updateParticles = (dt: number) => {
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      if (partLife[i] > 0) {
        partLife[i] -= dt;
        partVel[i * 3 + 1] -= 5.2 * dt;
        partPos[i * 3] += partVel[i * 3] * dt;
        partPos[i * 3 + 1] += partVel[i * 3 + 1] * dt;
        partPos[i * 3 + 2] += partVel[i * 3 + 2] * dt;
        if (partLife[i] <= 0) {
          partPos[i * 3 + 1] = -999;
        }
      }
    }
    (partGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  };

  const dispose = () => {
    roadGeo.dispose();
    oceanWater.dispose();
    propGeos.dispose();
    fx.dispose();
    landmarkTempGeos.forEach((g) => g.dispose());
    disposableGeos.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
  };

  const envHandle: DriveWorldEnvironment = {
    group,
    colliders,
    currentEnv,
    fx,
    setEnvironment,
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
  private prevThrottle = 0;
  private upshiftPopTimer = 0;

  private audioCtx: AudioContext | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private lastThudTime = 0;

  private readonly camGoal = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private readonly sunVec = new THREE.Vector3();

  public getPosition(): { x: number; z: number } {
    return { x: this.x, z: this.z };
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
      this.audioCtx = new AC();
      this.osc1 = this.audioCtx.createOscillator();
      this.osc2 = this.audioCtx.createOscillator();
      this.filter = this.audioCtx.createBiquadFilter();
      this.gain = this.audioCtx.createGain();

      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 340;
      this.gain.gain.value = 0;

      this.osc1.connect(this.filter);
      this.osc2.connect(this.filter);
      this.filter.connect(this.gain);
      this.gain.connect(this.audioCtx.destination);

      this.osc1.start();
      this.osc2.start();
    } catch {
      // Ignore blocked audio context
    }
  }

  public stopAudio(): void {
    if (!this.audioCtx || !this.gain) return;
    this.gain.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.06);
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

  private updateAudio(enabled: boolean, isEV: boolean, isMoto: boolean): void {
    if (!this.audioCtx || !this.gain || !this.osc1 || !this.osc2 || !this.filter) return;
    const now = this.audioCtx.currentTime;
    if (!enabled) {
      this.gain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    if (isEV) {
      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';
      const f = 175 + this.rpmNorm * 720;
      this.osc1.frequency.setTargetAtTime(f, now, 0.05);
      this.osc2.frequency.setTargetAtTime(f * 1.5, now, 0.05);
      this.filter.frequency.setTargetAtTime(950 + this.rpmNorm * 1350, now, 0.05);
      this.gain.gain.setTargetAtTime(0.025 + this.rpmNorm * 0.045, now, 0.06);
    } else {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      const f = (isMoto ? 72 : 46) + this.rpmNorm * (isMoto ? 225 : 155);
      this.osc1.frequency.setTargetAtTime(f, now, 0.05);
      this.osc2.frequency.setTargetAtTime(f * 2.02, now, 0.05);
      this.filter.frequency.setTargetAtTime(220 + this.rpmNorm * 860, now, 0.05);
      this.gain.gain.setTargetAtTime(0.04 + this.rpmNorm * 0.06, now, 0.06);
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
    this.prevThrottle = 0;
    this.upshiftPopTimer = 0;

    if (worldEnv) {
      worldEnv.fx.clearSkidMarks();
    }

    if (vehicle) {
      vehicle.root.position.set(0, this.y, 0);
      vehicle.root.rotation.set(0, 0, 0);
      for (const wn of vehicle.wheelNodes) {
        const restY = typeof wn.pivot.userData.restY === 'number' ? wn.pivot.userData.restY : wn.baseY;
        wn.pivot.position.y = restY;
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
    opts: { hoodCam: boolean; audioEnabled: boolean; timeSec?: number }
  ): DriveTelemetry {
    const dt = Math.min(0.05, Math.max(0.001, Number.isFinite(rawDt) ? rawDt : 0.016));
    const spec = vehicle.spec;
    const eff = getEffectiveSpecs(spec, trimIndex);
    const isMoto = vehicle.isMoto;
    const isEV = spec.engineType === 'electric';
    const envPreset = DRIVE_ENVIRONMENT_PRESETS[worldEnv.currentEnv];
    const envVis = DRIVE_ENV_VISUALS[worldEnv.currentEnv];

    worldEnv.updateStreamingWorld(this.x, this.z, opts.timeSec ?? this.elapsedSeconds, camera.position);

    const topSpeedKmh = Math.max(115, eff.topSpeedMph * 1.60934);
    const topSpeedMs = topSpeedKmh / 3.6;
    const pwrWeight = eff.hp / Math.max(200, eff.weightLbs);
    const accelRate = THREE.MathUtils.clamp(9.2 + pwrWeight * 42.0, 10.5, 31.0);
    const dragCoeff = accelRate / (topSpeedMs * topSpeedMs);

    const throttle = input.throttle ? 1 : 0;
    const reverseIn = input.brakeReverse ? 1 : 0;
    const steerIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);

    const hw = getHighwayInfo(this.x, this.z);
    const isOffroad =
      spec.category === 'suv_truck' || spec.subVariant === 'rally' || spec.subVariant === 'dirt';
    const onAsphalt = hw.onRoad;
    const surfaceGrip = onAsphalt
      ? envPreset.asphaltGrip
      : isOffroad
        ? Math.min(1.12, envPreset.offroadGrip + 0.16)
        : envPreset.offroadGrip;

    const currentGround = getDrivableHeight(this.x, this.z);
    const isCurrentlyAirborne = this.y > currentGround + 0.18;

    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    let forwardVel = this.vx * sinH + this.vz * cosH;
    let lateralVel = this.vx * cosH - this.vz * sinH;

    if (!isCurrentlyAirborne) {
      if (throttle) {
        forwardVel += accelRate * surfaceGrip * dt;
      } else if (reverseIn) {
        if (forwardVel > 0.8) {
          forwardVel = Math.max(0, forwardVel - 32.0 * surfaceGrip * dt);
        } else {
          forwardVel = Math.max(-14.0, forwardVel - 11.0 * dt);
        }
      } else {
        const rollDrag = (input.handbrake ? 22.0 : onAsphalt ? 2.4 : 4.2) * dt;
        if (Math.abs(forwardVel) <= rollDrag) forwardVel = 0;
        else forwardVel -= Math.sign(forwardVel) * rollDrag;
      }

      if (input.handbrake && forwardVel > 0) {
        forwardVel = Math.max(0, forwardVel - 16.0 * dt);
      }
    }

    forwardVel -= Math.sign(forwardVel) * dragCoeff * forwardVel * forwardVel * dt;
    forwardVel = THREE.MathUtils.clamp(forwardVel, -15, topSpeedMs);

    const speedNorm = Math.min(1, Math.abs(forwardVel) / 48);
    const maxSteer = isMoto ? 0.44 : input.handbrake ? 0.58 : 0.46;
    const targetSteer = steerIn * maxSteer * (1 - speedNorm * 0.64);
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer, 9.5, dt);

    const turnDir = forwardVel >= 0 ? 1 : -1;
    const wheelbase = Math.max(1.3, spec.dims.wheelbase);
    const driftBoost = input.handbrake && !isMoto ? 1.48 : 1.0;
    const steerScale = isCurrentlyAirborne ? 0.12 : 1.0;
    const yawRate =
      (Math.abs(forwardVel) / wheelbase) * Math.tan(this.steerAngle) * driftBoost * turnDir * steerScale;
    this.heading += yawRate * dt;

    if (!isCurrentlyAirborne) {
      const lateralGripRate =
        input.handbrake && !isMoto
          ? 2.1
          : (onAsphalt ? 9.5 : isOffroad ? 7.8 : 6.0) * surfaceGrip;
      lateralVel = THREE.MathUtils.damp(lateralVel, 0, lateralGripRate, dt);
      if (input.handbrake && !isMoto && Math.abs(forwardVel) > 5.0 && Math.abs(steerIn) > 0) {
        lateralVel += -steerIn * Math.abs(forwardVel) * 0.38 * dt;
      }
    }

    const newSin = Math.sin(this.heading);
    const newCos = Math.cos(this.heading);
    this.vx = newSin * forwardVel + newCos * lateralVel;
    this.vz = newCos * forwardVel - newSin * lateralVel;

    let nx = this.x + this.vx * dt;
    let nz = this.z + this.vz * dt;

    // Solid Object Collision Detection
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
      (Math.abs(lateralVel) > 2.4 || (input.handbrake && Math.abs(forwardVel) > 4.0));
    const isAWD = spec.drivetrain.includes('AWD') || spec.drivetrain.includes('4WD');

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
        const sprayProb =
          isCurrentlyAirborne || onAsphalt
            ? isSliding && !isCurrentlyAirborne
              ? 0.62
              : 0
            : isSliding
              ? 0.9
              : driven && Math.abs(forwardVel) > 2.2
                ? Math.min(0.75, Math.abs(forwardVel) * 0.03)
                : 0;
        if (sprayProb > 0 && Math.random() < sprayProb) {
          worldEnv.emitParticle(
            wx,
            gh,
            wz,
            -this.vx * 0.25,
            0.7 + Math.abs(forwardVel) * 0.04 + (isSliding ? 0.55 : 0),
            -this.vz * 0.25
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
              ? 0.62
              : 0
            : isSliding
              ? 0.9
              : driven && Math.abs(forwardVel) > 2.2
                ? Math.min(0.75, Math.abs(forwardVel) * 0.03)
                : 0;
        if (sprayProb > 0 && Math.random() < sprayProb) {
          worldEnv.emitParticle(
            wx,
            gh,
            wz,
            -this.vx * 0.25,
            0.7 + Math.abs(forwardVel) * 0.04 + (isSliding ? 0.55 : 0),
            -this.vz * 0.25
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

    const targetPitch = isAirborne
      ? THREE.MathUtils.clamp(-this.vy * 0.032, -0.32, 0.28)
      : -Math.atan2(frontH / Math.max(1, fCount) - rearH / Math.max(1, rCount), wheelbase);
    const accelPitch = isAirborne
      ? 0
      : (throttle ? -0.038 : reverseIn && forwardVel > 1 ? 0.05 : 0) * (isMoto ? 1.6 : 0.85);
    this.pitchAngle = THREE.MathUtils.damp(this.pitchAngle, targetPitch + accelPitch, 7.5, dt);

    if (isMoto) {
      const targetLean = THREE.MathUtils.clamp(
        -this.steerAngle * Math.min(1, Math.abs(forwardVel) / 14) * 1.38,
        -0.62,
        0.62
      );
      this.rollAngle = THREE.MathUtils.damp(this.rollAngle, targetLean, 7.5, dt);
    } else {
      const terrainRoll = isAirborne
        ? 0
        : Math.atan2(
            leftH / Math.max(1, lCount) - rightH / Math.max(1, riCount),
            Math.max(1.2, spec.dims.width * 0.85)
          );
      const bodyRoll = isAirborne
        ? 0
        : this.steerAngle * Math.min(1, Math.abs(forwardVel) / 22) * (isOffroad ? 0.20 : 0.10);
      this.rollAngle = THREE.MathUtils.damp(this.rollAngle, terrainRoll + bodyRoll, 7.5, dt);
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

    // Align tight 2048x2048 directional shadow frustum cleanly along the environment's true sun/moon angle
    this.sunVec.set(envVis.sunDir[0], envVis.sunDir[1], envVis.sunDir[2]).normalize();
    keyLight.position.set(
      this.x + this.sunVec.x * 46,
      this.y + this.sunVec.y * 46,
      this.z + this.sunVec.z * 46
    );
    keyLight.target.position.set(this.x, this.y, this.z);
    keyLight.target.updateMatrixWorld();

    this.collisionShake = THREE.MathUtils.damp(this.collisionShake, 0, 10.0, dt);
    this.impactFlash = Math.max(0, this.impactFlash - dt);

    const camDist = opts.hoodCam ? (isMoto ? 0.22 : 0.42) : isMoto ? 4.9 : 7.6;
    const camH = opts.hoodCam
      ? isMoto
        ? 1.26
        : spec.dims.height + 0.16
      : isMoto
        ? 1.98
        : 2.7;

    if (opts.hoodCam) {
      this.camGoal.set(this.x + newSin * camDist, this.y + camH, this.z + newCos * camDist);
      this.camLook.set(this.x + newSin * 28, this.y + camH - 0.3, this.z + newCos * 28);
    } else {
      const bx = this.x - newSin * camDist;
      const bz = this.z - newCos * camDist;
      const bg = getTerrainHeight(bx, bz);
      this.camGoal.set(bx, Math.max(this.y + camH, bg + 1.2), bz);
      this.camLook.set(this.x + newSin * 5.0, this.y + (isMoto ? 0.85 : 1.08), this.z + newCos * 5.0);
    }

    const sx = this.collisionShake > 0.005 ? (Math.random() - 0.5) * this.collisionShake : 0;
    const sy = this.collisionShake > 0.005 ? (Math.random() - 0.5) * this.collisionShake * 0.7 : 0;
    const nextCamX = THREE.MathUtils.damp(camera.position.x, this.camGoal.x + sx, opts.hoodCam ? 16 : 6.4, dt);
    const nextCamY = THREE.MathUtils.damp(camera.position.y, this.camGoal.y + sy, opts.hoodCam ? 16 : 6.4, dt);
    const nextCamZ = THREE.MathUtils.damp(camera.position.z, this.camGoal.z, opts.hoodCam ? 16 : 6.4, dt);
    if (Number.isFinite(nextCamX) && Number.isFinite(nextCamY) && Number.isFinite(nextCamZ)) {
      camera.position.set(nextCamX, nextCamY, nextCamZ);
    }
    camera.lookAt(this.camLook);

    const targetFov = opts.hoodCam ? 64 : 48 + Math.min(18, (Math.abs(forwardVel) / topSpeedMs) * 18);
    if (Math.abs(camera.fov - targetFov) > 0.06) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5.0, dt);
      camera.updateProjectionMatrix();
    }

    const speedKmhExact = Number.isFinite(forwardVel) ? Math.abs(forwardVel) * 3.6 : 0;
    const speedKmh = Math.round(speedKmhExact);
    const speedMph = Math.round(speedKmhExact / 1.60934);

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
        const maxGears = isMoto ? 6 : 7;
        const ratio = Math.min(0.999, speedKmhExact / Math.max(90, topSpeedKmh));
        const g = Math.min(maxGears, Math.floor(ratio * maxGears) + 1);
        gear = String(g);
        gearNum = g;
        const frac = ratio * maxGears - (g - 1);
        targetRpm = THREE.MathUtils.clamp(0.24 + frac * 0.72 + (throttle ? 0.08 : -0.05), 0.15, 0.99);
      }
    } else if (throttle) {
      targetRpm = 0.45;
    }

    // Trigger exhaust flame pop on high-RPM upshift or sharp high-RPM throttle lift (ICE / Hybrid)
    if (!isEV) {
      const upshifted = gearNum > this.lastGearNum && this.lastGearNum >= 1 && this.rpmNorm > 0.68;
      const throttleLiftPop = this.prevThrottle === 1 && throttle === 0 && this.rpmNorm > 0.72 && speedKmhExact > 55;
      if (upshifted || throttleLiftPop) {
        this.upshiftPopTimer = 0.22;
      }
    }
    this.lastGearNum = gearNum;
    this.prevThrottle = throttle;
    this.upshiftPopTimer = Math.max(0, this.upshiftPopTimer - dt);

    this.rpmNorm = THREE.MathUtils.damp(this.rpmNorm, targetRpm, 9.0, dt);
    this.updateAudio(opts.audioEnabled, isEV, isMoto);
    worldEnv.updateParticles(dt);

    // Update Contact Shadows, Dynamic Emissive Brake Lights, Volumetric Headlights, Exhaust Pops & Tire Skid Marks
    const isBraking = Boolean(input.brakeReverse || input.handbrake);
    worldEnv.fx.update({
      vehicle,
      x: this.x,
      y: this.y,
      z: this.z,
      groundY: avgH,
      heading: this.heading,
      pitch: this.pitchAngle,
      roll: this.rollAngle,
      isNight: envPreset.isNight,
      isBraking,
      isSliding,
      forwardSpeedMs: forwardVel,
      rpmNorm: this.rpmNorm,
      upshiftPopTimer: this.upshiftPopTimer,
      dt,
      getGroundHeight: getDrivableHeight,
    });

    const avgSuspMm = wNodes.length > 0 ? Math.round((suspSum / wNodes.length) * 1000) : 0;
    let surfaceStatus = onAsphalt ? envPreset.roadSurfaceLabel : envPreset.offroadSurfaceLabel;
    if (this.impactFlash > 0.05) surfaceStatus = 'SOLID IMPACT';
    else if (isAirborne) surfaceStatus = 'AIRBORNE JUMP';
    else if (isSliding) surfaceStatus = onAsphalt ? 'TIRES DRIFTING' : 'OFF-ROAD SLIDE';

    const nearbyBlips: MinimapBlip[] = [];
    const RADAR_RANGE_SQ = 240 * 240;
    for (let i = 0; i < JUMP_RAMPS.length; i++) {
      const rm = JUMP_RAMPS[i];
      const dx = rm.x - this.x;
      const dz = rm.z - this.z;
      if (dx * dx + dz * dz < RADAR_RANGE_SQ) {
        nearbyBlips.push({ dx, dz, kind: 'ramp' });
      }
    }
    for (let i = 0; i < worldEnv.colliders.length && nearbyBlips.length < 44; i++) {
      const ob = worldEnv.colliders[i];
      if (ob.type === 'guardrail') continue;
      const dx = ob.x - this.x;
      const dz = ob.z - this.z;
      if (dx * dx + dz * dz < RADAR_RANGE_SQ) {
        nearbyBlips.push({ dx, dz, kind: 'obstacle' });
      }
    }

    return {
      speedKmh,
      speedMph,
      gear,
      rpmNorm: this.rpmNorm,
      rpmText: isEV
        ? `${Math.round(this.rpmNorm * 100)}% PWR`
        : `${Math.round(900 + this.rpmNorm * (isMoto ? 13500 : 7600))} RPM`,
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
    };
  }
}
