import type { CreatorCredit, GlbVariant, GlbVariantSource, VehicleSpec } from '../types/vehicle';
import { isDesktop, type NativeVaultModel } from './desktopBridge';
import {
  clearVault,
  deleteVaultModel,
  listVaultModels,
  readVaultBlob,
  renameVaultModel,
  uploadVaultBlob,
  assignVaultVehicle,
} from './desktopVault';

const DB_NAME = 'Auto3D_GLB_Store';
const DB_VERSION = 2;
const STORE_NAME = 'models';
const THUMB_STORE_NAME = 'thumbnails';

export interface StoredVehicleThumbnail {
  id: string;
  dataUrl: string;
  isGlb: boolean;
  paintHex: string;
  updatedAt: number;
}

export interface StoredGlbRecord {
  /** IndexedDB primary key: `${vehicleId}::${variantId}` (or legacy `${vehicleId}`) */
  id: string;
  vehicleId?: string;
  variantId?: string;
  label?: string;
  sourceType?: GlbVariantSource;
  polyCount?: number;
  creatorCredit?: CreatorCredit;
  blob: Blob;
  fileName: string;
  sizeBytes: number;
  updatedAt: number;
}

export interface StoredGlbMeta {
  id: string;
  fileName: string;
  sizeBytes: number;
  updatedAt: number;
}

export function makeVariantBlobKey(vehicleId: string, variantId: string): string {
  return `${vehicleId}::${variantId}`;
}

