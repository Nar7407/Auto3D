import * as THREE from 'three';
import type { BuiltVehicle } from '../../types/vehicle';
import { createFresnelBeamMaterial } from './DriveAAAShaders';

function createSoftShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // White base for true MultiplyBlending (white = 1.0 identity, dark = AO crevice darkening)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 256);

  // Outer soft ambient skirt
  ctx.save();
  ctx.translate(128, 128);
  ctx.scale(0.80, 1.0);
  const outer = ctx.createRadialGradient(0, 0, 24, 0, 0, 122);
  outer.addColorStop(0.0, 'rgba(12, 16, 22, 0.92)');
  outer.addColorStop(0.48, 'rgba(20, 24, 32, 0.72)');
  outer.addColorStop(0.76, 'rgba(40, 46, 56, 0.28)');
  outer.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.arc(0, 0, 122, 0, Math.PI * 2);
  ctx.fill();

  // Contoured chassis underbody core (slightly tapered nose & tail)
  const core = ctx.createRadialGradient(0, 4, 10, 0, 0, 96);
  core.addColorStop(0.0, 'rgba(4, 6, 10, 0.96)');
  core.addColorStop(0.68, 'rgba(10, 14, 20, 0.76)');
  core.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.ellipse(0, 0, 72, 96, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTirePatchTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 64);
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 28);
  g.addColorStop(0.0, 'rgba(4, 6, 10, 0.96)');
  g.addColorStop(0.55, 'rgba(18, 22, 28, 0.65)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRadialGlowTexture(inner: string, mid: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, inner);
  g.addColorStop(0.35, mid);
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createHeadlightPoolTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  for (const cx of [92, 164]) {
    const g = ctx.createRadialGradient(cx, 224, 6, cx, 118, 126);
    g.addColorStop(0.0, 'rgba(235, 248, 255, 0.85)');
    g.addColorStop(0.35, 'rgba(186, 230, 255, 0.36)');
    g.addColorStop(0.75, 'rgba(125, 211, 252, 0.10)');
    g.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - 14, 240);
    ctx.lineTo(cx - 72, 12);
    ctx.lineTo(cx + 72, 12);
    ctx.lineTo(cx + 14, 240);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createVolumetricBeamTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, 'rgba(235, 248, 255, 0.65)');
  g.addColorStop(0.28, 'rgba(186, 232, 255, 0.25)');
  g.addColorStop(0.75, 'rgba(125, 211, 252, 0.06)');
  g.addColorStop(1.0, 'rgba(125, 211, 252, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface DriveVehicleFXState {
  vehicle: BuiltVehicle;
  x: number;
  y: number;
  z: number;
  groundY: number;
  heading: number;
  pitch: number;
  roll: number;
  isNight: boolean;
  forceHeadlights?: boolean;
  skidColorHex?: number;
  onAsphalt?: boolean;
  gravelColorHex?: number;
  isBraking: boolean;
  isReversing?: boolean;
  turnSignal?: -1 | 0 | 1;
  timeSec?: number;
  isSliding: boolean;
  forwardSpeedMs: number;
  rpmNorm: number;
  upshiftPopTimer: number;
  wheelTravel?: number[];
  dt: number;
  getGroundHeight: (wx: number, wz: number) => number;
}

const RIBBON_SEGMENTS_PER_WHEEL = 96;
const GRAVEL_PARTICLE_COUNT = 72;

interface WheelRibbonTrack {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  positions: Float32Array;
  colors: Float32Array;
  cursor: number;
  hasPrev: boolean;
  prevLx: number;
  prevLy: number;
  prevLz: number;
  prevRx: number;
  prevRy: number;
  prevRz: number;
  prevCx: number;
  prevCz: number;
}

interface GravelPellet {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
  maxLife: number;
  scale: number;
}

/**
 * Dynamic Drive Mode vehicle visual effects rig:
 * - Soft radial AO under-chassis contact shadow + 4/2 wheel contact patches (height-reactive)
 * - Dynamic emissive brake lights, white reverse backup lights & sequential amber turn signals
 * - Real SpotLight headlight beam + volumetric headlight cones + road light pool
 * - Exhaust backfire flame pops on high-RPM upshifts and Launch Control
 * - Continuous per-wheel ribbon-mesh tire tracks (asphalt rubber + sand/snow/dirt ruts)
 * - Ballistic rear-tire gravel & dust debris kick-up system
 */
