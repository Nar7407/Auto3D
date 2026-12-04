import React from 'react';
import {
  Compass,
  Cpu,
  Eye,
  Flame,
  Grid3X3,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Ruler,
  ScanEye,
  Scissors,
  Waves,
  Wind,
  X,
  ZoomIn,
} from 'lucide-react';
import type { VehicleLoadedInfo } from '../engine/ShowroomScene';
import type {
  CurvatureVisualMode,
  ExplodedMicroNode,
  SubAssemblyKey,
  ViewMode,
  WireframeSubMode,
  XRayCutawayAxis,
  XRaySubsystem,
  XRayVisualStyle,
} from '../types/vehicle';

interface InspectionOverlaysProps {
  viewMode: ViewMode;
  wireframeSubMode: WireframeSubMode;
  curvatureMode: CurvatureVisualMode;
  showNormals: boolean;
  exploded: boolean;
  explodeAmount: number;
  explodeAutoPlay: boolean;
  explodeZoomLink: boolean;
  explodeZoomTier: 0 | 1 | 2 | 3;
  focusedMicroNode: ExplodedMicroNode | null;
  showDimensions: boolean;
  selectedPartKey: SubAssemblyKey | null;
  isolatePartKey: SubAssemblyKey | null;
  windTunnel: boolean;
  xrayFilters: Record<XRaySubsystem, boolean>;
  xrayCutaway: number;
  xrayAxis: XRayCutawayAxis;
  xrayStyle: XRayVisualStyle;
  loadedInfo: VehicleLoadedInfo | null;
  onChangeWireframeSubMode: (sub: WireframeSubMode) => void;
  onChangeCurvatureMode: (mode: CurvatureVisualMode) => void;
  onToggleShowNormals: () => void;
  onChangeExplodeAmount: (val: number) => void;
  onToggleExplodeAutoPlay: () => void;
  onToggleExplodeZoomLink: () => void;
  onToggleShowDimensions: () => void;
  onReassembleAll: () => void;
  onClearSelectedPart: () => void;
  onClearMicroNode: () => void;
  onToggleIsolatePart: (key: SubAssemblyKey) => void;
  onToggleWindTunnel: () => void;
  onToggleXraySubsystem: (sub: XRaySubsystem) => void;
  onChangeXrayCutaway: (val: number) => void;
  onChangeXrayAxis: (axis: XRayCutawayAxis) => void;
  onChangeXrayStyle: (style: XRayVisualStyle) => void;
}

const WIREFRAME_SUBMODES: Array<{
  id: WireframeSubMode;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'cad', label: 'CAD Mesh', Icon: Grid3X3 },
  { id: 'zebra', label: 'Curvature', Icon: Waves },
  { id: 'aero', label: 'Wind-Tunnel', Icon: Wind },
];

const XRAY_ITEMS: Array<{
  id: XRaySubsystem;
  label: string;
  color: string;
}> = [
  { id: 'engine', label: 'Powertrain & Exhaust', color: '#ff6b00' },
  { id: 'battery', label: 'Cooling / HV Battery', color: '#00e5ff' },
  { id: 'frame', label: 'Chassis Frame', color: '#10b981' },
  { id: 'suspension', label: 'Suspension & Brakes', color: '#f43f5e' },
];

const CUTAWAY_AXES: Array<{ id: XRayCutawayAxis; label: string }> = [
  { id: 'x', label: 'Longitudinal X' },
  { id: 'z', label: 'Cross-Section Z' },
  { id: 'y', label: 'Horizontal Y' },
];

