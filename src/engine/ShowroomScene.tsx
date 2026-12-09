import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  resolveVehicleGlb,
  saveVehicleThumbnail,
  updateGlbVariantPolyCount,
} from '../services/glbStorageService';
import {
  loadGlbBlobAsBuiltVehicle,
  preloadModelDecoders,
  type GlbLoadStage,
} from '../services/ModelLoaderService';
import type {
  BuiltVehicle,
  CurvatureVisualMode,
  DriveCameraMode,
  DriveControlsInput,
  DriveEnvironmentId,
  DriveModeId,
  DriveTelemetry,
  DriveWeatherId,
  ExplodedMicroNode,
  MeshTelemetry,
  PartInspectionInfo,
  ShowroomCameraPreset,
  StudioRigId,
  SubAssemblyKey,
  VehicleSpec,
  ViewMode,
  WireframeSubMode,
  XRayCutawayAxis,
  XRaySubsystem,
  XRayVisualStyle,
} from '../types/vehicle';
import { buildEngineeringRig, type EngineeringRig } from './EngineeringRig';
import {
  applyOfficialPaintToMaterial,
  disposeVehicle,
  getSharedTextures,
  MODE_MATS,
  updateEngineeringShaderUniforms,
} from './materials';
import { SpeedPostShader } from './physics/DriveAAAShaders';
import {
  DriveEnvironmentPMREMManager,
  resolveDriveEnvVisualConfig,
} from './physics/DriveEnvironmentPBR';
import {
  buildDriveEnvironment,
  DriveSimulator,
  type DriveWorldEnvironment,
} from './physics/DriveSimulator';
import { applyVehicleViewMode, buildVehicleModel } from './VehicleFactory';

export interface VehicleLoadedInfo {
  isGlb: boolean;
  loadedVariantId?: string;
  meshTelemetry: MeshTelemetry;
  partInfos: Record<SubAssemblyKey, PartInspectionInfo>;
}

interface ShowroomSceneProps {
  vehicle: VehicleSpec;
  paintIndex: number;
  trimIndex: number;
  glbVersion: number;
  activeVariantId?: string | null;
  viewMode: ViewMode;
  studioRig: StudioRigId;
  cameraPreset: ShowroomCameraPreset;
  cameraPresetSignal: number;
  showcaseLights: boolean;
  shineMode: boolean;
  wireframeSubMode: WireframeSubMode;
  curvatureMode: CurvatureVisualMode;
  showNormals: boolean;
  exploded: boolean;
  explodeAmount: number;
  explodeAutoPlay: boolean;
  explodeZoomLink: boolean;
  showDimensions: boolean;
  selectedPartKey: SubAssemblyKey | null;
  isolatePartKey: SubAssemblyKey | null;
  windTunnel: boolean;
  xrayFilters: Record<XRaySubsystem, boolean>;
  xrayCutaway: number;
  xrayAxis: XRayCutawayAxis;
  xrayStyle: XRayVisualStyle;
  turntable: boolean;
  driving: boolean;
  driveEnvironment: DriveEnvironmentId;
  driveCameraMode: DriveCameraMode;
  driveMode: DriveModeId;
  driveWeather: DriveWeatherId;
  tractionControl: boolean;
  audioEnabled: boolean;
  resetSignal: number;
  driveControlsRef: React.MutableRefObject<DriveControlsInput>;
  onTelemetry: (telemetry: DriveTelemetry) => void;
  onSelectPart: (key: SubAssemblyKey | null) => void;
  onMicroNodeFocus?: (node: ExplodedMicroNode | null, tier: 0 | 1 | 2 | 3) => void;
  onExplodeAmountSync?: (val: number) => void;
  onVehicleLoaded: (info: VehicleLoadedInfo) => void;
  onThumbnailCaptured?: (vehicleId: string, dataUrl: string, isGlb: boolean, paintHex: string) => void;
  onDropGlbFiles: (files: File[]) => void;
}

interface StudioRigPreset {
  bgHex: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  keyPos: [number, number, number];
  rimColor: number;
  rimIntensity: number;
  softboxColor: number;
  softboxIntensity: number;
  floorColor: number;
  floorRoughness: number;
  floorMetalness: number;
  ringColor: number;
  ringOpacity: number;
  contactShadowOpacity: number;
  exposure: number;
  bloomStrength: number;
}

const STUDIO_RIG_PRESETS: Record<StudioRigId, StudioRigPreset> = {
  obsidian: {
    bgHex: 0x0b1018,
    fogDensity: 0.024,
    hemiSky: 0xdbeafe,
    hemiGround: 0x161c28,
    hemiIntensity: 0.78,
    keyColor: 0xfff5e4,
    keyIntensity: 1.85,
    keyPos: [7.5, 11.5, 6.5],
    rimColor: 0x93c5fd,
    rimIntensity: 0.92,
    softboxColor: 0xf8fafc,
    softboxIntensity: 1.65,
    floorColor: 0xcbd5e1,
    floorRoughness: 0.36,
    floorMetalness: 0.28,
    ringColor: 0x38bdf8,
    ringOpacity: 0.36,
    contactShadowOpacity: 0.76,
    exposure: 1.0,
    bloomStrength: 0.25,
  },
  daylight: {
    bgHex: 0xdce4ee,
    fogDensity: 0.014,
    hemiSky: 0xffffff,
    hemiGround: 0xcbd5e1,
    hemiIntensity: 1.22,
    keyColor: 0xfffdf8,
    keyIntensity: 2.0,
    keyPos: [8.5, 13.0, 5.5],
    rimColor: 0xe2e8f0,
    rimIntensity: 0.78,
    softboxColor: 0xffffff,
    softboxIntensity: 1.85,
    floorColor: 0xf1f5f9,
    floorRoughness: 0.64,
    floorMetalness: 0.04,
    ringColor: 0x64748b,
    ringOpacity: 0.28,
    contactShadowOpacity: 0.56,
    exposure: 0.94,
    bloomStrength: 0.12,
  },
  golden_hangar: {
    bgHex: 0x1a151b,
    fogDensity: 0.02,
    hemiSky: 0xfed7aa,
    hemiGround: 0x261d24,
    hemiIntensity: 0.86,
    keyColor: 0xffb870,
    keyIntensity: 2.15,
    keyPos: [10.5, 6.4, 7.2],
    rimColor: 0x7dd3fc,
    rimIntensity: 0.95,
    softboxColor: 0xffedd5,
    softboxIntensity: 1.55,
    floorColor: 0xd6c7ba,
    floorRoughness: 0.4,
    floorMetalness: 0.22,
    ringColor: 0xf97316,
    ringOpacity: 0.42,
    contactShadowOpacity: 0.72,
    exposure: 1.0,
    bloomStrength: 0.25,
  },
};

function buildStudioEnvironmentTexture(rigId: StudioRigId): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  if (rigId === 'daylight') {
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.42, '#e6eef7');
    grad.addColorStop(0.54, '#d3dde8');
    grad.addColorStop(1.0, '#aeb9c7');
  } else if (rigId === 'golden_hangar') {
    grad.addColorStop(0.0, '#10182d');
    grad.addColorStop(0.32, '#2d2438');
    grad.addColorStop(0.49, '#f59e56');
    grad.addColorStop(0.55, '#6b3e2e');
    grad.addColorStop(1.0, '#161215');
  } else {
    grad.addColorStop(0.0, '#0c1322');
    grad.addColorStop(0.44, '#1b263b');
    grad.addColorStop(0.52, '#27344a');
    grad.addColorStop(1.0, '#070a10');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Studio overhead & side softbox light strips for realistic glossy paint reflections
  ctx.save();
  if (rigId === 'daylight') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.fillRect(72, 22, 368, 36);
    ctx.fillStyle = 'rgba(248, 252, 255, 0.85)';
    ctx.fillRect(28, 76, 130, 26);
    ctx.fillRect(354, 76, 130, 26);
  } else if (rigId === 'golden_hangar') {
    // Warm sunlit hangar bay doors + cool ceiling skylights
    const sunGlow = ctx.createRadialGradient(385, 118, 6, 385, 118, 92);
    sunGlow.addColorStop(0, 'rgba(255, 232, 185, 1.0)');
    sunGlow.addColorStop(0.45, 'rgba(255, 160, 82, 0.65)');
    sunGlow.addColorStop(1, 'rgba(255, 160, 82, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(270, 24, 220, 185);
    ctx.fillStyle = 'rgba(255, 228, 196, 0.85)';
    ctx.fillRect(96, 26, 220, 22);
    ctx.fillStyle = 'rgba(125, 211, 252, 0.65)';
    ctx.fillRect(42, 68, 110, 20);
  } else {
    // Obsidian dark studio: razor-sharp white/cyan softbox reflection strips
    ctx.fillStyle = 'rgba(248, 252, 255, 0.95)';
    ctx.fillRect(88, 22, 336, 20);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
    ctx.fillRect(36, 68, 138, 16);
    ctx.fillRect(338, 68, 138, 16);
    ctx.fillStyle = 'rgba(255, 244, 224, 0.62)';
    ctx.fillRect(184, 98, 144, 12);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

class StudioRigPMREMManager {
  private pmrem: THREE.PMREMGenerator;
  private cache = new Map<StudioRigId, { envRT: THREE.WebGLRenderTarget; srcTex: THREE.CanvasTexture }>();

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
  }

  public getEnv(rigId: StudioRigId): THREE.Texture {
    const cached = this.cache.get(rigId);
    if (cached) return cached.envRT.texture;
    const srcTex = buildStudioEnvironmentTexture(rigId);
    const envRT = this.pmrem.fromEquirectangular(srcTex);
    this.cache.set(rigId, { envRT, srcTex });
    return envRT.texture;
  }

  public dispose(): void {
    for (const entry of this.cache.values()) {
      entry.envRT.dispose();
      entry.srcTex.dispose();
    }
    this.cache.clear();
    this.pmrem.dispose();
  }
}

function detectSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const r = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software|Basic Render/i.test(r);
  } catch {
    return false;
  }
}

