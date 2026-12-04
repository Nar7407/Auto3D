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
    <>
      {/* Compact Upper-Left Vehicle Name Display Directly Below ☰ Menu Icon */}
      <div className="fixed top-[62px] left-3 sm:left-4 z-20 pointer-events-none max-w-[46vw] sm:max-w-[40vw]">
        <div className="inline-flex flex-col bg-[#0d1119]/78 backdrop-blur-md border border-white/10 rounded-xl px-3 py-1.5 sm:px-3.5 sm:py-2 shadow-xl max-w-full">
          <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.14em] text-orange-400/95 leading-tight truncate">
            {vehicle.make} <span className="text-slate-500 mx-0.5">•</span> {vehicle.categoryLabel}
          </div>
          <h1 className="font-display font-bold text-sm sm:text-lg text-white tracking-tight leading-snug truncate mt-0.5">
            {vehicle.name}
          </h1>
        </div>
      </div>

      {/* Compact Upper-Right 4-Stat Telemetry Card — Leaves 85%+ of Viewport Unobstructed */}
      <div className="fixed top-[62px] right-3 sm:right-4 z-20 pointer-events-none">
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5 bg-[#0d1119]/88 backdrop-blur-md border border-white/10 rounded-xl px-2.5 py-1.5 sm:px-3.5 sm:py-2 shadow-xl">
          <div className="min-w-[54px] sm:min-w-[68px]">
            <div className="text-[9px] sm:text-[10px] tracking-wider text-slate-400">POWER</div>
            <div className="font-mono-num tabular-nums text-xs sm:text-base font-bold text-white leading-tight">
              {Math.round(display.hp).toLocaleString()}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">HP</span>
            </div>
          </div>
          <div className="min-w-[48px] sm:min-w-[60px] border-l border-white/10 pl-1.5 sm:pl-2.5">
            <div className="text-[9px] sm:text-[10px] tracking-wider text-slate-400">0-100</div>
            <div className="font-mono-num tabular-nums text-xs sm:text-base font-bold text-orange-400 leading-tight">
              {display.zeroToSixty.toFixed(1)}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">s</span>
            </div>
          </div>
          <div className="min-w-[58px] sm:min-w-[74px] border-l border-white/10 pl-1.5 sm:pl-2.5">
            <div className="text-[9px] sm:text-[10px] tracking-wider text-slate-400">TOP SPEED</div>
            <div className="font-mono-num tabular-nums text-xs sm:text-base font-bold text-white leading-tight">
              {topSpeedKmh}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">km/h</span>
            </div>
          </div>
          <div className="min-w-[54px] sm:min-w-[68px] border-l border-white/10 pl-1.5 sm:pl-2.5">
            <div className="text-[9px] sm:text-[10px] tracking-wider text-slate-400">WEIGHT</div>
            <div className="font-mono-num tabular-nums text-xs sm:text-base font-bold text-white leading-tight">
              {Math.round(display.weightLbs).toLocaleString()}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5">lb</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
