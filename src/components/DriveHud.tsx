import React, { useMemo } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getEffectiveSpecs } from '../data/vehicleCatalog';
import {
  DRIVE_ENVIRONMENT_PRESETS,
  HIGHWAY_MAP_POINTS,
  JUMP_RAMPS,
  SPAWN_SPUR_Z_MAX,
  SPAWN_SPUR_Z_MIN,
} from '../engine/physics/DriveSimulator';
import type {
  DriveControlsInput,
  DriveEnvironmentId,
  DriveTelemetry,
  VehicleSpec,
} from '../types/vehicle';

interface DriveHudProps {
  vehicle: VehicleSpec;
  trimIndex: number;
  telemetry: DriveTelemetry;
  driveEnvironment: DriveEnvironmentId;
  useKmh: boolean;
  hoodCam: boolean;
  audioEnabled: boolean;
  onChangeEnvironment: (env: DriveEnvironmentId) => void;
  onToggleUnit: () => void;
  onToggleCam: () => void;
  onToggleAudio: () => void;
  onReset: () => void;
  onReturnShowroom: () => void;
  onTouchControl: (key: keyof DriveControlsInput, active: boolean) => void;
}

const ENV_LIST: Array<{ id: DriveEnvironmentId; label: string }> = [
  { id: 'race_circuit', label: 'Race Circuit' },
  { id: 'coastal_highway', label: 'Coastal Highway' },
  { id: 'alpine_snow', label: 'Alpine Snow' },
  { id: 'desert_dunes', label: 'Desert Dunes' },
  { id: 'night_neon_city', label: 'Night Neon City' },
];

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const DriveHud: React.FC<DriveHudProps> = ({
  vehicle,
  trimIndex,
  telemetry,
  driveEnvironment,
  useKmh,
  hoodCam,
  audioEnabled,
  onChangeEnvironment,
  onToggleUnit,
  onToggleCam,
  onToggleAudio,
  onReset,
  onReturnShowroom,
  onTouchControl,
}) => {
  const eff = getEffectiveSpecs(vehicle, trimIndex);
  const displaySpeed = useKmh ? telemetry.speedKmh : telemetry.speedMph;
  const activePreset = DRIVE_ENVIRONMENT_PRESETS[driveEnvironment];

  const mapScale = 0.064;
  const cx = 60;
  const cy = 60;

  const loopSvgPath = useMemo(() => {
    return (
      HIGHWAY_MAP_POINTS.map((p, idx) => {
        const sx = (cx + p.x * mapScale).toFixed(1);
        const sy = (cy - p.z * mapScale).toFixed(1);
        return `${idx === 0 ? 'M' : 'L'}${sx},${sy}`;
      }).join(' ') + ' Z'
    );
  }, []);

  const spurY1 = (cy - SPAWN_SPUR_Z_MIN * mapScale).toFixed(1);
  const spurY2 = (cy - SPAWN_SPUR_Z_MAX * mapScale).toFixed(1);

  const carMapX = Math.max(6, Math.min(114, cx + telemetry.x * mapScale));
  const carMapY = Math.max(6, Math.min(114, cy - telemetry.z * mapScale));
  const headingDeg = (telemetry.heading * 180) / Math.PI;

  const bindPress = (key: keyof DriveControlsInput) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onTouchControl(key, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      onTouchControl(key, false);
    },
    onPointerLeave: () => onTouchControl(key, false),
    onPointerCancel: () => onTouchControl(key, false),
  });

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 lg:p-5">
      {/* Top Drive Bar + 5-Environment Switcher + Top-Right Mini-Map Radar */}
      <div className="flex items-start justify-between gap-2">
        {/* Left: Vehicle Title + Action Controls + 5-World Switcher */}
        <div className="flex flex-col gap-1.5 sm:gap-2 min-w-0 max-w-[calc(100vw-134px)] sm:max-w-[calc(100vw-180px)]">
          <div className="pointer-events-auto rounded-xl bg-[#0d1119]/92 border border-white/12 px-3 py-1.5 sm:px-3.5 sm:py-2 max-w-[260px] sm:max-w-md">
            <div className="font-display font-bold text-xs sm:text-base text-white leading-tight truncate">
              {vehicle.name}
            </div>
            <div className="text-[10px] sm:text-[11px] font-mono-num text-slate-300 mt-0.5 truncate">
              {eff.hp} HP · {vehicle.drivetrain} · {activePreset.label}
            </div>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCam}
              className="px-2.5 sm:px-3 h-8 sm:h-9 rounded-xl bg-[#0d1119]/92 border border-white/12 text-[11px] sm:text-xs font-medium text-slate-100 hover:border-white/25 flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{hoodCam ? 'Hood Cam' : 'Chase Cam'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleAudio}
              className="px-2.5 sm:px-3 h-8 sm:h-9 rounded-xl bg-[#0d1119]/92 border border-white/12 text-[11px] sm:text-xs font-medium text-slate-100 hover:border-white/25 flex items-center gap-1.5 cursor-pointer"
            >
              {audioEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span className="hidden sm:inline">{audioEnabled ? 'Audio On' : 'Muted'}</span>
            </button>
            <button
              type="button"
              onClick={onReset}
              className="px-2.5 sm:px-3 h-8 sm:h-9 rounded-xl bg-[#0d1119]/92 border border-white/12 text-[11px] sm:text-xs font-medium text-slate-100 hover:border-white/25 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset (R)</span>
            </button>
            <button
              type="button"
              onClick={onReturnShowroom}
              className="px-3 sm:px-3.5 h-8 sm:h-9 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 text-[11px] sm:text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Showroom</span>
            </button>
          </div>

          {/* 5-Environment Dynamic World Switcher Bar */}
          <div className="pointer-events-auto flex items-center gap-1 overflow-x-auto whitespace-nowrap no-scrollbar flex-nowrap max-w-full py-0.5">
            {ENV_LIST.map((env) => {
              const active = env.id === driveEnvironment;
              return (
                <button
                  key={env.id}
                  type="button"
                  onClick={() => onChangeEnvironment(env.id)}
                  className={`px-2.5 h-7 rounded-lg border text-[11px] font-semibold whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                    active
                      ? 'bg-sky-500 border-sky-300 text-slate-950'
                      : 'bg-[#0d1119]/90 border-white/12 text-slate-300 hover:text-white hover:border-white/28'
                  }`}
                >
                  {env.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Top-Right: Open-World Mini-Map Radar + Drive Timer + Distance */}
        <div className="pointer-events-auto shrink-0 rounded-2xl bg-[#0d1119]/92 border border-white/14 p-2 shadow-2xl flex flex-col items-center">
          <div className="relative w-[100px] h-[100px] sm:w-[126px] sm:h-[126px] rounded-xl bg-[#070a10] border border-white/10 overflow-hidden">
            <svg viewBox="0 0 120 120" className="w-full h-full">
              <circle cx="60" cy="60" r="24" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="0.8" />
              <circle cx="60" cy="60" r="46" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="0.8" />
              <line x1="60" y1="0" x2="60" y2="120" stroke="rgba(148,163,184,0.08)" strokeWidth="0.7" />
              <line x1="0" y1="60" x2="120" y2="60" stroke="rgba(148,163,184,0.08)" strokeWidth="0.7" />

              <path
                d={loopSvgPath}
                fill="none"
                stroke="#38bdf8"
                strokeOpacity="0.65"
                strokeWidth="2.4"
              />
              <line
                x1={cx}
                y1={spurY1}
                x2={cx}
                y2={spurY2}
                stroke="#38bdf8"
                strokeOpacity="0.7"
                strokeWidth="2.2"
              />

              {JUMP_RAMPS.map((rm, i) => {
                const rx = cx + rm.x * mapScale;
                const ry = cy - rm.z * mapScale;
                return (
                  <rect
                    key={i}
                    x={rx - 1.7}
                    y={ry - 1.7}
                    width="3.4"
                    height="3.4"
                    fill="#fb923c"
                    transform={`rotate(45 ${rx} ${ry})`}
                  />
                );
              })}

              {telemetry.nearbyBlips.map((b, i) => {
                if (b.kind === 'ramp') return null;
                const bx = cx + (telemetry.x + b.dx) * mapScale;
                const by = cy - (telemetry.z + b.dz) * mapScale;
                if (bx < 3 || bx > 117 || by < 3 || by > 117) return null;
                return (
                  <circle
                    key={i}
                    cx={bx}
                    cy={by}
                    r="1.05"
                    fill="#94a3b8"
                    fillOpacity="0.55"
                  />
                );
              })}

              <g transform={`translate(${carMapX.toFixed(1)} ${carMapY.toFixed(1)}) rotate(${headingDeg.toFixed(1)})`}>
                <polygon
                  points="0,-5.5 4,4.5 0,2.2 -4,4.5"
                  fill="#f97316"
                  stroke="#ffffff"
                  strokeWidth="0.9"
                />
              </g>
            </svg>
            <span className="absolute top-1 left-1.5 font-mono-num text-[8px] font-bold text-slate-400">
              N
            </span>
          </div>

          <div className="w-full flex items-center justify-between gap-2 mt-1.5 px-1 font-mono-num text-[10px] sm:text-[11px]">
            <span className="text-slate-300">{formatTimer(telemetry.elapsedSeconds)}</span>
            <span className="text-sky-300 font-semibold">{telemetry.distanceKm.toFixed(2)} km</span>
          </div>
        </div>
      </div>

      {/* Bottom Area: Touch Controls (Mobile/Tablet) + Speedometer Cluster */}
      <div className="flex items-end justify-between gap-2 sm:gap-3">
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 touch-none">
          <button
            type="button"
            aria-label="Steer Left"
            {...bindPress('left')}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#0d1119]/82 active:bg-orange-500/85 border border-white/18 flex items-center justify-center text-white select-none cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7" />
          </button>
          <button
            type="button"
            aria-label="Steer Right"
            {...bindPress('right')}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#0d1119]/82 active:bg-orange-500/85 border border-white/18 flex items-center justify-center text-white select-none cursor-pointer"
          >
            <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7" />
          </button>
        </div>

        <div className="pointer-events-auto rounded-2xl bg-[#0d1119]/92 border border-white/14 px-3 py-2 sm:px-5 sm:py-3 flex items-center gap-2.5 sm:gap-4 shadow-2xl">
          <div className="flex flex-col items-center justify-center w-10 h-11 sm:w-11 sm:h-12 rounded-xl bg-white/[0.06] border border-white/10">
            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-slate-400">Gear</span>
            <span className="font-mono-num text-lg sm:text-xl font-bold text-orange-400 leading-none mt-0.5">
              {telemetry.gear}
            </span>
          </div>

          <div className="flex items-baseline gap-1.5 min-w-[82px] sm:min-w-[104px]">
            <span className="font-mono-num text-2xl sm:text-4xl font-bold text-white leading-none">
              {displaySpeed}
            </span>
            <button
              type="button"
              onClick={onToggleUnit}
              title="Switch KM/H or MPH"
              className="px-1.5 py-0.5 rounded bg-orange-500/20 hover:bg-orange-500/35 border border-orange-400/40 font-mono-num text-[10px] sm:text-[11px] font-bold text-orange-300 cursor-pointer"
            >
              {useKmh ? 'KM/H' : 'MPH'}
            </button>
          </div>

          <div className="hidden md:flex flex-col w-52">
            <div className="flex items-center justify-between text-[10px] font-mono-num mb-1 gap-2">
              <span className="text-slate-300">{telemetry.rpmText}</span>
              <span className={telemetry.isAirborne ? 'text-sky-300 font-bold' : 'text-orange-300'}>
                {telemetry.surfaceStatus} · {telemetry.suspensionMm}mm
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 via-orange-400 to-red-500 transition-[width] duration-75"
                style={{ width: `${Math.round(telemetry.rpmNorm * 100)}%` }}
              />
            </div>
            <div className="text-[10px] text-slate-400 mt-1">
              WASD / Arrows · Space Drift · Jump Ramps North
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2 touch-none">
          <button
            type="button"
            aria-label="Handbrake Drift"
            {...bindPress('handbrake')}
            className="hidden sm:flex w-12 h-11 rounded-xl bg-[#0d1119]/82 active:bg-amber-500/85 border border-white/18 items-center justify-center text-[10px] font-bold uppercase tracking-wide text-slate-200 select-none cursor-pointer"
          >
            Drift
          </button>
          <button
            type="button"
            aria-label="Brake or Reverse"
            {...bindPress('brakeReverse')}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-red-950/78 active:bg-red-600 border border-red-400/35 flex items-center justify-center text-[11px] font-bold uppercase text-red-100 select-none cursor-pointer"
          >
            Brk
          </button>
          <button
            type="button"
            aria-label="Accelerate"
            {...bindPress('throttle')}
            className="w-13 h-15 sm:w-16 sm:h-18 rounded-2xl bg-orange-600/88 active:bg-orange-400 border border-orange-300/45 flex items-center justify-center text-xs font-bold uppercase text-slate-950 select-none cursor-pointer"
          >
            Gas
          </button>
        </div>
      </div>
    </div>
  );
};
