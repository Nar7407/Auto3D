import React, { useEffect, useRef, useState } from 'react';
import { getEffectiveSpecs } from '../data/vehicleCatalog';
import type { VehicleSpec } from '../types/vehicle';

interface VehicleHudProps {
  vehicle: VehicleSpec;
  trimIndex: number;
}

export const VehicleHud: React.FC<VehicleHudProps> = ({ vehicle, trimIndex }) => {
  const target = getEffectiveSpecs(vehicle, trimIndex);
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    let rafId = 0;
    const animate = () => {
      const c = currentRef.current;
      const lerp = 0.16;
      const next = {
        hp: c.hp + (target.hp - c.hp) * lerp,
        zeroToSixty: c.zeroToSixty + (target.zeroToSixty - c.zeroToSixty) * lerp,
        topSpeedMph: c.topSpeedMph + (target.topSpeedMph - c.topSpeedMph) * lerp,
        weightLbs: c.weightLbs + (target.weightLbs - c.weightLbs) * lerp,
      };
      const done =
        Math.abs(next.hp - target.hp) < 0.6 &&
        Math.abs(next.zeroToSixty - target.zeroToSixty) < 0.02 &&
        Math.abs(next.topSpeedMph - target.topSpeedMph) < 0.4 &&
        Math.abs(next.weightLbs - target.weightLbs) < 1.2;

      if (done) {
        currentRef.current = target;
        setDisplay(target);
        return;
      }
      currentRef.current = next;
      setDisplay(next);
      rafId = window.requestAnimationFrame(animate);
    };
    rafId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(rafId);
  }, [target.hp, target.zeroToSixty, target.topSpeedMph, target.weightLbs]);

  const topSpeedKmh = Math.round(display.topSpeedMph * 1.60934);

  return (
    <div className="fixed top-[156px] sm:top-[164px] lg:top-[104px] left-2.5 right-2.5 sm:left-4 sm:right-4 lg:left-5 lg:right-5 z-20 pointer-events-none flex flex-col lg:flex-row lg:items-start lg:justify-between gap-1.5 lg:gap-3 max-w-[1600px] mx-auto">
      {/* Compact Vehicle Title & Badge */}
      <div className="max-w-md">
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] sm:text-[11px] font-mono-num uppercase tracking-wider text-orange-400">
          <span>{vehicle.make}</span>
          <span className="text-slate-600">/</span>
          <span className="text-slate-300">{vehicle.categoryLabel}</span>
          <span className="hidden sm:inline text-slate-600">/</span>
          <span className="hidden sm:inline text-slate-400">{vehicle.engineDesc}</span>
        </div>
        <h1 className="font-display text-lg sm:text-xl lg:text-3xl font-bold tracking-tight text-white leading-tight mt-0.5 drop-shadow">
          {vehicle.name}
        </h1>
        <p className="hidden lg:block text-xs text-slate-300/90 mt-1 max-w-sm leading-snug">
          {vehicle.tagline}
        </p>
      </div>

      {/* Compact Non-Overlapping 4-Stat Strip */}
      <div className="grid grid-cols-4 gap-1 sm:gap-2 self-start bg-[#0d1119]/88 border border-white/10 rounded-xl px-2 py-1.5 sm:px-3.5 sm:py-2 max-w-full">
        <div className="min-w-[54px] sm:min-w-[70px]">
          <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400">Power</div>
          <div className="font-mono-num text-xs sm:text-base lg:text-lg font-bold text-white leading-tight">
            {Math.round(display.hp).toLocaleString()}
            <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">HP</span>
          </div>
        </div>
        <div className="min-w-[50px] sm:min-w-[64px] border-l border-white/10 pl-1.5 sm:pl-2">
          <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400">0–100</div>
          <div className="font-mono-num text-xs sm:text-base lg:text-lg font-bold text-orange-400 leading-tight">
            {display.zeroToSixty.toFixed(1)}
            <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">s</span>
          </div>
        </div>
        <div className="min-w-[58px] sm:min-w-[76px] border-l border-white/10 pl-1.5 sm:pl-2">
          <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400">Top Speed</div>
          <div className="font-mono-num text-xs sm:text-base lg:text-lg font-bold text-white leading-tight">
            {topSpeedKmh}
            <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">km/h</span>
          </div>
        </div>
        <div className="min-w-[56px] sm:min-w-[72px] border-l border-white/10 pl-1.5 sm:pl-2">
          <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400">Weight</div>
          <div className="font-mono-num text-xs sm:text-base lg:text-lg font-bold text-white leading-tight">
            {Math.round(display.weightLbs).toLocaleString()}
            <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">lb</span>
          </div>
        </div>
      </div>
    </div>
  );
};