export const InspectionOverlays: React.FC<InspectionOverlaysProps> = ({
  viewMode,
  wireframeSubMode,
  curvatureMode,
  showNormals,
  exploded,
  explodeAmount,
  explodeAutoPlay,
  explodeZoomLink,
  explodeZoomTier,
  focusedMicroNode,
  showDimensions,
  selectedPartKey,
  isolatePartKey,
  windTunnel,
  xrayFilters,
  xrayCutaway,
  xrayAxis,
  xrayStyle,
  loadedInfo,
  onChangeWireframeSubMode,
  onChangeCurvatureMode,
  onToggleShowNormals,
  onChangeExplodeAmount,
  onToggleExplodeAutoPlay,
  onToggleExplodeZoomLink,
  onToggleShowDimensions,
  onReassembleAll,
  onClearSelectedPart,
  onClearMicroNode,
  onToggleIsolatePart,
  onToggleWindTunnel,
  onToggleXraySubsystem,
  onChangeXrayCutaway,
  onChangeXrayAxis,
  onChangeXrayStyle,
}) => {
  const selectedInfo =
    exploded && selectedPartKey && loadedInfo?.partInfos?.[selectedPartKey]
      ? loadedInfo.partInfos[selectedPartKey]
      : null;

  const pct = Math.round(explodeAmount * 100);
  const activeTier = explodeZoomTier > 0 ? explodeZoomTier : pct <= 35 ? 1 : pct <= 68 ? 2 : 3;

  return (
    <>
      {/* 1. Zoom-Driven 3-Tier Mechanical Teardown Timeline + Auto-Play + Zoom-Link + CAD Dimensions */}
      {exploded && (
        <div className="fixed bottom-[98px] md:bottom-[94px] left-1/2 -translate-x-1/2 z-20 pointer-events-auto rounded-2xl bg-[#0d1119]/94 backdrop-blur-md border border-orange-500/45 px-3.5 py-2.5 shadow-2xl w-[320px] sm:w-[495px] max-w-[94vw]">
          <div className="flex items-center justify-between gap-1 text-[10px] font-mono-num tracking-wide mb-1.5">
            <span className={activeTier === 1 ? 'text-orange-300 font-bold' : 'text-slate-500'}>
              Tier 1 · Macro Panels
            </span>
            <span className={activeTier === 2 ? 'text-emerald-300 font-bold' : 'text-slate-500'}>
              Tier 2 · Subsystems
            </span>
            <span className={activeTier === 3 ? 'text-sky-300 font-bold' : 'text-slate-500'}>
              Tier 3 · Micro Hardware
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleExplodeAutoPlay}
              title={explodeAutoPlay ? 'Pause Teardown Demo' : 'Auto-Play Teardown Demo'}
              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                explodeAutoPlay
                  ? 'bg-orange-500 border-orange-300 text-slate-950'
                  : 'bg-white/[0.06] hover:bg-white/14 border-white/14 text-slate-100'
              }`}
            >
              {explodeAutoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={onToggleExplodeZoomLink}
              title="Link scroll-wheel zoom depth to 3-Tier hierarchical teardown"
              className={`px-2 h-7 rounded-lg border text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                explodeZoomLink && !explodeAutoPlay
                  ? 'bg-cyan-500 border-cyan-300 text-slate-950'
                  : 'bg-white/[0.05] hover:bg-white/12 border-white/14 text-slate-300'
              }`}
            >
              <ZoomIn className="w-3 h-3" />
              <span className="hidden sm:inline">Zoom-Link</span>
            </button>

            <input
              type="range"
              min={0}
              max={100}
              value={pct}
              onChange={(e) => onChangeExplodeAmount(Number(e.target.value) / 100)}
              aria-label="3-Tier Mechanical Teardown separation"
              className="flex-1 accent-orange-500 h-1.5 cursor-pointer"
            />

            <span className="font-mono-num tabular-nums text-xs font-bold text-white w-9 text-right shrink-0">
              {pct}%
            </span>

            <button
              type="button"
              onClick={onToggleShowDimensions}
              title="Toggle 3D CAD Blueprint Dimensions"
              className={`px-2 h-7 rounded-lg border text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                showDimensions
                  ? 'bg-sky-500 border-sky-300 text-slate-950'
                  : 'bg-white/[0.05] hover:bg-white/12 border-white/14 text-slate-300'
              }`}
            >
              <Ruler className="w-3 h-3" />
              <span className="hidden sm:inline">Dims</span>
            </button>

            <button
              type="button"
              onClick={onReassembleAll}
              title="Reassemble All Parts"
              className="px-2 h-7 rounded-lg border border-white/14 bg-white/[0.05] hover:bg-white/12 text-[11px] font-semibold text-slate-200 flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>
      )}

      {/* 2A. Floating Factory Service Manual Card (Tier 3 Micro-Component Focus with Isolate Part 10%) */}
      {exploded && focusedMicroNode && (
        <div className="fixed right-3 sm:right-4 top-[130px] z-25 pointer-events-auto w-[282px] sm:w-[318px] rounded-2xl bg-[#0d1119]/95 backdrop-blur-md border border-cyan-400/55 p-3.5 shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-cyan-300">
                <Cpu className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate">
                  Tier {focusedMicroNode.tier} · {focusedMicroNode.parentSystem}
                </span>
              </div>
              <h3 className="font-display font-bold text-sm text-white leading-snug mt-0.5">
                {focusedMicroNode.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClearMicroNode}
              aria-label="Close service manual card"
              className="w-6 h-6 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl bg-white/[0.04] border border-white/8 p-2.5 text-[11px]">
            <div>
              <div className="text-[10px] text-slate-400">Component Weight</div>
              <div className="font-mono-num tabular-nums font-bold text-white mt-0.5">
                {focusedMicroNode.weightKg} kg
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Alloy / Composite</div>
              <div className="font-medium text-slate-200 mt-0.5 leading-tight">
                {focusedMicroNode.material}
              </div>
            </div>
            <div className="col-span-2 pt-1.5 border-t border-white/8">
              <div className="text-[10px] text-slate-400">Operating Spec</div>
              <div className="font-mono-num text-[11px] font-semibold text-amber-300 mt-0.5">
                {focusedMicroNode.operatingSpec}
              </div>
            </div>
          </div>

          <p className="mt-2.5 text-[11px] leading-relaxed text-slate-300">
            {focusedMicroNode.notes}
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onToggleIsolatePart(focusedMicroNode.parentPartKey)}
              className={`h-8 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isolatePartKey === focusedMicroNode.parentPartKey
                  ? 'bg-sky-500 border-sky-300 text-slate-950'
                  : 'bg-white/[0.06] hover:bg-white/12 border-white/14 text-slate-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>
                {isolatePartKey === focusedMicroNode.parentPartKey ? 'Isolated (10%)' : 'Isolate Part'}
              </span>
            </button>
            <button
              type="button"
              onClick={onReassembleAll}
              className="h-8 rounded-xl border border-orange-500/45 bg-orange-500/15 hover:bg-orange-500/25 text-orange-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reassemble</span>
            </button>
          </div>

          <div className="mt-2 flex items-center text-[10px] text-cyan-300/80 pt-2 border-t border-white/8">
            <ScanEye className="w-3 h-3 mr-1.5 shrink-0" />
            <span>Scroll to zoom tiers · Click any callout</span>
          </div>
        </div>
      )}

      {/* 2B. Macro Sub-Assembly Service Manual Card */}
      {selectedInfo && !focusedMicroNode && (
        <div className="fixed right-3 sm:right-4 top-[130px] z-25 pointer-events-auto w-[276px] sm:w-[310px] rounded-2xl bg-[#0d1119]/95 backdrop-blur-md border border-sky-400/45 p-3.5 shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-sky-400">
                {selectedInfo.subsystem}
              </div>
              <h3 className="font-display font-bold text-sm text-white leading-snug mt-0.5">
                {selectedInfo.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClearSelectedPart}
              aria-label="Close part inspection"
              className="w-6 h-6 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl bg-white/[0.04] border border-white/8 p-2.5 text-[11px]">
            <div>
              <div className="text-[10px] text-slate-400">Component Weight</div>
              <div className="font-mono-num tabular-nums font-bold text-white mt-0.5">
                {selectedInfo.weightKg} kg
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Alloy / Composite</div>
              <div className="font-medium text-slate-200 mt-0.5 leading-tight">
                {selectedInfo.material}
              </div>
            </div>
            <div className="col-span-2 pt-1.5 border-t border-white/8">
              <div className="text-[10px] text-slate-400">Operating Spec</div>
              <div className="font-mono-num text-[11px] font-semibold text-amber-300 mt-0.5">
                {selectedInfo.operatingSpec}
              </div>
            </div>
          </div>

          <p className="mt-2.5 text-[11px] leading-relaxed text-slate-300">
            {selectedInfo.notes}
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onToggleIsolatePart(selectedInfo.key)}
              className={`h-8 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isolatePartKey === selectedInfo.key
                  ? 'bg-sky-500 border-sky-300 text-slate-950'
                  : 'bg-white/[0.06] hover:bg-white/12 border-white/14 text-slate-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{isolatePartKey === selectedInfo.key ? 'Isolated (10%)' : 'Isolate Part'}</span>
            </button>
            <button
              type="button"
              onClick={onReassembleAll}
              className="h-8 rounded-xl border border-orange-500/45 bg-orange-500/15 hover:bg-orange-500/25 text-orange-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reassemble</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. Wireframe CAD Surface Inspector, Curvature Heatmap & Wind-Tunnel Aero Panel */}
      {viewMode === 'wireframe' && loadedInfo && (
        <div className="fixed right-3 sm:right-4 bottom-[68px] z-20 pointer-events-auto w-[274px] sm:w-[298px] rounded-2xl bg-[#0d1119]/95 backdrop-blur-md border border-sky-400/35 p-3 shadow-2xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-sky-300">
              CAD Surface &amp; Aero Inspector
            </span>
            <span className="font-mono-num text-[11px] text-slate-400">
              {loadedInfo.isGlb ? 'GLB' : 'CAD'}
            </span>
          </div>

          {/* 3 Switchable Sub-Modes: CAD Mesh | Curvature | Wind-Tunnel */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10 mb-2.5">
            {WIREFRAME_SUBMODES.map(({ id, label, Icon }) => {
              const active = wireframeSubMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeWireframeSubMode(id)}
                  className={`h-7 rounded-lg text-[10px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-white/8'
                  }`}
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Sub-Mode A Controls: Mesh Density & Outward Normal Vector Needles Toggle */}
          {wireframeSubMode === 'cad' && (
            <button
              type="button"
              onClick={onToggleShowNormals}
              aria-pressed={showNormals}
              className={`mb-2.5 w-full h-8 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                showNormals
                  ? 'bg-cyan-500 border-cyan-300 text-slate-950'
                  : 'bg-white/[0.05] hover:bg-white/12 border-white/14 text-slate-200'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{showNormals ? 'Normal Vectors: ON' : 'Show Surface Normals'}</span>
            </button>
          )}

          {/* Sub-Mode B Controls: Zebra Reflection Stripes vs Curvature Stress Heatmap */}
          {wireframeSubMode === 'zebra' && (
            <div className="mb-2.5 space-y-2">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10">
                <button
                  type="button"
                  onClick={() => onChangeCurvatureMode('zebra')}
                  className={`h-7 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    curvatureMode === 'zebra'
                      ? 'bg-white text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Zebra Stripes
                </button>
                <button
                  type="button"
                  onClick={() => onChangeCurvatureMode('heatmap')}
                  className={`h-7 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    curvatureMode === 'heatmap'
                      ? 'bg-fuchsia-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Curvature Map
                </button>
              </div>
              {curvatureMode === 'heatmap' && (
                <div className="rounded-lg bg-white/[0.04] border border-white/8 px-2 py-1.5">
                  <div className="flex items-center justify-between text-[10px] text-slate-300 mb-1">
                    <span>Class-A Smooth</span>
                    <span className="text-fuchsia-300 font-semibold">Aero Crease</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-gradient-to-r from-[#082f49] via-[#0ea5e9] via-[#6366f1] to-[#ec4899]" />
                </div>
              )}
            </div>
          )}

          {/* Live Aero & Mesh Telemetry Grid */}
          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-num tabular-nums">
            <div className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 border border-white/8">
              <div className="text-[10px] text-slate-400">Drag Coeff</div>
              <div className="text-sky-300 font-bold">Cd {loadedInfo.meshTelemetry.dragCd.toFixed(2)}</div>
            </div>
            <div className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 border border-white/8">
              <div className="text-[10px] text-slate-400">Downforce @250</div>
              <div className="text-amber-300 font-bold">{loadedInfo.meshTelemetry.downforce250Kg} kg</div>
            </div>
            <div className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 border border-white/8">
              <div className="text-[10px] text-slate-400">Frontal Area</div>
              <div className="text-emerald-300 font-bold">{loadedInfo.meshTelemetry.frontalAreaM2} m²</div>
            </div>
            <div className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 border border-white/8">
              <div className="text-[10px] text-slate-400">Triangles</div>
              <div className="text-white font-bold">{loadedInfo.meshTelemetry.triangles.toLocaleString()}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleWindTunnel}
            className={`mt-2.5 w-full h-8 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              windTunnel || wireframeSubMode === 'aero'
                ? 'bg-sky-500 border-sky-300 text-slate-950'
                : 'bg-white/[0.05] hover:bg-white/12 border-white/14 text-slate-200'
            }`}
          >
            <Wind className="w-3.5 h-3.5" />
            <span>
              {windTunnel || wireframeSubMode === 'aero'
                ? '128+ Airflow & Vortices: ON'
                : 'Overlay Wind-Tunnel Flow'}
            </span>
          </button>
        </div>
      )}

      {/* 4. Next-Gen X-Ray Engineering Scanner (3-Axis Solid-Paint Cutaway + Flow + Thermal) */}
      {viewMode === 'xray' && (
        <div className="fixed right-3 sm:right-4 bottom-[68px] z-20 pointer-events-auto rounded-2xl bg-[#0d1119]/95 backdrop-blur-md border border-sky-400/35 p-3 shadow-2xl w-[274px] sm:w-[298px]">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10 mb-2.5">
            <button
              type="button"
              onClick={() => onChangeXrayStyle('structural')}
              className={`h-7 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                xrayStyle === 'structural'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Structural</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeXrayStyle('thermal')}
              className={`h-7 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                xrayStyle === 'thermal'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Thermal Load</span>
            </button>
          </div>

          {xrayStyle === 'thermal' && (
            <div className="mb-2.5 rounded-lg bg-white/[0.04] border border-white/8 px-2 py-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-300 mb-1">
                <span>45°C Aero</span>
                <span>420°C Rotors</span>
                <span className="text-orange-300 font-bold">940°C Core</span>
              </div>
              <div className="h-2 w-full rounded-full bg-gradient-to-r from-blue-700 via-cyan-400 via-emerald-400 via-amber-400 to-red-500" />
            </div>
          )}

          <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 mb-2.5">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="flex items-center gap-1.5 text-[11px] text-cyan-300 font-semibold">
                <Scissors className="w-3 h-3" />
                <span>Cutaway Plane</span>
              </span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono-num tabular-nums text-[11px] font-bold text-white">
                  {Math.round(xrayCutaway * 100)}%
                </span>
                {xrayCutaway > 0.01 && (
                  <button
                    type="button"
                    onClick={() => onChangeXrayCutaway(0)}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(xrayCutaway * 100)}
              onChange={(e) => onChangeXrayCutaway(Number(e.target.value) / 100)}
              aria-label="3D Cutaway Plane Slice"
              className="w-full accent-cyan-400 h-1.5 cursor-pointer"
            />

            <div className="grid grid-cols-3 gap-1 mt-2">
              {CUTAWAY_AXES.map((ax) => (
                <button
                  key={ax.id}
                  type="button"
                  onClick={() => onChangeXrayAxis(ax.id)}
                  className={`h-6 rounded-md border text-[9px] font-mono-num font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    xrayAxis === ax.id
                      ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                      : 'bg-transparent border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {ax.label}
                </button>
              ))}
            </div>
          </div>

          <div className="text-[11px] font-medium text-slate-400 mb-1.5">
            Subsystem Isolation
          </div>
          <div className="space-y-1">
            {XRAY_ITEMS.map((item) => {
              const active = xrayFilters[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onToggleXraySubsystem(item.id)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-[11px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/[0.07] border-white/18 text-slate-100'
                      : 'bg-transparent border-white/6 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{
                        backgroundColor: item.color,
                        opacity: active ? 1 : 0.25,
                      }}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono-num text-[10px] shrink-0">
                    {active ? 'ON' : 'OFF'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
};