export class DriveVehicleFX {
  public readonly group = new THREE.Group();
  private readonly vehicleRig = new THREE.Group();

  // Contact shadows
  private readonly chassisShadowMesh: THREE.Mesh;
  private readonly chassisShadowMat: THREE.MeshBasicMaterial;
  private readonly wheelShadowMeshes: THREE.Mesh[] = [];
  private readonly wheelShadowMats: THREE.MeshBasicMaterial[] = [];

  // Dynamic brake, reverse & sequential turn signal lights
  private readonly brakeGlowLeft: THREE.Mesh;
  private readonly brakeGlowRight: THREE.Mesh;
  private readonly brakeGlowMat: THREE.MeshBasicMaterial;
  private readonly brakeLight: THREE.PointLight;
  private readonly reverseGlowL: THREE.Mesh;
  private readonly reverseGlowR: THREE.Mesh;
  private readonly reverseGlowMat: THREE.MeshBasicMaterial;
  private readonly turnGlowL: THREE.Mesh;
  private readonly turnGlowR: THREE.Mesh;
  private readonly turnGlowMat: THREE.MeshBasicMaterial;

  // Volumetric headlights + real SpotLight beam
  private readonly headlightGroup = new THREE.Group();
  private readonly headlightConeL: THREE.Mesh;
  private readonly headlightConeR: THREE.Mesh;
  private readonly headlightPoolMesh: THREE.Mesh;
  private readonly headlightPoolMat: THREE.MeshBasicMaterial;
  private readonly headlightConeMat: THREE.ShaderMaterial;
  private readonly headlightSpot: THREE.SpotLight;
  private readonly headlightTarget = new THREE.Object3D();

  // Exhaust flame pops
  private readonly exhaustGroup = new THREE.Group();
  private readonly flameL: THREE.Mesh;
  private readonly flameR: THREE.Mesh;
  private readonly flameMat: THREE.MeshBasicMaterial;
  private readonly exhaustLight: THREE.PointLight;

  // Continuous 4-wheel ribbon-mesh tire tracks (rubber marks + off-road snow/sand ruts)
  private readonly wheelRibbons: WheelRibbonTrack[] = [];
  private readonly ribbonMat: THREE.MeshBasicMaterial;
  private readonly tmpTrackColor = new THREE.Color(0x0b0d11);

  // Rear-tire gravel & dust debris kick-up system
  private readonly gravelInst: THREE.InstancedMesh;
  private readonly gravelMat: THREE.MeshStandardMaterial;
  private readonly gravelPellets: GravelPellet[] = [];
  private readonly gravelDummy = new THREE.Object3D();
  private gravelCursor = 0;
  private gravelSpawnAccum = 0;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.group.name = 'drive_vehicle_fx';
    this.group.add(this.vehicleRig);

    const shadowTex = createSoftShadowTexture();
    const tirePatchTex = createTirePatchTexture();
    const brakeGlowTex = createRadialGlowTexture('rgba(255, 65, 65, 1.0)', 'rgba(220, 20, 20, 0.55)');
    const reverseGlowTex = createRadialGlowTexture('rgba(255, 255, 255, 1.0)', 'rgba(219, 234, 254, 0.55)');
    const turnGlowTex = createRadialGlowTexture('rgba(255, 185, 35, 1.0)', 'rgba(245, 158, 11, 0.55)');
    const headlightPoolTex = createHeadlightPoolTexture();
    const beamTex = createVolumetricBeamTexture();
    const flameTex = createRadialGlowTexture('rgba(165, 225, 255, 1.0)', 'rgba(255, 125, 35, 0.72)');
    this.disposables.push(
      shadowTex,
      tirePatchTex,
      brakeGlowTex,
      reverseGlowTex,
      turnGlowTex,
      headlightPoolTex,
      beamTex,
      flameTex
    );

    // 1. Soft under-chassis AO contact shadow (true MultiplyBlending)
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.chassisShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.chassisShadowMesh = new THREE.Mesh(shadowGeo, this.chassisShadowMat);
    this.chassisShadowMesh.renderOrder = 2;
    this.group.add(this.chassisShadowMesh);

