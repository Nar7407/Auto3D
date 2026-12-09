import { normalizeOfficialPaint } from '../data/oemPaintLibrary';
import type {
  DomainMode,
  GlbVariant,
  PhotoFilterId,
  PhotoModeSettings,
  SavedGarageBuild,
  StudioRigId,
  VehicleSpec,
} from '../types/vehicle';

const MY_GARAGE_STORAGE_KEY = 'atelier_my_garage_saved_builds_v1';
const MAX_SAVED_BUILDS = 48;

export const DEFAULT_PHOTO_MODE_SETTINGS: PhotoModeSettings = {
  fov: 42,
  exposure: 1.0,
  filter: 'none',
  contrast: 1.0,
  saturation: 1.0,
  vignette: 0.12,
  letterbox: false,
  showGrid: false,
  turntablePaused: true,
  resolution: '2k',
};

export interface PhotoFilterPresetMeta {
  id: PhotoFilterId;
  label: string;
  shortDesc: string;
  swatchGradient: string;
  cssFilter: string;
  /** Optional subtle color-grade tint overlay rendered on viewport & baked into PNG */
  tintOverlay?: {
    color: string;
    blendMode: GlobalCompositeOperation;
    cssBlendMode: 'multiply' | 'screen' | 'overlay' | 'soft-light' | 'color';
  };
}

export const PHOTO_FILTER_PRESETS: PhotoFilterPresetMeta[] = [
  {
    id: 'none',
    label: 'Natural',
    shortDesc: 'Clean studio neutral',
    swatchGradient: 'linear-gradient(135deg, #334155 0%, #94a3b8 100%)',
    cssFilter: '',
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    shortDesc: 'Teal & amber cinema grade',
    swatchGradient: 'linear-gradient(135deg, #0f3b4c 0%, #d97706 100%)',
    cssFilter: 'contrast(1.14) saturate(1.12) sepia(0.12)',
    tintOverlay: {
      color: 'rgba(14, 116, 144, 0.14)',
      blendMode: 'soft-light',
      cssBlendMode: 'soft-light',
    },
  },
  {
    id: 'noir',
    label: 'Noir',
    shortDesc: 'High-contrast monochrome',
    swatchGradient: 'linear-gradient(135deg, #09090b 0%, #e4e4e7 100%)',
    cssFilter: 'grayscale(1) contrast(1.36) brightness(0.98)',
  },
  {
    id: 'golden_film',
    label: 'Golden Film',
    shortDesc: 'Warm Kodak amber rolloff',
    swatchGradient: 'linear-gradient(135deg, #78350f 0%, #fbbf24 100%)',
    cssFilter: 'sepia(0.28) saturate(1.18) contrast(1.06) brightness(1.03)',
    tintOverlay: {
      color: 'rgba(245, 158, 11, 0.12)',
      blendMode: 'soft-light',
      cssBlendMode: 'soft-light',
    },
  },
  {
    id: 'cyber_cold',
    label: 'Arctic Steel',
    shortDesc: 'Crisp cool shadow grade',
    swatchGradient: 'linear-gradient(135deg, #0c1b33 0%, #38bdf8 100%)',
    cssFilter: 'contrast(1.18) saturate(1.16) hue-rotate(-10deg)',
    tintOverlay: {
      color: 'rgba(56, 189, 248, 0.13)',
      blendMode: 'soft-light',
      cssBlendMode: 'soft-light',
    },
  },
  {
    id: 'vintage_35mm',
    label: 'Vintage 35mm',
    shortDesc: 'Faded analog print stock',
    swatchGradient: 'linear-gradient(135deg, #44403c 0%, #d6b88d 100%)',
    cssFilter: 'sepia(0.42) contrast(0.94) brightness(1.05) saturate(0.84)',
  },
  {
    id: 'motorsport',
    label: 'Editorial',
    shortDesc: 'Punchy magazine clarity',
    swatchGradient: 'linear-gradient(135deg, #1e293b 0%, #ef4444 100%)',
    cssFilter: 'contrast(1.22) saturate(1.26) brightness(1.01)',
  },
];

export function getPhotoFilterPreset(id: PhotoFilterId): PhotoFilterPresetMeta {
  return PHOTO_FILTER_PRESETS.find((f) => f.id === id) || PHOTO_FILTER_PRESETS[0];
}

