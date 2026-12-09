import { useCallback, useEffect, useRef, useState } from 'react';
import { AISettingsModal, type SettingsTab } from './components/AISettingsModal';
import { ArmoryDrawer } from './components/ArmoryDrawer';
import { ArmoryModal } from './components/ArmoryModal';
import { BottomConfigurator } from './components/BottomConfigurator';
import { DriveHud } from './components/DriveHud';
import { GarageDrawer } from './components/GarageDrawer';
import { GarageModal } from './components/GarageModal';
import { GlbAcquisitionModal } from './components/GlbAcquisitionModal';
import { GunHud } from './components/GunHud';
import { InspectionOverlays } from './components/InspectionOverlays';
import { TopHeader } from './components/TopHeader';
import { VehicleHud } from './components/VehicleHud';
import { GUN_CATALOG, findGun } from './data/gunCatalog';
import { normalizeOfficialPaint } from './data/oemPaintLibrary';
import { VEHICLE_CATALOG } from './data/vehicleCatalog';
import { DRIVE_ENVIRONMENT_PRESETS } from './engine/physics/DriveSimulator';
import { GunShowroomScene } from './engine/GunShowroomScene';
import { ShowroomScene, type VehicleLoadedInfo } from './engine/ShowroomScene';
import {
  classifyVehicleOffline,
  generateVehicleSpec,
  loadAIConfig,
  saveAIConfig,
} from './services/aiVehicleGenerator';
import {
  addGlbVariant,
  deleteGlbVariant,
  isValidGltfBlob,
  listGlbVariantsByVehicle,
  listVehicleThumbnails,
  renameGlbVariant,
  type StoredVehicleThumbnail,
} from './services/glbStorageService';
import { loadTextTo3DConfig, saveTextTo3DConfig } from './services/TextTo3DService';
import { getSetting, setSetting } from './services/desktopVault';
import {
  isDesktop,
  onDesktopEvent,
  sendRumble,
  sendTelemetry,
  setDesktopFullscreen,
  setDriveActive,
  setNativeImportVehicleId,
  type DriveCommandMessage,
  type NativeInputMessage,
} from './services/desktopBridge';
import type {
  AIProviderConfig,
  CurvatureVisualMode,
  DigitalDriveControlKey,
  DomainMode,
  DriveCameraMode,
  DriveControlsInput,
  DriveEnvironmentId,
  DriveModeId,
  DriveTelemetry,
  DriveWeatherId,
  ExplodedMicroNode,
  GlbVariant,
  GunSpec,
  ShowroomCameraPreset,
  StudioRigId,
  SubAssemblyKey,
  TextTo3DConfig,
  VehicleCategory,
  VehicleSpec,
  ViewMode,
  WireframeSubMode,
  XRayCutawayAxis,
  XRaySubsystem,
  XRayVisualStyle,
} from './types/vehicle';
import { isGunSpec } from './types/vehicle';

const CUSTOM_VEHICLES_KEY = 'atelier_motor_custom_vehicles_v1';
const SHINE_MODE_KEY = 'atelier_motor_shine_mode_v1';
const FAVORITES_KEY = 'atelier_motor_favorites_v1';
const DOMAIN_MODE_KEY = 'atelier_motor_domain_mode_v1';

function loadPersistedFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const CAMERA_CYCLE_ORDER: DriveCameraMode[] = ['chase', 'hood', 'orbit', 'wheel'];
const DRIVE_MODE_CYCLE_ORDER: DriveModeId[] = ['comfort', 'sport', 'track'];

const INITIAL_TELEMETRY: DriveTelemetry = {
  speedKmh: 0,
  speedMph: 0,
  gear: 'N',
  rpmNorm: 0.12,
  rpmText: 'IDLE',
  surfaceStatus: 'FIA RACE ASPHALT',
  suspensionMm: 0,
  isSliding: false,
  isAirborne: false,
  x: 0,
  z: 0,
  heading: 0,
  elapsedSeconds: 0,
  distanceKm: 0,
  nearbyBlips: [],
  lateralG: 0,
  longitudinalG: 0,
  driftAngleDeg: 0,
  tractionControlActive: true,
  lapNumber: 1,
  currentLapSec: 0,
  bestLapSec: null,
  onRaceCircuit: true,
  inTunnel: false,
  cameraMode: 'chase',
  driveMode: 'sport',
  weather: 'clear_noon',
  launchControlActive: false,
  launchRpm: 0,
  speedTrapFlash: null,
  speedTrapRecordKmh: 0,
  driftScore: 0,
  activeDriftPoints: 0,
  inDriftZone: false,
  propsKnocked: 0,
  downforceKg: 0,
};

function loadPersistedCustomVehicles(): VehicleSpec[] {
  try {
    const raw = localStorage.getItem(CUSTOM_VEHICLES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is VehicleSpec => Boolean(v && typeof v.id === 'string' && v.dims && v.visualDNA))
      .map((v) => ({
        ...v,
        paints: Array.isArray(v.paints)
          ? v.paints.map((p, idx) => normalizeOfficialPaint(p, v.make || 'OEM', idx))
          : [],
      }));
  } catch {
    return [];
  }
}

function savePersistedCustomVehicles(list: VehicleSpec[]): void {
  try {
    localStorage.setItem(CUSTOM_VEHICLES_KEY, JSON.stringify(list.slice(0, 40)));
  } catch {
    // ignore storage quota errors
  }
}

