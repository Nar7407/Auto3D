import React from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Gauge,
  Lightbulb,
  Link2,
  RotateCcw,
  Save,
} from 'lucide-react';
import type { DomainMode, ShowroomCameraPreset, StudioRigId } from '../types/vehicle';

interface BottomConfiguratorProps {
  domainMode: DomainMode;
  studioRig: StudioRigId;
  cameraPreset: ShowroomCameraPreset;
  showcaseLights: boolean;
  shareCopied: boolean;
  savedBuildsCount: number;
  onChangeStudioRig: (rig: StudioRigId) => void;
  onSelectCameraPreset: (preset: ShowroomCameraPreset) => void;
  onToggleShowcaseLights: () => void;
  onPrevVehicle: () => void;
  onNextVehicle: () => void;
  onResetCamera: () => void;
  onSaveBuild: () => void;
  onOpenMyGarage: () => void;
  onShare: () => void;
  onDriveIt: () => void;
}

const STUDIO_RIGS: Array<{ id: StudioRigId; label: string }> = [
  { id: 'obsidian', label: 'Obsidian' },
  { id: 'daylight', label: 'Daylight' },
  { id: 'golden_hangar', label: 'Golden Hangar' },
];

const CAMERA_PRESETS: Array<{ id: ShowroomCameraPreset; label: string }> = [
  { id: 'front34', label: 'Front 3/4' },
  { id: 'side', label: 'Side' },
  { id: 'rear', label: 'Rear' },
  { id: 'top', label: 'Top' },
  { id: 'wheel', label: 'Wheel' },
];

const GUN_CAMERA_PRESETS: Array<{ id: ShowroomCameraPreset; label: string }> = [
  { id: 'gun34', label: '3/4 Profile' },
  { id: 'gunLeft', label: 'Left Side' },
  { id: 'gunMuzzle', label: 'Muzzle' },
  { id: 'gunReceiver', label: 'Receiver' },
  { id: 'gunMagazine', label: 'Magazine' },
];

export const BottomConfigurator: React.FC<BottomConfiguratorProps> = ({
  domainMode,
  studioRig,
  cameraPreset,
  showcaseLights,
  shareCopied,
  savedBuildsCount,
  onChangeStudioRig,
  onSelectCameraPreset,
  onToggleShowcaseLights,
  onPrevVehicle,
  onNextVehicle,
  onResetCamera,
  onSaveBuild,
  onOpenMyGarage,
  onShare,
  onDriveIt,
}) => {
  return (
    <div className="fixed bottom-3.5 sm:bottom-4 left-3 sm:left-4 right-3 sm:right-4 z-30 pointer-events-none flex items-end justify-between gap-2 max-w-[1640px] mx-auto">
      {/* Bottom-Left Corner: Prev/Next Vehicle + Reset Camera + Share */}
      <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
        <div className="flex items-center p-1 rounded-xl bg-[#0d1119]/90 backdrop-blur-md border border-white/12 shadow-xl">
          <button
            type="button"
            onClick={onPrevVehicle}
            title="Previous Vehicle"
            aria-label="Previous Vehicle"
            className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onNextVehicle}
            title="Next Vehicle"
            aria-label="Next Vehicle"
            className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-white/12 mx-0.5" />
          <button
            type="button"
            onClick={onResetCamera}
            title="Reset Camera (Front 3/4)"
            aria-label="Reset Camera"
            className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onSaveBuild}
            title="Save current paint, trim & model to My Garage"
            aria-label="Save current build to My Garage"
            className="w-8 h-8 rounded-lg hover:bg-orange-500/20 flex items-center justify-center text-orange-300 hover:text-orange-200 transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenMyGarage}
            title="Open My Garage saved builds"
            aria-label="Open My Garage saved builds"
            className="px-2 h-8 rounded-lg hover:bg-white/10 flex items-center gap-1 text-slate-200 hover:text-white text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Bookmark className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="hidden sm:inline">My Garage</span>
            {savedBuildsCount > 0 && (
              <span className="font-mono-num tabular-nums text-[10px] text-amber-300">
                {savedBuildsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onShare}
            title={shareCopied ? 'Link copied!' : 'Copy shareable link'}
            aria-label="Share configuration"
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              shareCopied
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'hover:bg-white/10 text-slate-200 hover:text-white'
            }`}
          >
            {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Bottom-Center: Two Compact Floating Segmented Rows (Lighting Presets + Camera Angles & Lights) */}
      <div className="pointer-events-auto hidden md:flex flex-col items-center gap-1.5 min-w-0">
        {/* Row 1: Studio Lighting Presets */}
        <div className="flex items-center p-1 rounded-xl bg-[#0d1119]/88 backdrop-blur-md border border-white/12 shadow-xl">
          {STUDIO_RIGS.map((rig) => {
            const active = rig.id === studioRig;
            return (
              <button
                key={rig.id}
                type="button"
                onClick={() => onChangeStudioRig(rig.id)}
                className={`px-2.5 h-7 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-white/8'
                }`}
              >
                {rig.label}
              </button>
            );
          })}
        </div>

        {/* Row 2: Camera Angle Presets + Lights ON/OFF */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0d1119]/88 backdrop-blur-md border border-white/12 shadow-xl">
          {(domainMode === 'gun' ? GUN_CAMERA_PRESETS : CAMERA_PRESETS).map((cp) => {
            const active = cp.id === cameraPreset;
            return (
              <button
                key={cp.id}
                type="button"
                onClick={() => onSelectCameraPreset(cp.id)}
                className={`px-2.5 h-7 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-white/8'
                }`}
              >
                {cp.label}
              </button>
            );
          })}

          <div className="w-px h-4 bg-white/12 mx-0.5" />

          <button
            type="button"
            onClick={onToggleShowcaseLights}
            title="Toggle Headlights & Taillights"
            className={`px-2.5 h-7 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
              showcaseLights
                ? 'bg-amber-400/22 text-amber-200 hover:bg-amber-400/32'
                : 'text-slate-400 hover:text-white hover:bg-white/8'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5 shrink-0" />
            <span>{showcaseLights ? 'Lights ON' : 'Lights OFF'}</span>
          </button>
        </div>
      </div>

      {/* Bottom-Right Corner: Primary Orange Drive It CTA */}
      <div className="pointer-events-auto shrink-0">
        <button
          type="button"
          onClick={onDriveIt}
          className="px-4 sm:px-5 h-10 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-display font-bold text-sm flex items-center gap-2 shadow-xl shadow-orange-500/30 transition-colors whitespace-nowrap cursor-pointer"
        >
          {domainMode === 'gun' ? (
            <Crosshair className="w-4 h-4 shrink-0" />
          ) : (
            <Gauge className="w-4 h-4 shrink-0" />
          )}
          <span>{domainMode === 'gun' ? 'Firing Range' : 'Drive It'}</span>
        </button>
      </div>
    </div>
  );
};
