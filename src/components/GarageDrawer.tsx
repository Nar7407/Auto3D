import React, { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Check,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CreatorCredit,
  GlbVariant,
  OfficialPaintOption,
  VehicleCategory,
  VehicleSpec,
} from '../types/vehicle';

interface GarageDrawerProps {
  open: boolean;
  catalog: VehicleSpec[];
  vehicle: VehicleSpec;
  activeCategory: VehicleCategory;
  paintIndex: number;
  trimIndex: number;
  variants: GlbVariant[];
  activeVariantId: string | null;
  variantsByVehicle: Record<string, GlbVariant[]>;
  creatorCredit?: CreatorCredit | null;
  onClose: () => void;
  onCategoryChange: (cat: VehicleCategory) => void;
  onSelectVehicle: (spec: VehicleSpec) => void;
  onSelectPaint: (idx: number) => void;
  onSelectTrim: (idx: number) => void;
  onSelectVariant: (variantId: string) => void;
  onRenameVariant: (variant: GlbVariant, nextLabel: string) => void;
  onDeleteVariant: (variant: GlbVariant) => void;
  onOpenAddGlb: () => void;
}

const CATEGORIES: Array<{ id: VehicleCategory; label: string }> = [
  { id: 'all', label: 'All (54+)' },
  { id: 'hypercar', label: 'Supercars' },
  { id: 'sports_sedan', label: 'Cars & Sedans' },
  { id: 'suv_truck', label: 'SUVs & Trucks' },
  { id: 'formula_race', label: 'Race Cars' },
  { id: 'motorcycle', label: 'Motorcycles' },
];

function formatPrice(price: number): string {
  if (price >= 1000000) return `$${(price / 1000000).toFixed(2)}M`;
  return `$${Math.round(price).toLocaleString()}`;
}

function getSwatchStyle(paint: OfficialPaintOption): React.CSSProperties {
  if (paint.finish === 'Exposed Carbon') {
    return {
      backgroundColor: paint.hex,
      backgroundImage:
        'repeating-linear-gradient(45deg, rgba(255,255,255,0.16) 0px, rgba(255,255,255,0.16) 2px, transparent 2px, transparent 5px)',
    };
  }
  if (paint.finish === 'Pearl') {
    const sheen = paint.clearcoatHex || '#ffffff';
    return {
      backgroundColor: paint.hex,
      backgroundImage: `radial-gradient(circle at 30% 28%, ${sheen}99 0%, transparent 62%)`,
    };
  }
  if (paint.finish === 'Metallic') {
    return {
      backgroundColor: paint.hex,
      backgroundImage:
        'linear-gradient(135deg, rgba(255,255,255,0.34) 0%, transparent 45%, rgba(0,0,0,0.28) 100%)',
    };
  }
  if (paint.finish === 'Gloss') {
    return {
      backgroundColor: paint.hex,
      backgroundImage:
        'radial-gradient(circle at 28% 24%, rgba(255,255,255,0.5) 0%, transparent 40%)',
    };
  }
  return {
    backgroundColor: paint.hex,
  };
}

