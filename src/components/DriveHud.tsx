import React, { useMemo } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  CloudFog,
  CloudRain,
  Flame,
  Flag,
  Gauge,
  Moon,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  SunDim,
  Sunset,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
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
  DigitalDriveControlKey,
  DriveCameraMode,
  DriveEnvironmentId,
  DriveModeId,
  DriveTelemetry,
  DriveWeatherId,
  VehicleSpec,
} from '../types/vehicle';

interface DriveHudProps {
  vehicle: VehicleSpec;
  trimIndex: number;
  telemetry: DriveTelemetry;
  driveEnvironment: DriveEnvironmentId;
  driveMode: DriveModeId;
  driveWeather: DriveWeatherId;
  useKmh: boolean;
  cameraMode: DriveCameraMode;
  tractionControl: boolean;
  audioEnabled: boolean;
  shineMode: boolean;
  onChangeEnvironment: (env: DriveEnvironmentId) => void;
  onChangeDriveMode: (mode: DriveModeId) => void;
  onChangeDriveWeather: (weather: DriveWeatherId) => void;
  onToggleUnit: () => void;
  onChangeCameraMode: (mode: DriveCameraMode) => void;
  onToggleTractionControl: () => void;
  onToggleAudio: () => void;
  onToggleShineMode: () => void;
  onReset: () => void;
  onReturnShowroom: () => void;
  onTouchControl: (key: DigitalDriveControlKey, active: boolean) => void;
}

const ENV_LIST: Array<{ id: DriveEnvironmentId; label: string }> = [
  { id: 'race_circuit', label: 'Race Circuit' },
  { id: 'coastal_highway', label: 'Coastal Highway' },
  { id: 'alpine_snow', label: 'Alpine Snow' },
  { id: 'desert_dunes', label: 'Desert Dunes' },
  { id: 'night_neon_city', label: 'Night Neon City' },
];

const CAMERA_MODES: Array<{ id: DriveCameraMode; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'hood', label: 'Hood' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'wheel', label: 'Wheel' },
];

const DRIVE_MODES: Array<{ id: DriveModeId; label: string; activeClass: string }> = [
  { id: 'comfort', label: 'Comfort', activeClass: 'bg-emerald-500 text-slate-950' },
  { id: 'sport', label: 'Sport', activeClass: 'bg-orange-500 text-slate-950' },
  { id: 'track', label: 'Track / Drift', activeClass: 'bg-rose-500 text-white' },
];

const WEATHER_LIST: Array<{
  id: DriveWeatherId;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'golden_sunset', label: 'Sunset', Icon: Sunset },
  { id: 'clear_noon', label: 'Noon', Icon: Sun },
  { id: 'midnight', label: 'Midnight', Icon: Moon },
  { id: 'rainstorm', label: 'Rain', Icon: CloudRain },
  { id: 'dense_fog', label: 'Fog', Icon: CloudFog },
];

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatLapTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

