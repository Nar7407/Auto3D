import { useCallback, useEffect, useRef, useState } from 'react';
import { AISettingsModal, type SettingsTab } from './components/AISettingsModal';
import { BottomConfigurator } from './components/BottomConfigurator';
import { DriveHud } from './components/DriveHud';
import { GlbAcquisitionModal } from './components/GlbAcquisitionModal';
import { InspectionOverlays } from './components/InspectionOverlays';
import { TopHeader } from './components/TopHeader';
import { VehicleHud } from './components/VehicleHud';
import { VEHICLE_CATALOG } from './data/vehicleCatalog';
import { DRIVE_ENVIRONMENT_PRESETS } from './engine/physics/DriveSimulator';
import { ShowroomScene, type VehicleLoadedInfo } from './engine/ShowroomScene';
import {
  classifyVehicleOffline,
  generateVehicleSpec,
  loadAIConfig,
  saveAIConfig,
} from './services/aiVehicleGenerator';
import {
  isValidGltfBlob,
  listStoredGlbMetas,
  saveGlbBlob,
  type StoredGlbMeta,
} from './services/glbStorageService';
import { loadTextTo3DConfig, saveTextTo3DConfig } from './services/TextTo3DService';
import type {
  AIProviderConfig,
  DriveControlsInput,
  DriveEnvironmentId,
  DriveTelemetry,
  SubAssemblyKey,
  TextTo3DConfig,
  VehicleCategory,
  VehicleSpec,
  ViewMode,
  XRaySubsystem,
} from './types/vehicle';

const CUSTOM_VEHICLES_KEY = 'atelier_motor_custom_vehicles_v1';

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
};

