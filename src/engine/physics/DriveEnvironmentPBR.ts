import * as THREE from 'three';
import type { DriveEnvironmentId } from '../../types/vehicle';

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
  },
};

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

  // Zenith -> Mid -> Horizon -> Ground Bounce vertical gradient
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, cfg.skyTop);
  grad.addColorStop(0.32, cfg.skyMid);
  grad.addColorStop(0.495, cfg.skyHorizon);
  grad.addColorStop(0.52, cfg.groundBounce);
  grad.addColorStop(1.0, cfg.groundBounce);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const rand = seededRand(cfg.id.length * 9187 + 42);

  // Night stars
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

  // Soft sunlit atmospheric cloud bands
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

  // Neon cyberpunk horizon light bands for Night Neon City (shows up vividly in car clearcoat!)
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
    // Crisp city reflection streaks right below horizon for glossy body reflections
    for (let i = 0; i < 65; i++) {
      const x = rand() * W;
      const y = horizonY + 4 + rand() * 48;
      const w = 10 + rand() * 42;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.34)' : 'rgba(244, 114, 182, 0.32)';
      ctx.fillRect(x, y, w, 2.2);
    }
  }

  // Glowing sun / moon disc + atmospheric halo
  const dir = new THREE.Vector3(...cfg.sunDir).normalize();
  const phi = Math.atan2(dir.z, dir.x); // -pi..pi
  const theta = Math.acos(THREE.MathUtils.clamp(dir.y, -1, 1)); // 0..pi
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
  private cache = new Map<DriveEnvironmentId, DriveEnvCubeCacheEntry>();

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
  }

  public getEnvEntry(envId: DriveEnvironmentId): DriveEnvCubeCacheEntry {
    const existing = this.cache.get(envId);
    if (existing) return existing;

    const cfg = DRIVE_ENV_VISUALS[envId];
    const skyCanvas = buildSkyCanvas(cfg);
    const skyTexture = new THREE.CanvasTexture(skyCanvas);
    skyTexture.mapping = THREE.EquirectangularReflectionMapping;
    skyTexture.colorSpace = THREE.SRGBColorSpace;
    skyTexture.needsUpdate = true;

    const envRT = this.pmrem.fromEquirectangular(skyTexture);
    const entry: DriveEnvCubeCacheEntry = { envRT, skyTexture };
    this.cache.set(envId, entry);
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
  skyscraperMap: THREE.CanvasTexture;
  skyscraperEmissive: THREE.CanvasTexture;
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
  const W = 512;
  const H = 512;
  const [cDiff, ctxD] = makeCanvas(W, H);
  const [cRough, ctxR] = makeCanvas(W, H);
  const [cBump, ctxB] = makeCanvas(W, H);

  const isRace = envId === 'race_circuit';
  const isNight = envId === 'night_neon_city';
  const isSnow = envId === 'alpine_snow';
  const isDesert = envId === 'desert_dunes';

  // Base tarmac diffuse
  ctxD.fillStyle = isNight ? '#151924' : isRace ? '#242830' : '#2a2e35';
  ctxD.fillRect(0, 0, W, H);

  // Base roughness (lower = shinier; Night Neon City has glossy wet puddles!)
  ctxR.fillStyle = isNight ? '#2e2e2e' : isSnow ? '#9c9c9c' : '#b8b8b8';
  ctxR.fillRect(0, 0, W, H);

  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, W, H);

  const rand = seededRand(envId.charCodeAt(0) * 997 + 131);

  // Fine mineral aggregate stone noise
  for (let i = 0; i < 14000; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const sz = 1 + rand() * 2.1;
    const v = Math.floor(26 + rand() * 44);
    const rv = isNight ? Math.floor(25 + rand() * 55) : Math.floor(145 + rand() * 85);
    const bv = Math.floor(85 + rand() * 90);
    ctxD.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctxD.fillRect(x, y, sz, sz);
    ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
    ctxR.fillRect(x, y, sz, sz);
    ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
    ctxB.fillRect(x, y, sz, sz);
  }

  // Dual subtle tire rubber wear tracks along both lanes (left lane ~0.30, right lane ~0.70)
  for (const laneCenter of [W * 0.30, W * 0.70]) {
    for (const trackOff of [-W * 0.055, W * 0.055]) {
      const tx = laneCenter + trackOff;
      const gD = ctxD.createLinearGradient(tx - 24, 0, tx + 24, 0);
      gD.addColorStop(0, 'rgba(12,14,18,0)');
      gD.addColorStop(0.5, isRace ? 'rgba(8,10,13,0.42)' : 'rgba(10,12,16,0.26)');
      gD.addColorStop(1, 'rgba(12,14,18,0)');
      ctxD.fillStyle = gD;
      ctxD.fillRect(tx - 24, 0, 48, H);

      // Polished rubber sheen in roughness map
      const gR = ctxR.createLinearGradient(tx - 20, 0, tx + 20, 0);
      gR.addColorStop(0, 'rgba(0,0,0,0)');
      gR.addColorStop(0.5, isNight ? 'rgba(18,18,18,0.55)' : 'rgba(90,90,90,0.35)');
      gR.addColorStop(1, 'rgba(0,0,0,0)');
      ctxR.fillStyle = gR;
      ctxR.fillRect(tx - 20, 0, 40, H);
    }
  }

  // Environment-specific surface weathering on the asphalt
  if (isNight) {
    // Glossy rain puddles on wet asphalt
    for (let i = 0; i < 18; i++) {
      const px = W * (0.14 + rand() * 0.72);
      const py = rand() * H;
      const rx = 22 + rand() * 58;
      const ry = 35 + rand() * 90;
      const pg = ctxR.createRadialGradient(px, py, 3, px, py, rx);
      pg.addColorStop(0, 'rgba(10,10,10,0.92)');
      pg.addColorStop(1, 'rgba(10,10,10,0)');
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
      const sg = ctxD.createLinearGradient(edge === 0 ? 0 : W - 82, 0, edge === 0 ? 82 : W, 0);
      sg.addColorStop(edge === 0 ? 0 : 1, 'rgba(226, 238, 248, 0.82)');
      sg.addColorStop(edge === 0 ? 1 : 0, 'rgba(226, 238, 248, 0)');
      ctxD.fillStyle = sg;
      ctxD.fillRect(edge === 0 ? 0 : W - 82, 0, 82, H);
    }
    for (let i = 0; i < 14; i++) {
      const ix = W * (0.18 + rand() * 0.64);
      const iy = rand() * H;
      const ir = 18 + rand() * 42;
      const igD = ctxD.createRadialGradient(ix, iy, 2, ix, iy, ir);
      igD.addColorStop(0, 'rgba(186, 214, 238, 0.35)');
      igD.addColorStop(1, 'rgba(186, 214, 238, 0)');
      ctxD.fillStyle = igD;
      ctxD.beginPath();
      ctxD.arc(ix, iy, ir, 0, Math.PI * 2);
      ctxD.fill();

      const igR = ctxR.createRadialGradient(ix, iy, 2, ix, iy, ir);
      igR.addColorStop(0, 'rgba(26,26,26,0.88)');
      igR.addColorStop(1, 'rgba(26,26,26,0)');
      ctxR.fillStyle = igR;
      ctxR.beginPath();
      ctxR.arc(ix, iy, ir, 0, Math.PI * 2);
      ctxR.fill();
    }
  } else if (isDesert) {
    // Wind-blown golden sand drifts encroaching across highway shoulders
    for (const edge of [0, W]) {
      const sg = ctxD.createLinearGradient(edge === 0 ? 0 : W - 92, 0, edge === 0 ? 92 : W, 0);
      sg.addColorStop(edge === 0 ? 0 : 1, 'rgba(218, 173, 112, 0.84)');
      sg.addColorStop(edge === 0 ? 1 : 0, 'rgba(218, 173, 112, 0)');
      ctxD.fillStyle = sg;
      ctxD.fillRect(edge === 0 ? 0 : W - 92, 0, 92, H);
    }
    for (let i = 0; i < 10; i++) {
      const dx = W * (0.1 + rand() * 0.8);
      const dy = rand() * H;
      const dg = ctxD.createRadialGradient(dx, dy, 4, dx, dy, 65);
      dg.addColorStop(0, 'rgba(214, 169, 108, 0.28)');
      dg.addColorStop(1, 'rgba(214, 169, 108, 0)');
      ctxD.fillStyle = dg;
      ctxD.fillRect(dx - 65, dy - 26, 130, 52);
    }
  }

  // Road shoulders, rumble strips & FIA red/white weathered apex curbs
  if (isRace) {
    const curbW = 40;
    const stripeH = H / 4;
    for (let k = 0; k < 4; k++) {
      const isRed = k % 2 === 0;
      ctxD.fillStyle = isRed ? '#c82323' : '#e8ecf2';
      ctxD.fillRect(0, k * stripeH, curbW, stripeH);
      ctxD.fillRect(W - curbW, k * stripeH, curbW, stripeH);

      // Subtle tire scuff weathering across apex curbs
      ctxD.fillStyle = 'rgba(20, 22, 26, 0.16)';
      ctxD.fillRect(curbW - 10, k * stripeH + 8, 10, stripeH - 16);
      ctxD.fillRect(W - curbW, k * stripeH + 8, 10, stripeH - 16);

      // Raised curb ribbing in bump map
      ctxB.fillStyle = isRed ? '#d8d8d8' : '#b2b2b2';
      ctxB.fillRect(0, k * stripeH + 4, curbW - 2, stripeH - 8);
      ctxB.fillRect(W - curbW + 2, k * stripeH + 4, curbW - 2, stripeH - 8);
    }
    // Crisp white track edge lines inside curbs
    ctxD.fillStyle = '#e8eef5';
    ctxD.fillRect(curbW + 6, 0, 8, H);
    ctxD.fillRect(W - curbW - 14, 0, 8, H);

    // Subtle white racing centerline dashes
    ctxD.fillStyle = 'rgba(235, 240, 248, 0.45)';
    ctxD.fillRect(W * 0.5 - 3, 24, 6, 160);
    ctxD.fillRect(W * 0.5 - 3, 280, 6, 160);
  } else {
    // Crisp highway shoulder lines + rumble strips
    const edgeColor = isNight ? '#e84393' : '#e2e8f0';
    ctxD.fillStyle = edgeColor;
    ctxD.fillRect(36, 0, 9, H);
    ctxD.fillRect(W - 45, 0, 9, H);

    // Rumble strip grooves in bump map outside edge line
    for (let y = 0; y < H; y += 24) {
      ctxB.fillStyle = '#404040';
      ctxB.fillRect(16, y, 16, 10);
      ctxB.fillRect(W - 32, y, 16, 10);
    }

    // Center dashed lane markings (cyan neon in Night City, highway gold elsewhere)
    ctxD.fillStyle = isNight ? '#22d3ee' : '#eab308';
    ctxD.fillRect(W * 0.5 - 5, 20, 10, 175);
    ctxD.fillRect(W * 0.5 - 5, 276, 10, 175);
  }

  return {
    map: finalizeTexture(cDiff, { srgb: true }),
    roughnessMap: finalizeTexture(cRough, { srgb: false }),
    bumpMap: finalizeTexture(cBump, { srgb: false }),
  };
}