interface WindTunnelRig {
  group: THREE.Group;
  lines: Array<{
    basePts: THREE.Vector3[];
    geo: THREE.BufferGeometry;
    phase: number;
    speed: number;
    isVortex?: boolean;
    vortexSign?: number;
  }>;
  streaks: {
    geo: THREE.BufferGeometry;
    curves: THREE.CatmullRomCurve3[];
    particles: Array<{
      curveIdx: number;
      offset: number;
      speed: number;
      len: number;
    }>;
  };
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

/**
 * Samples the actual `.glb` or procedural vehicle's 3D bounding profile along Z
 * and builds 32 CatmullRomCurve3-smoothed laminar airflow ribbons + 128 animated
 * velocity-colored particle streaks (cool cyan at front splitter -> amber-red over
 * roofline & rear wing wake) + 4 spinning helical rear wake vortex trails.
 */
function buildWindTunnelRig(built: BuiltVehicle): WindTunnelRig {
  const group = new THREE.Group();
  group.name = 'wind_tunnel_streamlines';

  const spec = built.spec;
  built.root.updateMatrixWorld(true);
  const actualBox = new THREE.Box3();
  for (const item of built.meshMeta) {
    if (item.mesh.userData.internalOnly) continue;
    actualBox.expandByObject(item.mesh);
  }
  const boxSize = new THREE.Vector3();
  if (!actualBox.isEmpty()) {
    actualBox.getSize(boxSize);
  }

  const L = Math.max(spec.dims.length, boxSize.z || spec.dims.length);
  const W = Math.max(spec.dims.width, boxSize.x || spec.dims.width);
  const H = Math.max(spec.dims.height, boxSize.y || spec.dims.height);
  const halfL = L * 0.5;
  const halfW = W * 0.5;

  // Sample real longitudinal upper profile along 24 Z-bins from the vehicle's actual vertices
  const BINS = 24;
  const heightBins = new Float32Array(BINS).fill(0);
  const tmpV = new THREE.Vector3();
  const invRoot = built.root.matrixWorld.clone().invert();
  for (const item of built.meshMeta) {
    if (item.mesh.userData.internalOnly) continue;
    const pos = item.mesh.geometry?.attributes?.position;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 320));
    const meshToRoot = new THREE.Matrix4().multiplyMatrices(invRoot, item.mesh.matrixWorld);
    for (let i = 0; i < pos.count; i += step) {
      tmpV.fromBufferAttribute(pos, i).applyMatrix4(meshToRoot);
      const u = THREE.MathUtils.clamp((halfL - tmpV.z) / Math.max(0.1, L), 0, 0.999);
      const bin = Math.floor(u * BINS);
      if (tmpV.y > heightBins[bin]) {
        heightBins[bin] = tmpV.y;
      }
    }
  }
  // Smooth & fill any empty bins with an aerodynamic fallback envelope
  for (let b = 0; b < BINS; b++) {
    const u = b / (BINS - 1);
    const fallback = Math.sin(u * Math.PI) * H * 0.92;
    if (heightBins[b] < 0.12) {
      heightBins[b] = fallback;
    }
  }
  const sampleProfileHeight = (normZ: number, centerWeight: number): number => {
    if (Math.abs(normZ) > 1.18) return 0;
    const u = THREE.MathUtils.clamp((1.0 - normZ) * 0.5, 0, 1);
    const fIdx = u * (BINS - 1);
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(BINS - 1, i0 + 1);
    const hRaw = THREE.MathUtils.lerp(heightBins[i0], heightBins[i1], fIdx - i0);
    const edgeFade = smoothstep01(1.18, 0.88, Math.abs(normZ));
    return hRaw * edgeFade * (0.58 + centerWeight * 0.48);
  };

  const lines: WindTunnelRig['lines'] = [];
  const curves: THREE.CatmullRomCurve3[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.LineBasicMaterial[] = [];

  // Velocity color ramp: cool cyan (front splitter) -> aqua -> amber -> blazing red (roof crest & wake)
  const cSplitter = new THREE.Color('#38bdf8');
  const cLaminar = new THREE.Color('#22d3ee');
  const cAccel = new THREE.Color('#f59e0b');
  const cWakeRed = new THREE.Color('#ef4444');
  const tmpCol = new THREE.Color();

  const colorForAeroT = (t: number, out: THREE.Color): THREE.Color => {
    if (t < 0.28) return out.copy(cSplitter).lerp(cLaminar, t / 0.28);
    if (t < 0.58) return out.copy(cLaminar).lerp(cAccel, (t - 0.28) / 0.30);
    return out.copy(cAccel).lerp(cWakeRed, Math.min(1, (t - 0.58) / 0.32));
  };

  const xOffsets = [-0.92, -0.62, -0.32, 0, 0.32, 0.62, 0.92];
  const layers = [
    { yScale: 0.16, opacity: 0.52 },
    { yScale: 0.42, opacity: 0.68 },
    { yScale: 0.72, opacity: 0.74 },
    { yScale: 1.04, opacity: 0.54 },
  ];

  let idx = 0;
  for (const layer of layers) {
    for (const xFrac of xOffsets) {
      const ctrlPts: THREE.Vector3[] = [];
      const xBase = xFrac * halfW * 1.14;
      const centerWeight = 1 - Math.min(1, Math.abs(xFrac));
      const CTRL_COUNT = 16;

      for (let i = 0; i < CTRL_COUNT; i++) {
        const t = i / (CTRL_COUNT - 1);
        const z = THREE.MathUtils.lerp(halfL + 2.0, -halfL - 2.8, t);
        const normZ = z / Math.max(0.5, halfL);

        const bodyH = sampleProfileHeight(normZ, centerWeight);
        const sideDeflect =
          Math.abs(normZ) < 1.15 && Math.abs(xFrac) > 0.08
            ? Math.sign(xFrac) * Math.cos(Math.min(1, Math.abs(normZ)) * Math.PI * 0.5) * halfW * 0.24
            : 0;
        const wakeWave =
          normZ < -0.92 ? Math.sin((normZ + 0.92) * 4.5 + idx) * 0.09 * (0.5 + centerWeight * 0.5) : 0;

        const baseY = H * layer.yScale * 0.46;
        const clearance = 0.09 + layer.yScale * 0.16;
        const y = Math.max(0.09, Math.max(baseY, bodyH + clearance) + wakeWave);
        ctrlPts.push(new THREE.Vector3(xBase + sideDeflect, y, z));
      }

      const curve = new THREE.CatmullRomCurve3(ctrlPts);
      curves.push(curve);

      const STREAM_PTS = 48;
      const basePts = curve.getPoints(STREAM_PTS - 1);
      const colors: number[] = [];
      for (let i = 0; i < basePts.length; i++) {
        const t = i / (basePts.length - 1);
        colorForAeroT(t, tmpCol);
        colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
      }

      const geo = new THREE.BufferGeometry().setFromPoints(basePts);
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      const mat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: layer.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      group.add(line);
      geos.push(geo);
      mats.push(mat);
      lines.push({
        basePts,
        geo,
        phase: idx * 0.47,
        speed: 5.4 + (idx % 4) * 0.72,
      });
      idx++;
    }
  }

  // 4 Counter-Rotating Helical Rear Wake Vortices (Upper Wingtip + Lower Diffuser Venturi)
  const vortexConfigs = [
    { side: -1, yBase: 0.14, yRise: H * 0.34, xMult: 0.44, radius: 0.22 },
    { side: 1, yBase: 0.14, yRise: H * 0.34, xMult: 0.44, radius: 0.22 },
    { side: -1, yBase: H * 0.72, yRise: H * 0.16, xMult: 0.86, radius: 0.28 },
    { side: 1, yBase: H * 0.72, yRise: H * 0.16, xMult: 0.86, radius: 0.28 },
  ];
  for (let vIdx = 0; vIdx < vortexConfigs.length; vIdx++) {
    const vc = vortexConfigs[vIdx];
    const basePts: THREE.Vector3[] = [];
    const colors: number[] = [];
    const vortexPts = 48;
    for (let i = 0; i < vortexPts; i++) {
      const t = i / (vortexPts - 1);
      const z = THREE.MathUtils.lerp(halfL + 0.8, -halfL - 3.1, t);
      const inWake = Math.max(0, (t - 0.54) / 0.46);
      const swirlAngle = inWake * Math.PI * 5.2 * vc.side;
      const swirlRadius = inWake * Math.min(vc.radius, W * 0.16);
      const x = vc.side * halfW * (vc.xMult + inWake * 0.2) + Math.cos(swirlAngle) * swirlRadius;
      const y = vc.yBase + inWake * vc.yRise + Math.sin(swirlAngle) * swirlRadius;
      basePts.push(new THREE.Vector3(x, Math.max(0.08, y), z));
      colorForAeroT(0.22 + inWake * 0.78, tmpCol);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
    curves.push(new THREE.CatmullRomCurve3(basePts.filter((_, i) => i % 3 === 0 || i === vortexPts - 1)));
    const geo = new THREE.BufferGeometry().setFromPoints(basePts);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    group.add(line);
    geos.push(geo);
    mats.push(mat);
    lines.push({
      basePts,
      geo,
      phase: vIdx * 1.57,
      speed: 8.2,
      isVortex: true,
      vortexSign: vc.side,
    });
  }

  // 128 Animated High-Velocity Airflow Particle-Trail Ribbons flying along all 32 curves
  const PARTICLE_COUNT = 128;
  const particles: WindTunnelRig['streaks']['particles'] = [];
  const streakPos = new Float32Array(PARTICLE_COUNT * 2 * 3);
  const streakCol = new Float32Array(PARTICLE_COUNT * 2 * 3);
  for (let p = 0; p < PARTICLE_COUNT; p++) {
    particles.push({
      curveIdx: p % curves.length,
      offset: ((p * 0.371) % 1 + 1) % 1,
      speed: 0.34 + (p % 7) * 0.045,
      len: 0.055 + (p % 4) * 0.016,
    });
  }
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
  streakGeo.setAttribute('color', new THREE.BufferAttribute(streakCol, 3));
  const streakMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const streakMesh = new THREE.LineSegments(streakGeo, streakMat);
  streakMesh.renderOrder = 4;
  group.add(streakMesh);
  geos.push(streakGeo);
  mats.push(streakMat);

  const pHead = new THREE.Vector3();
  const pTail = new THREE.Vector3();
  const cHead = new THREE.Color();
  const cTail = new THREE.Color();

  const update = (elapsedSec: number) => {
    for (const sl of lines) {
      const attr = sl.geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < sl.basePts.length; i++) {
        const bp = sl.basePts[i];
        if (sl.isVortex) {
          const t = i / (sl.basePts.length - 1);
          const wake = Math.max(0, (t - 0.50) / 0.50);
          const ang = elapsedSec * sl.speed * (sl.vortexSign || 1) + i * 0.44;
          const r = wake * 0.068;
          attr.setX(i, bp.x + Math.cos(ang) * r);
          attr.setY(i, Math.max(0.08, bp.y + Math.sin(ang) * r));
        } else {
          const wave = Math.sin(elapsedSec * sl.speed - i * 0.34 + sl.phase) * 0.028;
          attr.setY(i, bp.y + wave);
        }
      }
      attr.needsUpdate = true;
    }

    const posArr = streakGeo.attributes.position as THREE.BufferAttribute;
    const colArr = streakGeo.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const curve = curves[pt.curveIdx];
      const tHead = (pt.offset + elapsedSec * pt.speed) % 1;
      const tTail = Math.max(0, tHead - pt.len);
      curve.getPoint(tTail, pTail);
      curve.getPoint(tHead, pHead);

      const vi = i * 2;
      posArr.setXYZ(vi, pTail.x, pTail.y, pTail.z);
      posArr.setXYZ(vi + 1, pHead.x, pHead.y, pHead.z);

      colorForAeroT(tTail, cTail).multiplyScalar(0.45);
      colorForAeroT(tHead, cHead).multiplyScalar(1.35);
      colArr.setXYZ(vi, cTail.r, cTail.g, cTail.b);
      colArr.setXYZ(vi + 1, cHead.r, cHead.g, cHead.b);
    }
    posArr.needsUpdate = true;
    colArr.needsUpdate = true;
  };

  update(0);

  return {
    group,
    lines,
    streaks: { geo: streakGeo, curves, particles },
    update,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function getStageProgressForPart(key: SubAssemblyKey, e: number): number {
  if (key === 'aero' || key === 'body' || key === 'cabin') {
    return smoothstep01(0.0, 0.35, e);
  }
  if (key === 'wheels') {
    return smoothstep01(0.32, 0.70, e);
  }
  return smoothstep01(0.64, 1.0, e);
}

function getTierProgress(tier: 1 | 2 | 3, e: number): number {
  if (tier === 1) return smoothstep01(0.0, 0.36, e);
  if (tier === 2) return smoothstep01(0.30, 0.72, e);
  return smoothstep01(0.64, 1.0, e);
}

function computePresetPose(
  preset: ShowroomCameraPreset,
  spec: VehicleSpec,
  isMoto: boolean
): { pos: THREE.Vector3; target: THREE.Vector3 } {
  const L = spec.dims.length;
  const W = spec.dims.width;
  const H = spec.dims.height;
  const s = isMoto ? 0.62 : 1.0;

  switch (preset) {
    case 'side':
      return {
        pos: new THREE.Vector3(Math.max(3.6, L * 1.28) * s + (isMoto ? 1.1 : 0), H * 0.68 + 0.35, 0.08),
        target: new THREE.Vector3(0, H * 0.45, 0),
      };
    case 'rear':
      return {
        pos: new THREE.Vector3(-W * 1.65 - 1.2 * s, H * 0.92 + 0.45, -L * 0.98 - 1.25 * s),
        target: new THREE.Vector3(0, H * 0.44, -L * 0.12),
      };
    case 'top':
      return {
        pos: new THREE.Vector3(0.35, Math.max(4.8, L * 1.48) * s + (isMoto ? 1.0 : 0), 1.05),
        target: new THREE.Vector3(0, H * 0.32, 0),
      };
    case 'wheel': {
      const fx = isMoto ? 0.14 : W * 0.46;
      const fz = L * 0.30;
      return {
        pos: new THREE.Vector3(fx + (isMoto ? 1.35 : 1.55), 0.56, fz + 0.72),
        target: new THREE.Vector3(fx * 0.85, 0.38, fz),
      };
    }
    case 'front34':
    default:
      return isMoto
        ? { pos: new THREE.Vector3(2.85, 1.32, 3.05), target: new THREE.Vector3(0, 0.58, 0) }
        : { pos: new THREE.Vector3(4.85, 2.05, 5.25), target: new THREE.Vector3(0, 0.72, 0) };
  }
}

export const ShowroomScene: React.FC<ShowroomSceneProps> = ({
  vehicle,
  paintIndex,
  trimIndex,
  glbVersion,
  activeVariantId,
  viewMode,
  studioRig,
  cameraPreset,
  cameraPresetSignal,
  showcaseLights,
  shineMode,
  wireframeSubMode,
  curvatureMode,
  showNormals,
  exploded,
  explodeAmount,
  explodeAutoPlay,
  explodeZoomLink,
  showDimensions,
  selectedPartKey,
  isolatePartKey,
  windTunnel,
  xrayFilters,
  xrayCutaway,
  xrayAxis,
  xrayStyle,
  turntable,
  driving,
  driveEnvironment,
  driveCameraMode,
  driveMode,
  driveWeather,
  tractionControl,
  audioEnabled,
  resetSignal,
  driveControlsRef,
  onTelemetry,
  onSelectPart,
  onMicroNodeFocus,
  onExplodeAmountSync,
  onVehicleLoaded,
  onThumbnailCaptured,
  onDropGlbFiles,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const dimOverlayRef = useRef<HTMLDivElement | null>(null);
  const [dragHover, setDragHover] = useState(false);
  const [glbLoadStage, setGlbLoadStage] = useState<GlbLoadStage | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const ssaoPassRef = useRef<SSAOPass | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);
  const speedPassRef = useRef<ShaderPass | null>(null);
  const cubeCamRef = useRef<THREE.CubeCamera | null>(null);
  const cubeRtRef = useRef<THREE.WebGLCubeRenderTarget | null>(null);
  const probePmremRef = useRef<THREE.PMREMGenerator | null>(null);
  const probeEnvRtRef = useRef<THREE.WebGLRenderTarget | null>(null);
  const driveProbeFrameRef = useRef<number>(3);
  const speedIntensityRef = useRef<number>(0);
  const studioPmremRef = useRef<StudioRigPMREMManager | null>(null);
  const drivePmremRef = useRef<DriveEnvironmentPMREMManager | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const builtRef = useRef<BuiltVehicle | null>(null);
  const windRigRef = useRef<WindTunnelRig | null>(null);
  const engRigRef = useRef<EngineeringRig | null>(null);
  const studioGroupRef = useRef<THREE.Group | null>(null);
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const contactShadowMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const softboxesRef = useRef<THREE.Group | null>(null);
  const topSoftLightRef = useRef<THREE.RectAreaLight | null>(null);
  const showcaseLightRigRef = useRef<THREE.Group | null>(null);
  const driveWorldRef = useRef<DriveWorldEnvironment | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const driveSimRef = useRef<DriveSimulator>(new DriveSimulator());
  const isSoftGlRef = useRef<boolean>(false);
  const hoveredPartRef = useRef<SubAssemblyKey | null>(null);
  const pinnedMicroIdRef = useRef<string | null>(null);
  const lastUserInteractRef = useRef<number>(0);
  const xrayClipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0));

  const propsRef = useRef({
    vehicle,
    paintIndex,
    trimIndex,
    viewMode,
    studioRig,
    showcaseLights,
    shineMode,
    wireframeSubMode,
    curvatureMode,
    showNormals,
    exploded,
    explodeAmount,
    explodeAutoPlay,
    explodeZoomLink,
    showDimensions,
    selectedPartKey,
    isolatePartKey,
    windTunnel,
    xrayFilters,
    xrayCutaway,
    xrayAxis,
    xrayStyle,
    turntable,
    driving,
    driveEnvironment,
    driveCameraMode,
    driveMode,
    driveWeather,
    tractionControl,
    audioEnabled,
  });
  propsRef.current = {
    vehicle,
    paintIndex,
    trimIndex,
    viewMode,
    studioRig,
    showcaseLights,
    shineMode,
    wireframeSubMode,
    curvatureMode,
    showNormals,
    exploded,
    explodeAmount,
    explodeAutoPlay,
    explodeZoomLink,
    showDimensions,
    selectedPartKey,
    isolatePartKey,
    windTunnel,
    xrayFilters,
    xrayCutaway,
    xrayAxis,
    xrayStyle,
    turntable,
    driving,
    driveEnvironment,
    driveCameraMode,
    driveMode,
    driveWeather,
    tractionControl,
    audioEnabled,
  };

  const onTelemetryRef = useRef(onTelemetry);
  onTelemetryRef.current = onTelemetry;
  const onSelectPartRef = useRef(onSelectPart);
  onSelectPartRef.current = onSelectPart;
  const onMicroNodeFocusRef = useRef(onMicroNodeFocus);
  onMicroNodeFocusRef.current = onMicroNodeFocus;
  const onExplodeSyncRef = useRef(onExplodeAmountSync);
  onExplodeSyncRef.current = onExplodeAmountSync;
  const onVehicleLoadedRef = useRef(onVehicleLoaded);
  onVehicleLoadedRef.current = onVehicleLoaded;
  const onThumbnailCapturedRef = useRef(onThumbnailCaptured);
  onThumbnailCapturedRef.current = onThumbnailCaptured;

  const camTransitionRef = useRef({
    active: false,
    startPos: new THREE.Vector3(4.85, 2.05, 5.25),
    endPos: new THREE.Vector3(4.85, 2.05, 5.25),
    startTarget: new THREE.Vector3(0, 0.72, 0),
    endTarget: new THREE.Vector3(0, 0.72, 0),
    startTime: 0,
    durationSec: 0.62,
  });
  const explodeProgressRef = useRef(0);
  const labelNodesRef = useRef<
    Array<{
      key: SubAssemblyKey;
      offset: [number, number, number];
      baseCenter: [number, number, number];
      line: SVGLineElement;
      dot: SVGCircleElement;
      btn: HTMLButtonElement;
    }>
  >([]);
  const microLabelPoolRef = useRef<
    Array<{
      line: SVGLineElement;
      dot: SVGCircleElement;
      btn: HTMLButtonElement;
      boundNode: ExplodedMicroNode | null;
    }>
  >([]);
  const dimBadgesRef = useRef<
    Array<{
      anchor: THREE.Vector3;
      el: HTMLDivElement;
    }>
  >([]);

  const startCameraTween = (
    endPos: THREE.Vector3,
    endTarget: THREE.Vector3,
    durationSec = 0.62
  ) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    camTransitionRef.current.startPos.copy(camera.position);
    camTransitionRef.current.endPos.copy(endPos);
    camTransitionRef.current.startTarget.copy(controls.target);
    camTransitionRef.current.endTarget.copy(endTarget);
    camTransitionRef.current.startTime = performance.now();
    camTransitionRef.current.durationSec = durationSec;
    camTransitionRef.current.active = true;
    lastUserInteractRef.current = performance.now();
  };

  const frameCamera = (isMoto: boolean, preset: ShowroomCameraPreset = 'front34') => {
    const controls = controlsRef.current;
    if (controls) {
      controls.minDistance = isMoto ? 1.15 : 1.75;
      controls.maxDistance = isMoto ? 9.5 : 15.5;
    }
    const pose = computePresetPose(preset, propsRef.current.vehicle, isMoto);
    startCameraTween(pose.pos, pose.target, 0.62);
  };

  const focusCameraOnObject = (obj: THREE.Object3D, minDist = 1.85) => {
    const camera = cameraRef.current;
    if (!camera) return;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;

    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    const dir = camera.position.clone().sub(center);
    if (dir.lengthSq() < 0.01) dir.set(1, 0.45, 1);
    dir.normalize();
    const dist = Math.max(minDist, size.length() * 1.7);

    const dest = center.clone().addScaledVector(dir, dist);
    dest.y = Math.max(0.42, dest.y);
    startCameraTween(dest, center, 0.58);
  };

  const focusCameraOnPart = (partKey: SubAssemblyKey) => {
    const built = builtRef.current;
    if (!built) return;
    const group = built.parts[partKey];
    if (!group) return;
    focusCameraOnObject(group, 2.0);
  };

  const applyBloomForShineMode = (shineOn: boolean) => {
    const bloom = bloomPassRef.current;
    if (!bloom) return;
    if (shineOn) {
      // Shine ON: High-gloss studio & cinematic specular/emissive bloom
      bloom.threshold = 0.90;
      bloom.strength = 0.42;
      bloom.radius = 0.45;
    } else {
      // Unshine: Glare-free satin CAD & track mode (only strong emissives glow subtly)
      bloom.threshold = 1.35;
      bloom.strength = 0.12;
      bloom.radius = 0.35;
    }
  };

  const applyShineModeToBuilt = (built: BuiltVehicle, shineOn: boolean) => {
    const targetClearcoat = shineOn ? 1.0 : 0.15;
    const targetClearcoatRoughness = shineOn ? 0.08 : 0.48;
    const targetEnvIntensity = shineOn ? 1.45 : 0.55;

    const visited = new Set<THREE.Material>();
    const updateExteriorMat = (m: THREE.Material) => {
      if (visited.has(m)) return;
      visited.add(m);
      if (m instanceof THREE.MeshPhysicalMaterial) {
        if (m.transparent && m.opacity < 0.7) {
          m.envMapIntensity = shineOn ? 1.3 : 0.65;
          return;
        }
        m.clearcoat = targetClearcoat;
        m.clearcoatRoughness = targetClearcoatRoughness;
        m.envMapIntensity = targetEnvIntensity;
        m.needsUpdate = true;
      } else if (m instanceof THREE.MeshStandardMaterial) {
        if (m.emissiveIntensity >= 1.2) return;
        m.envMapIntensity = targetEnvIntensity;
        if (!shineOn && m.roughness < 0.32) {
          m.roughness = 0.42;
        }
        m.needsUpdate = true;
      }
    };

    for (const pm of built.paintMaterials) {
      updateExteriorMat(pm);
    }

    // For imported .glb vehicles, also modulate exterior shell materials dynamically
    if (built.isGlb) {
      for (const entry of built.meshMeta) {
        if (entry.partKey !== 'body' && entry.partKey !== 'aero' && entry.partKey !== 'cabin') continue;
        const mats = Array.isArray(entry.origMat) ? entry.origMat : [entry.origMat];
        for (const mat of mats) {
          const nameLow = (mat.name || '').toLowerCase();
          if (/tire|tyre|rubber|interior|seat|carpet|dash|glass|window|windshield|light|lamp/i.test(nameLow)) {
            continue;
          }
          updateExteriorMat(mat);
        }
      }
    }
  };

  const applyPaintToBuilt = (built: BuiltVehicle, pIdx: number) => {
    const p = built.spec.paints[pIdx] || built.spec.paints[0];
    if (!p) return;
    const carbonTex = getSharedTextures().carbon;
    for (const mat of built.paintMaterials) {
      applyOfficialPaintToMaterial(mat, p, carbonTex);
    }
    applyShineModeToBuilt(built, propsRef.current.shineMode);
  };

  const applyStudioRigLighting = (rigId: StudioRigId) => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    const hemi = hemiLightRef.current;
    const key = keyLightRef.current;
    const rim = rimLightRef.current;
    const pmremMgr = studioPmremRef.current;
    const floorMat = floorMatRef.current;
    const ringMat = ringMatRef.current;
    const shadowMat = contactShadowMatRef.current;
    const topSoft = topSoftLightRef.current;
    if (!scene || !hemi || !key) return;

    const cfg = STUDIO_RIG_PRESETS[rigId];
    scene.background = new THREE.Color(cfg.bgHex);
    scene.fog = new THREE.FogExp2(cfg.bgHex, cfg.fogDensity);
    if (pmremMgr) {
      scene.environment = pmremMgr.getEnv(rigId);
    }
    hemi.color.setHex(cfg.hemiSky);
    hemi.groundColor.setHex(cfg.hemiGround);
    hemi.intensity = cfg.hemiIntensity;
    key.color.setHex(cfg.keyColor);
    key.intensity = cfg.keyIntensity;
    key.position.set(cfg.keyPos[0], cfg.keyPos[1], cfg.keyPos[2]);
    key.target.position.set(0, 0, 0);
    if (rim) {
      rim.color.setHex(cfg.rimColor);
      rim.intensity = cfg.rimIntensity;
    }
    if (topSoft) {
      topSoft.color.setHex(cfg.softboxColor);
      topSoft.intensity = cfg.softboxIntensity;
    }
    if (floorMat) {
      floorMat.color.setHex(cfg.floorColor);
      floorMat.roughness = cfg.floorRoughness;
      floorMat.metalness = cfg.floorMetalness;
      floorMat.needsUpdate = true;
    }
    if (ringMat) {
      ringMat.color.setHex(cfg.ringColor);
      ringMat.opacity = cfg.ringOpacity;
    }
    if (shadowMat) {
      shadowMat.opacity = cfg.contactShadowOpacity;
    }
    if (renderer) {
      renderer.toneMappingExposure = cfg.exposure;
      renderer.shadowMap.needsUpdate = true;
    }
    applyBloomForShineMode(propsRef.current.shineMode);
  };

  const applyDriveEnvironmentLighting = (
    envId: DriveEnvironmentId,
    weather: DriveWeatherId
  ) => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    const hemi = hemiLightRef.current;
    const key = keyLightRef.current;
    const rim = rimLightRef.current;
    const pmremMgr = drivePmremRef.current;
    if (!scene || !hemi || !key) return;

    const vis = resolveDriveEnvVisualConfig(envId, weather);
    if (pmremMgr) {
      const entry = pmremMgr.getEnvEntry(envId, weather);
      scene.environment = entry.envRT.texture;
      scene.background = entry.skyTexture;
    } else {
      scene.background = new THREE.Color(vis.fogHex);
    }
    scene.fog = new THREE.FogExp2(vis.fogHex, vis.fogDensity);
    hemi.color.setHex(vis.hemiSky);
    hemi.groundColor.setHex(vis.hemiGround);
    hemi.intensity = vis.hemiIntensity;
    key.color.setHex(vis.dirLightColor);
    key.intensity = vis.dirLightIntensity;
    if (rim) {
      rim.intensity = vis.hasNeonHorizon ? 0.42 : 0.18;
      rim.color.setHex(vis.hasNeonHorizon ? 0x38bdf8 : vis.hemiSky);
    }
    if (renderer) {
      renderer.toneMappingExposure = Math.max(1.08, vis.exposure);
    }
    driveProbeFrameRef.current = 3;
    applyBloomForShineMode(propsRef.current.shineMode);
  };

  const rebuildExplodeLabels = (built: BuiltVehicle) => {
    const svg = svgRef.current;
    const labels = labelsRef.current;
    if (!svg || !labels) return;
    svg.innerHTML = '';
    labels.innerHTML = '';
    labelNodesRef.current = [];
    microLabelPoolRef.current = [];

    for (const def of built.subDefs) {
      if (built.parts[def.key].children.length === 0) continue;

      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('stroke', 'rgba(249, 115, 22, 0.72)');
      line.setAttribute('stroke-width', '1.25');
      svg.appendChild(line);

      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', '3.2');
      dot.setAttribute('fill', '#f97316');
      svg.appendChild(dot);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-0.5 rounded-lg bg-[#0d1119]/95 border border-orange-500/50 hover:border-orange-300 hover:bg-orange-500/20 text-[11px] font-medium tracking-wide text-slate-100 whitespace-nowrap shadow-lg cursor-pointer transition-colors';
      btn.textContent = def.label;
      btn.style.opacity = '0';
      btn.style.pointerEvents = 'none';
      btn.onclick = (ev) => {
        ev.stopPropagation();
        pinnedMicroIdRef.current = null;
        onSelectPartRef.current(def.key);
        focusCameraOnPart(def.key);
      };
      labels.appendChild(btn);

      labelNodesRef.current.push({
        key: def.key,
        offset: def.offset,
        baseCenter: def.baseCenter || [0, built.isMoto ? 0.55 : 0.65, 0],
        line,
        dot,
        btn,
      });
    }

    // Pool of 6 proximity-filtered micro-component leader-line callouts for Tier 2 & Tier 3
    for (let i = 0; i < 6; i++) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('stroke', 'rgba(56, 189, 248, 0.78)');
      line.setAttribute('stroke-width', '1.1');
      line.setAttribute('stroke-dasharray', '3 2');
      line.setAttribute('opacity', '0');
      svg.appendChild(line);

      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', '2.8');
      dot.setAttribute('fill', '#38bdf8');
      dot.setAttribute('opacity', '0');
      svg.appendChild(dot);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-md bg-[#0a1220]/95 border border-sky-400/55 hover:border-sky-200 hover:bg-sky-500/20 text-[10px] font-semibold tracking-wide text-sky-100 whitespace-nowrap shadow-lg cursor-pointer transition-colors';
      btn.style.opacity = '0';
      btn.style.pointerEvents = 'none';
      const poolEntry: {
        line: SVGLineElement;
        dot: SVGCircleElement;
        btn: HTMLButtonElement;
        boundNode: ExplodedMicroNode | null;
      } = { line, dot, btn, boundNode: null };
      btn.onclick = (ev) => {
        ev.stopPropagation();
        if (!poolEntry.boundNode) return;
        pinnedMicroIdRef.current = poolEntry.boundNode.id;
        onMicroNodeFocusRef.current?.(poolEntry.boundNode, 3);
        focusCameraOnObject(poolEntry.boundNode.object, 1.45);
      };
      labels.appendChild(btn);
      microLabelPoolRef.current.push(poolEntry);
    }
  };

  const rebuildWindTunnelForVehicle = (scene: THREE.Scene, built: BuiltVehicle) => {
    if (windRigRef.current) {
      scene.remove(windRigRef.current.group);
      windRigRef.current.dispose();
      windRigRef.current = null;
    }
    const rig = buildWindTunnelRig(built);
    rig.group.visible =
      !propsRef.current.driving &&
      propsRef.current.viewMode === 'wireframe' &&
      (propsRef.current.wireframeSubMode === 'aero' || propsRef.current.windTunnel);
    scene.add(rig.group);
    windRigRef.current = rig;
  };

  const rebuildEngineeringRigForVehicle = (scene: THREE.Scene, spec: VehicleSpec) => {
    if (engRigRef.current) {
      scene.remove(engRigRef.current.group);
      engRigRef.current.dispose();
      engRigRef.current = null;
    }
    const rig = buildEngineeringRig(spec);
    scene.add(rig.group);
    engRigRef.current = rig;

    const dimContainer = dimOverlayRef.current;
    if (dimContainer) {
      dimContainer.innerHTML = '';
      dimBadgesRef.current = [];
      for (const da of rig.dimensionAnchors) {
        const el = document.createElement('div');
        el.className =
          'absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-md bg-[#0a101b]/95 border border-sky-400/50 text-[10px] font-mono-num text-sky-200 whitespace-nowrap shadow-md pointer-events-none';
        el.innerHTML = `<span class="text-slate-400 mr-1">${da.label}</span><span class="font-bold text-white">${da.valueText}</span>`;
        el.style.opacity = '0';
        dimContainer.appendChild(el);
        dimBadgesRef.current.push({ anchor: da.anchor, el });
      }
    }
  };

  // 1. Initialize WebGLRenderer, Selective Bloom, Studio Rigs, Lights, Controls & Render Loop
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoft = detectSoftwareWebGL();
    isSoftGlRef.current = isSoft;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(STUDIO_RIG_PRESETS.obsidian.bgHex);
    scene.fog = new THREE.FogExp2(STUDIO_RIG_PRESETS.obsidian.bgHex, STUDIO_RIG_PRESETS.obsidian.fogDensity);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      500
    );
    camera.position.set(4.85, 2.05, 5.25);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoft,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoft ? 1 : 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = !isSoft;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // AAA Post-Processing Pipeline: RenderPass -> SSAOPass (Drive Mode) -> UnrealBloomPass -> SpeedPostShader -> OutputPass
    let composer: EffectComposer | null = null;
    let ssaoPass: SSAOPass | null = null;
    let speedPass: ShaderPass | null = null;
    if (!isSoft) {
      const initW = container.clientWidth;
      const initH = Math.max(1, container.clientHeight);
      composer = new EffectComposer(renderer);
      const renderPass = new RenderPass(scene, camera);

      ssaoPass = new SSAOPass(scene, camera, initW, initH);
      ssaoPass.kernelRadius = 8;
      ssaoPass.minDistance = 0.002;
      ssaoPass.maxDistance = 0.06;
      ssaoPass.enabled = propsRef.current.driving;

      const initShine = propsRef.current.shineMode;
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(initW, initH),
        initShine ? 0.42 : 0.12,
        initShine ? 0.45 : 0.35,
        initShine ? 0.90 : 1.35
      );

      speedPass = new ShaderPass(SpeedPostShader);
      speedPass.enabled = propsRef.current.driving;

      const outputPass = new OutputPass();
      composer.addPass(renderPass);
      composer.addPass(ssaoPass);
      composer.addPass(bloomPass);
      composer.addPass(speedPass);
      composer.addPass(outputPass);
      composerRef.current = composer;
      ssaoPassRef.current = ssaoPass;
      bloomPassRef.current = bloomPass;
      speedPassRef.current = speedPass;
    }

    // Throttled 256x256 Real-Time CubeCamera Reflection Probe for Drive Mode PBR paint & glass
    let cubeRT: THREE.WebGLCubeRenderTarget | null = null;
    let cubeCamera: THREE.CubeCamera | null = null;
    let probePmrem: THREE.PMREMGenerator | null = null;
    if (!isSoft) {
      cubeRT = new THREE.WebGLCubeRenderTarget(256, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        type: THREE.HalfFloatType,
      });
      cubeCamera = new THREE.CubeCamera(0.5, 480, cubeRT);
      scene.add(cubeCamera);
      probePmrem = new THREE.PMREMGenerator(renderer);
      probePmrem.compileCubemapShader();
      cubeRtRef.current = cubeRT;
      cubeCamRef.current = cubeCamera;
      probePmremRef.current = probePmrem;
    }

    // Preload singleton DRACOLoader, MeshoptDecoder, and KTX2Loader once at startup
    preloadModelDecoders(renderer);

    const studioPmrem = new StudioRigPMREMManager(renderer);
    studioPmremRef.current = studioPmrem;
    scene.environment = studioPmrem.getEnv(propsRef.current.studioRig);

    const drivePmrem = new DriveEnvironmentPMREMManager(renderer);
    drivePmremRef.current = drivePmrem;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 1.75;
    controls.maxDistance = 15.5;
    controls.target.set(0, 0.72, 0);
    controls.autoRotate = propsRef.current.turntable && !isSoft;
    controls.autoRotateSpeed = 0.65;
    controls.addEventListener('start', () => {
      camTransitionRef.current.active = false;
      lastUserInteractRef.current = performance.now();
      controls.autoRotate = false;
    });
    controlsRef.current = controls;

    // 3-Point Studio Lighting + RectAreaLight Softboxes (4096x4096 hardware PCFSoftShadowMap)
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x161c28, 0.86);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const key = new THREE.DirectionalLight(0xfff5e4, 2.2);
    key.position.set(7.5, 11.5, 6.5);
    key.castShadow = !isSoft;
    key.shadow.mapSize.set(isSoft ? 2048 : 4096, isSoft ? 2048 : 4096);
    key.shadow.camera.left = -6.5;
    key.shadow.camera.right = 6.5;
    key.shadow.camera.top = 6.5;
    key.shadow.camera.bottom = -6.5;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 36;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.028;
    key.shadow.radius = 2.5;
    scene.add(key);
    scene.add(key.target);
    keyLightRef.current = key;

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.92);
    rim.position.set(-7.5, 6.0, -7.0);
    scene.add(rim);
    rimLightRef.current = rim;

    const softboxes = new THREE.Group();
    if (!isSoft) {
      RectAreaLightUniformsLib.init();
      const topSoft = new THREE.RectAreaLight(0xf8fafc, 1.65, 8.2, 4.6);
      topSoft.position.set(0, 5.4, 0);
      topSoft.lookAt(0, 0, 0);
      softboxes.add(topSoft);
      topSoftLightRef.current = topSoft;
    }
    scene.add(softboxes);
    softboxesRef.current = softboxes;

    // Showcase Light Rig (no oversized bumper-washing point lights; LED emissive cores drive Lights ON cleanly)
    const showcaseLightRig = new THREE.Group();
    showcaseLightRig.visible = propsRef.current.showcaseLights && !propsRef.current.driving;
    scene.add(showcaseLightRig);
    showcaseLightRigRef.current = showcaseLightRig;

    // Studio Showroom Floor + Concentric Turntable Rings + Soft Contact Shadow
    const tex = getSharedTextures();
    const studioGroup = new THREE.Group();
    const floorGeo = new THREE.CircleGeometry(38, 64);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: tex.studioFloor,
      color: STUDIO_RIG_PRESETS.obsidian.floorColor,
      roughness: STUDIO_RIG_PRESETS.obsidian.floorRoughness,
      metalness: STUDIO_RIG_PRESETS.obsidian.floorMetalness,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    studioGroup.add(floorMesh);
    floorMatRef.current = floorMat;

    const ringOuterGeo = new THREE.RingGeometry(3.32, 3.38, 96);
    ringOuterGeo.rotateX(-Math.PI / 2);
    const ringInnerGeo = new THREE.RingGeometry(2.58, 2.61, 96);
    ringInnerGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: STUDIO_RIG_PRESETS.obsidian.ringColor,
      transparent: true,
      opacity: STUDIO_RIG_PRESETS.obsidian.ringOpacity,
      depthWrite: false,
    });
    const ringOuter = new THREE.Mesh(ringOuterGeo, ringMat);
    ringOuter.position.y = 0.005;
    const ringInner = new THREE.Mesh(ringInnerGeo, ringMat);
    ringInner.position.y = 0.005;
    studioGroup.add(ringOuter, ringInner);
    ringMatRef.current = ringMat;

    const shadowPlaneGeo = new THREE.PlaneGeometry(5.6, 5.6);
    shadowPlaneGeo.rotateX(-Math.PI / 2);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: tex.contactShadow,
      transparent: true,
      opacity: STUDIO_RIG_PRESETS.obsidian.contactShadowOpacity,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    contactShadow.position.y = 0.008;
    studioGroup.add(contactShadow);
    contactShadowMatRef.current = shadowPlaneMat;
    scene.add(studioGroup);
    studioGroupRef.current = studioGroup;

    // 5-World Streaming Driving Environment (with planar Reflector on hardware WebGL)
    const driveWorld = buildDriveEnvironment(propsRef.current.driveEnvironment, isSoft);
    driveWorld.setWeather(propsRef.current.driveWeather);
    scene.add(driveWorld.group);
    driveWorldRef.current = driveWorld;

    applyStudioRigLighting(propsRef.current.studioRig);

    // Raycast Part Picking + Hover Highlight + Orbit Drive Cam Drag
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let isOrbitDragging = false;
    let lastDragX = 0;
    let lastDragY = 0;
    let lastHoverRaycast = 0;

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
      if (propsRef.current.driving && propsRef.current.driveCameraMode === 'orbit') {
        isOrbitDragging = true;
        lastDragX = ev.clientX;
        lastDragY = ev.clientY;
      }
    };
    const onPointerMove = (ev: PointerEvent) => {
      const p = propsRef.current;
      if (p.driving) {
        if (isOrbitDragging && p.driveCameraMode === 'orbit') {
          const dx = ev.clientX - lastDragX;
          const dy = ev.clientY - lastDragY;
          lastDragX = ev.clientX;
          lastDragY = ev.clientY;
          driveSimRef.current.addOrbitDelta(dx, dy);
        }
        return;
      }

      if (!p.exploded || p.viewMode !== 'showcase') {
        if (hoveredPartRef.current !== null) {
          hoveredPartRef.current = null;
          renderer.domElement.style.cursor = 'grab';
        }
        return;
      }

      const now = performance.now();
      if (now - lastHoverRaycast < 42) return;
      lastHoverRaycast = now;

      const built = builtRef.current;
      if (!built) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(built.root.children, true);
      const hitMesh = hits.find(
        (h) => (h.object as THREE.Mesh).isMesh && h.object.visible && h.object.userData.partKey
      );
      const nextHover = hitMesh ? (hitMesh.object.userData.partKey as SubAssemblyKey) : null;
      if (nextHover !== hoveredPartRef.current) {
        hoveredPartRef.current = nextHover;
        renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab';
        applyVehicleViewMode(built, p.viewMode, {
          xrayFilters: p.xrayFilters,
          xrayStyle: p.xrayStyle,
          wireframeSubMode: p.wireframeSubMode,
          lightsOn: p.showcaseLights,
          isolatePartKey: p.isolatePartKey,
          hoveredPartKey: nextHover,
          explodeAmount: explodeProgressRef.current,
        });
      }
    };
    const onPointerUp = (ev: PointerEvent) => {
      isOrbitDragging = false;
      if (propsRef.current.driving || !propsRef.current.exploded) return;
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
      const built = builtRef.current;
      if (!built) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(built.root.children, true);
      const hitMesh = hits.find(
        (h) => (h.object as THREE.Mesh).isMesh && h.object.visible && h.object.userData.partKey
      );
      if (hitMesh) {
        const microId = hitMesh.object.userData.microId as string | undefined;
        if (microId) {
          const mn = built.microNodes.find((n) => n.id === microId);
          if (mn) {
            pinnedMicroIdRef.current = mn.id;
            onMicroNodeFocusRef.current?.(mn, mn.tier);
            focusCameraOnObject(mn.object, 1.5);
            return;
          }
        }
        pinnedMicroIdRef.current = null;
        const pk = hitMesh.object.userData.partKey as SubAssemblyKey;
        onSelectPartRef.current(pk);
        focusCameraOnPart(pk);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composerRef.current) {
        composerRef.current.setSize(w, h);
      }
      if (ssaoPassRef.current) {
        ssaoPassRef.current.setSize(w, h);
      }
    };
    window.addEventListener('resize', handleResize);

    // 60 FPS Render Loop
    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let lastTime = performance.now();
    let lastTelemetryPush = 0;
    let lastAutoSyncPush = 0;
    let lastMicroFocusPush = 0;
    let lastReportedMicroId: string | null = null;
    let lastReportedTier: 0 | 1 | 2 | 3 = 0;
    let elapsedSec = 0;
    let autoPlayDir = 1;
    let autoPlayPause = 0;
    const anchorVec = new THREE.Vector3();
    const dimVec = new THREE.Vector3();
    const microWorldPos = new THREE.Vector3();
    const clipNormalVec = new THREE.Vector3(-1, 0, 0);

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext();
      if (gl && typeof (gl as WebGL2RenderingContext).fenceSync === 'function') {
        const gl2 = gl as WebGL2RenderingContext;
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : gl2.SIGNALED;
          if (status === gl2.UNSIGNALED) {
            timerId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl2.deleteSync(sync);
            timerId = window.setTimeout(cb, 75);
          }
        };
        timerId = window.setTimeout(poll, 5);
      } else {
        timerId = window.setTimeout(cb, 75);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsedSec += dt;

      const p = propsRef.current;
      const built = builtRef.current;

      if (p.driving && built && driveWorldRef.current) {
        if (engRigRef.current) engRigRef.current.group.visible = false;
        for (const db of dimBadgesRef.current) db.el.style.opacity = '0';
        for (const ml of microLabelPoolRef.current) {
          ml.btn.style.opacity = '0';
          ml.btn.style.pointerEvents = 'none';
          ml.line.setAttribute('opacity', '0');
          ml.dot.setAttribute('opacity', '0');
        }

        const tel = driveSimRef.current.step(
          dt,
          built,
          p.trimIndex,
          driveControlsRef.current,
          driveWorldRef.current,
          camera,
          key,
          {
            cameraMode: p.driveCameraMode,
            driveMode: p.driveMode,
            weather: p.driveWeather,
            tractionControl: p.tractionControl,
            audioEnabled: p.audioEnabled,
            timeSec: elapsedSec,
          }
        );
        if (now - lastTelemetryPush > 55) {
          lastTelemetryPush = now;
          onTelemetryRef.current(tel);
        }

        // High-speed cinematic vignette & subtle chromatic aberration (>220 km/h)
        const targetSpeedFx = THREE.MathUtils.clamp((tel.speedKmh - 220) / 130, 0, 1);
        speedIntensityRef.current = THREE.MathUtils.lerp(
          speedIntensityRef.current,
          targetSpeedFx,
          1 - Math.exp(-dt * 6.0)
        );
        if (speedPassRef.current?.uniforms) {
          if (speedPassRef.current.uniforms.uSpeedIntensity) {
            speedPassRef.current.uniforms.uSpeedIntensity.value = speedIntensityRef.current;
          }
          if (speedPassRef.current.uniforms.uBaseVignette) {
            speedPassRef.current.uniforms.uBaseVignette.value = 0.14;
          }
        }

        // Throttled 128x128 CubeCamera reflection probe (updates every 4 frames on hardware WebGL)
        if (!isSoft && cubeCamRef.current && cubeRtRef.current && probePmremRef.current) {
          driveProbeFrameRef.current = (driveProbeFrameRef.current + 1) % 4;
          if (driveProbeFrameRef.current === 0) {
            const dw = driveWorldRef.current;
            const prevCarVis = built.root.visible;
            const prevFxVis = dw.fx.group.visible;
            built.root.visible = false;
            dw.fx.group.visible = false;
            dw.setReflectorCapturePaused(true);

            cubeCamRef.current.position.set(
              built.root.position.x,
              built.root.position.y + 1.15,
              built.root.position.z
            );
            cubeCamRef.current.update(renderer, scene);

            dw.setReflectorCapturePaused(false);
            built.root.visible = prevCarVis;
            dw.fx.group.visible = prevFxVis;

            const nextEnvRT = probePmremRef.current.fromCubemap(cubeRtRef.current.texture);
            const prevEnvRT = probeEnvRtRef.current;
            probeEnvRtRef.current = nextEnvRT;
            scene.environment = nextEnvRT.texture;
            if (prevEnvRT) prevEnvRT.dispose();
          }
        }
      } else {
        // Smooth 0.62s Cubic Ease-Out Camera Preset & Focus Tweening
        if (camTransitionRef.current.active) {
          const ct = camTransitionRef.current;
          const rawT = THREE.MathUtils.clamp((now - ct.startTime) / (ct.durationSec * 1000), 0, 1);
          const easeOutCubic = 1 - Math.pow(1 - rawT, 3);
          camera.position.lerpVectors(ct.startPos, ct.endPos, easeOutCubic);
          controls.target.lerpVectors(ct.startTarget, ct.endTarget, easeOutCubic);
          if (rawT >= 1) {
            ct.active = false;
          }
        } else if (
          p.turntable &&
          !isSoft &&
          !controls.autoRotate &&
          now - lastUserInteractRef.current > 2800
        ) {
          controls.autoRotate = true;
        }
        controls.update();

        // X-Ray Thermal Sinusoidal Pulse
        if (p.viewMode === 'xray') {
          MODE_MATS.xrayEngine.emissiveIntensity = 1.15 + Math.sin(elapsedSec * 3.4) * 0.28;
          MODE_MATS.xrayBattery.emissiveIntensity = 1.05 + Math.cos(elapsedSec * 2.6) * 0.24;
        }

        // Animated Wind Tunnel 128+ Airflow Ribbons, Particle Streaks & Helical Rear Wake Vortices
        if (windRigRef.current && windRigRef.current.group.visible) {
          windRigRef.current.update(elapsedSec);
        }

        // Enhance outward normal vector visibility cleanly as camera zooms closer
        if (p.viewMode === 'wireframe' && p.wireframeSubMode === 'cad' && p.showNormals) {
          const camD = camera.position.distanceTo(controls.target);
          MODE_MATS.normalNeedle.opacity = THREE.MathUtils.clamp(1.15 - camD * 0.085, 0.38, 0.92);
        }

        // Zoom-Driven 3-Tier Progressive Mechanical Teardown + Micro-Node Animation
        if (built) {
          const prevE = explodeProgressRef.current;
          const camDist = camera.position.distanceTo(controls.target);

          if (p.exploded && p.explodeAutoPlay) {
            if (autoPlayPause > 0) {
              autoPlayPause -= dt;
            } else {
              let nextAuto = prevE + autoPlayDir * dt * 0.28;
              if (nextAuto >= 1.0) {
                nextAuto = 1.0;
                autoPlayDir = -1;
                autoPlayPause = 0.85;
              } else if (nextAuto <= 0.0) {
                nextAuto = 0.0;
                autoPlayDir = 1;
                autoPlayPause = 0.65;
              }
              explodeProgressRef.current = nextAuto;
              if (now - lastAutoSyncPush > 85 && onExplodeSyncRef.current) {
                lastAutoSyncPush = now;
                onExplodeSyncRef.current(Number(nextAuto.toFixed(2)));
              }
            }
          } else if (p.exploded && p.explodeZoomLink) {
            // Smooth distance-to-explosion curve:
            // >=7.5m -> 0.12 (Tier 1 teaser), 5.0m -> 0.38 (Tier 1 complete),
            // 3.0m -> 0.74 (Tier 2 subsystems), <=2.1m -> 1.0 (Tier 3 micro-inspection)
            const nearDist = built.isMoto ? 1.55 : 2.15;
            const farDist = built.isMoto ? 5.6 : 7.8;
            const zoomNorm = 1 - THREE.MathUtils.clamp((camDist - nearDist) / (farDist - nearDist), 0, 1);
            const targetE = THREE.MathUtils.clamp(0.10 + zoomNorm * 0.90, 0.10, 1.0);
            const nextE = THREE.MathUtils.damp(prevE, targetE, 5.2, dt);
            explodeProgressRef.current = Math.abs(nextE - targetE) < 0.002 ? targetE : nextE;
            if (now - lastAutoSyncPush > 95 && onExplodeSyncRef.current) {
              lastAutoSyncPush = now;
              onExplodeSyncRef.current(Number(explodeProgressRef.current.toFixed(2)));
            }
          } else {
            const targetE = p.exploded ? THREE.MathUtils.clamp(p.explodeAmount, 0, 1) : 0;
            const nextE = THREE.MathUtils.damp(prevE, targetE, 5.2, dt);
            explodeProgressRef.current = Math.abs(nextE - targetE) < 0.002 ? targetE : nextE;
          }

          const e = explodeProgressRef.current;

          // Compute global root lift so NO sub-assembly ever sinks below studio floor y = 0.05
          let lowestProjectedY = 0.05;
          for (const def of built.subDefs) {
            const stageE = getStageProgressForPart(def.key, e);
            const baseMinY = def.baseMinY ?? 0;
            const projectedMinY = baseMinY + def.offset[1] * stageE;
            if (projectedMinY < lowestProjectedY) {
              lowestProjectedY = projectedMinY;
            }
          }
          const requiredLift = e > 0.005 ? Math.max(0, 0.05 - lowestProjectedY) : 0;
          built.root.position.y = requiredLift;

          // Reveal internal sculpted CAD powertrain & swap baked single-mesh GLB wheel shells on explode
          if (built.isGlb && p.viewMode !== 'xray') {
            const showInternal = e > 0.04;
            for (const item of built.meshMeta) {
              if (item.mesh.userData.internalOnly) {
                item.mesh.visible = showInternal;
              }
            }
          }
          if (built.glbWheelShellMeshes && built.glbWheelShellMeshes.length > 0) {
            const hideGlbWheelShell = e > 0.06;
            for (const wm of built.glbWheelShellMeshes) {
              wm.visible = !hideGlbWheelShell;
            }
          }

          for (const def of built.subDefs) {
            const stageE = getStageProgressForPart(def.key, e);
            const baseMinY = def.baseMinY ?? 0;
            const rawY = def.offset[1] * stageE;
            const clampedY = e > 0.005 ? Math.max(rawY, 0.05 - requiredLift - baseMinY) : 0;
            built.parts[def.key].position.set(
              def.offset[0] * stageE,
              clampedY,
              def.offset[2] * stageE
            );
          }

          // Animate 3-Tier ExplodedMicroNodes (Tier 1 panels, Tier 2 assemblies, Tier 3 micro parts)
          for (const mn of built.microNodes) {
            const t = e > 0.004 ? getTierProgress(mn.tier, e) : 0;
            mn.object.position.set(
              mn.restPos[0] + mn.explodeOffset[0] * t,
              mn.restPos[1] + mn.explodeOffset[1] * t,
              mn.restPos[2] + mn.explodeOffset[2] * t
            );
          }

          // Stage 2: Separate wheel pivots laterally ±X and strictly restore restX/restY/restZ at e = 0
          const wheelStageE = getStageProgressForPart('wheels', e);
          for (const wn of built.wheelNodes) {
            if (typeof wn.pivot.userData.restX !== 'number') {
              wn.pivot.userData.restX = wn.pivot.position.x;
            }
            if (typeof wn.pivot.userData.restY !== 'number') {
              wn.pivot.userData.restY = wn.pivot.position.y;
            }
            if (typeof wn.pivot.userData.restZ !== 'number') {
              wn.pivot.userData.restZ = wn.pivot.position.z;
            }
            const restX = wn.pivot.userData.restX as number;
            const restY = wn.pivot.userData.restY as number;
            const restZ = wn.pivot.userData.restZ as number;
            const latSpread = built.isMoto ? 0 : wn.side * 0.48 * wheelStageE;
            const longSpread = built.isMoto ? (wn.front ? 0.34 : -0.34) * wheelStageE : 0;
            wn.pivot.position.set(restX + latSpread, restY, restZ + longSpread);
          }

          // Update Engineering Rig (Flow Conduits + Cutaway Slicer + CAD Dimensions)
          const engRig = engRigRef.current;
          if (engRig) {
            engRig.group.visible = true;
            engRig.flowGroup.position.y = built.root.position.y;
            engRig.updateFlow(elapsedSec, p.viewMode === 'xray', p.xrayFilters);
            const clipConst = engRig.updateCutaway(
              p.xrayAxis,
              p.xrayCutaway,
              p.viewMode === 'xray',
              built.root.position.y,
              clipNormalVec
            );
            xrayClipPlaneRef.current.normal.copy(clipNormalVec);
            xrayClipPlaneRef.current.constant = clipConst;
            updateEngineeringShaderUniforms(
              elapsedSec,
              p.viewMode === 'xray' && p.xrayCutaway > 0.005,
              clipNormalVec,
              clipConst,
              built.spec,
              built.root.position.y
            );

            const showDims = p.exploded && p.showDimensions && !p.driving;
            engRig.setDimensionsVisible(showDims);
            const wDim = container.clientWidth;
            const hDim = container.clientHeight;
            for (const db of dimBadgesRef.current) {
              if (!showDims) {
                db.el.style.opacity = '0';
                continue;
              }
              dimVec.copy(db.anchor);
              dimVec.project(camera);
              if (dimVec.z > 1) {
                db.el.style.opacity = '0';
                continue;
              }
              const sx = THREE.MathUtils.clamp((dimVec.x * 0.5 + 0.5) * wDim, 68, wDim - 68);
              const sy = THREE.MathUtils.clamp((-dimVec.y * 0.5 + 0.5) * hDim, 110, hDim - 172);
              db.el.style.left = `${sx.toFixed(1)}px`;
              db.el.style.top = `${sy.toFixed(1)}px`;
              db.el.style.opacity = '1';
            }
          }

          if (Math.abs(e - prevE) > 0.001) {
            renderer.shadowMap.needsUpdate = true;
          }

          // Project Macro Labels (Tier 1) + Proximity-Filtered Micro Labels (Tier 2 & Tier 3)
          const w = container.clientWidth;
          const h = container.clientHeight;
          const cx = w * 0.5;
          const cy = h * 0.5;
          const showMacroLabels = e > 0.14 && e < 0.62 && !p.driving;

          for (const ln of labelNodesRef.current) {
            if (!showMacroLabels && p.selectedPartKey !== ln.key) {
              ln.btn.style.opacity = '0';
              ln.btn.style.pointerEvents = 'none';
              ln.line.setAttribute('opacity', '0');
              ln.dot.setAttribute('opacity', '0');
              continue;
            }
            if (e <= 0.14 || p.driving) {
              ln.btn.style.opacity = '0';
              ln.btn.style.pointerEvents = 'none';
              ln.line.setAttribute('opacity', '0');
              ln.dot.setAttribute('opacity', '0');
              continue;
            }
            const part = built.parts[ln.key];
            anchorVec.set(
              part.position.x + ln.baseCenter[0],
              built.root.position.y + part.position.y + ln.baseCenter[1],
              part.position.z + ln.baseCenter[2]
            );
            anchorVec.project(camera);
            if (anchorVec.z > 1) {
              ln.btn.style.opacity = '0';
              ln.btn.style.pointerEvents = 'none';
              ln.line.setAttribute('opacity', '0');
              ln.dot.setAttribute('opacity', '0');
              continue;
            }
            const ax = (anchorVec.x * 0.5 + 0.5) * w;
            const ay = (-anchorVec.y * 0.5 + 0.5) * h;
            const dx = ax - cx;
            const dy = ay - cy;
            const mag = Math.max(1, Math.hypot(dx, dy));
            const push = built.isMoto ? 64 : 80;
            const lx = THREE.MathUtils.clamp(ax + (dx / mag) * push, 78, w - 78);
            const ly = THREE.MathUtils.clamp(ay + (dy / mag) * push, 110, h - 185);
            const fadeOut = e > 0.50 ? Math.max(0.25, 1 - (e - 0.50) * 6) : 1;
            const alpha = Math.min(1, (e - 0.14) * 2.5) * fadeOut;
            const isSel = p.selectedPartKey === ln.key;

            ln.line.setAttribute('x1', ax.toFixed(1));
            ln.line.setAttribute('y1', ay.toFixed(1));
            ln.line.setAttribute('x2', lx.toFixed(1));
            ln.line.setAttribute('y2', ly.toFixed(1));
            ln.line.setAttribute('stroke', isSel ? '#38bdf8' : 'rgba(249, 115, 22, 0.72)');
            ln.line.setAttribute('opacity', alpha.toFixed(2));
            ln.dot.setAttribute('cx', ax.toFixed(1));
            ln.dot.setAttribute('cy', ay.toFixed(1));
            ln.dot.setAttribute('fill', isSel ? '#38bdf8' : '#f97316');
            ln.dot.setAttribute('opacity', alpha.toFixed(2));
            ln.btn.style.left = `${lx.toFixed(1)}px`;
            ln.btn.style.top = `${ly.toFixed(1)}px`;
            ln.btn.style.opacity = alpha.toFixed(2);
            ln.btn.style.pointerEvents = 'auto';
            ln.btn.style.borderColor = isSel ? '#38bdf8' : 'rgba(249, 115, 22, 0.55)';
          }

          // Proximity-filtered Tier 2 & Tier 3 Micro-Component Callouts (top 6 closest to center)
          const currentTier: 0 | 1 | 2 | 3 =
            !p.exploded || e < 0.06 ? 0 : e < 0.36 ? 1 : e < 0.68 ? 2 : 3;
          const showMicroCallouts = p.exploded && !p.driving && e >= 0.36 && built.microNodes.length > 0;
          let centeredMicro: ExplodedMicroNode | null = null;

          if (showMicroCallouts) {
            const candidates: Array<{
              node: ExplodedMicroNode;
              ax: number;
              ay: number;
              score: number;
            }> = [];
            for (const mn of built.microNodes) {
              if (e < 0.66 && mn.tier === 3) continue;
              if (e >= 0.68 && mn.tier === 1) continue;
              mn.object.getWorldPosition(microWorldPos);
              anchorVec.copy(microWorldPos).project(camera);
              if (anchorVec.z > 1 || anchorVec.z < -1) continue;
              const ax = (anchorVec.x * 0.5 + 0.5) * w;
              const ay = (-anchorVec.y * 0.5 + 0.5) * h;
              if (ax < 60 || ax > w - 60 || ay < 96 || ay > h - 165) continue;
              const distFromCenter = Math.hypot(ax - cx, ay - cy);
              const tierBonus = mn.tier === 3 && e >= 0.68 ? 0.72 : 1.0;
              candidates.push({ node: mn, ax, ay, score: distFromCenter * tierBonus });
            }
            candidates.sort((a, b) => a.score - b.score);
            const top = candidates.slice(0, microLabelPoolRef.current.length);
            if (top.length > 0) {
              centeredMicro = top[0].node;
            }

            const microAlpha = Math.min(1, (e - 0.36) * 3.5);
            for (let i = 0; i < microLabelPoolRef.current.length; i++) {
              const slot = microLabelPoolRef.current[i];
              const cand = top[i];
              if (!cand) {
                slot.boundNode = null;
                slot.btn.style.opacity = '0';
                slot.btn.style.pointerEvents = 'none';
                slot.line.setAttribute('opacity', '0');
                slot.dot.setAttribute('opacity', '0');
                continue;
              }
              slot.boundNode = cand.node;
              const dx = cand.ax - cx;
              const dy = cand.ay - cy;
              const mag = Math.max(1, Math.hypot(dx, dy));
              const push = 56 + (i % 2) * 24;
              const lx = THREE.MathUtils.clamp(cand.ax + (dx / mag) * push, 84, w - 84);
              const ly = THREE.MathUtils.clamp(cand.ay + (dy / mag) * push, 108, h - 182);
              const isPinned = pinnedMicroIdRef.current === cand.node.id;

              slot.line.setAttribute('x1', cand.ax.toFixed(1));
              slot.line.setAttribute('y1', cand.ay.toFixed(1));
              slot.line.setAttribute('x2', lx.toFixed(1));
              slot.line.setAttribute('y2', ly.toFixed(1));
              slot.line.setAttribute(
                'stroke',
                isPinned ? '#f97316' : cand.node.tier === 3 ? 'rgba(56, 189, 248, 0.82)' : 'rgba(16, 185, 129, 0.78)'
              );
              slot.line.setAttribute('opacity', microAlpha.toFixed(2));
              slot.dot.setAttribute('cx', cand.ax.toFixed(1));
              slot.dot.setAttribute('cy', cand.ay.toFixed(1));
              slot.dot.setAttribute(
                'fill',
                isPinned ? '#f97316' : cand.node.tier === 3 ? '#38bdf8' : '#10b981'
              );
              slot.dot.setAttribute('opacity', microAlpha.toFixed(2));
              slot.btn.textContent = cand.node.title;
              slot.btn.style.left = `${lx.toFixed(1)}px`;
              slot.btn.style.top = `${ly.toFixed(1)}px`;
              slot.btn.style.opacity = microAlpha.toFixed(2);
              slot.btn.style.pointerEvents = 'auto';
              slot.btn.style.borderColor = isPinned
                ? '#f97316'
                : cand.node.tier === 3
                ? 'rgba(56, 189, 248, 0.65)'
                : 'rgba(16, 185, 129, 0.6)';
            }
          } else {
            for (const slot of microLabelPoolRef.current) {
              slot.boundNode = null;
              slot.btn.style.opacity = '0';
              slot.btn.style.pointerEvents = 'none';
              slot.line.setAttribute('opacity', '0');
              slot.dot.setAttribute('opacity', '0');
            }
          }

          // Throttled Micro-Spec Inspection Card Focus Sync at Tier 3 (or pinned micro-node)
          if (now - lastMicroFocusPush > 160 && onMicroNodeFocusRef.current) {
            lastMicroFocusPush = now;
            let nextFocus: ExplodedMicroNode | null = null;
            if (p.exploded && !p.driving) {
              if (pinnedMicroIdRef.current) {
                nextFocus = built.microNodes.find((n) => n.id === pinnedMicroIdRef.current) ?? null;
              } else if (currentTier >= 3 && centeredMicro) {
                nextFocus = centeredMicro;
              }
            } else {
              pinnedMicroIdRef.current = null;
            }
            const nextId = nextFocus?.id ?? null;
            if (nextId !== lastReportedMicroId || currentTier !== lastReportedTier) {
              lastReportedMicroId = nextId;
              lastReportedTier = currentTier;
              onMicroNodeFocusRef.current(nextFocus, currentTier);
            }
          }
        }
      }

      if (composerRef.current && !isSoft) {
        composerRef.current.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoft) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      driveSimRef.current.stopAudio();
      if (builtRef.current) {
        scene.remove(builtRef.current.root);
        disposeVehicle(builtRef.current);
        builtRef.current = null;
      }
      if (windRigRef.current) {
        scene.remove(windRigRef.current.group);
        windRigRef.current.dispose();
        windRigRef.current = null;
      }
      if (engRigRef.current) {
        scene.remove(engRigRef.current.group);
        engRigRef.current.dispose();
        engRigRef.current = null;
      }
      driveWorld.dispose();
      drivePmrem.dispose();
      studioPmrem.dispose();
      if (probeEnvRtRef.current) {
        probeEnvRtRef.current.dispose();
        probeEnvRtRef.current = null;
      }
      if (probePmrem) {
        probePmrem.dispose();
        probePmremRef.current = null;
      }
      if (cubeRT) {
        cubeRT.dispose();
        cubeRtRef.current = null;
      }
      if (cubeCamera) {
        scene.remove(cubeCamera);
        cubeCamRef.current = null;
      }
      if (ssaoPass) {
        ssaoPass.dispose();
        ssaoPassRef.current = null;
      }
      speedPassRef.current = null;
      floorGeo.dispose();
      floorMat.dispose();
      ringOuterGeo.dispose();
      ringInnerGeo.dispose();
      ringMat.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      if (composer) {
        composer.dispose();
      }
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [driveControlsRef]);

  // 2. STRICT CLEANUP + PROCEDURAL PREVIEW + ASYNC `.glb` RESOLUTION PIPELINE
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    let cancelled = false;

    const mountBuilt = (nextBuilt: BuiltVehicle, shouldFrame: boolean, loadedVariantId?: string) => {
      if (builtRef.current && builtRef.current !== nextBuilt) {
        scene.remove(builtRef.current.root);
        disposeVehicle(builtRef.current);
        rendererRef.current?.renderLists.dispose();
      }
      builtRef.current = nextBuilt;
      pinnedMicroIdRef.current = null;
      scene.add(nextBuilt.root);

      applyPaintToBuilt(nextBuilt, propsRef.current.paintIndex);
      applyVehicleViewMode(nextBuilt, propsRef.current.driving ? 'showcase' : propsRef.current.viewMode, {
        xrayFilters: propsRef.current.xrayFilters,
        xrayStyle: propsRef.current.xrayStyle,
        xrayCutawayPlane:
          propsRef.current.viewMode === 'xray' && propsRef.current.xrayCutaway > 0.005
            ? xrayClipPlaneRef.current
            : null,
        wireframeSubMode: propsRef.current.wireframeSubMode,
        curvatureMode: propsRef.current.curvatureMode,
        showNormals: propsRef.current.showNormals,
        lightsOn: propsRef.current.showcaseLights,
        isolatePartKey: propsRef.current.exploded ? propsRef.current.isolatePartKey : null,
        hoveredPartKey: hoveredPartRef.current,
        explodeAmount: propsRef.current.exploded ? propsRef.current.explodeAmount : 0,
      });
      rebuildExplodeLabels(nextBuilt);
      rebuildWindTunnelForVehicle(scene, nextBuilt);
      rebuildEngineeringRigForVehicle(scene, nextBuilt.spec);
      if (rendererRef.current) {
        rendererRef.current.shadowMap.needsUpdate = true;
      }

      onVehicleLoadedRef.current({
        isGlb: nextBuilt.isGlb,
        loadedVariantId,
        meshTelemetry: nextBuilt.meshTelemetry,
        partInfos: nextBuilt.partInfos,
      });

      if (propsRef.current.driving) {
        driveSimRef.current.reset(nextBuilt, cameraRef.current ?? undefined, driveWorldRef.current);
      } else if (shouldFrame) {
        frameCamera(nextBuilt.isMoto, 'front34');
      }
    };

    const captureStudioThumbnail = (targetBuilt: BuiltVehicle) => {
      const renderer = rendererRef.current;
      const sc = sceneRef.current;
      if (!renderer || !sc || propsRef.current.driving || propsRef.current.exploded) return;
      if (propsRef.current.viewMode !== 'showcase') return;
      if (builtRef.current !== targetBuilt) return;

      const W = 448;
      const H = 252;
      const rt = new THREE.WebGLRenderTarget(W, H, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
      });

      const pose = computePresetPose('front34', targetBuilt.spec, targetBuilt.isMoto);
      const snapCam = new THREE.PerspectiveCamera(36, W / H, 0.1, 120);
      // Slight Forza-style tighter 3/4 framing
      const offset = pose.pos.clone().sub(pose.target).multiplyScalar(0.88);
      snapCam.position.copy(pose.target).add(offset);
      snapCam.lookAt(pose.target);
      snapCam.updateMatrixWorld();

      const prevStudioVis = studioGroupRef.current?.visible ?? true;
      const prevDriveVis = driveWorldRef.current?.group.visible ?? false;
      const prevWindVis = windRigRef.current?.group.visible ?? false;
      const prevEngVis = engRigRef.current?.group.visible ?? false;
      const prevTarget = renderer.getRenderTarget();

      try {
        if (studioGroupRef.current) studioGroupRef.current.visible = true;
        if (driveWorldRef.current) driveWorldRef.current.group.visible = false;
        if (windRigRef.current) windRigRef.current.group.visible = false;
        if (engRigRef.current) engRigRef.current.group.visible = false;

        renderer.setRenderTarget(rt);
        renderer.clear();
        renderer.render(sc, snapCam);

        const pixels = new Uint8Array(W * H * 4);
        renderer.readRenderTargetPixels(rt, 0, 0, W, H, pixels);

        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const imgData = ctx.createImageData(W, H);
          const dst = imgData.data;
          // Fast linear -> sRGB gamma LUT (256 bytes)
          const lut = new Uint8Array(256);
          for (let i = 0; i < 256; i++) {
            const lin = i / 255;
            const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.2) - 0.055;
            lut[i] = Math.min(255, Math.max(0, Math.round(srgb * 255)));
          }
          for (let y = 0; y < H; y++) {
            const srcRow = (H - 1 - y) * W * 4;
            const dstRow = y * W * 4;
            for (let x = 0; x < W * 4; x += 4) {
              dst[dstRow + x] = lut[pixels[srcRow + x]];
              dst[dstRow + x + 1] = lut[pixels[srcRow + x + 1]];
              dst[dstRow + x + 2] = lut[pixels[srcRow + x + 2]];
              dst[dstRow + x + 3] = 255;
            }
          }
          ctx.putImageData(imgData, 0, 0);
          let dataUrl = canvas.toDataURL('image/webp', 0.84);
          if (!dataUrl || !dataUrl.startsWith('data:image/')) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.84);
          }
          const paintOpt =
            targetBuilt.spec.paints[propsRef.current.paintIndex] || targetBuilt.spec.paints[0];
          const paintHex = paintOpt?.hex || '#38bdf8';
          void saveVehicleThumbnail(targetBuilt.spec.id, dataUrl, targetBuilt.isGlb, paintHex);
          onThumbnailCapturedRef.current?.(targetBuilt.spec.id, dataUrl, targetBuilt.isGlb, paintHex);
        }
      } catch {
        // Ignore software WebGL / readPixels restrictions gracefully
      } finally {
        renderer.setRenderTarget(prevTarget);
        if (studioGroupRef.current) studioGroupRef.current.visible = prevStudioVis;
        if (driveWorldRef.current) driveWorldRef.current.group.visible = prevDriveVis;
        if (windRigRef.current) windRigRef.current.group.visible = prevWindVis;
        if (engRigRef.current) engRigRef.current.group.visible = prevEngVis;
        rt.dispose();
      }
    };

    const procedural = buildVehicleModel(vehicle, paintIndex, trimIndex, builtRef.current);
    mountBuilt(procedural, !activeVariantId);
    const procThumbTimer = window.setTimeout(() => {
      if (!cancelled && builtRef.current === procedural) {
        captureStudioThumbnail(procedural);
      }
    }, 320);

    void (async () => {
      try {
        const resolved = await resolveVehicleGlb(vehicle, activeVariantId);
        if (cancelled || !resolved) return;
        const glbBuilt = await loadGlbBlobAsBuiltVehicle(
          resolved.blob,
          vehicle,
          propsRef.current.paintIndex,
          (stage) => {
            if (!cancelled) setGlbLoadStage(stage);
          }
        );
        if (cancelled) {
          disposeVehicle(glbBuilt);
          return;
        }
        if (resolved.blobKey && glbBuilt.meshTelemetry.triangles > 0) {
          void updateGlbVariantPolyCount(resolved.blobKey, glbBuilt.meshTelemetry.triangles);
        }
        mountBuilt(glbBuilt, false, resolved.variantId);
        window.requestAnimationFrame(() => {
          if (!cancelled && builtRef.current === glbBuilt) {
            captureStudioThumbnail(glbBuilt);
          }
        });
      } catch (err) {
        console.error('[ShowroomScene] GLB load failed:', err);
      } finally {
        if (!cancelled) setGlbLoadStage(null);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(procThumbTimer);
      setGlbLoadStage(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle, trimIndex, glbVersion, activeVariantId]);

  // 3. Live Paint Swatch Updates
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    applyPaintToBuilt(built, paintIndex);
  }, [paintIndex, vehicle]);

  // 4. Showcase / Wireframe Sub-Modes / Curvature / Normals / X-Ray Cutaway / Thermal / Lights Switch
  const isXrayCutawayActive = viewMode === 'xray' && xrayCutaway > 0.005;
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    if (!exploded) {
      hoveredPartRef.current = null;
      pinnedMicroIdRef.current = null;
    }
    applyVehicleViewMode(built, driving ? 'showcase' : viewMode, {
      xrayFilters,
      xrayStyle,
      xrayCutawayPlane: isXrayCutawayActive ? xrayClipPlaneRef.current : null,
      wireframeSubMode,
      curvatureMode,
      showNormals,
      lightsOn: driving ? true : showcaseLights,
      isolatePartKey: exploded ? isolatePartKey : null,
      hoveredPartKey: exploded ? hoveredPartRef.current : null,
      explodeAmount: exploded ? explodeAmount : 0,
    });
    if (showcaseLightRigRef.current) {
      showcaseLightRigRef.current.visible = !driving && viewMode === 'showcase' && showcaseLights;
    }
    applyBloomForShineMode(shineMode);
    if (rendererRef.current) {
      rendererRef.current.shadowMap.needsUpdate = true;
    }
    if (windRigRef.current) {
      windRigRef.current.group.visible =
        !driving && viewMode === 'wireframe' && (wireframeSubMode === 'aero' || windTunnel);
    }
  }, [
    viewMode,
    driving,
    xrayFilters,
    xrayStyle,
    isXrayCutawayActive,
    wireframeSubMode,
    curvatureMode,
    showNormals,
    showcaseLights,
    shineMode,
    studioRig,
    isolatePartKey,
    exploded,
    explodeAmount,
    windTunnel,
  ]);

  // 4a. Live Shine ON / Unshine Clearcoat + Specular + Bloom Sync (Showroom & Drive Mode)
  useEffect(() => {
    applyBloomForShineMode(shineMode);
    const built = builtRef.current;
    if (built) {
      applyPaintToBuilt(built, propsRef.current.paintIndex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shineMode]);

  // 4b. Studio Lighting Rig Switch (Obsidian | Daylight Cyclorama | Sunset Golden Hangar)
  useEffect(() => {
    if (!driving) {
      applyStudioRigLighting(studioRig);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studioRig, driving]);

  // 4c. One-Click Showroom Camera Preset Tweening
  useEffect(() => {
    if (cameraPresetSignal === 0 || driving) return;
    const built = builtRef.current;
    const isMoto = built ? built.isMoto : vehicle.category === 'motorcycle';
    const pose = computePresetPose(cameraPreset, vehicle, isMoto);
    startCameraTween(pose.pos, pose.target, 0.62);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraPresetSignal]);

  // 5. Turntable toggle
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.autoRotate = turntable && !driving && !isSoftGlRef.current;
  }, [turntable, driving]);

  // 6. Enter / Exit Multi-Environment Drive Mode
  useEffect(() => {
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const studioGroup = studioGroupRef.current;
    const softboxes = softboxesRef.current;
    const driveWorld = driveWorldRef.current;
    const hemi = hemiLightRef.current;
    const key = keyLightRef.current;
    const built = builtRef.current;

    if (!scene || !camera || !controls || !studioGroup || !softboxes || !driveWorld || !hemi || !key) return;

    if (driving) {
      explodeProgressRef.current = 0;
      pinnedMicroIdRef.current = null;
      onMicroNodeFocusRef.current?.(null, 0);
      if (windRigRef.current) windRigRef.current.group.visible = false;
      if (showcaseLightRigRef.current) showcaseLightRigRef.current.visible = false;
      if (built) {
        built.root.position.set(0, 0, 0);
        for (const def of built.subDefs) built.parts[def.key].position.set(0, 0, 0);
        for (const mn of built.microNodes) {
          mn.object.position.set(mn.restPos[0], mn.restPos[1], mn.restPos[2]);
        }
        if (built.glbWheelShellMeshes) {
          for (const wm of built.glbWheelShellMeshes) wm.visible = true;
        }
        for (const wn of built.wheelNodes) {
          const restX = typeof wn.pivot.userData.restX === 'number' ? wn.pivot.userData.restX : wn.localX;
          const restY = typeof wn.pivot.userData.restY === 'number' ? wn.pivot.userData.restY : wn.baseY;
          const restZ = typeof wn.pivot.userData.restZ === 'number' ? wn.pivot.userData.restZ : wn.localZ;
          wn.pivot.position.set(restX, restY, restZ);
          wn.pivot.rotation.y = 0;
          wn.spin.rotation.x = 0;
        }
        applyVehicleViewMode(built, 'showcase', { lightsOn: true });
      }

      studioGroup.visible = false;
      softboxes.visible = false;
      driveWorld.group.visible = true;
      controls.enabled = false;
      controls.autoRotate = false;

      if (driveWorld.currentEnv !== driveEnvironment) {
        driveWorld.setEnvironment(driveEnvironment, 0, 0);
      } else {
        driveWorld.updateStreamingWorld(0, 0, 0);
      }
      driveWorld.setWeather(driveWeather);
      applyDriveEnvironmentLighting(driveEnvironment, driveWeather);

      if (ssaoPassRef.current) {
        ssaoPassRef.current.enabled = !isSoftGlRef.current;
      }
      if (speedPassRef.current) {
        speedPassRef.current.enabled = !isSoftGlRef.current;
        speedPassRef.current.uniforms.uSpeedIntensity.value = 0;
      }
      speedIntensityRef.current = 0;
      driveProbeFrameRef.current = 3;

      camera.far = 2400;
      camera.updateProjectionMatrix();
      if (rendererRef.current) {
        rendererRef.current.shadowMap.autoUpdate = true;
      }
      // Tight 45m x 45m vehicle-tracking directional shadow frustum (razor-sharp wheel/mirror shadows)
      key.shadow.camera.left = -22.5;
      key.shadow.camera.right = 22.5;
      key.shadow.camera.top = 22.5;
      key.shadow.camera.bottom = -22.5;
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 130;
      key.shadow.bias = -0.0003;
      key.shadow.normalBias = 0.022;
      key.shadow.camera.updateProjectionMatrix();

      driveSimRef.current.reset(built, camera, driveWorld);
      driveSimRef.current.initAudio();
    } else {
      driveSimRef.current.stopAudio();
      driveWorld.group.visible = false;
      studioGroup.visible = true;
      softboxes.visible = true;
      if (ssaoPassRef.current) {
        ssaoPassRef.current.enabled = false;
      }
      if (speedPassRef.current) {
        speedPassRef.current.enabled = false;
        speedPassRef.current.uniforms.uSpeedIntensity.value = 0;
      }
      speedIntensityRef.current = 0;
      if (showcaseLightRigRef.current) {
        showcaseLightRigRef.current.visible = viewMode === 'showcase' && showcaseLights;
      }
      controls.enabled = true;
      controls.autoRotate = turntable && !isSoftGlRef.current;

      if (rendererRef.current) {
        rendererRef.current.shadowMap.autoUpdate = false;
        rendererRef.current.shadowMap.needsUpdate = true;
      }
      key.shadow.camera.left = -6.5;
      key.shadow.camera.right = 6.5;
      key.shadow.camera.top = 6.5;
      key.shadow.camera.bottom = -6.5;
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 36;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.028;
      key.shadow.camera.updateProjectionMatrix();

      applyStudioRigLighting(studioRig);

      camera.fov = 42;
      camera.far = 500;
      camera.updateProjectionMatrix();

      if (built) {
        built.root.position.set(0, 0, 0);
        built.root.rotation.set(0, 0, 0);
        for (const mn of built.microNodes) {
          mn.object.position.set(mn.restPos[0], mn.restPos[1], mn.restPos[2]);
        }
        for (const wn of built.wheelNodes) {
          const restX = typeof wn.pivot.userData.restX === 'number' ? wn.pivot.userData.restX : wn.localX;
          const restY = typeof wn.pivot.userData.restY === 'number' ? wn.pivot.userData.restY : wn.baseY;
          const restZ = typeof wn.pivot.userData.restZ === 'number' ? wn.pivot.userData.restZ : wn.localZ;
          wn.pivot.position.set(restX, restY, restZ);
          wn.pivot.rotation.y = 0;
          wn.spin.rotation.x = 0;
        }
        applyVehicleViewMode(built, viewMode, {
          xrayFilters,
          xrayStyle,
          xrayCutawayPlane: viewMode === 'xray' && xrayCutaway > 0.005 ? xrayClipPlaneRef.current : null,
          wireframeSubMode,
          curvatureMode,
          showNormals,
          lightsOn: showcaseLights,
          isolatePartKey: exploded ? isolatePartKey : null,
          explodeAmount: exploded ? explodeAmount : 0,
        });
        if (windRigRef.current) {
          windRigRef.current.group.visible =
            viewMode === 'wireframe' && (wireframeSubMode === 'aero' || windTunnel);
        }
        frameCamera(built.isMoto, 'front34');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driving]);

  // 7. Live Environment & Weather Switch while in Drive Mode
  useEffect(() => {
    const driveWorld = driveWorldRef.current;
    if (!driveWorld) return;
    const pos = driveSimRef.current.getPosition();
    if (driveWorld.currentEnv !== driveEnvironment) {
      driveWorld.setEnvironment(driveEnvironment, pos.x, pos.z);
      if (driving) {
        driveSimRef.current.snapToGround(builtRef.current);
      }
    }
    driveWorld.setWeather(driveWeather);
    if (driving) {
      applyDriveEnvironmentLighting(driveEnvironment, driveWeather);
    }
  }, [driveEnvironment, driveWeather, driving]);

  // 8. Reset Drive Pose trigger
  useEffect(() => {
    if (resetSignal > 0 && driving) {
      driveSimRef.current.reset(builtRef.current, cameraRef.current ?? undefined, driveWorldRef.current);
    }
  }, [resetSignal, driving]);

  // Viewport Drag-and-Drop single or multiple `.glb` files handler
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!driving) setDragHover(true);
  };
  const handleDragLeave = () => setDragHover(false);
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragHover(false);
    if (driving) return;
    const files = Array.from(e.dataTransfer.files).filter((f) => /\.(glb|gltf)$/i.test(f.name));
    if (files.length > 0) {
      onDropGlbFiles(files);
    }
  };

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Non-Blocking Staged .glb Loading Indicator */}
      {glbLoadStage && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center">
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#0d1119]/95 border border-orange-500/45 shadow-2xl">
            <span className="h-4 w-4 rounded-full border-2 border-orange-400 border-t-transparent animate-spin" />
            <div className="flex flex-col">
              <span className="text-xs font-semibold tracking-wide text-white">{glbLoadStage}</span>
              <span className="text-[10px] text-slate-400">{vehicle.name}</span>
            </div>
          </div>
        </div>
      )}

      {/* Drag-and-Drop .glb Visual Frame */}
      {dragHover && !driving && (
        <div className="pointer-events-none fixed inset-6 z-40 rounded-3xl border-2 border-dashed border-orange-400 bg-[#0d1119]/85 flex flex-col items-center justify-center gap-2">
          <div className="font-display font-bold text-xl text-white">
            Drop 1 or Multiple .glb Variants for {vehicle.name}
          </div>
          <div className="text-xs text-orange-300">
            Auto-labels each file, normalizes scale, grounds wheels at y = 0, and persists in IndexedDB
          </div>
        </div>
      )}

      {/* 3D-Projected Clickable Exploded View Leader Lines, Micro-Labels & CAD Dimension Callouts */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        <svg ref={svgRef} className="w-full h-full" />
        <div ref={labelsRef} className="fixed inset-0" />
        <div ref={dimOverlayRef} className="fixed inset-0" />
      </div>
    </div>
  );
};
