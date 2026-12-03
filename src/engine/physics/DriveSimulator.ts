import * as THREE from 'three';
import { getEffectiveSpecs } from '../../data/vehicleCatalog';
import type {
  BuiltVehicle,
  DriveControlsInput,
  DriveEnvironmentId,
  DriveTelemetry,
  MinimapBlip,
} from '../../types/vehicle';
import { getSharedTextures } from '../materials';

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
    skyHex: 0x8cc2f0,
    fogHex: 0xaed4f5,
    fogDensity: 0.00105,
    hemiSky: 0xdbeafe,
    hemiGround: 0x3b6e3f,
    hemiIntensity: 1.05,
    sunColor: 0xfff7e6,
    sunIntensity: 2.35,
    asphaltGrip: 1.24,
    offroadGrip: 0.94,
    particleHex: 0xe2e8f0,
    particleOpacity: 0.62,
    roadSurfaceLabel: 'FIA RACE ASPHALT',
    offroadSurfaceLabel: 'TRACK RUNOFF',
    isNight: false,
  },
  coastal_highway: {
    id: 'coastal_highway',
    label: 'Coastal Highway',
    skyHex: 0x7dd3fc,
    fogHex: 0xbae6fd,
    fogDensity: 0.0011,
    hemiSky: 0xe0f2fe,
    hemiGround: 0x7c8a66,
    hemiIntensity: 1.15,
    sunColor: 0xffedd5,
    sunIntensity: 2.45,
    asphaltGrip: 1.18,
    offroadGrip: 0.92,
    particleHex: 0xfef3c7,
    particleOpacity: 0.65,
    roadSurfaceLabel: 'COASTAL TARMAC',
    offroadSurfaceLabel: 'COASTAL SAND',
    isNight: false,
  },
  alpine_snow: {
    id: 'alpine_snow',
    label: 'Alpine Snow',
    skyHex: 0xcfe0f2,
    fogHex: 0xcfe0f2,
    fogDensity: 0.00135,
    hemiSky: 0xeef6ff,
    hemiGround: 0x8aa4be,
    hemiIntensity: 1.15,
    sunColor: 0xfff4e0,
    sunIntensity: 2.3,
    asphaltGrip: 1.12,
    offroadGrip: 0.84,
    particleHex: 0xffffff,
    particleOpacity: 0.82,
    roadSurfaceLabel: 'HIGHWAY ASPHALT',
    offroadSurfaceLabel: 'ALPINE SNOW',
    isNight: false,
  },
  desert_dunes: {
    id: 'desert_dunes',
    label: 'Desert Dunes',
    skyHex: 0xf4c58e,
    fogHex: 0xefc795,
    fogDensity: 0.00125,
    hemiSky: 0xfef3c7,
    hemiGround: 0xb47945,
    hemiIntensity: 1.1,
    sunColor: 0xffdfad,
    sunIntensity: 2.55,
    asphaltGrip: 1.15,
    offroadGrip: 0.86,
    particleHex: 0xe5b982,
    particleOpacity: 0.72,
    roadSurfaceLabel: 'DESERT BLACKTOP',
    offroadSurfaceLabel: 'SAND DUNES',
    isNight: false,
  },
  night_neon_city: {
    id: 'night_neon_city',
    label: 'Night Neon City',
    skyHex: 0x070a14,
    fogHex: 0x0c1326,
    fogDensity: 0.00175,
    hemiSky: 0x38bdf8,
    hemiGround: 0x1e1b4b,
    hemiIntensity: 0.75,
    sunColor: 0xa5b4fc,
    sunIntensity: 1.15,
    asphaltGrip: 1.08,
    offroadGrip: 0.98,
    particleHex: 0x38bdf8,
    particleOpacity: 0.72,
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
 * Adapts terrain relief smoothly per environment while keeping spawn plaza & roadbed driveable.
 */
export function getTerrainHeight(x: number, z: number): number {
  const sx = Number.isFinite(x) ? x : 0;
  const sz = Number.isFinite(z) ? z : 0;
  const distOrigin = Math.hypot(sx, sz);

  const plazaBlend = THREE.MathUtils.smoothstep(distOrigin, 20, 62);
  const hw = getHighwayInfo(sx, sz);

  if (activeEnvForTerrain === 'night_neon_city') {
    // Crisp urban expressway with subtle elevation undulations
    const cityRoll = Math.sin(sx * 0.0025) * Math.cos(sz * 0.0025) * 1.4 * plazaBlend;
    return Number.isFinite(cityRoll) ? cityRoll : 0;
  }

  if (activeEnvForTerrain === 'race_circuit') {
    // Gentle European Grand Prix circuit banking & rolling spectator hills outside runoff
    const hills =
      (Math.sin(sx * 0.0038) * Math.cos(sz * 0.0034) * 9.5 +
        Math.sin(sx * 0.0085 + sz * 0.0065) * 3.2) *
      plazaBlend;
    const trackElev = Math.sin(sx * 0.0032) * Math.cos(sz * 0.0028) * 3.2 * plazaBlend;
    const h = THREE.MathUtils.lerp(hills, trackElev, hw.roadBlend);
    return Number.isFinite(h) ? h : 0;
  }

  if (activeEnvForTerrain === 'coastal_highway') {
    // Sunlit Pacific coastline: ocean bay drops cleanly to -4.2m on the east (sx > 140)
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
    // Sweeping wind-sculpted Saharan dunes + distant mesas
    const dunes =
      (Math.sin(sx * 0.006 + Math.sin(sz * 0.004) * 1.8) * 12.5 +
        Math.cos(sz * 0.009 - sx * 0.005) * 5.2 +
        Math.sin(sx * 0.024) * 1.1) *
      plazaBlend;
    const roadElev = Math.sin(sx * 0.003) * Math.cos(sz * 0.003) * 4.5 * plazaBlend;
    const h = THREE.MathUtils.lerp(dunes, roadElev, hw.roadBlend);
    return Number.isFinite(h) ? h : 0;
  }

  // Alpine Snow (default alpine relief)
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
  setEnvironment: (envId: DriveEnvironmentId, worldX: number, worldZ: number) => void;
  updateStreamingWorld: (worldX: number, worldZ: number, timeSec?: number) => void;
  emitParticle: (x: number, y: number, z: number, vx: number, vy: number, vz: number) => void;
  updateParticles: (dt: number) => void;
  dispose: () => void;
}

// Keep alias exported so any existing imports stay compatible
export type SnowEnvironment = DriveWorldEnvironment;

interface TerrainChunk {
  cx: number;
  cz: number;
  mesh: THREE.Mesh;
  geo: THREE.PlaneGeometry;
  trunkInst: THREE.InstancedMesh;
  lowerInst: THREE.InstancedMesh;
  upperInst: THREE.InstancedMesh;
  capInst: THREE.InstancedMesh;
  rockInst: THREE.InstancedMesh;
  postInst: THREE.InstancedMesh;
  colliders: SolidCollider[];
}

function hash2D(ix: number, iz: number, salt: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

const CHUNK_SIZE = 600;
const CHUNK_SEGS = 44;
const PROPS_PRIMARY_PER_CHUNK = 52;
const PROPS_SECONDARY_PER_CHUNK = 28;
const POSTS_PER_CHUNK = 36;

export function buildDriveEnvironment(initialEnv: DriveEnvironmentId = 'race_circuit'): DriveWorldEnvironment {
  setTerrainEnvironment(initialEnv);

  const group = new THREE.Group();
  group.name = 'drive_open_world';
  group.visible = false;

  const tex = getSharedTextures();
  const terrainMat = new THREE.MeshStandardMaterial({
    map: tex.snow,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.06,
  });

  // Sunlit Coastal Ocean Plane (visible only in coastal_highway)
  const oceanGeo = new THREE.PlaneGeometry(4200, 4200, 1, 1);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    emissive: 0x075985,
    emissiveIntensity: 0.22,
    roughness: 0.16,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
    transparent: true,
    opacity: 0.9,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.set(1200, -1.35, 0);
  oceanMesh.visible = initialEnv === 'coastal_highway';
  group.add(oceanMesh);

  // Shared instanced prop geometries (dynamically scaled/recolored per environment!)
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.2, 7);
  trunkGeo.translate(0, 1.1, 0);
  const lowerGeo = new THREE.ConeGeometry(1.85, 4.4, 8);
  lowerGeo.translate(0, 3.2, 0);
  const upperGeo = new THREE.ConeGeometry(1.30, 3.5, 8);
  upperGeo.translate(0, 5.5, 0);
  const capGeo = new THREE.ConeGeometry(0.90, 2.0, 8);
  capGeo.translate(0, 6.7, 0);
  const rockGeo = new THREE.DodecahedronGeometry(1.25, 0);
  const postGeo = new THREE.BoxGeometry(0.28, 1.45, 0.28);
  postGeo.translate(0, 0.725, 0);

  // Building/Grandstand tower geometry reused in race_circuit (grandstands/tire stacks) & night_neon_city (skyscrapers)
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  towerGeo.translate(0, 0.5, 0);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.9 });
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1b4332, roughness: 0.82 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.75 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b7a8a, roughness: 0.88, metalness: 0.08 });
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0x7c2d12,
    emissiveIntensity: 0.3,
    roughness: 0.35,
  });

  const fixedColliders: SolidCollider[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [
    oceanGeo,
    trunkGeo,
    lowerGeo,
    upperGeo,
    capGeo,
    rockGeo,
    postGeo,
    towerGeo,
  ];
  const disposableMats: THREE.Material[] = [
    terrainMat,
    oceanMat,
    trunkMat,
    foliageMat,
    capMat,
    rockMat,
    postMat,
  ];

  // Dynamic Jump Ramps + Overhead Gantry Arches group (rebuilt when terrain relief changes)
  const landmarksGroup = new THREE.Group();
  group.add(landmarksGroup);

  const rampDeckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.62, metalness: 0.38 });
  const rampStripeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0x9a3412,
    emissiveIntensity: 0.32,
    roughness: 0.4,
  });
  const archMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.5, roughness: 0.35 });
  const signMat = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    emissive: 0x115e59,
    emissiveIntensity: 0.4,
    roughness: 0.35,
  });
  disposableMats.push(rampDeckMat, rampStripeMat, archMat, signMat);

  const pillarGeo = new THREE.CylinderGeometry(0.45, 0.55, 8.8, 10);
  const beamGeo = new THREE.BoxGeometry(23.5, 0.9, 0.8);
  const signGeo = new THREE.BoxGeometry(12.2, 1.9, 0.28);
  disposableGeos.push(pillarGeo, beamGeo, signGeo);

  const rampGeos: THREE.BufferGeometry[] = [];
  const rebuildLandmarks = (envId: DriveEnvironmentId) => {
    landmarksGroup.clear();
    rampGeos.forEach((g) => g.dispose());
    rampGeos.length = 0;
    fixedColliders.length = 0;

    // Style landmarks to match environment
    if (envId === 'night_neon_city') {
      archMat.color.setHex(0x1e293b);
      signMat.color.setHex(0x06b6d4);
      signMat.emissive.setHex(0x06b6d4);
      signMat.emissiveIntensity = 1.6;
      rampStripeMat.color.setHex(0xec4899);
      rampStripeMat.emissive.setHex(0xec4899);
      rampStripeMat.emissiveIntensity = 1.2;
    } else if (envId === 'race_circuit') {
      archMat.color.setHex(0xf8fafc);
      signMat.color.setHex(0xdc2626);
      signMat.emissive.setHex(0x991b1b);
      signMat.emissiveIntensity = 0.5;
      rampStripeMat.color.setHex(0xef4444);
      rampStripeMat.emissive.setHex(0x991b1b);
      rampStripeMat.emissiveIntensity = 0.35;
    } else {
      archMat.color.setHex(0xe2e8f0);
      signMat.color.setHex(0x0f766e);
      signMat.emissive.setHex(0x115e59);
      signMat.emissiveIntensity = 0.35;
      rampStripeMat.color.setHex(0xf97316);
      rampStripeMat.emissive.setHex(0x9a3412);
      rampStripeMat.emissiveIntensity = 0.28;
    }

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
      rampGeos.push(rampGeo);

      const rampMesh = new THREE.Mesh(rampGeo, rampDeckMat);
      rampMesh.position.set(rm.x, baseH - 0.12, rm.z);
      rampMesh.rotation.y = rm.heading;
      rampMesh.castShadow = true;
      rampMesh.receiveShadow = true;
      landmarksGroup.add(rampMesh);

      for (const s of [-1, 1]) {
        const railGeo = new THREE.BoxGeometry(0.28, 0.28, rm.length);
        rampGeos.push(railGeo);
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
      beam.position.y = 8.4;
      archGroup.add(beam);

      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(0, 8.5, 0.42);
      archGroup.add(sign);

      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(pillarGeo, archMat);
        p.position.set(side * 11.2, 4.3, 0);
        p.castShadow = true;
        archGroup.add(p);

        const px = a.x + Math.cos(a.yaw) * (side * 11.2);
        const pz = a.z - Math.sin(a.yaw) * (side * 11.2);
        fixedColliders.push({ x: px, y: gy, z: pz, radius: 0.75, type: 'pillar' });
      }
      landmarksGroup.add(archGroup);
    }
  };

  // Reusable 3x3 Streaming Chunk Pool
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

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, PROPS_PRIMARY_PER_CHUNK);
    const lowerInst = new THREE.InstancedMesh(lowerGeo, foliageMat, PROPS_PRIMARY_PER_CHUNK);
    const upperInst = new THREE.InstancedMesh(upperGeo, foliageMat, PROPS_PRIMARY_PER_CHUNK);
    const capInst = new THREE.InstancedMesh(capGeo, capMat, PROPS_PRIMARY_PER_CHUNK);
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, PROPS_SECONDARY_PER_CHUNK);
    const postInst = new THREE.InstancedMesh(postGeo, postMat, POSTS_PER_CHUNK);
    lowerInst.castShadow = true;
    rockInst.castShadow = true;
    rockInst.receiveShadow = true;
    trunkInst.frustumCulled = false;
    lowerInst.frustumCulled = false;
    upperInst.frustumCulled = false;
    capInst.frustumCulled = false;
    rockInst.frustumCulled = false;
    postInst.frustumCulled = false;
    group.add(trunkInst, lowerInst, upperInst, capInst, rockInst, postInst);

    chunks.push({
      cx: 99999,
      cz: 99999,
      mesh,
      geo,
      trunkInst,
      lowerInst,
      upperInst,
      capInst,
      rockInst,
      postInst,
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
    oceanMesh.visible = envId === 'coastal_highway';

    if (envId === 'race_circuit') {
      terrainMat.roughness = 0.78;
      terrainMat.metalness = 0.06;
      trunkMat.color.setHex(0x64748b); // Grandstand steel columns / tree trunks
      foliageMat.color.setHex(0x1f5c34); // Rich paddock pines
      capMat.color.setHex(0x2d7a45);
      rockMat.color.setHex(0xdc2626); // Red/white tire stack barriers & kerbs
      postMat.color.setHex(0xf8fafc);
      postMat.emissive.setHex(0x991b1b);
      postMat.emissiveIntensity = 0.25;
    } else if (envId === 'coastal_highway') {
      terrainMat.roughness = 0.82;
      terrainMat.metalness = 0.05;
      trunkMat.color.setHex(0x7c5c3e); // Palm tree trunks
      foliageMat.color.setHex(0x2d8a4e); // Tropical palm crowns
      capMat.color.setHex(0x4ade80);
      rockMat.color.setHex(0x9c8b78); // Coastal sandstone rocks
      postMat.color.setHex(0x38bdf8);
      postMat.emissive.setHex(0x0284c7);
      postMat.emissiveIntensity = 0.25;
    } else if (envId === 'desert_dunes') {
      terrainMat.roughness = 0.92;
      terrainMat.metalness = 0.02;
      trunkMat.color.setHex(0x2d6a4f); // Tall desert saguaro cactus stems
      foliageMat.color.setHex(0x40916c);
      capMat.color.setHex(0x52b788);
      rockMat.color.setHex(0xb4623a); // Red-rock desert mesas/boulders
      postMat.color.setHex(0xf59e0b);
      postMat.emissive.setHex(0x92400e);
      postMat.emissiveIntensity = 0.3;
    } else if (envId === 'night_neon_city') {
      terrainMat.roughness = 0.26; // Wet reflective midnight asphalt!
      terrainMat.metalness = 0.35;
      trunkMat.color.setHex(0x0f172a); // Dark glass skyscraper towers
      foliageMat.color.setHex(0x1e293b);
      capMat.color.setHex(0x38bdf8); // Glowing cyan rooftop neon trim
      rockMat.color.setHex(0x1e1b4b); // Urban concrete plazas
      postMat.color.setHex(0xec4899); // Glowing magenta/cyan street bollards
      postMat.emissive.setHex(0xec4899);
      postMat.emissiveIntensity = 1.65;
    } else {
      // alpine_snow
      terrainMat.roughness = 0.86;
      terrainMat.metalness = 0.05;
      trunkMat.color.setHex(0x4a3525);
      foliageMat.color.setHex(0x1b4332);
      capMat.color.setHex(0xf1f5f9);
      rockMat.color.setHex(0x6b7a8a);
      postMat.color.setHex(0xf97316);
      postMat.emissive.setHex(0x7c2d12);
      postMat.emissiveIntensity = 0.28;
    }

    // Swap geometry for primary obstacles in Night Neon City (skyscrapers) vs nature environments
    const useTowers = envId === 'night_neon_city';
    for (const ch of chunks) {
      ch.trunkInst.geometry = useTowers ? towerGeo : trunkGeo;
      ch.lowerInst.visible = !useTowers;
      ch.upperInst.visible = !useTowers && envId !== 'desert_dunes';
      ch.capInst.geometry = useTowers ? towerGeo : capGeo;
      ch.capInst.visible = envId !== 'desert_dunes';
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

      if (currentEnv === 'race_circuit') {
        if (hw.isCenterline) {
          tmpCol.setRGB(0.95, 0.96, 0.98);
        } else if (hw.isCurbZone) {
          // Authentic FIA Red & White alternating apex curbs!
          if (hw.curbAlt) tmpCol.setRGB(0.88, 0.14, 0.14);
          else tmpCol.setRGB(0.96, 0.97, 0.99);
        } else if (hw.onRoad) {
          tmpCol.setRGB(0.17, 0.19, 0.23);
        } else if (hw.distFromCenter < ROAD_HALF_WIDTH + 6.5) {
          tmpCol.setRGB(0.58, 0.56, 0.50); // Gravel runoff trap
        } else {
          const gShade = THREE.MathUtils.clamp((wy + 6) / 24, 0, 1);
          tmpCol.setRGB(0.18 + gShade * 0.08, 0.44 + gShade * 0.14, 0.20 + gShade * 0.06);
        }
      } else if (currentEnv === 'coastal_highway') {
        if (hw.isCenterline) tmpCol.setRGB(0.96, 0.80, 0.22);
        else if (hw.isEdgeLine) tmpCol.setRGB(0.94, 0.96, 0.98);
        else if (hw.onRoad) tmpCol.setRGB(0.22, 0.24, 0.28);
        else if (wy < 1.2) tmpCol.setRGB(0.88, 0.79, 0.58); // Sunlit beach sand
        else {
          const hShade = THREE.MathUtils.clamp(wy / 22, 0, 1);
          tmpCol.setRGB(0.34 + hShade * 0.18, 0.52 + hShade * 0.12, 0.26 + hShade * 0.08);
        }
      } else if (currentEnv === 'desert_dunes') {
        if (hw.isCenterline) tmpCol.setRGB(0.96, 0.78, 0.18);
        else if (hw.isEdgeLine) tmpCol.setRGB(0.92, 0.92, 0.92);
        else if (hw.onRoad) tmpCol.setRGB(0.20, 0.21, 0.24);
        else {
          const dShade = THREE.MathUtils.clamp((wy + 8) / 28, 0, 1);
          tmpCol.setRGB(0.84 + dShade * 0.12, 0.65 + dShade * 0.12, 0.39 + dShade * 0.10);
        }
      } else if (currentEnv === 'night_neon_city') {
        if (hw.isCenterline) tmpCol.setRGB(0.06, 0.85, 0.98); // Glowing cyan lane line
        else if (hw.isEdgeLine) tmpCol.setRGB(0.95, 0.25, 0.65); // Magenta neon shoulder
        else if (hw.onRoad) tmpCol.setRGB(0.08, 0.10, 0.16); // Wet midnight asphalt
        else {
          tmpCol.setRGB(0.06, 0.08, 0.13); // Urban grid deck
        }
      } else {
        // alpine_snow
        if (hw.isCenterline) tmpCol.setRGB(0.95, 0.78, 0.18);
        else if (hw.isEdgeLine) tmpCol.setRGB(0.92, 0.95, 0.98);
        else if (hw.onRoad) tmpCol.setRGB(0.22, 0.25, 0.29);
        else {
          const shade = THREE.MathUtils.clamp((wy + 8) / 36, 0, 1);
          tmpCol.setRGB(0.84 + shade * 0.14, 0.89 + shade * 0.10, 0.96 + shade * 0.04);
        }
      }

      colArr[i * 3] = tmpCol.r;
      colArr[i * 3 + 1] = tmpCol.g;
      colArr[i * 3 + 2] = tmpCol.b;
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    chunk.geo.computeVertexNormals();

    chunk.colliders = [];

    // Primary Obstacles (Pines / Palms / Cacti / Neon Skyscrapers)
    let tCount = 0;
    const isCity = currentEnv === 'night_neon_city';
    const isDesert = currentEnv === 'desert_dunes';
    const isCoast = currentEnv === 'coastal_highway';

    for (let i = 0; i < PROPS_PRIMARY_PER_CHUNK * 3 && tCount < PROPS_PRIMARY_PER_CHUNK; i++) {
      const rx = (hash2D(cx, cz, i * 3 + 1) - 0.5) * (CHUNK_SIZE - 16);
      const rz = (hash2D(cx, cz, i * 3 + 2) - 0.5) * (CHUNK_SIZE - 16);
      const wx = baseX + rx;
      const wz = baseZ + rz;

      if (Math.hypot(wx, wz) < 32) continue;
      if (getHighwayInfo(wx, wz).distFromCenter < (isCity ? 18.5 : 15.5)) continue;
      if (isNearRamp(wx, wz)) continue;

      const wy = getTerrainHeight(wx, wz);
      if (isCoast && wy < 0.2) continue; // Don't place palms underwater in the bay

      const sc = 0.85 + hash2D(cx, cz, i * 3 + 3) * 0.95;

      if (isCity) {
        // Neon Skyscraper + glowing rooftop trim
        const bw = 6.5 + hash2D(cx, cz, i * 5 + 4) * 9.5;
        const bd = 6.5 + hash2D(cx, cz, i * 5 + 5) * 9.5;
        const bh = 16 + hash2D(cx, cz, i * 5 + 6) * 42;
        dummy.position.set(wx, wy - 0.2, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(bw, bh, bd);
        dummy.updateMatrix();
        chunk.trunkInst.setMatrixAt(tCount, dummy.matrix);

        dummy.position.set(wx, wy + bh - 0.1, wz);
        dummy.scale.set(bw + 0.3, 0.55, bd + 0.3);
        dummy.updateMatrix();
        chunk.capInst.setMatrixAt(tCount, dummy.matrix);

        chunk.colliders.push({ x: wx, y: wy, z: wz, radius: Math.max(bw, bd) * 0.54, type: 'pillar' });
      } else if (isDesert) {
        // Tall saguaro cactus columns
        dummy.position.set(wx, wy - 0.1, wz);
        dummy.rotation.set(0, hash2D(cx, cz, i * 7 + 11) * Math.PI * 2, 0);
        dummy.scale.set(sc * 0.95, sc * 2.1, sc * 0.95);
        dummy.updateMatrix();
        chunk.trunkInst.setMatrixAt(tCount, dummy.matrix);
        chunk.lowerInst.setMatrixAt(tCount, dummy.matrix);
        chunk.colliders.push({ x: wx, y: wy, z: wz, radius: 0.55 * sc, type: 'tree' });
      } else {
        // Pines (Alpine / Race Circuit) or Tall Palms (Coastal Highway)
        dummy.position.set(wx, wy - 0.15, wz);
        dummy.rotation.set(0, hash2D(cx, cz, i * 7 + 11) * Math.PI * 2, 0);
        dummy.scale.set(sc, isCoast ? sc * 1.45 : sc, sc);
        dummy.updateMatrix();

        chunk.trunkInst.setMatrixAt(tCount, dummy.matrix);
        chunk.lowerInst.setMatrixAt(tCount, dummy.matrix);
        chunk.upperInst.setMatrixAt(tCount, dummy.matrix);
        chunk.capInst.setMatrixAt(tCount, dummy.matrix);
        chunk.colliders.push({ x: wx, y: wy, z: wz, radius: 0.58 * sc, type: 'tree' });
      }
      tCount++;
    }
    chunk.trunkInst.count = tCount;
    chunk.lowerInst.count = tCount;
    chunk.upperInst.count = tCount;
    chunk.capInst.count = tCount;
    chunk.trunkInst.instanceMatrix.needsUpdate = true;
    chunk.lowerInst.instanceMatrix.needsUpdate = true;
    chunk.upperInst.instanceMatrix.needsUpdate = true;
    chunk.capInst.instanceMatrix.needsUpdate = true;

    // Secondary Obstacles (Boulders / Red-Rock Mesas / Tire Stacks)
    let rCount = 0;
    for (let i = 0; i < PROPS_SECONDARY_PER_CHUNK * 3 && rCount < PROPS_SECONDARY_PER_CHUNK; i++) {
      const rx = (hash2D(cx, cz, 500 + i * 3) - 0.5) * (CHUNK_SIZE - 16);
      const rz = (hash2D(cx, cz, 501 + i * 3) - 0.5) * (CHUNK_SIZE - 16);
      const wx = baseX + rx;
      const wz = baseZ + rz;

      if (Math.hypot(wx, wz) < 32) continue;
      if (getHighwayInfo(wx, wz).distFromCenter < 15.5) continue;
      if (isNearRamp(wx, wz)) continue;

      const wy = getTerrainHeight(wx, wz);
      if (isCoast && wy < -0.5) continue;

      const sx = 0.9 + hash2D(cx, cz, 900 + i) * (isDesert ? 2.4 : 1.6);
      const sy = 0.65 + hash2D(cx, cz, 1000 + i) * (isDesert ? 1.9 : 1.1);
      const sz = 0.9 + hash2D(cx, cz, 1100 + i) * (isDesert ? 2.4 : 1.6);
      dummy.position.set(wx, wy + sy * 0.25, wz);
      dummy.rotation.set(hash2D(cx, cz, 1200 + i) * 2, hash2D(cx, cz, 1300 + i) * 6, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      chunk.rockInst.setMatrixAt(rCount, dummy.matrix);
      chunk.colliders.push({ x: wx, y: wy, z: wz, radius: Math.max(sx, sz) * 1.02, type: 'rock' });
      rCount++;
    }
    chunk.rockInst.count = rCount;
    chunk.rockInst.instanceMatrix.needsUpdate = true;

    // Roadway Edge Posts / Track Bollards / Neon Streetlights
    let pCount = 0;
    const minX = baseX - CHUNK_SIZE * 0.5;
    const maxX = baseX + CHUNK_SIZE * 0.5;
    const minZ = baseZ - CHUNK_SIZE * 0.5;
    const maxZ = baseZ + CHUNK_SIZE * 0.5;
    const postScaleY = isCity ? 3.2 : 1.0;

    for (let k = 0; k < 144 && pCount < POSTS_PER_CHUNK; k++) {
      const th = (k / 144) * Math.PI * 2;
      const rr = getHighwayLoopRadius(th);
      for (const side of [-1, 1]) {
        if (pCount >= POSTS_PER_CHUNK) break;
        const px = Math.cos(th) * (rr + side * (ROAD_HALF_WIDTH + 2.2));
        const pz = Math.sin(th) * (rr + side * (ROAD_HALF_WIDTH + 2.2));
        if (px < minX || px > maxX || pz < minZ || pz > maxZ) continue;
        const py = getTerrainHeight(px, pz);
        dummy.position.set(px, py, pz);
        dummy.rotation.set(0, -th, 0);
        dummy.scale.set(1, postScaleY, 1);
        dummy.updateMatrix();
        chunk.postInst.setMatrixAt(pCount, dummy.matrix);
        chunk.colliders.push({ x: px, y: py, z: pz, radius: 0.44, type: 'guardrail' });
        pCount++;
      }
    }

    if (minX <= 14 && maxX >= -14) {
      for (let pz = 20; pz <= 460 && pCount < POSTS_PER_CHUNK; pz += 32) {
        if (pz < minZ || pz > maxZ) continue;
        for (const side of [-1, 1]) {
          if (pCount >= POSTS_PER_CHUNK) break;
          const px = side * (ROAD_HALF_WIDTH + 2.1);
          const py = getTerrainHeight(px, pz);
          dummy.position.set(px, py, pz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, postScaleY, 1);
          dummy.updateMatrix();
          chunk.postInst.setMatrixAt(pCount, dummy.matrix);
          chunk.colliders.push({ x: px, y: py, z: pz, radius: 0.44, type: 'guardrail' });
          pCount++;
        }
      }
    }

    chunk.postInst.count = pCount;
    chunk.postInst.instanceMatrix.needsUpdate = true;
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

  const updateStreamingWorld = (worldX: number, worldZ: number, timeSec = 0) => {
    if (oceanMesh.visible) {
      oceanMesh.position.y = -1.35 + Math.sin(timeSec * 1.4) * 0.14;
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

  // Tire Smoke / Snow / Sand / Neon Spray Particle System
  const PARTICLE_COUNT = 260;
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
    size: 0.38,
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

    applyEnvMaterialStyles(envId);
    rebuildLandmarks(envId);

    // Force immediate rebuild of all 9 active streaming chunks for the new world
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
    partPos[idx * 3] = x + (Math.random() - 0.5) * 0.22;
    partPos[idx * 3 + 1] = y + 0.08;
    partPos[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.22;
    partVel[idx * 3] = vx + (Math.random() - 0.5) * 1.1;
    partVel[idx * 3 + 1] = vy + Math.random() * 0.9;
    partVel[idx * 3 + 2] = vz + (Math.random() - 0.5) * 1.1;
    partLife[idx] = 0.55 + Math.random() * 0.4;
  };

  const updateParticles = (dt: number) => {
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      if (partLife[i] > 0) {
        partLife[i] -= dt;
        partVel[i * 3 + 1] -= 5.8 * dt;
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
    rampGeos.forEach((g) => g.dispose());
    disposableGeos.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
  };

  const envHandle: DriveWorldEnvironment = {
    group,
    colliders,
    currentEnv,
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

// Keep alias exported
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

  private audioCtx: AudioContext | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private lastThudTime = 0;

  private readonly camGoal = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();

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

  public reset(vehicle: BuiltVehicle | null, camera?: THREE.PerspectiveCamera): void {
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

    if (vehicle) {
      vehicle.root.position.set(0, this.y, 0);
      vehicle.root.rotation.set(0, 0, 0);
      for (const wn of vehicle.wheelNodes) {
        wn.pivot.position.set(wn.localX, wn.baseY, wn.localZ);
        wn.pivot.rotation.y = 0;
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

    worldEnv.updateStreamingWorld(this.x, this.z, opts.timeSec ?? this.elapsedSeconds);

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

    // Coastal ocean safety curb: don't let car drive deep into ocean floor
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

    // Vertical Jump Ramp Launch & Airborne Gravity + 4/2-Corner Wheel Rotation/Steering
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

      wn.spin.rotation.x += (forwardVel / Math.max(0.2, wn.radius)) * dt;
      if (wn.front) {
        wn.pivot.rotation.y = this.steerAngle * 1.15;
      }

      const driven = !wn.front || isAWD;
      const sprayProb =
        isCurrentlyAirborne || onAsphalt
          ? isSliding && !isCurrentlyAirborne
            ? 0.55
            : 0
          : isSliding
            ? 0.88
            : driven && Math.abs(forwardVel) > 2.2
              ? Math.min(0.75, Math.abs(forwardVel) * 0.03)
              : 0;
      if (sprayProb > 0 && Math.random() < sprayProb) {
        worldEnv.emitParticle(
          wx,
          gh,
          wz,
          -this.vx * 0.25,
          0.7 + Math.abs(forwardVel) * 0.04 + (isSliding ? 0.5 : 0),
          -this.vz * 0.25
        );
      }
    }

    avgH = wNodes.length > 0 ? avgH / wNodes.length : getDrivableHeight(this.x, this.z);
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

    const maxTravel = isOffroad ? 0.28 : 0.18;
    for (let i = 0; i < wNodes.length; i++) {
      const wn = wNodes[i];
      const wx = this.x + wn.localX * newCos + wn.localZ * newSin;
      const wz = this.z - wn.localX * newSin + wn.localZ * newCos;
      const localDiff = isAirborne ? -maxTravel * 0.72 : getDrivableHeight(wx, wz) - this.y;
      const targetTravel = THREE.MathUtils.clamp(localDiff * 0.68, -maxTravel, maxTravel);
      const prev = this.wheelTravel[i] ?? 0;
      const next = THREE.MathUtils.damp(prev, targetTravel, 16.0, dt);
      this.wheelTravel[i] = next;
      wn.pivot.position.y = wn.baseY + next;
      suspSum += Math.abs(next);
    }

    vehicle.root.position.set(this.x, this.y, this.z);
    vehicle.root.rotation.order = 'YXZ';
    vehicle.root.rotation.set(this.pitchAngle, this.heading, this.rollAngle);

    keyLight.position.set(this.x + 26, this.y + 42, this.z + 22);
    keyLight.target.position.set(this.x, this.y, this.z);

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
    let targetRpm = 0.12;
    if (forwardVel < -0.35) {
      gear = 'R';
      targetRpm = Math.min(0.85, 0.22 + Math.abs(forwardVel) / 14);
    } else if (forwardVel > 0.4) {
      if (isEV) {
        gear = 'D';
        targetRpm = Math.min(1.0, 0.14 + (speedKmhExact / topSpeedKmh) * 0.86);
      } else {
        const maxGears = isMoto ? 6 : 7;
        const ratio = Math.min(0.999, speedKmhExact / Math.max(90, topSpeedKmh));
        const g = Math.min(maxGears, Math.floor(ratio * maxGears) + 1);
        gear = String(g);
        const frac = ratio * maxGears - (g - 1);
        targetRpm = THREE.MathUtils.clamp(0.24 + frac * 0.72 + (throttle ? 0.08 : -0.05), 0.15, 0.99);
      }
    } else if (throttle) {
      targetRpm = 0.45;
    }

    this.rpmNorm = THREE.MathUtils.damp(this.rpmNorm, targetRpm, 9.0, dt);
    this.updateAudio(opts.audioEnabled, isEV, isMoto);
    worldEnv.updateParticles(dt);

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
