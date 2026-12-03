import React from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Gauge,
  RotateCw,
  Share2,
} from 'lucide-react';
import type { VehicleSpec } from '../types/vehicle';

interface BottomConfiguratorProps {
  vehicle: VehicleSpec;
  paintIndex: number;
  trimIndex: number;
  compact: boolean;
  turntable: boolean;
  shareCopied: boolean;
  onSelectPaint: (idx: number) => void;
  onSelectTrim: (idx: number) => void;
  onToggleCompact: () => void;
  onPrevVehicle: () => void;
  onNextVehicle: () => void;
  onToggleTurntable: () => void;
  onShare: () => void;
  onDriveIt: () => void;
}

function formatPrice(price: number): string {
  if (price >= 1000000) return `$${(price / 1000000).toFixed(2)}M`;
  return `$${Math.round(price).toLocaleString()}`;
}

export const BottomConfigurator: React.FC<BottomConfiguratorProps> = ({
  vehicle,
  paintIndex,
  trimIndex,
  compact,
  turntable,
  shareCopied,
  onSelectPaint,
  onSelectTrim,
  onToggleCompact,
  onPrevVehicle,
  onNextVehicle,
  onToggleTurntable,
  onShare,
  onDriveIt,
}) => {
  const activePaint = vehicle.paints[paintIndex] || vehicle.paints[0];

  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 pointer-events-none px-2.5 pb-2.5 sm:px-5 sm:pb-4">
      <div className="max-w-[1180px] mx-auto flex flex-col items-center">
        {/* Compact / Expand Specs & Trims Toggle Handle */}
        <button
          type="button"
          onClick={onToggleCompact}
          className="pointer-events-auto mb-1.5 px-3 py-1 rounded-lg bg-[#0d1119]/92 border border-white/12 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
        >
          {compact ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{compact ? 'Expand Specs / Trims' : 'Compact Dock'}</span>
        </button>

        {/* Bottom Configurator Dock */}
        <div className="pointer-events-auto w-full rounded-2xl bg-[#0d1119]/95 border border-white/12 px-3 py-2.5 sm:px-4 sm:py-3 shadow-2xl flex flex-col lg:flex-row lg:items-center gap-2.5 lg:gap-4">
          {/* Compact Mode Bar (Default on Mobile: Paint Swatches + Prev/Next + Share + Drive It) */}
          {compact ? (
            <div className="flex items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                {vehicle.paints.map((p, idx) => {
                  const active = idx === paintIndex;
                  return (
                    <button
                      key={`${p.name}-${idx}`}
                      type="button"
                      onClick={() => onSelectPaint(idx)}
                      title={p.name}
                      aria-label={`Paint ${p.name}`}
                      style={{ backgroundColor: p.hex }}
                      className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full border-2 shrink-0 transition-transform cursor-pointer ${
                        active
                          ? 'border-white scale-110 ring-2 ring-orange-500/70'
                          : 'border-white/25 hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onPrevVehicle}
                  title="Previous Vehicle"
                  aria-label="Previous Vehicle"
                  className="w-8 h-9 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onNextVehicle}
                  title="Next Vehicle"
                  aria-label="Next Vehicle"
                  className="w-8 h-9 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onShare}
                  title="Copy shareable link"
                  aria-label="Share configuration"
                  className={`w-8 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                    shareCopied
                      ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                      : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
                  }`}
                >
                  {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={onDriveIt}
                  className="px-3.5 h-9 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-display font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-lg shadow-orange-500/30 transition-colors cursor-pointer shrink-0"
                >
                  <Gauge className="w-4 h-4" />
                  <span>Drive It</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Expanded Mode: Paint Swatches */}
              <div className="shrink-0">
                <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
                  <span className="uppercase tracking-wider text-slate-400">Factory Finish</span>
                  <span className="font-medium text-slate-200 truncate max-w-[140px]">
                    {activePaint?.name}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {vehicle.paints.map((p, idx) => {
                    const active = idx === paintIndex;
                    return (
                      <button
                        key={`${p.name}-${idx}`}
                        type="button"
                        onClick={() => onSelectPaint(idx)}
                        title={p.name}
                        aria-label={`Paint ${p.name}`}
                        style={{ backgroundColor: p.hex }}
                        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 transition-transform cursor-pointer ${
                          active
                            ? 'border-white scale-110 ring-2 ring-orange-500/70'
                            : 'border-white/25 hover:scale-105'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="hidden lg:block w-px h-11 bg-white/10 shrink-0" />

              {/* Horizontally Scrollable Trim Selector Row (Zero Clipping) */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span className="uppercase tracking-wider text-slate-400">Trim &amp; Spec</span>
                  <span className="font-mono-num text-slate-300">{vehicle.drivetrain}</span>
                </div>
                <div className="flex items-center flex-nowrap gap-2 overflow-x-auto no-scrollbar pb-0.5 w-full">
                  {vehicle.trims.map((tr, idx) => {
                    const active = idx === trimIndex;
                    return (
                      <button
                        key={`${tr.name}-${idx}`}
                        type="button"
                        onClick={() => onSelectTrim(idx)}
                        className={`px-3 py-1.5 rounded-xl border text-left transition-colors shrink-0 cursor-pointer ${
                          active
                            ? 'bg-orange-500/18 border-orange-500/70 text-white'
                            : 'bg-white/[0.04] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="text-xs font-semibold leading-tight whitespace-nowrap">
                          {tr.name}
                        </div>
                        <div className="font-mono-num text-[11px] text-slate-400 mt-0.5 whitespace-nowrap">
                          {formatPrice(tr.price)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="hidden lg:block w-px h-11 bg-white/10 shrink-0" />

              {/* Navigation, Turntable, Share & Drive It CTA */}
              <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onPrevVehicle}
                    title="Previous Vehicle"
                    aria-label="Previous Vehicle"
                    className="w-9 h-10 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onNextVehicle}
                    title="Next Vehicle"
                    aria-label="Next Vehicle"
                    className="w-9 h-10 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onToggleTurntable}
                    title="Toggle Turntable"
                    aria-label="Toggle Turntable"
                    className={`w-9 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                      turntable
                        ? 'bg-white/14 border-white/25 text-white'
                        : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onShare}
                    title="Copy shareable link"
                    className={`px-2.5 h-10 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                      shareCopied
                        ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                        : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
                    }`}
                  >
                    {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{shareCopied ? 'Copied' : 'Share'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onDriveIt}
                  className="px-4 sm:px-5 h-10 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-display font-bold text-sm flex items-center gap-2 shadow-lg shadow-orange-500/30 transition-colors cursor-pointer shrink-0"
                >
                  <Gauge className="w-4 h-4" />
                  <span>Drive It</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
