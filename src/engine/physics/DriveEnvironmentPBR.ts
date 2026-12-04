import * as THREE from 'three';
import { Lensflare, LensflareElement } from 'three/examples/jsm/objects/Lensflare.js';
import type { DriveEnvironmentId, DriveWeatherId } from '../../types/vehicle';
import { createRoadAggregateNormalMap, createSunLensflareTextures } from './DriveAAAShaders';

export interface DriveEnvVisualConfig {
  id: DriveEnvironmentId;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  groundBounce: string;
  sunColor: string;
  sunDir: [number, number, number];
  sunSize: number;
  fogHex: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  dirLightColor: number;
  dirLightIntensity: number;
  exposure: number;
  envIntensity: number;
  hasStars: boolean;
  hasNeonHorizon: boolean;
  cloudAlpha: number;
  isDarkHeadlights: boolean;
  isWetRoad: boolean;
}

export const DRIVE_ENV_VISUALS: Record<DriveEnvironmentId, DriveEnvVisualConfig> = {
  race_circuit: {
    id: 'race_circuit',
    skyTop: '#2b6cb0',
    skyMid: '#68a6e2',
    skyHorizon: '#d7e9f7',
    groundBounce: '#334d36',
    sunColor: '#fff7e0',
    sunDir: [0.58, 0.56, 0.59],
    sunSize: 0.055,
    fogHex: 0xcbe0f2,
    fogDensity: 0.00092,
    hemiSky: 0xdbeafe,
    hemiGround: 0x3b593c,
    hemiIntensity: 0.95,
    dirLightColor: 0xfff5e0,
    dirLightIntensity: 2.55,
    exposure: 1.05,
    envIntensity: 1.15,
    hasStars: false,
    hasNeonHorizon: false,
    cloudAlpha: 0.42,
    isDarkHeadlights: false,
    isWetRoad: false,
  },
  coastal_highway: {
    id: 'coastal_highway',
    skyTop: '#1d4f8a',
    skyMid: '#e89c6c',
    skyHorizon: '#ffd9a8',
    groundBounce: '#5b6456',
    sunColor: '#ffcf87',
    sunDir: [0.76, 0.28, 0.58],
    sunSize: 0.075,
    fogHex: 0xf4cfa5,
    fogDensity: 0.00095,
    hemiSky: 0xffe4c4,
    hemiGround: 0x4b5c58,
    hemiIntensity: 1.05,
    dirLightColor: 0xffd29d,
    dirLightIntensity: 2.85,
    exposure: 1.06,
    envIntensity: 1.25,
    hasStars: false,
    hasNeonHorizon: false,
    cloudAlpha: 0.34,
    isDarkHeadlights: false,
    isWetRoad: false,
  },
  alpine_snow: {
    id: 'alpine_snow',
    skyTop: '#6b8eb5',
    skyMid: '#a7c2dc',
    skyHorizon: '#e2edf7',
    groundBounce: '#9db1c7',
    sunColor: '#fffbf0',
    sunDir: [0.46, 0.62, 0.63],
    sunSize: 0.05,
    fogHex: 0xdbe8f4,
    fogDensity: 0.00122,
    hemiSky: 0xedf5ff,
    hemiGround: 0x8ea7c4,
    hemiIntensity: 1.2,
    dirLightColor: 0xfff3de,
    dirLightIntensity: 2.25,
    exposure: 1.02,
    envIntensity: 1.18,
    hasStars: false,
    hasNeonHorizon: false,
    cloudAlpha: 0.58,
    isDarkHeadlights: false,
    isWetRoad: false,
  },
  desert_dunes: {
    id: 'desert_dunes',
    skyTop: '#2c6aa0',
    skyMid: '#d99e6c',
    skyHorizon: '#f5cfa0',
    groundBounce: '#9f6b3e',
    sunColor: '#ffe3ab',
    sunDir: [0.64, 0.46, 0.61],
    sunSize: 0.068,
    fogHex: 0xeec89c,
    fogDensity: 0.00112,
    hemiSky: 0xfef3c7,
    hemiGround: 0xa66e3c,
    hemiIntensity: 1.05,
    dirLightColor: 0xffdca8,
    dirLightIntensity: 2.8,
    exposure: 1.05,
    envIntensity: 1.2,
    hasStars: false,
    hasNeonHorizon: false,
    cloudAlpha: 0.16,
    isDarkHeadlights: false,
    isWetRoad: false,
  },
  night_neon_city: {
    id: 'night_neon_city',
    skyTop: '#030612',
    skyMid: '#0b1430',
    skyHorizon: '#1c1842',
    groundBounce: '#10192e',
    sunColor: '#9ec5fe',
    sunDir: [-0.45, 0.58, 0.68],
    sunSize: 0.04,
    fogHex: 0x0d1229,
    fogDensity: 0.00165,
    hemiSky: 0x38bdf8,
    hemiGround: 0x1e1b4b,
    hemiIntensity: 0.72,
    dirLightColor: 0xa5c4ff,
    dirLightIntensity: 1.25,
    exposure: 1.08,
    envIntensity: 1.35,
    hasStars: true,
    hasNeonHorizon: true,
    cloudAlpha: 0.12,
    isDarkHeadlights: true,
    isWetRoad: true,
  },
};

