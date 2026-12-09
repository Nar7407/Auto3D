import type { DriveTelemetry } from '../types/vehicle';

export interface NativeVaultModel {
  id: string;
  vehicleId: string;
  variantId: string;
  label: string;
  fileName: string;
  relPath: string;
  sizeBytes: number;
  source: string;
  createdAt: string;
  kind?: 'vehicle' | 'gun';
  url: string;
}

export interface DriveCommandMessage {
  type: 'driveCommand';
  command: 'LoadVehicle' | 'SetEnvironment' | 'UpdateInput' | 'SetShineMode' | 'GetTelemetry';
  payload?: Record<string, unknown>;
}

export interface NativeInputMessage {
  type: 'input';
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  gearUp: boolean;
  gearDown: boolean;
}

type DesktopEvent = DriveCommandMessage | NativeInputMessage | { type: 'native'; version: string } | { type: 'driveExit' } | Record<string, unknown>;

interface WebViewBridge {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
}

declare global {
  interface Window {
    chrome?: { webview?: WebViewBridge };
    __auto3dNativeFiles?: boolean;
  }
}

const webview = typeof window !== 'undefined' ? window.chrome?.webview : undefined;
export const isDesktop = Boolean(webview);

const pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: number }>();
const listeners = new Set<(message: DesktopEvent) => void>();
let sequence = 0;

function dispatch(message: DesktopEvent) {
  for (const listener of listeners) {
    try {
      listener(message);
    } catch {
      // A broken listener must not block the others.
    }
  }
}

if (webview) {
  webview.addEventListener('message', (event) => {
    const data = event.data as { type?: string; id?: string; ok?: boolean; result?: unknown; error?: string };
    if (!data || typeof data !== 'object') return;

    if (data.type === 'result') {
      const entry = data.id ? pending.get(data.id) : undefined;
      if (!entry) return;
      pending.delete(data.id!);
      window.clearTimeout(entry.timer);
      if (data.ok) entry.resolve(data.result);
      else entry.reject(new Error(data.error || 'Desktop bridge call failed'));
      return;
    }

    dispatch(data as DesktopEvent);
  });
}

export function invoke<T>(method: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!webview) {
    return Promise.reject(new Error('Desktop bridge unavailable'));
  }

  const id = `r${++sequence}`;
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Desktop bridge timeout: ${method}`));
    }, 10 * 60 * 1000);

    pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
    webview.postMessage({ id, type: 'invoke', method, args });
  });
}

export function onDesktopEvent(listener: (message: DesktopEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function sendDesktopEvent(message: Record<string, unknown>): void {
  webview?.postMessage(message);
}

export function setDriveActive(active: boolean, context: Record<string, unknown> = {}): void {
  sendDesktopEvent({ type: 'driveState', active, ...context });
}

export function sendRumble(left: number, right: number): void {
  if (!isDesktop) return;
  sendDesktopEvent({
    type: 'rumble',
    left: Math.max(0, Math.min(1, left)),
    right: Math.max(0, Math.min(1, right)),
  });
}

export function sendTelemetry(telemetry: DriveTelemetry): void {
  if (!isDesktop) return;
  sendDesktopEvent({ type: 'telemetry', telemetry });
}

export function setDesktopFullscreen(action: 'toggle' | 'enter' | 'exit'): void {
  sendDesktopEvent({ type: 'fullscreen', action });
}

export function minimizeDesktop(): void {
  sendDesktopEvent({ type: 'minimize' });
}

export function quitDesktop(): void {
  sendDesktopEvent({ type: 'quit' });
}

async function fetchNativeFile(model: NativeVaultModel): Promise<File | null> {
  try {
    const response = await fetch(model.url, { cache: 'no-store' });
    if (!response.ok) return null;
    const blob = await response.blob();
    const file = new File([blob], model.fileName, { type: 'model/gltf-binary' }) as File & {
      __auto3dNative?: NativeVaultModel;
    };
    file.__auto3dNative = model;
    return file;
  } catch {
    return null;
  }
}

export async function pickNativeGlbFiles(vehicleId = ''): Promise<File[]> {
  if (!isDesktop) return [];
  const models = await invoke<NativeVaultModel[]>('vault.importFiles', { vehicleId });
  const files = await Promise.all(models.map((model) => fetchNativeFile(model)));
  return files.filter((file): file is File => Boolean(file));
}

export async function pickNativeGlbFolder(vehicleId = ''): Promise<NativeVaultModel[]> {
  if (!isDesktop) return [];
  return invoke<NativeVaultModel[]>('vault.importFolder', { vehicleId });
}

export async function nativeModelToFile(model: NativeVaultModel): Promise<File | null> {
  return fetchNativeFile(model);
}

let interceptorInstalled = false;
let nativeImportVehicleId = '';

export function setNativeImportVehicleId(vehicleId: string): void {
  nativeImportVehicleId = vehicleId;
}

export function installDesktopFileInputInterceptor(): void {
  if (!isDesktop || interceptorInstalled) return;
  interceptorInstalled = true;

  window.addEventListener(
    'click',
    (event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const label = target.closest('label');
      const input = (target.closest('input[type="file"]') ||
        label?.querySelector('input[type="file"]')) as HTMLInputElement | null;
      if (!input || input.disabled) return;

      const accept = (input.accept || '').toLowerCase();
      if (!accept.includes('.glb') && !accept.includes('gltf')) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      void (async () => {
        try {
          const files = await pickNativeGlbFiles(nativeImportVehicleId);
          if (!files.length || !input.isConnected) return;
          const transfer = new DataTransfer();
          for (const file of files) transfer.items.add(file);
          input.files = transfer.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        } catch {
          // Cancel or picker failure leaves the previous selection untouched.
        }
      })();
    },
    true
  );
}
