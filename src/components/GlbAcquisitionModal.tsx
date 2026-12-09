import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CheckSquare,
  Cpu,
  Download,
  ExternalLink,
  FolderDown,
  Globe,
  Link2,
  Loader2,
  Pencil,
  RotateCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { invoke, isDesktop, onDesktopEvent } from '../services/desktopBridge';
import { generateVehicleSpec } from '../services/aiVehicleGenerator';
import {
  addGlbVariant,
  cleanCreatorModelTitle,
  getGlbRecord,
  isValidGltfBlob,
  matchCreatorTitleToVehicle,
  triggerBlobDownload,
} from '../services/glbStorageService';
import { inspectGlbStats } from '../services/ModelLoaderService';
import {
  downloadSketchfabGlb,
  fetchCreatorFullLibrary,
  generateGlbViaApi,
  loadSketchfabToken,
  parseSketchfabCreatorInput,
  saveSketchfabToken,
  searchSketchfabModels,
  type SketchfabModelCard,
} from '../services/TextTo3DService';
import {
  isGunSpec,
  type AIProviderConfig,
  type CreatorCredit,
  type GlbVariant,
  type TextTo3DConfig,
  type VehicleSpec,
} from '../types/vehicle';

interface GlbAcquisitionModalProps {
  open: boolean;
  vehicle: VehicleSpec;
  catalog: VehicleSpec[];
  aiConfig: AIProviderConfig;
  initialQuery?: string;
  textTo3DConfig: TextTo3DConfig;
  variants: GlbVariant[];
  activeVariantId: string | null;
  onClose: () => void;
  onGlbAttached: (vehicleId: string, label: string, newVariantId?: string) => void;
  onCreatorVehicleImported: (
    targetVehicle: VehicleSpec,
    isNewVehicle: boolean,
    variantId: string,
    message: string,
    shouldSelect: boolean
  ) => Promise<void> | void;
  onSelectVariant: (variantId: string) => void;
  onRenameVariant: (variant: GlbVariant, nextLabel: string) => void;
  onDeleteVariant: (variant: GlbVariant) => void;
  onOpen3DSettings: () => void;
}

type ModalTab = 'upload' | 'creator' | 'sketchfab' | 'api';
type CreatorCategoryFilter = 'all' | 'cars' | 'bikes';

type SearchRepoId =
  | 'sketchfab'
  | 'polyhaven'
  | 'polypizza'
  | 'thingiverse'
  | 'printables'
  | 'blendswap'
  | 'cgtrader'
  | 'turbosquid'
  | 'free3d'
  | 'fab'
  | 'myminifactory';

interface SearchRepoConfig {
  id: SearchRepoId;
  label: string;
  mode: 'api' | 'webview';
  badge: string;
  buildUrl: (query: string) => string;
}

const SEARCH_REPOS: SearchRepoConfig[] = [
  {
    id: 'sketchfab',
    label: 'Sketchfab',
    mode: 'api',
    badge: 'API · .glb',
    buildUrl: (q) => `https://sketchfab.com/search?q=${encodeURIComponent(q)}&type=models&features=downloadable`,
  },
  {
    id: 'polyhaven',
    label: 'Poly Haven',
    mode: 'api',
    badge: 'CC0 · No Account',
    buildUrl: (q) => `https://polyhaven.com/models?s=${encodeURIComponent(q)}`,
  },
  {
    id: 'polypizza',
    label: 'Poly Pizza',
    mode: 'api',
    badge: 'Free · No Login',
    buildUrl: (q) => (q.trim() ? `https://poly.pizza/search/${encodeURIComponent(q.trim())}` : 'https://poly.pizza/explore'),
  },
  {
    id: 'thingiverse',
    label: 'Thingiverse',
    mode: 'webview',
    badge: 'Free · CC',
    buildUrl: (q) => `https://www.thingiverse.com/search?q=${encodeURIComponent(q)}&type=things&sort=relevant`,
  },
  {
    id: 'printables',
    label: 'Printables',
    mode: 'webview',
    badge: 'Free · STL/3MF',
    buildUrl: (q) => `https://www.printables.com/search/models?q=${encodeURIComponent(q)}&ordering=popular`,
  },
  {
    id: 'blendswap',
    label: 'Blend Swap',
    mode: 'webview',
    badge: 'CC · Free',
    buildUrl: (q) => `https://blendswap.com/search?keyword=${encodeURIComponent(q)}`,
  },
  {
    id: 'cgtrader',
    label: 'CGTrader',
    mode: 'webview',
    badge: 'Free Filter',
    buildUrl: (q) => `https://www.cgtrader.com/free-3d-models?keywords=${encodeURIComponent(q)}`,
  },
  {
    id: 'turbosquid',
    label: 'TurboSquid',
    mode: 'webview',
    badge: 'Free Filter',
    buildUrl: (q) => `https://www.turbosquid.com/Search/3D-Models/free/${encodeURIComponent(q.trim() || 'car')}`,
  },
  {
    id: 'free3d',
    label: 'Free3D',
    mode: 'webview',
    badge: 'Free Models',
    buildUrl: (q) => `https://free3d.com/3d-models/${encodeURIComponent(q.trim() || 'car')}`,
  },
  {
    id: 'fab',
    label: 'Fab',
    mode: 'webview',
    badge: 'Free Filter',
    buildUrl: (q) => `https://www.fab.com/search?q=${encodeURIComponent(q)}&is_free=1`,
  },
  {
    id: 'myminifactory',
    label: 'MyMiniFactory',
    mode: 'webview',
    badge: 'Free Filter',
    buildUrl: (q) => `https://www.myminifactory.com/search/?query=${encodeURIComponent(q)}&price=free`,
  },
];

interface UnifiedSearchCard {
  repo: SearchRepoId;
  id: string;
  name: string;
  author: string;
  username: string;
  license: string;
  faceCount: number;
  thumbnailUrl: string;
  viewerUrl: string;
  downloadUrl?: string | null;
}

const DEFAULT_CREATOR_URL = 'https://sketchfab.com/ddiaz-design/models';
const DEFAULT_CREATOR_USERNAME = 'ddiaz-design';

const BIKE_PATTERN =
  /\b(moto|motorcycle|motorbike|superbike|bike|ducati|yamaha\s*r\d|yzf|mt-?\d|kawasaki|ninja|h2r?|suzuki\s*gsx|hayabusa|panigale|harley|davidson|ktm\s*duke|bmw\s*s1000|aprilia|triumph|vespa|scooter|chopper|cruiser|bobber|cafe\s*racer|dirtbike|motocross|enduro|cbr\d+|cb\d+|r1m?|s1000rr)\b/i;

const CAR_PATTERN =
  /\b(car|coupe|sedan|suv|truck|pickup|hypercar|supercar|formula|f1|gt3|gt4|gt-?r|rally|wagon|hatchback|roadster|cabriolet|convertible|porsche|ferrari|lamborghini|bugatti|mclaren|pagani|koenigsegg|aston|nissan|toyota|supra|mazda|rx-?7|honda|nsx|civic|subaru|mitsubishi|bmw|mercedes|amg|audi|volkswagen|ford|mustang|chevrolet|corvette|camaro|dodge|challenger|viper|jeep|land\s*rover|defender|tesla|rivian|lucid|rolls|bentley|maserati|alfa\s*romeo|lotus|jaguar|lexus|acura|volvo|polestar|hyundai|kia|mini|fiat|peugeot|renault|alpine|skoda|seat|mahindra|tata|911|m3|m4|m5|rs6|gtr|r34|r35|aventador|huracan|revuelto|chiron|veyron|jesko|f40|laferrari|sf90)\b/i;

