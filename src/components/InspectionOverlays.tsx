import React from 'react';
import {
  CheckCircle2,
  Eye,
  PackagePlus,
  Wind,
  X,
} from 'lucide-react';
import type { VehicleLoadedInfo } from '../engine/ShowroomScene';
import type {
  SubAssemblyKey,
  ViewMode,
  XRaySubsystem,
} from '../types/vehicle';

interface InspectionOverlaysProps {
  viewMode: ViewMode;
  exploded: boolean;
  explodeAmount: number;
  selectedPartKey: SubAssemblyKey | null;
  isolatePartKey: SubAssemblyKey | null;
  windTunnel: boolean;
  xrayFilters: Record<XRaySubsystem, boolean>;
  loadedInfo: VehicleLoadedInfo | null;
  onChangeExplodeAmount: (val: number) => void;
  onClearSelectedPart: () => void;
  onToggleIsolatePart: (key: SubAssemblyKey) => void;
  onToggleWindTunnel: () => void;
  onToggleXraySubsystem: (sub: XRaySubsystem) => void;
  onOpenGlbModal: () => void;
}

const XRAY_ITEMS: Array<{
  id: XRaySubsystem;
  label: string;
  color: string;
}> = [
  { id: 'engine', label: 'Powertrain & Exhaust', color: '#ff6b00' },
  { id: 'battery', label: 'Battery / Fuel / Cooling', color: '#00e5ff' },
  { id: 'frame', label: 'Chassis Frame & Driveline', color: '#10b981' },
  { id: 'suspension', label: 'Suspension, Brakes & Wheels', color: '#f43f5e' },
];

