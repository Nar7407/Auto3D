import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Box,
  Check,
  Gauge,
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

export type GarageSortKey = 'pi' | 'hp' | 'speed' | 'make' | 'recent';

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

  // Power-to-weight (HP per metric ton) — capped for motorcycles so bikes slot naturally alongside supercars/hypercars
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

const POPULAR_MAKES_ORDER = [
  'Bugatti',
  'Nissan',
  'Porsche',
  'BMW',
  'Ferrari',
  'Lamborghini',
  'Audi',
  'Mercedes-AMG',
  'Mercedes-Benz',
  'McLaren',
  'Koenigsegg',
  'Aston Martin',
  'Toyota',
  'Ford',
  'Chevrolet',
  'Dodge',
  'Subaru',
  'Honda',
  'Mazda',
  'Ducati',
  'Kawasaki',
  'Yamaha',
  'Suzuki',
  'Harley-Davidson',
];

function getSwatchStyle(paint: OfficialPaintOption): React.CSSProperties {
  if (paint.finish === 'Exposed Carbon') {
    return {
      backgroundColor: paint.hex,
      backgroundImage:
        'repeating-linear-gradient(45deg, rgba(255,255,255,0.18) 0px, rgba(255,255,255,0.18) 2px, transparent 2px, transparent 5px)',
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
 * Clean angled studio silhouette fallback SVG rendered when a vehicle has not yet
 * been opened in the 3D Showroom to capture its offscreen WebGL snapshot.
 */
const StudioSilhouetteFallback: React.FC<{
  archetype: BodyArchetype;
  paintHex: string;
  subVariant: string;
  compact?: boolean;
}> = ({ archetype, paintHex, subVariant, compact }) => {
  const isF1 = subVariant === 'f1' || subVariant === 'lmp';

  return (
    <div
      className="relative w-full h-full overflow-hidden flex items-center justify-center select-none"
      style={{
        background: `radial-gradient(ellipse 85% 68% at 50% 42%, ${paintHex}2b 0%, rgba(15,23,42,0.92) 66%, #070a12 100%)`,
      }}
    >
      {/* Overhead Studio Softbox Light Strip */}
      <div
        className="absolute top-2.5 left-1/2 -translate-x-1/2 w-[56%] h-[3px] rounded-full opacity-55"
        style={{
          background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.75), transparent)',
        }}
      />
      {/* Subtle Studio Turntable Floor Reflection */}
      <div
        className="absolute bottom-2 left-1/2 -translate-x-1/2 w-[82%] h-7 rounded-[100%] opacity-40"
        style={{
          background: `radial-gradient(ellipse at center, ${paintHex}44 0%, rgba(56,189,248,0.08) 55%, transparent 78%)`,
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      />

      <svg
        viewBox="0 0 320 140"
        className={compact ? 'w-[86%] h-auto drop-shadow-[0_10px_14px_rgba(0,0,0,0.85)]' : 'w-[88%] h-auto drop-shadow-[0_14px_20px_rgba(0,0,0,0.9)]'}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`body-${archetype}-${paintHex.replace('#', '')}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={paintHex} stopOpacity="1" />
            <stop offset="52%" stopColor={paintHex} stopOpacity="0.82" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="glass-sheen" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0.52" />
            <stop offset="45%" stopColor="#1e293b" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#020617" stopOpacity="0.95" />
          </linearGradient>
        </defs>

        {/* Ground Contact Shadow */}
        <ellipse cx="160" cy="112" rx="120" ry="9" fill="rgba(0,0,0,0.68)" />

        {archetype === 'sport_bike' || archetype === 'cruiser_retro_bike' ? (
          <g>
            {/* Motorcycle Tires */}
            <circle cx="92" cy="94" r="22" fill="#0b0f17" stroke="#334155" strokeWidth="4" />
            <circle cx="92" cy="94" r="11" fill="none" stroke="#94a3b8" strokeWidth="2" />
            <circle cx="232" cy="94" r="22" fill="#0b0f17" stroke="#334155" strokeWidth="4" />
            <circle cx="232" cy="94" r="11" fill="none" stroke="#94a3b8" strokeWidth="2" />
            {/* Chassis & Swingarm */}
            <path d="M92 94 L152 84 L198 54 L232 94" stroke="#64748b" strokeWidth="4" fill="none" strokeLinecap="round" />
            {/* Sculpted Fairing & Fuel Tank */}
            <path
              d={
                archetype === 'sport_bike'
                  ? 'M78 66 L128 60 L166 44 L218 46 L248 64 L222 80 L146 84 L112 72 Z'
                  : 'M86 68 L138 68 L168 48 L212 52 L226 68 L194 84 L132 86 Z'
              }
              fill={`url(#body-${archetype}-${paintHex.replace('#', '')})`}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1.2"
            />
            {/* Windscreen */}
            <path d="M196 46 L216 32 L236 48 Z" fill="url(#glass-sheen)" />
          </g>
        ) : archetype === 'suv_truck' ? (
          <g>
            {/* SUV / Pickup Body */}
            <path
              d="M36 92 L40 62 L76 58 L98 34 L212 34 L242 58 L280 64 L286 92 Z"
              fill={`url(#body-${archetype}-${paintHex.replace('#', '')})`}
              stroke="rgba(255,255,255,0.24)"
              strokeWidth="1.2"
            />
            {/* Greenhouse */}
            <path d="M98 56 L112 39 L204 39 L228 56 Z" fill="url(#glass-sheen)" />
            {/* Wheels */}
            <circle cx="88" cy="94" r="20" fill="#090d14" stroke="#334155" strokeWidth="4" />
            <circle cx="88" cy="94" r="10" fill="none" stroke="#cbd5e1" strokeWidth="2" />
            <circle cx="234" cy="94" r="20" fill="#090d14" stroke="#334155" strokeWidth="4" />
            <circle cx="234" cy="94" r="10" fill="none" stroke="#cbd5e1" strokeWidth="2" />
          </g>
        ) : isF1 || archetype === 'formula_race' ? (
          <g>
            {/* Rear Aero Wing */}
            <path d="M36 48 L62 48 L66 76 L54 76 L50 56 L36 56 Z" fill={paintHex} stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
            {/* Low Open-Wheel / LMP Chassis */}
            <path
              d="M48 92 L58 66 L124 58 L156 46 L204 60 L276 74 L288 92 Z"
              fill={`url(#body-${archetype}-${paintHex.replace('#', '')})`}
              stroke="rgba(255,255,255,0.26)"
              strokeWidth="1.2"
            />
            {/* Cockpit / Halo */}
            <path d="M132 58 L156 49 L188 58 Z" fill="url(#glass-sheen)" />
            {/* Wide Slick Tires */}
            <circle cx="86" cy="92" r="20" fill="#090d14" stroke="#334155" strokeWidth="4.5" />
            <circle cx="86" cy="92" r="9" fill="none" stroke="#f97316" strokeWidth="2" />
            <circle cx="240" cy="94" r="18" fill="#090d14" stroke="#334155" strokeWidth="4.5" />
            <circle cx="240" cy="94" r="8" fill="none" stroke="#f97316" strokeWidth="2" />
          </g>
        ) : archetype === 'sedan_coupe' ? (
          <g>
            {/* Coupe / Sport Sedan */}
            <path
              d="M34 94 L42 68 L84 62 L124 40 L202 42 L240 62 L282 70 L288 94 Z"
              fill={`url(#body-${archetype}-${paintHex.replace('#', '')})`}
              stroke="rgba(255,255,255,0.26)"
              strokeWidth="1.2"
            />
            {/* Fastback Glass */}
            <path d="M104 61 L130 45 L196 46 L228 62 Z" fill="url(#glass-sheen)" />
            {/* Alloy Wheels */}
            <circle cx="88" cy="95" r="18" fill="#090d14" stroke="#334155" strokeWidth="4" />
            <circle cx="88" cy="95" r="9" fill="none" stroke="#cbd5e1" strokeWidth="2" />
            <circle cx="234" cy="95" r="18" fill="#090d14" stroke="#334155" strokeWidth="4" />
            <circle cx="234" cy="95" r="9" fill="none" stroke="#cbd5e1" strokeWidth="2" />
          </g>
        ) : (
          <g>
            {/* Hypercar / Wedge Supercar */}
            <path
              d="M30 94 L42 64 L96 56 L142 38 L208 42 L252 62 L288 74 L290 94 Z"
              fill={`url(#body-${archetype}-${paintHex.replace('#', '')})`}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1.2"
            />
            {/* Teardrop Canopy */}
            <path d="M114 57 L146 43 L198 46 L236 62 Z" fill="url(#glass-sheen)" />
            {/* Side Aero Scoop */}
            <path d="M126 78 L178 68 L170 84 Z" fill="rgba(2,6,23,0.58)" />
            {/* Low-Profile Wheels */}
            <circle cx="86" cy="95" r="18" fill="#090d14" stroke="#334155" strokeWidth="4" />
            <circle cx="86" cy="95" r="9" fill="none" stroke="#e2e8f0" strokeWidth="2" />
            <circle cx="236" cy="95" r="18" fill="#090d14" stroke="#334155" strokeWidth="4" />
            <circle cx="236" cy="95" r="9" fill="none" stroke="#e2e8f0" strokeWidth="2" />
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

const CATEGORY_TABS: Array<{ id: GarageCategoryFilter; label: string }> = [
  { id: 'all', label: 'All Cars & Bikes' },
  { id: 'favorites', label: 'Favorites ★' },
  { id: 'glb_loaded', label: 'Real .glb Loaded' },
  { id: 'hypercar', label: 'Supercars' },
  { id: 'sports_sedan', label: 'Cars & Sedans' },
  { id: 'suv_truck', label: 'SUVs & Trucks' },
  { id: 'formula_race', label: 'Race Cars' },
  { id: 'motorcycle', label: 'Motorcycles' },
];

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
  const [makeFilter, setMakeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<GarageSortKey>('pi');
  const [inspectedId, setInspectedId] = useState<string>(activeVehicle.id);

  useEffect(() => {
    if (open) {
      setInspectedId(activeVehicle.id);
    }
  }, [open, activeVehicle.id]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const piMap = useMemo(() => {
    const map = new Map<string, ForzaPIResult>();
    for (const v of catalog) {
      map.set(v.id, calculateForzaPI(v));
    }
    return map;
  }, [catalog]);

  // Manufacturer quick-jump strip built dynamically from catalog with iconic makes prioritized
  const manufacturers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of catalog) {
      const m = v.make || 'Custom';
      counts.set(m, (counts.get(m) || 0) + 1);
    }
    const list = Array.from(counts.keys());
    list.sort((a, b) => {
      const ia = POPULAR_MAKES_ORDER.indexOf(a);
      const ib = POPULAR_MAKES_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    return list.map((make) => ({ make, count: counts.get(make) || 0 }));
  }, [catalog]);

  const categoryCounts = useMemo(() => {
    const counts: Record<GarageCategoryFilter, number> = {
      all: catalog.length,
      favorites: 0,
      glb_loaded: 0,
      hypercar: 0,
      sports_sedan: 0,
      suv_truck: 0,
      formula_race: 0,
      motorcycle: 0,
    };
    for (const v of catalog) {
      if (favoriteSet.has(v.id)) counts.favorites++;
      if ((variantsByVehicle[v.id]?.length || 0) > 0) counts.glb_loaded++;
      if (v.category in counts) {
        counts[v.category]++;
      }
    }
    return counts;
  }, [catalog, favoriteSet, variantsByVehicle]);

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const indexMap = new Map<string, number>();
    catalog.forEach((v, idx) => indexMap.set(v.id, idx));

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
      if (makeFilter !== 'ALL' && v.make !== makeFilter) return false;
      if (q) {
        const hay = `${v.name} ${v.make} ${v.categoryLabel} ${v.engineDesc} ${v.drivetrain}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'pi') {
        const pa = piMap.get(a.id)?.score ?? 500;
        const pb = piMap.get(b.id)?.score ?? 500;
        if (pb !== pa) return pb - pa;
        return b.specs.hp - a.specs.hp;
      }
      if (sortBy === 'hp') return b.specs.hp - a.specs.hp;
      if (sortBy === 'speed') return b.specs.topSpeedMph - a.specs.topSpeedMph;
      if (sortBy === 'make') {
        const mc = a.make.localeCompare(b.make);
        return mc !== 0 ? mc : a.name.localeCompare(b.name);
      }
      // Recently Added: newest `.glb` addedAt first, then custom vehicles (top of catalog)
      const aVars = variantsByVehicle[a.id];
      const bVars = variantsByVehicle[b.id];
      const aTime = aVars && aVars.length ? Math.max(...aVars.map((x) => x.addedAt || 0)) : 0;
      const bTime = bVars && bVars.length ? Math.max(...bVars.map((x) => x.addedAt || 0)) : 0;
      if (bTime !== aTime) return bTime - aTime;
      const aCustom = a.id.startsWith('custom-') || a.id.startsWith('ai-') || a.id.startsWith('creator-') ? 1 : 0;
      const bCustom = b.id.startsWith('custom-') || b.id.startsWith('ai-') || b.id.startsWith('creator-') ? 1 : 0;
      if (bCustom !== aCustom) return bCustom - aCustom;
      return (indexMap.get(a.id) ?? 0) - (indexMap.get(b.id) ?? 0);
    });

    return list;
  }, [catalog, categoryFilter, makeFilter, searchQuery, sortBy, favoriteSet, variantsByVehicle, piMap]);

  const inspectedVehicle = useMemo(() => {
    const found = catalog.find((v) => v.id === inspectedId);
    if (found) return found;
    return filteredVehicles[0] || activeVehicle;
  }, [catalog, inspectedId, filteredVehicles, activeVehicle]);

  if (!open) return null;

  const getPaintIdxFor = (v: VehicleSpec): number => {
    const stored =
      v.id === activeVehicle.id
        ? activePaintIndex
        : paintIndexByVehicle[v.id] ?? 0;
    return Math.max(0, Math.min(Math.max(0, v.paints.length - 1), stored));
  };

  const inspectedPaintIdx = getPaintIdxFor(inspectedVehicle);
  const inspectedPaint = inspectedVehicle.paints[inspectedPaintIdx] || inspectedVehicle.paints[0];
  const inspectedPi = piMap.get(inspectedVehicle.id) || calculateForzaPI(inspectedVehicle);
  const inspectedVariants = variantsByVehicle[inspectedVehicle.id] || [];
  const inspectedThumb = thumbnailsByVehicle[inspectedVehicle.id];
  const inspectedTopKmh = Math.round(inspectedVehicle.specs.topSpeedMph * 1.60934);
  const inspectedWeightKg = Math.round(inspectedVehicle.specs.weightLbs * 0.453592);
  const inspectedFav = favoriteSet.has(inspectedVehicle.id);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 backdrop-blur-xl text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="My Garage Vehicle Collection"
    >
      {/* Top Bar: Garage Title + Search + Sort + Close */}
      <div className="shrink-0 border-b border-white/10 px-4 sm:px-6 pt-3.5 pb-3 bg-[#090d16]/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3 min-w-0">
            <h2 className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight">
              My Garage
            </h2>
            <span className="text-xs sm:text-sm text-slate-400 font-mono-num tabular-nums">
              {filteredVehicles.length} of {catalog.length} Vehicles
              {categoryCounts.glb_loaded > 0 ? ` · ${categoryCounts.glb_loaded} .glb Loaded` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end min-w-[240px]">
            {/* Instant Search Filter */}
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by model, make, engine..."
                className="w-full h-9 pl-8 pr-7 rounded-lg bg-white/[0.06] border border-white/12 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500/70"
                aria-label="Filter garage vehicles"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Sort Dropdown */}
            <div className="relative flex items-center">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as GarageSortKey)}
                aria-label="Sort garage vehicles"
                className="h-9 pl-8 pr-7 rounded-lg bg-[#111827] border border-white/12 text-xs font-medium text-slate-100 focus:outline-none focus:border-orange-500/70 cursor-pointer"
              >
                <option value="pi">Performance Index</option>
                <option value="hp">Horsepower</option>
                <option value="speed">Top Speed</option>
                <option value="make">Manufacturer A–Z</option>
                <option value="recent">Recently Added</option>
              </select>
            </div>

            {/* Close Garage */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Garage"
              className="h-9 px-3 rounded-lg bg-white/[0.06] hover:bg-white/14 border border-white/12 text-xs font-semibold text-slate-200 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>

        {/* Category Tabs Row */}
        <div className="mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {CATEGORY_TABS.map((tab) => {
            const active = categoryFilter === tab.id;
            const count = categoryCounts[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-orange-500 text-slate-950'
                    : 'bg-white/[0.05] text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono-num text-[11px] tabular-nums ${
                    active ? 'text-slate-950/75' : 'text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Manufacturer Quick-Jump Strip */}
        <div className="mt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
          <button
            type="button"
            onClick={() => setMakeFilter('ALL')}
            className={`h-7 px-2.5 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
              makeFilter === 'ALL'
                ? 'bg-white/15 border-white/30 text-white'
                : 'bg-transparent border-white/10 text-slate-400 hover:text-white hover:border-white/20'
            }`}
          >
            All Makes
          </button>
          {manufacturers.map(({ make, count }) => {
            const active = makeFilter === make;
            return (
              <button
                key={make}
                type="button"
                onClick={() => setMakeFilter(active ? 'ALL' : make)}
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500/22 border-sky-400/60 text-sky-200'
                    : 'bg-transparent border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                }`}
              >
                {make} <span className="text-[10px] opacity-65 font-mono-num">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Split: Forza-Style Vehicle Card Grid + Right-Side Vehicle Inspector Drawer */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Scrollable Vehicle Grid (4-5 cols on desktop, 2 cols on mobile) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {filteredVehicles.length === 0 ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-6">
              <div className="text-base font-semibold text-slate-200">
                No vehicles match the current filter
              </div>
              <p className="text-xs text-slate-400 mt-1.5 max-w-sm">
                Try switching back to All Cars &amp; Bikes or clearing the manufacturer and search filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all');
                  setMakeFilter('ALL');
                  setSearchQuery('');
                }}
                className="mt-4 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Reset Garage Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-3.5">
              {filteredVehicles.map((v) => {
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

                return (
                  <div
                    key={v.id}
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
                    className={`group relative rounded-xl overflow-hidden bg-[#0e131e] border text-left transition-all duration-150 cursor-pointer flex flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
                      isInspected
                        ? 'border-orange-400/90 shadow-[0_0_0_1px_rgba(251,146,60,0.45),0_14px_28px_rgba(0,0,0,0.55)] -translate-y-0.5'
                        : isSelectedInShowroom
                          ? 'border-sky-400/60'
                          : 'border-white/10 hover:border-white/25'
                    }`}
                  >
                    {/* 16:9 Studio Preview Thumbnail */}
                    <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#080b12]">
                      {thumb?.dataUrl ? (
                        <>
                          <img
                            src={thumb.dataUrl}
                            alt={`${v.name} studio preview`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                          {/* Subtle OEM Paint Color Rim Accent */}
                          <div
                            className="absolute inset-x-0 bottom-0 h-1 opacity-85"
                            style={{ backgroundColor: paintHex }}
                          />
                        </>
                      ) : (
                        <StudioSilhouetteFallback
                          archetype={v.bodyArchetype}
                          paintHex={paintHex}
                          subVariant={v.subVariant}
                          compact
                        />
                      )}

                      {/* Top-Left Forza Horizon Split Performance Index Badge */}
                      <div className="absolute top-2 left-2 flex items-stretch rounded overflow-hidden shadow-lg font-mono-num tabular-nums text-[11px] font-extrabold leading-none border border-black/40">
                        <span
                          className={`px-1.5 py-1 flex items-center justify-center min-w-[22px] ${pi.bgClass} ${pi.textClass}`}
                        >
                          {pi.piClass}
                        </span>
                        <span className="px-1.5 py-1 bg-white text-slate-950 flex items-center justify-center">
                          {pi.score}
                        </span>
                      </div>

                      {/* Top-Right Favorite Star Toggle */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(v.id);
                        }}
                        aria-label={isFav ? `Remove ${v.name} from favorites` : `Add ${v.name} to favorites`}
                        aria-pressed={isFav}
                        className={`absolute top-1.5 right-1.5 w-7 h-7 rounded-lg flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer ${
                          isFav
                            ? 'bg-amber-400/25 text-amber-300 border border-amber-400/50'
                            : 'bg-black/45 text-slate-300 hover:text-white border border-white/10 opacity-85 group-hover:opacity-100'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-300' : ''}`} />
                      </button>

                      {/* Active Showroom Indicator */}
                      {isSelectedInShowroom && (
                        <div className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-sky-500/90 text-slate-950 text-[9px] font-bold tracking-wide uppercase">
                          In Showroom
                        </div>
                      )}
                    </div>

                    {/* Card Body: Manufacturer, Model, Drivetrain & .glb Status */}
                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-1.5 text-[10px] text-slate-400">
                          <span className="truncate font-medium uppercase tracking-wider">
                            {v.make}
                          </span>
                          <span className="font-mono-num font-semibold text-slate-300 shrink-0">
                            {drivetrain}
                          </span>
                        </div>
                        <div className="font-display font-bold text-xs sm:text-[13px] text-white leading-snug truncate mt-0.5">
                          {v.name}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400 font-mono-num tabular-nums">
                          <span className="text-slate-200 font-semibold">{v.specs.hp} HP</span>
                          <span aria-hidden="true">·</span>
                          <span>{Math.round(v.specs.topSpeedMph * 1.60934)} km/h</span>
                        </div>
                      </div>

                      {/* Footer Action Strip: .glb Variant Status + Direct Drive Now Shortcut */}
                      <div className="pt-1.5 border-t border-white/8 flex items-center justify-between gap-1.5">
                        {glbCount > 0 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAttachGlbForVehicle(v);
                            }}
                            title="Manage or add more .glb 3D variants"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/18 border border-emerald-400/40 text-emerald-300 text-[10px] font-mono-num font-semibold hover:bg-emerald-500/28 transition-colors cursor-pointer truncate"
                          >
                            <Box className="w-3 h-3 shrink-0" />
                            <span>{glbCount} .glb</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAttachGlbForVehicle(v);
                            }}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-sky-500/20 border border-white/10 hover:border-sky-400/45 text-slate-300 hover:text-sky-200 text-[10px] font-medium transition-colors cursor-pointer truncate"
                          >
                            <PackagePlus className="w-3 h-3 shrink-0" />
                            <span>+ Attach .glb</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDriveNow(v, pIdx);
                          }}
                          title={`Drive ${v.name} now`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-orange-500/18 hover:bg-orange-500 text-orange-300 hover:text-slate-950 border border-orange-500/40 text-[10px] font-bold transition-colors shrink-0 cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>Drive</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right-Side Vehicle Inspector Drawer */}
        <aside className="hidden lg:flex w-[336px] xl:w-[372px] shrink-0 border-l border-white/10 bg-[#0b101a]/95 flex-col overflow-y-auto">
          <div className="p-4 flex-1 flex flex-col gap-4">
            {/* Hero Preview */}
            <div className="relative aspect-[16/9] w-full rounded-xl overflow-hidden border border-white/12 bg-[#070a12] shadow-xl">
              {inspectedThumb?.dataUrl ? (
                <img
                  src={inspectedThumb.dataUrl}
                  alt={`${inspectedVehicle.name} preview`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <StudioSilhouetteFallback
                  archetype={inspectedVehicle.bodyArchetype}
                  paintHex={inspectedPaint?.hex || '#38bdf8'}
                  subVariant={inspectedVehicle.subVariant}
                />
              )}

              {/* Enlarged Forza PI Badge */}
              <div className="absolute top-2.5 left-2.5 flex items-stretch rounded-md overflow-hidden shadow-xl font-mono-num tabular-nums text-xs font-extrabold border border-black/40">
                <span
                  className={`px-2 py-1 flex items-center justify-center min-w-[28px] ${inspectedPi.bgClass} ${inspectedPi.textClass}`}
                >
                  {inspectedPi.piClass}
                </span>
                <span className="px-2 py-1 bg-white text-slate-950 flex items-center justify-center">
                  {inspectedPi.score}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onToggleFavorite(inspectedVehicle.id)}
                aria-label="Toggle favorite"
                className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-lg flex items-center justify-center backdrop-blur-md border transition-colors cursor-pointer ${
                  inspectedFav
                    ? 'bg-amber-400/25 border-amber-400/55 text-amber-300'
                    : 'bg-black/50 border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                <Star className={`w-4 h-4 ${inspectedFav ? 'fill-amber-300' : ''}`} />
              </button>
            </div>

            {/* Title & Classification */}
            <div>
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-orange-400">
                <span>
                  {inspectedVehicle.make} · {inspectedVehicle.categoryLabel}
                </span>
                <span className="font-mono-num text-slate-300">
                  {formatDrivetrainShort(inspectedVehicle)}
                </span>
              </div>
              <h3 className="font-display font-bold text-xl text-white leading-tight mt-1">
                {inspectedVehicle.name}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed mt-1">
                {inspectedVehicle.tagline}
              </p>
            </div>

            {/* Full Spec Telemetry Grid */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-white/[0.04] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400">Power</div>
                <div className="font-mono-num tabular-nums text-sm font-bold text-white mt-0.5">
                  {inspectedVehicle.specs.hp.toLocaleString()} <span className="text-[11px] font-normal text-slate-400">HP</span>
                </div>
              </div>
              <div className="rounded-lg bg-white/[0.04] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400">0–100 km/h</div>
                <div className="font-mono-num tabular-nums text-sm font-bold text-orange-400 mt-0.5">
                  {inspectedVehicle.specs.zeroToSixty.toFixed(1)} <span className="text-[11px] font-normal text-slate-400">s</span>
                </div>
              </div>
              <div className="rounded-lg bg-white/[0.04] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400">Top Speed</div>
                <div className="font-mono-num tabular-nums text-sm font-bold text-white mt-0.5">
                  {inspectedTopKmh} <span className="text-[11px] font-normal text-slate-400">km/h</span>
                </div>
              </div>
              <div className="rounded-lg bg-white/[0.04] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400">Curb Weight</div>
                <div className="font-mono-num tabular-nums text-sm font-bold text-white mt-0.5">
                  {inspectedWeightKg.toLocaleString()} <span className="text-[11px] font-normal text-slate-400">kg</span>
                </div>
              </div>
              <div className="col-span-2 rounded-lg bg-white/[0.04] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400">Engine / Powertrain</div>
                <div className="text-xs font-medium text-slate-100 mt-0.5">
                  {inspectedVehicle.engineDesc} · {inspectedVehicle.drivetrain}
                </div>
              </div>
            </div>

            {/* OEM Factory Paint Swatches */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-slate-200">OEM Paint Swatches</span>
                {inspectedPaint && (
                  <span className="text-[11px] text-slate-400 truncate max-w-[190px]">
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
                      title={`${paint.name} (${paint.paintCode} · ${paint.finish})`}
                      aria-label={`Select paint ${paint.name}`}
                      className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform cursor-pointer ${
                        selected
                          ? 'border-orange-400 scale-110 shadow-[0_0_0_2px_rgba(249,115,22,0.3)]'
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
                  Code {inspectedPaint.paintCode} · {inspectedPaint.finish}
                </div>
              )}
            </div>

            {/* .glb 3D Model Status */}
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Box className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>
                    {inspectedVariants.length > 0
                      ? `${inspectedVariants.length} Real .glb ${inspectedVariants.length === 1 ? 'Model' : 'Variants'} Attached`
                      : 'Procedural CAD Preview'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  {inspectedVariants.length > 0
                    ? inspectedVariants.map((v) => v.label).join(' · ')
                    : 'Attach local .glb or import from Sketchfab'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onAttachGlbForVehicle(inspectedVehicle)}
                className="px-2.5 h-8 rounded-lg bg-sky-500/18 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
              >
                + .glb
              </button>
            </div>
          </div>

          {/* Sticky Bottom Primary Actions */}
          <div className="shrink-0 p-4 border-t border-white/10 bg-[#080c15] flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onSelectAndEnterShowroom(inspectedVehicle, inspectedPaintIdx)}
              className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-display font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-lg shadow-orange-500/20"
            >
              <Gauge className="w-4 h-4" />
              <span>Select &amp; Enter Showroom</span>
            </button>
            <button
              type="button"
              onClick={() => onDriveNow(inspectedVehicle, inspectedPaintIdx)}
              className="w-full h-10 rounded-xl bg-white/[0.07] hover:bg-white/14 border border-white/14 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current text-orange-400" />
              <span>Drive Now</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Compact Mobile Bottom Action Bar for Selected Card */}
      <div className="lg:hidden shrink-0 border-t border-white/10 bg-[#090d16]/95 px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-orange-400 font-semibold truncate">
            {inspectedVehicle.make} · {inspectedPi.piClass} {inspectedPi.score}
          </div>
          <div className="font-display font-bold text-sm text-white truncate">
            {inspectedVehicle.name}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onDriveNow(inspectedVehicle, inspectedPaintIdx)}
            className="h-9 px-3 rounded-lg bg-white/10 border border-white/15 text-xs font-semibold text-white cursor-pointer"
          >
            Drive
          </button>
          <button
            type="button"
            onClick={() => onSelectAndEnterShowroom(inspectedVehicle, inspectedPaintIdx)}
            className="h-9 px-3.5 rounded-lg bg-orange-500 text-slate-950 text-xs font-bold cursor-pointer"
          >
            Enter Showroom
          </button>
        </div>
      </div>
    </div>
  );
};
