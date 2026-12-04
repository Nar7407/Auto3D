import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Box,
  Check,
  Filter,
  Gauge,
  Grid2x2,
  PackagePlus,
  Play,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { StoredVehicleThumbnail } from '../services/glbStorageService';
import type {
  BodyArchetype,
  GlbVariant,
  OfficialPaintOption,
  VehicleCategory,
  VehicleSpec,
} from '../types/vehicle';

export type GarageCategoryFilter =
  | 'all'
  | 'favorites'
  | 'glb_loaded'
  | Exclude<VehicleCategory, 'all'>;

export type GarageSortKey = 'make' | 'speed' | 'hp' | 'accel';

export type ForzaPIClass = 'D' | 'C' | 'B' | 'A' | 'S1' | 'S2' | 'X';

export interface ForzaPIResult {
  score: number;
  piClass: ForzaPIClass;
  bgClass: string;
  textClass: string;
  ringColor: string;
}

/**
 * Computes a realistic Forza Horizon-style Performance Index (PI 100–999)
 * from horsepower, curbWeightKg, and topSpeedKmh.
 */
export function calculateForzaPI(spec: VehicleSpec): ForzaPIResult {
  const hp = Math.max(40, spec.specs.hp);
  const curbWeightKg = Math.max(120, spec.specs.weightLbs * 0.453592);
  const topSpeedKmh = Math.max(120, spec.specs.topSpeedMph * 1.60934);
  const zeroHundred = Math.max(1.5, spec.specs.zeroToSixty);

  const rawPwr = (hp / curbWeightKg) * 1000;
  const effectivePwr = spec.wheelCount === 2 ? Math.min(rawPwr * 0.72, 920) : rawPwr;

  const pwrScore = Math.pow(Math.max(40, effectivePwr), 0.56) * 20.8;
  const speedScore = Math.max(0, topSpeedKmh - 140) * 0.88;
  const accelBonus = Math.max(0, 6.2 - zeroHundred) * 30;
  const aeroBonus =
    spec.subVariant === 'f1'
      ? 115
      : spec.subVariant === 'lmp'
        ? 95
        : spec.aeroWing === 'gt'
          ? 42
          : spec.aeroWing === 'active'
            ? 28
            : 0;

  let score = Math.round(135 + pwrScore + speedScore + accelBonus + aeroBonus);
  if (spec.subVariant === 'f1' || hp >= 1500 || topSpeedKmh >= 430) {
    score = Math.max(score, 999);
  }
  score = Math.max(100, Math.min(999, score));

  if (score >= 999) {
    return {
      score: 999,
      piClass: 'X',
      bgClass: 'bg-emerald-500',
      textClass: 'text-slate-950',
      ringColor: '#10b981',
    };
  }
  if (score >= 901) {
    return {
      score,
      piClass: 'S2',
      bgClass: 'bg-blue-600',
      textClass: 'text-white',
      ringColor: '#2563eb',
    };
  }
  if (score >= 801) {
    return {
      score,
      piClass: 'S1',
      bgClass: 'bg-purple-600',
      textClass: 'text-white',
      ringColor: '#a855f7',
    };
  }
  if (score >= 701) {
    return {
      score,
      piClass: 'A',
      bgClass: 'bg-red-600',
      textClass: 'text-white',
      ringColor: '#ef4444',
    };
  }
  if (score >= 601) {
    return {
      score,
      piClass: 'B',
      bgClass: 'bg-orange-500',
      textClass: 'text-slate-950',
      ringColor: '#f97316',
    };
  }
  if (score >= 501) {
    return {
      score,
      piClass: 'C',
      bgClass: 'bg-yellow-400',
      textClass: 'text-slate-950',
      ringColor: '#eab308',
    };
  }
  return {
    score,
    piClass: 'D',
    bgClass: 'bg-sky-500',
    textClass: 'text-slate-950',
    ringColor: '#3b82f6',
  };
}

function formatDrivetrainShort(spec: VehicleSpec): string {
  const dt = (spec.drivetrain || '').toUpperCase();
  if (spec.wheelCount === 2) {
    if (dt.includes('SHAFT')) return 'Shaft RWD';
    if (dt.includes('BELT')) return 'Belt RWD';
    return 'Chain RWD';
  }
  if (dt.includes('AWD') || dt.includes('4WD') || dt.includes('4X4') || dt.includes('QUATTRO')) {
    return 'AWD';
  }
  if (dt.includes('FWD')) return 'FWD';
  return 'RWD';
}

function formatTransmission(spec: VehicleSpec): string {
  const engine = (spec.engineDesc || '').toLowerCase();
  const name = (spec.name || '').toLowerCase();
  if (
    engine.includes('electric') ||
    engine.includes('tri-motor') ||
    engine.includes('quad-motor') ||
    engine.includes('dual-motor') ||
    name.includes('taycan') ||
    name.includes('nevera') ||
    name.includes('plaid') ||
    name.includes('cybertruck') ||
    name.includes('ev')
  ) {
    return name.includes('taycan') ? '2-Speed Direct EV' : 'Single-Speed Direct EV';
  }
  if (spec.wheelCount === 2) {
    if (spec.subVariant === 'cruiser' || name.includes('harley') || name.includes('vespa')) {
      return '5-Speed Sequential';
    }
    return '6-Speed Quick-Shift';
  }
  if (spec.subVariant === 'f1' || spec.subVariant === 'lmp') {
    return '8-Speed Sequential';
  }
  if (spec.category === 'formula_race' || name.includes('gt3') || name.includes('lms') || name.includes('gte')) {
    return '6-Speed Sequential';
  }
  if (
    name.includes('skyline') ||
    name.includes('supra') ||
    name.includes('rx-7') ||
    name.includes('nsx') ||
    name.includes('s2000') ||
    name.includes('f40') ||
    name.includes('countach') ||
    name.includes('miura') ||
    name.includes('carrera gt') ||
    name.includes('mclaren f1') ||
    name.includes('wrx') ||
    name.includes('type r')
  ) {
    return '6-Speed Manual';
  }
  if (spec.category === 'hypercar') {
    if (name.includes('jesko') || name.includes('regera')) return '9-Speed Light-Speed';
    if (name.includes('bugatti') || name.includes('chiron') || name.includes('veyron')) {
      return '7-Speed Dual-Clutch';
    }
    return '7-Speed Dual-Clutch';
  }
  if (spec.category === 'suv_truck') {
    return '8-Speed Automatic';
  }
  return spec.specs.hp >= 520 ? '8-Speed Dual-Clutch' : '7-Speed Dual-Clutch';
}