function loadPersistedCustomVehicles(): VehicleSpec[] {
  try {
    const raw = localStorage.getItem(CUSTOM_VEHICLES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is VehicleSpec => Boolean(v && typeof v.id === 'string' && v.dims && v.visualDNA));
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
  const [paintIndex, setPaintIndex] = useState<number>(initial.current.paintIndex);
  const [trimIndex, setTrimIndex] = useState<number>(initial.current.trimIndex);
  const [activeCategory, setActiveCategory] = useState<VehicleCategory>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('showcase');
  const [exploded, setExploded] = useState<boolean>(false);
  const [explodeAmount, setExplodeAmount] = useState<number>(0.8);
  const [selectedPartKey, setSelectedPartKey] = useState<SubAssemblyKey | null>(null);
  const [isolatePartKey, setIsolatePartKey] = useState<SubAssemblyKey | null>(null);
  const [windTunnel, setWindTunnel] = useState<boolean>(true);
  const [xrayFilters, setXrayFilters] = useState<Record<XRaySubsystem, boolean>>({
    engine: true,
    battery: true,
    frame: true,
    suspension: true,
  });
  const [turntable, setTurntable] = useState<boolean>(true);
  const [dockCompact, setDockCompact] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  // Driving Mode State (Default: Race Circuit)
  const [driving, setDriving] = useState<boolean>(false);
  const [driveEnvironment, setDriveEnvironment] = useState<DriveEnvironmentId>('race_circuit');
  const [useKmh, setUseKmh] = useState<boolean>(true);
  const [hoodCam, setHoodCam] = useState<boolean>(false);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [telemetry, setTelemetry] = useState<DriveTelemetry>(INITIAL_TELEMETRY);

  // AI, 3D Mesh API & IndexedDB `.glb` State
  const [aiConfig, setAiConfig] = useState<AIProviderConfig>(() => loadAIConfig());
  const [textTo3DConfig, setTextTo3DConfig] = useState<TextTo3DConfig>(() => loadTextTo3DConfig());
  const [storedGlbs, setStoredGlbs] = useState<Record<string, StoredGlbMeta>>({});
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

  const refreshStoredGlbs = useCallback(async () => {
    const metas = await listStoredGlbMetas();
    setStoredGlbs(metas);
  }, []);

  useEffect(() => {
    void refreshStoredGlbs();
  }, [refreshStoredGlbs]);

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
      if (e.code === 'Space') {
        driveControlsRef.current.handbrake = true;
        if (driving) e.preventDefault();
      }
      if (k === 'r' && driving) {
        setResetSignal((n) => n + 1);
        showToast('Vehicle position reset.');
      }
      if (k === 'c' && driving) {
        setHoodCam((h) => !h);
      }
      if (k === 'h' && !driving) {
        setDockCompact((c) => !c);
      }
      if (e.key === 'Escape') {
        if (glbModalOpen) setGlbModalOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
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
      if (e.code === 'Space') driveControlsRef.current.handbrake = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [driving, settingsOpen, glbModalOpen, selectedPartKey, showToast]);

  const handleSelectVehicle = useCallback((spec: VehicleSpec) => {
    setDriving(false);
    setSelectedVehicle(spec);
    setPaintIndex(0);
    setTrimIndex(0);
    setSelectedPartKey(null);
    setIsolatePartKey(null);
  }, []);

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

  const handleDropGlbFile = useCallback(
    async (file: File) => {
      if (!(await isValidGltfBlob(file))) {
        showToast(`"${file.name}" is not a valid binary .glb or .gltf file.`);
        return;
      }
      await saveGlbBlob(selectedVehicle.id, file, file.name);
      await refreshStoredGlbs();
      setGlbVersion((v) => v + 1);
      showToast(`Attached ${file.name} to ${selectedVehicle.name} (saved in IndexedDB).`);
    },
    [selectedVehicle.id, selectedVehicle.name, refreshStoredGlbs, showToast]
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
    (key: keyof DriveControlsInput, active: boolean) => {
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

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b0e14]">
      {/* Full-Viewport Three.js 3D Showroom & 5-World Driving Canvas */}
      <ShowroomScene
        vehicle={selectedVehicle}
        paintIndex={paintIndex}
        trimIndex={trimIndex}
        glbVersion={glbVersion}
        viewMode={viewMode}
        exploded={exploded}
        explodeAmount={explodeAmount}
        selectedPartKey={selectedPartKey}
        isolatePartKey={isolatePartKey}
        windTunnel={windTunnel}
        xrayFilters={xrayFilters}
        turntable={turntable}
        driving={driving}
        driveEnvironment={driveEnvironment}
        hoodCam={hoodCam}
        audioEnabled={audioEnabled}
        resetSignal={resetSignal}
        driveControlsRef={driveControlsRef}
        onTelemetry={setTelemetry}
        onSelectPart={(pk) => {
          setSelectedPartKey(pk);
          if (!pk) setIsolatePartKey(null);
        }}
        onVehicleLoaded={setLoadedInfo}
        onDropGlbFile={(file) => void handleDropGlbFile(file)}
      />

      {/* Showroom Overlay UI */}
      {!driving && (
        <>
          <TopHeader
            catalog={catalog}
            activeVehicle={selectedVehicle}
            activeCategory={activeCategory}
            viewMode={viewMode}
            exploded={exploded}
            isGenerating={isGenerating}
            aiConfig={aiConfig}
            storedGlbs={storedGlbs}
            onCategoryChange={handleCategoryChange}
            onSelectVehicle={handleSelectVehicle}
            onBuildCustom={handleBuildCustom}
            onOpenGlbModal={(q) => {
              setGlbInitialQuery(q || selectedVehicle.name);
              setGlbModalOpen(true);
            }}
            onViewModeChange={(mode) => {
              setViewMode(mode);
              if (mode === 'wireframe') showToast('CAD Wireframe & Wind Tunnel Telemetry Active');
              else if (mode === 'xray') showToast('Thermal X-Ray Subsystem Inspector Active');
            }}
            onToggleExploded={() => {
              setExploded((prev) => {
                const next = !prev;
                if (!next) {
                  setSelectedPartKey(null);
                  setIsolatePartKey(null);
                } else if (explodeAmount < 0.15) {
                  setExplodeAmount(0.8);
                }
                showToast(
                  next
                    ? 'Exploded View Active — Click any assembly to inspect or isolate'
                    : 'Reassembling Vehicle Parts'
                );
                return next;
              });
            }}
            onOpenSettings={() => {
              setSettingsInitialTab('llm');
              setSettingsOpen(true);
            }}
          />

          <VehicleHud vehicle={selectedVehicle} trimIndex={trimIndex} />

          <InspectionOverlays
            viewMode={viewMode}
            exploded={exploded}
            explodeAmount={explodeAmount}
            selectedPartKey={selectedPartKey}
            isolatePartKey={isolatePartKey}
            windTunnel={windTunnel}
            xrayFilters={xrayFilters}
            loadedInfo={loadedInfo}
            onChangeExplodeAmount={setExplodeAmount}
            onClearSelectedPart={() => {
              setSelectedPartKey(null);
              setIsolatePartKey(null);
            }}
            onToggleIsolatePart={handleToggleIsolatePart}
            onToggleWindTunnel={() => setWindTunnel((w) => !w)}
            onToggleXraySubsystem={handleToggleXraySubsystem}
            onOpenGlbModal={() => {
              setGlbInitialQuery(selectedVehicle.name);
              setGlbModalOpen(true);
            }}
          />

          <BottomConfigurator
            vehicle={selectedVehicle}
            paintIndex={paintIndex}
            trimIndex={trimIndex}
            compact={dockCompact}
            turntable={turntable}
            shareCopied={shareCopied}
            onSelectPaint={setPaintIndex}
            onSelectTrim={setTrimIndex}
            onToggleCompact={() => setDockCompact((c) => !c)}
            onPrevVehicle={() => cycleVehicle(-1)}
            onNextVehicle={() => cycleVehicle(1)}
            onToggleTurntable={() => setTurntable((t) => !t)}
            onShare={handleShare}
            onDriveIt={() => {
              setExploded(false);
              setSelectedPartKey(null);
              setIsolatePartKey(null);
              setDriving(true);
              showToast(
                `${DRIVE_ENVIRONMENT_PRESETS[driveEnvironment].label} — Switch worlds anytime in Drive HUD`
              );
            }}
          />
        </>
      )}

      {/* Multi-Environment Driving Mode HUD + Mobile Touch Pedals */}
      {driving && (
        <DriveHud
          vehicle={selectedVehicle}
          trimIndex={trimIndex}
          telemetry={telemetry}
          driveEnvironment={driveEnvironment}
          useKmh={useKmh}
          hoodCam={hoodCam}
          audioEnabled={audioEnabled}
          onChangeEnvironment={(env) => {
            setDriveEnvironment(env);
            showToast(`World switched to ${DRIVE_ENVIRONMENT_PRESETS[env].label}`);
          }}
          onToggleUnit={() => setUseKmh((u) => !u)}
          onToggleCam={() => setHoodCam((c) => !c)}
          onToggleAudio={() => setAudioEnabled((a) => !a)}
          onReset={() => {
            setResetSignal((n) => n + 1);
            showToast('Vehicle position reset.');
          }}
          onReturnShowroom={() => setDriving(false)}
          onTouchControl={handleTouchControl}
        />
      )}

      {/* 3-Source @glb Acquisition Modal */}
      <GlbAcquisitionModal
        open={glbModalOpen}
        vehicle={selectedVehicle}
        initialQuery={glbInitialQuery}
        textTo3DConfig={textTo3DConfig}
        hasStoredGlb={Boolean(storedGlbs[selectedVehicle.id])}
        onClose={() => setGlbModalOpen(false)}
        onGlbAttached={async (_vehicleId, msg) => {
          await refreshStoredGlbs();
          setGlbVersion((v) => v + 1);
          showToast(msg);
        }}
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
        storedGlbs={storedGlbs}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onGlbStoreUpdated={async (msg) => {
          await refreshStoredGlbs();
          setGlbVersion((v) => v + 1);
          showToast(msg);
        }}
      />

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[106px] sm:top-[112px] left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-[#0d1119]/95 border border-orange-500/45 text-xs sm:text-sm font-medium text-slate-100 shadow-2xl pointer-events-none max-w-[90vw] truncate"
        >
          {toast}
        </div>
      )}
    </main>
  );
}
