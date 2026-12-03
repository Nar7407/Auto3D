import type { VehicleSpec } from '../types/vehicle';

const DB_NAME = 'Auto3D_GLB_Store';
const DB_VERSION = 1;
const STORE_NAME = 'models';

export interface StoredGlbRecord {
  id: string;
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
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveGlbBlob(vehicleId: string, blob: Blob, fileName?: string): Promise<StoredGlbMeta> {
  const db = await openDb();
  const record: StoredGlbRecord = {
    id: vehicleId,
    blob,
    fileName: fileName || `${vehicleId}.glb`,
    sizeBytes: blob.size,
    updatedAt: Date.now(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save GLB'));
  });
  db.close();
  return {
    id: record.id,
    fileName: record.fileName,
    sizeBytes: record.sizeBytes,
    updatedAt: record.updatedAt,
  };
}

export async function getGlbRecord(vehicleId: string): Promise<StoredGlbRecord | null> {
  try {
    const db = await openDb();
    const rec = await new Promise<StoredGlbRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(vehicleId);
      req.onsuccess = () => resolve((req.result as StoredGlbRecord) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rec;
  } catch {
    return null;
  }
}

export async function deleteGlbBlob(vehicleId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(vehicleId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function clearAllGlbBlobs(): Promise<void> {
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

export async function listStoredGlbMetas(): Promise<Record<string, StoredGlbMeta>> {
  try {
    const db = await openDb();
    const out: Record<string, StoredGlbMeta> = {};
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const val = cursor.value as StoredGlbRecord;
          out[val.id] = {
            id: val.id,
            fileName: val.fileName,
            sizeBytes: val.sizeBytes,
            updatedAt: val.updatedAt,
          };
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

/**
 * Verifies a fetched binary buffer is a real GLB ('glTF' magic 0x46546C67) or valid JSON glTF
 * rather than Vite's HTML SPA fallback page.
 */
export async function isValidGltfBlob(blob: Blob): Promise<boolean> {
  if (!blob || blob.size < 20) return false;
  try {
    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    // Binary GLB magic: 'g' 'l' 'T' 'F'
    if (head[0] === 0x67 && head[1] === 0x6c && head[2] === 0x54 && head[3] === 0x46) {
      return true;
    }
    // JSON .gltf starts with '{' after optional whitespace
    const text = new TextDecoder().decode(head).trimStart();
    return text.startsWith('{');
  } catch {
    return false;
  }
}

/**
 * Dual-layer GLB resolver:
 * 1. Checks IndexedDB (`Auto3D_GLB_Store`) for a user-uploaded/cached `.glb` blob for `spec.id`.
 * 2. Otherwise attempts to fetch `spec.modelUrl` (e.g. `/models/{id}.glb` or custom URL) and verifies GLB header.
 */
export async function resolveVehicleGlb(
  spec: VehicleSpec
): Promise<{ blob: Blob; source: 'indexeddb' | 'url'; fileName: string } | null> {
  const cached = await getGlbRecord(spec.id);
  if (cached && (await isValidGltfBlob(cached.blob))) {
    return { blob: cached.blob, source: 'indexeddb', fileName: cached.fileName };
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
