import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Cpu,
  Expand,
  Grid3x3,
  PackagePlus,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { StoredGlbMeta } from '../services/glbStorageService';
import type {
  AIProviderConfig,
  VehicleCategory,
  VehicleSpec,
  ViewMode,
} from '../types/vehicle';

interface TopHeaderProps {
  catalog: VehicleSpec[];
  activeVehicle: VehicleSpec;
  activeCategory: VehicleCategory;
  viewMode: ViewMode;
  exploded: boolean;
  isGenerating: boolean;
  aiConfig: AIProviderConfig;
  storedGlbs: Record<string, StoredGlbMeta>;
  onCategoryChange: (cat: VehicleCategory) => void;
  onSelectVehicle: (spec: VehicleSpec) => void;
  onBuildCustom: (query: string) => void;
  onOpenGlbModal: (initialQuery?: string) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onToggleExploded: () => void;
  onOpenSettings: () => void;
}

const CATEGORIES: Array<{ id: VehicleCategory; label: string }> = [
  { id: 'all', label: 'All (54+)' },
  { id: 'hypercar', label: 'Supercars' },
  { id: 'sports_sedan', label: 'Cars & Sedans' },
  { id: 'suv_truck', label: 'SUVs & Trucks' },
  { id: 'formula_race', label: 'Race Cars' },
  { id: 'motorcycle', label: 'Motorcycles' },
];