function createTerrainPbrSet(envId: DriveEnvironmentId): TerrainPbrSet {
  const S = 512;
  const [cDiff, ctxD] = makeCanvas(S, S);
  const [cRough, ctxR] = makeCanvas(S, S);
  const [cBump, ctxB] = makeCanvas(S, S);
  const rand = seededRand(envId.length * 4099 + envId.charCodeAt(2) * 31);

  if (envId === 'race_circuit') {
    // Multi-layered paddock grass + subtle mowed stripes & organic turf micro-grain
    ctxD.fillStyle = '#3c6e3b';
    ctxD.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 64) {
      ctxD.fillStyle = y % 128 === 0 ? 'rgba(92, 148, 72, 0.22)' : 'rgba(28, 62, 34, 0.16)';
      ctxD.fillRect(0, y, S, 64);
    }
    ctxR.fillStyle = '#d8d8d8';
    ctxR.fillRect(0, 0, S, S);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, S, S);
    for (let i = 0; i < 12000; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const g = Math.floor(78 + rand() * 58);
      const r = Math.floor(42 + rand() * 36);
      const b = Math.floor(34 + rand() * 26);
      ctxD.fillStyle = `rgb(${r},${g},${b})`;
      ctxD.fillRect(x, y, 2, 3);
      const bv = Math.floor(92 + rand() * 84);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(x, y, 2, 2);
    }
  } else if (envId === 'coastal_highway') {
    // Sunlit Mediterranean scrub grass, gravel & warm sandy soil
    ctxD.fillStyle = '#9e8f68';
    ctxD.fillRect(0, 0, S, S);
    ctxR.fillStyle = '#d4d4d4';
    ctxR.fillRect(0, 0, S, S);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, S, S);
    for (let i = 0; i < 11000; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const patch = rand();
      ctxD.fillStyle =
        patch < 0.35
          ? 'rgba(95, 128, 74, 0.45)'
          : patch < 0.7
            ? 'rgba(186, 168, 128, 0.48)'
            : 'rgba(136, 124, 102, 0.42)';
      ctxD.fillRect(x, y, 3 + rand() * 4, 3 + rand() * 4);
      const bv = Math.floor(80 + rand() * 98);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(x, y, 3, 3);
    }
  } else if (envId === 'alpine_snow') {
    // Wind-drifted alpine snow with crystalline specular sparkles & soft drift ridges
    ctxD.fillStyle = '#e5eef7';
    ctxD.fillRect(0, 0, S, S);
    ctxR.fillStyle = '#c0c0c0';
    ctxR.fillRect(0, 0, S, S);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, S, S);

    for (let y = 0; y < S; y += 6) {
      const wave = Math.sin((y / S) * Math.PI * 10) * 14;
      ctxB.fillStyle = wave > 0 ? 'rgba(215,215,215,0.22)' : 'rgba(70,70,70,0.18)';
      ctxB.fillRect(0, y, S, 5);
      ctxD.fillStyle = wave > 0 ? 'rgba(255,255,255,0.22)' : 'rgba(188,208,228,0.24)';
      ctxD.fillRect(0, y, S, 5);
    }
    for (let i = 0; i < 8500; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const sparkle = rand() > 0.92;
      ctxD.fillStyle = sparkle ? '#ffffff' : 'rgba(202, 220, 238, 0.36)';
      ctxD.fillRect(x, y, sparkle ? 2 : 3, sparkle ? 2 : 3);
      if (sparkle) {
        ctxR.fillStyle = '#242424';
        ctxR.fillRect(x, y, 2, 2);
      }
    }
  } else if (envId === 'desert_dunes') {
    // Wind-rippled golden-ochre Saharan sand dunes
    ctxD.fillStyle = '#d4a367';
    ctxD.fillRect(0, 0, S, S);
    ctxR.fillStyle = '#dcdcdc';
    ctxR.fillRect(0, 0, S, S);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, S, S);

    for (let y = 0; y < S; y += 2) {
      for (let x = 0; x < S; x += 8) {
        const rip = Math.sin((y / S) * Math.PI * 28 + Math.sin((x / S) * Math.PI * 4) * 1.4);
        const shade = Math.floor(128 + rip * 54);
        ctxB.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctxB.fillRect(x, y, 8, 2);
        ctxD.fillStyle =
          rip > 0 ? `rgba(246, 212, 152, ${(rip * 0.22).toFixed(2)})` : `rgba(148, 94, 46, ${(-rip * 0.2).toFixed(2)})`;
        ctxD.fillRect(x, y, 8, 2);
      }
    }
    for (let i = 0; i < 7500; i++) {
      const x = rand() * S;
      const y = rand() * S;
      ctxD.fillStyle = rand() > 0.5 ? 'rgba(255,232,190,0.22)' : 'rgba(135,84,38,0.18)';
      ctxD.fillRect(x, y, 2, 2);
    }
  } else {
    // night_neon_city: dark wet urban metro plaza paving with subtle expansion joints & reflections
    ctxD.fillStyle = '#151a28';
    ctxD.fillRect(0, 0, S, S);
    ctxR.fillStyle = '#383838';
    ctxR.fillRect(0, 0, S, S);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, S, S);

    ctxD.strokeStyle = 'rgba(40, 54, 82, 0.55)';
    ctxD.lineWidth = 2;
    ctxB.strokeStyle = '#383838';
    ctxB.lineWidth = 2;
    for (let g = 0; g < S; g += 64) {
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
    for (let i = 0; i < 4000; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const rv = Math.floor(20 + rand() * 88);
      ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
      ctxR.fillRect(x, y, 4, 4);
    }
  }

  return {
    map: finalizeTexture(cDiff, { repeatX: 28, repeatY: 28, srgb: true }),
    roughnessMap: finalizeTexture(cRough, { repeatX: 28, repeatY: 28, srgb: false }),
    bumpMap: finalizeTexture(cBump, { repeatX: 28, repeatY: 28, srgb: false }),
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

  const sky = createSkyscraperTextures();
  const bark = createBarkTextures();
  const cliff = createCliffTextures();
  const gantryRaceBanner = createBannerTexture('#0f172a', '#ef4444', 'ATELIER GP', 'FIA CIRCUIT · SECTOR TIMING');
  const gantryNeonBanner = createBannerTexture('#090d1f', '#22d3ee', 'NEO EXPRESSWAY', 'CYBERNETIC TOLL · 320 KM/H');
  const gantryHighwayBanner = createBannerTexture('#064e3b', '#f59e0b', 'PACIFIC ROUTE 1', 'SCENIC HIGHWAY · NEXT EXIT');
  const brakeBoard300 = createBrakeMarkerTexture('300');
  const brakeBoard200 = createBrakeMarkerTexture('200');
  const brakeBoard100 = createBrakeMarkerTexture('100');

  allTex.push(
    sky.map,
    sky.emissive,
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
    skyscraperMap: sky.map,
    skyscraperEmissive: sky.emissive,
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
 * Custom animated reflective Ocean Water Shader for Coastal Highway:
 * multi-frequency Gerstner wave ripples, Fresnel sky/sun golden-hour reflection,
 * deep turquoise-to-aqua water tint, and animated white shoreline foam near x ~ 195–245!
 */
export function createCoastalOceanWater(): {
  mesh: THREE.Mesh;
  update: (timeSec: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
} {
  const geo = new THREE.PlaneGeometry(4200, 4200, 96, 96);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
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

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float w1 = sin(worldPos.x * 0.055 + uTime * 1.45) * cos(worldPos.z * 0.042 + uTime * 1.15) * 0.28;
        float w2 = sin(worldPos.x * 0.13 - worldPos.z * 0.09 + uTime * 2.2) * 0.11;
        worldPos.y += w1 + w2;
        vWaveH = w1 + w2;
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying float vWaveH;

      void main() {
        // Analytical multi-octave ripple normal
        float nx = cos(vWorldPos.x * 0.09 + uTime * 1.6) * 0.16 +
                   cos(vWorldPos.x * 0.27 - vWorldPos.z * 0.19 + uTime * 2.8) * 0.09 +
                   sin(vWorldPos.x * 0.65 + vWorldPos.z * 0.45 - uTime * 3.5) * 0.045;
        float nz = sin(vWorldPos.z * 0.08 + uTime * 1.35) * 0.16 +
                   sin(vWorldPos.z * 0.24 + vWorldPos.x * 0.21 - uTime * 2.4) * 0.09 +
                   cos(vWorldPos.z * 0.58 - vWorldPos.x * 0.48 + uTime * 3.2) * 0.045;
        vec3 N = normalize(vec3(-nx, 1.0, -nz));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Shallow turquoise near coastline (x ~ 180..320) transitioning to deep Pacific blue
        float shoreDist = clamp((vWorldPos.x - 190.0) / 145.0, 0.0, 1.0);
        vec3 waterBase = mix(uShallowColor, uDeepColor, shoreDist);

        // Schlick Fresnel sky reflection
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 col = mix(waterBase, uSkyColor, clamp(0.18 + fresnel * 0.72, 0.0, 0.92));

        // Crisp sun glitter specular highlight
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 140.0);
        float broadSpec = pow(max(dot(N, H), 0.0), 22.0) * 0.28;
        col += uSunColor * (spec * 2.4 + broadSpec);

        // Animated white surf shoreline foam bands
        float foamZone = 1.0 - smoothstep(182.0, 232.0, vWorldPos.x);
        float foamWave = sin(vWorldPos.x * 0.42 - uTime * 2.8 + sin(vWorldPos.z * 0.06) * 3.2);
        float foamMask = foamZone * smoothstep(0.15, 0.78, foamWave + vWaveH * 1.4);
        col = mix(col, vec3(0.96, 0.98, 1.0), clamp(foamMask * 0.85, 0.0, 0.9));

        // Exponential distance fog matching scene FogExp2
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.94);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(1250, -1.25, 0);
  mesh.renderOrder = 1;

  return {
    mesh,
    update: (timeSec: number) => {
      uniforms.uTime.value = timeSec;
    },
    dispose: () => {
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
  // Race circuit stacked tire barrier
  tireBarrier: THREE.BufferGeometry;
  // Night Neon City skyscraper tower & glowing rooftop trim & curved LED streetlamp
  skyscraperTower: THREE.BufferGeometry;
  skyscraperCrown: THREE.BufferGeometry;
  streetlampPole: THREE.BufferGeometry;
  streetlampHead: THREE.BufferGeometry;
  // Guardrail post + W-beam rail segment
  guardrailPost: THREE.BufferGeometry;
  // Coastal / Alpine jagged boulder / cliff outcrop
  cliffBoulder: THREE.BufferGeometry;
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

  // 7. Highway Steel/Wood Guardrail Section
  const railParts: THREE.BufferGeometry[] = [];
  const postL = new THREE.BoxGeometry(0.18, 1.05, 0.18);
  postL.translate(0, 0.52, -1.6);
  const postR = new THREE.BoxGeometry(0.18, 1.05, 0.18);
  postR.translate(0, 0.52, 1.6);
  const wBeam = new THREE.BoxGeometry(0.14, 0.34, 4.4);
  wBeam.translate(0, 0.72, 0);
  railParts.push(postL, postR, wBeam);
  const guardrailPost = mergeSimpleGeometries(railParts);
  railParts.forEach((g) => g.dispose());

  // 8. Jagged Coastal / Alpine Rock Outcrop
  const cliffBoulder = buildOrganicDisplacedBlob(1.45, 1, 19.7, 0.74);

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
    skyscraperTower,
    skyscraperCrown,
    streetlampPole,
    streetlampHead,
    guardrailPost,
    cliffBoulder,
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
      skyscraperTower.dispose();
      skyscraperCrown.dispose();
      streetlampPole.dispose();
      streetlampHead.dispose();
      guardrailPost.dispose();
      cliffBoulder.dispose();
    },
  };
}
