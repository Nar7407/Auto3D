import React, { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Grid,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DEFAULT_PHOTO_MODE_SETTINGS,
  PHOTO_FILTER_PRESETS,
} from '../services/myGarageStorage';
import type {
  DomainMode,
  PhotoModeSettings,
  PhotoResolutionId,
  ShowroomCameraPreset,
  StudioRigId,
  VehicleSpec,
} from '../types/vehicle';

interface PhotoModeToolbarProps {
  vehicle: VehicleSpec;
  domainMode: DomainMode;
  settings: PhotoModeSettings;
  studioRig: StudioRigId;
  cameraPreset: ShowroomCameraPreset;
  isCapturing: boolean;
  shutterFlash: boolean;
  onChangeSettings: (next: PhotoModeSettings) => void;
  onChangeStudioRig: (rig: StudioRigId) => void;
  onSelectCameraPreset: (preset: ShowroomCameraPreset) => void;
  onCapturePng: () => void;
  onExit: () => void;
}

const RESOLUTIONS: Array<{ id: PhotoResolutionId; label: string; desc: string }> = [
  { id: 'viewport', label: '1x', desc: 'Current viewport' },
  { id: '2k', label: '2K', desc: '2560 × 1440 PNG' },
  { id: '4k', label: '4K', desc: '3840 × 2160 PNG' },
];

const STUDIO_RIGS: Array<{ id: StudioRigId; label: string }> = [
  { id: 'obsidian', label: 'Obsidian' },
  { id: 'daylight', label: 'Daylight' },
  { id: 'golden_hangar', label: 'Golden' },
];

const CAMERA_PRESETS: Array<{ id: ShowroomCameraPreset; vehicleLabel: string; gunLabel: string }> = [
  { id: 'front34', vehicleLabel: 'Front 3/4', gunLabel: '3/4' },
  { id: 'side', vehicleLabel: 'Side', gunLabel: 'Side' },
  { id: 'rear', vehicleLabel: 'Rear', gunLabel: 'Muzzle' },
  { id: 'top', vehicleLabel: 'Top', gunLabel: 'Top' },
  { id: 'wheel', vehicleLabel: 'Wheel', gunLabel: 'Mag' },
];

function fovToFocalMm(fovDeg: number): number {
  const rad = (fovDeg * Math.PI) / 180;
  // Standard 35mm full-frame vertical sensor height = 24mm
  return Math.round(24 / (2 * Math.tan(rad * 0.5)));
}

function exposureToEv(exp: number): string {
  const ev = Math.log2(Math.max(0.25, exp));
  const sign = ev >= 0.04 ? '+' : '';
  return `${sign}${ev.toFixed(1)} EV`;
}