function generateVariantId(): string {
  return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const UPPERCASE_TOKENS = new Set([
  'nismo',
  'gt',
  'gtr',
  'gt3',
  'rs',
  'svj',
  'amg',
  'bmw',
  'oem',
  'lbwk',
  'jdm',
  'fia',
  'f1',
  'lmp',
  'wrc',
  'ev',
  'm',
  'sp2',
  'krt',
  'trx',
  'sti',
  'wrx',
  'z06',
  'r35',
  'mk4',
  'fd',
  'r1m',
]);

/**
 * Generates a clean human-readable variant label from a `.glb` filename
 * (e.g. `nissan-gtr-r35-nismo-aero-kit.glb` -> `"NISMO Aero Kit"`,
 * `trellis2_v1.glb` -> `"TRELLIS.2 v1"`).
 */
export function autoLabelFromFilename(
  fileName: string,
  vehicle?: VehicleSpec,
  existingCount = 0
): string {
  let stem = fileName.replace(/\.(glb|gltf)$/i, '').trim();
  if (!stem) {
    return existingCount === 0 ? 'Stock Factory' : `Variant ${existingCount + 1}`;
  }

  // Preserve TRELLIS.2 naming cleanly
  if (/trellis[\s._-]*2/i.test(stem)) {
    const cleaned = stem
      .replace(/trellis[\s._-]*2/gi, 'TRELLIS.2')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned.slice(0, 32);
  }

  // Strip vehicle id / make / name prefix if user named file after the vehicle
  if (vehicle) {
    const prefixes = [
      vehicle.id,
      vehicle.name,
      `${vehicle.make} ${vehicle.id}`,
      vehicle.make,
    ]
      .map((s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())
      .filter((s) => s.length >= 3)
      .sort((a, b) => b.length - a.length);

    let normStem = stem.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    for (const pref of prefixes) {
      if (normStem === pref) {
        normStem = '';
        break;
      }
      if (normStem.startsWith(`${pref} `)) {
        normStem = normStem.slice(pref.length).trim();
        break;
      }
    }
    if (!normStem) {
      return existingCount === 0 ? 'Stock Factory' : `Variant ${existingCount + 1}`;
    }
    stem = normStem;
  } else {
    stem = stem.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  const formatted = stem
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const low = word.toLowerCase();
      if (low === 'gt-r' || low === 'gtr') return 'GT-R';
      if (UPPERCASE_TOKENS.has(low)) return word.toUpperCase();
      if (/^v\d+(\.\d+)?$/i.test(word)) return low;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');

  if (!formatted) {
    return existingCount === 0 ? 'Stock Factory' : `Variant ${existingCount + 1}`;
  }
  return formatted.slice(0, 32);
}

function recordToVariant(rec: StoredGlbRecord): { vehicleId: string; variant: GlbVariant } {
  let vehicleId = rec.vehicleId || '';
  let variantId = rec.variantId || '';

  if (!vehicleId || !variantId) {
    const sep = rec.id.indexOf('::');
    if (sep > 0) {
      vehicleId = rec.id.slice(0, sep);
      variantId = rec.id.slice(sep + 2);
    } else {
      vehicleId = rec.id;
      variantId = 'legacy-default';
    }
  }

  const label =
    rec.label && rec.label.trim()
      ? rec.label.trim()
      : autoLabelFromFilename(rec.fileName || `${vehicleId}.glb`);

  return {
    vehicleId,
    variant: {
      id: variantId,
      label,
      sourceType: rec.sourceType || 'upload',
      blobKey: rec.id,
      fileName: rec.fileName,
      polyCount: rec.polyCount,
      fileSizeMb: Number((rec.sizeBytes / (1024 * 1024)).toFixed(2)),
      addedAt: rec.updatedAt || Date.now(),
      creatorCredit: rec.creatorCredit,
    },
  };
}

function nativeRecordToVariant(model: NativeVaultModel): GlbVariant {
  return {
    id: model.variantId,
    label: model.label,
    sourceType: (model.source as GlbVariantSource) || 'upload',
    blobKey: model.id,
    fileName: model.fileName,
    fileSizeMb: Number((model.sizeBytes / (1024 * 1024)).toFixed(2)),
    addedAt: Date.parse(model.createdAt) || Date.now(),
    modelUrl: model.url,
  };
}

async function nativeModelToRecord(model: NativeVaultModel): Promise<StoredGlbRecord> {
  return {
    id: model.id,
    vehicleId: model.vehicleId,
    variantId: model.variantId,
    label: model.label,
    sourceType: (model.source as GlbVariantSource) || 'upload',
    blob: await readVaultBlob(model.url),
    fileName: model.fileName,
    sizeBytes: model.sizeBytes,
    updatedAt: Date.parse(model.createdAt) || Date.now(),
  };
}

async function getVaultRecord(key: string): Promise<StoredGlbRecord | null> {
  const models = (await listVaultModels()).sort(
    (a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0)
  );
  const match =
    models.find((model) => model.id === key) ||
    (key.includes('::') ? undefined : models.find((model) => model.variantId === key)) ||
    (key.includes('::') ? undefined : models.find((model) => model.vehicleId === key));

  return match ? nativeModelToRecord(match) : null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(THUMB_STORE_NAME)) {
        db.createObjectStore(THUMB_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

/**
 * Adds a new `.glb` variant for a vehicle into IndexedDB keyed by `${vehicleId}::${variantId}`.
 * Existing variants for the same vehicle are preserved so users can switch between multiple `.glb` meshes.
 */
export async function addGlbVariant(
  vehicleId: string,
  blob: Blob,
  opts?: {
    fileName?: string;
    label?: string;
    sourceType?: GlbVariantSource;
    polyCount?: number;
    vehicle?: VehicleSpec;
    existingCount?: number;
    creatorCredit?: CreatorCredit;
  }
): Promise<GlbVariant> {
  const variantId = generateVariantId();
  const blobKey = makeVariantBlobKey(vehicleId, variantId);
  const fileName = opts?.fileName || `${vehicleId}.glb`;
  const label =
    opts?.label && opts.label.trim()
      ? opts.label.trim().slice(0, 32)
      : autoLabelFromFilename(fileName, opts?.vehicle, opts?.existingCount ?? 0);
  const now = Date.now();

  if (isDesktop) {
    const tagged = (blob as Blob & { __auto3dNative?: NativeVaultModel }).__auto3dNative;
    if (tagged) {
      let model = tagged;
      if (tagged.vehicleId !== vehicleId) {
        model = (await assignVaultVehicle(tagged.id, vehicleId).catch(() => null)) || tagged;
      }
      if (model.label !== label) {
        model = (await renameVaultModel(model.id, label).catch(() => null)) || model;
      }
      return nativeRecordToVariant(model);
    }
    const kind = opts?.vehicle && 'caliber' in opts.vehicle ? 'gun' : 'vehicle';
    const saved = await uploadVaultBlob(vehicleId, blob, fileName, label, opts?.sourceType || 'upload', kind);
    return nativeRecordToVariant(saved);
  }

  const db = await openDb();

  const record: StoredGlbRecord = {
    id: blobKey,
    vehicleId,
    variantId,
    label,
    sourceType: opts?.sourceType || 'upload',
    polyCount: opts?.polyCount,
    creatorCredit: opts?.creatorCredit,
    blob,
    fileName,
    sizeBytes: blob.size,
    updatedAt: now,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save GLB variant'));
  });
  db.close();

  return recordToVariant(record).variant;
}

/** Backward-compatible single-call helper (now appends a persistent variant). */
export async function saveGlbBlob(
  vehicleId: string,
  blob: Blob,
  fileName?: string,
  sourceType: GlbVariantSource = 'upload',
  label?: string
): Promise<StoredGlbMeta> {
  const variant = await addGlbVariant(vehicleId, blob, { fileName, sourceType, label });
  return {
    id: variant.blobKey || makeVariantBlobKey(vehicleId, variant.id),
    fileName: variant.fileName || fileName || `${vehicleId}.glb`,
    sizeBytes: blob.size,
    updatedAt: variant.addedAt,
  };
}

export async function getGlbRecord(blobKeyOrVehicleId: string): Promise<StoredGlbRecord | null> {
  if (isDesktop) {
    try {
      return await getVaultRecord(blobKeyOrVehicleId);
    } catch {
      return null;
    }
  }

  try {
    const db = await openDb();
    const rec = await new Promise<StoredGlbRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(blobKeyOrVehicleId);
      req.onsuccess = () => resolve((req.result as StoredGlbRecord) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rec;
  } catch {
    return null;
  }
}

export async function renameGlbVariant(blobKey: string, newLabel: string): Promise<GlbVariant | null> {
  const clean = newLabel.trim().slice(0, 32);
  if (!clean) return null;
  if (isDesktop) {
    const updated = await renameVaultModel(blobKey, clean).catch(() => null);
    return updated ? nativeRecordToVariant(updated) : null;
  }
  try {
    const db = await openDb();
    const updated = await new Promise<StoredGlbRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(blobKey);
      getReq.onsuccess = () => {
        const rec = getReq.result as StoredGlbRecord | undefined;
        if (!rec) {
          resolve(null);
          return;
        }
        rec.label = clean;
        store.put(rec);
        resolve(rec);
      };
      getReq.onerror = () => reject(getReq.error);
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return updated ? recordToVariant(updated).variant : null;
  } catch {
    return null;
  }
}

export async function updateGlbVariantPolyCount(blobKey: string, polyCount: number): Promise<void> {
  if (!blobKey || !Number.isFinite(polyCount) || polyCount <= 0) return;
  if (isDesktop) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(blobKey);
      getReq.onsuccess = () => {
        const rec = getReq.result as StoredGlbRecord | undefined;
        if (rec && rec.polyCount !== polyCount) {
          rec.polyCount = polyCount;
          store.put(rec);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore metadata update failures
  }
}

export async function deleteGlbVariant(blobKey: string): Promise<void> {
  if (isDesktop) {
    await deleteVaultModel(blobKey).catch(() => false);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(blobKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function clearVehicleGlbVariants(vehicleId: string): Promise<void> {
  if (isDesktop) {
    const models = await listVaultModels().catch(() => [] as NativeVaultModel[]);
    for (const model of models.filter((m) => m.vehicleId === vehicleId)) {
      await deleteVaultModel(model.id).catch(() => false);
    }
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const rec = cursor.value as StoredGlbRecord;
          const matches =
            rec.vehicleId === vehicleId ||
            rec.id === vehicleId ||
            rec.id.startsWith(`${vehicleId}::`);
          if (matches) {
            cursor.delete();
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

/** Backward-compatible delete alias */
export async function deleteGlbBlob(vehicleIdOrKey: string): Promise<void> {
  if (vehicleIdOrKey.includes('::')) {
    await deleteGlbVariant(vehicleIdOrKey);
  } else {
    await clearVehicleGlbVariants(vehicleIdOrKey);
  }
}

export async function clearAllGlbBlobs(): Promise<void> {
  if (isDesktop) {
    await clearVault().catch(() => false);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

/**
 * Lists all persisted `.glb` variants grouped by `vehicleId` (sorted oldest-first so Variant 1..N order stays stable).
 */
export async function listGlbVariantsByVehicle(): Promise<Record<string, GlbVariant[]>> {
  if (isDesktop) {
    try {
      const models = await listVaultModels();
      const grouped: Record<string, GlbVariant[]> = {};
      for (const model of models) {
        (grouped[model.vehicleId] ||= []).push(nativeRecordToVariant(model));
      }
      for (const variants of Object.values(grouped)) {
        variants.sort((a, b) => a.addedAt - b.addedAt);
      }
      return grouped;
    } catch {
      return {};
    }
  }

  try {
    const db = await openDb();
    const grouped: Record<string, GlbVariant[]> = {};
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const val = cursor.value as StoredGlbRecord;
          const { vehicleId, variant } = recordToVariant(val);
          if (!grouped[vehicleId]) grouped[vehicleId] = [];
          grouped[vehicleId].push(variant);
          cursor.continue();
        } else {
          resolve();
        }
      };
      req.onerror = () => reject(req.error);
    });
    db.close();

    for (const vid of Object.keys(grouped)) {
      grouped[vid].sort((a, b) => a.addedAt - b.addedAt);
    }
    return grouped;
  } catch {
    return {};
  }
}

export async function listStoredGlbMetas(): Promise<Record<string, StoredGlbMeta>> {
  const byVehicle = await listGlbVariantsByVehicle();
  const out: Record<string, StoredGlbMeta> = {};
  for (const [vehicleId, variants] of Object.entries(byVehicle)) {
    const latest = variants[variants.length - 1];
    if (latest) {
      out[vehicleId] = {
        id: latest.blobKey || vehicleId,
        fileName: latest.fileName || `${vehicleId}.glb`,
        sizeBytes: Math.round((latest.fileSizeMb || 0) * 1024 * 1024),
        updatedAt: latest.addedAt,
      };
    }
  }
  return out;
}

/**
 * Verifies a fetched binary buffer is a real GLB ('glTF' magic 0x46546C67) or valid JSON glTF
 * rather than Vite's HTML SPA fallback page.
 */
export async function isValidGltfBlob(blob: Blob): Promise<boolean> {
  if (!blob || blob.size < 20) return false;
  try {
    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    if (head[0] === 0x67 && head[1] === 0x6c && head[2] === 0x54 && head[3] === 0x46) {
      return true;
    }
    const text = new TextDecoder().decode(head).trimStart();
    return text.startsWith('{');
  } catch {
    return false;
  }
}

async function getFirstStoredRecordForVehicle(vehicleId: string): Promise<StoredGlbRecord | null> {
  if (isDesktop) {
    try {
      const models = (await listVaultModels())
        .filter((model) => model.vehicleId === vehicleId)
        .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
      return models[0] ? nativeModelToRecord(models[0]) : null;
    } catch {
      return null;
    }
  }

  try {
    const db = await openDb();
    const matches: StoredGlbRecord[] = [];
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const rec = cursor.value as StoredGlbRecord;
          if (
            rec.vehicleId === vehicleId ||
            rec.id === vehicleId ||
            rec.id.startsWith(`${vehicleId}::`)
          ) {
            matches.push(rec);
          }
          cursor.continue();
        } else {
          resolve();
        }
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!matches.length) return null;
    matches.sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
    return matches[0];
  } catch {
    return null;
  }
}

/**
 * Dual-layer multi-variant GLB resolver:
 * 1. If `activeVariantId` is specified, loads that exact variant from IndexedDB (`${spec.id}::${activeVariantId}` or legacy key).
 * 2. Otherwise checks IndexedDB (`Auto3D_GLB_Store`) for any cached `.glb` variant for `spec.id`.
 * 3. Falls back to fetching static `spec.modelUrl` (`/models/{id}.glb`) and verifies GLB header.
 */
export async function resolveVehicleGlb(
  spec: VehicleSpec,
  activeVariantId?: string | null
): Promise<{
  blob: Blob;
  source: 'indexeddb' | 'url';
  fileName: string;
  variantId?: string;
  blobKey?: string;
} | null> {
  if (activeVariantId && activeVariantId !== 'builtin-default') {
    const candidateKeys = activeVariantId.includes('::')
      ? [activeVariantId]
      : activeVariantId === 'legacy-default'
        ? [spec.id]
        : [makeVariantBlobKey(spec.id, activeVariantId), activeVariantId];

    for (const key of candidateKeys) {
      const rec = await getGlbRecord(key);
      if (rec && (await isValidGltfBlob(rec.blob))) {
        const parsed = recordToVariant(rec);
        return {
          blob: rec.blob,
          source: 'indexeddb',
          fileName: rec.fileName,
          variantId: parsed.variant.id,
          blobKey: rec.id,
        };
      }
    }
  }

  if (activeVariantId !== 'builtin-default') {
    const firstStored = await getFirstStoredRecordForVehicle(spec.id);
    if (firstStored && (await isValidGltfBlob(firstStored.blob))) {
      const parsed = recordToVariant(firstStored);
      return {
        blob: firstStored.blob,
        source: 'indexeddb',
        fileName: firstStored.fileName,
        variantId: parsed.variant.id,
        blobKey: firstStored.id,
      };
    }
  }

  if (spec.modelUrl) {
    try {
      const res = await fetch(spec.modelUrl);
      if (res.ok) {
        const blob = await res.blob();
        if (await isValidGltfBlob(blob)) {
          return {
            blob,
            source: 'url',
            fileName: spec.modelUrl.split('/').pop() || `${spec.id}.glb`,
            variantId: 'builtin-default',
          };
        }
      }
    } catch {
      // No static file hosted at /models/{id}.glb yet — cleanly fall back to procedural preview
    }
  }

  return null;
}

/**
 * Fuzzy-matches a local `.glb` filename (e.g. `nissan-gt-r-r35-nismo.glb` or `Bugatti Chiron.glb`)
 * to the best matching VehicleSpec in the catalog for bulk batch uploads.
 */
export function matchFilenameToVehicle(fileName: string, catalog: VehicleSpec[]): VehicleSpec | null {
  const stem = fileName
    .replace(/\.(glb|gltf)$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const slug = stem.replace(/\s+/g, '-');

  const exactId = catalog.find((v) => v.id.toLowerCase() === slug);
  if (exactId) return exactId;

  const exactName = catalog.find(
    (v) => v.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === stem
  );
  if (exactName) return exactName;

  const tokens = stem.split(/\s+/).filter((t) => t.length >= 2);
  if (!tokens.length) return null;

  let best: VehicleSpec | null = null;
  let bestScore = 0;
  for (const v of catalog) {
    const hay = `${v.id} ${v.name} ${v.make}`.toLowerCase();
    let score = 0;
    for (const tk of tokens) {
      if (hay.includes(tk)) score += tk.length;
    }
    if (score > bestScore && score >= 4) {
      bestScore = score;
      best = v;
    }
  }
  return best;
}

const CREATOR_NOISE_WORDS = new Set([
  'free',
  'download',
  'downloadable',
  '3d',
  'model',
  'car',
  'vehicle',
  'low',
  'poly',
  'lowpoly',
  'high',
  'detail',
  'detailed',
  'rigged',
  'pbr',
  'game',
  'ready',
  'interior',
  'exterior',
  'concept',
  'custom',
  'edition',
  'pack',
  'glb',
  'gltf',
]);

/**
 * Cleans a Sketchfab creator model title (e.g. `"2024 Porsche 911 GT3 RS (Free Download)"`
 * -> `"2024 Porsche 911 GT3 RS"`) for display and AI vehicle spec generation.
 */
export function cleanCreatorModelTitle(rawTitle: string): string {
  const cleaned = rawTitle
    .replace(/\((?:free|download|3d|pbr|rigged|low\s*poly|wip)[^)]*\)/gi, '')
    .replace(/\[(?:free|download|3d|pbr|rigged|low\s*poly|wip)[^\]]*\]/gi, '')
    .replace(/\b(?:free\s+download|3d\s+model|game\s+ready)\b/gi, '')
    .replace(/[_|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || rawTitle.trim();
}

/**
 * High-confidence fuzzy title match for Sketchfab Creator Studio imports.
 * Matches existing catalog vehicles when make + model tokens align strongly,
 * returning null for distinct vehicles not yet in the garage so they create
 * their own AI-resolved catalog entry.
 */
export function matchCreatorTitleToVehicle(
  rawTitle: string,
  catalog: VehicleSpec[]
): VehicleSpec | null {
  const cleaned = cleanCreatorModelTitle(rawTitle)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!cleaned) return null;

  const exactName = catalog.find(
    (v) => v.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === cleaned
  );
  if (exactName) return exactName;

  const titleTokens = cleaned
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !/^(19|20)\d{2}$/.test(t) && !CREATOR_NOISE_WORDS.has(t));
  if (titleTokens.length < 2) return null;

  const titleSet = new Set(titleTokens);
  let best: VehicleSpec | null = null;
  let bestRatio = 0;

  for (const v of catalog) {
    const vNorm = `${v.make} ${v.name}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const vTokens = Array.from(
      new Set(vNorm.split(/\s+/).filter((t) => t.length >= 2 && !/^(19|20)\d{2}$/.test(t)))
    );
    const makeTokens = v.make
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 2);

    const hasMakeMatch = makeTokens.some((mt) => titleSet.has(mt));
    if (!hasMakeMatch) continue;

    let matched = 0;
    for (const vt of vTokens) {
      if (titleSet.has(vt)) matched++;
    }
    const modelMatches = matched - makeTokens.filter((mt) => titleSet.has(mt)).length;
    if (modelMatches < 1) continue;

    const ratio = matched / Math.max(2, Math.min(vTokens.length, titleTokens.length));
    if (ratio >= 0.65 && ratio > bestRatio) {
      bestRatio = ratio;
      best = v;
    }
  }

  return best;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Persists an auto-captured offscreen WebGL studio snapshot thumbnail for a vehicle in IndexedDB.
 */
export async function saveVehicleThumbnail(
  vehicleId: string,
  dataUrl: string,
  isGlb: boolean,
  paintHex: string
): Promise<void> {
  if (!vehicleId || !dataUrl) return;
  try {
    const db = await openDb();
    const rec: StoredVehicleThumbnail = {
      id: vehicleId,
      dataUrl,
      isGlb,
      paintHex,
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(THUMB_STORE_NAME, 'readwrite');
      tx.objectStore(THUMB_STORE_NAME).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save thumbnail'));
    });
    db.close();
  } catch {
    // ignore thumbnail persistence failures
  }
}

export async function listVehicleThumbnails(): Promise<Record<string, StoredVehicleThumbnail>> {
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(THUMB_STORE_NAME)) {
      db.close();
      return {};
    }
    const out: Record<string, StoredVehicleThumbnail> = {};
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(THUMB_STORE_NAME, 'readonly');
      const req = tx.objectStore(THUMB_STORE_NAME).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const val = cursor.value as StoredVehicleThumbnail;
          if (val && val.id && val.dataUrl) {
            out[val.id] = val;
          }
          cursor.continue();
        } else {
          resolve();
        }
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return out;
  } catch {
    return {};
  }
}

export async function deleteVehicleThumbnail(vehicleId: string): Promise<void> {
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains(THUMB_STORE_NAME)) {
      db.close();
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(THUMB_STORE_NAME, 'readwrite');
      tx.objectStore(THUMB_STORE_NAME).delete(vehicleId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