    const wheelPatchGeo = new THREE.PlaneGeometry(0.66, 0.88);
    wheelPatchGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const wMat = new THREE.MeshBasicMaterial({
        map: tirePatchTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.88,
        blending: THREE.MultiplyBlending,
        premultipliedAlpha: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      });
      const m = new THREE.Mesh(wheelPatchGeo, wMat);
      m.renderOrder = 3;
      this.wheelShadowMats.push(wMat);
      this.wheelShadowMeshes.push(m);
      this.group.add(m);
      this.disposables.push(wMat);
    }
    this.disposables.push(shadowGeo, this.chassisShadowMat, wheelPatchGeo);

    // 2. Dynamic Brake, Reverse & Turn Signal Lights
    const glowGeo = new THREE.PlaneGeometry(0.68, 0.42);
    this.brakeGlowMat = new THREE.MeshBasicMaterial({
      map: brakeGlowTex,
      color: 0xff2a2a,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.brakeGlowLeft = new THREE.Mesh(glowGeo, this.brakeGlowMat);
    this.brakeGlowRight = new THREE.Mesh(glowGeo, this.brakeGlowMat);
    this.vehicleRig.add(this.brakeGlowLeft, this.brakeGlowRight);

    const auxGeo = new THREE.PlaneGeometry(0.42, 0.28);
    this.reverseGlowMat = new THREE.MeshBasicMaterial({
      map: reverseGlowTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.reverseGlowL = new THREE.Mesh(auxGeo, this.reverseGlowMat);
    this.reverseGlowR = new THREE.Mesh(auxGeo, this.reverseGlowMat);
    this.vehicleRig.add(this.reverseGlowL, this.reverseGlowR);

    this.turnGlowMat = new THREE.MeshBasicMaterial({
      map: turnGlowTex,
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.turnGlowL = new THREE.Mesh(auxGeo, this.turnGlowMat);
    this.turnGlowR = new THREE.Mesh(auxGeo, this.turnGlowMat);
    this.turnGlowL.visible = false;
    this.turnGlowR.visible = false;
    this.vehicleRig.add(this.turnGlowL, this.turnGlowR);

    this.brakeLight = new THREE.PointLight(0xff1e1e, 0, 7.5, 1.8);
    this.vehicleRig.add(this.brakeLight);
    this.disposables.push(glowGeo, auxGeo, this.brakeGlowMat, this.reverseGlowMat, this.turnGlowMat);

    // 3. Headlight SpotLight + Fresnel Volumetric GLSL Cones + Road Beam Pool
    const coneGeo = new THREE.ConeGeometry(2.35, 19.5, 22, 1, true);
    coneGeo.translate(0, -9.75, 0);
    coneGeo.rotateX(-Math.PI / 2);
    this.headlightConeMat = createFresnelBeamMaterial(0xfff4dc, 0.24);
    this.headlightConeL = new THREE.Mesh(coneGeo, this.headlightConeMat);
    this.headlightConeR = new THREE.Mesh(coneGeo, this.headlightConeMat);
    this.headlightConeL.rotation.x = 0.05;
    this.headlightConeR.rotation.x = 0.05;
    this.headlightConeL.renderOrder = 5;
    this.headlightConeR.renderOrder = 5;
    this.headlightGroup.add(this.headlightConeL, this.headlightConeR);

    // Real SpotLight illuminating highway lanes, signs & traffic ahead!
    this.headlightSpot = new THREE.SpotLight(0xe6f4ff, 0, 56, Math.PI * 0.24, 0.52, 1.25);
    this.headlightTarget.position.set(0, -0.8, 22);
    this.headlightGroup.add(this.headlightSpot, this.headlightTarget);
    this.headlightSpot.target = this.headlightTarget;
    this.vehicleRig.add(this.headlightGroup);

    const poolGeo = new THREE.PlaneGeometry(7.2, 22.0);
    poolGeo.rotateX(-Math.PI / 2);
    poolGeo.translate(0, 0, 11.2);
    this.headlightPoolMat = new THREE.MeshBasicMaterial({
      map: headlightPoolTex,
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.headlightPoolMesh = new THREE.Mesh(poolGeo, this.headlightPoolMat);
    this.headlightPoolMesh.renderOrder = 4;
    this.group.add(this.headlightPoolMesh);
    this.disposables.push(coneGeo, this.headlightConeMat, poolGeo, this.headlightPoolMat);

    // 4. Exhaust Backfire Flame Pops
    const flameGeo = new THREE.ConeGeometry(0.11, 0.72, 10, 1, true);
    flameGeo.translate(0, 0.36, 0);
    flameGeo.rotateX(-Math.PI / 2);
    this.flameMat = new THREE.MeshBasicMaterial({
      map: flameTex,
      color: 0xff8a2b,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.flameL = new THREE.Mesh(flameGeo, this.flameMat);
    this.flameR = new THREE.Mesh(flameGeo, this.flameMat);
    this.exhaustLight = new THREE.PointLight(0xff7722, 0, 5.5, 2.0);
    this.exhaustGroup.add(this.flameL, this.flameR, this.exhaustLight);
    this.exhaustGroup.visible = false;
    this.vehicleRig.add(this.exhaustGroup);
    this.disposables.push(flameGeo, this.flameMat);

    // 5. Continuous Per-Wheel Ribbon-Mesh Tire Tracks (6 verts = 2 tris per segment)
    this.ribbonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.disposables.push(this.ribbonMat);

    for (let w = 0; w < 4; w++) {
      const vertCount = RIBBON_SEGMENTS_PER_WHEEL * 6;
      const positions = new Float32Array(vertCount * 3);
      const colors = new Float32Array(vertCount * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const mesh = new THREE.Mesh(geo, this.ribbonMat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.disposables.push(geo);
      this.wheelRibbons.push({
        mesh,
        geo,
        positions,
        colors,
        cursor: 0,
        hasPrev: false,
        prevLx: 0,
        prevLy: -999,
        prevLz: 0,
        prevRx: 0,
        prevRy: -999,
        prevRz: 0,
        prevCx: 0,
        prevCz: 0,
      });
    }

    // 6. Rear-Tire Ballistic Gravel & Dust Debris Kick-Up System
    const gravelGeo = new THREE.DodecahedronGeometry(0.065, 0);
    this.gravelMat = new THREE.MeshStandardMaterial({
      color: 0x9c8668,
      roughness: 0.92,
      metalness: 0.04,
    });
    this.gravelInst = new THREE.InstancedMesh(gravelGeo, this.gravelMat, GRAVEL_PARTICLE_COUNT);
    this.gravelInst.frustumCulled = false;
    for (let i = 0; i < GRAVEL_PARTICLE_COUNT; i++) {
      this.gravelPellets.push({
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        life: 0,
        maxLife: 0.5,
        scale: 1,
      });
    }
    this.group.add(this.gravelInst);
    this.disposables.push(gravelGeo, this.gravelMat);

    this.clearSkidMarks();
  }

  public clearSkidMarks(): void {
    for (let w = 0; w < this.wheelRibbons.length; w++) {
      const rb = this.wheelRibbons[w];
      rb.positions.fill(-999);
      rb.colors.fill(0);
      rb.cursor = 0;
      rb.hasPrev = false;
      (rb.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (rb.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }

    this.gravelDummy.position.set(0, -999, 0);
    this.gravelDummy.scale.set(0.001, 0.001, 0.001);
    this.gravelDummy.updateMatrix();
    for (let i = 0; i < GRAVEL_PARTICLE_COUNT; i++) {
      this.gravelPellets[i].life = 0;
      this.gravelInst.setMatrixAt(i, this.gravelDummy.matrix);
    }
    this.gravelInst.instanceMatrix.needsUpdate = true;
  }

  private pushRibbonSegment(
    rb: WheelRibbonTrack,
    wx: number,
    wy: number,
    wz: number,
    rightX: number,
    rightZ: number,
    halfWidth: number,
    colorHex: number
  ): void {
    const lx = wx - rightX * halfWidth;
    const lz = wz - rightZ * halfWidth;
    const rx = wx + rightX * halfWidth;
    const rz = wz + rightZ * halfWidth;
    const yOff = wy + 0.052;

    if (!rb.hasPrev) {
      rb.hasPrev = true;
      rb.prevLx = lx;
      rb.prevLy = yOff;
      rb.prevLz = lz;
      rb.prevRx = rx;
      rb.prevRy = yOff;
      rb.prevRz = rz;
      rb.prevCx = wx;
      rb.prevCz = wz;
      return;
    }

    const dist = Math.hypot(wx - rb.prevCx, wz - rb.prevCz);
    if (dist < 0.24) return;
    if (dist > 6.5) {
      // Teleport / reset break — restart strip cleanly without stretching across map
      rb.prevLx = lx;
      rb.prevLy = yOff;
      rb.prevLz = lz;
      rb.prevRx = rx;
      rb.prevRy = yOff;
      rb.prevRz = rz;
      rb.prevCx = wx;
      rb.prevCz = wz;
      return;
    }

    const base = rb.cursor * 18; // 6 vertices * 3 floats
    const p = rb.positions;
    // Triangle 1: prevL -> prevR -> curR
    p[base] = rb.prevLx;
    p[base + 1] = rb.prevLy;
    p[base + 2] = rb.prevLz;
    p[base + 3] = rb.prevRx;
    p[base + 4] = rb.prevRy;
    p[base + 5] = rb.prevRz;
    p[base + 6] = rx;
    p[base + 7] = yOff;
    p[base + 8] = rz;
    // Triangle 2: prevL -> curR -> curL
    p[base + 9] = rb.prevLx;
    p[base + 10] = rb.prevLy;
    p[base + 11] = rb.prevLz;
    p[base + 12] = rx;
    p[base + 13] = yOff;
    p[base + 14] = rz;
    p[base + 15] = lx;
    p[base + 16] = yOff;
    p[base + 17] = lz;

    this.tmpTrackColor.setHex(colorHex);
    const c = rb.colors;
    for (let k = 0; k < 6; k++) {
      c[base + k * 3] = this.tmpTrackColor.r;
      c[base + k * 3 + 1] = this.tmpTrackColor.g;
      c[base + k * 3 + 2] = this.tmpTrackColor.b;
    }

    rb.prevLx = lx;
    rb.prevLy = yOff;
    rb.prevLz = lz;
    rb.prevRx = rx;
    rb.prevRy = yOff;
    rb.prevRz = rz;
    rb.prevCx = wx;
    rb.prevCz = wz;

    rb.cursor = (rb.cursor + 1) % RIBBON_SEGMENTS_PER_WHEEL;
    (rb.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (rb.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  private spawnGravelPellet(
    wx: number,
    wy: number,
    wz: number,
    sinH: number,
    cosH: number,
    speedMs: number
  ): void {
    const pel = this.gravelPellets[this.gravelCursor];
    this.gravelCursor = (this.gravelCursor + 1) % GRAVEL_PARTICLE_COUNT;
    const ejectSpeed = Math.min(18, Math.max(4.5, Math.abs(speedMs) * 0.42)) * (0.7 + Math.random() * 0.6);
    const spread = (Math.random() - 0.5) * 3.8;
    pel.x = wx + (Math.random() - 0.5) * 0.24;
    pel.y = wy + 0.14;
    pel.z = wz + (Math.random() - 0.5) * 0.24;
    pel.vx = -sinH * ejectSpeed + cosH * spread;
    pel.vy = 2.4 + Math.random() * 3.6 + Math.min(2.5, Math.abs(speedMs) * 0.06);
    pel.vz = -cosH * ejectSpeed - sinH * spread;
    pel.rx = Math.random() * Math.PI;
    pel.ry = Math.random() * Math.PI;
    pel.maxLife = 0.42 + Math.random() * 0.36;
    pel.life = pel.maxLife;
    pel.scale = 0.65 + Math.random() * 1.15;
  }

  public update(state: DriveVehicleFXState): void {
    const {
      vehicle,
      x,
      y,
      z,
      groundY,
      heading,
      pitch,
      roll,
      isNight,
      forceHeadlights,
      skidColorHex = 0x0b0d11,
      onAsphalt = true,
      gravelColorHex,
      isBraking,
      isReversing = false,
      turnSignal = 0,
      timeSec = 0,
      isSliding,
      forwardSpeedMs,
      upshiftPopTimer,
      wheelTravel,
      dt,
      getGroundHeight,
    } = state;
    const headlightsOn = isNight || Boolean(forceHeadlights);
    if (typeof gravelColorHex === 'number') {
      this.gravelMat.color.setHex(gravelColorHex);
    } else if (typeof skidColorHex === 'number') {
      this.gravelMat.color.setHex(onAsphalt ? 0x4b463f : skidColorHex);
    }

    const dims = vehicle.spec.dims;
    const isMoto = vehicle.isMoto;
    const isEV = vehicle.spec.engineType === 'electric';
    const halfL = dims.length * 0.5;
    const halfW = dims.width * 0.5;

    this.vehicleRig.position.set(x, y, z);
    this.vehicleRig.rotation.order = 'YXZ';
    this.vehicleRig.rotation.set(pitch, heading, roll);

    // 1. Under-chassis MultiplyBlending AO Contact Shadow (tightens & darkens under load)
    const heightAboveRoad = Math.max(0, y - groundY);
    const shadowFade = THREE.MathUtils.clamp(1 - heightAboveRoad / 1.9, 0.08, 1);
    const spreadScale = 1 + heightAboveRoad * 0.16;

    this.chassisShadowMesh.position.set(x, groundY + 0.045, z);
    this.chassisShadowMesh.rotation.set(0, heading, 0);
    this.chassisShadowMesh.scale.set(
      (isMoto ? dims.width * 1.35 : dims.width * 1.26) * spreadScale,
      1,
      dims.length * 1.15 * spreadScale
    );
    // In MultiplyBlending, color lerping from dark gray toward white fades the shadow cleanly
    const chassisShade = THREE.MathUtils.lerp(1.0, isNight ? 0.34 : 0.12, shadowFade);
    this.chassisShadowMat.color.setRGB(chassisShade, chassisShade, chassisShade);

    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    const wheelCoords: Array<{ lx: number; lz: number; front: boolean }> =
      vehicle.wheelNodes.length > 0
        ? vehicle.wheelNodes.slice(0, 4).map((w) => ({ lx: w.localX, lz: w.localZ, front: w.front }))
        : isMoto
          ? [
              { lx: 0, lz: dims.wheelbase * 0.5, front: true },
              { lx: 0, lz: -dims.wheelbase * 0.5, front: false },
            ]
          : [
              { lx: dims.width * 0.42, lz: dims.wheelbase * 0.5, front: true },
              { lx: -dims.width * 0.42, lz: dims.wheelbase * 0.5, front: true },
              { lx: dims.width * 0.42, lz: -dims.wheelbase * 0.5, front: false },
              { lx: -dims.width * 0.42, lz: -dims.wheelbase * 0.5, front: false },
            ];

    for (let i = 0; i < 4; i++) {
      const m = this.wheelShadowMeshes[i];
      const wMat = this.wheelShadowMats[i];
      if (i < wheelCoords.length) {
        const wc = wheelCoords[i];
        const wx = x + wc.lx * cosH + wc.lz * sinH;
        const wz = z - wc.lx * sinH + wc.lz * cosH;
        const wy = getGroundHeight(wx, wz);
        // Suspension compression (+travel = wheel pushed into arch) tightens & darkens contact patch
        const comp = THREE.MathUtils.clamp((wheelTravel?.[i] ?? 0) * 6.5, -0.35, 0.55);
        const tighten = 1.0 - comp * 0.24;
        const wheelShade = THREE.MathUtils.lerp(1.0, Math.max(0.05, 0.16 - comp * 0.14), shadowFade);
        wMat.color.setRGB(wheelShade, wheelShade, wheelShade);
        m.visible = true;
        m.position.set(wx, wy + 0.052, wz);
        m.rotation.set(0, heading, 0);
        m.scale.set((isMoto ? 0.65 : 1.04) * tighten, 1, (isMoto ? 0.92 : 1.1) * tighten);
      } else {
        m.visible = false;
      }
    }

    // 2. Dynamic Emissive Brake Lights, White Reverse Lights & Sequential Amber Turn Signals
    const tailY = isMoto ? dims.height * 0.66 : dims.height * 0.46;
    const tailZ = -halfL - 0.03;
    const tailX = isMoto ? 0.0 : halfW * 0.66;
    this.brakeGlowLeft.position.set(-tailX, tailY, tailZ);
    this.brakeGlowRight.position.set(tailX, tailY, tailZ);
    this.brakeGlowRight.visible = !isMoto;

    const brakeAlpha = isBraking ? 0.98 : headlightsOn ? 0.42 : 0.14;
    const brakeScale = isBraking ? 1.38 : 0.85;
    this.brakeGlowMat.opacity = brakeAlpha;
    this.brakeGlowLeft.scale.setScalar(brakeScale);
    this.brakeGlowRight.scale.setScalar(brakeScale);

    this.brakeLight.position.set(0, tailY, tailZ - 0.35);
    this.brakeLight.intensity = isBraking ? (headlightsOn ? 5.2 : 2.6) : headlightsOn ? 1.15 : 0;

    // White Reverse Lights
    this.reverseGlowL.visible = isReversing;
    this.reverseGlowR.visible = isReversing && !isMoto;
    if (isReversing) {
      this.reverseGlowMat.opacity = 0.92;
      this.reverseGlowL.position.set(-tailX * 0.72, tailY - 0.04, tailZ - 0.01);
      this.reverseGlowR.position.set(tailX * 0.72, tailY - 0.04, tailZ - 0.01);
    }

    // Sequential Amber Turn Signals
    const blinkOn = Math.sin(timeSec * Math.PI * 5.2) > 0;
    this.turnGlowL.visible = !isMoto && turnSignal > 0 && blinkOn;
    this.turnGlowR.visible = !isMoto && turnSignal < 0 && blinkOn;
    if (this.turnGlowL.visible) {
      this.turnGlowL.position.set(tailX + 0.12, tailY, tailZ - 0.01);
    }
    if (this.turnGlowR.visible) {
      this.turnGlowR.position.set(-tailX - 0.12, tailY, tailZ - 0.01);
    }

    if (vehicle.mats?.taillight) {
      vehicle.mats.taillight.emissiveIntensity = isBraking ? 3.2 : headlightsOn ? 2.1 : 0.45;
    }
    if (vehicle.mats?.headlight) {
      vehicle.mats.headlight.emissive.setHex(0xfff2d6);
      vehicle.mats.headlight.emissiveIntensity = headlightsOn ? 2.0 : 0.35;
    }

    // 3. Headlight SpotLight + Subtle Volumetric Cones + Road Projection Pool (zero bumper washout)
    const headY = isMoto ? dims.height * 0.62 : dims.height * 0.42;
    const headZ = halfL + 0.08;
    const headX = isMoto ? 0 : halfW * 0.62;
    this.headlightGroup.visible = headlightsOn;
    this.headlightPoolMesh.visible = headlightsOn;
    if (headlightsOn) {
      this.headlightConeL.position.set(-headX, headY, headZ);
      this.headlightConeR.position.set(headX, headY, headZ);
      this.headlightConeR.visible = !isMoto;
      this.headlightConeMat.uniforms.uColor.value.setHex(0xfff4dc);
      this.headlightConeMat.uniforms.uOpacity.value = isNight ? 0.24 : 0.16;

      this.headlightSpot.color.setHex(0xfff5e0);
      this.headlightSpot.position.set(0, headY + 0.25, headZ + 0.35);
      this.headlightTarget.position.set(0, -1.2, headZ + 26);
      this.headlightSpot.intensity = 11.5;

      const frontGroundY = getGroundHeight(x + sinH * 8.0, z + cosH * 8.0);
      this.headlightPoolMesh.position.set(
        x + sinH * (halfL + 0.1),
        Math.max(groundY, frontGroundY) + 0.055,
        z + cosH * (halfL + 0.1)
      );
      this.headlightPoolMesh.rotation.set(0, heading, 0);
      this.headlightPoolMat.color.setHex(0xfff3d8);
      this.headlightPoolMat.opacity = 0.36 * shadowFade;
    } else {
      this.headlightSpot.intensity = 0;
    }

    // 4. Exhaust Heat / Backfire Flame Pops on Upshifts & Launch Control
    const showFlame = !isEV && upshiftPopTimer > 0.005;
    this.exhaustGroup.visible = showFlame;
    if (showFlame) {
      const flick = 0.72 + Math.random() * 0.55;
      const intensity = Math.min(1, upshiftPopTimer * 7.5);
      const exY = isMoto ? dims.wheelRadius * 1.15 : dims.groundClearance + 0.16;
      const exX = isMoto ? 0.18 : halfW * 0.46;
      const exZ = -halfL - 0.04;

      this.flameL.position.set(-exX, exY, exZ);
      this.flameR.position.set(exX, exY, exZ);
      this.flameL.visible = !isMoto;
      this.flameL.scale.set(0.85 * flick, 0.85 * flick, (0.7 + intensity * 1.1) * flick);
      this.flameR.scale.set(0.85 * flick, 0.85 * flick, (0.7 + intensity * 1.1) * flick);
      this.flameMat.opacity = 0.92 * intensity;
      this.flameMat.color.setHex(Math.random() > 0.45 ? 0x60a5fa : 0xff7b22);

      this.exhaustLight.position.set(0, exY + 0.15, exZ - 0.5);
      this.exhaustLight.intensity = 4.2 * intensity * flick;
    } else {
      this.exhaustLight.intensity = 0;
    }

    // 5. Continuous Per-Wheel Ribbon-Mesh Tire Tracks (asphalt rubber + off-road sand/snow/dirt ruts)
    const hardBraking = isBraking && Math.abs(forwardSpeedMs) > 9.5;
    const offroadRuts = !onAsphalt && Math.abs(forwardSpeedMs) > 3.2;
    const trackGrounded = heightAboveRoad < 0.18 && Math.abs(forwardSpeedMs) > 2.8;
    const trackHalfW = isMoto ? 0.11 : onAsphalt ? 0.165 : 0.21;

    for (let i = 0; i < 4; i++) {
      const rb = this.wheelRibbons[i];
      if (i >= wheelCoords.length) {
        rb.hasPrev = false;
        continue;
      }
      const wc = wheelCoords[i];
      const shouldDraw =
        trackGrounded &&
        (offroadRuts || hardBraking || (isSliding && (!wc.front || isMoto)));

      if (shouldDraw) {
        const wx = x + wc.lx * cosH + wc.lz * sinH;
        const wz = z - wc.lx * sinH + wc.lz * cosH;
        const wy = getGroundHeight(wx, wz);
        this.pushRibbonSegment(rb, wx, wy, wz, cosH, -sinH, trackHalfW, skidColorHex);
      } else {
        rb.hasPrev = false;
      }
    }

    // 6. Rear-Tire Ballistic Gravel / Snow / Sand Debris Kick-Up
    const kickIntensity =
      heightAboveRoad < 0.22 && Math.abs(forwardSpeedMs) > 6.0
        ? !onAsphalt
          ? isSliding
            ? 2.2
            : 1.25
          : isSliding
            ? 0.9
            : 0
        : 0;
    if (kickIntensity > 0) {
      this.gravelSpawnAccum += dt * 36 * kickIntensity;
      while (this.gravelSpawnAccum >= 1.0) {
        this.gravelSpawnAccum -= 1.0;
        for (let i = 0; i < wheelCoords.length; i++) {
          const wc = wheelCoords[i];
          if (wc.front && !isMoto) continue;
          const wx = x + wc.lx * cosH + wc.lz * sinH;
          const wz = z - wc.lx * sinH + wc.lz * cosH;
          const wy = getGroundHeight(wx, wz);
          this.spawnGravelPellet(wx, wy, wz, sinH, cosH, forwardSpeedMs);
        }
      }
    }

    let anyGravelAlive = false;
    for (let i = 0; i < GRAVEL_PARTICLE_COUNT; i++) {
      const pel = this.gravelPellets[i];
      if (pel.life > 0) {
        pel.life -= dt;
        pel.vy -= 14.5 * dt;
        pel.x += pel.vx * dt;
        pel.y += pel.vy * dt;
        pel.z += pel.vz * dt;
        pel.rx += 7.5 * dt;
        pel.ry += 5.2 * dt;
        const fade = Math.max(0, pel.life / pel.maxLife);
        this.gravelDummy.position.set(pel.x, pel.y, pel.z);
        this.gravelDummy.rotation.set(pel.rx, pel.ry, 0);
        this.gravelDummy.scale.setScalar(pel.scale * (0.4 + fade * 0.6));
        this.gravelDummy.updateMatrix();
        this.gravelInst.setMatrixAt(i, this.gravelDummy.matrix);
        anyGravelAlive = true;
      } else if (pel.y > -500) {
        pel.y = -999;
        this.gravelDummy.position.set(0, -999, 0);
        this.gravelDummy.scale.set(0.001, 0.001, 0.001);
        this.gravelDummy.updateMatrix();
        this.gravelInst.setMatrixAt(i, this.gravelDummy.matrix);
        anyGravelAlive = true;
      }
    }
    if (anyGravelAlive) {
      this.gravelInst.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
