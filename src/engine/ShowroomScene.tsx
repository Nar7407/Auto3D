import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { resolveVehicleGlb } from '../services/glbStorageService';
import {
  loadGlbBlobAsBuiltVehicle,
  preloadModelDecoders,
  type GlbLoadStage,
} from '../services/ModelLoaderService';
import type {
  BuiltVehicle,
  DriveControlsInput,
  DriveEnvironmentId,
  DriveTelemetry,
  MeshTelemetry,
  PartInspectionInfo,
  SubAssemblyKey,
  VehicleSpec,
  ViewMode,
  XRaySubsystem,
} from '../types/vehicle';
import { disposeVehicle, getSharedTextures, MODE_MATS } from './materials';
import {
  DRIVE_ENV_VISUALS,
  DriveEnvironmentPMREMManager,
} from './physics/DriveEnvironmentPBR';
import {
  buildDriveEnvironment,
  DriveSimulator,
  type DriveWorldEnvironment,
} from './physics/DriveSimulator';
import { applyVehicleViewMode, buildVehicleModel } from './VehicleFactory';

export interface VehicleLoadedInfo {
  isGlb: boolean;
  meshTelemetry: MeshTelemetry;
  partInfos: Record<SubAssemblyKey, PartInspectionInfo>;
}

interface ShowroomSceneProps {
  vehicle: VehicleSpec;
  paintIndex: number;
  trimIndex: number;
  glbVersion: number;
  viewMode: ViewMode;
  exploded: boolean;
  explodeAmount: number;
  selectedPartKey: SubAssemblyKey | null;
  isolatePartKey: SubAssemblyKey | null;
  windTunnel: boolean;
  xrayFilters: Record<XRaySubsystem, boolean>;
  turntable: boolean;
  driving: boolean;
  driveEnvironment: DriveEnvironmentId;
  hoodCam: boolean;
  audioEnabled: boolean;
  resetSignal: number;
  driveControlsRef: React.MutableRefObject<DriveControlsInput>;
  onTelemetry: (telemetry: DriveTelemetry) => void;
  onSelectPart: (key: SubAssemblyKey | null) => void;
  onVehicleLoaded: (info: VehicleLoadedInfo) => void;
  onDropGlbFile: (file: File) => void;
}

const STUDIO_BG = new THREE.Color('#0c1018');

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
  }>;
  dispose: () => void;
}

