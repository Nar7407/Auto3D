import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Camera,
  Car,
  Cpu,
  Crosshair,
  Expand,
  Grid3x3,
  LayoutGrid,
  Menu,
  PackagePlus,
  Search,
  Settings,
  Sparkles,
  SunDim,
} from 'lucide-react';
import type {
  AIProviderConfig,
  DomainMode,
  GlbVariant,
  VehicleCategory,
  VehicleSpec,
  ViewMode,
} from '../types/vehicle';
import { isGunSpec } from '../types/vehicle';

interface TopHeaderProps {
  catalog: VehicleSpec[];
  activeVehicle: VehicleSpec;
  activeCategory: VehicleCategory;
  viewMode: ViewMode;
  exploded: boolean;
  shineMode: boolean;
  isGenerating: boolean;
  aiConfig: AIProviderConfig;
  variantsByVehicle: Record<string, GlbVariant[]>;
  domainMode: DomainMode;
  onDomainModeChange: (mode: DomainMode) => void;
  onOpenDrawer: () => void;
  onOpenGarage: () => void;
  onSelectVehicle: (spec: VehicleSpec) => void;
  onBuildCustom: (query: string) => void;
  onOpenGlbModal: (initialQuery?: string) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onToggleExploded: () => void;
  onToggleShineMode: () => void;
  onOpenPhotoMode: () => void;
  onOpenSettings: () => void;
}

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
  shineMode,
  isGenerating,
  aiConfig,
  variantsByVehicle,
  domainMode,
  onDomainModeChange,
  onOpenDrawer,
  onOpenGarage,
  onSelectVehicle,
  onBuildCustom,
  onOpenGlbModal,
  onViewModeChange,
  onToggleExploded,
  onToggleShineMode,
  onOpenPhotoMode,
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

    if (domainMode === 'vehicle') {
      onBuildCustom(trimmed);
    }
    setQuery('');
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-30 pointer-events-none px-2.5 pt-2.5 sm:px-4 sm:pt-3">
      <div className="max-w-[1680px] mx-auto flex items-center gap-1.5 sm:gap-2 flex-nowrap pointer-events-auto">
        {/* 1. Hamburger Menu Button (Opens Slide-Out Categories, Variants, Paints & Trims Drawer) */}
        <button
          type="button"
          onClick={onOpenDrawer}
          title="Categories, Factory Paints, Trims & 3D Variants"
          aria-label="Open menu drawer"
          className="flex items-center justify-center w-10 h-10 rounded-xl bg-[#0d1119]/92 backdrop-blur-md border border-white/12 text-slate-100 hover:border-orange-500/60 hover:text-white transition-colors shrink-0 cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>

        {/* 2. Search Input Bar (with Build / @glb trigger) */}
        <div ref={searchBoxRef} className="relative flex-1 min-w-[140px] max-w-[320px] xl:max-w-[380px]">
          <form
            onSubmit={handleSubmit}
            className="flex items-center w-full h-10 rounded-xl bg-[#0d1119]/92 backdrop-blur-md border border-white/12 focus-within:border-orange-500/70 transition-colors"
          >
            <Search className="w-4 h-4 text-slate-400 ml-2.5 shrink-0" />
            <input
              type="text"
              value={query}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder={
                domainMode === 'gun'
                  ? 'Search firearms (m4, ak-47, glock...)'
                  : 'Search (gtr, 911, supra) or @glb...'
              }
              className="w-full min-w-0 bg-transparent px-2 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
              aria-label="Search vehicles, auto-build specs, or run @glb command"
            />
            <button
              type="submit"
              disabled={isGenerating}
              className="mr-1.5 px-2.5 h-7 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-xs font-semibold text-slate-950 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
            >
              {isGlbCommand
                ? '@glb'
                : isGenerating
                  ? 'Building...'
                  : domainMode === 'gun'
                    ? 'Find'
                    : 'Build'}
            </button>
          </form>

          {dropdownOpen && (
            <div className="absolute left-0 right-0 top-11 max-h-72 overflow-y-auto rounded-xl bg-[#0d1119] border border-white/14 shadow-2xl py-1 z-50">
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

              {!isGlbCommand && domainMode === 'vehicle' && trimmed.length >= 2 && !hasExact && (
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
                      Resolves specs, OEM paints &amp; trims via{' '}
                      {aiConfig.apiKey ? aiConfig.provider.toUpperCase() + ' AI' : 'Smart Classifier'}
                    </div>
                  </div>
                  <span className="font-mono-num text-[11px] text-orange-400 shrink-0">Enter</span>
                </button>
              )}

              {filtered.slice(0, 35).map((item) => {
                const active = item.id === activeVehicle.id;
                const glbCount = variantsByVehicle[item.id]?.length || 0;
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
                      <div className="text-xs sm:text-sm font-medium truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {item.make} · {isGunSpec(item) ? item.caliber : item.categoryLabel}
                        {glbCount > 0 ? ` · ${glbCount}× GLB` : ''}
                      </div>
                    </div>
                    <span className="font-mono-num text-xs text-slate-300 tabular-nums shrink-0">
                      {isGunSpec(item) ? `${item.fireRateRpm} RPM` : `${item.specs.hp} HP`}
                    </span>
                  </button>
                );
              })}

              {filtered.length === 0 && !isGlbCommand && trimmed.length < 2 && (
                <div className="px-3 py-3 text-xs text-slate-400">
                  {domainMode === 'gun'
                    ? 'Search a firearm (e.g. “m4”, “ak-47”, “glock”) or type '
                    : 'Type any car or motorcycle (e.g. “gtr”, “911”) or type '}
                  <span className="font-mono-num text-sky-300">@glb</span> to attach a 3D model.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Items 3–10: Garage, Showcase, Wireframe, X-Ray, Exploded View, Shine/Unshine, +.glb, Settings */}
        <div className="flex items-center gap-1.5 ml-auto overflow-x-auto no-scrollbar flex-nowrap shrink-0 max-w-[calc(100vw-210px)] sm:max-w-none">
          {/* 3. Garage / Armory Button Pill (with catalog count badge) */}
          <button
            type="button"
            onClick={onOpenGarage}
            title={domainMode === 'gun' ? 'Open Forza-Style Visual Armory Gallery' : 'Open Forza-Style Visual Garage Gallery'}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 h-10 rounded-xl bg-orange-500/16 hover:bg-orange-500/26 border border-orange-500/50 text-xs font-semibold text-orange-200 hover:text-white whitespace-nowrap shrink-0 backdrop-blur-md transition-colors cursor-pointer"
          >
            {domainMode === 'gun' ? (
              <Crosshair className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            ) : (
              <LayoutGrid className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            )}
            <span>{domainMode === 'gun' ? 'Armory' : 'Garage'}</span>
            <span className="font-mono-num tabular-nums text-[11px] text-orange-300/90">
              ({catalog.length})
            </span>
          </button>

          {/* 4, 5, 6: Showcase | Wireframe | X-Ray */}
          <div className="flex items-center p-1 h-10 rounded-xl bg-[#0d1119]/92 backdrop-blur-md border border-white/12 shrink-0">
            <button
              type="button"
              onClick={() => onViewModeChange('showcase')}
              className={`flex items-center gap-1.5 px-2 sm:px-2.5 h-8 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                viewMode === 'showcase'
                  ? 'bg-white/15 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Box className="w-3.5 h-3.5 shrink-0" />
              <span>Showcase</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('wireframe')}
              className={`flex items-center gap-1.5 px-2 sm:px-2.5 h-8 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                viewMode === 'wireframe'
                  ? 'bg-sky-500/22 text-sky-300'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Grid3x3 className="w-3.5 h-3.5 shrink-0" />
              <span>Wireframe</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('xray')}
              className={`flex items-center gap-1.5 px-2 sm:px-2.5 h-8 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                viewMode === 'xray'
                  ? 'bg-orange-500/22 text-orange-300'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              <span>X-Ray</span>
            </button>
          </div>

          {/* 7. Exploded View */}
          <button
            type="button"
            onClick={onToggleExploded}
            aria-pressed={exploded}
            className={`flex items-center gap-1.5 px-2.5 h-10 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 backdrop-blur-md transition-colors cursor-pointer ${
              exploded
                ? 'bg-orange-500/22 border-orange-500/60 text-orange-200'
                : 'bg-[#0d1119]/92 border-white/12 text-slate-200 hover:border-white/25'
            }`}
          >
            <Expand className="w-3.5 h-3.5 shrink-0" />
            <span>Exploded View</span>
          </button>

          {/* 7b. Global Vehicle | Gun mode pill */}
          <div className="flex items-center p-1 h-10 rounded-xl bg-[#0d1119]/92 backdrop-blur-md border border-white/12 shrink-0">
            <button
              type="button"
              onClick={() => onDomainModeChange('vehicle')}
              aria-pressed={domainMode === 'vehicle'}
              title="Vehicle mode — Garage, Showroom & Drive"
              className={`flex items-center gap-1 h-8 px-2 rounded-lg text-[11px] font-bold uppercase tracking-wide whitespace-nowrap transition-colors cursor-pointer ${
                domainMode === 'vehicle'
                  ? 'bg-white text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Car className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Vehicle</span>
            </button>
            <button
              type="button"
              onClick={() => onDomainModeChange('gun')}
              aria-pressed={domainMode === 'gun'}
              title="Gun mode — Armory, Showroom & Firing Range"
              className={`flex items-center gap-1 h-8 px-2 rounded-lg text-[11px] font-bold uppercase tracking-wide whitespace-nowrap transition-colors cursor-pointer ${
                domainMode === 'gun'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Gun</span>
            </button>
          </div>

          {/* 8. Shine / Unshine Toggle */}
          <button
            type="button"
            onClick={onToggleShineMode}
            aria-pressed={shineMode}
            title={
              shineMode
                ? 'Shine ON: High-Gloss Clearcoat & Cinematic Bloom (Click for Unshine)'
                : 'Unshine: Satin Glare-Free CAD & Track Mode (Click for Shine ON)'
            }
            className={`flex items-center gap-1.5 px-2.5 h-10 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 backdrop-blur-md transition-colors cursor-pointer ${
              shineMode
                ? 'bg-amber-400/18 border-amber-400/55 text-amber-200 hover:bg-amber-400/28'
                : 'bg-[#0d1119]/92 border-white/12 text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            {shineMode ? (
              <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            ) : (
              <SunDim className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span>{shineMode ? 'Shine' : 'Unshine'}</span>
          </button>

          {/* 9. +.glb Button */}
          <button
            type="button"
            onClick={() => onOpenGlbModal()}
            title="Attach, search, or import Sketchfab creator .glb 3D models (@glb)"
            className="flex items-center gap-1.5 px-2.5 h-10 rounded-xl bg-[#0d1119]/92 backdrop-blur-md border border-sky-400/35 hover:border-sky-300 text-xs font-medium text-sky-200 hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <PackagePlus className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>+.glb</span>
          </button>

          {/* 9b. Photo Mode Button */}
          <button
            type="button"
            onClick={onOpenPhotoMode}
            title="Photo Mode — FOV, Exposure, Color Grading Filters & High-Res PNG Export (P)"
            aria-label="Open Photo Mode"
            className="flex items-center gap-1.5 px-2.5 h-10 rounded-xl bg-[#0d1119]/92 backdrop-blur-md border border-white/12 hover:border-orange-400/60 text-xs font-medium text-slate-200 hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span>Photo</span>
          </button>

          {/* 10. Settings Gear Icon */}
          <button
            type="button"
            onClick={onOpenSettings}
            title="AI & .glb Settings"
            aria-label="AI & .glb Settings"
            className="flex items-center justify-center w-10 h-10 rounded-xl bg-[#0d1119]/92 backdrop-blur-md border border-white/12 text-slate-200 hover:border-white/25 hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