function classifyCreatorCardKind(card: SketchfabModelCard): 'bike' | 'car' | 'other' {
  const hay = `${card.name} ${(card.tags || []).join(' ')}`;
  if (BIKE_PATTERN.test(hay)) return 'bike';
  if (CAR_PATTERN.test(hay)) return 'car';
  return 'other';
}

export const GlbAcquisitionModal: React.FC<GlbAcquisitionModalProps> = ({
  open,
  vehicle,
  catalog,
  aiConfig,
  initialQuery,
  textTo3DConfig,
  variants,
  activeVariantId,
  onClose,
  onGlbAttached,
  onCreatorVehicleImported,
  onSelectVariant,
  onRenameVariant,
  onDeleteVariant,
  onOpen3DSettings,
}) => {
  const [tab, setTab] = useState<ModalTab>('upload');

  // Tab 1: Multi-File Local Upload (TRELLIS.2 / Custom .glb Variants)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [customLabel, setCustomLabel] = useState('');
  const [uploadSummary, setUploadSummary] = useState<string | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [editingVariantId, setEditingVariantId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  // Tab 2: Creator Studio Importer (accepts any Sketchfab profile URL or username + full-library cursor pagination)
  const [creatorInput, setCreatorInput] = useState(DEFAULT_CREATOR_URL);
  const [resolvedCreatorUser, setResolvedCreatorUser] = useState(DEFAULT_CREATOR_USERNAME);
  const [creatorCards, setCreatorCards] = useState<SketchfabModelCard[]>([]);
  const [creatorLoading, setCreatorLoading] = useState(false);
  const [creatorLoadStatus, setCreatorLoadStatus] = useState<{ page: number; count: number } | null>(null);
  const [creatorError, setCreatorError] = useState<string | null>(null);
  const [creatorSearch, setCreatorSearch] = useState('');
  const [creatorFilter, setCreatorFilter] = useState<CreatorCategoryFilter>('all');
  const [selectedUids, setSelectedUids] = useState<Set<string>>(() => new Set());
  const [creatorImportingUid, setCreatorImportingUid] = useState<string | null>(null);
  const [creatorImportedUids, setCreatorImportedUids] = useState<Record<string, string>>({});
  const [creatorSkippedUids, setCreatorSkippedUids] = useState<Record<string, string>>({});
  const [creatorBatchBusy, setCreatorBatchBusy] = useState(false);
  const [creatorBatchProgress, setCreatorBatchProgress] = useState<{
    done: number;
    total: number;
    succeeded: number;
    skipped: number;
    failed: number;
    currentTitle: string;
  } | null>(null);
  const creatorCancelRef = useRef(false);
  const creatorAbortRef = useRef<AbortController | null>(null);
  const creatorFetchedOnceRef = useRef(false);

  // Tab 3: Unified Search Hub (11 Repositories)
  const [activeRepo, setActiveRepo] = useState<SearchRepoId>('sketchfab');
  const [sfQuery, setSfQuery] = useState(vehicle.name);
  const [sfToken, setSfToken] = useState(() => loadSketchfabToken());
  const [sfLoading, setSfLoading] = useState(false);
  const [sfDownloadingUid, setSfDownloadingUid] = useState<string | null>(null);
  const [sfResults, setSfResults] = useState<UnifiedSearchCard[]>([]);
  const [selectedSearchIds, setSelectedSearchIds] = useState<Set<string>>(new Set());
  const [batchDownloadBusy, setBatchDownloadBusy] = useState(false);
  const [batchDownloadProgress, setBatchDownloadProgress] = useState<{
    done: number;
    total: number;
    currentTitle: string;
  } | null>(null);
  const [sfError, setSfError] = useState<string | null>(null);
  const [browserUrl, setBrowserUrl] = useState('');
  const [browserCanGoBack, setBrowserCanGoBack] = useState(false);
  const [browserCanGoForward, setBrowserCanGoForward] = useState(false);
  const [browserStatus, setBrowserStatus] = useState<{
    state: 'idle' | 'downloading' | 'converting' | 'captured' | 'error';
    fileName?: string;
    error?: string;
  } | null>(null);
  const browserContainerRef = useRef<HTMLDivElement | null>(null);
  const activeRepoConfig = useMemo(
    () => SEARCH_REPOS.find((r) => r.id === activeRepo) || SEARCH_REPOS[0],
    [activeRepo]
  );

  // Tab 4: Text-to-3D API (Tripo3D / Meshy)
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
      setCreatorError(null);
      setUploadSummary(null);
      setCustomLabel('');
      setEditingVariantId(null);
      setSelectedSearchIds(new Set());
      setBatchDownloadProgress(null);
      setBrowserStatus(null);
      if (activeRepoConfig.mode === 'api') {
        void runUnifiedSearch(q, activeRepo);
      }
    } else {
      creatorCancelRef.current = true;
      creatorAbortRef.current?.abort();
      if (isDesktop) {
        void invoke('repoBrowser.hide').catch(() => undefined);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, vehicle.id, initialQuery]);

  // Listen for native batch download progress & embedded WebView2 Auto-Vault events
  useEffect(() => {
    if (!isDesktop) return;
    return onDesktopEvent((message) => {
      if (message.type === 'searchBatchProgress') {
        const done = Number(message.done ?? 0);
        const total = Number(message.total ?? 0);
        const currentTitle = String(message.currentTitle ?? '');
        setBatchDownloadProgress({ done, total, currentTitle });
      } else if (message.type === 'repoBrowserEvent') {
        const eventName = String(message.eventName ?? '');
        const payload = (message.payload || {}) as Record<string, unknown>;
        if (eventName === 'navigated') {
          if (typeof payload.url === 'string') setBrowserUrl(payload.url);
          setBrowserCanGoBack(Boolean(payload.canGoBack));
          setBrowserCanGoForward(Boolean(payload.canGoForward));
        } else if (eventName === 'navigating') {
          if (typeof payload.url === 'string') setBrowserUrl(payload.url);
        } else if (eventName === 'downloadStatus') {
          const state = String(payload.state ?? 'idle') as
            | 'idle'
            | 'downloading'
            | 'converting'
            | 'captured'
            | 'error';
          setBrowserStatus({
            state,
            fileName: typeof payload.fileName === 'string' ? payload.fileName : undefined,
            error: typeof payload.error === 'string' ? payload.error : undefined,
          });
        }
      }
    });
  }, []);

  // Sync embedded WebView2 pane bounds when a browser-based repository is active
  useEffect(() => {
    if (!isDesktop) return;
    const shouldShow = open && tab === 'sketchfab' && activeRepoConfig.mode === 'webview';
    if (!shouldShow) {
      void invoke('repoBrowser.hide').catch(() => undefined);
      return;
    }

    const el = browserContainerRef.current;
    if (!el) return;

    const targetUrl = activeRepoConfig.buildUrl(sfQuery);
    setBrowserUrl(targetUrl);

    const syncBounds = (navigate: boolean) => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) return;
      const method = navigate ? 'repoBrowser.show' : 'repoBrowser.setBounds';
      void invoke(method, {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        url: targetUrl,
        repoId: activeRepo,
        vehicleId: vehicle.id,
        kind: isGunSpec(vehicle) ? 'gun' : 'vehicle',
      }).catch(() => undefined);
    };

    const raf = window.requestAnimationFrame(() => syncBounds(true));
    const ro = new ResizeObserver(() => syncBounds(false));
    ro.observe(el);
    const onResize = () => syncBounds(false);
    window.addEventListener('resize', onResize);

    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [open, tab, activeRepo, activeRepoConfig, vehicle, sfQuery]);

  // Auto-load full ddiaz-design downloadable library on first visit to Creator Studio tab
  useEffect(() => {
    if (open && tab === 'creator' && !creatorFetchedOnceRef.current && !creatorLoading) {
      creatorFetchedOnceRef.current = true;
      void handleLoadCreatorLibrary(creatorInput);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab]);

  const parsedInputPreview = useMemo(
    () => parseSketchfabCreatorInput(creatorInput),
    [creatorInput]
  );

  const filteredCreatorCards = useMemo(() => {
    const q = creatorSearch.trim().toLowerCase();
    return creatorCards.filter((card) => {
      if (creatorFilter !== 'all') {
        const kind = classifyCreatorCardKind(card);
        if (creatorFilter === 'bikes' && kind !== 'bike') return false;
        if (creatorFilter === 'cars' && kind === 'bike') return false;
      }
      if (!q) return true;
      const hay = `${card.name} ${card.license} ${(card.tags || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [creatorCards, creatorSearch, creatorFilter]);

  const selectedVisibleCount = useMemo(
    () => filteredCreatorCards.filter((c) => selectedUids.has(c.uid)).length,
    [filteredCreatorCards, selectedUids]
  );

  if (!open) return null;

  const runUnifiedSearch = async (qStr: string, repoId: SearchRepoId = activeRepo) => {
    const repo = SEARCH_REPOS.find((r) => r.id === repoId) || SEARCH_REPOS[0];
    const q = qStr.trim();
    setSfError(null);

    if (repo.mode === 'webview') {
      const targetUrl = repo.buildUrl(q || vehicle.name);
      setBrowserUrl(targetUrl);
      if (isDesktop && browserContainerRef.current) {
        const rect = browserContainerRef.current.getBoundingClientRect();
        void invoke('repoBrowser.show', {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          url: targetUrl,
          repoId: repo.id,
          vehicleId: vehicle.id,
          kind: isGunSpec(vehicle) ? 'gun' : 'vehicle',
        }).catch(() => undefined);
      }
      return;
    }

    if (!q && repo.id === 'sketchfab') return;
    setSfLoading(true);
    setSelectedSearchIds(new Set());
    try {
      if (isDesktop) {
        const cards = await invoke<UnifiedSearchCard[]>('search.query', {
          repo: repo.id,
          query: q,
          token: sfToken.trim(),
        });
        setSfResults(cards || []);
        if (!cards || cards.length === 0) {
          setSfError(`No downloadable models matched "${q}" on ${repo.label}.`);
        }
      } else if (repo.id === 'sketchfab') {
        const cards = await searchSketchfabModels(q);
        setSfResults(
          cards.map((c) => ({
            repo: 'sketchfab',
            id: c.uid,
            name: c.name,
            author: c.author,
            username: c.username,
            license: c.license,
            faceCount: c.faceCount,
            thumbnailUrl: c.thumbnailUrl,
            viewerUrl: c.viewerUrl,
            downloadUrl: null,
          }))
        );
        if (cards.length === 0) {
          setSfError('No downloadable models matched that query. Try a shorter model name or upload .glb files.');
        }
      } else {
        setSfResults([]);
        setSfError(`${repo.label} native HttpClient search runs in the WinUI 3 Desktop app.`);
      }
    } catch (err) {
      setSfError(err instanceof Error ? err.message : `${repo.label} search failed.`);
    } finally {
      setSfLoading(false);
    }
  };

  const handleSelectRepo = (repoId: SearchRepoId) => {
    setActiveRepo(repoId);
    setSfError(null);
    setSelectedSearchIds(new Set());
    setBatchDownloadProgress(null);
    const repo = SEARCH_REPOS.find((r) => r.id === repoId);
    if (repo?.mode === 'api') {
      setSfResults([]);
      void runUnifiedSearch(sfQuery, repoId);
    }
  };

  const toggleSearchSelect = (cardKey: string) => {
    setSelectedSearchIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardKey)) next.delete(cardKey);
      else next.add(cardKey);
      return next;
    });
  };

  const handleLoadCreatorLibrary = async (rawInput: string) => {
    const parsedUser = parseSketchfabCreatorInput(rawInput);
    if (!parsedUser) {
      setCreatorError('Paste a Sketchfab profile URL (e.g. https://sketchfab.com/ddiaz-design/models) or username.');
      return;
    }

    creatorAbortRef.current?.abort();
    const controller = new AbortController();
    creatorAbortRef.current = controller;

    setResolvedCreatorUser(parsedUser);
    setCreatorLoading(true);
    setCreatorError(null);
    setCreatorCards([]);
    setSelectedUids(new Set());
    setCreatorBatchProgress(null);
    setCreatorLoadStatus({ page: 1, count: 0 });

    try {
      const { username, cards } = await fetchCreatorFullLibrary(rawInput, {
        sketchfabToken: sfToken,
        corsProxyUrl: textTo3DConfig.corsProxyUrl,
        signal: controller.signal,
        onProgress: ({ page, totalLoaded, cards: soFar }) => {
          setCreatorLoadStatus({ page, count: totalLoaded });
          setCreatorCards(soFar);
        },
      });
      setResolvedCreatorUser(username);
      setCreatorCards(cards);
      if (cards.length === 0 && !controller.signal.aborted) {
        setCreatorError(`No downloadable models found for "@${username}" on Sketchfab.`);
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setCreatorError(err instanceof Error ? err.message : 'Failed to load Sketchfab creator library.');
      }
    } finally {
      if (creatorAbortRef.current === controller) {
        setCreatorLoading(false);
        setCreatorLoadStatus(null);
      }
    }
  };

  const toggleSelectUid = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const importSingleCreatorCard = async (
    card: SketchfabModelCard,
    currentCatalog: VehicleSpec[],
    shouldSelect: boolean
  ): Promise<{ targetVehicle: VehicleSpec; isNewVehicle: boolean; variantId: string }> => {
    const token = sfToken.trim();
    if (!token) {
      throw new Error(
        'Enter your free Sketchfab Personal API Token above (or in Settings) to download creator .glb models.'
      );
    }
    saveSketchfabToken(token);

    const blob = await downloadSketchfabGlb(card.uid, token, textTo3DConfig.corsProxyUrl);
    if (!(await isValidGltfBlob(blob))) {
      throw new Error(`NO_GLB_FORMAT: "${card.name}" did not return a valid .glb binary.`);
    }

    const creatorSlug = card.username || resolvedCreatorUser || DEFAULT_CREATOR_USERNAME;
    const credit: CreatorCredit = {
      author: card.author,
      username: creatorSlug,
      license: card.license,
      viewerUrl: card.viewerUrl,
    };

    const matched = matchCreatorTitleToVehicle(card.name, currentCatalog);
    let targetVehicle: VehicleSpec;
    let isNewVehicle = false;

    if (matched) {
      targetVehicle = matched;
    } else {
      const cleanTitle = cleanCreatorModelTitle(card.name);
      const generated = await generateVehicleSpec(cleanTitle, aiConfig);
      targetVehicle = {
        ...generated.vehicle,
        creatorCredit: credit,
      };
      isNewVehicle = true;
    }

    const safeLabel = `@${credit.username} · ${cleanCreatorModelTitle(card.name)}`.slice(0, 32);
    const createdVariant = await addGlbVariant(targetVehicle.id, blob, {
      fileName: `${targetVehicle.id}-${card.uid.slice(0, 6)}.glb`,
      label: safeLabel,
      sourceType: 'sketchfab',
      polyCount: card.faceCount || undefined,
      vehicle: targetVehicle,
      creatorCredit: credit,
    });

    const msg = isNewVehicle
      ? `Imported "${targetVehicle.name}" (3D Model by @${credit.username} via Sketchfab)`
      : `Attached @${credit.username} .glb to ${targetVehicle.name}`;

    await onCreatorVehicleImported(targetVehicle, isNewVehicle, createdVariant.id, msg, shouldSelect);
    setCreatorImportedUids((prev) => ({ ...prev, [card.uid]: targetVehicle.name }));
    return { targetVehicle, isNewVehicle, variantId: createdVariant.id };
  };

  const handleImportOneCreatorCard = async (card: SketchfabModelCard) => {
    setCreatorImportingUid(card.uid);
    setCreatorError(null);
    try {
      await importSingleCreatorCard(card, catalog, true);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Creator import failed.';
      if (msg.startsWith('NO_GLB_FORMAT:')) {
        setCreatorSkippedUids((prev) => ({ ...prev, [card.uid]: 'No .glb available' }));
      }
      setCreatorError(msg.replace(/^NO_GLB_FORMAT:\s*/, ''));
    } finally {
      setCreatorImportingUid(null);
    }
  };

  const runBatchCreatorImport = async (cardsToImport: SketchfabModelCard[]) => {
    const queue = cardsToImport.filter((c) => !creatorImportedUids[c.uid]);
    if (queue.length === 0) return;
    if (!sfToken.trim()) {
      setCreatorError(
        'Add your free Sketchfab Personal API Token above (from sketchfab.com/settings/password) to enable batch .glb downloads.'
      );
      return;
    }

    creatorCancelRef.current = false;
    setCreatorBatchBusy(true);
    setCreatorError(null);

    const total = queue.length;
    let workingCatalog = [...catalog];
    let succeeded = 0;
    let skipped = 0;
    let failed = 0;

    for (let i = 0; i < queue.length; i++) {
      if (creatorCancelRef.current) break;
      const card = queue[i];
      setCreatorBatchProgress({
        done: i,
        total,
        succeeded,
        skipped,
        failed,
        currentTitle: card.name,
      });

      try {
        const res = await importSingleCreatorCard(card, workingCatalog, succeeded === 0);
        if (res.isNewVehicle) {
          workingCatalog = [res.targetVehicle, ...workingCatalog];
        }
        succeeded++;
        onGlbAttached(
          res.targetVehicle.id,
          `Importing ${i + 1} of ${total}: ${card.name}`,
          res.variantId
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Import error';
        if (msg.startsWith('NO_GLB_FORMAT:')) {
          skipped++;
          setCreatorSkippedUids((prev) => ({ ...prev, [card.uid]: 'No .glb format' }));
        } else {
          failed++;
          if (msg.includes('HTTP 401') || msg.includes('HTTP 403')) {
            setCreatorError(`Batch paused: ${msg}`);
            break;
          }
        }
      }

      setCreatorBatchProgress({
        done: i + 1,
        total,
        succeeded,
        skipped,
        failed,
        currentTitle: card.name,
      });

      // 1,500ms rate-limit protection delay between Sketchfab download API requests
      if (i < queue.length - 1 && !creatorCancelRef.current) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
    }

    setCreatorBatchBusy(false);
  };

  const handleSingleSearchDownload = async (card: UnifiedSearchCard) => {
    if (sfToken.trim()) saveSketchfabToken(sfToken);
    const cardKey = `${card.repo}:${card.id}`;
    setSfDownloadingUid(cardKey);
    setSfError(null);
    try {
      if (isDesktop) {
        const res = await invoke<{
          succeeded: number;
          failed: number;
          models: Array<{ variantId: string; label: string }>;
          errors: string[];
        }>('search.downloadBatch', {
          vehicleId: vehicle.id,
          kind: isGunSpec(vehicle) ? 'gun' : 'vehicle',
          token: sfToken.trim(),
          items: [
            {
              repo: card.repo,
              id: card.id,
              name: card.name,
              downloadUrl: card.downloadUrl ?? null,
            },
          ],
        });
        if (!res || res.succeeded === 0 || !res.models?.length) {
          throw new Error(res?.errors?.[0] || 'Download failed.');
        }
        const added = res.models[0];
        onGlbAttached(vehicle.id, `Added ${card.repo} variant "${added.label}"`, added.variantId);
        onClose();
        return;
      }

      if (card.repo !== 'sketchfab') {
        throw new Error('Direct download requires the WinUI 3 Desktop app.');
      }
      const blob = await downloadSketchfabGlb(card.id, sfToken, textTo3DConfig.corsProxyUrl);
      if (!(await isValidGltfBlob(blob))) {
        throw new Error('Downloaded file was not a valid .glb binary.');
      }
      const credit: CreatorCredit = {
        author: card.author,
        username: card.username || card.author,
        license: card.license,
        viewerUrl: card.viewerUrl,
      };
      const created = await addGlbVariant(vehicle.id, blob, {
        fileName: `${vehicle.id}-${card.id.slice(0, 6)}.glb`,
        label: card.name.slice(0, 28),
        sourceType: 'sketchfab',
        polyCount: card.faceCount,
        vehicle,
        existingCount: variants.length,
        creatorCredit: credit,
      });
      onGlbAttached(vehicle.id, `Added Sketchfab variant "${created.label}"`, created.id);
      onClose();
    } catch (err) {
      setSfError(
        err instanceof Error ? err.message.replace(/^NO_GLB_FORMAT:\s*/, '') : 'Download failed.'
      );
    } finally {
      setSfDownloadingUid(null);
    }
  };

  const handleBatchSearchDownload = async () => {
    const selected = sfResults.filter((c) => selectedSearchIds.has(`${c.repo}:${c.id}`));
    if (selected.length === 0) return;
    if (sfToken.trim()) saveSketchfabToken(sfToken);

    setBatchDownloadBusy(true);
    setSfError(null);
    setBatchDownloadProgress({ done: 0, total: selected.length, currentTitle: selected[0].name });

    try {
      if (!isDesktop) {
        throw new Error('Batch C# HttpClient download requires the WinUI 3 Desktop app.');
      }

      const res = await invoke<{
        succeeded: number;
        failed: number;
        models: Array<{ variantId: string; label: string }>;
        errors: string[];
      }>('search.downloadBatch', {
        vehicleId: vehicle.id,
        kind: isGunSpec(vehicle) ? 'gun' : 'vehicle',
        token: sfToken.trim(),
        items: selected.map((c) => ({
          repo: c.repo,
          id: c.id,
          name: c.name,
          downloadUrl: c.downloadUrl ?? null,
        })),
      });

      if (res.models?.length) {
        const latest = res.models[res.models.length - 1];
        onGlbAttached(
          vehicle.id,
          `Downloaded ${res.succeeded}/${selected.length} .glb variants into Vault`,
          latest.variantId
        );
      }
      if (res.failed > 0 && res.errors?.length) {
        setSfError(`${res.failed} failed: ${res.errors[0]}`);
      } else {
        setSelectedSearchIds(new Set());
      }
    } catch (err) {
      setSfError(err instanceof Error ? err.message : 'Batch download failed.');
    } finally {
      setBatchDownloadBusy(false);
    }
  };

  const handleFilesPicked = async (files: File[]) => {
    if (!files.length) return;
    setUploadBusy(true);
    setUploadError(null);
    setUploadSummary(null);

    try {
      let addedCount = 0;
      let skippedCount = 0;
      let latestVariant: GlbVariant | null = null;
      const baseCount = variants.length;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!/\.(glb|gltf)$/i.test(file.name) || !(await isValidGltfBlob(file))) {
          skippedCount++;
          continue;
        }

        let polyCount: number | undefined;
        if (file.size <= 8 * 1024 * 1024) {
          try {
            const stats = await inspectGlbStats(file);
            polyCount = stats.triangles;
          } catch {
            // Skip stats inspection errors; ShowroomScene still loads directly
          }
        }

        const labelOverride =
          files.length === 1 && customLabel.trim()
            ? customLabel.trim()
            : files.length > 1 && customLabel.trim()
              ? `${customLabel.trim()} ${i + 1}`
              : undefined;

        latestVariant = await addGlbVariant(vehicle.id, file, {
          fileName: file.name,
          label: labelOverride,
          sourceType: 'upload',
          polyCount,
          vehicle,
          existingCount: baseCount + addedCount,
        });
        addedCount++;
      }

      if (addedCount === 0) {
        throw new Error('None of the selected files were valid binary .glb or .gltf models.');
      }

      const msg =
        addedCount === 1 && latestVariant
          ? `Added variant "${latestVariant.label}" (${latestVariant.fileSizeMb ?? 0} MB)`
          : `Added ${addedCount} .glb variants for ${vehicle.name}${skippedCount ? ` (${skippedCount} skipped)` : ''}`;

      setUploadSummary(msg);
      setCustomLabel('');
      onGlbAttached(vehicle.id, msg, latestVariant?.id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to parse .glb files.');
    } finally {
      setUploadBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadVariant = async (variant: GlbVariant) => {
    if (!variant.blobKey) return;
    const rec = await getGlbRecord(variant.blobKey);
    if (rec?.blob) {
      const safeLabel = variant.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      triggerBlobDownload(rec.blob, `${vehicle.id}${safeLabel ? `-${safeLabel}` : ''}.glb`);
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
      const providerLabel = textTo3DConfig.provider === 'tripo3d' ? 'Tripo3D v3.1' : 'Meshy AI';
      const created = await addGlbVariant(vehicle.id, blob, {
        fileName: `${vehicle.id}-${textTo3DConfig.provider}.glb`,
        label: providerLabel,
        sourceType: 'ai',
        vehicle,
        existingCount: variants.length,
      });
      onGlbAttached(vehicle.id, `Generated & attached ${providerLabel} .glb variant`, created.id);
      onClose();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : '3D mesh generation failed.');
    } finally {
      setApiBusy(false);
    }
  };

  const selectedCardsList = creatorCards.filter((c) => selectedUids.has(c.uid));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/78 flex items-center justify-center p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${
          tab === 'creator' ? 'max-w-4xl' : 'max-w-2xl'
        } max-h-[90vh] flex flex-col rounded-2xl bg-[#0f1420] border border-white/14 shadow-2xl overflow-hidden transition-[max-width] duration-200`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded bg-orange-500/20 border border-orange-400/40 font-mono-num text-[10px] font-bold text-orange-300">
                @glb
              </span>
              <h2 className="font-display font-semibold text-sm sm:text-base text-white truncate">
                Multi-GLB Variant Manager — {vehicle.name}
              </h2>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              Slot: <span className="font-mono-num text-slate-300">/models/{vehicle.id}.glb</span>
              {variants.length > 0 && (
                <span className="ml-2 text-emerald-400 font-semibold">
                  · {variants.length} {variants.length === 1 ? 'Variant' : 'Variants'} Cached in IndexedDB
                </span>
              )}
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

        {/* 4-Source Tabs */}
        <div className="flex items-center gap-1 px-4 pt-3 pb-2 border-b border-white/10 overflow-x-auto no-scrollbar shrink-0">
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
            <span>Upload .glb</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('creator')}
            className={`px-3 h-8 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'creator'
                ? 'bg-sky-500 text-slate-950'
                : 'bg-sky-500/12 border border-sky-400/30 text-sky-200 hover:text-white'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Creator Studio Importer</span>
          </button>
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
            <span>Search</span>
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
            <span>Tripo3D / Meshy</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {tab === 'upload' && (
            <div className="space-y-4">
              {/* Optional Custom Variant Label Input */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label
                  htmlFor="glb-variant-label"
                  className="text-xs font-medium text-slate-300 shrink-0"
                >
                  Variant Label (Optional):
                </label>
                <input
                  id="glb-variant-label"
                  type="text"
                  maxLength={32}
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder="e.g. Stock Factory, NISMO Aero Kit, TRELLIS.2 v1 (auto-labeled if blank)"
                  className="flex-1 h-8 px-3 rounded-lg bg-[#090c14] border border-white/14 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                />
              </div>

              {/* Multi-File Dropzone */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const files = Array.from(e.dataTransfer.files).filter((x) =>
                    /\.(glb|gltf)$/i.test(x.name)
                  );
                  if (files.length) void handleFilesPicked(files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-2xl border-2 border-dashed border-white/20 hover:border-orange-500/70 bg-[#090c14] p-6 text-center cursor-pointer transition-colors"
              >
                <Upload className="w-8 h-8 text-orange-400 mx-auto mb-2" />
                <div className="text-sm font-semibold text-white">
                  {uploadBusy
                    ? 'Validating & Storing .glb Variants...'
                    : 'Click or Drop 1 or Multiple .glb / .gltf Files Here'}
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Select multiple `.glb` files at once (e.g. Stock, Widebody, TRELLIS.2 v1). Auto-normalizes to {vehicle.dims.length.toFixed(2)}m, grounds wheels at y = 0, and saves all variants persistently in IndexedDB.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const list = e.target.files ? Array.from(e.target.files) : [];
                    if (list.length) void handleFilesPicked(list);
                  }}
                />
              </div>

              {uploadError && (
                <div className="p-3 rounded-xl bg-red-500/12 border border-red-400/35 text-xs text-red-200">
                  {uploadError}
                </div>
              )}

              {uploadSummary && (
                <div className="p-3 rounded-xl bg-emerald-500/12 border border-emerald-500/35 flex items-center gap-2 text-xs text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{uploadSummary}</span>
                </div>
              )}

              {/* Attached Variants List for Active Vehicle */}
              {variants.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Attached .glb Variants for {vehicle.name} ({variants.length})
                  </div>
                  <div className="divide-y divide-white/8 rounded-xl border border-white/10 bg-[#090c14] overflow-hidden">
                    {variants.map((variant, idx) => {
                      const isActive = activeVariantId ? variant.id === activeVariantId : idx === 0;
                      const isEditing = editingVariantId === variant.id;
                      return (
                        <div
                          key={variant.id}
                          className="px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.03]"
                        >
                          <div className="min-w-0 flex-1">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={editDraft}
                                  autoFocus
                                  maxLength={32}
                                  onChange={(e) => setEditDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      if (editDraft.trim()) onRenameVariant(variant, editDraft.trim());
                                      setEditingVariantId(null);
                                    }
                                    if (e.key === 'Escape') setEditingVariantId(null);
                                  }}
                                  className="h-7 px-2 rounded bg-white/10 border border-sky-400/60 text-xs text-white focus:outline-none w-48"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editDraft.trim()) onRenameVariant(variant, editDraft.trim());
                                    setEditingVariantId(null);
                                  }}
                                  className="text-emerald-300 hover:text-emerald-200 cursor-pointer"
                                >
                                  <Check className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingVariantId(null)}
                                  className="text-slate-400 hover:text-white cursor-pointer"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono-num text-[10px] text-orange-300 shrink-0">
                                    #{idx + 1}
                                  </span>
                                  <span className="text-xs font-semibold text-white truncate">
                                    {variant.label}
                                  </span>
                                  {isActive && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/18 border border-emerald-500/40 text-[9px] font-bold text-emerald-300 shrink-0">
                                      ACTIVE
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono-num text-[10px] text-slate-400 truncate mt-0.5">
                                  {variant.fileName || `${vehicle.id}.glb`}
                                  {variant.fileSizeMb ? ` · ${variant.fileSizeMb} MB` : ''}
                                  {variant.polyCount ? ` · ${variant.polyCount.toLocaleString()} tris` : ''}
                                  {variant.creatorCredit
                                    ? ` · by @${variant.creatorCredit.username}`
                                    : ` · ${variant.sourceType}`}
                                </div>
                              </>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {!isActive && (
                              <button
                                type="button"
                                onClick={() => onSelectVariant(variant.id)}
                                className="px-2 h-7 rounded-lg bg-orange-500/20 hover:bg-orange-500/35 border border-orange-400/40 text-[11px] font-semibold text-orange-200 cursor-pointer"
                              >
                                Load
                              </button>
                            )}
                            <button
                              type="button"
                              title="Rename variant"
                              onClick={() => {
                                setEditingVariantId(variant.id);
                                setEditDraft(variant.label);
                              }}
                              className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/12 flex items-center justify-center text-slate-300 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Download .glb"
                              onClick={() => void handleDownloadVariant(variant)}
                              className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/12 flex items-center justify-center text-slate-300 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete variant"
                              onClick={() => onDeleteVariant(variant)}
                              className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-red-500/20 flex items-center justify-center text-slate-400 hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'creator' && (
            <div className="space-y-3.5">
              {/* Creator Profile URL / Username Input + Full-Library Loader */}
              <div className="p-3 rounded-xl bg-[#090c14] border border-sky-400/25 space-y-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleLoadCreatorLibrary(creatorInput);
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <div className="flex-1 flex items-center gap-2 h-9 px-3 rounded-xl bg-white/[0.04] border border-white/14 focus-within:border-sky-400 min-w-0">
                    <Link2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <input
                      type="text"
                      value={creatorInput}
                      onChange={(e) => setCreatorInput(e.target.value)}
                      onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text');
                        const parsed = parseSketchfabCreatorInput(pasted);
                        if (parsed && /sketchfab\.com\//i.test(pasted)) {
                          window.setTimeout(() => {
                            void handleLoadCreatorLibrary(pasted);
                          }, 20);
                        }
                      }}
                      placeholder="Paste Sketchfab URL (https://sketchfab.com/ddiaz-design/models) or username..."
                      className="flex-1 bg-transparent text-xs sm:text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none min-w-0"
                    />
                    {parsedInputPreview && (
                      <span className="hidden md:inline-block px-1.5 py-0.5 rounded bg-sky-500/18 border border-sky-400/35 font-mono-num text-[10px] text-sky-200 shrink-0">
                        @{parsedInputPreview}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {creatorLoading ? (
                      <button
                        type="button"
                        onClick={() => creatorAbortRef.current?.abort()}
                        className="px-3.5 h-9 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-xs font-bold text-amber-200 cursor-pointer flex items-center gap-1.5"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>Stop Scan</span>
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={creatorBatchBusy || !parsedInputPreview}
                        className="px-3.5 h-9 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-xs font-bold text-slate-950 cursor-pointer"
                      >
                        Load Full Library
                      </button>
                    )}
                    <a
                      href={`https://sketchfab.com/${encodeURIComponent(resolvedCreatorUser || DEFAULT_CREATOR_USERNAME)}/models`}
                      target="_blank"
                      rel="noreferrer"
                      title={`Open https://sketchfab.com/${resolvedCreatorUser}/models`}
                      className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/12 flex items-center justify-center text-sky-300"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </form>

                {/* Creator Profile Header + Live Pagination Status */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono-num font-bold text-sky-300">
                      @{resolvedCreatorUser || DEFAULT_CREATOR_USERNAME}
                    </span>
                    <span className="text-slate-500">•</span>
                    <span className="text-slate-300">
                      Total Downloadable Models:{' '}
                      <strong className="font-mono-num text-white">{creatorCards.length}</strong>
                    </span>
                    {creatorLoadStatus && (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/35 text-sky-200 font-mono-num">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Loading page {creatorLoadStatus.page}... ({creatorLoadStatus.count} models found)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-slate-400">
                    <span>Attribution: 3D Model by @{resolvedCreatorUser} via Sketchfab</span>
                  </div>
                </div>

                {/* Sketchfab Token + Batch Import Actions */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-white/8">
                  <span className="text-[11px] text-slate-400 shrink-0">
                    Sketchfab Token:
                  </span>
                  <input
                    type="password"
                    value={sfToken}
                    onChange={(e) => {
                      setSfToken(e.target.value);
                      saveSketchfabToken(e.target.value);
                    }}
                    placeholder="Personal API token from sketchfab.com/settings/password"
                    className="flex-1 h-8 px-2.5 rounded-lg bg-white/[0.04] border border-white/10 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                  />
                  {creatorCards.length > 0 && (
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      {creatorBatchBusy ? (
                        <button
                          type="button"
                          onClick={() => {
                            creatorCancelRef.current = true;
                          }}
                          className="px-3 h-8 rounded-lg bg-red-500/20 hover:bg-red-500/35 border border-red-400/50 text-xs font-semibold text-red-200 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Square className="w-3 h-3 fill-current" />
                          <span>Stop Queue</span>
                        </button>
                      ) : (
                        <>
                          {selectedCardsList.length > 0 && (
                            <button
                              type="button"
                              disabled={creatorImportingUid !== null}
                              onClick={() => void runBatchCreatorImport(selectedCardsList)}
                              className="px-3 h-8 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-xs font-bold text-slate-950 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <CheckSquare className="w-3.5 h-3.5" />
                              <span>Import Selected ({selectedCardsList.length})</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={creatorImportingUid !== null}
                            onClick={() => void runBatchCreatorImport(creatorCards)}
                            className="px-3 h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-xs font-bold text-slate-950 flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <FolderDown className="w-3.5 h-3.5" />
                            <span>Import Entire Library ({creatorCards.length} models)</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Live Batch Import Progress Bar */}
                {creatorBatchProgress && (
                  <div className="pt-1.5 space-y-1">
                    <div className="flex items-center justify-between text-[11px] gap-2">
                      <span className="text-sky-200 truncate">
                        {creatorBatchBusy
                          ? `Imported ${creatorBatchProgress.done} / ${creatorBatchProgress.total}: ${creatorBatchProgress.currentTitle}...`
                          : `Batch finished: ${creatorBatchProgress.succeeded} imported${
                              creatorBatchProgress.skipped
                                ? `, ${creatorBatchProgress.skipped} skipped (no .glb)`
                                : ''
                            }${
                              creatorBatchProgress.failed
                                ? `, ${creatorBatchProgress.failed} failed`
                                : ''
                            }`}
                      </span>
                      <span className="font-mono-num text-emerald-300 shrink-0">
                        {Math.round(
                          (creatorBatchProgress.done / Math.max(1, creatorBatchProgress.total)) * 100
                        )}
                        %
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 transition-[width] duration-300"
                        style={{
                          width: `${Math.round(
                            (creatorBatchProgress.done / Math.max(1, creatorBatchProgress.total)) * 100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Creator Grid Search & Vehicle Category Filter Bar */}
              {creatorCards.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-1 h-8 px-2.5 rounded-lg bg-[#090c14] border border-white/12 focus-within:border-sky-400">
                      <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        value={creatorSearch}
                        onChange={(e) => setCreatorSearch(e.target.value)}
                        placeholder={`Search within @${resolvedCreatorUser}'s models...`}
                        className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none min-w-0"
                      />
                      {creatorSearch && (
                        <button
                          type="button"
                          onClick={() => setCreatorSearch('')}
                          className="text-slate-400 hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center p-0.5 rounded-lg bg-[#090c14] border border-white/12 shrink-0">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'cars', label: 'Cars Only' },
                          { id: 'bikes', label: 'Bikes Only' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCreatorFilter(opt.id)}
                          className={`px-2.5 h-7 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                            creatorFilter === opt.id
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-slate-400 shrink-0">
                    <span>
                      Showing <strong className="text-white">{filteredCreatorCards.length}</strong> /{' '}
                      {creatorCards.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedVisibleCount === filteredCreatorCards.length && filteredCreatorCards.length > 0) {
                          setSelectedUids((prev) => {
                            const next = new Set(prev);
                            filteredCreatorCards.forEach((c) => next.delete(c.uid));
                            return next;
                          });
                        } else {
                          setSelectedUids((prev) => {
                            const next = new Set(prev);
                            filteredCreatorCards.forEach((c) => next.add(c.uid));
                            return next;
                          });
                        }
                      }}
                      className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                    >
                      {selectedVisibleCount === filteredCreatorCards.length && filteredCreatorCards.length > 0
                        ? 'Clear Selection'
                        : 'Select All'}
                    </button>
                  </div>
                </div>
              )}

              {creatorError && (
                <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-400/35 text-xs text-amber-200">
                  {creatorError}
                </div>
              )}

              {/* Responsive Visual Grid */}
              {creatorLoading && creatorCards.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-300">
                  <Loader2 className="w-6 h-6 text-sky-400 animate-spin" />
                  <span className="text-xs font-mono-num">
                    Loading page {creatorLoadStatus?.page ?? 1}... ({creatorLoadStatus?.count ?? 0} models found)
                  </span>
                </div>
              ) : filteredCreatorCards.length === 0 && creatorCards.length > 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 rounded-xl border border-white/10 bg-[#090c14]">
                  No models match &ldquo;{creatorSearch}&rdquo; in the current filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredCreatorCards.map((card) => {
                    const matchedVehicle = matchCreatorTitleToVehicle(card.name, catalog);
                    const importedName = creatorImportedUids[card.uid];
                    const skippedReason = creatorSkippedUids[card.uid];
                    const isBusy = creatorImportingUid === card.uid;
                    const isSelected = selectedUids.has(card.uid);

                    return (
                      <div
                        key={card.uid}
                        className={`rounded-xl bg-[#090c14] border overflow-hidden flex flex-col transition-colors ${
                          isSelected
                            ? 'border-sky-400/75 ring-1 ring-sky-400/35'
                            : 'border-white/10 hover:border-sky-400/35'
                        }`}
                      >
                        <div className="h-32 bg-slate-900 relative overflow-hidden">
                          {card.thumbnailUrl ? (
                            <img
                              src={card.thumbnailUrl}
                              alt={card.name}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                              3D Preview
                            </div>
                          )}
                          {/* Multi-Select Checkbox */}
                          <button
                            type="button"
                            onClick={() => toggleSelectUid(card.uid)}
                            aria-label={`Select ${card.name}`}
                            className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-sky-500 border-sky-300 text-slate-950'
                                : 'bg-black/70 border-white/25 text-slate-200 hover:border-sky-400'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </button>
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 border border-white/10 text-[9px] font-medium text-sky-200 max-w-[68%] truncate">
                            {card.license}
                          </span>
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 font-mono-num text-[10px] text-slate-200">
                            {(card.faceCount / 1000).toFixed(1)}k tris
                          </span>
                        </div>
                        <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            <div
                              className="text-xs font-semibold text-white line-clamp-2 leading-snug"
                              title={card.name}
                            >
                              {card.name}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-1 truncate">
                              {skippedReason ? (
                                <span className="text-amber-300">{skippedReason}</span>
                              ) : matchedVehicle ? (
                                <span className="text-emerald-300">
                                  Matches: {matchedVehicle.name}
                                </span>
                              ) : (
                                <span className="text-sky-300">New AI-Spec Garage Vehicle</span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy || creatorBatchBusy}
                              onClick={() => void handleImportOneCreatorCard(card)}
                              className={`flex-1 h-7.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 ${
                                importedName
                                  ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                                  : 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                              }`}
                            >
                              {isBusy ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>Importing...</span>
                                </>
                              ) : importedName ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Imported</span>
                                </>
                              ) : (
                                <>
                                  <Download className="w-3 h-3" />
                                  <span>Import .glb</span>
                                </>
                              )}
                            </button>
                            <a
                              href={card.viewerUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="View on Sketchfab"
                              className="w-7.5 h-7.5 rounded-lg bg-white/[0.06] hover:bg-white/12 flex items-center justify-center text-slate-300"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'sketchfab' && (
            <div className="flex flex-col gap-3 h-full">
              {/* Unified Search Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runUnifiedSearch(sfQuery, activeRepo);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={sfQuery}
                  onChange={(e) => setSfQuery(e.target.value)}
                  placeholder={`Search ${activeRepoConfig.label} free 3D models (${isGunSpec(vehicle) ? 'weapons' : 'vehicles'})...`}
                  className="flex-1 h-9 px-3 rounded-xl bg-[#090c14] border border-white/14 text-xs sm:text-sm text-white focus:outline-none focus:border-orange-500"
                />
                <button
                  type="submit"
                  disabled={sfLoading}
                  className="px-4 h-9 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-xs font-bold text-slate-950 cursor-pointer shrink-0 flex items-center gap-1.5"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{sfLoading ? 'Searching...' : 'Search'}</span>
                </button>
              </form>

              {/* Selectable 11-Platform Repository Strip directly under Search input */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {SEARCH_REPOS.map((repo) => {
                  const selected = repo.id === activeRepo;
                  return (
                    <button
                      key={repo.id}
                      type="button"
                      onClick={() => handleSelectRepo(repo.id)}
                      title={`${repo.label} (${repo.badge})`}
                      className={`px-2.5 h-7 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer flex items-center gap-1.5 ${
                        selected
                          ? 'bg-orange-500 text-slate-950 border-orange-400'
                          : 'bg-[#090c14] text-slate-300 border-white/10 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <span>{repo.label}</span>
                      <span
                        className={`text-[9px] px-1 py-0.2 rounded ${
                          selected
                            ? 'bg-black/20 text-slate-950'
                            : repo.mode === 'api'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {repo.mode === 'api' ? 'API' : 'WEB'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeRepoConfig.mode === 'api' ? (
                <>
                  {/* Provider Info / Sketchfab Token + Multi-Select Batch Toolbar */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-xl bg-[#090c14] border border-white/10">
                    {activeRepo === 'sketchfab' ? (
                      <>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          Sketchfab Token:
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
                      </>
                    ) : (
                      <div className="flex-1 flex items-center gap-2 text-[11px] text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {activeRepoConfig.label} ({activeRepoConfig.badge}) — Direct C# HttpClient .glb download into Vault
                        </span>
                      </div>
                    )}
                    <a
                      href={activeRepoConfig.buildUrl(sfQuery)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-sky-400 hover:text-sky-300 flex items-center gap-1 shrink-0"
                    >
                      <span>{activeRepoConfig.label} Web</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {/* Multi-select batch action bar */}
                  {sfResults.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#090c14] border border-white/10 text-xs">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedSearchIds.size === sfResults.length) {
                              setSelectedSearchIds(new Set());
                            } else {
                              setSelectedSearchIds(new Set(sfResults.map((c) => `${c.repo}:${c.id}`)));
                            }
                          }}
                          className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                        >
                          {selectedSearchIds.size === sfResults.length ? 'Clear Selection' : 'Select All'}
                        </button>
                        <span className="text-slate-400 font-mono-num">
                          {selectedSearchIds.size} of {sfResults.length} selected
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={selectedSearchIds.size === 0 || batchDownloadBusy}
                        onClick={() => void handleBatchSearchDownload()}
                        className="px-3 h-7.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[11px] font-bold text-slate-950 flex items-center gap-1.5 cursor-pointer"
                      >
                        <FolderDown className="w-3.5 h-3.5" />
                        <span>
                          {batchDownloadBusy
                            ? `Downloading ${batchDownloadProgress?.done ?? 0}/${batchDownloadProgress?.total ?? selectedSearchIds.size}...`
                            : `Download Selected (${selectedSearchIds.size})`}
                        </span>
                      </button>
                    </div>
                  )}

                  {batchDownloadBusy && batchDownloadProgress && (
                    <div className="space-y-1 px-1">
                      <div className="flex items-center justify-between text-[11px] text-emerald-300">
                        <span className="truncate">Saving to Vault: {batchDownloadProgress.currentTitle}</span>
                        <span className="font-mono-num">
                          {batchDownloadProgress.done}/{batchDownloadProgress.total}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-[width] duration-200"
                          style={{
                            width: `${Math.round(
                              (batchDownloadProgress.done / Math.max(1, batchDownloadProgress.total)) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {sfError && (
                    <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-400/35 text-xs text-amber-200">
                      {sfError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {sfResults.map((card) => {
                      const cardKey = `${card.repo}:${card.id}`;
                      const isSelected = selectedSearchIds.has(cardKey);
                      const isBusy = sfDownloadingUid === cardKey;
                      return (
                        <div
                          key={cardKey}
                          className={`rounded-xl bg-[#090c14] border overflow-hidden flex flex-col transition-colors ${
                            isSelected
                              ? 'border-emerald-400/75 ring-1 ring-emerald-400/30'
                              : 'border-white/10'
                          }`}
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
                            <button
                              type="button"
                              onClick={() => toggleSearchSelect(cardKey)}
                              aria-label={`Select ${card.name}`}
                              className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-500 border-emerald-300 text-slate-950'
                                  : 'bg-black/70 border-white/25 text-slate-200 hover:border-emerald-400'
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </button>
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 border border-white/10 text-[9px] font-medium text-emerald-200 max-w-[68%] truncate">
                              {card.license}
                            </span>
                            {card.faceCount > 0 && (
                              <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 font-mono-num text-[10px] text-slate-200">
                                {(card.faceCount / 1000).toFixed(1)}k faces
                              </span>
                            )}
                          </div>
                          <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-white truncate" title={card.name}>
                                {card.name}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                by @{card.username || card.author}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy || batchDownloadBusy}
                                onClick={() => void handleSingleSearchDownload(card)}
                                className="flex-1 h-7 rounded-lg bg-orange-500/90 hover:bg-orange-400 disabled:opacity-50 text-[11px] font-bold text-slate-950 flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>{isBusy ? 'Saving...' : 'Add Variant .glb'}</span>
                              </button>
                              <a
                                href={card.viewerUrl}
                                target="_blank"
                                rel="noreferrer"
                                title={`Open on ${activeRepoConfig.label}`}
                                className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/12 flex items-center justify-center text-slate-300"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                /* Embedded WebView2 Free-Filter Browser + Auto-Vault Capture */
                <div className="flex flex-col gap-2 flex-1 min-h-[420px]">
                  <div className="flex items-center gap-1.5 p-2 rounded-xl bg-[#090c14] border border-white/10">
                    <button
                      type="button"
                      disabled={!browserCanGoBack}
                      onClick={() => void invoke('repoBrowser.back')}
                      title="Back"
                      className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/12 disabled:opacity-35 flex items-center justify-center text-slate-200 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!browserCanGoForward}
                      onClick={() => void invoke('repoBrowser.forward')}
                      title="Forward"
                      className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/12 disabled:opacity-35 flex items-center justify-center text-slate-200 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void invoke('repoBrowser.reload')}
                      title="Reload"
                      className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/12 flex items-center justify-center text-slate-200 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex-1 px-2.5 h-7 rounded-lg bg-white/[0.04] border border-white/8 flex items-center gap-1.5 min-w-0">
                      <Globe className="w-3 h-3 text-sky-400 shrink-0" />
                      <span className="text-[11px] font-mono-num text-slate-300 truncate">
                        {browserUrl || activeRepoConfig.buildUrl(sfQuery)}
                      </span>
                    </div>
                    <span
                      className={`px-2 h-7 rounded-lg text-[10px] font-semibold flex items-center gap-1 shrink-0 border ${
                        browserStatus?.state === 'error'
                          ? 'bg-red-500/15 border-red-400/40 text-red-200'
                          : browserStatus?.state === 'captured'
                            ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                            : browserStatus?.state === 'downloading' || browserStatus?.state === 'converting'
                              ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                              : 'bg-sky-500/12 border-sky-400/30 text-sky-200'
                      }`}
                    >
                      {browserStatus?.state === 'downloading' && `Downloading ${browserStatus.fileName}...`}
                      {browserStatus?.state === 'converting' && `Converting ${browserStatus.fileName} -> .glb...`}
                      {browserStatus?.state === 'captured' && `Captured ${browserStatus.fileName}!`}
                      {browserStatus?.state === 'error' && (browserStatus.error || 'Capture error')}
                      {(!browserStatus || browserStatus.state === 'idle') &&
                        'Auto-Vault Ready (.glb/.gltf/.stl/.obj/.zip)'}
                    </span>
                    <a
                      href={browserUrl || activeRepoConfig.buildUrl(sfQuery)}
                      target="_blank"
                      rel="noreferrer"
                      title={`Open ${activeRepoConfig.label} externally`}
                      className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/12 flex items-center justify-center text-slate-300 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <div
                    ref={browserContainerRef}
                    className="flex-1 min-h-[380px] rounded-xl border border-white/12 bg-[#090c14] flex items-center justify-center text-xs text-slate-400"
                  >
                    {isDesktop ? (
                      <span>Loading embedded {activeRepoConfig.label} browser...</span>
                    ) : (
                      <div className="p-6 text-center space-y-2">
                        <p>
                          Embedded WebView2 Auto-Vault browser is active in the WinUI 3 Desktop app.
                        </p>
                        <a
                          href={activeRepoConfig.buildUrl(sfQuery)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500 text-slate-950 font-bold"
                        >
                          <span>Open {activeRepoConfig.label} Free Search</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}
                  </div>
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
                    : `Generate & Add .glb Variant for ${vehicle.name}`}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