function buildWindTunnelRig(spec: VehicleSpec): WindTunnelRig {
  const group = new THREE.Group();
  group.name = 'wind_tunnel_streamlines';

  const L = spec.dims.length;
  const W = spec.dims.width;
  const H = spec.dims.height;
  const halfL = L * 0.5;
  const halfW = W * 0.5;

  const lines: WindTunnelRig['lines'] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.LineBasicMaterial[] = [];

  const STREAM_PTS = 44;
  const xOffsets = [-0.72, -0.36, 0, 0.36, 0.72];
  const layers = [
    { yScale: 0.32, color: 0x38bdf8, opacity: 0.72 },
    { yScale: 0.74, color: 0x10b981, opacity: 0.82 },
    { yScale: 1.06, color: 0x67e8f9, opacity: 0.68 },
  ];

  let idx = 0;
  for (const layer of layers) {
    for (const xFrac of xOffsets) {
      const basePts: THREE.Vector3[] = [];
      const xBase = xFrac * halfW * 1.12;
      const centerWeight = 1 - Math.min(1, Math.abs(xFrac));

      for (let i = 0; i < STREAM_PTS; i++) {
        const t = i / (STREAM_PTS - 1);
        // Flow from front (+Z) over vehicle to rear wake (-Z)
        const z = THREE.MathUtils.lerp(halfL + 1.85, -halfL - 2.4, t);
        const normZ = z / Math.max(0.5, halfL);

        // Smooth aerodynamic arch over hood, windshield, roof & wake vortex behind tail
        let lift = 0;
        if (Math.abs(normZ) < 1.25) {
          const bodyBell = Math.cos(THREE.MathUtils.clamp((normZ + 0.12) * 1.25, -Math.PI * 0.5, Math.PI * 0.5));
          lift = Math.max(0, bodyBell) * H * (0.45 + centerWeight * 0.42);
        }
        const sideDeflect =
          Math.abs(normZ) < 1.1 && Math.abs(xFrac) > 0.1
            ? Math.sign(xFrac) * Math.cos(normZ * 1.2) * halfW * 0.24
            : 0;
        const wakeDrop = normZ < -0.95 ? Math.sin((normZ + 0.95) * 3.2) * 0.08 * centerWeight : 0;

        const y = Math.max(0.14, H * layer.yScale * 0.55 + lift + wakeDrop);
        basePts.push(new THREE.Vector3(xBase + sideDeflect, y, z));
      }

      const geo = new THREE.BufferGeometry().setFromPoints(basePts);
      const mat = new THREE.LineBasicMaterial({
        color: layer.color,
        transparent: true,
        opacity: layer.opacity,
      });
      const line = new THREE.Line(geo, mat);
      group.add(line);
      geos.push(geo);
      mats.push(mat);
      lines.push({
        basePts,
        geo,
        phase: idx * 0.65,
        speed: 4.5 + (idx % 3) * 0.8,
      });
      idx++;
    }
  }

  return {
    group,
    lines,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export const ShowroomScene: React.FC<ShowroomSceneProps> = ({
  vehicle,
  paintIndex,
  trimIndex,
  glbVersion,
  viewMode,
  exploded,
  explodeAmount,
  selectedPartKey,
  isolatePartKey,
  windTunnel,
  xrayFilters,
  turntable,
  driving,
  driveEnvironment,
  hoodCam,
  audioEnabled,
  resetSignal,
  driveControlsRef,
  onTelemetry,
  onSelectPart,
  onVehicleLoaded,
  onDropGlbFile,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const [dragHover, setDragHover] = useState(false);
  const [glbLoadStage, setGlbLoadStage] = useState<GlbLoadStage | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const studioEnvRtRef = useRef<THREE.WebGLRenderTarget | null>(null);
  const drivePmremRef = useRef<DriveEnvironmentPMREMManager | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const builtRef = useRef<BuiltVehicle | null>(null);
  const windRigRef = useRef<WindTunnelRig | null>(null);
  const studioGroupRef = useRef<THREE.Group | null>(null);
  const softboxesRef = useRef<THREE.Group | null>(null);
  const driveWorldRef = useRef<DriveWorldEnvironment | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const driveSimRef = useRef<DriveSimulator>(new DriveSimulator());
  const isSoftGlRef = useRef<boolean>(false);

  const propsRef = useRef({
    vehicle,
    paintIndex,
    trimIndex,
    viewMode,
    exploded,
    explodeAmount,
    selectedPartKey,
    isolatePartKey,
    windTunnel,
    xrayFilters,
    turntable,
    driving,
    driveEnvironment,
    hoodCam,
    audioEnabled,
  });
  propsRef.current = {
    vehicle,
    paintIndex,
    trimIndex,
    viewMode,
    exploded,
    explodeAmount,
    selectedPartKey,
    isolatePartKey,
    windTunnel,
    xrayFilters,
    turntable,
    driving,
    driveEnvironment,
    hoodCam,
    audioEnabled,
  };

  const onTelemetryRef = useRef(onTelemetry);
  onTelemetryRef.current = onTelemetry;
  const onSelectPartRef = useRef(onSelectPart);
  onSelectPartRef.current = onSelectPart;
  const onVehicleLoadedRef = useRef(onVehicleLoaded);
  onVehicleLoadedRef.current = onVehicleLoaded;

  const camTransitionRef = useRef({
    active: false,
    pos: new THREE.Vector3(4.85, 2.05, 5.25),
    target: new THREE.Vector3(0, 0.72, 0),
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

  const frameCamera = (isMoto: boolean) => {
    const controls = controlsRef.current;
    camTransitionRef.current.active = true;
    if (isMoto) {
      camTransitionRef.current.pos.set(2.85, 1.32, 3.05);
      camTransitionRef.current.target.set(0, 0.58, 0);
      if (controls) {
        controls.minDistance = 1.4;
        controls.maxDistance = 9.5;
      }
    } else {
      camTransitionRef.current.pos.set(4.85, 2.05, 5.25);
      camTransitionRef.current.target.set(0, 0.72, 0);
      if (controls) {
        controls.minDistance = 2.4;
        controls.maxDistance = 15.5;
      }
    }
  };

  const focusCameraOnPart = (partKey: SubAssemblyKey) => {
    const built = builtRef.current;
    const camera = cameraRef.current;
    if (!built || !camera) return;
    const group = built.parts[partKey];
    if (!group) return;
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) return;

    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    const dir = camera.position.clone().sub(center);
    if (dir.lengthSq() < 0.01) dir.set(1, 0.45, 1);
    dir.normalize();
    const dist = Math.max(2.1, size.length() * 1.65);

    camTransitionRef.current.active = true;
    camTransitionRef.current.target.copy(center);
    camTransitionRef.current.pos.copy(center).addScaledVector(dir, dist);
    camTransitionRef.current.pos.y = Math.max(0.55, camTransitionRef.current.pos.y);
  };

  const applyPaintToBuilt = (built: BuiltVehicle, pIdx: number) => {
    const p = built.spec.paints[pIdx] || built.spec.paints[0];
    if (!p) return;
    for (const mat of built.paintMaterials) {
      mat.color.set(p.hex);
      if (mat === built.mats.paint) {
        mat.metalness = p.metalness ?? 0.78;
        mat.roughness = p.roughness ?? 0.18;
      }
      mat.needsUpdate = true;
    }
  };

  const rebuildExplodeLabels = (built: BuiltVehicle) => {
    const svg = svgRef.current;
    const labels = labelsRef.current;
    if (!svg || !labels) return;
    svg.innerHTML = '';
    labels.innerHTML = '';
    labelNodesRef.current = [];

    for (const def of built.subDefs) {
      // Only show labels for sub-assemblies that actually contain geometry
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
  };

  const rebuildWindTunnelForVehicle = (scene: THREE.Scene, spec: VehicleSpec) => {
    if (windRigRef.current) {
      scene.remove(windRigRef.current.group);
      windRigRef.current.dispose();
      windRigRef.current = null;
    }
    const rig = buildWindTunnelRig(spec);
    rig.group.visible =
      !propsRef.current.driving &&
      propsRef.current.viewMode === 'wireframe' &&
      propsRef.current.windTunnel;
    scene.add(rig.group);
    windRigRef.current = rig;
  };

  const applyDriveEnvironmentLighting = (envId: DriveEnvironmentId) => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    const hemi = hemiLightRef.current;
    const key = keyLightRef.current;
    const rim = rimLightRef.current;
    const pmremMgr = drivePmremRef.current;
    if (!scene || !hemi || !key) return;

    const vis = DRIVE_ENV_VISUALS[envId];
    if (pmremMgr) {
      const entry = pmremMgr.getEnvEntry(envId);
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
      rim.intensity = vis.hasNeonHorizon ? 0.42 : 0.2;
      rim.color.setHex(vis.hasNeonHorizon ? 0x38bdf8 : vis.hemiSky);
    }
    if (renderer) {
      renderer.toneMappingExposure = vis.exposure;
    }
  };

  // 1. Initialize Three.js WebGLRenderer, Studio Lights, Environment & Animation Loop once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoft = detectSoftwareWebGL();
    isSoftGlRef.current = isSoft;

    const scene = new THREE.Scene();
    scene.background = STUDIO_BG.clone();
    scene.fog = new THREE.FogExp2(STUDIO_BG.getHex(), 0.022);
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
    renderer.toneMappingExposure = 1.05;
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

    // Preload singleton DRACOLoader (WASM Web Workers), MeshoptDecoder, and KTX2Loader once at startup
    preloadModelDecoders(renderer);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    studioEnvRtRef.current = envRT;
    roomEnv.dispose();
    pmrem.dispose();

    const drivePmrem = new DriveEnvironmentPMREMManager(renderer);
    drivePmremRef.current = drivePmrem;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2.4;
    controls.maxDistance = 15.5;
    controls.target.set(0, 0.72, 0);
    controls.autoRotate = propsRef.current.turntable && !isSoft;
    controls.autoRotateSpeed = 0.65;
    controls.addEventListener('start', () => {
      camTransitionRef.current.active = false;
    });
    controlsRef.current = controls;

    // 3-Point Studio Lighting + RectAreaLight Softboxes (upgraded to 2048x2048 PCFSoftShadowMap)
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e2430, 0.85);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const key = new THREE.DirectionalLight(0xfff5e4, 2.15);
    key.position.set(7.5, 11.5, 6.5);
    key.castShadow = !isSoft;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -6.5;
    key.shadow.camera.right = 6.5;
    key.shadow.camera.top = 6.5;
    key.shadow.camera.bottom = -6.5;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 36;
    key.shadow.bias = -0.00025;
    key.shadow.normalBias = 0.025;
    key.shadow.radius = 2.5;
    scene.add(key);
    scene.add(key.target);
    keyLightRef.current = key;

    const rim = new THREE.DirectionalLight(0xbfdbfe, 0.95);
    rim.position.set(-7.5, 6.0, -7.0);
    scene.add(rim);
    rimLightRef.current = rim;

    const softboxes = new THREE.Group();
    if (!isSoft) {
      RectAreaLightUniformsLib.init();
      const topSoft = new THREE.RectAreaLight(0xffffff, 2.4, 8, 4.5);
      topSoft.position.set(0, 5.4, 0);
      topSoft.lookAt(0, 0, 0);
      softboxes.add(topSoft);
    }
    scene.add(softboxes);
    softboxesRef.current = softboxes;

    // Studio Showroom Floor + Contact Shadow
    const tex = getSharedTextures();
    const studioGroup = new THREE.Group();
    const floorGeo = new THREE.CircleGeometry(38, 64);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: tex.studioFloor,
      roughness: 0.42,
      metalness: 0.25,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    studioGroup.add(floorMesh);

    const shadowPlaneGeo = new THREE.PlaneGeometry(5.6, 5.6);
    shadowPlaneGeo.rotateX(-Math.PI / 2);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: tex.contactShadow,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    contactShadow.position.y = 0.008;
    studioGroup.add(contactShadow);
    scene.add(studioGroup);
    studioGroupRef.current = studioGroup;

    // 5-World Streaming Driving Environment (hidden until Drive Mode is activated)
    const driveWorld = buildDriveEnvironment(propsRef.current.driveEnvironment);
    scene.add(driveWorld.group);
    driveWorldRef.current = driveWorld;

    // Raycast Part Picking on 3D Canvas in Exploded View
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };
    const onPointerUp = (ev: PointerEvent) => {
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
        const pk = hitMesh.object.userData.partKey as SubAssemblyKey;
        onSelectPartRef.current(pk);
        focusCameraOnPart(pk);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // 60 FPS Render Loop (with Software-WebGL fenceSync guard)
    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let lastTime = performance.now();
    let lastTelemetryPush = 0;
    let elapsedSec = 0;
    const anchorVec = new THREE.Vector3();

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
        const tel = driveSimRef.current.step(
          dt,
          built,
          p.trimIndex,
          driveControlsRef.current,
          driveWorldRef.current,
          camera,
          key,
          { hoodCam: p.hoodCam, audioEnabled: p.audioEnabled, timeSec: elapsedSec }
        );
        if (now - lastTelemetryPush > 55) {
          lastTelemetryPush = now;
          onTelemetryRef.current(tel);
        }
      } else {
        if (camTransitionRef.current.active) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, camTransitionRef.current.pos.x, 5.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, camTransitionRef.current.pos.y, 5.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, camTransitionRef.current.pos.z, 5.5, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, camTransitionRef.current.target.x, 5.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, camTransitionRef.current.target.y, 5.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, camTransitionRef.current.target.z, 5.5, dt);
          if (camera.position.distanceTo(camTransitionRef.current.pos) < 0.04) {
            camTransitionRef.current.active = false;
          }
        }
        controls.update();

        // Live Thermal Sinusoidal Pulse in X-Ray Mode
        if (p.viewMode === 'xray') {
          MODE_MATS.xrayEngine.emissiveIntensity = 1.15 + Math.sin(elapsedSec * 3.4) * 0.28;
          MODE_MATS.xrayBattery.emissiveIntensity = 1.05 + Math.cos(elapsedSec * 2.6) * 0.24;
        }

        // Animated Wind Tunnel Airflow Streamlines in Wireframe Mode
        if (windRigRef.current && windRigRef.current.group.visible) {
          for (const sl of windRigRef.current.lines) {
            const attr = sl.geo.attributes.position as THREE.BufferAttribute;
            for (let i = 0; i < sl.basePts.length; i++) {
              const bp = sl.basePts[i];
              const wave = Math.sin(elapsedSec * sl.speed + i * 0.35 + sl.phase) * 0.032;
              attr.setY(i, bp.y + wave);
            }
            attr.needsUpdate = true;
          }
        }

        // Smooth Exploded View Interpolation + Strict Floor Clamping (minY >= 0.05) + Clickable SVG Labels
        if (built) {
          const targetE = p.exploded ? THREE.MathUtils.clamp(p.explodeAmount, 0, 1) : 0;
          const prevE = explodeProgressRef.current;
          const nextE = THREE.MathUtils.damp(prevE, targetE, 4.5, dt);
          explodeProgressRef.current = Math.abs(nextE - targetE) < 0.002 ? targetE : nextE;
          const e = explodeProgressRef.current;

          // Compute required global root lift so NO sub-assembly ever sinks below studio floor y = 0.05
          let lowestProjectedY = 0.05;
          for (const def of built.subDefs) {
            const baseMinY = def.baseMinY ?? 0;
            const projectedMinY = baseMinY + def.offset[1] * e;
            if (projectedMinY < lowestProjectedY) {
              lowestProjectedY = projectedMinY;
            }
          }
          const requiredLift = e > 0.005 ? Math.max(0, 0.05 - lowestProjectedY) : 0;
          built.root.position.y = requiredLift;

          // Reveal internal GLB powertrain cleanly as soon as vehicle starts exploding
          if (built.isGlb && p.viewMode !== 'xray') {
            const showInternal = e > 0.04;
            for (const item of built.meshMeta) {
              if (item.mesh.userData.internalOnly) {
                item.mesh.visible = showInternal;
              }
            }
          }

          for (const def of built.subDefs) {
            const baseMinY = def.baseMinY ?? 0;
            const rawY = def.offset[1] * e;
            const clampedY =
              e > 0.005 ? Math.max(rawY, 0.05 - requiredLift - baseMinY) : 0;
            built.parts[def.key].position.set(
              def.offset[0] * e,
              clampedY,
              def.offset[2] * e
            );
          }

          if (Math.abs(e - prevE) > 0.001) {
            renderer.shadowMap.needsUpdate = true;
          }

          const showLabels = e > 0.14 && !p.driving;
          const w = container.clientWidth;
          const h = container.clientHeight;
          const cx = w * 0.5;
          const cy = h * 0.5;

          for (const ln of labelNodesRef.current) {
            if (!showLabels) {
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
            const push = built.isMoto ? 66 : 82;
            const lx = THREE.MathUtils.clamp(ax + (dx / mag) * push, 78, w - 78);
            const ly = THREE.MathUtils.clamp(ay + (dy / mag) * push, 110, h - 165);
            const alpha = Math.min(1, (e - 0.14) * 2.5);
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
        }
      }

      renderer.render(scene, camera);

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
      driveWorld.dispose();
      drivePmrem.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      envRT.dispose();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [driveControlsRef]);

  // 2. STRICT CLEANUP + PROCEDURAL INSTANT PREVIEW + ASYNC `.glb` RESOLUTION PIPELINE
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    let cancelled = false;

    const mountBuilt = (nextBuilt: BuiltVehicle, shouldFrame: boolean) => {
      if (builtRef.current && builtRef.current !== nextBuilt) {
        scene.remove(builtRef.current.root);
        disposeVehicle(builtRef.current);
        rendererRef.current?.renderLists.dispose();
      }
      builtRef.current = nextBuilt;
      scene.add(nextBuilt.root);

      applyPaintToBuilt(nextBuilt, propsRef.current.paintIndex);
      applyVehicleViewMode(nextBuilt, propsRef.current.driving ? 'showcase' : propsRef.current.viewMode, {
        xrayFilters: propsRef.current.xrayFilters,
        isolatePartKey: propsRef.current.exploded ? propsRef.current.isolatePartKey : null,
        explodeAmount: propsRef.current.exploded ? propsRef.current.explodeAmount : 0,
      });
      rebuildExplodeLabels(nextBuilt);
      rebuildWindTunnelForVehicle(scene, nextBuilt.spec);
      if (rendererRef.current) {
        rendererRef.current.shadowMap.needsUpdate = true;
      }

      onVehicleLoadedRef.current({
        isGlb: nextBuilt.isGlb,
        meshTelemetry: nextBuilt.meshTelemetry,
        partInfos: nextBuilt.partInfos,
      });

      if (propsRef.current.driving) {
        driveSimRef.current.reset(nextBuilt, cameraRef.current ?? undefined, driveWorldRef.current);
      } else if (shouldFrame) {
        frameCamera(nextBuilt.isMoto);
      }
    };

    // Step A: Build immediate high-detail spline-lofted procedural preview so canvas is never blank
    const procedural = buildVehicleModel(vehicle, paintIndex, trimIndex, builtRef.current);
    mountBuilt(procedural, true);

    // Step B: Async-check IndexedDB -> /models/{id}.glb and swap cleanly with non-blocking stage indicator
    void (async () => {
      try {
        const resolved = await resolveVehicleGlb(vehicle);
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
        mountBuilt(glbBuilt, false);
      } catch {
        // Keep procedural model cleanly if GLB parsing fails
      } finally {
        if (!cancelled) setGlbLoadStage(null);
      }
    })();

    return () => {
      cancelled = true;
      setGlbLoadStage(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle, trimIndex, glbVersion]);

  // 3. Live Paint Swatch Updates (works on both Procedural AND Real `.glb` Body Paint Materials)
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    applyPaintToBuilt(built, paintIndex);
  }, [paintIndex, vehicle]);

  // 4. Showcase / Wireframe / X-Ray / Filter / Isolation Switch
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    applyVehicleViewMode(built, driving ? 'showcase' : viewMode, {
      xrayFilters,
      isolatePartKey: exploded ? isolatePartKey : null,
      explodeAmount: exploded ? explodeAmount : 0,
    });
    if (rendererRef.current) {
      rendererRef.current.shadowMap.needsUpdate = true;
    }
    if (windRigRef.current) {
      windRigRef.current.group.visible = !driving && viewMode === 'wireframe' && windTunnel;
    }
  }, [viewMode, driving, xrayFilters, isolatePartKey, exploded, explodeAmount, windTunnel]);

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
      if (windRigRef.current) windRigRef.current.group.visible = false;
      if (built) {
        built.root.position.set(0, 0, 0);
        for (const def of built.subDefs) built.parts[def.key].position.set(0, 0, 0);
        applyVehicleViewMode(built, 'showcase');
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
      applyDriveEnvironmentLighting(driveEnvironment);

      camera.far = 1600;
      camera.updateProjectionMatrix();
      if (rendererRef.current) {
        rendererRef.current.shadowMap.autoUpdate = true;
      }
      key.shadow.camera.left = -19;
      key.shadow.camera.right = 19;
      key.shadow.camera.top = 19;
      key.shadow.camera.bottom = -19;
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 115;
      key.shadow.camera.updateProjectionMatrix();

      driveSimRef.current.reset(built, camera, driveWorld);
      driveSimRef.current.initAudio();
    } else {
      driveSimRef.current.stopAudio();
      driveWorld.group.visible = false;
      studioGroup.visible = true;
      softboxes.visible = true;
      controls.enabled = true;
      controls.autoRotate = turntable && !isSoftGlRef.current;

      if (studioEnvRtRef.current) {
        scene.environment = studioEnvRtRef.current.texture;
      }
      scene.background = STUDIO_BG.clone();
      scene.fog = new THREE.FogExp2(STUDIO_BG.getHex(), 0.022);
      if (rendererRef.current) {
        rendererRef.current.toneMappingExposure = 1.05;
        rendererRef.current.shadowMap.autoUpdate = false;
        rendererRef.current.shadowMap.needsUpdate = true;
      }
      hemi.color.setHex(0xdbeafe);
      hemi.groundColor.setHex(0x1e2430);
      hemi.intensity = 0.85;
      key.color.setHex(0xfff5e4);
      key.intensity = 2.15;
      key.position.set(7.5, 11.5, 6.5);
      key.target.position.set(0, 0, 0);
      key.shadow.camera.left = -6.5;
      key.shadow.camera.right = 6.5;
      key.shadow.camera.top = 6.5;
      key.shadow.camera.bottom = -6.5;
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 36;
      key.shadow.camera.updateProjectionMatrix();
      if (rimLightRef.current) {
        rimLightRef.current.color.setHex(0xbfdbfe);
        rimLightRef.current.intensity = 0.95;
      }

      camera.fov = 42;
      camera.far = 500;
      camera.updateProjectionMatrix();

      if (built) {
        built.root.position.set(0, 0, 0);
        built.root.rotation.set(0, 0, 0);
        for (const wn of built.wheelNodes) {
          const restY = typeof wn.pivot.userData.restY === 'number' ? wn.pivot.userData.restY : wn.baseY;
          wn.pivot.position.y = restY;
          wn.pivot.rotation.y = 0;
          wn.spin.rotation.x = 0;
        }
        applyVehicleViewMode(built, viewMode, {
          xrayFilters,
          isolatePartKey: exploded ? isolatePartKey : null,
          explodeAmount: exploded ? explodeAmount : 0,
        });
        if (windRigRef.current) {
          windRigRef.current.group.visible = viewMode === 'wireframe' && windTunnel;
        }
        frameCamera(built.isMoto);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driving]);

  // 7. Live Environment Switch while in Drive Mode
  useEffect(() => {
    const driveWorld = driveWorldRef.current;
    if (!driveWorld) return;
    const pos = driveSimRef.current.getPosition();
    if (driveWorld.currentEnv !== driveEnvironment) {
      driveWorld.setEnvironment(driveEnvironment, pos.x, pos.z);
      if (driving) {
        applyDriveEnvironmentLighting(driveEnvironment);
        driveSimRef.current.snapToGround(builtRef.current);
      }
    }
  }, [driveEnvironment, driving]);

  // 8. Reset Drive Pose trigger
  useEffect(() => {
    if (resetSignal > 0 && driving) {
      driveSimRef.current.reset(builtRef.current, cameraRef.current ?? undefined, driveWorldRef.current);
    }
  }, [resetSignal, driving]);

  // Viewport Drag-and-Drop `.glb` handler
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!driving) setDragHover(true);
  };
  const handleDragLeave = () => setDragHover(false);
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragHover(false);
    if (driving) return;
    const file = Array.from(e.dataTransfer.files).find((f) => /\.(glb|gltf)$/i.test(f.name));
    if (file) {
      onDropGlbFile(file);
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
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#0d1119]/92 border border-orange-500/45 shadow-2xl backdrop-blur-md">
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
        <div className="pointer-events-none fixed inset-6 z-40 rounded-3xl border-2 border-dashed border-orange-400 bg-[#0d1119]/80 flex flex-col items-center justify-center gap-2">
          <div className="font-display font-bold text-xl text-white">
            Drop .glb 3D Model for {vehicle.name}
          </div>
          <div className="text-xs text-orange-300">
            Auto-normalizes scale, grounds wheels at y = 0, and persists in IndexedDB
          </div>
        </div>
      )}

      {/* 3D-Projected Clickable Exploded View Leader Lines & Labels */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        <svg ref={svgRef} className="w-full h-full" />
        <div ref={labelsRef} className="fixed inset-0" />
      </div>
    </div>
  );
};