function getMakeMonogram(make: string): string {
  const clean = (make || 'AUTO').trim();
  const parts = clean.split(/[\s-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getMakeAccent(make: string): string {
  const key = make.toLowerCase();
  if (key.includes('ferrari') || key.includes('ducati') || key.includes('alfa')) return '#dc2626';
  if (key.includes('lamborghini') || key.includes('lotus') || key.includes('renault')) return '#eab308';
  if (key.includes('bugatti') || key.includes('bmw') || key.includes('subaru') || key.includes('ford')) return '#2563eb';
  if (key.includes('mclaren') || key.includes('ktm')) return '#f97316';
  if (key.includes('aston') || key.includes('kawasaki') || key.includes('bentley')) return '#10b981';
  if (key.includes('porsche') || key.includes('mercedes') || key.includes('audi') || key.includes('pagani')) return '#94a3b8';
  if (key.includes('nissan') || key.includes('toyota') || key.includes('honda') || key.includes('mazda')) return '#ef4444';
  if (key.includes('koenigsegg') || key.includes('rimac')) return '#06b6d4';
  return '#ec4899';
}

function getSwatchStyle(paint: OfficialPaintOption): React.CSSProperties {
  if (paint.finish === 'Exposed Carbon') {
    return {
      backgroundColor: paint.hex,
      backgroundImage:
        'repeating-linear-gradient(45deg, rgba(255,255,255,0.2) 0px, rgba(255,255,255,0.2) 2px, transparent 2px, transparent 5px)',
    };
  }
  if (paint.finish === 'Pearl') {
    const sheen = paint.clearcoatHex || '#ffffff';
    return {
      backgroundColor: paint.hex,
      backgroundImage: `radial-gradient(circle at 30% 26%, ${sheen}99 0%, transparent 62%)`,
    };
  }
  if (paint.finish === 'Metallic') {
    return {
      backgroundColor: paint.hex,
      backgroundImage:
        'linear-gradient(135deg, rgba(255,255,255,0.36) 0%, transparent 45%, rgba(0,0,0,0.28) 100%)',
    };
  }
  return { backgroundColor: paint.hex };
}

/**
 * Stylized crisp manufacturer emblem crest for the Forza Left Inspector & Jump-to-Manufacturer modal.
 */
const ManufacturerCrest: React.FC<{ make: string; size?: 'sm' | 'lg' }> = ({ make, size = 'lg' }) => {
  const accent = getMakeAccent(make);
  const mono = getMakeMonogram(make);
  const dim = size === 'lg' ? 'w-14 h-14' : 'w-9 h-9';
  const textSz = size === 'lg' ? 'text-lg' : 'text-xs';

  return (
    <div
      className={`${dim} relative shrink-0 flex items-center justify-center select-none`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" className="w-full h-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]">
        <defs>
          <linearGradient id={`crest-bg-${mono}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#090d16" />
          </linearGradient>
        </defs>
        <path
          d="M32 4 L56 12 L52 40 C50 51 42 57 32 61 C22 57 14 51 12 40 L8 12 Z"
          fill={`url(#crest-bg-${mono})`}
          stroke={accent}
          strokeWidth="2.4"
        />
        <path
          d="M32 9 L50 15.5 L47 38.5 C45.5 47 39.5 52 32 55.5 C24.5 52 18.5 47 17 38.5 L14 15.5 Z"
          fill="none"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="1"
        />
      </svg>
      <span
        className={`absolute font-display font-black tracking-tighter text-white ${textSz}`}
        style={{ textShadow: `0 0 12px ${accent}99` }}
      >
        {mono}
      </span>
    </div>
  );
};

/**
 * High-contrast Forza white-studio silhouette SVG fallback rendered inside white vehicle cards
 * whenever an offscreen WebGL snapshot has not yet been captured for that vehicle.
 */
const ForzaStudioCardSilhouette: React.FC<{
  archetype: BodyArchetype;
  paintHex: string;
  subVariant: string;
}> = ({ archetype, paintHex, subVariant }) => {
  const isF1 = subVariant === 'f1' || subVariant === 'lmp';
  const gradId = `fh-body-${archetype}-${paintHex.replace('#', '')}`;

  return (
    <div
      className="relative w-full h-full overflow-hidden flex items-center justify-center select-none"
      style={{
        background:
          'linear-gradient(180deg, #f8fafc 0%, #eef2f6 58%, #e2e8f0 100%)',
      }}
    >
      {/* Subtle studio sweep horizon line */}
      <div
        className="absolute inset-x-0 bottom-[22%] h-px opacity-70"
        style={{
          background: 'linear-gradient(90deg, transparent, #cbd5e1 25%, #cbd5e1 75%, transparent)',
        }}
      />

      <svg
        viewBox="0 0 320 140"
        className="w-[88%] h-auto drop-shadow-[0_8px_12px_rgba(15,23,42,0.22)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={paintHex} stopOpacity="1" />
            <stop offset="58%" stopColor={paintHex} stopOpacity="0.92" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0.88" />
          </linearGradient>
          <linearGradient id="fh-glass" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.72" />
            <stop offset="45%" stopColor="#1e293b" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0.96" />
          </linearGradient>
        </defs>

        {/* Ground Contact Shadow */}
        <ellipse cx="160" cy="112" rx="116" ry="8" fill="rgba(15,23,42,0.26)" />

        {archetype === 'sport_bike' || archetype === 'cruiser_retro_bike' ? (
          <g>
            <circle cx="92" cy="94" r="22" fill="#0f172a" stroke="#334155" strokeWidth="4" />
            <circle cx="92" cy="94" r="11" fill="#e2e8f0" stroke="#64748b" strokeWidth="2" />
            <circle cx="232" cy="94" r="22" fill="#0f172a" stroke="#334155" strokeWidth="4" />
            <circle cx="232" cy="94" r="11" fill="#e2e8f0" stroke="#64748b" strokeWidth="2" />
            <path d="M92 94 L152 84 L198 54 L232 94" stroke="#475569" strokeWidth="4" fill="none" strokeLinecap="round" />
            <path
              d={
                archetype === 'sport_bike'
                  ? 'M78 66 L128 60 L166 44 L218 46 L248 64 L222 80 L146 84 L112 72 Z'
                  : 'M86 68 L138 68 L168 48 L212 52 L226 68 L194 84 L132 86 Z'
              }
              fill={`url(#${gradId})`}
              stroke="rgba(15,23,42,0.35)"
              strokeWidth="1.2"
            />
            <path d="M196 46 L216 32 L236 48 Z" fill="url(#fh-glass)" />
          </g>
        ) : archetype === 'suv_truck' ? (
          <g>
            <path
              d="M36 92 L40 62 L76 58 L98 34 L212 34 L242 58 L280 64 L286 92 Z"
              fill={`url(#${gradId})`}
              stroke="rgba(15,23,42,0.35)"
              strokeWidth="1.2"
            />
            <path d="M98 56 L112 39 L204 39 L228 56 Z" fill="url(#fh-glass)" />
            <circle cx="88" cy="94" r="20" fill="#0f172a" stroke="#334155" strokeWidth="4" />
            <circle cx="88" cy="94" r="10" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
            <circle cx="234" cy="94" r="20" fill="#0f172a" stroke="#334155" strokeWidth="4" />
            <circle cx="234" cy="94" r="10" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
          </g>
        ) : isF1 || archetype === 'formula_race' ? (
          <g>
            <path d="M36 48 L62 48 L66 76 L54 76 L50 56 L36 56 Z" fill={paintHex} stroke="rgba(15,23,42,0.35)" strokeWidth="1" />
            <path
              d="M48 92 L58 66 L124 58 L156 46 L204 60 L276 74 L288 92 Z"
              fill={`url(#${gradId})`}
              stroke="rgba(15,23,42,0.35)"
              strokeWidth="1.2"
            />
            <path d="M132 58 L156 49 L188 58 Z" fill="url(#fh-glass)" />
            <circle cx="86" cy="92" r="20" fill="#0f172a" stroke="#334155" strokeWidth="4.5" />
            <circle cx="86" cy="92" r="9" fill="#1e293b" stroke="#f97316" strokeWidth="2" />
            <circle cx="240" cy="94" r="18" fill="#0f172a" stroke="#334155" strokeWidth="4.5" />
            <circle cx="240" cy="94" r="8" fill="#1e293b" stroke="#f97316" strokeWidth="2" />
          </g>
        ) : archetype === 'sedan_coupe' ? (
          <g>
            <path
              d="M34 94 L42 68 L84 62 L124 40 L202 42 L240 62 L282 70 L288 94 Z"
              fill={`url(#${gradId})`}
              stroke="rgba(15,23,42,0.35)"
              strokeWidth="1.2"
            />
            <path d="M104 61 L130 45 L196 46 L228 62 Z" fill="url(#fh-glass)" />
            <circle cx="88" cy="95" r="18" fill="#0f172a" stroke="#334155" strokeWidth="4" />
            <circle cx="88" cy="95" r="9" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
            <circle cx="234" cy="95" r="18" fill="#0f172a" stroke="#334155" strokeWidth="4" />
            <circle cx="234" cy="95" r="9" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
          </g>
        ) : (
          <g>
            <path
              d="M30 94 L42 64 L96 56 L142 38 L208 42 L252 62 L288 74 L290 94 Z"
              fill={`url(#${gradId})`}
              stroke="rgba(15,23,42,0.35)"
              strokeWidth="1.2"
            />
            <path d="M114 57 L146 43 L198 46 L236 62 Z" fill="url(#fh-glass)" />
            <path d="M126 78 L178 68 L170 84 Z" fill="rgba(15,23,42,0.48)" />
            <circle cx="86" cy="95" r="18" fill="#0f172a" stroke="#334155" strokeWidth="4" />
            <circle cx="86" cy="95" r="9" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
            <circle cx="236" cy="95" r="18" fill="#0f172a" stroke="#334155" strokeWidth="4" />
            <circle cx="236" cy="95" r="9" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
          </g>
        )}
      </svg>
    </div>
  );
};

interface GarageModalProps {
  open: boolean;
  catalog: VehicleSpec[];
  activeVehicle: VehicleSpec;
  activePaintIndex: number;
  paintIndexByVehicle: Record<string, number>;
  variantsByVehicle: Record<string, GlbVariant[]>;
  thumbnailsByVehicle: Record<string, StoredVehicleThumbnail>;
  favoriteIds: string[];
  onClose: () => void;
  onToggleFavorite: (vehicleId: string) => void;
  onSelectVehiclePaint: (vehicleId: string, paintIdx: number) => void;
  onSelectAndEnterShowroom: (spec: VehicleSpec, paintIdx?: number) => void;
  onDriveNow: (spec: VehicleSpec, paintIdx?: number) => void;
  onAttachGlbForVehicle: (spec: VehicleSpec) => void;
}

const FILTER_PILLS: Array<{ id: GarageCategoryFilter; label: string }> = [
  { id: 'all', label: 'All Vehicles' },
  { id: 'glb_loaded', label: 'Real .glb Only' },
  { id: 'favorites', label: 'Favorites ★' },
  { id: 'hypercar', label: 'Supercars' },
  { id: 'sports_sedan', label: 'Cars & Sedans' },
  { id: 'suv_truck', label: 'SUVs & Trucks' },
  { id: 'formula_race', label: 'Race Cars' },
  { id: 'motorcycle', label: 'Motorcycles' },
];

const SORT_OPTIONS: Array<{ id: GarageSortKey; label: string }> = [
  { id: 'make', label: 'Manufacturer' },
  { id: 'speed', label: 'Top Speed' },
  { id: 'hp', label: 'Power' },
  { id: 'accel', label: '0–100 km/h' },
];

const QUICK_FILTER_CYCLE: GarageCategoryFilter[] = ['all', 'glb_loaded', 'favorites'];

export const GarageModal: React.FC<GarageModalProps> = ({
  open,
  catalog,
  activeVehicle,
  activePaintIndex,
  paintIndexByVehicle,
  variantsByVehicle,
  thumbnailsByVehicle,
  favoriteIds,
  onClose,
  onToggleFavorite,
  onSelectVehiclePaint,
  onSelectAndEnterShowroom,
  onDriveNow,
  onAttachGlbForVehicle,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<GarageCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<GarageSortKey>('make');
  const [inspectedId, setInspectedId] = useState<string>(activeVehicle.id);
  const [activeBrandTab, setActiveBrandTab] = useState<string>('CURRENT_CAR');
  const [jumpModalOpen, setJumpModalOpen] = useState<boolean>(false);

  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const brandTabStripRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const tabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (open) {
      setInspectedId(activeVehicle.id);
      setActiveBrandTab('CURRENT_CAR');
      setJumpModalOpen(false);
    }
  }, [open, activeVehicle.id]);

  // Keyboard shortcuts: Esc closes Jump Modal or Garage; J opens Jump-to-Manufacturer
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (e.key === 'Escape') {
        e.preventDefault();
        if (jumpModalOpen) {
          setJumpModalOpen(false);
        } else {
          onClose();
        }
        return;
      }

      if (isInput) return;

      if (e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setJumpModalOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSortBy((prev) => {
          const idx = SORT_OPTIONS.findIndex((o) => o.id === prev);
          return SORT_OPTIONS[(idx + 1) % SORT_OPTIONS.length].id;
        });
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setCategoryFilter((prev) => {
          const idx = QUICK_FILTER_CYCLE.indexOf(prev);
          return QUICK_FILTER_CYCLE[(idx + 1) % QUICK_FILTER_CYCLE.length];
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, jumpModalOpen, onClose]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const piMap = useMemo(() => {
    const map = new Map<string, ForzaPIResult>();
    for (const v of catalog) {
      map.set(v.id, calculateForzaPI(v));
    }
    return map;
  }, [catalog]);

  const totalGlbLoaded = useMemo(() => {
    let count = 0;
    for (const v of catalog) {
      if ((variantsByVehicle[v.id]?.length || 0) > 0) count++;
    }
    return count;
  }, [catalog, variantsByVehicle]);

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = catalog.filter((v) => {
      if (categoryFilter === 'favorites' && !favoriteSet.has(v.id)) return false;
      if (categoryFilter === 'glb_loaded' && (variantsByVehicle[v.id]?.length || 0) === 0) {
        return false;
      }
      if (
        categoryFilter !== 'all' &&
        categoryFilter !== 'favorites' &&
        categoryFilter !== 'glb_loaded' &&
        v.category !== categoryFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${v.name} ${v.make} ${v.categoryLabel} ${v.engineDesc} ${v.drivetrain}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'speed') {
        if (b.specs.topSpeedMph !== a.specs.topSpeedMph) {
          return b.specs.topSpeedMph - a.specs.topSpeedMph;
        }
        return b.specs.hp - a.specs.hp;
      }
      if (sortBy === 'hp') {
        if (b.specs.hp !== a.specs.hp) return b.specs.hp - a.specs.hp;
        return b.specs.topSpeedMph - a.specs.topSpeedMph;
      }
      if (sortBy === 'accel') {
        if (a.specs.zeroToSixty !== b.specs.zeroToSixty) {
          return a.specs.zeroToSixty - b.specs.zeroToSixty;
        }
        return b.specs.hp - a.specs.hp;
      }
      const mc = (a.make || 'ZZZ').localeCompare(b.make || 'ZZZ');
      return mc !== 0 ? mc : a.name.localeCompare(b.name);
    });

    return list;
  }, [catalog, categoryFilter, searchQuery, sortBy, favoriteSet, variantsByVehicle]);

  // Alphabetical manufacturer sections built from filtered vehicles
  const manufacturerSections = useMemo(() => {
    const map = new Map<string, VehicleSpec[]>();
    for (const v of filteredVehicles) {
      const make = v.make || 'Custom';
      const arr = map.get(make);
      if (arr) arr.push(v);
      else map.set(make, [v]);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([make, vehicles]) => ({
        make,
        vehicles: [...vehicles].sort((x, y) => x.name.localeCompare(y.name)),
      }));
  }, [filteredVehicles]);

  // Full alphabetical list of manufacturers across entire catalog for the A-Z Jump Modal
  const allCatalogManufacturers = useMemo(() => {
    const counts = new Map<string, { total: number; glb: number }>();
    for (const v of catalog) {
      const make = v.make || 'Custom';
      const cur = counts.get(make) || { total: 0, glb: 0 };
      cur.total++;
      if ((variantsByVehicle[v.id]?.length || 0) > 0) cur.glb++;
      counts.set(make, cur);
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([make, stats]) => ({ make, ...stats }));
  }, [catalog, variantsByVehicle]);

  const inspectedVehicle = useMemo(() => {
    const found = catalog.find((v) => v.id === inspectedId);
    if (found) return found;
    return filteredVehicles[0] || activeVehicle;
  }, [catalog, inspectedId, filteredVehicles, activeVehicle]);

  const scrollTabIntoView = useCallback((tabKey: string) => {
    const btn = tabButtonRefs.current[tabKey];
    if (btn && brandTabStripRef.current) {
      btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, []);

  const jumpToSection = useCallback(
    (sectionKey: string) => {
      // Ensure manufacturer grouping is active when jumping to a brand
      if (sortBy !== 'make') {
        setSortBy('make');
      }
      setActiveBrandTab(sectionKey);
      scrollTabIntoView(sectionKey);

      if (sectionKey === 'CURRENT_CAR') {
        setInspectedId(activeVehicle.id);
      } else {
        const sec = manufacturerSections.find((s) => s.make === sectionKey);
        if (sec && sec.vehicles.length > 0) {
          setInspectedId(sec.vehicles[0].id);
        }
      }

      // Defer one frame if sortBy just switched from flat grid to manufacturer sections
      requestAnimationFrame(() => {
        const container = gridScrollRef.current;
        const el = sectionRefs.current[sectionKey];
        if (container && el) {
          const top = el.offsetTop - 12;
          container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        }
      });
    },
    [sortBy, activeVehicle.id, manufacturerSections, scrollTabIntoView]
  );

  // Sync top horizontal brand tab strip automatically while scrolling the right grid
  const handleGridScroll = useCallback(() => {
    if (sortBy !== 'make') return;
    const container = gridScrollRef.current;
    if (!container) return;
    const scrollTop = container.scrollTop + 42;

    let currentKey = 'CURRENT_CAR';
    const currentEl = sectionRefs.current['CURRENT_CAR'];
    if (currentEl && scrollTop >= currentEl.offsetTop) {
      currentKey = 'CURRENT_CAR';
    }
    for (const sec of manufacturerSections) {
      const el = sectionRefs.current[sec.make];
      if (el && scrollTop >= el.offsetTop - 16) {
        currentKey = sec.make;
      }
    }
    if (currentKey !== activeBrandTab) {
      setActiveBrandTab(currentKey);
      scrollTabIntoView(currentKey);
    }
  }, [sortBy, manufacturerSections, activeBrandTab, scrollTabIntoView]);

  if (!open) return null;

  const getPaintIdxFor = (v: VehicleSpec): number => {
    const stored =
      v.id === activeVehicle.id ? activePaintIndex : paintIndexByVehicle[v.id] ?? 0;
    return Math.max(0, Math.min(Math.max(0, v.paints.length - 1), stored));
  };

  const inspectedPaintIdx = getPaintIdxFor(inspectedVehicle);
  const inspectedPaint = inspectedVehicle.paints[inspectedPaintIdx] || inspectedVehicle.paints[0];
  const inspectedPi = piMap.get(inspectedVehicle.id) || calculateForzaPI(inspectedVehicle);
  const inspectedVariants = variantsByVehicle[inspectedVehicle.id] || [];
  const inspectedTopKmh = Math.round(inspectedVehicle.specs.topSpeedMph * 1.60934);
  const inspectedWeightKg = Math.round(inspectedVehicle.specs.weightLbs * 0.453592);
  const inspectedFav = favoriteSet.has(inspectedVehicle.id);
  const inspectedDrivetrain = formatDrivetrainShort(inspectedVehicle);
  const inspectedTransmission = formatTransmission(inspectedVehicle);

  const renderForzaCard = (v: VehicleSpec, cardKeyPrefix = '') => {
    const pi = piMap.get(v.id) || calculateForzaPI(v);
    const isSelectedInShowroom = v.id === activeVehicle.id;
    const isInspected = v.id === inspectedVehicle.id;
    const isFav = favoriteSet.has(v.id);
    const variants = variantsByVehicle[v.id] || [];
    const glbCount = variants.length;
    const pIdx = getPaintIdxFor(v);
    const activePaint = v.paints[pIdx] || v.paints[0];
    const paintHex = activePaint?.hex || '#38bdf8';
    const thumb = thumbnailsByVehicle[v.id];
    const drivetrain = formatDrivetrainShort(v);
    const topKmh = Math.round(v.specs.topSpeedMph * 1.60934);

    return (
      <div
        key={`${cardKeyPrefix}${v.id}`}
        role="button"
        tabIndex={0}
        onMouseEnter={() => setInspectedId(v.id)}
        onFocus={() => setInspectedId(v.id)}
        onClick={() => setInspectedId(v.id)}
        onDoubleClick={() => onSelectAndEnterShowroom(v, pIdx)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectAndEnterShowroom(v, pIdx);
          }
        }}
        className={`group relative bg-white text-slate-950 rounded-md overflow-hidden shadow-lg text-left transition-all duration-150 cursor-pointer flex flex-col focus:outline-none ${
          isInspected
            ? 'ring-[3px] ring-[#ec4899] shadow-[0_14px_30px_rgba(236,72,153,0.28)] -translate-y-0.5'
            : isSelectedInShowroom
              ? 'ring-2 ring-amber-400 shadow-[0_8px_22px_rgba(251,191,36,0.22)]'
              : 'ring-1 ring-white/15 hover:ring-2 hover:ring-white/75'
        }`}
      >
        {/* Card Header: Bold Uppercase Model Name & Manufacturer + Favorite Star */}
        <div className="px-3 pt-2.5 pb-1.5 flex items-start justify-between gap-2 bg-white border-b border-slate-200/80">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 truncate">
              {v.make}
            </div>
            <div className="font-display font-black uppercase text-[13px] text-slate-950 leading-tight truncate mt-0.5">
              {v.name}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(v.id);
            }}
            aria-label={isFav ? `Remove ${v.name} from favorites` : `Add ${v.name} to favorites`}
            aria-pressed={isFav}
            className={`w-6 h-6 rounded flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isFav
                ? 'bg-amber-100 text-amber-500'
                : 'text-slate-300 hover:text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400 text-amber-500' : ''}`} />
          </button>
        </div>

        {/* Card Center: Angled 3/4 Studio Preview */}
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100">
          {thumb?.dataUrl ? (
            <>
              <img
                src={thumb.dataUrl}
                alt={`${v.name} studio preview`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
              />
              {/* Subtle OEM Paint Accent Bar */}
              <div
                className="absolute inset-x-0 bottom-0 h-[3px]"
                style={{ backgroundColor: paintHex }}
              />
            </>
          ) : (
            <ForzaStudioCardSilhouette
              archetype={v.bodyArchetype}
              paintHex={paintHex}
              subVariant={v.subVariant}
            />
          )}

          {/* Active Showroom Tag */}
          {isSelectedInShowroom && (
            <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded-sm bg-[#ec4899] text-white text-[9px] font-black uppercase tracking-wider shadow">
              Current Car
            </div>
          )}

          {/* Quick Drive Hover Overlay Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDriveNow(v, pIdx);
            }}
            title={`Drive ${v.name} now`}
            aria-label={`Drive ${v.name}`}
            className="absolute bottom-2 right-2 w-7 h-7 rounded-md bg-slate-950/85 hover:bg-[#ec4899] text-white flex items-center justify-center shadow-md opacity-90 group-hover:opacity-100 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          </button>
        </div>

        {/* Card Footer: Drivetrain + GLB Badge on Left | Key Factual Specs + PI Class Tag on Right */}
        <div className="px-2.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 min-w-0">
            <span className="px-1.5 py-0.5 rounded-sm bg-slate-900 text-white text-[10px] font-mono-num font-bold tracking-tight shrink-0">
              {drivetrain}
            </span>
            {glbCount > 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAttachGlbForVehicle(v);
                }}
                title={`${glbCount} real .glb 3D model${glbCount === 1 ? '' : 's'} attached`}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-mono-num font-bold shrink-0 transition-colors cursor-pointer"
              >
                <Box className="w-2.5 h-2.5 shrink-0" />
                <span>GLB</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAttachGlbForVehicle(v);
                }}
                title="Attach a local or Sketchfab .glb 3D model"
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-slate-200 hover:bg-slate-300 text-slate-700 text-[10px] font-semibold shrink-0 transition-colors cursor-pointer"
              >
                <span>+ .glb</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono-num tabular-nums text-[10px] font-bold text-slate-800 whitespace-nowrap">
              {v.specs.hp} HP <span className="text-slate-400">•</span> {topKmh} km/h
            </span>
            <span
              className={`px-1.5 py-0.5 rounded-sm font-mono-num text-[10px] font-black leading-none ${pi.bgClass} ${pi.textClass}`}
              title={`Performance Class ${pi.piClass} (${pi.score})`}
            >
              {pi.piClass}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#080b12]/94 backdrop-blur-xl text-slate-100 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="My Cars Garage"
    >
      {/* 1. TOP HEADER BAR: Yellow MY CARS Badge + Filter Pills + Right Telemetry Counters & Close */}
      <header className="shrink-0 bg-[#0c101a]/95 border-b border-white/10 px-4 sm:px-6 pt-3 pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Yellow MY CARS Forza Badge + Quick Search */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="px-3.5 py-1.5 bg-amber-400 text-slate-950 font-display font-black text-base sm:text-lg tracking-wider uppercase -skew-x-6 shadow-[0_4px_16px_rgba(251,191,36,0.3)] shrink-0">
              <span className="inline-block skew-x-6">MY CARS</span>
            </div>

            <div className="relative w-44 sm:w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search make, model, engine..."
                aria-label="Search garage vehicles"
                className="w-full h-8 pl-8 pr-7 rounded-sm bg-white/[0.07] border border-white/12 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400/80"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right: TOTAL VEHICLES + REAL .GLB LOADED + CLOSE (ESC) */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="hidden sm:flex items-center gap-2 px-3 h-8 bg-white/[0.06] border border-white/10 rounded-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                TOTAL VEHICLES
              </span>
              <span className="font-mono-num tabular-nums text-xs font-black text-white">
                {catalog.length}
              </span>
            </div>

            <div className="hidden md:flex items-center gap-2 px-3 h-8 bg-emerald-500/12 border border-emerald-400/35 rounded-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                REAL .GLB LOADED
              </span>
              <span className="font-mono-num tabular-nums text-xs font-black text-emerald-200">
                {totalGlbLoaded}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close My Cars Garage"
              className="h-8 px-3 rounded-sm bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold uppercase tracking-wider text-white flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>CLOSE</span>
              <span className="px-1 py-0.5 rounded-sm bg-white/15 text-[9px] font-mono-num text-slate-200">
                ESC
              </span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Active Filter Row */}
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {FILTER_PILLS.map((pill) => {
            const active = categoryFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setCategoryFilter(pill.id)}
                className={`h-7 px-2.5 rounded-sm text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/[0.06] text-slate-300 hover:bg-white/12 hover:text-white'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* 2. TOP HORIZONTAL MANUFACTURER TAB STRIP */}
      <nav
        aria-label="Manufacturer jump tabs"
        className="shrink-0 bg-[#101522] border-b border-white/10 px-4 sm:px-6"
      >
        <div
          ref={brandTabStripRef}
          className="flex items-center gap-1 overflow-x-auto no-scrollbar py-2"
        >
          <button
            ref={(el) => {
              tabButtonRefs.current['CURRENT_CAR'] = el;
            }}
            type="button"
            onClick={() => jumpToSection('CURRENT_CAR')}
            className={`px-3.5 h-8 rounded-sm text-[11px] font-black uppercase tracking-wider whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              activeBrandTab === 'CURRENT_CAR'
                ? 'bg-[#ec4899] text-white shadow-[0_4px_14px_rgba(236,72,153,0.45)]'
                : 'bg-[#ec4899]/20 text-pink-200 hover:bg-[#ec4899]/40 border border-[#ec4899]/45'
            }`}
          >
            CURRENT CAR
          </button>

          <div className="w-px h-5 bg-white/15 mx-1 shrink-0" aria-hidden="true" />

          {manufacturerSections.map((sec) => {
            const isActive = sortBy === 'make' && activeBrandTab === sec.make;
            return (
              <button
                key={sec.make}
                ref={(el) => {
                  tabButtonRefs.current[sec.make] = el;
                }}
                type="button"
                onClick={() => jumpToSection(sec.make)}
                className={`px-3 h-8 rounded-sm text-[11px] font-extrabold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-white text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <span>{sec.make}</span>
                <span
                  className={`font-mono-num text-[10px] ${
                    isActive ? 'text-slate-600' : 'text-slate-500'
                  }`}
                >
                  {sec.vehicles.length}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* 3. AUTHENTIC FORZA SPLIT-SCREEN BODY: LEFT TECHNICAL INSPECTOR + RIGHT MANUFACTURER CARD GRID */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* LEFT-SIDE MANUFACTURER & TECHNICAL SPEC INSPECTOR */}
        <aside className="hidden lg:flex w-[320px] xl:w-[360px] shrink-0 border-r border-white/10 bg-[#0b0f19]/96 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
            {/* Manufacturer Crest + Bold Uppercase Brand Title */}
            <div className="flex items-center gap-3.5">
              <ManufacturerCrest make={inspectedVehicle.make} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-400">
                  MANUFACTURER
                </div>
                <h2 className="font-display font-black uppercase text-2xl text-white tracking-tight leading-none truncate mt-0.5">
                  {inspectedVehicle.make}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onToggleFavorite(inspectedVehicle.id)}
                aria-label={inspectedFav ? 'Remove from favorites' : 'Add to favorites'}
                className={`w-9 h-9 rounded-sm flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                  inspectedFav
                    ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                    : 'bg-white/[0.05] border-white/12 text-slate-400 hover:text-white'
                }`}
              >
                <Star className={`w-4 h-4 ${inspectedFav ? 'fill-amber-300' : ''}`} />
              </button>
            </div>

            {/* Active Vehicle Model Title */}
            <div>
              <h3 className="font-display font-bold text-lg text-white leading-snug">
                {inspectedVehicle.name}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed mt-1">
                {inspectedVehicle.tagline}
              </p>
            </div>

            {/* Clean Category & Drivetrain Banner (NO rarity banner, NO 1-10 ratings) */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-sm bg-white/[0.06] border-l-4 border-[#ec4899]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-black uppercase tracking-[0.14em] text-white truncate">
                  {inspectedVehicle.categoryLabel}
                </span>
                <span className="text-slate-500">•</span>
                <span className="font-mono-num text-[11px] font-bold text-amber-300 shrink-0">
                  {inspectedDrivetrain}
                </span>
              </div>
              <div className="flex items-stretch rounded-sm overflow-hidden font-mono-num text-[11px] font-black shrink-0">
                <span className={`px-1.5 py-0.5 ${inspectedPi.bgClass} ${inspectedPi.textClass}`}>
                  {inspectedPi.piClass}
                </span>
                <span className="px-1.5 py-0.5 bg-white text-slate-950">
                  {inspectedPi.score}
                </span>
              </div>
            </div>

            {/* Real-World Technical Spec Table (Factual Figures Only) */}
            <div className="rounded-sm border border-white/10 bg-[#0e1422] overflow-hidden">
              <div className="px-3 py-1.5 bg-white/[0.05] border-b border-white/10 text-[10px] font-black uppercase tracking-[0.16em] text-slate-300">
                TECHNICAL SPECIFICATIONS
              </div>
              <dl className="divide-y divide-white/[0.07] text-xs">
                <div className="px-3 py-2 flex items-center justify-between gap-3">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    POWER
                  </dt>
                  <dd className="font-mono-num tabular-nums font-bold text-white">
                    {inspectedVehicle.specs.hp.toLocaleString()} HP
                  </dd>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-3">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    0–100 KM/H
                  </dt>
                  <dd className="font-mono-num tabular-nums font-bold text-amber-300">
                    {inspectedVehicle.specs.zeroToSixty.toFixed(1)}s
                  </dd>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-3">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    TOP SPEED
                  </dt>
                  <dd className="font-mono-num tabular-nums font-bold text-white">
                    {inspectedTopKmh} km/h
                  </dd>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-3">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    WEIGHT
                  </dt>
                  <dd className="font-mono-num tabular-nums font-bold text-white">
                    {inspectedWeightKg.toLocaleString()} kg
                  </dd>
                </div>
                <div className="px-3 py-2 flex items-baseline justify-between gap-3">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                    ENGINE
                  </dt>
                  <dd className="font-medium text-slate-100 text-right leading-snug">
                    {inspectedVehicle.engineDesc}
                  </dd>
                </div>
                <div className="px-3 py-2 flex items-baseline justify-between gap-3">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                    TRANSMISSION
                  </dt>
                  <dd className="font-medium text-slate-100 text-right leading-snug">
                    {inspectedTransmission}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Interactive OEM Paint Swatches */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-300">
                  OEM FACTORY PAINT
                </span>
                {inspectedPaint && (
                  <span className="text-[11px] text-slate-400 truncate max-w-[170px]">
                    {inspectedPaint.name}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {inspectedVehicle.paints.map((paint, idx) => {
                  const selected = idx === inspectedPaintIdx;
                  return (
                    <button
                      key={`${inspectedVehicle.id}-paint-${paint.paintCode}-${idx}`}
                      type="button"
                      onClick={() => onSelectVehiclePaint(inspectedVehicle.id, idx)}
                      title={`${paint.name} (${paint.paintCode} • ${paint.finish})`}
                      aria-label={`Select paint ${paint.name}`}
                      className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform cursor-pointer ${
                        selected
                          ? 'border-[#ec4899] scale-110 shadow-[0_0_0_2px_rgba(236,72,153,0.35)]'
                          : 'border-white/25 hover:scale-105'
                      }`}
                      style={getSwatchStyle(paint)}
                    >
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />
                      )}
                    </button>
                  );
                })}
              </div>
              {inspectedPaint && (
                <div className="mt-1.5 text-[10px] text-slate-400 font-mono-num">
                  {inspectedPaint.paintCode} • {inspectedPaint.finish}
                </div>
              )}
            </div>

            {/* .glb 3D Model Status */}
            <div className="rounded-sm bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Box
                    className={`w-3.5 h-3.5 shrink-0 ${
                      inspectedVariants.length > 0 ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">
                    {inspectedVariants.length > 0
                      ? `${inspectedVariants.length} .glb Ready`
                      : 'No .glb Attached'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  {inspectedVariants.length > 0
                    ? inspectedVariants.map((v) => v.label).join(' • ')
                    : 'Attach local .glb or import via Sketchfab'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onAttachGlbForVehicle(inspectedVehicle)}
                className="px-2.5 h-8 rounded-sm bg-emerald-500/18 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[11px] font-bold shrink-0 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                <span>+ Attach .glb</span>
              </button>
            </div>
          </div>

          {/* Primary Action Buttons */}
          <div className="shrink-0 p-4 border-t border-white/10 bg-[#080c14] flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onSelectAndEnterShowroom(inspectedVehicle, inspectedPaintIdx)}
              className="w-full h-11 rounded-sm bg-[#ec4899] hover:bg-[#f43f97] text-white font-display font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-lg shadow-pink-500/20"
            >
              <Gauge className="w-4 h-4" />
              <span>Select Vehicle (Showroom)</span>
            </button>
            <button
              type="button"
              onClick={() => onDriveNow(inspectedVehicle, inspectedPaintIdx)}
              className="w-full h-10 rounded-sm bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Drive Now</span>
            </button>
          </div>
        </aside>

        {/* RIGHT MANUFACTURER-GROUPED WHITE VEHICLE CARD GRID */}
        <main
          ref={gridScrollRef}
          onScroll={handleGridScroll}
          className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 bg-gradient-to-b from-[#0d1322]/65 to-[#070a12]/90"
        >
          {filteredVehicles.length === 0 ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-6">
              <div className="text-base font-bold uppercase tracking-wide text-white">
                No Vehicles Match Your Filter
              </div>
              <p className="text-xs text-slate-400 mt-1.5 max-w-sm">
                Switch back to All Vehicles or clear your search query to browse the full garage.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all');
                  setSearchQuery('');
                }}
                className="mt-4 px-4 py-2 rounded-sm bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : sortBy === 'make' ? (
            <div className="space-y-7 pb-6">
              {/* CURRENT CAR Section */}
              <section
                ref={(el) => {
                  sectionRefs.current['CURRENT_CAR'] = el;
                }}
              >
                <div className="flex items-center gap-3 mb-3">
                  <span className="px-2.5 py-1 bg-[#ec4899] text-white font-display font-black text-xs uppercase tracking-widest rounded-sm">
                    CURRENT CAR
                  </span>
                  <div className="h-px flex-1 bg-gradient-to-r from-[#ec4899]/60 to-transparent" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5">
                  {renderForzaCard(activeVehicle, 'current-')}
                </div>
              </section>

              {/* ALPHABETICAL MANUFACTURER SECTIONS */}
              {manufacturerSections.map((sec) => (
                <section
                  key={sec.make}
                  ref={(el) => {
                    sectionRefs.current[sec.make] = el;
                  }}
                >
                  <div className="flex items-center gap-3 mb-3">
                    <h3 className="font-display font-black text-base uppercase tracking-[0.14em] text-white">
                      {sec.make}
                    </h3>
                    <span className="font-mono-num text-[11px] font-bold text-slate-400">
                      {sec.vehicles.length}
                    </span>
                    <div className="h-px flex-1 bg-white/12" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5">
                    {sec.vehicles.map((v) => renderForzaCard(v))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            /* Flat sorted view when Sort By is Top Speed, Power, or 0-100 */
            <div className="space-y-4 pb-6">
              <div className="flex items-center gap-3">
                <span className="px-2.5 py-1 bg-amber-400 text-slate-950 font-display font-black text-xs uppercase tracking-widest rounded-sm">
                  SORTED BY {SORT_OPTIONS.find((s) => s.id === sortBy)?.label}
                </span>
                <span className="font-mono-num text-xs text-slate-400">
                  {filteredVehicles.length} vehicles
                </span>
                <div className="h-px flex-1 bg-white/12" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5">
                {filteredVehicles.map((v) => renderForzaCard(v, 'flat-'))}
              </div>
            </div>
          )}

          {/* Mobile Compact Action Bar when Inspector Sidebar is hidden */}
          <div className="lg:hidden sticky bottom-2 mt-4 p-2.5 rounded-md bg-[#0b0f19]/95 border border-white/15 backdrop-blur-md flex items-center justify-between gap-2 shadow-2xl">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400 truncate">
                {inspectedVehicle.make} • {inspectedDrivetrain}
              </div>
              <div className="text-xs font-black uppercase text-white truncate">
                {inspectedVehicle.name}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onSelectAndEnterShowroom(inspectedVehicle, inspectedPaintIdx)}
                className="px-3 h-8 rounded-sm bg-[#ec4899] text-white text-[11px] font-black uppercase tracking-wider cursor-pointer"
              >
                Showroom
              </button>
              <button
                type="button"
                onClick={() => onDriveNow(inspectedVehicle, inspectedPaintIdx)}
                className="px-3 h-8 rounded-sm bg-amber-400 text-slate-950 text-[11px] font-black uppercase tracking-wider cursor-pointer"
              >
                Drive
              </button>
            </div>
          </div>
        </main>
      </div>

      {/* 4. BOTTOM FORZA SHORTCUT BAR: Jump to Manufacturer | Sort By | Filter */}
      <footer className="shrink-0 bg-[#0a0e18] border-t border-white/10 px-4 sm:px-6 h-12 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 sm:gap-4 overflow-x-auto no-scrollbar">
          {/* Jump to Manufacturer */}
          <button
            type="button"
            onClick={() => setJumpModalOpen(true)}
            className="h-8 px-2.5 rounded-sm bg-white/[0.06] hover:bg-white/14 border border-white/12 text-xs font-bold text-white flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <span className="px-1.5 py-0.5 rounded-sm bg-white text-slate-950 font-mono-num text-[10px] font-black leading-none">
              J
            </span>
            <Grid2x2 className="w-3.5 h-3.5 text-amber-400" />
            <span className="uppercase tracking-wider text-[11px]">Jump to Manufacturer</span>
          </button>

          {/* Sort By */}
          <div className="flex items-center gap-1.5 h-8 px-2.5 rounded-sm bg-white/[0.06] border border-white/12 shrink-0">
            <span className="px-1.5 py-0.5 rounded-sm bg-white text-slate-950 font-mono-num text-[10px] font-black leading-none">
              S
            </span>
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 hidden sm:inline">
              Sort By:
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as GarageSortKey)}
              aria-label="Sort vehicles by"
              className="bg-transparent text-[11px] font-bold uppercase tracking-wider text-white focus:outline-none cursor-pointer"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-[#0e1422] text-white">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Quick Filter */}
          <div className="flex items-center gap-1.5 h-8 px-2.5 rounded-sm bg-white/[0.06] border border-white/12 shrink-0">
            <span className="px-1.5 py-0.5 rounded-sm bg-white text-slate-950 font-mono-num text-[10px] font-black leading-none">
              F
            </span>
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 hidden sm:inline">
              Filter:
            </span>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as GarageCategoryFilter)}
              aria-label="Filter vehicles"
              className="bg-transparent text-[11px] font-bold uppercase tracking-wider text-white focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-[#0e1422] text-white">
                All
              </option>
              <option value="glb_loaded" className="bg-[#0e1422] text-white">
                Real .glb Attached
              </option>
              <option value="favorites" className="bg-[#0e1422] text-white">
                Favorites
              </option>
              <option value="hypercar" className="bg-[#0e1422] text-white">
                Supercars
              </option>
              <option value="sports_sedan" className="bg-[#0e1422] text-white">
                Cars &amp; Sedans
              </option>
              <option value="suv_truck" className="bg-[#0e1422] text-white">
                SUVs &amp; Trucks
              </option>
              <option value="formula_race" className="bg-[#0e1422] text-white">
                Race Cars
              </option>
              <option value="motorcycle" className="bg-[#0e1422] text-white">
                Motorcycles
              </option>
            </select>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-2 text-[11px] text-slate-400 font-mono-num shrink-0">
          <span>Double-click any card to enter Showroom</span>
        </div>
      </footer>

      {/* A-Z JUMP TO MANUFACTURER OVERLAY MODAL */}
      {jumpModalOpen && (
        <div
          className="fixed inset-0 z-60 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setJumpModalOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[82vh] bg-[#0d121f] border border-white/15 rounded-md shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 bg-[#12192b]">
              <div className="flex items-center gap-3">
                <span className="px-2.5 py-1 bg-amber-400 text-slate-950 font-display font-black text-xs uppercase tracking-widest rounded-sm">
                  JUMP TO MANUFACTURER
                </span>
                <span className="text-xs text-slate-400 font-mono-num">
                  {allCatalogManufacturers.length} Manufacturers (A–Z)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setJumpModalOpen(false)}
                className="h-8 px-2.5 rounded-sm bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>ESC</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {allCatalogManufacturers.map(({ make, total, glb }) => (
                <button
                  key={make}
                  type="button"
                  onClick={() => {
                    setCategoryFilter('all');
                    setSearchQuery('');
                    setJumpModalOpen(false);
                    setTimeout(() => jumpToSection(make), 30);
                  }}
                  className="p-2.5 rounded-sm bg-white/[0.04] hover:bg-white/[0.12] border border-white/10 hover:border-[#ec4899] text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <ManufacturerCrest make={make} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="font-display font-black uppercase text-xs text-white truncate">
                      {make}
                    </div>
                    <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
                      {total} {total === 1 ? 'car' : 'cars'}
                      {glb > 0 && <span className="text-emerald-400"> • {glb} .glb</span>}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