export function composePhotoCssFilter(settings: PhotoModeSettings): string {
  const preset = getPhotoFilterPreset(settings.filter);
  const parts: string[] = [];
  if (preset.cssFilter) parts.push(preset.cssFilter);
  if (Math.abs(settings.contrast - 1) > 0.005) {
    parts.push(`contrast(${settings.contrast.toFixed(2)})`);
  }
  if (Math.abs(settings.saturation - 1) > 0.005) {
    parts.push(`saturate(${settings.saturation.toFixed(2)})`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function loadSavedGarageBuilds(): SavedGarageBuild[] {
  try {
    const raw = localStorage.getItem(MY_GARAGE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (b): b is SavedGarageBuild =>
          Boolean(
            b &&
              typeof b.id === 'string' &&
              typeof b.vehicleId === 'string' &&
              b.vehicleSpec &&
              typeof b.vehicleSpec.name === 'string' &&
              b.vehicleSpec.dims &&
              b.vehicleSpec.visualDNA
          )
      )
      .map((b) => ({
        ...b,
        vehicleSpec: {
          ...b.vehicleSpec,
          paints: Array.isArray(b.vehicleSpec.paints)
            ? b.vehicleSpec.paints.map((p, idx) =>
                normalizeOfficialPaint(p, b.vehicleSpec.make || 'OEM', idx)
              )
            : [],
        },
      }));
  } catch {
    return [];
  }
}

export function persistSavedGarageBuilds(builds: SavedGarageBuild[]): boolean {
  const trimmed = builds.slice(0, MAX_SAVED_BUILDS);
  try {
    localStorage.setItem(MY_GARAGE_STORAGE_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    // If localStorage quota is tight because of thumbnails, drop older thumbnails gracefully
    try {
      const compact = trimmed.map((b, idx) =>
        idx >= 12 ? { ...b, thumbnailDataUrl: undefined } : b
      );
      localStorage.setItem(MY_GARAGE_STORAGE_KEY, JSON.stringify(compact));
      return true;
    } catch {
      try {
        const bare = trimmed.map((b) => ({ ...b, thumbnailDataUrl: undefined }));
        localStorage.setItem(MY_GARAGE_STORAGE_KEY, JSON.stringify(bare));
        return true;
      } catch {
        return false;
      }
    }
  }
}

export function createSavedGarageBuild(params: {
  customName?: string;
  domainMode: DomainMode;
  vehicle: VehicleSpec;
  paintIndex: number;
  trimIndex: number;
  activeVariant: GlbVariant | null;
  studioRig: StudioRigId;
  shineMode: boolean;
  thumbnailDataUrl?: string;
}): SavedGarageBuild {
  const {
    customName,
    domainMode,
    vehicle,
    paintIndex,
    trimIndex,
    activeVariant,
    studioRig,
    shineMode,
    thumbnailDataUrl,
  } = params;

  const safePaintIdx = Math.max(0, Math.min(Math.max(0, vehicle.paints.length - 1), paintIndex));
  const safeTrimIdx = Math.max(0, Math.min(Math.max(0, vehicle.trims.length - 1), trimIndex));
  const paint = vehicle.paints[safePaintIdx] || vehicle.paints[0];
  const trim = vehicle.trims[safeTrimIdx] || vehicle.trims[0];

  const isAiGenerated =
    vehicle.id.startsWith('ai-') ||
    vehicle.id.startsWith('custom-') ||
    activeVariant?.sourceType === 'ai';

  const defaultName = trim?.name && trim.name !== 'Base' && trim.name !== 'Standard'
    ? `${vehicle.name} · ${trim.name}`
    : `${vehicle.name} (${paint?.name || 'Custom'})`;

  return {
    id: `build-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    customName: (customName || '').trim() || defaultName,
    savedAt: Date.now(),
    domainMode,
    vehicleId: vehicle.id,
    vehicleSpec: vehicle,
    isAiGenerated,
    paintIndex: safePaintIdx,
    paintName: paint?.name || 'Factory Paint',
    paintHex: paint?.hex || '#38bdf8',
    paintFinish: paint?.finish || 'Metallic',
    paintCode: paint?.paintCode || 'OEM',
    trimIndex: safeTrimIdx,
    trimName: trim?.name || 'Standard',
    trimPrice: trim?.price || 0,
    variantId: activeVariant?.id ?? null,
    variantLabel: activeVariant?.label ?? null,
    variantSourceType: activeVariant?.sourceType ?? null,
    studioRig,
    shineMode,
    thumbnailDataUrl,
  };
}