export const PhotoModeToolbar: React.FC<PhotoModeToolbarProps> = ({
  vehicle,
  domainMode,
  settings,
  studioRig,
  cameraPreset,
  isCapturing,
  shutterFlash,
  onChangeSettings,
  onChangeStudioRig,
  onSelectCameraPreset,
  onCapturePng,
  onExit,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [showFineTune, setShowFineTune] = useState(false);

  const patch = (partial: Partial<PhotoModeSettings>) => {
    onChangeSettings({ ...settings, ...partial });
  };

  const isGun = domainMode === 'gun';
  const focalMm = fovToFocalMm(settings.fov);

  return (
    <>
      {/* Brief Shutter Flash Feedback */}
      {shutterFlash && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 bg-white/75 transition-opacity duration-150"
        />
      )}

      {/* Minimal Top-Left Viewfinder Bar */}
      <div className="fixed top-3 left-3 right-3 sm:left-4 sm:right-4 z-30 pointer-events-none flex items-center justify-between gap-3 max-w-[1640px] mx-auto">
        <div className="pointer-events-auto flex items-center gap-3 px-3.5 h-10 rounded-xl bg-[#0b0f17]/94 border border-white/14 shadow-xl">
          <div className="flex items-center gap-2 text-orange-400 font-semibold text-xs whitespace-nowrap">
            <Camera className="w-4 h-4 shrink-0" />
            <span>Photo Mode</span>
          </div>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-xs font-medium text-slate-100 truncate max-w-[180px] sm:max-w-[260px]">
            {vehicle.name}
          </span>
          <span className="hidden md:inline text-slate-600" aria-hidden="true">·</span>
          <span className="hidden md:inline font-mono-num tabular-nums text-[11px] text-slate-300 whitespace-nowrap">
            {focalMm}mm · {settings.fov.toFixed(0)}° · {exposureToEv(settings.exposure)}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeSettings({ ...DEFAULT_PHOTO_MODE_SETTINGS })}
            title="Reset all camera and filter settings"
            className="h-10 px-3 rounded-xl bg-[#0b0f17]/94 hover:bg-[#141b29] border border-white/14 text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Reset</span>
          </button>
          <button
            type="button"
            onClick={onExit}
            title="Exit Photo Mode (Esc)"
            className="h-10 px-3.5 rounded-xl bg-[#0b0f17]/94 hover:bg-[#141b29] border border-white/14 text-xs font-semibold text-slate-100 hover:text-white flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Ergonomic Bottom-Center Photo Studio Dock (Zero Viewport Occlusion) */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100vw-24px)] max-w-[940px] flex flex-col items-center pointer-events-none">
        {/* Collapse / Hide Controls Toggle */}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="pointer-events-auto mb-1.5 px-3 h-7 rounded-lg bg-[#0b0f17]/94 hover:bg-[#141b29] border border-white/14 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1.5 shadow-lg transition-colors cursor-pointer"
        >
          {collapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Show Photo Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!collapsed && (
          <section
            aria-label="Photo Mode Controls"
            className="pointer-events-auto w-full rounded-2xl bg-[#0b0f17]/96 border border-white/14 shadow-2xl p-4 flex flex-col gap-3.5"
          >
            {/* Row 1: Primary Sliders (Field of View + Exposure) & Capture PNG CTA */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3.5 items-center">
              {/* Field of View Slider */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="photo-fov-slider" className="font-medium text-slate-200">
                    Field of View
                  </label>
                  <span className="font-mono-num tabular-nums text-[11px] text-orange-300">
                    {settings.fov.toFixed(0)}° ({focalMm}mm)
                  </span>
                </div>
                <input
                  id="photo-fov-slider"
                  type="range"
                  min={20}
                  max={85}
                  step={1}
                  value={settings.fov}
                  onChange={(e) => patch({ fov: Number(e.target.value) })}
                  className="w-full h-1.5 rounded-lg appearance-none bg-white/15 accent-orange-500 cursor-pointer"
                />
              </div>

              {/* Exposure Slider */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="photo-exposure-slider" className="font-medium text-slate-200">
                    Exposure
                  </label>
                  <span className="font-mono-num tabular-nums text-[11px] text-orange-300">
                    {exposureToEv(settings.exposure)}
                  </span>
                </div>
                <input
                  id="photo-exposure-slider"
                  type="range"
                  min={0.4}
                  max={2.2}
                  step={0.02}
                  value={settings.exposure}
                  onChange={(e) => patch({ exposure: Number(e.target.value) })}
                  className="w-full h-1.5 rounded-lg appearance-none bg-white/15 accent-orange-500 cursor-pointer"
                />
              </div>

              {/* Resolution Picker + Download High-Res PNG Button */}
              <div className="flex items-center gap-2 justify-end">
                <div
                  role="group"
                  aria-label="Export PNG Resolution"
                  className="flex items-center p-0.5 rounded-xl bg-white/[0.06] border border-white/12"
                >
                  {RESOLUTIONS.map((res) => {
                    const active = settings.resolution === res.id;
                    return (
                      <button
                        key={res.id}
                        type="button"
                        title={res.desc}
                        onClick={() => patch({ resolution: res.id })}
                        className={`px-2.5 h-8 rounded-lg text-[11px] font-mono-num font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {res.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={isCapturing}
                  onClick={onCapturePng}
                  className="px-4 h-9 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:opacity-60 text-slate-950 font-display font-bold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap shadow-lg shadow-orange-500/25 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>{isCapturing ? 'Rendering...' : 'Save PNG'}</span>
                </button>
              </div>
            </div>

            {/* Row 2: Color Grading Filter Presets */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <span className="text-[11px] font-medium text-slate-400 shrink-0 mr-1">
                Grading
              </span>
              {PHOTO_FILTER_PRESETS.map((preset) => {
                const active = settings.filter === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => patch({ filter: preset.id })}
                    title={preset.shortDesc}
                    className={`flex items-center gap-2 px-2.5 h-8 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-orange-500/20 border-orange-400 text-white'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09] hover:text-white'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25"
                      style={{ backgroundImage: preset.swatchGradient }}
                      aria-hidden="true"
                    />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Optional Row 2b: Fine-Tune Grading Sliders (Contrast, Saturation, Vignette) */}
            {showFineTune && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 border-t border-white/10">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor="photo-contrast-slider" className="text-slate-300">
                      Contrast
                    </label>
                    <span className="font-mono-num tabular-nums text-slate-200">
                      {Math.round(settings.contrast * 100)}%
                    </span>
                  </div>
                  <input
                    id="photo-contrast-slider"
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.02}
                    value={settings.contrast}
                    onChange={(e) => patch({ contrast: Number(e.target.value) })}
                    className="w-full h-1.5 rounded-lg appearance-none bg-white/15 accent-sky-400 cursor-pointer"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor="photo-saturation-slider" className="text-slate-300">
                      Saturation
                    </label>
                    <span className="font-mono-num tabular-nums text-slate-200">
                      {Math.round(settings.saturation * 100)}%
                    </span>
                  </div>
                  <input
                    id="photo-saturation-slider"
                    type="range"
                    min={0}
                    max={1.8}
                    step={0.02}
                    value={settings.saturation}
                    onChange={(e) => patch({ saturation: Number(e.target.value) })}
                    className="w-full h-1.5 rounded-lg appearance-none bg-white/15 accent-sky-400 cursor-pointer"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor="photo-vignette-slider" className="text-slate-300">
                      Vignette
                    </label>
                    <span className="font-mono-num tabular-nums text-slate-200">
                      {Math.round(settings.vignette * 100)}%
                    </span>
                  </div>
                  <input
                    id="photo-vignette-slider"
                    type="range"
                    min={0}
                    max={0.85}
                    step={0.02}
                    value={settings.vignette}
                    onChange={(e) => patch({ vignette: Number(e.target.value) })}
                    className="w-full h-1.5 rounded-lg appearance-none bg-white/15 accent-sky-400 cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* Row 3: Quick Lighting Rig, Camera Angles & Composition Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              {/* Studio Rig & Camera Angle Presets */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <div className="flex items-center p-0.5 rounded-lg bg-white/[0.05] border border-white/10">
                  {STUDIO_RIGS.map((rig) => (
                    <button
                      key={rig.id}
                      type="button"
                      onClick={() => onChangeStudioRig(rig.id)}
                      className={`px-2 h-7 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        studioRig === rig.id
                          ? 'bg-orange-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {rig.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center p-0.5 rounded-lg bg-white/[0.05] border border-white/10">
                  {CAMERA_PRESETS.map((cp) => (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => onSelectCameraPreset(cp.id)}
                      className={`px-2 h-7 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        cameraPreset === cp.id
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {isGun ? cp.gunLabel : cp.vehicleLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* Fine-Tune, Grid, Cinema Bars, Turntable Pause */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowFineTune((v) => !v)}
                  aria-pressed={showFineTune}
                  className={`px-2.5 h-7 rounded-lg border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                    showFineTune
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Tone</span>
                </button>

                <button
                  type="button"
                  onClick={() => patch({ showGrid: !settings.showGrid })}
                  aria-pressed={settings.showGrid}
                  title="Toggle Rule-of-Thirds composition grid"
                  className={`px-2.5 h-7 rounded-lg border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                    settings.showGrid
                      ? 'bg-white/15 border-white/40 text-white'
                      : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  <Grid className="w-3 h-3" />
                  <span>Grid</span>
                </button>

                <button
                  type="button"
                  onClick={() => patch({ letterbox: !settings.letterbox })}
                  aria-pressed={settings.letterbox}
                  title="Toggle 2.39:1 cinema letterbox framing"
                  className={`px-2.5 h-7 rounded-lg border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                    settings.letterbox
                      ? 'bg-white/15 border-white/40 text-white'
                      : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  <Film className="w-3 h-3" />
                  <span>2.39:1</span>
                </button>

                <button
                  type="button"
                  onClick={() => patch({ turntablePaused: !settings.turntablePaused })}
                  aria-pressed={!settings.turntablePaused}
                  title={settings.turntablePaused ? 'Resume turntable rotation' : 'Pause turntable rotation'}
                  className={`px-2.5 h-7 rounded-lg border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                    !settings.turntablePaused
                      ? 'bg-orange-500/20 border-orange-400/60 text-orange-200'
                      : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  {settings.turntablePaused ? (
                    <Play className="w-3 h-3" />
                  ) : (
                    <Pause className="w-3 h-3" />
                  )}
                  <span>Spin</span>
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </>
  );
};