export function resolveDriveEnvVisualConfig(
  envId: DriveEnvironmentId,
  weather: DriveWeatherId
): DriveEnvVisualConfig {
  const base = DRIVE_ENV_VISUALS[envId];
  const isCity = envId === 'night_neon_city';

  if (weather === 'clear_noon') {
    if (isCity) {
      return {
        ...base,
        skyTop: '#163560',
        skyMid: '#3b73a8',
        skyHorizon: '#94b8db',
        fogHex: 0x8fb0d0,
        fogDensity: 0.00088,
        hemiSky: 0xdbeafe,
        hemiGround: 0x334155,
        hemiIntensity: 1.05,
        dirLightColor: 0xfff8eb,
        dirLightIntensity: 2.4,
        sunDir: [0.42, 0.78, 0.45],
        hasStars: false,
        hasNeonHorizon: false,
        isDarkHeadlights: false,
        isWetRoad: false,
      };
    }
    return {
      ...base,
      sunDir: [0.44, 0.78, 0.44],
      dirLightIntensity: Math.max(base.dirLightIntensity, 2.7),
      fogDensity: base.fogDensity * 0.88,
      isDarkHeadlights: false,
      isWetRoad: false,
    };
  }

  if (weather === 'golden_sunset') {
    return {
      ...base,
      skyTop: '#1a2752',
      skyMid: '#c45b4e',
      skyHorizon: '#ffb870',
      groundBounce: '#45352d',
      sunColor: '#ffaa55',
      sunDir: [0.82, 0.18, 0.54],
      sunSize: 0.082,
      fogHex: 0xe69f6e,
      fogDensity: 0.00118,
      hemiSky: 0xffc899,
      hemiGround: 0x3d2e28,
      hemiIntensity: 0.96,
      dirLightColor: 0xffa85c,
      dirLightIntensity: 2.55,
      exposure: 1.06,
      envIntensity: 1.28,
      hasStars: false,
      hasNeonHorizon: isCity,
      cloudAlpha: 0.36,
      isDarkHeadlights: true,
      isWetRoad: isCity,
    };
  }

  if (weather === 'midnight') {
    return {
      ...base,
      skyTop: '#02040d',
      skyMid: '#070e24',
      skyHorizon: isCity ? '#1d1646' : '#121c38',
      groundBounce: '#090e1c',
      sunColor: '#b7d4ff',
      sunDir: [-0.46, 0.56, 0.68],
      sunSize: 0.042,
      fogHex: isCity ? 0x0b1028 : 0x091124,
      fogDensity: 0.00155,
      hemiSky: isCity ? 0x38bdf8 : 0x4768a3,
      hemiGround: 0x111827,
      hemiIntensity: 0.62,
      dirLightColor: 0x99bfff,
      dirLightIntensity: 1.05,
      exposure: 1.06,
      envIntensity: 1.28,
      hasStars: true,
      hasNeonHorizon: isCity,
      cloudAlpha: 0.1,
      isDarkHeadlights: true,
      isWetRoad: isCity,
    };
  }

  if (weather === 'rainstorm') {
    return {
      ...base,
      skyTop: '#18212e',
      skyMid: '#2d3a4b',
      skyHorizon: '#4b5b6e',
      groundBounce: '#182028',
      sunColor: '#b8cbe0',
      sunDir: [0.35, 0.65, 0.66],
      sunSize: 0.035,
      fogHex: 0x3d4b5c,
      fogDensity: 0.00215,
      hemiSky: 0x93a8bf,
      hemiGround: 0x1f2937,
      hemiIntensity: 0.85,
      dirLightColor: 0xcbd8e6,
      dirLightIntensity: 1.38,
      exposure: 1.02,
      envIntensity: 1.18,
      hasStars: false,
      hasNeonHorizon: isCity,
      cloudAlpha: 0.72,
      isDarkHeadlights: true,
      isWetRoad: true,
    };
  }

  // dense_fog
  return {
    ...base,
    skyTop: '#7f8ea0',
    skyMid: '#a7b6c6',
    skyHorizon: '#cbd5e1',
    groundBounce: '#64748b',
    sunColor: '#eef2f6',
    sunDir: [0.4, 0.55, 0.72],
    sunSize: 0.04,
    fogHex: 0xbac7d4,
    fogDensity: 0.0048,
    hemiSky: 0xe2e8f0,
    hemiGround: 0x64748b,
    hemiIntensity: 1.02,
    dirLightColor: 0xe2e8f0,
    dirLightIntensity: 1.35,
    exposure: 1.0,
    envIntensity: 0.98,
    hasStars: false,
    hasNeonHorizon: false,
    cloudAlpha: 0.82,
    isDarkHeadlights: true,
    isWetRoad: false,
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  opts: { repeatX?: number; repeatY?: number; srgb?: boolean; anisotropy?: number } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (opts.repeatX !== undefined || opts.repeatY !== undefined) {
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates an equirectangular sky-and-horizon canvas for both the visible sky dome
 * and PMREMGenerator environment cubemap reflections.
 */
function buildSkyCanvas(cfg: DriveEnvVisualConfig): HTMLCanvasElement {
  const W = 1024;
  const H = 512;
  const [c, ctx] = makeCanvas(W, H);

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, cfg.skyTop);
  grad.addColorStop(0.32, cfg.skyMid);
  grad.addColorStop(0.495, cfg.skyHorizon);
  grad.addColorStop(0.52, cfg.groundBounce);
  grad.addColorStop(1.0, cfg.groundBounce);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const rand = seededRand(cfg.id.length * 9187 + (cfg.hasStars ? 19 : 42));

  if (cfg.hasStars) {
    for (let i = 0; i < 420; i++) {
      const sx = rand() * W;
      const sy = rand() * H * 0.44;
      const r = 0.5 + rand() * 1.4;
      const a = 0.25 + rand() * 0.75;
      ctx.fillStyle = `rgba(226, 240, 255, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (cfg.cloudAlpha > 0.05) {
    for (let i = 0; i < 48; i++) {
      const cx = rand() * W;
      const cy = H * (0.14 + rand() * 0.30);
      const rx = 50 + rand() * 145;
      const ry = 8 + rand() * 24;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
      const alpha = cfg.cloudAlpha * (0.35 + rand() * 0.65);
      cg.addColorStop(0, `rgba(255, 252, 246, ${alpha.toFixed(2)})`);
      cg.addColorStop(1, 'rgba(255, 252, 246, 0)');
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  if (cfg.hasNeonHorizon) {
    const horizonY = H * 0.5;
    const neonColors = [
      'rgba(6, 182, 212, 0.55)',
      'rgba(236, 72, 153, 0.52)',
      'rgba(139, 92, 246, 0.48)',
      'rgba(56, 189, 248, 0.50)',
    ];
    for (let i = 0; i < 40; i++) {
      const x = rand() * W;
      const bw = 18 + rand() * 55;
      const bh = 16 + rand() * 68;
      const ng = ctx.createLinearGradient(x, horizonY - bh, x, horizonY + 12);
      ng.addColorStop(0, 'rgba(0,0,0,0)');
      ng.addColorStop(0.65, neonColors[i % neonColors.length]);
      ng.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ng;
      ctx.fillRect(x, horizonY - bh, bw, bh + 12);
    }
    for (let i = 0; i < 65; i++) {
      const x = rand() * W;
      const y = horizonY + 4 + rand() * 48;
      const w = 10 + rand() * 42;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.34)' : 'rgba(244, 114, 182, 0.32)';
      ctx.fillRect(x, y, w, 2.2);
    }
  }

  const dir = new THREE.Vector3(...cfg.sunDir).normalize();
  const phi = Math.atan2(dir.z, dir.x);
  const theta = Math.acos(THREE.MathUtils.clamp(dir.y, -1, 1));
  const sunU = (phi / (Math.PI * 2) + 0.5) % 1;
  const sunV = theta / Math.PI;
  const sunX = sunU * W;
  const sunY = sunV * H;

  const haloR = W * cfg.sunSize * 3.8;
  const halo = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, haloR);
  halo.addColorStop(0.0, '#ffffff');
  halo.addColorStop(0.14, cfg.sunColor);
  halo.addColorStop(0.45, cfg.hasStars ? 'rgba(130, 175, 255, 0.18)' : 'rgba(255, 232, 185, 0.32)');
  halo.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, haloR, 0, Math.PI * 2);
  ctx.fill();

  return c;
}

export interface DriveEnvCubeCacheEntry {
  envRT: THREE.WebGLRenderTarget;
  skyTexture: THREE.CanvasTexture;
}

export class DriveEnvironmentPMREMManager {
  private pmrem: THREE.PMREMGenerator;
  private cache = new Map<string, DriveEnvCubeCacheEntry>();

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
  }

  public getEnvEntry(
    envId: DriveEnvironmentId,
    weather: DriveWeatherId = 'clear_noon'
  ): DriveEnvCubeCacheEntry {
    const key = `${envId}::${weather}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const cfg = resolveDriveEnvVisualConfig(envId, weather);
    const skyCanvas = buildSkyCanvas(cfg);
    const skyTexture = new THREE.CanvasTexture(skyCanvas);
    skyTexture.mapping = THREE.EquirectangularReflectionMapping;
    skyTexture.colorSpace = THREE.SRGBColorSpace;
    skyTexture.needsUpdate = true;

    const envRT = this.pmrem.fromEquirectangular(skyTexture);
    const entry: DriveEnvCubeCacheEntry = { envRT, skyTexture };
    this.cache.set(key, entry);
    return entry;
  }

  public dispose(): void {
    for (const entry of this.cache.values()) {
      entry.envRT.dispose();
      entry.skyTexture.dispose();
    }
    this.cache.clear();
    this.pmrem.dispose();
  }
}

export interface RoadPbrSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface TerrainPbrSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface DrivePbrTextureBundle {
  roads: Record<DriveEnvironmentId, RoadPbrSet>;
  terrains: Record<DriveEnvironmentId, TerrainPbrSet>;
  roadNormalMap: THREE.CanvasTexture;
  skyscraperMap: THREE.CanvasTexture;
  skyscraperEmissive: THREE.CanvasTexture;
  neonBillboardMap: THREE.CanvasTexture;
  lampPoolMap: THREE.CanvasTexture;
  spectatorStandMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  cliffMap: THREE.CanvasTexture;
  cliffBump: THREE.CanvasTexture;
  gantryRaceBanner: THREE.CanvasTexture;
  gantryNeonBanner: THREE.CanvasTexture;
  gantryHighwayBanner: THREE.CanvasTexture;
  brakeBoard300: THREE.CanvasTexture;
  brakeBoard200: THREE.CanvasTexture;
  brakeBoard100: THREE.CanvasTexture;
  dispose: () => void;
}

function createRoadPbrSet(envId: DriveEnvironmentId): RoadPbrSet {
  const W = 1024;
  const H = 1024;
  const [cDiff, ctxD] = makeCanvas(W, H);
  const [cRough, ctxR] = makeCanvas(W, H);
  const [cBump, ctxB] = makeCanvas(W, H);

  const isRace = envId === 'race_circuit';
  const isNight = envId === 'night_neon_city';
  const isSnow = envId === 'alpine_snow';
  const isDesert = envId === 'desert_dunes';

  // Base tarmac diffuse
  ctxD.fillStyle = isNight ? '#121622' : isRace ? '#1f232b' : isDesert ? '#2c2f35' : '#262a31';
  ctxD.fillRect(0, 0, W, H);

  // Base roughness (lower = shinier; Night Neon City has glossy wet mirror finish!)
  ctxR.fillStyle = isNight ? '#242424' : isSnow ? '#969696' : '#b4b4b4';
  ctxR.fillRect(0, 0, W, H);

  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, W, H);

  const rand = seededRand(envId.charCodeAt(0) * 997 + 131);

  // Multi-scale mineral aggregate asphalt stone grain (1024x1024 crisp micro-detail)
  for (let i = 0; i < 36000; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const sz = 1 + rand() * 2.6;
    const v = Math.floor((isNight ? 18 : 24) + rand() * 46);
    const rv = isNight ? Math.floor(18 + rand() * 48) : Math.floor(138 + rand() * 92);
    const bv = Math.floor(78 + rand() * 102);
    ctxD.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctxD.fillRect(x, y, sz, sz);
    ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
    ctxR.fillRect(x, y, sz, sz);
    ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
    ctxB.fillRect(x, y, sz, sz);
  }

  // Subtle asphalt patching, weathered dark oil stains & bitumen crack repairs
  const stainCount = isRace ? 22 : 12;
  for (let i = 0; i < stainCount; i++) {
    const sx = W * (0.14 + rand() * 0.72);
    const sy = rand() * H;
    const rx = 18 + rand() * 48;
    const ry = 36 + rand() * 110;
    const sg = ctxD.createRadialGradient(sx, sy, 2, sx, sy, rx);
    sg.addColorStop(0, isRace ? 'rgba(8, 10, 14, 0.42)' : 'rgba(12, 14, 18, 0.28)');
    sg.addColorStop(1, 'rgba(8, 10, 14, 0)');
    ctxD.save();
    ctxD.translate(sx, sy);
    ctxD.scale(1, ry / rx);
    ctxD.fillStyle = sg;
    ctxD.beginPath();
    ctxD.arc(0, 0, rx, 0, Math.PI * 2);
    ctxD.fill();
    ctxD.restore();

    // Oil stains have slightly lower roughness (subtly glossy sheen)
    const rg = ctxR.createRadialGradient(sx, sy, 2, sx, sy, rx);
    rg.addColorStop(0, 'rgba(55, 55, 55, 0.45)');
    rg.addColorStop(1, 'rgba(55, 55, 55, 0)');
    ctxR.save();
    ctxR.translate(sx, sy);
    ctxR.scale(1, ry / rx);
    ctxR.fillStyle = rg;
    ctxR.beginPath();
    ctxR.arc(0, 0, rx, 0, Math.PI * 2);
    ctxR.fill();
    ctxR.restore();
  }

  // Meandering tar-sealed asphalt cracks
  ctxD.strokeStyle = 'rgba(10, 12, 16, 0.55)';
  ctxD.lineWidth = 2.2;
  ctxB.strokeStyle = '#3a3a3a';
  ctxB.lineWidth = 2.2;
  for (let c = 0; c < 9; c++) {
    let cx = W * (0.15 + rand() * 0.7);
    let cy = rand() * H;
    ctxD.beginPath();
    ctxB.beginPath();
    ctxD.moveTo(cx, cy);
    ctxB.moveTo(cx, cy);
    for (let s = 0; s < 10; s++) {
      cx += (rand() - 0.5) * 34;
      cy += 18 + rand() * 32;
      ctxD.lineTo(cx, cy);
      ctxB.lineTo(cx, cy);
    }
    ctxD.stroke();
    ctxB.stroke();
  }

  // Dual subtle tire rubber wear tracks along both lanes (left lane ~0.30, right lane ~0.70)
  for (const laneCenter of [W * 0.30, W * 0.70]) {
    for (const trackOff of [-W * 0.055, W * 0.055]) {
      const tx = laneCenter + trackOff;
      const gD = ctxD.createLinearGradient(tx - 48, 0, tx + 48, 0);
      gD.addColorStop(0, 'rgba(10,12,16,0)');
      gD.addColorStop(0.5, isRace ? 'rgba(6,8,11,0.48)' : 'rgba(10,12,16,0.28)');
      gD.addColorStop(1, 'rgba(10,12,16,0)');
      ctxD.fillStyle = gD;
      ctxD.fillRect(tx - 48, 0, 96, H);

      // Polished rubber sheen in roughness map
      const gR = ctxR.createLinearGradient(tx - 40, 0, tx + 40, 0);
      gR.addColorStop(0, 'rgba(0,0,0,0)');
      gR.addColorStop(0.5, isNight ? 'rgba(14,14,14,0.62)' : 'rgba(84,84,84,0.38)');
      gR.addColorStop(1, 'rgba(0,0,0,0)');
      ctxR.fillStyle = gR;
      ctxR.fillRect(tx - 40, 0, 80, H);
    }
  }

  // Environment-specific surface weathering on the asphalt
  if (isNight) {
    // Glossy rain puddles on wet mirror-finish asphalt
    for (let i = 0; i < 28; i++) {
      const px = W * (0.12 + rand() * 0.76);
      const py = rand() * H;
      const rx = 44 + rand() * 110;
      const ry = 70 + rand() * 175;
      const pg = ctxR.createRadialGradient(px, py, 6, px, py, rx);
      pg.addColorStop(0, 'rgba(6,6,6,0.95)');
      pg.addColorStop(1, 'rgba(6,6,6,0)');
      ctxR.save();
      ctxR.translate(px, py);
      ctxR.scale(1, ry / rx);
      ctxR.fillStyle = pg;
      ctxR.beginPath();
      ctxR.arc(0, 0, rx, 0, Math.PI * 2);
      ctxR.fill();
      ctxR.restore();
    }
  } else if (isSnow) {
    // Icy specular patches & frost edges along Alpine road shoulders
    for (const edge of [0, W]) {
      const sg = ctxD.createLinearGradient(edge === 0 ? 0 : W - 164, 0, edge === 0 ? 164 : W, 0);
      sg.addColorStop(edge === 0 ? 0 : 1, 'rgba(226, 238, 248, 0.84)');
      sg.addColorStop(edge === 0 ? 1 : 0, 'rgba(226, 238, 248, 0)');
      ctxD.fillStyle = sg;
      ctxD.fillRect(edge === 0 ? 0 : W - 164, 0, 164, H);
    }
    for (let i = 0; i < 22; i++) {
      const ix = W * (0.16 + rand() * 0.68);
      const iy = rand() * H;
      const ir = 36 + rand() * 82;
      const igD = ctxD.createRadialGradient(ix, iy, 4, ix, iy, ir);
      igD.addColorStop(0, 'rgba(186, 214, 238, 0.36)');
      igD.addColorStop(1, 'rgba(186, 214, 238, 0)');
      ctxD.fillStyle = igD;
      ctxD.beginPath();
      ctxD.arc(ix, iy, ir, 0, Math.PI * 2);
      ctxD.fill();

      const igR = ctxR.createRadialGradient(ix, iy, 4, ix, iy, ir);
      igR.addColorStop(0, 'rgba(22,22,22,0.9)');
      igR.addColorStop(1, 'rgba(22,22,22,0)');
      ctxR.fillStyle = igR;
      ctxR.beginPath();
      ctxR.arc(ix, iy, ir, 0, Math.PI * 2);
      ctxR.fill();
    }
  } else if (isDesert) {
    // Wind-blown golden sand drifts encroaching across desert highway shoulders
    for (const edge of [0, W]) {
      const sg = ctxD.createLinearGradient(edge === 0 ? 0 : W - 188, 0, edge === 0 ? 188 : W, 0);
      sg.addColorStop(edge === 0 ? 0 : 1, 'rgba(218, 173, 112, 0.88)');
      sg.addColorStop(edge === 0 ? 1 : 0, 'rgba(218, 173, 112, 0)');
      ctxD.fillStyle = sg;
      ctxD.fillRect(edge === 0 ? 0 : W - 188, 0, 188, H);
    }
    for (let i = 0; i < 18; i++) {
      const dx = W * (0.08 + rand() * 0.84);
      const dy = rand() * H;
      const dg = ctxD.createRadialGradient(dx, dy, 8, dx, dy, 128);
      dg.addColorStop(0, 'rgba(214, 169, 108, 0.32)');
      dg.addColorStop(1, 'rgba(214, 169, 108, 0)');
      ctxD.fillStyle = dg;
      ctxD.fillRect(dx - 128, dy - 48, 256, 96);
    }
  }

  // Road shoulders, rumble strips & FIA red/white weathered apex curbs (scaled cleanly to 1024px)
  if (isRace) {
    const curbW = 80;
    const stripeH = H / 4;
    for (let k = 0; k < 4; k++) {
      const isRed = k % 2 === 0;
      ctxD.fillStyle = isRed ? '#c82323' : '#e8ecf2';
      ctxD.fillRect(0, k * stripeH, curbW, stripeH);
      ctxD.fillRect(W - curbW, k * stripeH, curbW, stripeH);

      // Subtle tire scuff weathering & groove bevels across apex curbs
      ctxD.fillStyle = 'rgba(20, 22, 26, 0.2)';
      ctxD.fillRect(curbW - 22, k * stripeH + 16, 22, stripeH - 32);
      ctxD.fillRect(W - curbW, k * stripeH + 16, 22, stripeH - 32);

      // Raised curb ribbing in bump map
      ctxB.fillStyle = isRed ? '#dedede' : '#aeaeae';
      ctxB.fillRect(0, k * stripeH + 8, curbW - 4, stripeH - 16);
      ctxB.fillRect(W - curbW + 4, k * stripeH + 8, curbW - 4, stripeH - 16);
    }
    // Crisp white track edge lines inside curbs
    ctxD.fillStyle = '#edf2f7';
    ctxD.fillRect(curbW + 12, 0, 16, H);
    ctxD.fillRect(W - curbW - 28, 0, 16, H);

    // Subtle white racing centerline dashes
    ctxD.fillStyle = 'rgba(235, 240, 248, 0.45)';
    ctxD.fillRect(W * 0.5 - 6, 48, 12, 320);
    ctxD.fillRect(W * 0.5 - 6, 560, 12, 320);
  } else {
    // Crisp highway shoulder lines + rumble strips
    const edgeColor = isNight ? '#e84393' : '#e2e8f0';
    ctxD.fillStyle = edgeColor;
    ctxD.fillRect(72, 0, 18, H);
    ctxD.fillRect(W - 90, 0, 18, H);

    // Rumble strip grooves in bump map outside edge line
    for (let y = 0; y < H; y += 44) {
      ctxB.fillStyle = '#383838';
      ctxB.fillRect(30, y, 32, 18);
      ctxB.fillRect(W - 62, y, 32, 18);
    }

    // Center dashed lane markings (cyan neon in Night City, highway gold elsewhere)
    ctxD.fillStyle = isNight ? '#22d3ee' : '#eab308';
    ctxD.fillRect(W * 0.5 - 10, 40, 20, 350);
    ctxD.fillRect(W * 0.5 - 10, 552, 20, 350);
  }

  return {
    map: finalizeTexture(cDiff, { srgb: true, anisotropy: 16 }),
    roughnessMap: finalizeTexture(cRough, { srgb: false, anisotropy: 16 }),
    bumpMap: finalizeTexture(cBump, { srgb: false, anisotropy: 16 }),
  };
}

function createTerrainPbrSet(envId: DriveEnvironmentId): TerrainPbrSet {
  const S = 1024;
  const [cDiff, ctxD] = makeCanvas(S, S);
  const [cRough, ctxR] = makeCanvas(S, S);
  const [cBump, ctxB] = makeCanvas(S, S);
  const rand = seededRand(envId.length * 4099 + envId.charCodeAt(2) * 31);

  if (envId === 'race_circuit') {
    // Multi-octave mowed paddock grass + subtle soil/turf patches
    ctxD.fillStyle = '#3b6c39';
    ctxD.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 128) {
      ctxD.fillStyle = y % 256 === 0 ? 'rgba(96, 152, 74, 0.22)' : 'rgba(26, 60, 32, 0.16)';
      ctxD.fillRect(0, y, S, 128);
    }
    ctxR.fillStyle = '#d6d6d6';
    ctxR.fillRect(0, 0, S, S);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, S, S);
    // Broad organic dirt & clover mottling
    for (let i = 0; i < 60; i++) {
      const px = rand() * S;
      const py = rand() * S;
      const pr = 28 + rand() * 75;
      const pg = ctxD.createRadialGradient(px, py, 4, px, py, pr);
      pg.addColorStop(0, rand() > 0.4 ? 'rgba(84, 118, 56, 0.24)' : 'rgba(98, 84, 58, 0.22)');
      pg.addColorStop(1, 'rgba(0,0,0,0)');
      ctxD.fillStyle = pg;
      ctxD.beginPath();
      ctxD.arc(px, py, pr, 0, Math.PI * 2);
      ctxD.fill();
    }
    for (let i = 0; i < 26000; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const g = Math.floor(74 + rand() * 64);
      const r = Math.floor(40 + rand() * 38);
      const b = Math.floor(32 + rand() * 28);
      ctxD.fillStyle = `rgb(${r},${g},${b})`;
      ctxD.fillRect(x, y, 2.5, 4);
      const bv = Math.floor(88 + rand() * 92);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(x, y, 2.5, 2.5);
    }
  } else if (envId === 'coastal_highway') {
    // Sunlit Mediterranean scrub grass, limestone gravel & warm coastal soil
    ctxD.fillStyle = '#9c8c66';
    ctxD.fillRect(0, 0, S, S);
    ctxR.fillStyle = '#d4d4d4';
    ctxR.fillRect(0, 0, S, S);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, S, S);
    for (let i = 0; i < 80; i++) {
      const px = rand() * S;
      const py = rand() * S;
      const pr = 30 + rand() * 88;
      const pg = ctxD.createRadialGradient(px, py, 6, px, py, pr);
      pg.addColorStop(0, rand() > 0.5 ? 'rgba(92, 124, 68, 0.34)' : 'rgba(182, 162, 122, 0.32)');
      pg.addColorStop(1, 'rgba(0,0,0,0)');
      ctxD.fillStyle = pg;
      ctxD.beginPath();
      ctxD.arc(px, py, pr, 0, Math.PI * 2);
      ctxD.fill();
    }
    for (let i = 0; i < 24000; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const patch = rand();
      ctxD.fillStyle =
        patch < 0.36
          ? 'rgba(88, 124, 68, 0.48)'
          : patch < 0.72
            ? 'rgba(190, 172, 132, 0.5)'
            : 'rgba(128, 118, 98, 0.44)';
      ctxD.fillRect(x, y, 3 + rand() * 5, 3 + rand() * 5);
      const bv = Math.floor(74 + rand() * 108);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(x, y, 3.5, 3.5);
    }
  } else if (envId === 'alpine_snow') {
    // Wind-drifted packed alpine snow with subtle granite dust & crystalline specular sparkles
    ctxD.fillStyle = '#e5eef7';
    ctxD.fillRect(0, 0, S, S);
    ctxR.fillStyle = '#bdbdbd';
    ctxR.fillRect(0, 0, S, S);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, S, S);

    for (let y = 0; y < S; y += 8) {
      const wave = Math.sin((y / S) * Math.PI * 14) * 16;
      ctxB.fillStyle = wave > 0 ? 'rgba(222,222,222,0.24)' : 'rgba(66,66,66,0.2)';
      ctxB.fillRect(0, y, S, 7);
      ctxD.fillStyle = wave > 0 ? 'rgba(255,255,255,0.24)' : 'rgba(182,204,226,0.26)';
      ctxD.fillRect(0, y, S, 7);
    }
    for (let i = 0; i < 18000; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const sparkle = rand() > 0.91;
      ctxD.fillStyle = sparkle ? '#ffffff' : 'rgba(198, 218, 238, 0.38)';
      ctxD.fillRect(x, y, sparkle ? 2.5 : 4, sparkle ? 2.5 : 4);
      if (sparkle) {
        ctxR.fillStyle = '#202020';
        ctxR.fillRect(x, y, 3, 3);
      }
    }
  } else if (envId === 'desert_dunes') {
    // Wind-rippled golden-ochre Saharan sand dunes + cracked desert earth mud-fissure detail
    ctxD.fillStyle = '#d4a367';
    ctxD.fillRect(0, 0, S, S);
    ctxR.fillStyle = '#dcdcdc';
    ctxR.fillRect(0, 0, S, S);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, S, S);

    for (let y = 0; y < S; y += 3) {
      for (let x = 0; x < S; x += 12) {
        const rip = Math.sin((y / S) * Math.PI * 36 + Math.sin((x / S) * Math.PI * 6) * 1.6);
        const shade = Math.floor(128 + rip * 58);
        ctxB.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctxB.fillRect(x, y, 12, 3);
        ctxD.fillStyle =
          rip > 0
            ? `rgba(248, 214, 156, ${(rip * 0.24).toFixed(2)})`
            : `rgba(146, 90, 44, ${(-rip * 0.22).toFixed(2)})`;
        ctxD.fillRect(x, y, 12, 3);
      }
    }
    // Cracked desert earth dry patches
    ctxD.strokeStyle = 'rgba(116, 68, 32, 0.34)';
    ctxD.lineWidth = 2;
    ctxB.strokeStyle = '#383838';
    ctxB.lineWidth = 2;
    for (let i = 0; i < 42; i++) {
      let cx = rand() * S;
      let cy = rand() * S;
      ctxD.beginPath();
      ctxB.beginPath();
      ctxD.moveTo(cx, cy);
      ctxB.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (rand() - 0.5) * 44;
        cy += (rand() - 0.5) * 44;
        ctxD.lineTo(cx, cy);
        ctxB.lineTo(cx, cy);
      }
      ctxD.stroke();
      ctxB.stroke();
    }
    for (let i = 0; i < 16000; i++) {
      const x = rand() * S;
      const y = rand() * S;
      ctxD.fillStyle = rand() > 0.5 ? 'rgba(255,232,190,0.24)' : 'rgba(135,84,38,0.2)';
      ctxD.fillRect(x, y, 2.5, 2.5);
    }
  } else {
    // night_neon_city: dark wet urban metro plaza paving with expansion joints & puddle specular variation
    ctxD.fillStyle = '#141926';
    ctxD.fillRect(0, 0, S, S);
    ctxR.fillStyle = '#323232';
    ctxR.fillRect(0, 0, S, S);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, S, S);

    ctxD.strokeStyle = 'rgba(42, 58, 88, 0.58)';
    ctxD.lineWidth = 3;
    ctxB.strokeStyle = '#343434';
    ctxB.lineWidth = 3;
    for (let g = 0; g < S; g += 128) {
      ctxD.beginPath();
      ctxD.moveTo(g, 0);
      ctxD.lineTo(g, S);
      ctxD.moveTo(0, g);
      ctxD.lineTo(S, g);
      ctxD.stroke();

      ctxB.beginPath();
      ctxB.moveTo(g, 0);
      ctxB.lineTo(g, S);
      ctxB.moveTo(0, g);
      ctxB.lineTo(S, g);
      ctxB.stroke();
    }
    for (let i = 0; i < 9000; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const rv = Math.floor(16 + rand() * 82);
      ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
      ctxR.fillRect(x, y, 5, 5);
    }
  }

  return {
    map: finalizeTexture(cDiff, { repeatX: 28, repeatY: 28, srgb: true, anisotropy: 16 }),
    roughnessMap: finalizeTexture(cRough, { repeatX: 28, repeatY: 28, srgb: false, anisotropy: 16 }),
    bumpMap: finalizeTexture(cBump, { repeatX: 28, repeatY: 28, srgb: false, anisotropy: 16 }),
  };
}