export const DriveHud: React.FC<DriveHudProps> = ({
  vehicle,
  trimIndex,
  telemetry,
  driveEnvironment,
  driveMode,
  driveWeather,
  useKmh,
  cameraMode,
  tractionControl,
  audioEnabled,
  shineMode,
  onChangeEnvironment,
  onChangeDriveMode,
  onChangeDriveWeather,
  onToggleUnit,
  onChangeCameraMode,
  onToggleTractionControl,
  onToggleAudio,
  onToggleShineMode,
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

  const gBallX = 24 + Math.max(-18, Math.min(18, (telemetry.lateralG / 1.8) * 18));
  const gBallY = 24 + Math.max(-18, Math.min(18, (telemetry.longitudinalG / 1.8) * 18));
  const totalG = Math.hypot(telemetry.lateralG, telemetry.longitudinalG);

  const bindPress = (key: DigitalDriveControlKey) => ({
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

  const shiftLedCount = 10;
  const litLeds = Math.round(telemetry.rpmNorm * shiftLedCount);

  const trapSpeedDisplay = telemetry.speedTrapFlash
    ? useKmh
      ? telemetry.speedTrapFlash.speedKmh
      : Math.round(telemetry.speedTrapFlash.speedKmh * 0.621371)
    : 0;
  const trapRecordDisplay = useKmh
    ? telemetry.speedTrapRecordKmh
    : Math.round(telemetry.speedTrapRecordKmh * 0.621371);

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 lg:p-5">
      {/* Top-Center Event Banners: Speed Trap Flash / Launch Control / Active Drift Zone */}
      <div className="fixed top-3 left-1/2 -translate-x-1/2 z-40 pointer-events-none flex flex-col items-center gap-1.5">
        {telemetry.speedTrapFlash && (
          <div className="rounded-xl bg-[#0d1119]/96 border border-cyan-400/75 px-4 py-2 shadow-2xl flex items-center gap-3">
            <Gauge className="w-5 h-5 text-cyan-300 shrink-0" />
            <div className="font-mono-num">
              <div className="text-[10px] uppercase tracking-wider text-cyan-300 font-bold">
                {telemetry.speedTrapFlash.gateName}
                {telemetry.speedTrapFlash.isRecord && (
                  <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-bold">
                    NEW RECORD
                  </span>
                )}
              </div>
              <div className="text-lg font-bold text-white leading-tight">
                {trapSpeedDisplay} {useKmh ? 'KM/H' : 'MPH'}
              </div>
            </div>
          </div>
        )}

        {telemetry.launchControlActive && (
          <div className="rounded-xl bg-[#0d1119]/96 border border-orange-400/80 px-3.5 py-1.5 shadow-2xl flex items-center gap-2 font-mono-num">
            <Zap className="w-4 h-4 text-orange-400 shrink-0" />
            <span className="text-xs font-bold text-orange-300 tracking-wide">
              LAUNCH CONTROL · {telemetry.launchRpm.toLocaleString()} RPM
            </span>
            <span className="text-[10px] text-slate-300 uppercase hidden sm:inline">
              Release Brake
            </span>
          </div>
        )}

        {(telemetry.activeDriftPoints > 0 || telemetry.inDriftZone) && (
          <div className="rounded-xl bg-[#0d1119]/95 border border-amber-400/70 px-3.5 py-1.5 shadow-xl flex items-center gap-2.5 font-mono-num">
            <Flame className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-[11px] font-bold text-amber-300 uppercase">
              {telemetry.inDriftZone ? 'DRIFT ZONE 2x' : 'DRIFT'}
            </span>
            {telemetry.activeDriftPoints > 0 && (
              <span className="text-sm font-bold text-white">
                +{telemetry.activeDriftPoints.toLocaleString()} PTS
              </span>
            )}
          </div>
        )}
      </div>

      {/* Top Drive Bar + Drive Modes + Weather + 4-Cam + 5-World Switcher + Mini-Map */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1.5 min-w-0 max-w-[calc(100vw-138px)] sm:max-w-[calc(100vw-192px)]">
          {/* Vehicle Title + Drive Mode Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="pointer-events-auto rounded-xl bg-[#0d1119]/95 border border-white/14 px-3 py-1.5 max-w-[260px] sm:max-w-sm flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-display font-bold text-xs sm:text-sm text-white leading-tight truncate">
                  {vehicle.name}
                </div>
                <div className="text-[10px] font-mono-num text-slate-300 mt-0.5 truncate">
                  {eff.hp} HP · {vehicle.drivetrain} · {activePreset.label}
                </div>
              </div>
              {cameraMode === 'orbit' && (
                <span className="hidden sm:inline-block shrink-0 px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-[10px] font-mono-num text-sky-300">
                  Drag to Orbit
                </span>
              )}
            </div>

            {/* 3-Mode Driving Calibration (Comfort | Sport | Track / Drift) */}
            <div className="pointer-events-auto flex items-center rounded-xl bg-[#0d1119]/95 border border-white/14 p-0.5">
              {DRIVE_MODES.map((dm) => {
                const active = dm.id === driveMode;
                return (
                  <button
                    key={dm.id}
                    type="button"
                    onClick={() => onChangeDriveMode(dm.id)}
                    title="Press M to cycle Driving Mode"
                    className={`px-2 sm:px-2.5 h-7 rounded-lg text-[10px] sm:text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? dm.activeClass
                        : 'text-slate-300 hover:text-white hover:bg-white/8'
                    }`}
                  >
                    {dm.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action Controls Row */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <div className="flex items-center rounded-xl bg-[#0d1119]/95 border border-white/14 p-0.5">
              <span className="px-1.5 text-slate-400 hidden sm:flex items-center" title="Press C to cycle camera">
                <Camera className="w-3.5 h-3.5" />
              </span>
              {CAMERA_MODES.map((cm) => {
                const active = cm.id === cameraMode;
                return (
                  <button
                    key={cm.id}
                    type="button"
                    onClick={() => onChangeCameraMode(cm.id)}
                    className={`px-2 sm:px-2.5 h-7 rounded-lg text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-white/8'
                    }`}
                  >
                    {cm.label}
                  </button>
                );
              })}
            </div>

            {/* Dynamic Time & Weather Switcher */}
            <div className="flex items-center rounded-xl bg-[#0d1119]/95 border border-white/14 p-0.5">
              {WEATHER_LIST.map(({ id, label, Icon }) => {
                const active = id === driveWeather;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeDriveWeather(id)}
                    title={`Weather / Time: ${label}`}
                    className={`px-2 h-7 rounded-lg text-[10px] sm:text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-white/8'
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span className="hidden md:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleTractionControl}
              title="Toggle Traction Control (T)"
              className={`px-2.5 h-8 rounded-xl border text-[11px] font-bold font-mono-num flex items-center gap-1.5 transition-colors cursor-pointer ${
                tractionControl && driveMode !== 'track'
                  ? 'bg-[#0d1119]/95 border-emerald-400/45 text-emerald-300 hover:border-emerald-300'
                  : 'bg-amber-500/20 border-amber-400 text-amber-200 hover:bg-amber-500/30'
              }`}
            >
              {tractionControl && driveMode !== 'track' ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5" />
              )}
              <span>{tractionControl && driveMode !== 'track' ? 'TC ON' : 'TC OFF'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleShineMode}
              aria-pressed={shineMode}
              title={
                shineMode
                  ? 'Shine ON: High-Gloss Clearcoat & Cinematic Bloom (Click for Unshine)'
                  : 'Unshine: Satin Glare-Free Track Mode (Click for Shine ON)'
              }
              className={`px-2.5 h-8 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                shineMode
                  ? 'bg-amber-400/20 border-amber-400/55 text-amber-200 hover:bg-amber-400/30'
                  : 'bg-[#0d1119]/95 border-slate-500/45 text-slate-300 hover:border-white/30 hover:text-white'
              }`}
            >
              {shineMode ? (
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              ) : (
                <SunDim className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>{shineMode ? 'Shine ON' : 'Unshine'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAudio}
              className="px-2.5 h-8 rounded-xl bg-[#0d1119]/95 border border-white/14 text-[11px] font-medium text-slate-100 hover:border-white/25 flex items-center gap-1.5 cursor-pointer"
            >
              {audioEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span className="hidden xl:inline">{audioEnabled ? 'Audio' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={onReset}
              className="px-2.5 h-8 rounded-xl bg-[#0d1119]/95 border border-white/14 text-[11px] font-medium text-slate-100 hover:border-white/25 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            <button
              type="button"
              onClick={onReturnShowroom}
              className="px-3 h-8 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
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
                      : 'bg-[#0d1119]/94 border-white/12 text-slate-300 hover:text-white hover:border-white/28'
                  }`}
                >
                  {env.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Top-Right: Mini-Map Radar + Lap Timer + Speed Trap & Drift Score */}
        <div className="pointer-events-auto shrink-0 flex flex-col items-end gap-1.5">
          <div className="rounded-2xl bg-[#0d1119]/95 border border-white/14 p-2 shadow-2xl flex flex-col items-center">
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
                  if (b.kind === 'traffic') {
                    return (
                      <rect
                        key={i}
                        x={bx - 1.4}
                        y={by - 1.4}
                        width="2.8"
                        height="2.8"
                        fill="#e2e8f0"
                      />
                    );
                  }
                  if (b.kind === 'speedtrap') {
                    return (
                      <rect
                        key={i}
                        x={bx - 2}
                        y={by - 2}
                        width="4"
                        height="4"
                        fill="#22d3ee"
                        transform={`rotate(45 ${bx} ${by})`}
                      />
                    );
                  }
                  if (b.kind === 'driftzone') {
                    return (
                      <circle
                        key={i}
                        cx={bx}
                        cy={by}
                        r="3"
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth="1.2"
                      />
                    );
                  }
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

          {/* Live Race Circuit Lap / Sector Timer */}
          {telemetry.onRaceCircuit && (
            <div className="rounded-xl bg-[#0d1119]/95 border border-orange-500/40 px-2.5 py-1.5 shadow-xl font-mono-num text-[10px] w-[116px] sm:w-[142px]">
              <div className="flex items-center justify-between text-orange-300 font-bold mb-0.5">
                <span className="flex items-center gap-1">
                  <Flag className="w-3 h-3" />
                  <span>LAP {telemetry.lapNumber}</span>
                </span>
                <span className="text-white">{formatLapTime(telemetry.currentLapSec)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>BEST</span>
                <span className="text-emerald-300 font-semibold">
                  {telemetry.bestLapSec !== null ? formatLapTime(telemetry.bestLapSec) : '--:--.-'}
                </span>
              </div>
            </div>
          )}

          {/* Speed Trap Personal Record & Drift Score Card */}
          <div className="rounded-xl bg-[#0d1119]/95 border border-white/12 px-2.5 py-1.5 shadow-xl font-mono-num text-[10px] w-[116px] sm:w-[142px] space-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-cyan-300 flex items-center gap-1">
                <Trophy className="w-2.5 h-2.5" />
                <span>TRAP</span>
              </span>
              <span className="text-white font-bold">
                {trapRecordDisplay > 0 ? `${trapRecordDisplay} ${useKmh ? 'km/h' : 'mph'}` : '--'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-amber-300">DRIFT</span>
              <span className="text-white font-bold">{telemetry.driftScore.toLocaleString()}</span>
            </div>
            {telemetry.propsKnocked > 0 && (
              <div className="flex items-center justify-between text-slate-400">
                <span>PROPS</span>
                <span className="text-orange-300 font-bold">{telemetry.propsKnocked}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Area: Touch Controls + Telemetry Cluster (G-Force + Aero Downforce + Gear + Speed + LED RPM) */}
      <div className="flex items-end justify-between gap-2 sm:gap-3">
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 touch-none">
          <button
            type="button"
            aria-label="Steer Left"
            {...bindPress('left')}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#0d1119]/92 active:bg-orange-500/85 border border-white/18 flex items-center justify-center text-white select-none cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7" />
          </button>
          <button
            type="button"
            aria-label="Steer Right"
            {...bindPress('right')}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#0d1119]/92 active:bg-orange-500/85 border border-white/18 flex items-center justify-center text-white select-none cursor-pointer"
          >
            <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7" />
          </button>
        </div>

        {/* Center Telemetry Cluster */}
        <div className="pointer-events-auto rounded-2xl bg-[#0d1119]/95 border border-white/14 px-3 py-2 sm:px-4 sm:py-2.5 flex items-center gap-2.5 sm:gap-4 shadow-2xl">
          {/* Live 2D G-Force Meter + Drift Angle + Aero Downforce */}
          <div className="hidden lg:flex items-center gap-2.5 pr-3 border-r border-white/10">
            <div className="relative w-12 h-12 rounded-full bg-[#070a10] border border-white/14 shrink-0">
              <svg viewBox="0 0 48 48" className="w-full h-full">
                <circle cx="24" cy="24" r="18" fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="0.9" />
                <circle cx="24" cy="24" r="9" fill="none" stroke="rgba(148,163,184,0.14)" strokeWidth="0.8" />
                <line x1="24" y1="4" x2="24" y2="44" stroke="rgba(148,163,184,0.16)" strokeWidth="0.8" />
                <line x1="4" y1="24" x2="44" y2="24" stroke="rgba(148,163,184,0.16)" strokeWidth="0.8" />
                <circle
                  cx={gBallX.toFixed(1)}
                  cy={gBallY.toFixed(1)}
                  r="3.4"
                  fill={totalG > 1.0 ? '#f97316' : '#38bdf8'}
                />
              </svg>
            </div>
            <div className="font-mono-num text-[10px] leading-tight w-24">
              <div className="text-slate-400">
                G-LOAD <span className="text-white font-bold">{totalG.toFixed(1)}G</span>
              </div>
              <div className="text-slate-400 mt-0.5">
                AERO <span className="text-sky-300 font-bold">{telemetry.downforceKg} kg</span>
              </div>
              <div className={`mt-0.5 font-bold ${telemetry.driftAngleDeg >= 8 ? 'text-amber-300' : 'text-slate-500'}`}>
                DRIFT {telemetry.driftAngleDeg}°
              </div>
            </div>
          </div>

          {/* Gear Indicator */}
          <div className="flex flex-col items-center justify-center w-10 h-11 sm:w-11 sm:h-12 rounded-xl bg-white/[0.06] border border-white/10">
            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-slate-400">Gear</span>
            <span className="font-mono-num text-lg sm:text-xl font-bold text-orange-400 leading-none mt-0.5">
              {telemetry.gear}
            </span>
          </div>

          {/* Digital Speedometer + Unit Toggle */}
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

          {/* Multi-LED RPM Shift Lights + RPM Bar + Surface Telemetry */}
          <div className="hidden md:flex flex-col w-60">
            <div className="flex items-center gap-1 mb-1">
              {Array.from({ length: shiftLedCount }).map((_, idx) => {
                const active = idx < litLeds;
                const colorClass =
                  idx < 5
                    ? active
                      ? 'bg-emerald-400'
                      : 'bg-white/10'
                    : idx < 8
                      ? active
                        ? 'bg-amber-400'
                        : 'bg-white/10'
                      : active
                        ? 'bg-red-500'
                        : 'bg-white/10';
                return <span key={idx} className={`h-1.5 flex-1 rounded-sm ${colorClass}`} />;
              })}
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono-num mb-1 gap-2">
              <span className="text-slate-300">{telemetry.rpmText}</span>
              <span
                className={
                  telemetry.isAirborne
                    ? 'text-sky-300 font-bold'
                    : telemetry.isSliding
                      ? 'text-amber-300 font-bold'
                      : 'text-orange-300'
                }
              >
                {telemetry.surfaceStatus} · {telemetry.suspensionMm}mm
              </span>
            </div>

            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 via-orange-400 to-red-500 transition-[width] duration-75"
                style={{ width: `${Math.round(telemetry.rpmNorm * 100)}%` }}
              />
            </div>

            <div className="text-[10px] text-slate-400 mt-1 truncate">
              WASD · Space Drift · Hold Brk+Gas Launch · M Mode · C Cam
            </div>
          </div>
        </div>

        {/* Right Pedals (Mobile/Tablet) */}
        <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2 touch-none">
          <button
            type="button"
            aria-label="Handbrake Drift"
            {...bindPress('handbrake')}
            className="hidden sm:flex w-12 h-11 rounded-xl bg-[#0d1119]/92 active:bg-amber-500/85 border border-white/18 items-center justify-center text-[10px] font-bold uppercase tracking-wide text-slate-200 select-none cursor-pointer"
          >
            Drift
          </button>
          <button
            type="button"
            aria-label="Brake or Reverse"
            {...bindPress('brakeReverse')}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-red-950/88 active:bg-red-600 border border-red-400/35 flex items-center justify-center text-[11px] font-bold uppercase text-red-100 select-none cursor-pointer"
          >
            Brk
          </button>
          <button
            type="button"
            aria-label="Accelerate"
            {...bindPress('throttle')}
            className="w-13 h-15 sm:w-16 sm:h-18 rounded-2xl bg-orange-600/92 active:bg-orange-400 border border-orange-300/45 flex items-center justify-center text-xs font-bold uppercase text-slate-950 select-none cursor-pointer"
          >
            Gas
          </button>
        </div>
      </div>
    </div>
  );
};
