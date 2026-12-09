import React from 'react';
import { isGunSpec, type GunSpec, type VehicleSpec } from '../types/vehicle';

interface GunHudProps {
  gun: GunSpec;
  finishName: string;
}

export const GunHud: React.FC<GunHudProps> = ({ gun, finishName }) => {
  return (
    <>
      {/* Upper-right ballistic telemetry */}
      <div className="fixed top-[62px] right-3 sm:right-4 z-20 pointer-events-none">
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5 bg-[#0d1119]/88 backdrop-blur-md border border-white/10 rounded-xl px-2.5 py-1.5 sm:px-3.5 sm:py-2 shadow-xl">
          <div className="min-w-[58px] sm:min-w-[74px]">
            <div className="text-[9px] sm:text-[10px] tracking-wider text-slate-400">CALIBER</div>
            <div className="font-mono-num tabular-nums text-[11px] sm:text-sm font-bold text-white leading-tight">
              {gun.caliber}
            </div>
          </div>
          <div className="min-w-[52px] sm:min-w-[64px] border-l border-white/10 pl-1.5 sm:pl-2.5">
            <div className="text-[9px] sm:text-[10px] tracking-wider text-slate-400">FIRE RATE</div>
            <div className="font-mono-num tabular-nums text-xs sm:text-base font-bold text-amber-300 leading-tight">
              {gun.fireRateRpm}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">rpm</span>
            </div>
          </div>
          <div className="min-w-[58px] sm:min-w-[72px] border-l border-white/10 pl-1.5 sm:pl-2.5">
            <div className="text-[9px] sm:text-[10px] tracking-wider text-slate-400">MUZZLE VEL.</div>
            <div className="font-mono-num tabular-nums text-xs sm:text-base font-bold text-white leading-tight">
              {gun.muzzleVelocity}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">m/s</span>
            </div>
          </div>
          <div className="min-w-[52px] sm:min-w-[64px] border-l border-white/10 pl-1.5 sm:pl-2.5">
            <div className="text-[9px] sm:text-[10px] tracking-wider text-slate-400">WEIGHT</div>
            <div className="font-mono-num tabular-nums text-xs sm:text-base font-bold text-white leading-tight">
              {gun.weightKg}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">kg</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export function asGun(spec: VehicleSpec): GunSpec | null {
  return isGunSpec(spec) ? spec : null;
}