function compactNorm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function fuzzyScoreVehicle(v: VehicleSpec, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 1;

  const qCompact = compactNorm(q);
  const nameL = v.name.toLowerCase();
  const makeL = v.make.toLowerCase();
  const nameCompact = compactNorm(v.name);
  const idCompact = compactNorm(v.id);
  const hay = `${nameL} ${makeL} ${v.categoryLabel.toLowerCase()} ${v.subVariant} ${v.engineDesc.toLowerCase()}`;

  if (nameL === q || nameCompact === qCompact) return 1000;
  if (nameL.startsWith(q) || nameCompact.startsWith(qCompact)) return 650;
  if (nameCompact.includes(qCompact) || idCompact.includes(qCompact)) return 480;
  if (hay.includes(q)) return 360;

  // Token-based partial match (handles "gtr", "911 gt3", "duke", "thar", "hayabusa")
  const tokens = q.split(/\s+/).filter(Boolean);
  let score = 0;
  let matchedTokens = 0;
  for (const tk of tokens) {
    const tkc = compactNorm(tk);
    if (!tkc) continue;
    if (nameCompact.includes(tkc) || idCompact.includes(tkc)) {
      score += 120 + tkc.length * 8;
      matchedTokens++;
    } else if (hay.includes(tk)) {
      score += 80;
      matchedTokens++;
    } else {
      // Ordered subsequence check (e.g. "gtr" in "gt-r", "f40" in "ferrari 40")
      let qi = 0;
      for (let i = 0; i < nameCompact.length && qi < tkc.length; i++) {
        if (nameCompact[i] === tkc[qi]) qi++;
      }
      if (qi === tkc.length && tkc.length >= 2) {
        score += 55;
        matchedTokens++;
      }
    }
  }
  return matchedTokens === tokens.length ? score : matchedTokens > 0 ? score * 0.45 : 0;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  catalog,
  activeVehicle,
  activeCategory,
  viewMode,
  exploded,
  isGenerating,
  aiConfig,
  storedGlbs,
  onCategoryChange,
  onSelectVehicle,
  onBuildCustom,
  onOpenGlbModal,
  onViewModeChange,
  onToggleExploded,
  onOpenSettings,
}) => {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const trimmed = query.trim();
  const isGlbCommand = /^@glb\b/i.test(trimmed);
  const glbCommandQuery = isGlbCommand ? trimmed.replace(/^@glb\s*/i, '').trim() : '';

  const filtered = useMemo(() => {
    const base = catalog.filter((v) => activeCategory === 'all' || v.category === activeCategory);
    if (!trimmed || isGlbCommand) return base;
    return base
      .map((v) => ({ v, score: fuzzyScoreVehicle(v, trimmed) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.v);
  }, [catalog, activeCategory, trimmed, isGlbCommand]);

  const hasExact =
    !isGlbCommand &&
    trimmed.length >= 2 &&
    filtered.some(
      (v) =>
        v.name.toLowerCase() === trimmed.toLowerCase() ||
        compactNorm(v.name) === compactNorm(trimmed)
    );

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!trimmed || isGenerating) return;
    setDropdownOpen(false);

    if (isGlbCommand) {
      onOpenGlbModal(glbCommandQuery || activeVehicle.name);
      setQuery('');
      return;
    }

    const exact = catalog.find(
      (v) =>
        v.name.toLowerCase() === trimmed.toLowerCase() ||
        compactNorm(v.name) === compactNorm(trimmed)
    );
    if (exact) {
      onSelectVehicle(exact);
      setQuery('');
      return;
    }

    onBuildCustom(trimmed);
    setQuery('');
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-30 pointer-events-none px-2.5 pt-2 sm:px-4 sm:pt-2.5 lg:px-5 lg:pt-3">
      <div className="max-w-[1600px] mx-auto flex flex-col gap-1.5 lg:gap-2">
        {/* Mobile/Tablet Row 1 + Desktop Single Top Row */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-1.5 lg:gap-3 pointer-events-auto w-full">
          {/* Row 1 (Mobile/Tablet): Brand Logo Left + Settings Gear Right */}
          <div className="flex items-center justify-between w-full lg:w-auto lg:shrink-0">
            <div className="flex items-center gap-2 px-2.5 h-9 lg:h-10 rounded-xl bg-[#0d1119]/92 border border-white/10 shrink-0">
              <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" />
              <span className="font-display font-semibold tracking-tight text-xs sm:text-sm text-white">
                ATELIER MOTOR
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenSettings}
              title="AI & .glb Settings"
              aria-label="AI & .glb Settings"
              className="flex lg:hidden items-center justify-center w-9 h-9 rounded-xl bg-[#0d1119]/92 border border-white/10 text-slate-200 hover:border-white/25 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          {/* Row 2 (Mobile/Tablet): Full-Width Smart Fuzzy Search & @glb Command Bar */}
          <div ref={searchBoxRef} className="relative w-full lg:flex-1 lg:max-w-md">
            <form
              onSubmit={handleSubmit}
              className="flex items-center w-full h-9 lg:h-10 rounded-xl bg-[#0d1119]/95 border border-white/12 focus-within:border-orange-500/70 transition-colors"
            >
              <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
              <input
                type="text"
                value={query}
                onFocus={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setDropdownOpen(true);
                }}
                placeholder="Search (gtr, 911, supra) or type @glb..."
                className="w-full min-w-0 bg-transparent px-2 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
                aria-label="Search vehicles, auto-build specs, or run @glb command"
              />
              <button
                type="submit"
                disabled={isGenerating}
                className="mr-1.5 px-2.5 h-6 lg:h-7 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-xs font-semibold text-slate-950 transition-colors shrink-0 cursor-pointer"
              >
                {isGlbCommand ? '@glb' : isGenerating ? 'Building...' : 'Build'}
              </button>
            </form>

            {dropdownOpen && (
              <div className="absolute left-0 right-0 top-10 lg:top-11 max-h-72 overflow-y-auto rounded-xl bg-[#0d1119] border border-white/14 shadow-2xl py-1 z-50">
                {/* @glb Command Action Row */}
                {isGlbCommand && (
                  <button
                    type="button"
                    onClick={() => handleSubmit()}
                    className="w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 bg-sky-500/15 hover:bg-sky-500/25 border-b border-white/10 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-sky-300 flex items-center gap-1.5 truncate">
                        <PackagePlus className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Open .glb Search / Upload for &ldquo;{glbCommandQuery || activeVehicle.name}&rdquo;
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Sketchfab 1-Click · TRELLIS.2 Local .glb · Tripo3D / Meshy API
                      </div>
                    </div>
                    <span className="font-mono-num text-[11px] text-sky-400 shrink-0">Enter</span>
                  </button>
                )}

                {/* Smart Auto-Build & Fetch Specs Action Row */}
                {!isGlbCommand && trimmed.length >= 2 && !hasExact && (
                  <button
                    type="button"
                    onClick={() => handleSubmit()}
                    className="w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 bg-orange-500/12 hover:bg-orange-500/20 border-b border-white/10 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-orange-300 flex items-center gap-1.5 truncate">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>Auto-Build &amp; Fetch Specs for &ldquo;{trimmed}&rdquo;</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Resolves full name, specs, 5 paints &amp; 3 trims via{' '}
                        {aiConfig.apiKey ? aiConfig.provider.toUpperCase() + ' AI' : 'Smart Classifier'} + opens .glb picker
                      </div>
                    </div>
                    <span className="font-mono-num text-[11px] text-orange-400 shrink-0">Enter</span>
                  </button>
                )}

                {filtered.slice(0, 35).map((item) => {
                  const active = item.id === activeVehicle.id;
                  const hasGlb = Boolean(storedGlbs[item.id]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectVehicle(item);
                        setDropdownOpen(false);
                        setQuery('');
                      }}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active ? 'bg-white/10 text-white' : 'hover:bg-white/6 text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-medium truncate flex items-center gap-1.5">
                          <span className="truncate">{item.name}</span>
                          {hasGlb && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-500/18 border border-emerald-500/40 font-mono-num text-[9px] font-bold text-emerald-300 shrink-0">
                              GLB
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {item.make} · {item.categoryLabel} · {item.wheelCount}W
                        </div>
                      </div>
                      <span className="font-mono-num text-xs text-slate-300 shrink-0">
                        {item.specs.hp} HP
                      </span>
                    </button>
                  );
                })}

                {filtered.length === 0 && !isGlbCommand && trimmed.length < 2 && (
                  <div className="px-3 py-3 text-xs text-slate-400">
                    Type any car or motorcycle (e.g. &ldquo;gtr&rdquo;, &ldquo;ferari f40&rdquo;) or type <span className="font-mono-num text-sky-300">@glb</span> to attach a 3D model.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Row 3 (Mobile/Tablet): Horizontally Scrollable Engineering View Controls + @glb + Desktop Settings */}
          <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap no-scrollbar flex-nowrap w-full lg:w-auto lg:shrink-0">
            <div className="flex items-center p-0.5 lg:p-1 rounded-xl bg-[#0d1119]/92 border border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => onViewModeChange('showcase')}
                className={`flex items-center gap-1.5 px-2.5 h-7 lg:h-8 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  viewMode === 'showcase'
                    ? 'bg-white/14 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                <span>Showcase</span>
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('wireframe')}
                className={`flex items-center gap-1.5 px-2.5 h-7 lg:h-8 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  viewMode === 'wireframe'
                    ? 'bg-sky-500/22 text-sky-300'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Grid3x3 className="w-3.5 h-3.5" />
                <span>Wireframe</span>
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('xray')}
                className={`flex items-center gap-1.5 px-2.5 h-7 lg:h-8 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  viewMode === 'xray'
                    ? 'bg-orange-500/22 text-orange-300'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>X-Ray</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleExploded}
              aria-pressed={exploded}
              className={`flex items-center gap-1.5 px-2.5 lg:px-3 h-8 lg:h-10 rounded-xl border text-xs font-medium whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                exploded
                  ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                  : 'bg-[#0d1119]/92 border-white/10 text-slate-200 hover:border-white/25'
              }`}
            >
              <Expand className="w-3.5 h-3.5" />
              <span>Exploded View</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenGlbModal()}
              title="Attach, search, or generate real .glb 3D model (@glb)"
              className="flex items-center gap-1.5 px-2.5 lg:px-3 h-8 lg:h-10 rounded-xl bg-[#0d1119]/92 border border-sky-400/35 hover:border-sky-300 text-xs font-medium text-sky-200 hover:text-white whitespace-nowrap transition-colors shrink-0 cursor-pointer"
            >
              <PackagePlus className="w-3.5 h-3.5 text-sky-400" />
              <span>+ .glb</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              title="AI & .glb Settings"
              aria-label="AI & .glb Settings"
              className="hidden lg:flex items-center justify-center w-10 h-10 rounded-xl bg-[#0d1119]/92 border border-white/10 text-slate-200 hover:border-white/25 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Row 4 (Mobile/Tablet) / Row 2 (Desktop): Horizontally Scrollable Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap no-scrollbar flex-nowrap w-full pointer-events-auto pb-0.5">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onCategoryChange(cat.id)}
                className={`px-2.5 lg:px-3 h-7 lg:h-8 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors shrink-0 cursor-pointer ${
                  active
                    ? 'bg-orange-500 border-orange-400 text-slate-950 font-semibold'
                    : 'bg-[#0d1119]/88 border-white/10 text-slate-300 hover:text-white hover:border-white/22'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
};