export const InspectionOverlays: React.FC<InspectionOverlaysProps> = ({
  viewMode,
  exploded,
  explodeAmount,
  selectedPartKey,
  isolatePartKey,
  windTunnel,
  xrayFilters,
  loadedInfo,
  onChangeExplodeAmount,
  onClearSelectedPart,
  onToggleIsolatePart,
  onToggleWindTunnel,
  onToggleXraySubsystem,
  onOpenGlbModal,
}) => {
  const selectedInfo =
    exploded && selectedPartKey && loadedInfo?.partInfos?.[selectedPartKey]
      ? loadedInfo.partInfos[selectedPartKey]
      : null;

  return (
    <>
      {/* 1. Exploded View 0%-100% Distance Slider */}
      {exploded && (
        <div className="fixed bottom-[154px] sm:bottom-[152px] left-1/2 -translate-x-1/2 z-20 pointer-events-auto rounded-xl bg-[#0d1119]/94 border border-orange-500/40 px-3.5 py-2 shadow-2xl flex items-center gap-3 w-[280px] sm:w-[340px]">
          <span className="font-mono-num text-[10px] uppercase tracking-wider text-orange-300 shrink-0">
            Explode
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(explodeAmount * 100)}
            onChange={(e) => onChangeExplodeAmount(Number(e.target.value) / 100)}
            aria-label="Explosion separation distance"
            className="flex-1 accent-orange-500 h-1.5 cursor-pointer"
          />
          <span className="font-mono-num text-xs font-bold text-white w-9 text-right shrink-0">
            {Math.round(explodeAmount * 100)}%
          </span>
        </div>
      )}

      {/* 2. Clickable Part Inspection Card (Exploded View) */}
      {selectedInfo && (
        <div className="fixed right-3 sm:right-5 top-[178px] sm:top-[152px] lg:top-[116px] z-25 pointer-events-auto w-[264px] sm:w-[292px] rounded-2xl bg-[#0d1119]/95 border border-sky-400/45 p-3.5 shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono-num text-[10px] uppercase tracking-wider text-sky-400">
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

          <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl bg-white/[0.04] border border-white/8 p-2 text-[11px]">
            <div>
              <div className="text-[9px] uppercase tracking-wider text-slate-400">Est. Mass</div>
              <div className="font-mono-num font-bold text-white mt-0.5">{selectedInfo.weightKg} kg</div>
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-wider text-slate-400">Material</div>
              <div className="font-medium text-slate-200 mt-0.5 leading-tight">{selectedInfo.material}</div>
            </div>
          </div>

          <p className="mt-2.5 text-[11px] leading-relaxed text-slate-300">
            {selectedInfo.notes}
          </p>

          <button
            type="button"
            onClick={() => onToggleIsolatePart(selectedInfo.key)}
            className={`mt-3 w-full h-8 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              isolatePartKey === selectedInfo.key
                ? 'bg-sky-500 border-sky-300 text-slate-950'
                : 'bg-white/[0.06] hover:bg-white/12 border-white/14 text-slate-100'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>
              {isolatePartKey === selectedInfo.key ? 'Showing Isolated Part' : 'Isolate Part (Dim Others)'}
            </span>
          </button>
        </div>
      )}

      {/* 3. CAD Wireframe Mesh & Aero Telemetry HUD + Wind Tunnel Toggle */}
      {viewMode === 'wireframe' && loadedInfo && (
        <div className="fixed right-3 sm:right-5 bottom-[154px] sm:bottom-[152px] z-20 pointer-events-auto w-[236px] sm:w-[258px] rounded-2xl bg-[#0d1119]/95 border border-sky-400/35 p-3 shadow-2xl">
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono-num text-[10px] uppercase tracking-wider text-sky-300 font-semibold">
              CAD Mesh &amp; Aero Telemetry
            </span>
            <span className="font-mono-num text-[10px] text-slate-400">
              {loadedInfo.isGlb ? 'GLB' : 'LOFT'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-num">
            <div className="rounded-lg bg-white/[0.04] px-2 py-1.5 border border-white/8">
              <div className="text-[9px] text-slate-400 uppercase">Triangles</div>
              <div className="text-white font-bold">{loadedInfo.meshTelemetry.triangles.toLocaleString()}</div>
            </div>
            <div className="rounded-lg bg-white/[0.04] px-2 py-1.5 border border-white/8">
              <div className="text-[9px] text-slate-400 uppercase">Vertices</div>
              <div className="text-white font-bold">{loadedInfo.meshTelemetry.vertices.toLocaleString()}</div>
            </div>
            <div className="rounded-lg bg-white/[0.04] px-2 py-1.5 border border-white/8">
              <div className="text-[9px] text-slate-400 uppercase">Drag Coeff</div>
              <div className="text-sky-300 font-bold">Cd {loadedInfo.meshTelemetry.dragCd.toFixed(2)}</div>
            </div>
            <div className="rounded-lg bg-white/[0.04] px-2 py-1.5 border border-white/8">
              <div className="text-[9px] text-slate-400 uppercase">Frontal Area</div>
              <div className="text-emerald-300 font-bold">{loadedInfo.meshTelemetry.frontalAreaM2} m²</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleWindTunnel}
            className={`mt-2.5 w-full h-8 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              windTunnel
                ? 'bg-sky-500 border-sky-300 text-slate-950'
                : 'bg-white/[0.05] hover:bg-white/12 border-white/14 text-slate-200'
            }`}
          >
            <Wind className="w-3.5 h-3.5" />
            <span>{windTunnel ? 'Wind Tunnel Flow: ON' : 'Wind Tunnel Streamlines'}</span>
          </button>
        </div>
      )}

      {/* 4. Multi-System Thermal X-Ray Interactive Filter Legend */}
      {viewMode === 'xray' && (
        <div className="fixed right-3 sm:right-5 bottom-[154px] sm:bottom-[152px] z-20 pointer-events-auto rounded-2xl bg-[#0d1119]/95 border border-white/14 p-3 shadow-2xl w-[236px] sm:w-[254px]">
          <div className="font-mono-num text-[10px] uppercase tracking-wider text-slate-400 mb-2">
            X-Ray Subsystem Filter
          </div>
          <div className="space-y-1.5">
            {XRAY_ITEMS.map((item) => {
              const active = xrayFilters[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onToggleXraySubsystem(item.id)}
                  className={`w-full px-2 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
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
                  <span className="font-mono-num text-[10px] uppercase shrink-0">
                    {active ? 'ON' : 'OFF'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 5. Compact .glb Model Status Action Badge (Showcase Mode) */}
      {viewMode === 'showcase' && !exploded && loadedInfo && (
        <button
          type="button"
          onClick={onOpenGlbModal}
          className={`fixed right-3 sm:right-5 bottom-[152px] sm:bottom-[150px] z-20 pointer-events-auto px-2.5 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 shadow-lg transition-colors cursor-pointer ${
            loadedInfo.isGlb
              ? 'bg-emerald-950/90 border-emerald-500/45 text-emerald-200 hover:border-emerald-300'
              : 'bg-[#0d1119]/92 border-white/14 text-slate-300 hover:border-sky-400/50 hover:text-white'
          }`}
        >
          {loadedInfo.isGlb ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Real .glb Active</span>
            </>
          ) : (
            <>
              <PackagePlus className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">Procedural Preview · Drop or @glb</span>
              <span className="sm:hidden">+ Attach .glb</span>
            </>
          )}
        </button>
      )}
    </>
  );
};
