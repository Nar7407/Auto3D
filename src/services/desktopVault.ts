import type { GlbVariantSource } from '../types/vehicle';
import { invoke, isDesktop, type NativeVaultModel } from './desktopBridge';

const CHUNK_BYTES = 2 * 1024 * 1024;

export async function listVaultModels(): Promise<NativeVaultModel[]> {
  if (!isDesktop) return [];
  return invoke<NativeVaultModel[]>('vault.list');
}

export async function uploadVaultBlob(
  vehicleId: string,
  blob: Blob,
  fileName: string,
  label: string | undefined,
  sourceType: GlbVariantSource,
  kind: 'vehicle' | 'gun' = 'vehicle'
): Promise<NativeVaultModel> {
  const uploadId = await invoke<string>('vault.beginWrite', {
    vehicleId,
    fileName,
    label: label?.trim().slice(0, 32),
    source: sourceType,
    kind,
  });

  try {
    for (let offset = 0; offset < blob.size; offset += CHUNK_BYTES) {
      const slice = blob.slice(offset, Math.min(blob.size, offset + CHUNK_BYTES));
      const base64 = bytesToBase64(new Uint8Array(await slice.arrayBuffer()));
      await invoke('vault.appendChunk', { uploadId, base64 });
    }

    return await invoke<NativeVaultModel>('vault.finishWrite', { uploadId });
  } catch (error) {
    await invoke('vault.abortWrite', { uploadId }).catch(() => undefined);
    throw error;
  }
}

export async function renameVaultModel(id: string, label: string): Promise<NativeVaultModel | null> {
  return invoke<NativeVaultModel | null>('vault.rename', { id, label });
}

export async function deleteVaultModel(id: string): Promise<boolean> {
  return invoke<boolean>('vault.delete', { id });
}

export async function assignVaultVehicle(id: string, vehicleId: string): Promise<NativeVaultModel | null> {
  return invoke<NativeVaultModel | null>('vault.assignVehicle', { id, vehicleId });
}

export async function clearVault(): Promise<boolean> {
  return invoke<boolean>('vault.clear');
}

/** Reads a persisted app setting from the SQLite bridge (null when unset / web). */
export async function getSetting(key: string): Promise<string | null> {
  if (!isDesktop) return null;
  try {
    return await invoke<string | null>('settings.get', { key });
  } catch {
    return null;
  }
}

/** Persists an app setting through the SQLite bridge (no-op on web). */
export async function setSetting(key: string, value: string): Promise<void> {
  if (!isDesktop) return;
  try {
    await invoke('settings.set', { key, value });
  } catch {
    // Setting persistence is best-effort; localStorage remains the fallback.
  }
}

export async function readVaultBlob(url: string): Promise<Blob> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Vault read failed: ${response.status}`);
  return response.blob();
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}
