import React, { useEffect, useMemo, useState } from 'react';
import { Crosshair, Check, Gauge, PackagePlus, Search, Star, X } from 'lucide-react';
import type { GlbVariant, GunSpec, OfficialPaintOption } from '../types/vehicle';

interface ArmoryModalProps {
  open: boolean;
  catalog: GunSpec[];
  activeGun: GunSpec;
  activeFinishIndex: number;
  finishIndexByGun: Record<string, number>;
  variantsByVehicle: Record<string, GlbVariant[]>;
  favoriteIds: string[];
  onClose: () => void;
  onToggleFavorite: (gunId: string) => void;
  onSelectFinish: (gunId: string, finishIdx: number) => void;
  onSelectAndEnterShowroom: (gun: GunSpec, finishIdx?: number) => void;
  onFireRange: (gun: GunSpec, finishIdx?: number) => void;
  onAttachGlb: (gun: GunSpec) => void;
}

const getMonogram = (make: string): string => {
  const parts = make.trim().split(/[\s-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return make.slice(0, 2).toUpperCase();
};

const PlatformSilhouette: React.FC<{ gun: GunSpec; hex: string }> = ({ gun, hex }) => {
  const pistol = gun.platform === 'PISTOL';
  const shotgun = gun.platform === 'SHOTGUN';
  const anti = gun.platform === 'ANTI_MATERIAL';
  return (
    <div
      className="relative w-full h-full overflow-hidden flex items-center justify-center"
      style={{ background: 'linear-gradient(180deg,#f8fafc 0%,#eef2f6 58%,#e2e8f0 100%)' }}
    >
      <div
        className="absolute inset-x-0 bottom-[30%] h-px opacity-70"
        style={{ background: 'linear-gradient(90deg,transparent,#cbd5e1 25%,#cbd5e1 75%,transparent)' }}
      />
      <svg viewBox="0 0 320 140" className="w-[92%] h-auto drop-shadow-[0_8px_12px_rgba(15,23,42,0.22)]" aria-hidden="true">
        <ellipse cx="160" cy="112" rx="108" ry="7" fill="rgba(15,23,42,0.18)" />
        {pistol ? (
          <g fill={hex} stroke="rgba(15,23,42,0.4)" strokeWidth="1.2">
            <rect x="104" y="58" width="118" height="22" rx="4" />
            <rect x="118" y="80" width="34" height="34" rx="4" />
            <rect x="212" y="60" width="30" height="14" rx="3" />
            <rect x="140" y="78" width="14" height="18" rx="3" />
          </g>
        ) : (
          <g fill={hex} stroke="rgba(15,23,42,0.4)" strokeWidth="1.2">
            <rect x="70" y={anti ? 54 : 58} width={anti ? 150 : 128} height={anti ? 26 : 22} rx="4" />
            <rect x={anti ? 56 : 78} y="80" width="28" height="26" rx="3" />
            <rect x={anti ? 214 : 190} y="72" width="20" height="34" rx="3" transform={anti ? 'rotate(-8 224 89)' : undefined} />
            <rect x={anti ? 238 : 208} y="64" width={shotgun ? 52 : 72} height="12" rx="3" />
            <rect x={anti ? 290 : 268} y="66" width="24" height="7" rx="2" />
            <rect x="150" y="44" width="30" height="14" rx="3" fill="#0f172a" />
          </g>
        )}
      </svg>
    </div>
  );
};

const finishSwatch = (paint: OfficialPaintOption): React.CSSProperties => ({
  backgroundColor: paint.hex,
  backgroundImage:
    paint.finish === 'Metallic'
      ? 'linear-gradient(135deg,rgba(255,255,255,0.4) 0%,transparent 48%,rgba(0,0,0,0.3) 100%)'
      : undefined,
});

export const ArmoryModal: React.FC<ArmoryModalProps> = ({
  open,
  catalog,
  activeGun,
  activeFinishIndex,
  finishIndexByGun,
  variantsByVehicle,
  favoriteIds,
  onClose,
  onToggleFavorite,
  onSelectFinish,
  onSelectAndEnterShowroom,
  onFireRange,
  onAttachGlb,
}) => {
  const [inspectedId, setInspectedId] = useState(activeGun.id);
  const [activeBrandTab, setActiveBrandTab] = useState('CURRENT_WEAPON');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) {
      setInspectedId(activeGun.id);
      setActiveBrandTab('CURRENT_WEAPON');
      setQuery('');
    }
  }, [open, activeGun.id]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((g) => {
      if (!q) return g.make === activeBrandTab || activeBrandTab === 'CURRENT_WEAPON';
      return `${g.name} ${g.make} ${g.caliber} ${g.platform}`.toLowerCase().includes(q);
    });
  }, [catalog, activeBrandTab, query]);

  const inspectedGun = catalog.find((g) => g.id === inspectedId) || activeGun;
  const finishIdx = Math.max(
    0,
    Math.min(
      inspectedGun.paints.length - 1,
      inspectedGun.id === activeGun.id ? activeFinishIndex : finishIndexByGun[inspectedGun.id] ?? 0
    )
  );
  const inspectedFinish = inspectedGun.paints[finishIdx] || inspectedGun.paints[0];
  const variants = variantsByVehicle[inspectedGun.id] || [];
  const isFav = favoriteSet.has(inspectedGun.id);

  if (!open) return null;

  const specRows: Array<[string, string]> = [
    ['CALIBER', inspectedGun.caliber],
    ['FIRE RATE', `${inspectedGun.fireRateRpm} RPM`],
    ['MUZZLE VELOCITY', `${inspectedGun.muzzleVelocity} m/s`],
    ['WEIGHT', `${inspectedGun.weightKg} kg`],
    ['ACTION', inspectedGun.action],
    ['BARREL', inspectedGun.barrelLength],
    ['CAPACITY', `${inspectedGun.capacity} rounds`],
    ['EFFECTIVE RANGE', inspectedGun.effectiveRange],
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#080b12]/94 backdrop-blur-xl text-slate-100 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="My Armory"
    >
      <header className="shrink-0 bg-[#0c101a]/95 border-b border-white/10 px-4 sm:px-6 pt-3 pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="px-3.5 py-1.5 bg-amber-400 text-slate-950 font-display font-black text-base sm:text-lg tracking-wider uppercase -skew-x-6 shadow-[0_4px_16px_rgba(251,191,36,0.3)] shrink-0">
              <span className="inline-block skew-x-6">MY ARMORY</span>
            </div>
            <div className="relative w-44 sm:w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search caliber, make, model..."
                aria-label="Search armory firearms"
                className="w-full h-8 pl-8 pr-7 rounded-sm bg-white/[0.07] border border-white/12 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400/80"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-2 px-3 h-8 bg-white/[0.06] border border-white/10 rounded-sm text-[10px] font-bold uppercase tracking-wider text-slate-400">
              FIREARMS <span className="font-mono-num text-xs text-white">{catalog.length}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-sm bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold uppercase tracking-wider text-white flex items-center gap-1.5 cursor-pointer"
            >
              CLOSE <span className="text-[9px] text-slate-300">ESC</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <nav aria-label="Manufacturer tabs" className="shrink-0 bg-[#101522] border-b border-white/10 px-4 sm:px-6">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-2">
          {[{ key: 'CURRENT_WEAPON', label: 'CURRENT WEAPON' }, ...catalog.map((g) => ({ key: g.make, label: g.make }))].map(
            (tab, idx) => (
              <React.Fragment key={tab.key}>
                {idx === 1 && <div className="w-px h-5 bg-white/15 mx-1 shrink-0" />}
                <button
                  type="button"
                  onClick={() => {
                    setActiveBrandTab(tab.key);
                    if (tab.key === 'CURRENT_WEAPON') setInspectedId(activeGun.id);
                    else {
                      const first = catalog.find((g) => g.make === tab.key);
                      if (first) setInspectedId(first.id);
                    }
                  }}
                  className={`px-3 h-8 rounded-sm text-[11px] font-black uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    activeBrandTab === tab.key
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/[0.06] text-slate-300 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              </React.Fragment>
            )
          )}
        </div>
      </nav>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <aside className="hidden lg:flex w-[340px] xl:w-[370px] shrink-0 border-r border-white/10 bg-[#0b0f19]/96 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-md border border-amber-400/40 bg-[#111827] flex items-center justify-center font-display font-black text-lg text-amber-300">
                {getMonogram(inspectedGun.make)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-400">MANUFACTURER</div>
                <h2 className="font-display font-black uppercase text-2xl text-white tracking-tight leading-none truncate mt-0.5">
                  {inspectedGun.make}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onToggleFavorite(inspectedGun.id)}
                aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                className={`w-9 h-9 rounded-sm flex items-center justify-center border shrink-0 cursor-pointer ${
                  isFav ? 'bg-amber-400/20 border-amber-400/60 text-amber-300' : 'bg-white/[0.05] border-white/12 text-slate-400 hover:text-white'
                }`}
              >
                <Star className={`w-4 h-4 ${isFav ? 'fill-amber-300' : ''}`} />
              </button>
            </div>

            <div>
              <h3 className="font-display font-bold text-lg text-white leading-snug">{inspectedGun.name}</h3>
              <p className="text-xs text-slate-400 leading-relaxed mt-1">{inspectedGun.tagline}</p>
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-sm bg-white/[0.06] border-l-4 border-amber-400">
              <span className="text-[11px] font-black uppercase tracking-[0.14em] text-white truncate">
                {inspectedGun.platform.replace('_', ' ')}
              </span>
              <span className="font-mono-num text-[11px] font-bold text-amber-300 shrink-0">{inspectedGun.caliber}</span>
            </div>

            <div className="rounded-sm border border-white/10 bg-[#0e1422] overflow-hidden">
              <div className="px-3 py-1.5 bg-white/[0.05] border-b border-white/10 text-[10px] font-black uppercase tracking-[0.16em] text-slate-300">
                BALLISTIC SPECIFICATIONS
              </div>
              <dl className="divide-y divide-white/[0.07] text-xs">
                {specRows.map(([label, value]) => (
                  <div key={label} className="px-3 py-2 flex items-center justify-between gap-3">
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</dt>
                    <dd className="font-mono-num tabular-nums font-bold text-white text-right">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-300">CERAKOTE FINISH</span>
                {inspectedFinish && <span className="text-[11px] text-slate-400 truncate max-w-[170px]">{inspectedFinish.name}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {inspectedGun.paints.map((paint, idx) => (
                  <button
                    key={`${inspectedGun.id}-finish-${idx}`}
                    type="button"
                    onClick={() => onSelectFinish(inspectedGun.id, idx)}
                    title={`${paint.name} (${paint.finish})`}
                    aria-label={`Select finish ${paint.name}`}
                    className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform cursor-pointer ${
                      idx === finishIdx ? 'border-amber-400 scale-110' : 'border-white/25 hover:scale-105'
                    }`}
                    style={finishSwatch(paint)}
                  >
                    {idx === finishIdx && <Check className="w-3.5 h-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />}
                  </button>
                ))}
              </div>
              {inspectedFinish && (
                <div className="mt-1.5 text-[10px] text-slate-400 font-mono-num">
                  {inspectedFinish.paintCode} • {inspectedFinish.finish}
                </div>
              )}
            </div>

            <div className="rounded-sm bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <PackagePlus className={`w-3.5 h-3.5 ${variants.length ? 'text-emerald-400' : 'text-slate-400'}`} />
                  {variants.length ? `${variants.length} .glb Ready` : 'No .glb Attached'}
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  {variants.length ? variants.map((v) => v.label).join(' • ') : 'Procedural fallback in use'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onAttachGlb(inspectedGun)}
                className="px-2.5 h-8 rounded-sm bg-emerald-500/18 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[11px] font-bold shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <PackagePlus className="w-3.5 h-3.5" /> + .glb
              </button>
            </div>
          </div>

          <div className="shrink-0 p-4 border-t border-white/10 bg-[#080c14] flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onSelectAndEnterShowroom(inspectedGun, finishIdx)}
              className="w-full h-11 rounded-sm bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2 cursor-pointer"
            >
              <Gauge className="w-4 h-4" /> Select Weapon (Showroom)
            </button>
            <button
              type="button"
              onClick={() => onFireRange(inspectedGun, finishIdx)}
              className="w-full h-10 rounded-sm bg-[#ec4899] hover:bg-[#f43f97] text-white font-display font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2 cursor-pointer"
            >
              <Crosshair className="w-4 h-4" /> Firing Range
            </button>
          </div>
        </aside>

        <div className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5">
            {filtered.map((gun) => {
              const isInspected = gun.id === inspectedGun.id;
              const isActive = gun.id === activeGun.id;
              const idx = gun.id === activeGun.id ? activeFinishIndex : finishIndexByGun[gun.id] ?? 0;
              const paint = gun.paints[idx] || gun.paints[0];
              const glbCount = variantsByVehicle[gun.id]?.length || 0;
              return (
                <div
                  key={gun.id}
                  role="button"
                  tabIndex={0}
                  onMouseEnter={() => setInspectedId(gun.id)}
                  onFocus={() => setInspectedId(gun.id)}
                  onClick={() => setInspectedId(gun.id)}
                  onDoubleClick={() => onSelectAndEnterShowroom(gun, idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectAndEnterShowroom(gun, idx);
                    }
                  }}
                  className={`group bg-white text-slate-950 rounded-md overflow-hidden shadow-lg text-left transition-all cursor-pointer flex flex-col focus:outline-none ${
                    isInspected ? 'ring-[3px] ring-amber-400 -translate-y-0.5' : isActive ? 'ring-2 ring-pink-500' : 'ring-1 ring-white/15 hover:ring-2 hover:ring-white/75'
                  }`}
                >
                  <div className="px-3 pt-2.5 pb-1.5 bg-white border-b border-slate-200/80 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 truncate">{gun.make}</div>
                      <div className="font-display font-black uppercase text-[13px] leading-tight truncate mt-0.5">{gun.name}</div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(gun.id);
                      }}
                      aria-label="Toggle favorite"
                      className={`w-6 h-6 rounded flex items-center justify-center shrink-0 cursor-pointer ${
                        favoriteSet.has(gun.id) ? 'bg-amber-100 text-amber-500' : 'text-slate-300 hover:text-slate-600'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${favoriteSet.has(gun.id) ? 'fill-amber-400' : ''}`} />
                    </button>
                  </div>
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100">
                    <PlatformSilhouette gun={gun} hex={paint?.hex || '#38bdf8'} />
                    {isActive && (
                      <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded-sm bg-pink-500 text-white text-[9px] font-black uppercase tracking-wider">
                        Equipped
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onFireRange(gun, idx);
                      }}
                      title={`Fire ${gun.name} at the range`}
                      className="absolute bottom-2 right-2 w-7 h-7 rounded-md bg-slate-950/85 hover:bg-pink-500 text-white flex items-center justify-center shadow-md cursor-pointer"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="px-2.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-1.5">
                    <span className="px-1.5 py-0.5 rounded-sm bg-slate-900 text-white text-[10px] font-mono-num font-bold truncate">
                      {gun.caliber}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono-num text-[10px] font-bold text-slate-800">{gun.fireRateRpm} RPM</span>
                      <span className={`px-1.5 py-0.5 rounded-sm text-[10px] font-black ${glbCount ? 'bg-emerald-600 text-white' : 'bg-slate-300 text-slate-700'}`}>
                        {glbCount ? 'GLB' : 'PROC'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