export const GarageDrawer: React.FC<GarageDrawerProps> = ({
  open,
  catalog,
  vehicle,
  activeCategory,
  paintIndex,
  trimIndex,
  variants,
  activeVariantId,
  variantsByVehicle,
  creatorCredit,
  onClose,
  onCategoryChange,
  onSelectVehicle,
  onSelectPaint,
  onSelectTrim,
  onSelectVariant,
  onRenameVariant,
  onDeleteVariant,
  onOpenAddGlb,
}) => {
  const [editingVariantId, setEditingVariantId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  useEffect(() => {
    setEditingVariantId(null);
    setEditDraft('');
  }, [vehicle.id]);

  const categoryVehicles = useMemo(() => {
    if (activeCategory === 'all') return catalog;
    return catalog.filter((v) => v.category === activeCategory);
  }, [catalog, activeCategory]);

  const activePaint = vehicle.paints[paintIndex] || vehicle.paints[0];
  const resolvedCredit = creatorCredit || vehicle.creatorCredit || null;

  const startRename = (v: GlbVariant) => {
    setEditingVariantId(v.id);
    setEditDraft(v.label);
  };

  const commitRename = (v: GlbVariant) => {
    const clean = editDraft.trim();
    if (clean && clean !== v.label) {
      onRenameVariant(v, clean);
    }
    setEditingVariantId(null);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px] transition-opacity"
      />

      {/* Slide-out Panel */}
      <aside
        role="dialog"
        aria-label="Garage, Categories, Paints, Trims and 3D Variants"
        className="relative z-10 w-[340px] sm:w-[390px] max-w-[92vw] h-full bg-[#0b0f17]/97 border-r border-white/12 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Drawer Header: Active Vehicle Title, Subtitle & Creator Attribution */}
        <div className="px-5 pt-5 pb-4 border-b border-white/10 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-orange-400 flex flex-wrap items-center gap-1.5">
                <span>{vehicle.make}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-300">{vehicle.categoryLabel}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-400">{vehicle.drivetrain}</span>
              </div>
              <h2 className="font-display text-xl font-bold tracking-tight text-white leading-snug mt-1">
                {vehicle.name}
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {vehicle.engineDesc} — {vehicle.tagline}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {resolvedCredit && (
            <a
              href={resolvedCredit.viewerUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 mt-2.5 text-[11px] text-sky-300 hover:text-sky-200 transition-colors"
            >
              <span>
                3D Model by <strong className="font-semibold text-white">@{resolvedCredit.username || resolvedCredit.author}</strong> via Sketchfab · {resolvedCredit.license}
              </span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          )}
        </div>

        {/* Scrollable Drawer Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {/* 1. 3D Model Variant Switcher */}
          <section>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Box className="w-3.5 h-3.5 text-sky-400" />
                <span>3D Model Variants</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAddGlb();
                }}
                className="px-2.5 h-7 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 hover:text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add .glb</span>
              </button>
            </div>

            {variants.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                Using built-in procedural 3D studio mesh. Click <strong className="text-slate-200">+ Add .glb</strong> or drag &amp; drop a file onto the canvas to attach custom 3D variants.
              </p>
            ) : (
              <div className="space-y-1.5">
                {variants.map((variant, idx) => {
                  const isActive = activeVariantId ? variant.id === activeVariantId : idx === 0;
                  const isEditing = editingVariantId === variant.id;

                  if (isEditing) {
                    return (
                      <div
                        key={variant.id}
                        className="flex items-center gap-1.5 px-2.5 h-9 rounded-lg bg-sky-500/15 border border-sky-400/65"
                      >
                        <input
                          type="text"
                          value={editDraft}
                          autoFocus
                          maxLength={36}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(variant);
                            if (e.key === 'Escape') setEditingVariantId(null);
                          }}
                          className="flex-1 min-w-0 bg-transparent text-xs text-white focus:outline-none"
                          aria-label="Rename 3D model variant"
                        />
                        <button
                          type="button"
                          onClick={() => commitRename(variant)}
                          className="text-emerald-300 hover:text-emerald-200 p-1 cursor-pointer"
                          title="Save label"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingVariantId(null)}
                          className="text-slate-400 hover:text-white p-1 cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={variant.id}
                      className={`flex items-center rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-orange-500/16 border-orange-500/65 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectVariant(variant.id)}
                        className="flex-1 min-w-0 px-3 h-9 text-left text-xs font-medium flex items-center gap-2 cursor-pointer"
                      >
                        <span className="font-mono-num text-[10px] text-orange-300 shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="truncate">{variant.label}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startRename(variant)}
                        title="Rename variant"
                        className="w-7 h-9 flex items-center justify-center text-slate-400 hover:text-sky-300 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteVariant(variant)}
                        title="Delete variant"
                        className="w-7 h-9 flex items-center justify-center text-slate-400 hover:text-red-300 pr-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <hr className="border-white/10" />

          {/* 2. Official Manufacturer-Licensed OEM Factory Paint Swatches */}
          <section>
            <div className="flex items-baseline justify-between gap-2 mb-2">
              <h3 className="text-xs font-semibold text-slate-200">
                Official OEM Factory Paint
              </h3>
              {activePaint && (
                <span className="font-mono-num text-[11px] text-orange-300 shrink-0">
                  {activePaint.paintCode}
                </span>
              )}
            </div>
            {activePaint && (
              <div className="text-xs text-slate-400 mb-3">
                <span className="font-medium text-white">{activePaint.name}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{activePaint.manufacturer}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{activePaint.finish}</span>
                {activePaint.isSignatureLaunchColor && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="text-amber-300">Signature Launch</span>
                  </>
                )}
              </div>
            )}

            <div className="flex items-center gap-2.5 flex-wrap">
              {vehicle.paints.map((p, idx) => {
                const active = idx === paintIndex;
                return (
                  <button
                    key={`${p.paintCode}-${p.name}-${idx}`}
                    type="button"
                    onClick={() => onSelectPaint(idx)}
                    title={`${p.name} (${p.paintCode}) · ${p.finish}`}
                    aria-label={`Paint ${p.name} ${p.paintCode}`}
                    style={getSwatchStyle(p)}
                    className={`relative w-8 h-8 rounded-full border-2 transition-transform cursor-pointer ${
                      active
                        ? 'border-white scale-110 ring-2 ring-orange-500/75'
                        : 'border-white/25 hover:scale-105'
                    }`}
                  />
                );
              })}
            </div>
          </section>

          <hr className="border-white/10" />

          {/* 3. Trims & Pricing */}
          <section>
            <h3 className="text-xs font-semibold text-slate-200 mb-2.5">
              Trims &amp; Pricing
            </h3>
            <div className="space-y-1.5">
              {vehicle.trims.map((tr, idx) => {
                const active = idx === trimIndex;
                return (
                  <button
                    key={`${tr.name}-${idx}`}
                    type="button"
                    onClick={() => onSelectTrim(idx)}
                    className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'bg-orange-500/18 border-orange-500/70 text-white'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span className="text-xs font-semibold truncate">{tr.name}</span>
                    <span className="font-mono-num text-xs font-semibold text-slate-200 tabular-nums shrink-0">
                      {formatPrice(tr.price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <hr className="border-white/10" />

          {/* 4. Vehicle Categories & Garage Roster */}
          <section>
            <h3 className="text-xs font-semibold text-slate-200 mb-2.5">
              Vehicle Categories
            </h3>
            <div className="grid grid-cols-2 gap-1.5 mb-3">
              {CATEGORIES.map((cat) => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onCategoryChange(cat.id)}
                    className={`px-2.5 h-8 rounded-lg border text-xs font-medium text-left transition-colors whitespace-nowrap truncate cursor-pointer ${
                      active
                        ? 'bg-orange-500 border-orange-400 text-slate-950 font-semibold'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-white/8 border border-white/10 rounded-xl bg-white/[0.02]">
              {categoryVehicles.map((item) => {
                const active = item.id === vehicle.id;
                const glbCount = variantsByVehicle[item.id]?.length || 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectVehicle(item);
                      onClose();
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active ? 'bg-orange-500/18 text-white' : 'hover:bg-white/[0.05] text-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate text-slate-100">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {item.make} · {item.categoryLabel}
                        {glbCount > 0 ? ` · ${glbCount} GLB` : ''}
                      </div>
                    </div>
                    <span className="font-mono-num text-[11px] text-slate-300 tabular-nums shrink-0">
                      {item.specs.hp} HP
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
