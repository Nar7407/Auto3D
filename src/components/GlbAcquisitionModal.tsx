import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  getGlbRecord,
  isValidGltfBlob,
  saveGlbBlob,
  triggerBlobDownload,
} from '../services/glbStorageService';
import { inspectGlbStats } from '../services/ModelLoaderService';
import {
  downloadSketchfabGlb,
  generateGlbViaApi,
  loadSketchfabToken,
  saveSketchfabToken,
  searchSketchfabModels,
  type SketchfabModelCard,
} from '../services/TextTo3DService';
import type { TextTo3DConfig, VehicleSpec } from '../types/vehicle';

interface GlbAcquisitionModalProps {
  open: boolean;
  vehicle: VehicleSpec;
  initialQuery?: string;
  textTo3DConfig: TextTo3DConfig;
  hasStoredGlb: boolean;
  onClose: () => void;
  onGlbAttached: (vehicleId: string, label: string) => void;
  onOpen3DSettings: () => void;
}

type ModalTab = 'sketchfab' | 'upload' | 'api';

export const GlbAcquisitionModal: React.FC<GlbAcquisitionModalProps> = ({
  open,
  vehicle,
  initialQuery,
  textTo3DConfig,
  hasStoredGlb,
  onClose,
  onGlbAttached,
  onOpen3DSettings,
}) => {
  const [tab, setTab] = useState<ModalTab>('sketchfab');

  // Tab 1: Sketchfab Search
  const [sfQuery, setSfQuery] = useState(vehicle.name);
  const [sfToken, setSfToken] = useState(() => loadSketchfabToken());
  const [sfLoading, setSfLoading] = useState(false);
  const [sfDownloadingUid, setSfDownloadingUid] = useState<string | null>(null);
  const [sfResults, setSfResults] = useState<SketchfabModelCard[]>([]);
  const [sfError, setSfError] = useState<string | null>(null);

  // Tab 2: Local Upload (TRELLIS.2 / Custom .glb)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadStats, setUploadStats] = useState<{
    fileName: string;
    triangles: number;
    meshes: number;
    sizeMb: string;
    blob: Blob;
  } | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Tab 3: Text-to-3D API (Tripo3D / Meshy)
  const [apiBusy, setApiBusy] = useState(false);
  const [apiPct, setApiPct] = useState(0);
  const [apiStatus, setApiStatus] = useState('');
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const q = (initialQuery && initialQuery.trim()) || vehicle.name;
      setSfQuery(q);
      setSfToken(loadSketchfabToken());
      setSfError(null);
      setUploadError(null);
      setApiError(null);
      setUploadStats(null);
      void runSketchfabSearch(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, vehicle.id, initialQuery]);

  if (!open) return null;

  const runSketchfabSearch = async (qStr: string) => {
    const q = qStr.trim();
    if (!q) return;
    setSfLoading(true);
    setSfError(null);
    try {
      const cards = await searchSketchfabModels(q);
      setSfResults(cards);
      if (cards.length === 0) {
        setSfError('No downloadable models matched that query. Try a shorter model name or upload a .glb file.');
      }
    } catch (err) {
      setSfError(err instanceof Error ? err.message : 'Sketchfab search failed.');
    } finally {
      setSfLoading(false);
    }
  };

  const handleSketchfabDownload = async (card: SketchfabModelCard) => {
    if (sfToken.trim()) saveSketchfabToken(sfToken);
    setSfDownloadingUid(card.uid);
    setSfError(null);
    try {
      const blob = await downloadSketchfabGlb(card.uid, sfToken, textTo3DConfig.corsProxyUrl);
      if (!(await isValidGltfBlob(blob))) {
        throw new Error('Downloaded file was not a valid .glb binary.');
      }
      await saveGlbBlob(vehicle.id, blob, `${vehicle.id}.glb`);
      onGlbAttached(vehicle.id, `Attached Sketchfab .glb ("${card.name}")`);
      onClose();
    } catch (err) {
      setSfError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setSfDownloadingUid(null);
    }
  };

  const handleFilePicked = async (file: File) => {
    setUploadBusy(true);
    setUploadError(null);
    try {
      if (!(await isValidGltfBlob(file))) {
        throw new Error('Selected file is not a valid binary .glb or .gltf model.');
      }
      await saveGlbBlob(vehicle.id, file, file.name);
      const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
      if (file.size <= 8 * 1024 * 1024) {
        const stats = await inspectGlbStats(file);
        setUploadStats({
          fileName: file.name,
          triangles: stats.triangles,
          meshes: stats.meshes,
          sizeMb: stats.sizeMb,
          blob: file,
        });
        onGlbAttached(vehicle.id, `Loaded ${file.name} (${stats.triangles.toLocaleString()} tris)`);
      } else {
        // Avoid double-parsing large high-poly GLBs; ShowroomScene loads directly with progress stages
        setUploadStats({
          fileName: file.name,
          triangles: 0,
          meshes: 1,
          sizeMb,
          blob: file,
        });
        onGlbAttached(vehicle.id, `Attached ${file.name} (${sizeMb} MB)`);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to parse .glb file.');
    } finally {
      setUploadBusy(false);
    }
  };

  const handleDownloadRenamed = async () => {
    if (uploadStats?.blob) {
      triggerBlobDownload(uploadStats.blob, `${vehicle.id}.glb`);
      return;
    }
    const rec = await getGlbRecord(vehicle.id);
    if (rec?.blob) {
      triggerBlobDownload(rec.blob, `${vehicle.id}.glb`);
    }
  };

  const handleRunApiGenerate = async () => {
    setApiBusy(true);
    setApiError(null);
    setApiPct(4);
    setApiStatus('Initializing 3D generation...');
    try {
      const { blob } = await generateGlbViaApi(vehicle.name, textTo3DConfig, (pct, msg) => {
        setApiPct(pct);
        setApiStatus(msg);
      });
      if (!(await isValidGltfBlob(blob))) {
        throw new Error('API returned an invalid .glb payload.');
      }
      await saveGlbBlob(vehicle.id, blob, `${vehicle.id}.glb`);
      onGlbAttached(vehicle.id, `Generated & attached ${textTo3DConfig.provider.toUpperCase()} .glb`);
      onClose();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : '3D mesh generation failed.');
    } finally {
      setApiBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/78 flex items-center justify-center p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0f1420] border border-white/14 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded bg-orange-500/20 border border-orange-400/40 font-mono-num text-[10px] font-bold text-orange-300">
                @glb
              </span>
              <h2 className="font-display font-semibold text-sm sm:text-base text-white truncate">
                3D Model Manager — {vehicle.name}
              </h2>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              Canonical slot: <span className="font-mono-num text-slate-300">/models/{vehicle.id}.glb</span>
              {hasStoredGlb && <span className="ml-2 text-emerald-400 font-semibold">· GLB Cached in IndexedDB</span>}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GLB modal"
            className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Source Tabs */}
        <div className="flex items-center gap-1 px-4 pt-3 pb-2 border-b border-white/10 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setTab('sketchfab')}
            className={`px-3 h-8 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'sketchfab'
                ? 'bg-orange-500 text-slate-950'
                : 'bg-white/[0.05] text-slate-300 hover:text-white'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>1. Sketchfab &amp; Free .glb</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('upload')}
            className={`px-3 h-8 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'upload'
                ? 'bg-orange-500 text-slate-950'
                : 'bg-white/[0.05] text-slate-300 hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>2. Upload .glb (TRELLIS.2 / Local)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('api')}
            className={`px-3 h-8 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'api'
                ? 'bg-orange-500 text-slate-950'
                : 'bg-white/[0.05] text-slate-300 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>3. Generate via Tripo3D / Meshy</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {tab === 'sketchfab' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runSketchfabSearch(sfQuery);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={sfQuery}
                  onChange={(e) => setSfQuery(e.target.value)}
                  placeholder="Search Sketchfab downloadable 3D vehicles..."
                  className="flex-1 h-9 px-3 rounded-xl bg-[#090c14] border border-white/14 text-xs sm:text-sm text-white focus:outline-none focus:border-orange-500"
                />
                <button
                  type="submit"
                  disabled={sfLoading}
                  className="px-4 h-9 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-xs font-bold text-slate-950 cursor-pointer shrink-0"
                >
                  {sfLoading ? 'Searching...' : 'Search'}
                </button>
              </form>

              {/* Optional Sketchfab Personal API Token for 1-Click Direct Download */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-xl bg-[#090c14] border border-white/10">
                <span className="text-[11px] text-slate-400 shrink-0">
                  Sketchfab API Token (1-Click .glb):
                </span>
                <input
                  type="password"
                  value={sfToken}
                  onChange={(e) => {
                    setSfToken(e.target.value);
                    saveSketchfabToken(e.target.value);
                  }}
                  placeholder="Optional free token from sketchfab.com/settings/password"
                  className="flex-1 h-7 px-2.5 rounded-lg bg-white/[0.04] border border-white/10 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                />
                <a
                  href={`https://sketchfab.com/search?q=${encodeURIComponent(sfQuery)}&type=models&features=downloadable`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-sky-400 hover:text-sky-300 flex items-center gap-1 shrink-0"
                >
                  <span>Sketchfab Web</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {sfError && (
                <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-400/35 text-xs text-amber-200">
                  {sfError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sfResults.map((card) => (
                  <div
                    key={card.uid}
                    className="rounded-xl bg-[#090c14] border border-white/10 overflow-hidden flex flex-col"
                  >
                    <div className="h-28 bg-slate-900 relative overflow-hidden">
                      {card.thumbnailUrl ? (
                        <img
                          src={card.thumbnailUrl}
                          alt={card.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                          3D Preview
                        </div>
                      )}
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 font-mono-num text-[10px] text-slate-200">
                        {(card.faceCount / 1000).toFixed(1)}k faces
                      </span>
                    </div>
                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-white truncate">{card.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          by {card.author} · {card.license}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={sfDownloadingUid === card.uid}
                          onClick={() => void handleSketchfabDownload(card)}
                          className="flex-1 h-7 rounded-lg bg-orange-500/90 hover:bg-orange-400 disabled:opacity-50 text-[11px] font-bold text-slate-950 flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>{sfDownloadingUid === card.uid ? 'Loading...' : 'Attach .glb'}</span>
                        </button>
                        <a
                          href={card.viewerUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="Open on Sketchfab"
                          className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/12 flex items-center justify-center text-slate-300"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'upload' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = Array.from(e.dataTransfer.files).find((x) => /\.(glb|gltf)$/i.test(x.name));
                  if (f) void handleFilePicked(f);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-2xl border-2 border-dashed border-white/20 hover:border-orange-500/70 bg-[#090c14] p-7 text-center cursor-pointer transition-colors"
              >
                <Upload className="w-8 h-8 text-orange-400 mx-auto mb-2" />
                <div className="text-sm font-semibold text-white">
                  {uploadBusy ? 'Inspecting & Normalizing .glb...' : 'Click or Drop TRELLIS.2 / Custom .glb Here'}
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Auto-scales to {vehicle.dims.length.toFixed(2)}m, grounds wheels at y = 0, splits single-mesh models for Exploded View &amp; Drive Mode, and caches in IndexedDB.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFilePicked(f);
                  }}
                />
              </div>

              {uploadError && (
                <div className="p-3 rounded-xl bg-red-500/12 border border-red-400/35 text-xs text-red-200">
                  {uploadError}
                </div>
              )}

              {(uploadStats || hasStoredGlb) && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold text-emerald-200">
                        {uploadStats ? `Attached: ${uploadStats.fileName}` : `Active .glb Cached for ${vehicle.name}`}
                      </div>
                      {uploadStats && (
                        <div className="font-mono-num text-[11px] text-slate-300 mt-0.5">
                          {uploadStats.triangles.toLocaleString()} triangles · {uploadStats.meshes} meshes · {uploadStats.sizeMb} MB
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadRenamed()}
                    className="px-3 h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download {vehicle.id}.glb</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'api' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#090c14] border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-orange-400" />
                    <span className="text-sm font-semibold text-white">
                      {textTo3DConfig.provider === 'tripo3d'
                        ? 'Tripo3D v3.1 (v3.1-20260211)'
                        : 'Meshy AI (meshy-7.1 PBR)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpen3DSettings();
                    }}
                    className="text-xs text-sky-400 hover:text-sky-300 underline cursor-pointer"
                  >
                    Configure Key / Proxy
                  </button>
                </div>
                <p className="text-xs text-slate-400">
                  Prompt: <span className="text-slate-200">&ldquo;{vehicle.name}, automotive studio 3D model, separated wheels and body, high detail PBR&rdquo;</span>
                </p>
                {!textTo3DConfig.apiKey && (
                  <p className="text-xs text-amber-300">
                    No {textTo3DConfig.provider.toUpperCase()} API key set yet. Click &ldquo;Configure Key / Proxy&rdquo; above to add your key.
                  </p>
                )}
              </div>

              {apiBusy && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-200">{apiStatus}</span>
                    <span className="font-mono-num text-orange-300 font-semibold">{apiPct}%</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-orange-500 transition-[width] duration-300"
                      style={{ width: `${apiPct}%` }}
                    />
                  </div>
                </div>
              )}

              {apiError && (
                <div className="p-3 rounded-xl bg-red-500/12 border border-red-400/35 text-xs text-red-200">
                  {apiError}
                </div>
              )}

              <button
                type="button"
                disabled={apiBusy || !textTo3DConfig.apiKey}
                onClick={() => void handleRunApiGenerate()}
                className="w-full h-10 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:opacity-45 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {apiBusy
                    ? `Generating 3D .glb (${apiPct}%)...`
                    : `Generate Real .glb for ${vehicle.name}`}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