function createSkyscraperTextures(): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const W = 256;
  const H = 512;
  const [cD, ctxD] = makeCanvas(W, H);
  const [cE, ctxE] = makeCanvas(W, H);
  const rand = seededRand(88123);

  ctxD.fillStyle = '#0c1222';
  ctxD.fillRect(0, 0, W, H);
  ctxE.fillStyle = '#000000';
  ctxE.fillRect(0, 0, W, H);

  const cols = 8;
  const rows = 24;
  const cw = W / cols;
  const rh = H / rows;

  for (let r = 0; r < rows; r++) {
    const floorLitProb = 0.25 + rand() * 0.55;
    for (let c = 0; c < cols; c++) {
      const x = c * cw + 4;
      const y = r * rh + 4;
      const ww = cw - 8;
      const wh = rh - 8;

      // Dark tinted architectural glass mullion
      ctxD.fillStyle = '#18243d';
      ctxD.fillRect(x, y, ww, wh);

      if (rand() < floorLitProb) {
        const tonePick = rand();
        const litColor =
          tonePick < 0.55
            ? '#fef0c7' // Warm office light
            : tonePick < 0.80
              ? '#bae6fd' // Cool modern LED office
              : tonePick < 0.91
                ? '#22d3ee' // Cyan neon studio
                : '#f472b6'; // Magenta neon accent
        ctxD.fillStyle = litColor;
        ctxD.fillRect(x + 1, y + 1, ww - 2, wh - 2);
        ctxE.fillStyle = litColor;
        ctxE.fillRect(x + 1, y + 1, ww - 2, wh - 2);
      }
    }
    // Horizontal neon accent band every 8 floors
    if (r === 1 || r === 11) {
      const stripCol = r === 1 ? '#38bdf8' : '#ec4899';
      ctxE.fillStyle = stripCol;
      ctxE.fillRect(0, r * rh, W, 3);
      ctxD.fillStyle = stripCol;
      ctxD.fillRect(0, r * rh, W, 3);
    }
  }

  return {
    map: finalizeTexture(cD, { repeatX: 1, repeatY: 1, srgb: true }),
    emissive: finalizeTexture(cE, { repeatX: 1, repeatY: 1, srgb: true }),
  };
}

function createBarkTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const [cD, ctxD] = makeCanvas(256, 256);
  const [cB, ctxB] = makeCanvas(256, 256);
  const rand = seededRand(4191);
  ctxD.fillStyle = '#4c3828';
  ctxD.fillRect(0, 0, 256, 256);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 2 + rand() * 5;
    const h = 16 + rand() * 44;
    const dark = rand() > 0.45;
    ctxD.fillStyle = dark ? 'rgba(38, 26, 17, 0.55)' : 'rgba(104, 78, 56, 0.42)';
    ctxD.fillRect(x, y, w, h);
    ctxB.fillStyle = dark ? 'rgba(40,40,40,0.65)' : 'rgba(210,210,210,0.55)';
    ctxB.fillRect(x, y, w, h);
  }
  return {
    map: finalizeTexture(cD, { repeatX: 2, repeatY: 3, srgb: true }),
    bump: finalizeTexture(cB, { repeatX: 2, repeatY: 3, srgb: false }),
  };
}

function createCliffTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const [cD, ctxD] = makeCanvas(256, 256);
  const [cB, ctxB] = makeCanvas(256, 256);
  const rand = seededRand(7721);
  ctxD.fillStyle = '#9a846b';
  ctxD.fillRect(0, 0, 256, 256);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, 256, 256);
  // Stratified geological rock layers
  for (let y = 0; y < 256; y += 6) {
    const tone = Math.floor(110 + Math.sin(y * 0.14) * 34 + (rand() - 0.5) * 24);
    ctxD.fillStyle = `rgb(${tone + 18}, ${tone + 4}, ${tone - 12})`;
    ctxD.fillRect(0, y, 256, 6);
    const bv = Math.floor(75 + Math.cos(y * 0.18) * 50 + rand() * 35);
    ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
    ctxB.fillRect(0, y, 256, 6);
  }
  return {
    map: finalizeTexture(cD, { repeatX: 2, repeatY: 2, srgb: true }),
    bump: finalizeTexture(cB, { repeatX: 2, repeatY: 2, srgb: false }),
  };
}

function createBannerTexture(
  bg: string,
  accent: string,
  text: string,
  subText: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 512, 12);
  ctx.fillRect(0, 116, 512, 12);

  // Checkered racing flags on edges
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 3; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#ffffff' : '#111827';
      ctx.fillRect(12 + col * 14, 24 + r * 20, 14, 20);
      ctx.fillRect(512 - 54 + col * 14, 24 + r * 20, 14, 20);
    }
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 54);

  ctx.fillStyle = accent;
  ctx.font = 'bold 18px Inter, system-ui, sans-serif';
  ctx.fillText(subText, 256, 94);

  return finalizeTexture(c, { repeatX: 1, repeatY: 1, srgb: true });
}

function createBrakeMarkerTexture(distanceLabel: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 118, 118);

  ctx.fillStyle = '#0f172a';
  ctx.font = '900 44px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(distanceLabel, 64, 66);

  return finalizeTexture(c, { repeatX: 1, repeatY: 1, srgb: true });
}

function createNeonBillboardTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#070b18';
  ctx.fillRect(0, 0, 256, 512);

  // Outer glowing cyan/magenta frame
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 236, 492);
  ctx.strokeStyle = '#ec4899';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 208, 464);

  // Futuristic vertical neon bars & typography
  ctx.fillStyle = '#38bdf8';
  ctx.font = '900 48px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX', 128, 108);

  ctx.fillStyle = '#f472b6';
  ctx.font = '900 44px Inter, system-ui, sans-serif';
  ctx.fillText('NEO', 128, 206);

  ctx.fillStyle = '#facc15';
  ctx.fillRect(46, 260, 164, 14);
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(46, 292, 164, 8);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 34px Inter, system-ui, sans-serif';
  ctx.fillText('GT-X', 128, 368);

  ctx.fillStyle = '#ec4899';
  ctx.fillRect(58, 424, 140, 18);

  return finalizeTexture(c, { repeatX: 1, repeatY: 1, srgb: true });
}

function createLampPoolTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 122);
  g.addColorStop(0.0, 'rgba(255, 224, 166, 0.78)');
  g.addColorStop(0.32, 'rgba(255, 198, 120, 0.36)');
  g.addColorStop(0.68, 'rgba(90, 168, 255, 0.12)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return finalizeTexture(c, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: 8 });
}

function createSpectatorStandTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  const rand = seededRand(55129);
  ctx.fillStyle = '#2a3240';
  ctx.fillRect(0, 0, 512, 256);

  const seatColors = ['#dc2626', '#2563eb', '#f8fafc', '#eab308', '#10b981', '#f97316', '#cbd5e1'];
  for (let row = 0; row < 8; row++) {
    const ry = row * 32;
    ctx.fillStyle = row % 2 === 0 ? '#334155' : '#1e293b';
    ctx.fillRect(0, ry, 512, 32);
    for (let col = 0; col < 42; col++) {
      if (rand() < 0.14) continue;
      const sx = col * 12 + 3;
      ctx.fillStyle = seatColors[Math.floor(rand() * seatColors.length)];
      ctx.fillRect(sx, ry + 10, 7, 16);
      ctx.fillStyle = '#f1c29b';
      ctx.beginPath();
      ctx.arc(sx + 3.5, ry + 7, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return finalizeTexture(c, { repeatX: 2, repeatY: 1, srgb: true, anisotropy: 16 });
}

function createOceanWaveNormalTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const img = ctx.createImageData(S, S);
  const data = img.data;
  const hMap = new Float32Array(S * S);

  // Seamless periodic multi-octave height field for wave normals
  for (let y = 0; y < S; y++) {
    const ny = (y / S) * Math.PI * 2;
    for (let x = 0; x < S; x++) {
      const nx = (x / S) * Math.PI * 2;
      const h =
        Math.sin(nx * 2 + ny * 1) * 0.35 +
        Math.cos(nx * 3 - ny * 4) * 0.25 +
        Math.sin(nx * 7 + ny * 5) * 0.16 +
        Math.cos(nx * 11 - ny * 9) * 0.1 +
        Math.sin(nx * 17 + ny * 15) * 0.06;
      hMap[y * S + x] = h;
    }
  }

  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) % S;
    const yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S;
      const xp = (x + 1) % S;
      const dx = (hMap[y * S + xp] - hMap[y * S + xm]) * 2.2;
      const dy = (hMap[yp * S + x] - hMap[ym * S + x]) * 2.2;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const idx = (y * S + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(c, { repeatX: 1, repeatY: 1, srgb: false, anisotropy: 16 });
}

let cachedBundle: DrivePbrTextureBundle | null = null;

export function getDrivePbrTextures(): DrivePbrTextureBundle {
  if (cachedBundle) return cachedBundle;

  const envIds: DriveEnvironmentId[] = [
    'race_circuit',
    'coastal_highway',
    'alpine_snow',
    'desert_dunes',
    'night_neon_city',
  ];

  const roads = {} as Record<DriveEnvironmentId, RoadPbrSet>;
  const terrains = {} as Record<DriveEnvironmentId, TerrainPbrSet>;
  const allTex: THREE.Texture[] = [];

  for (const id of envIds) {
    roads[id] = createRoadPbrSet(id);
    terrains[id] = createTerrainPbrSet(id);
    allTex.push(
      roads[id].map,
      roads[id].roughnessMap,
      roads[id].bumpMap,
      terrains[id].map,
      terrains[id].roughnessMap,
      terrains[id].bumpMap
    );
  }

  const roadNormalMap = createRoadAggregateNormalMap();
  const sky = createSkyscraperTextures();
  const neonBillboardMap = createNeonBillboardTexture();
  const lampPoolMap = createLampPoolTexture();
  const spectatorStandMap = createSpectatorStandTexture();
  const bark = createBarkTextures();
  const cliff = createCliffTextures();
  const gantryRaceBanner = createBannerTexture('#0f172a', '#ef4444', 'ATELIER GP', 'FIA CIRCUIT · SECTOR TIMING');
  const gantryNeonBanner = createBannerTexture('#090d1f', '#22d3ee', 'NEO EXPRESSWAY', 'CYBERNETIC TOLL · 320 KM/H');
  const gantryHighwayBanner = createBannerTexture('#064e3b', '#f59e0b', 'PACIFIC ROUTE 1', 'SCENIC HIGHWAY · NEXT EXIT');
  const brakeBoard300 = createBrakeMarkerTexture('300');
  const brakeBoard200 = createBrakeMarkerTexture('200');
  const brakeBoard100 = createBrakeMarkerTexture('100');

  allTex.push(
    roadNormalMap,
    sky.map,
    sky.emissive,
    neonBillboardMap,
    lampPoolMap,
    spectatorStandMap,
    bark.map,
    bark.bump,
    cliff.map,
    cliff.bump,
    gantryRaceBanner,
    gantryNeonBanner,
    gantryHighwayBanner,
    brakeBoard300,
    brakeBoard200,
    brakeBoard100
  );

  cachedBundle = {
    roads,
    terrains,
    roadNormalMap,
    skyscraperMap: sky.map,
    skyscraperEmissive: sky.emissive,
    neonBillboardMap,
    lampPoolMap,
    spectatorStandMap,
    barkMap: bark.map,
    barkBump: bark.bump,
    cliffMap: cliff.map,
    cliffBump: cliff.bump,
    gantryRaceBanner,
    gantryNeonBanner,
    gantryHighwayBanner,
    brakeBoard300,
    brakeBoard200,
    brakeBoard100,
    dispose: () => {
      allTex.forEach((t) => t.dispose());
      cachedBundle = null;
    },
  };
  return cachedBundle;
}

/**
 * Custom Rayleigh/Mie Atmospheric Scattering Sky Dome Shader for Drive Mode:
 * seamlessly blends zenith-to-horizon scattering, solar Mie aureole, wispy clouds,
 * twinkling night stars, cyberpunk city horizon glow, and distance-matched FogExp2 horizon haze.
 */
export function createAtmosphericSkyDome(initialCfg: DriveEnvVisualConfig): {
  mesh: THREE.Mesh;
  updateVisualConfig: (cfg: DriveEnvVisualConfig) => void;
  updatePosition: (worldX: number, worldZ: number, timeSec: number) => void;
  dispose: () => void;
} {
  const geo = new THREE.SphereGeometry(1680, 36, 22);
  const uniforms = {
    uSkyTop: { value: new THREE.Color(initialCfg.skyTop) },
    uSkyMid: { value: new THREE.Color(initialCfg.skyMid) },
    uSkyHorizon: { value: new THREE.Color(initialCfg.skyHorizon) },
    uGroundBounce: { value: new THREE.Color(initialCfg.groundBounce) },
    uFogColor: { value: new THREE.Color(initialCfg.fogHex) },
    uSunDir: { value: new THREE.Vector3(...initialCfg.sunDir).normalize() },
    uSunColor: { value: new THREE.Color(initialCfg.sunColor) },
    uSunSize: { value: initialCfg.sunSize },
    uCloudAlpha: { value: initialCfg.cloudAlpha },
    uHasStars: { value: initialCfg.hasStars ? 1.0 : 0.0 },
    uHasNeonHorizon: { value: initialCfg.hasNeonHorizon ? 1.0 : 0.0 },
    uTime: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSkyTop;
      uniform vec3 uSkyMid;
      uniform vec3 uSkyHorizon;
      uniform vec3 uGroundBounce;
      uniform vec3 uFogColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunSize;
      uniform float uCloudAlpha;
      uniform float uHasStars;
      uniform float uHasNeonHorizon;
      uniform float uTime;

      varying vec3 vLocalDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise2D(p);
          p = p * 2.04 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float elev = dir.y;

        // Rayleigh vertical atmospheric gradient
        float upT = clamp(elev, 0.0, 1.0);
        float rayleighCurve = pow(1.0 - upT, 2.75);
        vec3 skyGrad = mix(uSkyTop, uSkyMid, smoothstep(0.55, 0.14, upT));
        skyGrad = mix(skyGrad, uSkyHorizon, rayleighCurve);

        // Mie forward-scattering solar glow & crisp solar disc
        vec3 sunDir = normalize(uSunDir);
        float sunCos = max(dot(dir, sunDir), 0.0);
        float mieWide = pow(sunCos, 6.0) * 0.34;
        float mieHalo = pow(sunCos, 72.0) * 0.72;
        float sunDisc = smoothstep(1.0 - uSunSize * 0.028, 1.0 - uSunSize * 0.006, sunCos) * 1.45;
        skyGrad += uSunColor * (mieWide + mieHalo + sunDisc) * smoothstep(-0.08, 0.06, elev);

        // Dual-layer volumetric-style drifting clouds (high cirrus + sunlit low cumulus deck)
        if (uCloudAlpha > 0.04 && elev > 0.025) {
          // Layer 1: Low-altitude sculpted cumulus deck with shaded undersides & Mie silver lining
          vec2 lowUv = dir.xz / (elev + 0.14) * 1.15 + vec2(uTime * 0.009, uTime * 0.0045);
          float cLow = fbm(lowUv);
          float cLowLit = fbm(lowUv + normalize(sunDir.xz + vec2(0.001)) * 0.14);
          float lowMask = smoothstep(0.45, 0.76, cLow) * smoothstep(0.025, 0.22, elev) * uCloudAlpha;
          float selfShade = clamp((cLow - cLowLit) * 2.4 + 0.55, 0.0, 1.0);
          vec3 cloudShadowCol = mix(uSkyMid * 0.68, uSkyHorizon * 0.85, 0.55);
          vec3 cloudSunCol = mix(vec3(1.0, 0.98, 0.95), uSunColor * 1.15, 0.52);
          float silverLining = pow(sunCos, 6.0) * (1.0 - smoothstep(0.62, 0.86, cLow)) * 0.65;
          vec3 lowCloudCol = mix(cloudShadowCol, cloudSunCol, selfShade) + uSunColor * silverLining;
          skyGrad = mix(skyGrad, lowCloudCol, clamp(lowMask, 0.0, 0.88));

          // Layer 2: High-altitude drifting wispy cirrus streaks
          vec2 highUv = dir.xz / (elev + 0.26) * 2.45 + vec2(-uTime * 0.005, uTime * 0.007);
          float cHigh = fbm(highUv * vec2(1.8, 0.75));
          float highMask = smoothstep(0.54, 0.84, cHigh) * smoothstep(0.08, 0.35, elev) * uCloudAlpha * 0.48;
          vec3 highCol = mix(uSkyHorizon * 1.04, uSunColor * 1.08, pow(sunCos, 2.0) * 0.55);
          skyGrad = mix(skyGrad, highCol, clamp(highMask, 0.0, 0.65));
        }

        // Twinkling stars in Midnight / Night Neon City
        if (uHasStars > 0.5 && elev > 0.05) {
          vec2 starGrid = floor(dir.xz / (elev + 0.25) * 135.0);
          float sRand = hash21(starGrid);
          if (sRand > 0.992) {
            float twinkle = 0.6 + 0.4 * sin(uTime * 2.4 + sRand * 120.0);
            skyGrad += vec3(0.85, 0.93, 1.0) * twinkle * smoothstep(0.05, 0.26, elev);
          }
        }

        // Cyberpunk neon city skyline mist glow near horizon
        if (uHasNeonHorizon > 0.5) {
          float az = atan(dir.z, dir.x);
          float band = exp(-abs(elev - 0.03) * 18.0);
          float neonWave = 0.5 + 0.5 * sin(az * 7.0 + 1.2);
          vec3 neonCol = mix(vec3(0.04, 0.72, 0.88), vec3(0.92, 0.24, 0.62), neonWave);
          skyGrad += neonCol * band * 0.42;
        }

        // Below horizon ground bounce
        vec3 col = elev >= 0.0
          ? skyGrad
          : mix(uSkyHorizon, uGroundBounce, smoothstep(0.0, -0.25, elev));

        // Seamless volumetric-style horizon fog band blending directly into FogExp2
        float horizonFogBand = exp(-abs(elev) * 11.5);
        col = mix(col, uFogColor, clamp(horizonFogBand * 0.72, 0.0, 0.85));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;

  // Drifting Layered 3D Cumulus Cloud Clusters floating at altitude 175m–310m
  const cloudPuffs: THREE.BufferGeometry[] = [];
  const puffDefs: Array<[number, number, number, number, number, number]> = [
    [0, 0, 0, 22, 9.5, 16],
    [-16, -1.8, 4, 15, 7.2, 13],
    [17, -1.4, -3, 16, 7.6, 14],
    [4, 4.2, 2, 14, 6.8, 12],
    [-8, 3.0, -5, 12, 6.2, 11],
  ];
  for (const [px, py, pz, sx, sy, sz] of puffDefs) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    g.scale(sx, sy, sz);
    g.translate(px, py, pz);
    cloudPuffs.push(g);
  }
  const cloudClusterGeo = mergeSimpleGeometries(cloudPuffs);
  cloudPuffs.forEach((g) => g.dispose());

  const cloudMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(initialCfg.skyHorizon),
    emissiveIntensity: 0.42,
    transparent: true,
    opacity: Math.min(0.76, initialCfg.cloudAlpha * 0.92),
    depthWrite: false,
    fog: false,
  });

  const CLOUD_COUNT = 38;
  const cloudInst = new THREE.InstancedMesh(cloudClusterGeo, cloudMat, CLOUD_COUNT);
  cloudInst.frustumCulled = false;
  cloudInst.renderOrder = -1;
  const cloudSeeds: Array<{
    angle: number;
    radius: number;
    alt: number;
    sx: number;
    sy: number;
    sz: number;
    speed: number;
    yaw: number;
  }> = [];
  const cloudDummy = new THREE.Object3D();
  for (let i = 0; i < CLOUD_COUNT; i++) {
    const s1 = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
    const f1 = s1 - Math.floor(s1);
    const s2 = Math.sin(i * 78.233 + 1.919) * 24634.6345;
    const f2 = s2 - Math.floor(s2);
    const s3 = Math.sin(i * 39.425 + 7.13) * 19283.4123;
    const f3 = s3 - Math.floor(s3);
    cloudSeeds.push({
      angle: (i / CLOUD_COUNT) * Math.PI * 2 + f1 * 0.22,
      radius: 460 + f2 * 780,
      alt: 185 + f3 * 135,
      sx: 1.2 + f1 * 1.9,
      sy: 0.85 + f2 * 0.75,
      sz: 1.1 + f3 * 1.6,
      speed: 0.0028 + f1 * 0.0032,
      yaw: f2 * Math.PI * 2,
    });
  }
  const updateClouds = (timeSec: number) => {
    if (!cloudInst.visible) return;
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const cs = cloudSeeds[i];
      const ang = cs.angle + timeSec * cs.speed;
      cloudDummy.position.set(Math.cos(ang) * cs.radius, cs.alt, Math.sin(ang) * cs.radius);
      cloudDummy.rotation.set(0, cs.yaw + ang * 0.25, 0);
      cloudDummy.scale.set(cs.sx, cs.sy, cs.sz);
      cloudDummy.updateMatrix();
      cloudInst.setMatrixAt(i, cloudDummy.matrix);
    }
    cloudInst.instanceMatrix.needsUpdate = true;
  };
  cloudInst.visible = initialCfg.cloudAlpha > 0.08 && !initialCfg.hasStars;
  updateClouds(0);
  mesh.add(cloudInst);

  // Procedural Sun Lensflare anchored along the sky dome sun vector (subtle golden bokeh)
  const flareTextures = createSunLensflareTextures();
  const lensflare = new Lensflare();
  const flareColor = new THREE.Color(initialCfg.sunColor);
  lensflare.addElement(new LensflareElement(flareTextures.mainFlare, 240, 0.0, flareColor));
  lensflare.addElement(new LensflareElement(flareTextures.ringFlare, 82, 0.24, flareColor));
  lensflare.addElement(new LensflareElement(flareTextures.hexFlare, 54, 0.48, flareColor));
  lensflare.addElement(new LensflareElement(flareTextures.hexFlare, 36, 0.68, flareColor));
  const sunDist = 1420;
  const sunVec = new THREE.Vector3(...initialCfg.sunDir).normalize();
  lensflare.position.copy(sunVec).multiplyScalar(sunDist);
  lensflare.visible = !initialCfg.hasStars && !initialCfg.isDarkHeadlights && initialCfg.fogDensity < 0.002;
  mesh.add(lensflare);

  return {
    mesh,
    updateVisualConfig: (cfg: DriveEnvVisualConfig) => {
      uniforms.uSkyTop.value.set(cfg.skyTop);
      uniforms.uSkyMid.value.set(cfg.skyMid);
      uniforms.uSkyHorizon.value.set(cfg.skyHorizon);
      uniforms.uGroundBounce.value.set(cfg.groundBounce);
      uniforms.uFogColor.value.setHex(cfg.fogHex);
      uniforms.uSunDir.value.set(...cfg.sunDir).normalize();
      uniforms.uSunColor.value.set(cfg.sunColor);
      uniforms.uSunSize.value = cfg.sunSize;
      uniforms.uCloudAlpha.value = cfg.cloudAlpha;
      uniforms.uHasStars.value = cfg.hasStars ? 1.0 : 0.0;
      uniforms.uHasNeonHorizon.value = cfg.hasNeonHorizon ? 1.0 : 0.0;

      // Sync 3D volumetric cloud tint & opacity with sun/weather
      cloudInst.visible = cfg.cloudAlpha > 0.08 && !cfg.hasStars;
      cloudMat.color.set(cfg.sunColor).lerp(new THREE.Color(0xffffff), 0.58);
      cloudMat.emissive.set(cfg.skyHorizon);
      cloudMat.emissiveIntensity = cfg.isDarkHeadlights ? 0.14 : 0.44;
      cloudMat.opacity = Math.min(0.76, cfg.cloudAlpha * 0.92);

      sunVec.set(...cfg.sunDir).normalize();
      lensflare.position.copy(sunVec).multiplyScalar(sunDist);
      const isSunnyOrGolden = !cfg.hasStars && cfg.fogDensity < 0.0019 && cfg.cloudAlpha < 0.68;
      lensflare.visible = isSunnyOrGolden;
    },
    updatePosition: (worldX: number, worldZ: number, timeSec: number) => {
      mesh.position.set(worldX, 0, worldZ);
      uniforms.uTime.value = timeSec;
      updateClouds(timeSec);
    },
    dispose: () => {
      lensflare.dispose();
      flareTextures.mainFlare.dispose();
      flareTextures.ringFlare.dispose();
      flareTextures.hexFlare.dispose();
      cloudClusterGeo.dispose();
      cloudMat.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Custom animated reflective Ocean Water Shader for Coastal Highway:
 * multi-frequency Gerstner wave ripples, Fresnel sky/sun golden-hour reflection,
 * deep turquoise-to-aqua water tint, and animated white shoreline foam near x ~ 195–245!
 */
export function createCoastalOceanWater(): {
  mesh: THREE.Mesh;
  syncVisualConfig: (cfg: DriveEnvVisualConfig) => void;
  update: (timeSec: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
} {
  const geo = new THREE.PlaneGeometry(4200, 4200, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const waveNormalMap = createOceanWaveNormalTexture();

  const uniforms = {
    uTime: { value: 0 },
    uNormalMap: { value: waveNormalMap },
    uSunDir: { value: new THREE.Vector3(0.76, 0.28, 0.58).normalize() },
    uSunColor: { value: new THREE.Color(0xffd79e) },
    uSkyColor: { value: new THREE.Color(0x93c5fd) },
    uDeepColor: { value: new THREE.Color(0x033859) },
    uShallowColor: { value: new THREE.Color(0x0ea5a4) },
    uFogColor: { value: new THREE.Color(0xf4cfa5) },
    uFogDensity: { value: 0.00095 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vWaveH;
      varying vec3 vGerstnerNormal;

      // True trochoidal Gerstner wave helper (horizontal + vertical orbital swell displacement)
      vec3 gerstnerWave(vec2 pos, vec2 dir, float steepness, float wavelength, float speed, float t, inout vec3 tangent, inout vec3 binormal) {
        float k = 6.2831853 / wavelength;
        float f = k * (dot(dir, pos) - speed * t);
        float a = steepness / k;
        float cosF = cos(f);
        float sinF = sin(f);
        tangent += vec3(
          -dir.x * dir.x * (steepness * sinF),
          dir.x * (steepness * cosF),
          -dir.x * dir.y * (steepness * sinF)
        );
        binormal += vec3(
          -dir.x * dir.y * (steepness * sinF),
          dir.y * (steepness * cosF),
          -dir.y * dir.y * (steepness * sinF)
        );
        return vec3(dir.x * (a * cosF), a * sinF, dir.y * (a * cosF));
      }

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vec3 tangent = vec3(1.0, 0.0, 0.0);
        vec3 binormal = vec3(0.0, 0.0, 1.0);
        vec2 p = worldPos.xz;
        vec3 disp = vec3(0.0);
        disp += gerstnerWave(p, normalize(vec2(-0.92, 0.38)), 0.16, 48.0, 6.2, uTime, tangent, binormal);
        disp += gerstnerWave(p, normalize(vec2(-0.68, -0.73)), 0.12, 26.0, 4.8, uTime, tangent, binormal);
        disp += gerstnerWave(p, normalize(vec2(-0.98, -0.18)), 0.08, 13.5, 3.6, uTime, tangent, binormal);
        worldPos.xyz += disp;
        vWaveH = disp.y;
        vGerstnerNormal = normalize(cross(binormal, tangent));
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uNormalMap;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying float vWaveH;
      varying vec3 vGerstnerNormal;

      void main() {
        // Dual scrolling procedural normal map layers blended with analytical Gerstner wave normals
        vec2 uv1 = vWorldPos.xz * 0.018 + vec2(uTime * 0.022, uTime * 0.014);
        vec2 uv2 = vWorldPos.xz * 0.043 - vec2(uTime * 0.016, -uTime * 0.025);
        vec3 nMap1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
        vec3 nMap2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;

        float nx = (nMap1.x * 0.30 + nMap2.x * 0.20);
        float nz = (nMap1.y * 0.30 + nMap2.y * 0.20);
        vec3 N = normalize(vGerstnerNormal + vec3(-nx, 0.0, -nz));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Shallow turquoise near coastline (x ~ 180..325) transitioning to deep Pacific navy
        float shoreDist = clamp((vWorldPos.x - 188.0) / 145.0, 0.0, 1.0);
        vec3 waterBase = mix(uShallowColor, uDeepColor, shoreDist);

        // Schlick Fresnel sky reflection
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.2);
        vec3 col = mix(waterBase, uSkyColor, clamp(0.16 + fresnel * 0.74, 0.0, 0.92));

        // Crisp sun glitter specular highlight
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 160.0);
        float broadSpec = pow(max(dot(N, H), 0.0), 24.0) * 0.26;
        col += uSunColor * (spec * 2.1 + broadSpec);

        // Multi-band animated white surf shoreline foam
        float foamZone = 1.0 - smoothstep(180.0, 238.0, vWorldPos.x);
        float foamWave1 = sin(vWorldPos.x * 0.44 - uTime * 2.9 + sin(vWorldPos.z * 0.06) * 3.4);
        float foamWave2 = sin(vWorldPos.x * 0.78 - uTime * 3.8 + cos(vWorldPos.z * 0.11) * 2.2);
        float foamMask = foamZone * smoothstep(0.12, 0.76, foamWave1 * 0.65 + foamWave2 * 0.35 + vWaveH * 1.3);
        col = mix(col, vec3(0.95, 0.98, 1.0), clamp(foamMask * 0.88, 0.0, 0.92));

        // Exponential distance fog matching scene FogExp2
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.95);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(1250, -1.25, 0);
  mesh.renderOrder = 1;

  return {
    mesh,
    syncVisualConfig: (cfg: DriveEnvVisualConfig) => {
      uniforms.uSunDir.value.set(...cfg.sunDir).normalize();
      uniforms.uSunColor.value.set(cfg.sunColor);
      uniforms.uSkyColor.value.set(cfg.skyMid);
      uniforms.uFogColor.value.setHex(cfg.fogHex);
      uniforms.uFogDensity.value = cfg.fogDensity;
    },
    update: (timeSec: number) => {
      uniforms.uTime.value = timeSec;
    },
    dispose: () => {
      waveNormalMap.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Helper to merge multiple BufferGeometries (positions + normals + uvs) cleanly without extra deps.
 */
export function mergeSimpleGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g.clone()));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    if (!g.attributes.normal) g.computeVertexNormals();
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const idx = offset + i;
      positions[idx * 3] = pos.getX(i);
      positions[idx * 3 + 1] = pos.getY(i);
      positions[idx * 3 + 2] = pos.getZ(i);
      normals[idx * 3] = norm.getX(i);
      normals[idx * 3 + 1] = norm.getY(i);
      normals[idx * 3 + 2] = norm.getZ(i);
      if (uv) {
        uvs[idx * 2] = uv.getX(i);
        uvs[idx * 2 + 1] = uv.getY(i);
      }
    }
    offset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return merged;
}

export interface UpgradedPropGeometries {
  // Organic multi-tiered oak/pine canopy & bark trunk (NO plain geometric cones!)
  oakTrunk: THREE.BufferGeometry;
  oakCanopy: THREE.BufferGeometry;
  // Layered snow-laden alpine fir boughs & snow drifts (irregular multi-branch star clusters)
  alpineTrunk: THREE.BufferGeometry;
  alpineBoughs: THREE.BufferGeometry;
  alpineSnowCap: THREE.BufferGeometry;
  // Swaying curved palm trunk & arched frond crown
  palmTrunk: THREE.BufferGeometry;
  palmFronds: THREE.BufferGeometry;
  // Desert layered sandstone mesa & desert scrub cluster
  desertMesa: THREE.BufferGeometry;
  desertScrub: THREE.BufferGeometry;
  // Race circuit stacked tire barrier + FIA steel catch-fence segment
  tireBarrier: THREE.BufferGeometry;
  catchFenceSegment: THREE.BufferGeometry;
  // Night Neon City skyscraper tower, glowing rooftop trim, vertical neon billboard, LED streetlamp, volumetric cone & warm road light pool
  skyscraperTower: THREE.BufferGeometry;
  skyscraperCrown: THREE.BufferGeometry;
  neonBillboard: THREE.BufferGeometry;
  streetlampPole: THREE.BufferGeometry;
  streetlampHead: THREE.BufferGeometry;
  streetlampCone: THREE.BufferGeometry;
  lampLightPool: THREE.BufferGeometry;
  // Guardrail post + W-beam rail segment
  guardrailPost: THREE.BufferGeometry;
  // Coastal / Alpine jagged boulder / cliff outcrop
  cliffBoulder: THREE.BufferGeometry;
  // Dense roadside micro-detail instancing: 3D wind-swaying grass tuft, pebble cluster, wind-sculpted snowdrift
  grassTuft: THREE.BufferGeometry;
  pebbleCluster: THREE.BufferGeometry;
  snowdriftMound: THREE.BufferGeometry;
  dispose: () => void;
}

function buildOrganicDisplacedBlob(
  radius: number,
  detail: number,
  seed: number,
  scaleY = 0.78
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1 +
      Math.sin(x * 2.4 + seed) * 0.14 +
      Math.cos(y * 3.1 - seed * 0.7) * 0.12 +
      Math.sin(z * 2.7 + seed * 1.3) * 0.14;
    pos.setXYZ(i, x * n, y * n * scaleY, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createUpgradedPropGeometries(): UpgradedPropGeometries {
  // 1. Race Circuit Oak/Broadleaf Multi-Tiered Tree (tapered branching trunk + 5 organic foliage clusters)
  const oakTrunkParts: THREE.BufferGeometry[] = [];
  const mainTrunk = new THREE.CylinderGeometry(0.18, 0.34, 3.2, 8);
  mainTrunk.translate(0, 1.6, 0);
  oakTrunkParts.push(mainTrunk);
  for (const [ang, tilt] of [
    [0.4, 0.42],
    [2.5, 0.45],
    [4.6, 0.38],
  ]) {
    const branch = new THREE.CylinderGeometry(0.08, 0.15, 1.8, 6);
    branch.translate(0, 0.9, 0);
    branch.rotateZ(tilt);
    branch.rotateY(ang);
    branch.translate(0, 2.35, 0);
    oakTrunkParts.push(branch);
  }
  const oakTrunk = mergeSimpleGeometries(oakTrunkParts);
  oakTrunkParts.forEach((g) => g.dispose());

  const oakCanopyParts: THREE.BufferGeometry[] = [];
  const canopyClusters: Array<[number, number, number, number, number]> = [
    [0, 4.4, 0, 1.85, 1.1],
    [1.15, 3.85, 0.55, 1.35, 2.3],
    [-1.1, 3.95, 0.65, 1.4, 3.7],
    [0.25, 3.9, -1.15, 1.45, 5.1],
    [-0.55, 5.1, -0.2, 1.25, 6.4],
  ];
  for (const [cx, cy, cz, r, s] of canopyClusters) {
    const blob = buildOrganicDisplacedBlob(r, 1, s, 0.78);
    blob.translate(cx, cy, cz);
    oakCanopyParts.push(blob);
  }
  const oakCanopy = mergeSimpleGeometries(oakCanopyParts);
  oakCanopyParts.forEach((g) => g.dispose());

  // 2. Alpine Snow Multi-Branch Layered Fir Tree (star-fanned organic boughs + snow shelves, NO plain cones!)
  const alpineTrunk = new THREE.CylinderGeometry(0.14, 0.32, 4.6, 8);
  alpineTrunk.translate(0, 2.3, 0);

  const boughParts: THREE.BufferGeometry[] = [];
  const snowParts: THREE.BufferGeometry[] = [];
  const tiers = [
    { y: 2.1, r: 2.15, arms: 7, droop: 0.32 },
    { y: 3.4, r: 1.78, arms: 6, droop: 0.28 },
    { y: 4.6, r: 1.38, arms: 6, droop: 0.24 },
    { y: 5.7, r: 0.96, arms: 5, droop: 0.20 },
    { y: 6.6, r: 0.55, arms: 4, droop: 0.14 },
  ];
  for (let ti = 0; ti < tiers.length; ti++) {
    const t = tiers[ti];
    for (let a = 0; a < t.arms; a++) {
      const ang = (a / t.arms) * Math.PI * 2 + ti * 0.55;
      const bough = buildOrganicDisplacedBlob(t.r * 0.42, 1, ti * 13 + a * 3, 0.42);
      bough.scale(1.35, 0.72, 0.82);
      bough.rotateZ(-t.droop);
      bough.translate(t.r * 0.46, 0, 0);
      bough.rotateY(ang);
      bough.translate(0, t.y, 0);
      boughParts.push(bough);

      // Snow shelf resting on top of each fir bough
      const snow = buildOrganicDisplacedBlob(t.r * 0.34, 1, ti * 17 + a * 5, 0.26);
      snow.scale(1.25, 0.52, 0.72);
      snow.rotateZ(-t.droop * 0.85);
      snow.translate(t.r * 0.44, 0.17, 0);
      snow.rotateY(ang);
      snow.translate(0, t.y, 0);
      snowParts.push(snow);
    }
  }
  const alpineBoughs = mergeSimpleGeometries(boughParts);
  const alpineSnowCap = mergeSimpleGeometries(snowParts);
  boughParts.forEach((g) => g.dispose());
  snowParts.forEach((g) => g.dispose());

  // 3. Coastal Highway Curved Palm Tree + Arched Frond Crown
  const palmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.28, 2.4, 0.12),
    new THREE.Vector3(0.72, 5.1, 0.24),
    new THREE.Vector3(1.18, 7.6, 0.32),
  ]);
  const palmTrunk = new THREE.TubeGeometry(palmCurve, 12, 0.21, 7, false);

  const frondParts: THREE.BufferGeometry[] = [];
  const crownTop = new THREE.Vector3(1.18, 7.6, 0.32);
  const frondCount = 9;
  for (let f = 0; f < frondCount; f++) {
    const ang = (f / frondCount) * Math.PI * 2;
    const len = 2.6 + (f % 3) * 0.35;
    const frondGeo = new THREE.PlaneGeometry(0.68, len, 2, 6);
    const p = frondGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i);
      const py = p.getY(i) + len * 0.5; // 0..len
      const t = py / len;
      // Taper blade tip & arch downward gracefully like a real palm leaf
      const widthScale = Math.sin(t * Math.PI) * 1.15;
      const archY = Math.sin(t * Math.PI * 0.78) * 0.85 - t * t * 1.15;
      const vFold = Math.abs(px) * 0.25;
      p.setXYZ(i, px * widthScale, archY - vFold, py);
    }
    frondGeo.computeVertexNormals();
    frondGeo.rotateY(ang);
    frondGeo.translate(crownTop.x, crownTop.y, crownTop.z);
    frondParts.push(frondGeo);
  }
  const palmFronds = mergeSimpleGeometries(frondParts);
  frondParts.forEach((g) => g.dispose());

  // 4. Desert Layered Flat-Top Sandstone Mesa + Desert Scrub Cluster
  const mesaParts: THREE.BufferGeometry[] = [];
  const tier1 = new THREE.CylinderGeometry(2.6, 3.8, 1.5, 9);
  tier1.translate(0, 0.75, 0);
  const tier2 = new THREE.CylinderGeometry(2.1, 2.5, 1.4, 9);
  tier2.rotateY(0.3);
  tier2.translate(0.15, 2.15, -0.1);
  const tier3 = new THREE.CylinderGeometry(1.75, 1.95, 1.0, 8);
  tier3.rotateY(0.65);
  tier3.translate(-0.1, 3.3, 0.08);
  mesaParts.push(tier1, tier2, tier3);
  const desertMesa = mergeSimpleGeometries(mesaParts);
  mesaParts.forEach((g) => g.dispose());

  const scrubParts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const b = buildOrganicDisplacedBlob(0.58 + (k % 2) * 0.16, 1, k * 4.1, 0.65);
    b.translate(Math.cos(a) * 0.45, 0.42 + (k % 2) * 0.12, Math.sin(a) * 0.45);
    scrubParts.push(b);
  }
  const desertScrub = mergeSimpleGeometries(scrubParts);
  scrubParts.forEach((g) => g.dispose());

  // 5. Race Circuit Stacked Tire Barrier (3 ribbed tires per stack)
  const tireParts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const t = new THREE.TorusGeometry(0.46, 0.19, 8, 14);
    t.rotateX(Math.PI / 2);
    t.translate(0, 0.22 + k * 0.36, 0);
    tireParts.push(t);
  }
  const tireBarrier = mergeSimpleGeometries(tireParts);
  tireParts.forEach((g) => g.dispose());

  // 6. Night Neon City Skyscraper + Crown + Curved LED Streetlamp
  const skyscraperTower = new THREE.BoxGeometry(1, 1, 1);
  skyscraperTower.translate(0, 0.5, 0);
  const skyscraperCrown = new THREE.BoxGeometry(1, 1, 1);
  skyscraperCrown.translate(0, 0.5, 0);

  const lampPoleParts: THREE.BufferGeometry[] = [];
  const mast = new THREE.CylinderGeometry(0.08, 0.13, 6.8, 7);
  mast.translate(0, 3.4, 0);
  const arm = new THREE.CylinderGeometry(0.06, 0.08, 2.4, 6);
  arm.rotateZ(Math.PI / 2 - 0.18);
  arm.translate(1.1, 6.95, 0);
  lampPoleParts.push(mast, arm);
  const streetlampPole = mergeSimpleGeometries(lampPoleParts);
  lampPoleParts.forEach((g) => g.dispose());

  const streetlampHead = new THREE.BoxGeometry(0.85, 0.16, 0.36);
  streetlampHead.translate(2.1, 7.12, 0);

  // Soft volumetric light cone beneath Night Neon City streetlamp head
  const streetlampCone = new THREE.ConeGeometry(4.2, 6.9, 14, 1, true);
  streetlampCone.translate(2.15, 3.65, 0);

  // Soft warm light pool projected on wet tarmac beneath each Night City streetlamp
  const lampLightPool = new THREE.PlaneGeometry(14.5, 14.5);
  lampLightPool.rotateX(-Math.PI / 2);
  lampLightPool.translate(2.4, 0.09, 0);

  // Vertical glowing neon billboard mounted on Night Neon City skyscraper facade
  const neonBillboard = new THREE.BoxGeometry(0.45, 0.38, 0.22);
  neonBillboard.translate(0.54, 0.56, 0);

  // FIA Race Circuit Steel Catch-Fence Segment (concrete base barrier + angled steel posts + horizontal safety cables)
  const fenceParts: THREE.BufferGeometry[] = [];
  const concreteBase = new THREE.BoxGeometry(0.42, 0.92, 5.2);
  concreteBase.translate(0, 0.46, 0);
  fenceParts.push(concreteBase);
  for (const fz of [-2.2, 0, 2.2]) {
    const fPost = new THREE.BoxGeometry(0.11, 3.1, 0.11);
    fPost.translate(0, 2.05, fz);
    fenceParts.push(fPost);
    const overhang = new THREE.BoxGeometry(0.65, 0.09, 0.09);
    overhang.rotateZ(0.45);
    overhang.translate(-0.26, 3.65, fz);
    fenceParts.push(overhang);
  }
  for (const fy of [1.45, 2.05, 2.65, 3.25]) {
    const cable = new THREE.BoxGeometry(0.05, 0.05, 5.2);
    cable.translate(0, fy, 0);
    fenceParts.push(cable);
  }
  const catchFenceSegment = mergeSimpleGeometries(fenceParts);
  fenceParts.forEach((g) => g.dispose());

  // 7. Galvanized Steel W-Beam Guardrail Section with Ribbed Profile & Reflector Bollard Post
  const railParts: THREE.BufferGeometry[] = [];
  const postL = new THREE.BoxGeometry(0.18, 1.08, 0.18);
  postL.translate(0, 0.54, -1.7);
  const postR = new THREE.BoxGeometry(0.18, 1.08, 0.18);
  postR.translate(0, 0.54, 1.7);
  const wBeamUpper = new THREE.BoxGeometry(0.16, 0.15, 4.6);
  wBeamUpper.translate(-0.04, 0.84, 0);
  const wBeamMid = new THREE.BoxGeometry(0.11, 0.14, 4.6);
  wBeamMid.translate(0.03, 0.72, 0);
  const wBeamLower = new THREE.BoxGeometry(0.16, 0.15, 4.6);
  wBeamLower.translate(-0.04, 0.60, 0);
  const reflectorPost = new THREE.BoxGeometry(0.10, 0.32, 0.10);
  reflectorPost.translate(-0.05, 1.18, 0);
  railParts.push(postL, postR, wBeamUpper, wBeamMid, wBeamLower, reflectorPost);
  const guardrailPost = mergeSimpleGeometries(railParts);
  railParts.forEach((g) => g.dispose());

  // 8. Jagged Coastal / Alpine Rock Outcrop
  const cliffBoulder = buildOrganicDisplacedBlob(1.45, 1, 19.7, 0.74);

  // 9. Multi-Blade 3D Wind-Swaying Grass & Scrub Tuft (6 arched tapered blades per cluster)
  const grassParts: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 6; b++) {
    const ang = (b / 6) * Math.PI * 2 + (b % 2) * 0.28;
    const h = 0.52 + (b % 3) * 0.22;
    const w = 0.14 + (b % 2) * 0.05;
    const blade = new THREE.PlaneGeometry(w, h, 1, 3);
    const p = blade.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < p.count; vi++) {
      const bx = p.getX(vi);
      const by = p.getY(vi) + h * 0.5; // 0..h
      const t = by / h;
      const taper = 1 - t * 0.88;
      const bend = t * t * 0.24;
      p.setXYZ(vi, bx * taper, by, bend);
    }
    blade.computeVertexNormals();
    blade.rotateY(ang);
    blade.translate(Math.cos(ang) * 0.16, 0, Math.sin(ang) * 0.16);
    grassParts.push(blade);
  }
  const grassTuft = mergeSimpleGeometries(grassParts);
  grassParts.forEach((g) => g.dispose());

  // 10. 3D Roadside Pebble & Rock Outcrop Cluster (4 asymmetric stones)
  const pebbleParts: THREE.BufferGeometry[] = [];
  const pebDefs: Array<[number, number, number, number, number]> = [
    [0, 0.22, 0, 0.42, 3.1],
    [0.44, 0.14, 0.26, 0.26, 7.4],
    [-0.36, 0.16, 0.22, 0.30, 11.2],
    [0.12, 0.12, -0.38, 0.22, 15.8],
  ];
  for (const [px, py, pz, r, seed] of pebDefs) {
    const stone = buildOrganicDisplacedBlob(r, 1, seed, 0.62);
    stone.translate(px, py, pz);
    pebbleParts.push(stone);
  }
  const pebbleCluster = mergeSimpleGeometries(pebbleParts);
  pebbleParts.forEach((g) => g.dispose());

  // 11. Wind-Sculpted Alpine Snowdrift Bank Mound
  const driftParts: THREE.BufferGeometry[] = [];
  const driftMain = buildOrganicDisplacedBlob(1.65, 1, 22.4, 0.36);
  driftMain.scale(1.15, 1.0, 2.25);
  driftMain.translate(0, 0.26, 0);
  const driftTail = buildOrganicDisplacedBlob(1.05, 1, 29.1, 0.32);
  driftTail.scale(0.95, 0.9, 1.85);
  driftTail.translate(0.55, 0.16, 1.45);
  driftParts.push(driftMain, driftTail);
  const snowdriftMound = mergeSimpleGeometries(driftParts);
  driftParts.forEach((g) => g.dispose());

  return {
    oakTrunk,
    oakCanopy,
    alpineTrunk,
    alpineBoughs,
    alpineSnowCap,
    palmTrunk,
    palmFronds,
    desertMesa,
    desertScrub,
    tireBarrier,
    catchFenceSegment,
    skyscraperTower,
    skyscraperCrown,
    neonBillboard,
    streetlampPole,
    streetlampHead,
    streetlampCone,
    lampLightPool,
    guardrailPost,
    cliffBoulder,
    grassTuft,
    pebbleCluster,
    snowdriftMound,
    dispose: () => {
      oakTrunk.dispose();
      oakCanopy.dispose();
      alpineTrunk.dispose();
      alpineBoughs.dispose();
      alpineSnowCap.dispose();
      palmTrunk.dispose();
      palmFronds.dispose();
      desertMesa.dispose();
      desertScrub.dispose();
      tireBarrier.dispose();
      catchFenceSegment.dispose();
      skyscraperTower.dispose();
      skyscraperCrown.dispose();
      neonBillboard.dispose();
      streetlampPole.dispose();
      streetlampHead.dispose();
      streetlampCone.dispose();
      lampLightPool.dispose();
      guardrailPost.dispose();
      cliffBoulder.dispose();
      grassTuft.dispose();
      pebbleCluster.dispose();
      snowdriftMound.dispose();
    },
  };
}
