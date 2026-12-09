import React from 'react';
import { Car, Crosshair, Menu, PackagePlus, X } from 'lucide-react';
import type { DomainMode, GunSpec } from '../types/vehicle';

interface ArmoryDrawerProps {
  open: boolean;
  guns: GunSpec[];
  activeGun: GunSpec;
  finishIndex: number;
  onClose: () => void;
  domainMode: DomainMode;
  onDomainModeChange: (mode: DomainMode) => void;
  onSelectGun: (gun: GunSpec) => void;
  onSelectFinish: (idx: number) => void;
  onOpenAddGlb: () => void;
}

export const ArmoryDrawer: React.FC<ArmoryDrawerProps> = ({
  open,
  guns,
  activeGun,
  finishIndex,
  onClose,
  domainMode,
  onDomainModeChange,
  onSelectGun,
  onSelectFinish,
  onOpenAddGlb,
}) => {
  if (!open) return null;
  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="fixed left-0 top-0 bottom-0 z-50 w-[320px] max-w-[86vw] bg-[#0b0f18]/97 border-r border-white/12 backdrop-blur-xl flex flex-col text-slate-100"
        role="dialog"
        aria-modal="true"
        aria-label="Armory drawer"
      >
        <div className="shrink-0 px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wider">
            <Menu className="w-4 h-4 text-amber-400" /> Armory
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/16 flex items-center justify-center cursor-pointer"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Vehicle | Gun mode toggle */}
        <div className="shrink-0 px-4 py-3 border-b border-white/10">
          <div className="flex p-1 rounded-xl bg-white/[0.06] border border-white/10">
            <button
              type="button"
              onClick={() => onDomainModeChange('vehicle')}
              className={`flex-1 h-8 rounded-lg text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer ${
                domainMode === 'vehicle' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Car className="w-3.5 h-3.5" /> Vehicle
            </button>
            <button
              type="button"
              onClick={() => onDomainModeChange('gun')}
              className={`flex-1 h-8 rounded-lg text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer ${
                domainMode === 'gun' ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" /> Gun
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {guns.map((gun) => {
            const active = gun.id === activeGun.id;
            const idx = active ? finishIndex : 0;
            const paint = gun.paints[idx] || gun.paints[0];
            return (
              <button
                key={gun.id}
                type="button"
                onClick={() => onSelectGun(gun)}
                className={`w-full text-left rounded-xl border px-3 py-2.5 transition-colors cursor-pointer flex items-center gap-3 ${
                  active
                    ? 'bg-amber-400/15 border-amber-400/60'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07] hover:border-white/20'
                }`}
              >
                <span
                  className="w-8 h-8 rounded-lg border border-white/15 shrink-0"
                  style={{ backgroundColor: paint?.hex || '#222' }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] uppercase tracking-wider text-slate-400 truncate">{gun.make}</span>
                  <span className="block text-sm font-bold text-white truncate">{gun.name}</span>
                  <span className="block text-[10px] font-mono-num text-amber-300/90 truncate">{gun.caliber}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="shrink-0 border-t border-white/10 p-4">
          <div className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-300 mb-2">
            Cerakote Finish · {activeGun.paints[finishIndex]?.name}
          </div>
          <div className="flex flex-wrap gap-2">
            {activeGun.paints.map((paint, idx) => (
              <button
                key={paint.paintCode}
                type="button"
                onClick={() => onSelectFinish(idx)}
                title={`${paint.name} (${paint.finish})`}
                aria-label={`Select finish ${paint.name}`}
                className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                  idx === finishIndex ? 'border-amber-400 scale-110' : 'border-white/25 hover:scale-105'
                }`}
                style={{ backgroundColor: paint.hex }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onOpenAddGlb}
            className="mt-3 w-full h-9 rounded-lg bg-emerald-500/18 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <PackagePlus className="w-3.5 h-3.5" /> Attach .glb to {activeGun.name}
          </button>
        </div>
      </aside>
    </>
  );
};
