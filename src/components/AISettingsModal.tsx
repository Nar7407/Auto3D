import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FolderUp,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { PROVIDER_DEFAULTS } from '../services/aiVehicleGenerator';
import {
  addGlbVariant,
  autoLabelFromFilename,
  clearAllGlbBlobs,
  clearVehicleGlbVariants,
  getGlbRecord,
  isValidGltfBlob,
  matchFilenameToVehicle,
  triggerBlobDownload,
} from '../services/glbStorageService';
import { isDesktop, pickNativeGlbFolder } from '../services/desktopBridge';
import { assignVaultVehicle, renameVaultModel } from '../services/desktopVault';
import {
  loadSketchfabToken,
  saveSketchfabToken,
} from '../services/TextTo3DService';
import type {
  AIProviderConfig,
  AIProviderType,
  GlbVariant,
  TextTo3DConfig,
  TextTo3DProviderType,
  VehicleSpec,
} from '../types/vehicle';

export type SettingsTab = 'llm' | 'mesh3d' | 'batch_glb';

interface AISettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  config: AIProviderConfig;
  textTo3DConfig: TextTo3DConfig;
  catalog: VehicleSpec[];
  variantsByVehicle: Record<string, GlbVariant[]>;
  onClose: () => void;
  onSave: (cfg: AIProviderConfig, meshCfg: TextTo3DConfig) => void;
  onGlbStoreUpdated: (msg: string) => void;
}