function parseHashState(catalog: VehicleSpec[]): {
  vehicle: VehicleSpec;
  paintIndex: number;
  trimIndex: number;
  extraVehicle?: VehicleSpec;
} {
  const raw = (window.location.hash || '').replace(/^#/, '');
  if (!raw) {
    return { vehicle: catalog[0], paintIndex: 0, trimIndex: 0 };
  }
  const params = new URLSearchParams(raw);
  const vid = params.get('v');
  const customQuery = params.get('q');
  const c = parseInt(params.get('c') || '0', 10);
  const t = parseInt(params.get('t') || '0', 10);

  let spec = vid ? catalog.find((v) => v.id === vid) : undefined;
  let extraVehicle: VehicleSpec | undefined;
  if (!spec && customQuery) {
    spec = classifyVehicleOffline(customQuery);
    if (vid) spec.id = vid;
    extraVehicle = spec;
  }
  if (!spec) spec = catalog[0];

  const paintIndex = Number.isFinite(c)
    ? Math.max(0, Math.min(spec.paints.length - 1, c))
    : 0;
  const trimIndex = Number.isFinite(t)
    ? Math.max(0, Math.min(spec.trims.length - 1, t))
    : 0;

  return { vehicle: spec, paintIndex, trimIndex, extraVehicle };
}

function buildConfigHash(vehicle: VehicleSpec, paintIndex: number, trimIndex: number): string {
  const params = new URLSearchParams();
  params.set('v', vehicle.id);
  params.set('c', String(paintIndex));
  params.set('t', String(trimIndex));
  if (vehicle.id.startsWith('custom-') || vehicle.id.startsWith('ai-')) {
    params.set('q', vehicle.name);
  }
  return '#' + params.toString();
}

async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function App() {
  const initialCustom = useRef<VehicleSpec[]>(loadPersistedCustomVehicles());
  const initialCatalog = useRef<VehicleSpec[]>([...initialCustom.current, ...VEHICLE_CATALOG]);
  const initial = useRef(parseHashState(initialCatalog.current));

  const [catalog, setCatalog] = useState<VehicleSpec[]>(() =>
    initial.current.extraVehicle
      ? [initial.current.extraVehicle, ...initialCatalog.current]
      : initialCatalog.current
  );
  const [selectedVehicle, setSelectedVehicle] = useState<VehicleSpec>(initial.current.vehicle);
  const [domainMode, setDomainMode] = useState<DomainMode>(() => {
    try {
      const saved = localStorage.getItem(DOMAIN_MODE_KEY);
      if (saved === 'gun') return 'gun';
    } catch {
      // ignore storage errors
    }
    return 'vehicle';
  });
  const [selectedGunId, setSelectedGunId] = useState<string>(GUN_CATALOG[0].id);
  const [gunFinishByGun, setGunFinishByGun] = useState<Record<string, number>>({});
  const [rangeActive, setRangeActive] = useState<boolean>(false);
  const [paintIndex, setPaintIndex] = useState<number>(initial.current.paintIndex);
  const [trimIndex, setTrimIndex] = useState<number>(initial.current.trimIndex);
  const [activeCategory, setActiveCategory] = useState<VehicleCategory>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('showcase');

  // Studio Showcase, Surface Diagnostics & Zoom-Driven 3-Tier Teardown State
  const [studioRig, setStudioRig] = useState<StudioRigId>('obsidian');
  const [cameraPreset, setCameraPreset] = useState<ShowroomCameraPreset>('front34');
  const [cameraPresetSignal, setCameraPresetSignal] = useState<number>(0);
  const [showcaseLights, setShowcaseLights] = useState<boolean>(false);
  const [shineMode, setShineMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SHINE_MODE_KEY);
      if (saved === '0' || saved === 'false') return false;
      if (saved === '1' || saved === 'true') return true;
    } catch {
      // ignore storage errors
    }
    return true;
  });
  const [wireframeSubMode, setWireframeSubMode] = useState<WireframeSubMode>('cad');
  const [curvatureMode, setCurvatureMode] = useState<CurvatureVisualMode>('zebra');
  const [showNormals, setShowNormals] = useState<boolean>(false);
  const [exploded, setExploded] = useState<boolean>(false);
  const [explodeAmount, setExplodeAmount] = useState<number>(0.78);
  const [explodeAutoPlay, setExplodeAutoPlay] = useState<boolean>(false);
  const [explodeZoomLink, setExplodeZoomLink] = useState<boolean>(true);
  const [explodeZoomTier, setExplodeZoomTier] = useState<0 | 1 | 2 | 3>(0);
  const [focusedMicroNode, setFocusedMicroNode] = useState<ExplodedMicroNode | null>(null);
  const [showDimensions, setShowDimensions] = useState<boolean>(true);
  const [selectedPartKey, setSelectedPartKey] = useState<SubAssemblyKey | null>(null);
  const [isolatePartKey, setIsolatePartKey] = useState<SubAssemblyKey | null>(null);
  const [windTunnel, setWindTunnel] = useState<boolean>(false);
  const [xrayFilters, setXrayFilters] = useState<Record<XRaySubsystem, boolean>>({
    engine: true,
    battery: true,
    frame: true,
    suspension: true,
  });
  const [xrayCutaway, setXrayCutaway] = useState<number>(0);
  const [xrayAxis, setXrayAxis] = useState<XRayCutawayAxis>('x');
  const [xrayStyle, setXrayStyle] = useState<XRayVisualStyle>('structural');
  const [turntable] = useState<boolean>(true);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [garageOpen, setGarageOpen] = useState<boolean>(false);
  const [armoryOpen, setArmoryOpen] = useState<boolean>(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadPersistedFavorites());
  const [paintIndexByVehicle, setPaintIndexByVehicle] = useState<Record<string, number>>(() => ({
    [initial.current.vehicle.id]: initial.current.paintIndex,
  }));
  const [thumbnailsByVehicle, setThumbnailsByVehicle] = useState<
    Record<string, StoredVehicleThumbnail>
  >({});

  // Driving Mode State
  const [driving, setDriving] = useState<boolean>(false);
  const [driveEnvironment, setDriveEnvironment] = useState<DriveEnvironmentId>('race_circuit');
  const [driveMode, setDriveMode] = useState<DriveModeId>('sport');
  const [driveWeather, setDriveWeather] = useState<DriveWeatherId>('clear_noon');
  const [useKmh, setUseKmh] = useState<boolean>(true);
  const [driveCameraMode, setDriveCameraMode] = useState<DriveCameraMode>('chase');
  const [tractionControl, setTractionControl] = useState<boolean>(true);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [telemetry, setTelemetry] = useState<DriveTelemetry>(INITIAL_TELEMETRY);

  // AI, 3D Mesh API & IndexedDB Multi-Variant `.glb` State
  const [aiConfig, setAiConfig] = useState<AIProviderConfig>(() => loadAIConfig());
  const [textTo3DConfig, setTextTo3DConfig] = useState<TextTo3DConfig>(() => loadTextTo3DConfig());
  const [variantsByVehicle, setVariantsByVehicle] = useState<Record<string, GlbVariant[]>>({});
  const [activeVariantByVehicle, setActiveVariantByVehicle] = useState<Record<string, string>>({});
  const [glbVersion, setGlbVersion] = useState<number>(0);
  const [loadedInfo, setLoadedInfo] = useState<VehicleLoadedInfo | null>(null);

  // Modals & Notifications
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('llm');
  const [glbModalOpen, setGlbModalOpen] = useState<boolean>(false);
  const [glbInitialQuery, setGlbInitialQuery] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number>(0);
  const shareTimerRef = useRef<number>(0);
  const driveControlsRef = useRef<DriveControlsInput>({
    throttle: false,
    brakeReverse: false,
    left: false,
    right: false,
    handbrake: false,
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const refreshVariants = useCallback(async () => {
    const grouped = await listGlbVariantsByVehicle();
    setVariantsByVehicle(grouped);
    return grouped;
  }, []);

  useEffect(() => {
    void refreshVariants();
    void listVehicleThumbnails().then(setThumbnailsByVehicle);
  }, [refreshVariants]);

  // Restore the global Vehicle|Gun mode and shine state from SQLite (localStorage fallback).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [persistedMode, persistedShine] = await Promise.all([
        getSetting('activeDomainMode'),
        getSetting('shineEnabled'),
      ]);
      if (cancelled) return;
      if (persistedMode === 'gun' || persistedMode === 'vehicle') {
        setDomainMode(persistedMode);
        try {
          localStorage.setItem(DOMAIN_MODE_KEY, persistedMode);
        } catch {
          // ignore
        }
      }
      if (persistedShine === '1' || persistedShine === '0') {
        setShineMode(persistedShine === '1');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleFavorite = useCallback((vehicleId: string) => {
    setFavoriteIds((prev) => {
      const exists = prev.includes(vehicleId);
      const next = exists ? prev.filter((id) => id !== vehicleId) : [vehicleId, ...prev];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleSelectVehiclePaint = useCallback(
    (vehicleId: string, nextPaintIdx: number) => {
      setPaintIndexByVehicle((prev) => ({ ...prev, [vehicleId]: nextPaintIdx }));
      if (vehicleId === selectedVehicle.id) {
        setPaintIndex(nextPaintIdx);
      }
    },
    [selectedVehicle.id]
  );

  const handleThumbnailCaptured = useCallback(
    (vehicleId: string, dataUrl: string, isGlb: boolean, paintHex: string) => {
      setThumbnailsByVehicle((prev) => ({
        ...prev,
        [vehicleId]: {
          id: vehicleId,
          dataUrl,
          isGlb,
          paintHex,
          updatedAt: Date.now(),
        },
      }));
    },
    []
  );

  const activeVehicleVariants = variantsByVehicle[selectedVehicle.id] || [];
  const activeVariantId =
    activeVariantByVehicle[selectedVehicle.id] &&
    activeVehicleVariants.some((v) => v.id === activeVariantByVehicle[selectedVehicle.id])
      ? activeVariantByVehicle[selectedVehicle.id]
      : activeVehicleVariants[0]?.id ?? null;
  const activeVariantObj = activeVehicleVariants.find((v) => v.id === activeVariantId) || null;
  const activeCreatorCredit = activeVariantObj?.creatorCredit || selectedVehicle.creatorCredit || null;

  const selectedGun = findGun(selectedGunId);
  const activeGunVariants = variantsByVehicle[selectedGun.id] || [];
  const activeGunVariantId =
    activeVariantByVehicle[selectedGun.id] &&
    activeGunVariants.some((v) => v.id === activeVariantByVehicle[selectedGun.id])
      ? activeVariantByVehicle[selectedGun.id]
      : activeGunVariants[0]?.id ?? null;
  const activeFinishIndex = gunFinishByGun[selectedGun.id] ?? 0;
  const activeSpec: VehicleSpec = domainMode === 'gun' ? selectedGun : selectedVehicle;
  const activeCatalog = domainMode === 'gun' ? GUN_CATALOG : catalog;

  const handleToggleShineMode = useCallback(() => {
    setShineMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SHINE_MODE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      void setSetting('shineEnabled', next ? '1' : '0');
      showToast(
        next
          ? 'Shine ON — High-Gloss Clearcoat & Cinematic Bloom'
          : 'Unshine — Glare-Free Satin CAD & Track Mode'
      );
      return next;
    });
  }, [showToast]);

  // Sync vehicle, color & trim to URL hash
  useEffect(() => {
    const nextHash = buildConfigHash(selectedVehicle, paintIndex, trimIndex);
    if (window.location.hash !== nextHash) {
      try {
        window.history.replaceState(null, '', nextHash);
      } catch {
        window.location.hash = nextHash;
      }
    }
  }, [selectedVehicle, paintIndex, trimIndex]);

  // Restore state on manual URL hash navigation
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashState(catalog);
      if (parsed.extraVehicle) {
        setCatalog((prev) =>
          prev.some((v) => v.id === parsed.extraVehicle!.id)
            ? prev
            : [parsed.extraVehicle!, ...prev]
        );
      }
      setSelectedVehicle(parsed.vehicle);
      setPaintIndex(parsed.paintIndex);
      setTrimIndex(parsed.trimIndex);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [catalog]);

  // Keyboard Controls for Driving & Showroom shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') driveControlsRef.current.throttle = true;
      if (k === 's' || e.key === 'ArrowDown') driveControlsRef.current.brakeReverse = true;
      if (k === 'a' || e.key === 'ArrowLeft') driveControlsRef.current.left = true;
      if (k === 'd' || e.key === 'ArrowRight') driveControlsRef.current.right = true;
      if (e.key === 'Shift') {
        driveControlsRef.current.gearUp = true;
        if (driving) e.preventDefault();
      }
      if (e.key === 'Control') {
        driveControlsRef.current.gearDown = true;
        if (driving) e.preventDefault();
      }
      if (e.key === 'F11') {
        e.preventDefault();
        if (isDesktop) setDesktopFullscreen('toggle');
        return;
      }
      if (driving && (e.ctrlKey || e.metaKey) && ['w', 'n', 't', 'r', 'p', 's', 'o'].includes(k)) {
        e.preventDefault();
      }
      if (e.code === 'Space') {
        driveControlsRef.current.handbrake = true;
        if (driving) e.preventDefault();
      }
      if (k === 'r' && driving) {
        setResetSignal((n) => n + 1);
        showToast('Vehicle position reset.');
      }
      if (k === 'c' && driving) {
        setDriveCameraMode((prev) => {
          const next = CAMERA_CYCLE_ORDER[(CAMERA_CYCLE_ORDER.indexOf(prev) + 1) % CAMERA_CYCLE_ORDER.length];
          showToast(`Camera: ${next.toUpperCase()} CAM`);
          return next;
        });
      }
      if (k === 'm' && driving) {
        setDriveMode((prev) => {
          const next =
            DRIVE_MODE_CYCLE_ORDER[
              (DRIVE_MODE_CYCLE_ORDER.indexOf(prev) + 1) % DRIVE_MODE_CYCLE_ORDER.length
            ];
          showToast(`Driving Mode: ${next === 'track' ? 'TRACK / DRIFT' : next.toUpperCase()}`);
          return next;
        });
      }
      if (k === 't' && driving) {
        setTractionControl((prev) => {
          const next = !prev;
          showToast(next ? 'Traction Control: ON' : 'Traction Control: OFF (Drift Mode)');
          return next;
        });
      }
      if (e.key === 'Escape') {
        if (glbModalOpen) setGlbModalOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (garageOpen) setGarageOpen(false);
        else if (drawerOpen) setDrawerOpen(false);
        else if (focusedMicroNode) setFocusedMicroNode(null);
        else if (selectedPartKey) {
          setSelectedPartKey(null);
          setIsolatePartKey(null);
        } else if (driving) setDriving(false);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') driveControlsRef.current.throttle = false;
      if (k === 's' || e.key === 'ArrowDown') driveControlsRef.current.brakeReverse = false;
      if (k === 'a' || e.key === 'ArrowLeft') driveControlsRef.current.left = false;
      if (k === 'd' || e.key === 'ArrowRight') driveControlsRef.current.right = false;
      if (e.key === 'Shift') driveControlsRef.current.gearUp = false;
      if (e.key === 'Control') driveControlsRef.current.gearDown = false;
      if (e.code === 'Space') driveControlsRef.current.handbrake = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [driving, settingsOpen, glbModalOpen, garageOpen, drawerOpen, selectedPartKey, focusedMicroNode, showToast]);

  // Native WinUI bridge: analog XInput, drive commands and F11; the browser keeps working untouched.
  useEffect(() => {
    if (!isDesktop) return;

    const applyNativeInput = (input: Partial<NativeInputMessage>) => {
      const controls = driveControlsRef.current;
      controls.throttleAxis = Math.max(0, Math.min(1, Number(input.throttle) || 0));
      controls.brakeAxis = Math.max(0, Math.min(1, Number(input.brake) || 0));
      controls.steerAxis = Math.max(-1, Math.min(1, Number(input.steer) || 0));
      controls.nativeHandbrake = Boolean(input.handbrake);
      controls.gearUp = Boolean(input.gearUp);
      controls.gearDown = Boolean(input.gearDown);
    };

    const environments: DriveEnvironmentId[] = [
      'race_circuit',
      'coastal_highway',
      'alpine_snow',
      'desert_dunes',
      'night_neon_city',
    ];
    const weathers: DriveWeatherId[] = [
      'golden_sunset',
      'clear_noon',
      'midnight',
      'rainstorm',
      'dense_fog',
    ];

    const off = onDesktopEvent((message) => {
      if (message.type === 'input') {
        applyNativeInput(message as NativeInputMessage);
        return;
      }

      if (message.type === 'driveExit') {
        setDriving(false);
        setRangeActive(false);
        return;
      }

      if (message.type !== 'driveCommand') return;
      const command = message as DriveCommandMessage;
      const payload = (command.payload || {}) as Record<string, unknown>;

      if (command.command === 'SetShineMode') {
        setShineMode(Boolean(payload.enabled));
      } else if (command.command === 'SetEnvironment') {
        const mapId = String(payload.mapId || '') as DriveEnvironmentId;
        const weather = String(payload.weather || '') as DriveWeatherId;
        if (environments.includes(mapId)) setDriveEnvironment(mapId);
        if (weathers.includes(weather)) setDriveWeather(weather);
      } else if (command.command === 'LoadVehicle') {
        const vehicleId = String(payload.vehicleId || '');
        const variantId = String(payload.variantId || '');
        if (vehicleId === selectedVehicle.id && variantId) {
          setActiveVariantByVehicle((prev) => ({ ...prev, [vehicleId]: variantId }));
        }
        const paintHex = String(payload.paintHex || '').toLowerCase();
        const paintIndex = selectedVehicle.paints.findIndex(
          (paint) => paint.hex.toLowerCase() === paintHex
        );
        if (paintIndex >= 0) setPaintIndex(paintIndex);
      } else if (command.command === 'UpdateInput') {
        applyNativeInput(payload as unknown as NativeInputMessage);
      }
    });

    return off;
  }, [selectedVehicle, showToast]);

  useEffect(() => {
    if (!isDesktop) return;
    return onDesktopEvent((message) => {
      if (message.type !== 'vaultModelCaptured') return;
      const model = message.model as
        | { vehicleId?: string; variantId?: string; label?: string; source?: string }
        | undefined;
      if (!model?.vehicleId || !model?.variantId) return;

      void refreshVariants().then(() => {
        setActiveVariantByVehicle((prev) => ({ ...prev, [model.vehicleId!]: model.variantId! }));
        setGlbVersion((v) => v + 1);
        setGlbModalOpen(false);
        showToast(`Captured "${model.label || 'Model'}" into Vault & Showroom`);
      });
    });
  }, [refreshVariants, showToast]);

  useEffect(() => {
    if (!isDesktop) return;
    setNativeImportVehicleId(selectedVehicle.id);
  }, [selectedVehicle.id]);

  useEffect(() => {
    if (!isDesktop) return;
    if (rangeActive) {
      const finish = selectedGun.paints[activeFinishIndex] || selectedGun.paints[0];
      setDriveActive(driving, {
        mode: 'range',
        weaponId: selectedGun.id,
        variantId: activeGunVariantId ?? '',
        paintHex: finish?.hex ?? '',
        caliber: selectedGun.caliber,
        capacity: selectedGun.capacity,
        fireRateRpm: selectedGun.fireRateRpm,
        shineMode,
      });
    } else {
      const paint = selectedVehicle.paints[paintIndex] || selectedVehicle.paints[0];
      setDriveActive(driving, {
        vehicleId: selectedVehicle.id,
        variantId: activeVariantId ?? '',
        paintHex: paint?.hex ?? '',
        mapId: driveEnvironment,
        weather: driveWeather,
        driveMode,
        shineMode,
      });
    }
    if (!driving) sendRumble(0, 0);
  }, [driving, rangeActive]);

  const handleTelemetry = useCallback((next: DriveTelemetry) => {
    setTelemetry(next);
    if (!isDesktop) return;

    sendTelemetry(next);

    const surface = `${next.surfaceStatus} ${next.weather}`.toLowerCase();
    let base = 0;
    if (/gravel|snow|dirt|rough|off.?road|sand|dune/.test(surface)) {
      base = 0.26 + Math.min(0.35, next.speedKmh / 500);
    }
    if (/curb/.test(surface)) base += 0.22;
    if (next.isSliding) base = Math.max(base, 0.34 + Math.min(0.4, Math.abs(next.driftAngleDeg) / 100));
    if (next.isAirborne) base *= 0.25;

    const shift = next.shiftPulse ?? 0;
    sendRumble(base + shift * 0.5, base * 0.75 + shift * 0.9);
  }, []);

  const handleSelectVehicle = useCallback(
    (spec: VehicleSpec, forcedPaintIdx?: number) => {
      const resolvedPaint =
        typeof forcedPaintIdx === 'number'
          ? Math.max(0, Math.min(Math.max(0, spec.paints.length - 1), forcedPaintIdx))
          : paintIndexByVehicle[spec.id] ?? 0;
      setDriving(false);
      setSelectedVehicle(spec);
      setPaintIndex(resolvedPaint);
      setPaintIndexByVehicle((prev) => ({ ...prev, [spec.id]: resolvedPaint }));
      setTrimIndex(0);
      setSelectedPartKey(null);
      setIsolatePartKey(null);
      setFocusedMicroNode(null);
    },
    [paintIndexByVehicle]
  );

  const handleCategoryChange = useCallback(
    (cat: VehicleCategory) => {
      setActiveCategory(cat);
      const list = cat === 'all' ? catalog : catalog.filter((v) => v.category === cat);
      if (list.length > 0 && !list.some((v) => v.id === selectedVehicle.id)) {
        handleSelectVehicle(list[0]);
      }
    },
    [catalog, selectedVehicle.id, handleSelectVehicle]
  );

  const handleDomainModeChange = useCallback(
    (mode: DomainMode) => {
      if (mode === domainMode) return;
      setDomainMode(mode);
      setDriving(false);
      setRangeActive(false);
      setGarageOpen(false);
      setDrawerOpen(false);
      setSelectedPartKey(null);
      setIsolatePartKey(null);
      try {
        localStorage.setItem(DOMAIN_MODE_KEY, mode);
      } catch {
        // ignore storage errors
      }
      void setSetting('activeDomainMode', mode);
      showToast(mode === 'gun' ? 'Gun Mode — Armory & Firing Range' : 'Vehicle Mode — Garage & Drive');
    },
    [domainMode, showToast]
  );

  const handleSelectGun = useCallback((gun: GunSpec) => {
    setSelectedGunId(gun.id);
    setDriving(false);
    setRangeActive(false);
    setViewMode('showcase');
    setExploded(false);
    setCameraPreset('gun34');
    setCameraPresetSignal((n) => n + 1);
  }, []);

  const handleCycleGun = useCallback(
    (dir: number) => {
      const idx = GUN_CATALOG.findIndex((g) => g.id === selectedGun.id);
      const next = GUN_CATALOG[(idx + dir + GUN_CATALOG.length) % GUN_CATALOG.length];
      handleSelectGun(next);
    },
    [selectedGun, handleSelectGun]
  );

  const handleSelectGunFinish = useCallback((gunId: string, finishIdx: number) => {
    setGunFinishByGun((prev) => ({ ...prev, [gunId]: finishIdx }));
  }, []);

  const handleFireRange = useCallback(
    (gun?: GunSpec, finishIdx?: number) => {
      if (gun) setSelectedGunId(gun.id);
      if (typeof finishIdx === 'number') {
        setGunFinishByGun((prev) => ({ ...prev, [gun?.id ?? selectedGunId]: finishIdx }));
      }
      setArmoryOpen(false);
      setExploded(false);
      setViewMode('showcase');
      setRangeActive(true);
      setDriving(true);
      showToast(
        isDesktop
          ? 'Entering Firing Range — Left Click / RT to Fire · ESC to Exit'
          : 'Firing Range needs the desktop app — run the Windows build for live DX12 shooting.'
      );
    },
    [selectedGunId, showToast]
  );

  const cycleVehicle = useCallback(
    (dir: number) => {
      const list =
        activeCategory === 'all' ? catalog : catalog.filter((v) => v.category === activeCategory);
      if (!list.length) return;
      const idx = list.findIndex((v) => v.id === selectedVehicle.id);
      const next = list[idx === -1 ? 0 : (idx + dir + list.length) % list.length];
      handleSelectVehicle(next);
    },
    [activeCategory, catalog, selectedVehicle.id, handleSelectVehicle]
  );

  const handleBuildCustom = useCallback(
    async (rawQuery: string) => {
      const q = rawQuery.trim();
      if (!q || isGenerating) return;
      setIsGenerating(true);
      showToast(
        aiConfig.apiKey
          ? `Resolving full specs & trims via ${aiConfig.provider.toUpperCase()} AI for "${q}"...`
          : `Building "${q}" via Smart Spec Resolver...`
      );

      const res = await generateVehicleSpec(q, aiConfig);
      setIsGenerating(false);

      setCatalog((prev) => {
        const next = prev.some((v) => v.id === res.vehicle.id) ? prev : [res.vehicle, ...prev];
        const customOnly = next.filter((v) => !VEHICLE_CATALOG.some((b) => b.id === v.id));
        savePersistedCustomVehicles(customOnly);
        return next;
      });
      setActiveCategory('all');
      handleSelectVehicle(res.vehicle);

      if (res.source === 'fallback') {
        showToast(`AI unreachable (${res.error}) — built "${res.vehicle.name}" offline. Attach a .glb below.`);
      } else if (res.source === 'classifier') {
        showToast(`Resolved "${res.vehicle.name}" — choose or upload a .glb 3D model.`);
      } else {
        showToast(`Resolved "${res.vehicle.name}" via ${res.source.toUpperCase()} AI — attach a .glb 3D model.`);
      }

      setGlbInitialQuery(res.vehicle.name);
      setGlbModalOpen(true);
    },
    [aiConfig, isGenerating, handleSelectVehicle, showToast]
  );

  const handleDropGlbFiles = useCallback(
    async (files: File[]) => {
      let added = 0;
      let latestId: string | null = null;
      const existingCount = variantsByVehicle[selectedVehicle.id]?.length || 0;

      for (const file of files) {
        if (!(await isValidGltfBlob(file))) continue;
        const created = await addGlbVariant(selectedVehicle.id, file, {
          fileName: file.name,
          sourceType: 'upload',
          vehicle: selectedVehicle,
          existingCount: existingCount + added,
        });
        latestId = created.id;
        added++;
      }

      if (added === 0) {
        showToast('Dropped files were not valid binary .glb or .gltf models.');
        return;
      }

      await refreshVariants();
      if (latestId) {
        setActiveVariantByVehicle((prev) => ({ ...prev, [selectedVehicle.id]: latestId! }));
      }
      setGlbVersion((v) => v + 1);
      showToast(
        added === 1
          ? `Added .glb variant to ${selectedVehicle.name} (saved in IndexedDB).`
          : `Added ${added} .glb variants to ${selectedVehicle.name} (saved in IndexedDB).`
      );
    },
    [selectedVehicle, variantsByVehicle, refreshVariants, showToast]
  );

  const handleSelectVariant = useCallback(
    (variantId: string) => {
      setActiveVariantByVehicle((prev) => ({ ...prev, [selectedVehicle.id]: variantId }));
      const found = (variantsByVehicle[selectedVehicle.id] || []).find((v) => v.id === variantId);
      if (found) {
        showToast(`Switched 3D model to "${found.label}"`);
      }
    },
    [selectedVehicle.id, variantsByVehicle, showToast]
  );

  const handleRenameVariant = useCallback(
    async (variant: GlbVariant, nextLabel: string) => {
      if (!variant.blobKey) return;
      const updated = await renameGlbVariant(variant.blobKey, nextLabel);
      if (updated) {
        await refreshVariants();
        showToast(`Renamed variant to "${updated.label}"`);
      }
    },
    [refreshVariants, showToast]
  );

  const handleDeleteVariant = useCallback(
    async (variant: GlbVariant) => {
      if (!variant.blobKey) return;
      await deleteGlbVariant(variant.blobKey);
      const grouped = await refreshVariants();
      const remaining = grouped[selectedVehicle.id] || [];
      setActiveVariantByVehicle((prev) => {
        const next = { ...prev };
        if (remaining.length > 0) {
          next[selectedVehicle.id] = remaining[0].id;
        } else {
          delete next[selectedVehicle.id];
        }
        return next;
      });
      setGlbVersion((v) => v + 1);
      showToast(`Removed variant "${variant.label}"`);
    },
    [selectedVehicle.id, refreshVariants, showToast]
  );

  const handleCreatorVehicleImported = useCallback(
    async (
      targetVehicle: VehicleSpec,
      isNewVehicle: boolean,
      variantId: string,
      message: string,
      shouldSelect: boolean
    ) => {
      if (isNewVehicle) {
        setCatalog((prev) => {
          const next = prev.some((v) => v.id === targetVehicle.id)
            ? prev
            : [targetVehicle, ...prev];
          const customOnly = next.filter((v) => !VEHICLE_CATALOG.some((b) => b.id === v.id));
          savePersistedCustomVehicles(customOnly);
          return next;
        });
      }
      await refreshVariants();
      setActiveVariantByVehicle((prev) => ({ ...prev, [targetVehicle.id]: variantId }));
      if (shouldSelect) {
        setActiveCategory('all');
        handleSelectVehicle(targetVehicle);
      }
      setGlbVersion((v) => v + 1);
      showToast(message);
    },
    [refreshVariants, handleSelectVehicle, showToast]
  );

  const handleShare = useCallback(async () => {
    const hash = buildConfigHash(selectedVehicle, paintIndex, trimIndex);
    const shareUrl = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
    const ok = await copyToClipboard(shareUrl);
    const paintName = (selectedVehicle.paints[paintIndex] || selectedVehicle.paints[0]).name;
    const trimName = (selectedVehicle.trims[trimIndex] || selectedVehicle.trims[0]).name;
    if (ok) {
      setShareCopied(true);
      window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => setShareCopied(false), 1800);
      showToast(`Share link copied — ${selectedVehicle.name} (${paintName} · ${trimName})`);
    } else {
      showToast(`URL updated — ${selectedVehicle.name} (${paintName} · ${trimName})`);
    }
  }, [selectedVehicle, paintIndex, trimIndex, showToast]);

  const handleSaveSettings = useCallback(
    (cfg: AIProviderConfig, meshCfg: TextTo3DConfig) => {
      setAiConfig(cfg);
      saveAIConfig(cfg);
      setTextTo3DConfig(meshCfg);
      saveTextTo3DConfig(meshCfg);
      showToast('Settings saved locally.');
    },
    [showToast]
  );

  const handleTouchControl = useCallback(
    (key: DigitalDriveControlKey, active: boolean) => {
      driveControlsRef.current[key] = active;
    },
    []
  );

  const handleToggleXraySubsystem = useCallback((sub: XRaySubsystem) => {
    setXrayFilters((prev) => ({ ...prev, [sub]: !prev[sub] }));
  }, []);

  const handleToggleIsolatePart = useCallback((key: SubAssemblyKey) => {
    setIsolatePartKey((prev) => (prev === key ? null : key));
  }, []);

  const handleMicroNodeFocus = useCallback(
    (node: ExplodedMicroNode | null, tier: 0 | 1 | 2 | 3) => {
      setFocusedMicroNode(node);
      setExplodeZoomTier(tier);
    },
    []
  );

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b0e14]">
      {/* Full-Viewport Three.js 3D Showroom & 5-World Driving Canvas */}
      {domainMode === 'gun' && !driving ? (
        <GunShowroomScene
          spec={selectedGun}
          finishIndex={activeFinishIndex}
          glbVersion={glbVersion}
          activeVariantId={activeGunVariantId}
          viewMode={viewMode}
          cameraPreset={cameraPreset}
          cameraPresetSignal={cameraPresetSignal}
          exploded={exploded}
          explodeAmount={explodeAmount}
          shineMode={shineMode}
        />
      ) : (
        <ShowroomScene
        vehicle={selectedVehicle}
        paintIndex={paintIndex}
        trimIndex={trimIndex}
        glbVersion={glbVersion}
        activeVariantId={activeVariantId}
        viewMode={viewMode}
        studioRig={studioRig}
        cameraPreset={cameraPreset}
        cameraPresetSignal={cameraPresetSignal}
        showcaseLights={showcaseLights}
        shineMode={shineMode}
        wireframeSubMode={wireframeSubMode}
        curvatureMode={curvatureMode}
        showNormals={showNormals}
        exploded={exploded}
        explodeAmount={explodeAmount}
        explodeAutoPlay={explodeAutoPlay}
        explodeZoomLink={explodeZoomLink}
        showDimensions={showDimensions}
        selectedPartKey={selectedPartKey}
        isolatePartKey={isolatePartKey}
        windTunnel={windTunnel}
        xrayFilters={xrayFilters}
        xrayCutaway={xrayCutaway}
        xrayAxis={xrayAxis}
        xrayStyle={xrayStyle}
        turntable={turntable}
        driving={driving}
        driveEnvironment={driveEnvironment}
        driveCameraMode={driveCameraMode}
        driveMode={driveMode}
        driveWeather={driveWeather}
        tractionControl={tractionControl}
        audioEnabled={audioEnabled}
        resetSignal={resetSignal}
        driveControlsRef={driveControlsRef}
        onTelemetry={handleTelemetry}
        onSelectPart={(pk) => {
          setFocusedMicroNode(null);
          setSelectedPartKey(pk);
          setIsolatePartKey(pk);
        }}
        onMicroNodeFocus={handleMicroNodeFocus}
        onExplodeAmountSync={setExplodeAmount}
        onVehicleLoaded={setLoadedInfo}
        onThumbnailCaptured={handleThumbnailCaptured}
        onDropGlbFiles={(files) => void handleDropGlbFiles(files)}
        />
      )}

      {/* Showroom Overlay UI */}
      {!driving && (
        <>
          <TopHeader
            catalog={activeCatalog}
            activeVehicle={activeSpec}
            activeCategory={activeCategory}
            viewMode={viewMode}
            exploded={exploded}
            shineMode={shineMode}
            isGenerating={isGenerating}
            aiConfig={aiConfig}
            variantsByVehicle={variantsByVehicle}
            domainMode={domainMode}
            onDomainModeChange={handleDomainModeChange}
            onOpenDrawer={() => setDrawerOpen(true)}
            onOpenGarage={() => {
              if (domainMode === 'gun') setArmoryOpen(true);
              else setGarageOpen(true);
            }}
            onSelectVehicle={(spec) =>
              isGunSpec(spec) ? handleSelectGun(spec) : handleSelectVehicle(spec)
            }
            onBuildCustom={handleBuildCustom}
            onOpenGlbModal={(q) => {
              setGlbInitialQuery(q || activeSpec.name);
              setGlbModalOpen(true);
            }}
            onViewModeChange={(mode) => {
              setViewMode(mode);
              if (mode === 'wireframe') {
                showToast('CAD Surface Inspector: Topology, Curvature Map & Wind-Tunnel');
              } else if (mode === 'xray') {
                showToast('X-Ray Scanner: 3-Axis Solid Cutaway, Energy Flow & Thermal Load');
              }
            }}
            onToggleExploded={() => {
              setExploded((prev) => {
                const next = !prev;
                if (!next) {
                  setExplodeAutoPlay(false);
                  setSelectedPartKey(null);
                  setIsolatePartKey(null);
                  setFocusedMicroNode(null);
                  setExplodeZoomTier(0);
                } else {
                  setExplodeZoomLink(true);
                  if (explodeAmount < 0.15) setExplodeAmount(0.75);
                }
                showToast(
                  next
                    ? '3-Tier Zoom-Driven Teardown — Scroll in to dissect micro hardware'
                    : 'Reassembling Vehicle Parts'
                );
                return next;
              });
            }}
            onToggleShineMode={handleToggleShineMode}
            onOpenSettings={() => {
              setSettingsInitialTab('llm');
              setSettingsOpen(true);
            }}
          />

          {domainMode === 'gun' ? (
            <ArmoryDrawer
              open={drawerOpen}
              guns={GUN_CATALOG}
              activeGun={selectedGun}
              finishIndex={activeFinishIndex}
              onClose={() => setDrawerOpen(false)}
              domainMode={domainMode}
              onDomainModeChange={handleDomainModeChange}
              onSelectGun={handleSelectGun}
              onSelectFinish={(idx) => handleSelectGunFinish(selectedGun.id, idx)}
              onOpenAddGlb={() => {
                setGlbInitialQuery(selectedGun.name);
                setGlbModalOpen(true);
              }}
            />
          ) : (
            <GarageDrawer
            open={drawerOpen}
            catalog={catalog}
            vehicle={selectedVehicle}
            activeCategory={activeCategory}
            paintIndex={paintIndex}
            trimIndex={trimIndex}
            variants={activeVehicleVariants}
            activeVariantId={activeVariantId}
            variantsByVehicle={variantsByVehicle}
            creatorCredit={activeCreatorCredit}
            onClose={() => setDrawerOpen(false)}
            onCategoryChange={handleCategoryChange}
            onSelectVehicle={handleSelectVehicle}
            onSelectPaint={(idx) => handleSelectVehiclePaint(selectedVehicle.id, idx)}
            onSelectTrim={setTrimIndex}
            onSelectVariant={handleSelectVariant}
            onRenameVariant={(variant, nextLabel) => void handleRenameVariant(variant, nextLabel)}
            onDeleteVariant={(variant) => void handleDeleteVariant(variant)}
            onOpenAddGlb={() => {
              setGlbInitialQuery(selectedVehicle.name);
              setGlbModalOpen(true);
            }}
          />
          )}

          {domainMode === 'gun' ? (
            <GunHud
              gun={selectedGun}
              finishName={(selectedGun.paints[activeFinishIndex] || selectedGun.paints[0])?.name ?? ''}
            />
          ) : (
            <>
          <VehicleHud vehicle={selectedVehicle} trimIndex={trimIndex} />

          <InspectionOverlays
            viewMode={viewMode}
            wireframeSubMode={wireframeSubMode}
            curvatureMode={curvatureMode}
            showNormals={showNormals}
            exploded={exploded}
            explodeAmount={explodeAmount}
            explodeAutoPlay={explodeAutoPlay}
            explodeZoomLink={explodeZoomLink}
            explodeZoomTier={explodeZoomTier}
            focusedMicroNode={focusedMicroNode}
            showDimensions={showDimensions}
            selectedPartKey={selectedPartKey}
            isolatePartKey={isolatePartKey}
            windTunnel={windTunnel}
            xrayFilters={xrayFilters}
            xrayCutaway={xrayCutaway}
            xrayAxis={xrayAxis}
            xrayStyle={xrayStyle}
            loadedInfo={loadedInfo}
            onChangeWireframeSubMode={(sub) => {
              setWireframeSubMode(sub);
              if (sub === 'aero') setWindTunnel(true);
            }}
            onChangeCurvatureMode={setCurvatureMode}
            onToggleShowNormals={() => setShowNormals((n) => !n)}
            onChangeExplodeAmount={(val) => {
              setExplodeAutoPlay(false);
              setExplodeZoomLink(false);
              setExplodeAmount(val);
            }}
            onToggleExplodeAutoPlay={() => {
              setExplodeAutoPlay((a) => {
                const next = !a;
                if (next) setExplodeZoomLink(false);
                return next;
              });
            }}
            onToggleExplodeZoomLink={() => {
              setExplodeZoomLink((z) => {
                const next = !z;
                if (next) setExplodeAutoPlay(false);
                showToast(
                  next
                    ? 'Zoom-Link ON — Scroll closer for Tier 2 & Tier 3 teardown'
                    : 'Manual Teardown Slider Active'
                );
                return next;
              });
            }}
            onToggleShowDimensions={() => setShowDimensions((d) => !d)}
            onReassembleAll={() => {
              setExplodeAutoPlay(false);
              setExplodeAmount(0);
              setSelectedPartKey(null);
              setIsolatePartKey(null);
              setFocusedMicroNode(null);
              setExplodeZoomTier(0);
              setExploded(false);
              showToast('Vehicle Reassembled');
            }}
            onClearSelectedPart={() => {
              setSelectedPartKey(null);
              setIsolatePartKey(null);
            }}
            onClearMicroNode={() => setFocusedMicroNode(null)}
            onToggleIsolatePart={handleToggleIsolatePart}
            onToggleWindTunnel={() => setWindTunnel((w) => !w)}
            onToggleXraySubsystem={handleToggleXraySubsystem}
            onChangeXrayCutaway={setXrayCutaway}
            onChangeXrayAxis={setXrayAxis}
            onChangeXrayStyle={setXrayStyle}
          />
            </>
          )}

          <BottomConfigurator
            domainMode={domainMode}
            studioRig={studioRig}
            cameraPreset={cameraPreset}
            showcaseLights={showcaseLights}
            shareCopied={shareCopied}
            onChangeStudioRig={(rig) => {
              setStudioRig(rig);
              showToast(
                rig === 'obsidian'
                  ? 'Studio Rig: Dark Obsidian'
                  : rig === 'daylight'
                    ? 'Studio Rig: Daylight Cyclorama'
                    : 'Studio Rig: Golden Hangar'
              );
            }}
            onSelectCameraPreset={(preset) => {
              setCameraPreset(preset);
              setCameraPresetSignal((n) => n + 1);
            }}
            onToggleShowcaseLights={() => setShowcaseLights((v) => !v)}
            onPrevVehicle={() => (domainMode === 'gun' ? handleCycleGun(-1) : cycleVehicle(-1))}
            onNextVehicle={() => (domainMode === 'gun' ? handleCycleGun(1) : cycleVehicle(1))}
            onResetCamera={() => {
              setCameraPreset(domainMode === 'gun' ? 'gun34' : 'front34');
              setCameraPresetSignal((n) => n + 1);
              showToast(domainMode === 'gun' ? 'Camera reset to 3/4 Profile' : 'Camera reset to Front 3/4');
            }}
            onShare={handleShare}
            onDriveIt={() => {
              if (domainMode === 'gun') {
                handleFireRange();
                return;
              }
              setDrawerOpen(false);
              setExplodeAutoPlay(false);
              setExploded(false);
              setSelectedPartKey(null);
              setIsolatePartKey(null);
              setFocusedMicroNode(null);
              setDriving(true);
              showToast(
                `${DRIVE_ENVIRONMENT_PRESETS[driveEnvironment].label} — M: Mode · C: Camera · Hold Brk+Gas: Launch`
              );
            }}
          />
        </>
      )}

      {/* Multi-Environment Driving Mode HUD + Mobile Touch Pedals */}
      {driving && !rangeActive && (
        <DriveHud
          vehicle={selectedVehicle}
          trimIndex={trimIndex}
          telemetry={telemetry}
          driveEnvironment={driveEnvironment}
          driveMode={driveMode}
          driveWeather={driveWeather}
          useKmh={useKmh}
          cameraMode={driveCameraMode}
          tractionControl={tractionControl}
          audioEnabled={audioEnabled}
          shineMode={shineMode}
          onChangeEnvironment={(env) => {
            setDriveEnvironment(env);
            if (env === 'night_neon_city' && driveWeather === 'clear_noon') {
              setDriveWeather('midnight');
            }
            showToast(`World switched to ${DRIVE_ENVIRONMENT_PRESETS[env].label}`);
          }}
          onChangeDriveMode={(mode) => {
            setDriveMode(mode);
            showToast(`Driving Mode: ${mode === 'track' ? 'TRACK / DRIFT' : mode.toUpperCase()}`);
          }}
          onChangeDriveWeather={(w) => {
            setDriveWeather(w);
            const label = w.replace('_', ' ').toUpperCase();
            showToast(`Atmosphere: ${label}`);
          }}
          onToggleUnit={() => setUseKmh((u) => !u)}
          onChangeCameraMode={(mode) => {
            setDriveCameraMode(mode);
            showToast(`Camera: ${mode.toUpperCase()} CAM`);
          }}
          onToggleTractionControl={() => {
            setTractionControl((prev) => {
              const next = !prev;
              showToast(next ? 'Traction Control: ON' : 'Traction Control: OFF (Drift Mode)');
              return next;
            });
          }}
          onToggleAudio={() => setAudioEnabled((a) => !a)}
          onToggleShineMode={handleToggleShineMode}
          onReset={() => {
            setResetSignal((n) => n + 1);
            showToast('Vehicle position reset.');
          }}
          onReturnShowroom={() => setDriving(false)}
          onTouchControl={handleTouchControl}
        />
      )}

      {/* Web fallback for the native DX12 Firing Range */}
      {driving && rangeActive && !isDesktop && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#070a10]/92 backdrop-blur-md px-6">
          <div className="max-w-md w-full rounded-2xl border border-amber-400/30 bg-[#0c111a]/95 p-6 text-center">
            <div className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">
              {selectedGun.make} · {selectedGun.caliber}
            </div>
            <h2 className="font-display font-black text-2xl text-white mt-1">{selectedGun.name}</h2>
            <p className="text-sm text-slate-400 mt-2 leading-relaxed">
              The live firing range runs on the native DirectX 12 engine inside the Windows desktop app.
              Launch the desktop build to shoot the 25 / 50 / 100 m steel gongs.
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2 font-mono-num text-xs">
              <div className="rounded-lg bg-white/5 py-2">
                <div className="text-slate-500 text-[9px] uppercase">Ammo</div>
                <div className="text-white font-bold">{selectedGun.capacity} / {selectedGun.capacity}</div>
              </div>
              <div className="rounded-lg bg-white/5 py-2">
                <div className="text-slate-500 text-[9px] uppercase">RPM</div>
                <div className="text-white font-bold">{selectedGun.fireRateRpm}</div>
              </div>
              <div className="rounded-lg bg-white/5 py-2">
                <div className="text-slate-500 text-[9px] uppercase">Muzzle</div>
                <div className="text-white font-bold">{selectedGun.muzzleVelocity} m/s</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDriving(false);
                setRangeActive(false);
              }}
              className="mt-5 h-10 px-5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black uppercase tracking-widest cursor-pointer"
            >
              Return to Armory
            </button>
          </div>
        </div>
      )}

      {/* Forza Horizon-Style Full-Screen Visual Garage Gallery Modal */}
      <GarageModal
        open={garageOpen}
        catalog={catalog}
        activeVehicle={selectedVehicle}
        activePaintIndex={paintIndex}
        paintIndexByVehicle={paintIndexByVehicle}
        variantsByVehicle={variantsByVehicle}
        thumbnailsByVehicle={thumbnailsByVehicle}
        favoriteIds={favoriteIds}
        onClose={() => setGarageOpen(false)}
        onToggleFavorite={handleToggleFavorite}
        onSelectVehiclePaint={handleSelectVehiclePaint}
        onSelectAndEnterShowroom={(spec, pIdx) => {
          handleSelectVehicle(spec, pIdx);
          setGarageOpen(false);
          showToast(`Loaded ${spec.name} into Showroom`);
        }}
        onDriveNow={(spec, pIdx) => {
          handleSelectVehicle(spec, pIdx);
          setGarageOpen(false);
          setExploded(false);
          setViewMode('showcase');
          setDriving(true);
          showToast(`Driving ${spec.name} — WASD to Drive · Space Handbrake`);
        }}
        onAttachGlbForVehicle={(spec) => {
          handleSelectVehicle(spec);
          setGarageOpen(false);
          setGlbInitialQuery(spec.name);
          setGlbModalOpen(true);
        }}
      />

      {/* Forza-Style Full-Screen Visual Armory Gallery Modal (Gun Mode) */}
      <ArmoryModal
        open={armoryOpen}
        catalog={GUN_CATALOG}
        activeGun={selectedGun}
        activeFinishIndex={activeFinishIndex}
        finishIndexByGun={gunFinishByGun}
        variantsByVehicle={variantsByVehicle}
        favoriteIds={favoriteIds}
        onClose={() => setArmoryOpen(false)}
        onToggleFavorite={handleToggleFavorite}
        onSelectFinish={handleSelectGunFinish}
        onSelectAndEnterShowroom={(gun, finishIdx) => {
          handleSelectGun(gun);
          if (typeof finishIdx === 'number') handleSelectGunFinish(gun.id, finishIdx);
          setArmoryOpen(false);
          showToast(`Loaded ${gun.name} into Showroom`);
        }}
        onFireRange={(gun, finishIdx) => handleFireRange(gun, finishIdx)}
        onAttachGlb={(gun) => {
          setSelectedGunId(gun.id);
          setArmoryOpen(false);
          setGlbInitialQuery(gun.name);
          setGlbModalOpen(true);
        }}
      />

      {/* 4-Source @glb Multi-Variant & Creator Studio Acquisition Modal */}
      <GlbAcquisitionModal
        open={glbModalOpen}
        vehicle={activeSpec}
        catalog={activeCatalog}
        aiConfig={aiConfig}
        initialQuery={glbInitialQuery}
        textTo3DConfig={textTo3DConfig}
        variants={domainMode === 'gun' ? activeGunVariants : activeVehicleVariants}
        activeVariantId={domainMode === 'gun' ? activeGunVariantId : activeVariantId}
        onClose={() => setGlbModalOpen(false)}
        onGlbAttached={async (vehicleId, msg, newVariantId) => {
          await refreshVariants();
          if (newVariantId) {
            setActiveVariantByVehicle((prev) => ({ ...prev, [vehicleId]: newVariantId }));
          }
          setGlbVersion((v) => v + 1);
          showToast(msg);
        }}
        onCreatorVehicleImported={handleCreatorVehicleImported}
        onSelectVariant={handleSelectVariant}
        onRenameVariant={(variant, nextLabel) => void handleRenameVariant(variant, nextLabel)}
        onDeleteVariant={(variant) => void handleDeleteVariant(variant)}
        onOpen3DSettings={() => {
          setSettingsInitialTab('mesh3d');
          setSettingsOpen(true);
        }}
      />

      {/* Multi-Provider AI, 3D Mesh API & Batch .glb Slot Manager Modal */}
      <AISettingsModal
        open={settingsOpen}
        initialTab={settingsInitialTab}
        config={aiConfig}
        textTo3DConfig={textTo3DConfig}
        catalog={catalog}
        variantsByVehicle={variantsByVehicle}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onGlbStoreUpdated={async (msg) => {
          await refreshVariants();
          setGlbVersion((v) => v + 1);
          showToast(msg);
        }}
      />

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[62px] left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-[#0d1119]/95 border border-orange-500/45 text-xs sm:text-sm font-medium text-slate-100 shadow-2xl pointer-events-none max-w-[90vw] truncate"
        >
          {toast}
        </div>
      )}
    </main>
  );
}