export const AISettingsModal: React.FC<AISettingsModalProps> = ({
  open,
  initialTab = 'llm',
  config,
  textTo3DConfig,
  catalog,
  variantsByVehicle,
  onClose,
  onSave,
  onGlbStoreUpdated,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  // LLM Settings
  const [provider, setProvider] = useState<AIProviderType>(config.provider);
  const [baseUrl, setBaseUrl] = useState(config.baseUrl);
  const [model, setModel] = useState(config.model);
  const [apiKey, setApiKey] = useState(config.apiKey);

  // 3D Mesh API + Sketchfab Settings
  const [meshProvider, setMeshProvider] = useState<TextTo3DProviderType>(textTo3DConfig.provider);
  const [meshApiKey, setMeshApiKey] = useState(textTo3DConfig.apiKey);
  const [corsProxyUrl, setCorsProxyUrl] = useState(textTo3DConfig.corsProxyUrl);
  const [sketchfabToken, setSketchfabToken] = useState(() => loadSketchfabToken());

  // Batch GLB Manager
  const [slotFilter, setSlotFilter] = useState('');
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const bulkInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setProvider(config.provider);
      setBaseUrl(config.baseUrl);
      setModel(config.model);
      setApiKey(config.apiKey);
      setMeshProvider(textTo3DConfig.provider);
      setMeshApiKey(textTo3DConfig.apiKey);
      setCorsProxyUrl(textTo3DConfig.corsProxyUrl);
      setSketchfabToken(loadSketchfabToken());
      setBatchStatus(null);
    }
  }, [open, initialTab, config, textTo3DConfig]);

  if (!open) return null;

  const handleProviderChange = (next: AIProviderType) => {
    setProvider(next);
    setBaseUrl(PROVIDER_DEFAULTS[next].baseUrl);
    setModel(PROVIDER_DEFAULTS[next].model);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveSketchfabToken(sketchfabToken);
    onSave(
      {
        provider,
        baseUrl: baseUrl.trim() || PROVIDER_DEFAULTS[provider].baseUrl,
        model: model.trim() || PROVIDER_DEFAULTS[provider].model,
        apiKey: apiKey.trim(),
      },
      {
        provider: meshProvider,
        apiKey: meshApiKey.trim(),
        corsProxyUrl: corsProxyUrl.trim(),
      }
    );
    onClose();
  };

  const handleBulkFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    let matched = 0;
    let skipped = 0;
    const perVehicleAdded: Record<string, number> = {};
    for (const f of Array.from(files)) {
      if (!/\.(glb|gltf)$/i.test(f.name) || !(await isValidGltfBlob(f))) {
        skipped++;
        continue;
      }
      const target = matchFilenameToVehicle(f.name, catalog);
      if (target) {
        const existingCount =
          (variantsByVehicle[target.id]?.length || 0) + (perVehicleAdded[target.id] || 0);
        await addGlbVariant(target.id, f, {
          fileName: f.name,
          sourceType: 'upload',
          vehicle: target,
          existingCount,
        });
        perVehicleAdded[target.id] = (perVehicleAdded[target.id] || 0) + 1;
        matched++;
      } else {
        skipped++;
      }
    }
    const msg = `Batch upload complete: ${matched} .glb variant${matched === 1 ? '' : 's'} matched & cached${skipped ? `, ${skipped} unmatched` : ''}.`;
    setBatchStatus(msg);
    onGlbStoreUpdated(msg);
  };

  const handleNativeFolderImport = async () => {
    if (!isDesktop) return;
    try {
      const models = await pickNativeGlbFolder('');
      if (!models.length) {
        setBatchStatus('No .glb or .gltf files found in that folder.');
        return;
      }

      let matched = 0;
      let skipped = 0;
      const perVehicleAdded: Record<string, number> = {};

      for (const model of models) {
        const target = matchFilenameToVehicle(model.fileName, catalog);
        if (!target) {
          skipped++;
          continue;
        }

        const assigned = await assignVaultVehicle(model.id, target.id);
        if (!assigned) {
          skipped++;
          continue;
        }

        const existingCount =
          (variantsByVehicle[target.id]?.length || 0) + (perVehicleAdded[target.id] || 0);
        await renameVaultModel(
          assigned.id,
          autoLabelFromFilename(model.fileName, target, existingCount)
        );
        perVehicleAdded[target.id] = (perVehicleAdded[target.id] || 0) + 1;
        matched++;
      }

      const msg = `Folder import complete: ${matched} .glb variant${matched === 1 ? '' : 's'} matched & stored on disk${skipped ? `, ${skipped} unmatched` : ''}.`;
      setBatchStatus(msg);
      onGlbStoreUpdated(msg);
    } catch (error) {
      setBatchStatus(error instanceof Error ? error.message : 'Folder import failed.');
    }
  };

  const handleSlotFilesUpload = async (vehicle: VehicleSpec, files: FileList | null) => {
    if (!files || files.length === 0) return;
    let added = 0;
    const baseCount = variantsByVehicle[vehicle.id]?.length || 0;
    for (const file of Array.from(files)) {
      if (!(await isValidGltfBlob(file))) continue;
      await addGlbVariant(vehicle.id, file, {
        fileName: file.name,
        sourceType: 'upload',
        vehicle,
        existingCount: baseCount + added,
      });
      added++;
    }
    if (added === 0) {
      setBatchStatus('Selected files were not valid binary .glb/.gltf models.');
      return;
    }
    const msg = `Added ${added} .glb variant${added === 1 ? '' : 's'} to ${vehicle.name}.`;
    setBatchStatus(msg);
    onGlbStoreUpdated(msg);
  };

  const handleExportSlot = async (vehicleId: string) => {
    const list = variantsByVehicle[vehicleId] || [];
    const latest = list[list.length - 1];
    if (!latest?.blobKey) return;
    const rec = await getGlbRecord(latest.blobKey);
    if (rec?.blob) {
      triggerBlobDownload(rec.blob, `${vehicleId}.glb`);
    }
  };

  const handleDeleteSlot = async (vehicleId: string) => {
    await clearVehicleGlbVariants(vehicleId);
    onGlbStoreUpdated(`Removed all cached .glb variants for ${vehicleId}.`);
  };

  const handleClearAll = async () => {
    await clearAllGlbBlobs();
    setBatchStatus('Cleared all cached .glb variants from IndexedDB.');
    onGlbStoreUpdated('Cleared all cached .glb variants.');
  };

  const readyCount = catalog.filter((v) => (variantsByVehicle[v.id]?.length || 0) > 0).length;
  const filteredSlots = catalog.filter((v) => {
    const q = slotFilter.trim().toLowerCase();
    if (!q) return true;
    return v.name.toLowerCase().includes(q) || v.id.toLowerCase().includes(q) || v.make.toLowerCase().includes(q);
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-black/78 flex items-center justify-center p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0f1420] border border-white/14 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 shrink-0">
          <h2 className="font-display font-semibold text-base text-white">
            Atelier Motor Settings &amp; .glb Manager
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Settings Tabs */}
        <div className="flex items-center gap-1.5 px-5 pt-3 pb-2 border-b border-white/10 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setTab('llm')}
            className={`px-3 h-8 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'llm' ? 'bg-orange-500 text-slate-950' : 'bg-white/[0.05] text-slate-300 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Specs LLM</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('mesh3d')}
            className={`px-3 h-8 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'mesh3d' ? 'bg-orange-500 text-slate-950' : 'bg-white/[0.05] text-slate-300 hover:text-white'
            }`}
          >
            <FolderUp className="w-3.5 h-3.5" />
            <span>3D Mesh APIs &amp; Sketchfab</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('batch_glb')}
            className={`px-3 h-8 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'batch_glb' ? 'bg-orange-500 text-slate-950' : 'bg-white/[0.05] text-slate-300 hover:text-white'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Batch .glb Slots ({readyCount}/{catalog.length})</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {tab === 'llm' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="ai-provider">
                  LLM Provider (Auto-Resolves Vehicle Specs, Trims &amp; Factory Paints)
                </label>
                <select
                  id="ai-provider"
                  value={provider}
                  onChange={(e) => handleProviderChange(e.target.value as AIProviderType)}
                  className="w-full h-10 px-3 rounded-xl bg-[#090c14] border border-white/14 text-sm text-white focus:outline-none focus:border-orange-500"
                >
                  <option value="gemini">Gemini (Google AI)</option>
                  <option value="openai">OpenAI-Compatible (OpenAI, DeepSeek, OpenRouter, Local)</option>
                  <option value="anthropic">Anthropic (Claude)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="ai-baseurl">
                  Base URL
                </label>
                <input
                  id="ai-baseurl"
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#090c14] border border-white/14 text-sm text-white focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="ai-model">
                  Model Name
                </label>
                <input
                  id="ai-model"
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="gemini-2.5-flash, gpt-4o-mini, claude-sonnet-4-6"
                  className="w-full h-10 px-3 rounded-xl bg-[#090c14] border border-white/14 text-sm text-white focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="ai-key">
                  API Key (Stored in browser localStorage)
                </label>
                <input
                  id="ai-key"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Optional — leave empty for offline parametric classifier"
                  className="w-full h-10 px-3 rounded-xl bg-[#090c14] border border-white/14 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                />
              </div>
            </>
          )}

          {tab === 'mesh3d' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="mesh-provider">
                  Text-to-3D Mesh Provider
                </label>
                <select
                  id="mesh-provider"
                  value={meshProvider}
                  onChange={(e) => setMeshProvider(e.target.value as TextTo3DProviderType)}
                  className="w-full h-10 px-3 rounded-xl bg-[#090c14] border border-white/14 text-sm text-white focus:outline-none focus:border-orange-500"
                >
                  <option value="tripo3d">Tripo3D v3.1 (v3.1-20260211)</option>
                  <option value="meshy">Meshy AI (meshy-7.1 PBR)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="mesh-key">
                  {meshProvider === 'tripo3d' ? 'Tripo3D' : 'Meshy'} API Key
                </label>
                <input
                  id="mesh-key"
                  type="password"
                  value={meshApiKey}
                  onChange={(e) => setMeshApiKey(e.target.value)}
                  placeholder="Enter Tripo3D or Meshy API key"
                  className="w-full h-10 px-3 rounded-xl bg-[#090c14] border border-white/14 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="sf-token">
                  Sketchfab Personal API Token (1-Click .glb Downloads)
                </label>
                <input
                  id="sf-token"
                  type="password"
                  value={sketchfabToken}
                  onChange={(e) => setSketchfabToken(e.target.value)}
                  placeholder="Free token from sketchfab.com/settings/password"
                  className="w-full h-10 px-3 rounded-xl bg-[#090c14] border border-white/14 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="cors-proxy">
                  Optional CORS Proxy URL
                </label>
                <input
                  id="cors-proxy"
                  type="text"
                  value={corsProxyUrl}
                  onChange={(e) => setCorsProxyUrl(e.target.value)}
                  placeholder="e.g. https://corsproxy.io/?{url} (optional)"
                  className="w-full h-10 px-3 rounded-xl bg-[#090c14] border border-white/14 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                />
              </div>
            </>
          )}

          {tab === 'batch_glb' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#090c14] border border-white/10">
                <div>
                  <div className="text-xs font-semibold text-white">
                    Bulk Upload .glb Files (Auto-Matches Filenames)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    e.g. <span className="font-mono-num">nissan-gt-r-r35-nismo.glb</span>,{' '}
                    <span className="font-mono-num">bmw-m-1000-rr.glb</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => bulkInputRef.current?.click()}
                    className="px-3 h-8 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderUp className="w-3.5 h-3.5" />
                    <span>Bulk Upload .glb</span>
                  </button>
                  {isDesktop && (
                    <button
                      type="button"
                      onClick={() => void handleNativeFolderImport()}
                      className="px-3 h-8 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <FolderUp className="w-3.5 h-3.5" />
                      <span>Import Folder</span>
                    </button>
                  )}
                  {readyCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleClearAll()}
                      className="px-2.5 h-8 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-400/30 text-red-200 text-xs font-medium cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>
                <input
                  ref={bulkInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleBulkFiles(e.target.files)}
                />
              </div>

              {batchStatus && (
                <div className="px-3 py-2 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-200">
                  {batchStatus}
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={slotFilter}
                  onChange={(e) => setSlotFilter(e.target.value)}
                  placeholder="Filter 54+ vehicle slots..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#090c14] border border-white/12 text-xs text-white focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-white/8 rounded-xl border border-white/10 bg-[#090c14]">
                {filteredSlots.map((v) => {
                  const list = variantsByVehicle[v.id] || [];
                  const totalMb = list.reduce((sum, item) => sum + (item.fileSizeMb || 0), 0);
                  return (
                    <div
                      key={v.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">{v.name}</div>
                        <div className="font-mono-num text-[10px] text-slate-400 truncate">
                          /models/{v.id}.glb
                          {list.length > 0
                            ? ` · ${list.map((item) => item.label).join(', ')} (${totalMb.toFixed(2)} MB)`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {list.length > 0 ? (
                          <>
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-semibold text-emerald-300 flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              {list.length > 1 ? `${list.length} GLBs Ready` : 'GLB Ready'}
                            </span>
                            <label className="px-2 h-7 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[11px] font-medium text-sky-200 flex items-center cursor-pointer">
                              + Add
                              <input
                                type="file"
                                accept=".glb,.gltf"
                                multiple
                                className="hidden"
                                onChange={(e) => {
                                  void handleSlotFilesUpload(v, e.target.files);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              title={`Export latest ${v.id}.glb`}
                              onClick={() => void handleExportSlot(v.id)}
                              className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/12 flex items-center justify-center text-slate-300 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Remove all cached .glb variants"
                              onClick={() => void handleDeleteSlot(v.id)}
                              className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-red-500/20 flex items-center justify-center text-slate-400 hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="px-2 py-0.5 rounded bg-amber-500/12 border border-amber-500/35 text-[10px] font-semibold text-amber-300">
                              Missing GLB
                            </span>
                            <label className="px-2 h-7 rounded-lg bg-white/[0.08] hover:bg-white/15 text-[11px] font-medium text-slate-200 flex items-center cursor-pointer">
                              Upload
                              <input
                                type="file"
                                accept=".glb,.gltf"
                                multiple
                                className="hidden"
                                onChange={(e) => {
                                  void handleSlotFilesUpload(v, e.target.files);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#090c14]/70 border-t border-white/10 shrink-0">
          <div className="text-[11px] text-slate-400">
            Keys &amp; .glb blobs stay 100% local in your browser.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 h-9 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 h-9 rounded-xl bg-orange-500 hover:bg-orange-400 text-xs font-bold text-slate-950 cursor-pointer"
            >
              Save Settings
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
